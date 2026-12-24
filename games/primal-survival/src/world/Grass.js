import * as THREE from 'three';
import { U } from '../core/SceneManager.js';
import { WORLD, HALF, FN, FS } from './WorldGenerator.js';
export const GLSL_HEIGHT = `uniform highp sampler2D tHeight; float hAt(vec2 p){ vec2 q=clamp((p+${HALF}.)/${FS},0.,${FN - 1}.001-1.); ivec2 i=ivec2(floor(q)); vec2 f=q-vec2(i); float a=texelFetch(tHeight,i,0).r,b=texelFetch(tHeight,i+ivec2(1,0),0).r,c=texelFetch(tHeight,i+ivec2(0,1),0).r,d=texelFetch(tHeight,i+ivec2(1,1),0).r; return mix(mix(a,b,f.x),mix(c,d,f.x),f.y); }`;
// A single instanced patch of grass that wraps around the camera; the vertex shader reads the terrain directly.
export class Grass {
  constructor(game) { this.game = game; this.mesh = null; this.rebuild(); }
  rebuild() {
    if (this.mesh) { this.game.sm.scene.remove(this.mesh); this.mesh.geometry.dispose(); this.mesh = null; } const N = this.game.sm.gfx.grass; if (!N) return;
    const pos = [], idx = [], bl = 5; for (let b = 0; b < bl; b++) { const a = b / bl * 6.28 + .4, ox = Math.cos(a * 2.3) * .16, oz = Math.sin(a * 2.3) * .16, dx = Math.cos(a) * .022, dz = Math.sin(a) * .022, lx = Math.sin(a) * .2, lz = -Math.cos(a) * .2, h = .72 + .3 * Math.sin(b * 7.1), s = pos.length / 3; pos.push(ox - dx, 0, oz - dz, ox + dx, 0, oz + dz, ox - dx * .75 + lx * .3, h * .55, oz - dz * .75 + lz * .3, ox + dx * .75 + lx * .3, h * .55, oz + dz * .75 + lz * .3, ox + lx, h, oz + lz); idx.push(s, s + 1, s + 2, s + 1, s + 3, s + 2, s + 2, s + 3, s + 4); }
    const g = new THREE.InstancedBufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(new Array(pos.length).fill(0).map((_, i) => i % 3 === 1 ? 1 : 0), 3)); g.setIndex(idx); g.instanceCount = N;
    const off = new Float32Array(N * 4); for (let i = 0; i < N; i++) { off[i * 4] = Math.random(); off[i * 4 + 1] = Math.random(); off[i * 4 + 2] = Math.random(); off[i * 4 + 3] = Math.random() * 6.283; } g.setAttribute('aOff', new THREE.InstancedBufferAttribute(off, 4));
    const L = this.L = Math.sqrt(N) * .5, T = this.game.terrain, m = new THREE.MeshLambertMaterial({ color: 0xffffff, side: THREE.DoubleSide });
    m.onBeforeCompile = s => {
      Object.assign(s.uniforms, { tHeight: { value: T.heightTex }, tSplatA: { value: T.splatA }, tNoise: { value: this.game.assets.tex.noise }, uTime: U.uTime, uWind: U.uWind, uPlayer: U.uPlayer, uCam: this.cam = { value: new THREE.Vector3() }, uL: { value: L } });
      s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute vec4 aOff; uniform sampler2D tSplatA,tNoise; uniform float uTime,uWind,uL; uniform vec3 uPlayer,uCam; varying vec3 vGC;' + GLSL_HEIGHT)
        .replace('#include <begin_vertex>', `vec2 wp=mod(aOff.xy*uL-uCam.xz,uL)-uL*.5+uCam.xz; vec4 sp=texture2D(tSplatA,(wp+${HALF}.)/${WORLD}.); vec4 nz=texture2D(tNoise,wp*.0061); vec4 nf=texture2D(tNoise,wp*.03);
          float den=clamp(sp.r*1.25+sp.g*.55-.12,0.,1.); float d=length(wp-uCam.xz)/(uL*.5); float fade=1.-smoothstep(.6,1.,d); float gh=hAt(wp); float sl=abs(hAt(wp+vec2(1.5,0.))-gh)+abs(hAt(wp+vec2(0.,1.5))-gh);
          float s=step(aOff.z,den)*fade*(.55+.75*nf.r+.3*aOff.z)*(1.-smoothstep(.9,1.7,sl))*(1.+.55*smoothstep(.4,.7,nz.g)*sp.r); if(s<.12) s=0.;
          float c=cos(aOff.w),sn=sin(aOff.w); vec3 q=vec3(position.x*c-position.z*sn,position.y,position.x*sn+position.z*c)*vec3(1.35,1.,1.35)*s*.78; float w=q.y*q.y;
          float gust=texture2D(tNoise,wp*.011-uTime*vec2(.05,.03)*(.4+uWind)).b-.45; q.xz+=vec2(.9,.55)*w*(gust*(.5+2.6*uWind)+.12*sin(uTime*3.2+wp.x*1.7+wp.y));
          vec2 pd=wp-uPlayer.xz; float pl=length(pd); if(pl<1.3&&abs(gh-uPlayer.y)<1.5){ q.xz+=normalize(pd+.001)*(1.3-pl)*w*1.1; q.y*=.45+.42*pl; }
          vec3 transformed=vec3(wp.x,gh-.03,wp.y)+q; float hgt=position.y;
          vec3 lush=vec3(.12,.2,.035),dry=vec3(.4,.33,.11); vec3 base=mix(lush,dry,smoothstep(.42,.76,nz.g+nf.b*.15)*(1.-min(1.,sp.g*1.6)*.75)*.85); vGC=base*(.4+1.15*hgt)*(.75+.5*aOff.z)*(.75+.5*nz.r);`);
      s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vGC;').replace('#include <color_fragment>', 'diffuseColor.rgb=vGC;').replace('#include <normal_fragment_begin>', 'vec3 normal=normalize(vNormal); vec3 nonPerturbedNormal=normal;');
    };
    this.mesh = new THREE.Mesh(g, m); this.mesh.frustumCulled = false; this.mesh.receiveShadow = true; this.game.sm.scene.add(this.mesh);
  }
  update(cam, visible) { if (!this.mesh) return; this.mesh.visible = visible; if (this.cam) this.cam.value.copy(cam); }
}
