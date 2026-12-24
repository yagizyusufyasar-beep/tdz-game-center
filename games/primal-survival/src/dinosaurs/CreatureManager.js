// Spawns, tracks and persists every creature in the world: wild herds and packs, tamed companions,
// cave guardians, clutches of eggs and the Ashcrown end boss.
import * as THREE from 'three';
import { Creature, speciesLoot, WHISTLE_ORDERS, PLAYER_TARGET } from './Creature.js';
import { SPECIES_LIST, SPECIES_BY_ID, getSpecies } from './SpeciesDatabase.js';
import { rawHeight, WATER_LEVEL, landBiomeAt, ambientTemperature, VOLC, findLandNear } from '../world/Terrain.js';
import { CAVE_Y } from '../world/Caves.js';
import { clamp, rand, randInt, chance, pick, uid, TAU, angleDiff } from '../core/Utils.js';
import { getItem, itemName } from '../items/ItemDatabase.js';

const WILD_TARGET = { low: 9, medium: 13, high: 17, ultra: 20 };

function weightedSpecies(list) {
  let total = 0;
  for (const s of list) total += (s.spawnWeight || 1);
  if (total <= 0) return null;
  let r = Math.random() * total;
  for (const s of list) { r -= (s.spawnWeight || 1); if (r <= 0) return s; }
  return list[list.length - 1];
}

export class CreatureManager {
  constructor(game) {
    this.game = game;
    this.root = new THREE.Group();
    this.root.name = 'creatures';
    game.scene.add(this.root);
    this.list = [];
    this.eggs = [];
    this.time = 0;
    this.callBudget = 0;
    this.spawnTimer = 2;
    this.scanTimer = 0;
    this.guide = {}; // speciesId -> { seen, tamed, killed, maxLevel }
    this.stats = { tamed: 0, knockedOut: 0, killed: 0, bred: 0, hatched: 0 };
    this.boss = null;
    this._despawnTimer = 0;
  }

  // -------------------------------------------------------------------------
  // Bookkeeping
  // -------------------------------------------------------------------------
  get tamedList() { return this.list.filter((c) => c.tamed && !c.dead); }
  get wildCount() { return this.list.filter((c) => c.wild && !c.isGuardian && !c.isBoss && c.caveIndex == null).length; }

  guideFor(speciesId) {
    let g = this.guide[speciesId];
    if (!g) {
      const sp = getSpecies(speciesId);
      g = { seen: false, tamed: 0, killed: 0, maxLevel: 0, firstSeenAt: null };
      if (sp) this.guide[speciesId] = g;
    }
    return g;
  }

  recordSeen(sp, level, opts = {}) {
    const g = this.guideFor(sp.id);
    g.seen = true;
    if (level > (g.maxLevel || 0)) g.maxLevel = level;
    if (opts.tamed) g.tamed = (g.tamed || 0) + opts.tamed;
    if (opts.killed) g.killed = (g.killed || 0) + opts.killed;
    if (!g.firstSeenAt) g.firstSeenAt = Date.now();
    return g;
  }

  add(c) {
    this.list.push(c);
    if (c.group.parent !== this.root) this.root.add(c.group);
    if (c.wild) this.recordSeen(c.sp, c.level);
    return c;
  }

  spawn(speciesId, opts = {}) {
    const sp = typeof speciesId === 'string' ? SPECIES_BY_ID[speciesId] : speciesId;
    if (!sp) return null;
    const c = new Creature(this, sp, opts);
    return this.add(c);
  }

  removeCreature(c, silent = false) {
    const i = this.list.indexOf(c);
    if (i >= 0) this.list.splice(i, 1);
    if (c.group.parent) c.group.parent.remove(c.group);
    if (this.boss === c) this.boss = null;
    if (c.ridden && this.game.player?.mount === c) {
      try { this.game.player.dismount(); } catch (_) { /* ignore */ }
    }
  }

  // -------------------------------------------------------------------------
  // Wild spawning
  // -------------------------------------------------------------------------
  _targetWild() {
    const q = (this.game.settings && this.game.settings.quality) || 'medium';
    return WILD_TARGET[q] ?? 13;
  }

  _pickSpawnPoint(px, pz, aquatic = false) {
    const angle = rand(0, TAU);
    const dist = rand(44, 92);
    const x = clamp(px + Math.cos(angle) * dist, -1400, 1400);
    const z = clamp(pz + Math.sin(angle) * dist, -1400, 1400);
    const raw = rawHeight(x, z);
    if (aquatic) {
      if (raw > WATER_LEVEL - 3.0) return null;
      return { x, z, y: clamp(raw + 2.2, WATER_LEVEL - 5.0, WATER_LEVEL - 1.2), biome: 'ocean', raw };
    }
    if (raw < WATER_LEVEL + 1.1) return null;
    const biome = landBiomeAt(x, z);
    if (Math.abs(x - VOLC[0]) < 120 && Math.abs(z - VOLC[1]) < 120) return null; // keep the caldera clear
    return { x, z, raw, biome };
  }

  _trySpawnWild(force = false) {
    const game = this.game, player = game?.player;
    if (!player || game.inCave || this.boss) return;
    const alive = this.wildCount;
    const target = this._targetWild();
    if (!force && alive >= target) return;
    if (alive >= target + 2) return;
    // Aquatic attempt
    if (chance(0.2)) {
      const p = this._pickSpawnPoint(player.position.x, player.position.z, true);
      if (p) {
        const aquatics = SPECIES_LIST.filter((s) => s.bodyType === 'aquatic' && s.id !== 'ashcrown');
        const sp = weightedSpecies(aquatics);
        if (sp) {
          const count = Math.random() < 0.5 ? 2 : 1;
          for (let i = 0; i < count; i++) {
            const ox = (i === 0 ? 0 : rand(-6, 6)), oz = (i === 0 ? 0 : rand(-6, 6));
            const raw = rawHeight(p.x + ox, p.z + oz);
            if (raw < WATER_LEVEL - 2.2) {
              this.spawn(sp.id, { x: p.x + ox, z: p.z + oz, y: clamp(raw + 2.0, WATER_LEVEL - 5.2, WATER_LEVEL - 1.3), level: randInt(sp.levelRange[0], Math.max(sp.levelRange[0], Math.ceil((sp.levelRange[0] + sp.levelRange[1]) / 2))) });
            }
          }
          return;
        }
      }
      return;
    }
    const p = this._pickSpawnPoint(player.position.x, player.position.z, false);
    if (!p) return;
    // Dusk/night weighting for nocturnal creatures
    const night = game.world?.sky?.isNight;
    const candidates = SPECIES_LIST.filter((s) => {
      if (s.id === 'ashcrown' || s.bodyType === 'aquatic' || s.bodyType === 'boss') return false;
      if (!s.habitat || !s.habitat.includes(p.biome)) return false;
      if (s.activity === 'nocturnal' && !night && chance(0.75)) return false;
      if (s.activity === 'diurnal' && night && chance(0.55)) return false;
      return true;
    });
    if (!candidates.length) {
      // Fall back to dodos and compys so the world never feels empty.
      const fallback = SPECIES_LIST.filter((s) => ['dodo', 'compy', 'parasaur'].includes(s.id));
      const sp = weightedSpecies(fallback);
      if (sp) this.spawn(sp.id, { x: p.x, z: p.z, level: randInt(sp.levelRange[0], sp.levelRange[1]) });
      return;
    }
    const sp = weightedSpecies(candidates);
    if (!sp) return;
    const group = sp.group || { type: 'solitary', min: 1, max: 1 };
    let count = group.type === 'solitary' ? 1 : randInt(group.min, group.max);
    // don't let aggressive packs spawn right on top of the player
    const aggressive = sp.temperament === 'aggressive' && group.type === 'pack';
    if (aggressive && !force) count = Math.min(count, 3);
    const baseLevel = sp.tame.method === 'none' ? randInt(sp.levelRange[0], sp.levelRange[1]) : randInt(sp.levelRange[0], sp.levelRange[1]);
    const leader = this.spawn(sp.id, { x: p.x, z: p.z, level: baseLevel, yaw: rand(0, TAU) });
    if (!leader) return;
    for (let i = 1; i < count; i++) {
      const a = rand(0, TAU), r = rand(2.5, 7.5);
      const x = p.x + Math.cos(a) * r, z = p.z + Math.sin(a) * r;
      const raw = rawHeight(x, z);
      if (raw < WATER_LEVEL + 0.9) continue;
      const member = this.spawn(sp.id, { x, z, level: Math.max(sp.levelRange[0], baseLevel + randInt(-3, 3)), yaw: rand(0, TAU) });
      if (member) member.herdLeader = leader;
    }
  }

  // -------------------------------------------------------------------------
  // Special spawns
  // -------------------------------------------------------------------------
  spawnCaveGuardian(spec, index) {
    // spec uses guardianSpecies / guardianLevel / guardianName
    const sp = SPECIES_BY_ID[spec.guardianSpecies] || SPECIES_BY_ID.raptor;
    const g = this.spawn(sp.id, {
      x: 0, z: CAVE_Y - 11, y: CAVE_Y, _spawnCaveZ: -11, yaw: Math.PI,
      level: spec.guardianLevel || 10, name: spec.guardianName || `${sp.name} Guardian`,
      wild: true, caveIndex: index, isGuardian: true, state: 'idle',
    });
    if (g) {
      g.home.set(0, CAVE_Y, CAVE_Y - 11);
      g.maxHp = Math.round(g.maxHp * 1.35); g.hp = g.maxHp;
      g._isGuardianOf = index;
    }
    return g;
  }

  despawnCaveCreatures() {
    for (const c of [...this.list]) {
      if (c.caveIndex != null) {
        if (this.game.player?.mount === c) { try { this.game.player.dismount(); } catch (_) { /* ignore */ } }
        this.removeCreature(c);
      }
    }
  }

  spawnBoss() {
    if (this.boss && !this.boss.dead) return this.boss;
    const gate = this.game.world?.bossGate;
    const gx = gate ? gate.x : VOLC[0], gz = gate ? gate.z + 14 : VOLC[1] + 14;
    const sp = SPECIES_BY_ID.ashcrown;
    const boss = this.spawn('ashcrown', {
      x: gx, z: gz, y: rawHeight(gx, gz) + 0.5, level: 30, name: 'Ashcrown', wild: true, state: 'chase',
    });
    if (boss) {
      boss.home.set(gx, boss.pos.y, gz);
      boss.aggro = true; boss.target = PLAYER_TARGET;
      boss.hp = boss.maxHp;
      boss.group.scale.multiplyScalar(1.12);
      this.boss = boss;
      this.recordSeen(sp, 30);
      this.game.audio.play('bossRoar', { vol: 1 });
      this.game.effects.ring(boss.pos.clone().setY(boss.pos.y + 1), 0xff7a3d, 1, 22, 0.9);
      this.game.effects.shake(0.6);
    }
    return boss;
  }

  removeBoss() {
    if (this.boss) {
      if (!this.boss.dead) this.removeCreature(this.boss);
      else { this.removeCreature(this.boss); }
    }
    this.boss = null;
  }

  // -------------------------------------------------------------------------
  // Events from creatures
  // -------------------------------------------------------------------------
  onKnockout(c) {
    this.stats.knockedOut++;
    this.recordSeen(c.sp, c.level);
    if (this.game.missions) {
      this.game.missions.record('knockout', c.speciesId, 1);
      this.game.missions.record('knockout', 'any', 1);
    }
    this.game.ui?.toast?.(`${c.displayName} is unconscious! Feed it ${c.favoriteName} (E) to tame it.`, 'info', 5);
    this.game.audio.play('whistle', { vol: 0.25 });
  }

  onWake(c) {
    this.game.ui?.toast?.(`${c.displayName} shook off the torpor and woke up!`, 'warning', 4);
  }

  onTame(c, method, wasWild) {
    this.stats.tamed++;
    this.recordSeen(c.sp, c.level, { tamed: 1 });
    if (this.game.missions) {
      this.game.missions.record('tame', c.speciesId, 1);
      this.game.missions.record('tame', 'any', 1);
    }
    this.game.audio.play('tameSuccess');
    const pos = c.pos.clone(); pos.y += c.model.bodyCenterY * c.growth;
    this.game.effects.sparkle(pos, [0xffd27a, 0xffffff, 0x9be8a8]);
    this.game.effects.ring(c.pos, 0xffd27a, 0.5, 6, 0.6);
    this.game.ui?.banner?.(`${c.displayName} Tamed!`, `${method === 'hand' ? 'Hand-fed trust' : 'Knockout & feed'} • Level ${c.level} ${c.gender === 'male' ? '♂' : '♀'}`, 'tame');
    const tips = [];
    if (c.sp.ride) tips.push('needs a matching saddle to ride');
    tips.push('press Q to give whistle orders');
    this.game.ui?.toast?.(`${c.displayName} joins your roster — ${tips.join(', ')}.`, 'success', 6);
  }

  onCreatureDeath(c, opts = {}) {
    this.stats.killed++;
    this.recordSeen(c.sp, c.level, { killed: 1 });
    const game = this.game, player = game.player;
    const credited = !!opts.credited;
    const mid = c.pos.clone(); mid.y += c.model.bodyCenterY * c.growth;
    if (c.isGuardian) {
      game.caves?.onGuardianDeath?.();
      game.ui?.banner?.(`${c.displayName} Slain`, 'The vault barrier hums — break it down', 'discovery');
      game.effects.ring(c.pos, 0xffd27a, 0.6, 12, 0.8);
    } else if (c.isBoss) {
      game.onBossDefeated?.(c);
      return;
    } else if (c.tamed) {
      game.ui?.toast?.(`${c.displayName} has fallen.`, 'danger', 5);
      game.audio.play('death', { vol: 0.6 });
      // Remove a fallen companion after the carcass lingers briefly
      c._removeAt = this.time + 20;
      return;
    }
    if (game.missions) {
      game.missions.record('kill', c.speciesId, 1);
      game.missions.record('kill', 'any', 1);
    }
    // Loot
    if (credited && player && !c.isBoss) {
      const loot = speciesLoot(c.sp);
      if (c.isGuardian) loot.push(['crystal', 2], ['prime_hide', 1]);
      const gained = [];
      for (const [id, qty] of loot) {
        const n = Math.max(1, Math.round(qty * (c.isGuardian ? 1.4 : 1)));
        const left = player.inventory.add(id, n);
        const added = n - left;
        if (added > 0) gained.push(`${itemName(id)} ×${added}`);
        // Overflow is left behind (inventory full or over the weight limit).
        if (left > 0) game.ui?.toast?.(`Too heavy to carry ${left} × ${itemName(id)} — it was left behind.`, 'warning', 4);
      }
      if (gained.length) game.ui?.toast?.(`Harvested: ${gained.join(', ')}`, 'loot', 4);
      game.audio.play('gather', { vol: 0.5 });
    }
    game.audio.play('hurt', { vol: 0.35 });
  }

  // -------------------------------------------------------------------------
  // Breeding
  // -------------------------------------------------------------------------
  _eligibleMother(a) {
    return a && a.tamed && !a.dead && a.isAdult && a.gender === 'female' && !a.pregnant && a.breedCooldown <= 0 && a.sp.breed?.mode;
  }
  _eligibleFather(a) {
    return a && a.tamed && !a.dead && a.isAdult && a.gender === 'male' && a.breedCooldown <= 0 && a.sp.breed?.mode;
  }

  breed(creature) {
    if (!creature || !creature.tamed) return { ok: false, msg: 'Only tamed creatures can breed.' };
    const sp = creature.sp;
    if (!sp.breed || !sp.breed.mode) return { ok: false, msg: `${sp.name} cannot breed.` };
    if (!creature.isAdult) return { ok: false, msg: `${creature.displayName} is too young to breed.` };
    if (creature.pregnant) return { ok: false, msg: `${creature.displayName} is already expecting.` };
    if (creature.breedCooldown > 0) return { ok: false, msg: `${creature.displayName} needs rest before breeding again.` };
    const wantFemale = creature.gender === 'male';
    let best = null, bd = 64;
    for (const c of this.list) {
      if (c === creature || c.speciesId !== creature.speciesId || c.caveIndex !== creature.caveIndex) continue;
      const ok = wantFemale ? this._eligibleMother(c) : this._eligibleFather(c);
      if (!ok) continue;
      const d = Math.hypot(c.pos.x - creature.pos.x, c.pos.z - creature.pos.z);
      if (d < bd) { bd = d; best = c; }
    }
    if (!best) return { ok: false, msg: `No eligible ${wantFemale ? 'female' : 'male'} ${sp.name} nearby. Tame a mate first.` };
    const mother = wantFemale ? best : creature, father = wantFemale ? creature : best;
    return this._pair(mother, father);
  }

  _pair(mother, father) {
    const sp = mother.sp;
    const breed = sp.breed;
    const gestation = Math.max(20, breed.gestation || 45);
    const cd = Math.max(60, (breed.gestation || breed.incubate || 45) * 1.6 + 45);
    mother.breedCooldown = cd; father.breedCooldown = cd;
    mother.care = Math.min(100, mother.care + 8); father.care = Math.min(100, father.care + 8);
    const parents = {
      bonuses: [mother.bonuses, father.bonuses],
      generation: Math.max(mother.generation || 0, father.generation || 0) + 1,
      level: Math.max(1, Math.round((mother.level + father.level) * 0.35)),
      motherName: mother.displayName, fatherName: father.displayName,
    };
    // Shared heart particles
    const mid = mother.pos.clone().add(father.pos).multiplyScalar(0.5); mid.y += 1.2;
    this.game.effects.sparkle(mid, [0xff8aa8, 0xffd27a, 0xffffff]);
    this.game.audio.play('tameFeed', { vol: 0.6 });
    if (this.game.missions) {
      this.game.missions.record('breed', sp.id, 1);
      this.game.missions.record('breed', 'any', 1);
    }
    this.stats.bred++;
    if (breed.mode === 'live') {
      mother.pregnant = { timer: gestation, total: gestation, ...parents, x: mother.pos.x, z: mother.pos.z };
      this.game.ui?.toast?.(`${mother.displayName} is expecting! Birth in about ${Math.round(gestation)}s.`, 'success', 5);
      return { ok: true, msg: `${mother.displayName} is expecting a calf.`, mode: 'live' };
    }
    // Egg laying: a small clutch near the mother
    const count = chance(0.55) ? 2 : 1;
    const clutch = this._layClutch(mother, count, parents, breed);
    this.game.ui?.toast?.(`${mother.displayName} laid ${count === 1 ? 'an egg' : `${count} eggs`}! Keep them between ${breed.tempMin}°C and ${breed.tempMax}°C.`, 'success', 6);
    return { ok: true, msg: `${count} egg${count > 1 ? 's' : ''} laid.`, mode: 'egg', clutch };
  }

  _layClutch(mother, count, parents, breed) {
    const eggs = [];
    for (let i = 0; i < count; i++) {
      const a = rand(0, TAU), r = 1.4 + i * 0.55 + rand(0, 0.3);
      let x = mother.pos.x + Math.cos(a) * r, z = mother.pos.z + Math.sin(a) * r;
      if (mother.caveIndex == null) {
        const safe = findLandNear(x, z, 4, 0.5);
        if (safe) { x = safe.x; z = safe.z; }
      }
      const y = mother.caveIndex != null ? CAVE_Y : rawHeight(x, z);
      const egg = {
        id: uid('egg'), speciesId: mother.speciesId, caveIndex: mother.caveIndex ?? null,
        x, y, z, parents: JSON.parse(JSON.stringify(parents)),
        tempMin: breed.tempMin ?? 20, tempMax: breed.tempMax ?? 30,
        total: Math.max(25, breed.incubate || 60), progress: 0, health: 100, ready: false,
        size: clamp(0.22 + (mother.sp.size || 1) * 0.12, 0.22, 0.62), yaw: rand(0, TAU),
      };
      egg.mesh = this._makeEggMesh(egg);
      this.root.add(egg.mesh);
      this.eggs.push(egg);
      eggs.push(egg);
    }
    const clutch = { speciesId: mother.speciesId, x: mother.pos.x, z: mother.pos.z, eggs };
    return clutch;
  }

  _makeEggMesh(egg) {
    const sp = SPECIES_BY_ID[egg.speciesId];
    const col = new THREE.Color(sp?.colors?.accent || '#e8d8b0');
    const geo = new THREE.SphereGeometry(egg.size, 12, 10);
    const mat = new THREE.MeshStandardMaterial({ color: col, roughness: 0.45, metalness: 0.05, emissive: col, emissiveIntensity: 0.12 });
    const mesh = new THREE.Mesh(geo, mat);
    mesh.scale.set(0.82, 1.25, 0.82);
    mesh.position.set(egg.x, egg.y + egg.size * 1.22, egg.z);
    mesh.rotation.y = egg.yaw;
    mesh.castShadow = true;
    // speckles
    const spMat = new THREE.MeshStandardMaterial({ color: 0x5a4635, roughness: 0.6 });
    for (let i = 0; i < 3; i++) {
      const dot = new THREE.Mesh(new THREE.SphereGeometry(egg.size * (0.14 - i * 0.02), 6, 5), spMat);
      const a = i * 2.2 + 0.4;
      dot.position.set(Math.cos(a) * egg.size * 0.62, (i - 1) * egg.size * 0.42, Math.sin(a) * egg.size * 0.62);
      mesh.add(dot);
    }
    return mesh;
  }

  _eggTemperature(egg) {
    const game = this.game;
    if (egg.caveIndex != null) {
      const theme = game.caves?.spec?.id;
      const base = theme === 'ember' ? 31 : theme === 'frost' ? -3 : theme === 'verdant' ? 22 : theme === 'tide' ? 16 : 12;
      return base;
    }
    const raw = rawHeight(egg.x, egg.z);
    const biome = landBiomeAt(egg.x, egg.z);
    const sky = game.world.sky;
    let temp = ambientTemperature(egg.x, egg.z, raw, biome, sky.hour, sky.weather);
    // Nearby fires and shelters warm (or shade) the clutch.
    const structs = game.structures || [];
    for (const st of structs) {
      if (st.broken) continue;
      const d = Math.hypot(st.x - egg.x, st.z - egg.z);
      const w = st.def?.warmth || 0;
      if (w && d < (st.def.radius || 2) + 4.5) temp += w * 0.75 * (1 - clamp(d / ((st.def.radius || 2) + 4.5), 0, 1) * 0.5);
    }
    return temp;
  }

  _updateEggs(dt) {
    if (!this.eggs.length) return;
    const player = this.game.player;
    for (let i = this.eggs.length - 1; i >= 0; i--) {
      const egg = this.eggs[i];
      const temp = this._eggTemperature(egg);
      egg.temp = temp;
      const mid = (egg.tempMin + egg.tempMax) / 2;
      const inRange = temp >= egg.tempMin && temp <= egg.tempMax;
      const delta = temp < egg.tempMin ? egg.tempMin - temp : temp > egg.tempMax ? temp - egg.tempMax : 0;
      const rate = inRange ? 1 : delta <= 4 ? 0.45 : delta <= 9 ? 0.12 : 0;
      if (rate > 0) egg.progress += dt * rate; else egg.health = Math.max(0, egg.health - dt * 0.9);
      if (delta > 12) egg.health = Math.max(0, egg.health - dt * 1.8);
      // Visual feedback: healthy eggs glow warmer; too cold they turn blue-ish
      if (egg.mesh) {
        const good = rate >= 0.45;
        const pulse = egg.ready ? 2.0 + Math.sin(this.time * 5) * 0.8 : (good ? 0.35 + Math.sin(this.time * 2 + egg.x) * 0.1 : 0.08);
        egg.mesh.material.emissiveIntensity = pulse;
        egg.mesh.visible = !egg._dead;
      }
      if (egg.progress >= egg.total && !egg.ready) {
        egg.ready = true;
        egg.mesh.material.emissiveIntensity = 2.2;
      }
      if (egg.ready) {
        egg.pulseT = (egg.pulseT ?? 0) + dt;
        if (egg.mesh) { egg.mesh.scale.x = 0.82 + Math.sin(this.time * 9 + egg.x) * 0.05; egg.mesh.scale.z = egg.mesh.scale.x; }
        const nearby = player && Math.hypot(player.position.x - egg.x, player.position.z - egg.z) < 70 && ((player.inCave || false) === (egg.caveIndex != null));
        if (egg.pulseT > 6 || (egg.pulseT > 1.5 && nearby && egg._hatching)) {
          this._hatchEgg(egg, i);
          continue;
        }
      }
      // Perished egg
      if (egg.health <= 0 && !egg._dead) {
        egg._dead = true; egg.ready = false;
        this.game.ui?.toast?.(`A ${SPECIES_BY_ID[egg.speciesId]?.name || 'creature'} egg perished — it was too ${temp < egg.tempMin ? 'cold' : 'hot'}.`, 'danger', 5);
        egg.removeAt = this.time + 8;
      }
      if (egg._dead && this.time > (egg.removeAt || 0)) {
        if (egg.mesh) this.root.remove(egg.mesh);
        this.eggs.splice(i, 1);
      }
    }
  }

  _hatchEgg(egg, index) {
    if (egg.mesh) this.root.remove(egg.mesh);
    if (index != null) this.eggs.splice(index, 1);
    const pos = { x: egg.x, y: egg.y, z: egg.z };
    this.game.effects.ring(new THREE.Vector3(egg.x, egg.y + 0.4, egg.z), 0xffd27a, 0.4, 4, 0.5);
    this.game.audio.play('hatch', { vol: 0.9 });
    this._spawnOffspring(egg.speciesId, egg.parents, pos, egg.caveIndex);
    if (this.game.ui?.toast) this.game.ui.toast(`A ${SPECIES_BY_ID[egg.speciesId]?.name || 'creature'} hatchling broke free of its egg!`, 'success', 5);
  }

  _completeBirth(mother, p) {
    const pos = { x: mother.pos.x + 1.2, y: mother.pos.y, z: mother.pos.z + 1.2 };
    this.game.effects.ring(mother.pos, 0xffb3c6, 0.4, 4, 0.5);
    this.game.audio.play('hatch', { vol: 0.8 });
    this._spawnOffspring(mother.speciesId, p, pos, mother.caveIndex);
    this.game.ui?.toast?.(`${mother.displayName} gave birth to a healthy ${mother.sp.name} calf!`, 'success', 5);
  }

  _inheritBonuses(parents) {
    const [a, b] = parents.bonuses || [{}, {}];
    const out = {};
    const muts = [];
    for (const k of ['hp', 'melee', 'speed', 'stamina']) {
      const base = ((a[k] ?? 1) + (b[k] ?? 1)) / 2;
      let v = base;
      if (chance(0.12)) { v += 0.08; muts.push(k); }
      out[k] = Math.round(v * 100) / 100;
    }
    return { bonuses: out, mutation: muts.length ? muts : null };
  }

  _spawnOffspring(speciesId, parents, pos, caveIndex = null) {
    const sp = SPECIES_BY_ID[speciesId];
    if (!sp) return null;
    const { bonuses, mutation } = this._inheritBonuses(parents);
    const opts = {
      x: pos.x, z: pos.z, y: caveIndex != null ? CAVE_Y : null,
      tamed: true, wild: false, growth: 0.45, care: 85,
      generation: parents.generation ?? 1, bonuses, mutation,
      level: parents.level ?? 1, raisedFromBaby: true, state: 'follow', order: 'follow',
    };
    if (caveIndex != null) { opts.caveIndex = caveIndex; opts._spawnCaveZ = -6; }
    const baby = this.spawn(sp.id, opts);
    if (!baby) return null;
    baby.home.copy(baby.pos);
    baby.maxHp = Math.round(baby.maxHp * 0.5); baby.hp = baby.maxHp;
    baby.tameProgress = 100;
    this.stats.hatched++;
    if (mutation) {
      baby.name = `${sp.name} (${mutation.join('+')} mutant)`;
    }
    this.recordSeen(sp, baby.level, { tamed: 1 });
    if (this.game.missions) {
      this.game.missions.record('hatch', speciesId, 1);
      this.game.missions.record('hatch', 'any', 1);
      if (baby.growth >= 1) { this.game.missions.record('adult', speciesId, 1); this.game.missions.record('adult', 'any', 1); }
    }
    if (this.game.ui?.banner) this.game.ui.banner('New Life', `${sp.name} • Generation ${baby.generation}${mutation ? ' • Mutation: ' + mutation.join(', ') : ''}`, 'tame');
    return baby;
  }

  // -------------------------------------------------------------------------
  // Orders
  // -------------------------------------------------------------------------
  applyWhistle(orderId, opts = {}) {
    const order = WHISTLE_ORDERS.find((o) => o.id === orderId);
    if (!order) return { count: 0, msg: 'Unknown order' };
    const player = this.game.player;
    let point = opts.point || null;
    if (orderId === 'move' && !point && player) {
      const f = player.getForwardFlat ? player.getForwardFlat() : { x: Math.sin(player.camYaw), z: Math.cos(player.camYaw) };
      point = { x: player.position.x + f.x * 9, z: player.position.z + f.z * 9 };
    }
    let target = opts.target || null;
    if (orderId === 'attack' && !target && this.game.combat?.getAimedCreature) {
      target = this.game.combat.getAimedCreature(38);
    }
    if (orderId === 'attack' && !target) return { count: 0, msg: 'No wild target in sight.' };
    if (orderId === 'move' && !point) return { count: 0, msg: 'No destination.' };
    let count = 0;
    for (const c of this.list) {
      if (!c.tamed || c.dead) continue;
      if (c.ridden) continue;
      if (this.game.inCave && c.caveIndex == null) continue;
      if (target && c.speciesId === 'dodo') { /* dodos still obey but are weak */ }
      c.applyOrder(orderId, { target, point });
      count++;
    }
    if (orderId === 'attack' && target) this.game.missions?.record?.('whistleAttack', target.speciesId, 1, { silent: true });
    this.game.audio.play('whistle', { vol: 0.6 });
    return { count, msg: count ? `${order.name}: ${count} companion${count > 1 ? 's' : ''}` : 'No companions nearby to hear you.' };
  }

  // -------------------------------------------------------------------------
  // Update
  // -------------------------------------------------------------------------
  update(dt) {
    this.time += dt;
    this.callBudget = Math.max(0, this.callBudget - dt);
    const game = this.game, player = game.player;
    if (!player) return;

    // Update each creature
    for (let i = this.list.length - 1; i >= 0; i--) {
      const c = this.list[i];
      if (game.inCave && c.caveIndex == null && c.ridden) {
        // A mount cannot be ridden into a cave; dismount safely.
        try { player.dismount(); } catch (_) { /* ignore */ }
      }
      c.update(dt);
      // Cleanup
      if (c.dead) {
        const isBoss = c.isBoss;
        if (!isBoss) {
          const limit = c._removeAt ? c._removeAt - this.time : (c.caveIndex != null ? 8 : c.tamed ? 24 : 16);
          if (limit <= 0) { this.removeCreature(c); continue; }
        }
      }
    }

    // Egg incubation
    this._updateEggs(dt);

    // Field guide sightings
    this.scanTimer -= dt;
    if (this.scanTimer <= 0) {
      this.scanTimer = 0.5;
      for (const c of this.list) {
        if (c.dead || c.caveIndex != null) continue;
        const d = Math.hypot(c.pos.x - player.position.x, c.pos.z - player.position.z);
        if (d < 70) this.recordSeen(c.sp, c.level);
      }
      if (game.settings) {
        // nothing
      }
    }

    // Wild population management
    this.spawnTimer -= dt;
    if (this.spawnTimer <= 0) {
      this.spawnTimer = rand(1.1, 2.2);
      this._trySpawnWild();
    }
    this._despawnTimer -= dt;
    if (this._despawnTimer <= 0) {
      this._despawnTimer = 2.0;
      const maxD = 170;
      for (let i = this.list.length - 1; i >= 0; i--) {
        const c = this.list[i];
        if (!c.wild || c.tamed || c.isGuardian || c.isBoss || c.caveIndex != null) continue;
        if (c.knockedOut || c.aggro) continue;
        const d = Math.hypot(c.pos.x - player.position.x, c.pos.z - player.position.z);
        if (d > maxD) this.removeCreature(c);
      }
    }
  }

  // -------------------------------------------------------------------------
  // Serialization
  // -------------------------------------------------------------------------
  serialize() {
    return {
      tamed: this.list.filter((c) => c.tamed && !c.dead).map((c) => c.serialize()),
      eggs: this.eggs.filter((e) => !e._dead).map((e) => ({
        id: e.id, speciesId: e.speciesId, caveIndex: e.caveIndex, x: e.x, y: e.y, z: e.z,
        parents: e.parents, tempMin: e.tempMin, tempMax: e.tempMax, total: e.total,
        progress: Math.round(e.progress * 10) / 10, health: e.health, ready: !!e.ready, size: e.size, yaw: e.yaw,
      })),
      guide: this.guide, stats: this.stats,
    };
  }

  load(data, playerPos) {
    // Clear everything
    for (const c of [...this.list]) this.removeCreature(c);
    for (const e of this.eggs) if (e.mesh) this.root.remove(e.mesh);
    this.eggs = [];
    this.boss = null;
    if (!data) { this.guide = {}; return; }
    this.guide = data.guide || {};
    this.stats = { tamed: 0, knockedOut: 0, killed: 0, bred: 0, hatched: 0, ...(data.stats || {}) };
    // Tamed roster
    for (const d of data.tamed || []) {
      const c = this.spawn(d.speciesId, {
        id: d.id, level: d.level, name: d.name, customName: d.customName, gender: d.gender,
        growth: d.growth, care: d.care, generation: d.generation, bonuses: d.bonuses, mutation: d.mutation,
        tamedAt: d.tamedAt, raisedFromBaby: d.raisedFromBaby, order: d.order, state: d.state,
        x: d.x, y: d.y, z: d.z, yaw: d.yaw, hp: d.hp, saddle: d.saddle,
        tamed: true, wild: false, home: d.home, breedCooldown: d.breedCooldown,
      });
      if (!c) continue;
      c.wild = false; c.tamed = true; c.tameProgress = 100;
      if (d.home) c.home.set(d.home.x, d.home.y, d.home.z);
      if (d.pregnant) c.pregnant = { ...d.pregnant };
      c.hp = clamp(d.hp ?? c.maxHp, 1, c.maxHp);
      // Keep companions near the player after loading if their saved spot is absurdly far.
      if (playerPos && Math.hypot(c.pos.x - playerPos.x, c.pos.z - playerPos.z) > 90) {
        c._teleportNearPlayer?.();
      }
    }
    // Eggs
    for (const e of data.eggs || []) {
      const egg = { ...e, mesh: null };
      try { egg.mesh = this._makeEggMesh(egg); this.root.add(egg.mesh); } catch (_) { /* ignore */ }
      this.eggs.push(egg);
    }
    // If saved while in a cave, the cave system will respawn the guardian on entry.
    this.spawnTimer = 1.0;
  }

  reset() {
    for (const c of [...this.list]) this.removeCreature(c);
    for (const e of this.eggs) if (e.mesh) this.root.remove(e.mesh);
    this.eggs = []; this.list = []; this.boss = null;
    this.guide = {}; this.stats = { tamed: 0, knockedOut: 0, killed: 0, bred: 0, hatched: 0 };
    this.spawnTimer = 1.5; this.time = 0;
  }
}
