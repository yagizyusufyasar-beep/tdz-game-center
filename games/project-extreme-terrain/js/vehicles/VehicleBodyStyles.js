// Style-specific procedural body shells for every vehicle category.
// All coordinates are in the chassis frame: +Z forward, +X vehicle-left, Y up from stock ground contact.
import * as THREE from 'three';
import {
  DARK_PLASTIC, TUBE_DARK, TUBE_GALV, CHROME_MAT, RUBBER, INTERIOR_DARK, RIM_STEEL_DARK, RIM_ALLOY,
  profileGeo, roundedBoxGeo, addMesh, addTube,
} from './VehicleGeometry.js';
import { getMaterials } from '../world/Materials.js';

export function buildBody(ctx, anchors) {
  const fn = {
    suv: buildSUV, pickup: buildPickup, heavy: buildHeavy, crawler: buildCrawler,
    rally: buildRally, utility: buildUtility, military: buildMilitary,
  }[ctx.def.style] || buildSUV;
  return fn(ctx, anchors);
}

function addPillars(ctx, roofFront, roofRear, cf, cr, roofY, belt, roofW, add, tubeR = 0.044) {
  const { chassis, mats } = ctx;
  for (const side of [-1, 1]) {
    const px = side * (roofW / 2 + 0.012);
    addTube(chassis, [px, belt + 0.03, cf], [px, roofY - 0.015, roofFront], tubeR + 0.004, mats.paint, 8);
    addTube(chassis, [px, roofY, roofFront], [px, roofY, roofRear], tubeR, mats.paint, 8);
    addTube(chassis, [px, roofY, roofRear], [px, belt + 0.03, cr + 0.03], tubeR + 0.012, mats.paint, 8);
    const midZ = cf - (cf - cr) * 0.44;
    addTube(chassis, [px, belt + 0.03, midZ], [px, roofY, midZ], tubeR - 0.004, mats.paint, 8);
    addTube(chassis, [side * (roofW / 2 + 0.008), belt + 0.035, cf - 0.02], [side * (roofW / 2 + 0.008), belt + 0.035, cr + 0.03], 0.028, mats.trim, 6);
    // Beltline chrome strip along doors.
    addMesh(chassis, new THREE.BoxGeometry(0.025, 0.035, Math.abs(cf - cr) - 0.3), CHROME_MAT, side * (ctx.shellW / 2 + 0.014), belt - 0.035, (cf + cr) / 2 - 0.04);
  }
  return roofFront;
}

function addDoorDetails(ctx, cf, cr, roofY, belt, bottomY, add) {
  const { chassis, mats, shellW } = ctx;
  const midZ = cf - (cf - cr) * 0.44;
  for (const side of [-1, 1]) {
    const sx = side * (shellW / 2 + 0.03);
    addMesh(chassis, roundedBoxGeo(0.035, 0.045, 0.17, 0.02, 0.008), mats.trim, sx, belt - 0.19, cf - 0.56);
    addMesh(chassis, roundedBoxGeo(0.035, 0.045, 0.17, 0.02, 0.008), mats.trim, sx, belt - 0.19, cr + 0.52);
    // Door seams.
    addMesh(chassis, new THREE.BoxGeometry(0.018, belt - bottomY - 0.22, 0.024), DARK_PLASTIC, side * (shellW / 2 + 0.022), (belt + bottomY) / 2 + 0.02, midZ);
    addMesh(chassis, new THREE.BoxGeometry(0.018, belt - bottomY - 0.22, 0.024), DARK_PLASTIC, side * (shellW / 2 + 0.022), (belt + bottomY) / 2 + 0.02, cf - 0.1);
    addMesh(chassis, new THREE.BoxGeometry(0.018, belt - bottomY - 0.22, 0.024), DARK_PLASTIC, side * (shellW / 2 + 0.022), (belt + bottomY) / 2 + 0.02, cr + 0.12);
    // Mirror.
    addMesh(chassis, new THREE.BoxGeometry(0.08, 0.05, 0.06), mats.trim, side * (shellW / 2 + 0.10), belt + 0.2, cf - 0.14);
    addMesh(chassis, roundedBoxGeo(0.2, 0.13, 0.09, 0.04, 0.02), mats.paint, side * (shellW / 2 + 0.2), belt + 0.24, cf - 0.12);
    addMesh(chassis, new THREE.BoxGeometry(0.14, 0.09, 0.015), CHROME_MAT, side * (shellW / 2 + 0.2), belt + 0.24, cf - 0.172);
  }
}

function addRoofRailTubes(ctx, roofFront, roofRear, roofY, roofW, add, railMat = TUBE_DARK) {
  const { chassis } = ctx;
  for (const side of [-1, 1]) {
    const rx = side * (roofW / 2 - 0.085);
    addTube(chassis, [rx, roofY + 0.085, roofFront - 0.1], [rx, roofY + 0.085, roofRear + 0.1], 0.03, railMat, 6);
    for (const z of [roofFront - 0.2, (roofFront + roofRear) / 2, roofRear + 0.2]) {
      addMesh(chassis, new THREE.BoxGeometry(0.055, 0.085, 0.09), railMat, rx, roofY + 0.045, z);
    }
  }
}

/* ================================================================== */
/* 1. SUV                                                             */
/* ================================================================== */
function buildSUV(ctx, anchors) {
  const { chassis, mats, halfL, bodyW, shellW, roofW, bottomY, m, add } = ctx;
  const belt = m.beltline, hoodY = m.hoodY, roofY = m.roofY, cf = m.cabinFrontZ, cr = m.cabinRearZ;

  add(profileGeo([
    [-halfL + 0.05, bottomY + 0.05], [halfL - 0.17, bottomY], [halfL - 0.02, bottomY + 0.3],
    [halfL, belt - 0.3], [halfL - 0.07, hoodY - 0.05], [halfL - 0.36, hoodY + 0.01],
    [cf + 0.1, hoodY + 0.06], [cf, belt + 0.02], [cr - 0.18, belt + 0.03], [-halfL + 0.05, belt - 0.01],
    [-halfL + 0.01, bottomY + 0.34],
  ], shellW, 0.045), mats.paint, 0, 0, 0);

  // Rocker cladding.
  for (const side of [-1, 1]) {
    add(roundedBoxGeo(0.055, 0.17, 1.9, 0.03, 0.015), DARK_PLASTIC, side * (shellW / 2 + 0.018), bottomY + 0.16, -0.05);
    add(roundedBoxGeo(0.045, 0.05, 1.85, 0.02, 0.01), DARK_PLASTIC, side * (shellW / 2 + 0.012), belt - 0.2, -0.05);
  }

  // Greenhouse glass + roof.
  const roofFront = cf - 0.47, roofRear = cr + 0.1;
  add(profileGeo([[cf - 0.01, belt + 0.015], [roofFront, roofY - 0.055], [roofRear, roofY - 0.012], [cr - 0.02, belt + 0.025]], roofW, 0.03), mats.glass, 0, 0, 0);
  add(roundedBoxGeo(roofW + 0.07, 0.075, (roofFront - roofRear) + 0.13, 0.055, 0.02), mats.paint, 0, roofY + 0.035, (roofFront + roofRear) / 2);
  addPillars(ctx, roofFront, roofRear, cf, cr, roofY, belt, roofW, add);
  addDoorDetails(ctx, cf, cr, roofY, belt, bottomY, add);
  addRoofRailTubes(ctx, roofFront, roofRear, roofY, roofW, add);

  // Wheels arches are added generically; add hood crease and fuel flap.
  for (const side of [-1, 1]) add(roundedBoxGeo(0.024, 0.03, 1.25, 0.01, 0.008), mats.trim, side * shellW * 0.28, hoodY + 0.045, halfL - 0.72, { rx: -0.085 });
  add(new THREE.CylinderGeometry(0.085, 0.085, 0.025, 14), CHROME_MAT, shellW / 2 + 0.03, belt - 0.23, -halfL + 0.62, { rz: Math.PI / 2 });
  addTube(chassis, [shellW * 0.36, hoodY + 0.03, cf + 0.5], [shellW * 0.36, hoodY + 0.72, cf + 3.3], 0.012, DARK_PLASTIC, 5);

  // Front fascia.
  const zF = halfL + 0.055, gy = belt - 0.26;
  add(roundedBoxGeo(shellW * 0.47, 0.25, 0.06, 0.035, 0.02), DARK_PLASTIC, 0, gy, zF);
  for (let k = 0; k < 4; k++) add(new THREE.BoxGeometry(shellW * 0.42, 0.024, 0.022), CHROME_MAT, 0, gy - 0.08 + k * 0.053, zF + 0.035);
  add(new THREE.BoxGeometry(0.12, 0.055, 0.035), CHROME_MAT, 0, gy, zF + 0.045);
  for (const side of [-1, 1]) {
    add(roundedBoxGeo(0.29, 0.18, 0.075, 0.045, 0.025), DARK_PLASTIC, side * shellW * 0.345, belt - 0.24, zF - 0.015);
    add(roundedBoxGeo(0.225, 0.115, 0.035, 0.03, 0.015), mats.head, side * shellW * 0.345, belt - 0.24, zF + 0.038);
    add(roundedBoxGeo(0.07, 0.075, 0.03, 0.025, 0.012), mats.aux, side * shellW * 0.46, belt - 0.38, zF + 0.01);
    // Tail lights.
    add(roundedBoxGeo(0.11, 0.26, 0.06, 0.035, 0.02), mats.tail, side * (shellW / 2 - 0.12), belt - 0.1, -halfL - 0.01);
    add(roundedBoxGeo(0.115, 0.06, 0.065, 0.022, 0.015), mats.reverse, side * (shellW / 2 - 0.12), belt - 0.29, -halfL - 0.01);
  }
  // Rear door handle strip & exhaust.
  add(roundedBoxGeo(0.34, 0.045, 0.04, 0.02, 0.012), mats.trim, 0, belt - 0.2, -halfL - 0.03);
  add(new THREE.BoxGeometry(0.32, 0.13, 0.02), CHROME_MAT, 0, bottomY + 0.22, -halfL - 0.03);
  addTube(chassis, [-shellW * 0.3, bottomY - 0.03, -halfL + 0.06], [-shellW * 0.3, bottomY - 0.02, -halfL - 0.14], 0.045, TUBE_DARK, 8);

  return {
    ...anchors, roofY, roofFrontZ: roofFront, roofRearZ: roofRear, roofW, cabinFrontZ: cf, cabinRearZ: cr,
    belt, bottomY, spareY: belt + 0.05, spareZ: -halfL - 0.17, spareRotY: Math.PI / 2,
    cargoType: 'roof', cargoY: roofY + 0.19, cargoZ: (roofFront + roofRear) / 2, hasCabin: true,
  };
}

/* ================================================================== */
/* 2. Pickup                                                          */
/* ================================================================== */
function buildPickup(ctx, anchors) {
  const { chassis, mats, halfL, bodyW, shellW, roofW, bottomY, m, add } = ctx;
  const belt = m.beltline, hoodY = m.hoodY, roofY = m.roofY, cf = m.cabinFrontZ, cr = m.cabinRearZ;
  const cabRear = cr - 0.15;

  add(profileGeo([
    [cabRear, bottomY + 0.06], [halfL - 0.17, bottomY], [halfL - 0.02, bottomY + 0.3],
    [halfL, belt - 0.3], [halfL - 0.07, hoodY - 0.05], [halfL - 0.34, hoodY + 0.01],
    [cf + 0.1, hoodY + 0.06], [cf, belt + 0.02], [cr + 0.02, belt + 0.02], [cabRear, belt - 0.02],
  ], shellW, 0.045), mats.paint, 0, 0, 0);

  // Greenhouse.
  const roofFront = cf - 0.4, roofRear = cr + 0.07;
  add(profileGeo([[cf - 0.01, belt + 0.015], [roofFront, roofY - 0.055], [roofRear, roofY - 0.012], [cr, belt + 0.025]], roofW, 0.03), mats.glass, 0, 0, 0);
  add(roundedBoxGeo(roofW + 0.07, 0.075, (roofFront - roofRear) + 0.12, 0.055, 0.02), mats.paint, 0, roofY + 0.035, (roofFront + roofRear) / 2);
  addPillars(ctx, roofFront, roofRear, cf, cr, roofY, belt, roofW, add);
  addDoorDetails(ctx, cf, cr, roofY, belt, bottomY, add);
  addRoofRailTubes(ctx, roofFront, roofRear, roofY, roofW, add);

  // Cargo bed.
  const bedRear = -halfL + 0.06, bedFront = cabRear - 0.05, centerZ = (bedFront + bedRear) / 2;
  const bedLen = bedFront - bedRear, bedTop = belt + 0.15, bedFloorY = belt - 0.02;
  add(roundedBoxGeo(shellW - 0.04, 0.11, bedLen - 0.04, 0.04, 0.02), DARK_PLASTIC, 0, bedFloorY - 0.035, centerZ);
  for (const side of [-1, 1]) {
    add(roundedBoxGeo(0.09, bedTop - bottomY - 0.06, bedLen, 0.045, 0.022), mats.paint, side * (shellW / 2 - 0.045), (bedTop + bottomY + 0.08) / 2, centerZ);
    add(roundedBoxGeo(0.115, 0.04, bedLen + 0.02, 0.022, 0.012), DARK_PLASTIC, side * (shellW / 2 - 0.04), bedTop + 0.02, centerZ);
    add(roundedBoxGeo(0.26, 0.33, 0.92, 0.06, 0.03), DARK_PLASTIC, side * (shellW / 2 - 0.21), bedFloorY + 0.15, ctx.def.wheels.axleZ[0]);
    add(roundedBoxGeo(0.1, 0.31, 0.065, 0.035, 0.02), mats.tail, side * (shellW / 2 - 0.085), bedTop - 0.19, bedRear - 0.035);
    add(roundedBoxGeo(0.09, 0.055, 0.07, 0.022, 0.015), mats.reverse, side * (shellW / 2 - 0.085), bedTop - 0.38, bedRear - 0.035);
    // Tie-down hooks along the bed rail.
    for (const dz of [-0.35, 0.1]) add(new THREE.TorusGeometry(0.035, 0.012, 5, 10), CHROME_MAT, side * (shellW / 2 + 0.025), bedTop - 0.12, centerZ + dz, { ry: Math.PI / 2 });
  }
  add(roundedBoxGeo(shellW - 0.02, bedTop - bottomY - 0.06, 0.085, 0.045, 0.022), mats.paint, 0, (bedTop + bottomY + 0.08) / 2, bedRear);
  add(new THREE.BoxGeometry(shellW * 0.45, 0.045, 0.14), CHROME_MAT, 0, bedTop - 0.09, bedRear - 0.055);
  add(roundedBoxGeo(shellW - 0.06, 0.52, 0.08, 0.04, 0.02), mats.paint, 0, bedTop - 0.25, bedFront + 0.015);
  add(roundedBoxGeo(shellW - 0.18, 0.06, 0.1, 0.025, 0.012), mats.trim, 0, bedTop + 0.025, bedFront + 0.015);

  // Front fascia.
  const zF = halfL + 0.055, gy = belt - 0.27;
  add(roundedBoxGeo(shellW * 0.54, 0.31, 0.065, 0.04, 0.022), DARK_PLASTIC, 0, gy, zF);
  for (let k = 0; k < 4; k++) add(new THREE.BoxGeometry(shellW * 0.48, 0.03, 0.026), CHROME_MAT, 0, gy - 0.1 + k * 0.066, zF + 0.04);
  add(new THREE.BoxGeometry(0.17, 0.075, 0.035), mats.trim, 0, gy, zF + 0.05);
  for (const side of [-1, 1]) {
    add(roundedBoxGeo(0.3, 0.22, 0.08, 0.045, 0.025), DARK_PLASTIC, side * shellW * 0.385, belt - 0.23, zF - 0.015);
    add(roundedBoxGeo(0.225, 0.125, 0.035, 0.03, 0.015), mats.head, side * shellW * 0.385, belt - 0.24, zF + 0.042);
    add(roundedBoxGeo(0.07, 0.08, 0.03, 0.025, 0.012), mats.aux, side * shellW * 0.31, bottomY + 0.38, zF + 0.015);
  }
  add(roundedBoxGeo(shellW * 0.5, 0.055, 1.0, 0.035, 0.025), mats.trim, 0, hoodY + 0.055, cf + 0.78, { rx: -0.05 });
  addTube(chassis, [-shellW * 0.32, bottomY - 0.03, -halfL + 0.1], [-shellW * 0.32, bottomY - 0.02, -halfL - 0.2], 0.05, CHROME_MAT, 8);
  for (const side of [-1, 1]) add(roundedBoxGeo(0.025, 0.032, 1.5, 0.01, 0.008), mats.trim, side * shellW * 0.28, hoodY + 0.045, halfL - 0.76, { rx: -0.08 });

  return {
    ...anchors, roofY, roofFrontZ: roofFront, roofRearZ: roofRear, roofW, cabinFrontZ: cf, cabinRearZ: cr,
    belt, bottomY, spareY: bottomY + 0.64, spareZ: bedRear - 0.17, spareRotY: Math.PI / 2,
    cargoType: 'bed', cargoY: bedFloorY + 0.01, cargoZ: centerZ, bedFloorY, bedTop, bedFront, bedRear, hasCabin: true,
  };
}

/* ================================================================== */
/* 3. Heavy off-road truck (6x6)                                      */
/* ================================================================== */
function buildHeavy(ctx, anchors) {
  const { chassis, mats, halfL, bodyW, shellW, bottomY, m, add, R, bodyRise, track, W } = ctx;
  const belt = m.beltline, roofY = m.roofY, cf = m.cabinFrontZ, cr = m.cabinRearZ;
  const roofW = bodyW * 0.87;

  // Ladder frame.
  for (const side of [-1, 1]) add(new THREE.BoxGeometry(0.15, 0.22, 2 * halfL + 0.05), TUBE_DARK, side * 0.52, 0.68, 0);
  for (const z of [-3.0, -2.0, -0.8, 0.35, 1.2, 2.2, 2.95]) add(new THREE.BoxGeometry(1.18, 0.13, 0.15), TUBE_DARK, 0, 0.68, z);

  // Cab + long bonnet lower shell.
  add(profileGeo([
    [0.01, bottomY + 0.1], [halfL - 0.2, bottomY], [halfL, bottomY + 0.36], [halfL, belt - 0.02],
    [halfL - 0.1, belt + 0.035], [cf + 0.07, belt + 0.045], [cf, belt + 0.035], [0.01, belt + 0.03],
  ], shellW, 0.05), mats.paint, 0, 0, 0);
  // Bonnet hump + vents.
  add(roundedBoxGeo(shellW * 0.58, 0.075, 1.55, 0.06, 0.03), mats.paint, 0, belt + 0.075, 2.48);
  add(roundedBoxGeo(0.62, 0.035, 0.28, 0.02, 0.012), DARK_PLASTIC, 0, belt + 0.12, 2.68);
  for (const side of [-1, 1]) {
    for (let k = 0; k < 4; k++) add(new THREE.BoxGeometry(0.05, 0.025, 0.26), mats.trim, side * (shellW * 0.31), belt + 0.035, 2.25 + k * 0.24);
    add(roundedBoxGeo(0.11, 0.24, 1.25, 0.04, 0.02), mats.trim, side * (shellW / 2 + 0.005), belt - 0.25, 2.25);
  }

  // Greenhouse.
  const roofFront = cf - 0.13, roofRear = cr + 0.13;
  add(profileGeo([[cf + 0.01, belt + 0.035], [roofFront, roofY - 0.08], [roofRear, roofY - 0.015], [cr + 0.015, belt + 0.035]], roofW, 0.035), mats.glass, 0, 0, 0);
  add(roundedBoxGeo(roofW + 0.08, 0.09, (roofFront - roofRear) + 0.18, 0.055, 0.025), mats.paint, 0, roofY + 0.035, (roofFront + roofRear) / 2);
  add(roundedBoxGeo(roofW + 0.12, 0.065, 0.34, 0.035, 0.02), DARK_PLASTIC, 0, roofY + 0.02, roofFront + 0.18);
  addPillars(ctx, roofFront, roofRear, cf, cr, roofY, belt + 0.02, roofW, add, 0.056);
  addDoorDetails(ctx, cf, cr, roofY, belt, bottomY + 0.12, add);

  // Big truck mirrors.
  for (const side of [-1, 1]) {
    addTube(chassis, [side * (shellW / 2 + 0.02), belt + 0.2, cf - 0.06], [side * (shellW / 2 + 0.27), belt + 0.45, cf - 0.02], 0.028, TUBE_DARK, 6);
    addTube(chassis, [side * (shellW / 2 + 0.02), belt + 0.02, cf - 0.06], [side * (shellW / 2 + 0.27), belt + 0.14, cf - 0.02], 0.028, TUBE_DARK, 6);
    add(roundedBoxGeo(0.2, 0.42, 0.1, 0.05, 0.025), mats.trim, side * (shellW / 2 + 0.29), belt + 0.31, cf - 0.02);
    add(new THREE.BoxGeometry(0.15, 0.32, 0.02), CHROME_MAT, side * (shellW / 2 + 0.29), belt + 0.31, cf - 0.075);
  }

  // Roof marker lamps.
  for (const x of [-0.32, -0.11, 0.11, 0.32]) add(new THREE.BoxGeometry(0.085, 0.045, 0.07), mats.aux, x, roofY + 0.11, roofFront + 0.04);

  // Front fascia.
  const zF = halfL + 0.055, gy = belt - 0.38;
  add(roundedBoxGeo(1.42, 0.56, 0.08, 0.05, 0.025), DARK_PLASTIC, 0, gy + 0.06, zF);
  for (let k = 0; k < 6; k++) add(new THREE.BoxGeometry(1.2, 0.036, 0.035), CHROME_MAT, 0, gy - 0.16 + k * 0.085, zF + 0.055);
  for (const x of [-0.44, 0, 0.44]) addTube(chassis, [x, gy - 0.2, zF + 0.075], [x, gy + 0.34, zF + 0.075], 0.03, TUBE_DARK, 6);
  add(new THREE.BoxGeometry(0.36, 0.1, 0.045), mats.paint, 0, belt - 0.1, zF + 0.07);
  for (const side of [-1, 1]) {
    add(new THREE.CylinderGeometry(0.155, 0.155, 0.075, 18), DARK_PLASTIC, side * 0.9, belt - 0.29, zF + 0.005, { rx: Math.PI / 2 });
    add(new THREE.CylinderGeometry(0.118, 0.118, 0.036, 18), mats.head, side * 0.9, belt - 0.29, zF + 0.055, { rx: Math.PI / 2 });
    add(new THREE.CylinderGeometry(0.14, 0.14, 0.025, 16), CHROME_MAT, side * 0.9, belt - 0.29, zF + 0.075, { rx: Math.PI / 2 });
    add(roundedBoxGeo(0.11, 0.065, 0.035, 0.02, 0.012), mats.aux, side * (shellW / 2 - 0.16), belt - 0.2, zF + 0.02);
    // Front bumper corner steps.
    add(new THREE.BoxGeometry(0.42, 0.42, 2.0), mats.trim, side * (shellW / 2 - 0.02), bottomY + 0.35, 0.85);
    // Under-cab side lockers and alloy tank.
    add(roundedBoxGeo(0.14, 0.48, 0.75, 0.04, 0.02), mats.trim, side * (shellW / 2 + 0.035), 0.95, 0.42);
    add(new THREE.BoxGeometry(0.025, 0.035, 0.28), CHROME_MAT, side * (shellW / 2 + 0.11), 1.02, 0.42);
  }
  // Exhaust stack + air cleaner behind cab.
  const ex = -(shellW / 2 + 0.02), exZ = cr + 0.03;
  addTube(chassis, [ex, 0.85, exZ], [ex, roofY + 0.55, exZ], 0.065, TUBE_DARK, 10);
  addTube(chassis, [ex, 1.25, exZ], [ex, roofY + 0.05, exZ], 0.09, TUBE_GALV, 10);
  addTube(chassis, [ex, roofY + 0.55, exZ], [ex - 0.02, roofY + 0.72, exZ - 0.14], 0.065, TUBE_DARK, 10);
  const ax = shellW / 2 + 0.02;
  addTube(chassis, [ax, 0.9, exZ], [ax, belt + 0.5, exZ], 0.085, TUBE_DARK, 10);
  add(new THREE.CylinderGeometry(0.13, 0.11, 0.16, 12), DARK_PLASTIC, ax, belt + 0.56, exZ);
  if (ctx.R !== undefined) {
    // fuel tank on the right.
    add(new THREE.CylinderGeometry(0.24, 0.24, 0.9, 14), CHROME_MAT, -(shellW / 2 + 0.02), 0.74, 0.88, { rx: Math.PI / 2 });
    add(new THREE.BoxGeometry(0.05, 0.06, 0.82), TUBE_DARK, -(shellW / 2 + 0.24), 0.74, 0.88);
  }

  // Cargo bed.
  const bedRear = -halfL + 0.09, bedFront = cr - 0.03, centerZ = (bedFront + bedRear) / 2, bedLen = bedFront - bedRear;
  const deckCenterY = 1.14, deckTopY = 1.24, sideTopY = 1.95;
  add(roundedBoxGeo(bodyW * 0.98, 0.2, bedLen, 0.045, 0.025), mats.trim, 0, deckCenterY, centerZ);
  add(roundedBoxGeo(shellW * 0.92, 0.045, bedLen - 0.12, 0.025, 0.015), DARK_PLASTIC, 0, deckTopY + 0.01, centerZ);
  for (let k = 0; k < 9; k++) add(new THREE.BoxGeometry(shellW * 0.94, 0.015, 0.055), TUBE_GALV, 0, deckTopY + 0.045, bedRear + 0.28 + k * (bedLen - 0.56) / 8);
  for (const side of [-1, 1]) {
    add(roundedBoxGeo(0.11, sideTopY - deckTopY + 0.08, bedLen, 0.04, 0.022), mats.paint, side * (shellW / 2 - 0.045), (sideTopY + deckTopY) / 2 - 0.02, centerZ);
    add(roundedBoxGeo(0.14, 0.05, bedLen + 0.03, 0.025, 0.014), DARK_PLASTIC, side * (shellW / 2 - 0.04), sideTopY + 0.025, centerZ);
    // Tool lockers between axles.
    add(roundedBoxGeo(0.18, 0.42, 0.62, 0.045, 0.02), mats.trim, side * (track / 2 + 0.03), 0.92, -0.58);
    add(new THREE.BoxGeometry(0.025, 0.035, 0.26), CHROME_MAT, side * (track / 2 + 0.125), 0.96, -0.58);
    // Rear wheel guards.
    add(new THREE.BoxGeometry(W + 0.22, 0.06, 2.65), DARK_PLASTIC, side * (track / 2 + 0.02), 1.07, -1.8);
    add(roundedBoxGeo(0.13, 0.25, 0.055, 0.03, 0.02), mats.tail, side * (shellW / 2 - 0.13), 1.08, bedRear - 0.035);
    add(roundedBoxGeo(0.1, 0.065, 0.06, 0.022, 0.014), mats.reverse, side * (shellW / 2 - 0.13), 0.9, bedRear - 0.035);
    // Mud flaps.
    add(new THREE.BoxGeometry(W + 0.08, 0.55, 0.035), RUBBER, side * track / 2, 0.34 - bodyRise, ctx.def.wheels.axleZ[0] - R - 0.16);
    add(new THREE.BoxGeometry(W + 0.08, 0.48, 0.035), RUBBER, side * track / 2, 0.38 - bodyRise, ctx.def.wheels.axleZ[1] - R - 0.16);
  }
  add(roundedBoxGeo(shellW - 0.02, sideTopY - deckTopY + 0.08, 0.1, 0.04, 0.022), mats.paint, 0, (sideTopY + deckTopY) / 2 - 0.02, bedRear);
  add(roundedBoxGeo(shellW - 0.04, 0.64, 0.09, 0.04, 0.022), mats.paint, 0, deckTopY + 0.31, bedFront + 0.02);
  add(new THREE.BoxGeometry(shellW * 0.5, 0.05, 0.16), CHROME_MAT, 0, sideTopY - 0.13, bedRear - 0.06);
  // Rear mud guard top platform / catwalk.
  add(roundedBoxGeo(shellW + 0.05, 0.06, 0.32, 0.03, 0.015), DARK_PLASTIC, 0, 1.02, bedRear - 0.02);

  // Side steps under the cab.
  for (const side of [-1, 1]) {
    for (const z of [cf - 0.22, cf - 0.62]) {
      add(roundedBoxGeo(0.28, 0.055, 0.34, 0.03, 0.015), TUBE_GALV, side * (shellW / 2 + 0.2), bottomY - 0.02, z);
      addTube(chassis, [side * (shellW / 2 - 0.03), bottomY + 0.12, z], [side * (shellW / 2 + 0.2), bottomY - 0.02, z], 0.03, TUBE_DARK, 6);
    }
  }

  return {
    ...anchors, roofY, roofFrontZ: roofFront, roofRearZ: roofRear, roofW, cabinFrontZ: cf, cabinRearZ: cr,
    belt, bottomY, spareY: 1.68, spareZ: bedRear - 0.18, spareRotY: Math.PI / 2, spareMaxRadius: 0.9,
    cargoType: 'bed', cargoY: deckTopY + 0.05, cargoZ: centerZ + 0.1, bedFloorY: deckTopY + 0.05, bedTop: sideTopY,
    bedFront, bedRear, hasCabin: true, flareTube: 0.09, flareArc: Math.PI * 1.02,
  };
}

/* ================================================================== */
/* 4. Rock crawler                                                    */
/* ================================================================== */
function buildCrawler(ctx, anchors) {
  const { chassis, mats, halfL, bodyW, shellW, bottomY, m, add, R, bodyRise, track, W, wheelDefs = [] } = ctx;
  const belt = m.beltline, roofY = m.roofY, hoodY = m.hoodY, cf = m.cabinFrontZ, cr = m.cabinRearZ;
  const roofW = 1.06;

  // Belly pan + frame rails.
  add(roundedBoxGeo(0.95, 0.15, 3.35, 0.06, 0.03), TUBE_DARK, 0, 0.6, 0.05);
  for (const side of [-1, 1]) add(new THREE.BoxGeometry(0.085, 0.13, 3.2), TUBE_DARK, side * 0.48, 0.74, 0.02);
  // Hull tub panels.
  add(profileGeo([[-1.55, 0.66], [1.55, 0.62], [1.72, 0.84], [1.55, 0.99], [0.62, 1.0], [-1.35, 1.0], [-1.62, 0.84]], 1.3, 0.04), mats.paint, 0, 0, 0);
  for (const side of [-1, 1]) {
    add(roundedBoxGeo(0.055, 0.32, 1.05, 0.03, 0.018), mats.paint, side * 0.655, 0.8, 0.82);
    add(roundedBoxGeo(0.04, 0.22, 0.58, 0.025, 0.015), mats.trim, side * 0.66, 0.83, -0.88);
    add(new THREE.BoxGeometry(0.03, 0.045, 0.3), mats.accent, side * 0.666, 0.86, 0.34);
  }

  // Hood + vents + front grille.
  add(roundedBoxGeo(1.1, 0.06, 1.02, 0.04, 0.022), mats.paint, 0, 1.0, 1.12, { rx: -0.025 });
  for (const x of [-0.25, 0.25]) add(roundedBoxGeo(0.22, 0.022, 0.4, 0.02, 0.01), DARK_PLASTIC, x, 1.033, 1.2);
  add(roundedBoxGeo(1.02, 0.3, 0.07, 0.035, 0.02), DARK_PLASTIC, 0, 0.86, 1.69);
  for (let k = 0; k < 3; k++) add(new THREE.BoxGeometry(0.88, 0.028, 0.035), TUBE_GALV, 0, 0.78 + k * 0.07, 1.735);
  for (const side of [-1, 1]) {
    add(new THREE.CylinderGeometry(0.115, 0.115, 0.055, 16), DARK_PLASTIC, side * 0.35, 0.92, 1.715, { rx: Math.PI / 2 });
    add(new THREE.CylinderGeometry(0.086, 0.086, 0.032, 16), mats.head, side * 0.35, 0.92, 1.752, { rx: Math.PI / 2 });
    add(new THREE.CylinderGeometry(0.105, 0.105, 0.022, 16), CHROME_MAT, side * 0.35, 0.92, 1.77, { rx: Math.PI / 2 });
  }

  // Rear engine + accessories.
  add(roundedBoxGeo(0.72, 0.44, 0.64, 0.06, 0.03), TUBE_DARK, 0, 0.9, -1.12);
  add(roundedBoxGeo(0.54, 0.1, 0.52, 0.04, 0.02), mats.trim, 0, 1.14, -1.12);
  for (let k = 0; k < 3; k++) add(new THREE.CylinderGeometry(0.035, 0.035, 0.04, 10), CHROME_MAT, -0.15 + k * 0.15, 1.205, -1.12);
  add(new THREE.CylinderGeometry(0.16, 0.16, 0.17, 16), CHROME_MAT, 0, 1.3, -1.05);
  add(new THREE.CylinderGeometry(0.18, 0.18, 0.03, 16), mats.trim, 0, 1.31, -1.05);
  add(roundedBoxGeo(0.9, 0.48, 0.09, 0.035, 0.02), TUBE_DARK, 0, 0.96, -1.56);
  for (const side of [-1, 1]) {
    addTube(chassis, [side * 0.22, 1.04, -1.3], [side * 0.42, 1.12, -1.58], 0.055, TUBE_GALV, 8);
    addTube(chassis, [side * 0.42, 1.12, -1.58], [side * 0.46, 0.76, -1.66], 0.055, TUBE_GALV, 8);
    // Coilover reservoirs.
    add(new THREE.CylinderGeometry(0.045, 0.045, 0.34, 10), TUBE_GALV, side * 0.62, 1.22, -0.78, { rx: 0.5 });
  }
  // Fuel cell + rear winch fairlead/bumper bar.
  add(roundedBoxGeo(0.72, 0.28, 0.34, 0.045, 0.02), mats.trim, 0, 0.78, -1.56);
  add(new THREE.CylinderGeometry(0.055, 0.055, 0.04, 12), CHROME_MAT, 0.2, 0.93, -1.56);
  addTube(chassis, [-0.76, 0.68, -1.74], [0.76, 0.68, -1.74], 0.05, TUBE_DARK, 8);
  for (const side of [-1, 1]) addTube(chassis, [side * 0.48, 0.68, -1.3], [side * 0.76, 0.68, -1.74], 0.045, TUBE_DARK, 8);

  // Seats + floor.
  add(roundedBoxGeo(1.12, 0.06, 1.45, 0.03, 0.015), INTERIOR_DARK, 0, 0.86, -0.08);

  // Roll cage (painted main tubes, dark braces).
  const cage = (a, b, r = 0.044, mat = mats.paint) => addTube(chassis, a, b, r, mat, 8);
  for (const side of [-1, 1]) {
    cage([side * 0.58, 0.98, 0.58], [side * 0.5, roofY, 0.28], 0.048);
    cage([side * 0.5, roofY, 0.28], [side * 0.5, roofY, -0.82], 0.046);
    cage([side * 0.5, roofY, -0.82], [side * 0.57, 0.98, -1.28], 0.048);
    cage([side * 0.5, roofY, -0.82], [side * 0.57, 0.96, -1.62], 0.036, TUBE_DARK);
    cage([side * 0.58, 1.04, 0.5], [side * 0.58, 1.04, -1.0], 0.04);
    cage([side * 0.58, 1.04, 0.5], [side * 0.52, roofY - 0.12, -0.25], 0.035, TUBE_DARK);
    cage([side * 0.58, 1.04, -0.98], [side * 0.5, roofY - 0.1, -0.62], 0.035, TUBE_DARK);
  }
  cage([-0.5, roofY, 0.28], [0.5, roofY, 0.28], 0.046);
  cage([-0.5, roofY, -0.12], [0.5, roofY, -0.12], 0.04);
  cage([-0.5, roofY, -0.52], [0.5, roofY, -0.52], 0.04);
  cage([-0.5, roofY, -0.82], [0.5, roofY, -0.82], 0.046);
  cage([-0.58, 1.04, 0.55], [0.58, 1.04, 0.55], 0.04);
  cage([-0.57, 1.0, -1.26], [0.57, 1.0, -1.26], 0.04);
  cage([-0.57, 0.96, -1.6], [0.57, 0.96, -1.6], 0.036, TUBE_DARK);
  // Roof skin.
  add(roundedBoxGeo(1.06, 0.045, 0.78, 0.05, 0.022), mats.paint, 0, roofY + 0.065, -0.24);
  for (let k = 0; k < 5; k++) add(new THREE.BoxGeometry(0.8, 0.018, 0.045), TUBE_DARK, 0, roofY + 0.095, -0.48 + k * 0.14);

  // Visible suspension links + coilovers (static approximation aligned to stock wheels).
  const wy = R - bodyRise;
  for (const side of [-1, 1]) {
    for (const az of ctx.def.wheels.axleZ) {
      const hubX = side * track / 2;
      addTube(chassis, [side * 0.44, 0.72, az + 0.36], [hubX, wy - 0.1, az], 0.036, TUBE_DARK, 7);
      addTube(chassis, [side * 0.44, 0.72, az - 0.36], [hubX, wy - 0.1, az], 0.036, TUBE_DARK, 7);
      addTube(chassis, [side * 0.48, 1.02, az - 0.08], [hubX - side * 0.12, wy + R * 0.35, az], 0.05, TUBE_GALV, 8);
    }
  }

  // Rear tail lamps on cage.
  for (const side of [-1, 1]) {
    add(new THREE.BoxGeometry(0.12, 0.07, 0.035), mats.tail, side * 0.66, 0.94, -1.74);
  }

  return {
    ...anchors, roofY, roofFrontZ: 0.27, roofRearZ: -0.82, roofW, cabinFrontZ: cf, cabinRearZ: cr,
    belt, bottomY, spareY: 1.38, spareZ: -1.86, spareRotY: Math.PI / 2,
    cargoType: 'roof', cargoY: roofY + 0.22, cargoZ: -0.25, hasCabin: false, openDash: true,
    flareTube: 0.062, flareArc: Math.PI * 0.78, flareOffset: R * 0.15,
  };
}

/* ================================================================== */
/* 5. Rally raid                                                      */
/* ================================================================== */
function buildRally(ctx, anchors) {
  const { chassis, mats, halfL, bodyW, shellW, roofW, bottomY, m, add } = ctx;
  const belt = m.beltline, hoodY = m.hoodY, roofY = m.roofY, cf = m.cabinFrontZ, cr = m.cabinRearZ;
  const roofFront = cf - 0.46, roofRear = cr + 0.02, rearGlassBase = cr - 0.44;

  add(profileGeo([
    [-halfL + 0.05, bottomY + 0.05], [halfL - 0.18, bottomY], [halfL - 0.02, bottomY + 0.28],
    [halfL, belt - 0.26], [halfL - 0.08, hoodY - 0.05], [halfL - 0.36, hoodY + 0.015],
    [cf + 0.12, hoodY + 0.07], [cf, belt + 0.02], [rearGlassBase, belt + 0.025], [-halfL + 0.07, belt - 0.03],
    [-halfL + 0.02, bottomY + 0.31],
  ], shellW, 0.045), mats.paint, 0, 0, 0);

  add(profileGeo([[cf - 0.01, belt + 0.015], [roofFront, roofY - 0.045], [roofRear, roofY - 0.01], [rearGlassBase + 0.02, belt + 0.03]], roofW, 0.03), mats.glass, 0, 0, 0);
  add(roundedBoxGeo(roofW + 0.06, 0.07, (roofFront - roofRear) + 0.14, 0.05, 0.02), mats.paint, 0, roofY + 0.033, (roofFront + roofRear) / 2);
  addPillars(ctx, roofFront, roofRear, cf, rearGlassBase + 0.02, roofY, belt, roofW, add);
  addDoorDetails(ctx, cf, cr, roofY, belt, bottomY, add);

  // Livery stripes (hood, roof, flanks).
  for (const side of [-1, 1]) {
    add(roundedBoxGeo(0.17, 0.022, 1.05, 0.012, 0.008), mats.accent, side * 0.17, hoodY + 0.05, cf + 0.72, { rx: 0.095 });
    add(roundedBoxGeo(0.15, 0.018, (roofFront - roofRear) * 0.72, 0.01, 0.006), mats.accent, side * 0.17, roofY + 0.078, (roofFront + roofRear) / 2 - 0.03);
    add(roundedBoxGeo(0.03, 0.12, 2.3, 0.015, 0.01), mats.accent, side * (shellW / 2 + 0.014), belt - 0.21, 0.0);
    add(roundedBoxGeo(0.04, 0.035, 1.2, 0.015, 0.01), mats.trim, side * (shellW / 2 + 0.016), belt - 0.29, 0.0);
  }

  // Rear wing + roof scoop.
  for (const side of [-1, 1]) {
    add(new THREE.BoxGeometry(0.055, 0.2, 0.2), TUBE_DARK, side * (roofW * 0.34), roofY + 0.11, roofRear - 0.15);
    add(new THREE.BoxGeometry(0.035, 0.22, 0.46), TUBE_DARK, side * (roofW / 2 + 0.08), roofY + 0.24, roofRear - 0.24);
  }
  add(roundedBoxGeo(roofW + 0.24, 0.055, 0.38, 0.035, 0.018), mats.trim, 0, roofY + 0.24, roofRear - 0.24, { rx: 0.09 });
  add(roundedBoxGeo(0.36, 0.12, 0.46, 0.045, 0.02), DARK_PLASTIC, 0, roofY + 0.1, roofFront - 0.36);
  add(new THREE.BoxGeometry(0.24, 0.035, 0.08), DARK_PLASTIC, 0, roofY + 0.13, roofFront - 0.155);

  // Rear diffuser / vents on the fastback deck.
  add(roundedBoxGeo(shellW * 0.7, 0.035, 0.36, 0.025, 0.012), DARK_PLASTIC, 0, belt + 0.015, rearGlassBase - 0.42);

  // Front fascia.
  const zF = halfL + 0.055, gy = belt - 0.26;
  add(roundedBoxGeo(shellW * 0.5, 0.24, 0.06, 0.04, 0.02), DARK_PLASTIC, 0, gy, zF);
  for (let k = 0; k < 3; k++) add(new THREE.BoxGeometry(shellW * 0.44, 0.03, 0.03), TUBE_GALV, 0, gy - 0.06 + k * 0.06, zF + 0.04);
  for (const side of [-1, 1]) {
    add(roundedBoxGeo(0.34, 0.15, 0.085, 0.045, 0.025), DARK_PLASTIC, side * shellW * 0.35, belt - 0.22, zF - 0.01);
    add(roundedBoxGeo(0.25, 0.085, 0.035, 0.03, 0.015), mats.head, side * shellW * 0.35, belt - 0.22, zF + 0.04);
    add(roundedBoxGeo(0.07, 0.085, 0.03, 0.025, 0.012), mats.aux, side * shellW * 0.455, bottomY + 0.38, zF + 0.015);
    add(roundedBoxGeo(0.13, 0.13, 0.06, 0.035, 0.02), mats.tail, side * (shellW / 2 - 0.14), belt - 0.03, -halfL - 0.012);
    add(roundedBoxGeo(0.11, 0.055, 0.065, 0.02, 0.012), mats.reverse, side * (shellW / 2 - 0.14), belt - 0.16, -halfL - 0.012);
    // Bonnet vents.
    add(roundedBoxGeo(0.2, 0.022, 0.46, 0.025, 0.012), DARK_PLASTIC, side * shellW * 0.29, hoodY + 0.055, halfL - 0.86, { rx: 0.07 });
    // Mud flaps.
    add(new THREE.BoxGeometry(0.36, 0.34, 0.03), RUBBER, side * ctx.track / 2, 0.38 + (ctx.R - 0.48) - ctx.bodyRise, ctx.def.wheels.axleZ[0] - ctx.R - 0.12);
    add(new THREE.BoxGeometry(0.36, 0.34, 0.03), RUBBER, side * ctx.track / 2, 0.38 + (ctx.R - 0.48) - ctx.bodyRise, ctx.def.wheels.axleZ[1] - ctx.R - 0.12);
  }
  // Twin exhaust.
  for (const side of [-1, 1]) addTube(chassis, [side * 0.28, bottomY, -halfL + 0.1], [side * 0.3, bottomY + 0.02, -halfL - 0.18], 0.05, CHROME_MAT, 8);

  // Roll hoop behind seats.
  const hoopZ = cr + 0.25;
  for (const side of [-1, 1]) {
    addTube(chassis, [side * (roofW / 2 - 0.08), bottomY + 0.25, hoopZ], [side * (roofW / 2 - 0.12), roofY - 0.2, hoopZ - 0.18], 0.04, TUBE_DARK, 7);
  }
  addTube(chassis, [-(roofW / 2 - 0.12), roofY - 0.2, hoopZ - 0.18], [roofW / 2 - 0.12, roofY - 0.2, hoopZ - 0.18], 0.04, TUBE_DARK, 7);
  addTube(chassis, [-(roofW / 2 - 0.12), belt, hoopZ - 0.18], [roofW / 2 - 0.12, belt, hoopZ - 0.18], 0.035, TUBE_DARK, 7);

  return {
    ...anchors, roofY, roofFrontZ: roofFront, roofRearZ: roofRear, roofW, cabinFrontZ: cf, cabinRearZ: cr,
    belt, bottomY, spareY: belt + 0.1, spareZ: -halfL - 0.16, spareRotY: Math.PI / 2,
    cargoType: 'roof', cargoY: roofY + 0.19, cargoZ: (roofFront + roofRear) / 2, hasCabin: true,
    flareTube: 0.075, flareArc: Math.PI * 1.14,
  };
}

/* ================================================================== */
/* 6. Utility UTV                                                     */
/* ================================================================== */
function buildUtility(ctx, anchors) {
  const { chassis, mats, halfL, bodyW, shellW, bottomY, m, add, R, bodyRise, track, W } = ctx;
  const belt = m.beltline, roofY = m.roofY, hoodY = m.hoodY, cf = m.cabinFrontZ, cr = m.cabinRearZ;
  const roofW = 1.04;

  // Front tub.
  add(profileGeo([
    [-0.62, 0.38], [1.18, 0.36], [1.56, 0.52], [1.66, 0.82], [1.44, 0.97], [0.5, 1.01], [-0.6, 0.98],
  ], 1.22, 0.04), mats.paint, 0, 0, 0);
  add(roundedBoxGeo(1.14, 0.055, 1.0, 0.05, 0.025), mats.paint, 0, 1.005, 1.06, { rx: -0.035 });
  add(roundedBoxGeo(0.34, 0.03, 0.52, 0.025, 0.012), DARK_PLASTIC, 0, 1.035, 1.12, { rx: -0.03 });
  for (const side of [-1, 1]) {
    add(roundedBoxGeo(0.035, 0.2, 0.95, 0.025, 0.012), mats.trim, side * 0.625, 0.7, 0.95);
    addTube(chassis, [side * 0.34, 0.48, 1.35], [side * track / 2, R - bodyRise, ctx.def.wheels.axleZ[1]], 0.036, TUBE_DARK, 7);
    addTube(chassis, [side * 0.34, 0.48, 0.82], [side * track / 2, R - bodyRise, ctx.def.wheels.axleZ[1]], 0.036, TUBE_DARK, 7);
    addTube(chassis, [side * 0.34, 0.5, -0.72], [side * track / 2, R - bodyRise, ctx.def.wheels.axleZ[0]], 0.036, TUBE_DARK, 7);
    addTube(chassis, [side * 0.34, 0.5, -1.32], [side * track / 2, R - bodyRise, ctx.def.wheels.axleZ[0]], 0.036, TUBE_DARK, 7);
  }
  // Diffs + half shafts.
  for (const az of ctx.def.wheels.axleZ) {
    add(new THREE.SphereGeometry(0.13, 10, 8), TUBE_GALV, 0, R - bodyRise, az);
    addTube(chassis, [-track / 2 + 0.1, R - bodyRise, az], [track / 2 - 0.1, R - bodyRise, az], 0.032, TUBE_DARK, 7);
  }

  // Cargo bed.
  const bedRear = -halfL + 0.03, bedFront = -0.6, centerZ = (bedRear + bedFront) / 2, bedLen = bedFront - bedRear;
  add(roundedBoxGeo(1.36, 0.1, bedLen, 0.04, 0.02), DARK_PLASTIC, 0, 0.82, centerZ);
  for (const side of [-1, 1]) {
    add(roundedBoxGeo(0.075, 0.36, bedLen, 0.04, 0.02), mats.paint, side * 0.675, 1.0, centerZ);
    add(roundedBoxGeo(0.095, 0.035, bedLen + 0.01, 0.02, 0.012), DARK_PLASTIC, side * 0.675, 1.19, centerZ);
    add(roundedBoxGeo(0.085, 0.085, 0.045, 0.03, 0.018), mats.tail, side * 0.6, 1.02, bedRear - 0.045);
  }
  add(roundedBoxGeo(1.36, 0.36, 0.07, 0.04, 0.02), mats.paint, 0, 1.0, bedRear);
  add(new THREE.BoxGeometry(0.44, 0.04, 0.1), CHROME_MAT, 0, 1.13, bedRear - 0.045);
  add(roundedBoxGeo(1.36, 0.44, 0.07, 0.04, 0.02), mats.paint, 0, 1.02, bedFront - 0.015);
  addTube(chassis, [-0.55, 0.62, -1.62], [0.55, 0.62, -1.62], 0.055, TUBE_DARK, 8);
  addTube(chassis, [-0.3, 0.66, -1.2], [-0.36, 0.9, -1.62], 0.045, TUBE_GALV, 8);
  addTube(chassis, [-0.38, 0.92, -1.62], [-0.42, 0.72, -1.7], 0.045, TUBE_GALV, 8);

  // Front fascia.
  const zF = halfL + 0.035, gy = 0.85;
  add(roundedBoxGeo(0.78, 0.2, 0.055, 0.035, 0.02), DARK_PLASTIC, 0, gy, zF);
  for (let k = 0; k < 3; k++) add(new THREE.BoxGeometry(0.66, 0.025, 0.03), TUBE_GALV, 0, gy - 0.055 + k * 0.055, zF + 0.035);
  for (const side of [-1, 1]) {
    add(roundedBoxGeo(0.24, 0.075, 0.04, 0.03, 0.015), DARK_PLASTIC, side * 0.38, gy + 0.045, zF + 0.005);
    add(roundedBoxGeo(0.2, 0.045, 0.03, 0.02, 0.01), mats.head, side * 0.38, gy + 0.045, zF + 0.035);
    add(roundedBoxGeo(0.08, 0.045, 0.03, 0.02, 0.01), mats.aux, side * 0.4, gy - 0.075, zF + 0.035);
  }

  // ROPS cage.
  const cage = (a, b, r = 0.044, mat = mats.paint) => addTube(chassis, a, b, r, mat, 8);
  for (const side of [-1, 1]) {
    cage([side * 0.57, 1.0, 0.47], [side * 0.5, roofY, 0.2], 0.046);
    cage([side * 0.5, roofY, 0.2], [side * 0.5, roofY, -0.66], 0.044);
    cage([side * 0.5, roofY, -0.66], [side * 0.57, 1.0, -0.78], 0.046);
    cage([side * 0.5, roofY, -0.18], [side * 0.58, 1.0, -1.32], 0.038, TUBE_DARK);
    cage([side * 0.58, 1.06, 0.42], [side * 0.58, 1.06, -0.36], 0.038);
    cage([side * 0.58, 1.06, 0.42], [side * 0.55, 1.4, -0.16], 0.034, TUBE_DARK);
  }
  cage([-0.5, roofY, 0.2], [0.5, roofY, 0.2], 0.044);
  cage([-0.5, roofY, -0.2], [0.5, roofY, -0.2], 0.038);
  cage([-0.5, roofY, -0.66], [0.5, roofY, -0.66], 0.044);
  cage([-0.57, 1.03, 0.45], [0.57, 1.03, 0.45], 0.04);
  cage([-0.57, 1.03, -0.78], [0.57, 1.03, -0.78], 0.04);
  // Roof panel.
  add(roundedBoxGeo(1.06, 0.05, 0.88, 0.055, 0.025), mats.paint, 0, roofY + 0.055, -0.23);
  // Windscreen.
  const ws = profileGeo([[0.47, 1.03], [0.22, roofY - 0.04], [0.26, roofY - 0.04], [0.5, 1.03]], 0.92, 0.01);
  add(ws, mats.glass, 0, 0, 0, { castShadow: false });
  addTube(chassis, [-0.46, roofY - 0.05, 0.23], [0.46, roofY - 0.05, 0.23], 0.03, mats.paint, 7);
  addTube(chassis, [-0.48, 1.04, 0.47], [0.48, 1.04, 0.47], 0.03, mats.paint, 7);

  // Small engine detail under bed.
  add(roundedBoxGeo(0.42, 0.3, 0.5, 0.04, 0.02), TUBE_DARK, 0, 0.5, -0.95);

  return {
    ...anchors, roofY, roofFrontZ: 0.21, roofRearZ: -0.67, roofW, cabinFrontZ: cf, cabinRearZ: cr,
    belt, bottomY, spareY: 1.25, spareZ: -1.46, spareRotY: Math.PI / 2,
    cargoType: 'bed', cargoY: 0.92, cargoZ: -1.12, bedFloorY: 0.92, bedTop: 1.19, bedFront, bedRear, hasCabin: false,
    flareTube: 0.07, flareArc: Math.PI * 0.92,
  };
}

/* ================================================================== */
/* 7. Military 6x6 transport                                          */
/* ================================================================== */
function buildMilitary(ctx, anchors) {
  const { chassis, mats, halfL, bodyW, shellW, bottomY, m, add, R, bodyRise, track, W } = ctx;
  const MAT = getMaterials();
  const belt = m.beltline, roofY = m.roofY, cf = m.cabinFrontZ, cr = m.cabinRearZ;
  const roofW = bodyW * 0.88;

  // Ladder frame.
  for (const side of [-1, 1]) add(new THREE.BoxGeometry(0.16, 0.24, 2 * halfL + 0.05), TUBE_DARK, side * 0.55, 0.7, 0);
  for (const z of [-3.1, -2.1, -0.9, 0.35, 1.3, 2.3, 3.0]) add(new THREE.BoxGeometry(1.24, 0.14, 0.16), TUBE_DARK, 0, 0.7, z);

  // Angular cab + bonnet lower shell.
  add(profileGeo([
    [0.12, bottomY + 0.12], [halfL - 0.22, bottomY], [halfL, bottomY + 0.42], [halfL, belt - 0.04],
    [halfL - 0.06, belt + 0.025], [cf + 0.1, belt + 0.035], [cf, belt + 0.03], [0.12, belt + 0.03],
  ], shellW, 0.04), mats.paint, 0, 0, 0);
  // Bonnet plates/vents.
  add(roundedBoxGeo(shellW * 0.62, 0.07, 1.65, 0.05, 0.025), mats.paint, 0, belt + 0.07, 2.48);
  add(roundedBoxGeo(0.62, 0.03, 0.34, 0.02, 0.012), DARK_PLASTIC, 0, belt + 0.115, 2.66);
  for (const side of [-1, 1]) {
    for (let k = 0; k < 5; k++) add(new THREE.BoxGeometry(0.045, 0.022, 0.24), mats.trim, side * shellW * 0.32, belt + 0.035, 2.12 + k * 0.25);
    add(roundedBoxGeo(0.12, 0.28, 1.18, 0.035, 0.02), mats.trim, side * (shellW / 2 + 0.005), belt - 0.24, 2.25);
  }

  // Cab greenhouse.
  const roofFront = cf - 0.09, roofRear = cr + 0.12;
  add(profileGeo([[cf + 0.02, belt + 0.03], [roofFront, roofY - 0.075], [roofRear, roofY - 0.02], [cr + 0.02, belt + 0.03]], roofW, 0.035), mats.glass, 0, 0, 0);
  add(roundedBoxGeo(roofW + 0.1, 0.085, (roofFront - roofRear) + 0.2, 0.045, 0.025), mats.paint, 0, roofY + 0.035, (roofFront + roofRear) / 2);
  addPillars(ctx, roofFront, roofRear, cf, cr, roofY, belt + 0.02, roofW, add, 0.054);
  addDoorDetails(ctx, cf, cr, roofY, belt, bottomY + 0.15, add);
  // Roof hatch + visor.
  add(roundedBoxGeo(0.68, 0.055, 0.66, 0.04, 0.02), mats.paint, 0, roofY + 0.1, (roofFront + roofRear) / 2 + 0.05);
  add(new THREE.BoxGeometry(0.52, 0.02, 0.06), TUBE_DARK, 0, roofY + 0.135, (roofFront + roofRear) / 2 + 0.05);
  add(roundedBoxGeo(roofW + 0.14, 0.055, 0.28, 0.03, 0.018), DARK_PLASTIC, 0, roofY + 0.01, roofFront + 0.15);
  for (const x of [-0.3, 0.3]) add(new THREE.BoxGeometry(0.08, 0.02, 0.18), DARK_PLASTIC, x, roofY + 0.12, roofFront + 0.02);

  // Big mirrors.
  for (const side of [-1, 1]) {
    addTube(chassis, [side * (shellW / 2 + 0.02), belt + 0.22, cf - 0.04], [side * (shellW / 2 + 0.3), belt + 0.46, cf + 0.0], 0.028, TUBE_DARK, 6);
    addTube(chassis, [side * (shellW / 2 + 0.02), belt + 0.04, cf - 0.04], [side * (shellW / 2 + 0.3), belt + 0.16, cf + 0.0], 0.028, TUBE_DARK, 6);
    add(roundedBoxGeo(0.22, 0.44, 0.1, 0.05, 0.025), mats.trim, side * (shellW / 2 + 0.32), belt + 0.32, cf);
    add(new THREE.BoxGeometry(0.16, 0.34, 0.02), CHROME_MAT, side * (shellW / 2 + 0.32), belt + 0.32, cf - 0.055);
  }

  // Front military fascia + brush guards.
  const zF = halfL + 0.05, gy = belt - 0.4;
  add(roundedBoxGeo(1.36, 0.48, 0.08, 0.05, 0.025), DARK_PLASTIC, 0, gy + 0.05, zF);
  for (let k = 0; k < 8; k++) add(new THREE.BoxGeometry(1.18, 0.045, 0.05), mats.trim, 0, gy - 0.14 + k * 0.057, zF + 0.05);
  for (const side of [-1, 1]) {
    add(new THREE.CylinderGeometry(0.17, 0.17, 0.08, 18), mats.trim, side * 0.92, belt - 0.3, zF + 0.005, { rx: Math.PI / 2 });
    add(new THREE.CylinderGeometry(0.128, 0.128, 0.04, 18), mats.head, side * 0.92, belt - 0.3, zF + 0.06, { rx: Math.PI / 2 });
    add(new THREE.TorusGeometry(0.15, 0.026, 6, 16), DARK_PLASTIC, side * 0.92, belt - 0.3, zF + 0.085);
    for (const xo of [-0.13, 0, 0.13]) addTube(chassis, [side * 0.92 + xo, belt - 0.44, zF + 0.09], [side * 0.92 + xo, belt - 0.16, zF + 0.09], 0.018, TUBE_DARK, 5);
    addTube(chassis, [side * 0.92 - 0.15, belt - 0.3, zF + 0.1], [side * 0.92 + 0.15, belt - 0.3, zF + 0.1], 0.018, TUBE_DARK, 5);
    add(roundedBoxGeo(0.12, 0.07, 0.04, 0.02, 0.012), mats.aux, side * (shellW / 2 - 0.16), belt - 0.2, zF + 0.025);
  }
  add(new THREE.BoxGeometry(0.25, 0.09, 0.05), mats.accent, 0, gy + 0.05, zF + 0.06);
  // Stowage boxes / steps under cab.
  for (const side of [-1, 1]) {
    add(roundedBoxGeo(0.15, 0.52, 0.82, 0.04, 0.02), mats.trim, side * (shellW / 2 + 0.04), 0.98, 0.55);
    add(roundedBoxGeo(0.28, 0.055, 0.36, 0.03, 0.015), TUBE_GALV, side * (shellW / 2 + 0.2), bottomY - 0.03, cf - 0.16);
    add(roundedBoxGeo(0.28, 0.055, 0.36, 0.03, 0.015), TUBE_GALV, side * (shellW / 2 + 0.2), bottomY - 0.03, cf - 0.62);
    for (const z of [cf - 0.16, cf - 0.62]) addTube(chassis, [side * (shellW / 2 - 0.03), bottomY + 0.12, z], [side * (shellW / 2 + 0.2), bottomY - 0.03, z], 0.03, TUBE_DARK, 6);
  }

  // Exhaust + air intake behind cab.
  const ex = -(shellW / 2 + 0.035), exZ = cr + 0.02;
  addTube(chassis, [ex, 0.9, exZ], [ex, roofY + 0.32, exZ], 0.07, TUBE_DARK, 10);
  addTube(chassis, [ex, 1.35, exZ], [ex, roofY - 0.05, exZ], 0.095, TUBE_DARK, 10);
  addTube(chassis, [ex, roofY + 0.32, exZ], [ex, roofY + 0.46, exZ - 0.16], 0.07, TUBE_DARK, 10);
  const ax2 = shellW / 2 + 0.035;
  addTube(chassis, [ax2, 0.95, exZ], [ax2, roofY + 0.05, exZ], 0.095, TUBE_DARK, 10);
  add(new THREE.CylinderGeometry(0.14, 0.12, 0.18, 12), DARK_PLASTIC, ax2, roofY + 0.12, exZ);
  add(new THREE.CylinderGeometry(0.26, 0.26, 1.0, 14), CHROME_MAT, -(shellW / 2 + 0.02), 0.76, 0.95, { rx: Math.PI / 2 });

  // Cargo bed with canvas canopy.
  const bedRear = -halfL + 0.08, bedFront = cr - 0.03, centerZ = (bedFront + bedRear) / 2, bedLen = bedFront - bedRear;
  const deckCenterY = 1.14, deckTopY = 1.24, sideTopY = 1.96;
  add(roundedBoxGeo(bodyW * 0.98, 0.2, bedLen, 0.045, 0.025), mats.trim, 0, deckCenterY, centerZ);
  add(roundedBoxGeo(shellW * 0.93, 0.045, bedLen - 0.12, 0.025, 0.015), DARK_PLASTIC, 0, deckTopY + 0.01, centerZ);
  for (const side of [-1, 1]) {
    add(roundedBoxGeo(0.11, sideTopY - deckTopY + 0.08, bedLen, 0.04, 0.022), mats.paint, side * (shellW / 2 - 0.045), (sideTopY + deckTopY) / 2 - 0.02, centerZ);
    add(roundedBoxGeo(0.14, 0.05, bedLen + 0.03, 0.025, 0.014), DARK_PLASTIC, side * (shellW / 2 - 0.04), sideTopY + 0.025, centerZ);
    add(new THREE.BoxGeometry(W + 0.24, 0.06, 2.85), DARK_PLASTIC, side * (track / 2 + 0.02), 1.1, -2.0);
    add(roundedBoxGeo(0.13, 0.25, 0.055, 0.03, 0.02), mats.tail, side * (shellW / 2 - 0.14), 1.06, bedRear - 0.03);
    add(roundedBoxGeo(0.1, 0.065, 0.06, 0.022, 0.014), mats.reverse, side * (shellW / 2 - 0.14), 0.88, bedRear - 0.03);
    add(new THREE.BoxGeometry(W + 0.1, 0.56, 0.035), RUBBER, side * track / 2, 0.34 - bodyRise, ctx.def.wheels.axleZ[0] - R - 0.16);
    add(new THREE.BoxGeometry(W + 0.1, 0.5, 0.035), RUBBER, side * track / 2, 0.37 - bodyRise, ctx.def.wheels.axleZ[1] - R - 0.16);
    // Jerry cans on the bed side.
    add(roundedBoxGeo(0.18, 0.4, 0.32, 0.035, 0.02), side > 0 ? MAT.red : mats.trim, side * (shellW / 2 + 0.04), 1.52, bedRear + 0.55);
    add(new THREE.CylinderGeometry(0.035, 0.035, 0.05, 8), TUBE_DARK, side * (shellW / 2 + 0.04), 1.74, bedRear + 0.55);
  }
  add(roundedBoxGeo(shellW - 0.02, sideTopY - deckTopY + 0.08, 0.1, 0.04, 0.022), mats.paint, 0, (sideTopY + deckTopY) / 2 - 0.02, bedRear);
  add(roundedBoxGeo(shellW - 0.04, 0.68, 0.09, 0.04, 0.022), mats.paint, 0, deckTopY + 0.33, bedFront + 0.02);
  // Canvas canopy.
  const canopyW = bodyW * 0.93, canopyH = 1.0, canopyLen = bedLen - 0.14, canopyY = sideTopY + 0.02;
  const canopy = addMesh(chassis, new THREE.ExtrudeGeometry((() => {
    const s = new THREE.Shape(); const w = canopyW / 2, h = canopyH;
    s.moveTo(-w, 0); s.lineTo(-w, h * 0.58);
    s.bezierCurveTo(-w, h * 0.88, -w * 0.42, h, 0, h);
    s.bezierCurveTo(w * 0.42, h, w, h * 0.88, w, h * 0.58);
    s.lineTo(w, 0); s.closePath(); return s;
  })(), { depth: canopyLen, bevelEnabled: false, curveSegments: 8, steps: 1 }), MAT.canvasOlive, 0, canopyY, centerZ + 0.02, { castShadow: true });
  canopy.geometry.translate(0, 0, -canopyLen / 2);
  // Canopy ribs.
  for (let k = 0; k < 5; k++) {
    const z = centerZ - canopyLen / 2 + 0.18 + k * (canopyLen - 0.36) / 4;
    add(roundedBoxGeo(canopyW * 0.62, 0.03, 0.045, 0.015, 0.008), mats.trim, 0, canopyY + canopyH - 0.012, z, { castShadow: false });
    for (const side of [-1, 1]) add(new THREE.BoxGeometry(0.03, canopyH * 0.55, 0.045), mats.trim, side * (canopyW / 2 + 0.004), canopyY + canopyH * 0.29, z);
  }
  // Rear flap opening.
  add(new THREE.BoxGeometry(canopyW * 0.7, canopyH * 0.52, 0.025), TUBE_DARK, 0, canopyY + canopyH * 0.26, bedRear - 0.03);
  add(roundedBoxGeo(canopyW * 0.78, canopyH * 0.56, 0.025, 0.04, 0.01), MAT.canvasOlive, 0, canopyY + canopyH * 0.68, bedRear - 0.055);
  // Tailgate + step.
  add(roundedBoxGeo(shellW * 0.6, 0.05, 0.26, 0.025, 0.012), DARK_PLASTIC, 0, 1.02, bedRear - 0.04);
  // Roof marker lights.
  for (const x of [-0.34, -0.12, 0.12, 0.34]) add(new THREE.BoxGeometry(0.08, 0.04, 0.065), mats.aux, x, roofY + 0.115, roofFront + 0.04);

  return {
    ...anchors, roofY, roofFrontZ: roofFront, roofRearZ: roofRear, roofW, cabinFrontZ: cf, cabinRearZ: cr,
    belt, bottomY, spareY: 1.62, spareZ: bedRear - 0.2, spareRotY: Math.PI / 2, spareMaxRadius: 1.0,
    cargoType: 'roof', cargoY: roofY + 0.22, cargoZ: (roofFront + roofRear) / 2, hasCabin: true,
    flareTube: 0.095, flareArc: Math.PI * 1.02,
  };
}
