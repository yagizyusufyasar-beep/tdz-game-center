/* ÇELİK UFUK — Three.js 3D görsel motor
   Deniz/kara haritası, araç modelleri, kamera, mermiler, parçacıklar,
   liman önizlemesi ve 2D taktik harita burada üretilir. */
(function () {
  'use strict';

  const TAU = Math.PI * 2;
  const PI = Math.PI;
  const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
  const lerp = (a, b, t) => a + (b - a) * t;
  const smoothstep = (t) => { t = clamp(t, 0, 1); return t * t * (3 - 2 * t); };
  const rnd = (a, b) => a + Math.random() * (b - a);
  const hash2 = (x, y) => {
    const n = Math.sin(x * 127.1 + y * 311.7) * 43758.5453;
    return n - Math.floor(n);
  };

  if (!window.THREE) {
    console.error('Three.js bulunamadı — 3D motor başlatılamıyor.');
    window.Renderer = {
      init() {}, buildWorld() {}, render() {}, resize() {}, disposeBattle() {},
      syncCamera() {}, updateCamera() {},
      screenToWorld(b, sx, sy) {
        return {
          x: b.camera.x + (sx - b.cssW / 2) / b.camera.zoom,
          y: b.camera.y + (sy - b.cssH / 2) / b.camera.zoom
        };
      },
      worldToScreen() { return { x: 0, y: 0, visible: false }; },
      drawMinimap() {}, drawPreview() {}
    };
    return;
  }

  const R = {};
  window.Renderer = R;

  /* ------------------------------------------------------------------ */
  /* DURUM                                                              */
  /* ------------------------------------------------------------------ */
  let renderer = null;
  let scene = null;
  let camera = null;
  let curBattle = null;

  let worldGroup = null;
  let fxGroup = null;
  let cloudGroup = null;
  let sunLight = null;
  let sunTarget = null;
  let fillLight = null;
  let fillTarget = null;
  let waterMesh = null;
  let waterUniforms = null;
  let skyUniforms = null;

  let overlay = null;
  let octx = null;

  let screenW = 1;
  let screenH = 1;
  let dpr = 1;
  let time = 0;

  let zoneRecs = [];
  let vehicleRecs = new Map();
  let projectileRecs = new Map();
  let particleRecs = new Map();
  let wreckRecs = new Map();
  let debrisAnims = [];
  let trailSprites = [];
  let ambientSprites = [];
  let cloudRecs = [];
  let flagRecs = [];
  let minimapBase = null;
  let minimapBattle = null;
  let buildingMesh = null;
  let preview = null;
  let textures = {};
  let raycaster = new THREE.Raycaster();
  let screenVec = new THREE.Vector2();
  let tmpVec = new THREE.Vector3();
  let tmpVec2 = new THREE.Vector3();
  let tmpQuat = new THREE.Quaternion();
  let tmpScale = new THREE.Vector3();
  let groundPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
  let vehicleSerial = 0;

  /* Kamera freelook & FOV state */
  let camFreelook = { yaw: 0, pitch: 0, enabled: false, active: false };
  let camFovIndex = 0; // 0=normal, 1=wide
  const CAM_FOV_VALUES = [1.0, 1.35]; // çarpan

  const ISLAND_H = 14;
  const SEA_COLOR = 0x0b2532;
  const TEAM_COLORS = { blue: 0x49b8ff, red: 0xff5d5d };
  const NEUTRAL_COLOR = 0x9fb6c2;

  function teamHex(team) { return team === 'red' ? '#ff5d5d' : '#4ab7ff'; }
  function teamColor3(team) { return team === 'red' ? 0xff5d5d : team === 'blue' ? 0x49b8ff : 0x9fb6c2; }

  /* ------------------------------------------------------------------ */
  /* DOKULAR                                                            */
  /* ------------------------------------------------------------------ */
  function makeTexture(size, draw) {
    const c = document.createElement('canvas');
    c.width = c.height = size;
    const ctx = c.getContext('2d');
    draw(ctx, size);
    const t = new THREE.CanvasTexture(c);
    t.encoding = THREE.sRGBEncoding;
    t.needsUpdate = true;
    return t;
  }

  function initTextures() {
    textures.soft = makeTexture(128, (ctx, s) => {
      const g = ctx.createRadialGradient(s / 2, s / 2, 0, s / 2, s / 2, s / 2);
      g.addColorStop(0, 'rgba(255,255,255,1)');
      g.addColorStop(0.28, 'rgba(255,255,255,0.82)');
      g.addColorStop(0.65, 'rgba(255,255,255,0.22)');
      g.addColorStop(1, 'rgba(255,255,255,0)');
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, s, s);
    });
    textures.smoke = makeTexture(128, (ctx, s) => {
      for (let i = 0; i < 12; i++) {
        const x = s * (0.3 + Math.random() * 0.4);
        const y = s * (0.3 + Math.random() * 0.4);
        const r = s * (0.12 + Math.random() * 0.2);
        const g = ctx.createRadialGradient(x, y, 0, x, y, r);
        g.addColorStop(0, 'rgba(255,255,255,0.6)');
        g.addColorStop(0.6, 'rgba(255,255,255,0.2)');
        g.addColorStop(1, 'rgba(255,255,255,0)');
        ctx.fillStyle = g;
        ctx.beginPath();
        ctx.arc(x, y, r, 0, TAU);
        ctx.fill();
      }
    });
    textures.ring = makeTexture(128, (ctx, s) => {
      ctx.translate(s / 2, s / 2);
      const g = ctx.createRadialGradient(0, 0, s * 0.22, 0, 0, s * 0.48);
      g.addColorStop(0, 'rgba(255,255,255,0)');
      g.addColorStop(0.72, 'rgba(255,255,255,0.55)');
      g.addColorStop(0.88, 'rgba(255,255,255,1)');
      g.addColorStop(1, 'rgba(255,255,255,0)');
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(0, 0, s / 2, 0, TAU);
      ctx.fill();
    });
    textures.foam = makeTexture(128, (ctx, s) => {
      for (let i = 0; i < 26; i++) {
        const x = s * (0.18 + Math.random() * 0.64);
        const y = s * (0.22 + Math.random() * 0.56);
        const r = s * (0.015 + Math.random() * 0.06);
        const g = ctx.createRadialGradient(x, y, 0, x, y, r);
        g.addColorStop(0, 'rgba(255,255,255,0.9)');
        g.addColorStop(1, 'rgba(255,255,255,0)');
        ctx.fillStyle = g;
        ctx.beginPath();
        ctx.arc(x, y, r, 0, TAU);
        ctx.fill();
      }
    });
    textures.star = makeTexture(64, (ctx, s) => {
      ctx.translate(s / 2, s / 2);
      const g = ctx.createRadialGradient(0, 0, 0, 0, 0, s / 2);
      g.addColorStop(0, 'rgba(255,255,255,1)');
      g.addColorStop(0.2, 'rgba(255,255,255,0.8)');
      g.addColorStop(1, 'rgba(255,255,255,0)');
      ctx.fillStyle = g;
      ctx.fillRect(-s / 2, -s / 2, s, s);
      ctx.globalCompositeOperation = 'lighter';
      for (let i = 0; i < 4; i++) {
        ctx.save();
        ctx.rotate(i * PI / 2);
        const lg = ctx.createLinearGradient(0, 0, s * 0.5, 0);
        lg.addColorStop(0, 'rgba(255,255,255,0.9)');
        lg.addColorStop(1, 'rgba(255,255,255,0)');
        ctx.fillStyle = lg;
        ctx.fillRect(0, -1, s * 0.48, 2);
        ctx.restore();
      }
    });
    textures.ground = makeGroundTexture();
  }

  function makeGroundTexture() {
    const c = document.createElement('canvas');
    c.width = c.height = 1024;
    const ctx = c.getContext('2d');
    const g = ctx.createLinearGradient(0, 0, 1024, 1024);
    g.addColorStop(0, '#4d5b37');
    g.addColorStop(0.45, '#55623a');
    g.addColorStop(1, '#465230');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, 1024, 1024);
    for (let i = 0; i < 320; i++) {
      const x = Math.random() * 1024;
      const y = Math.random() * 1024;
      const r = 16 + Math.random() * 120;
      const gg = ctx.createRadialGradient(x, y, 0, x, y, r);
      const col = Math.random() < 0.5 ? '92,104,58' : '63,76,43';
      gg.addColorStop(0, `rgba(${col},0.22)`);
      gg.addColorStop(1, `rgba(${col},0)`);
      ctx.fillStyle = gg;
      ctx.beginPath();
      ctx.arc(x, y, r, 0, TAU);
      ctx.fill();
    }
    for (let i = 0; i < 7000; i++) {
      ctx.fillStyle = Math.random() < 0.5 ? 'rgba(38,50,27,0.3)' : 'rgba(138,148,87,0.17)';
      ctx.beginPath();
      ctx.arc(Math.random() * 1024, Math.random() * 1024, 0.7 + Math.random() * 2.2, 0, TAU);
      ctx.fill();
    }
    const t = new THREE.CanvasTexture(c);
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.repeat.set(7, 7);
    t.encoding = THREE.sRGBEncoding;
    t.anisotropy = 4;
    return t;
  }

  function makeLabelTexture(text, color, sub) {
    const c = document.createElement('canvas');
    c.width = 256;
    c.height = 160;
    const ctx = c.getContext('2d');
    ctx.clearRect(0, 0, 256, 160);
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.font = '700 100px Bahnschrift, Segoe UI, sans-serif';
    ctx.shadowColor = 'rgba(0,0,0,0.85)';
    ctx.shadowBlur = 18;
    ctx.fillStyle = color || '#e9f5fa';
    ctx.fillText(text, 128, 74);
    if (sub) {
      ctx.font = '600 25px Bahnschrift, Segoe UI, sans-serif';
      ctx.shadowBlur = 8;
      ctx.fillStyle = 'rgba(235,245,250,0.8)';
      ctx.fillText(sub, 128, 138);
    }
    const t = new THREE.CanvasTexture(c);
    t.encoding = THREE.sRGBEncoding;
    return t;
  }

  /* ------------------------------------------------------------------ */
  /* KURULUM / TEMİZLİK                                                 */
  /* ------------------------------------------------------------------ */
  R.init = function (canvas) {
    if (renderer) return;
    try {
      renderer = new THREE.WebGLRenderer({
        canvas: canvas,
        antialias: true,
        alpha: false,
        powerPreference: 'high-performance'
      });
    } catch (e) {
      console.error('WebGL başlatılamadı:', e);
      renderer = null;
      return;
    }
    renderer.setPixelRatio(Math.min(2, window.devicePixelRatio || 1));
    renderer.outputEncoding = THREE.LinearEncoding;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 0.92;
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    renderer.setClearColor(0x07131b, 1);
    scene = new THREE.Scene();
    camera = new THREE.PerspectiveCamera(52, 1, 1, 15000);
    overlay = document.getElementById('fxCanvas');
    octx = overlay ? overlay.getContext('2d') : null;
    initTextures();
    if (!screenW) R.resize(window.innerWidth, window.innerHeight);
  };

  R.resize = function (w, h) {
    screenW = Math.max(1, w || window.innerWidth);
    screenH = Math.max(1, h || window.innerHeight);
    dpr = Math.min(2, window.devicePixelRatio || 1);
    if (renderer) {
      renderer.setPixelRatio(dpr);
      renderer.setSize(screenW, screenH, false);
    }
    if (overlay) {
      overlay.width = Math.round(screenW * dpr);
      overlay.height = Math.round(screenH * dpr);
      overlay.style.width = screenW + 'px';
      overlay.style.height = screenH + 'px';
    }
  };

  function disposeObject(obj) {
    if (!obj) return;
    obj.traverse(function (o) {
      if (o.geometry) o.geometry.dispose();
      if (o.material) {
        const mats = Array.isArray(o.material) ? o.material : [o.material];
        for (const m of mats) {
          if (!m) continue;
          if (m.map && m.map.userData && m.map.userData.local) m.map.dispose();
          m.dispose();
        }
      }
      if (o.isLight && o.shadow && o.shadow.map) o.shadow.map.dispose();
    });
  }

  function clearGroup(group) {
    if (!group) return;
    while (group.children.length) {
      const c = group.children.pop();
      disposeObject(c);
    }
  }

  function removeFxGroup() {
    if (fxGroup) { scene.remove(fxGroup); disposeObject(fxGroup); }
    if (worldGroup) { scene.remove(worldGroup); disposeObject(worldGroup); }
    fxGroup = null;
    worldGroup = null;
  }

  R.disposeBattle = function () {
    curBattle = null;
    vehicleRecs.clear();
    projectileRecs.clear();
    particleRecs.clear();
    wreckRecs.clear();
    zoneRecs = [];
    flagRecs = [];
    cloudRecs = [];
    debrisAnims = [];
    trailSprites = [];
    ambientSprites = [];
    waterMesh = null;
    waterUniforms = null;
    minimapBase = null;
    minimapBattle = null;
    buildingMesh = null;
    removeFxGroup();
    if (sunLight) {
      scene.remove(sunLight);
      if (sunTarget) scene.remove(sunTarget);
      sunLight = null;
      sunTarget = null;
    }
    if (octx) octx.clearRect(0, 0, screenW, screenH);
  };

  /* ------------------------------------------------------------------ */
  /* GÖKYÜZÜ, IŞIK, SU, ZEMİN                                           */
  /* ------------------------------------------------------------------ */
  function buildSky(naval) {
    const geo = new THREE.SphereGeometry(9000, 32, 18);
    skyUniforms = {
      uTop: { value: new THREE.Color(naval ? 0x06111c : 0x4b7395) },
      uHorizon: { value: new THREE.Color(naval ? 0x7c9aa6 : 0xb9c4b0) },
      uSun: { value: new THREE.Vector3(0.42, 0.46, -0.78).normalize() }
    };
    const mat = new THREE.ShaderMaterial({
      uniforms: skyUniforms,
      side: THREE.BackSide,
      depthWrite: false,
      fog: false,
      vertexShader: [
        'varying vec3 vWorld;',
        'void main() {',
        '  vec4 wp = modelMatrix * vec4(position, 1.0);',
        '  vWorld = normalize(wp.xyz - cameraPosition);',
        '  gl_Position = projectionMatrix * viewMatrix * wp;',
        '}'
      ].join('\n'),
      fragmentShader: [
        'uniform vec3 uTop;',
        'uniform vec3 uHorizon;',
        'uniform vec3 uSun;',
        'varying vec3 vWorld;',
        'void main() {',
        '  float h = clamp(vWorld.y * 1.5 + 0.08, 0.0, 1.0);',
        '  vec3 col = mix(uHorizon, uTop, pow(h, 0.62));',
        '  float s = max(dot(normalize(vWorld), normalize(uSun)), 0.0);',
        '  col += vec3(1.0, 0.82, 0.55) * pow(s, 220.0) * 1.5;',
        '  col += vec3(0.9, 0.72, 0.48) * pow(s, 8.0) * 0.10;',
        '  gl_FragColor = vec4(col, 1.0);',
        '}'
      ].join('\n')
    });
    const sky = new THREE.Mesh(geo, mat);
    sky.frustumCulled = false;
    scene.add(sky);
  }

  function buildLights(naval) {
    const hemi = new THREE.HemisphereLight(naval ? 0x9fc4d4 : 0xd7e6f0, naval ? 0x17303a : 0x3a4128, 0.5);
    scene.add(hemi);
    const ambient = new THREE.AmbientLight(naval ? 0x2a4350 : 0x404839, 0.22);
    scene.add(ambient);
    sunLight = new THREE.DirectionalLight(naval ? 0xffe0b0 : 0xfff1d0, 1.02);
    sunLight.position.set(3000 + 600, 1100, 3000 - 700);
    sunLight.castShadow = true;
    sunLight.shadow.mapSize.set(1024, 1024);
    sunLight.shadow.camera.near = 10;
    sunLight.shadow.camera.far = 3000;
    sunLight.shadow.camera.left = -900;
    sunLight.shadow.camera.right = 900;
    sunLight.shadow.camera.top = 900;
    sunLight.shadow.camera.bottom = -900;
    sunLight.shadow.bias = -0.0008;
    sunTarget = new THREE.Object3D();
    sunTarget.position.set(3000, 0, 3000);
    scene.add(sunTarget);
    sunLight.target = sunTarget;
    scene.add(sunLight);

    fillLight = new THREE.DirectionalLight(naval ? 0x8fb9cf : 0xd9d2b8, 0.42);
    fillLight.position.set(3000 - 500, 700, 3000 + 900);
    fillTarget = new THREE.Object3D();
    fillTarget.position.set(3000, 0, 3000);
    scene.add(fillTarget);
    fillLight.target = fillTarget;
    scene.add(fillLight);
  }

  function makeWaterMaterial(opts) {
    opts = opts || {};
    const uniforms = THREE.UniformsUtils.merge([
      THREE.UniformsLib.fog,
      {
        uTime: { value: 0 },
        uDeep: { value: new THREE.Color(opts.deep || 0x062330) },
        uShallow: { value: new THREE.Color(opts.shallow || 0x1b5567) },
        uSky: { value: new THREE.Color(opts.sky || 0x8db3c2) },
        uSunDir: { value: new THREE.Vector3(0.35, 0.72, -0.55).normalize() },
        uAmp: { value: opts.amp === undefined ? 2.4 : opts.amp }
      }
    ]);
    const mat = new THREE.ShaderMaterial({
      uniforms: uniforms,
      fog: opts.fog !== false,
      transparent: false,
      side: THREE.FrontSide,
      vertexShader: [
        'uniform float uTime;',
        'uniform float uAmp;',
        'varying vec3 vWorldPos;',
        'varying vec3 vNormalW;',
        '#include <fog_pars_vertex>',
        'float waveH(vec2 p) {',
        '  float w1 = sin(p.x * 0.006 + uTime * 0.72) * cos(p.y * 0.0048 + uTime * 0.53);',
        '  float w2 = sin(p.x * 0.017 - uTime * 1.15 + p.y * 0.011) * 0.42;',
        '  float w3 = cos(p.y * 0.027 + uTime * 1.42 + p.x * 0.0035) * 0.2;',
        '  return (w1 + w2 + w3) * uAmp;',
        '}',
        'void main() {',
        '  vec3 pos = position;',
        '  float h = waveH(pos.xy);',
        '  pos.z += h;',
        '  float e = 2.0;',
        '  float dx = waveH(pos.xy + vec2(e, 0.0)) - h;',
        '  float dy = waveH(pos.xy + vec2(0.0, e)) - h;',
        '  vec3 nLocal = normalize(vec3(-dx / e, -dy / e, 1.0));',
        '  vNormalW = normalize(mat3(modelMatrix) * nLocal);',
        '  vec4 wp = modelMatrix * vec4(pos, 1.0);',
        '  vWorldPos = wp.xyz;',
        '  vec4 mvPosition = viewMatrix * wp;',
        '  gl_Position = projectionMatrix * mvPosition;',
        '  #include <fog_vertex>',
        '}'
      ].join('\n'),
      fragmentShader: [
        'uniform vec3 uDeep;',
        'uniform vec3 uShallow;',
        'uniform vec3 uSky;',
        'uniform vec3 uSunDir;',
        'uniform float uTime;',
        'varying vec3 vWorldPos;',
        'varying vec3 vNormalW;',
        '#include <fog_pars_fragment>',
        'void main() {',
        '  vec3 N = normalize(vNormalW);',
        '  vec3 V = normalize(cameraPosition - vWorldPos);',
        '  vec3 L = normalize(uSunDir);',
        '  float diff = max(dot(N, L), 0.0);',
        '  float fres = pow(1.0 - max(dot(N, V), 0.0), 3.0);',
        '  float bands = sin(vWorldPos.x * 0.021 + uTime * 1.3) * sin(vWorldPos.z * 0.017 - uTime * 1.1);',
        '  vec3 col = mix(uDeep, uShallow, clamp(diff * 0.62 + 0.22, 0.0, 1.0));',
        '  col += uSky * fres * 0.34;',
        '  col += vec3(0.6, 0.85, 0.9) * max(bands, 0.0) * 0.022;',
        '  gl_FragColor = vec4(col, 1.0);',
        '  #include <fog_fragment>',
        '}'
      ].join('\n')
    });
    mat.userData.uniforms = uniforms;
    return mat;
  }

  function buildWater() {
    const geo = new THREE.PlaneGeometry(14000, 14000, 150, 150);
    const mat = makeWaterMaterial({});
    waterUniforms = mat.userData.uniforms;
    waterMesh = new THREE.Mesh(geo, mat);
    waterMesh.rotation.x = -PI / 2;
    waterMesh.position.set(3000, 0, 3000);
    waterMesh.receiveShadow = false;
    scene.add(waterMesh);
  }

  function buildRiverWater(map) {
    const river = map.river;
    if (!river) return;
    const bedGeo = new THREE.ShapeGeometry(shapeFromPoints(river.points, 1.07, river.cx, river.cy));
    bedGeo.rotateX(-PI / 2);
    const bed = new THREE.Mesh(bedGeo, new THREE.MeshStandardMaterial({
      color: 0x6c5f42, roughness: 1, metalness: 0
    }));
    bed.position.y = 0.06;
    bed.receiveShadow = true;
    worldGroup.add(bed);

    const shoreGeo = new THREE.ShapeGeometry(shapeFromPoints(river.points, 1.025, river.cx, river.cy));
    shoreGeo.rotateX(-PI / 2);
    const shore = new THREE.Mesh(shoreGeo, new THREE.MeshStandardMaterial({
      color: 0xb6a273, roughness: 1, metalness: 0
    }));
    shore.position.y = 0.14;
    shore.receiveShadow = true;
    worldGroup.add(shore);

    const waterGeo = new THREE.ShapeGeometry(shapeFromPoints(river.points, 1, river.cx, river.cy));
    waterGeo.rotateX(-PI / 2);
    const wmat = makeWaterMaterial({
      amp: 1.35, deep: 0x0a2b37, shallow: 0x1d5a6a, sky: 0x8fb7c2
    });
    waterUniforms = wmat.userData.uniforms;
    const water = new THREE.Mesh(waterGeo, wmat);
    water.position.y = 0.32;
    worldGroup.add(water);
  }

  function buildBridges(map) {
    if (!map.bridges || !map.bridges.length) return;
    const stone = new THREE.MeshStandardMaterial({ color: 0x7b776d, roughness: 0.95, metalness: 0.03 });
    const wood = new THREE.MeshStandardMaterial({ color: 0x8b6c46, roughness: 0.92, metalness: 0.02 });
    const rail = new THREE.MeshStandardMaterial({ color: 0x5d4c36, roughness: 0.95 });
    for (const b of map.bridges) {
      const group = new THREE.Group();
      const deck = new THREE.Mesh(new THREE.BoxGeometry(b.w, 1.7, b.d), stone);
      deck.position.y = 0.9;
      deck.castShadow = true;
      deck.receiveShadow = true;
      group.add(deck);
      const planks = 5;
      for (let i = 0; i < planks; i++) {
        const plank = new THREE.Mesh(new THREE.BoxGeometry(b.w * 0.97, 0.24, b.d / planks * 0.82), wood);
        plank.position.set(0, 1.8, -b.d / 2 + (i + 0.5) * (b.d / planks));
        group.add(plank);
      }
      for (const side of [-1, 1]) {
        const beam = new THREE.Mesh(new THREE.BoxGeometry(b.w, 1.8, 1.4), rail);
        beam.position.set(0, 2.6, side * (b.d / 2 - 0.7));
        group.add(beam);
        for (let x = -b.w / 2 + 8; x <= b.w / 2 - 8; x += 18) {
          const post = new THREE.Mesh(new THREE.BoxGeometry(1.2, 3.4, 1.2), rail);
          post.position.set(x, 3.4, side * (b.d / 2 - 0.7));
          group.add(post);
        }
      }
      for (const side of [-1, 1]) {
        for (let x = -b.w / 2 + 20; x <= b.w / 2 - 20; x += 44) {
          const pier = new THREE.Mesh(new THREE.CylinderGeometry(3.2, 4.2, 7, 8), stone);
          pier.position.set(x, -2.4, side * (b.d / 2 - 5));
          group.add(pier);
        }
      }
      group.position.set(b.x, 0, b.y);
      worldGroup.add(group);
    }
  }

  function buildGround() {
    const geo = new THREE.PlaneGeometry(14000, 14000, 1, 1);
    const mat = new THREE.MeshStandardMaterial({
      map: textures.ground,
      color: 0xffffff,
      roughness: 1,
      metalness: 0
    });
    const ground = new THREE.Mesh(geo, mat);
    ground.rotation.x = -PI / 2;
    ground.position.set(3000, 0, 3000);
    ground.receiveShadow = true;
    scene.add(ground);
    groundMesh = ground;
    const MW = (curBattle && curBattle.map && curBattle.map.width) || 6000;
    const MH = (curBattle && curBattle.map && curBattle.map.height) || 6000;
    const gridMat = new THREE.LineBasicMaterial({ color: 0x2c3922, transparent: true, opacity: 0.28 });
    const border = new THREE.LineLoop(
      new THREE.BufferGeometry().setFromPoints([
        new THREE.Vector3(40, 0.35, 40),
        new THREE.Vector3(MW - 40, 0.35, 40),
        new THREE.Vector3(MW - 40, 0.35, MH - 40),
        new THREE.Vector3(40, 0.35, MH - 40)
      ]),
      gridMat
    );
    scene.add(border);
  }

  let groundMesh = null;

  /* ------------------------------------------------------------------ */
  /* DÜNYA                                                              */
  /* ------------------------------------------------------------------ */
  R.buildWorld = function (battle) {
    if (!renderer) R.init(battle.canvas);
    if (!renderer) return;
    removeFxGroup();
    if (sunLight) {
      scene.remove(sunLight);
      if (sunTarget) scene.remove(sunTarget);
      sunLight = null;
      sunTarget = null;
    }
    clearSceneExtras();
    curBattle = battle;
    time = 0;
    vehicleSerial = 0;
    vehicleRecs.clear();
    projectileRecs.clear();
    particleRecs.clear();
    wreckRecs.clear();
    zoneRecs = [];
    flagRecs = [];
    cloudRecs = [];
    debrisAnims = [];
    trailSprites = [];
    ambientSprites = [];
    minimapBase = null;
    minimapBattle = null;
    buildingMesh = null;

    scene.fog = new THREE.Fog(battle.map.mode === 'naval' ? 0x7893a0 : 0xa7b49c, 1800, 7600);
    scene.background = new THREE.Color(battle.map.mode === 'naval' ? 0x07131b : 0x8fa591);

    buildSky(battle.map.mode === 'naval');
    buildLights(battle.map.mode === 'naval');
    worldGroup = new THREE.Group();
    scene.add(worldGroup);
    fxGroup = new THREE.Group();
    scene.add(fxGroup);

    if (battle.map.mode === 'naval') buildWater();
    else {
      buildGround();
      if (battle.map.mode === 'mixed') buildRiverWater(battle.map);
    }

    buildMapScenery(battle);
    buildZones(battle);
    buildBaseCamps(battle);
    buildBases(battle);
    buildClouds(battle.map.mode === 'naval');
    R.syncCamera(battle, 1);
    for (const v of battle.vehicles) ensureVehicle(v, battle);
  };

  function clearSceneExtras() {
    if (!scene) return;
    for (let i = scene.children.length - 1; i >= 0; i--) {
      const c = scene.children[i];
      if (c === worldGroup || c === fxGroup) continue;
      scene.remove(c);
      disposeObject(c);
    }
  }

  /* ------------------------------------------------------------------ */
  /* HARİTA: ADALAR, GÖLLER, BİNALAR, AĞAÇLAR                            */
  /* ------------------------------------------------------------------ */
  function shapeFromPoints(points, scale, cx, cy) {
    const shape = new THREE.Shape();
    points.forEach((p, i) => {
      const x = cx + (p.x - cx) * scale;
      const y = cy + (p.y - cy) * scale;
      if (i === 0) shape.moveTo(x, -y);
      else shape.lineTo(x, -y);
    });
    shape.closePath();
    return shape;
  }

  function extrudeIsland(isl, opt) {
    const shape = shapeFromPoints(isl.points, opt.scale || 1, isl.cx, isl.cy);
    const geo = new THREE.ExtrudeGeometry(shape, {
      depth: opt.height,
      bevelEnabled: !!opt.bevel,
      bevelThickness: opt.bevel ? 2 : 0,
      bevelSize: opt.bevel ? 2 : 0,
      bevelSegments: 1,
      curveSegments: 1
    });
    geo.rotateX(-PI / 2);
    const matTop = new THREE.MeshStandardMaterial({
      color: opt.top, roughness: 0.96, metalness: 0.02
    });
    const matSide = new THREE.MeshStandardMaterial({
      color: opt.side, roughness: 1, metalness: 0.02
    });
    const mesh = new THREE.Mesh(geo, [matTop, matSide]);
    mesh.position.y = opt.y || 0;
    mesh.receiveShadow = true;
    mesh.castShadow = false;
    return mesh;
  }

  function islandTopY(isl, battle) {
    return battle && battle.map.mode === 'naval' ? (isl.rock ? 15 : ISLAND_H) : 0;
  }

  function islandTopHeight(isl, battle) {
    if (isl.height) return isl.height;
    return battle && battle.map.mode === 'naval' ? (isl.rock ? 15 : ISLAND_H) : 0;
  }

  function buildIsland(isl, battle) {
    const group = new THREE.Group();
    const rock = !!isl.rock;
    const topY = islandTopHeight(isl, battle);
    const shallowGeo = new THREE.ShapeGeometry(shapeFromPoints(isl.points, 1.24, isl.cx, isl.cy));
    shallowGeo.rotateX(-PI / 2);
    const shallow = new THREE.Mesh(shallowGeo, new THREE.MeshBasicMaterial({
      color: rock ? 0x2c6272 : 0x2f7f92,
      transparent: true,
      opacity: 0.28,
      depthWrite: false
    }));
    shallow.position.y = 0.16;
    group.add(shallow);
    if (!rock) {
      const skirt = extrudeIsland(isl, {
        scale: 1.075, height: 3.2, top: 0xc7b07a, side: 0x9b8458, y: 0
      });
      group.add(skirt);
      const sand = extrudeIsland(isl, {
        scale: 1.04, height: 4.2, top: 0xd3bd86, side: 0xb49d6c, y: 0
      });
      group.add(sand);
    }
    const land = extrudeIsland(isl, {
      scale: 1, height: Math.max(0.4, topY),
      top: rock ? 0x6f746c : 0x5b6d40,
      side: rock ? 0x565b53 : 0x6b5a3d,
      bevel: false
    });
    group.add(land);
    if (!rock) addIslandDetails(group, isl, battle, topY);
    worldGroup.add(group);
    isl._3dTop = topY;
  }

  function addIslandDetails(group, isl, battle, topY) {
    const rng = U.mulberry32(Math.round(isl.cx * 7 + isl.cy * 13));
    const top = topY || 0;
    for (let i = 0; i < 26; i++) {
      const a = rng() * TAU;
      const rad = Math.sqrt(rng()) * isl.r * 0.78;
      const x = isl.cx + Math.cos(a) * rad;
      const y = isl.cy + Math.sin(a) * rad;
      if (!U.pointInPoly(x, y, isl.points)) continue;
      const geo = new THREE.CircleGeometry(isl.r * (0.03 + rng() * 0.09), 10);
      const mat = new THREE.MeshStandardMaterial({
        color: rng() < 0.5 ? 0x667a45 : 0x4f6434,
        roughness: 1,
        transparent: true,
        opacity: 0.55
      });
      const m = new THREE.Mesh(geo, mat);
      m.rotation.x = -PI / 2;
      m.rotation.z = a;
      m.position.set(x, top + 0.16, y);
      group.add(m);
    }
  }

  function buildMapScenery(battle) {
    const map = battle.map;
    if (map.mode === 'naval' || map.mode === 'mixed') {
      for (const isl of map.islands) buildIsland(isl, battle);
    }
    if (map.mode === 'ground') buildLakes(map);
    if (map.mode === 'mixed') buildBridges(map);
    buildRoads(map, battle);
    buildFields(map, battle);
    buildBuildings(map, battle);
    buildTrees(map, battle);
    buildDocks(map, battle);
  }

  function buildLakes(map) {
    for (const lake of map.lakes) {
      const sandShape = shapeFromPoints(lake.points, 1.055, lake.cx, lake.cy);
      const sandGeo = new THREE.ShapeGeometry(sandShape);
      sandGeo.rotateX(-PI / 2);
      const sand = new THREE.Mesh(sandGeo, new THREE.MeshStandardMaterial({
        color: 0xbaa87a, roughness: 1
      }));
      sand.position.y = 0.24;
      sand.receiveShadow = true;
      worldGroup.add(sand);
      const waterShape = shapeFromPoints(lake.points, 1, lake.cx, lake.cy);
      const waterGeo = new THREE.ShapeGeometry(waterShape);
      waterGeo.rotateX(-PI / 2);
      const waterMat = new THREE.MeshStandardMaterial({
        color: 0x1c566b, roughness: 0.18, metalness: 0.35,
        transparent: true, opacity: 0.94
      });
      const water = new THREE.Mesh(waterGeo, waterMat);
      water.position.y = 0.5;
      worldGroup.add(water);
    }
  }

  function makeRibbon(pts, width, y, color, opacity) {
    if (!pts || pts.length < 2) return null;
    const pts3 = pts.map(p => new THREE.Vector3(p.x, y, p.y));
    const curve = new THREE.CatmullRomCurve3(pts3, false, 'catmullrom', 0.35);
    const len = curve.getLength();
    const n = Math.max(10, Math.min(90, Math.floor(len / 25)));
    const positions = [];
    const indices = [];
    for (let i = 0; i <= n; i++) {
      const t = i / n;
      const p = curve.getPoint(t);
      const tan = curve.getTangent(t);
      const nx = -tan.z;
      const nz = tan.x;
      const l = Math.sqrt(nx * nx + nz * nz) || 1;
      const w = width / 2;
      positions.push(p.x + nx / l * w, p.y, p.z + nz / l * w);
      positions.push(p.x - nx / l * w, p.y, p.z - nz / l * w);
      if (i < n) {
        const a = i * 2;
        indices.push(a, a + 1, a + 2, a + 1, a + 3, a + 2);
      }
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    geo.setIndex(indices);
    geo.computeVertexNormals();
    const mat = new THREE.MeshStandardMaterial({
      color: color, roughness: 0.98, metalness: 0,
      transparent: opacity !== undefined && opacity < 1,
      opacity: opacity === undefined ? 1 : opacity,
      depthWrite: opacity === undefined || opacity >= 1
    });
    const mesh = new THREE.Mesh(geo, mat);
    mesh.receiveShadow = true;
    return mesh;
  }

  function buildRoads(map, battle) {
    if (map.mode === 'naval') return;
    for (const road of map.roads) {
      const r = makeRibbon(road, 23, 0.42, 0xa18f68, 1);
      if (r) worldGroup.add(r);
      const e = makeRibbon(road, 2.2, 0.45, 0xe2d4ac, 0.32);
      if (e) worldGroup.add(e);
    }
    for (const town of map.towns) {
      const geo = new THREE.CircleGeometry(66, 28);
      const m = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({
        color: 0xa9976c, roughness: 1
      }));
      m.rotation.x = -PI / 2;
      m.position.set(town.x, 0.34, town.y);
      m.receiveShadow = true;
      worldGroup.add(m);
    }
  }

  function buildFields(map, battle) {
    if (map.mode === 'naval') return;
    for (const f of map.fields) {
      const geo = new THREE.PlaneGeometry(f.w, f.h);
      const mat = new THREE.MeshStandardMaterial({
        color: new THREE.Color(f.color),
        roughness: 1,
        polygonOffset: true,
        polygonOffsetFactor: -1
      });
      const m = new THREE.Mesh(geo, mat);
      m.rotation.x = -PI / 2;
      m.rotation.z = -f.angle;
      m.position.set(f.x, 0.3, f.y);
      m.receiveShadow = true;
      worldGroup.add(m);
    }
  }

  function buildingBaseY(b, battle) {
    if (battle.map.surfaceY) return battle.map.surfaceY(b.x, b.y);
    if (battle.map.mode === 'naval') {
      for (const isl of battle.map.islands) {
        if (b.x >= isl.bounds.minX && b.x <= isl.bounds.maxX && b.y >= isl.bounds.minY && b.y <= isl.bounds.maxY &&
            U.pointInPoly(b.x, b.y, isl.points)) return isl.rock ? 15 : ISLAND_H;
      }
    }
    return 0;
  }

  function buildBuildings(map, battle) {
    if (!map.buildings.length) return;
    const boxGeo = new THREE.BoxGeometry(1, 1, 1);
    const wallMat = new THREE.MeshStandardMaterial({ roughness: 0.88, metalness: 0.04 });
    const roofMat = new THREE.MeshStandardMaterial({ roughness: 0.8, metalness: 0.06 });
    const walls = new THREE.InstancedMesh(boxGeo, wallMat, map.buildings.length);
    const roofs = new THREE.InstancedMesh(boxGeo, roofMat, map.buildings.length);
    walls.castShadow = true;
    walls.receiveShadow = true;
    roofs.castShadow = true;
    roofs.receiveShadow = true;
    const dummy = new THREE.Object3D();
    const color = new THREE.Color();
    map.buildings.forEach((b, i) => {
      b._idx = i;
      const rng = U.mulberry32(Math.round(b.x * 17 + b.y * 31));
      const base = buildingBaseY(b, battle);
      const hgt = (b.w > 44 ? 18 : 9) + rng() * (b.w > 44 ? 16 : 8);
      dummy.position.set(b.x, base + hgt / 2, b.y);
      dummy.rotation.set(0, -b.angle, 0);
      dummy.scale.set(b.w, hgt, b.h);
      dummy.updateMatrix();
      walls.setMatrixAt(i, dummy.matrix);
      walls.setColorAt(i, color.set(b.wall));
      dummy.position.set(b.x, base + hgt + 0.8, b.y);
      dummy.scale.set(b.w * 1.04, 1.6, b.h * 1.04);
      dummy.updateMatrix();
      roofs.setMatrixAt(i, dummy.matrix);
      roofs.setColorAt(i, color.set(b.roof));
    });
    walls.instanceMatrix.needsUpdate = true;
    roofs.instanceMatrix.needsUpdate = true;
    if (walls.instanceColor) walls.instanceColor.needsUpdate = true;
    if (roofs.instanceColor) roofs.instanceColor.needsUpdate = true;
    worldGroup.add(walls);
    worldGroup.add(roofs);
    buildingMesh = { walls, roofs, map, dummy };
  }

  /* Yıkılan binayı sahneden kaldırır, yerine enkaz bırakır */
  R.destroyBuilding = function (b, battle) {
    if (!buildingMesh || !b || buildingMesh.map !== battle.map || b._idx === undefined) return;
    const dummy = buildingMesh.dummy;
    dummy.position.set(b.x, -600, b.y);
    dummy.rotation.set(0, 0, 0);
    dummy.scale.set(0.0001, 0.0001, 0.0001);
    dummy.updateMatrix();
    buildingMesh.walls.setMatrixAt(b._idx, dummy.matrix);
    buildingMesh.roofs.setMatrixAt(b._idx, dummy.matrix);
    buildingMesh.walls.instanceMatrix.needsUpdate = true;
    buildingMesh.roofs.instanceMatrix.needsUpdate = true;
    if (!worldGroup) return;
    const base = buildingBaseY(b, battle);
    const mat = new THREE.MeshStandardMaterial({ color: 0x4b4439, roughness: 1 });
    const rub = new THREE.Mesh(new THREE.BoxGeometry(b.w * 1.04, 2.6, b.h * 1.04), mat);
    rub.position.set(b.x, base + 1.3, b.y);
    rub.rotation.y = -b.angle;
    rub.receiveShadow = true;
    worldGroup.add(rub);
    const chunkMat = new THREE.MeshStandardMaterial({ color: 0x655c4d, roughness: 1 });
    for (let i = 0; i < 4; i++) {
      const sz = 3 + Math.random() * 4;
      const chunk = new THREE.Mesh(new THREE.BoxGeometry(sz, sz * 0.6, sz), chunkMat);
      const a = Math.random() * TAU;
      const d = Math.max(b.w, b.h) * (0.35 + Math.random() * 0.35);
      chunk.position.set(b.x + Math.cos(a) * d, base + sz * 0.3, b.y + Math.sin(a) * d);
      chunk.rotation.y = Math.random() * TAU;
      worldGroup.add(chunk);
    }
  };

  function buildTrees(map, battle) {
    if (!map.trees.length) return;
    const n = map.trees.length;
    const trunkGeo = new THREE.CylinderGeometry(0.28, 0.4, 1, 5);
    const leafGeo = new THREE.ConeGeometry(1, 2.5, 6);
    const trunkMat = new THREE.MeshStandardMaterial({ color: 0x4b3a26, roughness: 1 });
    const leafMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.92, metalness: 0 });
    const trunks = new THREE.InstancedMesh(trunkGeo, trunkMat, n);
    const leaves = new THREE.InstancedMesh(leafGeo, leafMat, n);
    trunks.castShadow = true;
    trunks.receiveShadow = true;
    leaves.castShadow = true;
    leaves.receiveShadow = true;
    const dummy = new THREE.Object3D();
    const color = new THREE.Color();
    map.trees.forEach((t, i) => {
      const base = battle.map.surfaceY ? battle.map.surfaceY(t.x, t.y) : (battle.map.mode === 'naval' ? ISLAND_H : 0);
      const h = t.r * 1.7;
      dummy.position.set(t.x, base + h * 0.28, t.y);
      dummy.rotation.set(0, hash2(t.x, t.y) * TAU, 0);
      dummy.scale.set(t.r * 0.26, h * 0.58, t.r * 0.26);
      dummy.updateMatrix();
      trunks.setMatrixAt(i, dummy.matrix);
      dummy.position.set(t.x, base + h * 0.82, t.y);
      dummy.scale.set(t.r * 1.0, h * 0.66, t.r * 1.0);
      dummy.updateMatrix();
      leaves.setMatrixAt(i, dummy.matrix);
      leaves.setColorAt(i, color.set(t.dark ? 0x2f4a2a : 0x4d6c37));
    });
    trunks.instanceMatrix.needsUpdate = true;
    leaves.instanceMatrix.needsUpdate = true;
    if (leaves.instanceColor) leaves.instanceColor.needsUpdate = true;
    worldGroup.add(trunks);
    worldGroup.add(leaves);
  }

  function buildDocks(map, battle) {
    if (!map.docks.length) return;
    const wood = new THREE.MeshStandardMaterial({ color: 0x6d5438, roughness: 0.9 });
    const lightWood = new THREE.MeshStandardMaterial({ color: 0x92754b, roughness: 0.9 });
    for (const d of map.docks) {
      const group = new THREE.Group();
      const deck = new THREE.Mesh(new THREE.BoxGeometry(d.width, 1.6, d.len), wood);
      deck.position.set(0, 2.4, d.len / 2);
      deck.castShadow = true;
      deck.receiveShadow = true;
      group.add(deck);
      for (let z = 8; z < d.len; z += 18) {
        const plank = new THREE.Mesh(new THREE.BoxGeometry(d.width * 0.94, 0.5, 2.2), lightWood);
        plank.position.set(0, 3.3, z);
        group.add(plank);
      }
      for (const side of [-1, 1]) {
        for (let z = 12; z < d.len; z += 34) {
          const post = new THREE.Mesh(new THREE.CylinderGeometry(1.2, 1.4, 10, 6), wood);
          post.position.set(side * d.width * 0.42, -1.2, z);
          group.add(post);
        }
      }
      const baseY = battle.map.surfaceY ? battle.map.surfaceY(d.x, d.y) : 0;
      group.position.set(d.x, baseY, d.y);
      group.rotation.y = -d.angle;
      worldGroup.add(group);
    }
  }

  /* ------------------------------------------------------------------ */
  /* BÖLGELER, BAYRAKLAR, ÜSLER, BULUTLAR                                */
  /* ------------------------------------------------------------------ */
  function buildZoneRing(zone, battle) {
    const baseY = battle.map.surfaceY ? battle.map.surfaceY(zone.x, zone.y) : 0;
    const y = baseY + 0.55;
    const ringGeo = new THREE.RingGeometry(zone.r - 10, zone.r, 96);
    const ringMat = new THREE.MeshBasicMaterial({
      color: NEUTRAL_COLOR,
      transparent: true,
      opacity: 0.5,
      side: THREE.DoubleSide,
      depthWrite: false,
      blending: THREE.AdditiveBlending
    });
    const ring = new THREE.Mesh(ringGeo, ringMat);
    ring.rotation.x = -PI / 2;
    ring.position.set(zone.x, y, zone.y);
    worldGroup.add(ring);
    const innerGeo = new THREE.RingGeometry(10, 16, 32);
    const innerMat = new THREE.MeshBasicMaterial({
      color: NEUTRAL_COLOR, transparent: true, opacity: 0.35,
      side: THREE.DoubleSide, depthWrite: false, blending: THREE.AdditiveBlending
    });
    const inner = new THREE.Mesh(innerGeo, innerMat);
    inner.rotation.x = -PI / 2;
    inner.position.set(zone.x, y, zone.y);
    worldGroup.add(inner);
    const beamGeo = new THREE.CylinderGeometry(16, 28, 150, 20, 1, true);
    const beamMat = new THREE.MeshBasicMaterial({
      color: NEUTRAL_COLOR, transparent: true, opacity: 0.055,
      depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending
    });
    const beam = new THREE.Mesh(beamGeo, beamMat);
    beam.position.set(zone.x, baseY + 75, zone.y);
    worldGroup.add(beam);
    const tex = makeLabelTexture(zone.id, '#e8f4fa', zone.name);
    const spriteMat = new THREE.SpriteMaterial({
      map: tex, transparent: true, depthWrite: false, opacity: 0.9
    });
    const sprite = new THREE.Sprite(spriteMat);
    sprite.scale.set(88, 55, 1);
    sprite.position.set(zone.x, baseY + 96, zone.y);
    worldGroup.add(sprite);
    zoneRecs.push({
      zone, ring, inner, beam, sprite,
      ringMat, innerMat, beamMat, spriteMat,
      color: new THREE.Color(NEUTRAL_COLOR),
      target: new THREE.Color(NEUTRAL_COLOR),
      baseY: baseY,
      pulse: Math.random() * TAU
    });
  }

  function buildZoneFlag(zone, battle) {
    let x = zone.x;
    let y = zone.y;
    let baseY = battle.map.surfaceY ? battle.map.surfaceY(x, y) + 0.4 : 0.4;
    const town = battle.map.towns.find(t => t.zoneId === zone.id);
    if (town) {
      x = town.flag ? town.flag.x : town.x;
      y = town.flag ? town.flag.y : town.y;
      if (battle.map.surfaceY) baseY = battle.map.surfaceY(x, y) + 0.4;
      else if (battle.map.mode === 'naval') baseY = ISLAND_H + 0.2;
    }
    const pole = new THREE.Mesh(
      new THREE.CylinderGeometry(0.8, 1.1, 46, 8),
      new THREE.MeshStandardMaterial({ color: 0xb9c3c8, metalness: 0.65, roughness: 0.38 })
    );
    pole.position.set(x, baseY + 23, y);
    pole.castShadow = true;
    worldGroup.add(pole);
    const flagGeo = new THREE.PlaneGeometry(24, 14, 6, 3);
    const flagMat = new THREE.MeshStandardMaterial({
      color: NEUTRAL_COLOR, side: THREE.DoubleSide, roughness: 0.85,
      emissive: new THREE.Color(NEUTRAL_COLOR), emissiveIntensity: 0.12
    });
    const flag = new THREE.Mesh(flagGeo, flagMat);
    flag.position.set(x + 12, baseY + 39, y);
    flag.castShadow = true;
    worldGroup.add(flag);
    const rec = { zone, flag, flagMat, pole, baseX: x, baseY: baseY + 39, baseZ: y, phase: Math.random() * TAU };
    flagRecs.push(rec);
    return rec;
  }

  function buildZones(battle) {
    for (const zone of battle.zones) {
      buildZoneRing(zone, battle);
      buildZoneFlag(zone, battle);
    }
  }

  function buildBaseCamps(battle) {
    const mk = (spawn, team) => {
      const color = teamColor3(team);
      const y = battle.map.mode === 'naval' ? 0.4 : 0.35;
      const baseGround = battle.map.surfaceY ? battle.map.surfaceY(spawn.x, spawn.y) : 0;
      const ringMat = new THREE.MeshBasicMaterial({
        color: color, transparent: true, opacity: 0.28,
        side: THREE.DoubleSide, depthWrite: false, blending: THREE.AdditiveBlending
      });
      const ring = new THREE.Mesh(new THREE.RingGeometry(175, 190, 72), ringMat);
      ring.rotation.x = -PI / 2;
      ring.position.set(spawn.x, baseGround + y, spawn.y);
      worldGroup.add(ring);
      if (battle.map.mode !== 'naval') {
        const tentMat = new THREE.MeshStandardMaterial({ color: 0x6e7258, roughness: 0.95 });
        for (let i = 0; i < 10; i++) {
          const a = (i / 10) * TAU;
          const rad = 85 + (i % 3) * 30;
          const x = spawn.x + Math.cos(a) * rad;
          const z = spawn.y + Math.sin(a) * rad;
          const base = battle.map.surfaceY ? battle.map.surfaceY(x, z) : 0;
          const tent = new THREE.Mesh(new THREE.BoxGeometry(24, 5, 34), tentMat);
          tent.position.set(x, base + 2.5, z);
          tent.rotation.y = -a + PI / 2;
          tent.castShadow = true;
          worldGroup.add(tent);
          const roof = new THREE.Mesh(new THREE.ConeGeometry(20, 8, 4), tentMat);
          roof.position.set(x, base + 9, z);
          roof.rotation.y = -a + PI / 4;
          worldGroup.add(roof);
        }
      } else {
        const buoyMat = new THREE.MeshStandardMaterial({
          color: color, emissive: new THREE.Color(color), emissiveIntensity: 0.55, roughness: 0.6
        });
        for (let i = 0; i < 8; i++) {
          const a = (i / 8) * TAU;
          const b = new THREE.Mesh(new THREE.CylinderGeometry(2.2, 3, 7, 8), buoyMat);
          b.position.set(spawn.x + Math.cos(a) * 168, 3, spawn.y + Math.sin(a) * 168);
          worldGroup.add(b);
        }
      }
      const flag = buildZoneFlag({ x: spawn.x, y: spawn.y, id: team === 'blue' ? 'B' : 'R', name: '' }, battle);
      if (flag) {
        flag.baseX = spawn.x;
        flag.baseZ = spawn.y;
        flag.forceTeam = team;
        flag.flagMat.color.setHex(color);
      }
    };
    mk(battle.map.spawns.blue, 'blue');
    mk(battle.map.spawns.red, 'red');
  }

  /* Askeri üs: piyade ordularının çıktığı tahkimatlı kamp */
  function buildBases(battle) {
    if (!battle.map.bases) return;
    for (const base of battle.map.bases) {
      const gy = battle.map.surfaceY ? battle.map.surfaceY(base.x, base.y) : 0;
      const R = base.r;
      const grp = new THREE.Group();
      grp.position.set(base.x, gy, base.y);
      worldGroup.add(grp);

      const color = teamColor3(base.team);
      const wallMat = mat(0x6a6f63, { roughness: 0.95, metalness: 0.05 });
      const roofMat = mat(0x474c44, { roughness: 0.9 });
      const sandMat = mat(0x8b8159, { roughness: 1 });
      const gate = Math.atan2(3000 - base.y, 3000 - base.x);

      // Çevre duvarı (giriş açıklığı ile)
      for (let i = 0; i < 26; i++) {
        const a = (i / 26) * U.TAU;
        let d = Math.atan2(Math.sin(a - gate), Math.cos(a - gate));
        if (Math.abs(d) < 0.4) continue;
        const x = Math.cos(a) * R;
        const z = Math.sin(a) * R;
        addBox(grp, R * 0.28, 6.5, 3.6, x, 3.2, z, wallMat, -a + Math.PI / 2);
      }
      // Kışla binaları
      const barracks = [[-R * 0.34, -R * 0.3], [R * 0.3, -R * 0.26], [-R * 0.08, R * 0.42]];
      for (const bp of barracks) {
        addBox(grp, 44, 12, 26, bp[0], 6, bp[1], wallMat);
        addBox(grp, 50, 3, 30, bp[0], 13, bp[1], roofMat);
      }
      // Gözetleme kuleleri
      for (const tp of [[-R * 0.84, -R * 0.84], [R * 0.84, R * 0.84]]) {
        addBox(grp, 10, 26, 10, tp[0], 13, tp[1], wallMat);
        addBox(grp, 15, 4, 15, tp[0], 28, tp[1], roofMat);
      }
      // Kum torbaları
      for (let i = 0; i < 12; i++) {
        const a = (i / 12) * U.TAU;
        addBox(grp, 10, 3.4, 6, Math.cos(a) * R * 1.08, 1.7, Math.sin(a) * R * 1.08, sandMat, -a + Math.PI / 2);
      }
      // Bayrak
      const flagRec = buildZoneFlag({ x: base.x, y: base.y, id: base.team === 'blue' ? 'B' : 'R', name: '' }, battle);
      if (flagRec) {
        flagRec.baseX = base.x;
        flagRec.baseZ = base.y;
        flagRec.forceTeam = base.team;
        flagRec.flagMat.color.setHex(color);
      }
    }
  }

  function buildClouds(naval) {
    cloudGroup = new THREE.Group();
    scene.add(cloudGroup);
    const tex = textures.smoke;
    for (let i = 0; i < 26; i++) {
      const grp = new THREE.Group();
      const count = 2 + Math.floor(Math.random() * 4);
      for (let j = 0; j < count; j++) {
        const mat = new THREE.SpriteMaterial({
          map: tex,
          color: naval ? 0xaebec4 : 0xf0f2e8,
          transparent: true,
          opacity: 0.13 + Math.random() * 0.1,
          depthWrite: false,
          fog: true
        });
        const sp = new THREE.Sprite(mat);
        const s = 160 + Math.random() * 220;
        sp.scale.set(s, s * 0.42, 1);
        sp.position.set(rnd(-300, 300), rnd(-40, 40), rnd(-160, 160));
        grp.add(sp);
      }
      grp.position.set(rnd(0, 6000), rnd(620, 950), rnd(0, 6000));
      cloudGroup.add(grp);
      cloudRecs.push({ grp, sx: grp.position.x, speed: rnd(3, 9), phase: Math.random() * TAU });
    }
  }

  /* ------------------------------------------------------------------ */
  /* ARAÇ MODELLERİ                                                     */
  /* ------------------------------------------------------------------ */
  function mat(color, opts) {
    return new THREE.MeshStandardMaterial(Object.assign({
      color: color,
      roughness: 0.72,
      metalness: 0.18
    }, opts || {}));
  }

  function addBox(group, w, h, d, x, y, z, material, rotY) {
    const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), material);
    m.position.set(x, y, z);
    if (rotY) m.rotation.y = rotY;
    m.castShadow = true;
    m.receiveShadow = true;
    group.add(m);
    return m;
  }

  function addCyl(group, r1, r2, h, seg, x, y, z, material, axis) {
    const m = new THREE.Mesh(new THREE.CylinderGeometry(r1, r2, h, seg || 12), material);
    if (axis === 'x') m.rotation.z = -PI / 2;
    else if (axis === 'z') m.rotation.x = PI / 2;
    m.position.set(x, y, z);
    m.castShadow = true;
    m.receiveShadow = true;
    group.add(m);
    return m;
  }

  function addTeamFlag(group, team, x, y, z, scale) {
    const s = scale || 1;
    const pole = addCyl(group, 0.25 * s, 0.25 * s, 9 * s, 5, x, y + 4.5 * s, z,
      mat(0x9aa5ab, { metalness: 0.7, roughness: 0.35 }));
    const flagMat = new THREE.MeshBasicMaterial({
      color: teamColor3(team), side: THREE.DoubleSide
    });
    const flag = new THREE.Mesh(new THREE.PlaneGeometry(5.4 * s, 3.2 * s), flagMat);
    flag.position.set(x + 2.7 * s, y + 7.6 * s, z);
    group.add(flag);
    return { pole, flag, flagMat };
  }

  function collectMats(group, rec) {
    group.traverse(o => {
      if (!o.material) return;
      const mats = Array.isArray(o.material) ? o.material : [o.material];
      for (const m of mats) {
        if (m && m.isMeshStandardMaterial && rec.flashMats.indexOf(m) < 0) {
          rec.flashMats.push(m);
        }
      }
    });
  }

  function buildShipModel(v, rec) {
    const def = v.def;
    const skin = v.skin || GameData.skinFor('ships', 'std');
    const variant = def.modelVariant || 'corvette';
    const L = def.length;
    const B = def.beam;
    const hullH = Math.max(8, B * 0.3);
    const group = rec.tilt;
    const hullMat = mat(skin.hull, { roughness: 0.62, metalness: 0.32 });
    const deckMat = mat(skin.deck, { roughness: 0.88, metalness: 0.12 });
    const turretMat = mat(skin.turret, { roughness: 0.6, metalness: 0.35 });
    const accentMat = mat(skin.accent, { roughness: 0.5, metalness: 0.5 });
    const darkMat = mat(0x22282c, { roughness: 0.7, metalness: 0.45 });

    // Variant-specific hull shape
    const shape = new THREE.Shape();
    if (variant === 'corvette') {
      shape.moveTo(-L * 0.5, -B * 0.34);
      shape.lineTo(L * 0.18, -B * 0.5);
      shape.quadraticCurveTo(L * 0.4, -B * 0.4, L * 0.5, 0);
      shape.quadraticCurveTo(L * 0.4, B * 0.4, L * 0.18, B * 0.5);
      shape.lineTo(-L * 0.5, B * 0.34);
    } else if (variant === 'destroyer') {
      shape.moveTo(-L * 0.5, -B * 0.38);
      shape.lineTo(L * 0.22, -B * 0.5);
      shape.quadraticCurveTo(L * 0.42, -B * 0.4, L * 0.5, 0);
      shape.quadraticCurveTo(L * 0.42, B * 0.4, L * 0.22, B * 0.5);
      shape.lineTo(-L * 0.5, B * 0.38);
    } else if (variant === 'light_cruiser') {
      shape.moveTo(-L * 0.5, -B * 0.42);
      shape.lineTo(L * 0.25, -B * 0.5);
      shape.quadraticCurveTo(L * 0.45, -B * 0.35, L * 0.5, 0);
      shape.quadraticCurveTo(L * 0.45, B * 0.35, L * 0.25, B * 0.5);
      shape.lineTo(-L * 0.5, B * 0.42);
    } else if (variant === 'battleship') {
      shape.moveTo(-L * 0.5, -B * 0.48);
      shape.lineTo(L * 0.28, -B * 0.5);
      shape.quadraticCurveTo(L * 0.48, -B * 0.3, L * 0.5, 0);
      shape.quadraticCurveTo(L * 0.48, B * 0.3, L * 0.28, B * 0.5);
      shape.lineTo(-L * 0.5, B * 0.48);
    } else { // super_battleship
      shape.moveTo(-L * 0.5, -B * 0.5);
      shape.lineTo(L * 0.3, -B * 0.5);
      shape.quadraticCurveTo(L * 0.5, -B * 0.25, L * 0.5, 0);
      shape.quadraticCurveTo(L * 0.5, B * 0.25, L * 0.3, B * 0.5);
      shape.lineTo(-L * 0.5, B * 0.5);
    }
    shape.closePath();
    const hullGeo = new THREE.ExtrudeGeometry(shape, {
      depth: hullH,
      bevelEnabled: true,
      bevelThickness: 1.6,
      bevelSize: 1.6,
      bevelSegments: 2,
      curveSegments: 6
    });
    hullGeo.rotateX(-PI / 2);
    const hull = new THREE.Mesh(hullGeo, hullMat);
    hull.position.y = -hullH * 0.58;
    hull.castShadow = true;
    hull.receiveShadow = true;
    group.add(hull);

    const deckGeo = new THREE.ShapeGeometry(shape);
    deckGeo.rotateX(-PI / 2);
    deckGeo.scale(0.95, 1, 0.9);
    const deck = new THREE.Mesh(deckGeo, deckMat);
    deck.position.y = hullH * 0.42 + 0.08;
    deck.receiveShadow = true;
    group.add(deck);

    const stripeMat = new THREE.MeshStandardMaterial({
      color: skin.stripe, roughness: 0.6, metalness: 0.2,
      emissive: new THREE.Color(skin.stripe), emissiveIntensity: 0.04
    });
    const stripe = new THREE.Mesh(hullGeo.clone(), stripeMat);
    stripe.scale.set(1.004, 0.12, 1.004);
    stripe.position.y = -hullH * 0.16;
    group.add(stripe);

    const deckY = hullH * 0.42 + 0.08;
    const superW = B * 0.62;
    const bridgeH = Math.max(8, B * 0.68);
    const bridgeX = -L * 0.04;

    // Variant-specific superstructure
    if (variant === 'corvette' || variant === 'destroyer') {
      const bridge = addBox(group, L * 0.2, bridgeH, superW, bridgeX, deckY + bridgeH / 2, 0, deckMat);
      const bridgeTop = addBox(group, L * 0.12, bridgeH * 0.62, superW * 0.66, bridgeX + L * 0.02, deckY + bridgeH + bridgeH * 0.31, 0, hullMat);
      const windows = addBox(group, L * 0.16, 1.5, superW * 0.7, bridgeX, deckY + bridgeH * 0.78, 0,
        mat(0x1b2a32, { emissive: new THREE.Color(0x6bc4e6), emissiveIntensity: 0.4, roughness: 0.2, metalness: 0.4 }));
    } else if (variant === 'light_cruiser') {
      const bridge = addBox(group, L * 0.25, bridgeH, superW, bridgeX, deckY + bridgeH / 2, 0, deckMat);
      const bridgeTop = addBox(group, L * 0.15, bridgeH * 0.7, superW * 0.7, bridgeX + L * 0.03, deckY + bridgeH + bridgeH * 0.35, 0, hullMat);
      const windows = addBox(group, L * 0.2, 1.5, superW * 0.8, bridgeX, deckY + bridgeH * 0.8, 0,
        mat(0x1b2a32, { emissive: new THREE.Color(0x6bc4e6), emissiveIntensity: 0.4, roughness: 0.2, metalness: 0.4 }));
    } else { // battleship, super_battleship
      const bridge = addBox(group, L * 0.3, bridgeH * 1.2, superW * 1.1, bridgeX, deckY + bridgeH * 0.6, 0, deckMat);
      const bridgeTop = addBox(group, L * 0.18, bridgeH * 0.8, superW * 0.8, bridgeX + L * 0.04, deckY + bridgeH + bridgeH * 0.4, 0, hullMat);
      const windows = addBox(group, L * 0.25, 2, superW * 0.9, bridgeX, deckY + bridgeH * 0.9, 0,
        mat(0x1b2a32, { emissive: new THREE.Color(0x6bc4e6), emissiveIntensity: 0.4, roughness: 0.2, metalness: 0.4 }));
      // Extra conning tower
      addBox(group, L * 0.1, bridgeH * 0.8, superW * 0.5, -L * 0.3, deckY + bridgeH * 1.3, 0, hullMat);
    }

    // Funnel(s)
    const funnelGroup = new THREE.Group();
    const funnelCount = variant === 'super_battleship' ? 2 : variant === 'battleship' ? 2 : 1;
    if (funnelCount === 2) {
      for (let i = 0; i < 2; i++) {
        const f = addCyl(funnelGroup, B * 0.11, B * 0.13, bridgeH * 0.9, 12, -L * 0.14 + i * L * 0.08, deckY + bridgeH * 0.92, 0,
          mat(skin.hull, { roughness: 0.55, metalness: 0.4 }), 'y');
        addCyl(funnelGroup, B * 0.115, B * 0.115, 2, 12, -L * 0.14 + i * L * 0.08, deckY + bridgeH * 1.35, 0, darkMat, 'y');
      }
    } else {
      const funnel = addCyl(funnelGroup, B * 0.11, B * 0.13, bridgeH * 0.9, 12, -L * 0.14, deckY + bridgeH * 0.92, 0,
        mat(skin.hull, { roughness: 0.55, metalness: 0.4 }), 'y');
      addCyl(funnelGroup, B * 0.115, B * 0.115, 2, 12, -L * 0.14, deckY + bridgeH * 1.35, 0, darkMat, 'y');
    }
    group.add(funnelGroup);

    const mastGroup = new THREE.Group();
    const mastH = variant === 'super_battleship' ? 30 : variant === 'battleship' ? 25 : 20;
    addCyl(mastGroup, 0.8, 1.1, mastH, 6, -L * 0.19, deckY + bridgeH + 11, 0,
      mat(0xc4ccd0, { metalness: 0.75, roughness: 0.3 }));
    addBox(mastGroup, 8, 0.6, 0.6, -L * 0.19, deckY + bridgeH + 18, 0,
      mat(0xc4ccd0, { metalness: 0.75, roughness: 0.3 }));
    const radar = new THREE.Mesh(new THREE.BoxGeometry(7, 1.2, 1.4), accentMat);
    radar.position.set(-L * 0.19, deckY + bridgeH + 20, 0);
    mastGroup.add(radar);
    group.add(mastGroup);
    rec.radar = radar;

    rec.turrets = [];
    rec.barrels = [];
    const positions = v.turretPositions || (v.turretPositions = []);
    const barrelCount = def.tier >= 4 ? 3 : def.tier >= 3 ? 2 : 2;
    positions.forEach((pos, idx) => {
      const tWrap = new THREE.Group();
      tWrap.position.set(pos.x, deckY + 0.4, pos.y || 0);
      const base = new THREE.Mesh(new THREE.CylinderGeometry(B * 0.14, B * 0.17, 2.2, 12), darkMat);
      base.position.y = 1;
      base.castShadow = true;
      tWrap.add(base);
      const body = new THREE.Mesh(new THREE.CylinderGeometry(B * 0.13, B * 0.15, 5.2, 10), turretMat);
      body.position.y = 4.4;
      body.castShadow = true;
      tWrap.add(body);
      const back = addBox(tWrap, B * 0.15, 3.1, B * 0.24, -B * 0.06, 4.5, 0, turretMat);
      const gunLen = Math.min(L * 0.16, 24);
      for (let k = 0; k < barrelCount; k++) {
        const off = (k - (barrelCount - 1) / 2) * 2.2;
        const barrel = new THREE.Group();
        const m = addCyl(barrel, 0.85, 1.05, gunLen, 8, gunLen / 2, 5.1, off, darkMat, 'x');
        barrel.position.set(B * 0.1, 0, 0);
        tWrap.add(barrel);
        rec.barrels.push({ group: barrel, fire: 0 });
      }
      // ikincil uçaksavar / torpido tüpleri
      if (idx === 0 && def.weapons.secondary && def.weapons.secondary.kind === 'torpedo') {
        for (const side of [-1, 1]) {
          const tube = addCyl(tWrap, 1.1, 1.1, 12, 8, -B * 0.16, 3.6, side * B * 0.28,
            mat(0x4e5a5f, { metalness: 0.45, roughness: 0.5 }), 'x');
          tube.rotation.y = side * 0.15;
        }
      }
      group.add(tWrap);
      rec.turrets.push(tWrap);
      if (idx === 0) rec.breakParts.weapon = tWrap;
    });

    if (!rec.breakParts.weapon) {
      rec.breakParts.weapon = new THREE.Group();
      group.add(rec.breakParts.weapon);
    }
    rec.breakParts.engine = funnelGroup;
    const rudder = addBox(group, 4, 4, 1.6, -L * 0.47, -hullH * 0.25, 0, darkMat);
    rec.breakParts.steering = rudder;
    const mag = addBox(group, B * 0.28, 2.2, B * 0.3, L * 0.04, deckY + 1.2, 0,
      mat(0x5a4c2e, { roughness: 0.9 }));
    rec.breakParts.magazine = mag;

    // güverte detayları
    for (let i = 0; i < 5; i++) {
      const z = (i % 2 ? -1 : 1) * B * 0.38;
      addBox(group, L * 0.1, 0.7, 1.2, -L * 0.28 + i * L * 0.09, deckY + 0.6, z,
        mat(0x7d8a90, { metalness: 0.5, roughness: 0.5 }));
    }
    const flagRec = addTeamFlag(group, v.team, -L * 0.47, deckY + 2, 0, 1.1);
    rec.teamFlag = flagRec;
    rec.teamLights.push(flagRec.flagMat);
    rec.length = L;
    rec.beam = B;
    rec.deckY = deckY;

    addShipSkinDetails(v, rec, group, L, B, deckY, skin, darkMat);
  }

  function addShipSkinDetails(v, rec, group, L, B, deckY, skin, darkMat) {
    const style = skin.style || 'steel';
    if (style === 'flame') {
      const glowMat = new THREE.MeshBasicMaterial({
        color: 0xff7a3d, transparent: true, opacity: 0.82,
        blending: THREE.AdditiveBlending, depthWrite: false
      });
      for (const side of [-1, 1]) {
        const strip = addBox(group, L * 0.86, 0.8, 0.7, 0, deckY * 0.52, side * B * 0.42, glowMat);
        strip.castShadow = false;
      }
      const flame = new THREE.Mesh(new THREE.SphereGeometry(B * 0.13, 10, 8), glowMat);
      flame.scale.set(0.7, 1.8, 0.7);
      flame.position.set(-L * 0.14, deckY + B * 0.9, 0);
      group.add(flame);
      const halo = new THREE.Mesh(new THREE.TorusGeometry(B * 0.13, 0.55, 6, 18), glowMat);
      halo.rotation.x = PI / 2;
      halo.position.copy(flame.position);
      group.add(halo);
    } else if (style === 'night') {
      const windowMat = new THREE.MeshBasicMaterial({ color: 0x8fe3ff, transparent: true, opacity: 0.9 });
      for (let i = 0; i < 7; i++) {
        const w = new THREE.Mesh(new THREE.BoxGeometry(2.4, 1.1, 0.6), windowMat);
        w.position.set(-L * 0.32 + i * L * 0.09, deckY * 0.58, (i % 2 ? 1 : -1) * B * 0.415);
        group.add(w);
      }
    } else if (style === 'candy') {
      const frosting = mat(0xfff4f8, { roughness: 0.45, metalness: 0.05 });
      const colors = [0xff6f91, 0xffd166, 0x6ee7b7, 0x7cc4ff, 0xffffff];
      for (let i = 0; i < 18; i++) {
        const sprinkle = addBox(group, 2.4, 0.55, 0.8,
          -L * 0.4 + ((i * 41) % 100) / 100 * L * 0.8,
          deckY + 0.7,
          (i % 2 ? 1 : -1) * B * (0.16 + ((i * 29) % 100) / 100 * 0.16),
          mat(colors[i % colors.length], { roughness: 0.4, metalness: 0.05 }));
        sprinkle.rotation.y = (i * 0.61) % TAU;
      }
      for (let i = 0; i < 6; i++) {
        const drop = new THREE.Mesh(new THREE.SphereGeometry(1.8, 9, 7), i % 2 ? frosting : mat(0xffd9e6, { roughness: 0.5 }));
        drop.scale.y = 0.6;
        drop.position.set(-L * 0.3 + i * L * 0.12, deckY + 1.0, (i % 2 ? 1 : -1) * B * 0.1);
        drop.castShadow = true;
        group.add(drop);
      }
    }
  }

  function buildTankModel(v, rec) {
    const def = v.def;
    const skin = v.skin || GameData.skinFor('tanks', 'std');
    const variant = def.modelVariant || 'medium';
    const L = def.length;
    const B = def.beam;
    const group = rec.tilt;
    const hullMat = mat(skin.hull, { roughness: 0.82, metalness: 0.16 });
    const darkMat = mat(0x252b22, { roughness: 0.95, metalness: 0.08 });
    const trackMat = mat(0x1b1e19, { roughness: 0.98, metalness: 0.05 });
    const turretMat = mat(skin.turret, { roughness: 0.78, metalness: 0.2 });

    // Variant-specific hull proportions
    let lowerLen = 0.84, upperLen = 0.6, turretOffset = -0.03, barrelLenMul = 0.62, barrels = 1;
    if (variant === 'light') {
      lowerLen = 0.78; upperLen = 0.55; turretOffset = -0.02; barrelLenMul = 0.55;
    } else if (variant === 'medium') {
      lowerLen = 0.84; upperLen = 0.6; turretOffset = -0.03; barrelLenMul = 0.62;
    } else if (variant === 'heavy') {
      lowerLen = 0.88; upperLen = 0.65; turretOffset = -0.04; barrelLenMul = 0.68;
    } else if (variant === 'mbt_dual') {
      lowerLen = 0.9; upperLen = 0.68; turretOffset = -0.03; barrelLenMul = 0.72; barrels = 2;
    } else if (variant === 'prototype') {
      lowerLen = 0.92; upperLen = 0.7; turretOffset = -0.02; barrelLenMul = 0.78;
    }

    const lower = addBox(group, L * lowerLen, 4.4, B * 0.5, 0, 3.4, 0, hullMat);
    const upper = addBox(group, L * upperLen, 3.2, B * 0.54, L * 0.06, 6.5, 0, hullMat);
    const glacis = addBox(group, L * 0.22, 2.8, B * 0.5, L * 0.35, 5.7, 0, hullMat);
    glacis.rotation.z = -0.28;

    for (const side of [-1, 1]) {
      addBox(group, L * 0.94, 4.2, B * 0.19, 0, 2.3, side * B * 0.38, trackMat);
      for (let i = 0; i < 6; i++) {
        addCyl(group, 2.1, 2.1, B * 0.21, 10, -L * 0.38 + i * L * 0.15, 2.4, side * B * 0.38,
          mat(0x3e4437, { roughness: 0.9, metalness: 0.15 }), 'z');
      }
      addBox(group, L * 0.9, 1.2, B * 0.22, 0, 5.0, side * B * 0.38, hullMat);
    }
    rec.breakParts.steering = addBox(group, L * 0.32, 1.2, B * 0.2, -L * 0.28, 5.1, B * 0.38, darkMat);
    rec.breakParts.engine = addBox(group, L * 0.18, 2.7, B * 0.46, -L * 0.33, 7.4, 0,
      mat(0x4b4a3d, { roughness: 0.9 }));

    const turret = new THREE.Group();
    turret.position.set(L * turretOffset, 8.1, 0);
    const tBase = new THREE.Mesh(new THREE.CylinderGeometry(B * 0.31, B * 0.36, 2.2, 12), darkMat);
    tBase.position.y = 1;
    tBase.castShadow = true;
    turret.add(tBase);
    const tBody = new THREE.Mesh(new THREE.CylinderGeometry(B * 0.3, B * 0.34, 4.8, 10), turretMat);
    tBody.position.y = 4.0;
    tBody.castShadow = true;
    turret.add(tBody);
    addBox(turret, B * 0.4, 3.0, B * 0.42, -B * 0.08, 4.2, 0, turretMat);
    
    const barrelGroup = new THREE.Group();
    const barrelLen = L * barrelLenMul;
    if (barrels === 2) {
      // Dual barrel turret (Fatih)
      for (let k = 0; k < 2; k++) {
        const off = (k - 0.5) * 3.5;
        const b = new THREE.Group();
        addCyl(b, 1.0, 1.25, barrelLen, 10, barrelLen / 2 + B * 0.2, 4.6, off,
          mat(0x4a4e44, { metalness: 0.45, roughness: 0.5 }), 'x');
        addBox(b, 4.0, 1.5, 1.6, barrelLen + B * 0.2, 4.6, off,
          mat(0x333832, { metalness: 0.5, roughness: 0.45 }));
        barrelGroup.add(b);
      }
    } else {
      addCyl(barrelGroup, 1.1, 1.35, barrelLen, 10, barrelLen / 2 + B * 0.2, 4.6, 0,
        mat(0x4a4e44, { metalness: 0.45, roughness: 0.5 }), 'x');
      addBox(barrelGroup, 4.2, 1.6, 1.8, barrelLen + B * 0.2, 4.6, 0,
        mat(0x333832, { metalness: 0.5, roughness: 0.45 }));
    }
    turret.add(barrelGroup);
    rec.breakParts.weapon = barrelGroup;
    const mg = addCyl(turret, 0.35, 0.35, 7, 6, B * 0.15, 7.6, -B * 0.2,
      mat(0x2b302a, { metalness: 0.6, roughness: 0.4 }), 'x');
    group.add(turret);
    rec.turrets.push(turret);
    rec.barrels.push({ group: barrelGroup, fire: 0 });

    const mag = addBox(group, B * 0.24, 1.8, B * 0.26, -L * 0.15, 7.4, -B * 0.2,
      mat(0x5d4d30, { roughness: 0.95 }));
    rec.breakParts.magazine = mag;
    const flagRec = addTeamFlag(group, v.team, -L * 0.34, 5.1, B * 0.44, 0.55);
    rec.teamFlag = flagRec;
    rec.teamLights.push(flagRec.flagMat);
    rec.length = L;
    rec.beam = B;
    rec.deckY = 10;

    addTankSkinDetails(v, rec, group, L, B, skin, turretMat, darkMat);
  }

  function addTankSkinDetails(v, rec, group, L, B, skin, turretMat, darkMat) {
    const style = skin.style || 'steel';
    if (style === 'candy') {
      const frosting = mat(0xfff4f8, { roughness: 0.42, metalness: 0.05 });
      const icing = mat(0xffd9e6, { roughness: 0.5, metalness: 0.04 });
      const gumColors = [0xff6f91, 0xffd166, 0x6ee7b7, 0x7cc4ff, 0xc9a7ff, 0xffffff];
      for (let i = 0; i < 9; i++) {
        const drop = new THREE.Mesh(new THREE.SphereGeometry(1.5 + (i % 3) * 0.38, 9, 7), i % 2 ? frosting : icing);
        drop.scale.y = 0.62;
        drop.position.set(-L * 0.25 + i * L * 0.062, 8.18, (i % 2 ? 1 : -1) * B * 0.2);
        drop.castShadow = true;
        group.add(drop);
      }
      const ring = new THREE.Mesh(new THREE.TorusGeometry(B * 0.34, 0.85, 7, 26), frosting);
      ring.rotation.x = PI / 2;
      ring.position.set(-L * 0.03, 8.38, 0);
      group.add(ring);
      for (let i = 0; i < 22; i++) {
        const col = gumColors[i % gumColors.length];
        const sprinkle = addBox(group, 1.8, 0.45, 0.55,
          -L * 0.29 + (i * 37 % 100) / 100 * L * 0.6,
          8.22 + (i % 3) * 0.12,
          (i % 2 ? 1 : -1) * (B * 0.12 + (i * 53 % 100) / 100 * B * 0.14),
          mat(col, { roughness: 0.38, metalness: 0.05 }));
        sprinkle.rotation.y = (i * 0.73) % TAU;
      }
      const lolliMat = mat(0xff8eb4, { roughness: 0.35, metalness: 0.05, emissive: new THREE.Color(0x8a2b4a), emissiveIntensity: 0.15 });
      const lolli = new THREE.Mesh(new THREE.CylinderGeometry(3.1, 3.1, 1.1, 20), lolliMat);
      lolli.rotation.x = PI / 2;
      lolli.position.set(-B * 0.12, 4.2, B * 0.46);
      const lolliCore = new THREE.Mesh(new THREE.CylinderGeometry(1.25, 1.25, 1.22, 16), frosting);
      lolliCore.rotation.x = PI / 2;
      lolliCore.position.copy(lolli.position);
      rec.turrets[0].add(lolli, lolliCore);
      const gum = new THREE.Mesh(new THREE.SphereGeometry(B * 0.16, 10, 8), mat(0x7fe0c3, { roughness: 0.4, metalness: 0.05 }));
      gum.scale.y = 0.78;
      gum.position.set(-L * 0.3, 8.0, B * 0.34);
      group.add(gum);
      const gum2 = gum.clone();
      gum2.material = mat(0xffd166, { roughness: 0.4, metalness: 0.05 });
      gum2.position.z = -B * 0.34;
      group.add(gum2);
    } else if (style === 'desert') {
      const crate = mat(0x8b7448, { roughness: 0.95, metalness: 0.05 });
      for (let i = 0; i < 3; i++) {
        addBox(group, L * 0.09, 2.1, B * 0.2, -L * 0.18 + i * L * 0.1, 8.0, -B * 0.32, crate);
      }
      for (const side of [-1, 1]) {
        addCyl(group, 1.5, 1.5, B * 0.2, 10, -L * 0.34, 7.6, side * B * 0.36,
          mat(0x75603d, { roughness: 0.9 }), 'z');
      }
    } else if (style === 'winter') {
      const frost = mat(0xe8f2f5, { roughness: 0.65, metalness: 0.1 });
      addBox(group, L * 0.22, 1.2, B * 0.12, L * 0.08, 8.5, B * 0.3, frost);
      addBox(group, L * 0.16, 1.0, B * 0.1, -L * 0.2, 8.4, -B * 0.31, frost);
    } else if (style === 'forest') {
      const leafMat = mat(0x2d5016, { roughness: 0.9, metalness: 0.05 });
      const branchMat = mat(0x4a3728, { roughness: 0.95, metalness: 0.05 });
      // Leaf clusters on turret and hull
      for (let i = 0; i < 12; i++) {
        const leaf = new THREE.Mesh(new THREE.SphereGeometry(1.2 + Math.random() * 0.8, 7, 5), leafMat);
        leaf.scale.set(1, 0.3, 1.2);
        leaf.position.set(
          -L * 0.3 + Math.random() * L * 0.6,
          6 + Math.random() * 4,
          (Math.random() - 0.5) * B * 0.8
        );
        leaf.rotation.set(Math.random() * 0.5, Math.random() * TAU, 0);
        leaf.castShadow = true;
        group.add(leaf);
      }
      // Branches on sides
      for (const side of [-1, 1]) {
        for (let i = 0; i < 4; i++) {
          const br = addBox(group, L * 0.15, 0.3, B * 0.05,
            -L * 0.2 + i * L * 0.1, 5.5, side * B * 0.35, branchMat);
          br.rotation.z = side * 0.15;
        }
      }
    }
  }

  function buildPlaneModel(v, rec) {
    const def = v.def;
    const skin = v.skin || GameData.skinFor('planes', 'std');
    const L = def.length;
    const B = def.beam;
    const group = rec.tilt;
    const hullMat = mat(skin.hull, { roughness: 0.5, metalness: 0.45 });
    const darkMat = mat(0x232a30, { roughness: 0.55, metalness: 0.5 });
    const accentMat = mat(skin.accent, { roughness: 0.45, metalness: 0.4 });
    const glassMat = new THREE.MeshStandardMaterial({
      color: 0x1d3a46, roughness: 0.1, metalness: 0.75,
      emissive: new THREE.Color(0x5cb8d3), emissiveIntensity: 0.18
    });

    const body = new THREE.Mesh(new THREE.SphereGeometry(1, 16, 10), hullMat);
    body.scale.set(L * 0.42, B * 0.15, B * 0.15);
    body.castShadow = true;
    group.add(body);
    const nose = new THREE.Mesh(new THREE.ConeGeometry(B * 0.12, L * 0.2, 12), hullMat);
    nose.rotation.z = -PI / 2;
    nose.position.x = L * 0.48;
    nose.castShadow = true;
    group.add(nose);
    const tail = new THREE.Mesh(new THREE.CylinderGeometry(B * 0.09, B * 0.12, L * 0.42, 10), hullMat);
    tail.rotation.z = -PI / 2;
    tail.position.x = -L * 0.34;
    tail.castShadow = true;
    group.add(tail);
    const canopy = new THREE.Mesh(new THREE.SphereGeometry(1, 12, 8), glassMat);
    canopy.scale.set(L * 0.12, B * 0.075, B * 0.08);
    canopy.position.set(L * 0.22, B * 0.11, 0);
    group.add(canopy);

    const wingGeo = new THREE.BoxGeometry(L * 0.2, 0.9, B * 0.9);
    const wingL = new THREE.Mesh(wingGeo, hullMat);
    wingL.position.set(L * 0.02, -B * 0.02, B * 0.36);
    wingL.rotation.y = -0.22;
    wingL.castShadow = true;
    group.add(wingL);
    const wingR = new THREE.Mesh(wingGeo.clone(), hullMat);
    wingR.position.set(L * 0.02, -B * 0.02, -B * 0.36);
    wingR.rotation.y = 0.22;
    wingR.castShadow = true;
    group.add(wingR);
    const tipL = addBox(group, L * 0.12, 0.8, B * 0.24, -L * 0.06, -B * 0.02, B * 0.74, accentMat);
    const tipR = addBox(group, L * 0.12, 0.8, B * 0.24, -L * 0.06, -B * 0.02, -B * 0.74, accentMat);
    rec.breakParts.steering = tipL;

    addBox(group, L * 0.12, 0.7, B * 0.34, -L * 0.44, B * 0.08, 0, hullMat);
    addBox(group, L * 0.14, B * 0.3, 0.7, -L * 0.44, B * 0.19, 0, accentMat);
    const tailFin = addBox(group, L * 0.12, B * 0.24, 0.7, -L * 0.47, B * 0.2, 0, accentMat);
    tailFin.rotation.z = -0.16;
    const tailTip = addBox(group, L * 0.1, 0.6, B * 0.3, -L * 0.5, B * 0.1, 0, hullMat);
    rec.breakParts.engine = addBox(group, L * 0.12, B * 0.12, B * 0.1, -L * 0.3, B * 0.13, 0,
      mat(0x323a3d, { metalness: 0.7, roughness: 0.35 }));

    // silah / roket podları
    const podL = addBox(group, L * 0.2, B * 0.09, B * 0.1, L * 0.04, -B * 0.06, B * 0.42,
      mat(0x3e454a, { metalness: 0.5, roughness: 0.5 }));
    const podR = addBox(group, L * 0.2, B * 0.09, B * 0.1, L * 0.04, -B * 0.06, -B * 0.42,
      mat(0x3e454a, { metalness: 0.5, roughness: 0.5 }));
    rec.breakParts.weapon = podL;

    // jet / piston
    const isJet = def.tier >= 3;
    rec.rotors = [];
    if (!isJet) {
      const prop = new THREE.Group();
      prop.position.set(L * 0.55, 0, 0);
      for (let i = 0; i < 3; i++) {
        const blade = addBox(prop, 0.7, 0.9, B * 0.32, 0, 0, 0, darkMat);
        blade.rotation.x = (i / 3) * TAU;
      }
      const hub = addCyl(prop, B * 0.04, B * 0.06, 3, 8, 0, 0, 0, darkMat, 'x');
      group.add(prop);
      rec.rotors.push({ obj: prop, axis: 'x', speed: 22 });
    } else {
      for (const side of [-1, 1]) {
        const nozzle = addCyl(group, B * 0.055, B * 0.07, L * 0.08, 8, -L * 0.38, 0, side * B * 0.18,
          mat(0x2a3034, { metalness: 0.75, roughness: 0.3 }), 'x');
        const glow = new THREE.Mesh(new THREE.SphereGeometry(B * 0.055, 8, 6),
          new THREE.MeshBasicMaterial({ color: 0xffb35c, transparent: true, opacity: 0.65, blending: THREE.AdditiveBlending, depthWrite: false }));
        glow.position.set(-L * 0.43, 0, side * B * 0.18);
        group.add(glow);
        ambientSprites.push({ sprite: glow, baseScale: B * 0.055, phase: Math.random() * TAU, kind: 'exhaust' });
      }
    }

    const lightMatB = new THREE.MeshBasicMaterial({ color: teamColor3(v.team), transparent: true, opacity: 0.9 });
    const wingLightL = new THREE.Mesh(new THREE.SphereGeometry(0.9, 6, 4), lightMatB);
    wingLightL.position.set(L * 0.0, 0, B * 0.78);
    group.add(wingLightL);
    const wingLightR = wingLightL.clone();
    wingLightR.position.z = -B * 0.78;
    group.add(wingLightR);
    rec.teamLights.push(lightMatB);
    rec.length = L;
    rec.beam = B;
    rec.deckY = 0;
  }

  function buildHeliModel(v, rec) {
    const def = v.def;
    const skin = v.skin || GameData.skinFor('helis', 'std');
    const L = def.length;
    const B = def.beam;
    const group = rec.tilt;
    const hullMat = mat(skin.hull, { roughness: 0.62, metalness: 0.26 });
    const darkMat = mat(0x262d2a, { roughness: 0.66, metalness: 0.38 });
    const accentMat = mat(skin.accent, { roughness: 0.5, metalness: 0.4 });
    const glassMat = new THREE.MeshStandardMaterial({
      color: 0x18333d, roughness: 0.08, metalness: 0.8,
      emissive: new THREE.Color(0x56b6cc), emissiveIntensity: 0.2
    });

    const body = new THREE.Mesh(new THREE.SphereGeometry(1, 16, 10), hullMat);
    body.scale.set(L * 0.26, B * 0.28, B * 0.3);
    body.position.x = L * 0.16;
    body.castShadow = true;
    group.add(body);
    const belly = addBox(group, L * 0.3, B * 0.18, B * 0.34, L * 0.1, -B * 0.18, 0, darkMat);
    const cockpit = new THREE.Mesh(new THREE.SphereGeometry(1, 12, 8), glassMat);
    cockpit.scale.set(L * 0.15, B * 0.15, B * 0.2);
    cockpit.position.set(L * 0.36, B * 0.1, 0);
    group.add(cockpit);
    const boom = addCyl(group, B * 0.055, B * 0.075, L * 0.45, 8, -L * 0.18, B * 0.08, 0, hullMat, 'x');
    const tailFin = addBox(group, L * 0.1, B * 0.22, 0.8, -L * 0.4, B * 0.16, 0, accentMat);
    tailFin.rotation.z = 0.2;
    const tailRotor = new THREE.Group();
    tailRotor.position.set(-L * 0.43, B * 0.2, 0);
    const trHub = addCyl(tailRotor, 0.5, 0.7, 1.2, 8, 0, 0, 0, darkMat, 'z');
    for (let i = 0; i < 2; i++) {
      const blade = addBox(tailRotor, 0.35, B * 0.16, 0.2, 0, 0, 0, darkMat);
      blade.rotation.z = (i / 2) * PI;
      blade.position.y = 0;
    }
    group.add(tailRotor);
    rec.rotors.push({ obj: tailRotor, axis: 'z', speed: 34 });

    const mast = addCyl(group, B * 0.035, B * 0.055, B * 0.3, 8, L * 0.12, B * 0.36, 0,
      mat(0x6c7778, { metalness: 0.65, roughness: 0.35 }), 'y');
    const mainRotor = new THREE.Group();
    mainRotor.position.set(L * 0.12, B * 0.44, 0);
    const rotorHub = addCyl(mainRotor, B * 0.07, B * 0.09, 2.2, 8, 0, 0, 0, darkMat, 'y');
    const bladeGeo = new THREE.BoxGeometry(B * 0.08, 0.45, B * 0.92);
    for (let i = 0; i < 4; i++) {
      const blade = new THREE.Mesh(bladeGeo, darkMat);
      blade.position.set(0, 0.4, 0);
      blade.rotation.y = (i / 4) * TAU;
      blade.castShadow = true;
      mainRotor.add(blade);
      if (i === 0) rec.breakParts.steering = blade;
    }
    group.add(mainRotor);
    rec.rotors.push({ obj: mainRotor, axis: 'y', speed: 30 });

    for (const side of [-1, 1]) {
      const pod = addBox(group, L * 0.24, B * 0.08, B * 0.11, L * 0.0, -B * 0.02, side * B * 0.35, darkMat);
      if (side > 0) rec.breakParts.weapon = pod;
      addCyl(group, 0.7, 0.9, L * 0.12, 6, L * 0.18, -B * 0.02, side * B * 0.35, accentMat, 'x');
      const skid = addCyl(group, 0.8, 0.8, L * 0.5, 6, L * 0.08, -B * 0.38, side * B * 0.26,
        mat(0x3b4243, { metalness: 0.55, roughness: 0.5 }), 'x');
      addCyl(group, 0.5, 0.5, B * 0.22, 5, L * 0.12, -B * 0.27, side * B * 0.26,
        mat(0x3b4243, { metalness: 0.55, roughness: 0.5 }), 'y');
    }
    rec.breakParts.engine = addBox(group, L * 0.13, B * 0.16, B * 0.2, -L * 0.08, B * 0.27, 0,
      mat(0x333c3a, { metalness: 0.6, roughness: 0.4 }));
    rec.breakParts.magazine = addBox(group, L * 0.12, B * 0.12, B * 0.22, L * 0.02, -B * 0.25, 0, darkMat);
    const flagRec = addTeamFlag(group, v.team, -L * 0.28, B * 0.12, 0, 0.7);
    rec.teamFlag = flagRec;
    rec.teamLights.push(flagRec.flagMat);
    rec.length = L;
    rec.beam = B;
    rec.deckY = 8;
  }

  function buildInfantryModel(v, rec) {
    const def = v.def;
    const skin = v.skin || GameData.skinFor('infantry', 'std');
    const group = rec.tilt;
    const uniformMat = mat(skin.hull, { roughness: 0.92, metalness: 0.04 });
    const gearMat = mat(skin.deck || 0x2f3629, { roughness: 0.95, metalness: 0.05 });
    const darkMat = mat(0x1e231c, { roughness: 0.96, metalness: 0.05 });
    const gunMat = mat(0x2a2e26, { metalness: 0.5, roughness: 0.5 });
    const skinTone = mat(0xc79a6b, { roughness: 1, metalness: 0 });

    // bacaklar + ayaklar
    for (const side of [-1, 1]) {
      addBox(group, 2.4, 5.0, 2.2, 0, 2.6, side * 1.9, uniformMat);
      addBox(group, 3.2, 1.4, 3.2, 0.7, 0.9, side * 1.9, darkMat);
    }
    // gövde + sırt çantası
    addBox(group, 3.6, 5.2, 5.4, 0, 7.6, 0, uniformMat);
    addBox(group, 2.4, 4.0, 4.2, -2.5, 7.8, 0, gearMat);
    rec.breakParts.engine = addBox(group, 2.8, 4.8, 3.0, 0, 2.8, 0, gearMat);
    // kollar
    addBox(group, 2.2, 4.2, 1.8, 1.1, 7.4, 2.9, uniformMat);
    addBox(group, 2.2, 3.4, 1.8, 1.3, 6.2, -2.9, uniformMat);

    // baş + miğfer
    const head = new THREE.Mesh(new THREE.BoxGeometry(3.2, 3.2, 3.2), skinTone);
    head.position.set(0.4, 11.5, 0);
    head.castShadow = true;
    group.add(head);
    addBox(group, 3.7, 2.6, 3.7, 0.2, 12.9, 0, gearMat);

    // silah (dönen grup)
    const turret = new THREE.Group();
    turret.position.set(0.8, 8.6, -1.1);
    const rifle = new THREE.Group();
    addCyl(rifle, 0.5, 0.5, 10, 8, 5, 0, 0, gunMat, 'x');
    addBox(rifle, 3.0, 1.6, 1.4, 0.2, 0, 0, gearMat);
    addBox(rifle, 2.0, 2.2, 1.6, 2.8, -1.0, 0, darkMat);
    rec.breakParts.weapon = rifle;
    turret.add(rifle);
    group.add(turret);
    rec.turrets.push(turret);
    rec.barrels.push({ group: rifle, fire: 0 });

    rec.breakParts.magazine = addBox(group, 2.0, 2.0, 2.0, -1.4, 6.2, 2.6, gearMat);
    const flagRec = addTeamFlag(group, v.team, -1.7, 12.2, 1.7, 0.36);
    rec.teamFlag = flagRec;
    rec.teamLights.push(flagRec.flagMat);
    rec.length = def.length;
    rec.beam = def.beam;
  }

  function buildVehicleModel(v, targetGroup) {
    const rec = {
      group: new THREE.Group(),
      tilt: new THREE.Group(),
      type: v.type,
      def: v.def,
      skin: v.skin || GameData.skinFor(v.def.category, v.skinId || 'std'),
      team: v.team,
      turrets: [],
      barrels: [],
      rotors: [],
      breakParts: {},
      flashMats: [],
      teamLights: [],
      brokenState: {},
      prevPrimary: v.primaryTimer || 0,
      prevSecondary: v.secondaryTimer || 0,
      lastHitFlash: 0,
      seed: Math.random() * TAU,
      isPlayer: !!v.isPlayer,
      ref: v,
      serial: vehicleSerial++
    };
    rec.group.add(rec.tilt);
    rec.group.rotation.y = -(v.angle || 0);
    rec.group.position.set(v.x || 0, 0, v.y || 0);
    if (curBattle) curBattle;
    if (v.type === 'ship') buildShipModel(v, rec);
    else if (v.type === 'tank') buildTankModel(v, rec);
    else if (v.type === 'infantry') buildInfantryModel(v, rec);
    else if (v.type === 'plane') buildPlaneModel(v, rec);
    else buildHeliModel(v, rec);
    collectMats(rec.tilt, rec);
    rec.group.traverse(o => { if (o.isMesh) o.frustumCulled = true; });
    const dest = targetGroup || worldGroup;
    if (dest) dest.add(rec.group);
    if (v.moduleList) {
      for (const m of v.moduleList) rec.brokenState[m.id] = !!m.broken;
    }
    return rec;
  }

  function disposeVehicleRec(rec) {
    if (!rec || !rec.group) return;
    if (rec.group.parent) rec.group.parent.remove(rec.group);
    disposeObject(rec.group);
  }

  function ensureVehicle(v, battle) {
    if (!v) return null;
    let rec = vehicleRecs.get(v);
    if (rec && (rec.type !== v.type || rec.def !== v.def || rec.skin !== v.skin)) {
      disposeVehicleRec(rec);
      vehicleRecs.delete(v);
      rec = null;
    }
    if (!rec) {
      rec = buildVehicleModel(v);
      vehicleRecs.set(v, rec);
    }
    return rec;
  }

  /* ------------------------------------------------------------------ */
  /* ARACI GÜNCELLE                                                     */
  /* ------------------------------------------------------------------ */
  function vehicleAltitude(v) {
    if (v.type === 'plane') return 128;
    if (v.type === 'heli') return 86;
    return 0;
  }

  function detachPart(rec, id) {
    const part = rec.breakParts[id];
    if (!part || part.userData.detached) return;
    part.updateWorldMatrix(true, false);
    part.getWorldPosition(tmpVec);
    part.getWorldQuaternion(tmpQuat);
    part.getWorldScale(tmpScale);
    const clone = part.clone(true);
    clone.position.copy(tmpVec);
    clone.quaternion.copy(tmpQuat);
    clone.scale.copy(tmpScale);
    clone.traverse(o => {
      if (o.material && o.material.isMeshStandardMaterial) {
        o.material = o.material.clone();
        o.material.color.multiplyScalar(0.7);
        o.material.transparent = true;
      }
    });
    if (fxGroup) fxGroup.add(clone);
    const a = Math.random() * TAU;
    debrisAnims.push({
      obj: clone,
      vx: Math.cos(a) * rnd(18, 55),
      vy: rnd(22, 60),
      vz: Math.sin(a) * rnd(18, 55),
      rx: rnd(-1.2, 1.2),
      ry: rnd(-1.4, 1.4),
      rz: rnd(-1.2, 1.2),
      age: 0,
      life: rnd(2.2, 4.0)
    });
    part.visible = false;
    part.userData.detached = true;
  }

  function restorePart(rec, id) {
    const part = rec.breakParts[id];
    if (!part) return;
    part.visible = true;
    part.userData.detached = false;
  }

  function syncVehicle(v, battle) {
    const rec = ensureVehicle(v, battle);
    if (!rec) return;
    if (!v.alive) {
      rec.group.visible = false;
      return;
    }
    rec.group.visible = true;
    const alt = vehicleAltitude(v);
    const t = time + rec.seed;
    let bob = 0;
    let roll = 0;
    let pitch = 0;
    if (v.type === 'ship') {
      bob = Math.sin(t * 0.8) * 1.1 + Math.sin(t * 0.53 + 1.4) * 0.7;
      roll = Math.sin(t * 0.62) * 0.018;
      pitch = Math.sin(t * 0.83 + 0.7) * 0.012 + Math.abs(v.speed) * 0.00002;
    } else if (v.type === 'tank') {
      bob = Math.sin(t * 7.5) * 0.12 * clamp(Math.abs(v.speed) / 100, 0, 1);
      roll = Math.sin(t * 2.2) * 0.008;
    } else if (v.type === 'infantry') {
      bob = Math.abs(Math.sin(t * 9)) * 1.1 * clamp(Math.abs(v.speed) / 90, 0, 1);
      roll = Math.sin(t * 9) * 0.05 * clamp(Math.abs(v.speed) / 90, 0, 1);
    } else if (v.type === 'plane') {
      bob = Math.sin(t * 0.9) * 1.4;
      roll = -v.rudder * 0.42;
      pitch = clamp((v.throttle - 0.82) * 0.24, -0.12, 0.12);
    } else {
      bob = Math.sin(t * 1.1) * 1.0;
      roll = -v.rudder * 0.18;
      pitch = clamp((v.throttle - 0.7) * 0.12, -0.08, 0.1);
    }
    const surface = battle.map && battle.map.surfaceY && (v.type === 'tank' || v.type === 'infantry') ? battle.map.surfaceY(v.x, v.y) : 0;
    const y = alt + surface + bob + (v.type === 'ship' ? 0 : (v.type === 'tank' || v.type === 'infantry') ? 0.4 : 2);
    rec.group.position.set(v.x, y, v.y);
    rec.group.rotation.y = -v.angle;
    rec.tilt.rotation.z = roll;
    rec.tilt.rotation.x = pitch;

    // kule dönüşü + geri tepme
    const rel = v.turretAngle - v.angle;
    for (const tGroup of rec.turrets) tGroup.rotation.y = -rel;
    const fired = v.primaryTimer > rec.prevPrimary + 0.01 || (v.secondaryTimer > 0.01 && rec.prevSecondary <= 0.01);
    if (fired) {
      for (const b of rec.barrels) {
        b.fire = 1;
      }
      if (v.isPlayer) battle.shake = Math.max(battle.shake || 0, 0.2);
    }
    rec.prevPrimary = v.primaryTimer;
    rec.prevSecondary = v.secondaryTimer;
    for (const b of rec.barrels) {
      b.fire = Math.max(0, b.fire - 0.06);
      b.group.position.x = -(b.fire * b.fire) * 3.4;
    }

    // rotorlar
    for (const r of rec.rotors) {
      if (r.axis === 'y') r.obj.rotation.y += r.speed * 0.016;
      else if (r.axis === 'x') r.obj.rotation.x += r.speed * 0.016;
      else r.obj.rotation.z += r.speed * 0.016;
    }
    if (rec.radar) rec.radar.rotation.y = time * 0.8;

    // modül görselleri
    if (v.moduleList) {
      for (const m of v.moduleList) {
        const prev = !!rec.brokenState[m.id];
        if (m.broken && !prev) detachPart(rec, m.id);
        else if (!m.broken && prev) restorePart(rec, m.id);
        rec.brokenState[m.id] = !!m.broken;
      }
    }

    // vurulma parlaması
    const flash = v.hitFlash || 0;
    for (const m of rec.flashMats) {
      if (m.emissive) {
        const intensity = flash > 0 ? flash * 0.9 : 0;
        m.emissive.setRGB(intensity, intensity * 0.32, intensity * 0.2);
      }
    }
    rec.lastHitFlash = flash;

    // takım ışıkları
    const blink = 0.6 + Math.sin(time * 3 + rec.seed) * 0.4;
    for (const lm of rec.teamLights) {
      if (lm && lm.opacity !== undefined) lm.opacity = 0.55 + blink * 0.35;
    }

    // uçak izi
    if ((v.type === 'plane' || v.type === 'heli') && Math.abs(v.speed) > 60) {
      if (!rec.trailClock) rec.trailClock = 0;
      rec.trailClock -= 0.016;
      if (rec.trailClock <= 0) {
        rec.trailClock = 0.09;
        spawnTrail(v.x, y, v.y, v.team, v.type === 'plane' ? 2.2 : 1.4);
      }
    }
    if (v.type === 'ship' && Math.abs(v.speed) > 20) {
      if (!rec.wakeClock) rec.wakeClock = 0;
      rec.wakeClock -= 0.016;
      if (rec.wakeClock <= 0) {
        rec.wakeClock = 0.06;
        const bx = v.x - Math.cos(v.angle) * rec.def.length * 0.48;
        const bz = v.y - Math.sin(v.angle) * rec.def.length * 0.48;
        spawnWake(bx, bz, v.angle, rec.def.length * 0.18, 0.36);
        if (Math.random() < 0.5) {
          spawnWake(v.x + Math.cos(v.angle) * rec.def.length * 0.42 + rnd(-8, 8),
            v.y + Math.sin(v.angle) * rec.def.length * 0.42 + rnd(-8, 8), v.angle, rec.def.length * 0.09, 0.5);
        }
      }
    }
  }

  /* ------------------------------------------------------------------ */
  /* İZ, UYANDIRMA, PARÇACIKLAR                                          */
  /* ------------------------------------------------------------------ */
  function spawnTrail(x, y, z, team, scale) {
    if (!fxGroup) return;
    const mat = new THREE.SpriteMaterial({
      map: textures.soft,
      color: team === 'blue' ? 0x9fdcff : 0xffb0a0,
      transparent: true,
      opacity: 0.24,
      depthWrite: false,
      blending: THREE.AdditiveBlending
    });
    const sp = new THREE.Sprite(mat);
    sp.position.set(x, y, z);
    sp.scale.set(8 * scale, 8 * scale, 1);
    fxGroup.add(sp);
    trailSprites.push({ sprite: sp, age: 0, life: 0.55, grow: 14 * scale });
  }

  function spawnWake(x, z, angle, size, opacity) {
    if (!fxGroup) return;
    const mat = new THREE.MeshBasicMaterial({
      map: textures.foam,
      color: 0xe6f7fb,
      transparent: true,
      opacity: opacity === undefined ? 0.24 : opacity * 0.75,
      depthWrite: false,
      side: THREE.DoubleSide
    });
    const m = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), mat);
    m.rotation.x = -PI / 2;
    m.rotation.z = -angle;
    m.position.set(x, 0.22, z);
    m.scale.set(size * 3.8, size * 1.8, 1);
    fxGroup.add(m);
    trailSprites.push({ sprite: m, age: 0, life: 2.2, grow: size * 2.4, flat: true });
  }

  function nearestVehicleAlt(x, y, battle) {
    let best = 0;
    let bd = 150 * 150;
    for (const v of battle.vehicles) {
      const d = U.dist2(x, y, v.x, v.y);
      if (d < bd) {
        bd = d;
        best = vehicleAltitude(v);
      }
    }
    return best;
  }

  function particleBaseY(p, battle) {
    if (p.kind === 'wake' || p.kind === 'oil' || p.kind === 'splash' || p.kind === 'ring') return 0.35;
    if (p.kind === 'debris') return nearestVehicleAlt(p.x, p.y, battle) + 4;
    return nearestVehicleAlt(p.x, p.y, battle) + (p.kind === 'smoke' ? 12 : 6);
  }

  function makeParticle(p, battle) {
    const kind = p.kind || 'circle';
    let obj;
    if (kind === 'debris') {
      const geo = new THREE.BoxGeometry(1, 1, 1);
      const material = new THREE.MeshStandardMaterial({
        color: new THREE.Color(p.color || '#3b3b36'),
        roughness: 0.9,
        metalness: 0.1,
        transparent: true,
        opacity: 1
      });
      obj = new THREE.Mesh(geo, material);
      obj.scale.setScalar(Math.max(1.5, p.size * 0.55));
      obj.rotation.set(p.rot || 0, p.rot || 0, p.rot || 0);
      obj.position.set(p.x, particleBaseY(p, battle) + rnd(4, 18), p.y);
      if (fxGroup) fxGroup.add(obj);
      return {
        obj, kind, p, y: obj.position.y, vy: rnd(20, 55), age: 0,
        rx: rnd(-6, 6), rz: rnd(-6, 6)
      };
    }
    if (kind === 'wake' || kind === 'oil') {
      const material = new THREE.MeshBasicMaterial({
        map: kind === 'wake' ? textures.foam : textures.soft,
        color: new THREE.Color(p.color || (kind === 'wake' ? '#cfeaf2' : '#0a0d0d')),
        transparent: true,
        opacity: kind === 'wake' ? p.alpha * 0.6 : p.alpha,
        depthWrite: false,
        side: THREE.DoubleSide
      });
      obj = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), material);
      obj.rotation.x = -PI / 2;
      obj.rotation.z = -rnd(0, TAU);
      obj.position.set(p.x, 0.24, p.y);
      obj.scale.set(p.size * (kind === 'wake' ? 3.2 : 2.2), p.size * (kind === 'wake' ? 1.4 : 1.8), 1);
      if (fxGroup) fxGroup.add(obj);
      return { obj, kind, p, age: 0, flat: true };
    }
    const map = kind === 'spark' ? textures.star : kind === 'ring' ? textures.ring : textures.soft;
    const material = new THREE.SpriteMaterial({
      map: map,
      color: new THREE.Color(p.color || '#ffffff'),
      transparent: true,
      opacity: p.alpha,
      depthWrite: false,
      blending: THREE.AdditiveBlending
    });
    obj = new THREE.Sprite(material);
    const base = kind === 'ring' ? p.size * 2.2 : Math.max(2, p.size * 1.6);
    obj.scale.set(base, base, 1);
    obj.position.set(p.x, particleBaseY(p, battle) + (kind === 'spark' ? 5 : 2), p.y);
    if (fxGroup) fxGroup.add(obj);
    return { obj, kind, p, age: 0 };
  }

  function syncParticles(battle) {
    const seen = new Set();
    for (const p of battle.particles) {
      seen.add(p);
      let rec = particleRecs.get(p);
      if (!rec) {
        rec = makeParticle(p, battle);
        particleRecs.set(p, rec);
      }
      if (!rec || !rec.obj) continue;
      const t = clamp(p.age / p.life, 0, 1);
      const fade = Math.pow(1 - t, 1.5);
      rec.obj.position.x = p.x;
      rec.obj.position.z = p.y;
      if (rec.kind === 'debris') {
        rec.age += 0.016;
        rec.vy -= 90 * 0.016;
        rec.y += rec.vy * 0.016;
        const floor = 0.5;
        if (rec.y < floor) { rec.y = floor; rec.vy *= -0.32; }
        rec.obj.position.y = rec.y;
        rec.obj.rotation.x += rec.rx * 0.016;
        rec.obj.rotation.z += rec.rz * 0.016;
        rec.obj.scale.setScalar(Math.max(0.4, p.size * 0.55 * (1 - t * 0.45)));
        rec.obj.material.opacity = fade;
      } else if (rec.kind === 'ring') {
        const s = p.size * 2.2 + p.age * 55;
        rec.obj.scale.set(s, s, 1);
        rec.obj.material.opacity = p.alpha * fade;
      } else if (rec.kind === 'wake' || rec.kind === 'oil') {
        rec.obj.scale.set(p.size * (rec.kind === 'wake' ? 3.2 : 2.2), p.size * (rec.kind === 'wake' ? 1.4 : 1.8), 1);
        rec.obj.material.opacity = p.alpha * fade * (rec.kind === 'wake' ? 0.6 : 1);
      } else {
        const s = Math.max(2, p.size * 1.6) * (rec.kind === 'smoke' ? 1.2 : 1);
        rec.obj.scale.set(s, s, 1);
        rec.obj.material.opacity = p.alpha * fade;
      }
      if (rec.kind === 'smoke') rec.obj.material.rotation += 0.001;
    }
    for (const [p, rec] of particleRecs) {
      if (seen.has(p)) continue;
      if (rec.obj) {
        if (rec.obj.parent) rec.obj.parent.remove(rec.obj);
        disposeObject(rec.obj);
      }
      particleRecs.delete(p);
    }
  }

  function syncProjectiles(battle) {
    const seen = new Set();
    for (const p of battle.projectiles) {
      seen.add(p);
      let rec = projectileRecs.get(p);
      if (!rec) {
        rec = makeProjectile(p, battle);
        projectileRecs.set(p, rec);
      }
      if (!rec) continue;
      const alt = projectileHeight(p, battle);
      rec.obj.position.set(p.x, alt, p.y);
      const dir = new THREE.Vector3(Math.cos(p.angle), 0, Math.sin(p.angle));
      if (rec.stretch) {
        rec.obj.quaternion.setFromUnitVectors(new THREE.Vector3(1, 0, 0), dir);
      }
      rec.age += 0.016;
      if (rec.glow) {
        rec.glow.material.opacity = 0.55 + Math.sin(time * 30 + rec.seed) * 0.2;
      }
      if (p.kind === 'torpedo') {
        rec.trailClock = (rec.trailClock === undefined ? 0 : rec.trailClock) - 0.016;
        if (p.age > 0.05 && rec.trailClock <= 0) {
          rec.trailClock = 0.08;
          spawnWake(p.x - Math.cos(p.angle) * 8, p.y - Math.sin(p.angle) * 8, p.angle, 7, 0.24);
        }
      } else if (p.kind === 'gun' || p.kind === 'mg' || p.kind === 'auto') {
        rec.trailClock = (rec.trailClock === undefined ? 0 : rec.trailClock) - 0.016;
        if (rec.trailClock <= 0) {
          rec.trailClock = 0.035;
          spawnTrail(p.x, alt, p.y, p.team, 0.6);
        }
      }
    }
    for (const [p, rec] of projectileRecs) {
      if (seen.has(p)) continue;
      if (rec.obj) {
        if (rec.obj.parent) rec.obj.parent.remove(rec.obj);
        disposeObject(rec.obj);
      }
      projectileRecs.delete(p);
    }
  }

  function projectileHeight(p, battle) {
    const ownerType = p.owner ? p.owner.type : 'ship';
    const air = ownerType === 'plane' || ownerType === 'heli';
    if (p.kind === 'torpedo') return 0.8;
    if (p.kind === 'bomb') {
      const alt = p.owner ? vehicleAltitude(p.owner) + 10 : 100;
      return Math.max(1, alt * (1 - clamp(p.age / 1.7, 0, 1)));
    }
    if (p.kind === 'rocket') {
      const alt = air ? vehicleAltitude(p.owner) : 5;
      return Math.max(2, alt * (1 - clamp(p.age / 2.2, 0, 1) * 0.7));
    }
    return air ? vehicleAltitude(p.owner) : 6;
  }

  function makeProjectile(p, battle) {
    if (!fxGroup) return null;
    const group = new THREE.Group();
    const isBig = p.kind === 'torpedo' || p.kind === 'bomb' || p.kind === 'rocket';
    const color = new THREE.Color(p.color || '#ffd27a');
    if (isBig) {
      const geo = new THREE.CylinderGeometry(p.kind === 'torpedo' ? 1.4 : 1.9, p.kind === 'torpedo' ? 1.4 : 2.1,
        p.kind === 'torpedo' ? 14 : 9, 8);
      const m = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({
        color: p.kind === 'torpedo' ? 0x39494e : 0x55584d,
        metalness: 0.5, roughness: 0.45,
        emissive: color, emissiveIntensity: p.kind === 'rocket' ? 0.35 : 0.05
      }));
      m.rotation.z = -PI / 2;
      group.add(m);
    } else {
      const geo = new THREE.CylinderGeometry(0.55, 0.8, 9, 5);
      const m = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({
        color: color, transparent: true, opacity: 0.95, blending: THREE.AdditiveBlending, depthWrite: false
      }));
      m.rotation.z = -PI / 2;
      group.add(m);
    }
    let glow = null;
    if (p.kind === 'rocket' || p.kind === 'bomb' || p.kind === 'torpedo') {
      const gm = new THREE.SpriteMaterial({
        map: textures.soft, color: color, transparent: true, opacity: 0.65,
        depthWrite: false, blending: THREE.AdditiveBlending
      });
      glow = new THREE.Sprite(gm);
      glow.scale.set(p.kind === 'bomb' ? 18 : 10, p.kind === 'bomb' ? 18 : 10, 1);
      group.add(glow);
    }
    fxGroup.add(group);
    const stretch = p.kind !== 'torpedo' && p.kind !== 'bomb';
    group.rotation.order = 'YXZ';
    if (!stretch) group.rotation.y = -p.angle;
    return { obj: group, glow, stretch, seed: Math.random() * TAU, age: 0 };
  }

  /* ------------------------------------------------------------------ */
  /* ENKAZ                                                              */
  /* ------------------------------------------------------------------ */
  function buildWreck(w) {
    const fake = {
      def: w.def, type: w.type, skin: w.skin, team: w.team,
      angle: w.angle, turretAngle: w.angle, x: w.x, y: w.y,
      modules: {}, turretPositions: [],
      moduleList: []
    };
    for (const id of ['engine', 'steering', 'weapon', 'magazine']) {
      fake.modules[id] = { broken: false, ratio: 1 };
      fake.moduleList.push({ id, broken: false, ratio: 1 });
    }
    const lt = w.def.length;
    const spec = (window.MODULE_SPECS && window.MODULE_SPECS[w.type]) || [];
    // gerçek kule konumları
    const positions = [];
    const wpn = w.def.weapons.primary;
    const arr = [0.18, 0.3, 0.04, -0.23, -0.28];
    const count = w.type === 'ship' ? Math.min(4, wpn ? wpn.count : 1) : 1;
    for (let i = 0; i < count; i++) positions.push({ x: (arr[i] || 0.2) * lt, y: 0 });
    fake.turretPositions = positions;
    const rec = buildVehicleModel(fake);
    rec.group.position.set(w.x, 0, w.y);
    rec.group.rotation.y = -w.angle;
    rec.group.traverse(o => {
      if (o.material && o.material.isMeshStandardMaterial) {
        o.material = o.material.clone();
        o.material.color.multiplyScalar(0.36);
        o.material.roughness = 1;
        o.material.metalness = 0.05;
      }
      if (o.isMesh) { o.castShadow = false; o.receiveShadow = true; }
    });
    for (const t of rec.turrets) t.visible = false;
    if (w.type === 'ship') rec.group.rotation.z = rnd(-0.12, 0.12);
    return rec;
  }

  function syncWrecks(battle) {
    const seen = new Set();
    for (const w of battle.wrecks) {
      seen.add(w);
      let rec = wreckRecs.get(w);
      if (!rec) {
        rec = buildWreck(w);
        wreckRecs.set(w, rec);
      }
      const age = w.age || 0;
      const sink = w.type === 'ship' ? Math.max(0, age - 8) * 0.65 : 0;
      rec.group.position.set(w.x, -sink, w.y);
      if (w.type !== 'ship') rec.group.rotation.z = Math.min(0.18, age * 0.02);
      rec.group.rotation.y = -w.angle;
    }
    for (const [w, rec] of wreckRecs) {
      if (seen.has(w)) continue;
      if (rec.group.parent) rec.group.parent.remove(rec.group);
      disposeObject(rec.group);
      wreckRecs.delete(w);
    }
  }

  /* ------------------------------------------------------------------ */
  /* KAMERA                                                             */
  /* ------------------------------------------------------------------ */
  function cameraConfig(battle) {
    const type = battle.player ? battle.player.type : (battle.category === 'tanks' ? 'tank' : 'ship');
    const fovMul = CAM_FOV_VALUES[camFovIndex] || 1.0;
    if (battle.cameraMode === 'tactical') {
      if (type === 'ship') return { height: 470, dist: 520, fov: 50 * fovMul, look: 0.28 };
      if (type === 'tank') return { height: 300, dist: 320, fov: 52 * fovMul, look: 0.3 };
      if (type === 'infantry') return { height: 240, dist: 260, fov: 54 * fovMul, look: 0.28 };
      if (type === 'plane') return { height: 290, dist: 300, fov: 55 * fovMul, look: 0.24 };
      if (type === 'heli') return { height: 260, dist: 280, fov: 55 * fovMul, look: 0.24 };
      return { height: 260, dist: 280, fov: 55 * fovMul, look: 0.24 };
    }
    if (type === 'ship') return { height: 158, dist: 288, fov: 54 * fovMul, look: 0.55 };
    if (type === 'tank') return { height: 78, dist: 142, fov: 56 * fovMul, look: 0.55 };
    if (type === 'infantry') return { height: 46, dist: 96, fov: 60 * fovMul, look: 0.55 };
    if (type === 'plane') return { height: 48, dist: 165, fov: 58 * fovMul, look: 0.44 };
    if (type === 'heli') return { height: 42, dist: 132, fov: 58 * fovMul, look: 0.46 };
    return { height: 42, dist: 132, fov: 58 * fovMul, look: 0.46 };
  }

  R.setFreelook = function (enabled) {
    camFreelook.enabled = enabled;
  };

  R.setFreelookOffset = function (dx, dy) {
    camFreelook.yaw = clamp(camFreelook.yaw + dx * 0.004, -PI, PI);
    camFreelook.pitch = clamp(camFreelook.pitch + dy * 0.004, -PI * 0.35, PI * 0.35);
  };

  R.resetFreelook = function () {
    camFreelook.yaw = 0;
    camFreelook.pitch = 0;
  };

  R.toggleFov = function () {
    camFovIndex = (camFovIndex + 1) % CAM_FOV_VALUES.length;
  };

  R.getFovIndex = function () { return camFovIndex; };

  R.syncCamera = function (battle, immediate) {
    if (!camera || !battle) return;
    const target = battle.player && battle.player.alive ? battle.player : (battle.lastDeath || (battle.player || { x: battle.camera.x, y: battle.camera.y }));
    const cfg = cameraConfig(battle);
    const zoom = battle.camera.zoom || 1;
    const type = (battle.player || target).type;
    const alt = type === 'plane' || type === 'heli' ? vehicleAltitude(battle.player || target) : 0;
    const h = cfg.height / Math.max(0.2, zoom);
    const d = cfg.dist / Math.max(0.2, zoom);
    const shake = (battle.shake || 0) * 6;
    const sx = shake > 0 ? (Math.random() - 0.5) * shake : 0;
    const sz = shake > 0 ? (Math.random() - 0.5) * shake : 0;
    camera.fov = cfg.fov;
    camera.aspect = screenW / screenH;
    camera.updateProjectionMatrix();
    const tactical = battle.cameraMode === 'tactical';
    const baseYaw = (battle.camera.yaw === undefined ? (battle.player ? battle.player.angle : 0) : battle.camera.yaw);
    const yaw = tactical ? baseYaw : baseYaw + camFreelook.yaw;
    const pitch = camFreelook.pitch;
    const fx = Math.cos(yaw);
    const fz = Math.sin(yaw);
    if (tactical) {
      camera.position.set(battle.camera.x + sx, alt + h, battle.camera.y + d + sz);
      tmpVec.set(battle.camera.x, alt + 12, battle.camera.y - d * cfg.look);
    } else {
      camera.position.set(battle.camera.x - fx * d + sx, alt + h, battle.camera.y - fz * d + sz);
      const lookDist = d * cfg.look;
      tmpVec.set(
        battle.camera.x + fx * lookDist + sx,
        alt + 12 + Math.tan(pitch) * lookDist,
        battle.camera.y + fz * lookDist + sz
      );
    }
    camera.lookAt(tmpVec);
    camera.updateMatrixWorld();
  };

  R.screenToWorld = function (battle, sx, sy) {
    if (!camera || !battle) return { x: 3000, y: 3000 };
    R.syncCamera(battle);
    const playerType = battle.player ? battle.player.type : 'ship';
    if ((playerType === 'plane' || playerType === 'heli') && battle.vehicles) {
      for (const v of battle.vehicles) {
        if (!v.alive || v.team === (battle.player ? battle.player.team : 'blue')) continue;
        tmpVec.set(v.x, vehicleAltitude(v), v.y).project(camera);
        if (tmpVec.z > -1 && tmpVec.z < 1) {
          const px = (tmpVec.x * 0.5 + 0.5) * screenW;
          const py = (-tmpVec.y * 0.5 + 0.5) * screenH;
          if (Math.abs(px - sx) < 68 && Math.abs(py - sy) < 68) {
            return { x: v.x, y: v.y };
          }
        }
      }
    }
    screenVec.set((sx / screenW) * 2 - 1, -(sy / screenH) * 2 + 1);
    raycaster.setFromCamera(screenVec, camera);
    const planeY = 0;
    groundPlane.constant = -planeY;
    const hit = new THREE.Vector3();
    if (raycaster.ray.intersectPlane(groundPlane, hit)) {
      return { x: hit.x, y: hit.z };
    }
    const fallback = new THREE.Vector3();
    raycaster.ray.at(1500, fallback);
    return { x: fallback.x, y: fallback.z };
  };

  R.worldToScreen = function (x, alt, y) {
    if (!camera) return { x: 0, y: 0, visible: false };
    tmpVec.set(x, alt || 0, y).project(camera);
    return {
      x: (tmpVec.x * 0.5 + 0.5) * screenW,
      y: (-tmpVec.y * 0.5 + 0.5) * screenH,
      visible: tmpVec.z > -1 && tmpVec.z < 1
    };
  };

  /* ------------------------------------------------------------------ */
  /* ANA GÜNCELLEME                                                     */
  /* ------------------------------------------------------------------ */
  const tmpColor = new THREE.Color();

  /* Hava durumu ve gece-gündüz: ışık, sis, gökyüzü, pozlama */
  function applyEnv(battle) {
    const env = battle.env || {};
    const dark = clamp(env.dark || 0, 0, 1);
    const fog = clamp(env.fog || 0, 0, 1);
    const rain = clamp(env.rain || 0, 0, 1);
    const flash = env.flash || 0;
    const naval = battle.map.mode === 'naval';
    const baseFog = naval ? 0x7893a0 : 0xa7b49c;
    const baseBg = naval ? 0x07131b : 0x8fa591;
    const murk = clamp(dark * 0.85 + fog * 0.32 + rain * 0.24, 0, 0.93);
    if (scene.fog) {
      scene.fog.color.setHex(baseFog).lerp(tmpColor.setHex(0x0b1622), murk);
      scene.fog.far = Math.max(1700, 7600 - dark * 4200 - fog * 3400 - rain * 1000);
      scene.fog.near = Math.max(360, 1800 - dark * 1000 - fog * 900 - rain * 300);
    }
    if (scene.background) {
      scene.background.setHex(baseBg).lerp(tmpColor.setHex(0x081019), clamp(dark * 0.9 + rain * 0.3 + fog * 0.3, 0, 0.95));
    }
    if (skyUniforms) {
      skyUniforms.uTop.value.setHex(naval ? 0x06111c : 0x4b7395).lerp(tmpColor.setHex(0x050b14), dark);
      skyUniforms.uHorizon.value.setHex(naval ? 0x7c9aa6 : 0xb9c4b0).lerp(tmpColor.setHex(0x0d1a26), clamp(dark * 0.95 + rain * 0.4 + fog * 0.25, 0, 1));
    }
    if (sunLight) sunLight.intensity = 1.02 * (1 - dark * 0.86) * (1 - rain * 0.35) + flash * 0.85;
    if (fillLight) fillLight.intensity = 0.42 * (1 - dark * 0.7) + flash * 0.45;
    if (renderer) renderer.toneMappingExposure = 0.92 + flash * 0.9 - dark * 0.1;
  }

  function drawWeather(battle) {
    if (!octx) return;
    const env = battle.env || {};
    const rain = clamp(env.rain || 0, 0, 1);
    const snow = clamp(env.snow || 0, 0, 1);
    if (rain > 0.02) {
      const n = Math.round(130 * rain);
      octx.save();
      octx.strokeStyle = 'rgba(196,224,238,' + (0.1 + rain * 0.22).toFixed(3) + ')';
      octx.lineWidth = 1;
      octx.beginPath();
      for (let i = 0; i < n; i++) {
        const seed = i * 97.13;
        const x = ((seed * 13.7 + time * (560 + (i % 7) * 90)) % (screenW + 200)) - 100;
        const y = ((seed * 31.3 + time * (1050 + (i % 5) * 140)) % (screenH + 120)) - 60;
        octx.moveTo(x, y);
        octx.lineTo(x - 6, y + 22);
      }
      octx.stroke();
      octx.restore();
    }
    if (snow > 0.02) {
      const n = Math.round(120 * snow);
      octx.save();
      octx.fillStyle = 'rgba(235,245,252,' + (0.35 + snow * 0.4).toFixed(3) + ')';
      for (let i = 0; i < n; i++) {
        const seed = i * 53.71;
        const x = ((seed * 19.3 + time * (120 + (i % 6) * 30) + Math.sin(time * 1.5 + i) * 22) % (screenW + 20)) - 10;
        const y = ((seed * 41.9 + time * (150 + (i % 4) * 40)) % (screenH + 20)) - 10;
        octx.beginPath();
        octx.arc(x, y, 1.2 + (i % 3) * 0.6, 0, TAU);
        octx.fill();
      }
      octx.restore();
    }
    if (env.dark > 0.42) {
      octx.save();
      const g = octx.createRadialGradient(screenW * 0.5, screenH * 0.5, screenH * 0.25, screenW * 0.5, screenH * 0.5, screenH * 0.86);
      g.addColorStop(0, 'rgba(4,10,20,0)');
      g.addColorStop(1, 'rgba(4,10,20,' + ((env.dark - 0.42) * 1.1).toFixed(3) + ')');
      octx.fillStyle = g;
      octx.fillRect(0, 0, screenW, screenH);
      octx.restore();
    }
    if ((env.fog || 0) > 0.05) {
      octx.save();
      octx.fillStyle = 'rgba(188,204,200,' + ((env.fog) * 0.16).toFixed(3) + ')';
      octx.fillRect(0, 0, screenW, screenH);
      octx.restore();
    }
  }

  function updateCommon(dt, battle) {
    applyEnv(battle);
    if (waterUniforms) waterUniforms.uTime.value = time;
    if (sunLight && sunTarget) {
      sunTarget.position.set(battle.camera.x, 0, battle.camera.y);
      sunLight.position.set(battle.camera.x + 620, 1150, battle.camera.y - 720);
    }
    if (fillLight && fillTarget) {
      fillTarget.position.set(battle.camera.x, 0, battle.camera.y);
      fillLight.position.set(battle.camera.x - 480, 760, battle.camera.y + 860);
    }
    for (const c of cloudRecs) {
      c.grp.position.x += c.speed * dt;
      if (c.grp.position.x > 7000) c.grp.position.x = -900;
      c.grp.position.y = c.grp.position.y + Math.sin(time * 0.2 + c.phase) * 0.004;
    }
    for (const a of ambientSprites) {
      if (!a.sprite || !a.sprite.parent) continue;
      const p = 1 + Math.sin(time * 8 + a.phase) * 0.12;
      a.sprite.scale.setScalar(a.baseScale * p);
      if (a.sprite.material) a.sprite.material.opacity = 0.45 + Math.sin(time * 16 + a.phase) * 0.16;
    }

    for (const rec of zoneRecs) {
      const z = rec.zone;
      let hex = NEUTRAL_COLOR;
      if (z.owner) hex = teamColor3(z.owner);
      else if (z.control > 2) hex = TEAM_COLORS.blue;
      else if (z.control < -2) hex = TEAM_COLORS.red;
      rec.target.setHex(hex);
      rec.color.lerp(rec.target, 1 - Math.exp(-dt * 2.8));
      rec.ringMat.color.copy(rec.color);
      rec.innerMat.color.copy(rec.color);
      rec.beamMat.color.copy(rec.color);
      const pulse = 1 + Math.sin(time * 1.8 + rec.pulse) * 0.006 + (z.contested ? 0.012 : 0);
      rec.ring.scale.set(pulse, pulse, 1);
      rec.inner.scale.set(pulse, pulse, 1);
      rec.ringMat.opacity = z.owner ? 0.7 : 0.34;
      rec.innerMat.opacity = 0.22 + Math.abs(z.control) / 100 * 0.25;
      rec.beamMat.opacity = (z.owner ? 0.09 : 0.038) + (z.contested ? 0.022 : 0);
      rec.sprite.position.y = (rec.baseY || 0) + 96 + Math.sin(time * 1.25 + rec.pulse) * 3;
    }
    for (const f of flagRecs) {
      const z = f.zone;
      let hex = NEUTRAL_COLOR;
      if (f.forceTeam) hex = teamColor3(f.forceTeam);
      else if (z.owner) hex = teamColor3(z.owner);
      else if (z.control > 2) hex = TEAM_COLORS.blue;
      else if (z.control < -2) hex = TEAM_COLORS.red;
      tmpColor.setHex(hex);
      f.flagMat.color.lerp(tmpColor, 1 - Math.exp(-dt * 2.5));
      if (f.flagMat.emissive) f.flagMat.emissive.copy(f.flagMat.color).multiplyScalar(0.2);
      const wave = Math.sin(time * 2.4 + f.phase);
      f.flag.rotation.y = wave * 0.16;
      f.flag.rotation.z = wave * 0.06;
      f.flag.position.y = f.baseY + wave * 0.5;
    }
  }

  function updateTrails(dt) {
    for (let i = trailSprites.length - 1; i >= 0; i--) {
      const rec = trailSprites[i];
      rec.age += dt;
      const t = rec.age / rec.life;
      if (t >= 1 || !rec.sprite || !rec.sprite.parent) {
        if (rec.sprite) {
          if (rec.sprite.parent) rec.sprite.parent.remove(rec.sprite);
          disposeObject(rec.sprite);
        }
        trailSprites.splice(i, 1);
        continue;
      }
      if (rec.baseOp === undefined) rec.baseOp = rec.sprite.material.opacity;
      rec.sprite.material.opacity = rec.baseOp * Math.pow(1 - t, 1.4);
      if (rec.sprite.isSprite) {
        rec.sprite.scale.multiplyScalar(1 + dt * 0.55);
      } else {
        rec.sprite.scale.x *= 1 + dt * 0.2;
        rec.sprite.scale.y *= 1 + dt * 0.08;
      }
    }
  }

  function updateDebris(dt) {
    for (let i = debrisAnims.length - 1; i >= 0; i--) {
      const a = debrisAnims[i];
      a.age += dt;
      const t = a.age / a.life;
      if (t >= 1) {
        if (a.obj.parent) a.obj.parent.remove(a.obj);
        disposeObject(a.obj);
        debrisAnims.splice(i, 1);
        continue;
      }
      a.obj.position.x += a.vx * dt;
      a.obj.position.y += a.vy * dt;
      a.obj.position.z += a.vz * dt;
      a.vy -= 115 * dt;
      if (a.obj.position.y < 1.2) {
        a.obj.position.y = 1.2;
        a.vy *= -0.25;
        a.vx *= 0.72;
        a.vz *= 0.72;
      }
      a.obj.rotation.x += a.rx * dt;
      a.obj.rotation.y += a.ry * dt;
      a.obj.rotation.z += a.rz * dt;
      if (t > 0.68) {
        a.obj.traverse(o => {
          if (o.material && o.material.opacity !== undefined) {
            o.material.transparent = true;
            o.material.opacity = clamp((1 - t) / 0.32, 0, 1);
          }
        });
      }
    }
  }

  R.render = function (battle, dt) {
    if (!renderer || !scene || !battle) return;
    dt = Math.min(0.05, Math.max(0.001, dt || 0.016));
    time += dt;
    updateCommon(dt, battle);
    for (const v of battle.vehicles) syncVehicle(v, battle);
    syncProjectiles(battle);
    syncParticles(battle);
    syncWrecks(battle);
    updateTrails(dt);
    updateDebris(dt);
    R.syncCamera(battle);
    renderer.render(scene, camera);
    drawOverlay(battle);
  };

  /* ------------------------------------------------------------------ */
  /* EKRAN ÜSTÜ: ETİKETLER, HASAR YAZILARI, NİŞANGAH                    */
  /* ------------------------------------------------------------------ */
  function drawOverlay(battle) {
    if (!octx) return;
    octx.setTransform(dpr, 0, 0, dpr, 0, 0);
    octx.clearRect(0, 0, screenW, screenH);
    const player = battle.player;
    if (!player) return;
    const px = player.x;
    const py = player.y;

    for (const v of battle.vehicles) {
      if (!v.alive || v.isPlayer) continue;
      const dist = Math.hypot(v.x - px, v.y - py);
      if (dist > 3000) continue;
      const surface = battle.map && battle.map.surfaceY && v.type === 'tank' ? battle.map.surfaceY(v.x, v.y) : 0;
      const top = surface + vehicleAltitude(v) +
        (v.type === 'ship' ? 34 : v.type === 'tank' ? 20 : 16) +
        (v.type === 'plane' ? 6 : 0);
      const p = R.worldToScreen(v.x, top, v.y);
      if (!p.visible) continue;
      if (p.x < -80 || p.x > screenW + 80 || p.y < -60 || p.y > screenH + 60) continue;
      const alpha = clamp(1 - Math.max(0, dist - 1250) / 1700, 0.22, 1);
      const enemy = v.team !== player.team;
      const col = teamHex(v.team);
      octx.save();
      octx.globalAlpha = alpha;
      octx.textAlign = 'center';
      octx.font = '600 11px Bahnschrift, Segoe UI, sans-serif';
      octx.lineWidth = 3;
      octx.strokeStyle = 'rgba(0,0,0,0.7)';
      octx.strokeText(v.name, p.x, p.y);
      octx.fillStyle = enemy ? col : 'rgba(210,236,246,0.92)';
      octx.fillText(v.name, p.x, p.y);
      const bw = 48;
      const by = p.y + 6;
      octx.fillStyle = 'rgba(0,0,0,0.5)';
      octx.fillRect(p.x - bw / 2, by, bw, 3.4);
      const ratio = clamp(v.hp / v.maxHp, 0, 1);
      octx.fillStyle = ratio > 0.55 ? '#6fe0a1' : ratio > 0.28 ? '#ffd166' : '#ff6f6f';
      octx.fillRect(p.x - bw / 2, by, bw * ratio, 3.4);
      if (enemy) {
        octx.beginPath();
        octx.moveTo(p.x, by + 9);
        octx.lineTo(p.x - 4, by + 4.5);
        octx.lineTo(p.x + 4, by + 4.5);
        octx.closePath();
        octx.fillStyle = col;
        octx.globalAlpha = alpha * 0.8;
        octx.fill();
      }
      octx.restore();
    }

    const hover = battle.hoverTarget;
    if (hover && hover.alive) {
      const top = vehicleAltitude(hover) + (hover.type === 'ship' ? 18 : hover.type === 'tank' ? 10 : 4);
      const p = R.worldToScreen(hover.x, top, hover.y);
      if (p.visible) {
        octx.save();
        octx.strokeStyle = '#ffd166';
        octx.lineWidth = 1.4;
        octx.globalAlpha = 0.92;
        const s = 24;
        const corners = [[-1, -1], [1, -1], [-1, 1], [1, 1]];
        for (const c of corners) {
          const x = p.x + c[0] * s;
          const y = p.y + c[1] * s;
          octx.beginPath();
          octx.moveTo(x, y + (c[1] > 0 ? -8 : 8));
          octx.lineTo(x, y);
          octx.lineTo(x + (c[0] > 0 ? -8 : 8), y);
          octx.stroke();
        }
        const dist = Math.round(Math.hypot(hover.x - px, hover.y - py));
        octx.font = '600 11px Bahnschrift, Segoe UI, sans-serif';
        octx.textAlign = 'center';
        octx.fillStyle = '#ffd166';
        octx.fillText(hover.name + ' · ' + dist + ' m', p.x, p.y - s - 9);
        octx.restore();
      }
    }

    for (const t of battle.texts) {
      const alt = nearestVehicleAlt(t.x, t.y, battle) + 24;
      const p = R.worldToScreen(t.x, alt, t.y);
      if (!p.visible) continue;
      if (p.x < 0 || p.x > screenW || p.y < 0 || p.y > screenH) continue;
      const alpha = clamp(1 - t.age / t.life, 0, 1);
      const fs = clamp(t.size * 1.05, 11, 30);
      octx.save();
      octx.globalAlpha = alpha;
      octx.textAlign = 'center';
      octx.font = '700 ' + fs + 'px Bahnschrift, Segoe UI, sans-serif';
      octx.lineWidth = 4;
      octx.strokeStyle = 'rgba(0,0,0,0.75)';
      octx.strokeText(t.text, p.x, p.y);
      octx.fillStyle = t.color || '#ffd166';
      octx.fillText(t.text, p.x, p.y);
      octx.restore();
    }

    const mx = battle.input.mx;
    const my = battle.input.my;
    if (mx > 0 && my > 0 && mx < screenW && my < screenH) {
      const locked = !!(hover && hover.alive);
      octx.save();
      octx.translate(mx, my);
      octx.strokeStyle = locked ? 'rgba(255,209,102,0.95)' : 'rgba(222,243,250,0.88)';
      octx.lineWidth = 1.35;
      octx.beginPath();
      octx.arc(0, 0, 9, 0, TAU);
      octx.stroke();
      octx.beginPath();
      for (const a of [0, PI / 2, PI, PI * 1.5]) {
        const ca = Math.cos(a);
        const sa = Math.sin(a);
        octx.moveTo(ca * 12, sa * 12);
        octx.lineTo(ca * 20, sa * 20);
      }
      octx.stroke();
      octx.fillStyle = locked ? '#ffd166' : 'rgba(232,248,255,0.9)';
      octx.beginPath();
      octx.arc(0, 0, 1.7, 0, TAU);
      octx.fill();
      octx.restore();
    }

    /* Komutan emri alan müttefikler: altın halka */
    for (const v of battle.vehicles) {
      if (!v.alive || v.team !== player.team || !v.commanderOrder) continue;
      const p = R.worldToScreen(v.x, 6, v.y);
      if (!p.visible) continue;
      octx.save();
      octx.globalAlpha = 0.85;
      octx.strokeStyle = '#ffd166';
      octx.lineWidth = 1.6;
      octx.beginPath();
      octx.arc(p.x, p.y, 15, 0, TAU);
      octx.stroke();
      octx.restore();
    }

    /* İHA keşif işaretleri: tespit edilen düşmanlar kırmızı üçgen */
    if (battle.droneTime > 0) {
      for (const v of battle.vehicles) {
        if (!v.alive || v.team === player.team) continue;
        const p = R.worldToScreen(v.x, 10, v.y);
        if (!p.visible) continue;
        octx.save();
        octx.globalAlpha = 0.9;
        octx.strokeStyle = 'rgba(255,96,96,0.9)';
        octx.lineWidth = 1.5;
        octx.beginPath();
        octx.moveTo(p.x, p.y - 26);
        octx.lineTo(p.x + 9, p.y - 12);
        octx.lineTo(p.x - 9, p.y - 12);
        octx.closePath();
        octx.stroke();
        octx.restore();
      }
    }

    drawWeather(battle);
  }

  /* ------------------------------------------------------------------ */
  /* TAKTİK HARİTA                                                      */
  /* ------------------------------------------------------------------ */
  function bakeMinimap(battle) {
    const size = 512;
    const c = document.createElement('canvas');
    c.width = c.height = size;
    const ctx = c.getContext('2d');
    const map = battle.map;
    const s = size / map.width;
    const naval = map.mode === 'naval';
    const mixed = map.mode === 'mixed';

    ctx.fillStyle = naval ? '#07202c' : '#3d4a2c';
    ctx.fillRect(0, 0, size, size);

    if (naval) {
      const grad = ctx.createLinearGradient(0, 0, size, size);
      grad.addColorStop(0, 'rgba(20,58,74,0.55)');
      grad.addColorStop(1, 'rgba(8,30,42,0.2)');
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, size, size);
      for (const isl of map.islands) {
        ctx.beginPath();
        isl.points.forEach((p, i) => {
          const x = p.x * s;
          const y = p.y * s;
          if (i === 0) ctx.moveTo(x, y);
          else ctx.lineTo(x, y);
        });
        ctx.closePath();
        ctx.fillStyle = isl.rock ? '#62685f' : '#8b9060';
        ctx.fill();
        ctx.strokeStyle = 'rgba(213,226,182,0.4)';
        ctx.lineWidth = 1;
        ctx.stroke();
      }
    } else {
      if (mixed) {
        ctx.beginPath();
        map.river.points.forEach((p, i) => {
          if (i === 0) ctx.moveTo(p.x * s, p.y * s);
          else ctx.lineTo(p.x * s, p.y * s);
        });
        ctx.closePath();
        ctx.fillStyle = '#275c70';
        ctx.fill();
        ctx.strokeStyle = 'rgba(206,225,174,0.45)';
        ctx.lineWidth = 1.4;
        ctx.stroke();
        for (const isl of map.islands) {
          ctx.beginPath();
          isl.points.forEach((p, i) => {
            if (i === 0) ctx.moveTo(p.x * s, p.y * s);
            else ctx.lineTo(p.x * s, p.y * s);
          });
          ctx.closePath();
          ctx.fillStyle = '#8b9060';
          ctx.fill();
          ctx.strokeStyle = 'rgba(230,225,180,0.5)';
          ctx.lineWidth = 1;
          ctx.stroke();
        }
        for (const b of map.bridges) {
          ctx.fillStyle = '#9c855e';
          ctx.fillRect((b.x - b.w / 2) * s, (b.y - b.d / 2) * s, b.w * s, b.d * s);
        }
      } else {
        for (const lake of map.lakes) {
          ctx.beginPath();
          lake.points.forEach((p, i) => {
            if (i === 0) ctx.moveTo(p.x * s, p.y * s);
            else ctx.lineTo(p.x * s, p.y * s);
          });
          ctx.closePath();
          ctx.fillStyle = '#275c70';
          ctx.fill();
          ctx.strokeStyle = 'rgba(220,230,180,0.35)';
          ctx.stroke();
        }
      }
      for (const f of map.fields) {
        ctx.save();
        ctx.translate(f.x * s, f.y * s);
        ctx.rotate(f.angle);
        ctx.fillStyle = f.color;
        ctx.globalAlpha = 0.75;
        ctx.fillRect(-f.w * s / 2, -f.h * s / 2, f.w * s, f.h * s);
        ctx.restore();
      }
      for (const t of map.trees) {
        ctx.fillStyle = t.dark ? 'rgba(35,62,30,0.8)' : 'rgba(55,87,42,0.7)';
        ctx.beginPath();
        ctx.arc(t.x * s, t.y * s, Math.max(0.7, t.r * s * 0.8), 0, TAU);
        ctx.fill();
      }
      for (const road of map.roads) {
        ctx.beginPath();
        road.forEach((p, i) => {
          if (i === 0) ctx.moveTo(p.x * s, p.y * s);
          else ctx.lineTo(p.x * s, p.y * s);
        });
        ctx.strokeStyle = 'rgba(206,192,150,0.55)';
        ctx.lineWidth = 2.4;
        ctx.stroke();
      }
    }

    for (const d of map.docks) {
      ctx.save();
      ctx.translate(d.x * s, d.y * s);
      ctx.rotate(-d.angle);
      ctx.fillStyle = '#9a7c50';
      ctx.fillRect(0, 0, Math.max(2.2, d.width * s), Math.max(3, d.len * s));
      ctx.restore();
    }

    for (const b of map.buildings) {
      ctx.save();
      ctx.translate(b.x * s, b.y * s);
      ctx.rotate(b.angle);
      ctx.fillStyle = naval ? '#c4b083' : '#7f7359';
      ctx.fillRect(-b.w * s / 2, -b.h * s / 2, b.w * s, b.h * s);
      ctx.restore();
    }
    for (const town of map.towns) {
      ctx.fillStyle = 'rgba(225,211,167,0.8)';
      ctx.beginPath();
      ctx.arc(town.x * s, town.y * s, 2.6, 0, TAU);
      ctx.fill();
    }

    ctx.strokeStyle = 'rgba(150,195,210,0.1)';
    ctx.lineWidth = 1;
    for (let i = 1; i < 6; i++) {
      ctx.beginPath();
      ctx.moveTo(i * size / 6, 0);
      ctx.lineTo(i * size / 6, size);
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(0, i * size / 6);
      ctx.lineTo(size, i * size / 6);
      ctx.stroke();
    }
    minimapBase = c;
    minimapBattle = map;
  }

  R.drawMinimap = function (canvas, battle) {
    if (!canvas || !battle) return;
    const w = canvas.clientWidth || 190;
    const h = canvas.clientHeight || 190;
    if (!w || !h) return;
    const mdpr = Math.min(2, window.devicePixelRatio || 1);
    if (canvas.width !== Math.round(w * mdpr) || canvas.height !== Math.round(h * mdpr)) {
      canvas.width = Math.round(w * mdpr);
      canvas.height = Math.round(h * mdpr);
    }
    const ctx = canvas.getContext('2d');
    ctx.setTransform(mdpr, 0, 0, mdpr, 0, 0);
    ctx.clearRect(0, 0, w, h);
    if (minimapBattle !== battle.map || !minimapBase) bakeMinimap(battle);
    const pad = 5;
    const size = Math.min(w, h) - pad * 2;
    const ox = (w - size) / 2;
    const oy = (h - size) / 2;
    const s = size / battle.map.width;

    ctx.save();
    ctx.beginPath();
    ctx.rect(ox, oy, size, size);
    ctx.clip();
    ctx.drawImage(minimapBase, ox, oy, size, size);

    // bölgeler
    for (const z of battle.zones) {
      const x = ox + z.x * s;
      const y = oy + z.y * s;
      const r = z.r * s;
      ctx.beginPath();
      ctx.arc(x, y, r, 0, TAU);
      ctx.fillStyle = z.owner === 'blue' ? 'rgba(74,183,255,0.2)' :
        z.owner === 'red' ? 'rgba(255,93,93,0.2)' : 'rgba(200,220,230,0.1)';
      ctx.fill();
      ctx.strokeStyle = z.owner === 'blue' ? '#4ab7ff' :
        z.owner === 'red' ? '#ff5d5d' : 'rgba(196,218,230,0.45)';
      ctx.lineWidth = z.contested ? 1.8 : 1;
      ctx.stroke();
      ctx.font = '700 10px Bahnschrift, Segoe UI, sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillStyle = z.owner === 'blue' ? '#a6e0ff' : z.owner === 'red' ? '#ffb3b3' : '#dcecf3';
      ctx.fillText(z.id, x, y);
    }

    // araçlar
    for (const v of battle.vehicles) {
      if (!v.alive) continue;
      const x = ox + v.x * s;
      const y = oy + v.y * s;
      ctx.save();
      ctx.translate(x, y);
      ctx.rotate(v.angle + PI / 2);
      ctx.beginPath();
      ctx.moveTo(0, -5.2);
      ctx.lineTo(3.4, 4.2);
      ctx.lineTo(0, 2.2);
      ctx.lineTo(-3.4, 4.2);
      ctx.closePath();
      ctx.fillStyle = v.team === 'blue' ? (v.isPlayer ? '#ffffff' : '#4ab7ff') : '#ff5d5d';
      ctx.globalAlpha = v.isPlayer ? 1 : 0.9;
      ctx.fill();
      ctx.strokeStyle = 'rgba(0,0,0,0.55)';
      ctx.lineWidth = 0.7;
      ctx.stroke();
      ctx.restore();
      if (v.isPlayer) {
        ctx.beginPath();
        ctx.arc(x, y, 7, 0, TAU);
        ctx.strokeStyle = 'rgba(255,255,255,0.8)';
        ctx.lineWidth = 1;
        ctx.stroke();
      }
    }

    // duman bulutları, mayınlar, komutan emir hedefleri
    if (battle.smokeZones) {
      for (const sm of battle.smokeZones) {
        ctx.beginPath();
        ctx.arc(ox + sm.x * s, oy + sm.y * s, sm.r * s, 0, TAU);
        ctx.fillStyle = 'rgba(214,220,220,0.35)';
        ctx.fill();
      }
    }
    if (battle.mines) {
      for (const m of battle.mines) {
        if (m.dead) continue;
        ctx.beginPath();
        ctx.arc(ox + m.x * s, oy + m.y * s, 2.2, 0, TAU);
        ctx.fillStyle = '#ffb347';
        ctx.fill();
      }
    }
    if (battle.orderMarks) {
      for (const om of battle.orderMarks) {
        const mx = ox + om.x * s, my = oy + om.y * s;
        ctx.strokeStyle = 'rgba(255,209,102,0.9)';
        ctx.lineWidth = 1.4;
        ctx.beginPath();
        ctx.moveTo(mx - 4, my - 4); ctx.lineTo(mx + 4, my + 4);
        ctx.moveTo(mx + 4, my - 4); ctx.lineTo(mx - 4, my + 4);
        ctx.stroke();
      }
    }
    if (battle.strikeMark) {
      const smx = ox + battle.strikeMark.x * s, smy = oy + battle.strikeMark.y * s;
      ctx.strokeStyle = 'rgba(255,120,90,0.9)';
      ctx.lineWidth = 1.4;
      ctx.beginPath(); ctx.arc(smx, smy, 5 + Math.sin(time * 8) * 1.5, 0, TAU); ctx.stroke();
    }

    // görüş alanı
    const vr = battle.viewRect;
    if (vr && vr.w > 0) {
      ctx.strokeStyle = 'rgba(220,240,250,0.22)';
      ctx.lineWidth = 1;
      ctx.strokeRect(ox + vr.x * s, oy + vr.y * s, vr.w * s, vr.h * s);
    }
    ctx.restore();

    ctx.strokeStyle = 'rgba(146,196,216,0.4)';
    ctx.lineWidth = 1;
    ctx.strokeRect(ox + 0.5, oy + 0.5, size - 1, size - 1);
    ctx.strokeStyle = 'rgba(0,0,0,0.35)';
    ctx.strokeRect(ox - 1.5, oy - 1.5, size + 3, size + 3);
  };

  /* ------------------------------------------------------------------ */
  /* LİMAN ÖNİZLEMESİ (3D)                                              */
  /* ------------------------------------------------------------------ */
  function clearPreviewScene(pv) {
    if (!pv || !pv.scene) return;
    const sc = pv.scene;
    for (let i = sc.children.length - 1; i >= 0; i--) {
      const c = sc.children[i];
      sc.remove(c);
      disposeObject(c);
    }
  }

  function disposePreview() {
    if (!preview) return;
    clearPreviewScene(preview);
    if (preview.renderer) preview.renderer.dispose();
    preview = null;
  }
  R.disposePreview = disposePreview;

  function ensurePreview(canvas) {
    if (preview && preview.canvas === canvas && preview.renderer) return preview;
    disposePreview();
    let pr;
    try {
      pr = new THREE.WebGLRenderer({
        canvas: canvas, antialias: true, alpha: true,
        powerPreference: 'high-performance'
      });
    } catch (e) {
      console.error('Önizleme WebGL başlatılamadı:', e);
      return null;
    }
    pr.setPixelRatio(Math.min(2, window.devicePixelRatio || 1));
    pr.outputEncoding = THREE.LinearEncoding;
    pr.toneMapping = THREE.ACESFilmicToneMapping;
    pr.toneMappingExposure = 0.96;
    pr.shadowMap.enabled = true;
    pr.shadowMap.type = THREE.PCFSoftShadowMap;
    pr.setClearColor(0x000000, 0);
    const sc = new THREE.Scene();
    const cam = new THREE.PerspectiveCamera(38, 1.5, 0.5, 9000);
    preview = {
      canvas: canvas, renderer: pr, scene: sc, camera: cam,
      key: '', model: null, baseY: 0, lastT: 0,
      waterUniforms: null, width: 0, height: 0
    };
    return preview;
  }

  function buildPreviewScene(pv, def, skinId) {
    clearPreviewScene(pv);
    const sc = pv.scene;
    sc.background = null;
    sc.fog = null;
    pv.waterUniforms = null;
    const skin = GameData.skinFor(def.category, skinId);
    const isShip = def.type === 'ship';
    const size = Math.max(def.length * (isShip ? 1 : 1.12), def.beam * 1.8, 58);

    const hemi = new THREE.HemisphereLight(isShip ? 0xa8d4e2 : 0xd8e7f0, 0x1a2a22, 0.55);
    sc.add(hemi);
    const key = new THREE.DirectionalLight(0xffe7c4, 1.15);
    key.position.set(size * 1.3, size * 1.5, size * 0.9);
    key.castShadow = true;
    key.shadow.mapSize.set(1024, 1024);
    key.shadow.camera.near = 1;
    key.shadow.camera.far = size * 6;
    key.shadow.camera.left = -size;
    key.shadow.camera.right = size;
    key.shadow.camera.top = size;
    key.shadow.camera.bottom = -size;
    key.shadow.bias = -0.001;
    sc.add(key);
    const rim = new THREE.DirectionalLight(0x6ac8ff, 0.5);
    rim.position.set(-size * 1.4, size * 1.0, -size * 1.1);
    sc.add(rim);
    const fill = new THREE.PointLight(0x9fd8ff, 0.35, size * 4);
    fill.position.set(0, size * 0.8, size * 1.4);
    sc.add(fill);

    if (isShip) {
      const geo = new THREE.CircleGeometry(size * 2.4, 64);
      const wmat = makeWaterMaterial({ fog: false, amp: 1.4, deep: 0x061e29, shallow: 0x1b4e5f });
      const water = new THREE.Mesh(geo, wmat);
      water.rotation.x = -PI / 2;
      water.position.y = 0;
      water.receiveShadow = true;
      sc.add(water);
      pv.waterUniforms = wmat.userData.uniforms;
    } else {
      const base = new THREE.Mesh(
        new THREE.CylinderGeometry(size * 0.88, size * 0.96, 7, 56),
        new THREE.MeshStandardMaterial({ color: 0x141d22, roughness: 0.78, metalness: 0.35 })
      );
      base.position.y = -4.2;
      base.receiveShadow = true;
      sc.add(base);
      const plate = new THREE.Mesh(
        new THREE.CylinderGeometry(size * 0.8, size * 0.82, 1.0, 56),
        new THREE.MeshStandardMaterial({ color: 0x263137, roughness: 0.7, metalness: 0.45 })
      );
      plate.position.y = -0.2;
      plate.receiveShadow = true;
      sc.add(plate);
      const ring = new THREE.Mesh(
        new THREE.RingGeometry(size * 0.6, size * 0.63, 64),
        new THREE.MeshBasicMaterial({
          color: 0x58c7e8, transparent: true, opacity: 0.3,
          side: THREE.DoubleSide, blending: THREE.AdditiveBlending, depthWrite: false
        })
      );
      ring.rotation.x = -PI / 2;
      ring.position.y = 0.36;
      sc.add(ring);
    }

    const fake = {
      def: def, type: def.type, category: def.category, team: 'blue',
      skin: skin, skinId: skinId, angle: 0, turretAngle: 0.4,
      x: 0, y: 0, speed: 0, rudder: 0, throttle: 0.8,
      hitFlash: 0, isPlayer: false, primaryTimer: 0, secondaryTimer: 0,
      modules: {}, moduleList: [], turretPositions: []
    };
    for (const id of ['engine', 'steering', 'weapon', 'magazine']) {
      fake.modules[id] = { broken: false, ratio: 1, name: id };
      fake.moduleList.push({ id: id, broken: false, ratio: 1, name: id });
    }
    if (isShip) {
      const n = Math.min(4, (def.weapons.primary && def.weapons.primary.count) || 1);
      const arr = {
        1: [0.18], 2: [0.3, -0.16], 3: [0.32, 0.04, -0.23], 4: [0.33, 0.15, -0.08, -0.28]
      }[n] || [0.18];
      fake.turretPositions = arr.map(f => ({ x: f * def.length, y: 0 }));
    }
    const rec = buildVehicleModel(fake, sc);
    pv.model = rec;
    pv.baseY = isShip ? 0 : def.type === 'plane' ? def.length * 0.34 : def.type === 'heli' ? def.length * 0.22 : 0;
    rec.group.position.y = pv.baseY;
    rec.group.rotation.y = -0.62;
    pv.def = def;
    pv.skinId = skinId;
    const cam = pv.camera;
    const dist = size * 2.05 + 45;
    cam.position.set(dist * 0.46, size * 0.52, dist);
    cam.lookAt(0, size * 0.1, 0);
    cam.near = Math.max(0.5, dist * 0.01);
    cam.far = dist * 8;
    cam.updateProjectionMatrix();
  }

  R.drawPreview = function (canvas, def, skinId, tsec) {
    if (!canvas || !def) return;
    const pv = ensurePreview(canvas);
    if (!pv) return;
    const cw = canvas.clientWidth || 640;
    const ch = canvas.clientHeight || 420;
    if (cw <= 0 || ch <= 0) return;
    if (pv.width !== cw || pv.height !== ch) {
      pv.width = cw;
      pv.height = ch;
      pv.renderer.setPixelRatio(Math.min(2, window.devicePixelRatio || 1));
      pv.renderer.setSize(cw, ch, false);
      pv.camera.aspect = cw / ch;
      pv.camera.updateProjectionMatrix();
    }
    const key = def.id + '|' + (skinId || 'std');
    if (pv.key !== key) {
      pv.key = key;
      buildPreviewScene(pv, def, skinId);
    }
    const t = tsec || performance.now() / 1000;
    let dt = t - (pv.lastT || t);
    dt = clamp(dt, 0, 0.05);
    pv.lastT = t;
    const rec = pv.model;
    if (!rec) return;
    const isShip = def.type === 'ship';
    rec.group.rotation.y = -0.62 + Math.sin(t * 0.22) * 0.16;
    rec.group.position.y = pv.baseY + Math.sin(t * 0.9) * (isShip ? 0.8 : def.type === 'plane' ? 1.2 : 0.4);
    for (const tg of rec.turrets) tg.rotation.y = -0.32 + Math.sin(t * 0.5) * 0.14;
    for (const r of rec.rotors) {
      if (r.axis === 'y') r.obj.rotation.y += (r.speed * 0.6) * dt;
      else if (r.axis === 'x') r.obj.rotation.x += (r.speed * 0.6) * dt;
      else r.obj.rotation.z += (r.speed * 0.6) * dt;
    }
    if (rec.radar) rec.radar.rotation.y = t * 0.6;
    for (const f of [rec.teamFlag]) {
      if (f && f.flag) f.flag.rotation.y = Math.sin(t * 2.2) * 0.16;
    }
    if (pv.model && pv.model.teamLights) {
      for (const lm of pv.model.teamLights) {
        if (lm && lm.opacity !== undefined) lm.opacity = 0.7 + Math.sin(t * 3) * 0.25;
      }
    }
    if (pv.waterUniforms) pv.waterUniforms.uTime.value = t;
    pv.renderer.render(pv.scene, pv.camera);
  };

  /* ------------------------------------------------------------------ */
  /* SON                                                                */
  /* ------------------------------------------------------------------ */
  R.debug = function () {
    return {
      scene, camera, renderer, worldGroup, fxGroup, preview,
      zoneRecs, flagRecs, vehicleRecs, debrisAnims,
      getTime: function () { return time; }
    };
  };
})();
