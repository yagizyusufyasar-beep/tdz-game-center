// Aevum - the water (view only): one sheet over the whole world, all of it painted in one shader.
// What the shader knows of the land comes from water-field.js (shore distance, depth, streams), its pattern and
// colours from water-look.js, rings and wakes from water-ripples.js.
import * as THREE from 'three';
import { PAD, waterField } from './water-field.js';
import { waterLook, waveTexture } from './water-look.js';
import { Ripples, RIPPLE_SPAN } from './water-ripples.js';

const RUN = 8;   // (a stream's travel time is stored as RUN * z + w: a half float alone is too coarse for a long river)

const VERT = `
varying vec3 vWorld;
varying float vDepth;
void main(){
  vec4 wp = modelMatrix * vec4(position, 1.0);
  vWorld = wp.xyz;
  vec4 mv = viewMatrix * wp;
  vDepth = -mv.z;   // (the haze goes by view depth, like the land's fog and the far plane)
  gl_Position = projectionMatrix * mv;
}`;

// The land's own fog-of-war shade (Renderer.patchMaterial), from the same soft picture (fow-soft.js).
// Shared with the waterfall. sees = how lit, known = 0 where nothing was ever seen.
export const FOW_GLSL = `
uniform sampler2D uFow; uniform sampler2D uFowS; uniform float uMapSize; uniform float uEdge;
float fowShade(vec2 p, out float known){
  vec2 uv = p / uMapSize; float s = texture2D(uFowS, clamp(uv, 0.0, 1.0)).r;
  s = s * s * (3.0 - 2.0 * s) + (fract(sin(dot(gl_FragCoord.xy, vec2(12.9898, 78.233))) * 43758.5453) - 0.5) * 0.02 * step(0.0001, s);   // (no grain on the black of unseen places: like the ground there)
  known = smoothstep(0.0, 0.045, s);
  vec2 fo = max(-uv, uv - 1.0) * uMapSize;
  float past = max(fo.x, fo.y), rim = length(max(fo, 0.0)) + min(past, 0.0);
  if (uEdge > 0.5 && past > 0.0) {   // outside the map: daylight within a few tiles, like the land out there
    float a = 0.0;
    // (LOD 0: with plain reads Direct3D runs the whole loop in every pixel, whatever the branch says)
    if (past < 3.0) { float sp = (2.0 + past) / uMapSize; for (int k = -4; k <= 4; k++) for (int q = -4; q <= 4; q++) a += texture2DLodEXT(uFow, clamp(uv + vec2(float(k), float(q)) * sp * 0.25, 0.0, 1.0), 0.0).r; }
    a /= 81.0; s = a * a * (3.0 - 2.0 * a) * (1.0 - smoothstep(0.0, 3.0, past));
  }
  s = mix(s, 1.0, (1.0 - uEdge) * known * smoothstep(0.5, 7.0, rim));
  return mix(0.26, 1.0, s) * known * mix(1.0, 1.0 - 0.96 * smoothstep(-3.0, 10.0, rim), uEdge);
}`;

const FRAG = `
uniform float uTime; uniform float uFogNear; uniform float uFogFar; varying float vDepth;
uniform sampler2D uShore; uniform sampler2D uStream; uniform sampler2D uWave;
uniform vec4 uGrid;   // tiles before the map, texels per tile, shore texels, stream texels
uniform vec3 uSunDir; uniform vec3 uFogColor; uniform vec3 uBed; uniform vec3 uShallow; uniform vec3 uMid; uniform vec3 uDeep;
uniform vec3 uBank; uniform vec3 uSky; uniform vec3 uZenith; uniform vec2 uClear;
#ifdef RIPPLES
uniform sampler2D uRipple; uniform vec2 uRippleAt;
#endif
varying vec3 vWorld;
${FOW_GLSL}
const mat2 TURN = mat2(0.829, 0.559, -0.559, 0.829);
vec4 shoreAt(vec2 p){ return texture2D(uShore, ((p + uGrid.x) * uGrid.y + 0.5) / uGrid.z); }
// a painted line where x is 0; far away, thinner than a pixel, it pales instead of breaking into dots
float line(float x, float w, float px){ return (1.0 - smoothstep(w * 0.4, max(w, px * 1.5), abs(x))) * min(1.0, w / (px * 0.75 + 0.0001)); }
void main(){
  vec2 p = vWorld.xz;
  float known, lit = fowShade(p, known);
  if (known <= 0.0) {
    gl_FragColor = vec4(mix(vec3(0.0), uFogColor, smoothstep(uFogNear, uFogFar, vDepth)), 1.0);
    return;
  }
  float t = uTime;
  vec3 v = normalize(cameraPosition - vWorld);
  vec4 shore = shoreAt(p);
  float d = shore.r, deep = shore.g, wide = shore.b;
  vec4 st = texture2D(uStream, (p + uGrid.x + 0.5) / uGrid.w);
  float pace = length(st.xy), stream = smoothstep(0.08, 0.35, pace);

  // the surface: two layers of small waves crossing each other, a broad slow one under them
  vec4 w1 = texture2D(uWave, p / 8.5 + t * vec2(0.021, 0.013));
  vec4 w2 = texture2D(uWave, TURN * p / 11.0 + t * vec2(-0.017, 0.022));
  vec4 w3 = texture2D(uWave, TURN * p / 46.0 + t * vec2(0.0042, -0.0065));
  vec2 s2 = (w2.rg - 0.5) * TURN, s3 = (w3.rg - 0.5) * TURN;
  float open = mix(0.45, 1.0, smoothstep(2.0, 9.0, wide));
  vec2 slope = ((w1.rg - 0.5) + s2) * 0.44 * open * (1.0 - 0.45 * stream) + s3 * 0.42 * open * smoothstep(1.0, 8.0, d);
  float blot = w3.a, sink = smoothstep(0.4, 0.8, deep + (w2.a - 0.5) * 0.16);   // sink: 0 where one can wade, 1 in deep water
  #ifndef PLAIN
  vec2 fine = texture2D(uWave, p / 2.9 - t * vec2(0.031, 0.052)).rg - 0.5;   // (its mipmaps smooth it away with distance)
  slope += fine * 0.20;
  #endif

  // a stream: the pattern is laid out along the current and carried by it, stretched where the water hurries
  float froth = 0.0;
  if (stream > 0.0) {
    vec2 q = vec2(shore.a * 0.30, (st.z * ${RUN}.0 + st.w + t * 1.35) * 0.055);
    vec4 a = texture2D(uWave, q);
    vec2 along = st.xy / max(pace, 0.001);
    slope += ((a.r - 0.5) * vec2(-along.y, along.x) * 0.9 + (a.g - 0.5) * along * 0.35) * stream;
    // a few slim streaks along the current, as wide everywhere (in tiles) however flat the pattern. Strong over deep
    // water, faint over a ford, so the soldiers in it can be seen
    float middle = (0.30 + 0.70 * sink) * smoothstep(0.25, 0.7, d / (abs(shore.a) + max(d, 0.01))) * smoothstep(0.70, 0.88, w2.a);
    if (middle > 0.0) {
      float steep = max(abs(texture2D(uWave, q + vec2(0.02, 0.0)).a - a.a) * 15.0, 0.2);
      froth = stream * middle * line((a.a - 0.5) / steep, 0.05, vDepth * 0.0009) * 0.5;
    }
  }
  float wake = 0.0;
  #ifdef RIPPLES
  vec2 off = abs(p - uRippleAt);
  float near = 1.0 - smoothstep(${(RIPPLE_SPAN / 2 - 8).toFixed(1)}, ${(RIPPLE_SPAN / 2 - 2).toFixed(1)}, max(off.x, off.y));
  if (near > 0.0) { vec4 r = texture2D(uRipple, p / ${RIPPLE_SPAN.toFixed(1)} + ${(0.5 / 128).toFixed(6)}); slope += (r.rg - 0.502) * 1.5 * near; wake = r.b * near; }
  #endif
  vec3 n = normalize(vec3(-slope.x, 1.0, -slope.y));

  // the water itself: pale and clear over a sunlit bed wherever one can wade, deep water turquoise, then blue
  float wob = (blot - 0.5) * 2.0, slim = (1.0 - open) * 1.82;   // slim: 1 on narrow water
  float dd = max(d, 0.0); dd = mix(min(dd, 1.3), max(dd * (1.0 + 1.5 * slim), 2.4 + 2.2 * slim), sink);
  float murk = 1.0 - exp(-(dd * (0.75 + 1.1 * stream) + deep * 0.9) / uClear.x);
  float web = 0.0, sunny = max(exp(-dd * 0.36) * (1.0 - uClear.y * 1.6) * smoothstep(0.0, 0.5, dd) * (0.4 + 0.6 * sink) - 0.003, 0.0);
  if (sunny > 0.0) {   // (no light reaches the bed of the open sea)
    vec2 b = p - v.xz * deep * 0.5 + slope * 0.5;
    #ifdef PLAIN
    web = texture2D(uWave, b / 5.0 + t * 0.02).b * 0.5;
    #else
    web = min(texture2D(uWave, b / 5.2 + t * vec2(0.023, 0.016)).b, texture2D(uWave, TURN * b / 6.1 - t * vec2(0.019, 0.024)).b) * 1.35;
    #endif
  }
  vec3 bed = uBed * (0.74 + 0.34 * w2.a);
  vec3 col = mix(bed, uShallow, uClear.y + (1.0 - uClear.y) * clamp(murk, 0.0, 1.0));
  col = mix(col, uMid, 0.92 * smoothstep(1.6, 6.5, dd + wob * 0.8));
  col = mix(col, uDeep, smoothstep(5.5, 15.0, dd + wob * 2.2));
  col = mix(col, mix(uShallow, uMid, 0.42 + 0.16 * wob) * 0.86, (1.0 - sink) * 0.80 * smoothstep(0.25, 1.15, dd));   // a ford is still a river: full turquoise in its middle, pale at the banks
  col += web * sunny * (1.0 - 0.4 * stream) * vec3(0.46, 0.50, 0.34);
  float alpha = mix(0.74, 0.97, smoothstep(0.0, 1.9, dd + deep * 0.6));

  // light on the waves: the sunny side of each a little brighter, broad patches of calm and breeze
  float side = dot(slope, uSunDir.xz);
  col *= 1.0 - side * 0.80 + (blot - 0.5) * 0.14 * open;
  col += uShallow * 0.09 * smoothstep(0.12, 0.42, -side) * open;

  // the sky, and the shore standing on its head in front of it
  float nv = clamp(dot(n, v), 0.0, 1.0), fres = 0.03 + 0.8 * pow(1.0 - mix(nv, v.y, 0.4), 3.0);
  vec3 r = reflect(-v, n);
  vec3 sky = mix(uSky, uZenith, clamp(r.y * 1.25, 0.0, 1.0));
  sky = mix(sky, vec3(1.0, 0.98, 0.92), 0.3 * smoothstep(0.55, 0.9, blot));
  col = mix(col, sky, clamp(fres, 0.0, 0.85));
  #ifndef PLAIN
  if (d < 5.0) {   // (the mirrored spot is at most 4.2 tiles away: further out it is never land)
    float land = texture2DLodEXT(uShore, ((p + r.xz / max(r.y, 0.3) * 1.25 + uGrid.x) * uGrid.y + 0.5) / uGrid.z, 0.0).r;
    col = mix(col, uBank, smoothstep(0.35, -0.55, land) * (0.26 + 0.5 * fres) * smoothstep(0.0, 0.5, dd));
  }
  #endif

  // the sun: a soft path, and sparks on the smallest crests (the pattern's mipmaps put them out far away)
  vec3 hv = normalize(uSunDir + v + vec3(0.0, 1.1, 0.0));
  float glow = max(dot(n, hv), 0.0);
  col += vec3(1.0, 0.95, 0.80) * pow(glow, 42.0) * 0.12 * open;
  #ifndef PLAIN
  vec2 tip = slope * 1.4 + fine * 1.5;
  col += vec3(0.5, 0.48, 0.42) * smoothstep(0.991, 0.999, dot(normalize(vec3(-tip.x, 1.0, -tip.y)), hv)) * smoothstep(0.5, 0.9, w1.a) * open * mix(1.0, 0.35, smoothstep(45.0, 100.0, vDepth));
  #endif

  // foam: a lip where the water laps the shore, on open water a few broken lines that roll in and die there
  float surf = smoothstep(3.0, 9.0, wide) * (1.0 - stream);
  float lap = 0.5 + 0.5 * sin(t * 0.85 + blot * 9.0 + p.x * 0.11 - p.y * 0.07);
  float ragged = (w1.a - 0.5) * 0.26 + (w2.a - 0.5) * 0.20;
  float lip = 1.0 - smoothstep(-0.05, 0.07, d - (0.09 + 0.34 * lap * surf) - ragged * (0.4 + 0.8 * surf));
  float foam = lip * mix(0.6 * smoothstep(0.42, 0.62, w2.a), 0.92, surf);   // (broken on small water, whole where the sea rolls in)
  if (surf > 0.0) {
    float roll = d / 2.1 + t * 0.13 + (blot - 0.5) * 2.4 + (w1.a - 0.5) * 0.18;
    float roller = line(fract(roll) - 0.5, 0.055 + 0.075 * exp(-dd * 0.6), vDepth * 0.0006);
    foam = max(foam, roller * smoothstep(0.34, 0.58, w2.a) * smoothstep(5.2, 1.6, d) * smoothstep(0.1, 0.5, d) * surf * 0.85);
  }
  foam = max(foam, froth);
  foam = max(foam, smoothstep(0.12, 0.75, wake + (w1.a - 0.5) * 0.35 * step(0.02, wake)) * 0.8);
  col = mix(col, vec3(0.93, 0.98, 0.97), clamp(foam, 0.0, 1.0));
  alpha = max(alpha, foam * 0.95);
  // the last hand's breadth of water thins out over the wet ground
  alpha *= smoothstep(-0.12, 0.10, d + ragged * 0.3);

  #ifdef ICE
  // frozen edges: a broken shelf along still shores, floes a little further out
  vec4 plate = texture2D(uWave, p / 13.0), rime = texture2D(uWave, TURN * p / 27.0);
  float still = 1.0 - 0.8 * stream;
  float reach = (0.25 + 1.1 * rime.a) * still, crack = smoothstep(0.25, 0.75, plate.b);
  float shelf = (1.0 - smoothstep(-0.04, 0.04, d - reach + plate.b * 0.35));
  float floe = smoothstep(0.70, 0.73, plate.a - plate.b * 0.25) * (1.0 - smoothstep(reach + 1.2, reach + 2.4, d)) * still;
  float ice = max(shelf, floe);
  vec3 frost = mix(vec3(0.36, 0.58, 0.70), vec3(0.62, 0.76, 0.82), smoothstep(1.0, 0.1, d + (rime.a - 0.5))) * (1.0 - 0.15 * plate.a);
  frost = mix(frost, vec3(0.16, 0.42, 0.56), crack * 0.55 * shelf);
  col = mix(col, frost, ice * 0.93);
  alpha = mix(alpha, 0.95, ice * smoothstep(-0.12, 0.05, d));
  #endif

  gl_FragColor = vec4(col, clamp(alpha + fres * 0.15 * smoothstep(0.0, 0.4, d), 0.0, 1.0));
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
  // fog of war and then the distance haze, in output colours like the land's (three applies its fog after tone mapping)
  gl_FragColor.rgb *= lit;
  gl_FragColor.rgb = mix(gl_FragColor.rgb, uFogColor, smoothstep(uFogNear, uFogFar, vDepth));
}`;

function halfTexture(data, w) {
  const h = new Uint16Array(data.length);
  for (let i = 0; i < data.length; i++) h[i] = THREE.DataUtils.toHalfFloat(data[i]);
  const t = new THREE.DataTexture(h, w, w, THREE.RGBAFormat, THREE.HalfFloatType);
  t.magFilter = t.minFilter = THREE.LinearFilter; t.needsUpdate = true;
  return t;
}

// is the water at or beside a tile the sea (or a lake with surf)? flora.js keeps lily pads and cattails off it
const seaTest = (sea, W) => (x, z) => { const i = (z + PAD) * W + x + PAD; return !!(sea[i] || sea[i + 1] || sea[i + W] || sea[i + W + 1] || sea[i - 1] || sea[i + 2] || sea[i - W] || sea[i + 2 * W]); };

/** builds the water of r.game's map into r.world; sets r.water, r.waterU and r.depthTex (freed with the world) */
export function* buildWater(r, field) {
  const N = r.N, look = waterLook(r.climateKey), f = field || (yield* waterField(r.game.map, r._heights || r.game.map.heights));
  yield;
  // shore: distance, depth, width of the water around, tiles off the middle of the stream
  const a = new Float32Array(f.SW * f.SW * 4), b = new Float32Array(f.W * f.W * 4);
  for (let z = 0; z < f.SW; z++) for (let x = 0; x < f.SW; x++) {
    const i = z * f.SW + x, xi = Math.min(f.W - 2, (x / f.S) | 0), zi = Math.min(f.W - 2, (z / f.S) | 0), u = x / f.S - xi, w = z / f.S - zi, j = zi * f.W + xi;
    const at = (g) => (g[j] * (1 - u) + g[j + 1] * u) * (1 - w) + (g[j + f.W] * (1 - u) + g[j + f.W + 1] * u) * w;
    a[i * 4] = f.D[i]; a[i * 4 + 1] = f.deep[i]; a[i * 4 + 2] = at(f.wide); a[i * 4 + 3] = at(f.lat);
  }
  r.seaAt = seaTest(f.sea, f.W);
  yield;
  for (let i = 0; i < f.W * f.W; i++) {
    const whole = Math.floor(f.run[i] / RUN);
    b[i * 4] = f.flow[i * 2]; b[i * 4 + 1] = f.flow[i * 2 + 1]; b[i * 4 + 2] = whole; b[i * 4 + 3] = f.run[i] - whole * RUN;
  }
  const shore = (r.depthTex = halfTexture(a, f.SW)); yield;
  const stream = halfTexture(b, f.W), wave = yield* waveTexture(), ripples = new Ripples();
  yield;
  const C = (h) => ({ value: new THREE.Color(h) });
  r.waterU = {
    uTime: r.shared.uTime, uMapSize: r.shared.uMapSize, uFow: r.shared.uFow, uFowS: r.shared.uFowS, uEdge: r.shared.uEdge,
    uShore: { value: shore }, uStream: { value: stream }, uWave: { value: wave }, uGrid: { value: new THREE.Vector4(PAD, f.S, f.SW, f.W) },
    uRipple: { value: ripples.tex }, uRippleAt: { value: ripples.centre },
    uSunDir: { value: r.sunDir }, uFogColor: { value: r._fogOut.clone() }, uFogNear: { value: r._fogNear }, uFogFar: { value: r._fogFar },
    uBed: C(look.bed), uShallow: C(look.shallow), uMid: C(look.mid), uDeep: C(look.deep), uBank: C(look.bank),
    uSky: r.skyU.uHorizon, uZenith: r.skyU.uZenith, uClear: { value: new THREE.Vector2(look.clear, look.milk) },
  };
  const mat = new THREE.ShaderMaterial({ uniforms: r.waterU, vertexShader: VERT, fragmentShader: look.foam ? FRAG.replace('vec3(0.93, 0.98, 0.97)', look.foam).replace('vec3(0.46, 0.50, 0.34)', look.web) : FRAG, transparent: true, depthWrite: false });
  const plain = () => r.quality === 'low';
  const setup = () => { mat.defines = {}; if (look.ice) mat.defines.ICE = 1; if (plain()) mat.defines.PLAIN = 1; else mat.defines.RIPPLES = 1; };
  setup();
  mat.addEventListener('dispose', () => { stream.dispose(); wave.dispose(); ripples.dispose(); });
  const w = (r.water = new THREE.Mesh(new THREE.PlaneGeometry(N + 600, N + 600).rotateX(-Math.PI / 2), mat));
  w.position.set(N / 2, 0, N / 2);
  w.renderOrder = -1;   // (before everything else see-through: fish rings, foam and mist lie on it)
  let last = r.time;
  w.onBeforeRender = () => {
    const dt = r.time - last; last = r.time;
    if (!!mat.defines.PLAIN !== plain()) { setup(); mat.needsUpdate = true; }
    if (dt > 0 && !mat.defines.PLAIN) ripples.update(r, dt);
  };
  r.world.add(w);
}
