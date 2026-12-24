// 138 hand-authored items. Everything is data-driven so UI, crafting and loot share one source of truth.
const ITEMS = {};
const add = (o) => { ITEMS[o.id] = o; return o; };

// ---------------- Resources (30) ----------------
const res = (id, name, tint, desc, icon = 'stone', extra = {}) => add({ id, name, cat: 'resource', icon, tint, desc, stack: 100, weight: 0.25, rarity: 'common', ...extra });
res('fiber', 'Fiber', '#b8cf7a', 'Tough plant strands. The beginning of almost everything.', 'fiber', { weight: 0.08 });
res('thatch', 'Thatch', '#d6b96a', 'Dry palm leaves and reeds, good for roofs and kindling.', 'thatch', { weight: 0.06 });
res('wood', 'Wood', '#b5814a', 'Seasoned timber from the island forests.', 'wood', { weight: 0.5 });
res('stone', 'Stone', '#a8adb0', 'Common rock, useful for tools and masonry.', 'stone', { weight: 0.6 });
res('flint', 'Flint', '#6d7680', 'A sharp-edged stone for blades and sparks.', 'flint', { weight: 0.35 });
res('hide', 'Hide', '#a8794f', 'Raw animal hide. Scrape and tan it for leather.', 'hide', { weight: 0.3 });
res('pelt', 'Thick Pelt', '#d9c39a', 'Warm winter fur from the high peaks.', 'pelt', { weight: 0.35, rarity: 'uncommon' });
res('chitin', 'Chitin', '#6d8f7a', 'Hard shell plates from armoured creatures.', 'chitin', { weight: 0.3, rarity: 'uncommon' });
res('keratin', 'Keratin', '#e0cf9c', 'Horn and claw sheaths, strong and light.', 'horn', { weight: 0.25 });
res('bone', 'Bone', '#e8e0c8', 'Sturdy bone, for tools, glue and fetishes.', 'bone', { weight: 0.3 });
res('obsidian', 'Obsidian', '#5b4b86', 'Volcanic glass that fractures into wicked edges.', 'obsidian', { weight: 0.4, rarity: 'uncommon' });
res('metal_ore', 'Metal Ore', '#b9916c', 'Rock veined with rich ferrous ore.', 'ore', { weight: 0.8 });
res('metal_ingot', 'Metal Ingot', '#c7ced4', 'A refined ingot ready for the forge.', 'ingot', { weight: 0.5, rarity: 'uncommon' });
res('crystal', 'Primal Crystal', '#7fe1e8', 'Luminous crystal that hums with stored energy.', 'crystal', { weight: 0.3, rarity: 'rare' });
res('sulfur', 'Sulfur', '#e5c94a', 'Brimstone from the caldera. Burns with a blue flame.', 'sulfur', { weight: 0.4 });
res('oil', 'Black Oil', '#3d3b44', 'Thick seep-oil, fuel for fire and preserving.', 'oil', { weight: 0.5 });
res('coal', 'Coal', '#3b3f45', 'Dense charcoal that burns long and hot.', 'coal', { weight: 0.5 });
res('sparkpowder', 'Sparkpowder', '#e9e2d0', 'A pinch ignites instantly. Handle with care.', 'powder', { weight: 0.1, stack: 200 });
res('gunpowder', 'Gunpowder', '#55504a', 'The island\'s answer to thunder.', 'powder', { weight: 0.1, stack: 200, rarity: 'uncommon' });
res('cementing_paste', 'Cementing Paste', '#d4cfc0', 'Chitin, stone and resin beaten into mortar.', 'paste', { weight: 0.3, rarity: 'uncommon' });
res('clay', 'Clay', '#bd8a6b', 'Wet earth dug from riverbanks.', 'clay', { weight: 0.5 });
res('sand', 'Sand', '#e3d2a1', 'Fine warm sand, for glass and grit.', 'sand', { weight: 0.4 });
res('salt', 'Salt', '#f2efe6', 'Crystals scraped from tidal rocks.', 'salt', { weight: 0.15 });
res('rare_mushroom', 'Glowcap Mushroom', '#8de3c2', 'A rare bioluminescent fungus with potent properties.', 'mushroom', { weight: 0.1, rarity: 'rare' });
res('sunberry', 'Sunberry', '#ffc247', 'Sweet golden berries. Dodos adore them. Eat: +10 hunger, +4 thirst.', 'berry', { weight: 0.05, stack: 200, useKind: 'food', nutrition: { hunger: 10, thirst: 4, health: 1 }, cooldown: 0.8, handTame: 45 });
res('azureberry', 'Azureberry', '#62aef2', 'Cool blue berries, juicy and hydrating. Eat: +5 hunger, +12 thirst.', 'berry', { weight: 0.05, stack: 200, useKind: 'food', nutrition: { hunger: 5, thirst: 12 }, cooldown: 0.8, handTame: 22 });
res('narcoberry', 'Narcoberry', '#7766bf', 'Bitter purple berries. Increases torpor: use to keep knocked-out creatures asleep.', 'berry', { weight: 0.05, stack: 200, useKind: 'food', nutrition: { hunger: 3, torpor: 34 }, cooldown: 1.0, healTorporOnCreature: 28 });
res('stimberry', 'Stimberry', '#e85b5b', 'Sharp red berries that banish drowsiness. -18 torpor, +8 stamina.', 'berry', { weight: 0.05, stack: 200, useKind: 'food', nutrition: { hunger: 3, torpor: -18, stamina: 8 }, cooldown: 1.0 });
res('prime_hide', 'Prime Pelt', '#c99762', 'Supple, unblemished hide prized by crafters.', 'hide', { weight: 0.4, rarity: 'rare' });
res('ancient_dust', 'Ancient Dust', '#b6e38a', 'Glowing residue left behind by relics of the old ones.', 'dust', { weight: 0.05, stack: 200, rarity: 'rare' });

// ---------------- Food & Tonics (22) ----------------
const food = (id, name, icon, tint, desc, nutrition, extra = {}) => add({ id, name, cat: 'food', icon, tint, desc, stack: 50, weight: 0.2, rarity: 'common', useKind: 'food', cooldown: 1.1, nutrition, ...extra });
food('raw_meat', 'Raw Meat', 'meat', '#c96a6a', 'Fresh meat. Cook it to make it safe and filling.', { hunger: 12, health: -1 });
food('cooked_meat', 'Cooked Meat', 'meat', '#b77a4a', 'Seared over a campfire. Restores a solid meal.', { hunger: 32, health: 4 });
food('prime_meat', 'Prime Meat', 'meat', '#d8747d', 'Rich, tender cut from a prime creature.', { hunger: 18, health: 1 }, { rarity: 'uncommon' });
food('cooked_prime_meat', 'Cooked Prime Meat', 'meat', '#c6844d', 'The best meal on the island. Restores plenty.', { hunger: 52, health: 12 }, { rarity: 'uncommon' });
food('jerky', 'Dried Jerky', 'jerky', '#8d5a3c', 'Salted and smoked. Light, filling and long-lasting.', { hunger: 26, health: 3 }, { weight: 0.1 });
food('raw_fish', 'Raw Fish', 'fish', '#7fb3c9', 'Slippery catch. Better cooked.', { hunger: 8, thirst: 4, health: -1 });
food('cooked_fish', 'Cooked Fish', 'fish', '#d1a779', 'Flaky fish, a healthy meal.', { hunger: 24, thirst: 4, health: 5 });
food('berry_jam', 'Berry Jam', 'jar', '#b04a72', 'Sunberries and azureberries reduced into a sweet spread.', { hunger: 28, thirst: 16, stamina: 15 }, { rarity: 'uncommon' });
food('mushroom_stew', 'Mushroom Stew', 'stew', '#cfa26a', 'Hearty glowcap stew. Warms the bones.', { hunger: 44, thirst: 12, health: 15, temp: 8 }, { rarity: 'uncommon' });
food('salt_ration', 'Salted Ration', 'ration', '#d7b46f', 'Compact travel food wrapped in leaves.', { hunger: 30, thirst: -4 });
food('energy_bar', 'Energy Bar', 'bar', '#cfa95a', 'Dense seeds, berries and fat. Quick stamina.', { hunger: 20, stamina: 35 });
food('med_brew', 'Healing Brew', 'brew', '#e0514f', 'A bitter red tonic that closes wounds quickly.', { health: 45 }, { rarity: 'uncommon', useKind: 'tonic' });
food('stamina_tonic', 'Stamina Tonic', 'brew', '#e7c14a', 'Bracing yellow tonic. Restores 65 stamina.', { stamina: 65 }, { rarity: 'uncommon', useKind: 'tonic' });
food('oxygen_tonic', 'Oxygen Tonic', 'brew', '#59b6e0', 'Fizzing blue draught that lets you hold your breath far longer.', { oxygen: 80 }, { rarity: 'uncommon', useKind: 'tonic' });
food('antidote', 'Antidote', 'brew', '#83c96a', 'Neutralises venom and clears poison.', { cure: ['poison'], health: 8 }, { rarity: 'uncommon', useKind: 'tonic' });
food('tonic_torpor', 'Torpor Tonic', 'brew', '#8f7ad6', 'Sharp stimulant that clears torpor.', { torpor: -55, stamina: 10 }, { rarity: 'uncommon', useKind: 'tonic' });
food('warming_broth', 'Warming Broth', 'stew', '#e09a54', 'Spiced bone broth. Raises body temperature.', { hunger: 16, temp: 22 }, { useKind: 'food' });
food('cooling_sherbet', 'Cooling Sherbet', 'sherbet', '#9edbe8', 'Iced azureberry sherbet. Lowers body temperature.', { thirst: 22, temp: -22 }, { useKind: 'food' });
food('soothing_salve', 'Soothing Salve', 'salve', '#9fc97a', 'Herbal balm that stops bleeding and mends burns.', { health: 20, cure: ['bleed', 'burn'] }, { rarity: 'uncommon', useKind: 'tonic' });
food('honey_cake', 'Honey Cake', 'cake', '#e4b55c', 'A rare treat. Restores hunger, health and mood.', { hunger: 48, health: 20, stamina: 25 }, { rarity: 'rare' });
food('feast_platter', 'Explorer\'s Feast', 'platter', '#d79a5e', 'A full meal that restores almost everything.', { hunger: 80, thirst: 30, health: 35, stamina: 40, temp: 10 }, { rarity: 'rare', weight: 0.6 });
food('trail_mix', 'Trail Mix', 'bar', '#c9975c', 'Nuts, dried berries and jerky. Restores a little of everything.', { hunger: 22, thirst: 6, stamina: 18, health: 5 });

// ---------------- Tools & Weapons (25) ----------------
const tool = (id, name, icon, tint, desc, extra) => add({ id, name, icon, tint, desc, stack: 1, weight: 1, rarity: 'common', cat: 'tool', ...extra });
const weapon = (id, name, icon, tint, desc, weaponStats, extra = {}) => add({ id, name, cat: 'weapon', icon, tint, desc, stack: 1, weight: 1.5, rarity: 'common', useKind: 'weapon', weapon: weaponStats, ...extra });

weapon('spear', 'Stone Spear', 'spear', '#b99a6a', 'A long reach and a flint point. Good for keeping teeth at bay.', { kind: 'melee', damage: 26, range: 3.5, cooldown: 0.78, durability: 140, sneakMult: 1.8 }, { weight: 2.0 });
weapon('club', 'Wooden Club', 'club', '#a97a4a', 'Heavy and blunt. Builds torpor quickly and knocks creatures out.', { kind: 'melee', damage: 16, torpor: 22, range: 2.7, cooldown: 0.65, durability: 160, sneakMult: 2.2 }, { weight: 2.2 });
weapon('sword', 'Iron Sword', 'sword', '#d3d9de', 'Forged for the expedition. Fast, sharp and reliable.', { kind: 'melee', damage: 42, range: 3.05, cooldown: 0.6, durability: 300, sneakMult: 1.8 }, { rarity: 'uncommon', weight: 2.0 });
weapon('pike', 'Iron Pike', 'pike', '#c3c8cb', 'A long anti-predator pike. Strikes from safety.', { kind: 'melee', damage: 34, range: 4.5, cooldown: 0.95, durability: 260, sneakMult: 1.6 }, { rarity: 'uncommon', weight: 3.0 });
weapon('slingshot', 'Slingshot', 'slingshot', '#b08556', 'Fires stones that deal little damage but plenty of torpor. Start here for taming.', { kind: 'ranged', damage: 5, torpor: 20, range: 46, cooldown: 0.85, durability: 120, ammo: ['stone_ammo'], spread: 0.03, aimZoom: 1.25, projectile: 'stone' }, { weight: 0.8 });
weapon('bow', 'Hunting Bow', 'bow', '#c49a62', 'A silent, accurate bow. Switch arrows with X.', { kind: 'ranged', damage: 24, range: 86, cooldown: 1.0, durability: 180, ammo: ['arrow_stone', 'arrow_tranq', 'arrow_fire'], spread: 0.016, aimZoom: 1.55, projectile: 'arrow' }, { rarity: 'uncommon', weight: 1.2 });
weapon('crossbow', 'Crossbow', 'crossbow', '#9e7a52', 'Slow to cock, devastating at range. Fires bolts and flares.', { kind: 'ranged', damage: 44, range: 105, cooldown: 1.65, durability: 240, ammo: ['bolt_stone', 'bolt_tranq', 'flare'], spread: 0.008, aimZoom: 1.8, projectile: 'bolt' }, { rarity: 'rare', weight: 2.8 });
weapon('rifle', 'Expedition Rifle', 'rifle', '#8c7d6a', 'A thunderous single-shot rifle. Headshots are lethal.', { kind: 'ranged', damage: 108, range: 190, cooldown: 1.45, durability: 300, ammo: ['rifle_round', 'rifle_tranq'], spread: 0.0035, aimZoom: 2.2, projectile: 'bullet', loud: true }, { rarity: 'epic', weight: 3.5 });

tool('stone_pickaxe', 'Stone Pickaxe', 'pickaxe', '#9ba1a5', 'Chips stone and ore from the island\'s bones.', { rarity: 'common', weight: 1.8, durability: 100, useKind: 'weapon', weapon: { kind: 'melee', damage: 12, range: 2.8, cooldown: 0.55, durability: 100, tool: 'pickaxe', gather: { rock: 2.2, metal_ore: 2.0, crystal: 2.0, sulfur: 2.0, obsidian: 2.0, coal: 1.6, salt: 1.6, sand: 1.4, clay: 1.4, ancient_dust: 1.2 } } });
tool('stone_hatchet', 'Stone Hatchet', 'hatchet', '#a39584', 'Fells saplings and splits palms for wood and thatch.', { weight: 1.6, durability: 100, useKind: 'weapon', weapon: { kind: 'melee', damage: 14, range: 2.8, cooldown: 0.58, durability: 100, tool: 'hatchet', gather: { wood: 2.2, thatch: 1.6, fiber: 1.2 } } });
tool('metal_pickaxe', 'Iron Pickaxe', 'pickaxe', '#d2d9de', 'Bites deep into volcanic rock and crystal.', { rarity: 'uncommon', weight: 2.2, durability: 260, useKind: 'weapon', weapon: { kind: 'melee', damage: 21, range: 2.9, cooldown: 0.5, durability: 260, tool: 'pickaxe', gather: { rock: 3.4, metal_ore: 3.2, crystal: 3.2, sulfur: 3.0, obsidian: 3.2, coal: 2.6, salt: 2.4, sand: 2.2, clay: 2.2, ancient_dust: 2.0 } } });
tool('metal_hatchet', 'Iron Hatchet', 'hatchet', '#c6d0d8', 'Fells the tallest redwood in a few swings.', { rarity: 'uncommon', weight: 2.0, durability: 260, useKind: 'weapon', weapon: { kind: 'melee', damage: 25, range: 2.9, cooldown: 0.52, durability: 260, tool: 'hatchet', gather: { wood: 3.4, thatch: 2.4, fiber: 1.8 } } });
tool('torch', 'Torch', 'torch', '#ffb04a', 'A burning brand that lights the dark and keeps the cold at bay.', { weight: 0.8, durability: 220, useKind: 'weapon', light: true, weapon: { kind: 'melee', damage: 9, fire: true, range: 2.5, cooldown: 0.6, durability: 220, tool: 'torch', gather: {} } });
tool('spyglass', 'Spyglass', 'spyglass', '#b08c5e', 'Far-seeing brass tube. Hold right mouse to zoom.', { weight: 0.6, useKind: 'tool', toolType: 'spyglass' });
tool('compass', 'Brass Compass', 'compass', '#d4ad62', 'A needle that always finds north. (Passive: clearer compass)', { weight: 0.3, useKind: 'tool', toolType: 'compass' });
tool('waterskin', 'Waterskin', 'waterskin', '#9a6f4c', 'A skin of fresh water. Drink to restore 38 thirst.', { weight: 0.5, useKind: 'food', cooldown: 1.2, nutrition: { thirst: 38 }, stack: 10 });
tool('canteen', 'Iron Canteen', 'canteen', '#9aa4ab', 'Keeps water cool and clean. Restores 70 thirst.', { rarity: 'uncommon', weight: 0.6, useKind: 'food', cooldown: 1.2, nutrition: { thirst: 70 }, stack: 10 });
tool('bola', 'Bola', 'bola', '#b7986c', 'Three weighted cords. Left click to throw and root a creature for 6 seconds.', { weight: 1.2, stack: 5, useKind: 'throwable', weapon: { kind: 'thrown', range: 26, cooldown: 1.8, root: 6, durability: 1 }, rarity: 'uncommon' });
tool('shield', 'Wooden Shield', 'shield', '#b28856', 'Straps to your offhand. Adds 8 armour and steadies your guard.', { weight: 2.5, durability: 200, equipSlot: 'offhand', armor: 8, rarity: 'uncommon' });
tool('fishing_rod', 'Fishing Rod', 'rod', '#bf9a62', 'Cast into calm water with left click to catch fish. Patience required.', { weight: 0.8, durability: 80, useKind: 'tool', toolType: 'fishing_rod' });
tool('climbing_pick', 'Climbing Pick', 'climbpick', '#a8b0b6', 'Makes steep climbing faster and cheaper on stamina. (Hold while equipped)', { rarity: 'uncommon', weight: 1.4, durability: 140, useKind: 'tool', toolType: 'climbing_pick' });
tool('lantern', 'Storm Lantern', 'lantern', '#ffd27a', 'A warm, windproof light. Keep it in your hotbar to see at night.', { rarity: 'uncommon', weight: 1.1, useKind: 'tool', toolType: 'lantern', light: true });
tool('repair_hammer', 'Repair Hammer', 'hammer', '#9fa6ac', 'Tap structures with left click to restore their health.', { weight: 1.8, durability: 180, useKind: 'tool', toolType: 'repair_hammer' });
tool('tracking_whistle', 'Tracking Whistle', 'whistle', '#d8c08a', 'Left click to call all nearby tamed creatures to your side.', { weight: 0.2, useKind: 'tool', toolType: 'tracking_whistle' });
tool('camp_kit', 'Field Camp Kit', 'kit', '#c7a76a', 'A small bundle of rations, salve and dry socks. Use for a quick pick-me-up.', { rarity: 'uncommon', weight: 1.0, useKind: 'food', cooldown: 2.0, nutrition: { hunger: 25, thirst: 25, health: 20, temp: 8 } });

// ---------------- Ammo (9) ----------------
const ammo = (id, name, tint, desc, extra) => add({ id, name, cat: 'ammo', icon: 'arrow', tint, desc, stack: 200, weight: 0.03, rarity: 'common', ammoType: 'arrow', ...extra });
ammo('stone_ammo', 'Sling Stones', '#a9adb0', 'Smooth pebbles for a slingshot. Low damage, solid torpor.', { ammoType: 'stone', damage: 0, torpor: 0, icon: 'stone' });
ammo('arrow_stone', 'Stone Arrow', '#b9a488', 'Flint-tipped arrow. Standard hunting ammunition.', { ammoType: 'arrow', damage: 0, torpor: 0 });
ammo('arrow_tranq', 'Tranq Arrow', '#8e7ad8', 'Coated in sedative. Deals little damage but fills torpor.', { ammoType: 'arrow', damage: -14, torpor: 40, rarity: 'uncommon' });
ammo('arrow_fire', 'Fire Arrow', '#ff8c3a', 'Burning pitch arrow. Sets targets alight.', { ammoType: 'arrow', damage: 8, torpor: 0, fire: true, rarity: 'uncommon' });
ammo('bolt_stone', 'Iron Bolt', '#b8c0c7', 'Heavy crossbow bolt with an iron head.', { ammoType: 'bolt', damage: 10, torpor: 0, icon: 'bolt', rarity: 'uncommon' });
ammo('bolt_tranq', 'Tranq Bolt', '#927bdc', 'Powerful sedative bolt for the crossbow.', { ammoType: 'bolt', damage: -18, torpor: 70, icon: 'bolt', rarity: 'rare' });
ammo('rifle_round', 'Rifle Round', '#d8b25c', 'High-velocity brass cartridge.', { ammoType: 'rifle', damage: 0, torpor: 0, icon: 'bullet', rarity: 'rare' });
ammo('rifle_tranq', 'Tranq Cartridge', '#9a82e2', 'Rifle cartridge tipped with a concentrated sedative payload.', { ammoType: 'rifle', damage: -60, torpor: 110, icon: 'bullet', rarity: 'epic' });
ammo('flare', 'Signal Flare', '#ff6d4a', 'Burns bright red and frightens creatures. Fired from a crossbow.', { ammoType: 'flare', damage: 4, torpor: 0, fire: true, icon: 'flare', rarity: 'uncommon' });

// ---------------- Armor (25) ----------------
const ARMOR_TIERS = [
  { key: 'hide', name: 'Hide', mat: '#a97b50', rarity: 'common', armor: { helm: 15, chest: 30, legs: 20, gloves: 10, boots: 12 }, dur: 110, cold: 0, desc: 'Stitched hides. Better than bare skin.' },
  { key: 'fur', name: 'Fur', mat: '#d6c29a', rarity: 'uncommon', armor: { helm: 25, chest: 45, legs: 30, gloves: 15, boots: 18 }, dur: 150, cold: 0.08, desc: 'Thick pelts that keep the mountain wind out.' },
  { key: 'chitin', name: 'Chitin', mat: '#6f9783', rarity: 'uncommon', armor: { helm: 40, chest: 70, legs: 50, gloves: 25, boots: 28 }, dur: 210, cold: 0.02, desc: 'Layered carapace plates. Light and tough.' },
  { key: 'iron', name: 'Iron', mat: '#c3ccd3', rarity: 'rare', armor: { helm: 60, chest: 100, legs: 75, gloves: 35, boots: 40 }, dur: 320, cold: 0, desc: 'Hammered iron plate for the serious explorer.' },
  { key: 'obsidian', name: 'Obsidian', mat: '#7560a8', rarity: 'epic', armor: { helm: 85, chest: 140, legs: 105, gloves: 50, boots: 55 }, dur: 420, cold: 0.03, desc: 'Volcanic glass alloy. The island\'s finest protection.', heat: 0.06 },
];
const ARMOR_SLOTS = [
  { key: 'helm', name: 'Helm', icon: 'helm', weight: 0.8 },
  { key: 'chest', name: 'Cuirass', icon: 'chest', weight: 2.2 },
  { key: 'legs', name: 'Greaves', icon: 'legs', weight: 1.6 },
  { key: 'gloves', name: 'Gauntlets', icon: 'gloves', weight: 0.6 },
  { key: 'boots', name: 'Boots', icon: 'boots', weight: 0.9 },
];
for (const t of ARMOR_TIERS) {
  for (const s of ARMOR_SLOTS) {
    add({
      id: `${t.key}_${s.key}`, name: `${t.name} ${s.name}`, cat: 'armor', icon: s.icon, tint: t.mat,
      desc: `${t.desc} Armour +${t.armor[s.key]}${t.cold ? `, Cold resist +${Math.round(t.cold * 100)}%` : ''}.`,
      stack: 1, weight: s.weight, rarity: t.rarity, equipSlot: s.key, armor: t.armor[s.key], durability: t.dur, coldResist: t.cold || 0, heatResist: t.heat || 0, tier: t.key,
    });
  }
}

// ---------------- Saddles (7) ----------------
const saddle = (id, name, icon, tint, desc, extra) => add({ id, name, cat: 'saddle', icon, tint, desc, stack: 1, weight: 4, rarity: 'uncommon', useKind: 'saddle', ...extra });
saddle('hide_saddle', 'Hide Saddle', 'saddle', '#a97b50', 'Simple riding saddle for small and medium land creatures.', { fits: ['land'], weight: 3 });
saddle('reinforced_saddle', 'Reinforced Saddle', 'saddle', '#c4a36a', 'Padded, buckled saddle. Fits all standard land creatures.', { fits: ['land', 'land_large'], rarity: 'uncommon' });
saddle('aerial_saddle', 'Aerial Saddle', 'saddle', '#8fbfd9', 'Lightweight harness with safety straps for flying mounts.', { fits: ['air'], rarity: 'rare' });
saddle('aquatic_saddle', 'Aquatic Saddle', 'saddle', '#5fb0c9', 'Streamlined saddle with grip straps for ocean mounts.', { fits: ['water'], rarity: 'rare' });
saddle('war_saddle', 'War Saddle', 'saddle', '#c56a4e', 'Armoured saddle that adds +15% mounted damage.', { fits: ['land', 'land_large'], rarity: 'rare', war: true });
saddle('cargo_saddle', 'Cargo Saddle', 'saddle', '#b8975c', 'Framed saddle with extra pack space (+25 carry slots).', { fits: ['land', 'land_large'], rarity: 'rare', cargo: true });
saddle('titan_saddle', 'Titan Saddle', 'saddle', '#8a6fc0', 'Massive platform saddle required for giant land creatures.', { fits: ['land_giant'], rarity: 'epic' });

// ---------------- Eggs, Relics & Trophies (20) ----------------
const egg = (id, name, species, tint, rarity = 'rare') => add({ id, name, cat: 'egg', icon: 'egg', tint, desc: `A ${name.toLowerCase()} with a warm, faintly moving shell.`, stack: 1, weight: 1.2, rarity, eggSpecies: species, useKind: 'egg' });
egg('dodo_egg', 'Dodo Egg', 'dodo', '#e8d8b0', 'uncommon');
egg('parasaur_egg', 'Parasaur Egg', 'parasaur', '#9fc188', 'uncommon');
egg('raptor_egg', 'Raptor Egg', 'raptor', '#b9855a', 'rare');
egg('trike_egg', 'Triceratops Egg', 'triceratops', '#c48c5e', 'rare');
egg('stego_egg', 'Stegosaurus Egg', 'stegosaurus', '#8aa77a', 'rare');
egg('ptera_egg', 'Pteranodon Egg', 'pteranodon', '#c9b59a', 'rare');
egg('carno_egg', 'Carnotaurus Egg', 'carnotaurus', '#b96b5c', 'rare');
egg('rex_egg', 'Tyrannosaurus Egg', 'tyrannosaurus', '#a8795e', 'epic');

const relic = (id, name, tint, desc, index, rarity = 'epic') => add({ id, name, cat: 'relic', icon: 'relic', tint, desc, stack: 1, weight: 2.5, rarity, useKind: 'relic', relicIndex: index });
relic('relic_tide', 'Relic of Tides', '#5fc3df', 'A wave-carved stone that still drips brine. One of five keys to the Ashcrown Gate.', 0);
relic('relic_ember', 'Relic of Embers', '#ff8547', 'A warm coal-like idol that pulses like a heartbeat. One of five keys to the Ashcrown Gate.', 1);
relic('relic_frost', 'Relic of Frost', '#a9dcf2', 'Cold enough to sting. One of five keys to the Ashcrown Gate.', 2, 'epic');
relic('relic_verdant', 'Relic of Verdance', '#8ed17b', 'A moss-grown idol that smells of rain. One of five keys to the Ashcrown Gate.', 3);
relic('relic_void', 'Relic of the Void', '#b08be6', 'Light seems to fall into it. One of five keys to the Ashcrown Gate.', 4, 'legendary');

const trophy = (id, name, icon, tint, desc, extra = {}) => add({ id, name, cat: 'trophy', icon, tint, desc, stack: 1, weight: 0.8, rarity: 'rare', ...extra });
trophy('alpha_claw', 'Alpha Claw', 'claw', '#d8c6a0', 'A trophy claw from a mighty predator.', { rarity: 'rare' });
trophy('alpha_fang', 'Alpha Fang', 'fang', '#eee4c8', 'A curved fang the length of a forearm.', { rarity: 'epic' });
trophy('alpha_horn', 'Alpha Horn', 'horn', '#e0cf9c', 'A crown-like horn from a herd guardian.', { rarity: 'rare' });
trophy('boss_heart', 'Heart of Ashcrown', 'heart', '#ff7a45', 'Still warm. Proof that the tyrant of the caldera has fallen.', { rarity: 'legendary' });
trophy('ancient_key', 'Ancient Key', 'key', '#c9b26a', 'An obsidian-and-brass key found in a hidden cave vault.', { rarity: 'rare' });
trophy('cave_map', 'Cave Survey Map', 'map', '#cdb88e', 'Charcoal rubbings showing all five cave entrances.', { rarity: 'uncommon', useKind: 'map' });
trophy('primal_sigil', 'Primal Sigil', 'sigil', '#8fd1b0', 'A resonant sigil left by the first survivors. Unlocks an extra insight point.', { rarity: 'rare', useKind: 'sigil' });

export const ITEM_LIST = Object.values(ITEMS);
export const ITEM_COUNT = ITEM_LIST.length;
export const ITEMS_BY_ID = ITEMS;
export function getItem(id) { return ITEMS[id] || null; }
export function itemName(id) { const it = ITEMS[id]; return it ? it.name : id; }
export function isStackable(item) { return !!item && (item.stack || 1) > 1; }
export function itemRarityClass(item) { return `rarity-${item?.rarity || 'common'}`; }

export const RARITY_COLORS = { common: '#b8c2b2', uncommon: '#7fcf9a', rare: '#66b8e8', epic: '#c08bf0', legendary: '#ffc247' };
export const CATEGORY_LABELS = { resource: 'Resources', food: 'Food & Tonics', tool: 'Tools', weapon: 'Weapons', ammo: 'Ammunition', armor: 'Armour', saddle: 'Saddles', egg: 'Eggs', relic: 'Relics', trophy: 'Trophies' };

// Sanity check in development.
if (ITEM_COUNT !== 138) console.warn(`[ItemDatabase] expected 138 items, found ${ITEM_COUNT}`);
