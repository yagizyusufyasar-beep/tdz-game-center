// Central world layout: routes, hubs, points of interest, missions and garages.
// Coordinates are in metres on the XZ plane. Forward for vehicles is +Z at yaw 0.
import { clamp, catmullRom1D } from '../core/MathUtils.js';

export const WORLD = {
  half: 1200,
  size: 2400,
  waterLevel: -2.4,
  gridN: 577,
  seed: 20261224,
};

/* ------------------------------------------------------------------ */
/* River                                                              */
/* ------------------------------------------------------------------ */
// Control points are ordered north -> south (z increasing).
export const RIVER_POINTS = [
  [135, -350], [120, -280], [70, -190], [25, -100], [10, -20], [45, 70],
  [95, 145], [135, 230], [155, 330], [170, 420], [205, 500], [245, 580],
  [225, 660], [170, 740], [110, 820], [60, 930], [10, 1080], [0, 1210],
];

export function riverXAt(z) {
  const pts = RIVER_POINTS;
  if (z <= pts[0][1]) return pts[0][0];
  if (z >= pts[pts.length - 1][1]) return pts[pts.length - 1][0];
  let i = 0;
  while (i < pts.length - 2 && z > pts[i + 1][1]) i++;
  const p0 = pts[Math.max(0, i - 1)], p1 = pts[i], p2 = pts[i + 1], p3 = pts[Math.min(pts.length - 1, i + 2)];
  const t = (z - p1[1]) / (p2[1] - p1[1]);
  return catmullRom1D(p0[0], p1[0], p2[0], p3[0], t);
}

export function riverHalfWidthAt(z) {
  return clamp(11 + 2.2 * Math.sin(z * 0.013 + 1.2) + 1.4 * Math.sin(z * 0.031), 9.2, 14.2);
}

export const FORD = { x: riverXAt(138), z: 138, radius: 42 };

/* ------------------------------------------------------------------ */
/* Hubs & camps                                                       */
/* ------------------------------------------------------------------ */
export const HUBS = [
  { id: 'village', name: 'Pinewood Village', type: 'village', x: -750, z: 515, flatRadius: 172, flatOffset: -0.4, region: 'Pinewood Valley' },
  { id: 'industrial', name: 'Rustworks Industrial', type: 'industrial', x: -765, z: -462, flatRadius: 168, flatOffset: 0.2, region: 'Rustworks Flats' },
  { id: 'redmesa', name: 'Red Mesa Outpost', type: 'outpost', x: 660, z: 434, flatRadius: 52, flatOffset: 0.0, region: 'Red Mesa Desert' },
  { id: 'forestCamp', name: 'Pinewood Forest Camp', type: 'camp', x: -470, z: 330, flatRadius: 27, flatOffset: 0.0, region: 'Whisperwood Forest' },
  { id: 'mirrorCamp', name: 'Mirror Lake Camp', type: 'camp', x: -300, z: 25, flatRadius: 29, flatOffset: 0.4, region: 'Whisperwood Forest' },
  { id: 'mudCamp', name: 'Muddy Hollow Camp', type: 'camp', x: -290, z: 505, flatRadius: 25, flatOffset: -0.1, region: 'Muddy Hollow' },
  { id: 'blackwaterCamp', name: 'Blackwater Camp', type: 'camp', x: -90, z: 650, flatRadius: 28, flatOffset: 0.8, region: 'Blackwater Swamp' },
  { id: 'graniteCamp', name: 'Granite Pass Camp', type: 'camp', x: 590, z: -270, flatRadius: 31, flatOffset: 0.6, region: 'Granite Pass' },
];

/* ------------------------------------------------------------------ */
/* Roads & trails                                                     */
/* ------------------------------------------------------------------ */
export const ROUTES = [
  {
    id: 'mainRoad', name: 'Pinewood Highway', kind: 'asphalt', halfWidth: 5.1, blend: 12, maxGrade: 0.085, rough: 0,
    points: [[-895, 505], [-840, 505], [-770, 504], [-700, 504], [-630, 504], [-560, 503], [-470, 509], [-380, 502], [-280, 498], [-160, 504], [-40, 500], [90, 506], [160, 505], [265, 505], [350, 500], [460, 494], [570, 486], [670, 474], [770, 458], [840, 454]],
  },
  {
    id: 'rustworksRoad', name: 'Rustworks Haul Road', kind: 'gravel', halfWidth: 4.3, blend: 10, maxGrade: 0.12, rough: 0.015,
    points: [[-772, 505], [-792, 490], [-810, 460], [-814, 420], [-806, 370], [-792, 310], [-798, 250], [-816, 190], [-812, 120], [-792, 60], [-772, 0], [-776, -60], [-800, -120], [-814, -180], [-806, -240], [-790, -300], [-770, -360], [-754, -410], [-745, -445]],
  },
  {
    id: 'mudTrail', name: 'Muddy Hollow Trail', kind: 'mud', halfWidth: 3.3, blend: 8, maxGrade: 0.16, rough: 0.04,
    points: [[-690, 505], [-678, 528], [-660, 555], [-620, 574], [-584, 588], [-534, 594], [-482, 587], [-432, 558], [-382, 522], [-334, 507], [-292, 505], [-252, 522], [-212, 560], [-172, 600], [-130, 630], [-92, 649]],
  },
  {
    id: 'forestTrail', name: 'Whisperwood Trail', kind: 'dirt', halfWidth: 3.25, blend: 8.5, maxGrade: 0.17, rough: 0.025,
    points: [[-558, 503], [-552, 482], [-538, 450], [-520, 410], [-500, 370], [-470, 330], [-430, 303], [-390, 280], [-350, 250], [-332, 200], [-350, 150], [-340, 100], [-315, 60], [-300, 27]],
  },
  {
    id: 'fordTrail', name: 'Old Ford Trail', kind: 'gravel', halfWidth: 3.3, blend: 8, maxGrade: 0.16, rough: 0.03,
    points: [[-300, 25], [-282, 58], [-252, 92], [-210, 118], [-160, 135], [-105, 145], [-50, 140], [10, 135], [50, 135], [FORD.x, FORD.z], [135, 143], [190, 150], [250, 170], [310, 205], [380, 235], [450, 248], [520, 246], [570, 246], [612, 252]],
    fords: [{ x: FORD.x, z: FORD.z, r: FORD.radius }],
  },
  {
    id: 'graniteRoad', name: 'Granite Pass Road', kind: 'gravel', halfWidth: 4.0, blend: 9.5, maxGrade: 0.14, rough: 0.02,
    points: [[652, 478], [646, 444], [652, 400], [642, 360], [628, 320], [614, 280], [612, 252], [622, 210], [640, 160], [626, 100], [600, 40], [592, -20], [602, -80], [618, -140], [640, -200], [628, -250], [592, -270]],
  },
  {
    id: 'crawlTrail', name: 'Granite Crawl Loop', kind: 'rock', halfWidth: 2.8, blend: 6, maxGrade: 0.3, rough: 0.13,
    points: [[672, 448], [704, 468], [760, 475], [800, 515], [762, 556], [702, 570], [688, 610], [750, 630], [830, 610], [880, 560], [896, 505], [858, 462], [800, 444], [742, 440], [700, 440]],
  },
  {
    id: 'switchbackTrail', name: 'Eagle Ridge Switchbacks', kind: 'extreme', halfWidth: 3.2, blend: 6.5, maxGrade: 0.27, rough: 0.075,
    points: [[592, -272], [630, -298], [672, -324], [652, -354], [596, -374], [566, -404], [610, -430], [674, -450], [660, -484], [600, -504], [560, -534], [610, -560], [670, -584], [654, -620], [596, -640], [536, -660], [502, -700], [520, -750], [570, -790], [602, -832]],
  },
];

/* ------------------------------------------------------------------ */
/* Structures that need deterministic positions                       */
/* ------------------------------------------------------------------ */
export const GARAGES = [
  {
    id: 'pinewood', name: 'Pinewood Garage', hubId: 'village', x: -820, z: 482, yaw: 0,
    bayX: -820, bayZ: 483.2, bayRadius: 6.6, spawnX: -820, spawnZ: 500, spawnYaw: Math.PI, price: 0,
    region: 'Pinewood Valley',
  },
  {
    id: 'rustworks', name: 'Rustworks Outpost', hubId: 'industrial', x: -700, z: -446, yaw: 0,
    bayX: -700, bayZ: -444.8, bayRadius: 6.6, spawnX: -700, spawnZ: -432, spawnYaw: 0, price: 4500,
    region: 'Rustworks Flats',
  },
];

export const FUEL_STATIONS = [
  { id: 'pinewoodFuel', name: 'Pinewood Fuel & Service', hubId: 'village', x: -648, z: 521, radius: 8.5, requires: null, region: 'Pinewood Valley' },
  { id: 'redmesaFuel', name: 'Red Mesa Fuel Depot', hubId: 'redmesa', x: 673, z: 443, radius: 8, requires: null, region: 'Red Mesa Desert' },
  { id: 'rustworksFuel', name: 'Rustworks Fuel Tank', hubId: 'industrial', x: -753, z: -431, radius: 7.5, requires: 'rustworks', region: 'Rustworks Flats' },
];

export const MISSION_BOARDS = [
  { id: 'boardPinewood', name: 'Pinewood Contract Board', x: -798, z: 498, hubId: 'village', radius: 4.5 },
  { id: 'boardRustworks', name: 'Rustworks Contract Board', x: -734, z: -428, hubId: 'industrial', radius: 4.5 },
  { id: 'boardRedMesa', name: 'Red Mesa Notice Board', x: 668, z: 447, hubId: 'redmesa', radius: 4.0 },
];

/* ------------------------------------------------------------------ */
/* Exploration points                                                 */
/* ------------------------------------------------------------------ */
export const EXPLORATION_POINTS = [
  { id: 'ep_windmill', name: 'Old Windmill', x: -695, z: 598, yaw: 0.4, reward: 250, xp: 60, desc: 'A creaking farm windmill marking the southern edge of Pinewood.' },
  { id: 'ep_chapel', name: 'Pinewood Chapel', x: -566, z: 448, yaw: -0.2, reward: 250, xp: 60, desc: 'The old timber chapel watching over the village fields.' },
  { id: 'ep_forestarch', name: 'Whispering Arch', x: -404, z: 126, yaw: 0.8, reward: 250, xp: 60, desc: 'A weathered rock arch hidden deep inside Whisperwood Forest.' },
  { id: 'ep_lakevista', name: 'Mirror Lake Vista', x: -72, z: -108, yaw: 2.2, reward: 250, xp: 60, desc: 'Still water mirrors the snow peaks to the north.' },
  { id: 'ep_mudhole', name: 'The Great Mud Hole', x: -328, z: 436, yaw: 0.2, reward: 250, xp: 60, desc: 'The bogiest hollow in Muddy Forest. Locals say it swallows bumpers.' },
  { id: 'ep_blackwater', name: 'Blackwater Slough', x: -152, z: 700, yaw: 1.1, reward: 250, xp: 60, desc: 'Cypress knees and black water at the edge of the swamp.' },
  { id: 'ep_rustworks', name: 'Rustworks Smokestack', x: -842, z: -563, yaw: 0.3, reward: 250, xp: 60, desc: 'The towering brick chimney of the abandoned foundry.' },
  { id: 'ep_ironbridge', name: 'Pinewood Crossing', x: 160, z: 505, yaw: 1.57, reward: 250, xp: 60, desc: 'The steel truss bridge carrying the highway over the canyon river.' },
  { id: 'ep_ford', name: 'The Old Ford', x: FORD.x, z: FORD.z - 4, yaw: 1.57, reward: 250, xp: 60, desc: 'A shallow gravel crossing used by loggers long before the bridge was built.' },
  { id: 'ep_redmesa', name: 'Red Mesa Arch', x: 846, z: 382, yaw: 2.4, reward: 250, xp: 60, desc: 'Wind-carved sandstone framing the desert horizon.' },
  { id: 'ep_granite', name: 'Granite Spire', x: 930, z: 588, yaw: 0.9, reward: 250, xp: 60, desc: 'A forest of rounded granite boulders in the deep desert.' },
  { id: 'ep_eagle', name: 'Eagle Ridge', x: 600, z: -795, yaw: 3.0, reward: 250, xp: 60, desc: 'The summit of the infamous switchback trail.' },
  { id: 'ep_snowcross', name: 'Snowline Cross', x: -78, z: -684, yaw: 1.0, reward: 250, xp: 60, desc: 'An old survey cross on the frozen northern pass.' },
];

/* ------------------------------------------------------------------ */
/* Campsite decorative layout                                         */
/* ------------------------------------------------------------------ */
export const CAMP_DECOR = {
  forestCamp: { tentColor: 0x3f6a4e, workshop: true, campfire: true },
  mirrorCamp: { tentColor: 0xb5652b, workshop: true, campfire: true, lake: true },
  mudCamp: { tentColor: 0x6e553a, workshop: true, campfire: true },
  blackwaterCamp: { tentColor: 0x4d6548, workshop: true, campfire: true, swamp: true },
  graniteCamp: { tentColor: 0xc28a3c, workshop: true, campfire: true, mountain: true },
};

/* ------------------------------------------------------------------ */
/* Static abandoned vehicles (also winch anchors)                     */
/* ------------------------------------------------------------------ */
export const WRECKS = [
  { id: 'wreck_forest', name: 'Abandoned Forestry Truck', kind: 'pickup', x: -524, z: 196, yaw: 0.6, color: 0x5a6652 },
  { id: 'wreck_mud', name: 'Sunken Wagon', kind: 'suv', x: -170, z: 530, yaw: -0.5, color: 0x6b4e37 },
  { id: 'wreck_swamp', name: 'Swamp Buggy Wreck', kind: 'crawler', x: 28, z: 762, yaw: 1.4, color: 0x44503c },
  { id: 'wreck_industrial', name: 'Rustworks Hauler', kind: 'heavy', x: -846, z: -398, yaw: 2.3, color: 0x6b3a2c },
  { id: 'wreck_desert', name: 'Broken Desert Runner', kind: 'rally', x: 845, z: 412, yaw: -1.0, color: 0xa06a3c },
  { id: 'wreck_village', name: 'Old Farm UTV', kind: 'utility', x: -902, z: 566, yaw: 0.3, color: 0x4d5f66 },
  { id: 'wreck_mountain', name: 'Frozen Supply Truck', kind: 'military', x: 486, z: -624, yaw: 0.9, color: 0x565b4e },
];

/* Recovery mission vehicles (dynamic anchors). */
export const RECOVERY_VEHICLES = [
  { id: 'rec_mire', missionId: 'stuck_in_mire', name: 'Stranded Survey Truck', kind: 'pickup', x: -250, z: 445, yaw: 0.85, color: 0xb8b09a },
];

/* ------------------------------------------------------------------ */
/* Missions                                                           */
/* ------------------------------------------------------------------ */
export const MISSIONS = [
  {
    id: 'old_pinewood_survey', title: 'Old Pinewood Survey', category: 'Exploration', difficulty: 1,
    reward: 1200, xp: 180, timeLimit: null, requires: [],
    desc: 'The village council needs fresh eyes on the valley. Visit the Old Windmill, Pinewood Chapel and Whispering Arch, then report back through the contract log.',
    hint: 'Follow the main road west, then take Whisperwood Trail north from the highway.',
    checkpoints: [
      { x: -695, z: 598, radius: 11, label: 'Old Windmill' },
      { x: -566, z: 448, radius: 11, label: 'Pinewood Chapel' },
      { x: -404, z: 126, radius: 11, label: 'Whispering Arch' },
    ],
  },
  {
    id: 'muddy_mile', title: 'Muddy Mile', category: 'Mud Challenge', difficulty: 2,
    reward: 1800, xp: 260, timeLimit: 240, requires: [],
    desc: 'A timed slog through Muddy Hollow. Six gates stand between Pinewood Fuel and Blackwater Camp — keep momentum and use low range when the ruts get deep.',
    hint: 'The mud trail leaves the highway beside Pinewood Fuel and runs south-east.',
    checkpoints: [
      { x: -660, z: 555, radius: 9, label: 'Hollow Gate' },
      { x: -584, z: 588, radius: 9, label: 'Loggers Bend' },
      { x: -482, z: 587, radius: 9, label: 'Rut Alley' },
      { x: -382, z: 522, radius: 9, label: 'Muddy Hollow Camp' },
      { x: -292, z: 505, radius: 9, label: 'Hollow Camp Gate' },
      { x: -212, z: 560, radius: 9, label: 'Peat Pit' },
      { x: -95, z: 648, radius: 10, label: 'Blackwater Camp' },
    ],
  },
  {
    id: 'rustworks_haul', title: 'Rustworks Haul', category: 'Cargo Transport', difficulty: 1,
    reward: 2200, xp: 240, timeLimit: null, requires: [],
    desc: 'Load machine parts at Pinewood Fuel and haul them north along the old haul road to Rustworks Outpost. The 260 kg crates will change how your vehicle handles.',
    hint: 'Load at Pinewood Fuel & Service, then follow the gravel haul road north.',
    cargo: { name: 'Machine parts', weight: 260 },
    checkpoints: [
      { x: -648, z: 519, radius: 9, label: 'Load machine parts at Pinewood Fuel', action: 'load' },
      { x: -700, z: -438, radius: 9, label: 'Unload at Rustworks Outpost', action: 'deliver' },
    ],
  },
  {
    id: 'stuck_in_mire', title: 'Stuck in the Mire', category: 'Vehicle Recovery', difficulty: 2,
    reward: 2000, xp: 280, timeLimit: null, requires: [],
    desc: 'A survey crew abandoned their truck in the muddy forest north of Muddy Hollow Camp. Reach it, rig a tow or winch line and secure the vehicle.',
    hint: 'Head into the trees north of Muddy Hollow Camp. Deep mud rewards momentum and a winch.',
    checkpoints: [
      { x: -250, z: 445, radius: 9, label: 'Secure the stranded survey truck', action: 'recover', targetId: 'rec_mire' },
    ],
  },
  {
    id: 'mirror_lake_run', title: 'Mirror Lake Run', category: 'Timed Off-Road Race', difficulty: 2,
    reward: 2200, xp: 320, timeLimit: 190, requires: ['old_pinewood_survey'],
    desc: 'A club race up Whisperwood Trail to Mirror Lake Camp. Six gates, tight trees and a climbing finish. Beat the clock for a clean run.',
    hint: 'Turn north onto Whisperwood Trail from the highway west of the fuel station.',
    checkpoints: [
      { x: -552, z: 482, radius: 9, label: 'Trailhead Gate' },
      { x: -500, z: 370, radius: 9, label: 'Pine Ledges' },
      { x: -430, z: 303, radius: 9, label: 'Forest Camp Gate' },
      { x: -350, z: 250, radius: 9, label: 'Mossy Bend' },
      { x: -340, z: 112, radius: 9, label: 'North Fork' },
      { x: -300, z: 28, radius: 10, label: 'Mirror Lake Camp' },
    ],
  },
  {
    id: 'river_ford_expedition', title: 'River Ford Expedition', category: 'River Crossing', difficulty: 3,
    reward: 2600, xp: 360, timeLimit: 250, requires: ['mirror_lake_run'],
    desc: 'Cross the old gravel ford below Mirror Lake and follow the eastern trail across the desert fringe. The river is only knee-deep at the ford — find it, or find trouble.',
    hint: 'From Mirror Lake Camp follow the Old Ford Trail east. Cross at the marker between the banks.',
    checkpoints: [
      { x: -160, z: 135, radius: 9, label: 'West Bank Gate' },
      { x: -50, z: 140, radius: 9, label: 'Ford Approach' },
      { x: FORD.x, z: FORD.z, radius: 11, label: 'Ford the river' },
      { x: 190, z: 150, radius: 9, label: 'East Bank Gate' },
      { x: 380, z: 235, radius: 9, label: 'Sage Flats' },
      { x: 612, z: 252, radius: 10, label: 'Granite Pass Road' },
    ],
  },
  {
    id: 'granite_crawl', title: 'Granite Crawl', category: 'Rock Crawl', difficulty: 3,
    reward: 3000, xp: 420, timeLimit: 320, requires: ['rustworks_haul'],
    desc: 'A slow, technical loop through the granite boulder fields south-east of Red Mesa. Pick careful lines, let the suspension work and keep all four tyres on the rock.',
    hint: 'The crawl loop starts on the south side of Red Mesa Outpost.',
    checkpoints: [
      { x: 760, z: 475, radius: 8, label: 'Granite Gate' },
      { x: 800, z: 515, radius: 8, label: 'Slick Slab' },
      { x: 700, z: 570, radius: 8, label: 'Boulder Alley' },
      { x: 750, z: 630, radius: 8, label: 'The Steps' },
      { x: 880, z: 560, radius: 9, label: 'Spire Exit' },
    ],
  },
  {
    id: 'summit_ascent', title: 'Summit Ascent', category: 'Mountain Climbing', difficulty: 4,
    reward: 3600, xp: 520, timeLimit: 520, requires: ['granite_crawl'],
    desc: 'Climb the brutal Eagle Ridge switchbacks from Granite Pass Camp. Severe grades, tight hairpins and long drops — low range and patience are mandatory.',
    hint: 'The switchback trail climbs north from Granite Pass Camp at the end of Granite Pass Road.',
    checkpoints: [
      { x: 630, z: -298, radius: 9, label: 'Switchback One' },
      { x: 672, z: -324, radius: 9, label: 'First Hairpin' },
      { x: 652, z: -354, radius: 9, label: 'Ledge Traverse' },
      { x: 610, z: -430, radius: 9, label: 'The Shelf' },
      { x: 674, z: -450, radius: 9, label: 'Upper Hairpin' },
      { x: 610, z: -560, radius: 9, label: 'Cold Corner' },
      { x: 536, z: -660, radius: 9, label: 'Ridge Approach' },
      { x: 520, z: -750, radius: 9, label: 'Final Climb' },
      { x: 602, z: -832, radius: 11, label: 'Eagle Ridge Summit' },
    ],
  },
  {
    id: 'lost_surveyor', title: 'The Lost Surveyor', category: 'Rescue', difficulty: 2,
    reward: 2600, xp: 340, timeLimit: 380, requires: ['old_pinewood_survey'],
    desc: 'A surveyor twisted her ankle near Mirror Lake Camp. Reach her, get her aboard and drive her safely back to Pinewood Garage before nightfall.',
    hint: 'Take Whisperwood Trail north to Mirror Lake Camp, then return to Pinewood Garage.',
    checkpoints: [
      { x: -300, z: 28, radius: 11, label: 'Find the stranded surveyor at Mirror Lake Camp', action: 'rescue' },
      { x: -820, z: 498, radius: 11, label: 'Bring the surveyor to Pinewood Garage', action: 'deliver' },
    ],
  },
  {
    id: 'switchback_peril', title: 'Switchback Peril', category: 'Dangerous Trail', difficulty: 5,
    reward: 5200, xp: 760, timeLimit: 340, requires: ['summit_ascent'],
    desc: 'The full Eagle Ridge switchback run against the clock. Every hairpin, rock shelf and cliff edge counts. Only experienced drivers with a sorted rig should enter.',
    hint: 'Starts at Granite Pass Camp. Low range, good tyres and a winch are strongly recommended.',
    checkpoints: [
      { x: 630, z: -298, radius: 9, label: 'Switchback One' },
      { x: 652, z: -354, radius: 9, label: 'Ledge Traverse' },
      { x: 610, z: -430, radius: 9, label: 'The Shelf' },
      { x: 660, z: -484, radius: 9, label: 'Hairpin Four' },
      { x: 610, z: -560, radius: 9, label: 'Cold Corner' },
      { x: 596, z: -640, radius: 9, label: 'The Chute' },
      { x: 502, z: -700, radius: 9, label: 'Ridge Approach' },
      { x: 570, z: -790, radius: 9, label: 'Last Bend' },
      { x: 602, z: -832, radius: 11, label: 'Eagle Ridge Summit' },
    ],
  },
];

export const MISSION_CATEGORY_COLORS = {
  'Exploration': '#57c3ff',
  'Mud Challenge': '#d69a4c',
  'Cargo Transport': '#f0b84b',
  'Vehicle Recovery': '#ff8a4c',
  'Timed Off-Road Race': '#ffd15c',
  'River Crossing': '#4fc3f7',
  'Rock Crawl': '#d9a56b',
  'Mountain Climbing': '#d7e6f2',
  'Rescue': '#71e6a1',
  'Dangerous Trail': '#ff6b57',
};

export const TERRAIN_INFO = {
  asphalt: { label: 'Asphalt', grip: 0.94, rolling: 0.012, sink: 0.0, color: '#9aa3a8' },
  bridge: { label: 'Bridge Deck', grip: 0.86, rolling: 0.014, sink: 0.0, color: '#a7b0b4' },
  gravel: { label: 'Gravel Road', grip: 0.72, rolling: 0.028, sink: 0.01, color: '#b9a78e' },
  dirt: { label: 'Dirt Trail', grip: 0.64, rolling: 0.04, sink: 0.02, color: '#b38b62' },
  grass: { label: 'Grassland', grip: 0.57, rolling: 0.055, sink: 0.03, color: '#88a45c' },
  forest: { label: 'Forest Floor', grip: 0.52, rolling: 0.07, sink: 0.04, color: '#597548' },
  mud: { label: 'Deep Mud', grip: 0.32, rolling: 0.17, sink: 0.22, color: '#6f5236' },
  mud_shallow: { label: 'Wet Mud', grip: 0.4, rolling: 0.105, sink: 0.11, color: '#866342' },
  sand: { label: 'Desert Sand', grip: 0.43, rolling: 0.14, sink: 0.12, color: '#d6b173' },
  rock: { label: 'Rock', grip: 0.79, rolling: 0.05, sink: 0.02, color: '#9c9488' },
  rock_trail: { label: 'Rock Crawl Trail', grip: 0.82, rolling: 0.06, sink: 0.015, color: '#a59b8d' },
  snow: { label: 'Snow', grip: 0.31, rolling: 0.08, sink: 0.14, color: '#e6edf3' },
  swamp: { label: 'Swamp Bog', grip: 0.26, rolling: 0.21, sink: 0.28, color: '#514a35' },
  waterbed: { label: 'Riverbed', grip: 0.46, rolling: 0.12, sink: 0.08, color: '#6e7a72' },
};
