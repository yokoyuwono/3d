// Pixel operations on RGBA images: {w, h, data: Uint8ClampedArray}.
// No DOM use, so the same code runs in the page (previews) and in the worker
// (full resolution). Resampling follows Pillow's algorithm so results match
// tools/imagetools.py.

export const img = (w, h, data) => ({ w, h, data: data || new Uint8ClampedArray(w * h * 4) });

export function hasAlpha(im) {
  const d = im.data;
  for (let i = 3; i < d.length; i += 4) if (d[i] !== 255) return true;
  return false;
}

const sinc = (x) => (x === 0 ? 1 : Math.sin(Math.PI * x) / (Math.PI * x));
const FILTERS = {
  lanczos: { support: 3, f: (x) => (x > -3 && x < 3 ? sinc(x) * sinc(x / 3) : 0) },
  bilinear: { support: 1, f: (x) => { x = Math.abs(x); return x < 1 ? 1 - x : 0; } },
};

// Coefficients for one axis (Pillow precompute_coeffs).
function coeffs(inSize, in0, in1, outSize, filter) {
  const scale = (in1 - in0) / outSize;
  const fs = Math.max(scale, 1);
  const support = filter.support * fs;
  const ksize = Math.ceil(support) * 2 + 1;
  const bounds = new Int32Array(outSize * 2);
  const k = new Float32Array(outSize * ksize);
  for (let xx = 0; xx < outSize; xx++) {
    const center = in0 + (xx + 0.5) * scale;
    let xmin = Math.trunc(center - support + 0.5); if (xmin < 0) xmin = 0;
    let xmax = Math.trunc(center + support + 0.5); if (xmax > inSize) xmax = inSize;
    xmax -= xmin;
    let ww = 0;
    const o = xx * ksize;
    for (let x = 0; x < xmax; x++) { const w = filter.f((x + xmin - center + 0.5) / fs); k[o + x] = w; ww += w; }
    if (ww !== 0) for (let x = 0; x < xmax; x++) k[o + x] /= ww;
    bounds[xx * 2] = xmin; bounds[xx * 2 + 1] = xmax;
  }
  return { bounds, k, ksize };
}

// Resize (optionally a sub-box of the source) with Lanczos or bilinear.
export function resize(src, dw, dh, box = [0, 0, src.w, src.h], filter = 'lanczos') {
  const F = FILTERS[filter];
  const [bx, by, bw, bh] = box;
  const alpha = hasAlpha(src);
  let s = src;
  if (alpha) s = premultiply(src);
  const cy = coeffs(s.h, by, by + bh, dh, F);
  // rows actually needed by the vertical pass
  const y0 = cy.bounds[0], y1 = cy.bounds[(dh - 1) * 2] + cy.bounds[(dh - 1) * 2 + 1];
  const mid = img(dw, y1 - y0);
  {
    const { bounds, k, ksize } = coeffs(s.w, bx, bx + bw, dw, F);
    const sd = s.data, md = mid.data, sw = s.w;
    for (let y = y0; y < y1; y++) {
      const srow = y * sw * 4, mrow = (y - y0) * dw * 4;
      for (let x = 0; x < dw; x++) {
        const xmin = bounds[x * 2], n = bounds[x * 2 + 1], o = x * ksize;
        let r = 0, g = 0, b = 0, a = 0;
        for (let i = 0, p = srow + xmin * 4; i < n; i++, p += 4) {
          const w = k[o + i]; r += sd[p] * w; g += sd[p + 1] * w; b += sd[p + 2] * w; a += sd[p + 3] * w;
        }
        const q = mrow + x * 4;
        md[q] = r; md[q + 1] = g; md[q + 2] = b; md[q + 3] = a; // clamped array rounds and clips
      }
    }
  }
  const out = img(dw, dh);
  {
    const { bounds, k, ksize } = cy;
    const md = mid.data, od = out.data, rs = dw * 4;
    for (let y = 0; y < dh; y++) {
      const ymin = bounds[y * 2] - y0, n = bounds[y * 2 + 1], o = y * ksize;
      for (let x = 0; x < dw; x++) {
        let r = 0, g = 0, b = 0, a = 0;
        for (let i = 0, p = ymin * rs + x * 4; i < n; i++, p += rs) {
          const w = k[o + i]; r += md[p] * w; g += md[p + 1] * w; b += md[p + 2] * w; a += md[p + 3] * w;
        }
        const q = (y * dw + x) * 4;
        od[q] = r; od[q + 1] = g; od[q + 2] = b; od[q + 3] = a;
      }
    }
  }
  return alpha ? unpremultiply(out) : out;
}

function premultiply(im) {
  const o = img(im.w, im.h), s = im.data, d = o.data;
  for (let i = 0; i < s.length; i += 4) {
    const a = s[i + 3];
    d[i] = (s[i] * a) / 255; d[i + 1] = (s[i + 1] * a) / 255; d[i + 2] = (s[i + 2] * a) / 255; d[i + 3] = a;
  }
  return o;
}
function unpremultiply(im) {
  const d = im.data;
  for (let i = 0; i < d.length; i += 4) {
    const a = d[i + 3];
    if (a && a < 255) { const f = 255 / a; d[i] *= f; d[i + 1] *= f; d[i + 2] *= f; }
  }
  return im;
}

// Separable Gaussian blur (three box passes) on RGBA, in place on a copy.
export function blur(im, sigma) {
  const r = Math.max(1, Math.round(Math.sqrt((12 * sigma * sigma) / 3 + 1) / 2));
  let a = new Float32Array(im.data), b = new Float32Array(a.length);
  for (let pass = 0; pass < 3; pass++) {
    boxH(a, b, im.w, im.h, r); boxV(b, a, im.w, im.h, r);
  }
  return img(im.w, im.h, new Uint8ClampedArray(a));
}
function boxH(s, d, w, h, r) {
  const n = 2 * r + 1;
  for (let y = 0; y < h; y++) {
    const row = y * w * 4;
    for (let c = 0; c < 4; c++) {
      let acc = 0;
      for (let i = -r; i <= r; i++) acc += s[row + Math.min(w - 1, Math.max(0, i)) * 4 + c];
      for (let x = 0; x < w; x++) {
        d[row + x * 4 + c] = acc / n;
        acc += s[row + Math.min(w - 1, x + r + 1) * 4 + c] - s[row + Math.max(0, x - r) * 4 + c];
      }
    }
  }
}
function boxV(s, d, w, h, r) {
  const n = 2 * r + 1, rs = w * 4;
  for (let x = 0; x < w; x++) {
    for (let c = 0; c < 4; c++) {
      const col = x * 4 + c;
      let acc = 0;
      for (let i = -r; i <= r; i++) acc += s[Math.min(h - 1, Math.max(0, i)) * rs + col];
      for (let y = 0; y < h; y++) {
        d[y * rs + col] = acc / n;
        acc += s[Math.min(h - 1, y + r + 1) * rs + col] - s[Math.max(0, y - r) * rs + col];
      }
    }
  }
}

// ---------- geometry ----------

export function rotate(im, quarterTurns) {
  const t = ((quarterTurns % 4) + 4) % 4;
  if (!t) return im;
  const { w, h } = im, s = new Uint32Array(im.data.buffer, im.data.byteOffset, w * h);
  const W = t === 2 ? w : h, H = t === 2 ? h : w;
  const out = img(W, H), d = new Uint32Array(out.data.buffer);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const v = s[y * w + x];
    if (t === 1) d[x * W + (h - 1 - y)] = v;          // clockwise
    else if (t === 2) d[(h - 1 - y) * W + (w - 1 - x)] = v;
    else d[(w - 1 - x) * W + y] = v;                  // counter-clockwise
  }
  return out;
}

export function flip(im, horizontal) {
  const { w, h } = im, s = new Uint32Array(im.data.buffer, im.data.byteOffset, w * h);
  const out = img(w, h), d = new Uint32Array(out.data.buffer);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++)
    d[y * w + x] = horizontal ? s[y * w + (w - 1 - x)] : s[(h - 1 - y) * w + x];
  return out;
}

// Crop box (source pixels) for "fill" mode: target aspect, zoom >= 1, focus 0..1.
export function cropBox(w, h, tw, th, zoom = 1, fx = 0.5, fy = 0.5) {
  const s = Math.max(tw / w, th / h) * zoom;
  const cw = tw / s, ch = th / s;
  const x = Math.min(Math.max(fx * w - cw / 2, 0), w - cw);
  const y = Math.min(Math.max(fy * h - ch / 2, 0), h - ch);
  return [x, y, cw, ch];
}

function over(dst, src, ox, oy) {
  const d = dst.data, s = src.data;
  for (let y = 0; y < src.h; y++) {
    const dy = y + oy; if (dy < 0 || dy >= dst.h) continue;
    for (let x = 0; x < src.w; x++) {
      const dx = x + ox; if (dx < 0 || dx >= dst.w) continue;
      const p = (y * src.w + x) * 4, q = (dy * dst.w + dx) * 4, a = s[p + 3] / 255;
      if (a === 1) { d[q] = s[p]; d[q + 1] = s[p + 1]; d[q + 2] = s[p + 2]; d[q + 3] = 255; continue; }
      const da = d[q + 3] / 255, oa = a + da * (1 - a);
      if (!oa) continue;
      for (let c = 0; c < 3; c++) d[q + c] = (s[p + c] * a + d[q + c] * da * (1 - a)) / oa;
      d[q + 3] = oa * 255;
    }
  }
}

// mode: 'crop' | 'blur' | 'pad' | 'scale'
export function fit(im, tw, th, { mode = 'crop', zoom = 1, fx = 0.5, fy = 0.5, color = [0, 0, 0, 255] } = {}) {
  if (mode === 'scale') return resize(im, tw, th);
  if (mode === 'crop') return resize(im, tw, th, cropBox(im.w, im.h, tw, th, zoom, fx, fy));
  const s = Math.min(tw / im.w, th / im.h);
  const fw = Math.max(1, Math.round(im.w * s)), fh = Math.max(1, Math.round(im.h * s));
  let bg;
  if (mode === 'blur') {
    const box = cropBox(im.w, im.h, tw, th);
    const sw = Math.max(2, Math.round(tw / 10)), sh = Math.max(2, Math.round(th / 10));
    let small = resize(im, sw, sh, box, 'bilinear');
    small = blur(small, 2.5);
    bg = resize(small, tw, th, [0, 0, sw, sh], 'bilinear');
    const d = bg.data;
    for (let i = 0; i < d.length; i += 4) { d[i] *= 0.72; d[i + 1] *= 0.72; d[i + 2] *= 0.72; d[i + 3] = 255; }
  } else {
    bg = img(tw, th);
    const d = new Uint32Array(bg.data.buffer);
    const [r, g, b, a] = color;
    d.fill(((a << 24) | (b << 16) | (g << 8) | r) >>> 0);
  }
  over(bg, resize(im, fw, fh), Math.round((tw - fw) / 2), Math.round((th - fh) / 2));
  return bg;
}

export function blend(a, b, t) { // a*(1-t) + b*t, keeps a's alpha
  const out = img(a.w, a.h), o = out.data, x = a.data, y = b.data;
  for (let i = 0; i < o.length; i += 4) {
    o[i] = x[i] + (y[i] - x[i]) * t; o[i + 1] = x[i + 1] + (y[i + 1] - x[i + 1]) * t;
    o[i + 2] = x[i + 2] + (y[i + 2] - x[i + 2]) * t; o[i + 3] = x[i + 3];
  }
  return out;
}

// ---------- enhance ----------

export const ENHANCE_DEFAULT = {
  exposure: 0, contrast: 0, highlights: 0, shadows: 0, warmth: 0, tint: 0,
  vibrance: 0, saturation: 0, sharpen: 0, radius: 1, levels: null,
};

const toLin = (v) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4);
const toSrgb = (v) => (v <= 0.0031308 ? v * 12.92 : 1.055 * v ** (1 / 2.4) - 0.055);

// Auto: per-channel black/white points (half per-channel, half shared, so casts
// are reduced without draining sunsets), capped so night shots are not blown up.
export function autoParams(im) {
  const hist = [new Uint32Array(256), new Uint32Array(256), new Uint32Array(256)];
  const d = im.data;
  let n = 0;
  for (let i = 0; i < d.length; i += 4) {
    if (d[i + 3] < 128) continue;
    hist[0][d[i]]++; hist[1][d[i + 1]]++; hist[2][d[i + 2]]++; n++;
  }
  if (!n) return { ...ENHANCE_DEFAULT };
  const pct = (h, p) => { let acc = 0; const t = n * p; for (let v = 0; v < 256; v++) { acc += h[v]; if (acc > t) return v; } return 255; };
  const lo = hist.map((h) => pct(h, 0.003)), hi = hist.map((h) => pct(h, 0.997));
  const loS = Math.min(...lo), hiS = Math.max(...hi);
  const levels = [0, 1, 2].map((c) => {
    let l = (lo[c] + loS) / 2, hgh = (hi[c] + hiS) / 2;
    l = Math.min(l, 48); hgh = Math.max(hgh, 190);
    if (255 / (hgh - l) > 1.6) { const mid = (l + hgh) / 2, half = 255 / 1.6 / 2; l = Math.max(0, mid - half); hgh = Math.min(255, mid + half); }
    return [l / 255, hgh / 255];
  });
  // Gentle exposure nudge toward a mid-grey mean, but never so far that the
  // brightest 0.5% would clip (keeps dark-by-design scenes dark).
  const lum = [];
  for (let i = 0; i < d.length; i += 64) {
    const r = (d[i] / 255 - levels[0][0]) / (levels[0][1] - levels[0][0]);
    const g = (d[i + 1] / 255 - levels[1][0]) / (levels[1][1] - levels[1][0]);
    const b = (d[i + 2] / 255 - levels[2][0]) / (levels[2][1] - levels[2][0]);
    lum.push(Math.min(1, Math.max(0, 0.2126 * r + 0.7152 * g + 0.0722 * b)));
  }
  lum.sort((x, y) => x - y);
  const mean = Math.max(0.01, lum.reduce((x, y) => x + y, 0) / lum.length);
  const p99 = Math.max(0.01, lum[Math.floor(lum.length * 0.995)] || 1);
  const evMax = Math.max(0, Math.log2(1 / toLin(p99)));
  const want = Math.log2(toLin(0.45) / toLin(mean)) * 0.5;
  const exposure = Math.max(-0.5, Math.min(0.6, evMax, want));
  return { ...ENHANCE_DEFAULT, levels, exposure: Math.round(exposure * 20) / 20, contrast: 10, vibrance: 18, sharpen: 25 };
}

function toneLUTs(p) {
  const luts = [new Float32Array(256), new Float32Array(256), new Float32Array(256)];
  const t = p.warmth / 100, ti = p.tint / 100;
  const gains = [1 + 0.12 * t + 0.04 * ti, 1 - 0.08 * ti, 1 - 0.14 * t + 0.04 * ti];
  const ev = 2 ** p.exposure;
  const a = (p.contrast / 100) * 0.6;
  const sh = (p.shadows / 100) * 0.55, hl = (p.highlights / 100) * 0.55;
  for (let c = 0; c < 3; c++) {
    const [lo, hi] = p.levels ? p.levels[c] : [0, 1];
    for (let v = 0; v < 256; v++) {
      let x = (v / 255 - lo) / (hi - lo);
      x = Math.min(1, Math.max(0, x));
      x = toSrgb(Math.min(1, toLin(x) * gains[c] * ev));
      x = x - (a * Math.sin(2 * Math.PI * x)) / (2 * Math.PI);
      x = x + sh * 2.25 * x * (1 - x) * (1 - x) + hl * 2.25 * x * x * (1 - x);
      luts[c][v] = Math.min(1, Math.max(0, x)) * 255;
    }
  }
  return luts;
}

export function isIdentity(p) {
  return !p.levels && ['exposure', 'contrast', 'highlights', 'shadows', 'warmth', 'tint', 'vibrance', 'saturation', 'sharpen'].every((k) => !p[k]);
}

export function enhance(im, p) {
  const luts = toneLUTs(p);
  const out = img(im.w, im.h), s = im.data, o = out.data;
  const sat = 1 + p.saturation / 100, vib = p.vibrance / 100;
  const doColor = sat !== 1 || vib !== 0;
  for (let i = 0; i < s.length; i += 4) {
    let r = luts[0][s[i]], g = luts[1][s[i + 1]], b = luts[2][s[i + 2]];
    if (doColor) {
      const L = 0.2126 * r + 0.7152 * g + 0.0722 * b;
      const mx = Math.max(r, g, b), mn = Math.min(r, g, b);
      const chroma = (mx - mn) / 255;
      const f = sat * (1 + vib * (1 - chroma) * (vib > 0 ? 1 : 0.6));
      r = L + (r - L) * f; g = L + (g - L) * f; b = L + (b - L) * f;
    }
    o[i] = r; o[i + 1] = g; o[i + 2] = b; o[i + 3] = s[i + 3];
  }
  if (p.sharpen > 0) sharpenInPlace(out, p.sharpen / 100, p.radius);
  return out;
}

// Unsharp mask on luminance only (no colour fringes), soft threshold.
function sharpenInPlace(im, amount, radius) {
  const { w, h, data: d } = im;
  const n = w * h;
  let L = new Float32Array(n);
  for (let i = 0, p = 0; i < n; i++, p += 4) L[i] = 0.2126 * d[p] + 0.7152 * d[p + 1] + 0.0722 * d[p + 2];
  const r = Math.max(1, Math.round(radius));
  let A = new Float32Array(L), B = new Float32Array(n);
  for (let pass = 0; pass < 3; pass++) { box1H(A, B, w, h, r); box1V(B, A, w, h, r); }
  for (let i = 0, p = 0; i < n; i++, p += 4) {
    let diff = L[i] - A[i];
    const ad = Math.abs(diff);
    if (ad < 2) diff *= ad / 2; // ignore noise-level detail
    const k = diff * amount * 1.5;
    d[p] += k; d[p + 1] += k; d[p + 2] += k;
  }
}
function box1H(s, d, w, h, r) {
  const n = 2 * r + 1;
  for (let y = 0; y < h; y++) {
    const row = y * w;
    let acc = 0;
    for (let i = -r; i <= r; i++) acc += s[row + Math.min(w - 1, Math.max(0, i))];
    for (let x = 0; x < w; x++) {
      d[row + x] = acc / n;
      acc += s[row + Math.min(w - 1, x + r + 1)] - s[row + Math.max(0, x - r)];
    }
  }
}
function box1V(s, d, w, h, r) {
  const n = 2 * r + 1;
  for (let x = 0; x < w; x++) {
    let acc = 0;
    for (let i = -r; i <= r; i++) acc += s[Math.min(h - 1, Math.max(0, i)) * w + x];
    for (let y = 0; y < h; y++) {
      d[y * w + x] = acc / n;
      acc += s[Math.min(h - 1, y + r + 1) * w + x] - s[Math.max(0, y - r) * w + x];
    }
  }
}
