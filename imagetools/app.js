import * as ops from './imgops.js';

const $ = (id) => document.getElementById(id);
const store = {
  get(k, d) { try { const v = localStorage.getItem('imagetools.' + k); return v == null ? d : JSON.parse(v); } catch { return d; } },
  set(k, v) { try { localStorage.setItem('imagetools.' + k, JSON.stringify(v)); } catch { /* private mode */ } },
};
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const fmtTime = (ms) => {
  const s = Math.max(1, Math.round(ms / 1000));
  return s < 60 ? `${s} s` : `${Math.floor(s / 60)} min ${String(s % 60).padStart(2, '0')} s`;
};
const fmtBytes = (b) => (b < 1e6 ? `${Math.max(1, Math.round(b / 1e3))} KB` : `${(b / 1e6).toFixed(b < 1e7 ? 2 : 1)} MB`);
const MODEL_MB = { photo: 33.5, art: 9, fast: 2.4 };
const MAX_OUTPUT_PX = 64e6;

let toastTimer;
function toast(msg, ms = 3500) {
  const t = $('toast');
  t.textContent = msg;
  t.classList.add('on');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => t.classList.remove('on'), ms);
}

// ---------- worker ----------
const worker = new Worker(new URL('./worker.js', import.meta.url), { type: 'module' });
let seq = 0;
const pending = new Map();
worker.onmessage = (e) => {
  const { id, result, error, progress } = e.data;
  const p = pending.get(id);
  if (!p) return;
  if (progress) { p.onProgress && p.onProgress(progress); return; }
  pending.delete(id);
  if (error) p.reject(new Error(error)); else p.resolve(result);
};
worker.onerror = (e) => toast('The image engine failed to start. ' + (e.message || ''), 8000);
function call(op, args, onProgress) {
  const id = ++seq;
  return new Promise((resolve, reject) => {
    pending.set(id, { resolve, reject, onProgress });
    worker.postMessage({ id, op, args });
  });
}
window.imagetools = { call }; // handy from the console

// ---------- state ----------
const S = {
  env: null, cur: null, prev: null, w: 0, h: 0, name: 'image', alpha: false,
  canUndo: false, canRedo: false, busy: false, tool: 'upscale', compare: false, split: 0.5, ver: 0,
};
let proxy = null; // small copy of the current image for live previews

function setView(v) {
  if (S.cur && S.cur !== v.cur) S.cur.close();
  if (S.prev && S.prev !== v.prev) S.prev.close();
  Object.assign(S, { cur: v.cur, prev: v.prev, w: v.w, h: v.h, name: v.name, alpha: v.alpha, canUndo: v.canUndo, canRedo: v.canRedo });
  S.ver++;
  proxy = null;
  if (!S.prev) S.compare = false;
  $('empty').hidden = true;
  $('hud').hidden = false;
  if (!X.nameEdited) $('fname').value = `${S.name}-${S.w}x${S.h}`;
  F.zoom = 1; F.fx = 0.5; F.fy = 0.5;
  $('cropZoom').value = 100; $('cropZoomVal').value = '100%';
  refreshAll();
}

function getProxy() {
  if (proxy && proxy.ver === S.ver) return proxy;
  const k = Math.min(1, 1600 / Math.max(S.w, S.h));
  const w = Math.max(1, Math.round(S.w * k)), h = Math.max(1, Math.round(S.h * k));
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  const x = c.getContext('2d', { willReadFrequently: true });
  x.imageSmoothingQuality = 'high';
  x.drawImage(S.cur, 0, 0, w, h);
  proxy = { ver: S.ver, k, im: ops.img(w, h, x.getImageData(0, 0, w, h).data) };
  return proxy;
}
const toBitmap = (im) => createImageBitmap(new ImageData(im.data, im.w, im.h));

function setBusy(b) {
  S.busy = b;
  for (const id of ['openBtn', 'emptyOpen', 'sampleBtn', 'rotL', 'rotR', 'flipH', 'flipV', 'autoEnh', 'resetEnh'])
    $(id).disabled = b || (!S.cur && !['openBtn', 'emptyOpen', 'sampleBtn'].includes(id));
  refreshButtons();
}
function refreshButtons() {
  const no = S.busy || !S.cur;
  $('undoBtn').disabled = S.busy || !S.canUndo;
  $('redoBtn').disabled = S.busy || !S.canRedo;
  $('dlBtn').disabled = no;
  $('copyBtn').disabled = no;
  $('applyEnh').disabled = no || ops.isIdentity(E.p);
  $('applyFit').disabled = no || !(F.tw > 0 && F.th > 0);
  updUp();
}
function refreshAll() {
  refreshButtons();
  updFit();
  if (!ops.isIdentity(E.p)) schedEnh(); else E.preview = null;
  if (S.tool === 'export') schedExport();
  updCompareBtn();
  draw();
}

// ---------- viewer ----------
const cv = $('view'), ctx = cv.getContext('2d');
const V = { s: 1, x: 0, y: 0, key: '', auto: true };
let checker = null;

function display() {
  if (!S.cur) return null;
  const base = { after: S.cur, w: S.w, h: S.h, alpha: S.alpha };
  if (S.tool === 'enhance' && E.preview) return { ...base, after: E.preview, before: S.cur, preview: true };
  if (S.tool === 'resize' && F.tw > 0 && F.th > 0) {
    if (S.w === F.tw && S.h === F.th) return base;
    if (F.mode === 'crop') return { ...base, crop: ops.cropBox(S.w, S.h, F.tw, F.th, F.zoom, F.fx, F.fy) };
    if (F.preview) return { after: F.preview, w: F.tw, h: F.th, alpha: false, preview: true };
  }
  const same = S.prev && Math.abs(S.prev.width / S.prev.height - S.w / S.h) < 0.01;
  return { ...base, before: same ? S.prev : null };
}

function fitView(d) {
  const r = cv.getBoundingClientRect();
  const hud = 64, pad = 20;
  V.s = Math.max(0.005, Math.min((r.width - pad * 2) / d.w, (r.height - pad - hud) / d.h));
  V.x = (r.width - d.w * V.s) / 2;
  V.y = pad + (r.height - pad - hud - d.h * V.s) / 2;
  V.auto = true;
}

function draw() {
  const r = cv.getBoundingClientRect(), dpr = window.devicePixelRatio || 1;
  const W = Math.round(r.width * dpr), H = Math.round(r.height * dpr);
  if (cv.width !== W || cv.height !== H) { cv.width = W; cv.height = H; }
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.clearRect(0, 0, W, H);
  const d = display();
  if (!d) return;
  const key = `${d.w}x${d.h}`;
  if (V.key !== key || V.auto) { V.key = key; fitView(d); }
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  const x = V.x, y = V.y, w = d.w * V.s, h = d.h * V.s;
  if (d.alpha) {
    if (!checker) {
      const c = document.createElement('canvas'); c.width = c.height = 16;
      const g = c.getContext('2d'); g.fillStyle = '#c9c9c9'; g.fillRect(0, 0, 16, 16);
      g.fillStyle = '#efefef'; g.fillRect(0, 0, 8, 8); g.fillRect(8, 8, 8, 8);
      checker = ctx.createPattern(c, 'repeat');
    }
    ctx.fillStyle = checker; ctx.fillRect(x, y, w, h);
  }
  const pixelated = (V.s * d.w / d.after.width) * dpr >= 2;
  ctx.imageSmoothingEnabled = !pixelated;
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(d.after, x, y, w, h);
  if (S.compare && d.before) {
    const sx = x + w * S.split;
    ctx.save();
    ctx.beginPath(); ctx.rect(x, y, sx - x, h); ctx.clip();
    ctx.imageSmoothingEnabled = true;
    if (d.alpha) { ctx.fillStyle = checker; ctx.fillRect(x, y, w, h); }
    ctx.drawImage(d.before, x, y, w, h);
    ctx.restore();
    const top = Math.max(y, 0), bot = Math.min(y + h, r.height);
    ctx.fillStyle = '#fff'; ctx.fillRect(sx - 1, top, 2, bot - top);
    const my = (top + bot) / 2;
    ctx.beginPath(); ctx.arc(sx, my, 16, 0, Math.PI * 2); ctx.fillStyle = '#fff'; ctx.fill();
    ctx.fillStyle = '#141516'; ctx.beginPath();
    ctx.moveTo(sx - 4, my - 6); ctx.lineTo(sx - 10, my); ctx.lineTo(sx - 4, my + 6);
    ctx.moveTo(sx + 4, my - 6); ctx.lineTo(sx + 10, my); ctx.lineTo(sx + 4, my + 6); ctx.fill();
    ctx.font = '600 13px Inter, system-ui, sans-serif';
    const tag = (t, tx, align) => {
      const tw = ctx.measureText(t).width + 16, ty = Math.max(top + 10, 10);
      const lx = align === 'r' ? tx - tw - 10 : tx + 10;
      ctx.fillStyle = 'rgba(20,21,22,.8)'; ctx.beginPath(); ctx.roundRect(lx, ty, tw, 24, 6); ctx.fill();
      ctx.fillStyle = '#fff'; ctx.fillText(t, lx + 8, ty + 16.5);
    };
    if (sx - x > 90) tag('Before', sx, 'r');
    if (x + w - sx > 90) tag(d.preview ? 'Preview' : 'After', sx, 'l');
  }
  if (d.crop) {
    const [cx, cy, cw, ch] = d.crop;
    const X0 = x + cx * V.s, Y0 = y + cy * V.s, CW = cw * V.s, CH = ch * V.s;
    ctx.fillStyle = 'rgba(0,0,0,.55)';
    ctx.beginPath(); ctx.rect(x, y, w, h); ctx.rect(X0, Y0, CW, CH); ctx.fill('evenodd');
    ctx.strokeStyle = 'rgba(255,255,255,.45)'; ctx.lineWidth = 1; ctx.beginPath();
    for (const f of [1 / 3, 2 / 3]) { ctx.moveTo(X0 + CW * f, Y0); ctx.lineTo(X0 + CW * f, Y0 + CH); ctx.moveTo(X0, Y0 + CH * f); ctx.lineTo(X0 + CW, Y0 + CH * f); }
    ctx.stroke();
    ctx.strokeStyle = '#ffd60a'; ctx.lineWidth = 2; ctx.strokeRect(X0, Y0, CW, CH);
  }
  $('zoomVal').textContent = `${Math.round(V.s * dpr * 100)}%`;
  const mp = (d.w * d.h / 1e6).toFixed(1);
  $('info').textContent = `${d.w} × ${d.h} px · ${mp} MP${d.preview ? ' · preview' : ''}`;
}

function zoomAt(px, py, f) {
  const ns = clamp(V.s * f, 0.005, 40);
  V.x = px - (px - V.x) * (ns / V.s);
  V.y = py - (py - V.y) * (ns / V.s);
  V.s = ns;
  V.auto = false;
  draw();
}
const center = () => { const r = cv.getBoundingClientRect(); return [r.width / 2, (r.height - 64) / 2]; };

const ptrs = new Map();
let drag = null;
cv.addEventListener('pointerdown', (e) => {
  const d = display();
  if (!d) return;
  cv.setPointerCapture(e.pointerId);
  ptrs.set(e.pointerId, { x: e.offsetX, y: e.offsetY });
  if (ptrs.size === 2) {
    const [a, b] = [...ptrs.values()];
    drag = { type: 'pinch', dist: Math.hypot(a.x - b.x, a.y - b.y), mx: (a.x + b.x) / 2, my: (a.y + b.y) / 2 };
    return;
  }
  const px = e.offsetX, py = e.offsetY;
  if (S.compare && d.before) {
    const sx = V.x + d.w * V.s * S.split;
    if (Math.abs(px - sx) < 24) { drag = { type: 'split' }; return; }
  }
  if (d.crop) {
    const [cx, cy, cw, ch] = d.crop, ix = (px - V.x) / V.s, iy = (py - V.y) / V.s;
    if (ix >= cx && ix <= cx + cw && iy >= cy && iy <= cy + ch) { drag = { type: 'crop', ix, iy, crop: d.crop }; return; }
  }
  drag = { type: 'pan', px, py, x: V.x, y: V.y };
  cv.classList.add('dragging');
});
cv.addEventListener('pointermove', (e) => {
  if (!ptrs.has(e.pointerId) || !drag) return;
  ptrs.set(e.pointerId, { x: e.offsetX, y: e.offsetY });
  const d = display();
  if (!d) return;
  if (drag.type === 'pinch' && ptrs.size === 2) {
    const [a, b] = [...ptrs.values()];
    const dist = Math.hypot(a.x - b.x, a.y - b.y), mx = (a.x + b.x) / 2, my = (a.y + b.y) / 2;
    V.x += mx - drag.mx; V.y += my - drag.my;
    zoomAt(mx, my, dist / drag.dist);
    Object.assign(drag, { dist, mx, my });
  } else if (drag.type === 'split') {
    S.split = clamp((e.offsetX - V.x) / (d.w * V.s), 0, 1);
    draw();
  } else if (drag.type === 'crop') {
    const [cx, cy, cw, ch] = drag.crop;
    const dx = (e.offsetX - V.x) / V.s - drag.ix, dy = (e.offsetY - V.y) / V.s - drag.iy;
    F.fx = clamp((cx + cw / 2 + dx) / S.w, cw / 2 / S.w, 1 - cw / 2 / S.w);
    F.fy = clamp((cy + ch / 2 + dy) / S.h, ch / 2 / S.h, 1 - ch / 2 / S.h);
    draw();
  } else if (drag.type === 'pan') {
    V.x = drag.x + e.offsetX - drag.px; V.y = drag.y + e.offsetY - drag.py; V.auto = false;
    draw();
  }
});
const endPtr = (e) => {
  ptrs.delete(e.pointerId);
  if (ptrs.size < 2 && drag && drag.type === 'pinch') drag = null;
  if (!ptrs.size) { drag = null; cv.classList.remove('dragging'); }
};
cv.addEventListener('pointerup', endPtr);
cv.addEventListener('pointercancel', endPtr);
cv.addEventListener('wheel', (e) => { if (!S.cur) return; e.preventDefault(); zoomAt(e.offsetX, e.offsetY, Math.exp(-e.deltaY * 0.0015)); }, { passive: false });
new ResizeObserver(() => draw()).observe($('stage'));

function updCompareBtn() {
  const d = display();
  const can = !!(d && d.before);
  $('cmpBtn').disabled = !can;
  $('cmpBtn').setAttribute('aria-pressed', String(can && S.compare));
}
function toggleCompare(on = !S.compare) { S.compare = on; updCompareBtn(); draw(); }
$('cmpBtn').onclick = () => toggleCompare();
$('fitBtn').onclick = () => { V.auto = true; draw(); };
$('oneBtn').onclick = () => { const [cx, cy] = center(); zoomAt(cx, cy, 1 / (window.devicePixelRatio || 1) / V.s); };
$('zoomIn').onclick = () => { const [cx, cy] = center(); zoomAt(cx, cy, 1.5); };
$('zoomOut').onclick = () => { const [cx, cy] = center(); zoomAt(cx, cy, 1 / 1.5); };

// ---------- tabs ----------
const TOOLS = ['upscale', 'resize', 'enhance', 'export'];
function setTool(t) {
  S.tool = t;
  for (const k of TOOLS) {
    $('t-' + k).setAttribute('aria-selected', String(k === t));
    $('p-' + k).hidden = k !== t;
  }
  store.set('tool', t);
  if (t === 'resize') updFit();
  if (t === 'enhance' && !ops.isIdentity(E.p)) schedEnh();
  if (t === 'export') schedExport();
  updCompareBtn();
  draw();
}
for (const k of TOOLS) $('t-' + k).onclick = () => setTool(k);
document.querySelector('.tabs').addEventListener('keydown', (e) => {
  const i = TOOLS.indexOf(S.tool);
  if (e.key === 'ArrowRight' || e.key === 'ArrowLeft') {
    const n = TOOLS[(i + (e.key === 'ArrowRight' ? 1 : 3)) % 4];
    setTool(n); $('t-' + n).focus();
  }
});

function seg(id, value, onPick) {
  const el = $(id);
  const set = (v) => { for (const b of el.querySelectorAll('button')) b.setAttribute('aria-pressed', String(b.dataset.v === String(v))); };
  el.addEventListener('click', (e) => { const b = e.target.closest('button'); if (!b || b.disabled) return; set(b.dataset.v); onPick(b.dataset.v); });
  set(value);
  return set;
}

// ---------- upscale ----------
const U = { model: store.get('model', 'photo'), scale: store.get('scale', '4'), width: store.get('upWidth', 0), texture: 0, backend: store.get('backend', 'auto') };
for (const r of document.querySelectorAll('input[name=model]')) {
  r.checked = r.value === U.model;
  r.onchange = () => { U.model = r.value; store.set('model', U.model); updUp(); };
}
const setScale = seg('scaleSeg', U.scale, (v) => { U.scale = v; store.set('scale', v); $('upWidthRow').hidden = v !== 'w'; updUp(); });
$('upWidthRow').hidden = U.scale !== 'w';
$('upWidth').oninput = () => { U.width = +$('upWidth').value; store.set('upWidth', U.width); updUp(); };
$('texture').oninput = () => { U.texture = +$('texture').value; $('textureVal').value = U.texture + '%'; };
$('backend').value = U.backend;
$('backend').onchange = () => { U.backend = $('backend').value; store.set('backend', U.backend); updUp(); };

function upTarget() {
  if (!S.cur) return null;
  if (U.scale === 'w') {
    const tw = Math.round(U.width || S.w * 2);
    return { tw, th: Math.max(1, Math.round((S.h * tw) / S.w)) };
  }
  return { tw: Math.round(S.w * +U.scale), th: Math.round(S.h * +U.scale) };
}
const backendNow = () => (U.backend === 'auto' ? (S.env && S.env.webgpu ? 'webgpu' : 'wasm') : U.backend);

function updUp() {
  const t = upTarget();
  const out = $('upOut'), eta = $('upEta');
  let ok = !!t;
  if (!t) { out.textContent = '–'; eta.textContent = 'Open an image to start'; }
  else {
    out.textContent = `${t.tw} × ${t.th}`;
    const mp = (t.tw * t.th) / 1e6;
    if (t.tw * t.th > MAX_OUTPUT_PX) { eta.textContent = `${mp.toFixed(0)} MP is too big for a browser tab (max 64 MP)`; ok = false; }
    else if (t.tw <= S.w) { eta.textContent = 'Pick a size larger than the image'; ok = false; }
    else if (t.tw > S.w * 16) { eta.textContent = 'At most 16× in one go'; ok = false; }
    else {
      const be = backendNow();
      const bench = store.get('bench', {})[U.model + ':' + be];
      let inMP = (S.w * S.h) / 1e6;
      if (t.tw > S.w * 4.05) inMP += (t.tw * t.th) / 16e6;
      const parts = [`${mp.toFixed(1)} MP`];
      if (bench) parts.push(`about ${fmtTime(bench * inMP)} on ${be === 'webgpu' ? 'GPU' : 'CPU'}`);
      else if (!store.get('loaded', {})[U.model]) parts.push(`first run downloads ${MODEL_MB[U.model]} MB`);
      eta.textContent = parts.join(' · ');
    }
  }
  if (U.scale === 'w' && S.cur && !$('upWidth').value) $('upWidth').value = t ? t.tw : '';
  $('runUp').disabled = S.busy || !ok;
}

function showEngine() {
  const e = S.env;
  if (!e) return;
  let msg = e.webgpu ? `GPU available${e.adapter ? ` (${e.adapter})` : ''}.` : 'No WebGPU here, so the CPU does the work: slower but fine for small images.';
  if (!e.webgpu) msg += e.threads > 1 ? ` Using ${e.threads} threads.` : ' Chrome or Edge on a computer with a GPU is much faster.';
  $('engine').textContent = msg;
  if (e.encoders['image/avif']) $('fmtSeg').querySelector('[data-v="image/avif"]').hidden = false;
  if (!e.encoders['image/webp']) $('fmtSeg').querySelector('[data-v="image/webp"]').hidden = true;
}

async function runUpscale() {
  const t = upTarget();
  if (!t) return;
  const backend = backendNow();
  const t0 = performance.now();
  setBusy(true);
  $('upProg').hidden = false;
  const bar = $('upBar'), st = $('upStatus');
  bar.style.width = '0%';
  st.textContent = 'Starting…';
  const passes = t.tw > S.w * 4.05 ? 2 : 1;
  const onProg = (p) => {
    if (p.phase === 'download') {
      bar.style.width = (p.total ? (p.loaded / p.total) * 100 : 5) + '%';
      st.textContent = `Downloading model: ${(p.loaded / 1e6).toFixed(1)} of ${p.total ? (p.total / 1e6).toFixed(1) : '?'} MB`;
    } else if (p.phase === 'init') {
      st.textContent = `Preparing the ${p.backend === 'webgpu' ? 'GPU' : 'CPU'}…`;
    } else if (p.phase === 'tiles') {
      const frac = (p.pass - 1 + p.done / p.total) / passes;
      bar.style.width = (frac * 100).toFixed(1) + '%';
      const left = (p.ms / p.done) * (p.total - p.done);
      st.textContent = `${passes > 1 ? `Pass ${p.pass} of 2 · ` : ''}Tile ${p.done} of ${p.total} · ${p.done < p.total ? `about ${fmtTime(left)} left` : 'done'}`;
      if (p.done === p.total && p.pass === 1) {
        const b = store.get('bench', {});
        b[U.model + ':' + backend] = p.ms / (p.inputPx / 1e6);
        store.set('bench', b);
        const l = store.get('loaded', {}); l[U.model] = true; store.set('loaded', l);
      }
    } else if (p.phase === 'fallback') {
      toast('The GPU could not run this model, so the CPU is finishing the job.', 6000);
    } else if (p.phase === 'finish') {
      st.textContent = 'Finishing…';
    }
  };
  try {
    const r = await call('upscale', { model: U.model, tw: t.tw, th: t.th, texture: U.texture / 100, backend }, onProg);
    setView(r.view);
    toggleCompare(true);
    S.split = 0.5;
    draw();
    toast(`Upscaled to ${t.tw} × ${t.th} in ${fmtTime(performance.now() - t0)}${r.backend !== backend ? ' (on CPU)' : ''}. Drag the line to compare.`);
  } catch (err) {
    toast(err.message === 'cancelled' ? 'Upscale cancelled.' : `Upscale failed: ${err.message}`, 7000);
  } finally {
    $('upProg').hidden = true;
    setBusy(false);
  }
}
$('runUp').onclick = runUpscale;
$('cancelUp').onclick = () => { worker.postMessage({ op: 'cancel' }); $('upStatus').textContent = 'Cancelling…'; };

// ---------- resize ----------
const F = { preset: store.get('preset', '1080x1920'), tw: 1080, th: 1920, mode: store.get('fitMode', 'crop'), zoom: 1, fx: 0.5, fy: 0.5, color: '#000000', preview: null, job: 0 };
if (F.preset !== 'custom') [F.tw, F.th] = F.preset.split('x').map(Number);
else [F.tw, F.th] = store.get('custom', [1080, 1920]);
$('preset').value = F.preset;
$('fw').value = F.tw; $('fh').value = F.th;
$('preset').onchange = () => {
  F.preset = $('preset').value; store.set('preset', F.preset);
  if (F.preset !== 'custom') { [F.tw, F.th] = F.preset.split('x').map(Number); $('fw').value = F.tw; $('fh').value = F.th; }
  updFit();
};
for (const id of ['fw', 'fh']) $(id).oninput = () => {
  F.tw = Math.round(+$('fw').value); F.th = Math.round(+$('fh').value);
  F.preset = 'custom'; $('preset').value = 'custom'; store.set('preset', 'custom'); store.set('custom', [F.tw, F.th]);
  updFit();
};
seg('fitSeg', F.mode, (v) => { F.mode = v; store.set('fitMode', v); updFit(); });
$('cropZoom').oninput = () => { F.zoom = +$('cropZoom').value / 100; $('cropZoomVal').value = $('cropZoom').value + '%'; updFit(); };
$('fillColor').oninput = () => { F.color = $('fillColor').value; updFit(); };

function enlargement() {
  if (!S.cur || !(F.tw > 0 && F.th > 0)) return 1;
  if (F.mode === 'crop') return F.tw / ops.cropBox(S.w, S.h, F.tw, F.th, F.zoom, F.fx, F.fy)[2];
  if (F.mode === 'scale') return Math.max(F.tw / S.w, F.th / S.h);
  return Math.min(F.tw / S.w, F.th / S.h);
}
function updFit() {
  $('zoomRow').hidden = $('cropHint').hidden = F.mode !== 'crop';
  $('colorRow').hidden = F.mode !== 'pad';
  const valid = F.tw > 0 && F.th > 0 && F.tw * F.th <= MAX_OUTPUT_PX;
  const f = enlargement();
  const warn = $('enlargeWarn');
  if (S.cur && valid && f > 1.15) {
    warn.hidden = false; $('upFirst').hidden = false;
    warn.textContent = `This stretches the picture ${f.toFixed(1)}×, so it will look soft. Upscale with AI first for a sharp result.`;
  } else { warn.hidden = true; $('upFirst').hidden = true; }
  $('applyFit').disabled = S.busy || !S.cur || !valid;
  if (S.tool !== 'resize' || !S.cur) return;
  if (F.mode === 'crop' || !valid || (S.w === F.tw && S.h === F.th)) { if (F.preview) F.preview.close(); F.preview = null; updCompareBtn(); draw(); return; }
  const job = ++F.job;
  requestAnimationFrame(async () => {
    if (job !== F.job) return;
    const p = getProxy();
    const k = Math.min(1, 1200 / Math.max(F.tw, F.th));
    const im = ops.fit(p.im, Math.max(1, Math.round(F.tw * k)), Math.max(1, Math.round(F.th * k)), { mode: F.mode, color: hexRGBA(F.color) });
    const bmp = await toBitmap(im);
    if (job !== F.job) { bmp.close(); return; }
    if (F.preview) F.preview.close();
    F.preview = bmp;
    updCompareBtn();
    draw();
  });
}
const hexRGBA = (h) => [parseInt(h.slice(1, 3), 16), parseInt(h.slice(3, 5), 16), parseInt(h.slice(5, 7), 16), 255];

$('applyFit').onclick = () => run(() => call('fit', { tw: F.tw, th: F.th, mode: F.mode, zoom: F.zoom, fx: F.fx, fy: F.fy, color: hexRGBA(F.color) }), `Resized to ${F.tw} × ${F.th}.`);
$('upFirst').onclick = () => {
  const f = enlargement();
  if (f <= 4) { const s = f <= 2 ? '2' : f <= 3 ? '3' : '4'; U.scale = s; setScale(s); $('upWidthRow').hidden = true; }
  else { U.scale = 'w'; setScale('w'); U.width = Math.ceil(S.w * f); $('upWidth').value = U.width; $('upWidthRow').hidden = false; }
  store.set('scale', U.scale);
  setTool('upscale');
  updUp();
  toast('Upscale first, then come back to Resize: your crop position is kept.');
};
$('rotL').onclick = () => run(() => call('rotate', { turns: -1 }));
$('rotR').onclick = () => run(() => call('rotate', { turns: 1 }));
$('flipH').onclick = () => run(() => call('flip', { horizontal: true }));
$('flipV').onclick = () => run(() => call('flip', { horizontal: false }));

async function run(fn, msg) {
  if (S.busy || !S.cur) return;
  setBusy(true);
  const keep = { fx: F.fx, fy: F.fy };
  try {
    const v = await fn();
    setView(v);
    if (msg) toast(msg);
  } catch (err) {
    toast(`Something went wrong: ${err.message}`, 7000);
    Object.assign(F, keep);
  } finally { setBusy(false); }
}

// ---------- enhance ----------
const SLIDERS = [
  ['exposure', 'Exposure', -2, 2, 0.05, (v) => `${v > 0 ? '+' : ''}${v.toFixed(2)} EV`],
  ['contrast', 'Contrast', -100, 100, 1],
  ['highlights', 'Highlights', -100, 100, 1],
  ['shadows', 'Shadows', -100, 100, 1],
  ['warmth', 'Warmth', -100, 100, 1],
  ['tint', 'Tint (green ↔ magenta)', -100, 100, 1],
  ['vibrance', 'Vibrance', -100, 100, 1],
  ['saturation', 'Saturation', -100, 100, 1],
  ['sharpen', 'Sharpen', 0, 200, 1],
  ['radius', 'Sharpen radius', 0.5, 4, 0.1, (v) => `${v.toFixed(1)} px`],
];
const E = { p: { ...ops.ENHANCE_DEFAULT }, preview: null, job: 0 };
const fmtSl = (s, v) => (s[5] ? s[5](v) : `${v > 0 ? '+' : ''}${v}`);
$('sliders').innerHTML = SLIDERS.map((s) => `<label class="slider">${s[1]}<output id="o-${s[0]}"></output><input type="range" id="s-${s[0]}" min="${s[2]}" max="${s[3]}" step="${s[4]}"></label>`).join('');
function syncSliders() {
  for (const s of SLIDERS) { $('s-' + s[0]).value = E.p[s[0]]; $('o-' + s[0]).value = fmtSl(s, E.p[s[0]]); }
}
for (const s of SLIDERS) {
  const el = $('s-' + s[0]);
  el.oninput = () => { E.p[s[0]] = +el.value; $('o-' + s[0]).value = fmtSl(s, E.p[s[0]]); schedEnh(); };
  el.ondblclick = () => { E.p[s[0]] = ops.ENHANCE_DEFAULT[s[0]]; syncSliders(); schedEnh(); };
}
syncSliders();
$('autoEnh').onclick = () => { if (!S.cur) return; E.p = ops.autoParams(getProxy().im); syncSliders(); schedEnh(); toggleCompare(true); };
$('resetEnh').onclick = () => { E.p = { ...ops.ENHANCE_DEFAULT }; syncSliders(); schedEnh(); };
function schedEnh() {
  refreshButtonsLite();
  const job = ++E.job;
  requestAnimationFrame(async () => {
    if (job !== E.job || !S.cur) return;
    if (ops.isIdentity(E.p)) { if (E.preview) E.preview.close(); E.preview = null; updCompareBtn(); draw(); return; }
    const p = getProxy();
    const im = ops.enhance(p.im, { ...E.p, radius: Math.max(0.5, E.p.radius * p.k) });
    const bmp = await toBitmap(im);
    if (job !== E.job) { bmp.close(); return; }
    if (E.preview) E.preview.close();
    E.preview = bmp;
    updCompareBtn();
    draw();
  });
}
function refreshButtonsLite() { $('applyEnh').disabled = S.busy || !S.cur || ops.isIdentity(E.p); }
$('applyEnh').onclick = async () => {
  const p = { ...E.p };
  await run(() => call('enhance', { params: p }), 'Enhancements applied.');
  E.p = { ...ops.ENHANCE_DEFAULT };
  syncSliders();
  if (E.preview) E.preview.close();
  E.preview = null;
  refreshButtons(); updCompareBtn(); draw();
};

// ---------- export ----------
const EXT = { 'image/jpeg': '.jpg', 'image/webp': '.webp', 'image/png': '.png', 'image/avif': '.avif' };
const X = { type: store.get('fmt', 'image/jpeg'), q: store.get('q', 92), limit: store.get('limitOn', false), mb: store.get('limitMB', 2), bg: '#ffffff', last: null, timer: 0, nameEdited: false, job: 0 };
seg('fmtSeg', X.type, (v) => { X.type = v; store.set('fmt', v); schedExport(); });
$('quality').value = X.q; $('qualVal').value = X.q;
$('quality').oninput = () => { X.q = +$('quality').value; $('qualVal').value = X.q; store.set('q', X.q); schedExport(); };
$('limitOn').checked = X.limit;
$('limitOn').onchange = () => { X.limit = $('limitOn').checked; store.set('limitOn', X.limit); schedExport(); };
$('limitMB').value = X.mb;
$('limitMB').oninput = () => { X.mb = +$('limitMB').value; store.set('limitMB', X.mb); schedExport(); };
$('jpgBg').oninput = () => { X.bg = $('jpgBg').value; schedExport(); };
$('fname').oninput = () => { X.nameEdited = true; };
const encArgs = () => ({ type: X.type, quality: X.q / 100, maxBytes: X.limit && X.mb > 0 ? X.mb * 1e6 : 0, bg: X.bg });
const encKey = () => JSON.stringify([S.ver, encArgs()]);
function schedExport() {
  $('qualRow').hidden = X.type === 'image/png';
  $('bgRow').hidden = !(X.type === 'image/jpeg' && S.alpha);
  clearTimeout(X.timer);
  if (!S.cur) return;
  if (X.last && X.last.key === encKey()) return showExport();
  $('expSize').textContent = '…';
  $('expInfo').textContent = 'Measuring size';
  X.timer = setTimeout(async () => {
    const key = encKey(), job = ++X.job;
    try {
      const r = await call('encode', encArgs());
      if (job !== X.job) return;
      X.last = { key, ...r };
      showExport();
    } catch (err) { $('expSize').textContent = '–'; $('expInfo').textContent = err.message; }
  }, 350);
}
function showExport() {
  const r = X.last;
  const fmt = (r.type.split('/')[1] || '').toUpperCase().replace('JPEG', 'JPEG');
  $('expSize').textContent = fmtBytes(r.blob.size);
  let info = `${S.w} × ${S.h} · ${fmt}`;
  if (r.type !== 'image/png') info += ` · quality ${Math.round(r.quality * 100)}`;
  if (r.type !== X.type) info += ' (this browser cannot write the chosen format)';
  if (!r.fits) info += ` · still over ${X.mb} MB: make the image smaller`;
  $('expInfo').textContent = info;
}
async function currentBlob() {
  if (X.last && X.last.key === encKey()) return X.last;
  const key = encKey();
  const r = await call('encode', encArgs());
  X.last = { key, ...r };
  showExport();
  return X.last;
}
$('dlBtn').onclick = async () => {
  if (!S.cur) return;
  $('dlBtn').disabled = true;
  try {
    const r = await currentBlob();
    const name = ($('fname').value.trim() || S.name).replace(/[\\/:*?"<>|]+/g, '-') + (EXT[r.type] || '.png');
    const a = document.createElement('a');
    a.href = URL.createObjectURL(r.blob);
    a.download = name;
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 30000);
    toast(`Saved ${name} (${fmtBytes(r.blob.size)}).`);
  } catch (err) { toast(`Export failed: ${err.message}`, 7000); }
  finally { $('dlBtn').disabled = S.busy || !S.cur; }
};
$('copyBtn').onclick = async () => {
  if (!S.cur) return;
  try {
    const blob = call('encode', { type: 'image/png' }).then((r) => r.blob);
    await navigator.clipboard.write([new ClipboardItem({ 'image/png': blob })]);
    toast('Copied as PNG. Paste it into any app.');
  } catch (err) { toast('This browser blocked copying images. Use Download instead.', 6000); }
};

// ---------- open, undo, keys ----------
async function openBlob(blob, name) {
  if (S.busy) return;
  setBusy(true);
  try {
    X.nameEdited = false;
    const v = await call('load', { blob, name });
    S.compare = false;
    setView(v);
    if (S.w * S.h > 40e6) toast('Large image: upscaling may hit the 64 MP limit, so try 2×.', 6000);
  } catch (err) {
    toast(`Could not open this file. ${/decode|source|state/i.test(err.message) ? 'The browser cannot read this format; try JPEG or PNG.' : err.message}`, 7000);
  } finally { setBusy(false); }
}
$('openBtn').onclick = $('emptyOpen').onclick = () => $('file').click();
$('file').onchange = () => { const f = $('file').files[0]; if (f) openBlob(f, f.name); $('file').value = ''; };
$('sampleBtn').onclick = async () => {
  const r = await fetch(new URL('sample.jpg', import.meta.url));
  openBlob(await r.blob(), 'sample-frame');
};
const stage = $('stage');
stage.addEventListener('dragover', (e) => { e.preventDefault(); stage.classList.add('over'); });
stage.addEventListener('dragleave', () => stage.classList.remove('over'));
stage.addEventListener('drop', (e) => {
  e.preventDefault(); stage.classList.remove('over');
  const f = [...e.dataTransfer.files].find((x) => x.type.startsWith('image/')) || e.dataTransfer.files[0];
  if (f) openBlob(f, f.name);
});
window.addEventListener('paste', (e) => {
  const f = [...(e.clipboardData ? e.clipboardData.files : [])].find((x) => x.type.startsWith('image/'));
  if (f) { e.preventDefault(); openBlob(f, f.name && f.name !== 'image.png' ? f.name : 'pasted'); }
});
$('undoBtn').onclick = () => run(() => call('undo'));
$('redoBtn').onclick = () => run(() => call('redo'));
window.addEventListener('keydown', (e) => {
  if (e.target.closest('input,select,textarea')) return;
  const mod = e.ctrlKey || e.metaKey, k = e.key.toLowerCase();
  if (mod && k === 'z') { e.preventDefault(); if (e.shiftKey) { if (S.canRedo) $('redoBtn').click(); } else if (S.canUndo) $('undoBtn').click(); }
  else if (mod && k === 'y') { e.preventDefault(); if (S.canRedo) $('redoBtn').click(); }
  else if (mod || !S.cur) return;
  else if (k === 'c') toggleCompare();
  else if (k === '0') $('fitBtn').click();
  else if (k === '1') $('oneBtn').click();
  else if (k === '+' || k === '=') $('zoomIn').click();
  else if (k === '-') $('zoomOut').click();
});

// ---------- start ----------
setTool(store.get('tool', 'upscale'));
setBusy(false);
call('init').then((env) => { S.env = env; showEngine(); updUp(); }).catch((err) => toast('Startup check failed: ' + err.message));
