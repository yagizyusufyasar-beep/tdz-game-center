// Aevum - works out the land past a match's edge beside the page (outer-land.js); the same code runs on the page without workers
import { GroundMap } from './ground-map.js';
import { edgeLayers, outerData, outerHeight } from './terrain-data.js';

self.onmessage = ({ data: { id, N, H, map, climate, ground } }) => {
  try {
    const G = GroundMap.from(ground, { map, H, climate }), out = outerHeight(N, H, G, map.outer);
    const g = outerData(N, G, map.outer, out, edgeLayers(N, H, G, out, climate), climate);
    let s = g.next(); while (!s.done) s = g.next();
    self.postMessage({ id, parts: s.value }, s.value.flatMap((p) => [p.pos, p.nrm, p.idx, ...Object.values(p.lay)].map((a) => a.buffer)));
  } catch (err) { self.postMessage({ id, error: String(err && err.message) }); }
};
