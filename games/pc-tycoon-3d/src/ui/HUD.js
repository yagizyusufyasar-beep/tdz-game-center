/**
 * Oyun içi HUD: etkileşim istemi, kontrol ipuçları, bildirimler (toast).
 */
export class HUD {
  constructor() {
    this.root = document.getElementById('hud');
    this.prompt = document.getElementById('interact-prompt');
    this.promptTitle = document.getElementById('prompt-title');
    this.promptDetail = document.getElementById('prompt-detail');
    this.btnPause = document.getElementById('btn-hud-pause');
    this.moneyEl = document.getElementById('hud-money');
    this.toastContainer = document.getElementById('toasts');

    this._promptVisible = false;
    this._inspectMode = false;

    this.btnPause.addEventListener('click', () => {
      if (typeof this.onPauseClick === 'function') this.onPauseClick();
    });
  }

  show() {
    this.root.classList.remove('is-hidden');
    this.root.setAttribute('aria-hidden', 'false');
  }

  hide() {
    this.root.classList.add('is-hidden');
    this.root.setAttribute('aria-hidden', 'true');
    this.setPromptVisible(false);
  }

  setInspectMode(active) {
    this._inspectMode = Boolean(active);
    this.root.classList.toggle('hud--inspect', this._inspectMode);
    if (this._inspectMode) this.setPromptVisible(false);
  }

  setPromptVisible(visible, title, detail) {
    const show = Boolean(visible) && !this._inspectMode;
    if (title && this.promptTitle.textContent !== title) this.promptTitle.textContent = title;
    if (detail && this.promptDetail.textContent !== detail) this.promptDetail.textContent = detail;

    if (show === this._promptVisible) return;
    this._promptVisible = show;
    this.prompt.classList.toggle('is-visible', show);
    this.prompt.setAttribute('aria-hidden', show ? 'false' : 'true');
  }

  setMoney(formattedAmount) {
    if (this.moneyEl) this.moneyEl.textContent = String(formattedAmount).replace('$', '');
  }

  showToast(message, { tone = 'info', duration = 2600 } = {}) {
    if (!this.toastContainer) return;
    // Aynı anda en fazla 3 bildirim göster
    while (this.toastContainer.children.length >= 3) {
      this.toastContainer.removeChild(this.toastContainer.firstChild);
    }

    const toast = document.createElement('div');
    toast.className = `toast toast--${tone}`;
    toast.textContent = message;
    this.toastContainer.appendChild(toast);

    // Giriş animasyonu için bir sonraki karede sınıf ekle
    window.requestAnimationFrame(() => toast.classList.add('is-visible'));

    window.setTimeout(() => {
      toast.classList.remove('is-visible');
      window.setTimeout(() => {
        if (toast.parentNode === this.toastContainer) this.toastContainer.removeChild(toast);
      }, 320);
    }, duration);
  }
}
