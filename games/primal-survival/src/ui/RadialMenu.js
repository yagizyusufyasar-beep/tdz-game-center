import { h } from './dom.js';
import { COMMANDS } from '../dinosaurs/CommandSystem.js';
import { t } from '../core/I18n.js';
// Hold T, flick the mouse toward an order, release.
export class RadialMenu {
  constructor(ui) { this.ui = ui; this.game = ui.game; this.active = false; }
  open(d) { if (this.active) return; const n = COMMANDS.length, R0 = 92, R1 = 226, P = (a, r) => `${Math.sin(a) * r},${-Math.cos(a) * r}`; this.one = d; this.x = this.y = 0; this.sel = -1; this.el = h(`<div id="radial"><svg viewBox="-235 -235 470 470">${COMMANDS.map((c, i) => { const g = .018, a = (i - .5) / n * 6.2832 + g, b = (i + .5) / n * 6.2832 - g, m = i / n * 6.2832; return `<path d="M${P(a, R0)}L${P(a, R1)}A${R1},${R1} 0 0 1 ${P(b, R1)}L${P(b, R0)}A${R0},${R0} 0 0 0 ${P(a, R0)}Z"/><text x="${Math.sin(m) * 162}" y="${-Math.cos(m) * 162}">${t(c[1]).replace(t('Return to base'), t('To base')).replace(t('Guard area'), t('Guard'))}</text>`; }).join('')}</svg><div class="mid"><b></b><span></span></div></div>`); document.body.append(this.el); this.active = true; this.mid(); this.game.audio.play('open'); }
  mid() { const c = COMMANDS[this.sel], m = this.el.querySelector('.mid'), L = this.game.commands.group(this.one); m.children[0].textContent = c ? t(c[1]) : this.one ? this.one.name : t('{n} nearby', { n: L.length }); m.children[1].textContent = c ? t(c[2]) : t('Move the mouse to an order'); }
  move(look) { this.x += look.x; this.y += look.y; const l = Math.hypot(this.x, this.y), M = .22; if (l > M) { this.x *= M / l; this.y *= M / l; } let s = -1; if (l > .045) { const n = COMMANDS.length; s = Math.round(Math.atan2(this.x, -this.y) / 6.2832 * n + n) % n; } if (s !== this.sel) { this.sel = s; this.el.querySelectorAll('path').forEach((p, i) => p.classList.toggle('on', i === s)); this.mid(); if (s >= 0) this.game.audio.play('ui'); } }
  close(run = true) { if (!this.active) return; this.active = false; this.el.remove(); if (run && this.sel >= 0) this.game.commands.issue(COMMANDS[this.sel][0], this.one); }
}
