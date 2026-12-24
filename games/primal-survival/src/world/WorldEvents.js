import * as THREE from 'three';
import { DAY_LENGTH } from '../core/TimeManager.js';
import { t } from '../core/I18n.js';
import { rndInt } from '../core/Utils.js';
// Occasional island events keep the world moving: supplies washing ashore, a meteor fall, or a herd passing nearby.
// The timer is measured in game time so it is saved with the world.
const SUPPLY = [['metal_ingot', 2, 5], ['crystal', 1, 4], ['sedative_arrow', 5, 12], ['healing_salve', 2, 4], ['savory_ration', 1, 3], ['resin', 3, 7], ['cooked_meat', 2, 5], ['stone_arrow', 8, 16], ['oil', 2, 4]];
const METEOR = [['obsidian', 3, 7], ['crystal', 2, 5], ['metal_ore', 3, 7], ['black_powder', 2, 5]];
const HERDS = ['parasaur', 'trike', 'stego', 'iguanodon', 'galli', 'pachy', 'dodo', 'compy', 'lystro', 'pteranodon'];
export class WorldEvents {
  constructor(game) { this.game = game; this.next = 0; this.count = 0; }
  load(o) { this.next = o && typeof o.next === 'number' ? o.next : 0; this.count = o?.count || 0; }
  serialize() { return { next: Math.round(this.next), count: this.count }; }
  update(dt) {
    const g = this.game, n = g.time.total;
    if (!this.next) { this.next = n + DAY_LENGTH * (.45 + Math.random() * .5); return; }
    if (n < this.next) return;
    this.next = n + DAY_LENGTH * (1.2 + Math.random() * 1.3); this.count++;
    if (g.zone || g.player.dead || g.player.sleeping) return;
    const roll = Math.random();
    if (roll < .45) this.supply(); else if (roll < .75) this.meteor(); else this.herd();
  }
  // A dry spot between min and max metres from the player, away from buildings.
  spot(min, max) {
    const g = this.game, p = g.player.pos;
    for (let i = 0; i < 20; i++) {
      const a = Math.random() * Math.PI * 2, r = min + Math.random() * (max - min), x = p.x + Math.sin(a) * r, z = p.z + Math.cos(a) * r;
      if (!g.gen.inBounds(x, z)) continue;
      if (g.gen.depthAt(x, z) > .15 || g.gen.waterAt(x, z) !== 0 || g.gen.slopeAt(x, z) > .9 || g.building.near(x, z, 8)) continue;
      return { x, z };
    }
    return null;
  }
  drop(name, table) {
    const g = this.game, s = this.spot(14, 30); if (!s) return null;
    const slots = table.map(([id, a, b]) => ({ id, n: rndInt(a, b) }));
    const bag = g.loot.bag({ x: s.x, y: 0, z: s.z }, slots, t(name)); if (!bag) return null;
    bag.t = 7200; g.map.way = { x: Math.round(s.x), z: Math.round(s.z) }; g.map.dirty = true;
    return { bag, s };
  }
  supply() {
    const g = this.game, r = this.drop('Washed-up supplies', SUPPLY); if (!r) return;
    g.ui.banner(t('Supplies washed ashore'), t('A crate is waiting where the marker points')); g.audio.play('quest'); g.events.emit('worldEvent', 'supply');
  }
  meteor() {
    const g = this.game, r = this.drop('Meteorite', METEOR); if (!r) return;
    const y = g.groundAt(r.s.x, r.s.z, 1e4), pos = new THREE.Vector3(r.s.x, y, r.s.z);
    g.fx.burst(new THREE.Vector3(r.s.x, y + .4, r.s.z), '#ffb070', 28, 6); g.fx.dust(pos, 1.2); g.camera.shakeAt(pos, .5, 40);
    g.ui.banner(t('Meteor fall'), t('Something struck the ground nearby')); g.audio.play('quest'); g.events.emit('worldEvent', 'meteor');
  }
  herd() {
    const g = this.game, sp = HERDS[rndInt(0, HERDS.length - 1)], s = this.spot(38, 62); if (!s) return;
    const lvl = Math.max(1, Math.round(1 + g.progress.level * .15));
    if (!g.dinos.spawnHerd(sp, s.x, s.z, 3 + rndInt(0, 2), lvl).length) return;
    g.ui.banner(t('Beasts on the move'), t('{species} have been seen nearby', { species: g.speciesName(sp) })); g.audio.play('quest'); g.events.emit('worldEvent', 'herd');
  }
}
