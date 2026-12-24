import { clamp, dist2D, rnd, wrapAngle, pick } from '../core/Utils.js';
import { ATTACKS } from './Attacks.js';
import { PREDATOR, isPrey, perceives, findTarget, steer, findWater, headingTo } from './DinosaurBehavior.js';
// Finite state machine. think*() picks the state a few times per second, act() runs the current state every frame.
export const STATE_LABEL = { idle: 'Resting', roam: 'Roaming', eat: 'Eating', drink: 'Drinking', sleep: 'Sleeping', investigate: 'Investigating', flee: 'Fleeing', chase: 'Hunting', attack: 'Attacking', defend: 'Defending', warn: 'Warning', follow: 'Following', home: 'Returning home', stay: 'Staying', moveTo: 'Moving', guard: 'Guarding', beg: 'Curious' };
export class DinosaurAI {
  constructor(d) { this.d = d; this.g = d.game; this.state = 'idle'; this.stateT = 0; this.t = rnd(0, 3); this.think = rnd(0, .5); this.target = null; this.threat = null; this.goal = null; this.thirst = rnd(0, 80); this.anger = 0; this.chaseT = 0; this.lost = 0; this.warned = 0; this.crowd = 0; this.slot = Math.random() * 6.28; this.heading = d.yaw; this.navT = 0; this.navH = d.yaw; this.airT = rnd(15, 40); this.alt = 18; }
  reset() { this.set('idle'); this.target = this.threat = this.goal = null; this.anger = 0; }
  set(s, t = 0) { if (this.state !== s) { this.state = s; this.stateT = 0; this.d.pose = 'stand'; this.drinking = undefined; } this.t = t; }
  fights() { return !['skittish', 'oblivious', 'friendly', 'curious'].includes(this.d.def.temper) && this.d.growth > .3; }
  wakeUp() { this.reset(); const p = this.g.player; if (this.d.pos.distanceTo(p.pos) < 40) { if (this.fights()) { this.engage(p); this.anger = 30; } else this.flee(p, 9); } }
  engage(t) { if (!t || t.dead || t === this.target || (this.d.def.group !== 'flyer' && t.mode === 'fly')) return; this.target = t; this.chaseT = 0; this.lost = 0; this.d.pose = 'stand'; this.set('chase'); if (!this.d.tamed && Math.random() < .8) this.d.call(1); }
  flee(from, t = 6) { this.threat = from; this.target = null; if (this.d.def.group === 'flyer') this.d.takeOff(); this.set('flee', t + rnd(0, 3)); }
  onAttacked(from) {
    const d = this.d; this.anger = 25;
    if (d.tamed) { if (d.stance !== 'passive' && from.kind !== 'player' && !this.target) this.engage(from); for (const o of this.g.dinos.tames()) if (o !== d && !o.ai.target && o.stance !== 'passive' && !o.rider && o.growth > .5 && o.pos.distanceTo(d.pos) < 35 && from.kind === 'dino') o.ai.engage(from); return; }
    const herd = this.g.dinos.herd(d), low = d.hp < d.max('hp') * (d.def.temper === 'apex' || d.alpha ? .05 : .25);
    if (this.fights() && !low && !(d.def.temper === 'wary' && d.hp < d.max('hp') * .55)) { this.engage(from); for (const o of herd) if (o !== d && !o.unconscious && o.ai.fights() && o.pos.distanceTo(d.pos) < 45) o.ai.engage(from); }
    else { this.flee(from, 10); for (const o of herd) if (o !== d && !o.unconscious && o.pos.distanceTo(d.pos) < 45) o.ai.flee(from, 7); }
  }
  hear(pos, radius, kind) {
    const d = this.d; if (d.dead || d.unconscious || d.tamed || this.target || d.taming.passiveCalm) return; const ds = d.pos.distanceTo(pos); if (ds > radius) return; if (d.pose === 'sleep') { if (ds > radius * .5) return; this.set('idle', 1); }
    if (PREDATOR(d) && kind !== 'crash') { this.goal = { x: pos.x + rnd(-4, 4), z: pos.z + rnd(-4, 4) }; this.set('investigate', 14); } else if (d.def.temper === 'skittish' && ds < radius * .7) this.flee({ pos: pos.clone(), kind: 'noise' }, 5);
  }
  update(dt) {
    const d = this.d; this.stateT += dt; this.t -= dt; this.think -= dt; this.thirst += dt; this.anger -= dt;
    if (this.think <= 0) {
      this.think = d.distP < 60 ? rnd(.22, .4) : rnd(.6, 1); const T = this.target;
      if (T && (T.dead || T.gone || (T.kind === 'dino' && T.unconscious && !d.tamed))) { this.target = null; if (T.dead && T.corpse && PREDATOR(d) && !d.tamed) { this.goal = T; this.set('eat', rnd(9, 16)); } else this.set('idle', 1); }
      if (d.tamed) this.thinkTame(); else this.thinkWild();
    }
    this.act(dt); const L = this.target || (this.state === 'warn' || this.state === 'beg' ? this.g.player : null);
    if (L) { d.look[0] = clamp(wrapAngle(headingTo(d, L.pos) - d.yaw), -1.1, 1.1); d.look[1] = clamp((L.pos.y - d.pos.y - d.height * .5) / Math.max(4, dist2D(d.pos, L.pos)), -.5, .4); } else if (Math.random() < .006) d.look = [rnd(-.8, .8), rnd(-.2, .3)];
  }

  // ---------- wild decision making ----------
  thinkWild() {
    const d = this.d, g = this.g, p = g.player, def = d.def, hunger = 1 - d.food / d.max('food'), same = p.zone === d.zone, pd = same && !p.dead ? dist2D(d.pos, p.pos) : 1e9, night = g.time.isNight, body = p.mount || p;
    if (d.fearT > 0 && this.state !== 'flee') return this.flee(this.threat || p, d.fearT); if (this.state === 'flee') { if (this.t <= 0) this.set('idle', 2); return; } if (this.target) return this.pursuit();
    const pred = !PREDATOR(d) || def.group === 'aquatic' ? findTarget(d, 32, o => PREDATOR(o) && !o.unconscious && o.pose !== 'sleep' && (!o.tamed || o.ai.target === d) && isPrey(o, d)) : null;
    if (pred) {
      const pdist = pred.pos.distanceTo(d.pos); if (!this.fights() || def.temper === 'wary') { if (def.temper !== 'oblivious' || pdist < 9) { d.call(1); for (const o of g.dinos.herd(d)) if (o !== d && !o.unconscious && o.ai.state !== 'flee') o.ai.flee(pred, 7); return this.flee(pred, 8); } }
      else if (pdist < 16 + d.radius) { this.threat = pred; if (this.state !== 'defend') { d.call(1); this.set('defend', 5); } if (pdist < 7 + d.radius) this.engage(pred); return; }
    }
    if (pd < 60 && !d.taming.passiveCalm) {
      const see = r => perceives(d, p, r), boost = def.nocturnal && night ? 1.35 : 1;
      switch (def.temper) {
        case 'skittish': if (def.group === 'flyer' ? d.mode === 'ground' && see(p.crouching ? 9 : 11) : see(p.crouching ? 10 : 9 + (p.sprinting ? 6 : 0))) return this.flee(p, 5); break;
        case 'wary': if (see(8)) return this.flee(p, 3); if (see(16) && this.state !== 'warn') return this.set('warn', 3); break;
        case 'defensive': if (see(5 + d.radius)) { this.crowd += .35; if (this.state !== 'warn') { this.set('warn', 3); d.call(.8); } if (this.crowd > 4 && pd < 3.5 + d.radius) this.engage(body); return; } this.crowd = Math.max(0, this.crowd - .2); break;
        case 'territorial': if (see(22 * boost)) { if (pd < 11 + d.radius * .5 || this.warned > 3.2) return this.engage(body); this.warned += .4; if (this.state !== 'warn') { this.set('warn', 3); d.call(1.1); } return; } this.warned = Math.max(0, this.warned - .1); break;
        case 'aggressive': case 'apex': if (see((def.temper === 'apex' ? 38 : 27) * boost * (hunger > .5 ? 1.15 : .85)) && (def.group !== 'aquatic' || p.swimming || p.mount?.inWater)) { this.engage(body); if (def.pack) for (const o of g.dinos.herd(d)) if (o !== d && !o.unconscious && o.pos.distanceTo(d.pos) < 45) o.ai.engage(body); return; } break;
        case 'swarm': if (see(13)) { if (g.dinos.herd(d).length >= 3) { for (const o of g.dinos.herd(d)) if (!o.unconscious) o.ai.engage(body); return; } if (this.state !== 'beg') return this.set('beg', 5); } break;
        case 'curious': case 'friendly': if (this.state !== 'beg' && Math.random() < .12 && see(20)) return this.set('beg', 8); break;
      }
    }
    if ((PREDATOR(d) || def.temper === 'scavenger') && d.pose !== 'sleep' && hunger > .38 && !['eat', 'warn'].includes(this.state)) {
      const c = this.findCorpse(def.temper === 'scavenger' ? 70 : 45); if (c) { this.goal = c; return this.set('eat', rnd(9, 16)); }
      const prey = PREDATOR(d) && findTarget(d, def.temper === 'apex' ? 60 : 45, o => isPrey(d, o) && !o.rider); if (prey) { this.engage(prey); if (def.pack) for (const o of g.dinos.herd(d)) if (o !== d && !o.unconscious) o.ai.engage(prey); return; }
    }
    if (this.t <= 0) this.chooseIdle(night);
  }
  findCorpse(r) { let b = null, bd = r; for (const o of this.g.dinos.list) if (o.dead && o.corpse.meat > 1 && o.zone === this.d.zone && (o.def.group === 'aquatic') === (this.d.def.group === 'aquatic')) { const ds = dist2D(o.pos, this.d.pos); if (ds < bd) { bd = ds; b = o; } } return b; }
  chooseIdle(night) {
    const d = this.d, def = d.def, g = this.g; if (def.group === 'flyer') return this.chooseFlyer(); if (def.group === 'aquatic') { this.goal = this.waterPoint(); return this.set('roam', rnd(6, 14)); }
    if ((def.nocturnal ? !night : night) && Math.random() < .6 && !d.zone) return this.set('sleep', rnd(20, 50));
    if (this.thirst > 90 && !d.zone) { const w = findWater(d); this.thirst = rnd(0, 20); if (w) { this.goal = w; return this.set('drink', 40); } }
    if (dist2D(d.pos, d.home) > 75) return this.set('home', 30); const lead = g.dinos.leader(d); if (lead && lead !== d && dist2D(lead.pos, d.pos) > 14) { this.goal = { x: lead.pos.x + rnd(-7, 7), z: lead.pos.z + rnd(-7, 7) }; return this.set('roam', 12); }
    const r = Math.random(); if (r < .34 && !PREDATOR(d)) { this.goal = null; this.set('eat', rnd(5, 11)); } else if (r < .5) this.set('idle', rnd(3, 8)); else if (r < .56 && !d.zone) this.set('sleep', rnd(8, 18)); else { const a = rnd(0, 6.28), R = rnd(10, 38); this.goal = { x: d.pos.x + Math.sin(a) * R, z: d.pos.z + Math.cos(a) * R }; this.set('roam', rnd(8, 18)); if (Math.random() < .25) d.call(.7); }
  }
  chooseFlyer() {
    const d = this.d, g = this.g;
    if (d.mode === 'fly') { this.airT -= 8; if (this.airT <= 0 && g.gen.depthAt(d.pos.x, d.pos.z) < -.5 && g.gen.slopeAt(d.pos.x, d.pos.z) < .5) { this.landing = true; this.goal = { x: d.pos.x + Math.sin(d.yaw) * 18, z: d.pos.z + Math.cos(d.yaw) * 18 }; return this.set('roam', 30); } const a = rnd(0, 6.28), r = rnd(20, 90); this.goal = { x: d.home.x + Math.sin(a) * r, z: d.home.z + Math.cos(a) * r }; this.alt = rnd(14, 34); this.landing = false; this.set('roam', rnd(7, 12)); }
    else { this.landing = false; if (Math.random() < .3 && this.stateT > 3) { d.takeOff(); this.airT = rnd(25, 60); return this.set('idle', .5); } this.goal = null; const r = Math.random(); if (r < .4) this.set('eat', rnd(5, 9)); else if (r < .7) this.set('idle', rnd(5, 12)); else { const a = rnd(0, 6.28); this.goal = { x: d.pos.x + Math.sin(a) * 9, z: d.pos.z + Math.cos(a) * 9 }; this.set('roam', 8); } }
  }
  waterPoint() { const d = this.d, g = this.g; for (let k = 0; k < 14; k++) { const a = rnd(0, 6.28), r = rnd(12, 55), x = d.pos.x + Math.sin(a) * r, z = d.pos.z + Math.cos(a) * r; if (d.zone) { if (g.caves.passable(x, z, d.pos.y)) return { x, z, y: d.pos.y + rnd(-2, 2) }; continue; } const dep = g.gen.depthAt(x, z); if (dep > (d.def.minDepth || 3) * .8) return { x, z, y: g.gen.waterAt(x, z) - rnd(.2, .85) * Math.min(dep, 22) }; } return { x: d.home.x, z: d.home.z, y: d.home.y }; }
  pursuit() {
    const d = this.d, t = this.target, g = this.g, ds = dist2D(d.pos, t.pos); this.chaseT += .35; if (d.alpha) return; if (d.hp < d.max('hp') * .18 && d.def.temper !== 'apex') return this.disengage(true); if (t.zone !== d.zone) return this.disengage();
    const dep = d.zone ? 0 : g.gen.depthAt(t.pos.x, t.pos.z), out = d.def.group === 'aquatic' ? dep < 1.2 || (t.kind === 'player' && !t.swimming) : d.mode !== 'fly' && (t.mode === 'fly' || (!d.def.amphib && dep > 3 + d.model.legLen * d.scale) || (t.pos.y - d.pos.y > d.height + 3.5 && ds < 12)); this.lost = out ? this.lost + .35 : 0;
    if (this.lost > 5 || ds > (d.def.temper === 'apex' ? 85 : 62) || this.chaseT > (this.anger > 0 ? 45 : 24) || dist2D(d.pos, d.home) > 190) return this.disengage(); if (t.kind === 'player' && t.mount) this.target = t.mount;
  }
  disengage(scared) { const t = this.target; this.target = null; this.chaseT = this.lost = this.warned = this.crowd = 0; this.d.food = Math.min(this.d.max('food'), this.d.food + this.d.max('food') * .12); if (scared && t) this.flee(t, 8); else this.set('home', 14); }

  // ---------- tame decision making ----------
  thinkTame() {
    const d = this.d, g = this.g, p = g.player, o = d.order; if (d.growth < .15) { if (this.state !== 'follow') this.set('follow'); return; } const wet = q => (q.def.group === 'aquatic') === (d.def.group === 'aquatic');
    if (this.target) { const t = this.target, c = o.mode === 'follow' || !o.pos ? p.pos : { x: o.pos[0], z: o.pos[2] }, lim = o.mode === 'guard' ? 45 : o.mode === 'stay' ? 30 : 70; if (t.tamed || t.dead || (t.unconscious && !this.forced) || dist2D(t.pos, c) > lim || (d.stance === 'passive' && !this.forced) || (t.mode === 'fly' && d.def.group !== 'flyer')) { this.target = null; this.forced = false; this.set('idle'); } else return; }
    if (d.stance !== 'passive' && d.growth > .5) {
      if (d.stance === 'aggressive' || o.mode === 'guard') { const e = findTarget(d, o.mode === 'guard' ? 32 : 26, q => !q.tamed && !q.unconscious && !q.taming.active && wet(q) && (PREDATOR(q) || q.ai.target || (d.stance === 'aggressive' && q.def.group !== 'small' && q.def.temper === 'territorial'))); if (e) return this.engage(e); }
      const e = g.dinos.list.find(q => !q.tamed && !q.dead && !q.unconscious && q.ai.target && (q.ai.target === p || q.ai.target.tamed) && q.pos.distanceTo(d.pos) < 38 && q.zone === d.zone && wet(q)); if (e) return this.engage(e);
    }
    const s = { follow: 'follow', stay: 'stay', move: 'moveTo', guard: 'guard', home: 'home' }[o.mode] || 'stay'; if (this.state !== s) this.set(s);
  }

  // ---------- per-frame behaviour ----------
  go(p, speed, stop = 1.5, y) { const d = this.d; if (dist2D(d.pos, p) < stop) { d.setMove(d.yaw, 0, y); return true; } const h = headingTo(d, p); if (this.navT <= 0 || Math.abs(wrapAngle(h - this.navH)) > .5) { this.navT = .22; this.navH = h; this.heading = steer(d, h); } d.setMove(this.heading, speed, y); return false; }
  act(dt) {
    this.navT -= dt; const d = this.d, g = this.g, def = d.def, W = def.walk, R = d.runSpeed(), p = g.player, aq = def.group === 'aquatic', fly = d.mode === 'fly', ground = () => g.gen.heightAt(d.pos.x, d.pos.z); let alt = null; if (fly) alt = this.landing ? ground() - 1 : Math.max(ground(), g.gen.waterAt(d.pos.x, d.pos.z)) + this.alt;
    switch (this.state) {
      case 'idle': case 'warn': case 'stay': {
        let sp = 0; if (this.state === 'warn') { d.want.yaw = headingTo(d, p.pos); if (this.t <= 0) this.set('idle', 1); } if (fly) { if (d.tamed) { this.landing = true; sp = 1; } else { sp = def.fly * .5; d.want.yaw += dt * .35; } }
        const op = d.order.pos; if (this.state === 'stay' && op && dist2D(d.pos, { x: op[0], z: op[2] }) > 9 + d.radius) { this.go({ x: op[0], z: op[2] }, R * .5, 3, aq ? op[1] : alt); break; }
        d.setMove(d.want.yaw, sp, aq ? d.pos.y : alt); d.pose = this.state === 'stay' && !fly && !aq && (g.time.isNight ? this.stateT > 12 : this.stateT > 40) && d.distP > 5 ? 'sleep' : 'stand'; break;
      }
      case 'sleep': d.setMove(d.yaw, 0); d.pose = 'sleep'; if (this.t <= 0) this.set('idle', rnd(1, 4)); break;
      case 'roam': if (this.landing && fly) { if (this.go(this.goal, def.fly * .45, 2, alt)) d.setMove(d.yaw, 1, alt); } else if (!this.goal || this.go(this.goal, fly ? def.fly * .62 : W, 2 + d.radius, this.goal.y ?? alt)) { if (fly || aq) this.t = 0; else this.set('idle', rnd(1, 5)); } break;
      case 'eat': {
        const c = this.goal; if (c && c.dead !== undefined && c.corpse) {
          if (c.gone || c.corpse.meat <= 0) { this.goal = null; this.set('idle', 1); break; } if (fly) this.landing = dist2D(c.pos, d.pos) < 12;
          if (this.go(c.pos, fly ? def.fly * .6 : W * 1.7, d.front + c.radius * .5, aq ? c.pos.y : fly ? (this.landing ? alt : c.pos.y + 8) : null)) { d.pose = 'eat'; d.want.yaw = headingTo(d, c.pos); d.food = Math.min(d.max('food'), d.food + d.max('food') * .055 * dt); c.corpse.meat -= dt * d.radius * .8; if (Math.random() < dt * 1.2) { g.audio.play('chew', d.pos, .5); g.fx.blood(c.pos, 2); } } else this.t = Math.max(this.t, 1);
        } else { d.pose = 'eat'; d.setMove(d.yaw, 0, aq ? d.pos.y : alt); d.food = Math.min(d.max('food'), d.food + d.max('food') * .035 * dt); if (d.distP < 25 && Math.random() < dt * .8) g.audio.play('rustle', d.pos, .3); }
        if (this.t <= 0) { this.goal = null; this.set('idle', 1); } break;
      }
      case 'drink': { const f = d.front * .8, dep = g.gen.depthAt(d.pos.x + Math.sin(d.yaw) * f, d.pos.z + Math.cos(d.yaw) * f); if (dep > .05 && this.drinking === undefined) this.drinking = rnd(5, 8); if (this.drinking !== undefined) { d.pose = 'eat'; d.setMove(d.yaw, 0); this.drinking -= dt; if (this.drinking <= 0) { this.thirst = 0; this.set('idle', 2); } } else if (this.t <= 0 || this.go(this.goal, W, 1)) this.set('idle', 1); break; }
      case 'investigate': if (!this.goal || this.t <= 0) { this.set('idle', 3); break; } if (this.go(this.goal, W * 1.6, 3 + d.radius, aq ? d.pos.y : alt)) { d.want.yaw += dt * .6; if (this.t > 3) { this.t = 3; d.call(.6); } } break;
      case 'flee': { const f = this.threat?.pos || p.pos; if (this.navT <= 0) { this.navT = .25; this.heading = steer(d, Math.atan2(d.pos.x - f.x, d.pos.z - f.z) + Math.sin(this.stateT * .9 + this.slot) * .4); } if (fly) { this.landing = false; alt = Math.min(d.pos.y + 4, ground() + 42); } d.setMove(this.heading, R * (d.sta > 5 ? .92 : .55), aq ? d.pos.y : alt); d.sta = Math.max(0, d.sta - dt * 6); if (dist2D(d.pos, f) > 60) this.t = Math.min(this.t, .5); break; }
      case 'defend': d.setMove(headingTo(d, this.threat.pos), 0); if (this.t <= 0 || this.threat.dead) this.set('idle', 2); break;
      case 'beg': { const a = this.slot + this.stateT * .4, r = 4 + d.radius; if (dist2D(d.pos, p.pos) > 26 || this.t <= 0) { this.set('idle', rnd(4, 9)); break; } this.go({ x: p.pos.x + Math.sin(a) * r, z: p.pos.z + Math.cos(a) * r }, W * 1.2, 1.2, aq ? Math.min(p.pos.y + .5, d.waterY - .5) : null); break; }
      case 'chase': case 'attack': this.fight(dt, R, alt); break;
      case 'home': {
        const h = (d.tamed && g.building.homePos()) || d.home; if (d.tamed && def.group === 'flyer') { if (fly) { this.landing = dist2D(d.pos, h) < 20; if (this.landing) alt = ground() - 1; } else if (dist2D(d.pos, h) > 40) d.takeOff(); }
        if (this.go(h, d.tamed ? R * .75 : W * 1.8, 5 + d.radius, aq ? h.y : alt)) { if (d.tamed) { d.order = { mode: 'stay', pos: d.pos.toArray() }; g.ui.notify(`${d.name} is back at base`, 'info'); this.set('stay'); } else this.set('idle', 2); } else if (!d.tamed && this.t <= 0) { d.home.copy(d.pos); this.set('idle', 2); } break;
      }
      case 'moveTo': { const o = d.order.pos, m = { x: o[0], z: o[2] }; if (fly) this.landing = dist2D(d.pos, m) < 14; if (this.go(m, R * .7, 2 + d.radius, aq ? o[1] : alt)) d.order = { mode: 'stay', pos: d.pos.toArray() }; break; }
      case 'guard': { const c = d.order.pos; if (this.t <= 0 || !this.goal) { this.t = rnd(6, 12); const a = rnd(0, 6.28), r = rnd(3, 12); this.goal = { x: c[0] + Math.sin(a) * r, z: c[2] + Math.cos(a) * r }; } this.go(this.goal, W, 2, aq ? c[1] : alt); break; }
      case 'follow': this.follow(dt, R, alt); break;
    }
  }
  follow(dt, R, alt) {
    const d = this.d, g = this.g, p = g.player, aq = d.def.group === 'aquatic'; if (p.zone !== d.zone) { d.setMove(d.yaw, 0, alt); return; } const ds = dist2D(d.pos, p.pos), near = 3.2 + d.radius * 1.5 + (d.radius > .9 ? 3 : 0), high = p.mount?.mode === 'fly' || p.pos.y - d.pos.y > 14;
    if (d.def.group === 'flyer' && !d.zone) { if (d.mode !== 'fly' && (high || ds > 40)) d.takeOff(); if (d.mode === 'fly') { const gy = g.gen.heightAt(d.pos.x, d.pos.z); this.landing = !high && ds < 22 && !p.swimming; alt = this.landing ? gy - 1 : Math.max(p.pos.y + 7, gy + 9); } }
    const wy = aq ? p.pos.y + .3 : alt; if (aq && !p.swimming && !p.mount?.inWater) { d.setMove(d.yaw, 0, d.pos.y); return; } if (ds < near) { d.setMove(d.yaw, 0, wy); if (Math.random() < .0015) d.call(.5); return; }
    const q = { x: p.pos.x + Math.sin(this.slot) * near * .7, z: p.pos.z + Math.cos(this.slot) * near * .7 }; this.go(q, ds > 14 ? R * .95 : ds > near + 4 ? Math.max(d.def.walk * 2, Math.min(R * .7, 6.5)) : d.def.walk * 1.4, 1.2, wy);
    if (ds > 110 && !d.zone && !aq && d.mode !== 'fly') { this.farT = (this.farT || 0) + dt; if (this.farT > 8) { this.farT = 0; const b = p.camYaw + rnd(-.6, .6), x = p.pos.x + Math.sin(b) * 45, z = p.pos.z + Math.cos(b) * 45; if (g.gen.depthAt(x, z) < .5) d.pos.set(x, g.gen.heightAt(x, z), z); } }
  }
  fight(dt, R, alt) {
    const d = this.d, t = this.target, g = this.g; if (!t) { this.set('idle', 1); return; } const list = d.def.attacks, basic = list.filter(a => !ATTACKS[a].min), main = basic[0] || 'bite', ds = dist2D(d.pos, t.pos), reach = d.reach(main) + (t.radius || .4) * .7, front = Math.abs(wrapAngle(headingTo(d, t.pos) - d.yaw)); let q = t.pos, y = alt;
    if (d.def.pack && ds > reach + 3) { const pack = g.dinos.packOn(t, d), i = pack.indexOf(d); if (pack.length > 1 && i > 0) { const a = Math.atan2(pack[0].pos.x - t.pos.x, pack[0].pos.z - t.pos.z) + (i % 2 ? 1 : -1) * (1.3 + .5 * Math.floor(i / 2)), r = clamp(ds * .55, 3, 14); q = { x: t.pos.x + Math.sin(a) * r, z: t.pos.z + Math.cos(a) * r }; } }
    if (d.def.group === 'aquatic') y = t.pos.y + (t.kind === 'player' ? .6 : 0); else if (d.mode === 'fly') { this.landing = false; y = t.pos.y + (ds < 10 ? .4 : 5); } d.sta = Math.max(0, d.sta - dt * (ds > reach + 2 ? 4.5 : 1));
    if (d.attack) { const A = ATTACKS[d.attack.type]; d.setMove(headingTo(d, t.pos), A.rush ? R : (t.speed ?? t.speed2D) > 2.5 && ds > reach * .5 ? R * .82 : 0, y); return; }
    for (const a of list) { const A = ATTACKS[a]; if (A.max && !(d.cd[a] > 0) && d.atkCd <= 0 && ds > A.min && ds < A.max && front < .35 && Math.random() < dt * 1.6 && d.startAttack(a, t)) { this.state = 'attack'; return; } }
    if (d.def.ranged && ds < d.def.ranged * .7 && ds > 5 && d.cd.spit > 1.5) { this.go(t.pos, d.def.walk * 1.5, reach, y); return; }
    if (ds < reach) { this.state = 'attack'; d.setMove(headingTo(d, t.pos), front > .5 ? .6 : 0, y); const a = pick(basic.length ? basic : ['bite']); if (d.atkCd <= 0 && (front < .7 || ATTACKS[a].all) && d.startAttack(a, t)) this.chaseT = 0; }
    else { this.state = 'chase'; if (this.go(q, R * (d.sta < 4 ? .6 : 1), .5, y)) d.setMove(headingTo(d, t.pos), R * .5, y); if (d.hitWall > 0 && d.atkCd <= 0 && !d.tamed) d.startAttack(main, null); }
  }
}
