import * as THREE from 'three';

const DEFAULT_FOV = 55;
const ATTRACT_FOV = 50;
const MIN_PITCH = -0.22;
const MAX_PITCH = 1.02;
const MIN_DISTANCE = 2.3;
const MAX_DISTANCE = 5.4;
const DEFAULT_DISTANCE = 4.0;
const DEFAULT_PITCH = 0.28;
const LOOK_HEIGHT = 1.42;

/**
 * Üçüncü şahıs yörünge kamerası.
 * - Fareyle yaw/pitch döndürme
 * - Tekerlek ile yakınlaştırma
 * - Rapier ışın izleme ile duvar/mobilya arkasına geçmeme
 * - Menü (attract), takip (follow) ve inceleme (inspect) modları arasında yumuşak geçiş
 */
export class CameraController {
  constructor(camera, physics, playerCollider) {
    this.camera = camera;
    this.physics = physics;
    this.playerCollider = playerCollider;

    this.mode = 'attract';

    this.yaw = 0;
    this.pitch = DEFAULT_PITCH;
    this.sensitivity = 0.0023;
    this.zoomSensitivity = 0.0019;

    this.targetDistance = DEFAULT_DISTANCE;
    this.currentDist = DEFAULT_DISTANCE;

    this.pivot = new THREE.Vector3(0.35, 1.42, 0.9);
    this.lookPoint = new THREE.Vector3(0, 1.3, -3);
    this.currentFov = ATTRACT_FOV;

    // Takip moduna yumuşak geçiş
    this.followBlend = 1;
    this.followDuration = 0.75;
    this.followFromPos = new THREE.Vector3();
    this.followFromLook = new THREE.Vector3();
    this.followFromFov = ATTRACT_FOV;

    // İnceleme modu
    this.inspectPose = {
      position: new THREE.Vector3(),
      target: new THREE.Vector3(),
      fov: 38,
    };
    this.inspectFromPos = new THREE.Vector3();
    this.inspectFromLook = new THREE.Vector3();
    this.inspectFromFov = DEFAULT_FOV;
    this.inspectBlend = 1;
    this.inspectDuration = 0.6;

    // Elle montaj (Assembly) yörünge modu — oyun kamerasından bağımsız
    this.asmTarget = new THREE.Vector3();
    this.asmYaw = 0.4;
    this.asmBaseYaw = 0.4;
    this.asmPitch = 0.24;
    this.asmDist = 1.8;
    this.asmDistTarget = 1.8;
    this.asmMinDist = 0.7;
    this.asmMaxDist = 2.9;
    this.asmFov = 38;
    this.asmBlend = 1;
    this.asmBlendDuration = 0.7;
    this.asmFromPos = new THREE.Vector3();
    this.asmFromLook = new THREE.Vector3();
    this.asmFromFov = DEFAULT_FOV;
    this._asmPos = new THREE.Vector3();

    // Geçici vektörler (çöp toplama baskısını önlemek için)
    this._tmpPivot = new THREE.Vector3();
    this._rayOrigin = new THREE.Vector3();
    this._dir = new THREE.Vector3();
    this._desiredPos = new THREE.Vector3();
    this._desiredLook = new THREE.Vector3();
    this._finalLook = new THREE.Vector3();

    // Menü kamerası ilk karesi
    this.updateAttract(0, 0);
  }

  /* ---------------------------------------------------------------- */
  /* Girdi                                                            */
  /* ---------------------------------------------------------------- */

  applyLook(dx, dy) {
    if (this.mode !== 'follow') return;
    this.yaw -= dx * this.sensitivity;
    this.pitch += dy * this.sensitivity;
    this.pitch = THREE.MathUtils.clamp(this.pitch, MIN_PITCH, MAX_PITCH);
    // Yaw'ı makul aralıkta tut
    if (this.yaw > Math.PI * 2 || this.yaw < -Math.PI * 2) {
      this.yaw %= Math.PI * 2;
    }
  }

  addZoom(wheelDelta) {
    if (this.mode !== 'follow') return;
    this.targetDistance = THREE.MathUtils.clamp(
      this.targetDistance + wheelDelta * this.zoomSensitivity,
      MIN_DISTANCE,
      MAX_DISTANCE
    );
  }

  /* ---------------------------------------------------------------- */
  /* Mod geçişleri                                                    */
  /* ---------------------------------------------------------------- */

  setAttract() {
    this.mode = 'attract';
  }

  /**
   * Üçüncü şahıs takip moduna geçer.
   * @param {THREE.Vector3} playerPos
   * @param {number} playerYaw Karakterin baktığı yön (radyan)
   * @param {{blend?: boolean, reset?: boolean}} options
   */
  startFollow(playerPos, playerYaw, { blend = true, reset = false } = {}) {
    if (reset) {
      this.yaw = normalizeAngle(playerYaw + Math.PI);
      this.pitch = DEFAULT_PITCH;
      this.targetDistance = DEFAULT_DISTANCE;
      this.currentDist = DEFAULT_DISTANCE;
      this.pivot.set(playerPos.x, playerPos.y + LOOK_HEIGHT, playerPos.z);
    }

    if (blend) {
      this.followFromPos.copy(this.camera.position);
      this.followFromLook.copy(this.lookPoint);
      this.followFromFov = this.currentFov;
      this.followBlend = 0;
      this.followDuration = 0.8;
    } else {
      this.followBlend = 1;
    }

    this.mode = 'follow';
  }

  /** Kamerayı karakterin arkasına, yumuşak bir geçişle getirir. */
  resetBehind(playerPos, playerYaw) {
    if (this.mode === 'follow') {
      this.startFollow(playerPos, playerYaw, { blend: true, reset: true });
    } else {
      this.yaw = normalizeAngle(playerYaw + Math.PI);
      this.pitch = DEFAULT_PITCH;
      this.targetDistance = DEFAULT_DISTANCE;
    }
  }

  enterInspect(pose) {
    this.inspectFromPos.copy(this.camera.position);
    this.inspectFromLook.copy(this.lookPoint);
    this.inspectFromFov = this.currentFov;
    this.inspectPose.position.copy(pose.position);
    this.inspectPose.target.copy(pose.target);
    this.inspectPose.fov = pose.fov ?? 38;
    this.inspectBlend = 0;
    this.inspectDuration = 0.62;
    this.mode = 'inspect';
  }

  exitInspect(playerPos) {
    this.pivot.set(playerPos.x, playerPos.y + LOOK_HEIGHT, playerPos.z);
    this.followFromPos.copy(this.camera.position);
    this.followFromLook.copy(this.lookPoint);
    this.followFromFov = this.currentFov;
    this.followBlend = 0;
    this.followDuration = 0.62;
    this.currentDist = this.targetDistance;
    this.mode = 'follow';
  }

  /* ---------------------------------------------------------------- */
  /* Elle montaj yörünge kamerası                                     */
  /* ---------------------------------------------------------------- */

  /**
   * @param {{target:THREE.Vector3, yaw:number, pitch?:number, distance?:number,
   *          minDistance?:number, maxDistance?:number, fov?:number, immediate?:boolean}} pose
   */
  enterAssembly(pose) {
    this.asmFromPos.copy(this.camera.position);
    this.asmFromLook.copy(this.lookPoint);
    this.asmFromFov = this.currentFov;
    this.asmTarget.copy(pose.target);
    this.asmBaseYaw = pose.yaw ?? 0.4;
    this.asmYaw = this.asmBaseYaw;
    this.asmPitch = pose.pitch ?? 0.24;
    this.asmDist = pose.distance ?? 1.8;
    this.asmDistTarget = this.asmDist;
    this.asmMinDist = pose.minDistance ?? 0.7;
    this.asmMaxDist = pose.maxDistance ?? 2.9;
    this.asmFov = pose.fov ?? 38;
    this.asmBlend = pose.immediate ? 1 : 0;
    this.asmBlendDuration = 0.7;
    this.mode = 'assembly';
  }

  orbitAssembly(dx, dy) {
    if (this.mode !== 'assembly') return;
    // Kamerayı kasanın ön/cam yarı küresinde tut: duvar dibindeki istasyonlarda
    // dönerken kameranın duvarın/rafın içine girmesini engeller.
    this.asmYaw = THREE.MathUtils.clamp(this.asmYaw - dx * 0.0052, this.asmBaseYaw - 1.24, this.asmBaseYaw + 1.42);
    this.asmPitch = THREE.MathUtils.clamp(this.asmPitch + dy * 0.0042, -0.08, 1.0);
  }

  zoomAssembly(wheel) {
    if (this.mode !== 'assembly') return;
    this.asmDistTarget = THREE.MathUtils.clamp(this.asmDistTarget + wheel * 0.0011, this.asmMinDist, this.asmMaxDist);
  }

  exitAssembly(playerPos) {
    this.pivot.set(playerPos.x, playerPos.y + LOOK_HEIGHT, playerPos.z);
    this.followFromPos.copy(this.camera.position);
    this.followFromLook.copy(this.lookPoint);
    this.followFromFov = this.currentFov;
    this.followBlend = 0;
    this.followDuration = 0.62;
    this.currentDist = this.targetDistance;
    this.mode = 'follow';
  }

  updateAssembly(dt) {
    this.asmDist = THREE.MathUtils.damp(this.asmDist, this.asmDistTarget, 8, dt);
    const cp = Math.cos(this.asmPitch);
    this._asmPos.set(
      this.asmTarget.x + Math.sin(this.asmYaw) * cp * this.asmDist,
      this.asmTarget.y + Math.sin(this.asmPitch) * this.asmDist,
      this.asmTarget.z + Math.cos(this.asmYaw) * cp * this.asmDist
    );
    if (this._asmPos.y < 0.32) this._asmPos.y = 0.32;

    if (this.asmBlend < 1) {
      this.asmBlend = Math.min(1, this.asmBlend + dt / this.asmBlendDuration);
      const k = smootherstep(this.asmBlend);
      this.camera.position.lerpVectors(this.asmFromPos, this._asmPos, k);
      this._finalLook.lerpVectors(this.asmFromLook, this.asmTarget, k);
      this.lookPoint.copy(this._finalLook);
      this.setFov(THREE.MathUtils.lerp(this.asmFromFov, this.asmFov, k));
    } else {
      this.camera.position.copy(this._asmPos);
      this.lookPoint.copy(this.asmTarget);
      this.setFov(this.asmFov);
    }
    this.camera.lookAt(this.lookPoint);
  }

  get isAssemblySettled() {
    return this.mode === 'assembly' && this.asmBlend >= 1;
  }

  /* ---------------------------------------------------------------- */
  /* Güncelleme                                                       */
  /* ---------------------------------------------------------------- */

  update(dt, playerPos, elapsed) {
    switch (this.mode) {
      case 'follow':
        this.updateFollow(dt, playerPos);
        break;
      case 'inspect':
        this.updateInspect(dt);
        break;
      case 'assembly':
        this.updateAssembly(dt);
        break;
      case 'attract':
      default:
        this.updateAttract(dt, elapsed);
        break;
    }
  }

  updateAttract(dt, elapsed) {
    const t = elapsed;
    const x = -2.65 + Math.sin(t * 0.13) * 0.75;
    const y = 2.06 + Math.sin(t * 0.21) * 0.11;
    const z = 4.12 + Math.cos(t * 0.1) * 0.32;

    this.camera.position.set(x, y, z);
    this.lookPoint.set(1.2 + Math.sin(t * 0.09) * 0.1, 1.32, -3.75);
    this.camera.lookAt(this.lookPoint);
    this.setFov(ATTRACT_FOV);
  }

  updateFollow(dt, playerPos) {
    // Yumuşak takip hedefi (karakterin göğüs/hiza yüksekliği)
    this._tmpPivot.set(playerPos.x, playerPos.y + LOOK_HEIGHT, playerPos.z);
    this.pivot.lerp(this._tmpPivot, 1 - Math.exp(-19 * dt));

    const cosPitch = Math.cos(this.pitch);
    const sinPitch = Math.sin(this.pitch);
    const sinYaw = Math.sin(this.yaw);
    const cosYaw = Math.cos(this.yaw);

    // Omuz hizasının hafif sağından çıkan kamera ışını
    const rightX = cosYaw;
    const rightZ = -sinYaw;
    this._rayOrigin.set(
      this.pivot.x + rightX * 0.24,
      this.pivot.y + 0.12,
      this.pivot.z + rightZ * 0.24
    );
    this._dir.set(sinYaw * cosPitch, sinPitch, cosYaw * cosPitch);

    // Çarpışma sorgusu: kamerayı duvar / mobilya arkasına sokma
    const desiredDistance = this.targetDistance;
    const hit = this.physics.castRay(this._rayOrigin, this._dir, desiredDistance + 0.35, this.playerCollider);
    let allowed = desiredDistance;
    if (hit) {
      const hitDistance = hit.timeOfImpact;
      if (hitDistance < desiredDistance + 0.32) {
        allowed = Math.max(0.55, hitDistance - 0.26);
      }
    }

    // Daralma anında hemen içeri al, açılma anında yumuşakça geri çekil
    if (allowed < this.currentDist) {
      this.currentDist = allowed;
    } else {
      this.currentDist = Math.min(allowed, THREE.MathUtils.damp(this.currentDist, allowed, 4.2, dt));
    }

    this._desiredPos.copy(this._rayOrigin).addScaledVector(this._dir, this.currentDist);

    // Bakış hedefi: karakterin hafif sağı ve biraz ilerisi
    this._desiredLook.set(
      this.pivot.x + rightX * 0.16 - sinYaw * 0.25,
      this.pivot.y + 0.03,
      this.pivot.z + rightZ * 0.16 - cosYaw * 0.25
    );

    if (this.followBlend < 1) {
      this.followBlend = Math.min(1, this.followBlend + dt / this.followDuration);
      const k = smootherstep(this.followBlend);
      this.camera.position.lerpVectors(this.followFromPos, this._desiredPos, k);
      this._finalLook.lerpVectors(this.followFromLook, this._desiredLook, k);
      this.setFov(THREE.MathUtils.lerp(this.followFromFov, DEFAULT_FOV, k));
    } else {
      this.camera.position.copy(this._desiredPos);
      this._finalLook.copy(this._desiredLook);
      this.setFov(DEFAULT_FOV);
    }

    // Zeminin altına kesinlikle inme (ışın zaten zemini yakalar; ek güvence)
    if (this.camera.position.y < 0.28) this.camera.position.y = 0.28;

    this.lookPoint.copy(this._finalLook);
    this.camera.lookAt(this.lookPoint);
  }

  updateInspect(dt) {
    this.inspectBlend = Math.min(1, this.inspectBlend + dt / this.inspectDuration);
    const k = smootherstep(this.inspectBlend);

    this.camera.position.lerpVectors(this.inspectFromPos, this.inspectPose.position, k);
    this._finalLook.lerpVectors(this.inspectFromLook, this.inspectPose.target, k);
    this.lookPoint.copy(this._finalLook);
    this.camera.lookAt(this.lookPoint);
    this.setFov(THREE.MathUtils.lerp(this.inspectFromFov, this.inspectPose.fov, k));
  }

  setFov(fov) {
    if (Math.abs(fov - this.currentFov) < 0.005) return;
    this.currentFov = fov;
    this.camera.fov = fov;
    this.camera.updateProjectionMatrix();
  }

  get isInspectSettled() {
    return this.mode === 'inspect' && this.inspectBlend >= 1;
  }
}

function normalizeAngle(angle) {
  let a = angle % (Math.PI * 2);
  if (a > Math.PI) a -= Math.PI * 2;
  if (a < -Math.PI) a += Math.PI * 2;
  return a;
}

function smootherstep(t) {
  const x = THREE.MathUtils.clamp(t, 0, 1);
  return x * x * x * (x * (x * 6 - 15) + 10);
}
