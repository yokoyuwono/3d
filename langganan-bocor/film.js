// "Kasus #3: Cuma 50 Ribuan Sebulan, Kok Setahun Habis 3 Juta?" — Thermal Camera, vertical 1080×1920, 30 fps. Channel "Uang & Kerja".
// A 2D (Canvas) take on the style: a heat pass drawn in grey levels, blurred and decimated to a coarse sensor grid, given temporal noise,
// column stripes and lens shading, then mapped through one iron palette and blown up. Metaphor (stated in the film's credits): brightness
// is the cost of one use of a subscription, Rp0 to Rp35rb, not °C. The visible picture is the baseline; scan lines switch between them.
const W = 1080, H = 1920, SANS = 'Inter', MONO = 'Mono';
let g, TL, VO = {}, T = {}, TXT = null, EV = [], CUES = [], LINES = [];
export const DUR = () => TL.end;
const clamp = (x, a = 0, b = 1) => Math.max(a, Math.min(b, x)), lerp = (a, b, t) => a + (b - a) * t;
const seg = (t, a, b) => clamp((t - a) / (b - a)), ss = t => { t = clamp(t); return t * t * (3 - 2 * t); };
const eo3 = x => { x = clamp(x); return 1 - Math.pow(1 - x, 3); };
const popS = u => u <= 0 ? 0 : 1 - Math.exp(-10 * u) * Math.cos(15 * u);
function mulberry(a) { return function () { a |= 0; a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }
const wAt = (id, w, last = false) => { const v = VO[id], i = last ? v.text.lastIndexOf(w) : v.text.indexOf(w); if (i < 0) throw new Error(id + ' ' + w); return v.t0 + (v.t1 - v.t0) * i / v.text.length; };
const rp = n => 'Rp' + Math.round(n).toLocaleString('de-DE');
const C = { iso: '#2BD14A', verdict: '#7DFFA0', white: '#FFFFFF', halo: 'rgba(0,0,0,0.85)' };

// ---------------- the iron palette (one per film) ----------------
const STOPS = ['#000008', '#120554', '#4D0894', '#991294', '#DB3352', '#FA7812', '#FFBF21', '#FFFADB'].map(h => [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16)));
const LUT = new Uint8Array(256 * 3);
for (let i = 0; i < 256; i++) { const x = i / 255 * (STOPS.length - 1), k = Math.min(STOPS.length - 2, Math.floor(x)), f = x - k; for (let c = 0; c < 3; c++) LUT[i * 3 + c] = Math.round(lerp(STOPS[k][c], STOPS[k + 1][c], f)); }
const pal = v => { const i = Math.round(clamp(v) * 255) * 3; return `rgb(${LUT[i]},${LUT[i + 1]},${LUT[i + 2]})`; };

// ---------------- subscriptions (example numbers) ----------------
const APPS = [
  { name: 'Musik', price: 55000, use: '30×/bln', icon: 'note', temp: .14 },
  { name: 'Streaming Film', price: 65000, use: '2×/bln', icon: 'play', temp: .93 },
  { name: 'Awan A', price: 30000, use: 'rutin', icon: 'cloud', temp: .16 },
  { name: 'Awan B', price: 30000, use: 'dobel', icon: 'cloud', temp: .86 },
  { name: 'Edit Foto', price: 70000, use: '0×', icon: 'lens', temp: 1.0 },
];
const LEAK = [1, 3, 4];             // tiles that leak: SP1, SP2, SP3
// phone-local layout: body 700×1000 centred on the origin; tiles one per row
const tileY = i => -330 + i * 172, TH = 140;

// ---------------- buffers ----------------
const HW = 480, HH = 854, SW = 240, SH = 427;     // heat pass 3× the sensor grid; sensor grid
let heat, hg, sens, sg, outC, og, fpn, noiseR;
function setupBuffers() {
  heat = document.createElement('canvas'); heat.width = HW; heat.height = HH; hg = heat.getContext('2d', { willReadFrequently: true });
  sens = document.createElement('canvas'); sens.width = SW; sens.height = SH; sg = sens.getContext('2d', { willReadFrequently: true });
  outC = document.createElement('canvas'); outC.width = SW; outC.height = SH; og = outC.getContext('2d');
  const r = mulberry(5); fpn = new Float32Array(SW); for (let x = 0; x < SW; x++) fpn[x] = (r() - .5) * .018;   // fixed column stripes
}

// ---------------- the heat pass (grey level = normalised "temperature") ----------------
function heatPhone(L, tempOf, o = {}) {
  const S = HW / W, P = (x, y) => [(L.cx + x * L.k) * S, (L.cy + y * L.k) * S], k = L.k * S;
  const g2 = hg; const grey = v => { const c = Math.round(clamp(v) * 255); return `rgb(${c},${c},${c})`; };
  // phone body: a little battery warmth low in the middle
  let [x0, y0] = P(-350, -500); g2.fillStyle = grey(.24); g2.beginPath(); g2.roundRect(x0, y0, 700 * k, 1000 * k, 60 * k); g2.fill();
  let [bx, by] = P(0, 260); let gr = g2.createRadialGradient(bx, by, 0, bx, by, 300 * k); gr.addColorStop(0, grey(.34)); gr.addColorStop(1, grey(.24)); g2.fillStyle = gr; g2.fillRect(x0, y0, 700 * k, 1000 * k);
  [x0, y0] = P(-326, -470); g2.fillStyle = grey(.18); g2.beginPath(); g2.roundRect(x0, y0, 652 * k, 940 * k, 40 * k); g2.fill();
  APPS.forEach((a, i) => {
    const v = tempOf(i); if (v == null) return;
    const [tx, ty] = P(-300, tileY(i) - TH / 2); g2.fillStyle = grey(.18 + (v - .18) * .55); g2.beginPath(); g2.roundRect(tx, ty, 600 * k, TH * k, 24 * k); g2.fill();
    const [ix, iy] = P(-220, tileY(i)); const gg = g2.createRadialGradient(ix, iy, 0, ix, iy, 140 * k); gg.addColorStop(0, grey(v)); gg.addColorStop(1, grey(.18 + (v - .18) * .4)); g2.fillStyle = gg; g2.beginPath(); g2.roundRect(tx, ty, 600 * k, TH * k, 24 * k); g2.fill();
    // the icon itself reads a little hotter (a hot spot on the tile)
    g2.fillStyle = grey(Math.min(1, v + .05)); g2.beginPath(); g2.roundRect(...P(-280, tileY(i) - 55), 110 * k, 110 * k, 24 * k); g2.fill();
  });
}
function heatScene(t, mode) {
  hg.setTransform(1, 0, 0, 1, 0, 0); hg.filter = 'none';
  // cold night table with a faint warm patch where a hand rested
  const gr = hg.createLinearGradient(0, 0, 0, HH); gr.addColorStop(0, 'rgb(14,14,14)'); gr.addColorStop(1, 'rgb(30,30,30)'); hg.fillStyle = gr; hg.fillRect(0, 0, HW, HH);
  const hp = hg.createRadialGradient(HW * .82, HH * .86, 0, HW * .82, HH * .86, 90); hp.addColorStop(0, 'rgba(90,90,90,.6)'); hp.addColorStop(1, 'rgba(30,30,30,0)'); hg.fillStyle = hp; hg.fillRect(0, 0, HW, HH);
  if (mode === 'twin') {
    heatPhone({ cx: 300, cy: 980, k: .52 }, i => APPS[i].temp);
    heatPhone({ cx: 780, cy: 980, k: .52 }, i => LEAK.includes(i) ? lerp(APPS[i].temp, .05, ss(seg(t, T.cool, T.cool + 2.2))) : APPS[i].temp);
  } else heatPhone(T.L, i => tileTemp(i, t));
}
function tileTemp(i, t) {
  if (i === 4 && t > T.s4 - .2 && t < T.d7 + .1) return t < T.d7 ? .06 : 1;   // the trial: cold for seven days, then white-hot
  return APPS[i].temp;
}
// sensor: optics blur → decimate → noise, stripes, shading → palette (+ isotherm)
function thermalImage(t, iso) {
  sg.filter = 'blur(1.4px)'; sg.drawImage(heat, 0, 0, SW, SH); sg.filter = 'none';
  const src = sg.getImageData(0, 0, SW, SH), d = src.data, out = og.createImageData(SW, SH), o = out.data;
  const r = mulberry(1 + Math.floor(t * 30));
  for (let y = 0; y < SH; y++) for (let x = 0; x < SW; x++) {
    const i = (y * SW + x) * 4, dx = x / SW - .5, dy = y / SH - .5;
    let v = d[i] / 255 + (r() - .5) * .028 + fpn[x] - (dx * dx + dy * dy) * .09;
    v = clamp(v); const j = Math.round(v * 255) * 3;
    if (iso > 0 && v > .78) { const m = iso; o[i] = lerp(LUT[j], 43, m); o[i + 1] = lerp(LUT[j + 1], 209, m); o[i + 2] = lerp(LUT[j + 2], 74, m); }
    else { o[i] = LUT[j]; o[i + 1] = LUT[j + 1]; o[i + 2] = LUT[j + 2]; }
    o[i + 3] = 255;
  }
  og.putImageData(out, 0, 0);
  g.save(); g.imageSmoothingEnabled = true; g.imageSmoothingQuality = 'high'; g.drawImage(outC, 0, 0, W, H); g.restore();
}

// ---------------- the visible picture (night, a lamp off-frame) ----------------
let tableC;
function buildTable() {
  tableC = document.createElement('canvas'); tableC.width = W; tableC.height = H; const x = tableC.getContext('2d');
  const gr = x.createLinearGradient(0, 0, 0, H); gr.addColorStop(0, '#2A1E17'); gr.addColorStop(1, '#3A2A1F'); x.fillStyle = gr; x.fillRect(0, 0, W, H);
  const r = mulberry(9); for (let i = 0; i < 160; i++) { const y = r() * H; x.strokeStyle = `rgba(${r() < .5 ? '0,0,0' : '120,90,60'},${.05 + r() * .06})`; x.lineWidth = 1 + r() * 3; x.beginPath(); x.moveTo(0, y); x.bezierCurveTo(W * .3, y + (r() - .5) * 30, W * .7, y + (r() - .5) * 30, W, y + (r() - .5) * 20); x.stroke(); }
  const lamp = x.createRadialGradient(W * .2, H * .15, 0, W * .2, H * .15, H * .9); lamp.addColorStop(0, 'rgba(255,200,140,0.18)'); lamp.addColorStop(1, 'rgba(0,0,0,0.45)'); x.fillStyle = lamp; x.fillRect(0, 0, W, H);
}
function icon(kind, cx, cy, s, col) {
  g.save(); g.strokeStyle = col; g.fillStyle = col; g.lineWidth = s * .09; g.lineCap = 'round'; g.lineJoin = 'round';
  if (kind === 'play') { g.beginPath(); g.moveTo(cx - s * .18, cy - s * .25); g.lineTo(cx + s * .28, cy); g.lineTo(cx - s * .18, cy + s * .25); g.closePath(); g.fill(); }
  else if (kind === 'note') { g.beginPath(); g.arc(cx - s * .12, cy + s * .2, s * .12, 0, 7); g.fill(); g.beginPath(); g.moveTo(cx, cy + s * .2); g.lineTo(cx, cy - s * .28); g.lineTo(cx + s * .22, cy - s * .2); g.stroke(); }
  else if (kind === 'cloud') { g.beginPath(); g.arc(cx - s * .14, cy + s * .04, s * .16, Math.PI * .5, Math.PI * 1.5); g.arc(cx + s * .02, cy - s * .08, s * .2, Math.PI, 0); g.arc(cx + s * .2, cy + s * .06, s * .14, Math.PI * 1.5, Math.PI * .5); g.closePath(); g.fill(); }
  else { g.beginPath(); g.arc(cx, cy, s * .26, 0, 7); g.stroke(); for (let k = 0; k < 6; k++) { const a = k * Math.PI / 3; g.beginPath(); g.moveTo(cx + Math.cos(a) * s * .1, cy + Math.sin(a) * s * .1); g.lineTo(cx + Math.cos(a + .9) * s * .25, cy + Math.sin(a + .9) * s * .25); g.stroke(); } }
  g.restore();
}
const ICOL = ['#E2559B', '#E5483C', '#3F8EF0', '#4BB5E8', '#8E6CF0'];
function visPhone(L, o = {}) {
  const P = (x, y) => [L.cx + x * L.k, L.cy + y * L.k], k = L.k;
  g.save();
  g.fillStyle = 'rgba(0,0,0,.45)'; g.beginPath(); g.roundRect(...P(-340, -480), 700 * k, 1010 * k, 60 * k); g.fill();
  g.fillStyle = '#16171B'; g.beginPath(); g.roundRect(...P(-350, -500), 700 * k, 1000 * k, 60 * k); g.fill();
  g.fillStyle = '#0B0C10'; g.beginPath(); g.roundRect(...P(-326, -470), 652 * k, 940 * k, 40 * k); g.fill();
  g.font = `700 ${30 * k}px ${SANS}`; g.fillStyle = '#E8E8EE'; g.textBaseline = 'middle'; g.fillText('Langganan aktif', ...P(-290, -436));
  APPS.forEach((a, i) => {
    if (o.hide && o.hide.includes(i)) return;
    const [tx, ty] = P(-300, tileY(i) - TH / 2); g.fillStyle = '#1D1F26'; g.beginPath(); g.roundRect(tx, ty, 600 * k, TH * k, 24 * k); g.fill();
    g.fillStyle = ICOL[i]; g.beginPath(); g.roundRect(...P(-280, tileY(i) - 55), 110 * k, 110 * k, 24 * k); g.fill();
    icon(a.icon, ...P(-225, tileY(i)), 110 * k, '#FFFFFF');
    g.fillStyle = '#F2F2F6'; g.font = `700 ${34 * k}px ${SANS}`; g.fillText(a.name, ...P(-150, tileY(i) - 22));
    g.fillStyle = '#9EA2AE'; g.font = `600 ${28 * k}px ${SANS}`; g.fillText(rp(a.price) + '/bln', ...P(-150, tileY(i) + 24));
  });
  g.restore();
}
// ---------------- overlays: white with a dark halo ----------------
function txt(s, x, y, { size = 40, w = 800, fam = SANS, col = C.white, align = 'left', rec = true, a = 1, halo = true } = {}) {
  if (a <= 0) return 0;
  g.save(); g.globalAlpha = a; g.font = `${w} ${size}px ${fam}`; g.textAlign = align; g.textBaseline = 'alphabetic';
  if (halo) { g.lineWidth = Math.max(4, size * .14); g.strokeStyle = C.halo; g.lineJoin = 'round'; g.strokeText(s, x, y); }
  g.fillStyle = col; g.fillText(s, x, y); const m = g.measureText(s).width; g.restore();
  if (TXT && rec && a > .99) { const x0 = align === 'left' ? x : align === 'right' ? x - m : x - m / 2; TXT.push({ id: s, text: s, x0, y0: y - size * .78, x1: x0 + m, y1: y + size * .2 }); }
  return m;
}
const tw = (s, size, w = 800, fam = SANS) => { g.save(); g.font = `${w} ${size}px ${fam}`; const m = g.measureText(s).width; g.restore(); return m; };
function ptxt(t, t0, s, x, y, o = {}) {      // snaps in with a short ease (overlay graphics land, nothing fades)
  if (t < t0) return 0; const k = popS(t - t0), size = o.size || 40, m = tw(s, size, o.w || 800, o.fam || SANS);
  const cx = o.align === 'center' ? x : o.align === 'right' ? x - m / 2 : x + m / 2;
  g.save(); g.translate(cx, y - size * .3); g.scale(k, k); g.translate(-cx, -(y - size * .3)); txt(s, x, y, { ...o, rec: false }); g.restore();
  if (TXT && (o.rec ?? true) && t - t0 > .3) { const x0 = o.align === 'center' ? x - m / 2 : o.align === 'right' ? x - m : x; TXT.push({ id: s, text: s, x0, y0: y - size * .78, x1: x0 + m, y1: y + size * .2 }); }
  return m;
}
function block(x, y, w, h, col, p = 1) { if (p <= 0) return; g.fillStyle = col; g.fillRect(x, y, w * eo3(p), h); }
function plate(x, y, w, h, a = .72) { g.save(); g.fillStyle = `rgba(0,0,0,${a})`; g.beginPath(); g.roundRect(x, y, w, h, 14); g.fill(); g.strokeStyle = 'rgba(255,255,255,.85)'; g.lineWidth = 2; g.stroke(); g.restore(); }
// spot meter: crosshair collapses onto its point, the reading rolls up from the ambient value and lands
function spot(t, t0, n, x, y, value, unit, side = 1) {
  if (t < t0) return;
  const c = eo3(seg(t, t0, t0 + .3)), R = lerp(160, 34, c);
  g.save(); g.strokeStyle = C.white; g.lineWidth = 4; g.shadowColor = 'rgba(0,0,0,.9)'; g.shadowBlur = 6;
  g.beginPath(); g.arc(x, y, R, 0, 7); g.stroke();
  for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { g.beginPath(); g.moveTo(x + dx * R * .55, y + dy * R * .55); g.lineTo(x + dx * R * 1.6, y + dy * R * 1.6); g.stroke(); }
  g.restore();
  if (c < 1) return;
  const roll = eo3(seg(t, t0 + .3, t0 + 1.0)), v = Math.round(lerp(1800, value, roll) / 100) * 100, refresh = Math.floor(t * 6);
  const lx = side > 0 ? x + 90 : x - 90, al = side > 0 ? 'left' : 'right';
  txt('SP' + n, lx, y - 26, { size: 26, w: 800, fam: MONO, align: al, rec: false });
  txt(value === Infinity ? (roll < 1 ? rp(v) : '∞') : rp(roll < 1 ? v + (refresh % 2) * 100 * (1 - roll) : value), lx, y + 22, { size: 44, w: 800, fam: MONO, align: al, rec: roll >= 1 });
  txt(unit, lx, y + 60, { size: 26, w: 700, fam: MONO, align: al, rec: roll >= 1 });
}
function boxStat(t, t0, x, y, w, h, label) {
  if (t < t0) return; const k = eo3(seg(t, t0, t0 + .3));
  g.save(); g.strokeStyle = C.white; g.lineWidth = 4; g.setLineDash([18, 10]); g.shadowColor = 'rgba(0,0,0,.9)'; g.shadowBlur = 6;
  g.strokeRect(x + w / 2 * (1 - k), y + h / 2 * (1 - k), w * k, h * k); g.restore();
  if (k >= 1 && label) txt(label, x + 12, y - 16, { size: 28, w: 800, fam: MONO });
}
function tracker(x, y) {      // hot-spot marker: a small triangle that sits on the hottest point
  g.save(); g.fillStyle = C.white; g.strokeStyle = 'rgba(0,0,0,.9)'; g.lineWidth = 3; g.beginPath(); g.moveTo(x, y - 6); g.lineTo(x - 18, y - 36); g.lineTo(x + 18, y - 36); g.closePath(); g.fill(); g.stroke(); g.restore();
  txt('MAX', x, y - 46, { size: 22, w: 800, fam: MONO, align: 'center', rec: false });
}
function scaleBar(a = 1) {
  if (a <= 0) return; const x = 1012, y0 = 520, h = 760;
  g.save(); g.globalAlpha = a; for (let i = 0; i < h; i++) { g.fillStyle = pal(1 - i / h); g.fillRect(x, y0 + i, 26, 1); } g.strokeStyle = C.white; g.lineWidth = 2; g.strokeRect(x, y0, 26, h); g.restore();
  txt('35rb', x + 13, y0 - 14, { size: 22, w: 800, fam: MONO, align: 'center', rec: false, a });
  txt('Rp0', x + 13, y0 + h + 32, { size: 22, w: 800, fam: MONO, align: 'center', rec: false, a });
  txt('/pakai', x + 13, y0 + h + 60, { size: 18, w: 700, fam: MONO, align: 'center', rec: false, a });
}
// ---------------- HUD: case, SP1·2·3 progress, the yearly leak counter, time stamp ----------------
function hud(t, thermal) {
  txt('KASUS #3', 70, 196, { size: 30, w: 800, rec: false });
  txt('UANG & KERJA', 70, 232, { size: 20, w: 700, fam: MONO, col: '#CFCFD8', rec: false });
  const s = 21 * 3600 + 14 * 60 + 7 + Math.floor(t), hh = Math.floor(s / 3600), mm = Math.floor(s / 60) % 60, sc = s % 60;
  txt(`REC ${String(hh).padStart(2, '0')}:${String(mm).padStart(2, '0')}:${String(sc).padStart(2, '0')}`, 70, 268, { size: 20, w: 700, fam: MONO, col: '#CFCFD8', rec: false });
  if (t > T.sp[0] - .1 || t > T.s3) for (let i = 0; i < 3; i++) {
    const cx = 470 + i * 70, cy = 205, on = t >= T.sp[i];
    g.save(); g.strokeStyle = C.white; g.lineWidth = 3; g.shadowColor = 'rgba(0,0,0,.9)'; g.shadowBlur = 5; g.beginPath(); g.arc(cx, cy, 24, 0, 7); if (on) { g.fillStyle = 'rgba(255,255,255,.95)'; g.fill(); } g.stroke(); g.restore();
    txt(String(i + 1), cx, cy + 10, { size: 26, w: 800, fam: MONO, align: 'center', col: on ? '#111' : C.white, halo: !on, rec: false });
  }
  const yr = [65000 * 12, 30000 * 12, 70000 * 12].reduce((a, v, i) => a + v * eo3(seg(t, T.add[i], T.add[i] + .8)), 0);
  txt('BOCOR/THN', W - 70, 194, { size: 20, w: 700, fam: MONO, col: '#CFCFD8', align: 'right', rec: false });
  txt('+' + rp(Math.round(yr / 1000) * 1000), W - 70, 240, { size: 38, w: 900, align: 'right', rec: false });
}
// ---------------- subtitles: the camera's dark plate, bottom left ----------------
function buildCueLines() {
  g.save(); g.font = `600 40px ${SANS}`; const maxW = 860;
  LINES = CUES.map(c => { const ws = c.text.replace(/(Rp[\d,.]+) (juta|ribu|ribuan)/g, '$1 $2').split(' '), out = []; let cur = ''; for (const w of ws) { const tt = cur ? cur + ' ' + w : w; if (g.measureText(tt).width > maxW && cur) { out.push(cur); cur = w; } else cur = tt; } if (cur) out.push(cur); return out; });
  g.restore();
}
function subs(t) {
  const i = CUES.findIndex(c => t >= c.t0 && t < c.t1); if (i < 0) return;
  const ls = LINES[i], x = 96, y0 = 1560;
  g.save(); g.font = `600 40px ${SANS}`; const w = Math.max(...ls.map(l => g.measureText(l).width));
  g.fillStyle = 'rgba(0,0,0,0.72)'; g.beginPath(); g.roundRect(x - 30, y0 - 50, w + 60, ls.length * 54 + 30, 10); g.fill();
  g.fillStyle = C.white; g.fillRect(x - 30, y0 - 50, 5, ls.length * 54 + 30);
  ls.forEach((l, j) => g.fillText(l, x, y0 + j * 54)); g.restore();
}

// ---------------- the cut list ----------------
function layoutAt(t) {
  const hook = { cx: 540, cy: 1220, k: .64 }, main = { cx: 520, cy: 980, k: 1 };
  const u = ss(seg(t, T.push, T.push + .9));
  return { cx: lerp(hook.cx, main.cx, u), cy: lerp(hook.cy, main.cy, u), k: lerp(hook.k, main.k, u) };
}
const P = (L, x, y) => [L.cx + x * L.k, L.cy + y * L.k];
// thermal on/off over time: a scan line sweeps down at each switch, the new picture behind it
function scanState(t) {
  for (const [ts, to] of T.scans) if (t >= ts && t < ts + T.scanDur) return { y: lerp(-20, H + 20, (t - ts) / T.scanDur), to };
  return null;
}
function thermalAt(t) { let on = true; for (const [ts, to] of T.scans) if (t >= ts + T.scanDur) on = to; return on; }
function drawWorld(t, thermal, mode) {
  if (thermal) { heatScene(t, mode); thermalImage(t, isoAt(t)); }
  else { g.drawImage(tableC, 0, 0); if (mode !== 'twin') visPhone(T.L); }
}
function isoAt(t) {
  if (t >= T.hookIso && t < T.hookIso + 1.6) return Math.floor((t - T.hookIso) * 6) % 2 ? .0 : .9;
  if (t >= T.verdict && t < T.twin) return ss(seg(t, T.verdict, T.verdict + .3));
  return 0;
}
function render2(t) {
  T.L = layoutAt(t);
  const mode = t >= T.twin && t < T.formula ? 'twin' : 'main', sc = scanState(t), th = thermalAt(t);
  if (sc) {   // the new picture behind the line (above it), the old one still below
    g.save(); g.beginPath(); g.rect(0, sc.y, W, H); g.clip(); drawWorld(t, !sc.to, mode); g.restore();
    g.save(); g.beginPath(); g.rect(0, 0, W, sc.y); g.clip(); drawWorld(t, sc.to, mode); g.restore();
    g.save(); g.fillStyle = C.white; g.fillRect(0, sc.y - 2, W, 4); const gr = g.createLinearGradient(0, sc.y - 60, 0, sc.y); gr.addColorStop(0, 'rgba(255,170,60,0)'); gr.addColorStop(1, 'rgba(255,170,60,.35)'); g.fillStyle = gr; g.fillRect(0, sc.y - 60, W, 60); g.restore();
  } else drawWorld(t, th, mode);
  return th;
}

// ---------------- scenes (overlays per beat) ----------------
function overlays(t, th) {
  const L = T.L;
  // hook: the question, readable at frame 0; the punch line lands at 0.45 s with the isotherm alarm
  if (t < T.push + .5) {
    const a = 1 - ss(seg(t, T.push, T.push + .35));
    g.save(); g.globalAlpha = a;
    txt('CUMA 50 RIBUAN', 540, 420, { size: 104, w: 900, align: 'center', rec: t < T.push });
    txt('SEBULAN,', 540, 530, { size: 104, w: 900, align: 'center', rec: t < T.push });
    if (t >= T.slam) { const m = Math.max(tw('KOK SETAHUN', 100, 900), tw('HABIS 3 JUTA?', 100, 900)); block(540 - m / 2 - 22, 566, m + 44, 236, C.iso, seg(t, T.slam, T.slam + .16)); }
    g.restore();
    if (t >= T.slam && a > 0) { g.save(); g.globalAlpha = a; const k = popS(t - T.slam); g.translate(540, 680); g.scale(k, k); g.translate(-540, -680);
      txt('KOK SETAHUN', 540, 664, { size: 100, w: 900, align: 'center', col: '#061A0C', halo: false, rec: false }); txt('HABIS 3 JUTA?', 540, 772, { size: 100, w: 900, align: 'center', col: '#061A0C', halo: false, rec: false }); g.restore();
      if (TXT && t - T.slam > .3 && t < T.push) { TXT.push({ id: 'KOK SETAHUN', text: 'KOK SETAHUN', x0: 250, y0: 590, x1: 830, y1: 684 }); TXT.push({ id: 'HABIS 3 JUTA?', text: 'HABIS 3 JUTA?', x0: 210, y0: 698, x1: 870, y1: 792 }); }
    }
  }
  if (t >= T.chip && t < T.s3 + T.scanDur) { const k = popS(t - T.chip), m = tw('KASUS #3 · UANG BOCOR DARI LANGGANAN', 28, 800, MONO); g.save(); g.translate(540, 352); g.scale(k, k); plate(-m / 2 - 24, -30, m + 48, 56); g.restore(); txt('KASUS #3 · UANG BOCOR DARI LANGGANAN', 540, 362, { size: 28, w: 800, fam: MONO, align: 'center', rec: t - T.chip > .3 }); }
  // visible picture: "looks normal"
  if (t >= T.s3 + .5 && t < T.s4 + .25) {
    ptxt(t, T.s3 + .5, '5 APLIKASI', 540, 372, { size: 58, w: 900, align: 'center' });
    ptxt(t, T.s3 + .6, 'rata-rata Rp50.000/bln', 540, 432, { size: 38, w: 700, align: 'center' });
  }
  if (th && t >= T.s3) scaleBar(1);
  // three hot spots marked as soon as the heat is back
  if (th && t >= T.s4 && t < T.verdict) {
    if (t < T.sp[0]) LEAK.forEach((i, n) => { if (t > T.s4 + T.scanDur + n * .25) { const [x, y] = P(L, -225, tileY(i)); g.save(); g.strokeStyle = C.white; g.lineWidth = 3; g.setLineDash([8, 8]); g.beginPath(); g.arc(x, y, 80, 0, 7); g.stroke(); g.restore(); txt(n === 2 ? '?' : String(n + 1), x + 92, y - 40, { size: 40, w: 900, rec: false }); } });
    if (t >= T.sly && t < T.sp[0]) { const [x, y] = P(L, -225, tileY(4)); g.save(); g.strokeStyle = C.white; g.lineWidth = 6; const r = 110 + 8 * Math.sin((t - T.sly) * 10); g.beginPath(); g.arc(x, y, r, 0, 7); g.stroke(); g.restore(); }
    // SP1: rarely used
    { const [x, y] = P(L, -225, tileY(1)); spot(t, T.sp[0], 1, x, y, 32500, '/pakai · 2×/bln'); if (t > T.sp[0] + .3) ptxt(t, T.sp[0] + .5, 'Rp65.000 ÷ 2', 700, P(L, 0, tileY(1))[1] - 100, { size: 34, w: 800, fam: MONO, align: 'right' }); }
    // SP2: the double
    if (t >= T.sp[1]) { const [x0, y0] = P(L, -312, tileY(2) - TH / 2 - 10), [x1, y1] = P(L, 312, tileY(3) + TH / 2 + 10); boxStat(t, T.sp[1], x0, y0, x1 - x0, y1 - y0, '');
      if (t > T.sp[1] + .3) txt('DOBEL', x1 - 16, y0 + 44, { size: 34, w: 800, fam: MONO, align: 'right' });
      const [x, y] = P(L, -225, tileY(3)); spot(t, T.sp[1] + .5, 2, x, y, 30000, '/bln sia-sia'); }
    // SP3: the trial — day counter while cold, then white-hot
    if (t >= T.s4 + 2) { const [x, y] = P(L, -225, tileY(4));
      if (t >= T.d0 && t < T.sp[2]) { const day = Math.min(7, 1 + Math.floor((t - T.d0) / ((T.d7 - T.d0) / 6.999))); txt('TRIAL · HARI ' + day, x + 90, y + 12, { size: 40, w: 800, fam: MONO, rec: false }); }
      spot(t, T.sp[2], 3, x, y, 70000, '/bln · dipakai 0×'); }
    // hot-spot tracker: jumps to the hottest leak it has been shown
    const hot = t >= T.d7 ? 4 : t >= T.sp[0] ? 1 : null;
    if (hot !== null) { const [x, y] = P(L, 280, tileY(hot) - TH / 2 + 4); tracker(x, y); }
  }
  // total
  if (t >= T.s9 && t < T.verdict + .4) {
    const k = popS(t - T.s9); g.save(); g.translate(540, 450); g.scale(k, k); plate(-430, -110, 860, 220, .78); g.restore();
    if (k > .98) { txt('BOCOR / BULAN', 140, 400, { size: 28, w: 800, fam: MONO, rec: true }); ptxt(t, T.s9 + .2, 'Rp165.000', 940, 410, { size: 54, w: 900, align: 'right' });
      txt('BOCOR / TAHUN', 140, 490, { size: 28, w: 800, fam: MONO, a: t > T.yr ? 1 : 0 }); ptxt(t, T.yr, 'Rp1.980.000', 940, 506, { size: 72, w: 900, align: 'right', col: '#FFE08A' }); }
  }
  // verdict: isotherm on the three leaks, the line in the verdict accent
  if (t >= T.verdict + .4 && t < T.twin) {
    const k = popS(t - T.verdict - .4); g.save(); g.translate(540, 1470 - 1470 + 650); g.scale(k, k); g.restore();
    g.save(); g.strokeStyle = C.verdict; g.lineWidth = 5; g.strokeRect(36, 290, W - 72, 1210); g.restore();
    g.save(); g.translate(540, 450); g.scale(k, k); plate(-460, -110, 920, 220, .8); g.restore();
    if (k > .98) { ptxt(t, T.verdict + .45, 'YANG MAHAL =', 540, 432, { size: 64, w: 900, align: 'center' });
    ptxt(t, T.verdict + .7, 'YANG NGGAK DIPAKAI', 540, 512, { size: 64, w: 900, align: 'center', col: C.verdict }); }
  }
  // same scale, two times
  if (t >= T.twin && t < T.formula) {
    txt('SEBELUM', 300, 560, { size: 34, w: 800, fam: MONO, align: 'center' }); txt('SESUDAH', 780, 560, { size: 34, w: 800, fam: MONO, align: 'center' });
    g.save(); g.fillStyle = C.white; g.fillRect(538, 600, 4, 780); g.restore();
    ptxt(t, T.twin + .3, 'Rp250.000', 300, 1360, { size: 50, w: 900, align: 'center' }); txt('/bln', 300, 1400, { size: 26, w: 700, fam: MONO, align: 'center', a: t > T.twin + .3 ? 1 : 0 });
    ptxt(t, T.cool + .7, 'Rp85.000', 780, 1360, { size: 50, w: 900, align: 'center', col: C.verdict }); txt('/bln', 780, 1400, { size: 26, w: 700, fam: MONO, align: 'center', a: t > T.cool + .7 ? 1 : 0 });
  }
  // formula
  if (t >= T.formula && t < T.s13) {
    const k = popS(t - T.formula); g.save(); g.translate(540, 760); g.scale(k, k); plate(-460, -380, 920, 760, .82); g.restore();
    if (k > .98) {
      ptxt(t, T.formula + .1, 'HARGA ÷ KALI DIPAKAI', 540, 500, { size: 60, w: 900, align: 'center' });
      txt('Musik      55.000 ÷ 30', 130, 610, { size: 34, w: 700, fam: MONO, a: t > T.formula + .4 ? 1 : 0 }); txt('= 1.833', 950, 610, { size: 34, w: 800, fam: MONO, align: 'right', col: C.verdict, a: t > T.formula + .4 ? 1 : 0 });
      txt('Film       65.000 ÷ 2', 130, 670, { size: 34, w: 700, fam: MONO, a: t > T.formula + .7 ? 1 : 0 }); txt('= 32.500', 950, 670, { size: 34, w: 800, fam: MONO, align: 'right', col: '#FF9A6A', a: t > T.formula + .7 ? 1 : 0 });
      ptxt(t, T.rule, '> Rp10.000 / pakai?', 540, 820, { size: 56, w: 900, align: 'center' });
      if (t >= T.rule + .3) { const m = tw('PERTIMBANGKAN CANCEL', 56, 900); block(540 - m / 2 - 18, 850, m + 36, 80, C.iso, seg(t, T.rule + .3, T.rule + .45)); }
      ptxt(t, T.rule + .3, 'PERTIMBANGKAN CANCEL', 540, 910, { size: 56, w: 900, align: 'center', col: '#061A0C', halo: false });
    }
  }
  // close: save, comment 1/2/3, share
  if (t >= T.s13) {
    g.save(); g.fillStyle = `rgba(0,0,0,${.74 * ss(seg(t, T.s13 + .6, T.s13 + 1.1))})`; g.fillRect(0, 280, W, H - 280); g.restore();
    ptxt(t, T.s13 + .1, 'SIMPAN', 540, 470, { size: 120, w: 900, align: 'center' });
    ptxt(t, wAt('l13', 'tulis') - .1, 'BOCOR NOMOR BERAPA?', 540, 600, { size: 58, w: 900, align: 'center' });
    ptxt(t, wAt('l13', 'nomor') - .05, '1 · 2 · 3', 540, 690, { size: 64, w: 900, fam: MONO, align: 'center', col: C.verdict });
    const ts = VO.l14.t0 - .1;
    ptxt(t, ts, 'KIRIM KE', 540, 1000, { size: 76, w: 900, align: 'center' });
    if (t >= ts + .2) { const m = tw('@teman', 140, 900); block(540 - m / 2 - 18, 1030, m + 36, 150, C.iso, seg(t, ts + .2, ts + .36)); }
    ptxt(t, ts + .2, '@teman', 540, 1150, { size: 140, w: 900, align: 'center', col: '#061A0C', halo: false });
    ptxt(t, ts + .4, 'yang langganannya numpuk', 540, 1250, { size: 46, w: 800, align: 'center' });
    txt('ANGKA CONTOH · TERANG = BIAYA PER PAKAI, BUKAN SUHU', 540, 1340, { size: 22, w: 700, fam: MONO, align: 'center', a: t > ts - .7 ? 1 : 0 });
  }
}
export async function load(ctx) {
  g = ctx; TL = await (await fetch('timeline.json')).json(); for (const v of TL.voice) VO[v.id] = v; CUES = TL.cues;
  setupBuffers(); buildTable(); buildCueLines();
  T.scanDur = 1.1; T.slam = .45; T.hookIso = .45;
  T.chip = VO.l01.t1 - .45; T.push = VO.l02.t0 + .1;
  T.s3 = VO.l03.t0 - .5;                         // scan to the visible picture
  T.s4 = VO.l04.t0 - .3;                         // scan back to heat
  T.sly = wAt('l04', 'terakhir') - .05;
  T.sp = [wAt('l05', 'streaming') - .1, wAt('l07', 'dobel') - .1, wAt('l08', 'Lupa') + .3];
  T.d0 = wAt('l08', 'trial') - .1; T.d7 = wAt('l08', 'Lupa') + .25;
  T.add = [VO.l06.t0, wAt('l07', 'sia-sia') - .2, wAt('l08', 'Nol') - .2];
  T.s9 = VO.l09.t0 - .1; T.yr = wAt('l09', 'Setahun') - .25;
  T.verdict = VO.l10.t0 - .5; T.twin = VO.l11.t0 - .15; T.cool = wAt('l11', 'dari') - .2;
  T.formula = VO.l12.t0 - .15; T.rule = wAt('l12', 'Lebih') - .1; T.s13 = VO.l13.t0 - .25;
  T.scans = [[T.s3, false], [T.s4, true], [T.s13 - .2, false]];
  const ev = (t, type, o = {}) => EV.push({ t: +t.toFixed(3), type, ...o });
  ev(0, 'hum'); ev(T.slam, 'alarm'); ev(T.push, 'servo'); ev(T.chip, 'click');
  T.scans.forEach(([s]) => ev(s, 'scan'));
  ev(T.s3 + .5, 'click'); [0, 1, 2].forEach(n => ev(T.s4 + T.scanDur + n * .25, 'tick'));
  ev(T.sly, 'sting');
  T.sp.forEach((s, i) => ev(s, 'lock', { i }));
  ev(T.sp[1] + .5, 'lock', { i: 3 });
  for (let d = 1; d <= 7; d++) ev(T.d0 + (d - 1) * (T.d7 - T.d0) / 6.999, 'tick');
  ev(T.d7, 'flare'); T.add.forEach(a => ev(a, 'count'));
  ev(T.s9, 'click'); ev(T.yr, 'count');
  ev(T.verdict, 'cue', { name: 'silence' }); ev(T.verdict + .3, 'alarm'); ev(T.twin, 'shutter'); ev(T.cool, 'cue', { name: 'warm' }); ev(T.cool, 'cooldown');
  ev(T.formula, 'click'); ev(T.rule + .3, 'lock', { i: 4 });
  ev(T.s13 + .1, 'click'); ev(VO.l14.t0 + .1, 'click');
  EV.sort((a, b) => a.t - b.t);
}
export function events() { return EV; }
export function render(t, q, texts = false) {
  TXT = texts ? [] : null; t = clamp(t, 0, TL.end - 1e-3);
  g.setTransform(1, 0, 0, 1, 0, 0); g.fillStyle = '#000'; g.fillRect(0, 0, W, H);
  const th = render2(t);
  // the case header sits on a dark band (camera chrome)
  g.save(); const hb = g.createLinearGradient(0, 120, 0, 300); hb.addColorStop(0, 'rgba(0,0,0,.55)'); hb.addColorStop(1, 'rgba(0,0,0,0)'); g.fillStyle = hb; g.fillRect(0, 120, W, 180); g.restore();
  overlays(t, th);
  hud(t, th);
  if (!q || q.get('nosub') !== '1') subs(t);
  return TXT;
}
