// Topographic map rendering: baked biome map image, live expedition map, minimap and compass strip.
import * as THREE from 'three';
import {
  WORLD, GARAGES, FUEL_STATIONS, MISSION_BOARDS, EXPLORATION_POINTS, RECOVERY_VEHICLES, HUBS,
} from '../data/worldLayout.js';
import { clamp, lerp } from '../core/MathUtils.js';

const MAP_SIZE = 1024;

export class MapPanel {
  constructor(terrain) {
    this.terrain = terrain;
    this.baseMap = null;
    this.basePixels = 384;
    this._tmpColor = new THREE.Color();
    this._buildBaseMap();
  }

  _buildBaseMap() {
    const S = this.basePixels, half = WORLD.half, size = WORLD.size, N = this.terrain.n;
    const c = document.createElement('canvas'); c.width = c.height = S;
    const ctx = c.getContext('2d');
    const img = ctx.createImageData(S, S);
    const data = img.data;
    const temp = this._tmpColor;
    const WATER = WORLD.waterLevel;
    const col = { r: 0, g: 0, b: 0 };
    for (let iz = 0; iz < S; iz++) {
      const z = -half + (iz + 0.5) / S * size;
      for (let ix = 0; ix < S; ix++) {
        const x = -half + (ix + 0.5) / S * size;
        const h = this.terrain.heightAt(x, z);
        let r, g, b;
        if (h < WATER - 0.04) {
          const depth = clamp((WATER - h) / 4.2, 0, 1);
          r = lerp(0.16, 0.055, depth); g = lerp(0.40, 0.17, depth); b = lerp(0.46, 0.24, depth);
        } else {
          this.terrain.colorAt(x, z, temp);
          // Hillshade from north-west.
          const dx = this.terrain.heightAt(x + 8, z) - h;
          const dz = this.terrain.heightAt(x, z + 8) - h;
          const shade = clamp(1.0 + (dx + dz) * 0.035, 0.7, 1.3);
          r = Math.pow(clamp(temp.r * shade * 1.08, 0, 1), 1 / 2.2);
          g = Math.pow(clamp(temp.g * shade * 1.08, 0, 1), 1 / 2.2);
          b = Math.pow(clamp(temp.b * shade * 1.08, 0, 1), 1 / 2.2);
          // Height contour tint every ~20m for elevation readability.
          const band = Math.abs(((h + 100) % 20) - 10) / 10;
          if (band > 0.93) { r *= 0.82; g *= 0.82; b *= 0.82; }
        }
        const i = (iz * S + ix) * 4;
        data[i] = clamp(r * 255, 0, 255); data[i + 1] = clamp(g * 255, 0, 255); data[i + 2] = clamp(b * 255, 0, 255); data[i + 3] = 255;
      }
    }
    ctx.putImageData(img, 0, 0);
    // Upscale to map resolution with smoothing.
    const full = document.createElement('canvas'); full.width = full.height = MAP_SIZE;
    const fctx = full.getContext('2d');
    fctx.imageSmoothingEnabled = true; fctx.imageSmoothingQuality = 'high';
    fctx.drawImage(c, 0, 0, MAP_SIZE, MAP_SIZE);
    // Diagonal hatch shading for steep contrast + vignette frame.
    const grd = fctx.createLinearGradient(0, 0, MAP_SIZE, MAP_SIZE);
    grd.addColorStop(0, 'rgba(255,255,255,0.025)'); grd.addColorStop(1, 'rgba(0,0,0,0.08)');
    fctx.fillStyle = grd; fctx.fillRect(0, 0, MAP_SIZE, MAP_SIZE);

    // Roads & trails overlay.
    const sc = MAP_SIZE / size;
    const toPx = (x) => (x + half) * sc;
    const style = {
      asphalt: { color: '#484c4f', width: 5.2, line: '#d9d1bf', dash: [12, 10] },
      gravel: { color: '#b9a686', width: 4.2, dash: null },
      dirt: { color: '#b78d61', width: 3.4, dash: [9, 4] },
      mud: { color: '#6f4f33', width: 4.2, dash: [6, 4] },
      rock: { color: '#9e978a', width: 3.0, dash: [2, 3] },
      extreme: { color: '#9d7a50', width: 3.6, dash: [7, 3] },
    };
    fctx.lineJoin = 'round'; fctx.lineCap = 'round';
    for (const route of this.terrain.routes) {
      const st = style[route.kind] || style.gravel;
      const pts = route.samples;
      // Dark casing.
      fctx.beginPath();
      for (let i = 0; i < pts.length; i++) { const px = toPx(pts[i].x), py = toPx(pts[i].z); if (i === 0) fctx.moveTo(px, py); else fctx.lineTo(px, py); }
      fctx.strokeStyle = 'rgba(12,16,18,0.55)'; fctx.lineWidth = Math.max(2, st.width) + 2.4; fctx.setLineDash([]); fctx.stroke();
      fctx.strokeStyle = st.color; fctx.lineWidth = Math.max(1.8, st.width); fctx.setLineDash(st.dash || []); fctx.stroke();
      fctx.setLineDash([]);
      if (st.line) {
        fctx.beginPath();
        for (let i = 0; i < pts.length; i++) { const px = toPx(pts[i].x), py = toPx(pts[i].z); if (i === 0) fctx.moveTo(px, py); else fctx.lineTo(px, py); }
        fctx.strokeStyle = st.line; fctx.lineWidth = 1.1; fctx.setLineDash([7, 11]); fctx.stroke(); fctx.setLineDash([]);
      }
      // Bridge spans highlighted.
      for (let i = 0; i < pts.length; i++) {
        if (!pts[i].isBridge) continue;
        const px = toPx(pts[i].x), py = toPx(pts[i].z);
        fctx.fillStyle = '#e7dfcd'; fctx.fillRect(px - 2.5, py - 2.5, 5, 5);
      }
    }
    // Faint labels for major regions.
    fctx.font = '600 15px "Arial Narrow", Arial, sans-serif';
    fctx.textAlign = 'center';
    const labels = [['FROSTPEAK RANGE', 40, 140], ['WHISPERWOOD', 320, 420], ['RUSTWORKS FLATS', 290, 700], ['PINEWOOD VALLEY', 390, 1020 - 380], ['RED MESA DESERT', 740, 760], ['BLACKWATER SWAMP', 565, 930], ['GRANITE PASS', 690, 575]];
    for (const [t, x, y] of labels) {
      fctx.fillStyle = 'rgba(8,12,14,0.5)'; fctx.fillText(t, x + 1, y + 1);
      fctx.fillStyle = 'rgba(244,238,224,0.52)'; fctx.fillText(t, x, y);
    }
    // Compass rose.
    fctx.save();
    fctx.translate(MAP_SIZE - 70, 70);
    fctx.strokeStyle = 'rgba(255,255,255,0.3)'; fctx.fillStyle = 'rgba(255,255,255,0.65)';
    fctx.lineWidth = 1.4; fctx.beginPath(); fctx.arc(0, 0, 26, 0, 6.283); fctx.stroke();
    fctx.beginPath(); fctx.moveTo(0, -22); fctx.lineTo(7, 0); fctx.lineTo(0, 22); fctx.lineTo(-7, 0); fctx.closePath(); fctx.fill();
    fctx.fillStyle = '#f2ab3c'; fctx.beginPath(); fctx.moveTo(0, -22); fctx.lineTo(7, 0); fctx.lineTo(-7, 0); fctx.closePath(); fctx.fill();
    fctx.fillStyle = '#f6edd8'; fctx.font = '700 15px Arial'; fctx.textAlign = 'center'; fctx.fillText('N', 0, -32);
    fctx.restore();
    this.baseMap = full;
  }

  _icon(ctx, x, y, kind, size = 13, color = null) {
    ctx.save();
    ctx.translate(x, y);
    ctx.lineWidth = 2;
    ctx.strokeStyle = 'rgba(7,11,13,0.9)';
    const s = size;
    if (kind === 'garage') {
      ctx.fillStyle = color || '#f2ab3c';
      ctx.beginPath(); ctx.roundRect(-s, -s, s * 2, s * 2, 4); ctx.fill(); ctx.stroke();
      ctx.fillStyle = '#1a1408'; ctx.font = `700 ${s * 1.25}px Arial`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText('G', 0, 1);
    } else if (kind === 'fuel') {
      ctx.fillStyle = color || '#ff7658';
      ctx.beginPath(); ctx.arc(0, 0, s, 0, 6.283); ctx.fill(); ctx.stroke();
      ctx.fillStyle = '#1c0d09'; ctx.font = `700 ${s * 1.25}px Arial`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText('F', 0, 1);
    } else if (kind === 'camp') {
      ctx.fillStyle = color || '#73d493';
      ctx.beginPath(); ctx.moveTo(0, -s * 1.15); ctx.lineTo(s * 1.1, s * 0.85); ctx.lineTo(-s * 1.1, s * 0.85); ctx.closePath(); ctx.fill(); ctx.stroke();
      ctx.fillStyle = '#0c1a11'; ctx.fillRect(-s * 0.28, s * 0.1, s * 0.56, s * 0.75);
    } else if (kind === 'board') {
      ctx.fillStyle = color || '#d3b179';
      ctx.beginPath(); ctx.roundRect(-s * 0.85, -s * 0.95, s * 1.7, s * 1.9, 2); ctx.fill(); ctx.stroke();
      ctx.fillStyle = '#241b10'; ctx.font = `700 ${s * 1.35}px Arial`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText('!', 0, 1);
    } else if (kind === 'discovery' || kind === 'undiscovered') {
      const disc = kind === 'discovery';
      ctx.fillStyle = disc ? (color || '#65d3e5') : 'rgba(20,29,33,0.88)';
      ctx.beginPath(); ctx.moveTo(0, -s); ctx.lineTo(s * 0.86, 0); ctx.lineTo(0, s); ctx.lineTo(-s * 0.86, 0); ctx.closePath(); ctx.fill(); ctx.stroke();
      if (disc) { ctx.strokeStyle = '#09222a'; ctx.lineWidth = 2.2; ctx.beginPath(); ctx.moveTo(-s * 0.35, 0); ctx.lineTo(-s * 0.05, s * 0.34); ctx.lineTo(s * 0.4, -s * 0.32); ctx.stroke(); }
      else { ctx.fillStyle = '#d3dde0'; ctx.font = `700 ${s * 1.15}px Arial`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText('?', 0, 1); }
    } else if (kind === 'mission') {
      ctx.fillStyle = color || '#ffd15c';
      ctx.beginPath(); ctx.moveTo(0, -s * 1.15); ctx.lineTo(s, 0); ctx.lineTo(0, s * 1.15); ctx.lineTo(-s, 0); ctx.closePath(); ctx.fill();
      ctx.strokeStyle = '#fff7dd'; ctx.stroke();
    } else if (kind === 'waypoint') {
      ctx.fillStyle = color || '#8be29c';
      ctx.beginPath(); ctx.moveTo(0, -s); ctx.lineTo(s * 0.85, 0); ctx.lineTo(0, s); ctx.lineTo(-s * 0.85, 0); ctx.closePath(); ctx.fill(); ctx.stroke();
      ctx.fillStyle = '#f1fff2'; ctx.beginPath(); ctx.arc(0, 0, s * 0.25, 0, 6.283); ctx.fill();
    } else if (kind === 'recovery') {
      ctx.fillStyle = color || '#ff9f55';
      ctx.beginPath(); ctx.roundRect(-s, -s * 0.72, s * 2, s * 1.44, 3); ctx.fill(); ctx.stroke();
      ctx.fillStyle = '#1d1006'; ctx.font = `700 ${s * 1.05}px Arial`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText('R', 0, 1);
    } else if (kind === 'truck') {
      ctx.fillStyle = color || '#e8ecea';
      ctx.beginPath(); ctx.roundRect(-s * 0.95, -s * 0.7, s * 1.9, s * 1.4, 3); ctx.fill(); ctx.stroke();
      ctx.fillStyle = '#20262a'; ctx.font = `700 ${s * 0.95}px Arial`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText('T', 0, 1);
    }
    ctx.restore();
  }

  _arrow(ctx, x, y, yaw, size = 9, rotationOffset = Math.PI) {
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(rotationOffset - yaw); // default arrow points up (north); yaw=PI -> north
    ctx.beginPath(); ctx.moveTo(0, -size * 1.25); ctx.lineTo(size * 0.8, size * 0.95); ctx.lineTo(0, size * 0.45); ctx.lineTo(-size * 0.8, size * 0.95); ctx.closePath();
    ctx.fillStyle = '#fff7e4'; ctx.fill();
    ctx.lineWidth = 2.2; ctx.strokeStyle = '#f2ab3c'; ctx.stroke();
    ctx.restore();
  }

  _clampLabel(ctx, text, x, y, align = 'center') {
    ctx.font = '600 11px "Arial Narrow", Arial, sans-serif';
    ctx.textAlign = align; ctx.textBaseline = 'middle';
    const w = ctx.measureText(text).width;
    let lx = x;
    if (align === 'center') lx = clamp(x, w / 2 + 6, MAP_SIZE - w / 2 - 6);
    ctx.fillStyle = 'rgba(5,9,11,0.72)';
    const bx = align === 'left' ? lx - 3 : align === 'right' ? lx - w - 3 : lx - w / 2 - 3;
    ctx.fillRect(bx, y - 7, w + 6, 14);
    ctx.fillStyle = '#f0e9d9'; ctx.fillText(text, lx, y);
  }

  /** Draw the full interactive map onto the canvas (logical 1100x1100). */
  drawMap(canvas, state) {
    const ctx = canvas.getContext('2d');
    const W = canvas.width, H = canvas.height;
    const halfSpan = WORLD.half / state.zoom;
    const cx = clamp(state.centerX, -WORLD.half + halfSpan, WORLD.half - halfSpan);
    const cz = clamp(state.centerZ, -WORLD.half + halfSpan, WORLD.half - halfSpan);
    const scale = (W / 2) / halfSpan;
    const sx = (x) => W / 2 + (x - cx) * scale;
    const sy = (z) => H / 2 + (z - cz) * scale;
    ctx.clearRect(0, 0, W, H);
    ctx.fillStyle = '#071014'; ctx.fillRect(0, 0, W, H);
    ctx.imageSmoothingEnabled = true; ctx.imageSmoothingQuality = 'high';
    const bx = sx(-WORLD.half), by = sy(-WORLD.half), bs = WORLD.size * scale;
    ctx.drawImage(this.baseMap, bx, by, bs, bs);
    // Slight map vignette frame.
    ctx.strokeStyle = 'rgba(255,255,255,0.12)'; ctx.lineWidth = 2; ctx.strokeRect(1, 1, W - 2, H - 2);

    // Route to active checkpoint + custom waypoint.
    const player = state.player;
    if (state.activeCp) {
      const cp = state.activeCp;
      ctx.save();
      ctx.setLineDash([10, 8]); ctx.lineWidth = 2.6; ctx.strokeStyle = cp.color || '#ffd15c';
      ctx.beginPath(); ctx.moveTo(sx(player.x), sy(player.z));
      const mx = (player.x + cp.x) / 2 + (cp.z - player.z) * 0.08, mz = (player.z + cp.z) / 2 - (cp.x - player.x) * 0.08;
      ctx.quadraticCurveTo(sx(mx), sy(mz), sx(cp.x), sy(cp.z)); ctx.stroke(); ctx.restore();
    }
    if (state.waypoint) {
      const w = state.waypoint;
      ctx.save(); ctx.setLineDash([3, 7]); ctx.lineWidth = 2; ctx.strokeStyle = 'rgba(139,226,156,0.85)';
      ctx.beginPath(); ctx.moveTo(sx(player.x), sy(player.z)); ctx.lineTo(sx(w.x), sy(w.z)); ctx.stroke(); ctx.restore();
    }

    // Points of interest.
    const zoom = state.zoom;
    const isVisible = (x, z) => x > cx - halfSpan && x < cx + halfSpan && z > cz - halfSpan && z < cz + halfSpan;
    for (const g of GARAGES) {
      if (!isVisible(g.x, g.z)) continue;
      const owned = state.garagesOwned?.includes(g.id);
      this._icon(ctx, sx(g.x), sy(g.z), 'garage', 10, owned ? '#f2ab3c' : '#8a8f91');
      if (zoom >= 1.25) this._clampLabel(ctx, g.name + (owned ? '' : ' (locked)'), sx(g.x), sy(g.z) + 22);
    }
    for (const f of FUEL_STATIONS) {
      if (!isVisible(f.x, f.z)) continue;
      const active = !f.requires || state.garagesOwned?.includes(f.requires);
      this._icon(ctx, sx(f.x), sy(f.z), 'fuel', 9, active ? '#ff7658' : '#7b8183');
      if (zoom >= 1.7) this._clampLabel(ctx, f.name, sx(f.x), sy(f.z) + 20);
    }
    for (const c of (state.camps || [])) {
      if (!isVisible(c.x, c.z)) continue;
      this._icon(ctx, sx(c.x), sy(c.z), 'camp', 9);
      if (zoom >= 1.35) this._clampLabel(ctx, c.name, sx(c.x), sy(c.z) + 20);
    }
    for (const b of MISSION_BOARDS) {
      if (!isVisible(b.x, b.z)) continue;
      this._icon(ctx, sx(b.x) + 24 / zoom * 1.4, sy(b.z) - 16 / zoom * 1.4, 'board', 8);
    }
    for (const ep of EXPLORATION_POINTS) {
      if (!isVisible(ep.x, ep.z)) continue;
      const disc = state.discovered?.has(ep.id);
      this._icon(ctx, sx(ep.x), sy(ep.z), disc ? 'discovery' : 'undiscovered', disc ? 9 : 8.5);
      if (zoom >= 1.8 || (disc && state.hoverEp === ep.id)) this._clampLabel(ctx, disc ? ep.name : 'Undiscovered', sx(ep.x), sy(ep.z) - 19);
    }
    for (const v of (state.dynamicVehicles || [])) {
      if (v.recovered || !isVisible(v.x, v.z)) continue;
      this._icon(ctx, sx(v.x), sy(v.z), 'recovery', 8.5);
      if (zoom >= 1.6) this._clampLabel(ctx, v.name, sx(v.x), sy(v.z) - 19);
    }
    if (state.activeCp) {
      const cp = state.activeCp;
      const x = sx(cp.x), y = sy(cp.z);
      ctx.save();
      const t = performance.now() * 0.001;
      const rr = 13 + Math.sin(t * 3) * 3;
      ctx.strokeStyle = cp.color || '#ffd15c'; ctx.lineWidth = 2.5; ctx.beginPath(); ctx.arc(x, y, rr, 0, 6.283); ctx.stroke();
      ctx.globalAlpha = 0.25; ctx.fillStyle = cp.color || '#ffd15c'; ctx.beginPath(); ctx.arc(x, y, rr, 0, 6.283); ctx.fill(); ctx.globalAlpha = 1;
      ctx.restore();
      this._icon(ctx, x, y, 'mission', 10, cp.color || '#ffd15c');
      this._clampLabel(ctx, cp.label || 'Checkpoint', x, y - 26);
    }
    if (state.waypoint) {
      const w = state.waypoint;
      this._icon(ctx, sx(w.x), sy(w.z), 'waypoint', 9, '#8be29c');
      this._clampLabel(ctx, w.label || 'Waypoint', sx(w.x), sy(w.z) - 22);
    }
    // Player marker.
    const px = sx(player.x), py = sy(player.z);
    ctx.save();
    ctx.strokeStyle = 'rgba(255,255,255,0.35)'; ctx.lineWidth = 1.5; ctx.beginPath(); ctx.arc(px, py, 22, 0, 6.283); ctx.stroke();
    ctx.fillStyle = 'rgba(255,255,255,0.08)'; ctx.beginPath(); ctx.arc(px, py, 22, 0, 6.283); ctx.fill();
    ctx.restore();
    this._arrow(ctx, px, py, player.yaw, 12);
    // Cursor reticle.
    if (state.cursorX !== undefined) {
      const mx = W / 2 + (state.cursorX - cx) * scale, my = H / 2 + (state.cursorZ - cz) * scale;
      ctx.strokeStyle = 'rgba(255,255,255,0.5)'; ctx.lineWidth = 1.2;
      ctx.beginPath(); ctx.moveTo(mx - 9, my); ctx.lineTo(mx + 9, my); ctx.moveTo(mx, my - 9); ctx.lineTo(mx, my + 9); ctx.stroke();
    }
    // Pass back resolved transform for hit-testing.
    state._resolved = { cx, cz, halfSpan, scale };
  }

  /** Draw the circular minimap into the 440x440 canvas. */
  drawMinimap(canvas, state) {
    const ctx = canvas.getContext('2d');
    const S = canvas.width, c = S / 2, R = c - 4;
    const px = state.x, pz = state.z, yaw = state.yaw;
    const radiusMeters = state.range || 250;
    const scale = R / radiusMeters;
    ctx.clearRect(0, 0, S, S);
    ctx.save();
    ctx.beginPath(); ctx.arc(c, c, R, 0, 6.283); ctx.clip();
    ctx.fillStyle = '#0b1519'; ctx.fillRect(0, 0, S, S);
    const w2s = (wx, wz) => [c + (wx - px) * scale, c + (wz - pz) * scale];
    const topLeft = w2s(-WORLD.half, -WORLD.half);
    ctx.imageSmoothingEnabled = true;
    ctx.drawImage(this.baseMap, topLeft[0], topLeft[1], WORLD.size * scale, WORLD.size * scale);
    // Icons.
    const drawAt = (wx, wz, kind, size, color, clampToEdge = false, label = null) => {
      let [x, y] = w2s(wx, wz);
      const dx = x - c, dy = y - c; const d = Math.hypot(dx, dy);
      if (d > R - 15) {
        if (!clampToEdge) return;
        x = c + dx / d * (R - 15); y = c + dy / d * (R - 15);
      }
      if (kind === 'missionEdge') {
        ctx.save(); ctx.translate(x, y); ctx.rotate(Math.atan2(dy, dx) + Math.PI / 2);
        ctx.fillStyle = color; ctx.beginPath(); ctx.moveTo(0, -11); ctx.lineTo(8, 6); ctx.lineTo(-8, 6); ctx.closePath(); ctx.fill();
        ctx.strokeStyle = '#16130b'; ctx.lineWidth = 2; ctx.stroke(); ctx.restore();
        if (label) { ctx.font = '700 15px Arial'; ctx.textAlign = 'center'; ctx.fillStyle = color; ctx.fillText(label, x, y + 26); }
      } else this._icon(ctx, x, y, kind, size, color);
    };
    for (const g of GARAGES) drawAt(g.x, g.z, 'garage', 13, state.garagesOwned?.includes(g.id) ? '#f2ab3c' : '#8c9294');
    for (const f of FUEL_STATIONS) if (!f.requires || state.garagesOwned?.includes(f.requires)) drawAt(f.x, f.z, 'fuel', 12);
    for (const cp of (state.camps || [])) drawAt(cp.x, cp.z, 'camp', 12);
    for (const b of MISSION_BOARDS) drawAt(b.x, b.z, 'board', 10);
    for (const ep of EXPLORATION_POINTS) {
      const disc = state.discovered?.has(ep.id);
      if (disc || Math.hypot(ep.x - px, ep.z - pz) < radiusMeters * 0.95) drawAt(ep.x, ep.z, disc ? 'discovery' : 'undiscovered', 11.5);
    }
    for (const v of (state.dynamicVehicles || [])) if (!v.recovered) drawAt(v.x, v.z, 'recovery', 11);
    // Route guidance lines.
    const target = state.activeCp || state.waypoint;
    if (target) {
      const color = state.activeCp ? (state.activeCp.color || '#ffd15c') : '#8be29c';
      const [tx, ty] = w2s(target.x, target.z);
      ctx.save(); ctx.setLineDash([8, 7]); ctx.lineWidth = 3.2; ctx.strokeStyle = color; ctx.beginPath(); ctx.moveTo(c, c); ctx.lineTo(tx, ty); ctx.stroke(); ctx.restore();
      drawAt(target.x, target.z, 'missionEdge', 0, color, true, state.activeCp ? '!' : null);
    }
    // Player arrow.
    this._arrow(ctx, c, c, yaw, 16);
    // Soft inner vignette.
    const g = ctx.createRadialGradient(c, c, R * 0.62, c, c, R);
    g.addColorStop(0, 'rgba(0,0,0,0)'); g.addColorStop(1, 'rgba(0,0,0,0.55)');
    ctx.fillStyle = g; ctx.fillRect(0, 0, S, S);
    ctx.restore();
  }

  /** Draw the heading strip compass onto its 660x60 canvas. */
  drawCompass(canvas, state) {
    const ctx = canvas.getContext('2d');
    const W = canvas.width, H = canvas.height, cx = W / 2;
    const heading = ((state.heading % 360) + 360) % 360;
    const pxPerDeg = 5.0;
    ctx.clearRect(0, 0, W, H);
    // Ticks and labels.
    const span = 72;
    const start = Math.floor((heading - span) / 5) * 5;
    for (let d = start; d <= heading + span; d += 5) {
      const diff = d - heading;
      const x = cx + diff * pxPerDeg;
      if (x < 8 || x > W - 8) continue;
      const a = ((d % 360) + 360) % 360;
      const major = a % 15 === 0;
      ctx.strokeStyle = major ? 'rgba(244,238,224,0.85)' : 'rgba(244,238,224,0.33)';
      ctx.lineWidth = major ? 2 : 1.2;
      ctx.beginPath(); ctx.moveTo(x, H - 3); ctx.lineTo(x, H - (major ? 15 : 9)); ctx.stroke();
      if (a % 30 === 0) {
        const names = { 0: 'N', 90: 'E', 180: 'S', 270: 'W' };
        const name = names[a] || String(a).padStart(3, '0');
        ctx.font = a % 90 === 0 ? '700 21px "Barlow", Arial, sans-serif' : '600 15px "Barlow", Arial, sans-serif';
        ctx.fillStyle = a === 0 ? '#f2ab3c' : (a % 90 === 0 ? '#f4eee2' : 'rgba(220,228,228,0.7)');
        ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
        ctx.fillText(name, x, a % 90 === 0 ? 23 : 27);
      }
    }
    // Targets.
    for (const t of (state.targets || [])) {
      const dx = t.x - state.x, dz = t.z - state.z;
      const bearing = (Math.atan2(dx, -dz) * 180 / Math.PI + 360) % 360;
      let diff = ((bearing - heading + 540) % 360) - 180;
      const off = Math.abs(diff) > 64;
      const x = cx + clamp(diff, -64, 64) * pxPerDeg;
      ctx.fillStyle = t.color || '#ffd15c';
      if (off) {
        ctx.beginPath(); ctx.moveTo(x + (diff > 0 ? 10 : -10), 12); ctx.lineTo(x, 4); ctx.lineTo(x, 20); ctx.closePath(); ctx.fill();
      } else {
        ctx.beginPath(); ctx.moveTo(x, 5); ctx.lineTo(x + 7, 12); ctx.lineTo(x, 19); ctx.lineTo(x - 7, 12); ctx.closePath(); ctx.fill();
        ctx.strokeStyle = 'rgba(10,14,16,0.75)'; ctx.lineWidth = 1.6; ctx.stroke();
      }
    }
  }
}
