import * as THREE from 'three';
import { TAU } from './Utils.js';
// Small mesh authoring helper used by plants, props, items and landmarks. Accumulates one indexed, vertex-coloured geometry.
const _c = new THREE.Color(), _v = new THREE.Vector3(), _n = new THREE.Vector3(), _m = new THREE.Matrix4(), _q = new THREE.Quaternion(), _e = new THREE.Euler(), _nm = new THREE.Matrix3();
export class GeoBuilder {
  constructor() { this.p = []; this.n = []; this.u = []; this.c = []; this.i = []; }
  get count() { return this.p.length / 3; }
  col(c) { return c instanceof THREE.Color ? c : _c.set(c); }
  v(x, y, z, nx, ny, nz, u, v, c) { this.p.push(x, y, z); this.n.push(nx, ny, nz); this.u.push(u, v); this.c.push(c.r, c.g, c.b); return this.count - 1; }
  add(geo, color = '#ffffff', pos = [0, 0, 0], rot = [0, 0, 0], scale = 1, uvs = 1) {
    const s = Array.isArray(scale) ? scale : [scale, scale, scale]; _m.compose(_v.set(...pos), _q.setFromEuler(_e.set(...rot)), new THREE.Vector3(...s)); return this.addM(geo, color, _m, uvs);
  }
  addM(geo, color, m, uvs = 1) {
    const b = this.count, P = geo.attributes.position, N = geo.attributes.normal, T = geo.attributes.uv, c = this.col(color).clone(), GC = geo.attributes.color; _nm.getNormalMatrix(m);
    for (let k = 0; k < P.count; k++) { _v.fromBufferAttribute(P, k).applyMatrix4(m); _n.fromBufferAttribute(N, k).applyMatrix3(_nm).normalize(); const q = GC ? { r: GC.getX(k) * c.r, g: GC.getY(k) * c.g, b: GC.getZ(k) * c.b } : c; this.v(_v.x, _v.y, _v.z, _n.x, _n.y, _n.z, T ? T.getX(k) * uvs : 0, T ? T.getY(k) * uvs : 0, q); }
    if (geo.index) for (let k = 0; k < geo.index.count; k++) this.i.push(b + geo.index.getX(k)); else for (let k = 0; k < P.count; k++) this.i.push(b + k); return this;
  }
  box(w, h, d, color, pos, rot, uvs) { return this.add(new THREE.BoxGeometry(w, h, d), color, pos, rot, 1, uvs); }
  cyl(r0, r1, h, color, pos, rot, seg = 8) { return this.add(new THREE.CylinderGeometry(r1, r0, h, seg), color, pos, rot); }
  cone(r, h, color, pos, rot, seg = 7) { return this.add(new THREE.ConeGeometry(r, h, seg), color, pos, rot); }
  ball(r, color, pos, scale = 1, seg = 8, rot) { const s = Array.isArray(scale) ? scale : [scale, scale, scale]; return this.add(new THREE.SphereGeometry(r, seg, Math.max(4, seg * .7 | 0)), color, pos, rot || [0, 0, 0], s); }
  // Tube along points [[x,y,z,r],...] with smooth normals.
  tube(pts, seg, color, colorEnd = color, vScale = .25) {
    const c0 = this.col(color).clone(), c1 = this.col(colorEnd).clone(), N = pts.length; let base = this.count, len = 0; const t = new THREE.Vector3(), a = new THREE.Vector3(), b = new THREE.Vector3(), ref = new THREE.Vector3(1, 0, .01);
    for (let k = 0; k < N; k++) {
      const p = pts[k], q0 = pts[Math.max(0, k - 1)], q1 = pts[Math.min(N - 1, k + 1)]; t.set(q1[0] - q0[0], q1[1] - q0[1], q1[2] - q0[2]).normalize(); if (Math.abs(t.dot(ref)) > .95) ref.set(0, .01, 1); a.crossVectors(t, ref).normalize(); b.crossVectors(a, t).normalize(); ref.copy(b); if (k) len += Math.hypot(p[0] - q0[0], p[1] - q0[1], p[2] - q0[2]); const c = c0.clone().lerp(c1, k / (N - 1));
      for (let s = 0; s <= seg; s++) { const g = s / seg * TAU, x = Math.cos(g), y = Math.sin(g), nx = a.x * x + b.x * y, ny = a.y * x + b.y * y, nz = a.z * x + b.z * y; this.v(p[0] + nx * p[3], p[1] + ny * p[3], p[2] + nz * p[3], nx, ny, nz, s / seg * Math.max(1, Math.round(p[3] * 3)), len * vScale, c); }
      if (k) for (let s = 0; s < seg; s++) { const i = base + (k - 1) * (seg + 1) + s, j = i + seg + 1; this.i.push(i, i + 1, j, i + 1, j + 1, j); }
    } return this;
  }
  // Textured card. dir = up axis of the card, nrm = shading normal.
  card(x, y, z, w, h, dir, side, nrm, color, bend = 0) {
    const c = this.col(color).clone(), rows = bend ? 3 : 1, b = this.count; const f = new THREE.Vector3().crossVectors(side, dir);
    for (let r = 0; r <= rows; r++) { const t = r / rows, k = bend * t * t; for (const s of [-.5, .5]) this.v(x + side.x * s * w + dir.x * h * t + f.x * k, y + side.y * s * w + dir.y * h * t + f.y * k - Math.abs(k) * .5, z + side.z * s * w + dir.z * h * t + f.z * k, nrm.x, nrm.y, nrm.z, s + .5, t, c); }
    for (let r = 0; r < rows; r++) { const i = b + r * 2; this.i.push(i, i + 1, i + 2, i + 1, i + 3, i + 2); } return this;
  }
  tri(a, b, c, color) { const q = this.col(color).clone(), u = new THREE.Vector3(...b).sub(new THREE.Vector3(...a)), w = new THREE.Vector3(...c).sub(new THREE.Vector3(...a)), n = u.cross(w).normalize(), s = this.count; this.v(...a, n.x, n.y, n.z, 0, 0, q); this.v(...b, n.x, n.y, n.z, 1, 0, q); this.v(...c, n.x, n.y, n.z, .5, 1, q); this.i.push(s, s + 1, s + 2); return this; }
  build() { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(this.p, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(this.n, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(this.u, 2)); g.setAttribute('color', new THREE.Float32BufferAttribute(this.c, 3)); g.setIndex(this.i); g.computeBoundingSphere(); g.computeBoundingBox(); return g; }
}
// Noise-displaced rock lump.
export function rockGeo(simplex, seed, detail = 2, squash = .75, rough = .35) {
  const g = new THREE.IcosahedronGeometry(1, detail), P = g.attributes.position, cache = new Map(), v = new THREE.Vector3();
  for (let i = 0; i < P.count; i++) { v.fromBufferAttribute(P, i).normalize(); const k = v.toArray().map(q => q.toFixed(3)).join(); let r = cache.get(k); if (r === undefined) { r = 1 + rough * simplex.n3(v.x * 1.3 + seed * 7, v.y * 1.3, v.z * 1.3 + seed) + rough * .4 * simplex.n3(v.x * 3.1, v.y * 3.1 + seed * 3, v.z * 3.1); const f = Math.max(Math.abs(v.x + v.y * .3), Math.abs(v.z - v.y * .2)); r *= f > .82 ? .82 / f * .4 + .6 : 1; cache.set(k, r); } P.setXYZ(i, v.x * r, v.y * r * squash, v.z * r); }
  g.computeVertexNormals(); return g;
}
