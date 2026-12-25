// Bodies that are not people (animals and war machines): files from tools/tripo-worker.mjs (SHAPE=dort|makine), moves from dort.js and makine.js,
// baked once into a table that the crowd shader of the workers reads.
import * as THREE from 'three';
import { geometry } from '../isci/isci.js';
import { bodyFile, paint, bumps } from '../isci/dosya.js';
import { dort, KINDS } from './dort.js';
import { makine, MACHINES } from './makine.js';
const WHITE = new THREE.Color(1, 1, 1), wait = {};
export const HERD = {}, BODIES = [...Object.keys(KINDS), ...Object.keys(MACHINES)];
export const loadBody = (name) => wait[name] ||= (async () => {
  const n = 'suru-' + name, [data, map, nor] = await Promise.all([bodyFile(n), paint(n), bumps(n)]);
  return (HERD[name] = { data, map, nor, kit: (KINDS[name] ? dort : makine)(name, data.bones) });
})().catch((err) => { delete wait[name]; throw err; });
export const bodyGeometry = (name, level) => geometry(['body', 'far', 'crowd'][level], WHITE, HERD[name].data);
export function* bakeBody(name) {
  const { kit } = HERD[name], C = kit.clips, W = kit.names.length * 2, H = Object.values(C).reduce((a, c) => a + c.n, 0), D = new Float32Array(W * H * 4), info = {}; let row = 0;
  for (const [k, c] of Object.entries(C)) { info[k] = { row, n: c.n, T: c.T, once: !!c.once, stride: c.stride || 0 }; for (let i = 0; i < c.n; i++, row++) { const { q, p } = kit.pose(k, c.once ? i / (c.n - 1) * c.T : i / c.n * c.T); for (let b = 0; b < q.length; b++) D.set([q[b].x, q[b].y, q[b].z, q[b].w, p[b].x, p[b].y, p[b].z, 1], (row * W + b * 2) * 4); yield; } }
  const tex = new THREE.DataTexture(D, W, H, THREE.RGBAFormat, THREE.FloatType); tex.needsUpdate = true; return { tex, info, rest: kit.names.map(n => kit.R[n].clone()) };
}
// the row of the table for time t (gaits: g = share of the step cycle)
export function rowAt(i, t, g, out, o) { if (i.once) { const f = Math.min(i.n - 1.001, Math.max(0, t / i.T * (i.n - 1))), a = Math.floor(f); out[o] = i.row + a; out[o + 1] = i.row + a + 1; out[o + 2] = f - a; return; } const f = (((i.stride ? g : t / i.T) % 1) + 1) % 1 * i.n, a = Math.min(i.n - 1, Math.floor(f)); out[o] = i.row + a; out[o + 1] = i.row + (a + 1) % i.n; out[o + 2] = f - a; }
