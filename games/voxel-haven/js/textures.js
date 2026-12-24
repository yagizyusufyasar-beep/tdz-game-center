/* Voxel Haven — procedural pixel-art texture atlas, block icons & item icons */
(function () {
  'use strict';
  const VH = window.VH = window.VH || {};
  const { hashString, mulberry32 } = VH.Noise;

  const TILE_NAMES = [
    'grass_top', 'grass_side', 'dirt', 'stone', 'cobblestone', 'sand', 'sandstone_top', 'sandstone_side',
    'gravel', 'water', 'oak_log_side', 'oak_log_top', 'oak_leaves', 'birch_log_side', 'birch_log_top', 'birch_leaves',
    'spruce_log_side', 'spruce_log_top', 'spruce_leaves', 'planks', 'crafting_top', 'crafting_side', 'furnace_front', 'furnace_side',
    'furnace_top', 'coal_ore', 'iron_ore', 'gold_ore', 'diamond_ore', 'bedrock', 'glass', 'snow',
    'snowy_grass_side', 'ice', 'cactus_side', 'cactus_top', 'torch', 'stone_bricks', 'white_wool', 'red_flower',
    'yellow_flower', 'blue_flower', 'tall_grass', 'dead_bush', 'pumpkin_side', 'pumpkin_top'
  ];

  // ---------- Pixel helpers ----------
  function hexToRgb(hex) {
    hex = hex.replace('#', '');
    if (hex.length === 3) hex = hex.split('').map(c => c + c).join('');
    const n = parseInt(hex, 16);
    return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
  }
  function rgbStr(r, g, b) { return `rgb(${Math.max(0, Math.min(255, r | 0))},${Math.max(0, Math.min(255, g | 0))},${Math.max(0, Math.min(255, b | 0))})`; }
  function shade(hex, amt) {
    const [r, g, b] = hexToRgb(hex);
    if (amt >= 0) return rgbStr(r + (255 - r) * amt, g + (255 - g) * amt, b + (255 - b) * amt);
    return rgbStr(r * (1 + amt), g * (1 + amt), b * (1 + amt));
  }
  function rect(ctx, x, y, w, h, c) {
    ctx.fillStyle = c;
    ctx.fillRect(Math.round(x), Math.round(y), Math.round(w), Math.round(h));
  }
  function px(ctx, x, y, c) { ctx.fillStyle = c; ctx.fillRect(x | 0, y | 0, 1, 1); }
  function rgba(hex, a) { const [r, g, b] = hexToRgb(hex); return `rgba(${r},${g},${b},${a})`; }
  function pick(rng, arr) { return arr[Math.floor(rng() * arr.length)]; }
  function noiseFill(ctx, rng, colors, x0 = 0, y0 = 0, x1 = 16, y1 = 16) {
    for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) px(ctx, x, y, pick(rng, colors));
  }
  function linePx(ctx, x0, y0, x1, y1, color, size = 1) {
    const dx = Math.abs(x1 - x0), dy = Math.abs(y1 - y0);
    const sx = x0 < x1 ? 1 : -1, sy = y0 < y1 ? 1 : -1;
    let err = dx - dy, x = x0, y = y0;
    ctx.fillStyle = color;
    for (let guard = 0; guard < 200; guard++) {
      ctx.fillRect(x, y, size, size);
      if (x === x1 && y === y1) break;
      const e2 = err * 2;
      if (e2 > -dy) { err -= dy; x += sx; }
      if (e2 < dx) { err += dx; y += sy; }
    }
  }
  function speckle(ctx, rng, colors, count) {
    for (let i = 0; i < count; i++) px(ctx, Math.floor(rng() * 16), Math.floor(rng() * 16), pick(rng, colors));
  }
  function tempCtx() {
    const c = document.createElement('canvas'); c.width = 16; c.height = 16;
    const ctx = c.getContext('2d'); ctx.imageSmoothingEnabled = false;
    return { canvas: c, ctx };
  }

  // ---------- Shared base painters ----------
  const GRASS_PAL = ['#5b9a3d', '#67a746', '#4f8b35', '#72b34e', '#468030'];
  function paintGrassTop(ctx, rng) {
    noiseFill(ctx, rng, ['#5b9a3d', '#67a746', '#509035', '#61a240', '#4a8632']);
    for (let i = 0; i < 26; i++) px(ctx, Math.floor(rng() * 16), Math.floor(rng() * 16), pick(rng, ['#7cbc57', '#8cc964', '#3f772b']));
    for (let i = 0; i < 5; i++) {
      const x = Math.floor(rng() * 14), y = Math.floor(rng() * 15);
      px(ctx, x, y, '#86c45e'); px(ctx, x + 1, y, '#73b34e');
    }
  }
  function paintDirt(ctx, rng) {
    noiseFill(ctx, rng, ['#7a5438', '#6f4b32', '#84603f', '#65442d', '#8a6745']);
    speckle(ctx, rng, ['#5a3b27', '#997552', '#744f34'], 24);
  }
  function paintStone(ctx, rng) {
    noiseFill(ctx, rng, ['#818287', '#8d8e93', '#77787d', '#94959a', '#6f7075']);
    // cracks and mineral patches
    linePx(ctx, 2, 4, 5, 5, '#66676c'); linePx(ctx, 5, 5, 6, 7, '#5d5e63');
    linePx(ctx, 10, 10, 13, 11, '#66676c'); linePx(ctx, 13, 4, 15, 4, '#9e9fa4');
    linePx(ctx, 8, 2, 9, 4, '#a1a2a7');
    speckle(ctx, rng, ['#a2a3a8', '#b0b1b5', '#66676c'], 12);
  }
  function paintCobble(ctx, rng, pal) {
    rect(ctx, 0, 0, 16, 16, '#414147');
    pal = pal || ['#8e8f94', '#7f8085', '#999a9f', '#86878c', '#77787d'];
    for (let row = 0; row < 4; row++) {
      const y = row * 4;
      let x = -1 - Math.floor(rng() * 2);
      let guard = 0;
      while (x < 16 && guard++ < 8) {
        const w = 4 + Math.floor(rng() * 3);
        const base = pick(rng, pal);
        for (let yy = 0; yy < 3; yy++) {
          for (let xx = 0; xx < w; xx++) {
            const pxx = ((x + 1 + xx) % 16 + 16) % 16;
            let c = base;
            if (yy === 0) c = shade(base, 0.14);
            else if (yy === 2) c = shade(base, -0.16);
            if (xx === 0 || xx === w - 1) c = shade(c, -0.1);
            if (rng() < 0.14) c = shade(base, rng() < 0.5 ? 0.07 : -0.08);
            px(ctx, pxx, y + yy, c);
          }
        }
        x += w + 1;
      }
      // mortar line
      for (let xx = 0; xx < 16; xx++) if (rng() < 0.6) px(ctx, xx, y + 3, '#39393f');
    }
    speckle(ctx, rng, ['#abacb0', '#6d6e73', '#a2a3a7'], 9);
  }
  function paintSand(ctx, rng) {
    noiseFill(ctx, rng, ['#e4d397', '#dcc98b', '#ecdaa3', '#d5c081', '#f0e0ad']);
    speckle(ctx, rng, ['#cbb574', '#f6e8ba', '#d1bc7d'], 16);
    linePx(ctx, 2, 6, 5, 5, '#d1bc7e'); linePx(ctx, 9, 11, 13, 10, '#d1bc7e');
  }
  function paintLeaves(ctx, rng, pal) {
    ctx.clearRect(0, 0, 16, 16);
    // 4x4 leaf clumps with consistent shading per clump
    const cells = [];
    for (let cy = 0; cy < 4; cy++) for (let cx = 0; cx < 4; cx++) {
      cells.push({
        bright: rng(),
        holes: rng() < 0.55 ? 1 : 0,
        holeSide: Math.floor(rng() * 4),
        lightSide: Math.floor(rng() * 4)
      });
    }
    for (let y = 0; y < 16; y++) {
      for (let x = 0; x < 16; x++) {
        const cx = x >> 2, cy = y >> 2, cell = cells[cx + cy * 4];
        const lx = x & 3, ly = y & 3;
        // clustered transparent gaps along clump edges
        let hole = false;
        if (lx === 0 || lx === 3 || ly === 0 || ly === 3) {
          if (cell.holes) {
            if (cell.holeSide === 0 && (ly === 0 || ly === 1) && (lx === 0 || lx === 1)) hole = true;
            if (cell.holeSide === 1 && (lx === 3 || lx === 2) && (ly === 0 || ly === 1)) hole = true;
            if (cell.holeSide === 2 && (lx === 0 || lx === 1) && (ly === 3 || ly === 2)) hole = true;
            if (cell.holeSide === 3 && (lx === 3 || lx === 2) && (ly === 3 || ly === 2)) hole = true;
          }
          if (!hole && rng() < 0.09) hole = true;
        } else if (rng() < 0.018) hole = true;
        if (hole) continue;
        let idx = Math.floor(cell.bright * 0.62 * pal.length + rng() * 0.5 * pal.length) % pal.length;
        let c = pal[idx];
        // soft highlight & shadow on clump rims
        if (lx === 1 && ly === 1) c = shade(c, 0.18);
        else if (lx === 2 && ly === 2) c = shade(c, -0.1);
        else if (lx === 0 && ly === 0) c = shade(c, 0.08);
        else if (lx === 3 || ly === 3) c = shade(c, -0.09);
        if (rng() < 0.055) c = shade(c, 0.16);
        px(ctx, x, y, c);
      }
    }
  }
  function paintLogSide(ctx, rng, lightPal, darkPal, knotColor) {
    noiseFill(ctx, rng, lightPal);
    for (let x = 0; x < 16; x++) {
      if (rng() < 0.38) {
        const c = pick(rng, darkPal);
        const len = 3 + Math.floor(rng() * 8), y0 = Math.floor(rng() * 12);
        for (let y = y0; y < y0 + len && y < 16; y++) px(ctx, x, y, c);
      }
    }
    for (let i = 0; i < 9; i++) {
      const x = Math.floor(rng() * 15), y = Math.floor(rng() * 15);
      px(ctx, x, y, shade(pick(rng, lightPal), 0.18));
    }
    // knots
    for (let k = 0; k < 2; k++) {
      if (rng() < 0.7) {
        const x = 2 + Math.floor(rng() * 11), y = 2 + Math.floor(rng() * 10);
        rect(ctx, x, y, 2, 3, knotColor); rect(ctx, x - 1, y + 1, 4, 1, shade(knotColor, -0.15));
      }
    }
  }
  function paintLogTop(ctx, rng, outer, rings, center) {
    for (let y = 0; y < 16; y++) for (let x = 0; x < 16; x++) {
      const dx = Math.abs(x - 7.5), dy = Math.abs(y - 7.5);
      const d = Math.max(dx, dy);
      let c;
      if (d > 6.4) c = pick(rng, outer);
      else {
        const ring = Math.floor(d + (rng() < 0.1 ? 1 : 0)) % rings.length;
        c = rings[ring];
        if (rng() < 0.1) c = shade(c, rng() < 0.5 ? 0.07 : -0.07);
      }
      px(ctx, x, y, c);
    }
    rect(ctx, 7, 7, 2, 2, center);
  }
  function paintOre(ctx, rng, pal) {
    paintStone(ctx, rng);
    const blobs = 4 + (rng() < 0.5 ? 1 : 0);
    const used = [];
    for (let b = 0; b < blobs; b++) {
      let cx, cy, tries = 0;
      do { cx = 2 + Math.floor(rng() * 11); cy = 2 + Math.floor(rng() * 11); tries++; }
      while (tries < 8 && used.some(u => Math.abs(u[0] - cx) < 3 && Math.abs(u[1] - cy) < 3));
      used.push([cx, cy]);
      const cells = [[0, 0]];
      const shapes = [[[1, 0], [0, 1]], [[1, 0], [1, 1]], [[0, 1], [1, 1]], [[1, 0], [-1, 0]], [[1, 0], [0, 1], [1, 1]], [[1, 0], [-1, 1], [0, 1]]];
      for (const d of pick(rng, shapes)) cells.push(d);
      const cellSet = new Set(cells.map(c => (c[0] + cx) + ',' + (c[1] + cy)));
      const inBounds = (x, y) => x >= 0 && x < 16 && y >= 0 && y < 16;
      // outline
      for (const [dx, dy] of cells) {
        const x = cx + dx, y = cy + dy;
        for (const [ox, oy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
          const nx = x + ox, ny = y + oy;
          if (inBounds(nx, ny) && !cellSet.has(nx + ',' + ny)) px(ctx, nx, ny, pal.outline);
        }
      }
      // fill
      cells.forEach(([dx, dy], idx) => {
        const x = cx + dx, y = cy + dy;
        if (!inBounds(x, y)) return;
        let c = idx === 0 ? pal.light : (idx === cells.length - 1 ? pal.dark : pal.base);
        px(ctx, x, y, c);
      });
      if (rng() < 0.6) px(ctx, cx, cy, pal.shine);
    }
  }
  function paintWool(ctx, rng) {
    noiseFill(ctx, rng, ['#e7e7e0', '#f2f2ec', '#deded6', '#f7f7f1', '#e1e2db']);
    for (let i = 0; i < 10; i++) {
      const x = Math.floor(rng() * 13), y = Math.floor(rng() * 14);
      px(ctx, x, y, '#cfd0c8'); px(ctx, x + 1, y + 1, '#d8d9d2'); px(ctx, x + 2, y + 1, '#cccdc5');
    }
  }

  // ---------- Tile painters ----------
  const PAINTERS = {
    grass_top: paintGrassTop,
    dirt: paintDirt,
    stone: paintStone,
    cobblestone: (ctx, rng) => paintCobble(ctx, rng),
    sand: paintSand,
    sandstone_top: (ctx, rng) => {
      noiseFill(ctx, rng, ['#e5d497', '#dcc98a', '#eddca5']);
      for (let i = 0; i < 16; i++) { px(ctx, i, 0, i % 4 === 0 ? '#cdb77a' : '#d8c386'); px(ctx, i, 15, i % 4 === 0 ? '#cdb77a' : '#d8c386'); px(ctx, 0, i, i % 4 === 0 ? '#cdb77a' : '#d8c386'); px(ctx, 15, i, i % 4 === 0 ? '#cdb77a' : '#d8c386'); }
      rect(ctx, 4, 4, 8, 8, '#e8d79d'); rect(ctx, 5, 5, 6, 6, '#d9c589'); rect(ctx, 6, 6, 4, 4, '#e3d294');
      speckle(ctx, rng, ['#f3e5b8', '#cbb475'], 9);
    },
    sandstone_side: (ctx, rng) => {
      noiseFill(ctx, rng, ['#ddc98b', '#d5c081', '#e6d498']);
      rect(ctx, 0, 0, 16, 3, '#ead9a3'); linePx(ctx, 0, 3, 15, 3, '#c8b173');
      for (let x = 0; x < 16; x++) {
        const wave = Math.round(Math.sin(x * 0.55) * 1.1);
        px(ctx, x, 6 + wave, '#c5ae70'); px(ctx, x, 7 + wave, '#eedfae');
        if (x % 3 !== 0) px(ctx, x, 11 + (wave > 0 ? 1 : 0), '#c5ae70');
        if (x % 5 === 0) px(ctx, x, 13, '#f0e2b5');
      }
      speckle(ctx, rng, ['#c2ab6d', '#f2e4b8'], 8);
    },
    gravel: (ctx, rng) => {
      noiseFill(ctx, rng, ['#898784', '#7c7a77', '#989691', '#6f6d6b', '#a19c92', '#85807a']);
      for (let i = 0; i < 14; i++) {
        const x = Math.floor(rng() * 14), y = Math.floor(rng() * 14);
        const c = pick(rng, ['#aeaaa2', '#706c69', '#99958e', '#605d5a']);
        rect(ctx, x, y, 2, 1, c); px(ctx, x, y, shade(c, 0.18)); px(ctx, x + 1, y + 1, '#55534f');
      }
    },
    water: (ctx, rng) => {
      for (let y = 0; y < 16; y++) for (let x = 0; x < 16; x++) {
        const w = Math.sin((x + y * 0.6) * 0.85) + Math.sin((y - x * 0.4) * 0.9);
        let c = w > 0.7 ? '#55a8e6' : w < -0.8 ? '#2f7fc5' : '#3f93d7';
        if (rng() < 0.1) c = shade(c, 0.1);
        px(ctx, x, y, c);
      }
      linePx(ctx, 2, 4, 5, 3, '#8ccbf2'); linePx(ctx, 9, 10, 13, 9, '#8ccbf2');
      linePx(ctx, 6, 13, 8, 13, '#2c76bb');
    },
    oak_log_side: (ctx, rng) => paintLogSide(ctx, rng, ['#6f5434', '#7c5f3c', '#654b2e', '#856742'], ['#513b24', '#46331f', '#5a432a'], '#3f2d1b'),
    oak_log_top: (ctx, rng) => paintLogTop(ctx, rng, ['#6f5434', '#5e462c', '#7b5f3c'], ['#b5935c', '#a5824f', '#bc9a64', '#a07d49'], '#7a5c34'),
    oak_leaves: (ctx, rng) => paintLeaves(ctx, rng, ['#3c7b30', '#478a38', '#35712a', '#52973f', '#2f6725', '#4c8f3c']),
    birch_log_side: (ctx, rng) => {
      noiseFill(ctx, rng, ['#e4e0d5', '#dad6cb', '#eeebe1', '#d2cec3']);
      for (let i = 0; i < 7; i++) {
        const y = 1 + Math.floor(rng() * 14), x = Math.floor(rng() * 9), w = 2 + Math.floor(rng() * 4);
        rect(ctx, x, y, w, 1, pick(rng, ['#4d4a44', '#5b5750', '#3d3a35']));
        if (rng() < 0.5) px(ctx, x + 1, y + 1, '#77736b');
      }
      for (let x = 0; x < 16; x++) if (rng() < 0.2) px(ctx, x, Math.floor(rng() * 16), '#c1bdb2');
    },
    birch_log_top: (ctx, rng) => paintLogTop(ctx, rng, ['#d8d3c6', '#c9c4b8', '#e5e1d6'], ['#c9b88f', '#baa77c', '#d5c59e', '#b19e73'], '#95805a'),
    birch_leaves: (ctx, rng) => paintLeaves(ctx, rng, ['#659a45', '#74a852', '#588a3b', '#80b35c', '#4f7f36', '#6fa44d']),
    spruce_log_side: (ctx, rng) => paintLogSide(ctx, rng, ['#4d3823', '#57402a', '#42301d', '#624a31'], ['#332416', '#2b1d12', '#3b2a1a'], '#24180e'),
    spruce_log_top: (ctx, rng) => paintLogTop(ctx, rng, ['#42301d', '#362617', '#4d3924'], ['#8d6f48', '#7d603d', '#987a52', '#735736'], '#5a4228'),
    spruce_leaves: (ctx, rng) => paintLeaves(ctx, rng, ['#2d584c', '#39695b', '#264d42', '#44786a', '#2f5d50', '#356457']),
    planks: (ctx, rng) => {
      for (let b = 0; b < 4; b++) {
        const y = b * 4;
        const base = pick(rng, ['#bd8e57', '#b58852', '#c3945c', '#af824c']);
        rect(ctx, 0, y, 16, 4, base);
        linePx(ctx, 0, y, 15, y, shade(base, 0.13));
        linePx(ctx, 0, y + 3, 15, y + 3, '#876039');
        const seamX = (b * 6 + 4) % 16;
        linePx(ctx, seamX, y, seamX, y + 2, '#8b643c');
        for (let i = 0; i < 3; i++) {
          const gx = Math.floor(rng() * 10), gy = y + 1 + Math.floor(rng() * 2);
          linePx(ctx, gx, gy, gx + 2 + Math.floor(rng() * 3), gy, rng() < 0.6 ? '#a87b47' : '#ca9a64');
        }
      }
    },
    crafting_top: (ctx, rng) => {
      noiseFill(ctx, rng, ['#b98c56', '#b18550', '#c2945d']);
      for (let b = 0; b < 4; b++) linePx(ctx, 0, b * 4 + 3, 15, b * 4 + 3, '#8f683e');
      rect(ctx, 0, 0, 16, 1, '#7b5733'); rect(ctx, 0, 15, 16, 1, '#7b5733'); rect(ctx, 0, 0, 1, 16, '#7b5733'); rect(ctx, 15, 0, 1, 16, '#7b5733');
      // 3x3 grid
      for (const p of [5, 10]) { linePx(ctx, p, 1, p, 14, '#76522e'); linePx(ctx, 1, p, 14, p, '#76522e'); }
      // little saw & hammer emblem
      rect(ctx, 6, 6, 4, 1, '#5c5c62'); rect(ctx, 6, 6, 1, 4, '#5c5c62');
      rect(ctx, 8, 8, 3, 2, '#d7c9b0'); rect(ctx, 10, 8, 1, 4, '#8d6a45');
      speckle(ctx, rng, ['#d3a66c', '#a07745'], 10);
    },
    crafting_side: (ctx, rng) => {
      PAINTERS.planks(ctx, rng);
      rect(ctx, 0, 0, 16, 2, '#8a633b'); linePx(ctx, 0, 2, 15, 2, '#6d4c2d');
      // hanging tools
      rect(ctx, 3, 3, 2, 8, '#626269'); linePx(ctx, 3, 4, 4, 4, '#a4a5aa'); rect(ctx, 2, 11, 4, 1, '#4c4d52');
      rect(ctx, 11, 3, 1, 8, '#8a633b'); rect(ctx, 9, 3, 5, 3, '#7b7c82'); rect(ctx, 10, 4, 3, 1, '#b1b2b6');
      linePx(ctx, 0, 15, 15, 15, '#7c5834');
    },
    furnace_front: (ctx, rng) => {
      paintStone(ctx, rng);
      rect(ctx, 0, 0, 16, 1, '#999a9f'); rect(ctx, 0, 15, 16, 1, '#5f6065');
      rect(ctx, 2, 2, 12, 4, '#3d3e43'); rect(ctx, 3, 3, 10, 2, '#232429');
      for (let x = 4; x < 13; x += 3) linePx(ctx, x, 2, x, 5, '#6d6e73');
      // fire mouth
      rect(ctx, 3, 8, 10, 6, '#1d1817'); rect(ctx, 4, 7, 8, 1, '#343035');
      rect(ctx, 5, 12, 6, 2, '#e0842d'); rect(ctx, 5, 13, 6, 1, '#ffcb52');
      rect(ctx, 6, 10, 2, 2, '#ff9a2c'); rect(ctx, 9, 11, 2, 1, '#ffd766'); rect(ctx, 8, 9, 1, 2, '#ff7b24');
      px(ctx, 6, 14, '#fff0a0'); px(ctx, 9, 14, '#ffe07b'); px(ctx, 7, 8, '#ffb23e');
    },
    furnace_side: (ctx, rng) => {
      noiseFill(ctx, rng, ['#85868b', '#8f9095', '#7b7c81', '#98999e']);
      for (let y = 0; y < 16; y += 5) linePx(ctx, 0, y, 15, y, '#66676c');
      linePx(ctx, 0, 0, 15, 0, '#a3a4a9'); linePx(ctx, 0, 15, 15, 15, '#5f6065');
      linePx(ctx, 5, 1, 5, 4, '#6c6d72'); linePx(ctx, 11, 6, 11, 9, '#6c6d72'); linePx(ctx, 4, 11, 4, 15, '#6c6d72');
      speckle(ctx, rng, ['#a6a7ab', '#6e6f74'], 10);
    },
    furnace_top: (ctx, rng) => {
      paintStone(ctx, rng);
      rect(ctx, 0, 0, 16, 1, '#9a9b9f'); rect(ctx, 0, 15, 16, 1, '#5c5d62');
      rect(ctx, 4, 4, 8, 8, '#4a4b50'); rect(ctx, 5, 5, 6, 6, '#26272b'); rect(ctx, 6, 6, 4, 4, '#151619');
      rect(ctx, 6, 6, 2, 1, '#3a3b40');
    },
    coal_ore: (ctx, rng) => paintOre(ctx, rng, { outline: '#3f4046', base: '#2d2e33', light: '#4b4c53', dark: '#1e1f23', shine: '#6d6f78' }),
    iron_ore: (ctx, rng) => paintOre(ctx, rng, { outline: '#7b5b42', base: '#c79367', light: '#e2b386', dark: '#a2704b', shine: '#f3ceaa' }),
    gold_ore: (ctx, rng) => paintOre(ctx, rng, { outline: '#8d6a1f', base: '#f0c63b', light: '#ffe36a', dark: '#c89a27', shine: '#fff5ad' }),
    diamond_ore: (ctx, rng) => paintOre(ctx, rng, { outline: '#256b7b', base: '#45cfd0', light: '#81efec', dark: '#2ba5b4', shine: '#d7fffc' }),
    bedrock: (ctx, rng) => {
      noiseFill(ctx, rng, ['#2f3037', '#1f2025', '#3d3e45', '#15161a', '#484951', '#292a30']);
      for (let i = 0; i < 8; i++) { const x = Math.floor(rng() * 14), y = Math.floor(rng() * 14); rect(ctx, x, y, 2, 2, pick(rng, ['#141518', '#46474f', '#222329'])); }
      for (let i = 0; i < 6; i++) { const x = Math.floor(rng() * 12), y = Math.floor(rng() * 15); rect(ctx, x, y, 3, 1, '#0f1013'); }
    },
    glass: (ctx, rng) => {
      ctx.clearRect(0, 0, 16, 16);
      rect(ctx, 1, 1, 14, 14, 'rgba(185,228,240,0.16)');
      rect(ctx, 0, 0, 16, 1, '#cfe9f0'); rect(ctx, 0, 15, 16, 1, '#9fc8d4'); rect(ctx, 0, 0, 1, 16, '#cfe9f0'); rect(ctx, 15, 0, 1, 16, '#9fc8d4');
      rect(ctx, 1, 1, 1, 1, '#ffffff'); rect(ctx, 14, 1, 1, 1, '#e3f6fb'); rect(ctx, 1, 14, 1, 1, '#e3f6fb'); rect(ctx, 14, 14, 1, 1, '#8fb8c4');
      linePx(ctx, 3, 7, 7, 3, 'rgba(240,252,255,0.85)'); linePx(ctx, 4, 7, 7, 4, 'rgba(240,252,255,0.55)');
      linePx(ctx, 9, 12, 12, 9, 'rgba(240,252,255,0.75)'); linePx(ctx, 10, 12, 12, 10, 'rgba(240,252,255,0.45)');
    },
    snow: (ctx, rng) => {
      noiseFill(ctx, rng, ['#f5f8ff', '#eaf1fb', '#ffffff', '#dfe9f7', '#f0f5fd']);
      linePx(ctx, 2, 5, 5, 5, '#d7e4f4'); linePx(ctx, 9, 11, 13, 11, '#d7e4f4'); linePx(ctx, 7, 3, 8, 3, '#ffffff');
      speckle(ctx, rng, ['#ffffff', '#d4e1f2'], 8);
    },
    grass_side: (ctx, rng) => {
      paintDirt(ctx, rng);
      for (let x = 0; x < 16; x++) {
        const edge = 3 + Math.floor(rng() * 3);
        for (let y = 0; y < edge; y++) {
          let c = y === 0 ? pick(rng, ['#79b954', '#6ead4a', '#84c25e']) : pick(rng, GRASS_PAL);
          if (y === edge - 1) c = pick(rng, ['#3e742b', '#478030']);
          px(ctx, x, y, c);
        }
        if (rng() < 0.35) px(ctx, x, edge, '#4b8734');
        if (rng() < 0.2) px(ctx, x, edge - 1, '#8cc764');
      }
    },
    snowy_grass_side: (ctx, rng) => {
      paintDirt(ctx, rng);
      for (let x = 0; x < 16; x++) {
        const edge = 3 + Math.floor(rng() * 3);
        for (let y = 0; y < edge; y++) px(ctx, x, y, y === edge - 1 ? '#b8c9dc' : pick(rng, ['#f5f9ff', '#eaf2fb', '#ffffff', '#e2ecf8']));
        if (rng() < 0.28) px(ctx, x, edge, '#d6e4f3');
        if (rng() < 0.2) px(ctx, x, edge - 1, '#c6d8ea');
      }
    },
    ice: (ctx, rng) => {
      noiseFill(ctx, rng, ['#86c5ed', '#93d2f5', '#7bbbe4', '#a1dbfa', '#8ccaf0']);
      linePx(ctx, 2, 2, 8, 7, 'rgba(240,252,255,0.85)'); linePx(ctx, 3, 2, 8, 6, 'rgba(240,252,255,0.45)');
      linePx(ctx, 9, 9, 13, 12, 'rgba(230,248,255,0.7)'); linePx(ctx, 4, 12, 11, 11, '#68a9d4');
      linePx(ctx, 11, 3, 13, 5, '#6cb0dd'); linePx(ctx, 6, 4, 7, 8, 'rgba(255,255,255,0.55)');
      speckle(ctx, rng, ['#b4e5ff', '#6badd9'], 9);
    },
    cactus_side: (ctx, rng) => {
      noiseFill(ctx, rng, ['#3e8039', '#478e41', '#367332', '#4d9546']);
      for (const x of [1, 5, 9, 13]) linePx(ctx, x, 0, x, 15, '#2e652c');
      for (const x of [3, 7, 11, 15]) linePx(ctx, x, 0, x, 15, rng() < 0.5 ? '#5ca154' : '#529049');
      rect(ctx, 0, 0, 1, 16, '#2b5d29'); rect(ctx, 15, 0, 1, 16, '#2b5d29');
      for (let y = 1; y < 16; y += 3) {
        const x = pick(rng, [2, 6, 10, 14]); px(ctx, x, y, '#d7d6a4'); px(ctx, x + (x < 14 ? 1 : -1), y + 1, '#f0ecc0');
      }
    },
    cactus_top: (ctx, rng) => {
      noiseFill(ctx, rng, ['#478c41', '#3f8039', '#509949']);
      for (let y = 0; y < 16; y++) for (let x = 0; x < 16; x++) {
        const d = Math.max(Math.abs(x - 7.5), Math.abs(y - 7.5));
        if (d > 6.4) px(ctx, x, y, '#31652e');
        else if (d < 2.4) px(ctx, x, y, d < 1 ? '#6aa85e' : '#55964d');
        else if (Math.floor(d) % 2 === 0) px(ctx, x, y, '#4a9143');
      }
      for (const [x, y] of [[4, 4], [11, 4], [4, 11], [11, 11], [7, 2], [2, 7], [13, 7], [7, 13]]) px(ctx, x, y, '#ddd9a8');
    },
    torch: (ctx, rng) => {
      ctx.clearRect(0, 0, 16, 16);
      // wooden handle
      for (let y = 7; y < 16; y++) { px(ctx, 7, y, '#8b633b'); px(ctx, 8, y, y % 4 === 0 ? '#5f4226' : '#a27646'); }
      // glowing tip
      rect(ctx, 7, 2, 2, 1, '#fff4b0'); rect(ctx, 6, 3, 4, 2, '#ffc34a'); px(ctx, 6, 3, '#ff9a2e'); px(ctx, 9, 3, '#ff9a2e');
      rect(ctx, 6, 5, 4, 1, '#e87b24'); rect(ctx, 7, 6, 2, 1, '#b6541e'); px(ctx, 7, 3, '#fff8d0'); px(ctx, 8, 4, '#ffe27a');
      px(ctx, 5, 4, 'rgba(255,170,60,0.45)'); px(ctx, 10, 4, 'rgba(255,170,60,0.45)');
    },
    stone_bricks: (ctx, rng) => {
      rect(ctx, 0, 0, 16, 16, '#5a5b61');
      const brick = (x, y, w, h) => {
        const base = pick(rng, ['#8b8c92', '#828389', '#93949a', '#7c7d83']);
        rect(ctx, x, y, w, h, base);
        linePx(ctx, x, y, x + w - 1, y, shade(base, 0.16)); linePx(ctx, x, y, x, y + h - 1, shade(base, 0.08));
        linePx(ctx, x, y + h - 1, x + w - 1, y + h - 1, shade(base, -0.18)); linePx(ctx, x + w - 1, y, x + w - 1, y + h - 1, shade(base, -0.12));
        for (let i = 0; i < 4; i++) px(ctx, x + 1 + Math.floor(rng() * (w - 2)), y + 1 + Math.floor(rng() * (h - 2)), shade(base, rng() < 0.5 ? 0.1 : -0.1));
      };
      brick(0, 0, 7, 7); brick(8, 0, 8, 7);
      brick(0, 8, 3, 7); brick(4, 8, 7, 7); brick(12, 8, 4, 7);
      linePx(ctx, 0, 7, 15, 7, '#4f5055'); linePx(ctx, 0, 15, 15, 15, '#494a4f');
    },
    white_wool: paintWool,
    red_flower: (ctx, rng) => {
      ctx.clearRect(0, 0, 16, 16);
      linePx(ctx, 8, 7, 8, 15, '#4d8a3e'); linePx(ctx, 9, 9, 9, 15, '#3d7331');
      px(ctx, 6, 11, '#5c9a48'); px(ctx, 5, 10, '#5c9a48'); px(ctx, 10, 12, '#5c9a48'); px(ctx, 11, 11, '#6cae54');
      rect(ctx, 6, 3, 4, 4, '#d6433a'); rect(ctx, 5, 4, 6, 2, '#c9362f'); px(ctx, 7, 2, '#ef6256'); px(ctx, 8, 2, '#ef6256');
      px(ctx, 6, 3, '#f27b6e'); px(ctx, 10, 6, '#a52622'); rect(ctx, 7, 4, 2, 2, '#2c2424'); px(ctx, 8, 4, '#f7d56b');
    },
    yellow_flower: (ctx, rng) => {
      ctx.clearRect(0, 0, 16, 16);
      linePx(ctx, 7, 7, 7, 15, '#4f8f40'); linePx(ctx, 8, 9, 8, 15, '#3e7733');
      px(ctx, 6, 12, '#66a650'); px(ctx, 5, 11, '#66a650'); px(ctx, 9, 13, '#66a650'); px(ctx, 10, 12, '#76b65f');
      rect(ctx, 6, 3, 4, 4, '#f3ce3a'); rect(ctx, 5, 4, 6, 2, '#e6bd2b'); px(ctx, 7, 2, '#ffe56c'); px(ctx, 8, 2, '#ffe56c');
      px(ctx, 6, 4, '#fff08e'); px(ctx, 9, 5, '#f7a92c'); rect(ctx, 7, 4, 2, 2, '#d88e1d');
    },
    blue_flower: (ctx, rng) => {
      ctx.clearRect(0, 0, 16, 16);
      linePx(ctx, 8, 8, 8, 15, '#4d8a3e'); linePx(ctx, 9, 10, 9, 15, '#3d7331');
      px(ctx, 6, 12, '#5c9a48'); px(ctx, 10, 13, '#5c9a48');
      rect(ctx, 7, 3, 2, 5, '#4c7de2'); rect(ctx, 5, 5, 6, 2, '#4c7de2'); px(ctx, 6, 4, '#6b9af0'); px(ctx, 10, 4, '#6b9af0'); px(ctx, 6, 7, '#3e6bc9'); px(ctx, 10, 7, '#3e6bc9'); px(ctx, 7, 2, '#7fabf5'); px(ctx, 8, 8, '#3963bd');
      px(ctx, 7, 5, '#c5dcff'); px(ctx, 8, 5, '#8fb2f4');
    },
    tall_grass: (ctx, rng) => {
      ctx.clearRect(0, 0, 16, 16);
      const blades = [[2, 15, 3, 9], [4, 15, 5, 6], [6, 15, 7, 10], [8, 15, 8, 5], [9, 15, 11, 8], [11, 15, 12, 6], [13, 15, 13, 10], [14, 15, 15, 11]];
      for (const [x0, y0, x1, y1] of blades) {
        const c = pick(rng, ['#5b9c42', '#4f8f38', '#6db052', '#457f31']);
        linePx(ctx, x0, y0, x1, y1, c);
        px(ctx, x1, y1, shade(c, 0.22)); if (x1 > 0) px(ctx, x1 - 1, y1 + 1, shade(c, -0.15));
      }
      px(ctx, 3, 12, '#7cc15e'); px(ctx, 10, 11, '#3e742c');
    },
    dead_bush: (ctx, rng) => {
      ctx.clearRect(0, 0, 16, 16);
      const c = '#7d5c3a', d = '#5c4228', l = '#96744c';
      linePx(ctx, 7, 15, 7, 9, c); linePx(ctx, 8, 15, 8, 10, d);
      linePx(ctx, 7, 10, 4, 6, c); linePx(ctx, 4, 6, 3, 3, l); linePx(ctx, 5, 8, 2, 7, d);
      linePx(ctx, 8, 11, 11, 7, c); linePx(ctx, 11, 7, 13, 4, l); linePx(ctx, 10, 9, 13, 8, d);
      linePx(ctx, 7, 9, 7, 5, c); linePx(ctx, 7, 5, 8, 3, l); linePx(ctx, 7, 7, 5, 4, d);
    },
    pumpkin_side: (ctx, rng) => {
      for (let x = 0; x < 16; x++) {
        const rib = x % 4;
        let base = rib === 1 ? '#e08b2d' : rib === 2 ? '#f09c36' : rib === 3 ? '#c97422' : '#a95d18';
        for (let y = 0; y < 16; y++) {
          let c = base;
          if (y === 0 || y === 15) c = '#9e5718';
          else if (rng() < 0.12) c = shade(base, rng() < 0.5 ? 0.1 : -0.08);
          px(ctx, x, y, c);
        }
      }
      rect(ctx, 0, 1, 16, 1, '#f6ab47');
    },
    pumpkin_top: (ctx, rng) => {
      for (let y = 0; y < 16; y++) for (let x = 0; x < 16; x++) {
        const dx = x - 7.5, dy = y - 7.5;
        const d = Math.sqrt(dx * dx + dy * dy), a = Math.atan2(dy, dx);
        let c = Math.sin(a * 8) > 0.2 ? '#e08b2d' : '#c97422';
        if (d > 7.1) c = '#9e5718';
        else if (d < 2.2) c = d < 1.2 ? '#6b7a36' : '#7f8f3f';
        if (rng() < 0.1) c = shade(c, 0.08);
        px(ctx, x, y, c);
      }
    }
  };

  const tileCanvases = {};
  function buildTileSources() {
    TILE_NAMES.forEach((name, i) => {
      const { canvas, ctx } = tempCtx();
      const rng = mulberry32(hashString(name) + 1337);
      ctx.clearRect(0, 0, 16, 16);
      PAINTERS[name](ctx, rng);
      tileCanvases[name] = canvas;
    });
  }

  // ---------- Atlas ----------
  const CELL = 64, INNER = 48, PAD = 8, GRID = 16, SIZE = CELL * GRID;
  const atlas = {
    canvas: null, texture: null, tileUV: {}, tileIndex: {}, materials: {}, flatMaterials: {}
  };

  function buildAtlas(maxAnisotropy) {
    buildTileSources();
    const c = document.createElement('canvas'); c.width = SIZE; c.height = SIZE;
    const ctx = c.getContext('2d'); ctx.imageSmoothingEnabled = false;
    ctx.clearRect(0, 0, SIZE, SIZE);
    TILE_NAMES.forEach((name, i) => {
      const col = i % GRID, row = Math.floor(i / GRID);
      const x0 = col * CELL + PAD, y0 = row * CELL + PAD;
      const src = tileCanvases[name];
      ctx.imageSmoothingEnabled = false;
      ctx.drawImage(src, 0, 0, 16, 16, x0, y0, INNER, INNER);
      // padded borders (prevents mipmap bleeding between tiles)
      ctx.drawImage(src, 0, 0, 1, 16, x0 - PAD, y0, PAD, INNER);
      ctx.drawImage(src, 15, 0, 1, 16, x0 + INNER, y0, PAD, INNER);
      ctx.drawImage(src, 0, 0, 16, 1, x0, y0 - PAD, INNER, PAD);
      ctx.drawImage(src, 0, 15, 16, 1, x0, y0 + INNER, INNER, PAD);
      ctx.drawImage(src, 0, 0, 1, 1, x0 - PAD, y0 - PAD, PAD, PAD);
      ctx.drawImage(src, 15, 0, 1, 1, x0 + INNER, y0 - PAD, PAD, PAD);
      ctx.drawImage(src, 0, 15, 1, 1, x0 - PAD, y0 + INNER, PAD, PAD);
      ctx.drawImage(src, 15, 15, 1, 1, x0 + INNER, y0 + INNER, PAD, PAD);
      atlas.tileIndex[name] = i;
      const u0 = (x0 + 0.02) / SIZE, u1 = (x0 + INNER - 0.02) / SIZE;
      const v1 = 1 - (y0 + 0.02) / SIZE, v0 = 1 - (y0 + INNER - 0.02) / SIZE;
      atlas.tileUV[name] = { u0, v0, u1, v1 };
    });
    atlas.canvas = c;
    const tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.magFilter = THREE.NearestFilter;
    tex.minFilter = THREE.NearestMipmapLinearFilter;
    tex.generateMipmaps = true;
    tex.anisotropy = maxAnisotropy || 4;
    tex.needsUpdate = true;
    atlas.texture = tex;

    // Overlay cracks
    atlas.cracks = [];
    for (let s = 0; s < 5; s++) {
      const cc = document.createElement('canvas'); cc.width = 32; cc.height = 32;
      const cx = cc.getContext('2d');
      const rng = mulberry32(9001);
      cx.strokeStyle = 'rgba(10,10,12,0.92)'; cx.lineCap = 'square';
      const branches = [];
      for (let b = 0; b < 8; b++) {
        const pts = [[16 + (rng() - 0.5) * 6, 16 + (rng() - 0.5) * 6]];
        let a = rng() * Math.PI * 2;
        for (let k = 0; k < 7; k++) {
          a += (rng() - 0.5) * 1.5;
          const p = pts[pts.length - 1];
          pts.push([p[0] + Math.cos(a) * (2.2 + rng() * 2.2), p[1] + Math.sin(a) * (2.2 + rng() * 2.2)]);
        }
        branches.push(pts);
      }
      const count = [2, 4, 5, 7, 8][s];
      for (let b = 0; b < count; b++) {
        cx.lineWidth = 0.8 + (b % 3) * 0.35;
        cx.beginPath();
        branches[b].slice(0, Math.min(branches[b].length, s === 0 ? 4 : 7)).forEach((p, i) => i ? cx.lineTo(p[0], p[1]) : cx.moveTo(p[0], p[1]));
        cx.stroke();
      }
      const ct = new THREE.CanvasTexture(cc);
      ct.magFilter = THREE.NearestFilter; ct.minFilter = THREE.LinearFilter; ct.generateMipmaps = false;
      atlas.cracks.push(ct);
    }
    return atlas;
  }

  function tileForBlock(block, face) {
    const t = block.tiles;
    if (typeof t === 'string') return t;
    if (face === 'top') return t.top || t.side || block.key;
    if (face === 'bottom') return t.bottom || t.top || t.side || block.key;
    if (face === 'front') return t.front || t.side || t.top || block.key;
    return t.side || t.top || block.key;
  }

  // Shared atlas materials for tiles (used by held cubes, mobs, etc.)
  function getTileMaterial(tile, alphaTest) {
    const key = tile + (alphaTest ? ':cut' : '');
    if (!atlas.materials[key]) {
      atlas.materials[key] = new THREE.MeshLambertMaterial({
        map: atlas.texture, alphaTest: alphaTest ? 0.5 : 0, transparent: false
      });
    }
    return atlas.materials[key];
  }

  // ---------- Isometric block icons ----------
  function drawFace(ctx, img, O, U, V, shadeAlpha, brighten) {
    ctx.save();
    ctx.beginPath();
    ctx.moveTo(O.x, O.y);
    ctx.lineTo(O.x + U.x, O.y + U.y);
    ctx.lineTo(O.x + U.x + V.x, O.y + U.y + V.y);
    ctx.lineTo(O.x + V.x, O.y + V.y);
    ctx.closePath(); ctx.clip();
    ctx.imageSmoothingEnabled = false;
    ctx.setTransform(U.x / 16, U.y / 16, V.x / 16, V.y / 16, O.x, O.y);
    ctx.drawImage(img, 0, 0, 16, 16);
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    if (shadeAlpha > 0) { ctx.fillStyle = `rgba(8,10,20,${shadeAlpha})`; ctx.fill(); }
    if (brighten > 0) { ctx.fillStyle = `rgba(255,255,255,${brighten})`; ctx.fill(); }
    ctx.restore();
  }

  function makeIsoIcon(block) {
    const c = document.createElement('canvas'); c.width = 64; c.height = 64;
    const ctx = c.getContext('2d'); ctx.imageSmoothingEnabled = false;
    const topName = tileForBlock(block, 'top');
    const sideName = tileForBlock(block, 'side');
    const frontName = (typeof block.tiles === 'object' && block.tiles.front) ? block.tiles.front : sideName;
    // soft ground shadow
    ctx.fillStyle = 'rgba(0,0,0,0.22)'; ctx.beginPath(); ctx.ellipse(32, 53, 22, 7, 0, 0, Math.PI * 2); ctx.fill();
    const T = { x: 32, y: 4 }, R = { x: 57, y: 17 }, C = { x: 32, y: 30 }, L = { x: 7, y: 17 }, BL = { x: 7, y: 46 }, BR = { x: 57, y: 46 };
    drawFace(ctx, tileCanvases[sideName], L, { x: C.x - L.x, y: C.y - L.y }, { x: BL.x - L.x, y: BL.y - L.y }, 0.2, 0);
    drawFace(ctx, tileCanvases[frontName], C, { x: R.x - C.x, y: R.y - C.y }, { x: BR.x - C.x, y: BR.y - C.y }, 0.38, 0);
    drawFace(ctx, tileCanvases[topName], T, { x: R.x - T.x, y: R.y - T.y }, { x: L.x - T.x, y: L.y - T.y }, 0, 0.06);
    // crisp edges
    ctx.strokeStyle = 'rgba(8,10,20,0.28)'; ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(T.x, T.y); ctx.lineTo(R.x, R.y); ctx.lineTo(R.x, BR.y); ctx.lineTo(C.x, BR.y + 13); ctx.lineTo(L.x, BL.y); ctx.lineTo(L.x, L.y); ctx.closePath();
    ctx.moveTo(L.x, L.y); ctx.lineTo(C.x, C.y); ctx.lineTo(R.x, R.y); ctx.moveTo(C.x, C.y); ctx.lineTo(C.x, BR.y + 13);
    ctx.stroke();
    return c;
  }

  function padIcon(src16) {
    const c = document.createElement('canvas'); c.width = 64; c.height = 64;
    const ctx = c.getContext('2d'); ctx.imageSmoothingEnabled = false;
    ctx.drawImage(src16, 0, 0, 16, 16, 5, 5, 54, 54);
    return c;
  }

  // ---------- 16px item art ----------
  function art16(fn) {
    const { canvas, ctx } = tempCtx();
    fn(ctx);
    return canvas;
  }
  function art(line, out, hi) {
    const a = hexToRgb(line), o = hexToRgb(out), h = hexToRgb(hi);
    return {
      line: rgbStr(...a), out: rgbStr(...o), hi: rgbStr(...h),
      dark: rgbStr(a[0] * 0.72, a[1] * 0.72, a[2] * 0.72),
      light: rgbStr(...h)
    };
  }
  function drawLump(ctx, cells, colors) {
    // cells list of [x,y] in 16px space for outline expansion
    const set = new Set(cells.map(c => c[0] + ',' + c[1]));
    for (const [x, y] of cells) {
      for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        const nx = x + dx, ny = y + dy;
        if (!set.has(nx + ',' + ny) && nx >= 0 && nx < 16 && ny >= 0 && ny < 16) px(ctx, nx, ny, colors.out);
      }
    }
    for (const [x, y] of cells) px(ctx, x, y, colors.line);
    for (const [x, y] of colors.hiCells || []) px(ctx, x, y, colors.hi);
    for (const [x, y] of colors.darkCells || []) px(ctx, x, y, colors.dark);
  }
  function blobCells(cx, cy, rows) {
    const cells = [];
    rows.forEach((row, j) => { for (let i = 0; i < row.length; i++) if (row[i] === 'X') cells.push([cx - Math.floor(row.length / 2) + i, cy + j - Math.floor(rows.length / 2)]); });
    return cells;
  }

  const ITEM_ART = {
    stick: () => art16(ctx => {
      linePx(ctx, 4, 14, 12, 4, '#4d331a', 2);
      linePx(ctx, 4, 13, 11, 4, '#a06f3f'); linePx(ctx, 5, 12, 10, 5, '#c7935b');
      px(ctx, 12, 3, '#d9b07b'); px(ctx, 3, 14, '#8a5c34');
    }),
    coal: () => art16(ctx => {
      const cells = blobCells(8, 8, ['..XXX..', '.XXXXX.', 'XXXXXXX', 'XXXXXXX', '.XXXXX.', '..XXX..']);
      drawLump(ctx, cells, { ...art('#24252b', '#0e0f12', '#8b8f9c'), hiCells: [[6, 5], [7, 5], [5, 6], [8, 8]], darkCells: [[10, 9], [9, 10], [10, 8], [4, 8]] });
      px(ctx, 6, 8, '#4d505c'); px(ctx, 10, 6, '#353740');
    }),
    charcoal: () => art16(ctx => {
      const cells = blobCells(8, 8, ['..XXX..', '.XXXXX.', 'XXXXXXX', 'XXXXXXX', '.XXXXX.', '..XXX..']);
      drawLump(ctx, cells, { ...art('#3d2f26', '#1b1310', '#8a7563'), hiCells: [[6, 5], [7, 5], [6, 6], [9, 8]], darkCells: [[10, 9], [9, 10], [4, 8]] });
      px(ctx, 7, 10, '#56443a');
    }),
    raw_iron: () => art16(ctx => {
      const cells = blobCells(8, 8, ['..XXX..', '.XXXXX.', 'XXXXXXX', 'XXXXXXX', '.XXXXX.', '..XXX..']);
      drawLump(ctx, cells, { ...art('#c99569', '#6e4c35', '#f4d2ae'), hiCells: [[6, 5], [7, 5], [6, 6], [8, 7]], darkCells: [[10, 9], [9, 10], [5, 9], [10, 8]] });
      px(ctx, 9, 6, '#e3b487'); px(ctx, 5, 7, '#dcab7c');
    }),
    raw_gold: () => art16(ctx => {
      const cells = blobCells(8, 8, ['..XXX..', '.XXXXX.', 'XXXXXXX', 'XXXXXXX', '.XXXXX.', '..XXX..']);
      drawLump(ctx, cells, { ...art('#f0c63b', '#8a6219', '#fff3a6'), hiCells: [[6, 5], [7, 5], [6, 6], [8, 7]], darkCells: [[10, 9], [9, 10], [5, 9], [10, 8]] });
      px(ctx, 9, 6, '#ffe676'); px(ctx, 5, 7, '#ffd95a');
    }),
    iron_ingot: () => art16(ctx => {
      rect(ctx, 3, 6, 10, 5, '#7a808a'); rect(ctx, 4, 5, 8, 1, '#aab0ba'); rect(ctx, 4, 7, 8, 3, '#d6dae0'); rect(ctx, 5, 7, 6, 1, '#f2f4f7');
      rect(ctx, 4, 10, 8, 1, '#a1a8b2'); rect(ctx, 3, 9, 1, 2, '#8e959f'); px(ctx, 12, 9, '#9aa1ab');
      px(ctx, 4, 4, '#5e6570'); rect(ctx, 4, 4, 8, 1, '#5e6570'); // outline top
      px(ctx, 13, 6, '#8b919b'); px(ctx, 13, 7, '#a1a8b2'); px(ctx, 13, 8, '#8b919b');
      rect(ctx, 3, 11, 10, 1, '#4d535d'); rect(ctx, 2, 7, 1, 4, '#4d535d');
    }),
    gold_ingot: () => art16(ctx => {
      rect(ctx, 3, 6, 10, 5, '#c99822'); rect(ctx, 4, 5, 8, 1, '#ffe36a'); rect(ctx, 4, 7, 8, 3, '#f5ca39'); rect(ctx, 5, 7, 6, 1, '#fff6b0');
      rect(ctx, 4, 10, 8, 1, '#e3b22a'); rect(ctx, 4, 4, 8, 1, '#7c5a12'); rect(ctx, 3, 11, 10, 1, '#6e4f10'); rect(ctx, 2, 7, 1, 4, '#7c5a12'); rect(ctx, 13, 6, 1, 5, '#8a6518');
      px(ctx, 11, 10, '#b8871c'); px(ctx, 5, 10, '#b8871c');
    }),
    diamond: () => art16(ctx => {
      rect(ctx, 5, 3, 6, 1, '#71e4e6'); rect(ctx, 4, 4, 8, 1, '#3ab6c8'); rect(ctx, 3, 5, 10, 4, '#4ed4da'); rect(ctx, 4, 9, 8, 2, '#37b7c9'); rect(ctx, 5, 11, 6, 1, '#2b9cb4'); rect(ctx, 7, 12, 2, 1, '#227f9c');
      rect(ctx, 6, 5, 3, 2, '#c6fffb'); rect(ctx, 5, 6, 2, 2, '#8ef2ef'); px(ctx, 10, 5, '#a4f8f4'); px(ctx, 9, 9, '#2b99b6'); px(ctx, 5, 9, '#2b99b6');
      px(ctx, 7, 2, '#d8fffd'); px(ctx, 4, 4, '#1c7e99'); px(ctx, 11, 4, '#1c7e99'); px(ctx, 3, 5, '#1c7e99'); px(ctx, 12, 5, '#1c7e99'); px(ctx, 2, 7, '#1c7e99'); px(ctx, 13, 7, '#1c7e99'); px(ctx, 3, 9, '#1c7e99'); px(ctx, 12, 9, '#1c7e99'); rect(ctx, 5, 12, 6, 1, '#1c7e99');
    }),
    apple: () => art16(ctx => {
      const cells = blobCells(8, 9, ['..XXXXX..', '.XXXXXXX.', 'XXXXXXXXX', 'XXXXXXXXX', 'XXXXXXXXX', '.XXXXXXX.', '..XXXXX..']);
      drawLump(ctx, cells, { ...art('#d83a30', '#5e1414', '#ff7c6b'), hiCells: [[5, 6], [6, 6], [5, 7], [7, 7]], darkCells: [[11, 9], [10, 10], [11, 10], [9, 12], [7, 12], [6, 11]] });
      rect(ctx, 8, 3, 1, 2, '#5a3a1e'); px(ctx, 9, 2, '#4a8a36'); px(ctx, 10, 2, '#6cae52'); px(ctx, 11, 3, '#4a8a36'); px(ctx, 10, 3, '#7cbd5e'); px(ctx, 9, 3, '#3c742c');
      px(ctx, 6, 9, '#b22a26'); px(ctx, 10, 7, '#ef5a4b');
    }),
    wheat: () => art16(ctx => {
      const gold = '#dcb44a', hi = '#f5dc7a', dk = '#a77e28';
      for (const [x, top] of [[4, 5], [7, 3], [10, 4], [12, 6]]) {
        linePx(ctx, x + 1, 14, x, top, dk);
        for (let y = top; y < 11; y += 2) { px(ctx, x - 1, y + 1, gold); px(ctx, x + 1, y + 1, gold); px(ctx, x, y, hi); px(ctx, x, y + 1, gold); }
      }
      rect(ctx, 5, 11, 6, 2, '#966a2c'); rect(ctx, 6, 11, 4, 1, '#c8963e'); px(ctx, 3, 14, '#8a5e26'); px(ctx, 4, 14, '#b88a36');
    }),
    bread: () => art16(ctx => {
      const cells = blobCells(8, 8, ['...XXXX...', '.XXXXXXXX.', 'XXXXXXXXXX', 'XXXXXXXXXX', 'XXXXXXXXXX', '.XXXXXXXX.', '..XXXXXX..']);
      drawLump(ctx, cells, { ...art('#cf9140', '#6e431b', '#f5c46a'), hiCells: [[5, 6], [6, 5], [7, 5], [8, 5], [4, 7]], darkCells: [[11, 9], [10, 10], [9, 11], [5, 10], [11, 8]] });
      px(ctx, 6, 7, '#f9d98f'); px(ctx, 9, 8, '#edd08a'); px(ctx, 5, 9, '#a66a28'); px(ctx, 8, 10, '#b3742b'); px(ctx, 11, 7, '#b3742b');
      px(ctx, 6, 5, '#ffe6a8'); px(ctx, 10, 5, '#e3a84c');
    }),
    raw_meat: () => art16(ctx => {
      const cells = blobCells(8, 8, ['.XXXXX...', 'XXXXXXX..', 'XXXXXXXX.', 'XXXXXXXXX', '.XXXXXXXX', '..XXXXXX.', '...XXXX..']);
      drawLump(ctx, cells, { ...art('#dc6464', '#6f2626', '#ffb3a3'), hiCells: [[5, 6], [6, 5], [7, 5]], darkCells: [[10, 9], [11, 8], [10, 10], [8, 11]] });
      rect(ctx, 3, 8, 2, 2, '#f6eadb'); px(ctx, 4, 7, '#f6eadb'); px(ctx, 6, 6, '#ffd5c9'); px(ctx, 8, 8, '#f09a92'); px(ctx, 7, 9, '#b94a4a');
    }),
    cooked_meat: () => art16(ctx => {
      const cells = blobCells(8, 8, ['.XXXXX...', 'XXXXXXX..', 'XXXXXXXX.', 'XXXXXXXXX', '.XXXXXXXX', '..XXXXXX.', '...XXXX..']);
      drawLump(ctx, cells, { ...art('#a86032', '#46230f', '#df9a5e'), hiCells: [[5, 6], [6, 5], [7, 5]], darkCells: [[10, 9], [11, 8], [10, 10], [8, 11]] });
      linePx(ctx, 6, 7, 8, 6, '#5a2f16'); linePx(ctx, 8, 9, 10, 8, '#5a2f16'); linePx(ctx, 5, 9, 7, 10, '#6a3a1c'); linePx(ctx, 9, 6, 10, 5, '#e7b078');
      rect(ctx, 3, 8, 2, 2, '#ead7bd'); px(ctx, 4, 7, '#ead7bd');
    }),
    rotten_flesh: () => art16(ctx => {
      const cells = blobCells(8, 8, ['..XXXX...', '.XXXXXX..', 'XXXXXXXX.', 'XXXXXXXXX', '.XXXXXXX.', '..XXXXX..', '...XXX...']);
      drawLump(ctx, cells, { ...art('#7b8f45', '#313d1c', '#b7c97b'), hiCells: [[5, 6], [6, 5], [8, 8]], darkCells: [[10, 9], [11, 8], [8, 11], [6, 10]] });
      px(ctx, 6, 8, '#586e2f'); px(ctx, 9, 7, '#586e2f'); px(ctx, 10, 9, '#9caf63'); px(ctx, 7, 10, '#4f5f2a');
    })
  };

  function drawToolIcon(ctx, kind, tierColor) {
    const woodD = '#4e341b', wood = '#8b603a', woodL = '#b28352';
    const tc = hexToRgb(tierColor);
    const tcL = rgbStr(tc[0] + (255 - tc[0]) * 0.42, tc[1] + (255 - tc[1]) * 0.42, tc[2] + (255 - tc[2]) * 0.42);
    const tcD = rgbStr(tc[0] * 0.6, tc[1] * 0.6, tc[2] * 0.6);
    const tcM = tierColor;
    // diagonal handle with dark outline + highlight
    linePx(ctx, 2, 14, 9, 7, woodD, 3);
    linePx(ctx, 3, 13, 9, 7, wood, 2);
    linePx(ctx, 4, 12, 9, 7, woodL, 1);
    if (kind === 'pickaxe') {
      // curved pick head
      const pts = [[5, 4], [6, 3], [7, 3], [8, 2], [9, 2], [10, 2], [11, 2], [12, 3], [13, 4], [14, 5], [14, 6], [14, 7], [14, 8], [13, 9]];
      for (const [x, y] of pts) { px(ctx, x, y + 1, tcD); px(ctx, x + 1, y, tcD); px(ctx, x, y + 2, tcD); }
      for (const [x, y] of pts) { rect(ctx, x, y, 2, 2, tcM); }
      px(ctx, 6, 3, tcL); px(ctx, 7, 3, tcL); px(ctx, 8, 2, tcL); px(ctx, 9, 2, tcL); px(ctx, 10, 2, tcL); px(ctx, 11, 2, tcL); px(ctx, 12, 3, tcL);
      px(ctx, 13, 5, tcL); px(ctx, 14, 6, tcL);
      linePx(ctx, 13, 8, 13, 10, woodL); // binding near handle top
      px(ctx, 10, 6, '#5e4428'); px(ctx, 11, 7, '#5e4428');
    } else if (kind === 'axe') {
      // wedge head on the top-right
      rect(ctx, 8, 2, 3, 2, tcD); rect(ctx, 11, 2, 2, 2, tcD); rect(ctx, 7, 4, 2, 4, tcD); rect(ctx, 9, 4, 4, 4, tcD); rect(ctx, 10, 8, 3, 2, tcD);
      rect(ctx, 8, 3, 3, 2, tcM); rect(ctx, 11, 3, 2, 2, tcM); rect(ctx, 8, 5, 4, 3, tcM); rect(ctx, 10, 8, 3, 1, tcM);
      px(ctx, 8, 3, tcL); px(ctx, 9, 3, tcL); px(ctx, 8, 4, tcL); px(ctx, 11, 3, tcL); rect(ctx, 12, 4, 1, 3, tcL); px(ctx, 11, 7, tcD); px(ctx, 10, 4, tcL);
      linePx(ctx, 9, 7, 11, 9, woodD, 2); px(ctx, 9, 7, '#d8b27f');
    } else if (kind === 'shovel') {
      rect(ctx, 9, 6, 2, 2, woodD); px(ctx, 9, 6, woodL);
      // spade head
      rect(ctx, 11, 1, 3, 2, tcD); rect(ctx, 10, 3, 5, 3, tcD); rect(ctx, 11, 6, 3, 2, tcD); rect(ctx, 12, 8, 1, 1, tcD);
      rect(ctx, 11, 2, 3, 2, tcM); rect(ctx, 11, 4, 4, 2, tcM); rect(ctx, 12, 6, 2, 2, tcM);
      rect(ctx, 11, 2, 2, 1, tcL); px(ctx, 12, 3, tcL); px(ctx, 13, 4, tcL); px(ctx, 12, 4, tcL);
      px(ctx, 12, 8, tcD); px(ctx, 14, 7, tcD);
    } else if (kind === 'sword') {
      // blade diagonal
      linePx(ctx, 6, 9, 13, 2, tcD, 3);
      linePx(ctx, 6, 8, 12, 2, tcM, 2);
      linePx(ctx, 6, 8, 11, 3, tcL, 1);
      px(ctx, 14, 1, tcL); px(ctx, 13, 1, tcM); px(ctx, 14, 2, tcM); px(ctx, 13, 2, tcL);
      // guard & pommel
      linePx(ctx, 4, 8, 8, 12, tcD, 3); linePx(ctx, 5, 9, 8, 12, tcM, 1);
      linePx(ctx, 2, 12, 5, 15, '#3b2817', 2); px(ctx, 3, 13, woodL);
      px(ctx, 1, 15, '#8b603a'); px(ctx, 2, 14, wood);
      px(ctx, 6, 6, '#ffffff'); px(ctx, 9, 4, tcL);
    }
  }

  const iconCache = {};
  function tileCanvasSource(name) {
    if (!tileCanvases[name]) {
      // Fallback for tile not built yet
      buildTileSources();
    }
    return tileCanvases[name];
  }

  function buildIcon(itemId) {
    const it = VH.ITEMS[itemId];
    if (!it) return document.createElement('canvas');
    let canvas;
    if (it.place && VH.BLOCKS[it.place]) {
      const block = VH.BLOCKS[it.place];
      if (block.render === 'cross') {
        canvas = padIcon(tileCanvasSource(tileForBlock(block, 'side')));
      } else {
        canvas = makeIsoIcon(block);
      }
    } else if (it.tool) {
      const src = art16(ctx => drawToolIcon(ctx, it.tool.kind, it.tool.color));
      canvas = padIcon(src);
    } else {
      const painter = ITEM_ART[itemId];
      if (painter) canvas = padIcon(painter());
      else {
        const c = document.createElement('canvas'); c.width = 64; c.height = 64;
        const x = c.getContext('2d'); x.fillStyle = '#f0f'; x.fillRect(16, 16, 32, 32); canvas = c;
      }
    }
    return canvas;
  }

  VH.Textures = {
    atlas, tileCanvases, buildAtlas, tileForBlock, getTileMaterial, TILE_NAMES,
    tileCanvasSource,
    icon(itemId) {
      if (!iconCache[itemId]) iconCache[itemId] = buildIcon(itemId).toDataURL('image/png');
      return iconCache[itemId];
    },
    iconCanvas(itemId) {
      if (!iconCache['canvas:' + itemId]) iconCache['canvas:' + itemId] = buildIcon(itemId);
      return iconCache['canvas:' + itemId];
    }
  };
})();
