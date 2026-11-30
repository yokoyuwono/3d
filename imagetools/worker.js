// Image Tools worker: owns the full-resolution pixels (current image, undo and
// redo stacks), runs Real-ESRGAN with ONNX Runtime Web (WebGPU, else WASM),
// and encodes downloads. The page only receives ImageBitmaps to display.
import * as ops from './imgops.js';

const ORT_VERSION = '1.31.1';
const ORT_CDN = `https://cdn.jsdelivr.net/npm/onnxruntime-web@${ORT_VERSION}/dist/`;
// win = input window per tile (core + 2*pad). RRDB models keep the GPU
// working set near 200 MB at 224 px; the fast model is tiny.
const MODELS = {
  photo: { file: 'models/realesrgan-x4plus.onnx', pad: 24, win: { webgpu: 224, wasm: 224 }, hr64: true },
  art: { file: 'models/realesrgan-x4plus-anime.onnx', pad: 24, win: { webgpu: 256, wasm: 256 }, hr64: true },
  fast: { file: 'models/realesrgan-x4fast.onnx', pad: 16, win: { webgpu: 384, wasm: 288 }, hr64: false },
};
const MAX_HISTORY_BYTES = 800e6;
export const MAX_OUTPUT_PX = 64e6;

const st = { cur: null, hist: [], redo: [], name: 'image', alpha: false };
let ort = null;
let session = null, sessionKey = '';
let cancelled = false;
let env = null;

const bytesOf = (im) => im.w * im.h * 4;

function push(next) {
  st.hist.push(st.cur);
  st.cur = next;
  st.redo = [];
  st.alpha = ops.hasAlpha(next);
  let total = st.hist.reduce((a, im) => a + bytesOf(im), 0);
  while (st.hist.length > 1 && total > MAX_HISTORY_BYTES) total -= bytesOf(st.hist.shift());
}

async function view() {
  const mk = (im) => createImageBitmap(new ImageData(im.data, im.w, im.h));
  const prev = st.hist[st.hist.length - 1];
  return {
    w: st.cur.w, h: st.cur.h, name: st.name, alpha: st.alpha,
    canUndo: st.hist.length > 0, canRedo: st.redo.length > 0,
    cur: await mk(st.cur), prev: prev ? await mk(prev) : null,
  };
}

async function detect() {
  let webgpu = false, adapter = '', maxBuf = 0;
  try {
    const a = navigator.gpu && (await navigator.gpu.requestAdapter());
    webgpu = !!a;
    if (a) maxBuf = Math.min(a.limits.maxStorageBufferBindingSize, a.limits.maxBufferSize);
    if (a && a.info) adapter = [a.info.vendor, a.info.architecture].filter(Boolean).join(' ');
  } catch { /* no WebGPU */ }
  const threads = self.crossOriginIsolated ? Math.max(1, Math.min(navigator.hardwareConcurrency || 4, 8)) : 1;
  const enc = {};
  const c = new OffscreenCanvas(2, 2);
  c.getContext('2d').fillRect(0, 0, 2, 2);
  for (const t of ['image/webp', 'image/avif']) {
    try { enc[t] = (await c.convertToBlob({ type: t, quality: 0.8 })).type === t; } catch { enc[t] = false; }
  }
  return { webgpu, adapter, maxBuf, threads, isolated: self.crossOriginIsolated, encoders: enc };
}

async function loadOrt() {
  if (ort) return ort;
  ort = await import(ORT_CDN + 'ort.webgpu.min.mjs');
  ort.env.wasm.wasmPaths = ORT_CDN;
  ort.env.wasm.numThreads = env.threads;
  ort.env.logLevel = 'error';
  return ort;
}

async function fetchModel(file, progress) {
  let cache = null;
  try { cache = await caches.open('imagetools-models-v1'); } catch { /* no Cache API */ }
  const url = new URL(file, import.meta.url).href;
  let res = cache && (await cache.match(url));
  if (res) return new Uint8Array(await res.arrayBuffer());
  res = await fetch(url);
  if (!res.ok) throw new Error(`Could not download the model (${res.status})`);
  const total = +res.headers.get('content-length') || 0;
  const reader = res.body.getReader();
  const parts = [];
  let loaded = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    parts.push(value);
    loaded += value.length;
    progress({ phase: 'download', loaded, total });
  }
  const buf = new Uint8Array(loaded);
  let o = 0;
  for (const p of parts) { buf.set(p, o); o += p.length; }
  if (cache) cache.put(url, new Response(buf, { headers: { 'content-type': 'application/octet-stream' } })).catch(() => {});
  return buf;
}

async function getSession(model, backend, progress) {
  const key = model + ':' + backend;
  if (session && sessionKey === key) return session;
  if (session) { try { await session.release(); } catch { /* ignore */ } session = null; sessionKey = ''; }
  await loadOrt();
  const bytes = await fetchModel(MODELS[model].file, progress);
  progress({ phase: 'init', backend });
  session = await ort.InferenceSession.create(bytes, { executionProviders: [backend], graphOptimizationLevel: 'all' });
  sessionKey = key;
  return session;
}

function windows(W, H, T, P) {
  const S = T + 2 * P, sw = Math.min(S, W), sh = Math.min(S, H), out = [];
  for (let y0 = 0; y0 < H; y0 += T) for (let x0 = 0; x0 < W; x0 += T) {
    out.push({
      x0, y0, w: Math.min(T, W - x0), h: Math.min(T, H - y0),
      ix0: Math.min(Math.max(x0 - P, 0), W - sw), iy0: Math.min(Math.max(y0 - P, 0), H - sh), sw, sh,
    });
  }
  return out;
}

// One 4x pass over a whole image, tile by tile.
async function upscale4(im, model, backend, progress, pass) {
  const sess = await getSession(model, backend, progress);
  const { pad, win, hr64 } = MODELS[model];
  let S = win[backend];
  // RRDB models hold 64-channel tensors at 4x size (4S x 4S x 64 floats);
  // keep each one inside the GPU's largest allowed buffer.
  if (backend === 'webgpu' && hr64 && env.maxBuf) S = Math.max(96, Math.min(S, Math.floor(Math.sqrt((env.maxBuf * 0.9) / 4096) / 8) * 8));
  const T = S - 2 * pad;
  const W = im.w, H = im.h, src = im.data;
  const out = ops.img(W * 4, H * 4), od = out.data;
  const wins = windows(W, H, T, pad);
  const { sw, sh } = wins[0];
  const inp = new Float32Array(3 * sw * sh), plane = sw * sh;
  const OW = sw * 4, OH = sh * 4, oplane = OW * OH;
  const t0 = performance.now();
  for (let k = 0; k < wins.length; k++) {
    if (cancelled) throw new Error('cancelled');
    const { x0, y0, w, h, ix0, iy0 } = wins[k];
    for (let y = 0; y < sh; y++) {
      let p = ((iy0 + y) * W + ix0) * 4, q = y * sw;
      for (let x = 0; x < sw; x++, p += 4, q++) {
        inp[q] = src[p] / 255; inp[plane + q] = src[p + 1] / 255; inp[2 * plane + q] = src[p + 2] / 255;
      }
    }
    const res = await sess.run({ input: new ort.Tensor('float32', inp, [1, 3, sh, sw]) });
    const y4 = res.output.data;
    const cx = (x0 - ix0) * 4, cy = (y0 - iy0) * 4, w4 = w * 4, h4 = h * 4;
    for (let y = 0; y < h4; y++) {
      let q = (cy + y) * OW + cx, p = ((y0 * 4 + y) * W * 4 + x0 * 4) * 4;
      for (let x = 0; x < w4; x++, q++, p += 4) {
        od[p] = y4[q] * 255; od[p + 1] = y4[oplane + q] * 255; od[p + 2] = y4[2 * oplane + q] * 255; od[p + 3] = 255;
      }
    }
    res.output.dispose?.();
    progress({ phase: 'tiles', pass, done: k + 1, total: wins.length, ms: performance.now() - t0, inputPx: W * H });
  }
  return out;
}

async function upscale({ model, tw, th, texture, backend }, progress) {
  if (tw * th > MAX_OUTPUT_PX) throw new Error('Output is too large for the browser. Pick a smaller size.');
  cancelled = false;
  const src = st.cur;
  const passes = tw > src.w * 4.05 ? 2 : 1;
  let used = backend;
  const run = async (b) => {
    let big = await upscale4(src, model, b, progress, 1);
    if (passes === 2) {
      progress({ phase: 'finish' });
      const mid = ops.resize(big, Math.max(1, Math.round(tw / 4)), Math.max(1, Math.round(th / 4)));
      big = null;
      big = await upscale4(mid, model, b, progress, 2);
    }
    return big;
  };
  let big;
  try {
    big = await run(backend);
  } catch (e) {
    if (backend !== 'webgpu' || cancelled) throw e;
    console.warn('WebGPU failed, using CPU', e);
    progress({ phase: 'fallback', reason: String(e.message || e) });
    used = 'wasm';
    big = await run('wasm');
  }
  progress({ phase: 'finish' });
  let out = big.w !== tw || big.h !== th ? ops.resize(big, tw, th) : big;
  big = null;
  if (texture > 0 || st.alpha) {
    const smooth = ops.resize(src, tw, th);
    if (texture > 0) out = ops.blend(out, smooth, texture);
    if (st.alpha) { const o = out.data, s = smooth.data; for (let i = 3; i < o.length; i += 4) o[i] = s[i]; }
  }
  push(out);
  return { backend: used, passes, view: await view() };
}

async function encode({ type, quality, maxBytes, bg }) {
  const im = st.cur;
  const c = new OffscreenCanvas(im.w, im.h);
  const ctx = c.getContext('2d');
  const idata = new ImageData(im.data, im.w, im.h);
  if (type === 'image/jpeg' && st.alpha) {
    ctx.fillStyle = bg || '#ffffff';
    ctx.fillRect(0, 0, im.w, im.h);
    ctx.drawImage(await createImageBitmap(idata), 0, 0);
  } else {
    ctx.putImageData(idata, 0, 0);
  }
  const enc = (q) => c.convertToBlob(type === 'image/png' ? { type } : { type, quality: q });
  let blob = await enc(quality), q = quality, fits = true;
  if (maxBytes && blob.size > maxBytes && type !== 'image/png') {
    let lo = 0.3, hi = quality, best = null;
    for (let i = 0; i < 7; i++) {
      const mid = (lo + hi) / 2;
      const b = await enc(mid);
      if (b.size <= maxBytes) { best = { b, q: mid }; lo = mid; } else hi = mid;
    }
    if (best) { blob = best.b; q = best.q; } else { blob = await enc(0.3); q = 0.3; fits = false; }
  } else if (maxBytes && blob.size > maxBytes) fits = false;
  return { blob, quality: q, type: blob.type, fits };
}

const handlers = {
  async init() { env = await detect(); return env; },
  async load({ blob, name }) {
    const bmp = await createImageBitmap(blob);
    const c = new OffscreenCanvas(bmp.width, bmp.height);
    const ctx = c.getContext('2d', { willReadFrequently: true });
    ctx.drawImage(bmp, 0, 0);
    bmp.close();
    const d = ctx.getImageData(0, 0, c.width, c.height);
    st.cur = ops.img(d.width, d.height, d.data);
    st.hist = []; st.redo = [];
    st.alpha = ops.hasAlpha(st.cur);
    st.name = (name || 'image').replace(/\.[a-z0-9]+$/i, '');
    return view();
  },
  upscale,
  async enhance({ params }) { push(ops.enhance(st.cur, params)); return view(); },
  async fit(a) { push(ops.fit(st.cur, a.tw, a.th, a)); return view(); },
  async rotate({ turns }) { push(ops.rotate(st.cur, turns)); return view(); },
  async flip({ horizontal }) { push(ops.flip(st.cur, horizontal)); return view(); },
  async undo() { if (st.hist.length) { st.redo.push(st.cur); st.cur = st.hist.pop(); st.alpha = ops.hasAlpha(st.cur); } return view(); },
  async redo() { if (st.redo.length) { st.hist.push(st.cur); st.cur = st.redo.pop(); st.alpha = ops.hasAlpha(st.cur); } return view(); },
  encode,
  // raw pixels of the current image (tests and the CLI comparison use this)
  async pixels() { return { w: st.cur.w, h: st.cur.h, data: st.cur.data.slice() }; },
};

self.onmessage = async (e) => {
  const { id, op, args } = e.data;
  if (op === 'cancel') { cancelled = true; return; }
  try {
    const progress = (p) => self.postMessage({ id, progress: p });
    const result = await handlers[op](args || {}, progress);
    const transfer = [];
    const v = result && (result.view || (result.cur ? result : null));
    if (v) { transfer.push(v.cur); if (v.prev) transfer.push(v.prev); }
    self.postMessage({ id, result }, transfer);
  } catch (err) {
    self.postMessage({ id, error: String((err && err.message) || err) });
  }
};
