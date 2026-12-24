import { clamp } from '../core/Utils.js';
// Tracks a wild creature's path to becoming a companion. Knockout species are fed while unconscious, passive species by hand.
export class DinosaurTaming {
  constructor(d, o) { this.d = d; this.active = false; this.progress = 0; this.eff = 1; this.next = 0; this.trust = 0; this.impatient = 0; if (o) Object.assign(this, o); }
  get method() { return this.d.def.tame.method; }
  get passiveCalm() { return this.method === 'passive' && this.trust > 0; }
  need() { return this.d.def.tame.food * (1 + (this.d.stats.level - 1) * .035); }
  // How much one unit of this item is worth (1 = favourite food).
  value(id) { const t = this.d.def.tame; if (id === t.best) return 1; if (id === 'savory_ration') return 1.7; if ((t.alts || []).includes(id)) return .7; if (this.method === 'passive' || !this.d.accepts(id)) return 0; return id.startsWith('prime') || id === 'cooked_prime' ? .9 : .5; }
  begin() { this.active = this.method === 'knockout'; this.progress = 0; this.eff = 1; this.next = 2; const n = this.d.def.name; this.d.game.ui.notify(this.active ? `${n} is unconscious. Press F and add food to tame it.` : `${n} is unconscious, but this species only trusts an open hand.`, 'tame'); }
  update(dt) {
    const d = this.d, g = d.game; if (!this.active) return; this.next -= dt; if (this.next > 0) return; this.next = 1; let best = null, bv = 0; for (const s of d.inv.slots) if (s) { const v = this.value(s.id); if (v > bv) { bv = v; best = s.id; } } if (!best) return;
    d.inv.remove(best, 1); this.next = (7 + d.def.tame.time * 3.2) * g.progress.mod('tame'); this.progress = clamp(this.progress + bv / this.need()); if (bv < 1) this.eff = Math.max(.2, this.eff - .05 * (1 - bv)); g.audio.play('chew', d.pos, .7); if (this.progress >= 1) this.complete();
  }
  onDamaged(a) { if (this.active) this.eff = Math.max(.1, this.eff - a / this.d.max('hp') * 1.4); }
  fail() { if (this.active && this.progress > 0) this.d.game.ui.notify(`${this.d.def.name} woke up. Taming failed.`, 'bad'); this.active = false; this.progress = 0; this.trust = 0; }
  sedate() {
    const d = this.d, g = d.game, id = ['sedative_tonic', 'duskberry'].find(i => d.inv.count(i) || g.player.inv.count(i)); if (!id) { g.ui.notify('You need a Sedative Tonic or Duskberries', 'bad'); return; }
    (d.inv.count(id) ? d.inv : g.player.inv).remove(id, 1); d.torpor = Math.min(d.maxTorpor, d.torpor + (id === 'duskberry' ? 9 : 42) + d.maxTorpor * .02); g.audio.play('gulp', d.pos);
  }
  // ---- hand feeding ----
  passiveFood() { const t = this.d.def.tame, inv = this.d.game.player.inv; return [t.best, ...(t.alts || []), 'savory_ration'].find(i => inv.count(i) > 0); }
  prompt() {
    const d = this.d, now = d.game.time.total, f = this.passiveFood(), nm = d.def.name; if (d.ai.target || d.unconscious) return null; if (!f) return `${nm} wants ${d.game.items[d.def.tame.best].name}`; if (this.next > now) return `${nm} is chewing… ${Math.ceil(this.next - now)}s`;
    if (d.def.tame.crouch && !d.game.player.crouching) return `Crouch to feed ${nm}`; return `Feed ${d.game.items[f].name} to ${nm}`;
  }
  handFeed() {
    const d = this.d, g = d.game, now = g.time.total, f = this.passiveFood(), say = (m, k) => g.ui.notify(m, k); if (d.ai.target) return say('It is too agitated to feed', 'bad'); if (!f) return say(`It wants ${g.items[d.def.tame.best].name}`, 'bad');
    if (d.def.tame.crouch && !g.player.crouching) { this.trust = 0; d.ai.flee(g.player, 5); return say('You startled it. Approach crouched.', 'bad'); }
    if (this.next > now) { if (++this.impatient > 2) { this.impatient = 0; this.trust = 0; this.eff = Math.max(.3, this.eff - .1); d.ai.flee(g.player, 4); say('You pestered it and it backed off', 'bad'); } else say('Wait until it is hungry again', 'info'); return; }
    if (this.progress > 0 && now - this.next > 14) this.eff = Math.max(.3, this.eff - .05); g.player.inv.remove(f, 1); g.player.playAction('feed'); this.active = true; this.trust = 60; this.impatient = 0; this.progress = clamp(this.progress + Math.max(.35, this.value(f)) / this.need()); this.next = now + (6 + d.def.tame.time * 6) * g.progress.mod('tame');
    d.ai.goal = null; d.ai.set('eat', 3); g.audio.play('chew', d.pos, .8); d.call(.5); g.fx.hearts(d.headPos()); if (this.progress >= 1) this.complete(); else say(`${d.def.name} trusts you more (${Math.round(this.progress * 100)}%)`, 'tame');
  }
  tick(dt) { if (this.trust > 0 && !this.d.unconscious && !this.d.tamed) { this.trust -= dt; if (this.trust <= 0) { this.active = false; this.progress = Math.max(0, this.progress - .3); } } }
  complete() { const d = this.d, g = d.game; this.active = false; this.progress = 1; this.trust = 0; d.setTamed(this.eff); g.dinos.registerTame(d); g.fx.hearts(d.center()); g.audio.play('tamed'); g.events.emit('tamed', d); g.ui.askName(d); }
  serialize() { return this.active ? { active: true, progress: this.progress, eff: this.eff, next: this.next, trust: this.trust } : undefined; }
}
