import { Game } from './core/Game.js';

/**
 * PC TYCOON 3D — giriş noktası.
 * Game sınıfı tüm sistemleri başlatır; başlatma hataları kullanıcıya
 * Türkçe bir hata ekranıyla gösterilir.
 */
const canvas = document.getElementById('game-canvas');

if (!canvas) {
  console.error('[PC Tycoon 3D] game-canvas bulunamadı.');
} else {
  const game = new Game(canvas);
  game.init();
}
