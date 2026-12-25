// One position for the camera, the skin and the unit underneath it.
export function kingPosition(t, unit, pose, tick, alpha, dt) {
  const sm = t.sm || (t.sm = { tick: -1, x: unit.x, z: unit.z, cx: unit.x, cz: unit.z, ease: true });
  if (t.inside) {
    sm.x = t.inside.wx; sm.z = t.inside.wz; sm.tick = -1; sm.ease = true;
    return sm;
  }
  // Pending strides advance on draw frames, even between lockstep ticks.
  if (pose && (!pose.done || pose.blend)) {
    const k = 1 - Math.exp(-32 * dt);
    sm.x += (pose.x - sm.x) * k; sm.z += (pose.z - sm.z) * k;
    sm.tick = -1; sm.ease = true;
    return sm;
  }
  // After execution the lead follows the sim path at 30 Hz. Interpolate
  // those samples just like the authoritative unit in single player.
  const e = pose || unit;
  if ((e.x - sm.x) ** 2 + (e.z - sm.z) ** 2 > 9) { sm.x = sm.cx = e.x; sm.z = sm.cz = e.z; sm.tick = -1; sm.ease = false; }   // (moved far: no glide)
  if (tick !== sm.tick) {
    // (n ticks since the last frame, as on a slow screen: the spot one tick ago is taken on the line between)
    const n = tick - sm.tick, f = sm.tick < 0 || n < 1 || n > 4 ? 1 : (n - 1) / n;
    sm.px = sm.cx + (e.x - sm.cx) * f; sm.pz = sm.cz + (e.z - sm.cz) * f; sm.cx = e.x; sm.cz = e.z; sm.tick = tick;
    if ((sm.cx - sm.px) ** 2 + (sm.cz - sm.pz) ** 2 > 0.09) sm.ease = true;
  }
  const a = alpha == null ? 1 : Math.min(1, Math.max(0, alpha));
  const ix = sm.px + (sm.cx - sm.px) * a, iz = sm.pz + (sm.cz - sm.pz) * a;
  if (sm.ease) {
    const kk = 1 - Math.exp(-12 * dt); sm.x += (ix - sm.x) * kk; sm.z += (iz - sm.z) * kk;
    if ((ix - sm.x) ** 2 + (iz - sm.z) ** 2 < 1e-4) sm.ease = false;
  } else { sm.x = ix; sm.z = iz; }
  return sm;
}
