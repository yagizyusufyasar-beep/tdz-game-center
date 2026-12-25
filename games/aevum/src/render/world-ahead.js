// Aevum - the slow part of the menu village's picture, worked out by the worker that makes the village (demo-worker.js):
// the land past the edge, the drawn heights, what grows where, the ground's vertices, the water's field. No three.js
// here. Renderer.buildWorld takes it; without it the same functions run on the page.
import { coastSmooth } from './coast.js';
import { hourOf, sunVector, recipe as hours } from './hours.js';
import { recipe as layers } from './ground-layers.js';
import { GroundMap, groundInput, recipe as ground } from './ground-map.js';
import { outerHeight, terrainData, outerData, recipe as land } from './terrain-data.js';
import { waterField, recipe as water } from './water-field.js';

const drain = (g) => { let s = g.next(); while (!s.done) s = g.next(); return s.value; };

// (what was kept for the next visit is only good for the code that made it)
export const aheadCode = () => [coastSmooth, hours(), layers(), ground(), land(), water(), worldAhead].join('');

export function worldAhead(game) {
  const map = game.map, N = map.size, { climate, seed } = game.cfg, outer = map.outer || null;
  if (!climate) return { outer };
  const heights = coastSmooth(map), G = new GroundMap({ map, H: heights, climate, seed, ...groundInput(game) });
  drain(G.build());
  G.light(sunVector(hourOf(seed, climate), { set(x, y, z) { return { x, y, z }; } }));
  const out = outerHeight(N, heights, G, outer), terrain = drain(terrainData(N, heights, G, out, climate));
  const beyond = outer && drain(outerData(N, G, outer, out, terrain.lay, climate));
  return { outer, climate, heights, ground: G.data(), terrain, beyond, water: drain(waterField(map, heights)) };
}
