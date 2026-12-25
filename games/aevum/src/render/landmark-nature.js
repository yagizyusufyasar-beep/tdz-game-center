// Aevum - great things that grew or were worn: the ancient tree, the rock arch, the waterfall's cliff, the old ship (see landmark-kit.js)
import { clamp, mix, frame, mulF, onF, noise3, sculpt, join, cut, egg, limb, boulder, crag, slab, chip, bevel } from './landmark-kit.js';
import { rubble } from './landmark-statue.js';
import { sparks, coals } from './landmark-danger.js';

const PI = Math.PI, TAU = PI * 2;
// a cloud of leaves: chiselled lumps like the woods' own trees, big ones in the middle, small ones at the rim and on
// top, each in its own green; sprigs stick out here and there
function crownMass(C, m, p, r, flat, n, sprigs) {
  const R = C.rng, t0 = R() * TAU, list = [[0, 0, 0, r * 0.7]];
  for (let i = 0; i < n; i++) { const top = i % 3 === 2, a = t0 + i * 2.39996, d = r * (top ? R.in(0.1, 0.55) : R.in(0.6, 0.86)); list.push([Math.sin(a) * d, r * flat * (top ? R.in(0.55, 0.85) : R.in(-0.35, 0.3)), Math.cos(a) * d, r * (top ? R.in(0.3, 0.42) : R.in(0.28, 0.46))]); }
  for (const [x, y, z, q] of list) {
    C.stone(boulder(q * 1.12, q * 0.9, q * 1.12, R, { n: 20, bevel: 0, rough: 0.88 }), frame([p[0] + x, p[1] + y, p[2] + z], [R.in(-0.3, 0.3), R() * 6, R.in(-0.3, 0.3)]), R() < 0.72 ? m : R.pick(C.greens || [m]), { sway: 1 });
    for (let i = 0; i < sprigs; i++) { const u = R() * TAU, v = R.in(-0.25, 1), h = Math.sqrt(1 - v * v), k = q * 0.96, w = [Math.sin(u) * h, v, Math.cos(u) * h]; C.leaf([p[0] + x + w[0] * k, p[1] + y + w[1] * k * 0.85, p[2] + z + w[2] * k], [w[0] + R.in(-0.7, 0.7), w[1] * 0.5 + R.in(-0.3, 0.5), w[2] + R.in(-0.7, 0.7)], R.in(0.14, 0.24), m, 1); }
  }
}
// the ancient tree. bend: how it grew; big: limbs [azimuth, reach, height, crown radius]
function tree(C, M, G, o, T) {
  C.greens = M.leaf; const R = C.rng, low = o.low, s = o.side, g = G(0, 0), F = [];
  F.push(limb([0, -1, 0], [T.lean * 0.4 * s, 2.0, 0], 1.45, 1.05), limb([T.lean * 0.4 * s, 2.0, 0], [T.lean * s, T.h, 0.1], 1.05, 0.72));
  const root = [];
  for (let i = 0; i < 9; i++) { const a = i / 9 * TAU + R.in(-0.22, 0.22), l = R.in(2.4, 4.4), w = R.in(-0.5, 0.5), k = [0, 0.3, 0.62, 1].map((t) => { const x = Math.sin(a + w * t * t) * (0.7 + l * t), z = Math.cos(a + w * t * t) * (0.7 + l * t); return [x, mix(1.25, 0, Math.pow(t, 0.55)) + (G(x, z) - g) * t + 0.1 - t * 0.35 + (t === 0.62 ? 0.22 : 0), z]; }); for (let j = 0; j < 3; j++) F.push(limb(k[j], k[j + 1], [0.58, 0.4, 0.27][j], [0.4, 0.27, 0.12][j])); root.push(k); }
  const tips = [];
  for (const [az, d, y, r] of T.limbs) { const a = az * s + R.in(-0.12, 0.12), x = Math.sin(a) * d + T.lean * s, z = Math.cos(a) * d, m = [T.lean * s + (x - T.lean * s) * 0.45 + R.in(-0.3, 0.3), T.h + (y - T.h) * 0.5 - 0.35, z * 0.45 + R.in(-0.3, 0.3)]; F.push(limb([T.lean * s * 0.95, T.h - 0.35, 0.1], m, 0.55, 0.36), limb(m, [x, y, z], 0.36, 0.17)); tips.push([x, y, z, r]); }
  const wood = join(0.55, ...F), hollow = egg(0.35 * s, 1.35, 1.25, 0.42, 0.85, 0.7);
  const bark = (x, y, z) => { const d = wood(x, y, z); if (d > 0.7) return d; const a = Math.atan2(x - T.lean * s * clamp(y / T.h, 0, 1), z), v = Math.sin(a * 9 + y * T.twist * s + noise3(x, y * 0.6, z) * 3); return d + 0.075 * v * clamp(1.4 - Math.abs(y - 1.4) * 0.12, 0.3, 1); };
  C.mesh(sculpt(T.hollow ? cut(bark, hollow, 0.15) : bark, [-5.6, -1.2, -5.6], [5.6, Math.max(...tips.map((t) => t[1])) + 0.4, 5.6], low ? 0.28 : 0.185, low ? 1500 : 4300, 0.3), frame([0, g, 0]), M.bark, { soft: 0.1 });
  tips.forEach((t, i) => crownMass(C, M.leaf[i % M.leaf.length], [t[0], g + t[1] + t[3] * 0.3, t[2]], t[3], T.flat, low ? 5 : 15, low ? 0 : 3));
  // it grips the rock it grew on
  for (let i = 0; i < 7; i++) { const a = i / 7 * TAU + 0.35, d = R.in(1.7, 3), x = Math.sin(a) * d, z = Math.cos(a) * d, q = R.in(0.6, 1.05); C.stone(boulder(q * 1.2, q * 0.8, q, R, { n: 13 }), frame([x, G(x, z) + 0.08, z], [0, R() * 6, 0]), M.rock); }
  rubble(C, M.rock, G, 6, 3.6, 5, 0, 6.28, 0.2, 0.42);
  // ribbons and small lanterns people hung in it
  const lights = [];
  tips.slice(0, low ? 2 : 5).forEach((t, i) => { const x = mix(T.lean * s, t[0], 0.72), z = mix(0, t[2], 0.72), y = g + mix(T.h, t[1], 0.7) - 0.25, l = R.in(0.7, 1.3); if (i % 2) { C.tube([[x, y, z, 0.018], [x, y - l, z, 0.018]], 3, frame(), M.bark); C.stone(bevel(slab(0.24, 0.3, 0.24), 0.03, R), frame([x, y - l - 0.3, z]), M.glow); lights.push([x, y - l - 0.15, z]); } else for (let q = 0; q < 3; q++) { const X = x + q * 0.2 - 0.2, rows = []; for (let j = 0; j <= 4; j++) rows.push([[X - 0.05, y - j * l * 0.3, z + Math.sin(j + q) * 0.06], [X + 0.05, y - j * l * 0.3, z + Math.sin(j + q) * 0.06]]); C.sheet(rows, frame(), M.ribbon[q % M.ribbon.length], { sway: (j) => j * 0.6 }); } });
  if (o.K.danger && T.hollow) { C.stone(boulder(0.36, 0.55, 0.16, R, { n: 12, bevel: 0 }), frame([0.36 * s, g + 1.25, 0.7]), M.coal); C.hot.push([0.36 * s, g + 1.2, 1.25, 1.1]); lights.push([0.36 * s, g + 1.2, 1.35]); }
  const life = o.K.danger ? { embers: [sparks([T.lean * s, g + 0.6, 0.6], 3.6, T.h + 5, 22)] } : { leaves: { p: [T.lean * s, g + T.h + 2, 0], r: 4.6, h: T.h + 2, y0: g } };
  return { lights, ...life, perch: [[tips[0][0], g + tips[0][1] + tips[0][3] * 1.3, tips[0][2]]] };
}
const oak = (C, M, G, o) => tree(C, M, G, o, { h: 3.9, lean: 0.5, twist: 0.9, flat: 0.62, hollow: true, limbs: [[0.5, 3.3, 5.3, 1.75], [2.0, 3.6, 5.7, 1.9], [3.3, 3.2, 6.4, 1.9], [4.5, 3.5, 5.5, 1.85], [5.6, 3.0, 6.2, 1.7], [1.2, 1.5, 7.7, 1.8], [4.2, 1.3, 8.1, 1.7]] });
const elder = (C, M, G, o) => tree(C, M, G, o, { h: 5.0, lean: 1.5, twist: 1.7, flat: 0.42, hollow: false, limbs: [[1.5, 4.0, 5.6, 1.9], [4.9, 3.4, 5.2, 1.7], [2.8, 3.0, 6.7, 1.9], [0.3, 2.7, 6.4, 1.8], [5.7, 1.9, 7.4, 1.7], [2.2, 1.0, 8.2, 1.9]] });
export const TREES = [oak, elder];

function shrub(C, m, p, r) { crownMass(C, m, p, r, 0.7, 4, 4); }
function vines(C, m, x, y, z, len, n) { const R = C.rng; for (let i = 0; i < n; i++) { const t = R(); C.leaf([x + R.in(-0.16, 0.16), y - t * len, z + R.in(-0.12, 0.12)], [R.in(-0.7, 0.7), -0.8, R.in(0, 1)], R.in(0.12, 0.22) * (1.2 - t * 0.6), m, 0.4 + t); } }

// 0: the great arch, 1: the needle and its window
const archOf = (P, w) => (C, M, G, o) => {
  const R = C.rng, s = o.side, g = Math.min(G(P[0][0] * s, 0), G(P[P.length - 1][0] * s, 0)), q = P.map((p) => [p[0] * s + R.in(-0.15, 0.15), p[1], p[2] + R.in(-0.2, 0.2), p[3]]);
  // legs of upright crags, the span of long blocks wedged against each other
  const put = (a, b, big) => { const d = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], l = Math.hypot(...d), lean = Math.atan2(Math.hypot(d[0], d[2]), Math.abs(d[1])), r = (a[3] + b[3]) / 2, c = [(a[0] + b[0]) / 2, g + (a[1] + b[1]) / 2, (a[2] + b[2]) / 2], turn = Math.atan2(d[0] * Math.sign(d[1] || 1), d[2] * Math.sign(d[1] || 1)), base = frame(c, [0, turn, 0]), up = mulF(base, frame([0, 0, 0], [lean, 0, 0])), H = l * 1.3 + r * 0.7;
    C.stone(crag(r * 2.1, H, r * 1.9, R, { n: 6 }), mulF(up, frame([0, -H / 2, 0], [0, R() * 6, 0])), M.cliff);
    for (let i = 0; i < (o.low ? 1 : big); i++) { const t = R() * TAU, k = r * R.in(0.95, 1.35), hh = H * R.in(0.45, 0.8); C.stone(crag(k, hh, k * R.in(0.8, 1.1), R), mulF(up, frame([Math.sin(t) * r * 0.72, R.in(-0.5, 0.5) * (H - hh) - hh / 2, Math.cos(t) * r * 0.72], [0, R() * 6, 0])), M.cliff); } };
  for (let i = 0; i + 1 < q.length; i++) { const steep = Math.abs(q[i + 1][1] - q[i][1]) > 2.4; if (steep) { const m = q[i].map((v, k) => (v + q[i + 1][k]) / 2); m[2] += R.in(-0.15, 0.15); put(q[i], m, 4); put(m, q[i + 1], 4); } else put(q[i], q[i + 1], 3); }
  if (w) { put([w[0] * s, 2.5, w[2], w[3]], [w[0] * s + 0.2, w[1] * 0.75, w[2], (w[3] + w[4]) / 2], 3); put([w[0] * s + 0.2, w[1] * 0.7, w[2], w[4] * 1.3], [w[0] * s + 0.35, w[1], w[2], w[4]], 1); }
  const top = q.reduce((a, b) => (b[1] > a[1] ? b : a)); for (let i = 0; i < 3; i++) { const a = q[1 + i % (q.length - 2)]; shrub(C, M.bush, [a[0], g + a[1] + a[3] * 0.92, a[2]], R.in(0.4, 0.65)); }
  for (let i = 0; i < (o.low ? 2 : 6); i++) { const t = R() * (q.length - 3) + 1, a = q[t | 0], b = q[(t | 0) + 1], k = t % 1; vines(C, M.ivy, mix(a[0], b[0], k), g + mix(a[1] - a[3] * 0.7, b[1] - b[3] * 0.7, k), mix(a[3], b[3], k) * 0.7, R.in(1, 2.4), o.low ? 10 : 26); }
  for (const e of [q[0], q[q.length - 1]]) for (let i = 0; i < 6; i++) { const a = R() * TAU, d = e[3] * R.in(0.95, 1.5), x = e[0] + Math.sin(a) * d, z = e[2] + Math.cos(a) * d, k = R.in(0.4, 0.95); if (!C.open(x, z)) C.stone(boulder(k * 1.1, k * 0.8, k, R, { n: 12 }), frame([x, G(x, z) + 0.05, z], [0, R() * 6, 0]), M.cliff); }
  let embers; if (o.K.danger) embers = [q[0], q[q.length - 1]].map((e, i) => { const x = e[0] + (i ? -s : s) * e[3] * 1.12, z = e[2] + e[3] * 0.55; return sparks(coals(C, M, [x, G(x, z), z], i ? 0.8 : 1), 0.4, 3.2, 5); });
  return { perch: [[top[0], g + top[1] + top[3], top[2]]], embers };
};
export const ARCHES = [
  archOf([[-4.4, -1.5, 0, 2.0], [-3.9, 2.4, 0.1, 1.45], [-2.3, 5.2, 0.1, 1.05], [0.5, 6.1, 0, 0.85], [2.9, 4.9, -0.1, 1.05], [4.0, 2.2, 0, 1.35], [4.6, -1.5, 0.2, 2.1]]),
  archOf([[-3.2, -1.5, 0.2, 1.9], [-3.0, 3.6, 0.2, 1.4], [-1.6, 5.8, 0.1, 0.9], [0.8, 5.6, 0, 0.75], [2.4, 3.6, 0, 0.95], [3.0, -1.5, 0, 1.6]], [-3.3, 7.6, 0, 1.6, 0.5]),
];

// the waterfall's cliff. Its foot is at the origin, the water flows towards +z. `sheet` says where the water goes:
// lip (top edge, middle), foot (where it meets the pool), width, and the pool's radius (all in the clay's space)
const cliffOf = (H0, W, wide) => (C, M, G, o) => {
  const R = C.rng, s = o.side, H = o.H || H0;
  const tops = [], pillar = (x, z, w, h) => { if (C.open(x, z)) return; tops.push([x, z, h, w]); const g = Math.min(0, G(x, z)); C.stone(crag(w, h - g + 1.2, w * R.in(0.8, 1.1), R, { n: 6 }), frame([x, g - 1.2, z], [R.in(-0.04, 0.04), R() * 6, R.in(-0.04, 0.04)]), M.cliff); }, half = wide / 2;
  // the wall the water runs over, a stream bed behind the lip, then towers left and right that step down to the pool
  for (const [x, z, w, k] of [[-0.42, -2.75, 0.62, -0.05], [0.4, -2.8, 0.66, -0.12], [0, -3.0, 0.8, 0], [-0.1, -2.35, 0.4, -0.52], [0.36, -2.4, 0.36, -0.68]]) C.stone(crag(wide * w + 0.35, H * (1 + k) + 1.7, 1.6, R, { n: 5 }), frame([x * wide, -1.4, z], [0, R.in(-0.25, 0.25), 0]), M.cliff);
  C.stone(bevel(chip(slab(wide * 1.15, H + 1.34, 2.6), [0, 1, 0.03], H + 1.3), 0.12, R), frame([0, -1.4, -4.0]), M.cliff);
  for (const k of [-1, 1]) { const tall = k === s ? 1.16 : 0.96; for (let i = 0; i < 4; i++) { pillar(k * (half + 0.75 + i * 0.95), -3.4 + R.in(-0.4, 0.3), R.in(1.7, 2.2), H * (tall - i * 0.09) + R.in(-0.3, 0.5)); if (i < 3) pillar(k * (half + 0.95 + i * 1.0), -2.05 + R.in(-0.2, 0.2) + i * 0.12, R.in(1.4, 1.8), H * (tall * 0.8 - i * 0.13) + R.in(-0.4, 0.3)); if (i < 3) pillar(k * (half + 1.2 + i * 0.85), -0.75 + i * 0.35, R.in(1.1, 1.5), H * (0.46 - i * 0.1) + R.in(-0.3, 0.3)); } }
  for (let i = 0; i < 9; i++) { const a = mix(-1.9, 1.9, i / 8) + R.in(-0.14, 0.14), d = R.in(2.3, 3.5), x = Math.sin(a) * d * 1.15, z = 1.0 + Math.cos(a) * d * 0.85; if (Math.abs(a) < 0.55 || R() < 0.2 || C.open(x, z)) continue; const k = R.in(0.32, 0.6) * (1 + Math.abs(a) * 0.4); C.stone(boulder(k * 1.15, k * 0.8, k, R, { n: 13 }), frame([x, G(x, z) + 0.05, z], [0, R() * 6, 0]), M.cliff); }
  for (const [x, y, z, k] of [[0.75, 0.15, 0.55, 0.45], [-0.8, 0.1, 0.9, 0.38], [-wide * 0.56, H - 0.1, -1.9, 0.42], [wide * 0.56, H - 0.05, -2, 0.5]]) C.stone(boulder(k, k * 0.85, k, R, { n: 12 }), frame([x * s, y, z], [0, R() * 6, 0]), M.cliff);
  // green on the towers that stand, and hanging down their fronts
  tops.sort((a, b) => b[2] - a[2]);
  for (let i = 0; i < 4 && i * 2 < tops.length; i++) { const [x, z, h, w] = tops[i * 2]; shrub(C, M.bush, [x, h * 0.93 + 0.1, z], R.in(0.45, 0.75)); if (i < 3) vines(C, M.ivy, x, h * 0.86, z + w * 0.5, Math.min(h * 0.6, R.in(1.2, 2.6)), o.low ? 8 : 26); }
  return { sheet: { foot: [0, 0, -0.95], height: H - 0.02, width: wide }, perch: [[W * 0.95 * s, H * 1.08 + 1.2, -2.4]] };
};
export const CLIFFS = [cliffOf(5.2, 3.4, 2.0), cliffOf(6.6, 3.0, 1.5)];

// the old ship: her ribs, what planking is left, the broken mast. Bow towards +x, heeled over
function ship(C, M, G, o) {
  const R = C.rng, s = o.side, L = 6.2, N = 13, K = 7, f = mulF(frame([0, G(0, 0) - 0.35, 0], [0, 0, 0]), frame([0, 0, 0], [0.42 * s, 0.1, 0.09]));
  const beam = (t) => 1.75 * Math.pow(Math.sin(PI * clamp(0.13 + t * 0.87, 0, 1)), 0.55), keel = (t) => 0.1 + 2.5 * Math.pow(clamp((t - 0.72) / 0.28, 0, 1), 2) + 0.9 * Math.pow(clamp((0.14 - t) / 0.14, 0, 1), 2), sheer = (t) => 2.5 + 1.5 * Math.pow(t, 3) + 1.0 * Math.pow(1 - t, 4);
  const P = (t, u, side, out = 0) => { const b = beam(t) * Math.pow(Math.sin(u * PI / 2), 0.72) + out, y = mix(keel(t), sheer(t), 1 - Math.pow(Math.cos(u * PI / 2), 1.25)); return [(t * 2 - 1) * L, y - out * 0.3, side * b]; };
  const gone = (t, u, side) => { const h = side === s ? Math.hypot((t - 0.42) / 0.2, (u - 0.62) / 0.4) : Math.hypot((t - 0.6) / 0.16, (u - 0.85) / 0.35); return h < 1 || (u > 0.8 && noise3(t * 9, side * 3 + C.seed, u * 3) > 0.52); };
  for (const side of [-1, 1]) for (let k = 0; k < K; k++) { let val = R(), run = 0; const u0 = 0.06 + k / K * 0.94, u1 = 0.06 + (k + 1.12) / K * 0.94; for (let i = 0; i < N; i++) { const t0 = i / N, t1 = (i + 1) / N; if (gone((t0 + t1) / 2, (u0 + u1) / 2, side)) { run = 0; continue; } if (run-- <= 0) { val = R(); run = 2 + R() * 4 | 0; } const j = val * 0.05 - 0.025, rag = (t) => (gone(t, (u0 + u1) / 2, side) ? 1 : 0), a = t0 - (i ? rag(t0 - 0.5 / N) * R.in(0, 0.03) : 0), b = t1 + rag(t1 + 0.5 / N) * R.in(0, 0.05); C.board(P(a, u0, side, 0.1 + j), P(b, u0, side, 0.1 + j), P(b, Math.min(u1, 1), side, 0.03 + j), P(a, Math.min(u1, 1), side, 0.03 + j), 0.09, side, f, M.wood, val); } }
  for (let i = 1; i < N; i++) { const t = i / N; for (const side of [-1, 1]) { const top = side === s && Math.abs(t - 0.45) < 0.2 ? R.in(0.5, 0.95) : R.in(0.95, 1.12), q = []; for (let k = 0; k <= 5; k++) { const u = Math.min(1, k / 5 * top), p = P(t, u, side, -0.08); if (k / 5 * top > 1) p[1] += (k / 5 * top - 1) * 5; q.push([...p, 0.1]); } C.tube(q, 4, f, M.timber, { gnarl: 0.08, soft: 0 }); } if (i % 3 === 0 && t > 0.2 && t < 0.85) C.tube([[...P(t, 0.8, -1, -0.1), 0.1], [...P(t, 0.8, 1, -0.1), 0.1]], 4, f, M.timber, { gnarl: 0.08, soft: 0 }); }
  { const q = []; for (let i = 0; i <= 9; i++) q.push([(i / 9 * 2 - 1) * L, keel(i / 9) - 0.1, 0, 0.17]); q.push([L + 0.5, 4.6, 0, 0.19], [L + 0.75, 5.6, 0, 0.18], [L + 0.45, 6.4, 0, 0.17], [L - 0.15, 6.45, 0, 0.15], [L - 0.3, 5.95, 0, 0.12], [L + 0.05, 5.8, 0, 0.08]); C.tube(q, 6, f, M.timber, { gnarl: 0.06, soft: 0 }); C.tube([[-L, keel(0), 0, 0.17], [-L - 0.35, 3.2, 0, 0.17], [-L - 0.3, 4.4, 0, 0.13]], 6, f, M.timber, { gnarl: 0.06 }); }
  // foredeck and stern deck boards
  for (const [a, b] of [[0.76, 0.93], [0.06, 0.24]]) for (let i = 0; i < 6; i++) { const t = mix(a, b, i / 6), w = (b - a) / 6.6, u = 0.78; if (R() < 0.2) continue; C.board(P(t, u, -1, -0.05), P(t + w, u, -1, -0.05), P(t + w, u, 1, -0.05), P(t, u, 1, -0.05), 0.08, 1, f, M.wood); }
  const mast = mulF(f, frame([0.2, 0.2, 0], [0.12 * s, 0, -0.1]));
  C.tube([[0, 0, 0, 0.24], [0, 2.5, 0, 0.22], [0.02, 5.1, 0, 0.18], [0.05, 5.5, 0.03, 0.1]], 7, mast, M.timber, { gnarl: 0.06, soft: 0 });
  const yard = mulF(mast, frame([0, 4.5, 0.05], [0.25, 0.35, 0.16 * s])); C.tube([[0, 0, -2.7, 0.07], [0, 0, 0, 0.12], [0, 0, 2.7, 0.07]], 5, yard, M.timber, { gnarl: 0.06, soft: 0 });
  { const rows = [], w = 9; for (let j = 0; j <= 5; j++) { const r = []; for (let i = 0; i <= w; i++) { const u = i / w, z = mix(-2.5, 2.5, u), len = 2.9 * (0.45 + 0.55 * Math.abs(Math.sin(u * 7.3 + C.seed))) * (u > 0.55 && u < 0.7 ? 0.35 : 1); r.push([-0.1 - Math.sin(j / 5 * PI * 0.7) * 0.55, -j / 5 * len, z * (1 - j * 0.03)]); } rows.push(r); } C.sheet(rows, yard, M.sail, { sway: (j) => j * 0.35 }); }
  for (const z of [-1, 1]) C.tube([[0.03, 5.2, 0, 0.025], onLocal(mast, onF(f, P(0.18, 1, z)), 0.025)], 3, mast, M.timber, { gnarl: 0 });
  // around her: spars, boards, stones in the sand
  for (let i = 0; i < 9; i++) { const x = R.in(-5, 5), z = s * R.in(2.3, 4), l = R.in(0.7, 1.7); if (!C.open(x, z)) C.stone(chip(slab(l, 0.09, 0.26), [1, 0, R.in(-1, 1)], l * 0.42), frame([x, G(x, z) + 0.04, z], [R.in(-0.15, 0.15), R() * 6, R.in(-0.12, 0.12)]), M.wood); }
  { const x = -2.5, z = 3.1 * s; C.tube([[x - 1.8, G(x - 1.8, z) + 0.1, z, 0.09], [x + 1.6, G(x + 1.6, z + 0.6) + 0.22, z + 0.6, 0.13]], 5, frame(), M.timber, { gnarl: 0.08 }); }
  rubble(C, M.rock, G, 7, 5.4, 7, 0, 6.28, 0.25, 0.6);
  return { perch: [onF(mast, [0.05, 5.6, 0]), onF(f, [L + 0.3, 6.65, 0])] };
}
function onLocal(f, p, r) { const x = p[0] - f[3], y = p[1] - f[7], z = p[2] - f[11]; return [f[0] * x + f[4] * y + f[8] * z, f[1] * x + f[5] * y + f[9] * z, f[2] * x + f[6] * y + f[10] * z, r]; }
export const SHIPS = [ship];
