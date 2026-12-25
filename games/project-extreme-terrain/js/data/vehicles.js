// Vehicle catalogue, tyre compounds, exterior parts and performance upgrades.

/* ------------------------------------------------------------------ */
/* Tyres                                                              */
/* ------------------------------------------------------------------ */
// grip: multipliers applied on top of terrain base grip per surface family.
export const TIRE_COMPOUNDS = {
  highway: {
    id: 'highway', name: 'Highway', price: 600, tag: 'Quiet & efficient on tarmac',
    radiusScale: 0.97, widthScale: 0.95, tread: 'rib',
    grip: { asphalt: 1.08, road: 1.02, gravel: 0.9, dirt: 0.8, grass: 0.72, forest: 0.66, mud: 0.5, sand: 0.66, rock: 0.84, snow: 0.6, waterbed: 0.7, swamp: 0.42 },
    rolling: { asphalt: 0.8, road: 0.82, gravel: 0.92, dirt: 1.0, mud: 1.22, sand: 1.18, snow: 0.96, rock: 0.95, swamp: 1.25 },
  },
  allterrain: {
    id: 'allterrain', name: 'All-Terrain', price: 900, tag: 'Balanced all-rounder',
    radiusScale: 1.0, widthScale: 1.04, tread: 'at',
    grip: { asphalt: 1.0, road: 0.98, gravel: 1.0, dirt: 0.98, grass: 0.94, forest: 0.92, mud: 0.86, sand: 0.92, rock: 0.96, snow: 0.9, waterbed: 0.9, swamp: 0.82 },
    rolling: { asphalt: 1.0, road: 1.0, gravel: 1.0, dirt: 1.0, mud: 1.02, sand: 1.03, snow: 1.0, rock: 1.0, swamp: 1.04 },
  },
  mud: {
    id: 'mud', name: 'Mud-Terrain', price: 1600, tag: 'Digs through bog and clay',
    radiusScale: 1.04, widthScale: 1.12, tread: 'mt',
    grip: { asphalt: 0.82, road: 0.82, gravel: 0.92, dirt: 0.98, grass: 0.96, forest: 1.0, mud: 1.44, sand: 1.0, rock: 0.88, snow: 0.88, waterbed: 1.06, swamp: 1.38 },
    rolling: { asphalt: 1.08, road: 1.05, gravel: 1.02, dirt: 1.0, mud: 0.8, sand: 0.97, snow: 0.98, rock: 1.05, swamp: 0.78 },
  },
  rock: {
    id: 'rock', name: 'Rock-Crawling', price: 1700, tag: 'Sticky compound, reinforced sidewalls',
    radiusScale: 1.06, widthScale: 1.08, tread: 'rock',
    grip: { asphalt: 0.86, road: 0.85, gravel: 0.96, dirt: 0.98, grass: 0.93, forest: 0.91, mud: 0.82, sand: 0.86, rock: 1.32, snow: 0.82, waterbed: 0.9, swamp: 0.78 },
    rolling: { asphalt: 1.05, road: 1.05, gravel: 1.0, dirt: 1.0, mud: 1.08, sand: 1.08, snow: 1.0, rock: 0.9, swamp: 1.08 },
  },
  snow: {
    id: 'snow', name: 'Snow & Ice', price: 1400, tag: 'Soft studs, sipes for winter grip',
    radiusScale: 1.0, widthScale: 0.97, tread: 'snow',
    grip: { asphalt: 0.8, road: 0.8, gravel: 0.88, dirt: 0.9, grass: 0.86, forest: 0.86, mud: 0.64, sand: 0.72, rock: 0.86, snow: 1.52, waterbed: 0.8, swamp: 0.62 },
    rolling: { asphalt: 1.0, road: 1.0, gravel: 1.0, dirt: 1.0, mud: 1.1, sand: 1.1, snow: 0.8, rock: 1.0, swamp: 1.1 },
  },
};
export const TIRE_ORDER = ['highway', 'allterrain', 'mud', 'rock', 'snow'];

/* ------------------------------------------------------------------ */
/* Performance upgrades                                               */
/* ------------------------------------------------------------------ */
export const PERFORMANCE_UPGRADES = {
  engine: {
    name: 'Engine', icon: 'âš™', desc: 'More torque across the rev range.',
    options: [
      { tier: 0, name: 'Factory Engine', price: 0, desc: 'Stock internals and ECU.', torqueMult: 1.0, powerMult: 1.0, note: 'Baseline output' },
      { tier: 1, name: 'Stage 1 Tune', price: 1400, desc: 'Intake, exhaust and ECU remap.', torqueMult: 1.09, powerMult: 1.07, note: '+9% torque / +7% power' },
      { tier: 2, name: 'Stage 2 Competition', price: 3100, desc: 'Forged internals, larger turbo and intercooler.', torqueMult: 1.19, powerMult: 1.17, note: '+19% torque / +17% power' },
      { tier: 3, name: 'Stage 3 Expedition', price: 5400, desc: 'Full race-spec build with reinforced cooling.', torqueMult: 1.32, powerMult: 1.29, note: '+32% torque / +29% power' },
    ],
  },
  trans: {
    name: 'Transmission', icon: 'â›“', desc: 'Faster shifts, stronger low range and less driveline loss.',
    options: [
      { tier: 0, name: 'Factory Gearbox', price: 0, desc: 'Standard ratios and torque converter.', shiftTime: 0.38, efficiency: 0.9, lowBonus: 0.0, note: 'Baseline' },
      { tier: 1, name: 'Short-Shift Kit', price: 1200, desc: 'Crisper shifts and a lower crawling gear.', shiftTime: 0.28, efficiency: 0.94, lowBonus: 0.08, note: 'Faster shifts, low range +8%' },
      { tier: 2, name: 'Heavy-Duty Gearbox', price: 2600, desc: 'Reinforced gears, deeper transfer case.', shiftTime: 0.21, efficiency: 0.98, lowBonus: 0.18, note: 'Low range +18%, less loss' },
      { tier: 3, name: 'Competition Sequential', price: 4600, desc: 'Close-ratio dog box with 3.4:1 transfer case.', shiftTime: 0.13, efficiency: 1.02, lowBonus: 0.32, note: 'Lightning shifts, low range +32%' },
    ],
  },
  susp: {
    name: 'Suspension', icon: 'âŒ', desc: 'Longer travel, firmer damping and extra ground clearance.',
    options: [
      { tier: 0, name: 'Factory Suspension', price: 0, desc: 'Comfort-biased springs and dampers.', travelMult: 1.0, springMult: 1.0, damperMult: 1.0, lift: 0.0, note: 'Baseline' },
      { tier: 1, name: 'Trail Kit', price: 1300, desc: '+15% travel, gas-charged dampers, 3 cm lift.', travelMult: 1.15, springMult: 1.08, damperMult: 1.18, lift: 0.03, note: '+15% travel, +3 cm clearance' },
      { tier: 2, name: 'Long-Travel Kit', price: 2900, desc: '+32% travel, remote-reservoir shocks, 6 cm lift.', travelMult: 1.32, springMult: 1.16, damperMult: 1.38, lift: 0.06, note: '+32% travel, +6 cm clearance' },
      { tier: 3, name: 'Competition Coilovers', price: 5000, desc: '+50% travel, bypass dampers, 10 cm lift.', travelMult: 1.5, springMult: 1.24, damperMult: 1.6, lift: 0.1, note: '+50% travel, +10 cm clearance' },
    ],
  },
  diff: {
    name: 'Differentials', icon: 'â¨¯', desc: 'Lockers and limited-slips send torque to the wheel with grip.',
    options: [
      { tier: 0, name: 'Open Differentials', price: 0, desc: 'Transfer-case lock only. Axles are open.', lock: 0.0, label: 'OPEN', note: 'No axle lockers' },
      { tier: 1, name: 'Limited-Slip Rear', price: 1100, desc: 'Clutch-type LSD in the rear axle.', lock: 0.6, label: 'LSD', note: 'Rear limited-slip' },
      { tier: 2, name: 'Selectable Rear Locker', price: 2400, desc: 'Air-actuated full rear locker.', lock: 1.35, label: 'LOCKED', note: 'Rear differential locks' },
      { tier: 3, name: 'Front + Rear Air Lockers', price: 4200, desc: 'Full lockers on every axle.', lock: 2.2, label: 'LOCKED', note: 'Front + rear + centre lock' },
    ],
  },
  tank: {
    name: 'Fuel Tank', icon: 'â›½', desc: 'Long-range tanks for deep expeditions.',
    options: [
      { tier: 0, name: 'Factory Tank', price: 0, capacityMult: 1.0, note: 'Baseline range' },
      { tier: 1, name: 'Long-Range Tank', price: 800, capacityMult: 1.18, note: '+18% fuel capacity' },
      { tier: 2, name: 'Expedition Tank', price: 1500, capacityMult: 1.38, note: '+38% fuel capacity' },
      { tier: 3, name: 'Overland Reserve', price: 2300, capacityMult: 1.6, note: '+60% fuel capacity' },
    ],
  },
};
export const PERF_ORDER = ['engine', 'trans', 'susp', 'diff', 'tank'];

/* ------------------------------------------------------------------ */
/* Exterior customisation                                             */
/* ------------------------------------------------------------------ */
export const PAINT_COLORS = [
  { id: 'factory', name: 'Factory Paint', color: null, price: 0 },
  { id: 'alpine', name: 'Alpine White', color: 0xdfe3e2, price: 350 },
  { id: 'basalt', name: 'Basalt Grey', color: 0x4e555b, price: 350 },
  { id: 'crimson', name: 'Crimson Ridge', color: 0x8f2f28, price: 350 },
  { id: 'cobalt', name: 'Cobalt Blue', color: 0x2f5687, price: 350 },
  { id: 'sand', name: 'Desert Sand', color: 0xb99a68, price: 350 },
  { id: 'sunburst', name: 'Sunburst Orange', color: 0xc76a25, price: 350 },
  { id: 'rescue', name: 'Rescue Yellow', color: 0xd8b43a, price: 350 },
  { id: 'midnight', name: 'Midnight Black', color: 0x1b1e21, price: 350 },
];

export const EXTERIOR_CATEGORIES = [
  {
    key: 'bumper', name: 'Bumpers', icon: 'ğŸ›¡',
    options: [
      { id: 'stock', name: 'Factory Bumper', price: 0, desc: 'Standard impact plastic.', effects: {}, note: 'Baseline' },
      { id: 'heavy', name: 'Heavy Steel Bumper', price: 1500, desc: 'Thick plate steel with recovery points and skid plate.', effects: { mass: 70, frontProtect: 0.28, bodyProtect: 0.12 }, note: '-28% front impact damage' },
      { id: 'prerunner', name: 'Prerunner Bumper', price: 1900, desc: 'Tubular high-approach bumper with integrated skid.', effects: { mass: 45, frontProtect: 0.2, bodyProtect: 0.06 }, note: '-20% front damage, lighter' },
    ],
  },
  {
    key: 'roofRack', name: 'Roof Rack', icon: 'ğŸ§³',
    options: [
      { id: 'none', name: 'No Roof Rack', price: 0, desc: 'Clean roof line.', effects: {}, note: 'Baseline' },
      { id: 'touring', name: 'Touring Rack', price: 800, desc: 'Low-profile steel rack with tie-down rails.', effects: { mass: 30, cargoFactor: 0.78, bodyProtect: 0.04 }, note: 'Cargo weight -22%' },
      { id: 'expedition', name: 'Expedition Basket', price: 1500, desc: 'Full-length basket with jerry-can mounts and light tabs.', effects: { mass: 55, cargoFactor: 0.58, bodyProtect: 0.07 }, note: 'Cargo weight -42%' },
    ],
  },
  {
    key: 'snorkel', name: 'Snorkel', icon: 'ğŸŒŠ',
    options: [
      { id: 'none', name: 'Factory Intake', price: 0, desc: 'Under-bonnet air intake.', effects: { wading: 0.0 }, note: 'Baseline wading depth' },
      { id: 'sport', name: 'Raised Air Intake', price: 700, desc: 'A-pillar snorkel with ram head.', effects: { wading: 0.35, mass: 6 }, note: '+35 cm wading depth' },
      { id: 'expedition', name: 'Expedition Snorkel', price: 1400, desc: 'Sealed intake and raised breathers for deep water.', effects: { wading: 0.68, mass: 9 }, note: '+68 cm wading depth' },
    ],
  },
  {
    key: 'lights', name: 'Auxiliary Lights', icon: 'ğŸ’¡',
    options: [
      { id: 'stock', name: 'Factory Headlights', price: 0, desc: 'Halogen headlights.', effects: { lights: 1.0, lightRange: 1.0 }, note: 'Standard night visibility' },
      { id: 'ledPods', name: 'LED Spot Pods', price: 600, desc: 'Four roof-mounted LED spot pods.', effects: { lights: 1.55, lightRange: 1.15, mass: 5 }, note: '+55% night light' },
      { id: 'lightbar', name: 'Roof Light Bar', price: 1250, desc: 'Wide 6-lamp bar plus bumper fog lamps.', effects: { lights: 2.35, lightRange: 1.3, mass: 10 }, note: '+135% night light' },
    ],
  },
  {
    key: 'rollCage', name: 'Roll Cage', icon: 'ğŸ•¸',
    options: [
      { id: 'none', name: 'No External Cage', price: 0, desc: 'Standard body pillars.', effects: {}, note: 'Baseline' },
      { id: 'external', name: 'External Roll Cage', price: 1700, desc: 'Bolt-in tube cage wrapping the cabin.', effects: { mass: 55, rollProtect: 0.28, bodyProtect: 0.1 }, note: '-28% rollover damage' },
      { id: 'expedition', name: 'Expedition Cage', price: 2900, desc: 'Full exo-cage with roof and rear protection.', effects: { mass: 85, rollProtect: 0.45, bodyProtect: 0.16 }, note: '-45% rollover damage' },
    ],
  },
  {
    key: 'sideSteps', name: 'Side Steps', icon: 'ğŸ¦¶',
    options: [
      { id: 'none', name: 'No Side Steps', price: 0, desc: 'Exposed sills.', effects: {}, note: 'Baseline' },
      { id: 'steps', name: 'Aluminium Side Steps', price: 500, desc: 'Wide tread plates for easy entry.', effects: { mass: 18, sideProtect: 0.16 }, note: '-16% side damage' },
      { id: 'sliders', name: 'Rock Sliders', price: 750, desc: 'Heavy tubular sliders that take rock hits.', effects: { mass: 26, sideProtect: 0.36 }, note: '-36% side damage' },
    ],
  },
  {
    key: 'spareTire', name: 'Spare Tyre', icon: 'ğŸ›',
    options: [
      { id: 'none', name: 'No Spare', price: 0, desc: 'Save weight â€” but a puncture means limping home.', effects: { mass: 0 }, note: 'No field tyre change' },
      { id: 'fullSize', name: 'Full-Size Spare', price: 450, desc: 'Mounted spare wheel. Press H once per trip to swap a damaged tyre.', effects: { mass: 32, spare: true }, note: 'One field tyre swap' },
    ],
  },
  {
    key: 'winch', name: 'Winch', icon: 'ğŸª',
    options: [
      { id: 'stock', name: 'Factory Winch', price: 0, desc: '3.4 t electric winch, 26 m synthetic line.', effects: { winchTension: 34000, winchRange: 26, winchSpeed: 1.8, mass: 16 }, note: '34 kN Â· 26 m' },
      { id: 'heavy', name: 'Heavy-Duty Winch', price: 2600, desc: '5.0 t winch with 34 m line and reinforced fairlead.', effects: { winchTension: 50000, winchRange: 34, winchSpeed: 2.2, mass: 22 }, note: '50 kN Â· 34 m' },
      { id: 'competition', name: 'Competition Winch', price: 4800, desc: '7.0 t twin-motor winch, 42 m line, fast spool.', effects: { winchTension: 70000, winchRange: 42, winchSpeed: 2.7, mass: 28 }, note: '70 kN Â· 42 m' },
    ],
  },
  {
    key: 'paint', name: 'Paint', icon: 'ğŸ¨',
    options: PAINT_COLORS.map(p => ({ id: p.id, name: p.name, price: p.price, desc: 'Cosmetic finish.', effects: {}, note: p.color == null ? 'Factory colour' : 'Cosmetic' })),
  },
];

/* ------------------------------------------------------------------ */
/* Vehicles                                                           */
/* ------------------------------------------------------------------ */
export const VEHICLES = [
  {
    id: 'kestrel', name: 'Kestrel 4x4', category: '4x4 SUV', style: 'suv', price: 0,
    desc: 'Balanced expedition SUV. Comfortable on gravel, honest in the mud and easy to place on tight forest trails.',
    color: 0x2f4c3c, upgradeFactor: 1.0, tireDefault: 'allterrain', tirePriceFactor: 1.0,
    mass: 2050, comHeight: 0.72, comFrontBias: 0.04, colliderHalfWidth: 0.92, colliderHalfLength: 2.25, bodyHeight: 1.86,
    engine: { maxTorque: 430, powerHp: 196, idleRpm: 800, peakRpm: 2100, redlineRpm: 4600, launchRpm: 1550, braking: 0.055, consumption: 11.5, idleConsumption: 0.7, tone: 'diesel4', turbo: 0.35, cylinders: 4 },
    drivetrain: { type: 'AWD', frontSplit: 0.4, lowRange: 1.95, specialEngagesFront: false, finalDrive: 4.1, gears: [4.17, 2.34, 1.52, 1.0, 0.78, 0.64], reverse: 3.6, topSpeed: 43, shiftUp: 0.86, shiftDown: 0.44 },
    steering: { maxAngle: 0.58, speed: 2.6, returnSpeed: 3.6 },
    wheels: { radius: 0.435, width: 0.275, track: 1.63, axleZ: [-1.38, 1.38], steerCount: 1 },
    suspension: { rest: 0.52, travel: 0.27, springRate: 48000, damper: 4700, bumpStop: 130000 },
    fuelCapacity: 80, wadingDepth: 0.78, damageResist: 1.0,
    interior: { seatX: 0.39, seatY: 0.9, seatZ: 0.14 },
    model: { length: 4.55, width: 1.92, beltline: 1.08, hoodY: 1.06, roofY: 1.84, hoodZ: 1.05, cabinFrontZ: 0.82, cabinRearZ: -1.48 },
  },
  {
    id: 'mammoth', name: 'Mammoth 1500', category: 'Pickup Truck', style: 'pickup', price: 18500,
    desc: 'Full-size V8 pickup with a long bed. Strong tow rig, stable at speed and surprisingly capable off the tarmac.',
    color: 0x77352b, upgradeFactor: 1.12, tireDefault: 'allterrain', tirePriceFactor: 1.12,
    mass: 2560, comHeight: 0.76, comFrontBias: 0.05, colliderHalfWidth: 1.02, colliderHalfLength: 2.75, bodyHeight: 1.95,
    engine: { maxTorque: 570, powerHp: 365, idleRpm: 650, peakRpm: 4100, redlineRpm: 5800, launchRpm: 1950, braking: 0.06, consumption: 16.2, idleConsumption: 1.0, tone: 'petrolV8', turbo: 0.0, cylinders: 8 },
    drivetrain: { type: '4WD', frontSplit: 0.42, lowRange: 2.0, specialEngagesFront: false, finalDrive: 3.73, gears: [3.8, 2.3, 1.55, 1.18, 0.9, 0.72], reverse: 3.4, topSpeed: 47, shiftUp: 0.88, shiftDown: 0.42 },
    steering: { maxAngle: 0.56, speed: 2.5, returnSpeed: 3.5 },
    wheels: { radius: 0.46, width: 0.29, track: 1.74, axleZ: [-1.78, 1.68], steerCount: 1 },
    suspension: { rest: 0.55, travel: 0.29, springRate: 52000, damper: 5000, bumpStop: 145000 },
    fuelCapacity: 115, wadingDepth: 0.82, damageResist: 1.06,
    interior: { seatX: 0.4, seatY: 0.97, seatZ: 0.30 },
    model: { length: 5.45, width: 2.02, beltline: 1.16, hoodY: 1.16, roofY: 1.96, hoodZ: 1.42, cabinFrontZ: 1.08, cabinRearZ: -0.3, bedZ: -1.95 },
  },
  {
    id: 'goliath', name: 'Goliath 6x6', category: 'Heavy Off-Road Truck', style: 'heavy', price: 38000,
    desc: 'Five-and-a-half tonne expedition truck with three driven axles, a huge diesel and a bed built for impossible loads.',
    color: 0x545f48, upgradeFactor: 1.55, tireDefault: 'mud', tirePriceFactor: 1.5,
    mass: 5850, comHeight: 0.98, comFrontBias: 0.03, colliderHalfWidth: 1.16, colliderHalfLength: 3.35, bodyHeight: 2.95,
    engine: { maxTorque: 1180, powerHp: 425, idleRpm: 600, peakRpm: 1700, redlineRpm: 3200, launchRpm: 1400, braking: 0.06, consumption: 25.5, idleConsumption: 1.5, tone: 'dieselHeavy', turbo: 0.6, cylinders: 6 },
    drivetrain: { type: 'AWD', frontSplit: 0.34, lowRange: 2.4, specialEngagesFront: false, finalDrive: 4.3, gears: [5.2, 3.2, 2.1, 1.5, 1.08, 0.84, 0.68, 0.56], reverse: 4.6, topSpeed: 31, shiftUp: 0.82, shiftDown: 0.45 },
    steering: { maxAngle: 0.52, speed: 1.9, returnSpeed: 2.8 },
    wheels: { radius: 0.57, width: 0.39, track: 1.98, axleZ: [-2.38, -1.22, 1.82], steerCount: 1 },
    suspension: { rest: 0.66, travel: 0.33, springRate: 108000, damper: 10500, bumpStop: 320000 },
    fuelCapacity: 270, wadingDepth: 1.08, damageResist: 1.35,
    interior: { seatX: 0.52, seatY: 1.52, seatZ: 0.58 },
    model: { length: 6.65, width: 2.28, beltline: 1.72, hoodY: 1.74, roofY: 2.82, hoodZ: 1.55, cabinFrontZ: 1.3, cabinRearZ: 0.1, bedZ: -2.3 },
  },
  {
    id: 'scorpion', name: 'Scorpion Crawler', category: 'Rock Crawler', style: 'crawler', price: 26000,
    desc: 'Tube-framed, short-wheelbase rock buggy with enormous steering lock, huge tyres and a roll cage as standard.',
    color: 0xb55a1f, upgradeFactor: 1.25, tireDefault: 'rock', tirePriceFactor: 1.25,
    mass: 1680, comHeight: 0.64, comFrontBias: 0.02, colliderHalfWidth: 0.94, colliderHalfLength: 1.95, bodyHeight: 1.9, builtInCage: true,
    engine: { maxTorque: 490, powerHp: 285, idleRpm: 950, peakRpm: 4300, redlineRpm: 6400, launchRpm: 2300, braking: 0.075, consumption: 17.5, idleConsumption: 0.9, tone: 'petrolV6', turbo: 0.15, cylinders: 6 },
    drivetrain: { type: '4WD', frontSplit: 0.5, lowRange: 3.2, specialEngagesFront: false, finalDrive: 5.4, gears: [4.0, 2.6, 1.72, 1.25, 0.96], reverse: 4.3, topSpeed: 27, shiftUp: 0.9, shiftDown: 0.46 },
    steering: { maxAngle: 0.76, speed: 3.2, returnSpeed: 4.4 },
    wheels: { radius: 0.53, width: 0.36, track: 1.8, axleZ: [-1.12, 1.18], steerCount: 1 },
    suspension: { rest: 0.72, travel: 0.44, springRate: 36000, damper: 4200, bumpStop: 110000 },
    fuelCapacity: 58, wadingDepth: 0.86, damageResist: 1.1,
    interior: { seatX: 0.36, seatY: 1.02, seatZ: -0.10 },
    model: { length: 3.95, width: 1.9, beltline: 0.98, hoodY: 0.94, roofY: 1.82, hoodZ: 0.92, cabinFrontZ: 0.52, cabinRearZ: -0.7, bedZ: -0.95 },
  },
  {
    id: 'dunerunner', name: 'Dune Raider RR', category: 'Rally Raid', style: 'rally', price: 32000,
    desc: 'Twin-turbo V6, long-travel suspension and a 140-litre tank. Built to cross deserts and mountain stages at speed.',
    color: 0xc25d24, upgradeFactor: 1.38, tireDefault: 'allterrain', tirePriceFactor: 1.35,
    mass: 1920, comHeight: 0.68, comFrontBias: 0.03, colliderHalfWidth: 1.0, colliderHalfLength: 2.55, bodyHeight: 1.82, builtInCage: true,
    engine: { maxTorque: 640, powerHp: 415, idleRpm: 900, peakRpm: 4600, redlineRpm: 6800, launchRpm: 2500, braking: 0.065, consumption: 22.0, idleConsumption: 1.0, tone: 'turboV6', turbo: 1.0, cylinders: 6 },
    drivetrain: { type: 'AWD', frontSplit: 0.44, lowRange: 1.55, specialEngagesFront: false, finalDrive: 4.4, gears: [3.2, 2.15, 1.6, 1.25, 1.0, 0.82], reverse: 3.8, topSpeed: 53, shiftUp: 0.9, shiftDown: 0.45 },
    steering: { maxAngle: 0.6, speed: 3.0, returnSpeed: 4.2 },
    wheels: { radius: 0.48, width: 0.34, track: 1.84, axleZ: [-1.54, 1.52], steerCount: 1 },
    suspension: { rest: 0.68, travel: 0.4, springRate: 48000, damper: 5200, bumpStop: 150000 },
    fuelCapacity: 145, wadingDepth: 0.72, damageResist: 0.95,
    interior: { seatX: 0.38, seatY: 0.94, seatZ: 0.12 },
    model: { length: 4.85, width: 2.05, beltline: 1.1, hoodY: 1.08, roofY: 1.74, hoodZ: 1.22, cabinFrontZ: 0.84, cabinRearZ: -1.1, bedZ: -1.6 },
  },
  {
    id: 'brute', name: 'Brute UTV', category: 'Utility Vehicle', style: 'utility', price: 12500,
    desc: 'Lightweight side-by-side utility rig. Rear-wheel drive in 2WD, with a low-range 4WD lock for getting out of trouble.',
    color: 0x365b6a, upgradeFactor: 0.82, tireDefault: 'mud', tirePriceFactor: 0.8,
    mass: 1010, comHeight: 0.6, comFrontBias: 0.0, colliderHalfWidth: 0.86, colliderHalfLength: 1.75, bodyHeight: 1.78, builtInCage: true,
    engine: { maxTorque: 195, powerHp: 112, idleRpm: 1100, peakRpm: 5200, redlineRpm: 7600, launchRpm: 3100, braking: 0.07, consumption: 10.5, idleConsumption: 0.6, tone: 'twinHigh', turbo: 0.0, cylinders: 2 },
    drivetrain: { type: 'RWD', frontSplit: 0.0, lowRange: 2.1, specialEngagesFront: true, finalDrive: 4.6, gears: [3.6, 2.4, 1.7, 1.25, 1.0], reverse: 3.4, topSpeed: 31, shiftUp: 0.9, shiftDown: 0.45 },
    steering: { maxAngle: 0.68, speed: 3.2, returnSpeed: 4.5 },
    wheels: { radius: 0.4, width: 0.26, track: 1.52, axleZ: [-1.02, 1.08], steerCount: 1 },
    suspension: { rest: 0.56, travel: 0.34, springRate: 27000, damper: 2800, bumpStop: 75000 },
    fuelCapacity: 48, wadingDepth: 0.66, damageResist: 0.85,
    interior: { seatX: 0.36, seatY: 1.0, seatZ: 0.02 },
    model: { length: 3.3, width: 1.66, beltline: 1.02, hoodY: 0.98, roofY: 1.76, hoodZ: 0.72, cabinFrontZ: 0.44, cabinRearZ: -0.58, bedZ: -1.08 },
  },
  {
    id: 'titan', name: 'Titan 6x6', category: 'Military Transport', style: 'military', price: 46000,
    desc: 'Mil-spec 6x6 cargo truck with a deep-wading intake, canvas canopy and the torque to drag anything home.',
    color: 0x4a533d, upgradeFactor: 1.6, tireDefault: 'mud', tirePriceFactor: 1.55,
    mass: 6600, comHeight: 1.0, comFrontBias: 0.02, colliderHalfWidth: 1.2, colliderHalfLength: 3.45, bodyHeight: 3.05,
    engine: { maxTorque: 1380, powerHp: 400, idleRpm: 580, peakRpm: 1550, redlineRpm: 2900, launchRpm: 1350, braking: 0.065, consumption: 28.0, idleConsumption: 1.6, tone: 'dieselMil', turbo: 0.5, cylinders: 6 },
    drivetrain: { type: '4WD', frontSplit: 0.34, lowRange: 2.6, specialEngagesFront: false, finalDrive: 4.6, gears: [5.4, 3.4, 2.2, 1.55, 1.1, 0.88, 0.72, 0.6], reverse: 4.8, topSpeed: 28, shiftUp: 0.84, shiftDown: 0.46 },
    steering: { maxAngle: 0.5, speed: 1.8, returnSpeed: 2.7 },
    wheels: { radius: 0.59, width: 0.41, track: 2.08, axleZ: [-2.6, -1.42, 1.78], steerCount: 1 },
    suspension: { rest: 0.68, travel: 0.36, springRate: 122000, damper: 12000, bumpStop: 360000 },
    fuelCapacity: 310, wadingDepth: 1.4, damageResist: 1.45,
    interior: { seatX: 0.54, seatY: 1.62, seatZ: 0.66 },
    model: { length: 6.95, width: 2.34, beltline: 1.82, hoodY: 1.84, roofY: 2.95, hoodZ: 1.68, cabinFrontZ: 1.42, cabinRearZ: 0.2, bedZ: -2.35 },
  },
];

export const VEHICLE_BY_ID = Object.fromEntries(VEHICLES.map(v => [v.id, v]));
export const VEHICLE_CATEGORIES = ['4x4 SUV', 'Pickup Truck', 'Heavy Off-Road Truck', 'Rock Crawler', 'Rally Raid', 'Utility Vehicle', 'Military Transport'];

export function createVehicleInstance(defId) {
  const def = VEHICLE_BY_ID[defId];
  if (!def) throw new Error('Unknown vehicle ' + defId);
  const wheelCount = def.wheels.axleZ.length * 2;
  const exterior = {};
  for (const cat of EXTERIOR_CATEGORIES) {
    const stock = cat.options[0];
    exterior[cat.key] = stock.id;
  }
  return {
    id: defId,
    name: def.name,
    upgrades: {
      engine: 0, trans: 0, susp: 0, diff: 0, tank: 0,
      maxTier: { engine: 0, trans: 0, susp: 0, diff: 0, tank: 0 },
      tires: def.tireDefault,
      ownedTires: [def.tireDefault],
      exterior,
      ownedExterior: Object.fromEntries(EXTERIOR_CATEGORIES.map(c => [c.key, [c.options[0].id]])),
    },
    health: {
      engine: 100, transmission: 100, suspension: 100, fuelTank: 100, lights: 100, body: 100, radiator: 100,
      tires: new Array(wheelCount).fill(100),
    },
    fuel: def.fuelCapacity,
    odometer: 0,
    spareUsed: false,
  };
}

/** Aggregate all upgrades + condition into live performance stats. */
export function computeVehicleStats(def, inst, condition = null) {
  const up = inst.upgrades;
  const engOpt = PERFORMANCE_UPGRADES.engine.options[up.engine || 0];
  const transOpt = PERFORMANCE_UPGRADES.trans.options[up.trans || 0];
  const suspOpt = PERFORMANCE_UPGRADES.susp.options[up.susp || 0];
  const diffOpt = PERFORMANCE_UPGRADES.diff.options[up.diff || 0];
  const tankOpt = PERFORMANCE_UPGRADES.tank.options[up.tank || 0];
  const tire = TIRE_COMPOUNDS[up.tires || def.tireDefault] || TIRE_COMPOUNDS[def.tireDefault];

  let mass = def.mass;
  let frontProtect = 0, bodyProtect = 0, rollProtect = 0, sideProtect = 0;
  let cargoFactor = 1, wadingBonus = 0, lights = 1, lightRange = 1, spare = false;
  let winchTension = 34000, winchRange = 26, winchSpeed = 1.8;
  for (const cat of EXTERIOR_CATEGORIES) {
    const id = up.exterior?.[cat.key] || cat.options[0].id;
    const opt = cat.options.find(o => o.id === id) || cat.options[0];
    const e = opt.effects || {};
    mass += e.mass || 0;
    frontProtect = Math.max(frontProtect, e.frontProtect || 0);
    bodyProtect = Math.max(bodyProtect, e.bodyProtect || 0);
    rollProtect = Math.max(rollProtect, e.rollProtect || 0);
    sideProtect = Math.max(sideProtect, e.sideProtect || 0);
    if (e.cargoFactor) cargoFactor = Math.min(cargoFactor, e.cargoFactor);
    wadingBonus += e.wading || 0;
    lights = e.lights || lights;
    lightRange = e.lightRange || lightRange;
    if (e.spare) spare = true;
    if (e.winchTension) { winchTension = e.winchTension; winchRange = e.winchRange; winchSpeed = e.winchSpeed; }
  }
  mass += (up.tank || 0) * 14;

  const healthFactorEngine = condition ? Math.max(0.35, condition.engine / 100) : 1;
  const healthFactorSusp = condition ? Math.max(0.45, condition.suspension / 100) : 1;
  const healthFactorTrans = condition ? Math.max(0.4, condition.transmission / 100) : 1;

  const maxTorque = def.engine.maxTorque * engOpt.torqueMult * healthFactorEngine * 0.92;
  const powerHp = def.engine.powerHp * engOpt.powerMult * healthFactorEngine;
  const tireRadius = def.wheels.radius * tire.radiusScale;
  const tireWidth = def.wheels.width * tire.widthScale;
  const lift = suspOpt.lift || 0;
  const travel = def.suspension.travel * suspOpt.travelMult;
  const springRate = def.suspension.springRate * suspOpt.springMult;
  const damper = def.suspension.damper * suspOpt.damperMult * healthFactorSusp;
  const fuelCapacity = def.fuelCapacity * tankOpt.capacityMult;
  const lowRange = def.drivetrain.lowRange * (1 + transOpt.lowBonus);
  const efficiency = transOpt.efficiency * healthFactorTrans;
  const shiftTime = transOpt.shiftTime;
  const wadingDepth = def.wadingDepth + wadingBonus;
  const lockStrength = diffOpt.lock;
  const topSpeed = def.drivetrain.topSpeed * (1 + (up.engine || 0) * 0.012);
  const clearance = 0.34 + lift + (tireRadius - def.wheels.radius) + (def.style === 'heavy' || def.style === 'military' ? 0.12 : def.style === 'crawler' ? 0.15 : 0);
  // Estimate peak drive force on first gear low range for display.
  const crawlRatio = def.drivetrain.gears[0] * def.drivetrain.finalDrive * lowRange * efficiency;
  const peakWheelForce = (maxTorque * crawlRatio) / tireRadius;

  return {
    mass, maxTorque, powerHp, tire, tireRadius, tireWidth, lift, travel, springRate, damper, fuelCapacity,
    lowRange, efficiency, shiftTime, wadingDepth, lockStrength, lockLabel: diffOpt.label, topSpeed, clearance,
    frontProtect, bodyProtect, rollProtect, sideProtect, cargoFactor, lights, lightRange, spare,
    winchTension, winchRange, winchSpeed, peakWheelForce, crawlRatio,
    engineStage: up.engine || 0, transStage: up.trans || 0, suspStage: up.susp || 0, diffStage: up.diff || 0, tankStage: up.tank || 0,
  };
}

export function upgradePrice(kind, tier, def) {
  if (kind === 'tire') {
    const c = TIRE_COMPOUNDS[tier];
    return Math.round(c.price * (def.tirePriceFactor || 1) / 50) * 50;
  }
  const opt = PERFORMANCE_UPGRADES[kind].options[tier];
  return Math.round(opt.price * (def.upgradeFactor || 1) / 50) * 50;
}

export function exteriorPrice(catKey, optId, def) {
  const cat = EXTERIOR_CATEGORIES.find(c => c.key === catKey);
  const opt = cat.options.find(o => o.id === optId);
  return Math.round((opt.price || 0) * (catKey === 'paint' ? 1 : (def.upgradeFactor || 1)) / 50) * 50;
}

export function vehicleInvestedValue(def, inst) {
  const up = inst.upgrades;
  let total = 0;
  for (const kind of PERF_ORDER) {
    for (let t = 1; t <= (up.maxTier?.[kind] || 0); t++) total += upgradePrice(kind, t, def);
  }
  for (const tire of up.ownedTires || []) {
    if (tire !== def.tireDefault) total += upgradePrice('tire', tire, def);
  }
  for (const cat of EXTERIOR_CATEGORIES) {
    for (const id of up.ownedExterior?.[cat.key] || []) {
      if (id !== cat.options[0].id) total += exteriorPrice(cat.key, id, def);
    }
  }
  return total;
}

export function vehicleSellValue(def, inst) {
  return Math.round((def.price * 0.58 + vehicleInvestedValue(def, inst) * 0.45) / 50) * 50;
}

