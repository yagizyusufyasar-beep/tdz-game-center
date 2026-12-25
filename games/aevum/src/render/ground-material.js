// Aevum - the painted ground's material: the layers of ground-map.js drawn with the brushwork of ground-tex.js in the
// climate's colours, faceted rock, and a soft shade the land throws on itself. Works in world space, so the map and
// the world past its edge share one picture.
import * as THREE from 'three';
import { paintGround } from './ground-tex.js';
import { GROUND, LAYERS } from './ground-palette.js';
import { Layers } from './ground-layers.js';

function dataTexture(data) {
  const size = Math.sqrt(data.length / 4);
  const t = new THREE.DataTexture(data, size, size, THREE.RGBAFormat, THREE.UnsignedByteType);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter;
  t.generateMipmaps = true; t.anisotropy = 4; t.needsUpdate = true;
  return t;
}
// one pair for every match and climate (painted by a worker while the game loads, or here). ready: the pixels, or a
// promise of them: the world is built meanwhile, and the loading sign waits for them (main.js)
export function groundTextures(ready) {
  const done = (g) => (g && g.paint && g.rock ? g : paintGround(true));
  if (!ready || !ready.then) { const g = done(ready); return { paint: dataTexture(g.paint), rock: dataTexture(g.rock) }; }
  const t = { paint: dataTexture(new Uint8Array(4)), rock: dataTexture(new Uint8Array(4)) };
  const fill = (r) => {
    const g = done(r);
    for (const k of ['paint', 'rock']) { const size = Math.sqrt(g[k].length / 4); t[k].dispose(); t[k].image = { data: g[k], width: size, height: size }; t[k].needsUpdate = true; }
    if (r && r.full) r.full.then((f) => { if (f && f.paint && f.rock) fill(f); });   // (a slow computer's worker sends a small one first)
  };
  ready.then(fill);
  return t;
}

const VERT_HEAD = `
attribute float aDry;
attribute vec4 aGa, aGb;
varying float vBare;
varying vec4 vGa, vGb;
varying vec3 vGP;
`;
const FRAG_HEAD = `
uniform sampler2D uPaint, uRock;
uniform vec3 uG[${LAYERS.length * 3}];   // per layer: shade, the way to its body, the way on to its light
uniform vec4 uGK;   // turf on ledges, snow on ledges, wet shore, cool shade
varying float vBare;
varying vec4 vGa, vGb;
varying vec3 vGP;
vec2 gT(float t) { return clamp(vec2(t * 2.0, t * 2.0 - 1.0), 0.0, 1.0); }
float gCut(float w, float n, float soft) { return smoothstep(0.5 - soft, 0.5 + soft, w + n); }
`;
// (k: gT of the tone)
const ramp = (name, k) => { const i = LAYERS.indexOf(name) * 3; return `(uG[${i}] + uG[${i + 1}] * ${k}.x + uG[${i + 2}] * ${k}.y)`; };

// Two places where nothing of the painting would be seen: land nobody has ever explored is black (patchMaterial's
// fog-of-war shade), and water over ground deeper than 0.6 lets 3 % of it through at most (water.js: alpha).
const hidden = (outside) => `
  float seen = texture2DLodEXT(uFowS, clamp(vFowUv, 0.0, 1.0), 0.0).r;
  if (seen <= 0.0${outside ? '' : ' || vGP.y < -0.6'}) {
    vec3 quick = ${outside ? 'vec3(0.0)' : 'sqrt(vColor.rgb * 0.7) * mix(0.26, 1.0, seen * seen * (3.0 - 2.0 * seen)) * smoothstep(0.0, 0.045, seen)'};
    #ifdef USE_FOG
    ${outside ? 'vec2 un = max(-vFowUv, vFowUv - 1.0) * uMapSize; quick = fogColor * (1.0 - uEdge) * 0.3 * smoothstep(6.0, 90.0, length(max(un, 0.0)) + min(max(un.x, un.y), 0.0));' : ''}
    quick = mix(quick, fogColor, smoothstep(fogNear, fogFar, vFogDepth));
    #endif
    gl_FragColor = vec4(quick, 1.0);
    return;
  }
`;

// (weights: vBare earth; vGa sand, stones, rock, snow; vGb dry grass, lush grass, forest floor, shade)
const PAINTED = `
  vec2 gp = vGP.xz;
  vec3 gDx = dFdx(vGP), gDy = dFdy(vGP);
  vec4 p1 = texture2D(uPaint, gp * 0.052);
  vec4 p2 = texture2D(uPaint, mat2(0.8, -0.6, 0.6, 0.8) * gp * 0.0173 + 0.31);
  vec4 p = p1 * 0.56 + p2 * 0.44;
  float blot = p2.r * 0.6 + p1.g * 0.4 - 0.5, tuft = p1.r - 0.5;

  // (most of the land wears two or three of the nine layers: the others are left out where they have no weight)
  vec2 kr = gT(p.r), kb = gT(p.b), ke;
  vec3 col = ${ramp('grass', 'kr')};
  col = mix(col, ${ramp('gold', 'kr')}, gCut(vGb.x, blot * 0.8 + tuft * 0.3, 0.24));
  col = mix(col, ${ramp('lush', 'kr')}, gCut(vGb.y, blot * 0.7 + tuft * 0.2, 0.3));
  float w = gCut(vGb.z, blot * 1.1 + tuft * 0.3, 0.26);
  if (w > 0.0) { ke = gT(p.g * 0.6 + p.r * 0.4); col = mix(col, ${ramp('wood', 'ke')}, 0.72 * w); }

  float soil = gCut(vBare, blot * 0.62 - tuft * 0.42, 0.11);
  if (soil > 0.0) {
    ke = gT(p.g + (vBare - 0.75) * 0.2);
    col = mix(col * (1.0 - 0.4 * soil * (1.0 - soil)), ${ramp('earth', 'ke')}, soil);
  }
  float beach = gCut(vGa.x, blot * 0.5, 0.2);
  if (beach > 0.0) col = mix(col, ${ramp('sand', 'kb')}, beach);
  // (by the water only the hearts of the stones show: loose pebbles, not paving)
  float stones = gCut(vGa.y, blot * 0.6 + (p1.a - 0.42) * 0.6, 0.13);
  if (stones > 0.0) {
    ke = gT(p1.a * 0.95 + (p2.g - 0.5) * 0.4);
    col = mix(col, ${ramp('scree', 'ke')}, stones * (0.08 + 0.64 * smoothstep(0.14, 0.34, p1.a - 0.35 * beach)));
  }

  float gRock = 0.0;
  vec3 gN = vec3(0.0, 1.0, 0.0);
  if (vGa.z > 0.08) {
    vec3 gFlat = normalize(cross(gDx, gDy));
    if (gFlat.y < 0.0) gFlat = -gFlat;
    // from above and from the side the facet faces (a facet is flat: the choice never changes inside one)
    vec3 an = abs(gFlat); an *= an; an *= an; an /= an.x + an.y + an.z;
    bool east = an.x > an.z;
    vec4 ry = texture2D(uRock, gp * 0.071), rs = texture2D(uRock, (east ? vGP.zy : vGP.xy) * 0.071 + 0.37);
    vec4 r = mix(rs, ry, an.y);
    vec2 ty = ry.rg * 2.0 - 1.0, ts = rs.rg * 2.0 - 1.0;
    gN = normalize(gFlat + 0.75 * mix(east ? vec3(0.0, ts.y, ts.x) : vec3(ts.x, ts.y, 0.0), vec3(ty.x, 0.0, ty.y), an.y));
    gRock = gCut(vGa.z, (r.b - 0.5) * 0.55 + blot * 0.35, 0.09);
    ke = gT(r.b * 0.9 + (r.a - 0.5) * 0.35);
    vec3 cliff = ${ramp('rock', 'ke')};
    ke = gT(r.b);
    cliff = mix(cliff, ${ramp('earth', 'ke')}, 0.42 * smoothstep(0.5, 0.85, r.a + (p2.g - 0.5) * 0.5));
    cliff *= mix(0.74, 1.0, smoothstep(0.45, 0.95, vGa.z));
    // turf (or snow) keeps to the flatter shelves of the land itself, in the hollows of the stone
    float shelf = normalize(vNormal * mat3(viewMatrix)).y;
    float ledge = smoothstep(0.845, 0.895, shelf + (r.a - 0.5) * 0.3 + blot * 0.22 - (r.b - 0.5) * 0.25 + tuft * 0.08) * smoothstep(0.66, 0.78, gN.y);
    cliff = mix(cliff, mix(${ramp('grass', 'kr')}, ${ramp('gold', 'kr')}, 0.35), ledge * uGK.x * (1.0 - vGa.w));
    cliff = mix(cliff, ${ramp('snow', 'kb')}, ledge * uGK.y);
    col = mix(col, cliff, gRock);
    gRock *= 1.0 - 0.55 * ledge * max(uGK.x, uGK.y);
  }
  float white = gCut(vGa.w, blot * 0.7, 0.16);
  if (white > 0.0) { ke = gT(p.b * 0.7 + 0.3); col = mix(col, ${ramp('snow', 'ke')}, white); gRock *= 1.0 - white * 0.6; }
  float wet = smoothstep(0.34, -0.02, vGP.y + (p2.g - 0.5) * 0.25);
  col *= mix(vec3(1.0), vec3(0.66, 0.70, 0.72), wet * uGK.z) * mix(1.0, 0.62, smoothstep(-0.1, -1.4, vGP.y));
  diffuseColor.rgb = col * vColor.a;
`;
// quality 'low': the layers mixed per vertex, one read of brushwork
const PLAIN = `
  vec3 gFlat = normalize(cross(dFdx(vGP), dFdy(vGP)));
  if (gFlat.y < 0.0) gFlat = -gFlat;
  vec4 p1 = texture2D(uPaint, vGP.xz * 0.052);
  float gRock = smoothstep(0.35, 0.65, vGa.z);
  vec3 gN = gFlat;
  diffuseColor.rgb = vColor.rgb * vColor.a * (0.72 + 0.56 * mix(p1.r, p1.g, clamp(vBare * 1.5 - 0.25, 0.0, 1.0)));
`;

// inside the map the last tiles already take the first of the dark past the edge (patchMaterial's outside shade)
const EDGE = `{
  vec2 e = vFowUv * uMapSize; float d = min(min(e.x, e.y), min(uMapSize - e.x, uMapSize - e.y));
  gl_FragColor.rgb *= 1.0 - 0.96 * uEdge * smoothstep(-3.0, 10.0, -d);
}
`;

export function groundMaterial(renderer, climate, opt = {}) {
  const K = GROUND[climate] || GROUND.temperate, tex = renderer._groundTex, low = () => renderer.quality === 'low';
  const colours = [];
  for (const l of LAYERS) { const [a, b, c] = K[l].map((h) => new THREE.Vector3().setFromColor(new THREE.Color(h))); c.sub(b); b.sub(a); colours.push(a, b, c); }
  const uniforms = {
    uPaint: { value: tex.paint }, uRock: { value: tex.rock }, uG: { value: colours },
    uGK: { value: new THREE.Vector4(K.turf ?? 0.85, K.white ? 0.95 : 0, K.white ? 0.5 : 1, 1) },
  };
  const mat = new THREE.MeshLambertMaterial({ vertexColors: true });
  mat.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, uniforms);
    sh.vertexShader = VERT_HEAD + sh.vertexShader.replace('#include <begin_vertex>', `#include <begin_vertex>
      vBare = aDry; vGa = aGa; vGb = aGb; vGP = transformed;`);
    sh.fragmentShader = FRAG_HEAD + sh.fragmentShader
      .replace('#include <color_fragment>', hidden(opt.outside) + (low() ? PLAIN : PAINTED))
      .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
        if (gRock > 0.0) normal = normalize(mix(normal, (viewMatrix * vec4(gN, 0.0)).xyz, gRock));`)
      .replace('#include <lights_fragment_end>', `#include <lights_fragment_end>
        // the land's own long shadow, then cool skylight in every shadow
        reflectedLight.directDiffuse *= 1.0 - 0.82 * smoothstep(0.1, 0.9, vGb.w);
        float gShade = 1.0 - smoothstep(0.0, 0.62, reflectedLight.directDiffuse.g / max(diffuseColor.g, 0.02));
        reflectedLight.indirectDiffuse *= mix(vec3(1.0), mix(vec3(1.06, 1.04, 1.08), vec3(1.5, 1.22, 1.1), max(gRock, vGa.w * 0.5)), gShade);`);
  };
  mat.customProgramCacheKey = () => 'ground';
  if (!opt.outside) { const own = mat.onBeforeCompile; mat.onBeforeCompile = (sh) => { own(sh); sh.fragmentShader = sh.fragmentShader.replace('#include <fog_fragment>', EDGE + '#include <fog_fragment>'); }; }
  renderer.patchMaterial(mat, opt);
  const key = mat.customProgramCacheKey;
  mat.customProgramCacheKey = () => key() + (low() ? '_low' : '');
  return mat;
}

// the layers of ground-layers.js as a geometry's attributes
export class GroundLayers extends Layers {
  attach(geo) {
    geo.setAttribute('aDry', new THREE.BufferAttribute(this.dry, 1));
    geo.setAttribute('aGa', new THREE.BufferAttribute(this.a, 4, true));
    geo.setAttribute('aGb', new THREE.BufferAttribute(this.b, 4, true));
    geo.setAttribute('color', new THREE.BufferAttribute(this.col, 4, true));
  }
}
