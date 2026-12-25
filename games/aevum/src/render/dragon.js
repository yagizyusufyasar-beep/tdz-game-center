// Aevum - the dragon of the Danger Zone as the players see it (view only; the rules: src/sim/dragon.js). Loaded by the
// renderer for a match that has one, nowhere else.
// Everything here is worked out from the planned visit and the match's own clock: pose, flames and embers are the same
// at any game speed, stand still in a pause and are right at once in a match loaded in the middle of a visit.
// Four draws: the body (bent in the vertex shader), its shadow, one pool of flames, sparks and smoke, the burnt ground.
import * as THREE from 'three';
import { DRAGON, dragonAt } from '../sim/dragon.js';
import { buildDragon, shadowPicture, SHOULDER, WRIST, NECK, HINGE, MOUTH } from './dragon-model.js';
import { clamp, mix, sstep } from './landmark-kit.js';

const STEP = 1 / 30;             // one tick of the match
const HEAD = 5.4;                // the head is where the rules put the dragon, the body follows this far behind
const COOL = 78;                 // seconds until nothing is left of a burnt trail
const FLAMES = 1024, SMOKES = 256, LONGEST = 3.8;   // the pool, and the longest life in it
const HALF = 9.5, MID = -1.3, GRID = 22;            // the shadow's picture and its net
const LONG = 44, WIDE = 10, REACH = 4.6;            // the burnt trail: pieces along and across one sweep, half its width with the light round it

// who sees it: the fog of war where it is (uFowS), and always over one's own burning land (uOwn: two spots, uOwnR)
const SEEN = `
uniform sampler2D uFowS; uniform float uMapSize; uniform vec4 uOwn; uniform float uOwnR;
float seen(vec2 p) {
  float f = smoothstep(0.4, 0.92, texture2D(uFowS, clamp(p / uMapSize, 0.0, 1.0)).r);
  if (uOwnR > 0.0) f = max(f, 1.0 - smoothstep(uOwnR * 0.75, uOwnR, min(distance(p, uOwn.xy), distance(p, uOwn.zw))));
  vec2 o = max(-p, p - uMapSize); return f * (1.0 - smoothstep(6.0, 24.0, max(o.x, o.y)));
}`;

// ------------------------------------------------------------------ the body
const BODY_VERT = `
attribute vec4 aBend; attribute vec4 aSkin;   // place on the spine, jaw, wing, give of the skin | ember, skin, along and across a wing panel
uniform vec4 uWing; uniform vec4 uBody; uniform float uT;   // arm, hand, curl, fold | bend, neck down, head down, jaw
varying vec4 vSkin; varying vec3 vWorld; varying float vOut;
vec2 spine(float s) {
  float n = clamp((s - 1.8) / 3.1, 0.0, 1.0), t = max(0.0, -1.5 - s);
  return vec2(uBody.x * s * s * 0.5 + sin(uT * 1.7 + s * 0.6) * 0.012 * t * t + sin(uT * 1.1 + 0.6) * 0.24 * n * n + sin(uT * 1.1 - 0.7) * 0.1 * n,
    -uBody.y * n * n + sin(uT * 1.35 + s * 0.55 + 1.2) * 0.007 * t * t + sin(uT * 0.9) * 0.08 * n * n);
}
vec3 bent(vec3 p) {
  if (aBend.z > 0.5) {
    float m = sign(p.x), d = abs(p.x) - ${SHOULDER.toFixed(2)}, w = ${WRIST.toFixed(2)}, y = p.y - 0.46;
    float f = smoothstep(w - 1.4, w + 1.8, d) * uWing.w, cf = cos(f), sf = sin(f), dx = d - w, dz = p.z - 1.75;
    d = w + dx * cf + dz * sf * step(0.0, f); p.z = 1.75 + dz * cf - dx * sf;
    y += aBend.w * (0.22 - uWing.y * 0.18 + 0.05 * sin(uT * 7.0 + p.x * 1.9 + p.z * 1.3));
    float a = uWing.x, b = uWing.y + uWing.z * max(0.0, d - w) * 0.26, h = smoothstep(-0.4, 0.4, d - w), t = mix(a, b, h);
    vec2 q = d < w ? d * vec2(cos(a), sin(a)) : w * vec2(cos(a), sin(a)) + (d - w) * vec2(cos(b), sin(b));
    q += y * vec2(-sin(t), cos(t));
    p = vec3(m * (q.x + ${SHOULDER.toFixed(2)}), q.y + 0.46, p.z);
  }
  float s = aBend.x;
  if (aBend.y > 0.5) { vec2 q = p.yz - vec2(${HINGE[0].toFixed(2)}, ${HINGE[1].toFixed(2)}); float c = cos(uBody.w), n = sin(uBody.w); p.yz = vec2(${HINGE[0].toFixed(2)}, ${HINGE[1].toFixed(2)}) + vec2(q.x * c - q.y * n, q.y * c + q.x * n); }
  if (s > ${(NECK - 0.01).toFixed(2)}) { vec2 q = p.yz - vec2(0.95, ${NECK.toFixed(2)}); float c = cos(uBody.z), n = sin(uBody.z); p.yz = vec2(0.95, ${NECK.toFixed(2)}) + vec2(q.x * c - q.y * n, q.y * c + q.x * n); }
  vec2 c0 = spine(s), g = (spine(s + 0.1) - c0) * 10.0, u = inversesqrt(1.0 + g * g); vec3 o = vec3(p.xy, p.z - s);
  o = vec3(o.x * u.x + o.z * g.x * u.x, o.y, o.z * u.x - o.x * g.x * u.x);
  o = vec3(o.x, o.y * u.y + o.z * g.y * u.y, o.z * u.y - o.y * g.y * u.y);
  return vec3(c0 + o.xy, s + o.z);
}`;

function bodyMaterial(U) {
  const m = new THREE.MeshLambertMaterial({ vertexColors: true, flatShading: true, side: THREE.DoubleSide, transparent: true });
  m.forceSinglePass = true;
  m.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, U);
    sh.vertexShader = BODY_VERT + '\n' + sh.vertexShader.replace('#include <begin_vertex>', `vec3 transformed = bent(position);
      vSkin = aSkin; vOut = abs(position.x); vWorld = (modelMatrix * vec4(transformed, 1.0)).xyz;`);
    sh.fragmentShader = 'uniform sampler2D uNoise; uniform vec4 uGlow; uniform vec4 uFire; varying vec4 vSkin; varying vec3 vWorld; varying float vOut;\n' + SEEN + '\n' + sh.fragmentShader
      .replace('#include <color_fragment>', `#include <color_fragment>
        float show = seen(vWorld.xz) * smoothstep(4.0, 9.0, vViewPosition.z); if (show < 0.01) discard;
        float hung = step(0.9, vSkin.y), v0 = abs(fract(vSkin.w * 3.0 + vSkin.z * 0.7) - 0.5) * 2.0, vein = hung * smoothstep(0.86, 0.99, v0) * (1.0 - smoothstep(0.6, 1.0, vSkin.z));
        float brush = texture2D(uNoise, vSkin.zw * vec2(0.5, 0.22) + vOut * 0.03).r;
        diffuseColor.rgb *= (1.0 - 0.35 * vein) * mix(1.0, 0.62 + 0.76 * brush, hung);`)
      .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
        vec3 hot = vec3(1.0, 0.2, 0.03), look = normalize(vViewPosition);
        totalEmissiveRadiance += hot * vSkin.x * vSkin.x * uGlow.x;
        // the sun shines through the skin of the wings; what light there is runs along its torn edge
        #if NUM_DIR_LIGHTS > 0
          totalEmissiveRadiance += vSkin.y * diffuseColor.rgb * directionalLights[0].color * 0.42 * max(0.0, -dot(normal, directionalLights[0].direction));
        #endif
        totalEmissiveRadiance += vSkin.y * vec3(0.45, 0.025, 0.018) * uGlow.y * (0.3 + 0.7 * smoothstep(0.5, 1.0, vSkin.z)) + hung * hot * uGlow.y * smoothstep(0.88, 1.0, vSkin.z);
        // a warm rim, so the black body stands out from the black land
        totalEmissiveRadiance += vec3(0.5, 0.2, 0.15) * uGlow.z * pow(1.0 - abs(dot(normal, look)), 2.0) * (1.0 - 0.6 * vSkin.y);
        vec3 away = vWorld - uFire.xyz; totalEmissiveRadiance += (diffuseColor.rgb * 7.0 + 0.05) * vec3(1.0, 0.4, 0.12) * uFire.w / (1.0 + 0.5 * dot(away, away));`)
      .replace('#include <opaque_fragment>', 'diffuseColor.a *= show;\n#include <opaque_fragment>');
  };
  m.customProgramCacheKey = () => 'dragon';
  return m;
}

// ------------------------------------------------------------------ its shadow on the ground
const SHADE_VERT = `
attribute vec2 aAt; varying vec2 vAt; varying vec2 vW;
void main() { vAt = aAt; vW = position.xz; gl_Position = projectionMatrix * viewMatrix * vec4(position, 1.0); }`;
const SHADE_FRAG = `
uniform sampler2D uMap; uniform vec4 uShade; varying vec2 vAt; varying vec2 vW;   // span, bend, how soft, how dark
${SEEN}
void main() {
  vec2 p = vAt; p.x = (p.x - uShade.y * p.y * p.y * 0.5) / uShade.x;
  vec2 q = vec2(p.x, p.y - ${MID.toFixed(2)}) / ${(HALF * 2).toFixed(1)} + 0.5;
  float a = texture2D(uMap, q, uShade.z).r; vec2 e = smoothstep(0.5, 0.42, abs(q - 0.5)); a *= e.x * e.y * uShade.w * seen(vW);
  if (a < 0.004) discard;
  gl_FragColor = vec4(0.0, 0.0, 0.0, a);
}`;

// ------------------------------------------------------------------ flames, sparks, smoke, light: where and when each was born; the rest is here
const FIRE_VERT = `
attribute vec4 aP; attribute vec4 aV; attribute vec4 aK;   // place, birth | speed, life | kind, size, growth, seed
uniform float uT; uniform float uFar; varying vec2 vC; varying vec4 vS; varying vec4 vF;
${SEEN}
void main() {
  float t = uT - aP.w, k = t / aV.w, kind = aK.x; vC = position.xy; vS = vec4(kind, k, aK.w, 0.0); vF = vec4(0.0);
  if (t < 0.0 || k >= 1.0 || aV.w <= 0.0) { gl_Position = vec4(2.0, 2.0, 2.0, 1.0); return; }
  vec3 p = aP.xyz, v = aV.xyz; float size = aK.y * (1.0 + aK.z * (kind < 0.5 ? k * k : sqrt(k)));
  if (kind < 0.5) { p += v * t; v *= 1.0; }                                                   // the breath
  else if (kind < 1.5) { float d = (1.0 - exp(-2.6 * t)) / 2.6; p += v * d + vec3(0.25, 1.3, 0.1) * t * t; }   // flames
  else if (kind < 2.5) { float d = (1.0 - exp(-0.9 * t)) / 0.9; p += v * d + vec3(0.35, 0.28, 0.12) * t; }     // smoke
  else if (kind < 3.5) { float g = mix(6.4, 0.7, aK.w); p += v * t; p.y -= g * 0.5 * t * t; v.y -= g * t; }   // sparks (seed 1: embers that float)
  float a = seen(p.xz);
  vec4 mv = viewMatrix * vec4(p, 1.0), s = viewMatrix * vec4(v, 0.0); vec2 c = position.xy; float turn = aK.w * 6.2832 + (kind < 2.5 ? (aK.w - 0.5) * 1.6 * t : 0.0);
  if (kind < 0.5 || (kind > 2.5 && kind < 3.5)) {
    float l = length(s.xy); vec2 d = l > 0.01 ? s.xy / l : vec2(0.0, 1.0); float len = kind < 0.5 ? 1.0 + min(1.6, l * 0.075) : 1.0 + min(5.0, l * 0.9);
    c = d * c.y * len + vec2(d.y, -d.x) * c.x;
  } else { if (kind < 1.5) { c.y = c.y * 1.45 + 0.35; if (aK.w > 0.5) vC.x = -vC.x; turn = (aK.w - 0.5) * 0.9; } c = vec2(c.x * cos(turn) - c.y * sin(turn), c.x * sin(turn) + c.y * cos(turn)); }
  mv.xy += c * size; vec4 near = projectionMatrix * vec4(mv.xy, mv.z + min(size * 1.2, 5.0), 1.0);   // (only its depth comes forward: no straight cut where it stands in the ground)
  a *= smoothstep(2.0, 6.0, -mv.z) * (1.0 - smoothstep(uFar * 0.75, uFar, -mv.z));
  vF = vec4(a, 0.0, 0.0, 0.0); gl_Position = projectionMatrix * mv; gl_Position.z = near.z / near.w * gl_Position.w; if (a < 0.01) gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
}`;
const FIRE_FRAG = `
uniform sampler2D uNoise; uniform float uT; varying vec2 vC; varying vec4 vS; varying vec4 vF;
void main() {
  float r = dot(vC, vC), k = vS.y; if (r > 1.0) discard;
  vec3 col; float a, kind = vS.x;
  if (kind > 3.5) { float q = 1.0 - r; a = q * q * q * sin(min(1.0, k * 1.6 + 0.12) * 3.1416) * vF.x; gl_FragColor = vec4(vec3(1.0, 0.27, 0.05) * 0.13 * a, 0.0); }
  else if (kind > 2.5) { a = (1.0 - r) * (1.0 - k * k) * vF.x; a *= smoothstep(1.0, 0.2, abs(vC.x) * 1.6 + abs(vC.y) * 0.6); gl_FragColor = vec4(mix(vec3(1.2, 0.5, 0.1), vec3(0.9, 0.1, 0.01), k) * 1.5 * a, a * 0.3); }
  else {
    vec2 u = vC * (kind > 1.5 ? vec2(0.2) : vec2(0.3, 0.15)) + vec2(vS.z * 7.3, vS.z * 3.1 - uT * (kind > 1.5 ? 0.03 : 0.3));
    float n = texture2D(uNoise, u).r * 0.6 + texture2D(uNoise, u * 2.7 + 0.37).r * 0.4, body = 1.0 - r;
    if (kind > 1.5) {   // smoke: soft lumps of ash, lit from below while they are young
      float f = smoothstep(0.1, 0.75, body * 1.25 + (n - 0.5) * 1.5 - 0.15); a = f * 0.4 * smoothstep(0.0, 0.12, k) * (1.0 - k) * vF.x;
      col = mix(vec3(0.022, 0.017, 0.019), vec3(0.075, 0.06, 0.062), n) + vec3(0.5, 0.07, 0.01) * (1.0 - smoothstep(0.0, 0.22, k)) * n; gl_FragColor = vec4(col * a, a);
    } else {            // fire: a few clear tones with chewed edges, like brush strokes
      if (kind > 0.5) { vec2 q = vC; q.x /= mix(1.0, 0.3, smoothstep(-0.35, 1.0, q.y)); q.x += (n - 0.5) * 0.9 * (q.y + 1.0) * 0.5; body = 1.0 - dot(q, q); }   // (a tongue: broad below, drawn out above)
      float f = body * 1.15 + (n - 0.52) * 3.0 - k * (kind < 0.5 ? 0.35 : 0.8), heat = f * 0.6 - vC.y * (kind < 0.5 ? 0.0 : 0.22) + (kind < 0.5 ? 0.32 : -0.05) - k * 0.42;
      a = smoothstep(0.0, 0.42, f) * smoothstep(0.0, 0.05, k + 0.01) * (1.0 - smoothstep(0.82, 1.0, k)) * vF.x; if (a < 0.01) discard;
      col = mix(vec3(0.34, 0.014, 0.006), vec3(0.85, 0.085, 0.01), smoothstep(0.0, 0.28, heat));
      col = mix(col, vec3(1.1, 0.28, 0.025), smoothstep(0.26, 0.55, heat)); col = mix(col, vec3(1.35, 0.7, 0.16), smoothstep(0.6, 0.95, heat));
      gl_FragColor = vec4(col * a, a * (kind < 0.5 ? 0.6 : 0.8));
    }
  }
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;

// ------------------------------------------------------------------ the burnt trail
const TRAIL_VERT = `
attribute vec4 aAt; varying vec4 vAt; varying vec3 vW;   // burnt at, across, beyond the ends, dry land
void main() { vAt = aAt; vec4 w = vec4(position, 1.0); vW = position; gl_Position = projectionMatrix * viewMatrix * w; }`;
const TRAIL_FRAG = `
uniform sampler2D uNoise; uniform float uT; varying vec4 vAt; varying vec3 vW;
${SEEN}
void main() {
  float age = uT - vAt.x; if (age < 0.0 || age > ${COOL.toFixed(1)}) discard;
  float n = texture2D(uNoise, vW.xz * 0.043).r, m = texture2D(uNoise, vW.zx * 0.11 + 0.3).r, d = length(vAt.yz) * ${(REACH / DRAGON.radius).toFixed(3)} + (n - 0.5) * 1.0 + (m - 0.5) * 0.35;
  float in_ = 1.0 - smoothstep(0.72, 1.12, d), up = smoothstep(0.0, 0.5, age), see = seen(vW.xz);
  float soot = in_ * up * 0.8 * vAt.w * (1.0 - smoothstep(${(COOL * 0.55).toFixed(1)}, ${COOL.toFixed(1)}, age));
  // cracks and coals: they breathe a little, cool from the edge inwards and are out after a minute
  float line = 1.0 - abs(texture2D(uNoise, vW.xz * 0.075 + 0.6).r * 2.0 - 1.0), left = max(0.0, 1.0 - age / 60.0), warm = pow(left, 1.35) * (0.8 + 0.2 * sin(uT * 1.3 + n * 9.0));
  float coal = pow(line, 16.0) * smoothstep(1.0 - 1.0 * warm, 1.25 - 0.9 * warm, 1.2 - d * 0.75 + m * 0.3) + smoothstep(0.62, 0.9, m) * in_ * warm * 0.35;
  vec3 glow = mix(vec3(0.6, 0.02, 0.004), vec3(1.3, 0.3, 0.03), warm * warm * line) * coal * in_ * up * vAt.w * (0.12 + 0.75 * warm * warm);
  // the light of the flames on the land around, for as long as they roll
  float e = max(0.0, 1.0 - length(vAt.yz)); glow += vec3(1.0, 0.24, 0.04) * 0.32 * e * e * exp(-age * 1.5) * smoothstep(0.0, 0.12, age);
  gl_FragColor = vec4(glow * see, soot * see); if (soot * see + glow.r * see < 0.004) discard;
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;

// a small tiling cloud of grey (kept in memory: it is there again after a lost context)
function noiseTexture() {
  const S = 128, f = new Float32Array(S * S), out = new Uint8Array(S * S); let lo = 9, hi = -9;
  for (let o = 0, n = 6, amp = 1; o < 4; o++, n *= 2, amp *= 0.55) {
    const g = Float32Array.from({ length: n * n }, (_, i) => hash(i + o * 977, 5));
    for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
      const u = x / S * n, v = y / S * n, i = u | 0, j = v | 0, a = u - i, b = v - j, s = a * a * (3 - 2 * a), t = b * b * (3 - 2 * b), G = (p, q) => g[(q % n) * n + p % n];
      f[y * S + x] += amp * mix(mix(G(i, j), G(i + 1, j), s), mix(G(i, j + 1), G(i + 1, j + 1), s), t);
    }
  }
  for (const v of f) { lo = Math.min(lo, v); hi = Math.max(hi, v); }
  for (let i = 0; i < f.length; i++) out[i] = (f[i] - lo) / (hi - lo) * 255;
  return grey(out, S, THREE.RepeatWrapping);
}
function grey(data, S, wrap) {
  const t = new THREE.DataTexture(data, S, S, THREE.RedFormat, THREE.UnsignedByteType);
  t.wrapS = t.wrapT = wrap; t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter; t.generateMipmaps = true; t.needsUpdate = true;
  return t;
}
function hash(i, k) { let h = Math.imul(i ^ 0x9e3779b9, 0x85ebca6b) ^ Math.imul(k + 11, 0xc2b2ae35); h = Math.imul(h ^ (h >>> 15), 0x2c1b3c6d); h = Math.imul(h ^ (h >>> 12), 0x297a2d39); return ((h ^ (h >>> 15)) >>> 0) / 4294967296; }
const wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a));

export class DragonView {
  constructor(r) {
    this.r = r; this.g = r.game; this.v = null; this.key = ''; this.last = -1; this.low = r.quality === 'low';
    const sh = r.shared, G = buildDragon(this.low), one = (value) => ({ value });
    this.noise = noiseTexture(); this.shade = grey(shadowPicture(G, 96, HALF, MID), 96, THREE.ClampToEdgeWrapping);
    const seen = this.see = { uFowS: sh.uFowS, uMapSize: sh.uMapSize, uOwn: one(new THREE.Vector4()), uOwnR: one(0) };
    this.U = { ...seen, uT: one(0), uNoise: one(this.noise), uWing: one(new THREE.Vector4()), uBody: one(new THREE.Vector4()), uGlow: one(new THREE.Vector4()), uFire: one(new THREE.Vector4()) };
    this.F = { ...seen, uT: one(0), uNoise: one(this.noise), uFar: one(120) };
    this.S = { ...seen, uMap: one(this.shade), uShade: one(new THREE.Vector4(1, 0, 0, 0)) };

    const attr = (g, name, a, n, dyn) => { const b = new THREE.BufferAttribute(a, n); if (dyn) b.setUsage(THREE.DynamicDrawUsage); g.setAttribute(name, b); return b; };
    const body = new THREE.BufferGeometry(); attr(body, 'position', G.position, 3); attr(body, 'color', G.color, 3); attr(body, 'aBend', G.bend, 4); attr(body, 'aSkin', G.skin, 4);
    body.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 0, -1.4), 11);
    this.body = this._add(body, bodyMaterial(this.U), 15);

    const see = (o) => new THREE.ShaderMaterial({ transparent: true, depthWrite: false, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor, ...o });
    const sheet = (nx, ny) => { const I = []; for (let y = 0; y < ny; y++) for (let x = 0; x < nx; x++) { const a = y * (nx + 1) + x, b = a + nx + 1; I.push(a, b, a + 1, a + 1, b, b + 1); } return I; };
    const net = new THREE.BufferGeometry(), W = GRID + 1; this.netP = attr(net, 'position', new Float32Array(W * W * 3), 3, true);
    attr(net, 'aAt', Float32Array.from({ length: W * W * 2 }, (_, i) => (i & 1 ? MID + (((i >> 1) / W | 0) / GRID * 2 - 1) * HALF : (((i >> 1) % W) / GRID * 2 - 1) * HALF * 1.12)), 2); net.setIndex(sheet(GRID, GRID));
    net.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 18);
    // (over everything solid: a shadow falls on roofs and heads too)
    this.dark = this._add(net, see({ uniforms: this.S, vertexShader: SHADE_VERT, fragmentShader: SHADE_FRAG, depthTest: false }), 4);

    const fire = new THREE.InstancedBufferGeometry(), M = FLAMES + SMOKES; attr(fire, 'position', new Float32Array([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0]), 3); fire.setIndex([0, 1, 2, 0, 2, 3]);
    const inst = (name) => { const b = new THREE.InstancedBufferAttribute(new Float32Array(M * 4), 4); b.setUsage(THREE.DynamicDrawUsage); fire.setAttribute(name, b); return b; };
    this.P = [inst('aP'), inst('aV'), inst('aK')]; fire.instanceCount = M; this.at = [0, 0]; this.fresh = [[1e9, -1], [1e9, -1]]; this.until = -1;
    this.fire = this._add(fire, see({ uniforms: this.F, vertexShader: FIRE_VERT, fragmentShader: FIRE_FRAG }), 21); this.fire.frustumCulled = false;

    const tr = new THREE.BufferGeometry(), n = 2 * (LONG + 1) * (WIDE + 1), one1 = sheet(WIDE, LONG); this.trailP = attr(tr, 'position', new Float32Array(n * 3), 3, true); this.trailA = attr(tr, 'aAt', new Float32Array(n * 4), 4, true);
    tr.setIndex([...one1, ...one1.map((i) => i + n / 2)]); tr.boundingSphere = new THREE.Sphere();
    this.trail = this._add(tr, see({ uniforms: this.F, vertexShader: TRAIL_VERT, fragmentShader: TRAIL_FRAG, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -8 }), 3);
    this.all = [this.body, this.dark, this.fire, this.trail];
    this.M = { p: new THREE.Vector3(), q: new THREE.Matrix4(), x: new THREE.Vector3(), y: new THREE.Vector3(), z: new THREE.Vector3(), one: new THREE.Vector3(1, 1, 1) };
    r.warm.add(this.samples());
  }
  _add(g, m, order) {
    const o = new THREE.Mesh(g, m); o.renderOrder = order; o.visible = false; o.matrixAutoUpdate = o.matrixWorldAutoUpdate = false; this.r.scene.add(o); return o;
  }
  // (warm.js) the programs and the buffers, ready minutes before the first visit, and again after a lost context
  samples() { return this.all.map((o) => new THREE.Mesh(o.geometry, o.material)); }

  // ---------------------------------------------------------------- the flight
  // where the rules have it, going on straight before and after the visit; higher where a mountain stands in the way
  at_(t, o) {
    const v = this.v, c = clamp(t, v.t0, v.t1), p = dragonAt(v, c), L = this.lift, i = clamp((c - v.t0) * 4, 0, L.length - 1.001), k = i | 0;
    o.x = p.x + p.vx * (t - c); o.z = p.z + p.vz * (t - c); o.y = p.y + mix(L[k], L[k + 1], i - k); o.yaw = Math.atan2(p.vx, p.vz); o.v = Math.hypot(p.vx, p.vz); return o;
  }
  // 0..1 round the times it breathes: `pre` seconds to get there, `post` to let go
  _near(t, pre, post) { let m = 0; for (const [a, b] of this.v.fire) m = Math.max(m, sstep(a - pre, a, t) * (1 - sstep(b, b + post, t))); return m; }

  // the whole pose at a time: the matrix and what the vertex shader bends
  pose(t, o) {
    const a = this.at_(t, o.a), b = this.at_(t - 0.55, o.b), c = this.at_(t + 0.45, o.c), dx = a.x - b.x, dy = a.y - b.y, dz = a.z - b.z, h = Math.hypot(dx, dz) || 1;
    const turn = wrap(c.yaw - b.yaw), climb = (c.y - b.y), fire = this._near(t, 0.9, 1.1), yaw = Math.atan2(dx, dz), pitch = Math.atan2(dy, h) * 0.75 * (1 - fire * 0.6), bank = clamp(turn * 1.15, -1, 1);
    const up = clamp(0.5 + climb * 0.13, 0.07, 1.1) * (1 - 0.45 * fire) * (0.82 + 0.18 * Math.sin(t * 0.7)), dive = clamp(-climb * 0.14 - 0.15, 0, 1), f = t * 4.6, beat = Math.sin(f);
    o.wing.set(0.17 + 0.1 * dive + up * 0.62 * beat + 0.1 * fire, 0.02 - 0.1 * (1 - up) + up * 0.75 * Math.sin(f - 0.95) + 0.1 * fire, -0.12 + up * 0.5 * Math.sin(f - 1.7), 0.42 * dive + up * 0.26 * Math.max(0, Math.cos(f)));
    o.body.set(clamp(turn * 0.075, -0.1, 0.1), 1.25 * fire, 0.5 * fire, 0.12 + 0.62 * this._near(t, 0.45, 0.5));
    // axes: ahead, left, up
    const cy = Math.cos(yaw), sy = Math.sin(yaw), cp = Math.cos(pitch), sp = Math.sin(pitch), cb = Math.cos(bank), sb = Math.sin(bank), X = o.X, Y = o.Y, Z = o.Z;
    Z.set(sy * cp, sp, cy * cp); const lx = cy, lz = -sy, ux = -sy * sp, uy = cp, uz = -cy * sp;   // (left and up without the bank)
    X.set(lx * cb - ux * sb, -uy * sb, lz * cb - uz * sb); Y.set(ux * cb + lx * sb, uy * cb, uz * cb + lz * sb);
    o.p.set(a.x, a.y - 0.5 - up * 0.32 * beat, a.z).addScaledVector(Z, -HEAD);
    o.yaw = yaw; o.fire = fire; o.up = up; o.beat = beat; o.dive = dive; o.v = a.v; return o;
  }
  _pose() { const V = () => new THREE.Vector3(); return { a: {}, b: {}, c: {}, wing: new THREE.Vector4(), body: new THREE.Vector4(), X: V(), Y: V(), Z: V(), p: V() }; }
  // where the breath leaves the jaws: the vertex shader's own bending, for one point
  mouth(o, out) {
    const B = o.body, q = (y, z, a, hy, hz) => [hy + (y - hy) * Math.cos(a) - (z - hz) * Math.sin(a), hz + (z - hz) * Math.cos(a) + (y - hy) * Math.sin(a)];
    const [y, z] = q(MOUTH[1] - 0.1, MOUTH[2] + 0.1, B.z, 0.95, NECK), n = 1, gx = B.x * NECK, gy = -B.y * 2 * n / 3.1, ux = 1 / Math.hypot(1, gx), uy = 1 / Math.hypot(1, gy), dz = z - NECK;
    const lx = B.x * NECK * NECK * 0.5 + dz * gx * ux, z1 = dz * ux, ly = -B.y * n * n + y * uy + z1 * gy * uy, lz = NECK + z1 * uy - y * gy * uy;
    return out.copy(o.p).addScaledVector(o.X, lx).addScaledVector(o.Y, ly).addScaledVector(o.Z, lz);
  }

  // ---------------------------------------------------------------- a new visit
  _begin(v, now) {
    this.v = v; this.key = v.n + '|' + v.t0; this.base = v.t0; this.last = now - LONGEST; this.ends = new Map(); this.tall = new Map();
    const g = this.g, own = v.pid >= 0 && v.pid === (g.me ?? 0), B = v.path[6]; this.see.uOwnR.value = own ? 27 : 0; this.see.uOwn.value.set(v.x, v.z, (B[0] + v.path[7][0]) / 2, (B[2] + v.path[7][2]) / 2);
    for (const a of this.P) a.array.fill(0); this.fresh = [[0, FLAMES - 1], [0, SMOKES - 1]]; this.until = -1;
    // clear of the mountains (the rules only care where it is, not how high)
    const n = Math.ceil((v.t1 - v.t0) * 4) + 2, L = new Float32Array(n), Q = new Float32Array(n);
    for (let i = 0; i < n; i++) { const p = dragonAt(v, Math.min(v.t1, v.t0 + i / 4)); let y = 0; for (const [x, z] of [[0, 0], [3, 0], [-3, 0], [0, 3], [0, -3]]) y = Math.max(y, this.r.heightAt(p.x + x, p.z + z)); L[i] = Math.max(0, y + 5.2 - p.y); }
    for (let i = 0; i < n; i++) { let m = 0; for (let k = -5; k <= 5; k++) m = Math.max(m, L[clamp(i + k, 0, n - 1)]); Q[i] = m; }
    for (let i = 0; i < n; i++) { let s = 0; for (let k = -4; k <= 4; k++) s += Q[clamp(i + k, 0, n - 1)]; L[i] = s / 9; }
    this.lift = L; this._layTrail(v);
  }
  // the ground both sweeps will burn, laid out once
  _layTrail(v) {
    const P = this.trailP.array, A = this.trailA.array, r = this.r, q = this.a_ || (this.a_ = {}); let k = 0, x0 = 1e9, x1 = -1e9, z0 = 1e9, z1 = -1e9; const EDGE = 0.5;
    for (const [f0, f1] of v.fire) for (let i = 0; i <= LONG; i++) {
      const t = f0 - EDGE + (f1 - f0 + 2 * EDGE) * i / LONG, p = this.at_(t + DRAGON.lead, q), s = Math.sin(p.yaw), c = Math.cos(p.yaw), over = Math.max(0, f0 - t, t - f1) * p.v / REACH;
      for (let j = 0; j <= WIDE; j++, k++) {
        const w = j / WIDE * 2 - 1, x = p.x + c * w * REACH, z = p.z - s * w * REACH, h = r.heightAt(x, z);
        P[k * 3] = x; P[k * 3 + 1] = Math.max(h, 0) + 0.12; P[k * 3 + 2] = z; A[k * 4] = clamp(t, f0, f1) - this.base; A[k * 4 + 1] = w; A[k * 4 + 2] = over; A[k * 4 + 3] = sstep(-0.05, 0.25, h);
        x0 = Math.min(x0, x); x1 = Math.max(x1, x); z0 = Math.min(z0, z); z1 = Math.max(z1, z);
      }
    }
    this.trailP.needsUpdate = this.trailA.needsUpdate = true;
    this.trail.geometry.boundingSphere.set(new THREE.Vector3((x0 + x1) / 2, 2, (z0 + z1) / 2), Math.hypot(x1 - x0, z1 - z0) / 2 + 4);
  }

  // ---------------------------------------------------------------- fire
  // one particle into the pool: kind 0 breath, 1 flame, 2 smoke, 3 spark, 4 light
  _put(t, x, y, z, vx, vy, vz, life, kind, size, grow, seed) {
    const s = kind === 2 ? 1 : 0, cap = s ? SMOKES : FLAMES, i = this.at[s], k = ((s ? 0 : SMOKES) + i) * 4, [a, b, c] = this.P, F = this.fresh[s]; this.at[s] = (i + 1) % cap;
    a.array[k] = x; a.array[k + 1] = y; a.array[k + 2] = z; a.array[k + 3] = t - this.base; b.array[k] = vx; b.array[k + 1] = vy; b.array[k + 2] = vz; b.array[k + 3] = life;
    c.array[k] = kind; c.array[k + 1] = size; c.array[k + 2] = grow; c.array[k + 3] = seed; if (i < F[0]) F[0] = i; if (i > F[1]) F[1] = i;
    if (t + life > this.until) this.until = t + life;
  }
  // so many a second between two times, each with its own number: the same ones whatever the frame rate
  _each(from, to, t0, t1, rate, f) {
    from = Math.max(from, t0); to = Math.min(to, t1); if (to <= from) return;
    for (let i = Math.ceil((from - this.base) * rate); i < (to - this.base) * rate; i++) f(this.base + i / rate, i);
  }
  _burn(t0, t1) {
    const v = this.v, r = this.r, q = this.low ? 0.5 : 1, o = this.o_ || (this.o_ = this._pose()), m = this.M.p, G = this.G_ || (this.G_ = {}), fly = 0.42;
    v.fire.forEach(([a, b], w) => {
      const W = w * 9173;
      // the breath: from the jaws to where the rules' flame is when it gets there
      this._each(a, b, t0, t1, 120 * (this.low ? 0.6 : 1), (t, i) => {
        this.mouth(this.pose(t, o), m); this.at_(t + fly + DRAGON.lead, G); const h = (k) => hash(i + W, k) - 0.5, y = r.groundY(G.x, G.z) + 0.5, e = Math.min(1, (t - a) * 5, (b - t) * 5) * 0.5 + 0.5;
        this._put(t, m.x, m.y, m.z, (G.x + h(1) * 2.2 - m.x) / fly, (y - m.y) / fly, (G.z + h(2) * 2.2 - m.z) / fly, fly * (0.92 + 0.2 * hash(i, 3)), 0, 0.3 * e, 2.6, hash(i + W, 4));
      });
      const on = (t, i, k) => { this.at_(t + DRAGON.lead, G); const an = hash(i + W, k) * 6.283, d = Math.sqrt(hash(i + W, k + 1)) * DRAGON.radius; return [G.x + Math.cos(an) * d, G.z + Math.sin(an) * d, Math.cos(an), Math.sin(an)]; };
      this._each(a, b, t0, t1, 110 * q, (t, i) => { const [x, z, cx, cz] = on(t, i, 5), s = 1 + 2.4 * hash(i + W, 7); this._put(t, x, r.groundY(x, z) + 0.35, z, cx * s + Math.sin(G.yaw) * 2, 0.6 + 1.6 * hash(i + W, 8), cz * s + Math.cos(G.yaw) * 2, 0.45 + 0.65 * hash(i + W, 9), 1, 0.4 + 0.5 * hash(i + W, 10), 0.6, hash(i + W, 11)); });
      this._each(a, b, t0, t1, 55 * q, (t, i) => { const [x, z, cx, cz] = on(t, i, 12), s = 1 + 4 * hash(i + W, 14); this._put(t, x, r.groundY(x, z) + 0.3, z, cx * s, 2.5 + 4.5 * hash(i + W, 15), cz * s, 0.5 + 0.8 * hash(i + W, 16), 3, 0.055 + 0.05 * hash(i + W, 17), 0, hash(i + W, 18)); });
      this._each(a, b, t0, t1, 16 * q, (t, i) => { const [x, z] = on(t, i, 19); this._put(t, x, r.groundY(x, z) + 0.9, z, (hash(i + W, 21) - 0.5) * 0.8, 1.1 + hash(i + W, 22), (hash(i + W, 23) - 0.5) * 0.8, 2.4 + 1.2 * hash(i + W, 24), 2, 0.9, 1.7, hash(i + W, 25)); });
      if (!this.low) this._each(a, b, t0, t1, 9, (t, i) => { this.at_(t + DRAGON.lead, G); this._put(t, G.x, r.groundY(G.x, G.z) + 0.6, G.z, 0, 0, 0, 0.8, 4, 5.5, 0.1, 0); });
      // little fires stay behind on the trail for a while
      this._each(a, b + 9, t0, t1, 34 * q, (t, i) => {
        const age = hash(i + W, 30) ** 1.6 * 9, s = t - age; if (s < a || s > b) return; this.at_(s + DRAGON.lead, G); const an = hash(i + W, 31) * 6.283, d = Math.sqrt(hash(i + W, 32)) * 2.2, x = G.x + Math.cos(an) * d, z = G.z + Math.sin(an) * d, y = r.heightAt(x, z); if (y < 0.05) return;
        this._put(t, x, y + 0.15, z, 0, 0.5, 0, 0.6 + 0.5 * hash(i + W, 33), 1, (0.42 + 0.2 * hash(i + W, 34)) * (1 - age / 14), 0.3, hash(i + W, 35));
      });
    });
    // embers drift off the wings all the way
    if (!this.low) this._each(v.t0, v.t1, t0, t1, 20, (t, i) => {
      this.pose(t, o); const x = (hash(i, 80) * 2 - 1) * 6.4, l = Math.abs(x); m.copy(o.p).addScaledVector(o.X, x).addScaledVector(o.Y, 0.3 + l * Math.sin(o.wing.x)).addScaledVector(o.Z, -0.5 - 3 * hash(i, 81)); const s = 1.5 + 1.5 * hash(i, 82);
      this._put(t, m.x, m.y, m.z, o.Z.x * s + (hash(i, 83) - 0.5), 0.6 * (hash(i, 84) - 0.3), o.Z.z * s + (hash(i, 85) - 0.5), 1.3 + 1.2 * hash(i, 86), 3, 0.05 + 0.035 * hash(i, 87), 0, 1);
    });
    for (const b of v.burn) this._house(b, t0, t1, q);
  }
  // a burning building: flames over its roof until the rules say the fire is over, then smoke; one that falls flares up
  _house(b, t0, t1, q) {
    const now = t1, ev = this.r.entityView, W = b.id * 131; let H = this.tall.get(b.id), end = this.ends.get(b.id);
    if (H === undefined) { const w = ev && ev.views && ev.views.get(b.id); H = Math.min(5.5, (w && w.h) || 0.8 + b.size * 0.45); this.tall.set(b.id, H); }
    if (end === undefined && !(b.left > 0)) { end = Math.min(now, b.t + DRAGON.burn); this.ends.set(b.id, end); }
    const till = end ?? now, y0 = this.r.groundY(b.x, b.z), R = b.size * 0.42, up = Math.sqrt(b.size / 2);
    const spot = (i, k) => { const x = hash(i + W, k) * 2 - 1, z = hash(i + W, k + 1) * 2 - 1; return [b.x + x * R, y0 + H * (0.35 + 0.6 * (1 - Math.max(Math.abs(x), Math.abs(z)))), b.z + z * R]; };
    const flame = (t, i, big) => { const [x, y, z] = spot(i, 40); this._put(t, x, y, z, (hash(i + W, 42) - 0.5) * 0.7, 0.5 + 0.8 * hash(i + W, 43), (hash(i + W, 44) - 0.5) * 0.7, 0.6 + 0.6 * hash(i + W, 45), 1, (0.4 + 0.32 * hash(i + W, 46)) * up * big, 0.35, hash(i + W, 47)); };
    this._each(b.t, till, t0, t1, 20 * q, (t, i) => flame(t, i, 0.5 + 0.5 * Math.min(1, (t - b.t) * 1.2)));
    this._each(b.t + 0.5, till + (b.falls ? 9 : 4), t0, t1, 5.5 * q, (t, i) => { const [x, y, z] = spot(i, 48), a = t > till ? 0.8 : 1; this._put(t, x, (t > till && b.falls ? y0 + 0.5 : y) + 0.4, z, 0.2, (1.2 + 0.6 * hash(i + W, 50)) * a, 0.1, 2.6 + 1.1 * hash(i + W, 51), 2, 0.62 * up * a, 1.9, hash(i + W, 52)); });
    this._each(b.t, till, t0, t1, 6 * q, (t, i) => { const [x, y, z] = spot(i, 53); this._put(t, x, y, z, (hash(i + W, 55) - 0.5) * 2, 2.2 + 2.4 * hash(i + W, 56), (hash(i + W, 57) - 0.5) * 2, 0.7 + 0.6 * hash(i + W, 58), 3, 0.06, 0, 0); });
    if (!this.low) this._each(b.t, till, t0, t1, 3, (t) => this._put(t, b.x, y0 + 0.8, b.z, 0, 0, 0, 0.9, 4, 1.6 + b.size * 0.8, 0, 0));
    if (end === undefined) return;
    if (!b.falls) { this._each(end, end + 2.5, t0, t1, 9 * q, (t, i) => flame(t, i + 5000, 0.5 * (1 - (t - end) / 3))); return; }
    this._each(end - 0.05, end + 0.3, t0 - 0.05, t1, 130 * q, (t, i) => {
      const [x, y, z] = spot(i, 60), an = hash(i + W, 62) * 6.283, s = hash(i + W, 63) * 3.4;
      if (i % 3) this._put(t, x, y0 + (y - y0) * 0.6, z, Math.cos(an) * s, 1.4 + 2.6 * hash(i + W, 64), Math.sin(an) * s, 0.7 + 0.6 * hash(i + W, 65), 1, 0.8 * up, 0.5, hash(i + W, 66));
      else this._put(t, x, y, z, Math.cos(an) * s, 4 + 4 * hash(i + W, 67), Math.sin(an) * s, 0.9 + 0.7 * hash(i + W, 68), 3, 0.08, 0, 0);
    });
    this._each(end, end + 9, t0, t1, 9 * q, (t, i) => { const [x, , z] = spot(i, 70); this._put(t, x, y0 + 0.25, z, 0, 0.5, 0, 0.6 + 0.4 * hash(i + W, 72), 1, 0.5 * (1.1 - (t - end) / 10), 0.3, hash(i + W, 73)); });
  }

  // ---------------------------------------------------------------- once a frame
  update() {
    if (this.broken) return;
    try { this._update(); } catch (err) { this.broken = true; for (const o of this.all) o.visible = false; console.error('[dragon]', err); }   // (a picture must never stop the match)
  }
  _update() {
    const g = this.g, now = g.time + clamp(this.r.simAlpha || 0, 0, 1) * STEP, d = g.dragon, V = d && d.visit; this.low = this.r.quality === 'low';
    if (V && V !== this.v && V.n + '|' + V.t0 !== this.key) this._begin(V, now); else if (V) this.v = V;
    const v = this.v; if (!v) return;
    // (a tab that was hidden, a match that jumped: only what can still be alive is born afterwards)
    if (now > this.last) { this._burn(Math.max(this.last, now - LONGEST), now); this.last = now; this._send(); }
    const t = now - this.base, fl = now >= v.t0 && now <= v.t1; this.F.uT.value = t; this.F.uFar.value = this.r._fogFar;
    this.fire.visible = now < this.until; this.trail.visible = now >= v.fire[0][0] && now < v.fire[1][1] + COOL;
    this.body.visible = this.dark.visible = fl; if (fl) this._fly(now, t);
    // (for the ear, src/audio.js: a wing stroke as the wings start down)
    const n = Math.floor(t * 4.6 / 6.283185 - 0.25); if (fl && n !== this.beatN && this.pose_.up > 0.3) g.events.emit('dragonWing', { x: this.pose_.p.x, z: this.pose_.p.z, up: this.pose_.up }); this.beatN = n;
    // (its voice: a roar as it dives at the first place, a snort before the second)
    if (fl && this.said !== undefined) for (let k = 0; k < 2; k++) { const at = v.fire[k][0] - (k ? 0.9 : 1.5); if (this.said < at && now >= at && now < at + 0.5) g.events.emit('dragonVoice', { x: this.pose_.p.x, z: this.pose_.p.z, k }); }
    this.said = now;
    if (!fl && now > v.t1 && !this.fire.visible && !this.trail.visible) this.v = null;
  }
  _send() {
    this.fresh.forEach((F, s) => {
      if (F[1] < 0) return; const off = s ? 0 : SMOKES;
      for (const a of this.P) { a.addUpdateRange((off + F[0]) * 4, (F[1] - F[0] + 1) * 4); a.needsUpdate = true; } F[0] = 1e9; F[1] = -1;
    });
  }
  _fly(now, t) {
    const v = this.v, r = this.r, U = this.U, o = this.pose(now, this.pose_ || (this.pose_ = this._pose())), M = this.M, m = this.body.matrixWorld, breath = dragonAt(v, now).fire, soon = this._near(now, 1.8, 1.2);
    U.uT.value = t; U.uWing.value.copy(o.wing); U.uBody.value.copy(o.body); U.uGlow.value.set(0.62 + 0.12 * Math.sin(t * 2.1) + 0.75 * soon, 0.1 + 0.12 * soon, 0.55, 0);
    m.makeBasis(o.X, o.Y, o.Z).setPosition(o.p); this.mouth(o, M.p); U.uFire.value.set(M.p.x, M.p.y, M.p.z, breath);
    // the shadow lies where the sun throws it, like every other one on the map, only softer the higher it flies
    const S = r.sunDir, y = Math.max(0, o.p.y - r.groundY(o.p.x, o.p.z)), k = y / S.y, cx = o.p.x - S.x * k + o.Z.x * y * 0.12, cz = o.p.z - S.z * k + o.Z.z * y * 0.12, s = Math.sin(o.yaw), c = Math.cos(o.yaw), P = this.netP.array, A = this.dark.geometry.attributes.aAt.array;
    for (let i = 0, a = 0, p = 0; p < P.length; i++, a += 2, p += 3) { const x = cx + c * A[a] + s * A[a + 1], z = cz - s * A[a] + c * A[a + 1]; P[p] = x; P[p + 1] = r.groundY(x, z); P[p + 2] = z; }
    this.netP.needsUpdate = true; this.dark.geometry.boundingSphere.center.set(cx, 0, cz);
    this.S.uShade.value.set(Math.max(0.45, Math.cos(o.wing.x) * 0.45 + Math.cos(o.wing.y) * 0.55), o.body.x, clamp(y * 0.075, 0, 2), 0.74 - 0.008 * y);
  }

  dispose() {
    for (const o of this.all) { this.r.scene.remove(o); o.geometry.dispose(); o.material.dispose(); }
    this.noise.dispose(); this.shade.dispose(); this.v = null;
  }
}
