// Slot-based inventory shared by the player, creatures and storage structures.
import { getItem, ITEMS_BY_ID } from './ItemDatabase.js';

export const EQUIP_SLOTS = [
  { key: 'head', name: 'Head', accepts: ['helm'] },
  { key: 'chest', name: 'Chest', accepts: ['chest'] },
  { key: 'legs', name: 'Legs', accepts: ['legs'] },
  { key: 'hands', name: 'Hands', accepts: ['gloves'] },
  { key: 'feet', name: 'Feet', accepts: ['boots'] },
  { key: 'offhand', name: 'Offhand', accepts: ['offhand'] },
];
export const EQUIP_SLOT_KEYS = EQUIP_SLOTS.map((s) => s.key);
export function equipSlotFor(item) {
  if (!item || !item.equipSlot) return null;
  const m = { helm: 'head', chest: 'chest', legs: 'legs', gloves: 'hands', boots: 'feet', offhand: 'offhand' };
  return m[item.equipSlot] || null;
}

export class Inventory {
  constructor(slotCount = 60, opts = {}) {
    this.slotCount = slotCount;
    this.slots = new Array(slotCount).fill(null);
    this.kind = opts.kind || 'player';
    this.weightCapacity = opts.weightCapacity ?? Infinity;
    this.label = opts.label || '';
  }
  get usedSlots() { return this.slots.reduce((n, s) => n + (s ? 1 : 0), 0); }
  get freeSlots() { return this.slotCount - this.usedSlots; }
  itemAt(i) { return this.slots[i] ? getItem(this.slots[i].id) : null; }
  totalWeight() {
    let w = 0;
    for (const s of this.slots) if (s) { const it = ITEMS_BY_ID[s.id]; if (it) w += (it.weight || 0) * s.count; }
    return w;
  }
  countItem(id) { let n = 0; for (const s of this.slots) if (s && s.id === id) n += s.count; return n; }
  hasItem(id, count = 1) { return this.countItem(id) >= count; }
  hasItems(list) { return list.every(([id, n]) => this.countItem(id) >= n); }
  canAdd(id, count = 1, ignoreWeight = false) {
    const it = ITEMS_BY_ID[id];
    if (!it) return 0;
    const maxStack = it.stack || 1;
    let room = 0;
    for (const s of this.slots) {
      if (!s) room += maxStack;
      else if (s.id === id && maxStack > 1) room += Math.max(0, maxStack - s.count);
      if (room >= count) break;
    }
    let allowed = Math.min(count, room);
    if (!ignoreWeight && this.weightCapacity !== Infinity) {
      const cur = this.totalWeight();
      const w = it.weight || 0;
      if (w > 0) allowed = Math.min(allowed, Math.max(0, Math.floor((this.weightCapacity - cur) / w + 1e-6)));
    }
    return allowed;
  }
  // Returns the number of items that could NOT be added.
  addItem(id, count = 1, opts = {}) {
    const it = ITEMS_BY_ID[id];
    if (!it || count <= 0) return count;
    const maxStack = it.stack || 1;
    let left = count;
    if (maxStack > 1) {
      for (let i = 0; i < this.slots.length && left > 0; i++) {
        const s = this.slots[i];
        if (s && s.id === id && s.count < maxStack) {
          const take = Math.min(maxStack - s.count, left);
          s.count += take; left -= take;
        }
      }
    }
    for (let i = 0; i < this.slots.length && left > 0; i++) {
      if (!this.slots[i]) {
        const take = Math.min(maxStack, left);
        const slot = { id, count: take };
        if (it.durability) slot.dur = opts.dur ?? it.durability;
        if (opts.meta) slot.meta = opts.meta;
        this.slots[i] = slot; left -= take;
      }
    }
    return left;
  }
  // Adds and returns overflow count (respecting weight for player inventories).
  add(id, count = 1, opts = {}) {
    const it = ITEMS_BY_ID[id];
    if (!it) return count;
    let allowed = count;
    if (this.kind === 'player' && this.weightCapacity !== Infinity) {
      const cur = this.totalWeight();
      const w = it.weight || 0;
      if (w > 0) allowed = Math.min(count, Math.max(0, Math.floor((this.weightCapacity - cur) / w + 1e-6)));
    }
    const left = this.addItem(id, allowed, opts);
    return count - (allowed - left);
  }
  removeItem(id, count = 1) {
    let need = count;
    for (let i = this.slots.length - 1; i >= 0 && need > 0; i--) {
      const s = this.slots[i];
      if (s && s.id === id) {
        const take = Math.min(s.count, need);
        s.count -= take; need -= take;
        if (s.count <= 0) this.slots[i] = null;
      }
    }
    return count - need;
  }
  removeFromSlot(i, count = 1) {
    const s = this.slots[i]; if (!s) return 0;
    const take = Math.min(s.count, count);
    s.count -= take;
    if (s.count <= 0) this.slots[i] = null;
    return take;
  }
  consume(list) {
    if (!this.hasItems(list)) return false;
    for (const [id, n] of list) this.removeItem(id, n);
    return true;
  }
  findSlot(id) { return this.slots.findIndex((s) => s && s.id === id); }
  firstEmpty() { return this.slots.findIndex((s) => !s); }
  swapSlots(a, b) {
    if (a === b) return false;
    const A = this.slots[a], B = this.slots[b];
    if (!A) return false;
    if (B && B.id === A.id && (ITEMS_BY_ID[A.id]?.stack || 1) > 1) {
      const max = ITEMS_BY_ID[A.id].stack;
      const take = Math.min(max - B.count, A.count);
      if (take > 0) { B.count += take; A.count -= take; if (A.count <= 0) this.slots[a] = null; return true; }
    }
    this.slots[a] = B; this.slots[b] = A;
    return true;
  }
  splitSlot(i) {
    const s = this.slots[i]; if (!s || s.count < 2) return false;
    const empty = this.firstEmpty(); if (empty < 0) return false;
    const half = Math.floor(s.count / 2);
    s.count -= half;
    this.slots[empty] = { ...s, count: half };
    return true;
  }
  sort() {
    const items = this.slots.filter(Boolean);
    const order = { resource: 0, food: 1, tool: 2, weapon: 3, ammo: 4, armor: 5, saddle: 6, egg: 7, relic: 8, trophy: 9 };
    items.sort((a, b) => {
      const A = ITEMS_BY_ID[a.id], B = ITEMS_BY_ID[b.id];
      return (order[A?.cat] ?? 9) - (order[B?.cat] ?? 9) || (A?.name || '').localeCompare(B?.name || '');
    });
    this.slots = new Array(this.slotCount).fill(null);
    for (const s of items) this.slots[this.firstEmpty()] = s;
  }
  // Move up to count items from slot index into another inventory.
  transferTo(other, index, count = Infinity, targetIndex = -1) {
    const s = this.slots[index]; if (!s) return 0;
    const it = ITEMS_BY_ID[s.id];
    const want = Math.min(s.count, count);
    if (targetIndex >= 0) {
      const t = other.slots[targetIndex];
      if (!t) {
        const take = Math.min(want, it.stack || 1);
        other.slots[targetIndex] = { ...s, count: take };
        s.count -= take; if (s.count <= 0) this.slots[index] = null;
        return take;
      }
      if (t.id === s.id && (it.stack || 1) > 1) {
        const take = Math.min(want, it.stack - t.count);
        t.count += take; s.count -= take; if (s.count <= 0) this.slots[index] = null;
        return take;
      }
      return 0;
    }
    const before = s.count;
    const left = other.add(s.id, want, { dur: s.dur, meta: s.meta });
    const moved = want - left;
    s.count -= moved; if (s.count <= 0) this.slots[index] = null;
    return moved;
  }
  damageSlot(i, amount = 1) {
    const s = this.slots[i]; if (!s) return false;
    const it = ITEMS_BY_ID[s.id];
    if (!it || !it.durability) return false;
    if (s.dur === undefined) s.dur = it.durability;
    s.dur -= amount;
    if (s.dur <= 0) { this.slots[i] = null; return true; }
    return false;
  }
  serialize() { return { slotCount: this.slotCount, kind: this.kind, weightCapacity: this.weightCapacity === Infinity ? null : this.weightCapacity, slots: this.slots.map((s) => (s ? { ...s } : null)) }; }
  load(data) {
    if (!data) return;
    this.slotCount = data.slotCount || this.slotCount;
    this.kind = data.kind || this.kind;
    this.weightCapacity = data.weightCapacity == null ? Infinity : data.weightCapacity;
    this.slots = new Array(this.slotCount).fill(null);
    (data.slots || []).forEach((s, i) => { if (i < this.slotCount && s && ITEMS_BY_ID[s.id]) this.slots[i] = { ...s }; });
  }
}

export class Equipment {
  constructor() { this.slots = { head: null, chest: null, legs: null, hands: null, feet: null, offhand: null }; }
  get(id) { return this.slots[id] || null; }
  item(id) { const s = this.slots[id]; return s ? ITEMS_BY_ID[s.id] : null; }
  totalArmor() {
    let a = 0;
    for (const k of EQUIP_SLOT_KEYS) { const it = this.item(k); if (it) a += it.armor || 0; }
    return a;
  }
  coldResist() { let v = 0; for (const k of EQUIP_SLOT_KEYS) { const it = this.item(k); if (it) v += it.coldResist || 0; } return Math.min(0.6, v); }
  heatResist() { let v = 0; for (const k of EQUIP_SLOT_KEYS) { const it = this.item(k); if (it) v += it.heatResist || 0; } return Math.min(0.6, v); }
  equip(inv, invIndex, slotKey) {
    const s = inv.slots[invIndex]; if (!s) return false;
    const it = ITEMS_BY_ID[s.id]; if (!it) return false;
    const target = slotKey || equipSlotFor(it);
    if (!target || !EQUIP_SLOT_KEYS.includes(target)) return false;
    const old = this.slots[target];
    this.slots[target] = { id: s.id, dur: s.dur ?? it.durability ?? null };
    inv.slots[invIndex] = old ? { id: old.id, count: 1, ...(old.dur != null ? { dur: old.dur } : {}) } : null;
    return true;
  }
  unequip(inv, slotKey) {
    const s = this.slots[slotKey]; if (!s) return false;
    const left = inv.add(s.id, 1, { dur: s.dur ?? undefined });
    if (left > 0) return false;
    this.slots[slotKey] = null; return true;
  }
  damage(slotKey, amount = 1) {
    const s = this.slots[slotKey]; if (!s) return false;
    const it = ITEMS_BY_ID[s.id]; if (!it || !it.durability) return false;
    if (s.dur == null) s.dur = it.durability;
    s.dur -= amount;
    if (s.dur <= 0) { this.slots[slotKey] = null; return true; }
    return false;
  }
  serialize() { return JSON.parse(JSON.stringify(this.slots)); }
  load(data) { if (!data) return; for (const k of EQUIP_SLOT_KEYS) this.slots[k] = data[k] && ITEMS_BY_ID[data[k].id] ? { ...data[k] } : null; }
}
