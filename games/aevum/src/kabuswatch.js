// Aevum - Kabus match records (owner 2026-12-17: "her maçta öğrensin"). When a human plays against Kabus (the
// Nightmare AI), this keeps a small summary of how that human played: once a game minute it counts their villagers,
// army (by class), towers and walls, and how many of their soldiers stand near a Kabus town; it notes where each of
// their towers / walls / gates / castles stands, as tiles from their own start, plus the direction to Kabus (face, in
// degrees), so the layout can be rebuilt on any map, turned in quarter turns (walls stay closed). When the match ends ONE record goes to users/{uid}/kabus (best effort, in idle
// time; a record that could not go out waits in localStorage, up to KABUS_PENDING_MAX of them, and goes out from the
// menu, never during play). No names, no chat: game numbers only.
// (owner 2026-12-17, "RL'e hazır olsun") It also keeps the match's order list: every order a human gave, with the
// tick it ran at, plus the match settings (names left out). The simulation is deterministic, so settings + orders
// replay the whole match later (replayKabus), for training that needs more than the summary. A match continued from a
// save has no order list (its start is not the settings' start). Recording is one array push per order.
// The nightly trainer reads them (tools/read-kabus.mjs) and plays Kabus against these styles (tools/kabus-train.mjs).

import { UNITS } from './data.js';
import { CMD_METHODS } from './sim/game.js';
import { KABUS_BRAIN } from './sim/kabus-brain.js';

export const KABUS_PENDING_KEY = 'aevum.kabusPending';   // slot 0 (the one slot of 0.9.44 and older, same format)
export const KABUS_PENDING_INDEX = 'aevum.kabusPendingIx';   // {slot key: [time kept, length]}: small, so nothing big is read to pick a slot
export const KABUS_PENDING_MAX = 3;
export const KABUS_PENDING_CHARS = 1000000;   // all waiting records together (Safari's localStorage may hold only ~2.5M characters)
export const KABUS_PENDING_TRIES = 5;   // a stored record that failed this many sends is dropped, so it cannot block the ones behind it
export const KABUS_DAY_KEY = 'aevum.kabusDay';
export const KABUS_DAILY_CAP = 10;
export const KABUS_MIN_SECONDS = 180;   // shorter matches teach nothing
export const KABUS_LAYOUT_MAX = 800;
const LAY_CODE = { tower: 't', castle: 'c', wall: 'w', gate: 'g' };
export const KABUS_ORDERS_BYTES = 600000;   // the order list stays well under Firestore's 1 MB document

// the match settings without names / ids (they do not change the simulation)
export function replayCfg(cfg) {
  let c; try { c = JSON.parse(JSON.stringify(cfg || {})); } catch (e) { return null; }
  if (Array.isArray(c.players)) c.players = c.players.map(p => { const q = { ...(p || {}) }; delete q.name; delete q.uid; delete q.avatar; return q; });
  return c;
}

// start recording orders on game (single player: the command methods the UI calls; multiplayer: the lockstep's
// execCommand, which runs every player's orders). Returns a function that stops it.
export function recordOrders(g, rec) {
  const push = (pid, method, args) => {
    if (rec.cut) return;
    let a; try { a = JSON.stringify(args === undefined ? [] : args); } catch (e) { return; }
    rec.bytes += a.length + 24;
    if (rec.bytes > KABUS_ORDERS_BYTES) { rec.cut = true; return; }
    rec.list.push((g.tick | 0) + '|' + (pid | 0) + '|' + method + '|' + a);
  };
  const saved = [];
  const wrap = (m, f) => { saved.push([m, Object.prototype.hasOwnProperty.call(g, m), g[m]]); g[m] = f; };
  if (g.mp) {
    const ex = g.execCommand;
    wrap('execCommand', function (pid, method, args) { push(pid, method, args); return ex.call(this, pid, method, args); });
  } else {
    let depth = 0;   // a command that calls another (attack-move -> move) is one order
    for (const m of CMD_METHODS) {
      const f = g[m]; if (typeof f !== 'function') continue;
      wrap(m, function (...args) {
        if (g._inSim || g.__inSim || depth) return f.apply(this, args);
        push(g.me, m, args); depth++;
        try { return f.apply(this, args); } finally { depth--; }
      });
    }
  }
  return () => { for (let i = saved.length - 1; i >= 0; i--) { const [m, own, f] = saved[i]; if (own) g[m] = f; else delete g[m]; } };
}

// replay a recorded match: a new Game from its settings, the orders run at their ticks. Returns the game at the
// record's last tick (or at maxTick). setup(game) runs right after it is made (tests stub what Node lacks).
export function replayKabus(Game, rec, { maxTick = Infinity, setup = null } = {}) {
  const cfg = typeof rec.cfg === 'string' ? JSON.parse(rec.cfg) : rec.cfg;
  const g = new Game({ landVersion: 1, ...JSON.parse(JSON.stringify(cfg)) });   // (records from before 2026-12-22 have none: the old land)
  if (setup) setup(g);
  const list = (rec.orders || []).map(s => { const i1 = s.indexOf('|'), i2 = s.indexOf('|', i1 + 1), i3 = s.indexOf('|', i2 + 1); return [+s.slice(0, i1), +s.slice(i1 + 1, i2), s.slice(i2 + 1, i3), JSON.parse(s.slice(i3 + 1))]; });
  const end = Math.min(maxTick, rec.endTick != null ? rec.endTick : Infinity);
  let i = 0;
  const run = () => { while (i < list.length && list[i][0] <= g.tick) { const [, pid, m, a] = list[i++]; if (rec.mode === 'mp') { g.__inSim = true; try { g.execCommand(pid, m, a); } catch (e) { /* as live */ } finally { g.__inSim = false; } } else { try { g[m](...a); } catch (e) { /* as live */ } } } };
  while (g.tick < end && !g.over) { run(); g.update(1 / 30); }
  run();
  return g;
}

// the difficulty an AI player really plays at. A single-player game against ONE enemy has the legacy cfg
// ({enemies: 1, difficulty}, no cfg.players), so player.difficulty stays unset there; its AIController still plays at
// cfg.difficulty (Game: p.difficulty || cfg.difficulty). Before 2026-12-21 this file read only player.difficulty and so
// never recorded a 1v1 against Kabus.
export function aiDifficulty(game, p) {
  if (!p) return null;
  const a = game && Array.isArray(game.ais) ? game.ais.find(x => x && x.playerId === p.id) : null;
  if (a && a.difficulty) return a.difficulty;
  const cp = game && game.cfg && game.cfg.players;
  return p.difficulty || (Array.isArray(cp) && cp[p.id] && cp[p.id].difficulty) || (game && game.cfg && game.cfg.difficulty) || null;
}
// (Aegis, the ally, is not a Kabus to learn from)
const isNm = (game, p) => !!(p && p.isAI && !p.spectator && !p.aegis && aiDifficulty(game, p) === 'nightmare');

// the Kabus players this human plays against (enemies only), or [] when there are none
export function kabusFoes(game, me) {
  const p = game && game.players && game.players[me];
  if (!p || p.isAI || p.spectator) return [];
  return game.players.filter(q => isNm(game, q) && q.team !== p.team);
}

// the frame for layouts: origin at the human's start, +x toward the nearest Kabus start
export function kabusFrame(game, me) {
  const p = game.players[me], foes = kabusFoes(game, me);
  let best = null, bd = Infinity;
  for (const q of foes) { const d = Math.hypot(q.startX - p.startX, q.startZ - p.startZ); if (d < bd) { bd = d; best = q; } }
  if (!best || !bd) return { ox: p.startX, oz: p.startZ, fx: 1, fz: 0 };
  return { ox: p.startX, oz: p.startZ, fx: (best.startX - p.startX) / bd, fz: (best.startZ - p.startZ) / bd };
}
// world -> frame (rounded tiles)
export function toFrame(F, x, z) {
  const dx = x - F.ox, dz = z - F.oz;
  return [Math.round(dx * F.fx + dz * F.fz), Math.round(-dx * F.fz + dz * F.fx)];
}

// one sample of the human (and of Kabus) at this moment
export function kabusSample(game, me, foeIds) {
  const p = game.players[me], m = Math.round((game.time || 0) / 60);
  const cls = { infantry: 0, ranged: 0, cavalry: 0, siege: 0 };
  let v = 0, mil = 0, near = 0, kv = 0, km = 0, kt = 0, tw = 0, wl = 0;
  const towns = [];
  for (const b of game.buildings) {
    if (b.dead) continue;
    if (b.owner === me) { if (b.type === 'tower' || b.type === 'castle') tw++; else if (b.type === 'wall' || b.type === 'gate') wl++; }
    else if (foeIds.includes(b.owner)) { if (b.type === 'towncenter') towns.push(b); if (b.type === 'tower' || b.type === 'castle') kt++; }
  }
  for (const u of game.units) {
    if (u.dead) continue;
    const d = UNITS[u.type]; if (!d) continue;
    const civ = d.cls === 'civil';
    if (u.owner === me) {
      if (u.type === 'villager') v++;
      else if (!civ && d.atk > 0) {
        mil++; if (cls[d.cls] != null) cls[d.cls]++;
        for (const t of towns) if ((t.x - u.x) * (t.x - u.x) + (t.z - u.z) * (t.z - u.z) < 35 * 35) { near++; break; }
      }
    } else if (foeIds.includes(u.owner)) { if (u.type === 'villager') kv++; else if (!civ && d.atk > 0) km++; }
  }
  return { me: [m, v, mil, tw, wl, p.age | 0, near, cls.infantry, cls.ranged, cls.cavalry, cls.siege], kab: [m, kv, km, kt] };
}

const slotKey = (i) => (i ? KABUS_PENDING_KEY + '.' + i : KABUS_PENDING_KEY);
// a document id in the format cloud/sync.js uses (time base36 - 6 random characters)
export const recordId = () => Date.now().toString(36) + '-' + (Math.random().toString(36) + '000000').slice(2, 8);

// what the record needs from the game at its last tick (cheap: a few counts and the state hash; no copies).
// lazyHash: a finished match (game.over: the simulation no longer ticks) leaves the hash to kabusRecord, in idle time
// (~4 ms on a 512 map with 30k entities)
export function kabusSnap(m, lazyHash = false) {
  const g = m.game, p = g.players[m.me], over = g.over || null;
  return {
    secs: Math.round(g.time || 0), over: !!over, won: over ? (over.winnerTeam != null ? over.winnerTeam === p.team : !!over.won) : null,
    mp: !!g.mp, humans: g.players.filter(q => q && !q.isAI && !q.spectator).length,
    others: g.players.filter(q => q && q.isAI && !q.spectator && aiDifficulty(g, q) !== 'nightmare').length,
    tick: g.tick | 0, hash: m.ord && !m.ord.cut && typeof g.hash === 'function' ? (lazyHash && over ? undefined : g.hash()) : null,
  };
}
// the record from a snapshot (null when the match was too short to teach anything)
export function kabusRecord(m, snap) {
  if (!snap || snap.secs < KABUS_MIN_SECONDS) return null;
  const firstAt = (m.s.find(r => r[6] >= 5) || [null])[0];
  const cfg = m.game.cfg || {};
  return {
    // rid: the record's own document id, made once here, so a retry of a send that did reach the server (a lost
    // reply, a closed page) writes the same document again instead of a second copy (cloud/sync.js logKabus)
    rid: recordId(),
    v: m.meta.version || null, ...(m.meta.build ? { gb: String(m.meta.build).slice(0, 12) } : {}), brain: KABUS_BRAIN.version, secs: snap.secs, won: snap.won, left: !snap.over,
    map: { size: cfg.mapSize || null, type: cfg.mapType || null, seed: cfg.seed || null }, eco: cfg.ecoSpeed || 1, peace: cfg.peaceTime || 0,
    mp: snap.mp, humans: snap.humans, kabus: m.foeIds.length, others: snap.others,
    firstAt, face: Math.round(Math.atan2(m.F.fz, m.F.fx) * 180 / Math.PI), s: m.s, k: m.k, lay: m.lay,
    // replay: settings + orders + the tick and state hash they must reach (a replay that differs is a broken one)
    ...(m.ord && !m.ord.cut ? { mode: m.ord.mode, cfg: JSON.stringify(m.ord.cfg), orders: m.ord.list, endTick: snap.tick, endHash: snap.hash !== undefined ? snap.hash : ((m.game.tick | 0) === snap.tick ? m.game.hash() : null) } : {}),
  };
}

export class KabusWatch {
  // playing(): true while a match is played (records are then held in memory, nothing is written or sent)
  constructor({ ls = null, send = null, playing = null } = {}) { this.ls = ls; this.send = send; this.playing = playing; this.m = null; this._held = []; this._flushing = false; }
  get active() { return !!this.m; }

  // call when a match starts; does nothing unless a human plays against Kabus
  begin(game, meta = {}) {
    this.m = null;
    try {
      const me = game && game.me;
      if (!game || game.cfg && (game.cfg.tutorial || game.cfg.sandbox)) return;
      const foes = kabusFoes(game, me); if (!foes.length) return;
      this.m = { game, me, foeIds: foes.map(q => q.id), F: kabusFrame(game, me), next: 0, s: [], k: [], lay: [], seen: new Set(), meta };
      // the order list only for a match that starts here (not one continued from a save)
      if ((game.tick | 0) === 0) { this.m.ord = { list: [], bytes: 0, cut: false, cfg: replayCfg(game.cfg), mode: game.mp ? 'mp' : 'sp' }; this.m.unhook = recordOrders(game, this.m.ord); }
    } catch (e) { this.m = null; }
  }
  // call every frame (cheap: one sample per game minute)
  tick() {
    const m = this.m; if (!m) return;
    const g = m.game; if ((g.time || 0) < m.next) return;
    m.next = (Math.floor((g.time || 0) / 60) + 1) * 60;
    try {
      const smp = kabusSample(g, m.me, m.foeIds);
      m.s.push(smp.me); m.k.push(smp.kab);
      if (m.lay.length < KABUS_LAYOUT_MAX) for (const b of g.buildings) {
        if (b.dead || b.owner !== m.me || !b.done || !LAY_CODE[b.type] || m.seen.has(b.id)) continue;
        m.seen.add(b.id);
        const row = [LAY_CODE[b.type], b.tx - Math.round(m.F.ox), b.tz - Math.round(m.F.oz), smp.me[0]];
        if (b.type === 'gate') row.push(b.rot | 0);
        m.lay.push(row);
        if (m.lay.length >= KABUS_LAYOUT_MAX) break;
      }
    } catch (e) { /* never in the way */ }
  }
  // the record of the match so far (null when there is nothing worth sending)
  record() { const m = this.m; return m ? kabusRecord(m, kabusSnap(m)) : null; }
  // call when the match ends or is left. Only the cheap part runs here (the last sample and the end tick; the state
  // hash too when the match was left, as the game object may tick on); the record is built, counted and sent in idle
  // time. unloading: the page is closing (no idle time left: kept in localStorage for the next visit).
  end(unloading = false) {
    const m = this.m; if (!m) return;
    let snap = null;
    try { this.tick(); snap = kabusSnap(m, !unloading); } catch (e) { snap = null; }
    try { if (m.unhook) m.unhook(); } catch (e) { /* ignore */ }
    this.m = null;
    if (!snap || snap.secs < KABUS_MIN_SECONDS) return;
    const out = () => {
      let rec = null; try { rec = kabusRecord(m, snap); } catch (e) { rec = null; }
      if (!rec || !this._dayOk()) return;
      if (unloading || !this.send) { this._keep(rec, unloading); return; }
      // another match already runs (this one was replaced): no JSON or network work now, it goes out from the menu
      if (this._playing()) { this._hold(rec); return; }
      this._send(rec).then(ok => { if (!ok) this._keep(rec); });
    };
    if (unloading) out(); else this._idle(out);
  }
  // records that could not go out (closed page, offline, signed out): one at a time, oldest first, in idle time; a
  // record leaves localStorage only once the cloud took it, the first failure stops (the rest wait for the next try).
  // Call it from the menu only (main.js tryFlush). -> true when something is waiting.
  flushPending() {
    if (!this.send || this._flushing) return false;
    if (!this._held.length && !this._slotsUsed().length) return false;
    this._flushing = true;
    const step = () => {
      if (this._playing()) { this._flushing = false; return; }   // a match started: stop, the rest waits
      let rec = null, slot = null, stamp = null;
      if (this._held.length) rec = this._held[0];
      else {
        slot = this._slotsUsed()[0];
        // (the slot's stamp: while this send runs, _keep may drop this record and put a newer one in the same slot;
        // the newer one must not be removed when this send succeeds)
        if (slot) { stamp = this._stamp(slot); try { rec = JSON.parse(this.ls.getItem(slot) || 'null'); } catch (e) { rec = null; } }
        if (slot && !rec) { this._unslot(slot); this._idle(step); return; }   // unreadable: drop it, go on
      }
      if (!rec) { this._flushing = false; return; }
      this._send(rec).then(ok => {
        // (a held record leaves memory either way: sent, or written to localStorage for the next try)
        if (!slot) { const i = this._held.indexOf(rec); if (i >= 0) this._held.splice(i, 1); if (!ok) this._keep(rec); }
        if (!ok) {
          // a stored record that keeps failing (e.g. an upload that never fits the timeout) is dropped after a few
          // tries and the next one goes; otherwise stop, the rest waits for the next menu visit
          if (slot && this._stamp(slot) === stamp && !(typeof navigator !== 'undefined' && navigator.onLine === false) && this._failed(slot) >= KABUS_PENDING_TRIES) { this._unslot(slot); this._idle(step); return; }
          this._flushing = false; return;
        }
        if (slot && this._stamp(slot) === stamp) this._unslot(slot);
        this._idle(step);
      });
    };
    this._idle(step);
    return true;
  }
  // the page is closing: records held in memory go to localStorage (pagehide)
  persist() { const h = this._held.splice(0); for (const r of h) this._keep(r, true); }
  _send(rec) {
    let p; try { p = Promise.resolve(this.send(rec)); } catch (e) { p = Promise.resolve(false); }
    return p.then(ok => !!ok, () => false);
  }
  _playing() { try { return !!(this.playing && this.playing()); } catch (e) { return false; } }
  _idle(fn) {
    try { if (typeof requestIdleCallback === 'function') requestIdleCallback(fn, { timeout: 5000 }); else setTimeout(fn, 0); } catch (e) { /* ignore */ }
  }
  _hold(rec) { this._held.push(rec); if (this._held.length > KABUS_PENDING_MAX) this._held.shift(); }
  // -> [[slot key, time, length]] of the filled slots, oldest first
  _index() {
    let ix = null; try { ix = this.ls ? JSON.parse(this.ls.getItem(KABUS_PENDING_INDEX) || 'null') : null; } catch (e) { ix = null; }
    return ix && typeof ix === 'object' && !Array.isArray(ix) ? ix : {};
  }
  _slotsUsed() {
    if (!this.ls) return [];
    const ix = this._index(), out = [];
    for (let i = 0; i < KABUS_PENDING_MAX; i++) {
      const k = slotKey(i), e = ix[k];
      if (Array.isArray(e)) out.push([k, +e[0] || 0, +e[1] || 0]);
      else if (i === 0) { let v = null; try { v = this.ls.getItem(k); } catch (err) { v = null; } if (v) out.push([k, 0, v.length]); }   // the old single slot: no index entry
    }
    out.sort((a, b) => a[1] - b[1]);
    return out.map(e => e[0]);
  }
  // the time a slot was filled ('0' for the old single slot without an index entry, '' for an empty slot)
  _stamp(k) {
    const e = this._index()[k];
    if (Array.isArray(e)) return String(+e[0] || 0);
    if (k !== slotKey(0)) return '';
    let v = null; try { v = this.ls.getItem(k); } catch (err) { v = null; }
    return v ? '0' : '';
  }
  // one more failed send for a slot -> the failures so far (kept in the index: the record itself is never rewritten)
  _failed(k) {
    const ix = this._index(); let e = ix[k];
    if (!Array.isArray(e)) { let v = null; try { v = this.ls.getItem(k); } catch (err) { v = null; } if (!v) return 0; e = [0, v.length]; }
    e[2] = (+e[2] || 0) + 1; ix[k] = e; this._saveIndex(ix);
    return e[2];
  }
  _unslot(k) {
    try { this.ls.removeItem(k); } catch (e) { /* ignore */ }
    try { const ix = this._index(); delete ix[k]; this.ls.setItem(KABUS_PENDING_INDEX, JSON.stringify(ix)); } catch (e) { /* ignore */ }
  }
  // keep a record for later. During play it stays in memory (the JSON text of a long match is ~0.5 MB: never built
  // while someone plays); now: the page is closing, write it anyway.
  _keep(rec, now = false) {
    if (!this.ls) return;
    if (!now && this._playing()) { this._hold(rec); return; }
    let s; try { s = JSON.stringify(rec); } catch (e) { return; }
    if (s.length > KABUS_PENDING_CHARS) return;
    const ix = this._index();
    // a free slot; none free or too little room left: drop the oldest until it fits
    const used = () => { const l = []; for (let i = 0; i < KABUS_PENDING_MAX; i++) { const k = slotKey(i); if (Array.isArray(ix[k])) l.push([k, +ix[k][0] || 0, +ix[k][1] || 0]); } return l.sort((a, b) => a[1] - b[1]); };
    if (!Array.isArray(ix[slotKey(0)])) { let v = null; try { v = this.ls.getItem(slotKey(0)); } catch (e) { v = null; } if (v) ix[slotKey(0)] = [0, v.length]; }
    for (let guard = 0; guard <= KABUS_PENDING_MAX; guard++) {
      const l = used(), total = l.reduce((a, e) => a + e[2], 0);
      if (l.length < KABUS_PENDING_MAX && total + s.length <= KABUS_PENDING_CHARS) break;
      if (!l.length) break;
      try { this.ls.removeItem(l[0][0]); } catch (e) { /* ignore */ }
      delete ix[l[0][0]];
    }
    let free = null; for (let i = 0; i < KABUS_PENDING_MAX && !free; i++) if (!Array.isArray(ix[slotKey(i)])) free = slotKey(i);
    if (!free) return;
    const write = () => { this.ls.setItem(free, s); ix[free] = [Date.now(), s.length]; };
    try { write(); } catch (e) {
      // the storage is full: make room once (the oldest waiting record), else drop this one
      const l = used(); if (!l.length) { this._saveIndex(ix); return; }
      try { this.ls.removeItem(l[0][0]); } catch (x) { /* ignore */ }
      delete ix[l[0][0]];
      try { write(); } catch (x) { /* full: drop it */ }
    }
    this._saveIndex(ix);
  }
  _saveIndex(ix) { try { this.ls.setItem(KABUS_PENDING_INDEX, JSON.stringify(ix)); } catch (e) { /* ignore */ } }
  _dayOk() {
    if (!this.ls) return true;
    try {
      const day = new Date().toISOString().slice(0, 10), cur = JSON.parse(this.ls.getItem(KABUS_DAY_KEY) || 'null');
      const n = cur && cur.day === day ? cur.n : 0;
      if (n >= KABUS_DAILY_CAP) return false;
      this.ls.setItem(KABUS_DAY_KEY, JSON.stringify({ day, n: n + 1 }));
      return true;
    } catch (e) { return true; }
  }
}
