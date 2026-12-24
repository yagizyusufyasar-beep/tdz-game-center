// 19 expedition missions — from waking on the beach to dethroning the Ashcrown.
const obj = (type, target, count, label) => ({ type, target, count: count || 1, label: label || '' });

export const MISSIONS = [
  {
    id: 'castaway', title: 'Castaway', chapter: 'I · The Shore', subtitle: 'First hour',
    desc: 'You wake on a nameless beach with salt in your lungs and an island humming beyond the treeline. Start with what the shore provides.',
    objectives: [
      obj('gather', 'fiber', 12, 'Gather Fiber from bushes'),
      obj('gather', 'stone', 6, 'Pick up Stone from rocks'),
      obj('gather', 'flint', 2, 'Find Flint along the beach'),
      obj('gather', 'wood', 4, 'Punch trees for Wood'),
    ],
    rewards: { xp: 140, insight: 2, items: [['waterskin', 1], ['sunberry', 4]] },
  },
  {
    id: 'tools', title: 'Tools of the Trade', chapter: 'I · The Shore', subtitle: 'Knap your first tools',
    desc: 'Bare hands will only get you so far. Craft a Stone Pickaxe and a Stone Hatchet — then the island\'s resources are truly open to you.',
    objectives: [
      obj('craft', 'stone_pickaxe', 1, 'Craft a Stone Pickaxe'),
      obj('craft', 'stone_hatchet', 1, 'Craft a Stone Hatchet'),
    ],
    rewards: { xp: 180, insight: 2, items: [['fiber', 10], ['stone', 4]] },
  },
  {
    id: 'flame', title: 'Feed the Flame', chapter: 'I · The Shore', subtitle: 'Fire, food and warmth',
    desc: 'Night is cold and meat is risky raw. Place a Campfire and cook your first meal. Open Build Mode with B, choose Stations & Furniture, then Campfire.',
    objectives: [
      obj('build', 'campfire', 1, 'Build a Campfire (B → Stations)'),
      obj('craft', 'cooked_meat', 1, 'Cook Cooked Meat at a Campfire'),
    ],
    rewards: { xp: 220, insight: 2, items: [['raw_meat', 2], ['thatch', 12]] },
  },
  {
    id: 'dodo', title: 'Friendly Feathers', chapter: 'I · The Shore', subtitle: 'Hand taming',
    desc: 'Dodos are trusting creatures. Hold Sunberries in your hotbar, walk slowly up to a wild Dodo and press E to hand-feed it until it follows you.',
    objectives: [obj('tame', 'dodo', 1, 'Hand-tame a Dodo with Sunberries')],
    rewards: { xp: 240, insight: 2, items: [['sunberry', 6], ['hide', 2]] },
  },
  {
    id: 'sling', title: 'Slingshot Savvy', chapter: 'II · The Wilds', subtitle: 'Your first knockout',
    desc: 'Bigger animals need patience and a sedative. Craft a Slingshot, load it with Sling Stones, and fill a wild creature\'s torpor bar until it collapses.',
    objectives: [
      obj('craft', 'slingshot', 1, 'Craft a Slingshot'),
      obj('knockout', 'any', 1, 'Knock out a wild creature with torpor'),
    ],
    rewards: { xp: 280, insight: 2, items: [['stone_ammo', 15], ['hide', 4]] },
  },
  {
    id: 'trailblazer', title: 'Trail Blazer', chapter: 'II · The Wilds', subtitle: 'Read the island',
    desc: 'The old ones left marks across the island: ruins, research camps, lookout vistas. Discover two landmarks and recover one journal page.',
    objectives: [
      obj('discover', 'any', 2, 'Discover landmarks (ruins, camps, vistas)'),
      obj('journal', 'any', 1, 'Collect a journal page'),
    ],
    rewards: { xp: 300, insight: 2, items: [['berry_jam', 1], ['fiber', 20]] },
  },
  {
    id: 'shelter', title: 'Shelter from the Storm', chapter: 'II · The Wilds', subtitle: 'A roof of your own',
    desc: 'Build a Foundation, raise two Walls and lay a Sleeping Bag. A bed sets your respawn point and lets you sleep through the dangerous night.',
    objectives: [
      obj('build', 'foundation', 1, 'Place a Foundation'),
      obj('build', 'wall', 2, 'Place 2 Walls'),
      obj('build', 'sleeping_bag', 1, 'Place a Sleeping Bag'),
    ],
    rewards: { xp: 340, insight: 3, items: [['wood', 24], ['thatch', 20], ['hide', 4]] },
  },
  {
    id: 'rodeo', title: 'First Rodeo', chapter: 'II · The Wilds', subtitle: 'Saddle up',
    desc: 'Craft a Hide Saddle at a Workbench, tame a Parasaur, then equip the saddle from its creature panel (F) and mount up with E.',
    objectives: [
      obj('build', 'workbench', 1, 'Build a Workbench'),
      obj('craft', 'hide_saddle', 1, 'Craft a Hide Saddle'),
      obj('tame', 'parasaur', 1, 'Tame a Parasaur'),
      obj('ride', 'any', 1, 'Ride a tamed creature'),
    ],
    rewards: { xp: 420, insight: 3, items: [['hide', 10], ['metal_ingot', 2]] },
  },
  {
    id: 'ruins', title: 'Echoes of the Fallen', chapter: 'III · The Deep Places', subtitle: 'Ruins and research camps',
    desc: 'Three ruined temples and three abandoned research camps dot the island. Find one of each and reach level 8.',
    objectives: [
      obj('discover', 'ruin', 1, 'Discover an ancient ruin'),
      obj('discover', 'research', 1, 'Discover a research site'),
      obj('level', 'any', 8, 'Reach level 8'),
    ],
    rewards: { xp: 460, insight: 4, items: [['crystal', 1], ['sparkpowder', 6]] },
  },
  {
    id: 'depths', title: 'Into the Depths', chapter: 'III · The Deep Places', subtitle: 'The first cave',
    desc: 'Five cave systems burrow beneath the island, each holding a relic of the old ones. Enter any cave, claim its relic and return to the daylight.',
    objectives: [
      obj('cave', 'any', 1, 'Enter a cave level'),
      obj('relic', 'any', 1, 'Claim a cave relic'),
    ],
    rewards: { xp: 520, insight: 4, items: [['oxygen_tonic', 2], ['torch', 2]] },
  },
  {
    id: 'biggame', title: 'Big Game', chapter: 'III · The Deep Places', subtitle: 'Bow and tranq arrows',
    desc: 'The giants shrug off sling stones. Craft a Hunting Bow and Tranq Arrows, then bring down and tame a Triceratops.',
    objectives: [
      obj('craft', 'bow', 1, 'Craft a Hunting Bow'),
      obj('craft', 'arrow_tranq', 5, 'Craft 5 Tranq Arrows'),
      obj('tame', 'triceratops', 1, 'Tame a Triceratops'),
    ],
    rewards: { xp: 560, insight: 4, items: [['rare_mushroom', 4], ['prime_meat', 2]] },
  },
  {
    id: 'nest', title: 'Nest Egg', chapter: 'III · The Deep Places', subtitle: 'The next generation',
    desc: 'Tamed creatures left together may breed. Hatch an egg or welcome a live-born calf, and raise the young to adulthood with care.',
    objectives: [
      obj('breed', 'any', 1, 'Breed two tamed creatures'),
      obj('hatch', 'any', 1, 'Hatch or birth a creature'),
      obj('adult', 'any', 1, 'Raise a creature to adulthood'),
    ],
    rewards: { xp: 520, insight: 5, items: [['rare_mushroom', 4], ['sunberry', 15]] },
  },
  {
    id: 'forge', title: 'Forge of Ages', chapter: 'III · The Deep Places', subtitle: 'Iron and fire',
    desc: 'Build a Stone Forge, smelt Metal Ingots from ore and hammer out an Iron Sword.',
    objectives: [
      obj('build', 'forge', 1, 'Build a Stone Forge'),
      obj('craft', 'metal_ingot', 2, 'Smelt 2 Metal Ingots'),
      obj('craft', 'sword', 1, 'Forge an Iron Sword'),
    ],
    rewards: { xp: 620, insight: 4, items: [['metal_ore', 8], ['hide', 8]] },
  },
  {
    id: 'sky', title: 'Skybound', chapter: 'IV · Sky and Sea', subtitle: 'Wings of the island',
    desc: 'Tame a Pteranodon, craft an Aerial Saddle and take to the skies. Press Space to climb and C to descend while flying.',
    objectives: [
      obj('tame', 'pteranodon', 1, 'Tame a Pteranodon'),
      obj('craft', 'aerial_saddle', 1, 'Craft an Aerial Saddle'),
      obj('ride', 'pteranodon', 1, 'Fly a Pteranodon'),
    ],
    rewards: { xp: 680, insight: 5, items: [['crystal', 2], ['stamina_tonic', 3]] },
  },
  {
    id: 'tides', title: 'Terrors of the Deep', chapter: 'IV · Sky and Sea', subtitle: 'Beneath the waves',
    desc: 'Tame an Ichthyosaurus, craft an Aquatic Saddle and dive beneath the ocean surface. Watch your oxygen — and what circles below.',
    objectives: [
      obj('tame', 'ichthyosaurus', 1, 'Tame an Ichthyosaurus'),
      obj('craft', 'aquatic_saddle', 1, 'Craft an Aquatic Saddle'),
      obj('ride', 'ichthyosaurus', 1, 'Ride an Ichthyosaurus'),
    ],
    rewards: { xp: 680, insight: 5, items: [['oxygen_tonic', 3], ['oil', 6]] },
  },
  {
    id: 'relics', title: 'Relic Hunter', chapter: 'IV · Sky and Sea', subtitle: 'Five keys to the gate',
    desc: 'Every cave holds one relic. Gather all five and explore at least three cave levels — the relics are the only keys that can open the Ashcrown Gate.',
    objectives: [
      obj('relic', 'any', 5, 'Collect all 5 cave relics'),
      obj('cave', 'any', 3, 'Explore 3 cave levels'),
    ],
    rewards: { xp: 1000, insight: 8, items: [['med_brew', 3], ['crystal', 4]] },
  },
  {
    id: 'cartographer', title: 'Island Cartographer', chapter: 'IV · Sky and Sea', subtitle: 'Every secret',
    desc: 'Stand at all five vistas, recover ten journal pages and uncover at least four hidden resource pockets.',
    objectives: [
      obj('discover', 'vista', 5, 'Reach all 5 vistas'),
      obj('journal', 'any', 10, 'Recover 10 journal pages'),
      obj('discover', 'pocket', 4, 'Uncover 4 hidden resource pockets'),
    ],
    rewards: { xp: 900, insight: 7, items: [['primal_sigil', 1], ['feast_platter', 1]] },
  },
  {
    id: 'wake', title: 'Wake the Caldera', chapter: 'V · The Ashcrown', subtitle: 'Prepare for the tyrant',
    desc: 'The Ashcrown Gate stands in the caldera of the great volcano. Reach level 25, gather Obsidian and travel to the Ashen Caldera.',
    objectives: [
      obj('level', 'any', 25, 'Reach level 25'),
      obj('gather', 'obsidian', 6, 'Gather 6 Obsidian'),
      obj('biome', 'volcano', 1, 'Enter the Ashen Caldera'),
    ],
    rewards: { xp: 1200, insight: 9, items: [['rifle_round', 10], ['med_brew', 3], ['cooked_prime_meat', 2]] },
  },
  {
    id: 'ashcrown', title: 'Primal Survival', chapter: 'V · The Ashcrown', subtitle: 'The end boss',
    desc: 'Present all five relics at the Ashcrown Gate in the caldera and face the ancient tyrant. End its reign, and the island is yours.',
    objectives: [obj('boss', 'ashcrown', 1, 'Defeat Ashcrown, the Caldera Tyrant')],
    rewards: { xp: 3000, insight: 12, items: [['boss_heart', 1], ['primal_sigil', 1]] },
  },
];

export const MISSION_MAP = Object.fromEntries(MISSIONS.map((m, i) => [m.id, { ...m, index: i }]));
export function getMission(id) { return MISSION_MAP[id]; }
if (MISSIONS.length !== 19) console.warn(`[MissionDatabase] expected 19 missions, found ${MISSIONS.length}`);

export const JOURNAL_PAGES = [
  { id: 'journal_1', title: 'Landfall', text: 'Day 1. The storm took the Meridian and all hands but me. This island is not on any chart I have ever seen. The birds here do not fly from me — they have never learned to fear people.' },
  { id: 'journal_2', title: 'The First Camp', text: 'Day 4. Flint on the tideline, fiber in every thicket. We — I — will manage. I keep saying we. Old habit from the ship.' },
  { id: 'journal_3', title: 'Notes on Dodos', text: 'Day 9. The fat birds will eat sunberries straight from my palm. They follow me now. It is absurd how much courage one small, stupid companion lends a person.' },
  { id: 'journal_4', title: 'Sergeant Halloway', text: 'Day 15. Found a survey stake with a brass cap: HALLOWAY, N. — GEOLOGICAL SURVEY. So there were others. His handwriting is very neat for a man about to be eaten.' },
  { id: 'journal_5', title: 'The Glowing Caves', text: 'Day 22. Crystal seams in the sea caves. They hum when the tide comes in. The old ones — whoever they were — built walls around some of them, and then built walls inside those walls.' },
  { id: 'journal_6', title: 'Sailing the Skies', text: 'Day 30. A pteranodon let me close enough to drop a sedated fish at its feet. Three fish later, it wore a saddle. I have never felt so alive as I did leaving the cliff edge.' },
  { id: 'journal_7', title: 'The Caldera', text: 'Day 41. Smoke rises in the north-east. Halloway\'s notes call it "the Crown". They stop mid-sentence there, every time. I do not think that is a coincidence.' },
  { id: 'journal_8', title: 'Field Notes: Megalodon', text: 'Day 52. The sharks here are the size of longboats. I watched one breach beside the reef and understood, very clearly, that the sea is not mine.' },
  { id: 'journal_9', title: 'The Relics', text: 'Day 68. Five idols: tide, ember, frost, verdance, void. Each cave guardian sits on one. They fit together like a key — and everything about the gate they open feels like a warning.' },
  { id: 'journal_10', title: 'The Breeding Pens', text: 'Day 80. My trike pair left an egg in the warm ash by the fire. I kept it warm for two nights, and on the third morning a tiny frill poked through the shell. Care for them, and they grow bold and strong.' },
  { id: 'journal_11', title: 'Halloway\'s Last Entry', text: 'Day 94. The gate does not want strength. It wants all five relics, and it does not care whether you are ready. If you are reading this, bring arrows. Bring many arrows.' },
  { id: 'journal_12', title: 'On the Deep Ones', text: 'Day 106. Mosasaurs sing at dusk. I thought it was the wind in the cliffs until one surfaced beside my raft and looked at me with a very old eye.' },
  { id: 'journal_13', title: 'The Ashcrown', text: 'Day 121. It is not a dinosaur. It is what the island made when it decided it had had enough of being hunted. It wears a crown of lava and the mountain answers when it roars.' },
  { id: 'journal_14', title: 'Seeds of Tomorrow', text: 'Day 140. Planted sunberries along the south beach today. In a year there will be a thicket. In ten, a feast. This is how you survive a place: you leave it richer.' },
  { id: 'journal_15', title: 'For Whoever Comes Next', text: 'If you found all these pages, you know this island now: gentle where it can be, terrible where it must be. Tame what you can. Build what you need. Leave the rest wild.' },
];
