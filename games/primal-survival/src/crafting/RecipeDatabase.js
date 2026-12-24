// 100 blueprints. Five crafting station types: hand, workbench, forge, cookpot, alchemy.
// insight === 0 means the blueprint is known from the start. Others are unlocked in the Blueprint tree.
const RECIPES = {};
const add = (id, name, cat, output, count, station, ingredients, time, xp, insight = 0, level = 1, desc = '') => {
  RECIPES[id] = { id, name, cat, output, count, station, ingredients, time, xp, insight, level, desc, tier: insight >= 5 ? 5 : insight >= 3 ? 4 : insight >= 2 ? 3 : insight >= 1 ? 2 : 1 };
};

// ---- Tools & Weapons (25) ----
add('stone_pickaxe', 'Stone Pickaxe', 'Tools', 'stone_pickaxe', 1, 'hand', [['wood', 2], ['stone', 2], ['fiber', 4]], 2, 6, 0, 1, 'Your first real mining tool.');
add('stone_hatchet', 'Stone Hatchet', 'Tools', 'stone_hatchet', 1, 'hand', [['wood', 2], ['stone', 2], ['fiber', 4]], 2, 6, 0, 1, 'Fell trees and strip thatch.');
add('torch', 'Torch', 'Tools', 'torch', 1, 'hand', [['wood', 1], ['thatch', 2], ['fiber', 2]], 1, 3, 0, 1, 'Light for caves and dark nights.');
add('waterskin', 'Waterskin', 'Tools', 'waterskin', 1, 'hand', [['hide', 6], ['fiber', 10]], 3, 8, 0, 1, 'A refillable hide flask — here, a welcome drink.');
add('spear', 'Stone Spear', 'Weapons', 'spear', 1, 'hand', [['wood', 3], ['flint', 1], ['fiber', 6]], 2.5, 10, 0, 1, 'Reach and a sharp point.');
add('club', 'Wooden Club', 'Weapons', 'club', 1, 'hand', [['wood', 4], ['fiber', 8], ['hide', 1]], 2.5, 10, 0, 1, 'Blunt force for building torpor.');
add('slingshot', 'Slingshot', 'Weapons', 'slingshot', 1, 'hand', [['wood', 4], ['fiber', 8], ['hide', 2]], 3, 12, 0, 2, 'Your first taming weapon.');
add('bola', 'Bola', 'Weapons', 'bola', 1, 'hand', [['fiber', 6], ['hide', 2], ['stone', 1]], 2, 8, 0, 2, 'Roots a creature for six seconds.');
add('stone_ammo', 'Sling Stones', 'Ammunition', 'stone_ammo', 10, 'hand', [['stone', 2]], 1, 2, 0, 1, 'Ten smooth pebbles.');
add('torch_bundle', 'Bundle of Torches', 'Tools', 'torch', 2, 'hand', [['wood', 2], ['thatch', 4], ['fiber', 4]], 2, 5, 0, 1, 'Two torches at once.');
add('sling_stones', 'Flint-Knapped Stones', 'Ammunition', 'stone_ammo', 15, 'hand', [['stone', 3], ['flint', 1]], 2, 5, 0, 2, 'A pouch of well-rounded shot.');
add('skewered_meat', 'Skewered Meat', 'Cooking', 'cooked_meat', 2, 'cookpot', [['raw_meat', 2], ['wood', 1]], 5, 5, 0, 2, 'Two portions roasted together.');
add('shield', 'Wooden Shield', 'Tools', 'shield', 1, 'workbench', [['wood', 12], ['hide', 8], ['fiber', 4]], 4, 14, 1, 4, 'Offhand protection.');
add('fishing_rod', 'Fishing Rod', 'Tools', 'fishing_rod', 1, 'workbench', [['wood', 4], ['fiber', 10], ['hide', 2]], 4, 10, 1, 4, 'Catch fish from calm water.');
add('bow', 'Hunting Bow', 'Weapons', 'bow', 1, 'workbench', [['wood', 8], ['fiber', 12], ['hide', 4]], 5, 18, 2, 5, 'A silent ranged weapon.');
add('compass', 'Brass Compass', 'Tools', 'compass', 1, 'workbench', [['metal_ingot', 2], ['crystal', 1], ['hide', 4]], 4, 16, 1, 6, 'Never lose north again.');
add('repair_hammer', 'Repair Hammer', 'Tools', 'repair_hammer', 1, 'workbench', [['wood', 2], ['stone', 2], ['fiber', 4]], 2, 6, 0, 3, 'Patch up structures.');
add('tracking_whistle', 'Tracking Whistle', 'Tools', 'tracking_whistle', 1, 'workbench', [['metal_ingot', 1], ['bone', 1], ['fiber', 2]], 3, 12, 1, 5, 'Calls tamed creatures to your side.');
add('climbing_pick', 'Climbing Pick', 'Tools', 'climbing_pick', 1, 'workbench', [['metal_ingot', 3], ['fiber', 6], ['hide', 2]], 5, 18, 1, 8, 'Climb faster and cheaper.');
add('canteen', 'Iron Canteen', 'Tools', 'canteen', 1, 'workbench', [['metal_ingot', 3], ['hide', 2]], 4, 16, 1, 8, 'A big cool drink.');
add('lantern', 'Storm Lantern', 'Tools', 'lantern', 1, 'workbench', [['metal_ingot', 2], ['crystal', 1], ['oil', 1]], 4, 18, 1, 9, 'A steady warm light.');
add('camp_kit', 'Field Camp Kit', 'Tools', 'camp_kit', 1, 'workbench', [['cooked_meat', 2], ['waterskin', 1], ['fiber', 2]], 4, 15, 1, 7, 'A quick pick-me-up.');
add('spyglass', 'Spyglass', 'Tools', 'spyglass', 1, 'workbench', [['metal_ingot', 4], ['crystal', 2]], 6, 24, 2, 10, 'See far-off landmarks and creatures.');
add('crossbow', 'Crossbow', 'Weapons', 'crossbow', 1, 'workbench', [['metal_ingot', 6], ['wood', 8], ['fiber', 10], ['hide', 4]], 10, 45, 3, 18, 'Slow, heavy and deadly.');
add('metal_pickaxe', 'Iron Pickaxe', 'Tools', 'metal_pickaxe', 1, 'forge', [['metal_ingot', 5], ['wood', 4], ['hide', 6]], 8, 28, 2, 12, 'Mines volcanic rock with ease.');
add('metal_hatchet', 'Iron Hatchet', 'Tools', 'metal_hatchet', 1, 'forge', [['metal_ingot', 5], ['wood', 4], ['hide', 6]], 8, 28, 2, 12, 'Fells the oldest trees.');
add('sword', 'Iron Sword', 'Weapons', 'sword', 1, 'forge', [['metal_ingot', 8], ['wood', 4], ['hide', 6]], 10, 40, 2, 14, 'A balanced forged blade.');
add('pike', 'Iron Pike', 'Weapons', 'pike', 1, 'forge', [['metal_ingot', 10], ['wood', 6], ['hide', 8]], 12, 45, 3, 16, 'Keeps huge predators at bay.');
add('rifle', 'Expedition Rifle', 'Weapons', 'rifle', 1, 'forge', [['metal_ingot', 14], ['wood', 8], ['oil', 4], ['crystal', 2]], 18, 90, 5, 28, 'The thunder of civilization.');

// ---- Ammunition (9) ----
add('arrow_stone', 'Stone Arrows', 'Ammunition', 'arrow_stone', 10, 'workbench', [['wood', 4], ['flint', 2], ['fiber', 4]], 3, 8, 0, 4, 'Ten flint-tipped arrows.');
add('arrow_tranq', 'Tranq Arrows', 'Ammunition', 'arrow_tranq', 5, 'workbench', [['wood', 4], ['flint', 2], ['fiber', 6], ['narcoberry', 2]], 4, 12, 1, 6, 'Sedative-coated arrows.');
add('arrow_fire', 'Fire Arrows', 'Ammunition', 'arrow_fire', 5, 'workbench', [['wood', 4], ['flint', 2], ['thatch', 4], ['oil', 2]], 4, 12, 1, 8, 'Burning pitch arrows.');
add('flare', 'Signal Flares', 'Ammunition', 'flare', 3, 'workbench', [['sparkpowder', 2], ['sulfur', 2], ['oil', 2], ['fiber', 2]], 4, 14, 1, 10, 'Bright burning bolts.');
add('swift_arrows', 'Swift Stone Arrows', 'Ammunition', 'arrow_stone', 8, 'workbench', [['wood', 6], ['flint', 3], ['fiber', 8]], 4, 12, 1, 6, 'A lighter batch of arrows.');
add('fire_arrows', 'Pitch Arrows', 'Ammunition', 'arrow_fire', 4, 'workbench', [['wood', 4], ['flint', 2], ['thatch', 6], ['oil', 3]], 4, 12, 1, 8, 'A second way to make fire arrows.');
add('bolt_stone', 'Iron Bolts', 'Ammunition', 'bolt_stone', 5, 'forge', [['metal_ingot', 3], ['wood', 4], ['fiber', 2]], 5, 16, 1, 12, 'Heavy crossbow bolts.');
add('bolt_tranq', 'Tranq Bolts', 'Ammunition', 'bolt_tranq', 3, 'forge', [['metal_ingot', 3], ['wood', 4], ['narcoberry', 4], ['rare_mushroom', 2]], 6, 20, 2, 16, 'Sedative bolts for giant creatures.');
add('rifle_round', 'Rifle Rounds', 'Ammunition', 'rifle_round', 5, 'forge', [['metal_ingot', 3], ['gunpowder', 2]], 6, 22, 2, 20, 'Five brass cartridges.');
add('rifle_tranq', 'Tranq Cartridges', 'Ammunition', 'rifle_tranq', 3, 'forge', [['metal_ingot', 3], ['gunpowder', 2], ['narcoberry', 4], ['rare_mushroom', 2]], 8, 30, 3, 30, 'Sedative rifle rounds.');

// ---- Armour (25) ----
const ARMOR_RECIPES = [
  // [tier, display, station, level, insight, baseMaterials]  Each slot gets scaled ingredient list.
  { tier: 'hide', name: 'Hide', station: 'workbench', level: 2, insight: 1, mats: (s) => [['hide', s * 2 + 2], ['fiber', s + 4]], per: { helm: 1, chest: 3, legs: 2, gloves: 0, boots: 1 } },
  { tier: 'fur', name: 'Fur', station: 'workbench', level: 10, insight: 2, mats: (s) => [['pelt', s * 2], ['hide', s], ['fiber', s + 4]], per: { helm: 2, chest: 4, legs: 3, gloves: 1, boots: 1 } },
  { tier: 'chitin', name: 'Chitin', station: 'workbench', level: 14, insight: 3, mats: (s) => [['chitin', s * 2 + 1], ['hide', s + 1], ['fiber', s + 4]], per: { helm: 2, chest: 5, legs: 4, gloves: 1, boots: 2 } },
  { tier: 'iron', name: 'Iron', station: 'forge', level: 20, insight: 4, mats: (s) => [['metal_ingot', s * 2 + 2], ['hide', s + 1], ['cementing_paste', 1 + Math.floor(s / 2)]], per: { helm: 2, chest: 5, legs: 4, gloves: 1, boots: 2 } },
  { tier: 'obsidian', name: 'Obsidian', station: 'forge', level: 34, insight: 6, mats: (s) => [['obsidian', s + 2], ['metal_ingot', s + 2], ['crystal', 1 + Math.floor(s / 2)], ['cementing_paste', 1 + Math.floor(s / 2)]], per: { helm: 3, chest: 7, legs: 5, gloves: 2, boots: 3 } },
];
const SLOT_NAMES = { helm: 'Helm', chest: 'Cuirass', legs: 'Greaves', gloves: 'Gauntlets', boots: 'Boots' };
for (const a of ARMOR_RECIPES) {
  for (const slot of Object.keys(SLOT_NAMES)) {
    const id = `${a.tier}_${slot}`;
    add(id, `${a.name} ${SLOT_NAMES[slot]}`, 'Armour', id, 1, a.station, a.mats(a.per[slot]), 4 + a.per[slot] * 2, 10 + a.per[slot] * 6, a.insight, a.level, `${a.name} armour piece.`);
  }
}

// ---- Saddles (7) ----
add('hide_saddle', 'Hide Saddle', 'Saddles', 'hide_saddle', 1, 'workbench', [['hide', 10], ['fiber', 12], ['wood', 4]], 8, 24, 1, 4, 'Ride small and medium land creatures.');
add('reinforced_saddle', 'Reinforced Saddle', 'Saddles', 'reinforced_saddle', 1, 'workbench', [['hide', 8], ['metal_ingot', 4], ['fiber', 12], ['cementing_paste', 4]], 12, 40, 2, 12, 'Fits land creatures of all standard sizes.');
add('aerial_saddle', 'Aerial Saddle', 'Saddles', 'aerial_saddle', 1, 'workbench', [['hide', 6], ['metal_ingot', 4], ['crystal', 4], ['fiber', 12]], 14, 48, 3, 18, 'Required to ride flying creatures.');
add('aquatic_saddle', 'Aquatic Saddle', 'Saddles', 'aquatic_saddle', 1, 'workbench', [['hide', 8], ['metal_ingot', 4], ['crystal', 2], ['fiber', 12], ['oil', 2]], 14, 48, 3, 18, 'Required to ride ocean creatures.');
add('war_saddle', 'War Saddle', 'Saddles', 'war_saddle', 1, 'workbench', [['hide', 10], ['metal_ingot', 8], ['cementing_paste', 4], ['crystal', 3], ['fiber', 12]], 16, 60, 4, 24, 'Adds 15% mounted damage.');
add('cargo_saddle', 'Cargo Saddle', 'Saddles', 'cargo_saddle', 1, 'workbench', [['hide', 12], ['metal_ingot', 6], ['fiber', 20], ['wood', 6]], 14, 50, 3, 20, 'Adds extra pack slots.');
add('titan_saddle', 'Titan Saddle', 'Saddles', 'titan_saddle', 1, 'forge', [['hide', 16], ['metal_ingot', 16], ['crystal', 6], ['cementing_paste', 8], ['fiber', 20]], 24, 100, 6, 36, 'For the giants of the island.');

// ---- Cooking & Tonics (19) ----
add('cooked_meat', 'Cooked Meat', 'Cooking', 'cooked_meat', 1, 'cookpot', [['raw_meat', 1], ['thatch', 1]], 3, 4, 0, 1, 'Safe and filling.');
add('cooked_prime_meat', 'Cooked Prime Meat', 'Cooking', 'cooked_prime_meat', 1, 'cookpot', [['prime_meat', 1], ['thatch', 1]], 4, 8, 0, 1, 'A proper feast.');
add('cooked_fish', 'Cooked Fish', 'Cooking', 'cooked_fish', 1, 'cookpot', [['raw_fish', 1], ['thatch', 1]], 3, 4, 0, 1, 'Flaky and wholesome.');
add('jerky', 'Dried Jerky', 'Cooking', 'jerky', 1, 'cookpot', [['raw_meat', 1], ['salt', 1], ['thatch', 1]], 6, 8, 1, 5, 'Light travel food.');
add('berry_jam', 'Berry Jam', 'Cooking', 'berry_jam', 1, 'cookpot', [['sunberry', 10], ['azureberry', 6]], 5, 8, 1, 4, 'Sweet and hydrating.');
add('mushroom_stew', 'Mushroom Stew', 'Cooking', 'mushroom_stew', 1, 'cookpot', [['rare_mushroom', 2], ['cooked_meat', 2], ['azureberry', 4]], 8, 16, 2, 8, 'Hearty and warming.');
add('salt_ration', 'Salted Ration', 'Cooking', 'salt_ration', 1, 'cookpot', [['cooked_meat', 2], ['salt', 1], ['sunberry', 4]], 6, 12, 1, 6, 'Compact trail food.');
add('energy_bar', 'Energy Bar', 'Cooking', 'energy_bar', 1, 'cookpot', [['sunberry', 6], ['azureberry', 4], ['jerky', 2]], 5, 12, 1, 6, 'Quick stamina in a leaf wrapper.');
add('warming_broth', 'Warming Broth', 'Cooking', 'warming_broth', 1, 'cookpot', [['cooked_meat', 1], ['sunberry', 4], ['thatch', 1]], 6, 10, 1, 6, 'Raises body temperature.');
add('cooling_sherbet', 'Cooling Sherbet', 'Cooking', 'cooling_sherbet', 1, 'cookpot', [['azureberry', 6], ['salt', 1]], 5, 10, 1, 6, 'Lowers body temperature.');
add('honey_cake', 'Honey Cake', 'Cooking', 'honey_cake', 1, 'cookpot', [['sunberry', 6], ['berry_jam', 2], ['azureberry', 4], ['rare_mushroom', 1]], 10, 24, 2, 14, 'A rare, restorative treat.');
add('feast_platter', 'Explorer\'s Feast', 'Cooking', 'feast_platter', 1, 'cookpot', [['cooked_prime_meat', 1], ['cooked_fish', 1], ['mushroom_stew', 1], ['sunberry', 4], ['honey_cake', 1]], 14, 40, 3, 20, 'A meal worthy of a conqueror.');
add('trail_mix', 'Trail Mix', 'Cooking', 'trail_mix', 1, 'cookpot', [['sunberry', 4], ['azureberry', 4], ['jerky', 1], ['rare_mushroom', 2]], 6, 14, 1, 10, 'A little of everything.');
add('herbed_fish', 'Herbed Fish Roast', 'Cooking', 'cooked_fish', 2, 'cookpot', [['raw_fish', 2], ['salt', 1], ['sunberry', 1]], 5, 8, 1, 4, 'Two fish roasted with berries and salt.');
add('spiced_steak', 'Spiced Prime Steak', 'Cooking', 'cooked_prime_meat', 1, 'cookpot', [['prime_meat', 1], ['oil', 1], ['salt', 1]], 5, 12, 1, 10, 'Seared in oil and salt.');
add('trail_rations', 'Trail Rations', 'Cooking', 'trail_mix', 2, 'cookpot', [['sunberry', 8], ['azureberry', 4], ['cooked_meat', 1]], 6, 12, 1, 8, 'Two bundles of trail mix.');
add('med_brew', 'Healing Brew', 'Alchemy', 'med_brew', 1, 'alchemy', [['rare_mushroom', 2], ['sunberry', 4], ['azureberry', 2]], 8, 16, 2, 8, 'Closes wounds fast.');
add('glowcap_elixir', 'Glowcap Elixir', 'Alchemy', 'med_brew', 1, 'alchemy', [['rare_mushroom', 2], ['sunberry', 2], ['waterskin', 1]], 6, 16, 1, 8, 'A simpler healing elixir.');
add('stamina_tonic', 'Stamina Tonic', 'Alchemy', 'stamina_tonic', 1, 'alchemy', [['stimberry', 4], ['azureberry', 2], ['rare_mushroom', 1]], 8, 16, 2, 8, 'Restores 65 stamina.');
add('oxygen_tonic', 'Oxygen Tonic', 'Alchemy', 'oxygen_tonic', 1, 'alchemy', [['azureberry', 4], ['rare_mushroom', 2], ['crystal', 1]], 8, 18, 2, 10, 'Hold your breath far longer.');
add('antidote', 'Antidote', 'Alchemy', 'antidote', 1, 'alchemy', [['stimberry', 4], ['rare_mushroom', 1], ['sunberry', 2]], 6, 12, 1, 8, 'Cures poison.');
add('tonic_torpor', 'Torpor Tonic', 'Alchemy', 'tonic_torpor', 1, 'alchemy', [['stimberry', 4], ['rare_mushroom', 2], ['narcoberry', 2]], 7, 14, 2, 10, 'Clears torpor.');
add('soothing_salve', 'Soothing Salve', 'Alchemy', 'soothing_salve', 1, 'alchemy', [['rare_mushroom', 2], ['azureberry', 4], ['fiber', 2]], 6, 12, 1, 8, 'Stops bleeding and soothes burns.');

// ---- Refining (4) ----
add('metal_ingot', 'Smelt Metal Ingot', 'Refining', 'metal_ingot', 1, 'forge', [['metal_ore', 2], ['wood', 1]], 5, 10, 0, 3, 'Ore into usable metal.');
add('sparkpowder', 'Sparkpowder', 'Refining', 'sparkpowder', 2, 'hand', [['flint', 2], ['stone', 1]], 2, 4, 0, 2, 'Crushed flint and stone.');
add('cementing_paste', 'Cementing Paste', 'Refining', 'cementing_paste', 2, 'alchemy', [['chitin', 2], ['stone', 4], ['clay', 1], ['sand', 1]], 6, 14, 1, 8, 'Mortar for strong structures.');
add('gunpowder', 'Gunpowder', 'Refining', 'gunpowder', 2, 'alchemy', [['sparkpowder', 2], ['sulfur', 1], ['coal', 1]], 6, 18, 2, 16, 'The stuff of thunder.');

// ---- Refining alternatives (4) ----
add('charcoal_burn', 'Charcoal Burn', 'Refining', 'coal', 2, 'forge', [['wood', 3], ['thatch', 1]], 5, 8, 1, 4, 'Wood burned slowly into coal.');
add('fused_quartz', 'Fused Quartz', 'Refining', 'crystal', 1, 'forge', [['sand', 4], ['sparkpowder', 2]], 8, 20, 2, 14, 'Sand fused into a crystal.');

export const RECIPES_BY_ID = RECIPES;
export const RECIPE_LIST = Object.values(RECIPES);
export const RECIPE_COUNT = RECIPE_LIST.length;
export function getRecipe(id) { return RECIPES[id] || null; }
export const STATIONS = {
  hand: { name: 'Field Crafting', icon: '✋', desc: 'Always available' },
  workbench: { name: 'Workbench', icon: '⚒', desc: 'Requires a Workbench nearby' },
  forge: { name: 'Forge', icon: '🔥', desc: 'Requires a Forge or Smithy nearby' },
  cookpot: { name: 'Cooking Pot', icon: '🍲', desc: 'Requires a Campfire or Cooking Pot nearby' },
  alchemy: { name: 'Mortar & Pestle', icon: '⚗', desc: 'Requires a Mortar & Pestle nearby' },
};
export const STATION_ORDER = ['hand', 'workbench', 'forge', 'cookpot', 'alchemy'];
if (RECIPE_COUNT !== 100) console.warn(`[RecipeDatabase] expected 100 recipes, found ${RECIPE_COUNT}`);
