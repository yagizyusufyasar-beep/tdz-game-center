import { settings } from './Settings.js';
import { TR } from '../i18n/tr.js';
import { ITEMS } from '../items/ItemDatabase.js';
import { SPECIES } from '../dinosaurs/SpeciesDatabase.js';
import { BIOMES } from '../world/BiomeManager.js';
import { MISSIONS, PERKS } from '../missions/MissionDatabase.js';
import { NOTES } from '../missions/LoreDatabase.js';
// Tiny translation layer. UI text is looked up by its English source string; game data is swapped in place while the
// English originals are remembered, so languages can be changed at runtime without reloading the page.
const DICTS = { tr: TR };
const originals = new Map();
const remember = (obj, key) => { let m = originals.get(obj); if (!m) originals.set(obj, (m = {})); if (!(key in m)) m[key] = obj[key]; return m[key]; };
const put = (obj, key, val) => { const base = remember(obj, key); obj[key] = val === undefined || val === null || val === '' ? base : val; };

export function t(s, vars) {
  const d = DICTS[settings.language]?.ui;
  let out = (d && d[s]) || s;
  if (vars) out = out.replace(/\{(\w+)\}/g, (m, k) => (vars[k] !== undefined ? vars[k] : m));
  return out;
}

export function applyLanguage() {
  const D = DICTS[settings.language]?.data;
  for (const [id, it] of Object.entries(ITEMS)) { put(it, 'name', D?.items?.[id]); put(it, 'desc', D?.itemDesc?.[id]); }
  for (const [id, sp] of Object.entries(SPECIES)) { put(sp, 'name', D?.species?.[id]); put(sp, 'blurb', D?.speciesText?.[id]?.[0]); put(sp, 'perk', D?.speciesText?.[id]?.[1]); }
  for (const b of BIOMES) put(b, 'name', D?.biomes?.[b.id]);
  for (const n of NOTES) { const x = D?.notes?.[n.id]; put(n, 'title', x?.[0]); put(n, 'text', x?.[1]); }
  for (const m of MISSIONS) {
    const x = D?.missions?.[m.id];
    if (typeof x === 'string') { put(m, 'title', x); put(m, 'blurb', undefined); m.steps.forEach(s => put(s, 'text', undefined)); }
    else if (x) { put(m, 'title', x.title); put(m, 'blurb', x.blurb); m.steps.forEach((s, i) => put(s, 'text', x.steps?.[i])); }
    else { put(m, 'title', undefined); put(m, 'blurb', undefined); m.steps.forEach(s => put(s, 'text', undefined)); }
  }
  for (const [id, p] of Object.entries(PERKS)) {
    const x = D?.perks?.[id];
    put(p, 0, x?.[0]); put(p, 1, x?.[1]);
  }
}
