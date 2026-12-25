// Builds detailed procedural 3D vehicle models: bodies, wheels, interiors, lights and upgrades.
import * as THREE from 'three';
import {
  VEHICLE_BY_ID, TIRE_COMPOUNDS, PAINT_COLORS, EXTERIOR_CATEGORIES, computeVehicleStats,
} from '../data/vehicles.js';
import { computeLayout } from './VehicleLayout.js';
import { buildBody } from './VehicleBodyStyles.js';
import { mergeGroupByMaterial } from '../core/GeometryMerge.js';
import {
  DARK_PLASTIC, RUBBER, TUBE_DARK, TUBE_GALV, CHROME_MAT, INTERIOR_DARK, INTERIOR_GREY, SEAT_FABRIC,
  SEAT_FABRIC_TAN, SEAT_FABRIC_OLIVE, HEADLINER, BRAKE_DISC,
  makePaintMaterial, roundedBoxGeo, profileGeo, addMesh, addTube, buildWheelAssembly, getGaugeTexture, shadowAll,
} from './VehicleGeometry.js';

const DEFAULT_EXT = {
  bumper: 'stock', roofRack: 'none', snorkel: 'none', lights: 'stock', rollCage: 'none',
  sideSteps: 'none', spareTire: 'none', winch: 'stock', paint: 'factory',
};

function getPaintColor(def, ext, opts, wreck) {
  if (wreck) return opts.wreckColor ?? 0x7a5238;
  const entry = PAINT_COLORS.find(p => p.id === (ext.paint || 'factory'));
  return (entry && entry.color != null) ? entry.color : def.color;
}

function makeVehicleMats(ctx) {
  const { def, ext, opts, wreck } = ctx;
  const color = getPaintColor(def, ext, opts, wreck);
  const paint = new THREE.MeshStandardMaterial({
    color, roughness: wreck ? 0.94 : 0.38, metalness: wreck ? 0.22 : 0.22,
  });
  if (wreck) paint.color.offsetHSL(0.01, -0.18, -0.02);
  const trimColor = new THREE.Color(color).multiplyScalar(wreck ? 0.7 : 0.56);
  const trim = new THREE.MeshStandardMaterial({ color: trimColor, roughness: wreck ? 0.92 : 0.5, metalness: wreck ? 0.25 : 0.32 });
  const glass = new THREE.MeshStandardMaterial({
    color: wreck ? 0x1c2327 : 0x11222b, roughness: wreck ? 0.7 : 0.06, metalness: wreck ? 0.1 : 0.5,
    transparent: !wreck, opacity: wreck ? 0.94 : 0.58, side: THREE.DoubleSide, depthWrite: !wreck,
  });
  const accentColor = def.style === 'rally' ? 0xf0ece0 : (def.style === 'military' || def.style === 'heavy' ? 0xcdbb8f : 0xd7c6a3);
  const accent = new THREE.MeshStandardMaterial({ color: accentColor, roughness: wreck ? 0.95 : 0.55, metalness: wreck ? 0.1 : 0.15 });
  const head = new THREE.MeshStandardMaterial({ color: wreck ? 0x55585a : 0xdad3bf, roughness: 0.18, metalness: 0.2, emissive: 0xffe0a6, emissiveIntensity: 0 });
  const aux = new THREE.MeshStandardMaterial({ color: wreck ? 0x55585a : 0xd8d5cb, roughness: 0.2, metalness: 0.25, emissive: 0xf3f6ff, emissiveIntensity: 0 });
  const tail = new THREE.MeshStandardMaterial({ color: wreck ? 0x3d1816 : 0x8d1612, roughness: 0.25, metalness: 0.15, emissive: 0xff1a0a, emissiveIntensity: 0 });
  const reverse = new THREE.MeshStandardMaterial({ color: wreck ? 0x55585a : 0xd9d9d0, roughness: 0.3, metalness: 0.1, emissive: 0xfff3dd, emissiveIntensity: 0 });
  const fender = new THREE.MeshStandardMaterial({ color: 0x1d1f21, roughness: wreck ? 0.95 : 0.72, metalness: wreck ? 0.1 : 0.08 });
  return { paint, trim, glass, accent, head, aux, tail, reverse, fender };
}

function rimStyleFor(def) {
  switch (def.style) {
    case 'heavy': return 'warm';
    case 'military': return 'dark';
    case 'crawler': return 'dark';
    case 'utility': return 'dark';
    case 'rally': return 'alloy';
    default: return 'alloy';
  }
}

function addFlares(ctx, anchors) {
  const { chassis, mats, def, layout } = ctx;
  if (ctx.wreck && def.style !== 'utility' && def.style !== 'crawler') { /* keep wrecks recognizable */ }
  const tube = anchors.flareTube || 0.07;
  const arc = anchors.flareArc || Math.PI * 1.05;
  const arcR = layout.R + tube * 0.55;
  const geo = new THREE.TorusGeometry(arcR, tube, 6, 18, arc);
  geo.rotateY(Math.PI / 2);
  const y = layout.R - layout.bodyRise + (anchors.flareOffset || 0);
  for (const az of def.wheels.axleZ) {
    for (const side of [-1, 1]) {
      const x = side * (layout.track / 2 + layout.W / 2 - tube * 0.45);
      addMesh(chassis, geo, mats.fender, x, y, az);
    }
  }
}

function buildBumpersAndWinch(ctx, anchors) {
  const { chassis, mats, def, layout, ext, wreck } = ctx;
  const { shellW, halfL } = ctx;
  const { bottomY, belt } = anchors;
  const type = ext.bumper || 'stock';
  const heavyStyle = def.style === 'heavy' || def.style === 'military';
  const { add } = ctx;
  const zB = halfL + (type === 'stock' ? 0.22 : heavyStyle ? 0.34 : 0.29);

  if (type === 'heavy') {
    add(roundedBoxGeo(shellW * 1.03, 0.23, 0.32, 0.045, 0.02), TUBE_DARK, 0, bottomY + 0.17, halfL + 0.16);
    const bullTop = belt - (heavyStyle ? 0.34 : 0.42);
    for (const side of [-1, 1]) {
      addTube(chassis, [side * 0.4, bottomY + 0.26, halfL + 0.3], [side * 0.35, bullTop, halfL + 0.25], 0.045, TUBE_DARK, 8);
      add(new THREE.TorusGeometry(0.062, 0.018, 6, 12), ctx.mats?.orange || new THREE.MeshStandardMaterial({ color: 0xd46420, roughness: 0.6 }), side * 0.54, bottomY + 0.12, halfL + 0.33);
      add(roundedBoxGeo(0.05, 0.28, 0.42, 0.02, 0.01), TUBE_DARK, side * (shellW * 0.51), bottomY + 0.2, halfL + 0.02);
    }
    addTube(chassis, [-0.4, bottomY + 0.26, halfL + 0.3], [0.4, bottomY + 0.26, halfL + 0.3], 0.048, TUBE_DARK, 8);
    addTube(chassis, [-0.35, bullTop, halfL + 0.25], [0.35, bullTop, halfL + 0.25], 0.048, TUBE_DARK, 8);
    addTube(chassis, [-0.35, bullTop - 0.15, halfL + 0.26], [0.35, bullTop - 0.15, halfL + 0.26], 0.036, TUBE_GALV, 8);
    // Angled skid plate.
    add(roundedBoxGeo(shellW * 0.56, 0.05, 0.55, 0.02, 0.01), TUBE_GALV, 0, bottomY - 0.02, halfL + 0.06, { rx: -0.48 });
    // Rear heavy bumper + hitch.
    add(roundedBoxGeo(shellW * 0.99, 0.21, 0.28, 0.045, 0.02), TUBE_DARK, 0, bottomY + 0.16, -halfL - 0.12);
    add(roundedBoxGeo(0.36, 0.15, 0.32, 0.03, 0.015), TUBE_GALV, 0, bottomY + 0.1, -halfL - 0.25);
    add(new THREE.SphereGeometry(0.062, 10, 8), TUBE_GALV, 0, bottomY + 0.13, -halfL - 0.43);
    for (const side of [-1, 1]) {
      add(new THREE.TorusGeometry(0.052, 0.017, 6, 12), mats.trim, side * 0.46, bottomY + 0.12, -halfL - 0.27);
      addTube(chassis, [side * (shellW * 0.35), bottomY + 0.2, -halfL - 0.06], [side * (shellW * 0.35), bottomY + 0.28, -halfL + 0.06], 0.045, TUBE_DARK, 7);
    }
  } else if (type === 'prerunner') {
    const z = halfL + 0.2;
    addTube(chassis, [-shellW * 0.48, bottomY + 0.16, halfL + 0.15], [shellW * 0.48, bottomY + 0.16, halfL + 0.15], 0.05, TUBE_DARK, 8);
    addTube(chassis, [-shellW * 0.4, bottomY + 0.37, z + 0.02], [shellW * 0.4, bottomY + 0.37, z + 0.02], 0.045, TUBE_DARK, 8);
    for (const side of [-1, 1]) {
      addTube(chassis, [side * shellW * 0.48, bottomY + 0.16, halfL + 0.15], [side * shellW * 0.4, bottomY + 0.37, z + 0.02], 0.045, TUBE_DARK, 8);
      addTube(chassis, [side * shellW * 0.4, bottomY + 0.37, z + 0.02], [side * 0.42, bottomY + 0.27, halfL + 0.05], 0.042, TUBE_DARK, 8);
      addTube(chassis, [side * 0.42, bottomY + 0.27, halfL + 0.05], [side * 0.42, bottomY + 0.16, halfL + 0.05], 0.042, TUBE_DARK, 8);
      addTube(chassis, [side * 0.42, bottomY + 0.27, halfL + 0.05], [side * 0.42, bottomY + 0.27, halfL - 0.25], 0.038, TUBE_DARK, 7);
    }
    add(roundedBoxGeo(0.68, 0.045, 0.54, 0.02, 0.01), TUBE_GALV, 0, bottomY + 0.01, halfL + 0.09, { rx: -0.42 });
    // Rear tube bumper.
    addTube(chassis, [-shellW * 0.46, bottomY + 0.17, -halfL - 0.13], [shellW * 0.46, bottomY + 0.17, -halfL - 0.13], 0.05, TUBE_DARK, 8);
    for (const side of [-1, 1]) addTube(chassis, [side * 0.44, bottomY + 0.17, -halfL - 0.13], [side * 0.44, bottomY + 0.2, -halfL + 0.05], 0.04, TUBE_DARK, 7);
  } else {
    if (!wreck || true) {
      add(roundedBoxGeo(shellW * 0.97, 0.2, 0.24, 0.07, 0.025), DARK_PLASTIC, 0, bottomY + 0.14, halfL + 0.09);
      add(roundedBoxGeo(0.62, 0.12, 0.06, 0.03, 0.015), TUBE_GALV, 0, bottomY + 0.01, halfL + 0.07, { rx: -0.35 });
      add(roundedBoxGeo(shellW * 0.88, 0.18, 0.22, 0.06, 0.025), DARK_PLASTIC, 0, bottomY + 0.15, -halfL - 0.06);
      add(roundedBoxGeo(0.3, 0.12, 0.16, 0.03, 0.015), TUBE_GALV, 0, bottomY + 0.08, -halfL - 0.19);
    }
  }

  // Winch assembly at the front (present on every vehicle).
  if (!wreck) {
    const big = ext.winch && ext.winch !== 'stock';
    const wy = type === 'stock' ? bottomY + 0.27 : bottomY + 0.26;
    const wz = type === 'stock' ? halfL + 0.18 : halfL + 0.27;
    const drumLen = big ? 0.46 : 0.34, drumR = big ? 0.095 : 0.07;
    add(roundedBoxGeo(drumLen + 0.16, 0.18, 0.22, 0.035, 0.018), TUBE_DARK, 0, wy, wz);
    add(new THREE.CylinderGeometry(drumR, drumR, drumLen, 14), TUBE_GALV, 0, wy, wz + 0.02, { rz: Math.PI / 2 });
    const lineMat = ext.winch === 'competition' ? new THREE.MeshStandardMaterial({ color: 0xd9502e, roughness: 0.85 })
      : ext.winch === 'heavy' ? new THREE.MeshStandardMaterial({ color: 0x9da2a4, roughness: 0.5, metalness: 0.5 })
        : new THREE.MeshStandardMaterial({ color: 0x3b4044, roughness: 0.55, metalness: 0.55 });
    for (const x of [-drumLen * 0.32, -drumLen * 0.16, 0, drumLen * 0.16, drumLen * 0.32]) {
      const ring = add(new THREE.TorusGeometry(drumR + 0.012, 0.014, 5, 14), lineMat, x, wy, wz + 0.02);
      ring.rotation.y = Math.PI / 2;
    }
    add(new THREE.BoxGeometry(0.34, 0.11, 0.045), TUBE_GALV, 0, wy - 0.04, wz + 0.17);
    for (const x of [-0.1, 0.1]) add(new THREE.CylinderGeometry(0.024, 0.024, 0.13, 8), TUBE_DARK, x, wy - 0.04, wz + 0.195, { rx: Math.PI / 2 });
    add(new THREE.TorusGeometry(0.055, 0.016, 6, 12, Math.PI * 1.4), new THREE.MeshStandardMaterial({ color: 0xc8ccd0, roughness: 0.4, metalness: 0.7 }), 0.12, wy - 0.13, wz + 0.2, { rz: 0.6 });
    // Winch control box.
    add(new THREE.BoxGeometry(0.16, 0.12, 0.16), TUBE_DARK, -drumLen * 0.5 - 0.1, wy + 0.03, wz);
  }
}

function buildRoofRack(ctx, anchors) {
  const { chassis, ext, wreck, mats, add } = ctx;
  if (wreck) return;
  const rack = ext.roofRack || 'none';
  const roofY = anchors.roofY, w = anchors.roofW * 0.92;
  const zF = anchors.roofFrontZ - 0.02, zR = anchors.roofRearZ + 0.04;
  const baseY = roofY + 0.085;
  const len = zF - zR, cz = (zF + zR) / 2;
  let topY = roofY + 0.13;
  if (rack !== 'none' && len > 0.55) {
    const railMat = (ctx.def.style === 'rally' || ctx.def.style === 'heavy' || ctx.def.style === 'military') ? TUBE_DARK : TUBE_DARK;
    const exp = rack === 'expedition';
    const railH = exp ? 0.22 : 0.11;
    // Feet.
    for (const side of [-1, 1]) for (const dz of [-len * 0.36, len * 0.36]) {
      add(new THREE.BoxGeometry(0.07, 0.09, 0.11), TUBE_DARK, side * w * 0.42, roofY + 0.1, cz + dz);
    }
    // Basket frame.
    const fy = baseY + 0.05;
    for (const side of [-1, 1]) {
      addTube(chassis, [side * w / 2, fy, zR], [side * w / 2, fy, zF], 0.028, railMat, 7);
      addTube(chassis, [side * w / 2, fy + railH, zR], [side * w / 2, fy + railH, zF], 0.026, railMat, 7);
      for (const z of [zR, cz, zF]) addTube(chassis, [side * w / 2, fy, z], [side * w / 2, fy + railH, z], 0.024, railMat, 6);
    }
    for (const dz of [zR, zR + len * 0.33, zR + len * 0.66, zF]) {
      addTube(chassis, [-w / 2, fy, dz], [w / 2, fy, dz], 0.024, railMat, 6);
      if (dz === zR || dz === zF) {
        addTube(chassis, [-w / 2, fy + railH, dz], [w / 2, fy + railH, dz], 0.024, railMat, 6);
      }
    }
    if (exp) {
      // Extra side slats + loose overland gear (hidden while carrying mission cargo).
      for (const side of [-1, 1]) addTube(chassis, [side * w / 2, fy + railH * 0.5, zR], [side * w / 2, fy + railH * 0.5, zF], 0.018, railMat, 6);
      const load = new THREE.Group();
      chassis.add(load);
      addMesh(load, roundedBoxGeo(0.46, 0.25, 0.66, 0.05, 0.02), new THREE.MeshStandardMaterial({ color: 0x3e4a3d, roughness: 0.82 }), -0.18, fy + 0.17, cz - 0.14);
      addMesh(load, new THREE.BoxGeometry(0.035, 0.265, 0.67), TUBE_DARK, -0.18, fy + 0.17, cz - 0.14);
      addMesh(load, new THREE.BoxGeometry(0.47, 0.035, 0.06), TUBE_DARK, -0.18, fy + 0.17, cz - 0.14);
      const roll = new THREE.Mesh(new THREE.CylinderGeometry(0.115, 0.115, w * 0.52, 12), new THREE.MeshStandardMaterial({ color: 0x6d654e, roughness: 0.96 }));
      roll.rotation.z = Math.PI / 2; roll.position.set(0.1, fy + 0.16, zR + 0.2); roll.castShadow = true; load.add(roll);
      for (const dx of [-0.22, 0.22]) addMesh(load, new THREE.BoxGeometry(0.035, 0.24, 0.24), TUBE_DARK, 0.1 + dx, fy + 0.16, zR + 0.2);
      addMesh(load, roundedBoxGeo(0.22, 0.32, 0.28, 0.04, 0.02), new THREE.MeshStandardMaterial({ color: 0x8a3627, roughness: 0.72 }), w * 0.34, fy + 0.21, zF - 0.26);
      addMesh(load, new THREE.CylinderGeometry(0.035, 0.035, 0.05, 8), TUBE_DARK, w * 0.34, fy + 0.39, zF - 0.26);
      addMesh(load, roundedBoxGeo(0.2, 0.3, 0.26, 0.04, 0.02), new THREE.MeshStandardMaterial({ color: 0x4d5943, roughness: 0.75 }), w * 0.16, fy + 0.2, zF - 0.28);
      ctx.rackLoadGroup = load;
      topY = roofY + 0.29;
    } else {
      topY = roofY + 0.16;
    }
  }
  // Decide where auxiliary lights go.
  anchors.auxY = rack !== 'none' && len > 0.55 ? baseY + (rack === 'expedition' ? 0.23 : 0.13) : roofY + 0.14;
  anchors.auxZ = (rack !== 'none' && len > 0.55) ? zF - 0.01 : anchors.roofFrontZ + 0.035;
  // Cargo mount height for roof-mounted cargo.
  if (anchors.cargoType === 'roof') {
    anchors.cargoY = Math.max(anchors.cargoY || 0, (rack === 'expedition' ? topY - 0.02 : (rack === 'touring' ? baseY + 0.045 : roofY + 0.08)));
  }
}

function buildSnorkel(ctx, anchors) {
  const { chassis, ext, wreck, def } = ctx;
  if (wreck) return;
  const sn = ext.snorkel || 'none';
  if (sn === 'none') return;
  const roofW = anchors.roofW, roofY = anchors.roofY, belt = anchors.belt, hoodY = def.model.hoodY;
  const cf = anchors.cabinFrontZ ?? (anchors.roofFrontZ + 0.35);
  const exp = sn === 'expedition';
  const x = -(roofW / 2 + 0.085);
  const p0 = [-ctx.shellW * 0.35, hoodY + 0.02, cf + 0.4];
  const p1 = [x, belt + 0.18, cf + 0.05];
  const p2 = [x, roofY + 0.01, anchors.roofFrontZ + 0.03];
  const r = exp ? 0.058 : 0.05;
  addTube(chassis, p0, p1, r, DARK_PLASTIC, 9);
  addTube(chassis, p1, p2, r, DARK_PLASTIC, 9);
  for (const p of [p0, p1, p2]) {
    const j = new THREE.Mesh(new THREE.SphereGeometry(r * 1.18, 9, 7), DARK_PLASTIC);
    j.position.set(p[0], p[1], p[2]); j.castShadow = true; chassis.add(j);
  }
  // Ram-head intake.
  addMesh(chassis, roundedBoxGeo(0.15, exp ? 0.18 : 0.15, 0.24, 0.035, 0.018), DARK_PLASTIC, x, roofY + 0.12, anchors.roofFrontZ + 0.09);
  for (let k = 0; k < 3; k++) {
    addMesh(chassis, new THREE.BoxGeometry(0.11, 0.014, 0.02), TUBE_GALV, x, roofY + 0.07 + k * 0.045, anchors.roofFrontZ + 0.215);
  }
  // Mounting clips.
  for (const yy of [belt + 0.45, belt + 0.8]) {
    addMesh(chassis, new THREE.BoxGeometry(0.05, 0.04, 0.08), TUBE_DARK, x + 0.055, yy, cf - 0.02 - (yy - belt - 0.18) * 0.4);
  }
  if (exp) {
    // Raised rear breather pipe.
    addTube(chassis, [-ctx.shellW * 0.3, anchors.bottomY + 0.1, -ctx.halfL + 0.35], [-ctx.shellW * 0.3, belt + 0.15, -ctx.halfL + 0.35], 0.026, DARK_PLASTIC, 7);
  }
}

function buildAuxLights(ctx, anchors) {
  const { chassis, ext, wreck, mats, add } = ctx;
  if (wreck) return;
  const lv = ext.lights || 'stock';
  if (lv === 'stock') return;
  const y = anchors.auxY ?? anchors.roofY + 0.14, z = anchors.auxZ ?? anchors.roofFrontZ + 0.035;
  const rw = anchors.roofW;
  if (lv === 'ledPods') {
    addTube(chassis, [-rw * 0.4, y - 0.055, z - 0.03], [rw * 0.4, y - 0.055, z - 0.03], 0.024, TUBE_DARK, 6);
    for (const fx of [-0.36, -0.12, 0.12, 0.36]) {
      const x = fx * rw;
      add(roundedBoxGeo(0.125, 0.115, 0.105, 0.032, 0.016), TUBE_DARK, x, y, z);
      addMesh(chassis, new THREE.PlaneGeometry(0.095, 0.08), mats.aux, x, y, z + 0.056, { castShadow: false, receiveShadow: false });
    }
  } else if (lv === 'lightbar') {
    add(roundedBoxGeo(rw * 0.8, 0.09, 0.115, 0.032, 0.016), TUBE_DARK, 0, y, z);
    for (const fx of [-0.3, -0.18, -0.06, 0.06, 0.18, 0.3]) {
      addMesh(chassis, new THREE.PlaneGeometry(0.092, 0.058), mats.aux, fx * rw, y, z + 0.061, { castShadow: false, receiveShadow: false });
    }
    addTube(chassis, [-rw * 0.36, y - 0.055, z - 0.06], [-rw * 0.36, y - 0.11, z - 0.1], 0.022, TUBE_DARK, 6);
    addTube(chassis, [rw * 0.36, y - 0.055, z - 0.06], [rw * 0.36, y - 0.11, z - 0.1], 0.022, TUBE_DARK, 6);
    // Round bumper fog lamps.
    const type = ext.bumper || 'stock';
    const bz = ctx.halfL + (type === 'stock' ? 0.24 : 0.35);
    const by = ctx.anchorsBottomY + 0.33;
    for (const side of [-1, 1]) {
      const x = side * ctx.shellW * 0.3;
      add(new THREE.CylinderGeometry(0.088, 0.088, 0.07, 16), TUBE_DARK, x, by, bz, { rx: Math.PI / 2 });
      const lens = addMesh(chassis, new THREE.CircleGeometry(0.073, 18), mats.aux, x, by, bz + 0.038, { castShadow: false, receiveShadow: false });
      add(new THREE.TorusGeometry(0.082, 0.016, 6, 16), TUBE_GALV, x, by, bz + 0.04);
    }
  }
}

function buildExternalCage(ctx, anchors) {
  const { chassis, ext, wreck, mats } = ctx;
  if (wreck) return;
  const cage = ext.rollCage || 'none';
  if (cage === 'none') return;
  const exp = cage === 'expedition';
  const roofW = anchors.roofW, roofY = anchors.roofY, belt = anchors.belt, bottomY = anchors.bottomY;
  const rF = anchors.roofFrontZ + 0.01, rR = anchors.roofRearZ - 0.01;
  const cf = anchors.cabinFrontZ ?? (rF + 0.55);
  const cr = anchors.cabinRearZ ?? (rR - 0.05);
  const rx = roofW / 2 + 0.095, xb = ctx.shellW / 2 + 0.075;
  const ry = roofY + 0.055;
  const r = exp ? 0.048 : 0.042;
  const mat = TUBE_DARK;
  const t = (a, b, rr = r) => addTube(chassis, a, b, rr, mat, 8);
  const midZ = (cf + cr) / 2 - 0.1;
  for (const side of [-1, 1]) {
    // A pillar + front leg.
    t([side * rx, ry, rF], [side * xb, belt + 0.04, cf + 0.13]);
    t([side * xb, belt + 0.04, cf + 0.13], [side * (xb + 0.01), bottomY + 0.2, cf + 0.26]);
    // Roof rail.
    t([side * rx, ry, rF], [side * rx, ry, rR], r + 0.004);
    // C pillar + rear leg.
    t([side * rx, ry, rR], [side * xb, belt + 0.06, cr - 0.08]);
    t([side * xb, belt + 0.06, cr - 0.08], [side * (xb + 0.01), bottomY + 0.2, cr - 0.2]);
    // B pillar.
    t([side * rx, ry, midZ], [side * xb, belt + 0.03, midZ]);
    // Belt slider bar.
    t([side * xb, belt + 0.06, cf + 0.02], [side * xb, belt + 0.06, cr - 0.06], 0.04);
    if (exp) {
      // Extra gussets + rear expedition bars.
      t([side * rx, ry, (rF + rR) / 2 - 0.12], [side * (rx - 0.2), roofY - 0.03, rF + 0.1], 0.032);
      t([side * (xb + 0.02), belt + 0.22, cf + 0.12], [side * (xb + 0.02), belt + 0.22, cr - 0.08], 0.035);
    }
  }
  // Roof cross bars.
  for (const z of [rF, rF - (rF - rR) * 0.33, rF - (rF - rR) * 0.66, rR]) t([-rx, ry, z], [rx, ry, z], 0.038);
  // Windscreen header & dash bar.
  t([-rx, ry, rF], [rx, ry, rF], 0.044);
  if (exp) {
    // Rear hoop over the back.
    const backZ = Math.max(-ctx.halfL + 0.3, rR - 0.6);
    for (const side of [-1, 1]) t([side * rx, ry, rR], [side * (xb + 0.04), belt + 0.14, backZ], 0.045);
    t([-(xb + 0.04), belt + 0.14, backZ], [xb + 0.04, belt + 0.14, backZ], 0.045);
  }
}

function buildSideSteps(ctx, anchors) {
  const { chassis, ext, wreck, add } = ctx;
  if (wreck) return;
  const type = ext.sideSteps || 'none';
  if (type === 'none') return;
  const az = ctx.def.wheels.axleZ;
  const R = ctx.layout.R;
  const frontLimit = az[az.length - 1] - R * 1.82;
  const rearAxle = az.length > 2 ? az[az.length - 2] : az[0];
  const rearLimit = rearAxle + R * 1.82;
  const len = Math.max(0.72, frontLimit - rearLimit);
  const cz = (frontLimit + rearLimit) / 2;
  const x = ctx.shellW / 2 + 0.16;
  const y = anchors.bottomY + 0.06;
  for (const side of [-1, 1]) {
    if (type === 'sliders') {
      addTube(chassis, [side * x, y + 0.02, cz - len / 2], [side * x, y + 0.02, cz + len / 2], 0.062, TUBE_DARK, 9);
      add(roundedBoxGeo(0.13, 0.03, len * 0.78, 0.025, 0.012), TUBE_GALV, side * (x - 0.04), y + 0.08, cz);
      for (const dz of [-len * 0.34, len * 0.34]) {
        addTube(chassis, [side * (x - 0.11), y + 0.02, cz + dz], [side * (ctx.shellW / 2 - 0.05), anchors.bottomY + 0.18, cz + dz + 0.08], 0.036, TUBE_DARK, 7);
      }
    } else {
      add(roundedBoxGeo(0.21, 0.055, len, 0.03, 0.015), TUBE_GALV, side * x, y, cz);
      for (const dz of [-len * 0.3, 0, len * 0.3]) add(roundedBoxGeo(0.14, 0.022, len * 0.2, 0.015, 0.008), DARK_PLASTIC, side * x, y + 0.035, cz + dz);
      for (const dz of [-len * 0.34, len * 0.34]) {
        add(new THREE.BoxGeometry(0.16, 0.055, 0.07), TUBE_DARK, side * (x - 0.08), y - 0.02, cz + dz);
      }
    }
  }
}

function buildSpareTire(ctx, anchors) {
  const { chassis, ext, wreck, inst, layout, add } = ctx;
  if (wreck) return null;
  if ((ext.spareTire || 'none') === 'none') return null;
  const tireKey = inst.upgrades?.tires || ctx.def.tireDefault;
  const spare = buildWheelAssembly(layout.R, layout.W, tireKey, rimStyleFor(ctx.def), 31 + ctx.def.id.length);
  const group = new THREE.Group();
  group.position.set(0, anchors.spareY, anchors.spareZ);
  group.rotation.y = anchors.spareRotY ?? Math.PI / 2;
  group.add(spare);
  chassis.add(group);
  // Bracket: a vertical plate behind the wheel.
  add(roundedBoxGeo(0.11, layout.R * 1.35, 0.055, 0.03, 0.015), TUBE_DARK, 0, anchors.spareY + 0.04, anchors.spareZ + 0.08);
  addTube(chassis, [-0.17, anchors.spareY + layout.R * 0.55, anchors.spareZ + 0.11], [0.17, anchors.spareY + layout.R * 0.55, anchors.spareZ + 0.11], 0.028, TUBE_DARK, 6);
  if (inst.spareUsed) group.visible = false;
  return group;
}

/* ================================================================== */
/* Interior, cockpit and 3D gauges                                    */
/* ================================================================== */
function buildSeat(chassis, x, z, seatY, fabric, mats, width = 0.48) {
  const g = new THREE.Group();
  chassis.add(g);
  addMesh(g, roundedBoxGeo(width, 0.15, 0.52, 0.06, 0.03), fabric, x, seatY - 0.065, z, {});
  // Side bolsters.
  for (const side of [-1, 1]) addMesh(g, roundedBoxGeo(0.075, 0.2, 0.48, 0.035, 0.02), fabric, x + side * (width / 2 - 0.025), seatY + 0.005, z, {});
  const back = new THREE.Group();
  back.position.set(x, seatY + 0.3, z - 0.3);
  back.rotation.x = -0.15;
  g.add(back);
  addMesh(back, roundedBoxGeo(width, 0.66, 0.15, 0.06, 0.03), fabric, 0, 0.12, 0, {});
  for (const side of [-1, 1]) addMesh(back, roundedBoxGeo(0.075, 0.46, 0.17, 0.035, 0.02), fabric, side * (width / 2 - 0.025), 0.16, 0.035, {});
  addMesh(back, roundedBoxGeo(width * 0.55, 0.2, 0.13, 0.045, 0.02), fabric, 0, 0.56, -0.015, {});
  // Seat rails.
  addMesh(g, new THREE.BoxGeometry(width * 0.8, 0.045, 0.5), TUBE_DARK, x, seatY - 0.155, z, {});
  return g;
}

function buildInterior(ctx, anchors) {
  const { chassis, def, mats, shellW, bottomY } = ctx;
  const roofW = anchors.roofW;
  const int = def.interior;
  const seatX = int.seatX, seatY = int.seatY, seatZ = int.seatZ;
  const hasCabin = anchors.hasCabin;
  const zF = anchors.cabinFrontZ ?? (anchors.roofFrontZ + 0.32);
  const zR = anchors.cabinRearZ ?? (anchors.roofRearZ - 0.12);
  const belt = anchors.belt, roofY = anchors.roofY;
  const floorY = bottomY + (hasCabin ? 0.22 : 0.24);
  const innerW = hasCabin ? roofW - 0.12 : 1.05;
  const ix = innerW / 2;
  const ceilY = roofY - 0.09;
  const fabric = def.style === 'rally' || def.style === 'crawler' ? SEAT_FABRIC
    : def.style === 'military' ? SEAT_FABRIC_OLIVE
      : def.style === 'heavy' ? SEAT_FABRIC_TAN : SEAT_FABRIC;
  const grey = INTERIOR_GREY;
  const add = ctx.add;

  if (hasCabin) {
    const zBack = zR + 0.14;
    const zDashBack = zF - 0.12;
    // Floor, headliner, rear bulkhead.
    add(new THREE.BoxGeometry(innerW, 0.055, zDashBack - zBack, 1, 1, 1), INTERIOR_DARK, 0, floorY, (zDashBack + zBack) / 2);
    add(new THREE.BoxGeometry(innerW, 0.045, anchors.roofFrontZ - anchors.roofRearZ - 0.08, 1, 1, 1), HEADLINER, 0, ceilY, (anchors.roofFrontZ + anchors.roofRearZ) / 2 - 0.02);
    add(new THREE.BoxGeometry(innerW, ceilY - floorY, 0.055, 1, 1, 1), INTERIOR_DARK, 0, (ceilY + floorY) / 2, zBack);
    // Door cards + arm rests.
    const doorLen = Math.max(0.5, (zF - zR) - 0.32);
    const doorMid = (zF + zR) / 2 - 0.12;
    for (const side of [-1, 1]) {
      const dx = side * (roofW / 2 - 0.075);
      add(new THREE.BoxGeometry(0.055, belt - floorY + 0.02, doorLen, 1, 1, 1), grey, dx, (belt + floorY) / 2, doorMid);
      add(roundedBoxGeo(0.085, 0.09, doorLen * 0.62, 0.03, 0.015), INTERIOR_DARK, dx - side * 0.035, belt - 0.17, doorMid + 0.05);
      add(new THREE.BoxGeometry(0.03, 0.035, doorLen * 0.5, 1, 1, 1), CHROME_MAT, dx - side * 0.04, belt - 0.36, doorMid);
    }
    // Dashboard slab + top.
    add(roundedBoxGeo(innerW, 0.27, 0.22, 0.065, 0.025), INTERIOR_DARK, 0, belt - 0.075, zF - 0.14);
    add(roundedBoxGeo(innerW * 0.96, 0.055, 0.23, 0.035, 0.02), grey, 0, belt + 0.06, zF - 0.135);
    // Vents + trim strip on driver face.
    for (const side of [-1, 1]) {
      add(roundedBoxGeo(0.17, 0.065, 0.03, 0.02, 0.012), TUBE_DARK, side * innerW * 0.33, belt - 0.03, zF - 0.275);
      for (let k = 0; k < 2; k++) add(new THREE.BoxGeometry(0.14, 0.012, 0.015), TUBE_GALV, side * innerW * 0.33, belt - 0.045 + k * 0.026, zF - 0.293);
    }
    add(new THREE.BoxGeometry(innerW * 0.5, 0.018, 0.02), CHROME_MAT, 0, belt - 0.11, zF - 0.273);
  } else {
    // Open buggy/UTV: firewall, small dash and floor already partly built.
    add(roundedBoxGeo(innerW + 0.04, 0.2, 0.24, 0.045, 0.022), INTERIOR_DARK, 0, belt + 0.015, zF - 0.2);
    add(roundedBoxGeo(innerW, 0.045, 0.32, 0.03, 0.015), grey, 0, belt + 0.125, zF - 0.23);
    add(new THREE.BoxGeometry(innerW, 0.36, 0.04), INTERIOR_DARK, 0, floorY + 0.16, zF - 0.38);
  }

  // Center console + shifter.
  if (hasCabin) {
    add(roundedBoxGeo(0.23, 0.34, 0.92, 0.055, 0.025), grey, 0, floorY + 0.17, zF - 0.78);
    add(roundedBoxGeo(0.21, 0.05, 0.5, 0.025, 0.012), INTERIOR_DARK, 0, floorY + 0.355, zF - 0.62);
    addTube(chassis, [0, floorY + 0.35, zF - 0.68], [0, floorY + 0.52, zF - 0.72], 0.022, TUBE_GALV, 7);
    add(new THREE.SphereGeometry(0.045, 10, 8), TUBE_DARK, 0, floorY + 0.54, zF - 0.725);
    // Handbrake lever.
    addTube(chassis, [0.11, floorY + 0.34, zF - 0.95], [0.11, floorY + 0.46, zF - 1.02], 0.018, TUBE_DARK, 6);
  } else {
    addTube(chassis, [0, floorY + 0.12, zF - 0.45], [0, floorY + 0.31, zF - 0.52], 0.022, TUBE_GALV, 7);
    add(new THREE.SphereGeometry(0.042, 10, 8), TUBE_DARK, 0, floorY + 0.33, zF - 0.525);
  }

  // Seats.
  const seatW = def.style === 'heavy' || def.style === 'military' ? 0.54 : def.style === 'crawler' || def.style === 'utility' ? 0.42 : 0.48;
  buildSeat(chassis, seatX, seatZ - 0.16, seatY, fabric, mats, seatW);
  buildSeat(chassis, -seatX * 0.97, seatZ - 0.16, seatY, fabric, mats, seatW);

  // Steering wheel.
  const wheelZ = zF - 0.38, wheelY = seatY + 0.13;
  addTube(chassis, [seatX, wheelY - 0.02, wheelZ + 0.1], [seatX, wheelY - 0.08, zF - 0.06], 0.036, TUBE_DARK, 8);
  const steeringMount = new THREE.Group();
  steeringMount.position.set(seatX, wheelY, wheelZ);
  steeringMount.rotation.x = 0.23;
  chassis.add(steeringMount);
  const steeringSpin = new THREE.Group();
  steeringMount.add(steeringSpin);
  const wheelMat = new THREE.MeshStandardMaterial({ color: 0x1a1b1d, roughness: 0.8 });
  addMesh(steeringSpin, new THREE.TorusGeometry(0.19, 0.028, 10, 30), wheelMat, 0, 0, 0, {});
  // Spokes.
  addMesh(steeringSpin, new THREE.BoxGeometry(0.112, 0.03, 0.022), TUBE_GALV, -0.1, 0, -0.008, {});
  addMesh(steeringSpin, new THREE.BoxGeometry(0.112, 0.03, 0.022), TUBE_GALV, 0.1, 0, -0.008, {});
  addMesh(steeringSpin, new THREE.BoxGeometry(0.032, 0.105, 0.022), TUBE_GALV, 0, -0.098, -0.008, {});
  addMesh(steeringSpin, new THREE.CylinderGeometry(0.062, 0.068, 0.05, 14), INTERIOR_DARK, 0, 0, 0.005, { rx: Math.PI / 2 });
  addMesh(steeringSpin, new THREE.BoxGeometry(0.082, 0.055, 0.025), TUBE_DARK, 0, 0, 0.032, {});
  // 12 o'clock marker.
  addMesh(steeringSpin, new THREE.BoxGeometry(0.032, 0.05, 0.034), mats.accent, 0, 0.19, 0.004, {});

  // Instrument cluster (faces the driver: group rotated PI around Y).
  const cluster = new THREE.Group();
  const clusterY = Math.max(seatY + 0.36, belt + 0.19);
  cluster.position.set(seatX, clusterY, zF - (hasCabin ? 0.27 : 0.31));
  cluster.rotation.y = Math.PI;
  chassis.add(cluster);
  addMesh(cluster, roundedBoxGeo(0.68, 0.25, 0.14, 0.065, 0.018), INTERIOR_DARK, 0, 0, -0.115, {});
  addMesh(cluster, new THREE.BoxGeometry(0.66, 0.23, 0.03), TUBE_DARK, 0, 0, -0.022, { castShadow: false });
  addMesh(cluster, new THREE.BoxGeometry(0.7, 0.045, 0.1), grey, 0, 0.125, -0.05, {});

  const dialSpecs = [
    { key: 'speed', kind: 'speed', x: -0.122, y: -0.005, r: 0.088, len: 0.068, color: 0xffb24a },
    { key: 'rpm', kind: 'rpm', x: 0.122, y: -0.005, r: 0.088, len: 0.068, color: 0xff5a3c },
    { key: 'fuel', kind: 'fuel', x: -0.29, y: 0.005, r: 0.047, len: 0.036, color: 0xffd15c },
    { key: 'temp', kind: 'temp', x: 0.29, y: 0.005, r: 0.047, len: 0.036, color: 0xff8a4c },
  ];
  const needles = {};
  for (const ds of dialSpecs) {
    const faceMat = new THREE.MeshBasicMaterial({ map: getGaugeTexture(ds.kind), toneMapped: false });
    addMesh(cluster, new THREE.CircleGeometry(ds.r, 32), faceMat, ds.x, ds.y, 0.022, { castShadow: false, receiveShadow: false });
    const pivot = new THREE.Group();
    pivot.position.set(ds.x, ds.y, 0.034);
    pivot.rotation.z = 2.356;
    cluster.add(pivot);
    addMesh(pivot, new THREE.BoxGeometry(0.008, ds.len, 0.006), new THREE.MeshBasicMaterial({ color: ds.color, toneMapped: false }), 0, ds.len / 2 - 0.012, 0, { castShadow: false, receiveShadow: false });
    addMesh(pivot, new THREE.CylinderGeometry(0.014, 0.014, 0.012, 10), new THREE.MeshBasicMaterial({ color: 0x202327, toneMapped: false }), 0, 0, 0.004, { rx: Math.PI / 2, castShadow: false, receiveShadow: false });
    needles[ds.key] = pivot;
  }
  // Indicator LEDs along the bottom of the cluster.
  const ledDefs = [
    { key: 'awd', x: -0.072, color: 0x3fe07a },
    { key: 'brake', x: -0.024, color: 0xff4433 },
    { key: 'engine', x: 0.024, color: 0xffb638 },
    { key: 'lights', x: 0.072, color: 0x58b8ff },
  ];
  const indicators = {};
  for (const ld of ledDefs) {
    const m = new THREE.MeshBasicMaterial({ color: ld.color, toneMapped: false });
    addMesh(cluster, new THREE.CircleGeometry(0.0085, 12), m, ld.x, -0.108, 0.04, { castShadow: false, receiveShadow: false });
    indicators[ld.key] = { mat: m, base: new THREE.Color(ld.color) };
  }
  // Digital gear display.
  const gCanvas = document.createElement('canvas'); gCanvas.width = 128; gCanvas.height = 64;
  const gCtx = gCanvas.getContext('2d');
  const gearTex = new THREE.CanvasTexture(gCanvas); gearTex.colorSpace = THREE.SRGBColorSpace;
  const gearMat = new THREE.MeshBasicMaterial({ map: gearTex, transparent: true, toneMapped: false });
  addMesh(cluster, new THREE.PlaneGeometry(0.07, 0.036), gearMat, 0, -0.045, 0.044, { castShadow: false, receiveShadow: false });
  // Rear-view mirror.
  if (hasCabin) {
    add(roundedBoxGeo(0.26, 0.075, 0.035, 0.025, 0.012), TUBE_DARK, 0, roofY - 0.18, zF - 0.17);
    add(new THREE.BoxGeometry(0.22, 0.05, 0.015), CHROME_MAT, 0, roofY - 0.18, zF - 0.19);
    addTube(chassis, [0, roofY - 0.14, zF - 0.17], [0, ceilY, zF - 0.13], 0.018, TUBE_DARK, 6);
  }

  const eyeRef = new THREE.Vector3(seatX, seatY + 0.46 + ctx.layout.bodyRise, seatZ - 0.01);
  return {
    eyeRef,
    cockpit: { steeringMount, steeringSpin, cluster, needles, indicators, gearCanvas: gCanvas, gearCtx: gCtx, gearTex, gearMat },
  };
}

function drawGearDisplay(cockpit, gearText) {
  if (!cockpit) return;
  const { gearCtx: ctx, gearCanvas: c } = cockpit;
  ctx.clearRect(0, 0, c.width, c.height);
  ctx.fillStyle = 'rgba(8,12,15,0.88)';
  ctx.fillRect(0, 0, c.width, c.height);
  ctx.strokeStyle = 'rgba(255,190,80,0.4)'; ctx.lineWidth = 3; ctx.strokeRect(2, 2, c.width - 4, c.height - 4);
  ctx.fillStyle = '#ffbe55';
  ctx.font = '700 42px "Arial Narrow", Arial, sans-serif';
  ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  ctx.fillText(gearText || 'N', c.width / 2, c.height / 2 + 2);
  cockpit.gearTex.needsUpdate = true;
}

/* ================================================================== */
/* Factory entry point                                                */
/* ================================================================== */
export function buildVehicleModel(def, inst, opts = {}) {
  const wreck = !!opts.wreck;
  if (!inst) {
    inst = { upgrades: { tires: def.tireDefault, exterior: {} }, health: { tires: [] }, fuel: 0, spareUsed: false };
  }
  const stats = opts.stats || computeVehicleStats(def, inst, opts.condition || null);
  const ext = wreck ? { ...DEFAULT_EXT } : { ...DEFAULT_EXT, ...(inst.upgrades?.exterior || {}) };
  if (!TIRE_COMPOUNDS[inst.upgrades?.tires]) inst = { ...inst, upgrades: { ...inst.upgrades, tires: def.tireDefault } };
  const tireKey = TIRE_COMPOUNDS[inst.upgrades.tires] ? inst.upgrades.tires : def.tireDefault;
  const layout = computeLayout(def, stats);
  const { R, W, bodyRise, track } = layout;
  const m = def.model;
  const halfL = m.length / 2, bodyW = m.width, shellW = bodyW * 0.86, roofW = bodyW * 0.8;
  const bottomY = def.style === 'heavy' || def.style === 'military' ? 0.52 : def.style === 'crawler' ? 0.58 : 0.36;

  const root = new THREE.Group();
  const chassis = new THREE.Group();
  chassis.position.y = bodyRise;
  root.add(chassis);

  const add = (geo, mat, x = 0, y = 0, z = 0, o = {}) => addMesh(chassis, geo, mat, x, y, z, o);
  const ctx = {
    def, inst, stats, ext, opts, wreck, layout, R, W, track, bodyRise,
    m, halfL, bodyW, shellW, roofW, bottomY, chassis, root, add,
    wheelDefs: layout.wheelDefs, anchorsBottomY: bottomY,
    rackLoadGroup: null,
  };
  const mats = makeVehicleMats(ctx);
  ctx.mats = mats;

  // Build body shell and obtain anchor points.
  const anchors = buildBody(ctx, {
    roofY: m.roofY, roofFrontZ: m.cabinFrontZ - 0.4, roofRearZ: m.cabinRearZ + 0.1, roofW,
    cabinFrontZ: m.cabinFrontZ, cabinRearZ: m.cabinRearZ, belt: m.beltline, bottomY,
    hasCabin: true, cargoType: 'roof',
  });

  // Generic exterior upgrades.
  addFlares(ctx, anchors);
  buildBumpersAndWinch(ctx, anchors);
  buildRoofRack(ctx, anchors);
  buildSnorkel(ctx, anchors);
  buildAuxLights(ctx, anchors);
  buildExternalCage(ctx, anchors);
  buildSideSteps(ctx, anchors);
  const spareGroup = buildSpareTire(ctx, anchors);

  // Interior + cockpit.
  let interior = null;
  if (!wreck) interior = buildInterior(ctx, anchors);

  // Cargo mount (mission crates attach here).
  const cargoMount = new THREE.Group();
  cargoMount.position.set(0, anchors.cargoY || (anchors.roofY + 0.12), anchors.cargoZ || 0);
  chassis.add(cargoMount);

  // Wheels.
  const rimStyle = rimStyleFor(def);
  const wheelPivots = [];
  const wheelSpins = [];
  layout.wheelDefs.forEach((wd, idx) => {
    const pivot = new THREE.Group();
    pivot.position.set(wd.x, R, wd.z);
    root.add(pivot);
    const spin = buildWheelAssembly(R, W, tireKey, rimStyle, idx + 1 + def.id.length * 3);
    pivot.add(spin);
    wheelPivots.push(pivot);
    wheelSpins.push(spin);
  });

  // Front + rear recovery points in vehicle reference frame (visual root, static ground).
  const btype = ext.bumper || 'stock';
  const fairleadZ = btype === 'stock' ? halfL + 0.24 : halfL + 0.37;
  const refPoints = {
    winchFront: new THREE.Vector3(0, bottomY + (btype === 'stock' ? 0.2 : 0.2) + bodyRise, fairleadZ),
    winchRear: new THREE.Vector3(0, bottomY + 0.2 + bodyRise, -halfL - 0.3),
  };

  // Real spotlights for night driving.
  const headSpots = [];
  let auxSpot = null, interiorLight = null;
  if (!wreck) {
    const hy = anchors.belt - 0.24 + bodyRise;
    for (const side of [-1, 1]) {
      const spot = new THREE.SpotLight(0xffedc6, 0, 78, Math.PI / 6.2, 0.55, 1.15);
      spot.position.set(side * shellW * 0.34, hy, halfL + 0.18);
      spot.target.position.set(side * shellW * 0.2, 0.15, halfL + 16);
      root.add(spot); root.add(spot.target);
      headSpots.push(spot);
    }
    if ((ext.lights || 'stock') !== 'stock') {
      auxSpot = new THREE.SpotLight(0xf2f6ff, 0, 112, Math.PI / 4.2, 0.7, 1.1);
      auxSpot.position.set(0, (anchors.auxY ?? anchors.roofY + 0.14) + bodyRise, (anchors.auxZ ?? anchors.roofFrontZ + 0.05) + 0.1);
      auxSpot.target.position.set(0, -0.4, halfL + 26);
      root.add(auxSpot); root.add(auxSpot.target);
    }
    interiorLight = new THREE.PointLight(0xffd3a0, 0, 3.0, 1.6);
    interiorLight.position.copy(interior.eyeRef).add(new THREE.Vector3(0, 0.1, 0.1));
    root.add(interiorLight);
  }

  // Bake the static chassis details into a handful of meshes per material (big draw-call win).
  const noMergeGroups = [];
  if (interior) { noMergeGroups.push(interior.cockpit.steeringMount, interior.cockpit.cluster); }
  if (spareGroup) noMergeGroups.push(spareGroup);
  if (ctx.rackLoadGroup) noMergeGroups.push(ctx.rackLoadGroup);
  for (const grp of noMergeGroups) grp.traverse(o => { o.userData.noMerge = true; });
  mergeGroupByMaterial(chassis, { skip: (o) => o.userData.noMerge === true });

  if (wreck) shadowAll(root, true, true);

  const visual = {
    root, chassis, wheelPivots, wheelSpins, wheelDefs: layout.wheelDefs, layout,
    hCom: layout.hCom, bodyRise, mountRefY: layout.mountRefY, staticComp: layout.staticComp,
    restLength: layout.rest, travel: layout.travel,
    eyeRef: interior ? interior.eyeRef : new THREE.Vector3(def.interior.seatX, def.interior.seatY + 0.46 + bodyRise, def.interior.seatZ),
    interior: def.interior,
    cockpit: interior ? interior.cockpit : null,
    headSpots, auxSpot, interiorLight, headlightsOn: true,
    lightMats: { head: mats.head, aux: mats.aux, tail: mats.tail, reverse: mats.reverse },
    mats, anchors, cargoMount, spareGroup, refPoints, rackLoadGroup: ctx.rackLoadGroup || null,
    def, stats, wreck,
    setGearDisplay(text) { drawGearDisplay(this.cockpit, text); },
  };
  // Initial gear display.
  drawGearDisplay(visual.cockpit, 'N');
  return visual;
}

/** Lightweight wreck wrapper used for abandoned vehicles and recovery targets. */
export function buildWreckModel(defId, opts = {}) {
  const def = VEHICLE_BY_ID[defId] || VEHICLE_BY_ID.kestrel;
  return buildVehicleModel(def, null, { ...opts, wreck: true });
}
