// Building pieces (11 types x 3 material tiers = 33) and 13 stations / furniture.
export const TIERS = {
  wood: { id: 'wood', name: 'Wood', tint: '#b58a5c', hpMult: 1.0, costMult: 1.0, desc: 'Light, quick, cosy.' },
  stone: { id: 'stone', name: 'Stone', tint: '#a6acb0', hpMult: 2.4, costMult: 1.9, desc: 'Solid against claws.' },
  metal: { id: 'metal', name: 'Metal', tint: '#cdd5dc', hpMult: 4.5, costMult: 3.4, desc: 'Fortress-grade plating.' },
};
export const TIER_ORDER = ['wood', 'stone', 'metal'];

// Base costs are for wood. Stone and metal are derived in scaleCost().
export const PIECES = [
  { id: 'foundation', name: 'Foundation', hp: 480, cost: { wood: 8, thatch: 8, fiber: 8 }, snap: 'cell', desc: 'The grounded base of every structure.' },
  { id: 'wall', name: 'Wall', hp: 320, cost: { wood: 8, thatch: 6, fiber: 4 }, snap: 'edge', desc: 'Solid wall segment. Snaps to foundation edges.' },
  { id: 'doorframe', name: 'Doorframe', hp: 300, cost: { wood: 10, thatch: 4, fiber: 4 }, snap: 'edge', desc: 'Holds a hinged door.' },
  { id: 'door', name: 'Door', hp: 260, cost: { wood: 6, fiber: 4, stone: 2 }, snap: 'door', desc: 'Places into a doorframe. E to open or close.' },
  { id: 'window', name: 'Window Wall', hp: 250, cost: { wood: 7, thatch: 4, fiber: 4, stone: 2 }, snap: 'edge', desc: 'A wall with a view.' },
  { id: 'ceiling', name: 'Ceiling', hp: 360, cost: { wood: 10, thatch: 8, fiber: 4 }, snap: 'cell', desc: 'A floor above — needs walls or pillars.' },
  { id: 'railing', name: 'Railing', hp: 160, cost: { wood: 4, fiber: 4 }, snap: 'edge', desc: 'Keeps you from tumbling off the edge.' },
  { id: 'ramp', name: 'Ramp', hp: 300, cost: { wood: 10, fiber: 4 }, snap: 'cell', desc: 'Walkable slope to the next floor.' },
  { id: 'stairs', name: 'Stairs', hp: 300, cost: { wood: 9, fiber: 4, stone: 2 }, snap: 'cell', desc: 'Sturdy steps between floors.' },
  { id: 'pillar', name: 'Pillar', hp: 420, cost: { wood: 8, stone: 4, fiber: 4 }, snap: 'corner', desc: 'Supports ceilings and looks imposing.' },
  { id: 'roof', name: 'Sloped Roof', hp: 240, cost: { wood: 5, thatch: 12, fiber: 4 }, snap: 'cell', desc: 'A thatched roof to turn the rain.' },
];
export const PIECE_MAP = Object.fromEntries(PIECES.map((p) => [p.id, p]));

export function scaleCost(base, tier) {
  const t = TIERS[tier] || TIERS.wood;
  if (tier === 'wood') return { ...base };
  const total = Object.values(base).reduce((a, b) => a + b, 0);
  if (tier === 'stone') {
    return { stone: Math.ceil(total * 0.62), wood: Math.ceil((base.wood || 0) * 0.45), fiber: Math.max(0, Math.ceil((base.fiber || 0) * 0.4)) };
  }
  return { metal_ingot: Math.max(2, Math.ceil(total * 0.11)), wood: Math.max(1, Math.ceil((base.wood || 0) * 0.35)), cementing_paste: Math.max(1, Math.ceil(total * 0.035)) };
}

export function pieceBuildOptions() {
  const out = [];
  for (const tier of TIER_ORDER) {
    for (const p of PIECES) {
      out.push({
        id: `piece:${p.id}:${tier}`, kind: 'piece', piece: p.id, tier, name: `${TIERS[tier].name} ${p.name}`,
        hp: Math.round(p.hp * TIERS[tier].hpMult), cost: scaleCost(p.cost, tier), desc: p.desc, snap: p.snap,
        icon: `piece_${p.id}`, tint: TIERS[tier].tint,
      });
    }
  }
  return out;
}

export const STATIONS_LIST = [
  { id: 'campfire', name: 'Campfire', hp: 200, cost: { wood: 4, thatch: 8, stone: 6, fiber: 4 }, station: 'cookpot', light: 9, warmth: 14, radius: 2.0, desc: 'Cooks food, warms survivors and keeps predators at bay. Counts as a Cooking Pot.' },
  { id: 'standing_torch', name: 'Standing Torch', hp: 90, cost: { wood: 2, thatch: 4, fiber: 4, stone: 1 }, light: 12, warmth: 2, radius: 0.8, desc: 'A tall burning brand that lights the night.' },
  { id: 'sleeping_bag', name: 'Sleeping Bag', hp: 100, cost: { hide: 3, fiber: 12, thatch: 6 }, respawn: true, radius: 2.4, desc: 'Sleep until dawn and set your respawn point.' },
  { id: 'bed', name: 'Explorer\'s Bed', hp: 180, cost: { wood: 10, hide: 8, fiber: 16, thatch: 8 }, respawn: true, radius: 2.4, desc: 'A proper bed. Sleep to heal fully and save your respawn.' },
  { id: 'storage_chest', name: 'Storage Chest', hp: 220, cost: { wood: 12, fiber: 8, hide: 4 }, storage: 24, radius: 1.4, desc: 'Stores 24 stacks of supplies.' },
  { id: 'large_crate', name: 'Large Storage Crate', hp: 440, cost: { wood: 24, metal_ingot: 4, fiber: 12, hide: 8 }, storage: 48, radius: 2.0, desc: 'Stores 48 stacks. Room for a whole expedition.' },
  { id: 'workbench', name: 'Workbench', hp: 280, cost: { wood: 16, stone: 8, fiber: 12, hide: 2 }, station: 'workbench', radius: 2.0, desc: 'Unlocks tools, bows, saddles, armour and more. Repair equipment here.' },
  { id: 'smithy', name: 'Smithy', hp: 520, cost: { wood: 20, stone: 20, metal_ingot: 8, hide: 6, fiber: 10 }, station: 'forge', radius: 2.2, desc: 'A master workshop that also counts as a Forge.' },
  { id: 'forge', name: 'Stone Forge', hp: 620, cost: { stone: 40, wood: 12, metal_ingot: 6, hide: 8, sparkpowder: 4 }, station: 'forge', light: 5, warmth: 6, radius: 2.4, desc: 'Smelts ore and forges iron and obsidian gear.' },
  { id: 'cookpot', name: 'Cooking Pot', hp: 320, cost: { stone: 24, wood: 8, hide: 4, fiber: 8, metal_ingot: 2 }, station: 'cookpot', radius: 2.0, desc: 'A dedicated cooking station for stews and feasts.' },
  { id: 'mortar_pestle', name: 'Mortar & Pestle', hp: 240, cost: { stone: 18, wood: 6, clay: 6, fiber: 4 }, station: 'alchemy', radius: 1.8, desc: 'Grinds berries, mushrooms and crystals into tonics and pastes.' },
  { id: 'drying_rack', name: 'Drying Rack', hp: 170, cost: { wood: 10, thatch: 12, fiber: 12, hide: 4 }, storage: 8, utility: 'drying', radius: 2.2, desc: 'Holds 8 stacks. Slowly dries raw meat into jerky over time.' },
  { id: 'preserving_bin', name: 'Preserving Bin', hp: 260, cost: { wood: 14, hide: 8, fiber: 10, stone: 4, oil: 2 }, storage: 16, utility: 'preserve', radius: 2.0, desc: 'Holds 16 stacks. A cool, dry pantry for long expeditions.' },
];
export const STATION_MAP = Object.fromEntries(STATIONS_LIST.map((s) => [s.id, s]));

export function allBuildOptions() {
  const out = pieceBuildOptions();
  for (const st of STATIONS_LIST) {
    out.push({ id: `station:${st.id}`, kind: 'station', station: st.id, name: st.name, hp: st.hp, cost: { ...st.cost }, desc: st.desc, radius: st.radius, icon: `station_${st.id}`, tint: '#d6b36a' });
  }
  return out;
}
export function findBuildOption(id) { return allBuildOptions().find((o) => o.id === id) || null; }
export const BUILD_OPTION_COUNT = pieceBuildOptions().length + STATIONS_LIST.length; // 46
