#!/usr/bin/env python3
"""Image tools for the studio (same models and tiling as imagetools/index.html).

  python3 tools/imagetools.py upscale in.jpg -o out.png --model photo --scale 4
  python3 tools/imagetools.py upscale in.jpg -o out.png --width 3840
  python3 tools/imagetools.py fit in.png -o short.jpg --size 1080x1920 --mode blur
  python3 tools/imagetools.py fit in.png -o thumb.jpg --size 1280x720 --max-kb 2000

Models (Real-ESRGAN, BSD-3-Clause, converted by tools/ncnn2onnx.py):
  photo  realesrgan-x4plus         best quality for photos and renders (slow)
  fast   realesrgan-x4fast         general model, about 15x faster
  art    realesrgan-x4plus-anime   illustrations, anime, flat graphics
Needs: pip install onnxruntime numpy pillow
"""
import argparse
import io
import math
import os
import sys
import time

import numpy as np
from PIL import Image, ImageFilter, ImageOps

HERE = os.path.dirname(os.path.abspath(__file__))
MODELS = {
    'photo': 'realesrgan-x4plus',
    'fast': 'realesrgan-x4fast',
    'art': 'realesrgan-x4plus-anime',
}
# Context pixels around each tile (input space). The RRDB models (photo, art)
# see further, so they need more context for seam-free tiles: measured against
# a single whole-image pass, 24 px keeps tile edges within a few levels.
PADS = {'photo': 24, 'art': 24, 'fast': 16}
PAD = None  # override for experiments


def tile_windows(W, H, T, P):
    """Yield (x0, y0, w, h, ix0, iy0, sw, sh): a core tile and the fixed-size
    input window around it. Windows are shifted inward at image edges so every
    window has the same shape (identical to the browser version)."""
    S = T + 2 * P
    sw, sh = min(S, W), min(S, H)
    for y0 in range(0, H, T):
        for x0 in range(0, W, T):
            w, h = min(T, W - x0), min(T, H - y0)
            ix0 = min(max(x0 - P, 0), W - sw)
            iy0 = min(max(y0 - P, 0), H - sh)
            yield x0, y0, w, h, ix0, iy0, sw, sh


def ai_upscale4(rgb, model='photo', tile=256, log=True):
    """rgb: HxWx3 uint8 -> 4Hx4Wx3 uint8."""
    import onnxruntime as ort
    path = os.path.join(HERE, '..', 'imagetools', 'models', MODELS[model] + '.onnx')
    sess = ort.InferenceSession(path, providers=['CPUExecutionProvider'])
    H, W = rgb.shape[:2]
    x = rgb.astype(np.float32) / 255.0
    out = np.zeros((H * 4, W * 4, 3), np.uint8)
    wins = list(tile_windows(W, H, tile, PAD if PAD is not None else PADS[model]))
    t0 = time.time()
    for k, (x0, y0, w, h, ix0, iy0, sw, sh) in enumerate(wins):
        inp = np.ascontiguousarray(x[iy0:iy0 + sh, ix0:ix0 + sw].transpose(2, 0, 1)[None])
        y = sess.run(None, {'input': inp})[0][0].transpose(1, 2, 0)
        cx, cy = (x0 - ix0) * 4, (y0 - iy0) * 4
        crop = y[cy:cy + h * 4, cx:cx + w * 4]
        out[y0 * 4:(y0 + h) * 4, x0 * 4:(x0 + w) * 4] = np.clip(crop * 255 + 0.5, 0, 255).astype(np.uint8)
        if log:
            el = time.time() - t0
            eta = el / (k + 1) * (len(wins) - k - 1)
            print(f'\r  tile {k + 1}/{len(wins)}  {el:.0f}s elapsed, ~{eta:.0f}s left', end='', file=sys.stderr)
    if log:
        print(file=sys.stderr)
    return out


def target_size(W, H, scale=None, width=None, height=None):
    if width and height:
        return width, height
    if width:
        return width, round(H * width / W)
    if height:
        return round(W * height / H), height
    s = scale or 4
    return round(W * s), round(H * s)


def upscale(img, model='photo', scale=None, width=None, height=None, texture=0.0, tile=256):
    img = ImageOps.exif_transpose(img)
    has_alpha = img.mode in ('RGBA', 'LA') or (img.mode == 'P' and 'transparency' in img.info)
    rgba = img.convert('RGBA')
    W, H = rgba.size
    tw, th = target_size(W, H, scale, width, height)
    if tw * th > 100e6:
        raise SystemExit(f'{tw}x{th} is over 100 megapixels; pick a smaller target')
    rgb = np.asarray(rgba.convert('RGB'))
    big = ai_upscale4(rgb, model, tile)
    # Above 4x: bring the 4x result to target/4, then run the model again.
    if tw > W * 4.05:
        mid = Image.fromarray(big).resize((max(1, round(tw / 4)), max(1, round(th / 4))), Image.LANCZOS)
        big = ai_upscale4(np.asarray(mid), model, tile)
    out = Image.fromarray(big)
    if out.size != (tw, th):
        out = out.resize((tw, th), Image.LANCZOS)
    if texture > 0:
        smooth = rgba.convert('RGB').resize((tw, th), Image.LANCZOS)
        out = Image.blend(out, smooth, texture)
    if has_alpha:
        out.putalpha(rgba.getchannel('A').resize((tw, th), Image.LANCZOS))
    return out


def fit(img, size, mode='crop', color='#000000', focus=(0.5, 0.5)):
    img = ImageOps.exif_transpose(img).convert('RGBA')
    tw, th = size
    W, H = img.size
    if mode == 'crop':
        s = max(tw / W, th / H)
        cw, ch = tw / s, th / s
        fx, fy = focus
        x = min(max(fx * W - cw / 2, 0), W - cw)
        y = min(max(fy * H - ch / 2, 0), H - ch)
        return img.resize((tw, th), Image.LANCZOS, box=(x, y, x + cw, y + ch))
    s = min(tw / W, th / H)
    fw, fh = round(W * s), round(H * s)
    fg = img.resize((fw, fh), Image.LANCZOS)
    if mode == 'blur':
        cs = max(tw / W, th / H)
        bg = img.convert('RGB').resize((max(1, round(W * cs / 8)), max(1, round(H * cs / 8))), Image.BILINEAR)
        bg = bg.filter(ImageFilter.GaussianBlur(3)).resize((round(W * cs), round(H * cs)), Image.BICUBIC)
        bg = bg.crop(((bg.width - tw) // 2, (bg.height - th) // 2, (bg.width - tw) // 2 + tw, (bg.height - th) // 2 + th))
        bg = Image.blend(bg, Image.new('RGB', bg.size, 'black'), 0.25).convert('RGBA')
    else:
        bg = Image.new('RGBA', (tw, th), color)
    bg.alpha_composite(fg, ((tw - fw) // 2, (th - fh) // 2))
    return bg


def save(img, path, quality=None, max_kb=None):
    ext = os.path.splitext(path)[1].lower()
    fmt = {'.jpg': 'JPEG', '.jpeg': 'JPEG', '.webp': 'WEBP', '.png': 'PNG'}.get(ext)
    if not fmt:
        raise SystemExit(f'unknown output type {ext} (use .png, .jpg or .webp)')
    if fmt == 'JPEG' and img.mode != 'RGB':
        bg = Image.new('RGB', img.size, 'white')
        bg.paste(img, mask=img.getchannel('A') if 'A' in img.mode else None)
        img = bg
    if fmt == 'PNG':
        img.save(path, optimize=True)
        return
    q = quality or 92
    if max_kb:
        lo, hi, best = 30, q, None
        while lo <= hi:
            mid = (lo + hi) // 2
            buf = io.BytesIO()
            img.save(buf, fmt, quality=mid)
            if buf.tell() <= max_kb * 1024:
                best, lo = buf.getvalue(), mid + 1
            else:
                hi = mid - 1
        if best is None:
            raise SystemExit(f'cannot reach {max_kb} KB even at quality 30; use a smaller size')
        open(path, 'wb').write(best)
        return
    img.save(path, fmt, quality=q)


def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    sub = ap.add_subparsers(dest='cmd', required=True)
    u = sub.add_parser('upscale', help='AI upscale (Real-ESRGAN)')
    u.add_argument('input')
    u.add_argument('-o', '--output', required=True)
    u.add_argument('--model', choices=MODELS, default='photo')
    u.add_argument('--scale', type=float, help='2, 3, 4 or up to 16 (default 4)')
    u.add_argument('--width', type=int)
    u.add_argument('--height', type=int)
    u.add_argument('--texture', type=float, default=0.0, help='0..0.5 blend back natural texture')
    u.add_argument('--tile', type=int, default=256)
    f = sub.add_parser('fit', help='resize to an exact size (crop, blur-fill or pad)')
    f.add_argument('input')
    f.add_argument('-o', '--output', required=True)
    f.add_argument('--size', default='1080x1920')
    f.add_argument('--mode', choices=['crop', 'blur', 'pad'], default='crop')
    f.add_argument('--color', default='#000000')
    f.add_argument('--focus', default='0.5,0.5', help='crop centre as fractions x,y')
    for p in (u, f):
        p.add_argument('--quality', type=int)
        p.add_argument('--max-kb', type=int)
    a = ap.parse_args()
    img = Image.open(a.input)
    if a.cmd == 'upscale':
        out = upscale(img, a.model, a.scale, a.width, a.height, a.texture, a.tile)
    else:
        w, h = map(int, a.size.lower().split('x'))
        out = fit(img, (w, h), a.mode, a.color, tuple(map(float, a.focus.split(','))))
    save(out, a.output, a.quality, a.max_kb)
    print(f'{a.output}: {out.width}x{out.height}, {os.path.getsize(a.output) / 1024:.0f} KB')


if __name__ == '__main__':
    main()
