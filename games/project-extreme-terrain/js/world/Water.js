// Animated river / lake / swamp water plane with layered shader.
import * as THREE from 'three';
import { WORLD } from '../data/worldLayout.js';

export class Water {
  constructor(scene) {
    this.size = 3000;
    const geo = new THREE.PlaneGeometry(this.size, this.size, 1, 1);
    this.material = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      uniforms: {
        uTime: { value: 0 },
        uSunDir: { value: new THREE.Vector3(0.4, 0.7, 0.3).normalize() },
        uSunColor: { value: new THREE.Color(1.0, 0.86, 0.68) },
        uSkyColor: { value: new THREE.Color(0.35, 0.52, 0.72) },
        uDeepColor: { value: new THREE.Color(0.025, 0.085, 0.105) },
        uShallowColor: { value: new THREE.Color(0.07, 0.19, 0.19) },
        uFogColor: { value: new THREE.Color(0.65, 0.74, 0.82) },
        uFogNear: { value: 220 },
        uFogFar: { value: 950 },
        uGlint: { value: 1.0 },
      },
      vertexShader: /* glsl */`
        varying vec3 vWorld;
        void main() {
          vec4 wp = modelMatrix * vec4(position, 1.0);
          vWorld = wp.xyz;
          gl_Position = projectionMatrix * viewMatrix * wp;
        }
      `,
      fragmentShader: /* glsl */`
        precision highp float;
        varying vec3 vWorld;
        uniform float uTime, uFogNear, uFogFar, uGlint;
        uniform vec3 uSunDir, uSunColor, uSkyColor, uDeepColor, uShallowColor, uFogColor;

        float waveH(vec2 p, float t) {
          float h = 0.0;
          h += sin(p.x * 0.17 + p.y * 0.07 + t * 1.15) * 0.50;
          h += sin(p.x * -0.09 + p.y * 0.23 + t * 0.85) * 0.32;
          h += sin(p.x * 0.41 + p.y * 0.36 - t * 1.65) * 0.15;
          h += sin(p.x * 0.92 - p.y * 0.63 + t * 2.1) * 0.07;
          return h;
        }

        float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
        float noise(vec2 p) {
          vec2 i = floor(p), f = fract(p);
          f = f * f * (3.0 - 2.0 * f);
          return mix(mix(hash(i), hash(i + vec2(1.0, 0.0)), f.x), mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), f.x), f.y);
        }

        void main() {
          vec2 p = vWorld.xz;
          float t = uTime;
          float e = 0.35;
          float h0 = waveH(p, t);
          float hx = waveH(p + vec2(e, 0.0), t) - h0;
          float hz = waveH(p + vec2(0.0, e), t) - h0;
          vec3 n = normalize(vec3(-hx * 0.75, e, -hz * 0.75));
          vec3 viewDir = normalize(cameraPosition - vWorld);
          float ndv = max(dot(n, viewDir), 0.0);
          float fresnel = pow(1.0 - ndv, 3.2);

          // Slow flowing colour variation.
          float swirl = 0.5 + 0.5 * sin(p.x * 0.045 + p.y * 0.03 + t * 0.35 + h0 * 1.8);
          float ripple = 0.5 + 0.5 * sin(p.y * 0.5 + p.x * 0.12 + t * 2.3);
          vec3 base = mix(uDeepColor, uShallowColor, 0.28 + swirl * 0.32 + ripple * 0.08);
          vec3 col = mix(base, uSkyColor, clamp(fresnel * 0.82, 0.0, 0.8));

          // Sun glitter.
          vec3 halfDir = normalize(viewDir + uSunDir);
          float spec = pow(max(dot(n, halfDir), 0.0), 220.0) * uGlint;
          float sparkle = pow(max(dot(n, halfDir), 0.0), 46.0) * 0.12 * uGlint;
          col += uSunColor * (spec * 2.2 + sparkle);

          // Foam / ripples along wave crests.
          float crest = smoothstep(0.72, 0.92, h0 * 0.45 + 0.5 + sin(p.x * 0.7 + p.y * 0.4 + t * 1.7) * 0.14);
          float foamNoise = noise(p * 0.85 + vec2(t * 0.25, -t * 0.18)) * noise(p * 2.1 - vec2(t * 0.4, t * 0.2));
          float foam = smoothstep(0.22, 0.5, crest * foamNoise + (ripple - 0.82) * 0.35);
          col = mix(col, vec3(0.78, 0.88, 0.9), foam * 0.28);

          // Distance fog.
          float dist = length(cameraPosition - vWorld);
          float fog = smoothstep(uFogNear, uFogFar, dist);
          col = mix(col, uFogColor, fog);

          float alpha = mix(0.84, 0.96, fresnel) + foam * 0.05;
          gl_FragColor = vec4(col, alpha);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }
      `,
    });
    this.mesh = new THREE.Mesh(geo, this.material);
    this.mesh.rotation.x = -Math.PI / 2;
    this.mesh.position.set(0, WORLD.waterLevel, 0);
    this.mesh.renderOrder = 2;
    this.mesh.frustumCulled = false;
    this.mesh.receiveShadow = false;
    scene.add(this.mesh);
  }

  update(time, env) {
    const u = this.material.uniforms;
    u.uTime.value = time;
    if (env) {
      u.uSunDir.value.copy(env.sunDir);
      u.uSunColor.value.copy(env.sunColor);
      u.uSkyColor.value.copy(env.waterSkyColor);
      u.uFogColor.value.copy(env.fogColor);
      u.uFogNear.value = env.fogNear;
      u.uFogFar.value = env.fogFar;
      u.uDeepColor.value.copy(env.waterDeep);
      u.uShallowColor.value.copy(env.waterShallow);
      u.uGlint.value = env.waterGlint;
    }
  }
}
