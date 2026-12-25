// Aevum - the giants of old: kings, bearers and fallen heroes cut from the living rock (see landmark-kit.js)
import { ball, egg, box, limb, plane, at, smin, smax, join, cut, both, mirror, wear, sculpt, frame, mulF, onF, boulder, drum, chip, bevel, slab, noise3, clamp, mix, sstep } from './landmark-kit.js';
import { crack, eyes, sparks } from './landmark-danger.js';

const PI = Math.PI;
// a flat-sided blade along y from y0 (tip) to y1
const blade = (w, t, y0, y1, tip) => (x, y, z) => { const k = w * clamp((y - y0) / tip, 0.02, 1); return Math.max((Math.abs(x) / k + Math.abs(z) / t - 1) * t * 0.8, y - y1, y0 - y); };
const crown = (r, h, n, broken) => (x, y, z) => {
  const a = Math.atan2(x, z), t = Math.abs(((a / (2 * PI) * n) % 1 + 1) % 1 - 0.5) * 2, top = h * (0.42 + 0.58 * Math.pow(t, 1.3)) - (broken ? h * 0.7 * sstep(0.55, 0.9, noise3(a * 1.1 + 5, broken, 1)) : 0);
  const R = r + y * 0.16, q = Math.hypot(x, z * 0.94);
  return Math.max(Math.abs(q - R) - 0.1, -y, (y - top) * 0.75, 0) || Math.max(Math.abs(q - R) - 0.1, -y, (y - top) * 0.75);
};

// a face towards +z, chin at -1.2, brow at 0.3, crown of the head at 1.25
export function face(o = {}) {
  const beard = o.beard !== false;
  const skull = join(0.35, egg(0, 0.2, -0.08, 0.94, 1.08, 1.0), egg(0, -0.5, 0.2, 0.72, 0.74, 0.74));
  const brow = mirror(at(box(0, 0, 0, 0.36, 0.12, 0.2, 0.08), [0.33, 0.3, 0.8], [0.35, 0.32, o.stern === false ? 0.14 : -0.2]));
  const nose = join(0.12, limb([0, 0.28, 0.88], [0, -0.2, 1.2], 0.09, 0.17), mirror(egg(0.14, -0.22, 1.04, 0.12, 0.1, 0.16)));
  const cheek = mirror(egg(0.46, -0.16, 0.6, 0.28, 0.2, 0.28));
  const socket = mirror(egg(0.37, 0.05, 1.0, 0.24, 0.17, 0.36));   // (plain hollows under the brow: lids looked like spectacles from afar)
  const lips = join(0.05, egg(0, -0.47, 0.94, 0.24, 0.06, 0.12), egg(0, -0.6, 0.92, 0.19, 0.07, 0.12));
  let f = join(0.2, join(0.12, skull, brow, nose), cheek);
  f = join(0.05, cut(f, socket, 0.08), lips);
  if (!beard) return join(0.12, f, egg(0, -0.92, 0.62, 0.3, 0.22, 0.26));
  const stache = mirror(limb([0.06, -0.38, 1.06], [0.52, -0.68, 0.8], 0.14, 0.07));
  const mass = join(0.3, egg(0, -1.0, 0.5, 0.66, 0.62, 0.5), limb([0, -1.2, 0.62], [0, -2.25, 0.62], 0.5, 0.16));
  const locks = (x, y, z) => { const d = mass(x, y, z); return d > 0.5 ? d : d + 0.075 * Math.abs(Math.sin(x * 7.5 + Math.sin(y * 3.1) * 0.8)) - 0.05; };
  return join(0.04, f, cut(locks, egg(0, -0.54, 1.12, 0.2, 0.1, 0.3)), stache);
}
function hair(o = {}) {
  const len = o.len ?? 1.5, cap = join(0.3, egg(0, 0.2, -0.2, 1.1, 1.2, 1.02), mirror(limb([0.86, -0.1, -0.15], [1.08, -len, -0.1], 0.36, 0.22)), limb([0, 0, -0.7], [0, -len, -0.75], 0.75, 0.6));
  const open = egg(0, -0.25, 1.05, 0.86, 1.15, 0.95);
  return (x, y, z) => { const d = cap(x, y, z); return d > 0.6 ? d : Math.max(d + 0.06 * Math.abs(Math.sin(Math.atan2(x, -z) * 8 + y * 1.6)), -open(x, y, z)); };
}
// a helmet that hides the face: a slit for the eyes, one for breath, and the ridge its crest stands on
const helm = () => {
  const shell = join(0.25, egg(0, 0.25, -0.08, 1.12, 1.22, 1.2), egg(0, -0.75, -0.05, 0.95, 0.75, 1.0)), slits = join(0.1, mirror(at(box(0, 0, 0, 0.32, 0.13, 0.6, 0.08), [0.42, 0.02, 1.0], [0, 0.3, -0.18])), box(0, -0.85, 1.0, 0.13, 0.72, 0.6, 0.08));
  const rim = (x, y, z) => Math.max(shell(x, y, z) - 0.07, Math.abs(y - 0.42 - z * 0.1) - 0.09);
  return join(0.04, cut(join(0.04, shell, rim), slits, 0.05), limb([0, 0.55, 1.05], [0, -0.12, 1.2], 0.1, 0.13));
};
const crest = (x, y, z) => { const r = Math.hypot(y - 0.2, x), a = Math.atan2(x, y - 0.2); return Math.max(Math.abs(z + 0.15) - 0.2, r - 2.0 - 0.06 * Math.sin(a * 20), 1.1 - r, (Math.abs(a) - 1.25) * r) * 0.9; };   // (from ear to ear: seen from the front)
// a closed fist round something upright: fingers in front
const fist = (s) => join(0.06, box(0, 0, 0, 0.36, 0.34, 0.3, 0.16), ...[0, 1, 2, 3].map((i) => limb([-0.36, 0.27 - i * 0.18, 0.2], [0.3, 0.25 - i * 0.18, 0.34], 0.105, 0.1)), limb([0.3 * s, 0.3, 0], [0.05, 0.42, 0.3], 0.12, 0.1));
// an open hand, wrist at the origin, fingers up along +y, palm towards +z
export const openHand = (curl) => {
  const f = [join(0.12, box(0, 0.62, 0, 0.5, 0.56, 0.2, 0.17), limb([0, -1.6, -0.05], [0, 0.2, 0], 0.46, 0.38), egg(0.32, 0.4, 0.14, 0.26, 0.36, 0.2))];
  for (let i = 0; i < 4; i++) { const x = -0.38 + i * 0.255, l = [0.78, 1.0, 0.95, 0.74][i], c = curl[i], a = [x, 1.12, 0], b = [x * 1.12, 1.12 + l * 0.5 * Math.cos(c * 0.4), l * 0.5 * Math.sin(c * 0.4)], e = [x * 1.18, b[1] + l * 0.55 * Math.cos(c), b[2] + l * 0.55 * Math.sin(c)]; f.push(join(0.05, limb(a, b, 0.155, 0.14), limb(b, e, 0.145, 0.105))); }
  const T = curl[4]; f.push(join(0.05, limb([0.42, 0.35, 0.08], [0.82, 0.78, 0.24 + T * 0.2], 0.18, 0.155), limb([0.82, 0.78, 0.24 + T * 0.2], [0.9, 1.18, 0.4 + T * 0.4], 0.15, 0.11)));
  return join(0.07, ...f);
};

export function rubble(C, S, G, n, r0, r1, a0, a1, s0, s1) {
  const R = C.rng;
  for (let i = 0; i < n; i++) { const a = R.in(a0, a1), r = R.in(r0, r1), s = R.in(s0, s1) * (R() < 0.25 ? 1.5 : 1), x = Math.sin(a) * r, z = Math.cos(a) * r; if (C.open(x, z)) continue; C.stone(boulder(s, s * R.in(0.6, 0.85), s * R.in(0.7, 1.1), R, { n: 10, bevel: s > 0.5 ? s * 0.06 : 0 }), frame([x, G(x, z) + s * 0.18, z], [R.in(-0.4, 0.4), R() * 6.3, R.in(-0.4, 0.4)]), S); }
}

const pads = mirror(join(0.02, cut(egg(2.05, 4.55, 0, 1.15, 1.0, 1.15), plane([0.25, 1, 0], 4.72)), cut(egg(2.3, 4.2, 0.04, 1.04, 0.95, 1.02), plane([0.35, 1, 0], 4.42)), cut(egg(2.45, 3.8, 0.08, 0.92, 0.85, 0.9), plane([0.45, 1, 0], 4.06))));

// 0: a king sunk to his belt, hands on the hilt of his sword; head bowed over the valley
function king(C, M, G, o) {
  const q = o.low ? 0.45 : 1, S = M.stone, tilt = frame([0, 0, 0], [0.03, 0, o.lean]);
  const torso = join(0.5, egg(0, 3.75, 0, 2.05, 1.6, 1.2), egg(0, 2.0, 0.05, 1.55, 1.6, 1.1));
  const pecs = mirror(egg(0.85, 4.05, 0.72, 0.85, 0.7, 0.55));
  const skirt = (x, y, z) => { const a = Math.atan2(x, z), r = mix(1.62, 2.6, clamp((1.1 - y) / 3.2, 0, 1)); return Math.max((Math.hypot(x, z * 1.22) - r - 0.1 * Math.abs(Math.sin(a * 9))) * 0.8, y - 1.15); };
  const belt = (x, y, z) => Math.max(Math.abs(Math.hypot(x, z * 1.3) - 1.55) - 0.24, Math.abs(y - 1.25) - 0.24);
  const buckle = box(0, 1.25, 1.36, 0.42, 0.36, 0.16, 0.07);
  const pauldron = pads;
  const arm = mirror(join(0.12, limb([2.35, 4.4, 0.05], [2.45, 2.75, 0.85], 0.66, 0.54), limb([2.45, 2.75, 0.85], [0.62, 2.72, 2.02], 0.56, 0.4), limb([1.75, 2.74, 1.3], [1.0, 2.73, 1.78], 0.62, 0.56)));
  const cloak = (x, y, z) => { const t = clamp((5.2 - y) / 6.5, 0, 1), a = Math.atan2(x, -z), R = mix(1.7, 3.5, t ** 0.75), d = Math.hypot(x, (z + 0.1) * 1.25) - R - (0.1 + t * 0.16) * Math.sin(a * 8 + y * 0.35) * clamp(t * 4, 0, 1); return Math.max(d * 0.8, z - 0.15 - 0.3 * Math.abs(x) * 0.4, y - 5.25, -(Math.hypot(x, (z + 0.1) * 1.25) - R + 0.75)); };
  const collar = (x, y, z) => { const r = Math.hypot(x, z * 1.1), a = Math.atan2(x, z); return (Math.hypot(r - 1.12, (y - 5.15) * 1.1) - 0.44 - 0.05 * Math.sin(a * 13)) * 0.85; };
  let body = join(0.14, join(0.1, torso, pecs), skirt); body = join(0.03, body, belt, buckle, pauldron, arm, cloak, collar);
  // time has bitten into it
  for (const [n, d, p] of o.bites) body = cut(body, both(plane(n, d), ball(...p)), 0.05);
  C.mesh(sculpt(wear(body, 0.05, 1.5, C.seed), [-3.9, -1.4, -3.4], [3.9, 6, 3], o.low ? 0.2 : 0.15, 3200 * q, 0.35), tilt, S);
  const H = mulF(tilt, frame([0, 6.6, 0.22], [-0.16, o.turn, -0.04], 1.08));
  C.mesh(sculpt(wear(join(0.03, face({ beard: o.look !== 1 }), hair()), 0.025, 2.6, C.seed), [-1.6, -2.6, -1.8], [1.6, 1.6, 1.7], o.low ? 0.11 : 0.07, 2600 * q, 0.2), H, S, { soft: 0.12 });
  C.mesh(sculpt(crown(1.07, 1.05, 9, o.broken), [-1.6, -0.2, -1.6], [1.6, 1.3, 1.6], o.low ? 0.09 : 0.06, 620 * q, 0.25), mulF(H, frame([0, 0.62, -0.1], [-0.14, 0.17, 0])), M.gilt);
  for (const [x, y, s] of [[-0.05, 2.98, 1], [0.08, 2.5, -1]]) C.mesh(sculpt(fist(s), [-0.7, -0.6, -0.6], [0.7, 0.7, 0.7], o.low ? 0.1 : 0.06, 330 * q, 0.1), mulF(tilt, frame([x, y, 2.18], [0.15, 0, 0.05 * s], 1.05)), S);
  const sword = join(0.02, blade(0.44, 0.17, -3, 1.9, 0.6), join(0.05, box(0, 2.05, 0, 1.15, 0.15, 0.2, 0.08), mirror(ball(1.15, 2.05, 0, 0.24))), limb([0, 2, 0], [0, 3.4, 0], 0.15), ball(0, 3.62, 0, 0.3));
  C.mesh(sculpt(sword, [-1.5, -1.2, -0.45], [1.5, 4, 0.45], 0.085, 420 * q, 0.1), mulF(tilt, frame([0, 0, 2.22])), M.bronze);
  rubble(C, M.rock, G, 9, 3.4, 4.6, -1.4, 1.4, 0.3, 0.6); rubble(C, M.rock, G, 6, 3.3, 4.4, 1.6, 4.6, 0.4, 0.8);
  let embers; if (o.K.danger) { const h = [0.62 * o.side, 4.15]; eyes(C, M, H); crack(C, M, body, tilt, [[h, [h[0] - 0.26, 4.42], [h[0] - 0.16, 4.75], [h[0] - 0.42, 5.1]], [h, [h[0] + 0.3, 4.24], [h[0] + 0.62, 4.0], [h[0] + 0.95, 4.12]], [h, [h[0] - 0.3, 3.9], [h[0] - 0.72, 3.98], [h[0] - 1.3, 3.6], [h[0] - 1.6, 3.75]], [h, [h[0] + 0.12, 3.8], [h[0] - 0.05, 3.5], [h[0] + 0.12, 3.2]]], 0.065); embers = [sparks(onF(tilt, [h[0], 4.2, 1.6]), 0.5, 3.4, 9)]; }
  return { embers, perch: [onF(tilt, [0.1, 8.2, 0]), onF(tilt, [2.3, 5.5, 0]), onF(tilt, [-2.3, 5.5, 0.2])] };
}

// 1: the fallen giant: head on its side in the grass, one hand still reaching out, the great sword standing
function fallen(C, M, G, o) {
  const q = o.low ? 0.45 : 1, S = M.stone, R = C.rng, s = o.side, w = (p) => [p[0] * s, p[1] + G(p[0] * s, p[2]), p[2]];
  const head = wear(cut(join(0.03, face({ beard: o.look !== 1 }), hair({ len: 1.1 })), plane([-0.25 * s, 1, 0.1], -2.0)), 0.03, 2.2, C.seed);
  C.mesh(sculpt(head, [-1.6, -2.6, -1.8], [1.6, 1.6, 1.7], o.low ? 0.11 : 0.066, 3000 * q, 0.2), frame(w([-2.3, 1.0, 1.7]), [-0.62, 0.35 * s, 0.62 * s], 1.75), S, { soft: 0.12 });
  let embers; if (o.K.danger) { const F = frame(w([-2.3, 1.0, 1.7]), [-0.62, 0.35 * s, 0.62 * s], 1.75); eyes(C, M, F); crack(C, M, head, F, [[[-0.42 * s, 0.95], [-0.3 * s, 0.55], [-0.5 * s, 0.3], [-0.42 * s, -0.1], [-0.6 * s, -0.4]], [[-0.3 * s, 0.55], [0.02, 0.68], [0.12 * s, 0.95]]], 0.04, 2); embers = [sparks(onF(F, [0, 0.4, 1]), 0.7, 3, 8)]; }
  C.mesh(sculpt(crown(1.07, 1.05, 9, 0), [-1.6, -0.2, -1.6], [1.6, 1.3, 1.6], 0.075, 620 * q, 0.25), frame(w([1.2, -0.25, 3.4]), [0.42, 1, -0.16], 1.5), M.gilt);
  C.mesh(sculpt(wear(openHand([0.25, 0.1, 0.35, 0.7, 0.4]), 0.03, 2.4, C.seed), [-1, -1.5, -0.6], [1.4, 2.8, 1.7], o.low ? 0.12 : 0.075, 1500 * q, 0.1), frame(w([3.5, 1.0, 1.0]), [-0.12, -0.5 * s, -0.22 * s], 1.5), S);
  // what still stands: the pedestal and two legs, broken below the knee
  const ped = frame(w([1.1, 0, -2.6]), [0.05, 0.22 * s, 0.05 * s]);
  C.stone(bevel(chip(slab(5.4, 3.2, 3.9), [s, 0.8, 0.5], 4.0, 1), 0.1, R), mulF(ped, frame([0, -2.3, 0])), S); C.stone(bevel(chip(slab(4.6, 0.7, 3.2), [s, 0.9, 0.6], 2.85, 1), 0.08, R), mulF(ped, frame([0, 0.85, 0])), S);
  const leg = (h, n) => cut(join(0.18, limb([0, 0.3, 0], [0, 2.2, -0.1], 0.5, 0.74), limb([0, 2.2, -0.1], [0, 4, 0], 0.74, 0.8), egg(0, 0.28, 0.62, 0.5, 0.42, 0.95), (x, y, z) => Math.max(Math.hypot(x, z) - 0.72, Math.abs(y - 1.0) - 0.16), (x, y, z) => Math.max(Math.hypot(x, z + 0.08) - 0.92, Math.abs(y - 2.35) - 0.14)), join(0, (x, y, z) => (n[0] * x + h + n[1] * z + noise3(x * 2, 1, z * 2) * 0.5 - y) * 0.7), 0.03);
  for (const [x, h, n] of [[-1.05, 3.15, [0.5, -0.3]], [1.05, 1.75, [-0.4, 0.35]]]) C.mesh(sculpt(wear(both(leg(h, n), plane([0, -1, 0], 0)), 0.035, 1.8, C.seed + x), [-1.2, -0.3, -1.3], [1.2, 4, 1.9], o.low ? 0.17 : 0.11, 850 * q, 0.25), mulF(ped, frame([x * s, 1.5, -0.25], [0, x * 0.15 * s, 0], 1.12)), S);
  const at0 = frame(w([-2.6, 0, -1.7]), [0.06, 0.35 * s, 0.16 * s], 1.4);
  const sword = join(0.02, blade(0.44, 0.17, -3, 2.9, 0.6), join(0.05, box(0, 3.05, 0, 1.15, 0.15, 0.2, 0.08), mirror(ball(1.15, 3.05, 0, 0.24))), limb([0, 3, 0], [0, 4.4, 0], 0.15), ball(0, 4.62, 0, 0.3));
  C.mesh(sculpt(sword, [-1.5, -1.6, -0.45], [1.5, 5, 0.45], 0.085, 460 * q, 0.1), at0, M.bronze);
  rubble(C, M.rock, G, 7, 3.6, 5.2, -1.2, 1.5, 0.25, 0.5); rubble(C, M.stone, G, 5, 1, 4.4, 0.2, 1.2, 0.25, 0.45); rubble(C, M.rock, G, 6, 3.6, 5, 2, 4.6, 0.4, 0.8);
  return { embers, perch: [onF(at0, [0, 4.95, 0]), w([-2.6, 2.75, 1.4])] };
}

// 2: the guardian at full height. Three persons: the hooded warden, a hand raised against whoever comes, the other on a
// staff; the warrior in a crested helmet with shield and spear; the queen, who has lost the arm she held up
function guardian(C, M, G, o) {
  const q = o.low ? 0.45 : 1, S = M.stone, warrior = o.look === 1, queen = o.look === 2, tilt = frame([0, 0, 0], [0.02, 0, o.lean * 0.7]);
  const robe = (x, y, z) => { const t = clamp((6.6 - y) / 6.6, 0, 1), a = Math.atan2(x, z), r = mix(1.12, 1.7, t ** 1.6) - 0.16 * Math.exp(-((y - 4.3) ** 2) * 1.6); return Math.max((Math.hypot(x, z * 1.16) - r - (0.03 + 0.13 * t) * Math.sin(a * 11 + Math.sin(y * 0.5) * 1.2)) * 0.78, y - 6.9); };
  const chest = egg(0, 6.2, 0, 1.45, 1.1, 0.95), sash = (x, y, z) => Math.max(Math.abs(Math.hypot(x, z * 1.16) - 1.12) - 0.2, Math.abs(y - 4.35 - x * 0.12) - 0.2), tail = at(box(0, -1.3, 0, 0.26, 1.35, 0.09, 0.05), [0.3, 4.3, 1.28], [-0.16, 0, 0.04]);
  const cape = (x, y, z) => { const t = clamp((7.0 - y) / 7, 0, 1), a = Math.atan2(x, -z), R = mix(1.3, 2.15, t ** 0.8), d = Math.hypot(x, z * 1.1) - R - (0.05 + t * 0.14) * Math.sin(a * 9); return Math.max(d * 0.8, z - 0.1 - Math.abs(x) * 0.12, y - 6.95); };
  const up = warrior ? join(0.2, limb([-1.25, 6.4, 0.1], [-2.05, 5.0, 0.35], 0.54, 0.46), limb([-2.05, 5.0, 0.35], [-1.7, 4.75, 1.5], 0.46, 0.36))
    : queen ? cut(limb([-1.25, 6.45, 0.1], [-2.3, 6.1, 1.2], 0.52, 0.48), (x, y, z) => -(plane([-0.8, 0.15, 0.7], 2.05)(x, y, z) + noise3(x * 2.5, y * 2.5, z * 2.5) * 0.35), 0.03)
    : join(0.2, limb([-1.25, 6.45, 0.1], [-1.95, 5.75, 1.35], 0.52, 0.46), limb([-1.95, 5.75, 1.35], [-1.75, 7.0, 2.35], 0.5, 0.36));
  const cuffUp = limb([-1.95, 5.6, 1.4], [-1.82, 6.55, 2.0], 0.72, 0.6), sleeveUp = (x, y, z) => cuffUp(x, y, z) + 0.05 * Math.sin(y * 7 + x * 4);
  const down = join(0.2, limb([1.25, 6.4, 0.1], [2.0, 4.9, 0.4], 0.52, 0.46), limb([2.0, 4.9, 0.4], [1.95, 5.15, 1.5], 0.5, 0.34)), sleeveDn = limb([2.0, 4.65, 0.5], [2.0, 4.95, 1.15], 0.7, 0.52);
  let body = join(0.2, robe, chest); body = join(0.05, body, sash, tail, cape); body = join(0.14, body, up, down); body = warrior ? join(0.03, body, mirror(egg(1.6, 6.45, 0.05, 0.78, 0.62, 0.8)), mirror(egg(1.78, 6.1, 0.08, 0.7, 0.55, 0.74))) : queen ? join(0.04, body, sleeveDn) : join(0.04, body, sleeveUp, sleeveDn);
  C.mesh(sculpt(wear(body, 0.04, 1.5, C.seed), [-3, -0.4, -2.7], [3, 7.6, 3], o.low ? 0.2 : 0.14, (warrior ? 3120 : queen ? 2840 : 3400) * q, 0.35), mulF(tilt, frame([0, 0.9, 0])), S);
  // a deep hood, its cloth falling wide over the shoulders
  const cowl = join(0.35, egg(0, 0.22, -0.1, 1.2, 1.22, 1.25), limb([0, -0.6, -0.4], [0, -1.7, -0.55], 1.08, 1.4)), hood = cut((x, y, z) => cowl(x, y, z) + 0.035 * Math.sin(Math.atan2(z, y) * 9), join(0.3, egg(0, 0.02, 1.15, 0.74, 0.98, 1.1), egg(0, -1.2, 1.5, 0.8, 0.7, 1)), 0.06);
  const H = mulF(tilt, frame([0, 8.75, 0.15], [-0.1, o.turn, 0], 0.84)), head = warrior ? helm() : queen ? join(0.03, face({ beard: false, stern: false }), hair({ len: 1.9 })) : join(0.02, face({ beard: false }), hood);
  C.mesh(sculpt(wear(join(0.1, head, limb([0, -0.8, -0.1], [0, -2, -0.1], 0.6, 0.75)), 0.02, 2.6, C.seed), [-1.8, -2.6, -2.2], [1.8, 2.2, 1.7], o.low ? 0.11 : 0.075, 2400 * q, 0.2), H, S, { soft: 0.12 });
  if (warrior) C.mesh(sculpt(crest, [-2.3, 0.2, -0.6], [2.3, 2.5, 0.3], 0.085, 420 * q, 0.1), H, M.bronze);
  if (queen) C.mesh(sculpt(crown(1.07, 1.05, 9, o.broken), [-1.6, -0.2, -1.6], [1.6, 1.3, 1.6], o.low ? 0.09 : 0.06, 560 * q, 0.25), mulF(H, frame([0, 0.62, -0.1], [-0.14, 0.17, 0])), M.gilt);
  if (warrior) {
    const f = mulF(tilt, frame([-1.75, 5.55, 2.0], [PI / 2 - 0.12, 0, 0.3]));
    C.stone(bevel(drum(1.5, 1.4, 0.18, 14), 0.05, C.rng, 0.95), f, M.bronze); C.stone(bevel(drum(1.1, 0.95, 0.12, 14), 0.03, C.rng, 0.95), mulF(f, frame([0, 0.18, 0])), M.gilt); C.stone(bevel(drum(0.42, 0.2, 0.26, 9), 0.03, C.rng, 0.9), mulF(f, frame([0, 0.28, 0])), M.bronze);
  } else {
    // the raised hand; the queen's lies at her feet
    const x = -2.1, z = 3.7, f = queen ? frame([x, G(x, z) + 0.35, z], [-1.35, 0.5, 0.25], 0.85) : mulF(tilt, frame([-1.75, 7.95, 2.45], [-0.12, 0.1, 0.04], 0.72));
    if (!queen || !C.open(x, z)) C.mesh(sculpt(wear(openHand([0.12, 0.05, 0.1, 0.2, 0.1]), 0.02, 2.4, C.seed), [-1, queen ? -1.5 : -0.9, -0.6], [1.4, 2.8, 1.4], o.low ? 0.13 : 0.085, 800 * q, 0.1), f, S);
  }
  C.mesh(sculpt(fist(1), [-0.7, -0.6, -0.6], [0.7, 0.7, 0.7], o.low ? 0.11 : 0.075, 300 * q, 0.1), mulF(tilt, frame([1.95, 6.1, 1.65], [0, -0.2, 0], 1)), S);
  C.tube([[0, 0, 0, 0.17], [0.03, 3, 0.02, 0.16], [0, 6, 0, 0.15], [0, 8.6, 0, 0.13]], 6, mulF(tilt, frame([1.95, 0.6, 1.72])), M.bronze, { gnarl: 0.04, soft: 0 });
  if (warrior) C.mesh(sculpt(join(0.03, blade(0.34, 0.12, -1.7, 0.1, 1.2), limb([0, 0, 0], [0, 0.7, 0], 0.2, 0.16)), [-0.5, -1.8, -0.3], [0.5, 0.9, 0.3], 0.07, 200 * q, 0.1), mulF(tilt, frame([1.95, 9.5, 1.72], [0, 0.3, PI])), M.bronze);
  const ring = (x, y, z) => Math.hypot(Math.hypot(x, y - 0.6) - 0.55, z) - 0.12;
  if (!warrior) C.mesh(sculpt(join(0.04, ring, limb([0, -0.2, 0], [0, 0.15, 0], 0.2), limb([0, 1.1, 0], [0, 1.55, 0], 0.13, 0.03), mirror(limb([0.5, 0.75, 0], [0.95, 1.1, 0], 0.11, 0.03))), [-1.1, -0.5, -0.4], [1.1, 1.7, 0.4], 0.07, 360 * q, 0.05), mulF(tilt, frame([1.95, 9.2, 1.72], [0, 0.3, 0])), M.bronze);
  for (let k = 0; k < 2; k++) { const r = 3.05 - k * 0.45, a = C.rng() * 6.28; C.stone(chip(bevel(drum(r, r, 0.62, 10), 0.07, C.rng, 0.95), [Math.cos(a), 0.7, Math.sin(a)], r * 0.9, 1), frame([0, k * 0.55 - 0.15, 0], [0, 0.2 * k, 0]), M.stone); }
  C.stone(bevel(drum(3.7, 3.5, 2.4, 11), 0.1, C.rng, 0.95), frame([0, -2.45, 0]), M.rock);
  rubble(C, M.rock, G, 12, 3.6, 4.8, 0, 6.28, 0.25, 0.6);
  let embers; if (o.K.danger) { const h = [0.1 * o.side, 5.75], f = mulF(tilt, frame([0, 0.9, 0])); if (warrior) eyes(C, M, H, 0.8, 0.02, 0.42, 0.12); else eyes(C, M, H); crack(C, M, body, f, [[h, [h[0] - 0.25, 6.15], [h[0] - 0.05, 6.6]], [h, [h[0] + 0.4, 5.5], [h[0] + 0.5, 5.0]], [h, [h[0] - 0.35, 5.35], [h[0] - 0.15, 4.85], [h[0] - 0.45, 4.2], [h[0] - 0.3, 3.5], [h[0] - 0.42, 2.8]], [[h[0] - 0.25, 6.15], [h[0] - 0.6, 6.3], [h[0] - 0.8, 6.55]]], 0.06); embers = [sparks(onF(f, [h[0], 5.8, 1.4]), 0.5, 4, 9)]; }
  return { embers, perch: [onF(tilt, [0, 10.1, 0]), onF(tilt, warrior ? [-1.7, 7.1, 2] : queen ? [-1.9, 7.5, 0.7] : [-1.8, 9.9, 2.4])] };
}

export const STATUES = [king, fallen, guardian];
