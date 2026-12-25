// How heavy bodies travel (drawing only): horses, animals, war machines, the cart. The game starts, turns and stops a unit in one step;
// here the body gathers speed, runs its turns as a curve, slows down before its goal and trails the unit's own spot a little meanwhile.
// v.gx, v.gz: where the body is drawn; v.gs: its speed; v.wy, v.wTurn: heading and turn rate; v.hT: clock of the last steps (dort.js), -1 = none.
const TAU = Math.PI * 2, clamp = (x, a, b) => Math.max(a, Math.min(b, x)), wrap = (a) => { a %= TAU; return a > Math.PI ? a - TAU : a < -Math.PI ? a + TAU : a; };
export const REST = 2.1;   // the clock's end: 1 = the body stands, REST = its weight has settled
const FARTHEST = 2.1;   // the body never trails farther than this

// the place a unit will stop at when its way there is plain and short, else null
function goalOf(e, x, z) {
  if (e.kind === 'resource') return (e.live && e.foe != null) || e.wx == null || Math.hypot(e.wx - x, e.wz - z) > 4 ? null : [e.wx, e.wz];
  const o = e.order, p = e.path; if (!o || o.type !== 'move' || o.pat || !p || !p.length || e.fpp || (e.queue && e.queue.length)) return null;
  const n = p.length, gx = p[n - 2], gz = p[n - 1], air = Math.hypot(gx - x, gz - z); if (air > 5 || Math.hypot(gx - o.x, gz - o.z) > 1.6) return null;
  let L = 0, ax = x, az = z; for (let i = e.pi; i < n; i += 2) { L += Math.hypot(p[i] - ax, p[i + 1] - az); ax = p[i]; az = p[i + 1]; } return L < air * 1.12 + .1 ? [gx, gz] : null;
}
// H (suru-view.js): up, brake: how fast it gathers and loses speed; slide: way it needs when it stops without a warning; turn, swing: fastest turn and
// how fast that builds up; grip: the faster, the wider the curve; last: way of the last steps (0 = it rolls out); slow: speed they begin at;
// steps(rest): share of the step cycle left until they begin. face: where the unit looks
export function glide(v, e, x, z, dt, H, face, { fresh, walking, strike, dead }) {
  if (fresh) { v.gx = v.gpx = x; v.gz = v.gpz = z; v.gs = v.gv = v.gq = walking ? H.pace : 0; v.gm = walking ? 'go' : 'rest'; v.gdx = Math.sin(face); v.gdz = Math.cos(face); v.wy = face; v.gux = v.guz = v.wTurn = v.hb = v.wBank = v.rk = v.rkv = 0; v.hT = -1; v.hP = 1; return; }
  const mx = x - v.gpx, mz = z - v.gpz, m = Math.hypot(mx, mz), was = v.gs; v.gpx = x; v.gpz = z; v.hP = 1; if (dt <= 0) return;
  if (m > 1.5) { v.gx = x; v.gz = z; v.hT = -1; v.wy = face; v.wTurn = v.gs = 0; return; }
  v.gv += (m / dt - v.gv) * (1 - Math.exp(-18 * dt)); v.gq = Math.max(v.gv, v.gq * Math.exp(-.6 * dt)); if (m > 1e-5) { v.gdx = mx / m; v.gdz = mz / m; }
  travel(v, e, x, z, mx, mz, dt, H, face, walking && !dead && (m > 1e-6 || v.gv > .3), strike, dead);
  // the frame rocks on its wheels and legs: back when it sets off, forward when it slows down
  const a = clamp((v.gs - was) / dt, -12, 12); v.rkv += (-(a * H.rock) - v.rk) * 170 * dt - v.rkv * 7.5 * dt; v.rk = clamp(v.rk + v.rkv * dt, -.07, .07);
}
function travel(v, e, x, z, mx, mz, dt, H, face, go, strike, dead) {
  // the last steps: their clock and the body's way to the spot are one
  if (v.hT >= 0) {
    let on = !dead && !strike;
    if (on && go) { const G = goalOf(e, v.gx, v.gz); on = v.hT < 1.2 && (G ? Math.hypot(G[0] - v.hgx, G[1] - v.hgz) < .3 : Math.hypot(x - v.hgx, z - v.hgz) < .5 && !(e.order && e.order.type !== 'move')); }
    else if (on) { const k = 1 - Math.exp(-10 * dt); on = Math.hypot(x - v.hgx, z - v.hgz) < 1.2; v.hgx += (x - v.hgx) * k; v.hgz += (z - v.hgz) * k; }
    if (on) {
      v.hT += dt / v.hD; const q = 1 - Math.min(1, v.hT); v.gx = v.hgx - v.hvx * q * q; v.gz = v.hgz - v.hvz * q * q; v.gs = 2 * Math.hypot(v.hvx, v.hvz) * q / v.hD; v.gm = go ? 'go' : 'stop';
      steer(v, v.hT < 1.05 ? Math.atan2(v.hvx, v.hvz) : go ? v.wy : face, dt, H, H.turn * .7); if (v.hT >= REST || (v.hT > 1.05 && Math.abs(wrap(face - v.wy)) > .35)) { v.hT = -1; v.gs = 0; v.gm = go ? 'go' : 'rest'; } return;
    }
    v.hT = -1;
  }
  if (go) v.gm = 'go'; else if (v.gm === 'go') { v.gm = 'stop'; v.gt = 0; const r = Math.hypot(x - v.gx, z - v.gz); v.gr = r > .06; v.ga = Math.max(H.brake, v.gs * v.gs / (2 * (v.gr ? r : H.slide))); }
  if (v.gm === 'rest') { const k = 1 - Math.exp(-7 * dt); v.gux += mx; v.guz += mz; v.gx += v.gux * k; v.gz += v.guz * k; v.gux *= 1 - k; v.guz *= 1 - k; v.gs = 0; return steer(v, face, dt, H, strike ? 11 : H.turn, strike); }   // pushed aside by a neighbour: it goes along, softly
  v.gux = v.guz = 0;
  if (dead || (v.gm === 'stop' && !v.gr)) {   // nowhere to go: it runs out over a short stretch and stays there
    v.gs = Math.max(0, v.gs - v.ga * dt || 0); v.gx += Math.sin(v.wy) * v.gs * dt; v.gz += Math.cos(v.wy) * v.gs * dt; if (v.gs <= .01 && !dead) v.gm = 'rest'; return steer(v, strike ? face : v.wy, dt, H, strike ? 11 : H.turn, strike);
  }
  const rx = x - v.gx, rz = z - v.gz, r = Math.hypot(rx, rz), goal = go ? goalOf(e, v.gx, v.gz) : [x, z], slow = Math.max(H.slow, v.gq * .27);
  let ax = rx + v.gdx * (go ? .7 : 0), az = rz + v.gdz * (go ? .7 : 0), rest = 99, top;
  if (goal) { rest = Math.hypot(goal[0] - v.gx, goal[1] - v.gz); if (rest < .9 || !go) { ax = goal[0] - v.gx; az = goal[1] - v.gz; } }
  if (go) {   // keeps up with the unit; without a known goal it stays far enough behind to be able to stop
    const hang = goal ? 0 : Math.min(H.slide, v.gv * v.gv / 8), lag = rx * v.gdx + rz * v.gdz - hang; top = v.gv * clamp(1 + (lag > 0 ? Math.max(lag, r - hang) : lag) * .55, .5, 1.5);
    if (goal) { const B = Math.max(H.brake, v.gq * v.gq / 5); top = Math.min(top, rest > H.last ? Math.sqrt((H.last ? slow * slow : 0) + 2 * B * (rest - H.last)) : slow * Math.sqrt(rest / H.last)); }
  } else { v.gt += dt; top = Math.sqrt(2 * v.ga * rest); }
  const a = Math.hypot(ax, az), want = a > .02 && rest > .1 ? Math.atan2(ax, az) : v.wy, err = Math.abs(wrap(want - v.wy)); if (err > .5) top *= Math.max(.25, 1 - (err - .5) * .5);   // slower into a sharp turn
  v.gs += clamp(top - v.gs, -Math.max(H.brake * 1.8, v.ga && !go ? v.ga * 1.5 : 0, v.gq * v.gq / 3) * dt, H.up * Math.max(1, v.gq / 4) * dt);
  // forward along its own nose, and the nearer the goal the more straight at it
  let dx = Math.sin(v.wy), dz = Math.cos(v.wy); if (a > .02) { const k = err > 1.2 ? .12 : Math.max(.25, 1 - rest * .7); dx += (ax / a - dx) * k; dz += (az / a - dz) * k; const l = Math.hypot(dx, dz); if (l > .35) { dx /= l; dz /= l; } }
  const s = go ? v.gs * dt : Math.min(v.gs * dt, r); v.gx += dx * s; v.gz += dz * s;
  const bx = x - v.gx, bz = z - v.gz, b = Math.hypot(bx, bz), most = Math.max(FARTHEST, v.gq * .45); if (b > most) { const k = (b - most) / b; v.gx += bx * k; v.gz += bz * k; }
  if (!go && (b < .02 || v.gt > 2.5)) { v.gm = 'rest'; v.gs = 0; }
  // time for the last steps? before that the gait is stretched a little so that a hoof lands just where they begin
  if (goal && H.last && !strike && err < .7) {
    if (rest <= H.last + v.gs * dt * .5 && rest > H.last * .35 && v.gs > .2) { v.hS = Math.round(v.wg * 2) % 2; v.hT = 0; v.hgx = goal[0]; v.hgz = goal[1]; v.hvx = goal[0] - v.gx; v.hvz = goal[1] - v.gz; v.hD = clamp(2 * Math.hypot(v.hvx, v.hvz) / v.gs, .4, 1.4); }
    else if (rest < 2.6 && go) { const left = H.steps(rest), f = 1 - v.wg * 2 % 1; if (left > .04) v.hP = clamp((Math.max(0, Math.round(left * 2 - f)) + f) / 2 / left, .75, 1.3); }
  }
  steer(v, strike ? face : want, dt, H, strike ? 11 : Math.min(H.turn, H.grip / Math.max(.4, v.gs)), strike);
}
// turn rate with a run-up and a brake of its own; the trunk bends into the curve and comes out of it a moment later
function steer(v, want, dt, H, rate, quick) {
  const err = wrap(want - v.wy), d = Math.abs(err), acc = quick ? 90 : H.swing, top = Math.min(rate, Math.sqrt(1.5 * acc * d)), goal = Math.sign(err) * top;
  v.wTurn += clamp(goal - v.wTurn, -acc * dt * 1.6, acc * dt * 1.2); let s = v.wTurn * dt; if ((d < .004 && Math.abs(v.wTurn) < .12) || (s * err > 0 && Math.abs(s) >= d)) { s = err; v.wTurn = 0; } v.wy = wrap(v.wy + s);
  const lead = clamp(err * .4 + v.wTurn * .13, -.5, .5) * H.bend; v.hb += (lead - v.hb) * (1 - Math.exp(-6 * dt));   // the head looks round first
  const lean = clamp(-v.wTurn * v.gs * .022, -.17, .17) * H.bend; v.wBank += (lean - v.wBank) * (1 - Math.exp(-6 * dt));
}
