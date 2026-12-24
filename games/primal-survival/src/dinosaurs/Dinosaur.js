import * as THREE from 'three';
import { SPECIES } from './SpeciesDatabase.js';
import { instantiate } from './DinosaurModel.js';
import { DinosaurAnimator } from './DinosaurAnimator.js';
import { DinosaurStats, rollTint, tintColor } from './DinosaurStats.js';
import { DinosaurAI } from './DinosaurAI.js';
import { DinosaurTaming } from './DinosaurTaming.js';
import { Inventory } from '../items/Item.js';
import { ATTACKS } from './Attacks.js';
import { clamp, damp, lerp, rnd, uid, wrapAngle, turnToward, pick } from '../core/Utils.js';
const _v = new THREE.Vector3();

export class Dinosaur {
  constructor(game, o) {
    this.game = game; this.kind = 'dino'; this.sp = o.species; this.def = SPECIES[o.species]; this.id = o.id || uid(); this.sex = o.sex || (Math.random() < .5 ? 'M' : 'F');
    this.stats = o.stats ? DinosaurStats.from(o.species, o.stats) : new DinosaurStats(o.species, o.level || 1, o.points);
    this.tint = o.tint || rollTint(); this.growth = o.growth ?? 1; this.alpha = !!o.alpha; this.size = o.size || rnd(.93, 1.07) * (this.alpha ? 1.45 : 1);
    this.inst = instantiate(this.sp, this.alpha ? new THREE.Color(1.5, .55, .4) : tintColor(THREE, this.tint)); this.model = this.inst.M; this.root = this.inst.root; this.anim = new DinosaurAnimator(this.inst); game.sm.scene.add(this.root);
    this.pos = this.root.position; this.pos.set(...(o.pos || [0, 0, 0])); this.yaw = o.yaw ?? rnd(0, 6.28); this.vel = new THREE.Vector3(); this.speed = 0; this.vy = 0; this.pitch = 0; this.turnRate = 0; this.waterY = 0; this.inWater = false;
    this.home = new THREE.Vector3(...(o.home || this.pos.toArray())); this.mode = this.def.group === 'aquatic' ? 'swim' : 'ground'; this.want = { yaw: this.yaw, speed: 0, y: null }; this.pose = 'stand'; this.attack = null; this.cd = {}; this.atkCd = 0; this.jaw = 0; this.look = [0, 0]; this.fxT = {};
    this.zone = o.zone || null; this.rider = null; this.herdId = o.herdId || null; this.distP = 0; this.stepAcc = 0; this.corpse = null; this.dead = false;
    this.tamed = !!o.tamed; this.name = o.name || this.def.name; this.stance = o.stance || 'neutral'; this.order = o.order || { mode: 'follow' }; this.saddle = o.saddle || null; this.imprint = o.imprint || 0; this.generation = o.generation || 0; this.mutations = o.mutations || 0; this.parents = o.parents || null; this.eff = o.eff ?? 1;
    this.breedReady = o.breedReady || 0; this.mating = !!o.mating; this.kills = o.kills || 0; this.careT = o.careT || 0; this.careNeed = o.careNeed || null; this.eggT = o.eggT ?? rnd(150, 300);
    this.inv = new Inventory(game, 24); if (o.inv) this.inv.load(o.inv);
    this.hp = o.hp ?? this.max('hp'); this.sta = this.max('sta'); this.food = o.food ?? this.max('food') * rnd(.45, 1); this.torpor = o.torpor || 0; this.unconscious = !!o.unconscious; this.bleed = 0; this.stunT = 0; this.fearT = 0; this.blindT = 0;
    this.taming = new DinosaurTaming(this, o.taming); this.ai = new DinosaurAI(this); this.applyScale(); this.refreshSaddle(); this.place();
  }
  max(k) { return this.stats.max(k) * (this.alpha && k !== 'speed' ? (k === 'hp' ? 3.2 : 1.35) : 1) * (this.growth < 1 && k !== 'speed' ? lerp(.12, 1, this.growth) : 1) * (k === 'dmg' ? 1 + this.imprint * .2 : 1); }
  get scale() { return this.size * lerp(.16, 1, this.growth); }
  get level() { return this.stats.totalLevel; }
  get length() { return this.model.length * this.scale; }
  get radius() { return this.model.radius * this.scale; }
  get height() { return this.model.height * this.scale; }
  get front() { return this.model.headZ * this.scale; }
  get maxTorpor() { return this.stats.torpor * (this.alpha ? 9 : 1); }
  get stage() { return this.growth >= 1 ? 'Adult' : this.growth < .15 ? 'Baby' : this.growth < .5 ? 'Juvenile' : 'Adolescent'; }
  get carried() { return this.inv.weight() * (this.sp === 'bronto' || this.sp === 'quetzal' ? .7 : 1); }
  get label() { return this.king ? 'The Old King' : (this.alpha ? 'Alpha ' : '') + (this.tamed ? this.name : this.def.name); }
  runSpeed() {
    const m = this.stats.max('speed'); let s = this.def.run * m; if (this.mode === 'fly') s = this.def.fly * m; else if (this.inWater) s = this.def.swim ? this.def.swim * m : s * .42;
    if (this.growth < 1) s *= lerp(.45, 1, this.growth); if (this.tamed && this.carried > this.max('weight')) s *= .25; if (this.fxT.slow > 0) s *= .6; return s;
  }
  applyScale() { this.inst.inner.scale.setScalar(this.scale); }
  headPos(out = new THREE.Vector3()) { return this.inst.bones.head.getWorldPosition(out); }
  center(out = new THREE.Vector3()) { return out.copy(this.pos).setY(this.pos.y + (this.unconscious || this.dead ? this.radius : this.model.def.spine[this.model.def.hip ?? 4][1] * this.scale)); }
  hostileTo(e) { if (e === this || e.dead) return false; if (e.kind === 'player') return !this.tamed; return e.kind === 'dino' && (this.tamed !== e.tamed || !this.tamed); }

  update(dt) {
    for (const k in this.cd) this.cd[k] -= dt; for (const k in this.fxT) this.fxT[k] -= dt; this.atkCd -= dt; this.stunT -= dt; this.fearT -= dt; this.blindT -= dt; const near = this.distP < 140;
    if (this.dead) {
      this.pose = 'dead'; this.corpse.t -= dt;
      if (this.corpse.t <= 0 || this.corpse.hp <= 0 || this.corpse.meat <= 0) { this.corpse.sink = (this.corpse.sink || 0) + dt; this.pos.y -= dt * .5; if (this.corpse.sink > 3) this.gone = true; } else this.settle(dt);
      if (near) this.animate(dt); return;
    }
    this.metabolism(dt); if (this.dead) return;
    if (this.unconscious) { this.pose = 'ko'; this.want.speed = 0; this.taming.update(dt); }
    else if (this.rider) this.pose = 'stand'; else if (this.stunT > 0) this.want.speed = 0; else this.ai.update(dt);
    if (this.dead) return; this.updateAttack(dt); this.move(dt); if (near || this.rider) this.animate(dt);
  }
  metabolism(dt) {
    const mx = this.max('hp');
    if (this.bleed > 0) { this.bleed -= dt; this.hurt(mx * .012 * dt, { silent: true, from: this.bleedFrom, type: 'bleed' }); if (this.dead) return; if (Math.random() < dt * 3) this.game.fx.blood(this.center(_v), 1); }
    if (this.torpor > 0) { this.torpor = Math.max(0, this.torpor - dt * (this.unconscious ? .22 + this.maxTorpor * .0009 : this.maxTorpor * .02)); if (this.unconscious && this.torpor <= 0) this.wake(); }
    this.food = Math.max(0, this.food - dt * this.max('food') * (this.growth < .5 && this.tamed ? .0042 : this.tamed ? .0009 : .003));
    if (this.tamed) { if (this.food < this.max('food') * .75) this.eatFromInventory(); if (this.food <= 0) { this.hurt(mx * .004 * dt, { silent: true, type: 'starve' }); if (this.dead) return; } }
    if (this.food > 0 && this.hp < mx && !(this.fxT.combat > 0)) this.hp = Math.min(mx, this.hp + mx * dt * (this.tamed ? .0035 : .006) * (this.pose === 'sleep' ? 2 : 1) * (this.sp === 'spino' && this.inWater ? 3 : 1));
    if (!this.rider || this.want.speed < .5) this.sta = Math.min(this.max('sta'), this.sta + dt * this.max('sta') * (this.mode === 'fly' ? .02 : .06));
    if (this.growth < 1 && this.tamed) this.game.breeding.grow(this, dt); if (this.tamed && this.growth >= 1) this.passivePerks(dt);
    this.jaw = damp(this.jaw, 0, 4, dt);
  }
  passivePerks(dt) {
    const g = this.game;
    if (this.def.lays && this.sex === 'F') { this.eggT -= dt; if (this.eggT <= 0) { this.eggT = rnd(240, 420); this.inv.add('egg', 1); if (this.distP < 60) g.ui.notify(`${this.name} laid an egg`, 'item'); } }
    if (this.sp === 'moschops') { this.eggT -= dt; if (this.eggT <= 0) { this.eggT = rnd(120, 220); this.inv.add(Math.random() < .5 ? 'rare_mushroom' : 'mushroom', 1); } }
    if (this.sp === 'parasaur' && this.distP < 60 && !(this.cd.alarm > 0)) { const t = g.dinos.list.find(d => !d.tamed && !d.dead && !d.unconscious && d.def.group === 'carnivore' && d.ai.target && d.pos.distanceTo(this.pos) < 55 && (d.ai.target === g.player || d.ai.target.tamed)); if (t) { this.cd.alarm = 25; this.call(1); g.ui.notify(`${this.name} sounds the alarm: ${t.def.name} nearby!`, 'warn'); } }
  }
  accepts(id) { const f = this.game.items[id]?.feed; return !!f && (f === 'any' || this.def.diet === 'omni' || f === (this.def.diet === 'meat' ? 'meat' : 'herb')); }
  eatFromInventory() {
    const eat = inv => { for (const s of inv.slots) if (s && this.accepts(s.id)) { const v = this.game.items[s.id].foodValue; this.food = Math.min(this.max('food'), this.food + v * 2.4); this.hp = Math.min(this.max('hp'), this.hp + v * .5); inv.remove(s.id, 1); return true; } return false; };
    if (eat(this.inv)) return true; const tr = this.game.building.nearestTrough(this.pos, 22); return tr ? eat(tr.inv) : false;
  }

  // ---- movement ----
  setMove(yaw, speed, y = null) { this.want.yaw = yaw; this.want.speed = speed; this.want.y = y; }
  move(dt) {
    const g = this.game, w = this.want, rush = this.attack && ATTACKS[this.attack.type].rush; const tr = clamp(7 / Math.sqrt(this.length), 1, 5) * (this.def.agile || 1) * (this.mode === 'fly' ? .65 : 1) * (rush ? .35 : 1), old = this.yaw;
    if (this.stunT <= 0 && !this.unconscious) this.yaw = turnToward(this.yaw, w.yaw, tr * dt * (this.rider ? 1 : clamp(.5 + Math.abs(wrapAngle(w.yaw - this.yaw)), .5, 1.3))); this.turnRate = wrapAngle(this.yaw - old) / Math.max(dt, .001);
    let ws = w.speed; if (rush) ws = this.runSpeed() * rush * (this.attack.k < .25 ? .35 : 1); else if (this.attack && !this.rider && !(this.attack.target?.speed > 2.5 || this.attack.target?.speed2D > 2.5)) ws *= .25; if (!this.rider && Math.abs(wrapAngle(w.yaw - this.yaw)) > .9) ws *= .35;
    this.speed = damp(this.speed, ws, Math.abs(ws) > Math.abs(this.speed) ? 3 : 5, dt); const px = this.pos.x, pz = this.pos.z; this.pos.x += (Math.sin(this.yaw) * this.speed + this.vel.x) * dt; this.pos.z += (Math.cos(this.yaw) * this.speed + this.vel.z) * dt; this.vel.multiplyScalar(Math.exp(-dt * 3.2));
    const cave = this.zone, gen = g.gen; if (!cave) { this.pos.x = clamp(this.pos.x, -1515, 1515); this.pos.z = clamp(this.pos.z, -1515, 1515); }
    this.waterY = g.waterLevelAt(this.pos); let gy = g.groundAt(this.pos.x, this.pos.z, this.pos.y + 1.2 + this.radius * .3); const depth = this.waterY - gy, swimD = Math.max(.35, this.model.legLen * this.scale * .85);
    if (this.def.group === 'aquatic') {
      if (depth < Math.max(.9, this.radius * 1.25)) { this.pos.x = px; this.pos.z = pz; gy = g.groundAt(px, pz, this.pos.y + 2); this.speed *= .5; }
      this.inWater = true; this.mode = 'swim'; const lo = gy + this.radius * 1.2, hi = Math.max(lo, this.waterY - this.radius * .9), oy = this.pos.y;
      this.pos.y = clamp(damp(this.pos.y, clamp(this.unconscious ? hi : w.y ?? this.pos.y, lo, hi), this.rider ? 6 : 1.1, dt), lo, hi); this.vy = damp(this.vy, (this.pos.y - oy) / Math.max(dt, .001), 6, dt); this.pitch = damp(this.pitch, clamp(-this.vy / Math.max(3, this.speed), -.7, .7), 4, dt);
    } else if (this.mode === 'fly') {
      const floor = Math.max(gy, this.waterY); this.vy = this.unconscious ? this.vy - dt * 14 : damp(this.vy, w.y != null ? clamp((w.y - this.pos.y) * 1.2, -9, 5.5) : 0, 2.5, dt); this.pos.y += this.vy * dt; this.inWater = false; this.pitch = 0;
      if (this.pos.y < floor + .15) { this.pos.y = floor + .1; if (this.vy <= .2 && depth < 1) this.land(); else this.vy = Math.max(0, this.vy); }
    } else {
      this.inWater = depth > swimD;
      if (this.inWater) { this.pos.y = damp(this.pos.y, Math.max(gy, this.waterY - swimD * (this.unconscious ? .3 : 1)), 6, dt); this.mode = 'swim'; this.vy = 0; }
      else { this.mode = 'ground'; if (this.pos.y - gy > .5) { this.vy -= 22 * dt; this.pos.y = Math.max(gy, this.pos.y + this.vy * dt); if (this.pos.y <= gy) { if (this.vy < -16) this.hurt(-(this.vy + 16) * 12, { type: 'fall' }); this.vy = 0; } } else { this.pos.y = damp(this.pos.y, gy, 14, dt); this.vy = 0; } }
      let tp = 0; if (!cave && this.distP < 90 && !this.inWater) { const L = this.length * .22, sx = Math.sin(this.yaw) * L, cz = Math.cos(this.yaw) * L; tp = clamp(-Math.atan2(gen.heightAt(this.pos.x + sx, this.pos.z + cz) - gen.heightAt(this.pos.x - sx, this.pos.z - cz), L * 2) * (this.anim.quad ? .8 : .3), -.5, .5); } this.pitch = damp(this.pitch, tp, 5, dt);
    }
    if (this.mode !== 'fly' || this.pos.y - gy < 3) this.collide(px, pz, dt);
    if (this.speed > .4 && this.distP < 70 && this.mode === 'ground') { this.stepAcc += this.speed * dt; if (this.stepAcc > this.model.legLen * this.scale * (this.speed > this.def.walk * 2 ? 1.5 : .8)) { this.stepAcc = 0; this.footstep(); } }
    this.place();
  }
  place() { this.root.rotation.set(0, this.yaw, 0); this.inst.inner.rotation.x = this.pitch; }
  settle(dt) {
    const gy = this.game.groundAt(this.pos.x, this.pos.z, this.pos.y + 2), t = this.def.group === 'aquatic' ? Math.min(this.waterY - .3, this.pos.y + .4 * dt) : gy;
    if (this.pos.y > t + .05) { this.vy -= 18 * dt; this.pos.y = Math.max(t, this.pos.y + this.vy * dt); } else this.pos.y = damp(this.pos.y, t, 6, dt); this.pos.x += this.vel.x * dt; this.pos.z += this.vel.z * dt; this.vel.multiplyScalar(Math.exp(-dt * 4)); this.place();
  }
  footstep() {
    const g = this.game; if (this.radius > .8) { g.audio.play('step_big', this.pos, clamp(this.radius * .6, .2, 1.4)); if (this.def.shake && this.distP < 32) g.camera.shake(this.def.shake * .2 * (1 - this.distP / 32)); if (this.distP < 45) g.fx.dust(this.pos, this.radius); } else if (this.distP < 18) g.audio.play('step_small', this.pos, .3);
    g.fx.footprint(this.pos, this.yaw, clamp(this.model.legLen * this.scale * .22, .1, .9));
  }
  collide(px, pz, dt) {
    const g = this.game; this.blocked = Math.max(0, (this.blocked || 0) - dt); this.hitWall = Math.max(0, (this.hitWall || 0) - dt); if (this.zone) { g.caves.resolve(this.pos, Math.min(2.2, this.radius * .8), this.height * .4); return; }
    const r = this.radius * .75, q = g.colliders.query(this.pos.x, this.pos.z, r + 4, this._q ||= []);
    for (const c of q) { if (c.y1 < this.pos.y + .25 * this.height || c.y0 > this.pos.y + this.height || (r > 1.1 && c.r < .5)) continue; const dx = this.pos.x - c.x, dz = this.pos.z - c.z, d = Math.hypot(dx, dz), m = r + c.r; if (d < m && d > .001) { this.pos.x += dx / d * (m - d); this.pos.z += dz / d * (m - d); this.blocked = .5; } }
    if (g.building.resolve(this.pos, Math.max(.3, r), this.height * .5, .6)) this.blocked = this.hitWall = .6;
    this.stuck = this.def.group !== 'aquatic' && !this.rider && this.speed > 1 && Math.hypot(this.pos.x - px, this.pos.z - pz) < this.speed * dt * .25 ? (this.stuck || 0) + dt : 0;
  }
  takeOff() { if (this.def.group !== 'flyer' || this.mode === 'fly' || this.growth < .5) return; this.mode = 'fly'; this.vy = 4; this.pos.y += .3; this.pose = 'stand'; this.game.audio.play('flap', this.pos, .8); }
  land() { this.mode = 'ground'; this.vy = 0; this.game.fx.dust(this.pos, .6); }
  animate(dt) {
    this._skip = (this._skip || 0) + dt; if (this.distP > 60 && !this.rider && (this.game.frame + this.stats.level) % 2) return; const d = this._skip; this._skip = 0, this._at ||= {};
    const at = this.attack; if (at) Object.assign(this._at, { type: at.type, k: at.k, side: at.side, both: at.both });
    this.anim.update(d, { speed: Math.abs(this.speed), turn: this.turnRate, mode: this.mode, pose: this.pose, attack: at ? this._at : null, look: this.look, jaw: this.jaw, scale: this.scale, growth: this.growth, vy: this.vy, glide: this.mode === 'fly' && this.vy < .6 && this.speed > this.def.fly * .55 });
    const geo = this.distP < 34 + this.length * 3 ? this.model.hi.geometry : this.model.lo.geometry; if (this.inst.mesh.geometry !== geo) this.inst.mesh.geometry = geo; this.inst.mesh.castShadow = this.distP < 110; const u = this.inst.mat.userData.u.uFlashC.value; if (u.r > .001) u.multiplyScalar(Math.exp(-d * 9));
  }

  // ---- combat ----
  reach(type = 'bite') { const A = ATTACKS[type]; return (A.all && this.def.reachBack ? Math.max(this.front, this.length * .42) : this.front) + A.range * Math.sqrt(this.scale); }
  startAttack(type, target) {
    if (this.attack || this.atkCd > 0 || this.cd[type] > 0 || this.growth < .3) return false; const A = ATTACKS[type]; this.attack = { type, k: 0, target, side: Math.random() < .5 ? -1 : 1, both: Math.random() < .4, done: false }; if (A.cd) this.cd[type] = A.cd; this.atkCd = A.dur + (this.rider ? .15 : rnd(.35, .9));
    if (type === 'roar') this.call(1.5); else if (Math.random() < .5) this.call(.6); this.game.audio.play('whoosh', this.pos, clamp(this.radius, .3, 1)); return true;
  }
  updateAttack(dt) {
    const a = this.attack; if (!a) return; const A = ATTACKS[a.type]; a.k += dt / A.dur;
    if (!a.done && A.rush && a.k > .25) { if (a.target ? this.contact(a.target, 1) : this.rider && a.k > .3) { a.done = true; this.impact(a, A); } } else if (!a.done && !A.rush && a.k > .45) { a.done = true; this.impact(a, A); } if (a.k >= 1) this.attack = null;
  }
  contact(t, pad) { return Math.hypot(t.pos.x - this.pos.x, t.pos.z - this.pos.z) < this.front + pad * Math.sqrt(this.scale) + (t.radius || .4) * .8 && Math.abs(t.pos.y - this.pos.y) < this.height + 1.5; }
  damage() { let d = this.max('dmg'); if (this.def.nocturnal && this.game.time.isNight) d *= 1.25; if (this.def.pack && this.tamed) d *= 1 + Math.min(.4, .1 * this.game.dinos.countNear(this, 25)); return d; }
  impact(a, A) {
    const g = this.game;
    if (A.fear) { for (const d of g.dinos.list) if (d !== this && !d.dead && this.hostileTo(d) && d.pos.distanceTo(this.pos) < 32 && d.max('hp') < this.max('hp') * .8) { d.fearT = 5; d.ai.threat = this; } if (!this.tamed && g.player.pos.distanceTo(this.pos) < 30) { g.camera.shake(.7); g.player.addEffect('fear', 4); } return; }
    if (A.ranged) { if (a.target) g.combat.spit(this, a.target, this.damage() * A.mul); return; }
    if (this.def.aoe && A.all) { g.fx.shock(this.pos, this.radius * 2); g.camera.shakeAt(this.pos, .9, 40); }
    const hits = [];
    if (A.all || this.rider) {
      for (const t of g.combat.targets(this)) { const dx = t.pos.x - this.pos.x, dz = t.pos.z - this.pos.z, d = Math.hypot(dx, dz) - (t.radius || .4) * .8, an = Math.abs(wrapAngle(Math.atan2(dx, dz) - this.yaw)); if (d < this.reach(a.type) && (an < A.arc || d < 1) && Math.abs(t.pos.y - this.pos.y) < this.height + 2) hits.push(t); }
      if (!A.all) { hits.sort((p, q) => p.pos.distanceToSquared(this.pos) - q.pos.distanceToSquared(this.pos)); hits.length = Math.min(1, hits.length); }
    } else if (a.target && !a.target.dead && Math.hypot(a.target.pos.x - this.pos.x, a.target.pos.z - this.pos.z) < this.reach(a.type) * 1.12 + (a.target.radius || .4) && Math.abs(a.target.pos.y - this.pos.y) < this.height + 1.6) hits.push(a.target);
    for (const t of hits) g.combat.apply(t, { amount: this.damage() * A.mul * rnd(.88, 1.12), from: this, owner: this.tamed ? 'player' : null, type: a.type, knock: (this.def.knock || 2) * (A.knock || .35), dir: Math.atan2(t.pos.x - this.pos.x, t.pos.z - this.pos.z), bleed: this.def.bleed ? 5 : 0, stun: a.type === 'headbutt' ? this.def.stun || 0 : 0, torpor: a.type === 'headbutt' ? this.def.torporHit || 0 : 0, pin: A.pin });
    if (this.rider) g.gathering.dinoHarvest(this, this.reach(a.type) + 1);
    else if (!hits.length && this.hitWall > 0 && !this.tamed) { const st = g.building.nearestStructure(this.pos, this.reach(a.type) + 1.5); if (st) g.building.damage(st, this.damage() * .8); }
  }
  hurt(amount, info = {}) {
    if (this.dead || (this.tamed && info.owner === 'player')) return 0; const g = this.game; if (this.def.armor && !['bleed', 'starve', 'fall'].includes(info.type) && !info.crit) amount *= 1 - this.def.armor; this.hp -= amount; if (this.unconscious && !info.silent) this.taming.onDamaged(amount);
    if (!info.silent) { this.anim.flinch = Math.min(1, .3 + amount / this.max('hp') * 4); this.inst.mat.userData.u.uFlashC.value.setRGB(.28, .03, .02); this.fxT.combat = 8; if (this.pose === 'sleep') this.pose = 'stand'; if (Math.random() < .55) this.call(.8, true); }
    if (info.torpor) this.addTorpor(info.torpor); if (info.bleed) { this.bleed = Math.max(this.bleed, info.bleed); this.bleedFrom = info.from; } if (info.stun) this.stunT = Math.max(this.stunT, info.stun / Math.max(.6, Math.sqrt(this.radius)));
    if (info.knock) { const k = info.knock / Math.max(.6, this.radius * 1.6); this.vel.x += Math.sin(info.dir) * k; this.vel.z += Math.cos(info.dir) * k; }
    if (this.hp <= 0) this.die(info); else if (!info.silent && info.from && !this.unconscious) this.ai.onAttacked(info.from, amount); return amount;
  }
  addTorpor(t) { if (this.tamed || this.dead || this.alpha) return; this.torpor = Math.min(this.maxTorpor * 1.05, this.torpor + t); if (!this.unconscious && this.torpor >= this.maxTorpor) this.knockOut(); }
  knockOut() { this.unconscious = true; this.attack = null; this.ai.reset(); this.pose = 'ko'; this.speed = 0; this.call(.7); this.taming.begin(); this.game.events.emit('knockout', this); }
  wake() { this.unconscious = false; this.pose = 'stand'; this.torpor = 0; this.taming.fail(); this.ai.wakeUp(); }
  die(info = {}) {
    const g = this.game; this.dead = true; this.hp = 0; this.attack = null; this.unconscious = false; this.pose = 'dead'; this.vy = 0; if (this.mode === 'fly') this.mode = 'ground'; const sz = Math.pow(this.def.hp * .5 + this.model.length * 12, .62) * Math.max(.15, this.growth);
    this.corpse = { t: 210, hp: 60 + sz * 3, max: 60 + sz * 3, meat: Math.max(1, sz * .75), hide: Math.max(1, sz * .55) }; if (this.rider) g.riding.dismount(true); this.call(1.2, true); g.events.emit('death', this, info);
    if (this.tamed) { g.ui.notify(`${this.name} was killed`, 'bad'); g.dinos.logLoss(this); const inv = this.inv.slots.filter(Boolean); if (inv.length) g.loot.bag(this.pos, inv, this.name + "'s pack"); }
  }
  call(vol = 1, pain) { const [kind, f] = [this.def.call[1], this.def.call[0]]; if (kind === 'none' || this.cd.call > 0 || this.distP > 160) return; this.cd.call = pain ? .7 : 1.4; this.jaw = .5; this.game.audio.creature(kind, f * (this.growth < 1 ? lerp(2.6, 1, this.growth) : 1) / Math.sqrt(this.size), this.pos, vol * clamp(.5 + this.radius * .5, .4, 1.6), pain); }
  // Segment test against the body spheres → {t, head}
  raycast(a, b, pad = 0) {
    const s = this.scale, c = Math.cos(this.yaw), sn = Math.sin(this.yaw), tl = p => { const x = p.x - this.pos.x, z = p.z - this.pos.z; return [(x * c - z * sn) / s, (p.y - this.pos.y) / s, (x * sn + z * c) / s]; }, A = tl(a), E = tl(b), d = [E[0] - A[0], E[1] - A[1], E[2] - A[2]], L2 = d[0] ** 2 + d[1] ** 2 + d[2] ** 2 || 1e-6, low = this.unconscious || this.dead; let best = null;
    for (const q of this.model.spheres) { const qy = low ? this.model.radius * .9 : q.y, qx = low ? -q.y * this.anim.rollSide * .7 : 0, r = q.r + pad / s, m = [qx - A[0], qy - A[1], q.z - A[2]], t = clamp((m[0] * d[0] + m[1] * d[1] + m[2] * d[2]) / L2), e = (m[0] - d[0] * t) ** 2 + (m[1] - d[1] * t) ** 2 + (m[2] - d[2] * t) ** 2; if (e < r * r) { const tt = Math.max(0, t - Math.sqrt((r * r - e) / L2)); if (!best || tt < best.t) best = { t: tt, head: q.head && !low }; } } return best;
  }

  // ---- ownership ----
  setTamed(eff = 1) {
    this.tamed = true; this.unconscious = false; this.torpor = 0; this.pose = 'stand'; this.eff = eff; this.stats.bonus = eff; const extra = Math.round(this.stats.level * .5 * eff); for (let i = 0; i < extra; i++) this.stats.points[pick(['hp', 'sta', 'weight', 'dmg', 'food'])]++; this.stats.level += extra;
    this.hp = this.max('hp'); this.food = this.max('food') * .7; this.order = { mode: 'follow' }; this.stance = 'neutral'; this.home.copy(this.pos); this.herdId = null; this.nest = null; this.ai.reset();
  }
  refreshSaddle() { if (this.saddleMesh) { this.saddleMesh.parent?.remove(this.saddleMesh); this.saddleMesh = null; } if (!this.saddle) return; const m = this.saddleMesh = this.game.itemModels.saddle(this.saddle), [y, z] = this.seatLocal(), s = this.model.seat; m.position.set(0, y, z); m.scale.set(s.w * 1.02, clamp(s.w, .22, 1.3), clamp(s.w * 1.1, .3, 1.2)); this.inst.bones[s.bone].add(m); }
  seatLocal() { const s = this.model.seat, rest = this.model.hi.bones.find(q => q.name === s.bone).p; return [s.y - rest[1], s.z - rest[2]]; }
  seatWorld(out) { const [y, z] = this.seatLocal(); return this.inst.bones[this.model.seat.bone].localToWorld(out.set(0, y, z)); }
  serialize() {
    const r = v => Math.round(v * 100) / 100; return { species: this.sp, id: this.id, sex: this.sex, stats: this.stats.serialize(), tint: this.tint, growth: this.growth >= 1 ? 1 : Math.round(this.growth * 1e4) / 1e4, size: r(this.size), pos: this.pos.toArray().map(r), home: this.home.toArray().map(r), yaw: r(this.yaw), hp: r(this.hp), food: r(this.food), torpor: r(this.torpor), unconscious: this.unconscious, tamed: this.tamed, name: this.name, stance: this.stance, order: this.order, saddle: this.saddle, imprint: r(this.imprint), generation: this.generation, mutations: this.mutations, parents: this.parents, eff: r(this.eff), breedReady: r(this.breedReady), mating: this.mating, kills: this.kills, careT: r(this.careT), careNeed: this.careNeed, eggT: r(this.eggT), inv: this.inv.serialize(), zone: this.zone, taming: this.taming.serialize() };
  }
  dispose() { this.game.sm.scene.remove(this.root); this.inst.mesh.skeleton.dispose(); this.inst.mat.dispose(); }
}
