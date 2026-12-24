/* ÇELİK UFUK — giriş noktası */
(function () {
  'use strict';

  function boot() {
    try {
      window.Audio = new AudioEngine();
      const ui = new UI();
      window.GameUI = ui;
      ui.init();
      document.body.classList.add('ready');
    } catch (err) {
      console.error('ÇELİK UFUK başlatılamadı:', err);
      const msg = document.createElement('div');
      msg.style.cssText = 'position:fixed;inset:0;display:grid;place-items:center;background:#04121a;color:#ffb3a3;font:14px Bahnschrift,Segoe UI,sans-serif;padding:30px;text-align:center;z-index:999';
      msg.textContent = 'Oyun başlatılamadı: ' + err.message;
      document.body.appendChild(msg);
    }
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', boot);
  } else {
    boot();
  }
})();