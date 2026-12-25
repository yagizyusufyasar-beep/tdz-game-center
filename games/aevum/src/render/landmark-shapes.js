// Aevum - every kind of landmark by name: its clay, its stones and its colours (no three.js: landmarks.js draws them)
import { Clay, lin } from './landmark-kit.js';
import { STATUES } from './landmark-statue.js';
import { RUINS, CIRCLES, SHRINES } from './landmark-stone.js';
import { TREES, ARCHES, CLIFFS, SHIPS } from './landmark-nature.js';
import { BONES } from './landmark-bones.js';
import { DANGER, dress } from './landmark-danger.js';

export const SHAPES = { colossus: STATUES, ruin: RUINS, stones: CIRCLES, shrine: SHRINES, greattree: TREES, arch: ARCHES, falls: CLIFFS, wreck: SHIPS, ribs: BONES };

const MOOD = {   // per climate: moss tones and how much, lichen, dust or snow on top, earth at the feet
  temperate: { moss: 0.8, mossA: 0x7f8f3e, mossB: 0x56702f, soil: 0x6d5a34 },
  spring: { moss: 0.95, mossA: 0x86b844, mossB: 0x4f8a34, soil: 0x6a6a34 },
  autumn: { moss: 0.7, mossA: 0x9a8c38, mossB: 0x6e7030, soil: 0x7a6032 },
  winter: { moss: 0.25, mossA: 0x7d8a5c, mossB: 0x5d6d50, soil: 0x9aa4a8, snow: 1 },
  arid: { moss: 0.12, mossA: 0xa89a52, mossB: 0x8c8646, soil: 0xc29a58, dust: 0.45, dustC: 0xe0c284 },
  mediterranean: { moss: 0.45, mossA: 0x93984a, mossB: 0x6c7c3c, soil: 0x9a8250 },
  nordic: { moss: 1, mossA: 0x6f8c42, mossB: 0x3f6636, soil: 0x55523c },
  nile: { moss: 0.1, mossA: 0x9a9a4c, mossB: 0x6e8a3a, soil: 0xc8a262, dust: 0.45, dustC: 0xe8cc92 },
  steppe: { moss: 0.35, mossA: 0xa89c50, mossB: 0x84803e, soil: 0x9c8248 },
  danger: DANGER.mood,
};
const STONES = {   // light, second tone, darker layers
  temperate: [0xb4aa94, 0x989486, 0x7f7a70], spring: [0xbab29c, 0x9c9a8a, 0x827e72], autumn: [0xb6a48a, 0x98897a, 0x7e7064], winter: [0x94897b, 0x79716a, 0x605a57],
  arid: [0xd6b07c, 0xbf9060, 0xa06a48], mediterranean: [0xd8ccb2, 0xbcae94, 0x9c8c74], nordic: [0x9a9e9c, 0x7d8386, 0x62686e], nile: [0xdcba84, 0xc69c66, 0xa87a50], steppe: [0xbca888, 0x9f8c72, 0x84725e], danger: DANGER.stone,
};
const LEAF = {
  temperate: [0x82964c, 0xa3aa5e, 0x587544], spring: [0xf0b4cc, 0xf7d3df, 0xe79abb], autumn: [0xd8792c, 0xe2a43a, 0xc4512c], winter: [0x6c8c7a, 0x86a08e, 0x587566], arid: [0x8f9c4a, 0xa6aa58, 0x74843e],
  mediterranean: [0x8a9c5c, 0x9fae6c, 0x6c8450], nordic: [0x5f8a4a, 0x7a9c54, 0x47703f], nile: [0x6f9a3e, 0x88ac4a, 0x54802f], steppe: [0xa0a050, 0xb4aa5a, 0x84904a], danger: DANGER.leaf,
};
const IVY = { temperate: [0x5f8a38, 0x3f6a30], spring: [0x74ac40, 0x4c8a36], autumn: [0xb4482c, 0x8a5a2c], winter: [0x6a7c64, 0x4e6254], arid: [0x8c8c46, 0x6e7438], mediterranean: [0x6f8a40, 0x50703a], nordic: [0x4a7a3c, 0x345c34], nile: [0x6c9a3c, 0x4c7a30], steppe: [0x8f9444, 0x6e783a], danger: DANGER.ivy };
export function mood(climate) {
  const m = MOOD[climate] || MOOD.temperate, o = { lichen: lin(m.lichen || 0xb98c3c), snowC: lin(0xf2f6fb), dustC: lin(m.dustC || 0xffffff), dust: m.dust || 0, snow: m.snow || 0, moss: m.moss, danger: !!m.danger, rim: m.rim, fire: m.fire, mossA: lin(m.mossA), mossB: lin(m.mossB), soil: lin(m.soil) };
  o.ivy = (IVY[climate] || IVY.temperate).map(lin); o.leaf = (LEAF[climate] || LEAF.temperate).map(lin);
  o.stone = (STONES[climate] || STONES.temperate).map(lin); return o;
}
export const lifeColours = (climate) => ({ leaf: (LEAF[climate] || LEAF.temperate).map(lin), ...(climate === 'danger' ? { bird: lin(0x241c22), birdTip: lin(0x5a2a2c), lamp: [1.7, 0.42, 0.09] } : { bird: lin(0xf1ede2), birdTip: lin(0x5b6470), lamp: [1.6, 0.85, 0.28] }) });
function mats(C, K) {
  const [a, b, c] = K.stone;
  const M = {
    stone: C.mat({ c: a, c2: b, moss: 1, lichen: 0.35, drip: 0.6, edge: 0.45 }),
    pave: C.mat({ c: a, c2: b, moss: 0.55, lichen: 0.25, edge: 0.45, foot: 0.12, vary: 0.34 }),
    rock: C.mat({ c: b, c2: c, moss: 1, lichen: 0.25, drip: 0.3, edge: 0.4, vary: 0.28 }),
    cliff: C.mat({ c: a, c2: b, c3: c, bands: 1.1, moss: 0.9, lichen: 0.25, drip: 0.5, edge: 0.4, vary: 0.28 }),
    marble: C.mat({ c: a.map((v, i) => v * 0.55 + [0.72, 0.66, 0.54][i] * (K.snow ? 0.22 : 0.45)), c2: a, moss: 0.8, lichen: 0.35, drip: 0.6, edge: 0.45, vary: 0.24 }),
    menhir: C.mat({ c: b, c2: c, moss: 1, lichen: 0.7, drip: 0.45, edge: 0.45, vary: 0.24 }),
    groove: C.mat({ c: c.map((v) => v * 0.3), moss: 0, edge: 0, ao: 0.2, foot: 0, noSnow: true, airy: true }),
    earth: C.mat({ c: K.soil, c2: K.mossB, moss: 1, edge: 0 }),
    tiles: [0x9c5a44, 0xcdbf9e, 0x4c7c84, 0xb8934e].map((h) => C.mat({ c: lin(h), vary: 0.45, moss: 0.7, edge: 0, foot: 0, ao: 0.7, snow: 0.45 })),
    water: C.mat({ c: lin(K.snow ? 0x9ccfdc : 0x45a5ab), c2: lin(K.snow ? 0xc4e4ec : 0x74c4c2), vary: 0.12, moss: 0, edge: 0.2, foot: 0, ao: 0.3, noSnow: true }),
    foam: C.mat({ c: lin(0x9ad6d2), vary: 0.1, moss: 0, edge: 0, foot: 0, ao: 0.25, noSnow: true }),
    glow: C.mat({ c: [2.6, 1.45, 0.5], vary: 0, moss: 0, edge: 0, foot: 0, ao: 0, noSnow: true, airy: true }),
    ivy: C.mat({ c: K.ivy[0], c2: K.ivy[1], vary: 0.5, moss: 0, edge: 0.3, foot: 0, ao: 0.5, airy: true, top: 0.25 }),
    bush: C.mat({ c: K.ivy[0], c2: K.leaf[0], vary: 0.3, moss: 0, edge: 0.3, foot: 0, ao: 0.7, top: 0.35, grain: 0.03 }),
    bark: C.mat({ c: lin(0x7d6247), c2: lin(0x5d4836), moss: 0.9, edge: 0.6, drip: 0.4, vary: 0.22, foot: 0.3 }),
    leaf: K.leaf.map((c, i) => C.mat({ c, c2: K.leaf[(i + 1) % K.leaf.length], vary: 0.4, moss: 0, edge: 0.45, foot: 0, ao: 0.8, top: 0.5, grain: 0.03 })),
    ribbon: [0xc2452f, 0xe0b04a, 0x3f8ea0].map((h) => C.mat({ c: lin(h), vary: 0.2, moss: 0, edge: 0, foot: 0, ao: 0.3, airy: true, noSnow: true })),
    wood: C.mat({ c: lin(0x8f7252), c2: lin(0x74604c), vary: 0.42, moss: 0.4, edge: 0.45, drip: 0.6, foot: 0.4 }),
    timber: C.mat({ c: lin(0x6b5138), c2: lin(0x54402e), vary: 0.2, moss: 0.4, edge: 0.5, foot: 0.4 }),
    sail: C.mat({ c: lin(0xe3d6b8), c2: lin(0xc9b48c), vary: 0.12, moss: 0, edge: 0, drip: 0.5, foot: 0, ao: 0.35, airy: true, noSnow: true }),
    gilt: C.mat({ c: lin(0xd0a04a), c2: lin(0xa88a4c), moss: 0, edge: 0.7, drip: 0.25, vary: 0.2 }),
    bronze: C.mat({ c: lin(0x5a8c7c), c2: lin(0x94804a), moss: 0.25, edge: 0.6, drip: 0.5, vary: 0.15 }),
    bone: C.mat({ c: lin(0xd2c6ac), c2: lin(0xb0a48e), moss: 0.7, lichen: 0.35, drip: 0.6, edge: 0.55, vary: 0.2, foot: 0.75, rise: [-0.2, 2.6, 0.72, 1.06] }),
    hide: C.mat({ c: lin(0x7a5540), c2: lin(0x583a30), moss: 0, edge: 0, drip: 0.7, foot: 0, ao: 0.35, vary: 0.18, airy: true, noSnow: true }),
    horn: C.mat({ c: lin(0x84735f), c2: lin(0x5e5046), moss: 0.2, edge: 0.6, drip: 0.5, vary: 0.2 }),
  };
  if (K.danger) dress(C, M, K);
  return M;
}
// q: {kind, v (variant), side (1 or -1: which way round), seed, climate, low, fit (free radius), H (height of a cliff),
// ground(x, z), open(x, z)} -> generator returning {geo, and where things live: perch, lights, leaves, sheet, embers}
export function* sculptLandmark(q) {
  const C = new Clay(q.seed | 0), K = mood(q.climate), M = mats(C, K), G = q.ground || (() => 0), list = SHAPES[q.kind];
  const R = C.rng, i = ((q.v ?? (R() * list.length) | 0) % list.length + list.length) % list.length;
  const o = { low: !!q.low, r: q.r || 6, K, lean: R.in(-0.07, 0.07), turn: R.in(-0.22, 0.22), broken: 1 + (R() * 5 | 0), bites: [] };
  o.side = q.side || (R() < 0.5 ? -1 : 1); o.look = q.look | 0; o.fit = q.fit; o.H = q.H; if (q.open) C.open = q.open;
  if (q.kind === 'colossus' && i === 0) o.bites.push([[-o.side, -0.8, -0.2], -4.0, [o.side * 2.7, 5.2, 0.4, 2.2]]);
  yield;
  const got = list[i](C, M, G, o) || {};
  C.fringe(G, M.ivy, q.low ? 0 : K.snow ? 30 : 90);
  yield;
  return { ...got, geo: yield* C.paint(G, K) };
}
// the same from plain data, as it goes to the worker: grid = {n, half, h, open} samples of the ground round the spot
export function* landmarkJob(q) {
  const { n, half, h, open } = q.grid, k = (n - 1) / (2 * half), at = (v) => Math.max(0, Math.min(n - 1.001, (v + half) * k));
  const ground = (x, z) => { const a = at(x), b = at(z), i = a | 0, j = b | 0, u = a - i, w = b - j, p = j * n + i; return (h[p] * (1 - u) + h[p + 1] * u) * (1 - w) + (h[p + n] * (1 - u) + h[p + n + 1] * u) * w; };
  const got = yield* sculptLandmark({ ...q, ground, open: (x, z) => open[Math.round(at(z)) * n + Math.round(at(x))] === 1 });
  return { ...got, id: q.id };
}
