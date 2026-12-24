/**
 * PC TYCOON 3D — Kayıt Yöneticisi (LocalStorage)
 *
 * Oyun durumunu (para, envanter, tüm bilgisayarlar ve elle montaj kayıtları)
 * tarayıcının LocalStorage alanında saklar. Bozuk / eski sürüm kayıtlar
 * güvenli biçimde yok sayılır; depolama kullanılamıyorsa oyun kayıtsız çalışır.
 */

export const SAVE_KEY = 'pc-tycoon-3d.save.v1';
export const SAVE_VERSION = 1;

export class SaveManager {
  constructor({ key = SAVE_KEY, storage = null } = {}) {
    this.key = key;
    this.storage = storage || getDefaultStorage();
    this.available = Boolean(this.storage);
    this.lastError = null;
  }

  _readEnvelope() {
    if (!this.storage) return null;
    try {
      const raw = this.storage.getItem(this.key);
      if (!raw) return null;
      const data = JSON.parse(raw);
      if (!data || typeof data !== 'object') return null;
      if (data.version !== SAVE_VERSION) return null;
      if (!data.state || typeof data.state !== 'object') return null;
      return data;
    } catch (error) {
      this.lastError = error;
      return null;
    }
  }

  /** Kayıtlı oyun durumunu döndürür (yoksa / bozuksa null). */
  load() {
    const env = this._readEnvelope();
    return env ? env.state : null;
  }

  /** Kaydın zaman damgasını (ms) döndürür; kayıt yoksa null. */
  getSavedAt() {
    const env = this._readEnvelope();
    return env && typeof env.savedAt === 'number' ? env.savedAt : null;
  }

  hasSave() {
    return this.load() !== null;
  }

  /**
   * Durumu kaydeder.
   * @param {object} state {money, pcManager}
   * @returns {boolean} başarılıysa true
   */
  save(state) {
    if (!this.storage || !state || typeof state !== 'object') return false;
    const envelope = {
      version: SAVE_VERSION,
      savedAt: Date.now(),
      state,
    };
    try {
      this.storage.setItem(this.key, JSON.stringify(envelope));
      this.lastError = null;
      return true;
    } catch (error) {
      // Kota dolu ya da depolama kapalı (gizli sekme vb.)
      this.lastError = error;
      return false;
    }
  }

  /** Kaydı siler. */
  clear() {
    if (!this.storage) return;
    try {
      this.storage.removeItem(this.key);
      this.lastError = null;
    } catch (error) {
      this.lastError = error;
    }
  }
}

function getDefaultStorage() {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return null;
    // Erişim iznini test et (bazı tarayıcılar okuma sırasında hata fırlatır)
    const probeKey = '__pc_tycoon_probe__';
    window.localStorage.setItem(probeKey, '1');
    window.localStorage.removeItem(probeKey);
    return window.localStorage;
  } catch (error) {
    return null;
  }
}
