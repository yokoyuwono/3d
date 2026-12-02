// Warm animated-film look: original cartoon characters with lip-sync, blinking and gestures, a castle courtyard set,
// story props (signboards, coin piles, a tax box, a long school-meal table) and the post-processing chain.
import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { GTAOPass } from 'three/addons/postprocessing/GTAOPass.js';
import { BokehPass } from 'three/addons/postprocessing/BokehPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';
import { mergeVertices } from 'three/addons/utils/BufferGeometryUtils.js';
import { clamp, lerp, mulberry32 } from './util.js';

const C = (c) => new THREE.Color(c);
export const phys = (c, o = {}) => new THREE.MeshPhysicalMaterial({ color: c, roughness: 0.6, ...o });
const smooth = (g) => { const m = mergeVertices(g); m.computeVertexNormals(); return m; };
export const put = (mesh, x, y, z, parent) => { mesh.position.set(x, y, z); mesh.castShadow = mesh.receiveShadow = true; parent.add(mesh); return mesh; };
const skinMat = (c) => phys(c, { roughness: 0.48, sheen: 0.6, sheenColor: C(0xff8a70), sheenRoughness: 0.6, clearcoat: 0.06 });
const cloth = (c, sheen = 0x9098b8) => phys(c, { roughness: 0.6, sheen: 1, sheenColor: C(sheen), sheenRoughness: 0.45 });
const GOLD = new THREE.MeshPhysicalMaterial({ color: 0xe8b84a, metalness: 1, roughness: 0.22, clearcoat: 0.5 });

// ------------------------------------------------------------------ characters
export class Toon {
  // o: kind ('king' | 'adult' | 'kid'), skin, suit, shirt, pants, hair, tie, hat ('crown' | 'hijab' | 'peci' | 'chef' | null),
  //    cape, glasses, moustache, scale
  constructor(o = {}) {
    const kid = o.kind === 'kid';
    this.o = o;
    const root = (this.root = new THREE.Group());
    const SK = skinMat(o.skin ?? 0xd99a72);
    const suit = cloth(o.suit ?? 0x2d3040);
    this.body = new THREE.Group(); root.add(this.body);
    const tall = kid ? 0.72 : 1;
    // pear torso
    const prof = []; const bw = kid ? 0.55 : o.kind === 'king' ? 0.78 : 0.64;
    for (let i = 0; i <= 20; i++) { const y = i / 20; prof.push(new THREE.Vector2(0.12 + bw * Math.sin(Math.PI * (0.18 + 0.62 * y)) * (1.08 - 0.45 * y), y * 1.75 * tall)); }
    put(new THREE.Mesh(new THREE.LatheGeometry(prof, 40), suit), 0, 0.7 * tall, 0, this.body);
    if (o.shirt != null) { const sh = put(new THREE.Mesh(new THREE.ConeGeometry(0.27 * tall, 0.65 * tall, 20, 1, true), phys(o.shirt)), 0, (0.7 + 1.45) * tall, 0.33 * tall, this.body); sh.rotation.x = Math.PI + 0.25; }
    if (o.tie != null) { const t = put(new THREE.Mesh(new THREE.ConeGeometry(0.08, 0.55, 12), phys(o.tie, { roughness: 0.4, clearcoat: 0.4 })), 0, (0.7 + 1.3) * tall, 0.55 * tall, this.body); t.rotation.x = Math.PI + 0.15; }
    if (o.cape) {
      const cape = put(new THREE.Mesh(new THREE.CylinderGeometry(0.85, 1.25, 2.3, 40, 4, true, Math.PI * 0.6, Math.PI * 0.8), phys(0x9a1c28, { roughness: 0.5, sheen: 1, sheenColor: C(0xff6a6a), sheenRoughness: 0.35, side: THREE.DoubleSide })), 0, 1.5, -0.05, this.body);
      put(new THREE.Mesh(new THREE.TorusGeometry(0.62, 0.12, 16, 40), phys(0xf4efe6, { roughness: 0.9, sheen: 1, sheenColor: C(0xffffff) })), 0, 2.5, 0, this.body).rotation.x = Math.PI / 2;
    }
    if (o.apron) put(new THREE.Mesh(new THREE.BoxGeometry(0.75, 0.9, 0.05), phys(0xf4f4f0)), 0, 1.35 * tall, 0.62 * tall, this.body);
    // legs
    const pants = cloth(o.pants ?? o.suit ?? 0x2d3040);
    this.legs = [-1, 1].map((s) => {
      const g = new THREE.Group(); g.position.set(s * 0.26 * tall, 0.75 * tall, 0); root.add(g);
      put(new THREE.Mesh(new THREE.CapsuleGeometry(0.16 * tall, 0.45 * tall, 8, 16), pants), 0, -0.35 * tall, 0, g);
      put(new THREE.Mesh(new THREE.SphereGeometry(0.2 * tall, 20, 14), phys(0x2a1a12, { roughness: 0.3, clearcoat: 0.8 })), 0, -0.68 * tall, 0.1, g).scale.set(1, 0.6, 1.5);
      return g;
    });
    // arms (shoulder pivots)
    this.arms = [-1, 1].map((s) => {
      const g = new THREE.Group(); g.position.set(s * (bw + 0.02) * tall * 0.95, 2.15 * tall, 0); this.body.add(g);
      put(new THREE.Mesh(new THREE.CapsuleGeometry(0.14 * tall, 0.8 * tall, 8, 16), suit), 0, -0.48 * tall, 0, g);
      const hand = put(new THREE.Mesh(smooth(new THREE.SphereGeometry(0.18 * tall, 20, 14)), SK), 0, -1.0 * tall, 0.05, g); hand.scale.set(1, 1.15, 0.85);
      put(new THREE.Mesh(new THREE.CapsuleGeometry(0.055 * tall, 0.1, 6, 10), SK), s * -0.12, -0.94 * tall, 0.1, g).rotation.z = s * 0.8;
      g.userData.hand = hand; g.userData.s = s;
      return g;
    });
    // head
    const hs = kid ? 0.92 : 1;
    const head = (this.head = new THREE.Group()); head.position.y = (kid ? 2.4 : 3.3) * tall + (kid ? 0.55 : 0); this.body.add(head);
    head.scale.setScalar(hs);
    put(new THREE.Mesh(smooth(new THREE.SphereGeometry(0.8, 56, 40)), SK), 0, 0, 0, head).scale.set(1, 1.08, 0.96);
    put(new THREE.Mesh(smooth(new THREE.SphereGeometry(0.62, 40, 28)), SK), 0, -0.3, 0.12, head).scale.set(1.12, 0.9, 0.95);
    for (const s of [-1, 1]) {
      put(new THREE.Mesh(smooth(new THREE.SphereGeometry(0.19, 28, 20)), phys(0xe8907a, { roughness: 0.5, sheen: 0.8, sheenColor: C(0xff9a8a) })), s * 0.47, -0.24, 0.52, head).scale.set(1, 0.8, 0.6);
      put(new THREE.Mesh(smooth(new THREE.SphereGeometry(0.17, 24, 16)), SK), s * 0.8, -0.02, 0, head).scale.set(0.5, 1, 0.8);
    }
    // eyes with blinking lids and movable irises
    this.eyes = [-0.26, 0.26].map((x) => {
      const g = new THREE.Group(); g.position.set(x, 0.12, 0.6); g.rotation.y = x * 0.9; head.add(g);
      put(new THREE.Mesh(new THREE.SphereGeometry(0.25, 40, 28), new THREE.MeshPhysicalMaterial({ color: 0xfbf8f2, roughness: 0.2, clearcoat: 1, clearcoatRoughness: 0.03 })), 0, 0, 0, g);
      const look = new THREE.Group(); g.add(look);
      const iris = put(new THREE.Mesh(new THREE.SphereGeometry(0.135, 32, 20), new THREE.MeshPhysicalMaterial({ color: o.eye ?? 0x8a5222, roughness: 0.25, clearcoat: 1 })), 0.0, -0.01, 0.19, look); iris.scale.z = 0.42;
      const pupil = put(new THREE.Mesh(new THREE.SphereGeometry(0.075, 24, 16), new THREE.MeshPhysicalMaterial({ color: 0x080404, roughness: 0.1, clearcoat: 1 })), 0.0, -0.01, 0.235, look); pupil.scale.z = 0.35;
      put(new THREE.Mesh(new THREE.SphereGeometry(0.028, 12, 8), new THREE.MeshBasicMaterial({ color: 0xffffff })), 0.045, 0.035, 0.255, look);
      const lid = put(new THREE.Mesh(new THREE.SphereGeometry(0.262, 36, 18, 0, Math.PI * 2, 0, Math.PI * 0.5), SK), 0, 0, 0, g);
      return { g, look, lid, x };
    });
    // brows
    this.brows = [-1, 1].map((s) => { const b = put(new THREE.Mesh(new THREE.CapsuleGeometry(0.05, 0.2, 8, 12), phys(o.hair ?? 0x1e130e, { roughness: 0.9 })), s * 0.27, 0.45, 0.72, head); b.rotation.z = Math.PI / 2; b.rotation.y = s * 0.35; return b; });
    // nose, moustache
    put(new THREE.Mesh(smooth(new THREE.SphereGeometry(kid ? 0.12 : 0.16, 28, 20)), phys(0xd48c66, { roughness: 0.45, sheen: 0.6, sheenColor: C(0xff9070) })), 0, -0.1, 0.86, head).scale.set(1.1, 0.95, 1);
    if (o.moustache) for (const s of [-1, 1]) { const m = put(new THREE.Mesh(new THREE.CapsuleGeometry(0.08, 0.34, 10, 16), phys(0x1e130e, { roughness: 0.9, sheen: 0.6, sheenColor: C(0x604030) })), s * 0.22, -0.28, 0.8, head); m.rotation.z = s * 1.05; m.rotation.y = s * -0.45; }
    // mouth: dark opening that scales with speech, teeth, upper lip arc
    this.mouth = new THREE.Group(); this.mouth.position.set(0, -0.4, 0.8); this.mouth.rotation.x = -0.2; head.add(this.mouth);
    this.mouthIn = put(new THREE.Mesh(new THREE.SphereGeometry(0.17, 32, 20), phys(0x4a0c14, { roughness: 0.5 })), 0, 0, 0, this.mouth); this.mouthIn.scale.set(1.15, 0.2, 0.35);
    this.teeth = put(new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.05, 0.05), phys(0xfafaf4, { roughness: 0.3 })), 0, 0.03, 0.05, this.mouth);
    this.tongue = put(new THREE.Mesh(new THREE.SphereGeometry(0.09, 16, 12), phys(0xd0505a, { roughness: 0.5 })), 0, -0.04, 0.03, this.mouth); this.tongue.scale.set(1.2, 0.4, 0.6);
    // hair / hats
    const hairM = phys(o.hair ?? 0x22160f, { roughness: 0.7, sheen: 0.6, sheenColor: C(0x7a5a40) });
    if (o.hat !== 'hijab') put(new THREE.Mesh(smooth(new THREE.SphereGeometry(0.82, 44, 22, 0, Math.PI * 2, 0, Math.PI * 0.38)), hairM), 0, 0.08, -0.03, head).scale.set(1, 1.08, 0.97);
    if (kid && o.hat !== 'hijab') for (let i = 0; i < 3; i++) put(new THREE.Mesh(new THREE.ConeGeometry(0.12, 0.3, 10), hairM), -0.15 + i * 0.15, 0.85, 0.2, head).rotation.x = 0.5;
    if (o.hat === 'hijab') { const hm = cloth(o.hijab ?? 0x3a8a7a, 0xb8f0e0); hm.side = THREE.DoubleSide; const hj = put(new THREE.Mesh(new THREE.SphereGeometry(0.9, 48, 32, Math.PI / 2 + 0.75, Math.PI * 2 - 1.5, 0, Math.PI * 0.8), hm), 0, 0.02, -0.04, head); hj.scale.set(1, 1.1, 1.02); const drape = put(new THREE.Mesh(new THREE.CylinderGeometry(0.62, 0.95, 0.8, 32, 1, true), hm), 0, -0.85, -0.05, head); }
    if (o.hat === 'peci') put(new THREE.Mesh(new THREE.CylinderGeometry(0.62, 0.66, 0.38, 32), phys(0x15151a, { roughness: 0.5, sheen: 1, sheenColor: C(0x5a5a70) })), 0, 0.72, -0.04, head);
    if (o.hat === 'chef') { put(new THREE.Mesh(new THREE.CylinderGeometry(0.6, 0.6, 0.45, 32), phys(0xffffff, { roughness: 0.9 })), 0, 0.8, 0, head); put(new THREE.Mesh(smooth(new THREE.SphereGeometry(0.7, 32, 20)), phys(0xffffff, { roughness: 0.9 })), 0, 1.15, 0, head).scale.set(1, 0.6, 1); }
    if (o.hat === 'crown') {
      const crown = new THREE.Group(); crown.position.y = 0.78; crown.rotation.z = 0.12; head.add(crown);
      put(new THREE.Mesh(new THREE.CylinderGeometry(0.56, 0.6, 0.26, 48, 1, true), GOLD), 0, 0, 0, crown).material.side = THREE.DoubleSide;
      for (let i = 0; i < 8; i++) { const a = (i / 8) * Math.PI * 2; put(new THREE.Mesh(new THREE.ConeGeometry(0.1, 0.32, 16), GOLD), Math.cos(a) * 0.57, 0.28, Math.sin(a) * 0.57, crown); put(new THREE.Mesh(new THREE.SphereGeometry(0.075, 20, 12), new THREE.MeshPhysicalMaterial({ color: [0xd8202a, 0x2a6ad8, 0x20c060][i % 3], roughness: 0.05, clearcoat: 1 })), Math.cos(a) * 0.6, 0.02, Math.sin(a) * 0.6, crown); put(new THREE.Mesh(new THREE.SphereGeometry(0.05, 12, 8), GOLD), Math.cos(a) * 0.57, 0.47, Math.sin(a) * 0.57, crown); }
      this.crown = crown;
    }
    if (o.glasses) { const gm = phys(0x050505, { roughness: 0.1, clearcoat: 1 }); for (const s of [-1, 1]) put(new THREE.Mesh(new THREE.CylinderGeometry(0.21, 0.21, 0.04, 24), gm), s * 0.26, 0.12, 0.85, head).rotation.x = Math.PI / 2; put(new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.04, 0.04), gm), 0, 0.15, 0.86, head); this.eyes.forEach((e) => (e.g.visible = false)); }
    if (o.prop) { this.prop = o.prop; this.arms[1].userData.hand.add(o.prop); }
    root.scale.setScalar(o.scale ?? 1);
    this.seed = mulberry32(o.seed ?? 1)() * 10;
  }
  // a: { mouth 0..1, pose, look:[x,y], mood (-1 sad .. 1 smug), blink:true }
  update(t, a = {}) {
    const p = a.pose || 'idle', w = t + this.seed;
    const [L, R] = this.arms;
    L.rotation.set(0, 0, 0.18); R.rotation.set(0, 0, -0.18);
    this.body.rotation.set(0, 0, 0); this.body.position.y = 0; this.head.rotation.set(0, 0, 0);
    this.legs.forEach((g) => g.rotation.set(0, 0, 0));
    const breathe = Math.sin(w * 2.2) * 0.015;
    this.body.scale.set(1, 1 + breathe, 1);
    if (p === 'idle') { this.head.rotation.z = 0.04 * Math.sin(w * 0.9); L.rotation.z = 0.2 + 0.03 * Math.sin(w); R.rotation.z = -0.2 - 0.03 * Math.sin(w); }
    else if (p === 'present') { R.rotation.z = -1.2 + 0.08 * Math.sin(w * 3); R.rotation.x = -0.4; L.rotation.z = 0.25; this.head.rotation.z = -0.08; }
    else if (p === 'cheer') { const j = Math.abs(Math.sin(w * 5)); L.rotation.z = 2.6; R.rotation.z = -2.6; this.body.position.y = j * 0.25; this.head.rotation.x = -0.15; }
    else if (p === 'arms') { L.rotation.z = 1.3 + 0.1 * Math.sin(w * 4); R.rotation.z = -1.3 - 0.1 * Math.sin(w * 4); }
    else if (p === 'give') { R.rotation.x = -1.2 + 0.25 * Math.max(0, Math.sin(w * 2.5)); R.rotation.z = -0.15; this.body.rotation.x = 0.12; }
    else if (p === 'grab') { R.rotation.x = -1.0 + 0.4 * Math.sin(w * 6); L.rotation.x = -0.9 - 0.4 * Math.sin(w * 6); this.body.rotation.x = 0.18; this.head.rotation.x = 0.2; }
    else if (p === 'sly') { R.rotation.x = -1.4; R.rotation.z = 0.5; L.rotation.z = 0.5; L.rotation.x = -0.4; this.head.rotation.set(0.05, -0.2, 0.12); }
    else if (p === 'sad') { this.head.rotation.x = 0.35; this.body.rotation.x = 0.1; L.rotation.z = 0.08; R.rotation.z = -0.08; }
    else if (p === 'eat') { R.rotation.x = -1.6 + 0.4 * Math.max(0, Math.sin(w * 3)); R.rotation.z = 0.25; this.head.rotation.x = 0.15; }
    else if (p === 'walk') { const s = Math.sin(w * 6); this.legs[0].rotation.x = 0.5 * s; this.legs[1].rotation.x = -0.5 * s; L.rotation.x = -0.4 * s; R.rotation.x = 0.4 * s; this.body.position.y = Math.abs(Math.cos(w * 6)) * 0.05; }
    else if (p === 'shrug') { L.rotation.z = 0.9; R.rotation.z = -0.9; L.rotation.x = -0.6; R.rotation.x = -0.6; this.head.rotation.z = 0.15; this.body.position.y = 0.05 * Math.sin(w * 3); }
    else if (p === 'point') { R.rotation.x = -1.5; R.rotation.z = -0.1; this.head.rotation.y = 0.15; }
    // face
    const m = clamp(a.mouth ?? 0);
    this.mouthIn.scale.set(1.15 - 0.25 * m, 0.18 + 0.95 * m, 0.35);
    this.teeth.visible = m > 0.25; this.tongue.visible = m > 0.45;
    this.head.rotation.x += -0.06 * m;
    const mood = a.mood ?? 0;
    this.brows.forEach((b, i) => { const s = i ? 1 : -1; b.position.y = 0.45 + 0.05 * (a.surprise ?? 0) - 0.03 * Math.max(0, mood); b.rotation.z = Math.PI / 2 + s * (mood > 0 ? -0.25 * mood : 0.35 * mood); });
    const blink = a.blink === false ? 0 : (((w * 0.33) % 1) < 0.04 ? 1 : 0);
    this.eyes.forEach((e, i) => { const open = lerp(-1.05, -0.55, Math.max(0, mood) * (i ? 1 : 0.6)) + (mood < 0 ? 0.25 * -mood : 0); e.lid.rotation.x = lerp(open, 0.35, blink); const lk = a.look || [0, 0]; e.look.rotation.set(-lk[1] * 0.35, lk[0] * 0.45, 0); });
  }
}

// ------------------------------------------------------------------ signs and props
export function signTexture(lines, o = {}) {
  const c = document.createElement('canvas'); c.width = o.w ?? 1024; c.height = o.h ?? 384; const g = c.getContext('2d');
  g.fillStyle = o.border ?? '#3a2616'; g.fillRect(0, 0, c.width, c.height);
  g.fillStyle = o.bg ?? '#f1e4c8'; g.fillRect(18, 18, c.width - 36, c.height - 36);
  g.fillStyle = o.fg ?? '#3a2616'; g.textAlign = 'center'; g.textBaseline = 'middle';
  lines.forEach(([txt, size, y]) => { g.font = `900 ${size}px Inter, Arial, sans-serif`; g.fillText(txt, c.width / 2, y * c.height); });
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; return t;
}
export function signBoard(lines, w, h, o = {}) {
  const g = new THREE.Group();
  const board = put(new THREE.Mesh(new THREE.BoxGeometry(w, h, 0.12), [phys(0x5a3a22), phys(0x5a3a22), phys(0x5a3a22), phys(0x5a3a22), new THREE.MeshPhysicalMaterial({ map: signTexture(lines, o), roughness: 0.7 }), phys(0x5a3a22)]), 0, 0, 0, g);
  if (o.posts) for (const s of [-1, 1]) put(new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.07, o.posts, 10), phys(0x5a3a22)), s * (w / 2 - 0.2), -o.posts / 2, -0.05, g);
  g.userData.board = board;
  return g;
}
export class CoinPile {
  constructor(n = 600, radius = 1.4) {
    this.group = new THREE.Group();
    this.mesh = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.12, 0.12, 0.035, 20), GOLD, n); this.mesh.castShadow = this.mesh.receiveShadow = true;
    const R = mulberry32(5), m = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler();
    this.n = n;
    for (let i = 0; i < n; i++) {
      const k = i / n, r = Math.sqrt(R()) * radius * (1 - k * 0.85), a = R() * Math.PI * 2;
      e.set(R() * 0.8, R() * 3, R() * 0.8); q.setFromEuler(e);
      m.compose(new THREE.Vector3(Math.cos(a) * r, 0.02 + k * radius * 0.95, Math.sin(a) * r), q, new THREE.Vector3(1, 1, 1)); this.mesh.setMatrixAt(i, m);
    }
    this.group.add(this.mesh);
  }
  set(frac) { this.mesh.count = Math.max(0, Math.round(this.n * clamp(frac))); }
}

// school-meal table with kids, plates whose food can shrink
export function mealTable(n = 4) {
  const g = new THREE.Group();
  put(new THREE.Mesh(new THREE.BoxGeometry(5, 0.12, 1.3), phys(0xe8d8b8, { roughness: 0.5 })), 0, 1.1, 0, g);
  for (const x of [-2.2, 2.2]) for (const z of [-0.5, 0.5]) put(new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, 1.1, 8), phys(0x8a8a90, { metalness: 0.6, roughness: 0.3 })), x, 0.55, z, g);
  put(new THREE.Mesh(new THREE.BoxGeometry(5, 0.08, 0.5), phys(0x8a5a32)), 0, 0.62, 1.05, g);
  const plates = [];
  for (let i = 0; i < n; i++) {
    const x = -1.8 + i * (3.6 / (n - 1));
    const p = new THREE.Group(); p.position.set(x, 1.17, 0.25); g.add(p);
    put(new THREE.Mesh(new THREE.BoxGeometry(0.85, 0.05, 0.6), phys(0xd8dce0, { metalness: 0.7, roughness: 0.25 })), 0, 0, 0, p);
    const rice = put(new THREE.Mesh(smooth(new THREE.SphereGeometry(0.17, 20, 14)), phys(0xfbf8f0, { roughness: 0.8 })), -0.2, 0.06, 0, p); rice.scale.y = 0.6;
    const chick = put(new THREE.Mesh(smooth(new THREE.CapsuleGeometry(0.07, 0.16, 6, 12)), phys(0xb8682a, { roughness: 0.5, clearcoat: 0.4 })), 0.12, 0.06, -0.1, p); chick.rotation.z = Math.PI / 2;
    const veg = put(new THREE.Mesh(smooth(new THREE.SphereGeometry(0.09, 14, 10)), phys(0x3a9a3a, { roughness: 0.6 })), 0.15, 0.05, 0.13, p);
    const egg = put(new THREE.Mesh(smooth(new THREE.SphereGeometry(0.08, 14, 10)), phys(0xfff0c0, { roughness: 0.5 })), 0.28, 0.05, 0.05, p); egg.scale.y = 0.5;
    plates.push({ p, food: [rice, chick, veg, egg] });
  }
  g.userData.plates = plates;
  g.userData.setFood = (k) => plates.forEach((pl) => { const [rice, chick, veg, egg] = pl.food; rice.scale.set(lerp(0.35, 1, k), lerp(0.2, 0.6, k), lerp(0.35, 1, k)); chick.visible = k > 0.5; veg.visible = k > 0.3; egg.visible = k > 0.7; });
  return g;
}

// ------------------------------------------------------------------ the courtyard set
export class Courtyard {
  constructor() {
    const s = (this.scene = new THREE.Scene());
    const sky = document.createElement('canvas'); sky.width = 256; sky.height = 1024;
    { const g = sky.getContext('2d'); const gr = g.createLinearGradient(0, 0, 0, 1024); gr.addColorStop(0, '#3d6fb8'); gr.addColorStop(0.55, '#8fb6dc'); gr.addColorStop(0.85, '#f3d6b0'); gr.addColorStop(1, '#f6c89a'); g.fillStyle = gr; g.fillRect(0, 0, 256, 1024);
      for (let i = 0; i < 18; i++) { const x = (i * 71) % 256, y = 160 + (i * 61) % 380, r = 30 + (i % 4) * 14; const c = g.createRadialGradient(x, y, 0, x, y, r); c.addColorStop(0, 'rgba(255,250,240,0.9)'); c.addColorStop(1, 'rgba(255,250,240,0)'); g.fillStyle = c; g.fillRect(x - r, y - r, 2 * r, 2 * r); } }
    const skyT = new THREE.CanvasTexture(sky); skyT.colorSpace = THREE.SRGBColorSpace; s.background = skyT;
    s.fog = new THREE.Fog(0xe8d6c0, 30, 95);
    const key = (this.key = new THREE.DirectionalLight(0xffd8a8, 3.0)); key.position.set(-8, 12, 10); key.castShadow = true;
    key.shadow.mapSize.set(2048, 2048); Object.assign(key.shadow.camera, { left: -16, right: 16, top: 16, bottom: -16, near: 1, far: 60 }); key.shadow.radius = 7; key.shadow.bias = -0.0004; key.shadow.normalBias = 0.02;
    s.add(key, new THREE.DirectionalLight(0x9ec4ff, 0.8).translateX(8).translateY(4).translateZ(6), new THREE.DirectionalLight(0xfff0d8, 2.6).translateX(3).translateY(7).translateZ(-10), new THREE.HemisphereLight(0xcfe2ff, 0x8a6a48, 0.6));
    put(new THREE.Mesh(new THREE.CircleGeometry(80, 64), phys(0x6f9a46, { roughness: 1 })), 0, 0, 0, s).rotation.x = -Math.PI / 2;
    put(new THREE.Mesh(new THREE.BoxGeometry(22, 0.16, 16), phys(0xd9cbb4, { roughness: 0.9 })), 0, 0.08, -1, s);
    for (let i = -10; i <= 10; i += 1.1) for (let j = -8.6; j <= 6.6; j += 1.1) { const tile = put(new THREE.Mesh(new THREE.BoxGeometry(1.04, 0.02, 1.04), phys(0xe2d6c0 - ((i * 7 + j * 13) & 3) * 0x030303, { roughness: 0.85 })), i, 0.17, j, s); tile.castShadow = false; }
    const blades = new THREE.InstancedMesh(new THREE.ConeGeometry(0.03, 0.4, 3), phys(0x5f9a34, { roughness: 1 }), 14000);
    { const R = mulberry32(3), m = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler(); let n = 0; for (let i = 0; i < 14000; i++) { const x = (R() - 0.5) * 60, z = (R() - 0.5) * 60; if (Math.abs(x) < 11.2 && z > -9.2 && z < 7.2) continue; e.set((R() - 0.5) * 0.4, 0, (R() - 0.5) * 0.4); q.setFromEuler(e); m.compose(new THREE.Vector3(x, 0.18, z), q, new THREE.Vector3(1, 0.6 + R() * 0.8, 1)); blades.setMatrixAt(n++, m); } blades.count = n; blades.receiveShadow = true; s.add(blades); }
    // castle
    const plaster = phys(0xc8805c, { roughness: 0.85 });
    put(new THREE.Mesh(new THREE.BoxGeometry(24, 8, 1.4), plaster), 0, 4, -10, s);
    for (let i = -11.5; i <= 11.5; i += 1.6) put(new THREE.Mesh(new THREE.BoxGeometry(0.9, 0.9, 1.4), plaster), i, 8.45, -10, s);
    for (const x of [-10.5, 10.5]) { put(new THREE.Mesh(new THREE.CylinderGeometry(1.8, 2, 13, 32), phys(0xd08a64, { roughness: 0.85 })), x, 6.5, -10, s); put(new THREE.Mesh(new THREE.ConeGeometry(2.25, 4, 32), phys(0x34508f, { roughness: 0.45, clearcoat: 0.3 })), x, 15, -10, s); }
    const arch = put(new THREE.Mesh(new THREE.CylinderGeometry(2.1, 2.1, 1.6, 40, 1, false, 0, Math.PI), phys(0x4a5f9a, { roughness: 0.5 })), 0, 4.2, -9.3, s); arch.rotation.set(0, Math.PI / 2, Math.PI / 2);
    put(new THREE.Mesh(new THREE.BoxGeometry(4.2, 4.3, 0.3), phys(0x6a4428, { roughness: 0.7 })), 0, 2.15, -9.2, s);
    const sign = signBoard([['KERAJAAN', 70, 0.33], ['SENTOSA', 150, 0.66]], 4.6, 1.7); sign.position.set(0, 7, -9.15); s.add(sign);
    // throne with a red carpet
    put(new THREE.Mesh(new THREE.BoxGeometry(2.6, 0.04, 10), phys(0xb02a30, { roughness: 0.8, sheen: 1, sheenColor: C(0xff7070) })), 0, 0.2, -4, s);
    const throne = new THREE.Group(); throne.position.set(0, 0.2, -8.2); s.add(throne);
    put(new THREE.Mesh(new THREE.BoxGeometry(2, 0.8, 1.4), phys(0xb02a30, { sheen: 1, sheenColor: C(0xff8080) })), 0, 0.6, 0, throne);
    put(new THREE.Mesh(new THREE.BoxGeometry(2, 3, 0.4), phys(0xb02a30, { sheen: 1, sheenColor: C(0xff8080) })), 0, 2, -0.6, throne);
    put(new THREE.Mesh(new THREE.BoxGeometry(2.3, 0.3, 0.5), GOLD), 0, 3.6, -0.6, throne);
    // trees
    const leafC = [0x4f8a32, 0x6a9a36, 0xa88a3a];
    for (const [x, z, sc] of [[-16, -13, 1.3], [-6, -14, 1], [6, -14, 1.1], [16, -13, 1.3], [-19, -4, 1.2], [19, -3, 1.2], [-18, 6, 1.1], [18, 7, 1.2]]) {
      put(new THREE.Mesh(new THREE.CylinderGeometry(0.25 * sc, 0.38 * sc, 3 * sc, 12), phys(0x5a3e28)), x, 1.5 * sc, z, s);
      for (let i = 0; i < 7; i++) put(new THREE.Mesh(smooth(new THREE.IcosahedronGeometry(1.45 * sc, 3)), phys(leafC[i % 3], { roughness: 0.9, sheen: 0.4, sheenColor: C(0xd8f0a0) })), x + Math.cos(i * 1.3) * 1.3 * sc, (3.6 + (i % 3) * 0.7) * sc, z + Math.sin(i * 1.9) * 1.1 * sc, s);
    }
    // confetti
    const n = 400, cp = new Float32Array(n * 3), cc = new Float32Array(n * 3), R = mulberry32(9);
    this.confSeed = Array.from({ length: n }, () => ({ x: (R() - 0.5) * 12, z: (R() - 0.5) * 8, y: R() * 10, sp: 0.6 + R() }));
    const pal = [[1, 0.3, 0.3], [1, 0.85, 0.2], [0.3, 0.7, 1], [0.4, 0.9, 0.4], [1, 0.5, 0.9]];
    for (let i = 0; i < n; i++) cc.set(pal[i % 5], i * 3);
    const cg = new THREE.BufferGeometry(); cg.setAttribute('position', new THREE.BufferAttribute(cp, 3)); cg.setAttribute('color', new THREE.BufferAttribute(cc, 3));
    this.confetti = new THREE.Points(cg, new THREE.PointsMaterial({ size: 0.09, vertexColors: true })); s.add(this.confetti);
  }
  update(t, o = {}) {
    const c = o.confetti ?? 0;
    this.confetti.visible = c > 0;
    if (c > 0) { const p = this.confetti.geometry.attributes.position; this.confSeed.forEach((q, i) => p.setXYZ(i, q.x + Math.sin(t * 2 + i) * 0.3, ((q.y - t * q.sp) % 10 + 10) % 10, q.z + 2)); p.needsUpdate = true; }
  }
}

// ------------------------------------------------------------------ post-processing (ambient occlusion, depth of field, bloom, warm grade)
export function makeComposer(renderer, scene, camera, w, h) {
  const pm = new THREE.PMREMGenerator(renderer);
  scene.environment = pm.fromScene(new RoomEnvironment(), 0.04).texture;
  scene.environmentIntensity = 0.55;
  const composer = new EffectComposer(renderer);
  composer.setSize(w, h);
  composer.addPass(new RenderPass(scene, camera));
  const gtao = new GTAOPass(scene, camera, w, h); gtao.updateGtaoMaterial({ radius: 0.6, distanceExponent: 1.5, thickness: 1, scale: 1.2 }); composer.addPass(gtao);
  const bokeh = new BokehPass(scene, camera, { focus: 9, aperture: 0.0014, maxblur: 0.007 }); composer.addPass(bokeh);
  composer.addPass(new UnrealBloomPass(new THREE.Vector2(w, h), 0.16, 0.6, 0.92));
  composer.addPass(new OutputPass());
  composer.addPass(new ShaderPass({ uniforms: { tDiffuse: { value: null } }, vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix*modelViewMatrix*vec4(position,1.0); }',
    fragmentShader: 'uniform sampler2D tDiffuse; varying vec2 vUv; void main(){ vec4 c = texture2D(tDiffuse, vUv); c.rgb *= vec3(1.03, 1.0, 0.96); float v = smoothstep(0.95, 0.35, length(vUv - 0.5) * 1.3); c.rgb *= mix(0.8, 1.0, v); gl_FragColor = c; }' }));
  return { composer, bokeh, gtao, setSize: (W2, H2) => { composer.setSize(W2, H2); gtao.setSize(W2, H2); } };
}
