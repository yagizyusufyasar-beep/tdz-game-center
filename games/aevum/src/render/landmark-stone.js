// Aevum - what people left behind: ruins, rings of standing stones, shrines at a spring (see landmark-kit.js)
import { mix, clamp, frame, mulF, onF, noise3, sculpt, join, wear, egg, stoneBlock, boulder, slab, drum, chip, bevel, faceNormal } from './landmark-kit.js';
import { face, openHand, rubble } from './landmark-statue.js';
import { banner, brazier, fire, sparks } from './landmark-danger.js';

const PI = Math.PI, TAU = PI * 2;
const block = (C, m, w, h, d, f, o) => C.stone(stoneBlock(w, h, d, C.rng, o), f, m);
// a column of drums; full = 0..1 how much still stands (1: with its capital). Returns the height of its top
function column(C, m, f, r, h, full, sides = 9) {
  const R = C.rng, n = 4, dh = h / n;
  C.stone(bevel(slab(r * 2.7, 0.24, r * 2.7), 0.04, R), f, m); C.stone(bevel(drum(r * 1.3, r * 1.14, 0.2, sides), 0.04, R, 0.6), mulF(f, frame([0, 0.24, 0])), m);
  let y = 0.44;
  for (let i = 0; i < n; i++) {
    const a = i / n, k0 = r * (1 - 0.18 * a ** 1.5), k1 = r * (1 - 0.18 * ((i + 1) / n) ** 1.5), left = full * n - i; if (left <= 0.12) break;
    let F = bevel(drum(k0, k1, dh, sides, R() * 0.2), 0.035, R, 0.6);
    if (left < 1) { const t = R() * TAU; F = chip(F, [Math.cos(t) * 0.6, 1, Math.sin(t) * 0.6], dh * Math.max(0.3, left) * 0.86, 1); F = chip(F, [-Math.cos(t + 0.8) * 0.9, 1, -Math.sin(t + 0.8) * 0.9], dh * Math.max(0.35, left) * 0.95, 1); }
    else if (R() < 0.4) { const t = R() * TAU; F = chip(F, [Math.cos(t), 0.5, Math.sin(t)], k1 * 0.95 + dh * 0.42, 1); }
    C.stone(F, mulF(f, frame([R.in(-0.02, 0.02), y, R.in(-0.02, 0.02)], [0, R() * 0.4, 0])), m); y += dh; if (left < 1) return y;
  }
  if (full < 1) return y;
  C.stone(bevel(drum(r * 0.84, r * 1.3, 0.26, sides), 0.03, R, 0.6), mulF(f, frame([0, y, 0])), m); C.stone(bevel(slab(r * 2.7, 0.2, r * 2.7), 0.04, R), mulF(f, frame([0, y + 0.26, 0])), m);
  return y + 0.46;
}
// a fallen column: its drums in a row where it came down
function fallenColumn(C, m, G, x, z, turn, r, n, len) { const R = C.rng, dx = Math.sin(turn), dz = Math.cos(turn); let d = 0; for (let i = 0; i < n; i++) { const X = x + dx * d + R.in(-0.12, 0.12), Z = z + dz * d + R.in(-0.12, 0.12), k = r * (1 - 0.06 * i); if (!C.open(X, Z)) C.stone(chip(bevel(drum(k, k * 0.95, len, 9), 0.035, R, 0.6), [R.in(-1, 1), 0.6, R.in(-1, 1)], k * 0.9 + len * 0.3, 1), mulF(frame([X, G(X, Z) + k * 0.62, Z], [0, turn + R.in(-0.22, 0.22), 0]), frame([0, 0, 0], [PI / 2, 0, 0])), m); d += len + R.in(0.05, 0.5); } }
// ivy: a creeper of small leaves down a face
function ivy(C, m, f, len, w, n) { const R = C.rng; for (let i = 0; i < n; i++) { const t = R(), x = R.in(-w, w) * (1 - t * 0.6), y = -t * len, s = R.in(0.15, 0.27) * (1.15 - t * 0.5), a = R.in(-0.7, 0.7), p = [x, y, R.in(0.02, 0.1)]; C.leaf(onF(f, p), [f[2] * 0.7 - f[1] * 0.8 + f[0] * a, f[6] * 0.7 - f[5] * 0.8 + f[4] * a, f[10] * 0.7 - f[9] * 0.8 + f[8] * a], s, m); } }
// thin lines cut into the largest flat face that looks along dir; pattern: lists of [u, v] in 0..1 of the face
function carve(C, m, F, f, dir, lines, w) {
  let best = null, score = 0;
  for (const q of F) { if (q.e) continue; const v = q.v.map((p) => onF(f, p)), n = faceNormal(v), k = n[0] * dir[0] + n[1] * dir[1] + n[2] * dir[2]; if (k < 0.6) continue; let ar = 0; for (let i = 1; i + 1 < v.length; i++) { const a = v[i].map((c, j) => c - v[0][j]), b = v[i + 1].map((c, j) => c - v[0][j]); ar += Math.hypot(a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]); } if (ar * k > score) { score = ar * k; best = { v, n }; } }
  if (!best) return;
  const { v, n } = best, c = [0, 1, 2].map((k) => v.reduce((s, p) => s + p[k], 0) / v.length), l = Math.hypot(n[2], n[0]) || 1, ux = [n[2] / l, 0, -n[0] / l], uy = [n[1] * ux[2] - n[2] * ux[1], n[2] * ux[0] - n[0] * ux[2], n[0] * ux[1] - n[1] * ux[0]], P = (a, b) => [0, 1, 2].map((k) => c[k] + ux[k] * a + uy[k] * b + n[k] * 0.012);
  for (const L of lines) for (let i = 0; i + 1 < L.length; i++) { const [a, b] = [L[i], L[i + 1]], dx = b[0] - a[0], dy = b[1] - a[1], q = Math.hypot(dx, dy) || 1, ox = -dy / q * w, oy = dx / q * w; C.quad(P(a[0] - ox, a[1] - oy), P(b[0] - ox, b[1] - oy), P(b[0] + ox, b[1] + oy), P(a[0] + ox, a[1] + oy), n, m); }
}
const spiral = (r, turns, x = 0, y = 0, s = 1) => { const o = []; for (let i = 0; i <= turns * 10; i++) { const a = i / 10 * TAU * s, k = r * (1 - i / (turns * 10) * 0.88); o.push([x + Math.cos(a) * k, y + Math.sin(a) * k]); } return o; };
const waves = (w, y) => { const o = []; for (let i = 0; i <= 8; i++) o.push([mix(-w, w, i / 8), y + (i % 2 ? 0.09 : -0.09)]); return o; };

// steps and a floor of coloured stones in rings
function roundFloor(C, M, r, rings, gone) {
  const R = C.rng, dr = (r - 0.55) / rings;
  C.stone(bevel(drum(0.5, 0.5, 0.08, 10), 0.02, R, 0.6), frame([0, 0, 0]), M.tiles[3]);
  for (let k = 0; k < rings; k++) { const r0 = 0.55 + k * dr, r1 = r0 + dr - 0.05, n = 8 + k * 6; for (let i = 0; i < n; i++) { const a0 = i / n * TAU, a1 = (i + 1) / n * TAU - 0.05 / r1, mx = Math.sin((a0 + a1) / 2) * r1, mz = Math.cos((a0 + a1) / 2) * r1; if (noise3(mx * 0.9, 4, mz * 0.9 + C.seed) < gone) continue; const m = k === rings - 1 ? M.tiles[1] : k % 2 ? M.tiles[i % 2 ? 0 : 1] : M.tiles[i % 3 ? 2 : 3], y = 0.05 + R() * 0.025, P = (r, a) => [Math.sin(a) * r, y, Math.cos(a) * r]; C.quad(P(r0, a0), P(r1, a0), P(r1, a1), P(r0, a1), [R.in(-0.05, 0.05), 1, R.in(-0.05, 0.05)], m); } }
}

// 0: the round temple: three steps, a mosaic, a ring of columns that still carries a piece of its crown
function tholos(C, M, G, o) {
  const R = C.rng, S = M.marble, n = o.low ? 9 : 11, open = 0.25 + o.side * 0.3, H = 3.7;
  for (let k = 0; k < 3; k++) { const r = 5.1 - k * 0.5, N = 18; for (let i = 0; i < N; i++) { const a = (i + 0.5) / N * TAU, near = Math.cos(a - open - 0.9); if (near > 0.93 && R() < 0.8 - k * 0.2) continue; const w = 2 * r * Math.tan(PI / N) - 0.03; block(C, S, w, 0.38 + (k ? 0 : 1.6), k === 2 ? 1.5 : 1, mulF(frame([0, k * 0.34 - (k ? 0.04 : 1.6), 0], [0, a, 0]), frame([0, 0, r - (k === 2 ? 0.75 : 0.5)], [R.in(-0.02, 0.02), 0, R.in(-0.015, 0.015)])), { chips: R() < 0.35 ? 1 : 0, bevel: 0.045 }); } }
  C.stone(drum(3.35, 3.35, 1.5, 18), frame([0, -0.54, 0]), M.earth);
  const top = []; roundFloorAt(C, M, 0.97, 3.1, o.low ? 3 : 4, 0.3);
  for (let i = 0; i < n; i++) {
    const a = i / n * TAU + PI, d = Math.cos(a - PI - 0.35 * o.side), stand = d > 0.1 ? 1 : d > -0.45 ? R.in(0.5, 0.8) : R.in(0.12, 0.42), f = mulF(frame([0, 0.98, 0], [0, a, 0]), frame([0, 0, 3.75], [stand < 1 ? R.in(-0.03, 0.03) : 0, 0, stand < 1 ? R.in(-0.03, 0.03) : 0]));
    top.push(stand === 1 ? a : null); column(C, S, f, 0.36, H, stand); if (R() < 0.6) ivy(C, M.ivy, mulF(f, frame([0, R.in(0.6, 1) * H * stand, 0.34])), R.in(1, 2.2), 0.22, o.low ? 8 : 26);
  }
  for (let i = 0; i < n; i++) { const a = top[i], b = top[(i + 1) % n]; if (a === null || b === null) continue; const m = a + TAU / n / 2, w = 2 * 3.75 * Math.sin(PI / n), c = 3.75 * Math.cos(PI / n), f = mulF(frame([0, 0.98 + H + 0.9, 0], [0, m, 0]), frame([0, 0, c])); block(C, S, w + 0.12, 0.5, 0.85, f, { chips: 1, bevel: 0.05 }); block(C, S, w + 0.5, 0.26, 1.2, mulF(f, frame([0, 0.5, 0.05], [R.in(-0.02, 0.02), 0, 0])), { chips: 2, bevel: 0.05 }); if (R() < 0.75) block(C, S, w * 0.62, 0.55, 0.7, mulF(f, frame([R.in(-0.2, 0.2), 0.76, -0.05], [0, R.in(-0.1, 0.1), 0])), { chips: 3 }); ivy(C, M.ivy, mulF(f, frame([R.in(-0.5, 0.5), 0.5, 0.62])), 1.5, 0.5, o.low ? 8 : 30); }
  // the altar bowl in the middle
  C.stone(bevel(drum(0.42, 0.3, 0.8, 8), 0.04, R, 0.6), frame([0, 1.0, 0]), S); C.stone(bevel(drum(0.35, 0.78, 0.32, 10), 0.04, R, 0.6), frame([0, 1.78, 0]), S); C.stone(drum(0.62, 0.62, 0.02, 10), frame([0, 2.1, 0]), M.water);
  fallenColumn(C, S, G, 3.6 * o.side, 4.0, 1.1 * o.side, 0.36, 4, 0.9); rubble(C, S, G, 9, 5.2, 6.4, -1.3, 1.6, 0.18, 0.42);
  let lights, embers; if (o.K.danger) {
    lights = [fire(C, M, [0, 2.1, 0], 1.5)]; embers = [sparks([0, 2.3, 0], 0.35, 5, 12)];
    for (let i = 0; i < n; i++) { const a = top[i], b = top[(i + 1) % n]; if (a === null || b === null || i % 2) continue; const m = a + PI / n; banner(C, M, onF(frame([0, 0.98 + H + 0.86, 0], [0, m, 0]), [0, 0, 3.75 * Math.cos(PI / n) + 0.1]), 0.95, 2.6, m); }
  }
  return { lights, embers, perch: [onF(frame([0, 6.3, 0], [0, PI, 0]), [0, 0, 3.7])], leaves: 0 };
}
function roundFloorAt(C, M, y, r, rings, gone) { const at = C.p.length; roundFloor(C, M, r, rings, gone); for (let i = at + 1; i < C.p.length; i += 3) C.p[i] += y; }

// 1: the arcade: what is left of an aqueduct striding over the land, two storeys and then less and less
function arcade(C, M, G, o) {
  const R = C.rng, S = M.stone, s = o.side, bay = 3.3, D = 1.25, X = (i) => (i - 1.5) * bay * s, ph = [3.1, 3.1, 3.1, 2.2], rad = 1.12, n = 9;
  const pier = (x, y0, h, w, d, from) => { let y = y0; while (y < h - 0.05) { const k = Math.min(R.in(0.5, 0.68), h - y); if (R() < 0.5) block(C, S, w, k - 0.02, d, frame([x, y, 0], [0, R.in(-0.02, 0.02), 0]), { chips: R() < 0.4 ? 1 : 0, bevel: 0.05 }); else { const c = R.in(0.35, 0.65); for (const [a, b] of [[-0.5, c - 0.5], [c - 0.5, 0.5]]) block(C, S, (b - a) * w - 0.03, k - 0.02, d, frame([x + (a + b) / 2 * w, y, 0], [0, R.in(-0.02, 0.02), 0]), { chips: R() < 0.3 ? 1 : 0, bevel: 0.05 }); } y += k; } };
  const arch = (x, y, r, d, keep) => { for (let i = 0; i < n; i++) { const t = (i + 0.5) / n; if (!keep(t)) continue; const a = (t - 0.5) * PI, w = 2 * (r + 0.3) * Math.tan(PI / n / 2); let F = slab(w * 1.12, 0.62, d); F = chip(F, [1, -Math.tan(PI / n / 2) * 1, 0], w * 0.5 * r / (r + 0.3)); F = chip(F, [-1, -Math.tan(PI / n / 2) * 1, 0], w * 0.5 * r / (r + 0.3)); C.stone(bevel(F, 0.045, R), mulF(frame([x, y, 0], [0, 0, -a]), frame([0, r, 0])), S); } };
  for (let i = 0; i < 4; i++) { const x = X(i), g = G(x, 0); block(C, S, 1.5, 2.6, D + 0.45, frame([x, g - 2.2, 0]), { bevel: 0.07 }); pier(x, g + 0.4, ph[i], 1.02, D); if (i < 3) block(C, S, 1.3, 0.24, D + 0.24, frame([x, ph[i], 0]), { bevel: 0.05 }); else rubbleAt(C, S, x, ph[i], 0.4); }
  for (let i = 0; i < 3; i++) arch((X(i) + X(i + 1)) / 2, 3.34, rad, D, (t) => i < 2 || (s > 0 ? t < 0.46 : t > 0.54));
  // the wall over the arches, cut into courses, and the second storey over the first two bays
  const wall = (y, h, x0, x1, hole) => { let x = x0; while (x < x1 - 0.1) { const w = Math.min(R.in(0.7, 1.15), x1 - x); const c = x + w / 2; if (!hole(c, y, w)) block(C, S, w - 0.03, h - 0.02, D * 0.96, frame([c * s, y, 0], [0, R.in(-0.015, 0.015), 0]), { chips: R() < 0.35 ? 1 : 0, bevel: 0.05 }); x += w; } };
  const a0 = -1.5 * bay, crest = (c) => 7.9 - Math.max(0, c - (a0 + bay * 1.2)) * 1.35 + noise3(c, C.seed, 1) * 0.6;
  for (let k = 0; k < 4; k++) { const y = 3.34 + k * 0.52; wall(y, 0.52, a0 - 0.5, a0 + bay * 2.6, (c) => { for (let i = 0; i < 3; i++) { const q = a0 + bay * (i + 0.5); if (Math.hypot(c - q, y + 0.26 - 3.34) < rad + 0.72) return true; } return y + 0.5 > crest(c) + 0.5; }); }
  block(C, S, bay * 1.9, 0.26, D + 0.32, frame([(a0 + bay * 0.72) * s, 5.42, 0]), { bevel: 0.05 });
  for (const [i, h] of [[0, 7.0], [0.62, 6.9], [1.24, 6.4], [1.86, 6.0]]) pier((a0 + bay * i + 0.02) * s, 5.68, h, 0.62, D * 0.8);
  for (const i of [0, 1]) arch((a0 + bay * (0.31 + 0.62 * i)) * s, 6.98, 0.62, D * 0.78, (t) => i === 0 || (s > 0 ? t < 0.4 : t > 0.6));
  wall(7.9, 0.42, a0 - 0.4, a0 + bay * 0.75, () => false);
  for (let i = 0; i < 7; i++) ivy(C, M.ivy, frame([R.in(a0 - 0.4, a0 + bay * 2) * s, R.in(3.6, 5.6), D / 2 + 0.03]), R.in(1.2, 3), 0.42, o.low ? 10 : 42);
  for (let i = 0; i < 10; i++) { const x = (a0 + bay * R.in(2.1, 3.5)) * s, z = R.in(-1.9, 2.3), w = R.in(0.45, 0.95); if (!C.open(x, z)) block(C, S, w, w * 0.6, w * 0.7, frame([x, G(x, z) - 0.12, z], [R.in(-0.3, 0.3), R() * 6, R.in(-0.35, 0.35)]), { chips: 2 }); }
  let lights, embers; if (o.K.danger) {
    for (const [q, w, h] of [[0.5, 1.05, 3.1], [1.5, 0.95, 2.5]]) banner(C, M, [(a0 + bay * q) * s, 5.3, D / 2 + 0.14], w, h);
    lights = [0, 1].map((i) => { const x = (a0 + bay * (i + 0.5)) * s, z = 1.15; return brazier(C, M, [x + 0.62, G(x, z) - 0.05, z], 0.95); }).slice(0, 2); embers = lights.map((p) => sparks(p, 0.2, 3.4, 6));
  }
  return { lights, embers, perch: [[(a0 + bay * 0.3) * s, 8.4, 0], [(a0 + bay * 1.9) * s, 5.7, 0]] };
}
function rubbleAt(C, m, x, y, s) { const R = C.rng; C.stone(boulder(s * 1.4, s * 0.8, s * 1.3, R, { n: 9 }), frame([x, y, 0], [0, R() * 6, 0]), m); }

// 2: the forgotten temple: a stepped platform, the front with half its gable, walls down to the knee
function temple(C, M, G, o) {
  const R = C.rng, S = M.marble, s = o.side, W = 8.4, D = 6, H = 3.6, y0 = 0.96;
  for (let k = 0; k < 3; k++) { const w = W + 1.6 - k * 0.8, d = D + 1.6 - k * 0.8, h = k ? 0.34 : 2.3, y = k * 0.32 - (k ? 0 : 1.98); for (const [z, a] of [[d / 2 - 0.45, 0], [-d / 2 + 0.45, 0]]) for (let x = -w / 2; x < w / 2 - 0.2;) { const l = Math.min(R.in(1.1, 1.7), w / 2 - x); block(C, S, l - 0.02, h, 0.9, frame([x + l / 2, y, z], [0, 0, R.in(-0.012, 0.012)]), { chips: R() < 0.35 ? 1 : 0, bevel: 0.05 }); x += l; } for (const x of [-w / 2 + 0.45, w / 2 - 0.45]) for (let z = -d / 2 + 0.9; z < d / 2 - 1;) { const l = Math.min(R.in(1.1, 1.6), d / 2 - 0.9 - z); block(C, S, 0.9, h, l - 0.02, frame([x, y, z + l / 2]), { chips: R() < 0.35 ? 1 : 0, bevel: 0.05 }); z += l; } }
  C.stone(slab(W - 1.4, 1.4, D - 1.4), frame([0, -0.5, 0]), M.earth);
  for (let i = 0; i < 9; i++) for (let j = 0; j < 6; j++) { const x = (i - 4) * 0.8, z = (j - 2.5) * 0.8; if (noise3(x * 0.7, C.seed, z * 0.7) < 0.36) continue; const edge = i === 0 || i === 8 || j === 0 || j === 5, y = y0 - 0.02 + R() * 0.03; C.quad([x - 0.38, y, z - 0.38], [x - 0.38, y, z + 0.38], [x + 0.38, y, z + 0.38], [x + 0.38, y, z - 0.38], [R.in(-0.04, 0.04), 1, R.in(-0.04, 0.04)], edge ? M.tiles[1] : (i + j) % 2 ? M.tiles[0] : (i === 4 ? M.tiles[3] : M.tiles[2])); }
  // the gable stands at the back, so the floor and whoever walks behind stay in view; stumps in front
  const bx = [-3.6, -1.2, 1.2, 3.6], zb = -2.4, t = y0 + H + 0.9;
  bx.forEach((x, i) => { const f = frame([x * s, y0, zb]); column(C, S, f, 0.42, H, i < 3 ? 1 : 0.55); if (i !== 1) ivy(C, M.ivy, mulF(f, frame([0, H * (i < 3 ? 0.95 : 0.5), 0.4])), 2, 0.26, o.low ? 8 : 28); });
  for (const [x, h] of [[-3.6, 0.72], [3.6, 0.3]]) for (const z of [0, 2.4]) column(C, S, frame([x * s, y0, z], [0, 0, R.in(-0.03, 0.03)]), 0.42, H, z ? h * 0.5 : h);
  for (const x of [-1.2, 1.2]) column(C, S, frame([x * s, y0, 2.4]), 0.42, H, R.in(0.12, 0.3));
  for (let i = 0; i < 2; i++) { block(C, S, 2.42, 0.52, 0.95, frame([(bx[i] + 1.2) * s, t, zb]), { chips: 1 }); block(C, S, 2.5, 0.24, 1.25, frame([(bx[i] + 1.2) * s, t + 0.52, zb]), { chips: 1 }); }
  { let F = slab(4.6, 1.75, 0.62).map((q) => q); F = chip(F, [-s * 0.42, 1, 0], 1.12 * 0.92); F = chip(F, [s * 1, 0.75, 0], 1.75); F = chip(F, [s * 0.7, 1, 0.1], 1.72, 1); C.stone(bevel(F, 0.06, R), frame([-1.75 * s, t + 0.76, zb]), S); block(C, S, 4.1, 0.24, 1.2, frame([-1.95 * s, t + 1.62, zb], [0, 0, 0.42 * s]), { chips: 1 }); }
  C.mesh(sculpt(face({ beard: true }), [-1.4, -2.6, -1.4], [1.4, 1.5, 1.5], o.low ? 0.16 : 0.11, o.low ? 300 : 700, 0.2), frame([-1.3 * s, t + 1.45, zb + 0.24], [0, 0, 0], 0.36), S);
  for (let k = 0; k < 3; k++) for (let i = 0; i < 6 - k * 2; i++) { const x = (-2.6 + i * 1.02) * s; if (k && R() < 0.3) continue; block(C, S, 1.0, 0.5, 0.55, frame([x, y0 + k * 0.5, -1.35], [0, R.in(-0.03, 0.03), 0]), { chips: 1, bevel: 0.05 }); }
  fallenColumn(C, S, G, 1.6 * s, 4.7, 1.35 * s, 0.42, 4, 0.92); rubble(C, S, G, 8, 5.2, 6.2, -1.2, 1.2, 0.2, 0.42);
  let lights, embers; if (o.K.danger) {
    for (const x of [-2.4, 0]) banner(C, M, [x * s, t - 0.02, zb + 0.52], 1.05, 3.0);
    lights = [brazier(C, M, [-1.9 * s, y0, 0.4], 1.05), brazier(C, M, [1.5 * s, y0, 0.4], 1.05)]; embers = lights.map((p) => sparks(p, 0.25, 4, 7));
  }
  return { lights, embers, perch: [[-2 * s, t + 2.6, zb], [3.6 * s, 3.4, zb]] };
}
export const RUINS = [tholos, arcade, temple];

function menhir(C, m, h, w, d, f, o = {}) { const R = C.rng; let F = slab(w, h + 1.4, d); for (const [sx, sz, k] of [[1, 0, w / 2], [-1, 0, w / 2], [0, 1, d / 2], [0, -1, d / 2]]) F = chip(F, [sx, R.in(0.03, 0.11), sz], k * R.in(0.96, 1.06) + 0.06); if (!o.flat) { F = chip(F, [R.in(-0.35, 0.35), 1, R.in(-0.3, 0.3)], (h + 1.4) * 0.93); const q = R() < 0.5 ? 0.6 : -0.6; F = chip(F, [q, 1, R.in(-0.3, 0.3)], ((h + 1.4) * 0.97 + w * 0.12) / 1.18); } for (let i = 0; i < 2; i++) F = chip(F, [R.in(-1, 1), R.in(-0.04, 0.08), R() < 0.5 ? 0.8 : -0.8], Math.hypot(w, d) * 0.4 + h * 0.03); F = bevel(F, Math.min(w, d) * 0.075, R, 0.96); const g = mulF(f, frame([0, -1.4, 0])); C.stone(F, g, m); return [F, g]; }
const marksFor = (R, h) => { const k = (R() * 4) | 0, u = h * 0.16; return k === 0 ? [spiral(0.3, 2.6, 0, u), waves(0.3, u - 0.62), waves(0.3, u - 0.85)] : k === 1 ? [spiral(0.2, 2, -0.17, u + 0.1), spiral(0.2, 2, 0.2, u - 0.32, -1)] : k === 2 ? [spiral(0.3, 1, 0, u), spiral(0.17, 1, 0, u), [[0, u - 0.3], [0, u - 1.1]], [[-0.22, u - 0.62], [0.22, u - 0.62]], [[-0.16, u - 0.86], [0.16, u - 0.86]]] : [waves(0.32, u + 0.3), waves(0.32, u + 0.06), spiral(0.27, 2.2, 0, u - 0.45)]; };

// 0: the ring: standing stones, two gates with lintels, a carved table in the middle
function ring(C, M, G, o) {
  const R = C.rng, S = M.menhir, r = clamp(o.fit || 4.8, 3.3, 4.9), n = r > 4.2 ? 12 : 10, gates = [n / 2 - 1, o.side > 0 ? n - 4 : 2];
  const pose = (a, rr, lean) => { const x = Math.sin(a) * rr, z = Math.cos(a) * rr; return mulF(frame([x, G(x, z), z], [0, a, 0]), frame([0, 0, 0], [R.in(-lean, lean), 0, R.in(-lean, lean)])); };
  for (let i = 0; i < n; i++) {
    const a = (i + 0.5) / n * TAU, gate = gates.some((g) => g === i || g + 1 === i), front = Math.cos(a) > 0.55;
    if (gate) { const f = pose(a, r, 0.01), q = menhir(C, S, 3.1, 1.15, 0.8, f, { flat: true }); for (const d of [1, -1]) carve(C, M.groove, q[0], q[1], [f[2] * d, 0, f[10] * d], marksFor(R, 3.1), 0.035); continue; }
    if (front && R() < 0.4) { const x = Math.sin(a) * (r + 0.3), z = Math.cos(a) * (r + 0.3); if (C.open(x, z)) continue; const f = mulF(frame([x, G(x, z) + 0.3, z], [0, a + R.in(-0.5, 0.5), 0]), frame([0, 0, 0.9], [-PI / 2 + 0.12, 0, 0])), q = menhir(C, S, 2.0, 1.1, 0.65, mulF(f, frame([0, 0.4, 0]))); carve(C, M.groove, q[0], q[1], [0, 1, 0], [spiral(0.3, 2.4, 0, 0.3)], 0.035); continue; }
    const h = front ? R.in(1.0, 1.7) : R.in(2.1, 3.0), f = pose(a, r + R.in(-0.15, 0.15), 0.08), q = menhir(C, S, h, R.in(0.9, 1.25), R.in(0.6, 0.8), f); if (h > 1.4) for (const d of [1, -1]) carve(C, M.groove, q[0], q[1], [f[2] * d, 0, f[10] * d], marksFor(R, h), 0.035);
  }
  for (const g of gates) { const a = (g + 1) / n * TAU, c = r * Math.cos(PI / n), x = Math.sin(a) * c, z = Math.cos(a) * c; block(C, S, r * 0.52 + 1.25, 0.62, 0.9, frame([x, G(x, z) + 3.0, z], [0, a, R.in(-0.015, 0.015)]), { chips: 3, bevel: 0.07 }); }
  { const q = stoneBlock(2.1, 0.5, 1.5, R, { chips: 3, bevel: 0.08 }), y = G(0, 0), f = frame([0, y + 0.55, 0], [0.03, 0.4, 0.04]); for (const x of [-0.6, 0.65]) block(C, S, 0.5, 1.2, 1.0, frame([x, y - 0.6, x * 0.4], [0, 0.4, 0])); C.stone(q, f, S); carve(C, M.groove, q, f, [0, 1, 0], [spiral(0.52, 3.4), spiral(0.62, 1)], 0.035); }
  rubble(C, M.rock, G, 8, r + 0.6, r + 1.5, 0, 6.28, 0.15, 0.35);
  return { perch: [[0, G(0, 0) + 3.75, -r * 0.97]] };
}
// 1: the giant's table: a mighty cap stone on its bearers, and the row of stones that leads up to it
function dolmen(C, M, G, o) {
  const R = C.rng, S = M.menhir, s = o.side, g = G(0, -1);
  for (const [x, z, h] of [[-1.7, 0, 2.5], [1.6, 0.2, 2.35], [-1.1, -2.2, 2.6], [1.3, -2.1, 2.5]]) { const f = frame([x, g, z], [R.in(-0.04, 0.04), x * 0.4 + 0.2, -x * 0.05]), q = menhir(C, S, h, 1.15, 0.85, f, { flat: true }); if (z > -1) carve(C, M.groove, q[0], q[1], [0, 0, 1], marksFor(R, h), 0.035); }
  let F = boulder(3.1, 0.85, 2.4, R, { n: 22, bevel: 0.08 }); F = chip(F, [0.02, -1, 0.03], 0.42); const cap = frame([0, g + 2.9, -1.0], [0.07, 0.3, 0.05 * s]); C.stone(F, cap, S); carve(C, M.groove, F, cap, [0, 0.8, 0.5], [spiral(0.6, 3.4)], 0.045);
  for (let i = 0; i < 7; i++) for (const side of [-1, 1]) { const t = i / 6, a = s * (0.5 - t * 0.7), d = 2.4 + i * 0.72, x = Math.sin(a) * d + side * (1.35 - t * 0.1) * Math.cos(a), z = Math.cos(a) * d - side * 1.35 * Math.sin(a), h = mix(1.7, 0.65, t) * R.in(0.85, 1.15); if (R() < 0.12 || C.open(x, z)) continue; const q = menhir(C, S, h, R.in(0.55, 0.8), R.in(0.4, 0.55), frame([x, G(x, z), z], [R.in(-0.1, 0.1), R() * 6, R.in(-0.1, 0.1)])); if (h > 1.2) carve(C, M.groove, q[0], q[1], [0, 0, 1], [spiral(0.2, 2, 0, 0.1)], 0.03); }
  for (let i = 0; i < 3; i++) { const a = 2.2 + i * 0.95, x = Math.sin(a) * 4, z = Math.cos(a) * 4 - 0.5; menhir(C, S, R.in(2.2, 3.4), 1, 0.7, frame([x, G(x, z), z], [R.in(-0.08, 0.08), a, R.in(-0.1, 0.1)])); }
  rubble(C, M.rock, G, 9, 3.2, 5, 1.6, 5.2, 0.2, 0.5);
  return { perch: [[0.4, g + 3.9, -1]] };
}
export const CIRCLES = [ring, dolmen];

const lamp = (C, M, p, s = 1) => { const R = C.rng; C.stone(bevel(drum(0.16 * s, 0.13 * s, 0.1 * s, 6), 0.012, R, 0.6), frame(p), M.bronze); C.stone(drum(0.075 * s, 0.09 * s, 0.2 * s, 6), frame([p[0], p[1] + 0.1 * s, p[2]]), M.glow); C.stone(drum(0.15 * s, 0.02 * s, 0.12 * s, 6), frame([p[0], p[1] + 0.3 * s, p[2]]), M.bronze); return [p[0], p[1] + 0.2 * s, p[2]]; };
// worn steps in rings round a spring
function paving(C, M, r, n) { const R = C.rng; for (let k = 0; k < 2; k++) { const q = r + (k ? 0 : 0.62), N = n + (k ? 0 : 3); for (let i = 0; i < N; i++) { const a = (i + 0.5 * k) / N * TAU, w = 2 * q * Math.tan(PI / N); if (!k && noise3(i * 0.7, C.seed, 2) < 0.3) continue; block(C, M.pave, w - 0.03, k ? 0.4 : 1.4, 1.5, mulF(frame([0, k ? -0.2 : -1.32, 0], [0, a, 0]), frame([0, R.in(-0.02, 0.02), q - 0.75], [R.in(-0.015, 0.015), 0, R.in(-0.02, 0.02)])), { chips: R() < 0.4 ? 1 : 0, bevel: 0.045 }); } } C.stone(drum(r - 1.3, r - 1.3, 2, 14), frame([0, -1.86, 0]), M.rock); }
function basin(C, m, M, r, h, y, n, from = 0, to = TAU) { const R = C.rng; for (let i = 0; i < n; i++) { const a = mix(from, to, (i + 0.5) / n), w = 2 * r * Math.tan((to - from) / n / 2); block(C, m, w - 0.02, h, 0.42, mulF(frame([0, y, 0], [0, a, 0]), frame([0, 0, r - 0.21])), { chips: R() < 0.4 ? 1 : 0, bevel: 0.05 }); } pool(C, M, 0, y + h - 0.16, 0, r - 0.3, 18); }
// still water: deeper in the middle, light at the rim, a few rings running out
function pool(C, M, x, y, z, r, n, sx = 1, sz = 1) { const K = [[0, 0.5, 1], [0.5, 0.56, 0], [0.56, 0.78, 1], [0.78, 0.83, 0], [0.83, 1, 0]]; for (const [a, b, d] of K) for (let i = 0; i < n; i++) { const p = i / n * TAU, q = (i + 1) / n * TAU, P = (k, t) => [x + Math.sin(t) * k * r * sx, y, z + Math.cos(t) * k * r * sz]; C.quad(P(a, p), P(b, p), P(b, q), P(a, q), [0, 1, 0], d ? M.water : M.foam); } }

// 0: the spring: water from a stone face under an arch, a round basin, steps worn by visitors, lamps still lit
function spring(C, M, G, o) {
  const R = C.rng, S = M.stone, z0 = -1.7;
  paving(C, M, 3.3, 16);
  basin(C, S, M, 1.75, 0.55, 0.08, 12);
  for (let k = 0; k < 5; k++) { let x = -2.1; while (x < 2.05) { const w = Math.min(R.in(0.6, 1.05), 2.1 - x), c = x + w / 2; x += w; if (Math.abs(c) < 0.95 && k > 0 && k < 4) { continue; } if (k === 4 && Math.abs(c) > 1.55) continue; block(C, S, w - 0.02, 0.56, 0.8, frame([c, 0.08 + k * 0.56, z0 - 0.35], [0, R.in(-0.02, 0.02), 0]), { chips: k > 2 ? 2 : 1, bevel: 0.05 }); } }
  C.stone(slab(2.4, 2.3, 0.3), frame([0, 0.4, z0 - 0.6]), M.rock);
  for (const x of [-1.05, 1.05]) column(C, S, frame([x, 0.1, z0 + 0.3]), 0.2, 1.5, 1, 8);
  for (let i = 0; i < 9; i++) { const a = ((i + 0.5) / 9 - 0.5) * PI, w = 2 * 1.32 * Math.tan(PI / 18); let F = slab(w * 1.1, 0.44, 0.78); for (const q of [1, -1]) F = chip(F, [q, -Math.tan(PI / 18), 0], w * 0.5 * 1.0 / 1.32); C.stone(bevel(F, 0.04, R), mulF(frame([0, 2.5, z0 + 0.22], [0, 0, -a]), frame([0, 0.9, 0])), S); }
  C.mesh(sculpt(join(0.05, face({ beard: true }), egg(0, 0.2, -0.3, 1.4, 1.5, 0.7)), [-1.6, -2.6, -1.2], [1.6, 1.8, 1.5], o.low ? 0.15 : 0.09, o.low ? 400 : 1100, 0.2), frame([0, 1.95, z0 - 0.2], [0.1, 0, 0], 0.56), S);
  C.tube([[0, 1.7, z0 + 0.42, 0.07], [0, 1.55, z0 + 0.72, 0.075], [0, 1.1, z0 + 0.9, 0.08], [0, 0.4, z0 + 0.98, 0.12]], 5, frame(), M.water, { gnarl: 0.15 });
  const L = [lamp(C, M, [-1.55, 0.63, 0.85], 1.25), lamp(C, M, [1.62, 0.63, 0.7], 1.1), lamp(C, M, [-0.72, 0.16, 2.6], 1.2), lamp(C, M, [0.95, 0.16, 2.75], 1), lamp(C, M, [1.95, 0.16, 2.1], 1)];
  for (let i = 0; i < 6; i++) ivy(C, M.ivy, frame([R.in(-2, 2), R.in(1.9, 3.1), z0 + 0.1]), R.in(0.8, 1.8), 0.4, o.low ? 8 : 34);
  for (const x of [-2.75, 2.8]) C.stone(boulder(1.1, 1.2, 0.95, R, { n: 15 }), frame([x, 0.5, z0 - 0.5], [0, R() * 6, 0]), M.rock); rubble(C, M.rock, G, 8, 3.4, 4.3, 1.5, 4.8, 0.25, 0.6);
  return { lights: L, perch: [[0.2, 3.9, z0 + 0.2]] };
}
// 1: the spring of the hands: two hands of stone hold the water, it runs over into the pool below
function hands(C, M, G, o) {
  const R = C.rng, S = M.stone;
  paving(C, M, 3.6, 17);
  basin(C, S, M, 2.35, 0.5, 0.1, 15);
  const h = openHand([0.75, 0.7, 0.75, 0.9, 0.55]), k = 1.3;
  for (const s of [-1, 1]) C.mesh(sculpt(wear((x, y, z) => h(x * s, y, z), 0.02, 2.4, C.seed), [-1.4, -1.5, -0.6], [1.4, 2.6, 2], o.low ? 0.13 : 0.08, o.low ? 420 : 1200, 0.1), [0, s * 0.8 * k, -s * 0.6 * k, s * 0.12, 0, 0.6 * k, 0.8 * k, 1.05, s * k, 0, 0, 0], S);
  C.stone(boulder(0.95, 0.95, 0.85, R, { n: 14 }), frame([0, 0.55, 0]), M.rock); pool(C, M, 0, 2.02, 0, 0.62, 12, 1.5, 1);
  C.tube([[0, 2.0, 0.5, 0.1], [0.02, 1.9, 0.86, 0.12], [0, 1.2, 1.08, 0.13], [0, 0.42, 1.14, 0.2]], 6, frame(), M.water, { gnarl: 0.15 });
  const L = [0.7, 1.9, 3.3, 4.6, 5.6].map((a) => lamp(C, M, [Math.sin(a) * 2.95, 0.12, Math.cos(a) * 2.95], R.in(1, 1.35)));
  for (let i = 0; i < 5; i++) { const a = PI + (i - 2) * 0.62, x = Math.sin(a) * 3.7, z = Math.cos(a) * 3.7; menhir(C, M.menhir, 1.3 + (i === 2 ? 1.1 : R.in(0, 0.6)), 0.9, 0.6, frame([x, G(x, z), z], [0, a, R.in(-0.06, 0.06)])); }
  rubble(C, M.rock, G, 7, 3.9, 4.7, 1.5, 4.8, 0.2, 0.5);
  return { lights: L, perch: [[-0.6, 2.9, 1.2]] };
}
export const SHRINES = [spring, hands];
