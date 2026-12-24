import { rnd, clamp, pick } from '../core/Utils.js';
import { SPECIES } from './SpeciesDatabase.js';
// Level-point system: wild points are rolled at spawn, domestic points are spent by the owner; both multiply species base values.
export const STAT_KEYS = ['hp', 'sta', 'weight', 'dmg', 'food', 'speed'];
export const STAT_LABEL = { hp: 'Health', sta: 'Stamina', weight: 'Weight', dmg: 'Melee', food: 'Food', speed: 'Speed' };
const INC = { hp: .11, sta: .07, weight: .05, dmg: .055, food: .08, speed: .008 }, DOM = { hp: .06, sta: .06, weight: .06, dmg: .035, food: .08, speed: .015 };
const zero = () => ({ hp: 0, sta: 0, weight: 0, dmg: 0, food: 0, speed: 0 });
export const rollPoints = level => { const p = zero(); for (let i = 1; i < level; i++) p[pick(STAT_KEYS)]++; return p; };
export class DinosaurStats {
  constructor(sp, level, points, dom) { this.sp = SPECIES[sp]; this.level = level; this.points = points || rollPoints(level); this.dom = dom || zero(); this.bonus = 0; this.unspent = 0; this.xp = 0; }
  base(k) { return k === 'food' ? 120 + this.sp.hp * .35 : k === 'speed' ? 1 : this.sp[k]; }
  max(k) { return this.base(k) * (1 + this.points[k] * INC[k]) * (1 + this.dom[k] * DOM[k]) * (k === 'speed' ? 1 : 1 + this.bonus * .12); }
  get torpor() { return (this.sp.tame.torpor || 60 + this.sp.hp * .3) * (1 + (this.level - 1) * .045); }
  get totalLevel() { return this.level + Object.values(this.dom).reduce((a, b) => a + b, 0); }
  xpNext() { const d = this.totalLevel - this.level + this.unspent; return Math.round(30 + d * 26 + d * d * 4 + this.sp.xp * .7); }
  addXP(x) { let up = 0; if (this.totalLevel - this.level + this.unspent >= 40) return 0; this.xp += x; while (this.xp >= this.xpNext()) { this.xp -= this.xpNext(); this.unspent++; up++; } return up; }
  serialize() { return { l: this.level, p: this.points, d: this.dom, b: this.bonus, u: this.unspent, x: Math.round(this.xp) }; }
  static from(sp, o) { const s = new DinosaurStats(sp, o.l, o.p, o.d); s.bonus = o.b; s.unspent = o.u; s.xp = o.x; return s; }
}
export const rollTint = () => ({ h: rnd(-.035, .035), s: rnd(-.12, .12), l: rnd(-.13, .13) });
export function tintColor(THREE, t) { const l = 1 + t.l; return new THREE.Color().setRGB(clamp(l * (1 + t.h * 5 + t.s * .4), .3, 2), clamp(l * (1 - Math.abs(t.h) * 1.2), .3, 2), clamp(l * (1 - t.h * 5 - t.s * .4), .3, 2)); }
