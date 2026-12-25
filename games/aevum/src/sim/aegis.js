// Aegis (owner 2026-12-20): the player's ally. It is the live Nemesis brain (the Nightmare AIController with its learned
// genes and Astra's strategy model) on the player's team, plus this order layer: the captain gives it orders (a flare
// wheel, the chat, quick buttons) and Aegis bends its own play to them. It never conjures anything: it trains the army
// it needs and says what it is doing ("8 askerim var, 12 olunca çıkıyorum"). With no order it plays on its own.
// Deterministic: game time, the controller's own memory and the commands only (no Math.random, no wall clock);
// replies go out as 'aegis' events that the UI turns into chat lines (code + numbers, no text in the sim).
import { dhypot } from './dmath.js';
import { BUILDINGS } from '../data.js';

const d2 = (ax, az, bx, bz) => { const dx = ax - bx, dz = az - bz; return dx * dx + dz * dz; };

export const AEGIS_VERBS = ['attack', 'rally', 'together', 'go', 'help', 'hold', 'retreat', 'tribute', 'auto', 'tower'];
const POINT_VERBS = ['attack', 'rally', 'together', 'hold', 'tower'];
const RES = ['food', 'wood', 'gold', 'stone'];
const TTL = { attack: 360, rally: 360, together: 360, help: 150, hold: 360 };
const NEED = { attack: 6, help: 3, together: 8 };   // soldiers it wants before it moves out
const FIGHT_R = 16, HELP_R = 22;

// an order from the network / the UI -> a clean copy, or null (unknown verb, missing point, bad numbers)
export function cleanAegisOrder(o, N) {
  if (!o || typeof o !== 'object' || !AEGIS_VERBS.includes(o.verb)) return null;
  const fin = v => typeof v === 'number' && Number.isFinite(v);
  const out = { verb: o.verb };
  if (fin(o.x) && fin(o.z)) { out.x = Math.max(1, Math.min(N - 2, Math.round(o.x))); out.z = Math.max(1, Math.min(N - 2, Math.round(o.z))); }
  if (POINT_VERBS.includes(o.verb) && out.x == null) return null;
  if (o.verb === 'tribute') {
    if (!RES.includes(o.res)) return null;
    out.res = o.res; out.amount = fin(o.amount) ? Math.max(10, Math.min(5000, Math.round(o.amount))) : 200;
  }
  return out;
}

const st = (ai) => ai.ag || (ai.ag = { mil: null, talk: -99, said: {}, pushes: ai.stats.pushes || 0, back: null });
const grp = (ai) => ai.groups.find(gr => gr.kind === 'aegis') || null;
const live = (ai, gr) => gr.ids.map(id => ai.alive(id)).filter(u => u && u.owner === ai.pid);
const centre = (us) => { let x = 0, z = 0; for (const u of us) { x += u.x; z += u.z; } return { x: x / us.length, z: z / us.length }; };

// a reply / call-out: the UI shows it in the chat of Aegis's team ({0} = n, {1} = m in the text)
function say(ai, code, p = {}) {
  const g = ai.game;
  try { g.events && g.events.emit && g.events.emit('aegis', Object.assign({ pid: ai.pid, code, t: g.time }, p)); } catch (e) { /* never in the way */ }
}
// proactive lines: at most one every 40 s, each kind on its own longer cooldown
function call(ai, code, cool, p) {
  const A = st(ai), now = ai.game.time;
  if (now - A.talk < 40 || now - (A.said[code] ?? -1e9) < cool) return false;
  A.talk = now; A.said[code] = now; say(ai, code, p); return true;
}

// soldiers free to go: the pool minus a home guard, plus the brain's own push and raids out on the field (an order
// takes them over: the player asked for the army, not for a second front)
function avail(ai, c, keepFrac) {
  const keep = Math.max(c.homeGuard || 0, Math.floor(c.pool.length * keepFrac));
  const out = [];
  for (const gr of ai.groups) if (gr.kind === 'push' || gr.kind === 'raid') for (const u of live(ai, gr)) out.push(u);
  return out.concat(c.pool.filter(u => !u.aboard).sort((a, b) => d2(b.x, b.z, c.home.x, c.home.z) - d2(a.x, a.z, c.home.x, c.home.z)).slice(0, Math.max(0, c.pool.length - keep)));
}
// the nearest enemy we know of around a point: a unit we see now, else a remembered building
function foeNear(ai, x, z, r) {
  let best = null, bd = r * r;
  for (const m of ai.mem.values()) {
    if (m.kind === 'unit' && (m.st !== ai.vstamp || m.naval)) continue;
    if (m.kind === 'building' && (m.type === 'wall' || m.type === 'rail')) continue;
    const dd = d2(m.x, m.z, x, z) - (m.kind === 'unit' && m.mil ? 30 : 0);
    if (dd < bd) { bd = dd; best = m; }
  }
  return best;
}
function foesAround(ai, x, z, r) { let n = 0; for (const m of ai.mem.values()) if (m.kind === 'unit' && m.mil && !m.naval && m.st === ai.vstamp && d2(m.x, m.z, x, z) < r * r) n++; return n; }

function newGroup(ai, ids, o, phase) {
  const g = ai.game;
  // our own push and raids out on the field join the order (the player asked for the army, not for a second front)
  for (const gr of ai.groups.slice()) if (gr.kind === 'push' || gr.kind === 'raid') { for (const id of gr.ids) if (ids.indexOf(id) < 0) ids.push(id); ai._dropGroup(gr); }
  let gr = grp(ai);
  if (gr) { for (const id of ids) if (gr.ids.indexOf(id) < 0) gr.ids.push(id); }
  else { gr = { kind: 'aegis', ids: ids.slice(), initial: 0, phase, start: g.time, phaseT: g.time, kills: 0, razed: 0, tx: o.x, tz: o.z }; ai.groups.push(gr); }
  gr.initial = Math.max(gr.initial, gr.ids.length); gr.phase = phase; gr.phaseT = g.time; gr.tx = o.px; gr.tz = o.pz; gr.reinfT = g.time;
  return gr;
}
function release(ai, gr, home, c) {
  if (!gr) return;
  ai._dropGroup(gr);
  if (home) { const us = live(ai, gr); if (us.length) ai.game.cmdMove(us.map(u => u.id), c.rally.x, c.rally.z); }
}
function endOrder(ai, c, code, p, home = true) {
  const A = st(ai); A.mil = null;
  release(ai, grp(ai), home, c);
  if (code) say(ai, code, p);
}

// ---- a new order (Game.cmdAegis, already validated: the sender may command this Aegis) ----
export function aegisOrder(ai, from, o) {
  const g = ai.game, A = st(ai), now = g.time, me = ai.me();
  if (!me || me.defeated) return false;
  if (o.verb === 'tribute') {
    const have = Math.floor(me.res[o.res] || 0);
    // it keeps enough to run its own town: at most 60 % of what it holds
    const can = Math.min(o.amount, Math.floor(have * 0.6));
    if (can < 10) { say(ai, 'noRes', { to: from, res: o.res, n: have }); return true; }
    if (!g.cmdTribute(ai.pid, from, o.res, can)) { say(ai, 'noRes', { to: from, res: o.res, n: have }); return true; }
    say(ai, can < o.amount ? 'sentPart' : 'sent', { to: from, res: o.res, n: can, m: o.amount });
    return true;
  }
  // (owner 2026-12-20 "kule yapma niye yok") a tower at the point: its own slot, the army orders go on beside it
  if (o.verb === 'tower') { A.tw = { from, t: now, x: o.x, z: o.z }; say(ai, 'towerAck', { to: from, x: o.x, z: o.z }); return true; }
  if (o.verb === 'auto') { A.mil = null; A.cmd = { verb: 'auto' }; say(ai, 'auto', { to: from }); return true; }
  if (o.verb === 'retreat') { A.mil = null; A.cmd = { verb: 'retreat' }; say(ai, 'retreat', { to: from }); return true; }
  if (o.verb === 'go') {
    const w = A.mil;
    if (w && (w.verb === 'together' || w.verb === 'rally' || w.verb === 'hold')) {
      // the waiting army goes in: at the target the player marked, else at what the brain would hit from there
      A.mil = { verb: 'attack', from, t: now, px: w.verb === 'together' ? w.x : null, pz: w.verb === 'together' ? w.z : null, x: w.x, z: w.z, auto: w.verb !== 'together', go: true };
      say(ai, 'charge', { to: from }); return true;
    }
    A.mil = { verb: 'attack', from, t: now, px: null, pz: null, auto: true, go: true };
    say(ai, 'ackAttack', { to: from }); return true;
  }
  // a point order: where the army goes. Birlikte saldırı waits 34 tiles in front of the target, on our side (closer
  // stood inside the enemy town: the army fought there and never gathered)
  const m = { verb: o.verb, from, t: now, x: o.x, z: o.z, px: o.x, pz: o.z };
  if (o.verb === 'help' && m.x == null) {
    // no point given: the sender's town
    const p = g.players[from]; const tc = g.buildingsOf(from).find(b => b.type === 'towncenter' && b.done);
    m.x = m.px = tc ? tc.x : p.startX; m.z = m.pz = tc ? tc.z : p.startZ;
  }
  if (o.verb === 'together') {
    const H = { x: me.startX, z: me.startZ }, L = dhypot(H.x - o.x, H.z - o.z) || 1;
    const k = Math.min(34, L * 0.6), f = ai._freeish(o.x + (H.x - o.x) / L * k, o.z + (H.z - o.z) / L * k);
    m.px = Math.round(f.x); m.pz = Math.round(f.z);
  }
  A.mil = m;
  say(ai, { attack: 'ackAttack', rally: 'ackRally', together: 'ackTogether', help: 'ackHelp', hold: 'ackHold' }[o.verb], { to: from, x: m.px, z: m.pz });
  return true;
}

// does an order hold the army? (then the brain's own pushes and raids wait)
export function aegisBusy(ai) { const A = ai.ag; return !!(A && A.mil) || ai.groups.some(gr => gr.kind === 'aegis'); }

// ---- every think of an Aegis controller ----
export function aegisThink(ai, c) {
  const g = ai.game, now = g.time, A = st(ai);
  // one-shot commands
  if (A.cmd) {
    const cmd = A.cmd; A.cmd = null;
    if (cmd.verb === 'auto') release(ai, grp(ai), false, c);
    if (cmd.verb === 'retreat') {
      release(ai, grp(ai), true, c);
      for (const gr of ai.groups.slice()) if ((gr.kind === 'push' || gr.kind === 'raid') && gr.phase !== 'back') ai._retreat(gr, c);
      ai.nextPush = Math.max(ai.nextPush, now + 90); ai.nextRaid = Math.max(ai.nextRaid, now + 60);
    }
  }
  // the brain launched a push on its own: tell the team
  if ((ai.stats.pushes || 0) > A.pushes) { A.pushes = ai.stats.pushes; const p = ai.groups.find(gr => gr.kind === 'push'); if (p) call(ai, 'ownPush', 60, { n: p.ids.length, x: p.tx, z: p.tz }); }
  // survival first: a big attack on our own town brings the army home (a help order for an ally excepted)
  const homeFoes = foesAround(ai, c.home.x, c.home.z, 28);
  if (A.tw) towerOrder(ai, c);
  const o = A.mil;
  if (o && homeFoes >= 6 && homeFoes > c.pool.length * 1.5 && o.verb !== 'help') { endOrder(ai, c, 'homeHit', { n: homeFoes }); return talk(ai, c, homeFoes); }
  if (o && now - o.t > (TTL[o.verb] || 300)) { endOrder(ai, c, o.verb === 'rally' || o.verb === 'hold' ? 'released' : 'timeout', {}, o.verb !== 'rally' && o.verb !== 'hold'); return talk(ai, c, homeFoes); }
  if (o) runOrder(ai, c, o);
  else { const gr = grp(ai); if (gr) release(ai, gr, false, c); }
  talk(ai, c, homeFoes);
}

function runOrder(ai, c, o) {
  const g = ai.game, now = g.time, A = st(ai);
  let gr = grp(ai);
  if (gr) { const us = live(ai, gr); gr.ids = us.map(u => u.id); if (!us.length) { ai._dropGroup(gr); gr = null; if (o.out) { endOrder(ai, c, 'beaten', {}); return; } } }
  // ---- attack: no point (Şimdi / Düşmana saldır): what the brain would hit
  if (o.verb === 'attack' && o.px == null) {
    const from = gr ? centre(live(ai, gr)) : c.home;
    const t = ai._pushTarget(from);
    if (!t) { endOrder(ai, c, 'noTarget', {}, false); return; }
    o.px = t.x; o.pz = t.z;
  }
  const keep = o.verb === 'help' ? 0.15 : 0.2;
  // ---- not out yet: gather the soldiers it needs (it trains them; it says how many it has)
  if (!gr || !o.out) {
    const av = avail(ai, c, keep);
    const have = av.length + (gr ? gr.ids.length : 0);
    const need = o.verb === 'rally' || o.verb === 'hold' ? 1 : (o.go ? 3 : NEED[o.verb] || 4);
    const waited = now - o.t;
    if (have < need && !(waited > 75 && have >= Math.min(need, 3))) {
      if (!o.fewT || now - o.fewT > 45) { o.fewT = now; say(ai, have ? 'few' : 'none', { to: o.from, n: have, m: need }); }
      return;
    }
    const ids = av.map(u => u.id);
    const phase = o.verb === 'attack' || o.verb === 'help' ? 'go' : 'hold';
    gr = newGroup(ai, ids, o, phase);
    o.out = true; o.outT = now;
    g.cmdAttackMove(gr.ids, o.px, o.pz);
    if (o.verb === 'attack') say(ai, 'out', { to: o.from, n: gr.ids.length, x: o.px, z: o.pz });
    else if (o.verb === 'help') say(ai, 'helpOut', { to: o.from, n: gr.ids.length, x: o.px, z: o.pz });
    return;
  }
  const us = live(ai, gr); if (!us.length) return;
  const at = centre(us);
  // new soldiers join every 25 s (the home guard stays)
  if (now - (gr.reinfT || 0) > 25 && o.verb !== 'help') {
    const add = avail(ai, c, keep).filter(u => gr.ids.indexOf(u.id) < 0).map(u => u.id);
    gr.reinfT = now;
    if (add.length >= 2) { gr.ids.push(...add); gr.initial = Math.max(gr.initial, gr.ids.length); g.cmdAttackMove(add, gr.phase === 'hold' ? o.px : at.x, gr.phase === 'hold' ? o.pz : at.z); }
  }
  if (o.verb === 'rally' || o.verb === 'hold' || o.verb === 'together') {
    // hold the spot: fight what comes close, walk back the ones that chased too far
    const f = foeNear(ai, o.px, o.pz, FIGHT_R);
    if (f && f.kind === 'unit') ai._fight(us, f, 6);
    else {
      const stray = us.filter(u => d2(u.x, u.z, o.px, o.pz) > 7 * 7 && (!u.order || u.order.type !== 'move')).map(u => u.id);
      if (stray.length && now - (gr.backT || 0) > 5) { g.cmdMove(stray, o.px, o.pz); gr.backT = now; }
    }
    const arrived = us.filter(u => d2(u.x, u.z, o.px, o.pz) < 14 * 14).length;
    if ((o.verb === 'rally' || o.verb === 'hold') && !o.massed && arrived >= Math.max(6, us.length * 0.75)) { o.massed = true; say(ai, 'massed', { to: o.from, n: us.length }); }
    if (o.verb === 'together') {
      if (!o.ready && arrived >= us.length * 0.6 && (arrived >= 6 || (now - o.outT > 90 && arrived >= 4))) { o.ready = now; say(ai, 'ready', { to: o.from, n: us.length, x: o.x, z: o.z }); }
      // nobody gave the signal: after 3 minutes it goes in alone rather than stand there all game
      if (o.ready && now - o.ready > 180) { A.mil = { verb: 'attack', from: o.from, t: now, px: o.x, pz: o.z, out: true, outT: now, go: true }; g.cmdAttackMove(gr.ids, o.x, o.z); gr.phase = 'go'; say(ai, 'goAlone', { to: o.from }); }
    }
    return;
  }
  // ---- attack / help: march (attack-move), fight what is at the point, done when the point is clear for 15 s
  const R = o.verb === 'help' ? HELP_R : FIGHT_R;
  const f = foeNear(ai, o.px, o.pz, R) || (o.verb === 'attack' ? foeNear(ai, at.x, at.z, 9) : null);
  const lost = 1 - us.length / Math.max(1, gr.initial);
  if (gr.initial >= 4 && lost >= 0.7 && !gr.razed) { endOrder(ai, c, 'beaten', { to: o.from, n: us.length }); return; }
  if (f) { o.clearT = null; ai._fight(us, f, 6); return; }
  const there = d2(at.x, at.z, o.px, o.pz) < 9 * 9;
  if (!there) {
    const idle = us.filter(u => !u.order || u.order.auto).map(u => u.id);
    if (idle.length && now - (gr.backT || 0) > 4) { g.cmdAttackMove(idle, o.px, o.pz); gr.backT = now; }
    return;
  }
  if (o.clearT == null) o.clearT = now;
  if (now - o.clearT < 15) return;
  // "Şimdi" / "Düşmana saldır" with no point: on to the next thing the brain would hit, until nothing is left
  if (o.auto) { const t = ai._pushTarget(at); if (t) { o.px = t.x; o.pz = t.z; o.clearT = null; g.cmdAttackMove(us.map(u => u.id), t.x, t.z); return; } }
  endOrder(ai, c, o.verb === 'help' ? 'helpDone' : 'done', { to: o.from, n: gr.kills || 0 });
}

// ---- the tower order: pay for it like any building (it says what it is short of), a villager or two walk out and
// build it at the marked spot; done when it stands. Gives up after 5 minutes, or at once when no tower fits there.
function towerOrder(ai, c) {
  const g = ai.game, now = g.time, A = st(ai), T = A.tw;
  if (now - (T.scan || -9) < 2) return; T.scan = now;
  const to = T.from;
  if (T.id != null) {
    const b = g.getEntity(T.id);
    if (!b || b.dead) { A.tw = null; say(ai, 'towerLost', { to }); return; }
    if (b.done) { A.tw = null; say(ai, 'towerDone', { to, x: Math.round(b.x), z: Math.round(b.z) }); return; }
    if (now - T.t > 420) { A.tw = null; say(ai, 'timeout', { to }); }
    return;
  }
  if (now - T.t > 420) { A.tw = null; say(ai, 'timeout', { to }); return; }
  if (!ai.unlocked('building', 'tower')) { A.tw = null; say(ai, 'towerLocked', { to }); return; }
  const cost = BUILDINGS.tower.cost, me = ai.me();
  if (!g.canAfford(ai.pid, cost)) {
    if (!T.saveT || now - T.saveT > 45) { T.saveT = now; say(ai, 'towerSave', { to, n: Math.floor(me.res.stone || 0), m: cost.stone || 0, w: Math.floor(me.res.wood || 0), wm: cost.wood || 0 }); }
    return;
  }
  const n0 = c.blds.length;
  if (ai.tryBuild(c, 'tower', 0, 5, { x: T.x, z: T.z }, 2) || ai.tryBuild(c, 'tower', 5, 9, { x: T.x, z: T.z }, 2)) {
    const b = c.blds[c.blds.length - 1]; T.id = c.blds.length > n0 && b ? b.id : null; T.t = now;
    say(ai, 'towerStart', { to, x: T.x, z: T.z });
    if (T.id == null) A.tw = null;
    return;
  }
  if (ai.noSpot) { A.tw = null; say(ai, 'towerNoSpot', { to }); }
  // (else every builder is busy: next try in a moment)
}

// ---- call-outs the team hears without asking (only what Aegis itself sees)
function talk(ai, c, homeFoes) {
  const g = ai.game, now = g.time, A = st(ai);
  if (now - (A.talkScan || 0) < 3) return; A.talkScan = now;
  // our own town is being hit
  if (homeFoes >= 4) call(ai, 'askHelp', 120, { n: homeFoes, x: Math.round(c.home.x), z: Math.round(c.home.z) });
  // an enemy army walks at a human ally's town
  for (const p of g.players) {
    if (!p || p.id === ai.pid || p.isAI || p.spectator || p.defeated || !g.isAlly(ai.pid, p.id)) continue;
    for (const b of g.buildingsOf(p.id)) {
      if (b.type !== 'towncenter') continue;
      const n = foesAround(ai, b.x, b.z, 34);
      if (n >= 5) { call(ai, 'warn', 90, { to: p.id, n, x: Math.round(b.x), z: Math.round(b.z) }); break; }
    }
  }
  // a big army at home with nothing to do: offer a joint attack
  if (!A.mil && !ai.groups.some(gr => gr.kind === 'push' || gr.kind === 'aegis') && c.pool.length >= Math.max(12, ai.d.firstPush || 10) && !ai._baseThreat)
    call(ai, 'armyReady', 240, { n: c.pool.length });
}
