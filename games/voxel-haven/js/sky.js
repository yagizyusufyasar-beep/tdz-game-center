/* Voxel Haven — sky dome, day/night lighting, fog, weather and precipitation */
(function () {
  'use strict';
  const VH = window.VH;

  const SKY_VERT = `
    varying vec3 vDir;
    void main() {
      vDir = normalize(position);
      gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
    }
  `;
  const SKY_FRAG = `
    uniform vec3 uTop;
    uniform vec3 uHorizon;
    uniform vec3 uGround;
    uniform vec3 uSunDir;
    uniform vec3 uMoonDir;
    uniform vec3 uSunColor;
    uniform float uDay;
    uniform float uNight;
    uniform float uCloud;
    uniform float uRain;
    uniform float uTime;
    uniform float uFlash;
    varying vec3 vDir;

    float hash21(vec2 p) {
      p = fract(p * vec2(123.34, 456.21));
      p += dot(p, p + 45.32);
      return fract(p.x * p.y);
    }
    float vnoise(vec2 p) {
      vec2 i = floor(p), f = fract(p);
      f = f * f * (3.0 - 2.0 * f);
      float a = hash21(i);
      float b = hash21(i + vec2(1.0, 0.0));
      float c = hash21(i + vec2(0.0, 1.0));
      float d = hash21(i + vec2(1.0, 1.0));
      return mix(mix(a, b, f.x), mix(c, d, f.x), f.y);
    }
    float fbm(vec2 p) {
      float v = 0.0, a = 0.5;
      for (int i = 0; i < 4; i++) {
        v += a * vnoise(p);
        p = p * 2.03 + vec2(17.1, 9.2);
        a *= 0.5;
      }
      return v;
    }

    void main() {
      vec3 dir = normalize(vDir);
      float h = dir.y;

      vec3 col = mix(uHorizon, uTop, pow(clamp(h, 0.0, 1.0), 0.52));
      col = mix(col, uGround, smoothstep(0.0, -0.22, h));

      vec3 sdir = normalize(uSunDir);
      float sd = max(dot(dir, sdir), 0.0);
      float sunVis = smoothstep(-0.13, 0.015, uSunDir.y);
      float glow = pow(sd, 7.0) * 0.24 + pow(sd, 55.0) * 0.34 + pow(sd, 650.0) * 0.9;
      col += uSunColor * glow * sunVis * (1.0 - uCloud * 0.72);
      float disc = smoothstep(0.99945, 0.99982, sd) * sunVis;
      col = mix(col, vec3(1.0, 0.955, 0.84), disc * (1.0 - uCloud * 0.85));

      vec3 mdir = normalize(uMoonDir);
      float md = max(dot(dir, mdir), 0.0);
      float moonVis = smoothstep(-0.05, 0.08, uMoonDir.y) * (1.0 - uCloud * 0.8);
      float mdisc = smoothstep(0.99935, 0.99972, md);
      vec3 mt = normalize(cross(mdir, vec3(0.0, 0.0, 1.0)));
      vec3 mb = cross(mdir, mt);
      vec2 muv = vec2(dot(dir, mt), dot(dir, mb)) * 38.0;
      float craters = vnoise(muv * 1.4) * 0.65 + vnoise(muv * 3.3 + 5.0) * 0.35;
      vec3 moonCol = vec3(0.82, 0.88, 1.0) * (0.78 + 0.34 * smoothstep(0.34, 0.7, craters));
      col = mix(col, moonCol, mdisc * moonVis);
      col += vec3(0.3, 0.4, 0.75) * pow(md, 90.0) * 0.3 * moonVis * uNight;

      // Stars
      if (uNight > 0.02 && h > 0.0) {
        vec2 sp = dir.xz / (abs(dir.y) + 0.32);
        vec2 grid = sp * 40.0;
        vec2 cell = floor(grid);
        vec2 f = fract(grid);
        float rnd = hash21(cell);
        vec2 center = vec2(hash21(cell + 3.1), hash21(cell + 7.7)) * 0.7 + 0.15;
        float d = length(f - center);
        float star = smoothstep(0.11, 0.0, d) * step(0.82, rnd);
        float tw = 0.65 + 0.35 * sin(uTime * 2.1 + rnd * 50.0);
        col += vec3(0.85, 0.92, 1.0) * star * tw * uNight * smoothstep(0.0, 0.18, h) * (1.0 - uCloud * 0.85) * 1.5;
      }

      // Volumetric-ish cloud layer projected onto the sky dome
      if (h > 0.004) {
        vec2 cuv = dir.xz / (h + 0.14);
        cuv = cuv * 0.52 + vec2(uTime * 0.006, uTime * 0.0025);
        float n = fbm(cuv * 1.3);
        float thresh = mix(0.65, 0.25, uCloud);
        float cl = smoothstep(thresh, thresh + 0.2, n) * smoothstep(0.0, 0.075, h);
        float shadeN = fbm(cuv * 1.3 + vec2(0.085, 0.04));
        vec3 lightC = mix(vec3(0.08, 0.11, 0.20), vec3(1.0, 0.95, 0.88), smoothstep(0.08, 0.85, uDay));
        vec3 darkC = mix(vec3(0.03, 0.045, 0.09), vec3(0.55, 0.63, 0.76), smoothstep(0.08, 0.85, uDay));
        darkC *= (1.0 - uRain * 0.55);
        lightC *= (1.0 - uRain * 0.42);
        vec3 cCol = mix(lightC, darkC, clamp((shadeN - n) * 2.4 + uCloud * 0.5, 0.0, 1.0));
        cCol += uSunColor * pow(sd, 3.0) * 0.25 * smoothstep(0.2, 0.9, uDay) * (1.0 - uCloud * 0.55);
        col = mix(col, cCol, cl * (0.55 + 0.4 * uCloud));
      }

      // Horizon haze + lightning
      col = mix(col, uHorizon, smoothstep(0.085, 0.0, abs(h)) * 0.22);
      col += vec3(1.0, 0.97, 0.9) * uFlash * 0.7;

      gl_FragColor = vec4(col, 1.0);
      #include <tonemapping_fragment>
      #include <colorspace_fragment>
    }
  `;

  const COLORS = {
    dayTop: new THREE.Color(0x1f66e3),
    dayHorizon: new THREE.Color(0x98d3fb),
    dayGround: new THREE.Color(0x8abfe0),
    nightTop: new THREE.Color(0x030612),
    nightHorizon: new THREE.Color(0x0c1830),
    nightGround: new THREE.Color(0x050a15),
    duskTop: new THREE.Color(0x3b3f8e),
    duskHorizon: new THREE.Color(0xff8e52),
    duskGround: new THREE.Color(0x5a4354),
    cloudDay: new THREE.Color(0x8f9bab),
    cloudNight: new THREE.Color(0x101724),
    sunNoon: new THREE.Color(0xfff2dc),
    sunDusk: new THREE.Color(0xffae6e),
    moon: new THREE.Color(0x9db6ff),
    waterFogDay: new THREE.Color(0x16537f),
    waterFogNight: new THREE.Color(0x051a30)
  };

  function smooth(a, b, x) {
    const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
    return t * t * (3 - 2 * t);
  }

  class SkySystem {
    constructor(scene, camera, renderer) {
      this.scene = scene; this.camera = camera; this.renderer = renderer;
      this.timeOfDay = 8.4;
      this.day = 1;
      this.dayLength = 480; // seconds per full day
      this.shadowsEnabled = true;
      this.skyRadius = 430;

      const geo = new THREE.SphereGeometry(this.skyRadius, 32, 20);
      this.uniforms = {
        uTop: { value: COLORS.dayTop.clone() },
        uHorizon: { value: COLORS.dayHorizon.clone() },
        uGround: { value: COLORS.dayGround.clone() },
        uSunDir: { value: new THREE.Vector3(0.5, 0.7, 0.3).normalize() },
        uMoonDir: { value: new THREE.Vector3(-0.5, -0.7, 0.3).normalize() },
        uSunColor: { value: COLORS.sunNoon.clone() },
        uDay: { value: 1 },
        uNight: { value: 0 },
        uCloud: { value: 0.12 },
        uRain: { value: 0 },
        uTime: { value: 0 },
        uFlash: { value: 0 }
      };
      const mat = new THREE.ShaderMaterial({
        uniforms: this.uniforms, vertexShader: SKY_VERT, fragmentShader: SKY_FRAG,
        side: THREE.BackSide, depthWrite: false, depthTest: false, fog: false
      });
      this.skyMesh = new THREE.Mesh(geo, mat);
      this.skyMesh.renderOrder = -100;
      this.skyMesh.frustumCulled = false;
      scene.add(this.skyMesh);

      scene.fog = new THREE.Fog(COLORS.dayHorizon.getHex(), 48, 86);

      this.hemi = new THREE.HemisphereLight(0xbfe0ff, 0x5e6b4d, 1.0);
      scene.add(this.hemi);
      this.ambient = new THREE.AmbientLight(0xffffff, 0.16);
      scene.add(this.ambient);
      this.sun = new THREE.DirectionalLight(0xfff2dc, 2.4);
      this.sun.castShadow = true;
      this.sun.shadow.mapSize.set(2048, 2048);
      const sc = this.sun.shadow.camera;
      sc.left = -52; sc.right = 52; sc.top = 52; sc.bottom = -52; sc.near = 1; sc.far = 200;
      this.sun.shadow.bias = -0.0005;
      this.sun.shadow.normalBias = 0.055;
      scene.add(this.sun);
      scene.add(this.sun.target);

      this._c = {
        top: new THREE.Color(), horizon: new THREE.Color(), ground: new THREE.Color(),
        sun: new THREE.Color(), cloudCol: new THREE.Color(), fog: new THREE.Color(),
        water: new THREE.Color(), hemiSky: new THREE.Color(), hemiGround: new THREE.Color()
      };
      this.tmpA = new THREE.Color(); this.tmpB = new THREE.Color();
      this.sunDir = new THREE.Vector3(); this.moonDir = new THREE.Vector3();
      this.info = {
        sunDir: this.sunDir, moonDir: this.moonDir, dayFactor: 1, nightFactor: 0, twilight: 0,
        newDay: false, label: 'Day', timeString: '08:24'
      };
      this.elapsed = 0;
    }

    setTime(day, timeOfDay) {
      this.day = Math.max(1, day | 0);
      this.timeOfDay = ((timeOfDay % 24) + 24) % 24;
    }

    setShadows(enabled) {
      this.shadowsEnabled = !!enabled;
      this.sun.castShadow = this.shadowsEnabled;
    }

    getTimeString() {
      const t = this.timeOfDay;
      let hh = Math.floor(t), mm = Math.floor((t - hh) * 60);
      return String(hh).padStart(2, '0') + ':' + String(mm).padStart(2, '0');
    }

    // opts: { advance, weather, focus, renderDistance, underwater, biomeTemp }
    update(dt, opts) {
      opts = opts || {};
      let newDay = false;
      if (opts.advance) {
        this.timeOfDay += (dt / this.dayLength) * 24;
        if (this.timeOfDay >= 24) {
          this.timeOfDay -= 24;
          this.day++;
          newDay = true;
        }
      }
      this.elapsed += dt;
      const weather = opts.weather || { cloudCover: 0.12, rain: 0, flash: 0 };

      const ang = ((this.timeOfDay - 6) / 24) * Math.PI * 2;
      this.sunDir.set(Math.cos(ang), Math.sin(ang), 0.3).normalize();
      this.moonDir.set(-Math.cos(ang), -Math.sin(ang), 0.32).normalize();
      const sy = this.sunDir.y;
      const dayF = smooth(-0.10, 0.17, sy);
      const nightF = 1 - smooth(-0.14, 0.05, sy);
      const twilight = Math.pow(Math.max(0, 1 - Math.abs(sy) / 0.25), 1.25);

      const cloud = THREE.MathUtils.clamp(weather.cloudCover, 0, 1);
      const rain = THREE.MathUtils.clamp(weather.rain, 0, 1);
      const flash = weather.flash || 0;
      const c = this._c, A = this.tmpA, B = this.tmpB;

      // Sky palette
      c.top.copy(COLORS.nightTop).lerp(COLORS.dayTop, dayF).lerp(COLORS.duskTop, twilight * 0.55);
      c.horizon.copy(COLORS.nightHorizon).lerp(COLORS.dayHorizon, dayF).lerp(COLORS.duskHorizon, Math.min(1, twilight * 0.92));
      c.ground.copy(COLORS.nightGround).lerp(COLORS.dayGround, dayF).lerp(COLORS.duskGround, twilight * 0.4);
      c.cloudCol.copy(COLORS.cloudNight).lerp(COLORS.cloudDay, dayF).lerp(COLORS.duskGround, twilight * 0.32);
      c.cloudCol.multiplyScalar(1 - rain * 0.46);

      const overcast = Math.min(0.95, cloud * 0.88 + rain * 0.26);
      c.horizon.lerp(c.cloudCol, overcast);
      c.top.lerp(A.copy(c.cloudCol).multiplyScalar(0.68), overcast);
      c.ground.lerp(A.copy(c.cloudCol).multiplyScalar(0.68), overcast * 0.85);

      const u = this.uniforms;
      const skyDay = dayF * (1 - cloud * 0.52);
      u.uTop.value.copy(c.top); u.uHorizon.value.copy(c.horizon); u.uGround.value.copy(c.ground);
      u.uSunDir.value.copy(this.sunDir); u.uMoonDir.value.copy(this.moonDir);
      u.uSunColor.value.copy(COLORS.sunNoon).lerp(COLORS.sunDusk, Math.min(1, twilight * 1.1));
      u.uDay.value = skyDay; u.uNight.value = nightF;
      u.uCloud.value = cloud; u.uRain.value = rain; u.uTime.value = this.elapsed; u.uFlash.value = flash;

      // Fog
      c.fog.copy(c.horizon);
      const underwater = !!opts.underwater;
      const rd = opts.renderDistance || 4;
      if (underwater) {
        c.water.copy(COLORS.waterFogNight).lerp(COLORS.waterFogDay, dayF);
        this.scene.fog.color.copy(c.water);
        this.scene.fog.near = 0.1;
        this.scene.fog.far = 17 + dayF * 8;
      } else {
        this.scene.fog.color.copy(c.fog);
        const baseFar = rd * 16 * 0.94;
        const near = Math.max(12, baseFar * 0.52 - rain * 8);
        const far = Math.max(30, baseFar * (1 - rain * 0.24));
        this.scene.fog.near = near;
        this.scene.fog.far = far;
      }

      // Lighting
      const sunStr = smooth(-0.02, 0.20, sy);
      const moonStr = smooth(0.0, 0.18, this.moonDir.y) * (1 - sunStr * 0.65);
      const useSun = sy > -0.02;
      const lightDir = useSun ? this.sunDir : this.moonDir;
      if (useSun) {
        c.sun.copy(COLORS.sunNoon).lerp(COLORS.sunDusk, Math.min(1, twilight * 1.15));
        this.sun.color.copy(c.sun);
        this.sun.intensity = (0.16 + sunStr * 2.85) * (1 - cloud * 0.64) + 0.03;
      } else {
        this.sun.color.copy(COLORS.moon);
        this.sun.intensity = (0.05 + moonStr * 0.5) * (1 - cloud * 0.5);
      }
      const focus = opts.focus || this.camera.position;
      const fx = Math.round(focus.x * 2) / 2, fz = Math.round(focus.z * 2) / 2, fy = Math.round(focus.y * 2) / 2;
      this.sun.position.set(fx + lightDir.x * 85, fy + lightDir.y * 85, fz + lightDir.z * 85);
      this.sun.target.position.set(fx, fy, fz);
      this.sun.target.updateMatrixWorld();
      this.sun.castShadow = this.shadowsEnabled;

      c.hemiSky.copy(c.top).lerp(c.horizon, 0.35);
      c.hemiGround.copy(c.ground).multiplyScalar(0.8);
      if (underwater) { c.hemiSky.setHex(0x3a7aa8); c.hemiGround.setHex(0x0f2a44); }
      this.hemi.color.copy(c.hemiSky);
      this.hemi.groundColor.copy(c.hemiGround);
      this.hemi.intensity = (0.66 + dayF * 0.86 + flash * 1.7) * (1 - cloud * 0.22) * (underwater ? 0.85 : 1);
      this.ambient.intensity = (0.15 + dayF * 0.1) * (1 - cloud * 0.42) + flash * 0.6;

      // Sky follows camera
      this.skyMesh.position.copy(this.camera.position);

      // Info
      const info = this.info;
      info.dayFactor = dayF; info.nightFactor = nightF; info.twilight = twilight; info.newDay = newDay;
      info.isNight = nightF > 0.5;
      info.timeString = this.getTimeString();
      info.dayLabel = dayF > 0.45 ? 'Day' : (nightF > 0.55 ? 'Night' : (this.timeOfDay < 12 ? 'Dawn' : 'Dusk'));
      return info;
    }
  }

  // ---------------- weather ----------------
  const WEATHER_DEFS = {
    clear: { cloud: 0.08, rain: 0, wind: 0.25, label: 'Clear' },
    partly: { cloud: 0.29, rain: 0, wind: 0.35, label: 'Partly Cloudy' },
    overcast: { cloud: 0.78, rain: 0.04, wind: 0.5, label: 'Overcast' },
    rain: { cloud: 0.94, rain: 0.72, wind: 0.78, label: 'Rain' },
    storm: { cloud: 1.0, rain: 1.0, wind: 1.0, label: 'Thunderstorm' }
  };
  const NEXT_WEATHER = {
    clear: [['partly', 0.5], ['overcast', 0.22], ['rain', 0.2], ['clear', 0.08]],
    partly: [['clear', 0.32], ['overcast', 0.32], ['rain', 0.29], ['storm', 0.07]],
    overcast: [['partly', 0.25], ['rain', 0.42], ['clear', 0.18], ['storm', 0.15]],
    rain: [['overcast', 0.32], ['storm', 0.26], ['clear', 0.18], ['partly', 0.24]],
    storm: [['rain', 0.55], ['overcast', 0.3], ['partly', 0.15]]
  };

  class WeatherSystem {
    constructor(scene, camera, audio) {
      this.scene = scene; this.camera = camera; this.audio = audio;
      this.rng = Math.random;
      this.MODE_COUNT = 1000;
      this.state = 'clear'; this.nextState = 'clear';
      this.cloudCover = 0.1; this.rain = 0; this.wind = 0.25;
      this.flash = 0; this.snow = false;
      this.timer = 70; this.thunderTimer = 6;
      this.thunderFlag = false; this.thunderDelay = 0;
      this.sheltered = false; this.precipVisible = false;
      this.label = 'Clear'; this.elapsed = 0;
      this._setupPrecipitation();
      this.reset('clear', 80);
    }

    _setupPrecipitation() {
      const N = 1100;
      this.precipN = N;
      const pos = new Float32Array(N * 2 * 3);
      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.BufferAttribute(pos, 3).setUsage(THREE.DynamicDrawUsage));
      const mat = new THREE.LineBasicMaterial({ color: 0xbddaf5, transparent: true, opacity: 0, depthWrite: false, fog: false });
      const lines = new THREE.LineSegments(geo, mat);
      lines.frustumCulled = false; lines.renderOrder = 30; lines.visible = false;
      this.scene.add(lines);
      this.precip = lines; this.precipPos = pos; this.precipMat = mat;
      this.drops = new Float32Array(N * 4); // x, y, z, speed
      this.dropsInit = false;
    }

    reset(state, timer) {
      state = WEATHER_DEFS[state] ? state : 'clear';
      this.state = state; this.nextState = state; this.prevState = state;
      const def = WEATHER_DEFS[state];
      this.cloudCover = def.cloud; this.rain = def.rain; this.wind = def.wind; this.label = def.label;
      this.timer = timer != null ? timer : (55 + Math.random() * 50);
      this.blend = 1; this.blendStart = { cloud: def.cloud, rain: def.rain, wind: def.wind };
      this.flash = 0; this.thunderTimer = 5 + Math.random() * 6; this.thunderFlag = false;
      this.dropsInit = false;
    }

    _pickNext() {
      const options = NEXT_WEATHER[this.state] || NEXT_WEATHER.clear;
      let r = Math.random(), acc = 0;
      for (const [st, w] of options) { acc += w; if (r <= acc) return st; }
      return options[0][0];
    }

    _chooseDuration(st) {
      switch (st) {
        case 'clear': return 55 + Math.random() * 55;
        case 'partly': return 45 + Math.random() * 45;
        case 'overcast': return 40 + Math.random() * 45;
        case 'rain': return 45 + Math.random() * 45;
        case 'storm': return 25 + Math.random() * 25;
        default: return 60;
      }
    }

    setWeather(state, instant) {
      if (!WEATHER_DEFS[state]) return;
      if (instant) {
        this.state = state; this.nextState = state;
        const def = WEATHER_DEFS[state];
        this.cloudCover = def.cloud; this.rain = def.rain; this.wind = def.wind; this.label = def.label;
        this.blend = 1;
      } else {
        this.state = state; this.nextState = state; this.timer = this._chooseDuration(state);
        this.blend = 0; this.blendStart = { cloud: this.cloudCover, rain: this.rain, wind: this.wind };
      }
    }

    serialize() {
      return { state: this.state, timer: this.timer };
    }

    load(data) {
      if (!data) { this.reset('clear', 80); return; }
      const st = WEATHER_DEFS[data.state] ? data.state : 'clear';
      this.state = st; this.nextState = st;
      const def = WEATHER_DEFS[st];
      this.cloudCover = def.cloud; this.rain = def.rain; this.wind = def.wind; this.label = def.label;
      this.blend = 1; this.timer = data.timer || 60;
    }

    consumeThunder() {
      if (this.thunderFlag) { this.thunderFlag = false; return true; }
      return false;
    }

    // info: { camPos, temp, sheltered, underwater, active, dt }
    update(dt, info) {
      info = info || {};
      const cam = this.camera.position;
      this.sheltered = !!info.sheltered;
      this.snow = info.temp != null && info.temp < -0.14;
      this.flash *= Math.exp(-dt * 5.2);

      if (info.active !== false) {
        // weather transitions
        this.timer -= dt;
        if (this.timer <= 0) {
          const ns = this._pickNext();
          this.blend = 0;
          this.blendStart = { cloud: this.cloudCover, rain: this.rain, wind: this.wind };
          this.state = ns; this.nextState = ns;
          this.timer = this._chooseDuration(ns);
        }
        const def = WEATHER_DEFS[this.state];
        this.blend = Math.min(1, this.blend + dt / 6.5);
        const t = this.blend * this.blend * (3 - 2 * this.blend);
        this.cloudCover = this.blendStart.cloud + (def.cloud - this.blendStart.cloud) * t;
        this.rain = this.blendStart.rain + (def.rain - this.blendStart.rain) * t;
        this.wind = this.blendStart.wind + (def.wind - this.blendStart.wind) * t;
        this.label = def.label;

        // lightning
        if (this.state === 'storm' && this.rain > 0.55) {
          this.thunderTimer -= dt;
          if (this.thunderTimer <= 0) {
            this.thunderTimer = 4 + Math.random() * 8;
            if (!this.sheltered) {
              this.flash = 0.85 + Math.random() * 0.15;
              this.thunderFlag = true;
            }
          }
        }
      }

      // precipitation particles
      const show = this.rain > 0.02 && !info.underwater && !this.sheltered;
      this.precip.visible = show;
      if (!show) return;
      const snow = this.snow;
      const windX = 2.2 * this.wind, windZ = 0.8 * this.wind;
      this.precipMat.color.setHex(snow ? 0xf4f8ff : 0xbfdcf6);
      this.precipMat.opacity = Math.min(0.9, (snow ? 0.82 : 0.45) * Math.min(1, this.rain * 1.4));
      const d = this.drops, pos = this.precipPos, N = this.precipN;
      const cx = cam.x, cy = cam.y, cz = cam.z;
      if (!this.dropsInit) {
        for (let i = 0; i < N; i++) {
          d[i * 4] = cx + (Math.random() * 2 - 1) * 24;
          d[i * 4 + 1] = cy + (Math.random() * 2 - 1) * 12;
          d[i * 4 + 2] = cz + (Math.random() * 2 - 1) * 24;
          d[i * 4 + 3] = snow ? (3.2 + Math.random() * 2.6) : (28 + Math.random() * 16);
        }
        this.dropsInit = true;
      }
      const maxR = 25;
      for (let i = 0; i < N; i++) {
        const o = i * 4;
        let x = d[o], y = d[o + 1], z = d[o + 2], sp = d[o + 3];
        const fall = snow ? sp : sp;
        y -= fall * dt;
        x += windX * dt * (snow ? 1.8 : 0.65);
        z += windZ * dt * (snow ? 1.8 : 0.65);
        if (y < cy - 13 || Math.abs(x - cx) > maxR || Math.abs(z - cz) > maxR) {
          x = cx + (Math.random() * 2 - 1) * 23 - (snow ? 0 : windX * 0.4);
          z = cz + (Math.random() * 2 - 1) * 23;
          y = cy + 9 + Math.random() * 9;
          d[o + 3] = snow ? (3.2 + Math.random() * 2.6) : (28 + Math.random() * 16);
        }
        d[o] = x; d[o + 1] = y; d[o + 2] = z;
        const p = i * 6;
        if (snow) {
          const wob = Math.sin(this.elapsed * 2.4 + i * 1.7) * 0.12;
          pos[p] = x + wob; pos[p + 1] = y; pos[p + 2] = z;
          pos[p + 3] = x + wob + 0.055; pos[p + 4] = y + 0.055; pos[p + 5] = z + 0.03;
        } else {
          const len = 0.42 + (sp - 28) * 0.012;
          pos[p] = x; pos[p + 1] = y; pos[p + 2] = z;
          pos[p + 3] = x + windX * 0.016; pos[p + 4] = y + len; pos[p + 5] = z + windZ * 0.016;
        }
      }
      this.elapsed += dt;
      this.precip.geometry.attributes.position.needsUpdate = true;
    }
  }

  VH.SkySystem = SkySystem;
  VH.WeatherSystem = WeatherSystem;
  VH.WEATHER_DEFS = WEATHER_DEFS;
})();
