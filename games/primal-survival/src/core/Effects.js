// Pooled visual effects: particles, damage numbers, tracers, shockwave rings and camera shake.
import * as THREE from 'three';
import { rand, clamp, projectToScreen } from './Utils.js';

const MAX_PARTICLES = 1100;

export class Effects {
  constructor(game) {
    this.game = game;
    this.scene = game.scene;
    this.particles = [];
    this.pool = [];
    this.shakeAmt = 0;
    this.shakeTime = 0;
    this.numbers = [];
    this.numberPool = [];
    this.numberRoot = null;
    this.tracers = [];
    this.rings = [];
    this._initParticles();
    this._initTracers();
    this._initRings();
  }

  _initParticles() {
    this.pGeo = new THREE.BufferGeometry();
    this.pPos = new Float32Array(MAX_PARTICLES * 3);
    this.pCol = new Float32Array(MAX_PARTICLES * 3);
    this.pSize = new Float32Array(MAX_PARTICLES);
    this.pAlpha = new Float32Array(MAX_PARTICLES);
    this.pGeo.setAttribute('position', new THREE.BufferAttribute(this.pPos, 3));
    this.pGeo.setAttribute('aColor', new THREE.BufferAttribute(this.pCol, 3));
    this.pGeo.setAttribute('aSize', new THREE.BufferAttribute(this.pSize, 1));
    this.pGeo.setAttribute('aAlpha', new THREE.BufferAttribute(this.pAlpha, 1));
    const mat = new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, blending: THREE.NormalBlending,
      uniforms: { uScale: { value: 1 } },
      vertexShader: `attribute vec3 aColor; attribute float aSize; attribute float aAlpha; varying vec3 vColor; varying float vAlpha; uniform float uScale;
        void main(){ vColor=aColor; vAlpha=aAlpha; vec4 mv=modelViewMatrix*vec4(position,1.0); gl_PointSize=clamp(aSize*uScale*300.0/max(1.0,-mv.z),1.0,90.0); gl_Position=projectionMatrix*mv; }`,
      fragmentShader: `varying vec3 vColor; varying float vAlpha;
        void main(){ vec2 c=gl_PointCoord-0.5; float d=length(c); if(d>0.5) discard; float a=smoothstep(0.5,0.12,d)*vAlpha; gl_FragColor=vec4(vColor,a); }`
    });
    this.pMat = mat;
    this.pPoints = new THREE.Points(this.pGeo, mat);
    this.pPoints.frustumCulled = false;
    this.pPoints.renderOrder = 5;
    this.scene.add(this.pPoints);
  }

  _initTracers() {
    for (let i = 0; i < 18; i++) {
      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(6), 3));
      const mat = new THREE.LineBasicMaterial({ color: 0xffe0a0, transparent: true, opacity: 0, depthWrite: false });
      const line = new THREE.Line(geo, mat);
      line.frustumCulled = false; line.visible = false;
      this.scene.add(line);
      this.tracers.push({ line, life: 0, maxLife: 0.18 });
    }
    this.tracerIdx = 0;
  }

  _initRings() {
    const geo = new THREE.RingGeometry(0.72, 1, 40);
    geo.rotateX(-Math.PI / 2);
    for (let i = 0; i < 8; i++) {
      const mat = new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0, depthWrite: false, side: THREE.DoubleSide });
      const mesh = new THREE.Mesh(geo, mat); mesh.visible = false; mesh.renderOrder = 4;
      this.scene.add(mesh);
      this.rings.push({ mesh, life: 0, maxLife: 0.5, r0: 0.5, r1: 5 });
    }
    this.ringIdx = 0;
  }

  setScene(scene) {
    this.scene = scene;
    scene.add(this.pPoints); scene.add(this.pPoints);
    this.tracers.forEach((t) => scene.add(t.line));
    this.rings.forEach((r) => scene.add(r.mesh));
  }

  _spawnParticle(x, y, z, vx, vy, vz, life, size, r, g, b, gravity = -9, drag = 1.5, grow = 0) {
    if (this.particles.length >= MAX_PARTICLES) return;
    const p = this.pool.pop() || {};
    p.x = x; p.y = y; p.z = z; p.vx = vx; p.vy = vy; p.vz = vz; p.life = life; p.maxLife = life; p.size = size; p.r = r; p.g = g; p.b = b; p.gravity = gravity; p.drag = drag; p.grow = grow;
    this.particles.push(p);
  }

  burst(pos, opts = {}) {
    const count = opts.count || 10;
    const colors = opts.colors || [opts.color || 0xffffff];
    const c = new THREE.Color();
    for (let i = 0; i < count; i++) {
      c.set(colors[Math.floor(Math.random() * colors.length)]);
      const sp = (opts.speed || 3) * rand(0.35, 1);
      const theta = rand(0, Math.PI * 2), phi = Math.acos(rand(-0.2, 1));
      let vx = Math.sin(phi) * Math.cos(theta) * sp, vz = Math.sin(phi) * Math.sin(theta) * sp, vy = Math.cos(phi) * sp * (opts.up ?? 0.8);
      if (opts.dir) { vx += opts.dir.x * (opts.dirSpeed || 0); vy += opts.dir.y * (opts.dirSpeed || 0); vz += opts.dir.z * (opts.dirSpeed || 0); }
      const j = opts.spread || 0.25;
      this._spawnParticle(pos.x + rand(-j, j), pos.y + rand(-j * 0.5, j), pos.z + rand(-j, j), vx, vy + (opts.upBias || 0), vz, (opts.life || 0.7) * rand(0.65, 1.15), (opts.size || 0.3) * rand(0.7, 1.3), c.r, c.g, c.b, opts.gravity ?? -8, opts.drag ?? 1.4, opts.grow || 0);
    }
  }

  dust(pos, n = 6) { this.burst(pos, { count: n, colors: [0xcdbfa5, 0xa8987f, 0xe2d7c0], speed: 1.3, life: 0.75, size: 0.42, gravity: -0.4, up: 0.6, grow: 1.2, spread: 0.35 }); }
  splash(pos, n = 16, scale = 1) { this.burst(pos, { count: n, colors: [0xbfe8f5, 0x7cc7e0, 0xffffff, 0x4aa3c4], speed: 4.2 * scale, life: 0.85, size: 0.3 * scale, gravity: -11, up: 1.1, spread: 0.4 * scale }); }
  blood(pos, n = 8, dir) { this.burst(pos, { count: n, colors: [0xa8322a, 0x7d1f1c, 0xd0533e], speed: 3.2, life: 0.55, size: 0.22, gravity: -13, dir, dirSpeed: 2.5, spread: 0.2 }); }
  sparks(pos, n = 8) { this.burst(pos, { count: n, colors: [0xffe08a, 0xffb347, 0xffffff], speed: 5, life: 0.4, size: 0.16, gravity: -10, spread: 0.1 }); }
  leaves(pos, n = 8) { this.burst(pos, { count: n, colors: [0x7cba63, 0x4f8f4d, 0xa7d36c, 0x3f7440], speed: 2.4, life: 1.1, size: 0.28, gravity: -2.5, up: 1.2, spread: 0.5, drag: 2.2 }); }
  embers(pos, n = 10) { this.burst(pos, { count: n, colors: [0xffb347, 0xff6b2c, 0xffe08a], speed: 2.2, life: 1.2, size: 0.17, gravity: 1.2, up: 1.0, spread: 0.25, drag: 0.8 }); }
  smoke(pos, n = 6, color = 0x555555) { this.burst(pos, { count: n, colors: [color, 0x888888, 0x333333], speed: 1.2, life: 2.0, size: 0.8, gravity: 0.9, up: 0.8, spread: 0.4, drag: 0.7, grow: 1.6 }); }
  heal(pos, n = 12) { this.burst(pos, { count: n, colors: [0x9be8a8, 0xd8ffd0, 0x64c97a], speed: 1.6, life: 1.1, size: 0.24, gravity: 1.8, up: 1.0, spread: 0.5, drag: 0.5 }); }
  fire(pos, n = 8, scale = 1) { this.burst(pos, { count: n, colors: [0xff9d3b, 0xffcf5c, 0xff5a1f, 0xffe9a8], speed: 1.4 * scale, life: 0.75, size: 0.38 * scale, gravity: 2.2, up: 1.0, spread: 0.25 * scale, drag: 1.2 }); }
  sparkle(pos, colors = [0x9ee7ff, 0xffffff, 0x7fcf9a]) { this.burst(pos, { count: 14, colors, speed: 2.2, life: 1.2, size: 0.2, gravity: 0.6, up: 0.8, spread: 0.4, drag: 1.1 }); }

  ring(pos, color = 0xffcf6e, r0 = 0.5, r1 = 5, life = 0.45) {
    const r = this.rings[this.ringIdx++ % this.rings.length];
    r.mesh.position.copy(pos); r.mesh.material.color.set(color); r.mesh.visible = true;
    r.life = life; r.maxLife = life; r.r0 = r0; r.r1 = r1; r.mesh.scale.setScalar(r0);
  }

  tracer(from, to, color = 0xffe0a0, life = 0.16) {
    const t = this.tracers[this.tracerIdx++ % this.tracers.length];
    const arr = t.line.geometry.attributes.position.array;
    arr[0] = from.x; arr[1] = from.y; arr[2] = from.z; arr[3] = to.x; arr[4] = to.y; arr[5] = to.z;
    t.line.geometry.attributes.position.needsUpdate = true;
    t.line.material.color.set(color); t.line.material.opacity = 0.85; t.line.visible = true; t.life = life; t.maxLife = life;
  }

  damageNumber(pos, text, type = 'normal', crit = false) {
    const root = document.getElementById('damage-numbers');
    if (!root) return;
    let item = this.numberPool.pop();
    if (!item) { const el = document.createElement('div'); el.className = 'dmg-number'; root.appendChild(el); item = { el }; }
    item.el.className = `dmg-number dmg-${type}${crit ? ' crit' : ''}`;
    item.el.textContent = text;
    item.el.style.display = 'block';
    item.pos = pos.clone();
    item.life = crit ? 1.25 : 0.95; item.maxLife = item.life;
    item.ox = rand(-22, 22); item.oy = rand(-8, 8);
    this.numbers.push(item);
  }

  shake(amount) { this.shakeAmt = clamp(this.shakeAmt + amount, 0, 1.2); }

  getShake(dt) {
    if (this.shakeAmt < 0.001) return { x: 0, y: 0, roll: 0 };
    this.shakeTime += dt * 38;
    const a = this.shakeAmt;
    this.shakeAmt *= Math.exp(-dt * 6.5);
    return { x: Math.sin(this.shakeTime * 1.7) * a * 0.22, y: Math.cos(this.shakeTime * 2.3) * a * 0.18, roll: Math.sin(this.shakeTime * 1.1) * a * 0.035 };
  }

  update(dt) {
    // particles
    const ps = this.particles;
    for (let i = ps.length - 1; i >= 0; i--) {
      const p = ps[i];
      p.life -= dt;
      if (p.life <= 0) { this.pool.push(p); ps[i] = ps[ps.length - 1]; ps.pop(); continue; }
      p.vy += p.gravity * dt;
      const d = Math.exp(-p.drag * dt);
      p.vx *= d; p.vy *= p.gravity > 0 ? 1 : d; p.vz *= d;
      p.x += p.vx * dt; p.y += p.vy * dt; p.z += p.vz * dt;
      if (p.grow) p.size += p.grow * dt;
    }
    for (let i = 0; i < MAX_PARTICLES; i++) {
      if (i < ps.length) {
        const p = ps[i]; const k = p.life / p.maxLife;
        this.pPos[i * 3] = p.x; this.pPos[i * 3 + 1] = p.y; this.pPos[i * 3 + 2] = p.z;
        this.pCol[i * 3] = p.r; this.pCol[i * 3 + 1] = p.g; this.pCol[i * 3 + 2] = p.b;
        this.pSize[i] = p.size; this.pAlpha[i] = Math.min(1, k * 2.2) * (k > 0.85 ? (1 - k) / 0.15 : 1);
      } else { this.pSize[i] = 0; this.pAlpha[i] = 0; }
    }
    this.pGeo.setDrawRange(0, ps.length);
    this.pGeo.attributes.position.needsUpdate = true; this.pGeo.attributes.aColor.needsUpdate = true;
    this.pGeo.attributes.aSize.needsUpdate = true; this.pGeo.attributes.aAlpha.needsUpdate = true;

    // tracers
    for (const t of this.tracers) {
      if (t.life > 0) { t.life -= dt; t.line.material.opacity = Math.max(0, t.life / t.maxLife) * 0.85; if (t.life <= 0) t.line.visible = false; }
    }
    // rings
    for (const r of this.rings) {
      if (r.life > 0) {
        r.life -= dt; const k = 1 - Math.max(0, r.life / r.maxLife);
        r.mesh.scale.setScalar(r.r0 + (r.r1 - r.r0) * (1 - Math.pow(1 - k, 2.2)));
        r.mesh.material.opacity = (1 - k) * 0.75;
        if (r.life <= 0) r.mesh.visible = false;
      }
    }
    // damage numbers
    const cam = this.game.camera; const w = window.innerWidth, h = window.innerHeight;
    for (let i = this.numbers.length - 1; i >= 0; i--) {
      const n = this.numbers[i]; n.life -= dt;
      if (n.life <= 0) { n.el.style.display = 'none'; this.numberPool.push(n); this.numbers.splice(i, 1); continue; }
      const k = n.life / n.maxLife;
      const v = n.pos.clone().project(cam);
      if (v.z > 1 || v.z < -1) { n.el.style.opacity = '0'; continue; }
      const x = (v.x * 0.5 + 0.5) * w + n.ox;
      const y = (-v.y * 0.5 + 0.5) * h + n.oy - (1 - k) * 54;
      n.el.style.transform = `translate(-50%,-50%) translate(${x.toFixed(1)}px,${y.toFixed(1)}px) scale(${(0.85 + Math.min(0.25, (1 - k) * 1.4)).toFixed(2)})`;
      n.el.style.opacity = String(Math.min(1, k * 2.4));
    }
  }
}
