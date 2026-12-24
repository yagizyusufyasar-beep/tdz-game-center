import { RECIPES } from './RecipeDatabase.js';
// Timed crafting queue. Ingredients are taken when queued and refunded on cancel.
export class CraftingSystem {
  constructor(game) { this.game = game; this.queue = []; this.known = new Set(Object.values(RECIPES).filter(r => !r.pts && !r.needs).map(r => r.id)); }
  get R() { return RECIPES; }
  has(id) { const r = RECIPES[id]; return this.known.has(id) || (!r.pts && r.needs && this.known.has(r.needs)); }
  learnable(id) { const r = RECIPES[id], g = this.game; if (this.has(id)) return 'known'; if (g.progress.level < r.lvl) return `Requires level ${r.lvl}`; if (r.needs && !this.has(r.needs)) return `Requires ${g.items[r.needs].name}`; if (g.progress.points < r.pts) return `Requires ${r.pts} insight points`; return null; }
  learn(id) { const why = this.learnable(id); if (why) return why; this.game.progress.points -= RECIPES[id].pts; this.known.add(id); this.game.audio.play('discover'); this.game.events.emit('learn', id); return null; }
  max(id) { const r = RECIPES[id], inv = this.game.player.inv; let n = 99; for (const k in r.cost) n = Math.min(n, Math.floor(inv.count(k) / r.cost[k])); return n; }
  status(id) { const r = RECIPES[id]; if (!this.has(id)) return 'Not learned yet'; if (!this.game.building.stationsNear(this.game.player.pos).has(r.station)) return `Stand near a ${this.game.items[r.station].name}`; if (this.max(id) < 1) return 'Missing materials'; return null; }
  start(id, n = 1) { const g = this.game, r = RECIPES[id], why = this.status(id); if (why) { g.ui.notify(why, 'bad'); g.audio.play('bad'); return false; } n = Math.min(n, this.max(id)); for (let i = 0; i < n; i++) g.player.inv.pay(r.cost); const q = this.queue.find(e => e.id === id); if (q) q.n += n; else this.queue.push({ id, n, t: 0 }); g.audio.play('ui'); return true; }
  cancel(i) { const q = this.queue[i]; if (!q) return; this.queue.splice(i, 1); const c = RECIPES[q.id].cost; for (const k in c) this.game.player.give(k, c[k] * q.n, true); }
  get progress() { const q = this.queue[0]; return q ? q.t / (RECIPES[q.id].time * this.game.progress.mod('craft')) : 0; }
  update(dt) {
    const q = this.queue[0], g = this.game; if (!q) return; const r = RECIPES[q.id]; if (r.station !== 'hand' && !g.building.stationsNear(g.player.pos, 9).has(r.station)) { q.paused = true; return; } q.paused = false; const T = r.time * g.progress.mod('craft'); q.snd = (q.snd || 0) - dt; if (q.snd <= 0) { q.snd = 1.4; g.audio.play(r.station === 'smithy' ? 'forge' : 'craft', g.player.pos, .5); } q.t += dt; if (q.t < T) return; q.t = 0; q.n--; if (q.n <= 0) this.queue.shift(); g.player.give(q.id, r.n); const cost = Object.values(r.cost).reduce((a, b) => a + b, 0); g.progress.xp(1.5 + r.lvl * .35 + Math.min(12, cost * .06)); g.events.emit('craft', q.id, r.n);
  }
  serialize() { return { known: [...this.known], queue: this.queue.map(q => ({ id: q.id, n: q.n, t: q.t })) }; }
  load(o) { this.known = new Set([...this.known, ...o.known.filter(k => RECIPES[k])]); this.queue = o.queue.filter(q => RECIPES[q.id]); }
}
