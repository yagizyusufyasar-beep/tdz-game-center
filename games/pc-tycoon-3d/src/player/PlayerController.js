import * as THREE from 'three';

const WALK_SPEED = 2.65;
const RUN_SPEED = 5.0;
const JUMP_SPEED = 6.4;
const GRAVITY = 22.0;
const ACCEL = 24.0;
const DECEL = 22.0;
const TURN_LAMBDA = 14.0;

export const PLAYER_CAPSULE = {
  radius: 0.3,
  halfHeight: 0.52,
  centerOffset: 0.52 + 0.3, // gövde merkezinin ayak tabanından yüksekliği (0.82 m)
};

/**
 * Üçüncü şahıs karakter fizik kontrolcüsü.
 * Rapier KinematicCharacterController ile duvar/mobilya çarpışmaları,
 * eğimlerde kayma, zemine yapışma ve zıplama yönetilir.
 */
export class PlayerController {
  constructor(player, physics, spawn) {
    this.player = player;
    this.physics = physics;
    this.RAPIER = physics.RAPIER;

    this.position = new THREE.Vector3(spawn.x, spawn.y ?? 0, spawn.z);
    this.yaw = spawn.yaw ?? Math.PI;
    this.velocity = new THREE.Vector3(0, 0, 0); // yatay hız (x, z)
    this.velY = 0;
    this.grounded = true;
    this.landed = 0;
    this.jumpLock = 0;
    this.enabled = true;

    const world = physics.world;
    const bodyDesc = this.RAPIER.RigidBodyDesc.kinematicPositionBased().setTranslation(
      this.position.x,
      this.position.y + PLAYER_CAPSULE.centerOffset,
      this.position.z
    );
    this.body = world.createRigidBody(bodyDesc);

    const colliderDesc = this.RAPIER.ColliderDesc.capsule(PLAYER_CAPSULE.halfHeight, PLAYER_CAPSULE.radius)
      .setFriction(0.0)
      .setRestitution(0.0);
    this.collider = world.createCollider(colliderDesc, this.body);

    this.controller = physics.createCharacterController(0.02);
    this.controller.setUp({ x: 0, y: 1, z: 0 });
    this.controller.enableAutostep(0.28, 0.16, true);
    this.controller.enableSnapToGround(0.3);
    this.controller.setMaxSlopeClimbAngle((50 * Math.PI) / 180);
    this.controller.setMinSlopeSlideAngle((35 * Math.PI) / 180);
    this.controller.setSlideEnabled(true);
    this.controller.setApplyImpulsesToDynamicBodies(true);
    this.controller.setCharacterMass(75);

    this.syncVisuals(0, { speed: 0 });
  }

  addCameraHeight(y, target = new THREE.Vector3()) {
    return target.set(this.position.x, this.position.y + y, this.position.z);
  }

  /**
   * @param {number} dt
   * @param {import('../core/InputManager.js').InputManager} input
   * @param {number} cameraYaw Kamera yatay açısı (kamera hedefe bu açıyla bakar)
   */
  update(dt, input, cameraYaw) {
    if (!this.enabled) return;
    this.landed = 0;

    /* --- Kamera yönüne göre hareket girdisi --- */
    const forwardInput = (input.isDown('forward') ? 1 : 0) - (input.isDown('backward') ? 1 : 0);
    const rightInput = (input.isDown('right') ? 1 : 0) - (input.isDown('left') ? 1 : 0);

    const sinY = Math.sin(cameraYaw);
    const cosY = Math.cos(cameraYaw);
    // Kamera ileri yönü: (-sinY, -cosY), kamera sağ yönü: (cosY, -sinY)
    let wishX = -sinY * forwardInput + cosY * rightInput;
    let wishZ = -cosY * forwardInput - sinY * rightInput;
    const wishLen = Math.hypot(wishX, wishZ);
    if (wishLen > 1e-5) {
      wishX /= wishLen;
      wishZ /= wishLen;
    }

    const wantsRun = input.isDown('run');
    const targetSpeed = wishLen > 1e-5 ? (wantsRun ? RUN_SPEED : WALK_SPEED) : 0;
    const targetVX = wishX * targetSpeed;
    const targetVZ = wishZ * targetSpeed;
    const accel = wishLen > 1e-5 ? ACCEL : DECEL;

    this.velocity.x = approach(this.velocity.x, targetVX, accel * dt);
    this.velocity.z = approach(this.velocity.z, targetVZ, accel * dt);
    if (Math.abs(this.velocity.x) < 0.002 && targetVX === 0) this.velocity.x = 0;
    if (Math.abs(this.velocity.z) < 0.002 && targetVZ === 0) this.velocity.z = 0;

    /* --- Zıplama ve yerçekimi --- */
    if (this.jumpLock > 0) this.jumpLock -= dt;
    if (input.wasPressed('jump') && this.grounded && this.jumpLock <= 0) {
      this.velY = JUMP_SPEED;
      this.grounded = false;
      this.jumpLock = 0.14;
    }

    // Zemin temasını her karede korumak için zemindeyken aşağı doğru küçük bir baskı uygulanır.
    // (velY = 0 bırakmak, Rapier karakter kontrolcüsünde zemin tespitinin titremesine yol açıyordu.)
    if (this.grounded && this.velY <= 0) {
      this.velY = -1.6;
    } else {
      this.velY = Math.max(-18, this.velY - GRAVITY * dt);
    }

    const wasGrounded = this.grounded;
    const previousVelY = this.velY;

    /* --- Rapier karakter hareketi --- */
    // Zemindeyken sabit küçük bir aşağı adım kullanılır; böylece düşük FPS'te bile
    // karakter zemine gömülmez ve zemin tespiti kararlı kalır.
    const stickToGround = this.grounded && this.velY <= 0;
    const desired = {
      x: this.velocity.x * dt,
      y: stickToGround ? -0.015 : this.velY * dt,
      z: this.velocity.z * dt,
    };

    this.controller.computeColliderMovement(this.collider, desired);
    const mv = this.controller.computedMovement();

    this.position.x += mv.x;
    this.position.y += mv.y;
    this.position.z += mv.z;

    let groundedNow = this.controller.computedGrounded();
    // Yukarı doğru zıplama hareketi varsa zemine yapışma sayılmaz
    if (this.velY > 0.1 && mv.y > 0) groundedNow = false;

    if (!wasGrounded && groundedNow) {
      this.landed = THREE.MathUtils.clamp(Math.abs(previousVelY) / 8, 0.2, 1);
    }
    this.grounded = groundedNow;

    if (this.grounded && this.velY < 0) this.velY = -1.6;
    // Tavana çarparsa yukarı hızı kes
    if (!this.grounded && this.velY > 0 && mv.y < this.velY * dt * 0.35) {
      this.velY = 0;
    }

    // Güvenlik: herhangi bir nedenle dünyanın dışına düşülürse başlangıca dön
    if (this.position.y < -4 || Math.abs(this.position.x) > 20 || Math.abs(this.position.z) > 20) {
      this.teleport(0.35, 0.9);
      return;
    }

    this.body.setNextKinematicTranslation({
      x: this.position.x,
      y: this.position.y + PLAYER_CAPSULE.centerOffset,
      z: this.position.z,
    });
    this.physics.step(dt);

    // Fizik adımından sonra kesin konumu al
    const translated = this.body.translation();
    this.position.set(translated.x, translated.y - PLAYER_CAPSULE.centerOffset, translated.z);

    /* --- Görsel senkronizasyon --- */
    const actualSpeed = dt > 1e-5 ? Math.hypot(mv.x, mv.z) / dt : 0;
    if (wishLen > 1e-5 && actualSpeed > 0.12) {
      const targetYaw = Math.atan2(wishX, wishZ);
      this.yaw = dampAngle(this.yaw, targetYaw, TURN_LAMBDA, dt);
    }

    this.syncVisuals(dt, {
      speed: actualSpeed,
      speedRatio: actualSpeed / RUN_SPEED,
      grounded: this.grounded,
      vy: this.velY,
      landed: this.landed,
    });
  }

  /** Menü / duraklatma gibi girdisiz durumlarda animasyonu sakin tutar. */
  updateIdle(dt) {
    this.player.group.position.copy(this.position);
    this.player.group.rotation.y = this.yaw;
    this.player.update(dt, {
      speed: 0,
      speedRatio: 0,
      grounded: true,
      vy: 0,
      landed: 0,
    });
    this.player.updateShadow(this.position.x, this.position.z, this.position.y);
  }

  syncVisuals(dt, motion) {
    this.player.group.position.copy(this.position);
    this.player.group.rotation.y = this.yaw;
    this.player.update(dt, motion);
    this.player.updateShadow(this.position.x, this.position.z, this.position.y);
  }

  teleport(x, z, y = 0, resetCameraYaw = null) {
    this.position.set(x, y, z);
    this.velocity.set(0, 0, 0);
    this.velY = 0;
    this.grounded = true;
    this.jumpLock = 0;
    if (resetCameraYaw !== null) this.yaw = resetCameraYaw;

    const translation = {
      x: this.position.x,
      y: this.position.y + PLAYER_CAPSULE.centerOffset,
      z: this.position.z,
    };
    this.body.setTranslation(translation, true);
    this.body.setNextKinematicTranslation(translation);
    this.syncVisuals(0, { speed: 0, grounded: true });
  }

  get horizontalSpeed() {
    return Math.hypot(this.velocity.x, this.velocity.z);
  }
}

function approach(current, target, maxDelta) {
  if (current < target) return Math.min(current + maxDelta, target);
  if (current > target) return Math.max(current - maxDelta, target);
  return target;
}

function dampAngle(current, target, lambda, dt) {
  let diff = (target - current + Math.PI) % (Math.PI * 2);
  if (diff < 0) diff += Math.PI * 2;
  diff -= Math.PI;
  return current + diff * (1 - Math.exp(-lambda * dt));
}
