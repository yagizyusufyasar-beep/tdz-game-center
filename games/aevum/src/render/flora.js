// Aevum - trees and small plants (view only): their low-poly shapes, colours, the wind, and where they grow
import * as THREE from 'three';

// ---------------------------------------------------------------- colours
// Leaf colours come in groups of four related ones: a whole grove takes one group, its trees vary inside it.
const TINTS = {
  temperate: { leaf: [[0x7ba63f, 0x8fb348, 0x6b983c, 0xa3bd50], [0x5a9446, 0x6aa04c, 0x4f8942, 0x7dab50], [0xa3b148, 0xb5b84e, 0x8fa744, 0xc6b750]],
    pine: [[0x4e8656, 0x5a925c, 0x467b50, 0x6b9c60], [0x4a7f68, 0x568a70, 0x427560, 0x669678]] },
  spring: { leaf: [[0x86c44c, 0x9ad35a, 0x78b946, 0xb2dc68], [0xf6b0cf, 0xfaccdf, 0xf09dc2, 0xfde2ec], [0x7cc04a, 0x98d058, 0xfbe0ec, 0x70b444], [0x8fcb52, 0xa8d962, 0x80bf4a, 0xf7c3da]],
    pine: [[0x4a9058, 0x579d62, 0x438650, 0x68a866], [0x4d9a5a, 0x5aa566, 0x448e54, 0x74b26a]] },
  autumn: { leaf: [[0xcf6238, 0xbb5034, 0xd97c40, 0xa94a36], [0xe9b648, 0xdca23c, 0xefc65e, 0xd09238], [0xd98a3c, 0xe29e4a, 0xc67838, 0xb3a34c], [0xe3aa44, 0xd58440, 0xeabd56, 0xbd5a38]],
    pine: [[0x4f8450, 0x5a9058, 0x477a4c, 0x6a985a], [0x4a7d62, 0x55896c, 0x42735a, 0x649474]] },
  winter: { leaf: [[0x6f8f86, 0x7d9b90, 0x64837c, 0x8ca79a], [0x8f7f6c, 0x9d8d78, 0x827362, 0xab9b84]],
    pine: [[0x3c7a62, 0x47866c, 0x346e58, 0x549175], [0x3f7f5c, 0x4a8b66, 0x377352, 0x589770]] },
  arid: { leaf: [[0x97aa50, 0xa8b65a, 0x889c4a, 0xbabb66], [0xa7a852, 0xb8b45c, 0x969b4c, 0xc6bd68]], pine: [[0x6f8f52, 0x7b9a5a, 0x65844c, 0x8aa662]] },
  mediterranean: { leaf: [[0x93a765, 0xa4b476, 0x84995a, 0xb5bf88], [0x7a9c4e, 0x8bab58, 0x6d9048, 0x9db664]], pine: [[0x47794a, 0x528552, 0x3f6f44, 0x619058], [0x5d8a4a, 0x6a9652, 0x537f44, 0x7ba25c]] },
  nordic: { leaf: [[0x72a050, 0x84ae5a, 0x65944a, 0x98b964], [0x97ac4e, 0xa9ba5a, 0x89a04a, 0xbcc566]], pine: [[0x3b755c, 0x468267, 0x336a53, 0x549072], [0x3f7a54, 0x4a865e, 0x376f4c, 0x5a946a]] },
  nile: { leaf: [[0x76a243, 0x88b04c, 0x68963c, 0x9bbb58]], pine: [[0x528a40, 0x5e964a, 0x487f3a, 0x6fa254]] },
  steppe: { leaf: [[0x9aa852, 0xacb35c, 0x8b9b4c, 0xbeba66], [0xb5ad54, 0xc3b75e, 0xa3a14e, 0xd0c068]], pine: [[0x5f8752, 0x6b925a, 0x567d4c, 0x7a9f62]] },
  danger: { leaf: [[0x90363a, 0x7e2e34, 0xa04240, 0x6e2830], [0x964c3a, 0x864034, 0xa65a46, 0x783836], [0x7c303c, 0x6e2a36, 0x8c3a42, 0x602430]],
    pine: [[0x8c4244, 0x7a383e, 0x9e5048, 0x6c323a], [0x74444e, 0x663c46, 0x865058, 0x5a343e]] },
};
// Wild flowers: every drift is one kind, white the commonest. [colour, 0 = open flower, 1 = spike]
const FLOWERS = {
  temperate: [[0xffffff, 0], [0xfff3c4, 0], [0xffd84a, 0], [0xffffff, 0], [0xa58ae0, 1], [0xe8536a, 0]],
  spring: [[0xffffff, 0], [0xffe36a, 0], [0xffb3d0, 0], [0xffffff, 0], [0xb79af0, 1], [0xff86ae, 1]],
  autumn: [[0xfff0cc, 0], [0xf6b83c, 0], [0xc07ab8, 1], [0xf0d27a, 0]],
  arid: [[0xffd84a, 0], [0xfff0c8, 0], [0xff9a4a, 0]],
  mediterranean: [[0x9c84dc, 1], [0xffffff, 0], [0xe8523c, 0], [0x9c84dc, 1], [0xffdc58, 0]],
  nordic: [[0xffffff, 0], [0xc080c8, 1], [0xffe48c, 0], [0xb886cc, 1]],
  nile: [[0xffffff, 0], [0xffe066, 0]],
  steppe: [[0xffdc58, 0], [0xffffff, 0], [0xa88ad8, 1], [0xff9a4a, 0]],
  danger: [[0xb87c84, 0], [0x9a6c98, 1], [0xd8b4b4, 0]],
};

// berry bushes: a green the red fruit stands out on, close to the climate's own leaves
const BUSH = { spring: 0x5f9c40, autumn: 0x6c8238, winter: 0x47785c, arid: 0x758a40, mediterranean: 0x688646, nordic: 0x578a42, nile: 0x5e8c3a, steppe: 0x788940, danger: 0x5f8a4a };

// ---------------------------------------------------------------- shapes
function rng(seed) {
  let a = seed >>> 0;
  return () => { a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}
const lin = (hex, k = 1) => { const c = new THREE.Color(hex); return [c.r * k, c.g * k, c.b * k]; };
const mix3 = (a, b, k) => [a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k, a[2] + (b[2] - a[2]) * k];
const SHADE = [0.5, 0.62, 0.7], LIGHT = [1.24, 1.14, 0.8], SNOW = [0.9, 0.95, 1.02];

// Triangles with a colour per corner. own = 1: the corner keeps its colour, 0: the instance colour tints it (or one
// value per corner).
class Shape {
  constructor(wood = 0) { this.p = []; this.c = []; this.o = []; this.wood = wood; }   // (wood: every trunk in this colour)
  tri(a, b, c, ca, cb = ca, cc = ca, own = 0) {
    this.p.push(...a, ...b, ...c); this.c.push(...ca, ...cb, ...cc); if (own.length) this.o.push(...own); else this.o.push(own, own, own);
  }
  geometry() {
    const g = new THREE.BufferGeometry(), n = this.p.length;
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.p, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(this.c, 3));
    g.setAttribute('aOwn', new THREE.Float32BufferAttribute(this.o, 1));
    const up = new Float32Array(n); for (let i = 1; i < n; i += 3) up[i] = 1;
    g.setAttribute('normal', new THREE.BufferAttribute(up, 3));   // (plants take the light of the ground they stand on)
    g.computeBoundingSphere();
    return g;
  }
  trunk(h, r0, r1, col, bend = 0, n = 5) {
    const lo = lin(this.wood || col, 0.6), hi = lin(this.wood || col, 1.05);
    for (let i = 0; i < n; i++) {
      const a = i / n * 6.2832, b = (i + 1) / n * 6.2832, P = (t, r, y, x) => [Math.cos(t) * r + x, y, Math.sin(t) * r];
      const A = P(a, r0, 0, 0), B = P(b, r0, 0, 0), C = P(a, r1, h, bend), D = P(b, r1, h, bend);
      this.tri(A, C, B, lo, hi, lo, 1); this.tri(B, C, D, lo, hi, hi, 1);
    }
  }
}

// a crown of faceted leaf clumps [x, y, z, rx, ry]; faces buried in a neighbour are left out
function crown(s, lobes, seed, snowy, bare = 0) {
  const R = rng(seed), ico = new THREE.IcosahedronGeometry(1, 0).attributes.position, m = new THREE.Matrix4(), e = new THREE.Euler();
  let y0 = 9, y1 = 0; for (const l of lobes) { y0 = Math.min(y0, l[1] - l[4]); y1 = Math.max(y1, l[1] + l[4]); }
  lobes.forEach(([x, y, z, rx, ry], li) => {
    m.makeRotationFromEuler(e.set(R() * 6.28, R() * 6.28, R() * 6.28));
    const jit = new Map(), v = [], tone = 0.92 + R() * 0.16;
    for (let i = 0; i < ico.count; i++) {
      const key = ico.getX(i).toFixed(3) + ico.getY(i).toFixed(3) + ico.getZ(i).toFixed(3);
      if (!jit.has(key)) jit.set(key, 0.86 + R() * 0.28);
      const q = new THREE.Vector3().fromBufferAttribute(ico, i).applyMatrix4(m).multiplyScalar(jit.get(key));
      v.push([x + q.x * rx, y + q.y * ry, z + q.z * rx, q.y]);
    }
    for (let i = 0; i < v.length; i += 3) {
      const T = [v[i], v[i + 1], v[i + 2]];
      if (lobes.some((l, k) => k !== li && T.every((p) => ((p[0] - l[0]) / l[3]) ** 2 + ((p[1] - l[1]) / l[4]) ** 2 + ((p[2] - l[2]) / l[3]) ** 2 < 0.86))) continue;
      const col = (p) => mix3(SHADE, LIGHT, Math.min(1, Math.max(0, 0.18 + 0.42 * (p[1] - y0) / (y1 - y0) + 0.34 * p[3] + (R() - 0.5) * 0.08))).map((q) => q * tone);
      const [a, b, c] = T.map((p) => p.slice(0, 3));
      const w = snowy ? T.map((p) => (p[3] > 0.45 + bare ? 0.85 : p[3] > bare ? 0.25 : 0)) : 0, cs = T.map((p, i) => (snowy ? mix3(col(p), SNOW, w[i]) : col(p)));
      s.tri(a, b, c, cs[0], cs[1], cs[2], w);
    }
  });
}
const face = (s, a, b, c, col, own) => s.tri(a, b, c, col, col, col, own);

// a conifer: skirts of drooping boughs [y of the top, y of the rim, radius]
function boughs(s, tiers, seed, snowy, n = 8) {
  const R = rng(seed);
  tiers.forEach(([top, low, r], k) => {
    const turn = R() * 6.28, rim = [], warm = k / (tiers.length - 1 || 1);
    for (let i = 0; i < n; i++) {
      const a = turn + i / n * 6.2832, long = i % 2 ? 1 : 0.68, q = r * long * (0.9 + R() * 0.2);
      rim.push([Math.cos(a) * q, low + (long < 1 ? 0.13 : 0) * (top - low) + (R() - 0.5) * 0.05, Math.sin(a) * q]);
    }
    const inner = mix3([0.42, 0.52, 0.6], [0.72, 0.8, 0.74], warm), tip = mix3([0.95, 0.98, 0.76], [1.32, 1.26, 0.86], warm), notch = mix3(inner, tip, 0.45);
    for (let i = 0; i < n; i++) {
      const j = (i + 1) % n, ci = i % 2 ? tip : notch, cj = j % 2 ? tip : notch;
      // (snow lies thick on the outer end of every bough, thickest near the top)
      if (snowy) { const w = (q) => (q % 2 ? 0.5 + warm * 0.3 : warm * 0.22); s.tri([0, top, 0], rim[j], rim[i], inner, mix3(cj, SNOW, w(j)), mix3(ci, SNOW, w(i)), [0, w(j), w(i)]); }
      else s.tri([0, top, 0], rim[j], rim[i], inner, cj, ci, 0);
    }
  });
}

const BARK = 0x8a6240, CHAR = 0x54424a;   // (CHAR: the Danger Zone's dark wood)
const TREE_SHAPES = {
  oak: (w, s = new Shape()) => { s.trunk(1.0, 0.13, 0.08, BARK); crown(s, [[0, 1.34, 0, 0.45, 0.42], [0.35, 1.14, 0.1, 0.31, 0.26], [-0.12, 1.12, 0.36, 0.31, 0.26], [-0.28, 1.16, -0.24, 0.32, 0.27], [0.2, 1.48, -0.22, 0.31, 0.27], [-0.1, 1.68, 0.08, 0.31, 0.28]], 11, w); return s; },
  elm: (w, s = new Shape()) => { s.trunk(0.95, 0.11, 0.07, BARK); crown(s, [[0, 1.4, 0, 0.39, 0.56], [0.27, 1.14, -0.1, 0.29, 0.28], [-0.2, 1.14, 0.2, 0.3, 0.28], [0.16, 1.56, 0.17, 0.28, 0.29], [-0.16, 1.66, -0.12, 0.28, 0.29], [0.03, 2.0, 0.03, 0.24, 0.29]], 23, w); return s; },
  acacia: () => { const s = new Shape(); s.trunk(1.45, 0.1, 0.05, 0x8f7350, 0.1); crown(s, [[0.1, 1.62, 0, 0.5, 0.2], [0.5, 1.52, 0.16, 0.34, 0.15], [-0.32, 1.5, 0.2, 0.36, 0.16], [0, 1.5, -0.4, 0.36, 0.16], [0.14, 1.78, -0.04, 0.32, 0.14]], 31); return s; },
  spruce: (w, s = new Shape()) => { s.trunk(0.55, 0.1, 0.08, 0x74523a); boughs(s, [[1.15, 0.38, 0.62], [1.5, 0.8, 0.53], [1.86, 1.2, 0.43], [2.2, 1.58, 0.32], [2.52, 1.92, 0.2]], 5, w); return s; },
  fir: (w, s = new Shape()) => { s.trunk(0.7, 0.09, 0.07, 0x74523a); boughs(s, [[1.3, 0.55, 0.5], [1.75, 1.0, 0.43], [2.18, 1.46, 0.33], [2.74, 1.9, 0.22]], 17, w); return s; },
  cypress: () => { const s = new Shape(); s.trunk(0.4, 0.08, 0.07, 0x74523a); crown(s, [[0, 0.95, 0, 0.29, 0.62], [0.02, 1.62, 0.01, 0.23, 0.66], [0, 2.2, 0, 0.13, 0.52]], 41); return s; },
  umbrella: () => { const s = new Shape(); s.trunk(1.5, 0.1, 0.06, 0x90603e, 0.06); crown(s, [[0.06, 1.72, 0, 0.46, 0.25], [0.42, 1.62, 0.1, 0.32, 0.2], [-0.28, 1.62, 0.24, 0.33, 0.2], [-0.06, 1.62, -0.36, 0.33, 0.2], [0.04, 1.92, 0, 0.3, 0.18]], 43); return s; },
  // nearly bare: a forked trunk with the last leaves at its ends
  snag: (w, s = new Shape()) => {
    s.trunk(0.95, 0.14, 0.1, BARK, 0.05);
    const top = [0.05, 0.9, 0], ends = [[0.62, 1.78, 0.14], [-0.52, 1.92, 0.26], [0.1, 2.4, -0.26], [-0.36, 1.42, -0.56], [0.3, 1.5, 0.52]], lo = lin(s.wood || BARK, 0.75), hi = lin(s.wood || BARK, 1.2);
    for (const e of ends) {
      const d = new THREE.Vector3(...e).sub(new THREE.Vector3(...top)).normalize(), u = new THREE.Vector3(0, 0, 1).cross(d).normalize(), v = u.clone().cross(d);   // (u x v = -d: the faces look outwards)
      const P = (o, t, r) => [0, 1, 2].map((i) => o[i] + (u.getComponent(i) * Math.cos(t) + v.getComponent(i) * Math.sin(t)) * r);
      for (let i = 0; i < 4; i++) { const a = i * 1.5708, b = a + 1.5708, A = P(top, a, 0.085), B = P(top, b, 0.085), C = P(e, a, 0.008), D = P(e, b, 0.008); s.tri(A, C, B, lo, hi, lo, 1); s.tri(B, C, D, lo, hi, hi, 1); }
    }
    crown(s, [[0.46, 1.5, 0.04, 0.27, 0.1], [-0.4, 1.62, 0.12, 0.29, 0.11], [0.14, 1.96, -0.24, 0.23, 0.1], [-0.2, 1.24, -0.4, 0.22, 0.09], [0.22, 1.28, 0.42, 0.2, 0.09]], 61);
    return s;
  },
};
const BY_CLIMATE = { arid: [['acacia', 'oak'], ['cypress', 'cypress']], mediterranean: [['oak', 'elm'], ['cypress', 'umbrella']], steppe: [['oak', 'acacia'], ['spruce', 'fir']], nile: [['acacia', 'oak'], ['cypress', 'umbrella']], danger: [['oak', 'elm'], ['spruce', 'snag']] };

// [round tree, conifer] past the map's edge, where the light fades: few triangles
export function outerTrees(climate) {
  const w = climate === 'winter', wood = climate === 'danger' ? CHAR : 0, a = new Shape(wood), b = new Shape(wood);
  a.trunk(0.9, 0.12, 0.08, BARK, 0, 3); crown(a, [[0, 1.32, 0, 0.5, 0.48], [0.34, 1.12, 0.14, 0.33, 0.3]], 11, w);
  b.trunk(0.6, 0.1, 0.08, 0x74523a, 0, 3);
  if ((BY_CLIMATE[climate] || [0, ['spruce']])[1][0] === 'cypress') crown(b, [[0, 1.3, 0, 0.28, 0.98]], 41);
  else boughs(b, [[1.35, 0.4, 0.6], [1.95, 1.0, 0.46], [2.5, 1.65, 0.28]], 5, w, 6);
  return [a, b].map((s) => s.geometry());
}

// a berry bush, coloured for its climate (owner 2026-12-23: "taş gibi durmuş": smooth clumps looked like green rocks):
// a dark heart, single pointed leaves with a crease all over it, and bunches of round red fruit between them
const BUSHES = new Map();
export function berryBush(climate, variant) {
  const key = climate + variant; let g = BUSHES.get(key); if (g) return g;
  const s = new Shape(), R = rng(variant * 977 + 61), snow = climate === 'winter', leaf = lin(BUSH[climate] || 0x558a40), V = (x, y, z) => new THREE.Vector3(x, y, z);
  const mid = V(0, 0.14, 0), RX = 0.32, RY = 0.35, UP = V(0, 1, 0), at = (d, k = 1) => V(d.x * RX * k, d.y * RY * k, d.z * RX * k).add(mid);
  crown(s, [[0, 0.17, 0, 0.27, 0.3]], variant * 31 + 7, false);
  for (let i = 0; i < s.c.length; i++) s.c[i] *= 0.5;
  // leaves: a spiral from the foot to the top, lying over each other like tiles, tips up and outwards
  const N = 62, turn = R() * 6.28;
  for (let i = 0; i < N; i++) {
    const h = i / (N - 1), el = -0.12 + 1.6 * Math.pow(h, 1.25) + (R() - 0.5) * 0.16, az = turn + i * 2.39996 + (R() - 0.5) * 0.3, d = V(Math.cos(el) * Math.cos(az), Math.sin(el), Math.cos(el) * Math.sin(az)).normalize();
    const rise = UP.clone().addScaledVector(d, -d.y); if (rise.length() < 0.35) rise.set(Math.cos(az), 0, Math.sin(az)); rise.normalize();
    const t = d.clone().multiplyScalar(0.62 + R() * 0.3).addScaledVector(rise, 0.75 - h * 0.35).addScaledVector(V(-Math.sin(az), 0, Math.cos(az)), (R() - 0.5) * 0.7).normalize();
    const n = d.clone().addScaledVector(t, -d.dot(t)).normalize(), side = V(0, 0, 0).crossVectors(n, t), len = 0.2 + R() * 0.07, w = len * (0.27 + R() * 0.05);
    const B = at(d, 0.72), T = B.clone().addScaledVector(t, len).addScaledVector(n, -0.03), M = B.clone().addScaledVector(t, len * 0.42), L = M.clone().addScaledVector(side, w).addScaledVector(n, 0.035), Q = M.clone().addScaledVector(side, -w).addScaledVector(n, 0.035);
    const k = 0.78 + 0.4 * h + (R() - 0.5) * 0.24, warm = R() < 0.2 ? 1.18 : 1, lo = [0.5 * k, 0.6 * k, 0.62 * k], md = [0.98 * k * warm, 1.02 * k, 0.8 * k], hi = [1.28 * k * warm, 1.22 * k, 0.78 * k];
    const f = snow && h > 0.5 && i % 3 ? 0.6 : 0, c = (q, m) => mix3(q, SNOW, f * m), dim = (q) => q.map((x) => x * 0.86);
    s.tri(B.toArray(), T.toArray(), L.toArray(), lo, c(hi, 1), c(md, 0.7), [0, f, f * 0.7]);
    s.tri(B.toArray(), Q.toArray(), T.toArray(), dim(lo), c(dim(md), 0.7), c(dim(hi), 1), [0, f * 0.7, f]);
  }
  for (let i = 0; i < s.o.length; i++) for (let k = 0; k < 3; k++) s.c[i * 3 + k] *= leaf[k] + (1 - leaf[k]) * s.o[i];
  // fruit: bunches of three, on the sides and the shoulders
  const lit = lin(0xe83444), pale = lin(0xff8a78), deep = lin(0xb0142e), bunches = 6, turn2 = R() * 6.28;
  for (let i = 0; i < bunches; i++) {
    const az = turn2 + i * 2.39996, el = 0.3 + 0.95 * (i / (bunches - 1)) + (R() - 0.5) * 0.15, d = V(Math.cos(el) * Math.cos(az), Math.sin(el), Math.cos(el) * Math.sin(az)), c = at(d, 1.2), e1 = V(-Math.sin(az), 0, Math.cos(az)), e2 = V(0, 0, 0).crossVectors(d, e1), spin = R() * 6.28;
    for (let j = 0; j < 3; j++) {
      const q = spin + j * 2.0944, r = 0.05 + R() * 0.012, o = c.clone().addScaledVector(e1, Math.cos(q) * 0.052).addScaledVector(e2, Math.sin(q) * 0.052), P = (m, k, y) => [o.x + Math.cos(m * 1.2566) * r * k, o.y + r * y, o.z + Math.sin(m * 1.2566) * r * k];
      for (let m = 0; m < 5; m++) {   // (round: a cap and a band; nobody sees the underside)
        const a = P(m, 0.72, 0.6), b = P(m + 1, 0.72, 0.6), c = P(m + 0.5, 0.95, -0.4), e = P(m + 1.5, 0.95, -0.4);
        s.tri([o.x, o.y + r * 0.92, o.z], b, a, pale, lit, lit, 1); s.tri(a, b, c, lit, lit, deep, 1); s.tri(b, e, c, lit, deep, deep, 1);
      }
    }
  }
  g = s.geometry(); g.deleteAttribute('aOwn'); g.computeVertexNormals();
  BUSHES.set(key, g);
  return g;
}

// [round tree shapes, conifer shapes], two of each
export function treeShapes(climate) {
  const names = BY_CLIMATE[climate] || [['oak', 'elm'], ['spruce', 'fir']], made = {};
  return names.map((l) => l.map((n) => made[n] || (made[n] = TREE_SHAPES[n](climate === 'winter', new Shape(climate === 'danger' ? CHAR : 0)).geometry())));
}
// [groups of round tree colours, groups of conifer colours]
export const outerTuft = () => grassShape(6, 0.2, 0.32, 9).geometry();
export function treeTints(climate, K) {
  const t = TINTS[climate] || { leaf: [K.leaf], pine: [K.pine] };
  return [t.leaf, t.pine].map((gs) => gs.map((g) => g.map((c) => new THREE.Color(c))));
}

const blade = (s, x, z, a, w, h, lean, lo, hi, own = 0) => {
  const c = Math.cos(a), k = Math.sin(a);
  s.tri([x - k * w, 0, z + c * w], [x + k * w, 0, z - c * w], [x + c * lean, h, z + k * lean], lo, lo, hi, own);
};
function grassShape(n, spread, h, seed) {
  const s = new Shape(), R = rng(seed);
  for (let i = 0; i < n; i++) {
    const a = R() * 6.28, d = Math.sqrt(R()) * spread, q = h * (0.6 + R() * 0.6);
    blade(s, Math.cos(a) * d, Math.sin(a) * d, R() * 6.28, 0.03 + R() * 0.014, q, 0.05 + R() * 0.1, [0.62, 0.68, 0.66], [1.16, 1.13, 0.88]);
  }
  return s;
}
function flowerShape(spike, leafCol, seed) {
  const s = new Shape(), R = rng(seed), lo = lin(leafCol, 0.6), hi = lin(leafCol, 1.05), gold = lin(0xffc93a), n = spike ? 4 : 5;
  for (let i = 0; i < n; i++) {
    const a = i * 6.28 / n + R(), d = 0.06 + R() * 0.22, x = Math.cos(a) * d, z = Math.sin(a) * d, h = (spike ? 0.26 : 0.15) + R() * 0.12;
    if (spike) {   // a slim candle of blossom, thickest low down, each leaning its own way
      const lx = (R() - 0.5) * 0.16, lz = (R() - 0.5) * 0.16, r = 0.032, ring = (q) => [x + lx * 0.4 + Math.cos(q) * r, h * 0.62, z + lz * 0.4 + Math.sin(q) * r];
      for (let k = 0; k < 3; k++) {
        const b = k * 2.094 + a, c = b + 2.094;
        s.tri(ring(b), [x + lx, h * 1.4, z + lz], ring(c), [0.92, 0.92, 0.96], [1.2, 1.16, 1.18], [1, 1, 1.04]);
        s.tri(ring(c), [x + lx * 0.2, h * 0.38, z + lz * 0.2], ring(b), [0.92, 0.92, 0.96], [0.66, 0.68, 0.76], [0.92, 0.92, 0.96]);
      }
      blade(s, x, z, a, 0.02, h * 0.6, 0.02, lo, hi, 1);
    } else {   // a round head of six corners with a gold eye, tilted a little
      blade(s, x, z, a, 0.014, h, 0.02, lo, hi, 1);
      const r = 0.05 + R() * 0.018, t = R() * 6.28, tx = (R() - 0.5) * 0.45, tz = (R() - 0.5) * 0.45;
      const P = (q, w, up) => { const X = Math.cos(t + q) * r * w, Z = Math.sin(t + q) * r * w; return [x + X, h + X * tx + Z * tz + up, z + Z]; };
      const rim = Array.from({ length: 6 }, (_, k) => P(k * 1.0472, k % 2 ? 0.95 : 1.05, 0)), tone = (k) => (k % 2 ? [0.84, 0.84, 0.88] : [1.06, 1.06, 1.06]);
      for (let k = 1; k < 5; k++) s.tri(rim[0], rim[k + 1], rim[k], tone(0), tone(k + 1), tone(k));
      s.tri(P(0.5, 0.46, 0.012), P(4.69, 0.46, 0.012), P(2.6, 0.46, 0.012), gold, gold, gold, 1);
    }
  }
  for (let i = 0; i < 3; i++) blade(s, (R() - 0.5) * 0.4, (R() - 0.5) * 0.4, R() * 6.28, 0.035, 0.12 + R() * 0.08, 0.1, lo, hi, 1);
  return s;
}
function fernShape() {
  const s = new Shape(), R = rng(3);
  for (let i = 0; i < 7; i++) {
    const a = i / 7 * 6.28 + R() * 0.4, c = Math.cos(a), k = Math.sin(a), l = 0.3 + R() * 0.12, w = 0.075, h = 0.2 + R() * 0.08;
    const m = [c * l * 0.55, h, k * l * 0.55], tip = [c * l, h * 0.62, k * l], A = [m[0] - k * w, h * 0.86, m[2] + c * w], B = [m[0] + k * w, h * 0.86, m[2] - c * w], o = [0, 0.02, 0];
    const d = [0.5, 0.6, 0.62], u = [1.1, 1.1, 0.82];
    s.tri(o, A, m, d, u, [0.85, 0.92, 0.8]); s.tri(o, m, B, d, [0.85, 0.92, 0.8], [0.9, 0.95, 0.8]); s.tri(A, tip, m, u, u, [0.85, 0.92, 0.8]); s.tri(m, tip, B, [0.85, 0.92, 0.8], u, [0.9, 0.95, 0.8]);
  }
  return s;
}
function reedShape(snowy) {
  const s = new Shape(), R = rng(8), br = lin(0x7a4a2a), bl = lin(0xa0683c);
  for (let i = 0; i < 9; i++) { const a = R() * 6.28, d = R() * 0.22; blade(s, Math.cos(a) * d, Math.sin(a) * d, R() * 6.28, 0.026, 0.4 + R() * 0.32, 0.06 + R() * 0.12, [0.6, 0.68, 0.62], [1.14, 1.1, 0.84]); }
  for (let i = 0; i < 3; i++) {   // cattails
    const a = i * 2.1 + 0.4, x = Math.cos(a) * 0.12, z = Math.sin(a) * 0.12, h = 0.6 + R() * 0.16;
    blade(s, x, z, a, 0.012, h, 0, [0.7, 0.75, 0.6], [1, 1, 0.8]);
    for (let k = 0; k < 3; k++) { const b = k * 2.094, c = b + 2.094, r = 0.028; s.tri([x + Math.cos(b) * r, h - 0.05, z + Math.sin(b) * r], [x, h + 0.16, z], [x + Math.cos(c) * r, h - 0.05, z + Math.sin(c) * r], br, snowy ? SNOW : bl, br, 1); }
  }
  return s;
}
function lilyShape() {
  const s = new Shape(), R = rng(21);
  [[0, 0, 0.19], [0.34, 0.13, 0.14], [0.08, -0.33, 0.15], [-0.3, 0.2, 0.12]].forEach(([x, z, r], k) => {
    const t = R() * 6.28, n = 6, tone = 0.9 + R() * 0.2;
    for (let i = 0; i < n; i++) {   // (a slice stays open, as on a real pad)
      const a = t + i / n * 5.5, b = t + (i + 1) / n * 5.5, q = [0.72 * tone, 0.8 * tone, 0.7 * tone], e = [1.05 * tone, 1.05 * tone, 0.8 * tone];
      s.tri([x, 0, z], [x + Math.cos(b) * r, 0.012, z + Math.sin(b) * r], [x + Math.cos(a) * r, 0.012, z + Math.sin(a) * r], q, e, e);
    }
    if (k) return;
    const w = lin(0xffffff), p = lin(0xf6a9c8);
    for (let i = 0; i < 5; i++) { const a = i * 1.2566, b = a + 0.62, c = a - 0.62, u = 0.05, o = 0.1; s.tri([x + 0.05, 0.02, z], [x + 0.05 + Math.cos(b) * u, 0.05, z + Math.sin(b) * u], [x + 0.05 + Math.cos(a) * o, 0.1, z + Math.sin(a) * o], p, w, w, 1); s.tri([x + 0.05, 0.02, z], [x + 0.05 + Math.cos(a) * o, 0.1, z + Math.sin(a) * o], [x + 0.05 + Math.cos(c) * u, 0.05, z + Math.sin(c) * u], p, w, w, 1); }
  });
  return s;
}
// a mossy fallen log with a few red-capped mushrooms at its side
function logShape(snowy, char) {
  const s = new Shape(), n = 6, bark = lin(char ? 0x5a464c : 0x6f5a44), dark = lin(char ? 0x3c2e36 : 0x4c3d32), moss = snowy ? SNOW : lin(char ? 0x8a3a44 : 0x7a7a48), cut = lin(0xc79a63);
  const ring = (x, r, k) => Array.from({ length: n }, (_, i) => { const a = (i + 0.5) / n * 6.2832; return [x, 0.07 + Math.sin(a) * r, k + Math.cos(a) * r]; });
  const A = ring(-0.42, 0.14, 0.03), B = ring(0.05, 0.15, -0.02), C = ring(0.44, 0.12, 0.02);
  for (const [P, Q] of [[A, B], [B, C]]) for (let i = 0; i < n; i++) {
    const j = (i + 1) % n, up = P[i][1] + P[j][1] > 0.28, c0 = up ? moss : P[i][1] < 0.05 ? dark : bark, c1 = up ? moss.map((v) => v * 0.8) : bark;
    s.tri(P[i], Q[i], P[j], c0, c1, c0, 1); s.tri(P[j], Q[i], Q[j], c0, c1, c1, 1);
  }
  for (const [P, x, d] of [[A, -0.42, 1], [C, 0.44, -1]]) for (let i = 0; i < n; i++) { const j = (i + 1) % n, o = [x, 0.07, P === A ? 0.03 : 0.02]; s.tri(o, d > 0 ? P[i] : P[j], d > 0 ? P[j] : P[i], cut, bark, bark, 1); }
  const red = snowy ? SNOW : lin(0xd2452f), stem = lin(0xf1e6cf);
  for (const [x, z, h] of [[0.1, 0.24, 0.13], [0.22, 0.3, 0.09], [-0.02, 0.32, 0.08]]) for (let k = 0; k < 5; k++) {
    const a = k * 1.2566, b = a + 1.2566, r = h * 0.55, P = (t, q, y) => [x + Math.cos(t) * q, y, z + Math.sin(t) * q];
    s.tri(P(b, r, h * 0.7), P(a, r, h * 0.7), [x, h * 1.15, z], red.map((v) => v * 0.8), red.map((v) => v * 0.8), red, 1);
    if (k < 3) blade(s, x, z, k * 2.1, 0.015, h, 0, stem, stem, 1);
  }
  return s;
}
function stoneShape(snowy) {
  const s = new Shape(), R = rng(77), ico = new THREE.IcosahedronGeometry(0.22, 0).attributes.position, jit = new Map(), v = [];
  for (let i = 0; i < ico.count; i++) {
    const key = ico.getX(i).toFixed(3) + ico.getY(i).toFixed(3) + ico.getZ(i).toFixed(3);
    if (!jit.has(key)) jit.set(key, 0.8 + R() * 0.4);
    const j = jit.get(key); v.push([ico.getX(i) * j * 1.15, ico.getY(i) * j * 0.72, ico.getZ(i) * j]);
  }
  for (let i = 0; i < v.length; i += 3) {
    const cy = (v[i][1] + v[i + 1][1] + v[i + 2][1]) / 3, k = Math.min(1, Math.max(0, 0.5 + cy * 3.2)) + (R() - 0.5) * 0.12;
    if (snowy && cy > 0.07) face(s, v[i], v[i + 1], v[i + 2], SNOW, 1);
    else face(s, v[i], v[i + 1], v[i + 2], mix3([0.6, 0.66, 0.76], [1.1, 1.06, 0.98], k), 0);
  }
  return s;
}
// four loose leaves; aOwn holds each one's phase (see the fall branch of the shader)
function driftShape() {
  const s = new Shape();
  for (let i = 0; i < 4; i++) { const r = 0.075, o = i / 4 + 0.03, c = [1.05, 1.05, 1.05], d = [0.85, 0.85, 0.85]; s.tri([-r, 0, 0], [0, 0, r * 0.6], [r, 0, 0], c, c, d, o); s.tri([-r, 0, 0], [r, 0, 0], [0, 0, -r * 0.6], c, d, d, o); }
  return s;
}

// ---------------------------------------------------------------- material
// One wind for everything that grows: broad, slow gusts that cross the map; plants lean with it and their tips
// catch the light, so the gust itself can be seen passing. Plants shrink away with distance (fade: [from, to]).
const WIND = `
const vec2 WD = vec2(0.86, 0.51);
float gustAt(vec2 p) {
  float along = dot(p, WD), across = dot(p, vec2(-WD.y, WD.x));
  float g = 0.5 + 0.5 * sin(along * 0.17 - uTime * 0.75 + 1.6 * sin(across * 0.09 + uTime * 0.11));
  return g * g * (0.7 + 0.3 * sin(along * 0.43 - uTime * 1.5 + across * 0.2));
}
`;
export function floraMaterial(r, key, opt = {}) {
  const lean = (opt.lean || 0).toFixed(3), glow = (opt.glow || 0).toFixed(3), fade = opt.fade;
  const mat = new THREE.MeshLambertMaterial({ vertexColors: true, flatShading: !!opt.flat, side: opt.flat ? THREE.FrontSide : THREE.DoubleSide });
  mat.onBeforeCompile = (sh) => {
    // (a blade is lit alike from both sides, like the ground under it)
    if (!opt.flat) sh.fragmentShader = sh.fragmentShader.replace('#include <normal_fragment_begin>', '#include <normal_fragment_begin>\n  normal = normalize(vNormal);');
    sh.vertexShader = 'attribute float aOwn;\n' + (opt.fall || opt.outside ? '' : WIND) + sh.vertexShader
      .replace('#include <color_vertex>', `
        vColor = color;
        #ifdef USE_INSTANCING_COLOR
        vColor *= ${opt.fall ? 'instanceColor' : 'mix(instanceColor, vec3(1.0), aOwn)'};
        #endif
        vec2 fxz = instanceMatrix[3].xz;
        ${opt.fall || opt.outside ? '' : `float gst = gustAt(fxz + ${opt.flat ? '0.0' : '(instanceMatrix * vec4(position, 0.0)).xz'});
        vColor *= 1.0 + ${glow} * gst * clamp(position.y * 3.0, 0.0, 1.0);`}`)
      .replace('#include <begin_vertex>', `#include <begin_vertex>
        ${opt.fall ? `
        float ft = fract(uTime * 0.075 + aOwn + fxz.x * 0.37 + fxz.y * 0.61), fa = uTime * 2.1 + aOwn * 40.0 + fxz.x;
        float cf = cos(fa), sf = sin(fa);
        transformed = vec3(transformed.x * cf, transformed.x * sf + transformed.z * 0.5, transformed.z) * min(1.0, 6.0 * min(ft, 1.0 - ft));
        transformed += vec3(0.86, 0.0, 0.51) * (ft * 3.6 - 0.4) + vec3(sin(fa * 0.6) * 0.3 + sin(aOwn * 25.0) * 0.5, 2.7 * (1.0 - ft * sqrt(ft)), cos(aOwn * 25.0) * 0.5);
        ` : lean !== '0.000' ? `
        vec2 fl = vec2(dot(instanceMatrix[0].xz, WD), dot(instanceMatrix[2].xz, WD)) / max(1e-5, dot(instanceMatrix[0].xyz, instanceMatrix[0].xyz));
        float fk = (gst + 0.16 * sin(uTime * 2.3 + fxz.x * 1.9 + fxz.y * 2.7)) * ${lean} * position.y;
        transformed.xz += fl * fk * step(1e-9, dot(transformed, transformed));
        ` : ''}
        ${fade ? `transformed *= 1.0 - smoothstep(${fade[0].toFixed(1)}, ${fade[1].toFixed(1)}, distance(cameraPosition, instanceMatrix[3].xyz));` : ''}`);
  };
  mat.customProgramCacheKey = () => 'flora_' + key;
  return r.patchMaterial(mat, opt.outside ? { outside: true } : { hide: true });
}

// ---------------------------------------------------------------- where things grow
export const PLANT_FADE = [56, 78];
const smooth = (a, b, v) => { const t = Math.min(1, Math.max(0, (v - a) / (b - a))); return t * t * (3 - 2 * t); };

// steps from every tile to the nearest marked one, up to cap
function stepsTo(N, cap, marked) {
  const d = new Uint8Array(N * N).fill(cap); let q = [];
  for (let k = 0; k < N * N; k++) if (marked(k)) { d[k] = 0; q.push(k); }
  for (let s = 1; s < cap; s++) {
    const next = [];
    for (const k of q) {
      const x = k % N;
      if (x > 0 && d[k - 1] > s) { d[k - 1] = s; next.push(k - 1); }
      if (x < N - 1 && d[k + 1] > s) { d[k + 1] = s; next.push(k + 1); }
      if (k >= N && d[k - N] > s) { d[k - N] = s; next.push(k - N); }
      if (k < N * N - N && d[k + N] > s) { d[k + N] = s; next.push(k + N); }
    }
    q = next;
  }
  return d;
}

// The plants of a map. Open ground stays open: they gather in meadow drifts, along the forest edge, at the feet of
// rocks and at the water. plant(kind, x, y, z, turn, scale, stretch, colour, radius, sink); a generator (yields).
export function* growPlants(r, climate, K, noise, rnd, plant) {
  const map = r.game.map, N = r.N, T = map.tiles, B = map.blocked, snowy = !!K.snowy, dryLand = climate === 'arid' || climate === 'steppe', red = climate === 'danger';
  const DA = r.terrain && r.terrain.geometry.attributes.aDry ? r.terrain.geometry.attributes.aDry.array : null;
  const GC = r._layers ? r._layers.col : null, W = N + 1;   // (linear, 16 bits, 4 per vertex)
  const res = new Uint8Array(N * N);   // 1 = tree, 2 = anything else to gather
  for (const e of r.game.entities.values()) if (e.kind === 'resource') { const k = Math.floor(e.z) * N + Math.floor(e.x); if (k >= 0 && k < N * N) res[k] = e.type === 'tree' ? 1 : 2; }
  const toWood = stepsTo(N, 4, (k) => res[k] === 1); yield;
  const toMine = stepsTo(N, 3, (k) => res[k] === 2); yield;
  const toWater = stepsTo(N, 5, (k) => T[k] === 3 || T[k] === 4); yield;
  const toRock = stepsTo(N, 4, (k) => T[k] === 5); yield;
  const starts = (r.game.players || []).filter((p) => p.startX != null);
  const cols = (l) => l.map((c) => new THREE.Color(c));
  const blades = cols(snowy ? [0xc9b27a, 0xb89f6a, 0xd6c492, 0xa8946a] : K.blade), straw = cols(red ? [0xb07468, 0x9c6258, 0xc48a78] : [0xcfa860, 0xc0954e, 0xdcbd80]), kinds = (FLOWERS[climate] || []).map(([c, s]) => [new THREE.Color(c), s]);
  const fern = cols(snowy ? K.blade : (TINTS[climate] || TINTS.temperate).leaf[climate === 'autumn' ? 2 : 0]).map((c) => c.multiplyScalar(0.72)), stone = cols(red ? [0x5c5662, 0x6c6470, 0x4c4854] : [0xa99f90, 0xb8ab98, 0x9c978c]);
  const reed = blades.map((c) => c.clone().lerp(new THREE.Color(snowy ? 0xcdb98a : red ? 0x8a5a60 : 0x93a645), 0.45)), pad = cols([0x5b8c48, 0x6a9a4e, 0x4f7f46]);
  const thin = N > 256 ? 0.62 : 1, c = new THREE.Color(), pads = ['temperate', 'spring', 'autumn', 'mediterranean', 'nordic', 'nile'].includes(climate);
  const wet = (k) => T[k] === 3 || T[k] === 4, sea = r.seaAt || (() => false);   // (water.js; lily pads and cattails belong to rivers and ponds)
  const soilAt = (x, z) => (DA ? DA[Math.round(z) * W + Math.round(x)] || 0 : 0);
  // (a share of the ground's own colour, so a tuft sits in the painted land instead of on it)
  const ground = (x, z, col, k) => { c.copy(col); if (GC) { const i = (Math.round(z) * W + Math.round(x)) * 4, f = 1.3 / 65535; c.r += (GC[i] * f - c.r) * k; c.g += (GC[i + 1] * f - c.g) * k; c.b += (GC[i + 2] * f - c.b) * k; } return c; };
  const many = (v) => Math.floor(v) + (rnd() < v - Math.floor(v) ? 1 : 0), one = (l) => l[(rnd() * l.length) | 0];
  const put = (kind, x, z, s, stretch, col, rad, sink) => plant(kind, x, r.slopeGroundY(x, z, rad * s) + sink, z, rnd() * 6.283, s, stretch, col, rad * s, sink);

  for (let tz = 1; tz < N - 1; tz++) {
    if (tz % 6 === 0) yield;
    for (let tx = 1; tx < N - 1; tx++) {
      const k = tz * N + tx, t = T[k], dw = toWater[k], spot = () => [tx + rnd(), tz + rnd()];
      if (t === 4 || t === 3) {
        const calm = noise(tx * 0.13 + 31, tz * 0.13 + 7);
        if (pads && calm > 0.64 && rnd() < 0.24 * thin && !openWater(T, N, tx, tz) && !sea(tx, tz) && (t === 4 || T[k - 1] === 4 || T[k + 1] === 4 || T[k - N] === 4 || T[k + N] === 4)) {   // (none on a ford)
          const [x, z] = spot(), y = r.heightAt(x, z);
          if (y < -0.18) plant('lily', x, 0.035, z, rnd() * 6.283, 0.8 + rnd() * 0.5, 1, one(pad), -1, 0);
        }
        if (t === 4) continue;
      }
      if (B && B[k] && t !== 5) continue;
      const mine = toMine[k], wood = toWood[k], rock = toRock[k], h = r.heightAt(tx + 0.5, tz + 0.5);
      if (t === 5) {   // rock and mountain sides: stones, now and then a tuft in a crack
        if (rnd() < 0.05 * thin) { const [x, z] = spot(); put('stone', x, z, 0.7 + rnd() * 1.6, 0.8 + rnd() * 0.4, one(stone), 0.18, -0.05); }
        if (!snowy && h < 4 && rnd() < 0.1 * thin) { const [x, z] = spot(); put('grass', x, z, 0.8 + rnd() * 0.4, 1, ground(x, z, one(blades), 0.3), 0.2, -0.03); }
        continue;
      }
      let town = 1; for (const p of starts) town = Math.min(town, smooth(5, 13, Math.hypot(tx - p.startX, tz - p.startZ)));
      const n1 = noise(tx * 0.055 + noise(tx * 0.09, tz * 0.09) * 1.4 + 3, tz * 0.075 + 40), n2 = noise(tx * 0.31 + 11, tz * 0.31 + 5);
      const meadow = smooth(0.57, 0.74, n1) * town, dry = soilAt(tx + 0.5, tz + 0.5) > 0.35, shore = noise(tx * 0.14 + 31, tz * 0.14 + 7);
      const bank = dw <= 3 && t !== 1 ? smooth(0.42, 0.62, shore) * (1 - (dw - 1) * 0.3) : 0, edge = wood === 1 ? 1 : wood === 2 ? 0.45 : 0;
      const clear = mine < 2 ? 0 : 1;
      if (t !== 3) {
        let g = (0.03 + meadow * (1.4 + n2 * 3.4) + edge * (0.5 + n2 * 1.4) + (rock === 1 ? 0.8 : 0) * n2 + bank * 1.3) * thin * clear;
        if (dry) g *= 0.07; if (snowy) g *= 0.3; if (t === 2) g *= 0.3; if (dryLand) g *= 0.8;
        for (let i = many(g); i > 0; i--) {
          const [x, z] = spot(), d = soilAt(x, z) > 0.35;
          const s = 0.75 + rnd() * 0.5 + (edge + bank) * 0.18;
          put('grass', x, z, s, 0.8 + rnd() * 0.45, d ? one(straw) : ground(x, z, one(blades), snowy ? 0.1 : 0.42), 0.2, -0.02);
        }
        // one kind of flower to a drift, thick in the middle, a few strays round it
        if (kinds.length && !dry && t !== 2) {
          const fn = noise(tx * 0.15 + 50, tz * 0.15 + 90), core = smooth(0.52, 0.72, fn) * (meadow + bank * 0.45 + edge * 0.22 + (rock === 1 ? 0.3 : 0));
          const [cx, cz] = spot();   // (they crowd round one spot of the tile and thin out from it)
          for (let i = many(core * 2 * Math.min(1.15, 0.5 + K.flowerMul * 0.5) * thin * clear); i > 0; i--) {
            const x = cx + (rnd() - rnd()) * 0.8, z = cz + (rnd() - rnd()) * 0.8, q = Math.floor(z) * N + Math.floor(x);
            if (T[q] === 3 || T[q] === 4 || T[q] === 5 || (B && B[q])) continue;
            const f = kinds[Math.min(kinds.length - 1, Math.floor(noise(tx * 0.045 + 200, tz * 0.045 + 120) * 1.35 * kinds.length - 0.17 * kinds.length)) | 0] || kinds[0];
            if (soilAt(x, z) > 0.35) continue;
            put(f[1] ? 'spike' : 'flower', x, z, 0.8 + rnd() * 0.45, 0.85 + rnd() * 0.4, f[0], 0.2, -0.02);
          }
        }
        if (!snowy && !dryLand && !dry && clear && wood === 1 && rnd() < (0.1 + n2 * 0.75) * thin) { const [x, z] = spot(); put('fern', x, z, 0.55 + rnd() * 0.45, 0.8 + rnd() * 0.5, one(fern), 0.24, -0.02); }
        if (wood === 1 && clear && rnd() < 0.014 * town) { const [x, z] = spot(); put('log', x, z, 0.75 + rnd() * 0.35, 1, one(stone), 0.2, -0.035); }
      }
      if (dw <= 1 && clear && !dryLand && shore > 0.5 && !sea(tx, tz) && (t !== 3 || !wet(k - 1) || !wet(k + 1) || !wet(k - N) || !wet(k + N))) for (let i = many((shore - 0.42) * 6 * thin * (t === 3 ? 1 : 0.6)); i > 0; i--) {
        const [x, z] = spot(); const y = r.heightAt(x, z); if (y < -0.22 || y > 0.3) continue;
        put('reed', x, z, 0.75 + rnd() * 0.45, 0.8 + rnd() * 0.45, one(reed), 0.16, -0.03);
      }
      const sr = (rock === 1 ? 0.3 : rock === 2 ? 0.1 : 0) + (dw === 1 ? 0.12 : 0) + (wood === 1 ? 0.05 : 0) + (dry ? 0.006 : 0.003);
      if (clear && rnd() < sr * thin) { const [x, z] = spot(); put('stone', x, z, 0.35 + rnd() * (rock < 3 ? 0.75 : 0.45), 0.7 + rnd() * 0.4, one(stone), 0.18, -0.03); }
    }
  }
}
// falling leaves and petals: from round trees, most in autumn, petals only from the blossoming ones
export function growLeaves(r, climate, rnd, plant) {
  const share = { autumn: 0.5, danger: 0.12, spring: 0.7, temperate: 0.08, nordic: 0.08, mediterranean: 0.05 }[climate]; if (!share) return;
  for (const t of r.trees.values()) {
    if (t.kind || rnd() > share || (climate === 'spring' && t.col.b < t.col.g * 0.7)) continue;
    plant('leaves', t.x, t.y + 0.25, t.z, 0, 1, 1, t.col, -1, 0);
  }
}
// open water on every side: too far out for lily pads
function openWater(T, N, x, z) {
  for (let j = -2; j <= 2; j++) for (let i = -2; i <= 2; i++) { const X = x + i, Z = z + j; if (X < 0 || Z < 0 || X >= N || Z >= N) return true; const t = T[Z * N + X]; if (t !== 3 && t !== 4) return false; }
  return true;
}

// the kinds growPlants puts down: shape, material, shadows, 'low' = also on low quality
export function plantKinds(r, climate, K) {
  const snowy = !!K.snowy, leaf = K.blade[0];
  return {
    grass: [grassShape(8, 0.4, 0.27, 2), floraMaterial(r, 'grass', { lean: 0.55, glow: 0.34, fade: PLANT_FADE })],
    flower: [flowerShape(false, leaf, 4), floraMaterial(r, 'fern', { lean: 0.22, glow: 0.2, fade: PLANT_FADE })],
    spike: [flowerShape(true, leaf, 6), floraMaterial(r, 'fern', { lean: 0.22, glow: 0.2, fade: PLANT_FADE })],
    fern: [fernShape(), floraMaterial(r, 'fern', { lean: 0.22, glow: 0.2, fade: PLANT_FADE })],
    reed: [reedShape(snowy), floraMaterial(r, 'reed', { lean: 0.26, glow: 0.24, fade: PLANT_FADE })],
    lily: [lilyShape(), floraMaterial(r, 'lily', { fade: PLANT_FADE })],
    log: [logShape(snowy, climate === 'danger'), floraMaterial(r, 'solid', { flat: true, fade: PLANT_FADE })],
    leaves: [driftShape(), floraMaterial(r, 'leaves', { fall: true, fade: [46, 66] })],
    stone: [stoneShape(snowy), floraMaterial(r, 'stone', { flat: true }), true],
  };
}
