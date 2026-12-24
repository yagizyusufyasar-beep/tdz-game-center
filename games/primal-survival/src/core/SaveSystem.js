// LocalStorage save slots (3) and settings persistence.
const PREFIX = 'primal_survival_v1';
const SLOT_COUNT = 3;

export class SaveSystem {
  constructor() {
    this.prefix = PREFIX;
    this.slots = SLOT_COUNT;
    this.available = true;
    try { localStorage.setItem(`${PREFIX}_test`, '1'); localStorage.removeItem(`${PREFIX}_test`); } catch (_) { this.available = false; }
  }
  key(slot) { return `${PREFIX}_slot_${slot}`; }
  listSlots() {
    const out = [];
    for (let s = 0; s < this.slots; s++) {
      let data = null;
      try { const raw = localStorage.getItem(this.key(s)); if (raw) data = JSON.parse(raw); } catch (_) { data = null; }
      if (data && data.summary) out.push({ slot: s, exists: true, summary: data.summary, savedAt: data.summary.savedAt || 0 });
      else out.push({ slot: s, exists: false, summary: null, savedAt: 0 });
    }
    return out;
  }
  latestSlot() {
    const list = this.listSlots().filter((s) => s.exists).sort((a, b) => (b.savedAt || 0) - (a.savedAt || 0));
    return list.length ? list[0].slot : null;
  }
  save(slot, data) {
    if (!this.available) return false;
    try {
      data.version = 1;
      data.summary = data.summary || {};
      data.summary.savedAt = Date.now();
      localStorage.setItem(this.key(slot), JSON.stringify(data));
      return true;
    } catch (e) { console.warn('Save failed', e); return false; }
  }
  load(slot) {
    try { const raw = localStorage.getItem(this.key(slot)); return raw ? JSON.parse(raw) : null; } catch (_) { return null; }
  }
  delete(slot) { try { localStorage.removeItem(this.key(slot)); } catch (_) { /* ignore */ } }

  loadSettings() {
    const def = { master: 0.8, music: 0.55, sfx: 0.85, ambience: 0.7, muted: false, quality: 'medium', fov: 72, sensitivity: 0.0022, invertY: false, showFps: false, autoStepDown: true };
    try { const raw = localStorage.getItem(`${PREFIX}_settings`); return raw ? { ...def, ...JSON.parse(raw) } : def; } catch (_) { return def; }
  }
  saveSettings(s) { try { localStorage.setItem(`${PREFIX}_settings`, JSON.stringify(s)); } catch (_) { /* ignore */ } }
}
