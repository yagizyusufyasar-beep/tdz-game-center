// Persistent wheel tracks / skid marks on sand, mud, snow, dirt and during heavy wheelspin.
import * as THREE from 'three';

const MAX_QUADS = 900;

export class SkidMarks {
  constructor(scene) {
    this.max = MAX_QUADS;
    this.write = 0;
    const pos = new Float32Array(MAX_QUADS * 4 * 3);
    const col = new Float32Array(MAX_QUADS * 4 * 3);
    const idx = new Uint32Array(MAX_QUADS * 6);
    for (let q = 0; q < MAX_QUADS; q++) {
      const b = q * 4, i = q * 6;
      idx[i] = b; idx[i + 1] = b + 1; idx[i + 2] = b + 2;
      idx[i + 3] = b + 1; idx[i + 4] = b + 3; idx[i + 5] = b + 2;
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3).setUsage(THREE.DynamicDrawUsage));
    geo.setAttribute('color', new THREE.BufferAttribute(col, 3).setUsage(THREE.DynamicDrawUsage));
    geo.setIndex(new THREE.BufferAttribute(idx, 1));
    geo.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 5000);
    this.geo = geo;
    this.mat = new THREE.MeshBasicMaterial({
      vertexColors: true, transparent: true, opacity: 0.56, depthWrite: false, side: THREE.DoubleSide,
      polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4, toneMapped: true,
    });
    this.mesh = new THREE.Mesh(geo, this.mat);
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 1;
    scene.add(this.mesh);
    this.last = [];
    this._c = new THREE.Color();
    this.colors = {
      sand: new THREE.Color(0x5d482f), mud: new THREE.Color(0x2f251b), swamp: new THREE.Color(0x241f18),
      snow: new THREE.Color(0x8da2b8), dirt: new THREE.Color(0x4b3a29), gravel: new THREE.Color(0x4d463b),
      skid: new THREE.Color(0x161719),
    };
    this.physicsRef = null;
  }

  reset() { this.last = []; this.physicsRef = null; }
  clear() {
    this.reset(); this.write = 0;
    this.geo.attributes.position.array.fill(0);
    this.geo.attributes.color.array.fill(0);
    this.geo.attributes.position.needsUpdate = true;
    this.geo.attributes.color.needsUpdate = true;
  }

  _addQuad(ax, ay, az, alx, alz, bx, by, bz, blx, blz, width, color) {
    const p = this.geo.attributes.position.array, c = this.geo.attributes.color.array;
    const q = this.write;
    this.write = (this.write + 1) % this.max;
    const o = q * 12, hw = width * 0.5;
    // a-left, a-right, b-left, b-right
    p[o] = ax + alx * hw; p[o + 1] = ay; p[o + 2] = az + alz * hw;
    p[o + 3] = ax - alx * hw; p[o + 4] = ay; p[o + 5] = az - alz * hw;
    p[o + 6] = bx + blx * hw; p[o + 7] = by; p[o + 8] = bz + blz * hw;
    p[o + 9] = bx - blx * hw; p[o + 10] = by; p[o + 11] = bz - blz * hw;
    for (let k = 0; k < 4; k++) {
      c[o + k * 3] = color.r; c[o + k * 3 + 1] = color.g; c[o + k * 3 + 2] = color.b;
    }
    this.geo.attributes.position.needsUpdate = true;
    this.geo.attributes.color.needsUpdate = true;
  }

  update(dt, physics) {
    if (!physics) return;
    if (this.physicsRef !== physics) { this.physicsRef = physics; this.last = []; }
    const W = physics.layout.W;
    const wheels = physics.wheels;
    for (let i = 0; i < wheels.length; i++) {
      const w = wheels[i];
      if (!w.contact || !w.surface) { this.last[i] = null; continue; }
      const type = w.surface.type;
      const slip = Math.abs(w.slipK || 0) + Math.abs(w.slipA || 0);
      let col = null, width = W * 0.9;
      if (type === 'sand') col = this.colors.sand;
      else if (type === 'mud') col = this.colors.mud;
      else if (type === 'swamp') col = this.colors.swamp;
      else if (type === 'snow') col = this.colors.snow;
      else if (type === 'dirt') col = this.colors.dirt;
      else if (type === 'gravel') col = this.colors.gravel;
      else if ((type === 'asphalt' || type === 'bridge' || type === 'rock_trail') && slip > 0.35 && Math.abs(w.vLongC) > 1.2) { col = this.colors.skid; width = W * 0.82; }
      if (!col) { this.last[i] = null; continue; }
      const cp = w.contactPoint;
      const cur = { x: cp.x, z: cp.z, y: cp.y + 0.095, lx: w.wheelLeft.x, lz: w.wheelLeft.z };
      const prev = this.last[i];
      if (!prev) { this.last[i] = cur; continue; }
      const dx = cur.x - prev.x, dz = cur.z - prev.z, d = Math.hypot(dx, dz);
      if (d > 4.0) { this.last[i] = cur; continue; }
      if (d < 0.42) continue;
      this._addQuad(prev.x, prev.y, prev.z, prev.lx, prev.lz, cur.x, cur.y, cur.z, cur.lx, cur.lz, width, col);
      this.last[i] = cur;
    }
  }
}
