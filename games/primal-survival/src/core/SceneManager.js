import * as THREE from 'three';
import { EffectComposer, RenderPass, UnrealBloomPass, OutputPass, ShaderPass } from 'three-addons';
import { settings } from './Settings.js';
import { clamp, damp, lerp, smoothstep } from './Utils.js';
// Uniforms shared by every custom shader (wind, sun, time, wetness).
export const U = {
  uTime: { value: 0 }, uWind: { value: .4 }, uSunDir: { value: new THREE.Vector3(0, 1, 0) }, uSunColor: { value: new THREE.Color(1, 1, 1) }, uSkyTop: { value: new THREE.Color() }, uSkyHor: { value: new THREE.Color() },
  uFogColor: { value: new THREE.Color() }, uFogDensity: { value: .001 }, uWet: { value: 0 }, uPlayer: { value: new THREE.Vector3() }, uCloud: { value: .35 }, uNight: { value: 0 }, uAmb: { value: new THREE.Color() }, uFlash: { value: 0 }, uSnow: { value: 0 }
};
const C = h => new THREE.Color(h);
// Same ACES curve the renderer uses, so un-post-processed fog matches tone-mapped surfaces.
const aces = c => { const r = c.r / .6, g = c.g / .6, b = c.b / .6, f = v => (v * (v + .0245786) - .000090537) / (v * (.983729 * v + .4329510) + .238081); const x = f(.59719 * r + .35458 * g + .04823 * b), y = f(.076 * r + .90834 * g + .01566 * b), z = f(.0284 * r + .13383 * g + .83777 * b), k = v => clamp(v, 0, 1); return c.setRGB(k(1.60475 * x - .53108 * y - .07367 * z), k(-.10208 * x + 1.10813 * y - .00605 * z), k(-.00327 * x - .07276 * y + 1.07602 * z)); };
const KEYS = [ // sun height, zenith, horizon, sun colour, sun intensity, ambient intensity
  [-1, C('#040814'), C('#0a1422'), C('#8fa8d8'), .42, .42], [-.16, C('#0a1230'), C('#1c2740'), C('#8fa8d8'), .3, .45], [-.03, C('#1d2c5c'), C('#8a5a5a'), C('#ff8a4a'), .5, .6],
  [.07, C('#38599a'), C('#f0a268'), C('#ff9a52'), 2.1, .85], [.24, C('#3a72bd'), C('#d9cdb4'), C('#ffd9a6'), 3.0, 1.1], [.6, C('#2f6dc0'), C('#b9d3e6'), C('#fff1da'), 3.5, 1.3], [1, C('#2a66ba'), C('#b4d1ea'), C('#fff6e8'), 3.7, 1.35]
];
export class SceneManager {
  constructor(canvas) {
    const r = this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
    r.toneMapping = THREE.ACESFilmicToneMapping; r.toneMappingExposure = 1.0; r.shadowMap.type = THREE.PCFShadowMap; r.info.autoReset = false;
    this.scene = new THREE.Scene(); this.scene.fog = new THREE.FogExp2(0xffffff, .001);
    this.camera = new THREE.PerspectiveCamera(settings.fov, 1, .12, 3000); this.scene.add(this.camera);
    this.sun = new THREE.DirectionalLight(0xffffff, 3); this.hemi = new THREE.HemisphereLight(0xffffff, 0x556644, 1); this.scene.add(this.sun, this.sun.target, this.hemi);
    this.lights = []; this.lightSources = new Set(); for (let i = 0; i < 4; i++) { const l = new THREE.PointLight(0xffa050, 0, 22, 1.6); this.scene.add(l); this.lights.push(l); }
    this.mode = 'world'; this.under = 0; this.flash = 0; this.top = new THREE.Color(); this.hor = new THREE.Color(); this.makeSky(); this.applySettings(); addEventListener('resize', () => this.resize());
  }
  makeSky() {
    const m = new THREE.ShaderMaterial({
      side: THREE.BackSide, depthWrite: false, depthTest: false, fog: false, uniforms: U,
      vertexShader: 'varying vec3 vD; void main(){ vD=position; vec4 p=projectionMatrix*mat4(mat3(viewMatrix))*vec4(position,1.); gl_Position=p.xyww; }',
      fragmentShader: `varying vec3 vD; uniform vec3 uSunDir,uSunColor,uSkyTop,uSkyHor,uFogColor; uniform float uTime,uCloud,uNight,uFlash;
      float h(vec2 p){p=fract(p*vec2(123.34,345.45));p+=dot(p,p+34.345);return fract(p.x*p.y);} float n(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(h(i),h(i+vec2(1,0)),f.x),mix(h(i+vec2(0,1)),h(i+vec2(1,1)),f.x),f.y);} float fb(vec2 p){float a=.5,s=0.;for(int i=0;i<5;i++){s+=a*n(p);p=mat2(1.6,1.2,-1.2,1.6)*p;a*=.5;}return s;}
      float hs(vec3 p){return fract(sin(dot(p,vec3(12.9898,78.233,45.164)))*43758.5453);}
      void main(){ vec3 d=normalize(vD); float y=max(d.y,0.); vec3 col=mix(uSkyHor,uSkyTop,pow(y,.48)); float sd=max(dot(d,uSunDir),0.);
        float low=1.-smoothstep(0.,.4,abs(uSunDir.y)); col+=uSunColor*(pow(sd,6.)*.12+pow(sd,48.)*.25)*(1.-uNight)*(.5+low);
        col+=uSunColor*smoothstep(.99955,.9998,sd)*mix(14.,1.,uNight)*(1.-uCloud*.8);
        if(uNight>.02){ vec3 md=uSunDir; vec3 s=floor(d*190.); float st=step(.9972,hs(s))*pow(hs(s+7.),3.); col+=vec3(.8,.88,1.)*st*uNight*smoothstep(.02,.3,d.y)*(1.-uCloud)*(1.2+.6*sin(uTime*2.+hs(s)*60.)); float mw=fb(d.xz*2.3+vec2(d.y*3.,d.y*1.5)+7.)*smoothstep(.9,.1,abs(d.x*.6+d.z*.5+d.y*.4)); col+=vec3(.05,.06,.11)*pow(mw,3.)*uNight*2.*(1.-uCloud); }
        if(d.y>.015){ vec2 p=d.xz/(d.y+.12)*1.15+uTime*vec2(.0045,.002); float c=fb(p*1.4); float cov=mix(.62,.22,uCloud); float a=smoothstep(cov,cov+.28,c); float den=fb(p*1.4+uSunDir.xz*.12); vec3 lit=mix(uSunColor*1.0+uSkyHor*.35,uSkyHor*.55+uSkyTop*.2,clamp(den*1.25+uCloud*.45,0.,1.)); lit=mix(lit,uSkyHor*.6+vec3(.012,.016,.028),uNight*.9); lit*=mix(1.,.55,uCloud*uCloud); col=mix(col,lit+uFlash*.8,a*smoothstep(.015,.2,d.y)*.92); }
        col+=uFlash*vec3(.25,.28,.4); gl_FragColor=vec4(col,1.);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
        gl_FragColor.rgb=mix(linearToOutputTexel(vec4(uFogColor,1.)).rgb,gl_FragColor.rgb,smoothstep(-.01,.13,d.y));
      }` });
    this.sky = new THREE.Mesh(new THREE.SphereGeometry(10, 32, 20), m); this.sky.frustumCulled = false; this.sky.renderOrder = -100; this.scene.add(this.sky);
  }
  applySettings() {
    const g = this.gfx = settings.gfx, r = this.renderer; r.setPixelRatio(Math.min(devicePixelRatio * Math.min(1, g.pixelRatio), g.pixelRatio)); this.camera.far = g.far; this.baseFov = settings.fov;
    const on = g.shadow > 0; if (r.shadowMap.enabled !== on) { r.shadowMap.enabled = on; this.scene.traverse(o => { if (o.material) for (const m of [].concat(o.material)) m.needsUpdate = true; }); }
    this.sun.castShadow = on; if (on) { const s = this.sun.shadow; if (s.map) { s.map.dispose(); s.map = null; } s.mapSize.set(g.shadow, g.shadow); const R = g.shadowRange; Object.assign(s.camera, { left: -R, right: R, top: R, bottom: -R, near: 1, far: 460 }); s.camera.updateProjectionMatrix(); s.bias = -.0004; s.normalBias = .06; }
    this.composer?.dispose?.(); this.composer = null; if (g.post) this.makeComposer(); this.resize();
  }
  makeComposer() {
    const rt = new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType, samples: 4 }), c = this.composer = new EffectComposer(this.renderer, rt);
    c.addPass(new RenderPass(this.scene, this.camera)); this.bloom = new UnrealBloomPass(new THREE.Vector2(256, 256), .22, .6, 1.0); c.addPass(this.bloom); c.addPass(new OutputPass());
    this.grade = new ShaderPass({ uniforms: { tDiffuse: { value: null }, uTime: U.uTime, uHurt: { value: 0 }, uUnder: { value: 0 }, uFade: { value: 0 } }, vertexShader: 'varying vec2 vUv;void main(){vUv=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',
      fragmentShader: `uniform sampler2D tDiffuse;uniform float uTime,uHurt,uUnder,uFade;varying vec2 vUv;void main(){vec2 u=vUv;u+=uUnder*.0035*vec2(sin(u.y*22.+uTime*1.7),cos(u.x*18.+uTime*1.3));vec3 c=texture2D(tDiffuse,u).rgb;float l=dot(c,vec3(.3,.59,.11));c=mix(vec3(l),c,1.1);c=mix(c,c*c*(3.-2.*c),.22);float v=length((vUv-.5)*vec2(1.05,.95));c*=1.-smoothstep(.42,.95,v)*.42;c=mix(c,vec3(.45,.02,.01)*l,uHurt*smoothstep(.2,.8,v));gl_FragColor=vec4(c,1.);}` }); c.addPass(this.grade);
  }
  resize() { const w = innerWidth, h = innerHeight; this.renderer.setSize(w, h, false); if (this.composer) { this.composer.setPixelRatio(this.renderer.getPixelRatio()); this.composer.setSize(w, h); } this.camera.aspect = w / h; this.camera.updateProjectionMatrix(); }
  addLight(src) { this.lightSources.add(src); return src; } // {pos, color, intensity, range, flicker}
  removeLight(src) { this.lightSources.delete(src); }
  // env: {time, weather, biome, underwater, cave, waterFog}
  update(dt, env) {
    U.uTime.value += dt; const t = env.time, sh = t.sunHeight, a = t.sunAngle; let i = 0; while (i < KEYS.length - 2 && sh > KEYS[i + 1][0]) i++;
    const A = KEYS[i], Bk = KEYS[i + 1], k = clamp((sh - A[0]) / (Bk[0] - A[0])), w = env.weather, cl = w.cloud;
    const top = this.top.copy(A[1]).lerp(Bk[1], k), hor = this.hor.copy(A[2]).lerp(Bk[2], k), sc = U.uSunColor.value.copy(A[3]).lerp(Bk[3], k); let si = lerp(A[4], Bk[4], k), ai = lerp(A[5], Bk[5], k);
    const g = (hor.r + hor.g + hor.b) / 3, gr = new THREE.Color(g * .78, g * .82, g * .88); hor.lerp(gr, cl * .85); top.lerp(gr.clone().multiplyScalar(.7), cl * .8); si *= 1 - cl * .82; ai *= 1 - cl * .18;
    const night = 1 - smoothstep(-.14, .06, sh), dir = U.uSunDir.value; const ang = sh >= -.03 ? a : a - Math.PI; dir.set(Math.cos(ang), Math.max(.06, Math.sin(ang)) * .95, .38).normalize();
    U.uNight.value = night; U.uCloud.value = cl; U.uWet.value = damp(U.uWet.value, w.rain, .15, dt); U.uWind.value = w.wind; this.flash = Math.max(0, this.flash - dt * 4); U.uFlash.value = this.flash * (Math.random() * .4 + .6);
    U.uSkyTop.value.copy(top); U.uSkyHor.value.copy(hor); const F = this.scene.fog; let den = .00042 * env.biome.fog + w.fog * .009 + w.rain * .0014 + night * .0002;
    const fc = hor.clone(); if (env.biome.id === 'volcanic') fc.lerp(C('#4a3028').multiplyScalar(1 - night * .8), .35); if (env.biome.id === 'swamp') fc.lerp(C('#7d8a6a').multiplyScalar(1 - night * .85), .3);
    this.under = damp(this.under, env.underwater ? 1 : 0, 8, dt);
    if (env.cave) { const c = env.cave; F.color.set(c.fog); F.density = c.fogDensity; this.hemi.color.set(c.sky); this.hemi.groundColor.set(c.ground); this.hemi.intensity = c.ambient; this.sun.intensity = 0; this.sky.visible = false; if (env.underwater) { F.color.lerp(C('#06303a'), .7); F.density = .045; } }
    else {
      this.sky.visible = !env.underwater; F.density = damp(F.density, env.underwater ? env.waterFog : den, env.underwater ? 30 : 2.5, dt); if (!env.underwater && F.density > .02) F.density = den;
      if (env.underwater) F.color.set('#1c6a78').lerp(C('#052635'), clamp(env.depth / 28)).multiplyScalar(lerp(.12, 1, t.daylight)); else F.color.copy(fc);
      this.sun.color.copy(sc); this.sun.intensity = si * (env.underwater ? .55 : 1); this.hemi.color.copy(top).lerp(hor, .45).lerp(C('#ffffff'), .25); this.hemi.groundColor.set('#6a5f48').multiplyScalar(lerp(.35, 1, t.daylight)); this.hemi.intensity = ai * 1.95 + this.flash * 2.5;
    }
    if (!this.composer) aces(F.color); U.uFogColor.value.copy(F.color); U.uFogDensity.value = F.density; this.renderer.setClearColor(F.color);
    U.uAmb.value.copy(this.hemi.color).multiplyScalar(this.hemi.intensity);
    const c = env.focus, R = this.gfx.shadowRange, tx = R * 2 / Math.max(512, this.gfx.shadow || 1024) * 4, s = this.sun; s.target.position.set(Math.round(c.x / tx) * tx, Math.round(c.y / tx) * tx, Math.round(c.z / tx) * tx); s.position.copy(s.target.position).addScaledVector(dir, 220); s.target.updateMatrixWorld();
    this.updateLights(c); if (this.grade) { this.grade.uniforms.uHurt.value = env.hurt || 0; this.grade.uniforms.uUnder.value = this.under; }
  }
  updateLights(c) {
    const near = []; for (const s of this.lightSources) { if (s.off) continue; const d = s.pos.distanceToSquared(c); if (d < 90 * 90) near.push([d, s]); } near.sort((a, b) => a[0] - b[0]);
    const T = U.uTime.value; this.lights.forEach((l, i) => { const e = near[i]; if (!e) { l.intensity = 0; return; } const s = e[1]; l.position.copy(s.pos); l.color.set(s.color); l.distance = s.range; l.intensity = s.intensity * (s.flicker ? .85 + .15 * Math.sin(T * 11 + i * 3) + .1 * Math.sin(T * 23.7 + i) : 1); });
  }
  render() { this.renderer.info.reset(); if (this.composer) this.composer.render(); else this.renderer.render(this.scene, this.camera); }
}
