// Persistent user settings and graphics presets.
export const PRESETS = {
  low:    { pixelRatio: .75, shadow: 0,    shadowRange: 50,  chunkRadius: 2, vegRadius: 170, detailRadius: 55,  grass: 5000, creatures: 26, post: false, reflections: false, far: 1500, aniso: 1 },
  medium: { pixelRatio: 1,   shadow: 1024, shadowRange: 60,  chunkRadius: 3, vegRadius: 260, detailRadius: 80,  grass: 14000, creatures: 36, post: false, reflections: false, far: 2400, aniso: 4 },
  high:   { pixelRatio: 1.25,shadow: 2048, shadowRange: 85,  chunkRadius: 4, vegRadius: 370, detailRadius: 110, grass: 34000, creatures: 46, post: true,  reflections: false, far: 3400, aniso: 8 },
  ultra:  { pixelRatio: 2,   shadow: 4096, shadowRange: 120, chunkRadius: 5, vegRadius: 470, detailRadius: 140, grass: 60000, creatures: 56, post: true,  reflections: true,  far: 4500, aniso: 16 }
};
// Difficulty only scales the numbers the player feels: how fast needs drain, how hard hits land, how fast taming goes and XP.
export const DIFFICULTY = {
  easy:   { drain: .65, damage: .6,   xp: 1.25, tame: .75 },
  normal: { drain: 1,   damage: 1,    xp: 1,    tame: 1 },
  hard:   { drain: 1.35, damage: 1.55, xp: .9,  tame: 1.2 }
};
const DEF = { quality: 'medium', qLock: false, shadows: 'auto', drawDistance: 1, sensitivity: 1, invertY: false, fov: 68, master: .8, sfx: 1, ambience: .8, music: .5, bobbing: true, showFps: false, autosave: true, damageNumbers: true, language: 'en', difficulty: 'normal', mouseLook: 'lock', screenShake: true, colorblind: 'off', uiScale: 'normal', keys: {} };
export const storage = (() => {
  try { const k = '__ps_test'; localStorage.setItem(k, '1'); localStorage.removeItem(k); return { ok: true, get: k => localStorage.getItem(k), set: (k, v) => localStorage.setItem(k, v), del: k => localStorage.removeItem(k) }; }
  catch (e) { const map = new Map(); return { ok: false, get: k => map.has(k) ? map.get(k) : null, set: (k, v) => map.set(k, v), del: k => map.delete(k) }; }
})();
class Settings {
  constructor() {
    Object.assign(this, DEF); try { Object.assign(this, JSON.parse(storage.get('primal.settings') || '{}')); } catch (e) { /* ignore corrupt settings */ }
    if (!PRESETS[this.quality]) this.quality = 'medium';
    if (typeof this.qLock !== 'boolean') this.qLock = false;
    if (!DIFFICULTY[this.difficulty]) this.difficulty = 'normal';
    if (!['en', 'tr'].includes(this.language)) this.language = 'en';
    if (!['lock', 'free'].includes(this.mouseLook)) this.mouseLook = 'lock';
    if (!['off', 'deuteranopia', 'protanopia', 'tritanopia'].includes(this.colorblind)) this.colorblind = 'off';
    if (!['small', 'normal', 'large', 'xlarge'].includes(this.uiScale)) this.uiScale = 'normal';
    if (!this.keys || typeof this.keys !== 'object' || Array.isArray(this.keys)) this.keys = {};
  }
  get gfx() {
    const g = { ...PRESETS[this.quality] };
    if (this.shadows !== 'auto') g.shadow = { off: 0, low: 1024, medium: 2048, high: 4096 }[this.shadows];
    g.chunkRadius = Math.max(2, Math.round(g.chunkRadius * this.drawDistance)); g.vegRadius *= this.drawDistance; g.far *= Math.max(.7, this.drawDistance);
    return g;
  }
  save() { const o = {}; for (const k in DEF) o[k] = this[k]; try { storage.set('primal.settings', JSON.stringify(o)); } catch (e) { /* storage full */ } }
}
export const settings = new Settings();
