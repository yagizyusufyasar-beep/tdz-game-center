import { clamp, damp } from '../core/Utils.js';
import { settings, DIFFICULTY } from '../core/Settings.js';
import { t } from '../core/I18n.js';
// Vital signs. Every stat has a cost when it runs out: see update().
export const LEVEL_STATS = { hp: ['Health', 12, 'More damage before you fall'], sta: ['Stamina', 12, 'Sprint, climb and swing for longer'], oxy: ['Oxygen', 25, 'Stay underwater longer, swim calmer'], food: ['Food', 12, 'Go further between meals'], water: ['Water', 12, 'Go further between drinks'], weight: ['Weight', 18, 'Carry more before slowing down'], melee: ['Melee', 6, 'Hit and harvest harder (%)'], fort: ['Fortitude', 5, 'Resist cold, heat and torpor'] };
export class SurvivalStats {
  constructor(game) { this.game = game; this.base = { hp: 100, sta: 100, oxy: 100, food: 100, water: 100, weight: 120, melee: 100, fort: 0 }; this.pts = { hp: 0, sta: 0, oxy: 0, food: 0, water: 0, weight: 0, melee: 0, fort: 0 }; this.hp = this.sta = this.oxy = this.food = this.water = 100; this.torpor = 0; this.temp = 24; this.feel = 24; this.regen = 0; this.staDelay = 0; this.cold = 0; this.hot = 0; this.warnT = {}; this.armor = 0; this.fed = 0; }
  max(k) { return this.base[k] + this.pts[k] * LEVEL_STATS[k][1]; }
  get melee() { return this.max('melee') / 100; }
  useStamina(n) { this.sta = Math.max(0, this.sta - n); this.staDelay = 1.1; }
  // Consume an item definition's `eat` block.
  consume(e) { const a = (k, v) => { this[k] = clamp(this[k] + v, 0, this.max(k)); }; if (e.food) a('food', e.food); if (e.water) a('water', e.water); if (e.sta) a('sta', e.sta); if (e.heal > 0) this.regen += e.heal; if (e.heal < 0) this.game.player.hurt(-e.heal, { type: 'poison', silent: true }); if (e.torpor) this.addTorpor(e.torpor); if (e.warm) this.game.player.addEffect('warm', e.warm); }
  addTorpor(t) { const r = 1 - clamp(this.pts.fort * .03, 0, .6); this.torpor = clamp(this.torpor + (t > 0 ? t * r : t), 0, 100); }
  warn(k, text, every = 45) { const n = performance.now() / 1000; if ((this.warnT[k] || 0) > n) return; this.warnT[k] = n + every; this.game.ui.notify(text, 'warn'); }
  comfort() { let c = 8, h = 29; for (const s in this.game.player.equip) { const e = this.game.player.equip[s], D = e && this.game.items[e.id]; if (D) { c -= D.cold; h += D.heat; } } const f = this.pts.fort * 1.1; return [c - f, h + f]; }
  update(dt) {
    const g = this.game, p = g.player, act = p.sprinting ? 1.7 : p.speed2D > 1 || p.swimming ? 1.2 : 1, m = p.sleeping ? 2.2 : 1, drain = g.sandbox ? 0 : (DIFFICULTY[settings.difficulty] || DIFFICULTY.normal).drain; const [cMin, hMax] = this.comfort();
    // temperature felt: air + shelter + fire + water + weather + effects
    let t = g.airTempAt(p.pos); if (p.swimming) t = Math.min(t, g.zone ? 12 : 21) - (g.weather.snow ? 12 : 3); else if (g.weather.rain > .3 && !p.sheltered && !p.zone) t -= 4; if (p.sheltered) t += t < 18 ? 5 : t > 28 ? -5 : 0; t += g.building.heatAt(p.pos.x, p.pos.y, p.pos.z); if (p.holdingLight) t += 3; if (p.effects.has('warm')) t += 10; if (p.mount?.def.warm) t += p.mount.def.warm; else if (!p.mount) for (const d of g.dinos.tames()) if (d.def.warm && d.distP < 5) { t += 6; break; } this.temp = damp(this.temp, t, .35, dt);
    this.cold = clamp((cMin - this.temp) / 14); this.hot = clamp((this.temp - hMax) / 14); if (this.cold > .02) { p.addEffect('chill', .5); this.warn('cold', t('You are freezing. Find fire, shelter or warmer clothes.'), 60); } if (this.hot > .02) this.warn('hot', t('The heat is draining you. Drink, find shade or wear lighter clothes.'), 60);
    this.food = Math.max(0, this.food - dt * .062 * act * m * (1 + this.cold * 1.6) * drain); this.water = Math.max(0, this.water - dt * .085 * act * m * (1 + this.hot * 2.4) * drain);
    let dmg = 0; if (this.food <= 0) dmg += .55; if (this.water <= 0) dmg += .85; dmg += this.cold * this.cold * 2.4 + this.hot * this.hot * 1.6; if (this.food < 20) this.warn('food', t('You are hungry. Eat something soon.')); if (this.water < 20) this.warn('water', t('You are thirsty. Find fresh water.'));
    // oxygen
    if (p.headUnder && !g.sandbox) { const mask = p.equip.head && g.items[p.equip.head.id].oxygen || 1, ride = p.mount?.sp === 'ichthy' ? 2 : 1; this.oxy = Math.max(0, this.oxy - dt * (p.sprinting ? 3 : 2.1) / mask / ride); if (this.oxy < 25) this.warn('oxy', t('Low oxygen! Surface now.'), 15); if (this.oxy <= 0) dmg += 11; } else this.oxy = Math.min(this.max('oxy'), this.oxy + dt * 32);
    // torpor knocks the player out at 100
    this.torpor = Math.max(0, this.torpor - dt * (p.knockedOut ? 5 : 1.4)); if (this.torpor >= 100 && !p.knockedOut) p.knockOut(); if (p.knockedOut && this.torpor <= 25) p.wake();
    this.staDelay -= dt; if (this.staDelay <= 0) this.sta = Math.min(this.max('sta'), this.sta + dt * (p.speed2D > 1 ? 9 : 17) * (this.food < 10 || this.water < 10 ? .4 : 1) * (1 - this.torpor / 160)); if (this.sta < 8 && p.sprinting) this.warn('sta', t('Out of breath'), 30);
    if (this.regen > 0) { const q = Math.min(this.regen, dt * 9); this.regen -= q; this.hp = Math.min(this.max('hp'), this.hp + q); } if (dmg > 0) p.hurt(dmg * dt, { type: this.oxy <= 0 && p.headUnder ? 'drown' : 'exposure', silent: true }); else if (this.food > 25 && this.water > 25) this.hp = Math.min(this.max('hp'), this.hp + dt * .32 * (p.sleeping ? 6 : 1)); if (this.hp < this.max('hp') * .25) this.warn('hp', t('You are badly wounded'), 25);
  }
  serialize() { const o = {}; for (const k of ['hp', 'sta', 'oxy', 'food', 'water', 'torpor', 'temp', 'regen']) o[k] = Math.round(this[k] * 10) / 10; o.pts = this.pts; return o; }
  load(o) { Object.assign(this, o); this.pts = { ...this.pts, ...o.pts }; }
}
