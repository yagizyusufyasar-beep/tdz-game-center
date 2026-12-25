export function demoConfig(seed = (Math.random() * 1e9) | 0) {
  // (owner 2026-12-22: the menu's village stands in the Danger Zone; the map brings its own climate)
  const cfg = {
    mapType: 'danger', mapSize: 96, enemies: 1, difficulty: 'normal', startRes: 'high',
    startAge: 1, sandbox: true, seed, demo: true,
    peaceTime: 180,   // (the two villages live side by side: no arrows behind the menu)
  };
  return cfg;
}
