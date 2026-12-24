/**
 * Merkezi para yönetimi.
 * Aşama 1'de alım/satım işlemleri; ilerleyen aşamalarda pasifik gelir, elektrik
 * gideri ve sözleşme ödemeleri de bu sınıf üzerinden yürütülecek.
 */
export const STARTING_MONEY = 1500;

export class Economy {
  constructor(startingMoney = STARTING_MONEY) {
    this.money = startingMoney;
    this.transactions = [];
    this._listeners = new Set();
  }

  onChange(listener) {
    this._listeners.add(listener);
    return () => this._listeners.delete(listener);
  }

  _emit() {
    for (const listener of this._listeners) {
      try {
        listener(this);
      } catch (error) {
        console.error('[Economy] Dinleyici hatası:', error);
      }
    }
  }

  canAfford(amount) {
    return this.money + 1e-6 >= amount;
  }

  spend(amount, label = 'Harcama', meta = {}) {
    const value = Math.max(0, Number(amount) || 0);
    if (!this.canAfford(value)) return false;
    this.money = round2(this.money - value);
    this._pushTransaction(-value, label, meta);
    this._emit();
    return true;
  }

  earn(amount, label = 'Gelir', meta = {}) {
    const value = Math.max(0, Number(amount) || 0);
    this.money = round2(this.money + value);
    this._pushTransaction(value, label, meta);
    this._emit();
    return true;
  }

  _pushTransaction(amount, label, meta) {
    this.transactions.push({
      amount,
      label,
      meta,
      timestamp: Date.now(),
      balance: this.money,
    });
    if (this.transactions.length > 120) this.transactions.shift();
  }

  static format(amount, { sign = false } = {}) {
    const value = Math.round(Number(amount) || 0);
    const prefix = sign && value > 0 ? '+' : value < 0 ? '-' : '';
    return `${prefix}$${Math.abs(value).toLocaleString('en-US')}`;
  }

  format(amount = this.money, options) {
    return Economy.format(amount, options);
  }

  /**
   * Kayıttan yüklenen bakiyeyi geri yükler (işlem geçmişi sıfırlanır, dinleyiciler bilgilendirilir).
   * @param {number} amount
   */
  restore(amount) {
    const value = Number(amount);
    if (!Number.isFinite(value)) return false;
    this.money = Math.max(0, round2(value));
    this.transactions = [];
    this._emit();
    return true;
  }
}

function round2(value) {
  return Math.round(value * 100) / 100;
}
