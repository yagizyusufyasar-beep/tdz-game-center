// Procedural geometry helpers for vehicles: extrusions, tubes, wheels, gauges.
import * as THREE from 'three';
import { TIRE_COMPOUNDS } from '../data/vehicles.js';
import { mulberry32, clamp } from '../core/MathUtils.js';
import { mergeGroupByMaterial } from '../core/GeometryMerge.js';

export const DARK_PLASTIC = new THREE.MeshStandardMaterial({ color: 0x1c1e20, roughness: 0.78, metalness: 0.05 });
export const RUBBER = new THREE.MeshStandardMaterial({ color: 0x131415, roughness: 0.94, metalness: 0.0 });
export const TREAD = new THREE.MeshStandardMaterial({ color: 0x1b1c1d, roughness: 0.9, metalness: 0.0 });
export const RIM_ALLOY = new THREE.MeshStandardMaterial({ color: 0xb5bcc1, roughness: 0.36, metalness: 0.78 });
export const RIM_STEEL_DARK = new THREE.MeshStandardMaterial({ color: 0x3c3f42, roughness: 0.5, metalness: 0.65 });
export const RIM_STEEL_WARM = new THREE.MeshStandardMaterial({ color: 0x8f8a7b, roughness: 0.46, metalness: 0.6 });
export const CHROME_MAT = new THREE.MeshStandardMaterial({ color: 0xd5dbde, roughness: 0.18, metalness: 0.92 });
export const TUBE_DARK = new THREE.MeshStandardMaterial({ color: 0x24272a, roughness: 0.52, metalness: 0.55 });
export const TUBE_GALV = new THREE.MeshStandardMaterial({ color: 0x8c9397, roughness: 0.45, metalness: 0.62 });
export const WINCH_LINE_RED = new THREE.MeshStandardMaterial({ color: 0xc4472b, roughness: 0.8 });
export const WINCH_LINE_STEEL = new THREE.MeshStandardMaterial({ color: 0x3c4044, roughness: 0.55, metalness: 0.6 });
export const INTERIOR_DARK = new THREE.MeshStandardMaterial({ color: 0x1b1b1d, roughness: 0.92 });
export const INTERIOR_GREY = new THREE.MeshStandardMaterial({ color: 0x33353a, roughness: 0.9 });
export const SEAT_FABRIC = new THREE.MeshStandardMaterial({ color: 0x2a2b2e, roughness: 0.98 });
export const SEAT_FABRIC_TAN = new THREE.MeshStandardMaterial({ color: 0x6a5a46, roughness: 0.98 });
export const SEAT_FABRIC_OLIVE = new THREE.MeshStandardMaterial({ color: 0x3d4232, roughness: 0.98 });
export const HEADLINER = new THREE.MeshStandardMaterial({ color: 0x4a4b4e, roughness: 0.96 });
export const BRAKE_DISC = new THREE.MeshStandardMaterial({ color: 0x5a5c5f, roughness: 0.42, metalness: 0.7 });

export function makePaintMaterial(color) {
  return new THREE.MeshStandardMaterial({ color, roughness: 0.36, metalness: 0.45 });
}

/** Extrude a side profile given as [z, y] points (CCW in shape space) across `width` on X. */
export function profileGeo(points, width, bevel = 0.035) {
  const shape = new THREE.Shape();
  shape.moveTo(points[0][0], points[0][1]);
  for (let i = 1; i < points.length; i++) shape.lineTo(points[i][0], points[i][1]);
  shape.closePath();
  const geo = new THREE.ExtrudeGeometry(shape, {
    depth: width, bevelEnabled: bevel > 0, bevelThickness: bevel, bevelSize: bevel, bevelSegments: 2, curveSegments: 2, steps: 1,
  });
  geo.rotateY(-Math.PI / 2);
  geo.translate(width / 2 - bevel * 0.0, 0, 0);
  geo.computeVertexNormals();
  return geo;
}

/** Rounded box geometry (w along X, h along Y, depth along Z), centred at origin. */
export function roundedBoxGeo(w, h, d, r = 0.08, bevel = 0.03) {
  r = Math.min(r, w * 0.48, h * 0.48);
  const s = new THREE.Shape();
  const x = -w / 2, y = -h / 2;
  s.moveTo(x + r, y);
  s.lineTo(x + w - r, y); s.absarc(x + w - r, y + r, r, -Math.PI / 2, 0, false);
  s.lineTo(x + w, y + h - r); s.absarc(x + w - r, y + h - r, r, 0, Math.PI / 2, false);
  s.lineTo(x + r, y + h); s.absarc(x + r, y + h - r, r, Math.PI / 2, Math.PI, false);
  s.lineTo(x, y + r); s.absarc(x + r, y + r, r, Math.PI, Math.PI * 1.5, false);
  s.closePath();
  const geo = new THREE.ExtrudeGeometry(s, {
    depth: d, bevelEnabled: bevel > 0, bevelThickness: bevel, bevelSize: bevel, bevelSegments: 2, curveSegments: 4, steps: 1,
  });
  geo.translate(0, 0, -d / 2);
  geo.computeVertexNormals();
  return geo;
}

/** Arched canopy: width X, height Y, length Z, closed bottom profile extruded along Z. */
export function archGeo(width, height, length, bevel = 0.0) {
  const w = width / 2, h = height, s = new THREE.Shape();
  s.moveTo(-w, 0);
  s.lineTo(-w, h * 0.55);
  s.bezierCurveTo(-w, h * 0.86, -w * 0.42, h, 0, h);
  s.bezierCurveTo(w * 0.42, h, w, h * 0.86, w, h * 0.55);
  s.lineTo(w, 0);
  s.closePath();
  const geo = new THREE.ExtrudeGeometry(s, {
    depth: length, bevelEnabled: bevel > 0, bevelThickness: bevel, bevelSize: bevel, bevelSegments: 2, curveSegments: 6, steps: 1,
  });
  geo.translate(0, 0, -length / 2);
  geo.computeVertexNormals();
  return geo;
}

export function tubeBetween(a, b, radius, material, segments = 8, caps = false) {
  const va = a.isVector3 ? a : new THREE.Vector3(a[0], a[1], a[2]);
  const vb = b.isVector3 ? b : new THREE.Vector3(b[0], b[1], b[2]);
  const dir = new THREE.Vector3().subVectors(vb, va);
  const len = dir.length();
  const geo = new THREE.CylinderGeometry(radius, radius, len, segments, 1, !caps);
  const mesh = new THREE.Mesh(geo, material);
  mesh.position.copy(va).addScaledVector(dir, 0.5);
  mesh.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir.normalize());
  mesh.castShadow = true; mesh.receiveShadow = true;
  return mesh;
}

export function addTube(parent, a, b, radius, material, segments = 8) {
  const m = tubeBetween(a, b, radius, material, segments);
  parent.add(m);
  return m;
}

export function addMesh(parent, geo, mat, x = 0, y = 0, z = 0, opts = {}) {
  const m = new THREE.Mesh(geo, mat);
  m.position.set(x, y, z);
  if (opts.rx) m.rotation.x = opts.rx;
  if (opts.ry) m.rotation.y = opts.ry;
  if (opts.rz) m.rotation.z = opts.rz;
  if (opts.sx || opts.sy || opts.sz) m.scale.set(opts.sx || 1, opts.sy || 1, opts.sz || 1);
  m.castShadow = opts.castShadow !== false;
  m.receiveShadow = opts.receiveShadow !== false;
  parent.add(m);
  return m;
}

export function shadowAll(obj, cast = true, receive = true) {
  obj.traverse(o => { if (o.isMesh) { o.castShadow = cast; o.receiveShadow = receive; } });
}

/* ------------------------------------------------------------------ */
/* Wheels                                                             */
/* ------------------------------------------------------------------ */
/**
 * Builds a complete wheel assembly centred at origin with its rotation axis along X.
 * Ready to place in a pivot and spin around local X.
 */
export function buildWheelAssembly(radius, width, tireKey, rimStyle = 'alloy', seed = 1) {
  const R = radius, W = width;
  const tireKeyResolved = TIRE_COMPOUNDS[tireKey] ? tireKey : 'allterrain';
  const compound = TIRE_COMPOUNDS[tireKeyResolved];
  const rng = mulberry32(seed * 7919 + 17);
  const group = new THREE.Group();

  const rubberMat = RUBBER.clone();
  rubberMat.color.setHex(tireKeyResolved === 'mud' ? 0x151310 : 0x131415);
  const treadMat = TREAD.clone();
  treadMat.color.setHex(tireKeyResolved === 'mud' ? 0x1a1714 : 0x1d1e1f);

  // Tire carcass.
  const major = R * 0.74, tube = R * 0.255;
  const torus = new THREE.TorusGeometry(major, tube, 10, 28);
  torus.rotateY(Math.PI / 2);
  const carcass = new THREE.Mesh(torus, rubberMat);
  carcass.scale.x = (W * 0.9) / (tube * 2);
  carcass.castShadow = true; carcass.receiveShadow = true;
  group.add(carcass);

  // Tread blocks as one InstancedMesh.
  const blocks = [];
  const pushBlock = (xOff, rPos, t, w, l, theta, yaw = 0) => blocks.push({ xOff, rPos, t, w, l, theta, yaw });
  if (tireKeyResolved === 'mud') {
    const n = 24;
    for (let i = 0; i < n; i++) {
      const th = (i / n) * Math.PI * 2;
      const side = i % 2 === 0 ? -1 : 1;
      pushBlock(side * W * 0.27, R - R * 0.055, R * 0.16, W * 0.3, R * 0.52, th, side * 0.18);
    }
    // Shoulder lugs.
    for (let i = 0; i < 16; i++) {
      const th = ((i + 0.5) / 16) * Math.PI * 2;
      const side = i % 2 === 0 ? -1 : 1;
      pushBlock(side * W * 0.46, R - R * 0.1, R * 0.15, W * 0.16, R * 0.34, th, side * 0.45);
    }
  } else if (tireKeyResolved === 'rock') {
    const n = 26;
    for (let i = 0; i < n; i++) {
      const th = (i / n) * Math.PI * 2;
      const side = i % 2 === 0 ? -1 : 1;
      pushBlock(side * W * 0.24, R - R * 0.045, R * 0.125, W * 0.34, R * 0.42, th, side * 0.12);
    }
    for (let i = 0; i < 18; i++) {
      const th = ((i + 0.25) / 18) * Math.PI * 2;
      const side = i % 2 === 0 ? -1 : 1;
      pushBlock(side * W * 0.44, R - R * 0.085, R * 0.16, W * 0.18, R * 0.3, th, side * 0.55);
    }
  } else if (tireKeyResolved === 'snow') {
    const n = 32;
    for (let i = 0; i < n; i++) {
      const th = (i / n) * Math.PI * 2;
      const side = i % 2 === 0 ? -1 : 1;
      pushBlock(side * W * 0.23, R - R * 0.045, R * 0.075, W * 0.28, R * 0.2, th, side * 0.3);
    }
    for (let i = 0; i < 20; i++) {
      const th = ((i + 0.5) / 20) * Math.PI * 2;
      pushBlock(0, R - R * 0.045, R * 0.07, W * 0.42, R * 0.26, th, 0);
    }
  } else if (tireKeyResolved === 'highway') {
    const n = 36;
    for (let i = 0; i < n; i++) {
      const th = (i / n) * Math.PI * 2;
      pushBlock(0, R - R * 0.03, R * 0.045, W * 0.78, R * 0.075, th, 0);
    }
  } else {
    // All-terrain: centre blocks plus alternating shoulder lugs.
    const n = 22;
    for (let i = 0; i < n; i++) {
      const th = (i / n) * Math.PI * 2;
      pushBlock(0, R - R * 0.04, R * 0.09, W * 0.52, R * 0.3, th, 0);
    }
    for (let i = 0; i < 18; i++) {
      const th = ((i + 0.5) / 18) * Math.PI * 2;
      const side = i % 2 === 0 ? -1 : 1;
      pushBlock(side * W * 0.36, R - R * 0.06, R * 0.11, W * 0.24, R * 0.24, th, side * 0.35);
    }
  }

  const blockGeo = new THREE.BoxGeometry(1, 1, 1);
  const inst = new THREE.InstancedMesh(blockGeo, treadMat, blocks.length);
  const dummy = new THREE.Object3D();
  for (let i = 0; i < blocks.length; i++) {
    const b = blocks[i];
    dummy.position.set(b.xOff, Math.cos(b.theta) * b.rPos, Math.sin(b.theta) * b.rPos);
    dummy.rotation.set(b.theta, 0, 0);
    // Local X is wheel axis, so "yaw" twist happens around radial (local Y after rotation).
    dummy.quaternion.setFromEuler(new THREE.Euler(b.theta, 0, 0));
    if (b.yaw) {
      const qRadial = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), b.yaw);
      // Compose: first rotate block around radial-ish local Y, then around X. Since local Y after rotation is radial,
      // simply applying yaw in local before X works: R_x * R_y.
      const q = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), b.theta)
        .multiply(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), b.yaw));
      dummy.quaternion.copy(q);
    }
    dummy.scale.set(b.w, b.t, b.l);
    dummy.updateMatrix();
    inst.setMatrixAt(i, dummy.matrix);
  }
  inst.instanceMatrix.needsUpdate = true;
  inst.castShadow = true; inst.receiveShadow = true;
  group.add(inst);

  // Rim barrel, outer lip and face.
  const rimMat = rimStyle === 'alloy' ? RIM_ALLOY : (rimStyle === 'warm' ? RIM_STEEL_WARM : RIM_STEEL_DARK);
  const rimRadius = R * 0.56;
  const barrelLen = W * 0.68;
  const barrelGeo = new THREE.CylinderGeometry(rimRadius, rimRadius, barrelLen, 18);
  barrelGeo.rotateZ(Math.PI / 2);
  const barrel = new THREE.Mesh(barrelGeo, rimMat);
  barrel.castShadow = true; barrel.receiveShadow = true;
  group.add(barrel);

  // Brake disc behind spokes.
  const discGeo = new THREE.CylinderGeometry(rimRadius * 0.78, rimRadius * 0.78, 0.035, 18);
  discGeo.rotateZ(Math.PI / 2);
  const disc = new THREE.Mesh(discGeo, BRAKE_DISC);
  disc.position.x = -W * 0.06;
  group.add(disc);

  // Outer face: dish + 6 spokes + hub + lug nuts on both sides.
  for (const side of [-1, 1]) {
    const faceX = side * (barrelLen / 2) * (rimStyle === 'alloy' ? 0.86 : 0.94);
    const dishGeo = new THREE.CylinderGeometry(rimRadius * 0.82, rimRadius * 0.82, 0.045, 18);
    dishGeo.rotateZ(Math.PI / 2);
    const dish = new THREE.Mesh(dishGeo, rimMat);
    dish.position.x = faceX - side * rimRadius * 0.06;
    dish.castShadow = true;
    group.add(dish);

    const hubGeo = new THREE.CylinderGeometry(rimRadius * 0.26, rimRadius * 0.28, 0.1, 12);
    hubGeo.rotateZ(Math.PI / 2);
    const hub = new THREE.Mesh(hubGeo, rimStyle === 'alloy' ? TUBE_GALV : TUBE_DARK);
    hub.position.x = faceX + side * 0.055;
    hub.castShadow = true;
    group.add(hub);

    const lugGeo = new THREE.CylinderGeometry(rimRadius * 0.055, rimRadius * 0.055, 0.055, 6);
    lugGeo.rotateZ(Math.PI / 2);
    for (let k = 0; k < 6; k++) {
      const a = (k / 6) * Math.PI * 2;
      const lug = new THREE.Mesh(lugGeo, CHROME_MAT);
      lug.position.set(faceX + side * 0.062, Math.cos(a) * rimRadius * 0.17, Math.sin(a) * rimRadius * 0.17);
      group.add(lug);
    }
    // Spokes: recessed windows look better on alloy rims.
    const spokeCount = rimStyle === 'alloy' ? 6 : 8;
    for (let k = 0; k < spokeCount; k++) {
      const a = (k / spokeCount) * Math.PI * 2 + 0.2;
      const spoke = new THREE.Mesh(new THREE.BoxGeometry(0.025, rimRadius * 0.16, rimRadius * 0.78), rimMat);
      spoke.position.set(faceX + side * 0.015, Math.cos(a) * rimRadius * 0.45, Math.sin(a) * rimRadius * 0.45);
      spoke.rotation.x = a;
      spoke.scale.set(1, 5.2, 0.32);
      group.add(spoke);
    }
    // Dark holes between spokes (visual depth on outer face).
    if (rimStyle === 'alloy') {
      for (let k = 0; k < 5; k++) {
        const a = (k / 5) * Math.PI * 2 + 0.55;
        const hole = new THREE.Mesh(new THREE.CylinderGeometry(rimRadius * 0.16, rimRadius * 0.16, 0.025, 10), TUBE_DARK);
        hole.geometry.rotateZ(Math.PI / 2);
        hole.position.set(faceX + side * 0.008, Math.cos(a) * rimRadius * 0.52, Math.sin(a) * rimRadius * 0.52);
        group.add(hole);
      }
    }
  }
  // Tyre valve stem (tiny detail).
  const valve = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.012, 0.08, 5), CHROME_MAT);
  valve.position.set(W * 0.12, rimRadius * 0.92, 0);
  valve.rotation.x = 0.6;
  group.add(valve);

  // Merge all static rim/tyre/disc meshes by material: keeps the wheel at ~3-5 draw calls.
  mergeGroupByMaterial(group);

  return group;
}

/* ------------------------------------------------------------------ */
/* Gauge faces                                                        */
/* ------------------------------------------------------------------ */
const GAUGE_TEX = {};
export function getGaugeTexture(kind) {
  if (GAUGE_TEX[kind]) return GAUGE_TEX[kind];
  const cfg = {
    speed: { label: 'KM/H', max: 180, step: 20, unit: 'km/h' },
    rpm: { label: 'RPM x1000', max: 8, step: 1, unit: 'rpm' },
    fuel: { label: 'FUEL', max: 1, step: 0.5, unit: 'fuel' },
    temp: { label: 'COOLANT', max: 130, step: 30, unit: 'temp' },
  }[kind] || { label: kind, max: 100, step: 20 };
  const S = 256;
  const c = document.createElement('canvas'); c.width = c.height = S;
  const ctx = c.getContext('2d');
  const cx = S / 2, cy = S / 2, R = S * 0.46;
  // Outer bezel.
  const bg = ctx.createRadialGradient(cx, cy - 20, 10, cx, cy, R);
  bg.addColorStop(0, '#23272c'); bg.addColorStop(0.8, '#111418'); bg.addColorStop(1, '#07090b');
  ctx.fillStyle = bg; ctx.beginPath(); ctx.arc(cx, cy, R + 10, 0, Math.PI * 2); ctx.fill();
  ctx.strokeStyle = '#9aa3a8'; ctx.lineWidth = 4; ctx.beginPath(); ctx.arc(cx, cy, R + 10, 0, Math.PI * 2); ctx.stroke();
  ctx.strokeStyle = 'rgba(255,255,255,0.08)'; ctx.lineWidth = 2; ctx.beginPath(); ctx.arc(cx, cy, R - 6, 0, Math.PI * 2); ctx.stroke();
  const startDeg = -135, sweep = 270;
  const rig = kind === 'rpm' ? Math.round(cfg.max * 0.78) : null;
  for (let i = 0; i <= 27; i++) {
    const deg = startDeg + (i / 27) * sweep;
    const a = (deg - 90) * Math.PI / 180;
    const major = i % 3 === 0;
    const r1 = R - 8, r2 = major ? R - 30 : R - 20;
    const val = (i / 27) * cfg.max;
    ctx.strokeStyle = (rig && val >= rig) ? '#e2543f' : '#e8e4d8';
    ctx.lineWidth = major ? 4 : 2;
    ctx.beginPath(); ctx.moveTo(cx + Math.cos(a) * r1, cy + Math.sin(a) * r1); ctx.lineTo(cx + Math.cos(a) * r2, cy + Math.sin(a) * r2); ctx.stroke();
    if (major) {
      const rr = R - 52;
      ctx.fillStyle = (rig && val >= rig) ? '#ff7a63' : '#f2ede0';
      ctx.font = `600 ${kind === 'fuel' || kind === 'temp' ? 22 : 25}px Arial, sans-serif`;
      ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      let txt;
      if (kind === 'fuel') txt = i === 0 ? 'E' : (i === 27 ? 'F' : (i === 13 || i === 14 ? '' : ''));
      else if (kind === 'temp') txt = i === 0 ? 'C' : (i === 27 ? 'H' : '');
      else txt = String(Math.round(cfg.max === 8 ? (i / 3) * 1 : val));
      if (txt !== '') ctx.fillText(txt, cx + Math.cos(a) * rr, cy + Math.sin(a) * rr);
    }
    if (i === 13 || i === 14) {
      // skip odd half ticks for fuel/temp labels
    }
  }
  // Labels.
  ctx.fillStyle = '#b8bdc2'; ctx.font = '600 19px Arial, sans-serif'; ctx.textAlign = 'center';
  ctx.fillText(cfg.label, cx, cy + R * 0.42);
  if (kind === 'speed' || kind === 'rpm') {
    ctx.fillStyle = 'rgba(0,0,0,0)';
    ctx.font = '700 18px Arial, sans-serif';
  }
  // Redline band (rpm).
  if (rig) {
    ctx.strokeStyle = '#e2543f'; ctx.lineWidth = 6;
    const a0 = (startDeg + (rig / cfg.max) * sweep - 90) * Math.PI / 180, a1 = (startDeg + sweep - 90) * Math.PI / 180;
    ctx.beginPath(); ctx.arc(cx, cy, R - 4, a0, a1); ctx.stroke();
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = 4;
  GAUGE_TEX[kind] = tex;
  return tex;
}
