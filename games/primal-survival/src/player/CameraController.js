import * as THREE from 'three';
import { clamp, damp, lerp } from '../core/Utils.js';
import { settings } from '../core/Settings.js';
const _d = new THREE.Vector3(), _p = new THREE.Vector3(), _t = new THREE.Vector3(), _r = new THREE.Vector3();
// Third-person orbit with shoulder offset, first person, and a wider orbit while riding.
export class CameraController {
  constructor(game) { this.game = game; this.cam = game.sm.camera; this.yaw = 0; this.pitch = -.12; this.dist = 3.4; this.want = 3.4; this.first = false; this.trauma = 0; this.pivot = new THREE.Vector3(); this.fov = settings.fov; this.dir = new THREE.Vector3(); this.roll = 0; this.recoil = 0; this.eye = 0; this.snap = true; }
  shake(a) { if (!settings.screenShake) return; this.trauma = Math.min(1, this.trauma + a * .6); }
  shakeAt(p, a, r) { const d = this.cam.position.distanceTo(p); if (d < r) this.shake(a * (1 - d / r)); }
  toggle() { this.first = !this.first; if (!this.first) this.want = Math.max(this.want, 2.6); }
  update(dt, look) {
    const g = this.game, p = g.player, m = p.mount, inp = g.input, aim = p.aiming; const z = aim && this.game.items[p.heldId]?.zoom ? .45 : 1; this.yaw -= look.x * z; this.pitch = clamp(this.pitch - look.y * z, -1.45, 1.4); this.recoil = damp(this.recoil, 0, 9, dt);
    if (inp.wheel && inp.enabled && !g.building.placing && !g.ui.open && !g.ui.radial?.active) { if (this.first && inp.wheel > 0) { this.first = false; this.want = 1.8; } else if (!this.first) { this.want = clamp(this.want * (inp.wheel > 0 ? 1.16 : .86), 1.1, 7); if (this.want < 1.25 && inp.wheel < 0) this.first = true; } }
    const fp = this.first && !p.dead; this.isFirst = fp; const cp = Math.cos(this.pitch); this.dir.set(-Math.sin(this.yaw) * cp, Math.sin(this.pitch), -Math.cos(this.yaw) * cp);
    let h = p.dead ? .5 : m ? .75 : p.swimming ? 1.35 : p.crouching ? 1.18 : 1.64; this.eye = this.snap ? h : damp(this.eye, h, 10, dt); _p.copy(p.pos); _p.y += this.eye;
    if (fp) { if (!m && !p.swimming && settings.bobbing && p.grounded) { const b = Math.min(1, p.speed2D / 5); _p.y += Math.sin(p.model.phase * 2) * .022 * b; } this.pivot.copy(_p); this.cam.position.copy(_p).addScaledVector(this.dir, m ? .1 : .12); this.dist = 0; }
    else {
      const k = this.snap ? 1 : 1 - Math.exp(-dt * (m ? 14 : 18)); this.pivot.x = lerp(this.pivot.x, _p.x, k); this.pivot.z = lerp(this.pivot.z, _p.z, k); this.pivot.y = lerp(this.pivot.y, _p.y + (m ? .3 : .08), this.snap ? 1 : 1 - Math.exp(-dt * 11));
      let D = m ? clamp(m.length * .95 + 2.6, 5, 24) * (this.want / 3.4) : aim ? Math.min(this.want, 1.75) : this.want, sh = m ? 0 : aim ? .55 : .38 * clamp((this.want - 1) / 1.5);
      _r.set(Math.cos(this.yaw), 0, -Math.sin(this.yaw)); _t.copy(this.pivot).addScaledVector(_r, sh); if (m) _t.y += m.radius * .5; const free = this.clear(_t, this.dir, D); this.dist = free < this.dist ? free : damp(this.dist, free, this.snap ? 1e3 : 6, dt); this.cam.position.copy(_t).addScaledVector(this.dir, -this.dist);
      const gy = this.floor(this.cam.position) + .28; if (this.cam.position.y < gy) this.cam.position.y = gy; const wy = g.waterLevelAt(this.cam.position); if (!p.headUnder && Math.abs(this.cam.position.y - wy) < .25 && this.floor(this.cam.position) < wy) this.cam.position.y = wy + .25;
    }
    this.snap = false; this.trauma = Math.max(0, this.trauma - dt * 1.5); const q = this.trauma * this.trauma, t = performance.now() * .001; this.roll = damp(this.roll, 0, 8, dt);
    this.cam.rotation.set(this.pitch + this.recoil + q * .06 * Math.sin(t * 41), this.yaw + q * .06 * Math.sin(t * 37 + 2), this.roll + q * .05 * Math.sin(t * 29 + 4), 'YXZ'); const f = settings.fov * (aim ? (this.game.items[p.heldId]?.zoom ? this.game.items[p.heldId].zoom / 68 : .8) : 1) + (p.sprinting && p.speed2D > 5 ? 5 : 0) + (m && m.speed > 10 ? 7 : 0); this.fov = damp(this.fov, f, 8, dt); if (Math.abs(this.cam.fov - this.fov) > .02) { this.cam.fov = this.fov; this.cam.updateProjectionMatrix(); } this.cam.updateMatrixWorld();
  }
  floor(p) { return this.game.zoneOf(p) ? this.game.caves.floorAt(p.x, p.z) : this.game.gen.heightAt(p.x, p.z); }
  // Longest unobstructed distance from the pivot backwards.
  clear(o, d, D) {
    const g = this.game, cave = g.zoneOf(o), n = Math.ceil(D / .3); let far = D; for (let i = 1; i <= n; i++) { const s = i / n * D, x = o.x - d.x * s, y = o.y - d.y * s, z = o.z - d.z * s; if (cave ? !g.caves.open(x, y, z, .2) : y < g.gen.heightAt(x, z) + .15) { far = Math.max(.5, s - .3); break; } }
    _d.copy(o).addScaledVector(d, -far); const h = g.building.raycast(o, _d); if (h) far = Math.max(.45, far * h.t - .15); return far;
  }
  // Point the crosshair rests on, limited to range.
  aimPoint(range = 120, out = new THREE.Vector3()) {
    const g = this.game, o = this.cam.position, d = this.dir, cave = g.zoneOf(o); let t = range; for (let s = .5; s < range; s += s < 12 ? .25 : s < 60 ? .8 : 2) { const x = o.x + d.x * s, y = o.y + d.y * s, z = o.z + d.z * s; if (cave ? !g.caves.open(x, y, z, 0) : y < g.gen.heightAt(x, z)) { t = s; break; } } out.copy(o).addScaledVector(d, t); const h = g.building.raycast(o, out); if (h) out.lerpVectors(o, out, h.t); return out;
  }
}
