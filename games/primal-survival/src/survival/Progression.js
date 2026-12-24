import { LEVEL_STATS } from './SurvivalStats.js';
import { settings, DIFFICULTY } from '../core/Settings.js';
import { t } from '../core/I18n.js';
// Experience, levels, stat points and insight points (spent on blueprints).
export const MAX_LEVEL = 60;
export class Progression {
  constructor(game) { this.game = game; this.level = 1; this.exp = 0; this.points = 0; this.statPts = 0; this.total = 0; }
  need(l = this.level) { return Math.round(14 + l * 13 + l * l * 2.1 + Math.pow(l, 3) * .035); }
  xp(n) {
    if (!(n > 0) || this.level >= MAX_LEVEL) return; const g = this.game; n *= (DIFFICULTY[settings.difficulty] || DIFFICULTY.normal).xp; if (g.player.effects.has('rested')) n *= 1.35; this.exp += n; this.total += n; g.ui.xpPulse?.(); let up = 0; while (this.exp >= this.need() && this.level < MAX_LEVEL) { this.exp -= this.need(); this.level++; up++; this.statPts++; this.points += 9 + Math.floor(this.level * .55); } if (up) { g.player.stats.hp = g.player.stats.max('hp'); g.player.stats.sta = g.player.stats.max('sta'); g.audio.play('levelup'); g.ui.banner(t('Level {level}', { level: this.level }), t('You feel stronger. Spend your points (press N for blueprints, I for stats)')); g.events.emit('level', this.level); }
  }
  spend(k) { if (this.statPts < 1 || !LEVEL_STATS[k]) return false; const s = this.game.player.stats, was = s.max(k); this.statPts--; s.pts[k]++; if (s[k] !== undefined && typeof s[k] === 'number' && k !== 'melee') s[k] = Math.min(s.max(k), s[k] + s.max(k) - was); this.game.audio.play('ui'); return true; }
  // Global multipliers that grow with fortitude, level and permanent rewards.
  mod(k) { const g = this.game, perks = g.missions?.perks || new Set(), diff = DIFFICULTY[settings.difficulty] || DIFFICULTY.normal; switch (k) { case 'tame': return (perks.has('beastfriend') ? .7 : 1) * diff.tame; case 'stealth': return perks.has('ghost') ? .8 : 1; case 'harvest': return perks.has('forester') ? 1.2 : 1; case 'forage': return perks.has('forager') ? 1.5 : 1; case 'craft': return perks.has('artisan') ? .65 : 1; } return 1; }
  serialize() { return { level: this.level, exp: Math.round(this.exp), points: this.points, statPts: this.statPts, total: Math.round(this.total) }; }
  load(o) { Object.assign(this, o); }
}
