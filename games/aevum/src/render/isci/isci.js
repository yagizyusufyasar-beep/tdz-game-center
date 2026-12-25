// The workers of the five ages in the picked style, "painterly angular": bodies from Tripo (tools/tripo-worker.mjs), all on one skeleton, so
// every clip here fits every age. The tools come with the bronze age file.
import * as THREE from 'three';
import { bodyFile, paint, bumps } from './dosya.js';
const V3 = THREE.Vector3, PI2 = Math.PI * 2, FILES = ['cag0', 'tripo', 'cag2', 'cag3', 'cag4'];
const BONES = {"hips":[null,0.0035,0.9944,0.0035],"spine":["hips",0.0035,1.0858,0.0105],"chest":["spine",0.0035,1.2123,0.0035],"head":["chest",0.0035,1.5286,-0.0035],"armL":["chest",0.2003,1.4512,-0.0246],"foreL":["armL",0.3338,1.1772,-0.0176],"handL":["foreL",0.4434,0.9765,0.0243],"thighL":["hips",0.1089,1.0015,0.0035],"shinL":["thighL",0.1652,0.5657,0.0176],"footL":["shinL",0.2284,0.1,-0.0527],"armR":["chest",-0.1933,1.4512,-0.0246],"foreR":["armR",-0.3268,1.1772,-0.0176],"handR":["foreR",-0.4528,0.9484,0.0314],"thighR":["hips",-0.1019,1.0015,0.0035],"shinR":["thighR",-0.1581,0.5657,0.0176],"footR":["shinR",-0.2214,0.1,-0.0527]};   // (the same in every worker file)
// filled by loadWorker(age); the tools lie in the bronze age file, so that one always comes first
export const AGES = [], TEXTURES = [], SURFACES = []; const MATS = [], waits = [];
function fetchAge(a) {
  return waits[a] ||= (async () => { const n = 'worker-' + FILES[a], [d, t, s] = await Promise.all([bodyFile(n), paint(n), bumps(n)]); TEXTURES[a] = t; SURFACES[a] = s; MATS[a] = paintMaterial(t, s); AGES[a] = d; return { map: t, nor: s }; })().catch((err) => { delete waits[a]; throw err; });
}
export async function loadWorker(age) { const one = fetchAge(1), own = fetchAge(age); own.catch(() => {}); await one; return own; }
// the team colour dyes only the grey cloth: worn spots and trims painted on it keep their own colour
// a dyed old cloth: dark team colours lose some purity, light ones (yellow, orange, cyan) keep it, or they would look like leather
export const PUREDYE = 'vec3 dyePure(vec3 c) { float y = dot(c, vec3(.3, .59, .11)), h = max(c.r, max(c.g, c.b)) + 1e-4; return mix(vec3(y), c, mix(.9, .95, smoothstep(.42, .72, y / h))) * mix(1.06, 1.25, smoothstep(.42, .72, y / h)); }\n', DYE = 'float dMask = (1. - sampledDiffuseColor.a) * 2.; vec3 dye = dyePure(vColor); diffuseColor.rgb *= mix(vec3(1.), dye, clamp(dMask, 0., 1.)); diffuseColor.a = 1.;', RIM = 'float rim = pow(1. - saturate(dot(normalize(vViewPosition), normal)), 3.); outgoingLight += diffuseColor.rgb * vec3(1., .9, .76) * rim * .12 * saturate(normal.y * .6 + .5);\n#include <opaque_fragment>',
  // red, green: dents (normal map); blue: shine of metal
  SKIN = 'vec4 sT = texture2D(normalMap, vNormalMapUv); vec3 sN = vec3(sT.xy * 2. - 1., 0.); sN.z = sqrt(max(0., 1. - dot(sN, sN))); sN.xy *= normalScale; normal = normalize(tbn * sN); roughnessFactor = mix(.95, .6, sT.b); metalnessFactor = sT.b * .2;', WHITE = 6 / 2048;
// The units' own soft light: the sun reaches round the body and shade on it stays light, so no half of a figure falls into the dark. Only units use it; the village keeps its light
const C = THREE.ShaderChunk, swap = (s, a, b) => { if (!s.includes(a)) console.warn('[units] soft light: three.js changed', a.slice(0, 40)); return s.replace(a, b); };
const SOFTSUN = swap(swap(C.lights_physical_pars_fragment, 'reflectedLight.directSpecular += irradiance * BRDF_GGX(', 'reflectedLight.directSpecular += saturate( dot( geometryNormal, directLight.direction ) ) * directLight.color * BRDF_GGX('), 'float dotNL = saturate( dot( geometryNormal, directLight.direction ) );', 'float dotNL = saturate( ( dot( geometryNormal, directLight.direction ) + .3 ) / 1.3 );');
// The land around him colours a figure: warm light from the ground on his lower sides, the sky's on his shoulders, and dark land dims him a little
const AIR = `
#if NUM_HEMI_LIGHTS > 0
 { const vec3 Y = vec3(.2126, .7152, .0722); vec3 gr = hemisphereLights[0].groundColor, sk = hemisphereLights[0].skyColor; float gl = dot(gr, Y), up = inverseTransformDirection(normal, viewMatrix).y * .5 + .5;
  outgoingLight *= mix(vec3(1.), mix(gr / gl, sk / dot(sk, Y), smoothstep(.35, 1., up) * .5) * clamp(gl / .636, .62, 1.), .9); }
#endif
`;
const SOFTSHADE = swap(C.lights_fragment_begin, 'directLight.color *= ( directLight.visible && receiveShadow ) ? getShadow( directionalShadowMap[ i ], directionalLightShadow.shadowMapSize, directionalLightShadow.shadowBias, directionalLightShadow.shadowRadius, vDirectionalShadowCoord[ i ] ) : 1.0;', 'directLight.color *= ( directLight.visible && receiveShadow ) ? mix( .25, 1., getShadow( directionalShadowMap[ i ], directionalLightShadow.shadowMapSize, directionalLightShadow.shadowBias, directionalLightShadow.shadowRadius, vDirectionalShadowCoord[ i ] ) ) : 1.0;');
export const softLight = (f) => f.replace('#include <opaque_fragment>', AIR + '#include <opaque_fragment>').replace('#include <lights_physical_pars_fragment>', SOFTSUN).replace('#include <lights_fragment_begin>', SOFTSHADE);
const _a = new V3(), _b = new V3(), _q = new THREE.Quaternion(), _q2 = new THREE.Quaternion(), _m = new THREE.Matrix4();
const PACKED = { i1: Int8Array, u1: Uint8Array, i2: Int16Array, u2: Uint16Array, u4: Uint32Array };   // (tools/sikistir.mjs)
export function geometry(name, tint, data = AGES[1]) {
  const { groups, bin } = data, rd = (T, [o, n, k, f]) => k ? T.from(new PACKED[k](bin, o, n), f === 1 ? undefined : (x) => x * f) : new T(bin, o, n), g = groups[name], G = new THREE.BufferGeometry(), m = rd(Float32Array, g.m), c = new Float32Array(m.length * 3).fill(1);
  for (let i = 0; i < m.length; i++) if (m[i]) { c[i * 3] = tint.r; c[i * 3 + 1] = tint.g; c[i * 3 + 2] = tint.b; }
  if (g.c) { const s = rd(Float32Array, g.c); for (let i = 0; i < m.length; i++) for (let k = 0; k < 3; k++) c[i * 3 + k] = s[i * 3 + k] * (1 + ([tint.r, tint.g, tint.b][k] * (tint.r + tint.g + tint.b === 3 ? 1 : 1.3) - 1) * m[i]); }   // seen from far away: painted corners, no texture
  const A = (k, a, n) => G.setAttribute(k, new THREE.BufferAttribute(a, n)); A('position', rd(Float32Array, g.p), 3); A('normal', rd(Float32Array, g.n), 3); if (g.u) A('uv', rd(Float32Array, g.u), 2); A('color', c, 3); A('aTeam', m, 1);
  if (g.si) { A('skinIndex', rd(Uint16Array, g.si), 4); A('skinWeight', rd(Float32Array, g.sw), 4); } G.setIndex(new THREE.BufferAttribute(rd(Uint32Array, g.i), 1)); return G;
}
export const paintMaterial = (map, nor) => { const MAT = new THREE.MeshStandardMaterial({ map, vertexColors: true, roughness: .92, metalness: 0, ...(nor ? { normalMap: nor, normalScale: new THREE.Vector2(.5, -.5) } : {}) });
// a soft warm rim, so the figure keeps a painted edge against the grass
MAT.onBeforeCompile = (s) => { s.fragmentShader = PUREDYE + softLight(s.fragmentShader).replace('#include <color_fragment>', DYE).replace('#include <opaque_fragment>', RIM); if (nor) s.fragmentShader = s.fragmentShader.replace('#include <normal_fragment_maps>', SKIN); }; return MAT; };
export const FARMAT = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: .92, metalness: 0 });
const len = (a, b) => new V3(...BONES[a].slice(1)).distanceTo(new V3(...BONES[b].slice(1)));
const L1 = len('armL', 'foreL'), L2 = len('foreL', 'handL'), TH = len('thighL', 'shinL'), SH = len('shinL', 'footL'), GRIP = .071;
const basis = (y, z) => { y = y.clone().normalize(); z = z.clone().addScaledVector(y, -z.dot(y)).normalize(); return new THREE.Quaternion().setFromRotationMatrix(_m.makeBasis(new V3().crossVectors(y, z), y, z)); };
const rest = (a, b) => basis(new V3(...BONES[a].slice(1)).sub(new V3(...BONES[b].slice(1))), new V3(0, 0, 1)).invert();   // limbs hang at a slant in the bind pose

// every clip: seconds of one full period, baked frames, whether it repeats. Gaits also have stride: metres walked in one period
export const CLIPS = { idle: { T: 24, n: 720 }, walk: { T: 1 / 1.75, n: 48, stride: 2.1 }, stroll: { T: 1, n: 48, stride: 1.25 }, carry: { T: 1 / 1.85, n: 48, stride: 1.95 }, haul: { T: 1 / 1.9, n: 48, stride: 1.9 }, chop: { T: 4, n: 288 }, mine: { T: 4, n: 288 }, farm: { T: 6.4, n: 320 }, build: { T: 4, n: 288 }, forage: { T: 2.4, n: 96 }, attack: { T: 1.1, n: 80 }, hold: { T: 24, n: 480 }, holdlogs: { T: 24, n: 480 }, die: { T: 1.2, n: 48, once: true } };

// a woven basket with a heap of what was gathered (origin: the middle of its floor)
const HEAP = { food: ['#b3262e', '#d8453a', '#8d1f3a', '#7fa046'], gold: ['#ffc83a', '#f0a81e', '#ffdc6e', '#d98f12'], stone: ['#a9adb0', '#8d9296', '#c1c4c4', '#777c80'] };
export function basketGeometry(kind, far = false) {
  const P = [], C = [], c = new THREE.Color(); let sd = 7; const rnd = () => (sd = sd * 16807 % 2147483647) / 2147483647;
  const tri = (a, b, d, col) => { for (const v of [a, b, d]) { P.push(v.x, v.y, v.z); C.push(col.r, col.g, col.b); } }, quad = (a, b, d, e, col) => { tri(a, b, d, col); tri(a, d, e, col); };
  const N = far ? 7 : 14, H = far ? 1 : 5, at = (i, j) => { const a = i / N * PI2, r = .125 + .055 * (j / H) ** .7 + ((i + j) % 2 ? .005 : -.003); return new V3(Math.cos(a) * r, j / H * .19, Math.sin(a) * r); };
  for (let j = 0; j < H; j++) for (let i = 0; i < N; i++) quad(at(i, j), at(i, j + 1), at(i + 1, j + 1), at(i + 1, j), c.set((i + j) % 2 ? '#a9783f' : '#8a5d2e').multiplyScalar(.62 + .38 * j / H));
  for (let i = 0; i < N; i++) { const ring = (i, r, y) => new V3(Math.cos(i / N * PI2) * r, y, Math.sin(i / N * PI2) * r); c.set('#c08d4e'); quad(ring(i, .176, .18), ring(i, .196, .2), ring(i + 1, .196, .2), ring(i + 1, .176, .18), c); quad(ring(i, .196, .2), ring(i, .162, .206), ring(i + 1, .162, .206), ring(i + 1, .196, .2), c); }
  const big = far ? .075 : kind === 'food' ? .036 : .052, m = far ? 5 : kind === 'food' ? 30 : 15;
  for (let i = 0; i < m; i++) { const g = new THREE.IcosahedronGeometry(1, kind === 'food' && !far ? 1 : 0), p = g.attributes.position, f = Math.sqrt((i + .5) / m), a = i * 2.4, r = big * (.85 + rnd() * .5), q = new THREE.Quaternion().setFromEuler(new THREE.Euler(rnd() * 6, rnd() * 6, 0)), o = new V3(Math.cos(a) * f * .135, .185 + (1 - f * f) * .085, Math.sin(a) * f * .135), s = new V3(1, .75 + rnd() * .3, .85 + rnd() * .3); c.set(HEAP[kind][i % 4]); const v = [0, 1, 2].map(() => new V3()), hc = new THREE.Color();
    for (let k = 0; k < p.count; k += 3) { v.forEach((w, n) => w.fromBufferAttribute(p, k + n).multiply(s).applyQuaternion(q)); const up = v[0].y + v[1].y + v[2].y; hc.copy(c).multiplyScalar(.82 + up * .09); tri(...v.map(w => w.clone().multiplyScalar(r).add(o)), hc); } }
  const G = new THREE.BufferGeometry(); G.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); G.setAttribute('color', new THREE.Float32BufferAttribute(C, 3)); G.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array(P.length / 3 * 2).map((_, i) => i % 2 ? WHITE : .5 + WHITE / 2), 2)); G.setIndex([...Array(P.length / 3).keys()]); G.computeVertexNormals(); return G;
}

// The shared rig kit: two-bone reach for the arms, a tool in the hands, planted feet, smooth curves and one step cycle.
// Every figure on this skeleton (workers and soldiers of all ages) is posed with it.
export function rigKit(root, B, tools) {
  const RA = { L: rest('armL', 'foreL'), R: rest('armR', 'foreR') }, RF = { L: rest('foreL', 'handL'), R: rest('foreR', 'handR') }, RH = RF; let err = 0, lerr = 0;
  const setWorld = (o, q) => o.quaternion.copy(o.parent.getWorldQuaternion(_q2).invert().multiply(q)), at = (o) => root.worldToLocal(o.getWorldPosition(new V3()));
  // two-bone reach: the wrist goes to t (figure space), the elbow leans towards pole; the fist closes round dir. Returns the forearm's direction
  function reach(k, t, pole, dir, trial) {
    const A = B['arm' + k], F = B['fore' + k], Hd = B['hand' + k];
    const S = at(A), d = new V3().subVectors(t, S); if (!trial) err = Math.max(err, d.length() / (L1 + L2));
    const L = Math.min(d.length(), (L1 + L2) * .995), u = d.normalize(), ca = (L1 ** 2 + L * L - L2 ** 2) / (2 * L1 * L), p = pole.clone().addScaledVector(u, -pole.dot(u)).normalize();
    const E = S.clone().addScaledVector(u, L1 * ca).addScaledVector(p, L1 * Math.sqrt(Math.max(0, 1 - ca * ca))), W = S.clone().addScaledVector(u, L), fwd = p.clone().negate();
    // Trial grips only need the forearm vector. Commit the final solve once.
    if (trial) return E.sub(W);
    const rq = root.getWorldQuaternion(new THREE.Quaternion());
    const aim = (o, from, to, r) => { setWorld(o, basis(new V3().subVectors(from, to), fwd).multiply(r).premultiply(rq)); o.updateWorldMatrix(false, false); };
    aim(A, S, E, RA[k]);
    // At tight bends the elbow pole can line up with the forearm. Rotate
    // within the bend plane instead of letting its projection flip by pi.
    fwd.copy(p).multiplyScalar(L1 * ca - L).addScaledVector(u, -L1 * Math.sqrt(Math.max(0, 1 - ca * ca)));
    aim(F, E, W, RF[k]); if (!dir) Hd.quaternion.identity();
    if (dir) { const z = dir.clone().normalize(), y = new V3().subVectors(E, W).addScaledVector(z, -new V3().subVectors(E, W).dot(z)); setWorld(Hd, basis(y, z).multiply(RH[k]).premultiply(rq)); }
    return new V3().subVectors(E, W);
  }
  // a tool held at p (its butt) pointing along dir; each hand closes round it so many metres up the handle
  function hold(name, p, dir, grips, poles, roll = 0) {
    const z = dir.clone().normalize(), x = new V3(1, 0, 0).addScaledVector(z, -z.x).normalize(), t = tools[name]; t.visible = true; t.position.copy(p); t.quaternion.setFromRotationMatrix(_m.makeBasis(x, new V3().crossVectors(z, x), z)); t.rotateZ(roll);
    for (const k in grips) { const g = p.clone().addScaledVector(z, grips[k]); let back = at(B['arm' + k]).sub(g); for (let i = 0; i < 4; i++) { back.addScaledVector(z, -back.dot(z)).normalize(); back = reach(k, g.clone().addScaledVector(back, GRIP), poles[k], z, i < 3); } }
  }
  // a shield on the forearm (or a bow): the fist is at p, +z of the piece looks along out, its +y along up; the elbow leans towards pole
  function wear(k, name, p, out, up, pole) {
    const z = out.clone().normalize(), t = tools[name], y = up.clone().addScaledVector(z, -up.dot(z)).normalize(); t.visible = true; t.position.copy(p); t.quaternion.setFromRotationMatrix(_m.makeBasis(new V3().crossVectors(y, z), y, z));
    let back = at(B['arm' + k]).sub(p); for (let i = 0; i < 4; i++) { back.addScaledVector(y, -back.dot(y)).normalize(); back = reach(k, p.clone().addScaledVector(back, GRIP), pole, y, i < 3); }
  }
  // a loose piece (arrow, ramrod, dropped weapon): placed only, no hand follows it
  function put(name, p, dir, up = new V3(0, 1, 0)) { const z = dir.clone().normalize(), y = up.clone().addScaledVector(z, -up.dot(z)); if (y.lengthSq() < 1e-6) y.set(0, 0, 1).addScaledVector(z, -z.z); y.normalize(); const t = tools[name]; t.visible = true; t.position.copy(p); t.quaternion.setFromRotationMatrix(_m.makeBasis(new V3().crossVectors(y, z), y, z)); return t; }
  // ---- legs: the feet are placed in the world and the legs follow (two-bone IK), so a planted foot never slides ----
  const FT = { L: rest('thighL', 'shinL'), R: rest('thighR', 'shinR') }, FS = { L: rest('shinL', 'footL'), R: rest('shinR', 'footR') }, SOLE = .1, BALL = .13, HEEL = .05;
  function plant(k, x, y, z, pitch = 0, yaw = 0, ankleTarget = false, kneeUp = 0) {   // (x, z): the flat foot's ankle; y: height above the ground; pitch > 0 rolls onto the ball, < 0 onto the heel
    const s = k === 'L' ? 1 : -1, b = pitch > 0 ? -BALL : HEEL, c = Math.cos(pitch), n = Math.sin(pitch), fz = SOLE * n + b * c - b, sy = Math.sin(yaw * s), cy = Math.cos(yaw * s);
    const T = B['thigh' + k], K = B['shin' + k], F = B['foot' + k], rq = root.getWorldQuaternion(new THREE.Quaternion()); T.updateWorldMatrix(true, false);
    const S = at(T), W = ankleTarget ? new V3(x, y, z) : new V3(x + sy * fz, y + SOLE * c - b * n, z + cy * fz), d = W.clone().sub(S); lerr = Math.max(lerr, d.length() / (TH + SH));
    const L = Math.min(d.length(), (TH + SH) * .998), u = d.normalize(), ca = (TH ** 2 + L * L - SH ** 2) / (2 * TH * L), p = new V3(s * .12 + sy * .6, kneeUp, 1); p.addScaledVector(u, -p.dot(u)).normalize();
    const E = S.clone().addScaledVector(u, TH * ca).addScaledVector(p, TH * Math.sqrt(Math.max(0, 1 - ca * ca))), A = S.clone().addScaledVector(u, L);
    setWorld(T, basis(new V3().subVectors(S, E), p).multiply(FT[k]).premultiply(rq)); T.updateWorldMatrix(false, false); setWorld(K, basis(new V3().subVectors(E, A), p).multiply(FS[k]).premultiply(rq)); K.updateWorldMatrix(false, false);
    setWorld(F, new THREE.Quaternion().setFromEuler(new THREE.Euler(pitch, yaw * s, 0, 'YXZ')).premultiply(rq));
  }
  const ss = (a, b, x) => { x = THREE.MathUtils.clamp((x - a) / (b - a), 0, 1); return x * x * (3 - 2 * x); };
  // smooth curve through rows [time, ...values]. loop = period: the first row is the blow: values arrive there fast and stop dead
  function curve(R, u, loop) {
    const n = R.length; if (loop) u = ((u % loop) + loop) % loop; else u = THREE.MathUtils.clamp(u, R[0][0], R[n - 1][0]);
    let i = n - 1; while (i > 0 && R[i][0] > u) i--; if (!loop && i === n - 1) i = n - 2;
    const row = (j) => { const w = Math.floor(j / n); return loop ? [R[j - w * n], w * loop] : [R[THREE.MathUtils.clamp(j, 0, n - 1)], 0]; }, [a, ta] = row(i), [b, tb] = row(i + 1), [o, to] = row(i - 1), [e, te] = row(i + 2);
    const h = b[0] + tb - a[0] - ta, x = (u - a[0] - ta) / h, out = [];
    for (let c = 1; c < a.length; c++) {
      const s = (b[c] - a[c]) / h, sl = (P, tp, N, tn) => { const w = N[0] + tn - P[0] - tp; return w > 0 ? (N[c] - P[c]) / w : 0; };
      const m0 = loop && i === 0 ? 0 : sl(o, to, b, tb), m1 = loop && i === n - 1 ? s * 1.7 : sl(a, ta, e, te);
      out.push(a[c] * (1 + 2 * x) * (1 - x) ** 2 + m0 * h * x * (1 - x) ** 2 + b[c] * x * x * (3 - 2 * x) + m1 * h * x * x * (x - 1));
    }
    return out;
  }
  const cb = new V3(...BONES.chest.slice(1)), inChest = (x, y, z) => root.worldToLocal(B.chest.localToWorld(new V3(x, y, z).sub(cb))), chestDir = (x, y, z) => { const o = inChest(0, 0, 0); return inChest(x, y, z).sub(o); };
  const sync = () => root.updateWorldMatrix(true, true), hipsAt = (x, y, z) => B.hips.position.set(x, BONES.hips[2] + y, z);
  // Absolute (figure-space) motion, independent of bind-pose limb splay.
  function sample(rows, phase) {
    const u = phase * rows.length, i = Math.floor(u), a = rows[i % rows.length], b = rows[(i + 1) % rows.length];
    return a.map((x, j) => x + (b[j] - x) * (u - i));
  }
  function swing(k, row, walk, gain) {
    const sign = k === 'L' ? 1 : -1;
    const aim = (bone, rest, pitch, spread) => {
      const y = new V3(-sign * Math.sin(spread), Math.cos(pitch) * Math.cos(spread), -Math.sin(pitch) * Math.cos(spread));
      const z = new V3(0, Math.sin(pitch), Math.cos(pitch));
      setWorld(bone, basis(y, z).multiply(rest).premultiply(root.getWorldQuaternion(new THREE.Quaternion())));
    };
    // Bring the sprinter's high elbows closer to the ribs and keep the hand
    // inside the elbow on the way up, retaining the recorded bend and lag.
    const a = walk ? row[14] : -.24 + gain * (row[14] + .55);
    const b = walk ? row[16] : a + .55 + .53 * (row[16] - row[14] - .55);
    aim(B['arm' + k], RA[k], a, walk ? row[15] * .65 : .14 + .32 * row[15]);
    aim(B['fore' + k], RF[k], b, walk ? row[17] * .45 : -.09 + .32 * row[17]);
    B['hand' + k].rotation.x = walk ? -.04 : -.09;
  }
  function gait(p, o, upper) {
    const walk = o.stroll, rows = walk ? WALK : RUN, left = sample(rows, p), right = sample(rows, (p + .5) % 1);
    const gain = o.gain ?? .76, lean = o.lean, yaw = o.twist / (walk ? .025 : .151);
    const bob = (left[1] - (walk ? .934 : .839)) * o.bob / (walk ? .016 : .028);
    hipsAt(left[0], bob - o.drop, 0);
    // Re-centre the recorded world pitch for an upright jog. Keep the
    // original phase difference between pelvis, shoulders and gaze.
    const turn = (bone, i, pitch, twist, roll) => setWorld(bone, new THREE.Quaternion()
      .setFromEuler(new THREE.Euler(pitch + left[i], left[i + 1] * twist, left[i + 2] * roll, 'YXZ'))
      .premultiply(root.getWorldQuaternion(new THREE.Quaternion())));
    turn(B.hips, 2, walk ? .065 : .5 * lean - .413, walk ? 1 : -.43, walk ? 1 : .32);
    turn(B.spine, 5, walk ? .065 : .85 * lean - .482, walk ? 1 : .12, .45);
    turn(B.chest, 8, walk ? lean - .032 : lean - .621, yaw, walk ? 1 : .26);
    turn(B.head, 11, walk ? .073 : lean * .25 - .193, .62, .61);
    sync();

    // Use the measured leg directions in flight. Blend into a fixed world
    // contact before landing and back out only after the toe has released.
    const leg = (k, s, q, r) => {
      const toe = o.toe, heel = .086, yaw = .065, duty = walk ? .58 : o.duty;
      const start = walk ? .365 : o.stride * .071;
      const land = walk ? .135 : .068, push = walk ? .45 : duty * .48;
      const weight = ss(duty, duty + (walk ? .115 : .16), q) * (1 - ss(walk ? .88 : .84, 1, q));
      const strike = walk ? -.33 : -.117;
      const swingPitch = r[23] * (walk ? .83 : gain * .87);
      const contactPitch = q < land ? strike * (1 - ss(0, land, q))
        : Math.max(0, swingPitch) * ss(push, duty, q) + strike * ss(.88, 1, q);
      const pitch = contactPitch * (1 - weight) + swingPitch * weight;
      const pivot = pitch < 0 ? -heel : toe, sin = Math.sin(pitch), cos = Math.cos(pitch);
      const roll = SOLE * sin + pivot * (1 - cos);
      // Change support anchors in mid-flight, when their weight is zero.
      const x = s * o.wide, z = start - o.stride * (q > .75 ? q - 1 : q);
      const ground = SOLE * cos + pivot * sin + .003 + (o.soleLift || 0);
      const reach = TH * r[20] + SH * r[22], clearance = r[1] + TH * r[19] + SH * r[21] - .065;
      const az = z + Math.cos(yaw) * roll, ax = x + s * Math.sin(yaw) * roll;
      const sz = reach * (walk ? 1 : gain), sy = .1 + clearance * (walk ? 1 : gain);
      const swingZ = ss(duty, duty + (walk ? .105 : .103), q) * (1 - ss(.924, 1, q));
      const ankle = new V3(ax + weight * (s * (o.wide + (r[18] - .06) * .65) - ax),
        ground + weight * Math.max(0, sy - ground), az + swingZ * (sz - az));
      return { k, ankle, pitch, yaw };
    };
    const L = leg('L', 1, p, left), R = leg('R', -1, (p + .5) % 1, right);
    // Lower the pelvis rather than pull an unreachable heel off the floor.
    for (const { k, ankle } of [L, R]) {
      const d = at(B['thigh' + k]).sub(ankle);
      B.hips.position.y -= Math.max(0, d.y - Math.sqrt(Math.max(0, ((TH + SH) * .996) ** 2 - d.x ** 2 - d.z ** 2)));
    }
    for (const { k, ankle, pitch, yaw } of [L, R]) plant(k, ankle.x, ankle.y, ankle.z, pitch, yaw, true);
    swing('L', left, walk, gain); swing('R', right, walk, gain);
    sync();
    if (upper) {
      const drive = r => .55 * Math.sin(r[14]) + .72 * Math.sin(r[16]);
      upper(drive(right), drive(sample(rows, (p + .445) % 1)), sample(rows, (p + .94) % 1)[1] - left[1]);
    }
  }
  // Mid-support of the slow walk gives a neutral hanging arm and the small
  // counter-curve from pelvis to chest. Apply after the clip's weight shift.
  function relax(k) { swing(k, WALK[10], true, 1); }
  function posture() {
    const r = WALK[10], pelvis = r[2] * .45, spine = r[5] * .42;
    B.hips.rotation.x += pelvis;
    B.spine.rotation.x += spine - pelvis;
    B.chest.rotation.x += r[8] - spine;
    B.head.rotation.x -= r[8];
  }
  return { leg: TH + SH, relax, posture, reach, hold, wear, put, plant, ss, curve, at, setWorld, basis, inChest, chestDir, sync, hipsAt, gait, errs: () => { const e = [err, lerr]; err = lerr = 0; return e; } };
}
import { RUN, WALK } from './kosu.js';
// Gait metadata lives with the pose code. One step pair per cycle.
Object.assign(CLIPS.walk, { stride: 2.36, T: 2.36 / 3.7 });
Object.assign(CLIPS.stroll, { stride: 1.42, T: 1.42 / 1.25 });

// bones and skinned body of one figure: g = its geometry, mat = its material
export function makeFigure(g, mat) {
  const root = new THREE.Group(), B = {}, list = [];
  for (const [k, [par, x, y, z]] of Object.entries(BONES)) { const o = B[k] = new THREE.Bone(), q = par ? BONES[par] : [0, 0, 0, 0]; o.position.set(x - q[1], y - q[2], z - q[3]); list.push(o); if (par) B[par].add(o); }
  const mesh = new THREE.SkinnedMesh(g, mat); mesh.add(B.hips); mesh.updateMatrixWorld(true); mesh.bind(new THREE.Skeleton(list)); mesh.castShadow = mesh.receiveShadow = true; mesh.frustumCulled = false; root.add(mesh);
  return { root, B, mesh };
}

export function makeWorker(color = 0x2e7bff, lod = 0, age = 1) {
  const MAT = MATS[1];
  const tint = color == null ? new THREE.Color(1, 1, 1) : new THREE.Color(color).lerp(new THREE.Color('#46607c'), .46).multiplyScalar(1.14);
  const { root, B } = makeFigure(geometry(['body', 'body', 'far', 'crowd'][lod], tint, AGES[age]), lod > 2 ? FARMAT : MATS[age]);
  const tools = {}; for (const k of ['axe', 'pick', 'hoe', 'hammer', 'logs']) { const t = tools[k] = new THREE.Mesh(geometry(lod > 2 ? k + 'Far' : k, tint), lod > 2 ? FARMAT : MAT); t.castShadow = t.receiveShadow = true; t.visible = false; root.add(t); } { const t = tools.basket = new THREE.Mesh(basketGeometry('food'), MAT); t.castShadow = t.receiveShadow = true; t.visible = false; root.add(t); }
  const kit = rigKit(root, B, tools), { relax, posture, reach, hold, plant, ss, curve, at, inChest, chestDir, sync, hipsAt, gait, errs } = kit;
  const EL = { L: new V3(.8, -1, -.1), R: new V3(-.8, -1, -.1) };
  // Let the carried weight trail the shoulder. Hands follow the load.
  const shoulder = (lag = 0, settle = 0) => hold('axe', inChest(-.25, 1.16 + settle * .3, .34 + .035 * lag),
    chestDir(-.18, .62 - lag * .035, -.6), { R: .09 }, { R: new V3(-.7, -.85, -.55) }, 2.6);
  function basket(lag = 0, settle = 0) {
    const L = tools.basket;
    L.visible = true;
    L.position.copy(inChest(0, 1.035 + .6 * settle, .342 + .011 * lag));
    B.chest.getWorldQuaternion(L.quaternion).premultiply(root.getWorldQuaternion(_q2).invert());
    L.rotation.x = L.rotation.x * .27 - settle * 1.2;
    L.rotation.y -= lag * .025;
    for (const [k, s] of [['L', 1], ['R', -1]]) {
      const wrist = new V3(s * .196, .072, -.067).applyQuaternion(L.quaternion).add(L.position);
      reach(k, wrist, new V3(s * .65, -1, -.65));
    }
  }
  function logs(lag = 0, settle = 0) {
    const L = tools.logs;
    L.visible = true;
    L.position.copy(inChest(-.285, 1.56 + settle * .23, .026 + lag * .018));
    B.chest.getWorldQuaternion(L.quaternion).premultiply(root.getWorldQuaternion(_q2).invert());
    L.rotation.x = L.rotation.x * .5 - settle * 1.3;
    L.rotation.y += lag * .035;
    const wrist = new V3(-.055, -.119, .234).applyQuaternion(L.quaternion).add(L.position);
    reach('R', wrist, new V3(-.5, -1, -.18), chestDir(.95, .1, .1));
  }

  const jog = { stride: CLIPS.walk.stride, duty: .318, drop: .083, bob: .023, lean: .105, twist: .078, soleLift: .001, toe: .271, wide: .072, gain: .73 };
  const GAIT = {
    walk: jog,
    stroll: { ...jog, stride: CLIPS.stroll.stride, stroll: true, drop: .022, bob: .016, lean: .038, twist: .044 },
    carry: { ...jog, load: 'logs', stride: CLIPS.carry.stride, duty: .35, drop: .095, bob: .021, lean: .147, twist: .053, gain: .60 },
    haul: { ...jog, load: 'basket', stride: CLIPS.haul.stride, duty: .355, drop: .099, bob: .020, lean: .122, twist: .044, gain: .575 },
  };

  // work: rows of [time, hips yaw, x, y, z, pitch | spine pitch, yaw | chest pitch, yaw, roll | head pitch, yaw | tool butt x, y, z (chest space) | tool direction x, y, z | roll, lower hand]
  const WORK = {
    chop: { T: 1, tool: 'axe', feet: [[.15, .2, .25], [-.165, -.19, .55]], lead: .045, vary: 1, rows: [
      [0, .16, .03, -.1, .06, .1, .2, .1, .16, .14, -.03, -.2, -.22, -.03, 1.16, .21, .12, -.22, 1, .95, .15],
      [.09, .14, .03, -.115, .05, .1, .23, .09, .18, .13, -.03, -.24, -.2, -.03, 1.15, .2, .11, -.25, 1, .95, .15],
      [.24, .02, .0, -.07, -.01, .05, .13, .02, .1, .03, 0, -.12, -.06, -.07, 1.13, .2, -.05, -.02, 1, .8, .17],
      [.44, -.2, -.035, -.05, -.05, 0, .0, -.12, -.02, -.14, .03, .02, .22, -.1, 1.22, .24, -.55, .75, .4, .5, .24],
      [.64, -.32, -.05, -.035, -.075, -.03, -.08, -.22, -.1, -.26, .05, .08, .46, -.11, 1.38, .21, -.68, .62, -.4, .4, .28],
      [.78, -.3, -.035, -.045, -.05, -.02, -.09, -.22, -.12, -.27, .05, .06, .44, -.1, 1.43, .21, -.62, .5, -.68, .5, .26],
      [.9, -.04, .015, -.08, .02, .04, .04, -.08, .0, -.1, .0, -.08, .1, -.07, 1.36, .27, -.55, .62, .5, .8, .2]] },
    mine: { T: 1, tool: 'pick', feet: [[.17, .22, .25], [-.18, -.18, .5]], lead: .04, vary: 1, rows: [
      [0, .06, .02, -.2, -.03, .22, .42, .04, .34, .05, 0, -.42, -.05, -.0, 1.12, .23, .02, -.62, 1, 0, .17],
      [.1, .06, .02, -.215, -.03, .23, .45, .04, .36, .04, 0, -.44, -.05, -.0, 1.11, .22, .02, -.65, 1, 0, .17],
      [.26, 0, .0, -.15, -.05, .14, .28, 0, .22, .0, 0, -.28, .0, -.03, 1.1, .23, -.05, -.2, 1, 0, .19],
      [.46, -.14, -.025, -.08, -.05, .02, .03, -.08, .0, -.1, .02, -.02, .14, -.08, 1.24, .27, -.4, .85, .45, 0, .26],
      [.66, -.22, -.035, -.045, -.06, -.04, -.1, -.14, -.12, -.18, .03, .1, .28, -.1, 1.42, .23, -.5, .7, -.45, 0, .3],
      [.79, -.2, -.02, -.05, -.05, -.03, -.12, -.14, -.14, -.18, .03, .08, .26, -.1, 1.46, .22, -.46, .55, -.7, 0, .27],
      [.9, -.04, .01, -.11, -.02, .08, .1, -.04, .06, -.05, .01, -.14, .06, -.05, 1.38, .3, -.25, .85, .55, 0, .21]] },
    farm: { T: 1.6, tool: 'hoe', feet: [[.14, .24, .15], [-.16, -.2, .45]], lead: .05, vary: .8, low: .178, rows: [
      [0, .05, .02, -.13, .06, .14, .3, .04, .22, .05, 0, -.3, -.02, -.09, 1.12, .19, .12, -.55, .85, 0, .06],
      [.16, .05, .015, -.135, .05, .14, .31, .04, .23, .04, 0, -.3, -.02, -.09, 1.11, .17, .12, -.58, .82, 0, .06],
      [.55, -.08, -.01, -.1, -.05, .06, .19, -.05, .15, -.07, 0, -.16, .08, -.13, 1.09, .05, .16, -.66, .74, 0, .06],
      [.78, -.12, -.02, -.07, -.05, .04, .13, -.08, .1, -.1, .01, -.1, .12, -.14, 1.13, .08, .16, -.4, .9, 0, .06],
      [1.1, -.12, -.015, -.06, -.02, .03, .1, -.08, .05, -.1, .02, -.1, .12, -.14, 1.17, .12, .08, .1, 1, 0, .06],
      [1.32, -.02, .005, -.08, .02, .06, .15, -.02, .09, -.03, .01, -.17, .06, -.12, 1.17, .15, .08, .02, 1, 0, .06]] },
    build: { T: 1, tool: 'hammer', feet: [[.14, .2, .2], [-.15, -.14, .45]], lead: .04, vary: 1, free: true, rows: [
      [0, .1, .02, -.09, .03, .06, .16, .1, .14, .16, -.02, -.08, -.14, -.2, 1.17, .3, .1, -.06, 1, 0, .07],
      [.08, .1, .02, -.095, .03, .06, .17, .1, .15, .15, -.02, -.1, -.14, -.2, 1.19, .3, .1, .08, 1, 0, .07],
      [.28, .03, .01, -.07, .01, .03, .11, .02, .08, .04, .0, -.04, -.02, -.23, 1.27, .28, .0, .8, .7, 0, .07],
      [.55, -.1, -.02, -.055, -.015, .0, .03, -.1, .0, -.18, .03, .04, .24, -.28, 1.42, .14, -.12, .95, -.15, 0, .07],
      [.72, -.12, -.02, -.055, -.015, .0, .02, -.12, -.02, -.2, .03, .04, .26, -.29, 1.46, .08, -.12, .8, -.55, 0, .07],
      [.88, .02, .01, -.075, .015, .03, .09, .0, .06, .0, .0, -.03, .06, -.26, 1.38, .25, .0, .9, .4, 0, .07]] },
    attack: { T: 1.1, tool: 'axe', feet: [[.15, .26, .2], [-.17, -.24, .6]], lead: .03, vary: 0, rows: [
      [0, .3, .03, -.13, .1, .12, .2, .16, .16, .2, -.03, -.16, -.4, .0, 1.2, .23, .2, -.1, 1, .9, .15],
      [.1, .34, .03, -.14, .1, .13, .22, .18, .18, .24, -.03, -.18, -.46, .03, 1.14, .2, .5, -.45, .8, .9, .15],
      [.36, .0, .0, -.09, .0, .05, .1, .0, .08, .0, 0, -.06, .0, -.05, 1.16, .21, -.05, .5, .8, .5, .2],
      [.6, -.15, -.01, -.085, -.02, .03, .07, -.08, .04, -.1, 0, .0, .2, -.09, 1.2, .22, -.3, .8, .5, .4, .22],
      [.84, -.34, -.04, -.06, -.07, -.02, -.05, -.24, -.08, -.28, .05, .04, .5, -.11, 1.38, .21, -.7, .55, -.45, .4, .28],
      [.98, -.05, .01, -.1, .03, .05, .06, -.06, .04, -.08, .0, -.08, .1, -.07, 1.36, .27, -.55, .6, .5, .8, .2]] },
  };
  const wob = (n, k) => Math.sin(n * 2.4 + k * 1.9 + 1);   // small differences between one blow and the next
  function work(a, t) {
    const w = WORK[a], cyc = Math.floor(t / w.T + 1e-6), u = t - cyc * w.T, n = ((cyc % 4) + 4) % 4, V = w.vary * ss(0, .3, u / w.T) * (1 - ss(.8, 1, u / w.T)), h = curve(w.rows, u + w.lead * 1.0, w.T), s = curve(w.rows, u + w.lead * .5, w.T), r = curve(w.rows, u, w.T);
    if (u + w.lead >= w.T) h.splice(0, 5, ...w.rows[0].slice(1, 6)); if (u + w.lead * .5 >= w.T) s.splice(5, 5, ...w.rows[0].slice(6, 11));   // (body already landed: wait for the arms, no early rebound)
    // The hips initiate the blow. Compress through contact, then let the
    // shoulders and finally the tool take up the remaining movement.
    const sink = ss(0, .085, u) * (1 - ss(.085, .31, u));
    const jolt = Math.exp(-u * 15) * Math.sin(u * 29) * (w.free ? .52 : 1);
    hipsAt(h[1] + .012 * sink, h[2] - .013 * sink + V * wob(n, 1) * .012, h[3]);
    B.hips.rotation.set(h[4], h[0] + V * wob(n, 2) * .05, .24 * h[1]);
    B.spine.rotation.set(s[5] + jolt * .012, s[6] + V * wob(n, 3) * .05, 0);
    B.chest.rotation.set(s[7] + jolt * .02, s[8] + V * wob(n, 4) * .06, s[9]);
    B.head.rotation.set(r[10] - jolt * .04, r[11] + V * wob(n, 5) * .06, 0);
    sync();
    w.feet.forEach(([x, z, yaw], i) => {
      const lift = i ? Math.max(0, h[3] + .23 * h[0] - .022) : Math.max(0, -h[1] - .022);
      workerFoot(i ? 'R' : 'L', x, z, Math.min(.35, lift * 3), yaw);
    });
    sync();
    const p = inChest(r[12] + V * wob(n, 6) * .02, r[13] + V * wob(n, 7) * .025, r[14]);
    const d = new V3(r[15] + V * wob(n, 8) * .1, r[16] + jolt * .04, r[17]);
    if (w.free) {
      // Keep the cocked hammer hand forward of the shoulder and outside
      // the brim. A rearward elbow pole stays clear of the grip axis.
      p.addScaledVector(chestDir(-.055, -.04, .117), ss(.31, .62, u) * (1 - ss(.75, .96, u)));
      hold(w.tool, p, d, { R: r[19] }, { R: new V3(-.45, -1, -.9) }, r[18]);
      reach('L', inChest(.225, 1.18 + V * .023 * wob(n, 9), .32 + .025 * jolt), new V3(.65, -1, -.62));
    } else {
      // Open the lower elbow on the backswing so the shaft never lines
      // up with the forearm as the axe or pick comes over the shoulder.
      const high = ss(.28, .67, u / w.T) * (1 - ss(.88, 1, u / w.T));
      const poles = w.low ? EL : { R: EL.R, L: EL.L.clone().lerp(new V3(1.4, a === 'attack' ? .05 : .25, 1.1), high) };
      hold(w.tool, p, d, w.low ? { R: r[19], L: w.low } : { L: .05, R: r[19] }, poles, r[18]);
    }
  }
  function workerFoot(k, x, z, pitch, yaw) {
    const extra = .263 - .13, advance = extra * (1 - Math.cos(pitch));
    plant(k, x + (k === 'L' ? 1 : -1) * Math.sin(yaw) * advance, .006 + extra * Math.sin(pitch),
      z + Math.cos(yaw) * advance, pitch, yaw);
  }
  // picking berries: crouched, one hand after the other from the bush into the basket on the ground
  function forage(t) {
    const p = (t / 2.4) % 1, side = Math.sin(PI2 * p), dip = Math.cos(2 * PI2 * p);
    hipsAt(.043 * side, -.331 - .029 * dip, -.092 + .015 * dip);
    B.hips.rotation.set(.34, .074 * side, .033 * side);
    B.spine.rotation.set(.38 + .055 * Math.cos(2 * PI2 * (p - .035)), .08 * side, -.054 * side);
    B.chest.rotation.set(.26, .09 * Math.sin(PI2 * (p - .06)), .026 * side);
    B.head.rotation.set(-.42 + .14 * dip, .1 * Math.cos(PI2 * (p - .1)), 0);
    sync();
    workerFoot('L', .18, .135, 0, .3); workerFoot('R', -.17, -.18, .26, .4); sync();
    const L = tools.basket;
    L.visible = true; L.position.set(.02, 0, .5); L.rotation.set(0, 0, 0);
    for (const [k, s, o] of [['L', 1, .5], ['R', -1, 0]]) {
      const q = (p + o) % 1;
      const [x, y, z] = curve([[0, .09, .52, .46], [.22, .19, .76, .59], [.34, .16, .81, .62], [.48, .17, .78, .57], [.68, .16, .68, .35], [.86, .13, .604, .40]], q, 1);
      reach(k, new V3(s * x, y, z), new V3(s, -.8, -.46));
    }
  }
  // at rest, 24 s: breathing, the weight moves from one leg to the other, a look around, the sleeve across the brow
  function idle(t, load) {
    const br = Math.sin(PI2 * t / 4), b2 = Math.sin(PI2 * (t - .36) / 4);
    const shift = t => ss(5, 6.6, t) - ss(15, 16.8, t);
    const w = 1 - 2 * shift(t), follow = 1 - 2 * shift(t - .14);
    const [look] = curve([[0, 0], [2, .05], [3, .5], [5, .45], [6.4, -.1], [9, -.5], [11, -.42], [12.4, .05], [18, .1], [19, .4], [20.4, .32], [21.6, 0]], t, 24);
    const wipe = load ? 0 : ss(12.6, 13.4, t) * (1 - ss(14.5, 15.3, t));
    const wood = load === 'logs', heavy = !!load;
    hipsAt(.031 * w - (wood ? .014 : 0), -.026 - (heavy ? .017 : 0) - .004 * br - .014 * (1 - w * w), heavy ? -.017 : 0);
    B.hips.rotation.set(.01, .05 * w + look * .06, .035 * w);
    B.spine.rotation.set(.012 * br + .03 * wipe + (wood ? .04 : 0), look * .1, -.029 * follow);
    B.chest.rotation.set(.015 * b2, look * (heavy ? .07 : .14), -.024 * follow - (wood ? .045 : 0));
    B.head.rotation.set(.04 - .02 * b2 + .115 * wipe, look * .75 + .11 * wipe, .02 * w);
    posture(); sync();
    plant('L', .115, .003, .05, 0, .2); plant('R', -.125, .003, -.05, 0, .3); sync();
    const lag = .22 * (follow - w), settle = .011 * (br - b2);
    if (wood) logs(lag, settle);
    else if (load) return basket(lag, settle);
    else shoulder(lag, settle);
    relax('L');
    if (wipe > 0) {
      const arm = [B.armL, B.foreL, B.handL], rest = arm.map(b => b.quaternion.clone());
      const brow = at(B.head).add(new V3(.113 + .068 * Math.sin((t - 13.4) * 5), .09, .22));
      const wrist = at(B.handL).lerp(brow, wipe);
      wrist.z += .24 * Math.sin(wipe * Math.PI);
      reach('L', wrist, new V3(.59, -.9, -.58 + .78 * wipe));
      arm.forEach((b, i) => b.quaternion.slerp(rest[i], 1 - ss(0, .31, wipe)));
    }
  }
  function die(t) {
    // Knees buckle under the hips. Heels slide out as he sits back, then
    // the shoulders hit and the head and hands settle a beat later.
    const [drop, z, pitch, curl, chin, left, right] = curve([
      [0, -.04, 0, 0, 0, .1, 0, 0],
      [.16, -.1, -.02, -.12, .2, .3, .25, .3],
      [.42, -.42, -.12, -.35, .35, .35, .52, .6],
      [.72, -.803, -.36, -1.2, .1, .2, .82, .71],
      [.84, -.831, -.42, -1.47, -.025, .04, .65, .46],
      [.96, -.826, -.42, -1.46, .01, .07, .5, .35],
      [1.13, -.831, -.42, -1.5, 0, .02, .46, .33],
      [1.2, -.831, -.42, -1.5, 0, .02, .46, .33],
    ], Math.min(t, 1.13));
    // One bake also drives the thicker stone-age hide and later coats.
    // Allow for the deepest back at impact while the heels stay down.
    const pad = ss(.67, .815, t);
    hipsAt(0, drop + .045 * pad, z);
    B.hips.rotation.set(pitch, .09 * ss(.3, .9, t), 0);
    B.spine.rotation.x = curl + .043 * pad; B.chest.rotation.x = curl * .6;
    B.head.rotation.set(chin, .5 * ss(.6, 1, t), 0);
    for (const [k, s, spread] of [['L', 1, left], ['R', -1, right]]) {
      const slide = ss(s > 0 ? .43 : .32, s > 0 ? .94 : 1.06, t);
      const roll = -slide * (s > 0 ? 1.17 : 1.4);
      plant(k, s * (.17 + slide * .09), .104 * Math.cos(roll) - .087 * Math.sin(roll),
        .055 * s + slide * (s > 0 ? .277 : .482), roll, .17 + slide * .18, true, slide);
      const fall = ss(.745, s > 0 ? 1.015 : .965, t);
      B['arm' + k].rotation.set(-.51 * ss(0, .48, t) + (s > 0 ? .828 : 1.045) * fall, 0, s * spread);
      B['fore' + k].rotation.x = -.47 + .39 * fall;
    }
  }
  function pose(a, t) {
    for (const k in B) B[k].quaternion.identity(); for (const k in tools) tools[k].visible = false; B.hips.position.set(0, BONES.hips[2], 0); sync();
    if (GAIT[a]) gait((((t / CLIPS[a].T) % 1) + 1) % 1, GAIT[a], (_, lag, settle) => {
      const l = GAIT[a].load;
      if (l === 'logs') logs(lag, settle);
      else if (l === 'basket') basket(lag, settle);
      else shoulder(lag, settle);
    });
    else if (WORK[a]) work(a, t);
    else if (a === 'forage') forage(t);
    else if (a === 'die') die(Math.min(t, 1.2));
    else idle(((t % 24) + 24) % 24, a === 'holdlogs' ? 'logs' : a === 'hold' ? 'basket' : '');
  }
  return { root, B, tools, slots: tools, kit, pose, err: errs };
}
