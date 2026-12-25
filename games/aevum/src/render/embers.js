// Aevum - thin cracks in the Danger Zone's ground with fire far down in them (view only). They lie in loose fields by
// the rock and on barren land, never in a town, on a way, by a mine or in the water, and breathe slowly. One mesh, one
// draw, seeded from the map; quality 'low' leaves them out.
import * as THREE from 'three';
import { rng } from './hours.js';

const HALF = 0.55, STEP = 0.5;   // tiles: half the width of a crack's glow, the length of one piece of it
const TOWN = 17, MINE = 6;       // tiles kept clear round a town's centre and a deposit

const VERT = `
attribute vec4 aC;   // across (-1..1), along (tiles), half width of the crack (tiles), phase
attribute float aS;  // how alive it is: 0 at its ends and under buildings
varying vec4 vC; varying float vS; varying vec2 vAt; varying float vDepth;
void main(){
  vC = aC; vS = aS; vAt = position.xz;
  vec4 mv = viewMatrix * vec4(position, 1.0);
  vDepth = -mv.z;
  gl_Position = projectionMatrix * mv;
}`;
// Output colours, straight to the screen: light that adds up over a charred lip that covers (premultiplied).
const FRAG = `
uniform float uTime; uniform float uFogNear; uniform float uFogFar; uniform sampler2D uFowS; uniform float uMapSize;
varying vec4 vC; varying float vS; varying vec2 vAt; varying float vDepth;
void main(){
  float d = abs(vC.x) * ${HALF.toFixed(2)};
  float w = max(vC.z * vS * (0.72 + 0.28 * sin(vC.y * 5.3 + vC.w * 7.0) * sin(vC.y * 2.1 + vC.w)), 0.0001);
  float px = vDepth * 0.0008;   // (about a pixel: far away it pales instead of breaking into dots)
  float open = (1.0 - smoothstep(w * 0.5, max(w, px * 1.6), d)) * min(1.0, w / px);
  float breath = 0.72 + 0.28 * sin(uTime * 0.36 + vC.w * 6.283 + vC.y * 0.22);
  float glow = 1.0 - abs(vC.x); glow *= glow * vS * breath;
  float lip = smoothstep(w * 2.0 + 0.09, w * 0.8, d) * smoothstep(0.0, 0.25, vS) * 0.62;
  vec3 hot = mix(vec3(0.86, 0.17, 0.06), vec3(1.0, 0.66, 0.30), (1.0 - smoothstep(0.0, w * 0.75, d)) * breath);
  vec3 col = hot * open * (0.7 + 0.3 * breath) + vec3(0.50, 0.11, 0.04) * glow * (1.0 - open);
  float s = texture2D(uFowS, vAt / uMapSize).r; s = s * s * (3.0 - 2.0 * s);
  float far = 1.0 - smoothstep(uFogNear, uFogFar, vDepth);
  col *= mix(0.26, 1.0, s) * smoothstep(0.0, 0.045, s) * far;
  gl_FragColor = vec4(col, max(lip, open) * far);
}`;

export class Embers {
  constructor(r) { this.r = r; }

  // the ground as it is drawn: in the rock the vertices stand off the grid
  _drawn() {
    const r = this.r, W = r.N + 1, P = r.terrain && r.terrain.geometry.attributes.position.array;
    const flat = (A, B, C, x, z) => {
      const a = A * 3, b = B * 3, c = C * 3, d = (P[b + 2] - P[c + 2]) * (P[a] - P[c]) + (P[c] - P[b]) * (P[a + 2] - P[c + 2]);
      const u = ((P[b + 2] - P[c + 2]) * (x - P[c]) + (P[c] - P[b]) * (z - P[c + 2])) / d, v = ((P[c + 2] - P[a + 2]) * (x - P[c]) + (P[a] - P[c]) * (z - P[c + 2])) / d;
      return u < 0 || v < 0 || u + v > 1 ? -9 : P[a + 1] * u + P[b + 1] * v + P[c + 1] * (1 - u - v);
    };
    return (x, z) => {
      const y = r.heightAt(x, z);
      if (!P || r._ground.reliefAt(Math.round(x), Math.round(z)) === 0) return y;
      let top = -9;
      for (let j = Math.floor(z) - 1; j <= Math.floor(z) + 1; j++) for (let i = Math.floor(x) - 1; i <= Math.floor(x) + 1; i++) {
        const a = j * W + i; if (i < 0 || j < 0 || i > W - 2 || j > W - 2) continue;
        const b = a + 1, c = a + W, d = c + 1, H = r._ground.H;   // (the two triangles of GroundMap.quad)
        if (r._ground.reliefAt(i, j) > 0 && Math.abs(H[a] - H[d]) < Math.abs(H[b] - H[c])) top = Math.max(top, flat(a, c, d, x, z), flat(a, d, b, x, z));
        else top = Math.max(top, flat(a, c, b, x, z), flat(b, c, d, x, z));
      }
      return top > -9 ? top : y;
    };
  }

  *build() {
    const r = this.r, G = r._ground, N = r.N, T = r.game.map.tiles, W = N + 1, R = rng(((r.game.cfg && r.game.cfg.seed) | 0) ^ 0x3e4be25);
    if (!G || !G.water) return;
    const away = [...G.starts.map((p) => [p[0], p[1], TOWN]), ...G.mines.map((p) => [p[0], p[1], MINE]), ...[...r.game.entities.values()].filter((e) => e.type === 'berries').map((e) => [e.x, e.z, 3]), ...(r.game.map.marks || []).map((m) => [m.x, m.z, m.r + 1])];
    const free = (x, z) => {
      if (x < 3 || z < 3 || x > N - 3 || z > N - 3) return false;
      const t = T[(z | 0) * N + (x | 0)], vx = Math.round(x), vz = Math.round(z);
      if (t === 2 || t === 3 || t === 4 || G._at(G.water, vx, vz) < 2.5 || (G.wear && G.wear[vz * W + vx] > 0.15)) return false;
      return !away.some(([a, b, d]) => (x - a) * (x - a) + (z - b) * (z - b) < d * d);
    };
    // one crack: it runs on one way in short straight pieces that bend left and right in turn
    const lines = [];
    const run = (x, z, a, long, wide, deep) => {
      const pts = [[x, z]]; let side = R() < 0.5 ? 1 : -1, left = 0, h = a;
      while ((pts.length - 1) * STEP < long) {
        if (left-- <= 0) { left = 1 + ((R() * 3) | 0); side = -side; h = a + side * (0.2 + R() * 0.45); a += (R() - 0.5) * 0.3; }
        x += Math.cos(h) * STEP; z += Math.sin(h) * STEP;
        if (!free(x, z)) break;
        pts.push([x, z]);
        if (deep < 2 && pts.length > 4 && R() < 0.1) run(x, z, a + (R() < 0.5 ? 1 : -1) * (0.6 + R() * 0.6), long * (0.3 + R() * 0.25), wide * 0.72, deep + 1);
      }
      if (pts.length > 5) lines.push({ pts, wide, deep });
    };
    for (let i = 0, n = Math.round(N * N / 60); i < n; i++) {
      if (i % 150 === 149) yield;
      const x = 3 + R() * (N - 6), z = 3 + R() * (N - 6), a = R() * 6.283, go = R();
      if (!free(x, z)) continue;
      const crag = G._at(G.crag, Math.round(x), Math.round(z)), field = G.patch(x, z, 19, 90);
      if (go < (field > 0.6 ? 0.3 : 0) + (crag === 0 ? 0.2 : crag < 4.5 && field > 0.42 ? 0.25 : 0)) run(x, z, a, 4 + R() * 9, 0.045 + R() * 0.05, 0);
    }
    yield;
    if (!lines.length) return;
    let nv = 0, ni = 0; for (const l of lines) { nv += l.pts.length * 3; ni += (l.pts.length - 1) * 12; }
    const pos = new Float32Array(nv * 3), c = new Float32Array(nv * 4), s = new Float32Array(nv), idx = new Uint32Array(ni);
    const high = this.high = this._drawn();
    let v = 0, k = 0;
    for (const { pts, wide, deep } of lines) {
      const n = pts.length, ph = R();
      for (let i = 0; i < n; i++) {
        const p = pts[Math.max(0, i - 1)], q = pts[Math.min(n - 1, i + 1)], l = Math.hypot(q[0] - p[0], q[1] - p[1]) || 1, ox = -(q[1] - p[1]) / l * HALF, oz = (q[0] - p[0]) / l * HALF;
        const t = i / (n - 1), live = Math.min(1, (deep ? 1.4 - t * 1.4 : Math.sin(t * Math.PI) * 1.6));
        for (let e = -1; e <= 1; e++, v++) {
          const x = pts[i][0] + ox * e, z = pts[i][1] + oz * e;
          pos[v * 3] = x; pos[v * 3 + 1] = high(x, z) + 0.03; pos[v * 3 + 2] = z;
          c[v * 4] = e; c[v * 4 + 1] = i * STEP; c[v * 4 + 2] = wide; c[v * 4 + 3] = ph; s[v] = live;
        }
        if (i) for (const b of [v - 6, v - 5]) { idx[k++] = b; idx[k++] = b + 1; idx[k++] = b + 3; idx[k++] = b + 1; idx[k++] = b + 4; idx[k++] = b + 3; }
      }
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setAttribute('aC', new THREE.BufferAttribute(c, 4));
    this.live = new THREE.BufferAttribute(s, 1); g.setAttribute('aS', this.live);
    g.setIndex(new THREE.BufferAttribute(idx, 1)); g.computeBoundingSphere();
    const U = r.waterU;
    const mat = new THREE.ShaderMaterial({ uniforms: { uTime: r.shared.uTime, uFowS: r.shared.uFowS, uMapSize: r.shared.uMapSize, uFogNear: U.uFogNear, uFogFar: U.uFogFar }, vertexShader: VERT, fragmentShader: FRAG,
      transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -8 });
    const m = this.mesh = new THREE.Mesh(g, mat);
    m.name = 'embers'; m.renderOrder = -2;   // (on the bare ground, under everything else see-through)
    m.visible = r.quality !== 'low';
    r.world.add(m);
    for (const b of r.game.buildings || []) if (b && !b.dead) this.cover(b);
  }

  // a building stands here: no fire shows through its floor or its fields
  cover(b) {
    if (!this.live) return;
    const P = this.mesh.geometry.attributes.position.array, S = this.live.array, h = (b.size || 1) / 2 + 0.7;
    let hit = false;
    for (let i = 0, j = 0; i < S.length; i++, j += 3) if (S[i] && Math.abs(P[j] - b.x) < h && Math.abs(P[j + 2] - b.z) < h) { S[i] = 0; hit = true; }
    if (hit) this.live.needsUpdate = true;
  }

  // the ground in this box was levelled: lie on it again
  settle(x0, z0, x1, z1) {
    if (!this.live) return;
    const at = this.mesh.geometry.attributes.position, P = at.array;
    for (let j = 0; j < P.length; j += 3) if (P[j] >= x0 - 1 && P[j] <= x1 + 1 && P[j + 2] >= z0 - 1 && P[j + 2] <= z1 + 1) { P[j + 1] = this.high(P[j], P[j + 2]) + 0.03; at.needsUpdate = true; }
  }

  update() { if (this.mesh) this.mesh.visible = this.r.quality !== 'low'; }
  dispose() { this.mesh = this.live = this.high = null; }   // (geometry and material go with the world)
}
