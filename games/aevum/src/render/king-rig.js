// King Mode: the king's own skeleton and motion (owner 2026-12-14: a realistic walk of his own, not the villagers'
// stiff swing, with a moving cloak and some weight in the turns, and cheap to run).
// rigKing() merges makeKing()'s six rigid parts into one skinned mesh on 22 bones (knees, ankles, elbows, wrists
// and two three-bone cloak chains), weighted procedurally from the bind pose. KingMotion drives it every frame
// from where the unit is drawn, with motion-captured loops (owner: "use ready-made walk animations"): Walk, Jog,
// Sprint and Idle from Quaternius' Universal Animation Library (CC0, quaternius.com), cut down to the bones we use
// in assets/anim/king-anims.json and retargeted onto this skeleton when they load. On top of them: a damped turn
// toward where he goes, a lean into turns and with acceleration, a head that looks into the turn first, and damped
// springs for the cloak that the legs push out of the way. One skinned mesh: the GPU does the skinning.
import * as THREE from 'three';
import { fetchAsset } from '../cdn.js';

const TAU = Math.PI * 2;
const ss = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
const lerp = (a, b, t) => a + (b - a) * t;
const clamp = (x, a, b) => Math.min(b, Math.max(a, x));

// name, parent, bind position (thousandths of the standing height, as king-model.js draws him)
const BONES = [
  ['hips', null, 0, 540, 0], ['spine', 'hips', 0, 640, 0], ['chest', 'spine', 0, 740, 0], ['head', 'chest', 0, 848, 0],
  ['thighL', 'hips', 60, 528, 0], ['shinL', 'thighL', 65, 280, 3], ['footL', 'shinL', 65, 72, -4],
  ['thighR', 'hips', -60, 528, 0], ['shinR', 'thighR', -65, 280, 3], ['footR', 'shinR', -65, 72, -4],
  ['upperL', 'chest', 140, 772, 0], ['foreL', 'upperL', 155, 650, -5], ['handL', 'foreL', 176, 502, 31],
  ['upperR', 'chest', -140, 772, 0], ['foreR', 'upperR', -155, 650, -5], ['handR', 'foreR', -176, 502, 31],
  ['capeAL', 'chest', 0, 790, -80], ['capeBL', 'capeAL', 0, 600, -115], ['capeCL', 'capeBL', 0, 410, -135],
  ['capeAR', 'chest', 0, 790, -80], ['capeBR', 'capeAR', 0, 600, -115], ['capeCR', 'capeBR', 0, 410, -135],
];

// skin weights of a bind-pose vertex of one of the model's parts (X, Y, Z in thousandths)
function weights(part, X, Y, Z) {
  const w = {};
  const add = (n, v) => { if (v > 1e-4) w[n] = (w[n] || 0) + v; };
  if (part === 'legL' || part === 'legR') {
    const S = part[3], ft = 1 - ss(50, 95, Y), th = ss(250, 310, Y), hp = ss(470, 545, Y) * 0.5;
    add('thigh' + S, th * (1 - hp)); add('hips', hp); add('shin' + S, (1 - th) * (1 - ft)); add('foot' + S, (1 - th) * ft);
  } else if (part === 'armL' || part === 'armR') {
    const S = part[3], up = ss(625, 680, Y), hd = 1 - ss(478, 518, Y), ch = ss(765, 805, Y) * 0.4;
    add('upper' + S, up * (1 - ch)); add('chest', ch); add('fore' + S, (1 - up) * (1 - hd)); add('hand' + S, (1 - up) * hd);
  } else if (part === 'head') add('head', 1);
  else if (part === 'cape') {
    const top = ss(785, 808, Y), b = ss(650, 560, Y), c = ss(460, 370, Y), l = ss(-100, 100, X);
    const A = (1 - b) * (1 - top), B = b * (1 - c) * (1 - top), C = c * (1 - top);
    add('chest', top);
    add('capeAL', A * l); add('capeAR', A * (1 - l)); add('capeBL', B * l); add('capeBR', B * (1 - l)); add('capeCL', C * l); add('capeCR', C * (1 - l));
  } else {   // torso: hips / spine / chest, the neck into the head, the tunic skirt partly with the thighs
    const hp = 1 - ss(540, 620, Y), ch = ss(640, 745, Y), sp = (1 - hp) * (1 - ch);
    const nk = Math.abs(X) < 50 && Math.abs(Z) < 50 ? ss(815, 870, Y) : 0;
    const sk = Y < 540 ? Math.min(1, (540 - Y) / 175) * lerp(0.3, 0.6, ss(-80, -30, Z)) : 0, l = ss(-70, 70, X);   // (less at the back, under the cloak)
    add('hips', hp * (1 - sk)); add('thighL', hp * sk * l); add('thighR', hp * sk * (1 - l));
    add('spine', sp); add('chest', ch * (1 - nk)); add('head', ch * nk);
  }
  return w;
}

// Turn a makeKing() result into one skinned mesh; returns king.rig = { mesh, B }.
export function rigKing(king) {
  const { root, P } = king;
  root.updateMatrixWorld(true);
  const pos = [], col = [], uvs = [], si = [], sw = [], v = new THREE.Vector3();
  const index = Object.fromEntries(BONES.map((b, i) => [b[0], i]));
  let material = null;
  for (const part of ['legL', 'legR', 'armL', 'armR', 'torso', 'head']) {
    const mesh = P[part].children.find((o) => o.isMesh);
    material = mesh.material;
    const g = mesh.geometry, p = g.attributes.position, c = g.attributes.color, u = g.attributes.uv;
    const cape = mesh.userData.cape || [0, 0];
    for (let i = 0; i < p.count; i++) {
      v.fromBufferAttribute(p, i).applyMatrix4(mesh.matrixWorld);
      pos.push(v.x, v.y, v.z); col.push(c.getX(i), c.getY(i), c.getZ(i)); uvs.push(u.getX(i), u.getY(i));
      const w = Object.entries(weights(i >= cape[0] && i < cape[1] ? 'cape' : part, v.x * 1000, v.y * 1000, v.z * 1000))
        .sort((a, b) => b[1] - a[1]).slice(0, 4);
      let t = 0; for (const e of w) t += e[1];
      for (let k = 0; k < 4; k++) { si.push(w[k] ? index[w[k][0]] : 0); sw.push(w[k] ? w[k][1] / t : 0); }
    }
    g.dispose();
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(si, 4));
  geo.setAttribute('skinWeight', new THREE.Float32BufferAttribute(sw, 4));
  geo.computeVertexNormals();
  for (const n of ['legL', 'legR', 'armL', 'armR', 'torso', 'head']) if (P[n].parent) P[n].parent.remove(P[n]);   // (the arms hang on the root, not the torso)
  const mesh = new THREE.SkinnedMesh(geo, material);
  mesh.castShadow = mesh.receiveShadow = true; mesh.frustumCulled = false;
  const B = {}, list = [];
  for (const [n, par, x, y, z] of BONES) {
    const b = new THREE.Bone(); b.name = n; B[n] = b; list.push(b);
    b.userData.at = new THREE.Vector3(x, y, z).divideScalar(1000);
    if (par) { B[par].add(b); b.position.copy(b.userData.at).sub(B[par].userData.at); }
    else { mesh.add(b); b.position.copy(b.userData.at); }
    b.userData.rest = b.position.clone();
  }
  root.add(mesh);
  mesh.updateMatrixWorld(true);
  mesh.bind(new THREE.Skeleton(list));
  king.rig = { mesh, B };
  return king.rig;
}

// ---- motion: captured clips retargeted onto this skeleton, blended by speed, with turns, leans, the head and the
// cloak on top

let animP = null;
// the clips' JSON (fetched once, the first time King Mode starts)
export function loadKingAnims() {
  return animP || (animP = fetchAsset('anim/king-anims.json').then((r) => { if (!r.ok) throw new Error('king anims ' + r.status); return r.json(); })
    .catch((e) => { animP = null; throw e; }));
}

// our bone <- the library rig's bone (a world-space retarget: the bones in between, like its neck and collarbones,
// fold into these)
const MAP = [
  ['hips', 'DEF-hips'], ['spine', 'DEF-spine.001'], ['chest', 'DEF-spine.003'], ['head', 'DEF-head'],
  ['upperL', 'DEF-upper_arm.L'], ['foreL', 'DEF-forearm.L'], ['handL', 'DEF-hand.L'],
  ['upperR', 'DEF-upper_arm.R'], ['foreR', 'DEF-forearm.R'], ['handR', 'DEF-hand.R'],
  ['thighL', 'DEF-thigh.L'], ['shinL', 'DEF-shin.L'], ['footL', 'DEF-foot.L'],
  ['thighR', 'DEF-thigh.R'], ['shinR', 'DEF-shin.R'], ['footR', 'DEF-foot.R'],
];
const NB = MAP.length, BI = Object.fromEntries(MAP.map(([n], i) => [n, i]));
const UP = { spine: 'hips', chest: 'spine', head: 'chest', upperL: 'chest', upperR: 'chest', thighL: 'hips', thighR: 'hips',
  foreL: 'upperL', handL: 'foreL', foreR: 'upperR', handR: 'foreR', shinL: 'thighL', footL: 'shinL', shinR: 'thighR', footR: 'shinR' };
const PARENT = MAP.map(([n]) => (UP[n] ? BI[UP[n]] : -1));
const CHILD = { hips: 'spine', spine: 'chest', chest: 'head', upperL: 'foreL', foreL: 'handL', upperR: 'foreR', foreR: 'handR', thighL: 'shinL', shinL: 'footL', thighR: 'shinR', shinR: 'footR' };
const LOCO = [['walk', 'Walk_Loop'], ['jog', 'Jog_Fwd_Loop'], ['sprint', 'Sprint_Loop']];
const FPS = 30;

const _X = new THREE.Vector3(1, 0, 0), _Y = new THREE.Vector3(0, 1, 0), _Z = new THREE.Vector3(0, 0, 1);
const _v1 = new THREE.Vector3(), _v2 = new THREE.Vector3(), _q1 = new THREE.Quaternion(), _q2 = new THREE.Quaternion();

// Bake each clip into per-frame local rotations of our bones plus a hips offset, grounded on our own leg lengths,
// measured for the ground speed its planted feet give, and lined up so that phase 0 = the left foot furthest forward.
function bakeClips(data, B) {
  const N = data.nodes, idx = Object.fromEntries(N.map((n, i) => [n.n, i]));
  const rest = N.map((n) => ({ t: new THREE.Vector3(...n.t), r: new THREE.Quaternion(...n.r), s: new THREE.Vector3(...n.s) }));
  const world = (loc) => {
    const W = new Array(N.length);
    const get = (i) => W[i] || (W[i] = new THREE.Matrix4().compose(loc[i].t, loc[i].r, loc[i].s).premultiply(N[i].p >= 0 ? get(N[i].p) : new THREE.Matrix4()));
    for (let i = 0; i < N.length; i++) get(i);
    return W;
  };
  const rotOf = (W, i, q) => { W[i].decompose(_v1, q, _v2); return q; };
  const posOf = (W, i, v) => v.setFromMatrixPosition(W[i]);
  const W0 = world(rest);
  // the library rig faces whichever way: turn it to face +z like ours
  const fz = posOf(W0, idx['DEF-toe.L'], new THREE.Vector3()).z - posOf(W0, idx['DEF-foot.L'], new THREE.Vector3()).z;
  const Rf = new THREE.Quaternion().setFromAxisAngle(_Y, fz < 0 ? Math.PI : 0);
  const hip0 = posOf(W0, idx['DEF-hips'], new THREE.Vector3()).applyQuaternion(Rf);
  const ank0 = posOf(W0, idx['DEF-foot.L'], new THREE.Vector3()).applyQuaternion(Rf);
  const at = (n) => B[n].userData.at;
  const scale = (at('hips').y - at('footL').y) / (hip0.y - ank0.y);
  // per bone: the library's rest rotation (inverted), and the turn from our rest direction onto its rest direction
  const pre = [], off = [];
  for (const [n, s] of MAP) {
    const q = rotOf(W0, idx[s], new THREE.Quaternion()).premultiply(Rf);
    const sd = _Y.clone().applyQuaternion(q);
    const dd = CHILD[n] ? at(CHILD[n]).clone().sub(at(n)) :
      n === 'head' ? _Y.clone() : n.startsWith('hand') ? new THREE.Vector3(0, -1, 0.15) : new THREE.Vector3(0, -0.55, 1);
    pre.push(q.invert()); off.push(new THREE.Quaternion().setFromUnitVectors(dd.normalize(), sd));
  }
  // our legs: the bone offsets for forward kinematics
  const legs = ['L', 'R'].map((S) => ({
    h: at('thigh' + S).clone().sub(at('hips')), k: at('shin' + S).clone().sub(at('thigh' + S)), a: at('foot' + S).clone().sub(at('shin' + S)),
    t: BI['thigh' + S], s: BI['shin' + S], lib: idx['DEF-foot.' + S], y0: at('foot' + S).y,
  }));
  const sample = (tr, t, loc) => {
    const T = tr.t, n = T.length;
    let k = 0; while (k < n - 2 && T[k + 1] <= t) k++;
    const k1 = Math.min(k + 1, n - 1), a = T[k1] > T[k] ? clamp((t - T[k]) / (T[k1] - T[k]), 0, 1) : 0, v = tr.v;
    if (tr.p === 'r') loc[tr.i].r.copy(_q1.fromArray(v, k * 4)).slerp(_q2.fromArray(v, k1 * 4), a);
    else loc[tr.i].t.set(lerp(v[k * 3], v[k1 * 3], a), lerp(v[k * 3 + 1], v[k1 * 3 + 1], a), lerp(v[k * 3 + 2], v[k1 * 3 + 2], a));
  };
  const out = {};
  for (const [key, name] of [...LOCO, ['idle', 'Idle_Loop']]) {
    const c = data.clips[name]; if (!c) continue;
    const F = Math.max(2, Math.round(c.d * FPS)), q = new Float32Array(F * NB * 4), hp = new Float32Array(F * 3);
    const wq = MAP.map(() => new THREE.Quaternion()), ank = [[], []], lib = [[], []];
    for (let f = 0; f < F; f++) {
      const t = f / F * c.d, loc = rest.map((r) => ({ t: r.t.clone(), r: r.r.clone(), s: r.s }));
      for (const tr of c.tr) sample(tr, t, loc);
      const W = world(loc);
      MAP.forEach(([, s], b) => {
        rotOf(W, idx[s], wq[b]).premultiply(Rf).multiply(pre[b]).multiply(off[b]);   // our bone, in the body frame
        const p = PARENT[b];
        (p < 0 ? _q1.copy(wq[b]) : _q1.copy(wq[p]).invert().multiply(wq[b])).toArray(q, (f * NB + b) * 4);
      });
      const h = posOf(W, idx['DEF-hips'], new THREE.Vector3()).applyQuaternion(Rf).sub(hip0).multiplyScalar(scale);
      hp[f * 3] = h.x; hp[f * 3 + 1] = h.y; hp[f * 3 + 2] = h.z;
      // our ankles by forward kinematics, and the library's ankle heights (scaled, from our standing ankle height)
      legs.forEach((L, i) => {
        ank[i].push(h.clone().add(at('hips')).add(_v1.copy(L.h).applyQuaternion(wq[0])).add(_v1.copy(L.k).applyQuaternion(wq[L.t])).add(_v1.copy(L.a).applyQuaternion(wq[L.s])));
        lib[i].push((posOf(W, L.lib, _v2).applyQuaternion(Rf).y - ank0.y) * scale + L.y0);
      });
    }
    // grounded on our legs: the hips move so the foot that carries the weight is as high as the library's
    for (let f = 0; f < F; f++) {
      const wl = 1 / (1 + Math.exp((lib[0][f] - lib[1][f]) * 120));
      const dy = wl * (lib[0][f] - ank[0][f].y) + (1 - wl) * (lib[1][f] - ank[1][f].y);
      hp[f * 3 + 1] += dy; ank[0][f].y += dy; ank[1][f].y += dy;
    }
    // in place: the hips' forward drift over the loop comes out (with the feet)
    const drift = (hp[(F - 1) * 3 + 2] - hp[2]) * F / (F - 1);
    for (let f = 0; f < F; f++) { const d = drift * f / F; hp[f * 3 + 2] -= d; ank[0][f].z -= d; ank[1][f].z -= d; }
    // ground speed: how fast a foot slides back under him while it is down (its low third, heel to toe-off)
    const slide = [];
    for (let i = 0; i < 2; i++) {
      const ymin = Math.min(...lib[i]), lo = ymin + 0.3 * (Math.max(...lib[i]) - ymin);
      for (let f = 0; f < F; f++) {
        const g = (f + 1) % F;
        if (g && lib[i][f] < lo && lib[i][g] < lo) slide.push((ank[i][f].z - ank[i][g].z) * F / c.d);
      }
    }
    slide.sort((x, y) => x - y);
    const speed = key === 'idle' ? 0 : Math.max(0.2, slide.length ? slide[slide.length >> 1] : 0.5);
    let f0 = 0;
    for (let f = 1; f < F; f++) if (ank[0][f].z - hp[f * 3 + 2] > ank[0][f0].z - hp[f0 * 3 + 2]) f0 = f;
    out[key] = { F, q, hp, speed, stride: speed * c.d, d: c.d, f0 };
  }
  return out;
}

// pose of a baked clip at a loop phase (0..1), into P = { q: [NB quats], h: hips offset }
function poseAt(c, ph, P) {
  const x = ((ph + c.f0 / c.F) % 1 + 1) % 1 * c.F, f0 = Math.floor(x) % c.F, f1 = (f0 + 1) % c.F, a = x - Math.floor(x);
  for (let b = 0; b < NB; b++) P.q[b].copy(_q1.fromArray(c.q, (f0 * NB + b) * 4)).slerp(_q2.fromArray(c.q, (f1 * NB + b) * 4), a);
  P.h.set(lerp(c.hp[f0 * 3], c.hp[f1 * 3], a), lerp(c.hp[f0 * 3 + 1], c.hp[f1 * 3 + 1], a), lerp(c.hp[f0 * 3 + 2], c.hp[f1 * 3 + 2], a));
  return P;
}
function mixPose(A, Bp, w) {   // A <- A blended toward B by w
  for (let b = 0; b < NB; b++) A.q[b].slerp(Bp.q[b], w);
  A.h.lerp(Bp.h, w);
  return A;
}
const newPose = () => ({ q: MAP.map(() => new THREE.Quaternion()), h: new THREE.Vector3() });

const _T = new THREE.Vector3(), _H = new THREE.Vector3(), _K = new THREE.Vector3(), _A = new THREE.Vector3(), _up = new THREE.Vector3();
const _qa = new THREE.Quaternion(), _qt = new THREE.Quaternion(), _qs = new THREE.Quaternion(), _qf = new THREE.Quaternion();
const _Kn = new THREE.Vector3(), _m1 = new THREE.Matrix4(), _m2 = new THREE.Matrix4();
const CAPE = ['capeAL', 'capeBL', 'capeCL', 'capeAR', 'capeBR', 'capeCR'];
const CK = [110, 70, 45], CD = [13, 9, 6], CSHARE = [0.3, 0.35, 0.35];

export class KingMotion {
  constructor(rig, yaw = 0) {
    this.B = rig.B; this.yaw = yaw; this.yawV = 0; this.px = null; this.pz = 0;
    this.vx = 0; this.vz = 0; this.spd = 0; this.acc = 0; this.ph = 0; this.m = 0; this.t = 0;
    this.lean = 0; this.bank = 0; this.look = 0; this.clips = null;
    this.cape = CAPE.map(() => ({ x: 0, vx: 0, z: 0, vz: 0 }));
    this.pa = newPose(); this.pb = newPose(); this.pi = newPose(); this.gO = 0;
    const at = (n) => this.B[n].userData.at;
    this.legs = ['L', 'R'].map((S) => ({ S, h: at('thigh' + S).clone().sub(at('hips')), k: at('shin' + S).clone().sub(at('thigh' + S)),
      a: at('foot' + S).clone().sub(at('shin' + S)), A: new THREE.Vector3(), g: 0 }));
    loadKingAnims().then((data) => { this.clips = bakeClips(data, this.B); }).catch((e) => console.warn('[king] animations', e));
  }

  // dt: frame time; x, z: where the unit is drawn; ground(wx, wz): the ground's height there relative to his feet
  update(dt, x, z, ground) {
    const rdt = Math.max(dt || 0, 1e-4);   // (the real frame time for the velocity, a capped one for the springs)
    dt = Math.min(rdt, 0.05); this.t += dt;
    const B = this.B;
    if (this.px == null || Math.hypot(x - this.px, z - this.pz) > 2) { this.px = x; this.pz = z; this.vx = this.vz = 0; }
    // velocity of the drawn unit, smoothed (the sim steps at its tick rate)
    const kv = 1 - Math.exp(-14 * dt);
    this.vx += ((x - this.px) / rdt - this.vx) * kv; this.vz += ((z - this.pz) / rdt - this.vz) * kv;
    this.px = x; this.pz = z;
    const spd = Math.hypot(this.vx, this.vz);
    this.acc += ((spd - this.spd) / rdt - this.acc) * (1 - Math.exp(-8 * dt)); this.spd = spd;

    // facing: a damped turn toward where he goes (a reversal swings round, it does not snap); quick, because the
    // captured steps only go forward and he would slide sideways until he faces the way he moves
    let dy = 0;
    if (spd > 0.15) {
      dy = Math.atan2(this.vx, this.vz) - this.yaw; dy -= TAU * Math.round(dy / TAU);
      if (Math.abs(dy) > 2.6 && Math.abs(this.yawV) > 0.5 && Math.sign(dy) !== Math.sign(this.yawV)) dy += Math.sign(this.yawV) * TAU;
    }
    const w0 = spd > 1.5 ? 12 : 15;
    this.yawV = clamp(this.yawV + (w0 * w0 * dy - 2 * w0 * this.yawV) * dt, -16, 16);
    this.yaw += this.yawV * dt; this.yaw -= TAU * Math.round(this.yaw / TAU);
    const sy = Math.sin(this.yaw), cy = Math.cos(this.yaw);
    const fwd = this.vx * sy + this.vz * cy, side = this.vx * cy - this.vz * sy;   // in his own frame (+x = his left)

    const C = this.clips;
    if (!C) return;   // (still loading: he stands in his bind pose)

    // the captured gait: the two loops around this speed, played so their stride covers the ground he moves over
    // (the walk up to 1.3x its own pace before the jog blends in); standing, the idle loop
    const L = LOCO.map(([k]) => C[k]).filter(Boolean), top = (i) => L[i].speed * (i ? 1 : 1.3);
    let a = L[0], b = L[0], w = 0;
    for (let i = 0; i < L.length - 1; i++) if (spd > top(i)) { a = L[i]; b = L[i + 1]; w = clamp((spd - top(i)) / (L[i + 1].speed - top(i)), 0, 1); }
    const stride = spd < L[0].speed ? L[0].stride * lerp(0.7, 1, spd / L[0].speed) : lerp(a.stride, b.stride, w);
    this.ph = (this.ph + dt * spd / stride) % 1;
    this.m += (clamp(spd / (0.45 * L[0].speed), 0, 1) - this.m) * (1 - Math.exp(-8 * dt));
    let Q = mixPose(poseAt(a, this.ph, this.pa), poseAt(b, this.ph, this.pb), w);
    if (C.idle) Q = mixPose(poseAt(C.idle, this.t / C.idle.d, this.pi), Q, this.m);
    MAP.forEach(([n], i) => B[n].quaternion.copy(Q.q[i]));
    B.hips.position.copy(B.hips.userData.rest).add(Q.h);

    // on top: lean into turns, forward when speeding up and back when braking or backing up; the head looks into
    // the turn first
    this.bank += (clamp(-this.yawV * spd * 0.03, -0.18, 0.18) - this.bank) * (1 - Math.exp(-6 * dt));
    this.lean += (clamp(this.acc * 0.03 - Math.max(0, -fwd) * 0.05, -0.1, 0.12) - this.lean) * (1 - Math.exp(-5 * dt));
    B.hips.quaternion.premultiply(_qa.setFromAxisAngle(_Z, this.bank * 0.4));
    B.spine.quaternion.premultiply(_qa.setFromAxisAngle(_Z, this.bank * 0.6)).premultiply(_qa.setFromAxisAngle(_X, this.lean));
    this.look += (clamp(dy * 0.55, -0.75, 0.75) - this.look) * (1 - Math.exp(-10 * dt));
    B.head.quaternion.premultiply(_qa.setFromAxisAngle(_Y, this.look));

    // uneven ground: the hips drop to the lower foot's ground and each leg reaches its own (two-bone IK, the knee
    // bending the way it already bends, the foot keeping its angle)
    if (ground) {
      const hp = B.hips.position, Qh = B.hips.quaternion;
      for (const G of this.legs) {
        _qt.copy(Qh).multiply(B['thigh' + G.S].quaternion); _qs.copy(_qt).multiply(B['shin' + G.S].quaternion);
        G.A.copy(G.h).applyQuaternion(Qh).add(hp).add(_v1.copy(G.k).applyQuaternion(_qt)).add(_v1.copy(G.a).applyQuaternion(_qs));
        G.g = clamp(ground(x + G.A.x * cy + G.A.z * sy, z - G.A.x * sy + G.A.z * cy) || 0, -0.25, 0.25);
      }
      this.gO += (Math.min(this.legs[0].g, this.legs[1].g) - this.gO) * (1 - Math.exp(-15 * dt));
      hp.y += this.gO;
      for (const G of this.legs) {
        if (Math.abs(G.g - this.gO) < 0.002) continue;
        const th = B['thigh' + G.S], sh = B['shin' + G.S], ft = B['foot' + G.S];
        _qt.copy(Qh).multiply(th.quaternion); _qs.copy(_qt).multiply(sh.quaternion);
        _H.copy(G.h).applyQuaternion(Qh).add(hp);
        _K.copy(G.k).applyQuaternion(_qt).add(_H);
        _A.copy(G.a).applyQuaternion(_qs).add(_K);
        _T.copy(G.A); _T.y += G.g;   // (G.A: the ankle before the hips moved)
        const la = G.k.length(), lb = G.a.length();
        _v1.subVectors(_T, _H); const d = clamp(_v1.length(), Math.abs(la - lb) + 1e-3, (la + lb) * 0.999); _v1.normalize();
        _v2.subVectors(_K, _H); _up.copy(_v2).addScaledVector(_v1, -_v2.dot(_v1));
        if (_up.lengthSq() < 1e-8) _up.set(0, 0, 1).applyQuaternion(Qh); _up.normalize();
        const ca = clamp((la * la + d * d - lb * lb) / (2 * la * d), -1, 1);
        _Kn.copy(_H).addScaledVector(_v1, la * ca).addScaledVector(_up, la * Math.sqrt(1 - ca * ca));
        _T.copy(_H).addScaledVector(_v1, d);
        _q1.setFromUnitVectors(_v2.normalize(), _v1.subVectors(_Kn, _H).normalize());   // the thigh's turn
        _qf.copy(_qs).multiply(ft.quaternion);   // (the foot's angle, to keep)
        _v2.subVectors(_A, _K).applyQuaternion(_q1).normalize();
        _q2.setFromUnitVectors(_v2, _v1.subVectors(_T, _Kn).normalize());   // the shin's turn
        _qt.premultiply(_q1); _qs.premultiply(_q1).premultiply(_q2);
        th.quaternion.copy(Qh).invert().multiply(_qt);
        sh.quaternion.copy(_qt).invert().multiply(_qs);
        ft.quaternion.copy(_qs).invert().multiply(_qf);
      }
    }

    // cloak: springs toward a drag / swing target; it hangs off the shoulders the way the hips hang (so the tunic
    // under it stays covered whatever the spine does), trails in a run, swings out of turns, and the legs push it
    // back where they (and the tunic skirt over them) would cut through it
    _qa.copy(B.hips.quaternion).multiply(B.spine.quaternion).multiply(B.chest.quaternion);
    _up.copy(_Y).applyQuaternion(_qa); _T.copy(_Y).applyQuaternion(B.hips.quaternion);
    const plumb = Math.atan2(_T.z, _T.y) - Math.atan2(_up.z, _up.y), plumbZ = Math.atan2(_up.x, _up.y) - Math.atan2(_T.x, _T.y);
    const drag = Math.max(0, fwd) * 0.04 + Math.max(0, spd - 1) * 0.12 + Math.max(0, this.acc) * 0.04 - Math.max(0, -fwd) * 0.05;
    const swingZ = clamp(-this.yawV * (0.025 + 0.025 * spd) - side * 0.12, -0.35, 0.35);
    const need = [0, 0, 0, 0];   // the angles cloak bones B (knee height and up) and C (below) must turn back by: [BL, BR, CL, CR]
    B.hips.updateMatrix();
    for (const [S, left] of [['L', true], ['R', false]]) {
      const th = B['thigh' + S], sh = B['shin' + S];
      th.updateMatrix(); sh.updateMatrix();
      _H.copy(th.position).applyMatrix4(B.hips.matrix);
      _m1.multiplyMatrices(B.hips.matrix, th.matrix); _K.copy(sh.position).applyMatrix4(_m1);
      _m2.multiplyMatrices(_m1, sh.matrix); _A.copy(B['foot' + S].position).applyMatrix4(_m2);
      for (const [P0, P1, t, r] of [[_H, _K, 0.55, 0.08], [_H, _K, 0.85, 0.07], [_K, _A, 0, 0.05], [_K, _A, 0.35, 0.045], [_K, _A, 0.7, 0.045]]) {
        _T.copy(P0).lerp(P1, t);
        if (_T.y > 0.58 || _T.y < 0.17) continue;
        const zc = _T.y > 0.486 ? lerp(-0.123, -0.098, (_T.y - 0.486) / 0.236) : lerp(-0.147, -0.123, (_T.y - 0.225) / 0.261);
        const back = zc - (_T.z - r);
        if (back > 0) {   // (one cloth: the other half goes most of the way too, so it does not split up the back)
          const lo = _T.y < 0.4, ang = back / (lo ? 0.45 - _T.y : 0.62 - _T.y), i = (lo ? 2 : 0) + (left ? 0 : 1), o = i ^ 1;
          need[i] = Math.max(need[i], ang); need[o] = Math.max(need[o], ang * 0.8);
        }
      }
    }
    const gait = this.m * Math.sin(TAU * (this.ph - 0.15));
    for (let i = 0; i < 6; i++) {
      const j = i % 3, sg = i < 3 ? 1 : -1, c = this.cape[i];
      const flutter = Math.sin(this.t * 8.5 + j * 1.3 + sg) * 0.03 * Math.max(0, spd - 1) * (j / 2);
      const tx = drag * CSHARE[j] + flutter + (j === 0 ? plumb : 0) + 0.02 * Math.abs(gait) * (j / 2);
      const tz = swingZ * CSHARE[j] * (j ? 1.2 : 0.6) + 0.03 * gait * (j + 1) / 3 + (j === 0 ? plumbZ : 0);
      c.vx += (CK[j] * (tx - c.x) - CD[j] * c.vx) * dt; c.x += c.vx * dt;
      c.vz += (CK[j] * (tz - c.z) - CD[j] * c.vz) * dt; c.z += c.vz * dt;
      if (j === 0 && c.x < plumb - 0.08) { c.x = plumb - 0.08; c.vx = Math.max(0, c.vx); }   // not into his back
      if (j > 0) {   // pushed by the legs: the bone's own share of the angle its parents do not already give
        let n = need[(j === 1 ? 0 : 2) + (i < 3 ? 0 : 1)] - (this.cape[i - j].x - plumb);
        if (j === 2) n -= this.cape[i - 1].x;
        if (c.x < n) { c.x = n; c.vx = Math.max(0, c.vx); }
      }
      B[CAPE[i]].rotation.set(c.x, 0, c.z);
    }
  }
}
