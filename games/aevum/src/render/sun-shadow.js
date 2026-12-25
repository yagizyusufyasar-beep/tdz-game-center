// Aevum - the sun's soft shadows, read cheaply. three's soft shadow map (PCFSoftShadowMap) reads 16 single depths in
// every lit pixel and weighs them itself. Here the depths are kept in a real depth texture and the graphics card compares
// and blends four of them in one read, so the very same 16 weights take 4 reads. three's plain type (BasicShadowMap),
// which the game does not use otherwise, stands for it: other renderers on the page keep three's own code.
import * as THREE from 'three';

const DECL = 'uniform sampler2D directionalShadowMap[ NUM_DIR_LIGHT_SHADOWS ];', FN = 'float getShadow( sampler2D shadowMap,';
// (texels i-1 .. i+2 each way with the weights 1-f, 1, 1, f: two reads each way, placed between two texels)
const SOFT = `#if defined( SHADOWMAP_TYPE_BASIC ) && __VERSION__ >= 300
	float getShadow( highp sampler2DShadow shadowMap, vec2 shadowMapSize, float shadowBias, float shadowRadius, vec4 shadowCoord ) {
		vec3 c = shadowCoord.xyz / shadowCoord.w;
		c.z += shadowBias;
		if ( any( greaterThan( abs( c.xy - 0.5 ), vec2( 0.5 ) ) ) || c.z > 1.0 ) return 1.0;
		vec2 p = c.xy * shadowMapSize + 0.5, f = fract( p ), a = 2.0 - f, b = 1.0 + f;
		p -= f;
		vec4 at = vec4( p - 1.5 + 1.0 / a, p + 0.5 + f / b ) / shadowMapSize.xyxy;
		return ( a.y * ( a.x * texture( shadowMap, vec3( at.xy, c.z ) ) + b.x * texture( shadowMap, vec3( at.zy, c.z ) ) )
			+ b.y * ( a.x * texture( shadowMap, vec3( at.xw, c.z ) ) + b.x * texture( shadowMap, vec3( at.zw, c.z ) ) ) ) / 9.0;
	}
	#endif
	`;

function patchChunk() {
  const C = THREE.ShaderChunk, k = 'shadowmap_pars_fragment', src = C[k];
  if (src.includes('sampler2DShadow')) return true;
  if (!src.includes(DECL) || !src.includes(FN)) return false;
  C[k] = src.replace(DECL, `#if defined( SHADOWMAP_TYPE_BASIC ) && __VERSION__ >= 300
		uniform highp sampler2DShadow directionalShadowMap[ NUM_DIR_LIGHT_SHADOWS ];
		#else
		${DECL}
		#endif`).replace(FN, SOFT + FN);
  return true;
}

// Only the depth is wanted, but three needs a colour picture to draw into: one byte a texel, and nothing is written to it.
// `texture` is that picture while the shadow map is drawn and the depth when the materials read it.
class SunMap extends THREE.WebGLRenderTarget {
  constructor(w, h) {
    const depth = new THREE.DepthTexture(w, h, THREE.UnsignedIntType);
    depth.minFilter = depth.magFilter = THREE.LinearFilter; depth.compareFunction = THREE.LessEqualCompare; depth.needsUpdate = true;
    super(w, h, { format: THREE.RedFormat, minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter, depthTexture: depth });
    this.colour = this.texture; this.texture = depth;
  }
  dispose() { this.texture = this.colour; super.dispose(); }
}

/** sets up r's shadow map; again after a restored context (three then makes a new one). Directional lights only. */
export function sunShadows(r) {
  const S = r.shadowMap;
  if (!r.capabilities.isWebGL2 || !patchChunk()) { S.type = THREE.PCFSoftShadowMap; return; }
  S.type = THREE.BasicShadowMap;
  const draw = S.render;
  S.render = function (lights, scene, camera) {
    if (!S.enabled || !lights.length) return;
    for (const l of lights) {
      const s = l.shadow, most = r.capabilities.maxTextureSize;
      if (!s.map) { s.map = new SunMap(Math.min(s.mapSize.x, most), Math.min(s.mapSize.y, most)); s.camera.updateProjectionMatrix(); }
      s.map.texture = s.map.colour;
    }
    const mask = r.state.buffers.color;
    mask.setMask(false); mask.setLocked(true);
    try { draw.call(S, lights, scene, camera); }
    finally { mask.setLocked(false); mask.setMask(true); for (const l of lights) l.shadow.map.texture = l.shadow.map.depthTexture; }
  };
}
