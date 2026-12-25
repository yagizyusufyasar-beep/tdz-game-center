// Aevum - the settings Nemesis (Astra V3) was trained on (owner 2026-12-21: "Nemesis seçildiğinde sadece Nemesis'in
// eğitilmiş olduğu haritalar olsun ... pasif konuma gelsin"). On any other setting the game silently falls back to the
// old brain, so while a Nemesis rival is picked the menus disable the rest and snap the choice to an allowed value.
// MUST match installAstra in src/sim/astra.js on the astra-v3 branch (its trained map sizes, map types, start
// resources, game speed and starting age); change both together. Climate, fog, enemy count and Aegis are not limited.
// Pure data + functions (no DOM): the menus (src/ui/ui.js, src/ui/mobile-menus.js) and the lobby host
// (src/net/session.js start) use it.

export const NEMESIS_SIZES = [128, 192, 256];   // (the menus offer 192 Minik and 256 Küçük)
export const NEMESIS_TYPES = ['plains', 'highlands', 'river', 'continent', 'inlandsea'];   // (no islands, nile, valley, no random pick)
export const NEMESIS_START_RES = ['normal'];
export const NEMESIS_ECO_SPEEDS = [1];
export const NEMESIS_START_AGES = [0];
export const NEMESIS_PEACE = [0];   // (Nemesis never had peace time, owner 2026-12-17)
export const NEMESIS_DEFEAT_RULES = ['buildings'];   // (Nemesis was trained on the standard defeat rule)

const ALLOWED = { mapSize: NEMESIS_SIZES, mapType: NEMESIS_TYPES, startRes: NEMESIS_START_RES, ecoSpeed: NEMESIS_ECO_SPEEDS, startAge: NEMESIS_START_AGES, peaceTime: NEMESIS_PEACE, defeatRule: NEMESIS_DEFEAT_RULES };
export const NEMESIS_KEYS = Object.keys(ALLOWED);

// may this setting have this value while Nemesis is a rival? (keys it does not limit: always yes)
export function nemesisAllows(key, value) {
  if (key === 'defeatRule' && value == null) return true;
  const a = ALLOWED[key];
  return !a || a.includes(value);
}

// the nearest trained map size (a tie goes to the bigger one; a missing or bad size -> the biggest trained one)
function nearSize(v) {
  if (!Number.isFinite(v)) return NEMESIS_SIZES[NEMESIS_SIZES.length - 1];
  let best = NEMESIS_SIZES[0];
  for (const s of NEMESIS_SIZES) if (Math.abs(s - v) <= Math.abs(best - v)) best = s;
  return best;
}
const FALLBACK = { mapType: 'river', startRes: 'normal', ecoSpeed: 1, startAge: 0, peaceTime: 0, defeatRule: 'buildings' };

// only the limited keys whose value is not allowed, each with its snapped value ({} when nothing needs to change)
export function nemesisPatch(s) {
  const out = {};
  if (!s) return out;
  for (const k of NEMESIS_KEYS) {
    if (nemesisAllows(k, s[k])) continue;
    out[k] = k === 'mapSize' ? nearSize(s[k]) : FALLBACK[k];
  }
  return out;
}

// a copy of the settings snapped to the trained ones (the other keys untouched)
export function nemesisFix(s) {
  return Object.assign({}, s, nemesisPatch(s));
}

// a lobby room has a Nemesis rival: an AI slot (or an AI taking over a human seat) on Nemesis that is not an Aegis ally
export function nemesisRoom(slots) {
  return Array.isArray(slots) && slots.some((s) => s && (s.kind === 'ai' || s.mode === 'ai') && s.difficulty === 'nightmare' && !s.aegis && !s.spectator);
}
