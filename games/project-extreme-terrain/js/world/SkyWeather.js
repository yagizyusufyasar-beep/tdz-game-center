// Dynamic sky dome, sun/moon lighting, weather state machine, precipitation and lightning.
import * as THREE from 'three';
import { clamp, lerp, smoothstep, damp, mulberry32, TAU } from '../core/MathUtils.js';

export const WEATHER_TYPES = {
  clear: { id: 'clear', label: 'Clear', cloudCoverage: 0.16, cloudDark: 0.0, cloudOcclusion: 0.45, fogNear: 300, fogFar: 1020, wind: 0.25, rain: 0, snow: 0, wetTarget: 0.0, snowTarget: 0.0, lightning: false, auto: true },
  cloudy: { id: 'cloudy', label: 'Cloudy', cloudCoverage: 0.68, cloudDark: 0.32, cloudOcclusion: 0.78, fogNear: 220, fogFar: 900, wind: 0.42, rain: 0, snow: 0, wetTarget: 0.12, snowTarget: 0.0, lightning: false, auto: true },
  rain: { id: 'rain', label: 'Heavy Rain', cloudCoverage: 0.94, cloudDark: 0.7, cloudOcclusion: 0.95, fogNear: 120, fogFar: 680, wind: 0.65, rain: 1.0, snow: 0, wetTarget: 1.0, snowTarget: 0.0, lightning: false, auto: true },
  fog: { id: 'fog', label: 'Dense Fog', cloudCoverage: 0.5, cloudDark: 0.28, cloudOcclusion: 0.7, fogNear: 30, fogFar: 300, wind: 0.1, rain: 0, snow: 0, wetTarget: 0.45, snowTarget: 0.0, lightning: false, auto: true },
  storm: { id: 'storm', label: 'Thunderstorm', cloudCoverage: 1.0, cloudDark: 0.92, cloudOcclusion: 1.0, fogNear: 85, fogFar: 560, wind: 0.95, rain: 1.35, snow: 0, wetTarget: 1.0, snowTarget: 0.0, lightning: true, auto: true },
  snowstorm: { id: 'snowstorm', label: 'Snowstorm', cloudCoverage: 0.97, cloudDark: 0.36, cloudOcclusion: 0.9, fogNear: 45, fogFar: 360, wind: 0.85, rain: 0, snow: 1.3, wetTarget: 0.2, snowTarget: 1.0, lightning: false, auto: true },
};
export const WEATHER_ORDER = ['clear', 'cloudy', 'rain', 'fog', 'storm', 'snowstorm'];
const AUTO_WEIGHTS = [
  ['clear', 30], ['cloudy', 22], ['rain', 16], ['fog', 10], ['storm', 10], ['snowstorm', 8],
];

const C = (hex) => new THREE.Color(hex);
const PAL = {
  dayTop: C(0x2a66ad), dayHor: C(0xb6d3e6), duskTop: C(0x37457d), duskHor: C(0xf08a50),
  nightTop: C(0x081428), nightHor: C(0x1b3154), ground: C(0x222826),
  sunDay: C(0xfff3dd), sunLow: C(0xffae63), moon: C(0x9bb8e6),
  overcastDay: C(0x838d96), overcastNight: C(0x0d121c),
  cloudLightDay: C(0xf2f2ee), cloudLightDusk: C(0xf5b27a), cloudLightNight: C(0x37445c),
  cloudDarkDay: C(0x8e99a3), cloudDarkDusk: C(0x6e5966), cloudDarkNight: C(0x131a28),
  cloudRimDay: C(0xfff6df), cloudRimDusk: C(0xffb36b), cloudRimNight: C(0x4a5f85),
  hemiSkyDay: C(0xaacdf0), hemiSkyNight: C(0x25375c), hemiGroundDay: C(0x5a5140), hemiGroundNight: C(0x11151b),
  fogDay: C(0xc3d5df), fogDusk: C(0xb68168), fogNight: C(0x0e1828),
  deepDay: C(0x092f3c), deepNight: C(0x030a12), shallowDay: C(0x166a70), shallowNight: C(0x07161f),
  white: C(0xffffff),
};

export class SkyWeather {
  constructor(scene, camera, renderer, seed = 4242) {
    this.scene = scene;
    this.camera = camera;
    this.renderer = renderer;
    this.rng = mulberry32(seed);
    this.dayLength = 1440; // real seconds per 24h game day (1 real sec = 1 game minute)
    this.timeHours = 8.5;
    this.weatherId = 'clear';
    this.state = { ...WEATHER_TYPES.clear };
    this.target = { ...WEATHER_TYPES.clear };
    this.autoTimer = 110;
    this.autoEnabled = true;
    this.onThunder = null;
    this.flash = 0;
    this.lightningTimer = 4;
    this.time = 0;
    this.focus = new THREE.Vector3();
    this.env = {
      sunDir: new THREE.Vector3(0, 1, 0), lightDir: new THREE.Vector3(0, 1, 0),
      sunColor: new THREE.Color(), fogColor: new THREE.Color(),
      waterSkyColor: new THREE.Color(), waterDeep: new THREE.Color(), waterShallow: new THREE.Color(),
      fogNear: 200, fogFar: 1000, waterGlint: 1, dayFactor: 1, nightFactor: 0, overcast: 0, wind: 0.2,
      rain: 0, snow: 0, wetness: 0, snowCover: 0, sunElevation: 1, weatherLabel: 'Clear', timeString: '08:30', isNight: false,
    };
    this.smoothed = {
      cloudCoverage: 0.16, cloudDark: 0, cloudOcclusion: 0.45, fogNear: 300, fogFar: 1020, wind: 0.25,
      rain: 0, snow: 0, wetness: 0, snowCover: 0,
    };

    this._initSky();
    this._initLights();
    this._initParticles();
    this._tmp = new THREE.Color();
    this._tmp2 = new THREE.Color();
    this._tmp3 = new THREE.Color();
    this.scene.fog = new THREE.Fog(0xb6d3e6, 300, 1400);
    this._applyEnvironment(0.016, true);
  }

  _initSky() {
    this.skyUniforms = {
      uTopColor: { value: new THREE.Color(0x2a66ad) },
      uHorizonColor: { value: new THREE.Color(0xb6d3e6) },
      uGroundColor: { value: new THREE.Color(0x222826) },
      uSunColor: { value: new THREE.Color(0xfff3dd) },
      uSunDir: { value: new THREE.Vector3(0, 1, 0) },
      uCloudLightColor: { value: new THREE.Color(0xf2f2ee) },
      uCloudDarkColor: { value: new THREE.Color(0x8e99a3) },
      uCloudRimColor: { value: new THREE.Color(0xfff6df) },
      uCloudCoverage: { value: 0.16 },
      uCloudOcclusion: { value: 0.45 },
      uCloudBrightness: { value: 1.0 },
      uStars: { value: 0.0 },
      uSunVisibility: { value: 1.0 },
      uFlash: { value: 0.0 },
      uTime: { value: 0 },
    };
    const mat = new THREE.ShaderMaterial({
      side: THREE.BackSide, depthWrite: false, fog: false,
      uniforms: this.skyUniforms,
      vertexShader: /* glsl */`
        varying vec3 vDir;
        void main() {
          vDir = normalize(position);
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        }
      `,
      fragmentShader: /* glsl */`
        precision highp float;
        varying vec3 vDir;
        uniform vec3 uTopColor, uHorizonColor, uGroundColor, uSunColor, uSunDir;
        uniform vec3 uCloudLightColor, uCloudDarkColor, uCloudRimColor;
        uniform float uCloudCoverage, uCloudOcclusion, uCloudBrightness, uStars, uSunVisibility, uFlash, uTime;

        float hash21(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453123); }
        float vnoise(vec2 p) {
          vec2 i = floor(p), f = fract(p);
          f = f * f * (3.0 - 2.0 * f);
          return mix(mix(hash21(i), hash21(i + vec2(1.0, 0.0)), f.x),
                     mix(hash21(i + vec2(0.0, 1.0)), hash21(i + vec2(1.0, 1.0)), f.x), f.y);
        }
        float fbm(vec2 p) {
          float s = 0.0, a = 0.5;
          for (int i = 0; i < 5; i++) { s += a * vnoise(p); p = p * 2.03 + vec2(17.1, 9.3); a *= 0.5; }
          return s;
        }
        float hash31(vec3 p) { return fract(sin(dot(p, vec3(127.1, 311.7, 74.7))) * 43758.5453); }

        void main() {
          vec3 dir = normalize(vDir);
          float y = dir.y;
          vec3 col = mix(uHorizonColor, uTopColor, pow(clamp(y, 0.0, 1.0), 0.52));
          if (y < 0.0) col = mix(uHorizonColor, uGroundColor, clamp(-y * 4.0, 0.0, 1.0));

          float sunDot = max(dot(dir, uSunDir), 0.0);

          // Stars (fade in at night, only above horizon).
          vec3 stars = vec3(0.0);
          if (uStars > 0.01 && y > 0.0) {
            vec3 sd = dir * 420.0;
            vec3 cell = floor(sd);
            vec3 f = fract(sd) - 0.5;
            float h = hash31(cell);
            float star = smoothstep(0.9972, 1.0, h) * smoothstep(0.34, 0.05, length(f));
            float tw = 0.65 + 0.35 * sin(uTime * 2.2 + h * 91.0);
            stars = vec3(0.82, 0.9, 1.0) * star * uStars * tw * smoothstep(0.02, 0.22, y);
          }
          col += stars;

          // Cloud layer projected onto a virtual plane.
          float cloud = 0.0;
          vec3 cloudCol = vec3(0.0);
          if (y > -0.01) {
            vec2 uv = dir.xz / (max(y, 0.0) + 0.16);
            uv = uv * 0.72 + vec2(uTime * 0.0055, uTime * 0.0025);
            float baseN = fbm(uv * 0.85 + uTime * 0.003);
            float n = fbm(uv + vec2(baseN * 0.7, baseN * 0.45));
            cloud = smoothstep(1.02 - uCloudCoverage - 0.22, 1.08 - uCloudCoverage + 0.22, n);
            cloud *= smoothstep(0.0, 0.14, y);
            float lit = clamp(n * 1.45 - 0.28 + sunDot * 0.25, 0.0, 1.0);
            cloudCol = mix(uCloudDarkColor, uCloudLightColor, lit);
            vec3 rim = mix(cloudCol, uCloudRimColor, clamp(pow(sunDot, 5.0) * 0.45, 0.0, 0.6));
            cloudCol = rim * uCloudBrightness;
          }

          // Sun disc & glow, occluded by dense cloud.
          float disc = smoothstep(0.99955, 0.99982, sunDot);
          float glow = pow(sunDot, 160.0) * 0.55 + pow(sunDot, 14.0) * 0.2;
          float occl = clamp(cloud * (0.35 + uCloudOcclusion), 0.0, 1.0);
          col += uSunColor * (disc * 3.0 + glow) * (1.0 - occl * 0.88) * uSunVisibility;

          // Composite clouds.
          col = mix(col, cloudCol, clamp(cloud * 0.97, 0.0, 1.0));

          // Lightning wash.
          col += vec3(0.72, 0.82, 1.0) * uFlash * (0.35 + 0.65 * clamp(y + 0.15, 0.0, 1.0));

          gl_FragColor = vec4(col, 1.0);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }
      `,
    });
    this.sky = new THREE.Mesh(new THREE.SphereGeometry(1700, 32, 20), mat);
    this.sky.frustumCulled = false;
    this.sky.renderOrder = -100;
    this.sky.matrixAutoUpdate = true;
    this.scene.add(this.sky);
  }

  _initLights() {
    this.sunLight = new THREE.DirectionalLight(0xfff3dd, 3.0);
    this.sunLight.castShadow = true;
    this.sunLight.shadow.mapSize.set(2048, 2048);
    const cam = this.sunLight.shadow.camera;
    cam.left = -62; cam.right = 62; cam.top = 62; cam.bottom = -62; cam.near = 10; cam.far = 420;
    this.sunLight.shadow.bias = -0.0005;
    this.sunLight.shadow.normalBias = 0.05;
    this.scene.add(this.sunLight);
    this.scene.add(this.sunLight.target);

    this.hemiLight = new THREE.HemisphereLight(0xaacdf0, 0x5a5140, 1.05);
    this.scene.add(this.hemiLight);
    this.ambient = new THREE.AmbientLight(0xffffff, 0.1);
    this.scene.add(this.ambient);
  }

  _initParticles() {
    // Rain: line streaks in a camera-following box.
    const rainCount = 1100;
    this.rainCount = rainCount;
    const rainPos = new Float32Array(rainCount * 6);
    this._rainSeeds = new Float32Array(rainCount * 4); // x,y,z,speed
    for (let i = 0; i < rainCount; i++) {
      this._rainSeeds[i * 4] = (this.rng() - 0.5) * 48;
      this._rainSeeds[i * 4 + 1] = this.rng() * 26;
      this._rainSeeds[i * 4 + 2] = (this.rng() - 0.5) * 48;
      this._rainSeeds[i * 4 + 3] = 22 + this.rng() * 11;
    }
    const rainGeo = new THREE.BufferGeometry();
    rainGeo.setAttribute('position', new THREE.BufferAttribute(rainPos, 3).setUsage(THREE.DynamicDrawUsage));
    rainGeo.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 100);
    this.rainMat = new THREE.LineBasicMaterial({ color: 0xb7d0e2, transparent: true, opacity: 0.0, depthWrite: false });
    this.rainMesh = new THREE.LineSegments(rainGeo, this.rainMat);
    this.rainMesh.frustumCulled = false;
    this.rainMesh.visible = false;
    this.rainMesh.renderOrder = 5;
    this.scene.add(this.rainMesh);
    this._rainTime = 0;

    // Snow: soft points.
    const snowCount = 1500;
    this.snowCount = snowCount;
    const snowPos = new Float32Array(snowCount * 3);
    this._snowSeeds = new Float32Array(snowCount * 4);
    for (let i = 0; i < snowCount; i++) {
      this._snowSeeds[i * 4] = (this.rng() - 0.5) * 42;
      this._snowSeeds[i * 4 + 1] = this.rng() * 24;
      this._snowSeeds[i * 4 + 2] = (this.rng() - 0.5) * 42;
      this._snowSeeds[i * 4 + 3] = 1.6 + this.rng() * 2.2;
    }
    const snowGeo = new THREE.BufferGeometry();
    snowGeo.setAttribute('position', new THREE.BufferAttribute(snowPos, 3).setUsage(THREE.DynamicDrawUsage));
    snowGeo.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 100);
    const c = document.createElement('canvas'); c.width = c.height = 32;
    const g = c.getContext('2d');
    const grad = g.createRadialGradient(16, 16, 1, 16, 16, 15);
    grad.addColorStop(0, 'rgba(255,255,255,1)'); grad.addColorStop(0.5, 'rgba(255,255,255,0.75)'); grad.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = grad; g.fillRect(0, 0, 32, 32);
    const flakeTex = new THREE.CanvasTexture(c);
    this.snowMat = new THREE.PointsMaterial({ map: flakeTex, size: 0.22, transparent: true, opacity: 0.0, depthWrite: false, sizeAttenuation: true, color: 0xffffff });
    this.snowMesh = new THREE.Points(snowGeo, this.snowMat);
    this.snowMesh.frustumCulled = false;
    this.snowMesh.visible = false;
    this.snowMesh.renderOrder = 5;
    this.scene.add(this.snowMesh);
  }

  /* ------------------------------------------------------------------ */
  setWeather(id, instant = false) {
    if (!WEATHER_TYPES[id]) return;
    this.weatherId = id;
    this.target = { ...WEATHER_TYPES[id] };
    if (instant) {
      for (const k of ['cloudCoverage', 'cloudDark', 'cloudOcclusion', 'fogNear', 'fogFar', 'wind', 'rain', 'snow', 'wetness', 'snowCover']) {
        this.smoothed[k] = this.target[k === 'wetness' ? 'wetTarget' : k === 'snowCover' ? 'snowTarget' : k];
      }
    } else {
      this.autoTimer = 170 + this.rng() * 90;
    }
  }

  cycleWeather(id) {
    let idx = WEATHER_ORDER.indexOf(this.weatherId);
    if (id) this.setWeather(id);
    else {
      idx = (idx + 1) % WEATHER_ORDER.length;
      this.setWeather(WEATHER_ORDER[idx]);
    }
    this.autoTimer = 200 + this.rng() * 80;
    return this.weatherId;
  }

  _pickAutoWeather() {
    let total = 0;
    for (const [, w] of AUTO_WEIGHTS) total += w;
    let r = this.rng() * total;
    for (const [id, w] of AUTO_WEIGHTS) {
      r -= w;
      if (r <= 0) { this.setWeather(id); return; }
    }
    this.setWeather('clear');
  }

  advanceTime(hours) {
    this.timeHours = (this.timeHours + hours) % 24;
  }

  setTime(hours) {
    this.timeHours = ((hours % 24) + 24) % 24;
  }

  getTimeString() {
    const h = Math.floor(this.timeHours);
    const m = Math.floor((this.timeHours - h) * 60);
    return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
  }

  isNight() {
    return this.env.dayFactor < 0.35;
  }

  update(dt, focusPos) {
    this.time += dt;
    this.focus.copy(focusPos);

    // Clock: 1 real second = 1 game minute.
    this.timeHours = (this.timeHours + dt * 24 / this.dayLength) % 24;

    // Auto weather scheduling.
    this.autoTimer -= dt;
    if (this.autoTimer <= 0 && this.autoEnabled) {
      this._pickAutoWeather();
      this.autoTimer = 150 + this.rng() * 120;
    }

    // Lightning.
    this.flash *= Math.exp(-dt * 7.5);
    if (this.target.lightning) {
      this.lightningTimer -= dt;
      if (this.lightningTimer <= 0) {
        this.lightningTimer = 5 + this.rng() * 10;
        this.flash = 0.85 + this.rng() * 0.5;
        if (this.onThunder) this.onThunder(0.45 + this.rng() * 1.6, 0.75 + this.rng() * 0.4);
      }
    }

    // Smooth weather parameters.
    const t = this.target, s = this.smoothed;
    const k = dt * 0.5;
    s.cloudCoverage = damp(s.cloudCoverage, t.cloudCoverage, 0.45, dt);
    s.cloudDark = damp(s.cloudDark, t.cloudDark, 0.45, dt);
    s.cloudOcclusion = damp(s.cloudOcclusion, t.cloudOcclusion, 0.45, dt);
    s.fogNear = damp(s.fogNear, t.fogNear, 0.35, dt);
    s.fogFar = damp(s.fogFar, t.fogFar, 0.35, dt);
    s.wind = damp(s.wind, t.wind, 0.5, dt);
    s.rain = damp(s.rain, t.rain, 0.7, dt);
    s.snow = damp(s.snow, t.snow, 0.7, dt);
    // Ground wetness accumulates while raining and dries slowly afterwards.
    const wetRate = t.wetTarget > s.wetness ? 0.05 : 0.012;
    s.wetness = clamp(s.wetness + (t.wetTarget - s.wetness) * clamp(dt * (t.wetTarget > s.wetness ? 0.07 : 0.016), 0, 1), 0, 1);
    const snowRate = t.snowTarget > s.snowCover ? 0.08 : 0.025;
    s.snowCover = clamp(s.snowCover + (t.snowTarget - s.snowCover) * clamp(dt * snowRate, 0, 1), 0, 1);

    this._applyEnvironment(dt, false);
    this._updateParticles(dt);
  }

  _applyEnvironment(dt, force) {
    const env = this.env, s = this.smoothed, u = this.skyUniforms;
    const cam = this.camera;
    const hours = this.timeHours;
    const phase = (hours - 6) / 24 * TAU;
    // Sun path: rises in the east (+X), peaks south-ish, sets west (-X).
    const sunElev = Math.sin(phase);
    const sunDir = env.sunDir;
    sunDir.set(Math.cos(phase) * 0.86, sunElev * 0.92, -0.28 + Math.sin(phase) * 0.22).normalize();
    env.sunElevation = sunDir.y;

    const dayF = smoothstep(-0.1, 0.22, sunDir.y);
    const duskF = clamp(smoothstep(-0.22, 0.02, sunDir.y) * (1 - smoothstep(0.02, 0.34, sunDir.y)), 0, 1);
    const nightF = 1 - dayF;
    const overcast = clamp(s.cloudCoverage * 0.72 + s.cloudDark * 0.48, 0, 1);
    env.dayFactor = dayF; env.nightFactor = nightF; env.overcast = overcast;

    const top = this._tmp.copy(PAL.nightTop).lerp(PAL.dayTop, dayF).lerp(PAL.duskTop, duskF * 0.75);
    const hor = this._tmp2.copy(PAL.nightHor).lerp(PAL.dayHor, dayF).lerp(PAL.duskHor, duskF * 0.85);
    const grey = this._tmp3.copy(PAL.overcastNight).lerp(PAL.overcastDay, dayF);
    // Overcast blends the sky toward flat grey, keeping a little horizon brightness.
    top.lerp(grey, overcast * 0.78);
    hor.lerp(grey, overcast * 0.74);

    u.uTopColor.value.copy(top);
    u.uHorizonColor.value.copy(hor);
    u.uGroundColor.value.copy(PAL.ground).multiplyScalar(0.35 + 0.65 * dayF);
    u.uSunDir.value.copy(sunDir);
    u.uCloudCoverage.value = s.cloudCoverage;
    u.uCloudOcclusion.value = s.cloudOcclusion;
    u.uTime.value = this.time;
    u.uFlash.value = this.flash;

    // Sun color and visibility.
    const sunCol = u.uSunColor.value;
    sunCol.copy(PAL.sunLow).lerp(PAL.sunDay, smoothstep(0.02, 0.42, sunDir.y));
    const sunVis = smoothstep(-0.07, 0.05, sunDir.y);
    u.uSunVisibility.value = sunVis;
    u.uStars.value = nightF * (1 - overcast * 0.85) * (1 - s.cloudCoverage * 0.4);

    // Cloud palette.
    const cl = u.uCloudLightColor.value.copy(PAL.cloudLightNight).lerp(PAL.cloudLightDay, dayF).lerp(PAL.cloudLightDusk, duskF * 0.8);
    const cd = u.uCloudDarkColor.value.copy(PAL.cloudDarkNight).lerp(PAL.cloudDarkDay, dayF).lerp(PAL.cloudDarkDusk, duskF * 0.5);
    const darken = 1 - s.cloudDark * 0.72;
    cl.multiplyScalar(darken); cd.multiplyScalar(darken);
    u.uCloudRimColor.value.copy(PAL.cloudRimNight).lerp(PAL.cloudRimDay, dayF).lerp(PAL.cloudRimDusk, duskF * 0.9).multiplyScalar(darken);
    u.uCloudBrightness.value = lerp(0.18, 1.0, dayF) * (1 - s.cloudDark * 0.35);

    // Directional light: sun by day, moon by night, smoothly cross-faded.
    const moonDir = _tmpVec.set(-sunDir.x * 0.75, Math.max(0.3, -sunDir.y * 0.85 + 0.25), -sunDir.z * 0.7 + 0.25).normalize();
    const nightBlend = smoothstep(0.08, -0.14, sunDir.y);
    env.lightDir.copy(sunDir).lerp(moonDir, nightBlend).normalize();
    const sunIntensity = dayF * 4.15 * (1 - overcast * 0.68) * (0.6 + 0.4 * smoothstep(0.0, 0.3, sunDir.y));
    const moonIntensity = nightF * 0.95 * (1 - overcast * 0.4);
    env.sunColor.copy(sunCol).lerp(PAL.moon, nightBlend);
    this.sunLight.color.copy(env.sunColor);
    this.sunLight.intensity = sunIntensity + moonIntensity + this.flash * 2.4 * (1 - overcast * 0.3);
    this.sunLight.position.copy(this.focus).addScaledVector(env.lightDir, 155);
    this.sunLight.target.position.copy(this.focus);
    this.sunLight.target.updateMatrixWorld();

    this.hemiLight.color.copy(PAL.hemiSkyNight).lerp(PAL.hemiSkyDay, dayF).lerp(hor, duskF * 0.45);
    this.hemiLight.groundColor.copy(PAL.hemiGroundNight).lerp(PAL.hemiGroundDay, dayF);
    this.hemiLight.intensity = (0.55 + 0.46 * dayF) * (1 - overcast * 0.22) + this.flash * 1.1;
    this.ambient.intensity = 0.11 + 0.05 * dayF + this.flash * 0.6;
    this.ambient.color.copy(hor).lerp(PAL.white, 0.35);

    // Fog & environment outputs.
    const fogCol = env.fogColor.copy(PAL.fogNight).lerp(PAL.fogDay, dayF).lerp(PAL.fogDusk, duskF * 0.7);
    fogCol.lerp(grey, overcast * 0.55);
    fogCol.lerp(hor, 0.3);
    env.fogNear = s.fogNear;
    env.fogFar = s.fogFar;
    env.waterSkyColor.copy(hor).lerp(PAL.hemiSkyDay, 0.25 * dayF).multiplyScalar(1 - overcast * 0.25);
    env.waterDeep.copy(PAL.deepNight).lerp(PAL.deepDay, dayF);
    env.waterShallow.copy(PAL.shallowNight).lerp(PAL.shallowDay, dayF);
    env.waterGlint = clamp((dayF * 1.0 + nightF * 0.22) * (1 - overcast * 0.65), 0.04, 1.2);
    env.wind = s.wind;
    env.rain = s.rain;
    env.snow = s.snow;
    env.wetness = s.wetness;
    env.snowCover = s.snowCover;
    env.weatherLabel = WEATHER_TYPES[this.weatherId].label;
    env.timeString = this.getTimeString();
    env.isNight = nightF > 0.55;

    if (this.scene.fog) {
      this.scene.fog.color.copy(fogCol);
      this.scene.fog.near = env.fogNear;
      this.scene.fog.far = env.fogFar;
    }
    // Headlights-friendly exposure: slightly lifted at night.
    if (this.renderer) {
      const targetExposure = lerp(1.14, 1.5, nightF) + this.flash * 0.2;
      this.renderer.toneMappingExposure = force ? targetExposure : damp(this.renderer.toneMappingExposure, targetExposure, 1.8, dt || 0.016);
    }
    this.sky.position.copy(cam.position);
  }

  _updateParticles(dt) {
    const env = this.env, cam = this.camera, s = this.smoothed;
    // Rain streaks.
    const rainActive = s.rain > 0.03;
    this.rainMesh.visible = rainActive;
    if (rainActive) {
      this.rainMat.opacity = clamp(0.34 * s.rain, 0, 0.6) * (0.55 + 0.45 * env.dayFactor);
      const pos = this.rainMesh.geometry.attributes.position.array;
      const seeds = this._rainSeeds, camP = cam.position;
      const windX = s.wind * 7.5, windZ = s.wind * 4.2;
      const groundY = this.focus.y - 4;
      const cx = camP.x + env.lightDir.x * 0, cz = camP.z;
      for (let i = 0; i < this.rainCount; i++) {
        const b = i * 4, p = i * 6;
        seeds[b + 1] -= seeds[b + 3] * dt;
        seeds[b] += windX * dt * 0.55;
        seeds[b + 2] += windZ * dt * 0.55;
        if (seeds[b + 1] < 0) seeds[b + 1] += 26;
        if (seeds[b] > 24) seeds[b] -= 48; if (seeds[b] < -24) seeds[b] += 48;
        if (seeds[b + 2] > 24) seeds[b + 2] -= 48; if (seeds[b + 2] < -24) seeds[b + 2] += 48;
        const x = camP.x + seeds[b], y = groundY - 2 + seeds[b + 1], z = cz + seeds[b + 2];
        const len = 0.52 + s.rain * 0.26;
        const vx = windX * 0.075, vz = windZ * 0.075, vy = len;
        pos[p] = x; pos[p + 1] = y; pos[p + 2] = z;
        pos[p + 3] = x + vx; pos[p + 4] = y + vy * 1.9; pos[p + 5] = z + vz;
      }
      this.rainMesh.geometry.attributes.position.needsUpdate = true;
    }
    // Snow flakes.
    const snowActive = s.snow > 0.03;
    this.snowMesh.visible = snowActive;
    if (snowActive) {
      this.snowMat.opacity = clamp(0.9 * s.snow, 0, 1);
      const pos = this.snowMesh.geometry.attributes.position.array;
      const seeds = this._snowSeeds, camP = cam.position;
      const windX = s.wind * 5.5 + Math.sin(this.time * 0.7) * 0.8, windZ = s.wind * 2.6 + Math.cos(this.time * 0.5) * 0.6;
      const groundY = this.focus.y - 4;
      for (let i = 0; i < this.snowCount; i++) {
        const b = i * 4, p = i * 3;
        seeds[b + 1] -= seeds[b + 3] * dt;
        seeds[b] += (windX + Math.sin(this.time * 1.7 + i) * 1.2) * dt;
        seeds[b + 2] += (windZ + Math.cos(this.time * 1.3 + i * 1.7) * 0.9) * dt;
        if (seeds[b + 1] < 0) seeds[b + 1] += 24;
        if (seeds[b] > 21) seeds[b] -= 42; if (seeds[b] < -21) seeds[b] += 42;
        if (seeds[b + 2] > 21) seeds[b + 2] -= 42; if (seeds[b + 2] < -21) seeds[b + 2] += 42;
        pos[p] = camP.x + seeds[b]; pos[p + 1] = groundY - 2 + seeds[b + 1]; pos[p + 2] = camP.z + seeds[b + 2];
      }
      this.snowMesh.geometry.attributes.position.needsUpdate = true;
    }
    this.skyUniforms.uTime.value = this.time;
  }
}

const _tmpVec = new THREE.Vector3();
