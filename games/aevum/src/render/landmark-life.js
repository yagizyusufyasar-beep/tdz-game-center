// Aevum - small moments round the landmarks (view only): birds that nest on a giant and now and then circle it, leaves
// falling from the great tree, a curl of mist at the falls, the warm light of a shrine's lamps. All of it is one draw
// call that moves in the vertex shader; it shows only where somebody of ours is looking.
import * as THREE from 'three';
import { rngOf } from './landmark-kit.js';

const VERT = `
attribute vec4 aAt;    // where it lives, and its phase
attribute vec4 aBody;  // corner x, y, kind (0 leaf, 1 bird, 2 mist, 3 lamp light), size
attribute vec4 aWay;   // leaf: spread, fall height (below 0: a spark, it rises); bird: circle radius, rise, period; lamp: flicker
attribute vec3 aCol;
uniform float uTime; uniform sampler2D uFow; uniform float uMapSize; uniform float uNear; uniform float uFar;
varying vec4 vCol; varying vec2 vC; varying float vKind;
void main() {
  vec3 p = aAt.xyz; float f = aAt.w, k = aBody.z, a = 1.0; vec2 c = aBody.xy; vec3 wp;
  vec3 R = vec3(viewMatrix[0][0], viewMatrix[1][0], viewMatrix[2][0]), U = vec3(viewMatrix[0][1], viewMatrix[1][1], viewMatrix[2][1]);
  vec3 col = aCol;
  if (k < 0.5) {
    float t = fract(uTime * 0.055 + f), w = uTime * 1.1 + f * 40.0;
    p.x += sin(f * 91.0) * aWay.x + sin(w) * 0.5 + t * 1.4; p.z += cos(f * 57.0) * aWay.x + cos(w * 0.8) * 0.4;
    p.y -= t * aWay.y;
    float s = sin(w * 1.7), q = cos(w * 1.3);
    wp = p + (vec3(q, s * 0.6, sin(w)) * c.x + vec3(-sin(w) * 0.7, 0.55 * q, q) * c.y) * aBody.w;
    a = smoothstep(0.0, 0.06, t) * smoothstep(1.0, 0.94, t);
  } else if (k < 1.5) {
    // at home most of the time; then one round, out and back
    float t = fract(uTime / aWay.z + f), go = clamp((t - 0.55) / 0.45, 0.0, 1.0), e = go * go * (3.0 - 2.0 * go) * 6.2832, fly = step(0.001, go) * step(go, 0.999), h = f * 6.2832;
    vec2 q = vec2(1.0 - cos(e), sin(e)), d = vec2(sin(e), cos(e));
    vec2 r = vec2(q.x * cos(h) - q.y * sin(h), q.x * sin(h) + q.y * cos(h)), n = normalize(vec2(d.x * cos(h) - d.y * sin(h), d.x * sin(h) + d.y * cos(h)));
    p += vec3(r.x * aWay.x, sin(e * 0.5) * aWay.y, r.y * aWay.x);
    float beat = fly * (sin(uTime * 11.0 + f * 20.0) * (0.45 + 0.55 * step(0.0, sin(uTime * 1.3 + f * 9.0)))), span = mix(0.3, 1.0, fly);
    wp = p + (vec3(n.x, 0.0, n.y) * c.y + vec3(-n.y, 0.0, n.x) * c.x * span + vec3(0.0, abs(c.x) * (beat * 0.75 + (1.0 - fly) * -0.25) + (1.0 - fly) * 0.35, 0.0)) * aBody.w;
  } else if (k < 2.5) {
    float t = fract(uTime * 0.07 + f);
    p += vec3(sin(f * 31.0) * aWay.x + sin(uTime * 0.3 + f * 9.0) * 0.2, t * 1.5, cos(f * 47.0) * 0.5);
    wp = p + (R * c.x + U * c.y) * aBody.w * (0.6 + t * 0.8); a = sin(t * 3.1416) * 0.26;
  } else {
    wp = p + (R * c.x + U * c.y) * aBody.w; a = 0.34 + 0.07 * sin(uTime * 2.1 + f * 30.0) + 0.04 * sin(uTime * 5.3 + f * 70.0);
  }
  float lit = texture2D(uFow, aAt.xz / uMapSize).r; a *= smoothstep(0.6, 0.95, lit);
  vec4 mv = viewMatrix * vec4(wp, 1.0); a *= 1.0 - smoothstep(uNear, uFar, -mv.z);
  vCol = vec4(col, a); vC = c; vKind = k;
  gl_Position = a < 0.01 ? vec4(2.0, 2.0, 2.0, 1.0) : projectionMatrix * mv;
}`;
const FRAG = `
varying vec4 vCol; varying vec2 vC; varying float vKind;
void main() {
  float a = vCol.a; if (vKind > 1.5) { float r = length(vC); a *= vKind > 2.5 ? pow(max(0.0, 1.0 - r), 2.0) : smoothstep(1.0, 0.1, r); }
  if (a < 0.01) discard;
  gl_FragColor = vec4(vCol.rgb, a);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;

export const lifeMaterial = (uniforms) => new THREE.ShaderMaterial({ uniforms, vertexShader: VERT, fragmentShader: FRAG, transparent: true, depthWrite: false, side: THREE.DoubleSide });

export class LandmarkLife {
  constructor(r, col) { this.r = r; this.col = col; this.R = rngOf(((r.game.cfg && r.game.cfg.seed) | 0) + 99); this.at = []; this.body = []; this.way = []; this.c = []; this.idx = []; this.mesh = null; }
  _v(p, f, x, y, k, s, w, c) { this.at.push(p.x, p.y, p.z, f); this.body.push(x, y, k, s); this.way.push(w[0], w[1], w[2] || 0, 0); this.c.push(c[0], c[1], c[2]); return this.at.length / 4 - 1; }
  _card(p, f, k, s, w, c) { const a = this._v(p, f, -1, -1, k, s, w, c); this._v(p, f, 1, -1, k, s, w, c); this._v(p, f, 1, 1, k, s, w, c); this._v(p, f, -1, 1, k, s, w, c); this.idx.push(a, a + 1, a + 2, a, a + 2, a + 3); }
  _bird(p, w) {
    const f = this.R(), s = this.R.in(0.2, 0.27), B = this.col.bird, T = this.col.birdTip, v = (x, y, c) => this._v(p, f, x, y, 1, s, w, c);
    const nose = v(0, 0.85, B), tail = v(0, -0.9, T), l = v(-0.16, 0.1, B), r = v(0.16, 0.1, B), wl = v(-1.25, -0.15, T), wr = v(1.25, -0.15, T), bl = v(-0.12, -0.35, B), br = v(0.12, -0.35, B), fl = v(-0.14, 0.42, B), fr = v(0.14, 0.42, B);
    this.idx.push(nose, l, r, l, tail, r, fl, wl, bl, fr, br, wr);
  }
  add(m, at, L) {
    const R = this.R;
    if (m.perch && m.perch.length && (L.kind === 'colossus' || L.kind === 'arch' || L.kind === 'ruin' || L.kind === 'wreck' || L.kind === 'ribs')) for (let i = 0, n = L.kind === 'colossus' ? 4 : 2; i < n; i++) { const p = at(m.perch[i % m.perch.length]); p.x += R.in(-0.25, 0.25); p.z += R.in(-0.2, 0.2); this._bird(p, [R.in(1.6, 2.8), R.in(0.8, 2), R.in(24, 40)]); }
    if (m.leaves) for (let i = 0; i < 16; i++) this._card(at([m.leaves.p[0], m.leaves.p[1], m.leaves.p[2]]), R(), 0, R.in(0.05, 0.085), [m.leaves.r * L.s, m.leaves.h * L.s], R.pick(this.col.leaf));
    if (m.sheet) for (let i = 0; i < 6; i++) this._card(at([m.sheet.foot[0], 0.3, m.sheet.foot[2] + 0.5]), i / 6 + R() * 0.1, 2, R.in(0.7, 1.1), [m.sheet.width * 0.5 * L.s, 0], [0.86, 0.93, 0.95]);
    if (m.lights) for (const l of m.lights) this._card(at(l), R(), 3, 0.62 * L.s, [0, 0], this.col.lamp);
    if (m.embers) for (const e of m.embers) for (let i = 0; i < e.n; i++) { const ash = i % 4 === 3; this._card(at(e.p), R(), 0, ash ? R.in(0.03, 0.05) : R.in(0.022, 0.04), [e.r * L.s, -e.h * L.s * R.in(0.6, 1)], ash ? [0.2, 0.16, 0.17] : [1.7, R.in(0.24, 0.44), 0.04]); }
  }
  finish() {
    if (!this.idx.length || !this.r.world) return;
    const g = new THREE.BufferGeometry(), set = (n, a, k) => g.setAttribute(n, new THREE.Float32BufferAttribute(a, k)), u = this.r.shared;
    const pos = new Float32Array(this.at.length / 4 * 3); for (let i = 0; i < pos.length / 3; i++) { pos[i * 3] = this.at[i * 4]; pos[i * 3 + 1] = this.at[i * 4 + 1]; pos[i * 3 + 2] = this.at[i * 4 + 2]; }
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); set('aAt', this.at, 4); set('aBody', this.body, 4); set('aWay', this.way, 4); set('aCol', this.c, 3); g.setIndex(this.idx);
    this.at = this.body = this.way = this.c = this.idx = [];
    this.near = { value: 60 }; this.far = { value: 110 };
    const m = (this.mesh = new THREE.Mesh(g, lifeMaterial({ uTime: u.uTime, uFow: u.uFow, uMapSize: u.uMapSize, uNear: this.near, uFar: this.far })));
    m.frustumCulled = false; m.renderOrder = 6; m.matrixAutoUpdate = false; m.matrixWorldAutoUpdate = false; this.r.world.add(m);
  }
  update(r) { if (!this.mesh) return; this.mesh.visible = r.quality !== 'low'; this.near.value = r._fogNear; this.far.value = (r._fogNear + r._fogFar) / 2; }
  dispose() { if (this.mesh) { if (this.mesh.parent) this.mesh.parent.remove(this.mesh); this.mesh.geometry.dispose(); this.mesh.material.dispose(); this.mesh = null; } }
}
