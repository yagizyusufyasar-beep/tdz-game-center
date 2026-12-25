// A split tower GLB keeps its original orientation. Angles here are world
// bearings (+Z toward +X), with the building's yaw added to the rest bearing.
import { effectiveRange, TOWER_SEA_REACH } from '../sim/game.js';

function visible(game, e) {
  return e && !e.dead && !e.aboard && !e.garrisoned && game.isEntityVisible(e);
}

export function makeCannon(game, v, part, mesh) {
  const g = {
    part, mesh, rest: 0, yaw: 0, x: 0, y: 0, z: 0, sx: 1, sy: 1,
    target: null, kick: -Infinity, hold: -Infinity, frame: -1, range: 0, best: Infinity,
    scan: game.time + ((Math.imul(v.id, 2654435761) >>> 0) / 4294967296) * .36
  };
  // One callback for the lifetime of this view. _near only reads the unit grid.
  g.visit = e => {
    const b = v.e;
    if (e.kind !== 'unit' || !game.isEnemy(b.owner, e.owner) || !visible(game, e)) return;
    const dx = Math.max(0, Math.abs(e.x - b.x) - b.size / 2), dz = Math.max(0, Math.abs(e.z - b.z) - b.size / 2);
    const d = dx * dx + dz * dz, range = g.range + (e.naval ? TOWER_SEA_REACH : 0);
    if (d <= range * range && (d < g.best || (d === g.best && e.id < g.target))) {
      g.best = d; g.target = e.id;
    }
  };
  return g;
}

// Use the very mesh glbTower fitted (including the sunken base), even when
// its root sleeps outside the scene graph. No matrixWorld refresh needed.
export function placeCannon(v) {
  const g = v.gun, m = g.mesh, r = v.root, rig = g.part.rig, p = rig.pivot;
  const a = r.rotation.y, s = Math.sin(a), c = Math.cos(a);
  g.sx = r.scale.x * m.scale.x; g.sy = r.scale.y * m.scale.y;
  g.x = r.position.x + (c * p[0] + s * p[2]) * g.sx;
  g.z = r.position.z + (c * p[2] - s * p[0]) * g.sx;
  g.y = r.position.y + m.position.y * r.scale.y + p[1] * g.sy;
  g.rest = a + rig.restYaw;
  if (g.hold === -Infinity) g.yaw = g.rest;
  return g;
}

// A new shot wins over pre-aim. Finish the turn under the flash, then freeze
// the unrecoiled tip for this projectile even as the target continues moving.
export function fireCannon(v, p, time, now, fx) {
  const g = placeCannon(v), rig = g.part.rig, m = rig.muzzle;
  g.target = p.targetId; g.scan = g.hold = time + 2.5; g.kick = now;
  g.yaw = Math.atan2(p.tx - g.x, p.tz - g.z);
  const a = g.yaw - rig.restYaw, s = Math.sin(a), c = Math.cos(a);
  const x = g.x + (c * m[0] + s * m[2]) * g.sx, y = g.y + m[1] * g.sy, z = g.z + (c * m[2] - s * m[0]) * g.sx;
  fx?.muzzle?.(x, y, z, Math.sin(g.yaw), Math.cos(g.yaw), true);
  return { x, y, z };
}

export function aimCannon(game, v, dt, now, matrix) {
  const g = v.gun, b = v.e, t = game.time;
  let target = game.entities.get(g.target);
  if (g.target != null && !visible(game, target)) { target = null; g.target = null; g.scan = t; }
  if (now !== g.kick) {
    // Shots normally come 2s apart. Give the last victim priority between
    // shots, then reacquire from visible units, staggered across towers.
    if (t >= g.scan) {
      g.scan = t + .36; g.target = null; g.best = Infinity;
      if (!game.isPeace()) {
        g.range = effectiveRange('building', 'tower', game.players[b.owner]);
        game._near(b.x, b.z, g.range + TOWER_SEA_REACH + b.size / 2 + 1, g.visit);
      }
      target = game.entities.get(g.target);
      if (target) g.hold = t + 2.5;
    }
    const goal = target ? Math.atan2(target.x - g.x, target.z - g.z) : t < g.hold ? g.yaw : g.rest;
    if (goal !== g.yaw) {
      const d = goal - g.yaw, turn = Math.atan2(Math.sin(d), Math.cos(d));
      g.yaw = Math.abs(turn) < .001 ? goal : g.yaw + turn * (1 - Math.exp(-(target ? 12 : 5) * dt));
    }
    if (!target && t >= g.hold && g.yaw === g.rest) g.hold = -Infinity;
  }
  // The carriage and barrel are fused. Roll back along the deck, then settle.
  const age = now - g.kick, u = (age - .055) / .245;
  const back = age >= .3 ? 0 : .033 * g.sx * (age < .055 ? Math.sin(age / .055 * Math.PI / 2) : 1 - u * u * (3 - 2 * u));
  const a = g.yaw - g.part.rig.restYaw, s = Math.sin(a) * g.sx, c = Math.cos(a) * g.sx;
  matrix.set(c, 0, s, g.x - Math.sin(g.yaw) * back,
             0, g.sy, 0, g.y,
             -s, 0, c, g.z - Math.cos(g.yaw) * back,
             0, 0, 0, 1);
}
