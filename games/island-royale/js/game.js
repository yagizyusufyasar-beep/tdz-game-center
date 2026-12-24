/* ==========================================================================
   ISLAND ROYALE — MAIN GAME LOOP, PLAYER, COMBAT, AI, ZONE & MATCH LOGIC
   ========================================================================== */
(function () {
  'use strict';
  const IR = window.IR, UI = IR.UI, W = IR.World;
  const G = (IR.game = {});
  const T = THREE;
  const PI = Math.PI;
  const UP = new T.Vector3(0, 1, 0);
  const EMPTY_GEO = new T.BufferGeometry();
  const FP_SCALE = 0.78;

  /* ====================================================================== */
  /* GLOBAL STATE                                                           */
  /* ====================================================================== */
  let scene, camera, renderer, canvas;
  let fpView, fpMesh, fpMuzzle;
  let zoneMesh, planeObj = null;
  let lastTime = 0;
  let menuTime = 0;
  const menuFocus = { x: 0, y: 0, z: 0 };

  G.state = 'loading';
  G.mode = 'menu';
  G.time = 0; G.matchTime = 0; G.frame = 0;
  G.paused = false; G.overlay = null; G.over = false; G.pendingEnd = null; G.endInfo = null;
  G.selectedDifficulty = 'normal';
  G.diffKey = 'normal'; G.diff = IR.DIFFICULTIES.normal;
  G.settings = { sensitivity: 1, volume: 0.7, renderScale: 1, camera: 'tps' };
  G.keys = {};
  G.aliveCount = 30;
  G.bots = []; G.vehicles = []; G.airdrops = []; G.tracers = []; G.impacts = []; G.bagMeshes = [];
  G.loot = { nodes: [], byId: new Map(), nextId: 1 };
  G.waypoint = null;
  G.quickHeals = ['bandage', 'firstaid', 'energy', 'medkit'];
  G.airdropTimer = 0; G.airdropCount = 0;
  G.damageFlash = 0; G.shake = 0; G.adsAmt = 0; G.scopedIn = false; G.currentSpread = 0.02;
  G.camSnap = true; G.camFov = 74;
  G.jumpQueued = false; G.interactTarget = null;
  G.lookDX = 0; G.lookDY = 0; G.fpKick = 0; G.swayX = 0; G.swayY = 0; G.fpMuzzleTimer = 0;
  G.godMode = false;
  G.pointerLocked = false;

  G.plane = {
    pos: new T.Vector3(), prevPos: new T.Vector3(), start: { x: 0, z: 0 }, end: { x: 0, z: 0 },
    dir: { x: 1, z: 0 }, perp: { x: 0, z: 1 }, offset: 0, speed: 56, t: 0, y: 285, duration: 27.2, autoJump: 17.6,
    jumpOpen: 2.4, yaw: 0, playerLeft: false, mesh: null, props: []
  };
  G.zone = {
    started: false, phaseIndex: 0, center: { x: 0, z: 0 }, currentR: IR.INITIAL_ZONE_RADIUS,
    nextCenter: { x: 0, z: 0 }, nextR: 380, timeLeft: 42, shrinking: false, shrinkT: 0, shrinkDur: 0,
    fromCenter: { x: 0, z: 0 }, fromR: IR.INITIAL_ZONE_RADIUS, final: false, dps: 0.8, warned10: false
  };

  const player = (G.player = {
    model: null, pos: new T.Vector3(), vel: new T.Vector3(), moveVel: { x: 0, z: 0 },
    yaw: 0, pitch: 0, camMode: 'tps', onGround: false, crouch: false, sprinting: false, movingFast: false,
    hp: 100, boost: 0, alive: false, chuteOpen: false, vehicle: null,
    weapons: [null, null], activeSlot: 0, gear: { helmet: null, vest: null, backpack: null }, inventory: [],
    healing: null, reloading: null, cooldown: 0, triggerHeld: false, adsHeld: false,
    stats: { kills: 0, damage: 0, shots: 0, hits: 0, looted: 0, distance: 0, damageTaken: 0, headshots: 0 },
    zoneTick: 0, stepPhase: 0, stepAcc: 0, water: false, lastDamageTime: -99, lastAttacker: null,
    freefallTime: 0, _noWeaponHintT: -9, _dryT: -9
  });

  /* ====================================================================== */
  /* SMALL HELPERS                                                          */
  /* ====================================================================== */
  const _v1 = new T.Vector3(), _v2 = new T.Vector3(), _v3 = new T.Vector3();
  const _camDir = new T.Vector3(), _rightV = new T.Vector3();
  const _etVec = new T.Vector3();
  function clamp(v, a, b) { return v < a ? a : v > b ? b : v; }
  function rand() { return Math.random(); }
  function rr(a, b) { return a + Math.random() * (b - a); }
  function activeWeapon() { return player.weapons[player.activeSlot] || null; }
  G.activeWeapon = activeWeapon;
  function hasKey(code) { return !!G.keys[code]; }
  function botModelMuzzle(bot) {
    // returns a fresh Vector3 at the bot's gun muzzle
    const m = bot.model;
    if (!m) return new T.Vector3(bot.pos.x, bot.pos.y + 1.3, bot.pos.z);
    m.root.updateMatrixWorld(true);
    return m.holder.localToWorld(new T.Vector3(0, 0.056, IR.WEAPON_MUZZLE[bot.weaponId] || -0.55));
  }
  function setBodyMode(mode) {
    G.mode = mode;
    document.body.classList.remove('mode-menu', 'mode-plane', 'mode-drop', 'mode-ground', 'mode-vehicle', 'mode-dead', 'mode-ended');
    document.body.classList.add('mode-' + mode);
    if (mode !== 'ground') { document.body.classList.remove('ads', 'scoped'); G.scopedIn = false; }
  }

  /* ====================================================================== */
  /* RENDERER / WORLD BOOT                                                  */
  /* ====================================================================== */
  function setupRenderer() {
    canvas = document.getElementById('game-canvas');
    renderer = new T.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.75) * G.settings.renderScale);
    renderer.setSize(window.innerWidth, window.innerHeight, false);
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = T.PCFSoftShadowMap;
    renderer.toneMapping = T.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.04;
    scene = new T.Scene();
    scene.fog = new T.Fog(0xbfe0ed, 280, 1350);
    camera = new T.PerspectiveCamera(68, window.innerWidth / window.innerHeight, 0.06, 3200);
    camera.rotation.order = 'YXZ';
    scene.add(camera);
    G.scene = scene; G.camera = camera; G.renderer = renderer; G.canvas = canvas;
    window.addEventListener('resize', onResize);
  }

  function onResize() {
    if (!renderer || !camera) return;
    camera.aspect = window.innerWidth / window.innerHeight;
    camera.updateProjectionMatrix();
    renderer.setSize(window.innerWidth, window.innerHeight, false);
    if (UI.refreshCompassCenter) UI.refreshCompassCenter();
  }

  function applyRenderScale() {
    if (!renderer) return;
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.75) * G.settings.renderScale);
    renderer.setSize(window.innerWidth, window.innerHeight, false);
  }
  G.applyRenderScale = applyRenderScale;

  function buildPlaneMesh() {
    const group = new T.Group();
    const b = new IR.GeoBuilder();
    const body = '#6e7f7a', bodyD = '#586863', bodyL = '#87958f', dark = '#333d3f', glass = '#1d2b34', accent = '#d09a3a', tire = '#1c1f20';
    // fuselage along Z, forward -Z
    b.addCylinder(0, 0, 1.2, 2.05, 2.05, 19.5, body, 12, 0, PI / 2, 0);
    b.addCone(0, -0.15, -9.85, 2.0, 3.4, body, 12, 0, -PI / 2, 0);
    b.addCone(0, 0.75, 12.4, 1.55, 4.4, bodyD, 12, 0, PI / 2, 0);
    // stripes
    b.addCylinder(0, -1.9, 1.0, 0.1, 0.1, 14, accent, 4, 0, PI / 2, PI / 4);
    // cockpit
    b.addBox(0, 1.55, -8.15, 2.15, 0.55, 1.5, glass);
    b.addBox(0, 1.25, -9.0, 1.55, 0.45, 1.0, glass);
    b.addBox(0, 2.05, -7.6, 1.65, 0.35, 1.1, bodyD);
    // side windows
    for (let i = 0; i < 4; i++) {
      b.addBox(2.08, 0.65, -5.5 + i * 1.5, 0.05, 0.34, 0.52, glass);
      b.addBox(-2.08, 0.65, -5.5 + i * 1.5, 0.05, 0.34, 0.52, glass);
    }
    // wings
    b.addBox(0, 1.15, -0.6, 35, 0.55, 4.9, body);
    b.addBox(0, 1.45, -0.6, 35.2, 0.12, 1.2, bodyL);
    b.addBox(-15.5, 1.17, 0.2, 3.8, 0.48, 3.3, bodyD);
    b.addBox(15.5, 1.17, 0.2, 3.8, 0.48, 3.3, bodyD);
    for (const sx of [-1, 1]) {
      b.addBox(sx * 15.5, 1.15, 1.9, 3.6, 0.32, 1.1, accent);
      // engine pylons
      b.addBox(sx * 5.6, 0.8, -2.7, 1.35, 1.5, 4.4, body);
      b.addBox(sx * 11.0, 0.8, -2.7, 1.35, 1.5, 4.4, body);
      b.addBox(sx * 5.6, 1.6, -2.7, 1.0, 0.2, 3.8, bodyL);
      b.addBox(sx * 11.0, 1.6, -2.7, 1.0, 0.2, 3.8, bodyL);
      b.addBox(sx * 5.6, 0.25, -3.8, 1.1, 0.35, 1.6, dark);
      b.addBox(sx * 11.0, 0.25, -3.8, 1.1, 0.35, 1.6, dark);
    }
    // tail
    b.addBox(0, 5.25, 10.65, 0.5, 5.6, 3.7, body);
    b.addBox(0, 8.0, 11.15, 0.55, 0.55, 2.6, accent);
    b.addBox(0, 3.3, 11.35, 12.8, 0.42, 2.9, body);
    b.addBox(0, 3.35, 12.85, 5.0, 0.4, 0.1, dark);
    // little wingtip nav lights
    b.addBox(-17.55, 1.2, -0.1, 0.35, 0.3, 0.7, '#ff5a4a');
    b.addBox(17.55, 1.2, -0.1, 0.35, 0.3, 0.7, '#6bff8f');
    const mesh = b.build(IR.materials.vertex);
    mesh.castShadow = false; mesh.receiveShadow = false;
    group.add(mesh);
    // propellers
    const props = [];
    const propPositions = [[-5.6, 0.8, -5.05], [5.6, 0.8, -5.05], [-11.0, 0.8, -5.05], [11.0, 0.8, -5.05]];
    for (const [px, py, pz] of propPositions) {
      const pb = new IR.GeoBuilder();
      pb.addCylinder(0, 0, 0, 0.28, 0.34, 0.5, dark, 8, 0, PI / 2, 0);
      pb.addBox(0, 0, 0.05, 0.26, 3.7, 0.07, '#202426');
      pb.addBox(0, 0, 0.05, 3.7, 0.26, 0.07, '#202426');
      pb.addBox(0, 0, 0.05, 0.2, 3.6, 0.06, '#2d3235', 0, 0, PI / 4);
      pb.addBox(0, 0, 0.05, 0.2, 3.6, 0.06, '#2d3235', 0, 0, -PI / 4);
      pb.addSphere(0, 0, -0.28, 0.28, 0.28, 0.36, '#5d6662', 8, 6);
      const prop = new T.Mesh(pb.build(IR.materials.vertex).geometry, IR.materials.vertex);
      prop.position.set(px, py, pz);
      group.add(prop); props.push(prop);
    }
    group.visible = false;
    scene.add(group);
    planeObj = { group, props };
    G.plane.mesh = group;
    G.plane.props = props;
  }

  function createZoneMesh() {
    const geo = new T.CylinderGeometry(1, 1, 310, 72, 1, true);
    geo.translate(0, 155, 0);
    const mat = new T.ShaderMaterial({
      transparent: true, depthWrite: false, side: T.DoubleSide, blending: T.NormalBlending, fog: false,
      uniforms: { uTime: { value: 0 }, uColor: { value: new T.Color(0x2f9dff) }, uIntensity: { value: 1 }, uCam: { value: new T.Vector3() } },
      vertexShader: `
        varying vec2 vUv; varying vec3 vWorld;
        void main(){ vUv = uv; vec4 wp = modelMatrix * vec4(position, 1.0); vWorld = wp.xyz; gl_Position = projectionMatrix * viewMatrix * wp; }`,
      fragmentShader: `
        uniform float uTime; uniform vec3 uColor; uniform float uIntensity; uniform vec3 uCam; varying vec2 vUv; varying vec3 vWorld;
        void main(){
          float h = vUv.y;
          float bands = smoothstep(0.42, 0.5, abs(fract(h * 22.0 - uTime * 0.16) - 0.5));
          float sweep = smoothstep(0.47, 0.5, abs(fract(vUv.x * 46.0 + sin(h * 18.0 + uTime * 0.8) * 0.1 - uTime * 0.06) - 0.5));
          float fade = (1.0 - smoothstep(0.48, 1.0, h)) * smoothstep(0.0, 0.04, h);
          float dist = distance(uCam, vWorld);
          float nearF = max(0.1, 1.0 - smoothstep(100.0, 620.0, dist));
          float a = (0.12 + bands * 0.085 + sweep * 0.05) * fade * uIntensity * nearF;
          vec3 col = uColor * (0.7 + bands * 0.55 + sweep * 0.4);
          gl_FragColor = vec4(col, a);
        }`
    });
    const mesh = new T.Mesh(geo, mat);
    mesh.position.y = -4;
    mesh.renderOrder = 4;
    mesh.frustumCulled = false;
    mesh.visible = false;
    scene.add(mesh);
    zoneMesh = mesh;
  }

  function initDynamicVisuals() {
    // player avatar
    player.model = new IR.PlayerModel();
    scene.add(player.model.root);
    player.model.root.visible = false;
    // first-person weapon view
    fpView = new T.Group();
    fpMesh = new T.Mesh(EMPTY_GEO, IR.materials.viewmodel);
    fpMesh.frustumCulled = false;
    fpMesh.scale.setScalar(FP_SCALE);
    fpView.add(fpMesh);
    fpMuzzle = IR.makeMuzzleSprite();
    fpMuzzle.scale.setScalar(0.3);
    fpView.add(fpMuzzle);
    // subtle warm fill so the weapon reads clearly in first-person (kept always in the scene at 0 intensity to avoid shader recompiles)
    const fpLight = new T.PointLight(0xfff1dc, 0.0, 3.2, 2);
    fpLight.position.set(0.22, 0.12, 0.28);
    camera.add(fpLight);
    G.fpLight = fpLight;
    fpView.visible = false;
    camera.add(fpView);
    G.fpView = fpView; G.fpMesh = fpMesh; G.fpMuzzle = fpMuzzle;
    buildPlaneMesh();
    createZoneMesh();
    initLootAssets();
  }

  /* ====================================================================== */
  /* FX: TRACERS, IMPACTS, TEXTURES                                         */
  /* ====================================================================== */
  function makeRadialTexture(inner, outer) {
    const c = document.createElement('canvas'); c.width = c.height = 64;
    const g = c.getContext('2d');
    const gr = g.createRadialGradient(32, 32, 2, 32, 32, 31);
    gr.addColorStop(0, inner); gr.addColorStop(0.5, outer); gr.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = gr; g.fillRect(0, 0, 64, 64);
    return new T.CanvasTexture(c);
  }
  let dustTex = null, smokeTex = null, glowTex = null;
  const glowMats = {};
  function initFXTextures() {
    if (dustTex) return;
    dustTex = makeRadialTexture('rgba(255,255,255,.95)', 'rgba(255,255,255,.45)');
    glowTex = makeRadialTexture('rgba(255,255,255,.95)', 'rgba(255,255,255,.3)');
    // smoke texture = a few overlapping puffs
    const c = document.createElement('canvas'); c.width = c.height = 128;
    const g = c.getContext('2d');
    for (let i = 0; i < 8; i++) {
      const x = 40 + Math.random() * 48, y = 44 + Math.random() * 42, r = 20 + Math.random() * 22;
      const gr = g.createRadialGradient(x, y, 1, x, y, r);
      gr.addColorStop(0, 'rgba(255,255,255,.55)'); gr.addColorStop(1, 'rgba(255,255,255,0)');
      g.fillStyle = gr; g.beginPath(); g.arc(x, y, r, 0, 6.28); g.fill();
    }
    smokeTex = new T.CanvasTexture(c);
    for (let r = 1; r <= 5; r++) {
      glowMats[r] = new T.SpriteMaterial({ map: glowTex, color: IR.RARITY[r].hex, transparent: true, opacity: 0.42 + r * 0.03, depthWrite: false, blending: T.AdditiveBlending });
    }
  }

  function spawnTracer(from, to, color, life, opacity) {
    if (!from || !to) return;
    if (G.tracers.length > 80) {
      const old = G.tracers.shift(); scene.remove(old.line); old.line.geometry.dispose(); old.line.material.dispose();
    }
    const geo = new T.BufferGeometry().setFromPoints([from.clone(), to.clone()]);
    const mat = new T.LineBasicMaterial({ color: color || 0xffe2a0, transparent: true, opacity: opacity === undefined ? 0.85 : opacity, blending: T.AdditiveBlending, depthWrite: false });
    const line = new T.Line(geo, mat);
    line.frustumCulled = false;
    scene.add(line);
    G.tracers.push({ line, life: life || 0.075, max: life || 0.075, opacity: mat.opacity });
  }

  function spawnImpact(x, y, z, color, flesh) {
    if (!dustTex) return;
    if (G.impacts.length > 36) {
      const old = G.impacts.shift(); scene.remove(old.sprite); old.sprite.material.dispose();
    }
    const mat = new T.SpriteMaterial({ map: dustTex, color: flesh ? 0xb33a32 : (color || 0xd6c59d), transparent: true, opacity: 0.85, depthWrite: false });
    const sp = new T.Sprite(mat);
    const sc = flesh ? 0.35 : rr(0.28, 0.46);
    sp.position.set(x, y, z); sp.scale.set(sc, sc, 1);
    scene.add(sp);
    G.impacts.push({ sprite: sp, life: 0.26, max: 0.26, grow: flesh ? 1.8 : 2.8, base: sc, vy: flesh ? 0.2 : 0.7 });
  }

  function updateFX(dt) {
    // tracers
    for (let i = G.tracers.length - 1; i >= 0; i--) {
      const t = G.tracers[i]; t.life -= dt;
      if (t.life <= 0) {
        scene.remove(t.line); t.line.geometry.dispose(); t.line.material.dispose();
        G.tracers.splice(i, 1);
      } else {
        t.line.material.opacity = t.opacity * (t.life / t.max);
      }
    }
    // impacts
    for (let i = G.impacts.length - 1; i >= 0; i--) {
      const im = G.impacts[i]; im.life -= dt;
      if (im.life <= 0) {
        scene.remove(im.sprite); im.sprite.material.dispose();
        G.impacts.splice(i, 1);
      } else {
        const u = 1 - im.life / im.max;
        const sc = im.base * (1 + u * im.grow);
        im.sprite.scale.set(sc, sc, 1);
        im.sprite.material.opacity = (1 - u) * 0.85;
        im.sprite.position.y += im.vy * dt;
      }
    }
    // airdrop smoke
    for (const a of G.airdrops) {
      if (a.state !== 'landed' || !a.smoke) continue;
      for (const s of a.smoke) {
        const t = ((G.time * s.rate + s.phase) % 1 + 1) % 1;
        s.sprite.position.set(Math.sin(s.phase * 9.1 + t * 4.5) * (0.3 + t * 2.6), 1.0 + t * 13.5, Math.cos(s.phase * 6.3 + t * 3.2) * (0.3 + t * 2.1));
        const sc = 1.5 + t * 5.4;
        s.sprite.scale.set(sc, sc, 1);
        s.sprite.material.opacity = (1 - t) * (t < 0.08 ? t / 0.08 : 1) * (a.opened ? 0.3 : 0.62);
      }
    }
  }

  /* ====================================================================== */
  /* LOOT: VISUALS, ROLLING, SPAWNING, PICKING UP                           */
  /* ====================================================================== */
  const lootGeoCache = new Map();
  function initLootAssets() { initFXTextures(); }

  function shadeColor(hex, amt) {
    const c = new T.Color(hex); const hsl = { h: 0, s: 0, l: 0 }; c.getHSL(hsl);
    c.setHSL(hsl.h, hsl.s, clamp(hsl.l + amt, 0, 1)); return '#' + c.getHexString();
  }

  function buildLootGeo(id) {
    const key = id;
    if (lootGeoCache.has(key)) return lootGeoCache.get(key);
    const b = new IR.GeoBuilder();
    if (IR.AMMO[id]) {
      const col = IR.AMMO[id].color;
      const hex = '#' + new T.Color(col).getHexString();
      b.addBox(0, 0.13, 0, 0.48, 0.26, 0.32, hex);
      b.addBox(0, 0.275, 0, 0.5, 0.045, 0.34, shadeColor(hex, 0.12));
      b.addBox(-0.17, 0.135, 0, 0.035, 0.27, 0.33, shadeColor(hex, -0.18));
      b.addBox(0.17, 0.135, 0, 0.035, 0.27, 0.33, shadeColor(hex, -0.18));
      b.addBox(0, 0.302, 0, 0.2, 0.015, 0.12, '#e9dfc8');
      for (let i = 0; i < 3; i++) b.addCylinder(-0.07 + i * 0.07, 0.325, 0.02, 0.025, 0.025, 0.08, '#d8b25c', 6, 0, 0.35, 0);
    } else {
      const def = IR.ITEMS[id];
      const kind = def ? def.kind : 'crate';
      if (kind === 'heal' || kind === 'boost') {
        if (id === 'bandage') {
          b.addCylinder(0, 0.11, 0, 0.105, 0.105, 0.34, '#efe8d8', 10, 0, 0, PI / 2);
          b.addCylinder(0, 0.11, 0, 0.108, 0.108, 0.07, '#c94c42', 10, 0, 0, PI / 2);
          b.addCylinder(0, 0.11, 0.17, 0.106, 0.106, 0.015, '#d8d2c2', 10, 0, 0, PI / 2);
        } else if (id === 'firstaid') {
          b.addBox(0, 0.13, 0, 0.42, 0.26, 0.32, '#e9e4dc');
          b.addBox(0, 0.272, 0, 0.43, 0.03, 0.33, '#c9c2b5');
          b.addBox(0, 0.29, 0, 0.22, 0.02, 0.07, '#cf3f3a'); b.addBox(0, 0.29, 0, 0.07, 0.02, 0.22, '#cf3f3a');
          b.addBox(0, 0.13, 0, 0.06, 0.27, 0.33, '#a6a097');
        } else if (id === 'medkit') {
          b.addBox(0, 0.15, 0, 0.5, 0.3, 0.36, '#d6dedb');
          b.addBox(0, 0.31, 0, 0.51, 0.035, 0.37, '#b9c4c1');
          b.addBox(0, 0.333, 0, 0.26, 0.02, 0.08, '#d6403a'); b.addBox(0, 0.333, 0, 0.08, 0.02, 0.26, '#d6403a');
          b.addBox(0, 0.15, 0, 0.07, 0.31, 0.37, '#7c8987');
          b.addBox(-0.14, 0.18, -0.185, 0.1, 0.08, 0.02, '#e6c467'); b.addBox(0.14, 0.18, -0.185, 0.1, 0.08, 0.02, '#e6c467');
        } else if (id === 'energy') {
          b.addCylinder(0, 0.145, 0, 0.085, 0.09, 0.29, '#e8a931', 10);
          b.addCylinder(0, 0.145, 0, 0.092, 0.092, 0.07, '#3b444a', 10);
          b.addCylinder(0, 0.305, 0, 0.072, 0.082, 0.035, '#cfd4d5', 10);
          b.addBox(0, 0.15, -0.088, 0.09, 0.09, 0.02, '#f5e7c5');
          b.addBox(0, 0.15, -0.099, 0.035, 0.07, 0.015, '#db5a34');
        } else { // painkiller
          b.addCylinder(0, 0.1, 0, 0.082, 0.09, 0.2, '#e7dfd0', 10);
          b.addCylinder(0, 0.225, 0, 0.086, 0.086, 0.055, '#d4812d', 10);
          b.addCylinder(0, 0.105, 0, 0.095, 0.095, 0.1, '#d48a3c', 10);
          b.addBox(0, 0.11, -0.098, 0.09, 0.07, 0.015, '#f7f0e2');
        }
      } else {
        // gear
        const m = /^([a-z]+)(\d)$/.exec(id) || [null, 'helmet', 1];
        const kind2 = m[1], lvl = parseInt(m[2], 10) || 1;
        if (kind2 === 'helmet') {
          const col = ['#3a3f44', '#4a553f', '#2b3135'][lvl - 1];
          b.addSphere(0, 0.16, 0, 0.25, 0.2, 0.27, col, 10, 7);
          b.addBox(0, 0.075, 0, 0.5, 0.055, 0.56, shadeColor(col, -0.08));
          b.addBox(0, 0.13, -0.265, 0.42, 0.06, 0.06, shadeColor(col, 0.1));
          if (lvl >= 2) { b.addBox(-0.245, 0.09, 0.02, 0.06, 0.12, 0.34, shadeColor(col, 0.04)); b.addBox(0.245, 0.09, 0.02, 0.06, 0.12, 0.34, shadeColor(col, 0.04)); }
          if (lvl >= 3) b.addBox(0, 0.08, -0.275, 0.35, 0.09, 0.05, '#151b1f');
        } else if (kind2 === 'vest') {
          const col = ['#4a4e54', '#495a43', '#2c3337'][lvl - 1];
          b.addBox(0, 0.1, 0, 0.56, 0.2, 0.46, col);
          b.addBox(0, 0.215, -0.06, 0.42, 0.04, 0.34, shadeColor(col, 0.08));
          b.addBox(-0.2, 0.16, 0.14, 0.09, 0.12, 0.2, shadeColor(col, -0.06));
          b.addBox(0.2, 0.16, 0.14, 0.09, 0.12, 0.2, shadeColor(col, -0.06));
          if (lvl >= 3) { b.addBox(0, 0.22, -0.15, 0.3, 0.05, 0.16, '#58636b'); b.addBox(0, 0.22, 0.12, 0.3, 0.05, 0.16, '#58636b'); }
        } else { // backpack
          const col = ['#6f5a3f', '#475d45', '#343b41'][lvl - 1];
          b.addBox(0, 0.19, 0, 0.42, 0.38, 0.3, col);
          b.addBox(0, 0.39, 0, 0.43, 0.05, 0.31, shadeColor(col, -0.1));
          b.addBox(-0.16, 0.19, -0.158, 0.07, 0.3, 0.03, shadeColor(col, 0.1));
          b.addBox(0.16, 0.19, -0.158, 0.07, 0.3, 0.03, shadeColor(col, 0.1));
          b.addBox(0, 0.17, -0.165, 0.22, 0.16, 0.035, shadeColor(col, -0.08));
          if (lvl >= 2) b.addCylinder(0, 0.42, 0.02, 0.075, 0.075, 0.38, '#8a7b63', 8, 0, 0, PI / 2);
          if (lvl >= 3) { b.addBox(0, 0.18, -0.19, 0.15, 0.1, 0.04, '#57636a'); b.addCylinder(0.16, 0.31, 0.02, 0.06, 0.06, 0.3, '#3f4a45', 8, 0, 0, PI / 2); }
        }
      }
    }
    const geo = b.build(IR.materials.vertex).geometry;
    lootGeoCache.set(key, geo);
    return geo;
  }

  function buildLootVisual(node) {
    const group = new T.Group();
    group.position.set(node.x, node.y, node.z);
    group.rotation.y = node.rot || 0;
    let obj;
    if (node.weapon) {
      obj = new T.Mesh(IR.getWeaponGeometry(node.weapon), IR.materials.vertex);
      obj.rotation.z = PI / 2;
      obj.position.y = 0.1;
      obj.scale.setScalar(1.16);
      group.add(obj);
    } else {
      obj = new T.Mesh(buildLootGeo(node.itemId), IR.materials.vertex);
      group.add(obj);
    }
    obj.castShadow = false; obj.receiveShadow = false;
    if (node.rarity >= 2 && glowMats[node.rarity]) {
      const glow = new T.Sprite(glowMats[node.rarity]);
      const s = node.rarity >= 4 ? 1.0 : 0.72;
      glow.position.set(0, node.weapon ? 0.16 : 0.24, 0);
      glow.scale.set(s, s, 1);
      group.add(glow);
      node.glow = glow;
    }
    return group;
  }

  function spawnLootNode(spec) {
    // spec: {itemId, count, weapon, mag, rarity, x, y, z, rot}
    const id = G.loot.nextId++;
    const node = {
      id, itemId: spec.itemId, count: spec.count || 1, weapon: spec.weapon || null, mag: spec.mag || 0,
      rarity: spec.rarity, x: spec.x, y: spec.y, z: spec.z, rot: spec.rot === undefined ? Math.random() * 6.28 : spec.rot,
      active: true, mesh: null, glow: null, source: spec.source || 'world'
    };
    if (node.weapon) { node.rarity = spec.rarity || IR.WEAPONS[node.weapon].rarity; }
    else if (!node.rarity) node.rarity = itemInfoRarity(node.itemId);
    node.mesh = buildLootVisual(node);
    scene.add(node.mesh);
    G.loot.nodes.push(node);
    G.loot.byId.set(id, node);
    return node;
  }
  G.spawnLootNode = spawnLootNode;

  function itemInfoRarity(id) {
    if (IR.WEAPONS[id]) return IR.WEAPONS[id].rarity;
    if (IR.AMMO[id]) return IR.AMMO[id].rarity;
    if (IR.ITEMS[id]) return IR.ITEMS[id].rarity;
    return 1;
  }
  function itemDisplayName(node) {
    if (node.weapon) return IR.WEAPONS[node.weapon].name;
    if (IR.AMMO[node.itemId]) return IR.AMMO[node.itemId].name + ' Rounds';
    if (IR.ITEMS[node.itemId]) return IR.ITEMS[node.itemId].name;
    return 'Item';
  }
  G.itemDisplayName = itemDisplayName;

  function consumeLootNode(node) {
    if (!node || !node.active) return;
    node.active = false;
    if (node.mesh) { scene.remove(node.mesh); node.mesh = null; }
    G.loot.byId.delete(node.id);
    if (G.overlay === 'inventory') UI.renderInventory();
  }
  G.consumeLootNode = consumeLootNode;

  function clearLoot() {
    for (const n of G.loot.nodes) { if (n.mesh) scene.remove(n.mesh); }
    G.loot.nodes = []; G.loot.byId.clear(); G.loot.nextId = 1;
    for (const m of G.bagMeshes) scene.remove(m);
    G.bagMeshes = [];
  }

  function makeWeaponSpec(id, magFrac) {
    const d = IR.WEAPONS[id];
    return { itemId: id, weapon: id, count: 1, mag: Math.max(1, Math.round(d.mag * (magFrac === undefined ? rr(0.6, 1) : magFrac))), rarity: d.rarity };
  }

  function rollWeaponForRarity(r) {
    const list = IR.GROUND_WEAPONS;
    const w = list.map((id) => {
      const d = IR.WEAPONS[id];
      return 1 / (1 + Math.abs(d.rarity - r) * 1.55) + 0.035 + (d.rarity === r ? 0.5 : 0);
    });
    return list[IR.weightedPick(w)];
  }
  function rollBotWeapon() {
    return IR.weightedPick({ p92: 10, s686: 10, ump45: 20, vector: 8, m416: 22, akm: 20, mini14: 6, kar98k: 4 });
  }

  function rollLoot(boost) {
    const b = clamp(boost || 0, -0.5, 1.5);
    const w = [44 * Math.max(0.25, 1 - b * 0.55), 32 * Math.max(0.4, 1 - b * 0.18), 17 * (1 + b * 1.15), 5.8 * (1 + b * 2.1), 1.2 * (1 + b * 2.8)];
    const r = IR.weightedPick(w) + 1;
    const cat = IR.weightedPick({ weapon: 30, ammo: 26, heal: 21, armor: 12, backpack: 6, boost: 5 });
    if (cat === 'weapon') return makeWeaponSpec(rollWeaponForRarity(r));
    if (cat === 'ammo') {
      const type = IR.weightedPick({ '9mm': 20, '.45': 20, '5.56': 25, '7.62': 25, '12g': 14 });
      return { itemId: type, count: IR.AMMO[type].pickup };
    }
    if (cat === 'boost') return { itemId: Math.random() < 0.62 ? 'energy' : 'painkiller', count: 1 };
    if (cat === 'heal') {
      const t = Math.random();
      if (t < 0.36) return { itemId: 'bandage', count: Math.random() < 0.45 ? 2 : 1 };
      if (t < 0.66) return { itemId: 'firstaid', count: 1 };
      if (t < 0.87 || r < 4) return { itemId: 'energy', count: 1 };
      if (t < 0.95) return { itemId: 'painkiller', count: 1 };
      return { itemId: 'medkit', count: 1 };
    }
    if (cat === 'armor') {
      const kind = Math.random() < 0.5 ? 'helmet' : 'vest';
      let lvl = 1;
      if (r >= 5) lvl = 3;
      else if (r === 4) lvl = Math.random() < 0.65 ? 3 : 2;
      else if (r === 3) lvl = 2;
      else if (r === 2) lvl = Math.random() < 0.35 ? 2 : 1;
      return { itemId: kind + lvl, count: 1 };
    }
    // backpack
    let lvl = 1;
    if (r >= 5) lvl = 3;
    else if (r === 4) lvl = Math.random() < 0.6 ? 3 : 2;
    else if (r === 3) lvl = 2;
    else if (r === 2) lvl = Math.random() < 0.4 ? 2 : 1;
    return { itemId: 'pack' + lvl, count: 1 };
  }

  function spawnInitialLoot() {
    clearLoot();
    for (const spot of W.lootSpots) {
      if (Math.random() > spot.chance + 0.08) continue;
      const roll = rollLoot(spot.boost);
      const spec = Object.assign({}, roll, { x: spot.x, y: spot.y, z: spot.z, rot: spot.rot === undefined ? Math.random() * 6.28 : spot.rot, source: 'world' });
      if (roll.itemId === 'medkit' && Math.random() < 0.35) spec.itemId = 'firstaid';
      spawnLootNode(spec);
    }
  }

  /* ---------- Player inventory helpers ---------- */
  G.getCapacity = function () { return 12 + (player.gear.backpack ? player.gear.backpack.lvl * 4 : 0); };
  G.countItem = function (id) {
    let n = 0;
    for (const s of player.inventory) if (s.id === id) n += s.count;
    return n;
  };
  function stackMax(id) {
    if (IR.AMMO[id]) return IR.AMMO[id].max;
    if (IR.ITEMS[id]) return IR.ITEMS[id].stack;
    return 1;
  }
  G.addItem = function (id, count) {
    let remaining = count;
    const max = stackMax(id);
    for (const s of player.inventory) {
      if (s.id === id && s.count < max) {
        const add = Math.min(max - s.count, remaining);
        s.count += add; remaining -= add;
        if (remaining <= 0) break;
      }
    }
    while (remaining > 0 && player.inventory.length < G.getCapacity()) {
      const add = Math.min(max, remaining);
      player.inventory.push({ id, count: add });
      remaining -= add;
    }
    return remaining; // leftover that did not fit
  };
  G.removeItem = function (id, count) {
    let remaining = count;
    for (let i = player.inventory.length - 1; i >= 0 && remaining > 0; i--) {
      const s = player.inventory[i];
      if (s.id !== id) continue;
      const take = Math.min(s.count, remaining);
      s.count -= take; remaining -= take;
      if (s.count <= 0) player.inventory.splice(i, 1);
    }
    return count - remaining;
  };

  /* ---------- Loot position helpers ---------- */
  function dropPointNear(x, y, z, baseY, radius) {
    const a = Math.random() * PI * 2, d = radius * (0.45 + Math.random() * 0.65);
    const tmp = { x: x + Math.cos(a) * d, z: z + Math.sin(a) * d };
    W.resolveCircle(tmp, 0.22, baseY, 1.5, true);
    let gy = W.groundAt(tmp.x, tmp.z, y + 0.35, 0.95);
    if (gy < y - 1.5 || gy > y + 1.2) gy = y;
    return { x: tmp.x, y: gy, z: tmp.z };
  }
  function playerDropPoint() {
    return dropPointNear(player.pos.x, player.pos.y, player.pos.z, player.pos.y, 0.85);
  }

  function makeGearObject(id) {
    const def = IR.ITEMS[id];
    if (!def) return null;
    return {
      id, lvl: def.lvl || 1, capacity: def.capacity || 0,
      dur: def.durability || 0, maxDur: def.durability || 0, reduction: def.reduction || 0
    };
  }

  G.updatePlayerGear = function () {
    const g = player.gear;
    if (player.model) player.model.setGear(g.helmet ? g.helmet.lvl : 0, g.vest ? g.vest.lvl : 0, g.backpack ? g.backpack.lvl : 0);
  };

  G.pickupLoot = function (node) {
    if (!node || !node.active || !player.alive || G.mode !== 'ground') return false;
    const id = node.itemId;
    if (node.weapon) {
      const def = IR.WEAPONS[node.weapon];
      const newW = { id: node.weapon, mag: node.mag };
      let slot;
      if (!player.weapons[0]) slot = 0;
      else if (!player.weapons[1]) slot = 1;
      else slot = player.activeSlot;
      const old = player.weapons[slot];
      consumeLootNode(node);
      if (old) {
        const dp = dropPointNear(node.x, node.y, node.z, node.y + 0.2, 0.7);
        spawnLootNode(Object.assign(makeWeaponSpec(old.id, 0), { mag: old.mag, x: dp.x, y: dp.y + 0.02, z: dp.z, source: 'dropped' }));
      }
      player.weapons[slot] = newW;
      player.activeSlot = slot;
      G.applyActiveWeapon();
      player.cooldown = Math.max(player.cooldown, 0.18);
      UI.notify('Picked up ' + def.name + ' · ' + IR.RARITY[def.rarity].name, 'loot');
      IR.audio.playPickup(def.rarity);
      player.stats.looted++;
      return true;
    }
    if (IR.ITEMS[id]) {
      const def = IR.ITEMS[id];
      if (def.kind === 'helmet' || def.kind === 'vest' || def.kind === 'backpack') {
        const cur = player.gear[def.kind];
        if (cur && cur.lvl >= def.lvl) {
          UI.notify((cur.lvl === def.lvl ? 'Already equipped: ' : 'Better gear already equipped: ') + def.name, 'info');
          return false;
        }
        // if dropping backpack would not be needed (upgrade); equip
        consumeLootNode(node);
        if (cur) {
          const dp = dropPointNear(node.x, node.y, node.z, node.y + 0.2, 0.7);
          spawnLootNode({ itemId: cur.id, count: 1, rarity: IR.ITEMS[cur.id].rarity, x: dp.x, y: dp.y + 0.02, z: dp.z, source: 'dropped' });
        }
        player.gear[def.kind] = makeGearObject(id);
        G.updatePlayerGear();
        UI.notify('Equipped ' + def.name, 'good');
        IR.audio.playPickup(def.rarity);
        player.stats.looted++;
        return true;
      }
      // stackable heal / boost
      const before = G.countItem(id);
      const leftover = G.addItem(id, node.count);
      const added = node.count - leftover;
      if (added <= 0) { UI.notify('Backpack is full!', 'warn'); return false; }
      if (leftover <= 0) consumeLootNode(node); else node.count = leftover;
      UI.notify('Picked up ' + def.name + (added > 1 ? ' ×' + added : '') + (leftover > 0 ? ' (backpack full)' : ''), 'loot');
      IR.audio.playPickup(def.rarity);
      player.stats.looted++;
      return true;
    }
    if (IR.AMMO[id]) {
      const a = IR.AMMO[id];
      const leftover = G.addItem(id, node.count);
      const added = node.count - leftover;
      if (added <= 0) { UI.notify('Backpack is full!', 'warn'); return false; }
      if (leftover <= 0) consumeLootNode(node); else node.count = leftover;
      UI.notify('Picked up ' + a.name + ' Rounds ×' + added + (leftover > 0 ? ' (backpack full)' : ''), 'loot');
      IR.audio.playPickup(a.rarity);
      player.stats.looted++;
      return true;
    }
    return false;
  };

  G.pickupLootById = function (id) {
    const node = G.loot.byId.get(id);
    if (node) G.pickupLoot(node);
  };

  G.dropStack = function (id) {
    if (!player.alive) return;
    const stack = player.inventory.find((s) => s.id === id);
    if (!stack) return;
    const cnt = stack.count;
    G.removeItem(id, cnt);
    const dp = playerDropPoint();
    const spec = { itemId: id, count: cnt, rarity: itemInfoRarity(id), x: dp.x, y: dp.y + 0.02, z: dp.z, source: 'dropped' };
    spawnLootNode(spec);
    UI.notify('Dropped ' + (IR.AMMO[id] ? IR.AMMO[id].name + ' Rounds ×' + cnt : IR.ITEMS[id].name + (cnt > 1 ? ' ×' + cnt : '')), 'info');
    IR.audio.playClick();
  };

  G.dropWeaponSlot = function (slot) {
    const w = player.weapons[slot];
    if (!w) return;
    const def = IR.WEAPONS[w.id];
    const dp = playerDropPoint();
    player.weapons[slot] = null;
    spawnLootNode({ itemId: w.id, weapon: w.id, mag: w.mag, count: 1, rarity: def.rarity, x: dp.x, y: dp.y + 0.02, z: dp.z, source: 'dropped' });
    UI.notify('Dropped ' + def.name, 'info');
    IR.audio.playSwitch();
    if (player.activeSlot === slot) {
      const other = player.weapons[1 - slot];
      if (other) player.activeSlot = 1 - slot;
      G.applyActiveWeapon();
    }
  };

  G.dropGear = function (kind) {
    const gear = player.gear[kind];
    if (!gear) return;
    if (kind === 'backpack') {
      const newCap = 12;
      if (player.inventory.length > newCap) { UI.notify('Too many items — drop something before removing the backpack.', 'warn'); return; }
    }
    const def = IR.ITEMS[gear.id];
    player.gear[kind] = null;
    const dp = playerDropPoint();
    spawnLootNode({ itemId: gear.id, count: 1, rarity: def.rarity, x: dp.x, y: dp.y + 0.02, z: dp.z, source: 'dropped' });
    G.updatePlayerGear();
    UI.notify('Dropped ' + def.name, 'info');
    IR.audio.playClick();
  };

  /* ====================================================================== */
  /* WEAPONS: EQUIP, RELOAD, HEAL, SHOOT                                    */
  /* ====================================================================== */
  function updateFPWeapon() {
    const aw = activeWeapon();
    if (!G.fpMesh) return;
    if (aw) {
      G.fpMesh.geometry = IR.getWeaponGeometry(aw.id);
      G.fpMuzzle.position.set(0, 0.056 * FP_SCALE, IR.WEAPON_MUZZLE[aw.id] * FP_SCALE);
    } else {
      G.fpMesh.geometry = EMPTY_GEO;
    }
  }

  G.applyActiveWeapon = function () {
    player.reloading = null;
    const aw = activeWeapon();
    if (player.model) player.model.setWeapon(aw ? aw.id : null);
    updateFPWeapon();
    G.fpKick = 0.25;
  };

  G.switchWeapon = function (slot) {
    if (slot !== 0 && slot !== 1) return;
    if (G.mode !== 'ground' || !player.alive) return;
    if (slot === player.activeSlot) return;
    if (player.healing) cancelHeal('Switched weapons');
    player.activeSlot = slot;
    player.cooldown = Math.max(player.cooldown, 0.26);
    G.applyActiveWeapon();
    IR.audio.playSwitch();
  };

  function cancelReload() { player.reloading = null; }

  function startReload() {
    if (G.mode !== 'ground' || !player.alive || G.over) return;
    const aw = activeWeapon(); if (!aw) return;
    if (player.reloading) return;
    const def = IR.WEAPONS[aw.id];
    if (aw.mag >= def.mag) return;
    const avail = G.countItem(def.ammo);
    if (avail <= 0) { UI.notify('No ' + IR.AMMO[def.ammo].name + ' ammo left!', 'warn'); return; }
    if (player.healing) cancelHeal('Reloading');
    player.reloading = { time: 0, dur: def.reload, amount: Math.min(def.mag - aw.mag, avail) };
    IR.audio.playReload(def.reload);
  }

  function finishReload() {
    const r = player.reloading; player.reloading = null;
    const aw = activeWeapon(); if (!aw || !r) return;
    const def = IR.WEAPONS[aw.id];
    const avail = G.countItem(def.ammo);
    const amount = Math.min(r.amount, avail, def.mag - aw.mag);
    if (amount > 0) { G.removeItem(def.ammo, amount); aw.mag += amount; IR.audio.playEquip(); }
  }

  function cancelHeal(msg) {
    if (!player.healing) return;
    player.healing = null;
    if (msg) UI.notify(msg, 'warn');
  }

  function startHeal(id) {
    if (G.mode !== 'ground' || !player.alive || G.over || G.pendingEnd) return;
    const def = IR.ITEMS[id];
    if (!def || (def.kind !== 'heal' && def.kind !== 'boost')) return;
    if (G.countItem(id) <= 0) { UI.notify('No ' + def.name + ' in your backpack', 'warn'); return; }
    if (player.healing) {
      if (player.healing.id === id) { cancelHeal('Healing cancelled'); return; }
      UI.notify('Already using ' + player.healing.def.name, 'warn'); return;
    }
    if (def.kind === 'heal' && player.hp >= def.cap) { UI.notify('Health is already high enough for ' + def.name, 'warn'); return; }
    if (def.kind === 'boost' && player.boost >= 99.5) { UI.notify('Boost meter is already full', 'warn'); return; }
    if (player.reloading) cancelReload();
    player.healing = { id, time: 0, dur: def.useTime, def };
    IR.audio.playHealStart();
    if (G.overlay === 'inventory') G.closeOverlay();
  }
  G.useItem = function (id) { startHeal(id); };

  function finishHeal() {
    const h = player.healing; if (!h) return;
    player.healing = null;
    if (G.countItem(h.id) <= 0) return;
    G.removeItem(h.id, 1);
    if (h.def.kind === 'heal') {
      player.hp = Math.min(h.def.cap, player.hp + h.def.heal);
      IR.audio.playHealDone();
    } else {
      player.boost = Math.min(100, player.boost + h.def.boost);
      IR.audio.playBoostDone();
    }
  }

  function findBotRayHit(ox, oy, oz, dir, maxDist, ignoreBot) {
    let best = null;
    const spheres = [[1.67, 0.23, 'head'], [1.27, 0.36, 'body'], [0.94, 0.32, 'body'], [0.45, 0.29, 'legs']];
    for (const bot of G.bots) {
      if (!bot.alive || bot.state !== 'active' || bot === ignoreBot) continue;
      const cx = bot.pos.x - ox, cy = (bot.pos.y + 1.2) - oy, cz = bot.pos.z - oz;
      const proj = cx * dir.x + cy * dir.y + cz * dir.z;
      if (proj < -2 || proj > maxDist + 2) continue;
      // quick perpendicular distance check
      const px = cx - dir.x * proj, py = cy - dir.y * proj, pz = cz - dir.z * proj;
      if (px * px + py * py + pz * pz > 6.25) continue;
      for (const [sy, sr, part] of spheres) {
        const t = IR.raySphere(ox, oy, oz, dir.x, dir.y, dir.z, bot.pos.x, bot.pos.y + sy, bot.pos.z, sr);
        if (t >= 0 && t <= maxDist && (!best || t < best.t)) best = { t, bot, part };
      }
    }
    return best;
  }

  function tracePlayerAimRay(origin, dir, maxDist) {
    const wHit = W.raycastGeometry(origin.x, origin.y, origin.z, dir.x, dir.y, dir.z, maxDist, { step: 2.2 });
    const limit = wHit.hit ? wHit.t : maxDist;
    const bHit = findBotRayHit(origin.x, origin.y, origin.z, dir, limit);
    if (bHit) return Math.max(1.2, bHit.t);
    if (wHit.hit) return Math.max(1.0, wHit.t + 0.1);
    return 240;
  }

  function currentSpreadValue() {
    const aw = activeWeapon(); if (!aw) return 0.025;
    const def = IR.WEAPONS[aw.id];
    let s = G.adsAmt > 0.55 ? def.adsSpread : def.spread;
    const speed = Math.hypot(player.moveVel.x, player.moveVel.z);
    if (speed > 1.5) s *= 1.45; else if (speed > 0.4) s *= 1.15;
    if (!player.onGround) s *= 1.35;
    if (player.crouch) s *= 0.78;
    if (G.adsAmt > 0.55) s *= 0.92;
    return s;
  }

  function tryFire() {
    if (G.mode !== 'ground' || !player.alive || G.paused || G.overlay || G.over || G.pendingEnd) return;
    const aw = activeWeapon();
    if (!aw) {
      if (G.matchTime - player._noWeaponHintT > 2.5) { player._noWeaponHintT = G.matchTime; UI.notify('You are unarmed — find a weapon in a building or supply drop!', 'warn'); }
      return;
    }
    if (player.reloading) return;
    if (player.healing) cancelHeal();
    if (player.cooldown > 0) return;
    const def = IR.WEAPONS[aw.id];
    if (aw.mag <= 0) {
      if (G.matchTime - player._dryT > 0.3) { player._dryT = G.matchTime; IR.audio.playDryFire(); }
      if (G.countItem(def.ammo) > 0) startReload();
      return;
    }
    player.cooldown = 60 / def.rpm;
    aw.mag--;
    player.stats.shots++;

    camera.getWorldDirection(_camDir);
    let origin, baseDir, muzzle;
    const useFP = player.camMode === 'fps';
    if (useFP) {
      origin = new T.Vector3().copy(camera.position);
      baseDir = new T.Vector3().copy(_camDir);
      fpView.updateMatrixWorld(true);
      muzzle = fpView.localToWorld(new T.Vector3(0, 0.056 * FP_SCALE, IR.WEAPON_MUZZLE[aw.id] * FP_SCALE)).clone();
    } else {
      const aimT = tracePlayerAimRay(camera.position, _camDir, 430);
      const targetPoint = new T.Vector3().copy(camera.position).addScaledVector(_camDir, aimT);
      origin = new T.Vector3(player.pos.x, player.pos.y + (player.crouch ? 1.12 : 1.48), player.pos.z);
      baseDir = targetPoint.sub(origin);
      if (baseDir.lengthSq() < 0.04) baseDir.copy(_camDir);
      baseDir.normalize();
      player.model.root.updateMatrixWorld(true);
      muzzle = new T.Vector3();
      player.model.getMuzzleWorld(muzzle);
    }
    const spread = currentSpreadValue();
    G.currentSpread = spread;
    const right = new T.Vector3().crossVectors(baseDir, UP);
    if (right.lengthSq() < 1e-5) right.set(1, 0, 0);
    right.normalize();
    const up = new T.Vector3().crossVectors(right, baseDir).normalize();
    const pellets = def.pellets || 1;
    const maxDist = Math.min(680, def.range * 2.35);
    for (let p = 0; p < pellets; p++) {
      const ang = Math.random() * PI * 2;
      const rad = spread * Math.sqrt(Math.random());
      const dir = new T.Vector3().copy(baseDir).addScaledVector(right, Math.cos(ang) * rad).addScaledVector(up, Math.sin(ang) * rad).normalize();
      const wHit = W.raycastGeometry(origin.x, origin.y, origin.z, dir.x, dir.y, dir.z, maxDist, { step: 2.5 });
      const limit = wHit.hit ? wHit.t : maxDist;
      const bHit = findBotRayHit(origin.x, origin.y, origin.z, dir, limit);
      let endPoint;
      if (bHit) {
        endPoint = new T.Vector3().copy(origin).addScaledVector(dir, bHit.t);
        const dist = bHit.t;
        const fall = dist <= def.range ? 1 : clamp(1 - ((dist - def.range) / (def.range * 1.35)) * 0.65, 0.35, 1);
        let dmg = def.damage * fall;
        if (bHit.part === 'head') dmg *= def.headMult || 1.8;
        else if (bHit.part === 'legs') dmg *= 0.85;
        applyDamageBot(bHit.bot, dmg, player, def.name, { part: bHit.part, weapon: def, isPlayer: true, point: endPoint, primary: p === 0, noFeedback: pellets > 1 && p > 0 });
        player.stats.hits++;
        spawnImpact(endPoint.x, endPoint.y, endPoint.z, 0xb33a32, true);
      } else if (wHit.hit) {
        endPoint = new T.Vector3().copy(origin).addScaledVector(dir, wHit.t);
        spawnImpact(endPoint.x, endPoint.y, endPoint.z, wHit.type === 'terrain' ? 0xcdb98f : 0xc5beae, false);
        if (wHit.type === 'terrain' && p === 0 && distToPlayer(endPoint.x, endPoint.y, endPoint.z) < 80) IR.audio.playImpact();
      } else {
        endPoint = new T.Vector3().copy(origin).addScaledVector(dir, 180);
      }
      spawnTracer(muzzle, endPoint, 0xffe2a0, 0.065, 0.82);
    }
    // feedback & recoil
    player.model.showMuzzle();
    player.model.addKick(0.45 + def.recoil * 0.12);
    G.fpKick = Math.min(1.4, G.fpKick + 0.75 + def.recoil * 0.06);
    G.fpMuzzleTimer = 0.05;
    if (G.fpMuzzle) { G.fpMuzzle.visible = true; const ms = 0.3 + Math.random() * 0.16; G.fpMuzzle.scale.set(ms, ms, 1); G.fpMuzzle.material.rotation = Math.random() * 6.28; }
    const adsFactor = G.adsAmt > 0.5 ? 0.8 : 1;
    player.pitch = clamp(player.pitch + def.recoil * 0.0105 * adsFactor * (player.crouch ? 0.85 : 1), -1.25, 1.3);
    player.yaw = IR.wrapAngle(player.yaw + (Math.random() - 0.5) * def.recoil * 0.0065 * adsFactor);
    G.shake = Math.min(0.6, G.shake + 0.08 + def.recoil * 0.025);
    IR.audio.playGun(def.cat, { volume: 0.95, tail: def.range > 180 });
  }
  G.tryFire = tryFire;

  function distToPlayer(x, y, z) { return Math.hypot(x - player.pos.x, z - player.pos.z); }

  /* ---------- damage & kills ---------- */
  function applyDamageBot(bot, rawDmg, attacker, weaponName, opts) {
    opts = opts || {};
    if (!bot || !bot.alive) return { killed: false, dealt: 0, reduced: false };
    let dmg = rawDmg, reduced = false;
    const part = opts.part || 'body';
    const VEST = [0, 0.22, 0.38, 0.52], HELM = [0, 0.20, 0.35, 0.50];
    if (part === 'head' && bot.helmetLvl > 0) { dmg *= (1 - HELM[bot.helmetLvl]); reduced = true; }
    else if (part !== 'head' && bot.vestLvl > 0) { dmg *= (1 - VEST[bot.vestLvl]); reduced = true; }
    dmg = Math.max(1, dmg);
    const dealt = Math.min(bot.hp, dmg);
    bot.hp -= dmg;
    bot.lastHitBy = attacker; bot.lastHitTime = G.matchTime;
    const killed = bot.hp <= 0;
    if (attacker === player) {
      player.stats.damage += dealt;
      if (!opts.isBot) {
        if (killed) { player.stats.kills++; if (part === 'head') player.stats.headshots++; }
        if (!opts.noFeedback) {
          UI.showHitmarker(killed, part === 'head');
          let cls = killed ? 'kill' : (part === 'head' ? 'head' : (reduced ? 'armor' : ''));
          UI.showDamageNumber(String(Math.max(1, Math.round(dealt))) + (killed ? '  ELIMINATED' : ''), cls);
          IR.audio.playHitmarker(part === 'head', killed);
          IR.audio.playFlesh();
        } else if (killed) {
          UI.showHitmarker(true, part === 'head');
        }
      }
    }
    if (killed) {
      killBot(bot, attacker, weaponName, opts);
    } else if (bot.state === 'active') {
      bot.healTimer = 0;
      if (attacker && attacker.alive && (attacker === player || attacker instanceof IR.Bot)) {
        bot.target = attacker; bot.targetIsPlayer = (attacker === player);
        bot.reactionCd = Math.min(bot.reactionCd || 0.3, 0.16);
        bot.retargetT = Math.min(bot.retargetT || 0.3, 0.15);
      }
    }
    return { killed, dealt, reduced };
  }
  G.applyDamageBot = applyDamageBot;

  function dropBotLoot(bot) {
    const specs = [];
    if (bot.weaponId) {
      const def = IR.WEAPONS[bot.weaponId];
      specs.push(makeWeaponSpec(bot.weaponId, rr(0.35, 0.8)));
      specs.push({ itemId: def.ammo, count: IR.AMMO[def.ammo].pickup * (Math.random() < 0.4 ? 2 : 1) });
    }
    if (bot.vestLvl > 0) specs.push({ itemId: 'vest' + bot.vestLvl, count: 1 });
    if (bot.helmetLvl > 0) specs.push({ itemId: 'helmet' + bot.helmetLvl, count: 1 });
    if (bot.packLvl > 0 && Math.random() < 0.55) specs.push({ itemId: 'pack' + bot.packLvl, count: 1 });
    if (bot.healCount > 0 || Math.random() < 0.7) specs.push({ itemId: Math.random() < 0.55 ? 'bandage' : (Math.random() < 0.55 ? 'firstaid' : 'energy'), count: Math.random() < 0.4 ? 2 : 1 });
    if (Math.random() < 0.3) specs.push({ itemId: 'painkiller', count: 1 });
    // loot bag visual
    const bagB = new IR.GeoBuilder();
    bagB.addBox(0, 0.16, 0, 0.62, 0.32, 0.4, '#4b563e');
    bagB.addBox(0, 0.34, 0, 0.66, 0.05, 0.44, '#3a4332');
    bagB.addBox(0, 0.18, 0, 0.1, 0.36, 0.45, '#2b3125');
    bagB.addBox(-0.2, 0.2, -0.205, 0.16, 0.14, 0.03, '#5e6b4d');
    bagB.addBox(0.2, 0.2, -0.205, 0.16, 0.14, 0.03, '#5e6b4d');
    const bag = bagB.build(IR.materials.vertex);
    bag.position.set(bot.pos.x, bot.pos.y + 0.02, bot.pos.z);
    bag.rotation.y = bot.yaw + rr(-0.4, 0.4);
    bag.castShadow = true; bag.receiveShadow = false;
    scene.add(bag); G.bagMeshes.push(bag);

    specs.forEach((sp, i) => {
      const ang = (i / Math.max(1, specs.length)) * PI * 2 + rr(-0.4, 0.4);
      const rad = 0.85 + rr(0.1, 0.65);
      const px = bot.pos.x + Math.cos(ang) * rad, pz = bot.pos.z + Math.sin(ang) * rad;
      const gy = W.groundAt(px, pz, bot.pos.y + 0.6, 0.9);
      const y = (Math.abs(gy - bot.pos.y) > 2.5 ? IR.heightAt(px, pz) : gy) + 0.02;
      spawnLootNode(Object.assign({}, sp, { x: px, y, z: pz, source: 'death' }));
    });
  }

  function killBot(victim, killer, weaponName, opts) {
    if (!victim.alive) return;
    victim.alive = false; victim.state = 'dead'; victim.hp = 0; victim.target = null;
    if (victim.model) { victim.model.root.visible = false; victim.model.chute.visible = false; if (victim.model.muzzle) victim.model.muzzle.visible = false; }
    dropBotLoot(victim);
    const byPlayer = killer === player;
    if (byPlayer) {
      UI.addKillFeed({ killer: 'YOU', victim: victim.name, weapon: weaponName, me: true });
      if (!(G.aliveCount <= 2)) UI.showKillBanner('ENEMY ELIMINATED', victim.name + '  ·  ' + weaponName);
      IR.audio.playKill();
    } else if (killer && killer instanceof IR.Bot) {
      killer.kills++;
      UI.addKillFeed({ killer: killer.name, victim: victim.name, weapon: weaponName });
    } else {
      UI.addKillFeed({ victim: victim.name, zone: true });
    }
    updateAliveCount();
    if (player.alive && G.aliveCount <= 1 && !G.over) {
      G.over = true; G.endInfo = { victory: true, placement: 1, total: 1 + G.bots.length };
      G.pendingEnd = { victory: true, t: 1.45 };
      player.triggerHeld = false; player.adsHeld = false;
      cancelHeal(); cancelReload();
      UI.showKillBanner('LAST ONE STANDING', 'Victory is yours', false);
      IR.audio.playKill();
    }
  }

  function updateAliveCount() {
    let n = player.alive ? 1 : 0;
    for (const b of G.bots) if (b.alive) n++;
    G.aliveCount = n;
  }

  function damagePlayer(amount, source, opts) {
    opts = opts || {};
    if (!player.alive || G.godMode) return;
    const type = opts.type || (opts.head ? 'head' : 'body');
    let dmg = amount;
    if (type === 'head' || type === 'body') {
      const gear = type === 'head' ? player.gear.helmet : player.gear.vest;
      if (gear) {
        const absorbed = dmg * gear.reduction;
        gear.dur -= absorbed * 0.85;
        dmg -= absorbed;
      }
    }
    dmg = Math.max(0.5, dmg);
    player.hp -= dmg;
    player.stats.damageTaken += dmg;
    player.lastDamageTime = G.matchTime;
    player.lastAttacker = source;
    G.damageFlash = Math.min(1.15, G.damageFlash + 0.55 + Math.min(0.35, dmg / 55));
    G.shake = Math.min(1, G.shake + 0.35);
    if (type !== 'zone') IR.audio.playHurt();
    // armor break
    if ((type === 'head' || type === 'body')) {
      const gear = type === 'head' ? player.gear.helmet : player.gear.vest;
      if (gear && gear.dur <= 0) {
        UI.notify((type === 'head' ? 'Helmet' : 'Vest') + ' destroyed!', 'warn');
        IR.audio.playArmorBreak();
        if (type === 'head') player.gear.helmet = null; else player.gear.vest = null;
        G.updatePlayerGear();
      }
    }
    if (player.hp <= 0) {
      let killerName = 'Blue Zone', wname = 'Blue Zone', src = opts.source || 'bot';
      if (type === 'zone') { src = 'zone'; killerName = 'Blue Zone'; wname = 'Blue Zone'; }
      else if (type === 'fall') { src = 'fall'; killerName = 'Fall'; wname = ''; }
      else if (source && source.name) { killerName = source.name; wname = opts.weaponName || ''; }
      else if (source === 'Blue Zone') { src = 'zone'; }
      playerDie(src, killerName, wname);
    }
  }
  G.damagePlayer = damagePlayer;

  function playerDie(src, killerName, weaponName) {
    if (!player.alive) return;
    player.alive = false; player.hp = 0;
    cancelHeal(); cancelReload();
    if (player.vehicle) exitVehicle(true);
    player.triggerHeld = false; player.adsHeld = false; G.adsAmt = 0; G.scopedIn = false;
    IR.audio.stopWind(); IR.audio.stopPlane(); IR.audio.stopEngine();
    const aliveBots = G.bots.reduce((n, b) => n + (b.alive ? 1 : 0), 0);
    G.endInfo = { victory: false, placement: aliveBots + 1, total: 1 + G.bots.length, source: src, killerName, weaponName };
    G.pendingEnd = { victory: false, t: 1.85 };
    G.over = true;
    setBodyMode('dead');
    G.fpView.visible = false; player.model.root.visible = player.camMode !== 'fps';
    UI.showKillBanner('ELIMINATED', src === 'zone' ? 'Consumed by the Blue Zone' : (src === 'fall' ? 'Fatal fall' : ('By ' + killerName + (weaponName ? ' · ' + weaponName : ''))), true);
    if (src === 'bot') UI.addKillFeed({ killer: killerName, victim: 'YOU', weapon: weaponName, me: true });
    else if (src === 'zone') UI.addKillFeed({ victim: 'YOU', zone: true });
    updateAliveCount();
  }

  function triggerEnd(info) {
    G.pendingEnd = null; G.over = true; G.overlay = 'end'; G.paused = false;
    G.state = 'ended';
    setBodyMode('ended');
    UI.hideSheets();
    if (document.pointerLockElement) { try { document.exitPointerLock(); } catch (e) {} }
    const st = player.stats;
    const accuracy = st.shots > 0 ? Math.min(100, (st.hits / st.shots) * 100) : 0;
    const finalInfo = Object.assign({}, info, {
      kills: st.kills, damage: st.damage, time: G.matchTime, accuracy, distance: st.distance, looted: st.looted
    });
    IR.audio.stopWind(); IR.audio.stopPlane(); IR.audio.stopEngine();
    UI.showEnd(finalInfo);
    if (finalInfo.victory) IR.audio.playVictory(); else IR.audio.playDefeat();
  }

  /* ---------- BOT vs PLAYER / BOT combat ---------- */
  function hasLOS(bot, target) {
    const ex = bot.pos.x, ey = bot.pos.y + 1.48, ez = bot.pos.z;
    let tx, ty, tz;
    if (target === player) { tx = player.pos.x; ty = player.pos.y + (G.mode === 'vehicle' ? 1.3 : 1.15); tz = player.pos.z; }
    else { tx = target.pos.x; ty = target.pos.y + 1.25; tz = target.pos.z; }
    const dx = tx - ex, dy = ty - ey, dz = tz - ez;
    const dist = Math.hypot(dx, dy, dz);
    if (dist < 0.5) return true;
    const hit = W.raycastGeometry(ex, ey, ez, dx / dist, dy / dist, dz / dist, dist - 0.6, { step: 2.2 });
    return !hit.hit;
  }

  function botShootAt(bot, target, isPlayer) {
    const w = IR.WEAPONS[bot.weaponId]; if (!w) return;
    const dist = Math.hypot(target.pos.x - bot.pos.x, target.pos.z - bot.pos.z);
    // visuals & audio
    bot.muzzleTimer = 0.055;
    if (bot.model) {
      bot.model.muzzle.visible = true;
      const s = 0.42 + Math.random() * 0.24; bot.model.muzzle.scale.set(s, s, 1);
    }
    const muzzle = botModelMuzzle(bot);
    const targetPos = target === player
      ? new T.Vector3(player.pos.x + rr(-0.45, 0.45), player.pos.y + rr(0.8, 1.45), player.pos.z + rr(-0.45, 0.45))
      : new T.Vector3(target.pos.x + rr(-0.45, 0.45), target.pos.y + rr(0.75, 1.45), target.pos.z + rr(-0.45, 0.45));
    spawnTracer(muzzle, targetPos, 0xffb36b, 0.085, 0.55);
    const dcam = Math.hypot(camera.position.x - bot.pos.x, camera.position.z - bot.pos.z);
    const vol = clamp(1 - dcam / 250, 0.045, 0.8) * 0.8;
    let pan = 0;
    const rightX = Math.cos(player.yaw), rightZ = Math.sin(player.yaw);
    pan = clamp(((bot.pos.x - camera.position.x) * rightX + (bot.pos.z - camera.position.z) * rightZ) / Math.max(12, dcam), -0.8, 0.8);
    if (bot.muzzleTimer > 0) IR.audio.playGun(w.cat, { volume: vol, pan, muffled: dist > 120 });
    // hit model
    const range = w.botRange;
    if (dist > range * 1.3) return;
    let acc = (isPlayer ? 0.36 : 0.155) * (0.55 + bot.accuracy * 0.36) * bot.skill * G.diff.accuracy * (0.75 + bot.aggro * 0.25);
    acc *= clamp(1.2 - dist / (range * 1.6), 0.14, 1);
    if (isPlayer) {
      const ps = Math.hypot(player.moveVel.x, player.moveVel.z);
      if (ps > 4.6) acc *= 0.72; else if (ps > 1) acc *= 0.86;
      if (player.crouch) acc *= 0.82;
      if (G.mode === 'vehicle') acc *= 0.62;
      if (G.mode === 'ground' && !player.onGround) acc *= 0.75;
    } else {
      acc *= 0.93;
    }
    if (w.cat === 'Sniper Rifle') acc *= 0.8;
    if (w.cat === 'Shotgun' && dist > 16) acc *= 0.5;
    acc = clamp(acc, 0.015, 0.72);
    if (Math.random() >= acc) return;
    let dmg = w.botDmg * G.diff.damage * (w.pellets > 1 ? (0.55 + Math.random() * 0.65) : 1);
    if (!isPlayer) dmg *= 0.92;
    const head = Math.random() < (0.055 + bot.skill * 0.04 + (w.cat === 'Sniper Rifle' ? 0.06 : 0));
    if (isPlayer) {
      damagePlayer(dmg, bot, { head, weaponName: w.name });
    } else {
      applyDamageBot(target, dmg * (head ? 1.6 : 1), bot, w.name, { part: head ? 'head' : 'body', isBot: true });
    }
  }

  /* ====================================================================== */
  /* BOTS: DROP, ACTIVE AI, COARSE SIM                                      */
  /* ====================================================================== */
  function standPointOutside(x, z, pad) {
    let px = x, pz = z;
    for (let it = 0; it < 3; it++) {
      let changed = false;
      for (const r of W.buildingRects) {
        const minX = r.minX - pad, maxX = r.maxX + pad, minZ = r.minZ - pad, maxZ = r.maxZ + pad;
        if (px >= minX && px <= maxX && pz >= minZ && pz <= maxZ) {
          const dl = px - minX, dr = maxX - px, dt = pz - minZ, db = maxZ - pz;
          const m = Math.min(dl, dr, dt, db);
          if (m === dl) px = minX - 0.1; else if (m === dr) px = maxX + 0.1; else if (m === dt) pz = minZ - 0.1; else pz = maxZ + 0.1;
          changed = true; break;
        }
      }
      if (!changed) break;
    }
    return { x: px, z: pz };
  }

  function launchBotDrop(bot) {
    const pl = G.plane;
    bot.state = 'drop'; bot.dropAge = 0;
    bot.dropFrom.set(pl.pos.x + pl.dir.x * 3, pl.pos.y - 3.5, pl.pos.z + pl.dir.z * 3);
    bot.pos.copy(bot.dropFrom);
    bot.yaw = pl.yaw + rr(-0.2, 0.2);
    const hd = Math.hypot(bot.landing.x - bot.dropFrom.x, bot.landing.z - bot.dropFrom.z);
    bot.dropDur = 11.4 + Math.random() * 2.4 + Math.min(2.2, hd / 220);
    if (bot.model) {
      bot.model.root.visible = true;
      bot.model.root.position.copy(bot.pos);
      bot.model.root.rotation.set(0, -bot.yaw, 0);
      bot.model.chute.visible = false;
      if (bot.model.muzzle) bot.model.muzzle.visible = false;
      bot.model.weaponMesh.visible = !!bot.weaponId;
    }
  }

  function updateBotDrop(bot, dt) {
    bot.dropAge += dt;
    const u = clamp(bot.dropAge / bot.dropDur, 0, 1);
    const uF = 0.62;
    const chuteAlt = bot.landing.y + 58;
    let y;
    if (u < uF) { const t = u / uF; y = IR.lerp(bot.dropFrom.y, chuteAlt, t * t); }
    else { const t = (u - uF) / (1 - uF); y = IR.lerp(chuteAlt, bot.landing.y, IR.smoothstep(0, 1, t)); }
    const hU = IR.smoothstep(0, 0.93, u);
    let x = IR.lerp(bot.dropFrom.x, bot.landing.x, hU), z = IR.lerp(bot.dropFrom.z, bot.landing.z, hU);
    if (u >= 1) { x = bot.landing.x; z = bot.landing.z; y = IR.heightAt(x, z); }
    bot.pos.set(x, y, z);
    const dx = bot.landing.x - bot.dropFrom.x, dz = bot.landing.z - bot.dropFrom.z;
    bot.yaw = IR.dampAngle(bot.yaw, Math.atan2(dx, -dz), 4, dt);
    bot.model.root.position.copy(bot.pos);
    bot.model.root.rotation.set(0, -bot.yaw, 0);
    bot.model.root.visible = true;
    bot.model.chute.visible = u > uF && u < 1;
    bot.phase += dt * (u < uF ? 2.0 : 1.4);
    bot.model.legL.rotation.x = Math.sin(bot.phase) * 0.24;
    bot.model.legR.rotation.x = -Math.sin(bot.phase) * 0.24;
    if (bot.model.muzzle) bot.model.muzzle.visible = false;
    if (u >= 1) {
      bot.state = 'active'; bot.model.chute.visible = false;
      bot.pos.y = IR.heightAt(x, z); bot.model.root.position.y = bot.pos.y;
      bot.model.legL.rotation.x = 0; bot.model.legR.rotation.x = 0;
      bot.landedAt = G.matchTime; bot.retargetT = 0.6 + Math.random() * 0.7; bot.fireCd = 0.6 + Math.random() * 0.7;
      bot.reactionCd = 0.5 + Math.random() * 0.5; bot.waitTimer = 0.8 + Math.random() * 1.2; bot.moveDest = null; bot.moveKind = null;
      bot.lootTarget = null; bot.stuckTimer = 0;
    }
  }

  function botMoveToward(bot, tx, tz, speed, dt, stopDist) {
    const dx = tx - bot.pos.x, dz = tz - bot.pos.z;
    const dist = Math.hypot(dx, dz);
    if (dist <= stopDist) return { arrived: true };
    const ux = dx / dist, uz = dz / dist;
    const desired = speed * dt;
    const tmp = { x: bot.pos.x + ux * desired, z: bot.pos.z + uz * desired };
    const h0 = IR.heightAt(bot.pos.x, bot.pos.z);
    const h1 = IR.heightAt(tmp.x, tmp.z);
    if (h1 < 2.0 && h0 >= 2.0) {
      // avoid running into water/low coast
      const tx1 = { x: bot.pos.x + ux * desired, z: bot.pos.z }, tz1 = { x: bot.pos.x, z: bot.pos.z + uz * desired };
      if (IR.heightAt(tx1.x, tx1.z) >= 2.0) { tmp.x = tx1.x; tmp.z = bot.pos.z; }
      else if (IR.heightAt(tz1.x, tz1.z) >= 2.0) { tmp.x = bot.pos.x; tmp.z = tz1.z; }
      else { bot.stuckTimer += dt * 2; return { stuck: bot.stuckTimer > 1.0 }; }
    }
    W.resolveCircle(tmp, 0.4, bot.pos.y, 1.78, true);
    // vehicle obstacles (parked only)
    for (const v of G.vehicles) {
      if (v.driver) continue;
      const vx = tmp.x - v.pos.x, vz = tmp.z - v.pos.z; const vd = Math.hypot(vx, vz), minD = v.radius + 0.42;
      if (vd < minD && vd > 0.001) { tmp.x += (vx / vd) * (minD - vd); tmp.z += (vz / vd) * (minD - vd); }
    }
    const moved = Math.hypot(tmp.x - bot.pos.x, tmp.z - bot.pos.z);
    if (moved < desired * 0.35) bot.stuckTimer += dt; else bot.stuckTimer = Math.max(0, bot.stuckTimer - dt * 0.5);
    if (bot.stuckTimer > 0.45) {
      // try side-stepping around obstacle
      const side = bot.id % 2 === 0 ? 1 : -1;
      const sp = { x: bot.pos.x - uz * side * desired * 1.5, z: bot.pos.z + ux * side * desired * 1.5 };
      if (IR.heightAt(sp.x, sp.z) > 2.0) {
        W.resolveCircle(sp, 0.4, bot.pos.y, 1.78, true);
        if (Math.hypot(sp.x - bot.pos.x, sp.z - bot.pos.z) > moved * 0.8) { tmp.x = sp.x; tmp.z = sp.z; }
      }
    }
    bot.pos.x = tmp.x; bot.pos.z = tmp.z;
    let gy = IR.heightAt(bot.pos.x, bot.pos.z);
    if (gy < -0.4) gy = Math.max(gy, -0.4);
    bot.pos.y = IR.damp(bot.pos.y, gy, 14, dt);
    const moveYaw = Math.atan2(ux, -uz);
    bot.yaw = IR.dampAngle(bot.yaw, moveYaw, 8, dt);
    bot.phase += moved * 3.0;
    const amp = clamp(speed / 5.2, 0, 1) * 0.6;
    bot.model.legL.rotation.x = Math.sin(bot.phase) * amp;
    bot.model.legR.rotation.x = -Math.sin(bot.phase) * amp;
    bot.model.root.position.copy(bot.pos);
    bot.model.root.rotation.set(0, -bot.yaw, 0);
    if (bot.stuckTimer > 1.6) { bot.stuckTimer = 0; return { stuck: true }; }
    return { arrived: false };
  }

  function isLootUseful(bot, node) {
    if (!node.active) return false;
    if (node.weapon) {
      const cur = bot.weaponId ? IR.WEAPONS[bot.weaponId] : null;
      const nu = IR.WEAPONS[node.weapon];
      return !cur || nu.rarity > cur.rarity || (nu.rarity === cur.rarity && nu.botDmg > cur.botDmg + 1);
    }
    if (IR.ITEMS[node.itemId]) {
      const def = IR.ITEMS[node.itemId];
      if (def.kind === 'vest') return def.lvl > bot.vestLvl;
      if (def.kind === 'helmet') return def.lvl > bot.helmetLvl;
      if (def.kind === 'backpack') return def.lvl > bot.packLvl;
      if (def.kind === 'heal' || def.kind === 'boost') return (bot.healCount || 0) < 2;
    }
    return false;
  }

  function chooseBotGoal(bot) {
    const z = G.zone;
    const needGear = bot.vestLvl < 2 || bot.helmetLvl < 2 || bot.packLvl < 1;
    if (Math.random() < (needGear ? 0.66 : 0.24)) {
      const cands = [];
      for (const node of G.loot.nodes) {
        if (!node.active) continue;
        const d = Math.hypot(node.x - bot.pos.x, node.z - bot.pos.z);
        if (d > 195) continue;
        if (z.started && Math.hypot(node.x - z.nextCenter.x, node.z - z.nextCenter.z) > z.nextR * 1.05 && Math.hypot(node.x - z.center.x, node.z - z.center.z) > z.currentR - 15) continue;
        if (!isLootUseful(bot, node)) continue;
        cands.push({ node, d });
      }
      if (cands.length) {
        cands.sort((a, b) => a.d - b.d);
        const pick = cands[Math.floor(Math.random() * Math.min(5, cands.length))];
        bot.lootTarget = pick.node;
        const sp = standPointOutside(pick.node.x, pick.node.z, 2.3);
        bot.moveDest = sp; bot.moveKind = 'loot';
        return;
      }
    }
    // wander inside next zone (or random local point before zone)
    const base = z.started ? z.nextCenter : { x: bot.pos.x, z: bot.pos.z };
    const maxR = z.started ? Math.max(6, z.nextR * 0.55) : 50;
    for (let tries = 0; tries < 14; tries++) {
      const a = Math.random() * PI * 2, r = Math.sqrt(Math.random()) * maxR;
      const tx = base.x + Math.cos(a) * r, tz = base.z + Math.sin(a) * r;
      if (z.started && Math.hypot(tx - bot.pos.x, tz - bot.pos.z) > 135) continue;
      if (IR.heightAt(tx, tz) < 2.3 || W.isInsideBuilding(tx, tz, 2.6) || Math.hypot(tx, tz) > 495) continue;
      bot.moveDest = { x: tx, z: tz }; bot.moveKind = 'wander';
      return;
    }
    bot.moveDest = { x: z.nextCenter.x + rr(-4, 4), z: z.nextCenter.z + rr(-4, 4) }; bot.moveKind = 'wander';
  }

  function botTryLootNearby(bot) {
    let best = null, bestD = 1e9;
    for (const node of G.loot.nodes) {
      if (!node.active) continue;
      const d = Math.hypot(node.x - bot.pos.x, node.z - bot.pos.z);
      if (d > 14.5) continue;
      if (!isLootUseful(bot, node)) continue;
      if (d < bestD) { bestD = d; best = node; }
    }
    if (!best) return false;
    const id = best.itemId;
    consumeLootNode(best);
    if (best.weapon) {
      bot.weaponId = best.weapon;
      IR.rebuildBotTorso(bot);
    } else if (IR.ITEMS[id]) {
      const def = IR.ITEMS[id];
      if (def.kind === 'vest') { bot.vestLvl = Math.max(bot.vestLvl, def.lvl); IR.rebuildBotTorso(bot); }
      else if (def.kind === 'helmet') { bot.helmetLvl = Math.max(bot.helmetLvl, def.lvl); IR.rebuildBotTorso(bot); }
      else if (def.kind === 'backpack') { bot.packLvl = Math.max(bot.packLvl, def.lvl); IR.rebuildBotTorso(bot); }
      else if (def.kind === 'heal' || def.kind === 'boost') { bot.healCount = Math.min(2, (bot.healCount || 0) + 1); }
    }
    return true;
  }

  function updateBotActive(bot, dt) {
    const dp = Math.hypot(bot.pos.x - player.pos.x, bot.pos.z - player.pos.z);
    const nearPlayer = dp < 132;
    bot.fireCd -= dt; bot.retargetT -= dt; bot.strafeTimer -= dt; bot.healCd -= dt; bot.reactionCd -= dt; bot.coarseCd -= dt;
    if (bot.muzzleTimer > 0) { bot.muzzleTimer -= dt; if (bot.muzzleTimer <= 0 && bot.model) bot.model.muzzle.visible = false; }
    // zone damage
    const z = G.zone;
    if (z.started) {
      const dZ = Math.hypot(bot.pos.x - z.center.x, bot.pos.z - z.center.z);
      if (dZ > z.currentR) {
        bot.zoneTick += dt;
        if (bot.zoneTick >= 0.5) {
          bot.zoneTick -= 0.5; bot.hp -= z.dps * 0.5; bot.lastHitTime = G.matchTime;
          if (bot.hp <= 0) { killBot(bot, null, 'Blue Zone', { zone: true }); return; }
        }
      } else bot.zoneTick = 0;
    }
    // healing timer
    if (bot.healTimer > 0) {
      bot.healTimer -= dt;
      if (bot.healTimer <= 0) { bot.hp = Math.min(100, bot.hp + 48); }
      // stand still while healing (light animation)
      bot.model.legL.rotation.x = IR.damp(bot.model.legL.rotation.x, 0, 10, dt);
      bot.model.legR.rotation.x = IR.damp(bot.model.legR.rotation.x, 0, 10, dt);
      return;
    }
    // target acquisition
    if (bot.retargetT <= 0) {
      bot.retargetT = 0.34 + Math.random() * 0.26;
      const detect = 56 + bot.skill * 34 + bot.aggro * 10;
      let cur = bot.target;
      let curValid = false;
      if (cur && cur.alive && cur !== bot) {
        const dc = Math.hypot(cur.pos.x - bot.pos.x, cur.pos.z - bot.pos.z);
        if (dc < 150 && hasLOS(bot, cur)) curValid = true;
      }
      if (!curValid || Math.random() < 0.22) {
        let best = null, bestScore = 1e9;
        if (player.alive && (G.mode === 'ground' || G.mode === 'vehicle') && dp < detect * 1.05 && hasLOS(bot, player)) {
          best = player; bestScore = dp * 0.9;
        }
        if (nearPlayer) {
          for (const o of G.bots) {
            if (o === bot || !o.alive || o.state !== 'active') continue;
            const d = Math.hypot(o.pos.x - bot.pos.x, o.pos.z - bot.pos.z);
            if (d > detect * 0.95 || d >= bestScore) continue;
            if (hasLOS(bot, o)) { best = o; bestScore = d; }
          }
        }
        if (best && best !== cur) {
          bot.reactionCd = G.diff.reaction * (0.7 + Math.random() * 0.6) * (1.35 - bot.skill * 0.45);
        }
        if (best) { bot.target = best; bot.targetIsPlayer = (best === player); }
        else if (!curValid) { bot.target = null; bot.targetIsPlayer = false; }
      }
    }
    if (bot.fireCd < -0.5) bot.fireCd = -0.5;
    const target = bot.target;
    const engaged = !!(target && target.alive);
    const w = IR.WEAPONS[bot.weaponId];

    // decide if we need to rotate to zone
    let needZone = false;
    const dNext = Math.hypot(bot.pos.x - z.nextCenter.x, bot.pos.z - z.nextCenter.z);
    const dCur = Math.hypot(bot.pos.x - z.center.x, bot.pos.z - z.center.z);
    if (z.started) {
      const urgency = z.final || z.shrinking || z.timeLeft < 18 || z.phaseIndex >= 2;
      if (dCur > z.currentR - 8) needZone = true;
      else if (dNext > Math.max(6, z.nextR - (urgency ? 13 : 9)) && z.timeLeft < 28 && (!engaged || dCur > z.currentR - 40 || z.shrinking || z.timeLeft < 10)) needZone = true;
      if (z.shrinking && dNext > z.nextR * 0.72 && dCur > z.currentR - 45) needZone = true;
    }
    if (engaged && dCur > z.currentR - 4) needZone = true;

    const speedBase = bot.moveSpeed * (0.78 + bot.skill * 0.3);
    let engagedDist = 0, ideal = 30;
    if (engaged) {
      engagedDist = Math.hypot(target.pos.x - bot.pos.x, target.pos.z - bot.pos.z);
      ideal = { Shotgun: 8, SMG: 17, Pistol: 20, 'Assault Rifle': 34, LMG: 30, DMR: 52, 'Sniper Rifle': 66 }[w.cat] || 30;
    }

    // healing when safe
    if (!engaged || engagedDist > ideal * 1.7) {
      if (bot.hp < 52 && (bot.healCount || 0) > 0 && bot.healCd <= 0 && (!needZone || dCur < z.currentR - 25)) {
        bot.healCount--; bot.healTimer = 3.0; bot.healCd = 9 + Math.random() * 8;
        bot.model.legL.rotation.x = 0; bot.model.legR.rotation.x = 0;
        return;
      }
    }

    if (needZone) {
      // run toward a point inside the next circle
      if (!bot.moveDest || bot.moveKind !== 'zone' || Math.hypot(bot.pos.x - bot.moveDest.x, bot.pos.z - bot.moveDest.z) < 2.6) {
        const a = Math.random() * PI * 2, r = Math.sqrt(Math.random()) * Math.max(1.5, z.nextR * 0.42);
        bot.moveDest = { x: z.nextCenter.x + Math.cos(a) * r, z: z.nextCenter.z + Math.sin(a) * r };
        bot.moveKind = 'zone';
      }
      const res = botMoveToward(bot, bot.moveDest.x, bot.moveDest.z, speedBase * 1.48, dt, 1.0);
      if (res.arrived || res.stuck) { bot.moveDest = null; bot.moveKind = null; }
      if (engaged) {
        const desiredYaw = Math.atan2(target.pos.x - bot.pos.x, -(target.pos.z - bot.pos.z));
        if (engagedDist < ideal * 1.6) bot.yaw = IR.dampAngle(bot.yaw, desiredYaw, 6, dt);
      }
      // still shoot while rotating if close enough
      botCombatFire(bot, target, engaged, w, dt);
      return;
    }

    if (engaged) {
      const tx = target.pos.x, tz = target.pos.z;
      const desiredYaw = Math.atan2(tx - bot.pos.x, -(tz - bot.pos.z));
      bot.yaw = IR.dampAngle(bot.yaw, desiredYaw, 6.5, dt);
      if (bot.strafeTimer <= 0) {
        bot.strafeTimer = 1.1 + Math.random() * 1.8;
        bot.strafeDir = Math.random() < 0.5 ? -1 : 1;
        bot.advanceDir = engagedDist > ideal * 1.35 ? 1 : (engagedDist < ideal * 0.6 ? -1 : (Math.random() < 0.55 ? 1 : -1));
      }
      let fwdComp = engagedDist > ideal * 1.35 ? 1 : (engagedDist < ideal * 0.62 ? -0.85 : 0.18 * (bot.advanceDir || 0));
      const fx = Math.sin(bot.yaw), fz = -Math.cos(bot.yaw), rx = Math.cos(bot.yaw), rz = Math.sin(bot.yaw);
      let mx = fx * fwdComp + rx * bot.strafeDir * 0.8, mz = fz * fwdComp + rz * bot.strafeDir * 0.8;
      const ml = Math.hypot(mx, mz) || 1; mx /= ml; mz /= ml;
      const spd = speedBase * (engagedDist > ideal * 1.6 ? 1.15 : 0.72);
      const tmp = { x: bot.pos.x + mx * spd * dt, z: bot.pos.z + mz * spd * dt };
      W.resolveCircle(tmp, 0.4, bot.pos.y, 1.78, true);
      bot.pos.x = tmp.x; bot.pos.z = tmp.z;
      bot.pos.y = IR.damp(bot.pos.y, Math.max(-0.3, IR.heightAt(bot.pos.x, bot.pos.z)), 14, dt);
      bot.phase += spd * dt * 2.4;
      const amp = 0.45;
      bot.model.legL.rotation.x = Math.sin(bot.phase) * amp;
      bot.model.legR.rotation.x = -Math.sin(bot.phase) * amp;
      bot.model.root.position.copy(bot.pos);
      bot.model.root.rotation.set(0, -bot.yaw, 0);
      botCombatFire(bot, target, engaged, w, dt);
      return;
    }

    // ---- not engaged: loot / patrol / wander
    if (!bot.moveDest) {
      bot.waitTimer -= dt;
      if (bot.waitTimer <= 0) {
        if (bot.moveKind === 'loot' && bot.lootTarget) {
          botTryLootNearby(bot);
          bot.lootTarget = null;
        }
        // Also opportunistically grab loot when standing next to it
        else if (Math.random() < 0.5) {
          const got = botTryLootNearby(bot);
          if (got) { bot.waitTimer = 0.8; }
        }
        if (!bot.moveDest && bot.waitTimer <= 0) chooseBotGoal(bot);
      }
    }
    if (bot.moveDest) {
      const spd = speedBase * (bot.moveKind === 'zone' ? 1.45 : (bot.moveKind === 'loot' ? 1.05 : 0.95));
      const res = botMoveToward(bot, bot.moveDest.x, bot.moveDest.z, spd, dt, bot.moveKind === 'loot' ? 1.7 : 1.2);
      if (res.arrived) {
        bot.moveDest = null;
        if (bot.moveKind === 'loot') { bot.lootTimer = 1.2 + Math.random() * 1.6; bot.waitTimer = bot.lootTimer; }
        else { bot.waitTimer = 0.35 + Math.random() * 1.1; bot.moveKind = null; }
      } else if (res.stuck) {
        bot.moveDest = null; bot.waitTimer = 0.2; bot.moveKind = null; bot.lootTarget = null;
        bot._stuckCount = (bot._stuckCount || 0) + 1;
      } else if (bot.moveKind !== 'loot' && bot.fireCd < -0.2) {
        // nothing
      }
    }
  }

  function botCombatFire(bot, target, engaged, w, dt) {
    if (!engaged || !w) return;
    if (bot.reactionCd > 0) return;
    // occasionally opportunistically loot mid-fight? no
    if (bot.fireCd > 0) return;
    const isPlayer = bot.targetIsPlayer;
    // LOS check before each shot (needed for fairness)
    if (!hasLOS(bot, target)) {
      // couldn't shoot; re-evaluate target soon
      bot.retargetT = Math.min(bot.retargetT, 0.1);
      bot.fireCd = 0.16;
      return;
    }
    botShootAt(bot, target, isPlayer);
    if (w.auto) {
      if (!bot.burstLeft || bot.burstLeft <= 0) {
        bot.burstLeft = 2 + Math.floor(Math.random() * 4);
        bot.fireCd = Math.max(0.07, 60 / w.rpm) * (1.1 + Math.random() * 0.5);
      } else {
        bot.burstLeft--;
        bot.fireCd = Math.max(0.07, 60 / w.rpm) * (1.15 + Math.random() * 0.55);
        if (bot.burstLeft <= 0) { bot.burstLeft = 0; bot.fireCd += 0.55 + Math.random() * 0.85; }
      }
    } else {
      let cd = Math.max(0.24, (60 / w.rpm) * (1.8 + Math.random()));
      if (w.cat === 'Sniper Rifle') cd += 0.9 + Math.random() * 1.1;
      else if (w.cat === 'Shotgun') cd += 0.28;
      bot.fireCd = cd;
    }
  }

  function updateBotCoarse(dt) {
    if (!G.landed || !player.alive || G.matchTime < 16) return;
    for (const bot of G.bots) {
      if (!bot.alive || bot.state !== 'active') continue;
      const dp = Math.hypot(bot.pos.x - player.pos.x, bot.pos.z - player.pos.z);
      if (dp < 135) continue;
      bot.coarseCd -= dt;
      if (bot.coarseCd > 0) continue;
      bot.coarseCd = 0.9 + Math.random() * 0.7;
      let best = null, bd = 1e9;
      for (const o of G.bots) {
        if (o === bot || !o.alive || o.state !== 'active') continue;
        if (Math.hypot(o.pos.x - player.pos.x, o.pos.z - player.pos.z) < 135) continue;
        const d = Math.hypot(o.pos.x - bot.pos.x, o.pos.z - bot.pos.z);
        if (d < bd) { bd = d; best = o; }
      }
      if (!best || bd > 68) continue;
      const w = IR.WEAPONS[bot.weaponId], wo = IR.WEAPONS[best.weaponId];
      if (!w || !wo) continue;
      // One-sided simulated exchanges: enough to make the far side of the island feel alive
      // without wiping out the lobby before the player has a chance to fight.
      let pAtk = (0.0125 + G.zone.phaseIndex * 0.0052) * G.diff.coarse * (0.62 + bot.aggro * 0.42);
      if (G.zone.final) pAtk *= 1.5;
      if (G.aliveCount <= 5) pAtk *= 0.6;
      if (Math.random() >= pAtk) continue;
      const rangeF = clamp(1.08 - bd / 100, 0.34, 1);
      if (Math.random() < 0.56) {
        applyDamageBot(best, w.botDmg * G.diff.damage * (0.8 + Math.random() * 1.2) * rangeF * 0.95, bot, w.name, { isBot: true });
      } else {
        applyDamageBot(bot, wo.botDmg * G.diff.damage * (0.8 + Math.random() * 1.2) * rangeF * 0.85, best, wo.name, { isBot: true });
      }
    }
  }

  function updateBots(dt) {
    for (const bot of G.bots) {
      if (!bot.alive) continue;
      if (bot.state === 'drop') updateBotDrop(bot, dt);
      else if (bot.state === 'active') updateBotActive(bot, dt);
    }
    if (!G.pendingEnd) updateBotCoarse(dt);
  }

  /* ====================================================================== */
  /* ZONE & AIRDROPS                                                        */
  /* ====================================================================== */
  function pickNextZoneCenter(cur, curR, nextR) {
    const maxOff = Math.max(0, (curR - nextR) * 0.7);
    for (let i = 0; i < 60; i++) {
      const a = Math.random() * PI * 2, d = Math.sqrt(Math.random()) * maxOff;
      const nx = cur.x + Math.cos(a) * d, nz = cur.z + Math.sin(a) * d;
      if (Math.hypot(nx, nz) > 395) continue;
      if (IR.heightAt(nx, nz) < 2.2) continue;
      if (W.isInsideBuilding(nx, nz, 10)) continue;
      if (IR.slopeAt(nx, nz) > 0.62) continue;
      return { x: nx, z: nz };
    }
    return { x: cur.x * 0.72, z: cur.z * 0.72 };
  }
  function initZone() {
    const z = G.zone, ph = IR.ZONE_PHASES[0];
    z.started = false; z.phaseIndex = 0; z.center = { x: 0, z: 0 }; z.currentR = IR.INITIAL_ZONE_RADIUS;
    z.nextR = ph.radius; z.nextCenter = pickNextZoneCenter(z.center, z.currentR, ph.radius);
    z.timeLeft = ph.wait; z.shrinking = false; z.shrinkT = 0; z.shrinkDur = 0;
    z.fromCenter = { x: 0, z: 0 }; z.fromR = z.currentR; z.final = false; z.dps = ph.dps; z.warned10 = false;
    updateZoneMesh();
  }
  function updateZoneMesh() {
    if (!zoneMesh) return;
    const z = G.zone;
    zoneMesh.visible = z.started;
    zoneMesh.position.set(z.center.x, -4, z.center.z);
    zoneMesh.scale.set(z.currentR, 1, z.currentR);
    zoneMesh.material.uniforms.uTime.value = G.time;
    zoneMesh.material.uniforms.uCam.value.copy(camera.position);
    zoneMesh.material.uniforms.uIntensity.value = z.final ? 1.5 : (z.shrinking ? 1.25 : 1.0);
    const col = z.shrinking ? 0x3fb6ff : (z.final ? 0x2a7dff : 0x2f9dff);
    zoneMesh.material.uniforms.uColor.value.setHex(col);
  }
  function updateZone(dt) {
    const z = G.zone, phases = IR.ZONE_PHASES;
    if (!z.started) { updateZoneMesh(); return; }
    if (z.final) {
      z.dps = phases[phases.length - 1].dps;
      applyZoneDamage(dt); updateZoneMesh(); return;
    }
    const ph = phases[z.phaseIndex];
    z.dps = ph.dps;
    if (!z.shrinking) {
      z.timeLeft -= dt;
      if (!z.warned10 && z.timeLeft <= 10) {
        z.warned10 = true; IR.audio.playZoneTick();
        UI.notify('Zone closes in 10 seconds!', 'zone');
      }
      if (z.timeLeft <= 0) {
        z.shrinking = true; z.shrinkT = 0; z.shrinkDur = ph.shrink;
        z.fromCenter = { x: z.center.x, z: z.center.z }; z.fromR = z.currentR; z.warned10 = false;
        IR.audio.playZoneWarn(); UI.notify('The blue zone is closing!', 'warn');
      }
    } else {
      z.shrinkT += dt;
      const u = clamp(z.shrinkT / z.shrinkDur, 0, 1);
      z.center.x = IR.lerp(z.fromCenter.x, z.nextCenter.x, u);
      z.center.z = IR.lerp(z.fromCenter.z, z.nextCenter.z, u);
      z.currentR = IR.lerp(z.fromR, z.nextR, u);
      if (u >= 1) {
        z.center = { x: z.nextCenter.x, z: z.nextCenter.z }; z.currentR = z.nextR; z.shrinking = false;
        if (z.phaseIndex < phases.length - 1) {
          z.phaseIndex++;
          const np = phases[z.phaseIndex];
          z.nextR = np.radius; z.nextCenter = pickNextZoneCenter(z.center, z.currentR, np.radius);
          z.timeLeft = np.wait; z.warned10 = false;
          IR.audio.playZoneTick(); UI.notify('New safe zone revealed on the map', 'zone');
        } else {
          z.final = true; z.timeLeft = 0; z.nextCenter = { x: z.center.x, z: z.center.z }; z.nextR = z.currentR;
          UI.notify('FINAL ZONE — fight to the end!', 'warn'); IR.audio.playZoneWarn();
        }
      }
    }
    applyZoneDamage(dt);
    updateZoneMesh();
  }
  function applyZoneDamage(dt) {
    const z = G.zone;
    if (player.alive && (G.mode === 'ground' || G.mode === 'vehicle')) {
      const d = Math.hypot(player.pos.x - z.center.x, player.pos.z - z.center.z);
      if (d > z.currentR) {
        player.zoneTick += dt;
        while (player.zoneTick >= 0.5 && player.alive) {
          player.zoneTick -= 0.5;
          damagePlayer(z.dps * 0.5, 'Blue Zone', { type: 'zone', source: 'zone' });
        }
      } else player.zoneTick = 0;
    }
  }

  /* ---------- Airdrops ---------- */
  let crateGeo = null;
  function getCrateGeo() {
    if (crateGeo) return crateGeo;
    const b = new IR.GeoBuilder();
    const blue = '#315f86', blueL = '#4579a2', band = '#d34e36', metal = '#c8d1d7';
    b.addBox(0, 0.48, 0, 1.25, 0.9, 0.95, blue);
    b.addBox(0, 0.96, 0, 1.3, 0.12, 1.0, blueL);
    b.addBox(0, 0.08, 0, 1.3, 0.16, 1.0, '#222c34');
    for (const x of [-0.46, 0.46]) {
      b.addBox(x, 0.5, 0, 0.13, 0.96, 1.01, band);
      b.addBox(x, 0.5, -0.49, 0.14, 0.96, 0.06, shadeColor(band, -0.08));
      b.addBox(x, 0.5, 0.49, 0.14, 0.96, 0.06, shadeColor(band, -0.08));
    }
    b.addBox(0, 0.52, -0.49, 1.3, 0.16, 0.06, metal);
    b.addBox(0, 0.52, 0.49, 1.3, 0.16, 0.06, metal);
    b.addBox(0, 0.52, -0.5, 0.32, 0.34, 0.06, metal);
    b.addBox(0, 0.52, -0.54, 0.16, 0.16, 0.03, band);
    // glowing beacon strips
    b.addBox(0, 1.04, 0, 0.5, 0.04, 0.14, '#ffb14a');
    crateGeo = b.build(IR.materials.vertex).geometry;
    return crateGeo;
  }

  function removeAirdrop(a) {
    if (!a) return;
    if (a.root) {
      if (a.smoke) for (const s of a.smoke) { if (s.sprite.material) s.sprite.material.dispose(); }
      scene.remove(a.root);
    }
    a.active = false;
  }

  function spawnAirdropSmoke(a) {
    a.smoke = [];
    for (let i = 0; i < 13; i++) {
      const mat = new T.SpriteMaterial({ map: smokeTex, color: i % 3 === 0 ? 0xe86045 : 0xcf3f2f, transparent: true, opacity: 0.0, depthWrite: false });
      const sp = new T.Sprite(mat);
      sp.position.set(0, 1, 0);
      a.root.add(sp);
      a.smoke.push({ sprite: sp, phase: Math.random() * 1.0, rate: 0.16 + Math.random() * 0.11 });
    }
  }

  function spawnAirdrop() {
    const z = G.zone;
    const cx = z.shrinking || z.final ? z.nextCenter.x : z.nextCenter.x;
    const cz = z.nextCenter.z;
    const maxR = Math.max(30, Math.min(z.nextR * 0.72, 210));
    let tx = null, tz = null;
    for (let i = 0; i < 160; i++) {
      const a = Math.random() * PI * 2, r = Math.sqrt(Math.random()) * maxR;
      const x = cx + Math.cos(a) * r, zz = cz + Math.sin(a) * r;
      if (Math.hypot(x, zz) > 480) continue;
      if (!W.isOpenGround(x, zz, { radius: 6 })) continue;
      if (player.alive && Math.hypot(x - player.pos.x, zz - player.pos.z) < 22) continue;
      let bad = false;
      for (const o of G.airdrops) if (o.active && Math.hypot(o.x - x, o.z - zz) < 22) bad = true;
      if (bad) continue;
      tx = x; tz = zz; break;
    }
    if (tx === null) {
      for (let i = 0; i < 200; i++) {
        const x = rr(-360, 360), zz = rr(-360, 360);
        if (W.isOpenGround(x, zz, { radius: 5 })) { tx = x; tz = zz; break; }
      }
    }
    if (tx === null) { tx = 0; tz = 0; }
    const ty = IR.heightAt(tx, tz);
    const root = new T.Group();
    const crate = new T.Mesh(getCrateGeo(), IR.materials.vertex);
    crate.castShadow = true; crate.receiveShadow = false;
    root.add(crate);
    const chute = IR.createParachute(1);
    chute.scale.setScalar(0.42);
    chute.position.y = 0.65;
    chute.visible = true;
    root.add(chute);
    // red glow marker on ground
    const markerMat = new T.SpriteMaterial({ map: glowTex, color: 0xff4a3a, transparent: true, opacity: 0.6, depthWrite: false, blending: T.AdditiveBlending });
    const marker = new T.Sprite(markerMat);
    marker.scale.set(7, 7, 1); marker.position.y = 0.6; marker.visible = false;
    root.add(marker);
    root.position.set(tx + rr(-25, 25), 225, tz + rr(-25, 25));
    scene.add(root);
    const a = {
      active: true, state: 'falling', x: tx, z: tz, y: 225, targetY: ty, opened: false, root, chute, marker, markerMat, smoke: null,
      startX: root.position.x, startZ: root.position.z, startY: 225, fallT: 0, fallDur: rr(8.8, 10.5), sway: Math.random() * 6.28
    };
    G.airdrops.push(a); G.airdropCount++;
    UI.notify('Supply drop incoming — it carries top-tier loot!', 'zone');
    IR.audio.playAirdrop();
  }

  G.openAirdrop = function (a) {
    if (!a || a.opened || a.state !== 'landed') return;
    a.opened = true;
    IR.audio.playCrateOpen();
    UI.notify('Supply drop opened! Grab the rare loot.', 'good');
    if (a.marker) a.marker.visible = false;
    const specs = [];
    const weapons = IR.shuffle(IR.AIRDROP_WEAPONS.slice());
    specs.push(makeWeaponSpec(weapons[0], 1));
    if (Math.random() < 0.5) specs.push(makeWeaponSpec(weapons[1], 1));
    const primaryAmmo = IR.WEAPONS[weapons[0]].ammo;
    specs.push({ itemId: primaryAmmo, count: primaryAmmo === '.300' ? 20 : 60 });
    if (weapons[1]) { const a2 = IR.WEAPONS[weapons[1]].ammo; if (a2 !== primaryAmmo) specs.push({ itemId: a2, count: a2 === '.300' ? 20 : 45 }); }
    specs.push({ itemId: 'helmet3', count: 1 });
    specs.push({ itemId: 'vest3', count: 1 });
    specs.push({ itemId: 'medkit', count: 1 });
    specs.push({ itemId: 'painkiller', count: 1 });
    if (Math.random() < 0.45) specs.push({ itemId: 'pack3', count: 1 });
    specs.push({ itemId: Math.random() < 0.5 ? 'firstaid' : 'energy', count: 1 });
    const n = specs.length;
    for (let i = 0; i < n; i++) {
      const ang = (i / n) * PI * 2 + rr(-0.15, 0.15);
      const rad = 1.75 + rr(-0.25, 0.35);
      const px = a.x + Math.cos(ang) * rad, pz = a.z + Math.sin(ang) * rad;
      let gy = W.groundAt(px, pz, a.y + 0.6, 0.9);
      if (Math.abs(gy - a.y) > 2) gy = a.y;
      spawnLootNode(Object.assign({}, specs[i], { x: px, y: gy + 0.03, z: pz, rarity: specs[i].weapon ? IR.WEAPONS[specs[i].weapon].rarity : (IR.ITEMS[specs[i].itemId] ? IR.ITEMS[specs[i].itemId].rarity : (IR.AMMO[specs[i].itemId] ? IR.AMMO[specs[i].itemId].rarity : 4)), source: 'airdrop' }));
    }
  };

  function updateAirdrops(dt) {
    const z = G.zone;
    if (z.started && !z.final && !G.pendingEnd) {
      G.airdropTimer -= dt;
      const active = G.airdrops.filter((a) => a.active).length;
      if (G.airdropTimer <= 0) {
        if (G.airdropCount < 4 && active < IR.AIRDROP.maxActive) { spawnAirdrop(); G.airdropTimer = IR.AIRDROP.interval; }
        else G.airdropTimer = 12;
      }
    }
    for (const a of G.airdrops) {
      if (!a.active) continue;
      if (a.state === 'falling') {
        a.fallT += dt;
        const u = clamp(a.fallT / a.fallDur, 0, 1);
        a.x = IR.lerp(a.startX, a.x, 0); // keep target x fixed (a.x is target)
        const hx = IR.lerp(a.startX, a._tx === undefined ? (a._tx = a.x) : a._tx, IR.smoothstep(0, 0.96, u));
        const hz = IR.lerp(a.startZ, a._tz === undefined ? (a._tz = a.z) : a._tz, IR.smoothstep(0, 0.96, u));
        const y = a.targetY + (a.startY - a.targetY) * (1 - u * u);
        a.y = y;
        a.sway += dt * 1.6;
        a.root.position.set(hx + Math.sin(a.sway) * 0.6 * (1 - u), y, hz + Math.cos(a.sway * 0.8) * 0.5 * (1 - u));
        a.root.rotation.z = Math.sin(a.sway) * 0.08 * (1 - u);
        if (u >= 1) {
          a.state = 'landed'; a.x = a._tx; a.z = a._tz; a.y = a.targetY;
          a.root.position.set(a.x, a.y, a.z); a.root.rotation.z = 0;
          a.chute.visible = false; a.marker.visible = true;
          spawnAirdropSmoke(a);
          UI.notify('Red smoke spotted — the supply drop has landed!', 'zone');
          IR.audio.playZoneTick();
        }
      } else {
        if (a.marker && a.marker.visible) { const s = 6.2 + Math.sin(G.time * 4) * 0.8; a.marker.scale.set(s, s, 1); }
      }
    }
  }

  /* ====================================================================== */
  /* VEHICLES: ENTER / EXIT / UPDATE                                        */
  /* ====================================================================== */
  function resolveVehicleOverlap(pos, radius, exclude) {
    for (const v of G.vehicles) {
      if (v === exclude || v.driver || !v.root.visible) continue;
      const dx = pos.x - v.pos.x, dz = pos.z - v.pos.z;
      const d = Math.hypot(dx, dz), minD = radius + v.radius * 0.92;
      if (d < minD && d > 0.001) { pos.x += (dx / d) * (minD - d); pos.z += (dz / d) * (minD - d); }
    }
  }

  function tryExitSpot(veh) {
    const rx = Math.cos(veh.yaw), rz = Math.sin(veh.yaw); // right vector
    const fx = Math.sin(veh.yaw), fz = -Math.cos(veh.yaw);
    const candidates = [[-1.9, 0], [1.9, 0], [0, 2.9], [0, -2.9], [-2.4, 1.2], [2.4, 1.2]];
    for (const [side, back] of candidates) {
      const tmp = { x: veh.pos.x + rx * side - fx * (-back), z: veh.pos.z + rz * side - fz * (-back) };
      W.resolveCircle(tmp, 0.42, veh.pos.y + 1.0, 1.8, true);
      resolveVehicleOverlap(tmp, 0.42, veh);
      const dx = tmp.x - veh.pos.x, dz = tmp.z - veh.pos.z;
      if (Math.hypot(dx, dz) < 1.1) continue;
      if (!W.isInsideBuilding(tmp.x, tmp.z, 0.2) || true) {
        const g = W.groundAt(tmp.x, tmp.z, veh.pos.y + 1.4, 1.3);
        if (g > veh.pos.y - 2.2 && IR.heightAt(tmp.x, tmp.z) > -0.85) return { x: tmp.x, y: g, z: tmp.z };
      }
    }
    return { x: veh.pos.x, y: W.groundAt(veh.pos.x, veh.pos.z, veh.pos.y + 1, 1), z: veh.pos.z };
  }

  function enterVehicle(veh) {
    if (!veh || veh.driver || G.mode !== 'ground' || !player.alive || G.over) return;
    if (player.healing) cancelHeal('Entered vehicle');
    cancelReload(); player.adsHeld = false; G.adsAmt = 0; G.scopedIn = false; player.crouch = false;
    player.vehicle = veh; veh.driver = player;
    setBodyMode('vehicle');
    player.model.root.visible = false; G.fpView.visible = false;
    IR.audio.startEngine(); IR.audio.playEquip();
    UI.clearInteract();
    UI.notify('Entered ' + veh.name + ' — W/S throttle · A/D steer · SPACE handbrake · F exit', 'info');
  }

  function exitVehicle(silent) {
    const veh = player.vehicle; if (!veh) return;
    if (!silent && Math.abs(veh.speed) > 9) { UI.notify('Slow down before jumping out!', 'warn'); return; }
    const spot = tryExitSpot(veh);
    const wasMode = G.mode;
    veh.driver = null; player.vehicle = null; veh.speed = 0; veh.steer = 0;
    IR.audio.stopEngine();
    if (silent) return;
    player.pos.set(spot.x, spot.y, spot.z);
    player.yaw = veh.yaw; player.pitch = 0; player.vel.set(0, 0, 0); player.onGround = true;
    player.moveVel.x = 0; player.moveVel.z = 0;
    if (wasMode === 'vehicle') setBodyMode('ground');
    IR.audio.playStep(false);
    UI.clearInteract();
  }
  G.enterVehicle = enterVehicle;

  function updateVehicle(dt) {
    const veh = player.vehicle;
    if (!veh) { setBodyMode('ground'); player.onGround = true; return; }
    const throttle = (hasKey('KeyW') || hasKey('ArrowUp') ? 1 : 0) - (hasKey('KeyS') || hasKey('ArrowDown') ? 1 : 0);
    const steer = (hasKey('KeyD') || hasKey('ArrowRight') ? 1 : 0) - (hasKey('KeyA') || hasKey('ArrowLeft') ? 1 : 0);
    const handbrake = hasKey('Space');
    const res = veh.update(dt, throttle, steer, handbrake);
    player.pos.copy(veh.pos); player.yaw = veh.yaw;
    IR.audio.updateEngine(veh.speed, throttle);
    if (res.collision && res.impact > 4 && veh.bumpSoundCd <= 0) {
      IR.audio.playVehicleHit(res.impact / 22); veh.bumpSoundCd = 0.35; G.shake = Math.min(0.7, G.shake + Math.min(0.4, res.impact / 45));
    }
    veh.bumpSoundCd -= dt;
    // run over bots
    const sp = Math.abs(veh.speed);
    if (sp > 4.5) {
      for (const bot of G.bots) {
        if (!bot.alive || bot.state !== 'active') continue;
        const dx = bot.pos.x - veh.pos.x, dz = bot.pos.z - veh.pos.z;
        const d = Math.hypot(dx, dz);
        if (d < (veh.type === 'jeep' ? 2.05 : 1.75) && Math.abs(bot.pos.y - veh.pos.y) < 2.2) {
          if (bot._carHitT && G.matchTime - bot._carHitT < 0.9) continue;
          bot._carHitT = G.matchTime;
          const dmg = sp * 5.6 + 12;
          applyDamageBot(bot, dmg, player, veh.name, { part: 'body', isBot: false, primary: true });
          veh.speed *= 0.84;
          G.shake = Math.min(0.8, G.shake + 0.35);
          IR.audio.playVehicleHit(0.8);
        }
      }
    }
  }

  /* ====================================================================== */
  /* PLAYER: JUMP / DROP / GROUND / INPUT ACTIONS                           */
  /* ====================================================================== */
  function playerJumpFromPlane() {
    if (G.mode !== 'plane' || !G.plane) return;
    const pl = G.plane;
    player.chuteOpen = false;
    player.pos.set(pl.pos.x + pl.dir.x * 2.5, pl.pos.y - 5, pl.pos.z + pl.dir.z * 2.5);
    player.yaw = pl.yaw; player.pitch = -0.24;
    player.vel.set(pl.dir.x * pl.speed * 0.5, -16, pl.dir.z * pl.speed * 0.5);
    player.onGround = false; player.freefallTime = 0; pl.playerLeft = true;
    setBodyMode('drop'); G.adsAmt = 0; G.scopedIn = false;
    G.camSnap = false; camera.fov = 74;
    player.model.root.visible = true; player.model.setChute(false);
    IR.audio.stopPlane(); IR.audio.startWind(); IR.audio.updateWind(0.55);
    UI.notify('Freefall! Aim for a town, press SPACE to open your parachute.', 'zone');
  }

  function openPlayerChute(auto) {
    if (G.mode !== 'drop' || player.chuteOpen) return;
    player.chuteOpen = true;
    player.model.setChute(true);
    IR.audio.updateWind(0.25);
    if (!auto) UI.notify('Parachute deployed — steer with mouse and glide with W', 'info');
  }

  function landPlayer(gy) {
    player.pos.y = gy; player.vel.set(0, 0, 0); player.onGround = true; player.chuteOpen = false;
    player.moveVel.x = 0; player.moveVel.z = 0;
    player.model.setChute(false);
    setBodyMode('ground');
    IR.audio.stopWind(); IR.audio.playStep(true);
    if (!G.zone.started) { G.zone.started = true; G.landed = true; G.airdropTimer = IR.AIRDROP.firstDelay; }
    else G.landed = true;
    UI.notify('Boots on the ground. Loot up, stay inside the blue zone!', 'info');
    // reset camera fov twist
    G.camSnap = false;
  }

  function updateDrop(dt) {
    const f = (hasKey('KeyW') || hasKey('ArrowUp') ? 1 : 0) - (hasKey('KeyS') || hasKey('ArrowDown') ? 1 : 0);
    const side = (hasKey('KeyD') || hasKey('ArrowRight') ? 1 : 0) - (hasKey('KeyA') || hasKey('ArrowLeft') ? 1 : 0);
    const fx = Math.sin(player.yaw), fz = -Math.cos(player.yaw), rx = Math.cos(player.yaw), rz = Math.sin(player.yaw);
    const surfBelow = W.groundAt(player.pos.x, player.pos.z, player.pos.y, 0.6);
    const agl = player.pos.y - surfBelow;
    if (!player.chuteOpen) {
      const speedH = 11 + Math.max(0, f) * 13 + Math.min(0, f) * 5;
      player.vel.x = IR.damp(player.vel.x, fx * speedH + rx * side * 6, 1.9, dt);
      player.vel.z = IR.damp(player.vel.z, fz * speedH + rz * side * 6, 1.9, dt);
      player.vel.y = IR.damp(player.vel.y, -33 - Math.max(0, f) * 17 + Math.min(0, f) * 9, 2.0, dt);
      player.freefallTime += dt;
      IR.audio.updateWind(clamp(-player.vel.y / 58, 0.3, 1));
      if (agl < 82) openPlayerChute(true);
    } else {
      const speedH = 8.2 + Math.max(0, f) * 5.6;
      player.vel.x = IR.damp(player.vel.x, fx * speedH + rx * side * 5.5, 2.4, dt);
      player.vel.z = IR.damp(player.vel.z, fz * speedH + rz * side * 5.5, 2.4, dt);
      player.vel.y = IR.damp(player.vel.y, -7.2 - Math.max(0, f) * 2.3, 2.5, dt);
      IR.audio.updateWind(0.22 + Math.max(0, f) * 0.08);
    }
    player.pos.x += player.vel.x * dt; player.pos.y += player.vel.y * dt; player.pos.z += player.vel.z * dt;
    if (Math.abs(player.pos.x) > 720) { player.pos.x = clamp(player.pos.x, -720, 720); player.vel.x *= -0.3; }
    if (Math.abs(player.pos.z) > 720) { player.pos.z = clamp(player.pos.z, -720, 720); player.vel.z *= -0.3; }
    const g2 = W.groundAt(player.pos.x, player.pos.z, player.pos.y, 0.7);
    if (player.pos.y <= g2 + 0.22) {
      if (!player.chuteOpen) openPlayerChute(true);
      landPlayer(g2);
    }
  }

  function cancelSprintForCombat() { player.sprinting = false; }

  function updateGround(dt) {
    const p = player;
    if (!p.alive) return;
    // inputs
    const fwd = (hasKey('KeyW') || hasKey('ArrowUp') ? 1 : 0) - (hasKey('KeyS') || hasKey('ArrowDown') ? 1 : 0);
    const strafe = (hasKey('KeyD') || hasKey('ArrowRight') ? 1 : 0) - (hasKey('KeyA') || hasKey('ArrowLeft') ? 1 : 0);
    const shift = hasKey('ShiftLeft') || hasKey('ShiftRight');
    const g0 = W.groundAt(p.pos.x, p.pos.z, p.pos.y, 0.74);
    p.water = g0 < -0.8 && p.onGround;
    let wantSprint = shift && fwd > 0 && !p.adsHeld && !p.triggerHeld && !p.crouch && !p.healing && p.onGround && !p.water;
    if (wantSprint && p.healing) cancelHeal('Sprint cancelled healing');
    if (wantSprint) { if (hasKey('KeyD') && hasKey('KeyA')) wantSprint = false; }
    p.sprinting = wantSprint;
    const aw = activeWeapon();
    let maxSpeed = 4.55;
    if (p.crouch) maxSpeed = 2.65;
    else if (p.sprinting) maxSpeed = 6.85;
    else if (G.adsAmt > 0.5) maxSpeed = 2.9;
    else if (p.healing) maxSpeed = 2.1;
    if (aw) maxSpeed *= (IR.WEAPONS[aw.id].moveMult || 1);
    if (p.boost > 0) maxSpeed *= 1 + (clamp(p.boost, 0, 100) / 100) * 0.06;
    if (p.water) maxSpeed = Math.min(maxSpeed, 2.45);
    if (p.healing) maxSpeed = Math.min(maxSpeed, 2.2);
    const fx = Math.sin(p.yaw), fz = -Math.cos(p.yaw), rx = Math.cos(p.yaw), rz = Math.sin(p.yaw);
    let dx = fx * fwd + rx * strafe, dz = fz * fwd + rz * strafe;
    const dl = Math.hypot(dx, dz);
    if (dl > 1e-4) { dx /= dl; dz /= dl; }
    const targetVx = dx * maxSpeed, targetVz = dz * maxSpeed;
    const response = p.onGround ? 13 : 2.3;
    p.moveVel.x = IR.damp(p.moveVel.x, targetVx, response, dt);
    p.moveVel.z = IR.damp(p.moveVel.z, targetVz, response, dt);
    p.movingFast = Math.hypot(p.moveVel.x, p.moveVel.z) > 3.1;

    // jump
    if (G.jumpQueued) {
      G.jumpQueued = false;
      if (p.onGround && !p.crouch && !p.water) {
        p.vel.y = 6.4; p.onGround = false;
        if (p.healing) cancelHeal('Jump cancelled healing');
      }
    }

    // horizontal movement + collisions
    const oldX = p.pos.x, oldZ = p.pos.z;
    const tmp = { x: p.pos.x + p.moveVel.x * dt, z: p.pos.z + p.moveVel.z * dt };
    W.resolveCircle(tmp, 0.42, p.pos.y, p.crouch ? 1.35 : 1.8, true);
    resolveVehicleOverlap(tmp, 0.42, null);
    // world bounds
    const rr0 = Math.hypot(tmp.x, tmp.z);
    if (rr0 > 705) { tmp.x *= 705 / rr0; tmp.z *= 705 / rr0; }
    p.pos.x = tmp.x; p.pos.z = tmp.z;
    const moved = Math.hypot(p.pos.x - oldX, p.pos.z - oldZ);
    p.stats.distance += moved;
    if (p.onGround && moved > 0.0005) {
      p.stepAcc += moved;
      const stride = p.sprinting ? 2.25 : 1.75;
      if (p.stepAcc > stride) { p.stepAcc = 0; IR.audio.playStep(p.sprinting); }
    }
    p.stepPhase += moved * (p.sprinting ? 1.65 : 2.1) * 2.2;

    // vertical movement / ground follow
    const prevY = p.pos.y;
    if (p.onGround) {
      const g = W.groundAt(p.pos.x, p.pos.z, prevY, 0.74);
      if (g < prevY - 0.46) { p.onGround = false; p.vel.y = 0; }
      else { p.pos.y = g; p.vel.y = 0; }
    } else {
      p.vel.y -= 24 * dt;
      const newY = prevY + p.vel.y * dt;
      const g = W.groundAt(p.pos.x, p.pos.z, prevY, 0.74);
      if (newY <= g) {
        if (p.vel.y < -15.5) { const dmg = Math.round((Math.abs(p.vel.y) - 15.5) * 4.2 + 5); if (dmg > 0) damagePlayer(dmg, 'Fall', { type: 'fall', source: 'fall' }); }
        if (p.alive) { p.pos.y = g; p.vel.y = 0; p.onGround = true; }
      } else { p.pos.y = newY; }
    }
    // safety: never fall through the world
    if (p.pos.y < -30) { p.pos.set(p.pos.x, W.groundAt(p.pos.x, p.pos.z, 100, 200), p.pos.z); p.vel.y = 0; p.onGround = true; }

    // combat timers
    p.cooldown = Math.max(0, p.cooldown - dt);
    if (p.reloading) {
      p.reloading.time += dt;
      if (p.reloading.time >= p.reloading.dur) finishReload();
    }
    if (p.healing) {
      p.healing.time += dt;
      if (p.healing.time >= p.healing.dur) finishHeal();
    }
    if (p.boost > 0) {
      p.boost = Math.max(0, p.boost - 0.33 * dt);
      if (p.hp > 0 && p.hp < 75) p.hp = Math.min(75, p.hp + 0.55 * dt);
    }

    // automatic fire
    if (p.triggerHeld && !p.reloading && !G.paused && !G.overlay) {
      const aw2 = activeWeapon();
      if (aw2 && IR.WEAPONS[aw2.id].auto) tryFire();
    }
    G.currentSpread = currentSpreadValue();
  }

  /* ====================================================================== */
  /* INTERACTION                                                            */
  /* ====================================================================== */
  function updateInteract() {
    if (G.over || G.pendingEnd) { G.interactTarget = null; UI.clearInteract(); return; }
    if (G.mode === 'vehicle' && player.vehicle) {
      G.interactTarget = { type: 'exit' };
      UI.setInteract('Exit ' + player.vehicle.name, null);
      return;
    }
    if (G.mode !== 'ground' || !player.alive) { G.interactTarget = null; UI.clearInteract(); return; }
    let best = null, bestScore = 1e9;
    // airdrops first
    for (const a of G.airdrops) {
      if (!a.active || a.state !== 'landed' || a.opened) continue;
      const d = Math.hypot(a.x - player.pos.x, a.z - player.pos.z);
      if (d < 3.7 && Math.abs((a.y + 0.4) - player.pos.y) < 3.2 && d - 1.2 < bestScore) {
        best = { type: 'airdrop', a, text: 'Open Supply Drop', rarity: 5 }; bestScore = d - 1.2;
      }
    }
    for (const n of G.loot.nodes) {
      if (!n.active) continue;
      const dx = n.x - player.pos.x, dz = n.z - player.pos.z;
      if (Math.abs(dx) > 3 || Math.abs(dz) > 3) continue;
      const dy = n.y - player.pos.y;
      if (dy < -2.2 || dy > 3.0) continue;
      const d = Math.hypot(dx, dz);
      if (d > 2.85 || d >= bestScore) continue;
      let text = 'Pick up ' + itemDisplayName(n);
      if (n.weapon) text = 'Pick up ' + IR.WEAPONS[n.weapon].name + '  [' + IR.WEAPONS[n.weapon].cat + ']';
      else if (IR.AMMO[n.itemId]) text = 'Pick up ' + IR.AMMO[n.itemId].name + ' Rounds' + (n.count > 1 ? ' ×' + n.count : '');
      else if (IR.ITEMS[n.itemId]) {
        const def = IR.ITEMS[n.itemId];
        if (def.kind === 'helmet' || def.kind === 'vest' || def.kind === 'backpack') {
          const cur = player.gear[def.kind];
          text = (cur && cur.lvl >= def.lvl ? 'Swap ' : 'Equip ') + def.name + ' (Lv.' + def.lvl + ')';
        } else text = 'Pick up ' + def.name + (n.count > 1 ? ' ×' + n.count : '');
      }
      best = { type: 'loot', node: n, text, rarity: n.rarity }; bestScore = d;
    }
    for (const v of G.vehicles) {
      if (v.driver || !v.root.visible) continue;
      const d = Math.hypot(v.pos.x - player.pos.x, v.pos.z - player.pos.z);
      if (d < 3.9 && Math.abs(v.pos.y - player.pos.y) < 3.2 && d + 0.9 < bestScore) {
        best = { type: 'vehicle', v, text: 'Drive ' + v.name, rarity: null }; bestScore = d + 0.9;
      }
    }
    if (best) { G.interactTarget = best; UI.setInteract(best.text, best.rarity); }
    else { G.interactTarget = null; UI.clearInteract(); }
  }

  function interact() {
    if (!player.alive || G.over) return;
    if (G.mode === 'vehicle') { exitVehicle(false); return; }
    const t = G.interactTarget;
    if (!t) return;
    if (t.type === 'airdrop') { G.openAirdrop(t.a); }
    else if (t.type === 'loot') { G.pickupLoot(t.node); }
    else if (t.type === 'vehicle') { enterVehicle(t.v); }
    G.interactTarget = null;
  }

  /* ====================================================================== */
  /* CAMERA & FIRST-PERSON VIEWMODEL                                        */
  /* ====================================================================== */
  function computeDir(yaw, pitch, out) {
    const cp = Math.cos(pitch);
    out.set(Math.sin(yaw) * cp, Math.sin(pitch), -Math.cos(yaw) * cp);
    return out;
  }
  function applyFov(target, dt, snap) {
    if (snap) camera.fov = target;
    else camera.fov = IR.damp(camera.fov, target, 11, dt);
    camera.updateProjectionMatrix();
  }

  function updateCameraAndModel(dt) {
    const p = player, aw = activeWeapon();
    G.shake = IR.damp(G.shake, 0, 9, dt);
    // ---------- PLANE ----------
    if (G.mode === 'plane') {
      const pl = G.plane;
      p.model.root.visible = false; G.fpView.visible = false;
      const rx = -pl.dir.z, rz = pl.dir.x;
      _v1.set(pl.pos.x - pl.dir.x * 60 + rx * 11, pl.pos.y + 24, pl.pos.z - pl.dir.z * 60 + rz * 11);
      if (G.camSnap) camera.position.copy(_v1); else camera.position.lerp(_v1, 1 - Math.exp(-2.8 * dt));
      _v2.set(pl.pos.x + pl.dir.x * 26, pl.pos.y - 6, pl.pos.z + pl.dir.z * 26);
      camera.lookAt(_v2);
      applyFov(62, dt, G.camSnap);
      G.camSnap = false;
      return;
    }
    // ---------- DROP / PARACHUTE ----------
    if (G.mode === 'drop') {
      computeDir(p.yaw, p.pitch, _camDir);
      const dist = p.chuteOpen ? 8.4 : 7.2;
      camera.position.set(p.pos.x - _camDir.x * dist, p.pos.y + 1.35 - _camDir.y * dist, p.pos.z - _camDir.z * dist);
      camera.rotation.set(p.pitch, -p.yaw, 0, 'YXZ');
      applyFov(p.chuteOpen ? 74 : 72, dt, false);
      p.model.root.position.copy(p.pos);
      p.model.root.visible = true;
      p.model.setChute(p.chuteOpen);
      p.model.animate(dt, { mode: p.chuteOpen ? 'chute' : 'freefall', yaw: p.yaw, speed: 0, sprint: false, crouch: false, ads: false, healing: false, grounded: false, air: true });
      G.fpView.visible = false;
      G.camSnap = false;
      return;
    }
    // ---------- VEHICLE ----------
    if (G.mode === 'vehicle' && p.vehicle) {
      const v = p.vehicle;
      p.model.root.visible = false; G.fpView.visible = false;
      const fx = Math.sin(v.yaw), fz = -Math.cos(v.yaw);
      const from = _v1.set(v.pos.x, v.pos.y + 2.6, v.pos.z);
      const dist = 8.7 + Math.min(2.5, Math.abs(v.speed) * 0.075);
      const des = _v2.set(v.pos.x - fx * dist, v.pos.y + 4.0, v.pos.z - fz * dist);
      const gh = W.groundAt(des.x, des.z, des.y + 2, 1.0);
      if (des.y < gh + 1.1) des.y = gh + 1.1;
      const dv = _v3.copy(des).sub(from); const dl = dv.length(); dv.multiplyScalar(1 / dl);
      const hit = W.raycastGeometry(from.x, from.y, from.z, dv.x, dv.y, dv.z, dl, { step: 1.5 });
      if (hit.hit) { const allowed = Math.max(2.2, hit.t - 0.35); des.copy(from).addScaledVector(dv, allowed); }
      if (G.camSnap) camera.position.copy(des); else camera.position.lerp(des, 1 - Math.exp(-6.5 * dt));
      _v1.set(v.pos.x + fx * 3.2, v.pos.y + 1.55, v.pos.z + fz * 3.2);
      camera.lookAt(_v1);
      applyFov(68 + Math.min(8, Math.abs(v.speed) * 0.28), dt, G.camSnap);
      G.camSnap = false;
      return;
    }
    // ---------- GROUND / DEAD ----------
    computeDir(p.yaw, p.pitch, _camDir);
    const adsTarget = (G.mode === 'ground' && p.alive && aw && p.adsHeld && !p.reloading && !p.sprinting && p.onGround) ? 1 : 0;
    G.adsAmt = IR.damp(G.adsAmt, adsTarget, 11, dt);
    const def = aw ? IR.WEAPONS[aw.id] : null;
    const scoped = !!(G.mode === 'ground' && p.alive && p.camMode === 'fps' && def && def.scope && G.adsAmt > 0.72 && !p.reloading);
    G.scopedIn = scoped;
    let fovTarget = 74;
    if (def) {
      const zf = def.zoomFov;
      fovTarget = IR.lerp(74, zf, IR.smoothstep(0.15, 0.95, G.adsAmt));
    }
    if (p.sprinting && p.onGround) fovTarget += 3.5;

    if (p.camMode === 'fps') {
      const spd = Math.hypot(p.moveVel.x, p.moveVel.z);
      const eye = p.crouch ? 1.18 : 1.63;
      const bob = (p.onGround && p.alive) ? Math.sin(p.stepPhase) * 0.018 * Math.min(1, spd / 6) * (G.adsAmt > 0.5 ? 0.25 : 1) : 0;
      camera.position.set(p.pos.x, p.pos.y + eye + bob, p.pos.z);
      const sh = G.shake > 0.01 ? (Math.random() - 0.5) * G.shake * 0.018 : 0;
      camera.rotation.set(p.pitch + sh, -p.yaw + sh * 0.5, 0, 'YXZ');
      p.model.root.visible = false;
      G.fpView.visible = !!(G.mode === 'ground' && p.alive && aw && !scoped);
      applyFov(scoped ? def.zoomFov : fovTarget, dt, false);
    } else {
      const eye = p.crouch ? 1.1 : 1.52;
      _rightV.set(Math.cos(p.yaw), 0, Math.sin(p.yaw));
      const tx = p.pos.x + _rightV.x * 0.62, ty = p.pos.y + eye + 0.08, tz = p.pos.z + _rightV.z * 0.62;
      const dist = G.adsAmt > 0.5 ? 2.0 : (p.sprinting ? 4.35 : 3.85);
      const hit = W.raycastGeometry(tx, ty, tz, -_camDir.x, -_camDir.y, -_camDir.z, dist + 0.15, { step: 0.55 });
      const useDist = hit.hit ? Math.max(0.5, hit.t - 0.28) : dist;
      camera.position.set(tx - _camDir.x * useDist, ty - _camDir.y * useDist, tz - _camDir.z * useDist);
      const minY = IR.heightAt(camera.position.x, camera.position.z) + 0.32;
      if (camera.position.y < minY) camera.position.y = minY;
      const sh = G.shake > 0.01 ? (Math.random() - 0.5) * G.shake * 0.014 : 0;
      camera.rotation.set(p.pitch + sh, -p.yaw, 0, 'YXZ');
      G.fpView.visible = false;
      p.model.root.visible = true;
      p.model.root.position.copy(p.pos);
      p.model.animate(dt, {
        mode: aw ? 'hold' : 'unarmed', yaw: p.yaw, speed: Math.hypot(p.moveVel.x, p.moveVel.z),
        sprint: p.sprinting && !p.crouch, crouch: p.crouch, ads: G.adsAmt > 0.5, healing: !!p.healing,
        grounded: p.onGround, air: !p.onGround
      });
      applyFov(fovTarget, dt, false);
    }
    G.camSnap = false;
  }

  function updateFPView(dt) {
    if (!G.fpView) return;
    if (G.fpLight) G.fpLight.intensity = G.fpView.visible ? 1.05 : 0;
    if (!G.fpView.visible) { G.fpMuzzleTimer = 0; if (G.fpMuzzle) G.fpMuzzle.visible = false; G.fpKick = IR.damp(G.fpKick, 0, 12, dt); return; }
    const aw = activeWeapon(); if (!aw) return;
    const def = IR.WEAPONS[aw.id];
    const a = IR.smoothstep(0.15, 0.9, G.adsAmt);
    const hipX = 0.235, hipY = -0.212, hipZ = -0.385;
    const adsX = -0.008, adsY = -0.142, adsZ = -0.33;
    let px = IR.lerp(hipX, adsX, a), py = IR.lerp(hipY, adsY, a), pz = IR.lerp(hipZ, adsZ, a);
    const spd = Math.hypot(player.moveVel.x, player.moveVel.z);
    const bobAmt = (player.onGround ? Math.min(1, spd / 6.2) : 0) * (1 - a * 0.72);
    px += Math.sin(player.stepPhase * 0.5) * 0.013 * bobAmt * 4;
    py += Math.abs(Math.sin(player.stepPhase * 0.5)) * -0.012 * bobAmt * 4 + Math.sin(G.time * 1.7) * 0.002 * (1 - a);
    G.swayX = IR.damp(G.swayX, clamp(-G.lookDX * 0.00065, -0.028, 0.028), 8, dt);
    G.swayY = IR.damp(G.swayY, clamp(G.lookDY * 0.00065, -0.028, 0.028), 8, dt);
    G.lookDX = 0; G.lookDY = 0;
    px += G.swayX * (1 - a * 0.6); py += G.swayY * (1 - a * 0.6);
    G.fpKick = IR.damp(G.fpKick, 0, 14, dt);
    pz += G.fpKick * 0.085; py += G.fpKick * 0.01;
    let rx = G.fpKick * 0.07 + G.swayY * 0.7, ry = -0.04 + G.swayX * 0.6, rz = G.fpKick * 0.02;
    if (player.reloading) {
      const r = clamp(player.reloading.time / player.reloading.dur, 0, 1);
      const s = Math.sin(Math.min(1, r * 1.35) * PI);
      py -= s * 0.19; rx -= s * 0.52; rz += s * 0.32; px += s * 0.035;
    }
    if (player.healing) { py -= 0.07; rz += 0.12; }
    if (player.sprinting && player.onGround) { rz += 0.17; ry += 0.2; px -= 0.025; py -= 0.03; }
    if (player.crouch) { py -= 0.01; }
    // clamp the minimum viewmodel forward distance so geometry never enters near plane
    G.fpView.position.set(px, py, pz);
    G.fpView.rotation.set(rx, ry, rz, 'YXZ');
    G.fpMuzzleTimer -= dt;
    if (G.fpMuzzle) {
      if (G.fpMuzzleTimer > 0) G.fpMuzzle.visible = true; else G.fpMuzzle.visible = false;
    }
  }

  /* ====================================================================== */
  /* MATCH SETUP / CLEANUP                                                  */
  /* ====================================================================== */
  function cleanupDynamic() {
    for (const bot of G.bots) bot.dispose(scene);
    G.bots = [];
    clearLoot();
    for (const v of G.vehicles) scene.remove(v.root);
    G.vehicles = [];
    for (const a of G.airdrops) removeAirdrop(a);
    G.airdrops = [];
    for (const t of G.tracers) { scene.remove(t.line); t.line.geometry.dispose(); t.line.material.dispose(); }
    G.tracers = [];
    for (const im of G.impacts) { scene.remove(im.sprite); im.sprite.material.dispose(); }
    G.impacts = [];
    if (planeObj) planeObj.group.visible = false;
    if (zoneMesh) zoneMesh.visible = false;
    G.fpView.visible = false;
    if (G.fpLight) G.fpLight.intensity = 0;
    if (player.model) { player.model.root.visible = false; player.model.setChute(false); }
    IR.audio.stopEngine(); IR.audio.stopWind(); IR.audio.stopPlane();
  }

  function planePosAt(t, out) {
    const pl = G.plane;
    out = out || new T.Vector3();
    return out.set(pl.start.x + pl.dir.x * pl.speed * t, pl.y, pl.start.z + pl.dir.z * pl.speed * t);
  }

  function setupFlight() {
    const pl = G.plane;
    const ang = Math.random() * PI * 2;
    pl.dir = { x: Math.cos(ang), z: Math.sin(ang) };
    pl.perp = { x: -pl.dir.z, z: pl.dir.x };
    pl.offset = rr(-150, 150);
    const mx = pl.perp.x * pl.offset, mz = pl.perp.z * pl.offset;
    pl.start = { x: mx - pl.dir.x * 760, z: mz - pl.dir.z * 760 };
    pl.end = { x: mx + pl.dir.x * 760, z: mz + pl.dir.z * 760 };
    pl.speed = 56; pl.t = 0; pl.y = 285; pl.duration = 27.2; pl.autoJump = 17.6; pl.jumpOpen = 2.4;
    pl.yaw = Math.atan2(pl.dir.x, -pl.dir.z);
    pl.pos.set(pl.start.x, pl.y, pl.start.z);
    pl.playerLeft = false; pl._tx = mx; pl._tz = mz;
    if (planeObj) {
      planeObj.group.visible = true;
      planeObj.group.position.copy(pl.pos);
      planeObj.group.rotation.set(0, -pl.yaw, 0);
    }
  }

  function chooseBotLanding(jp) {
    for (let tries = 0; tries < 50; tries++) {
      let tx, tz;
      if (Math.random() < 0.62) {
        const opts = IR.TOWNS.filter((t) => Math.hypot(t.x - jp.x, t.z - jp.z) < 370);
        const t = opts.length ? IR.pick(opts) : IR.pick(IR.TOWNS);
        const a = Math.random() * PI * 2, r = 12 + Math.random() * (t.outpost ? 24 : 44);
        tx = t.x + Math.cos(a) * r; tz = t.z + Math.sin(a) * r;
      } else {
        const a = Math.random() * PI * 2, r = Math.sqrt(Math.random()) * 250;
        tx = jp.x + Math.cos(a) * r; tz = jp.z + Math.sin(a) * r;
      }
      if (Math.hypot(tx - jp.x, tz - jp.z) > 330) continue;
      if (Math.hypot(tx, tz) > 476) continue;
      if (!W.isOpenGround(tx, tz, { radius: 4 })) continue;
      return { x: tx, z: tz, y: IR.heightAt(tx, tz) };
    }
    const tx = clamp(jp.x, -350, 350), tz = clamp(jp.z, -350, 350);
    return { x: tx, z: tz, y: Math.max(IR.heightAt(tx, tz), 0) };
  }

  function setupBots() {
    const D = G.diff;
    const names = IR.shuffle(IR.BOT_NAMES.slice());
    const count = D.bots;
    G.bots = [];
    for (let i = 0; i < count; i++) {
      const skill = 0.62 + Math.random() * 0.5;
      const bot = new IR.Bot(i, names[i % names.length], D, skill);
      bot.skill = skill;
      bot.accuracy = 0.55 + Math.random() * 0.38;
      bot.aggro = 0.8 + Math.random() * 0.45;
      bot.moveSpeed = 3.6 + Math.random() * 0.8;
      bot.weaponId = rollBotWeapon();
      bot.vestLvl = IR.weightedPick({ 0: 24, 1: 43, 2: 25, 3: 8 });
      bot.helmetLvl = IR.weightedPick({ 0: 26, 1: 42, 2: 24, 3: 8 });
      bot.packLvl = IR.weightedPick({ 0: 10, 1: 46, 2: 34, 3: 10 });
      bot.healCount = 1 + (Math.random() < 0.45 ? 1 : 0);
      bot.hp = 100;
      bot.jumpT = 2.8 + Math.random() * 13.9;
      {
        const jp = planePosAt(bot.jumpT, new T.Vector3());
        bot.jumpPos = { x: jp.x, z: jp.z };
        bot.landing = chooseBotLanding(jp);
      }
      bot.model = IR.buildBotModel(bot);
      bot.model.root.visible = false;
      scene.add(bot.model.root);
      G.bots.push(bot);
    }
  }

  function setupVehicles() {
    G.vehicles = [];
    W.vehicleSpawns.forEach((sp, i) => {
      const v = new IR.Vehicle(sp, i);
      scene.add(v.root);
      G.vehicles.push(v);
    });
  }

  function resetPlayerForMatch() {
    const p = player;
    p.pos.set(0, 0, 0); p.vel.set(0, 0, 0); p.moveVel.x = 0; p.moveVel.z = 0;
    p.yaw = 0; p.pitch = 0; p.camMode = G.settings.camera; p.onGround = false; p.crouch = false; p.sprinting = false;
    p.hp = 100; p.boost = 0; p.alive = true; p.chuteOpen = false; p.vehicle = null;
    p.weapons = [null, null]; p.activeSlot = 0; p.gear = { helmet: null, vest: null, backpack: null }; p.inventory = [];
    p.healing = null; p.reloading = null; p.cooldown = 0; p.triggerHeld = false; p.adsHeld = false;
    p.stats = { kills: 0, damage: 0, shots: 0, hits: 0, looted: 0, distance: 0, damageTaken: 0, headshots: 0 };
    p.zoneTick = 0; p.stepPhase = 0; p.stepAcc = 0; p.water = false; p.lastDamageTime = -99; p.lastAttacker = null;
    p.freefallTime = 0; p._noWeaponHintT = -9; p._dryT = -9;
    if (p.model) {
      p.model.setGear(0, 0, 0); p.model.setWeapon(null); p.model.setChute(false);
      p.model.root.visible = false; p.model.rig.rotation.x = 0; p.model.rig.scale.y = 1;
    }
    G.fpMesh.geometry = EMPTY_GEO; G.fpMuzzle.visible = false;
  }

  function setupMatch() {
    cleanupDynamic();
    G.diff = IR.DIFFICULTIES[G.selectedDifficulty] || IR.DIFFICULTIES.normal;
    G.diffKey = G.selectedDifficulty;
    G.matchTime = 0; G.landed = false; G.over = false; G.overlay = null; G.paused = false; G.pendingEnd = null; G.endInfo = null;
    G.damageFlash = 0; G.shake = 0; G.adsAmt = 0; G.scopedIn = false; G.currentSpread = 0.02; G.camFov = 74;
    G.jumpQueued = false; G.interactTarget = null; G.waypoint = null; G.lookDX = 0; G.lookDY = 0; G.fpKick = 0; G.swayX = 0; G.swayY = 0; G.fpMuzzleTimer = 0;
    G.keys = {}; G.airdropCount = 0; G.airdropTimer = 0; G.camSnap = true;
    document.body.classList.remove('ads', 'scoped');
    resetPlayerForMatch();
    setupFlight();
    initZone();
    G.zoneMesh = zoneMesh;
    setupVehicles();
    spawnInitialLoot();
    setupBots();
    updateAliveCount();
    setBodyMode('plane');
    G.aliveCount = 1 + G.bots.length;
    camera.fov = 62; camera.updateProjectionMatrix();
    UI.resetMatchUI();
    UI.hideSheets();
    const eo = document.getElementById('end-overlay'); if (eo) eo.classList.add('hidden');
    UI.updateHUD(0);
    IR.audio.startPlane();
  }

  G.deploy = function () {
    if (G.state === 'loading') return;
    IR.audio.init();
    setupMatch();
    G.state = 'playing';
    UI.hideMenu();
    requestLock();
  };

  G.restartMatch = function () {
    IR.audio.init(); IR.audio.playClick();
    UI.hideMenu(); UI.hideSheets(); UI.stopConfetti();
    setupMatch();
    G.state = 'playing';
    requestLock();
  };

  G.quitToMenu = function () {
    cleanupDynamic();
    G.state = 'menu'; G.over = true; G.overlay = null; G.paused = false; G.pendingEnd = null; G.endInfo = null;
    player.alive = false;
    setBodyMode('menu');
    UI.stopConfetti(); UI.hideSheets(); UI.showMenu();
    if (document.pointerLockElement) { try { document.exitPointerLock(); } catch (e) {} }
    menuTime = 0;
    G.camSnap = true;
    camera.fov = 58; camera.updateProjectionMatrix();
  };

  G.setDifficulty = function (key) {
    if (!IR.DIFFICULTIES[key]) return;
    G.selectedDifficulty = key;
  };

  G.setCameraMode = function (mode) {
    if (mode !== 'fps' && mode !== 'tps') return;
    G.settings.camera = mode;
    if (G.state === 'playing' && player.alive && G.mode === 'ground') {
      player.camMode = mode;
      if (mode === 'tps') G.scopedIn = false;
    }
    UI.setCameraButtons(mode);
  };

  G.openOverlay = function (name) {
    if (G.state !== 'playing' || G.pendingEnd || G.mode === 'dead') return;
    if (G.overlay) return;
    G.overlay = name; G.paused = true;
    G.keys = {}; player.triggerHeld = false; player.adsHeld = false; G.jumpQueued = false;
    UI.showSheet(name);
    if (document.pointerLockElement) { try { document.exitPointerLock(); } catch (e) {} }
  };

  G.closeOverlay = function () {
    if (!G.overlay) return;
    G.overlay = null; G.paused = false;
    UI.hideSheets();
    IR.audio.playClick();
    if (G.state === 'playing') requestLock();
  };

  G.setWaypointFromBigMap = function (px, py) {
    const w = W.mapToWorld(px, py);
    if (Math.hypot(w.x, w.z) > 740) return;
    G.waypoint = { x: clamp(w.x, -680, 680), z: clamp(w.z, -680, 680) };
    UI.drawBigMap(); UI.updateMapSide();
    IR.audio.playClick();
  };

  /* ====================================================================== */
  /* POINTER LOCK & INPUT                                                   */
  /* ====================================================================== */
  function requestLock() {
    if (!canvas || !canvas.requestPointerLock) return;
    try {
      const p = canvas.requestPointerLock();
      if (p && typeof p.catch === 'function') p.catch(() => {});
    } catch (e) {}
  }

  function clearInput() {
    G.keys = {}; player.triggerHeld = false; player.adsHeld = false; G.jumpQueued = false;
  }

  function bindInput() {
    window.addEventListener('keydown', (e) => {
      const c = e.code;
      if (c === 'Tab' || c === 'Space' || c === 'ArrowUp' || c === 'ArrowDown' || c === 'ArrowLeft' || c === 'ArrowRight' || c === 'KeyM' || c === 'Digit1' || c === 'Digit2') {
        if (G.state === 'playing') e.preventDefault();
      }
      if (G.state !== 'playing') return;
      if (G.overlay) {
        if (c === 'Tab' && G.overlay === 'inventory') { e.preventDefault(); G.closeOverlay(); }
        else if (c === 'KeyM' && G.overlay === 'map') { e.preventDefault(); G.closeOverlay(); }
        else if (c === 'Escape') { e.preventDefault(); G.closeOverlay(); }
        return;
      }
      if (e.repeat) { if (G.mode === 'ground' || G.mode === 'vehicle') G.keys[c] = true; return; }
      G.keys[c] = true;
      if (G.pendingEnd || G.over) return;
      if (c === 'Escape') { G.openOverlay('pause'); return; }
      if (c === 'Tab') { if (G.mode === 'ground') G.openOverlay('inventory'); else if (G.mode === 'vehicle') UI.notify('Exit the vehicle to manage your inventory.', 'info'); return; }
      if (c === 'KeyM') { if (G.mode === 'ground' || G.mode === 'vehicle') G.openOverlay('map'); return; }
      if (G.mode === 'plane') {
        if (c === 'Space' || c === 'KeyF') { e.preventDefault(); G.plane.t >= G.plane.jumpOpen ? playerJumpFromPlane() : UI.notify('Hold tight — the jump door opens in a moment.', 'info'); }
        return;
      }
      if (G.mode === 'drop') {
        if (c === 'Space') { e.preventDefault(); if (!player.chuteOpen) openPlayerChute(false); }
        return;
      }
      if (G.mode === 'vehicle') {
        if (c === 'KeyF') { e.preventDefault(); exitVehicle(false); }
        if (c === 'KeyV') { /* camera fixed in vehicles */ }
        return;
      }
      if (G.mode === 'ground' && player.alive) {
        if (c === 'Space') { G.jumpQueued = true; }
        else if (c === 'KeyC') { player.crouch = !player.crouch; if (player.crouch) { /* lower */ } }
        else if (c === 'KeyV') {
          if (G.mode === 'ground' && player.alive) {
            player.camMode = player.camMode === 'tps' ? 'fps' : 'tps';
            if (player.camMode === 'tps') G.scopedIn = false;
            IR.audio.playSwitch();
          }
        }
        else if (c === 'KeyF') { interact(); }
        else if (c === 'Digit1') { G.switchWeapon(0); }
        else if (c === 'Digit2') { G.switchWeapon(1); }
        else if (c === 'KeyR') { startReload(); }
        else if (c === 'Digit4') { startHeal('bandage'); }
        else if (c === 'Digit5') { startHeal('firstaid'); }
        else if (c === 'Digit6') { startHeal('energy'); }
        else if (c === 'Digit7') { startHeal('medkit'); }
      }
    });

    window.addEventListener('keyup', (e) => {
      G.keys[e.code] = false;
    });

    window.addEventListener('blur', () => { clearInput(); });

    window.addEventListener('mousemove', (e) => {
      if (G.state !== 'playing' || G.paused || G.overlay || G.pendingEnd || G.over || G.mode === 'dead' || G.mode === 'ended') return;
      if (G.mode !== 'ground' && G.mode !== 'drop') return;
      const dx = e.movementX || 0, dy = e.movementY || 0;
      if (dx === 0 && dy === 0) return;
      let sens = 0.0022 * G.settings.sensitivity;
      if (G.mode === 'ground' && G.adsAmt > 0.5) sens *= clamp(camera.fov / 74, 0.28, 1);
      player.yaw = IR.wrapAngle(player.yaw + dx * sens);
      const minP = G.mode === 'drop' ? -1.25 : -1.25;
      const maxP = G.mode === 'drop' ? 0.45 : 1.28;
      player.pitch = clamp(player.pitch - dy * sens, minP, maxP);
      G.lookDX += dx; G.lookDY += dy;
    });

    canvas.addEventListener('mousedown', (e) => {
      if (G.state !== 'playing') return;
      IR.audio.init();
      if (!G.overlay && !G.paused && !G.pendingEnd && !G.over && document.pointerLockElement !== canvas) requestLock();
      if (G.paused || G.overlay || G.pendingEnd || G.over || G.mode === 'dead') return;
      if (e.button === 0) {
        player.triggerHeld = true;
        if (G.mode === 'ground') tryFire();
      } else if (e.button === 2) {
        player.adsHeld = true;
      }
      e.preventDefault();
    });
    window.addEventListener('mouseup', (e) => {
      if (e.button === 0) player.triggerHeld = false;
      else if (e.button === 2) player.adsHeld = false;
    });
    canvas.addEventListener('contextmenu', (e) => e.preventDefault());
    window.addEventListener('contextmenu', (e) => { if (G.state === 'playing') e.preventDefault(); });
    window.addEventListener('wheel', (e) => {
      if (G.state !== 'playing' || G.paused || G.overlay || G.pendingEnd || G.over) return;
      if (G.mode === 'ground') {
        e.preventDefault();
        G.switchWeapon(player.activeSlot === 0 ? 1 : 0);
      }
    }, { passive: false });

    document.addEventListener('pointerlockchange', () => {
      const locked = document.pointerLockElement === canvas;
      const was = G.pointerLocked; G.pointerLocked = locked;
      if (!locked && was && !G._suppressAutoPause) {
        if (G.state === 'playing' && !G.overlay && !G.pendingEnd && !G.over && G.mode !== 'dead') {
          G.openOverlay('pause');
        }
      }
    });
    document.addEventListener('visibilitychange', () => {
      if (document.hidden) {
        clearInput();
      }
    });
  }

  /* ====================================================================== */
  /* PLANE / MATCH UPDATES                                                  */
  /* ====================================================================== */
  function updatePlane(dt) {
    const pl = G.plane;
    if (!pl || pl.t > pl.duration + 1.5) return;
    pl.prevPos.copy(pl.pos);
    const wasBeforeOpen = pl.t < pl.jumpOpen;
    pl.t += dt;
    pl.pos.set(pl.start.x + pl.dir.x * pl.speed * pl.t, pl.y, pl.start.z + pl.dir.z * pl.speed * pl.t);
    if (planeObj) {
      planeObj.group.position.copy(pl.pos);
      planeObj.group.rotation.set(0, -pl.yaw, 0);
      if (planeObj.group.visible) for (const prop of planeObj.props) prop.rotation.z += dt * 32;
      if (pl.t >= pl.duration) planeObj.group.visible = false;
    }
    // bots jump on schedule
    for (const bot of G.bots) {
      if (bot.alive && bot.state === 'waiting' && bot.jumpT <= pl.t) launchBotDrop(bot);
    }
    if (G.mode === 'plane') {
      if (pl.t >= pl.autoJump) playerJumpFromPlane();
    } else if (wasBeforeOpen && pl.t >= pl.jumpOpen && G.mode === 'plane') {
      UI.notify('Jump door open! Press SPACE to jump.', 'zone');
    }
    if (pl.playerLeft && planeObj && !planeObj.group.visible) IR.audio.stopPlane();
  }

  function updatePlaying(dt) {
    // pending end sequence
    if (G.pendingEnd) {
      G.pendingEnd.t -= dt;
      updateFX(dt);
      updateCameraAndModel(dt);
      updateFPView(dt);
      UI.updateHUD(dt);
      if (G.pendingEnd.t <= 0) {
        const info = G.endInfo || { victory: false, placement: 1, total: 1 };
        triggerEnd(info);
      }
      return;
    }
    G.matchTime += dt;
    updatePlane(dt);
    if (G.mode === 'drop') updateDrop(dt);
    else if (G.mode === 'ground') updateGround(dt);
    else if (G.mode === 'vehicle') updateVehicle(dt);
    // after player update, mode might have changed (e.g. landing) - don't continue same-frame update if so
    if (!G.pendingEnd) {
      updateZone(dt);
      updateBots(dt);
      updateAirdrops(dt);
      // boost tick also while driving / after landing
      if (player.alive && (G.mode === 'vehicle') && player.boost > 0) {
        player.boost = Math.max(0, player.boost - 0.33 * dt);
        if (player.hp > 0 && player.hp < 75) player.hp = Math.min(75, player.hp + 0.55 * dt);
      }
      updateInteract();
    }
    updateFX(dt);
    updateCameraAndModel(dt);
    updateFPView(dt);
    W.update(dt, camera, player.pos);
    UI.updateHUD(dt);
  }

  /* ====================================================================== */
  /* MENU CAMERA & MAIN LOOP                                                */
  /* ====================================================================== */
  function updateMenuCamera(dt) {
    menuTime += dt;
    const a = menuTime * 0.035 + 0.6;
    const radius = 355;
    camera.position.set(Math.cos(a) * radius, 128 + Math.sin(menuTime * 0.08) * 10, Math.sin(a) * radius);
    camera.lookAt(0, 22, 0);
    camera.fov = 58; camera.updateProjectionMatrix();
    W.update(dt, camera, menuFocus);
  }

  function loop(now) {
    requestAnimationFrame(loop);
    const dtRaw = (now - lastTime) / 1000;
    lastTime = now;
    const dt = clamp(isFinite(dtRaw) ? dtRaw : 0.016, 0.001, 0.05);
    G.time += dt; G.frame++;
    if (G.state === 'loading') { return; }
    if (G.state === 'menu') {
      updateMenuCamera(dt);
      renderer.render(scene, camera);
      return;
    }
    if (G.state === 'playing') {
      if (!G.paused && !G.overlay) updatePlaying(dt);
      else UI.updateHUD(0);
      renderer.render(scene, camera);
      return;
    }
    if (G.state === 'ended') {
      UI.updateConfetti(dt);
      W.update(dt, camera, { x: player.pos.x, y: player.pos.y, z: player.pos.z });
      renderer.render(scene, camera);
      return;
    }
  }

  /* ====================================================================== */
  /* BOOT                                                                   */
  /* ====================================================================== */
  async function boot() {
    setupRenderer();
    UI.init();
    bindInput();
    try {
      await W.build(scene, renderer, (pct, label) => UI.setLoading(pct, label));
    } catch (err) {
      console.error(err);
      const lt = document.getElementById('loading-text');
      if (lt) lt.textContent = 'Failed to build the island — check the console.';
      return;
    }
    initDynamicVisuals();
    // menu state
    G.state = 'menu'; G.over = true; G.paused = false; G.overlay = null;
    document.body.className = 'mode-menu';
    player.alive = false;
    UI.showMenu();
    IR.audio.setVolume(G.settings.volume);
    // hide loading after one frame for smooth transition
    requestAnimationFrame(() => {
      const ld = document.getElementById('loading');
      if (ld) ld.classList.add('done');
    });
    lastTime = performance.now();
    requestAnimationFrame(loop);
  }

  // expose boot for potential external control
  G.boot = boot;
  // Debug / automation helper: advances gameplay deterministically without waiting for rAF.
  G._debug = {
    advance(seconds, dt) {
      dt = dt || 0.033;
      let remaining = seconds, guard = 0;
      while (remaining > 0.0005 && G.state === 'playing' && guard < 200000) {
        guard++;
        const step = Math.min(dt, remaining);
        remaining -= step;
        if (!G.paused && !G.overlay) updatePlaying(step);
      }
      renderer.render(scene, camera);
      if (G.state === 'playing' && !G.paused) UI.updateHUD(0);
      return {
        state: G.state, mode: G.mode, matchTime: +G.matchTime.toFixed(2), planeT: +G.plane.t.toFixed(2), alive: G.aliveCount,
        player: { x: +player.pos.x.toFixed(1), y: +player.pos.y.toFixed(1), z: +player.pos.z.toFixed(1), hp: +player.hp.toFixed(1), onGround: player.onGround, mode: G.mode },
        zone: { started: G.zone.started, phase: G.zone.phaseIndex, r: +G.zone.currentR.toFixed(1), left: +G.zone.timeLeft.toFixed(1), shrinking: G.zone.shrinking, final: G.zone.final },
        bots: G.bots.filter((b) => b.alive).length, drops: G.airdrops.filter((a) => a.active).length, loot: G.loot.nodes.filter((n) => n.active).length
      };
    },
    render() { renderer.render(scene, camera); }
  };
  // start once DOM is ready (scripts are at the end of body)
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot); else boot();

})();
