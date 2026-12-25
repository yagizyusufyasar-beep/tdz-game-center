// Aevum - the bones of a beast from the first days: a spine, great ribs rising out of the ground, a horned skull on its
// side (see landmark-kit.js). Its long axis is x, the skull at the +x end.
import { clamp, mix, frame, mulF, onF, sculpt, join, cut, egg, limb, wear, sstep, drum } from './landmark-kit.js';
import { rubble } from './landmark-statue.js';

const PI = Math.PI;
const twin = (f) => (x, y, z) => f(x, y, Math.abs(z));   // both sides of the head

// the skull, snout towards +x, 0.9 behind the eyes to 2.4 at the nose
function skullField(seed) {
  const box = join(0.35, egg(-0.45, 0.16, 0, 0.95, 0.7, 0.74), limb([0.1, 0.12, 0], [1.75, -0.06, 0], 0.6, 0.36), egg(1.95, 0, 0, 0.5, 0.36, 0.42));
  const brow = twin(join(0.15, limb([0.55, 0.5, 0.42], [-0.35, 0.72, 0.62], 0.13, 0.2), limb([-0.35, 0.72, 0.62], [-1.05, 0.62, 0.6], 0.2, 0.17)));
  const cheek = twin(limb([0.7, -0.22, 0.5], [-0.95, -0.3, 0.76], 0.17, 0.24)), nose = limb([0.5, 0.52, 0], [1.9, 0.3, 0], 0.16, 0.12);
  let f = join(0.16, box, brow, cheek, nose);
  f = cut(f, twin(egg(0.02, 0.2, 0.82, 0.36, 0.3, 0.42)), 0.08);       // the eye
  f = cut(f, twin(egg(-0.8, 0.2, 0.86, 0.26, 0.26, 0.3)), 0.07);        // behind it
  f = cut(f, twin(egg(0.95, 0.12, 0.58, 0.36, 0.15, 0.24)), 0.07);      // before it
  f = cut(f, twin(egg(2.02, 0.2, 0.3, 0.2, 0.12, 0.17)), 0.05);         // the nostrils
  f = cut(f, egg(0.7, -0.62, 0, 1.7, 0.34, 0.34), 0.1);                 // the roof of the mouth
  return wear(f, 0.02, 2.4, seed);
}
const jawField = (seed) => wear(join(0.14, twin(join(0.12, limb([-0.75, 0, 0.62], [0.9, -0.2, 0.42], 0.2, 0.17), limb([0.9, -0.2, 0.42], [1.95, -0.12, 0.12], 0.17, 0.17), limb([-0.75, 0, 0.62], [-0.72, 0.36, 0.62], 0.17, 0.13))), egg(1.95, -0.12, 0, 0.3, 0.17, 0.26)), 0.015, 2.4, seed);

// the great horns, from the brow: swept back, wide like an aurochs', or tall and barely bent
const HORNS = [
  [[-0.75, 0.6, 0.42, 0.33], [-1.35, 0.98, 0.72, 0.29], [-2.0, 1.12, 1.05, 0.235], [-2.62, 1.38, 1.26, 0.17], [-3.0, 1.88, 1.3, 0.1], [-3.12, 2.4, 1.2, 0.025]],
  [[-0.72, 0.55, 0.42, 0.3], [-1.0, 0.8, 0.95, 0.27], [-1.12, 0.98, 1.55, 0.225], [-0.86, 1.12, 2.15, 0.17], [-0.28, 1.22, 2.55, 0.11], [0.42, 1.32, 2.68, 0.025]],
  [[-0.7, 0.6, 0.4, 0.32], [-1.35, 1.12, 0.56, 0.27], [-2.15, 1.42, 0.78, 0.21], [-3.0, 1.5, 1.04, 0.14], [-3.75, 1.36, 1.24, 0.03]],
];
function skull(C, M, F, o, wide, horn) {
  const R = C.rng, low = o.low, B = M.bone, tooth = (x, y, z, h, r, lean, f) => C.stone(drum(r, r * 0.12, h, 4, R()), mulF(f, frame([x, y, z], [lean, 0, 0])), M.horn, { noFloor: true });
  C.mesh(sculpt(skullField(C.seed), [-1.7, -1, -1.3], [2.7, 1.3, 1.3], low ? 0.16 : 0.09, low ? 520 : 1750, 0.2), F, B, { soft: 0.18 });
  const J = mulF(F, frame([-0.12, -0.62, 0], [0, 0, -0.3 - wide]));
  C.mesh(sculpt(jawField(C.seed), [-1.2, -0.6, -1], [2.5, 0.7, 1], low ? 0.15 : 0.09, low ? 220 : 560, 0.15), J, B, { soft: 0.18 });
  for (const s of [-1, 1]) {
    for (let i = 0; i < (low ? 4 : 7); i++) { const t = (i + 0.5) / (low ? 4 : 7), x = mix(0.35, 2.05, t), z = mix(0.46, 0.24, t) * s, big = i === (low ? 3 : 5) ? 1.7 : 1; if (R() < 0.12) continue; tooth(x, -0.2, z, R.in(0.24, 0.32) * big, 0.075 * (big > 1 ? 1.25 : 1), PI, F); if (!low) tooth(x - 0.1, -0.06 - 0.03 * t, mix(0.46, 0.2, t) * s, R.in(0.18, 0.26), 0.06, 0, J); }
    // a great horn, and a short one behind the cheek
    C.tube(HORNS[horn].map((p) => [p[0], p[1], p[2] * s, p[3]]), low ? 5 : 7, F, M.horn, { gnarl: 0.07, soft: 0.25 });
    C.tube([[-0.85, -0.2, 0.74 * s, 0.17], [-1.4, -0.24, 1.0 * s, 0.13], [-1.85, -0.08, 1.12 * s, 0.03]], 5, F, M.horn, { gnarl: 0.05, soft: 0.2 });
  }
  C.tube([[1.62, 0.28, 0, 0.17], [1.66, 0.62, 0, 0.11], [1.52, 0.95, 0, 0.02]], 5, F, M.horn, { gnarl: 0.04, soft: 0.2 });
}
// one joint of the spine, along x: the drum, its upright blade, the two wings
const joint = (tall) => join(0.1, limb([-0.2, 0, 0], [0.2, 0, 0], 0.27), limb([0.02, 0.1, 0], [-0.2, tall, 0], 0.13, 0.07), twin(limb([0, 0.05, 0.1], [-0.08, 0.14, 0.52], 0.12, 0.07)));

// how each lies. spine(t): [x, z, height over the ground], t 0 at the tail and 1 at the neck; ribs from t0 to t1
const LIE = [
  // on its back: the ribs stand open like the frame of a boat
  { spine: (t) => [mix(-6.7, 3.5, t), 0.95 * Math.sin(t * 3.3 - 0.25) - 0.7, 0.12 + 0.35 * sstep(0.88, 1, t)], n: 20, tall: 0.5, down: true, ribs: [0.3, 0.87, 8], a: 2.25, b: 2.3, from: 0.22, to: 2.5, head: [4.6, 0.78, 0.25, 0.3], roll: 0.98, turn: -0.34, horn: 0 },
  // on its belly: the back is an arched bridge, the ribs its pillars
  { spine: (t) => [mix(-6.6, 3.7, t), 0.8 * Math.sin(t * 4 + 0.6) - 0.35, 3.55 * Math.pow(Math.sin(PI * clamp((t - 0.13) / 0.92, 0, 1)), 0.8) + 0.05], n: 21, tall: 0.95, ribs: [0.36, 0.84, 7], a: 1.95, b: 1.9, from: PI - 0.14, to: 0.5, head: [4.75, 0.5, 0.45, 0.12], roll: 0.78, turn: -0.12, horn: 1, claw: [-2.4, 3.1] },
  // on its side: one row of ribs, and the bones of a wing spread over it
  { spine: (t) => [mix(-6.6, 3.5, t), 1.5 * Math.sin(PI * t) - 1.5, 0.2 + 0.25 * sstep(0.88, 1, t)], n: 20, tall: 0.62, ribs: [0.3, 0.84, 8], one: true, a: 2.3, b: 1.85, from: 0.5, to: 2.65, head: [4.3, -0.75, 0.1, 0.42], roll: 1.1, turn: -0.82, horn: 2, wing: true },
];

const beast = (T) => (C, M, G, o) => {
  const R = C.rng, low = o.low, s = o.side, P = (t) => { const [x, z, h] = T.spine(t); return [x, G(x, z * s) + h, z * s]; };
  const along = (t) => { const a = P(clamp(t - 0.02, 0, 1)), b = P(clamp(t + 0.02, 0, 1)), l = Math.hypot(b[0] - a[0], b[2] - a[2]); return { yaw: Math.atan2(-(b[2] - a[2]), b[0] - a[0]), pitch: Math.atan2(b[1] - a[1], l), nx: -(b[2] - a[2]) / l, nz: (b[0] - a[0]) / l, tx: (b[0] - a[0]) / l, tz: (b[2] - a[2]) / l }; };
  const size = (t) => mix(0.42, 1.25, Math.pow(Math.sin(PI * clamp(t * 0.8 + 0.06, 0, 1)), 1.1));
  // the spine
  const J = sculpt(joint(T.tall), [-0.6, -0.5, -0.8], [0.6, T.tall + 0.3, 0.8], low ? 0.15 : 0.085, low ? 44 : 116, 0.1);
  for (let i = 0; i < T.n; i++) { const t = i / (T.n - 1), p = P(t), d = along(t), k = size(t); if (i > 1 && i < T.n - 2 && R() < 0.07) continue; C.mesh(J, mulF(frame([p[0], p[1] + (T.down ? 0.1 : 0), p[2]], [0, d.yaw, 0]), frame([0, 0, 0], [(T.one ? 0.9 * s : T.down ? R.in(-0.5, 0.5) : 0) + R.in(-0.1, 0.1), 0, d.pitch + R.in(-0.07, 0.07)], [k * 1.05, k, k])), M.bone, { soft: 0.15 }); }
  // the ribs: thick and flat, swept back a little; here and there one is broken and its end lies in the grass
  const [t0, t1, n] = T.ribs, tops = [], K = low ? 6 : 9; let left = 3;   // (no more than three broken)
  for (let i = 0; i < n; i++) for (const e of T.one ? [1] : [-1, 1]) {
    const u = i / (n - 1), t = mix(t0, t1, u), p = P(t), d = along(t), k = mix(0.5, 1, Math.pow(Math.sin(PI * (0.14 + u * 0.72)), 0.85)) * R.in(0.95, 1.05), broken = R() < 0.17 && left-- > 0 ? R.in(0.42, 0.7) : 1, side = e * s, bow = R.in(-0.12, 0.12), q = [];
    for (let j = 0; j <= K; j++) {
      const f = j / K * broken, a = mix(T.from, T.to, f), out = Math.sin(a) * T.a * k * side, y = p[1] + (Math.cos(T.from) - Math.cos(a)) * T.b * k, back = -(0.95 * f * f + bow * f) * k;
      const x = p[0] + d.nx * out + d.tx * back, z = p[2] + d.nz * out + d.tz * back, w = mix(0.19, 0.33, Math.sin(PI * Math.min(1, f * 1.15 + 0.12))) * (0.6 + k * 0.5) * (broken < 1 ? 1 : 1 - 0.72 * sstep(0.72, 1, f));
      q.push([x, y, z, w]);
    }
    C.tube(q, low ? 4 : 6, frame(), M.bone, { flat: 0.6, gnarl: 0.06, soft: 0.45 });
    const m = q.reduce((a, b) => (b[1] > a[1] ? b : a)); if (broken === 1) tops.push(m);
    else { const x = p[0] + d.nx * side * 3.1 + d.tx * 0.3, z = p[2] + d.nz * side * 3.1, g = (h) => [x + d.tx * h, G(x + d.tx * h, z + d.tz * h) + 0.08 + 0.18 * (1 - h * h), z + d.tz * h + side * 0.25 * h * h]; if (!C.open(x, z)) C.tube([-1, -0.35, 0.35, 1].map((h, c) => [...g(h * 0.8 * k), [0.17, 0.21, 0.17, 0.06][c] * k]), 5, frame(), M.bone, { flat: 0.7, gnarl: 0.08, soft: 0.4 }); }
  }
  // the head came to rest on its side, an empty eye to the sky
  const [hx, hz, hy, wide] = T.head, H = frame([hx, G(hx, hz * s) + 0.66 + hy * 0.3, hz * s], [T.roll * s, T.turn * s, -0.06], 1.18);
  skull(C, M, H, o, wide, T.horn);
  if (o.K.danger) { const e = [0.02, 0.16, -0.5 * s]; C.stone(drum(0.11, 0.07, 0.08, 7), mulF(H, frame(e, [-PI / 2 * s, 0, 0])), M.coal); C.hot.push([...onF(H, [0.02, 0.2, -0.72 * s]), 0.62]); }
  if (T.wing) {
    // shoulder, elbow, wrist, and the long fingers falling back to the ground
    const a = P(0.76), b = [2.3, a[1] + 2.0, 1.4 * s - a[2] * 0.2], c = [0.6, 4.0, 0.4 * s];
    const bone = (p, q, r0, r1) => C.tube([[...p, r0 * 1.35], [...p.map((v, k) => mix(v, q[k], 0.14)), r0], [...p.map((v, k) => mix(v, q[k], 0.86)), r1], [...q, r1 * 1.4]], low ? 5 : 7, frame(), M.bone, { gnarl: 0.05, soft: 0.4 });
    bone(a, b, 0.25, 0.19); bone(b, c, 0.18, 0.15);
    const F = []; for (let i = 0; i < 4; i++) { const x = [-6.1, -4.7, -2.3, 0.7][i], z = [0.3, 2.5, 3.5, 3.5][i] * s, g = G(x, z), up = [0.9, 1.25, 1.3, 1.05][i], at = (f) => [mix(c[0], x, f), mix(c[1], g - 0.15, f) + Math.sin(PI * Math.pow(f, 0.8)) * up, mix(c[2], z, f)]; F.push(at); C.tube([0, 1, 2, 3, 4, 5, 6].map((j) => [...at(j / 6), mix(0.16, 0.06, j / 6)]), low ? 4 : 5, frame(), M.bone, { gnarl: 0.05, soft: 0.4 }); }
    // what the wind left of the skin between them
    for (let i = 0; i < 3; i++) { const rows = [], reach = [0.62, 0.42, 0.5][i], rag = [0, 1, 2, 3, 4].map((k) => (k % 4 ? R.in(0.55, 1) : 1.05)); for (let j = 0; j <= 4; j++) rows.push([0, 1, 2, 3, 4].map((k) => { const u = k / 4, f = 0.04 + reach * j / 4 * (j > 2 ? mix(1, rag[k], (j - 2) / 2) : 1), p = F[i](f), q = F[i + 1](f); return [mix(p[0], q[0], u), mix(p[1], q[1], u) - Math.sin(PI * u) * 0.7 * f, mix(p[2], q[2], u)]; })); C.sheet(rows, frame(), M.hide, { sway: (j, k) => (k % 4 ? j * 0.25 : 0) }); }
    C.tube([[...c, 0.13], [c[0] + 0.5, c[1] + 0.25, c[2] + 0.12 * s, 0.09], [c[0] + 0.8, c[1] + 0.02, c[2] + 0.2 * s, 0.02]], 5, frame(), M.horn, { soft: 0.2 });
  } else {
    // a claw reaches out of the earth beside it
    const [x, d0] = T.claw || [2.6, 2.75], z = d0 * s, g = G(x, z); if (!C.open(x, z)) { C.stone(drum(0.34, 0.24, 0.3, 7), frame([x, g - 0.06, z], [0.15, 0, 0.1]), M.bone); for (let i = 0; i < 4; i++) { const a = -0.9 + i * 0.6 + R.in(-0.08, 0.08), c = Math.sin(a), d = Math.cos(a) * s; C.tube([[x + c * 0.2, g + 0.1, z + d * 0.2, 0.13], [x + c * 0.55, g + 0.52, z + d * 0.55, 0.105], [x + c * 0.98, g + 0.46, z + d * 0.98, 0.09], [x + c * 1.25, g - 0.02, z + d * 1.25, 0.02]], 5, frame(), M.bone, { gnarl: 0.06, soft: 0.3 }); } }
  }
  rubble(C, M.rock, G, 8, 3.2, 5.4, 0, 2 * PI, 0.2, 0.42);
  tops.sort((a, b) => b[1] - a[1]);
  return { perch: tops.slice(0, 2).map((p) => [p[0], p[1] + p[3], p[2]]) };
};
export const BONES = LIE.map(beast);
