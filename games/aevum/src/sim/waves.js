// Aevum - Dalgalar (owner 2026-12-18, designed with Astra): a survival campaign. The player starts with one villager
// in a ruined fortress (the Üç Geçit map, mapscript.js) and must hold the first town centre through twenty named
// waves that come down three mountain roads (src/sim/wave-data.js). After some waves the War Council offers three
// cards (src/sim/boons.js). Every fifth wave is led by a named commander with a reinforcement trick.
//
// The invaders are one extra player (p.invader): no town, never defeated, its own team. Everything here runs in the
// simulation and is deterministic (its own seeded random, integer tile maths, no trigonometry), so a save restores
// the campaign exactly and a co-op version can come later.

import { WAVES, WAVE_COUNT, FIRST_WAVE, AFTER_CLEAR, gapBefore, tierOf, DRAFTS } from './wave-data.js';
import { BOONS, drawOffer } from './boons.js';

export const WAVE_WARN = 30;      // the next wave's roads are shown this long before it arrives
const INV_TEAM = 15;
const LANES = ['N', 'E', 'W'];
export const START_RES = { food: 0, wood: 0, stone: 0, gold: 0 };   // (owner 2026-12-18: one villager and nothing else - everything from scratch)

export class Waves {
  constructor(g) {
    this.g = g;
    this.n = 0;                   // waves that have arrived
    this.cleared = 0;             // waves beaten
    this.nextT = FIRST_WAVE;      // when the next wave arrives
    this.prevT = 0;               // when the last one arrived
    this.fight = false;           // a wave is on the field
    this.warned = false;
    this.queue = [];              // companies still to come: { at, lane, units }
    this.boss = null;             // { id, n, fired: [], t0 }
    this.bossKills = 0;
    this.offer = null;            // { k, kind, ids } while the War Council waits for a pick
    this.drafts = 0;
    this.objId = -1;              // the town centre to hold
    this.kills = 0;
    this.rs = ((g.cfg.seed | 0) ^ 0x5eed) >>> 0 || 7;
    this.pid = -1;                // the invaders' player id
    this._idleT = 0; this._scanT = 0;
    this.lanes = null;            // lane -> { x, z } entry (from the map's layout, or found on another map)
  }

  rand() { this.rs = (Math.imul(this.rs, 1664525) + 1013904223) >>> 0; return this.rs / 4294967296; }

  // a fresh game: the invaders' player, the one-villager start and the town centre to hold
  setup() {
    const g = this.g, id = g.players.length;
    const p = { id, isAI: false, invader: true, kind: 'invader', team: INV_TEAM, name: 'İstilacılar', color: 0x2a2a2e,
      res: { food: 0, wood: 0, stone: 0, gold: 0 }, age: 1, pop: 0, popCap: 9999, techs: new Set(), pending: [], defeated: false,
      startX: null, startZ: null, ageProgress: 0, ageAt: 0,
      stats: { gathered: { food: 0, wood: 0, stone: 0, gold: 0 }, unitsTrained: 0, unitsLost: 0, kills: 0, buildingsBuilt: 0, buildingsLost: 0, razed: 0, techs: 0 } };
    g._mods(p); g.players.push(p);
    this.pid = id;
    for (const h of this.humans()) {
      h.boons = [];
      if (!g.cfg.sandbox) h.res = { ...START_RES };
      const tc = g.buildings.find((b) => !b.dead && b.owner === h.id && b.type === 'towncenter');
      if (tc && this.objId < 0) { this.objId = tc.id; tc.objective = 1; }
    }
  }

  humans() { return this.g.players.filter((p) => !p.invader && !p.spectator && !p.defeated); }
  remaining() { return Math.max(0, this.nextT - this.g.time); }
  objective() { const b = this.g.entities.get(this.objId); return b && !b.dead ? b : null; }
  plan(n = this.n + 1) { return n >= 1 && n <= WAVE_COUNT ? WAVES[n] : null; }
  lanesOf(n) { const w = this.plan(n); return w ? [...new Set(w.co.map((c) => c.lane).concat(w.boss ? [w.boss.lane] : []))].filter((l) => l !== 'weak') : []; }
  alive() { let k = 0; for (const u of this.g.units) if (u.owner === this.pid && !u.dead) k++; return k; }
  score() {
    const g = this.g, won = g.over && g.over.won, tc = this.objective();
    return 1000 * this.cleared + 500 * this.bossKills + (won ? 2000 + Math.floor(1000 * (tc ? tc.hp / tc.maxHp : 0)) : 0);
  }
  medal() { return this.cleared >= WAVE_COUNT ? 'gold' : this.cleared >= 10 ? 'silver' : this.cleared >= 5 ? 'bronze' : ''; }

  update(dt) {
    const g = this.g;
    if (this.pid < 0 || g.over) return;
    // the War Council holds the clock still until a card is picked
    if (this.offer) { this.nextT += dt; return; }
    // the town centre to hold
    if (this.objId >= 0 && !this.objective()) { this._end(false); return; }
    if (!this.fight && this.n < WAVE_COUNT) {
      if (!this.warned && g.time >= this.nextT - WAVE_WARN) {
        this.warned = true;
        const w = this.plan(), ls = this.lanesOf(this.n + 1);
        const at = ls.map((l) => ({ lane: l, ...this._lane(l) })).filter((e) => e.x != null);
        g.events.emit('waveWarn', { n: this.n + 1, name: w.name, lanes: at, boss: w.boss ? w.boss.name : null, x: at[0] && at[0].x, z: at[0] && at[0].z });
      }
      if (g.time >= this.nextT) this._arrive();
    }
    // companies with a delay, and a commander's reinforcements
    for (let i = 0; i < this.queue.length; i++) if (g.time >= this.queue[i].at) { const q = this.queue.splice(i--, 1)[0]; this._spawn(q.lane, q.units); }
    if (this.boss) this._bossTick();
    if (g.time >= this._scanT) {
      this._scanT = g.time + 0.5;
      this._countKills();
      if (this.fight && !this.queue.length && !this.alive()) this._clear();
    }
    // invaders standing idle march on the nearest building left
    if (g.time >= this._idleT) {
      this._idleT = g.time + 4;
      const groups = new Map();
      for (const u of g.units) if (u.owner === this.pid && !u.dead && !u.order && u.state === 'idle') {
        const k = u.wc || 0; if (!groups.has(k)) groups.set(k, []); groups.get(k).push(u);
      }
      for (const us of groups.values()) { const t = this._target(us[0].x, us[0].z); if (t) g.cmdAttackMove(us.map((u) => u.id), t.x, t.z); }
    }
  }

  _arrive() {
    const g = this.g, w = this.plan();
    this.n++; this.fight = true; this.warned = false; this.prevT = g.time;
    const inv = g.players[this.pid]; inv.age = tierOf(this.n); g._mods(inv);
    for (const c of w.co) {
      if (c.delay > 0) this.queue.push({ at: g.time + c.delay, lane: c.lane, units: c.units });
      else this._spawn(c.lane, c.units);
    }
    if (w.boss) {
      const u = this._spawn(w.boss.lane, { [w.boss.type]: 1 }, true);
      if (u) { u.maxHp = w.boss.hp; u.hp = w.boss.hp; u.boss = w.boss.name; this.boss = { id: u.id, n: this.n, fired: [], t0: g.time }; }
    }
    const e = this._lane((w.co[0] || {}).lane || 'N');
    let count = this.alive(); for (const q of this.queue) for (const t in q.units) count += q.units[t];
    g.events.emit('waveStart', { n: this.n, name: w.name, count, boss: w.boss ? w.boss.name : null, x: e.x, z: e.z });
  }

  _clear() {
    const g = this.g;
    this.fight = false; this.cleared = this.n; this.boss = null;
    g.events.emit('waveClear', { n: this.n, score: this.score() });
    if (this.cleared >= WAVE_COUNT) { this._end(true); return; }
    this.nextT = Math.max(this.prevT + gapBefore(this.n + 1), g.time + AFTER_CLEAR);
    const kind = DRAFTS[this.n];
    if (kind && this.humans().length) {
      const taken = this.humans()[0].boons || [];
      const ids = drawOffer(g.cfg.seed, this.drafts, kind, taken);
      if (ids.length) { this.offer = { k: this.drafts, kind, ids }; g.events.emit('waveCouncil', { n: this.n, kind, ids }); }
      this.drafts++;
    }
  }

  // the player's War Council pick (a command: the same on every peer)
  pick(pid, id) {
    const g = this.g, p = g.players[pid];
    if (!this.offer || !p || p.invader || !this.offer.ids.includes(id)) return false;
    const b = BOONS[id];
    if (b.fx) { (p.boons || (p.boons = [])).push(id); g._mods(p); g._rescaleBuildings(p); g._rescaleUnits(p); }
    if (b.once) this._once(p, b.once);
    this.offer = null;
    g.events.emit('wavePick', { id, owner: pid });
    return true;
  }
  _once(p, o) {
    const g = this.g;
    if (o.res) for (const r in o.res) p.res[r] = (p.res[r] || 0) + o.res[r];
    if (o.heal) for (const u of g.units) if (u.owner === p.id && !u.dead) u.hp = Math.min(u.maxHp, u.hp + Math.round(u.maxHp * o.heal));
    if (o.units) {
      const tc = this.objective() || g.buildings.find((b) => !b.dead && b.owner === p.id && b.type === 'towncenter');
      if (tc) for (const t in o.units) for (let k = 0; k < o.units[t]; k++) {
        const f = g._freeNear(tc.x + ((k % 5) - 2) * 1.2, tc.z + (tc.size || 9) / 2 + 1.5 + ((k / 5) | 0) * 1.2, p.id);
        g._addUnit(t, p.id, f.x, f.z);
      }
    }
  }

  _end(won) {
    const g = this.g;
    g.over = { won, winnerTeam: won ? (this.humans()[0] || {}).team : -1, waves: this.n, cleared: this.cleared };
    g.over.score = this.score(); g.over.medal = this.medal();
    // (the game stops updating once it is over, so the win check that normally announces the end never runs)
    if (!g._overSent) { g._overSent = true; g.reveal = true; if (g._updateFog) g._updateFog(); g.events.emit('gameOver', { won, winnerTeam: g.over.winnerTeam }); }
  }

  // kills (score, the Spoils of War card) and the commander's fall
  _countKills() {
    const g = this.g, spoils = this.humans().filter((p) => (p.boons || []).some((id) => BOONS[id] && BOONS[id].spoils));
    for (const u of g.units) if (u.owner === this.pid && u.dead && !u.wk) {
      u.wk = 1; this.kills++;
      for (const p of spoils) p.res.gold += u.boss ? 150 : 5;
      if (u.boss) { this.bossKills++; this.boss = null; this.queue = this.queue.filter((q) => !q.boss); g.events.emit('bossDown', { name: u.boss, x: u.x, z: u.z }); }
    }
  }

  _bossTick() {
    const g = this.g, b = this.boss, u = g.entities.get(b.id), w = WAVES[b.n];
    if (!u || u.dead || !w || !w.boss) return;
    (w.boss.on || []).forEach((r, i) => {
      if (b.fired.includes(i)) return;
      const go = r.hp != null ? u.hp <= u.maxHp * r.hp : g.time >= b.t0 + r.t;
      if (!go) return;
      b.fired.push(i);
      const lane = r.lane === 'weak' ? this._weakLane() : r.lane;
      const e = this._lane(lane);
      g.events.emit('bossCall', { name: w.boss.name, lane, x: e.x, z: e.z });
      this.queue.push({ at: g.time + 6, lane, units: r.units, boss: 1 });
    });
  }
  // the open lane whose choke has the least standing defence near it
  _weakLane() {
    const g = this.g, open = this.n >= 11 ? LANES : this.n >= 6 ? ['N', 'E'] : ['N'];
    let best = open[0], bv = Infinity;
    for (const l of open) {
      const c = this._choke(l); let v = 0;
      for (const b of g.buildings) {
        if (b.dead || b.owner === this.pid || !b.done) continue;
        if (b.type !== 'tower' && b.type !== 'castle' && b.type !== 'wall' && b.type !== 'gate') continue;
        const d = (b.x - c.x) * (b.x - c.x) + (b.z - c.z) * (b.z - c.z); if (d <= 18 * 18) v += b.hp;
      }
      if (v < bv) { bv = v; best = l; }
    }
    return best;
  }

  _spawn(lane, units, one = false) {
    const g = this.g, at = this._lane(lane);
    if (at.x == null) return null;
    const types = []; for (const t in units) for (let k = 0; k < units[t]; k++) types.push(t);
    const m = g.map, N = m.size, byType = new Map();
    let ring = 0, last = null;
    for (let k = 0; k < types.length && ring < 14; ) {
      for (let dz = -ring; dz <= ring && k < types.length; dz++) for (let dx = -ring; dx <= ring && k < types.length; dx++) {
        if (Math.max(Math.abs(dx), Math.abs(dz)) !== ring) continue;
        const x = (at.x | 0) + dx, z = (at.z | 0) + dz;
        if (x < 1 || z < 1 || x >= N - 1 || z >= N - 1 || !m.isWalkable(x, z)) continue;
        const t = types[k++], u = g._addUnit(t, this.pid, x + 0.5, z + 0.5);
        u.waveN = this.n; u.wc = this.n * 16 + LANES.indexOf(lane); last = u;
        if (!byType.has(t)) byType.set(t, []); byType.get(t).push(u.id);
      }
      ring++;
    }
    // each unit type marches on its own so a cavalry raid keeps its speed; the road leads them to the town
    const goal = this.objective() || this._target(at.x, at.z);
    if (goal) for (const ids of byType.values()) g.cmdAttackMove(ids, goal.x, goal.z);
    return one ? last : null;
  }

  // the nearest standing player building to (x, z)
  _target(x, z) {
    let best = null, bd = Infinity;
    for (const b of this.g.buildings) {
      if (b.dead || b.owner === this.pid || b.owner < 0) continue;
      const p = this.g.players[b.owner]; if (!p || p.invader || p.spectator) continue;
      const d = (b.x - x) * (b.x - x) + (b.z - z) * (b.z - z);
      if (d < bd) { bd = d; best = b; }
    }
    return best;
  }

  _choke(l) {
    const L = this.g.wavesMap && this.g.wavesMap.lanes && this.g.wavesMap.lanes[l];
    if (L && L.choke) return L.choke;
    const e = this._lane(l), o = this.objective() || e;
    return { x: (e.x + o.x) / 2, z: (e.z + o.z) / 2 };
  }

  // where a lane's troops enter: the Üç Geçit map names its roads; on any other map the reachable land edge tile
  // nearest to the north / east / west edge's middle is used (found once, kept)
  _lane(l) {
    const L = this.g.wavesMap && this.g.wavesMap.lanes && this.g.wavesMap.lanes[l];
    if (L && L.entry) return L.entry;
    if (!this.lanes) this.lanes = this._findLanes();
    return this.lanes[l] || this.lanes.N || {};
  }
  _findLanes() {
    const g = this.g, m = g.map, N = m.size, tc = this.objective() || g.buildings.find((b) => !b.dead && b.type === 'towncenter' && b.owner !== this.pid);
    if (!tc) return {};
    const seen = new Uint8Array(N * N), q = new Int32Array(N * N);
    let h = 0, t = 0;
    const sx = Math.max(0, Math.min(N - 1, tc.x | 0)), sz = Math.max(0, Math.min(N - 1, tc.z | 0)), R = ((tc.size || 9) / 2 | 0) + 3;
    for (let dz = -R; dz <= R; dz++) for (let dx = -R; dx <= R; dx++) {
      const x = sx + dx, z = sz + dz; if (x < 0 || z < 0 || x >= N || z >= N) continue;
      const i = z * N + x; if (!seen[i] && m.isWalkable(x, z)) { seen[i] = 1; q[t++] = i; }
    }
    const E = 4, want = { N: [N / 2, 0], E: [N, N / 2], W: [0, N / 2] }, best = {}, bd = {};
    while (h < t) {
      const i = q[h++], x = i % N, z = (i / N) | 0;
      if (x < E || z < E || x >= N - E || z >= N - E) for (const l of LANES) {
        const d = (x - want[l][0]) * (x - want[l][0]) + (z - want[l][1]) * (z - want[l][1]);
        if (!(d >= bd[l])) { bd[l] = d; best[l] = { x: x + 0.5, z: z + 0.5 }; }
      }
      if (x > 0) { const j = i - 1; if (!seen[j] && m.isWalkable(x - 1, z)) { seen[j] = 1; q[t++] = j; } }
      if (x < N - 1) { const j = i + 1; if (!seen[j] && m.isWalkable(x + 1, z)) { seen[j] = 1; q[t++] = j; } }
      if (z > 0) { const j = i - N; if (!seen[j] && m.isWalkable(x, z - 1)) { seen[j] = 1; q[t++] = j; } }
      if (z < N - 1) { const j = i + N; if (!seen[j] && m.isWalkable(x, z + 1)) { seen[j] = 1; q[t++] = j; } }
    }
    return best;
  }

  serialize() {
    return { v: 2, n: this.n, cleared: this.cleared, nextT: this.nextT, prevT: this.prevT, fight: this.fight, warned: this.warned, queue: this.queue,
      boss: this.boss, bossKills: this.bossKills, offer: this.offer, drafts: this.drafts, objId: this.objId, kills: this.kills,
      rs: this.rs, pid: this.pid, idleT: this._idleT, scanT: this._scanT, lanes: this.lanes };
  }
  load(o) {
    if (!o) return;
    for (const k of ['n', 'cleared', 'nextT', 'prevT', 'fight', 'warned', 'queue', 'boss', 'bossKills', 'offer', 'drafts', 'objId', 'kills', 'pid', 'lanes']) if (o[k] !== undefined) this[k] = o[k];
    this.rs = o.rs >>> 0 || 7; this._idleT = +o.idleT || 0; this._scanT = +o.scanT || 0;
    if (o.v !== 2) { this.cleared = this.n; this.fight = false; }   // (a prototype save: carry on with the new rules)
  }
}
