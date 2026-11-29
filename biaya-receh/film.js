// "Kasus #4: Cuma 2.500 per Transfer, Kok Setahun Jadi Sejuta?" — Pictogram Motion, vertical 1080×1920, 30 fps. Channel "Uang & Kerja".
// Beat-locked at 120 BPM: every key action lands on a beat. One week = one row of seven day cells, one fee = one stamp on a beat,
// a year = 52 week dots filling at double speed while the count rolls. Chapter = colour. Engine: engine.js (window.G, style demo).
const G = window.G, { clamp, lerp, E } = G, W = 1080, H = 1920;
const SANS = 'Inter', MONO = 'Mono';
let g, TL, VO = {}, T = {}, TXT = null, EV = [], CUES = [], LINES = [];
export const DUR = () => TL.end;
const seg = (t, a, b) => clamp((t - a) / (b - a));
const BEAT = .5, qb = t => Math.round(t / (BEAT / 2)) * (BEAT / 2);     // snap to the half-beat grid
const wAt = (id, w, last = false) => { const v = VO[id], i = last ? v.text.lastIndexOf(w) : v.text.indexOf(w); if (i < 0) throw new Error(id + ' ' + w); return v.t0 + (v.t1 - v.t0) * i / v.text.length; };
const rp = n => 'Rp' + Math.round(n).toLocaleString('de-DE');
G.F.en = (w, px) => `${w} ${px}px ${SANS}`; G.F.mono = (px, w = 700) => `${w} ${px}px ${MONO}`;
G.PAL.violet = { name: 'Wallet Violet', t: ['#3a1d66', '#48287d', '#5a3696', '#7352ad', '#9375c4'], fg: G.CREAM };
for (const k of ['violet']) { const P = G.PAL[k]; P.key = k; P.base = P.t[2]; P.far = G.mix(P.fg, P.t[2], .42); }
const P = G.PAL;

// ---------------- pictograms (round-capped bars, discs, capsules; two tones at most) ----------------
function bank(x, y, s, c) {      // (x,y) = base centre
  G.poly(g, [[x - s * .5, y - s * .7], [x + s * .5, y - s * .7], [x, y - s * 1.0]], c);
  for (const k of [-.32, 0, .32]) G.seg(g, [x + k * s, y - s * .62], [x + k * s, y - s * .14], s * .12, c);
  G.rrect(g, x - s * .52, y - s * .1, s * 1.04, s * .12, s * .03, c);
}
function coin(x, y, r, c, c2) { G.disc(g, x, y, r, c); G.disc(g, x, y, r * .64, c2); G.disc(g, x, y, r * .3, c); }
function arrow(x0, y0, x1, y1, w, c) { G.seg(g, [x0, y0], [x1, y1], w, c); const a = Math.atan2(y1 - y0, x1 - x0); for (const d of [-.6, .6]) G.seg(g, [x1, y1], [x1 - Math.cos(a + d) * w * 2.2, y1 - Math.sin(a + d) * w * 2.2], w, c); }
function phone(x, y, s, c, c2, plus = 1) {
  G.rrect(g, x - s * .32, y - s * .6, s * .64, s * 1.2, s * .1, c); G.rrect(g, x - s * .25, y - s * .48, s * .5, s * .88, s * .04, c2);
  if (plus > 0) { const k = plus; G.seg(g, [x - s * .14 * k, y - s * .04], [x + s * .14 * k, y - s * .04], s * .07, c); G.seg(g, [x, y - s * .18 * k], [x, y + s * .1 * k], s * .07, c); }
}
function atm(x, y, s, c, c2, card = 0, cash = 0) {
  G.rrect(g, x - s * .45, y - s * .9, s * .9, s * 1.3, s * .08, c); G.rrect(g, x - s * .33, y - s * .78, s * .66, s * .4, s * .04, c2);
  G.rrect(g, x - s * .25, y - s * .22, s * .5, s * .06, s * .03, c2);           // card slot
  if (card > 0) G.rrect(g, x - s * .18, y - s * .22 - s * .32 * (1 - card), s * .36, s * .22, s * .03, c2);
  G.rrect(g, x - s * .3, y + s * .12, s * .6, s * .05, s * .025, c2);          // cash slot
  if (cash > 0) for (let k = 0; k < 3; k++) G.rrect(g, x - s * .22 + k * s * .04, y + s * .15 + k * s * .02, s * .44, s * .26 * cash, s * .02, k % 2 ? c2 : c);
}
function walletIcon(x, y, s, c, c2, level = 1) {
  G.rrect(g, x - s * .5, y - s * .34, s, s * .68, s * .1, c); G.rrect(g, x + s * .12, y - s * .12, s * .42, s * .24, s * .12, c2); G.disc(g, x + s * .28, y, s * .06, c);
  G.rrect(g, x - s * .44, y - s * .48, s * .8 * level, s * .14, s * .05, c2);   // the notes peeking out: shrink as the balance does
}

// ---------------- stage, pattern, type ----------------
const PAT = {}, pat = (k, seed, spread) => G.pattern(k, seed, { spread, density: .5, set: 'money' });
function background(t, hk, full, seed) {
  const pt = pat(hk, seed, full ? 1 : .32), b = Math.floor(t / BEAT);
  const off = j => (j % 2 ? 1 : -1) * (t * 22 + (full ? (b % 4) * G.CELL / 4 : 0));
  G.drawPattern(g, pt, off);
}
function sunDisc(x, y, r, col) { G.disc(g, x, y, r, col); const gr = g.createLinearGradient(x - r, y - r, x + r, y + r); gr.addColorStop(0, 'rgba(255,255,255,0)'); gr.addColorStop(.5, 'rgba(255,255,255,.08)'); gr.addColorStop(1, 'rgba(255,255,255,0)'); g.save(); g.beginPath(); g.arc(x, y, r, 0, 7); g.clip(); g.fillStyle = gr; g.fillRect(x - r, y - r, 2 * r, 2 * r); g.restore(); }
// type: mask slide-up, recorded for the reading check when fully up
function mt(t, t0, s, x, y, size, col, o = {}) {
  if (t < t0) return 0; const p = seg(t, t0, t0 + (o.dur || .35));
  const font = o.mono ? G.F.mono(size, o.w || 700) : G.F.en(o.w || 900, size);
  let fs = size;
  if (o.fit) { g.save(); g.font = font; const m = g.measureText(s).width; g.restore(); if (m > o.fit) fs = size * o.fit / m; }
  const f2 = o.mono ? G.F.mono(fs, o.w || 700) : G.F.en(o.w || 900, fs);
  const m = G.maskText(g, s, x, y, f2, col, p, { align: o.align || 'left', ls: o.ls || '-2px' });
  if (TXT && (o.rec ?? true) && p >= 1) { const x0 = o.align === 'center' ? x - m / 2 : o.align === 'right' ? x - m : x; TXT.push({ id: s, text: s, x0, y0: y - fs * .75, x1: x0 + m, y1: y + fs * .2 }); }
  return m;
}
function chip(t, t0, s, x, y, bg, fg, size = 28) {
  if (t < t0) return; const p = E.oExp(seg(t, t0, t0 + .3)); g.save(); g.font = G.F.mono(size, 700); g.letterSpacing = '3px'; const m = g.measureText(s).width; g.restore();
  G.rrect(g, x, y - size * 1.05, (m + 40) * p, size * 1.5, size * .75, bg);
  if (p > .95) { g.save(); g.font = G.F.mono(size, 700); g.letterSpacing = '3px'; g.fillStyle = fg; g.fillText(s, x + 20, y); g.restore(); if (TXT && t - t0 > .35) TXT.push({ id: s, text: s, x0: x + 20, y0: y - size * .8, x1: x + 20 + m, y1: y + size * .2 }); }
}
// count-up slam: digits roll to the value on a bar, then land with a small kick
function counter(t, t0, t1, from, to, x, y, size, col, o = {}) {
  if (t < t0) return; const p = E.o5(seg(t, t0, t1)), v = Math.round(lerp(from, to, p) / 1000) * 1000 || from;
  const kick = t > t1 ? 1 + .06 * Math.exp(-14 * (t - t1)) : 1;
  g.save(); g.translate(x, y); g.scale(kick, kick); g.font = G.F.en(900, size); g.letterSpacing = '-3px'; g.textAlign = o.align || 'left'; g.fillStyle = col; g.fillText(rp(p >= 1 ? to : v), 0, 0); const m = g.measureText(rp(to)).width; g.restore();
  if (TXT && t > t1 + .05) { const x0 = o.align === 'center' ? x - m / 2 : o.align === 'right' ? x - m : x; TXT.push({ id: rp(to), text: rp(to), x0, y0: y - size * .75, x1: x0 + m, y1: y + size * .2 }); }
}
// one week = seven day cells; stamps land on beats
const DAYS = ['S', 'S', 'R', 'K', 'J', 'S', 'M'];
function weekRow(t, x0, y, cw, tone, ink, stamps, tStamp, coinCol) {
  for (let d = 0; d < 7; d++) {
    const x = x0 + d * cw; G.rrect(g, x + 6, y, cw - 12, cw - 12, 18, tone);
    g.save(); g.font = G.F.mono(22, 700); g.fillStyle = ink; g.globalAlpha = .7; g.fillText(DAYS[d], x + 18, y + 32); g.restore();
  }
  stamps.forEach((d, i) => { const ts = tStamp + i * BEAT; if (t < ts) return; const k = E.oBack(seg(t, ts, ts + .2), 2.2); coin(x0 + d * cw + cw / 2 - 6 + 6, y + (cw - 12) / 2 + 6, (cw * .3) * k, coinCol[0], coinCol[1]); });
}
// a year: 52 week dots, 13 × 4, filling at double speed
function yearDots(t, t0, x0, y0, cell, on, off, n = 52) {
  for (let i = 0; i < 52; i++) { const cx = x0 + (i % 13) * cell + cell / 2, cy = y0 + Math.floor(i / 13) * cell + cell / 2, ti = t0 + i * .022; G.disc(g, cx, cy, cell * .34, t >= ti && i < n ? on : off); }
}
// HUD: corner meta + progress bar of three ticks
function hud(t, hk, n) {
  const fg = P[hk].fg, dim = G.rgba(fg === G.CREAM ? '#fbf6ec' : '#111521', .55);
  g.save(); g.font = G.F.mono(22, 700); g.letterSpacing = '4px'; g.fillStyle = fg; g.fillText('UANG & KERJA', 70, 190); g.fillStyle = dim; g.fillText('KASUS #4 · BIAYA RECEH', 70, 224);
  g.textAlign = 'right'; g.fillStyle = fg; g.fillText(n ? `0${Math.min(n, 3)}/03` : '—/03', W - 70, 190); g.restore();
  for (let i = 0; i < 3; i++) { const cur = i + 1 === n, done = i + 1 < n || n > 3; const h = cur ? 18 : 8; g.fillStyle = cur ? fg : done ? G.rgba(fg === G.CREAM ? '#fbf6ec' : '#111521', .55) : G.rgba(fg === G.CREAM ? '#fbf6ec' : '#111521', .22); g.fillRect(W - 70 - 3 * 46 + i * 46, 214 - h, 36, h); }
}
// ---------------- scenes ----------------
function sHook(t) {
  const C = P.ink; background(t, 'ink', true, 3); g.fillStyle = 'rgba(12,16,24,.55)'; g.fillRect(0, 0, W, H);
  mt(t, -.5, 'CUMA Rp2.500', 70, 470, 150, G.CREAM, { fit: 940 });
  mt(t, -.4, 'PER TRANSFER,', 70, 610, 150, G.CREAM, { fit: 940 });
  mt(t, T.slam, 'KOK SETAHUN', 70, 790, 150, C.accent, { fit: 940, dur: .25 });
  mt(t, T.slam + .1, 'JADI SEJUTA?', 70, 940, 150, C.accent, { fit: 940, dur: .25 });
  // a coin ticks down a stack of days; the yearly figure spins underneath
  for (let i = 0; i < 6; i++) { const ti = (i + 1) * BEAT * .5; if (t > ti) coin(160 + i * 150, 1180, 54 * E.oBack(seg(t, ti, ti + .2), 2), P.yellow.t[2], P.yellow.t[0]); }
  if (t > .3) { const v = Math.floor(lerp(2500, 1066000, E.o3(seg(t, .3, 3.0)))); g.save(); g.font = G.F.mono(84, 800); g.fillStyle = G.CREAM; g.fillText(t < 3.0 ? rp(v).slice(0, -3) + '???' : rp(1066000), 70, 1370); g.restore(); }
}
function sTitle(t) {
  background(t, 'ink', false, 4);
  chip(t, T.c[1] + .05, 'KASUS #4 · BIAYA ADMIN RECEH', 70, 330, P.ink.accent, '#231902', 30);
  mt(t, wAt('l02', 'hitung') - .1, '1. HITUNG', 70, 500, 100, G.CREAM, { fit: 940 });
  mt(t, wAt('l02', 'hitung') + .1, 'SEMINGGU DULU', 70, 610, 100, G.CREAM, { fit: 940 });
  mt(t, wAt('l02', 'baru') - .1, '2. × 52', 70, 820, 210, P.ink.accent, { dur: .3 });
  mt(t, wAt('l02', 'karena') - .1, '1 TAHUN = 52 MINGGU', 70, 930, 52, G.CREAM, { mono: true, w: 800, ls: '1px', fit: 940 });
  for (let i = 0; i < 52; i++) { const ti = wAt('l02', 'karena') + .1 + i * .03; if (t > ti) G.disc(g, 110 + (i % 13) * 66, 1010 + Math.floor(i / 13) * 66, 22, i % 4 === 3 ? P.ink.accent : P.ink.t[4]); }
}
const SUS = [{ hk: 'teal', name: 'TRANSFER', draw: (x, y, s, c, c2) => { bank(x - s * .45, y + s * .3, s * .5, c); bank(x + s * .45, y + s * .3, s * .5, c); arrow(x - s * .3, y - s * .35, x + s * .3, y - s * .35, s * .07, c2); } },
  { hk: 'violet', name: 'TOP UP', draw: (x, y, s, c, c2) => phone(x, y, s * .9, c, c2) },
  { hk: 'coral', name: 'TARIK TUNAI', draw: (x, y, s, c, c2) => atm(x, y + s * .1, s * .9, c, c2, 1, .6) }];
function sSuspects(t) {
  background(t, 'ink', false, 5);
  mt(t, T.c[2] + .05, '3 BIAYA RECEH', 70, 470, 130, G.CREAM, { fit: 940 });
  SUS.forEach((s, i) => {
    const ti = T.c[2] + .25 + i * BEAT, x = 70 + i * 320, y = 620; if (t < ti) return; const k = E.oExp(seg(t, ti, ti + .3));
    g.save(); g.beginPath(); g.rect(x, y, 300, 560 * k); g.clip(); G.rrect(g, x, y, 300, 560, 26, P[s.hk].t[2]);
    if (i === 2 && t < T.c[5]) { g.font = G.F.en(900, 260); g.fillStyle = P[s.hk].fg; g.textAlign = 'center'; g.fillText('?', x + 150, y + 380); }
    else s.draw(x + 150, y + 240, 180, P[s.hk].fg, P[s.hk].t[0]);
    g.font = G.F.mono(34, 800); g.fillStyle = P[s.hk].fg; g.textAlign = 'left'; g.fillText(String(i + 1), x + 22, y + 54);
    g.restore();
  });
  if (t > T.sly) { const x = 70 + 2 * 320, y = 620, r = 6 * Math.sin((t - T.sly) * 10); g.save(); g.strokeStyle = P.ink.accent; g.lineWidth = 8; g.strokeRect(x - 10 - r, y - 10 - r, 320 + 2 * r, 580 + 2 * r); g.restore();
    mt(t, T.sly, 'PALING LICIK', 70 + 2 * 320 + 150, 1270, 40, P.ink.accent, { align: 'center', mono: true, w: 800, ls: '2px' }); }
}
// one chapter: card title → hero on its sun disc → rate line + week row (stamps on beats) → year dots + count-up slam
// one chapter, step by step: the fee once → × times a week = per week (stamps on the week row) → × 52 = per year (52 dots + count)
function sChapter(t, n) {
  const ch = T.ch[n - 1], hk = ch.hk, C = P[hk], fg = C.fg, t0 = T.c[n + 2];
  background(t, hk, t < t0 + BEAT * 2, 10 + n);
  const yearOn = t >= ch.year - .15;
  if (!yearOn) { mt(t, t0 + .05, ch.t1, 70, 450, 140, fg, { fit: 940 }); mt(t, t0 + .13, ch.t2, 70, 570, 90, fg, { fit: 940, w: 800 }); }
  else { mt(t, ch.year - .1, 'SETAHUN', 70, 440, 70, fg, { mono: true, w: 800, ls: '6px' }); counter(t, ch.res, ch.res + .6, 0, ch.total, 70, 600, 150, fg); }
  sunDisc(540, 870, 210, C.t[3]);
  ch.hero(t, 540, 870, 280, fg, C.t[0]);
  // the working, one line per step, on a dark band so it always reads
  const steps = [[ch.once, ch.onceTxt], [ch.week, ch.weekTxt], [ch.year, ch.yearTxt]];
  let k = -1; steps.forEach(([ts], i) => { if (t >= ts - .05) k = i; });
  if (k >= 0) { const [ts, txt] = steps[k]; G.rrect(g, 50, 1100, 980, 92, 16, G.rgba('#111521', .55)); mt(t, ts - .05, txt, 80, 1166, 52, fg, { mono: true, w: 800, ls: '0px', fit: 920 });
    if (k === 1 && t >= ch.week + .4) mt(t, ch.week + .4, '= ' + rp(ch.perWeek) + ' / MINGGU', 80, 1250, 46, P.yellow.t[3], { mono: true, w: 800, ls: '0px' }); }
  if (!yearOn && t >= ch.week) weekRow(t, 80, 1290, 131, C.t[1], fg, ch.days, ch.week + .2, [P.yellow.t[2], P.yellow.t[0]]);
  if (yearOn) yearDots(t, ch.year, 124, 1220, 60, P.yellow.t[2], C.t[1]);
}
function heroTransfer(t, x, y, s, c, c2) {
  bank(x - s * .45, y + s * .35, s * .5, c); bank(x + s * .45, y + s * .35, s * .5, c);
  const ch = T.ch[0], u = ((t - ch.week - .2) / BEAT) % 1, live = t > ch.week + .2 && t < ch.week + .2 + 4 * BEAT;
  G.seg(g, [x - s * .3, y - s * .25], [x + s * .3, y - s * .25], s * .05, c2);
  coin(live ? lerp(x - s * .3, x + s * .3, E.io(u)) : x, y - s * .25 - (live ? Math.sin(u * Math.PI) * s * .2 : 0), s * .1, P.yellow.t[2], P.yellow.t[0]);
}
function heroTopup(t, x, y, s, c, c2) { const ch = T.ch[1], pulse = t > ch.week + .2 ? 1 + .12 * Math.exp(-10 * (((t - ch.rate - .3) / BEAT) % 1)) : 1; phone(x, y, s * .9, c, c2, pulse); }
function heroAtm(t, x, y, s, c, c2) {
  const ch = T.ch[2]; const card = E.oExp(seg(t, ch.rate, ch.rate + .4)), cash = E.oExp(seg(t, ch.rate + .5, ch.rate + .9));
  atm(x - s * .2, y + s * .05, s * .85, c, c2, card, cash);
  // the balance shrinks without a sound
  const lv = 1 - .45 * E.io(seg(t, ch.sneak, ch.sneak + 1.0)); walletIcon(x + s * .55, y + s * .4, s * .42, c, c2, lv);
  if (t > ch.sneak) mt(t, ch.sneak + .1, '−Rp7.500', x + s * .55, y + s * .05, 40, G.CREAM, { align: 'center', mono: true, w: 800, rec: false });
}
// the sum, written out like on paper
function sTotal(t) {
  const C = P.yellow, ink = '#231902'; background(t, 'yellow', t < T.c[6] + BEAT * 2, 20);
  mt(t, T.c[6] + .05, 'KITA JUMLAHKAN', 70, 420, 64, ink, { mono: true, w: 800, ls: '4px' });
  const rows = [[T.add[0], '  Rp520.000', 'transfer'], [T.add[1], '+ Rp156.000', 'top up'], [T.add[2], '+ Rp390.000', 'tarik tunai']];
  rows.forEach(([ts, s1, lab], i) => { mt(t, ts, s1, 70, 560 + i * 110, 92, ink, { mono: true, w: 800, ls: '0px' }); if (t > ts + .3) { g.save(); g.font = G.F.mono(28, 700); g.fillStyle = ink; g.globalAlpha = .7; g.fillText(lab, 760, 545 + i * 110); g.restore(); } });
  if (t > T.slamT - .2) { const p = E.oExp(seg(t, T.slamT - .2, T.slamT + .1)); g.fillStyle = ink; g.fillRect(70, 820, 820 * p, 8); }
  counter(t, T.slamT, T.slamT + .9, 0, 1066000, 70, 990, 150, ink, {});
  mt(t, T.habis - .1, 'HABIS BUAT BIAYA,', 70, 1170, 72, ink, { fit: 940 });
  mt(t, T.habis + .25, 'BUKAN BUAT BARANG.', 70, 1260, 72, ink, { fit: 940 });
}
function sAfter(t) {
  // split screen along a grid line: as it is vs bundled, with the yearly working on each row
  const L = P.coral, R = P.sky, t0 = T.c[7];
  g.fillStyle = L.t[2]; g.fillRect(0, 0, W / 2, H); g.fillStyle = R.t[2]; g.fillRect(W / 2, 0, W / 2, H);
  const pl = pat('coral', 31, .3), pr = pat('sky', 32, .3); g.save(); g.beginPath(); g.rect(0, 0, W / 2, H); g.clip(); G.drawPattern(g, pl, j => (j % 2 ? 1 : -1) * t * 18); g.restore();
  g.save(); g.beginPath(); g.rect(W / 2, 0, W / 2, H); g.clip(); G.drawPattern(g, pr, j => (j % 2 ? -1 : 1) * t * 18); g.restore();
  mt(t, t0 + .05, 'SEKARANG', 50, 380, 56, L.fg, { fit: 440 }); mt(t, t0 + .15, 'DIGABUNG', 590, 380, 56, R.fg, { fit: 440 });
  const rows = [['TRANSFER', 4, 1, 'Rp520.000', 'Rp130.000'], ['TOP UP', 3, 1, 'Rp156.000', 'Rp52.000'], ['ATM LAIN', 1, 0, 'Rp390.000', 'Rp0']];
  rows.forEach(([nm, a, b, ya, yb], i) => { const y = 480 + i * 220;
    g.save(); g.font = G.F.mono(26, 800); g.fillStyle = L.fg; g.fillText(nm, 50, y); g.fillStyle = R.fg; g.fillText(nm, 590, y); g.restore();
    for (let k = 0; k < a; k++) coin(80 + k * 96, y + 60, 36, P.yellow.t[2], P.yellow.t[0]);
    g.save(); g.font = G.F.mono(30, 800); g.fillStyle = L.fg; g.fillText(ya + '/thn', 50, y + 150); g.restore();
    if (t > T.how[i]) { for (let k = 0; k < b; k++) coin(620 + k * 96, y + 60, 36 * E.oBack(seg(t, T.how[i], T.how[i] + .25), 2), P.yellow.t[2], P.yellow.t[0]);
      if (b === 0) { g.save(); g.font = G.F.en(900, 64); g.fillStyle = R.fg; g.fillText('0', 610, y + 84); g.restore(); }
      g.save(); g.font = G.F.mono(22, 700); g.fillStyle = R.fg; g.globalAlpha = .85; g.fillText(b ? '1× /minggu' : 'ATM sendiri', 590 + (b ? 120 : 90), y + 70); g.restore(); }
    if (t > T.res[i]) mt(t, T.res[i], yb + '/thn', 590, y + 150, 30, R.fg, { mono: true, w: 800, ls: '0px' });
  });
  counter(t, t0 + .3, t0 + .8, 0, 1066000, 50, 1210, 70, L.fg); counter(t, T.after182, T.after182 + .5, 0, 182000, 590, 1210, 70, R.fg);
  g.save(); g.font = G.F.mono(22, 700); g.fillStyle = L.fg; g.fillText('TOTAL /TAHUN', 50, 1250); if (t > T.after182) { g.fillStyle = R.fg; g.fillText('TOTAL /TAHUN', 590, 1250); } g.restore();
  if (t > T.hemat) { const p = E.oExp(seg(t, T.hemat, T.hemat + .3)); G.rrect(g, 50, 1290, 980 * p, 150, 30, P.yellow.t[2]); }
  mt(t, T.hemat + .1, 'HEMAT Rp884.000', 540, 1395, 92, '#231902', { align: 'center', fit: 940 });
}
function sFormula(t) {
  const C = P.navy, t0 = T.c[8]; background(t, 'navy', t < t0 + BEAT * 2, 40);
  g.fillStyle = 'rgba(19,37,74,.55)'; g.fillRect(0, 0, W, H);
  mt(t, t0 + .05, 'RUMUS', 70, 420, 60, P.yellow.t[3], { mono: true, w: 800, ls: '8px' });
  mt(t, wAt('l14', 'biaya') - .1, 'BIAYA SEKALI', 70, 620, 150, C.fg, { fit: 940 });
  mt(t, wAt('l14', 'dikali berapa') - .1, '× KALI', 70, 810, 160, C.fg, { fit: 940 });
  mt(t, wAt('l14', 'dikali berapa') + .1, 'SEMINGGU', 70, 960, 140, C.fg, { fit: 940 });
  mt(t, wAt('l14', 'dikali lima') - .15, '× 52', 70, 1210, 230, P.yellow.t[2], { fit: 940 });
}
function sOutro(t) {
  const t0 = T.c[9]; background(t, 'ink', false, 50);
  // tiles collapsing to one point → the end card
  const col = E.i3(seg(t, t0, t0 + .5)); if (col < 1) for (let i = 0; i < 12; i++) { const x = 90 + (i % 4) * 240, y = 400 + Math.floor(i / 4) * 300; G.rrect(g, lerp(x, 520, col), lerp(y, 860, col), 200 * (1 - col) + 40 * col, 260 * (1 - col) + 40 * col, 20, [P.teal.t[2], P.violet.t[2], P.coral.t[2]][i % 3]); }
  mt(t, t0 + .3, 'SIMPAN.', 70, 520, 190, G.CREAM, { fit: 940 });
  mt(t, wAt('l15', 'tulis') - .1, 'PALING SERING', 70, 680, 76, G.CREAM, { fit: 940 });
  mt(t, wAt('l15', 'tulis') + .05, 'NOMOR BERAPA?', 70, 770, 76, G.CREAM, { fit: 940 });
  ['1', '2', '3'].forEach((s, i) => { const ti = wAt('l15', 'nomor') - .2 + i * BEAT / 2; if (t < ti) return; const k = E.oBack(seg(t, ti, ti + .25), 2); G.disc(g, 140 + i * 170, 880, 62 * k, [P.teal.t[2], P.violet.t[2], P.coral.t[2]][i]); g.save(); g.font = G.F.en(900, 70); g.fillStyle = G.CREAM; g.textAlign = 'center'; g.fillText(s, 140 + i * 170, 905); g.restore(); });
  const ts = VO.l16.t0 - .1;
  mt(t, ts, 'KIRIM KE', 70, 1090, 90, G.CREAM, { fit: 940 });
  if (t >= ts + .15) { const p = E.oExp(seg(t, ts + .15, ts + .35)); g.save(); g.font = G.F.en(900, 160); const m = g.measureText('@teman').width; g.restore(); G.rrect(g, 60, 1120, (m + 40) * p, 170, 24, P.ink.accent); }
  mt(t, ts + .2, '@teman', 80, 1260, 160, '#231902', { dur: .25 });
  mt(t, ts + .4, 'yang hobi transfer receh', 70, 1350, 52, G.CREAM, { w: 800, fit: 940 });
  if (t > ts - .9) { g.save(); g.font = G.F.mono(20, 700); g.letterSpacing = '2px'; g.fillStyle = G.rgba('#fbf6ec', .75); g.fillText('ANGKA CONTOH · CEK TARIF DI APLIKASI BANKMU', 70, 1420); g.restore(); if (TXT && t > ts - .9) TXT.push({ id: 'disc', text: 'ANGKA CONTOH · CEK TARIF DI APLIKASI BANKMU', x0: 70, y0: 1404, x1: 760, y1: 1426 }); }
}
// ---------------- captions: two-line band in the chapter's darkest tone, bottom left ----------------
function buildCueLines() {
  g.save(); g.font = `700 40px ${SANS}`; const maxW = 880;
  LINES = CUES.map(c => { const ws = c.text.replace(/(Rp[\d,.]+) (juta|ribu)/g, '$1 $2').split(' '), out = []; let cur = ''; for (const w of ws) { const tt = cur ? cur + ' ' + w : w; if (g.measureText(tt).width > maxW && cur) { out.push(cur); cur = w; } else cur = tt; } if (cur) out.push(cur); return out; });
  g.restore();
}
function subs(t, hk) {
  const i = CUES.findIndex(c => t >= c.t0 && t < c.t1); if (i < 0) return;
  const ls = LINES[i], x = 70, y0 = 1560, band = hk === 'yellow' || hk === 'sky' ? '#111521' : P[hk].t[0];
  g.save(); g.font = `700 40px ${SANS}`; const w = Math.max(...ls.map(l => g.measureText(l).width));
  g.fillStyle = band; g.fillRect(x - 24, y0 - 50, w + 48, ls.length * 54 + 26); g.fillStyle = G.CREAM; ls.forEach((l, j) => g.fillText(l, x, y0 + j * 54)); g.restore();
}
// ---------------- cut list + grid transitions ----------------
const HUE = ['ink', 'ink', 'ink', 'teal', 'violet', 'coral', 'yellow', 'coral', 'navy', 'ink'];
function drawScene(k, t) {
  if (k === 0) sHook(t); else if (k === 1) sTitle(t); else if (k === 2) sSuspects(t);
  else if (k <= 5) sChapter(t, k - 2); else if (k === 6) sTotal(t); else if (k === 7) sAfter(t); else if (k === 8) sFormula(t); else sOutro(t);
}
export async function load(ctx) {
  g = ctx; TL = await (await fetch('timeline.json')).json(); for (const v of TL.voice) VO[v.id] = v; CUES = TL.cues; buildCueLines();
  T.slam = .45;
  T.c = [0, VO.l02.t0 - .15, VO.l03.t0 - .15, VO.l04.t0 - .2, VO.l06.t0 - .2, VO.l08.t0 - .2, VO.l10.t0 - .3, VO.l12.t0 - .2, VO.l14.t0 - .2, VO.l15.t0 - .2].map((c, i) => i ? qb(c) : 0);
  T.sly = wAt('l03', 'Yang') - .2;
  T.ch = [
    { hk: 'teal', t1: 'TRANSFER', t2: 'BEDA BANK', once: wAt('l04', 'Biayanya'), onceTxt: 'Rp2.500 SEKALI KIRIM', week: wAt('l04', 'Seminggu'), weekTxt: '4 × Rp2.500', perWeek: 10000, days: [0, 2, 3, 5], year: VO.l05.t0 - .1, yearTxt: 'Rp10.000 × 52 MINGGU', res: wAt('l05', 'lima ratus'), total: 520000, hero: heroTransfer },
    { hk: 'violet', t1: 'TOP UP', t2: 'DOMPET DIGITAL', once: wAt('l06', 'Biayanya'), onceTxt: 'Rp1.000 SEKALI TOP UP', week: wAt('l06', 'Seminggu'), weekTxt: '3 × Rp1.000', perWeek: 3000, days: [1, 3, 5], year: VO.l07.t0 - .1, yearTxt: 'Rp3.000 × 52 MINGGU', res: wAt('l07', 'seratus'), total: 156000, hero: heroTopup },
    { hk: 'coral', t1: 'TARIK TUNAI', t2: 'DI ATM BANK LAIN', once: wAt('l08', 'Biayanya'), onceTxt: 'Rp7.500 SEKALI TARIK', week: VO.l09.t0 - .1, weekTxt: '1 × Rp7.500', perWeek: 7500, days: [4], year: wAt('l09', 'tujuh ribu') - .1, yearTxt: 'Rp7.500 × 52 MINGGU', res: wAt('l09', 'tiga ratus'), total: 390000, hero: heroAtm },
  ];
  T.ch.forEach(c => { c.rate = c.once; });
  T.ch[2].sneak = wAt('l08', 'Nggak kerasa') - .1;
  T.add = [wAt('l10', 'Lima ratus') - .1, wAt('l10', 'tambah seratus') - .1, wAt('l10', 'tambah tiga') - .1];
  T.slamT = qb(wAt('l10', 'Totalnya') + .1); T.habis = VO.l11.t0;
  T.how = [wAt('l12', 'gabung'), wAt('l12', 'top up'), wAt('l12', 'tarik')];
  T.res = [wAt('l13', 'transfer'), wAt('l13', 'top up'), wAt('l13', 'tarik')];
  T.after182 = wAt('l13', 'Total') - .1; T.hemat = wAt('l13', 'Hemat') - .1;
  T.found = [T.c[3], T.c[4], T.c[5]];
  const ev = (t, type, o = {}) => EV.push({ t: +t.toFixed(3), type, ...o });
  ev(0, 'hit'); ev(T.slam, 'slam'); for (let i = 0; i < 6; i++) ev((i + 1) * BEAT * .5, 'coin', { i });
  T.c.slice(1).forEach((c, i) => ev(c, 'wipe', { i }));
  ev(wAt('l02', 'baru') - .1, 'slam');
  [0, 1, 2].forEach(i => ev(T.c[2] + .25 + i * BEAT, 'pok', { i })); ev(T.sly, 'sting');
  T.ch.forEach((c, n) => { c.days.forEach((d, i) => ev(c.week + .2 + i * BEAT, 'coin', { i: n * 4 + i })); ev(c.once, 'pok', { i: n }); ev(c.res - .3, 'riser'); ev(c.res + .6, 'land', { n }); });
  ev(T.ch[2].once, 'card'); ev(T.ch[2].once + .5, 'cash'); T.add.forEach((a, i) => ev(a, 'pok', { i }));
  ev(T.slamT - BEAT / 2, 'cue', { name: 'silence' }); ev(T.slamT + .9, 'boom'); ev(T.slamT + .9, 'cue', { name: 'back' });
  T.how.forEach((a, i) => ev(a, 'coin', { i: 20 + i })); T.res.forEach((a, i) => ev(a, 'pok', { i })); ev(T.after182 + .5, 'land', { n: 3 }); ev(T.hemat, 'ding');
  ev(wAt('l14', 'dikali lima') - .15, 'slam'); ev(VO.l16.t0 + .1, 'pok', { i: 3 });
  ev(T.c[6], 'cue', { name: 'total' }); ev(T.c[7], 'cue', { name: 'after' }); ev(T.c[9], 'cue', { name: 'outro' });
  EV.sort((a, b) => a.t - b.t);
}
export function events() { return EV; }
export function render(t, q, texts = false) {
  TXT = texts ? [] : null; t = clamp(t, 0, TL.end - 1e-3);
  g.setTransform(1, 0, 0, 1, 0, 0); G.g = g;
  let k = 0; for (let i = 0; i < T.c.length; i++) if (t >= T.c[i]) k = i;
  drawScene(k, t);
  // grid transition: the next chapter's rows slide in from alternating sides, a few frames around the cut
  const nx = T.c[k + 1];
  if (nx !== undefined && t > nx - .18) {
    const u = E.ioExp(seg(t, nx - .18, nx)), hk = HUE[k + 1], pt = pat(hk, 90 + k, .8);
    g.save(); for (let j = 0; j < Math.ceil(H / G.CELL) + 1; j++) { const dir = j % 2 ? 1 : -1, x = dir * (1 - u) * W; g.drawImage(pt, 0, j * G.CELL, pt.width, G.CELL, x - G.CELL, j * G.CELL, pt.width, G.CELL + .5); } g.restore();
  }
  if (t < T.c[k] + .2 && k > 0) {
    const u = E.ioExp(seg(t, T.c[k], T.c[k] + .2)), hk = HUE[k], pt = pat(hk, 90 + k - 1, .8);
    g.save(); for (let j = 0; j < Math.ceil(H / G.CELL) + 1; j++) { const dir = j % 2 ? -1 : 1, x = dir * u * W; g.drawImage(pt, 0, j * G.CELL, pt.width, G.CELL, x - G.CELL, j * G.CELL, pt.width, G.CELL + .5); } g.restore();
  }
  const n = k >= 3 && k <= 5 ? k - 2 : k > 5 ? 4 : 0;
  hud(t, HUE[k], n);
  if (!q || q.get('nosub') !== '1') subs(t, HUE[k]);
  return TXT;
}
