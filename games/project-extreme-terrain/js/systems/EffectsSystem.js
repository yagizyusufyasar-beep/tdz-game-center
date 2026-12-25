// Pooled GPU point particles: mud, dust, water splashes, snow, exhaust, debris and sparks.
import * as THREE from 'three';
import { clamp, lerp } from '../core/MathUtils.js';

const MAX = 800;

export class EffectsSystem {
  constructor(scene) {
    this.scene = scene;
    this.particles = [];
    const geo = new THREE.BufferGeometry();
    this.positions = new Float32Array(MAX * 3);
    this.colors = new Float32Array(MAX * 3);
    this.sizes = new Float32Array(MAX);
    this.alphas = new Float32Array(MAX);
    geo.setAttribute('position', new THREE.BufferAttribute(this.positions, 3).setUsage(THREE.DynamicDrawUsage));
    geo.setAttribute('aColor', new THREE.BufferAttribute(this.colors, 3).setUsage(THREE.DynamicDrawUsage));
    geo.setAttribute('aSize', new THREE.BufferAttribute(this.sizes, 1).setUsage(THREE.DynamicDrawUsage));
    geo.setAttribute('aAlpha', new THREE.BufferAttribute(this.alphas, 1).setUsage(THREE.DynamicDrawUsage));
    geo.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 5000);
    this.material = new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, depthTest: true,
      uniforms: {},
      vertexShader: /* glsl */`
        attribute vec3 aColor; attribute float aSize; attribute float aAlpha;
        varying vec3 vColor; varying float vAlpha;
        void main() {
          vColor = aColor; vAlpha = aAlpha;
          vec4 mv = modelViewMatrix * vec4(position, 1.0);
          gl_PointSize = clamp(aSize * (520.0 / max(1.0, -mv.z)), 1.0, 110.0);
          gl_Position = projectionMatrix * mv;
        }
      `,
      fragmentShader: /* glsl */`
        precision highp float;
        varying vec3 vColor; varying float vAlpha;
        void main() {
          vec2 p = gl_PointCoord - vec2(0.5);
          float d = length(p);
          if (d > 0.5) discard;
          float soft = smoothstep(0.5, 0.08, d);
          gl_FragColor = vec4(vColor, soft * vAlpha);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }
      `,
    });
    this.points = new THREE.Points(geo, this.material);
    this.points.frustumCulled = false;
    this.points.renderOrder = 4;
    scene.add(this.points);
    this._col = new THREE.Color();
    this._acc = { mud: 0, dust: 0, snow: 0, water: 0, exhaust: 0 };
  }

  _spawn(x, y, z, vx, vy, vz, life, size, r, g, b, gravity = -9.8, drag = 0.6, fadeIn = 0.05) {
    if (this.particles.length >= MAX) {
      // Recycle the oldest-ish slot (first).
      this.particles.shift();
    }
    this.particles.push({ x, y, z, vx, vy, vz, life, maxLife: life, size, r, g, b, gravity, drag, fadeIn });
  }

  spawnMud(pos, dir, count = 6, power = 1) {
    for (let i = 0; i < count; i++) {
      const s = 0.7 + Math.random() * 0.9;
      this._spawn(
        pos.x + (Math.random() - 0.5) * 0.3, pos.y + 0.1, pos.z + (Math.random() - 0.5) * 0.3,
        (dir.x * 0.4 + (Math.random() - 0.5) * 2.4) * power * s, (1.4 + Math.random() * 2.6) * power * s, (dir.z * 0.4 + (Math.random() - 0.5) * 2.4) * power * s,
        0.7 + Math.random() * 0.6, 0.14 + Math.random() * 0.16, 0.16, 0.115, 0.07, -11.5, 0.4);
    }
  }

  spawnDust(pos, dir, count = 4, color = [0.62, 0.54, 0.4], power = 1) {
    for (let i = 0; i < count; i++) {
      const s = 0.6 + Math.random() * 0.8;
      this._spawn(
        pos.x + (Math.random() - 0.5) * 0.7, pos.y + 0.15 + Math.random() * 0.15, pos.z + (Math.random() - 0.5) * 0.7,
        (dir.x * 0.3 + (Math.random() - 0.5) * 1.2) * power * s, (0.35 + Math.random() * 0.9) * power * s, (dir.z * 0.3 + (Math.random() - 0.5) * 1.2) * power * s,
        1.2 + Math.random() * 1.1, 0.45 + Math.random() * 0.5, color[0], color[1], color[2], 0.3, 1.2, 0.2);
    }
  }

  spawnSnow(pos, dir, count = 4, power = 1) {
    for (let i = 0; i < count; i++) {
      this._spawn(
        pos.x + (Math.random() - 0.5) * 0.5, pos.y + 0.12, pos.z + (Math.random() - 0.5) * 0.5,
        (dir.x * 0.2 + (Math.random() - 0.5) * 1.8) * power, (0.7 + Math.random() * 1.6) * power, (dir.z * 0.2 + (Math.random() - 0.5) * 1.8) * power,
        0.7 + Math.random() * 0.7, 0.2 + Math.random() * 0.25, 0.86, 0.92, 0.97, -3.5, 0.8, 0.08);
    }
  }

  spawnWater(pos, dir, count = 8, power = 1) {
    for (let i = 0; i < count; i++) {
      const spread = 2.6 * power;
      this._spawn(
        pos.x + (Math.random() - 0.5) * 0.8, pos.y + 0.15, pos.z + (Math.random() - 0.5) * 0.8,
        (dir.x * 0.5 + (Math.random() - 0.5) * spread), (1.8 + Math.random() * 3.2) * power, (dir.z * 0.5 + (Math.random() - 0.5) * spread),
        0.6 + Math.random() * 0.5, 0.12 + Math.random() * 0.2, 0.72, 0.86, 0.92, -11.0, 0.25, 0.02);
    }
    // Mist puffs.
    for (let i = 0; i < Math.ceil(count * 0.4); i++) {
      this._spawn(
        pos.x + (Math.random() - 0.5) * 0.9, pos.y + 0.3, pos.z + (Math.random() - 0.5) * 0.9,
        (dir.x * 0.2 + (Math.random() - 0.5) * 1.2), 0.6 + Math.random() * 1.0, (dir.z * 0.2 + (Math.random() - 0.5) * 1.2),
        0.9 + Math.random() * 0.6, 0.5 + Math.random() * 0.4, 0.82, 0.9, 0.94, 0.25, 1.3, 0.25);
    }
  }

  spawnExhaust(pos, dir, load = 0.5, turbo = 0.3) {
    const dark = 0.24 + load * 0.16 - turbo * 0.08;
    this._spawn(
      pos.x + (Math.random() - 0.5) * 0.06, pos.y, pos.z + (Math.random() - 0.5) * 0.06,
      dir.x * (0.8 + load) + (Math.random() - 0.5) * 0.25, dir.y * 0.3 + 0.35 + Math.random() * 0.35, dir.z * (0.8 + load) + (Math.random() - 0.5) * 0.25,
      0.7 + Math.random() * 0.5, 0.24 + Math.random() * 0.18 + load * 0.1, dark, dark * 0.98, dark * 0.95, 0.55, 1.4, 0.12);
  }

  spawnSparks(pos, count = 10) {
    for (let i = 0; i < count; i++) {
      const a = Math.random() * 6.28;
      this._spawn(pos.x, pos.y, pos.z, Math.cos(a) * (1 + Math.random() * 3), 1 + Math.random() * 3, Math.sin(a) * (1 + Math.random() * 3), 0.25 + Math.random() * 0.25, 0.07 + Math.random() * 0.05, 1.0, 0.62, 0.2, -9.5, 0.2, 0.0);
    }
  }

  spawnLeaves(pos, count = 6) {
    for (let i = 0; i < count; i++) {
      this._spawn(pos.x + (Math.random() - 0.5) * 2, pos.y + Math.random() * 2.5, pos.z + (Math.random() - 0.5) * 2, (Math.random() - 0.5) * 2.4, 0.5 + Math.random() * 1.2, (Math.random() - 0.5) * 2.4, 1.4 + Math.random(), 0.16 + Math.random() * 0.12, 0.3 + Math.random() * 0.2, 0.45, 0.17, -2.2, 1.2, 0.05);
    }
  }

  spawnSnowBurst(pos, count = 16) {
    for (let i = 0; i < count; i++) {
      const a = Math.random() * 6.28;
      this._spawn(pos.x + Math.cos(a) * Math.random(), pos.y + 0.2, pos.z + Math.sin(a) * Math.random(), Math.cos(a) * (0.8 + Math.random() * 2.2), 1 + Math.random() * 2.2, Math.sin(a) * (0.8 + Math.random() * 2.2), 0.9 + Math.random() * 0.8, 0.35 + Math.random() * 0.5, 0.9, 0.95, 1.0, -3.0, 1.0, 0.1);
    }
  }

  update(dt) {
    const ps = this.particles;
    let n = 0;
    for (let i = ps.length - 1; i >= 0; i--) {
      const p = ps[i];
      p.life -= dt;
      if (p.life <= 0) { ps.splice(i, 1); continue; }
      p.vy += p.gravity * dt;
      const dr = Math.exp(-p.drag * dt);
      p.vx *= dr; p.vz *= dr; if (p.gravity > 0 || p.gravity < 0 && p.b < 0.5 && p.drag > 1.0) p.vy *= dr;
      p.x += p.vx * dt; p.y += p.vy * dt; p.z += p.vz * dt;
    }
    const count = Math.min(ps.length, MAX);
    for (let i = 0; i < count; i++) {
      const p = ps[i];
      const i3 = i * 3;
      this.positions[i3] = p.x; this.positions[i3 + 1] = p.y; this.positions[i3 + 2] = p.z;
      this.colors[i3] = p.r; this.colors[i3 + 1] = p.g; this.colors[i3 + 2] = p.b;
      const age = 1 - p.life / p.maxLife;
      const aIn = p.fadeIn > 0 ? clamp(age / p.fadeIn, 0, 1) : 1;
      this.alphas[i] = clamp(aIn * (1 - age) * (1 - age) * 0.95, 0, 1);
      this.sizes[i] = p.size * (0.7 + age * 1.3);
    }
    const geo = this.points.geometry;
    geo.setDrawRange(0, count);
    geo.attributes.position.needsUpdate = true;
    geo.attributes.aColor.needsUpdate = true;
    geo.attributes.aSize.needsUpdate = true;
    geo.attributes.aAlpha.needsUpdate = true;
  }
}
