// King mode interiors (owner 2026-12-14): the furniture inside a building you can walk into in third person. The
// building itself is the real model: while the walked unit is inside, renderer._placeInterior cuts its roof away with a
// clipping plane (and draws its inner faces), so the room is exactly the hall seen from outside. View only: the sim
// never sees any of it (the walked unit waits at the door in the sim while its drawn model walks around in here).
// Local frame: origin at the building centre on the ground, the door on +z (the building's front), 1 unit = 1.8 m.
// The numbers come from the Stone Age town centre model: walls at x -3.5 / +3.25 and z -1.85 / +1.35, the doorway
// x -0.45 .. +0.62 up to 2.5, the porch out to z 3.1.
import * as THREE from 'three';

const M = (c, o = {}) => new THREE.MeshLambertMaterial(Object.assign({ color: c }, o));
const WOOD = M(0x6b4a2b), DARK = M(0x3e2b1b), STONE = M(0x8d877e), FUR = M(0xa98b68), FUR2 = M(0x6e5440),
  CLAY = M(0xb5683d), FLOOR = M(0x6a5038), BONE = M(0xe8dcc0),
  FLAME = new THREE.MeshBasicMaterial({ color: 0xffa040 }), FLAME2 = new THREE.MeshBasicMaterial({ color: 0xffe08a }), EMBER = new THREE.MeshBasicMaterial({ color: 0xd2491c });

function box(g, w, h, d, m, x, y, z, ry = 0) { const o = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), m); o.position.set(x, y, z); o.rotation.y = ry; g.add(o); return o; }
function cyl(g, r, h, m, x, y, z, n = 8) { const o = new THREE.Mesh(new THREE.CylinderGeometry(r, r, h, n), m); o.position.set(x, y, z); g.add(o); return o; }
function log(g, r, len, x, y, z, ry) { const p = new THREE.Group(); p.position.set(x, y, z); p.rotation.y = ry; const o = new THREE.Mesh(new THREE.CylinderGeometry(r, r, len, 7), WOOD); o.rotation.z = Math.PI / 2; p.add(o); g.add(p); return p; }

export function buildTownCentreInterior() {
  const g = new THREE.Group();
  const X0 = -3.3, X1 = 3.05, Z0 = -1.65, Z1 = 1.15, DX = 0.08;
  // an earth floor over the model's own (dark) floor
  box(g, X1 - X0 + 0.2, 0.03, Z1 - Z0 + 0.25, FLOOR, (X0 + X1) / 2, 0.04, (Z0 + Z1) / 2);
  // hearth in the middle: a stone ring, crossed logs, embers and a flame
  const HX = 0.05, HZ = -0.3;
  for (let i = 0; i < 9; i++) { const a = i / 9 * Math.PI * 2; const s = new THREE.Mesh(new THREE.DodecahedronGeometry(0.11), STONE); s.position.set(HX + Math.cos(a) * 0.4, 0.09, HZ + Math.sin(a) * 0.4); s.rotation.set(a, a * 2, 0); g.add(s); }
  log(g, 0.045, 0.6, HX, 0.1, HZ, 0.5); log(g, 0.045, 0.6, HX, 0.13, HZ, -0.7); log(g, 0.045, 0.55, HX, 0.16, HZ, 1.6);
  cyl(g, 0.27, 0.04, EMBER, HX, 0.06, HZ, 10);
  const flames = [];
  for (const [dx, dz, s, m] of [[0, 0, 1, FLAME], [0.08, 0.05, 0.7, FLAME2], [-0.08, 0.04, 0.75, FLAME], [0.01, -0.08, 0.6, FLAME2]]) {
    const f = new THREE.Mesh(new THREE.ConeGeometry(0.11 * s, 0.5 * s, 6), m); f.position.set(HX + dx, 0.17 + 0.25 * s, HZ + dz); g.add(f); flames.push(f);
  }
  const light = new THREE.PointLight(0xff9a4a, 0, 8, 1.6); light.position.set(HX, 0.75, HZ); g.add(light);
  // log benches either side of the fire
  log(g, 0.1, 1.0, HX - 0.95, 0.12, HZ, Math.PI / 2); log(g, 0.1, 1.0, HX + 0.95, 0.12, HZ, Math.PI / 2);
  // the chieftain's seat against the back wall: a stone block with furs, skulls on poles either side
  box(g, 0.8, 0.36, 0.42, STONE, HX, 0.2, Z0 + 0.25); box(g, 0.84, 0.05, 0.46, FUR, HX, 0.4, Z0 + 0.27); box(g, 0.8, 0.55, 0.08, FUR2, HX, 0.65, Z0 + 0.07);
  for (const dx of [-0.62, 0.62]) { cyl(g, 0.03, 1.15, DARK, HX + dx, 0.58, Z0 + 0.2, 5); const sk = new THREE.Mesh(new THREE.SphereGeometry(0.1, 7, 5), BONE); sk.position.set(HX + dx, 1.22, Z0 + 0.2); g.add(sk); }
  // sleeping furs on the left
  box(g, 0.75, 0.05, 1.05, FUR, -2.7, 0.07, -1.0, 0.06); box(g, 0.75, 0.05, 1.0, FUR2, -1.85, 0.07, -1.05, -0.05);
  // clay pots in the back-right corner, a low table with bowls in front of them
  for (const [x, z, r, h] of [[2.75, -1.35, 0.18, 0.4], [2.35, -1.42, 0.15, 0.32], [2.8, -0.95, 0.13, 0.27]]) {
    const p = new THREE.Mesh(new THREE.CylinderGeometry(r * 0.7, r, h, 9), CLAY); p.position.set(x, h / 2 + 0.05, z); g.add(p);
  }
  box(g, 0.9, 0.06, 0.55, WOOD, 2.25, 0.4, 0.25); for (const [x, z] of [[-0.38, -0.22], [0.38, -0.22], [-0.38, 0.22], [0.38, 0.22]]) cyl(g, 0.035, 0.38, DARK, 2.25 + x, 0.21, 0.25 + z, 5);
  for (const [x, z] of [[2.05, 0.2], [2.45, 0.3]]) { const b = new THREE.Mesh(new THREE.SphereGeometry(0.09, 8, 4, 0, Math.PI * 2, Math.PI / 2, Math.PI / 2), CLAY); b.rotation.x = Math.PI; b.position.set(x, 0.52, z); g.add(b); }
  // a wood pile front-left
  for (let i = 0; i < 6; i++) log(g, 0.06, 0.7, -2.7, 0.1 + Math.floor(i / 3) * 0.11, 0.55 + (i % 3) * 0.13 - Math.floor(i / 3) * 0.06, Math.PI / 2);
  // torches inside either side of the doorway
  for (const dx of [-0.85, 0.95]) { cyl(g, 0.035, 1.25, DARK, DX + dx, 0.65, Z1 - 0.05, 5); const f = new THREE.Mesh(new THREE.ConeGeometry(0.06, 0.2, 6), FLAME); f.position.set(DX + dx, 1.36, Z1 - 0.05); g.add(f); flames.push(f); }
  g.traverse((o) => { if (o.isMesh) { o.castShadow = false; o.receiveShadow = false; } });
  return {
    group: g, light, flames,
    cut: 2.3,   // the roof is cut away above this height while inside
    // walkable room and doorway corridor (local), and blocking circles (x, z, r) for the walked unit
    bounds: { x0: X0 + 0.15, x1: X1 - 0.15, z0: Z0 + 0.15, z1: Z1 - 0.05 },
    door: { x: DX, half: 0.36, z: 1.35, out: 6.9 },   // (out: in front of the porch, where the sim unit gets to: it stops about 6.2 out)
    blocks: [[HX, HZ, 0.5], [HX - 0.95, HZ - 0.35, 0.22], [HX - 0.95, HZ + 0.35, 0.22], [HX + 0.95, HZ - 0.35, 0.22], [HX + 0.95, HZ + 0.35, 0.22],
      [HX, Z0 + 0.25, 0.45], [2.6, -1.25, 0.4], [2.25, 0.25, 0.5], [-2.7, 0.65, 0.4]],
    tick(t) { for (let i = 0; i < flames.length; i++) { const f = flames[i]; f.scale.y = 0.85 + 0.25 * Math.sin(t * (9 + i * 1.7) + i); f.rotation.y = t * (1 + i * 0.3); } light.intensity = light.userData.on ? 5 + Math.sin(t * 11) * 0.6 + Math.sin(t * 17.3) * 0.4 : 0; },
  };
}
