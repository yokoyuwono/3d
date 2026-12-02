// Demo: "Kamu jadi raja" — warm animated-film style test with lip-sync, blinking and gestures (fictional kingdom).
import * as THREE from 'three';
import { clamp, lerp, smoothstep } from '../../src/util.js';
import { W, H, $, show, pop, createRenderer, loadTiming, captions, tagger, startPlayer } from '../../src/kit.js';
import { Toon, Courtyard, CoinPile, signBoard, mealTable, makeComposer, put, phys } from '../../src/toon.js';

const BASE = './episodes/toon1/';
const KEY = /^(Selamat!|raja\.|pajak,|menggunung\.|hebat\.|gratis|bocor\.|sini,|sana\.|ini\.|mana\?)$/i;

const stage = $('stage');
const { renderer, size } = createRenderer(stage);
renderer.toneMappingExposure = 1.0;
const camera = new THREE.PerspectiveCamera(30, W / H, 0.1, 300);
const tag = tagger($('tags'), camera);
const V = (x, y, z) => new THREE.Vector3(x, y, z);

const [T, LIPS] = await Promise.all([loadTiming(BASE + 'assets/timing.json'), (await fetch(BASE + 'assets/lips.json')).json()]);
const { S, E, wT, sentence: sn, CAPS } = T;
const lipAt = (t) => { for (const s of LIPS.segs) { const i = Math.floor((t - s.start) * LIPS.fps); if (i >= 0 && i < s.v.length) return s.v[i]; } return 0; };

const set = new Courtyard();
const scene = set.scene;
const fx = makeComposer(renderer, scene, camera, size.w, size.h);
let lastW = size.w;

// cast
const king = new Toon({ kind: 'king', skin: 0xd99a72, suit: 0x2d3040, shirt: 0xe6c060, tie: 0x47619a, hat: 'crown', cape: true, moustache: true, seed: 1 });
king.root.position.set(0, 0.2, -3.2); scene.add(king.root);
const citizens = [
  new Toon({ kind: 'adult', skin: 0xb9805a, suit: 0x3a8a5a, pants: 0x2a3a5a, hat: 'peci', seed: 2 }),
  new Toon({ kind: 'adult', skin: 0xd8a07a, suit: 0xd88a3a, pants: 0x3a3a48, hat: 'hijab', hijab: 0x7a3a9a, seed: 3 }),
  new Toon({ kind: 'adult', skin: 0xa8704a, suit: 0x4a7ac8, pants: 0x2a2a30, seed: 4, moustache: true }),
];
citizens.forEach((c) => scene.add(c.root));
const cheer = [
  new Toon({ kind: 'adult', skin: 0xc8906a, suit: 0xc84a4a, pants: 0x2a3a5a, hat: 'hijab', hijab: 0x2a7a8a, seed: 5 }),
  new Toon({ kind: 'adult', skin: 0xb9805a, suit: 0x6a8a3a, pants: 0x3a3a48, seed: 6 }),
];
cheer[0].root.position.set(-4.2, 0.2, -1.5); cheer[0].root.rotation.y = 0.5; cheer[1].root.position.set(4.6, 0.2, -0.8); cheer[1].root.rotation.y = -0.6;
cheer.forEach((c) => scene.add(c.root));
const kids = [
  new Toon({ kind: 'kid', skin: 0xc8906a, suit: 0xf4f4f4, pants: 0xb02a30, seed: 7 }),
  new Toon({ kind: 'kid', skin: 0xb9805a, suit: 0xf4f4f4, pants: 0xb02a30, hat: 'hijab', hijab: 0xf4f4f4, seed: 8 }),
  new Toon({ kind: 'kid', skin: 0xd8a07a, suit: 0xf4f4f4, pants: 0x2a4a8a, seed: 9 }),
];
const table = mealTable(3); table.position.set(-3.2, 0.18, 3.2); scene.add(table);
kids.forEach((k, i) => { k.root.position.set(-4.4 + i * 1.2, 0.18, 2.35); scene.add(k.root); });
const cronies = [0, 1].map((i) => new Toon({ kind: 'adult', skin: 0xc8906a, suit: 0x18181c, shirt: 0xf4f4f4, tie: 0x8a1a22, glasses: true, seed: 10 + i, moustache: i === 1 }));
cronies.forEach((c) => scene.add(c.root));

// props: tax box + coin pile, banner, the leaky golden chute to the kitchen
const box = new THREE.Group(); box.position.set(3.6, 0.18, -1.4); scene.add(box);
put(new THREE.Mesh(new THREE.BoxGeometry(1.4, 1.2, 1.1), phys(0x8a5a32, { roughness: 0.6, clearcoat: 0.2 })), 0, 0.6, 0, box);
put(new THREE.Mesh(new THREE.BoxGeometry(0.6, 0.05, 0.12), phys(0x111111)), 0, 1.22, 0, box);
const boxSign = signBoard([['PAJAK RAKYAT', 110, 0.5]], 1.5, 0.5, { bg: '#2f5fb0', fg: '#ffffff', border: '#e8e0d0' }); boxSign.position.set(0, 0.6, 0.6); box.add(boxSign);
const pile = new CoinPile(700, 1.5); pile.group.position.set(3.4, 0.18, -4.6); scene.add(pile.group);
const banner = signBoard([['PROGRAM', 64, 0.25], ['MAKAN GRATIS', 120, 0.55], ['untuk anak sekolah', 52, 0.82]], 3.6, 1.6, { bg: '#c8282a', fg: '#ffffff', border: '#f0d060', posts: 2.6 });
banner.position.set(-3.4, 3.0, -4.2); scene.add(banner);
const kitchen = new THREE.Group(); kitchen.position.set(11.5, 0.18, 6.5); kitchen.rotation.y = -0.6; scene.add(kitchen);
put(new THREE.Mesh(new THREE.BoxGeometry(4, 3, 3), phys(0xf0e6d4, { roughness: 0.8 })), 0, 1.5, 0, kitchen);
put(new THREE.Mesh(new THREE.ConeGeometry(3.2, 1.6, 4), phys(0xb04a30)), 0, 3.8, 0, kitchen).rotation.y = Math.PI / 4;
const ks = signBoard([['DAPUR', 120, 0.5]], 2, 0.7, { bg: '#f4f0e6' }); ks.position.set(0, 2.4, 1.56); kitchen.add(ks);
const path = new THREE.CatmullRomCurve3([V(3.4, 2.2, -4.6), V(4.6, 2.6, -2), V(6.2, 2.4, 0.4), V(8.4, 2.3, 3.2), V(10.4, 2.0, 5.4)]);
put(new THREE.Mesh(new THREE.TubeGeometry(path, 60, 0.32, 16), new THREE.MeshPhysicalMaterial({ color: 0xe8c060, metalness: 0.9, roughness: 0.25, transparent: true, opacity: 0.55, side: THREE.DoubleSide })), 0, 0, 0, scene);
const coinGeo = new THREE.CylinderGeometry(0.12, 0.12, 0.035, 18), coinMat = new THREE.MeshPhysicalMaterial({ color: 0xe8b84a, metalness: 1, roughness: 0.22 });
const flow = Array.from({ length: 40 }, (_, i) => { const m = put(new THREE.Mesh(coinGeo, coinMat), 0, 0, 0, scene); return { m, ph: i / 40 }; });
const LEAK = [0.36, 0.66];
const drips = Array.from({ length: 24 }, (_, i) => { const m = put(new THREE.Mesh(coinGeo, coinMat), 0, 0, 0, scene); return { m, leak: i % 2, ph: (i * 0.37) % 1 }; });
LEAK.forEach((u, i) => { const p = path.getPoint(u); cronies[i].root.position.set(p.x + (i ? 0.9 : -0.9), 0.18, p.z + 0.4); cronies[i].root.rotation.y = i ? -0.9 : 0.9; const sack = put(new THREE.Mesh(new THREE.SphereGeometry(0.42, 20, 14), phys(0xc8a878, { roughness: 0.9 })), p.x, 0.55, p.z, scene); sack.scale.y = 1.2; });

// ------------------------------------------------------------------ timeline
const END = E(6) + 0.6;
const DURATION = Math.ceil(END + 2.4);
const tBox = S(2);
const SHOTS = [
  { id: 'crown', t0: 0, t1: sn(1, 1).start, cam: (k) => ({ pos: V(lerp(2.8, 2.2, k), lerp(3.6, 3.4, k), lerp(9.5, 7.8, k)), tgt: V(0, 2.7, -3), focus: lerp(13, 11, k) }), confetti: 1, kingTalks: true },
  { id: 'smug', t0: sn(1, 1).start, t1: tBox, cam: (k) => ({ pos: V(lerp(0.9, 0.7, k), 3.95, lerp(2.6, 2.2, k)), tgt: V(0, 3.55, -3), focus: 5.8 }), confetti: 0.6, kingTalks: true },
  { id: 'tax', t0: tBox, t1: tBox + 2.1, cam: (k) => ({ pos: V(lerp(7.4, 6.8, k), lerp(4.2, 3.8, k), lerp(12.5, 11.5, k)), tgt: V(5, 1.4, -0.8), fov: 36, focus: 12 }) },
  { id: 'pile', t0: tBox + 2.1, t1: S(3), cam: (k) => ({ pos: V(lerp(0.6, 1.0, k), lerp(3.2, 3.8, k), lerp(0.2, -0.4, k)), tgt: V(3.4, 1.0, -4.6), focus: 5.2 }) },
  { id: 'announce', t0: S(3), t1: sn(3, 1).start, cam: (k) => ({ pos: V(lerp(2, 1, k), 3, lerp(8, 7, k)), tgt: V(-1.6, 2.8, -3.6), focus: 10 }), kingTalks: true },
  { id: 'kids', t0: sn(3, 1).start, t1: S(4), cam: (k) => ({ pos: V(lerp(-3.2, -3, k), lerp(2.4, 2.2, k), lerp(8.5, 7.8, k)), tgt: V(-3.3, 1.8, 2.6), focus: 5.6 }), food: 1 },
  { id: 'chute', t0: S(4), t1: sn(4, 1).start, cam: (k) => ({ pos: V(lerp(0.5, 2, k), lerp(6, 5, k), lerp(10, 9, k)), tgt: V(lerp(4.5, 6.5, k), 2, lerp(-1, 1.6, k)), focus: 10 }) },
  { id: 'here', t0: sn(4, 1).start, t1: wT(4, /^sana/) - 0.5, cam: (k) => { const p = path.getPoint(LEAK[0]); return { pos: V(p.x - 1.6, 3.0, p.z + 6.8), tgt: V(p.x - 0.6, 1.9, p.z), fov: 36, focus: 7.0 }; } },
  { id: 'there', t0: wT(4, /^sana/) - 0.5, t1: S(5), cam: (k) => { const p = path.getPoint(LEAK[1]); return { pos: V(p.x - 1.4, 3.0, p.z + 7.2), tgt: V(p.x + 0.6, 1.9, p.z), fov: 36, focus: 7.4 }; } },
  { id: 'plates', t0: S(5), t1: wT(5, /^ini/) - 0.15, cam: (k) => ({ pos: V(lerp(-3.2, -3.1, k), lerp(2.6, 2.4, k), lerp(7.2, 6.6, k)), tgt: V(-3.3, 1.7, 2.6), focus: 4.4 }), food: 0.1, sad: true },
  { id: 'this', t0: wT(5, /^ini/) - 0.15, t1: S(6), cam: (k) => ({ pos: V(-3.0, lerp(2.6, 2.4, k), lerp(5.8, 5.4, k)), tgt: V(-3.2, 1.7, 2.9), fov: 34, focus: 2.6 }), food: 0.1, sad: true },
  { id: 'question', t0: S(6), t1: DURATION + 1, cam: (k) => ({ pos: V(lerp(0.6, 0.2, k), 3.9, lerp(2.4, 1.8, k)), tgt: V(0, 3.55, -3), focus: lerp(5.6, 5.0, k) }), kingTalks: true },
];
const shotAt = (t) => SHOTS.find((s) => t >= s.t0 && t < s.t1) || SHOTS[SHOTS.length - 1];

// ------------------------------------------------------------------ render
function renderAt(t) {
  const shot = shotAt(t);
  const k = clamp((t - shot.t0) / (shot.t1 - shot.t0));
  const lip = lipAt(t);
  // king: crown drops in, talks with the narration in his shots, smug at the end
  const crownDrop = 1 - smoothstep(0.2, 0.9, t);
  if (king.crown) king.crown.position.y = 0.78 + crownDrop * 2.5;
  const kingPose = shot.id === 'announce' ? 'present' : shot.id === 'crown' ? (t > 0.9 ? 'arms' : 'idle') : shot.id === 'question' ? 'sly' : shot.id === 'tax' || shot.id === 'pile' ? 'arms' : 'idle';
  king.update(t, { mouth: shot.kingTalks ? lip : 0, pose: kingPose, mood: shot.id === 'question' || shot.id === 'smug' ? 0.8 : 0.2, look: shot.id === 'question' || shot.id === 'smug' ? [0.15, 0] : [0, 0] });
  // citizens walk to the tax box one after another, drop a coin, walk off
  citizens.forEach((c, i) => {
    const u = clamp((t - tBox + 0.4 - i * 1.0) / 2.6);
    const x = lerp(8.5, 4.6, smoothstep(0, 0.45, u)) + (u > 0.6 ? (u - 0.6) * 9 : 0);
    c.root.position.set(x, 0.18, -0.4 + i * 0.5); c.root.rotation.y = u > 0.45 && u < 0.6 ? -Math.PI / 2 - 0.6 : u > 0.6 ? Math.PI / 2 : -Math.PI / 2;
    c.update(t, { pose: u > 0.45 && u < 0.6 ? 'give' : u > 0 && u < 1 ? 'walk' : 'idle', mood: -0.2 });
  });
  pile.set(0.08 + 0.92 * smoothstep(tBox, S(3), t));
  cheer.forEach((c) => c.update(t, { pose: t < tBox || (t > S(3) && t < S(4)) ? 'cheer' : 'idle', mouth: t < tBox || (t > S(3) && t < S(4)) ? 0.7 : 0, mood: 0.3 }));
  // kids: cheer at full plates, sad at nearly empty ones
  kids.forEach((kd, i) => kd.update(t, { pose: shot.sad ? 'sad' : shot.id === 'kids' ? (i === 1 ? 'eat' : 'cheer') : 'idle', mouth: shot.id === 'kids' ? 0.6 : 0, mood: shot.sad ? -0.9 : 0.4, look: shot.sad ? [0, -0.6] : [0, 0] }));
  table.userData.setFood(shot.food ?? (t < S(5) ? 1 : 0.1));
  // coins sliding down the chute, some dropping out at the two leaks into the cronies' sacks
  const flowing = t > S(4) - 0.5;
  flow.forEach((q) => { const u = (q.ph + t * 0.18) % 1; q.m.visible = flowing; const p = path.getPoint(u); q.m.position.copy(p).add(V(0, -0.15, 0)); q.m.rotation.set(t * 3 + q.ph * 9, q.ph * 5, 0); });
  drips.forEach((q) => { const f = (q.ph + t * 0.9) % 1; const p = path.getPoint(LEAK[q.leak]); q.m.visible = flowing; q.m.position.set(p.x + Math.sin(q.ph * 20) * 0.2, lerp(p.y - 0.3, 0.7, f * f), p.z + Math.cos(q.ph * 20) * 0.2); q.m.rotation.set(t * 8, q.ph, 0); });
  cronies.forEach((c, i) => c.update(t, { pose: flowing ? 'grab' : 'idle', mood: 0.9, mouth: (shot.id === 'here' && i === 0) || (shot.id === 'there' && i === 1) ? 0.4 + 0.3 * Math.sin(t * 9) : 0 }));
  set.update(t, { confetti: shot.confetti ?? 0 });
  const c = shot.cam(k);
  camera.position.copy(c.pos); camera.lookAt(c.tgt); camera.fov = c.fov ?? 30; camera.updateProjectionMatrix();
  fx.bokeh.uniforms.focus.value = c.focus ?? camera.position.distanceTo(c.tgt);
  if (size.w !== lastW) { fx.setSize(size.w, size.h); lastW = size.w; }
  fx.composer.render();
  overlays(t, shot);
}

function overlays(t, shot) {
  caption(t, t > END);
  tag.hideAll();
  show('pill', 0);
  show('end', smoothstep(END, END + 0.4, t));
  show('note', t < END ? 0.8 : 0);
  $('note').textContent = 'Kerajaan fiktif · demo gaya';
  show('scan', 0); show('tint', 0);
  let fl = 0;
  for (const s of SHOTS.slice(1).map((x) => x.t0)) if (t >= s && t < s + 0.08) fl = Math.max(fl, 0.25 * (1 - (t - s) / 0.08));
  show('flash', fl);
  show('fade', 1 - smoothstep(0, 0.15, t));
}
const caption = captions($('cap'), CAPS, KEY);

startPlayer({ renderAt, duration: DURATION, audioUrl: BASE + 'assets/soundtrack.mp3', chapters: [] });
window.EVENTS = { duration: DURATION, end: END, shots: SHOTS.map((s) => s.t0), coins: [tBox, S(3)], crown: 0.9, leak: S(4), sad: S(5), question: S(6) };
for (const t of [0.5, 2.5, 5, 7, 9, 12, 15, 18, 21, 22.5, 24]) renderAt(t);
renderAt(0);
