// The sculpted villager inside the game: every clip of isci.js is baked once (a turn and a joint position per bone and frame)
// and the vertex shader poses each villager from it, mixing the old and the new clip while he changes what he does.
// One draw call for all bodies and one per tool or load. All other units and the per-unit work stay the game's own.
import { turn, stepMix } from './donus.js';
import { halts, settle, END, HALTN, FEET } from './durus.js';
import * as THREE from 'three';
import { slowly } from './dosya.js';
import { EntityView } from '../entities.js';
import { makeWorker, basketGeometry, CLIPS, loadWorker, TEXTURES, SURFACES, DYE, PUREDYE, RIM, SKIN, softLight } from './isci.js';
const NB = 17, FIT = .66, W = NB * 2, F = 19, TOOLS = ['axe', 'pick', 'hoe', 'hammer', 'logs', 'food', 'gold', 'stone'];
const GAITS = { walk: 1, stroll: 1, carry: 1, haul: 1 }, TICKED = { chop: 1, mine: 1, build: 1 }, HALTS = { walk: 'idle', haul: 'hold', carry: 'holdlogs' }, STAND = { chop: .95, mine: 1.2, forage: 1.05 }, WORKTOOL = { chop: 'axe', mine: 'pick', farm: 'hoe', build: 'hammer', forage: 'food', attack: 'axe' };

let baked = null;
function* bake() {
  if (baked) return baked;
  const w = makeWorker(null, 1), sk = w.root.children.find(o => o.isSkinnedMesh).skeleton, C = { ...CLIPS }; for (const g in HALTS) { const pose = halts(w, g, HALTS[g], CLIPS); for (const f of FEET) C[g + f] = { T: END, n: HALTN, once: true, halt: (u) => pose(f, u) }; }
  const H = Object.values(C).reduce((a, c) => a + c.n, 0), D = new Float32Array(W * H * 4), q = new THREE.Quaternion(), p = new THREE.Vector3(), info = {}; let row = 0;
  const put = (b) => { const o = (row * W + b * 2) * 4; D[o] = q.x; D[o + 1] = q.y; D[o + 2] = q.z; D[o + 3] = q.w; D[o + 4] = p.x; D[o + 5] = p.y; D[o + 6] = p.z; D[o + 7] = 1; };
  for (const [name, c] of Object.entries(C)) {
    info[name] = { row, n: c.n, T: c.T, once: !!c.once, stride: c.stride || 0 };
    for (let i = 0; i < c.n; i++, row++) {
      if (c.halt) c.halt(i / (c.n - 1) * c.T); else w.pose(name, c.once ? i / (c.n - 1) * c.T : i / c.n * c.T); w.root.updateMatrixWorld(true);
      sk.bones.forEach((b, k) => { b.getWorldQuaternion(q); b.getWorldPosition(p); put(k); });
      const t = Object.values(w.tools).find(o => o.visible); if (t) { q.copy(t.quaternion); p.copy(t.position); put(16); } else { q.identity(); p.set(0, -9, 0); put(16); }
      yield;
    }
  }
  const tex = new THREE.DataTexture(D, W, H, THREE.RGBAFormat, THREE.FloatType); tex.needsUpdate = true;
  const rest = [...sk.boneInverses.map(m => new THREE.Vector3().setFromMatrixPosition(m).negate()), new THREE.Vector3()];
  return (baked = { tex, info, rest });
}

const HEAD = `
attribute vec4 iAt; attribute vec4 iA; attribute vec4 iB; attribute vec4 iC; attribute vec3 iD; attribute vec4 aBone; attribute vec4 aWeight; attribute float aTeam;
uniform highp sampler2D uBake; uniform vec3 uRest[NBONES];
vec4 wNear(vec4 a, vec4 b, float k) { return normalize(mix(a, dot(a, b) < 0. ? -b : b, k)); }
vec3 wTurn(vec4 q, vec3 v) { return v + 2. * cross(q.xyz, cross(q.xyz, v) + q.w * v); }
void wBone(int b, float w, vec3 p, vec3 n, inout vec3 P, inout vec3 N) {
  int x = b * 2; ivec2 a = ivec2(iA.xy + .5);
#ifdef FAR_CROWD
  // a crowd far away: the nearest baked frame is enough
  vec4 q = texelFetch(uBake, ivec2(x, a.x), 0); vec4 j = texelFetch(uBake, ivec2(x + 1, a.x), 0);   // j.w: size (a thing put away shrinks to nothing)
  if (iA.w < 1.) { ivec2 c = ivec2(iB.xy + .5); q = wNear(texelFetch(uBake, ivec2(x, c.x), 0), q, iA.w); j = mix(texelFetch(uBake, ivec2(x + 1, c.x), 0), j, iA.w); }
#else
  vec4 q = wNear(texelFetch(uBake, ivec2(x, a.x), 0), texelFetch(uBake, ivec2(x, a.y), 0), iA.z); vec4 j = mix(texelFetch(uBake, ivec2(x + 1, a.x), 0), texelFetch(uBake, ivec2(x + 1, a.y), 0), iA.z);
  if (iA.w < 1.) { ivec2 c = ivec2(iB.xy + .5);
    q = wNear(wNear(texelFetch(uBake, ivec2(x, c.x), 0), texelFetch(uBake, ivec2(x, c.y), 0), iB.z), q, iA.w); j = mix(mix(texelFetch(uBake, ivec2(x + 1, c.x), 0), texelFetch(uBake, ivec2(x + 1, c.y), 0), iB.z), j, iA.w); }
#endif
  P += w * (j.xyz + wTurn(q, (p * iD.x - uRest[b]) * j.w)); N += w * wTurn(q, n);
}
void wPose(inout vec3 p, inout vec3 n) {
  vec3 P = vec3(0.), N = vec3(0.);
  wBone(int(aBone.x), aWeight.x, p, n, P, N); if (aWeight.y > 0.) wBone(int(aBone.y), aWeight.y, p, n, P, N); if (aWeight.z > 0.) wBone(int(aBone.z), aWeight.z, p, n, P, N); if (aWeight.w > 0.) wBone(int(aBone.w), aWeight.w, p, n, P, N);
  if (iD.y != 0.) {   // the whole body curved to one side, neck and head most (a horse in a turn)
    float z = clamp(P.z, -1.3, 1.7), f = max(0., z - .55), t = iD.y * (z + f), k = sin(t), l = cos(t), o = P.z - z;
    P.xz = vec2(l * P.x + iD.y * .5 * (z * z + f * f) + k * o, z - k * P.x + l * o); N.xz = vec2(l * N.x + k * N.z, l * N.z - k * N.x);
  }
  if (iD.z != 0.) { float k = sin(iD.z), l = cos(iD.z); P.yz = vec2(l * P.y - k * P.z, k * P.y + l * P.z); N.yz = vec2(l * N.y - k * N.z, k * N.y + l * N.z); }   // rocked forward
  float a = sin(iC.w), b = cos(iC.w), s = sin(iAt.w), c = cos(iAt.w);
  P.xy = vec2(b * P.x - a * P.y, a * P.x + b * P.y); N.xy = vec2(b * N.x - a * N.y, a * N.x + b * N.y);
  p = vec3(c * P.x + s * P.z, P.y, c * P.z - s * P.x) * iB.w + iAt.xyz; n = normalize(vec3(c * N.x + s * N.z, N.y, c * N.z - s * N.x));
}
`;
// flat: painted corners instead of a texture; snap: a far crowd (nearest baked frame); B: the baked table { tex, info, rest }
// Every body has room for the same number of bones: all of them share a handful of shader programs, made once at the start
// (one program per number of bones stopped the picture for up to 2 s whenever a new kind of unit came into view)
const ROOM = 32, flat3 = (rest) => { if (rest.length > ROOM) console.warn('[units] too many bones', rest.length); const a = new Float32Array(ROOM * 3); rest.forEach((v, i) => a.set([v.x, v.y, v.z], i * 3)); return a; };
export function crowdMaterials(renderer, B, { flat = false, snap = false, map = null, nor = null, worn = null, side = THREE.FrontSide } = {}) {
  const rest = B.flat ||= flat3(B.rest), bind = (sh) => { sh.uniforms.uBake = { value: B.tex }; sh.uniforms.uRest = { value: rest }; sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\n#define NBONES ' + ROOM + (snap ? '\n#define FAR_CROWD' : '') + HEAD); };
  const mat = new THREE.MeshStandardMaterial({ map, vertexColors: true, roughness: .92, metalness: 0, side, ...(nor ? { normalMap: nor, normalScale: new THREE.Vector2(.5, -.5) } : {}) });
  mat.onBeforeCompile = (sh) => { bind(sh); sh.vertexShader = PUREDYE + sh.vertexShader.replace('#include <color_vertex>', '#include <color_vertex>\n' + (flat ? 'vColor.rgb *= mix(vec3(1.), dyePure(iC.rgb), aTeam);' : 'vColor.rgb *= mix(vec3(1.), iC.rgb, step(.001, aTeam));')).replace('#include <beginnormal_vertex>', '#include <beginnormal_vertex>\nvec3 wP = position; wPose(wP, objectNormal);').replace('#include <begin_vertex>', '#include <begin_vertex>\ntransformed = wP;'); sh.fragmentShader = softLight(sh.fragmentShader); sh.fragmentShader = (flat ? sh.fragmentShader : PUREDYE + sh.fragmentShader.replace('#include <color_fragment>', DYE)).replace('#include <opaque_fragment>', RIM); if (nor) sh.fragmentShader = sh.fragmentShader.replace('#include <normal_fragment_maps>', SKIN);
    if (worn) { sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\n' + worn[0]).replace('#include <begin_vertex>', '#include <begin_vertex>\nvKind = aKind; vLoc = position;'); sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\n' + worn[1]).replace('#include <color_fragment>', '#include <color_fragment>\n' + worn[2]).replace('#include <metalnessmap_fragment>', 'roughnessFactor = mix(.9, .6, gShine); float metalnessFactor = gShine * .2;'); } };
  const key = [+flat, +snap, +!!nor, +!!worn].join('.'); mat.customProgramCacheKey = () => 'crowd' + key; renderer.patchMaterial(mat);   // the fog-of-war shade, like every unit
  const depth = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking });
  depth.onBeforeCompile = (sh) => { bind(sh); sh.vertexShader = sh.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\nvec3 wN = vec3(0., 1., 0.); wPose(transformed, wN);'); };
  depth.customProgramCacheKey = () => 'crowdDepth' + key;
  return { mat, depth };
}
const materials = (renderer, far, map = null, nor = null) => crowdMaterials(renderer, baked, { flat: far, snap: far, map, nor });

export class Crowd {
  constructor(scene, geo, M, tool) {
    const n = geo.attributes.position.count, g = this.geo = new THREE.InstancedBufferGeometry(), B = (a, s) => new THREE.BufferAttribute(a, s);
    for (const k of ['position', 'normal', 'uv', 'color', 'aKind']) if (geo.attributes[k]) g.setAttribute(k, geo.attributes[k]); g.setIndex(geo.index); g.setAttribute('aTeam', geo.attributes.aTeam || B(new Float32Array(n), 1));
    if (tool) { const b = new Uint8Array(n * 4), w = new Float32Array(n * 4); for (let i = 0; i < n; i++) { b[i * 4] = 16; w[i * 4] = 1; } g.setAttribute('aBone', B(b, 4)); g.setAttribute('aWeight', B(w, 4)); }
    else { g.setAttribute('aBone', B(new Uint8Array(geo.attributes.skinIndex.array), 4)); g.setAttribute('aWeight', geo.attributes.skinWeight); }
    this.n = 0; this.grow(32); const m = this.mesh = new THREE.Mesh(g, M.mat); m.customDepthMaterial = M.depth; m.castShadow = m.receiveShadow = true; m.frustumCulled = false; m.matrixAutoUpdate = m.matrixWorldAutoUpdate = false; m.visible = false; this.scene = scene; scene.add(m);
  }
  grow(cap) {
    const old = this.arr, g = this.geo; this.cap = cap; this.arr = new Float32Array(cap * F); if (old) { this.arr.set(old); g.dispose(); }
    const b = this.buf = new THREE.InstancedInterleavedBuffer(this.arr, F, 1); b.setUsage(THREE.DynamicDrawUsage); ['iAt', 'iA', 'iB', 'iC', 'iD'].forEach((k, i) => g.setAttribute(k, new THREE.InterleavedBufferAttribute(b, i < 4 ? 4 : 3, i * 4)));
  }
  push(rec) { if (this.n >= this.cap) this.grow(this.cap * 2); this.arr.set(rec, this.n++ * F); }
  flush() { this.geo.instanceCount = this.n; this.mesh.visible = this.n > 0; if (this.n) { this.buf.clearUpdateRanges(); this.buf.addUpdateRange(0, this.n * F); this.buf.needsUpdate = true; } this.n = 0; }
  dispose() { this.scene.remove(this.mesh); this.geo.dispose(); }
}

// (warm.js) one tiny body per program of the units, so the first soldier on the screen finds them ready. gear: its three shader parts (donanim.js)
export function unitSamples(renderer, gear) {
  const n = 3, A = (k, s, v = 0) => [k, new THREE.BufferAttribute(new Float32Array(n * s).fill(v), s)], g = new THREE.BufferGeometry(); for (const [k, a] of [A('position', 3), A('normal', 3, 1), A('uv', 2), A('color', 3, 1), A('aTeam', 1), A('aKind', 1), A('skinIndex', 4), A('skinWeight', 4)]) g.setAttribute(k, a); g.setIndex([0, 1, 2]);
  const dot = (T, d, srgb) => { const t = new THREE.DataTexture(d, 1, 1, THREE.RGBAFormat, T); if (srgb) t.colorSpace = THREE.SRGBColorSpace; t.needsUpdate = true; return t; }, B = { tex: dot(THREE.FloatType, new Float32Array(4)), rest: [new THREE.Vector3()] }, w = () => new Uint8Array(4).fill(255), nowhere = { add() {}, remove() {} };
  return [{ map: dot(THREE.UnsignedByteType, w(), true), nor: dot(THREE.UnsignedByteType, w()) }, { flat: true, worn: gear, side: THREE.DoubleSide }, { flat: true, snap: true }].map((o) => { const c = new Crowd(nowhere, g, crowdMaterials(renderer, B, o)); c.push(new Float32Array(F)); c.flush(); return c.mesh; });
}

const reach = (r, n, most, far) => n > most ? r * Math.max(.85, Math.sqrt(most * .85 / n)) : n < most * .7 ? Math.min(far, r * 1.04) : r;
const _c = new THREE.Color(), rec = new Float32Array(F);
export class WorkerView extends EntityView {
  constructor(scene, game, ctx) {
    super(scene, game, ctx); this._wM = []; this._wBody = []; this._wTool = {}; this._wToolF = {}; this._wAny = null;
    this._wTint = new Map(); this._wDt = 0; this._wN = 0; this._wR = [32, 48]; this._wC = [0, 0];
  }
  // the worker of one age, once its files are here (asker-view.js keeps the queue); the tools come with the first of them
  async _wGet(age) {
    await this._paint(await loadWorker(age)); if (this._sOff || this._wBody[age]) return; await slowly(bake()); if (!this._sOff) await slowly(this._wMake(age));
  }
  *_wMake(age) {
    const { scene } = this, R = this.ctx.renderer, tools = !this._wAny, MF = this._wMF ||= materials(R, true), M = (a) => this._wM[a] ||= materials(R, false, TEXTURES[a], SURFACES[a]), body = (w) => w.root.children.find(o => o.isSkinnedMesh).geometry;
    if (tools) { const near = makeWorker(null, 1), far = makeWorker(null, 3); for (const k of TOOLS) { if (this._sOff) return; this._wTool[k] = new Crowd(scene, near.tools[k] ? near.tools[k].geometry : basketGeometry(k), M(1), true); this._wToolF[k] = new Crowd(scene, far.tools[k] ? far.tools[k].geometry : basketGeometry(k, true), MF, true); yield; } }
    const G = []; for (const l of [1, 2, 3]) { G.push(body(makeWorker(null, l, age))); yield; } if (this._sOff) return;
    this._wAny = this._wBody[age] = G.map((g, i) => new Crowd(scene, g, i > 1 ? MF : M(age)));
  }
  update(dt, ...a) { this._wDt = dt; return super.update(dt, ...a); }
  _isWorker(v) { if (v.utype !== 'villager' || v.rig !== 'human') return false; const a = Math.max(0, Math.min(4, v.age | 0)); if (!this._wBody[a]) this._need('worker' + a, true); return !!this._wAny; }
  _animHuman(v, e, ...a) { if (this._isWorker(v)) v.wPose = e; else super._animHuman(v, e, ...a); }
  // bright strong colours (yellow, cyan, orange) are made purer, or the sun bleaches them to cream
  _tint(o) { let t = this._wTint.get(o); const col = this._color(o); if (!t || t.col !== col) { _c.set(col); const Y = .2126 * _c.r + .7152 * _c.g + .0722 * _c.b, hi = Math.max(_c.r, _c.g, _c.b), sat = hi ? 1 - Math.min(_c.r, _c.g, _c.b) / hi : 0, w = sat * Math.min(1, Math.max(0, (Y - .25) / .13)), l = Y * .15 * (1 - w), k = (x) => Math.min(1.1, (hi * Math.pow(x / (hi || 1), 1 + .22 * w) * .64 * (1 - .12 * w) + l) * 1.25); this._wTint.set(o, t = { col, r: k(_c.r), g: k(_c.g), b: k(_c.b) }); } return t; }

  // what he should be doing now, and with what in his hands
  _wWant(v, e, gt) {
    if (e.dead || e.anim === 'die') return ['die', ''];
    const P = v.wPose || e, o = e.order, a = P.anim, load = e.carry && e.carry.amount > 0 ? e.carry.type : '', rt = o && (o.type === 'build' || o.type === 'repair' ? 'build' : o.type === 'gather' ? o.rt : '');
    if (rt) v.wTool = rt === 'tree' ? 'axe' : rt === 'stone' || rt === 'gold' ? 'pick' : rt === 'farm' || rt === 'pasture' ? 'hoe' : rt === 'build' ? 'hammer' : 'axe';
    const tool = v.wTool || 'axe', lk = load === 'wood' ? 'logs' : load, L = this._wTool[lk] ? lk : '';
    if (a === 'walk' || (v.ovr && v.ovr.walk)) {
      if (o && o.type === 'gather' && (o.rt === 'farm' || o.rt === 'pasture') && !o.haul) return [v.wSp > (v.wc === 'walk' ? 1 : 1.25) ? 'walk' : 'stroll', tool];   // stepping along his rows: the hoe stays on the shoulder
      if (L) return [L === 'logs' ? 'carry' : 'haul', L];
      return [v.wSp > (v.wc === 'walk' ? 1 : 1.25) ? 'walk' : 'stroll', tool];
    }
    if (WORKTOOL[a]) return [a, WORKTOOL[a]];
    return L ? [L === 'logs' ? 'holdlogs' : 'hold', L] : ['idle', tool];
  }
  _wTime(v, c, t, dt, e, gt) {   // the clip's own clock, one frame on
    if (c === 'die') return Math.max(0, gt - (e.deathTime == null ? gt : e.deathTime)); if (baked.info[c].T === END) return v.hT >= 0 ? v.hT : t;
    if (c === 'attack') { const rof = e.order && e.order.type === 'gather' ? 1.1 : 1.5, k = gt - (e.attackT == null ? -9 : e.attackT); return k < 0 ? .6 : k < .58 ? k : k > rof + .05 ? .6 : Math.max(.58, 1.0999 - Math.max(0, rof - k)); }   // the blow lands with the hit
    t += dt; const tick = TICKED[c] && e.order && e.order.tick;
    if (tick != null && tick !== false && e.anim === c) { let d = (tick - t) % 1; if (d > .5) d -= 1; else if (d < -.5) d += 1; t += d * Math.min(1, dt * 7); }   // the tool lands on the game's own work beat (chips and sound)
    return t;
  }
  _wRow(c, t, g, out, o) { const i = baked.info[c]; if (i.once) { const f = Math.min(i.n - 1.001, Math.max(0, t / i.T * (i.n - 1))), a = Math.floor(f); out[o] = i.row + a; out[o + 1] = i.row + a + 1; out[o + 2] = f - a; return; } const f = (((GAITS[c] ? g : t / i.T) % 1) + 1) % 1 * i.n, a = Math.min(i.n - 1, Math.floor(f)); out[o] = i.row + a; out[o + 1] = i.row + (a + 1) % i.n; out[o + 2] = f - a; }

  _emit(v) {
    if (!this._isWorker(v)) return super._emit(v);
    const root = v.root, e = v.e, gt = this.game.time, dt = this._wDt, S = FIT * v.inner.scale.x * root.scale.x;
    // the game stops him a little short of the trunk or rock: he is drawn one step closer, so the tool really meets it
    let ox = 0, oz = 0; const near = STAND[e.anim], tg = near && !e.dead && e.order && e.order.targetId != null && this.game.getEntity(e.order.targetId), fresh = v.wF !== this.frame - 1 || v.wc === undefined;
    if (tg) { const a = tg.x - root.position.x, b = tg.z - root.position.z, l = Math.hypot(a, b), k = Math.max(0, Math.min(.5, l - near)) / (l || 1); ox = a * k; oz = b * k; }
    const kk = fresh ? 1 : 1 - Math.exp(-7 * dt); v.wox = (v.wox || 0) + (ox - (v.wox || 0)) * kk; v.woz = (v.woz || 0) + (oz - (v.woz || 0)) * kk;
    let [c, k] = this._wWant(v, e, gt); const go = v.hT >= 0 ? v.hG : v.wc, pace = settle(v, e, root.position.x, root.position.z, S, HALTS[go] ? baked.info[go].stride : 9, dt, c === go && !!HALTS[go], c === HALTS[go], !fresh && !v.ovr && this._king?.id !== e.id), x = root.position.x + v.wox + v.sx, z = root.position.z + v.woz + v.sz;
    if (fresh) {   // first seen, or back on the screen: straight into the pose
      v.wSp = 2; v.wx = x; v.wz = z; v.wy = v.rot; v.wBank = 0; v.wm = 1; v.wg = (v.phase || 0) % 1; v.wc = c; v.wk = k; v.wp = c; v.wpk = k; v.wHold = 0; v.wt = (TICKED[c] && e.order ? (e.order.tick || 0) + (e.id % 4) : (v.phase || 0) * 7 % CLIPS[c].T); v.wpt = 0;
    }
    v.wF = this.frame;
    const dist = Math.hypot(x - v.wx, z - v.wz), far = dist > 1.5; v.wx = x; v.wz = z;
    if (dt > 0 && !far) v.wSp += (dist / dt - v.wSp) * (1 - Math.exp(-14 * dt));
    const stop = v.hT >= 0; if (stop) { if (v.wc in HALTS) v.hG = v.wc; c = v.hG + v.hF; } const die = c === 'die';
    const job = !!WORKTOOL[c], heavy = c.startsWith('carry') || c.startsWith('haul') || c === 'hold' || c === 'holdlogs';
    // A job may open on its strike frame. Use the target facing immediately.
    const beat = c === 'farm' ? 1.6 : 1;
    const strike = job && (c !== v.wc || (c === 'attack' ? v.wHit !== e.attackT
      : c !== 'forage' && v.wt % beat + dt >= beat));
    v.wHit = e.attackT;
    turn(v, dt, fresh || far, strike, heavy ? 1.08 : 1, 2.45);
    if ((c !== v.wc || k !== v.wk) && (die || job || stop || v.wm >= 1)) {
      v.wHold += dt;
      if (die || job || stop || v.wHold > .045) {
        v.wp = v.wc; v.wpk = v.wk; v.wpt = v.wt; v.wm = 0; v.wHold = 0;
        if (!GAITS[v.wp] && GAITS[c]) v.wg = v.wg % 1 < .5 ? .09 : .59;
        v.wc = c; v.wk = k;
        v.wD = die ? .14 : job ? .105 : stop ? .1 : baked.info[v.wp].T === END ? .42 : GAITS[c] ? (heavy ? .21 : .175) : heavy ? .285 : .235;
        v.wt = TICKED[c] && e.order ? (e.order.tick || 0) + ((e.id + (gt | 0)) % 4) : c === 'idle' || c === 'hold' || c === 'holdlogs' ? (e.id * 3.7) % 24 : 0;
      }
    } else v.wHold = 0;
    if (v.wm < 1) v.wm = Math.min(1, v.wm + dt / v.wD);
    const moving = GAITS[v.wc], standing = !moving && !job && !die && !stop, last = stop && v.wm < 1 ? v.hG : v.wc;
    const pivot = stepMix(v, dt, far ? 0 : dist * pace, GAITS[last] ? baked.info[last].stride * S : 1,
      !!GAITS[last], GAITS[v.wp] && standing, standing, heavy ? .145 : .28);
    const previous = pivot ? (v.wc === 'holdlogs' ? 'carry' : v.wc === 'hold' ? 'haul' : 'stroll') : v.wp;
    v.wt = this._wTime(v, v.wc, v.wt, dt, e, gt); if (v.wm < 1) v.wpt = this._wTime(v, v.wp, v.wpt, dt, e, gt);
    const d = die && e.deathTime != null ? gt - e.deathTime : 0, m = v.wm * v.wm * (3 - 2 * v.wm), T = this._tint(e.owner), r = rec;
    r[0] = x; r[1] = root.position.y - (d > 2 ? (d - 2) * .22 : 0); r[2] = z; r[3] = v.wy; this._wRow(v.wc, v.wt, v.wg, r, 4); r[7] = m - pivot; this._wRow(previous, v.wpt, v.wg, r, 8); r[11] = S; r[12] = T.r; r[13] = T.g; r[14] = T.b; r[15] = v.wBank; r[16] = 1;
    this._lod(v, r[0], r[1], r[2]); const TL = this._wLod === 2 ? this._wToolF : this._wTool; (this._wBody[Math.max(0, Math.min(4, v.age | 0))] || this._wAny)[this._wLod | 0].push(r);   // (a new age still on its way: the last one's body)
    this._wN++;
    if (v.wk === v.wpk || m === 1) { if (v.wk) TL[v.wk].push(r); }
    else {   // the old thing leaves the hands while the new one arrives
      if (v.wk) { r[7] = 1; r[16] = m; TL[v.wk].push(r); }
      if (v.wpk && m < 1) { this._wRow(v.wp, v.wpt, v.wg, r, 4); r[7] = 1; r[16] = 1 - m; TL[v.wpk].push(r); }
    }
    const ring = v.ring; if (ring && ring.visible) { root.updateMatrix(); root.matrixWorld.copy(root.matrix); root.matrixWorld.elements[12] += v.sx; root.matrixWorld.elements[14] += v.sz; ring.updateMatrix(); ring.matrixWorld.multiplyMatrices(root.matrixWorld, ring.matrix); this._emitExtra(v); }
  }
  _flushBatches() {
    super._flushBatches(); for (const a of this._wBody) if (a) for (const b of a) b.flush(); for (const T of [this._wTool, this._wToolF]) for (const k in T) T[k].flush();
    const n = this._wN, clamp = (x, a, b) => Math.max(a, Math.min(b, x)); this._wR[0] = reach(this._wR[0], this._wC[0], 90, clamp(32 - (n - 90) * .06, 10, 32)); this._wR[1] = Math.max(this._wR[0], reach(this._wR[1], this._wC[0] + this._wC[1], 300, clamp(48 - (n - 300) * .08, 20, 48))); this._wC[0] = this._wC[1] = 0; this._wN = 0;
  }
  // which body this unit gets, by its own distance from the eye: the fine one for the nearest, the light one for the crowd behind.
  // In a big army the two rings shrink, and no more than about 90 and 300 units are ever inside them
  _lod(v, x, y, z) {
    const c = this.ctx.renderer.camera.position, d = Math.hypot(x - c.x, y - c.y, z - c.z), R = this._wR, k = (l) => R[l] * (v.wL <= l ? 1.05 : 1);
    const L = this._wLod = v.wL = d < k(0) ? 0 : d < k(1) ? 1 : 2; if (L < 2) this._wC[L]++; return L;
  }
  dispose() { super.dispose(); for (const a of this._wBody) if (a) for (const b of a) b.dispose(); for (const T of [this._wTool, this._wToolF]) for (const k in T) T[k].dispose(); for (const M of [...this._wM, this._wMF]) if (M) { M.mat.dispose(); M.depth.dispose(); } }
}
