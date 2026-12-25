// Horsemen, animals, war machines, the trade cart and the pasture sheep inside the game, drawn like the soldiers (asker-view.js):
// one baked table and one draw call per body. The game's own per-unit work (place, dust, muzzle flash, rings, picking) stays.
import * as THREE from 'three';
import { SoldierView, crowdsOf, dropCrowds, soldierSamples } from '../asker/asker-view.js';
import { RIDERS, loadSoldier } from '../asker/asker.js';
import { Crowd, crowdMaterials } from '../isci/isci-view.js';
import { glide } from './gidis.js';
import { HERD, loadBody, bodyGeometry, bakeBody, rowAt } from './suru.js';
import { slowly } from '../isci/dosya.js';
import { UNITS } from '../../data.js';
const FIT = .66 * .9, F = 19, rec = new Float32Array(F), _ps = new THREE.Sphere(), _v = new THREE.Vector3(), _q = new THREE.Quaternion(), _e = new THREE.Euler();
// how each kind travels, see gidis.js (units and seconds; rock: how much the frame gives when it speeds up or slows down)
const HORSE = { up: 5, brake: 4.2, slide: .55, turn: 4.2, swing: 15, grip: 8.5, bend: 1, rock: .001 }, ENGINE = { up: 1.5, brake: 1.3, slide: .3, turn: 2.6, swing: 7, grip: 3.4, bend: 0, rock: .012 }, CART = { up: 2.4, brake: 2, slide: .45, turn: 2.6, swing: 8, grip: 5, bend: .7, rock: .006 };
const DEER = { up: 4, brake: 3, slide: .3, turn: 4.6, swing: 20, grip: 7, bend: .8, rock: .001 }, WOLF = { ...DEER, up: 6, brake: 5, bend: 1.1 }, BEAR = { ...DEER, turn: 3.3, swing: 11, bend: .8 };
// what a game type is made of. parts: [body, metres ahead of the unit's middle, size]; graze: share of its rest spent at the grass
const horse = (r) => ({ parts: [[RIDERS[r], 0, 1]], rider: r, go: HORSE }), engine = (b, muzzle) => ({ parts: [[b, 0, 1.12]], go: ENGINE, roll: 1, muzzle });
const MADE = { lightcav: horse('lightcav'), cuirassier: horse('cuirassier'), knight: horse('knight'), ram: { ...engine('kocbasi'), top: 1.7 }, catapult: engine('mancinik'), cannon: engine('top', [.92, .63]), artillery: engine('obus', [1.32, .76]),
  tradecart: { parts: [['araba', -1.5, .88], ['at', .9, .88]], go: CART }, deer: { parts: [['geyik', 0, 1]], go: DEER, graze: .62 }, wolf: { parts: [['kurt', 0, 1.05]], go: WOLF, rof: 1.5 }, bear: { parts: [['ayi', 0, 1.15]], go: BEAR, rof: 2, graze: .3 } };
const TOP = { walk: 1.5, trot: 2 }, GAITS = { walk: 1, trot: 1, run: 1 }, LEGS = { ...GAITS, step: 1 }, DUTY = .62;   // steps a second at which the next gait takes over
// which gait fits this speed (units a second); the one it is in keeps a little longer
function gaitOf(I, speed, S, now) { for (const g of ['walk', 'trot']) if (I[g] && speed / (I[g].stride * S) < TOP[g] * (now === g ? 1.1 : now && GAITS[now] ? .92 : 1)) return g; return I.run ? 'run' : 'walk'; }
const noise = (a, b) => { const x = Math.sin(a * 12.9898 + b * 78.233) * 43758.5453; return x - Math.floor(x); };

export { soldierSamples };
export class HerdView extends SoldierView {
  constructor(...a) {
    super(...a); this._h = {}; this._hr = {}; if (!(this.game.cfg && this.game.cfg.demo)) for (const t of ['deer', 'wolf', 'bear']) this._need(t); }
  _wanted(t) { return !!MADE[t] || super._wanted(t); }
  async _get(t) {
    const m = MADE[t]; if (!m && t !== 'koyun') return super._get(t);
    for (const b of m ? m.parts.map(p => p[0]) : [t]) if (!this._h[b]) { await this._paint(await loadBody(b)); if (this._sOff) return; const Q = await slowly(this._hMake(b)); if (this._sOff) return dropCrowds(Q); this._h[b] = Q; await new Promise(r => setTimeout(r, this.frame < 90 ? 0 : 40)); }
    if (m && m.rider && !this._hr[m.rider]) { await this._paint(await loadSoldier(m.rider)); if (this._sOff) return; const Q = await slowly(crowdsOf(this.ctx.renderer, this.scene, m.rider)); if (this._sOff) dropCrowds(Q); else this._hr[m.rider] = Q; }
  }
  *_hMake(name) {
    const B = yield* bakeBody(name), R = this.ctx.renderer, M = crowdMaterials(R, B, { map: HERD[name].map, nor: HERD[name].nor }), X = crowdMaterials(R, B, { flat: true, snap: true });
    const G = []; for (const l of [0, 1, 2]) { G.push(bodyGeometry(name, l)); yield; }
    return { info: B.info, tex: B.tex, M: [M, X], body: G.map((g, l) => new Crowd(this.scene, g, l > 1 ? X : M)) };
  }
  _herd(v) { const m = MADE[v.utype]; if (m && v.rig !== 'human' && !this._h[m.parts[0][0]]) this._need(v.utype, true); return m && v.rig !== 'human' && m.parts.every(p => this._h[p[0]]) && (!m.rider || this._hr[m.rider]) ? m : null; }
  // the numbers of one kind at one size: way and speed of the last steps, and how much of the step cycle is left until they begin
  _go(v, m, lead, S) {
    if (v.hGo && v.hGo.S === S && v.hGo.m === m) return v.hGo; const w = lead.halt0 ? lead.walk.stride * S : 0, last = w * DUTY / 2, slow = w * .95, B = m.go.brake, trot = lead.trot ? lead.trot.stride * S : lead.run ? lead.run.stride * S : w, sw = TOP.walk * w, at = last + Math.max(0, sw * sw - slow * slow) / (2 * B);   // at: way left when the walk takes over
    return (v.hGo = { ...m.go, S, m, last, slow, pace: UNITS[v.utype] ? UNITS[v.utype].speed || 0 : .6, steps: (rest) => Math.max(0, Math.min(rest, at) - last) / w + Math.max(0, rest - at) / trot });
  }
  _emit(v) {
    const m = this._herd(v); if (!m) return super._emit(v);
    const root = v.root, e = v.e, gt = this.game.time, dt = this._wDt, S = FIT * root.scale.x, main = m.parts.at(-1), lead = this._h[main[0]].info, px = root.position.x, pz = root.position.z, fresh = v.wF !== this.frame - 1 || v.hK !== v.utype; v.mz = m.muzzle; if (m.top) v.h = m.top;
    if (fresh) { v.hK = v.utype; v.wm = 1; v.wg = (v.phase || 0) % 1; v.wr = v.wg * 9; v.wc = v.wp = ''; v.wt = v.wpt = 0; v.wD = .25; v.hDead = null; v.wHit = e.attackT; v.cy = null; }
    v.wF = this.frame; const pose = v.wPose || e, walking = e.anim === 'walk' || pose.anim === 'walk' || e.kind === 'resource' || !!(v.ovr && v.ovr.walk), held = !!v.ovr || this._king?.id === e.id;
    const rof = m.rof || (UNITS[v.utype] && UNITS[v.utype].rof) || 1.5, k = e.attackT == null ? 99 : gt - e.attackT, carcass = e.kind === 'resource' && e.alive === false, dead = e.dead || e.anim === 'die' || carcass, blow = !!lead.attack && !dead && k >= 0 && k < rof + .1 && !(e.anim === 'walk' && k > .35);
    glide(v, e, px, pz, dt, this._go(v, m, lead, S * main[2]), v.ovr ? v.rot : pose.rot ?? v.rot, { fresh, walking, strike: blow && !m.roll && k < .5, dead }); if (held) { v.gx = px; v.gz = pz; v.gs = v.gv; v.hT = -1; }
    const x = v.gx, z = v.gz, dist = v.gs * dt, stop = v.hT >= 0; v.sx = x - px; v.sz = z - pz; let c;
    // what it does now
    if (dead) { c = 'die'; if (v.hDead == null) v.hDead = e.deathTime != null ? e.deathTime : fresh ? gt - 9 : gt; } else { v.hDead = null;
      if (blow) c = 'attack'; else if (m.roll) c = LEGS[v.wc] || v.wc === '' ? 'walk' : v.gs > .05 ? 'walk' : 'idle';   // wheels stay as they stopped
      else if (stop) c = 'halt' + v.hS; else if (v.gs > (GAITS[v.wc] ? .12 : .2)) c = gaitOf(lead, v.gs, S * main[2], v.wc);
      else if (lead.step && Math.abs(v.wTurn) > (v.wc === 'step' ? .25 : .6)) c = 'step';   // it treads round on the spot
      else c = m.graze && noise(e.id, Math.floor(gt / 9 + e.id * .37)) < m.graze ? 'graze' : 'idle'; }
    v.wHit = e.attackT; if (dead) { v.wBank *= .9; v.hb *= .9; v.rk *= .9; }
    if (v.wc === '') { v.wc = v.wp = c; v.wt = (v.phase || 0) * 7 % 5; }
    if (c !== v.wc && (v.wm >= 1 || c === 'attack' || c === 'die' || stop)) { v.wp = v.wc; v.wpt = v.wt; v.wm = 0; v.wc = c; v.wt = LEGS[c] ? 0 : (e.id * 3.7) % 9; v.wD = c === 'die' ? .12 : c === 'attack' ? .14 : stop ? (v.wp === 'walk' ? .1 : .2) : LEGS[c] && LEGS[v.wp] ? .24 : c === 'graze' || v.wp === 'graze' ? .7 : v.wp[0] === 'h' ? .5 : .28; }
    if (v.wm < 1) v.wm = Math.min(1, v.wm + dt / v.wD); v.wt += dt; v.wpt += dt; if (stop) v.wt = v.hT;
    const going = GAITS[v.wc] ? v.wc : GAITS[v.wp] && v.wm < 1 && !stop ? v.wp : ''; v.wr += dist / S; if (going) v.wg += dist * v.hP / (lead[going].stride * S * main[2]); else if (v.wc === 'step') v.wg += Math.max(.35, Math.abs(v.wTurn)) * dt * .75;
    const mix = v.wm * v.wm * (3 - 2 * v.wm), d = dead && !carcass ? gt - v.hDead : 0, sink = d > 2 && e.kind !== 'resource' ? (d - 2) * .22 : 0, T = this._tint(e.owner), r = rec, map = this.game.map, up = root.position.y - (v.ovr ? root.position.y : map.heightAt(px, pz)), ground = (a, b) => v.ovr ? root.position.y : map.heightAt(a, b) + up, L = this._lod(v, x, root.position.y, z);
    r[7] = mix; r[12] = T.r; r[13] = T.g; r[14] = T.b; r[16] = 1;
    const time = (I, c, t) => c === 'die' ? Math.max(0, gt - (v.hDead == null ? gt : v.hDead)) : c === 'attack' ? Math.max(0, Math.min(.9999, k / rof)) * I.attack.T : t;
    const put = (I, crowds, g) => { const now = I[v.wc] || I.idle, was = I[v.wp] || I.idle; rowAt(now, time(I, v.wc, v.wt), g, r, 4); rowAt(was, time(I, v.wp, v.wpt), g, r, 8); for (const c of crowds) if (c) c.push(r); };
    for (const part of m.parts) {
      const [b, ahead, size] = part, H = this._h[b], o = ahead * size * S, wheels = !H.info.halt0; let yaw = v.wy;
      if (part === main) { r[0] = x + Math.sin(yaw) * o; r[2] = z + Math.cos(yaw) * o; r[15] = v.wBank; r[17] = v.hb * .3; }
      else {   // the cart follows the horse on its shafts: the axle runs after the point where they are tied
        const l = -o; if (v.cy == null) v.cy = yaw; else { const ax = v.cx - x, az = v.cz - z; let t = Math.atan2(-ax, -az) - yaw; t = Math.atan2(Math.sin(t), Math.cos(t)); v.cy = yaw + Math.max(-.6, Math.min(.6, t)); } yaw = v.cy; r[0] = v.cx = x - Math.sin(yaw) * l; r[2] = v.cz = z - Math.cos(yaw) * l; r[15] = r[17] = 0; }
      r[1] = ground(r[0], r[2]) - sink; r[3] = yaw; r[11] = S * size; r[18] = wheels ? v.rk : v.rk * .3;
      if (wheels && !m.roll) { const c = v.wc, p = v.wp; if (c !== 'die') v.wc = 'walk'; if (p !== 'die') v.wp = 'walk'; put(H.info, [H.body[L]], v.wr / (H.info.walk.stride * size)); v.wc = c; v.wp = p; }
      else put(H.info, [H.body[L]], wheels ? v.wr / (H.info.walk.stride * size) : v.wg); }
    if (m.rider) { const Q = this._hr[m.rider]; put(Q.info, [Q.body[L], Q.gear[L]], v.wg); }
    this._wN += m.parts.length + (m.rider ? 1 : 0);
    const ring = v.ring; if (ring && ring.visible) { root.updateMatrix(); root.matrixWorld.copy(root.matrix); root.matrixWorld.elements[12] += v.sx; root.matrixWorld.elements[14] += v.sz; ring.updateMatrix(); ring.matrixWorld.multiplyMatrices(root.matrixWorld, ring.matrix); this._emitExtra(v); }
  }
  _sheep(v, vis, y, camFr, shFr) {
    const H = this._h.koyun; if (!H) this._need('koyun', true); if (!H || !this.batching) return super._sheep(v, vis, y, camFr, shFr);
    const U = v.root.userData, live = U.live; if (!U.sheepNew) { U.sheepNew = U.sheepInst = true; for (const s of U.sheepSlots) s.o.visible = false; }
    if (!vis || !live.visible) return; if (camFr) { _ps.center.set(v.x, (y || 0) + .5, v.z); _ps.radius = ((v.e && v.e.size) || 6) * .75 + 2; if (!camFr.intersectsSphere(_ps) && (!shFr || !shFr.intersectsSphere(_ps))) return; }
    live.updateWorldMatrix(true, true); const dt = this._wDt, I = H.info, r = rec, now = this.game.time;
    for (const [i, s] of live.userData.sheep.entries()) { if (!s.visible) { s.userData.hx = null; continue; }
      const u = s.userData, K = s.matrixWorld.getMaxScaleOnAxis(), S = .31 * K; _v.setFromMatrixPosition(s.matrixWorld); if (u.hx == null) { u.hx = _v.x; u.hz = _v.z; u.hg = i * .37; u.hw = 0; u.hy = Math.atan2(s.matrixWorld.elements[8], s.matrixWorld.elements[10]); }
      const ease = 1 - Math.exp(-4.5 * dt), d = Math.hypot(_v.x - u.hx, _v.z - u.hz) * ease; u.hx = _v.x = u.hx + (_v.x - u.hx) * ease; u.hz = _v.z = u.hz + (_v.z - u.hz) * ease; if (dt > 0) { const go = Math.min(1, d / dt / (.14 * K)); u.hw += (go - u.hw) * (1 - Math.exp(-6 * dt)); } u.hg += d / (I.walk.stride * S);
      const rest = noise(i + (v.e.id || 0), Math.floor(now / 9 + i * .31)) < .7 ? 'graze' : 'idle'; if (rest !== u.hr) { u.hp = u.hr || rest; u.hr = rest; u.hm = 0; } u.hm = Math.min(1, (u.hm || 0) + dt / .8);
      const face = Math.atan2(s.matrixWorld.elements[8], s.matrixWorld.elements[10]) - u.hy, yaw = u.hy += Math.atan2(Math.sin(face), Math.cos(face)) * (1 - Math.exp(-3.5 * dt)); r[0] = _v.x; r[1] = _v.y; r[2] = _v.z; r[3] = yaw; r[11] = S; r[12] = r[13] = r[14] = 1; r[15] = 0; r[16] = 1; r[17] = r[18] = 0;
      const t = now + i * 2.3, a = u.hw, b = u.hm * u.hm * (3 - 2 * u.hm); if (a > .02) { rowAt(I.walk, 0, u.hg, r, 4); rowAt(I[u.hr], t, 0, r, 8); r[7] = a; } else { rowAt(I[u.hr], t, 0, r, 4); rowAt(I[u.hp], t, 0, r, 8); r[7] = b; }
      H.body[this._lod(u, _v.x, _v.y, _v.z)].push(r); this._wN++; }
  }
  _flushBatches() { for (const k in this._h) for (const b of this._h[k].body) b.flush(); for (const k in this._hr) { const Q = this._hr[k]; for (const b of [...Q.body, ...Q.gear]) if (b) b.flush(); } super._flushBatches(); }
  dispose() { const drop = (Q, L) => { for (const b of L) if (b) b.dispose(); for (const M of Q.M) { M.mat.dispose(); M.depth.dispose(); } Q.tex.dispose(); }; super.dispose(); for (const k in this._h) drop(this._h[k], this._h[k].body); for (const k in this._hr) drop(this._hr[k], [...this._hr[k].body, ...this._hr[k].gear]); }
}
