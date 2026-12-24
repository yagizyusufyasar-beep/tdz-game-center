// Combat, harvesting, item use, taming feeds, mounted attacks, projectiles and hit feedback.
import * as THREE from 'three';
import { clamp, rand, chance, TAU } from '../core/Utils.js';
import { getItem, itemName } from '../items/ItemDatabase.js';
import { getSpecies } from '../dinosaurs/SpeciesDatabase.js';
import { rawHeight, WATER_LEVEL } from '../world/Terrain.js';
import { CAVE_Y } from '../world/Caves.js';

const _v1 = new THREE.Vector3();
const _v2 = new THREE.Vector3();
const _v3 = new THREE.Vector3();

const UNARMED = { kind: 'melee', damage: 8, range: 2.25, cooldown: 0.55, durability: 0 };

export class CombatSystem {
  constructor(game) {
    this.game = game;
    this.cd = 0;
    this.useCd = 0;
    this.fishCd = 0;
    this.projectiles = [];
    this.ammoChoice = {}; // weaponId -> index into weapon.ammo
    this.hitMarker = { t: 0, kind: 'hit', text: '' };
    this.aimInfo = null; // { creature, head, dist }
    this.aimStructure = null;
    this.aimNode = null;
    this.currentTarget = null;
    this._lastAlertAt = -99;
    this._projGeo = new THREE.SphereGeometry(1, 6, 5);
    this._arrowGeo = new THREE.CylinderGeometry(0.02, 0.02, 1, 4);
    this._projMats = {};
    this.swingT = 0;
  }

  _matFor(color) {
    if (!this._projMats[color]) this._projMats[color] = new THREE.MeshBasicMaterial({ color });
    return this._projMats[color];
  }

  // -------------------------------------------------------------------------
  // Aim helpers
  // -------------------------------------------------------------------------
  _ray() {
    const player = this.game.player, camera = this.game.camera;
    // Fire from the eye; direction from the camera so the crosshair is truthful.
    const origin = player.getEyePosition(new THREE.Vector3());
    const camDir = new THREE.Vector3();
    camera.getWorldDirection(camDir);
    return { origin, dir: camDir };
  }

  _creatureHit(c, origin, dir, maxDist) {
    if (!c || c === this.game.player.mount) return null;
    const g = c.growth;
    const center = _v1.set(c.pos.x, c.pos.y + c.model.bodyCenterY * g * 0.95, c.pos.z);
    const to = _v2.copy(center).sub(origin);
    const t = to.dot(dir);
    if (t < -1 || t > maxDist) return null;
    const perp = to.addScaledVector(dir, -t).length();
    const hitR = Math.max(0.5, c.radius * 1.55 + (c.knockedOut ? 0.1 : 0.35));
    // Head sphere: use the model's head pivot world position.
    let head = false;
    const headPos = c.model.headPivot.getWorldPosition(new THREE.Vector3());
    if (c.model.headCenter) {
      const hc = c.model.headCenter.clone();
      c.model.headPivot.localToWorld(hc);
      headPos.copy(hc);
    }
    const toHead = _v3.copy(headPos).sub(origin);
    const th = toHead.dot(dir);
    let headHit = false;
    if (th > 0 && th <= maxDist) {
      const hPerp = toHead.addScaledVector(dir, -th).length();
      const headR = Math.max(0.35, Math.min(1.1, c.radius * (c.isBoss ? 0.55 : 0.72)));
      if (hPerp <= headR) { headHit = true; }
    }
    // Prefer head if the ray passes through it, otherwise body.
    if (headHit) return { creature: c, head: true, dist: th };
    if (t >= 0 && perp <= hitR) return { creature: c, head: false, dist: t };
    // Generous fallback for long-necked / long-tailed creatures: check closest point on body line
    if (t >= 0 && perp <= hitR * 1.6 && c.caveIndex === (this.game.inCave ? c.caveIndex : null)) {
      // For tall/long species increase effective radius when very close to aim
      if (perp <= hitR * 1.25) return { creature: c, head: false, dist: t };
    }
    return null;
  }

  getAimedCreatureInfo(maxDist = 60, opts = {}) {
    const { origin, dir } = this._ray();
    let best = null, bestT = maxDist;
    const inCave = !!this.game.inCave;
    for (const c of this.game.creatures.list) {
      if (c.dead || c === this.game.player.mount) continue;
      if (inCave ? c.caveIndex == null : c.caveIndex != null) continue;
      if (opts.wildOnly && !c.wild) continue;
      const hit = this._creatureHit(c, origin, dir, maxDist);
      if (!hit) continue;
      // Obstruction: terrain between origin and hit
      if (this._terrainBlocked(origin, dir, hit.dist)) continue;
      if (hit.dist < bestT) { bestT = hit.dist; best = hit; }
    }
    return best;
  }

  _terrainBlocked(origin, dir, dist) {
    if (this.game.inCave) {
      // Cave barrier wall blocks shots at local z ~ -24
      const caves = this.game.caves;
      if (caves?._wallGroup?.visible) {
        let t = 0.5;
        while (t < dist) {
          const z = origin.z + dir.z * t;
          const localZ = z - CAVE_Y;
          if (localZ < -23.9) {
            const x = origin.x + dir.x * t, y = origin.y + dir.y * t;
            if (Math.abs(x) < 9.5 && y < CAVE_Y + 10) return true;
          }
          t += 0.8;
        }
      }
      return false;
    }
    let t = 1.5;
    while (t < dist) {
      const x = origin.x + dir.x * t, y = origin.y + dir.y * t, z = origin.z + dir.z * t;
      if (y < rawHeight(x, z) + 0.05) return true;
      t += 1.6;
    }
    return false;
  }

  getAimedCreature(maxDist = 38) {
    const info = this.getAimedCreatureInfo(maxDist);
    return info ? info.creature : null;
  }

  _nearestWildInReach(origin, dir, range) {
    const player = this.game.player;
    let best = null, bs = 1e9;
    const inCave = !!this.game.inCave;
    for (const c of this.game.creatures.list) {
      if (c.dead || c === player.mount) continue;
      if (inCave ? c.caveIndex == null : c.caveIndex != null) continue;
      const dx = c.pos.x - player.position.x, dz = c.pos.z - player.position.z;
      const dy = c.pos.y - player.position.y;
      const d = Math.hypot(dx, dz);
      if (Math.abs(dy) > 6 + c.radius * 2) continue;
      const reach = range + c.radius * 1.1 + 0.35;
      if (d > reach) continue;
      const to = _v1.set(c.pos.x - origin.x, (c.pos.y + c.model.bodyCenterY * c.growth * 0.9) - origin.y, c.pos.z - origin.z).normalize();
      const dot = to.dot(dir);
      if (dot < 0.15 && d > 1.2) continue;
      const score = d - dot * 1.5;
      if (score < bs) { bs = score; best = c; }
    }
    return best;
  }

  _aimedNode() {
    const player = this.game.player, world = this.game.world;
    if (this.game.inCave) return null;
    const { origin, dir } = this._ray();
    let best = null, bs = 5.0;
    for (const ch of world.chunks.values()) {
      for (const n of ch.nodes) {
        if (n.harvested) continue;
        const d = Math.hypot(n.x - player.position.x, n.z - player.position.z);
        if (d > 6.2) continue;
        const ty = n.y + (n.kind === 'tree' ? 1.2 : 0.7);
        const to = _v1.set(n.x - origin.x, ty - origin.y, n.z - origin.z);
        const dd = to.length();
        if (dd > 9) continue;
        const dot = to.divideScalar(dd).dot(dir);
        if (dot < 0.25 && d > 2.0) continue;
        const score = d - dot * 2.6;
        if (score < bs) { bs = score; best = n; }
      }
    }
    return best;
  }

  refreshAim() {
    const player = this.game.player;
    if (!player || player.mount) {
      this.aimInfo = null; this.aimStructure = null; this.aimNode = null; this.currentTarget = null;
      if (player?.mount) {
        const info = this.getAimedCreatureInfo(30, { wildOnly: true });
        this.aimInfo = info;
        this.currentTarget = info ? info.creature : null;
      }
      return;
    }
    const info = this.getAimedCreatureInfo(80, {});
    this.aimInfo = info;
    const { origin, dir } = this._ray();
    this.aimStructure = this.game.building.getAimedStructure(origin, dir, 4.6);
    this.aimNode = this._aimedNode();
    this.currentTarget = info ? info.creature : null;
  }

  // -------------------------------------------------------------------------
  // Ammo
  // -------------------------------------------------------------------------
  currentAmmoDef(weapon, held) {
    if (!weapon || !weapon.ammo || !weapon.ammo.length) return null;
    const wid = held?.id || 'weapon';
    const idx = this.ammoChoice[wid] ?? 0;
    const id = weapon.ammo[((idx % weapon.ammo.length) + weapon.ammo.length) % weapon.ammo.length];
    return getItem(id);
  }

  cycleAmmo() {
    const player = this.game.player;
    const held = player?.heldItem;
    const w = held?.weapon;
    if (!w || w.kind !== 'ranged' || !w.ammo?.length) {
      this.game.ui?.toast?.('Hold a ranged weapon to choose ammunition.', 'info', 2);
      return;
    }
    const wid = held.id;
    this.ammoChoice[wid] = ((this.ammoChoice[wid] ?? 0) + 1) % w.ammo.length;
    const a = this.currentAmmoDef(w, held);
    const have = player.inventory.countItem(a.id);
    this.game.ui?.toast?.(`Ammo: ${a.name} (${have} in pack)`, 'info', 2.2);
    this.game.audio?.play?.('uiClick', { vol: 0.4 });
  }

  _pickAmmo(weapon, held, inv) {
    if (!weapon.ammo || !weapon.ammo.length) return null;
    const chosen = this.currentAmmoDef(weapon, held);
    if (chosen && inv.countItem(chosen.id) > 0) return chosen;
    for (const id of weapon.ammo) {
      if (inv.countItem(id) > 0) return getItem(id);
    }
    return null;
  }

  // -------------------------------------------------------------------------
  // Feedback
  // -------------------------------------------------------------------------
  setHitMarker(kind, text = '') {
    this.hitMarker.t = kind === 'kill' ? 0.5 : 0.3;
    this.hitMarker.kind = kind; this.hitMarker.text = text;
  }

  // -------------------------------------------------------------------------
  // Primary action (LMB)
  // -------------------------------------------------------------------------
  tryPrimary() {
    const game = this.game, player = game.player;
    if (!player || player.dead || game.inMenu || game.ui?.blocksGameplay?.()) return;
    if (game.building.buildMode) { game.building.placeCurrent(); return; }
    const slotIndex = player.hotbarIndex;
    const slotItem = player.inventory.slots[slotIndex];
    const held = slotItem ? getItem(slotItem.id) : null;
    if (player.mount) { this._mountedAction(slotIndex, slotItem, held); return; }
    if (this.cd > 0) return;
    // Unarmed or weapon
    if (!held) { this._melee(slotIndex, slotItem, null, UNARMED); return; }
    if (held.useKind === 'weapon' && held.weapon) {
      const w = held.weapon;
      if (w.kind === 'ranged') this._fireRanged(slotIndex, slotItem, held, w);
      else if (w.kind === 'thrown') this._throwWeapon(slotIndex, slotItem, held, w);
      else this._melee(slotIndex, slotItem, held, w);
      return;
    }
    if (held.useKind === 'food' || held.useKind === 'tonic') { this._consume(slotIndex, slotItem, held); return; }
    if (held.useKind === 'tool') { this.useTool(slotIndex, slotItem, held); return; }
    if (held.useKind === 'saddle') { this._useSaddle(slotIndex, slotItem, held); return; }
    if (held.useKind === 'map') { game.ui?.openJournal?.('map'); return; }
    if (held.useKind === 'egg') {
      const sp = getSpecies(held.eggSpecies);
      const b = sp?.breed;
      game.ui?.toast?.(`${held.name}: ${sp ? sp.name : 'creature'} egg. Keep it between ${b?.tempMin ?? '?'}°C and ${b?.tempMax ?? '?'}°C to incubate. Tamed pairs lay fertilised clutches.`, 'info', 5);
      return;
    }
    if (held.useKind === 'sigil' || held.useKind === 'relic') {
      game.ui?.toast?.('Carry this to the Ashcrown Gate in the caldera.', 'info', 3);
      return;
    }
    game.ui?.toast?.(`Nothing happens when you use ${held.name}.`, 'info', 1.8);
  }

  // -------------------------------------------------------------------------
  // Consumables & tools
  // -------------------------------------------------------------------------
  _consume(slotIndex, slotItem, held) {
    const game = this.game, player = game.player, surv = game.survival;
    if (this.useCd > 0) return;
    let applied = false;
    if (held.nutrition) {
      // Don't waste tonics at full stats
      const n = held.nutrition;
      applied = true;
      surv.applyNutrition(n);
    }
    if (!applied) { game.ui?.toast?.(`You can't use ${held.name} right now.`, 'info', 2); return; }
    this.useCd = held.cooldown || 0.9;
    if (held.id === 'waterskin') {
      // Refill waterskins automatically when standing in fresh water
      // (consumed as normal here)
    }
    player.inventory.removeFromSlot(slotIndex, 1);
    game.audio?.play?.(held.useKind === 'tonic' ? 'potion' : 'eat', { vol: 0.75 });
    player.getChestPosition(_v1);
    game.effects?.heal?.(_v1.clone(), 5);
    game.ui?.toast?.(`Used ${held.name}`, 'info', 1.6);
    game.missions?.record?.('use', held.id, 1, { silent: true });
  }

  useTool(slotIndex, slotItem, held) {
    const game = this.game, player = game.player;
    switch (held.toolType) {
      case 'repair_hammer': {
        const { origin, dir } = this._ray();
        const st = game.building.getAimedStructure(origin, dir, 4.8) || game.building.getNearestStructure(player.position, 3.4, (s) => s.hp < s.maxHp);
        if (!st) { game.ui?.toast?.('Aim at a damaged structure to repair it.', 'info', 2); return; }
        if (st.hp >= st.maxHp) { game.ui?.toast?.(`${st.def.name} is already in good repair.`, 'info', 2); return; }
        this.cd = 0.55; this.useCd = 0.4;
        player.rig.attackT = 1;
        game.building.repairStructure(st, Math.round(st.maxHp * 0.28) + 30, player);
        if (player.inventory.damageSlot(slotIndex, 1)) game.ui?.toast?.('Your repair hammer broke!', 'warning', 3);
        return;
      }
      case 'spyglass':
        game.ui?.toast?.('Hold Right Mouse to look through the spyglass.', 'info', 2); return;
      case 'compass': {
        const yaw = ((player.camYaw % TAU) + TAU) % TAU;
        const dirs = ['South', 'South-West', 'West', 'North-West', 'North', 'North-East', 'East', 'South-East'];
        const d = dirs[Math.round(yaw / (Math.PI / 4)) % 8];
        game.ui?.toast?.(`Compass: you face ${d}.`, 'info', 2.5);
        game.audio?.play?.('uiClick', { vol: 0.4 });
        return;
      }
      case 'fishing_rod': {
        if (this.fishCd > 0) return;
        if (game.inCave) { game.ui?.toast?.('No fish in these dark waters.', 'info', 2); return; }
        // find water within 7m
        let nearWater = false;
        for (let a = 0; a < 8 && !nearWater; a++) {
          for (let r = 2; r <= 7; r += 1.5) {
            const x = player.position.x + Math.cos(a * Math.PI / 4) * r, z = player.position.z + Math.sin(a * Math.PI / 4) * r;
            if (rawHeight(x, z) < WATER_LEVEL - 1.1) { nearWater = true; break; }
          }
        }
        if (!nearWater) { game.ui?.toast?.('Stand near water to fish.', 'info', 2); return; }
        this.cd = 2.2; this.fishCd = 2.4; player.rig.attackT = 1;
        game.audio?.play?.('swing', { vol: 0.5 });
        if (chance(0.62)) {
          const fish = chance(0.18) ? 'prime_fish' : 'raw_fish';
          player.give(fish, chance(0.3) ? 2 : 1);
          game.audio?.play?.('pickup', { vol: 0.7 });
        } else game.ui?.toast?.('Nothing is biting...', 'info', 1.8);
        return;
      }
      case 'tracking_whistle': {
        const res = game.creatures.applyWhistle('return');
        game.ui?.toast?.(res.count ? `You whistle — ${res.count} companion${res.count > 1 ? 's' : ''} come running.` : 'No companions answer the whistle.', 'info', 2.5);
        return;
      }
      default:
        game.ui?.toast?.('This tool is used automatically.', 'info', 2);
    }
  }

  _useSaddle(slotIndex, slotItem, held) {
    const game = this.game, player = game.player;
    // Find a nearby tamed creature that fits and has no saddle.
    let best = null, bd = 5.5;
    for (const c of game.creatures.list) {
      if (!c.tamed || c.dead || c.wild || c.saddle || c.knockedOut) continue;
      if (!c.sp.ride) continue;
      if (!c.saddleFits(held)) continue;
      const d = Math.hypot(c.pos.x - player.position.x, c.pos.z - player.position.z);
      if (d < bd) { bd = d; best = c; }
    }
    if (!best) { game.ui?.toast?.(`No unsaddled tamed creature nearby can wear the ${held.name}.`, 'warning', 3); return; }
    best.saddle = held.id;
    player.inventory.removeFromSlot(slotIndex, 1);
    game.audio?.play?.('equip', { vol: 0.8 });
    game.effects?.sparkle?.(best.pos.clone().setY(best.pos.y + best.rideHeight), [0xffd27a, 0xffffff]);
    game.ui?.toast?.(`${best.displayName} is now saddled with the ${held.name}. Press E to ride!`, 'success', 4);
    game.missions?.record?.('saddle', best.speciesId, 1, { silent: true });
  }

  // -------------------------------------------------------------------------
  // Melee
  // -------------------------------------------------------------------------
  _toolInfo(weapon, held) {
    if (!weapon?.tool) return null;
    return { tool: weapon.tool, tier: (held?.id || '').startsWith('metal') ? 'metal' : 'stone' };
  }

  _melee(slotIndex, slotItem, held, weapon, unarmedIndex = null) {
    const game = this.game, player = game.player, world = game.world;
    const w = weapon || UNARMED;
    const { origin, dir } = this._ray();
    this.cd = Math.max(0.25, w.cooldown || 0.55);
    player.rig.attackT = 1;
    this.swingT = 0.2;
    game.audio?.play?.('swing', { vol: 0.55 });
    game.effects?.leaves?.(player.getChestPosition(new THREE.Vector3()).addScaledVector(dir, 1.2), 1);
    let didSomething = false;
    // 1) Creature aimed or in reach cone
    let info = this.getAimedCreatureInfo(w.range + 1.6, {});
    let target = info ? info.creature : this._nearestWildInReach(origin, dir, w.range);
    if (target) {
      const dist = Math.hypot(target.pos.x - player.position.x, target.pos.z - player.position.z);
      const reach = w.range + target.radius * 1.15 + 0.5;
      if (dist <= reach) {
        const headshot = info ? info.head : false;
        const sneak = target.wild && !target.aggro && player.crouching && ['idle', 'graze', 'drink', 'wander'].includes(target.state);
        const sneakMult = w.sneakMult || 1.5;
        let dmg = (w.damage || 8) * game.survival.meleeMult;
        const torpor = w.torpor || 0;
        const res = target.takeDamage(dmg, {
          byPlayer: true, headshot: false, sneak, sneakMult, torpor,
          type: w.fire ? 'fire' : 'physical', effect: w.fire ? 'burn' : null,
        });
        if (res.ignored && res.friendly) {
          game.ui?.toast?.(`${target.displayName} is your companion — you can't hurt it.`, 'info', 1.8);
        } else {
          didSomething = true;
          if (res.killed) this.setHitMarker('kill', 'KILL');
          else if (target.knockedOut) this.setHitMarker('tame', 'KNOCKOUT');
          else if (res.damage >= 45) this.setHitMarker('head', Math.round(res.damage));
          else this.setHitMarker('hit', Math.round(res.damage));
          if (res.knockedOut) this.setHitMarker('tame', 'KNOCKOUT');
          game.effects?.ring?.(target.pos.clone().setY(target.pos.y + 0.3), 0xffffff, 0.25, 1.6, 0.25);
          if (weapon) {
            if (slotItem && player.inventory.slots[slotIndex] && player.inventory.damageSlot(slotIndex, 1)) {
              game.ui?.toast?.(`Your ${held.name} broke!`, 'warning', 3);
              game.audio?.play?.('uiError', { vol: 0.5 });
            }
          }
        }
      }
    }
    if (didSomething) return;
    // 2) Resource nodes
    const node = this._aimedNode() || world.findNearestNode(player.position.x, player.position.z, w.range + (weapon?.tool ? 1.6 : 0.9), player.position.y);
    if (node) {
      const toolInfo = this._toolInfo(w, held);
      const gatherMult = game.survival.gatherMult || 1;
      const out = world.harvestNode(node, toolInfo, gatherMult);
      if (out) {
        const gained = [];
        for (const [id, qty] of Object.entries(out)) {
          const left = player.give(id, qty, { silent: true });
          const added = qty - left;
          if (added > 0) gained.push(`${itemName(id)} ×${added}`);
        }
        if (gained.length) game.ui?.toast?.(`+ ${gained.join(', ')}`, 'loot', 2.4);
        else game.ui?.toast?.('Too heavy to carry more!', 'warning', 2.5);
        game.audio?.play?.(node.kind === 'rock' || node.kind === 'crystal' ? 'mine' : node.kind === 'tree' ? 'chop' : 'gather', { vol: 0.75 });
        if (node.kind === 'tree') game.effects?.leaves?.(new THREE.Vector3(node.x, node.y + 2.2, node.z), 10);
        else game.effects?.dust?.(new THREE.Vector3(node.x, node.y + 0.6, node.z), 6);
        if (slotItem && w.tool && player.inventory.slots[slotIndex] && player.inventory.damageSlot(slotIndex, 1)) {
          game.ui?.toast?.(`Your ${held.name} broke!`, 'warning', 3);
        }
        game.missions?.record?.('harvest', node.kind, 1, { silent: true });
        return;
      }
    }
    // 3) Cave barrier wall
    if (game.inCave && game.caves?.active) {
      const dmg = (w.damage || 8) * game.survival.meleeMult * (weapon?.tool === 'pickaxe' ? 1.35 : 0.8);
      if (game.caves.hitWall(origin, dir, w.range, dmg, true)) {
        this.setHitMarker('hit', '');
        if (weapon && slotItem && player.inventory.slots[slotIndex] && player.inventory.damageSlot(slotIndex, 1)) {
          game.ui?.toast?.(`Your ${held.name} broke!`, 'warning', 3);
        }
        return;
      }
    }
    // 4) Structures can be damaged/demolished only with a pickaxe? Keep structures safe from accidental hits.
    if (game.building.buildMode) return;
    if (this.aimStructure && weapon?.tool === 'pickaxe' && false) { /* reserved */ }
  }

  // -------------------------------------------------------------------------
  // Ranged
  // -------------------------------------------------------------------------
  _fireRanged(slotIndex, slotItem, held, w) {
    const game = this.game, player = game.player, inv = player.inventory;
    const ammo = this._pickAmmo(w, held, inv);
    if (!ammo) {
      const wanted = w.ammo.map((id) => itemName(id)).join(' / ');
      game.ui?.toast?.(`Out of ammunition — needs ${wanted}.`, 'warning', 2.5);
      game.audio?.play?.('uiError', { vol: 0.5 });
      this.cd = 0.35;
      return;
    }
    this.cd = Math.max(0.25, w.cooldown || 1);
    inv.removeItem(ammo.id, 1);
    player.rig.attackT = 1;
    const { origin, dir } = this._ray();
    // Spread
    const aiming = player.aiming;
    const spread = (w.spread || 0.02) * (aiming ? 1 : 1.85);
    const right = new THREE.Vector3().crossVectors(dir, new THREE.Vector3(0, 1, 0));
    if (right.lengthSq() < 0.0001) right.set(1, 0, 0);
    right.normalize();
    const up = new THREE.Vector3().crossVectors(right, dir).normalize();
    dir.addScaledVector(right, (Math.random() - 0.5) * 2 * spread).addScaledVector(up, (Math.random() - 0.5) * 2 * spread).normalize();
    // Slight start offset to the right/down so it looks like it leaves the weapon
    const start = origin.clone().addScaledVector(right, 0.28).addScaledVector(up, -0.22).addScaledVector(dir, 0.9);
    // Projectile visual
    const isArrow = w.projectile === 'arrow' || w.projectile === 'bolt';
    const mesh = new THREE.Mesh(isArrow ? this._arrowGeo : this._projGeo, this._matFor(ammo.fire ? 0xff7a3a : ammo.id.includes('tranq') ? 0xb39aff : w.projectile === 'bullet' ? 0xffe08a : 0xcfc6b0));
    if (isArrow) {
      mesh.scale.set(1, w.projectile === 'bolt' ? 1.0 : 0.85, 1);
      mesh.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir);
    } else mesh.scale.setScalar(w.projectile === 'bullet' ? 0.055 : 0.085);
    mesh.position.copy(start);
    game.scene.add(mesh);
    const speed = w.projectile === 'bullet' ? 240 : w.projectile === 'bolt' ? 95 : w.projectile === 'stone' ? 58 : 82;
    const fireAmmo = !!(ammo.fire || w.fire);
    this.projectiles.push({
      mesh, pos: start.clone(), prev: start.clone(), vel: dir.clone().multiplyScalar(speed),
      weapon: w, heldId: held.id, ammoId: ammo.id, ammoName: ammo.name,
      damage: Math.max(1, (w.damage || 0) + (ammo.damage || 0)),
      torpor: (w.torpor || 0) + (ammo.torpor || 0), fire: fireAmmo,
      range: w.range || 60, traveled: 0, life: 4.5, gravity: w.projectile === 'arrow' || w.projectile === 'bolt' ? 2.2 : w.projectile === 'stone' ? 5.5 : 0.3,
      root: w.root || 0, sneakMult: 1.5, loud: !!w.loud,
    });
    // Audio & muzzle effects
    const sfx = w.projectile === 'bullet' ? 'rifle' : w.projectile === 'bolt' ? 'crossbow' : w.projectile === 'stone' ? 'slingshot' : 'bow';
    game.audio?.play?.(sfx, { vol: w.loud ? 1 : 0.7 });
    if (w.projectile === 'bullet') { game.effects?.smoke?.(start, 4, 0xbdbdbd); game.effects?.shake?.(0.18); }
    if (fireAmmo) game.effects?.embers?.(start, 4);
    // Weapon durability
    if (slotItem && inv.slots[slotIndex] && inv.damageSlot(slotIndex, 1)) {
      game.ui?.toast?.(`Your ${held.name} broke!`, 'warning', 3);
    }
    // Loud shots alert predators
    if (w.loud) {
      for (const c of game.creatures.list) {
        if (!c.wild || c.dead || c.knockedOut || c.tamed) continue;
        if (Math.hypot(c.pos.x - player.position.x, c.pos.z - player.position.z) < 75) {
          if (['aggressive', 'territorial', 'defensive'].includes(c.temperament)) c.alertToThreat(player.position, true);
        }
      }
    }
  }

  _throwWeapon(slotIndex, slotItem, held, w) {
    const game = this.game, player = game.player, inv = player.inventory;
    this.cd = Math.max(0.4, w.cooldown || 1.5);
    player.rig.attackT = 1;
    const { origin, dir } = this._ray();
    const start = origin.clone().addScaledVector(dir, 0.8); start.y -= 0.15;
    const mesh = new THREE.Mesh(this._projGeo, this._matFor(0xb7986c));
    mesh.scale.set(0.14, 0.14, 0.14);
    mesh.position.copy(start);
    game.scene.add(mesh);
    this.projectiles.push({
      mesh, pos: start.clone(), prev: start.clone(), vel: dir.clone().multiplyScalar(34),
      weapon: w, heldId: held.id, ammoId: held.id, ammoName: held.name, damage: 2, torpor: 0, fire: false,
      range: w.range || 26, traveled: 0, life: 4, gravity: 9.5, root: w.root || 0, thrownItem: true, sneakMult: 1.5,
    });
    inv.removeFromSlot(slotIndex, 1);
    game.audio?.play?.('swing', { vol: 0.7 });
    game.audio?.play?.('bow', { vol: 0.35 });
  }

  _updateProjectiles(dt) {
    const game = this.game, player = game.player;
    for (let i = this.projectiles.length - 1; i >= 0; i--) {
      const p = this.projectiles[i];
      p.life -= dt;
      if (p.life <= 0 || p.traveled > p.range) { this._removeProjectile(i, p, null); continue; }
      p.prev.copy(p.pos);
      p.vel.y -= p.gravity * dt;
      const step = _v1.copy(p.vel).multiplyScalar(dt);
      const stepLen = step.length();
      p.pos.add(step);
      p.traveled += stepLen;
      p.mesh.position.copy(p.pos);
      if (p.mesh.geometry === this._arrowGeo) {
        p.mesh.quaternion.setFromUnitVectors(_v2.set(0, 1, 0), _v3.copy(p.vel).normalize());
      }
      const dir = _v3.copy(p.vel).normalize();
      // Creature hits along this frame's segment
      let hit = null, bestFrac = 1.01;
      const inCave = !!game.inCave;
      for (const c of game.creatures.list) {
        if (c.dead || c === player.mount) continue;
        if (inCave ? c.caveIndex == null : c.caveIndex != null) continue;
        const g = c.growth;
        const center = new THREE.Vector3(c.pos.x, c.pos.y + c.model.bodyCenterY * g * 0.95, c.pos.z);
        const radius = Math.max(0.5, c.radius * 1.55 + 0.25);
        // Closest approach of segment prev->pos to center
        const seg = _v1.copy(p.pos).sub(p.prev);
        const toC = _v2.copy(center).sub(p.prev);
        const frac = clamp(toC.dot(seg) / Math.max(1e-6, seg.lengthSq()), 0, 1);
        const closest = _v3.copy(p.prev).addScaledVector(seg, frac);
        const d = closest.distanceTo(center);
        const headPos = c.model.headPivot.getWorldPosition(new THREE.Vector3());
        if (c.model.headCenter) { const hc = c.model.headCenter.clone(); c.model.headPivot.localToWorld(hc); headPos.copy(hc); }
        const headR = Math.max(0.38, Math.min(1.15, c.radius * (c.isBoss ? 0.55 : 0.72)));
        const headHit = closest.distanceTo(headPos) <= headR + 0.15;
        if (d <= radius || headHit) {
          if (frac < bestFrac) {
            bestFrac = frac;
            hit = { creature: c, head: headHit && !(d <= radius * 0.55 && closest.distanceTo(headPos) > headR), point: closest.clone() };
          }
        }
      }
      if (hit) {
        this._projectileHitCreature(i, p, hit, dir);
        continue;
      }
      // World collision: terrain, structures, cave wall
      let collided = false;
      if (inCave) {
        const lz = p.pos.z - CAVE_Y;
        if (game.caves?._wallGroup?.visible && lz < -23.9 && lz > -25.5 && Math.abs(p.pos.x) < 10) {
          game.caves.hitWall(p.prev, dir, 2, p.damage * 1.1, true);
          game.effects?.sparks?.(p.pos.clone(), 8);
          game.effects?.dust?.(p.pos.clone(), 4);
          collided = true;
        } else if (p.pos.y < CAVE_Y + 0.05 || Math.abs(p.pos.x) > 30 || lz < -42 || lz > 38) collided = true;
      } else {
        const h = rawHeight(p.pos.x, p.pos.z);
        if (p.pos.y <= h + 0.05) { game.effects?.dust?.(p.pos.clone(), 5); collided = true; }
        else {
          // Structures (solid piece/stations) are hit by projectiles
          for (const st of game.structures || []) {
            if (Math.abs(p.pos.x - st.x) < 1.8 && Math.abs(p.pos.z - st.z) < 1.8 && p.pos.y > st.y && p.pos.y < st.y + 2.9) { collided = true; break; }
          }
        }
      }
      if (collided) { this._removeProjectile(i, p, true); }
    }
  }

  _projectileHitCreature(index, p, hit, dir) {
    const game = this.game, player = game.player, c = hit.creature;
    const inv = player.inventory;
    const weapon = p.weapon;
    const sneak = c.wild && !c.aggro && player.crouching && ['idle', 'graze', 'drink', 'wander'].includes(c.state);
    const res = c.takeDamage(p.damage, {
      byPlayer: true, headshot: hit.head, sneak, sneakMult: p.sneakMult || 1.5, torpor: p.torpor,
      type: p.fire ? 'fire' : 'physical', effect: p.fire ? 'burn' : null,
    });
    if (p.root && c.wild && !c.dead) {
      if (c.takeRoot) c.takeRoot(p.root); else { c.rooted = Math.max(c.rooted || 0, p.root); c.aggro = true; c.target = { isPlayer: true }; c.state = 'chase'; }
    }
    game.effects?.blood(hit.point, hit.head ? 10 : 5);
    if (p.fire) game.effects?.fire(hit.point, 8, 0.9);
    if (res.ignored && res.friendly) {
      game.ui?.toast?.(`${c.displayName} is your companion — the shot was a glancing blow.`, 'info', 2);
    } else {
      if (res.killed) this.setHitMarker('kill', hit.head ? 'HEADSHOT KILL' : 'KILL');
      else if (res.knockedOut) this.setHitMarker('tame', 'KNOCKOUT');
      else if (hit.head) this.setHitMarker('head', Math.round(res.damage));
      else this.setHitMarker('hit', Math.round(res.damage));
      if (hit.head) game.audio?.play?.('headshot', { vol: 0.8 });
    }
    game.audio?.play?.('hitmarker', { vol: 0.5 });
    this._removeProjectile(index, p, true);
  }

  _removeProjectile(index, p, impact) {
    if (p.mesh?.parent) p.mesh.parent.remove(p.mesh);
    this.projectiles.splice(index, 1);
  }

  // -------------------------------------------------------------------------
  // Mounted actions
  // -------------------------------------------------------------------------
  _mountedAction(slotIndex, slotItem, held) {
    const game = this.game, player = game.player, mount = player.mount;
    if (!mount) return;
    if (this.cd > 0) return;
    const attacks = mount.sp.attacks || [];
    const atk = attacks[0] || { name: 'Strike', dmg: 18, range: 3.2, cooldown: 1.1 };
    const rangeBonus = Math.max(2.2, mount.radius * 1.1 + (atk.range || 3) * 0.5);
    const info = this.getAimedCreatureInfo(14, {});
    const target = info ? info.creature : this._nearestWildInReach(player.getEyePosition(new THREE.Vector3()), player.getLookDir(new THREE.Vector3()), rangeBonus + 2.5);
    this.cd = Math.max(0.85, Math.max(atk.cooldown || 1, 0.9) * 0.92);
    mount.attacking = 0.35;
    mount.attackCd = 0.2;
    game.audio?.play?.('swing', { vol: 0.6 });
    if (target && target.wild && !target.tamed) {
      const dist = Math.hypot(target.pos.x - mount.pos.x, target.pos.z - mount.pos.z);
      if (dist <= rangeBonus + target.radius + 1.4) {
        const sneak = false;
        const warBonus = mount.saddleItem()?.war ? 1.15 : 1;
        let dmg = (atk.dmg || 18) * mount.meleeMult * 1.15 * warBonus;
        const res = target.takeDamage(dmg, {
          byPlayer: true, creditPlayer: true, type: atk.fire ? 'fire' : 'physical', effect: atk.effect || null, torpor: 0,
        });
        if (res.killed) this.setHitMarker('kill', 'KILL');
        else if (res.damage >= 50) this.setHitMarker('head', Math.round(res.damage));
        else this.setHitMarker('hit', Math.round(res.damage));
        if (atk.aoe) {
          game.effects?.ring(target.pos.clone().setY(target.pos.y + 0.4), atk.fire ? 0xff8a3d : 0xcfc6a8, 0.4, 4.5, 0.45);
          for (const c of game.creatures.list) {
            if (c === target || !c.wild || c.dead || c.knockedOut) continue;
            const dd = Math.hypot(c.pos.x - target.pos.x, c.pos.z - target.pos.z);
            if (dd < 4.5) c.takeDamage(dmg * 0.5, { byPlayer: true, creditPlayer: true, type: atk.fire ? 'fire' : 'physical' });
          }
        }
        game.effects?.shake?.(clamp(0.1 + dmg / 300, 0.08, 0.35));
        game.audio?.play?.('hit', { vol: 0.8 });
        game.missions?.record?.('mountAttack', target.speciesId, 1, { silent: true });
        return;
      }
    }
    // Mounted harvesting
    const harvest = mount.sp.ride?.harvest;
    if (harvest && harvest !== 'none' && harvest !== 'fish' && harvest !== 'meat') {
      const nodes = this._nodesNear(mount.pos, 5.5 + mount.radius * 0.5, harvest);
      if (nodes.length) {
        const node = nodes[0];
        const toolMap = { rock: 'pickaxe', wood: 'hatchet', thatch: 'hatchet', berry: null };
        const toolInfo = toolMap[harvest] ? { tool: toolMap[harvest], tier: (mount.sp.ride.harvestPower || 1) >= 2.4 ? 'metal' : 'stone' } : null;
        const power = mount.sp.ride.harvestPower || 1.5;
        const out = game.world.harvestNode(node, toolInfo, (game.survival.gatherMult || 1) * (1 + power * 0.55));
        if (out) {
          const gained = [];
          for (const [id, qty] of Object.entries(out)) {
            const left = player.give(id, qty, { silent: true });
            if (qty - left > 0) gained.push(`${itemName(id)} ×${qty - left}`);
          }
          if (gained.length) game.ui?.toast?.(`${mount.displayName} harvested: ${gained.join(', ')}`, 'loot', 2.6);
          game.audio?.play?.(node.kind === 'rock' ? 'mine' : node.kind === 'tree' ? 'chop' : 'gather', { vol: 0.7 });
          game.effects?.leaves?.(new THREE.Vector3(node.x, node.y + 2, node.z), 8);
          game.missions?.record?.('harvest', node.kind, 1, { silent: true });
          this.setHitMarker('hit', 'HARVEST');
          return;
        }
      }
    }
    // Warning if weapon/tools held while mounted
    if (this.swingT <= 0) {
      this.swingT = 0.2;
      if (harvest && harvest !== 'none' && harvest !== 'meat' && harvest !== 'fish' && !target) {
        // no node nearby: quiet no-op with subtle message occasionally
      }
    }
  }

  _nodesNear(pos, radius, harvestType) {
    const game = this.game, world = game.world;
    if (game.inCave) return [];
    const kinds = harvestType === 'rock' ? ['rock', 'crystal'] : harvestType === 'wood' || harvestType === 'thatch' ? ['tree'] : ['bush', 'plant'];
    const out = [];
    for (const ch of world.chunks.values()) {
      for (const n of ch.nodes) {
        if (n.harvested) continue;
        if (!kinds.includes(n.kind)) continue;
        if (n._mountHarvestAt && game.creatures.time < n._mountHarvestAt) continue;
        const d = Math.hypot(n.x - pos.x, n.z - pos.z);
        if (d <= radius) out.push({ n, d });
      }
    }
    out.sort((a, b) => a.d - b.d);
    if (out.length) out[0].n._mountHarvestAt = game.creatures.time + 0.5;
    return out.map((o) => o.n);
  }

  // -------------------------------------------------------------------------
  // E-key creature interactions (hand tame, knockout feed, saddle, mount)
  // -------------------------------------------------------------------------
  feedCreature(c) {
    const game = this.game, player = game.player, inv = player.inventory;
    if (!c || c.dead || c.tamed) return { ok: false };
    const tam = c.sp.tame || {};
    if (c.knockedOut) {
      // Prefer the favourite, then any accepted food, then narcoberries to top up torpor
      const order = [tam.favorite, ...Object.keys(tam.foods || {})].filter(Boolean);
      for (const id of order) {
        if (inv.countItem(id) > 0) {
          const res = c.feedKnockout(id);
          if (res.ok) {
            inv.removeItem(id, 1);
            game.ui?.toast?.(`Fed ${c.displayName} ${itemName(id)} (${Math.round(c.tameProgress)}% tamed, effectiveness ${Math.round(c.effectiveness * 100)}%)`, 'success', 2.6);
            if (res.tamed) return { ok: true, tamed: true };
            return { ok: true, tamed: false };
          }
        }
      }
      const narco = getItem('narcoberry');
      if (inv.countItem('narcoberry') > 0) {
        inv.removeItem('narcoberry', 1);
        c.giveNarco(narco.healTorporOnCreature || 28);
        game.ui?.toast?.(`Fed ${c.displayName} Narcoberry — torpor topped up. It needs ${c.favoriteName} to trust you.`, 'info', 3);
        return { ok: true, tamed: false, narco: true };
      }
      game.ui?.toast?.(`${c.displayName} needs ${c.favoriteName} (or Narcoberry to stay asleep).`, 'warning', 3.5);
      return { ok: false };
    }
    if (tam.method === 'hand') {
      const order = [tam.favorite, ...Object.keys(tam.foods || {})].filter(Boolean);
      for (const id of order) {
        if (inv.countItem(id) > 0) {
          const res = c.handFeed(id);
          if (res.ok) {
            inv.removeItem(id, 1);
            if (res.tamed) return { ok: true, tamed: true };
            game.ui?.toast?.(`${c.displayName} nibbles ${itemName(id)} — trust ${Math.round(c.tameProgress)}%`, 'success', 2.4);
            return { ok: true, tamed: false };
          } else {
            game.ui?.toast?.(res.msg || 'It refuses the food.', 'info', 2.5);
            return { ok: false };
          }
        }
      }
      game.ui?.toast?.(`${c.displayName} is shy. Hold ${c.favoriteName} in your pack and press E to hand-feed it.`, 'info', 3.5);
      return { ok: false };
    }
    // Knockout-method species that is awake
    game.ui?.toast?.(`${c.displayName} must be knocked out with torpor before you can feed it (${c.favoriteName}).`, 'info', 3.5);
    return { ok: false };
  }

  // -------------------------------------------------------------------------
  // Update
  // -------------------------------------------------------------------------
  update(dt) {
    if (this.cd > 0) this.cd -= dt;
    if (this.useCd > 0) this.useCd -= dt;
    if (this.fishCd > 0) this.fishCd -= dt;
    if (this.swingT > 0) this.swingT -= dt;
    if (this.hitMarker.t > 0) this.hitMarker.t -= dt;
    this.refreshAim();
    this._updateProjectiles(dt);
  }
}
