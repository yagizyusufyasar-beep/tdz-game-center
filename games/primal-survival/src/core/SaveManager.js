import { storage } from './Settings.js';
import { SAVE_VERSION, migrate } from './SaveFormat.js';
import { t } from './I18n.js';
export const SLOTS = 3;
// Save slots in LocalStorage. Every write goes to a staging key first so a failed write never destroys the last
// good save, the previous save of a slot is kept as a best-effort backup, and saves can be exported / imported as JSON.
export class SaveManager {
  constructor(game) { this.game = game; this.slot = 0; this.timer = 0; this.lastSaved = 0; this.persistent = storage.ok; }
  key(s) { return 'primal.save.' + s; }
  parse(text) { try { return migrate(JSON.parse(text)); } catch (e) { return null; } }
  peek(s) { return this.parse(storage.get(this.key(s))) || this.parse(storage.get(this.key(s) + '.bak')); }
  list() { return Array.from({ length: SLOTS }, (_, i) => { const d = this.peek(i); return d ? { slot: i, name: d.name, level: d.player.level, day: d.meta.day, playtime: d.meta.playtime, saved: d.meta.saved, tames: d.tames.length, place: d.meta.place, sandbox: !!d.sandbox } : { slot: i, empty: true }; }); }
  latest() { return this.list().filter(s => !s.empty).sort((a, b) => b.saved - a.saved)[0] || null; }
  save(quiet = false) {
    const g = this.game; if (!g.running) return false;
    try {
      const json = JSON.stringify({ v: SAVE_VERSION, name: g.saveName, seed: g.seed, ...g.serialize() });
      const k = this.key(this.slot), prev = storage.get(k);
      if (prev) { try { storage.set(k + '.bak', prev); } catch (e) { storage.del(k + '.bak'); } }
      storage.set(k + '.tmp', json); storage.set(k, json); storage.del(k + '.tmp');
      if (!quiet) g.ui.notify(storage.ok ? t('Game saved') : t('Saved for this session only (browser storage is blocked here)'), 'save');
      this.timer = 0; this.lastSaved = Date.now(); return true;
    } catch (e) { console.warn('Save failed', e); g.ui.notify(t('Save failed: {msg}', { msg: e.message }), 'bad'); return false; }
  }
  remove(s) { storage.del(this.key(s)); storage.del(this.key(s) + '.bak'); storage.del(this.key(s) + '.tmp'); }
  // Download a slot as a JSON file, or import such a file into the first free slot.
  exportSlot(slot) { const d = this.peek(slot); return d ? JSON.stringify(d, null, 2) : null; }
  download(slot) {
    const json = this.exportSlot(slot); if (!json) return false;
    const d = this.peek(slot), a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([json], { type: 'application/json' })); a.download = `primal-slot${slot + 1}-${(d.name || 'save').replace(/[^\w\-]+/g, '_')}.json`;
    document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 2000); return true;
  }
  importText(text) {
    let raw; try { raw = JSON.parse(text); } catch (e) { return { error: 'This file is not a valid save.' }; }
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return { error: 'This file is not a valid save.' };
    const d = migrate(raw); if (!d) return { error: raw.player || raw.meta ? 'This file is not a valid save.' : 'This file is not a Primal Survival save.' };
    const free = this.list().find(s => s.empty); if (!free) return { error: 'All slots are used. Delete a save before importing.' };
    try { storage.set(this.key(free.slot), JSON.stringify({ ...d, v: SAVE_VERSION })); } catch (e) { return { error: t('Save failed: {msg}', { msg: e.message }) }; }
    return { slot: free.slot };
  }
  update(dt, autosave) { this.timer += dt; if (autosave && this.timer > 60) { this.timer = 0; this.save(true); } }
}
