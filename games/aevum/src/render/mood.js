// Aevum - the mood of a match (view only): the hour of the day, shadows of drifting clouds, and rare calm
// weather (petals, leaves, snowflakes, a light shower and then a rainbow in the sky). Everything is seeded from
// the map, so a match looks the same on every load. Quality 'low' leaves all of it out except the hour.
import * as THREE from 'three';
import { rng } from './hours.js';
export { HOURS, hourOf, sunVector } from './hours.js';

const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
const ease = (a, b, v) => { const t = clamp((v - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };

// The colour response: three's filmic curve, but its shoulder holds sunlit whites at a dull grey. Bright paint is lifted by
// its own light, with its hue kept, and greens lean from olive to fresh; shadows stay as the curve gives them.
export function paintTone() {
  const C = THREE.ShaderChunk, own = 'vec3 CustomToneMapping( vec3 color ) { return color; }', k = 'tonemapping_pars_fragment';
  if (C[k].includes(own)) C[k] = C[k].replace(own, `vec3 CustomToneMapping( vec3 color ) {
  vec3 c = ACESFilmicToneMapping( color );
  float l = dot( c, vec3( 0.2126, 0.7152, 0.0722 ) );
  float leaf = smoothstep( -0.1, 0.1, ( c.g - c.r ) / max( c.g, 0.001 ) ) * smoothstep( 0.15, 0.5, ( c.g - c.b ) / max( c.g, 0.001 ) );
  c = max( mix( vec3( l ), c, 1.03 ), 0.0 );
  c *= mix( vec3( 1.0 ), vec3( 0.9, 1.1, 0.9 ), leaf );
  return saturate( c * ( 1.0 + 0.24 * l ) );
}`);
  return C[k].includes(own) ? THREE.ACESFilmicToneMapping : THREE.CustomToneMapping;
}

// One small tiling picture of a cloudy sky: 0 = open sky, 255 = the heart of a cloud. The land's sunlight
// (Renderer.patchMaterial) and the water read it.
const CS = 256, CLOUD_TILES = 170, CLOUD_COVER = 0.36;
function* paintClouds(rand) {
  const f = new Float32Array(CS * CS);
  let amp = 1;
  for (let n = 5; n <= 80; n *= 2, amp *= 0.5) {
    const g = new Float32Array(n * n);
    for (let i = 0; i < g.length; i++) g[i] = rand();
    for (let y = 0; y < CS; y++) {
      const v = y / CS * n, y0 = v | 0, fy = v - y0, sy = fy * fy * (3 - 2 * fy), a = y0 * n, b = ((y0 + 1) % n) * n;
      for (let x = 0; x < CS; x++) {
        const u = x / CS * n, x0 = u | 0, fx = u - x0, sx = fx * fx * (3 - 2 * fx), x1 = (x0 + 1) % n;
        const p = g[a + x0] + (g[a + x1] - g[a + x0]) * sx, q = g[b + x0] + (g[b + x1] - g[b + x0]) * sx;
        f[y * CS + x] += (p + (q - p) * sy) * amp;
      }
    }
    yield;
  }
  // (the grid behind the noise shows as square clouds: the picture is bent along two slow waves)
  const w = new Float32Array(CS * CS), T = Math.PI * 2 / CS;
  for (let y = 0; y < CS; y++) for (let x = 0; x < CS; x++) {
    const u = x + 17 * Math.sin(y * T * 2 + 1.3) + 8 * Math.sin((x + 2 * y) * T * 2), v = y + 17 * Math.sin(x * T * 2 + 0.4) + 8 * Math.sin((2 * x - y) * T * 2 + 2);
    w[y * CS + x] = f[(Math.round(v) & (CS - 1)) * CS + (Math.round(u) & (CS - 1))];
  }
  f.set(w);
  yield;
  const s = Float32Array.from(f).sort(), lo = s[(CS * CS * (1 - CLOUD_COVER)) | 0], hi = s[(CS * CS * (1 - CLOUD_COVER * 0.3)) | 0];
  const px = new Uint8Array(CS * CS);
  for (let i = 0; i < px.length; i++) px[i] = 255 * ease(lo, hi, f[i]);
  return px;
}

// what drifts through the air in each climate: two colours, size (tiles), wind, fall, flutter, how many, shape
const AIR = {
  petals: { c: [0xffc2d8, 0xfff1f5], size: 0.3, wind: 0.9, fall: 0.5, sway: 0.9, n: 150, flat: 1 },
  blossom: { c: [0xffffff, 0xffe3ec], size: 0.26, wind: 0.8, fall: 0.45, sway: 0.8, n: 100, flat: 1 },
  leaves: { c: [0xe8982e, 0xc9502a], size: 0.38, wind: 1.1, fall: 0.6, sway: 1.1, n: 110, flat: 1 },
  seeds: { c: [0xffffff, 0xfff6d8], size: 0.17, wind: 0.9, fall: 0.06, sway: 0.7, n: 110, flat: 0 },
  motes: { c: [0xfff2c8, 0xffe2a0], size: 0.13, wind: 0.7, fall: 0.04, sway: 0.5, n: 90, flat: 0 },
  snow: { c: [0xffffff, 0xf4f8ff], size: 0.2, wind: 0.5, fall: 0.95, sway: 0.5, n: 1745, flat: 0, far: true },
  embers: { c: [0xff9a4c, 0x9a8c94], size: 0.12, wind: 0.5, fall: -0.42, sway: 0.8, n: 80, flat: 0, always: true },   // (rising sparks and flakes of ash, all the time but few)
  rain: { c: [0xf2f8ff, 0xd8e8f8], size: 0.85, wind: 2.2, fall: 15, sway: 0, n: 1930, flat: 2, far: true },   // (far: seen from every height)
};
const CLIMATE_AIR = {
  temperate: ['seeds', 'rain'], spring: ['petals', 'petals', 'rain'], autumn: ['leaves', 'leaves', 'rain'], winter: ['snow'], arid: ['motes'],
  mediterranean: ['blossom', 'motes'], nordic: ['snow', 'seeds', 'rain'], nile: ['motes'], steppe: ['seeds', 'motes'], danger: ['embers'],
};
const WAVE = 150, WAVE_ON = 62, WAVE_EASE = 9;   // seconds: one spell of weather in each WAVE, then clear air
const N_AIR = 1930, BOX = [70, 15, 70], FAR_BOX = 150;   // (FAR_BOX: the side of the rain's, and the snow has it too: as dense as 420 drops and 380 flakes in BOX)

const AIR_VERT = `
attribute vec2 aR;
uniform vec3 uC; uniform vec3 uBox; uniform vec3 uVel; uniform float uT; uniform float uScale; uniform float uSize; uniform float uSway;
uniform float uShow; uniform float uFlat; uniform sampler2D uFow; uniform float uMapSize; uniform vec2 uHaze; uniform vec3 uSpan; uniform float uKeep;
varying float vA; varying float vMix; varying vec4 vRot;
void main(){
  vec3 p = position * uBox + uVel * (uT * (0.75 + 0.5 * aR.x));
  p.xz += uSway * vec2(sin(uT * (0.7 + aR.x) + aR.y * 40.0), cos(uT * (0.6 + aR.y) + aR.x * 40.0));
  p = uC + mod(p - uC + 0.5 * uBox, uBox) - 0.5 * uBox;
  vec3 q = abs(p - uC) / uSpan;
  vA = (1.0 - smoothstep(0.34, 0.5, max(q.x, q.z))) * (1.0 - smoothstep(0.36, 0.5, q.y)) * clamp(uShow * 1.5 - aR.y * 0.5, 0.0, 1.0);
  vA *= clamp((uKeep - fract(aR.x * 13.7 + aR.y * 5.3)) * 12.0 + 1.0, 0.0, 1.0);
  vA *= smoothstep(0.02, 0.3, texture2D(uFow, p.xz / uMapSize).r);
  vec4 mv = viewMatrix * vec4(p, 1.0);
  vA *= (1.0 - smoothstep(uHaze.x, uHaze.y, -mv.z)) * smoothstep(2.0, 5.0, -mv.z);
  vMix = fract(aR.x * 7.31 + aR.y);
  float a = uFlat > 1.5 ? 0.0 : uT * (0.8 + 1.7 * aR.x) + aR.y * 6.283;
  vRot = vec4(cos(a), sin(a), uFlat > 0.5 ? 0.3 + 0.7 * abs(cos(a * 1.3 + aR.x * 9.0)) : 1.0, uFlat);
  float px = uSize * (0.65 + 0.7 * aR.x) * uScale / -mv.z;
  vA *= min(1.0, px * 0.5);
  gl_PointSize = vA > 0.0 ? clamp(px, 2.0, 34.0) : 0.0;
  gl_Position = vA > 0.0 ? projectionMatrix * mv : vec4(2.0, 2.0, 2.0, 1.0);
}`;
const AIR_FRAG = `
uniform vec3 uCol0; uniform vec3 uCol1;
varying float vA; varying float vMix; varying vec4 vRot;
void main(){
  vec2 q = gl_PointCoord * 2.0 - 1.0;
  float a;
  if (vRot.w > 1.5) { a = (1.0 - smoothstep(0.02, 0.1, abs(q.x + q.y * 0.12))) * (1.0 - q.y * q.y) * 0.42; }
  else {
    q = vec2(q.x * vRot.x - q.y * vRot.y, q.x * vRot.y + q.y * vRot.x);
    a = vRot.w > 0.5 ? 1.0 - smoothstep(0.7, 1.0, abs(q.y) / max(0.62 * vRot.z * (1.0 - q.x * q.x), 0.04)) : 1.0 - smoothstep(0.25, 0.95, length(q));
  }
  a *= vA;
  if (a < 0.01) discard;
  gl_FragColor = vec4(mix(uCol0, uCol1, vMix) * (vRot.w > 0.5 && vRot.w < 1.5 ? 0.82 + 0.18 * vRot.z : 1.0), a);
}`;

export class Mood {
  constructor(r) {
    this.r = r; this.t = 0; this.wave = -1; this.bow = false;
    const seed = (r.game && r.game.cfg && r.game.cfg.seed) | 0;
    this.rand = rng(seed ^ 0x2f6e2b1);
    const a = this.rand() * Math.PI * 2;
    this.wx = Math.cos(a); this.wz = Math.sin(a);
  }

  *build() {
    const r = this.r, sh = r.shared;
    const t = this.tex = new THREE.DataTexture(yield* paintClouds(this.rand), CS, CS, THREE.RedFormat, THREE.UnsignedByteType);
    t.wrapS = t.wrapT = THREE.RepeatWrapping; t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearFilter; t.needsUpdate = true;
    sh.uCloudTex.value = t;
    r.skyU.uSkyDim.value = 1;   // (the land past the edge is dark, the sky over it is not)
    sh.uCloudP.value.set(this.rand() * CLOUD_TILES, this.rand() * CLOUD_TILES, 1 / CLOUD_TILES, 0);
    this._shadeWater();
    yield;

    const g = new THREE.BufferGeometry(), p = new Float32Array(N_AIR * 3), q = new Float32Array(N_AIR * 2);
    for (let i = 0; i < p.length; i++) p[i] = this.rand();
    for (let i = 0; i < q.length; i++) q[i] = this.rand();
    g.setAttribute('position', new THREE.BufferAttribute(p, 3)); g.setAttribute('aR', new THREE.BufferAttribute(q, 2));
    g.setDrawRange(0, 0);
    this.airU = {
      uC: { value: new THREE.Vector3() }, uBox: { value: new THREE.Vector3(...BOX) }, uSpan: { value: new THREE.Vector3(...BOX) }, uKeep: { value: 1 }, uVel: { value: new THREE.Vector3() }, uT: { value: 0 }, uScale: { value: 1 },
      uSize: { value: 0.1 }, uSway: { value: 0 }, uShow: { value: 0 }, uFlat: { value: 0 }, uFow: sh.uFow, uMapSize: sh.uMapSize, uHaze: { value: new THREE.Vector2(60, 100) },
      uCol0: { value: new THREE.Color() }, uCol1: { value: new THREE.Color() },
    };
    this.air = this._add(new THREE.Points(g, new THREE.ShaderMaterial({ uniforms: this.airU, vertexShader: AIR_VERT, fragmentShader: AIR_FRAG, transparent: true, depthWrite: false })), 12);
  }

  // (visible all the time with nothing to draw, so its shader is ready before it is first needed)
  _add(o, order) {
    o.frustumCulled = false; o.renderOrder = order; o.userData.n = o.geometry.index ? o.geometry.index.count : o.geometry.attributes.position.count;
    o.geometry.setDrawRange(0, 0);
    this.r.world.add(o);
    return o;
  }
  _draw(o, on, n = o.userData.n) { o.geometry.setDrawRange(0, on ? n : 0); }

  // the water has a shader of its own: the same cloud shadows go in before its tone mapping
  _shadeWater() {
    const m = this.r.water && this.r.water.material, sh = this.r.shared, at = '#include <tonemapping_fragment>';
    if (!m || !m.isShaderMaterial || m.uniforms.uCloudTex || !m.fragmentShader.includes('varying vec3 vWorld') || !m.fragmentShader.includes(at)) return;
    m.uniforms.uCloudTex = sh.uCloudTex; m.uniforms.uCloudP = sh.uCloudP;
    m.fragmentShader = 'uniform sampler2D uCloudTex; uniform vec4 uCloudP;\n' + m.fragmentShader.replace(at,
      'if (uCloudP.w > 0.0) gl_FragColor.rgb *= 1.0 - 0.62 * uCloudP.w * texture2DLodEXT(uCloudTex, (vWorld.xz + uCloudP.xy) * uCloudP.z, 0.0).r * vec3(1.0, 0.92, 0.8);\n' + at);
    m.needsUpdate = true;
  }

  // the k-th spell of weather: what it is and when it starts
  _spell(k) {
    const list = CLIMATE_AIR[this.r.climateKey] || CLIMATE_AIR.temperate, f = rng(((this.r.game.cfg.seed | 0) + k * 7919) ^ 0x71c3)();
    return list[(f * list.length) | 0];
  }

  update(dt) {
    const r = this.r, c = r._c, low = r.quality === 'low', P = r.shared.uCloudP.value;
    r.rain = 0;
    if (!this.air) return;
    this.t += dt;
    r.shared.uLow.value = r._horizonHaze || 0;
    if (low || r.tps) {
      P.w = low ? 0 : 0.24;
      this._draw(this.air, false); r.skyU.uBow.value.w = 0;
      if (low) return;
    }
    P.x -= this.wx * dt * 0.9; P.y -= this.wz * dt * 0.9;
    P.w = 0.24;
    if (r.tps) return;

    const k = Math.floor(this.t / WAVE), s = this.t - k * WAVE - 14;
    if (k !== this.wave) {
      this.wave = k; this.kind = this._spell(k);
      const A = this.spec = AIR[this.kind], U = this.airU;
      U.uCol0.value.setHex(A.c[0]).convertLinearToSRGB(); U.uCol1.value.setHex(A.c[1]).convertLinearToSRGB();
      U.uSize.value = A.size; U.uSway.value = A.sway; U.uFlat.value = A.flat;
      U.uBox.value.x = U.uBox.value.z = A.far ? FAR_BOX : BOX[0];
      U.uVel.value.set(this.wx * A.wind, -A.fall, this.wz * A.wind);
      this.bow = false;
    }
    const show = (this.spec.always ? ease(0, WAVE_EASE, this.t) : Math.min(ease(0, WAVE_EASE, s), 1 - ease(WAVE_ON - WAVE_EASE, WAVE_ON, s))) * (this.spec.far ? 1 : 1 - ease(52, 72, c.dist));
    this._draw(this.air, show > 0, this.spec.n);
    r.rain = this.kind === 'rain' ? Math.max(0, show) : 0;   // (0..1, for the sound of it: audio.js)
    if (show > 0) {
      const U = this.airU;
      U.uShow.value = show; U.uT.value = this.t; U.uScale.value = r.fx.scale;
      // (owner 2026-12-23: the rain and its sound stopped when he zoomed out; then its drops slid along with the camera)
      // every drop has its fixed place over the land: from high up only more land is covered, by fewer and larger drops,
      // so the shower looks as light as up close
      const far = this.spec.far ? Math.max(1, c.dist / 45) : 1;
      U.uSpan.value.set(BOX[0] * far, BOX[1], BOX[2] * far); U.uSize.value = this.spec.size * far; U.uKeep.value = 1 / (far * far);
      U.uHaze.value.set(r._fogNear, r._fogNear + (r._fogFar - r._fogNear) * 0.5);
      if (far > 1) { const k = Math.min(1, (far - 1) * 4), H = U.uHaze.value; H.x += Math.max(0, c.dist * 1.5 - H.x) * k; H.y += Math.max(0, c.dist * 2.4 - H.y) * k; }
      U.uC.value.set(c.tx - Math.sin(c.yaw) * c.dist * 0.2, r.groundY(c.tx, c.tz) + BOX[1] * 0.42, c.tz - Math.cos(c.yaw) * c.dist * 0.2);
    }

    // after a shower a rainbow stands in the sky behind the land: only the close tilted view sees the sky. It rises
    // where the player first looks during that spell, and stays there.
    const B = r.skyU.uBow.value;
    B.w = 0;
    if (this.kind === 'rain' && r._horizonHaze > 0.01 && s > WAVE_ON * 0.5 && s < WAVE_ON + 45) {
      if (!this.bow) { this.bow = true; const a = c.yaw + 0.12; B.set(-Math.sin(a) * 0.946, -0.326, -Math.cos(a) * 0.946, 0); }
      B.w = r._horizonHaze * ease(WAVE_ON * 0.5, WAVE_ON * 0.5 + 12, s) * (1 - ease(WAVE_ON + 25, WAVE_ON + 45, s));
    }
  }

  dispose() {
    const sh = this.r.shared;
    sh.uCloudTex.value = this.r._blankFow; sh.uCloudP.value.w = 0;
    if (this.tex) this.tex.dispose();
    this.r.skyU.uBow.value.w = 0;
    this.tex = this.air = null;
  }
}
