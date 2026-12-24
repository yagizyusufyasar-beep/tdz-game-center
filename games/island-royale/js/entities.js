/* ==========================================================================
   ISLAND ROYALE — WEAPON / CHARACTER / VEHICLE MODELS & ENTITIES
   ========================================================================== */
(function () {
  'use strict';
  const IR = window.IR;
  const T = THREE;
  const PI = Math.PI;
  const World = IR.World;

  /* ====================================================================== */
  /* WEAPON GEOMETRY                                                        */
  /* ====================================================================== */
  const WEAPON_STYLE = {
    p92:     { body: '#455158', furn: '#3d474d', stock: '#343c41', grip: '#2c3236', metal: '#2b3135' },
    ump45:   { body: '#46535b', furn: '#38434a', stock: '#3e4a51', grip: '#2c3338', metal: '#293034' },
    vector:  { body: '#556068', furn: '#b0a28c', stock: '#3e494f', grip: '#2e353a', metal: '#282f33' },
    m416:    { body: '#52616a', furn: '#3e4a51', stock: '#47545c', grip: '#2f373c', metal: '#2b3237' },
    akm:     { body: '#42494e', furn: '#956744', stock: '#895c3a', grip: '#3d352d', metal: '#2b3034' },
    groza:   { body: '#3e464b', furn: '#62686b', stock: '#444e54', grip: '#2c3236', metal: '#282e32' },
    s686:    { body: '#495156', furn: '#946844', stock: '#8c603e', grip: '#7a5337', metal: '#30363a' },
    mini14:  { body: '#4c555a', furn: '#a06e45', stock: '#93613c', grip: '#7b5338', metal: '#2f353a' },
    kar98k:  { body: '#434b50', furn: '#895d3d', stock: '#7e5435', grip: '#6d482c', metal: '#2c3236' },
    awm:     { body: '#62705c', furn: '#505c4b', stock: '#5b6853', grip: '#3b433c', metal: '#292f33' },
    m249:    { body: '#444e53', furn: '#525d63', stock: '#3f4a50', grip: '#2c3338', metal: '#272d31' }
  };

  const weaponGeoCache = new Map();
  IR.WEAPON_MUZZLE = {};

  IR.getWeaponGeometry = function (id) {
    if (weaponGeoCache.has(id)) return weaponGeoCache.get(id);
    const def = IR.WEAPONS[id];
    const st = WEAPON_STYLE[id] || { body: '#343b3f', furn: '#343b3f', stock: '#343b3f', grip: '#22262a', metal: '#22262a' };
    const cat = def.cat;
    const b = new IR.GeoBuilder();
    const B = (cx, cy, cz, sx, sy, sz, color, rx, rz, ry) => b.addBox(cx, cy, cz, sx, sy, sz, color, ry || 0, rx || 0, rz || 0);
    const CYL = (cx, cy, cz, r, h, color, seg, rx, rz) => b.addCylinder(cx, cy, cz, r, r, h, color, seg || 8, 0, rx || 0, rz || 0);

    let handLen = 0.18, barrelLen = 0.22, stockLen = 0.24, magLen = 0.18, sc = 0, bigMag = false, doubleBarrel = false, bolt = false, bipod = false, magTilt = 0.1, barrelR = 0.018;
    if (cat === 'Pistol') { handLen = 0.05; barrelLen = 0.02; stockLen = 0; magTilt = 0; }
    else if (cat === 'SMG') { handLen = 0.09; barrelLen = 0.11; stockLen = 0.16; magLen = id === 'vector' ? 0.25 : 0.2; magTilt = id === 'vector' ? 0.02 : 0.12; }
    else if (cat === 'Assault Rifle') { handLen = 0.2; barrelLen = 0.24; stockLen = 0.24; magLen = id === 'akm' ? 0.21 : 0.18; magTilt = id === 'akm' ? 0.24 : 0.08; }
    else if (cat === 'Shotgun') { handLen = 0.22; barrelLen = 0.36; stockLen = 0.3; doubleBarrel = true; barrelR = 0.021; }
    else if (cat === 'DMR') { handLen = 0.2; barrelLen = 0.34; stockLen = 0.26; magLen = 0.16; sc = 1; }
    else if (cat === 'Sniper Rifle') { handLen = 0.16; barrelLen = 0.48; stockLen = 0.3; magLen = 0.08; sc = 2; bolt = true; barrelR = 0.02; }
    else if (cat === 'LMG') { handLen = 0.18; barrelLen = 0.28; stockLen = 0.24; bigMag = true; bipod = true; barrelR = 0.026; }

    // Receiver
    B(0, 0.05, -0.11, 0.068, 0.105, 0.28, st.body);
    B(0, 0.106, -0.11, 0.042, 0.02, 0.27, st.metal);
    if (cat === 'Pistol') {
      B(0, 0.108, -0.11, 0.054, 0.024, 0.27, st.metal);
      for (let i = 0; i < 5; i++) B(0.033, 0.085, -0.21 + i * 0.045, 0.012, 0.035, 0.02, st.metal);
    }
    // Handguard / furniture
    if (handLen > 0.01) {
      B(0, 0.05, -(0.25 + handLen / 2), 0.062, 0.085, handLen, st.furn);
      B(0, 0.02, -(0.25 + handLen / 2), 0.056, 0.045, handLen * 0.85, st.furn);
      if (cat === 'Shotgun') {
        for (let i = 0; i < 4; i++) B(0, -0.012, -(0.27 + i * 0.045), 0.07, 0.05, 0.028, shade(st.furn, -0.08));
      }
    }
    // Barrel(s)
    const barrelStart = 0.25 + handLen;
    const muzzle = barrelStart + barrelLen;
    if (doubleBarrel) {
      CYL(-0.022, 0.056, -(barrelStart + barrelLen / 2), barrelR, barrelLen, st.metal, 8, PI / 2);
      CYL(0.022, 0.056, -(barrelStart + barrelLen / 2), barrelR, barrelLen, st.metal, 8, PI / 2);
    } else {
      CYL(0, 0.056, -(barrelStart + barrelLen / 2), barrelR, barrelLen, st.metal, 8, PI / 2);
    }
    // muzzle brake
    if (id === 'awm') B(0, 0.056, -(muzzle - 0.02), 0.072, 0.07, 0.11, st.metal);
    else CYL(0, 0.056, -(muzzle - 0.025), barrelR * 1.55, 0.068, st.metal, 8, PI / 2);
    // Stock
    if (stockLen > 0.01) {
      const zc = 0.03 + stockLen / 2;
      B(0, 0.046, zc, 0.062, 0.105, stockLen, st.stock);
      B(0, 0.112, zc + 0.01, 0.054, 0.036, stockLen * 0.55, st.stock);
      B(0, 0.02, zc, 0.052, 0.055, stockLen * 0.92, st.stock);
      B(0, 0.035, 0.03 + stockLen + 0.012, 0.072, 0.14, 0.03, st.metal);
      if (id === 'vector' || id === 'm249') {
        // skeleton stock cutout look (dark slot)
        B(0, 0.06, zc, 0.068, 0.028, stockLen * 0.5, '#171b1d');
      }
    }
    // Grip
    B(0, -0.055, -0.012, 0.058, 0.15, 0.072, st.grip, -0.24);
    // Trigger guard
    B(0, -0.012, -0.085, 0.026, 0.02, 0.11, st.metal);
    // Magazine
    if (cat !== 'Pistol' && cat !== 'Shotgun') {
      if (bigMag) {
        B(0, -0.15, -0.11, 0.13, 0.21, 0.2, st.metal);
        B(0, -0.185, -0.11, 0.14, 0.055, 0.21, st.furn);
        B(0, -0.04, -0.1, 0.1, 0.06, 0.16, st.body);
      } else {
        B(0, -0.12, -0.145, 0.05, magLen, 0.085, st.metal, magTilt);
        B(0, -0.12 - magLen * 0.42, -0.145 + Math.sin(magTilt) * magLen * 0.42, 0.054, 0.03, 0.089, '#3a4145', magTilt);
      }
    }
    // Sights
    B(0, 0.112, -0.012, 0.04, 0.03, 0.05, st.metal);
    if (!sc) {
      B(0, 0.11, -(muzzle - 0.08), 0.026, 0.052, 0.045, st.metal);
      if (cat === 'Pistol') B(0, 0.124, -0.02, 0.034, 0.018, 0.022, st.metal);
    }
    // Scope
    if (sc) {
      const long = sc === 2;
      const r = long ? 0.052 : 0.042, len = long ? 0.31 : 0.24, sy = long ? 0.158 : 0.146, sz = long ? -0.11 : -0.10;
      CYL(0, sy, sz, r, len, '#23282b', 12, PI / 2);
      CYL(0, sy, sz - len / 2 - 0.012, r * 1.08, 0.035, '#1c2124', 12, PI / 2);
      CYL(0, sy, sz + len / 2 + 0.012, r * 0.92, 0.035, '#1c2124', 12, PI / 2);
      CYL(0, sy, sz - len / 2 - 0.034, r * 0.8, 0.014, '#93c9de', 12, PI / 2);
      CYL(0, sy, sz + len / 2 + 0.034, r * 0.68, 0.014, '#5d96b0', 12, PI / 2);
      B(0, sy - r - 0.024, sz + len * 0.24, 0.05, 0.055, 0.045, st.metal);
      B(0, sy - r - 0.024, sz - len * 0.24, 0.05, 0.055, 0.045, st.metal);
      CYL(0, sy + r + 0.012, sz, 0.022, 0.036, st.metal, 8, 0);
      CYL(r + 0.008, sy, sz, 0.02, 0.032, st.metal, 8, 0, PI / 2);
    }
    // Category-specific extras
    if (bolt) {
      B(0.078, 0.07, -0.035, 0.09, 0.02, 0.022, st.metal);
      b.addSphere(0.126, 0.056, -0.035, 0.026, 0.026, 0.026, st.metal, 7, 5);
    }
    if (id === 'm249') {
      B(0, 0.138, -0.21, 0.04, 0.026, 0.17, st.metal);
      B(0, 0.126, -0.29, 0.03, 0.04, 0.03, st.metal);
      // folded bipod under barrel
      b.addBox(0.06, -0.04, -0.62, 0.026, 0.28, 0.026, st.metal, 0, 0.45, -0.35);
      b.addBox(-0.06, -0.04, -0.62, 0.026, 0.28, 0.026, st.metal, 0, 0.45, 0.35);
    }
    if (id === 'm416') { B(0, 0.018, -0.4, 0.04, 0.07, 0.06, st.metal, -0.2); }
    if (id === 'ump45') { B(0, 0.112, -0.16, 0.055, 0.018, 0.18, st.furn); }
    if (id === 'groza') {
      B(0, 0.14, -0.13, 0.052, 0.05, 0.18, st.metal);
      b.addSphere(0.07, 0.06, -0.02, 0.028, 0.028, 0.035, st.metal, 7, 5);
    }
    if (id === 'akm') {
      B(0, 0.105, -(barrelStart + 0.12), 0.034, 0.03, 0.3, st.metal);
      B(0, 0.088, -(barrelStart + 0.24), 0.052, 0.07, 0.045, st.metal);
    }
    if (id === 's686' || id === 'kar98k') {
      // sling swivels
      B(0, 0.104, 0.03 + stockLen * 0.65, 0.02, 0.02, 0.035, st.metal);
    }

    const mesh = b.build(IR.materials.vertex);
    const geo = mesh.geometry;
    weaponGeoCache.set(id, geo);
    IR.WEAPON_MUZZLE[id] = -(muzzle + 0.06);
    return geo;
  };

  function shade(hex, amt) {
    const c = new T.Color(hex);
    const hsl = { h: 0, s: 0, l: 0 }; c.getHSL(hsl);
    c.setHSL(hsl.h, hsl.s, IR.clamp(hsl.l + amt, 0, 1));
    return '#' + c.getHexString();
  }

  /* ====================================================================== */
  /* MUZZLE FLASH & PARACHUTE SHARED ASSETS                                 */
  /* ====================================================================== */
  let muzzleMat = null;
  function makeMuzzleTexture() {
    const c = document.createElement('canvas'); c.width = c.height = 64;
    const g = c.getContext('2d');
    const grd = g.createRadialGradient(32, 32, 1, 32, 32, 30);
    grd.addColorStop(0, 'rgba(255,255,240,1)');
    grd.addColorStop(0.25, 'rgba(255,220,130,0.95)');
    grd.addColorStop(0.6, 'rgba(255,140,40,0.55)');
    grd.addColorStop(1, 'rgba(255,90,0,0)');
    g.fillStyle = grd; g.fillRect(0, 0, 64, 64);
    g.fillStyle = 'rgba(255,245,210,0.95)';
    g.beginPath();
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2;
      const r = i % 2 === 0 ? 30 : 11;
      g.lineTo(32 + Math.cos(a) * r, 32 + Math.sin(a) * r);
    }
    g.closePath(); g.fill();
    return new T.CanvasTexture(c);
  }
  IR.makeMuzzleSprite = function () {
    if (!muzzleMat) {
      muzzleMat = new T.SpriteMaterial({ map: makeMuzzleTexture(), color: 0xffffff, transparent: true, blending: T.AdditiveBlending, depthWrite: false, depthTest: true });
    }
    const sp = new T.Sprite(muzzleMat);
    sp.scale.setScalar(0.55);
    sp.visible = false;
    return sp;
  };

  const chuteCache = {};
  const CHUTE_PALETTES = [
    ['#e8872b', '#f7e7c6', '#c94e2a'],
    ['#3e7fa6', '#eef3f5', '#de8a35'],
    ['#8a4c9a', '#f2e2c8', '#d6a23a']
  ];
  IR.createParachute = function (variant) {
    variant = variant || 0;
    if (!chuteCache[variant]) {
      const pal = CHUTE_PALETTES[variant % CHUTE_PALETTES.length];
      const cols = pal.map((h) => new T.Color(h));
      let g = new T.SphereGeometry(4.3, 14, 6, 0, PI * 2, 0, PI * 0.5);
      g = g.toNonIndexed();
      const pos = g.attributes.position;
      const colors = new Float32Array(pos.count * 3);
      // scale y for a flatter canopy
      for (let i = 0; i < pos.count; i++) pos.setY(i, pos.getY(i) * 0.6);
      for (let i = 0; i < pos.count; i += 3) {
        const cx = (pos.getX(i) + pos.getX(i + 1) + pos.getX(i + 2)) / 3;
        const cz = (pos.getZ(i) + pos.getZ(i + 1) + pos.getZ(i + 2)) / 3;
        let ang = Math.atan2(cz, cx); if (ang < 0) ang += PI * 2;
        const sector = Math.floor((ang / (PI * 2)) * 14);
        const c = cols[sector % 3 === 0 ? 1 : (sector % 3 === 1 ? 0 : 2)];
        for (let k = 0; k < 3; k++) {
          colors[(i + k) * 3] = c.r; colors[(i + k) * 3 + 1] = c.g; colors[(i + k) * 3 + 2] = c.b;
        }
      }
      g.setAttribute('color', new T.BufferAttribute(colors, 3));
      g.computeVertexNormals();
      const canopy = new T.Mesh(g, IR.materials.vertexDouble);
      canopy.position.y = 4.25;
      canopy.frustumCulled = false;
      const group = new T.Group();
      group.add(canopy);
      // suspension lines
      const linePts = [];
      const N = 10;
      for (let i = 0; i < N; i++) {
        const a = (i / N) * PI * 2;
        const rx = Math.cos(a) * 4.2, rz = Math.sin(a) * 4.2;
        const sx = (i % 2 === 0 ? 0.26 : -0.26), sz = 0.02;
        linePts.push(rx, 4.27, rz, sx, 1.46, sz);
      }
      const lg = new T.BufferGeometry();
      lg.setAttribute('position', new T.Float32BufferAttribute(linePts, 3));
      const lines = new T.LineSegments(lg, new T.LineBasicMaterial({ color: 0x24282b, transparent: true, opacity: 0.8 }));
      lines.frustumCulled = false;
      group.add(lines);
      chuteCache[variant] = group;
    }
    const g2 = chuteCache[variant].clone(true);
    g2.visible = false;
    return g2;
  };

  /* ====================================================================== */
  /* PLAYER MODEL (third-person avatar)                                     */
  /* ====================================================================== */
  const C_SKIN = '#cfa27d', C_SKIN_D = '#b88864', C_HAIR = '#3a2a1e';
  const C_SHIRT = '#6c7864', C_SHIRT_L = '#7d8974', C_PANTS = '#4b5157', C_BOOTS = '#2c2926';

  class PlayerModel {
    constructor() {
      const M = IR.materials.vertex;
      const root = this.root = new T.Group();
      const rig = this.rig = new T.Group();
      root.add(rig);

      // legs
      const legGeo = (() => {
        const b = new IR.GeoBuilder();
        b.addBox(0, -0.22, 0, 0.185, 0.44, 0.205, C_PANTS);
        b.addBox(0, -0.46, 0, 0.18, 0.09, 0.21, shade(C_PANTS, -0.06));
        b.addBox(0, -0.65, 0, 0.16, 0.42, 0.18, shade(C_PANTS, -0.03));
        b.addBox(0, -0.70, -0.01, 0.172, 0.12, 0.19, '#34383c');
        b.addBox(0, -0.875, -0.055, 0.178, 0.13, 0.305, C_BOOTS);
        b.addBox(0, -0.925, -0.07, 0.19, 0.045, 0.32, '#1d1c1a');
        return b.build(M).geometry;
      })();
      this.legL = new T.Mesh(legGeo, M); this.legL.position.set(-0.135, 0.92, 0); rig.add(this.legL);
      this.legR = new T.Mesh(legGeo, M); this.legR.position.set(0.135, 0.92, 0); rig.add(this.legR);
      this.legL.castShadow = this.legR.castShadow = true;

      // torso
      const tb = new IR.GeoBuilder();
      tb.addBox(0, 1.03, 0, 0.44, 0.22, 0.27, C_PANTS);
      tb.addBox(0, 1.0, 0, 0.47, 0.075, 0.29, '#2c2824');
      tb.addBox(0, 1.235, 0, 0.5, 0.58, 0.28, C_SHIRT);
      tb.addBox(0, 1.44, 0, 0.55, 0.15, 0.3, C_SHIRT_L);
      tb.addBox(0, 1.49, 0, 0.19, 0.09, 0.21, C_SKIN);
      // small belt pouches
      tb.addBox(-0.16, 0.99, -0.16, 0.12, 0.11, 0.06, '#5d573f');
      tb.addBox(0.15, 0.99, -0.16, 0.1, 0.11, 0.06, '#5d573f');
      // collar
      tb.addBox(0, 1.49, -0.02, 0.27, 0.06, 0.25, C_SHIRT_L);
      const torso = new T.Mesh(tb.build(M).geometry, M); torso.castShadow = true; rig.add(torso);
      this.torso = torso;

      // head
      this.headGroup = new T.Group();
      this.headGroup.position.set(0, 1.65, 0);
      rig.add(this.headGroup);
      const hb = new IR.GeoBuilder();
      hb.addSphere(0, 0, 0, 0.148, 0.176, 0.152, C_SKIN, 10, 7);
      hb.addBox(0, -0.025, -0.15, 0.045, 0.062, 0.05, C_SKIN_D);
      hb.addBox(-0.055, 0.028, -0.141, 0.03, 0.02, 0.02, '#1e1b18');
      hb.addBox(0.055, 0.028, -0.141, 0.03, 0.02, 0.02, '#1e1b18');
      hb.addBox(0, -0.088, -0.13, 0.06, 0.014, 0.025, '#8b5f4c');
      // hair
      hb.addSphere(0, 0.075, 0.018, 0.158, 0.125, 0.163, C_HAIR, 10, 6);
      hb.addBox(-0.135, 0.02, 0.03, 0.035, 0.13, 0.17, C_HAIR);
      hb.addBox(0.135, 0.02, 0.03, 0.035, 0.13, 0.17, C_HAIR);
      const head = new T.Mesh(hb.build(M).geometry, M); head.castShadow = true; this.headGroup.add(head);
      this.helmetMesh = new T.Mesh(new T.BufferGeometry(), M); this.helmetMesh.visible = false; this.helmetMesh.castShadow = true; this.headGroup.add(this.helmetMesh);
      // earpiece / headset detail
      const eb = new IR.GeoBuilder();
      eb.addBox(0.155, 0.0, 0, 0.035, 0.11, 0.1, '#2a2e31');
      eb.addBox(0.15, 0.055, -0.02, 0.04, 0.035, 0.17, '#2a2e31');
      const ear = new T.Mesh(eb.build(M).geometry, M); this.headGroup.add(ear);

      // arms
      const armB = new IR.GeoBuilder();
      armB.addBox(0, -0.16, 0, 0.14, 0.33, 0.15, C_SHIRT);
      armB.addBox(0, -0.33, 0, 0.135, 0.06, 0.145, C_SHIRT_L);
      armB.addBox(0, -0.5, 0, 0.12, 0.32, 0.13, C_SHIRT);
      armB.addBox(0, -0.66, 0, 0.105, 0.05, 0.12, '#2f3336');
      armB.addBox(0, -0.72, -0.005, 0.1, 0.1, 0.115, C_SKIN_D);
      const armGeo = armB.build(M).geometry;
      this.armL = new T.Mesh(armGeo, M); this.armL.position.set(-0.31, 1.42, 0); this.armL.castShadow = true; rig.add(this.armL);
      this.armR = new T.Mesh(armGeo, M); this.armR.position.set(0.31, 1.42, 0); this.armR.castShadow = true; rig.add(this.armR);

      // weapon holder
      this.weaponHolder = new T.Group();
      this.weaponHolder.position.set(0.15, 1.3, -0.38);
      this.weaponHolder.rotation.y = 0.05;
      rig.add(this.weaponHolder);
      this.weaponMesh = new T.Mesh(new T.BufferGeometry(), M);
      this.weaponMesh.visible = false;
      this.weaponHolder.add(this.weaponMesh);
      this.muzzle = IR.makeMuzzleSprite();
      this.weaponHolder.add(this.muzzle);

      // gear meshes
      this.vestMesh = new T.Mesh(new T.BufferGeometry(), M); this.vestMesh.visible = false; this.vestMesh.castShadow = true; rig.add(this.vestMesh);
      this.packMesh = new T.Mesh(new T.BufferGeometry(), M); this.packMesh.visible = false; this.packMesh.castShadow = true; rig.add(this.packMesh);

      // parachute
      this.chute = IR.createParachute(0);
      root.add(this.chute);

      // state
      this.phase = 0;
      this.kick = 0;
      this.bob = 0;
      this.recoil = 0;
      this.weaponId = null;
      this.muzzleTimer = 0;
      this.crouchAmt = 1;
      this.chuteVisible = false;
      this.setGear(0, 0, 0);
    }

    setGear(helmetLvl, vestLvl, packLvl) {
      const M = IR.materials.vertex;
      // helmet
      if (this.helmetMesh.geometry && this.helmetMesh.geometry !== undefined && this.helmetMesh.userData.owned) this.helmetMesh.geometry.dispose();
      this.helmetMesh.userData.owned = true;
      if (helmetLvl > 0) {
        const b = new IR.GeoBuilder();
        const col = ['#3a3f44', '#4a553f', '#2b3135'][helmetLvl - 1];
        if (helmetLvl === 1) {
          b.addSphere(0, 0.068, 0.005, 0.178, 0.158, 0.19, col, 10, 6);
          b.addBox(0, 0.014, -0.142, 0.27, 0.045, 0.09, shade(col, -0.08));
          b.addBox(0, 0.18, 0.03, 0.05, 0.025, 0.24, shade(col, 0.14));
        } else if (helmetLvl === 2) {
          b.addSphere(0, 0.082, 0.005, 0.192, 0.165, 0.2, col, 10, 6);
          b.addBox(0, -0.004, 0.01, 0.365, 0.04, 0.4, shade(col, -0.08));
          b.addBox(0, 0.19, 0.02, 0.065, 0.03, 0.25, shade(col, 0.12));
          b.addBox(-0.165, -0.04, 0.02, 0.045, 0.09, 0.22, shade(col, -0.05));
          b.addBox(0.165, -0.04, 0.02, 0.045, 0.09, 0.22, shade(col, -0.05));
        } else {
          b.addSphere(0, 0.088, 0.005, 0.2, 0.178, 0.21, col, 10, 6);
          b.addBox(0, 0.02, -0.186, 0.3, 0.078, 0.05, '#171d21');
          b.addBox(0, 0.062, -0.192, 0.31, 0.026, 0.06, shade(col, 0.16));
          b.addBox(-0.176, 0.02, 0.02, 0.06, 0.17, 0.28, shade(col, 0.06));
          b.addBox(0.176, 0.02, 0.02, 0.06, 0.17, 0.28, shade(col, 0.06));
          b.addBox(0, 0.2, 0.015, 0.07, 0.034, 0.26, shade(col, 0.14));
          b.addBox(0, -0.045, -0.14, 0.24, 0.06, 0.07, shade(col, -0.08));
        }
        this.helmetMesh.geometry = b.build(M).geometry;
        this.helmetMesh.visible = true;
      } else { this.helmetMesh.geometry = new T.BufferGeometry(); this.helmetMesh.visible = false; }

      // vest
      if (this.vestMesh.userData.owned) this.vestMesh.geometry.dispose();
      this.vestMesh.userData.owned = true;
      if (vestLvl > 0) {
        const b = new IR.GeoBuilder();
        const col = ['#4a4e54', '#495a43', '#2c3337'][vestLvl - 1];
        b.addBox(0, 1.25, 0, 0.555, 0.5, 0.365, col);
        b.addBox(0, 1.45, 0, 0.49, 0.1, 0.385, shade(col, 0.08));
        b.addBox(0, 1.16, -0.185, 0.34, 0.26, 0.055, shade(col, -0.06));
        b.addBox(-0.16, 1.2, -0.205, 0.12, 0.1, 0.04, shade(col, -0.13));
        b.addBox(0.16, 1.2, -0.205, 0.12, 0.1, 0.04, shade(col, -0.13));
        if (vestLvl >= 2) {
          b.addBox(-0.29, 1.2, 0.02, 0.06, 0.28, 0.26, shade(col, -0.05));
          b.addBox(0.29, 1.2, 0.02, 0.06, 0.28, 0.26, shade(col, -0.05));
          b.addBox(0, 1.33, 0.2, 0.4, 0.18, 0.045, shade(col, -0.07));
        }
        if (vestLvl >= 3) {
          b.addBox(-0.315, 1.47, 0, 0.13, 0.11, 0.34, shade(col, 0.05));
          b.addBox(0.315, 1.47, 0, 0.13, 0.11, 0.34, shade(col, 0.05));
          b.addBox(0, 1.52, -0.04, 0.34, 0.085, 0.33, shade(col, 0.12));
          b.addBox(0, 1.24, 0.2, 0.4, 0.3, 0.045, shade(col, -0.08));
        }
        this.vestMesh.geometry = b.build(M).geometry;
        this.vestMesh.visible = true;
      } else { this.vestMesh.geometry = new T.BufferGeometry(); this.vestMesh.visible = false; }

      // backpack
      if (this.packMesh.userData.owned) this.packMesh.geometry.dispose();
      this.packMesh.userData.owned = true;
      if (packLvl > 0) {
        const b = new IR.GeoBuilder();
        const col = ['#6f5a3f', '#475d45', '#343b41'][packLvl - 1];
        const w = [0.38, 0.43, 0.47][packLvl - 1], h = [0.44, 0.52, 0.58][packLvl - 1], dp = [0.21, 0.25, 0.29][packLvl - 1];
        b.addBox(0, 1.23, 0.25 + dp / 2, w, h, dp, col);
        b.addBox(0, 1.23 + h / 2 - 0.02, 0.25 + dp / 2, w + 0.02, 0.09, dp + 0.03, shade(col, -0.1));
        b.addBox(-w / 2 + 0.02, 1.23, 0.25 + dp / 2 + 0.02, 0.08, h * 0.8, dp, shade(col, 0.1));
        b.addBox(w / 2 - 0.02, 1.23, 0.25 + dp / 2 + 0.02, 0.08, h * 0.8, dp, shade(col, 0.1));
        if (packLvl >= 2) {
          b.addBox(0, 1.23 + h / 2 + 0.1, 0.29, w * 0.94, 0.14, dp * 0.75, shade(col, -0.07));
          b.addBox(-w / 2 - 0.05, 1.16, 0.3, 0.1, 0.24, dp * 0.75, shade(col, -0.12));
          b.addBox(w / 2 + 0.05, 1.16, 0.3, 0.1, 0.24, dp * 0.75, shade(col, -0.12));
        }
        if (packLvl >= 3) {
          b.addCylinder(0, 1.23 + h / 2 + 0.2, 0.29, 0.07, 0.07, w * 1.05, '#8a7b63', 8, 0, 0, PI / 2);
          b.addBox(0, 1.12, 0.27 + dp + 0.02, w * 0.7, 0.2, 0.07, shade(col, 0.05));
          b.addBox(-w / 2 - 0.07, 1.12, 0.3, 0.11, 0.3, dp * 0.8, shade(col, -0.12));
          b.addBox(w / 2 + 0.07, 1.12, 0.3, 0.11, 0.3, dp * 0.8, shade(col, -0.12));
        }
        // shoulder straps
        b.addBox(-0.18, 1.4, 0.13, 0.06, 0.36, 0.04, shade(col, -0.18), 0, 0, 0.08);
        b.addBox(0.18, 1.4, 0.13, 0.06, 0.36, 0.04, shade(col, -0.18), 0, 0, -0.08);
        this.packMesh.geometry = b.build(M).geometry;
        this.packMesh.visible = true;
      } else { this.packMesh.geometry = new T.BufferGeometry(); this.packMesh.visible = false; }
    }

    setWeapon(id) {
      this.weaponId = id;
      if (id) {
        this.weaponMesh.geometry = IR.getWeaponGeometry(id);
        this.weaponMesh.visible = true;
        this.muzzle.position.set(0, 0.056, IR.WEAPON_MUZZLE[id]);
      } else {
        this.weaponMesh.visible = false;
        this.muzzle.visible = false;
      }
    }

    setChute(v) { this.chuteVisible = v; this.chute.visible = v; }

    showMuzzle() {
      this.muzzleTimer = 0.055;
      this.muzzle.visible = true;
      const s = 0.45 + Math.random() * 0.28;
      this.muzzle.scale.set(s, s, 1);
      this.muzzle.material.rotation = Math.random() * 6.28;
    }

    getMuzzleWorld(target) {
      this.root.updateMatrixWorld(true);
      target.set(0, 0.056, IR.WEAPON_MUZZLE[this.weaponId] || -0.5);
      return this.weaponHolder.localToWorld(target);
    }

    addKick(amount) { this.kick = Math.min(1.4, this.kick + amount); this.recoil = Math.min(1.5, this.recoil + amount * 1.2); }

    animate(dt, s) {
      const mode = s.mode || (this.weaponId ? 'hold' : 'unarmed');
      this.muzzleTimer -= dt;
      if (this.muzzleTimer <= 0) this.muzzle.visible = false;
      this.kick *= Math.exp(-11 * dt);
      this.recoil *= Math.exp(-9 * dt);

      const moving = s.grounded && s.speed > 0.4 && !s.crouch;
      let targetSwing = 0;
      if (moving) {
        this.phase += dt * (5.4 + s.speed * 0.95) * (s.sprint ? 1.08 : 0.9);
        targetSwing = Math.sin(this.phase) * Math.min(1, s.speed / 6.4) * (s.sprint ? 0.86 : 0.55);
      }
      const lerpK = 1 - Math.exp(-12 * dt);
      this.legL.rotation.x += ((s.crouch ? 0.25 : targetSwing) - this.legL.rotation.x) * lerpK;
      this.legR.rotation.x += ((s.crouch ? -0.25 : -targetSwing) - this.legR.rotation.x) * lerpK;
      if (s.air) { this.legL.rotation.x = IR.damp(this.legL.rotation.x, -0.28, 8, dt); this.legR.rotation.x = IR.damp(this.legR.rotation.x, 0.18, 8, dt); }

      const targetBob = moving ? Math.abs(Math.sin(this.phase)) * (s.sprint ? 0.04 : 0.022) : 0;
      this.bob = IR.damp(this.bob, targetBob, 14, dt);
      this.rig.position.y = this.bob;

      // crouch
      const targetScale = s.crouch && mode !== 'freefall' && mode !== 'chute' ? 0.78 : 1;
      this.rig.scale.y = IR.damp(this.rig.scale.y, targetScale, 11, dt);
      // body tilt in freefall / chute
      let targetTilt = 0, targetRigY = this.bob;
      if (mode === 'freefall') { targetTilt = -1.08; targetRigY = 0.35 + this.bob; }
      else if (mode === 'chute') { targetTilt = -0.06; targetRigY = 0.05 + this.bob; }
      this.rig.rotation.x = IR.damp(this.rig.rotation.x, targetTilt, 7, dt);
      this.rig.position.y = IR.damp(this.rig.position.y, targetRigY, 7, dt);

      // arm & weapon poses
      let arx = 1.25, arz = -0.21, alx = 1.3, alz = 0.56, wx = 0.15, wy = 1.3, wz = -0.38, wrx = 0, wry = 0.05;
      if (mode === 'unarmed') { arx = 0.06; arz = -0.08; alx = 0.06; alz = 0.08; wx = 0.16; wy = 1.30; wz = -0.3; }
      else if (mode === 'freefall') { arx = 0.25; arz = 1.35; alx = 0.25; alz = -1.35; wx = 0.24; wy = 1.38; wz = -0.36; wrx = 0.2; }
      else if (mode === 'chute') { arx = 0.05; arz = 2.35; alx = 0.05; alz = -2.35; wx = 0.24; wy = 1.38; wz = -0.34; wrx = 0.15; }
      else if (mode === 'hold') {
        if (s.ads) { arx = 1.33; arz = -0.28; alx = 1.4; alz = 0.68; wx = 0.1; wy = 1.36; wz = -0.45; wry = 0.03; }
        if (s.sprint) { arx = 1.08; arz = -0.26; alx = 1.12; alz = 0.62; wx = 0.2; wy = 1.23; wz = -0.34; wry = 0.25; }
        if (s.healing) { alx = 0.9; alz = 0.5; wx = 0.16; wy = 1.22; wz = -0.32; }
      }
      const k2 = 1 - Math.exp(-15 * dt);
      this.armR.rotation.x += (arx - this.armR.rotation.x) * k2;
      this.armR.rotation.z += (arz - this.armR.rotation.z) * k2;
      this.armL.rotation.x += (alx - this.armL.rotation.x) * k2;
      this.armL.rotation.z += (alz - this.armL.rotation.z) * k2;

      this.weaponHolder.position.set(wx, wy + this.kick * 0.025, wz + this.kick * 0.065);
      this.weaponHolder.rotation.set(wrx - this.kick * 0.09 + this.recoil * 0.03, wry, 0);

      // reset root physical yaw / position done by game
      this.root.rotation.y = -s.yaw;
    }
  }
  IR.PlayerModel = PlayerModel;

  /* ====================================================================== */
  /* BOT MODEL                                                              */
  /* ====================================================================== */
  const BOT_PALETTES = [
    { shirt: '#6b4d45', pants: '#3e4449', skin: '#c99872', hair: '#2a211b', boots: '#282522' },
    { shirt: '#4c5a67', pants: '#4c4640', skin: '#d3a885', hair: '#57402d', boots: '#2c2824' },
    { shirt: '#6c6a4a', pants: '#3d454b', skin: '#b98662', hair: '#1e1a17', boots: '#242220' },
    { shirt: '#7c3f38', pants: '#3c3d42', skin: '#d7ad8d', hair: '#3b2b20', boots: '#262422' },
    { shirt: '#3f5a54', pants: '#454a4d', skin: '#c28f69', hair: '#241c17', boots: '#2b2723' },
    { shirt: '#7d7460', pants: '#3f474e', skin: '#d0a17d', hair: '#463327', boots: '#272421' },
    { shirt: '#4d4b66', pants: '#3e4346', skin: '#ca9a76', hair: '#2a1f19', boots: '#252321' },
    { shirt: '#7a5c3b', pants: '#40474c', skin: '#b98762', hair: '#211b17', boots: '#262320' }
  ];
  IR.BOT_PALETTES = BOT_PALETTES;

  IR.buildBotModel = function (bot) {
    const M = IR.materials.vertex;
    const c = bot.colors;
    const root = new T.Group();
    const owned = [];

    // ---- torso + arms + head + gear merged
    const b = new IR.GeoBuilder();
    b.addBox(0, 1.03, 0, 0.44, 0.22, 0.27, c.pants);
    b.addBox(0, 1.0, 0, 0.47, 0.075, 0.29, '#2a2724');
    b.addBox(0, 1.235, 0, 0.5, 0.58, 0.28, c.shirt);
    b.addBox(0, 1.44, 0, 0.55, 0.15, 0.3, shade(c.shirt, 0.08));
    b.addBox(0, 1.49, 0, 0.19, 0.09, 0.21, c.skin);
    // vest
    if (bot.vestLvl > 0) {
      const vc = ['#4a4e54', '#495a43', '#2c3337'][bot.vestLvl - 1];
      b.addBox(0, 1.25, 0, 0.555, 0.5, 0.365, vc);
      b.addBox(0, 1.45, 0, 0.49, 0.1, 0.385, shade(vc, 0.08));
      b.addBox(0, 1.16, -0.185, 0.34, 0.25, 0.055, shade(vc, -0.06));
      if (bot.vestLvl >= 2) { b.addBox(-0.3, 1.46, 0, 0.13, 0.11, 0.34, shade(vc, 0.04)); b.addBox(0.3, 1.46, 0, 0.13, 0.11, 0.34, shade(vc, 0.04)); }
      if (bot.vestLvl >= 3) b.addBox(0, 1.52, -0.04, 0.34, 0.085, 0.34, shade(vc, 0.12));
    }
    // backpack
    if (bot.packLvl > 0) {
      const pc = ['#6f5a3f', '#475d45', '#343b41'][bot.packLvl - 1];
      const pw = [0.38, 0.43, 0.47][bot.packLvl - 1], ph = [0.44, 0.52, 0.58][bot.packLvl - 1], pd = [0.21, 0.25, 0.29][bot.packLvl - 1];
      b.addBox(0, 1.23, 0.25 + pd / 2, pw, ph, pd, pc);
      b.addBox(0, 1.23 + ph / 2 - 0.02, 0.25 + pd / 2, pw + 0.02, 0.09, pd + 0.03, shade(pc, -0.1));
      b.addBox(0, 1.23, 0.25 + pd / 2 + 0.02, 0.26, ph * 0.45, pd * 0.7, shade(pc, 0.06));
      if (bot.packLvl >= 2) b.addBox(0, 1.23 + ph / 2 + 0.1, 0.29, pw * 0.94, 0.14, pd * 0.75, shade(pc, -0.07));
    }
    // head + hair + helmet
    b.addSphere(0, 1.67, 0, 0.148, 0.176, 0.152, c.skin, 10, 7);
    b.addBox(0, 1.64, -0.15, 0.045, 0.062, 0.05, shade(c.skin, -0.08));
    b.addBox(-0.055, 1.695, -0.141, 0.03, 0.02, 0.02, '#1b1816');
    b.addBox(0.055, 1.695, -0.141, 0.03, 0.02, 0.02, '#1b1816');
    b.addSphere(0, 1.745, 0.018, 0.158, 0.123, 0.163, c.hair, 10, 6);
    if (bot.helmetLvl > 0) {
      const hc = ['#3a3f44', '#4a553f', '#2b3135'][bot.helmetLvl - 1];
      b.addSphere(0, 1.74, 0.005, 0.178, 0.155, 0.19, hc, 10, 6);
      if (bot.helmetLvl >= 2) b.addBox(0, 1.665, 0.01, 0.36, 0.04, 0.395, shade(hc, -0.08));
      if (bot.helmetLvl >= 3) { b.addBox(0, 1.70, -0.185, 0.3, 0.075, 0.045, '#171d21'); b.addBox(-0.175, 1.69, 0.02, 0.055, 0.16, 0.27, shade(hc, 0.05)); b.addBox(0.175, 1.69, 0.02, 0.055, 0.16, 0.27, shade(hc, 0.05)); }
    }
    // arms holding (merged)
    const sleeve = c.shirt;
    b.addBox(0.315, 1.35, -0.1, 0.14, 0.34, 0.14, sleeve, 0, 0.72, 0);
    b.addBox(0.26, 1.22, -0.33, 0.115, 0.115, 0.32, sleeve, 0, 0.1, 0);
    b.addBox(0.22, 1.23, -0.5, 0.1, 0.11, 0.1, c.skin);
    b.addBox(-0.315, 1.35, -0.11, 0.14, 0.34, 0.14, sleeve, 0, 0.74, 0.22);
    b.addBox(-0.12, 1.23, -0.34, 0.115, 0.115, 0.36, sleeve, -0.32, 0.08, 0);
    b.addBox(0.0, 1.235, -0.51, 0.1, 0.11, 0.1, c.skin);

    const torsoGeo = b.build(M).geometry;
    owned.push(torsoGeo);
    const torso = new T.Mesh(torsoGeo, M);
    torso.castShadow = true; torso.receiveShadow = false;
    root.add(torso);

    // legs
    const lb = new IR.GeoBuilder();
    lb.addBox(0, -0.22, 0, 0.185, 0.44, 0.205, c.pants);
    lb.addBox(0, -0.46, 0, 0.18, 0.08, 0.21, shade(c.pants, -0.06));
    lb.addBox(0, -0.655, 0, 0.16, 0.42, 0.18, shade(c.pants, -0.03));
    lb.addBox(0, -0.70, 0, 0.17, 0.11, 0.19, '#33373a');
    lb.addBox(0, -0.875, -0.055, 0.178, 0.13, 0.305, c.boots);
    const legGeo = lb.build(M).geometry; owned.push(legGeo);
    const legL = new T.Mesh(legGeo, M); legL.position.set(-0.135, 0.92, 0); legL.castShadow = true; root.add(legL);
    const legR = new T.Mesh(legGeo, M); legR.position.set(0.135, 0.92, 0); legR.castShadow = true; root.add(legR);

    // weapon
    const holder = new T.Group();
    holder.position.set(0.14, 1.28, -0.4);
    holder.rotation.y = 0.04;
    root.add(holder);
    const weaponMesh = new T.Mesh(bot.weaponId ? IR.getWeaponGeometry(bot.weaponId) : new T.BufferGeometry(), M);
    weaponMesh.visible = !!bot.weaponId;
    holder.add(weaponMesh);
    const muzzle = IR.makeMuzzleSprite();
    if (bot.weaponId) muzzle.position.set(0, 0.056, IR.WEAPON_MUZZLE[bot.weaponId]);
    holder.add(muzzle);

    const chute = IR.createParachute(bot.variant || bot.id);
    root.add(chute);

    return { root, torso, legL, legR, holder, weaponMesh, muzzle, chute, owned, torsoGeo, torsoMesh: torso, pantsColor: c.pants, bootsColor: c.boots, shirtColor: c.shirt, headY: 1.67 };
  };

  IR.rebuildBotTorso = function (bot) {
    if (!bot.model) return;
    const M = IR.materials.vertex;
    const m = bot.model;
    // Simplest robust approach: rebuild the whole model, preserving root transform and chute visibility.
    const oldRoot = m.root;
    const pos = oldRoot.position.clone(), rotY = oldRoot.rotation.y, vis = oldRoot.visible, chuteVis = m.chute.visible;
    const nm = IR.buildBotModel(bot);
    nm.root.position.copy(pos); nm.root.rotation.y = rotY; nm.root.visible = vis;
    nm.chute.visible = chuteVis;
    IR.game.scene.add(nm.root);
    IR.game.scene.remove(oldRoot);
    for (const g of m.owned) g.dispose();
    bot.model = nm;
  };

  /* ====================================================================== */
  /* BOT DATA CLASS                                                         */
  /* ====================================================================== */
  class Bot {
    constructor(id, name, diff, skill) {
      this.id = id;
      this.name = name;
      this.diff = diff;
      this.skill = skill;
      this.colors = BOT_PALETTES[(id + Math.floor(Math.random() * 3)) % BOT_PALETTES.length];
      this.variant = id % 3;
      this.pos = new T.Vector3(0, 0, 0);
      this.yaw = 0;
      this.hp = 100;
      this.maxHp = 100;
      this.vestLvl = 0; this.helmetLvl = 0; this.packLvl = 0;
      this.weaponId = null;
      this.state = 'waiting'; // waiting | plane | drop | active | dead
      this.alive = true;
      this.kills = 0;
      this.jumpT = 0;
      this.dropAge = 0;
      this.dropDur = 14;
      this.dropFrom = new T.Vector3();
      this.landing = { x: 0, z: 0, y: 0 };
      this.target = null;
      this.targetIsPlayer = false;
      this.retargetT = 0;
      this.fireCd = 1;
      this.burstLeft = 0;
      this.reactionCd = 0;
      this.lootTarget = null;
      this.lootTimer = 0;
      this.moveDest = null;
      this.moveKind = 'wander';
      this.moveTimer = 0;
      this.strafeDir = 1;
      this.strafeTimer = 0;
      this.phase = Math.random() * 6.28;
      this.legSwing = 0;
      this.lastHitBy = null;
      this.lastHitTime = -99;
      this.healTimer = 0;
      this.healCd = 6 + Math.random() * 8;
      this.zoneTick = 0;
      this.coarseCd = Math.random();
      this.visibleTimer = 0;
      this.muzzleTimer = 0;
      this.moveSpeed = 3.7 + Math.random() * 0.8;
      this.accuracy = 0.5 + Math.random() * 0.5;
      this.aggro = 0.8 + Math.random() * 0.5;
      this.model = null;
      this.landedAt = 0;
      this.adsTimer = 0;
      this.stuckTimer = 0;
      this.lastPos = new T.Vector3();
    }
    get armed() { return !!this.weaponId; }
    dispose(scene) {
      if (this.model) {
        scene.remove(this.model.root);
        for (const g of this.model.owned) g.dispose();
        this.model = null;
      }
    }
  }
  IR.Bot = Bot;

  /* ====================================================================== */
  /* VEHICLE MODEL + PHYSICS                                                */
  /* ====================================================================== */
  const VEH_STYLES = {
    jeep: {
      name: 'UAZ', bodyCols: ['#5f6c4c', '#887857', '#50626a', '#6e5749'],
      maxSpeed: 23, accel: 11, brake: 28, reverseMax: 9, turnRate: 1.85, wheelR: 0.43,
      frontZ: -1.35, rearZ: 1.33, halfTrack: 0.93, bodyW: 1.86, length: 4.3
    },
    buggy: {
      name: 'Vanguard Buggy', bodyCols: ['#d17a2a', '#c7a02e', '#b64c32', '#4c7f8a'],
      maxSpeed: 28, accel: 14, brake: 26, reverseMax: 10, turnRate: 2.25, wheelR: 0.46,
      frontZ: -1.12, rearZ: 1.1, halfTrack: 0.86, bodyW: 1.5, length: 3.1
    }
  };
  IR.VEH_STYLES = VEH_STYLES;

  function buildWheelGeometry(radius, width) {
    const b = new IR.GeoBuilder();
    // tire: cylinder axis along X
    b.addCylinder(0, 0, 0, radius, radius, width, '#1d2022', 12, 0, 0, PI / 2);
    b.addCylinder(0, 0, 0, radius * 1.04, radius * 1.04, width * 0.16, '#2a2e30', 12, 0, 0, PI / 2);
    // tread lugs
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * PI * 2;
      b.addBox(0, Math.cos(a) * radius * 1.0, Math.sin(a) * radius * 1.0, width * 1.02, 0.06, 0.14, '#26292b', 0, -a, 0);
    }
    // hub
    b.addCylinder(0, 0, 0, radius * 0.52, radius * 0.52, width * 1.07, '#9aa0a3', 10, 0, 0, PI / 2);
    b.addCylinder(0, 0, 0, radius * 0.22, radius * 0.22, width * 1.16, '#4a5155', 8, 0, 0, PI / 2);
    for (let i = 0; i < 5; i++) {
      const a = (i / 5) * PI * 2;
      b.addCylinder(0, Math.cos(a) * radius * 0.34, Math.sin(a) * radius * 0.34, 0.035, 0.035, width * 1.12, '#5d6569', 6, 0, 0, PI / 2);
    }
    return b.build(IR.materials.vertex).geometry;
  }
  const wheelGeoCache = {};
  function getWheelGeo(r, w) {
    const k = r + '_' + w;
    if (!wheelGeoCache[k]) wheelGeoCache[k] = buildWheelGeometry(r, w);
    return wheelGeoCache[k];
  }

  function buildJeepBody(color) {
    const b = new IR.GeoBuilder();
    const dark = '#262b2d', mid = '#343b3e', glassC = '#7ba9bc', lightC = '#ffe6a2', redC = '#c53a30';
    const roofC = shade(color, -0.12);
    // chassis / lower body
    b.addBox(0, 0.62, 0.02, 1.72, 0.28, 4.15, dark);
    b.addBox(0, 0.9, 0.02, 1.86, 0.5, 4.05, color);
    b.addBox(0, 0.93, 0.05, 1.9, 0.16, 3.5, shade(color, 0.08));
    // hood + front fenders
    b.addBox(0, 1.2, -1.38, 1.7, 0.2, 1.22, color);
    b.addBox(0, 1.215, -1.38, 0.86, 0.05, 1.0, shade(color, 0.12));
    b.addBox(0, 1.16, -1.95, 1.82, 0.16, 0.26, mid);
    b.addBox(-0.94, 1.06, -1.35, 0.26, 0.16, 1.12, dark);
    b.addBox(0.94, 1.06, -1.35, 0.26, 0.16, 1.12, dark);
    b.addBox(-0.94, 1.06, 1.33, 0.26, 0.16, 1.12, dark);
    b.addBox(0.94, 1.06, 1.33, 0.26, 0.16, 1.12, dark);
    // cabin
    b.addBox(0, 1.48, 0.3, 1.76, 0.7, 1.98, color);
    b.addBox(0, 1.88, 0.3, 1.72, 0.1, 1.96, roofC);
    b.addBox(0, 1.95, 0.3, 1.5, 0.05, 1.74, shade(color, 0.06));
    // pillars
    for (const sx of [-1, 1]) {
      b.addBox(sx * 0.84, 1.55, -0.68, 0.09, 0.66, 0.1, dark);
      b.addBox(sx * 0.84, 1.55, 1.26, 0.09, 0.66, 0.1, dark);
      b.addBox(sx * 0.84, 1.55, 0.32, 0.07, 0.6, 0.08, dark);
    }
    // windshield / windows
    b.addBox(0, 1.55, -0.7, 1.56, 0.52, 0.065, glassC, 0.24);
    b.addBox(0.855, 1.55, 0.32, 0.035, 0.46, 0.72, glassC);
    b.addBox(-0.855, 1.55, 0.32, 0.035, 0.46, 0.72, glassC);
    b.addBox(0.855, 1.55, 1.02, 0.035, 0.44, 0.42, glassC);
    b.addBox(-0.855, 1.55, 1.02, 0.035, 0.44, 0.42, glassC);
    b.addBox(0, 1.56, 1.275, 1.5, 0.44, 0.05, glassC);
    // interior seats
    b.addBox(-0.42, 1.25, 0.3, 0.56, 0.48, 0.62, '#3a3430');
    b.addBox(0.42, 1.25, 0.3, 0.56, 0.48, 0.62, '#3a3430');
    b.addBox(-0.42, 1.57, 0.62, 0.54, 0.42, 0.16, '#463e38');
    b.addBox(0.42, 1.57, 0.62, 0.54, 0.42, 0.16, '#463e38');
    b.addBox(0, 1.34, -0.48, 1.45, 0.16, 0.36, mid);
    b.addCylinder(0.42, 1.46, -0.32, 0.16, 0.16, 0.04, '#22272a', 10, 0, -0.9, 0);
    // front grille / lights / bumpers
    b.addBox(0, 1.03, -2.055, 1.02, 0.3, 0.07, '#1c2022');
    for (let i = -2; i <= 2; i++) b.addBox(i * 0.17, 1.03, -2.085, 0.06, 0.27, 0.04, '#596164');
    b.addBox(-0.68, 1.03, -2.04, 0.26, 0.21, 0.08, lightC);
    b.addBox(0.68, 1.03, -2.04, 0.26, 0.21, 0.08, lightC);
    b.addBox(0, 0.69, -2.13, 1.96, 0.17, 0.2, dark);
    b.addBox(0, 0.69, 2.1, 1.94, 0.17, 0.18, dark);
    b.addBox(0, 1.0, 2.06, 1.4, 0.22, 0.06, mid);
    b.addBox(-0.74, 1.04, 2.055, 0.16, 0.2, 0.07, redC);
    b.addBox(0.74, 1.04, 2.055, 0.16, 0.2, 0.07, redC);
    // spare wheel on rear
    b.addCylinder(0, 1.3, 2.2, 0.38, 0.38, 0.23, '#1d2022', 12, 0, PI / 2, 0);
    b.addCylinder(0, 1.3, 2.2, 0.2, 0.2, 0.25, '#959b9e', 10, 0, PI / 2, 0);
    // mirrors & exhaust
    b.addBox(-1.02, 1.38, -0.55, 0.16, 0.13, 0.08, dark);
    b.addBox(1.02, 1.38, -0.55, 0.16, 0.13, 0.08, dark);
    b.addCylinder(0.72, 0.42, 2.16, 0.05, 0.05, 0.25, '#565b5e', 6, 0, PI / 2, 0);
    // roof rack + cargo
    b.addBox(0, 2.01, 0.25, 1.36, 0.05, 1.6, '#2c3134');
    b.addBox(0, 2.11, 0.5, 0.8, 0.24, 0.6, '#6d5c42');
    b.addBox(-0.42, 2.1, -0.25, 0.38, 0.22, 0.7, '#4d5a48');
    return b.build(IR.materials.vertex).geometry;
  }

  function buildBuggyBody(color) {
    const b = new IR.GeoBuilder();
    const frame = '#272c2f', mid = '#3a4145', glassC = '#83b0c2', lightC = '#ffe6a2', redC = '#c53a30';
    // floor pan & nose
    b.addBox(0, 0.58, 0.0, 1.0, 0.16, 2.7, frame);
    b.addBox(0, 0.78, -0.92, 1.14, 0.32, 1.05, color);
    b.addBox(0, 0.95, -1.2, 0.82, 0.08, 0.5, shade(color, 0.12));
    b.addBox(-0.58, 0.87, -1.12, 0.2, 0.26, 0.72, color);
    b.addBox(0.58, 0.87, -1.12, 0.2, 0.26, 0.72, color);
    // side pods
    b.addBox(-0.68, 0.74, 0.25, 0.22, 0.3, 1.55, shade(color, -0.06));
    b.addBox(0.68, 0.74, 0.25, 0.22, 0.3, 1.55, shade(color, -0.06));
    // engine block rear
    b.addBox(0, 0.95, 0.98, 1.16, 0.58, 0.78, '#353b3f');
    b.addBox(0, 1.27, 0.95, 0.86, 0.12, 0.64, '#596166');
    b.addBox(-0.3, 1.3, 0.95, 0.34, 0.1, 0.5, frame);
    b.addBox(0.3, 1.3, 0.95, 0.34, 0.1, 0.5, frame);
    // exhaust pipes
    b.addCylinder(-0.35, 1.05, 1.44, 0.06, 0.06, 0.4, '#646b6e', 8, 0, PI / 2, 0);
    b.addCylinder(0.35, 1.05, 1.44, 0.06, 0.06, 0.4, '#646b6e', 8, 0, PI / 2, 0);
    // roll cage
    for (const sx of [-1, 1]) {
      b.addBox(sx * 0.62, 1.3, 0.12, 0.085, 0.85, 0.085, frame);
      b.addBox(sx * 0.62, 1.26, -0.62, 0.085, 1.0, 0.085, frame, -0.48);
      b.addBox(sx * 0.62, 1.28, 0.9, 0.085, 0.95, 0.085, frame, -0.45);
    }
    b.addBox(0, 1.8, 0.14, 1.3, 0.085, 0.085, frame);
    b.addBox(0, 1.8, -0.5, 1.3, 0.085, 0.085, frame);
    b.addBox(0, 1.78, 0.95, 1.3, 0.085, 0.085, frame);
    b.addBox(0, 1.39, 0.14, 0.085, 0.85, 0.085, frame);
    b.addBox(0, 2.08, 0.25, 1.18, 0.07, 1.15, shade(color, -0.05));
    // seats
    b.addBox(-0.3, 0.98, 0.22, 0.48, 0.5, 0.52, '#4a433d');
    b.addBox(0.3, 0.98, 0.22, 0.48, 0.5, 0.52, '#4a433d');
    b.addBox(-0.3, 1.3, 0.5, 0.46, 0.44, 0.14, '#5b5249');
    b.addBox(0.3, 1.3, 0.5, 0.46, 0.44, 0.14, '#5b5249');
    // steering wheel
    b.addCylinder(-0.3, 1.24, -0.38, 0.16, 0.16, 0.04, '#1f2427', 10, 0, -0.9, 0);
    b.addBox(-0.3, 1.08, -0.48, 0.05, 0.34, 0.05, frame, 0, -0.35, 0);
    // rear wing
    b.addBox(0, 1.52, 1.32, 1.44, 0.07, 0.32, frame);
    b.addBox(-0.5, 1.38, 1.3, 0.06, 0.26, 0.12, frame);
    b.addBox(0.5, 1.38, 1.3, 0.06, 0.26, 0.12, frame);
    // front bumper, lights, grill
    b.addBox(0, 0.66, -1.52, 1.2, 0.1, 0.14, frame);
    b.addBox(-0.38, 0.85, -1.46, 0.2, 0.16, 0.07, lightC);
    b.addBox(0.38, 0.85, -1.46, 0.2, 0.16, 0.07, lightC);
    b.addBox(0, 0.76, -1.46, 0.44, 0.14, 0.06, '#1b2022');
    b.addBox(-0.5, 0.95, 1.42, 0.16, 0.15, 0.06, redC);
    b.addBox(0.5, 0.95, 1.42, 0.16, 0.15, 0.06, redC);
    // mud guards
    b.addBox(-0.82, 1.0, -1.12, 0.26, 0.07, 0.8, frame);
    b.addBox(0.82, 1.0, -1.12, 0.26, 0.07, 0.8, frame);
    b.addBox(-0.82, 1.0, 1.1, 0.26, 0.07, 0.8, frame);
    b.addBox(0.82, 1.0, 1.1, 0.26, 0.07, 0.8, frame);
    return b.build(IR.materials.vertex).geometry;
  }
  const vehBodyGeoCache = {};
  IR.getVehicleBodyGeometry = function (type, color) {
    const k = type + '_' + color;
    if (!vehBodyGeoCache[k]) vehBodyGeoCache[k] = type === 'jeep' ? buildJeepBody(color) : buildBuggyBody(color);
    return vehBodyGeoCache[k];
  };

  class Vehicle {
    constructor(spawn, id) {
      this.id = id;
      this.type = spawn.type;
      const st = VEH_STYLES[this.type];
      this.style = st;
      this.name = st.name;
      this.color = st.bodyCols[id % st.bodyCols.length];
      this.maxSpeed = st.maxSpeed; this.accel = st.accel; this.brake = st.brake; this.reverseMax = st.reverseMax;
      this.turnRate = st.turnRate; this.wheelR = st.wheelR;
      this.wheelBase = Math.abs(st.frontZ - st.rearZ);
      this.track = st.halfTrack * 2;
      this.pos = new T.Vector3();
      this.yaw = 0; this.speed = 0; this.steer = 0; this.pitch = 0; this.roll = 0;
      this.driver = null;
      this.impactCd = 0;
      this.bumpSoundCd = 0;

      // model
      const root = this.root = new T.Group();
      const tilt = this.tilt = new T.Group();
      root.add(tilt);
      const M = IR.materials.vertex;
      const body = new T.Mesh(IR.getVehicleBodyGeometry(this.type, this.color), M);
      body.castShadow = true; body.receiveShadow = false;
      tilt.add(body);
      this.bodyMesh = body;
      const wgeo = getWheelGeo(st.wheelR, this.type === 'jeep' ? 0.3 : 0.27);
      this.wheels = [];
      const positions = [
        [-st.halfTrack, st.wheelR, st.frontZ], [st.halfTrack, st.wheelR, st.frontZ],
        [-st.halfTrack, st.wheelR, st.rearZ], [st.halfTrack, st.wheelR, st.rearZ]
      ];
      for (let i = 0; i < 4; i++) {
        const pivot = new T.Group();
        pivot.position.set(positions[i][0], positions[i][1], positions[i][2]);
        const wm = new T.Mesh(wgeo, M); wm.castShadow = true;
        pivot.add(wm); tilt.add(pivot);
        this.wheels.push({ pivot, mesh: wm, front: i < 2 });
      }
      this.radius = this.type === 'jeep' ? 1.25 : 1.12;
      this.reset(spawn);
    }

    reset(spawn) {
      this.pos.set(spawn.x, IR.heightAt(spawn.x, spawn.z), spawn.z);
      this.yaw = spawn.yaw || 0;
      this.speed = 0; this.steer = 0; this.pitch = 0; this.roll = 0;
      this.driver = null;
      this.root.visible = true;
      this.root.position.copy(this.pos);
      this.root.rotation.y = -this.yaw;
      this.tilt.rotation.set(0, 0, 0);
      this._updateVisuals(0.016, false);
    }

    get forward() { return { x: Math.sin(this.yaw), z: -Math.cos(this.yaw) }; }

    update(dt, throttle, steer, handbrake) {
      const st = this.style;
      const speedBefore = this.speed;
      let collision = false, impact = 0;
      // ----- longitudinal
      if (throttle > 0.01) {
        if (this.speed < -0.4) this.speed += this.brake * dt;
        else this.speed += this.accel * throttle * dt;
      } else if (throttle < -0.01) {
        if (this.speed > 0.4) this.speed += this.brake * throttle * dt * 0.85;
        else this.speed += this.accel * 0.72 * throttle * dt;
      }
      // drag
      const drag = throttle === 0 ? 1.15 : 0.22;
      this.speed -= this.speed * drag * dt;
      // slope effect
      this.speed -= Math.sin(this.pitch) * 5.4 * dt;
      if (handbrake) this.speed -= this.speed * Math.min(1, 4.8 * dt);
      const speedCap = this.speed > 0 ? this.maxSpeed : this.reverseMax;
      this.speed = IR.clamp(this.speed, -speedCap, speedCap);
      if (Math.abs(this.speed) < 0.04 && Math.abs(throttle) < 0.01) this.speed = 0;

      // ----- steering
      this.steer = IR.damp(this.steer, steer, 6.5, dt);
      const spN = IR.clamp(Math.abs(this.speed) / 6.2, 0, 1);
      const highFactor = 1 - 0.36 * IR.clamp(Math.abs(this.speed) / this.maxSpeed, 0, 1);
      const dir = this.speed >= 0 ? 1 : -1;
      if (spN > 0.01) this.yaw += this.steer * this.turnRate * spN * highFactor * dir * dt;
      this.yaw = IR.wrapAngle(this.yaw);

      // ----- move + collide
      const fx = Math.sin(this.yaw), fz = -Math.cos(this.yaw);
      const nx = this.pos.x + fx * this.speed * dt;
      const nz = this.pos.z + fz * this.speed * dt;
      const terrainAhead = IR.heightAt(nx, nz);
      if (terrainAhead < -0.88) {
        // water too deep
        this.speed = -this.speed * 0.15;
        collision = true;
      } else if (Math.abs(this.speed) > 0.001) {
        const tmp = { x: nx, z: nz };
        World.resolveCircle(tmp, this.radius, this.pos.y + 0.05, 1.85, true);
        const rx = tmp.x - nx, rz = tmp.z - nz;
        const resDist = Math.hypot(rx, rz);
        if (resDist > 0.012) {
          collision = true;
          impact = Math.abs(speedBefore);
          // lose speed depending on how much we were pushed back
          const loss = IR.clamp(resDist / Math.max(0.1, Math.abs(this.speed) * dt), 0, 1);
          this.speed *= (1 - loss * 0.85);
          if (Math.abs(this.speed) < 1.2) { this.speed = 0; }
        }
        this.pos.x = tmp.x; this.pos.z = tmp.z;
      }
      // ground follow
      let gy = World.groundAt(this.pos.x, this.pos.z, this.pos.y + 0.75, 0.85);
      if (gy > this.pos.y + 0.9) gy = this.pos.y;
      this.pos.y = IR.damp(this.pos.y, gy, 13, dt);
      // hard world boundary
      const dr = Math.hypot(this.pos.x, this.pos.z);
      if (dr > 700) { this.pos.x *= 700 / dr; this.pos.z *= 700 / dr; this.speed = 0; }

      this._updateVisuals(dt, true);
      this.bumpSoundCd -= dt;
      return { collision, impact };
    }

    _updateVisuals(dt, dynamics) {
      const fx = Math.sin(this.yaw), fz = -Math.cos(this.yaw);
      const rx = Math.cos(this.yaw), rz = Math.sin(this.yaw);
      const step = this.wheelBase * 0.5;
      if (dynamics) {
        const fY = World.groundAt(this.pos.x + fx * step, this.pos.z + fz * step, this.pos.y + 0.8, 0.9);
        const bY = World.groundAt(this.pos.x - fx * step, this.pos.z - fz * step, this.pos.y + 0.8, 0.9);
        const rY = World.groundAt(this.pos.x + rx * this.style.halfTrack, this.pos.z + rz * this.style.halfTrack, this.pos.y + 0.8, 0.9);
        const lY = World.groundAt(this.pos.x - rx * this.style.halfTrack, this.pos.z - rz * this.style.halfTrack, this.pos.y + 0.8, 0.9);
        const tp = IR.clamp(Math.atan2(fY - bY, this.wheelBase * 1.1), -0.32, 0.32);
        const tr = IR.clamp(Math.atan2(rY - lY, this.track * 1.1), -0.24, 0.24);
        this.pitch = IR.damp(this.pitch, tp, 8, dt);
        this.roll = IR.damp(this.roll, tr, 8, dt);
      }
      this.root.position.copy(this.pos);
      this.root.rotation.y = -this.yaw;
      this.tilt.rotation.x = this.pitch;
      this.tilt.rotation.z = this.roll;
      // wheels
      const spin = (this.speed * dt) / this.wheelR;
      for (const w of this.wheels) {
        if (w.front) w.pivot.rotation.y = -this.steer * 0.46;
        w.mesh.rotation.x -= spin;
      }
    }
  }
  IR.Vehicle = Vehicle;

})();
