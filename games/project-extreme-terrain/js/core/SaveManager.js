// Save/load persistence using localStorage with safe fallback.
const KEY = 'project-extreme-terrain-save-v1';

export const SaveManager = {
  exists() {
    try { return !!localStorage.getItem(KEY); } catch (e) { return false; }
  },
  load() {
    try {
      const raw = localStorage.getItem(KEY);
      if (!raw) return null;
      const data = JSON.parse(raw);
      if (!data || data.version !== 1) return null;
      return data;
    } catch (e) {
      console.warn('Save load failed', e);
      return null;
    }
  },
  save(data) {
    try {
      localStorage.setItem(KEY, JSON.stringify({ version: 1, ...data, timestamp: Date.now() }));
      return true;
    } catch (e) {
      console.warn('Save failed', e);
      return false;
    }
  },
  summary() {
    const d = this.load();
    if (!d || !d.garage) return null;
    const credits = Math.round(d.garage.credits || 0);
    const active = d.garage.activeVehicleId || 'kestrel';
    const completed = d.missions?.completed?.length || 0;
    return { credits, active, completed, timestamp: d.timestamp, summary: `$${credits.toLocaleString()} · ${completed} contracts · ${active}` };
  },
  clear() { try { localStorage.removeItem(KEY); } catch (e) { /* ignore */ } },
};
