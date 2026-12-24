import * as THREE from 'three';
import { buildTypes, makeMaterials } from './VegetationModels.js';
import { nodeOf, TREES } from './ResourceSpawner.js';
import { wrapAngle, rnd } from '../core/Utils.js';
const M = new THREE.Matrix4(), Q = new THREE.Quaternion(), E = new THREE.Euler(), P = new THREE.Vector3(), S = new THREE.Vector3(), C = new THREE.Color();
// Streams scattered plants/rocks per chunk and packs the visible ones into one InstancedMesh per model part and LOD.
export class Vegetation {
  constructor(game) {
    this.game = game; this.mats = makeMaterials(game.assets); this.types = buildTypes(); this.chunks = new Map(); this.pools = new Map(); this.depleted = new Map(); this.dirty = true; this.lastPos = new THREE.Vector3(1e9, 0, 0); this.lastYaw = 0; this.falling = []; this.sweep = 0; this.byId = new Map();
    for (const name in this.types) this.types[name].parts.forEach((p, i) => { this.pools.set(name + i + 'n', this.pool(p.near, p.mat, name, true)); if (!this.types[name].noFar && p.far !== p.near) this.pools.set(name + i + 'f', this.pool(p.far, p.mat, name, false)); });
  }
  pool(geo, mat, name, near) { return { geo, mat: this.mats[mat], cap: 0, mesh: null, n: 0, cast: near && !(this.types[name].small && !/bush|berry|log/i.test(name)), recv: near }; }
  ensure(p, n) { if (p.mesh && p.cap >= n) return p.mesh; if (p.mesh) { this.game.sm.scene.remove(p.mesh); p.mesh.dispose(); } p.cap = Math.max(32, Math.ceil(n * 1.4)); const m = p.mesh = new THREE.InstancedMesh(p.geo, p.mat, p.cap); m.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(p.cap * 3), 3); m.instanceMatrix.setUsage(THREE.DynamicDrawUsage); m.instanceColor.setUsage(THREE.DynamicDrawUsage); m.castShadow = p.cast; m.receiveShadow = p.recv; m.frustumCulled = false; m.matrixAutoUpdate = false; this.game.sm.scene.add(m); return m; }
  loadChunk(cx, cz) {
    const items = this.game.spawner.scatter(cx, cz), now = this.game.time.total; for (const it of items) this.prepare(it, now); this.chunks.set(cx + ',' + cz, items); this.dirty = true;
  }
  prepare(it, now) {
    const T = this.types[it.t]; it.type = T; it.m = new Float32Array(16); E.set((it.hue - .5) * (TREES.has(it.t) ? .09 : .16), it.r, (it.hue * 7 % 1 - .5) * (TREES.has(it.t) ? .09 : .16)); M.compose(P.set(it.x, it.y, it.z), Q.setFromEuler(E), S.set(it.s, it.sy, it.s)); M.toArray(it.m);
    const l = .8 + .36 * (it.hue * 13 % 1); C.setRGB(l * (1 + (it.hue - .5) * .22), l, l * (1 - (it.hue - .5) * .2)); it.c = [C.r, C.g, C.b]; const d = this.depleted.get(it.id); it.dead = d !== undefined && d > now; if (d !== undefined && !it.dead) this.depleted.delete(it.id); it.hp = undefined; this.byId.set(it.id, it); if (!it.dead) this.addCollider(it);
  }
  addCollider(it) { const c = it.type.collider; if (!c || it.col) return; it.col = { x: it.x, z: it.z, r: c.r * it.s, y0: it.y - 1, y1: it.y + c.h * it.sy, top: c.top, item: it }; this.game.colliders.add(it.col); }
  unloadChunk(cx, cz) { const k = cx + ',' + cz, l = this.chunks.get(k); if (!l) return; for (const it of l) { if (it.col) { this.game.colliders.remove(it.col); it.col = null; } this.byId.delete(it.id); } this.chunks.delete(k); this.dirty = true; }
  // Mark a node harvested; it regrows later.
  deplete(it, felled, dir) { if (it.dead) return; it.dead = true; const n = nodeOf(it.t); this.depleted.set(it.id, this.game.time.total + (n?.respawn || 400) * rnd(.85, 1.2)); if (it.col) { this.game.colliders.remove(it.col); it.col = null; } this.dirty = true; if (felled) this.fell(it, dir); }
  fell(it, dir) { const g = new THREE.Group(); for (const p of it.type.parts) { const m = new THREE.Mesh(p.near, this.mats[p.mat]); m.castShadow = true; g.add(m); } g.position.set(it.x, it.y, it.z); g.scale.set(it.s, it.sy, it.s); const base = new THREE.Quaternion().setFromEuler(new THREE.Euler(0, it.r, 0)), ax = new THREE.Vector3(Math.cos(dir), 0, -Math.sin(dir)); this.game.sm.scene.add(g); this.falling.push({ g, base, ax, a: 0, v: .12, t: 0, it }); }
  update(dt, cam, yaw) {
    for (let i = this.falling.length - 1; i >= 0; i--) { const f = this.falling[i]; f.t += dt; if (f.a < 1.5) { f.v += dt * (1.2 + f.a * 2.4); f.a = Math.min(1.5, f.a + f.v * dt); if (f.a >= 1.5) { this.game.audio.play('treefall', f.g.position); this.game.fx.burst(f.g.position, '#8a7a5a', 16, 3); this.game.noise(f.g.position, 60, 'crash'); } } f.g.quaternion.setFromAxisAngle(f.ax, f.a).multiply(f.base); if (f.t > 4) f.g.position.y -= dt * 1.2; if (f.t > 6) { this.game.sm.scene.remove(f.g); this.falling.splice(i, 1); } }
    this.sweep += dt; if (this.sweep > 4) { this.sweep = 0; const now = this.game.time.total, p = this.game.player.pos; for (const [id, t] of this.depleted) if (t <= now) { const it = this.byId.get(id); if (it) { if (Math.hypot(it.x - p.x, it.z - p.z) < 16 || this.game.building?.blocksNode(it.x, it.z)) continue; it.dead = false; it.hp = undefined; this.addCollider(it); this.dirty = true; } this.depleted.delete(id); } }
    if (this.dirty || Math.abs(wrapAngle(yaw - this.lastYaw)) > .2 || this.lastPos.distanceToSquared(cam) > 36) this.pack(cam, yaw);
  }
  pack(cam, yaw) {
    this.dirty = false; this.lastYaw = yaw; this.lastPos.copy(cam); const g = this.game.sm.gfx, vr = g.vegRadius, dr = g.detailRadius, near = g.detailRadius * .62, sr = g.shadow ? Math.min(g.shadowRange, 90) : 20, fx = -Math.sin(yaw), fz = -Math.cos(yaw), counts = this.counts ||= {}; const lists = this.lists ||= new Map(); for (const l of lists.values()) l.length = 0;
    const cosF = Math.cos(Math.min(1.5, Math.atan(Math.tan(this.game.sm.camera.fov * Math.PI / 360) * this.game.sm.camera.aspect) + .42));
    for (const items of this.chunks.values()) for (const it of items) {
      if (it.dead) continue; const dx = it.x - cam.x, dz = it.z - cam.z, d2 = dx * dx + dz * dz, T = it.type, lim = T.small ? dr : T.mid ? vr * .72 : vr; if (d2 > lim * lim) continue; const d = Math.sqrt(d2); if (d > sr && (dx * fx + dz * fz) / d < cosF) continue;
      const lod = d < near || T.noFar ? 'n' : 'f', k = it.t + lod; let l = lists.get(k); if (!l) lists.set(k, l = []); l.push(it);
    }
    for (const name in this.types) { const T = this.types[name]; T.parts.forEach((p, i) => { const same = T.noFar || p.far === p.near; const a = lists.get(name + 'n') || [], f = lists.get(name + 'f') || []; this.fill(this.pools.get(name + i + 'n'), a, same ? f : null); if (!same) this.fill(this.pools.get(name + i + 'f'), f, null); }); }
  }
  fill(p, a, b) { const n = a.length + (b ? b.length : 0); if (!n) { if (p.mesh) { p.mesh.count = 0; p.mesh.visible = false; } return; } const m = this.ensure(p, n), A = m.instanceMatrix.array, K = m.instanceColor.array; let i = 0; for (const l of b ? [a, b] : [a]) for (const it of l) { A.set(it.m, i * 16); K[i * 3] = it.c[0]; K[i * 3 + 1] = it.c[1]; K[i * 3 + 2] = it.c[2]; i++; } m.count = n; m.visible = true; m.instanceMatrix.clearUpdateRanges(); m.instanceMatrix.addUpdateRange(0, n * 16); m.instanceMatrix.needsUpdate = true; m.instanceColor.clearUpdateRanges(); m.instanceColor.addUpdateRange(0, n * 3); m.instanceColor.needsUpdate = true; }
  setVisible(v) { for (const p of this.pools.values()) if (p.mesh) p.mesh.visible = v && p.mesh.count > 0; }
  // Closest harvestable node near a point, favouring what the player looks at.
  find(pos, dir, reach, filter) { let best = null, bs = 1e9; const cx = Math.floor((pos.x + 1536) / 96), cz = Math.floor((pos.z + 1536) / 96); for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) { const l = this.chunks.get((cx + i) + ',' + (cz + j)); if (!l) continue; for (const it of l) { if (it.dead) continue; const dx = it.x - pos.x, dz = it.z - pos.z, r = it.type.collider ? it.type.collider.r * it.s : .3, d = Math.hypot(dx, dz) - r; if (d > reach || Math.abs(it.y - pos.y) > 3.2 + r) continue; const n = nodeOf(it.t); if (!n || (filter && !filter(n, it))) continue; const L = Math.hypot(dx, dz) || 1, dot = (dx * dir.x + dz * dir.z) / L; if (dot < .35 && L > r + .55) continue; const s = Math.max(d, 0) + (1 - dot) * 1.6; if (s < bs) { bs = s; best = it; } } } return best; }
  serialize() { const now = this.game.time.total, o = {}; for (const [k, t] of this.depleted) if (t > now) o[k] = Math.round(t); return o; }
  restore(o) { this.depleted = new Map(Object.entries(o || {})); }
}
