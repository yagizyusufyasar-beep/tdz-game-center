import { h, esc } from './dom.js';
import { HUD } from './HUD.js';
import { InventoryUI } from './InventoryUI.js';
import { CraftingUI } from './CraftingUI.js';
import { CreatureUI } from './CreatureUI.js';
import { MapUI, MissionUI } from './MapUI.js';
import { RadialMenu } from './RadialMenu.js';
import { MenuUI } from './MenuUI.js';
import { t } from '../core/I18n.js';
const TABS = [['inventory', 'Inventory', 'I'], ['crafting', 'Crafting', 'K'], ['blueprints', 'Blueprints', 'N'], ['creatures', 'Creatures', 'O'], ['map', 'Map', 'M'], ['missions', 'Missions', 'J']];
const KEY = { KeyI: 'inventory', Tab: 'inventory', KeyK: 'crafting', KeyN: 'blueprints', KeyO: 'creatures', KeyM: 'map', KeyJ: 'missions' };
// Facade other systems talk to: panels, notifications, prompts and modal dialogs.
export class UIManager {
  constructor(game) { this.game = game; this.current = null; this.target = null; this.hud = null; this.menu = new MenuUI(this); this.fadeEl = document.getElementById('fade') || document.body.appendChild(h('<div id="fade"></div>')); this.t = 0; }
  init() { this.hud = new HUD(this.game); this.inventory = new InventoryUI(this); this.crafting = new CraftingUI(this); this.creatures = new CreatureUI(this); this.mapui = new MapUI(this); this.missionui = new MissionUI(this); this.radial = new RadialMenu(this); this.hud.root.classList.add('off'); addEventListener('contextmenu', e => e.preventDefault()); }
  showHud(v) { this.hud.root.classList.toggle('off', !v); }
  // ---- messages ----
  notify(t, k) { this.hud?.notify(t, k); if (k === 'bad') this.game.audio.play('bad'); }
  gain(id, n, who) { this.hud.addGain(id, n, who); }
  banner(a, b) { this.hud.banner(a, b); }
  damage(p, n, c, t) { this.hud.damage(p, n, c, t); }
  hitmark(c) { this.hud.hitmark(c); }
  hitFrom(p) { this.hud.hitFrom(p); }
  xpPulse() { const e = this.hud.e.xp; e.classList.remove('pulse'); void e.offsetWidth; e.classList.add('pulse'); }
  dirtyTracker() { this.hud.trackDirty = true; }
  fade(on, text = '') { this.fadeEl.textContent = text; this.fadeEl.classList.toggle('on', on); }
  sleepFade(on) { this.fade(on, on ? 'Sleeping…' : ''); }
  // ---- panels ----
  renderer() { return { inventory: this.inventory, crafting: this.crafting, blueprints: this.crafting, creatures: this.creatures, map: this.mapui, missions: this.missionui }[this.current]; }
  open(tab, target = null) {
    const g = this.game; if (g.player.dead || g.player.sleeping || !g.running) return; if (g.photo) g.togglePhoto(); this.target = target; if (!this.current) { g.audio.play('open'); g.input.setEnabled(false); this.el = h('<div id="panel"><div class="tabs"></div><div class="pbody"></div></div>'); this.el.addEventListener('click', e => { const b = e.target.closest('[data-a],[data-tab]'); if (!b) return; if (b.dataset.tab) { this.open(b.dataset.tab); return; } if (b.dataset.a === 'closep') return this.close(); if (b.tagName === 'INPUT') return; for (const r of [this.renderer(), this.inventory, this.creatures]) if (r.action?.(b.dataset.a, b)) break; }); this.el.addEventListener('pointerdown', e => { if (this.current === 'inventory') this.inventory.down(e); }); this.el.addEventListener('change', e => { if (e.target.dataset.a === 'rename') { const d = this.current === 'creatures' ? this.creatures.sel : this.target; if (e.target.value.trim()) d.name = e.target.value.trim(); this.refresh(); } }); this.el.addEventListener('input', e => { if (e.target.dataset.a === 'search' && this.current === 'inventory') this.inventory.filter(this.el, e.target.value); }); document.body.append(this.el); }
    this.current = tab; this.showHud(false); this.el.firstChild.innerHTML = TABS.map(([k, l, q]) => `<button data-tab="${k}" class="${k === tab && !target ? 'on' : ''}">${t(l)}<small>${q}</small></button>`).join('') + `<span class="sp"></span><button data-a="closep">${t('Close')}<small>Esc</small></button>`; this.refresh();
  }
  openContainer(t) { this.open('inventory', t); }
  openCreature(d) { this.open('inventory', d); }
  refresh() { if (!this.current) return; const b = this.el.lastChild, f = document.activeElement; if (f?.dataset?.a === 'rename') return; if (this.inventory.drag) return; const sc = [...b.querySelectorAll('.scroll')].map(e => e.scrollTop); this.renderer().render(b, this.current === 'blueprints'); b.querySelectorAll('.scroll').forEach((e, i) => { if (sc[i]) e.scrollTop = sc[i]; }); }
  close() { if (!this.current) return; const g = this.game; this.current = null; this.target = null; this.inventory.hideTip(); this.el.remove(); this.showHud(true); g.audio.play('close'); if (g.running && !g.paused) g.input.setEnabled(true); g.player.sync(); g.input.pressed.clear(); }
  key(code) {
    const g = this.game; if (!g.running) return; if (this.menu.d) return; if (this.menu.m) { if (code === 'Escape') { const p = g.paused && !this.menu.after; this.menu.closeModal(); if (p) g.resume(); } return; } if (code === 'Escape') { if (this.current) this.close(); else if (this.radial.active) this.radial.close(false); else if (g.building.placing) { g.player.select(-1); } else g.pause(); return; } const t = KEY[code]; if (t) { if (this.current && (this.current === t || (code === 'Tab'))) this.close(); else this.open(t); return; } if (this.current && (code === 'KeyF' || code === 'KeyE') && this.target) { this.close(); return; } if (code === 'F5') g.save.save();
  }
  update(dt) {
    const g = this.game, t = this.target; this.hud.update(dt); if (this.current) { this.t -= dt; if (t?.kind === 'dino' && (t.dead || t.gone || t.distP > 16 + t.length)) return this.close(); if (t && !t.kind && t.pos.distanceTo(g.player.pos) > 7) return this.close(); if (this.t <= 0) { const live = t && (t.kind === 'dino' || t.P?.fuel) || (this.current === 'crafting' && g.crafting.queue.length) || this.current === 'creatures' && this.creatures.tab === 'tames'; this.t = this.current === 'map' ? .5 : .35; const v = g.player.inv.version + (t?.inv?.version || 0) * 1000; if (this.current === 'map') this.mapui.draw(); else if ((live || v !== this.ver) && !this.inventory.ctx && !document.querySelector('.btn:active,.plus:active,.rc:active,.cl:active') && document.activeElement?.dataset?.a !== 'search' && document.activeElement?.dataset?.s !== 'craft') { this.ver = v; this.refresh(); } } }
  }
  // ---- dialogs ----
  showNote(n) { const g = this.game; g.input.setEnabled(false); this.menu.after = () => { if (!g.paused) g.input.setEnabled(true); }; const m = this.menu.modal(`<h2>${esc(n.title)}</h2>${esc(n.text)}<div class="acts"><button class="btn pri" data-a="close">${t('Put it in the journal')}</button></div>`); m.firstChild.classList.add('paper'); }
  askName(d) { const g = this.game; if (g.paused || this.menu.m) return; if (this.current) this.close(); g.input.setEnabled(false); const done = () => { if (!g.paused) g.input.setEnabled(true); }; this.menu.after = done; const m = this.menu.modal(`<h2>${esc(t('{name} tamed', { name: d.def.name }))}</h2><p style="color:#d8cfba">${esc(t('Level {level}, {eff}% effectiveness.', { level: d.level, eff: Math.round(d.eff * 100) }))}${d.def.ride ? esc(t(' Needs a {saddle} to ride.', { saddle: g.items[d.def.ride.saddle].name })) : ''}</p><label style="font-weight:600;display:block;margin-top:12px">${t('Name')}<input type="text" maxlength="24" value="${esc(d.def.name)}" style="margin-top:5px"></label><div class="acts"><button class="btn pri" data-a="ok">${t('Welcome')}</button></div>`, a => { if (a === 'ok') { d.name = m.querySelector('input').value.trim() || d.def.name; this.menu.closeModal(); g.audio.play('quest'); } }); const i = m.querySelector('input'); i.focus(); i.select(); i.addEventListener('keydown', e => { if (e.key === 'Enter') m.querySelector('[data-a=ok]').click(); }); }
  confirm(title, text, yes, fn, no) { const m = this.menu.modal(`<h2>${esc(title)}</h2><p style="color:#d8cfba">${esc(text)}</p><div class="acts"><button class="btn red" data-a="yes">${esc(yes)}</button><button class="btn" data-a="no">${t('Cancel')}</button></div>`, a => { this.menu.closeModal(); if (a === 'yes') fn(); else no?.(); }); return m; }
  showDeath(why) { if (!this.game.player.dead || !this.game.running || this.menu.d) return; if (this.current) this.close(); this.menu.closeModal(); this.radial.close(false); this.game.input.setEnabled(false); this.showHud(false); this.menu.death(why); }
}
