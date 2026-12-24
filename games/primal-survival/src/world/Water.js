import * as THREE from 'three';
import { U } from '../core/SceneManager.js';
import { GLSL_HEIGHT } from './Grass.js';
import { VOLCANO } from './WorldGenerator.js';
const FRAG = `varying vec3 vP; varying vec3 vF; uniform sampler2D tNoise,tRefl; uniform float uTime,uNight,uFogDensity,uWet,uHasRefl,uWind,uCaveW; uniform vec3 uSunDir,uSunColor,uSkyTop,uSkyHor,uFogColor,uAmb; uniform vec2 uRes; ${GLSL_HEIGHT}
void main(){ vec3 V=cameraPosition-vP; float dist=length(V); V/=dist; float under=step(cameraPosition.y,vP.y); float slope=vF.z; vec2 fl=vF.xy;
  float depth=uCaveW>.5?3.:vP.y-hAt(vP.xz); if(depth<-.6&&uCaveW<.5&&slope<.3) discard;
  vec2 p=vP.xz; float t=uTime; vec2 fd=fl*t*.9;
  vec2 n=texture2D(tNoise,p*.035+t*vec2(.012,.008)-fd*.035).rg+texture2D(tNoise,p*.013-t*vec2(.006,.009)-fd*.013).gr+texture2D(tNoise,p*.16+t*vec2(-.03,.024)-fd*.16).rb*.55-1.27;
  float amp=mix(.16,.34,uWind)*mix(1.,.35,smoothstep(120.,900.,dist))+uWet*.1; vec3 N=normalize(vec3(n.x*amp,1.,n.y*amp)); if(under>.5) N=-N;
  float nv=max(dot(N,V),.03); float fr=.02+.98*pow(1.-nv,5.);
  vec3 R=reflect(-V,N); R.y=abs(R.y); vec3 sky=mix(uSkyHor,uSkyTop,pow(clamp(R.y,0.,1.),.5)); if(uCaveW>.5) sky=uAmb*.25;
  if(uHasRefl>.5&&under<.5){ vec2 sc=gl_FragCoord.xy/uRes; vec4 rr=texture2D(tRefl,vec2(sc.x,1.-sc.y)+N.xz*.06); sky=mix(sky,rr.rgb,.92); }
  float day=1.-uNight; vec3 li=uAmb*.33+uSunColor*max(uSunDir.y,0.)*.55*(1.-.85*uNight);
  float path=max(depth,0.)/max(nv,.25); vec3 deep=vec3(.008,.055,.085),shal=vec3(.05,.27,.27); vec3 body=mix(shal,deep,1.-exp(-path*.16))*li; float a=1.-exp(-path*.42);
  float sp=pow(max(dot(normalize(uSunDir+V),N),0.),380.)*(1.-under); vec3 spec=uSunColor*sp*mix(7.,1.2,uNight)*(uCaveW>.5?0.:1.);
  float fo=texture2D(tNoise,p*.22+t*.02-fd*.22).r*texture2D(tNoise,p*.07-t*.015-fd*.07).g; float edge=smoothstep(.75,.0,depth+sin(t*.9+p.x*.08+p.y*.06)*.16); float foam=edge*smoothstep(.1,.32,fo+edge*.12); if(uCaveW>.5) foam=0.;
  float st=texture2D(tNoise,vec2(p.x*.1+p.y*.1,vP.y*.05+t*.75)).r; float fall=smoothstep(.35,1.2,slope); foam=max(foam,fall*(.45+.75*st)); foam=max(foam,smoothstep(.06,.35,slope)*fo*2.);
  vec3 col=mix(body,sky,fr*(1.-under)); if(under>.5){ float win=smoothstep(.55,.75,abs(V.y)); col=mix(uFogColor*1.15,uSkyHor*.75,win); a=.82; fr=0.; }
  col+=spec; col=mix(col,vec3(.85,.9,.92)*(li*.8+.02),clamp(foam,0.,.95)); float al=clamp(max(a,max(fr,foam))+sp,0.,1.); if(under>.5) al=max(al,1.-exp(-dist*.05)); al*=mix(smoothstep(-.05,.1,depth),1.,fall);
  float fg=1.-exp(-uFogDensity*uFogDensity*dist*dist); gl_FragColor=vec4(col,al);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
  gl_FragColor.rgb=mix(gl_FragColor.rgb,linearToOutputTexel(vec4(uFogColor,1.)).rgb,fg);
}`;
export class Water {
  constructor(game) {
    this.game = game; const sm = game.sm; this.group = new THREE.Group(); sm.scene.add(this.group); this.refl = { value: null }; this.res = { value: new THREE.Vector2(1, 1) }; this.hasRefl = { value: 0 };
    this.mat = this.material(this.hasRefl, 0); this.matIn = this.material({ value: 0 }, 0); this.matCave = this.material({ value: 0 }, 1);
    const sea = this.sea = new THREE.Mesh(this.flat(new THREE.PlaneGeometry(12000, 12000, 1, 1).rotateX(-Math.PI / 2)), this.mat); sea.renderOrder = 5; sea.frustumCulled = false; this.group.add(sea);
    for (const l of game.gen.lakes) { const m = new THREE.Mesh(this.flat(new THREE.CircleGeometry(l.r * 1.3, 48).rotateX(-Math.PI / 2)), this.matIn); m.position.set(l.x, l.level, l.z); m.renderOrder = 5; this.group.add(m); }
    for (const r of game.gen.rivers) this.group.add(this.ribbon(r)); this.makeLava();
  }
  flat(g) { g.setAttribute('aFlow', new THREE.Float32BufferAttribute(new Float32Array(g.attributes.position.count * 3), 3)); return g; }
  material(hasRefl, cave) {
    return new THREE.ShaderMaterial({ transparent: true, side: THREE.DoubleSide, depthWrite: false, uniforms: { ...U, tNoise: { value: this.game.assets.tex.noise }, tHeight: { value: this.game.terrain.heightTex }, tRefl: this.refl, uRes: this.res, uHasRefl: hasRefl, uCaveW: { value: cave } },
      vertexShader: 'attribute vec3 aFlow; varying vec3 vP; varying vec3 vF; void main(){ vec4 w=modelMatrix*vec4(position,1.); vP=w.xyz; vF=aFlow; gl_Position=projectionMatrix*viewMatrix*w; }', fragmentShader: FRAG });
  }
  ribbon(r) {
    const P = r.path, pos = [], fl = [], idx = [], lakes = this.game.gen.lakes, inLake = p => lakes.some(l => Math.abs(p.y - l.level) < .06 && Math.hypot(p.x - l.x, p.z - l.z) < l.r * .82); let q = -1;
    for (let i = 0; i < P.length; i++) { const p = P[i], a = P[Math.max(0, i - 1)], b = P[Math.min(P.length - 1, i + 1)]; let dx = b.x - a.x, dz = b.z - a.z; const L = Math.hypot(dx, dz) || 1; dx /= L; dz /= L; if (inLake(p) || (p.y < .01 && i > P.length - 6)) { q = -1; continue; } const n = P[Math.min(P.length - 1, i + 1)], sl = Math.max(0, p.y - n.y) / 3, s2 = i ? Math.max(0, P[i - 1].y - p.y) / 3 : 0, W = p.w + 3, y = Math.max(p.y, .02), spd = 1.1 + Math.min(4, sl * 4);
      for (const k of [-1, -.5, 0, .5, 1]) { pos.push(p.x - dz * W * k, y + (Math.max(sl, s2) > .5 ? .12 : 0), p.z + dx * W * k); fl.push(dx * spd * (1 - k * k * .5), dz * spd * (1 - k * k * .5), Math.max(sl, s2 * .9)); } const s = pos.length / 3 - 5; if (q >= 0) for (let k = 0; k < 4; k++) idx.push(q + k, q + k + 1, s + k, q + k + 1, s + k + 1, s + k); q = s; }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('aFlow', new THREE.Float32BufferAttribute(fl, 3)); g.setIndex(idx); const m = new THREE.Mesh(g, this.matIn); m.renderOrder = 5; return m;
  }
  makeLava() {
    const m = this.lavaMat = new THREE.ShaderMaterial({ uniforms: { ...U, tNoise: { value: this.game.assets.tex.noise } }, vertexShader: 'varying vec3 vP;void main(){vec4 w=modelMatrix*vec4(position,1.);vP=w.xyz;gl_Position=projectionMatrix*viewMatrix*w;}', fragmentShader: `varying vec3 vP;uniform sampler2D tNoise;uniform float uTime,uFogDensity;uniform vec3 uFogColor;void main(){vec2 p=vP.xz*.03;float a=texture2D(tNoise,p+uTime*.004).r,b=texture2D(tNoise,p*2.3-uTime*.006+a*.2).g;float c=smoothstep(.36,.56,a*.6+b*.5);vec3 col=mix(vec3(1.7,.36,.03),vec3(.04,.015,.015),c)+vec3(.9,.45,.08)*pow(1.-abs(a-b),14.)*.6;float d=distance(cameraPosition,vP);gl_FragColor=vec4(col,1.);
      #include <tonemapping_fragment>
      #include <colorspace_fragment>
      gl_FragColor.rgb=mix(gl_FragColor.rgb,linearToOutputTexel(vec4(uFogColor,1.)).rgb,1.-exp(-uFogDensity*uFogDensity*d*d));
    }` });
    const l = new THREE.Mesh(new THREE.CircleGeometry(VOLCANO.crater * 1.05, 40).rotateX(-Math.PI / 2), m); l.position.set(VOLCANO.x, VOLCANO.lava, VOLCANO.z); this.group.add(l); this.game.sm.addLight({ pos: new THREE.Vector3(VOLCANO.x, VOLCANO.lava + 14, VOLCANO.z), color: '#ff6a20', intensity: 900, range: 110, flicker: true });
  }
  update(camera, inCave) {
    this.group.visible = !inCave; this.sea.position.x = camera.position.x; this.sea.position.z = camera.position.z; const sm = this.game.sm, on = sm.gfx.reflections && !inCave && camera.position.y > .3 && camera.position.y < 90 && this.game.gen.depthAt(camera.position.x, camera.position.z) > -30; this.hasRefl.value = on ? 1 : 0; if (on) this.reflect(camera);
  }
  reflect(camera) { // planar reflection of the island at sea level (Ultra)
    const sm = this.game.sm, r = sm.renderer, s = r.getDrawingBufferSize(new THREE.Vector2()); this.res.value.copy(s); const w = s.x >> 1, h = s.y >> 1;
    if (!this.rt) { this.rt = new THREE.WebGLRenderTarget(w, h, { type: THREE.HalfFloatType }); this.refl.value = this.rt.texture; this.rcam = new THREE.PerspectiveCamera(); } if (this.rt.width !== w || this.rt.height !== h) this.rt.setSize(w, h);
    const c = this.rcam; camera.updateMatrixWorld(); c.projectionMatrix.copy(camera.projectionMatrix); const flip = new THREE.Matrix4().makeScale(1, -1, 1); c.matrixAutoUpdate = false; c.matrix.copy(flip).multiply(camera.matrixWorld).multiply(new THREE.Matrix4().makeScale(1, -1, 1)); c.matrixWorld.copy(c.matrix); c.matrixWorldInverse.copy(c.matrix).invert(); c.matrixWorldAutoUpdate = false;
    const pl = new THREE.Plane(new THREE.Vector3(0, 1, 0), .1), hide = [this.group, this.game.grass.mesh, this.game.player?.model?.root].filter(Boolean), vis = hide.map(o => o.visible); hide.forEach(o => o.visible = false); const sh = r.shadowMap.autoUpdate, cp = r.clippingPlanes, tm = r.toneMapping; r.shadowMap.autoUpdate = false; r.clippingPlanes = [pl]; r.toneMapping = THREE.NoToneMapping;
    r.setRenderTarget(this.rt); r.clear(); r.render(sm.scene, c); r.setRenderTarget(null); r.toneMapping = tm; r.clippingPlanes = cp; r.shadowMap.autoUpdate = sh; hide.forEach((o, i) => o.visible = vis[i]);
  }
}
