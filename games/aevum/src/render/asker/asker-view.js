// The new foot soldiers inside the game, drawn like the workers (isci-view.js): one baked table and one draw call per type for the bodies,
// one for the gear (far away body and gear are one). All other units and the per-unit work stay the game's own.
import { turn, stepMix } from '../isci/donus.js';
import { halts, settle, END, HALTN, FEET } from '../isci/durus.js';
import * as THREE from 'three';
import { WorkerView, Crowd, crowdMaterials, unitSamples } from '../isci/isci-view.js';
import { UNITS } from '../../data.js';
import { loadWorker } from '../isci/isci.js';
import { slowly } from '../isci/dosya.js';
import { TYPES, RIDERS, SOLDIERS, loadSoldier, makeSoldier } from './asker.js';
import { GEAR, gearGeometry, GEARHEAD, WORNHEAD, WORN } from './donanim.js';
const FIT = .66, F = 19, IS = new Set(TYPES), rec = new Float32Array(F);

function* bake(type) {
  const w = makeSoldier(null, 1, type), C = { ...SOLDIERS[type].clips }, stop = RIDERS[type] ? null : halts(w, 'walk', 'idle', C), bones = w.mesh.skeleton.bones, slots = Object.values(w.slots), NB = bones.length + slots.length, W = NB * 2; if (stop) for (const f of FEET) C['halt' + f] = { T: END, n: HALTN, once: true, halt: f };
  const H = Object.values(C).reduce((a, c) => a + c.n, 0), D = new Float32Array(W * H * 4), q = new THREE.Quaternion(), p = new THREE.Vector3(), info = {}; let row = 0;
  for (const [name, c] of Object.entries(C)) {
    info[name] = { row, n: c.n, T: c.T, once: !!c.once, stride: c.stride || 0 }; const first = row;
    for (let i = 0; i < c.n; i++, row++) {
      if (c.halt) stop(c.halt, i / (c.n - 1) * c.T); else w.pose(name, c.once ? i / (c.n - 1) * c.T : i / c.n * c.T); w.root.updateMatrixWorld(true);
      [...bones, ...slots].forEach((b, k) => { b.getWorldQuaternion(q); b.getWorldPosition(p); const o = (row * W + k * 2) * 4, on = k < bones.length || b.visible; D.set([q.x, q.y, q.z, q.w, p.x, p.y, p.z, on ? 1 : 0], o); }); yield;
    }
    // a piece that is put away stays where it was last seen and only shrinks there: no streak across the field
    for (let k = bones.length; k < NB; k++) for (let pass = 0; pass < 2; pass++) for (let i = 0; i < c.n; i++) { const o = ((first + i) * W + k * 2) * 4, b = ((first + (i + c.n - 1) % c.n) * W + k * 2) * 4; if (!D[o + 7] && (i || !c.once)) for (let x = 0; x < 7; x++) D[o + x] = D[b + x]; }
  }
  const tex = new THREE.DataTexture(D, W, H, THREE.RGBAFormat, THREE.FloatType); tex.needsUpdate = true;
  return { tex, info, w, rest: [...w.mesh.skeleton.boneInverses.map(m => new THREE.Vector3().setFromMatrixPosition(m).negate()), ...slots.map(() => new THREE.Vector3())] };
}
function gearOf(type, far, first) {   // the slots follow the body's bones in the table
  const g = gearGeometry(type, far), n = g.attributes.position.count, b = new Uint16Array(n * 4), w = new Float32Array(n * 4); for (let i = 0; i < n; i++) { b[i * 4] = first + g.attributes.slot.array[i]; w[i * 4] = 1; }
  g.setAttribute('skinIndex', new THREE.BufferAttribute(b, 4)); g.setAttribute('skinWeight', new THREE.BufferAttribute(w, 4)); return g;
}
function join(a, b) {   // far body + far gear in one geometry
  const g = new THREE.BufferGeometry(), na = a.attributes.position.count, nb = b.attributes.position.count, ix = new Uint16Array(a.index.count + nb); ix.set(a.index.array); for (let i = 0; i < nb; i++) ix[a.index.count + i] = na + i;
  for (const [k, T] of [['position', Float32Array], ['normal', Float32Array], ['color', Float32Array], ['aTeam', Float32Array], ['skinIndex', Uint16Array], ['skinWeight', Float32Array]]) { const x = a.attributes[k], y = b.attributes[k], m = new T(x.array.length + y.array.length); m.set(x.array); m.set(y.array, x.array.length); g.setAttribute(k, new THREE.BufferAttribute(m, x.itemSize)); }
  g.setIndex(new THREE.BufferAttribute(ix, 1)); return g;
}

// everything the crowd of one type needs: the baked table, bodies and gear for the three distances
export function* crowdsOf(renderer, scene, type) {
  const B = yield* bake(type), nb = B.w.mesh.skeleton.bones.length, body = (l) => makeSoldier(null, l, type).mesh.geometry, M = crowdMaterials(renderer, B, { map: SOLDIERS[type].map, nor: SOLDIERS[type].nor }), G = crowdMaterials(renderer, B, { flat: true, worn: [GEARHEAD, WORNHEAD, WORN], side: THREE.DoubleSide }), X = crowdMaterials(renderer, B, { flat: true, snap: true });
  const near = gearOf(type, false, nb); yield; const mid = gearOf(type, true, nb), one = body(1); yield; const two = body(2); yield; const all = join(body(3), gearOf(type, true, nb)); yield;
  return { info: B.info, tex: B.tex, rof: UNITS[type].rof, M: [M, G, X], body: [new Crowd(scene, one, M), new Crowd(scene, two, M), new Crowd(scene, all, X)], gear: [new Crowd(scene, near, G), new Crowd(scene, mid, G), null] };
}
export function dropCrowds(Q) { for (const b of [...Q.body, ...(Q.gear || [])]) if (b) b.dispose(); for (const M of Q.M) { M.mat.dispose(); M.depth.dispose(); } Q.tex.dispose(); }

export const soldierSamples = (renderer) => unitSamples(renderer, [GEARHEAD, WORNHEAD, WORN]);
export class SoldierView extends WorkerView {
  constructor(...a) { super(...a); loadWorker(1).catch(() => {}); this._s = {}; this._sOff = false; this._ask = new Set(); this._line = []; this._sAt = -1; }
  // Bodies are fetched for the ages in play and the next one (all of them would fill the memory of small graphics cards), one after the other so the game never stutters. A unit seen before its turn asks for its own.
  _need(t, now) { if (this._ask.has(t)) { const i = now ? this._line.indexOf(t) : 0; if (i > 1) { this._line.splice(i, 1); this._line.splice(1, 0, t); } return; } this._ask.add(t); if (now) this._line.splice(1, 0, t); else this._line.push(t); if (this._line.length === 1) this._next(); }
  _next() { const t = this._line[0]; if (!t || this._sOff) return; this._get(t).catch(err => { console.warn('[units] body', t, err && err.message); setTimeout(() => this._ask.delete(t), 15000); }).then(() => setTimeout(() => { this._line.shift(); this._next(); }, this.frame < 90 ? 0 : 40)); }
  async _get(t) { if (t.startsWith('worker')) return this._wGet(+t[6]); await this._paint(await loadSoldier(t)); if (this._sOff) return; const Q = await slowly(this._sMake(t)); if (this._sOff) dropCrowds(Q); else this._s[t] = Q; }
  // the pictures of a body go to the graphics card one by one, each in a frame of its own, before it is first seen
  async _paint(S) { for (const t of [S.map, S.nor]) if (t && !this._sOff) { this.ctx.renderer.renderer.initTexture(t); await new Promise(r => setTimeout(r, this.frame < 90 ? 0 : 30)); } }
  // the village behind the menu opens with its new workers when their files are quick enough
  async prepareMenu(pause) {
    await super.prepareMenu(pause); const p = this.game.players.find((q) => q); if (p) this._need('worker' + Math.max(0, Math.min(4, p.age | 0)), true);
    for (const t = performance.now(); !this._wAny && performance.now() - t < 700;) await new Promise((go) => setTimeout(go, 16));
  }
  _wanted(t) { return TYPES.includes(t); }
  update(dt, ...a) {
    if (!this._line.length && --this._sAt < 0) { this._sAt = 60; const menu = this.game.cfg && this.game.cfg.demo; for (const p of this.game.players) if (p) for (const a of [p.age | 0, menu ? p.age | 0 : Math.min(4, (p.age | 0) + 1)]) this._need('worker' + a);
      if (menu) return super.update(dt, ...a);   // (the village behind the menu: only what stands in it, asked for as it is seen)
      const top = this.game.players.reduce((m, p) => p ? Math.max(m, p.age | 0) : m, 0) + 1; for (const t in UNITS) if (this._wanted(t) && (UNITS[t].age | 0) <= top) this._need(t); }
    return super.update(dt, ...a);
  }
  _sMake(type) { return crowdsOf(this.ctx.renderer, this.scene, type); }
  _isSoldier(v) { if (v.rig !== 'human' || !IS.has(v.utype)) return false; if (this._s[v.utype]) return true; this._need(v.utype, true); return false; }
  _animHuman(v, e, ...a) { if (this._isSoldier(v)) v.wPose = e; else super._animHuman(v, e, ...a); }
  _sWant(v, e, gt) {
    if (e.dead || e.anim === 'die') return 'die'; const a = (v.wPose || e).anim, k = e.attackT == null ? 99 : gt - e.attackT, rof = this._s[v.utype].rof;
    if (a === 'walk' || (v.ovr && v.ovr.walk)) return 'walk'; if (v.utype === 'healer') return k >= 0 && k < rof * .55 ? 'attack' : k < 3.5 ? 'ready' : 'idle'; if (a === 'attack') return k >= 0 && k < rof + .12 ? 'attack' : 'ready'; return k < 3.5 ? 'ready' : 'idle';
  }
  _sTime(I, v, c, t, dt, e, gt) {
    if (c === 'die') return Math.max(0, gt - (e.deathTime == null ? gt : e.deathTime)); if (I[c].T === END) return v.hT >= 0 ? v.hT : t;
    if (c === 'attack' && e.attackT != null) { const rof = this._s[v.utype].rof; return Math.max(0, Math.min(.9999, (gt - e.attackT) / rof)) * I.attack.T; }   // the hit is time 0 of the clip, the wind-up ends exactly at the next one
    return t + dt;
  }
  _sRow(I, c, t, g, out, o) { const i = I[c]; if (i.once) { const f = Math.min(i.n - 1.001, Math.max(0, t / i.T * (i.n - 1))), a = Math.floor(f); out[o] = i.row + a; out[o + 1] = i.row + a + 1; out[o + 2] = f - a; return; } const f = (((c === 'walk' ? g : t / i.T) % 1) + 1) % 1 * i.n, a = Math.min(i.n - 1, Math.floor(f)); out[o] = i.row + a; out[o + 1] = i.row + (a + 1) % i.n; out[o + 2] = f - a; }
  _emit(v) {
    if (!this._isSoldier(v)) return super._emit(v);
    const root = v.root, e = v.e, gt = this.game.time, dt = this._wDt, S = FIT * v.inner.scale.x * root.scale.x, Q = this._s[v.utype], I = Q.info;
    const fresh = v.wF !== this.frame - 1 || v.sT !== v.utype;
    let c = this._sWant(v, e, gt); const pace = settle(v, e, root.position.x, root.position.z, S, I.walk.stride, dt, c === 'walk' && (v.wc === 'walk' || v.hT >= 0), c === 'idle' || c === 'ready', !fresh && !v.ovr && this._king?.id !== e.id), x = root.position.x + v.sx, z = root.position.z + v.sz;
    if (fresh) {   // first seen, or back on the screen: straight into the pose
      v.sT = v.utype; v.wSp = 3; v.wx = x; v.wz = z; v.wy = v.rot; v.wBank = 0; v.wm = 1; v.wg = (v.phase || 0) % 1; v.wc = v.wp = c; v.wHold = 0; v.wt = (v.phase || 0) * 7 % I[c].T; v.wpt = 0; v.wD = .2;
    }
    v.wF = this.frame;
    const dist = Math.hypot(x - v.wx, z - v.wz), far = dist > 1.5; v.wx = x; v.wz = z; if (dt > 0 && !far) v.wSp += (dist / dt - v.wSp) * (1 - Math.exp(-14 * dt));
    if (v.hT >= 0) c = 'halt' + v.hF; const hit = c === 'attack' || c === 'die', stop = v.hT >= 0;
    const heavy = v.utype === 'heavyinf', kneeling = v.utype === 'sharpshooter' && c === 'ready';
    const strike = c === 'attack' && (v.wc !== c || v.wHit !== e.attackT);
    v.wHit = e.attackT;
    turn(v, dt, fresh || far, strike, heavy ? 1.08 : 1, 3.55);
    if (c !== v.wc && (hit || stop || v.wm >= 1)) {
      v.wHold += dt;
      if (hit || stop || v.wHold > .045) {
        v.wp = v.wc; v.wpt = v.wt; v.wm = 0; v.wHold = 0;
        if (c === 'walk') v.wg = v.wg % 1 < .5 ? .085 : .585;
        v.wc = c;
        v.wD = hit || stop ? .1 : I[v.wp].T === END ? .42 : c === 'walk' ? (heavy ? .19 : .155) : heavy || kneeling ? .27 : .22;
        v.wt = c === 'idle' || c === 'ready' ? (e.id * 3.7) % I[c].T : 0;
      }
    } else v.wHold = 0;
    if (v.wm < 1) v.wm = Math.min(1, v.wm + dt / v.wD);
    const standing = v.wc === 'idle' || v.wc === 'ready';
    const pivot = stepMix(v, dt, far ? 0 : dist * pace, I.walk.stride * S, v.wc === 'walk' || (stop && v.wm < 1),
      v.wp === 'walk' && standing, standing && !kneeling, heavy ? .145 : .19);
    v.wt = this._sTime(I, v, v.wc, v.wt, dt, e, gt); if (v.wm < 1 && v.wp !== 'attack') v.wpt = this._sTime(I, v, v.wp, v.wpt, dt, e, gt); else if (v.wm < 1) v.wpt = Math.min(I.attack.T * .9999, v.wpt + dt);
    const d = v.wc === 'die' && e.deathTime != null ? gt - e.deathTime : 0, m = v.wm * v.wm * (3 - 2 * v.wm), T = this._tint(e.owner), r = rec;
    r[0] = x; r[1] = root.position.y - (d > 2 ? (d - 2) * .22 : 0); r[2] = z; r[3] = v.wy; this._sRow(I, v.wc, v.wt, v.wg, r, 4); r[7] = m - pivot; this._sRow(I, pivot ? 'walk' : v.wp, v.wpt, v.wg, r, 8); r[11] = S; r[12] = T.r; r[13] = T.g; r[14] = T.b; r[15] = v.wBank; r[16] = 1;
    const L = this._lod(v, r[0], r[1], r[2]); Q.body[L].push(r); if (Q.gear[L]) Q.gear[L].push(r); this._wN++;
    const ring = v.ring; if (ring && ring.visible) { root.updateMatrix(); root.matrixWorld.copy(root.matrix); root.matrixWorld.elements[12] += v.sx; root.matrixWorld.elements[14] += v.sz; ring.updateMatrix(); ring.matrixWorld.multiplyMatrices(root.matrixWorld, ring.matrix); this._emitExtra(v); }
  }
  _flushBatches() { for (const k in this._s) { const Q = this._s[k]; for (const b of Q.body) b.flush(); for (const b of Q.gear) if (b) b.flush(); } super._flushBatches(); }
  dispose() { this._sOff = true; for (const k in this._s) dropCrowds(this._s[k]); super.dispose(); }
}
