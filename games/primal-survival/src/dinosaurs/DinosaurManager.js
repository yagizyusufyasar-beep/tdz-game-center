import { Dinosaur } from './Dinosaur.js';
import { SPECIES, SPECIES_IDS } from './SpeciesDatabase.js';
import { PREDATOR } from './DinosaurBehavior.js';
import { BIOMES } from '../world/BiomeManager.js';
import { clamp, dist2D, rnd, rndInt, weightedPick, uid } from '../core/Utils.js';
// Owns every creature: population control around the player, herds, nests and tame bookkeeping.
export class DinosaurManager {
  constructor(game) { this.game = game; this.list = []; this.timer = 0; this.seen = new Set(); this.graves = []; this.nests = new Map(); }
  get cap() { return this.game.sm.gfx.creatures; }
  spawn(o) { const d = new Dinosaur(this.game, o); this.list.push(d); this._t = null; return d; }
  remove(d) { const i = this.list.indexOf(d); if (i >= 0) this.list.splice(i, 1); this._t = null; d.dispose(); }
  tames() { return this._t ||= this.list.filter(d => d.tamed && !d.dead); }
  registerTame(d) { this._t = null; this.seen.add(d.sp); }
  herd(d) { return d.herdId ? this.list.filter(o => o.herdId === d.herdId && !o.dead) : [d]; }
  leader(d) { return d.herdId ? this.list.find(o => o.herdId === d.herdId && !o.dead && !o.unconscious) : null; }
  packOn(t, d) { return this.list.filter(o => o.ai.target === t && o.sp === d.sp && !o.dead).sort((a, b) => a.id < b.id ? -1 : 1); }
  countNear(d, r) { let n = 0; for (const o of this.list) if (o !== d && o.sp === d.sp && !o.dead && o.tamed === d.tamed && dist2D(o.pos, d.pos) < r) n++; return n; }
  logLoss(d) { this._t = null; this.graves.push({ name: d.name, sp: d.sp, level: d.level, day: this.game.time.day }); if (this.graves.length > 20) this.graves.shift(); }
  danger(x, z) { const g = this.game.gen; return clamp((Math.hypot(x - g.start.x, z - g.start.z) - 120) / 1500) * 1.3 + BIOMES[g.biomeAt(x, z)].danger * .5; }
  levelAt(x, z) { return clamp(Math.round(rnd(1, 4 + this.danger(x, z) * 13 + this.game.progress.level * .25)), 1, 45); }
  table(biome, x, z) { const dg = this.danger(x, z), t = [], night = this.game.time.isNight; for (const id of SPECIES_IDS) { const s = SPECIES[id], w = s.biomes?.[biome]; if (!w || (s.minDanger && dg < s.minDanger) || (dg < .32 && s.group === 'carnivore' && id !== 'dilo')) continue; t.push([id, w * (s.nocturnal ? (night ? 1.6 : .7) : 1)]); } return t; }
  waterTable(depth) { return SPECIES_IDS.filter(id => SPECIES[id].water && depth > SPECIES[id].minDepth).map(id => [id, SPECIES[id].water]); }
  populate(burst = false) {
    const g = this.game, p = g.player; if (p.zone) return; const wild = this.list.filter(d => !d.tamed && !d.dead && !d.zone); if (wild.length >= this.cap) return; const pred = wild.filter(d => PREDATOR(d) || d.def.temper === 'territorial').length, apex = wild.filter(d => d.def.temper === 'apex').length, wet = wild.filter(d => d.def.group === 'aquatic').length;
    for (let tr = 0; tr < 12; tr++) {
      const a = rnd(0, 6.28), R = rnd(burst ? 45 : 75, 185), x = p.pos.x + Math.sin(a) * R, z = p.pos.z + Math.cos(a) * R; if (!g.gen.inBounds(x, z) || (!burst && R < 120 && Math.cos(a - p.camYaw) > .5)) continue; const dep = g.gen.depthAt(x, z); let sp;
      if (dep > 3.2 && g.gen.waterAt(x, z) === 0) { const t = this.waterTable(dep); if (!t.length || wet > this.cap * (p.swimming ? .5 : .28)) continue; sp = weightedPick(t); } else if (dep > 5) { if (Math.random() > .3 || wet > 5) continue; sp = 'ichthy'; } else { if (dep > .1 || g.gen.slopeAt(x, z) > .75) continue; const t = this.table(g.gen.biomeAt(x, z), x, z); if (!t.length) continue; sp = weightedPick(t); }
      const s = SPECIES[sp], pr = PREDATOR({ def: s, sp }) || s.temper === 'territorial'; if ((pr && s.group !== 'aquatic' && pred >= this.cap * .3) || (s.temper === 'apex' && apex >= 2) || (burst && pr && R < 90) || g.building.near(x, z, 28) || wild.filter(d => d.sp === sp).length >= 9) continue; this.spawnHerd(sp, x, z); return;
    }
  }
  spawnHerd(sp, x, z, n, lvl) {
    const g = this.game, s = SPECIES[sp], id = uid(), N = n || rndInt(...s.herd), out = [], aq = s.group === 'aquatic';
    for (let i = 0; i < N; i++) {
      const px = x + (i ? rnd(-9, 9) : 0), pz = z + (i ? rnd(-9, 9) : 0), dep = g.gen.depthAt(px, pz); if (aq ? dep < s.minDepth * .7 : dep > .4) continue; const juv = !aq && i > 0 && N > 2 && s.group === 'herbivore' && Math.random() < .22;
      const d = this.spawn({ species: sp, level: lvl || this.levelAt(px, pz), pos: [px, aq ? g.gen.waterAt(px, pz) - Math.min(dep * .5, 9) : g.gen.heightAt(px, pz), pz], herdId: id, growth: juv ? rnd(.3, .6) : 1 }); if (s.group === 'flyer' && Math.random() < .65) { d.pos.y += 22; d.mode = 'fly'; d.ai.airT = rnd(20, 60); } out.push(d);
    } return out;
  }
  // Nest guardians return each time the player approaches.
  updateNests() { const g = this.game, p = g.player; if (p.zone) return; for (const n of g.gen.places) if (n.type === 'nest') { const ds = Math.hypot(n.x - p.pos.x, n.z - p.pos.z); if (ds > 170 || ds < 45 || g.time.total < (this.nests.get(n.id) || 0) || this.list.some(d => d.nest === n.id && !d.dead)) continue; this.nests.set(n.id, g.time.total + 420); for (const d of this.spawnHerd(n.species, n.x, n.z, { parasaur: 5, raptor: 4, argentavis: 3, rex: 2 }[n.species] || 3)) { d.nest = n.id; d.home.set(n.x, n.y, n.z); } } }
  hearNoise(pos, r, kind) { for (const d of this.list) if (Math.abs(d.pos.x - pos.x) < r && Math.abs(d.pos.z - pos.z) < r) d.ai.hear(pos, r, kind); }
  // Far-away companions keep eating, growing and travelling without full simulation.
  updateRemote(d, dt) {
    const g = this.game, p = g.player; d._far = (d._far || 0) + dt; if (d._far < 1) return; const q = d._far; d._far = 0; d.metabolism(q); if (d.dead || d.zone || d.def.group === 'aquatic') return; const home = d.order.mode === 'home'; if (!home && !(d.order.mode === 'follow' && !p.zone)) return;
    const h = home ? g.building.homePos() || d.home : p.pos, a = Math.atan2(h.x - d.pos.x, h.z - d.pos.z), s = Math.min(dist2D(h, d.pos), d.runSpeed() * .8 * q); d.pos.x += Math.sin(a) * s; d.pos.z += Math.cos(a) * s; d.pos.y = Math.max(g.gen.heightAt(d.pos.x, d.pos.z), g.gen.waterAt(d.pos.x, d.pos.z)); if (home && dist2D(h, d.pos) < 8) d.order = { mode: 'stay', pos: d.pos.toArray() };
  }
  update(dt) {
    const g = this.game, p = g.player; this._t = null; this.timer -= dt; if (this.timer <= 0) { this.timer = .6; this.populate(); this.updateNests(); }
    for (let i = this.list.length - 1; i >= 0; i--) {
      const d = this.list[i], same = d.zone === p.zone; d.distP = same ? d.pos.distanceTo(p.pos) : 9999; d.root.visible = same && d.distP < 420; const keep = d.tamed || d.taming.active || d.alpha; if (d.gone || (!keep && (d.distP > 270 || (d.dead && d.distP > 200)))) { this.remove(d); continue; }
      d.taming.tick(dt); if (d.tamed && !d.dead && d.distP > 260 && !d.rider) { this.updateRemote(d, dt); continue; }
      if (d.distP > 130 && !d.rider && !d.tamed) { d._acc = (d._acc || 0) + dt; if ((g.frame + i) % 3) continue; d.update(d._acc); d._acc = 0; } else d.update(dt); if (d.dead) continue;
      if (d.distP < 45 && !this.seen.has(d.sp)) { this.seen.add(d.sp); g.progress.xp(8 + d.def.xp * .15); g.ui.notify(`New species sighted: ${d.def.name}`, 'discover'); g.events.emit('sighted', d.sp); } if (!d.unconscious && d.distP < 90 && Math.random() < dt * .018) d.call(.7);
    } this.separate();
  }
  separate() { const L = this.list; for (let i = 0; i < L.length; i++) { const a = L[i]; if (a.dead || a.unconscious || a.distP > 100) continue; for (let j = i + 1; j < L.length; j++) { const b = L[j]; if (b.dead || b.unconscious || a.mode !== b.mode) continue; const dx = a.pos.x - b.pos.x, dz = a.pos.z - b.pos.z, m = (a.radius + b.radius) * .95, q = dx * dx + dz * dz; if (q > m * m || q < 1e-4 || Math.abs(a.pos.y - b.pos.y) > a.height + b.height) continue; const d = Math.sqrt(q), o = (m - d) * .24, wa = b.radius / (a.radius + b.radius); if (!a.rider) { a.pos.x += dx / d * o * wa; a.pos.z += dz / d * o * wa; } if (!b.rider) { b.pos.x -= dx / d * o * (1 - wa); b.pos.z -= dz / d * o * (1 - wa); } } } }
  serialize() { return this.list.filter(d => !d.dead && (d.tamed || d.taming.active)).map(d => d.serialize()); }
}
