// Multi-mode vehicle camera: chase, close, hood, cockpit, cinematic + on-foot, garage and showcase views.
import * as THREE from 'three';
import { clamp, damp, lerp, TAU } from '../core/MathUtils.js';

export const CAMERA_MODES = ['CHASE', 'CLOSE', 'HOOD', 'COCKPIT', 'CINEMATIC'];

const _v1 = new THREE.Vector3(), _v2 = new THREE.Vector3(), _v3 = new THREE.Vector3(), _v4 = new THREE.Vector3(), _targetTmp = new THREE.Vector3();
const _q = new THREE.Quaternion();
const UP = new THREE.Vector3(0, 1, 0);

export class CameraSystem {
  constructor(camera, terrain) {
    this.camera = camera;
    this.terrain = terrain;
    this.modeIndex = 0;
    this.distance = 8.6;
    this.closeDistance = 5.2;
    this.orbitYaw = 0;
    this.orbitPitch = 0;
    this.mouseIdle = 10;
    this.distanceTarget = 8.6;
    this.closeDistanceTarget = 5.2;
    this.pos = new THREE.Vector3();
    this.target = new THREE.Vector3();
    this.fov = 62;
    this.shake = 0;
    this.shakeTime = 0;
    this.smoothSpeed = 0;
    this.initialized = false;
    this.cinematicAngle = 0;
    this.cinematicTimer = 0;
    this.showcaseAngle = 0.8;
    this.garageAngle = 0.55;
    this.garageTime = 0;
    this.eye = new THREE.Vector3();
  }

  get mode() { return CAMERA_MODES[this.modeIndex]; }
  cycle() { this.modeIndex = (this.modeIndex + 1) % CAMERA_MODES.length; this.initialized = false; this.orbitYaw = 0; this.orbitPitch = 0; return this.mode; }
  setMode(name) { const i = CAMERA_MODES.indexOf(name); if (i >= 0) { this.modeIndex = i; this.initialized = false; this.orbitYaw = 0; this.orbitPitch = 0; } }
  addShake(amount) { this.shake = Math.min(1.2, this.shake + amount); }

  handleMouse(dt, input, driving = true) {
    const sens = 0.0032;
    if (input.mouseDX || input.mouseDY) {
      this.orbitYaw = clamp(this.orbitYaw - input.mouseDX * sens, -Math.PI * 0.95, Math.PI * 0.95);
      this.orbitPitch = clamp(this.orbitPitch + input.mouseDY * sens, -0.28, 0.55);
      this.mouseIdle = 0;
    } else {
      this.mouseIdle += dt;
    }
    if (input.wheel) {
      if (this.mode === 'CLOSE') this.closeDistanceTarget = clamp(this.closeDistanceTarget + input.wheel * 0.55, 3.2, 8.0);
      else if (this.mode === 'CHASE' || this.mode === 'CINEMATIC') this.distanceTarget = clamp(this.distanceTarget + input.wheel * 0.7, 5.2, 15.0);
    }
  }

  _applyShake(dt) {
    if (this.shake <= 0.001) return;
    this.shakeTime += dt * 32;
    const s = this.shake * this.shake;
    this.camera.position.x += Math.sin(this.shakeTime * 1.31) * 0.09 * s;
    this.camera.position.y += Math.sin(this.shakeTime * 1.73 + 1.1) * 0.08 * s;
    this.camera.position.z += Math.cos(this.shakeTime * 1.17 + 0.4) * 0.07 * s;
    this.shake = Math.max(0, this.shake - dt * 1.9);
  }

  _terrainClamp(pos, margin = 0.55) {
    const h = this.terrain.heightAt(pos.x, pos.z);
    const br = this.terrain.bridgeAt(pos.x, pos.z);
    const g = br ? Math.max(h, br.y) : h;
    if (pos.y < g + margin) pos.y = g + margin;
  }

  /** Chase / close / hood / cockpit / cinematic. */
  updateVehicle(dt, vehicle, visual, input) {
    const cam = this.camera;
    const mode = this.mode;
    if (!input) input = { mouseDX: 0, mouseDY: 0, wheel: 0 };
    // Keep orbit input for non-cockpit modes; cockpit uses limited head-look.
    if (mode !== 'COCKPIT' && mode !== 'HOOD') this.handleMouse(dt, input, true);
    else {
      if (input.mouseDX || input.mouseDY) {
        this.orbitYaw = clamp(this.orbitYaw - input.mouseDX * 0.0024, -1.35, 1.35);
        this.orbitPitch = clamp(this.orbitPitch + input.mouseDY * 0.002, -0.35, 0.4);
        this.mouseIdle = 0;
      } else this.mouseIdle += dt;
    }
    const speed = vehicle.speedKmh;
    this.smoothSpeed = damp(this.smoothSpeed, speed, 3, dt);
    const fwd = _v1.set(0, 0, 1).applyQuaternion(vehicle.quat);
    const up = _v2.set(0, 1, 0).applyQuaternion(vehicle.quat);
    const yaw = Math.atan2(fwd.x, fwd.z);
    const speedFactor = clamp(speed / 95, 0, 1);

    if (mode === 'HOOD' || mode === 'COCKPIT') {
      let camPos;
      if (mode === 'COCKPIT') {
        visual.root.updateWorldMatrix(true, false);
        camPos = _v3.copy(visual.eyeRef);
        visual.root.localToWorld(camPos);
        // Small head-bob from speed/roughness.
        const bob = Math.sin(performance.now() * 0.015) * 0.006 * (0.4 + speedFactor * 2.2) + (vehicle.smoothness || 0);
        camPos.y += Math.sin(performance.now() * 0.021) * 0.004 * (0.3 + speedFactor * 2.0);
        // Look direction: body forward, with head turn and slight downward bias.
        const dir = _v4.copy(fwd);
        const lookYaw = -this.orbitYaw;
        _q.setFromAxisAngle(up, lookYaw);
        dir.applyQuaternion(_q);
        const lookUp = _v2.copy(up).multiplyScalar(1).applyAxisAngle(up, 0);
        // Target = eye + forward*20 + up*(-0.6 + pitch...) ; horizon banks with the body roll.
        const pitchOffset = (-2.8 + this.orbitPitch * 8.0);
        const target = _targetTmp.copy(camPos).addScaledVector(dir, 20).addScaledVector(up, pitchOffset);
        this.camera.position.copy(camPos);
        this.camera.up.copy(up);
        this.camera.lookAt(target);
        const targetFov = 75 + speedFactor * 4;
        this.fov = damp(this.fov, targetFov, 4, dt);
        this.camera.fov = this.fov;
        this.camera.updateProjectionMatrix();
        // Mouse look auto-centres when idle.
        if (this.mouseIdle > 2.2) {
          this.orbitYaw = damp(this.orbitYaw, 0, 2.6, dt);
          this.orbitPitch = damp(this.orbitPitch, 0, 2.6, dt);
        }
        this._applyShake(dt);
        return;
      }
      // Hood camera: rigid to body, just above bonnet.
      const def = visual.def, m = def.model;
      camPos = _v3.set(0, m.hoodY + 0.32 + visual.bodyRise - visual.hCom, m.cabinFrontZ + 0.82);
      camPos.applyQuaternion(vehicle.quat).add(vehicle.pos);
      this.camera.position.copy(camPos);
      // Partially bank camera with vehicle roll.
      this.camera.up.copy(UP).lerp(up, 0.35).normalize();
      const target = _v4.copy(camPos).addScaledVector(fwd, 22).addScaledVector(UP, -0.75);
      this.camera.lookAt(target);
      this.fov = damp(this.fov, 66 + speedFactor * 8, 4, dt);
      this.camera.fov = this.fov; this.camera.updateProjectionMatrix();
      this._applyShake(dt);
      this.initialized = false;
      return;
    }

    this.camera.up.set(0, 1, 0);
    let targetPos = _v3, lookAt = _v4;
    if (mode === 'CINEMATIC') {
      this.cinematicAngle += dt * 0.11;
      // Gentle dolly pattern around the vehicle.
      const a = this.cinematicAngle + Math.sin(this.cinematicAngle * 0.37) * 0.5;
      const dist = Math.max(7.2, this.distanceTarget * 0.9);
      const dirX = Math.sin(yaw + a), dirZ = Math.cos(yaw + a);
      targetPos.copy(vehicle.pos).addScaledVector(UP, 2.25 + Math.sin(this.cinematicAngle * 0.6) * 0.45);
      targetPos.x += dirX * dist; targetPos.z += dirZ * dist;
      targetPos.y += 0.9;
      this._terrainClamp(targetPos, 0.7);
      lookAt.copy(vehicle.pos).addScaledVector(UP, 0.95);
      const lambda = 2.8;
      if (!this.initialized) { this.pos.copy(targetPos); this.target.copy(lookAt); this.initialized = true; }
      else { this.pos.x = damp(this.pos.x, targetPos.x, lambda, dt); this.pos.y = damp(this.pos.y, targetPos.y, lambda, dt); this.pos.z = damp(this.pos.z, targetPos.z, lambda, dt); this.target.lerp(lookAt, 1 - Math.exp(-5 * dt)); }
      this.camera.position.copy(this.pos);
      this.camera.lookAt(this.target);
      this.fov = damp(this.fov, 50 + speedFactor * 3, 3, dt);
      this.camera.fov = this.fov; this.camera.updateProjectionMatrix();
      this._applyShake(dt);
      return;
    }

    // CHASE / CLOSE orbit cameras.
    const close = mode === 'CLOSE';
    this.distance = damp(this.distance, this.distanceTarget, 6, dt);
    this.closeDistance = damp(this.closeDistance, this.closeDistanceTarget, 6, dt);
    const baseDist = close ? this.closeDistance : this.distance;
    // Auto-recentre the orbit after mouse idle while driving.
    if (this.mouseIdle > 2.6 && speed > 3) {
      this.orbitYaw = damp(this.orbitYaw, 0, 1.3, dt);
      this.orbitPitch = damp(this.orbitPitch, 0, 1.3, dt);
    }
    const orbitYaw = yaw + this.orbitYaw; // direction from vehicle to camera (behind the vehicle)
    const basePitch = close ? 0.15 : 0.21;
    const pitch = clamp(basePitch + this.orbitPitch, -0.08, 0.75);
    const horiz = baseDist * Math.cos(pitch);
    const height = (close ? 0.75 : 1.15) + baseDist * Math.sin(pitch);
    targetPos.set(
      vehicle.pos.x - Math.sin(orbitYaw) * horiz,
      vehicle.pos.y + height,
      vehicle.pos.z - Math.cos(orbitYaw) * horiz,
    );
    this._terrainClamp(targetPos, 0.6);
    lookAt.copy(vehicle.pos).addScaledVector(UP, close ? 0.95 : 1.05).addScaledVector(fwd, close ? 0.5 : 1.2);
    if (!this.initialized) { this.pos.copy(targetPos); this.target.copy(lookAt); this.initialized = true; }
    else {
      const lp = 7.5, lt = 11;
      this.pos.x = damp(this.pos.x, targetPos.x, lp, dt);
      this.pos.y = damp(this.pos.y, targetPos.y, lp, dt);
      this.pos.z = damp(this.pos.z, targetPos.z, lp, dt);
      this.target.x = damp(this.target.x, lookAt.x, lt, dt);
      this.target.y = damp(this.target.y, lookAt.y, lt, dt);
      this.target.z = damp(this.target.z, lookAt.z, lt, dt);
      this._terrainClamp(this.pos, 0.55);
    }
    this.camera.position.copy(this.pos);
    this.camera.lookAt(this.target);
    const targetFov = (close ? 58 : 60) + speedFactor * (close ? 10 : 8);
    this.fov = damp(this.fov, targetFov, 3.5, dt);
    this.camera.fov = this.fov; this.camera.updateProjectionMatrix();
    this._applyShake(dt);
  }

  /** Third-person on-foot camera. */
  updateOnFoot(dt, player, input) {
    this.handleMouse(dt, input, false);
    if (input.wheel) this.closeDistanceTarget = clamp(this.closeDistanceTarget + input.wheel * 0.4, 3.0, 7.0);
    this.closeDistance = damp(this.closeDistance, this.closeDistanceTarget + 1.2, 5, dt);
    const camYaw = player.yaw + this.orbitYaw;
    const pitch = clamp(0.2 + this.orbitPitch, -0.05, 0.9);
    const dist = 5.0;
    const horiz = dist * Math.cos(pitch);
    const targetPos = _v3.set(player.pos.x - Math.sin(camYaw) * horiz, player.pos.y + 1.2 + dist * Math.sin(pitch), player.pos.z - Math.cos(camYaw) * horiz);
    this._terrainClamp(targetPos, 0.5);
    const lookAt = _v4.copy(player.pos).addScaledVector(UP, 1.45);
    if (!this.initialized) { this.pos.copy(targetPos); this.target.copy(lookAt); this.initialized = true; }
    else {
      this.pos.x = damp(this.pos.x, targetPos.x, 9, dt); this.pos.y = damp(this.pos.y, targetPos.y, 9, dt); this.pos.z = damp(this.pos.z, targetPos.z, 9, dt);
      this.target.x = damp(this.target.x, lookAt.x, 12, dt); this.target.y = damp(this.target.y, lookAt.y, 12, dt); this.target.z = damp(this.target.z, lookAt.z, 12, dt);
    }
    this.camera.up.set(0, 1, 0);
    this.camera.position.copy(this.pos);
    this.camera.lookAt(this.target);
    this.fov = damp(this.fov, 62, 4, dt);
    this.camera.fov = this.fov; this.camera.updateProjectionMatrix();
    this._applyShake(dt);
  }

  /** Slow hero orbit behind the title screen. */
  updateShowcase(dt, pos, yaw = 0) {
    this.showcaseAngle += dt * 0.075;
    const a = yaw + this.showcaseAngle + 0.5;
    const dist = 9.2 + Math.sin(this.showcaseAngle * 0.6) * 1.0;
    const camPos = _v1.set(pos.x + Math.sin(a) * dist, pos.y + 2.55 + Math.sin(this.showcaseAngle * 0.8) * 0.35, pos.z + Math.cos(a) * dist);
    // Keep camera above terrain and low enough for a hero framing.
    this._terrainClamp(camPos, 0.7);
    const target = _v2.set(pos.x, pos.y + 1.05, pos.z);
    if (!this.initialized) { this.pos.copy(camPos); this.target.copy(target); this.initialized = true; }
    this.pos.lerp(camPos, 1 - Math.exp(-2.5 * dt));
    this.target.lerp(target, 1 - Math.exp(-4 * dt));
    this.camera.up.set(0, 1, 0);
    this.camera.position.copy(this.pos);
    this.camera.lookAt(this.target);
    this.fov = damp(this.fov, 48, 2, dt);
    this.camera.fov = this.fov; this.camera.updateProjectionMatrix();
  }

  /** Orbit preview inside the garage screen; frames the vehicle in the left portion of the UI. */
  updateGarage(dt, pos, yaw = 0, shift = true) {
    this.garageTime += dt;
    this.garageAngle = 0.62 + Math.sin(this.garageTime * 0.22) * 0.38;
    const a = yaw + Math.PI + this.garageAngle;
    const dist = 9.2, elev = 2.45;
    const camPos = _v1.set(pos.x - Math.sin(a) * dist, pos.y + elev, pos.z - Math.cos(a) * dist);
    this._terrainClamp(camPos, 0.7);
    const target = _v2.set(pos.x, pos.y + 0.95, pos.z);
    if (shift) {
      // Shift the aim point right so the vehicle sits in the visible left side of the overlay.
      const dir = _v3.subVectors(target, camPos).normalize();
      const right = _v4.crossVectors(dir, UP).normalize();
      // Aim to the right of the vehicle so the rig sits in the visible left side of the overlay.
      target.addScaledVector(right, 3.0);
    }
    if (!this.initialized) { this.pos.copy(camPos); this.target.copy(target); this.initialized = true; }
    this.pos.x = damp(this.pos.x, camPos.x, 3.4, dt); this.pos.y = damp(this.pos.y, camPos.y, 3.4, dt); this.pos.z = damp(this.pos.z, camPos.z, 3.4, dt);
    this.target.x = damp(this.target.x, target.x, 4.5, dt); this.target.y = damp(this.target.y, target.y, 4.5, dt); this.target.z = damp(this.target.z, target.z, 4.5, dt);
    this.camera.up.set(0, 1, 0);
    this.camera.position.copy(this.pos);
    this.camera.lookAt(this.target);
    this.fov = damp(this.fov, 46, 3, dt);
    this.camera.fov = this.fov; this.camera.updateProjectionMatrix();
  }

  reset() { this.initialized = false; }
}
