/* ==========================================================================
   ISLAND ROYALE — WORLD GENERATION (terrain, ocean, sky, roads, towns, forests)
   ========================================================================== */
(function () {
  'use strict';
  const IR = window.IR;
  const T = THREE;
  const World = (IR.World = {});
  const HALF = IR.HALF;
  const WORLD_SIZE = IR.WORLD_SIZE;
  const FLOOR_H = IR.FLOOR_H;
  const T_WALL = 0.28;

  /* ------------------------------------------------------------------ STATE */
  World.buildings = [];
  World.colliders = [];
  World.surfaces = [];
  World.lootSpots = [];
  World.vehicleSpawns = [];
  World.townsResolved = [];
  World.townsById = {};
  World.roadPolylines = [];
  World.roadSegs = [];
  World.roadGrid = new Map();
  World.sidewalks = [];
  World.treeGrid = new Map();
  World.treeList = [];
  World.buildingRects = [];
  World.landmarks = [];
  World.gateMeshes = [];
  World.time = 0;

  /* ------------------------------------------------------------------ SMALL HELPERS */
  function tick() { return new Promise((r) => requestAnimationFrame(() => r())); }
  function streetToWorld(cx, cz, angle, u, v) {
    const c = Math.cos(angle), s = Math.sin(angle);
    return { x: cx + u * c + v * s, z: cz - u * s + v * c };
  }
  World.streetToWorld = streetToWorld;

  World.getTown = function (id) { return World.townsById[id]; };

  World.townEndPoint = function (town, dir) {
    const cross = town.cross && (dir === 'n' || dir === 's');
    const d = cross ? 65 : 75;
    let x = town.x, z = town.z, ox = 0, oz = 0;
    if (dir === 'n') { z -= d; oz = -1; }
    else if (dir === 's') { z += d; oz = 1; }
    else if (dir === 'e') { x += d; ox = 1; }
    else { x -= d; ox = -1; }
    return { x, z, ox, oz };
  };

  /* ------------------------------------------------------------------ 1. PLAN TOWNS / PADS */
  World.plan = function () {
    IR.pads.length = 0;
    World.buildings = [];
    World.townsResolved = [];
    World.townsById = {};
    const cosR = Math.cos, sinR = Math.sin;
    let bid = 0;

    for (const town of IR.TOWNS) {
      const angle = (town.angle || 0) * Math.PI / 180;
      const resolved = { town, angle, buildings: [] };
      World.townsResolved.push(resolved);
      World.townsById[town.id] = town;
      town._resolved = resolved;

      for (const pl of town.placements) {
        const cfg = IR.BUILDING_TYPES[pl.type];
        let cx, cz, rot;
        if (town.street) {
          const p = streetToWorld(town.x, town.z, angle, pl.u, pl.v);
          cx = p.x; cz = p.z; rot = angle + (pl.v > 0 ? Math.PI : 0);
        } else {
          cx = pl.x; cz = pl.z; rot = ((pl.rot || 0) * Math.PI) / 180;
        }
        // snap rotation to 90 degree multiples (all data uses multiples of 90)
        rot = Math.round(rot / (Math.PI / 2)) * (Math.PI / 2);
        const c = Math.abs(cosR(rot)) > 0.5, s = Math.abs(sinR(rot)) > 0.5;
        const hw = c ? cfg.w / 2 : cfg.d / 2;
        const hd = c ? cfg.d / 2 : cfg.w / 2;
        const expand = 0.85;
        const fp = { minX: cx - hw, maxX: cx + hw, minZ: cz - hd, maxZ: cz + hd };
        const pad = {
          x1: cx - hw - expand, x2: cx + hw + expand, z1: cz - hd - expand, z2: cz + hd + expand,
          margin: 9, h: 0, cx, cz
        };
        const rawH = IR.rawHeightAt(cx, cz);
        pad.h = Math.max(rawH, 2.9);
        IR.pads.push(pad);

        const tierBoost = town.tier === 1 ? 0.16 : town.tier === 2 ? 0.05 : 0.11;
        const b = {
          id: bid++, townId: town.id, townName: town.name, type: pl.type, cfg,
          cx, cz, rot, w: cfg.w, d: cfg.d, pad, rawH,
          baseY: pad.h,
          footprint: fp, lootBoost: cfg.lootBoost + tierBoost,
          spots: []
        };
        World.buildings.push(b);
        resolved.buildings.push(b);
        World.buildingRects.push({ minX: fp.minX - 0.6, maxX: fp.maxX + 0.6, minZ: fp.minZ - 0.6, maxZ: fp.maxZ + 0.6, bid: b.id });
      }
    }
    // Recompute baseY from final pad function (handles overlapping pads / ordering)
    for (const b of World.buildings) b.baseY = IR.heightAt(b.cx, b.cz);

    // Resolve vehicles
    World.vehicleSpawns = [];
    for (const v of IR.VEHICLES) {
      let x, z, yaw;
      if (v.town) {
        const town = World.townsById[v.town];
        const a = (town.angle || 0) * Math.PI / 180;
        const p = streetToWorld(town.x, town.z, a, v.u, v.v);
        x = p.x; z = p.z;
        yaw = Math.PI / 2 - a + ((v.yawOff || 0) * Math.PI / 180);
      } else {
        x = v.x; z = v.z; yaw = v.yaw || 0;
      }
      World.vehicleSpawns.push({ type: v.type, x, z, yaw, y: IR.heightAt(x, z) });
    }
  };

  /* ------------------------------------------------------------------ 2. TERRAIN MESH */
  World.buildTerrain = function (scene) {
    const SEG = IR.TERRAIN_SEGMENTS;
    const geo = new T.PlaneGeometry(WORLD_SIZE, WORLD_SIZE, SEG, SEG);
    geo.rotateX(-Math.PI / 2);
    const pos = geo.attributes.position;
    const count = pos.count;
    for (let i = 0; i < count; i++) {
      const x = pos.getX(i), z = pos.getZ(i);
      pos.setY(i, IR.heightAt(x, z));
    }
    geo.computeVertexNormals();
    const norm = geo.attributes.normal;
    const colors = new Float32Array(count * 3);
    const cSand = new T.Color('#cfb981'), cSandDark = new T.Color('#ad9767');
    const cGrass1 = new T.Color('#3c6935'), cGrass2 = new T.Color('#588240'), cGrassDry = new T.Color('#7f8f4d');
    const cGrassDark = new T.Color('#2b532d'), cRock = new T.Color('#76736b'), cRockDark = new T.Color('#58564f');
    const cSnow = new T.Color('#e2e8ea'), cSeabed = new T.Color('#3d6166'), cShallow = new T.Color('#b9a87d');
    const tmp = new T.Color();
    for (let i = 0; i < count; i++) {
      const x = pos.getX(i), y = pos.getY(i), z = pos.getZ(i);
      const ny = norm.getY(i);
      const n1 = IR.fbm(x * 0.03 + 5.1, z * 0.03 - 3.3, 2, 7);
      const n2 = IR.fbm(x * 0.008 - 4.2, z * 0.008 + 8.8, 2, 13);
      if (y < 0.02) {
        const t = IR.clamp(-y / 10, 0, 1);
        tmp.copy(cShallow).lerp(cSeabed, IR.smoothstep(0.0, 0.45, t));
        tmp.multiplyScalar(0.9 + n1 * 0.16);
      } else if (y < 2.0 + n1 * 1.0) {
        tmp.copy(cSand).lerp(cSandDark, IR.clamp((n1 - 0.35) * 1.2 + (y / 3) * 0.2, 0, 1));
      } else {
        // grass gradient
        const g = IR.clamp((n2 - 0.3) * 1.5, 0, 1);
        tmp.copy(cGrass1).lerp(cGrass2, g);
        const dry = IR.smoothstep(0.55, 0.82, n1);
        tmp.lerp(cGrassDry, dry * 0.42);
        const dark = IR.smoothstep(0.55, 0.85, n2);
        tmp.lerp(cGrassDark, dark * 0.25);
        if (y > 42) tmp.lerp(cGrassDark, IR.clamp((y - 42) / 55, 0, 0.45));
        // rock on steep slopes
        const rockAmt = IR.smoothstep(0.84, 0.63, ny) * 0.92;
        if (rockAmt > 0) {
          const rc = tmp.clone().copy(cRock).lerp(cRockDark, n1);
          tmp.lerp(rc, rockAmt);
        }
        // high rocky zone & snow caps
        if (y > 70) {
          const hi = IR.smoothstep(70, 96, y);
          const rc = new T.Color().copy(cRock).lerp(cRockDark, n1 * 0.8);
          tmp.lerp(rc, hi * 0.8);
        }
        if (y > 102) {
          const sn = IR.smoothstep(102, 122, y + (n1 - 0.5) * 9);
          tmp.lerp(cSnow, sn);
        }
      }
      colors[i * 3] = tmp.r; colors[i * 3 + 1] = tmp.g; colors[i * 3 + 2] = tmp.b;
    }
    geo.setAttribute('color', new T.BufferAttribute(colors, 3));
    const mat = new T.MeshLambertMaterial({ vertexColors: true });
    const mesh = new T.Mesh(geo, mat);
    mesh.receiveShadow = true;
    mesh.name = 'terrain';
    scene.add(mesh);
    World.terrainMesh = mesh;
  };

  /* ------------------------------------------------------------------ 3. SKY / OCEAN / LIGHTS */
  function makeCloudTexture() {
    const c = document.createElement('canvas'); c.width = 256; c.height = 128;
    const g = c.getContext('2d');
    g.clearRect(0, 0, 256, 128);
    const blobs = [
      [72, 78, 48, 28], [112, 62, 56, 34], [160, 72, 52, 30], [198, 86, 36, 20],
      [128, 88, 62, 24], [92, 92, 44, 18], [168, 92, 42, 17], [48, 90, 26, 15], [222, 94, 22, 12]
    ];
    for (const [x, y, rx, ry] of blobs) {
      const gr = g.createRadialGradient(x, y - 6, 2, x, y, rx);
      gr.addColorStop(0, 'rgba(255,255,255,0.95)');
      gr.addColorStop(0.55, 'rgba(255,255,255,0.72)');
      gr.addColorStop(1, 'rgba(255,255,255,0)');
      g.save(); g.translate(x, y); g.scale(1, ry / rx); g.translate(-x, -y);
      g.fillStyle = gr; g.beginPath(); g.arc(x, y, rx, 0, Math.PI * 2); g.fill(); g.restore();
    }
    const tex = new T.CanvasTexture(c);
    return tex;
  }

  World.buildSky = function (scene) {
    // ---- sky dome
    const skyGeo = new T.SphereGeometry(1900, 32, 18);
    const skyMat = new T.ShaderMaterial({
      side: T.BackSide, depthWrite: false, fog: false,
      uniforms: {
        uSunDir: { value: new T.Vector3(0.42, 0.72, 0.35).normalize() },
        uZenith: { value: new T.Color('#1b64ad') },
        uMid: { value: new T.Color('#67b4e4') },
        uHorizon: { value: new T.Color('#d6edf5') },
        uWarm: { value: new T.Color('#ffe0b3') }
      },
      vertexShader: `
        varying vec3 vDir;
        void main(){
          vDir = normalize(position);
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        }`,
      fragmentShader: `
        uniform vec3 uSunDir; uniform vec3 uZenith; uniform vec3 uMid; uniform vec3 uHorizon; uniform vec3 uWarm;
        varying vec3 vDir;
        void main(){
          vec3 d = normalize(vDir);
          float h = clamp(d.y, -0.15, 1.0);
          vec3 col = mix(uHorizon, uMid, smoothstep(0.0, 0.28, h));
          col = mix(col, uZenith, smoothstep(0.2, 0.85, h));
          float sd = max(dot(d, normalize(uSunDir)), 0.0);
          col += uWarm * pow(sd, 6.0) * 0.28;
          col += vec3(1.0, 0.94, 0.80) * pow(sd, 220.0) * 1.6;
          col += vec3(1.0, 0.97, 0.9) * smoothstep(0.9993, 0.9999, sd) * 2.2;
          // warm haze near horizon
          col = mix(col, uWarm, smoothstep(0.16, -0.02, d.y) * 0.45);
          gl_FragColor = vec4(col, 1.0);
        }`
    });
    const sky = new T.Mesh(skyGeo, skyMat);
    sky.frustumCulled = false;
    sky.renderOrder = -10;
    scene.add(sky);
    World.sky = sky;

    // ---- ocean
    const oceanGeo = new T.PlaneGeometry(4200, 4200, 1, 1);
    oceanGeo.rotateX(-Math.PI / 2);
    const oceanMat = new T.ShaderMaterial({
      transparent: true, depthWrite: false, fog: false,
      uniforms: {
        uTime: { value: 0 },
        uCam: { value: new T.Vector3() },
        uSunDir: { value: new T.Vector3(0.42, 0.72, 0.35).normalize() },
        uDeep: { value: new T.Color('#155a7a') },
        uShallow: { value: new T.Color('#3fa0bd') },
        uHorizon: { value: new T.Color('#c7e5ef') }
      },
      vertexShader: `
        varying vec3 vWorld;
        void main(){
          vec4 wp = modelMatrix * vec4(position, 1.0);
          vWorld = wp.xyz;
          gl_Position = projectionMatrix * viewMatrix * wp;
        }`,
      fragmentShader: `
        uniform float uTime; uniform vec3 uCam; uniform vec3 uSunDir; uniform vec3 uDeep; uniform vec3 uShallow; uniform vec3 uHorizon;
        varying vec3 vWorld;
        void main(){
          vec2 p = vWorld.xz;
          float t = uTime;
          float w1 = sin(p.x * 0.085 + t * 0.75) * 0.5 + 0.5;
          float w2 = sin(p.y * 0.11 - t * 0.62 + p.x * 0.03) * 0.5 + 0.5;
          float w3 = sin((p.x + p.y) * 0.19 + t * 1.1) * 0.5 + 0.5;
          float pattern = w1 * 0.45 + w2 * 0.35 + w3 * 0.20;
          vec3 col = mix(uDeep, uShallow, pattern * 0.55 + 0.12);
          // tiny sparkle bands
          float spark = pow(max(0.0, sin(p.x * 0.31 + p.y * 0.13 + t * 1.4) * sin(p.y * 0.37 - t * 0.9 + p.x * 0.07)), 8.0);
          col += vec3(0.55, 0.75, 0.8) * spark * 0.22;
          vec3 V = normalize(uCam - vWorld);
          vec3 N = normalize(vec3(cos(p.x * 0.085 + t * 0.75) * 0.09 + cos((p.x + p.y) * 0.19 + t * 1.1) * 0.05, 1.0, cos(p.y * 0.11 - t * 0.62) * 0.08 + cos((p.x + p.y) * 0.19 + t * 1.1) * 0.05));
          float fres = pow(1.0 - clamp(dot(V, N), 0.0, 1.0), 3.0);
          vec3 H = normalize(normalize(uSunDir) + V);
          float spec = pow(max(dot(N, H), 0.0), 140.0);
          col += vec3(1.0, 0.92, 0.78) * spec * 1.5;
          col = mix(col, uHorizon, fres * 0.32);
          float dist = length(uCam - vWorld);
          col = mix(col, uHorizon, smoothstep(420.0, 1500.0, dist));
          gl_FragColor = vec4(col, 0.92);
        }`
    });
    const ocean = new T.Mesh(oceanGeo, oceanMat);
    ocean.position.y = 0.035;
    ocean.renderOrder = 1;
    scene.add(ocean);
    World.ocean = ocean;
    World.oceanMat = oceanMat;

    // ---- lights
    const hemi = new T.HemisphereLight(0xd9edff, 0x6f7c57, 0.46);
    scene.add(hemi);
    const sun = new T.DirectionalLight(0xfff0d2, 0.96);
    sun.position.set(95, 155, 62);
    sun.castShadow = true;
    sun.shadow.mapSize.set(2048, 2048);
    sun.shadow.camera.near = 25;
    sun.shadow.camera.far = 430;
    const sc = sun.shadow.camera;
    sc.left = -105; sc.right = 105; sc.top = 105; sc.bottom = -105;
    sun.shadow.bias = -0.0005;
    sun.shadow.normalBias = 0.04;
    scene.add(sun);
    scene.add(sun.target);
    World.sun = sun;
    World.hemi = hemi;

    // fill light from opposite side so shaded walls aren't crushed
    const fill = new T.DirectionalLight(0x9ec8ee, 0.12);
    fill.position.set(-80, 60, -70);
    scene.add(fill);
    World.fillLight = fill;

    // ---- clouds
    const cloudTex = makeCloudTexture();
    World.clouds = [];
    const cloudMat = new T.SpriteMaterial({ map: cloudTex, transparent: true, opacity: 0.82, depthWrite: false, fog: false });
    let seed = 4242;
    const rng = IR.mulberry32(seed);
    for (let i = 0; i < 26; i++) {
      const sp = new T.Sprite(cloudMat.clone());
      sp.material.opacity = 0.45 + rng() * 0.4;
      const x = (rng() * 2 - 1) * 1250, z = (rng() * 2 - 1) * 1250;
      const y = 250 + rng() * 220;
      const sc2 = 150 + rng() * 230;
      sp.position.set(x, y, z);
      sp.scale.set(sc2, sc2 * (0.36 + rng() * 0.12), 1);
      sp.userData.speed = 1.2 + rng() * 2.2;
      scene.add(sp);
      World.clouds.push(sp);
    }
  };

  /* ------------------------------------------------------------------ 4. ROADS */
  function makeRoadTexture(kind) {
    const c = document.createElement('canvas');
    c.width = 128; c.height = 512;
    const g = c.getContext('2d');
    if (kind === 'main') {
      g.fillStyle = '#3f4549'; g.fillRect(0, 0, 128, 512);
      for (let i = 0; i < 5200; i++) {
        const x = Math.random() * 128, y = Math.random() * 512;
        const v = Math.random();
        g.fillStyle = v > 0.5 ? 'rgba(255,255,255,0.045)' : 'rgba(0,0,0,0.08)';
        g.fillRect(x, y, 1 + Math.random() * 2, 1 + Math.random() * 2);
      }
      // worn wheel tracks
      const grad = g.createLinearGradient(0, 0, 128, 0);
      grad.addColorStop(0.0, 'rgba(0,0,0,0.16)');
      grad.addColorStop(0.12, 'rgba(0,0,0,0)');
      grad.addColorStop(0.28, 'rgba(0,0,0,0.13)');
      grad.addColorStop(0.42, 'rgba(0,0,0,0)');
      grad.addColorStop(0.58, 'rgba(0,0,0,0)');
      grad.addColorStop(0.72, 'rgba(0,0,0,0.13)');
      grad.addColorStop(0.88, 'rgba(0,0,0,0)');
      grad.addColorStop(1.0, 'rgba(0,0,0,0.16)');
      g.fillStyle = grad; g.fillRect(0, 0, 128, 512);
      // edge lines
      g.fillStyle = 'rgba(235,232,220,0.82)';
      g.fillRect(8, 0, 4, 512); g.fillRect(116, 0, 4, 512);
      // dashed centre line
      g.fillStyle = 'rgba(246,222,150,0.9)';
      g.fillRect(62, 42, 4, 160);
    } else {
      g.fillStyle = '#8a6b48'; g.fillRect(0, 0, 128, 512);
      for (let i = 0; i < 4200; i++) {
        const x = Math.random() * 128, y = Math.random() * 512;
        g.fillStyle = Math.random() > 0.5 ? 'rgba(255,235,200,0.06)' : 'rgba(40,25,10,0.12)';
        g.fillRect(x, y, 1 + Math.random() * 3, 1 + Math.random() * 3);
      }
      // wheel ruts
      g.fillStyle = 'rgba(50,32,16,0.26)';
      g.fillRect(26, 0, 12, 512); g.fillRect(90, 0, 12, 512);
      g.fillStyle = 'rgba(86,112,62,0.32)';
      g.fillRect(60, 0, 8, 512);
      g.fillStyle = 'rgba(55,36,18,0.3)';
      for (let k = 0; k < 3; k++) g.fillRect(59 + k * 4, 0, 2, 512);
    }
    const tex = new T.CanvasTexture(c);
    tex.wrapS = T.ClampToEdgeWrapping;
    tex.wrapT = T.RepeatWrapping;
    tex.anisotropy = 8;
    return tex;
  }

  /* Build a road ribbon geometry from polylines. Each polyline: [{x,z},...] */
  function ribbonGeometry(polylines, width, yOff, tileLen) {
    const positions = [], uvs = [], indices = [];
    let vBase = 0;
    const sampleStep = 4.0;
    for (const line of polylines) {
      // resample by arc length
      const src = line.pts || line;
      if (src.length < 2) continue;
      const samples = [];
      let carry = 0;
      for (let i = 0; i < src.length - 1; i++) {
        const a = src[i], b = src[i + 1];
        const dx = b.x - a.x, dz = b.z - a.z;
        const segLen = Math.hypot(dx, dz);
        if (segLen < 1e-4) continue;
        let d = carry;
        while (d < segLen) {
          const t = d / segLen;
          samples.push({ x: a.x + dx * t, z: a.z + dz * t, dx: dx / segLen, dz: dz / segLen, dist: (i === 0 ? 0 : 0) });
          d += sampleStep;
        }
        carry = d - segLen + sampleStep * 0; // step alignment resets each segment; good enough
        carry = 0;
      }
      samples.push({ x: src[src.length - 1].x, z: src[src.length - 1].z, dx: src[src.length - 2].x - src[src.length - 1].x, dz: src[src.length - 2].z - src[src.length - 1].z });
      // cumulative distance and smooth tangents
      let cum = 0;
      for (let i = 0; i < samples.length; i++) {
        if (i > 0) {
          const px = samples[i].x - samples[i - 1].x, pz = samples[i].z - samples[i - 1].z;
          let l = Math.hypot(px, pz) || 1;
          samples[i].dx = px / l; samples[i].dz = pz / l;
          cum += l;
        }
        samples[i].cum = cum;
      }
      const startIndex = positions.length / 3;
      let cols = 3;
      if (line.offset) {
        // offset ribbon (e.g. sidewalks): only 2 columns
        cols = 2;
      }
      const halfW = width / 2;
      for (let i = 0; i < samples.length; i++) {
        const s = samples[i];
        // smooth tangent using neighbors
        let dx = s.dx, dz = s.dz;
        if (i > 0 && i < samples.length - 1) {
          dx = samples[i + 1].x - samples[i - 1].x; dz = samples[i + 1].z - samples[i - 1].z;
          const l = Math.hypot(dx, dz) || 1; dx /= l; dz /= l;
        }
        const nx = -dz, nz = dx;
        const off = line.offset || 0;
        if (cols === 2) {
          for (const side of [-1, 1]) {
            const px = s.x + nx * (off + side * halfW), pz = s.z + nz * (off + side * halfW);
            const py = IR.heightAt(px, pz) + yOff;
            positions.push(px, py, pz);
            uvs.push(side < 0 ? 0 : 1, s.cum / tileLen);
          }
        } else {
          for (let c = 0; c < 3; c++) {
            const side = (c - 1); // -1,0,1
            const px = s.x + nx * side * halfW + nx * off, pz = s.z + nz * side * halfW + nz * off;
            const py = IR.heightAt(px, pz) + yOff + (c === 1 ? 0.015 : 0);
            positions.push(px, py, pz);
            uvs.push(c / 2, s.cum / tileLen);
          }
        }
      }
      for (let i = 0; i < samples.length - 1; i++) {
        for (let c = 0; c < cols - 1; c++) {
          const a = startIndex + i * cols + c, b = a + 1, d = a + cols, e = d + 1;
          indices.push(a, b, d, b, e, d);
        }
      }
    }
    const g = new T.BufferGeometry();
    g.setAttribute('position', new T.Float32BufferAttribute(positions, 3));
    g.setAttribute('uv', new T.Float32BufferAttribute(uvs, 2));
    g.setIndex(indices);
    g.computeVertexNormals();
    g.computeBoundingSphere();
    return g;
  }

  function curvePoints(points, samples) {
    const v = points.map((p) => new T.Vector3(p.x || p[0], 0, p.z !== undefined ? p.z : p[1]));
    const curve = new T.CatmullRomCurve3(v, false, 'centripetal', 0.5);
    return curve.getPoints(samples).map((p) => ({ x: p.x, z: p.z }));
  }

  World.buildRoads = function (scene) {
    World.roadPolylines = []; World.roadSegs = []; World.roadGrid = new Map();
    World.sidewalks = [];
    const mainLines = [], crossLines = [], dirtLines = [], walkLines = [];

    // town main streets + sidewalks
    for (const town of IR.TOWNS) {
      if (!town.street) continue;
      const a = (town.angle || 0) * Math.PI / 180;
      const pA = streetToWorld(town.x, town.z, a, -75, 0);
      const pM = streetToWorld(town.x, town.z, a, 0, 0);
      const pB = streetToWorld(town.x, town.z, a, 75, 0);
      mainLines.push({ pts: [pA, pM, pB] });
      for (const side of [-1, 1]) {
        walkLines.push({ pts: [streetToWorld(town.x, town.z, a, -75, 5.25 * side), streetToWorld(town.x, town.z, a, 0, 5.25 * side), streetToWorld(town.x, town.z, a, 75, 5.25 * side)], offset: 0 });
      }
      if (town.cross) {
        const n = streetToWorld(town.x, town.z, a, 0, -65);
        const c0 = streetToWorld(town.x, town.z, a, 0, 0);
        const s = streetToWorld(town.x, town.z, a, 0, 65);
        crossLines.push({ pts: [n, c0, s] });
      }
    }

    // connectors
    for (const cfg of IR.MAIN_ROADS) {
      const A = World.townEndPoint(World.townsById[cfg.from], cfg.end);
      const B = World.townEndPoint(World.townsById[cfg.to], cfg.end2);
      const outLen = 34;
      const p0 = { x: A.x, z: A.z };
      const p1 = { x: A.x + A.ox * outLen, z: A.z + A.oz * outLen };
      const dx = B.x - A.x, dz = B.z - A.z, dl = Math.hypot(dx, dz) || 1;
      const px = -dz / dl, pz = dx / dl;
      const p2 = { x: cfg.mid[0] + px * cfg.bow, z: cfg.mid[1] + pz * cfg.bow };
      const p3 = { x: B.x + B.ox * outLen, z: B.z + B.oz * outLen };
      const p4 = { x: B.x, z: B.z };
      mainLines.push({ pts: curvePoints([p0, p1, p2, p3, p4], 54) });
    }

    // dirt tracks
    for (const d of IR.DIRT_ROADS) {
      const pts = d.pts.map((p) => ({ x: p[0], z: p[1] }));
      dirtLines.push({ pts: curvePoints(pts, 42) });
    }

    // register polylines for minimap / exclusion
    for (const l of mainLines) World.roadPolylines.push({ pts: l.pts, width: 7.6, kind: 'main' });
    for (const l of crossLines) World.roadPolylines.push({ pts: l.pts, width: 7.0, kind: 'cross' });
    for (const l of dirtLines) World.roadPolylines.push({ pts: l.pts, width: 5.0, kind: 'dirt' });

    // mesh for main roads
    const mainMat = new T.MeshLambertMaterial({ map: makeRoadTexture('main') });
    const mainMesh = new T.Mesh(ribbonGeometry(mainLines, 7.6, 0.11, 12), mainMat);
    mainMesh.receiveShadow = true; scene.add(mainMesh);
    // cross street sits a hair higher to avoid z-fighting at the crossroads
    const crossMesh = new T.Mesh(ribbonGeometry(crossLines, 7.0, 0.135, 12), mainMat);
    crossMesh.receiveShadow = true; scene.add(crossMesh);
    const dirtMat = new T.MeshLambertMaterial({ map: makeRoadTexture('dirt') });
    const dirtMesh = new T.Mesh(ribbonGeometry(dirtLines, 5.0, 0.115, 9), dirtMat);
    dirtMesh.receiveShadow = true; scene.add(dirtMesh);
    World.roadMeshes = [mainMesh, crossMesh, dirtMesh];

    // sidewalks (vertex colored)
    const walkGeo = ribbonGeometry(walkLines, 1.38, 0.16, 8);
    // convert to vertex-colored builder mesh manually
    walkGeo.computeVertexNormals();
    const walkMat = new T.MeshLambertMaterial({ color: 0xa9a497 });
    const walkMesh = new T.Mesh(walkGeo, walkMat);
    walkMesh.receiveShadow = true; scene.add(walkMesh);

    // segment grid for quick proximity checks
    const CELL = 32;
    World.roadCellSize = CELL;
    for (const line of World.roadPolylines) {
      const pts = line.pts;
      for (let i = 0; i < pts.length - 1; i++) {
        const a = pts[i], b = pts[i + 1];
        const seg = { ax: a.x, az: a.z, bx: b.x, bz: b.z, hw: line.width / 2, kind: line.kind };
        const idx = World.roadSegs.push(seg) - 1;
        const pad = seg.hw + 12;
        const x1 = Math.floor((Math.min(a.x, b.x) - pad) / CELL), x2 = Math.floor((Math.max(a.x, b.x) + pad) / CELL);
        const z1 = Math.floor((Math.min(a.z, b.z) - pad) / CELL), z2 = Math.floor((Math.max(a.z, b.z) + pad) / CELL);
        for (let cx = x1; cx <= x2; cx++) for (let cz = z1; cz <= z2; cz++) {
          const key = cx + ',' + cz;
          let arr = World.roadGrid.get(key); if (!arr) { arr = []; World.roadGrid.set(key, arr); }
          arr.push(seg);
        }
      }
    }
  };

  World.distToRoad = function (x, z) {
    const CELL = World.roadCellSize || 32;
    const cx = Math.floor(x / CELL), cz = Math.floor(z / CELL);
    let best = Infinity;
    for (let ix = cx - 1; ix <= cx + 1; ix++) for (let iz = cz - 1; iz <= cz + 1; iz++) {
      const arr = World.roadGrid.get(ix + ',' + iz);
      if (!arr) continue;
      for (const s of arr) {
        const dx = s.bx - s.ax, dz = s.bz - s.az;
        const l2 = dx * dx + dz * dz;
        let t = l2 > 1e-8 ? ((x - s.ax) * dx + (z - s.az) * dz) / l2 : 0;
        t = t < 0 ? 0 : t > 1 ? 1 : t;
        const px = s.ax + dx * t, pz = s.az + dz * t;
        const d = Math.hypot(x - px, z - pz) - s.hw;
        if (d < best) best = d;
      }
    }
    return best;
  };
  World.nearRoad = function (x, z, pad) {
    return World.distToRoad(x, z) < pad;
  };

  World.isInsideBuilding = function (x, z, pad) {
    pad = pad || 0;
    for (const r of World.buildingRects) {
      if (x >= r.minX - pad && x <= r.maxX + pad && z >= r.minZ - pad && z <= r.maxZ + pad) return true;
    }
    return false;
  };

  /* ------------------------------------------------------------------ 5. BUILDINGS */
  const PALETTES = {
    house: [
      { wall: '#d8cab0', trim: '#f4eee2', roof: '#7a4a3a', door: '#6c4029', floor: '#aa8760' },
      { wall: '#c8b797', trim: '#f1e8d6', roof: '#5d4b42', door: '#563624', floor: '#a17e57' },
      { wall: '#b9c5b3', trim: '#eef1e9', roof: '#465c68', door: '#4e392a', floor: '#9d8563' },
      { wall: '#d9b7a3', trim: '#f7e8da', roof: '#8a5140', door: '#6f4732', floor: '#b08d65' },
      { wall: '#aebcc8', trim: '#eff4f8', roof: '#3f5266', door: '#3d4f5e', floor: '#a38a66' },
      { wall: '#e1d3ba', trim: '#fff5e0', roof: '#6d4637', door: '#68422d', floor: '#b19069' }
    ],
    shop: [
      { wall: '#c9c1b1', trim: '#f5f0e6', roof: '#8b8881', door: '#4d5962', floor: '#99938a', awning: '#b5473a' },
      { wall: '#b4c1c4', trim: '#eef4f5', roof: '#7e8589', door: '#40505c', floor: '#969696', awning: '#2f7d75' },
      { wall: '#d5c4a4', trim: '#fff3df', roof: '#898078', door: '#5d4635', floor: '#9c927f', awning: '#c1842a' }
    ],
    warehouse: [
      { wall: '#7f8f99', trim: '#d9d8d2', roof: '#596a75', door: '#aeb6ba', floor: '#8c8d8c', rib: '#6f7e88' },
      { wall: '#9b8a76', trim: '#e0d8c8', roof: '#6f5a4a', door: '#b7a891', floor: '#908a80', rib: '#887863' },
      { wall: '#a45f4e', trim: '#e6d6c6', roof: '#5f6d76', door: '#c1b3a2', floor: '#898680', rib: '#8d4f40' }
    ],
    barn: [
      { wall: '#9c3f33', trim: '#eadfcc', roof: '#5a6063', door: '#d9cfbd', floor: '#8c7863', rib: '#85352b' },
      { wall: '#7f3f2d', trim: '#e7d8c0', roof: '#59605f', door: '#cabca5', floor: '#8c7863', rib: '#6c3425' },
      { wall: '#a0523f', trim: '#ede2cf', roof: '#625e58', door: '#d8c9b2', floor: '#8d7964', rib: '#8a4334' }
    ],
    shed: [
      { wall: '#8e6d4d', trim: '#c8aa80', roof: '#5c4234', door: '#5a3c28', floor: '#7f6549' },
      { wall: '#7b7f7c', trim: '#c5c6be', roof: '#5a5e5c', door: '#4e514f', floor: '#7d7465' }
    ],
    apartment: [
      { wall: '#b9b2a6', trim: '#eae4da', roof: '#86817a', door: '#4f6576', floor: '#98928a', floor2: '#8c7d6e' },
      { wall: '#a8b3ba', trim: '#e9eff3', roof: '#7a8287', door: '#445565', floor: '#95928e', floor2: '#7d766f' },
      { wall: '#c9b6a0', trim: '#f5ebe0', roof: '#887e74', door: '#5d4a3c', floor: '#a0978c', floor2: '#8d7c6b' }
    ]
  };

  function makeGlassColor() { return '#8ec4dc'; }

  function buildOneBuilding(b, scene) {
    const cfg = b.cfg, w = cfg.w, d = cfg.d, t = b.type === 'warehouse' || b.type === 'apartment' ? 0.3 : T_WALL;
    const palList = PALETTES[b.type] || PALETTES.house;
    const pal = palList[Math.abs(Math.floor(b.cx * 0.13 + b.cz * 0.19 + b.id * 1.7)) % palList.length];
    const wallColor = pal.wall, trim = pal.trim, roofColor = pal.roof, doorColor = pal.door, floorColor = pal.floor;
    const floor2Color = pal.floor2 || floorColor;
    const floorDark = shade(floorColor, -0.22);
    const foundationColor = cfg.concreteFloor ? '#85837e' : '#918b80';
    const bb = new IR.GeoBuilder();
    const localCols = [];
    const FL = FLOOR_H;
    const stories = cfg.stories;
    const storyH = cfg.storyH;
    const wallTop = FL + stories * storyH;
    const glass = makeGlassColor();
    const cosR = Math.cos(b.rot), sinR = Math.sin(b.rot);
    const toWorld = (lx, lz) => ({ x: b.cx + lx * cosR + lz * sinR, z: b.cz - lx * sinR + lz * cosR });

    function shade(hex, amt) {
      const c = new T.Color(hex);
      const hsl = { h: 0, s: 0, l: 0 }; c.getHSL(hsl);
      c.setHSL(hsl.h, hsl.s, IR.clamp(hsl.l + amt, 0, 1));
      return '#' + c.getHexString();
    }

    /* -------- collider + support helpers -------- */
    function addLocalCollider(x1, x2, z1, z2, y0, y1) {
      localCols.push({ x1, x2, z1, z2, y0, y1 });
    }
    function addFlatSupportLocal(x1, x2, z1, z2, localY) {
      const p1 = toWorld(x1, z1), p2 = toWorld(x2, z1), p3 = toWorld(x2, z2), p4 = toWorld(x1, z2);
      World.surfaces.push({
        type: 'flat', minX: Math.min(p1.x, p2.x, p3.x, p4.x), maxX: Math.max(p1.x, p2.x, p3.x, p4.x),
        minZ: Math.min(p1.z, p2.z, p3.z, p4.z), maxZ: Math.max(p1.z, p2.z, p3.z, p4.z),
        y: b.baseY + localY, bid: b.id, roof: false
      });
    }
    function addRampSupportLocal(x1, x2, z1, z2, ax, az, ay, bx, bz, by) {
      const p1 = toWorld(x1, z1), p2 = toWorld(x2, z1), p3 = toWorld(x2, z2), p4 = toWorld(x1, z2);
      const A = toWorld(ax, az), B = toWorld(bx, bz);
      World.surfaces.push({
        type: 'ramp', minX: Math.min(p1.x, p2.x, p3.x, p4.x), maxX: Math.max(p1.x, p2.x, p3.x, p4.x),
        minZ: Math.min(p1.z, p2.z, p3.z, p4.z), maxZ: Math.max(p1.z, p2.z, p3.z, p4.z),
        ax: A.x, az: A.z, bx: B.x, bz: B.z, ya: b.baseY + ay, yb: b.baseY + by,
        dx: B.x - A.x, dz: B.z - A.z, len2: Math.max(1e-6, (B.x - A.x) * (B.x - A.x) + (B.z - A.z) * (B.z - A.z)),
        bid: b.id, roof: false
      });
    }

    /* -------- wall helpers -------- */
    function wallX(xCenter, z, width, yBottom, height, color, collide) {
      if (width <= 0.01 || height <= 0.01) return;
      bb.addBox(xCenter, yBottom + height / 2, z, width, height, t, color);
      if (collide !== false) addLocalCollider(xCenter - width / 2, xCenter + width / 2, z - t / 2, z + t / 2, yBottom, yBottom + height);
    }
    function wallZ(x, zCenter, depthLen, yBottom, height, color, collide) {
      if (depthLen <= 0.01 || height <= 0.01) return;
      bb.addBox(x, yBottom + height / 2, zCenter, t, height, depthLen, color);
      if (collide !== false) addLocalCollider(x - t / 2, x + t / 2, zCenter - depthLen / 2, zCenter + depthLen / 2, yBottom, yBottom + height);
    }
    function solidBox(cx, cy, cz, sx, sy, sz, color, opts) {
      bb.addBox(cx, cy, cz, sx, sy, sz, color);
      if (opts && opts.collide) addLocalCollider(cx - sx / 2, cx + sx / 2, cz - sz / 2, cz + sz / 2, cy - sy / 2, cy + sy / 2);
    }
    function furniture(cx, cz, sx, sz, h, color, opts) {
      opts = opts || {};
      const y0 = opts.y0 !== undefined ? opts.y0 : FL;
      bb.addBox(cx, y0 + h / 2, cz, sx, h, sz, color, opts.ry || 0);
      if (opts.collide !== false) addLocalCollider(cx - sx / 2, cx + sx / 2, cz - sz / 2, cz + sz / 2, y0, y0 + h);
      return y0 + h;
    }

    /* -------- floor / foundation -------- */
    bb.addBox(0, FL - 0.24, 0, w + 0.55, 0.42, d + 0.55, foundationColor);
    // interior floor overlay (top exactly at FL)
    bb.addBox(0, FL - 0.02, 0, w - 0.46, 0.045, d - 0.46, floorColor);
    if (cfg.concreteFloor) {
      for (let i = 1; i <= 3; i++) bb.addBox(0, FL + 0.004, -d / 2 + (d * i) / 4, w - 0.62, 0.008, 0.035, floorDark);
    } else {
      for (let i = 1; i <= 6; i++) bb.addBox(0, FL + 0.004, -d / 2 + (d * i) / 7, w - 0.62, 0.008, 0.03, floorDark);
    }

    /* -------- walls with door -------- */
    const doorX = cfg.doorX || 0, doorW = cfg.doorW, doorH = cfg.doorH;
    const doorL = doorX - doorW / 2, doorR = doorX + doorW / 2;
    const zF = d / 2 - t / 2, zB = -d / 2 + t / 2;
    const xL = -w / 2 + t / 2, xR = w / 2 - t / 2;
    // front wall segments
    const wLeft = doorL - (-w / 2);
    const wRight = w / 2 - doorR;
    wallX((-w / 2 + doorL) / 2, zF, wLeft, FL, wallTop - FL, wallColor);
    wallX((doorR + w / 2) / 2, zF, wRight, FL, wallTop - FL, wallColor);
    const lintelH = wallTop - (FL + doorH);
    if (lintelH > 0.05) wallX(doorX, zF, doorW, FL + doorH, lintelH, wallColor);
    // back & side walls
    wallX(0, zB, w, FL, wallTop - FL, wallColor);
    wallZ(xL, 0, d - 2 * t, FL, wallTop - FL, wallColor);
    wallZ(xR, 0, d - 2 * t, FL, wallTop - FL, wallColor);

    // interior partition for regular houses (leaves rooms cozy, keeps center open)
    if (b.type === 'house') {
      // short stub wall near the back-right creates a nook; door gap on its left
      const px = 1.55, zStart = -d / 2 + t, zEnd = -0.65;
      wallZ(px, (zStart + zEnd) / 2, zEnd - zStart, FL, storyH, shade(wallColor, -0.05));
    }

    // corner posts
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
      bb.addBox(sx * (w / 2 - 0.055), (FL + wallTop) / 2, sz * (d / 2 - 0.055), 0.2, wallTop - FL + 0.08, 0.2, trim);
    }
    // 2-story band
    if (stories > 1) {
      const bandY = FL + storyH;
      bb.addBox(0, bandY, d / 2 + 0.015, w + 0.09, 0.16, 0.07, trim);
      bb.addBox(0, bandY, -d / 2 - 0.015, w + 0.09, 0.16, 0.07, trim);
      bb.addBox(w / 2 + 0.015, bandY, 0, 0.07, 0.16, d + 0.09, trim);
      bb.addBox(-w / 2 - 0.015, bandY, 0, 0.07, 0.16, d + 0.09, trim);
    }
    // base skirting (exterior)
    if (b.type !== 'shed') {
      const baseC = shade(foundationColor, -0.12);
      bb.addBox(0, FL + 0.08, d / 2 + 0.02, w + 0.08, 0.18, 0.07, baseC);
      bb.addBox(0, FL + 0.08, -d / 2 - 0.02, w + 0.08, 0.18, 0.07, baseC);
      bb.addBox(w / 2 + 0.02, FL + 0.08, 0, 0.07, 0.18, d + 0.08, baseC);
      bb.addBox(-w / 2 - 0.02, FL + 0.08, 0, 0.07, 0.18, d + 0.08, baseC);
    }

    // corrugated ribs for warehouse
    if (b.type === 'warehouse') {
      const ribC = pal.rib || shade(wallColor, -0.1);
      const ribH = wallTop - FL - 0.25;
      for (let x = -w / 2 + 0.72; x <= w / 2 - 0.7; x += 0.95) {
        if (Math.abs(x - doorX) > doorW / 2 + 0.18) bb.addBox(x, FL + ribH / 2 + 0.12, d / 2 + 0.012, 0.075, ribH, 0.05, ribC);
        bb.addBox(x, FL + ribH / 2 + 0.12, -d / 2 - 0.012, 0.075, ribH, 0.05, ribC);
      }
      for (let z = -d / 2 + 0.72; z <= d / 2 - 0.7; z += 0.95) {
        bb.addBox(w / 2 + 0.012, FL + ribH / 2 + 0.12, z, 0.05, ribH, 0.075, ribC);
        bb.addBox(-w / 2 - 0.012, FL + ribH / 2 + 0.12, z, 0.05, ribH, 0.075, ribC);
      }
    }

    // porch + threshold
    const porchDepth = b.type === 'warehouse' || b.type === 'barn' ? 1.4 : 1.25;
    const porchW = doorW + 1.25;
    bb.addBox(doorX, 0.07, d / 2 + porchDepth / 2 + 0.12, porchW, 0.15, porchDepth + 0.3, foundationColor);
    addFlatSupportLocal(doorX - porchW / 2, doorX + porchW / 2, d / 2 + 0.02, d / 2 + porchDepth + 0.18, 0.145);
    bb.addBox(doorX, FL - 0.025, d / 2 - t / 2, doorW - 0.05, 0.045, t + 0.08, shade(floorColor, -0.15));
    // door frame
    bb.addBox(doorL - 0.07, FL + doorH / 2, zF, 0.16, doorH + 0.1, t + 0.16, trim);
    bb.addBox(doorR + 0.07, FL + doorH / 2, zF, 0.16, doorH + 0.1, t + 0.16, trim);
    bb.addBox(doorX, FL + doorH + 0.06, zF, doorW + 0.3, 0.16, t + 0.16, trim);
    // open door leaf folded against exterior wall
    bb.addBox(doorR + 0.53, FL + (doorH - 0.1) / 2, d / 2 + 0.055, 0.94, doorH - 0.1, 0.065, doorColor);
    bb.addBox(doorR + 0.16, FL + doorH * 0.48, d / 2 + 0.1, 0.07, 0.14, 0.05, '#d8c07a');

    /* -------- windows -------- */
    function addWindow(wall, off, yCenter, fw, fh) {
      if (wall === 'front' || wall === 'back') {
        const x = off;
        if (Math.abs(x) + fw / 2 > w / 2 - 0.33) return;
        if (wall === 'front' && yCenter < FL + storyH && Math.abs(x - doorX) < doorW / 2 + fw / 2 + 0.12) return;
        const z = wall === 'front' ? zF : zB;
        bb.addBox(x, yCenter, z, fw + 0.24, fh + 0.24, t + 0.11, trim);
        bb.addBox(x, yCenter, z, fw, fh, t + 0.15, glass);
        bb.addBox(x, yCenter, z, 0.065, fh, t + 0.18, trim);
        bb.addBox(x, yCenter, z, fw, 0.065, t + 0.18, trim);
        // sill
        bb.addBox(x, yCenter - fh / 2 - 0.16, wall === 'front' ? d / 2 + 0.07 : -d / 2 - 0.07, fw + 0.4, 0.1, 0.22, trim);
      } else {
        const z = off;
        if (Math.abs(z) + fw / 2 > d / 2 - 0.33) return;
        const x = wall === 'left' ? xL : xR;
        bb.addBox(x, yCenter, z, t + 0.11, fh + 0.24, fw + 0.24, trim);
        bb.addBox(x, yCenter, z, t + 0.15, fh, fw, glass);
        bb.addBox(x, yCenter, z, t + 0.18, fh, 0.065, trim);
        bb.addBox(x, yCenter, z, t + 0.18, 0.065, fw, trim);
        bb.addBox(wall === 'left' ? -w / 2 - 0.07 : w / 2 + 0.07, yCenter - fh / 2 - 0.16, z, 0.22, 0.1, fw + 0.4, trim);
      }
    }
    for (let s = 0; s < stories; s++) {
      for (const win of cfg.windows) {
        let fw = 1.35, fh = 1.25;
        if (cfg.storefront && win.wall === 'front' && s === 0) { fw = 2.45; fh = 1.95; }
        if ((b.type === 'warehouse' || b.type === 'barn') && s === 0) { fw = 1.8; fh = 1.15; }
        let yc = FL + s * storyH + 1.66;
        if (cfg.highWindows && s === 0) yc = FL + 3.55;
        if (b.type === 'barn' && win.wall === 'front') yc = FL + 2.35;
        let off = win.wall === 'front' || win.wall === 'back' ? win.off * w : win.off * d;
        addWindow(win.wall, off, yc, fw, fh);
      }
    }

    // shop awning
    if (cfg.storefront) {
      const aw = pal.awning || '#b5473a';
      const zAw = d / 2 + 0.55;
      // striped awning panels
      const n = 7, span = 7.8, sw = span / n;
      for (let i = 0; i < n; i++) {
        bb.addBox(-span / 2 + sw * (i + 0.5), FL + 2.86, zAw, sw, 0.1, 1.15, i % 2 === 0 ? aw : trim, 0, 0.16, 0);
      }
      bb.addBox(0, FL + 2.66, zAw + 0.57, span, 0.26, 0.06, aw);
    }
    // apartment balconies
    if (b.type === 'apartment') {
      const by = FL + storyH - 0.12;
      const bz = d / 2 + 0.5;
      for (const bx of [-w * 0.27, w * 0.27]) {
        bb.addBox(bx, by, bz, 2.8, 0.16, 1.0, '#9a9690');
        bb.addBox(bx, by + 0.48, bz + 0.47, 2.8, 0.9, 0.08, '#5d6f7a');
        bb.addBox(bx - 1.37, by + 0.48, bz, 0.08, 0.9, 1.0, '#5d6f7a');
        bb.addBox(bx + 1.37, by + 0.48, bz, 0.08, 0.9, 1.0, '#5d6f7a');
      }
    }

    /* -------- ground floor support -------- */
    const inX1 = -w / 2 + t, inX2 = w / 2 - t, inZ1 = -d / 2 + t, inZ2 = d / 2 - t;
    addFlatSupportLocal(inX1, inX2, inZ1, inZ2, FL);

    /* -------- second floor + stairs -------- */
    let F2 = FL + storyH;
    let stairRect = null;
    if (cfg.stairs) {
      const sw = 1.9, runTotal = 3.9, rise = storyH;
      const xRin = w / 2 - t, xLin = xRin - sw;
      const zFront = d / 2 - 0.9, zBack = zFront - runTotal;
      stairRect = { xL: xLin, xR: xRin, zB: zBack, zF: zFront };
      const steps = 12, run = runTotal / steps, sr = rise / steps;
      const stepC = shade(floor2Color, -0.05);
      for (let i = 0; i < steps; i++) {
        const zc = zFront - (i + 0.5) * run;
        const top = FL + (i + 1) * sr;
        bb.addBox((xLin + xRin) / 2, top - 0.045, zc, sw - 0.06, 0.09, run + 0.015, stepC);
      }
      // sloped stringer
      const slopeAng = Math.atan2(rise, runTotal);
      const strLen = Math.hypot(runTotal, rise);
      bb.addBox((xLin + xRin) / 2, FL + rise / 2 - 0.09, (zFront + zBack) / 2, sw - 0.12, 0.12, strLen, shade(stepC, -0.16), 0, slopeAng, 0);
      // handrail
      bb.addBox(xLin - 0.03, FL + rise / 2 + 0.48, (zFront + zBack) / 2, 0.06, 0.08, strLen, trim, 0, slopeAng, 0);
      for (let j = 0; j <= 4; j++) {
        const p = j / 4;
        bb.addBox(xLin - 0.03, FL + p * rise + 0.25, zFront - p * runTotal, 0.055, 0.62, 0.055, trim);
      }
      // walkable ramp
      addRampSupportLocal(xLin, xRin, zBack, zFront, (xLin + xRin) / 2, zFront, FL, (xLin + xRin) / 2, zBack, F2);
      // floor 2 slabs (leave stairwell open)
      const slabC = floor2Color;
      const slabLeftW = xLin - inX1;
      bb.addBox((inX1 + xLin) / 2, F2 - 0.11, 0, slabLeftW, 0.22, d - 2 * t, slabC);
      if (inZ2 - zFront > 0.05) bb.addBox((xLin + xRin) / 2, F2 - 0.11, (zFront + inZ2) / 2, sw, 0.22, inZ2 - zFront, slabC);
      if (zBack - inZ1 > 0.05) bb.addBox((xLin + xRin) / 2, F2 - 0.11, (inZ1 + zBack) / 2, sw, 0.22, zBack - inZ1, slabC);
      // trim strips around stair opening
      bb.addBox(xLin, F2 + 0.005, (inZ1 + inZ2) / 2, 0.08, 0.035, d - 2 * t, shade(slabC, -0.25));
      bb.addBox((xLin + xRin) / 2, F2 + 0.005, zBack, sw, 0.035, 0.08, shade(slabC, -0.25));
      bb.addBox((xLin + xRin) / 2, F2 + 0.005, zFront, sw, 0.035, 0.08, shade(slabC, -0.25));
      // supports
      addFlatSupportLocal(inX1, xLin, inZ1, inZ2, F2);
      if (zBack - inZ1 > 0.1) addFlatSupportLocal(xLin, xRin, inZ1, zBack, F2);
      if (inZ2 - zFront > 0.1) addFlatSupportLocal(xLin, xRin, zFront, inZ2, F2);
      // plank seams on floor 2 (visual lines on left slab)
      for (let i = 1; i <= 3; i++) bb.addBox((inX1 + xLin) / 2, F2 + 0.006, inZ1 + ((d - 2 * t) * i) / 4, slabLeftW - 0.1, 0.012, 0.03, shade(slabC, -0.16));
    }

    /* -------- roof -------- */
    const oh = 0.5;
    if (cfg.roof === 'gable') {
      const roofH = cfg.roofH, halfD = d / 2 + oh, slopeLen = Math.hypot(halfD, roofH), ang = Math.atan2(roofH, halfD);
      const roofTrim = shade(roofColor, -0.18);
      // roof panels
      bb.addBox(0, wallTop + roofH / 2 + 0.02, halfD / 2, w + 2 * oh, 0.16, slopeLen + 0.12, roofColor, 0, ang, 0);
      bb.addBox(0, wallTop + roofH / 2 + 0.02, -halfD / 2, w + 2 * oh, 0.16, slopeLen + 0.12, roofColor, 0, -ang, 0);
      bb.addBox(0, wallTop + roofH + 0.135, 0, w + 2 * oh + 0.12, 0.12, 0.36, roofTrim);
      // eave trims
      bb.addBox(0, wallTop + 0.01, halfD, w + 2 * oh + 0.06, 0.16, 0.16, roofTrim);
      bb.addBox(0, wallTop + 0.01, -halfD, w + 2 * oh + 0.06, 0.16, 0.16, roofTrim);
      // gable end triangles
      const gableC = shade(wallColor, -0.06);
      for (const sx of [-1, 1]) {
        const xx = sx * (w / 2 + 0.015);
        bb.addTri(new T.Vector3(xx, wallTop - 0.02, -d / 2), new T.Vector3(xx, wallTop - 0.02, d / 2), new T.Vector3(xx, wallTop + roofH, 0), gableC, true);
      }
      // vertical gable trim on ends
      for (const sx of [-1, 1]) {
        bb.addBox(sx * (w / 2 + 0.06), wallTop - 0.25, 0, 0.1, 0.5, 0.1, trim);
      }
      // roof ribs for metal roofs (purely visual, sitting just proud of the panel)
      if (cfg.roofMat === 'metal') {
        const ribC = shade(roofColor, 0.12);
        for (let x = -w / 2 + 0.6; x <= w / 2 - 0.5; x += 1.55) {
          for (const s of [1, -1]) {
            const zc = s * halfD * 0.5, yc = wallTop + roofH * 0.5 + 0.11;
            const ry = s * (Math.PI / 2 - 0);
            bb.addBox(x, yc + 0.005, zc, 0.07, 0.05, slopeLen, ribC, 0, s * ang, 0);
          }
        }
      }
      const lowY = wallTop + 0.07, highY = wallTop + roofH + 0.11;
      // roof walk surfaces (two slopes)
      addRampSupportLocal(-w / 2 - oh, w / 2 + oh, 0, halfD, 0, halfD, lowY, 0, 0, highY);
      addRampSupportLocal(-w / 2 - oh, w / 2 + oh, -halfD, 0, 0, -halfD, lowY, 0, 0, highY);
    } else {
      // flat roof with parapet
      const roofTop = wallTop + 0.23;
      bb.addBox(0, wallTop + 0.1, 0, w + 0.7, 0.26, d + 0.7, roofColor);
      const parC = shade(roofColor, -0.09);
      const py = wallTop + 0.38, ph = 0.56, pt = 0.24, po = 0.23;
      bb.addBox(0, py, d / 2 + po, w + 0.7 + pt, ph, pt, parC);
      bb.addBox(0, py, -d / 2 - po, w + 0.7 + pt, ph, pt, parC);
      bb.addBox(w / 2 + po, py, 0, pt, ph, d + 0.7, parC);
      bb.addBox(-w / 2 - po, py, 0, pt, ph, d + 0.7, parC);
      // parapet cap
      bb.addBox(0, py + ph / 2 + 0.035, d / 2 + po, w + 0.74 + pt, 0.07, pt + 0.08, trim);
      bb.addBox(0, py + ph / 2 + 0.035, -d / 2 - po, w + 0.74 + pt, 0.07, pt + 0.08, trim);
      bb.addBox(w / 2 + po, py + ph / 2 + 0.035, 0, pt + 0.08, 0.07, d + 0.74, trim);
      bb.addBox(-w / 2 - po, py + ph / 2 + 0.035, 0, pt + 0.08, 0.07, d + 0.74, trim);
      // rooftop machinery / vents
      if (b.type === 'shop' || b.type === 'apartment') {
        const acX = w * 0.22, acZ = -d * 0.18;
        bb.addBox(acX, roofTop + 0.36, acZ, 1.7, 0.72, 1.05, '#bfc5c8');
        bb.addBox(acX, roofTop + 0.75, acZ, 1.5, 0.08, 0.9, '#8e969a');
        bb.addBox(acX - 0.45, roofTop + 0.36, acZ + 0.53, 0.7, 0.48, 0.06, '#6d767b');
        bb.addCylinder(-w * 0.25, roofTop + 0.25, d * 0.15, 0.22, 0.25, 0.5, '#8c9498', 8);
      }
      addFlatSupportLocal(-w / 2 - 0.16, w / 2 + 0.16, -d / 2 - 0.16, d / 2 + 0.16, roofTop);
    }

    /* -------- furniture, loot & interior detailing per type -------- */
    const C = {
      crate: '#8b6a45', crateD: '#6f5437', crateL: '#a18058', shelf: '#6d5b49', shelfD: '#564738',
      table: '#987750', bed: '#7e8a99', blanket: '#a9513f', hay: '#c7ab55', hayD: '#aa8f3f',
      counter: '#7b6a5a', counterTop: '#a8947b', sofa: '#5b6e79', fridge: '#c6ced0', metal: '#8a9499',
      woodD: '#5f4834', wood: '#8a6844'
    };
    const plus = (lx, lz, localY, chance, topY) => {
      const p = toWorld(lx, lz);
      World.lootSpots.push({
        x: p.x, y: b.baseY + (localY !== undefined ? localY : FL + 0.045), z: p.z, lx, lz,
        bid: b.id, buildingType: b.type, townId: b.townId, townName: b.townName,
        boost: b.lootBoost, chance: chance || 0.7, rot: Math.random() * Math.PI * 2
      });
    };
    const addCrateStack = (lx, lz, sx, sz, h, topLoot, xoff) => {
      bb.addBox(lx, FL + h / 2, lz, sx, h, sz, C.crate);
      bb.addBox(lx, FL + h / 2, lz, sx + 0.04, 0.1, sz + 0.04, C.crateD);
      bb.addBox(lx, FL + h + 0.035, lz, sx - 0.06, 0.06, sz - 0.06, C.crateL);
      // cross planks on the front face
      bb.addBox(lx, FL + h / 2, lz + sz / 2 + 0.025, 0.1, h * 0.92, 0.04, C.crateD);
      if (topLoot) {
        const ox = xoff || 0;
        bb.addBox(lx + ox, FL + h + 0.38, lz, sx * 0.62, 0.68, sz * 0.62, C.crate);
        bb.addBox(lx + ox, FL + h + 0.36, lz + sz * 0.31 + 0.03, 0.08, 0.62, 0.035, C.crateD);
        addLocalCollider(lx - sx / 2, lx + sx / 2, lz - sz / 2, lz + sz / 2, FL, FL + h + 0.72);
        plus(lx + ox, lz, FL + h + 0.75, 0.45);
      } else {
        addLocalCollider(lx - sx / 2, lx + sx / 2, lz - sz / 2, lz + sz / 2, FL, FL + h);
      }
    };
    const addShelf = (lx, lz, sx, sz, h, y0) => {
      y0 = y0 === undefined ? FL : y0;
      const body = new T.Color(C.shelf).getHexString();
      bb.addBox(lx, y0 + h / 2, lz, sx, h, sz, C.shelf);
      // horizontal shelf boards protruding slightly
      const boards = Math.max(2, Math.round(h / 0.55));
      for (let i = 1; i < boards; i++) {
        bb.addBox(lx, y0 + (h * i) / boards, lz + (sz > sx ? 0 : sz / 2 + 0.02), sx + (sz > sx ? 0.04 : 0), 0.055, sz > sx ? sz + 0.04 : 0.04, C.shelfD);
      }
      addLocalCollider(lx - sx / 2, lx + sx / 2, lz - sz / 2, lz + sz / 2, y0, y0 + h);
    };
    const addBed = (lx, lz, sx, sz, y0) => {
      y0 = y0 === undefined ? FL : y0;
      bb.addBox(lx, y0 + 0.25, lz, sx, 0.5, sz, C.bed);
      bb.addBox(lx, y0 + 0.56, lz + sz * 0.12, sx - 0.08, 0.09, sz * 0.7, C.blanket);
      bb.addBox(lx, y0 + 0.6, lz - sz * 0.33, sx - 0.2, 0.14, sz * 0.22, '#e7e4da');
      addLocalCollider(lx - sx / 2, lx + sx / 2, lz - sz / 2, lz + sz / 2, y0, y0 + 0.62);
    };
    const addTable = (lx, lz, sx, sz, h, y0, color) => {
      y0 = y0 === undefined ? FL : y0;
      h = h || 0.76;
      bb.addBox(lx, y0 + h - 0.045, lz, sx, 0.09, sz, color || C.table);
      bb.addBox(lx, y0 + 0.05, lz, sx - 0.16, 0.1, sz - 0.16, color || C.table);
      const lx1 = lx - sx / 2 + 0.1, lx2 = lx + sx / 2 - 0.1, lz1 = lz - sz / 2 + 0.1, lz2 = lz + sz / 2 - 0.1;
      for (const px of [lx1, lx2]) for (const pz of [lz1, lz2]) bb.addBox(px, y0 + h / 2, pz, 0.09, h, 0.09, color || C.table);
      addLocalCollider(lx - sx / 2, lx + sx / 2, lz - sz / 2, lz + sz / 2, y0, y0 + h);
    };
    const addSofa = (lx, lz, sx, sz, y0) => {
      y0 = y0 === undefined ? FL : y0;
      bb.addBox(lx, y0 + 0.24, lz, sx, 0.48, sz, C.sofa);
      // backrest on the outer edge (toward negative x for left-wall sofas)
      bb.addBox(lx - sx / 2 + 0.12, y0 + 0.55, lz, 0.24, 0.62, sz, shade(C.sofa, -0.08));
      bb.addBox(lx, y0 + 0.56, lz - sz / 2 + 0.12, sx, 0.38, 0.22, shade(C.sofa, -0.08));
      bb.addBox(lx, y0 + 0.56, lz + sz / 2 - 0.12, sx, 0.38, 0.22, shade(C.sofa, -0.08));
      addLocalCollider(lx - sx / 2, lx + sx / 2, lz - sz / 2, lz + sz / 2, y0, y0 + 0.86);
    };

    if (b.type === 'shed') {
      addShelf(-1.25, -1.48, 1.35, 0.3, 1.55);
      addCrateStack(1.48, -1.25, 0.86, 0.86, 0.7, false);
      plus(-1.45, -0.65, FL + 0.045, 0.72);
      plus(0.96, 0.55, FL + 0.045, 0.64);
      plus(1.48, -1.25, FL + 0.75, 0.52);
    } else if (b.type === 'house') {
      addCrateStack(-3.45, -2.28, 1.02, 1.02, 0.72, true);
      addShelf(-1.30, -2.95, 1.85, 0.32, 1.75);
      addTable(3.18, 0.20, 1.25, 1.65, 0.78, FL);
      addBed(-3.25, 1.5, 1.35, 2.1);
      // small rug / sideboard
      bb.addBox(-1.35, FL + 0.016, 1.0, 2.2, 0.02, 1.45, '#8a5f4a');
      bb.addBox(-1.35, FL + 0.02, 1.0, 2.0, 0.022, 1.25, '#a37a61');
      plus(-2.65, -0.8, FL + 0.045, 0.76);
      plus(-1.30, -2.22, FL + 0.045, 0.78);
      plus(0.72, -2.25, FL + 0.045, 0.74);
      plus(1.80, 1.55, FL + 0.045, 0.72);
      plus(-1.7, 1.95, FL + 0.045, 0.68);
      plus(3.18, 0.20, FL + 0.82, 0.5);
    } else if (b.type === 'house2') {
      // ground floor
      addCrateStack(-3.62, -2.62, 0.96, 0.96, 0.72, true);
      addShelf(-1.3, -3.44, 1.8, 0.3, 1.75);
      furniture(-3.9, 2.68, 0.74, 1.25, 0.86, C.shelfD);
      bb.addBox(-3.9, FL + 0.98, 2.68, 0.9, 0.06, 1.4, C.counterTop, 0, 0, 0);
      plus(-2.5, -1.55, FL + 0.045, 0.76);
      plus(-1.05, -2.55, FL + 0.045, 0.76);
      plus(0.6, -2.72, FL + 0.045, 0.72);
      plus(1.05, 0.95, FL + 0.045, 0.68);
      // upper floor
      const gY = F2;
      addBed(-3.45, -2.35, 1.4, 2.1, gY);
      addShelf(0.2, -3.44, 1.7, 0.3, 1.55, gY);
      // upper crate (custom y0)
      const ucx = 3.45, ucz = -2.85, uh = 0.72;
      bb.addBox(ucx, gY + uh / 2, ucz, 0.86, uh, 0.86, C.crate);
      bb.addBox(ucx, gY + uh + 0.03, ucz, 0.8, 0.055, 0.8, C.crateL);
      addLocalCollider(ucx - 0.43, ucx + 0.43, ucz - 0.43, ucz + 0.43, gY, gY + uh);
      plus(-2.35, -0.85, gY + 0.045, 0.72);
      plus(-0.65, -2.6, gY + 0.045, 0.74);
      plus(1.55, -2.55, gY + 0.045, 0.72);
      plus(-2.95, 1.65, gY + 0.045, 0.7);
      plus(3.45, -1.75, gY + 0.045, 0.66);
      plus(3.45, -2.85, gY + 0.75, 0.5);
    } else if (b.type === 'shop') {
      // checkout counter
      bb.addBox(-2.9, FL + 0.525, -2.55, 3.0, 1.05, 0.95, C.counter);
      bb.addBox(-2.9, FL + 1.075, -2.55, 3.15, 0.08, 1.1, C.counterTop);
      addLocalCollider(-4.4, -1.4, -3.025, -2.075, FL, FL + 1.12);
      // register
      bb.addBox(-3.75, FL + 1.28, -2.56, 0.42, 0.34, 0.38, '#4e5a62');
      bb.addBox(-3.75, FL + 1.46, -2.4, 0.34, 0.05, 0.2, '#9dc0cf');
      addShelf(2.55, -3.5, 2.75, 0.3, 2.0);
      // fridge / display cooler
      bb.addBox(4.08, FL + 1.0, 0.95, 1.12, 2.0, 1.9, C.fridge);
      bb.addBox(4.08, FL + 1.15, 1.5, 1.16, 1.25, 0.08, '#6e8b99');
      bb.addBox(4.08, FL + 1.15, 0.42, 1.16, 1.25, 0.08, '#6e8b99');
      bb.addBox(4.72, FL + 1.12, 0.58, 0.07, 0.7, 0.07, '#dcdfe0');
      bb.addBox(4.72, FL + 1.12, 1.36, 0.07, 0.7, 0.07, '#dcdfe0');
      addLocalCollider(3.52, 4.64, 0.0, 1.9, FL, FL + 2.0);
      // display table
      addTable(-3.85, 2.45, 1.05, 1.45, 0.86, FL, C.counterTop);
      plus(-3.75, -1.55, FL + 0.045, 0.74);
      plus(-1.75, -1.45, FL + 0.045, 0.76);
      plus(0.05, -1.9, FL + 0.045, 0.72);
      plus(1.45, -2.5, FL + 0.045, 0.72);
      plus(2.9, 1.6, FL + 0.045, 0.7);
      plus(-2.2, 2.15, FL + 0.045, 0.66);
      plus(-2.9, -2.55, FL + 1.16, 0.55);
      plus(-3.85, 2.45, FL + 0.9, 0.5);
    } else if (b.type === 'warehouse') {
      addShelf(-6.76, -1.15, 0.5, 5.5, 3.4);
      // shelves visual inner
      bb.addBox(-6.44, FL + 1.2, -1.15, 0.16, 0.07, 5.4, C.shelfD);
      bb.addBox(-6.44, FL + 2.35, -1.15, 0.16, 0.07, 5.4, C.shelfD);
      // crate stacks
      addCrateStack(-5.95, -3.9, 1.7, 1.5, 1.15, true);
      addCrateStack(5.85, -4.0, 1.8, 1.5, 1.08, true, 0.1);
      addCrateStack(6.28, 0.45, 1.35, 1.45, 0.95, false);
      // pallet stack
      bb.addBox(-4.4, FL + 0.16, 2.7, 1.65, 0.16, 1.4, C.woodD);
      bb.addBox(-4.4, FL + 0.26, 2.7, 1.55, 0.08, 1.3, C.crateL);
      bb.addBox(-4.7, FL + 0.58, 2.75, 0.72, 0.58, 0.95, C.crate);
      bb.addBox(-4.05, FL + 0.52, 2.6, 0.66, 0.46, 0.85, C.crateD);
      addLocalCollider(-5.22, -3.58, 2.0, 3.4, FL, FL + 0.9);
      // barrels right wall
      bb.addCylinder(6.85, FL + 0.58, 3.6, 0.38, 0.38, 1.16, '#59656e', 10);
      bb.addCylinder(6.82, FL + 0.58, 2.75, 0.35, 0.35, 1.1, '#7a5342', 10);
      addLocalCollider(6.38, 7.24, 2.32, 4.05, FL, FL + 1.15);
      // ceiling lamps
      for (const lx of [-3, 3]) { bb.addBox(lx, wallTop - 0.35, 0, 2.2, 0.12, 0.32, '#e8e1c7'); }
      plus(-5.5, -2.55, FL + 0.045, 0.78);
      plus(-3.1, -3.85, FL + 0.045, 0.74);
      plus(0.9, -3.6, FL + 0.045, 0.72);
      plus(3.8, -2.55, FL + 0.045, 0.74);
      plus(3.6, 1.6, FL + 0.045, 0.72);
      plus(-4.5, 0.55, FL + 0.045, 0.7);
      plus(-2.8, 2.75, FL + 0.045, 0.66);
      plus(-4.4, 2.7, FL + 0.94, 0.5);
    } else if (b.type === 'barn') {
      // hay bale stacks
      const hayStack = (lx, lz, sx, sz, h, top) => {
        bb.addBox(lx, FL + h / 2, lz, sx, h, sz, C.hay);
        for (let i = -1; i <= 1; i++) bb.addBox(lx + i * sx * 0.28, FL + h / 2, lz + sz / 2 + 0.012, 0.05, h * 0.94, 0.04, C.hayD);
        addLocalCollider(lx - sx / 2, lx + sx / 2, lz - sz / 2, lz + sz / 2, FL, FL + h + (top ? 0.52 : 0));
        if (top) {
          bb.addBox(lx, FL + h + 0.27, lz, sx * 0.82, 0.52, sz * 0.8, C.hayD);
          for (let i = -1; i <= 1; i++) bb.addBox(lx + i * sx * 0.23, FL + h + 0.27, lz + sz * 0.4 + 0.012, 0.045, 0.5, 0.04, C.hay);
        }
      };
      hayStack(-4.55, -3.35, 1.75, 1.25, 1.14, true);
      hayStack(4.45, -3.4, 1.5, 1.2, 1.08, true);
      addCrateStack(-4.85, 1.2, 1.15, 1.15, 0.9, false);
      addCrateStack(4.75, 1.7, 1.3, 1.15, 0.85, false);
      // loft beam overhead (visual)
      bb.addBox(0, wallTop - 1.5, -d / 2 + 0.55, w - 0.9, 0.18, 0.24, C.woodD);
      bb.addBox(0, wallTop - 0.75, 0, w - 1.2, 0.12, 0.18, C.woodD);
      plus(-3.0, -3.45, FL + 0.045, 0.74);
      plus(-1.2, -3.55, FL + 0.045, 0.74);
      plus(1.2, -2.5, FL + 0.045, 0.72);
      plus(3.2, -1.5, FL + 0.045, 0.7);
      plus(-2.8, 0.0, FL + 0.045, 0.7);
      plus(1.0, 1.8, FL + 0.045, 0.68);
      plus(-4.55, -3.35, FL + 1.7, 0.52);
      plus(-4.85, 1.2, FL + 0.94, 0.48);
    } else if (b.type === 'apartment') {
      // ground floor
      addSofa(-4.42, -3.0, 1.25, 2.3);
      addTable(-2.0, -1.4, 1.5, 1.0, 0.72, FL);
      addShelf(1.25, -3.82, 2.0, 0.3, 1.75);
      bb.addBox(-4.62, FL + 0.48, 1.9, 1.2, 0.96, 2.3, C.counter);
      bb.addBox(-4.62, FL + 0.99, 1.9, 1.3, 0.07, 2.4, C.counterTop);
      bb.addBox(-4.05, FL + 1.25, 2.4, 0.06, 0.42, 0.5, '#aab6be');
      addLocalCollider(-5.27, -3.97, 0.75, 3.05, FL, FL + 1.03);
      plus(-2.75, -3.3, FL + 0.045, 0.7);
      plus(-0.1, -3.2, FL + 0.045, 0.7);
      plus(1.65, -2.5, FL + 0.045, 0.72);
      plus(2.7, 0.2, FL + 0.045, 0.7);
      plus(-1.8, 1.35, FL + 0.045, 0.68);
      plus(-2.9, 3.0, FL + 0.045, 0.65);
      // upper floor
      const gY = F2;
      addBed(-4.22, -2.9, 1.4, 2.1, gY);
      addShelf(0.8, -3.82, 1.9, 0.3, 1.8, gY);
      addTable(2.5, 1.8, 1.05, 1.55, 0.75, gY);
      const ucx = 4.72, ucz = -3.25, uh = 0.72;
      bb.addBox(ucx, gY + uh / 2, ucz, 0.9, uh, 0.9, C.crate);
      bb.addBox(ucx, gY + uh + 0.03, ucz, 0.84, 0.055, 0.84, C.crateL);
      addLocalCollider(ucx - 0.45, ucx + 0.45, ucz - 0.45, ucz + 0.45, gY, gY + uh);
      plus(-2.0, -3.3, gY + 0.045, 0.72);
      plus(-2.7, -1.1, gY + 0.045, 0.7);
      plus(0.9, -2.5, gY + 0.045, 0.72);
      plus(1.2, 1.0, gY + 0.045, 0.7);
      plus(4.25, -1.6, gY + 0.045, 0.72);
      plus(4.72, -3.25, gY + 0.75, 0.52);
    }

    /* -------- finalize building mesh -------- */
    const mesh = bb.build(IR.materials.vertex);
    mesh.position.set(b.cx, b.baseY, b.cz);
    mesh.rotation.y = b.rot;
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    mesh.name = 'building_' + b.type + '_' + b.id;
    scene.add(mesh);
    b.mesh = mesh;

    // convert local colliders to world AABBs
    for (const c of localCols) {
      const corners = [toWorld(c.x1, c.z1), toWorld(c.x2, c.z1), toWorld(c.x2, c.z2), toWorld(c.x1, c.z2)];
      let minX = Infinity, maxX = -Infinity, minZ = Infinity, maxZ = -Infinity;
      for (const p of corners) { if (p.x < minX) minX = p.x; if (p.x > maxX) maxX = p.x; if (p.z < minZ) minZ = p.z; if (p.z > maxZ) maxZ = p.z; }
      World.colliders.push({
        minX: minX - 0.02, maxX: maxX + 0.02, minZ: minZ - 0.02, maxZ: maxZ + 0.02,
        minY: b.baseY + c.y0, maxY: b.baseY + c.y1, bid: b.id, townId: b.townId
      });
    }
  }

  World.buildBuildings = function (scene) {
    World.colliders = [];
    World.surfaces = [];
    World.lootSpots = [];
    for (const b of World.buildings) buildOneBuilding(b, scene);
  };

  /* ------------------------------------------------------------------ 6. PROPS: LAMPS, FENCES, TOWN GATES */
  function makeGateTexture(name) {
    const c = document.createElement('canvas'); c.width = 1024; c.height = 112;
    const g = c.getContext('2d');
    const grad = g.createLinearGradient(0, 0, 0, 112);
    grad.addColorStop(0, '#1a2a38'); grad.addColorStop(1, '#0e1a25');
    g.fillStyle = grad; g.fillRect(0, 0, 1024, 112);
    g.strokeStyle = '#f6a821'; g.lineWidth = 5; g.strokeRect(10, 10, 1004, 92);
    g.strokeStyle = 'rgba(255,255,255,.22)'; g.lineWidth = 2; g.strokeRect(22, 22, 980, 68);
    g.fillStyle = '#ffd166';
    g.beginPath(); g.moveTo(54, 56); g.lineTo(76, 42); g.lineTo(98, 56); g.lineTo(76, 70); g.closePath(); g.fill();
    g.beginPath(); g.moveTo(926, 56); g.lineTo(948, 42); g.lineTo(970, 56); g.lineTo(948, 70); g.closePath(); g.fill();
    const text = name.toUpperCase();
    g.font = '800 62px Bahnschrift, "Arial Narrow", Arial, sans-serif';
    g.textAlign = 'center'; g.textBaseline = 'middle';
    g.fillStyle = 'rgba(0,0,0,.55)'; g.fillText(text, 514, 61);
    g.fillStyle = '#ffffff'; g.fillText(text, 512, 59);
    const tex = new T.CanvasTexture(c);
    tex.anisotropy = 8;
    return tex;
  }

  World.buildProps = function (scene) {
    const pb = new IR.GeoBuilder();
    World.gateMeshes = [];

    // lamp posts along town streets
    for (const town of IR.TOWNS) {
      if (!town.street) continue;
      const a = (town.angle || 0) * Math.PI / 180;
      const us = [-62, -38, -14, 14, 38, 62];
      let k = 0;
      for (const u of us) {
        if (town.cross && Math.abs(u) < 18) k++;
        const v = (k % 2 === 0 ? -1 : 1) * 5.55;
        k++;
        const p = streetToWorld(town.x, town.z, a, u, v);
        const gy = IR.heightAt(p.x, p.z);
        pb.addBox(p.x, gy + 0.22, p.z, 0.34, 0.44, 0.34, '#5f6668');
        pb.addCylinder(p.x, gy + 2.45, p.z, 0.07, 0.1, 4.4, '#394247', 7);
        // arm pointing to road (local v direction toward 0)
        const arm = streetToWorld(town.x, town.z, a, u, v - Math.sign(v) * 0.55);
        pb.addBox(arm.x, gy + 4.58, arm.z, 0.7, 0.07, 0.7, '#394247');
        pb.addBox(arm.x, gy + 4.42, arm.z, 0.34, 0.24, 0.34, '#ffe2a0');
        pb.addBox(arm.x, gy + 4.56, arm.z, 0.42, 0.08, 0.42, '#394247');
      }
    }

    // town gates + signs
    for (const town of IR.TOWNS) {
      if (!town.street) continue;
      const a = (town.angle || 0) * Math.PI / 180;
      const gu = -71.2;
      const pc = streetToWorld(town.x, town.z, a, gu, 0);
      const gy = IR.heightAt(pc.x, pc.z);
      for (const side of [-1, 1]) {
        const p = streetToWorld(town.x, town.z, a, gu, side * 4.85);
        const py = IR.heightAt(p.x, p.z);
        pb.addBox(p.x, py + 2.55, p.z, 0.26, 5.1, 0.26, '#5c4531', a);
        pb.addBox(p.x, py + 0.25, p.z, 0.42, 0.5, 0.42, '#7b7a73', a);
        pb.addBox(p.x, py + 4.4, p.z, 0.18, 0.42, 0.75, '#4a3827', a + Math.PI / 2);
      }
      const boardY = gy + 4.75;
      // wooden board backing, thin in local u direction, wide in local v direction
      pb.addBox(pc.x, boardY, pc.z, 0.18, 1.12, 9.9, '#3b2d20', a);
      pb.addBox(pc.x, boardY + 0.58, pc.z, 0.24, 0.12, 10.1, '#c28e39', a);
      pb.addBox(pc.x, boardY - 0.58, pc.z, 0.24, 0.12, 10.1, '#c28e39', a);
      for (const side of [-1, 1]) {
        const lp = streetToWorld(town.x, town.z, a, gu, side * 5.15);
        pb.addBox(lp.x, boardY + 0.58, lp.z, 0.3, 0.3, 0.3, '#ffcf6e', a);
      }
      // sign planes (one readable face for each direction of travel, just proud of the wooden board)
      const tex = makeGateTexture(town.name);
      const mat = new T.MeshBasicMaterial({ map: tex, side: T.FrontSide });
      const geo = new T.PlaneGeometry(9.5, 0.98);
      const signOut = new T.Mesh(geo, mat);
      signOut.position.set(pc.x - Math.cos(a) * 0.115, boardY, pc.z + Math.sin(a) * 0.115);
      signOut.rotation.y = a - Math.PI / 2;
      scene.add(signOut);
      const signIn = new T.Mesh(geo, mat);
      signIn.position.set(pc.x + Math.cos(a) * 0.115, boardY, pc.z - Math.sin(a) * 0.115);
      signIn.rotation.y = a + Math.PI / 2;
      scene.add(signIn);
      World.gateMeshes.push(signOut, signIn);
    }

    // fences around a few farm / outpost edges (simple rustic posts + rails)
    const fenceRun = (x1, z1, x2, z2, segments, postsOnly) => {
      for (let i = 0; i <= segments; i++) {
        const t = i / segments, x = IR.lerp(x1, x2, t), z = IR.lerp(z1, z2, t);
        const y = IR.heightAt(x, z);
        pb.addBox(x, y + 0.65, z, 0.16, 1.3, 0.16, '#6f5a42');
        if (i < segments && !postsOnly) {
          const nx = IR.lerp(x1, x2, (i + 1) / segments), nz = IR.lerp(z1, z2, (i + 1) / segments);
          const mx = (x + nx) / 2, mz = (z + nz) / 2, my = IR.heightAt(mx, mz);
          const len = Math.hypot(nx - x, nz - z);
          const ry = Math.atan2(-(nz - z), nx - x);
          pb.addBox(mx, my + 0.45, mz, len, 0.09, 0.07, '#7a644a', ry);
          pb.addBox(mx, my + 0.92, mz, len, 0.09, 0.07, '#7a644a', ry);
        }
      }
    };
    fenceRun(-202, 132, -132, 136, 7);
    fenceRun(-242, 296, -252, 330, 4);
    fenceRun(28, -238, 82, -240, 5);

    const mesh = pb.build(IR.materials.vertex);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    mesh.name = 'townProps';
    scene.add(mesh);
  };

  /* ------------------------------------------------------------------ 7. VEGETATION */
  function gridKey(ix, iz) { return ix + ',' + iz; }

  World.buildVegetation = function (scene) {
    World.treeGrid = new Map();
    World.treeList = [];
    const CELL = 16;
    const rng = IR.mulberry32(987654321);
    const treePad = 5.2;

    function isFreeForTree(x, z, h) {
      if (h < 2.5 || h > 97) return false;
      if (IR.slopeAt(x, z) > 0.92) return false;
      if (World.isInsideBuilding(x, z, 5.0)) return false;
      if (World.nearRoad(x, z, 3.4)) return false;
      for (const v of World.vehicleSpawns) { if ((x - v.x) * (x - v.x) + (z - v.z) * (z - v.z) < 36) return false; }
      const cx = Math.floor(x / CELL), cz = Math.floor(z / CELL);
      for (let ix = cx - 1; ix <= cx + 1; ix++) for (let iz = cz - 1; iz <= cz + 1; iz++) {
        const arr = World.treeGrid.get(gridKey(ix, iz));
        if (!arr) continue;
        for (const tr of arr) {
          const dx = x - tr.x, dz = z - tr.z;
          if (dx * dx + dz * dz < 2.8 * 2.8) return false;
        }
      }
      return true;
    }

    const pines = [], oaks = [];
    let attempts = 0;
    const TARGET_TREES = 1480; // forest density is tuned for visual richness while instancing keeps it fast
    while (pines.length + oaks.length < TARGET_TREES && attempts < 60000) {
      attempts++;
      const x = (rng() * 2 - 1) * 545, z = (rng() * 2 - 1) * 545;
      const h = IR.heightAt(x, z);
      if (h < 2.5 || h > 97) continue;
      const forest = IR.fbm(x * 0.0085 + 21.4, z * 0.0085 - 8.2, 3, 55);
      const p = IR.smoothstep(0.39, 0.585, forest) * 0.9 + 0.11;
      const alt = 1 - IR.smoothstep(70, 95, h) * 0.72;
      if (rng() > p * alt) continue;
      if (!isFreeForTree(x, z, h)) continue;
      const pineChance = 0.58 + (h > 42 ? 0.12 : 0) + (z < -90 ? 0.1 : 0);
      const isPine = rng() < pineChance;
      const s = 0.72 + rng() * 0.62;
      const yaw = rng() * Math.PI * 2;
      const tree = { x, z, y: h, s, yaw, pine: isPine, r: (isPine ? 0.36 : 0.44) * s };
      if (isPine) pines.push(tree); else oaks.push(tree);
      World.treeList.push(tree);
      const cx = Math.floor(x / CELL), cz = Math.floor(z / CELL);
      const key = gridKey(cx, cz);
      let arr = World.treeGrid.get(key); if (!arr) { arr = []; World.treeGrid.set(key, arr); }
      arr.push(tree);
    }

    const dummy = new T.Object3D();
    const mat = () => new T.MeshLambertMaterial({ color: 0xffffff });
    const addInstanced = (geo, count, cast, flat) => {
      const m = new T.InstancedMesh(geo, new T.MeshLambertMaterial({ color: 0xffffff, flatShading: !!flat }), count);
      m.castShadow = cast !== false; m.receiveShadow = false;
      m.frustumCulled = false;
      return m;
    };
    const tmpColor = new T.Color();
    const partMatrix = new T.Matrix4();
    const localMat = new T.Matrix4();
    const q0 = new T.Quaternion();
    const vOff = new T.Vector3(), vScale = new T.Vector3();

    // -------- pines
    if (pines.length) {
      const trunkGeo = new T.CylinderGeometry(0.22, 0.42, 5.5, 6, 1);
      const coneGeo = new T.ConeGeometry(1, 1, 7, 1);
      const trunkMesh = addInstanced(trunkGeo, pines.length, true, false);
      const layers = [
        { mesh: addInstanced(coneGeo, pines.length, true, true), oy: 5.55, sx: 3.05, sy: 5.5, sz: 3.05, base: '#2c5a3a' },
        { mesh: addInstanced(coneGeo, pines.length, true, true), oy: 8.35, sx: 2.32, sy: 4.6, sz: 2.32, base: '#356a43' },
        { mesh: addInstanced(coneGeo, pines.length, true, true), oy: 10.95, sx: 1.55, sy: 4.1, sz: 1.55, base: '#41794c' }
      ];
      for (let i = 0; i < pines.length; i++) {
        const tr = pines[i];
        dummy.position.set(tr.x, tr.y + 2.75 * tr.s, tr.z);
        dummy.rotation.set(0, tr.yaw, 0);
        dummy.scale.setScalar(tr.s);
        dummy.updateMatrix();
        trunkMesh.setMatrixAt(i, dummy.matrix);
        tmpColor.set('#6a503a'); tmpColor.offsetHSL(0, (rng() - 0.5) * 0.08, (rng() - 0.5) * 0.08);
        trunkMesh.setColorAt(i, tmpColor);
        for (const l of layers) {
          localMat.compose(vOff.set(0, l.oy, 0), q0, vScale.set(l.sx, l.sy, l.sz));
          partMatrix.multiplyMatrices(dummy.matrix, localMat);
          l.mesh.setMatrixAt(i, partMatrix);
          tmpColor.set(l.base); tmpColor.offsetHSL((rng() - 0.5) * 0.025, (rng() - 0.5) * 0.09, (rng() - 0.5) * 0.07);
          l.mesh.setColorAt(i, tmpColor);
        }
      }
      trunkMesh.instanceMatrix.needsUpdate = true; trunkMesh.instanceColor.needsUpdate = true;
      scene.add(trunkMesh);
      for (const l of layers) {
        l.mesh.instanceMatrix.needsUpdate = true; l.mesh.instanceColor.needsUpdate = true;
        scene.add(l.mesh);
      }
    }

    // -------- oaks / broadleaf
    if (oaks.length) {
      const trunkGeo = new T.CylinderGeometry(0.3, 0.52, 4.8, 6, 1);
      const blobGeo = new T.DodecahedronGeometry(1, 0);
      const trunkMesh = addInstanced(trunkGeo, oaks.length, true, false);
      const blobs = [
        { mesh: addInstanced(blobGeo, oaks.length, true, true), ox: 0, oy: 6.4, oz: 0, sx: 3.35, sy: 2.85, sz: 3.35, base: '#4e7c40' },
        { mesh: addInstanced(blobGeo, oaks.length, true, true), ox: 1.85, oy: 5.3, oz: 0.85, sx: 2.15, sy: 1.9, sz: 2.15, base: '#588546' },
        { mesh: addInstanced(blobGeo, oaks.length, true, true), ox: -1.7, oy: 5.65, oz: -0.9, sx: 2.35, sy: 2.0, sz: 2.35, base: '#5f8c49' },
        { mesh: addInstanced(blobGeo, oaks.length, true, true), ox: 0.3, oy: 8.0, oz: -0.35, sx: 2.05, sy: 1.65, sz: 2.05, base: '#6a9550' }
      ];
      for (let i = 0; i < oaks.length; i++) {
        const tr = oaks[i];
        dummy.position.set(tr.x, tr.y + 2.4 * tr.s, tr.z);
        dummy.rotation.set(0, tr.yaw, 0);
        dummy.scale.setScalar(tr.s);
        dummy.updateMatrix();
        trunkMesh.setMatrixAt(i, dummy.matrix);
        tmpColor.set('#70553d'); tmpColor.offsetHSL(0, (rng() - 0.5) * 0.08, (rng() - 0.5) * 0.07);
        trunkMesh.setColorAt(i, tmpColor);
        // root center base at ground
        dummy.position.set(tr.x, tr.y, tr.z); dummy.updateMatrix();
        for (const l of blobs) {
          localMat.compose(vOff.set(l.ox, l.oy, l.oz), q0, vScale.set(l.sx, l.sy, l.sz));
          partMatrix.multiplyMatrices(dummy.matrix, localMat);
          l.mesh.setMatrixAt(i, partMatrix);
          tmpColor.set(l.base); tmpColor.offsetHSL((rng() - 0.5) * 0.035, (rng() - 0.5) * 0.09, (rng() - 0.5) * 0.08);
          l.mesh.setColorAt(i, tmpColor);
        }
      }
      trunkMesh.instanceMatrix.needsUpdate = true; trunkMesh.instanceColor.needsUpdate = true;
      scene.add(trunkMesh);
      for (const l of blobs) {
        l.mesh.instanceMatrix.needsUpdate = true; l.mesh.instanceColor.needsUpdate = true;
        scene.add(l.mesh);
      }
    }

    // -------- bushes
    {
      const N = 760;
      const geo = new T.DodecahedronGeometry(1, 0);
      const mesh = addInstanced(geo, N, false, true);
      let placed = 0, tries = 0;
      while (placed < N && tries < 9000) {
        tries++;
        const x = (rng() * 2 - 1) * 520, z = (rng() * 2 - 1) * 520;
        const h = IR.heightAt(x, z);
        if (h < 2.3 || h > 82) continue;
        if (World.isInsideBuilding(x, z, 2.5) || World.nearRoad(x, z, 1.8)) continue;
        const sx = 0.62 + rng() * 0.9, sy = 0.45 + rng() * 0.55, sz = 0.62 + rng() * 0.9;
        dummy.position.set(x, h + sy * 0.45, z);
        dummy.rotation.set(0, rng() * 6.28, 0);
        dummy.scale.set(sx, sy, sz);
        dummy.updateMatrix();
        mesh.setMatrixAt(placed, dummy.matrix);
        tmpColor.set(rng() > 0.5 ? '#41683b' : '#557b43'); tmpColor.offsetHSL((rng() - 0.5) * 0.04, (rng() - 0.5) * 0.1, (rng() - 0.5) * 0.06);
        mesh.setColorAt(placed, tmpColor);
        placed++;
      }
      mesh.count = placed;
      mesh.instanceMatrix.needsUpdate = true; if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
      scene.add(mesh);
    }

    // -------- grass tufts
    {
      const N = 9500;
      const geo = new T.ConeGeometry(0.2, 0.66, 3, 1, false);
      const mat2 = new T.MeshLambertMaterial({ color: 0xffffff, flatShading: true });
      const mesh = new T.InstancedMesh(geo, mat2, N);
      mesh.frustumCulled = false; mesh.receiveShadow = false; mesh.castShadow = false;
      let placed = 0, tries = 0;
      while (placed < N && tries < 60000) {
        tries++;
        const x = (rng() * 2 - 1) * 500, z = (rng() * 2 - 1) * 500;
        const h = IR.heightAt(x, z);
        if (h < 2.4 || h > 66) continue;
        if (IR.slopeAt(x, z) > 0.72) continue;
        if (World.isInsideBuilding(x, z, 1.6) || World.nearRoad(x, z, 0.9)) continue;
        const s = 0.55 + rng() * 0.85;
        dummy.position.set(x, h + 0.31 * s, z);
        dummy.rotation.set(0, rng() * 6.28, 0);
        dummy.scale.set(s, s, s);
        dummy.updateMatrix();
        mesh.setMatrixAt(placed, dummy.matrix);
        const palette = ['#7f9b55', '#6b8b4d', '#93a75e', '#5f7f48'];
        tmpColor.set(palette[Math.floor(rng() * palette.length)]);
        mesh.setColorAt(placed, tmpColor);
        placed++;
      }
      mesh.count = placed;
      mesh.instanceMatrix.needsUpdate = true; if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
      scene.add(mesh);
    }

    // -------- rocks
    {
      const N = 210;
      const geo = new T.DodecahedronGeometry(1, 0);
      const mat3 = new T.MeshLambertMaterial({ color: 0xffffff, flatShading: true });
      const mesh = new T.InstancedMesh(geo, mat3, N);
      mesh.castShadow = true; mesh.receiveShadow = false; mesh.frustumCulled = false;
      let placed = 0, tries = 0;
      while (placed < N && tries < 6000) {
        tries++;
        const x = (rng() * 2 - 1) * 520, z = (rng() * 2 - 1) * 520;
        const h = IR.heightAt(x, z);
        if (h < 0.8 || h > 125) continue;
        const slope = IR.slopeAt(x, z);
        const nearCoast = h < 4.5;
        if (!(slope > 0.32 || nearCoast || h > 50 || rng() < 0.12)) continue;
        if (World.isInsideBuilding(x, z, 3) || World.nearRoad(x, z, 2.4)) continue;
        const big = rng() < 0.22;
        const sx = big ? 1.1 + rng() * 1.3 : 0.4 + rng() * 0.8;
        const sy = big ? 0.9 + rng() * 1.2 : 0.35 + rng() * 0.55;
        const sz = big ? 1.0 + rng() * 1.2 : 0.4 + rng() * 0.8;
        dummy.position.set(x, h + sy * 0.25, z);
        dummy.rotation.set(rng() * 0.8, rng() * 6.28, rng() * 0.8);
        dummy.scale.set(sx, sy, sz);
        dummy.updateMatrix();
        mesh.setMatrixAt(placed, dummy.matrix);
        tmpColor.set(rng() > 0.4 ? '#817e76' : '#696761'); tmpColor.offsetHSL(0, (rng() - 0.5) * 0.04, (rng() - 0.5) * 0.1);
        mesh.setColorAt(placed, tmpColor);
        placed++;
      }
      mesh.count = placed;
      mesh.instanceMatrix.needsUpdate = true; if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
      scene.add(mesh);
    }
  };

  /* ------------------------------------------------------------------ 8. STATIC MAP CANVAS */
  World.buildMap = function () {
    const SIZE = 1024, RES = 480;
    const step = WORLD_SIZE / RES;
    // Precompute a height grid once (shared by colour and hill-shading samples).
    const GW = RES + 2;
    const heights = new Float32Array(GW * GW);
    for (let gy = 0; gy < GW; gy++) {
      const z = -HALF + (gy - 1 + 0.5) * step;
      for (let gx = 0; gx < GW; gx++) {
        const x = -HALF + (gx - 1 + 0.5) * step;
        heights[gy * GW + gx] = IR.heightAt(x, z);
      }
    }
    const tmp = document.createElement('canvas'); tmp.width = RES; tmp.height = RES;
    const tg = tmp.getContext('2d');
    const img = tg.createImageData(RES, RES);
    const data = img.data;
    function mix(a, b, t) { return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t]; }
    const cDeep = [16, 50, 79], cMid = [28, 89, 121], cShal = [64, 137, 156], cSand = [203, 187, 143], cGrass1 = [68, 112, 60], cGrass2 = [98, 133, 72], cForest = [48, 89, 55], cRock = [120, 115, 104], cRockHi = [154, 149, 139], cSnow = [226, 231, 232];
    for (let py = 0; py < RES; py++) {
      const z = -HALF + (py + 0.5) * step;
      for (let px = 0; px < RES; px++) {
        const x = -HALF + (px + 0.5) * step;
        const h = heights[(py + 1) * GW + (px + 1)];
        const hL = heights[Math.max(0, py - 1) * GW + Math.max(0, px - 1)];
        const n = IR.fbm(x * 0.012 + 3.3, z * 0.012 - 1.7, 2, 5);
        let c;
        if (h < 0) {
          const t = IR.clamp(-h / 11, 0, 1);
          c = mix(cShal, cMid, IR.smoothstep(0.02, 0.28, t));
          c = mix(c, cDeep, IR.smoothstep(0.3, 0.95, t));
        } else if (h < 2.2 + n * 1.4) {
          c = mix(cSand, cGrass1, IR.smoothstep(1.6, 2.8, h));
        } else {
          const forest = IR.fbm(x * 0.0085 + 21.4, z * 0.0085 - 8.2, 3, 55);
          c = mix(cGrass1, cGrass2, IR.clamp((n - 0.3) * 1.6, 0, 1));
          c = mix(c, cForest, IR.smoothstep(0.42, 0.62, forest) * 0.62);
          if (h > 55) c = mix(c, cRock, IR.smoothstep(55, 92, h));
          if (h > 74) c = mix(c, cRockHi, IR.smoothstep(74, 112, h));
          if (h > 104) c = mix(c, cSnow, IR.smoothstep(104, 128, h));
        }
        let sh = 1 + IR.clamp((h - hL) * 0.075, -0.22, 0.25);
        if (h < 0) sh = 1;
        const i = (py * RES + px) * 4;
        data[i] = IR.clamp(c[0] * sh, 0, 255);
        data[i + 1] = IR.clamp(c[1] * sh, 0, 255);
        data[i + 2] = IR.clamp(c[2] * sh, 0, 255);
        data[i + 3] = 255;
      }
    }
    tg.putImageData(img, 0, 0);

    const canvas = document.createElement('canvas'); canvas.width = SIZE; canvas.height = SIZE;
    const g = canvas.getContext('2d');
    g.imageSmoothingEnabled = true;
    g.drawImage(tmp, 0, 0, SIZE, SIZE);
    const s = SIZE / WORLD_SIZE;
    const mx = (x) => (x + HALF) * s, mz = (z) => (z + HALF) * s;

    // roads
    g.lineJoin = 'round'; g.lineCap = 'round';
    function strokeRoads(kind, color, widthMul, dash) {
      g.strokeStyle = color;
      for (const line of World.roadPolylines) {
        if (kind === 'main' && !(line.kind === 'main' || line.kind === 'cross')) continue;
        if (kind !== 'main' && line.kind !== kind) continue;
        g.lineWidth = Math.max(1.2, line.width * s * widthMul);
        g.setLineDash(dash || []);
        g.beginPath();
        for (let i = 0; i < line.pts.length; i++) {
          const p = line.pts[i];
          if (i === 0) g.moveTo(mx(p.x), mz(p.z)); else g.lineTo(mx(p.x), mz(p.z));
        }
        g.stroke();
      }
      g.setLineDash([]);
    }
    strokeRoads('dirt', 'rgba(30,30,20,.35)', 1.9);
    strokeRoads('dirt', '#94754e', 1.25, [5, 3]);
    strokeRoads('main', 'rgba(20,25,25,.4)', 1.75);
    strokeRoads('main', '#4b5054', 1.15);
    strokeRoads('main', 'rgba(240,225,170,.75)', 0.16, [4, 5]);

    // building footprints
    for (const b of World.buildings) {
      const cfg = b.cfg;
      g.save();
      g.translate(mx(b.cx), mz(b.cz));
      g.rotate(-b.rot);
      const bw = b.w * s, bd = b.d * s;
      g.fillStyle = 'rgba(0,0,0,.35)';
      g.fillRect(-bw / 2 + 1.2, -bd / 2 + 1.2, bw, bd);
      let fill = '#a58c6c';
      if (b.type === 'house2' || b.type === 'house') fill = '#b55f47';
      else if (b.type === 'warehouse') fill = '#c3c6c5';
      else if (b.type === 'barn') fill = '#9a4a3d';
      else if (b.type === 'shop') fill = '#c9b37e';
      else if (b.type === 'apartment') fill = '#c7ab90';
      g.fillStyle = fill;
      g.fillRect(-bw / 2, -bd / 2, bw, bd);
      g.strokeStyle = 'rgba(20,20,20,.75)'; g.lineWidth = 1;
      g.strokeRect(-bw / 2, -bd / 2, bw, bd);
      // roof ridge line
      if (cfg.roof === 'gable') {
        g.beginPath(); g.moveTo(-bw / 2, 0); g.lineTo(bw / 2, 0); g.strokeStyle = 'rgba(0,0,0,.3)'; g.stroke();
      }
      g.restore();
    }

    // outer vignette / grid
    g.strokeStyle = 'rgba(255,255,255,.1)'; g.lineWidth = 1;
    for (let i = 1; i < 4; i++) {
      const p = (SIZE * i) / 4 + 0.5;
      g.beginPath(); g.moveTo(p, 0); g.lineTo(p, SIZE); g.stroke();
      g.beginPath(); g.moveTo(0, p); g.lineTo(SIZE, p); g.stroke();
    }
    // border vignette
    const grad = g.createRadialGradient(SIZE / 2, SIZE / 2, SIZE * 0.36, SIZE / 2, SIZE / 2, SIZE * 0.72);
    grad.addColorStop(0, 'rgba(0,0,0,0)'); grad.addColorStop(1, 'rgba(2,10,18,.55)');
    g.fillStyle = grad; g.fillRect(0, 0, SIZE, SIZE);

    World.mapCanvas = canvas;
    World.mapSize = SIZE;
    World.mapScale = s;
    World.mapToWorld = (px, py) => ({ x: px / s - HALF, z: py / s - HALF });
    World.worldToMap = (x, z) => ({ x: (x + HALF) * s, y: (z + HALF) * s });
  };

  /* ------------------------------------------------------------------ 9. MASTER BUILD */
  World.build = async function (scene, renderer, onProgress) {
    const report = async (pct, label) => {
      if (onProgress) onProgress(pct, label);
      await tick();
    };
    IR.initMaterials();
    World.scene = scene;
    World.renderer = renderer;
    await report(5, 'Charting the island...');
    World.plan();
    await report(14, 'Sculpting terrain...');
    World.buildTerrain(scene);
    await report(28, 'Raising the sky and ocean...');
    World.buildSky(scene);
    await report(38, 'Paving roads and streets...');
    World.buildRoads(scene);
    await report(48, 'Constructing towns and outposts...');
    World.buildBuildings(scene);
    await report(64, 'Setting up streetlights and town gates...');
    World.buildProps(scene);
    await report(72, 'Planting forests...');
    World.buildVegetation(scene);
    await report(86, 'Drawing tactical map...');
    World.buildMap();
    await report(94, 'Calibrating loot tables...');
    await report(100, 'Ready to deploy.');
  };

  /* ------------------------------------------------------------------ 10. RUNTIME QUERIES */
  World.update = function (dt, camera, focus) {
    World.time += dt;
    if (World.oceanMat) {
      World.oceanMat.uniforms.uTime.value = World.time;
      World.oceanMat.uniforms.uCam.value.copy(camera.position);
    }
    if (World.sky) World.sky.position.copy(camera.position);
    if (World.sun && focus) {
      World.sun.position.set(focus.x + 95, focus.y + 155, focus.z + 62);
      World.sun.target.position.set(focus.x, focus.y, focus.z);
      World.sun.target.updateMatrixWorld();
      if (World.fillLight) World.fillLight.position.set(focus.x - 80, focus.y + 60, focus.z - 70);
    }
    if (World.clouds) {
      for (const c of World.clouds) {
        c.position.x += c.userData.speed * dt;
        if (c.position.x > 1350) c.position.x = -1350;
      }
    }
  };

  /* Terrain + building height for feet at (x,z), honoring step-up and dropping. */
  World.groundAt = function (x, z, feetY, stepUp) {
    const maxStep = stepUp === undefined ? 0.74 : stepUp;
    let gy = IR.heightAt(x, z);
    if (gy < -1.12) gy = -1.12; // deep water: wade/swim near the surface
    const surfs = World.surfaces;
    for (let i = 0; i < surfs.length; i++) {
      const s = surfs[i];
      if (x < s.minX || x > s.maxX || z < s.minZ || z > s.maxZ) continue;
      let sy;
      if (s.type === 'flat') sy = s.y;
      else {
        const t = ((x - s.ax) * s.dx + (z - s.az) * s.dz) / s.len2;
        sy = s.ya + (s.yb - s.ya) * IR.clamp(t, 0, 1);
      }
      if (sy <= feetY + maxStep && sy > gy) gy = sy;
    }
    return gy;
  };

  /* Raycast walls + terrain. Returns {hit, t, type, col}. */
  World.raycastGeometry = function (ox, oy, oz, dx, dy, dz, maxT, opts) {
    opts = opts || {};
    let bestT = maxT, bestType = null, bestCol = null;
    if (opts.walls !== false) {
      const cols = World.colliders;
      for (let i = 0; i < cols.length; i++) {
        const c = cols[i];
        const t = IR.rayAABB(ox, oy, oz, dx, dy, dz, c, bestT);
        if (t < bestT) { bestT = t; bestType = 'wall'; bestCol = c; }
      }
    }
    if (opts.terrain !== false) {
      const step0 = opts.step || 3.0;
      let prevT = 0;
      let t = step0;
      while (t < bestT) {
        const useT = Math.min(t, bestT);
        const px = ox + dx * useT, py = oy + dy * useT, pz = oz + dz * useT;
        if (py <= IR.heightAt(px, pz)) {
          let lo = prevT, hi = useT;
          for (let k = 0; k < 7; k++) {
            const mid = (lo + hi) * 0.5;
            if (oy + dy * mid <= IR.heightAt(ox + dx * mid, oz + dz * mid)) hi = mid; else lo = mid;
          }
          bestT = hi; bestType = 'terrain'; bestCol = null;
          break;
        }
        prevT = useT;
        if (useT >= bestT) break;
        t += useT < 150 ? step0 : step0 * 2.6;
      }
      // check safety if ray endpoint is below terrain and not already found (e.g. started inside hill)
    }
    return { hit: bestType !== null, t: bestT, type: bestType, col: bestCol };
  };

  World.raycastWalls = function (ox, oy, oz, dx, dy, dz, maxT) {
    let bestT = maxT, bestCol = null;
    const cols = World.colliders;
    for (let i = 0; i < cols.length; i++) {
      const t = IR.rayAABB(ox, oy, oz, dx, dy, dz, cols[i], bestT);
      if (t < bestT) { bestT = t; bestCol = cols[i]; }
    }
    return { hit: bestCol !== null, t: bestT, col: bestCol };
  };

  /* Push a circle (pos.x,pos.z) out of walls/furniture and optionally trees. */
  World.resolveCircle = function (pos, radius, feetY, height, includeTrees) {
    let hit = false;
    const cols = World.colliders;
    const top = feetY + height;
    const bottom = feetY + 0.42;
    for (let it = 0; it < 2; it++) {
      for (let i = 0; i < cols.length; i++) {
        const c = cols[i];
        if (bottom >= c.maxY || top <= c.minY + 0.05) continue;
        if (pos.x < c.minX - radius - 0.5 || pos.x > c.maxX + radius + 0.5 || pos.z < c.minZ - radius - 0.5 || pos.z > c.maxZ + radius + 0.5) continue;
        if (IR.pushOutAABB(pos, radius, c)) hit = true;
      }
    }
    if (includeTrees) {
      const CELL = 16;
      const tcx = Math.floor(pos.x / CELL), tcz = Math.floor(pos.z / CELL);
      for (let ix = tcx - 1; ix <= tcx + 1; ix++) for (let iz = tcz - 1; iz <= tcz + 1; iz++) {
        const arr = World.treeGrid.get(gridKey(ix, iz));
        if (!arr) continue;
        for (const tr of arr) {
          const dx = pos.x - tr.x, dz = pos.z - tr.z;
          const minD = radius + tr.r;
          const d2 = dx * dx + dz * dz;
          if (d2 < minD * minD && d2 > 1e-6) {
            const d = Math.sqrt(d2), push = minD - d;
            pos.x += (dx / d) * push; pos.z += (dz / d) * push;
            hit = true;
          }
        }
      }
    }
    return hit;
  };

  /* Check whether point is inside any tree trunk (used for landing checks). */
  World.treeNear = function (x, z, radius) {
    const CELL = 16;
    const tcx = Math.floor(x / CELL), tcz = Math.floor(z / CELL);
    for (let ix = tcx - 1; ix <= tcx + 1; ix++) for (let iz = tcz - 1; iz <= tcz + 1; iz++) {
      const arr = World.treeGrid.get(gridKey(ix, iz));
      if (!arr) continue;
      for (const tr of arr) {
        const ddx = x - tr.x, ddz = z - tr.z, d = radius + tr.r;
        if (ddx * ddx + ddz * ddz < d * d) return true;
      }
    }
    return false;
  };

  /* Good open ground for airdrops / bots. */
  World.isOpenGround = function (x, z, opts) {
    opts = opts || {};
    const r = opts.radius === undefined ? 7 : opts.radius;
    const h = IR.heightAt(x, z);
    if (h < 2.0) return false;
    if (Math.hypot(x, z) > 515) return false;
    if (World.isInsideBuilding(x, z, r + 1.5)) return false;
    if (World.nearRoad(x, z, r > 3 ? 1.5 : 0.5)) return false;
    if (IR.slopeAt(x, z) > 0.55) return false;
    if (!opts.allowTrees) {
      for (let a = 0; a < 8; a++) {
        const ang = (a / 8) * Math.PI * 2;
        if (World.treeNear(x + Math.cos(ang) * r, z + Math.sin(ang) * r, 0.8)) return false;
      }
      if (World.treeNear(x, z, r * 0.75)) return false;
    }
    return true;
  };

})();
