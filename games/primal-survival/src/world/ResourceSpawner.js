import { B } from './BiomeManager.js';
import { CHUNK, HALF, CHUNKS } from './WorldGenerator.js';
import { RNG, clamp, smoothstep } from '../core/Utils.js';
// Scatter tables: [type, weight, minScale, maxScale, clumping 0..1]. n = placement attempts per 96m chunk.
const TREE = 1;
const SCATTER = {
  [B.BEACH]: { n: 95, t: [['palmA', 7, .8, 1.2, .3], ['palmB', 7, .75, 1.15, .3], ['dryBush', 7, .7, 1.2, .5], ['berry', 5, .8, 1.1, .4], ['rockA', 5, .5, 1.6, .5], ['pebbles', 12, .9, 1.3, 0], ['sticks', 12, .9, 1.3, 0], ['log', 1.5, .6, .9, 0], ['fern', 7, .7, 1.1, .6], ['bones', .5, .7, 1, 0]] },
  [B.GRASSLAND]: { n: 150, t: [['acacia', 5, .8, 1.3, .6], ['oak', 5.5, .75, 1.25, .75], ['berry', 13, .8, 1.25, .5], ['bush', 9, .7, 1.2, .6], ['duskBush', 2.4, .8, 1.1, .7], ['flowerA', 15, .9, 1.4, .7], ['flowerB', 15, .9, 1.4, .7], ['rockA', 5, .6, 2.1, .4], ['rockB', 3, .6, 2, .5], ['pebbles', 9, .9, 1.4, 0], ['sticks', 7, .9, 1.3, 0], ['log', 1.3, .7, 1, 0], ['bones', .7, .8, 1.3, 0], ['mushroom', 1.6, .8, 1.3, .8], ['metal', .5, .8, 1.1, 0]] },
  [B.JUNGLE]: { n: 285, t: [['jungleA', 13, .8, 1.25, .1], ['jungleC', 8, .8, 1.2, .1], ['jungleB', 19, .7, 1.25, .1], ['palmB', 6, .8, 1.3, .3], ['fern', 26, .8, 1.5, .3], ['fernBig', 21, .8, 1.5, .3], ['bush', 13, .8, 1.4, .3], ['berry', 10, .8, 1.2, .3], ['duskBush', 2.6, .8, 1.1, .5], ['flowerA', 7, 1, 1.5, .5], ['mushroom', 4, .9, 1.6, .5], ['log', 2, .8, 1.2, 0], ['rockB', 5, .6, 2.2, .3], ['sticks', 6, 1, 1.4, 0], ['pebbles', 4, .9, 1.3, 0]] },
  [B.PINE]: { n: 205, t: [['pineA', 24, .7, 1.25, .25], ['pineB', 24, .7, 1.3, .25], ['oak', 3, .7, 1, .6], ['fern', 13, .8, 1.3, .4], ['bush', 6, .7, 1.1, .4], ['berry', 8, .8, 1.1, .4], ['duskBush', 4, .8, 1.1, .5], ['mushroom', 6, .9, 1.7, .6], ['log', 3, .8, 1.3, 0], ['rockA', 7, .7, 2.6, .3], ['rockB', 5, .7, 2.6, .3], ['metal', 1.6, .8, 1.2, .3], ['sticks', 7, 1, 1.4, 0], ['pebbles', 6, 1, 1.4, 0], ['bones', .4, .8, 1.2, 0]] },
  [B.SWAMP]: { n: 170, t: [['stilt', 23, .7, 1.2, .2], ['dead', 5, .7, 1.1, .3], ['reeds', 26, .8, 1.3, .4], ['fern', 13, .9, 1.5, .4], ['fernBig', 9, .8, 1.3, .4], ['mushroom', 7, 1, 2, .5], ['glowcap', 3.4, .8, 1.3, .7], ['duskBush', 6, .8, 1.2, .4], ['berry', 5, .8, 1.1, .4], ['log', 4, .8, 1.2, 0], ['bones', 1, .8, 1.3, 0], ['sticks', 7, 1, 1.4, 0], ['rockB', 3, .6, 1.5, 0]] },
  [B.MOUNTAIN]: { n: 105, t: [['pineB', 10, .5, .9, .6], ['rockA', 19, .8, 3.6, .3], ['rockB', 17, .8, 3.4, .3], ['metal', 7, .9, 1.5, .4], ['crystal', 1.8, .8, 1.3, .7], ['obsidian', 1, .8, 1.2, .8], ['pebbles', 12, 1, 1.5, 0], ['dryBush', 9, .6, 1, .5], ['flowerA', 6, .7, 1, .7], ['dead', 2, .6, .9, .5], ['bones', .6, .8, 1.2, 0]] },
  [B.SNOW]: { n: 85, t: [['pineSnow', 15, .55, 1.05, .65], ['rockA', 14, .8, 4, .3], ['rockB', 12, .8, 3.8, .3], ['metal', 7, .9, 1.6, .4], ['crystal', 6, .9, 1.7, .6], ['pebbles', 8, 1, 1.4, 0], ['dead', 3, .6, .9, .5], ['bones', 1, .9, 1.4, 0], ['richMetal', 1.6, .9, 1.4, .6]] },
  [B.VOLCANIC]: { n: 95, t: [['charred', 11, .6, 1.1, .5], ['rockBasalt', 28, .7, 3.6, .3], ['obsidian', 9, .9, 1.8, .5], ['richMetal', 4, .9, 1.5, .5], ['metal', 4, .9, 1.4, .4], ['bones', 2, .9, 1.5, 0], ['pebbles', 9, 1, 1.5, 0], ['crystal', 1, .8, 1.2, .8]] },
  [B.BADLANDS]: { n: 105, t: [['cactus', 14, .7, 1.4, .4], ['dryBush', 19, .7, 1.2, .4], ['rockRed', 22, .7, 3.4, .3], ['metal', 6, .9, 1.4, .4], ['bones', 3, .9, 1.7, 0], ['dead', 5, .6, .9, .4], ['pebbles', 13, 1, 1.5, 0], ['obsidian', 1.4, .8, 1.3, .7], ['berry', 2.4, .7, .9, .6]] }
};
const SHALLOW = [['reeds', 9, .8, 1.2, .3], ['lily', 7, .8, 1.3, .5]], DEEP = [['kelp', 34, .8, 1.7, .5], ['coralA', 14, .8, 2, .6], ['coralB', 14, .8, 2, .6], ['clams', 7, .8, 1.2, .4], ['rockA', 8, .8, 3, .3], ['oil', 2.4, .9, 1.4, .5], ['metal', 1.4, .8, 1.3, .4]];
// Extra ground cover, all of it harvestable.
const UNDER = { [B.JUNGLE]: [330, ['fern', 'fern', 'fernBig', 'fernBig', 'bush', 'fern', 'flowerA']], [B.PINE]: [150, ['fern', 'fern', 'bush', 'fern', 'sticks']], [B.SWAMP]: [170, ['reeds', 'fern', 'fernBig', 'reeds']], [B.GRASSLAND]: [70, ['flowerA', 'flowerB', 'bush', 'dryBush']], [B.BEACH]: [55, ['dryBush', 'pebbles', 'fern', 'sticks', 'dryBush']], [B.MOUNTAIN]: [40, ['flowerA', 'dryBush', 'pebbles']], [B.BADLANDS]: [50, ['dryBush', 'pebbles']] };
const FLOATY = new Set(['lily']);
export const TREES = new Set(['palmA', 'palmB', 'jungleA', 'jungleB', 'jungleC', 'acacia', 'oak', 'pineA', 'pineB', 'pineSnow', 'stilt', 'dead', 'charred', 'cactus']);

// Harvest rules. Tool class → {dmg to node, item: average yield per hit}. `grab` nodes are collected by hand in one action.
const tree = (hp, o = {}) => ({ label: 'Tree', hp, respawn: 520, sfx: 'chop', dust: '#8a6b45', tools: { hatchet: { dmg: 10, wood: 4.2, thatch: 2, ...o }, pick: { dmg: 8, wood: 1.4, thatch: 5 }, blade: { dmg: 6, wood: 1.6, thatch: 1.6 }, hand: { dmg: 5, wood: 1, thatch: 2.6 }, dino: { dmg: 22, wood: 7, thatch: 5 } } });
const rock = (label, hp, main, o) => ({ label, hp, respawn: 640, sfx: 'mine', dust: '#a49b8e', tools: main, ...o });
export const NODES = {
  tree: tree(100), bigTree: tree(190), log: { ...tree(60), label: 'Fallen Log' }, cactus: { ...tree(50), label: 'Cactus', tools: { hatchet: { dmg: 12, fiber: 3, wood: 1.5 }, pick: { dmg: 9, fiber: 3 }, blade: { dmg: 10, fiber: 4 }, hand: { dmg: 4, fiber: 1.5, selfHurt: 3 }, dino: { dmg: 25, fiber: 8, wood: 3 } } },
  stone: rock('Boulder', 110, { pick: { dmg: 9, stone: 4.2, flint: 1.3 }, hatchet: { dmg: 7, stone: 1.2, flint: 3.4 }, blade: { dmg: 3, stone: .7 }, dino: { dmg: 20, stone: 9, flint: 3 } }),
  metal: rock('Ore Vein', 120, { pick: { dmg: 9, metal_ore: 2.5, stone: 1.6 }, hatchet: { dmg: 7, metal_ore: .8, stone: 1.4, flint: .8 }, dino: { dmg: 20, metal_ore: 6, stone: 3 } }), richMetal: rock('Rich Ore Vein', 150, { pick: { dmg: 8, metal_ore: 4.6, stone: .6 }, hatchet: { dmg: 6, metal_ore: 1.6 }, dino: { dmg: 18, metal_ore: 10 } }, { respawn: 900 }),
  crystal: rock('Crystal Cluster', 80, { pick: { dmg: 9, crystal: 2.8 }, hatchet: { dmg: 7, crystal: 1 }, dino: { dmg: 18, crystal: 6 } }, { respawn: 800, dust: '#a8e0f0' }), obsidian: rock('Obsidian Outcrop', 90, { pick: { dmg: 8, obsidian: 2.4 }, hatchet: { dmg: 5, obsidian: .7 }, dino: { dmg: 16, obsidian: 5 } }, { respawn: 800, dust: '#2a2433' }),
  oil: rock('Oil Seep', 80, { pick: { dmg: 10, oil: 2.2 }, hatchet: { dmg: 8, oil: 1 }, dino: { dmg: 18, oil: 5 } }, { respawn: 800, dust: '#1a181c' }), bones: rock('Old Bones', 50, { pick: { dmg: 10, keratin: 1.5, bone: 2 }, hatchet: { dmg: 10, keratin: 1, bone: 2.4 }, blade: { dmg: 8, bone: 1.6 }, dino: { dmg: 20, bone: 5, keratin: 3 } }, { dust: '#d9d0b8' }),
  berry: { label: 'Berry Bush', grab: { sunberry: [3, 6], emberberry: [1, 4], duskberry: [0, 1], fiber: [2, 4], plant_seed: .22 }, respawn: 300, sfx: 'rustle' }, bush: { label: 'Bush', grab: { fiber: [5, 9], sunberry: [0, 2], thatch: [0, 1] }, respawn: 300, sfx: 'rustle' }, dryBush: { label: 'Dry Brush', grab: { fiber: [3, 6], thatch: [1, 3] }, respawn: 300, sfx: 'rustle' }, duskBush: { label: 'Duskberry Bush', grab: { duskberry: [4, 8], fiber: [2, 3], plant_seed: .15 }, respawn: 380, sfx: 'rustle' },
  fern: { label: 'Fern', grab: { fiber: [3, 6] }, respawn: 260, sfx: 'rustle' }, flower: { label: 'Wildflowers', grab: { fiber: [1, 3], plant_seed: .3, emberberry: [0, 1] }, respawn: 260, sfx: 'rustle' }, mushroom: { label: 'Mushrooms', grab: { mushroom: [2, 4] }, respawn: 420, sfx: 'rustle' }, glowcap: { label: 'Glowcaps', grab: { rare_mushroom: [1, 3] }, respawn: 700, sfx: 'rustle' }, reeds: { label: 'Reeds', grab: { fiber: [5, 9], thatch: [2, 4] }, respawn: 300, sfx: 'rustle' }, kelp: { label: 'Kelp', grab: { fiber: [4, 8] }, respawn: 300, sfx: 'rustle' }, clams: { label: 'Pearl Clams', grab: { pearl: [1, 3], chitin: [0, 2] }, respawn: 700, sfx: 'mine' },
  sticks: { label: 'Loose Branches', grab: { wood: [2, 4], thatch: [1, 3] }, respawn: 260, sfx: 'rustle' }, pebbles: { label: 'Loose Stones', grab: { stone: [2, 4], flint: [1, 2] }, respawn: 260, sfx: 'stone' }
};
const MAP = { jungleA: 'bigTree', jungleC: 'bigTree', stilt: 'bigTree', rockA: 'stone', rockB: 'stone', rockRed: 'stone', rockBasalt: 'stone', fernBig: 'fern', flowerA: 'flower', flowerB: 'flower' };
export const nodeOf = t => NODES[MAP[t] || t] || (TREES.has(t) ? NODES.tree : null);

export class ResourceSpawner {
  constructor(game) {
    this.game = game; this.gen = game.gen; this.hot = []; const r = new RNG(this.gen.seed + 55), g = this.gen; // hidden, resource-rich pockets
    for (let n = 0, guard = 0; n < 16 && guard < 4000; guard++) { const x = r.range(-1250, 1250), z = r.range(-1250, 1250), b = g.biomeAt(x, z); if (g.depthAt(x, z) > -.5 || g.slopeAt(x, z) > .55 || this.hot.some(h => Math.hypot(h.x - x, h.z - z) < 230) || b === B.BEACH) continue; this.hot.push({ x, z, type: b === B.VOLCANIC ? 'obsidian' : b === B.SNOW || r.chance(.35) ? 'crystal' : b === B.SWAMP ? 'glowcap' : 'richMetal' }); n++; }
    const cove = g.places.find(p => p.id === 'glass'); this.hot.push({ x: cove.x, z: cove.z, type: 'crystal', n: 12 });
  }
  scatter(cx, cz) { // deterministic contents of one chunk
    const g = this.gen, r = g.rngFor(cx, cz, 7), ox = cx * CHUNK - HALF, oz = cz * CHUNK - HALF, out = [], taken = []; let id = 0;
    const place = (type, x, z, s, ry, y, water) => { const isTree = TREES.has(type); out.push({ t: type, x, z, y: y ?? g.heightAt(x, z) - (isTree ? .05 : .06) * s, r: ry, s, sy: s * (isTree ? r.range(.88, 1.14) : r.range(.9, 1.1)), id: cx + '_' + cz + '_' + (id++), hue: r.next(), water }); };
    const mid = g.biomeAt(ox + CHUNK / 2, oz + CHUNK / 2), N = Math.max(120, SCATTER[mid]?.n || 0, SCATTER[g.biomeAt(ox + 10, oz + 10)]?.n || 0, SCATTER[g.biomeAt(ox + 86, oz + 86)]?.n || 0);
    for (let k = 0; k < N; k++) {
      const x = ox + r.next() * CHUNK, z = oz + r.next() * CHUNK, roll = r.next(), sroll = r.next(), ry = r.next() * 6.283, clumpRoll = r.next(), b = g.biomeAt(x, z), h = g.heightAt(x, z), w = g.waterAt(x, z), dep = w - h, S = SCATTER[b]; let list;
      if (dep > 2 && dep < 34) list = DEEP; else if (dep > .15 && dep < .9 && (w > 0 || b === B.SWAMP)) list = clumpRoll < .5 ? SHALLOW : (b === B.SWAMP ? S.t : null); else if (dep < -.05 && S && h > -1) { if (k >= S.n) continue; list = S.t; } if (!list) continue;
      let sum = 0; for (const e of list) sum += e[1]; let q = roll * sum, e = list[0]; for (const c of list) { q -= c[1]; if (q <= 0) { e = c; break; } }
      const [type, , s0, s1, clump] = e; if (type === 'kelp' && dep < 5.5 || /coral|oil/.test(type) && dep < 3) continue; const dens = smoothstep(-.35, .35, g.n2.n2(x / 34 + type.length * 9, z / 34 + type.charCodeAt(0))); if (clumpRoll < clump * (1 - dens) * 1.15) continue;
      const slope = g.slopeAt(x, z), isTree = TREES.has(type); if (slope > (isTree ? .62 : /rock|metal|richMetal|crystal|obsidian/.test(type) ? 1.1 : .75)) continue;
      const s = s0 + (s1 - s0) * sroll * sroll, rad = isTree ? 3.4 : /rock|metal|Metal/.test(type) ? s * 1.4 : .8; if (g.places.some(p => p.pad && Math.hypot(p.x - x, p.z - z) < p.pad + (isTree ? 2 : 0) && p.type !== 'vista')) continue; if (Math.hypot(x - g.start.x, z - g.start.z) < 5) continue;
      if (rad > 1 && taken.some(t => (t[0] - x) ** 2 + (t[1] - z) ** 2 < (t[2] + rad) ** 2 * (isTree ? .55 : .8))) continue; if (rad > 1) taken.push([x, z, rad]);
      place(type, x, z, s, ry, FLOATY.has(type) ? w : undefined, dep > .15);
    }
    const U = UNDER[mid]; if (U) for (let k = 0; k < U[0]; k++) { const x = ox + r.next() * CHUNK, z = oz + r.next() * CHUNK, t = U[1][Math.floor(r.next() * U[1].length)], q = r.next(), a = r.next() * 6.283, b = g.biomeAt(x, z), n = g.n2.n2(x / 19 + 40, z / 19); if (!UNDER[b] || q < .25 - n * .9 || g.depthAt(x, z) > -.12 || g.slopeAt(x, z) > .8 || Math.hypot(x - g.start.x, z - g.start.z) < 6 || g.places.some(p => p.pad && Math.hypot(p.x - x, p.z - z) < p.pad && p.type !== 'vista')) continue; place(b === mid ? t : 'fern', x, z, .6 + q * .75, a); }
    for (const h of this.hot) { if (h.x < ox || h.x >= ox + CHUNK || h.z < oz || h.z >= oz + CHUNK) continue; for (let k = 0; k < (h.n || 7); k++) { const a = r.next() * 6.283, d = r.range(2, 11), x = clamp(h.x + Math.cos(a) * d, ox, ox + CHUNK - .1), z = clamp(h.z + Math.sin(a) * d, oz, oz + CHUNK - .1); if (g.depthAt(x, z) > 0) continue; place(h.type, x, z, r.range(.9, 1.6), a); } }
    return out;
  }
}
