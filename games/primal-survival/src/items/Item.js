// Slot based inventory. A stack is {id, n, d: durability, x: extra data}.
export class Inventory {
  constructor(game, size) { this.game = game; this.size = size; this.slots = new Array(size).fill(null); this.version = 0; }
  def(id) { return this.game.items[id]; }
  touch() { this.version++; }
  // Adds items and returns the amount that did not fit.
  add(id, n = 1, x) {
    const D = this.def(id); if (!D) { console.warn('Unknown item', id); return 0; } this.touch(); const st = D.stack || 1; n = Math.round(n); if (!x && st > 1) for (const s of this.slots) if (s && s.id === id && !s.x && s.n < st) { const k = Math.min(st - s.n, n); s.n += k; n -= k; if (!n) return 0; }
    for (let i = 0; i < this.size && n > 0; i++) if (!this.slots[i]) { const k = Math.min(st, n), s = this.slots[i] = { id, n: k }; if (D.dur) s.d = D.dur; if (x) s.x = x; n -= k; } return n;
  }
  addStack(s) { if (s.d !== undefined || s.x) { const i = this.slots.indexOf(null); if (i < 0) return s.n; this.slots[i] = { ...s }; this.touch(); return 0; } return this.add(s.id, s.n); }
  remove(id, n = 1) { let left = n; for (let i = this.size - 1; i >= 0 && left > 0; i--) { const s = this.slots[i]; if (s && s.id === id) { const k = Math.min(s.n, left); s.n -= k; left -= k; if (s.n <= 0) this.slots[i] = null; } } this.touch(); return left === 0; }
  count(id) { let c = 0; for (const s of this.slots) if (s && s.id === id) c += s.n; return c; }
  has(cost) { for (const k in cost) if (this.count(k) < cost[k]) return false; return true; }
  pay(cost) { if (!this.has(cost)) return false; for (const k in cost) this.remove(k, cost[k]); return true; }
  weight() { let w = 0; for (const s of this.slots) if (s) w += (this.def(s.id).weight || 0) * s.n; return w; }
  room(id, n) { let r = 0; const st = this.def(id).stack || 1; for (const s of this.slots) if (!s) r += st; else if (s.id === id && !s.x) r += st - s.n; return r >= n; }
  get empty() { return this.slots.every(s => !s); }
  // Move/merge/swap between two slots, possibly in different inventories. n = partial amount.
  static move(a, i, b, j, n) {
    const s = a.slots[i], t = b.slots[j]; if (!s || (a === b && i === j)) return; const st = a.def(s.id).stack || 1, amt = Math.min(n || s.n, s.n);
    if (!t) { if (amt === s.n) { b.slots[j] = s; a.slots[i] = null; } else { b.slots[j] = { ...s, n: amt }; s.n -= amt; } }
    else if (t.id === s.id && !t.x && !s.x && st > 1) { const k = Math.min(st - t.n, amt); t.n += k; s.n -= k; if (s.n <= 0) a.slots[i] = null; } else if (amt === s.n) { a.slots[i] = t; b.slots[j] = s; } a.touch(); b.touch();
  }
  sort() { const l = []; for (const s of this.slots) if (s) { const D = this.def(s.id), m = !s.x && (D.stack || 1) > 1 && l.find(q => q.id === s.id && !q.x && q.n < D.stack); if (m) { const k = Math.min(D.stack - m.n, s.n); m.n += k; s.n -= k; if (s.n > 0) l.push(s); } else l.push(s); } const o = ['weapon', 'tool', 'armor', 'ammo', 'food', 'consumable', 'structure', 'saddle', 'resource', 'special']; l.sort((a, b) => o.indexOf(this.def(a.id).cat) - o.indexOf(this.def(b.id).cat) || (a.id < b.id ? -1 : a.id > b.id ? 1 : b.n - a.n)); this.slots = Array.from({ length: this.size }, (_, i) => l[i] || null); this.touch(); }
  serialize() { return this.slots.map(s => s ? { ...s } : 0); }
  load(a) { a.forEach((s, i) => { if (i < this.size) this.slots[i] = s && this.def(s.id) ? s : null; }); this.touch(); }
}
