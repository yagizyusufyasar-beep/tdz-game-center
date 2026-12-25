import { UIManager } from './ui/UIManager.js';
import { Game } from './core/Game.js';

async function boot() {
  const ui = new UIManager();
  const canvas = document.getElementById('game-canvas');
  const game = new Game(canvas, ui);
  window.__GAME__ = game;
  window.__UI__ = ui;
  try {
    await game.init();
    window.__GAME_READY__ = true;
  } catch (err) {
    console.error('Failed to initialise Project Extreme Terrain', err);
    const st = document.getElementById('loading-status');
    if (st) st.textContent = 'Initialisation error: ' + (err && err.message ? err.message : String(err));
    const box = document.querySelector('.loading-box');
    if (box) {
      const pre = document.createElement('pre');
      pre.style.cssText = 'margin-top:18px;color:#ff9b8b;font-size:12px;text-align:left;white-space:pre-wrap;max-height:30vh;overflow:auto';
      pre.textContent = err && err.stack ? err.stack : String(err);
      box.appendChild(pre);
    }
  }
}

if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
else boot();
