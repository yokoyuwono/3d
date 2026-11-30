#!/usr/bin/env python3
"""Convert the Real-ESRGAN ncnn models (param + bin) to ONNX for imagetools/.

Usage: python3 tools/ncnn2onnx.py model.param model.bin out.onnx

Handles the layer types the Real-ESRGAN family uses: Input, Split, Convolution
(+ fused LeakyReLU/ReLU), PReLU, Concat, Eltwise, BinaryOp, Interp (nearest),
PixelShuffle. Conv weights stay float16 in the file (the ncnn release already
stores them that way) and are cast to float32 inside the graph, so the file is
half the size and ONNX Runtime folds the casts away when it loads the model.
Input: 'input' float32 [1,3,H,W] RGB in 0..1. Output: 'output' [1,3,4H,4W].
"""
import struct
import sys

import numpy as np
import onnx
from onnx import TensorProto, helper, numpy_helper


def parse_param(path):
    lines = [l for l in open(path).read().split('\n') if l.strip()]
    assert lines[0].strip() == '7767517', 'not an ncnn param file'
    n_layers = int(lines[1].split()[0])
    layers = []
    for ln in lines[2:2 + n_layers]:
        t = ln.split()
        typ, name, ni, no = t[0], t[1], int(t[2]), int(t[3])
        ins, outs = t[4:4 + ni], t[4 + ni:4 + ni + no]
        params = {}
        for kv in t[4 + ni + no:]:
            k, v = kv.split('=')
            k = int(k)
            if k <= -23300:  # array param: -23300-id = count,v1,v2,...
                vals = v.split(',')
                params[-k - 23300] = [float(x) for x in vals[1:1 + int(vals[0])]]
            else:
                params[k] = float(v) if any(c in v for c in '.eE') else int(v)
        layers.append((typ, name, ins, outs, params))
    return layers


class Bin:
    def __init__(self, path):
        self.b = open(path, 'rb').read()
        self.o = 0

    def raw_f32(self, n):
        a = np.frombuffer(self.b, '<f4', n, self.o).copy()
        self.o += 4 * n
        return a

    def tagged(self, n):
        tag = struct.unpack_from('<I', self.b, self.o)[0]
        self.o += 4
        if tag == 0x01306B47:  # float16
            a = np.frombuffer(self.b, '<f2', n, self.o).copy()
            self.o += (2 * n + 3) // 4 * 4
            return a
        if tag == 0:
            return self.raw_f32(n).astype(np.float16)
        raise ValueError(f'unsupported weight tag {tag:#x}')


def convert(param_path, bin_path, out_path):
    layers = parse_param(param_path)
    wb = Bin(bin_path)
    alias, nodes, inits = {}, [], []
    name_of = lambda b: alias.get(b, b)
    const_cache = {}

    def const(val):
        if val not in const_cache:
            n = f'c_{len(const_cache)}'
            inits.append(numpy_helper.from_array(np.array(val, np.float32), n))
            const_cache[val] = n
        return const_cache[val]

    out_blob = None
    for typ, name, ins, outs, p in layers:
        i = [name_of(x) for x in ins]
        if typ == 'Input':
            alias[outs[0]] = 'input'
        elif typ == 'Split':
            for o in outs:
                alias[o] = i[0]
        elif typ == 'Convolution':
            cout, kw = p[0], p.get(1, 1)
            kh = p.get(11, kw)
            size = p[6]
            cin = size // (cout * kh * kw)
            w = wb.tagged(size).reshape(cout, cin, kh, kw)
            inits.append(numpy_helper.from_array(w, name + '_w16'))
            nodes.append(helper.make_node('Cast', [name + '_w16'], [name + '_w'], to=TensorProto.FLOAT))
            cin_ = [i[0], name + '_w']
            if p.get(5, 0):
                inits.append(numpy_helper.from_array(wb.raw_f32(cout), name + '_b'))
                cin_.append(name + '_b')
            pad = p.get(4, 0)
            act = p.get(9, 0)
            conv_out = outs[0] if act == 0 else name + '_pre'
            nodes.append(helper.make_node(
                'Conv', cin_, [conv_out], kernel_shape=[kh, kw], pads=[pad] * 4,
                strides=[p.get(3, 1)] * 2, dilations=[p.get(2, 1)] * 2))
            if act == 1:
                nodes.append(helper.make_node('Relu', [conv_out], [outs[0]]))
            elif act == 2:
                slope = p.get(10, [0.0])[0]
                nodes.append(helper.make_node('LeakyRelu', [conv_out], [outs[0]], alpha=slope))
            elif act != 0:
                raise ValueError(f'activation {act} in {name}')
        elif typ == 'PReLU':
            n = p.get(0, 1)
            s = wb.raw_f32(n).reshape(n, 1, 1)
            inits.append(numpy_helper.from_array(s, name + '_s'))
            nodes.append(helper.make_node('PRelu', [i[0], name + '_s'], [outs[0]]))
        elif typ == 'Concat':
            nodes.append(helper.make_node('Concat', i, [outs[0]], axis=p.get(0, 0) + 1))
        elif typ == 'Eltwise':
            assert p.get(0, 1) == 1, 'only sum'
            coef = p.get(1, [1.0] * len(i))
            terms = []
            for k, (x, c) in enumerate(zip(i, coef)):
                if c == 1.0:
                    terms.append(x)
                else:
                    t = f'{name}_t{k}'
                    nodes.append(helper.make_node('Mul', [x, const(c)], [t]))
                    terms.append(t)
            acc = terms[0]
            for k, t in enumerate(terms[1:]):
                o = outs[0] if k == len(terms) - 2 else f'{name}_a{k}'
                nodes.append(helper.make_node('Add', [acc, t], [o]))
                acc = o
        elif typ == 'BinaryOp':
            op = {0: 'Add', 1: 'Sub', 2: 'Mul', 3: 'Div'}[p.get(0, 0)]
            if p.get(1, 0):  # with scalar
                nodes.append(helper.make_node(op, [i[0], const(float(p.get(2, 0.0)))], [outs[0]]))
            else:
                nodes.append(helper.make_node(op, i, [outs[0]]))
        elif typ == 'Interp':
            assert p.get(0) == 1, 'only nearest'
            sc = np.array([1, 1, p[1], p[2]], np.float32)
            inits.append(numpy_helper.from_array(sc, name + '_sc'))
            nodes.append(helper.make_node(
                'Resize', [i[0], '', name + '_sc'], [outs[0]], mode='nearest',
                coordinate_transformation_mode='asymmetric', nearest_mode='floor'))
        elif typ == 'PixelShuffle':
            assert p.get(1, 0) == 0
            nodes.append(helper.make_node('DepthToSpace', i, [outs[0]], blocksize=p[0], mode='CRD'))
        else:
            raise ValueError(f'unsupported layer {typ}')
        out_blob = outs[0]

    assert wb.o == len(wb.b), f'bin not fully consumed: {wb.o} of {len(wb.b)}'
    # rename the last blob to 'output'
    for nd in nodes:
        for k, x in enumerate(nd.output):
            if x == out_blob:
                nd.output[k] = 'output'
        for k, x in enumerate(nd.input):
            if x == out_blob:
                nd.input[k] = 'output'
    g = helper.make_graph(
        nodes, 'realesrgan',
        [helper.make_tensor_value_info('input', TensorProto.FLOAT, [1, 3, 'h', 'w'])],
        [helper.make_tensor_value_info('output', TensorProto.FLOAT, [1, 3, 'H', 'W'])],
        inits)
    m = helper.make_model(g, opset_imports=[helper.make_opsetid('', 17)], producer_name='ncnn2onnx')
    m.ir_version = 8
    onnx.checker.check_model(m)
    onnx.save(m, out_path)
    print(f'{out_path}: {len(nodes)} nodes, {sum(x.ByteSize() for x in inits) / 1e6:.1f} MB weights')


if __name__ == '__main__':
    convert(*sys.argv[1:4])
