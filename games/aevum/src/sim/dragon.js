// Aevum - the dragon of the Danger Zone (owner 2026-12-22: "random bir şekilde, çok zarar vermeden biraz yok etsin";
// that map only). Now and then it flies in from the edge of the world, breathes fire over one place in two sweeps and
// leaves. It cannot be fought: a warning comes well before the first flame, so whoever is quick loses little.
// It is a storm, not an enemy: two to four buildings fall (owner 2026-12-23: "birkaç binası yıkılsın, şehir merkezi
// hariç") and so do villagers who do not get out of the fire in time, never a town centre, and every player gets a visit before anyone gets a second one.
//
// Part of the simulation: its own seeded random (the game's own sequence is never touched), dmath only. The whole
// flight is planned when the warning is given; dragonAt() is a pure function of that plan and the time, so the
// picture (src/render/dragon.js) flies exactly where the rules burn.
import { dhypot, dsin, dcos } from './dmath.js';

export const DRAGON = {
  first: [360, 540], gap: [240, 420],      // seconds: the first warning, and from one leaving to the next warning
  warn: 12,                                // at least so long from the warning to the first flame
  speed: 12, fireSpeed: 9, high: 19, low: 8.5,
  lead: 0.5, radius: 2.5,                  // the flame lands so far ahead (s), and is so wide (tiles)
  minBuildings: 7, minUnits: 14,           // a town smaller than this is left alone
  deaths: 0.08, deathsMin: 2, deathsMax: 8,   // of a player's soldiers in the flames, per visit; villagers: see below
  // villagers drop their work and run when the flame is almost there, each a little sooner or later (some only when it burns already); the ground burns on
  // behind it, and whoever is in the fire for longer than `stay` seconds in all is dead (owner 2026-12-23: "işini gücünü
  // bırakıp kaçmaya çalışsın, çok uzun süre alevde kalırlarsa ölsünler")
  react: [-0.6, 1.1], ground: 3, groundR: 2.2, stay: 0.8, back: 4.5,   // back: seconds after the sweep until they return to work
  falls: [2, 12, 25],                      // buildings that fall: 2, from 12 buildings on 3, from 25 on 4
  burnMax: 7, hurt: 0.35,                  // buildings on fire at most in a visit; the others lose so much of their health
  burn: 6,                                 // seconds a building burns
};
const SPARED = new Set(['towncenter', 'rail']), STANDS = new Set(['wall', 'gate']);   // never touched | only damaged, every other one may burn down

// where it is at time t: { x, y, z, vx, vz, fire (0..1) }, or null outside the visit
export function dragonAt(v, t) {
  if (!v || t < v.t0 || t > v.t1) return null;
  const P = v.path, n = P.length; let i = 0; while (i < n - 2 && t >= P[i + 1][3]) i++;
  const a = P[i], b = P[i + 1], h = b[3] - a[3], s = (t - a[3]) / h, p = P[i - 1] || a, q = P[i + 2] || b;
  const o = [0, 0, 0], d = [0, 0, 0], s2 = s * s, s3 = s2 * s;
  for (let k = 0; k < 3; k++) {
    const m0 = (b[k] - p[k]) / (b[3] - p[3]) * h, m1 = (q[k] - a[k]) / (q[3] - a[3]) * h;
    o[k] = (2 * s3 - 3 * s2 + 1) * a[k] + (s3 - 2 * s2 + s) * m0 + (3 * s2 - 2 * s3) * b[k] + (s3 - s2) * m1;
    d[k] = ((6 * s2 - 6 * s) * a[k] + (3 * s2 - 4 * s + 1) * m0 + (6 * s - 6 * s2) * b[k] + (3 * s2 - 2 * s) * m1) / h;
  }
  let fire = 0; for (const [f0, f1] of v.fire) if (t >= f0 && t <= f1) fire = Math.min(1, (t - f0) * 4, (f1 - t) * 4);
  return { x: o[0], y: o[1], z: o[2], vx: d[0], vz: d[2], fire };
}

export class Dragon {
  constructor(g, saved) {
    this.g = g; this.rs = ((g.cfg.seed | 0) ^ 0xd7a90) >>> 0 || 7;
    this.n = 0; this.visit = null; this.bag = []; this.nextT = 0;
    if (saved) Object.assign(this, JSON.parse(JSON.stringify(saved))); else this.nextT = this.R(DRAGON.first);
  }
  rand() { this.rs = (Math.imul(this.rs, 1664525) + 1013904223) >>> 0; return this.rs / 4294967296; }
  R([a, b]) { return a + this.rand() * (b - a); }
  serialize() { return { rs: this.rs, n: this.n, visit: this.visit, bag: this.bag, nextT: this.nextT }; }
  mix(f) { f(this.rs); f(this.n); f(Math.round(this.nextT * 100)); if (this.visit) { f(this.visit.hit.length); f(this.visit.fled[0].length + this.visit.fled[1].length * 1000); f(this.visit.burn.length); f(Math.round(this.visit.t0 * 100)); } }

  update(dt) {
    const g = this.g, v = this.visit;
    if (!v) {
      if (g.time < this.nextT || g.over) return;
      if (g.isPeace()) this.nextT = g.time + this.R([45, 120]); else if (!this._plan()) this.nextT = g.time + 60;
      return;
    }
    for (const b of v.burn) {
      const e = g.entities.get(b.id); if (!e || e.dead) b.left = 0; if (b.left <= 0) continue;
      const d = Math.min(b.left, b.rate * dt); b.left -= d;
      if (b.falls || e.hp - d > e.maxHp * 0.4) g._applyDamage(e, d, null, null); else b.left = 0;
    }
    if (g.time >= v.next) { v.next += 0.1; const f = dragonAt(v, g.time); if (f && f.fire > 0) this._flame(v); this._workers(v); }
    if (g.time > v.t1 && !v.burn.some((b) => b.left > 0)) { this.visit = null; this.nextT = g.time + this.R(DRAGON.gap); g.events.emit('dragonGone', {}); }
  }

  // whose turn: everybody once in a random order, and now and then nobody's town but the wild middle
  _turn() {
    const g = this.g, ok = (p) => p && !p.spectator && !p.defeated && !p.left && !p.invader;
    for (let tries = 0; tries < 40; tries++) {
      if (!this.bag.length) {
        this.bag = g.players.filter(ok).map((p) => p.id); this.bag.push(-1);
        for (let i = this.bag.length - 1; i > 0; i--) { const j = (this.rand() * (i + 1)) | 0, x = this.bag[i]; this.bag[i] = this.bag[j]; this.bag[j] = x; }
      }
      const id = this.bag.pop();
      if (id < 0) return -1;
      if (ok(g.players[id]) && g.buildings.filter((b) => b.owner === id && b.done && !b.dead).length >= DRAGON.minBuildings && g.units.filter((u) => u.owner === id && !u.dead).length >= DRAGON.minUnits) return id;
    }
    return -1;
  }

  _plan() {
    const g = this.g, N = g.map.size, pid = this._turn(); let A, B, doom = 0, falls = 0;
    if (pid >= 0) {
      const all = g.buildings.filter((b) => b.owner === pid && b.done && !b.dead && !SPARED.has(b.type) && !STANDS.has(b.type));
      if (!all.length) return false;
      const a = all[(this.rand() * all.length) | 0], [n0, n3, n4] = DRAGON.falls; falls = n0 + (all.length >= n3 ? 1 : 0) + (all.length >= n4 ? 1 : 0);
      const near = all.filter((b) => { const d = dhypot(b.x - a.x, b.z - a.z); return d > 7 && d < 28; }), b = near.length ? near[(this.rand() * near.length) | 0] : null;
      A = [a.x, a.z]; B = b ? [b.x, b.z] : [a.x + 6, a.z + 6]; doom = a.id;
    } else {
      const w = () => N * (0.38 + this.rand() * 0.24); A = [w(), w()]; B = [A[0] + (this.rand() - 0.5) * 24, A[1] + (this.rand() - 0.5) * 24];
    }
    // in over A, a wide turn, back over B and away
    const an = this.rand() * 6.283, side = this.rand() < 0.5 ? -1 : 1, d1 = [dcos(an), dsin(an)], out = (p, d) => { let k = 30; while (k < 900 && p[0] + d[0] * k > -26 && p[0] + d[0] * k < N + 26 && p[1] + d[1] * k > -26 && p[1] + d[1] * k < N + 26) k += 4; return k; };
    const on = (p, d, k, y) => [p[0] + d[0] * k, y, p[1] + d[1] * k], { high, low } = DRAGON;
    const turn = [A[0] + d1[0] * 25 - d1[1] * 15 * side, high * 0.8, A[1] + d1[1] * 25 + d1[0] * 15 * side];
    let ex = B[0] - turn[0], ez = B[1] - turn[2]; const el = dhypot(ex, ez) || 1, d2 = el > 1 ? [ex / el, ez / el] : [-d1[0], -d1[1]];
    const pts = [on(A, d1, -out(A, [-d1[0], -d1[1]]), high + 8), on(A, d1, -26, high), on(A, d1, -10, low), on(A, d1, 6, low), on(A, d1, 18, low + 4), turn, on(B, d2, -10, low), on(B, d2, 6, low), on(B, d2, 22, high), on(B, d2, out(B, d2), high + 10)];
    const t = [0]; for (let i = 1; i < pts.length; i++) t.push(t[i - 1] + dhypot(dhypot(pts[i][0] - pts[i - 1][0], pts[i][2] - pts[i - 1][2]), pts[i][1] - pts[i - 1][1]) / (i === 3 || i === 7 ? DRAGON.fireSpeed : DRAGON.speed));
    const t0 = g.time + Math.max(0, DRAGON.warn - t[2]), path = pts.map((p, i) => [p[0], p[1], p[2], t0 + t[i]]);
    this.n++;
    this.visit = { n: this.n, pid, x: A[0], z: A[1], warn: g.time, t0, t1: t0 + t[t.length - 1], path, fire: [[path[2][3], path[3][3]], [path[6][3], path[7][3]]], next: t0, doom, falls, fell: 0, hit: [], fled: [[], []], burn: [], dead: {}, trees: 0 };
    g.events.emit('dragonWarn', { x: A[0], z: A[1], pid });
    return true;
  }

  _dead(v, id) { return v.dead[id] || (v.dead[id] = { n: 0, w: 0, max: Math.min(DRAGON.deathsMax, Math.max(DRAGON.deathsMin, Math.floor(this.g.units.filter((q) => q.owner === id && !q.dead).length * DRAGON.deaths))) }); }

  // the villagers, ten times a second around a sweep: those in the fire burn, those it is about to reach run
  _workers(v) {
    const g = this.g, now = g.time, R = DRAGON, [r0, r1] = R.react;
    v.fire.forEach(([a, b], w) => {
      if (now < a - r1 || now > b + R.ground) return;
      const P = []; let mx = 0, mz = 0;   // where the flame is, was or will be: [x, z, when, its direction]
      for (let s = Math.max(a, now - R.ground); s <= Math.min(b, now + r1); s += 0.15) { const p = dragonAt(v, s + R.lead); if (!p) continue; const l = dhypot(p.vx, p.vz) || 1; P.push([p.x, p.z, s, p.vx / l, p.vz / l]); mx += p.x; mz += p.z; }
      if (!P.length) return;
      mx /= P.length; mz /= P.length; const near = [], fled = v.fled[w];
      g._near(mx, mz, dhypot(P[0][0] - mx, P[0][1] - mz) + 7, (e) => { if (e.kind === 'unit' && e.type === 'villager' && !e.dead && !e.garrisoned && !e.aboard && !e.sheltered) near.push(e); });
      near.sort((p, q) => p.id - q.id);
      for (const u of near) {
        let burns = false, c = null, cd = 1e9, eta = 1e9;
        for (const p of P) {
          const d = dhypot(u.x - p[0], u.z - p[1]), dt = p[2] - now;
          if (d < cd) { cd = d; c = p; }
          if (dt <= 0 && d <= (dt > -0.2 ? R.radius + 0.3 : R.groundR)) burns = true;
          if (d <= R.radius + 1.3 && dt < eta) eta = dt;
        }
        if (burns) {
          const king = g.players[u.owner]?.kingVillager === u.id, dmg = u.maxHp * 0.1 / R.stay;
          if (u.hp - dmg > (king ? u.maxHp * 0.3 : 0.01)) g._applyDamage(u, dmg, null, null);
          else if (!king) { const k = this._dead(v, u.owner); k.n++; k.w++; g._applyDamage(u, u.hp + 1, null, null); continue; }
        }
        const h = ((Math.imul(u.id + v.n * 977, 2654435761) >>> 0) % 1000) / 1000;
        if (eta <= r0 + (r1 - r0) * h && !fled.includes(u.id)) { fled.push(u.id); this._run(u, c, b + R.back + h, h); }
      }
    });
  }
  // sideways out of the way of the flame, to the side where it is nearer to safety; its work waits in the queue
  _run(u, [px, pz, , dx, dz], until, h) {
    const g = this.g, o = u.order; if (o && ((o.type === 'move' && !o.flee) || o.type === 'garrison')) return;   // already on its way by order
    const off = (u.x - px) * -dz + (u.z - pz) * dx, side = Math.abs(off) < 0.3 ? (u.id & 1 ? 1 : -1) : off < 0 ? -1 : 1, far = DRAGON.radius + 2.2 + h * 2, N = g.map.size;
    let to = null;
    for (const [s, an] of [[side, 0], [side, 0.5], [side, -0.5], [side, 0.9], [side, -0.9], [-side, 0], [-side, 0.6], [-side, -0.6]]) {
      const c = dcos(an) * far, l = dsin(an) * far, x = px - dz * s * c + dx * l, z = pz + dx * s * c + dz * l;
      if (x > 1 && z > 1 && x < N - 1 && z < N - 1 && g._isOpen(x | 0, z | 0, u.owner) && g._los(u.x, u.z, x, z, u.owner)) { to = { x, z }; break; }
    }
    if (!to) to = g._freeNear(px - dz * side * far, pz + dx * side * far, u.owner);
    const rest = o && !o.flee ? [o, ...u.queue] : u.queue.slice();
    g._setOrder(u, { type: 'move', x: to.x, z: to.z, flee: until }, false);
    if (rest.length) { rest[0].fail = 0; u.queue.push(...rest); }
  }

  _flame(v) {
    const g = this.g, p = dragonAt(v, g.time + DRAGON.lead); if (!p) return;
    const x = p.x, z = p.z, r = DRAGON.radius, hit = new Set(v.hit), near = [];
    g._near(x, z, r + 1, (e) => { if (e.kind === 'unit' && !e.dead && !e.garrisoned && !e.aboard && !e.sheltered && !hit.has(e.id) && e.type !== 'villager' && dhypot(e.x - x, e.z - z) <= r) near.push(e); });
    near.sort((a, b) => a.id - b.id);
    for (const u of near) {
      v.hit.push(u.id); const o = g.players[u.owner]; if (!o) continue;
      const k = this._dead(v, u.owner);
      if (k.n - k.w < k.max) { k.n++; g._applyDamage(u, u.hp + 1, null, null); } else g._applyDamage(u, Math.max(0, Math.min(u.maxHp * 0.45, u.hp - u.maxHp * 0.3)), null, null);
    }
    for (const b of g.buildings) {
      if (b.dead || hit.has(b.id) || SPARED.has(b.type) || Math.abs(b.x - x) > b.size / 2 + r || Math.abs(b.z - z) > b.size / 2 + r) continue;
      if (b.id !== v.doom && v.burn.length >= DRAGON.burnMax) continue;
      // the one it came for; of the others one fewer in the first sweep, so that something is left for the second
      const more = !STANDS.has(b.type) && b.owner === v.pid && v.fell < v.falls - (g.time < v.fire[1][0] - 1 ? 2 : 1), falls = b.id === v.doom || more;
      if (falls && b.id !== v.doom) v.fell++;
      v.hit.push(b.id); const left = falls ? b.hp + 1 : b.maxHp * DRAGON.hurt;
      v.burn.push({ id: b.id, left, rate: left / DRAGON.burn, falls, x: b.x, z: b.z, size: b.size, t: g.time });
    }
    if (v.trees < 8) {
      const N = g.map.size;
      for (let tz = Math.max(0, (z - r) | 0); tz <= z + r && tz < N && v.trees < 8; tz++) for (let tx = Math.max(0, (x - r) | 0); tx <= x + r && tx < N && v.trees < 8; tx++) {
        const id = g.resAt[tz * N + tx], e = id && g.entities.get(id);
        if (e && !e.dead && e.type === 'tree' && this.rand() < 0.35) { v.trees++; g._kill(e, null); }
      }
    }
    g.events.emit('dragonFlame', { x, z });
  }
}
