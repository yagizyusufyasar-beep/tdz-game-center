// Aevum - the hour of a match and its sun (view only; no three.js here, a worker reads it too)
export function rng(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// The hour: where the sun stands (azimuth in degrees from +x toward +z, always on the camera's side of a default view, so
// the faces a player sees are lit), its height, its colour and the sky light that fills the shadows. All of them bright.
export const HOURS = [
  { key: 'morning', az: 38, el: 38, sun: 0xfff3d4, fill: 0xb4c9ee, w: 3 },
  { key: 'noon', az: 118, el: 50, sun: 0xfff7e4, fill: 0xb0c6ee, w: 2 },
  { key: 'late', az: 148, el: 41, sun: 0xfff5d8, fill: 0xb2c9ee, w: 4 },
  { key: 'golden', az: 156, el: 37, sun: 0xfff0cc, fill: 0xb6c8ee, w: 2 },
];
// (the Danger Zone stands in one long evening: a low warm sun, violet light in the shadows; only its side turns a little)
const DUSK = { key: 'dusk', az: 150, el: 31, sun: 0xffd2a6, fill: 0xb6b0d6 };
export function hourOf(seed, climate) {
  const r = rng((seed | 0) ^ 0x5bd1e995)();
  if (climate === 'danger') return { ...DUSK, az: DUSK.az + (r - 0.5) * 16 };
  let v = r * HOURS.reduce((a, h) => a + h.w, 0);
  for (const h of HOURS) { v -= h.w; if (v < 0) return h; }
  return HOURS[2];
}
export function sunVector(h, out) {
  const a = h.az * Math.PI / 180, e = h.el * Math.PI / 180;
  return out.set(Math.cos(a) * Math.cos(e), Math.sin(e), Math.sin(a) * Math.cos(e));
}
// everything above that shapes the result: what was kept for the next visit is only good for the code that made it (world-ahead.js)
export const recipe = () => [rng, JSON.stringify([HOURS, DUSK]), hourOf, sunVector].join('');
