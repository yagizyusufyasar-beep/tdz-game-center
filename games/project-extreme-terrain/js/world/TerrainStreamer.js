// Streams terrain chunk meshes around the player with two levels of detail.
import * as THREE from 'three';
import { WORLD } from '../data/worldLayout.js';

export class TerrainStreamer {
  constructor(scene, terrain) {
    this.scene = scene;
    this.terrain = terrain;
    this.chunkSize = 96;
    this.nearRadius = 3.4;
    this.farRadius = 10.2;
    this.group = new THREE.Group();
    this.group.name = 'terrain-chunks';
    this.scene.add(this.group);
    this.material = new THREE.MeshStandardMaterial({
      vertexColors: true, roughness: 0.97, metalness: 0.0, dithering: true,
    });
    this.chunks = new Map();
    this._lastKey = '';
    this._pending = [];
    this.pendingCount = 0;
    this.cols = Math.round(WORLD.size / this.chunkSize);
  }

  _chunkCenter(ix, iz) {
    return { x: -WORLD.half + (ix + 0.5) * this.chunkSize, z: -WORLD.half + (iz + 0.5) * this.chunkSize };
  }

  _desired(focusX, focusZ) {
    const ci = Math.floor((focusX + WORLD.half) / this.chunkSize);
    const cj = Math.floor((focusZ + WORLD.half) / this.chunkSize);
    const list = [];
    const R = Math.ceil(this.farRadius);
    for (let dz = -R; dz <= R; dz++) {
      for (let dx = -R; dx <= R; dx++) {
        const ix = ci + dx, iz = cj + dz;
        if (ix < 0 || iz < 0 || ix >= this.cols || iz >= this.cols) continue;
        const dist = Math.hypot(dx, dz);
        if (dist > this.farRadius) continue;
        const near = dist <= this.nearRadius;
        const c = this._chunkCenter(ix, iz);
        const dxm = c.x - focusX, dzm = c.z - focusZ;
        list.push({ ix, iz, cx: c.x, cz: c.z, lod: near ? 1 : 0, dist: dxm * dxm + dzm * dzm, key: `${ix}_${iz}_${near ? 1 : 0}` });
      }
    }
    return list;
  }

  /** Call every frame. Use a large budget for initial loading. */
  update(focusX, focusZ, budget = 3) {
    const ci = Math.floor((focusX + WORLD.half) / this.chunkSize);
    const cj = Math.floor((focusZ + WORLD.half) / this.chunkSize);
    const key = `${ci}_${cj}`;
    if (key !== this._lastKey) {
      this._lastKey = key;
      const desired = this._desired(focusX, focusZ);
      const wanted = new Set(desired.map(d => d.key));
      // Remove stale chunks.
      for (const [k, ch] of this.chunks) {
        if (!wanted.has(k)) {
          this.group.remove(ch.mesh);
          ch.mesh.geometry.dispose();
          this.chunks.delete(k);
        }
      }
      desired.sort((a, b) => a.dist - b.dist);
      this._pending = desired.filter(d => !this.chunks.has(d.key));
    }
    let built = 0;
    while (this._pending.length && built < budget) {
      const job = this._pending.shift();
      if (this.chunks.has(job.key)) continue;
      const segs = job.lod === 1 ? 24 : 10;
      const geo = this.terrain.createChunkGeometry(job.cx, job.cz, this.chunkSize, segs);
      const mesh = new THREE.Mesh(geo, this.material);
      mesh.receiveShadow = true;
      mesh.castShadow = false;
      mesh.matrixAutoUpdate = false;
      mesh.updateMatrix();
      this.group.add(mesh);
      this.chunks.set(job.key, { mesh, lod: job.lod });
      built++;
    }
    this.pendingCount = this._pending.length;
  }

  preload(focusX, focusZ) {
    this._lastKey = '';
    this.update(focusX, focusZ, 9999);
  }
}
