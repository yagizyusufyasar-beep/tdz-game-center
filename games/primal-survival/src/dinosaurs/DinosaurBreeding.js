import { clamp, pick, rnd, dist2D } from '../core/Utils.js';
import { SPECIES, EGG_LAYER, INCUBATION } from './SpeciesDatabase.js';
import { STAT_KEYS } from './DinosaurStats.js';
// Mating, inheritance with mutations, incubation and the care loop for young animals.
export const GROW_TIME = sp => clamp(260 + SPECIES[sp].hp * .35, 280, 900); // seconds from baby to adult
export class DinosaurBreeding {
  constructor(game) { this.game = game; this.pairs = new Map(); this.eggs = []; this.acc = 0; }
  compatible(a, b) { const n = this.game.time.total; return a !== b && a.sp === b.sp && a.sex !== b.sex && a.tamed && b.tamed && a.growth >= 1 && b.growth >= 1 && a.mating && b.mating && a.breedReady <= n && b.breedReady <= n && !a.rider && !b.rider; }
  update(dt) {
    this.acc += dt; if (this.acc < .5) return; const d = this.acc, T = this.game.dinos.tames(), live = new Set(); this.acc = 0;
    for (const f of T) if (f.sex === 'F' && f.mating) { const m = T.find(o => this.compatible(f, o) && dist2D(o.pos, f.pos) < 14 + f.radius * 2); if (!m) { f.matePct = 0; continue; } const k = f.id + m.id, pr = (this.pairs.get(k) || 0) + d / 40; live.add(k); f.matePct = m.matePct = clamp(pr); if (Math.random() < .3) this.game.fx.hearts(f.center()); if (pr >= 1) { this.pairs.delete(k); this.conceive(f, m); } else this.pairs.set(k, pr); }
    for (const k of this.pairs.keys()) if (!live.has(k)) this.pairs.delete(k); this.updateEggs(d);
  }
  // Each stat comes from the stronger parent 65% of the time, with a 4.5% chance per stat to mutate beyond both.
  inherit(f, m) {
    const points = {}, tint = {}; let mut = 0; for (const k of STAT_KEYS) { const a = f.stats.points[k], b = m.stats.points[k]; points[k] = Math.random() < .65 ? Math.max(a, b) : Math.min(a, b); if (Math.random() < .045) { points[k] += 2; mut++; } }
    for (const k of ['h', 's', 'l']) tint[k] = Math.random() < .5 ? f.tint[k] : m.tint[k]; if (mut) { tint.h = clamp(tint.h + rnd(-.16, .16), -.3, .3); tint.l = clamp(tint.l + rnd(-.25, .25), -.45, .5); tint.s = clamp(tint.s + rnd(-.3, .3), -.5, .5); }
    return { sp: f.sp, points, level: 1 + STAT_KEYS.reduce((s, k) => s + points[k], 0), tint, mutations: Math.max(f.mutations, m.mutations) + mut, newMut: mut, generation: Math.max(f.generation, m.generation) + 1, parents: [f.name, m.name] };
  }
  conceive(f, m) {
    const g = this.game, n = g.time.total; f.breedReady = n + 600; m.breedReady = n + 300; f.mating = m.mating = false; f.matePct = m.matePct = 0; const genes = this.inherit(f, m);
    if (EGG_LAYER(f.sp)) { const a = f.yaw + Math.PI, r = f.radius + 1; this.addEgg({ genes, pos: [f.pos.x + Math.sin(a) * r, 0, f.pos.z + Math.cos(a) * r], progress: 0, health: 1 }); g.ui.notify(`${f.name} laid a fertilised egg. Keep it at the right temperature!`, 'tame'); }
    else { this.birth(genes, f.pos.x + 1.5, f.pos.z + 1.5, f.pos.y); g.ui.notify(`${f.name} gave birth!`, 'tame'); } g.events.emit('bred', f, m);
  }
  addEgg(e) { const g = this.game; e.id ||= 'egg' + Math.random().toString(36).slice(2, 8); e.pos[1] = g.groundAt(e.pos[0], e.pos[2], (e.pos[1] || 1e4) + 1.5); e.size = clamp(Math.cbrt(SPECIES[e.genes.sp].hp) * .045, .14, .75); e.mesh = g.itemModels.egg(e.genes.sp, e.size); e.mesh.position.set(...e.pos); g.sm.scene.add(e.mesh); this.eggs.push(e); return e; }
  temperatureAt(e) { const g = this.game, [x, y, z] = e.pos; if (e.warm) { const [a, b] = INCUBATION(e.genes.sp); return (a + b) / 2; } return g.biomes.airTemperature(x, y, z, g.time.daylight, g.weather) + g.building.heatAt(x, y, z) + (g.building.isSheltered(x, y, z) ? 3 : 0); }
  updateEggs(d) {
    const g = this.game; for (const e of this.eggs.slice()) {
      const [a, b] = INCUBATION(e.genes.sp), t = e.temp = this.temperatureAt(e); e.ok = t >= a && t <= b; if (e.ok) { e.progress += d / (70 + SPECIES[e.genes.sp].hp * .06); e.health = Math.min(1, e.health + d * .002); } else e.health -= d * .0045 * clamp((t < a ? a - t : t - b) / 6, .3, 2);
      e.mesh.rotation.z = e.progress > .85 ? Math.sin(g.time.total * 18) * .08 : 0; if (e.health <= 0) { this.removeEgg(e); g.ui.notify(`The ${SPECIES[e.genes.sp].name} egg did not survive`, 'bad'); } else if (e.progress >= 1) { this.removeEgg(e); this.birth(e.genes, e.pos[0], e.pos[2], e.pos[1]); g.ui.notify(`A baby ${SPECIES[e.genes.sp].name} hatched! Feed it.`, 'tame'); g.events.emit('hatched', e.genes.sp); }
    }
  }
  removeEgg(e) { this.game.sm.scene.remove(e.mesh); this.eggs.splice(this.eggs.indexOf(e), 1); }
  pickUp(e) { const g = this.game; if (g.player.inv.add('fertile_egg', 1, { genes: e.genes, progress: e.progress, health: e.health })) { g.ui.notify('Inventory full', 'bad'); return; } this.removeEgg(e); g.ui.notify('Picked up fertilised egg', 'item'); }
  birth(genes, x, z, y = 1e4) { const g = this.game, d = g.dinos.spawn({ species: genes.sp, level: genes.level, points: { ...genes.points }, tint: genes.tint, pos: [x, g.groundAt(x, z, y + 2), z], growth: .01, tamed: true, generation: genes.generation, mutations: genes.mutations, parents: genes.parents, name: 'Baby ' + SPECIES[genes.sp].name, careT: g.time.total + 50 }); d.food = d.max('food') * .5; d.stats.bonus = 1; g.dinos.registerTame(d); g.fx.hearts(d.center()); if (genes.newMut) g.ui.notify(`Mutation! ${genes.newMut} stat${genes.newMut > 1 ? 's' : ''} improved beyond both parents`, 'tame'); return d; }
  grow(d, dt) {
    const g = this.game, before = d.stage, frac = d.hp / d.max('hp'), n = g.time.total; if (d.food > 0) { d.growth = Math.min(1, d.growth + dt / GROW_TIME(d.sp)); d.hp = frac * d.max('hp'); d.applyScale(); }
    if (d.growth >= 1) { g.ui.notify(`${d.name} is fully grown`, 'tame'); g.events.emit('grown', d); d.careNeed = null; return; } if (before !== d.stage) g.ui.notify(`${d.name} is now a ${d.stage.toLowerCase()}`, 'tame');
    if (!d.careNeed && n > d.careT && d.growth < .95) { d.careNeed = pick(['cuddle', 'treat', 'walk']); d.walkD = 0; g.ui.notify(`${d.name} wants ${{ cuddle: 'a cuddle', treat: 'a treat from your hand', walk: 'a walk with you' }[d.careNeed]}`, 'tame'); } if (d.careNeed === 'walk' && d.distP < 12) { d.walkD += g.player.speed2D * dt; if (d.walkD > 60) this.care(d); }
  }
  care(d) {
    const g = this.game; if (!d.careNeed) return; if (d.careNeed === 'treat') { const f = g.player.inv.slots.find(s => s && d.accepts(s.id)); if (!f) { g.ui.notify(`${d.name} wants food you are not carrying`, 'bad'); return; } g.player.inv.remove(f.id, 1); d.food = Math.min(d.max('food'), d.food + 40); }
    d.careNeed = null; d.imprint = Math.min(1, d.imprint + .2); d.careT = g.time.total + GROW_TIME(d.sp) * .17; g.fx.hearts(d.headPos()); d.call(.6); g.ui.notify(`Bond with ${d.name}: ${Math.round(d.imprint * 100)}%`, 'tame'); g.progress.xp(12);
  }
  serialize() { return this.eggs.map(({ id, genes, pos, progress, health }) => ({ id, genes, pos, progress, health })); }
}
