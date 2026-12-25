// The riders. They use the horse's own clips (same names, times and rows, see ../../suru/dort.js), so horse and rider share one phase:
// the seat is a place on the horse's trunk, the feet hang in the stirrups, and each kind only adds its arms and weapon.
import { HERD, loadBody } from '../../suru/suru.js';
const SEAT = { at: [0, 1.9, .13], savasati: [0, 1.9, .13] }, FOOT = [.44, 1.17, .3];
export const RIDES = ['idle', 'walk', 'step', 'halt0', 'halt1', 'trot', 'run', 'attack', 'die'];
export async function mount(horse) {
  await loadBody(horse); const H = HERD[horse].kit, CLIPS = Object.fromEntries(RIDES.map(k => [k, H.clips[k]]));
  // arms(clip, t, R): called with the trunk in place. R.at(x, y, z): a place measured from the middle of the hips, R.twist(...) turns the trunk
  const ride = (K, arms, fallen) => (clip, t) => clip === 'die' ? (fall(K, H, SEAT[horse], t, arms), t > .06 && fallen(K, t)) : sit(K, H, SEAT[horse], clip, t, arms);
  return { CLIPS, ride, H };
}
const LEAN = { idle: 0, walk: .03, trot: .1, run: .3, attack: .06 };
function sit(K, H, seat, clip, t, arms) {
  const { B, V3, THREE, plant, sync } = K, C = H.clips[clip], u = t / C.T, w = Math.PI * 2 * u, s = H.seat(clip, t, seat), p = s.p.clone(), pitch = new THREE.Euler().setFromQuaternion(s.q, 'YXZ').x, roll = 2 * s.q.z;
  const stir = [1, -1].map(k => H.seat(clip, t, [FOOT[0] * k, FOOT[1], FOOT[2]]).p.clone()), rest = seat[1], lean = (LEAN[clip] ?? 0) + (clip[0] === 'h' ? .15 * (K.ss(.95, 1.25, t) - K.ss(1.35, 2, t)) - .2 * (K.ss(.08, .6, t) - K.ss(.9, 1.3, t)) : 0);   // he sits back while the horse brakes
 
  p.y = rest + (p.y - rest) * (clip === 'run' ? .72 : .92) + (clip === 'run' ? .05 : 0);   // the knees take a part of the horse's bounce
  B.hips.position.copy(p); B.hips.rotation.set(pitch * .55 + lean * .45, 0, roll * .8); B.spine.rotation.set(-pitch * .3 + lean * .35 + (clip === 'run' ? .035 * Math.sin(w + .6) : 0), 0, -roll * .5); B.chest.rotation.set(-pitch * .2 + lean * .2 + (clip === 'idle' ? .015 * Math.sin(3 * w) : 0), 0, -roll * .4);
  B.head.rotation.set(-lean * .85, clip === 'idle' ? .5 * Math.sin(w) * Math.abs(Math.sin(w)) : 0, 0);
  const R = { u, w, at: (x, y, z) => new V3(x, y, z).add(p), twist: (x, y, z = 0) => { B.spine.rotation.x += x * .5; B.chest.rotation.x += x * .5; B.spine.rotation.y += y * .5; B.chest.rotation.y += y * .5; B.chest.rotation.z += z; B.head.rotation.y -= y * .8; B.head.rotation.x -= x * .7; sync(); } };
  K.posture(); sync(); stir.forEach((f, i) => plant(i ? 'R' : 'L', f.x, f.y, f.z, -.12, .42, true, .55)); sync(); arms(clip, t, R); sync(); return p;
}
export const reins = (K, R, x = .06, y = .17, z = .4) => K.reach('L', R.at(x, y, z), new K.V3(.9, -1, -.5), new K.V3(-.3, .15, 1));
// thrown backwards out of the saddle on the side of the horse's back, lands flat
function fall(K, H, seat, t, arms) {
  const { B, THREE, V3, ss, sync } = K, go = ss(.12, .82, t); sit(K, H, seat, 'die', Math.min(t, .3), arms);
  if (t <= .06) return; const joints = Object.keys(B), from = joints.map(k => B[k].quaternion.clone()), p0 = B.hips.position.clone(), bounce = .07 * Math.sin(Math.PI * ss(.84, 1.1, t));
  for (const k of joints) B[k].quaternion.identity();
  const E = (k, x, y, z) => B[k].rotation.set(x, y, z), L = ss(.7, 1.05, t); E('hips', -Math.PI / 2 * .98, 0, 0); B.hips.quaternion.premultiply(new THREE.Quaternion().setFromAxisAngle(new V3(0, 1, 0), .55));
  E('spine', .12 * (1 - L), 0, .06); E('head', .25 * (1 - L) - .03, .5, 0); E('thighL', -.42 - .3 * (1 - L), 0, .16); E('shinL', .75, 0, 0); E('thighR', -.05 - .5 * (1 - L), 0, -.2); E('shinR', .12 + .4 * (1 - L), 0, 0); E('footL', .3, 0, 0); E('footR', .5, 0, 0); E('armL', -.12 - .9 * (1 - L), 0, .75); E('foreL', -.3, 0, 0); E('armR', -.1 - .7 * (1 - L), 0, -.95); E('foreR', -.45, 0, 0);
  const to = joints.map(k => B[k].quaternion.clone()); joints.forEach((k, i) => B[k].quaternion.copy(from[i]).slerp(to[i], k === 'hips' ? go : ss(.06, .5, t)));
  B.hips.position.set(p0.x + (-1.38 - p0.x) * go, p0.y + .16 * Math.sin(Math.PI * Math.min(1, t / .5)) * (1 - go) + (.17 + bounce - p0.y) * go ** 1.7, p0.z + (.05 - p0.z) * go); sync();
}
// a weapon that leaves the hand and comes to rest on the ground
export function drop(K, name, t, from, dir, to, lie, up) { const { ss, V3, put } = K, u = ss(.05, .72, t); put(name, from.clone().lerp(to, u).setY(from.y * (1 - u * u) + to.y * u * u), new V3().copy(dir).lerp(lie, u), up || new V3(0, 1, 0)); }
