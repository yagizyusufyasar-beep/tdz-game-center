// 30 original species. Stats are tuned for a readable, single-player expedition.
// bodyType drives the procedural model builder; features add unique silhouettes.
const atk = (name, dmg, range, cooldown, extra = {}) => ({ name, dmg, range, cooldown, ...extra });
const herd = (min, max) => ({ type: 'herd', min, max });
const pack = (min, max) => ({ type: 'pack', min, max });
const solo = () => ({ type: 'solitary', min: 1, max: 1 });

const S = {};
const add = (s) => { S[s.id] = s; return s; };

// 1. Dodo
add({
  id: 'dodo', name: 'Dodo', epithet: 'Raphus islandicus', bodyType: 'bird', size: 0.72, colors: { primary: '#b7aa8e', secondary: '#8d7b5e', belly: '#e5d7b8', accent: '#e8a43e', glow: '#1b1a16' },
  features: [], desc: 'A plump, fearless ground bird. Dodos are easy to approach and adore Sunberries — the perfect first companion.',
  stats: { hp: 55, stamina: 70, melee: 60, speed: 2.3, sprint: 4.0, torpor: 70, weight: 20, xp: 14 },
  levelRange: [1, 12], habitat: ['beach', 'plains', 'mangrove'], activity: 'diurnal', diet: 'herbivore', temperament: 'passive',
  tame: { method: 'hand', favorite: 'sunberry', foods: { sunberry: 45, azureberry: 22, rare_mushroom: 30 } },
  ride: null, attacks: [atk('Desperate Peck', 4, 1.8, 1.4)], call: { pitch: 470, pattern: [0.08, 0.06, 0.1], wave: 'sine', vol: 0.55, range: 40, sweep: 0.25, fall: 1.12, filter: 2400 },
  breed: { mode: 'egg', gestation: 25, incubate: 45, tempMin: 16, tempMax: 34, mature: 110, eggItem: 'dodo_egg' }, group: solo(), spawnWeight: 8, rarity: 'common',
});
// 2. Compy
add({
  id: 'compy', name: 'Compy', epithet: 'Compsognathus gregalis', bodyType: 'theropod', size: 0.5, colors: { primary: '#8a9a5a', secondary: '#c2b46a', belly: '#e3d9a8', accent: '#d86a3c', glow: '#ffcf5a' },
  features: ['feathers'], desc: 'Tiny, quick and always hungry. Alone they are a nuisance; in a pack they can strip a carcass in minutes.',
  stats: { hp: 38, stamina: 90, melee: 55, speed: 4.6, sprint: 6.8, torpor: 50, weight: 15, xp: 10 },
  levelRange: [1, 14], habitat: ['jungle', 'redwood', 'bamboo'], activity: 'diurnal', diet: 'carnivore', temperament: 'skittish',
  tame: { method: 'knockout', favorite: 'raw_meat', foods: { raw_meat: 30, prime_meat: 40, cooked_meat: 20 } },
  ride: null, attacks: [atk('Nipping Bite', 4, 1.7, 1.0)], call: { pitch: 880, pattern: [0.05, 0.05, 0.07], wave: 'sawtooth', vol: 0.4, range: 35, sweep: 0.2, fall: 0.95, filter: 2600 },
  breed: { mode: 'egg', gestation: 30, incubate: 50, tempMin: 20, tempMax: 36, mature: 130 }, group: pack(3, 5), spawnWeight: 6, rarity: 'common',
});
// 3. Parasaur
add({
  id: 'parasaur', name: 'Parasaur', epithet: 'Parasaurolophus islandensis', bodyType: 'hadrosaur', size: 1.25, colors: { primary: '#7fa36e', secondary: '#4f7a55', belly: '#d6d4a6', accent: '#e6b24a', glow: '#1b1a16' },
  features: ['crest'], desc: 'A gentle crested hadrosaur with a haunting call. Strong enough to ride and excellent at stripping berries and thatch.',
  stats: { hp: 230, stamina: 190, melee: 85, speed: 4.4, sprint: 6.4, torpor: 150, weight: 140, xp: 32 },
  levelRange: [1, 24], habitat: ['plains', 'redwood', 'bamboo'], activity: 'diurnal', diet: 'herbivore', temperament: 'skittish',
  tame: { method: 'knockout', favorite: 'azureberry', foods: { azureberry: 30, sunberry: 20, rare_mushroom: 36, berry_jam: 40 } },
  ride: { saddle: 'land', speed: 1.25, harvest: 'berry', harvestPower: 1.5 },
  attacks: [atk('Sturdy Kick', 10, 2.8, 1.3, { knockback: 2 }), atk('Trumpeting Ram', 16, 3.0, 2.4, { torpor: 12 })],
  call: { pitch: 190, pattern: [0.5, 0.34], wave: 'triangle', vol: 0.6, range: 85, sweep: 0.3, fall: 0.8, filter: 1100, growl: false },
  breed: { mode: 'egg', gestation: 55, incubate: 95, tempMin: 15, tempMax: 32, mature: 220, eggItem: 'parasaur_egg' }, group: herd(2, 4), spawnWeight: 6, rarity: 'common',
});
// 4. Dilophosaur
add({
  id: 'dilophosaur', name: 'Dilophosaur', epithet: 'Dilophosaurus frater', bodyType: 'theropod', size: 0.9, colors: { primary: '#5f9a78', secondary: '#d3c25e', belly: '#e2d7a8', accent: '#d6493b', glow: '#ffd257' },
  features: ['crest_pair', 'frill'], desc: 'A crested ambusher that spreads a colourful neck frill and spits blinding venom. Keep your distance.',
  stats: { hp: 140, stamina: 150, melee: 95, speed: 5.0, sprint: 6.8, torpor: 120, weight: 70, xp: 26 },
  levelRange: [1, 20], habitat: ['swamp', 'jungle'], activity: 'crepuscular', diet: 'carnivore', temperament: 'territorial',
  tame: { method: 'knockout', favorite: 'prime_meat', foods: { prime_meat: 32, raw_meat: 22, cooked_meat: 16 } },
  ride: { saddle: 'land', speed: 1.15, harvest: 'none', harvestPower: 0 },
  attacks: [atk('Slashing Bite', 11, 2.3, 1.15), atk('Venom Spit', 6, 13, 2.6, { ranged: true, effect: 'poison', projectile: 'venom' })],
  call: { pitch: 520, pattern: [0.12, 0.09, 0.16], wave: 'sawtooth', vol: 0.55, range: 65, sweep: 0.35, fall: 0.9, filter: 1800 },
  breed: { mode: 'egg', gestation: 45, incubate: 80, tempMin: 20, tempMax: 35, mature: 190 }, group: solo(), spawnWeight: 4, rarity: 'uncommon',
});
// 5. Raptor
add({
  id: 'raptor', name: 'Raptor', epithet: 'Velociraptor phobos', bodyType: 'theropod', size: 1.15, colors: { primary: '#a7764a', secondary: '#5c4636', belly: '#ddc295', accent: '#e5a23c', glow: '#ffd257' },
  features: ['feathers', 'sickle_claw'], desc: 'A swift pack hunter with a terrible intelligence behind its eyes. Tame one and you gain a lightning-fast mount.',
  stats: { hp: 170, stamina: 160, melee: 110, speed: 6.2, sprint: 8.4, torpor: 150, weight: 90, xp: 38 },
  levelRange: [1, 26], habitat: ['plains', 'redwood', 'bamboo'], activity: 'crepuscular', diet: 'carnivore', temperament: 'aggressive',
  tame: { method: 'knockout', favorite: 'prime_meat', foods: { prime_meat: 34, raw_meat: 22, cooked_meat: 15 } },
  ride: { saddle: 'land', speed: 1.35, harvest: 'none', harvestPower: 0 },
  attacks: [atk('Ripping Bite', 15, 2.5, 1.0, { effect: 'bleed' }), atk('Leaping Claw', 20, 3.2, 2.2, { knockback: 1, effect: 'bleed' })],
  call: { pitch: 640, pattern: [0.14, 0.12, 0.22], wave: 'sawtooth', vol: 0.55, range: 75, sweep: 0.28, fall: 0.8, filter: 2000 },
  breed: { mode: 'egg', gestation: 50, incubate: 90, tempMin: 18, tempMax: 34, mature: 200, eggItem: 'raptor_egg' }, group: pack(2, 4), spawnWeight: 5, rarity: 'uncommon',
});
// 6. Triceratops
add({
  id: 'triceratops', name: 'Triceratops', epithet: 'Triceratops agger', bodyType: 'ceratopsian', size: 1.65, colors: { primary: '#8d7a62', secondary: '#63513f', belly: '#cfbea0', accent: '#b4593a', glow: '#1c1a15' },
  features: ['frill', 'horns'], desc: 'A living bulldozer. Its three horns can flip a predator twice its size, and its temper is best respected.',
  stats: { hp: 480, stamina: 230, melee: 120, speed: 4.0, sprint: 6.8, torpor: 340, weight: 450, xp: 70 },
  levelRange: [1, 32], habitat: ['plains', 'redwood', 'highlands'], activity: 'diurnal', diet: 'herbivore', temperament: 'defensive',
  tame: { method: 'knockout', favorite: 'rare_mushroom', foods: { rare_mushroom: 30, berry_jam: 26, azureberry: 18, sunberry: 12 } },
  ride: { saddle: 'land_large', speed: 1.2, harvest: 'berry', harvestPower: 2.2 },
  attacks: [atk('Horn Gore', 26, 3.4, 1.3, { knockback: 3 }), atk('Stampede Charge', 38, 5.0, 3.2, { charge: true, knockback: 5 })],
  call: { pitch: 108, pattern: [0.75, 0.5], wave: 'sawtooth', vol: 0.7, range: 95, sweep: 0.12, fall: 0.82, filter: 800, growl: true },
  breed: { mode: 'egg', gestation: 75, incubate: 130, tempMin: 14, tempMax: 30, mature: 300, eggItem: 'trike_egg' }, group: herd(1, 3), spawnWeight: 4, rarity: 'uncommon',
});
// 7. Stegosaurus
add({
  id: 'stegosaurus', name: 'Stegosaurus', epithet: 'Stegosaurus pinna', bodyType: 'stego', size: 1.5, colors: { primary: '#768a65', secondary: '#515f43', belly: '#c7c095', accent: '#d9863f', glow: '#1c1a15' },
  features: ['plates', 'tail_spikes'], desc: 'Plated back, spiked tail. Stegos are calm grazers until cornered, then their thagomash is devastating.',
  stats: { hp: 430, stamina: 210, melee: 115, speed: 3.8, sprint: 5.6, torpor: 300, weight: 380, xp: 62 },
  levelRange: [1, 30], habitat: ['plains', 'redwood', 'bamboo'], activity: 'diurnal', diet: 'herbivore', temperament: 'defensive',
  tame: { method: 'knockout', favorite: 'berry_jam', foods: { berry_jam: 32, azureberry: 22, sunberry: 14, rare_mushroom: 30 } },
  ride: { saddle: 'land_large', speed: 1.1, harvest: 'thatch', harvestPower: 2.0 },
  attacks: [atk('Tail Spike', 22, 3.8, 1.4, { effect: 'bleed' }), atk('Thagomash', 32, 4.6, 3.0, { aoe: true, effect: 'bleed' })],
  call: { pitch: 96, pattern: [0.55, 0.42], wave: 'triangle', vol: 0.62, range: 85, sweep: 0.1, fall: 0.86, filter: 750, growl: true },
  breed: { mode: 'egg', gestation: 75, incubate: 135, tempMin: 14, tempMax: 31, mature: 310, eggItem: 'stego_egg' }, group: herd(2, 3), spawnWeight: 4, rarity: 'uncommon',
});
// 8. Pachycephalosaurus
add({
  id: 'pachycephalosaurus', name: 'Pachycephalosaurus', epithet: 'Pachycephalosaurus ferox', bodyType: 'pachy', size: 1.2, colors: { primary: '#9a7c5a', secondary: '#69513d', belly: '#dac49e', accent: '#c8693e', glow: '#ffd257' },
  features: ['dome', 'horns'], desc: 'A thick-skulled headbutter. Its charging ram fills a target\'s torpor bar alarmingly fast.',
  stats: { hp: 260, stamina: 190, melee: 105, speed: 5.2, sprint: 7.2, torpor: 210, weight: 150, xp: 42 },
  levelRange: [1, 26], habitat: ['highlands', 'redwood', 'badlands'], activity: 'diurnal', diet: 'herbivore', temperament: 'territorial',
  tame: { method: 'knockout', favorite: 'rare_mushroom', foods: { rare_mushroom: 30, azureberry: 18, sunberry: 12 } },
  ride: { saddle: 'land', speed: 1.28, harvest: 'none', harvestPower: 0 },
  attacks: [atk('Skull Bash', 18, 2.8, 1.2, { torpor: 18, knockback: 2 }), atk('Headbutt Charge', 26, 4.2, 2.7, { torpor: 30, charge: true })],
  call: { pitch: 260, pattern: [0.18, 0.14], wave: 'triangle', vol: 0.55, range: 70, sweep: 0.15, fall: 0.86, filter: 1200 },
  breed: { mode: 'egg', gestation: 55, incubate: 95, tempMin: 12, tempMax: 30, mature: 220 }, group: solo(), spawnWeight: 4, rarity: 'uncommon',
});
// 9. Iguanodon
add({
  id: 'iguanodon', name: 'Iguanodon', epithet: 'Iguanodon manus', bodyType: 'hadrosaur', size: 1.35, colors: { primary: '#8a9a7a', secondary: '#5a6852', belly: '#d4cda6', accent: '#d8a34a', glow: '#1b1a16' },
  features: ['thumb_spikes'], desc: 'A sturdy, sociable herbivore with spiked thumbs. Patient, powerful, and a dependable family mount.',
  stats: { hp: 340, stamina: 220, melee: 100, speed: 4.2, sprint: 6.2, torpor: 260, weight: 280, xp: 48 },
  levelRange: [1, 28], habitat: ['plains', 'bamboo', 'mangrove'], activity: 'diurnal', diet: 'herbivore', temperament: 'passive',
  tame: { method: 'knockout', favorite: 'berry_jam', foods: { berry_jam: 30, azureberry: 22, sunberry: 14 } },
  ride: { saddle: 'land_large', speed: 1.15, harvest: 'berry', harvestPower: 1.8 },
  attacks: [atk('Thumb Slash', 18, 3.0, 1.3, { bleed: true }), atk('Body Check', 24, 3.6, 2.6, { knockback: 3 })],
  call: { pitch: 170, pattern: [0.4, 0.28], wave: 'triangle', vol: 0.55, range: 80, sweep: 0.2, fall: 0.85, filter: 1000 },
  breed: { mode: 'egg', gestation: 60, incubate: 105, tempMin: 16, tempMax: 33, mature: 240 }, group: herd(2, 4), spawnWeight: 5, rarity: 'common',
});
// 10. Carnotaurus
add({
  id: 'carnotaurus', name: 'Carnotaurus', epithet: 'Carnotaurus velox', bodyType: 'theropod', size: 1.5, colors: { primary: '#9b5a45', secondary: '#5d382e', belly: '#d6b48d', accent: '#e0a13f', glow: '#ffcf5a' },
  features: ['horns', 'tiny_arms', 'bull'], desc: 'A bull-headed sprinter with horns and vanishingly small arms. It relies on terrifying bursts of speed.',
  stats: { hp: 360, stamina: 230, melee: 125, speed: 6.0, sprint: 8.6, torpor: 330, weight: 240, xp: 62 },
  levelRange: [1, 30], habitat: ['badlands', 'plains'], activity: 'crepuscular', diet: 'carnivore', temperament: 'aggressive',
  tame: { method: 'knockout', favorite: 'prime_meat', foods: { prime_meat: 32, raw_meat: 22, cooked_meat: 14, cooked_prime_meat: 28 } },
  ride: { saddle: 'land_large', speed: 1.35, harvest: 'none', harvestPower: 0 },
  attacks: [atk('Horned Bite', 24, 3.0, 1.15), atk('Bull Rush', 36, 4.8, 3.0, { charge: true, knockback: 4 })],
  call: { pitch: 150, pattern: [0.3, 0.18, 0.42], wave: 'sawtooth', vol: 0.7, range: 100, sweep: 0.25, fall: 0.72, filter: 950, growl: true },
  breed: { mode: 'egg', gestation: 70, incubate: 120, tempMin: 18, tempMax: 34, mature: 280, eggItem: 'carno_egg' }, group: solo(), spawnWeight: 3, rarity: 'rare',
});
// 11. Ankylosaurus
add({
  id: 'ankylosaurus', name: 'Ankylosaurus', epithet: 'Ankylosaurus malleus', bodyType: 'ankylo', size: 1.4, colors: { primary: '#84715a', secondary: '#55483a', belly: '#c9b99a', accent: '#d48a45', glow: '#1b1a16' },
  features: ['armor', 'tail_club'], desc: 'A walking fortress with a bone-breaking tail club. Slow, but nearly impossible to kill and a superb miner.',
  stats: { hp: 560, stamina: 200, melee: 125, speed: 3.2, sprint: 4.8, torpor: 380, weight: 420, xp: 68 },
  levelRange: [1, 32], habitat: ['redwood', 'highlands', 'badlands'], activity: 'diurnal', diet: 'herbivore', temperament: 'defensive',
  tame: { method: 'knockout', favorite: 'rare_mushroom', foods: { rare_mushroom: 28, berry_jam: 24, azureberry: 16, sunberry: 10 } },
  ride: { saddle: 'land_large', speed: 1.05, harvest: 'rock', harvestPower: 2.6 },
  attacks: [atk('Tail Club', 28, 3.4, 1.5, { knockback: 3 }), atk('Shell Quake', 36, 4.2, 3.2, { aoe: true, torpor: 20 })],
  call: { pitch: 88, pattern: [0.4, 0.25], wave: 'sawtooth', vol: 0.65, range: 80, sweep: 0.05, fall: 0.9, filter: 650, growl: true },
  breed: { mode: 'egg', gestation: 80, incubate: 140, tempMin: 14, tempMax: 32, mature: 320 }, group: solo(), spawnWeight: 4, rarity: 'uncommon',
});
// 12. Kentrosaurus
add({
  id: 'kentrosaurus', name: 'Kentrosaurus', epithet: 'Kentrosaurus aculeatus', bodyType: 'stego', size: 1.15, colors: { primary: '#8d8a5a', secondary: '#5c5a3b', belly: '#d7ce9d', accent: '#c65b3d', glow: '#1c1a15' },
  features: ['plates', 'long_spikes'], desc: 'A smaller, spikier cousin of Stegosaurus. Its shoulder spines make it a risky meal for any predator.',
  stats: { hp: 270, stamina: 190, melee: 105, speed: 4.0, sprint: 5.6, torpor: 220, weight: 180, xp: 40 },
  levelRange: [1, 26], habitat: ['badlands', 'bamboo'], activity: 'diurnal', diet: 'herbivore', temperament: 'defensive',
  tame: { method: 'knockout', favorite: 'berry_jam', foods: { berry_jam: 30, azureberry: 20, sunberry: 12 } },
  ride: { saddle: 'land', speed: 1.1, harvest: 'thatch', harvestPower: 1.6 },
  attacks: [atk('Spine Lash', 16, 3.0, 1.2, { bleed: true }), atk('Spike Flurry', 22, 3.4, 2.6, { aoe: true, bleed: true })],
  call: { pitch: 195, pattern: [0.22, 0.18], wave: 'triangle', vol: 0.5, range: 65, sweep: 0.12, fall: 0.85, filter: 1100 },
  breed: { mode: 'egg', gestation: 55, incubate: 95, tempMin: 16, tempMax: 34, mature: 220 }, group: herd(2, 3), spawnWeight: 4, rarity: 'uncommon',
});
// 13. Dire Wolf
add({
  id: 'direwolf', name: 'Dire Wolf', epithet: 'Canis dirum', bodyType: 'mammal', size: 0.85, colors: { primary: '#7b8089', secondary: '#4c5058', belly: '#cfd2d4', accent: '#d7b25c', glow: '#ffd257' },
  features: ['mane', 'ears', 'fangs'], desc: 'A shaggy pack hunter of the cold highlands. Fiercely loyal once tamed, and fast enough to run down almost anything.',
  stats: { hp: 190, stamina: 210, melee: 105, speed: 6.4, sprint: 8.8, torpor: 160, weight: 110, xp: 38 },
  levelRange: [1, 26], habitat: ['snow', 'highlands', 'redwood'], activity: 'crepuscular', diet: 'carnivore', temperament: 'aggressive',
  tame: { method: 'knockout', favorite: 'prime_meat', foods: { prime_meat: 34, raw_meat: 24, cooked_meat: 16 } },
  ride: { saddle: 'land', speed: 1.38, harvest: 'none', harvestPower: 0 },
  attacks: [atk('Pack Bite', 14, 2.2, 0.95, { bleed: true }), atk('Throat Lunge', 20, 3.0, 2.2, { bleed: true })],
  call: { pitch: 310, pattern: [0.65, 0.1, 0.55], wave: 'sawtooth', vol: 0.55, range: 90, sweep: 0.08, fall: 0.78, filter: 1300 },
  breed: { mode: 'live', gestation: 65, incubate: 0, tempMin: -10, tempMax: 36, mature: 220 }, group: pack(3, 5), spawnWeight: 4, rarity: 'uncommon',
});
// 14. Sabertooth
add({
  id: 'sabertooth', name: 'Sabertooth', epithet: 'Smilodon ferus', bodyType: 'mammal', size: 1.05, colors: { primary: '#c39a63', secondary: '#8c663e', belly: '#e6d2aa', accent: '#e9d7ab', glow: '#ffd257' },
  features: ['sabers', 'mane', 'ears'], desc: 'A muscular ambush cat with twin ivory sabres. It pounces from cover and never lets go.',
  stats: { hp: 280, stamina: 200, melee: 125, speed: 6.3, sprint: 8.8, torpor: 230, weight: 160, xp: 52 },
  levelRange: [1, 28], habitat: ['snow', 'highlands', 'jungle'], activity: 'nocturnal', diet: 'carnivore', temperament: 'aggressive',
  tame: { method: 'knockout', favorite: 'prime_meat', foods: { prime_meat: 34, raw_meat: 22, cooked_meat: 14, cooked_prime_meat: 28 } },
  ride: { saddle: 'land_large', speed: 1.36, harvest: 'none', harvestPower: 0 },
  attacks: [atk('Sabre Bite', 24, 2.6, 1.1, { bleed: true }), atk('Pouncing Ambush', 34, 4.0, 2.8, { charge: true, bleed: true })],
  call: { pitch: 130, pattern: [0.55, 0.2, 0.65], wave: 'sawtooth', vol: 0.65, range: 95, sweep: 0.1, fall: 0.7, filter: 850, growl: true },
  breed: { mode: 'live', gestation: 80, incubate: 0, tempMin: -15, tempMax: 34, mature: 260 }, group: solo(), spawnWeight: 3, rarity: 'rare',
});
// 15. Woolly Mammoth
add({
  id: 'mammoth', name: 'Woolly Mammoth', epithet: 'Mammuthus primigenius', bodyType: 'mammal', size: 1.7, colors: { primary: '#7b5f4a', secondary: '#4e3b30', belly: '#b79d80', accent: '#efe0bd', glow: '#2a2118' },
  features: ['tusks', 'trunk', 'fur', 'ears'], desc: 'A mountain of shaggy fur and ivory. Mammoths are gentle giants that can trample a threat into the permafrost.',
  stats: { hp: 720, stamina: 240, melee: 140, speed: 3.6, sprint: 5.4, torpor: 560, weight: 700, xp: 105 },
  levelRange: [1, 34], habitat: ['snow', 'highlands'], activity: 'diurnal', diet: 'herbivore', temperament: 'defensive',
  tame: { method: 'knockout', favorite: 'rare_mushroom', foods: { rare_mushroom: 30, berry_jam: 24, azureberry: 16, sunberry: 10 } },
  ride: { saddle: 'land_giant', speed: 1.1, harvest: 'wood', harvestPower: 2.2 },
  attacks: [atk('Tusk Sweep', 30, 3.8, 1.5, { knockback: 4 }), atk('Ground Stomp', 42, 4.6, 3.4, { aoe: true, knockback: 5 })],
  call: { pitch: 72, pattern: [1.0, 0.55], wave: 'sawtooth', vol: 0.85, range: 130, sweep: 0.16, fall: 0.74, filter: 560, growl: true },
  breed: { mode: 'live', gestation: 120, incubate: 0, tempMin: -25, tempMax: 20, mature: 380 }, group: herd(2, 3), spawnWeight: 2, rarity: 'rare',
});
// 16. Allosaurus
add({
  id: 'allosaurus', name: 'Allosaurus', epithet: 'Allosaurus apex', bodyType: 'theropod', size: 1.8, colors: { primary: '#7a7a58', secondary: '#4b4c39', belly: '#cfc99c', accent: '#c85a3c', glow: '#ffcf5a' },
  features: ['crest_pair', 'spines'], desc: 'A ridge-backed pack hunter built for bringing down big game. Its jaws leave deep, bleeding wounds.',
  stats: { hp: 440, stamina: 230, melee: 130, speed: 5.5, sprint: 7.8, torpor: 380, weight: 280, xp: 82 },
  levelRange: [1, 32], habitat: ['redwood', 'highlands', 'badlands'], activity: 'crepuscular', diet: 'carnivore', temperament: 'aggressive',
  tame: { method: 'knockout', favorite: 'prime_meat', foods: { prime_meat: 32, raw_meat: 20, cooked_meat: 14, cooked_prime_meat: 26 } },
  ride: { saddle: 'land_large', speed: 1.3, harvest: 'none', harvestPower: 0 },
  attacks: [atk('Rending Bite', 28, 3.0, 1.15, { bleed: true }), atk('Savage Maul', 38, 3.4, 2.6, { bleed: true, knockback: 2 })],
  call: { pitch: 135, pattern: [0.42, 0.2, 0.55], wave: 'sawtooth', vol: 0.72, range: 110, sweep: 0.2, fall: 0.74, filter: 900, growl: true },
  breed: { mode: 'egg', gestation: 95, incubate: 160, tempMin: 14, tempMax: 32, mature: 340 }, group: pack(2, 3), spawnWeight: 3, rarity: 'rare',
});
// 17. Spinosaurus
add({
  id: 'spinosaurus', name: 'Spinosaurus', epithet: 'Spinosaurus fluvius', bodyType: 'theropod', size: 2.0, colors: { primary: '#6f7f6d', secondary: '#3f4c48', belly: '#d2c7a0', accent: '#c85b3c', glow: '#ffd257' },
  features: ['sail', 'long_snout', 'claws'], desc: 'Lord of the rivers. Its towering sail and crocodile jaws are equally at home on land or in water.',
  stats: { hp: 620, stamina: 280, melee: 135, speed: 4.8, sprint: 7.2, torpor: 520, weight: 520, xp: 125 },
  levelRange: [1, 36], habitat: ['swamp', 'mangrove', 'jungle'], activity: 'diurnal', diet: 'piscivore', temperament: 'aggressive',
  tame: { method: 'knockout', favorite: 'prime_meat', foods: { prime_meat: 30, raw_fish: 24, cooked_fish: 30, raw_meat: 16 } },
  ride: { saddle: 'land_giant', speed: 1.15, harvest: 'fish', harvestPower: 2.0, swims: true },
  attacks: [atk('Claw Rake', 30, 3.6, 1.2, { bleed: true }), atk('River Jaw', 44, 4.2, 2.4, { knockback: 3, effect: 'bleed' })],
  call: { pitch: 100, pattern: [0.65, 0.3, 0.7], wave: 'sawtooth', vol: 0.8, range: 120, sweep: 0.14, fall: 0.72, filter: 720, growl: true },
  breed: { mode: 'egg', gestation: 105, incubate: 170, tempMin: 18, tempMax: 35, mature: 360 }, group: solo(), spawnWeight: 2, rarity: 'epic',
});
// 18. Tyrannosaurus
add({
  id: 'tyrannosaurus', name: 'Tyrannosaurus', epithet: 'Tyrannosaurus rex', bodyType: 'theropod', size: 2.35, colors: { primary: '#75614d', secondary: '#44392f', belly: '#c8b794', accent: '#b64f36', glow: '#ffd257' },
  features: ['tiny_arms', 'brow_horns', 'scars'], desc: 'The tyrant king of the island. Its roar freezes prey in place and its bite can crush bone and stone alike.',
  stats: { hp: 820, stamina: 280, melee: 155, speed: 5.0, sprint: 7.6, torpor: 780, weight: 700, xp: 180 },
  levelRange: [1, 40], habitat: ['redwood', 'highlands', 'badlands'], activity: 'crepuscular', diet: 'carnivore', temperament: 'aggressive',
  tame: { method: 'knockout', favorite: 'prime_meat', foods: { prime_meat: 30, cooked_prime_meat: 26, raw_meat: 16, cooked_meat: 10 } },
  ride: { saddle: 'land_giant', speed: 1.18, harvest: 'meat', harvestPower: 2.5 },
  attacks: [atk('Crushing Bite', 46, 4.4, 1.5, { knockback: 4, effect: 'bleed' }), atk('Tyrant Roar', 12, 12, 6.0, { aoe: true, effect: 'fear', torpor: 10 })],
  call: { pitch: 78, pattern: [0.9, 0.45, 1.1], wave: 'sawtooth', vol: 0.95, range: 160, sweep: 0.2, fall: 0.66, filter: 620, growl: true },
  breed: { mode: 'egg', gestation: 130, incubate: 210, tempMin: 16, tempMax: 34, mature: 420, eggItem: 'rex_egg' }, group: solo(), spawnWeight: 1.6, rarity: 'epic',
});
// 19. Brontosaurus
add({
  id: 'brontosaurus', name: 'Brontosaurus', epithet: 'Brontosaurus colossus', bodyType: 'sauropod', size: 1.9, colors: { primary: '#73856f', secondary: '#4d5c4c', belly: '#c9c29c', accent: '#d6a24c', glow: '#1c1a15' },
  features: ['long_neck', 'whip_tail'], desc: 'A peaceful colossus whose footsteps shake the ground. Slow to anger, slower to stop.',
  stats: { hp: 980, stamina: 340, melee: 125, speed: 3.5, sprint: 5.2, torpor: 820, weight: 1100, xp: 150 },
  levelRange: [1, 38], habitat: ['plains', 'redwood', 'bamboo'], activity: 'diurnal', diet: 'herbivore', temperament: 'passive',
  tame: { method: 'knockout', favorite: 'berry_jam', foods: { berry_jam: 28, azureberry: 18, sunberry: 10, rare_mushroom: 26 } },
  ride: { saddle: 'land_giant', speed: 1.02, harvest: 'berry', harvestPower: 3.0 },
  attacks: [atk('Stomp', 34, 4.6, 1.7, { aoe: true, knockback: 4 }), atk('Tail Sweep', 42, 6.5, 3.0, { aoe: true, knockback: 6 })],
  call: { pitch: 58, pattern: [1.3, 0.8], wave: 'triangle', vol: 0.85, range: 150, sweep: 0.12, fall: 0.7, filter: 480, growl: true },
  breed: { mode: 'egg', gestation: 140, incubate: 230, tempMin: 15, tempMax: 33, mature: 460 }, group: herd(1, 3), spawnWeight: 2.4, rarity: 'rare',
});
// 20. Pteranodon
add({
  id: 'pteranodon', name: 'Pteranodon', epithet: 'Pteranodon pelagicus', bodyType: 'flyer', size: 0.95, colors: { primary: '#b18a62', secondary: '#7a5c42', belly: '#e3d0ac', accent: '#d15d3d', glow: '#ffd257' },
  features: ['long_crest', 'beak'], desc: 'A coastal soaring reptile with a long crest. Skittish on the ground, graceful and fast in the air.',
  stats: { hp: 170, stamina: 230, melee: 90, speed: 8.6, sprint: 12.0, torpor: 150, weight: 90, xp: 40 },
  levelRange: [1, 26], habitat: ['beach', 'highlands', 'plains', 'volcano'], activity: 'diurnal', diet: 'piscivore', temperament: 'skittish',
  tame: { method: 'knockout', favorite: 'raw_fish', foods: { raw_fish: 30, cooked_fish: 36, prime_meat: 24, raw_meat: 14 } },
  ride: { saddle: 'air', speed: 1.25, harvest: 'fish', harvestPower: 1.5, flies: true },
  attacks: [atk('Beak Jab', 14, 2.6, 1.0), atk('Diving Strike', 24, 4.0, 2.6, { charge: true })],
  call: { pitch: 420, pattern: [0.18, 0.1, 0.22], wave: 'sawtooth', vol: 0.55, range: 90, sweep: 0.35, fall: 0.8, filter: 1900 },
  breed: { mode: 'egg', gestation: 65, incubate: 120, tempMin: 18, tempMax: 36, mature: 230, eggItem: 'ptera_egg' }, group: herd(2, 4), spawnWeight: 4, rarity: 'uncommon',
});
// 21. Quetzalcoatlus
add({
  id: 'quetzalcoatlus', name: 'Quetzalcoatlus', epithet: 'Quetzalcoatlus borealis', bodyType: 'flyer', size: 1.45, colors: { primary: '#b9a37e', secondary: '#7c6a55', belly: '#e8dcc0', accent: '#8f6fc4', glow: '#ffd257' },
  features: ['tall_crest', 'long_neck', 'huge_wings'], desc: 'A towering azhdarchid that can cross the entire island between updrafts. Its wings blot out the sun.',
  stats: { hp: 310, stamina: 300, melee: 105, speed: 9.5, sprint: 13.6, torpor: 420, weight: 220, xp: 82 },
  levelRange: [1, 32], habitat: ['highlands', 'badlands', 'volcano'], activity: 'diurnal', diet: 'carnivore', temperament: 'defensive',
  tame: { method: 'knockout', favorite: 'prime_meat', foods: { prime_meat: 30, raw_meat: 18, cooked_meat: 12 } },
  ride: { saddle: 'air', speed: 1.3, harvest: 'meat', harvestPower: 1.5, flies: true },
  attacks: [atk('Spear Beak', 24, 3.6, 1.2), atk('Wing Gust', 26, 6.0, 2.8, { aoe: true, knockback: 5 })],
  call: { pitch: 250, pattern: [0.35, 0.15, 0.45], wave: 'sawtooth', vol: 0.65, range: 120, sweep: 0.3, fall: 0.76, filter: 1400 },
  breed: { mode: 'egg', gestation: 90, incubate: 150, tempMin: 12, tempMax: 34, mature: 300 }, group: solo(), spawnWeight: 2, rarity: 'rare',
});
// 22. Dimorphodon
add({
  id: 'dimorphodon', name: 'Dimorphodon', epithet: 'Dimorphodon macronyx', bodyType: 'flyer', size: 0.65, colors: { primary: '#9a6a5a', secondary: '#5c4338', belly: '#e0c9a0', accent: '#e8b34a', glow: '#ffd257' },
  features: ['beak', 'tail_vanes'], desc: 'A small, nippy flyer that hunts in flocks. Excellent early practice for aerial taming.',
  stats: { hp: 95, stamina: 150, melee: 80, speed: 8.0, sprint: 11.0, torpor: 85, weight: 45, xp: 22 },
  levelRange: [1, 20], habitat: ['beach', 'mangrove', 'jungle'], activity: 'diurnal', diet: 'carnivore', temperament: 'skittish',
  tame: { method: 'knockout', favorite: 'raw_fish', foods: { raw_fish: 32, raw_meat: 26, cooked_fish: 36 } },
  ride: { saddle: 'air', speed: 1.22, harvest: 'fish', harvestPower: 1.2, flies: true },
  attacks: [atk('Needle Beak', 8, 2.0, 0.9), atk('Flurry', 12, 2.6, 2.0)],
  call: { pitch: 720, pattern: [0.08, 0.06, 0.1, 0.07], wave: 'sawtooth', vol: 0.45, range: 70, sweep: 0.25, fall: 0.9, filter: 2400 },
  breed: { mode: 'egg', gestation: 45, incubate: 80, tempMin: 18, tempMax: 34, mature: 180 }, group: pack(3, 5), spawnWeight: 4, rarity: 'common',
});
// 23. Skydrake
add({
  id: 'skydrake', name: 'Skydrake', epithet: 'Draco cinerius', bodyType: 'flyer', size: 1.55, colors: { primary: '#5b5663', secondary: '#36323d', belly: '#b9a88e', accent: '#ff8a3d', glow: '#ffb347' },
  features: ['bat_wings', 'horns', 'fire_breath', 'long_tail'], desc: 'A rare volcanic drake that breathes fire. Taming one is a badge of honour; riding one is a weapon of war.',
  stats: { hp: 460, stamina: 280, melee: 130, speed: 9.0, sprint: 13.2, torpor: 620, weight: 320, xp: 150 },
  levelRange: [1, 38], habitat: ['volcano', 'highlands'], activity: 'crepuscular', diet: 'carnivore', temperament: 'aggressive',
  tame: { method: 'knockout', favorite: 'prime_meat', foods: { prime_meat: 28, cooked_prime_meat: 26, raw_meat: 14 } },
  ride: { saddle: 'air', speed: 1.35, harvest: 'meat', harvestPower: 1.8, flies: true },
  attacks: [atk('Raking Claw', 26, 3.4, 1.2, { bleed: true }), atk('Fire Breath', 34, 16, 4.2, { ranged: true, fire: true, projectile: 'fire', aoe: true })],
  call: { pitch: 180, pattern: [0.45, 0.18, 0.65], wave: 'sawtooth', vol: 0.85, range: 130, sweep: 0.25, fall: 0.7, filter: 1300, growl: true },
  breed: { mode: 'egg', gestation: 110, incubate: 180, tempMin: 28, tempMax: 52, mature: 360 }, group: solo(), spawnWeight: 1.6, rarity: 'epic',
});
// 24. Mosasaurus
add({
  id: 'mosasaurus', name: 'Mosasaurus', epithet: 'Mosasaurus abyssi', bodyType: 'aquatic', size: 1.55, colors: { primary: '#4e6e83', secondary: '#2f4557', belly: '#c3d2cf', accent: '#6fd0d8', glow: '#9ff0ff' },
  features: ['long_body', 'flippers', 'tail_fin', 'big_jaws'], desc: 'The apex terror of the open sea. Its crushing jaws can crack a raft — or a Megalodon.',
  stats: { hp: 760, stamina: 300, melee: 150, speed: 5.8, sprint: 8.4, torpor: 720, weight: 800, xp: 170 },
  levelRange: [1, 38], habitat: ['ocean'], activity: 'diurnal', diet: 'carnivore', temperament: 'aggressive',
  tame: { method: 'knockout', favorite: 'prime_meat', foods: { prime_meat: 28, raw_meat: 16, cooked_prime_meat: 24 } },
  ride: { saddle: 'water', speed: 1.3, harvest: 'meat', harvestPower: 2.2, swims: true, dives: true },
  attacks: [atk('Crushing Jaws', 40, 4.8, 1.5, { bleed: true }), atk('Death Roll', 54, 5.2, 3.2, { aoe: true, bleed: true })],
  call: { pitch: 85, pattern: [0.5, 0.25, 0.6], wave: 'sawtooth', vol: 0.8, range: 140, sweep: 0.2, fall: 0.68, filter: 620, growl: true },
  breed: { mode: 'live', gestation: 120, incubate: 0, tempMin: 0, tempMax: 40, mature: 380 }, group: solo(), spawnWeight: 1.8, rarity: 'epic',
});
// 25. Ichthyosaurus
add({
  id: 'ichthyosaurus', name: 'Ichthyosaurus', epithet: 'Ichthyosaurus velox', bodyType: 'aquatic', size: 0.95, colors: { primary: '#4e8aa0', secondary: '#356176', belly: '#d4e3dc', accent: '#8fbfe0', glow: '#c8f3ff' },
  features: ['dolphin', 'big_eyes', 'dorsal_fin'], desc: 'A dolphin-like swimmer with enormous eyes. Playful, quick, and the perfect first ocean mount.',
  stats: { hp: 200, stamina: 260, melee: 85, speed: 7.2, sprint: 10.4, torpor: 170, weight: 120, xp: 40 },
  levelRange: [1, 26], habitat: ['ocean', 'mangrove'], activity: 'diurnal', diet: 'piscivore', temperament: 'skittish',
  tame: { method: 'knockout', favorite: 'raw_fish', foods: { raw_fish: 32, cooked_fish: 38, prime_meat: 20 } },
  ride: { saddle: 'water', speed: 1.38, harvest: 'fish', harvestPower: 1.8, swims: true, dives: true },
  attacks: [atk('Beak Snap', 12, 2.4, 0.9), atk('Aqua Dash', 20, 3.8, 2.4, { charge: true })],
  call: { pitch: 560, pattern: [0.1, 0.07, 0.13, 0.09], wave: 'sine', vol: 0.55, range: 80, sweep: 0.5, fall: 0.9, filter: 3000 },
  breed: { mode: 'live', gestation: 65, incubate: 0, tempMin: 0, tempMax: 40, mature: 220 }, group: herd(2, 4), spawnWeight: 4, rarity: 'uncommon',
});
// 26. Plesiosaurus
add({
  id: 'plesiosaurus', name: 'Plesiosaurus', epithet: 'Plesiosaurus longicollis', bodyType: 'aquatic', size: 1.3, colors: { primary: '#5e8579', secondary: '#3c5953', belly: '#d2dccf', accent: '#d9a05a', glow: '#ffe08a' },
  features: ['long_neck', 'flippers', 'short_tail'], desc: 'A serene long-necked swimmer that glides through shallow seas and rivers with gentle grace.',
  stats: { hp: 330, stamina: 260, melee: 95, speed: 5.4, sprint: 7.8, torpor: 280, weight: 200, xp: 58 },
  levelRange: [1, 30], habitat: ['ocean', 'mangrove'], activity: 'diurnal', diet: 'piscivore', temperament: 'passive',
  tame: { method: 'knockout', favorite: 'raw_fish', foods: { raw_fish: 30, cooked_fish: 36, prime_meat: 20 } },
  ride: { saddle: 'water', speed: 1.28, harvest: 'fish', harvestPower: 2.0, swims: true, dives: true },
  attacks: [atk('Neck Whip', 18, 3.4, 1.2), atk('Flipper Slam', 24, 3.6, 2.6, { aoe: true, knockback: 3 })],
  call: { pitch: 220, pattern: [0.32, 0.2, 0.36], wave: 'sine', vol: 0.55, range: 90, sweep: 0.3, fall: 0.82, filter: 1400 },
  breed: { mode: 'egg', gestation: 90, incubate: 150, tempMin: 8, tempMax: 38, mature: 300 }, group: solo(), spawnWeight: 3, rarity: 'uncommon',
});
// 27. Dunkleosteus
add({
  id: 'dunkleosteus', name: 'Dunkleosteus', epithet: 'Dunkleosteus ferreus', bodyType: 'aquatic', size: 1.15, colors: { primary: '#6e6a62', secondary: '#45423d', belly: '#b9b5a6', accent: '#c98a4e', glow: '#ffd257' },
  features: ['armor_head', 'bone_jaws', 'armor'], desc: 'An armoured fish with self-sharpening bone plates for jaws. Its bite punches through shell and saddle alike.',
  stats: { hp: 420, stamina: 220, melee: 130, speed: 4.8, sprint: 6.8, torpor: 360, weight: 240, xp: 74 },
  levelRange: [1, 30], habitat: ['ocean'], activity: 'crepuscular', diet: 'carnivore', temperament: 'territorial',
  tame: { method: 'knockout', favorite: 'prime_meat', foods: { prime_meat: 30, raw_fish: 24, cooked_fish: 30, raw_meat: 14 } },
  ride: { saddle: 'water', speed: 1.15, harvest: 'rock', harvestPower: 1.8, swims: true, dives: true },
  attacks: [atk('Shearing Jaws', 28, 3.2, 1.3, { armorPierce: true, bleed: true }), atk('Armor Crunch', 38, 3.6, 2.8, { armorPierce: true, aoe: true })],
  call: { pitch: 110, pattern: [0.28, 0.15, 0.3], wave: 'sawtooth', vol: 0.6, range: 90, sweep: 0.1, fall: 0.76, filter: 700, growl: true },
  breed: { mode: 'egg', gestation: 85, incubate: 140, tempMin: 4, tempMax: 36, mature: 300 }, group: solo(), spawnWeight: 2.4, rarity: 'rare',
});
// 28. Megalodon
add({
  id: 'megalodon', name: 'Megalodon', epithet: 'Otodus megalodon', bodyType: 'aquatic', size: 1.5, colors: { primary: '#62707b', secondary: '#3b464f', belly: '#d9dedb', accent: '#b64f3d', glow: '#ffd257' },
  features: ['shark', 'dorsal_fin', 'big_jaws', 'long_body'], desc: 'A mountain of muscle and rows of serrated teeth. The ocean belongs to it — unless you tame it first.',
  stats: { hp: 640, stamina: 280, melee: 145, speed: 6.2, sprint: 9.2, torpor: 640, weight: 600, xp: 145 },
  levelRange: [1, 36], habitat: ['ocean'], activity: 'crepuscular', diet: 'carnivore', temperament: 'aggressive',
  tame: { method: 'knockout', favorite: 'prime_meat', foods: { prime_meat: 28, raw_meat: 16, cooked_prime_meat: 24 } },
  ride: { saddle: 'water', speed: 1.36, harvest: 'meat', harvestPower: 2.0, swims: true, dives: true },
  attacks: [atk('Serrated Bite', 36, 4.0, 1.3, { bleed: true }), atk('Feeding Frenzy', 48, 4.8, 3.0, { bleed: true, aoe: true })],
  call: { pitch: 68, pattern: [0.3, 0.12, 0.4], wave: 'sawtooth', vol: 0.7, range: 120, sweep: 0.1, fall: 0.7, filter: 520, growl: true },
  breed: { mode: 'live', gestation: 130, incubate: 0, tempMin: 0, tempMax: 40, mature: 400 }, group: solo(), spawnWeight: 2, rarity: 'rare',
});
// 29. Carbonemys
add({
  id: 'carbonemys', name: 'Carbonemys', epithet: 'Carbonemys testudo', bodyType: 'tortoise', size: 1.05, colors: { primary: '#6f7b5a', secondary: '#4a533d', belly: '#c2b88e', accent: '#d6a14a', glow: '#1c1a15' },
  features: ['shell', 'beak'], desc: 'A giant marsh tortoise with a shell like a boulder. Slow, steady, and surprisingly fond of berries.',
  stats: { hp: 460, stamina: 140, melee: 85, speed: 2.2, sprint: 3.4, torpor: 300, weight: 320, xp: 38 },
  levelRange: [1, 26], habitat: ['swamp', 'mangrove', 'beach'], activity: 'diurnal', diet: 'herbivore', temperament: 'passive',
  tame: { method: 'knockout', favorite: 'sunberry', foods: { sunberry: 26, azureberry: 21, rare_mushroom: 30, berry_jam: 30 } },
  ride: { saddle: 'land', speed: 1.0, harvest: 'berry', harvestPower: 1.6, swims: true },
  attacks: [atk('Shell Bash', 16, 2.6, 1.5, { knockback: 2 }), atk('Shell Guard', 20, 2.8, 2.8, { aoe: true, torpor: 10 })],
  call: { pitch: 120, pattern: [0.45, 0.3], wave: 'triangle', vol: 0.42, range: 60, sweep: 0.05, fall: 0.9, filter: 800 },
  breed: { mode: 'egg', gestation: 70, incubate: 120, tempMin: 18, tempMax: 36, mature: 280 }, group: solo(), spawnWeight: 3.5, rarity: 'common',
});
// 30. Ashcrown (End boss)
add({
  id: 'ashcrown', name: 'Ashcrown', epithet: 'Tyrannus cinerum', bodyType: 'boss', size: 2.75, colors: { primary: '#463c3c', secondary: '#272226', belly: '#8a6a58', accent: '#ff8438', glow: '#ffb347' },
  features: ['magma_crown', 'magma_cracks', 'tiny_arms', 'horns', 'boss'], desc: 'The ancient tyrant of the caldera, crowned in living magma. Only one who carries all five relics may wake it — and end its reign.',
  stats: { hp: 4200, stamina: 999, melee: 180, speed: 4.8, sprint: 6.6, torpor: 9999, weight: 9999, xp: 2500 },
  levelRange: [60, 60], habitat: ['volcano'], activity: 'diurnal', diet: 'carnivore', temperament: 'aggressive',
  tame: { method: 'none', favorite: null, foods: {} },
  ride: null,
  attacks: [atk('Magma Bite', 55, 5.4, 1.6, { fire: true, knockback: 5, bleed: true }), atk('Cinder Breath', 42, 22, 5.0, { ranged: true, fire: true, projectile: 'fire', aoe: true }), atk('Caldera Stomp', 60, 7.5, 4.5, { aoe: true, fire: true, knockback: 8 }), atk('Crown Roar', 22, 18, 9.0, { aoe: true, effect: 'fear', torpor: 12 })],
  call: { pitch: 62, pattern: [1.1, 0.5, 1.3], wave: 'sawtooth', vol: 1.0, range: 240, sweep: 0.25, fall: 0.62, filter: 580, growl: true },
  breed: { mode: null, gestation: 0, incubate: 0, tempMin: 0, tempMax: 0, mature: 0 }, group: solo(), spawnWeight: 0, rarity: 'legendary',
});

export const SPECIES = S;
export const SPECIES_LIST = Object.values(S);
export const SPECIES_BY_ID = S;
export const SPECIES_COUNT = SPECIES_LIST.length;
export function getSpecies(id) { return S[id] || null; }

// Food items used for taming display/sorting.
export const FOOD_LABELS = { sunberry: 'Sunberry', azureberry: 'Azureberry', rare_mushroom: 'Glowcap Mushroom', berry_jam: 'Berry Jam', raw_meat: 'Raw Meat', cooked_meat: 'Cooked Meat', prime_meat: 'Prime Meat', cooked_prime_meat: 'Cooked Prime Meat', raw_fish: 'Raw Fish', cooked_fish: 'Cooked Fish' };
if (SPECIES_COUNT !== 30) console.warn(`[SpeciesDatabase] expected 30 species, found ${SPECIES_COUNT}`);
