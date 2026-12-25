// Drawing state only. The view's v.rot is already filtered, so take the
// same desired angle as EntityView before applying our own acceleration.
const TAU = Math.PI * 2;
export function turn(v, dt, reset, strike, mass, speed) {
  const target = v.ovr ? v.rot : (v.wPose || v.e).rot ?? v.rot;
  if (reset || strike) {
    v.wy = target;
    v.wTurn = v.wBank = v.wPivot = 0;
    return;
  }
  if (dt <= 0) return;
  if (target === v.wy && v.wTurn === 0 && v.wBank === 0) return;
  let error = (target - v.wy) % TAU;
  if (error > Math.PI) error -= TAU;
  else if (error < -Math.PI) error += TAU;
  // Keep a half-turn committed across the +/-pi seam.
  if (Math.abs(error) > 3.10 && error * v.wTurn < 0) error -= Math.sign(error) * TAU;
  const d = Math.abs(error), sign = Math.sign(error);
  // Leave enough distance to brake after this frame, including a long
  // frame. Integrate the average speed and clamp the last increment.
  const a = 132 / mass, old = Math.max(0, sign * v.wTurn), h = a * dt * .5;
  const brake = Math.sqrt(Math.max(0, h * h + 2 * a * d - 2 * h * old)) - h;
  const next = Math.max(0, Math.min(10.45 / mass, old + 2 * h, brake));
  const step = Math.min(d, (old + next) * .5 * dt);
  const arrived = d - step < .001 || (next === 0 && old === 0);
  v.wy = arrived ? target : v.wy + sign * step;
  v.wTurn = arrived ? 0 : sign * next;
  const moving = Math.min(1, v.wSp / speed);
  const bank = -.011 * moving * sign * (old + next) * .5;
  v.wBank += (bank - v.wBank) * (1 - Math.exp(-14 * dt / mass));
  if (!bank && Math.abs(v.wBank) < .0001) v.wBank = 0;
}

// During a stop advance only the outgoing pose to the next weight-bearing
// phase. When stationary borrow a small fraction of a step from the second
// bake row. Neither operation advances the clock of an action.
export function stepMix(v, dt, distance, stride, moving, stopping, standing, amount) {
  if (moving) {
    v.wg += distance / stride;
    v.wPivot = 0;
  } else if (stopping && v.wm < 1) {
    const phase = v.wg % .5;
    const remaining = phase <= .081 ? .08 - phase : .58 - phase;
    v.wg += Math.min(Math.max(0, remaining), dt * 1.72 * (1 - v.wm * .7));
  } else if (standing && v.wm === 1) {
    const spin = Math.abs(v.wTurn);
    if (spin <= 1.7 && v.wPivot === 0) return 0;
    const target = Math.max(0, Math.min(1, (spin - 1.7) * .14)) * amount;
    v.wPivot += (target - v.wPivot) * (1 - Math.exp(-18 * dt));
    if (v.wPivot > .002) {
      v.wg += dt * (.65 + .22 * spin);
      return v.wPivot;
    }
    v.wPivot = 0;
  } else v.wPivot = 0;
  return 0;
}
