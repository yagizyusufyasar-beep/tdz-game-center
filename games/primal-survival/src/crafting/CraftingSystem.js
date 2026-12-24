// Crafting queue, station checks, blueprint unlocks (insight tree) and recipe execution.
import { RECIPE_LIST, RECIPES_BY_ID, getRecipe, STATIONS, STATION_ORDER, RECIPE_COUNT } from './RecipeDatabase.js';
import { getItem, itemName } from '../items/ItemDatabase.js';
import { clamp } from '../core/Utils.js';

export const MAX_QUEUE = 6;

export class CraftingSystem {
  constructor(game) {
    this.game = game;
    this.queue = []; // { recipeId, timeLeft, timeTotal, startedAt, blocked }
    this.unlocked = new Set(); // blueprint ids unlocked with insight
    this.time = 0;
    this._blockedToast = 0;
  }

  // -------------------------------------------------------------------------
  // Blueprints
  // -------------------------------------------------------------------------
  isUnlocked(recipeId) {
    const r = getRecipe(recipeId);
    if (!r) return false;
    if (r.insight === 0) return true;
    return this.unlocked.has(recipeId);
  }

  /** Free blueprints are known from the start; paid ones cost `insight` insight points. */
  unlockInfo(recipeId) {
    const r = getRecipe(recipeId);
    if (!r) return { ok: false, reason: 'Unknown blueprint' };
    if (this.isUnlocked(recipeId)) return { ok: false, reason: 'Already known' };
    const surv = this.game.survival;
    const cost = r.insight;
    if (surv.level < r.level) return { ok: false, reason: `Requires level ${r.level}`, cost, needLevel: r.level };
    if (surv.insight < cost) return { ok: false, reason: `Needs ${cost} insight (you have ${surv.insight})`, cost };
    return { ok: true, cost };
  }

  unlock(recipeId) {
    const info = this.unlockInfo(recipeId);
    if (!info.ok) return info;
    const r = getRecipe(recipeId);
    this.game.survival.insight -= info.cost;
    this.unlocked.add(recipeId);
    this.game.audio?.play?.('journal', { vol: 0.8 });
    this.game.ui?.toast?.(`Blueprint learned: ${r.name}`, 'success', 4);
    return { ok: true, cost: info.cost };
  }

  unlockedCount() {
    let n = 0;
    for (const r of RECIPE_LIST) if (this.isUnlocked(r.id)) n++;
    return n;
  }

  // -------------------------------------------------------------------------
  // Stations
  // -------------------------------------------------------------------------
  getAvailableStations(pos = null) {
    const out = new Set(['hand']);
    const p = pos || this.game.player?.position;
    const b = this.game.building;
    if (b && p) {
      for (const role of b.getNearbyStations(p, 9.5)) out.add(role);
    }
    return out;
  }

  stationAvailable(station, stations = null) {
    if (station === 'hand') return true;
    const set = stations || this.getAvailableStations();
    return set.has(station);
  }

  stationName(id) { return STATIONS[id]?.name || id; }

  // -------------------------------------------------------------------------
  // Crafting
  // -------------------------------------------------------------------------
  canCraft(recipeId, opts = {}) {
    const r = getRecipe(recipeId);
    if (!r) return { ok: false, reason: 'Unknown recipe' };
    const game = this.game, inv = game.player.inventory, surv = game.survival;
    if (!this.isUnlocked(recipeId)) return { ok: false, reason: `Blueprint locked — unlock for ${r.insight} insight`, locked: true };
    if (surv.level < r.level) return { ok: false, reason: `Requires level ${r.level}` };
    const stations = opts.stations || this.getAvailableStations();
    if (!this.stationAvailable(r.station, stations)) return { ok: false, reason: `Requires ${this.stationName(r.station)} nearby`, station: r.station };
    if (!inv.hasItems(r.ingredients)) return { ok: false, reason: 'Missing ingredients', ingredients: true };
    if (this.queue.length >= MAX_QUEUE) return { ok: false, reason: `Crafting queue is full (${MAX_QUEUE})`, queueFull: true };
    return { ok: true };
  }

  craft(recipeId, count = 1) {
    const r = getRecipe(recipeId);
    if (!r) return { ok: false, reason: 'Unknown recipe', queued: 0 };
    let queued = 0, lastReason = '';
    for (let i = 0; i < count; i++) {
      const chk = this.canCraft(recipeId);
      if (!chk.ok) { lastReason = chk.reason; break; }
      this.game.player.inventory.consume(r.ingredients);
      const job = {
        id: `${recipeId}_${Date.now().toString(36)}_${Math.floor(Math.random() * 1e5).toString(36)}`,
        recipeId, timeLeft: Math.max(0.5, r.time), timeTotal: Math.max(0.5, r.time), startedAt: this.time, blocked: false,
      };
      this.queue.push(job);
      queued++;
    }
    if (queued > 0) {
      this.game.audio?.play?.('uiClick', { vol: 0.6 });
      const r0 = getRecipe(recipeId);
      this.game.missions?.record?.('queue', recipeId, queued, { silent: true });
    }
    return { ok: queued > 0, queued, reason: lastReason };
  }

  /** Instantly craft something (used for starting tools/cheats/debug). */
  craftInstant(recipeId) {
    const r = getRecipe(recipeId);
    if (!r) return false;
    if (!this.game.player.inventory.hasItems(r.ingredients)) return false;
    this.game.player.inventory.consume(r.ingredients);
    this._finishJob(r);
    return true;
  }

  cancelJob(index) {
    const job = this.queue[index];
    if (!job) return false;
    const r = getRecipe(job.recipeId);
    this.queue.splice(index, 1);
    if (r) {
      const inv = this.game.player.inventory;
      for (const [id, qty] of r.ingredients) inv.addItem(id, qty, {}); // refund ignoring weight
    }
    this.game.audio?.play?.('uiClose', { vol: 0.5 });
    return true;
  }

  _finishJob(r) {
    const game = this.game, inv = game.player.inventory;
    const overflow = inv.add(r.output, r.count);
    if (overflow > 0) {
      // Inventory is full or too heavy: leave the crafted items at the player's feet via a pending stash.
      this._pendingStash = this._pendingStash || [];
      this._pendingStash.push({ id: r.output, count: overflow });
      game.ui?.toast?.(`Inventory full — ${overflow} × ${itemName(r.output)} stashed. Free space to collect it.`, 'warning', 4);
    }
    game.survival.addXP(r.xp || 0);
    game.missions?.record?.('craft', r.output, r.count);
    if (r.id !== r.output) game.missions?.record?.('craft', r.id, r.count, { silent: true });
    game.missions?.record?.('craft', 'any', r.count);
    game.audio?.play?.('craft', { vol: 0.7 });
    game.ui?.toast?.(`Crafted ${r.name}${r.count > 1 ? ` ×${r.count}` : ''}  (+${r.xp} XP)`, 'craft', 3);
  }

  _flushStash() {
    if (!this._pendingStash || !this._pendingStash.length) return;
    const inv = this.game.player.inventory;
    for (let i = this._pendingStash.length - 1; i >= 0; i--) {
      const s = this._pendingStash[i];
      const left = inv.add(s.id, s.count);
      if (left < s.count) {
        const added = s.count - left;
        this.game.ui?.toast?.(`Collected ${added} × ${itemName(s.id)}`, 'loot', 2.5);
        s.count = left;
        if (s.count <= 0) this._pendingStash.splice(i, 1);
      }
    }
  }

  update(dt) {
    this.time += dt;
    if (this._blockedToast > 0) this._blockedToast -= dt;
    this._flushStash();
    if (!this.queue.length) return;
    const completed = [];
    for (let i = 0; i < this.queue.length; i++) {
      const job = this.queue[i];
      const r = getRecipe(job.recipeId);
      if (!r) { this.queue.splice(i--, 1); continue; }
      // Only the front job (or all jobs in parallel?) — we run jobs in parallel, classic survival style.
      job.timeLeft -= dt;
      if (job.timeLeft <= 0) {
        // Complete only if there's room for the output
        const inv = this.game.player.inventory;
        if (inv.canAdd(r.output, r.count) < r.count) {
          job.timeLeft = 0; job.blocked = true;
          if (this._blockedToast <= 0) {
            this._blockedToast = 4;
            this.game.ui?.toast?.(`No room for ${r.name} — free inventory space or weight.`, 'warning', 3);
          }
          continue;
        }
        this.queue.splice(i, 1);
        i--;
        completed.push({ recipe: r, ok: true });
      }
    }
    for (const c of completed) this._finishJob(c.recipe);
  }

  // -------------------------------------------------------------------------
  // Persistence
  // -------------------------------------------------------------------------
  serialize() {
    return {
      unlocked: [...this.unlocked],
      queue: this.queue.map((j) => ({ recipeId: j.recipeId, timeLeft: j.timeLeft, timeTotal: j.timeTotal })),
      stash: this._pendingStash ? [...this._pendingStash] : [],
    };
  }

  load(data) {
    this.queue = [];
    this.unlocked = new Set(data?.unlocked || []);
    for (const j of data?.queue || []) {
      if (getRecipe(j.recipeId)) this.queue.push({ ...j, id: `${j.recipeId}_${Math.random().toString(36).slice(2)}`, startedAt: this.time, blocked: false });
    }
    this._pendingStash = data?.stash ? data.stash.map((s) => ({ ...s })) : [];
    this.time = 0;
  }

  reset() {
    this.queue = []; this.unlocked = new Set(); this._pendingStash = []; this.time = 0;
  }
}
