// Aevum AI opponent.
// Plays by the same rules as a human: it only spends what its own villagers / carts / banks / trains
// earned, pays the same costs and waits the same build / train / research times (all of that lives in
// game.js and is identical for every player). It knows its own entities, and about enemy things only
// what its own units and buildings have seen (an explored grid + a "seen" memory, see _vision()).
// Difficulty changes decision quality and tempo only (think interval, villager targets, how tightly it
// follows its plan, counter quality, how often it leaves villagers idle, attack timing / sizes).
import { UNITS, BUILDINGS, TECHS, AGES, FARM_SLOTS } from '../data.js';
import { dsin, dcos, datan2, dhypot } from './dmath.js';
import { applyKabusBrain } from './kabus-brain.js';
import { planOperation } from './nemesis-policy.js';
import { aegisThink, aegisOrder, aegisBusy } from './aegis.js';
import { planAstra, commandAstra } from './astra.js';
import { QUEUE_TIME_MUL, unitLos, buildingLos, effectiveRange, forDisc, rowCovered, MINE_CAP, healerStats } from './game.js';

const MIN = 60;
const DIFF = {
  easy: {
    // (2026-11-22 feedback "even easy pushes a beginner too hard"): a smaller, hard-capped army, no attack before
    // the Bronze Age, later and smaller raids / pushes (no reinforcements), and raiders do not single out villagers
    think: 2.5, vill: [11, 20, 28, 34, 38], army: [0.1, 0.22, 0.3, 0.36, 0.42], minArmy: [1, 2, 4, 5, 5],
    ageVill: [14, 23, 31, 37], ageDelay: [135, 110, 230, 170], barracksAt: 12,
    raidFrom: 22, pushFrom: 32, raidGap: 420, raidSize: 2, firstPush: 5, pushBase: 6, pushGrow: 2, pushGap: 420,
    attackAge: 1, capArmy: true, vilFocus: false, pushAll: false,
    counter: 0.25, moves: 1, builds: 1, prodQ: 1, tcQ: 1, prod: [1, 1, 2, 3, 3], tc2Age: 9, carts: 2,
    towers: [0, 1, 1, 1, 2], castle: false, techPar: 1, rescout: 330, idleChance: 0.35, floatMul: 2.2, slack: 0, banks: 1, rails: 0,
    elastic: 0.4, tradeMul: 1.8, armyCap: [4, 12, 22, 32, 42], prodMax: [1, 2, 2, 4, 5], prodQmax: 2, towersX: 1,
    tcs: [1, 1, 2, 2, 2], fwd: 0.2, wallFrom: 18, wallSides: 1, wallTowers: 0, wallRmax: 20, wallChunk: 12, wallKeep: 120, wallBuilders: 1, wallGates2: false,
  },
  normal: {
    // (owner 2026-12-02: eased halfway towards easy for less punishing pressure while staying clearly above easy)
    think: 1.9, vill: [14, 28, 40, 50, 56], army: [0.2, 0.42, 0.52, 0.6, 0.65], minArmy: [2, 4, 6, 8, 10],
    ageVill: [12, 21, 28, 34], ageDelay: [80, 95, 110, 140], barracksAt: 12,
    raidFrom: 14, pushFrom: 24, raidGap: 270, raidSize: 2, firstPush: 6, pushBase: 8, pushGrow: 3, pushGap: 270,
    counter: 0.45, moves: 2, builds: 2, prodQ: 1, tcQ: 1, prod: [1, 3, 4, 6, 7], tc2Age: 2, carts: 4,
    towers: [0, 1, 1, 2, 3], castle: true, techPar: 2, rescout: 240, idleChance: 0.15, floatMul: 1.7, slack: 2, banks: 2, rails: 0,
    elastic: 0.8, tradeMul: 1.3, armyCap: [6, 20, 38, 56, 74], prodMax: [1, 4, 6, 9, 12], prodQmax: 3, towersX: 1,
    tcs: [1, 2, 3, 3, 3], fwd: 0.35, wallFrom: 14, wallSides: 4, wallTowers: 1, wallRmax: 24, wallChunk: 16, wallKeep: 60, wallBuilders: 1, wallGates2: true,
  },
  hard: {
    think: 1.0, vill: [17, 33, 46, 60, 72], army: [0.25, 0.5, 0.6, 0.7, 0.8], minArmy: [2, 5, 8, 10, 12],
    ageVill: [10, 18, 24, 30], ageDelay: [0, 0, 0, 0], barracksAt: 12,
    raidFrom: 7, pushFrom: 12, raidGap: 130, raidSize: 4, firstPush: 8, pushBase: 12, pushGrow: 5, pushGap: 120,
    counter: 1, moves: 3, builds: 3, prodQ: 2, tcQ: 2, prod: [1, 4, 6, 9, 11], tc2Age: 1, carts: 7,
    towers: [0, 1, 2, 4, 5], castle: true, techPar: 3, rescout: 180, idleChance: 0, floatMul: 1.5, slack: 3, banks: 3, rails: 0,
    elastic: 1, tradeMul: 1.1, armyCap: [12, 34, 62, 100, 140], prodMax: [1, 5, 8, 12, 16], prodQmax: 4, towersX: 2,
    tcs: [1, 2, 3, 4, 4], fwd: 0.55, wallFrom: 12, wallSides: 4, wallTowers: 2, wallRmax: 26, wallChunk: 16, wallKeep: 40, wallBuilders: 1, wallGates2: true,
  },
  nightmare: {
    // (owner 2026-12-17: the hardest level, "no mercy") same rules as everyone, but it thinks twice as often, ages up the
    // moment it can, booms harder, keeps every building busy and pushes with ever bigger waves; rings the town bell when
    // an army it cannot hold is in its base (_bell). Its villagers gather twice as fast (game.js _aiEcoMul). Raid / push
    // timing stays at hard's: earlier raids measured worse (they lost the units). d.lean (gather by real need) is off:
    // with the 2x gathering it lost games it otherwise won (test/ai-1v2.mjs)
    think: 0.5, vill: [20, 38, 56, 72, 88], army: [0.3, 0.6, 0.72, 0.82, 0.92], minArmy: [3, 6, 10, 13, 16],
    ageVill: [10, 17, 23, 28], ageDelay: [0, 0, 0, 0], barracksAt: 11,
    raidFrom: 7, pushFrom: 12, raidGap: 130, raidSize: 4, firstPush: 16, pushBase: 20, pushGrow: 6, pushGap: 120,
    counter: 1, moves: 5, builds: 4, prodQ: 3, tcQ: 3, prod: [1, 7, 11, 15, 18], tc2Age: 1, carts: 9,
    towers: [0, 1, 2, 4, 6], castle: true, techPar: 4, rescout: 120, idleChance: 0, floatMul: 1, slack: 4, banks: 3, rails: 0,
    elastic: 1.8, tradeMul: 1, armyCap: [16, 46, 82, 130, 180], prodMax: [1, 9, 13, 18, 22], prodQmax: 5, towersX: 2,
    tcs: [1, 3, 4, 5, 5], fwd: 0.65, towerLine: [0, 3, 4, 6, 9], lineR: 15, edgeK: 1.4, gunPer: 3, gunMax: 10, wallFrom: 8, wallSides: 4, wallTowers: 2, wallRmax: 26, wallChunk: 16, wallKeep: 40, wallBuilders: 1, wallGates2: true,
  },
};

const RK = ['food', 'wood', 'gold', 'stone'];
const RES_OF = { tree: 'wood', stone: 'stone', gold: 'gold', berries: 'food', deer: 'food' };
const NOMINAL = { food: 0.42, wood: 0.36, gold: 0.32, stone: 0.32 }; // per villager per second, before any history
const TYPE_ROLE = { spearman: 'pike', swordsman: 'inf', heavyinf: 'inf', bayonet: 'pike', guardsman: 'inf', longbow: 'bow', sharpshooter: 'bow', musketeer: 'gun', rifleman: 'gun', archer: 'bow', crossbow: 'bow', lightcav: 'cav', knight: 'cav', cuirassier: 'cav', ram: 'siege', catapult: 'siege', cannon: 'siege', artillery: 'siege' };
const ROLE_UNITS = { pike: ['bayonet', 'spearman'], inf: ['guardsman', 'heavyinf', 'swordsman'], gun: ['rifleman', 'musketeer'], bow: ['sharpshooter', 'longbow', 'crossbow', 'archer'], cav: ['cuirassier', 'knight', 'lightcav'], siege: ['artillery', 'cannon', 'catapult', 'ram'] };
const ROLE_W = [
  { pike: 1 },
  { pike: 0.1, inf: 0.3, bow: 0.32, cav: 0.28 },
  { pike: 0.05, inf: 0.3, bow: 0.3, cav: 0.25, siege: 0.1 },
  { inf: 0.2, gun: 0.3, bow: 0.1, cav: 0.28, siege: 0.12 },
  { inf: 0.1, gun: 0.42, cav: 0.3, siege: 0.18 },
];
const MIL_B = ['barracks', 'archery', 'stable', 'siege', 'factory'];
const SPREAD_B = MIL_B.concat(['blacksmith', 'temple', 'university', 'academy', 'bank', 'storage']);
const ECO_TECHS = ['basket', 'axe', 'plow', 'wheelbarrow', 'pickaxe', 'crop', 'loom', 'breeding', 'caravan', 'saw', 'shaft', 'irrigation', 'handcart', 'banking', 'steam', 'guilds', 'nets', 'assembly', 'coinage',
  // (2026-11-20) the pasture's own line and the later-age eco steps; town-center ones go through _tcTech
  'clover', 'winterfold', 'trawl', 'fertilizer', 'twomansaw', 'blasting', 'weighbridge', 'fodder',
  'thresher', 'steamsaw', 'steampump', 'freightwagon', 'centralbank', 'dairy', 'copper', 'turret'];
const MIL_TECHS = {
  forging: ['infantry', 'cavalry'], ironcast: ['infantry', 'cavalry'], steel: ['infantry', 'cavalry'],
  fletching: ['ranged'], bodkin: ['ranged'], rifling: ['ranged'], corning: ['ranged'],
  scale: ['infantry'], plate: ['infantry'], formation: ['infantry'], drill: ['infantry'],
  barding: ['cavalry'], bloodlines: ['cavalry'], husbandry: ['cavalry'],
  siegecraft: ['siege'], ballistics: ['siege'], explosives: ['siege'], siegeeng: ['siege'],
  guardtower: ['siege'], garrisonart: ['siege'],   // (tower range techs also extend ranged siege reach)
  conscription: ['infantry', 'ranged', 'cavalry', 'siege'],
  // (2026-11-20) later-age steps
  dropforge: ['infantry', 'cavalry'], cartridge: ['ranged'], minieball: ['ranged'], smokeless: ['ranged'],
  buffcoat: ['infantry'], helmet: ['infantry'], forcedmarch: ['infantry'],
  chainbarding: ['cavalry'], cuirass: ['cavalry'], steelcuirass: ['cavalry'], warhorses: ['cavalry'], steelshoes: ['cavalry'],
  guncarriage: ['siege'], steelcarriage: ['siege'],
  mobilization: ['infantry', 'ranged', 'cavalry', 'siege'],
  bayonetdrill: ['infantry'], guardregiment: ['infantry'],   // (2026-11-24) final forms of the spear / sword lines
};
const DEF_TECHS = ['masonry', 'arrowslits', 'guardtower', 'townwatch', 'herbs', 'garrisonart', 'architecture', 'medicine', 'bastion', 'concrete', 'shrapnel', 'casemate', 'hospital'];
const NOT_TYPE = { house: 1, wall: 1, gate: 1, towncenter: 1 };

let BREACH_BUF = null;   // scratch field for _breach (fully rewritten by every sweep; never part of the AI state)
// a push hunting the last enemy remains goes home only after this many seconds without a kill or a hit on a building;
// each hunt point gets the walk there (x1.5) plus HUNT_SLACK s before the next one is picked
const HUNT_GIVEUP = 600, HUNT_SLACK = 25;
function d2(ax, az, bx, bz) { const dx = ax - bx, dz = az - bz; return dx * dx + dz * dz; }
function addCost(acc, cost, m = 1) { if (cost) for (const k in cost) acc[k] = (acc[k] || 0) + (cost[k] || 0) * m; return acc; }
function costSum(c) { let s = 0; if (c) for (const k in c) s += c[k] || 0; return s; }
function qmul() { try { return QUEUE_TIME_MUL || 1.25; } catch (e) { return 1.25; } }
// drop-off camps (owner 2026-11-14: the AI built hundreds of lumber camps): at most this many of each kind
// (lumber / mine), one more on the biggest maps; a lumber camp only beside a real forest, none within CAMP_GAP of another
const CAMP_GAP = 14, CAMP_TREES = 16, CAMP_MINES = 3;
// a building of ours the enemy destroyed: no new foundation within LOST_R tiles of it for LOST_S seconds, nor while
// enemy soldiers are seen near it (owner: a razed farm was put back on the same spot at once)
const LOST_R = 8, LOST_S = 75, LOST_FOE_R = 14;
// controller fields that the generic save skips (references, caches handled separately, identity)
// villagers picked as builders for the placement being set up right now (never left in it between calls). A Set,
// not a flag on the unit: adding and deleting a key on a unit turned it into a slow dictionary-mode object for good.
const AI_BUSY = new Set();
const AI_SKIP = new Set(['game', 'd', 'pid', 'playerId', 'mem', 'vis', 'exp', 'vstamp', '_idx', '_idxDirty', '_bound', '_expLoad', 'dbgInfo', 'debug', '_lostAt', '_vb']);
// scratch grid for merging building sight discs in _vision, all zero between uses (shared: used synchronously)
let VIS_TMP = null;
const visTmp = (n) => (VIS_TMP && VIS_TMP.length === n ? VIS_TMP : (VIS_TMP = new Uint8Array(n)));
const TYPED = { Int8Array, Uint8Array, Uint8ClampedArray, Int16Array, Uint16Array, Int32Array, Uint32Array, Float32Array, Float64Array };
function nowMs() { try { return performance.now(); } catch (e) { return Date.now(); } }

// Kabus (nightmare) = this table with its learned genes on top (src/sim/kabus-brain.js, written by tools/kabus-train.mjs)
export const NIGHTMARE_BASE = DIFF.nightmare;
DIFF.nightmare = applyKabusBrain(NIGHTMARE_BASE);

// (owner 2026-11-30) the game speed (cfg.ecoSpeed) also paces the AI: its waits before an age-up and between raids
// and pushes shrink or grow with the economy, so it keeps up at a fast speed. Normal (1) returns the table as it is.
export function pacedDiff(d, game) {
  const e = game && game.cfg && game.cfg.ecoSpeed;
  if (!(e > 0) || e === 1) return d;
  return Object.assign({}, d, { ageDelay: d.ageDelay.map(x => x / e), raidFrom: d.raidFrom / e, pushFrom: d.pushFrom / e, wallFrom: d.wallFrom / e, raidGap: d.raidGap / e, pushGap: d.pushGap / e });
}
const WALL_T = new Set(['wall', 'gate', 'tower']);   // (anything else on a corner tower's place, e.g. the castle: wall pieces instead)
export class AIController {
  constructor(game, playerId, difficulty) {
    this.game = game;
    this.pid = playerId;
    this.playerId = playerId;
    this.difficulty = DIFF[difficulty] ? difficulty : 'normal';
    this.d = pacedDiff(DIFF[this.difficulty], game);
    this.rs = ((((game && game.cfg && game.cfg.seed) | 0) * 7919 + playerId * 104729 + 17) | 0) || 1;
    this.t = this.rand() * this.d.think;
    this.stats = { thinks: 0, ms: 0, raids: 0, pushes: 0, raidKills: 0 };
    this.errors = {};
    this.mem = new Map();        // enemy id -> what we saw (see _see)
    this.vstamp = 0; this.vis = null; this.exp = null;
    this.groups = [];            // raids and pushes: {kind, ids, initial, phase, tx, tz, targetId, start, kills, razed}
    this.threats = [];           // recent hits on our things
    this.danger = [];            // spots where our villagers died recently
    this.hist = [];              // income history
    this.vinc = { food: 0, wood: 0, gold: 0, stone: 0 }; // what our villagers deposited (events)
    this.assignT = new Map();    // villager id -> time of last reassignment
    this.failPlace = {};
    this.scoutId = null; this.scoutPts = null; this.scoutI = 0; this.nextScout = 0; this.scoutRuns = 0;
    this.nextRaid = this.d.raidFrom * MIN; this.nextPush = this.d.pushFrom * MIN; this.pushN = 0;
    this.lostVil = 0; this.trades = 0;
    this.lost = [];              // own buildings the enemy destroyed: {x, z, t, r} (see _lostNear)
    this._bound = false;
  }

  // (getters, not fields: derived from difficulty, so saves stay as they were)
  get top() { return this.difficulty === 'hard' || this.difficulty === 'nightmare'; }   // (hard-only habits apply to nightmare too)
  get nm() { return this.difficulty === 'nightmare'; }
  // (owner 2026-12-20) Aegis: this Nightmare brain on a human's team, taking orders (src/sim/aegis.js)
  get aegis() { const p = this.game && this.game.players && this.game.players[this.pid]; return !!(p && p.aegis); }
  _aegis(c) { if (this.aegis) aegisThink(this, c); }
  aegisOrder(from, o) { return this.aegis ? aegisOrder(this, from, o) : false; }

  rand() { let t = (this.rs = (this.rs + 0x6D2B79F5) | 0); t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }

  _bind() {
    if (this._bound) return;
    const ev = this.game.events;
    if (!ev || !ev.on) return;
    this._bound = true;
    ev.on('attack', (p) => {
      try {
        if (p && p.attacker && p.target && p.attacker.owner === this.pid && p.target.kind === 'building' && this.foe(p.target.owner)) { this._bldHitT = this.game.time; return; }
        if (!p || !p.target || !p.attacker || p.target.owner !== this.pid || !this.foe(p.attacker.owner)) return;
        const a = p.attacker;
        this.threats.push({ x: p.target.x, z: p.target.z, t: this.game.time, aid: a.id, vil: p.target.type === 'villager' });
        if (this.threats.length > 60) this.threats.splice(0, this.threats.length - 60);
        this._see(a); // whoever hits us is visible to the victim
      } catch (e) { /* ignore */ }
    });
    ev.on('deposit', (p) => {
      try { if (p && p.owner === this.pid && p.unit && p.unit.type === 'villager' && this.vinc[p.res] != null) this.vinc[p.res] += p.amount || 0; } catch (e) { /* ignore */ }
    });
    ev.on('death', (p) => {
      try {
        const e = p && p.e; if (!e) return;
        const k = p.killer;
        if (e.owner === this.pid) {
          if (e.kind === 'building' && k && k.owner >= 0 && this.foe(k.owner)) { (this.lost || (this.lost = [])).push({ x: e.x, z: e.z, t: this.game.time, r: (e.size || 1) / 2 }); if (this.lost.length > 40) this.lost.shift(); }
          if (e.type === 'villager') { this.lostVil++; this.danger.push({ x: e.x, z: e.z, t: this.game.time }); if (this.danger.length > 20) this.danger.shift(); }
          return;
        }
        if (k && k.owner === this.pid) {
          this.mem.delete(e.id);
          for (const gr of this.groups) if (gr.ids.indexOf(k.id) >= 0) { gr.kills++; gr.lastHit = this.game.time; if (e.kind === 'building') gr.razed++; if (gr.kind === 'raid') this.stats.raidKills++; if (gr.targetId === e.id) gr.hitTarget = true; }
        }
      } catch (e2) { /* ignore */ }
    });
  }

  update(dt) {
    this.t -= dt;
    if (this.t > 0) return;
    this.t = this.d.think;
    try { this._bind(); this.think(); } catch (e) { this._err('think', e); }
  }

  // probe-only snapshot of the decision state (enabled with ai.debug = true)
  _dbg(c) {
    const prods = c.blds.filter(b => b.done && MIL_B.includes(b.type));
    const R = {}; for (const k of RK) if (c.reserve[k]) R[k] = Math.round(c.reserve[k]);
    const shop = {}; for (const k of RK) if (c.shop && c.shop[k]) shop[k] = Math.round(c.shop[k]);
    const r = this.safe(() => this.game.canAgeUp(this.pid));
    this.dbgInfo = {
      phase: c.phase, vills: c.vills.length, villCap: c.villCap, mil: c.mil.length, armyT: c.armyTarget, minDef: c.minDef, floatBoost: c.floatBoost || 0, threatened: !!c.threatened,
      prod: prods.length, prodIdle: prods.filter(b => !(b.queue || []).length).length, q: prods.map(b => (b.queue || []).length).join(''),
      tcs: c.tcs.length, tcQ: c.tcs.map(b => (b.queue || []).length).join(''), reserve: R, shop, age: r ? (r.ok ? 'ok' : r.reason) : '-', blocked: (c.blockedBy || []).slice(0, 4).join(','),
      types: c.types ? c.types.size : 0, pendingB: c.pendingB, groups: this.groups.map(g => g.kind[0] + g.ids.length + g.phase[0]).join(' '),
      techs: c.me.techs.size, pending: (c.me.pending || []).length, extra: c.dbgExtra || '',
    };
  }

  _err(step, e) { if (!this.errors[step]) this.errors[step] = String(e && e.stack ? e.stack.split('\n').slice(0, 3).join(' | ') : e); }

  // ---------- helpers ----------
  me() { return this.game.players[this.pid]; }
  alive(id) { const e = id != null ? this.game.getEntity(id) : null; return e && !e.dead ? e : null; }
  // an enemy entity we may act on: a building we remember (a human can click its ghost), or a unit we see now
  // team-aware hostility: allies (same team) are never targets, never remembered as threats
  foe(owner) { const g = this.game; if (!(owner >= 0) || owner === this.pid) return false; return typeof g.isEnemy === 'function' ? g.isEnemy(this.pid, owner) : true; }
  seenEnt(id) { const e = this.alive(id); if (!e || !this.foe(e.owner)) return e; if (e.kind === 'building' && !this.astra) return this.mem.has(id) ? e : null; return this.visible(e.x, e.z) ? e : null; }
  safe(fn) { try { return fn(); } catch (e) { return null; } }
  unlocked(kind, id) { return !!this.safe(() => this.game.isUnlocked(this.pid, kind, id)); }
  isMil(u) { const d = UNITS[u.type]; return !!d && d.cls !== 'civil' && d.cls !== 'train' && u.type !== 'healer' && !d.naval && !u.aboard && !u.train; }   // (healers: see _healers)
  countB(c, type, onlyDone) { let n = 0; for (const b of c.blds) if (b.type === type && (!onlyDone || b.done)) n++; return n; }
  minutes() { return this.game.time / MIN; }
  enemyPlayers() { return this.game.players.filter(p => this.foe(p.id) && !p.defeated); }
  tile(x, z) { const N = this.game.map.size; return Math.min(N - 1, Math.max(0, z | 0)) * N + Math.min(N - 1, Math.max(0, x | 0)); }
  visible(x, z) { return !!this.vis && this.vis[this.tile(x, z)] === this.vstamp; }
  explored(x, z) { return !!this.exp && this.exp[this.tile(x, z)] === 1; }

  think() {
    const g = this.game, me = this.me();
    if (!me || me.defeated || g.over) return;
    const t0 = nowMs();
    const c = this._ctx();
    const steps = this.astra
      ? ['_vision', '_income', '_plan', '_economy', '_spend', '_walls', 'camps', 'market', '_railAI', '_scout', '_defend', '_astraCommand', '_poolTidy', '_healers']
      : ['_vision', '_income', '_plan', '_economy', '_spend', '_walls', 'camps', 'market', '_navAI', '_ferryAI', '_railAI', '_scout', '_defend', '_aegis', '_groupsUpdate', '_raidPlanner', '_pushPlanner', '_poolTidy', '_healers'];
    for (const s of steps) { try { this[s](c); } catch (e) { this._err(s, e); } }
    if (this.debug) { try { this._dbg(c); } catch (e) { this._err('dbg', e); } }
    this.stats.thinks++; this.stats.ms += nowMs() - t0;
  }

  _ctx() {
    const g = this.game, me = this.me();
    const units = g.unitsOf(this.pid);
    const blds = g.buildingsOf(this.pid);
    // (villagers on their way into a shelter after the town bell are not the economy's to reassign)
    const vills = units.filter(u => u.type === 'villager' && !u.aboard && !u.garrisoned && !(u.order && u.order.bell));
    const mil = units.filter(u => this.isMil(u));
    const tcs = blds.filter(b => b.type === 'towncenter');
    const tc = tcs.find(b => b.done) || tcs[0] || null;
    const home = tc ? { x: tc.x, z: tc.z } : (blds[0] ? { x: blds[0].x, z: blds[0].z } : { x: me.startX, z: me.startZ });
    const inGroup = new Set(); for (const gr of this.groups) for (const id of gr.ids) inGroup.add(id);
    if (this.ferry) for (const id of this.ferry.ids) inGroup.add(id);   // (soldiers boarding / aboard the AI's transport)
    // (land: the piece of land home stands on, 0 on a map in one piece; soldiers on another one are not at hand: _strays)
    const land = g.landAt(home.x, home.z), away = u => { const a = land && g.landAt(u.x, u.z); return !!a && a !== land; };
    const pool = mil.filter(u => !inGroup.has(u.id) && u.id !== this.scoutId && !away(u));
    const c = { g, me, units, blds, vills, mil, tcs, tc, home, land, inGroup, pool, reserve: { food: 0, wood: 0, gold: 0, stone: 0 }, placed: 0 };
    // direction to the enemy (known base, else the map centre)
    const eb = this.enemyBase();
    const N = g.map.size, tx = eb ? eb.x : N / 2, tz = eb ? eb.z : N / 2;
    const L = dhypot(tx - home.x, tz - home.z) || 1;
    c.edir = { x: (tx - home.x) / L, z: (tz - home.z) / L };
    c.rally = this._freeish(home.x + c.edir.x * 8, home.z + c.edir.z * 8);
    return c;
  }
  _freeish(x, z) { const N = this.game.map.size; return { x: Math.min(N - 3, Math.max(3, x)), z: Math.min(N - 3, Math.max(3, z)) }; }

  // ---------- vision: explored grid + memory of seen enemy things ----------
  _vision(c) {
    const g = this.game, N = g.map.size;
    if (!this.vis || this.vis.length !== N * N) this.vis = new Int32Array(N * N);
    if (!this.exp || this.exp.length !== N * N) { this.exp = new Uint8Array(N * N); if (this._expLoad) { this._applyExp(this._expLoad); this._expLoad = null; } }
    const st = ++this.vstamp, vis = this.vis, exp = this.exp;
    // (the same sight as the fog: soldiers see past the longest weapon range, an unfinished foundation sees nothing)
    const span = (a, b) => { vis.fill(st, a, b); exp.fill(1, a, b); };
    const vb = this._vb || (this._vb = { k: [], sp: null });
    const bounds = vb.bounds || (vb.bounds = new Int32Array(2 * N));
    bounds.fill(-1);
    // Unit discs emit single-row spans with an exclusive end. Building spans may cross rows.
    const unitSpan = (a, b) => { if (!rowCovered(bounds, N, (a / N) | 0, a, b - 1)) span(a, b); };
    for (const u of c.units) if (!u.aboard && !u.garrisoned) forDisc(N, u.x, u.z, unitLos(u.type, c.me), unitSpan);
    // own finished buildings (2026-12-01, lag with many buildings: every think stamped one disc per wall piece): their
    // discs merged into row spans, made again only when the list of (position, sight) changes - the same tiles get the
    // same marks (stamping is order-free: every span writes the same two values)
    let n = 0, same = !!vb.sp;
    for (const b of c.blds) if (b.done) {
      const r = buildingLos(b, c.me), k = vb.k;
      if (k[n] !== b.x || k[n + 1] !== b.z || k[n + 2] !== r) { same = false; k[n] = b.x; k[n + 1] = b.z; k[n + 2] = r; }
      n += 3;
    }
    if (vb.k.length !== n) { same = false; vb.k.length = n; }
    if (!same) {
      const tmp = visTmp(N * N), k = vb.k; let lo = N * N, hi = 0;
      const mark = (a, b) => { tmp.fill(1, a, b); if (a < lo) lo = a; if (b > hi) hi = b; };
      for (let i = 0; i < n; i += 3) forDisc(N, k[i], k[i + 1], k[i + 2], mark);
      const sp = [];
      for (let i = lo; i < hi;) { if (!tmp[i]) { i++; continue; } const s = i; while (i < hi && tmp[i]) i++; sp.push(s, i); }
      if (hi > lo) tmp.fill(0, lo, hi);
      vb.sp = Int32Array.from(sp);
    }
    for (let i = 0, sp = vb.sp; i < sp.length; i += 2) span(sp[i], sp[i + 1]);
    for (const u of g.units) {
      if (u.dead || !this.foe(u.owner) || u.aboard || u.garrisoned || u.train) continue;
      if (vis[this.tile(u.x, u.z)] === st) this._see(u);
    }
    for (const b of g.buildings) {
      if (b.dead || !this.foe(b.owner)) continue;
      if (vis[this.tile(b.x, b.z)] === st) this._see(b);
    }
    const now = g.time;
    { // coarse 12x12 cells: when did we last see the middle of each (for hunting the last enemy remains)
      const CS = 12, CN = Math.ceil(N / CS);
      if (!this.cellSeen || this.cellSeen.length !== CN * CN) this.cellSeen = new Float32Array(CN * CN).fill(-1e4);
      for (let cz = 0; cz < CN; cz++) for (let cx = 0; cx < CN; cx++) { const x = Math.min(N - 1, cx * CS + CS / 2) | 0, z = Math.min(N - 1, cz * CS + CS / 2) | 0; if (vis[z * N + x] === st) this.cellSeen[cz * CN + cx] = now; }
    }
    for (const [id, m] of this.mem) {
      if (m.st === st) continue;
      if (m.kind === 'building') { if (vis[this.tile(m.x, m.z)] === st) this.mem.delete(id); }
      else if (now - m.t > 240) this.mem.delete(id);
      else if (vis[this.tile(m.x, m.z)] === st) m.gone = true;
    }
  }
  _see(e) {
    const ud = e.kind === 'unit' ? UNITS[e.type] : null;
    let m = this.mem.get(e.id);
    if (!m) { m = { id: e.id, kind: e.kind, type: e.type, owner: e.owner }; this.mem.set(e.id, m); }
    m.x = e.x; m.z = e.z; m.t = this.game.time; m.st = this.vstamp; m.hp = e.hp; m.maxHp = e.maxHp; m.gone = false;
    if (e.kind === 'building') { m.done = !!e.done; m.size = e.size; }
    else { m.cls = ud ? ud.cls : 'civil'; m.mil = !!ud && ud.cls !== 'civil' && ud.atk > 0; m.naval = !!e.naval; }
  }
  // Deterministic war-target selection among ALL living enemies (nearest / weakest mix, not biased to player 0).
  // Returns the chosen enemy owner id (or null if no enemy buildings are in memory yet).
  _warTarget() {
    const g = this.game, now = g.time, me = this.me();
    const hx = this._homeX != null ? this._homeX : me.startX, hz = this._homeZ != null ? this._homeZ : me.startZ;
    const byOwner = new Map();
    for (const m of this.mem.values()) {
      const o = m.owner;
      if (!this.foe(o)) continue;
      const p = g.players[o];
      if (!p || p.defeated || p.spectator) continue;
      let s = byOwner.get(o);
      if (!s) { s = { owner: o, tc: null, tcD: Infinity, bx: 0, bz: 0, bn: 0, strength: 0 }; byOwner.set(o, s); }
      if (m.kind === 'building') {
        if (m.type === 'towncenter') {
          const dd = d2(m.x, m.z, hx, hz);
          if (dd < s.tcD) { s.tcD = dd; s.tc = m; }
        }
        if (m.type !== 'wall' && m.type !== 'rail') { s.bx += m.x; s.bz += m.z; s.bn++; }
        if (m.type === 'tower') s.strength += 6;
        else if (m.type === 'castle') s.strength += 16;
        else if (m.type !== 'wall' && m.type !== 'rail' && m.type !== 'house') s.strength += 1.5;
      } else if (m.kind === 'unit' && m.mil && !m.gone && now - m.t < 180) {
        s.strength += 3;
      }
    }
    const cands = [];
    for (const s of byOwner.values()) if (s.tc || s.bn > 0) cands.push(s);
    if (!cands.length) { this.warTarget = null; return null; }
    if (cands.length === 1) { this.warTarget = cands[0].owner; return this.warTarget; }
    // Keep the current war target for ~45 s while it is still alive and known, to avoid oscillating.
    if (this.warTarget != null && now - (this.warT || -999) < 45 && cands.some(s => s.owner === this.warTarget)) {
      return this.warTarget;
    }
    let best = null, bestSc = Infinity;
    for (const s of cands) {
      const x = s.tc ? s.tc.x : s.bx / s.bn, z = s.tc ? s.tc.z : s.bz / s.bn;
      const dist = Math.sqrt(d2(x, z, hx, hz));
      // Deterministic spread so equidistant AIs in FFA do not all tie-break onto player 0.
      const spread = (((this.pid * 7 + s.owner * 13 + ((g.cfg && g.cfg.seed) | 0)) & 0x7fffffff) % 11) * 1.4;
      const sticky = s.owner === this.warTarget ? -15 : 0;
      const sc = dist + s.strength * 1.4 + spread + sticky;
      if (sc < bestSc || (sc === bestSc && best && s.owner > best.owner)) { bestSc = sc; best = s; }
    }
    this.warTarget = best.owner;
    this.warT = now;
    return this.warTarget;
  }
  enemyBase() {
    const wt = this._warTarget();
    let best = null, bd = Infinity;
    const me = this.me();
    const hx = this._homeX != null ? this._homeX : me.startX, hz = this._homeZ != null ? this._homeZ : me.startZ;
    for (const m of this.mem.values()) {
      if (m.kind === 'building' && m.type === 'towncenter' && (wt == null || m.owner === wt)) {
        const dd = d2(m.x, m.z, hx, hz);
        if (dd < bd) { bd = dd; best = m; }
      }
    }
    if (best) return { x: best.x, z: best.z, tc: best };
    let n = 0, sx = 0, sz = 0;
    for (const m of this.mem.values()) if (m.kind === 'building' && m.type !== 'wall' && m.type !== 'rail' && (wt == null || m.owner === wt)) { n++; sx += m.x; sz += m.z; }
    if (n) return { x: sx / n, z: sz / n, tc: null };
    for (const m of this.mem.values()) if (m.kind === 'building' && m.type !== 'wall' && m.type !== 'rail') { n++; sx += m.x; sz += m.z; }
    return n ? { x: sx / n, z: sz / n, tc: null } : null;
  }
  enemyArmySeen(window = 150, near = null, r = 0) {
    const now = this.game.time, cls = { infantry: 0, ranged: 0, cavalry: 0, siege: 0 }; let n = 0;
    for (const m of this.mem.values()) if (m.kind === 'unit' && m.mil && !m.naval && now - m.t < window && cls[m.cls] != null && (!near || d2(m.x, m.z, near.x, near.z) < r * r)) { cls[m.cls]++; n++; }
    let towers = 0; for (const m of this.mem.values()) if (m.kind === 'building' && (m.type === 'tower' || m.type === 'castle')) towers++;
    return { cls, n, towers };
  }

  // ---------- income: real per-villager rates and passive income over the last ~60 s ----------
  _income(c) {
    const g = this.game, now = g.time, gat = c.me.stats.gathered;
    const work = this._workers(c);
    c.work = work;
    // worker-seconds per resource, so the per-villager rate is not skewed by recent reassignments
    const last = this.hist[this.hist.length - 1];
    const ws = last ? { ...last.w } : { food: 0, wood: 0, gold: 0, stone: 0 };
    if (last) { const step = now - last.t; for (const r of RK) ws[r] += (last.n ? last.n[r] : 0) * step; }
    this.hist.push({ t: now, g: { ...gat }, v: { ...this.vinc }, w: ws, n: { ...work.cnt } });
    while (this.hist.length > 2 && now - this.hist[1].t > 60) this.hist.shift();
    const h0 = this.hist[0], dt = now - h0.t;
    c.rate = {}; c.passive = {}; c.income = {};
    for (const r of RK) {
      let rate = NOMINAL[r], passive = 0, inc = 0;
      if (dt >= 20) {
        const vin = (this.vinc[r] - h0.v[r]), all = ((gat[r] || 0) - (h0.g[r] || 0)) / dt;
        inc = all; passive = Math.max(0, all - vin / dt);
        const wsec = ws[r] - (h0.w ? h0.w[r] : 0);
        if (wsec >= 40) rate = Math.min(1.6, Math.max(0.12, vin / wsec));
      }
      c.rate[r] = rate; c.passive[r] = passive; c.income[r] = inc;
    }
  }

  // villagers by job
  _workers(c) {
    const cnt = { food: 0, wood: 0, gold: 0, stone: 0 }, list = { food: [], wood: [], gold: [], stone: [] }, idle = [], users = new Map();
    let build = 0;
    for (const v of c.vills) {
      if (v.id === this.scoutId) continue;
      let o = v.order;
      if (o && o.type === 'move' && v.queue && v.queue[0]) o = v.queue[0]; // fled to the TC, resumes afterwards
      if (!o) { idle.push(v); continue; }
      if (o.type === 'gather' || o.type === 'return') {
        let r = o.res;
        if (o.type === 'return' && o.resume) { r = o.resume.res; if (o.resume.targetId != null) users.set(o.resume.targetId, (users.get(o.resume.targetId) || 0) + 1); }
        if (o.type === 'gather' && o.targetId != null) users.set(o.targetId, (users.get(o.targetId) || 0) + 1);
        if (cnt[r] != null) { cnt[r]++; list[r].push(v); }
      } else if (o.type === 'build') { build++; if (o.targetId != null) users.set(o.targetId, (users.get(o.targetId) || 0) + 1); }
      else if (o.type === 'move' && !v.queue.length) { /* walking somewhere, becomes idle soon */ }
    }
    return { cnt, list, idle, users, build };
  }

  // ---------- planning: phase, targets and the 2-minute shopping list ----------
  villTargetFor(age) { const a = Math.min(4, age); return Math.max(this.d.vill[a], a < 4 ? this.d.ageVill[a] + 3 : 0); }
  _plan(c) {
    const g = this.game, me = c.me, d = this.d, age = me.age;
    this._homeX = c.home.x; this._homeZ = c.home.z;
    c.age = age;
    c.researching = c.tcs.some(b => (b.queue || []).some(q => q.kind === 'age'));
    const enemyAge = Math.max(0, ...this.enemyPlayers().map(p => p.age || 0)); // age-ups are announced to everyone
    c.behind = enemyAge > age;
    const types = new Set(), typesDone = new Set();
    for (const b of c.blds) if (!NOT_TYPE[b.type]) { types.add(b.type); if (b.done) typesDone.add(b.type); }
    c.types = types; c.typesDone = typesDone;
    const next = AGES[age + 1];
    c.reqMissing = next && next.reqTypes ? next.reqTypes.filter(t => !typesDone.has(t)) : [];
    c.typesMissing = next ? Math.max(0, (next.reqBuildings || 0) - types.size, c.reqMissing.filter(t => !types.has(t)).length) : 0;
    c.villTarget = this.villTargetFor(c.researching ? age + 1 : age);
    const effTarget = Math.round(c.villTarget * (c.behind ? 0.8 : 1));
    const min = this.minutes();
    if (age >= 4) c.phase = 'final';
    else if (c.researching) c.phase = 'research';
    else {
      // age up at the first sensible moment: the required building types exist and a small working
      // economy (ageVill) is in place. Villager production and a minimum defence continue alongside.
      // (the minimum stay in an age: start saving only in its last minute, so the economy keeps growing until then)
      const ready = c.typesMissing === 0 && !c.reqMissing.length && c.vills.length >= d.ageVill[age] && !(g.ageWait && g.ageWait(this.pid) > 60);
      // under attack, or the enemy army we saw clearly outnumbers ours: defence first, the age-up waits
      const eaN = this.enemyArmySeen(90, c.home, 40).n; // enemy soldiers seen near our base recently
      c.threatened = !!this._baseThreat || (eaN >= 4 && eaN > c.mil.length * 1.3);
      c.phase = ready && !c.threatened ? 'save' : 'grow';
      c.ready = ready;
    }
    c.villCap = c.phase === 'final' ? d.vill[4] : (c.phase === 'save' || c.ready) ? c.villTarget + d.slack : c.villTarget;
    // army target grows with the economy, and with what we saw of the enemy army
    const ea = this.enemyArmySeen();
    c.enemySeen = ea;
    // minimum standing defence: base value, more if the enemy is a full age ahead, sized to what we saw
    // of its army recently and to recent attacks on our base
    const recentHits = this.threats.filter(t => g.time - t.t < 60).length;
    c.minDef = Math.max(d.minArmy[age] + (c.behind ? 2 : 0), Math.round(this.enemyArmySeen(90).n * (0.6 + 0.4 * d.counter)), recentHits ? d.minArmy[age] + 3 : 0);
    let at = Math.max(c.minDef, Math.round(c.vills.length * d.army[age]));
    if (ea.n > at * 0.8) at = Math.max(at, Math.round(ea.n * (0.9 + 0.3 * d.counter)));
    if (d.capArmy) at = Math.min(at, Math.max(c.minDef, d.armyCap[age]));   // (easy: never out-builds its cap to match the player)
    if (this._baseThreat) at += 4;
    c.roleW = this._roleWeights(c);
    // elastic spending: resources floating above ~1.5x the last 2-minute shopping list are turned into
    // more soldiers (army target), more production buildings and deeper queues (c.surge), all techs,
    // towers / castle (stone) and market trades. Not during the age-up saving, which has priority.
    const ps = this._prevShop;
    c.surplus = 0; c.surge = false; c.floatBoost = 0;
    if (ps && c.phase !== 'save') {
      let fl = 0;
      for (const r of RK) fl += Math.max(0, (me.res[r] || 0) - (ps[r] || 0) * d.floatMul - (r === 'stone' ? 250 : 120)) * (r === 'stone' ? 0.3 : 1);
      c.surplus = fl;
      c.surge = fl > 500 && age >= 1;
      const uc = Math.max(60, costSum(this._avgUnitCost(c)));
      const capA = d.armyCap[age];
      const want = Math.min(capA, c.mil.length + Math.floor(fl * d.elastic / uc));
      if (want > at) { c.floatBoost = want - at; at = want; }
    }
    // the first age-up has priority over soldiers beyond the minimum defence (unless threatened)
    if (age === 0 && !c.threatened && !this._baseThreat) at = Math.min(at, c.minDef);
    c.armyTarget = d.ecoOnly ? 0 : at;
    c.plan = this._buildPlan(c);
    c.farmNeed = this._farmNeed(c);
    // shopping list for the next ~2 minutes
    const H = 120, s = { food: 0, wood: 0, gold: 0, stone: 0 };
    const tcsDone = c.tcs.filter(b => b.done).length;
    const vNeed = Math.max(0, c.villCap - c.vills.length);
    if (vNeed) addCost(s, UNITS.villager.cost, Math.min(vNeed, Math.max(1, tcsDone - (c.researching ? 1 : 0)) * H / (UNITS.villager.time * qmul())));
    if (next && !c.researching) addCost(s, next.cost, c.phase === 'save' ? 1 : 0.45 + 0.55 * Math.min(1, c.vills.length / Math.max(1, effTarget)));
    if (!c.tcs.length) addCost(s, BUILDINGS.towncenter.cost);
    for (const p of c.plan.slice(0, 3)) addCost(s, BUILDINGS[p.type].cost);
    if (age === 0 && !this.countB(c, 'barracks')) addCost(s, BUILDINGS.barracks.cost);
    if (age === 0 && !this.countB(c, 'lumbercamp')) addCost(s, BUILDINGS.lumbercamp.cost);
    // farms: the ones needed now, and the ones needed soon when the wild food runs low
    const wildLeft = this._wildLeft || 0, foodW = c.work ? c.work.cnt.food : 0;
    const soon = wildLeft < foodW * 60 ? Math.max(0, Math.ceil(foodW / FARM_SLOTS) - c.blds.filter(b => b.type === 'farm' || b.type === 'pasture').length) : 0;
    addCost(s, BUILDINGS[this.unlocked('building', 'farm') ? 'farm' : 'pasture'].cost, Math.min(5, Math.max(c.farmNeed, soon)));
    if (age >= 2 && d.castle && !this.countB(c, 'castle')) addCost(s, BUILDINGS.castle.cost, c.researching || age >= 3 ? 0.5 : 0.2);
    // army: what is missing, at least a steady trickle from the production buildings (losses, growth)
    const def = Math.max(0, c.armyTarget - c.mil.length);
    const prodN = c.blds.filter(b => b.done && MIL_B.includes(b.type)).length;
    const cap = Math.max(1, prodN) * H / (24 * qmul());
    const flow = age >= 1 ? prodN * H / (24 * qmul()) * 0.4 : 0;
    addCost(s, this._avgUnitCost(c), Math.max(Math.min(def, cap), flow));
    const nt = this._nextEcoTech(c, true); if (nt) addCost(s, TECHS[nt.tech].cost);
    if (age >= 2) addCost(s, { gold: 150 }); // steady military / tech gold demand from the middle ages on
    if (this.wall && this.wallLeft) addCost(s, { stone: Math.min(110, this.wallLeft) }); // the rest of the town wall
    if (this.ag && this.ag.tw && this.ag.tw.id == null) addCost(s, BUILDINGS.tower.cost, 1.5); // (Aegis: the tower its captain asked for)
    c.shop = s; this._prevShop = s;
    if (this.astra) planAstra(this, c);
    else if (this.nm && this.strategy) planOperation(this, c);
  }

  _astraCommand(c) { commandAstra(this, c); }

  _roleWeights(c) {
    const age = c.age, w = { ...ROLE_W[age] }, k = this.d.counter, e = c.enemySeen;
    if (e.n >= 3) {
      const sh = {}; for (const cl in e.cls) sh[cl] = e.cls[cl] / e.n;
      if (age <= 2) w.pike = (w.pike || 0) + 0.6 * sh.cavalry * k; else w.gun = (w.gun || 0) + 0.45 * sh.cavalry * k;
      if (age >= 1) { if (age <= 2) w.bow = (w.bow || 0) + 0.45 * sh.infantry * k; else w.gun = (w.gun || 0) + 0.35 * sh.infantry * k; }
      if (age >= 1) { w.cav = (w.cav || 0) + 0.45 * sh.ranged * k + 0.4 * sh.siege * k; w.inf = (w.inf || 0) + 0.15 * sh.ranged * k; }
    }
    if (age >= 2 && e.towers) w.siege = (w.siege || 0) + 0.16 * k * Math.min(1.5, e.towers / 2);
    // (nightmare) a base full of towers is a job for cannons: they outrange every tower, so it brings a real siege train
    if (this.nm && age >= 2 && e.towers >= 4) w.siege = (w.siege || 0) + 0.05 * k * Math.min(12, e.towers);
    let tot = 0; for (const r in w) tot += w[r];
    for (const r in w) w[r] /= tot || 1;
    return w;
  }
  _avgUnitCost(c) {
    const out = {};
    for (const r in c.roleW) { const u = this._bestUnitOfRole(r, null); if (u) addCost(out, UNITS[u].cost, c.roleW[r]); }
    return out;
  }
  _bestUnitOfRole(role, b) {
    const list = ROLE_UNITS[role] || [];
    const def = b ? BUILDINGS[b.type] : null;
    for (const u of list) { if (def && !def.trains.includes(u)) continue; if (this.unlocked('unit', u)) return u; }
    return null;
  }

  // (Nemesis, d.greedSafe - owner 2026-12-18 "dengeli gitmesi lazım": uncapped it built 20 town centers and lost its army
  // to 3 Normal AIs) greed past the base plan only while its army is at least greedSafe x the enemy army it has seen in
  // the last 3 minutes and nothing is in its base
  _greedOk(c) {
    const k = this.d.greedSafe; if (!k) return true;
    if (this._baseThreat) return false;
    const now = this.game.time, pw = t => { const u = UNITS[t]; return u ? costSum(u.cost) : 60; };
    let mine = 0; for (const u of c.mil) mine += pw(u.type);
    let theirs = 0; for (const m of this.mem.values()) if (m.kind === 'unit' && m.mil && !m.naval && !m.gone && now - m.t < 180) theirs += pw(m.type);
    return mine >= theirs * k;
  }
  // what to build next (production + age buildings), in priority order
  _buildPlan(c) {
    const d = this.d, age = c.age, out = [], vn = c.vills.length;
    const cnt = t => this.countB(c, t);
    const want = (type, n, ess) => { if (cnt(type) < n && BUILDINGS[type] && this.unlocked('building', type)) out.push({ type, ess: !!ess }); };
    if (d.ecoOnly) { // floor probe: economy + market + second town center only
      if (age >= 1) want('market', 1, true);
      if (age >= d.tc2Age && vn >= 18) want('towncenter', 2);
      if (age >= 2) want('storage', 1);
      return out;
    }
    if (vn >= d.barracksAt || this._baseThreat || age >= 1) want('barracks', 1, true);
    if (age >= 1) { want('archery', 1, true); want('stable', 1, true); want('blacksmith', 1); want('market', 1, true); }
    // (players 2026-11-19: "the AI stays in a few squares, 5 buildings"): more town centers as it grows, each on a new field
    // (Nemesis, d.tcNoCap - owner 2026-12-18 "niye sınır koyuyorsun": no cap per age, like a player it keeps adding town
    // centers - one per tcPer villagers, from tc2Vill villagers on - beside new fields or, with none left, next to home)
    const greed = this._greedOk(c);
    const tcCap = d.tcNoCap ? (greed ? Infinity : Math.max(2, c.tcs.length)) : Math.round((d.tcs[age] || 2) * (d.tcK || 1));
    if (age >= d.tc2Age && vn >= (d.tc2Vill || 18)) want('towncenter', Math.max(2, Math.min(tcCap, 1 + Math.floor((vn - 6) / (d.tcPer || 12)))));
    if (age >= 2) { want('siege', 1, true); want('university', 1); }
    if (age >= 3) { want('academy', 1); want('bank', 1); }
    if (age >= 4) want('factory', 1, true);
    if (age >= 2 && cnt('storage') < 1) want('storage', 1);
    const prod = MIL_B.reduce((s, t) => s + cnt(t), 0);
    // floating resources and every production building busy: one more, up to a cap that grows with the age
    const prodB = c.blds.filter(b => b.done && MIL_B.includes(b.type));
    const busy = prodB.length > 0 && prodB.filter(b => !(b.queue || []).length).length <= Math.floor(prodB.length / 4);
    // (Nemesis, d.prodNoCap - owner 2026-12-18 "50 tane ahır kuruyor": while money floats and every one is busy it keeps
    // adding production buildings, no cap per age)
    const prodWant = c.surge && busy ? Math.min(d.prodNoCap && greed ? Infinity : d.prodMax[age], prod + 1) : d.prod[age];
    if (prod < prodWant) {
      const rot0 = age >= 4 ? ['factory', 'barracks', 'stable', 'archery', 'siege', 'barracks', 'stable', 'factory'] : age >= 2 ? ['barracks', 'stable', 'archery', 'siege', 'barracks', 'stable'] : ['barracks', 'archery', 'stable', 'barracks'];
      const rot = rot0.concat(rot0);
      const have = {}; for (const t of rot) have[t] = cnt(t);
      for (const t of rot) { if (have[t] > 0) { have[t]--; continue; } if (this.unlocked('building', t) && !out.some(p => p.type === t)) { out.push({ type: t, ess: false, extra: true }); break; } }
    }
    if (age >= 3) want('bank', Math.min(3, d.banks));
    return out;
  }

  // how many more farm / pasture plots food needs
  _farmNeed(c) {
    // (a big farm feeds 8 farmers, a pasture 2; a farm of an older save counts as 2)
    const room = c.blds.reduce((n, b) => n + (b.type === 'farm' ? (b.farm && b.farm.plots ? FARM_SLOTS : 2) : b.type === 'pasture' ? 2 : 0), 0);
    const wild = this._wildFood(c);
    c.wildCap = wild.cap;
    const foodT = c.foodTarget != null ? c.foodTarget : Math.round(c.vills.length * 0.45);
    const short = foodT - wild.cap - room;
    return short > 0 ? Math.ceil(short / FARM_SLOTS) : 0;
  }
  _wildFood(c) {
    const g = this.game; let bushes = 0, amount = 0, deer = 0;
    const drops = c.blds.filter(b => b.done && BUILDINGS[b.type].dropoff && BUILDINGS[b.type].dropoff.includes('food'));
    const idx = this._resIndex(c);
    for (const e of idx.berries) { if (e.dead || e.amount < 15) continue; if (!drops.some(b => d2(b.x, b.z, e.x, e.z) < 12 * 12)) continue; bushes++; amount += e.amount; }
    for (const e of idx.deer) { if (e.dead || e.amount < 15) continue; if (d2(e.x, e.z, c.home.x, c.home.z) < 15 * 15) deer++; }
    const cap = Math.min(8, Math.round(bushes * 1.5)) + Math.min(3, deer);
    this._wildLeft = amount + deer * 100;
    return { cap: amount + deer * 100 < 120 ? 0 : cap, bushes, deer };
  }

  // known (explored) resources, refreshed every few seconds
  // (island maps) u can do nothing at (e.x, e.z): it is on another piece of land, out of weapon reach from ours
  _overSea(u, e) {
    const g = this.game, a = g.landAt(u.x, u.z);
    return !!a && !g.landNear(a, e.x, e.z, (e.size || 1) / 2 + (UNITS[u.type].range > 0 ? effectiveRange('unit', u.type, this.me()) * 0.8 : 1));
  }
  _resIndex(c) {
    const g = this.game;
    if (this._idx && g.time - this._idx.t < 6 && !this._idxDirty) return this._idx;
    const idx = { t: g.time, tree: [], stone: [], gold: [], berries: [], deer: [] };
    const hx = c.home.x, hz = c.home.z, R2 = 70 * 70;
    for (const e of g.entities.values()) {
      if (e.kind !== 'resource' || e.dead || !(e.amount > 0) || !idx[e.type]) continue;
      if (!this.explored(e.x, e.z) || d2(e.x, e.z, hx, hz) > R2 || (c.land && g.landAt(e.x, e.z) !== c.land)) continue;
      idx[e.type].push(e);
    }
    // distance of each candidate to our nearest drop-off of its kind
    const drops = { wood: [], stone: [], gold: [] };
    for (const b of c.blds) { const dd = BUILDINGS[b.type].dropoff; if (!dd || !b.done) continue; for (const r of ['wood', 'stone', 'gold']) if (dd.includes(r)) drops[r].push(b); }
    for (const type of ['tree', 'stone', 'gold']) {
      const r = RES_OF[type], ds = drops[r];
      for (const e of idx[type]) { let m = Infinity; for (const b of ds) { const dd = Math.sqrt(d2(b.x, b.z, e.x, e.z)) - b.size / 2; if (dd < m) m = dd; } e._dd = Number.isFinite(m) ? m : Math.sqrt(d2(e.x, e.z, hx, hz)) + 10; }
      idx[type].sort((a, b) => a._dd - b._dd);
      if (idx[type].length > 120) idx[type].length = 120;
    }
    this._idx = idx; this._idxDirty = false;
    return idx;
  }
  _unsafe(x, z) {
    const now = this.game.time;
    for (const dz of this.danger) if (now - dz.t < 70 && d2(dz.x, dz.z, x, z) < 8 * 8) return true;
    for (const m of this.mem.values()) {
      if (m.kind === 'building') { if ((m.type === 'tower' || m.type === 'castle' || m.type === 'towncenter') && d2(m.x, m.z, x, z) < 12 * 12) return true; if (d2(m.x, m.z, x, z) < 7 * 7) return true; }
    }
    return false;
  }

  // a spot within LOST_R of a building of ours the enemy razed less than LOST_S s ago, or while enemy soldiers are
  // seen near that ruin: no new foundation there (pad: half the new building's size). Old entries are dropped.
  _lostNear(x, z, pad = 0) {
    const L = this.lost; if (!L || !L.length) return false;
    const now = this.game.time;
    if (this._lostAt !== now) {   // (the ruins still in force, worked out once per think: findSpot asks for every candidate)
      this._lostAt = now;
      for (let i = L.length - 1; i >= 0; i--) {
        const e = L[i]; if (now - e.t < LOST_S) continue;
        let foes = false;
        for (const m of this.mem.values()) if (m.kind === 'unit' && m.mil && !m.gone && now - m.t < 8 && d2(m.x, m.z, e.x, e.z) < LOST_FOE_R * LOST_FOE_R) { foes = true; break; }
        if (!foes) L.splice(i, 1);
      }
    }
    for (const e of L) { const r = LOST_R + pad + (e.r || 0); if (d2(e.x, e.z, x, z) < r * r) return true; }
    return false;
  }

  // ---------- economy: villager allocation driven by the shopping list ----------
  _economy(c) {
    const g = this.game, d = this.d, me = c.me, work = c.work || this._workers(c);
    // target split: missing amount over the horizon, minus passive income, divided by per-villager rate
    const H = 120, s = c.shop, need = {};
    let tot = 0;
    for (const r of RK) {
      // (d.lean, nightmare) a stock already above the shopping list counts against its need, so nobody keeps
      // gathering a resource that is piling up while another one blocks the next building
      const short = d.lean ? (s[r] || 0) * 0.15 + (s[r] || 0) - (me.res[r] || 0) * 1.3 : Math.max((s[r] || 0) * 0.3, (s[r] || 0) - (me.res[r] || 0));
      // saving for the age: what the age-up still lacks should arrive within ~60 s
      const ageLack = c.phase === 'save' && AGES[c.age + 1] ? Math.max(0, (AGES[c.age + 1].cost[r] || 0) - (me.res[r] || 0)) / 60 : 0;
      need[r] = Math.max(0, short / H + ageLack - (c.passive[r] || 0)) / Math.max(0.12, c.rate[r]);
      tot += need[r];
    }
    const G = work.cnt.food + work.cnt.wood + work.cnt.gold + work.cnt.stone + work.idle.length;
    const idx = this._resIndex(c);
    const mineCap = r => { let n = 0; for (const e of idx[r]) if (!e.dead && !this._unsafe(e.x, e.z)) n++; return n * 4; };
    const cap = { food: Infinity, wood: idx.tree.length ? Infinity : 0, gold: mineCap('gold'), stone: mineCap('stone') };
    const base = c.age === 0 ? { food: 0.55, wood: 0.45, gold: 0, stone: 0 } : c.age === 1 ? { food: 0.4, wood: 0.3, gold: 0.2, stone: 0.1 } : { food: 0.35, wood: 0.25, gold: 0.25, stone: 0.15 };
    const tgt = {};
    let sum = 0;
    const nw = d.lean ? 0.85 : 0.65;
    for (const r of RK) { const sh = tot > 0 ? need[r] / tot * nw + base[r] * (1 - nw) : base[r]; tgt[r] = sh; sum += sh; }
    // floors: some wood and food always (farms / villagers / units), never more miners than spots
    const want = {};
    for (const r of RK) want[r] = G * tgt[r] / (sum || 1);
    want.wood = Math.max(want.wood, G * 0.12); want.food = Math.max(want.food, G * 0.2);
    if (this.nm && d.towerLine && c.age >= 1 && this._lineHave(c) < (d.towerLine[c.age] || 0)) want.stone = Math.max(want.stone, G * 0.08);
    let ws = 0; for (const r of RK) ws += want[r];
    for (const r of RK) want[r] = Math.min(cap[r], Math.round(want[r] * G / ws));
    let diff = G - RK.reduce((a, r) => a + want[r], 0);
    while (diff > 0) { const r = want.food < cap.food ? (want.food / G < 0.5 ? 'food' : 'wood') : 'wood'; want[r]++; diff--; }
    while (diff < 0) { const r = RK.slice().sort((a, b) => want[b] - want[a])[0]; want[r]--; diff++; }
    c.want = want; c.foodTarget = want.food;
    c.farmNeed = this._farmNeed(c);
    // abandoned foundations get a builder
    const builders = new Map();
    for (const v of c.vills) { const o = v.order; if (o && o.type === 'build' && o.targetId != null) builders.set(o.targetId, (builders.get(o.targetId) || 0) + 1); for (const q of v.queue || []) if (q.type === 'build') builders.set(q.targetId, (builders.get(q.targetId) || 0) + 1); }
    for (const b of c.blds) {
      if (b.done || builders.get(b.id)) continue;
      const v = this._nearestVill(c, b.x, b.z, work);
      if (v && g.cmdBuild([v.id], b.id)) { builders.set(b.id, 1); this._release(work, v); this.assignT.set(v.id, g.time); }
    }
    if (d.idleChance && this.rand() < d.idleChance) return; // weaker players leave villagers idle now and then
    // idle villagers first
    const cur = { ...work.cnt };
    const order = () => RK.slice().sort((a, b) => (cur[a] - want[a]) - (cur[b] - want[b]));
    const failed = {};
    for (const v of work.idle) {
      for (const r of order()) {
        if (failed[r]) continue;
        if (this._assign(c, v, r, work)) { cur[r]++; break; }
        failed[r] = true;
      }
    }
    // then move the minimum needed from surplus to deficit (hysteresis: surplus >= 2, villager not moved in the last 40 s)
    let moves = d.moves;
    while (moves > 0) {
      let from = null, to = null, fs = 1, td = 0;
      for (const r of RK) { const sur = cur[r] - want[r]; if (sur > fs) { fs = sur; from = r; } }
      for (const r of RK) { const def = want[r] - cur[r]; if (def > td && !failed[r]) { td = def; to = r; } }
      if (!from || !to || td < 1) break;
      const cand = work.list[from].filter(v => g.time - (this.assignT.get(v.id) || -99) > 40 && v.order && v.order.type === 'gather')
        .sort((a, b) => ((a.carry && a.carry.amount) || 0) - ((b.carry && b.carry.amount) || 0));
      const v = cand[0];
      if (!v) break;
      if (this._assign(c, v, to, work)) { cur[from]--; cur[to]++; work.list[from].splice(work.list[from].indexOf(v), 1); }
      else failed[to] = true;
      moves--;
    }
  }
  // a resource tile with at least one walkable side neighbour
  _openSide(e) { const g = this.game, x = e.x | 0, z = e.z | 0; return g._pass(x + 1, z, this.pid) || g._pass(x - 1, z, this.pid) || g._pass(x, z + 1, this.pid) || g._pass(x, z - 1, this.pid); }
  _release(work, v) { for (const r of RK) { const i = work.list[r].indexOf(v); if (i >= 0) { work.list[r].splice(i, 1); work.cnt[r]--; } } const j = work.idle.indexOf(v); if (j >= 0) work.idle.splice(j, 1); }
  // builder: idle first, else from the resource with the biggest surplus over its target, nearest
  _nearestVill(c, x, z, work) {
    let best = null, bd = Infinity;
    const cnt = work && work.cnt, want = c.want, g = this.game, land = g.landAt(x, z);
    for (const v of c.vills) {
      if (v.id === this.scoutId || AI_BUSY.has(v) || (land && g.landAt(v.x, v.z) !== land)) continue;
      let o = v.order;
      if (o && o.type === 'build') continue;
      if (o && o.type === 'return' && o.resume) o = o.resume;
      let pen = 0;
      if (!o) pen = -200;
      else if (o.res && cnt && want && cnt[o.res] != null) pen = 40 - (cnt[o.res] - want[o.res]) * 25 + (o.rt === 'farm' || o.rt === 'pasture' ? 30 : 0);
      else if (o.res === 'gold' || o.res === 'stone') pen = 120;
      const dd = Math.sqrt(d2(v.x, v.z, x, z)) * 3 + pen;
      if (dd < bd) { bd = dd; best = v; }
    }
    return best;
  }

  _assign(c, v, r, work) {
    const g = this.game, t = this._pickRes(c, v, r, work.users);
    if (!t) return false;
    if (!g.cmdGather([v.id], t.id)) return false;
    work.users.set(t.id, (work.users.get(t.id) || 0) + 1);
    if (t.type === 'stone' || t.type === 'gold') { const k = 'd' + g._depOf(t); work.users.set(k, (work.users.get(k) || 0) + 1); }
    this.assignT.set(v.id, g.time);
    return true;
  }
  _pickRes(c, v, r, users) {
    const idx = this._resIndex(c);
    const u = id => users.get(id) || 0;
    if (r === 'food') {
      // wild food near a drop-off, then plots with free slots
      const drops = c.blds.filter(b => b.done && BUILDINGS[b.type].dropoff && BUILDINGS[b.type].dropoff.includes('food'));
      let best = null, bs = Infinity;
      for (const e of idx.berries) {
        if (e.dead || e.amount < 5 || u(e.id) >= 2) continue;
        let dm = Infinity; for (const b of drops) dm = Math.min(dm, Math.sqrt(d2(b.x, b.z, e.x, e.z)));
        if (dm > 12 || this._unsafe(e.x, e.z)) continue;
        const sc = dm * 2 + Math.sqrt(d2(e.x, e.z, v.x, v.z)) * 0.3 + u(e.id) * 3;
        if (sc < bs) { bs = sc; best = e; }
      }
      if (best) return best;
      for (const e of idx.deer) {
        if (e.dead || e.amount < 5 || u(e.id) >= 1 || d2(e.x, e.z, c.home.x, c.home.z) > 15 * 15) continue;
        const sc = Math.sqrt(d2(e.x, e.z, v.x, v.z));
        if (sc < bs) { bs = sc; best = e; }
      }
      if (best) return best;
      for (const lim of [2, 3]) {
        for (const b of c.blds) {
          if ((b.type !== 'farm' && b.type !== 'pasture') || u(b.id) >= (b.type === 'farm' && b.farm && b.farm.plots ? FARM_SLOTS : lim)) continue;
          const sc = Math.sqrt(d2(b.x, b.z, v.x, v.z)) + (b.done ? 0 : 6) + u(b.id) * 4;
          if (sc < bs) { bs = sc; best = b; }
        }
        if (best) return best;
      }
      return null;
    }
    const list = r === 'wood' ? idx.tree : idx[r];
    const lim = r === 'wood' ? 2 : 4;
    let best = null, bs = Infinity;
    for (let i = 0; i < list.length && i < 80; i++) {
      const e = list[i];
      if (e.dead || !(e.amount > 0) || u(e.id) >= lim) continue;
      if (r !== 'wood' && this.game.mineLoad(this.game._depOf(e), this.pid) + u('d' + this.game._depOf(e)) >= MINE_CAP) continue;   // (a full deposit)
      if (r === 'wood' && !this._openSide(e)) continue;   // (solid forests since 2026-11-14: a tree inside the wood cannot be reached yet)
      if (this._unsafe(e.x, e.z)) continue;
      const sc = e._dd + Math.sqrt(d2(e.x, e.z, v.x, v.z)) * 0.15 + u(e.id) * 3;
      if (sc < bs) { bs = sc; best = e; }
    }
    return best;
  }

  // ---------- spending, in priority order, with reservations for blocked important items ----------
  _spend(c) {
    const g = this.game, d = this.d, me = c.me, R = c.reserve;
    const can = cost => { for (const k in cost) if ((me.res[k] || 0) - (R[k] || 0) < (cost[k] || 0)) return false; return true; };
    c.blockedBy = [];
    const block = (cost, why) => { addCost(R, cost); if (why) c.blockedBy.push(why); };
    c.can = can; c.block = block;
    const pending = c.blds.filter(b => !b.done && b.type !== 'farm' && b.type !== 'pasture' && b.type !== 'rail' && b.type !== 'wall').length;
    c.pendingB = pending;
    // 1) lost the town center: rebuild
    if (!c.tcs.length && c.vills.length) {
      if (can(BUILDINGS.towncenter.cost)) this.tryBuild(c, 'towncenter', 0, 14, { x: c.home.x, z: c.home.z }, 3); else block(BUILDINGS.towncenter.cost, 'tc');
    }
    // 2) under attack at home: soldiers first
    if (this._baseThreat && c.mil.length < c.armyTarget) this._trainMilitary(c, true);
    // 3) villagers (and town-center techs between them)
    if (c.vills.length < c.villCap) {
      for (const tc of c.tcs) {
        if (!tc.done) continue;
        const q = tc.queue || [];
        if (q.some(x => x.kind === 'age')) continue;
        const tq = this._tcTech(c, tc);
        if (tq && q.length < 1 && can(TECHS[tq].cost)) { if (g.research(tc.id, tq)) continue; }
        const qMax = d.tcQ > 1 && (me.res.food || 0) > 150 && c.phase !== 'save' ? d.tcQ : 1;
        // while saving for the age, villagers below the floor (the next age's minimum) are always made;
        // above it they only use food the age-up does not need
        const nextA = AGES[c.age + 1];
        const floorV = d.ageVill[Math.min(3, c.age + 1)];
        const ageFood = c.phase === 'save' && nextA && c.vills.length >= floorV ? (nextA.cost.food || 0) : 0;
        if (q.length < qMax) { if (can(UNITS.villager.cost) && (me.res.food || 0) - ageFood >= UNITS.villager.cost.food) g.train(tc.id, 'villager'); else if (q.length === 0 && !ageFood) block(UNITS.villager.cost, 'vil'); }
      }
    } else {
      for (const tc of c.tcs) { if (!tc.done || (tc.queue || []).length) continue; const tq = this._tcTech(c, tc); if (tq && can(TECHS[tq].cost)) g.research(tc.id, tq); }
    }
    // 4) minimum defence
    if (c.mil.length < c.minDef && (c.age > 0 || c.vills.length >= d.barracksAt)) this._trainMilitary(c, true, c.minDef);
    if (c.threatened && c.mil.length < c.armyTarget) this._trainMilitary(c, true);
    // 5) age up (also click immediately if ready and already affordable even while threatened)
    if ((c.phase === 'save' || c.ready) && c.tcs.some(b => b.done)) {
      const r = this.safe(() => g.canAgeUp(this.pid));
      c.ageReason = r ? (r.ok ? 'ok' : r.reason) : 'err';
      if (r && r.ok) {
        // reaction time (difficulty): how long an affordable age-up waits before the click
        if (this._affT == null) this._affT = g.time;
        if (g.time - this._affT >= d.ageDelay[c.age]) {
          // the town center with the shortest queue (a queued villager would delay the age)
          const tc = c.tcs.filter(b => b.done).sort((a, b) => (a.queue || []).length - (b.queue || []).length)[0];
          if (tc && g.ageUp(tc.id)) { this._ageClickT = g.time; this._affT = null; }
        } else if (c.phase === 'save') block(AGES[c.age + 1].cost, 'ageWait');
      } else if (c.phase === 'save') block(AGES[c.age + 1].cost, 'age');
    }
    if (this._affAge !== c.age) { this._affAge = c.age; this._affT = null; } // the reaction clock runs once per age
    // 6) building types the next age requires
    if (c.typesMissing > 0 && c.vills.length >= 5) {
      const opts = [...c.reqMissing, 'lumbercamp', 'barracks', 'minecamp', 'pasture', 'farm', 'storage', 'blacksmith', 'market', 'archery', 'stable', 'temple', 'university', 'siege', 'tower', 'academy', 'bank', 'castle'];
      for (const t of opts) {
        if (c.types.has(t) || !this.unlocked('building', t)) continue;
        if ((t === 'lumbercamp' || t === 'minecamp') && !this._campSite(c, t, null)) continue;   // (no forest / mine where a camp may stand)
        if (this._buildType(c, t, true)) break; else { block(BUILDINGS[t].cost, 'type:' + t); break; }
      }
    }
    // 7) farms / pastures when wild food runs out
    this._farms(c);
    // 8) eco techs
    this._ecoTechs(c);
    // 9) production and age buildings
    let essBlocked = false;
    for (const p of c.plan) {
      if (c.pendingB >= d.builds) break;
      if (p.type === 'towncenter' && (me.res.stone || 0) - (R.stone || 0) < (d.tcStone != null ? d.tcStone : 200)) continue;
      if (p.type === 'castle' && !(this.countB(c, 'university') || c.age >= 3)) continue;
      if (this._buildType(c, p.type, p.ess && !essBlocked)) continue;
      if (p.ess && !essBlocked && c.phase !== 'save') { block(BUILDINGS[p.type].cost, 'ess:' + p.type); essBlocked = true; } // the age-up comes first
    }
    // 10) army up to the target, from every production building in parallel
    if (c.mil.length < c.armyTarget) this._trainMilitary(c, false);
    // 11) military techs
    this._milTechs(c);
    // 12) floating resources: towers / castle with stone, carts / banks / techs with gold, more buildings with wood
    this._extras(c);
  }

  _tcTech(c, tc) {
    const me = c.me, vn = c.vills.length, has = t => me.techs.has(t) || (me.pending || []).includes(t);
    if (!has('basket') && vn >= 9 && this.unlocked('tech', 'basket')) return 'basket';
    if (!has('wheelbarrow') && vn >= 22 && this.unlocked('tech', 'wheelbarrow')) return 'wheelbarrow';
    if (!has('loom') && (this.lostVil >= 3 || c.age >= 2) && this.unlocked('tech', 'loom')) return 'loom';
    if (!has('feltvest') && vn >= 25 && this.unlocked('tech', 'feltvest')) return 'feltvest';
    if (!has('backpack') && vn >= 25 && this.unlocked('tech', 'backpack')) return 'backpack';
    return null;
  }

  _buildType(c, type, essential) {
    const d = this.d, me = c.me;
    const def = BUILDINGS[type];
    if (!def || !this.unlocked('building', type)) return false;
    if (!c.can(def.cost)) return false;
    if (type !== 'farm' && type !== 'pasture' && c.pendingB >= d.builds + (essential ? 1 : 0)) return false;
    let ok = false;
    const H = c.home, ed = c.edir;
    // (radii: tiles from the middle of the town center to the middle of the new building - wider since the footprints
    // grew on 2026-11-20: the town center 9x9, most buildings 7x7)
    if (type === 'market') ok = this.tryBuild(c, type, 11, 26, H, 2, { x: -ed.x, z: -ed.z });
    else if (type === 'towncenter') {
      // another town center beside a resource field no town center of ours covers yet; each one further out
      const idx = this._resIndex(c), far = (this.d.tcFar || 30) + 12 * Math.max(0, c.tcs.length - 1);
      const bad = this._badTc || (this._badTc = new Set());
      const fits = e => { if (e.dead || bad.has(e.id)) return false; const dd = d2(e.x, e.z, H.x, H.z); return dd > 14 * 14 && dd < far * far && c.tcs.every(t => d2(e.x, e.z, t.x, t.z) > 16 * 16) && !this._unsafe(e.x, e.z); };
      const near = (p, q) => d2(p.x, p.z, H.x, H.z) - d2(q.x, q.z, H.x, H.z) || p.id - q.id;
      // (gold / stone fields first; a forest edge only when none is left)
      const site = idx.gold.concat(idx.stone).filter(fits).sort(near)[0] || idx.tree.filter(fits).sort(near)[0];
      // (the 9x9 town center of 2026-11-20 rarely fits within 10 tiles of a tile of the field: up to 14, then a little
      // further toward home - between the field and the base - before the field is given up)
      const at = site ? { x: site.x, z: site.z } : { x: H.x - ed.x * 16, z: H.z - ed.z * 16 };
      ok = this.tryBuild(c, type, 3, 14, at, 3);
      // (Nemesis: no free field near enough - beside the town centers it has, as players stack them)
      if (!ok && this.d.tcNoCap) for (const t of c.tcs) { if (this.tryBuild(c, type, 10, 22, { x: t.x, z: t.z }, 3)) { ok = true; break; } }
      if (!ok && site && this.noSpot) {
        const hl = dhypot(H.x - site.x, H.z - site.z) || 1;
        ok = this.tryBuild(c, type, 3, 12, { x: site.x + (H.x - site.x) / hl * 7, z: site.z + (H.z - site.z) / hl * 7 }, 3);
      }
      // (no room there: the whole field - every known tile of that kind round the site - is given up, not one tile of
      // it a time: the next field next time)
      if (!ok && site && this.noSpot && c.can(def.cost)) {
        const fld = site.type === 'tree' ? idx.tree : site.type === 'gold' ? idx.gold : idx.stone, fr = site.type === 'tree' ? 8 : 6;
        for (const e of fld) if (d2(e.x, e.z, site.x, site.z) <= fr * fr) bad.add(e.id);
        bad.add(site.id);
      }
    } else if (type === 'castle') {
      // (the 9x9 castle of 2026-11-20: toward the enemy first, then anywhere round home a little further out)
      ok = this.tryBuild(c, type, 9, 24, H, 3, ed);
      if (!ok && this.noSpot) ok = this.tryBuild(c, type, 9, 34, H, 3);
    }
    else if (type === 'tower') ok = this.tryBuild(c, type, 8, 13, H, 1, ed);
    else if (type === 'lumbercamp' || type === 'minecamp') { const at = this._campSite(c, type, null); ok = !!at && this.tryBuild(c, type, 0, 6, at, 1); }
    else if (type === 'mill') ok = false;   // (legacy: old saves only)
    else {
      // the base grows outward: production and tech buildings go round each town center in turn and towards the
      // front (part of the way to the enemy: on hard past the middle of the map), not all packed round the first one
      const at = SPREAD_B.includes(type) ? this._spreadAnchor(c, type) : H;
      // (the front point: its home side first and at most 8 tiles past it - the 7x7 buildings of 2026-11-20 found no
      // room right at it and went up to 15 tiles beyond, towards the enemy, which then pulled the defence out of the base)
      const front = !!at.front, nb = (def.size || 1) >= 3 ? 2 : 1;
      ok = this.tryBuild(c, type, 5, 36, at, nb, front ? { x: -ed.x, z: -ed.z, home: H, lim: dhypot(at.x - H.x, at.z - H.z) + 8 } : undefined);
      if (!ok && at !== H) ok = this.tryBuild(c, type, 5, 36, H, nb);
      // (players 2026-11-19 & 2026-11-26: the hard AI stayed in the Middle Ages - a crowded/walled base or small island
      // had valid 7x7 university spots, none aligned to the coarse 4-tile grid): fall back to fine (step 1) search, and
      // for an age-required building relax the planned wall clash as a last resort so it never soft-locks the age-up
      if (!ok && essential && (this.noSpot || (c.reqMissing && c.reqMissing.includes(type))) && c.can(def.cost)) {
        ok = this.tryBuild(c, type, 24, 56, H, 2);
        if (!ok && this.noSpot) ok = this.tryBuild(c, type, 5, 56, H, 2, undefined, 1);
        if (!ok && this.noSpot && c.reqMissing && c.reqMissing.includes(type)) ok = this.tryBuild(c, type, 5, 56, H, 2, undefined, 2);
      }
    }
    if (ok) c.pendingB++;
    return ok;
  }

  // where the next building of a type goes: our town centers, then a front point towards the enemy, in turn
  _spreadAnchor(c, type) {
    const H = c.home, ed = c.edir, eb = this.enemyBase(), N = this.game.map.size;
    const ex = eb ? eb.x : N / 2, ez = eb ? eb.z : N / 2, L = dhypot(ex - H.x, ez - H.z);
    const anchors = c.tcs.filter(t => t.done).map(t => ({ x: t.x, z: t.z }));
    if (!anchors.length) anchors.push(H);
    // (the front moves out age by age: 35 tiles in the Bronze Age ... 80 in the Industrial, at most this.d.fwd of the way)
    const fd = Math.min(L * this.d.fwd, 20 + 15 * c.age);
    if (c.age >= 1 && fd > 16) anchors.push({ ...this._freeish(H.x + ed.x * fd, H.z + ed.z * fd), front: true });
    const n = c.blds.filter(b => SPREAD_B.includes(b.type)).length;
    return anchors[(n + this.countB(c, type)) % anchors.length];
  }
  _farms(c) {
    const d = this.d, need = c.farmNeed;
    if (!need || c.vills.length < 6) return;
    const pend = c.blds.filter(b => (b.type === 'farm' || b.type === 'pasture') && !b.done).length;
    if (pend >= Math.max(2, d.builds)) return;
    const anchor = c.tc || c.home;
    const nf = this.countB(c, 'farm'), np = this.countB(c, 'pasture');
    // (farms come with the Bronze Age since 2026-11-14: before it, pastures - at most 3)
    const farmOk = this.unlocked('building', 'farm');
    if (!farmOk && np >= 3) return;
    const wantPasture = !farmOk || (np * 2 < nf && (c.me.res.wood || 0) - (c.reserve.wood || 0) > 200);
    const type = wantPasture ? 'pasture' : 'farm';
    if (!c.can(BUILDINGS[type].cost)) { if (c.work && c.work.cnt.food < (c.want ? c.want.food : 0) - 2) c.block(BUILDINGS[type].cost, type); return; }
    // (the big farm needs room: it is searched farther out)
    const big = type === 'farm';
    // (radii wider since 2026-11-20: the 9x9 town center and pasture)
    if (!this.tryBuild(c, type, 3, big ? 28 : 20, { x: anchor.x, z: anchor.z }, big ? 2 : 1) && !this.tryBuild(c, type, 3, big ? 36 : 26, c.home, big ? 2 : 1) && big && this.noSpot) this.tryBuild(c, type, 30, 44, c.home, 2);   // (the 12x12 farm, a base of 9x9 / 7x7 buildings: past the walls too)
  }

  _ecoTechs(c) {
    const nt = this._nextEcoTech(c, false);
    if (nt && c.can(TECHS[nt.tech].cost)) this.game.research(nt.b.id, nt.tech);
  }
  _nextEcoTech(c, peek) {
    const me = c.me, has = t => me.techs.has(t) || (me.pending || []).includes(t);
    const cnt = t => this.countB(c, t, true);
    const units = c.units;
    for (const t of ECO_TECHS) {
      if (has(t) || !TECHS[t] || !this.unlocked('tech', t)) continue;
      if (t === 'basket' || t === 'wheelbarrow' || t === 'loom' || t === 'feltvest' || t === 'backpack') continue; // town center, see _tcTech
      if ((t === 'breeding' || t === 'clover' || t === 'winterfold' || t === 'fodder' || t === 'dairy') && cnt('pasture') < 2) continue;
      if (t === 'trawl' && units.filter(u => u.type === 'fishboat').length < 3) continue;
      if ((t === 'copper' || t === 'turret') && units.filter(u => u.type === 'galley' || u.type === 'galleon' || u.type === 'ironclad').length < 3) continue;
      if (t === 'centralbank' && cnt('bank') < 1) continue;
      if (t === 'caravan' && units.filter(u => u.type === 'tradecart').length < 2) continue;
      if (t === 'guilds' && units.filter(u => u.type === 'tradecart').length < 3) continue;
      if (t === 'nets' && units.filter(u => u.type === 'fishboat').length < 2) continue;
      if (t === 'coinage' && this.trades < 6) continue;
      if (t === 'banking' && cnt('bank') < 1) continue;
      if (t === 'assembly' && units.filter(u => u.type === 'artillery' || u.type === 'cannon').length < 2) continue;
      if (t === 'steelrails' && !(this.safe(() => this.game.railPairs()) || []).some(p => p.owner === this.pid)) continue;
      if ((t === 'plow' || t === 'crop' || t === 'irrigation' || t === 'fertilizer' || t === 'thresher') && cnt('farm') < 1) continue;
      if ((t === 'pickaxe' || t === 'shaft' || t === 'blasting' || t === 'steampump') && c.work && c.work.cnt.gold + c.work.cnt.stone < 3) continue;
      const b = c.blds.find(x => x.done && BUILDINGS[x.type].researches.includes(t) && !(x.queue || []).length);
      if (!b) { if (peek && c.blds.some(x => x.done && BUILDINGS[x.type].researches.includes(t))) return { tech: t, b: null }; continue; }
      return { tech: t, b };
    }
    return null;
  }

  _milTechs(c) {
    const me = c.me, d = this.d, has = t => me.techs.has(t) || (me.pending || []).includes(t);
    const busy = (me.pending || []).filter(t => MIL_TECHS[t] || DEF_TECHS.includes(t)).length;
    if (busy >= d.techPar + (c.surge ? 2 : 0) || c.mil.length < 5) return;
    const sh = { infantry: 0, ranged: 0, cavalry: 0, siege: 0 };
    for (const u of c.mil) { const cl = UNITS[u.type].cls; if (sh[cl] != null) sh[cl]++; }
    for (const k in sh) sh[k] /= c.mil.length;
    let best = null, bs = c.surge ? 0.02 : 0.28; // with resources floating every useful tech is worth it
    for (const t in MIL_TECHS) {
      if (has(t) || !TECHS[t] || !this.unlocked('tech', t)) continue;
      let s = 0; for (const cl of MIL_TECHS[t]) s += sh[cl] || 0;
      if (t === 'conscription' || t === 'mobilization') s = 0.6;
      if (MIL_TECHS[t][0] === 'siege') {
        const rangedS = c.mil.filter(u => UNITS[u.type].cls === 'siege' && UNITS[u.type].range > 0).length;
        const allS = c.mil.filter(u => UNITS[u.type].cls === 'siege').length;
        if (t === 'guardtower' || t === 'garrisonart') {
          if (rangedS < 1 || (rangedS < 2 && !(c.enemySeen && c.enemySeen.towers > 0))) continue;
          if (c.enemySeen && c.enemySeen.towers > 0) s += 0.25;
        } else if (allS < 2) continue;
      }
      s -= costSum(TECHS[t].cost) / 4000;
      if (s > bs) {
        const b = c.blds.find(x => x.done && BUILDINGS[x.type].researches.includes(t) && !(x.queue || []).length);
        if (b && c.can(TECHS[t].cost)) { bs = s; best = { t, b }; }
      }
    }
    if (best) this.game.research(best.b.id, best.t);
  }

  // pick a unit for every free production slot according to the role weights
  _trainMilitary(c, urgent, cap) {
    const g = this.game, d = this.d, me = c.me;
    const have = {};
    for (const u of c.mil) { const r = TYPE_ROLE[u.type]; if (r) have[r] = (have[r] || 0) + 1; }
    for (const b of c.blds) for (const q of b.queue || []) if (q.kind === 'unit' && TYPE_ROLE[q.id]) have[TYPE_ROLE[q.id]] = (have[TYPE_ROLE[q.id]] || 0) + 1;
    let total = c.mil.length + c.blds.reduce((s, b) => s + (b.queue || []).filter(q => q.kind === 'unit' && TYPE_ROLE[q.id]).length, 0);
    const target = cap || c.armyTarget;
    // (nightmare) against a tower-heavy enemy it keeps a siege train of cannons, one per three towers seen (up to 10),
    // even when its army is at its cap: cannons outrange every tower, so they take the towers down from outside
    if (this.nm && c.age >= 3 && c.enemySeen && c.enemySeen.towers >= 4) {
      const needS = Math.min(d.gunMax || 10, Math.ceil(c.enemySeen.towers / (d.gunPer || 3)));
      let longS = c.mil.filter(u => UNITS[u.type].cls === 'siege' && UNITS[u.type].range > 9).length;
      for (const b of c.blds) for (const q of b.queue || []) if (q.kind === 'unit' && UNITS[q.id] && UNITS[q.id].cls === 'siege' && UNITS[q.id].range > 9) longS++;
      for (const b of c.blds) {
        if (longS >= needS) break;
        if (!b.done || (b.type !== 'siege' && b.type !== 'factory') || (b.queue || []).length >= 2) continue;
        const u = ['artillery', 'cannon'].find(t => BUILDINGS[b.type].trains.includes(t) && this.unlocked('unit', t));
        if (u && c.can(UNITS[u].cost) && g.train(b.id, u)) longS++;
      }
    }
    const W = c.roleW;
    const prods = c.blds.filter(b => b.done && MIL_B.includes(b.type)).sort((a, b) => (a.queue || []).length - (b.queue || []).length);
    for (const b of prods) {
      if (total >= target) break;
      const ql = (b.queue || []).length;
      const qn = c.surge ? d.prodQmax : d.prodQ;
      if (ql >= (urgent ? Math.max(2, qn) : qn)) continue;
      const def = BUILDINGS[b.type];
      const opts = [];
      for (const role in ROLE_UNITS) {
        let u = this._bestUnitOfRole(role, b);
        if (!u) continue;
        let w = W[role] || 0;
        if (role === 'pike' && !w && b.type === 'barracks' && !this._bestUnitOfRole('inf', b) && !this._bestUnitOfRole('gun', b)) w = 0.3;
        if (role === 'siege' && b.type === 'factory' && UNITS[u].age < 4 && this.unlocked('unit', 'artillery')) continue;
        if (w <= 0) continue;
        const wantRangedSiege = !!(c.enemySeen && c.enemySeen.towers > 0), smod = wantRangedSiege ? 3 : 2;
        if (u === 'ram' && (have.siege || 0) % smod !== 0 && this.unlocked('unit', 'catapult') && def.trains.includes('catapult')) u = 'catapult';
        if (u === 'catapult' && (have.siege || 0) % smod === 0 && this.unlocked('unit', 'ram') && def.trains.includes('ram')) u = 'ram';
        let sc = w * (target + 4) - (have[role] || 0) + this.rand() * 0.3;
        if (urgent && role === 'siege') sc -= 10;
        opts.push({ u, sc, role });
      }
      opts.sort((a, b2) => b2.sc - a.sc);
      // best fitting role first; if that one is not affordable, the next one that is (only if it is still wanted)
      for (const op of opts) {
        if (op !== opts[0] && op.sc < -1) break;
        if (!c.can(UNITS[op.u].cost)) continue;
        if (g.train(b.id, op.u)) { total++; have[op.role] = (have[op.role] || 0) + 1; }
        break;
      }
    }
  }

  // Stone available for optional defence (towers, walls, gates) without ever dipping into the next age-up's stone
  // (even if c.phase temporarily flickers from 'save' to 'grow' when an enemy scout passes).
  _defStone(c) {
    const next = !c.researching && (c.ready || c.phase === 'save') ? AGES[c.age + 1] : null;
    const ageS = (next && next.cost && next.cost.stone) || 0;
    return (c.me.res.stone || 0) - Math.max(c.reserve.stone || 0, ageS);
  }

  _extras(c) {
    const g = this.game, d = this.d, me = c.me, s = c.shop, R = c.reserve, age = c.age;
    if (d.ecoOnly) return;
    const free = k => (me.res[k] || 0) - (R[k] || 0);
    const floatOf = k => free(k) - (s[k] || 0) * d.floatMul - 100;
    // trade carts: gold for the whole game (age 2+)
    const market = c.blds.find(b => b.type === 'market' && b.done);
    if (market && age >= 2 && this.unlocked('unit', 'tradecart')) {
      const carts = c.units.filter(u => u.type === 'tradecart').length + (market.queue || []).filter(q => q.id === 'tradecart').length;
      if (carts < d.carts + (age >= 3 ? 1 : 0) && !(market.queue || []).length && c.can(UNITS.tradecart.cost)) g.train(market.id, 'tradecart');
    }
    // stone: towers near the town center / exposed camps (only from surplus stone after the next age-up, never while ready/saving)
    if (age >= 1 && !c.ready && c.phase !== 'save' && floatOf('stone') > 0 && c.pendingB < d.builds + 1) {
      const towers = this.countB(c, 'tower'), tc = BUILDINGS.tower.cost;
      const wantT = d.towers[age] + (c.surge ? d.towersX : 0);
      if (towers < wantT && this._defStone(c) >= (tc.stone || 0) && c.can(tc) && free('wood') >= (tc.wood || 0) + 80) {
        const camp = c.blds.find(b => (b.type === 'minecamp' || b.type === 'lumbercamp') && b.done && d2(b.x, b.z, c.home.x, c.home.z) > 12 * 12 && !c.blds.some(t => t.type === 'tower' && d2(t.x, t.z, b.x, b.z) < 8 * 8));
        // (no room for a 4x4 tower beside the camp: one at home instead)
        if ((camp && this.tryBuild(c, 'tower', 4, 8, { x: camp.x, z: camp.z }, 1)) || ((!camp || this.noSpot) && this.tryBuild(c, 'tower', 8, 14, c.home, 1, c.edir))) c.pendingB++;
      }
    }
    // (owner 2026-12-18: "greedy, but it must also build a tower line and play defence smart") Nightmare raises its
    // tower line from the first age on, even while saving for the next age: _towerLine pays only from stone above the
    // age-up's (_defStone) and wood above the reserve
    if (this.nm && d.towerLine && age >= 1 && c.edir && c.pendingB < d.builds + 1) this._towerLine(c, free);
    if (age >= 2 && d.castle && !this.countB(c, 'castle') && (this.countB(c, 'university', true) || age >= 3) && c.can(BUILDINGS.castle.cost)) this._buildType(c, 'castle');
    // the temple (Stone Age on since 2026-11-21) once an army worth healing is up, for its healers (see _healers); not
    // while the base is under attack (that money goes into soldiers first)
    if (c.mil.length >= 8 && !this.countB(c, 'temple') && c.phase !== 'save' && !this._baseThreat && this.unlocked('building', 'temple') && c.can(BUILDINGS.temple.cost) && c.pendingB < d.builds) this._buildType(c, 'temple');
    // gold / everything floating: defensive techs, temple, more production
    let floating = 0; for (const k of RK) if (floatOf(k) > 0) floating++;
    if (floating >= 2 && c.pendingB < d.builds) {
      const prod = MIL_B.reduce((n, t) => n + this.countB(c, t), 0);
      if (age >= 1 && !this.countB(c, 'temple') && this.unlocked('building', 'temple')) this._buildType(c, 'temple');
      else if (prod < d.prod[age] + 2) { const t = ['barracks', 'stable', 'archery'][prod % 3]; this._buildType(c, age >= 4 && prod % 2 ? 'factory' : t); }
    }
    if (floatOf('gold') > 0 || floatOf('stone') > 0) {
      const has = t => me.techs.has(t) || (me.pending || []).includes(t);
      for (const t of DEF_TECHS) {
        if (has(t) || !TECHS[t] || !this.unlocked('tech', t)) continue;
        const b = c.blds.find(x => x.done && BUILDINGS[x.type].researches.includes(t) && !(x.queue || []).length);
        if (b && c.can(TECHS[t].cost)) { g.research(b.id, t); break; }
      }
    }
  }

  // ---------- town walls (2026-11-14, owner: "the enemy AI never builds walls; it must use them for a fair match") ----------
  // Once the town has a few buildings and stone to spare the AI fences it with a square ring round its town center
  // (radius: every own building near home inside, plus a margin). Hard walls all four sides, normal the three facing
  // the enemy, easy only the one facing it. All pieces are 2x2 and lie on one grid of two tiles, counted from the ring's
  // middle (2026-12-22); W.tiles / gates hold their top-left tiles. Every walled side gets a gate (3 pieces, opened as soon as they stand,
  // placed where the villagers gather outside, else toward the enemy / the middle); the gates go up FIRST and the
  // rest of the ring only while they are open, so the town is never closed. Corners between two walled sides get
  // towers (normal / hard, the ones toward the enemy first) or wall pieces. Ring tiles next to mines, berries, camps,
  // farms and other buildings stay open, and every placement is checked with a flood fill: nothing the town center
  // could reach before (own buildings, villagers, the resources they work, the land round the ring) may become
  // unreachable. Broken pieces are put back while stone allows. Deterministic: game state, the AI's own explored
  // grid and its own rand only.
  _walls(c) {
    const g = this.game, d = this.d, me = c.me;
    if (!d.wallSides || d.ecoOnly || !c.tc || !c.tc.done || c.age < 1) return;
    if (g.time < (this.wallT || 0)) return;
    this.wallT = g.time + 5;
    if (!this.unlocked('building', 'wall') || !this.unlocked('building', 'gate')) return;
    const W = this.wall;
    if (W && W.g !== 2) { this.wall = null; return; }   // (a plan of an older save, made for 1-tile pieces)
    if (W && Math.abs(W.cx - Math.floor(c.home.x)) + Math.abs(W.cz - Math.floor(c.home.z)) > 6) { this.wall = null; return; }   // the town moved (new town center)
    const freeStone = () => this._defStone(c);
    if (!W) {
      if (this.minutes() < d.wallFrom || (me.res.stone || 0) - (c.reserve.stone || 0) < 120) return;
      if (c.blds.filter(b => b.done && b.type !== 'wall' && b.type !== 'gate' && b.type !== 'rail').length < 7) return;
      this.wall = this._wallPlan(c);
      return;
    }
    if (c.work && c.work.build >= Math.max(3, Math.ceil(c.vills.length * 0.16))) return;   // (same builder cap as tryBuild)
    const own = (x, z, type) => { if (!type) return this._wallAt(x, z); const b = g.buildingAt(x, z); return b && b.owner === this.pid && b.type === type ? b : null; };
    const keep = d.wallKeep;   // stone left over for towers, castle, town centers
    // 1) gates: build the three pieces, open them once they stand; a broken gate piece is put back as a gate
    let gatesOpen = true;
    for (const gt of W.gates) {
      if (gt.skip || gt.direct) continue;   // (stretches closed with gate pieces go up last, step 4)
      if (gt.late && !W.ringUp) continue;   // (a side's second gate waits for the ring)
      const pcs = gt.t.map(([x, z]) => own(x, z));
      if (pcs.every(b => b && b.type === 'gate')) continue;
      // foundations that made no progress for 3 minutes (nobody gets to them): pull them down, give the gate up
      if (pcs.some(b => b && !b.done)) {
        if (gt.uf == null) gt.uf = g.time;
        else if (g.time - gt.uf > 180) { for (const b of pcs) if (b && !b.done && b.progress < 0.05) g.deleteEntity(b.id); gt.skip = true; continue; }
      } else gt.uf = null;
      const free = gt.t.map(([x, z], i) => !pcs[i] && g.canPlace('wall', x, z, this.pid) && !this._lostNear(x + 0.5, z + 0.5));
      if (pcs.some((b, i) => !b && !free[i])) continue;   // something else stands in the run: that gap stays open
      gatesOpen = false;
      if (!gt.direct && pcs.every(b => b && b.type === 'wall' && b.done)) {
        if (freeStone() >= BUILDINGS.gate.cost.stone && g.cmdOpenGate(pcs[0].id, pcs[1].tx > pcs[0].tx ? 1 : 2)) return;
        continue;
      }
      if (pcs.some(b => b && !b.done)) { if (this._wallHelp(c, pcs)) return; continue; }   // still being built
      const empty = gt.t.filter((t, i) => free[i]);
      const anyGate = gt.direct || pcs.some(b => b && b.type === 'gate');
      const cost = (anyGate ? BUILDINGS.gate.cost.stone : BUILDINGS.wall.cost.stone) * empty.length;
      if (freeStone() < cost) continue;
      if (!anyGate && !this._wallSafe(c, new Set(empty.flatMap(([x, z]) => this._wallKeys(x, z))))) continue;
      if (this._wallPlace(c, anyGate ? 'gate' : 'wall', empty, 2, gt.rot)) return;
    }
    // 1b) villagers working outside a walled side far from its gates (new mines, the forest moved): open another gate
    //     in the finished wall there, like a player would (every 30 s, at most 3 gates a side)
    if (gatesOpen && g.time >= (W.dgT || 0)) {
      W.dgT = g.time + 30;
      if (this._wallMoreGates(c, freeStone)) return;
    }
    // the ring pieces still missing (never built, or broken); unexplored ones come last, once every seen one is placed
    // (2026-11-24: a ring corner nobody had looked at stayed open for good)
    let left = 0;
    const todo = [], fog = [];
    for (let i = 0; i < W.tiles.length; i++) {
      if (W.bad.includes(i)) continue;
      const [x, z, px = x, pz = z] = W.tiles[i], on = g.buildingAt(px, pz);
      if (own(px, pz) || (on && on.owner === this.pid && (W.tiles[i].length > 2 || (!WALL_T.has(on.type) && !g.canPlace('wall', x, z, this.pid))))) continue;   // (px, pz: the slit a piece laid half over its neighbour closes, see 5; an own building that leaves no room for a piece closes it too)
      if (W.towers.some(tw => !tw.fill && x < tw.at[0] + 4 && x + 2 > tw.at[0] && z < tw.at[1] + 4 && z + 2 > tw.at[1] && !own(tw.at[0] + 1, tw.at[1] + 1, 'tower'))) { left++; continue; }   // (half under a corner tower: once that stands)
      left++; if (g.canPlace('wall', x, z, this.pid) && !this._lostNear(x + 0.5, z + 0.5)) (this.explored(x + 0.5, z + 0.5) ? todo : fog).push(i);
    }
    if (!todo.length) todo.push(...fog);
    this.wallLeft = left * BUILDINGS.wall.cost.stone;
    if (left <= W.tiles.length * 0.25) W.ringUp = true;
    // 2) towers on the corners once most of the ring stands (before more wall pieces: they take all the stone); a
    //    corner whose tower cannot go up gets wall pieces
    let towerWait = 0;
    if (gatesOpen && !c.ready && c.phase !== 'save' && left <= W.tiles.length * 0.4) {
      const freeWood = (me.res.wood || 0) - (c.reserve.wood || 0), tc = BUILDINGS.tower.cost;
      for (const tw of W.towers) {
        if (tw.fill) continue;
        const [tx, tz] = tw.at; if (own(tx + 1, tz + 1, 'tower')) continue;
        if (!g.canPlace('tower', tx, tz, this.pid)) { const on = g.buildingAt(tx + 1, tz + 1); if (!on || !WALL_T.has(on.type)) { tw.fill = true; for (const t of tw.fillT) W.tiles.push(t); } continue; }
        if (freeStone() < tc.stone + keep || !c.can(tc) || freeWood < (tc.wood || 0) + 100) { if (left <= W.tiles.length * 0.25) towerWait = tc.stone; break; }   // (walls leave the stone for it once mostly closed)
        const N = g.map.size, blk = new Set(); for (let j = 0; j < 4; j++) for (let i = 0; i < 4; i++) blk.add((tz + j) * N + tx + i);
        if (!this._wallSafe(c, blk)) { tw.fill = true; for (const t of tw.fillT) W.tiles.push(t); continue; }
        const v = this._nearestVill(c, tx + 2, tz + 2, c.work || null);
        if (!v) break;
        const id = g.placeBuilding(this.pid, 'tower', tx, tz, [v.id]);
        if (id != null && id !== false) { const b = g.getEntity(id); if (b) c.blds.push(b); if (c.work) { this._release(c.work, v); c.work.build++; } this.assignT.set(v.id, g.time); return; }
        break;
      }
    }
    // 3) the rest of the ring (and repairs), in chunks, only while every gate is open; a stalled piece gets a builder
    if (gatesOpen) {
      const uf = W.uf || (W.uf = {}), seen = {};
      for (const b of c.blds) {
        if (b.type !== 'wall' || b.done || b.dead) continue;
        seen[b.id] = 1; if (uf[b.id] == null) { uf[b.id] = g.time; continue; }
        if (g.time - uf[b.id] > 180 && b.progress < 0.05) {   // a ring piece nobody gets to: pull it down, leave the tile open
          const i = W.tiles.findIndex(([x, z]) => x === b.tx && z === b.tz);
          if (i >= 0) { g.deleteEntity(b.id); if (!W.bad.includes(i)) { W.bad.push(i); W.gates.push({ t: [W.tiles[i]], direct: true }); } }   // (tried once more as a gate piece: no hole in the ring)
        }
      }
      for (const id of Object.keys(uf)) if (!seen[id]) delete uf[id];
      if (this._wallHelp(c, c.blds.filter(b => b.type === 'wall' && !b.done && !b.dead))) return;
    }
    if (gatesOpen && todo.length) {
      const unfinished = c.blds.filter(b => b.type === 'wall' && !b.done).length;
      const n = Math.min((d.wallChunk >> 1) - unfinished, Math.floor((freeStone() - keep - towerWait) / BUILDINGS.wall.cost.stone), todo.length);
      if (n > 0 && n >= Math.min(2, todo.length)) {
        const blk = new Set(), pick = [];
        for (let ti = 0; ti < n; ti++) { const i = todo[ti], [x, z] = W.tiles[i]; for (const k of this._wallKeys(x, z)) blk.add(k); pick.push(i); }
        const FA = W && c.tc ? this._wallFlood(c, W.cx, W.cz, W.R, null, false, null) : null;
        if (!this._wallSafe(c, blk, FA)) {   // one by one: a piece that would shut something in is dropped for good
          blk.clear(); pick.length = 0;
          for (let ti = 0; ti < n; ti++) { const i = todo[ti], [x, z] = W.tiles[i], ks = this._wallKeys(x, z); for (const k of ks) blk.add(k); if (this._wallSafe(c, blk, FA)) pick.push(i); else { for (const k of ks) blk.delete(k); W.bad.push(i); W.gates.push({ t: [[x, z]], direct: true }); } }   // (a piece that would shut something in becomes a gate piece, not a hole)
        }
        if (pick.length && this._wallPlace(c, 'wall', pick.map(i => W.tiles[i]), d.wallBuilders)) return;
      }
    }
    // 4) the stretches closed with gate pieces (next to mines, berries, own buildings; see _wallPlan) once every ring
    //    piece is placed: they close the ring for enemies while own villagers keep walking through
    if (gatesOpen && !todo.length) for (const gt of W.gates) {
      if (!gt.direct || gt.skip) continue;
      const pcs = gt.t.map(([x, z]) => own(x, z));
      if (pcs.some(b => b && !b.done)) { if (this._wallHelp(c, pcs)) return; continue; }
      const empty = gt.t.filter(([x, z], i) => !pcs[i] && g.canPlace('gate', x, z, this.pid) && !this._lostNear(x + 0.5, z + 0.5));
      if (!empty.length) continue;
      if (freeStone() - keep < BUILDINGS.gate.cost.stone * empty.length) break;
      if (this._wallPlace(c, 'gate', empty, 1, gt.rot)) return;
    }
    // 5) seal perimeter gaps opened after planning (e.g. felled forest trees along the ring)
    if (gatesOpen && !todo.length && g.time >= (W.gapT || 0)) {
      W.gapT = g.time + 30;
      const N = g.map.size, known = new Set();
      for (const [x, z] of W.tiles) known.add(z * N + x);
      for (const gt of W.gates) for (const [x, z] of gt.t) known.add(z * N + x);
      for (const tw of W.towers) if (!tw.fill) for (let j = 0; j < 4; j++) for (let i = 0; i < 4; i++) known.add((tw.at[1] + j) * N + tw.at[0] + i);
      const NRM = [[1, 0], [0, 1], [-1, 0], [0, -1]];
      const onSide = (s, x, z) => (NRM[s][0] ? x === W.cx + NRM[s][0] * W.R : z === W.cz + NRM[s][1] * W.R);
      for (const s of W.sides) {
        const [nx, nz] = NRM[s];
        if (!W.tiles.some(([x, z]) => onSide(s, x, z))) continue;   // (a side the plan left out, e.g. on the map edge: never fill it)
        for (let t = -W.R + 2; t <= W.R - 2; t += 2) {
          const x = nx ? W.cx + nx * W.R : W.cx + t, z = nz ? W.cz + nz * W.R : W.cz + t;
          if (x < 1 || z < 1 || x > N - 3 || z > N - 3) continue;
          if (known.has(z * N + x) || own(x, z)) continue;
          if (g.canPlace('wall', x, z, this.pid)) { W.tiles.push([x, z]); known.add(z * N + x); }
        }
        // a slit one tile wide (beside an own building in the line, where no piece on the 2-tile grid fits): a piece a tile
        // to the side closes it, standing over the piece next to it
        for (let t = -W.R; t <= W.R + 1; t++) {
          const at = k => [nx ? W.cx + nx * W.R : W.cx + k, nz ? W.cz + nz * W.R : W.cz + k];
          const free = d => { const p = at(t), x = p[0] + (nx ? d : 0), z = p[1] + (nz ? d : 0); return x > 0 && z > 0 && x < N - 2 && z < N - 2 && !g.buildingAt(x, z) && g._pass(x, z, this.pid); };
          if (!free(0) || !free(1) || [t - 1, t].some(k => { const p = at(k); return known.has(p[1] * N + p[0]) && g.canPlace('wall', p[0], p[1], this.pid); })) continue;   // (a planned piece will still close it; one whose place an own building took will not)
          let shut = false;
          for (const k of [t - 1, t]) { const p = at(k); if (!g.canPlace('wall', p[0], p[1], this.pid)) continue; W.tiles.push([...p, ...at(t)]); known.add(p[1] * N + p[0]); shut = true; break; }
          // (between two own buildings no wall piece fits: a gate piece does)
          if (!shut) for (const k of [t - 1, t]) { const p = at(k); if (known.has(p[1] * N + p[0]) || !g.canPlace('gate', p[0], p[1], this.pid)) continue; W.gates.push({ t: [p], direct: true, rot: nx ? 2 : 1 }); known.add(p[1] * N + p[0]); break; }
        }
      }
    }
  }
  _wallMoreGates(c, freeStone) {
    const g = this.game, W = this.wall, NRM = [[1, 0], [0, 1], [-1, 0], [0, -1]];
    if (freeStone() < BUILDINGS.gate.cost.stone) return false;
    const sideOf = (x, z) => { const dx = x - W.cx, dz = z - W.cz; return Math.abs(dx) >= Math.abs(dz) ? (dx > 0 ? 0 : 2) : (dz > 0 ? 1 : 3); };
    const along = (s, x, z) => (NRM[s][0] ? z - W.cz : x - W.cx);
    const sum = [0, 0, 0, 0], n = [0, 0, 0, 0];
    for (const v of c.vills) {
      let o = v.order; if (o && o.type === 'return' && o.resume) o = o.resume;
      if (!o || o.type !== 'gather' || o.rt === 'farm' || o.rt === 'pasture') continue;
      if (Math.max(Math.abs(o.x - W.cx), Math.abs(o.z - W.cz)) <= W.R + 1) continue;   // inside the ring
      const s = sideOf(o.x, o.z); if (!W.sides.includes(s)) continue;
      sum[s] += along(s, o.x, o.z); n[s]++;
    }
    for (const s of W.sides) {
      if (n[s] < 3) continue;
      const aim = Math.max(-(W.R - 4), Math.min(W.R - 4, Math.round((sum[s] / n[s] + W.R) / 2) * 2 - W.R));
      const mine = W.gates.filter(gt => !gt.direct && sideOf(gt.t[1][0], gt.t[1][1]) === s && !gt.skip);
      if (mine.length >= 3 || mine.some(gt => Math.abs(along(s, gt.t[1][0], gt.t[1][1]) - aim) <= 8)) continue;
      // the nearest three finished wall pieces side by side to that point
      for (let k = 0; k <= 4; k += 2) for (const t of k ? [aim - k, aim + k] : [aim]) {
        const [nx, nz] = NRM[s], at = tt => (nx ? [W.cx + nx * W.R, W.cz + tt] : [W.cx + tt, W.cz + nz * W.R]);
        const run = [at(t - 2), at(t), at(t + 2)], pcs = run.map(([x, z]) => this._wallAt(x, z));
        if (!pcs.every(b => b && b.type === 'wall' && b.done)) continue;
        if (!g.cmdOpenGate(pcs[0].id, nx ? 2 : 1)) continue;
        W.gates.push({ t: run, rot: nx ? 2 : 1 });
        return true;
      }
    }
    return false;
  }
  // our wall / gate piece whose top-left tile this is (it may not hold that very tile: beside a cliff, a tree, a tower)
  _wallAt(x, z) {
    const g = this.game;
    for (let j = 0; j < 2; j++) for (let i = 0; i < 2; i++) { const b = g.buildingAt(x + i, z + j); if (b && b.owner === this.pid && b.tx === x && b.tz === z && (b.type === 'wall' || b.type === 'gate')) return b; }
    return null;
  }
  _wallKeys(x, z) { const N = this.game.map.size, k = z * N + x; return [k, k + 1, k + N, k + N + 1]; }   // the four tiles of a piece
  // an unfinished piece nobody is building (its builder died, or was taken for other work): send the nearest villager
  _wallHelp(c, pcs) {
    const g = this.game, open = pcs.filter(b => b && !b.done && !b.dead);
    if (!open.length) return false;
    const ids = new Set(open.map(b => b.id));
    for (const v of c.vills) { const o = v.order; if ((o && o.type === 'build' && ids.has(o.targetId)) || (v.queue || []).some(q => q && q.type === 'build' && ids.has(q.targetId))) return false; }
    const b = open[0], v = this._nearestVill(c, b.x, b.z, c.work || null);
    if (!v || !g.cmdBuild([v.id], b.id)) return false;
    if (c.work) { this._release(c.work, v); c.work.build++; }
    this.assignT.set(v.id, g.time);
    return true;
  }
  // place wall / gate pieces with up to n of the nearest villagers as builders
  _wallPlace(c, type, tiles, n, rot = 0) {
    const g = this.game; let sx = 0, sz = 0; for (const [x, z] of tiles) { sx += x; sz += z; } sx /= tiles.length; sz /= tiles.length;
    const ids = [], work = c.work || { list: { food: [], wood: [], gold: [], stone: [] }, idle: [], cnt: {} };
    for (let i = 0; i < n; i++) {
      const v = this._nearestVill(c, sx, sz, work);
      if (!v || ids.includes(v.id)) break;
      ids.push(v.id); if (c.work) this._release(c.work, v); AI_BUSY.add(v);
    }
    for (const id of ids) { const v = g.getEntity(id); if (v) AI_BUSY.delete(v); }
    if (!ids.length) return false;
    const out = g.placeLine(this.pid, type, tiles.map(([x, z]) => [x, z]), ids);
    if (!out || !out.length) return false;
    for (const id of ids) this.assignT.set(id, g.time);
    if (c.work) c.work.build += ids.length;
    for (const id of out) { const b = g.getEntity(id); if (b) { c.blds.push(b); if (type === 'gate' && rot) b.rot = rot; } }
    return true;
  }
  _wallPlan(c) {
    const g = this.game, d = this.d, N = g.map.size, cx = Math.floor(c.home.x), cz = Math.floor(c.home.z), pid = this.pid;
    // radius: the furthest own building near home (Chebyshev, footprint edge) plus room to walk round it
    let ext = 9;
    for (const b of c.blds) {
      if (b.type === 'wall' || b.type === 'gate' || b.type === 'rail' || b.type === 'dock' || b.type === 'tower') continue;
      const r = Math.max(Math.abs(b.tx - cx), Math.abs(b.tx + b.size - 1 - cx), Math.abs(b.tz - cz), Math.abs(b.tz + b.size - 1 - cz));
      if (r <= d.wallRmax) ext = Math.max(ext, r);
    }
    // (the sides toward -x / -z lie one tile nearer than those toward +x / +z: all pieces share one grid of two tiles)
    const R = Math.max(12, Math.min(d.wallRmax, ext + 4) & ~1);
    const F = this._wallFlood(c, cx, cz, R, null), reach = (x, z) => F.at(x, z);
    // sides (0 +x, 1 +z, 2 -x, 3 -z), the ones facing the enemy first
    const NRM = [[1, 0], [0, 1], [-1, 0], [0, -1]], ed = c.edir;
    const sides = [0, 1, 2, 3].sort((a, b) => (NRM[b][0] * ed.x + NRM[b][1] * ed.z) - (NRM[a][0] * ed.x + NRM[a][1] * ed.z) || a - b).slice(0, d.wallSides);
    // tiles next to mines / berries, drop-off buildings, farms or any other own building stay open
    const reach2 = (x, z) => reach(x, z) || reach(x + 1, z) || reach(x, z + 1) || reach(x + 1, z + 1);
    const ok = (x, z) => reach2(x, z) && ok1(x, z) && ok1(x + 1, z) && ok1(x, z + 1) && ok1(x + 1, z + 1);
    const ok1 = (x, z) => {
      if (x < 1 || z < 1 || x > N - 2 || z > N - 2) return false;
      if (this.astra && !this.explored(x,z)) return false;
      for (let j = -2; j <= 2; j++) for (let i = -2; i <= 2; i++) {
        const xx = x + i, zz = z + j; if (xx < 0 || zz < 0 || xx >= N || zz >= N) continue;
        if (this.astra && !this.explored(xx,zz)) continue;
        const rid = g.resAt[zz * N + xx]; if (rid) { const e = g.getEntity(rid); if (e && e.type !== 'tree') return false; }
      }
      for (const b of c.blds) {
        if (b.type === 'wall' || b.type === 'gate' || b.type === 'rail') continue;
        const m = BUILDINGS[b.type].dropoff || b.type === 'farm' || b.type === 'pasture' || b.type === 'towncenter' || b.type === 'dock' ? 2 : 1;
        if (x >= b.tx - m && x < b.tx + b.size + m && z >= b.tz - m && z < b.tz + b.size + m) return false;
      }
      return true;
    };
    const at = (s, t) => { const [nx, nz] = NRM[s]; return nx ? [cx + nx * R, cz + t] : [cx + t, cz + nz * R]; };
    // where villagers gather outside the ring, per side (offset along the side)
    const want = [0, 0, 0, 0], wn = [0, 0, 0, 0];
    for (const v of c.vills) {
      let o = v.order; if (o && o.type === 'return' && o.resume) o = o.resume;
      if (!o || o.type !== 'gather' || o.rt === 'farm' || o.rt === 'pasture') continue;
      const dx = o.x - cx, dz = o.z - cz; if (Math.max(Math.abs(dx), Math.abs(dz)) < R - 2) continue;
      const s = Math.abs(dx) >= Math.abs(dz) ? (dx > 0 ? 0 : 2) : (dz > 0 ? 1 : 3);
      want[s] += NRM[s][0] ? dz : dx; wn[s]++;
    }
    const tiles = [], gates = [], towers = [];
    for (const s of sides) {
      const span = new Set();
      for (let t = -(R - 2); t <= R - 2; t += 2) { const p = at(s, t); if (ok(p[0], p[1])) span.add(t); }
      // the gate: three free pieces in a row, nearest the gatherers outside this side (else toward the enemy / the middle)
      let goal = wn[s] ? want[s] / wn[s] : s === sides[0] ? (NRM[s][0] ? ed.z : ed.x) * R : 0;
      goal = Math.max(-(R - 4), Math.min(R - 4, goal));
      const pickGate = (aim, away, on = span) => {
        let gt = null, gd = Infinity;
        for (const t of on) {
          if (!on.has(t + 2) || !on.has(t + 4) || (away != null && Math.abs(t - away) < 12)) continue;
          if (![t, t + 2, t + 4].every(k => { const p = at(s, k); return g.canPlace('wall', p[0], p[1], pid) && g._wallFree(p[0], p[1]) === 15; })) continue;   // (whole pieces: only those open as a gate)
          { const p = at(s, t + 2), [nx, nz] = NRM[s], x = p[0] + (nx ? 0 : 1), z = p[1] + (nz ? 0 : 1), u = nx + nz > 0; if (!reach(x - (nx ? 1 : 0), z - (nz ? 1 : 0)) || !reach(x + (nx ? 2 : 0), z + (nz ? 2 : 0))) continue; }   // open ground inside and outside
          const dd = Math.abs(t + 2 - aim) + this.rand() * 0.5; if (dd < gd) { gd = dd; gt = t; }
        }
        return gt;
      };
      const gts = []; let g1 = pickGate(goal, null);
      if (g1 == null) {
        // no six clear tiles in a row: a gate closer to mines or own buildings, else (a few openings only) gate pieces in
        // them; a side with neither (a shore, the edge of the map) stays open
        const near = new Set(); for (let t = -(R - 2); t <= R - 2; t += 2) { const p = at(s, t); if (reach2(p[0], p[1])) near.add(t); }
        g1 = pickGate(goal, null, near);
        if (g1 == null) { if (!near.size || near.size > 6) continue; span.clear(); }
      }
      if (g1 != null) gts.push(g1);
      // a long side gets a second gate in its other half (shorter walks for villagers working outside)
      if (g1 != null && d.wallGates2 && span.size >= 14) { const g2 = pickGate(g1 > 0 ? -R / 2 : R / 2, g1); if (g2 != null) gts.push(g2); }
      const rot = NRM[s][0] ? 2 : 1;
      // (2026-12-23) second gates go up after the ring: with the dear 2x2 pieces, seven gates first took all the stone and
      // no wall was ever built. Nemesis keeps the order it was trained with.
      const late = !this.astra && this.difficulty !== 'nightmare';
      gts.forEach((gt, i) => { const o = { t: [at(s, gt), at(s, gt + 2), at(s, gt + 4)], rot }; if (late && i) o.late = true; gates.push(o); });
      // wall pieces from the gates outwards (the parts next to a gate close first)
      // (2026-11-24, owner: "the AI does not know how to connect walls"): stretches of the line left open next to
      // mines, berries or own buildings are closed with gate pieces (own villagers walk through, enemies do not)
      // instead of staying holes; a single piece takes the ring piece next to it, so it stands as a whole gate
      const used = new Set(); for (const gt of gts) for (const k of [gt, gt + 2, gt + 4]) used.add(k);
      const lim = R - 2, open = t => { if (span.has(t) || used.has(t)) return false; const p = at(s, t); return reach2(p[0], p[1]) && g.canPlace('gate', p[0], p[1], pid); };
      for (let t = -lim; t <= lim; t += 2) {
        if (!open(t)) continue;
        let e = t; while (e + 2 <= lim && open(e + 2)) e += 2;
        for (let k = t; k <= e; k += 6) {
          const a = k + 4 > e ? Math.max(-lim, e - 4) : k, run = [];
          for (let q = a; q <= a + 4 && q <= lim; q += 2) if (!used.has(q) && (span.has(q) || open(q))) { run.push(at(s, q)); used.add(q); span.delete(q); }
          if (run.length) gates.push({ t: run, direct: true, rot });
        }
        t = e;
      }
      const gap = t => Math.min(...gts.map(gt => Math.abs(t - gt - 2)));   // (a gate covers t to t + 4)
      const rest = [...span].filter(t => gap(t) > 2).sort((a, b) => gap(a) - gap(b) || a - b);
      for (const t of rest) tiles.push(at(s, t));
    }
    // corners between two walled sides: a tower (toward the enemy first) or a wall piece
    const corners = [];
    for (const s of sides) {
      const s2 = (s + 1) % 4; if (!sides.includes(s2)) continue;
      const ex = cx + (NRM[s][0] || NRM[s2][0]) * R, ez = cz + (NRM[s][1] || NRM[s2][1]) * R, sx = Math.sign(ex - cx), sz = Math.sign(ez - cz);
      const all = [[ex, ez]], fillT = all.filter(([x, z]) => ok(x, z));
      const cg = all.filter(([x, z]) => !ok(x, z) && reach2(x, z) && g.canPlace('gate', x, z, pid));   // (a corner that must stay passable: a gate piece)
      if (cg.length) gates.push({ t: cg, direct: true });
      corners.push({ at: [ex - 1, ez - 1], fillT, score: sx * ed.x + sz * ed.z });
    }
    corners.sort((a, b) => b.score - a.score);
    corners.forEach((k, i) => {
      if (i < d.wallTowers && this.unlocked('building', 'tower')) towers.push({ at: k.at, fillT: k.fillT, fill: false });
      else for (const t of k.fillT) tiles.push(t);
    });
    return { g: 2, cx, cz, R, sides, tiles, gates, towers, bad: [], t0: g.time };
  }
  // flood fill from the town center over the AI's own walkable tiles in a box round the ring, without and with the
  // tiles in blk (a set of z*N+x) blocked: false if anything reachable before (an own building, a villager, the
  // resource it works, a tile on the box's edge) would no longer be reachable
  // the tiles the town center reaches over our walkable ground in the box round a ring (radius R + 6), with the
  // tiles in blk (a set of z*N+x, or null) blocked; at(x, z) reads it
  _wallFlood(c, cx, cz, R, blk, useB, fndPre) {
    const g = this.game, N = g.map.size, pid = this.pid, tc = c.tc;
    const x0 = Math.max(1, cx - R - 6), x1 = Math.min(N - 2, cx + R + 6), z0 = Math.max(1, cz - R - 6), z1 = Math.min(N - 2, cz + R + 6);
    const w = x1 - x0 + 1, h = z1 - z0 + 1, wh = w * h;
    let seen = useB ? this._wfSeenB : this._wfSeenA;
    if (!seen || seen.length < wh) { seen = new Uint8Array(wh); if (useB) this._wfSeenB = seen; else this._wfSeenA = seen; }
    else seen.fill(0, 0, wh);
    let q = this._wfQ;
    if (!q || q.length < wh * 2) q = this._wfQ = new Int32Array(wh * 2);
    let qh = 0, qt = 0;
    let P = g._passMap(pid);
    if (this.astra) {
      // Wall planning must not reveal an unseen blocking structure.
      const visiblePass = new Uint8Array(N*N);
      for (let z=z0; z<=z1; z++) for (let x=x0; x<=x1; x++)
        visiblePass[z*N+x] = this.visible(x,z) ? P[z*N+x] : 1;
      P = visiblePass;
    }
    // (foundations block nobody until they are finished, 2026-11-14; the flood counts them as the walls they become)
    let fnd = fndPre;
    if (!fnd) {
      fnd = this._wfFnd;
      if (!fnd || fnd.length < wh) fnd = this._wfFnd = new Uint8Array(wh);
      else fnd.fill(0, 0, wh);
      const bs = g.buildings;
      for (let bi = 0; bi < bs.length; bi++) {
        const b = bs[bi];
        if (this.astra && b.owner !== pid && !this.visible(b.x,b.z)) continue;
        if (b.done || b.dead || g._solidV(b) !== 1 || b.tx > x1 || b.tz > z1 || b.tx + b.size <= x0 || b.tz + b.size <= z0) continue;
        for (let j = 0; j < b.size; j++) for (let i = 0; i < b.size; i++) { const x = b.tx + i, z = b.tz + j; if (x >= x0 && x <= x1 && z >= z0 && z <= z1) fnd[(z - z0) * w + x - x0] = 1; }
      }
    }
    if (tc) for (let x = tc.tx - 1; x <= tc.tx + tc.size; x++) for (let z = tc.tz - 1; z <= tc.tz + tc.size; z++) {
      if (x >= tc.tx && x < tc.tx + tc.size && z >= tc.tz && z < tc.tz + tc.size) continue;
      if (x < x0 || x > x1 || z < z0 || z > z1) continue;
      const k = (z - z0) * w + x - x0;
      if (!seen[k] && P[z * N + x] === 1 && !fnd[k] && !(blk && blk.has(z * N + x))) { seen[k] = 1; q[qt++] = x; q[qt++] = z; }
    }
    while (qh < qt) {
      const qx = q[qh++], qz = q[qh++];
      for (let dz = -1; dz <= 1; dz++) {
        const nz = qz + dz;
        if (nz < z0 || nz > z1) continue;
        const row = (nz - z0) * w, gRow = nz * N;
        for (let dx = -1; dx <= 1; dx++) {
          if (!dx && !dz) continue;
          const nx = qx + dx;
          if (nx < x0 || nx > x1) continue;
          const k = row + nx - x0;
          if (seen[k] || fnd[k]) continue;
          const gk = gRow + nx;
          if (P[gk] !== 1 || (blk && blk.has(gk))) continue;
          if (dx && dz) {
            const k1 = (qz - z0) * w + nx - x0, gk1 = qz * N + nx;
            if (fnd[k1] || P[gk1] !== 1 || (blk && blk.has(gk1))) continue;
            const k2 = row + qx - x0, gk2 = gRow + qx;
            if (fnd[k2] || P[gk2] !== 1 || (blk && blk.has(gk2))) continue;
          }
          seen[k] = 1; q[qt++] = nx; q[qt++] = nz;
        }
      }
    }
    return { x0, x1, z0, z1, w, seen, fnd, at: (x, z) => x >= x0 && x <= x1 && z >= z0 && z <= z1 && seen[(z - z0) * w + x - x0] === 1 };
  }
  _wallSafe(c, blk, faPre) {
    const g = this.game, W = this.wall, N = g.map.size;
    if (!W || !c.tc) return false;
    const FA = faPre || this._wallFlood(c, W.cx, W.cz, W.R, null, false, null);
    const FB = this._wallFlood(c, W.cx, W.cz, W.R, blk, true, FA.fnd);
    const { x0, x1, z0, z1, w } = FA, sA = FA.seen, sB = FB.seen;
    const atA = (x, z) => x >= x0 && x <= x1 && z >= z0 && z <= z1 && sA[(z - z0) * w + x - x0] === 1;
    const atB = (x, z) => x >= x0 && x <= x1 && z >= z0 && z <= z1 && sB[(z - z0) * w + x - x0] === 1;
    const near = (s, bx, bz, sz) => {
      const lx0 = bx - 1 < x0 ? x0 : bx - 1, lx1 = bx + sz > x1 ? x1 : bx + sz;
      const lz0 = bz - 1 < z0 ? z0 : bz - 1, lz1 = bz + sz > z1 ? z1 : bz + sz;
      for (let z = lz0; z <= lz1; z++) {
        const row = (z - z0) * w - x0;
        for (let x = lx0; x <= lx1; x++) if (s[row + x] === 1) return true;
      }
      return false;
    };
    for (let i = 0; i < c.blds.length; i++) {
      const b = c.blds[i];
      if (b.dead || b.type === 'wall' || b.type === 'gate' || b.type === 'rail') continue;
      if (b.tx + b.size < x0 || b.tx > x1 || b.tz + b.size < z0 || b.tz > z1) continue;
      if (near(sA, b.tx, b.tz, b.size) && !near(sB, b.tx, b.tz, b.size)) return false;
    }
    for (let i = 0; i < c.vills.length; i++) {
      const v = c.vills[i], vx = v.x | 0, vz = v.z | 0;
      if (!blk.has(vz * N + vx) && atA(vx, vz) && !atB(vx, vz)) return false;
      let o = v.order; if (o && o.type === 'return' && o.resume) o = o.resume;
      const t = o && o.targetId != null ? g.getEntity(o.targetId) : null;
      if (t && !t.dead && t.kind === 'resource') { const rx = t.x | 0, rz = t.z | 0; if (near(sA, rx, rz, 1) && !near(sB, rx, rz, 1)) return false; }
    }
    const r0 = 0, r1 = (z1 - z0) * w;
    for (let x = 0; x < w; x++) {
      if (sA[r0 + x] === 1 && sB[r0 + x] !== 1) return false;
      if (sA[r1 + x] === 1 && sB[r1 + x] !== 1) return false;
    }
    for (let z = 0, lim = z1 - z0; z <= lim; z++) {
      const row = z * w;
      if (sA[row] === 1 && sB[row] !== 1) return false;
      if (sA[row + w - 1] === 1 && sB[row + w - 1] !== 1) return false;
    }
    return true;
  }
  // a new building must not stand on the planned ring (or a corner tower's spot) nor in front of / behind a gate
  // (a town center or a castle whose middle stands on or outside the ring line may cover the band: the wall runs into
  //  it from both sides, the building - solid, as a player would set it - closes the ring there itself; it still keeps
  //  clear of the gates)
  _wallClash(tx, tz, size, type) {
    const W = this.wall; if (!W) return false;
    for (const gt of W.gates) { const [mx, mz] = gt.t[gt.t.length >> 1]; if (tx - 4 <= mx && tx + size + 3 >= mx && tz - 4 <= mz && tz + size + 3 >= mz) return true; }
    if ((type === 'towncenter' || type === 'castle') && Math.max(Math.abs(tx + size / 2 - W.cx), Math.abs(tz + size / 2 - W.cz)) >= W.R) return false;
    // (the footprint and its rim all inside the ring or all outside it: most of the spots findSpot asks about)
    const x0 = tx - 1 - W.cx, x1 = tx + size - W.cx, z0 = tz - 1 - W.cz, z1 = tz + size - W.cz;
    if (Math.max(-x0, x1, -z0, z1) < W.R - 2 || Math.max(x0, -x1, z0, -z1) > W.R + 2) return false;
    for (let z = tz - 1; z <= tz + size; z++) for (let x = tx - 1; x <= tx + size; x++) {
      const r = Math.max(Math.abs(x - W.cx), Math.abs(z - W.cz));
      if (r >= W.R - 2 && r <= W.R + 2) {
        const s = Math.abs(x - W.cx) >= Math.abs(z - W.cz) ? (x > W.cx ? 0 : 2) : (z > W.cz ? 1 : 3);
        if (W.sides.includes(s)) return true;
      }
    }
    return false;
  }

  // ---------- placement ----------
  // fine: 0 = coarse grid (default, fast), 1 = every tile (step 1), 2 = every tile and ignore planned wall clash
  findSpot(type, cx, cz, minR, maxR, dir, fine = 0) {
    const g = this.game, def = BUILDINGS[type];
    if (!def) return null;
    // (big footprints - the 12x12 farm - on a finer grid: on a coarse one a free spot rarely lines up; an odd size from
    // 5 up on a grid of half its size plus one - 7 -> 4, 9 -> 5 - so two of a kind still keep a tile between them; a 4x4
    // camp searched close to its deposit on a 2-grid, as the 3x3 one was: on a 5-grid the few tiles there rarely line up)
    const N = g.map.size, size = def.size || 1, step = fine ? 1 : size >= 12 ? 3 : size <= 3 || type === 'tower' || (size === 4 && maxR <= 8) ? 2 : size & 1 ? (size + 1) / 2 : size + 1;   // (towers too: a coarse grid round a camp or in a full town has a handful of spots)
    const bx = Math.floor(cx), bz = Math.floor(cz), land = this._homeX != null ? g.landAt(this._homeX, this._homeZ) : 0;   // (only on home's own piece of land: no builder walks to another island)
    for (let r = minR; r <= maxR; r++) {
      const cands = [];
      for (let dx = -r; dx <= r; dx++) {
        // (the ring only: between its two sides just the first and the last tile of a row)
        for (let dz = -r, dzs = dx === -r || dx === r ? 1 : 2 * r; dz <= r; dz += dzs) {
          const tx = bx + dx, tz = bz + dz;
          if (tx < 2 || tz < 2 || tx + size > N - 2 || tz + size > N - 2) continue;
          if (land && g.landAt(tx, tz) !== land) continue;
          // (dir.home / dir.lim: no further from home than that - a front building stays on the home side of its point)
          if (dir && dir.home && d2(tx + size / 2, tz + size / 2, dir.home.x, dir.home.z) > dir.lim * dir.lim) continue;
          if (step > 1 && (((tx % step) + step) % step !== 0 || ((tz % step) + step) % step !== 0)) continue;
          const L = dhypot(dx, dz) || 1;
          cands.push([tx, tz, (dir ? -(dx * dir.x + dz * dir.z) / L : 0) + this.rand() * 0.8]);
        }
      }
      cands.sort((a, b) => a[2] - b[2]);
      for (const [tx, tz] of cands) {
        if (dir && r > minR + 2) { /* keep looking along preferred side first */ }
        // (seen ground only - its centre, or for a big footprint one of its corners: a 12x12 farm's centre lies
        //  beyond the base's sight even when its near corner is right at the edge of it)
        const seen = this.explored(tx + size / 2, tz + size / 2) || (size >= 6 && [[0, 0], [size, 0], [0, size], [size, size]].some(([ox, oz]) => this.explored(tx + ox, tz + oz)));
        if (seen && (fine >= 2 || !(this.wall && this._wallClash(tx, tz, size, type))) && !this._lostNear(tx + size / 2, tz + size / 2, size / 2) && this.safe(() => g.canPlace(type, tx, tz, this.pid))) return { tx, tz };
      }
    }
    return null;
  }

  // (nightmare) towers shoulder to shoulder across the side the enemy comes from, the way human players build them:
  // paid like any building, one at a time, never while saving for the next age
  _lineAt(c) { const e = c.edir, R = this.d.lineR || 15; return { x: c.home.x + e.x * R, z: c.home.z + e.z * R, px: -e.z, pz: e.x }; }
  _lineHave(c) {
    if (!c.edir) return 0;
    const L = this._lineAt(c), r = 3 + (this.d.towerLine[c.age] || 0) * 1.6; let n = 0;
    for (const b of c.blds) if (b.type === 'tower' && !b.dead && d2(b.x, b.z, L.x, L.z) < r * r) n++;
    return n;
  }
  _towerLine(c, free) {
    const want = this.d.towerLine[c.age] || 0; if (!want || this._lineHave(c) >= want) return;
    const tc = BUILDINGS.tower.cost;
    if (!c.can(tc) || free('wood') < (tc.wood || 0) + 60 || Math.min(free('stone'), this._defStone(c)) < (tc.stone || 0)) return;
    const L = this._lineAt(c);
    // next free slot along the line: 0, +4, -4, +8, -8 ... tiles (a tower is 4 wide)
    for (let k = 0; k < want + 4; k++) {
      const off = (k % 2 ? 1 : -1) * Math.ceil(k / 2) * 4, x = L.x + L.px * off, z = L.z + L.pz * off;
      if (c.blds.some(b => b.type === 'tower' && d2(b.x, b.z, x, z) < 3.4 * 3.4)) continue;
      if (this.tryBuild(c, 'tower', 0, 1, { x, z }, 1)) { c.pendingB++; return; }
    }
  }

  tryBuild(c, type, minR, maxR, at, nBuilders, dir, fine = 0) {
    const g = this.game, def = BUILDINGS[type];
    this.noSpot = false;
    if (!def || !this.unlocked('building', type) || !g.canAfford(this.pid, def.cost)) return false;
    const small = type === 'farm' || type === 'pasture';
    if (!small && type !== 'towncenter' && c.work && c.work.build >= Math.max(3, Math.ceil(c.vills.length * 0.16))) return false;
    const ctr = at || c.home;
    const key = type + ':' + maxR + ':' + fine + ':' + Math.round(ctr.x / 4) + ':' + Math.round(ctr.z / 4);
    // (noSpot: this call found no free spot - not a builder or resource shortfall - for callers that fall back further)
    if (this.failPlace[key] && g.time - this.failPlace[key] < 20) { this.noSpot = true; return false; }
    const size = def.size || 1;
    const spot = this.findSpot(type, ctr.x - size / 2, ctr.z - size / 2, minR, maxR, dir, fine);
    if (!spot) { this.failPlace[key] = g.time; this.noSpot = true; return false; }
    const cx = spot.tx + size / 2, cz = spot.tz + size / 2;
    const work = c.work;
    const ids = [];
    const n = nBuilders || (size >= 3 ? 2 : 1);
    for (let i = 0; i < n; i++) {
      const v = this._nearestVill(c, cx, cz, work || { list: { food: [], wood: [], gold: [], stone: [] }, idle: [], cnt: {} }, true);
      if (!v || ids.includes(v.id)) break;
      ids.push(v.id);
      if (work) this._release(work, v);
      AI_BUSY.add(v);
    }
    if (!ids.length) return false;
    const id = g.placeBuilding(this.pid, type, spot.tx, spot.tz, ids);
    for (const vid of ids) { const v = g.getEntity(vid); if (v) AI_BUSY.delete(v); }
    if (id == null || id === false) { this.failPlace[key] = g.time; return false; }
    for (const vid of ids) this.assignT.set(vid, g.time);
    if (c.work) c.work.build += ids.length;
    const b = g.getEntity(id); if (b) c.blds.push(b);
    if (BUILDINGS[type].dropoff) this._idxDirty = true;
    return true;
  }

  // drop-off camps next to far-away resources (wood / mines). Capped (2026-11-14, the AI used to build hundreds):
  // at most _campCap() lumber camps and as many mine camps, a lumber camp only beside a real forest (CAMP_TREES
  // trees close by) and a mine camp beside a deposit, never within CAMP_GAP tiles of another camp of its kind.
  // No more mills (legacy): food goes to the town center / a storage.
  camps(c) {
    const { blds, vills } = c;
    if (vills.length < 4) return false;
    const CAMPS = [['lumbercamp', ['wood'], 6], ['minecamp', ['stone', 'gold'], 5]];
    for (const [type, kinds, far] of CAMPS) {
      const def = BUILDINGS[type];
      if (!def || blds.some(b => b.type === type && !b.done) || !this.unlocked('building', type)) continue;
      if (this.countB(c, type) >= this._campCap() || !c.can(def.cost)) continue;
      let n = 0, sx = 0, sz = 0;
      const drops = blds.filter(b => { const dd = BUILDINGS[b.type].dropoff; return dd && kinds.some(k => dd.includes(k)); });
      for (const v of vills) {
        let o = v.order; if (o && o.type === 'return') o = o.resume;
        if (!o || o.type !== 'gather' || o.rt === 'farm' || o.rt === 'pasture' || !kinds.includes(o.res)) continue;
        let near = Infinity; for (const b of drops) near = Math.min(near, Math.sqrt(d2(b.x, b.z, o.x, o.z)) - b.size / 2);
        if (near < far) continue;
        n++; sx += o.x; sz += o.z;
      }
      if (n < 2) continue;
      const at = this._campSite(c, type, { x: sx / n, z: sz / n });
      if (at && this.tryBuild(c, type, 0, 6, at, 1)) return true;
    }
    return false;
  }
  _campCap() { return (this.game.map.size >= 448 ? 4 : 3) + (this.d.campX || 0); }
  // may a camp of this type stand by the resource at (x, z): no camp of its kind within CAMP_GAP, a real forest /
  // a deposit around it (explored tiles only), no fresh ruin there
  _campOk(c, type, x, z) {
    const g = this.game, N = g.map.size, lumber = type === 'lumbercamp';
    if (c.blds.some(b => b.type === type && d2(b.x, b.z, x, z) < CAMP_GAP * CAMP_GAP)) return false;
    if (this._lostNear(x, z)) return false;
    const R = lumber ? 6 : 4, need = lumber ? CAMP_TREES : CAMP_MINES;
    let n = 0;
    for (let tz = Math.max(0, Math.floor(z - R)); tz <= Math.min(N - 1, Math.floor(z + R)); tz++) for (let tx = Math.max(0, Math.floor(x - R)); tx <= Math.min(N - 1, Math.floor(x + R)); tx++) {
      const id = g.resAt[tz * N + tx]; if (!id) continue;
      const e = g.entities.get(id); if (!e || e.dead || !(e.amount > 0)) continue;
      if (lumber ? e.type !== 'tree' : e.type !== 'stone' && e.type !== 'gold') continue;
      if (d2(e.x, e.z, x, z) > R * R || !this.explored(e.x, e.z)) continue;
      if (++n >= need) return true;
    }
    return false;
  }
  // where to put a camp: by the known resource nearest 'at' (within 10; at = null: nearest home) that passes
  // _campOk, a little toward home; null when none qualifies or the cap is reached
  _campSite(c, type, at) {
    if (this.countB(c, type) >= this._campCap()) return null;
    const idx = this._resIndex(c), list = type === 'lumbercamp' ? idx.tree : idx.gold.concat(idx.stone);
    const ref = at || c.home, cand = [];
    for (const e of list) {
      if (e.dead || !(e.amount > 0) || this._unsafe(e.x, e.z)) continue;
      const dd = d2(e.x, e.z, ref.x, ref.z); if (at ? dd > 10 * 10 : dd > 34 * 34) continue;
      cand.push([dd, e.id, e]);
    }
    cand.sort((p, q) => p[0] - q[0] || p[1] - q[1]);
    for (let i = 0; i < cand.length && i < 24; i++) {
      const e = cand[i][2]; if (!this._campOk(c, type, e.x, e.z)) continue;
      const hx = c.home.x - e.x, hz = c.home.z - e.z, hl = dhypot(hx, hz) || 1;
      // (the camp's middle half its size plus a tile from the deposit, toward home: 2.5 for the 3x3, 3 for the 4x4)
      const off = (BUILDINGS[type].size || 3) / 2 + 1;
      return { x: e.x + hx / hl * off, z: e.z + hz / hl * off };
    }
    return null;
  }

  // sell what floats well above the shopping list for what is short
  market(c) {
    const g = this.game, me = c.me;
    if (!c.blds.some(b => b.type === 'market' && b.done)) return;
    const s = c.shop || {}, R = c.reserve || {};
    for (let i = 0; i < 3; i++) {
      let buy = null, bd = 99;
      for (const k of RK) { const dd = (s[k] || 0) + (R[k] || 0) - (me.res[k] || 0); if (dd > bd) { bd = dd; buy = k; } }
      // lopsided surplus: a resource nearly empty while another piles up, even if nothing is listed yet
      if (!buy && c.surge) { let lo = 350; for (const k of ['wood', 'food', 'gold']) if ((me.res[k] || 0) < lo) { lo = me.res[k] || 0; buy = k; } }
      if (!buy) return;
      let sell = null, sv = 0;
      for (const k of RK) {
        if (k === buy) continue;
        // what is held beyond its own 2-minute need (with a margin that is wider for weaker players)
        const extra = (me.res[k] || 0) - (s[k] || 0) * this.d.tradeMul - 250 - (R[k] || 0);
        if (extra >= 100 && extra > sv) { sv = extra; sell = k; }
      }
      if (!sell || !g.trade(this.pid, sell, buy)) return;
      this.trades++;
    }
  }

  // ---------- railway (age 4): two stations 14-20 tiles apart + a rail line between them ----------
  _railAI(c) {
    if (!this.d.rails) return;
    const { g, me, blds, vills } = c;
    if (me.age < 4 || vills.length < 10 || !BUILDINGS.station || !this.unlocked('building', 'station')) return;
    if (g.time - (this.railT || 0) < 8) return; this.railT = g.time;
    if (this.railFail && g.time - this.railFail < 60) return;
    const res = me.res; if ((res.wood || 0) < 500 || (res.stone || 0) < 300) return;
    if (!c.can(BUILDINGS.station.cost)) return;
    const sts = blds.filter(b => b.type === 'station');
    if (sts.some(b => !b.done) || blds.some(b => b.type === 'rail' && !b.done)) return;
    const pairs = this.safe(() => g.railPairs()) || [];
    const myPairs = pairs.filter(p => p.owner === this.pid);
    const unpaired = sts.filter(b => !myPairs.some(p => p.a === b.id || p.b === b.id));
    if (!unpaired.length && myPairs.length >= this.d.rails) return;
    if (unpaired.length === 0) { if (!this.tryBuild(c, 'station', 7, 18, c.home, 2, { x: -c.edir.x, z: -c.edir.z })) this.railFail = g.time; return; }
    if (unpaired.length === 1) {
      const s = unpaired[0], a0 = datan2(s.z - c.home.z, s.x - c.home.x);
      for (const da of [Math.PI / 2, -Math.PI / 2, 0, Math.PI]) {
        const a = a0 + da, at = { x: s.x + dcos(a) * 17, z: s.z + dsin(a) * 17 };
        const spot = this.findSpot('station', at.x - 1.5, at.z - 1.5, 0, 3);
        if (!spot) continue;
        const dd = dhypot(spot.tx + 1.5 - s.x, spot.tz + 1.5 - s.z); if (dd < 14 || dd > 21) continue;
        const b = vills.slice().sort((p, q) => d2(p.x, p.z, at.x, at.z) - d2(q.x, q.z, at.x, at.z)).slice(0, 2).map(v => v.id);
        if (g.placeBuilding(this.pid, 'station', spot.tx, spot.tz, b) != null) return;
      }
      this.railFail = g.time; return;
    }
    const fin = unpaired.filter(b => b.done);
    if (fin.length < 2) return;
    const A = fin[0], B = fin.slice(1).sort((p, q) => d2(p.x, p.z, A.x, A.z) - d2(q.x, q.z, A.x, A.z))[0];
    const adj = (s, o) => g._railAdj(s).sort((p, q) => d2(p[0] + 0.5, p[1] + 0.5, o.x, o.z) - d2(q[0] + 0.5, q[1] + 0.5, o.x, o.z));
    const N = g.map.size, own = new Set(blds.filter(b => b.type === 'rail').map(b => b.tz * N + b.tx));
    const okT = (x, z) => own.has(z * N + x) || g.canPlace('rail', x, z, this.pid);
    for (const sa of adj(A, B).slice(0, 3)) for (const sb of adj(B, A).slice(0, 3)) for (const xFirst of [true, false]) {
      const tiles = []; let x = sa[0], z = sa[1]; tiles.push([x, z]);
      const mvX = () => { while (x !== sb[0]) { x += Math.sign(sb[0] - x); tiles.push([x, z]); } }, mvZ = () => { while (z !== sb[1]) { z += Math.sign(sb[1] - z); tiles.push([x, z]); } };
      if (xFirst) { mvX(); mvZ(); } else { mvZ(); mvX(); }
      if (!tiles.every(t => okT(t[0], t[1]))) continue;
      const todo = tiles.filter(t => !own.has(t[1] * N + t[0]));
      const cost = BUILDINGS.rail.cost; if (!g.canAfford(this.pid, { wood: (cost.wood || 0) * todo.length, stone: (cost.stone || 0) * todo.length })) return;
      const mid = tiles[tiles.length >> 1];
      const b = vills.slice().sort((p, q) => d2(p.x, p.z, mid[0], mid[1]) - d2(q.x, q.z, mid[0], mid[1])).slice(0, 3).map(v => v.id);
      g.placeLine(this.pid, 'rail', todo, b); return;
    }
    this.railFail = g.time;
  }

  // ---------- naval: one dock if (explored) water + fish lie near home, fishing boats, a few guard warships ----------
  _navAI(c) {
    const { g, me, blds, units, vills } = c;
    if (!BUILDINGS.dock || !UNITS.fishboat || typeof g._navShoals !== 'function') return;
    if (g.time - (this.navT || 0) < 5) return; this.navT = g.time;
    if (this.navNo && g.time < this.navNo) return;
    const docks = blds.filter(b => b.type === 'dock');
    if (docks.length) this.navTries = 0;   // (the 3-try limit is for spots that never work: a dock lost to enemy ships is rebuilt)
    const shoals = g._navShoals().filter(s => this.explored(s.x, s.z));
    if (!docks.length) {
      const cut = this._seaMode(c);
      if ((me.age > 1 && !cut) || vills.length < 6 || !this.unlocked('building', 'dock') || !c.can(BUILDINGS.dock.cost)) return;
      if ((this.navTries || 0) >= 3) { this.navNo = Infinity; return; }
      if (!cut && !shoals.some(s => d2(s.x, s.z, c.home.x, c.home.z) < 32 * 32)) { this.navNo = g.time + 60; return; }
      // (owner 2026-12-18 "adalı mapleri tüm yapay zekalar bilemiyor": on a 256 islands map the sea is 27-32 tiles from
      // the town centre, the search stopped at 25, so no AI ever built a dock, a transport or a landing) at sea it looks
      // up to 60 tiles out; only tiles with water next to the footprint are tried
      const R = cut ? 60 : 25, N = g.map.size, T = g.map.tiles, ds = BUILDINGS.dock.size;
      const wet = (tx, tz) => { for (let z = tz - 1; z <= tz + ds; z++) for (let x = tx - 1; x <= tx + ds; x++) { if (x < 0 || z < 0 || x >= N || z >= N) continue; const t = T[z * N + x]; if (t === 3 || t === 4) return true; } return false; };
      const hx = Math.floor(c.home.x), hz = Math.floor(c.home.z), dh = ds / 2; let best = null, bd = 1e9;
      for (let tz = hz - R; tz <= hz + R; tz++) for (let tx = hx - R; tx <= hx + R; tx++) {
        const dd = d2(tx + dh, tz + dh, c.home.x, c.home.z); if (dd > R * R || dd >= bd) continue;
        if (!this.explored(tx + dh, tz + dh) || !wet(tx, tz) || (c.land && !g.landNear(c.land, tx + dh, tz + dh, dh))) continue;
        if (this.safe(() => g.canPlace('dock', tx, tz, this.pid))) { best = { tx, tz }; bd = dd; }
      }
      if (!best) { this.navNo = g.time + 90; return; }
      this.navTries = (this.navTries || 0) + 1;
      const b = vills.slice().filter(v => !v.order || v.order.type !== 'build').sort((p, q) => d2(p.x, p.z, best.tx, best.tz) - d2(q.x, q.z, best.tx, best.tz)).slice(0, 2).map(v => v.id);
      g.placeBuilding(this.pid, 'dock', best.tx, best.tz, b);
      return;
    }
    const dock = docks.find(b => b.done); if (!dock) return;
    const boats = units.filter(u => u.type === 'fishboat'), war = units.filter(u => UNITS[u.type] && UNITS[u.type].naval && UNITS[u.type].atk > 0);
    const wantBoats = this.difficulty === 'easy' ? 2 : this.difficulty === 'normal' ? 3 : this.nm ? 5 : 4;
    const wantWar = this.difficulty === 'easy' ? 1 : this.difficulty === 'normal' ? 3 : this.nm ? 7 : 5;   // (warships that contest the sea)
    const cut = this._seaMode(c), tps = units.filter(u => u.type === 'transport');
    for (const b of boats) if (!b.order) { const s = this._shoalNear(shoals, dock); if (s) g.cmdGather([b.id], s.id); }
    if (!(dock.queue || []).length) {
      // (owner 2026-12-18) several transports, so a landing is one big wave instead of ten men at a time
      // (owner 2026-12-18 "tüm kolay normal olan da bilmesi lazım": easy lands too, with one transport)
      const wantTp = this.d.tpN || (this.difficulty === 'easy' || this.difficulty === 'normal' ? 1 : this.nm ? 4 : 3);
      const needT = cut && UNITS.transport && me.age >= 1 && tps.length < wantTp && (!tps.length || war.length >= 2) && c.pool.length >= 4 + tps.length * 8 && this.unlocked('unit', 'transport');
      if (boats.length < wantBoats && shoals.length && !(needT && boats.length >= 2)) { if (c.can(UNITS.fishboat.cost)) g.train(dock.id, 'fishboat'); }
      // island map: transports to land the army on the enemy's coast
      else if (needT) { if (c.can(UNITS.transport.cost)) g.train(dock.id, 'transport'); }
      else if (me.age >= 1 && war.length < wantWar) {
        for (const id of ['ironclad', 'galleon', 'galley']) { const ud = UNITS[id]; if (ud && this.unlocked('unit', id) && c.can(ud.cost)) { g.train(dock.id, id); break; } }
      }
    }
    this._navTowers(c, dock);
    if (!war.length) return;
    let tgt = null, td = 20 * 20;
    for (const m of this.mem.values()) { if (m.kind !== 'unit' || !m.naval || m.st !== this.vstamp || !this.game.entities.has(m.id)) continue; const dd = d2(m.x, m.z, dock.x, dock.z); if (dd < td) { td = dd; tgt = m; } }
    // hurt warships go home to the dock and guard it
    const hurt = war.filter(w => w.hp < w.maxHp * 0.4), hs = hurt.length ? g._navShore(dock.x, dock.z, this.pid, 6, true) : null;
    if (hs) { const h = hurt.filter(w => d2(w.x, w.z, hs.wx, hs.wz) > 4 * 4 && !(w.order && w.order.type === 'move')).map(w => w.id); if (h.length) g.cmdMove(h, hs.wx, hs.wz); }
    const fit = war.filter(w => w.hp >= w.maxHp * 0.4), free = fit.filter(w => !w.order || w.order.auto);
    if (tgt && !(g.isPeace && g.isPeace())) { const f = free.filter(w => !(w.order && w.order.targetId === tgt.id)); if (f.length) g.cmdAttack(f.map(w => w.id), tgt.id); return; }
    // (owner 2026-12-18 "savaş gemileriyle bir açıklık oluşturup oradan çıkarma yapabilirler") while a landing is on its
    // way the warships sail to the beach first and fight whatever is there; the transports wait for them (_ferryAI)
    const fe = this.ferry;
    if (fe && fe.wx != null && (fe.phase === 'clear' || fe.phase === 'sail') && fit.length) {
      const go = fit.filter(w => !(w.order && w.order.targetId != null) && d2(w.x, w.z, fe.wx, fe.wz) > 4 * 4 && !(w.order && w.order.x === fe.wx && w.order.z === fe.wz));
      if (go.length) g.cmdAttackMove(go.map(w => w.id), fe.wx, fe.wz);
      return;
    }
    if (this._navBombard(c, fit, dock)) return;
    const s = this._shoalNear(shoals, dock), gx = s ? s.x : dock.x, gz = s ? s.z : dock.z;
    const idle = war.filter(w => !w.order && d2(w.x, w.z, gx, gz) > 8 * 8);
    if (idle.length) g.cmdMove(idle.map(w => w.id), gx, gz);
  }

  // a tower or two next to our dock once enemy warships have been seen near our coast
  _navTowers(c, dock) {
    const g = this.game, want = this.difficulty === 'easy' ? 1 : this.nm ? 3 : 2;
    if (g.time - (this.navTowT || 0) < 20) return; this.navTowT = g.time;
    let seen = false;
    for (const m of this.mem.values()) if (m.kind === 'unit' && m.naval && m.mil && g.time - m.t < 90 && (d2(m.x, m.z, dock.x, dock.z) < 30 * 30 || d2(m.x, m.z, c.home.x, c.home.z) < 30 * 30)) { seen = true; break; }
    if (!seen) return;
    const n = c.blds.filter(b => (b.type === 'tower' || b.type === 'castle') && d2(b.x, b.z, dock.x, dock.z) < 9 * 9).length;
    const tc = BUILDINGS.tower.cost, freeW = (c.me.res.wood || 0) - (c.reserve.wood || 0);
    if (n < want && !c.ready && c.phase !== 'save' && this._defStone(c) >= (tc.stone || 0) && c.can(tc) && freeW >= (tc.wood || 0) + 100 && this.tryBuild(c, 'tower', 2, 6, { x: dock.x, z: dock.z }, 1)) c.pendingB = (c.pendingB || 0) + 1;
  }

  // warships shell enemy buildings in reach of the water: pick the remembered building nearest our dock that has a
  // water tile within the ship's range, sail there, then attack it
  _navBombard(c, war, dock) {
    const g = this.game;
    if (g.isPeace && g.isPeace()) return false;
    if (war.length < (this.top ? 1 : 2)) return false;
    const big = war.filter(w => w.type === 'galleon' || w.type === 'ironclad'), use = big.length ? big : war;
    const R = Math.max(3, Math.floor((Math.min(...use.map(w => effectiveRange('unit', w.type, c.me))) - 0.5) * 0.7));
    let b = this.bomb && this.mem.get(this.bomb.id);
    if (!b || this.bomb.R !== R) {
      this.bomb = null; b = null;
      if (g.time - (this.bombT || 0) < 10) return false; this.bombT = g.time;
      const bad = this.bombBad || (this.bombBad = {}), list = [];
      for (const m of this.mem.values()) if (m.kind === 'building' && m.type !== 'wall' && m.type !== 'rail' && !(bad[m.id] >= R)) list.push(m);
      list.sort((p, q) => d2(p.x, p.z, dock.x, dock.z) - d2(q.x, q.z, dock.x, dock.z) || p.id - q.id);
      for (const m of list.slice(0, 12)) {
        const s = g._navShore(m.x, m.z, this.pid, R, true);
        if (!s) { bad[m.id] = R; continue; }
        this.bomb = { id: m.id, R, wx: s.wx, wz: s.wz }; b = m; break;
      }
      if (!b) return false;
    }
    const t = g.entities.get(b.id);
    for (const w of use) {
      if (w.order && w.order.targetId === b.id) continue;
      const rr = effectiveRange('unit', w.type, c.me) + (b.size || 1) * 0.5;
      if (t && !t.dead && d2(w.x, w.z, b.x, b.z) <= rr * rr) g.cmdAttack([w.id], b.id);
      else if (!(w.order && w.order.type === 'move')) g.cmdMove([w.id], this.bomb.wx, this.bomb.wz);
    }
    this.stats.bombards = (this.stats.bombards || 0) + 1;
    return true;
  }

  // true when no foe's start can be reached over land from home (islands; shallow fords count as land). Computed once.
  _navCut(c) {
    if (this.navCutV != null) return this.navCutV;
    const g = this.game, m = g.map, N = m.size, T = m.tiles, seen = new Uint8Array(N * N);
    const land = i => T[i] !== 4 && T[i] !== 5;
    const me = c.me, s0 = Math.floor(me.startZ) * N + Math.floor(me.startX), st = [s0]; seen[s0] = 1;
    while (st.length) {
      const i = st.pop(), x = i % N, z = (i / N) | 0;
      for (let k = 0; k < 4; k++) {
        const nx = x + (k === 0 ? 1 : k === 1 ? -1 : 0), nz = z + (k === 2 ? 1 : k === 3 ? -1 : 0);
        if (nx < 1 || nz < 1 || nx >= N - 1 || nz >= N - 1) continue;
        const j = nz * N + nx; if (seen[j] || !land(j)) continue; seen[j] = 1; st.push(j);
      }
    }
    let cut = false, any = false;
    g.players.forEach((p, i) => {
      if (i === this.pid || !p || !this.foe(i) || p.startX == null) return; any = true;
      const px = Math.floor(p.startX), pz = Math.floor(p.startZ); let r = false;
      for (let j = -3; j <= 3 && !r; j++) for (let k = -3; k <= 3 && !r; k++) { const x = px + k, z = pz + j; if (x >= 0 && z >= 0 && x < N && z < N && seen[z * N + x]) r = true; }
      if (!r) cut = true;
    });
    this.navCutV = any && cut;
    return this.navCutV;
  }

  // islands map (the generator always leaves a ford, but the sea is the short way) or no land path at all
  _seaMode(c) { return this._navCut(c) || this.game.cfg.mapType === 'islands'; }

  // island maps: fill the transport with soldiers at home, sail to the coast nearest the enemy base, unload
  // them there and hand them over as a push group
  _ferryAI(c) {
    const g = this.game, now = g.time;
    if (g.isPeace && g.isPeace()) return;
    if (typeof g.cmdBoard !== 'function' || !this._seaMode(c)) return;
    const cut = this._navCut(c);   // (cut off: every push goes by sea; else landings come on their own timer beside the land pushes)
    if (this.nextFerry == null) this.nextFerry = (this.d.pushFrom + 2) * MIN;
    if (now - (this.ferryT || 0) < 2) return; this.ferryT = now;
    const f = this.ferry;
    if (f && !f.tids) f.tids = f.tid != null ? [f.tid] : [];   // (a save from before several transports)
    const all = c.units.filter(u => u.type === 'transport');
    if (f) {
      f.tids = f.tids.filter(id => all.some(t => t.id === id));
      if (!f.tids.length) { this.ferry = null; this.nextFerry = now + this.d.pushGap; return; }
    }
    if (!all.length) return;
    if (!f) {
      // (a landed group cannot walk home from the other island and stays in its fight: it does not hold the next wave)
      if (this._baseThreat || (cut ? now < this.nextPush || this.groups.some(gr => gr.kind === 'push' && !gr.sea) : now < this.nextFerry)) return;
      if (this.d.attackAge && c.age < this.d.attackAge) return;
      // (owner 2026-12-18) every transport sails together: one wave as big as the push, not ten men at a time
      const room = all.reduce((n, t) => n + Math.max(0, g.transportCapacity(t) - (t.cargo || []).length), 0);
      const want = Math.min(room, Math.max(4, this.pushN === 0 ? this.d.firstPush : this.d.pushBase + this.d.pushGrow * (this.pushN - 1)));
      const cand = c.pool.filter(u => UNITS[u.type].cls !== 'siege');
      if (cand.length < Math.min(want, 6) + (cut ? 0 : Math.max(2, Math.ceil((c.minDef || 0) * 0.5)))) return;
      const t0 = all[0];
      const ids = cand.sort((a, b) => d2(a.x, a.z, t0.x, t0.z) - d2(b.x, b.z, t0.x, t0.z) || a.id - b.id).slice(0, want).map(u => u.id);
      // (spread: the sim hands each soldier to a transport with room, nearest first)
      const tids = g.cmdBoard(ids, t0.id, true) ? all.map(t => t.id) : [], took = tids.length ? ids : [];
      if (!tids.length) { this.nextPush = Math.max(this.nextPush, now + 30); this.nextFerry = now + 30; return; }
      this.ferry = { tids, ids: took, phase: 'load', t: now };
      return;
    }
    const tps = f.tids.map(id => all.find(t => t.id === id));
    const aboard = () => tps.reduce((n, t) => n + (t.cargo || []).length, 0);
    f.ids = f.ids.filter(id => { const u = this.alive(id); return u && u.owner === this.pid; });
    if (f.phase === 'load') {
      const waiting = f.ids.filter(id => { const u = this.alive(id); return !u.aboard && u.order && u.order.type === 'board'; });
      if (!(aboard() && (!waiting.length || now - f.t > 60)) && !(now - f.t > 90)) return;
      if (!aboard()) { this.ferry = null; this.nextFerry = now + 30; if (cut) this.nextPush = Math.max(this.nextPush, now + 30); return; }
      if (waiting.length) g.cmdStop(waiting);
      f.ids = []; for (const t of tps) f.ids.push(...(t.cargo || []));
      f.tids = tps.filter(t => (t.cargo || []).length).map(t => t.id);
      const eb = this.enemyBase(), me = c.me;
      let bx = eb ? eb.x : null, bz = eb ? eb.z : null;
      if (bx == null) {
        let bs = Infinity;
        g.players.forEach((p, i) => {
          if (i !== this.pid && p && !p.defeated && !p.spectator && this.foe(i)) {
            const spread = (((this.pid * 7 + i * 13 + ((g.cfg && g.cfg.seed) | 0)) & 0x7fffffff) % 11) * 1.4;
            const sc = Math.sqrt(d2(p.startX, p.startZ, me.startX, me.startZ)) + spread;
            if (sc < bs) { bs = sc; bx = p.startX; bz = p.startZ; }
          }
        });
      }
      if (bx == null) { this.ferry = null; return; }
      let s = null; for (const R of [16, 28, 40]) { s = g._navShore(bx, bz, this.pid, R, true, g.landAt(bx, bz)); if (s) break; }
      if (!s) s = g._navShore(bx, bz, this.pid, 40, true);
      if (!s) { this.ferry = null; return; }
      // the warships go first (_navAI sends them to the beach); the loaded transports wait at home
      f.phase = 'clear'; f.t = now; f.bx = bx; f.bz = bz; f.wx = s.wx; f.wz = s.wz;
      return;
    }
    if (f.phase === 'clear') {
      const war = c.units.filter(u => UNITS[u.type] && UNITS[u.type].naval && UNITS[u.type].atk > 0 && u.hp >= u.maxHp * 0.4);
      const there = war.filter(w => d2(w.x, w.z, f.wx, f.wz) < 10 * 10).length;
      if (war.length && there < Math.ceil(war.length * 0.6) && now - f.t < 75) return;
      let ok = false; for (const t of tps) if ((t.cargo || []).length && g.cmdUnload(t.id, f.wx, f.wz)) ok = true;
      if (!ok) { this.ferry = null; return; }
      f.phase = 'sail'; f.t = now;
      return;
    }
    const loaded = tps.filter(t => (t.cargo || []).length);
    if (loaded.length) {
      if (now - f.t > 300) { this.ferry = null; return; }
      for (const t of loaded) if (!t.order) g.cmdUnload(t.id, f.wx, f.wz);
      return;
    }
    // landed: the soldiers become a push group
    const ids = f.ids.filter(id => !this.alive(id).aboard);
    this.ferry = null;
    const home = g._navShore(c.home.x, c.home.z, this.pid, 28, true); if (home) g.cmdMove(tps.map(t => t.id), home.wx, home.wz);
    if (!ids.length) return;
    const l0 = this.alive(ids[0]), tgt = this._pushTarget({ x: f.wx, z: f.wz }, g.landAt(l0.x, l0.z));
    const tx = tgt ? tgt.x : f.bx, tz = tgt ? tgt.z : f.bz;
    this.groups.push({ kind: 'push', ids, initial: ids.length, phase: 'fight', rx: f.wx, rz: f.wz, tx, tz, targetId: tgt ? tgt.id : null, start: now, phaseT: now, kills: 0, razed: 0, sea: true });
    this.pushN++; this.stats.pushes++; this.stats.landings = (this.stats.landings || 0) + 1; if (this.stats.firstPush == null) this.stats.firstPush = now;
    g.cmdMove(ids, tx, tz);
    if (cut) this.nextPush = Math.max(this.nextPush, now + this.d.pushGap * 0.5);
    this.nextFerry = now + this.d.pushGap * (this.top ? 1 : 1.5);
  }


  _shoalNear(shoals, at) { let best = null, bd = Infinity; for (const s of shoals) { if (s.dead || s.amount <= 0) continue; const dd = d2(s.x, s.z, at.x, at.z); if (dd < bd) { bd = dd; best = s; } } return best; }

  // ---------- scouting ----------
  _scoutRoute(c) {
    const g = this.game, me = c.me, N = g.map.size, h = c.home, pts = [];
    const eb = this.enemyBase();
    if (!eb) {
      if (this.scoutRuns === 0) for (let k = 0; k < 4; k++) { const a = k * Math.PI / 2 + 0.6; pts.push(this._freeish(h.x + dcos(a) * 16, h.z + dsin(a) * 16)); }
      // the four possible start corners of this map layout, nearest first
      const corners = [[0.2, 0.2], [0.8, 0.8], [0.8, 0.2], [0.2, 0.8]].map(f => ({ x: f[0] * N, z: f[1] * N })).filter(p => d2(p.x, p.z, me.startX, me.startZ) > 20 * 20);
      corners.sort((a, b) => d2(a.x, a.z, h.x, h.z) - d2(b.x, b.z, h.x, h.z));
      for (const p of corners) pts.push(this._freeish(p.x + (h.x - p.x) * 0.15, p.z + (h.z - p.z) * 0.15));
      pts.push(this._freeish(N / 2, N / 2));
    } else {
      const a0 = datan2(h.z - eb.z, h.x - eb.x);
      for (let k = -2; k <= 2; k++) { const a = a0 + k * 0.75; pts.push(this._freeish(eb.x + dcos(a) * 19, eb.z + dsin(a) * 19)); }
      pts.push(this._freeish((eb.x + h.x) / 2, (eb.z + h.z) / 2));
    }
    pts.push({ x: c.rally.x, z: c.rally.z, home: true });
    return pts;
  }
  _scout(c) {
    const g = this.game, now = g.time;
    if (now < (this.nm ? 8 : this.difficulty === 'hard' ? 15 : this.difficulty === 'normal' ? 35 : 60)) return;
    let s = this.alive(this.scoutId);
    if (!s || s.owner !== this.pid) {
      this.scoutId = null;
      if (now < this.nextScout) return;
      const cand = c.pool.slice().sort((a, b) => (UNITS[b.type].speed || 0) - (UNITS[a.type].speed || 0) || (UNITS[a.type].cost.gold || 0) - (UNITS[b.type].cost.gold || 0))[0];
      // a villager scouts only until the enemy is found and only if there is no soldier at all (the old scout fix)
      const vil = !cand && !this.enemyBase() && c.vills.length > 7 && now > 90 ? c.vills[c.vills.length - 1] : null;
      s = cand || vil;
      if (!s) return;
      this.scoutId = s.id; this.scoutPts = this._scoutRoute(c); this.scoutI = 0; this.scoutBase = !!this.enemyBase();
      c.pool = c.pool.filter(u => u.id !== s.id);
    }
    if (s.type === 'villager' && this.enemyBase()) { g.cmdMove([s.id], c.home.x + 2, c.home.z + 3); this._endScout(); return; }
    // found the enemy during a blind route: switch to a ring around their base
    if (!this.scoutBase && this.enemyBase()) { this.scoutPts = this._scoutRoute(c); this.scoutI = 0; this.scoutBase = true; }
    if (s.hp < s.maxHp * 0.45 && !(this.scoutPts[this.scoutI] || {}).home) { this.scoutI = this.scoutPts.length - 1; }
    let p = this.scoutPts[this.scoutI];
    if (!p) { this._endScout(); return; }
    const o = s.order;
    if (d2(s.x, s.z, p.x, p.z) < 3.5 * 3.5 || (!o && this._scoutLast === this.scoutI && now - (this._scoutLastT || 0) > 6)) {
      this.scoutI++; p = this.scoutPts[this.scoutI];
      if (!p) { this._endScout(); return; }
    }
    if (!o || o.type !== 'move' || d2(o.x, o.z, p.x, p.z) > 4 * 4) { g.cmdMove([s.id], p.x, p.z); this._scoutLast = this.scoutI; this._scoutLastT = now; }
  }
  _endScout() { this.scoutId = null; this.scoutPts = null; this.scoutRuns++; this.nextScout = this.game.time + this.d.rescout; }

  // ---------- defence ----------
  _defend(c) {
    const g = this.game, now = g.time;
    if (g.isPeace && g.isPeace()) { this._baseThreat = false; this._defending = false; return; }
    this.threats = this.threats.filter(t => now - t.t < 8);
    const H = c.home;
    const nearBase = (x, z) => { if (d2(x, z, H.x, H.z) < 26 * 26) return true; for (const b of c.blds) if (d2(x, z, b.x, b.z) < 12 * 12) return true; return false; };
    const foes = [];
    for (const m of this.mem.values()) if (m.kind === 'unit' && m.st === this.vstamp && !m.naval && (m.mil || m.type === 'villager' && false) && nearBase(m.x, m.z)) foes.push(m);
    const hits = this.threats.filter(t => nearBase(t.x, t.z));
    this._baseThreat = foes.length > 0 || hits.length > 0;
    if (this.nm) this._bell(c, foes.length);
    if (!this._baseThreat) { this._defending = false; return; }
    this._defending = true;
    // focus: the enemy closest to whatever it is hitting, else closest to the town center
    let focus = null, fd = Infinity;
    const ref = hits.length ? hits[hits.length - 1] : H;
    for (const m of foes) { const dd = d2(m.x, m.z, ref.x, ref.z); if (dd < fd) { fd = dd; focus = m; } }
    if (!focus && hits.length) { const a = this.mem.get(hits[hits.length - 1].aid); if (a && a.kind === 'unit') focus = a; }
    if (!focus) return;
    const big = foes.length;
    // nearby army responds; the whole pool for a real attack. Nobody chases past the base (leash).
    const leash = (x, z) => d2(x, z, H.x, H.z) > 34 * 34 && !c.blds.some(b => d2(x, z, b.x, b.z) < 14 * 14);
    const back = [];
    const responders = c.pool.filter(u => { if (leash(u.x, u.z)) { if (u.order && u.order.type === 'attack') back.push(u.id); return false; } return big >= 3 || d2(u.x, u.z, focus.x, focus.z) < 30 * 30; });
    if (back.length) this.game.cmdMove(back, c.rally.x, c.rally.z);
    if (!nearBase(focus.x, focus.z)) return;
    this._fight(responders, focus, 10);
    // recall raids if the threat is big; recall the push if it is bigger than what is home
    if (this.astra) return; // the field policy owns the expedition and recall
    if (big >= 3 && big > c.pool.length) for (const gr of this.groups) if (gr.kind === 'raid' && gr.phase !== 'back') this._retreat(gr, c);
    if (big >= 6 && big > c.pool.length * 1.5) for (const gr of this.groups) if (gr.kind === 'push' && gr.phase !== 'back') { this._retreat(gr, c, true); this._fight(gr.ids.map(id => this.alive(id)).filter(Boolean), focus, 10); }
  }

  // (nightmare) the town bell, as a good player rings it: when an enemy army we cannot hold is inside the base, every
  // villager hides in the town center / castle / towers (they shoot harder with people inside) instead of dying in
  // the fields; once the base has been clear for a few seconds the bell is rung again and everyone goes back to work
  _bell(c, foes) {
    const g = this.game, now = g.time, me = c.me;
    if (typeof g.cmdTownBell !== 'function') return;
    const home = c.pool.filter(u => d2(u.x, u.z, c.home.x, c.home.z) < 34 * 34).length;
    if (!me.bell) {
      if (foes >= 5 && foes > home * 1.2 && now - (this._bellOff || 0) > 20) { if (g.cmdTownBell(this.pid)) { this._bellOn = now; this._clearT = 0; } }
      return;
    }
    // all clear: nobody seen in the base, or what is left is small enough for the army at home
    const clear = foes === 0 || (foes <= 2 && home >= foes * 2);
    if (!clear) { this._clearT = 0; return; }
    if (!this._clearT) this._clearT = now;
    if (now - this._clearT >= 6 || now - (this._bellOn || 0) > 150) { if (g.cmdTownBell(this.pid)) { this._bellOff = now; this._clearT = 0; } }
  }

  // send units at the nearest visible enemy around them, else at focus (memory or entity), no repeated orders
  _fight(units, focus, extra = 6, preferVil = false) {
    const g = this.game;
    const moveIds = [];
    // (nightmare) with 2+ cannons along, the rest of the army does not walk into tower fire: towers are the cannons'
    // job (they outrange them); everyone else guards the cannons and takes on what comes out
    let sx = 0, sz = 0, sn = 0, tws = null; const guns = [];
    if (this.nm) {
      for (const u of units) if (u && !u.dead && UNITS[u.type] && UNITS[u.type].cls === 'siege' && UNITS[u.type].range > 9) { sx += u.x; sz += u.z; sn++; guns.push(u); }
      if (sn >= 2) { sx /= sn; sz /= sn; tws = []; for (const m of this.mem.values()) if (m.kind === 'building' && (m.type === 'tower' || m.type === 'castle') && this.foe(m.owner)) tws.push(m); }
    }
    const covered = (x, z) => { for (const m of tws) { const r = m.type === 'castle' ? 11.5 : 10.5; if (d2(m.x, m.z, x, z) < r * r) return true; } return false; };
    // (an enemy soldier close to our cannons is fought wherever it stands: the trace showed riflemen under their towers
    // shooting the cannons while the escort held back, and a sally wiping 56 cannons in a minute)
    const nearGuns = (x, z) => { for (const u of guns) if (d2(u.x, u.z, x, z) < 13 * 13) return true; return false; };
    const hold = (t) => covered(t.x, t.z) && !(t.kind === 'unit' && nearGuns(t.x, t.z));
    const guardIds = [];
    for (const u of units) {
      if (!u || u.dead) continue;
      const d = UNITS[u.type]; if (!d || d.atk <= 0) continue;
      const o = u.order;
      const cur = o && o.type === 'attack' ? (this.astra ? this.seenEnt(o.targetId) : g.getEntity(o.targetId)) : null;
      const siege = d.cls === 'siege', rangedSiege = siege && d.range > 0;
      const uRange = effectiveRange('unit', u.type, this.me());
      if (rangedSiege && cur && !cur.dead && cur.kind === 'building' && (cur.type === 'tower' || cur.type === 'castle') && d2(cur.x, cur.z, u.x, u.z) <= (uRange + 8) * (uRange + 8)) continue;
      if (!rangedSiege && cur && !cur.dead && cur.kind === 'unit' && d2(cur.x, cur.z, u.x, u.z) < 12 * 12 && !(tws && hold(cur))) continue; // already fighting a unit nearby
      let tgt = null;
      if (rangedSiege) {
        // ranged siege matches tower range: focus down enemy towers/castles first
        tgt = this._nearEnemyTower(u, uRange + 6);
        if (!tgt) tgt = this._nearEnemyUnit(u, Math.min(10, uRange + extra), preferVil, siege);
        if (!tgt) tgt = this._nearEnemyBuilding(u, Math.max(12, uRange + 4), focus);
      } else {
        if (u.type !== 'ram') tgt = this._nearEnemyUnit(u, Math.min(10, uRange + extra), preferVil, siege);
        if (!tgt && siege) tgt = this._nearEnemyBuilding(u, 12, focus);
      }
      if (!tgt && focus && !this._overSea(u, focus)) {
        const fe = this.seenEnt(focus.id);
        if (fe && this.foe(fe.owner) && !(u.type === 'ram' && fe.kind !== 'building') && !(fe.naval && !(d.range > 0))) tgt = fe;
        else if (!fe || fe.dead) { if (!o || o.type !== 'move' || d2(o.x, o.z, focus.x, focus.z) > 16) moveIds.push(u.id); continue; }
      }
      if (tws && !siege && tgt && hold(tgt)) { if (d2(u.x, u.z, sx, sz) > 7 * 7) guardIds.push(u.id); else if (o && o.type === 'attack') g.cmdStop([u.id]); continue; }
      if (!tgt) continue;
      if (o && o.type === 'attack' && o.targetId === tgt.id) continue;
      // focus fire: everyone on the push's building; otherwise keep hitting the building we are on
      if (cur && !cur.dead && cur.kind === 'building' && tgt.kind === 'building' && !siege && !(focus && focus.id === tgt.id)) continue;
      g.cmdAttack([u.id], tgt.id);
    }
    if (moveIds.length && focus) g.cmdMove(moveIds, focus.x, focus.z);
    if (guardIds.length) g.cmdMove(guardIds, sx, sz);
  }
  _nearEnemyUnit(u, r, preferVil, siege) {
    const g = this.game, melee = !(UNITS[u.type].range > 0);
    let best = null, bs = Infinity;
    g._near(u.x, u.z, r, e => {
      if (e.dead || !this.foe(e.owner) || e.aboard || e.garrisoned || e.train) return;
      if (!this.visible(e.x, e.z)) return; // only what our units / buildings see now
      if (melee && e.naval) return;
      const dd = d2(e.x, e.z, u.x, u.z); if (dd > r * r) return;
      const ed = UNITS[e.type];
      let s = dd;
      if (ed.cls === 'civil') s *= preferVil ? 0.5 : 2.2;
      if (ed.atk <= 0 && ed.cls !== 'civil') s *= 3;
      if (siege && ed.cls !== 'siege') s *= 1.5;
      if (s < bs && !this._overSea(u, e)) { bs = s; best = e; }
    });
    return best;
  }
  _nearEnemyTower(u, r) {
    let best = null, bd = r * r;
    for (const m of this.mem.values()) {
      if (m.kind !== 'building' || (m.type !== 'tower' && m.type !== 'castle')) continue;
      const dd = d2(m.x, m.z, u.x, u.z);
      if (dd < bd && !this._overSea(u, m)) { const e = this.seenEnt(m.id); if (e) { bd = dd; best = e; } }
    }
    return best;
  }
  _nearEnemyBuilding(u, r, focus) {
    if (focus && focus.kind === 'building' && !this._overSea(u, focus)) { const fe = this.seenEnt(focus.id); if (fe) return fe; }
    let best = null, bd = r * r;
    for (const m of this.mem.values()) { if (m.kind !== 'building' || m.type === 'wall' || m.type === 'rail') continue; const dd = d2(m.x, m.z, u.x, u.z); if (dd < bd && !this._overSea(u, m)) { const e = this.seenEnt(m.id); if (e) { bd = dd; best = e; } } }
    return best;
  }

  // ---------- raids and pushes ----------
  _raidTarget(from, ranged) {
    const now = this.game.time, eb = this.enemyBase();
    const guarded = (x, z) => {
      for (const m of this.mem.values()) {
        if (m.kind === 'building' && (m.type === 'tower' || m.type === 'castle' || m.type === 'towncenter') && d2(m.x, m.z, x, z) < 10 * 10) return true;
        if (m.kind === 'unit' && m.mil && now - m.t < 40 && d2(m.x, m.z, x, z) < 10 * 10) return true;
      }
      return false;
    };
    let best = null, bs = Infinity;
    for (const m of this.mem.values()) {
      let val = 0;
      if (m.kind === 'unit' && m.type === 'villager' && now - m.t < 60) val = 10;
      else if (m.kind === 'unit' && m.type === 'tradecart' && now - m.t < 60) val = 12;
      else if (m.kind === 'unit' && m.type === 'fishboat' && ranged && now - m.t < 60) val = 6;
      else if (m.kind === 'building' && !m.done && m.type !== 'wall' && m.type !== 'rail') val = 7;
      if (!val) continue;
      if (eb && eb.tc && d2(m.x, m.z, eb.x, eb.z) < 12 * 12) continue;
      if (guarded(m.x, m.z)) continue;
      let cl = 0; for (const o of this.mem.values()) if (o.kind === 'unit' && o.type === 'villager' && now - o.t < 60 && d2(o.x, o.z, m.x, m.z) < 36) cl++;
      const s = Math.sqrt(d2(m.x, m.z, from.x, from.z)) * 0.3 - val * 3 - cl * 6;
      if (s < bs) { bs = s; best = m; }
    }
    if (best) return best;
    // nothing seen: go and look at an enemy resource site we know (camps / mill)
    for (const m of this.mem.values()) if (m.kind === 'building' && (m.type === 'lumbercamp' || m.type === 'minecamp' || m.type === 'mill' || m.type === 'dock') && !guarded(m.x, m.z)) return { x: m.x, z: m.z, id: null, site: true };
    return null;
  }

  _raidPlanner(c) {
    const g = this.game, d = this.d, now = g.time;
    if (g.isPeace && g.isPeace()) return;
    if (now < this.nextRaid || this._baseThreat) return;
    if (this.aegis && aegisBusy(this)) return;
    if (d.attackAge && c.age < d.attackAge) return;
    if (this._navCut(c)) return;   // (no land path to the enemy: only the transport landings attack)
    if (this.groups.some(gr => gr.kind === 'raid')) return;
    const size = Math.min(d.raidSize, c.age === 0 ? 3 : d.raidSize);
    const keep = 2;
    if (c.pool.length < size + keep) { this.nextRaid = now + 20; return; }
    const cand = c.pool.filter(u => UNITS[u.type].cls !== 'siege').sort((a, b) => this._raidScore(b) - this._raidScore(a)).slice(0, size);
    if (cand.length < 2) { this.nextRaid = now + 20; return; }
    const ranged = cand.some(u => UNITS[u.type].range > 0);
    const t = this._raidTarget(c.home, ranged);
    if (!t) { this.nextRaid = now + 30; return; }
    const gr = { kind: 'raid', ids: cand.map(u => u.id), initial: cand.length, phase: 'go', tx: t.x, tz: t.z, targetId: t.id != null ? t.id : null, start: now, kills: 0, razed: 0 };
    this.groups.push(gr);
    this.stats.raids++; if (this.stats.firstRaid == null) this.stats.firstRaid = now;
    this.nextRaid = now + d.raidGap * (0.8 + this.rand() * 0.4);
    g.cmdMove(gr.ids, t.x, t.z);
  }
  _raidScore(u) { const d = UNITS[u.type]; return d.speed * 2 + (d.range > 0 ? 2 : 0) + (d.cls === 'cavalry' ? 2 : 0) + u.hp / u.maxHp; }

  _pushPlanner(c) {
    const g = this.game, d = this.d, now = g.time;
    if (g.isPeace && g.isPeace()) return;
    if (this.aegis && aegisBusy(this)) return;   // (Aegis: the player's order holds the army)
    const live = this.groups.find(gr => gr.kind === 'push');
    if (live) { this._reinforce(c, live); return; }
    if (now < this.nextPush || this._baseThreat) return;
    if (d.attackAge && c.age < d.attackAge) return;
    if (this._navCut(c)) return;   // (island map: _ferryAI lands the army by sea)
    const pool = c.pool;
    const first = this.pushN === 0;
    const size = first ? (c.waveSize || d.firstPush) : d.pushBase + d.pushGrow * (this.pushN - 1);
    const late = now > d.pushFrom * MIN + 240 && pool.length >= Math.max(4, size * 0.6);
    if (pool.length < size && !late) return;
    if (!first && c.mil.length < c.armyTarget * 0.75 && pool.length < size * 1.3 && !late) return;
    // better players only push with an edge over the enemy army they have seen (plus its towers);
    // weaker ones go anyway. After 3 minutes of waiting they go regardless (the enemy keeps growing too).
    if (d.counter >= 0.6) {
      const pow = t => { const u = UNITS[t]; return u ? costSum(u.cost) : 60; };
      let mine = 0; for (const u of pool) mine += pow(u.type);
      // (nightmare) it weighs only the enemy it is going for, and with enough cannons along (they outrange towers) that
      // enemy's towers count for less
      const wt = this.nm ? this._warTarget() : null;
      let tw = 0; if (this.nm) for (const m of this.mem.values()) if (m.kind === 'building' && (m.type === 'tower' || m.type === 'castle') && (wt == null || m.owner === wt)) tw++;
      const guns = this.nm ? pool.filter(u => UNITS[u.type].cls === 'siege' && UNITS[u.type].range > 9).length : 0;
      const twK = this.nm && tw && guns >= Math.min(Math.round((d.gunMax || 10) * 0.6), Math.ceil(tw / (d.gunPer || 3))) ? 0.3 : 1;
      let theirs = 0; for (const m of this.mem.values()) { if (wt != null && m.owner !== wt) continue; if (m.kind === 'unit' && m.mil && !m.naval && !m.gone && now - m.t < 180) theirs += pow(m.type); else if (m.kind === 'building' && (m.type === 'tower' || m.type === 'castle')) theirs += (m.type === 'castle' ? 600 : 260) * twK; }
      const edge = this.nm && d.edgeK ? d.edgeK : 1 + 0.4 * d.counter;
      // (nightmare never throws its army at a stronger enemy: after the wait it goes only if it is at least even; the
      // trace showed it losing its whole army into a hoarded army under 200 towers, then its base)
      if (mine < theirs * edge) { if (this._edgeWaitT == null) this._edgeWaitT = now; if (now - this._edgeWaitT < (this.nm ? 420 : 180) || (this.nm && mine < theirs)) return; }
    }
    this._edgeWaitT = null;
    // from the middle ages a push against buildings takes siege along: wait up to 90 s for it
    // (nightmare, against a tower-heavy enemy) it waits for cannons that outrange the towers: one per three towers seen, up to 6
    const twSeen = this.nm ? this.enemyArmySeen().towers : 0;
    const needS = this.nm && twSeen >= 4 && c.age >= 3 ? Math.min(Math.round((d.gunMax || 10) * 0.6), Math.ceil(twSeen / (d.gunPer || 3))) : 0;
    const longS = needS ? pool.filter(u => UNITS[u.type].cls === 'siege' && effectiveRange('unit', u.type, c.me) > 9.5).length : 0;
    if (c.age >= 2 && this.countB(c, 'siege', true) + this.countB(c, 'factory', true) > 0 && (needS ? longS < needS : !pool.some(u => UNITS[u.type].cls === 'siege'))) {
      if (this._siegeWaitT == null) this._siegeWaitT = now;
      if (now - this._siegeWaitT < (needS ? 200 : 90)) return;
    }
    this._siegeWaitT = null;
    const guardN = Math.max(c.homeGuard || 0, first ? 0 : Math.floor(pool.length * 0.15));
    if (c.homeGuard && pool.length < guardN + size) return;
    const guard = new Set(pool.filter(u => UNITS[u.type].cls !== 'siege').sort((a, b) => d2(a.x, a.z, c.home.x, c.home.z) - d2(b.x, b.z, c.home.x, c.home.z)).slice(0, guardN).map(u => u.id));
    const ids = pool.filter(u => !guard.has(u.id)).map(u => u.id);
    if (d.pushAll === false && ids.length > size) ids.length = size;   // (easy: a push is its planned size, the rest stays home)
    if (ids.length < 3) return;
    const tgt = this._pushTarget(c.home);
    const eb = this.enemyBase();
    let tx, tz;
    if (tgt) { tx = tgt.x; tz = tgt.z; }
    else {
      // nothing of the enemy seen yet: march on the most likely possible start spot of this map layout that is still
      // unexplored, as a player would (on big maps the scout route's first points lay next to home: the army
      // circled its own base and went back)
      const N = g.map.size, me = c.me;
      const spots = [[0.2, 0.2], [0.8, 0.8], [0.8, 0.2], [0.2, 0.8], [0.5, 0.14], [0.86, 0.5], [0.5, 0.86], [0.14, 0.5]]
        .map(f => ({ x: f[0] * N, z: f[1] * N })).filter(p => d2(p.x, p.z, me.startX, me.startZ) > 30 * 30)
        // (most likely first: across the map from us - the mirror of our start through the centre - then the ones near it)
        .sort((a, b) => d2(a.x, a.z, N - me.startX, N - me.startZ) - d2(b.x, b.z, N - me.startX, N - me.startZ));
      const open = spots.filter(p => !this.explored(p.x, p.z));
      const p = open[0] || spots[this.pushN % Math.max(1, spots.length)] || { x: N / 2, z: N / 2 };
      const f = this._freeish(p.x, p.z); tx = f.x; tz = f.z;
    }
    // rally outside the enemy base, on our side
    const bx = eb ? eb.x : tx, bz = eb ? eb.z : tz;
    const L = dhypot(c.home.x - bx, c.home.z - bz) || 1;
    const rally = this._freeish(bx + (c.home.x - bx) / L * 20, bz + (c.home.z - bz) / L * 20);
    const gr = { kind: 'push', ids, initial: ids.length, phase: 'rally', rx: rally.x, rz: rally.z, tx, tz, targetId: tgt ? tgt.id : null, start: now, phaseT: now, kills: 0, razed: 0 };
    this.groups.push(gr);
    this.pushN++; this.stats.pushes++; if (this.stats.firstPush == null) this.stats.firstPush = now;
    g.cmdMove(ids, rally.x, rally.z);
  }

  // a push that is fighting gets the new soldiers from home (above the home guard) every ~20 s
  _reinforce(c, gr) {
    const g = this.game, now = g.time;
    if (gr.phase !== 'fight' || this._baseThreat || now - (gr.reinfT || gr.start) < 20 || this.d.pushAll === false) return;
    // (owner 2026-12-18 island fix) a landing on another island cannot be reached on foot: the soldiers sent to it
    // stood on our own shore forever and the transports had nobody left to carry. It is reinforced by the next ferry.
    if (gr.sea && this._seaMode(c)) return;
    const keep = Math.max(2, Math.ceil(c.minDef * 0.5), c.homeGuard || 0);
    const pool = c.pool.slice().sort((a, b) => d2(b.x, b.z, c.home.x, c.home.z) - d2(a.x, a.z, c.home.x, c.home.z));
    const n = pool.length - keep;
    if (n < 3) return;
    const add = pool.slice(0, n);
    const ids = add.map(u => u.id);
    gr.ids.push(...ids); gr.initial += ids.length; gr.reinfT = now; gr.reinf = (gr.reinf || 0) + ids.length;
    let ax = 0, az = 0, k = 0; for (const id of gr.ids) { const u = this.alive(id); if (u && ids.indexOf(id) < 0) { ax += u.x; az += u.z; k++; } }
    if (k) g.cmdMove(ids, ax / k, az / k); else g.cmdMove(ids, gr.tx, gr.tz);
  }

  // weakest defended production / eco building on the perimeter, then towers, then the town center
  // (land: only targets that stand on this piece of land; 0 = any)
  _pushTarget(from, land = 0) {
    const now = this.game.time, wt = this._warTarget(), eb = this.enemyBase();
    const defOf = (x, z) => {
      let s = 0;
      for (const m of this.mem.values()) {
        if (m.kind === 'building' && (m.type === 'tower' || m.type === 'castle' || m.type === 'towncenter')) {
          const ep = this.game.players[m.owner];
          const dr = Math.max(9, effectiveRange('building', m.type, ep ? { age: ep.age } : null));
          if (d2(m.x, m.z, x, z) < dr * dr) s += m.type === 'castle' ? 3 : 1.2;
        }
        else if (m.kind === 'unit' && m.mil && now - m.t < 45 && d2(m.x, m.z, x, z) < 10 * 10) s += 0.25;
      }
      return s;
    };
    const pick = (onlyOwner) => {
      let best = null, bs = Infinity, tower = null, tws = Infinity, tc = null;
      for (const m of this.mem.values()) {
        if (m.kind !== 'building' || m.type === 'wall' || m.type === 'rail' || m.type === 'gate') continue;
        if (onlyOwner != null && m.owner !== onlyOwner) continue;
        if (land && !this.game.landNear(land, m.x, m.z, (m.size || 1) / 2 + 1)) continue;
        if (m.type === 'towncenter') { if (!tc || d2(m.x, m.z, from.x, from.z) < d2(tc.x, tc.z, from.x, from.z)) tc = m; continue; }
        if (m.type === 'tower' || m.type === 'castle') { const s = Math.sqrt(d2(m.x, m.z, from.x, from.z)) + (m.type === 'castle' ? 40 : 0); if (s < tws) { tws = s; tower = m; } continue; }
        const per = eb ? Math.sqrt(d2(m.x, m.z, eb.x, eb.z)) : 10;
        const s = defOf(m.x, m.z) * 300 + (m.hp || 500) * 0.15 + Math.sqrt(d2(m.x, m.z, from.x, from.z)) * 3 - Math.min(per, 20) * 8;
        if (s < bs) { bs = s; best = m; }
      }
      if (best && (bs < 300 || !tower)) return best;
      if (tower) return tower;
      if (best) return best;
      return tc;
    };
    return (wt != null ? pick(wt) : null) || pick(null);
  }

  _retreat(gr, c, keep) {
    // a sea landing cannot walk home: it fights on (hunts) until it wins or dies; returns true so the caller fights
    if (gr.sea && this._seaMode(c)) { const now = this.game.time; gr.lastHit = now; if (!gr.hunting) { gr.hunting = true; gr.huntS = now; } return true; }
    const ids = gr.ids.filter(id => this.alive(id));
    if (ids.length) this.game.cmdMove(ids, c.rally.x, c.rally.z);
    gr.phase = 'back'; gr.phaseT = this.game.time;
    if (gr.kind === 'push') this.nextPush = Math.max(this.nextPush, this.game.time + this.d.pushGap);
  }

  // (island maps) soldiers left alone on another island (a landing that broke up, a late unload) join the landing there,
  // or make one: nothing at home can use them, and walking home only took them to the shore
  _strays(c) {
    const g = this.game, now = g.time;
    for (const u of c.mil) {
      if (c.inGroup.has(u.id) || u.id === this.scoutId) continue;
      const a = g.landAt(u.x, u.z); if (!a || a === c.land) continue;
      const gr = this.groups.find(q => { const v = q.sea && this.alive(q.ids[0]); return v && g.landAt(v.x, v.z) === a; });
      if (gr) { gr.ids.push(u.id); gr.initial++; }
      else this.groups.push({ kind: 'push', ids: [u.id], initial: 1, phase: 'fight', rx: u.x, rz: u.z, tx: u.x, tz: u.z, targetId: null, start: now, phaseT: now, kills: 0, razed: 0, sea: true });
    }
  }
  _groupsUpdate(c) {
    const g = this.game, now = g.time;
    if (c.land) this._strays(c);
    for (const gr of this.groups.slice()) {
      if (gr.kind === 'aegis') continue;   // (an Aegis order group: src/sim/aegis.js runs it)
      const live = gr.ids.map(id => this.alive(id)).filter(u => u && u.owner === this.pid);
      gr.ids = live.map(u => u.id);
      if (!live.length) { this._dropGroup(gr); continue; }
      let ax = 0, az = 0, hp = 0, mhp = 0;
      for (const u of live) { ax += u.x; az += u.z; hp += u.hp; mhp += u.maxHp; }
      ax /= live.length; az /= live.length;
      let foes = 0;
      for (const m of this.mem.values()) if (m.kind === 'unit' && m.mil && m.st === this.vstamp && d2(m.x, m.z, ax, az) < 10 * 10) foes++;
      if (gr.phase === 'back') {
        if (d2(ax, az, c.rally.x, c.rally.z) < 10 * 10 || now - gr.phaseT > 120) { this._dropGroup(gr); continue; }
        const idle = live.filter(u => !u.order || u.order.auto).map(u => u.id);
        if (idle.length && now - (gr.backT || 0) > 6) { g.cmdMove(idle, c.rally.x, c.rally.z); gr.backT = now; }
        continue;
      }
      if (gr.kind === 'raid') {
        if (hp < mhp * 0.4 || foes > live.length || now - gr.start > 160) { this._retreat(gr, c); continue; }
        if (gr.phase === 'go') {
          if (d2(ax, az, gr.tx, gr.tz) < 11 * 11) gr.phase = 'fight';
          else {
            const near = live.some(u => this._nearEnemyUnit(u, 7, true));
            if (near) gr.phase = 'fight';
            else { const idle = live.filter(u => !u.order || u.order.type !== 'move').map(u => u.id); if (idle.length) g.cmdMove(idle, gr.tx, gr.tz); continue; }
          }
        }
        // fight: villagers first; when the area is empty pick the next prey nearby or go home
        let focus = gr.targetId != null ? this.mem.get(gr.targetId) : null;
        if (!focus || !this.seenEnt(focus.id) || (focus.kind === 'unit' && now - focus.t > 8)) {
          const nt = this._raidTarget({ x: ax, z: az }, live.some(u => UNITS[u.type].range > 0));
          if (nt && nt.id != null && d2(nt.x, nt.z, ax, az) < 22 * 22) { gr.targetId = nt.id; gr.tx = nt.x; gr.tz = nt.z; focus = nt; }
          else if (!live.some(u => this._nearEnemyUnit(u, 8, true))) { if (now - (gr.emptyT || now) > 12) { this._retreat(gr, c); continue; } gr.emptyT = gr.emptyT || now; }
        }
        this._fight(live, focus, 6, this.d.vilFocus !== false);
        continue;
      }
      // push
      // a push that keeps destroying things stays out (and gets reinforced); one that stalls comes home
      const lost = 1 - live.length / gr.initial;
      const stale = now - Math.max(gr.lastHit || 0, gr.phase === 'fight' ? this._bldHitT || 0 : 0, gr.phaseT || gr.start) > 150;
      const losing = foes > live.length * 1.6 && hp < mhp * 0.5;
      // (playtest 2026-11-14: a push that had razed what it knew went home and left the enemy alive) a hunting push
      // does not go stale; it keeps looking until the enemy is gone, the push is beaten, or HUNT_GIVEUP s pass without
      // a kill or a hit on a building
      const huntOut = gr.hunting && now - Math.max(gr.lastHit || 0, this._bldHitT || 0, gr.huntS || gr.start) > HUNT_GIVEUP;
      if ((lost >= 0.6 && !gr.razed) || live.length < 2 || losing || (stale && now - gr.start > 300 && !gr.hunting) || huntOut) { if (!this._retreat(gr, c)) continue; }
      if (gr.phase === 'rally') {
        const slow = Math.min(...live.map(u => UNITS[u.type].speed));
        const far = Math.sqrt(d2(c.home.x, c.home.z, gr.rx, gr.rz));
        const arrived = live.filter(u => d2(u.x, u.z, gr.rx, gr.rz) < 8 * 8).length;
        const enemyNear = foes > 0;
        if (enemyNear) { this._fight(live, null, 6); }
        if (arrived >= live.length * 0.75 || now - gr.phaseT > far / slow + 25) { gr.phase = 'fight'; gr.phaseT = now; }
        else if (!enemyNear) { const idle = live.filter(u => !u.order).filter(u => d2(u.x, u.z, gr.rx, gr.rz) > 6 * 6).map(u => u.id); if (idle.length) g.cmdMove(idle, gr.rx, gr.rz); }
        continue;
      }
      let tgt = gr.targetId != null ? this.mem.get(gr.targetId) : null;
      // a hunted unit we lost sight of: look elsewhere (it used to hold the push on its last seen spot for minutes)
      if (tgt && tgt.kind === 'unit' && !this.visible(tgt.x, tgt.z) && (tgt.gone || now - tgt.t > 20)) tgt = null;
      const land = c.land ? g.landAt(live[0].x, live[0].z) : 0;
      if (land && tgt && this._overSea(live[0], tgt)) tgt = null;
      if (!tgt || (tgt.kind === 'building' && !this.mem.has(tgt.id))) {
        const nt = this._pushTarget({ x: ax, z: az }, land);
        if (nt) { gr.targetId = nt.id; gr.tx = nt.x; gr.tz = nt.z; tgt = nt; if (gr.hunting) { gr.hunting = false; gr.huntS = null; gr.hc = null; gr.phaseT = now; } }
        else {
          // nothing known: hunt. Remembered enemy units first, then the middle of a remembered enemy wall ring, else
          // the part of the map we have not looked at for the longest time (the game only ends when every villager
          // and town center is gone). A hunt point is done when we have looked at it, a unit got there, or its time
          // (the walk + HUNT_SLACK s) ran out; a spot we could not get to counts as looked at, so the next pick differs.
          const fresh = !gr.hunting, C = this.cellSeen;
          if (fresh) { gr.hunting = true; gr.huntS = now; }
          const looked = gr.hc != null && C && C[gr.hc] > (gr.huntT || 0);
          const there = live.some(u => d2(u.x, u.z, gr.tx, gr.tz) < 7 * 7);
          if (fresh || gr.targetId != null || looked || there || now > (gr.huntEnd || 0)) {
            if (!fresh && gr.hc != null && C) C[gr.hc] = Math.max(C[gr.hc], now);
            gr.targetId = null; gr.hc = null;
            const p = this._huntPoint({ x: ax, z: az }, land);
            if (p) {
              gr.tx = p.x; gr.tz = p.z; if (p.id != null) gr.targetId = p.id; else gr.hc = this._cell(p.x, p.z);
              const slow = Math.min(...live.map(u => UNITS[u.type].speed));
              gr.huntT = now; gr.huntEnd = now + Math.sqrt(d2(ax, az, p.x, p.z)) / slow * 1.5 + HUNT_SLACK;
            }
          }
          tgt = gr.targetId != null ? this.mem.get(gr.targetId) || { id: null, x: gr.tx, z: gr.tz } : { id: null, x: gr.tx, z: gr.tz };
        }
      }
      // a target behind walls: break the nearest wall / gate piece first
      const br = this._breach(gr, live, tgt, ax, az);
      if (br && gr.hunting) gr.huntEnd = Math.max(gr.huntEnd || 0, now + 20);   // breaking in: the hunt point stays
      this._fight(live, br || tgt, 6);
    }
  }
  // The push's target building cannot be walked to (a walled town): flood from the target over the ground we can
  // walk; if the group is not in that pocket, focus the remembered enemy wall / gate piece on the pocket's rim
  // nearest the group. Checked every 10 s per group (deterministic: map state, our memory, our own units).
  _breach(gr, live, tgt, ax, az) {
    const g = this.game, N = g.map.size;
    if (!tgt) return null;
    // (a hunting push's target may be a point: the middle of a wall ring)
    const e = tgt.id != null ? this.alive(tgt.id) : null;
    if (tgt.id != null ? (!e || e.kind !== 'building' || e.type === 'wall' || e.type === 'gate') : !gr.hunting) return null;
    if (g.time < (gr.brT || 0)) { const w = gr.brId != null ? this.seenEnt(gr.brId) : null; return w && !w.dead ? w : null; }
    gr.brT = g.time + 10; gr.brId = null;
    const P = g._passMap(this.pid);
    let s0 = -1;
    if (!e) { const cx = tgt.x | 0, cz = tgt.z | 0; for (let r = 0; r <= 5 && s0 < 0; r++) for (let dz = -r; dz <= r && s0 < 0; dz++) for (let dx = -r; dx <= r; dx++) { const x = cx + dx, z = cz + dz; if (Math.max(Math.abs(dx), Math.abs(dz)) === r && x > 0 && z > 0 && x < N - 1 && z < N - 1 && P[z * N + x]) { s0 = z * N + x; break; } } }
    else for (let x = e.tx - 1; x <= e.tx + e.size && s0 < 0; x++) for (const z of [e.tz - 1, e.tz + e.size]) if (x > 0 && z > 0 && x < N - 1 && z < N - 1 && P[z * N + x]) { s0 = z * N + x; break; }
    if (e) for (let z = e.tz; z < e.tz + e.size && s0 < 0; z++) for (const x of [e.tx - 1, e.tx + e.size]) if (x > 0 && z > 0 && x < N - 1 && z < N - 1 && P[z * N + x]) { s0 = z * N + x; break; }
    if (s0 < 0) return null;
    let lead = live[0], ld = Infinity; for (const u of live) { const dd = d2(u.x, u.z, ax, az); if (dd < ld) { ld = dd; lead = u; } }
    const lk = (lead.z | 0) * N + (lead.x | 0);
    if (!BREACH_BUF || BREACH_BUF.length !== N * N) BREACH_BUF = new Int32Array(N * N);
    const dist = g._ffSweep(s0 % N, (s0 / N) | 0, this.pid, BREACH_BUF, Infinity, P[lk] ? [lk] : null);
    if (dist[lk] >= 0) return null;   // the group can walk there
    let best = null, bd = Infinity;
    for (const m of this.mem.values()) {
      if (m.kind !== 'building' || (m.type !== 'wall' && m.type !== 'gate')) continue;
      const w = this.seenEnt(m.id); if (!w || w.dead || !this.foe(w.owner)) continue;
      let rim = false;
      for (let j = -1; j <= 1 && !rim; j++) for (let i = -1; i <= 1; i++) { const x = w.tx + i, z = w.tz + j; if (x >= 0 && z >= 0 && x < N && z < N && dist[z * N + x] >= 0) { rim = true; break; } }
      if (!rim) continue;
      const dd = d2(w.x, w.z, ax, az); if (dd < bd) { bd = dd; best = w; }
    }
    if (best) gr.brId = best.id;
    return best;
  }
  _huntPoint(from, land = 0) {
    const g = this.game, now = g.time, N = g.map.size;
    let best = null, bs = Infinity;
    for (const m of this.mem.values()) {
      if (m.kind !== 'unit' || m.gone || now - m.t > 90 || m.naval || (land && g.landAt(m.x, m.z) !== land)) continue;
      const s = Math.sqrt(d2(m.x, m.z, from.x, from.z)) + (now - m.t) * 0.3 - (m.type === 'villager' ? 15 : 0);
      if (s < bs) { bs = s; best = { x: m.x, z: m.z, id: m.id }; }
    }
    if (best) return best;
    const C = this.cellSeen, CS = 12, CN = Math.ceil(N / CS);
    if (!C) return null;
    const me = this.me(), hx = this._homeX != null ? this._homeX : me.startX, hz = this._homeZ != null ? this._homeZ : me.startZ;
    // enemy walls enclose something: the middle of each enemy's remembered wall / gate pieces, unless we looked
    // there in the last 2 minutes (a far wall ring with the town center deep inside kept pushes outside)
    const wc = new Map();
    for (const m of this.mem.values()) if (m.kind === 'building' && (m.type === 'wall' || m.type === 'gate')) { const a = wc.get(m.owner) || { n: 0, x: 0, z: 0 }; a.n++; a.x += m.x; a.z += m.z; wc.set(m.owner, a); }
    for (const a of wc.values()) {
      if (a.n < 6) continue;
      const x = a.x / a.n, z = a.z / a.n; if (land && g.landAt(x, z) !== land) continue; if (now - C[this._cell(x, z)] < 120) continue;
      const s = Math.sqrt(d2(x, z, from.x, from.z)) - 1e5;
      if (s < bs) { bs = s; best = { x, z, id: null }; }
    }
    if (best) return best;
    for (let cz = 0; cz < CN; cz++) for (let cx = 0; cx < CN; cx++) {
      const x = Math.min(N - 3, cx * CS + CS / 2), z = Math.min(N - 3, cz * CS + CS / 2);
      if ((!this.astra || this.explored(x,z)) && !g.map.isWalkable(x | 0, z | 0)) continue;
      if (land && g.landAt(x, z) !== land) continue;
      const s = Math.sqrt(d2(x, z, from.x, from.z)) * 0.6 - Math.min(600, now - C[cz * CN + cx]) - Math.min(80, Math.sqrt(d2(x, z, hx, hz))) * 0.4;   // (away from home first)
      if (s < bs) { bs = s; best = { x, z, id: null }; }
    }
    return best;
  }
  _cell(x, z) { const CS = 12, CN = Math.ceil(this.game.map.size / CS); return Math.min(CN - 1, Math.max(0, (z / CS) | 0)) * CN + Math.min(CN - 1, Math.max(0, (x / CS) | 0)); }
  _dropGroup(gr) { const i = this.groups.indexOf(gr); if (i >= 0) this.groups.splice(i, 1); }

  // idle soldiers that wandered off gather at the home rally point
  _poolTidy(c) {
    const g = this.game;
    if (this._defending) return;
    if (g.time - (this._tidyT || 0) < 5) return; this._tidyT = g.time;
    const H = c.home;
    const ids = c.pool.filter(u => (!u.order && d2(u.x, u.z, c.rally.x, c.rally.z) > 9 * 9)
      || (u.order && u.order.type === 'attack' && d2(u.x, u.z, H.x, H.z) > 36 * 36 && !c.blds.some(b => d2(u.x, u.z, b.x, b.z) < 14 * 14))).map(u => u.id);
    if (ids.length) g.cmdMove(ids, c.rally.x, c.rally.z);
  }

  // ---------- healers (2026-11-21) ----------
  // About one per 8 soldiers (at most 4), trained at the temple with resources the plan does not hold back; they walk
  // with the army: to the middle of a push out in the field, else to the rally point. One busy healing a friend where
  // she stands stays until that is done (her own idle search, Game._healerSeek, walks her to wounded friends she sees).
  _healers(c) {
    const g = this.game;
    const hs = c.units.filter(u => u.type === 'healer' && !u.aboard);
    const temple = c.blds.find(b => b.type === 'temple' && b.done);
    if (temple && c.can && this.unlocked('unit', 'healer')) {
      const want = Math.min(4, Math.floor(c.mil.length / 8));
      if (hs.length < want && !(temple.queue || []).length && c.can(UNITS.healer.cost)) g.train(temple.id, 'healer');
    }
    if (!hs.length) return;
    let pt = c.rally;
    const push = this.groups.find(gr => gr.kind === 'push' && gr.phase !== 'back');
    if (push) { let ax = 0, az = 0, n = 0; for (const id of push.ids) { const u = this.alive(id); if (u) { ax += u.x; az += u.z; n++; } } if (n) pt = { x: ax / n, z: az / n }; }
    if (c.land && g.landAt(pt.x, pt.z) !== c.land) pt = c.rally;   // (a landing on another island: the healers stay home)
    const ids = [];
    for (const h of hs) {
      const o = h.order;
      if (o && o.type === 'move' && o.hs) continue;   // walking to a wounded friend (Game._healerSeek)
      if (o && o.type === 'move' && d2(o.x, o.z, pt.x, pt.z) < 10 * 10) continue;   // already on the way
      if (d2(h.x, h.z, pt.x, pt.z) < 7 * 7) continue;
      if (!o) { const R = healerStats(g.players[h.owner].age).r; let busy = false; g._near(h.x, h.z, R, e => { if (!busy && g._healable(h, e) && d2(e.x, e.z, h.x, h.z) <= R * R) busy = true; }); if (busy) continue; }
      ids.push(h.id);
    }
    if (ids.length) g.cmdMove(ids, pt.x, pt.z);
  }

  // ---------- persistence ----------
  _expRLE() {
    if (!this.exp) return null;
    const out = []; let cur = 0, run = 0;
    for (let i = 0; i < this.exp.length; i++) { const v = this.exp[i]; if (v === cur) run++; else { out.push(run); cur = v; run = 1; } }
    out.push(run); return out;
  }
  _applyExp(rle) {
    if (!Array.isArray(rle) || !this.exp) return;
    let i = 0, v = 0;
    for (const n of rle) { for (let k = 0; k < n && i < this.exp.length; k++) this.exp[i++] = v; v ^= 1; }
  }
  serialize() {
    const mem = [];
    for (const m of this.mem.values()) mem.push({ ...m });
    return {
      v: 2, difficulty: this.difficulty, rs: this.rs, stats: { ...this.stats },
      groups: this.groups.map(gr => ({ ...gr, ids: gr.ids.slice() })),
      mem, exp: this._expRLE(), vstamp: this.vstamp,
      scoutId: this.scoutId, scoutPts: this.scoutPts, scoutI: this.scoutI, nextScout: this.nextScout, scoutRuns: this.scoutRuns, scoutBase: !!this.scoutBase,
      nextRaid: this.nextRaid, nextPush: this.nextPush, pushN: this.pushN, lostVil: this.lostVil, trades: this.trades,
      vinc: { ...this.vinc }, affT: this._affT, affAge: this._affAge,
      // v2 extras (exact continue of a multiplayer save): every other field of the controller, encoded generically
      x: this._extraState(), bound: !!this._bound,
      visM: this.vis ? this._visMaskRLE() : null,
      idx: this._idx ? { t: this._idx.t, dirty: !!this._idxDirty, l: Object.fromEntries(Object.entries(this._idx).filter(([k, v]) => Array.isArray(v)).map(([k, v]) => [k, v.map(e => e.id)])) } : null,
      memSt: [...this.mem.values()].map(m => m.st),
    };
  }

  // ----- generic (de)serialization of the remaining controller fields -----
  _extraState() {
    const skip = AI_SKIP, out = {};
    for (const k of Object.keys(this)) { if (skip.has(k)) continue; const v = this._enc(this[k], 0); if (v !== undefined) out[k] = v; }
    return out;
  }
  _enc(v, depth) {
    if (depth > 8) return undefined;
    if (v === null || typeof v === 'string' || typeof v === 'boolean') return v;
    if (typeof v === 'number') return Number.isFinite(v) ? v : { __n: Number.isNaN(v) ? 'NaN' : v > 0 ? 'Inf' : '-Inf' };
    if (typeof v !== 'object') return undefined;
    if (ArrayBuffer.isView(v)) return { __ta: v.constructor.name, a: Array.from(v, x => (Number.isFinite(x) ? x : 0)) };
    if (v instanceof Map) return { __m: [...v].map(([a, b]) => [this._enc(a, depth + 1), this._enc(b, depth + 1)]) };
    if (v instanceof Set) return { __s: [...v].map(a => this._enc(a, depth + 1)) };
    if (Array.isArray(v)) return v.map(a => { const r = this._enc(a, depth + 1); return r === undefined ? null : r; });
    const ents = this.game && this.game.entities;
    if (ents && v.id != null && v.kind && ents.get(v.id) === v) return { __e: v.id };
    const o = {}; for (const k of Object.keys(v)) { const r = this._enc(v[k], depth + 1); if (r !== undefined) o[k] = r; }
    return o;
  }
  _dec(v) {
    if (v === null || typeof v !== 'object') return v;
    if (Array.isArray(v)) return v.map(a => this._dec(a));
    if (v.__n) return v.__n === 'NaN' ? NaN : v.__n === 'Inf' ? Infinity : -Infinity;
    if (v.__ta) { const C = TYPED[v.__ta]; return C ? C.from(v.a || []) : Array.from(v.a || []); }
    if (v.__m) return new Map(v.__m.map(([a, b]) => [this._dec(a), this._dec(b)]));
    if (v.__s) return new Set(v.__s.map(a => this._dec(a)));
    if (v.__e != null && Object.keys(v).length === 1) { const e = this.game.entities.get(v.__e); return e || null; }
    const o = {}; for (const k of Object.keys(v)) o[k] = this._dec(v[k]); return o;
  }
  // tiles seen at the last think (vis[i] === vstamp), as alternating run lengths starting with "not seen"
  _visMaskRLE() { const out = [], vis = this.vis, st = this.vstamp; let cur = 0, n = 0; for (let i = 0; i < vis.length; i++) { const b = vis[i] === st ? 1 : 0; if (b === cur) n++; else { out.push(n); cur = b; n = 1; } } out.push(n); return out; }

  load(o) {
    if (!o || typeof o !== 'object') return;
    try {
      if (o.v !== 2) {
        // saves from the old AI: keep what maps over, the rest starts fresh
        if (typeof o.waveCount === 'number') this.pushN = o.waveCount;
        if (typeof o.nextWave === 'number') this.nextPush = Math.max(this.nextPush, o.nextWave);
        if (o.wave && Array.isArray(o.wave.ids) && o.wave.ids.length) this.groups.push({ kind: 'push', ids: o.wave.ids.slice(), initial: o.wave.initial || o.wave.ids.length, phase: 'fight', tx: 0, tz: 0, targetId: o.wave.targetId != null ? o.wave.targetId : null, start: o.wave.start || this.game.time, phaseT: this.game.time, kills: 0, razed: 0 });
        this.scoutId = o.scoutId != null ? o.scoutId : null;
        if (this.scoutId != null) this.scoutId = null; // re-pick with a fresh route
        return;
      }
      if (typeof o.rs === 'number') this.rs = o.rs | 0 || 1;
      if (o.stats) Object.assign(this.stats, o.stats);
      this.groups = Array.isArray(o.groups) ? o.groups.filter(gr => gr && Array.isArray(gr.ids)).map(gr => ({ ...gr, ids: gr.ids.slice() })) : [];
      this.mem = new Map();
      if (Array.isArray(o.mem)) for (const m of o.mem) if (m && m.id != null) this.mem.set(m.id, { ...m, st: -1 });
      this.vstamp = (o.vstamp | 0) + 1;
      if (Array.isArray(o.exp)) this._expLoad = o.exp;
      this.scoutId = o.scoutId != null ? o.scoutId : null; this.scoutPts = Array.isArray(o.scoutPts) ? o.scoutPts : null; this.scoutI = o.scoutI | 0;
      if (this.scoutId != null && !this.scoutPts) this.scoutId = null;
      this.nextScout = +o.nextScout || 0; this.scoutRuns = o.scoutRuns | 0; this.scoutBase = !!o.scoutBase;
      if (typeof o.nextRaid === 'number') this.nextRaid = o.nextRaid;
      if (typeof o.nextPush === 'number') this.nextPush = o.nextPush;
      this.pushN = o.pushN | 0; this.lostVil = o.lostVil | 0; this.trades = o.trades | 0;
      if (o.vinc) for (const r of RK) this.vinc[r] = +o.vinc[r] || 0;
      if (typeof o.affT === 'number') this._affT = o.affT; if (typeof o.affAge === 'number') this._affAge = o.affAge;
      if (o.x && typeof o.x === 'object') this._loadExact(o);
    } catch (e) { /* never throw on load */ }
  }
  // newer saves carry the whole controller: restore it exactly (think timer, vision stamps, caches, histories)
  _loadExact(o) {
    for (const k of Object.keys(o.x)) { if (AI_SKIP.has(k)) continue; try { this[k] = this._dec(o.x[k]); } catch (e) { /* keep default */ } }
    this.d = DIFF[this.difficulty] ? pacedDiff(DIFF[this.difficulty], this.game) : this.d;
    this.vstamp = o.vstamp | 0;
    const mem = [...this.mem.values()];
    if (Array.isArray(o.memSt)) mem.forEach((m, i) => { m.st = o.memSt[i] != null ? o.memSt[i] : -1; });
    const N = this.game.map.size;
    if (Array.isArray(o.exp)) { this.exp = new Uint8Array(N * N); this._applyExp(o.exp); this._expLoad = null; }
    if (Array.isArray(o.visM)) {
      this.vis = new Int32Array(N * N); let i = 0, v = 0;
      for (const n of o.visM) { if (v) this.vis.fill(this.vstamp, i, Math.min(N * N, i + n)); i += n; v ^= 1; }
    }
    if (o.idx && o.idx.l) {
      const idx = { t: o.idx.t };
      for (const k of Object.keys(o.idx.l)) idx[k] = (o.idx.l[k] || []).map(id => this.game.entities.get(id) || { id, kind: 'resource', dead: true, amount: 0 }); // a tile felled since the index was built stays as a dead entry, like in the running game
      this._idx = idx; this._idxDirty = !!o.idx.dirty;
    }
    if (o.bound) { this._bound = false; this._bind(); }
  }
}
