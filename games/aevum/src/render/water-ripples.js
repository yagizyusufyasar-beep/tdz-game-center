// Aevum - rings and wakes (view only): a small patch of moving water round the spot the camera looks at. Ships and
// waders push it, the rings run out on their own, and the water's shader reads the slopes from a tiny texture.
import * as THREE from 'three';

const R = 128, MASK = R - 1, CELL = 0.5, STEP = 1 / 30;   // 64 x 64 tiles
const SPEED = 1.7, C2 = (SPEED * STEP / CELL) * (SPEED * STEP / CELL) * 2;
export const RIPPLE_SPAN = R * CELL;

export class Ripples {
  constructor() {
    this.h = new Float32Array(R * R); this.v = new Float32Array(R * R); this.foam = new Float32Array(R * R);
    this.data = new Uint8Array(R * R * 4);
    this.px = new Uint32Array(this.data.buffer).fill(0xff008080);   // (every pixel as one number: slopes 128, no foam)
    const t = (this.tex = new THREE.DataTexture(this.data, R, R, THREE.RGBAFormat, THREE.UnsignedByteType));
    t.wrapS = t.wrapT = THREE.RepeatWrapping; t.magFilter = t.minFilter = THREE.LinearFilter; t.needsUpdate = true;
    this.centre = new THREE.Vector2(-1e4, -1e4);
    this.cx = this.cz = -1e6; this.acc = 0; this.busy = 0; this.tick = 0;
    this.lo = new Int16Array(R).fill(R); this.hi = new Int16Array(R).fill(-1);   // per row, the first and last cell that moves
    this.a = new Int16Array(R); this.b = new Int16Array(R);
    this.seenX = new Float32Array(1024); this.seenZ = new Float32Array(1024);   // where a unit was at the last step, by id
  }
  dispose() { this.tex.dispose(); }

  _clear(x, z) { const i = (z & MASK) * R + (x & MASK); this.h[i] = this.v[i] = this.foam[i] = 0; this.px[i] = 0xff008080; }
  // the patch follows the camera: cells that come in are still (what moved beside them is still in its row's span)
  _follow(cx, cz) {
    const dx = cx - this.cx, dz = cz - this.cz;
    if (!dx && !dz) return;
    if (Math.abs(dx) >= R || Math.abs(dz) >= R) { this.h.fill(0); this.v.fill(0); this.foam.fill(0); this.px.fill(0xff008080); this.lo.fill(R); this.hi.fill(-1); } else {
      const H = R / 2;
      for (let k = 0; k < Math.abs(dx); k++) { const x = dx > 0 ? this.cx + H + k : this.cx - H - 1 - k; for (let z = 0; z < R; z++) this._clear(x, z); }
      for (let k = 0; k < Math.abs(dz); k++) { const z = dz > 0 ? this.cz + H + k : this.cz - H - 1 - k; for (let x = 0; x < R; x++) this._clear(x, z); }
    }
    this.cx = cx; this.cz = cz; this.centre.set(cx * CELL, cz * CELL);
  }
  // push the water down (or up) round a spot, r in tiles
  _push(x, z, r, amount, foam) {
    const gx = x / CELL, gz = z / CELL, g = r / CELL, x0 = Math.ceil(gx - g), x1 = Math.floor(gx + g), z0 = Math.ceil(gz - g), z1 = Math.floor(gz + g);
    for (let j = z0; j <= z1; j++) for (let i = x0; i <= x1; i++) {
      const d = ((i - gx) * (i - gx) + (j - gz) * (j - gz)) / (g * g); if (d >= 1) continue;
      const k = (1 - d) * (1 - d), q = (j & MASK) * R + (i & MASK);
      const z = j & MASK, x = i & MASK; if (x < this.lo[z]) this.lo[z] = x; if (x > this.hi[z]) this.hi[z] = x;
      this.v[q] += amount * k; if (foam) this.foam[q] = Math.min(1, this.foam[q] + foam * k);
    }
  }
  _units(r) {
    const units = r.game.units, views = r.entityView && r.entityView.views, H = RIPPLE_SPAN / 2 - 2; let any = false;
    if (!views) return false;
    for (let k = 0; k < units.length; k++) {
      const u = units[k];
      if (Math.abs(u.x - this.centre.x) > H || Math.abs(u.z - this.centre.y) > H || u.dead || u.aboard || u.garrisoned || u.onWall) continue;
      const w = views.get(u.id); if (!w || w.vis === false) continue;   // (never a ring round someone the player cannot see)
      if (r.heightAt(w.x, w.z) > -0.03) continue;
      any = true;
      const s = u.id & 1023, dx = w.x - this.seenX[s], dz = w.z - this.seenZ[s], go = Math.hypot(dx, dz) / STEP;
      this.seenX[s] = w.x; this.seenZ[s] = w.z;
      if (go > 12) continue;   // (first seen here)
      if (u.naval) {
        const big = Math.min(1.5, (u.r || 0.8) * 1.1), fx = Math.sin(w.rot || 0), fz = Math.cos(w.rot || 0), f = Math.min(1, go / 2.4);
        if (f > 0.04) { this._push(w.x + fx * big, w.z + fz * big, 0.8, -0.009 * f, 0.05 * f); this._push(w.x - fx * big * 1.1, w.z - fz * big * 1.1, 0.8, 0.007 * f, 0.10 * f); }
        else if ((this.tick + u.id * 7) % 48 === 0) this._push(w.x, w.z, big + 0.5, -0.03, 0);
      } else if (go > 0.15) { if ((this.tick + u.id * 5) % 7 === 0) this._push(w.x, w.z, 0.72, -0.085, 0.22); }
      else if ((this.tick + u.id * 13) % 52 === 0) this._push(w.x, w.z, 0.72, -0.07, 0);
    }
    return any;
  }
  // one step of the water. Only the part of each row with something going on (and the cells round it) is worked through.
  _wave() {
    const { h, v, foam, px: out, lo, hi, a: from, b: to } = this, K = C2 * 2;
    for (let z = 0; z < R; z++) {
      const p = (z - 1) & MASK, q = (z + 1) & MASK, l = Math.min(lo[z], lo[p], lo[q]) - 1, m = Math.max(hi[z], hi[p], hi[q]) + 1;
      if (m < l) { from[z] = 0; to[z] = -1; } else if (l < 0 || m >= R) { from[z] = 0; to[z] = R - 1; } else { from[z] = l; to[z] = m; }
    }
    for (let z = 0; z < R; z++) {
      const a = z * R, up = ((z - 1) & MASK) * R, dn = ((z + 1) & MASK) * R;
      let x = from[z], w = h[a + ((x - 1) & MASK)], c = h[a + x];
      for (const e = to[z]; x <= e; x++) {
        const n = h[a + ((x + 1) & MASK)], i = a + x;
        v[i] = (v[i] + ((w + n + h[up + x] + h[dn + x]) * 0.25 - c) * K) * 0.982;
        w = c; c = n;
      }
    }
    let any = 0;
    for (let z = 0; z < R; z++) {
      let l = R, m = -1;
      for (let x = from[z], e = to[z], a = z * R; x <= e; x++) {
        const i = a + x, u = v[i], y = (h[i] + u) * 0.985, f = foam[i];
        if (y > 4e-4 || y < -4e-4 || u > 2e-4 || u < -2e-4) { h[i] = y; if (l === R) l = x; m = x; } else h[i] = v[i] = 0;
        if (f !== 0) { const g = f * 0.975; if (g > 4e-3) { foam[i] = g; if (l === R) l = x; m = x; } else foam[i] = 0; }
      }
      lo[z] = l; hi[z] = m; if (m >= 0) any = 1;
    }
    for (let z = 0; z < R; z++) {
      if (to[z] < 0) continue;
      const p = (z - 1) & MASK, q = (z + 1) & MASK, a = z * R, up = p * R, dn = q * R;
      let l = from[z] - 1, e = to[z] + 1;   // (a slope also changes where only the row above or below moved)
      if (to[p] >= 0) { l = Math.min(l, from[p]); e = Math.max(e, to[p]); }
      if (to[q] >= 0) { l = Math.min(l, from[q]); e = Math.max(e, to[q]); }
      if (l < 0 || e >= R) { l = 0; e = R - 1; }
      let w = h[a + ((l - 1) & MASK)], c = h[a + l];
      for (let x = l; x <= e; x++) {
        const n = h[a + ((x + 1) & MASK)], gx = (128 + (n - w) * 260) | 0, gz = (128 + (h[dn + x] - h[up + x]) * 260) | 0;
        out[a + x] = 0xff000000 | (foam[a + x] * 255) << 16 | (gz < 0 ? 0 : gz > 255 ? 255 : gz) << 8 | (gx < 0 ? 0 : gx > 255 ? 255 : gx);
        w = c; c = n;
      }
    }
    return any;
  }
  update(r, dt) {
    if (!r.game || !r.game.units) return;
    this.acc = Math.min(this.acc + dt, 3 * STEP);
    if (this.acc < STEP) return;
    const c = r._c; this._follow(Math.round(c.tx / CELL), Math.round(c.tz / CELL));
    let moved = false;
    while (this.acc >= STEP) {
      this.acc -= STEP; this.tick++;
      if (!this._units(r) && !this.busy) continue;   // (nobody in the water: nothing to do)
      this.busy = this._wave(); moved = true;
    }
    if (moved) this.tex.needsUpdate = true;
  }
}
