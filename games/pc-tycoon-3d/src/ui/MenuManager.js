/**
 * Başlangıç, yükleme, duraklatma ve ölümcül hata ekranlarının yönetimi.
 */
export class MenuManager {
  constructor({ onStart, onResume, onResetCamera, onOpenPC, onOpenStore, onSaveNow, onResetSave }) {
    this.startScreen = document.getElementById('start-screen');
    this.loadingScreen = document.getElementById('loading-screen');
    this.loadingLabel = document.getElementById('loading-label');
    this.pauseOverlay = document.getElementById('pause-overlay');
    this.fatalScreen = document.getElementById('fatal-screen');
    this.fatalDetail = document.getElementById('fatal-detail');

    this.btnStart = document.getElementById('btn-start');
    this.btnResume = document.getElementById('btn-resume');
    this.btnResetCamera = document.getElementById('btn-reset-camera');
    this.btnPausePc = document.getElementById('btn-pause-pc');
    this.btnPauseStore = document.getElementById('btn-pause-store');
    this.btnPauseSave = document.getElementById('btn-pause-save');
    this.btnPauseResetSave = document.getElementById('btn-pause-reset-save');
    this.pauseSaveNote = document.getElementById('pause-save-note');
    this.btnReload = document.getElementById('btn-reload');

    this.btnStart.addEventListener('click', () => {
      if (typeof onStart === 'function') onStart();
    });
    this.btnResume.addEventListener('click', () => {
      if (typeof onResume === 'function') onResume();
    });
    this.btnResetCamera.addEventListener('click', () => {
      if (typeof onResetCamera === 'function') onResetCamera();
    });
    this.btnPausePc.addEventListener('click', () => {
      if (typeof onOpenPC === 'function') onOpenPC();
    });
    this.btnPauseStore.addEventListener('click', () => {
      if (typeof onOpenStore === 'function') onOpenStore();
    });
    if (this.btnPauseSave) {
      this.btnPauseSave.addEventListener('click', () => {
        if (typeof onSaveNow === 'function') onSaveNow();
      });
    }
    if (this.btnPauseResetSave) {
      this.btnPauseResetSave.addEventListener('click', () => {
        if (typeof onResetSave === 'function') onResetSave();
      });
    }
    this.btnReload.addEventListener('click', () => window.location.reload());
  }

  /** Duraklatma menüsündeki kayıt notunu günceller. */
  setSaveNote(text) {
    if (this.pauseSaveNote) this.pauseSaveNote.textContent = text;
  }

  setLoadingLabel(text) {
    if (this.loadingLabel) this.loadingLabel.textContent = text;
  }

  hideLoading() {
    this.loadingScreen.classList.add('is-hidden');
  }

  showStart() {
    this.startScreen.classList.remove('is-hidden');
    this.startScreen.setAttribute('aria-hidden', 'false');
  }

  hideStart() {
    this.startScreen.classList.add('is-hidden');
    this.startScreen.setAttribute('aria-hidden', 'true');
  }

  showPause() {
    this.pauseOverlay.classList.remove('is-hidden');
    this.pauseOverlay.setAttribute('aria-hidden', 'false');
    // Klavye kullanıcıları için odak
    window.setTimeout(() => {
      if (this.pauseOverlay.classList.contains('is-hidden')) return;
      this.btnResume.focus({ preventScroll: true });
    }, 60);
  }

  hidePause() {
    this.pauseOverlay.classList.add('is-hidden');
    this.pauseOverlay.setAttribute('aria-hidden', 'true');
    if (document.activeElement === this.btnResume) this.btnResume.blur();
  }

  showFatal(error) {
    this.hideLoading();
    this.hideStart();
    this.hidePause();
    this.fatalScreen.classList.remove('is-hidden');
    this.fatalScreen.setAttribute('aria-hidden', 'false');

    let detail = '';
    if (error) {
      detail = `${error.name || 'Error'}: ${error.message || String(error)}`;
      if (error.stack) {
        detail += `\n\n${String(error.stack).split('\n').slice(0, 6).join('\n')}`;
      }
    }
    if (this.fatalDetail) {
      this.fatalDetail.textContent = detail || 'Bilinmeyen başlatma hatası.';
    }
  }
}
