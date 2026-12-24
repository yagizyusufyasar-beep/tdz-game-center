// Save format versioning and migration. Pure module (no browser globals) so it can be unit tested.
export const SAVE_VERSION = 2;

// Accepts a parsed save of any supported version and returns the current format, or null if the data is unusable.
export function migrate(raw) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const v = raw.v === undefined ? 1 : Number(raw.v);
  if (!Number.isInteger(v) || v < 1 || v > SAVE_VERSION) return null;
  if (!raw.player || typeof raw.player !== 'object' || !raw.meta || typeof raw.meta !== 'object') return null;
  const d = { ...raw, v: SAVE_VERSION };
  if (v < 2) {
    // v2 adds the sandbox flag and the player's chosen difficulty is a setting, so nothing else needs converting.
    d.sandbox = !!raw.sandbox;
    if (!Array.isArray(d.tames)) d.tames = [];
    if (!Array.isArray(d.eggs)) d.eggs = [];
    if (!Array.isArray(d.structures)) d.structures = [];
  }
  if (!Array.isArray(d.tames)) d.tames = [];
  if (!Array.isArray(d.eggs)) d.eggs = [];
  if (!Array.isArray(d.structures)) d.structures = [];
  d.sandbox = !!d.sandbox;
  if (typeof d.name !== 'string' || !d.name) d.name = 'Castaway';
  return d;
}
