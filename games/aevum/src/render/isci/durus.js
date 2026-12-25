// Coming to a halt (drawing only). The game stops a unit dead at full speed; here the body takes its last step as a braking step:
// it lands the free foot in front, sinks into the knee, brings the other foot up and lets the trunk settle.
// The clip and the body's way to the spot share one clock, u: 0 = the first foot lands, 1 = the body stands still, END = the weight has settled.
import * as THREE from 'three';
export const END = 1.95, HALTN = 34, FEET = ['L', 'R'];
const SOLE = .1, HEEL = .086, TOE = .2, V3 = THREE.Vector3, clamp = (x, a, b) => Math.max(a, Math.min(b, x));
const ss = (a, b, x) => { x = clamp((x - a) / (b - a), 0, 1); return x * x * (3 - 2 * x); }, bump = (a, m, b, x) => ss(a, m, x) * (1 - ss(m, b, x)), mix = (a, b, w) => a + (b - a) * w;
const way = (stride) => stride * .5;   // braking distance: one step, in figure metres

// Clip poses for a rig { root, B, slots, pose, kit }: from its own run (gait) into its own rest pose.
export function halts(rig, gait, rest, C) {
  const { root, B, slots, kit } = rig, names = Object.keys(B), D = way(C[gait].stride), LEG = kit.leg * .996;
  const inv = new THREE.Matrix4(), one = new V3(1, 1, 1), m = new THREE.Matrix4(), eu = new THREE.Euler(), q = new THREE.Quaternion();
  // hips and joint turns; the gear relative to the chest, so that it follows the trunk; the feet in figure space
  const take = (clip, t) => {
    rig.pose(clip, t); root.updateMatrixWorld(true); inv.copy(B.chest.matrixWorld).invert(); const P = { hips: B.hips.position.clone(), q: {}, gear: {}, feet: {} };
    for (const k of names) P.q[k] = B[k].quaternion.clone();
    for (const k in slots) if (slots[k].visible) { const p = new V3(), r = new THREE.Quaternion(); m.multiplyMatrices(inv, slots[k].matrixWorld).decompose(p, r, new V3()); P.gear[k] = { p, r }; }
    for (const k of FEET) { eu.setFromQuaternion(B['foot' + k].getWorldQuaternion(q), 'YXZ'); P.feet[k] = { at: kit.at(B['foot' + k]), pitch: eu.x, yaw: eu.y * (k === 'L' ? 1 : -1) }; }
    return P;
  };
  const end = take(rest, 0), start = {};
  // the ankle over a sole that rolls on its heel (pitch < 0) or its toe
  const ankle = (z, pitch, up) => { const b = pitch < 0 ? -HEEL : TOE, c = Math.cos(pitch), n = Math.sin(pitch); return [z + SOLE * n + b * (1 - c), SOLE * c + b * n + .002 + up]; };
  return (first, u) => {
    const p0 = first === 'L' ? 0 : .5, T = C[gait].T, from = start[first] ||= take(gait, p0 * T), run = take(gait, ((p0 + .44 * ss(0, .95, u)) % 1) * T), w = ss(.2, 1.02, u), s = D * (1 - (1 - Math.min(u, 1)) ** 2);
    rig.pose(rest, 0);
    for (const k of names) B[k].quaternion.slerpQuaternions(run.q[k], end.q[k], w);
    B.hips.position.lerpVectors(run.hips, end.hips, w);
    // the brake: the hips drop and stay behind the feet, the trunk leans back; then the weight rolls on over the feet and comes back
    const brake = bump(.05, .5, .98, u), over = bump(.72, 1.14, 1.72, u), back = bump(1.3, 1.62, END, u);
    B.hips.position.y -= .075 * brake + .045 * over; B.hips.position.z += -.075 * brake + .06 * over - .008 * back;
    B.hips.rotateX(-.10 * brake + .05 * over); B.spine.rotateX(-.08 * brake + .10 * over - .018 * back); B.chest.rotateX(-.05 * brake + .08 * over - .02 * back); B.head.rotateX(.15 * brake - .15 * over + .03 * back);
    kit.sync();
    // feet: "first" stands since u = 0, the other one swings through and brakes; positions are fixed on the ground, the body moves by s
    const other = first === 'L' ? 'R' : 'L', fa = from.feet[first], fb = from.feet[other], ea = end.feet[first], eb = end.feet[other];
    const land = clamp(1 - Math.sqrt(clamp((.5 - eb.at.z) / D, .05, .4)), .4, .62), lift = .35, done = 1.06, aim = [];
    {
      const g = ss(0, land, u), pitch = u < land ? mix(fb.pitch, -.24, ss(0, land * .85, u)) : -.24 * (1 - ss(land, land + .13, u)), [z, y] = ankle(D + eb.at.z, pitch, 0);
      const air = 1 - ss(land * .6, land, u); aim.push([other, mix(fb.at.x, eb.at.x, g), Math.max(y, mix(y, Math.max(fb.at.y * (1 - .55 * g), y + .05), air)), mix(fb.at.z, z, g) - s, pitch, mix(fb.yaw, eb.yaw, g)]);
    }
    {
      const g = ss(lift, done, u), roll = .85 * ss(.12, lift + .05, u) * (1 - ss(lift + .12, done - .12, u)), pitch = fa.pitch * (1 - ss(0, .14, u)) + roll - .13 * bump(lift + .2, done - .08, done + .1, u);
      const heel = fa.pitch < 0 ? fa.at.z - SOLE * Math.sin(fa.pitch) + HEEL * (1 - Math.cos(fa.pitch)) : fa.at.z, [z, y] = ankle(mix(heel, D + ea.at.z, g), pitch, .10 * bump(lift - .02, lift + .22, done, u));
      aim.push([first, mix(fa.at.x, ea.at.x, g), y, z - s, pitch, mix(fa.yaw, ea.yaw, g)]);
    }
    const near = 1 - ss(0, .1, u);   // out of the run's own feet
    for (const a of aim) { const f = from.feet[a[0]]; a[1] = mix(a[1], f.at.x, near); a[2] = mix(a[2], f.at.y, near); a[3] = mix(a[3], f.at.z - s, near); a[4] = mix(a[4], f.pitch, near); }
    for (const a of aim) { const d = kit.at(B['thigh' + a[0]]), h = Math.sqrt(Math.max(0, LEG ** 2 - (d.x - a[1]) ** 2 - (d.z - a[3]) ** 2)); const low = Math.max(0, d.y - a[2] - h), most = a[0] === first ? .05 * (1 - ss(.3, .4, u)) : .2; B.hips.position.y -= Math.min(low, most); }   // (the rear leg may leave the ground rather than pull him down)
    kit.sync();
    for (const [k, x, y, z, pitch, yaw] of aim) kit.plant(k, x, y, z, pitch, yaw, true);
    root.updateMatrixWorld(true); inv.copy(root.matrixWorld).invert().multiply(B.chest.matrixWorld);
    for (const k in slots) { const a = run.gear[k], b = end.gear[k]; if (!a && !b) continue; const A = a || b, E = b || a, p = new V3().lerpVectors(A.p, E.p, w), r = new THREE.Quaternion().slerpQuaternions(A.r, E.r, w); m.compose(p, r, one).premultiply(inv).decompose(slots[k].position, slots[k].quaternion, new V3()); slots[k].visible = !!(w < .5 ? a : b); if (slots[k].visible) slots[k].scale.setScalar(1); }
  };
}

// ---- in the game: where the body is drawn. v.sx, v.sz = its distance from the unit's own spot; v.hT = u while it halts, else -1 ----
// the last stretch of a plain move: the way that is left from (x, z), or 0
function left(e, x, z) {
  const o = e.order, p = e.path; if (!o || o.type !== 'move' || o.pat || !p || !p.length || e.fpp || (e.queue && e.queue.length)) return 0;
  const n = p.length, gx = p[n - 2], gz = p[n - 1], air = Math.hypot(gx - x, gz - z); if (air > 4 || Math.hypot(gx - o.x, gz - o.z) > 1.6) return 0;
  let L = 0, ax = x, az = z; for (let i = e.pi; i < n; i += 2) { L += Math.hypot(p[i] - ax, p[i + 1] - az); ax = p[i]; az = p[i + 1]; } return L < air * 1.1 + .05 ? air : 0;
}
// run: he wants to run on, stand: he wants to rest. Returns the pace of the gait (stretched so that a foot lands where the braking starts)
export function settle(v, e, x, z, S, stride, dt, run, stand, free) {
  if (!free) { v.hT = -1; v.sx = v.sz = v.hC = 0; return 1; }
  if (dt <= 0) return 1; if (v.hC > 0) v.hC -= dt;
  const D = way(stride) * S;
  if (v.hT >= 0) {
    let on = run || stand;
    if (on && run) { const p = e.path, n = p ? p.length : 0; on = v.hT < 1.2 && (!e.order || e.order.type === 'move') && (!n || Math.hypot(p[n - 2] - v.hgx, p[n - 1] - v.hgz) < .3); }
    else if (on) { const k = 1 - Math.exp(-12 * dt); if (Math.hypot(x - v.hgx, z - v.hgz) > 1.2) on = false; v.hgx += (x - v.hgx) * k; v.hgz += (z - v.hgz) * k; }
    if (on) {
      v.hT += dt / v.hD; const r = (1 - Math.min(1, v.hT)) ** 2, X = v.hgx - v.hvx * r, Z = v.hgz - v.hvz * r;
      if (run && (X - x) * v.hvx + (Z - z) * v.hvz > .15 * Math.hypot(v.hvx, v.hvz)) on = false;   // held up on the way: he runs on
      else { v.sx = X - x; v.sz = Z - z; if (v.hT >= END) v.hT = -1; return 1; }
    }
    v.hT = -1; v.hC = .4;
  }
  if (v.sx || v.sz) { const k = Math.exp(-8 * dt); v.sx *= k; v.sz *= k; if (Math.abs(v.sx) + Math.abs(v.sz) < .002) v.sx = v.sz = 0; }
  if (!run || v.hC > 0 || v.wm < 1 || v.wSp < stride * S * .8) return 1;
  const X = x + v.sx, Z = z + v.sz, L = left(e, X, Z); if (!L || L < D * .55) return 1;
  const rest = L - D, half = stride * S * .5, f = 1 - v.wg * 2 % 1;
  if (rest > half * 3) return 1;
  if (rest <= v.wSp * dt * .5) {
    const n = e.path.length; v.hF = Math.round(v.wg * 2) % 2 ? 'R' : 'L'; v.hT = 0; v.hgx = e.path[n - 2]; v.hgz = e.path[n - 1]; v.hvx = v.hgx - X; v.hvz = v.hgz - Z; v.hD = clamp(2 * L / v.wSp, .34, .85); return 1;
  }
  const steps = Math.max(0, Math.round(rest / half - f)) + f; return clamp(steps * half / rest, .76, 1.3);
}
