// Day/night cycle, sky dome, sun/moon, stars, clouds and dynamic weather.
import * as THREE from 'three';
import { clamp, lerp, smoothstep, rand, TAU } from '../core/Utils.js';

const DAY_LENGTH = 1080; // seconds for a full 24h cycle (18 minutes)
const WEATHERS = ['clear', 'clear', 'clear', 'fog', 'rain', 'storm'];

export class SkySystem {
  constructor(game) {
    this.game = game;
    this.scene = game.scene;
    this.time = 8.2; // hours
    this.day = 1;
    this.dayLength = DAY_LENGTH;
    this.weather = 'clear';
    this.nextWeather = 'clear';
    this.weatherTimer = 150;
    this.weatherBlend = 1;
    this.lightning = 0;
    this.lightningTimer = 8;
    this.ash = 0;
    this.clouds = [];
    this.rain = null;
    this.ashPoints = null;
    this.quality = 'medium';
    this._tmpColor = new THREE.Color();
    this._build();
  }

  _build() {
    const scene = this.scene;
    scene.fog = new THREE.FogExp2(0x9fc4d8, 0.00065);

    // Sky dome
    this.skyUniforms = {
      topColor: { value: new THREE.Color(0x2f6fb5) },
      horizonColor: { value: new THREE.Color(0xcfe6f2) },
      sunColor: { value: new THREE.Color(0xfff2c4) },
      sunDir: { value: new THREE.Vector3(0.4, 0.7, 0.3) },
      night: { value: 0 },
    };
    const skyMat = new THREE.ShaderMaterial({
      side: THREE.BackSide, depthWrite: false, fog: false,
      uniforms: this.skyUniforms,
      vertexShader: `varying vec3 vDir; void main(){ vDir = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
      fragmentShader: `varying vec3 vDir; uniform vec3 topColor; uniform vec3 horizonColor; uniform vec3 sunColor; uniform vec3 sunDir; uniform float night;
        void main(){
          vec3 d = normalize(vDir);
          float h = clamp(d.y * 1.15 + 0.08, 0.0, 1.0);
          vec3 col = mix(horizonColor, topColor, pow(h, 0.62));
          float sd = max(dot(d, normalize(sunDir)), 0.0);
          col += sunColor * (pow(sd, 380.0) * 2.2 + pow(sd, 14.0) * 0.28) * (1.0 - night * 0.85);
          float band = exp(-abs(d.y) * 9.0) * 0.16;
          col += horizonColor * band;
          gl_FragColor = vec4(col, 1.0);
        }`,
    });
    this.skyDome = new THREE.Mesh(new THREE.SphereGeometry(1900, 32, 18), skyMat);
    this.skyDome.frustumCulled = false;
    this.skyDome.renderOrder = -10;
    scene.add(this.skyDome);

    // Stars
    const starGeo = new THREE.BufferGeometry();
    const starPos = new Float32Array(900 * 3);
    for (let i = 0; i < 900; i++) {
      const u = Math.random() * 2 - 1, a = Math.random() * TAU, r = Math.sqrt(1 - u * u);
      starPos[i * 3] = Math.cos(a) * r * 1750;
      starPos[i * 3 + 1] = Math.abs(u) * 1700 + 30;
      starPos[i * 3 + 2] = Math.sin(a) * r * 1750;
    }
    starGeo.setAttribute('position', new THREE.BufferAttribute(starPos, 3));
    this.starMat = new THREE.PointsMaterial({ color: 0xffffff, size: 3.2, sizeAttenuation: false, transparent: true, opacity: 0, depthWrite: false, fog: false });
    this.stars = new THREE.Points(starGeo, this.starMat);
    this.stars.frustumCulled = false;
    scene.add(this.stars);

    // Moon
    this.moon = new THREE.Mesh(new THREE.SphereGeometry(34, 16, 12), new THREE.MeshBasicMaterial({ color: 0xe8eef8, fog: false }));
    scene.add(this.moon);

    // Lights
    this.hemi = new THREE.HemisphereLight(0xbfd9f2, 0x4f5a3f, 0.9);
    scene.add(this.hemi);
    this.ambient = new THREE.AmbientLight(0xffffff, 0.22);
    scene.add(this.ambient);
    this.sun = new THREE.DirectionalLight(0xfff1d0, 2.4);
    this.sun.castShadow = true;
    this.sun.shadow.mapSize.set(2048, 2048);
    this.sun.shadow.camera.near = 1; this.sun.shadow.camera.far = 420;
    this.sun.shadow.camera.left = -85; this.sun.shadow.camera.right = 85; this.sun.shadow.camera.top = 85; this.sun.shadow.camera.bottom = -85;
    this.sun.shadow.bias = -0.0006; this.sun.shadow.normalBias = 0.6;
    scene.add(this.sun); scene.add(this.sun.target);
    this.moonLight = new THREE.DirectionalLight(0x9fb8e8, 0.0);
    scene.add(this.moonLight); scene.add(this.moonLight.target);

    // Clouds
    const cloudMat = new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.72, depthWrite: false, fog: false });
    const cloudGeo = new THREE.IcosahedronGeometry(1, 1);
    for (let i = 0; i < 22; i++) {
      const g = new THREE.Group();
      const n = 3 + Math.floor(Math.random() * 3);
      for (let j = 0; j < n; j++) {
        const m = new THREE.Mesh(cloudGeo, cloudMat);
        m.position.set((j - n / 2) * 26 + rand(-8, 8), rand(-4, 4), rand(-12, 12));
        m.scale.set(rand(22, 40), rand(8, 14), rand(16, 28));
        g.add(m);
      }
      g.position.set(rand(-900, 900), rand(260, 390), rand(-900, 900));
      g.userData.speed = rand(1.2, 3.2);
      scene.add(g); this.clouds.push(g);
    }

    // Rain particles
    const rainCount = 1400;
    const rGeo = new THREE.BufferGeometry();
    const rPos = new Float32Array(rainCount * 3);
    for (let i = 0; i < rainCount; i++) { rPos[i * 3] = rand(-45, 45); rPos[i * 3 + 1] = rand(0, 55); rPos[i * 3 + 2] = rand(-45, 45); }
    rGeo.setAttribute('position', new THREE.BufferAttribute(rPos, 3));
    this.rainMat = new THREE.PointsMaterial({ color: 0xb9d8ea, size: 0.22, transparent: true, opacity: 0.55, depthWrite: false });
    this.rain = new THREE.Points(rGeo, this.rainMat);
    this.rain.frustumCulled = false; this.rain.visible = false;
    scene.add(this.rain);

    // Ash particles for the caldera
    const ashCount = 600;
    const aGeo = new THREE.BufferGeometry();
    const aPos = new Float32Array(ashCount * 3);
    for (let i = 0; i < ashCount; i++) { aPos[i * 3] = rand(-35, 35); aPos[i * 3 + 1] = rand(0, 35); aPos[i * 3 + 2] = rand(-35, 35); }
    aGeo.setAttribute('position', new THREE.BufferAttribute(aPos, 3));
    this.ashMat = new THREE.PointsMaterial({ color: 0xff9a5a, size: 0.35, transparent: true, opacity: 0.75, depthWrite: false });
    this.ashPoints = new THREE.Points(aGeo, this.ashMat);
    this.ashPoints.frustumCulled = false; this.ashPoints.visible = false;
    scene.add(this.ashPoints);
  }

  get hour() { return ((this.time % 24) + 24) % 24; }
  get isNight() { return this.hour < 5.6 || this.hour > 19.4; }
  get isDusk() { return this.hour > 17.5 && this.hour <= 19.6; }
  get isDawn() { return this.hour >= 5.0 && this.hour < 7.2; }
  get dayProgress() { return this.hour / 24; }
  get weatherLabel() {
    if (this.ash > 0.4) return 'Ashfall';
    return { clear: 'Clear', fog: 'Fog', rain: 'Rain', storm: 'Storm' }[this.weather] || 'Clear';
  }
  setTime(h) { this.time = ((h % 24) + 24) % 24; }
  advanceHours(h) { this.time += h; if (this.time >= 24) { this.time -= 24; this.day++; } }
  setWeather(w, instant = false) {
    if (!['clear', 'fog', 'rain', 'storm'].includes(w)) w = 'clear';
    this.nextWeather = w;
    if (instant) { this.weather = w; this.weatherBlend = 1; }
    this.weatherTimer = rand(110, 220);
  }
  applyQuality(q) {
    this.quality = q;
    const size = q === 'low' ? 1024 : q === 'medium' ? 1536 : 2048;
    this.sun.shadow.mapSize.set(size, size);
    if (this.sun.shadow.map) { this.sun.shadow.map.dispose(); this.sun.shadow.map = null; }
    this.rain.geometry.setDrawRange(0, q === 'low' ? 500 : q === 'medium' ? 1000 : 1400);
    this.clouds.forEach((c, i) => { c.visible = q === 'low' ? i < 10 : true; });
  }

  update(dt, focus) {
    // Time
    this.time += (dt / this.dayLength) * 24;
    if (this.time >= 24) { this.time -= 24; this.day++; }
    const hour = this.hour;
    const angle = ((hour - 6) / 24) * TAU; // 6:00 sunrise east, 12:00 zenith, 18:00 sunset west
    const sunDir = new THREE.Vector3(Math.cos(angle), Math.sin(angle), 0.32).normalize();
    const dayAmt = smoothstep(-0.12, 0.16, sunDir.y);
    const nightAmt = 1 - dayAmt;
    const duskAmt = Math.max(0, 1 - Math.abs(sunDir.y) * 5.2) * smoothstep(-0.25, 0.05, sunDir.y + 0.2);

    // Weather transitions
    this.weatherTimer -= dt;
    if (this.weatherTimer <= 0) {
      this.nextWeather = WEATHERS[Math.floor(Math.random() * WEATHERS.length)];
      this.weatherTimer = rand(120, 240);
    }
    if (this.weather !== this.nextWeather) {
      this.weatherBlend -= dt * 0.12;
      if (this.weatherBlend <= 0) { this.weather = this.nextWeather; this.weatherBlend = 0; }
    } else this.weatherBlend = Math.min(1, this.weatherBlend + dt * 0.2);
    const w = this.weather;
    const rainAmt = w === 'rain' ? 0.75 : w === 'storm' ? 1 : 0;
    const fogAmt = w === 'fog' ? 1 : w === 'storm' ? 0.5 : w === 'rain' ? 0.35 : 0;

    // Sky colours
    const topDay = new THREE.Color(0x2f6fb5), topDusk = new THREE.Color(0x3b3f7a), topNight = new THREE.Color(0x070d1c);
    const horDay = new THREE.Color(0xcfe6f2), horDusk = new THREE.Color(0xff9b62), horNight = new THREE.Color(0x18243a);
    const top = topNight.clone().lerp(topDay, dayAmt).lerp(topDusk, duskAmt * 0.55);
    const hor = horNight.clone().lerp(horDay, dayAmt).lerp(horDusk, duskAmt * 0.8);
    if (rainAmt > 0) { top.lerp(new THREE.Color(0x4b5a68), rainAmt * 0.7); hor.lerp(new THREE.Color(0x8b9aa5), rainAmt * 0.7); }
    if (fogAmt > 0) { top.lerp(new THREE.Color(0x9aa8ae), fogAmt * 0.6); hor.lerp(new THREE.Color(0xc3ccd0), fogAmt * 0.6); }
    this.skyUniforms.topColor.value.copy(top);
    this.skyUniforms.horizonColor.value.copy(hor);
    this.skyUniforms.sunColor.value.set(duskAmt > 0.2 ? 0xffb070 : 0xfff2c4);
    this.skyUniforms.sunDir.value.copy(sunDir);
    this.skyUniforms.night.value = nightAmt;

    // Lights
    this.sun.position.copy(focus).addScaledVector(sunDir, 220);
    this.sun.target.position.copy(focus);
    this.sun.intensity = dayAmt * (2.5 - rainAmt * 0.9 - fogAmt * 0.5);
    this.sun.color.set(duskAmt > 0.25 ? 0xffb37a : 0xfff1d0);
    this.sun.visible = dayAmt > 0.02;
    this.moonLight.position.copy(focus).addScaledVector(sunDir, -220);
    this.moonLight.target.position.copy(focus);
    this.moonLight.intensity = nightAmt * 0.34;
    this.hemi.intensity = lerp(0.26, 0.95, dayAmt) * (1 - rainAmt * 0.25);
    this.hemi.color.copy(top).lerp(new THREE.Color(0xffffff), 0.35);
    this.hemi.groundColor.set(nightAmt > 0.5 ? 0x1a2230 : 0x4f5a3f);
    this.ambient.intensity = lerp(0.14, 0.24, dayAmt);
    this.ambient.color.copy(hor).lerp(new THREE.Color(0xffffff), 0.5);

    // Stars & moon
    this.starMat.opacity = clamp(nightAmt * 1.2 - 0.15, 0, 1) * (1 - rainAmt * 0.8 - fogAmt * 0.7);
    this.stars.position.copy(focus);
    this.stars.rotation.y = hour * 0.02;
    this.moon.position.copy(focus).addScaledVector(sunDir, -900);
    this.moon.position.y = focus.y + Math.abs(sunDir.y) * 700 + 160;
    this.moon.visible = nightAmt > 0.15;
    this.moon.material.opacity = 1;

    // Fog
    const fogColor = hor.clone().lerp(new THREE.Color(0xdfe8ec), fogAmt * 0.5);
    let density = lerp(0.00062, 0.00095, nightAmt) + fogAmt * 0.0022 + rainAmt * 0.0008;
    const underwater = this.game.player && this.game.player.underwater;
    if (underwater) { fogColor.set(0x0b4a63); density = 0.038; }
    this.scene.fog.color.copy(fogColor);
    this.scene.fog.density = density;

    // Clouds
    for (const c of this.clouds) {
      c.position.x += c.userData.speed * dt;
      if (c.position.x > focus.x + 950) c.position.x = focus.x - 950;
      if (c.position.x < focus.x - 950) c.position.x = focus.x + 950;
      c.position.z += (c.position.z - focus.z > 0 ? -1 : 1) * 0; // keep z
      c.position.y = 280 + Math.sin(c.position.x * 0.01) * 25;
      c.children.forEach((m) => { m.material.opacity = 0.72 * (1 - rainAmt * 0.55); });
    }
    // Keep cloud field loosely around focus
    if (this.clouds.length) {
      const dx = focus.x - this.clouds[0].position.x;
      if (Math.abs(dx) > 950) this.clouds.forEach((c) => { c.position.x += dx; });
    }

    // Rain
    const rainOn = rainAmt > 0.05 && !underwater;
    this.rain.visible = rainOn;
    if (rainOn) {
      const pos = this.rain.geometry.attributes.position;
      const arr = pos.array;
      const n = this.rain.geometry.drawRange.count === Infinity ? arr.length / 3 : this.rain.geometry.drawRange.count;
      for (let i = 0; i < n; i++) {
        let y = arr[i * 3 + 1] - dt * (34 + rainAmt * 18);
        if (y < 0) { y = 48 + Math.random() * 8; arr[i * 3] = rand(-45, 45); arr[i * 3 + 2] = rand(-45, 45); }
        arr[i * 3 + 1] = y;
      }
      pos.needsUpdate = true;
      this.rain.position.set(focus.x, focus.y - 4, focus.z);
      this.rainMat.opacity = 0.35 + rainAmt * 0.35;
    }
    // Lightning
    if (w === 'storm' && !underwater) {
      this.lightningTimer -= dt;
      if (this.lightningTimer <= 0) { this.lightning = 1; this.lightningTimer = rand(5, 14); if (this.game.audio) this.game.audio.play('thunder', { vol: 0.8 }); }
    }
    if (this.lightning > 0) {
      this.lightning = Math.max(0, this.lightning - dt * 3.2);
      const f = this.lightning * (0.6 + 0.4 * Math.sin(this.lightning * 40));
      this.ambient.intensity += f * 2.2;
      this.skyUniforms.horizonColor.value.lerp(new THREE.Color(0xffffff), f * 0.7);
    }

    // Ashfall in volcano biome
    const biome = this.game.world ? this.game.world.currentBiome : 'plains';
    const targetAsh = biome === 'volcano' && !underwater ? 1 : 0;
    this.ash = lerp(this.ash, targetAsh, 1 - Math.exp(-dt * 1.5));
    this.ashPoints.visible = this.ash > 0.05 && !underwater;
    if (this.ashPoints.visible) {
      const pos = this.ashPoints.geometry.attributes.position;
      const arr = pos.array;
      for (let i = 0; i < arr.length / 3; i++) {
        arr[i * 3 + 1] -= dt * (1.5 + (i % 5) * 0.35);
        arr[i * 3] += dt * 1.2;
        if (arr[i * 3 + 1] < 0) { arr[i * 3 + 1] = 32 + Math.random() * 6; arr[i * 3] = rand(-35, 35); arr[i * 3 + 2] = rand(-35, 35); }
      }
      pos.needsUpdate = true;
      this.ashPoints.position.set(focus.x, focus.y - 2, focus.z);
      this.ashMat.opacity = 0.65 * this.ash;
    }

    // Keep dome/stars centered on camera
    this.skyDome.position.copy(focus);
    this.stars.position.copy(focus);
  }

  serialize() { return { time: this.time, day: this.day, weather: this.weather }; }
  load(d) { if (!d) return; this.time = d.time ?? 8.2; this.day = d.day ?? 1; this.setWeather(d.weather || 'clear', true); }
}
