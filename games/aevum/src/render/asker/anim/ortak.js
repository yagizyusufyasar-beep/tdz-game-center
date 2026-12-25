// Shared pieces of the soldiers' clips: the run, breathing at rest and the fall. K = the rig kit (see asker.js).
// A clip's own arms and weapon always come last, after the body and the feet are placed.
export const PI2 = Math.PI * 2;
// soldiers cover 5.4 figure metres a second: a real run, upright, hips high. Every type varies it (weight, lean, twist, arms)
export const RUN = { stride: 3, duty: .254, drop: .099, bob: .03, lean: .13, twist: .09, wide: .073, gain: .85 };
// Keep the rear toe rooted as the heel lifts into a lunge.
export function rearFoot(K, x, z, pitch, yaw, extraToe, sole = 0) {
  const advance = extraToe * (1 - Math.cos(pitch));
  K.plant('R', x - Math.sin(yaw) * advance, sole + extraToe * Math.sin(pitch),
    z + Math.cos(yaw) * advance, pitch, yaw);
}
// Extend the contact pivot to each boot. The second drive sample trails
// the first by 5.5% of a cycle for the inertia of the carried equipment.
export function soldierRun(K, phase, extraToe, options, upper) {
  K.gait(phase, { ...options, toe: .13 + extraToe }, upper);
}
// a light sway at rest; both feet planted: feet = [[x, z, yaw] left, right]
export function stand(K, t, T, { feet, hips = [0, -.03, 0], yaw = 0, lean = 0, sway = .02, breath = 1, sole = .001 }) {
  const { B } = K, phase = PI2 * t / T;
  const b = Math.sin(phase * Math.max(1, Math.round(T / 3.6))) * breath;
  const w = Math.sin(phase), follow = Math.sin(phase - .13);
  K.hipsAt(hips[0] + sway * w, hips[1] - .004 * b - .18 * sway * w * w, hips[2]);
  B.hips.rotation.set(lean * .3, yaw + .02 * w, 1.3 * sway * w);
  B.spine.rotation.set(lean * .4 + .009 * b, -yaw * .3, -sway * follow);
  B.chest.rotation.set(lean * .3 + .014 * b, -yaw * .3, -.65 * sway * follow);
  B.head.rotation.set(-lean * .9 - .015 * b, -yaw * .4, 0);
  K.posture();
  K.sync();
  feet.forEach(([x, z, a], i) => K.plant(i ? 'R' : 'L', x, sole, z, 0, a)); K.sync();
}
