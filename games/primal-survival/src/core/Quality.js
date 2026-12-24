// Graphics presets shared by renderer, terrain streaming and sky.
export const QUALITY_ORDER = ['low', 'medium', 'high', 'ultra'];
export const QUALITY_PRESETS = {
  low: { name: 'Low', pixelRatio: 0.75, shadows: false, shadowSize: 1024, viewRadius: 2, nearSegs: 10, farSegs: 5, maxLights: 6, fov: 72 },
  medium: { name: 'Medium', pixelRatio: 1.0, shadows: false, shadowSize: 1536, viewRadius: 3, nearSegs: 14, farSegs: 7, maxLights: 10, fov: 72 },
  high: { name: 'High', pixelRatio: 1.25, shadows: true, shadowSize: 2048, viewRadius: 4, nearSegs: 18, farSegs: 8, maxLights: 14, fov: 72 },
  ultra: { name: 'Ultra', pixelRatio: 1.5, shadows: true, shadowSize: 4096, viewRadius: 5, nearSegs: 22, farSegs: 10, maxLights: 18, fov: 72 },
};
export function getQuality(q) { return QUALITY_PRESETS[q] || QUALITY_PRESETS.medium; }
export function nextLowerQuality(q) {
  const i = QUALITY_ORDER.indexOf(q);
  return i > 0 ? QUALITY_ORDER[i - 1] : null;
}
