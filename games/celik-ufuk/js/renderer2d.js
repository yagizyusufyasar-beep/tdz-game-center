/* ÇELİK UFUK — canvas görsel motoru */
(function () {
  'use strict';

  const Renderer = {};

  const TEAM = { blue: '#4ab7ff', red: '#ff5d5d' };
  const NEUTRAL = '#a9bcc7';

  function teamColor(team) { return team === 'red' ? TEAM.red : TEAM.blue; }
  function ownerColor(owner) { return owner === 'red' ? TEAM.red : owner === 'blue' ? TEAM.blue : NEUTRAL; }

  Renderer.teamColor = teamColor;

  /* ------------------------------------------------------------------ */
  function shipHullPath(ctx, L, B, inset) {
    const h = L / 2, w = B / 2, i = inset || 0;
    ctx.beginPath();
    ctx.moveTo(h - i, 0);
    ctx.quadraticCurveTo(h * 0.58, -w * 0.78, h * 0.08, -w + i);
    ctx.lineTo(-h * 0.8, -w * 0.9 + i);
    ctx.quadraticCurveTo(-h + i, -w * 0.45, -h + i, -w * 0.12);
    ctx.lineTo(-h + i, w * 0.12);
    ctx.quadraticCurveTo(-h + i, w * 0.45, -h * 0.8, w * 0.9 - i);
    ctx.lineTo(h * 0.08, w - i);
    ctx.quadraticCurveTo(h * 0.58, w * 0.78, h - i, 0);
    ctx.closePath();
  }

  function drawFlag(ctx, x, y, color, time, scale, glow) {
    scale = scale || 1;
    ctx.save();
    ctx.translate(x, y);
    if (glow) {
      const g = ctx.createRadialGradient(0, -28 * scale, 0, 0, -28 * scale, 48 * scale);
      g.addColorStop(0, U.rgba(color, 0.25));
      g.addColorStop(1, U.rgba(color, 0));
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(0, -28 * scale, 48 * scale, 0, U.TAU);
      ctx.fill();
    }
    ctx.fillStyle = 'rgba(0,0,0,0.35)';
    ctx.beginPath();
    ctx.ellipse(4, 3, 9 * scale, 4 * scale, 0, 0, U.TAU);
    ctx.fill();
    ctx.strokeStyle = '#c8c2ae';
    ctx.lineWidth = Math.max(1.5, 2.4 * scale);
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.lineTo(0, -42 * scale);
    ctx.stroke();
    const wave = Math.sin(time * 2.4 + x * 0.012) * 3 * scale;
    ctx.beginPath();
    ctx.moveTo(1 * scale, -42 * scale);
    ctx.quadraticCurveTo(14 * scale, -42 * scale + wave, 28 * scale, -36 * scale + wave);
    ctx.lineTo(25 * scale, -27 * scale + wave * 0.5);
    ctx.quadraticCurveTo(12 * scale, -27 * scale, 1 * scale, -28 * scale);
    ctx.closePath();
    ctx.fillStyle = color;
    ctx.fill();
    ctx.strokeStyle = U.rgba(color, 0.7);
    ctx.lineWidth = 0.8;
    ctx.stroke();
    ctx.restore();
  }

  Renderer.drawFlag = drawFlag;

  /* ------------------------------------------------------------------ */
  function drawMap(ctx, battle) {
    const map = battle.map;
    ctx.drawImage(map.baked, 0, 0, map.baked.width, map.baked.height, 0, 0, map.width, map.height);

    if (map.mode === 'naval') {
      const vr = battle.viewRect;
      for (const s of map.waterSpots) {
        if (s.x < vr.x - 60 || s.x > vr.x + vr.w + 60 || s.y < vr.y - 40 || s.y > vr.y + vr.h + 40) continue;
        const a = 0.06 + 0.11 * (0.5 + 0.5 * Math.sin(battle.time * 1.4 + s.phase));
        ctx.strokeStyle = `rgba(150,225,245,${a * s.amp})`;
        ctx.lineWidth = 1.6;
        ctx.beginPath();
        ctx.moveTo(s.x - s.len / 2, s.y);
        ctx.quadraticCurveTo(s.x, s.y - 3, s.x + s.len / 2, s.y);
        ctx.stroke();
      }
      for (const b of map.ambient) {
        if (b.type !== 'buoy') continue;
        if (!battle.inView(b.x, b.y, 60)) continue;
        const pulse = 0.5 + 0.5 * Math.sin(battle.time * 2 + b.phase);
        ctx.fillStyle = `rgba(255,180,90,${0.25 + pulse * 0.45})`;
        ctx.beginPath();
        ctx.arc(b.x, b.y, 4, 0, U.TAU);
        ctx.fill();
      }
    }
  }

  Renderer.drawMap = drawMap;

  /* ------------------------------------------------------------------ */
  Renderer.drawSpawnAreas = function (ctx, battle) {
    const zoom = battle.camera.zoom;
    const t = battle.time;
    ['blue', 'red'].forEach(team => {
      const sp = battle.map.spawns[team];
      const c = teamColor(team);
      ctx.save();
      ctx.strokeStyle = U.rgba(c, 0.34);
      ctx.lineWidth = 3 / zoom;
      ctx.setLineDash([12 / zoom, 10 / zoom]);
      ctx.lineDashOffset = -t * 10;
      ctx.beginPath();
      ctx.arc(sp.x, sp.y, 200, 0, U.TAU);
      ctx.stroke();
      ctx.setLineDash([]);
      ctx.fillStyle = U.rgba(c, 0.05);
      ctx.beginPath();
      ctx.arc(sp.x, sp.y, 200, 0, U.TAU);
      ctx.fill();
      ctx.font = `700 ${15 / zoom}px Bahnschrift, Segoe UI, sans-serif`;
      ctx.textAlign = 'center';
      ctx.fillStyle = U.rgba(c, 0.7);
      ctx.fillText(team === 'blue' ? 'MAVİ ÜS' : 'KIRMIZI ÜS', sp.x, sp.y - 214);
      {
        const s = Math.min(16, 18 / zoom);
        ctx.strokeStyle = U.rgba(c, 0.7);
        ctx.lineWidth = 2 / zoom;
        if (battle.map.mode === 'naval') {
          ctx.beginPath();
          ctx.arc(sp.x, sp.y, s * 0.55, 0, U.TAU);
          ctx.moveTo(sp.x - s * 0.55, sp.y - s * 0.25);
          ctx.lineTo(sp.x + s * 0.55, sp.y - s * 0.25);
          ctx.moveTo(sp.x, sp.y - s * 0.25);
          ctx.lineTo(sp.x, sp.y + s * 0.6);
          ctx.stroke();
        }
      }
      ctx.restore();
    });
  };

  /* ------------------------------------------------------------------ */
  Renderer.drawZones = function (ctx, battle) {
    const zoom = battle.camera.zoom;
    for (const z of battle.zones) {
      const c = ownerColor(z.owner);
      const lead = z.control > 0 ? TEAM.blue : z.control < 0 ? TEAM.red : NEUTRAL;
      const pulse = 0.5 + 0.5 * Math.sin(battle.time * 2 + z.x * 0.01);
      const contested = z.blueIn > 0 && z.redIn > 0;
      const ringColor = contested ? '#ffcf6a' : c;

      ctx.save();
      const g = ctx.createRadialGradient(z.x, z.y, z.r * 0.15, z.x, z.y, z.r);
      g.addColorStop(0, U.rgba(ringColor, z.owner ? 0.07 : 0.025));
      g.addColorStop(1, U.rgba(ringColor, z.owner ? 0.14 : 0.05));
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(z.x, z.y, z.r, 0, U.TAU);
      ctx.fill();

      ctx.strokeStyle = U.rgba(ringColor, 0.55 + pulse * 0.18);
      ctx.lineWidth = 2.6 / zoom;
      ctx.setLineDash([18 / zoom, 13 / zoom]);
      ctx.lineDashOffset = -battle.time * 18;
      ctx.beginPath();
      ctx.arc(z.x, z.y, z.r, 0, U.TAU);
      ctx.stroke();
      ctx.setLineDash([]);

      /* Capture progress */
      const frac = U.clamp(Math.abs(z.control) / 100, 0, 1);
      if (frac > 0.01) {
        ctx.strokeStyle = lead;
        ctx.lineWidth = 6 / zoom;
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.arc(z.x, z.y, z.r - 7 / zoom, -Math.PI / 2, -Math.PI / 2 + frac * U.TAU);
        ctx.stroke();
      }

      /* center soft ring */
      ctx.strokeStyle = U.rgba(ringColor, 0.22);
      ctx.lineWidth = 1 / zoom;
      ctx.beginPath();
      ctx.arc(z.x, z.y, z.r * 0.38, 0, U.TAU);
      ctx.stroke();

      /* Letter */
      ctx.font = `900 ${90}px Bahnschrift, Segoe UI, sans-serif`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillStyle = U.rgba(ringColor, z.owner ? 0.28 : 0.17);
      ctx.fillText(z.id, z.x, z.y + 2);

      /* zone label */
      ctx.font = `700 ${15 / zoom}px Bahnschrift, Segoe UI, sans-serif`;
      ctx.textBaseline = 'alphabetic';
      const label = contested ? 'ÇATIŞMA' : z.owner === 'blue' ? 'MAVİ KONTROL' : z.owner === 'red' ? 'KIRMIZI KONTROL' : 'TARAFSIZ';
      ctx.fillStyle = U.rgba(ringColor, 0.9);
      ctx.fillText(`${z.id} BÖLGESİ`, z.x, z.y - z.r - 34 / zoom);
      ctx.font = `600 ${11 / zoom}px Bahnschrift, Segoe UI, sans-serif`;
      ctx.fillStyle = U.rgba(ringColor, 0.6);
      ctx.fillText(label, z.x, z.y - z.r - 18 / zoom);

      /* capture percentages */
      if (z.owner === null && frac > 0.02) {
        ctx.font = `700 ${11 / zoom}px Bahnschrift, Segoe UI, sans-serif`;
        ctx.fillStyle = lead;
        ctx.fillText(`${Math.round(frac * 100)}%`, z.x, z.y + z.r * 0.62);
      }

      drawFlag(ctx, z.x, z.y - z.r * 0.55, ringColor, battle.time, 1.15, true);
      ctx.restore();
    }
  };

  /* ------------------------------------------------------------------ */
  Renderer.drawTownFlags = function (ctx, battle) {
    const map = battle.map;
    const drawOne = (town, big) => {
      const zone = town.zoneId ? battle.zones.find(z => z.id === town.zoneId) : null;
      const owner = zone ? zone.owner : null;
      const c = ownerColor(owner);
      if (!battle.inView(town.flag.x, town.flag.y, 130)) return;
      drawFlag(ctx, town.flag.x, town.flag.y + 6, c, battle.time,
        big ? 0.94 : 0.68, !!owner);
      if (owner) {
        ctx.fillStyle = U.rgba(c, 0.14);
        ctx.beginPath();
        ctx.arc(town.x, town.y, big ? 56 : 30, 0, U.TAU);
        ctx.fill();
      }
    };
    for (const t of map.towns) drawOne(t, true);
    for (const v of map.villages) drawOne(v, false);
  };

  /* ------------------------------------------------------------------ */
  Renderer.drawWrecks = function (ctx, battle) {
    for (const w of battle.wrecks) {
      if (!battle.inView(w.x, w.y, 320)) continue;
      const sink = U.clamp((w.age - 14) / 20, 0, 0.55);
      const alpha = U.clamp(1 - Math.max(0, (w.age - 26)) / 12, 0, 1);
      const tilt = Math.sin(w.seed + w.age * 0.1) * 0.06;
      ctx.save();
      ctx.globalAlpha = alpha;
      ctx.translate(w.x, w.y);
      ctx.rotate(w.angle + tilt);
      ctx.scale(1 - sink * 0.35, 1 - sink * 0.35);
      if (w.type === 'ship') {
        /* oil */
        ctx.fillStyle = 'rgba(10,12,14,0.45)';
        ctx.beginPath();
        ctx.ellipse(0, 0, w.def.length * 0.62, w.def.beam * 0.9, 0, 0, U.TAU);
        ctx.fill();
        const L = w.def.length, B = w.def.beam;
        for (const side of [-1, 1]) {
          ctx.save();
          ctx.translate(side * 15, 0);
          ctx.rotate(side * (0.03 + w.age * 0.001));
          ctx.beginPath();
          if (side < 0) ctx.rect(-L / 2 - 2, -B, L / 2 + 8, B * 2);
          else ctx.rect(-4, -B, L / 2 + 2, B * 2);
          ctx.clip();
          shipHullPath(ctx, L, B, 0);
          ctx.fillStyle = '#2b2e2d';
          ctx.fill();
          ctx.strokeStyle = '#151818';
          ctx.lineWidth = 2;
          ctx.stroke();
          ctx.fillStyle = 'rgba(72,69,59,0.5)';
          shipHullPath(ctx, L * 0.78, B * 0.58, 0);
          ctx.fill();
          ctx.restore();
        }
        /* stuck turret */
        ctx.save();
        ctx.translate(-L * 0.12, -B * 0.32);
        ctx.rotate(0.9);
        ctx.fillStyle = '#1e2222';
        ctx.beginPath();
        ctx.arc(0, 0, L * 0.055, 0, U.TAU);
        ctx.fill();
        ctx.fillRect(0, -3, L * 0.15, 6);
        ctx.restore();
        /* fire glow */
        const fg = ctx.createRadialGradient(0, 0, 0, 0, 0, 80);
        fg.addColorStop(0, `rgba(255,130,40,${0.2 + 0.15 * Math.sin(battle.time * 8 + w.seed)})`);
        fg.addColorStop(1, 'rgba(255,80,20,0)');
        ctx.fillStyle = fg;
        ctx.beginPath();
        ctx.arc(0, 0, 80, 0, U.TAU);
        ctx.fill();
      } else if (w.type === 'tank') {
        ctx.fillStyle = 'rgba(0,0,0,0.32)';
        ctx.beginPath();
        ctx.arc(0, 0, w.def.length * 0.6, 0, U.TAU);
        ctx.fill();
        ctx.fillStyle = '#25251f';
        U.roundedRect(ctx, -w.def.length * 0.42, -w.def.beam * 0.3, w.def.length * 0.84, w.def.beam * 0.6, 4);
        ctx.fill();
        ctx.fillStyle = '#1b1b17';
        U.roundedRect(ctx, -w.def.length * 0.4, -w.def.beam * 0.48, w.def.length * 0.8, w.def.beam * 0.18, 3);
        ctx.fill();
        U.roundedRect(ctx, -w.def.length * 0.4, w.def.beam * 0.3, w.def.length * 0.8, w.def.beam * 0.18, 3);
        ctx.fill();
        ctx.fillStyle = '#2d2d25';
        ctx.beginPath();
        ctx.arc(w.def.length * 0.12, w.def.beam * 0.52, w.def.length * 0.17, 0, U.TAU);
        ctx.fill();
        ctx.fillStyle = 'rgba(20,20,18,0.8)';
        ctx.beginPath();
        ctx.arc(0, 0, 40, 0, U.TAU);
        ctx.fill();
      } else {
        /* plane / heli */
        ctx.fillStyle = 'rgba(0,0,0,0.26)';
        ctx.beginPath();
        ctx.ellipse(0, 0, 70, 18, 0, 0, U.TAU);
        ctx.fill();
        ctx.fillStyle = '#262b2d';
        ctx.save();
        ctx.rotate(0.5);
        ctx.fillRect(-w.def.length * 0.28, -5, w.def.length * 0.55, 10);
        ctx.fillRect(-6, -w.def.beam * 0.32, 10, w.def.beam * 0.6);
        ctx.restore();
        ctx.save();
        ctx.rotate(-0.8);
        ctx.fillRect(w.def.length * 0.15, -4, w.def.length * 0.33, 8);
        ctx.restore();
        const fg = ctx.createRadialGradient(0, 0, 0, 0, 0, 55);
        fg.addColorStop(0, `rgba(255,140,50,${0.16 + 0.1 * Math.sin(battle.time * 7 + w.seed)})`);
        fg.addColorStop(1, 'rgba(255,80,20,0)');
        ctx.fillStyle = fg;
        ctx.beginPath();
        ctx.arc(0, 0, 55, 0, U.TAU);
        ctx.fill();
      }
      ctx.restore();
    }
  };

  /* ------------------------------------------------------------------ */
  /* SHIP BODY                                                          */
  function drawShip(ctx, v, time, opts) {
    const def = v.def;
    const L = def.length, B = def.beam;
    const skin = v.skin || GameData.skinFor(def.category, 'std');
    const accent = skin.accent;
    const tc = teamColor(v.team);
    const h = L / 2, w = B / 2;

    /* shadow */
    ctx.save();
    ctx.translate(7, 9);
    ctx.fillStyle = 'rgba(0,0,0,0.32)';
    shipHullPath(ctx, L, B, 0);
    ctx.fill();
    ctx.restore();

    /* hull */
    shipHullPath(ctx, L, B, 0);
    const hg = ctx.createLinearGradient(-h, 0, h, 0);
    hg.addColorStop(0, U.shade(skin.hull, -0.25));
    hg.addColorStop(0.55, skin.hull);
    hg.addColorStop(1, U.shade(skin.hull, 0.14));
    ctx.fillStyle = hg;
    ctx.fill();
    ctx.strokeStyle = 'rgba(12,18,22,0.75)';
    ctx.lineWidth = 1.6;
    ctx.stroke();

    /* deck */
    ctx.save();
    ctx.translate(-L * 0.01, 0);
    shipHullPath(ctx, L * 0.8, B * 0.58, 0);
    ctx.fillStyle = skin.deck;
    ctx.fill();
    ctx.strokeStyle = 'rgba(0,0,0,0.22)';
    ctx.lineWidth = 1;
    ctx.stroke();
    ctx.restore();

    /* deck planks */
    ctx.strokeStyle = U.rgba(skin.stripe, 0.12);
    ctx.lineWidth = 0.7;
    for (let i = -3; i <= 3; i++) {
      ctx.beginPath();
      ctx.moveTo(-L * 0.37, i * B * 0.055);
      ctx.lineTo(L * 0.3, i * B * 0.055);
      ctx.stroke();
    }

    /* bow team flash */
    ctx.fillStyle = U.rgba(tc, 0.85);
    ctx.beginPath();
    ctx.moveTo(h - 2, 0);
    ctx.lineTo(h * 0.78, -B * 0.16);
    ctx.lineTo(h * 0.78, B * 0.16);
    ctx.closePath();
    ctx.fill();

    /* superstructure */
    const sx = L * 0.02;
    ctx.fillStyle = U.shade(skin.deck, 0.13);
    U.roundedRect(ctx, sx - L * 0.055, -B * 0.19, L * 0.19, B * 0.38, Math.max(2, L * 0.012));
    ctx.fill();
    ctx.strokeStyle = 'rgba(0,0,0,0.32)';
    ctx.lineWidth = 1;
    ctx.stroke();

    ctx.fillStyle = U.shade(skin.deck, 0.22);
    U.roundedRect(ctx, sx + L * 0.01, -B * 0.12, L * 0.07, B * 0.24, 2);
    ctx.fill();

    /* bridge windows */
    ctx.fillStyle = U.rgba(skin.accent, 0.55);
    for (let i = 0; i < 3; i++) {
      ctx.fillRect(sx + L * 0.02 + i * L * 0.018, -B * 0.085, L * 0.011, B * 0.06);
    }

    /* funnels */
    const funnelCount = def.tier >= 4 ? 2 : 1;
    for (let i = 0; i < funnelCount; i++) {
      const fx = -L * 0.055 - i * L * 0.085;
      ctx.fillStyle = U.shade(skin.deck, -0.3);
      ctx.beginPath();
      ctx.ellipse(fx, 0, L * 0.034, B * 0.09, 0, 0, U.TAU);
      ctx.fill();
      ctx.strokeStyle = U.rgba(accent, 0.5);
      ctx.lineWidth = 1;
      ctx.stroke();
      ctx.fillStyle = 'rgba(20,24,26,0.7)';
      ctx.beginPath();
      ctx.ellipse(fx, 0, L * 0.016, B * 0.045, 0, 0, U.TAU);
      ctx.fill();
    }

    /* masts */
    ctx.strokeStyle = U.rgba(skin.stripe, 0.45);
    ctx.lineWidth = 0.9;
    ctx.beginPath();
    ctx.moveTo(sx + L * 0.035, 0);
    ctx.lineTo(sx + L * 0.08, 0);
    ctx.moveTo(sx + L * 0.06, 0);
    ctx.lineTo(sx + L * 0.06, -B * 0.16);
    ctx.stroke();

    /* secondary gun mounts */
    if (def.weapons.auto) {
      for (const fx of [-L * 0.16, L * 0.2]) {
        for (const sy of [-B * 0.2, B * 0.2]) {
          ctx.fillStyle = U.shade(skin.deck, -0.1);
          ctx.beginPath();
          ctx.arc(fx, sy, Math.max(2, L * 0.012), 0, U.TAU);
          ctx.fill();
          ctx.fillRect(fx, sy - 0.8, L * 0.03, 1.6);
        }
      }
    }

    /* torpedo tubes */
    if (def.weapons.secondary && def.weapons.secondary.kind === 'torpedo') {
      ctx.fillStyle = U.shade(skin.deck, -0.22);
      for (const sy of [-B * 0.3, B * 0.3]) {
        U.roundedRect(ctx, -L * 0.12 - L * 0.025, sy - B * 0.025, L * 0.07, B * 0.05, 2);
        ctx.fill();
      }
    }

    /* turrets */
    const positions = v.turretPositions || [{ x: L * 0.18, y: 0 }];
    const barrels = def.barrels || 1;
    const broken = v.modules && v.modules.weapon && v.modules.weapon.broken;
    const damagedGun = v.modules && v.modules.weapon && v.modules.weapon.ratio < 0.35;
    const rel = (v.turretAngle || 0) - (v.angle || 0);
    const baseR = U.clamp(L * 0.047, 3.5, 13);
    const barrelLen = L * (def.tier >= 4 ? 0.14 : 0.115);

    for (const p of positions) {
      const px = p.x, py = p.y || 0;
      ctx.save();
      ctx.translate(px, py);
      ctx.rotate(rel);
      /* barrels */
      ctx.fillStyle = broken ? '#353a3b' : U.shade(skin.turret, -0.28);
      const spread = Math.max(1.3, baseR * 0.32);
      for (let b = 0; b < barrels; b++) {
        const oy = (b - (barrels - 1) / 2) * spread;
        ctx.fillRect(baseR * 0.4, oy - Math.max(0.7, baseR * 0.11), broken ? barrelLen * 0.55 : barrelLen, Math.max(1.4, baseR * 0.22));
      }
      /* muzzle */
      if (!broken) {
        ctx.fillStyle = 'rgba(255,220,150,0.35)';
        for (let b = 0; b < barrels; b++) {
          const oy = (b - (barrels - 1) / 2) * spread;
          ctx.fillRect(barrelLen, oy - 0.7, 2.2, 1.4);
        }
      }
      ctx.restore();

      ctx.fillStyle = broken ? '#2b3031' : (damagedGun ? U.shade(skin.turret, -0.15) : skin.turret);
      ctx.beginPath();
      ctx.arc(px, py, baseR, 0, U.TAU);
      ctx.fill();
      ctx.strokeStyle = broken ? 'rgba(0,0,0,0.8)' : U.rgba(accent, 0.5);
      ctx.lineWidth = 1;
      ctx.stroke();
      ctx.fillStyle = U.rgba(tc, 0.6);
      ctx.beginPath();
      ctx.arc(px, py, baseR * 0.34, 0, U.TAU);
      ctx.fill();
    }

    /* stern team stripe */
    ctx.fillStyle = U.rgba(tc, 0.8);
    ctx.fillRect(-h * 0.82, -B * 0.42, L * 0.012, B * 0.84);

    /* rudder */
    ctx.fillStyle = U.shade(skin.hull, -0.35);
    ctx.beginPath();
    ctx.moveTo(-h + 1, -B * 0.12);
    ctx.lineTo(-h - L * 0.035, -B * 0.2);
    ctx.lineTo(-h - L * 0.035, B * 0.2);
    ctx.lineTo(-h + 1, B * 0.12);
    ctx.closePath();
    ctx.fill();

    /* scorch marks */
    if (v.modules) {
      if (v.modules.engine && (v.modules.engine.broken || v.modules.engine.ratio < 0.4)) {
        ctx.fillStyle = 'rgba(14,14,12,0.5)';
        ctx.beginPath();
        ctx.ellipse(-L * 0.3, 0, L * 0.08, B * 0.25, 0, 0, U.TAU);
        ctx.fill();
      }
      if (v.modules.magazine && v.modules.magazine.broken) {
        ctx.fillStyle = 'rgba(20,14,10,0.45)';
        ctx.beginPath();
        ctx.ellipse(0, 0, L * 0.09, B * 0.22, 0, 0, U.TAU);
        ctx.fill();
        ctx.fillStyle = `rgba(255,130,45,${0.16 + 0.1 * Math.sin(time * 9)})`;
        ctx.beginPath();
        ctx.arc(0, 0, L * 0.06, 0, U.TAU);
        ctx.fill();
      }
    }

    /* hit flash */
    if (v.hitFlash > 0) {
      shipHullPath(ctx, L, B, 0);
      ctx.fillStyle = `rgba(255,235,190,${v.hitFlash * 0.22})`;
      ctx.fill();
    }
    if (v.invuln > 0 && !opts.preview) {
      ctx.strokeStyle = 'rgba(160,225,255,0.5)';
      ctx.lineWidth = 2;
      ctx.setLineDash([8, 6]);
      ctx.beginPath();
      ctx.arc(0, 0, Math.max(B, L * 0.28) + 12, 0, U.TAU);
      ctx.stroke();
      ctx.setLineDash([]);
    }

    /* bow number */
    ctx.save();
    ctx.rotate(-(v.angle || 0));
    ctx.rotate((v.angle || 0));
    ctx.restore();
  }

  /* TANK BODY */
  function drawTank(ctx, v, time, opts) {
    const def = v.def, L = def.length, B = def.beam;
    const skin = v.skin;
    const tc = teamColor(v.team);
    const broken = v.modules && v.modules.weapon && v.modules.weapon.broken;
    const trackW = B * 0.23;

    ctx.save();
    ctx.translate(7, 8);
    ctx.fillStyle = 'rgba(0,0,0,0.3)';
    U.roundedRect(ctx, -L / 2, -B / 2, L, B, 5);
    ctx.fill();
    ctx.restore();

    /* tracks */
    for (const side of [-1, 1]) {
      const y = side * (B / 2 - trackW / 2);
      ctx.fillStyle = '#252820';
      U.roundedRect(ctx, -L * 0.48, y - trackW / 2, L * 0.96, trackW, trackW * 0.24);
      ctx.fill();
      ctx.strokeStyle = 'rgba(120,120,100,0.28)';
      ctx.lineWidth = 1;
      for (let x = -L * 0.44; x < L * 0.44; x += 7) {
        ctx.beginPath();
        ctx.moveTo(x, y - trackW / 2 + 1);
        ctx.lineTo(x, y + trackW / 2 - 1);
        ctx.stroke();
      }
    }

    /* hull */
    const hg = ctx.createLinearGradient(-L / 2, 0, L / 2, 0);
    hg.addColorStop(0, U.shade(skin.hull, -0.22));
    hg.addColorStop(0.5, skin.hull);
    hg.addColorStop(1, U.shade(skin.hull, 0.15));
    U.roundedRect(ctx, -L * 0.42, -B * 0.29, L * 0.84, B * 0.58, 4);
    ctx.fillStyle = hg;
    ctx.fill();
    ctx.strokeStyle = 'rgba(18,20,16,0.7)';
    ctx.lineWidth = 1.4;
    ctx.stroke();

    /* glacis */
    ctx.fillStyle = U.shade(skin.hull, 0.13);
    ctx.beginPath();
    ctx.moveTo(L * 0.4, -B * 0.28);
    ctx.lineTo(L * 0.48, -B * 0.14);
    ctx.lineTo(L * 0.48, B * 0.14);
    ctx.lineTo(L * 0.4, B * 0.28);
    ctx.closePath();
    ctx.fill();

    /* side stripe */
    ctx.fillStyle = U.rgba(tc, 0.8);
    ctx.fillRect(-L * 0.18, -B * 0.31, L * 0.035, B * 0.62);

    /* rear engine grille */
    ctx.fillStyle = 'rgba(24,26,22,0.75)';
    for (let i = 0; i < 4; i++) {
      ctx.fillRect(-L * 0.39, -B * 0.17 + i * B * 0.09, L * 0.07, B * 0.035);
    }

    /* turret */
    const rel = (v.turretAngle || 0) - (v.angle || 0);
    const tr = L * 0.185;
    ctx.save();
    ctx.translate(0, 0);
    ctx.rotate(rel);
    ctx.fillStyle = broken ? '#2e3127' : U.shade(skin.turret, -0.2);
    ctx.fillRect(tr * 0.4, -Math.max(1.5, L * 0.028), broken ? L * 0.27 : L * 0.5, Math.max(3, L * 0.056));
    ctx.fillStyle = broken ? '#20231d' : U.shade(skin.turret, 0.1);
    ctx.beginPath();
    ctx.arc(0, 0, tr, 0, U.TAU);
    ctx.fill();
    ctx.strokeStyle = U.rgba(tc, 0.55);
    ctx.lineWidth = 1.4;
    ctx.stroke();
    ctx.fillStyle = U.shade(skin.turret, 0.25);
    ctx.beginPath();
    ctx.arc(-tr * 0.25, -tr * 0.25, tr * 0.32, 0, U.TAU);
    ctx.fill();
    /* hatch */
    ctx.strokeStyle = 'rgba(0,0,0,0.3)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.arc(-tr * 0.25, -tr * 0.25, tr * 0.22, 0, U.TAU);
    ctx.stroke();
    ctx.restore();

    /* antenna */
    ctx.strokeStyle = 'rgba(20,22,18,0.7)';
    ctx.lineWidth = 0.8;
    ctx.beginPath();
    ctx.moveTo(-L * 0.2, -B * 0.24);
    ctx.lineTo(-L * 0.34, -B * 0.6);
    ctx.stroke();

    if (v.modules) {
      if (v.modules.engine && (v.modules.engine.broken || v.modules.engine.ratio < 0.4)) {
        ctx.fillStyle = 'rgba(12,12,10,0.55)';
        ctx.beginPath();
        ctx.ellipse(-L * 0.24, 0, L * 0.12, B * 0.22, 0, 0, U.TAU);
        ctx.fill();
      }
      if (v.modules.steering && v.modules.steering.broken) {
        ctx.fillStyle = 'rgba(10,10,8,0.35)';
        ctx.fillRect(-L * 0.3, B * 0.28, L * 0.5, trackW * 0.7);
      }
    }
    if (v.hitFlash > 0) {
      ctx.fillStyle = `rgba(255,235,190,${v.hitFlash * 0.22})`;
      U.roundedRect(ctx, -L * 0.42, -B * 0.29, L * 0.84, B * 0.58, 4);
      ctx.fill();
    }
    if (v.invuln > 0 && !opts.preview) {
      ctx.strokeStyle = 'rgba(160,225,255,0.45)';
      ctx.lineWidth = 2;
      ctx.setLineDash([7, 5]);
      ctx.beginPath();
      ctx.arc(0, 0, L * 0.62, 0, U.TAU);
      ctx.stroke();
      ctx.setLineDash([]);
    }
  }

  /* PLANE BODY */
  function drawPlane(ctx, v, time, opts) {
    const def = v.def, L = def.length, B = def.beam;
    const skin = v.skin;
    const tc = teamColor(v.team);
    const jet = def.tier >= 3;
    const engineBroken = v.modules && v.modules.engine && v.modules.engine.broken;
    const wingBroken = v.modules && v.modules.steering && v.modules.steering.broken;

    ctx.save();
    ctx.translate(19, 23);
    ctx.globalAlpha = 0.22;
    ctx.fillStyle = '#000';
    ctx.beginPath();
    ctx.moveTo(L * 0.45, 0);
    ctx.lineTo(-L * 0.3, -B * 0.5);
    ctx.lineTo(-L * 0.1, 0);
    ctx.lineTo(-L * 0.3, B * 0.5);
    ctx.closePath();
    ctx.fill();
    ctx.restore();

    /* rear stabilizers */
    ctx.fillStyle = U.shade(skin.hull, -0.05);
    ctx.beginPath();
    ctx.moveTo(-L * 0.32, 0);
    ctx.lineTo(-L * 0.48, -B * 0.28);
    ctx.lineTo(-L * 0.4, 0);
    ctx.lineTo(-L * 0.48, B * 0.28);
    ctx.closePath();
    ctx.fill();

    /* wings */
    const wingY = B * (wingBroken ? 0.4 : 0.5);
    ctx.fillStyle = U.shade(skin.hull, 0.02);
    ctx.beginPath();
    ctx.moveTo(L * 0.08, -2);
    ctx.lineTo(-L * 0.13, -wingY);
    ctx.lineTo(-L * 0.28, -wingY);
    ctx.lineTo(-L * 0.16, 0);
    ctx.lineTo(-L * 0.28, wingY);
    ctx.lineTo(-L * 0.13, wingY);
    ctx.lineTo(L * 0.08, 2);
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = 'rgba(16,20,22,0.65)';
    ctx.lineWidth = 1;
    ctx.stroke();

    if (wingBroken) {
      ctx.fillStyle = 'rgba(20,22,22,0.6)';
      ctx.beginPath();
      ctx.ellipse(-L * 0.2, -wingY * 0.8, L * 0.07, B * 0.08, 0.3, 0, U.TAU);
      ctx.fill();
    }

    /* wing stripes */
    ctx.fillStyle = U.rgba(tc, 0.75);
    ctx.fillRect(-L * 0.2, -wingY * 0.72, L * 0.06, B * 0.05);
    ctx.fillRect(-L * 0.2, wingY * 0.67, L * 0.06, B * 0.05);

    /* fuselage */
    const fg = ctx.createLinearGradient(0, -B * 0.12, 0, B * 0.12);
    fg.addColorStop(0, U.shade(skin.hull, 0.16));
    fg.addColorStop(1, U.shade(skin.hull, -0.18));
    ctx.fillStyle = fg;
    U.roundedRect(ctx, -L * 0.46, -B * 0.105, L * 0.9, B * 0.21, B * 0.1);
    ctx.fill();
    ctx.strokeStyle = 'rgba(14,18,20,0.65)';
    ctx.lineWidth = 1.2;
    ctx.stroke();

    /* cockpit */
    ctx.fillStyle = 'rgba(35,62,76,0.9)';
    ctx.beginPath();
    ctx.ellipse(L * 0.2, 0, L * 0.09, B * 0.065, 0, 0, U.TAU);
    ctx.fill();
    ctx.strokeStyle = U.rgba(skin.accent, 0.4);
    ctx.lineWidth = 1;
    ctx.stroke();

    /* nose */
    ctx.fillStyle = U.shade(skin.hull, 0.2);
    ctx.beginPath();
    ctx.moveTo(L * 0.44, 0);
    ctx.lineTo(L * 0.36, -B * 0.07);
    ctx.lineTo(L * 0.36, B * 0.07);
    ctx.closePath();
    ctx.fill();

    /* pylons */
    ctx.fillStyle = U.shade(skin.hull, -0.3);
    for (const sx of [-0.12, 0.02]) {
      ctx.fillRect(L * sx - 2, -wingY * 0.55 - 2, 7, 4);
      ctx.fillRect(L * sx - 2, wingY * 0.55 - 2, 7, 4);
    }

    /* engine */
    if (jet) {
      if (!engineBroken) {
        const flame = 0.6 + Math.random() * 0.4;
        const gl = ctx.createLinearGradient(-L * 0.46, 0, -L * 0.8, 0);
        gl.addColorStop(0, 'rgba(120,210,255,0.8)');
        gl.addColorStop(0.5, 'rgba(255,180,70,0.5)');
        gl.addColorStop(1, 'rgba(255,80,20,0)');
        ctx.fillStyle = gl;
        ctx.beginPath();
        ctx.moveTo(-L * 0.45, -B * 0.045);
        ctx.lineTo(-L * (0.6 + flame * 0.18), 0);
        ctx.lineTo(-L * 0.45, B * 0.045);
        ctx.closePath();
        ctx.fill();
      } else {
        ctx.fillStyle = 'rgba(30,32,32,0.8)';
        ctx.beginPath();
        ctx.moveTo(-L * 0.45, -B * 0.04);
        ctx.lineTo(-L * 0.57, 0);
        ctx.lineTo(-L * 0.45, B * 0.04);
        ctx.closePath();
        ctx.fill();
      }
    } else {
      const propA = time * 30;
      ctx.strokeStyle = 'rgba(210,220,225,0.45)';
      ctx.lineWidth = 1.5;
      for (let i = 0; i < 2; i++) {
        const a = propA + i * Math.PI;
        ctx.beginPath();
        ctx.moveTo(L * 0.43, 0);
        ctx.lineTo(L * 0.43 + Math.cos(a) * 5, Math.sin(a) * B * 0.18);
        ctx.stroke();
      }
      ctx.fillStyle = 'rgba(170,190,200,0.25)';
      ctx.beginPath();
      ctx.arc(L * 0.43, 0, B * 0.14, 0, U.TAU);
      ctx.fill();
    }

    if (v.hitFlash > 0) {
      U.roundedRect(ctx, -L * 0.46, -B * 0.105, L * 0.9, B * 0.21, B * 0.1);
      ctx.fillStyle = `rgba(255,235,190,${v.hitFlash * 0.22})`;
      ctx.fill();
    }
  }

  /* HELI BODY */
  function drawHeli(ctx, v, time, opts) {
    const def = v.def, L = def.length, B = def.beam;
    const skin = v.skin;
    const tc = teamColor(v.team);
    const rotorBroken = v.modules && v.modules.steering && v.modules.steering.broken;

    ctx.save();
    ctx.translate(14, 17);
    ctx.globalAlpha = 0.22;
    ctx.fillStyle = '#000';
    ctx.beginPath();
    ctx.ellipse(0, 0, L * 0.5, B * 0.5, 0, 0, U.TAU);
    ctx.fill();
    ctx.restore();

    /* tail boom */
    ctx.fillStyle = U.shade(skin.hull, -0.08);
    ctx.beginPath();
    ctx.moveTo(-L * 0.2, -B * 0.1);
    ctx.lineTo(-L * 0.52, -B * 0.04);
    ctx.lineTo(-L * 0.52, B * 0.04);
    ctx.lineTo(-L * 0.2, B * 0.1);
    ctx.closePath();
    ctx.fill();

    /* tail rotor */
    const ta = time * (rotorBroken ? 2 : 22);
    ctx.strokeStyle = 'rgba(220,230,235,0.6)';
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    ctx.moveTo(-L * 0.52, -B * 0.14);
    ctx.lineTo(-L * 0.52, B * 0.14);
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(-L * 0.52, 0, B * 0.09, ta, ta + 1.4);
    ctx.stroke();

    /* tail fin */
    ctx.fillStyle = U.shade(skin.hull, 0.05);
    ctx.beginPath();
    ctx.moveTo(-L * 0.48, 0);
    ctx.lineTo(-L * 0.56, -B * 0.22);
    ctx.lineTo(-L * 0.43, -B * 0.08);
    ctx.closePath();
    ctx.fill();

    /* stub wings */
    ctx.fillStyle = U.shade(skin.hull, -0.1);
    ctx.fillRect(L * 0.02, -B * 0.48, L * 0.1, B * 0.14);
    ctx.fillRect(L * 0.02, B * 0.34, L * 0.1, B * 0.14);

    /* rocket pods */
    ctx.fillStyle = U.shade(skin.turret, -0.18);
    U.roundedRect(ctx, L * 0.02, -B * 0.5, L * 0.16, B * 0.16, 3);
    ctx.fill();
    U.roundedRect(ctx, L * 0.02, B * 0.34, L * 0.16, B * 0.16, 3);
    ctx.fill();
    ctx.fillStyle = U.rgba(tc, 0.6);
    ctx.beginPath();
    ctx.arc(L * 0.16, -B * 0.42, 1.8, 0, U.TAU);
    ctx.fill();
    ctx.beginPath();
    ctx.arc(L * 0.16, B * 0.42, 1.8, 0, U.TAU);
    ctx.fill();

    /* body */
    const bg = ctx.createLinearGradient(0, -B * 0.3, 0, B * 0.3);
    bg.addColorStop(0, U.shade(skin.hull, 0.16));
    bg.addColorStop(1, U.shade(skin.hull, -0.2));
    ctx.fillStyle = bg;
    ctx.beginPath();
    ctx.ellipse(0, 0, L * 0.31, B * 0.33, 0, 0, U.TAU);
    ctx.fill();
    ctx.strokeStyle = 'rgba(14,18,18,0.65)';
    ctx.lineWidth = 1.3;
    ctx.stroke();

    /* cockpit */
    ctx.fillStyle = 'rgba(30,58,72,0.9)';
    ctx.beginPath();
    ctx.ellipse(L * 0.16, 0, L * 0.1, B * 0.2, 0, 0, U.TAU);
    ctx.fill();
    ctx.strokeStyle = U.rgba(skin.accent, 0.4);
    ctx.lineWidth = 1;
    ctx.stroke();

    /* gun turret */
    const rel = (v.turretAngle || 0) - (v.angle || 0);
    ctx.save();
    ctx.translate(L * 0.03, B * 0.27);
    ctx.rotate(rel);
    ctx.fillStyle = U.shade(skin.turret, -0.15);
    ctx.beginPath();
    ctx.arc(0, 0, B * 0.11, 0, U.TAU);
    ctx.fill();
    ctx.fillRect(0, -1.2, L * 0.23, 2.4);
    ctx.restore();

    /* team stripe */
    ctx.fillStyle = U.rgba(tc, 0.75);
    ctx.fillRect(-L * 0.06, -B * 0.32, L * 0.03, B * 0.64);

    /* main rotor */
    const ra = rotorBroken ? 0.6 : time * 26;
    ctx.save();
    ctx.strokeStyle = 'rgba(190,205,212,0.22)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.arc(0, 0, L * 0.44, 0, U.TAU);
    ctx.stroke();
    ctx.fillStyle = 'rgba(220,235,240,0.07)';
    ctx.beginPath();
    ctx.arc(0, 0, L * 0.44, 0, U.TAU);
    ctx.fill();
    ctx.strokeStyle = rotorBroken ? 'rgba(80,80,74,0.55)' : 'rgba(225,235,238,0.5)';
    ctx.lineWidth = rotorBroken ? 2.6 : 1.8;
    for (let i = 0; i < (rotorBroken ? 1 : 4); i++) {
      const a = ra + i * Math.PI / 2;
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.lineTo(Math.cos(a) * L * 0.45, Math.sin(a) * L * 0.45);
      ctx.stroke();
    }
    ctx.fillStyle = 'rgba(40,46,46,0.8)';
    ctx.beginPath();
    ctx.arc(0, 0, L * 0.045, 0, U.TAU);
    ctx.fill();
    ctx.restore();

    if (v.hitFlash > 0) {
      ctx.fillStyle = `rgba(255,235,190,${v.hitFlash * 0.22})`;
      ctx.beginPath();
      ctx.ellipse(0, 0, L * 0.31, B * 0.33, 0, 0, U.TAU);
      ctx.fill();
    }
  }

  /* ------------------------------------------------------------------ */
  Renderer.drawVehicle = function (ctx, v, time, opts) {
    opts = opts || {};
    if (!v.alive && !opts.preview) return;
    ctx.save();
    ctx.translate(v.x, v.y);
    ctx.rotate(v.angle);

    if (v.type === 'ship') drawShip(ctx, v, time, opts);
    else if (v.type === 'tank') drawTank(ctx, v, time, opts);
    else if (v.type === 'plane') drawPlane(ctx, v, time, opts);
    else drawHeli(ctx, v, time, opts);

    ctx.restore();
  };

  Renderer.drawVehicleLabels = function (ctx, battle) {
    const zoom = battle.camera.zoom;
    for (const v of battle.vehicles) {
      if (!v.alive) continue;
      if (!battle.inView(v.x, v.y, 260)) continue;
      const tc = teamColor(v.team);
      const L = v.def.length;
      const yOff = v.type === 'ship' ? v.def.beam * 0.5 + 18 / zoom : v.type === 'tank' ? v.def.beam * 0.5 + 16 / zoom : 26 / zoom;
      const barW = U.clamp(L * 0.62, 34, 86 / zoom);
      const barH = Math.max(4, 6 / zoom);
      const x = v.x;
      const y = v.y + ((v.type === 'plane' || v.type === 'heli') ? -yOff : -yOff);

      /* player ring */
      if (v.isPlayer) {
        ctx.strokeStyle = 'rgba(255,214,120,0.8)';
        ctx.lineWidth = 1.4 / zoom;
        ctx.setLineDash([7 / zoom, 6 / zoom]);
        ctx.lineDashOffset = battle.time * 14;
        ctx.beginPath();
        ctx.arc(x, y + yOff, v.def.hitRadius + 14 / zoom, 0, U.TAU);
        ctx.stroke();
        ctx.setLineDash([]);
      }

      ctx.fillStyle = 'rgba(3,10,14,0.68)';
      ctx.fillRect(x - barW / 2, y, barW, barH);
      const ratio = U.clamp(v.hp / v.maxHp, 0, 1);
      ctx.fillStyle = v.isPlayer ? '#ffd166' : tc;
      ctx.fillRect(x - barW / 2, y, barW * ratio, barH);
      ctx.strokeStyle = 'rgba(220,235,240,0.25)';
      ctx.lineWidth = 1 / zoom;
      ctx.strokeRect(x - barW / 2, y, barW, barH);

      /* module warning dots */
      let mx = x + barW / 2 + 4 / zoom;
      for (const m of v.moduleList) {
        if (m.broken) {
          ctx.fillStyle = '#ff7a5c';
          ctx.beginPath();
          ctx.arc(mx, y + barH / 2, 2.2 / zoom, 0, U.TAU);
          ctx.fill();
          mx += 6 / zoom;
        }
      }

      ctx.font = `600 ${10.5 / zoom}px Bahnschrift, Segoe UI, sans-serif`;
      ctx.textAlign = 'center';
      ctx.fillStyle = v.isPlayer ? '#ffe3a1' : U.rgba(tc, 0.9);
      const name = v.isPlayer ? 'KOMUTAN' : v.name;
      ctx.fillText(name, x, y - 5 / zoom);
    }
  };

  /* ------------------------------------------------------------------ */
  Renderer.drawProjectile = function (ctx, p, battle) {
    if (!battle.inView(p.x, p.y, 90)) return;
    ctx.save();
    if (p.kind === 'torpedo') {
      ctx.fillStyle = 'rgba(215,245,252,0.25)';
      ctx.beginPath();
      ctx.ellipse(p.x - Math.cos(p.angle) * 15, p.y - Math.sin(p.angle) * 15, 18, 4, p.angle, 0, U.TAU);
      ctx.fill();
      ctx.translate(p.x, p.y);
      ctx.rotate(p.angle);
      ctx.fillStyle = 'rgba(25,35,40,0.9)';
      ctx.beginPath();
      ctx.ellipse(0, 0, 9, 2.6, 0, 0, U.TAU);
      ctx.fill();
      ctx.fillStyle = 'rgba(210,235,240,0.7)';
      ctx.fillRect(-8, -2.2, 2, 4.4);
    } else if (p.kind === 'bomb') {
      ctx.translate(p.x, p.y);
      ctx.rotate(p.angle);
      ctx.fillStyle = 'rgba(25,28,28,0.95)';
      ctx.beginPath();
      ctx.ellipse(0, 0, 7, 3.4, 0, 0, U.TAU);
      ctx.fill();
      ctx.fillStyle = 'rgba(160,160,145,0.8)';
      ctx.beginPath();
      ctx.moveTo(-5, 0);
      ctx.lineTo(-8, -4);
      ctx.lineTo(-7, 0);
      ctx.lineTo(-8, 4);
      ctx.closePath();
      ctx.fill();
      ctx.strokeStyle = 'rgba(255,170,80,0.4)';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.arc(0, 0, 12 + Math.sin(battle.time * 12) * 2, 0, U.TAU);
      ctx.stroke();
    } else if (p.kind === 'rocket') {
      ctx.strokeStyle = 'rgba(255,160,70,0.25)';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(p.x - Math.cos(p.angle) * 28, p.y - Math.sin(p.angle) * 28);
      ctx.lineTo(p.x, p.y);
      ctx.stroke();
      ctx.fillStyle = 'rgba(255,220,140,0.95)';
      ctx.beginPath();
      ctx.arc(p.x, p.y, 2.6, 0, U.TAU);
      ctx.fill();
    } else if (p.kind === 'mg' || p.kind === 'auto') {
      ctx.strokeStyle = p.kind === 'mg' ? 'rgba(255,235,170,0.5)' : 'rgba(255,215,130,0.55)';
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.moveTo(p.x - Math.cos(p.angle) * 22, p.y - Math.sin(p.angle) * 22);
      ctx.lineTo(p.x, p.y);
      ctx.stroke();
      ctx.fillStyle = '#ffe9a8';
      ctx.beginPath();
      ctx.arc(p.x, p.y, 1.7, 0, U.TAU);
      ctx.fill();
    } else {
      const tail = 24;
      const grad = ctx.createLinearGradient(
        p.x - Math.cos(p.angle) * tail, p.y - Math.sin(p.angle) * tail, p.x, p.y
      );
      grad.addColorStop(0, 'rgba(255,210,120,0)');
      grad.addColorStop(0.45, 'rgba(255,196,95,0.35)');
      grad.addColorStop(1, 'rgba(255,245,200,0.95)');
      ctx.strokeStyle = grad;
      ctx.lineWidth = p.kind === 'gun' ? 2.4 : 1.4;
      ctx.beginPath();
      ctx.moveTo(p.x - Math.cos(p.angle) * tail, p.y - Math.sin(p.angle) * tail);
      ctx.lineTo(p.x, p.y);
      ctx.stroke();
      ctx.fillStyle = '#fff2be';
      ctx.beginPath();
      ctx.arc(p.x, p.y, 2, 0, U.TAU);
      ctx.fill();
    }
    ctx.restore();
  };

  /* ------------------------------------------------------------------ */
  Renderer.drawParticle = function (ctx, p, battle) {
    if (p.kind === 'text') return;
    if (!battle.inView(p.x, p.y, p.size + 70)) return;
    const t = p.t;
    const alpha = p.alpha * (1 - t);
    ctx.save();
    if (p.kind === 'wake') {
      ctx.fillStyle = U.rgba(p.color, alpha * 0.5);
      ctx.beginPath();
      ctx.ellipse(p.x, p.y, p.size * 1.6, p.size * 0.5, p.rot || 0, 0, U.TAU);
      ctx.fill();
    } else if (p.kind === 'smoke') {
      ctx.fillStyle = U.rgba(p.color, alpha * 0.55);
      ctx.beginPath();
      ctx.arc(p.x, p.y, p.size, 0, U.TAU);
      ctx.fill();
    } else if (p.kind === 'fire') {
      ctx.globalCompositeOperation = 'lighter';
      const g = ctx.createRadialGradient(p.x, p.y, 0, p.x, p.y, p.size);
      g.addColorStop(0, U.rgba(p.color, alpha));
      g.addColorStop(1, U.rgba('#ff4a10', 0));
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(p.x, p.y, p.size, 0, U.TAU);
      ctx.fill();
    } else if (p.kind === 'splash') {
      ctx.fillStyle = `rgba(190,235,246,${alpha * 0.8})`;
      ctx.beginPath();
      ctx.arc(p.x, p.y, p.size, 0, U.TAU);
      ctx.fill();
    } else if (p.kind === 'spark') {
      ctx.strokeStyle = U.rgba(p.color, alpha);
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.moveTo(p.x, p.y);
      ctx.lineTo(p.x - p.vx * 0.04, p.y - p.vy * 0.04);
      ctx.stroke();
    } else if (p.kind === 'ring') {
      ctx.strokeStyle = U.rgba(p.color, p.alpha * (1 - t) * 0.8);
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.arc(p.x, p.y, p.size, 0, U.TAU);
      ctx.stroke();
    } else if (p.kind === 'flash') {
      ctx.globalCompositeOperation = 'lighter';
      ctx.fillStyle = U.rgba(p.color, alpha);
      ctx.beginPath();
      ctx.arc(p.x, p.y, p.size, 0, U.TAU);
      ctx.fill();
    } else if (p.kind === 'debris') {
      ctx.translate(p.x, p.y);
      ctx.rotate(p.rot);
      ctx.fillStyle = p.color;
      ctx.globalAlpha = Math.min(1, alpha * 1.6);
      ctx.beginPath();
      const pts = p.points || 3;
      for (let i = 0; i < pts; i++) {
        const a = (i / pts) * U.TAU;
        const r = p.size * (0.5 + 0.5 * Math.sin(i * 7 + p.rot * 3));
        if (i === 0) ctx.moveTo(Math.cos(a) * r, Math.sin(a) * r);
        else ctx.lineTo(Math.cos(a) * r, Math.sin(a) * r);
      }
      ctx.closePath();
      ctx.fill();
    } else if (p.kind === 'oil') {
      ctx.fillStyle = `rgba(12,14,14,${alpha * 0.4})`;
      ctx.beginPath();
      ctx.ellipse(p.x, p.y, p.size * 1.8, p.size * 0.8, p.rot, 0, U.TAU);
      ctx.fill();
    } else {
      ctx.fillStyle = U.rgba(p.color, alpha);
      ctx.beginPath();
      ctx.arc(p.x, p.y, p.size, 0, U.TAU);
      ctx.fill();
    }
    ctx.restore();
  };

  Renderer.drawTexts = function (ctx, battle) {
    for (const t of battle.texts) {
      const ageT = t.age / t.life;
      const alpha = 1 - ageT;
      if (alpha <= 0) continue;
      const pos = battle.worldToScreen(t.x, t.y);
      if (pos.x < -100 || pos.y < -50 || pos.x > battle.cssW + 100 || pos.y > battle.cssH + 50) continue;
      ctx.save();
      ctx.globalAlpha = alpha;
      ctx.font = `700 ${t.size}px Bahnschrift, Segoe UI, sans-serif`;
      ctx.textAlign = 'center';
      ctx.lineWidth = 3;
      ctx.strokeStyle = 'rgba(4,10,14,0.75)';
      ctx.strokeText(t.text, pos.x, pos.y);
      ctx.fillStyle = t.color;
      ctx.fillText(t.text, pos.x, pos.y);
      ctx.restore();
    }
  };

  /* ------------------------------------------------------------------ */
  Renderer.drawCrosshair = function (ctx, battle) {
    if (!battle.player.alive || battle.paused || battle.over) return;
    const x = battle.input.mx;
    const y = battle.input.my;
    const p = battle.player;
    const prim = p.primary;
    if (!prim) return;
    const frac = prim.reload > 0 ? 1 - p.primaryTimer / (prim.reload * p.reloadMultiplier) : 1;
    const ready = p.primaryTimer <= 0 && p.canFirePrimary();
    const hover = battle.hoverTarget;
    const col = hover ? '#ff8a7a' : ready ? '#d7f2ff' : '#ffcf7a';

    ctx.save();
    ctx.translate(x, y);
    ctx.strokeStyle = col;
    ctx.fillStyle = col;
    ctx.lineWidth = 1.5;
    ctx.shadowColor = U.rgba(col, 0.55);
    ctx.shadowBlur = 6;

    const gap = 7, len = 7;
    ctx.beginPath();
    ctx.moveTo(-gap - len, 0); ctx.lineTo(-gap, 0);
    ctx.moveTo(gap, 0); ctx.lineTo(gap + len, 0);
    ctx.moveTo(0, -gap - len); ctx.lineTo(0, -gap);
    ctx.moveTo(0, gap); ctx.lineTo(0, gap + len);
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(0, 0, 1.4, 0, U.TAU);
    ctx.fill();

    ctx.globalAlpha = 0.55;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(0, 0, 20, -Math.PI / 2, -Math.PI / 2 + frac * U.TAU);
    ctx.stroke();
    ctx.globalAlpha = 1;

    /* secondary status diamond */
    if (p.secondary) {
      const sReady = p.secondaryTimer <= 0;
      ctx.globalAlpha = sReady ? 0.9 : 0.35;
      ctx.beginPath();
      ctx.moveTo(0, 27);
      ctx.lineTo(4, 31);
      ctx.lineTo(0, 35);
      ctx.lineTo(-4, 31);
      ctx.closePath();
      ctx.strokeStyle = sReady ? '#ffd166' : '#9fb3bd';
      ctx.stroke();
      ctx.globalAlpha = 1;
    }

    /* predicted lead for hovered target */
    if (hover && hover.alive && prim.speed > 0) {
      const dist = U.dist(p.x, p.y, hover.x, hover.y);
      const flight = dist / prim.speed;
      const lx = hover.x + Math.cos(hover.angle) * hover.speed * flight * 0.85;
      const ly = hover.y + Math.sin(hover.angle) * hover.speed * flight * 0.85;
      const sp = battle.worldToScreen(lx, ly);
      ctx.strokeStyle = 'rgba(255,209,102,0.8)';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.arc(sp.x, sp.y, 5, 0, U.TAU);
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(sp.x - 8, sp.y);
      ctx.lineTo(sp.x - 3, sp.y);
      ctx.moveTo(sp.x + 3, sp.y);
      ctx.lineTo(sp.x + 8, sp.y);
      ctx.stroke();
    }

    /* target panel */
    if (hover) {
      const hp = U.clamp(hover.hp / hover.maxHp, 0, 1);
      const pw = 190;
      ctx.shadowBlur = 0;
      ctx.fillStyle = 'rgba(4,12,17,0.78)';
      ctx.fillRect(-pw / 2, 44, pw, 36);
      ctx.strokeStyle = 'rgba(255,120,100,0.35)';
      ctx.strokeRect(-pw / 2, 44, pw, 36);
      ctx.font = '600 11px Bahnschrift, Segoe UI, sans-serif';
      ctx.textAlign = 'left';
      ctx.fillStyle = '#e7f2f7';
      ctx.fillText(`${hover.name}  ·  ${hover.def.role}`, -pw / 2 + 8, 58);
      ctx.fillStyle = 'rgba(255,255,255,0.12)';
      ctx.fillRect(-pw / 2 + 8, 64, pw - 16, 5);
      ctx.fillStyle = hover.team === 'blue' ? TEAM.blue : TEAM.red;
      ctx.fillRect(-pw / 2 + 8, 64, (pw - 16) * hp, 5);
      ctx.fillStyle = 'rgba(200,220,230,0.6)';
      ctx.font = '600 9px Bahnschrift, Segoe UI, sans-serif';
      ctx.textAlign = 'right';
      ctx.fillText(`${Math.round(hp * 100)}%  ·  ${Math.round(U.dist(p.x, p.y, hover.x, hover.y))} m`, pw / 2 - 8, 70);
    }

    /* broken gun warning */
    if (p.modules.weapon.broken) {
      ctx.shadowBlur = 0;
      ctx.font = '700 10px Bahnschrift, Segoe UI, sans-serif';
      ctx.textAlign = 'center';
      ctx.fillStyle = '#ff826b';
      ctx.fillText('BATARYA ARIZASI — Q İLE ONAR', 0, 52);
    }
    ctx.restore();
  };

  /* ------------------------------------------------------------------ */
  Renderer.drawMinimap = function (canvas, battle) {
    const size = 196;
    const dpr = window.devicePixelRatio || 1;
    if (canvas.width !== Math.round(size * dpr)) {
      canvas.width = Math.round(size * dpr);
      canvas.height = Math.round(size * dpr);
    }
    const ctx = canvas.getContext('2d');
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, size, size);

    ctx.save();
    U.roundedRect(ctx, 0, 0, size, size, 7);
    ctx.clip();
    ctx.fillStyle = '#07121a';
    ctx.fillRect(0, 0, size, size);
    const map = battle.map;
    ctx.drawImage(map.thumb, 0, 0, 240, 240, 0, 0, size, size);
    ctx.fillStyle = 'rgba(3,10,15,0.3)';
    ctx.fillRect(0, 0, size, size);

    const sc = (size - 10) / map.width;
    const ox = 5, oy = 5;
    const wx = (x) => ox + x * sc;
    const wy = (y) => oy + y * sc;

    ctx.strokeStyle = 'rgba(150,200,220,0.13)';
    ctx.lineWidth = 1;
    for (let i = 1; i < 3; i++) {
      ctx.beginPath();
      ctx.moveTo(ox + (size - 10) * i / 3, oy);
      ctx.lineTo(ox + (size - 10) * i / 3, oy + size - 10);
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(ox, oy + (size - 10) * i / 3);
      ctx.lineTo(ox + size - 10, oy + (size - 10) * i / 3);
      ctx.stroke();
    }

    /* view rectangle */
    if (battle.player) {
      const vw = (battle.cssW / battle.camera.zoom) * sc;
      const vh = (battle.cssH / battle.camera.zoom) * sc;
      ctx.strokeStyle = 'rgba(230,240,245,0.28)';
      ctx.lineWidth = 1;
      ctx.strokeRect(wx(battle.camera.x) - vw / 2, wy(battle.camera.y) - vh / 2, vw, vh);
    }

    /* zones */
    for (const z of battle.zones) {
      const c = ownerColor(z.owner);
      ctx.fillStyle = U.rgba(c, 0.12);
      ctx.beginPath();
      ctx.arc(wx(z.x), wy(z.y), Math.max(5, z.r * sc), 0, U.TAU);
      ctx.fill();
      ctx.strokeStyle = U.rgba(c, 0.8);
      ctx.lineWidth = 1.2;
      ctx.stroke();
      ctx.fillStyle = U.rgba(c, 0.9);
      ctx.font = '700 8px Bahnschrift, Segoe UI, sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(z.id, wx(z.x), wy(z.y));
    }

    /* wrecks */
    for (const w of battle.wrecks) {
      ctx.fillStyle = 'rgba(80,75,65,0.4)';
      ctx.beginPath();
      ctx.arc(wx(w.x), wy(w.y), 1.4, 0, U.TAU);
      ctx.fill();
    }

    /* vehicles */
    for (const v of battle.vehicles) {
      if (!v.alive) continue;
      const c = teamColor(v.team);
      const x = wx(v.x), y = wy(v.y);
      if (v.isPlayer) {
        ctx.fillStyle = '#ffd166';
        ctx.strokeStyle = 'rgba(255,220,140,0.9)';
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.arc(x, y, 3.4, 0, U.TAU);
        ctx.fill();
        ctx.beginPath();
        ctx.arc(x, y, 5.4, 0, U.TAU);
        ctx.stroke();
      } else {
        ctx.fillStyle = c;
        ctx.beginPath();
        ctx.arc(x, y, 2.1, 0, U.TAU);
        ctx.fill();
      }
      ctx.strokeStyle = U.rgba(c, 0.7);
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(x, y);
      ctx.lineTo(x + Math.cos(v.angle) * 5, y + Math.sin(v.angle) * 5);
      ctx.stroke();
    }
    ctx.restore();

    ctx.strokeStyle = 'rgba(150,205,225,0.3)';
    ctx.lineWidth = 1;
    U.roundedRect(ctx, 0.5, 0.5, size - 1, size - 1, 7);
    ctx.stroke();
  };

  /* ------------------------------------------------------------------ */
  Renderer.drawPreview = function (canvas, def, skinId, time) {
    const w = canvas.clientWidth;
    const h = canvas.clientHeight;
    if (!w || !h) return;
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    if (canvas.width !== Math.round(w * dpr) || canvas.height !== Math.round(h * dpr)) {
      canvas.width = Math.round(w * dpr);
      canvas.height = Math.round(h * dpr);
    }
    const ctx = canvas.getContext('2d');
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, w, h);

    const cat = def.category;
    const isSea = cat === 'ships';
    const isAir = cat === 'planes' || cat === 'helis';

    /* Background */
    if (isSea) {
      const sky = ctx.createLinearGradient(0, 0, 0, h * 0.48);
      sky.addColorStop(0, '#071620');
      sky.addColorStop(0.65, '#0d2a38');
      sky.addColorStop(1, '#123b4a');
      ctx.fillStyle = sky;
      ctx.fillRect(0, 0, w, h * 0.48);
      const sea = ctx.createLinearGradient(0, h * 0.42, 0, h);
      sea.addColorStop(0, '#0a2836');
      sea.addColorStop(1, '#04141d');
      ctx.fillStyle = sea;
      ctx.fillRect(0, h * 0.42, w, h * 0.58);
      ctx.strokeStyle = 'rgba(120,210,235,0.18)';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(0, h * 0.48);
      ctx.lineTo(w, h * 0.48);
      ctx.stroke();
      for (let i = 0; i < 22; i++) {
        const yy = h * 0.52 + (i / 22) * h * 0.5;
        const xx = (i * 173 + time * 8) % (w + 200) - 100;
        ctx.strokeStyle = `rgba(120,205,230,${0.04 + 0.05 * Math.sin(i + time)})`;
        ctx.beginPath();
        ctx.moveTo(xx, yy);
        ctx.lineTo(xx + 70 + (i % 4) * 30, yy);
        ctx.stroke();
      }
      for (let i = 0; i < 26; i++) {
        const x = ((i * 211) % (w + 80)) - 40;
        const y = h * 0.53 + ((i * 97) % (h * 0.44));
        const a = 0.1 + 0.1 * Math.sin(time * 1.5 + i);
        ctx.fillStyle = `rgba(170,235,250,${a})`;
        ctx.beginPath();
        ctx.ellipse(x, y, 9, 2, 0, 0, U.TAU);
        ctx.fill();
      }
    } else if (isAir) {
      const sky = ctx.createLinearGradient(0, 0, 0, h);
      sky.addColorStop(0, '#07121b');
      sky.addColorStop(0.5, '#0e2b3a');
      sky.addColorStop(1, '#163d4e');
      ctx.fillStyle = sky;
      ctx.fillRect(0, 0, w, h);
      const sun = ctx.createRadialGradient(w * 0.78, h * 0.22, 0, w * 0.78, h * 0.22, h * 0.6);
      sun.addColorStop(0, 'rgba(255,196,100,0.22)');
      sun.addColorStop(1, 'rgba(255,160,70,0)');
      ctx.fillStyle = sun;
      ctx.fillRect(0, 0, w, h);
      for (let i = 0; i < 10; i++) {
        const x = ((i * 271 + time * 6) % (w + 300)) - 150;
        const y = h * 0.16 + (i * 67) % (h * 0.62);
        ctx.fillStyle = `rgba(140,190,205,${0.025 + (i % 3) * 0.012})`;
        ctx.beginPath();
        ctx.ellipse(x, y, 100 + (i % 4) * 40, 12 + (i % 3) * 5, 0, 0, U.TAU);
        ctx.fill();
      }
    } else {
      const bg = ctx.createLinearGradient(0, 0, w, h);
      bg.addColorStop(0, '#1c2116');
      bg.addColorStop(0.5, '#2b3020');
      bg.addColorStop(1, '#151a10');
      ctx.fillStyle = bg;
      ctx.fillRect(0, 0, w, h);
      const light = ctx.createRadialGradient(w * 0.5, h * 0.4, 0, w * 0.5, h * 0.4, h * 0.9);
      light.addColorStop(0, 'rgba(226,196,130,0.13)');
      light.addColorStop(1, 'rgba(120,90,40,0)');
      ctx.fillStyle = light;
      ctx.fillRect(0, 0, w, h);
      for (let i = 0; i < 60; i++) {
        const x = (i * 149 + Math.sin(time * 0.6 + i)) % w;
        const y = (i * 83) % h;
        ctx.fillStyle = `rgba(200,190,140,${0.02 + (i % 4) * 0.008})`;
        ctx.beginPath();
        ctx.arc(x, y, 1 + (i % 3), 0, U.TAU);
        ctx.fill();
      }
    }

    /* ground shadow / platform */
    ctx.save();
    ctx.translate(w / 2, h * 0.55);
    ctx.strokeStyle = 'rgba(160,205,220,0.12)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.ellipse(0, h * 0.16, w * 0.36, h * 0.07, 0, 0, U.TAU);
    ctx.stroke();
    const ring = ctx.createRadialGradient(0, 0, 20, 0, 0, Math.min(w, h) * 0.42);
    ring.addColorStop(0, 'rgba(90,180,210,0.05)');
    ring.addColorStop(1, 'rgba(90,180,210,0)');
    ctx.fillStyle = ring;
    ctx.beginPath();
    ctx.arc(0, 0, Math.min(w, h) * 0.42, 0, U.TAU);
    ctx.fill();
    ctx.restore();

    /* vehicle */
    const targetW = w * 0.66;
    const targetH = h * 0.48;
    const ratio = def.type === 'ship' ? 0.34 : def.type === 'tank' ? 0.9 : 0.7;
    const scale = Math.min(targetW / def.length, targetH / (def.length * ratio), 6.5);
    const bob = Math.sin(time * 1.2) * (def.type === 'ship' ? 2.5 : def.type === 'tank' ? 0.8 : 3.2);
    const heading = -0.16 + Math.sin(time * 0.4) * 0.03;
    const fake = {
      def, type: def.type, team: 'blue',
      angle: heading,
      turretAngle: heading + 0.5 + Math.sin(time * 0.7) * 0.35,
      skin: GameData.skinFor(def.category, skinId),
      modules: {
        engine: { broken: false, ratio: 1 },
        steering: { broken: false, ratio: 1 },
        weapon: { broken: false, ratio: 1, hp: 1 },
        magazine: { broken: false, ratio: 1 }
      },
      hitFlash: 0,
      invuln: 0,
      alive: true,
      turretPositions: (function () {
        const ww = def.weapons.primary;
        const arr = { 1: [0.18], 2: [0.3, -0.16], 3: [0.32, 0.04, -0.23], 4: [0.33, 0.15, -0.08, -0.28] };
        return ((arr[Math.min(4, (ww && ww.count) || 1)] || arr[1])).map(f => ({ x: f * def.length, y: 0 }));
      })()
    };

    ctx.save();
    ctx.translate(w / 2, h * 0.54 + bob);
    ctx.rotate(heading * 0.4);
    ctx.scale(scale, scale);

    /* preview wake / dust */
    if (def.type === 'ship') {
      ctx.save();
      ctx.rotate(-heading);
      for (let i = 0; i < 9; i++) {
        const ox = -def.length * 0.55 - i * def.length * 0.2;
        ctx.fillStyle = `rgba(180,230,245,${0.14 - i * 0.013})`;
        ctx.beginPath();
        ctx.ellipse(ox, 0, def.beam * 0.55 + i * 8, def.beam * 0.18 + i * 2, 0, 0, U.TAU);
        ctx.fill();
      }
      ctx.restore();
    } else if (def.type === 'tank') {
      const dg = ctx.createRadialGradient(-def.length * 0.55, 0, 0, -def.length * 0.55, 0, def.length * 0.8);
      dg.addColorStop(0, 'rgba(180,160,110,0.16)');
      dg.addColorStop(1, 'rgba(180,160,110,0)');
      ctx.fillStyle = dg;
      ctx.beginPath();
      ctx.arc(-def.length * 0.55, 0, def.length * 0.8, 0, U.TAU);
      ctx.fill();
    }

    /* use wrapper to draw vehicle at origin */
    fake.x = 0; fake.y = 0;
    Renderer.drawVehicle(ctx, fake, time, { preview: true });
    ctx.restore();

    /* selected glow + corner brackets */
    ctx.save();
    ctx.strokeStyle = 'rgba(255,209,120,0.35)';
    ctx.lineWidth = 1;
    const bx = w * 0.08, by = h * 0.16, bw = w * 0.84, bh = h * 0.72;
    const corner = 22;
    ctx.beginPath();
    ctx.moveTo(bx, by + corner); ctx.lineTo(bx, by); ctx.lineTo(bx + corner, by);
    ctx.moveTo(bx + bw - corner, by); ctx.lineTo(bx + bw, by); ctx.lineTo(bx + bw, by + corner);
    ctx.moveTo(bx + bw, by + bh - corner); ctx.lineTo(bx + bw, by + bh); ctx.lineTo(bx + bw - corner, by + bh);
    ctx.moveTo(bx + corner, by + bh); ctx.lineTo(bx, by + bh); ctx.lineTo(bx, by + bh - corner);
    ctx.stroke();
    ctx.restore();
  };

  window.Renderer2D = Renderer;
})();
