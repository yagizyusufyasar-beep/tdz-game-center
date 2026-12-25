// Aevum - a waterfall (view only): the falling sheet, the churning pool at its foot and the mist over it, one draw
// call. It borrows the water's pattern, colours and haze, so it has to be made after the water (Renderer.buildWorld).
import * as THREE from 'three';
import { FOW_GLSL } from './water.js';

const VERT = `
attribute vec4 aWhat;   // kind (0 sheet, 1 pool, 2 mist), then: sheet - width, way down, steepness; mist - size, phase
uniform float uTime;
varying vec3 vWorld; varying vec2 vAt; varying vec4 vWhat; varying float vDepth; varying float vLife;
void main(){
  vec4 wp = modelMatrix * vec4(position, 1.0);
  vAt = uv; vWhat = aWhat; vLife = 1.0;
  if (aWhat.x > 1.5) {   // puffs that rise, swell and fade, always turned to the camera
    float k = fract(uTime * 0.11 + aWhat.z), size = aWhat.y * (0.55 + 0.75 * k);
    vLife = smoothstep(0.0, 0.25, k) * smoothstep(1.0, 0.45, k);
    wp.y += k * aWhat.y * 0.9;
    wp.xyz += (vec3(viewMatrix[0][0], viewMatrix[1][0], viewMatrix[2][0]) * uv.x + vec3(viewMatrix[0][1], viewMatrix[1][1], viewMatrix[2][1]) * uv.y) * size;
  }
  vWorld = wp.xyz;
  vec4 mv = viewMatrix * wp;
  vDepth = -mv.z;
  gl_Position = projectionMatrix * mv;
}`;
const FRAG = `
uniform float uTime; uniform float uFogNear; uniform float uFogFar; uniform sampler2D uWave;
uniform vec3 uFogColor; uniform vec3 uShallow; uniform vec3 uMid;
varying vec3 vWorld; varying vec2 vAt; varying vec4 vWhat; varying float vDepth; varying float vLife;
${FOW_GLSL}
void main(){
  float known, lit = fowShade(vWorld.xz, known), t = uTime;
  const vec3 white = vec3(0.90, 0.97, 0.98);
  vec3 col = white; float alpha = 0.0;
  if (vWhat.x < 0.5) {
    float across = vAt.x * vWhat.y, down = vWhat.z;
    float fine = texture2D(uWave, vec2(across * 0.62, down * 0.030 - t * 0.27)).a, broad = texture2D(uWave, vec2(across * 0.21 + 0.4, down * 0.017 - t * 0.17)).a;
    float fall = smoothstep(0.02, 0.5, vWhat.w), body = fine * 0.55 + broad * 0.45;
    col = mix(uMid * 0.75, uShallow, smoothstep(0.15, 0.6, body));
    col = mix(col, white, smoothstep(0.42, 0.85, body) * (0.25 + 0.7 * fall));
    col = mix(col, white, smoothstep(0.75, 1.0, vAt.y) * (0.35 + 0.65 * fine));
    float edge = 1.0 - abs(vAt.x);
    alpha = smoothstep(0.0, 0.16, edge - (1.0 - broad) * 0.20 * fall) * (0.80 + 0.2 * body) * smoothstep(0.0, 0.06, vAt.y) * smoothstep(1.0, 0.90 + 0.06 * fine, vAt.y);
  } else if (vWhat.x < 1.5) {
    // boiling foam that spreads outwards (two takes in turn, so it never runs out), thin rings on its rim
    float r = length(vAt), a = fract(t * 0.35), b = fract(t * 0.35 + 0.5);
    float lace = mix(texture2D(uWave, vAt * 0.62 / (0.75 + 0.6 * a) + 0.3).a, texture2D(uWave, vAt * 0.62 / (0.75 + 0.6 * b) + 0.7).a, abs(2.0 * a - 1.0));
    float churn = smoothstep(r * 0.95 - 0.10, r * 0.95 + 0.16, lace);
    float ring = smoothstep(0.80, 0.98, sin(r * 20.0 - t * 4.5 + lace * 3.0)) * 0.45;
    alpha = max(churn, ring) * smoothstep(1.0, 0.7, r) * 0.9;
  } else {
    float r = length(vAt), n = texture2D(uWave, vAt * 0.16 + vWhat.z * 3.7 + t * 0.01).a;
    alpha = smoothstep(1.0, 0.0, r + (n - 0.5) * 0.5) * 0.38 * vLife;
  }
  if (alpha < 0.004) discard;
  gl_FragColor = vec4(col, alpha);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
  gl_FragColor.rgb *= lit;
  gl_FragColor.rgb = mix(gl_FragColor.rgb, uFogColor, smoothstep(uFogNear, uFogFar, vDepth));
}`;

// the line the water takes down the land behind the foot: [tiles back from the foot, height], foot first
function slopePath(r, x, z, fx, fz, y) {
  const at = (s) => r.heightAt(x - fx * s, z - fz * s), path = [[0, y]];
  let top = y, still = 0;
  for (let s = 0.5; s <= 16; s += 0.5) {
    const h = at(s);
    if (h > top + 0.05) { still = 0; top = h; } else if (++still > 3 && path.length > 3) break;
    path.push([s, top]);
  }
  while (path.length > 3 && path[path.length - 2][1] >= top - 0.02) path.pop();   // (it starts right at the lip)
  return path;
}

export const fallsMaterial = (uniforms) => new THREE.ShaderMaterial({ uniforms, vertexShader: VERT, fragmentShader: FRAG, transparent: true, depthWrite: false, side: THREE.DoubleSide });

/**
 * makeFalls(r, { x, z, rot, width, height, y }) -> { mesh, height, dispose() }; added to r.world.
 * x, z: the foot, in tiles. rot: the way the water flows, (sin rot, cos rot) on the ground. y: height of the foot
 * (default: the ground or the water there). Without `height` the water runs down the land behind the foot; with it
 * the sheet leaps freely from a lip that high, one tile behind the foot (for a cliff made of rocks).
 */
export function makeFalls(r, { x, z, rot = 0, width = 4, height = 0, y = r.groundY(x, z) }) {
  const fx = Math.sin(rot), fz = Math.cos(rot), path = [];
  if (height > 0) {
    path.push([1.9, y + height + 0.05], [1.4, y + height + 0.05]);
    for (let k = 0; k <= 12; k++) { const s = k / 12; path.push([1.0 - s, y + height * (1 - s * s)]); }
  } else path.push(...slopePath(r, x, z, fx, fz, y).reverse());
  const top = path[0][1] - y;
  const pos = [], uv = [], what = [], idx = [];
  const add = (px, py, pz, u, v, a, b, c, d) => { pos.push(px, py, pz); uv.push(u, v); what.push(a, b, c, d); return pos.length / 3 - 1; };
  // the sheet: a little narrower at the lip, bulging in the middle, never under the ground
  const AC = 8; let run = 0;
  for (let j = 0; j < path.length; j++) {
    const [s, h] = path[j], p = path[Math.max(0, j - 1)], q = path[Math.min(path.length - 1, j + 1)], v = j / (path.length - 1);
    if (j) run += Math.hypot(s - path[j - 1][0], h - path[j - 1][1]);
    const steep = Math.abs(p[1] - q[1]) / Math.max(0.01, Math.hypot(p[0] - q[0], p[1] - q[1])), half = width / 2 * (0.82 + 0.25 * v);
    for (let i = 0; i <= AC; i++) {
      const u = i / AC * 2 - 1, out = (1 - u * u) * 0.22 - s, wx = x + fx * out + fz * u * half, wz = z + fz * out - fx * u * half;
      add(wx, height > 0 ? h : Math.max(h, r.heightAt(wx, wz)) + 0.1, wz, u, v, 0, width / 2, run, steep);
    }
  }
  for (let j = 0; j < path.length - 1; j++) for (let i = 0; i < AC; i++) { const a = j * (AC + 1) + i, b = a + AC + 1; idx.push(a, b, a + 1, a + 1, b, b + 1); }
  // the pool, then the mist
  const R = width * 0.8, c0 = add(x + fx * 0.5, y + 0.05, z + fz * 0.5, 0, 0, 1, 0, 0, 0), RN = 20;
  for (let i = 0; i <= RN; i++) { const a = i / RN * Math.PI * 2, u = Math.sin(a), v = Math.cos(a), px = x + fx * 0.5 + u * R, pz = z + fz * 0.5 + v * R; add(px, Math.max(y, r.heightAt(px, pz)) + 0.05, pz, u, v, 1, 0, 0, 0); }
  for (let i = 0; i < RN; i++) idx.push(c0, c0 + 1 + i, c0 + 2 + i);
  for (let k = 0; k < 7; k++) {
    const u = ((k * 0.618) % 1) * 2 - 1, f = 0.2 + ((k * 0.37) % 1) * 0.8, size = 0.5 + Math.min(1.6, top * 0.16) * (0.7 + ((k * 0.53) % 1) * 0.6);
    const px = x + fz * u * width * 0.42 + fx * f, pz = z - fx * u * width * 0.42 + fz * f, a = pos.length / 3;
    for (const [cu, cv] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) add(px, y + 0.35, pz, cu, cv, 2, size, k / 7, 0);
    idx.push(a, a + 1, a + 2, a + 2, a + 1, a + 3);
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); geo.setAttribute('aWhat', new THREE.Float32BufferAttribute(what, 4));
  geo.setIndex(idx); geo.computeBoundingSphere(); geo.boundingSphere.radius += 2;
  const W = r.waterU, uniforms = {};
  for (const k of ['uTime', 'uMapSize', 'uFow', 'uFowS', 'uEdge', 'uWave', 'uFogColor', 'uFogNear', 'uFogFar', 'uShallow', 'uMid']) uniforms[k] = W[k];   // (the water's own, so haze and time stay in step)
  const mesh = new THREE.Mesh(geo, fallsMaterial(uniforms));
  mesh.renderOrder = 1;   // (over the fish and ripples that lie on the water)
  r.world.add(mesh);
  return { mesh, height: top, dispose() { r.world?.remove(mesh); geo.dispose(); mesh.material.dispose(); } };
}
