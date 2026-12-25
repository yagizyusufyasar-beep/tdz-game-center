// On-foot explorer with procedural character model and simple kinematic terrain walking.
import * as THREE from 'three';
import { clamp, damp, TAU } from '../core/MathUtils.js';
import { getMaterials } from '../world/Materials.js';

export class PlayerController {
  constructor(scene, terrain, opts = {}) {
    this.scene = scene;
    this.terrain = terrain;
    this.pos = new THREE.Vector3(opts.x ?? -812, 0, opts.z ?? 499);
    this.yaw = opts.yaw ?? Math.PI;
    this.vy = 0;
    this.speed = 0;
    this.walkPhase = 0;
    this.sprinting = false;
    this.group = new THREE.Group();
    this.group.name = 'player';
    scene.add(this.group);
    this._buildModel();
    this.placeAt(this.pos.x, this.pos.z, this.yaw);
  }

  _buildModel() {
    const M = getMaterials();
    const jacket = new THREE.MeshStandardMaterial({ color: 0xd26024, roughness: 0.82 });
    const jacketDark = new THREE.MeshStandardMaterial({ color: 0x8f3d1a, roughness: 0.86 });
    const pants = new THREE.MeshStandardMaterial({ color: 0x2f3a44, roughness: 0.9 });
    const boots = new THREE.MeshStandardMaterial({ color: 0x2a231d, roughness: 0.9 });
    const skin = new THREE.MeshStandardMaterial({ color: 0xd4a17c, roughness: 0.8 });
    const beanie = new THREE.MeshStandardMaterial({ color: 0x2f4a3b, roughness: 0.95 });
    const pack = new THREE.MeshStandardMaterial({ color: 0x4a513c, roughness: 0.92 });
    const add = (geo, mat, x, y, z, parent = this.group) => { const m = new THREE.Mesh(geo, mat); m.position.set(x, y, z); m.castShadow = true; m.receiveShadow = true; parent.add(m); return m; };
    // Legs (pivot at hip).
    const mkLeg = (side) => {
      const g = new THREE.Group(); g.position.set(side * 0.14, 0.86, 0); this.group.add(g);
      add(new THREE.BoxGeometry(0.2, 0.46, 0.24), pants, 0, -0.23, 0, g);
      add(new THREE.BoxGeometry(0.18, 0.44, 0.2), pants, 0, -0.64, 0.02, g);
      add(new THREE.BoxGeometry(0.21, 0.16, 0.36), boots, 0, -0.86, 0.07, g);
      return g;
    };
    this.legL = mkLeg(-1); this.legR = mkLeg(1);
    // Torso.
    this.torso = new THREE.Group(); this.torso.position.set(0, 0.88, 0); this.group.add(this.torso);
    const body = new THREE.Mesh(new THREE.CylinderGeometry(0.25, 0.22, 0.6, 8), jacket); body.position.y = 0.3; body.scale.z = 0.72; body.castShadow = true; this.torso.add(body);
    const hem = new THREE.Mesh(new THREE.CylinderGeometry(0.23, 0.25, 0.16, 8), jacketDark); hem.position.y = 0.03; hem.scale.z = 0.72; this.torso.add(hem);
    // Backpack.
    const bp = new THREE.Mesh(new THREE.BoxGeometry(0.38, 0.48, 0.2), pack); bp.position.set(0, 0.32, -0.22); bp.castShadow = true; this.torso.add(bp);
    const roll = new THREE.Mesh(new THREE.CylinderGeometry(0.085, 0.085, 0.42, 8), M.tentOrange); roll.rotation.z = Math.PI / 2; roll.position.set(0, 0.6, -0.24); roll.castShadow = true; this.torso.add(roll);
    // Arms (pivot at shoulders).
    const mkArm = (side) => {
      const g = new THREE.Group(); g.position.set(side * 0.33, 0.54, 0); this.torso.add(g);
      add(new THREE.BoxGeometry(0.16, 0.38, 0.18), jacket, 0, -0.18, 0, g);
      add(new THREE.BoxGeometry(0.14, 0.34, 0.15), jacketDark, 0, -0.52, 0.03, g);
      add(new THREE.SphereGeometry(0.085, 8, 6), skin, 0, -0.72, 0.05, g);
      return g;
    };
    this.armL = mkArm(-1); this.armR = mkArm(1);
    // Head + beanie + scarf.
    this.head = new THREE.Group(); this.head.position.set(0, 0.66, 0); this.torso.add(this.head);
    add(new THREE.SphereGeometry(0.2, 12, 10), skin, 0, 0.16, 0.02, this.head).scale.set(0.92, 1.05, 0.94);
    const cap = add(new THREE.SphereGeometry(0.215, 12, 8, 0, Math.PI * 2, 0, Math.PI * 0.55), beanie, 0, 0.2, 0, this.head);
    const brim = add(new THREE.CylinderGeometry(0.225, 0.225, 0.085, 12), beanie, 0, 0.24, 0, this.head);
    const neck = add(new THREE.CylinderGeometry(0.15, 0.17, 0.14, 8), jacketDark, 0, 0.02, 0, this.head);
    // Nose hint.
    add(new THREE.BoxGeometry(0.05, 0.07, 0.07), skin, 0, 0.14, 0.2, this.head);
  }

  placeAt(x, z, yaw = this.yaw) {
    this.pos.x = x; this.pos.z = z; this.yaw = yaw;
    this.pos.y = this._ground(x, z);
    this.vy = 0;
    this._sync(0);
  }

  _ground(x, z) {
    const br = this.terrain.bridgeAt(x, z);
    let h = this.terrain.heightAt(x, z);
    if (br) h = Math.max(h, br.y + 0.03);
    return h;
  }

  _sync(dt) {
    this.group.position.copy(this.pos);
    this.group.rotation.y = this.yaw;
  }

  update(dt, input, active = true) {
    if (!active) { this._sync(dt); return; }
    let move = 0, turn = 0;
    if (input.isDown('KeyW')) move += 1;
    if (input.isDown('KeyS')) move -= 0.62;
    if (input.isDown('KeyA')) turn += 1;
    if (input.isDown('KeyD')) turn -= 1;
    this.sprinting = input.shiftDown && move > 0.1;
    const info = this.terrain.sampleTerrain(this.pos.x, this.pos.z, {});
    const wade = info.waterDepth > 0.25 ? clamp(1 - info.waterDepth * 0.55, 0.25, 1) : 1;
    const slopeSlow = info.slope > 0.45 ? 0.55 : 1;
    const mudSlow = (info.type === 'mud' || info.type === 'swamp') ? 0.7 : 1;
    const baseSpeed = this.sprinting ? 6.4 : 4.1;
    const targetSpeed = move * baseSpeed * wade * slopeSlow * mudSlow;
    this.speed = damp(this.speed, targetSpeed, 10, dt);
    this.yaw += turn * (this.sprinting ? 1.7 : 2.4) * dt * (move < -0.1 ? -1 : 1);
    // Movement.
    const fx = Math.sin(this.yaw), fz = Math.cos(this.yaw);
    const nx = this.pos.x + fx * this.speed * dt, nz = this.pos.z + fz * this.speed * dt;
    const lim = 1165;
    this.pos.x = clamp(nx, -lim, lim); this.pos.z = clamp(nz, -lim, lim);
    const gh = this._ground(this.pos.x, this.pos.z);
    this.pos.y = damp(this.pos.y, gh, 16, dt);
    // Walk animation.
    const amp = clamp(Math.abs(this.speed) / 4, 0, 1.3);
    this.walkPhase += dt * (4.5 + Math.abs(this.speed) * 1.25) * (Math.abs(this.speed) > 0.2 ? 1 : 0);
    const sw = Math.sin(this.walkPhase) * 0.62 * amp;
    this.legL.rotation.x = sw; this.legR.rotation.x = -sw;
    this.armL.rotation.x = -sw * 0.8; this.armR.rotation.x = sw * 0.8;
    this.torso.position.y = 0.88 + Math.abs(Math.sin(this.walkPhase * 2)) * 0.025 * amp;
    this.torso.rotation.x = this.sprinting ? -0.12 : -0.04 * amp;
    this.torso.rotation.z = Math.sin(this.walkPhase) * 0.03 * amp;
    this.head.rotation.y = 0;
    this._sync(dt);
  }

  getSpeed() { return Math.abs(this.speed); }
}
