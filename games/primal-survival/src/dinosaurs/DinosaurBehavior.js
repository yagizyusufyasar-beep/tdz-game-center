import { clamp, wrapAngle, rnd } from '../core/Utils.js';
// Perception and steering helpers shared by the AI states.
export const PREDATOR = d => (d.def.group === 'carnivore' && d.def.diet === 'meat') || ['megalodon', 'mosa', 'dunkle'].includes(d.sp);
export const isPrey = (hunter, d) => {
  if (d === hunter || d.dead || d.sp === hunter.sp || (d.herdId && d.herdId === hunter.herdId) || (d.tamed && hunter.tamed) || d.mode === 'fly' || (hunter.def.group === 'aquatic') !== (d.def.group === 'aquatic')) return false;
  const pack = hunter.def.pack ? 1 + hunter.game.dinos.countNear(hunter, 30) * .7 : 1; return d.max('hp') * (PREDATOR(d) ? 1.6 : 1) < hunter.max('hp') * 1.25 * pack;
};
export function visibility(game, p) {
  let v = 1; if (p.crouching) v *= .5; if (game.time.isNight) v *= p.holdingLight ? 1.15 : .75; if (game.weather.fog > .4) v *= .7; if (p.speed2D < .4) v *= .85; else if (p.sprinting) v *= 1.25; if (p.mount) v *= .9; return v * game.progress.mod('stealth');
}
// View cone plus a close all-round sense. Sleeping animals barely notice anything.
export function perceives(d, t, range) {
  const dx = t.pos.x - d.pos.x, dz = t.pos.z - d.pos.z, ds = Math.hypot(dx, dz); if (d.blindT > 0) range *= .2; let R = range * (t.kind === 'player' ? visibility(d.game, t) : 1); if (d.pose === 'sleep') R *= .28; if (ds > R) return false;
  return !(Math.abs(wrapAngle(Math.atan2(dx, dz) - d.yaw)) > 1.35 && ds > R * .38);
}
export function findTarget(d, range, filter) { let best = null, bd = range; for (const o of d.game.dinos.list) { if (o === d || o.dead || o.zone !== d.zone) continue; const ds = Math.hypot(o.pos.x - d.pos.x, o.pos.z - d.pos.z); if (ds < bd && filter(o) && perceives(d, o, range)) { best = o; bd = ds; } } return best; }
// Choose a heading near `yaw` that avoids deep water, cliffs and walls.
export function steer(d, yaw) {
  if (d.mode === 'fly') return yaw; const g = d.game, gen = g.gen, L = clamp(d.speed * .9, 3, 12) + d.radius;
  const ok = a => {
    const x = d.pos.x + Math.sin(a) * L, z = d.pos.z + Math.cos(a) * L; if (d.zone) return g.caves.passable(x, z, d.pos.y); if (!gen.inBounds(x, z)) return false; const dep = gen.depthAt(x, z); if (d.def.group === 'aquatic') return dep > Math.max(1.4, d.radius * 1.6);
    const lim = d.def.amphib ? 5 : d.tamed ? 60 : d.model.legLen * d.scale * .75; if (dep > lim && !(d.inWater && dep <= gen.depthAt(d.pos.x, d.pos.z) + .3)) return false; const rise = (gen.heightAt(x, z) - d.pos.y) / L, near = gen.heightAt(d.pos.x + Math.sin(a) * 2.2, d.pos.z + Math.cos(a) * 2.2) - gen.heightAt(d.pos.x, d.pos.z); return rise < 1.25 && rise > -1.9 && near < 3.2;
  };
  const side = d.steerSide ||= Math.random() < .5 ? 1 : -1; if (d.stuck > .8) { d.steerSide = -side; d.stuck = 0; return yaw + side * 1.5; } if (ok(yaw)) return yaw; for (const o of [.45, .9, 1.4, 2, 2.7]) { if (ok(yaw + o * side)) return yaw + o * side; if (ok(yaw - o * side)) { d.steerSide = -side; return yaw - o * side; } } return yaw + Math.PI;
}
export function findWater(d) { const g = d.game.gen, o = rnd(0, 6.28); for (const r of [12, 25, 45, 70, 100]) for (let k = 0; k < 12; k++) { const a = o + k / 12 * 6.283, x = d.pos.x + Math.sin(a) * r, z = d.pos.z + Math.cos(a) * r, dep = g.depthAt(x, z); if (dep > .15 && dep < 3) return { x, z }; } return null; }
export const headingTo = (d, p) => Math.atan2(p.x - d.pos.x, p.z - d.pos.z);
