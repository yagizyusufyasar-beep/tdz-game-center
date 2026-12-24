import * as THREE from 'three';

/**
 * Prosedürel dokular.
 * Harici görsel dosyası indirmeye gerek kalmadan tüm tabela, ekran, poster,
 * zemin ve etiket dokuları Canvas2D ile üretilir. Boyutlar bilinçli olarak
 * düşük tutulmuştur (128-1024 px) ve sonuçlar önbelleğe alınır.
 */

const DISPLAY_FONT = '"Bahnschrift", "Segoe UI", "Arial Black", Arial, sans-serif';
const BODY_FONT = '"Segoe UI", "Bahnschrift", Arial, sans-serif';

const cache = new Map();

function makeTexture(key, width, height, draw, options = {}) {
  if (cache.has(key)) return cache.get(key);

  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Canvas 2D bağlamı oluşturulamadı.');
  draw(ctx, width, height);

  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = options.srgb === false ? THREE.NoColorSpace : THREE.SRGBColorSpace;
  texture.anisotropy = options.anisotropy ?? 8;
  texture.generateMipmaps = true;
  texture.minFilter = THREE.LinearMipmapLinearFilter;
  texture.magFilter = THREE.LinearFilter;
  if (options.repeat) {
    texture.wrapS = THREE.RepeatWrapping;
    texture.wrapT = THREE.RepeatWrapping;
    texture.repeat.set(options.repeat[0], options.repeat[1]);
  } else {
    texture.wrapS = THREE.ClampToEdgeWrapping;
    texture.wrapT = THREE.ClampToEdgeWrapping;
  }
  texture.needsUpdate = true;
  texture.name = key;
  cache.set(key, texture);
  return texture;
}

function makeRng(seed) {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function roundedRectPath(ctx, x, y, w, h, r) {
  const radius = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + radius, y);
  ctx.lineTo(x + w - radius, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + radius);
  ctx.lineTo(x + w, y + h - radius);
  ctx.quadraticCurveTo(x + w, y + h, x + w - radius, y + h);
  ctx.lineTo(x + radius, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - radius);
  ctx.lineTo(x, y + radius);
  ctx.quadraticCurveTo(x, y, x + radius, y);
  ctx.closePath();
}

function fillRoundedRect(ctx, x, y, w, h, r, fill) {
  roundedRectPath(ctx, x, y, w, h, r);
  ctx.fillStyle = fill;
  ctx.fill();
}

function strokeRoundedRect(ctx, x, y, w, h, r, stroke, lineWidth = 1) {
  roundedRectPath(ctx, x, y, w, h, r);
  ctx.strokeStyle = stroke;
  ctx.lineWidth = lineWidth;
  ctx.stroke();
}

function drawSpacedText(ctx, text, centerX, y, spacing = 0) {
  const chars = Array.from(text);
  let total = 0;
  for (const ch of chars) total += ctx.measureText(ch).width + spacing;
  total -= spacing;
  let x = centerX - total / 2;
  ctx.textAlign = 'left';
  for (const ch of chars) {
    ctx.fillText(ch, x, y);
    x += ctx.measureText(ch).width + spacing;
  }
  return total;
}

function drawStar(ctx, cx, cy, outer, inner, points, fill) {
  ctx.beginPath();
  for (let i = 0; i < points * 2; i++) {
    const angle = (i * Math.PI) / points - Math.PI / 2;
    const radius = i % 2 === 0 ? outer : inner;
    const x = cx + Math.cos(angle) * radius;
    const y = cy + Math.sin(angle) * radius;
    if (i === 0) ctx.moveTo(x, y);
    else ctx.lineTo(x, y);
  }
  ctx.closePath();
  ctx.fillStyle = fill;
  ctx.fill();
}

/* ------------------------------------------------------------------ */
/* Temas gölgesi                                                       */
/* ------------------------------------------------------------------ */

export function getContactShadowTexture() {
  return makeTexture('contact-shadow', 256, 256, (ctx, w, h) => {
    ctx.clearRect(0, 0, w, h);
    const gradient = ctx.createRadialGradient(w / 2, h / 2, 8, w / 2, h / 2, w / 2);
    gradient.addColorStop(0, 'rgba(0,0,0,0.88)');
    gradient.addColorStop(0.38, 'rgba(0,0,0,0.62)');
    gradient.addColorStop(0.72, 'rgba(0,0,0,0.2)');
    gradient.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = gradient;
    ctx.fillRect(0, 0, w, h);
  }, { srgb: false });
}

/* ------------------------------------------------------------------ */
/* Zemin ve duvar dokuları                                             */
/* ------------------------------------------------------------------ */

export function getWoodFloorTexture() {
  return makeTexture('floor-wood', 1024, 1024, (ctx, w, h) => {
    const rng = makeRng(20261);
    const rows = 10;
    const rowH = h / rows;
    const palette = ['#b4875a', '#a87b4f', '#bd9163', '#9e7248', '#b28254', '#c39868', '#aa7d51'];

    ctx.fillStyle = '#8f673f';
    ctx.fillRect(0, 0, w, h);

    for (let row = 0; row < rows; row++) {
      const y = row * rowH;
      const cuts = [0];
      let cursor = 0;
      while (cursor < w - 180) {
        const step = 230 + rng() * 300;
        cursor = Math.min(w, cursor + step);
        cuts.push(cursor);
      }
      if (cuts[cuts.length - 1] < w - 40) cuts.push(w);
      else cuts[cuts.length - 1] = w;

      for (let i = 0; i < cuts.length - 1; i++) {
        const x0 = cuts[i];
        const x1 = cuts[i + 1];
        const pw = x1 - x0;
        const base = palette[Math.floor(rng() * palette.length)];
        ctx.fillStyle = base;
        ctx.fillRect(x0, y, pw, rowH);

        // Ahşap damarları
        const grainCount = 12 + Math.floor(rng() * 8);
        for (let g = 0; g < grainCount; g++) {
          const gy = y + 8 + rng() * (rowH - 16);
          const amp = 1.5 + rng() * 3.5;
          const freq = 0.008 + rng() * 0.012;
          const phase = rng() * Math.PI * 2;
          ctx.beginPath();
          for (let gx = x0 + 4; gx <= x1 - 4; gx += 14) {
            const yy = gy + Math.sin(gx * freq + phase) * amp;
            if (gx === x0 + 4) ctx.moveTo(gx, yy);
            else ctx.lineTo(gx, yy);
          }
          ctx.strokeStyle = rng() > 0.45
            ? `rgba(74, 45, 20, ${0.05 + rng() * 0.12})`
            : `rgba(255, 228, 188, ${0.04 + rng() * 0.08})`;
          ctx.lineWidth = 0.8 + rng() * 1.6;
          ctx.stroke();
        }

        // Ara sıra budak
        if (rng() > 0.72) {
          const kx = x0 + 40 + rng() * Math.max(20, pw - 80);
          const ky = y + rowH * (0.3 + rng() * 0.4);
          ctx.save();
          ctx.translate(kx, ky);
          ctx.scale(1.9, 1);
          ctx.beginPath();
          ctx.arc(0, 0, 7 + rng() * 5, 0, Math.PI * 2);
          ctx.strokeStyle = 'rgba(70, 42, 18, 0.28)';
          ctx.lineWidth = 2;
          ctx.stroke();
          ctx.beginPath();
          ctx.arc(0, 0, 3.5, 0, Math.PI * 2);
          ctx.fillStyle = 'rgba(70, 42, 18, 0.3)';
          ctx.fill();
          ctx.restore();
        }

        // Plank uçları
        ctx.fillStyle = 'rgba(58, 36, 17, 0.62)';
        ctx.fillRect(x1 - 1.5, y, 3, rowH);
        // Üst kenar ışığı
        ctx.fillStyle = 'rgba(255, 235, 205, 0.08)';
        ctx.fillRect(x0, y + 2, pw, 2);
      }

      // Sıra arası derz
      ctx.fillStyle = 'rgba(46, 28, 13, 0.7)';
      ctx.fillRect(0, y + rowH - 2, w, 3);
    }

    // Genel sıcaklık / gölge geçişi
    const overlay = ctx.createLinearGradient(0, 0, w, h);
    overlay.addColorStop(0, 'rgba(255, 230, 190, 0.05)');
    overlay.addColorStop(0.5, 'rgba(0, 0, 0, 0)');
    overlay.addColorStop(1, 'rgba(40, 25, 10, 0.08)');
    ctx.fillStyle = overlay;
    ctx.fillRect(0, 0, w, h);
  }, { repeat: [2.0, 2.35] });
}

export function getPlasterTexture() {
  return makeTexture('wall-plaster', 256, 256, (ctx, w, h) => {
    const rng = makeRng(4412);
    ctx.fillStyle = '#f2efe9';
    ctx.fillRect(0, 0, w, h);
    for (let i = 0; i < 5200; i++) {
      const x = rng() * w;
      const y = rng() * h;
      const s = 1 + rng() * 2.4;
      const dark = rng() > 0.45;
      ctx.fillStyle = dark
        ? `rgba(40, 38, 34, ${0.015 + rng() * 0.04})`
        : `rgba(255, 255, 255, ${0.03 + rng() * 0.07})`;
      ctx.fillRect(x, y, s, s);
    }
    // Geniş, çok hafif lekeler
    for (let i = 0; i < 16; i++) {
      const x = rng() * w;
      const y = rng() * h;
      const r = 26 + rng() * 50;
      const g = ctx.createRadialGradient(x, y, 0, x, y, r);
      g.addColorStop(0, darkTint(rng()));
      g.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = g;
      ctx.fillRect(x - r, y - r, r * 2, r * 2);
    }
    function darkTint(v) {
      return v > 0.5 ? 'rgba(60, 55, 48, 0.045)' : 'rgba(255,255,255,0.06)';
    }
  }, { repeat: [3, 2] });
}

export function getPegboardTexture() {
  return makeTexture('pegboard', 256, 256, (ctx, w, h) => {
    ctx.fillStyle = '#27323e';
    ctx.fillRect(0, 0, w, h);
    const step = w / 8;
    for (let row = 0; row < 8; row++) {
      for (let col = 0; col < 8; col++) {
        const cx = col * step + step / 2;
        const cy = row * step + step / 2;
        ctx.beginPath();
        ctx.arc(cx, cy, 5.5, 0, Math.PI * 2);
        ctx.fillStyle = '#0b1118';
        ctx.fill();
        ctx.beginPath();
        ctx.arc(cx, cy + 1.5, 5.5, 0.15 * Math.PI, 0.85 * Math.PI);
        ctx.strokeStyle = 'rgba(190, 220, 255, 0.16)';
        ctx.lineWidth = 1.5;
        ctx.stroke();
      }
    }
  }, { repeat: [9, 3.4] });
}

export function getDeskMatTexture() {
  return makeTexture('desk-mat', 512, 256, (ctx, w, h) => {
    const bg = ctx.createLinearGradient(0, 0, w, h);
    bg.addColorStop(0, '#172a3b');
    bg.addColorStop(1, '#0e1c29');
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, w, h);

    // Izgara
    ctx.strokeStyle = 'rgba(112, 214, 255, 0.07)';
    ctx.lineWidth = 1;
    for (let x = 0; x <= w; x += 32) {
      ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x, h); ctx.stroke();
    }
    for (let y = 0; y <= h; y += 32) {
      ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(w, y); ctx.stroke();
    }

    // Turuncu dikişli kenar
    strokeRoundedRect(ctx, 12, 12, w - 24, h - 24, 18, '#ff8a4c', 4);
    strokeRoundedRect(ctx, 21, 21, w - 42, h - 42, 12, 'rgba(255,138,76,0.28)', 1.5);

    // Ölçüm çentikleri
    ctx.strokeStyle = 'rgba(125, 220, 255, 0.28)';
    ctx.lineWidth = 2;
    for (let i = 0; i < 10; i++) {
      const x = 44 + i * 47;
      ctx.beginPath(); ctx.moveTo(x, 34); ctx.lineTo(x, i % 2 === 0 ? 50 : 43); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(x, h - 34); ctx.lineTo(x, h - (i % 2 === 0 ? 50 : 43)); ctx.stroke();
    }

    ctx.fillStyle = 'rgba(160, 226, 255, 0.42)';
    ctx.font = `700 22px ${DISPLAY_FONT}`;
    ctx.textBaseline = 'middle';
    drawSpacedText(ctx, 'ANTI-STATIC WORKBENCH', w / 2, 64, 3.2);
    ctx.fillStyle = 'rgba(255, 160, 102, 0.55)';
    ctx.font = `800 30px ${DISPLAY_FONT}`;
    drawSpacedText(ctx, 'PC TYCOON', w / 2, h - 58, 4);
  });
}

export function getRugTexture() {
  return makeTexture('rug', 512, 512, (ctx, w, h) => {
    const rng = makeRng(808);
    ctx.fillStyle = '#153746';
    ctx.fillRect(0, 0, w, h);

    const colors = ['#1d4d5e', '#2a6a78', '#e7dcc8', '#e8874a', '#102b38', '#f0b07a'];
    // Geometrik low-poly mozaik
    const cell = 64;
    for (let row = 0; row < h / cell; row++) {
      for (let col = 0; col < w / cell; col++) {
        const x = col * cell;
        const y = row * cell;
        const c1 = colors[Math.floor(rng() * colors.length)];
        const c2 = colors[Math.floor(rng() * colors.length)];
        ctx.fillStyle = c1;
        ctx.beginPath();
        ctx.moveTo(x, y); ctx.lineTo(x + cell, y); ctx.lineTo(x, y + cell); ctx.closePath(); ctx.fill();
        ctx.fillStyle = c2;
        ctx.beginPath();
        ctx.moveTo(x + cell, y); ctx.lineTo(x + cell, y + cell); ctx.lineTo(x, y + cell); ctx.closePath(); ctx.fill();
      }
    }

    // Deseni yumuşat
    ctx.fillStyle = 'rgba(12, 34, 46, 0.28)';
    ctx.fillRect(0, 0, w, h);

    // Çerçeve
    ctx.strokeStyle = '#e9dfcc';
    ctx.lineWidth = 14;
    ctx.strokeRect(18, 18, w - 36, h - 36);
    ctx.strokeStyle = '#e8874a';
    ctx.lineWidth = 6;
    ctx.strokeRect(36, 36, w - 72, h - 72);
  });
}

export function getEntranceMatTexture() {
  return makeTexture('entrance-mat', 512, 256, (ctx, w, h) => {
    ctx.fillStyle = '#111a23';
    ctx.fillRect(0, 0, w, h);
    // Dokuma hissi
    ctx.strokeStyle = 'rgba(255,255,255,0.035)';
    ctx.lineWidth = 2;
    for (let x = 0; x < w; x += 10) {
      ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x, h); ctx.stroke();
    }
    for (let y = 0; y < h; y += 10) {
      ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(w, y); ctx.stroke();
    }
    ctx.strokeStyle = '#2ec9ef';
    ctx.lineWidth = 5;
    ctx.strokeRect(14, 14, w - 28, h - 28);
    ctx.strokeStyle = 'rgba(255, 138, 76, 0.8)';
    ctx.lineWidth = 2;
    ctx.strokeRect(26, 26, w - 52, h - 52);

    ctx.textBaseline = 'middle';
    ctx.fillStyle = '#f1f8ff';
    ctx.font = `900 58px ${DISPLAY_FONT}`;
    drawSpacedText(ctx, 'PC TYCOON', w / 2, 104, 4);
    ctx.fillStyle = '#ff955c';
    ctx.font = `700 21px ${DISPLAY_FONT}`;
    drawSpacedText(ctx, 'ATÖLYEYE HOŞ GELDİN', w / 2, 160, 4.5);
    ctx.fillStyle = 'rgba(130, 220, 255, 0.65)';
    ctx.font = `600 15px ${BODY_FONT}`;
    drawSpacedText(ctx, 'TEKNOLOJİ ATÖLYESİ  ·  EST. 2026', w / 2, 200, 2.4);
  });
}

/* ------------------------------------------------------------------ */
/* Tabela, ekran, poster                                               */
/* ------------------------------------------------------------------ */

export function getSignTexture() {
  return makeTexture('sign-logo', 1024, 256, (ctx, w, h) => {
    const bg = ctx.createLinearGradient(0, 0, w, h);
    bg.addColorStop(0, '#07131f');
    bg.addColorStop(0.55, '#0b2030');
    bg.addColorStop(1, '#071521');
    fillRoundedRect(ctx, 2, 2, w - 4, h - 4, 26, bg);

    // İnce ızgara
    ctx.strokeStyle = 'rgba(72, 200, 255, 0.06)';
    ctx.lineWidth = 1;
    for (let x = 40; x < w; x += 40) {
      ctx.beginPath(); ctx.moveTo(x, 10); ctx.lineTo(x, h - 10); ctx.stroke();
    }
    for (let y = 32; y < h; y += 32) {
      ctx.beginPath(); ctx.moveTo(10, y); ctx.lineTo(w - 10, y); ctx.stroke();
    }

    // Çerçeve
    ctx.save();
    ctx.shadowColor = 'rgba(46, 201, 239, 0.75)';
    ctx.shadowBlur = 18;
    strokeRoundedRect(ctx, 10, 10, w - 20, h - 20, 20, '#2ec9ef', 4);
    ctx.restore();

    // Turuncu vurgu çubuğu
    fillRoundedRect(ctx, 46, 184, 120, 8, 4, '#ff8a4c');
    ctx.save();
    ctx.shadowColor = 'rgba(255, 138, 76, 0.7)';
    ctx.shadowBlur = 14;
    fillRoundedRect(ctx, 46, 184, 120, 8, 4, '#ff9a5d');
    ctx.restore();

    // Ana yazı
    ctx.textBaseline = 'alphabetic';
    ctx.font = `900 112px ${DISPLAY_FONT}`;
    const main = 'PC TYCOON';
    const mainW = ctx.measureText(main).width;
    ctx.font = `900 118px ${DISPLAY_FONT}`;
    const accent = '3D';
    const accentW = ctx.measureText(accent).width;
    const gap = 26;
    const startX = (w - (mainW + gap + accentW)) / 2;

    ctx.save();
    ctx.shadowColor = 'rgba(82, 214, 255, 0.65)';
    ctx.shadowBlur = 22;
    ctx.fillStyle = '#f3fbff';
    ctx.font = `900 112px ${DISPLAY_FONT}`;
    ctx.textAlign = 'left';
    ctx.fillText(main, startX, 138);
    ctx.restore();

    ctx.save();
    ctx.shadowColor = 'rgba(255, 128, 62, 0.85)';
    ctx.shadowBlur = 24;
    ctx.fillStyle = '#ff9555';
    ctx.font = `900 118px ${DISPLAY_FONT}`;
    ctx.textAlign = 'left';
    ctx.fillText(accent, startX + mainW + gap, 140);
    ctx.restore();

    // Alt başlık
    ctx.fillStyle = '#9ddcf2';
    ctx.font = `600 25px ${DISPLAY_FONT}`;
    ctx.textBaseline = 'middle';
    drawSpacedText(ctx, 'TEKNOLOJİ ATÖLYESİ  ·  EST. 2026', w / 2 + 30, 206, 5.5);
  });
}

export function getFrontDecalTexture() {
  return makeTexture('front-decal', 1024, 160, (ctx, w, h) => {
    ctx.clearRect(0, 0, w, h);
    ctx.textBaseline = 'middle';
    ctx.save();
    ctx.shadowColor = 'rgba(0, 20, 35, 0.65)';
    ctx.shadowBlur = 14;
    ctx.fillStyle = '#f4fbff';
    ctx.font = `900 70px ${DISPLAY_FONT}`;
    const main = 'PC TYCOON';
    const mainW = ctx.measureText(main).width;
    ctx.font = `900 76px ${DISPLAY_FONT}`;
    const accent = '3D';
    const accentW = ctx.measureText(accent).width;
    const gap = 18;
    const startX = (w - (mainW + gap + accentW)) / 2;
    ctx.textAlign = 'left';
    ctx.font = `900 70px ${DISPLAY_FONT}`;
    ctx.fillText(main, startX, 64);
    ctx.fillStyle = '#ff995c';
    ctx.font = `900 76px ${DISPLAY_FONT}`;
    ctx.fillText(accent, startX + mainW + gap, 66);
    ctx.restore();

    ctx.fillStyle = 'rgba(236, 248, 255, 0.92)';
    ctx.font = `600 23px ${DISPLAY_FONT}`;
    drawSpacedText(ctx, 'TEKNOLOJİ ATÖLYESİ  ·  BİLGİSAYAR TOPLAMA & İNCELEME', w / 2, 126, 4);
  });
}

export function getMonitorScreenTexture() {
  return makeTexture('monitor-screen', 1024, 576, (ctx, w, h) => {
    // Duvar kağıdı
    const bg = ctx.createLinearGradient(0, 0, w, h);
    bg.addColorStop(0, '#061321');
    bg.addColorStop(0.5, '#0c2942');
    bg.addColorStop(1, '#091a2d');
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, w, h);

    // Işık lekeleri
    let g = ctx.createRadialGradient(820, 80, 0, 820, 80, 380);
    g.addColorStop(0, 'rgba(46, 201, 239, 0.32)');
    g.addColorStop(1, 'rgba(46, 201, 239, 0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, w, h);

    g = ctx.createRadialGradient(140, 520, 0, 140, 520, 360);
    g.addColorStop(0, 'rgba(255, 138, 76, 0.24)');
    g.addColorStop(1, 'rgba(255, 138, 76, 0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, w, h);

    // Izgara
    ctx.strokeStyle = 'rgba(125, 220, 255, 0.045)';
    ctx.lineWidth = 1;
    for (let x = 0; x < w; x += 48) {
      ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x, h); ctx.stroke();
    }
    for (let y = 0; y < h; y += 48) {
      ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(w, y); ctx.stroke();
    }

    // Üst çubuk
    ctx.fillStyle = 'rgba(4, 12, 22, 0.86)';
    ctx.fillRect(0, 0, w, 46);
    fillRoundedRect(ctx, 16, 9, 36, 28, 8, '#2ec9ef');
    ctx.fillStyle = '#04141d';
    ctx.font = `900 15px ${DISPLAY_FONT}`;
    ctx.textBaseline = 'middle';
    ctx.textAlign = 'center';
    ctx.fillText('PC', 34, 24);
    ctx.textAlign = 'left';
    ctx.fillStyle = '#effaff';
    ctx.font = `700 18px ${DISPLAY_FONT}`;
    ctx.fillText('PC TYCOON OS', 64, 24);
    ctx.fillStyle = 'rgba(160, 200, 220, 0.6)';
    ctx.font = `500 14px ${BODY_FONT}`;
    ctx.fillText('Atölye Modu', 240, 24);

    // Üst çubuk sağ
    ctx.fillStyle = 'rgba(46, 201, 239, 0.16)';
    fillRoundedRect(ctx, 760, 10, 110, 26, 13, 'rgba(46, 201, 239, 0.16)');
    ctx.fillStyle = '#75e4ff';
    ctx.font = `600 13px ${BODY_FONT}`;
    ctx.textAlign = 'center';
    ctx.fillText('● ÇEVRİMİÇİ', 815, 24);
    ctx.fillStyle = '#eaf6ff';
    ctx.font = `700 18px ${DISPLAY_FONT}`;
    ctx.textAlign = 'right';
    ctx.fillText('14:32', 998, 24);
    ctx.textAlign = 'left';

    // Sol dock
    ctx.fillStyle = 'rgba(5, 15, 26, 0.68)';
    fillRoundedRect(ctx, 14, 62, 58, 452, 16, 'rgba(5, 15, 26, 0.68)');
    const dockColors = ['#2ec9ef', '#ff8a4c', '#f472b6', '#34d399', '#facc15'];
    for (let i = 0; i < 5; i++) {
      const y = 78 + i * 62;
      if (i === 0) {
        fillRoundedRect(ctx, 24, y - 4, 38, 46, 11, 'rgba(46, 201, 239, 0.16)');
      }
      fillRoundedRect(ctx, 29, y + 3, 28, 28, 8, dockColors[i]);
      ctx.fillStyle = 'rgba(4, 15, 24, 0.7)';
      if (i === 0) {
        fillRoundedRect(ctx, 35, y + 10, 16, 3, 1.5, 'rgba(4,15,24,0.7)');
        fillRoundedRect(ctx, 35, y + 17, 10, 3, 1.5, 'rgba(4,15,24,0.7)');
      } else if (i === 1) {
        ctx.beginPath(); ctx.arc(43, y + 17, 6, 0, Math.PI * 2); ctx.fill();
      } else if (i === 2) {
        fillRoundedRect(ctx, 34, y + 10, 18, 14, 3, 'rgba(4,15,24,0.7)');
      } else if (i === 3) {
        fillRoundedRect(ctx, 35, y + 13, 16, 3, 1.5, 'rgba(4,15,24,0.7)');
        fillRoundedRect(ctx, 35, y + 20, 11, 3, 1.5, 'rgba(4,15,24,0.7)');
      } else {
        drawStar(ctx, 43, y + 17, 8, 3.6, 5, 'rgba(4,15,24,0.7)');
      }
    }

    // Ana pencere: Sistem izleme
    fillRoundedRect(ctx, 90, 68, 600, 324, 20, 'rgba(8, 22, 38, 0.86)');
    strokeRoundedRect(ctx, 90, 68, 600, 324, 20, 'rgba(120, 215, 255, 0.2)', 1.5);
    ctx.fillStyle = '#f0faff';
    ctx.font = `700 22px ${DISPLAY_FONT}`;
    ctx.fillText('SİSTEM İZLEME', 116, 102);
    ctx.beginPath(); ctx.arc(636, 102, 5, 0, Math.PI * 2); ctx.fillStyle = '#55e39a'; ctx.fill();
    ctx.fillStyle = '#86a9be';
    ctx.font = `500 13px ${BODY_FONT}`;
    ctx.textAlign = 'right';
    ctx.fillText('CANLI', 624, 102);
    ctx.textAlign = 'left';

    const bars = [
      { label: 'CPU', value: 0.42, text: '%42', c1: '#2ec9ef', c2: '#75e7ff', sub: '48°C' },
      { label: 'GPU', value: 0.67, text: '%67', c1: '#ff8a4c', c2: '#ffc06b', sub: '54°C' },
      { label: 'RAM', value: 0.38, text: '%38', c1: '#f472b6', c2: '#f9a8d4', sub: '16 GB' },
    ];
    bars.forEach((bar, i) => {
      const y = 148 + i * 52;
      ctx.fillStyle = '#cfe6f3';
      ctx.font = `700 17px ${DISPLAY_FONT}`;
      ctx.fillText(bar.label, 118, y);
      fillRoundedRect(ctx, 180, y - 9, 390, 16, 8, 'rgba(255, 255, 255, 0.08)');
      const grad = ctx.createLinearGradient(180, 0, 180 + 390, 0);
      grad.addColorStop(0, bar.c1);
      grad.addColorStop(1, bar.c2);
      fillRoundedRect(ctx, 180, y - 9, 390 * bar.value, 16, 8, grad);
      ctx.fillStyle = '#ffffff';
      ctx.font = `700 18px ${DISPLAY_FONT}`;
      ctx.fillText(bar.text, 590, y);
      ctx.fillStyle = '#7d9db2';
      ctx.font = `500 13px ${BODY_FONT}`;
      ctx.textAlign = 'right';
      ctx.fillText(bar.sub, 670, y);
      ctx.textAlign = 'left';
    });

    // Mini grafik
    ctx.fillStyle = 'rgba(255,255,255,0.03)';
    fillRoundedRect(ctx, 116, 302, 548, 68, 12, 'rgba(255,255,255,0.03)');
    ctx.beginPath();
    const pts = [0.55, 0.48, 0.6, 0.44, 0.52, 0.38, 0.46, 0.58, 0.5, 0.42, 0.36, 0.44, 0.32, 0.4, 0.3, 0.35];
    pts.forEach((p, i) => {
      const x = 128 + (i / (pts.length - 1)) * 524;
      const y = 356 - p * 45;
      if (i === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    });
    ctx.strokeStyle = '#4dd9ff';
    ctx.lineWidth = 3;
    ctx.lineJoin = 'round';
    ctx.stroke();
    ctx.lineTo(652, 360);
    ctx.lineTo(128, 360);
    ctx.closePath();
    const area = ctx.createLinearGradient(0, 310, 0, 360);
    area.addColorStop(0, 'rgba(77, 217, 255, 0.28)');
    area.addColorStop(1, 'rgba(77, 217, 255, 0)');
    ctx.fillStyle = area;
    ctx.fill();

    // Sağ kart: GPU gauge
    fillRoundedRect(ctx, 706, 68, 232, 324, 20, 'rgba(9, 24, 40, 0.86)');
    strokeRoundedRect(ctx, 706, 68, 232, 324, 20, 'rgba(255, 150, 95, 0.28)', 1.5);
    fillRoundedRect(ctx, 728, 88, 72, 22, 11, 'rgba(255, 138, 76, 0.18)');
    ctx.fillStyle = '#ffad7d';
    ctx.font = `700 12px ${DISPLAY_FONT}`;
    ctx.textAlign = 'center';
    ctx.fillText('GPU YÜKÜ', 764, 100);

    const cx = 822;
    const cy = 186;
    const radius = 62;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.arc(cx, cy, radius, -Math.PI * 0.75, Math.PI * 0.75);
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.09)';
    ctx.lineWidth = 14;
    ctx.stroke();
    const ring = ctx.createLinearGradient(cx - radius, cy - radius, cx + radius, cy + radius);
    ring.addColorStop(0, '#ff8a4c');
    ring.addColorStop(1, '#ffd166');
    ctx.beginPath();
    ctx.arc(cx, cy, radius, -Math.PI * 0.75, -Math.PI * 0.75 + Math.PI * 1.5 * 0.67);
    ctx.strokeStyle = ring;
    ctx.lineWidth = 14;
    ctx.stroke();
    ctx.lineCap = 'butt';

    ctx.fillStyle = '#ffffff';
    ctx.font = `800 54px ${DISPLAY_FONT}`;
    ctx.textAlign = 'center';
    ctx.fillText('67', cx - 5, cy + 4);
    ctx.fillStyle = '#ffb07e';
    ctx.font = `700 20px ${DISPLAY_FONT}`;
    ctx.fillText('%', cx + 34, cy - 10);
    ctx.fillStyle = '#86a6ba';
    ctx.font = `600 13px ${BODY_FONT}`;
    ctx.fillText('Vortex VX 6600', cx, cy + 36);

    fillRoundedRect(ctx, 726, 286, 92, 86, 12, 'rgba(255,255,255,0.05)');
    fillRoundedRect(ctx, 826, 286, 92, 86, 12, 'rgba(255,255,255,0.05)');
    ctx.fillStyle = '#7d9cb0';
    ctx.font = `600 12px ${BODY_FONT}`;
    ctx.fillText('SICAKLIK', 772, 308);
    ctx.fillText('GÜÇ', 872, 308);
    ctx.fillStyle = '#f1fbff';
    ctx.font = `700 24px ${DISPLAY_FONT}`;
    ctx.fillText('54°C', 772, 340);
    ctx.fillText('420W', 872, 340);

    // Alt kartlar
    const cards = [
      { x: 90, w: 286, title: 'DEPOLAMA', value: '512 GB NVMe', sub: 'Kullanılan: %46', accent: '#34d399', ratio: 0.46 },
      { x: 392, w: 298, title: 'ATÖLYE DURUMU', value: 'Aşama 1', sub: 'Atölye prototipi hazır', accent: '#2ec9ef', ratio: 0.28 },
      { x: 706, w: 232, title: 'GÜÇ KAYNAĞI', value: '650W', sub: '80+ Bronze · Stabil', accent: '#facc15', ratio: 0.62 },
    ];
    cards.forEach((card) => {
      fillRoundedRect(ctx, card.x, 412, card.w, 138, 20, 'rgba(8, 22, 38, 0.86)');
      strokeRoundedRect(ctx, card.x, 412, card.w, 138, 20, 'rgba(120, 215, 255, 0.12)', 1);
      fillRoundedRect(ctx, card.x + 22, 434, 6, 22, 3, card.accent);
      ctx.fillStyle = '#8aa9bd';
      ctx.font = `700 13px ${DISPLAY_FONT}`;
      ctx.fillText(card.title, card.x + 40, 446);
      ctx.fillStyle = '#f2fbff';
      ctx.font = `700 28px ${DISPLAY_FONT}`;
      ctx.fillText(card.value, card.x + 22, 492);
      ctx.fillStyle = '#86a6ba';
      ctx.font = `500 13px ${BODY_FONT}`;
      ctx.fillText(card.sub, card.x + 22, 520);
      fillRoundedRect(ctx, card.x + 22, 532, card.w - 44, 5, 2.5, 'rgba(255,255,255,0.08)');
      fillRoundedRect(ctx, card.x + 22, 532, (card.w - 44) * card.ratio, 5, 2.5, card.accent);
    });

    // Alt görev çubuğu
    ctx.fillStyle = 'rgba(4, 12, 22, 0.88)';
    ctx.fillRect(0, 560, w, 16);
  });
}

export function getBoxLabelTexture(key) {
  const labels = {
    vortex: { brand: 'VORTEX', name: 'VX 6600', sub: 'GRAFİK KARTI · 8 GB', bg1: '#08273f', bg2: '#0c4267', accent: '#38bdf8', shape: 'gpu' },
    fusion: { brand: 'FUSION', name: 'F6', sub: 'İŞLEMCİ · 6 ÇEKİRDEK', bg1: '#3b1c08', bg2: '#7a3b12', accent: '#ff8a3d', shape: 'cpu' },
    hyperRam: { brand: 'HYPER', name: '16GB', sub: 'DDR4 · 3200 MHz', bg1: '#2c0d25', bg2: '#5b1d47', accent: '#f472b6', shape: 'ram' },
    hyperSSD: { brand: 'HYPER', name: '512GB', sub: 'NVMe SSD · PCIe 3.0', bg1: '#09261c', bg2: '#12513a', accent: '#34d399', shape: 'ssd' },
    titan: { brand: 'TITAN', name: '650W', sub: '80+ BRONZE PSU', bg1: '#272106', bg2: '#57490b', accent: '#facc15', shape: 'psu' },
    aero: { brand: 'AERO', name: 'FLOW', sub: 'ATX BİLGİSAYAR KASASI', bg1: '#1d1133', bg2: '#3a2466', accent: '#a78bfa', shape: 'case' },
  };
  const info = labels[key] || labels.vortex;

  return makeTexture(`box-label-${key}`, 256, 256, (ctx, w, h) => {
    const bg = ctx.createLinearGradient(0, 0, w, h);
    bg.addColorStop(0, info.bg1);
    bg.addColorStop(1, info.bg2);
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, w, h);

    // Köşe ışığı
    const glow = ctx.createRadialGradient(w * 0.82, 26, 0, w * 0.82, 26, 160);
    glow.addColorStop(0, `${info.accent}55`);
    glow.addColorStop(1, `${info.accent}00`);
    ctx.fillStyle = glow;
    ctx.fillRect(0, 0, w, h);

    // Diyagonal vurgu
    ctx.fillStyle = `${info.accent}1f`;
    ctx.beginPath();
    ctx.moveTo(0, h); ctx.lineTo(w * 0.6, 0); ctx.lineTo(w * 0.82, 0); ctx.lineTo(w * 0.22, h); ctx.closePath();
    ctx.fill();

    // Marka
    ctx.fillStyle = info.accent;
    ctx.font = `800 20px ${DISPLAY_FONT}`;
    ctx.textBaseline = 'middle';
    drawSpacedText(ctx, info.brand, w / 2, 34, 5);

    // İkon
    ctx.save();
    ctx.translate(w / 2, 104);
    ctx.strokeStyle = `${info.accent}cc`;
    ctx.fillStyle = `${info.accent}26`;
    ctx.lineWidth = 4;
    if (info.shape === 'gpu') {
      roundedRectPath(ctx, -68, -28, 136, 58, 8); ctx.fill(); ctx.stroke();
      ctx.beginPath(); ctx.arc(-30, 1, 20, 0, Math.PI * 2); ctx.stroke();
      ctx.beginPath(); ctx.arc(30, 1, 20, 0, Math.PI * 2); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(-50, 1); ctx.lineTo(-10, 1); ctx.moveTo(10, 1); ctx.lineTo(50, 1); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(-30, -20); ctx.lineTo(-30, 22); ctx.moveTo(30, -20); ctx.lineTo(30, 22); ctx.stroke();
    } else if (info.shape === 'cpu') {
      roundedRectPath(ctx, -40, -40, 80, 80, 10); ctx.fill(); ctx.stroke();
      roundedRectPath(ctx, -18, -18, 36, 36, 4); ctx.stroke();
      for (let i = -2; i <= 2; i++) {
        const o = i * 14;
        ctx.beginPath();
        ctx.moveTo(o, -52); ctx.lineTo(o, -40);
        ctx.moveTo(o, 40); ctx.lineTo(o, 52);
        ctx.moveTo(-52, o); ctx.lineTo(-40, o);
        ctx.moveTo(40, o); ctx.lineTo(52, o);
        ctx.stroke();
      }
    } else if (info.shape === 'ram') {
      roundedRectPath(ctx, -64, -32, 128, 64, 6); ctx.fill(); ctx.stroke();
      for (let i = 0; i < 4; i++) {
        roundedRectPath(ctx, -50 + i * 28, -20, 18, 30, 3); ctx.stroke();
      }
      for (let i = 0; i < 12; i++) {
        ctx.fillStyle = info.accent;
        ctx.fillRect(-54 + i * 10, 34, 5, 9);
      }
    } else if (info.shape === 'ssd') {
      roundedRectPath(ctx, -58, -24, 116, 48, 8); ctx.fill(); ctx.stroke();
      ctx.beginPath(); ctx.arc(28, 0, 13, 0, Math.PI * 2); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(-42, -8); ctx.lineTo(4, -8); ctx.moveTo(-42, 8); ctx.lineTo(-8, 8); ctx.stroke();
      ctx.fillStyle = info.accent;
      for (let i = 0; i < 5; i++) ctx.fillRect(-56 + i * 9, 30, 5, 11);
    } else if (info.shape === 'psu') {
      roundedRectPath(ctx, -54, -38, 108, 76, 8); ctx.fill(); ctx.stroke();
      ctx.beginPath(); ctx.arc(-8, 0, 28, 0, Math.PI * 2); ctx.stroke();
      ctx.beginPath(); ctx.arc(-8, 0, 10, 0, Math.PI * 2); ctx.stroke();
      for (let i = 0; i < 6; i++) {
        const a = (i / 6) * Math.PI * 2;
        ctx.beginPath(); ctx.moveTo(-8 + Math.cos(a) * 11, Math.sin(a) * 11); ctx.lineTo(-8 + Math.cos(a) * 27, Math.sin(a) * 27); ctx.stroke();
      }
    } else {
      roundedRectPath(ctx, -36, -46, 72, 94, 8); ctx.fill(); ctx.stroke();
      ctx.beginPath(); ctx.arc(-12, -14, 14, 0, Math.PI * 2); ctx.stroke();
      ctx.beginPath(); ctx.arc(14, 14, 14, 0, Math.PI * 2); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(-36, 20); ctx.lineTo(36, 20); ctx.stroke();
    }
    ctx.restore();

    // Model adı
    ctx.fillStyle = '#ffffff';
    ctx.font = `900 58px ${DISPLAY_FONT}`;
    ctx.textAlign = 'center';
    ctx.fillText(info.name, w / 2, 188);

    ctx.fillStyle = 'rgba(255,255,255,0.78)';
    ctx.font = `600 15px ${DISPLAY_FONT}`;
    drawSpacedText(ctx, info.sub, w / 2, 225, 2);

    // Alt şerit
    ctx.fillStyle = info.accent;
    ctx.fillRect(0, h - 10, w, 10);
    ctx.fillStyle = 'rgba(0,0,0,0.22)';
    ctx.fillRect(0, h - 16, w, 6);
  });
}

export function getPosterTexture(kind) {
  return makeTexture(`poster-${kind}`, 512, 768, (ctx, w, h) => {
    if (kind === 'vortex') {
      const bg = ctx.createLinearGradient(0, 0, w, h);
      bg.addColorStop(0, '#061626');
      bg.addColorStop(0.55, '#0c3350');
      bg.addColorStop(1, '#071a2b');
      ctx.fillStyle = bg;
      ctx.fillRect(0, 0, w, h);

      // Diyagonal çizgiler
      ctx.strokeStyle = 'rgba(80, 210, 255, 0.1)';
      ctx.lineWidth = 2;
      for (let i = -h; i < w; i += 34) {
        ctx.beginPath(); ctx.moveTo(i, h); ctx.lineTo(i + h, 0); ctx.stroke();
      }

      // Fan
      ctx.save();
      ctx.translate(w * 0.62, h * 0.55);
      for (let r = 190; r > 30; r -= 38) {
        ctx.beginPath(); ctx.arc(0, 0, r, 0, Math.PI * 2);
        ctx.strokeStyle = r > 100 ? 'rgba(56, 189, 248, 0.38)' : 'rgba(125, 226, 255, 0.6)';
        ctx.lineWidth = 8;
        ctx.stroke();
      }
      for (let i = 0; i < 9; i++) {
        ctx.save();
        ctx.rotate((i / 9) * Math.PI * 2);
        ctx.beginPath();
        ctx.moveTo(36, -12);
        ctx.quadraticCurveTo(120, -48, 184, -14);
        ctx.quadraticCurveTo(120, 16, 36, 12);
        ctx.closePath();
        ctx.fillStyle = i % 2 === 0 ? 'rgba(46, 201, 239, 0.72)' : 'rgba(114, 224, 255, 0.5)';
        ctx.fill();
        ctx.restore();
      }
      ctx.beginPath(); ctx.arc(0, 0, 42, 0, Math.PI * 2); ctx.fillStyle = '#0a1c2c'; ctx.fill();
      ctx.strokeStyle = '#ff8a4c'; ctx.lineWidth = 5; ctx.stroke();
      ctx.restore();

      ctx.textBaseline = 'alphabetic';
      ctx.fillStyle = '#f2fbff';
      ctx.font = `900 86px ${DISPLAY_FONT}`;
      ctx.textAlign = 'left';
      ctx.fillText('VORTEX', 34, 126);
      ctx.fillStyle = '#5bdcff';
      ctx.font = `700 29px ${DISPLAY_FONT}`;
      drawSpacedText(ctx, 'GÜCÜNÜ HİSSET.', w / 2, 178, 3);
      fillRoundedRect(ctx, 34, 204, 130, 8, 4, '#ff8a4c');

      ctx.fillStyle = 'rgba(8, 18, 30, 0.78)';
      fillRoundedRect(ctx, 34, h - 190, w - 68, 122, 18, 'rgba(8, 18, 30, 0.78)');
      strokeRoundedRect(ctx, 34, h - 190, w - 68, 122, 18, 'rgba(86, 213, 255, 0.35)', 2);
      ctx.fillStyle = '#ffffff';
      ctx.font = `800 34px ${DISPLAY_FONT}`;
      ctx.fillText('VX 6600', 58, h - 132);
      ctx.fillStyle = '#9fd8f0';
      ctx.font = `600 17px ${BODY_FONT}`;
      ctx.fillText('8 GB GDDR6  ·  2× FAN  ·  RGB', 58, h - 98);
      ctx.fillStyle = '#ff9a5c';
      ctx.font = `700 17px ${DISPLAY_FONT}`;
      ctx.fillText('PC TYCOON ATÖLYESİ', 34, h - 34);
    } else if (kind === 'gaming') {
      const bg = ctx.createLinearGradient(0, 0, w, h);
      bg.addColorStop(0, '#2a1206');
      bg.addColorStop(0.5, '#9a4316');
      bg.addColorStop(1, '#e8782d');
      ctx.fillStyle = bg;
      ctx.fillRect(0, 0, w, h);

      // Geometrik şekiller
      ctx.save();
      ctx.translate(w * 0.68, h * 0.42);
      ctx.rotate(-0.12);
      fillRoundedRect(ctx, -120, -170, 240, 340, 24, 'rgba(14, 25, 38, 0.88)');
      fillRoundedRect(ctx, -88, -132, 176, 240, 16, 'rgba(46, 201, 239, 0.2)');
      strokeRoundedRect(ctx, -88, -132, 176, 240, 16, '#42d4ff', 5);
      // Kasa içi RGB halkalar
      for (let i = 0; i < 3; i++) {
        ctx.beginPath(); ctx.arc(-8, -68 + i * 76, 30, 0, Math.PI * 2);
        ctx.strokeStyle = i === 1 ? '#ff9a5c' : '#57dcff';
        ctx.lineWidth = 9;
        ctx.stroke();
      }
      fillRoundedRect(ctx, -58, -132, 100, 10, 5, 'rgba(255,255,255,0.35)');
      ctx.restore();

      // Yıldızlar
      drawStar(ctx, 66, 96, 20, 9, 4, '#ffe3c2');
      drawStar(ctx, 440, 570, 14, 6, 4, '#ffe3c2');

      ctx.fillStyle = '#fff7ee';
      ctx.font = `900 96px ${DISPLAY_FONT}`;
      ctx.textAlign = 'left';
      ctx.fillText('GAMING', 34, 220);
      ctx.fillStyle = '#1a0d06';
      ctx.fillText('ZONE', 34, 318);

      fillRoundedRect(ctx, 34, 352, 180, 36, 18, '#fff3e4');
      ctx.fillStyle = '#5c260c';
      ctx.font = `800 18px ${DISPLAY_FONT}`;
      ctx.textAlign = 'center';
      ctx.fillText('OYUN SERİSİ', 124, 376);
      ctx.textAlign = 'left';

      ctx.fillStyle = '#fff3e4';
      ctx.font = `700 23px ${DISPLAY_FONT}`;
      drawSpacedText(ctx, 'PC TYCOON ATÖLYESİ', w / 2, h - 48, 4);
    } else {
      const bg = ctx.createLinearGradient(0, 0, w, h);
      bg.addColorStop(0, '#052a32');
      bg.addColorStop(0.6, '#0c5a63');
      bg.addColorStop(1, '#0f8e8a');
      ctx.fillStyle = bg;
      ctx.fillRect(0, 0, w, h);

      // Izgara
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.06)';
      ctx.lineWidth = 1;
      for (let x = 0; x < w; x += 32) { ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x, h); ctx.stroke(); }
      for (let y = 0; y < h; y += 32) { ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(w, y); ctx.stroke(); }

      ctx.fillStyle = 'rgba(255, 255, 255, 0.1)';
      ctx.font = `900 250px ${DISPLAY_FONT}`;
      ctx.textAlign = 'right';
      ctx.fillText('3D', w - 18, 300);

      ctx.textAlign = 'left';
      ctx.fillStyle = '#effcff';
      ctx.font = `900 72px ${DISPLAY_FONT}`;
      ctx.fillText('KENDİ', 36, 126);
      ctx.fillText("PC'Nİ KUR", 36, 204);
      ctx.fillStyle = '#ffb16f';
      ctx.font = `900 92px ${DISPLAY_FONT}`;
      ctx.fillText('GELECEĞİ', 36, 440);
      ctx.fillText('TOPLA.', 36, 536);

      ctx.fillStyle = 'rgba(6, 31, 38, 0.82)';
      fillRoundedRect(ctx, 36, h - 166, w - 72, 96, 18, 'rgba(6, 31, 38, 0.82)');
      ctx.fillStyle = '#d8f8ff';
      ctx.font = `600 19px ${BODY_FONT}`;
      ctx.fillText('Parçadan kasa, kasadan şirkete.', 58, h - 116);
      ctx.fillStyle = '#ffb16f';
      ctx.font = `700 17px ${DISPLAY_FONT}`;
      drawSpacedText(ctx, 'PC TYCOON · ATÖLYE', 58 + (w - 116) / 2, h - 92, 2.5);
    }
  });
}

export function getBuildingTexture(variant = 0) {
  return makeTexture(`building-${variant}`, 256, 512, (ctx, w, h) => {
    const rng = makeRng(900 + variant * 77);
    const palettes = [
      { top: '#33455f', bottom: '#1d2b40', frame: '#1a2639', cols: 6, rows: 14 },
      { top: '#4b4f5c', bottom: '#2c313c', frame: '#242832', cols: 5, rows: 11 },
      { top: '#5a4740', bottom: '#332824', frame: '#2b211e', cols: 7, rows: 16 },
    ];
    const p = palettes[variant % palettes.length];
    const bg = ctx.createLinearGradient(0, 0, 0, h);
    bg.addColorStop(0, p.top);
    bg.addColorStop(1, p.bottom);
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, w, h);

    // Çatı katı silmesi
    ctx.fillStyle = 'rgba(8, 14, 24, 0.5)';
    ctx.fillRect(0, 0, w, 26);
    ctx.fillStyle = 'rgba(255,255,255,0.08)';
    ctx.fillRect(0, 26, w, 4);

    const padX = 18;
    const padTop = 46;
    const padBottom = 24;
    const cellW = (w - padX * 2) / p.cols;
    const cellH = (h - padTop - padBottom) / p.rows;

    for (let r = 0; r < p.rows; r++) {
      // Kat silmesi
      ctx.fillStyle = 'rgba(0,0,0,0.12)';
      ctx.fillRect(0, padTop + r * cellH - 2, w, 2);

      for (let c = 0; c < p.cols; c++) {
        const x = padX + c * cellW + cellW * 0.18;
        const y = padTop + r * cellH + cellH * 0.22;
        const ww = cellW * 0.64;
        const wh = cellH * 0.58;
        const roll = rng();
        if (roll > 0.48) {
          const warm = rng() > 0.35;
          const g = ctx.createLinearGradient(x, y, x, y + wh);
          g.addColorStop(0, warm ? '#fff0c4' : '#d9f3ff');
          g.addColorStop(1, warm ? '#f2b65c' : '#8fc8e8');
          ctx.fillStyle = g;
        } else {
          ctx.fillStyle = 'rgba(10, 19, 32, 0.82)';
        }
        fillRoundedRect(ctx, x, y, ww, wh, 2, ctx.fillStyle);
        ctx.fillStyle = 'rgba(255,255,255,0.12)';
        ctx.fillRect(x, y, ww, 2);
      }
    }

    // Dikey köşe vurguları
    ctx.fillStyle = 'rgba(0,0,0,0.22)';
    ctx.fillRect(0, 0, 6, h);
    ctx.fillRect(w - 6, 0, 6, h);
    // Giriş katı
    ctx.fillStyle = 'rgba(8, 12, 20, 0.38)';
    ctx.fillRect(0, h - 18, w, 18);
  });
}

/* ------------------------------------------------------------------ */
/* Dış mekân zeminleri                                                 */
/* ------------------------------------------------------------------ */

export function getSidewalkTexture() {
  return makeTexture('sidewalk', 256, 256, (ctx, w, h) => {
    const rng = makeRng(310);
    ctx.fillStyle = '#c5c2b9';
    ctx.fillRect(0, 0, w, h);
    for (let i = 0; i < 1800; i++) {
      ctx.fillStyle = rng() > 0.5
        ? `rgba(60,58,52,${0.02 + rng() * 0.05})`
        : `rgba(255,255,255,${0.03 + rng() * 0.06})`;
      ctx.fillRect(rng() * w, rng() * h, 2, 2);
    }
    ctx.strokeStyle = 'rgba(70, 68, 62, 0.35)';
    ctx.lineWidth = 2;
    for (let i = 0; i <= w; i += 64) {
      ctx.beginPath(); ctx.moveTo(i, 0); ctx.lineTo(i, h); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(0, i); ctx.lineTo(w, i); ctx.stroke();
    }
  }, { repeat: [12, 1.6] });
}

export function getAsphaltTexture() {
  return makeTexture('asphalt', 256, 256, (ctx, w, h) => {
    const rng = makeRng(510);
    ctx.fillStyle = '#2c313a';
    ctx.fillRect(0, 0, w, h);
    for (let i = 0; i < 4200; i++) {
      const v = rng();
      ctx.fillStyle = v > 0.55
        ? `rgba(255,255,255,${0.015 + rng() * 0.045})`
        : `rgba(0,0,0,${0.05 + rng() * 0.12})`;
      const s = 1 + rng() * 2;
      ctx.fillRect(rng() * w, rng() * h, s, s);
    }
    // İnce çatlaklar
    ctx.strokeStyle = 'rgba(12, 14, 18, 0.35)';
    ctx.lineWidth = 1.5;
    for (let k = 0; k < 3; k++) {
      ctx.beginPath();
      let x = rng() * w;
      let y = rng() * h;
      ctx.moveTo(x, y);
      for (let i = 0; i < 6; i++) {
        x += (rng() - 0.5) * 46;
        y += 18 + rng() * 22;
        ctx.lineTo(x, y);
      }
      ctx.stroke();
    }
  }, { repeat: [10, 2] });
}

/* ------------------------------------------------------------------ */
/* Küçük tabelalar                                                     */
/* ------------------------------------------------------------------ */

export function getOpenSignTexture() {
  return makeTexture('open-sign', 256, 256, (ctx, w, h) => {
    ctx.clearRect(0, 0, w, h);
    ctx.beginPath();
    ctx.arc(w / 2, h / 2, 116, 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(6, 15, 25, 0.92)';
    ctx.fill();

    ctx.save();
    ctx.shadowColor = '#ff8a4c';
    ctx.shadowBlur = 22;
    ctx.beginPath();
    ctx.arc(w / 2, h / 2, 108, 0, Math.PI * 2);
    ctx.strokeStyle = '#ff955a';
    ctx.lineWidth = 7;
    ctx.stroke();
    ctx.restore();

    ctx.save();
    ctx.shadowColor = '#ff7a35';
    ctx.shadowBlur = 18;
    ctx.fillStyle = '#ffe7d6';
    ctx.font = `900 86px ${DISPLAY_FONT}`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('AÇIK', w / 2, h / 2 - 8);
    ctx.restore();

    ctx.fillStyle = '#7fe2ff';
    ctx.font = `700 17px ${DISPLAY_FONT}`;
    drawSpacedText(ctx, 'PC TYCOON', w / 2, h / 2 + 58, 3);
  });
}

export function getTagTexture(title, subtitle, accent = '#38bdf8') {
  const key = `tag-${title}-${subtitle}-${accent}`;
  return makeTexture(key, 384, 192, (ctx, w, h) => {
    const bg = ctx.createLinearGradient(0, 0, w, h);
    bg.addColorStop(0, 'rgba(7, 20, 34, 0.96)');
    bg.addColorStop(1, 'rgba(11, 35, 54, 0.96)');
    fillRoundedRect(ctx, 4, 4, w - 8, h - 8, 22, bg);
    strokeRoundedRect(ctx, 4, 4, w - 8, h - 8, 22, `${accent}cc`, 5);
    fillRoundedRect(ctx, 28, 34, 10, 58, 5, accent);
    ctx.fillStyle = '#f2fbff';
    ctx.font = `800 44px ${DISPLAY_FONT}`;
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.fillText(title, 54, 62);
    ctx.fillStyle = '#9fc7dd';
    ctx.font = `600 21px ${BODY_FONT}`;
    ctx.fillText(subtitle, 30, 132);
    ctx.fillStyle = accent;
    ctx.font = `700 16px ${DISPLAY_FONT}`;
    drawSpacedText(ctx, 'PC TYCOON ATÖLYESİ', 54 + 128, 166, 2);
  });
}

/** UI ve hata ayıklama için önbelleği temizler (normal oyunda gerekmez). */
export function disposeTextureCache() {
  for (const texture of cache.values()) texture.dispose();
  cache.clear();
}
