// Builds road ribbons and bridges from the carved route profiles.
import * as THREE from 'three';
import { getMaterials, getRoadMaterial } from './Materials.js';
import { addMesh, addTube, roundedBoxGeo, TUBE_DARK, TUBE_GALV, CHROME_MAT } from '../vehicles/VehicleGeometry.js';

export class RoadBuilder {
  constructor(scene, terrain, collisionWorld) {
    this.scene = scene;
    this.terrain = terrain;
    this.collisionWorld = collisionWorld;
    this.group = new THREE.Group();
    this.group.name = 'roads';
    this.scene.add(this.group);
    this.M = getMaterials();
    this._buildRibbons();
    this._buildBridges();
  }

  _buildRibbons() {
    for (const route of this.terrain.routes) {
      const ss = route.samples;
      const n = ss.length;
      const pos = new Float32Array(n * 2 * 3);
      const uv = new Float32Array(n * 2 * 2);
      const idx = [];
      let dist = 0;
      const half = route.halfWidth;
      for (let i = 0; i < n; i++) {
        const s = ss[i];
        if (i > 0) dist += Math.hypot(s.x - ss[i - 1].x, s.z - ss[i - 1].z);
        const off = (route.kind === 'asphalt') ? 0.068 : 0.075;
        const lx = s.x + s.lx * half, lz = s.z + s.lz * half;
        const rx = s.x - s.lx * half, rz = s.z - s.lz * half;
        const yL = this._surfaceY(lx, lz, s.y + off);
        const yR = this._surfaceY(rx, rz, s.y + off);
        const base = i * 6;
        pos[base] = lx; pos[base + 1] = s.y + off; pos[base + 2] = lz;
        pos[base + 3] = rx; pos[base + 4] = s.y + off; pos[base + 5] = rz;
        const uBase = i * 4;
        const v = dist / 10.5;
        uv[uBase] = 0; uv[uBase + 1] = v;
        uv[uBase + 2] = 1; uv[uBase + 3] = v;
        if (i < n - 1) {
          const a = i * 2, b = a + 1, c = a + 2, d = a + 3;
          idx.push(a, b, c, b, d, c);
        }
      }
      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
      geo.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
      geo.setIndex(idx);
      geo.computeVertexNormals();
      geo.computeBoundingSphere();
      const mat = getRoadMaterial(route.kind);
      const mesh = new THREE.Mesh(geo, mat);
      mesh.receiveShadow = true;
      mesh.castShadow = false;
      mesh.renderOrder = 1;
      this.group.add(mesh);

      // Subtle darker shoulder strips to blend ribbon edges into terrain.
      const edgeGeo = this._buildShoulders(route);
      if (edgeGeo) {
        const edgeMat = new THREE.MeshStandardMaterial({ color: route.kind === 'asphalt' ? 0x5f5b52 : 0x66543e, roughness: 0.98, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1 });
        const edgeMesh = new THREE.Mesh(edgeGeo, edgeMat);
        edgeMesh.receiveShadow = true;
        this.group.add(edgeMesh);
      }
    }
  }

  _surfaceY(x, z, fallback) { return fallback; }

  _buildShoulders(route) {
    const ss = route.samples;
    const pos = [], idx = [];
    let vi = 0;
    const inner = route.halfWidth, outer = route.halfWidth + 1.15;
    for (let i = 0; i < ss.length; i++) {
      const s = ss[i];
      const y = s.y;
      for (const side of [1, -1]) {
        const ix = s.x + s.lx * inner * side, iz = s.z + s.lz * inner * side;
        const ox = s.x + s.lx * outer * side, oz = s.z + s.lz * outer * side;
        pos.push(ix, y + 0.035, iz, ox, Math.max(this.terrain.heightAt(ox, oz) + 0.035, y - 0.32), oz);
        if (i < ss.length - 1) {
          const a = vi, b = vi + 1, c = vi + 2, d = vi + 3;
          if (side === 1) idx.push(a, b, c, b, d, c); else idx.push(a, c, b, b, c, d);
        }
        vi += 2;
      }
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    geo.setIndex(idx);
    geo.computeVertexNormals();
    return geo;
  }

  _buildBridges() {
    for (const span of this.terrain.bridges) {
      const ss = span.samples;
      if (ss.length < 2) continue;
      const isAsphalt = span.kind === 'asphalt';
      const deckHalf = span.halfWidth + 0.35;
      const slabMat = isAsphalt ? this.M.concreteDark : this.M.woodDark;
      const railMat = isAsphalt ? TUBE_DARK : this.M.woodDark;
      const g = new THREE.Group();
      g.name = 'bridge-' + span.routeId;
      this.group.add(g);

      for (let i = 0; i < ss.length - 1; i++) {
        const a = ss[i], b = ss[i + 1];
        const dx = b.x - a.x, dz = b.z - a.z;
        const len = Math.hypot(dx, dz) + 0.18;
        const yaw = Math.atan2(dx, dz);
        const mx = (a.x + b.x) / 2, mz = (a.z + b.z) / 2, my = (a.y + b.y) / 2;
        // Deck slab.
        const slab = new THREE.Mesh(roundedBoxGeo(deckHalf * 2 + 0.55, 0.34, len, 0.05, 0.02), slabMat);
        slab.position.set(mx, my - 0.2, mz); slab.rotation.y = yaw;
        slab.castShadow = true; slab.receiveShadow = true; g.add(slab);
        // Side beams / stringers.
        const lx = a.lx, lz = a.lz; // left normal
        for (const side of [-1, 1]) {
          const ox = mx + lx * side * (deckHalf + 0.2), oz = mz + lz * side * (deckHalf + 0.2);
          const beam = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.42, len), isAsphalt ? this.M.steelDark : this.M.woodDark);
          beam.position.set(ox, my - 0.34, oz); beam.rotation.y = yaw; beam.castShadow = true; g.add(beam);
        }
        // Dark side trim under the road ribbon edge.
        for (const side of [-1, 1]) {
          const ox = mx + lx * side * (deckHalf + 0.02), oz = mz + lz * side * (deckHalf + 0.02);
          const curb = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.16, len), this.M.concreteDark);
          curb.position.set(ox, my - 0.04, oz); curb.rotation.y = yaw; curb.castShadow = true; g.add(curb);
        }
      }

      // Railings + collision boxes.
      for (const side of [-1, 1]) {
        for (let i = 0; i < ss.length; i++) {
          const s = ss[i];
          const ox = s.x + s.lx * side * (deckHalf + 0.08), oz = s.z + s.lz * side * (deckHalf + 0.08);
          // Posts.
          const postH = isAsphalt ? 1.15 : 1.0;
          const post = new THREE.Mesh(new THREE.BoxGeometry(0.13, postH, 0.13), railMat);
          post.position.set(ox, s.y + postH / 2 + 0.02, oz); post.castShadow = true; g.add(post);
          if (i < ss.length - 1) {
            const t = ss[i + 1];
            const tx = t.x + t.lx * side * (deckHalf + 0.08), tz = t.z + t.lz * side * (deckHalf + 0.08);
            const dx = tx - ox, dz = tz - oz, dy = t.y - s.y;
            const len = Math.hypot(dx, dz, dy);
            const mid = new THREE.Vector3((ox + tx) / 2, (s.y + t.y) / 2, (oz + tz) / 2);
            for (const hh of (isAsphalt ? [0.55, 1.02] : [0.52, 0.95])) {
              const rail = addTube(g, [ox, s.y + hh, oz], [tx, t.y + hh, tz], isAsphalt ? 0.055 : 0.07, railMat, 7);
            }
            // Collision barrier along the railing (keeps vehicles on the deck).
            this.collisionWorld.addBox(mid.x, mid.z, 0.24, len / 2 + 0.06, Math.atan2(dx, dz), 'bridge railing', { damage: 0.9 });
          }
        }
      }

      if (isAsphalt) {
        // Steel truss superstructure for the highway bridge.
        const trussH = 4.8;
        for (const side of [-1, 1]) {
          const pts = ss.map(s => new THREE.Vector3(s.x + s.lx * side * (deckHalf + 0.12), s.y + trussH, s.z + s.lz * side * (deckHalf + 0.12)));
          // Top chord.
          for (let i = 0; i < pts.length - 1; i++) addTube(g, pts[i], pts[i + 1], 0.13, TUBE_GALV, 8);
          // Verticals + diagonals.
          for (let i = 0; i < ss.length; i++) {
            const s = ss[i];
            const bx = s.x + s.lx * side * (deckHalf + 0.12), bz = s.z + s.lz * side * (deckHalf + 0.12);
            const base = new THREE.Vector3(bx, s.y + 0.05, bz);
            const top = pts[i];
            if (i > 0 && i < ss.length - 1) addTube(g, base, top, 0.085, TUBE_GALV, 7);
            if (i < ss.length - 1) {
              const s2 = ss[i + 1];
              const bx2 = s2.x + s2.lx * side * (deckHalf + 0.12), bz2 = s2.z + s2.lz * side * (deckHalf + 0.12);
              const base2 = new THREE.Vector3(bx2, s2.y + 0.05, bz2);
              if (i % 2 === 0) addTube(g, base, pts[i + 1], 0.07, this.M.steel, 7);
              else addTube(g, base2, pts[i], 0.07, this.M.steel, 7);
            }
          }
        }
        // Overhead cross beams.
        for (let i = 1; i < ss.length - 1; i += 2) {
          const s = ss[i];
          const a = new THREE.Vector3(s.x + s.lx * (deckHalf + 0.12), s.y + trussH, s.z + s.lz * (deckHalf + 0.12));
          const b = new THREE.Vector3(s.x - s.lx * (deckHalf + 0.12), s.y + trussH, s.z - s.lz * (deckHalf + 0.12));
          addTube(g, a, b, 0.11, TUBE_GALV, 8);
          const mid = a.clone().lerp(b, 0.5);
          addTube(g, mid, new THREE.Vector3(mid.x, mid.y + 0.8, mid.z), 0.06, this.M.steel, 6);
          for (const side of [-1, 1]) addTube(g, a.clone().lerp(b, 0.5 + side * 0.25), new THREE.Vector3(mid.x, mid.y + 0.8, mid.z), 0.05, this.M.steel, 6);
        }
        // Piers in the river.
        if (ss.length >= 4) {
          for (const idx of [1, Math.floor(ss.length / 2), ss.length - 2]) {
            const s = ss[Math.max(0, Math.min(ss.length - 2, idx))];
            const bed = this.terrain.heightAt(s.x, s.z);
            const topY = s.y - 0.38;
            const h = Math.max(2, topY - bed + 1.5);
            const pier = new THREE.Mesh(new THREE.CylinderGeometry(0.95, 1.15, h, 12), this.M.concrete);
            pier.position.set(s.x, bed - 1.5 + h / 2, s.z); pier.castShadow = true; pier.receiveShadow = true; g.add(pier);
            const cap = new THREE.Mesh(new THREE.BoxGeometry(deckHalf * 1.2, 0.4, 0.9), this.M.concreteDark);
            cap.position.set(s.x, topY - 0.1, s.z); cap.rotation.y = Math.atan2(s.tx, s.tz); g.add(cap);
          }
        }
      } else {
        // Timber trestles under wooden bridges.
        for (let i = 1; i < ss.length - 1; i += 2) {
          const s = ss[i];
          const bed = this.terrain.heightAt(s.x, s.z);
          const topY = s.y - 0.35;
          for (const side of [-1, 1]) {
            const ox = s.x + s.lx * side * (deckHalf - 0.35), oz = s.z + s.lz * side * (deckHalf - 0.35);
            const h = Math.max(0.8, topY - bed + 0.6);
            addTube(g, [ox, topY, oz], [ox, bed - 0.6, oz], 0.16, this.M.woodDark, 7);
            addTube(g, [ox, topY - 0.3, oz], [s.x - s.lx * side * (deckHalf - 0.35), (topY + bed) / 2, s.z - s.lz * side * (deckHalf - 0.35)], 0.09, this.M.woodDark, 6);
          }
        }
      }
    }
  }
}
