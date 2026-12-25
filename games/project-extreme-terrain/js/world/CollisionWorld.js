// Fast 2D collision world for buildings, bridge railings, boulders and tree trunks.
import * as THREE from 'three';
import { clamp } from '../core/MathUtils.js';

const CELL = 24;
const _n = new THREE.Vector3();
const _cp = new THREE.Vector3();

class SpatialHash {
  constructor(cell = CELL) { this.cell = cell; this.map = new Map(); }
  _key(ix, iz) { return ix * 73856093 ^ iz * 19349663; }
  insert(item) {
    const ix = Math.floor(item.x / this.cell), iz = Math.floor(item.z / this.cell);
    const k = this._key(ix, iz);
    let arr = this.map.get(k);
    if (!arr) { arr = []; this.map.set(k, arr); }
    arr.push(item);
  }
  query(x, z, r, out) {
    out.length = 0;
    const c = this.cell;
    const x0 = Math.floor((x - r) / c), x1 = Math.floor((x + r) / c);
    const z0 = Math.floor((z - r) / c), z1 = Math.floor((z + r) / c);
    for (let ix = x0; ix <= x1; ix++) for (let iz = z0; iz <= z1; iz++) {
      const arr = this.map.get(this._key(ix, iz));
      if (arr) for (let i = 0; i < arr.length; i++) out.push(arr[i]);
    }
    return out;
  }
}

export class CollisionWorld {
  constructor(terrain) {
    this.terrain = terrain;
    this.boxes = [];
    this.circles = new SpatialHash(CELL);
    this.circleCount = 0;
    this._near = [];
    this._probes = [];
  }

  /** Oriented 2D box: half extents hx (local X), hz (local Z), rotated by yaw around Y. */
  addBox(x, z, hx, hz, yaw = 0, tag = 'structure', opts = {}) {
    this.boxes.push({ x, z, hx, hz, yaw, cos: Math.cos(yaw), sin: Math.sin(yaw), tag, damage: opts.damage ?? 1, height: opts.height ?? 4 });
  }

  addCircle(x, z, r, tag = 'prop', opts = {}) {
    this.circles.insert({ x, z, r, tag, damage: opts.damage ?? 0.8, anchorId: opts.anchorId ?? null });
    this.circleCount++;
  }

  resolveVehicle(v) {
    const def = v.def, q = v.quat, pos = v.pos;
    // Build longitudinal probe points along the collision capsule.
    const radius = def.colliderHalfWidth * 0.9;
    const halfLen = def.colliderHalfLength;
    const span = Math.max(0.5, halfLen - radius);
    const count = halfLen > 3.0 ? 3 : 2;
    const probes = [];
    for (let i = 0; i < count; i++) {
      const lz = -span + (2 * span) * (i / (count - 1));
      // Transform the COM-local probe (0, 0, lz) into world space via the body quaternion.
      _n.set(0, 0, lz).applyQuaternion(q);
      probes.push({ x: pos.x + _n.x, z: pos.z + _n.z, lz });
    }
    const near = this.circles.query(pos.x, pos.z, halfLen + 2, this._near);
    let hits = 0, maxImpact = 0, impactPart = 'body', impactTag = 'prop';

    const resolveHit = (nx, nz, pen, hit, damageMult) => {
      // Push out.
      pos.x += nx * pen * 0.55;
      pos.z += nz * pen * 0.55;
      // Contact point at circle centre projected to obstacle surface at chassis height.
      _cp.set(hit.px - nx * radius, pos.y - v.layout.hCom + 0.55, hit.pz - nz * radius);
      // Relative velocity at contact.
      _n.set(nx, 0, nz);
      const r = new THREE.Vector3().subVectors(_cp, pos);
      const vc = new THREE.Vector3().crossVectors(v.angVel, r).add(v.vel);
      const vn = vc.dot(_n);
      hits++;
      if (vn < 0) {
        const impact = -vn;
        // Smooth push impulse.
        const j = -(1.08) * vn * v.stats.mass * 0.42;
        v.vel.addScaledVector(_n, j / v.stats.mass);
        // Rotational effect.
        const tq = new THREE.Vector3().crossVectors(r, _n).multiplyScalar(j * 0.55);
        v._applyWorldTorqueImpulse(tq);
        // Tangential friction damping.
        v.vel.x *= (1 - 0.04); v.vel.z *= (1 - 0.04);
        if (impact > 2.6) {
          if (impact > maxImpact) {
            maxImpact = impact;
            impactPart = hit.lz > halfLen * 0.2 ? 'front' : (hit.lz < -halfLen * 0.2 ? 'rear' : 'side');
            impactTag = hit.tag;
          }
        }
      }
      // Positional velocity correction: remove residual inward component.
      const vn2 = v.vel.x * nx + v.vel.z * nz;
      if (vn2 < 0) { v.vel.x -= nx * vn2 * 0.35; v.vel.z -= nz * vn2 * 0.35; }
    };

    // Circles (trees, rocks, poles...).
    for (const pr of probes) {
      for (let i = 0; i < near.length; i++) {
        const o = near[i];
        const dx = pr.x - o.x, dz = pr.z - o.z;
        const minD = radius + o.r;
        const d2 = dx * dx + dz * dz;
        if (d2 >= minD * minD || d2 < 1e-8) continue;
        const d = Math.sqrt(d2);
        const nx = dx / d, nz = dz / d;
        const pen = minD - d;
        resolveHit(nx, nz, pen, { px: pr.x, pz: pr.z, lz: pr.lz }, o.damage, o.tag);
      }
    }
    // Oriented boxes.
    for (const pr of probes) {
      for (let i = 0; i < this.boxes.length; i++) {
        const b = this.boxes[i];
        // Quick reject.
        const reach = Math.max(b.hx, b.hz) + radius + 1;
        if (Math.abs(pr.x - b.x) > reach || Math.abs(pr.z - b.z) > reach) continue;
        const dx0 = pr.x - b.x, dz0 = pr.z - b.z;
        // World -> box local (inverse yaw rotation around Y).
        const lx = dx0 * b.cos - dz0 * b.sin;
        const lz = dx0 * b.sin + dz0 * b.cos;
        const cx = clamp(lx, -b.hx, b.hx), cz = clamp(lz, -b.hz, b.hz);
        let ddx = lx - cx, ddz = lz - cz;
        let d2 = ddx * ddx + ddz * ddz;
        let nxL, nzL, pen;
        if (d2 > 1e-9) {
          if (d2 >= radius * radius) continue;
          const d = Math.sqrt(d2);
          nxL = ddx / d; nzL = ddz / d; pen = radius - d;
        } else {
          // Probe centre inside box: push out via nearest face.
          const px = b.hx - Math.abs(lx), pz = b.hz - Math.abs(lz);
          if (px < pz) { nxL = Math.sign(lx) || 1; nzL = 0; pen = px + radius; }
          else { nxL = 0; nzL = Math.sign(lz) || 1; pen = pz + radius; }
        }
        // Box local normal -> world.
        const nx = nxL * b.cos + nzL * b.sin;
        const nz = -nxL * b.sin + nzL * b.cos;
        resolveHit(nx, nz, pen, { px: pr.x, pz: pr.z, lz: pr.lz }, b.damage, b.tag);
      }
    }

    if (maxImpact > 2.6 && v._bodyHitCooldown <= 0) {
      v._bodyHitCooldown = 0.4;
      const resist = v.def.style === 'heavy' || v.def.style === 'military' ? 1.25 : 1.45;
      const dmg = (maxImpact - 2.3) * resist / Math.max(0.75, v.stats.mass / 1900) * 1.7;
      v.damagePart(impactPart === 'rear' ? 'body' : impactPart, dmg, 'collision with ' + impactTag);
      v.emit('collision', { strength: maxImpact, tag: impactTag, part: impactPart });
    }
  }
}
