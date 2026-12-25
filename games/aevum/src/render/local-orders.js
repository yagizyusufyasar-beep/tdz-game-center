// Local, short-lived presentation state. Never put these objects in Game, a
// packet or a save. Only the session knows when an order actually ran.
import { UNITS, TECHS, BUILDINGS, AGES } from '../data.js';
import { TRAIN_QUEUE_MAX, isOpenOrder, unitOrderKey } from '../sim/game.js';

const MOVE = new Set(['cmdMove', 'cmdAttackMove', 'cmdPatrol']);
const JOB = { cmdAttack: 'attack', cmdBuild: 'build', cmdRepair: 'repair', cmdGather: 'gather', cmdReturn: 'return', cmdBoard: 'board' };
const WORK = { tree: 'chop', stone: 'mine', gold: 'mine', farm: 'farm', pasture: 'farm', fish: 'fish' };
const MAX_LEAD = 1.25; // tiles. Bound mistakes even during a stall or repeated re-targets.
const LEAD_TIME = .8; // s. Fast units may lead a little further, so a laggy turn never holds them back.
const FULL = .75, STALL = 1.25; // s of full-speed preview, then ease to a stop if the turn is late
// After the turn ran, the drawn unit gives its lead back at this share of its speed (owner 2026-12-18 "yürürken
// yalpalıyor, birden kayıyor"): a unit drawn ahead of the sim slid sideways (up to 1.4 tiles) every time the sim
// re-planned its route in a crowd. With the lead gone it is drawn exactly like single player.
const GIVE_BACK = .2;
const ROUTE_R = 24, ROUTE_NODES = 2500; // tiles around the unit, expansions: the preview route only covers the first strides

function available(u, me) {
  return u && u.kind === 'unit' && u.owner === me && !u.dead && !u.aboard && !u.garrisoned && !u.train;
}

// Replay only outstanding queue edits on top of the current queue. A head
// entry may finish in flight. Use the same id fallback as the sim in that case.
function editQueue(queue, change) {
  const { add, action, key } = change;
  if (add) {
    if (add.kind === 'age') queue.unshift(add);
    else queue.push(add);
    return;
  }
  let i = change.index;
  const unit = change.unit;
  const first = unit || queue[0]?.kind !== 'age' ? 0 : 1;
  if (unit && key && unitOrderKey(queue[i]) !== key) {
    i = queue.findIndex((q, j) => (action !== 'front' || j > 0) && unitOrderKey(q) === key);
  } else if (!unit && key != null && queue[i]?.id !== key) {
    i = queue.length - 1;
    while (i >= 0 && queue[i].id !== key) i--;
  }
  if (!queue[i]) return;
  if (action === 'cancel') queue.splice(i, 1);
  else if (i > first && !(unit && isOpenOrder(queue[i]))) queue.splice(first, 0, queue.splice(i, 1)[0]);
}

export class LocalOrders {
  constructor(game) {
    this.game = game;
    this.poses = new Map();
    this.edits = new Map();
    this.sites = [];
    this.version = 0;
  }

  // View only. Keep real entities for picking and all commands.
  project(e, displayOnly = false) {
    const edits = e && this.edits.get(e.id);
    if (!edits || e.dead) return e;
    // A plain move for a whole army changes no HUD rows or waypoints.
    if (displayOnly && !e.queue.length && edits.every(edit => edit.silent)) return e;
    const v = { ...e, queue: e.queue.slice() };
    for (const edit of edits) {
      if (edit.form) v.form = edit.form;
      else if (edit.stance) v.stance = edit.stance;
      else if (edit.rotate) v.rot = ((v.rot | 0) + 1) & 3;
      else if (edit.move) Object.assign(v, edit.move);
      else if (edit.rally) v.rally = edit.rally;
      else if ('order' in edit) {
        if (edit.append) v.queue.push(edit.order);
        else { v.order = edit.order; v.queue.length = 0; }
      } else editQueue(v.queue, edit);
    }
    return v;
  }

  _edit(id, edit) {
    let list = this.edits.get(id);
    if (!list) this.edits.set(id, list = []);
    list.push(edit);
    if (!edit.silent) this.version++;
  }

  _building(token, method, [id, arg, key]) {
    const g = this.game, me = g.me;
    let b = this.project(g.getEntity(id));
    if (!b || b.owner !== me || b.dead || b.kind !== 'building' || !b.done) return;
    if (method === 'setRally') return this._edit(id, { token, rally: { x: arg, z: key } });
    if (method === 'cancelQueue' || method === 'cmdQueueFront') {
      return this._edit(id, { token, action: method === 'cancelQueue' ? 'cancel' : 'front', index: arg, key });
    }
    const kind = method === 'train' ? 'unit' : method === 'research' ? 'tech' : 'age';
    const d = kind === 'unit' ? UNITS[arg] : kind === 'tech' ? TECHS[arg] : AGES[g.players[me].age + 1];
    if (!d || !g.canAfford(me, d.cost)) return;
    if (kind !== 'age' && !g.isUnlocked(me, kind, arg)) return;
    if (kind === 'unit' && (b.queue.length >= TRAIN_QUEUE_MAX || !BUILDINGS[b.type].trains.includes(arg))) return;
    if (kind === 'age' && (b.type !== 'towncenter' || b.queue.some(q => q.kind === 'age'))) return;
    if (kind === 'tech') {
      if (g.players[me].pending.includes(arg) || !BUILDINGS[b.type].researches.includes(arg)) return;
      const busy = b.queue.length;
      for (const other of g.buildings) {
        if (other.owner !== me || other.type !== b.type || !other.done || other.dead) continue;
        const o = this.project(other);
        if (o.queue.some(q => q.kind === 'tech' && q.id === arg)) return;
        if (busy && (o.queue.length < b.queue.length || (o.queue.length === b.queue.length && o.id < b.id))) b = o;
      }
    }
    this._edit(b.id, { token, add: { kind, id: kind === 'age' ? d.id : arg, t: 0, total: d.time } });
  }

  _place(token, line, args) {
    const g = this.game, [owner, type] = args, def = BUILDINGS[type];
    if (owner !== g.me || !def || !g.isUnlocked(owner, 'building', type) || !g.canAfford(owner, def.cost)) return;
    const tiles = line ? args[2] : [[args[2], args[3]]];
    const builders = args[line ? 3 : 4] || [], queue = args[line ? 4 : 5];
    const rot = line ? 0 : (typeof queue === 'number' ? queue : args[6]) & 3;
    const sites = [], res = { ...g.players[owner].res };
    // Fast Shift clicks can precede the first foundation and its resource debit.
    for (const s of this.sites) {
      for (const k in BUILDINGS[s.type].cost) res[k] -= BUILDINGS[s.type].cost[k];
    }
    const size = def.size;
    for (const [tx, tz] of tiles) {
      const overlaps = s => tx < s.tx + s.size && tx + size > s.tx && tz < s.tz + s.size && tz + size > s.tz;
      if (this.sites.some(overlaps) || sites.some(overlaps)) continue;
      // The cursor already validated docks. Rechecking would warm the sim's sail mask.
      if (type !== 'dock' && !g.canPlace(type, tx, tz, owner)) continue;
      if (Object.keys(def.cost).some(k => res[k] < def.cost[k])) break;
      for (const k in def.cost) res[k] -= def.cost[k];
      sites.push({ token, kind: 'building', owner, type, tx, tz, rot, size, x: tx + size / 2, z: tz + size / 2 });
    }
    if (!sites.length) return;
    this.sites = this.sites.concat(sites);
    let us = g._live(new Set(builders)).filter(u => u.owner === owner && u.type === 'villager');
    if (!us.length && (line || !builders.length)) {
      const s = sites[0];
      let best, dist, idle;
      for (const u of g.units) {
        if (u.type !== 'villager' || !available(u, owner)) continue;
        const free = !this.project(u).order;
        const d = (u.x - s.x) ** 2 + (u.z - s.z) ** 2;
        if (!best || (free && !idle) || (free === idle && d < dist)) { best = u; dist = d; idle = free; }
      }
      if (best) us = [best];
    }
    us.forEach((u, i) => {
      const s = sites[Math.floor(i * sites.length / us.length)];
      // placeBuilding's automatic builder gets a direct command even with Shift.
      this._start(token, u, { type: 'build', x: s.x, z: s.z }, queue === true && (line || builders.length > 0), s);
    });
  }

  // A held Shift or a line tool leaves its cursor on the accepted tile.
  coversCursor({ type, tx, tz }) {
    const b = this.game.buildingAt(tx, tz);
    return (b && !b.done && b.owner === this.game.me && b.type === type && b.tx === tx && b.tz === tz)
      || this.sites.some(s => s.tx === tx && s.tz === tz);
  }

  issue({ method, args, token }) {
    const g = this.game, [ids, a, b, queue, , face] = args;
    if (method === 'placeBuilding' || method === 'placeLine') return this._place(token, method === 'placeLine', args);
    if (method === 'cmdMoveBuilding' || method === 'cmdRotateBuilding') {
      const [owner, id, tx, tz, rot] = args, building = g.getEntity(id);
      if (owner !== g.me || !building || building.owner !== g.me || building.dead) return;
      if (method === 'cmdRotateBuilding') {
        if (g.canRotate(owner, id)) this._edit(id, { token, rotate: true });
      } else if (g.canMoveBuilding(owner, id)) {
        const half = building.size / 2;
        const turn = rot != null && g.canRotate(owner, id) ? rot & 3 : this.project(building).rot;
        this._edit(id, { token, move: { tx, tz, x: tx + half, z: tz + half, rot: turn } });
      }
      return;
    }
    if (method === 'cmdUnload') {
      const ship = g.getEntity(ids);
      if (available(ship, g.me) && ship.cargo?.length) this._start(token, ship, { type: 'unload', x: a, z: b });
      return;
    }
    if (method === 'cmdUnitQueue') {
      if (available(g.getEntity(ids), g.me)) this._edit(ids, { token, unit: true, action: a, index: b, key: queue });
      return;
    }
    if (!Array.isArray(ids)) {
      if (['train', 'research', 'ageUp', 'cancelQueue', 'cmdQueueFront', 'setRally'].includes(method)) this._building(token, method, args);
      return;
    }
    const us = g._live(new Set(ids)).filter(u => u.owner === g.me);
    if (MOVE.has(method)) {
      const land = us.filter(u => !u.naval).map(u => this.project(u, true));
      // _formation is pure slot geometry. Never request a path/flow field:
      // those share budgets and caches with the lockstep simulation.
      const slots = land.length > 1 ? g._formation(land, a, b, face) : [];
      if (land.length === 1) slots.push({ u: land[0], x: a, z: b });
      let cap = Infinity;
      for (const u of land) {
        const d = UNITS[u.type];
        if (d.atk > 0 && d.cls !== 'civil') cap = Math.min(cap, g._baseSpeed(u));
      }
      const sea = us.filter(u => u.naval), cols = Math.ceil(Math.sqrt(sea.length));
      sea.forEach((u, i) => slots.push({
        u, x: a + (i % cols - (cols - 1) / 2) * 3.8,
        z: b + (Math.floor(i / cols) - (Math.ceil(sea.length / cols) - 1) / 2) * 3.8,
      }));
      for (const { u, x, z } of slots) {
        const order = { type: 'move', x, z, pat: method === 'cmdPatrol', am: method !== 'cmdMove' };
        this._start(token, u, order, queue, null, face, u.naval ? Infinity : cap);
      }
    } else if (method === 'cmdFormation' || method === 'cmdStance') {
      for (const u of us) {
        const d = UNITS[u.type];
        if (d.cls === 'civil' || !(d.atk > 0)) continue;
        if (method === 'cmdStance') this._edit(u.id, { token, stance: a });
        else if (!u.naval) this._edit(u.id, { token, form: a });
      }
    } else if (method === 'cmdStop') {
      for (const u of us) this._start(token, u, null);
    } else if (JOB[method]) {
      const t = g.getEntity(a);
      if (!t || t.dead || !g.isEntityVisible(t)) return;
      const type = JOB[method];
      if (type === 'attack' && (!g._foe(g.me, t) || (g.isPeace() && t.owner >= 0))) return;
      for (const u of us) {
        if (type === 'attack' && u.type === 'healer') {
          this._start(token, u, { type: 'escort', targetId: a }, b, t);
          continue;
        }
        if (type === 'attack' && (!(UNITS[u.type].atk > 0) || (u.type === 'ram' && t.kind !== 'building') || (t.naval && !UNITS[u.type].range))) continue;
        if ((type === 'build' || type === 'repair') && (u.type !== 'villager' || t.owner !== g.me)) continue;
        if (type === 'gather' && u.type !== (t.type === 'fish' ? 'fishboat' : 'villager')) continue;
        this._start(token, u, { type, targetId: a }, method !== 'cmdBoard' && b, t);
      }
    }
  }

  _start(token, u, order, queue, target, face, cap = Infinity) {
    const active = queue && this.project(u).order;
    const append = !!(active && !active.auto && (!isOpenOrder(active) || (active.pat && order.pat)));
    const silent = !append && !u.queue.length && !this.edits.get(u.id)?.some(edit => edit.append);
    this._edit(u.id, { token, order, append, silent });
    if (append) return;
    const g = this.game, previous = this.poses.get(u.id), start = previous || u;
    let anim = 'idle', reach = 0;
    if (target) {
      reach = 1;
      if (order.type === 'attack') { anim = 'attack'; if (UNITS[u.type].range > 0) reach = g._wRange(u); }
      if (order.type === 'gather') {
        anim = WORK[target.type] || 'forage';
        if (target.live || (target.type === 'deer' && target.alive)) { anim = 'attack'; reach = 2.6; }
      }
      if (order.type === 'build' || order.type === 'repair') anim = 'build';
      if (order.type === 'repair') reach = 1.5;
    }
    const goal = target || order || start;
    let dx = goal.x - start.x, dz = goal.z - start.z, len = Math.hypot(dx, dz);
    let travel = Math.max(0, target ? g._edge(start, target) - reach : len);
    // (owner 2026-12-18 "işçilerde yaylanma var, S çiziyor") a straight stride at a tree behind other trees left the
    // drawn worker up to 0.6 tiles off the route the sim then took, and it bent back onto it: walk the first strides
    // along a view-only grid route instead
    const route = travel > .05 && !u.naval && order ? this._localRoute(start, u.owner, target, reach, order) : null;
    if (route) {
      travel = route.len;
      dx = route.r[2] - route.r[0]; dz = route.r[3] - route.r[1];
      const l = Math.hypot(dx, dz) || 1; dx *= len / l; dz *= len / l;
    }
    const rot = len > .01 ? Math.atan2(dx, dz) : start.rot;
    const endRot = face ? Math.atan2(face[0], face[1]) : rot;
    this.poses.set(u.id, {
      token, x: start.x, z: start.z, rot, endRot, anim: travel > .05 ? 'walk' : anim, work: anim,
      dx: dx / (len || 1), dz: dz / (len || 1), left: travel, speed: Math.min(cap, g._baseSpeed(u)),
      // A replacement stride still owes the correction from earlier clicks.
      anchored: previous?.anchored || previous?.done, sx: u.x, sz: u.z,
      gx: order?.x, gz: order?.z, tid: target?.id, reach, type: order?.type,
      age: 0, carry: u.carry, attackT: u.attackT, r: route?.r, at: 0,
    });
  }

  executed(token) {
    for (const [id, edits] of this.edits) {
      if (edits[0].token !== token) continue; // own commands execute FIFO
      const edit = edits.shift();
      if (!edits.length) this.edits.delete(id);
      const p = this.poses.get(id);
      if (p?.token === token) p.done = true;
      else if (p && 'order' in edit && !edit.append) p.anchored = true;
      if (!edit.silent) this.version++;
    }
    if (this.sites.some(s => s.token === token)) this.sites = this.sites.filter(s => s.token !== token);
  }

  update(dt) {
    const g = this.game;
    dt = Math.min(dt, .05);
    for (const [id, p] of this.poses) {
      const u = g.getEntity(id);
      if (!available(u, g.me)) { this.poses.delete(id); continue; }
      p.carry = u.carry;
      p.attackT = u.attackT; // no speculative shot, damage, sound or muzzle flash
      if (p.done || p.age >= STALL) {
        // A correct prediction keeps its lead along the sim's own route, so
        // the drawn unit never slows down to let the sim catch up. It stops
        // at the end of the route and the sim arrives under it.
        if (p.lead === undefined && !p.blend) this._handoff(p, u);
        if (p.lead != null) {
          if (this._follow(p, u, dt)) continue;
          this.poses.delete(id); continue;
        }
        // Otherwise fade an offset from a MOVING reference, so the drawn unit
        // keeps walking forward. The ordinary renderer smooths turns as usual.
        if (!p.blend) {
          // Include the first simulation step on the execution frame.
          p.ox = p.x - p.sx; p.oz = p.z - p.sz;
          p.blend = Math.max(.18, Math.min(.8, 1.6 * Math.hypot(p.ox, p.oz) / p.speed));
          p.startTime = g.time;
          p.elapsed = 0;
        }
        // Consume lead on simulation ticks. Subtracting it every draw would
        // step backwards between ticks on a fast screen. Expire on stalls too.
        p.elapsed += dt;
        const elapsed = Math.max(g.time - p.startTime, p.elapsed - .1);
        if (elapsed >= p.blend) { this.poses.delete(id); continue; }
        const k = 1 - elapsed / p.blend;
        p.x = u.x + p.ox * k; p.z = u.z + p.oz * k; p.rot = u.rot; p.anim = u.anim;
        continue;
      }
      p.age += dt;
      const px = p.x, pz = p.z;
      const forward = (u.x - p.sx) * p.dx + (u.z - p.sz) * p.dz;
      p.sx = u.x; p.sz = u.z;
      if (p.left <= .05) { p.anim = p.work; p.rot = p.endRot; }
      else this._stride(p, u, dt);

      // Don't let a matching walk overtake a slowing or blocked preview.
      // On a reversal, carry at most one sim step to avoid snapping across.
      let ox = p.x - u.x, oz = p.z - u.z;
      const ahead = ox * p.dx + oz * p.dz;
      if (ahead < 0 && forward > 0) {
        const catchUp = Math.min(-ahead, forward);
        ox += catchUp * p.dx; oz += catchUp * p.dz;
      }
      // Older orders can execute throughout a stream of retargets. Ease the
      // sideways part towards the moving unit without replacing the newest
      // intent. A lead along that intent stays: easing it would visibly slow
      // the unit on every repeated click. Bound the resulting offset, never
      // reject a step that would close the gap.
      // A stop holds the drawn position while outstanding moves catch up.
      if (p.anchored && p.type) {
        const along = ox * p.dx + oz * p.dz, e = Math.exp(-5 * dt), keep = along > 0 ? along : along * e;
        ox = p.dx * keep + (ox - p.dx * along) * e;
        oz = p.dz * keep + (oz - p.dz * along) * e;
      }
      const gap = Math.hypot(ox, oz), cap = Math.max(MAX_LEAD, p.speed * LEAD_TIME);
      const k = gap > cap ? cap / gap : 1;
      p.x = u.x + ox * k; p.z = u.z + oz * k;
      // Only actual progress brings a worker into tool range.
      if (p.r) { if (p.left > .05) p.left = Math.max(0, p.rlen - p.at); }
      else if (p.left > .05) p.left -= (p.x - px) * p.dx + (p.z - pz) * p.dz;
    }
  }

  // The sim's remaining route for this order: [x0, z0, x1, z1, ...] from the
  // unit itself. Null once the order is not the one this pose predicted.
  _route(p, u) {
    const g = this.game, o = u.order;
    // A patrol turning at its waypoint is a new leg: let the old lead fade.
    if (!o || o !== p.ord || (p.gx != null && Math.hypot(o.x - p.gx, o.z - p.gz) > 2)) return null;
    const r = [u.x, u.z], path = u.path, pi = u.pi || 0, open = !path || pi >= path.length;
    if (path) for (let i = pi; i + 1 < path.length && r.length < 96; i += 2) r.push(path[i], path[i + 1]);
    if (p.gx != null) {
      // Between flow-field stretches, or before the first path, aim at the goal.
      if (open || u.fpp) {
        const lx = r[r.length - 2], lz = r[r.length - 1];
        if (Math.hypot(o.x - lx, o.z - lz) > .05) r.push(o.x, o.z);
      }
    } else if (open) {
      const t = g.getEntity(p.tid);
      if (!t || t.dead) return null;
      const d = g._edge(u, t) - p.reach, L = Math.hypot(t.x - u.x, t.z - u.z);
      if (d > .05 && L > .01) r.push(u.x + (t.x - u.x) / L * Math.min(d, L), u.z + (t.z - u.z) / L * Math.min(d, L));
    }
    // The sim stops as soon as the target is in reach, short of its path's
    // end. End the route at that same point.
    const t = p.tid != null && g.getEntity(p.tid);
    if (t && !t.dead) {
      const at = { x: 0, z: 0 }, near = (x, z) => { at.x = x; at.z = z; return g._edge(at, t) <= p.reach; };
      for (let i = 2; i + 1 < r.length; i += 2) {
        if (!near(r[i], r[i + 1])) continue;
        let lo = 0, hi = 1;
        const ax = r[i - 2], az = r[i - 1], dx = r[i] - ax, dz = r[i + 1] - az;
        for (let n = 0; n < 12; n++) { const m = (lo + hi) / 2; if (near(ax + dx * m, az + dz * m)) hi = m; else lo = m; }
        r.length = i + 2; r[i] = ax + dx * hi; r[i + 1] = az + dz * hi;
        break;
      }
    }
    return r;
  }

  _point(r, at) {
    for (let i = 0; i + 3 < r.length; i += 2) {
      const dx = r[i + 2] - r[i], dz = r[i + 3] - r[i + 1], L = Math.hypot(dx, dz);
      if (at <= L || i + 4 >= r.length) {
        const k = L > 1e-6 ? Math.min(1, at / L) : 0;
        return { x: r[i] + dx * k, z: r[i + 1] + dz * k, dx, dz, end: at >= L - 1e-6 && i + 4 >= r.length };
      }
      at -= L;
    }
    return { x: r[0], z: r[1], dx: 0, dz: 0, end: true };
  }

  // Place the drawn position (x, z) on route r: distance along it, and the
  // sideways rest, which fades out. Used at the hand-off and on every re-path,
  // so a new route bends the drawn unit over instead of teleporting it.
  _project(p, r, x, z) {
    let best = Infinity, at = 0, acc = 0;
    for (let i = 0; i + 3 < r.length && acc < p.speed * LEAD_TIME + 3; i += 2) {
      const ax = r[i], az = r[i + 1], dx = r[i + 2] - ax, dz = r[i + 3] - az, L2 = dx * dx + dz * dz;
      const k = L2 > 1e-9 ? Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / L2)) : 0;
      const d = Math.hypot(ax + dx * k - x, az + dz * k - z);
      if (d < best) { best = d; at = acc + k * Math.sqrt(L2); }
      acc += Math.sqrt(L2);
    }
    const q = this._point(r, at);
    p.lead = at; p.lx = x - q.x; p.lz = z - q.z; p.lt = 0;
    p.lblend = Math.max(.18, Math.min(.8, 1.6 * best / p.speed));
  }

  _pathKey(u) { return u.path ? (u.fpp ? 2 : 1) : 0; }

  // The turn ran: measure how far along the sim's route the drawn unit is.
  _handoff(p, u) {
    const o = u.order;
    if (!p.done || !o || p.type == null || o.type !== p.type) return;
    // A placed site became a real foundation: follow it as the target.
    if (p.tid == null && o.targetId != null) {
      const b = this.game.getEntity(o.targetId);
      if (!b || p.gx == null || Math.hypot(b.x - p.gx, b.z - p.gz) > 2) return;
      p.tid = o.targetId; p.gx = p.gz = undefined;
    }
    if (p.gx != null ? !(Math.hypot(o.x - p.gx, o.z - p.gz) <= 2) : o.targetId !== p.tid) return;
    p.ord = o;
    const r = this._route(p, u);
    if (!r) return;
    // Include the sim's first step on the execution frame, as the fade does.
    p.x += u.x - p.sx; p.z += u.z - p.sz;
    this._project(p, r, p.x, p.z);
    p.rp = u.path; p.rk = this._pathKey(u); p.rpi = u.pi || 0;
    p.ft = 0; p.still = 0; p.gt = this.game.time;
    p.sx = u.x; p.sz = u.z;
  }

  // Draw the unit p.lead tiles ahead of the sim on the sim's own route.
  // False when the pose is finished or must fall back to a plain fade.
  _follow(p, u, dt) {
    const g = this.game, r = this._route(p, u);
    if (!r) {
      // The order changed under us (a fight on the way, a new order): fade.
      p.lead = null; p.ox = p.x - u.x; p.oz = p.z - u.z;
      p.sx = u.x; p.sz = u.z;
      p.blend = Math.max(.18, Math.min(.8, 1.6 * Math.hypot(p.ox, p.oz) / p.speed));
      p.startTime = g.time; p.elapsed = 0;
      return true;
    }
    // The sim planned a new route (a repath, a moving target, the next
    // flow-field stretch): carry the drawn position over onto it.
    const key = this._pathKey(u), pi = u.pi || 0;
    if (u.path !== p.rp || key !== p.rk || pi < p.rpi) this._project(p, r, p.x, p.z);
    p.rp = u.path; p.rk = key; p.rpi = pi;
    let total = 0;
    for (let i = 0; i + 3 < r.length; i += 2) total += Math.hypot(r[i + 2] - r[i], r[i + 3] - r[i + 1]);
    let stop = total;
    const t = p.tid != null && g.getEntity(p.tid);
    // The sim stops at weapon or tool reach, short of its path's end.
    if (t && !t.dead) stop = Math.min(stop, Math.max(0, g._edge(u, t) - p.reach));
    // More orders follow (Shift waypoints, a patrol): no stop at this one.
    // Close the gap over the last stretch instead.
    const more = u.queue.length || u.order.pat || this.edits.get(u.id)?.some(e => e.append);
    p.lead = Math.min(p.lead, more ? Math.min(stop, total * .35) : stop);
    // Sim time, not frame time: a network stall or a pause freezes both.
    const sdt = Math.max(0, g.time - p.gt);
    p.gt = g.time;
    if (sdt > 0) {
      p.still = u.x === p.sx && u.z === p.sz ? p.still + sdt : 0;
      p.ft += sdt;
      // A sim unit that stays put (blocked, waiting) slowly takes its lead back.
      if (p.still > .5) p.lead = Math.max(0, p.lead - p.speed * .5 * sdt);
      else p.lead = Math.max(0, p.lead - p.speed * GIVE_BACK * sdt);
    }
    p.sx = u.x; p.sz = u.z;
    p.lt += dt;
    const k = Math.max(0, 1 - p.lt / p.lblend);
    if (p.lead < .02 && k === 0) return false;
    const q = this._point(r, p.lead);
    p.x = q.x + p.lx * k; p.z = q.z + p.lz * k;
    if (p.still > .2) { p.anim = u.anim; p.rot = u.rot; }
    else if (!more && p.lead > .02 && p.lead >= stop - 1e-6) {
      // Arrived first: wait (or start working) where the sim will stop.
      p.anim = t && !t.dead && g._edge(p, t) <= p.reach + .3 ? p.work : 'idle';
      if (p.tid == null) p.rot = p.endRot;
    } else if (p.lead > .02 && (q.dx || q.dz)) {
      p.anim = 'walk'; p.rot = Math.atan2(q.dx, q.dz);
    } else { p.anim = u.anim; p.rot = u.rot; }
    return true;
  }

  // A small A* on the walkable grid around the unit, for the drawn stride only. It reads the map through g._pass and
  // never calls the sim's pathfinder (that shares budgets and caches with the lockstep sim). Returns a pulled polyline
  // [x0, z0, x1, z1, ...] from the unit to where it will stand (in reach of the target, or the move goal), or null.
  _localRoute(s, owner, target, reach, order) {
    const g = this.game, N = g.map.size, sx = s.x | 0, sz = s.z | 0;
    if (!g._pass(sx, sz, owner)) return null;
    const W = 2 * ROUTE_R + 1, ox = sx - ROUTE_R, oz = sz - ROUTE_R;
    if (!this._rc) { this._rc = new Float64Array(W * W); this._rp = new Int32Array(W * W); this._rs = new Int32Array(W * W); this._rn = 0; }
    const cost = this._rc, par = this._rp, seen = this._rs, stamp = ++this._rn;
    const at = { x: 0, z: 0 };
    let gx, gz;
    if (target) { gx = target.x; gz = target.z; } else { gx = order.x; gz = order.z; if (gx == null) return null; }
    const goalT = !target && (gx | 0) >= ox && (gx | 0) < ox + W && (gz | 0) >= oz && (gz | 0) < oz + W ? ((gz | 0) - oz) * W + ((gx | 0) - ox) : -1;
    if (!target && (goalT < 0 || !g._pass(gx | 0, gz | 0, owner))) return null;
    const ok = (tx, tz) => tx >= ox && tz >= oz && tx < ox + W && tz < oz + W && tx > 0 && tz > 0 && tx < N - 1 && tz < N - 1 && g._pass(tx, tz, owner);
    const done = (i, tx, tz) => target ? (at.x = tx + .5, at.z = tz + .5, g._edge(at, target) <= reach + .3) : i === goalT;
    const h = (tx, tz) => { const ax = Math.abs(tx + .5 - gx), az = Math.abs(tz + .5 - gz); return Math.max(ax, az) + .414 * Math.min(ax, az); };
    const heap = [], push = (f, i) => { heap.push([f, i]); let k = heap.length - 1; while (k) { const m = (k - 1) >> 1; if (heap[m][0] <= heap[k][0]) break; [heap[m], heap[k]] = [heap[k], heap[m]]; k = m; } };
    const pop = () => { const top = heap[0], last = heap.pop(); if (heap.length) { heap[0] = last; let k = 0; for (;;) { const l = 2 * k + 1, r = l + 1; let m = k; if (l < heap.length && heap[l][0] < heap[m][0]) m = l; if (r < heap.length && heap[r][0] < heap[m][0]) m = r; if (m === k) break; [heap[m], heap[k]] = [heap[k], heap[m]]; k = m; } } return top; };
    const s0 = (sz - oz) * W + (sx - ox);
    seen[s0] = stamp; cost[s0] = 0; par[s0] = -1; push(h(sx, sz), s0);
    let end = -1, n = 0;
    while (heap.length && n++ < ROUTE_NODES) {
      const [, i] = pop(), tx = ox + i % W, tz = oz + ((i / W) | 0);
      if (done(i, tx, tz)) { end = i; break; }
      for (let dz = -1; dz <= 1; dz++) for (let dx = -1; dx <= 1; dx++) {
        if (!dx && !dz) continue;
        const nx = tx + dx, nz = tz + dz;
        if (!ok(nx, nz) || (dx && dz && (!ok(tx + dx, tz) || !ok(tx, tz + dz)))) continue;
        const j = (nz - oz) * W + (nx - ox), c = cost[i] + (dx && dz ? 1.414 : 1);
        if (seen[j] === stamp && cost[j] <= c) continue;
        seen[j] = stamp; cost[j] = c; par[j] = i; push(c + h(nx, nz), j);
      }
    }
    if (end < 0) return null;
    const pts = [];
    for (let i = end; i >= 0; i = par[i]) pts.push(ox + i % W + .5, oz + ((i / W) | 0) + .5);
    const raw = [s.x, s.z];
    for (let i = pts.length - 4; i >= 0; i -= 2) raw.push(pts[i], pts[i + 1]);   // (the start tile's centre is skipped)
    if (!target) { raw.push(gx, gz); }
    // pull the string: keep a corner only where the straight line to the next one is not clear
    const clear = (x0, z0, x1, z1) => {
      const L = Math.hypot(x1 - x0, z1 - z0), n = Math.ceil(L / .25); if (L < .01) return true;
      const sx = -(z1 - z0) / L * .3, sz = (x1 - x0) / L * .3;
      for (let k = 1; k <= n; k++) { const x = x0 + (x1 - x0) * k / n, z = z0 + (z1 - z0) * k / n; if (!g._pass(x | 0, z | 0, owner) || !g._pass((x + sx) | 0, (z + sz) | 0, owner) || !g._pass((x - sx) | 0, (z - sz) | 0, owner)) return false; }
      return true;
    };
    const r = [raw[0], raw[1]];
    for (let a = 0; a + 2 < raw.length;) {
      let b = raw.length - 2;
      while (b > a + 2 && !clear(raw[a], raw[a + 1], raw[b], raw[b + 1])) b -= 2;
      r.push(raw[b], raw[b + 1]); a = b;
    }
    // end where the target comes into reach, as the sim does
    if (target) {
      for (let i = 2; i + 1 < r.length; i += 2) {
        at.x = r[i]; at.z = r[i + 1]; if (g._edge(at, target) > reach) continue;
        const ax = r[i - 2], az = r[i - 1], dx = r[i] - ax, dz = r[i + 1] - az; let lo = 0, hi = 1;
        for (let k = 0; k < 12; k++) { const m = (lo + hi) / 2; at.x = ax + dx * m; at.z = az + dz * m; if (g._edge(at, target) <= reach) hi = m; else lo = m; }
        r.length = i + 2; r[i] = ax + dx * hi; r[i + 1] = az + dz * hi; break;
      }
    }
    if (r.length < 4) return null;
    let len = 0; for (let i = 0; i + 3 < r.length; i += 2) len += Math.hypot(r[i + 2] - r[i], r[i + 3] - r[i + 1]);
    return { r, len };
  }

  _stride(p, u, dt) {
    const g = this.game;
    // Predict the first stride, sliding along a blocked edge. Do not
    // extrapolate indefinitely into the fog if a packet is late.
    const dist = Math.min(p.left, p.speed * dt * Math.max(0, Math.min(1, (STALL - p.age) / (STALL - FULL))));
    if (p.r) {
      if (p.rlen == null) { p.rlen = 0; for (let i = 0; i + 3 < p.r.length; i += 2) p.rlen += Math.hypot(p.r[i + 2] - p.r[i], p.r[i + 3] - p.r[i + 1]); }
      p.at = Math.min(p.rlen, p.at + dist);
      const q = this._point(p.r, p.at), l = Math.hypot(q.dx, q.dz);
      p.x = q.x; p.z = q.z;
      if (l > 1e-6) { p.dx = q.dx / l; p.dz = q.dz / l; p.rot = Math.atan2(p.dx, p.dz); }
      return;
    }
    const px = p.x, pz = p.z, x = px + p.dx * dist, z = pz + p.dz * dist;
    if (u.naval) {
      if (!g._navWater(x | 0, z | 0) || g.map.blocked[(z | 0) * g.map.size + (x | 0)]) return;
      p.x = x; p.z = z;
    } else if (g._canStep(p.x, p.z, x, z, u.owner)) { p.x = x; p.z = z; }
    else if (g._canStep(p.x, p.z, x, p.z, u.owner)) p.x = x;
    else if (g._canStep(p.x, p.z, p.x, z, u.owner)) p.z = z;
  }
}
