import RAPIER from '@dimforge/rapier3d-compat';

/**
 * Rapier3D fizik dünyası sarmalayıcısı.
 * - Statik dünya çarpışmaları (duvar, zemin, mobilya)
 * - Kinematik karakter kontrolcüsü
 * - Kamera ve etkileşim için ışın (ray) sorguları
 */
export class PhysicsWorld {
  static async create() {
    await RAPIER.init();
    return new PhysicsWorld();
  }

  constructor() {
    this.RAPIER = RAPIER;
    this.world = new RAPIER.World({ x: 0, y: -22, z: 0 });
    this.world.timestep = 1 / 60;
    this.staticColliders = [];
    this.colliderNames = new Map();
    this._ray = null;
    this._rayDirection = { x: 0, y: 0, z: -1 };
    this._rayOrigin = { x: 0, y: 0, z: 0 };
  }

  /**
   * Eksen hizalı (istenirse Y ekseninde döndürülmüş) statik kutu çarpışma gövdesi ekler.
   * @param {object} config
   * @param {[number, number, number]} config.size Tam genişlik, yükseklik, derinlik
   * @param {[number, number, number]} config.position Merkez konumu
   * @param {number} [config.rotationY]
   */
  addStaticBox({ size, position, rotationY = 0, name = '', friction = 0.8, restitution = 0.0 }) {
    const [w, h, d] = size;
    if (w <= 0 || h <= 0 || d <= 0) {
      throw new Error(`Geçersiz çarpışma kutusu boyutu: ${name}`);
    }

    const bodyDesc = RAPIER.RigidBodyDesc.fixed().setTranslation(position[0], position[1], position[2]);
    if (rotationY !== 0) {
      bodyDesc.setRotation(this._quatFromY(rotationY));
    }
    const body = this.world.createRigidBody(bodyDesc);

    const colliderDesc = RAPIER.ColliderDesc.cuboid(w / 2, h / 2, d / 2)
      .setFriction(friction)
      .setRestitution(restitution);
    const collider = this.world.createCollider(colliderDesc, body);

    this.staticColliders.push({ collider, body, name });
    if (name) this.colliderNames.set(collider.handle, name);
    return collider;
  }

  _quatFromY(angle) {
    return {
      x: 0,
      y: Math.sin(angle / 2),
      z: 0,
      w: Math.cos(angle / 2),
    };
  }

  createCharacterController(offset = 0.02) {
    return this.world.createCharacterController(offset);
  }

  /**
   * Işın izleme. Yön vektörü normalize edilir.
   * @param {{x:number,y:number,z:number}} origin
   * @param {{x:number,y:number,z:number}} direction
   * @param {number} maxToi
   * @param {object|null} excludeCollider
   * @returns {{timeOfImpact:number, collider:object}|null}
   */
  castRay(origin, direction, maxToi, excludeCollider = null) {
    const len = Math.hypot(direction.x, direction.y, direction.z);
    if (len < 1e-8) return null;
    this._rayOrigin.x = origin.x;
    this._rayOrigin.y = origin.y;
    this._rayOrigin.z = origin.z;
    this._rayDirection.x = direction.x / len;
    this._rayDirection.y = direction.y / len;
    this._rayDirection.z = direction.z / len;

    if (!this._ray) {
      this._ray = new RAPIER.Ray(this._rayOrigin, this._rayDirection);
    } else {
      this._ray.origin = this._rayOrigin;
      this._ray.dir = this._rayDirection;
    }

    const hit = this.world.castRay(
      this._ray,
      maxToi,
      true,
      undefined,
      undefined,
      excludeCollider ?? undefined
    );
    return hit ?? null;
  }

  /** Sabit adımlı güncelleme. dt saniyedir. */
  step(dt) {
    this.world.timestep = Math.min(Math.max(dt, 1 / 240), 1 / 30);
    this.world.step();
  }

  get colliderCount() {
    return this.world.colliders.len();
  }

  dispose() {
    this.world.free();
  }
}
