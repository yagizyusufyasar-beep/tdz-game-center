// Aevum - what makes a landmark one of the Danger Zone's: black basalt with warm edges, crimson leaves, and a few embers
// (a crack over a heart of fire, eyes, carved signs, fire bowls). Nothing here lights the scene: an ember is a colour that
// shines by itself (landmarks.js), and the stone beside it is painted warm (landmark-kit.js paint).
import { frame, mulF, onF, mix, clamp, noise3, drum, slab, bevel, chip, boulder, lin } from './landmark-kit.js';

export const DANGER = {
  mood: { moss: 0.5, mossA: 0x8c2c2c, mossB: 0x5a1c24, soil: 0x3a2c2f, lichen: 0x74382c, danger: true, rim: lin(0xd8a07a), fire: lin(0xf0622a) },
  stone: [0x60565c, 0x463e47, 0x2f2831], leaf: [0x70121c, 0x942420, 0x480b16], ivy: [0x9c2630, 0x641a28],
};

const EMBER = [1, 0.125, 0.012];
// the stones, cloths and metals of this place, put over the usual ones (landmark-shapes.js mats)
export function dress(C, M, K) {
  const [a, b, c] = K.stone, set = (m, o) => Object.assign(C.mats[m], o), all = (l, f) => l.forEach((m, i) => set(m, f(i)));
  set(M.marble, { c: lin(0x6a5e63), c2: a, edge: 0.6 }); set(M.stone, { edge: 0.6 }); set(M.menhir, { c: a, c2: b, lichen: 0.25, edge: 0.6 }); set(M.cliff, { c3: lin(0x4a2229), edge: 0.24 }); set(M.rock, { edge: 0.26 }); set(M.bush, { c: lin(0x641620), c2: lin(0x3e0e18) });
  set(M.glow, { c: EMBER, c2: undefined, ember: 1.25 }); set(M.groove, { c: EMBER, ember: 0.72, embers: 0.75 });
  all(M.tiles, (i) => ({ c: lin([0x8a2228, 0xa39086, 0x352c34, 0xb0783c][i]) }));
  set(M.water, { c: lin(0x8a200c), c2: lin(0xb03c12), ember: 0.5 }); set(M.foam, { c: lin(0xc0501a), ember: 0.45 });   // (a spring of liquid fire: red water out of a stone mouth looked like blood)
  set(M.bark, { c: lin(0x4c3c40), c2: lin(0x2e2429), moss: 0.5, edge: 0.7 });
  all(M.leaf, () => ({ ember: 0.12, embers: 1, vary: 0.5, rise: [3.6, 10.4, 0.36, 1.14] })); all(M.ribbon, (i) => ({ c: lin([0xb41c28, 0xc8923e, 0x7c1420][i]) }));
  set(M.wood, { c: lin(0x5c4a46), c2: lin(0x443638) }); set(M.timber, { c: lin(0x443638), c2: lin(0x33292c) }); set(M.sail, { c: lin(0x9a2028), c2: lin(0x6c1620) });
  set(M.gilt, { c: lin(0xc08a3e), c2: lin(0x8a5c34) }); set(M.bronze, { c: lin(0x6a5450), c2: lin(0x8c5c3c), moss: 0.1 });
  M.coal = C.mat({ c: lin(0x9c300e), moss: 0, foot: 0, ao: 0, edge: 0, vary: 0.5, ember: 2.2, embers: 0.4 });
  set(M.bone, { c: lin(0xc2b0a2), c2: lin(0x98867c), lichen: 0.2 }); set(M.horn, { c: lin(0x4a3c40), c2: lin(0x2e262c) }); set(M.hide, { c: lin(0x641822), c2: lin(0x3e141c) });
}

// a glowing crack over a sculpted body: `f` is its field, F its place; each line a list of [x, y] seen from the front
export function crack(C, M, f, F, lines, w, from = 3.2) {
  const hit = (x, y) => { let z = from; for (let i = 0; i < 90; i++) { const d = f(x, y, z); if (d < 0.02) return [x, y, z]; z -= Math.max(0.015, d * 0.8); if (z < -1.5) return null; } return null; };
  const grad = (p) => { const e = 0.06, d = f(...p); return [f(p[0] + e, p[1], p[2]) - d, f(p[0], p[1] + e, p[2]) - d, f(p[0], p[1], p[2] + e) - d]; };
  for (const L of lines) {
    const q = []; for (let i = 0; i + 1 < L.length; i++) { const n = Math.max(1, Math.ceil(Math.hypot(L[i + 1][0] - L[i][0], L[i + 1][1] - L[i][1]) / 0.2)); for (let k = i ? 1 : 0; k <= n; k++) q.push([mix(L[i][0], L[i + 1][0], k / n), mix(L[i][1], L[i + 1][1], k / n)]); }
    const at = q.map(([x, y], i) => { const p = hit(x, y); if (!p) return null; const n = grad(p), l = Math.hypot(...n) || 1, a = q[Math.max(0, i - 1)], b = q[Math.min(q.length - 1, i + 1)], dx = b[0] - a[0], dy = b[1] - a[1], m = Math.hypot(dx, dy) || 1, k = w * Math.sin(Math.PI * mix(0.12, 1, i / (q.length - 1))) * C.rng.in(0.75, 1.25), o = n.map((v) => v / l * 0.05); return { n, a: onF(F, [p[0] - dy / m * k + o[0], p[1] + dx / m * k + o[1], p[2] + o[2]]), b: onF(F, [p[0] + dy / m * k + o[0], p[1] - dx / m * k + o[1], p[2] + o[2]]), z: p[2], c: onF(F, [p[0] + o[0], p[1] + o[1], p[2] + o[2]]) }; });
    for (let i = 0; i + 1 < at.length; i++) { const p = at[i], r = at[i + 1]; if (!p || !r || Math.abs(p.z - r.z) > 0.5) continue; const n = [0, 1, 2].map((k) => F[k * 4] * p.n[0] + F[k * 4 + 1] * p.n[1] + F[k * 4 + 2] * p.n[2]); C.quad(p.a, r.a, r.b, p.b, n, M.glow); if (i % 3 === 1) C.hot.push([...p.c, 0.55]); }
  }
}
// two coals deep in the hollows of a face (landmark-statue.js face)
export function eyes(C, M, F, z = 0.68, y = 0.03, x = 0.37, r = 0.1) {
  for (const s of [-1, 1]) { C.stone(boulder(r * 1.5, r * 0.8, r, C.rng, { n: 8, bevel: 0 }), mulF(F, frame([x * s, y, z], [0, 0, 0.18 * s])), M.coal); C.hot.push([...onF(F, [x * s, y - 0.05, z + 0.2]), 0.42]); }
}
// a fire bowl on three legs; returns where it burns
export function brazier(C, M, p, s = 1) {
  const R = C.rng, f = frame(p, [0, R() * 6, 0], s);
  for (let i = 0; i < 3; i++) { const a = i / 3 * 6.283, x = Math.cos(a), z = Math.sin(a); C.tube([[x * 0.42, 0, z * 0.42, 0.05], [x * 0.2, 0.5, z * 0.2, 0.045], [x * 0.34, 0.95, z * 0.34, 0.05]], 4, f, M.bronze, { gnarl: 0.03, soft: 0 }); }
  C.stone(bevel(drum(0.2, 0.46, 0.28, 8), 0.02, R, 0.6), mulF(f, frame([0, 0.68, 0])), M.bronze);
  return fire(C, M, onF(f, [0, 0.92, 0]), s);
}
// coals and a few tongues of flame on them; returns the middle of the light
export function fire(C, M, p, s = 1) {
  const R = C.rng, f = frame(p, [0, R() * 6, 0], s);
  C.stone(drum(0.4, 0.3, 0.08, 7), f, M.coal);
  for (let i = 0; i < 5; i++) { const a = i * 1.57 + R(), d = i ? 0.2 : 0, h = i ? R.in(0.3, 0.46) : 0.7; C.stone(drum(i ? 0.09 : 0.15, 0.01, h, 5, R()), mulF(f, frame([Math.cos(a) * d, 0.04, Math.sin(a) * d], [Math.sin(a) * 0.22, 0, -Math.cos(a) * 0.22])), M.glow, { sway: 1.6, noFloor: true }); }
  C.hot.push([p[0], p[1] + 0.2 * s, p[2], 1.9 * s]); return [p[0], p[1] + 0.25 * s, p[2]];
}
// a nest of coals in the lee of a rock
export function coals(C, M, p, s = 1) {
  const R = C.rng; for (let i = 0; i < 4; i++) { const a = i * 1.7 + R(), d = i ? 0.42 * s : 0; C.stone(boulder(0.34 * s * (i ? 0.7 : 1), 0.24 * s, 0.32 * s * (i ? 0.7 : 1), R, { n: 8, bevel: 0 }), frame([p[0] + Math.sin(a) * d, p[1] + 0.03, p[2] + Math.cos(a) * d], [0, R() * 6, 0]), i === 2 ? M.rock : M.coal); }
  C.hot.push([p[0], p[1] + 0.3, p[2], 2.3 * s]); return [p[0], p[1] + 0.2, p[2]];
}
// a long red cloth hanging from p, torn at the foot, with a gold hem at the top
export function banner(C, M, p, w, h, yaw = 0) {
  const R = C.rng, f = frame(p, [0, yaw, 0]), n = 5, rows = [], ph = R() * 6, torn = [0, 1, 2, 3].map(() => R.in(0.82, 1.08));
  for (let j = 0; j <= n; j++) rows.push([0, 1, 2, 3].map((i) => { const u = i / 3 - 0.5, t = j / n; return [u * w * (1 - t * 0.08), -t * h * (j === n ? torn[i] : 1), 0.07 * Math.sin(u * 7 + t * 3 + ph) * (0.3 + t)]; }));
  C.sheet(rows, f, M.ribbon[0], { sway: (j) => j * 0.55 });
  for (const z of [0.035, -0.035]) C.quad(onF(f, [-w * 0.52, 0.03, z]), onF(f, [w * 0.52, 0.03, z]), onF(f, [w * 0.52, -0.16, z]), onF(f, [-w * 0.52, -0.16, z]), [f[2] * z, f[6] * z, f[10] * z], M.ribbon[1]);
}
// sparks and flakes of ash that rise from here (landmark-life.js): place, how wide, how high, how many
export const sparks = (p, r, h, n) => ({ p, r, h, n });
