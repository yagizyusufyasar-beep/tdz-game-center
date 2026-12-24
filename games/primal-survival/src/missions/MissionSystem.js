// Sequential 19-mission expedition chain. Lifetime stat counters let earlier actions count
// toward missions that unlock later, so no progress is ever lost.
import { MISSIONS, MISSION_MAP, JOURNAL_PAGES, getMission } from './MissionDatabase.js';
import { getItem, itemName } from '../items/ItemDatabase.js';

export class MissionSystem {
  constructor(game) {
    this.game = game;
    this.counters = {};
    this.completed = [];
    this.activeIndex = 0;
    this._cavesSeen = new Set();
    this._relicsSeen = new Set();
    this._checking = false;
    this._dirty = false;
  }

  // -------------------------------------------------------------------------
  // Recording
  // -------------------------------------------------------------------------
  record(type, target, amount = 1, opts = {}) {
    if (!type || target == null) return;
    const key = `${type}:${target}`;
    if (type === 'cave' && target !== 'any') this._cavesSeen.add(target);
    if (type === 'relic' && target !== 'any') this._relicsSeen.add(target);
    if (type === 'cave' && target === 'any') {
      this.counters[key] = this._cavesSeen.size;
    } else if (type === 'relic' && target === 'any') {
      this.counters[key] = this._relicsSeen.size;
    } else if (type === 'discover' && target === 'any') {
      // Any landmark discovery counts once per landmark (call sites record unique landmarks).
      this.counters[key] = (this.counters[key] || 0) + amount;
    } else {
      this.counters[key] = (this.counters[key] || 0) + amount;
    }
    if (opts.silent) return;
    this.checkCompletion();
  }

  // -------------------------------------------------------------------------
  // Progress
  // -------------------------------------------------------------------------
  progressOf(obj) {
    const surv = this.game.survival;
    if (obj.type === 'level' && obj.target === 'any') return surv ? surv.level : 1;
    return Math.min(obj.count, this.counters[`${obj.type}:${obj.target}`] || 0);
  }

  objectiveDone(obj) { return this.progressOf(obj) >= obj.count; }

  missionDone(mission) {
    if (!mission) return false;
    return mission.objectives.every((o) => this.objectiveDone(o));
  }

  get activeMission() {
    return MISSIONS[this.activeIndex] || null;
  }

  isCompleted(id) { return this.completed.includes(id); }

  getAll() {
    return MISSIONS.map((m, i) => ({
      mission: m, index: i, completed: this.completed.includes(m.id) || i < this.activeIndex,
      active: i === this.activeIndex, locked: i > this.activeIndex,
    }));
  }

  /** Find the first incomplete mission in order (used after loading / big changes). */
  _syncIndex() {
    let idx = 0;
    for (const m of MISSIONS) {
      if (this.completed.includes(m.id)) idx++;
      else break;
    }
    this.activeIndex = Math.min(idx, MISSIONS.length);
  }

  checkLevel() {
    if (this.activeIndex >= MISSIONS.length) return;
    const m = this.activeMission;
    if (m && m.objectives.some((o) => o.type === 'level') && this.missionDone(m)) {
      this.checkCompletion();
    }
  }

  // -------------------------------------------------------------------------
  // Completion + rewards
  // -------------------------------------------------------------------------
  checkCompletion(opts = {}) {
    if (this._checking) return;
    this._checking = true;
    const game = this.game;
    const beforeIdx = this.activeIndex;
    let guard = 0;
    try {
      while (this.activeIndex < MISSIONS.length && guard++ < 24) {
        const m = MISSIONS[this.activeIndex];
        if (!this.missionDone(m)) break;
        this.completed.push(m.id);
        this.activeIndex++;
        // Rewards
        const rw = m.rewards || {};
        if (rw.xp) game.survival.addXP(rw.xp);
        if (rw.insight) game.survival.insight += rw.insight;
        const gained = [];
        if (rw.items) {
          for (const [id, qty] of rw.items) {
            const left = game.player.inventory.addItem(id, qty, {});
            const got = qty - left;
            if (got > 0) gained.push(`${itemName(id)} ×${got}`);
            if (left > 0) game.ui?.toast?.(`Reward overflow: ${left} × ${itemName(id)} could not fit.`, 'warning', 4);
          }
        }
        if (!opts.silent) {
          game.ui?.banner?.('Mission Complete', m.title, 'quest');
          game.audio?.play?.('discover', { vol: 0.9 });
          const parts = [];
          if (rw.xp) parts.push(`+${rw.xp} XP`);
          if (rw.insight) parts.push(`+${rw.insight} Insight`);
          if (gained.length) parts.push(gained.join(', '));
          if (parts.length) game.ui?.toast?.(`${m.title}: ${parts.join(' • ')}`, 'success', 6);
        }
        this.record('mission', m.id, 1, { silent: true });
      }
    } finally {
      this._checking = false;
    }
    if (this.activeIndex !== beforeIdx && !opts.silent) {
      if (this.activeIndex < MISSIONS.length) {
        const next = MISSIONS[this.activeIndex];
        if (next) game.ui?.setActiveMission?.(next, this);
      } else {
        game.ui?.setActiveMission?.(null, this);
      }
    }
  }

  // -------------------------------------------------------------------------
  // Persistence
  // -------------------------------------------------------------------------
  serialize() {
    return {
      counters: { ...this.counters }, completed: [...this.completed],
      cavesSeen: [...this._cavesSeen], relicsSeen: [...this._relicsSeen],
    };
  }

  load(data) {
    this.counters = { ...(data?.counters || {}) };
    this.completed = [...(data?.completed || [])];
    this._cavesSeen = new Set(data?.cavesSeen || []);
    this._relicsSeen = new Set(data?.relicsSeen || []);
    this._syncIndex();
    this.checkCompletion({ silent: true });
  }

  reset() {
    this.counters = {}; this.completed = []; this.activeIndex = 0;
    this._cavesSeen = new Set(); this._relicsSeen = new Set();
  }
}
