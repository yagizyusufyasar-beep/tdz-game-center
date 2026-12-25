// Shared wheel / suspension geometry between the visual model and physics.
import * as THREE from 'three';

export function computeLayout(def, stats) {
  const R = stats.tireRadius;
  const W = stats.tireWidth;
  const axles = def.wheels.axleZ;
  const n = axles.length;
  const wheelCount = n * 2;
  const bodyRise = stats.lift + (R - def.wheels.radius) * 0.85;
  const hCom = def.comHeight + bodyRise * 0.75;
  const rest = def.suspension.rest + stats.lift;
  const travel = stats.travel;
  const staticComp = (stats.mass * 9.81 / wheelCount) / stats.springRate;
  const mountRefY = rest + R - staticComp;
  const track = def.wheels.track;
  const wheelDefs = [];
  for (let ai = 0; ai < n; ai++) {
    const front = ai >= n - def.wheels.steerCount;
    // Left (+X) first, then right (-X).
    for (const side of [1, -1]) {
      const x = side * track / 2;
      const z = axles[ai];
      wheelDefs.push({
        index: wheelDefs.length, axleIndex: ai, side, front, steer: front,
        axle: front ? 'front' : 'rear', x, z,
        mountRef: new THREE.Vector3(x, mountRefY, z),
        mountLocal: new THREE.Vector3(x, mountRefY - hCom, z),
      });
    }
  }
  return {
    R, W, axles, axleCount: n, wheelCount, track, bodyRise, hCom, rest, travel, staticComp, mountRefY, wheelDefs,
    frontAxleIndices: wheelDefs.filter(w => w.axle === 'front').map(w => w.axleIndex),
  };
}
