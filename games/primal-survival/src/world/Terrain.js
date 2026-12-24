import * as THREE from 'three';
import { U } from '../core/SceneManager.js';
import { WORLD, HALF, CHUNK, CHUNKS, FN, FS, GN } from './WorldGenerator.js';
import { clamp } from '../core/Utils.js';
const GLSL_TERRAIN = `
uniform sampler2D tGrass,tForest,tSand,tMud,tRock,tSnow,tBoulder,tNoise,tSplatA,tSplatB; uniform float uTime,uWet,uNight; varying vec3 vWP; varying vec3 vWN;
float lum(vec3 c){return dot(c,vec3(.3,.59,.11));}
vec3 tinted(vec3 c,vec3 tint,float avg,float keep){return mix(tint*(lum(c)/avg),c,keep);}
vec4 ground(vec3 p,vec3 n,float dist){
  vec4 nA=texture2D(tNoise,p.xz*.0061), nB=texture2D(tNoise,p.xz*.057+.3);
  vec2 su=(p.xz+${HALF}.)/${WORLD}.+(nB.rg-.5)*.0032; vec4 a=texture2D(tSplatA,su), b=texture2D(tSplatB,su);
  vec2 uv=p.xz*.24; vec2 uf=p.xz*.037+nA.rg*.3;
  float macro=.72+.56*nA.r; vec3 lush=vec3(.105,.165,.034), dry=vec3(.27,.235,.075);
  vec3 g1=texture2D(tGrass,uv).rgb,g2=texture2D(tGrass,uf).rgb; vec3 grass=tinted(mix(g1,g2,.4),mix(lush,dry,smoothstep(.38,.72,nA.g+nB.b*.15)),.235,.1)*macro;
  vec3 forest=tinted(mix(texture2D(tForest,uv*.9).rgb,texture2D(tForest,uf).rgb,.35),mix(vec3(.085,.11,.03),vec3(.15,.105,.05),smoothstep(.4,.65,nB.g)),.24,.12)*macro;
  vec3 sandT=mix(texture2D(tSand,uv*.8).rgb,texture2D(tSand,uf).rgb,.4); vec3 sand=tinted(sandT,vec3(.47,.375,.235),.185,.08)*(.82+.3*nB.b);
  vec3 mud=texture2D(tMud,uv*.7).rgb*1.35*vec3(1.05,1.,.8);
  vec3 bl=pow(abs(n),vec3(4.)); bl/=bl.x+bl.y+bl.z; vec3 rp=p*.085; vec3 rk=texture2D(tBoulder,rp.zy).rgb*bl.x+texture2D(tBoulder,rp.xz).rgb*bl.y+texture2D(tBoulder,rp.xy).rgb*bl.z;
  vec3 r2=texture2D(tRock,rp.zy*.31).rgb*bl.x+texture2D(tRock,rp.xz*.31).rgb*bl.y+texture2D(tRock,rp.xy*.31).rgb*bl.z; float rl=lum(rk)/.33*.65+lum(r2)/.075*.35;
  float strata=mix(.5+.5*sin(p.y*.9+nA.r*7.+nB.r*1.5),.5+.4*sin(p.y*.16+nA.r*5.),smoothstep(50.,260.,dist)); vec3 rock=vec3(.215,.2,.18)*rl*mix(.8,1.12,strata);
  vec3 red=mix(vec3(.38,.13,.055),vec3(.56,.27,.13),strata)*rl; vec3 redsand=tinted(sandT,vec3(.52,.235,.105),.185,.04);
  vec3 basalt=mix(vec3(.05,.045,.045),vec3(.1,.066,.055),nB.r)*rl; vec3 snow=mix(vec3(.5,.56,.66),vec3(.66,.69,.74),nB.g)*(.9+.12*lum(texture2D(tSnow,uv*.4).rgb));
  float slope=1.-n.y+(nB.r-.5)*.12; vec3 cliff=mix(mix(rock,red,smoothstep(.2,.6,b.a)),basalt*1.25,smoothstep(.2,.6,b.b)); float ck=smoothstep(.25,.42,slope);
  float sk=b.g*(1.-smoothstep(.24,.4,slope));
  vec3 c=grass*a.r+forest*a.g+sand*a.b+mud*a.a+rock*b.r+snow*b.g+basalt*b.b+redsand*b.a; c=mix(c,cliff,ck); c=mix(c,snow,sk*ck);
  float far=smoothstep(260.,900.,dist); c=mix(c,vec3(.035,.06,.02)*(.6+nB.r),far*clamp(a.g*1.3,0.,1.)*.75*(1.-ck));
  float rough=mix(.95,.8,ck); float wet=smoothstep(1.1,.1,p.y)*(1.-b.b)*step(-90.,p.y); wet=max(wet,uWet*.7*(1.-sk)); c*=mix(1.,.55,wet); rough=mix(rough,.42,wet*.8);
  if(p.y<-.2){ vec2 q=p.xz*.16; float t=uTime*.05; float w=texture2D(tNoise,q+t).r+texture2D(tNoise,q*1.3-t*1.2).g; float ca=pow(clamp(1.-abs(w-1.)*3.2,0.,1.),3.); c+=c*ca*2.4*exp(p.y*.11)*(1.-uNight); c*=mix(vec3(1.),vec3(.45,.8,.85),clamp(-p.y*.07,0.,.9)); }
  return vec4(c,rough);
}`;
export class Terrain {
  constructor(game) {
    this.game = game; this.gen = game.gen; this.scene = game.sm.scene; this.group = new THREE.Group(); this.scene.add(this.group); this.chunks = new Map(); this.queue = []; this.indices = {}; this.lastKey = '';
    const tex = (d, n) => { const t = new THREE.DataTexture(d, n, n); t.magFilter = t.minFilter = THREE.LinearFilter; t.needsUpdate = true; return t; };
    this.splatA = tex(this.gen.splatA, GN); this.splatB = tex(this.gen.splatB, GN);
    this.heightTex = new THREE.DataTexture(this.gen.height, FN, FN, THREE.RedFormat, THREE.FloatType); this.heightTex.needsUpdate = true;
    this.maskData = new Uint8Array(CHUNKS * CHUNKS * 4); this.mask = new THREE.DataTexture(this.maskData, CHUNKS, CHUNKS); this.mask.needsUpdate = true;
    this.material = this.makeMaterial(false); this.makeFar();
  }
  makeMaterial(far) {
    const T = this.game.assets.tex, m = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 1, metalness: 0 });
    m.onBeforeCompile = s => {
      Object.assign(s.uniforms, { tGrass: { value: T.grass }, tForest: { value: T.forest }, tSand: { value: T.sand }, tMud: { value: T.mud }, tRock: { value: T.rock }, tSnow: { value: T.snow }, tBoulder: { value: T.boulder }, tNoise: { value: T.noise }, tSplatA: { value: this.splatA }, tSplatB: { value: this.splatB }, uTime: U.uTime, uWet: U.uWet, uNight: U.uNight, tMask: { value: this.mask } });
      s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vWP; varying vec3 vWN;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvWP=(modelMatrix*vec4(position,1.)).xyz; vWN=normal;');
      s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\n' + GLSL_TERRAIN + (far ? 'uniform sampler2D tMask;' : ''))
        .replace('#include <map_fragment>', (far ? `if(texture2D(tMask,(vWP.xz+${HALF}.)/${WORLD}.).r>.5) discard;` : '') + 'float gd=length(vViewPosition); vec4 G=ground(vWP,normalize(vWN),gd); diffuseColor.rgb=G.rgb;')
        .replace('#include <roughnessmap_fragment>', 'float roughnessFactor=G.a;')
        .replace('#include <normal_fragment_maps>', far ? '' : 'float bh=lum(G.rgb)*1.6; float bf=1.-smoothstep(8.,60.,gd); if(bf>0.){ vec3 dpx=dFdx(-vViewPosition),dpy=dFdy(-vViewPosition); vec3 r1=cross(dpy,normal),r2n=cross(normal,dpx); float det=dot(dpx,r1); vec3 sg=sign(det)*(dFdx(bh)*r1+dFdy(bh)*r2n); normal=normalize(abs(det)*normal-sg*.09*bf); }');
    };
    m.customProgramCacheKey = () => 'terrain' + far; return m;
  }
  makeFar() {
    const n = this.game.sm.gfx.far < 1600 ? 128 : 256, st = WORLD / n, g = this.gen, pos = new Float32Array((n + 1) ** 2 * 3), nor = new Float32Array(pos.length), idx = new Uint32Array(n * n * 6); let q = 0;
    for (let j = 0; j <= n; j++) for (let i = 0; i <= n; i++) { const k = (j * (n + 1) + i) * 3, x = i * st - HALF, z = j * st - HALF; pos[k] = x; pos[k + 1] = g.heightAt(x, z) - 1.2; pos[k + 2] = z; const e = st * .7, a = g.heightAt(x - e, z) - g.heightAt(x + e, z), b = g.heightAt(x, z - e) - g.heightAt(x, z + e), l = Math.hypot(a, 2 * e, b); nor[k] = a / l; nor[k + 1] = 2 * e / l; nor[k + 2] = b / l; }
    for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) { const a = j * (n + 1) + i; idx[q++] = a; idx[q++] = a + n + 1; idx[q++] = a + 1; idx[q++] = a + 1; idx[q++] = a + n + 1; idx[q++] = a + n + 2; }
    const geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.BufferAttribute(pos, 3)); geo.setAttribute('normal', new THREE.BufferAttribute(nor, 3)); geo.setIndex(new THREE.BufferAttribute(idx, 1));
    this.far = new THREE.Mesh(geo, this.makeMaterial(true)); this.far.receiveShadow = false; this.far.frustumCulled = false; this.far.matrixAutoUpdate = false; this.group.add(this.far);
  }
  index(seg) {
    if (this.indices[seg]) return this.indices[seg]; const w = seg + 1, out = []; for (let j = 0; j < seg; j++) for (let i = 0; i < seg; i++) { const a = j * w + i; out.push(a, a + w, a + 1, a + 1, a + w, a + w + 1); }
    let base = w * w; const edge = (f, flip) => { for (let i = 0; i < seg; i++) { const a = f(i), b = f(i + 1), c = base + i, d = base + i + 1; if (flip) out.push(a, c, b, b, c, d); else out.push(a, b, c, b, d, c); } base += w; };
    edge(i => i, false); edge(i => seg * w + i, true); edge(i => i * w, true); edge(i => i * w + seg, false); return this.indices[seg] = new THREE.BufferAttribute(new Uint16Array(out), 1);
  }
  build(cx, cz, seg) {
    const w = seg + 1, st = CHUNK / seg, n = w * w + w * 4, pos = new Float32Array(n * 3), nor = new Float32Array(n * 3), F = this.gen.height, sk = Math.round(st / FS), ox = cx * CHUNK - HALF, oz = cz * CHUNK - HALF, oi = cx * 64, oj = cz * 64; let lo = 1e9, hi = -1e9;
    const H = (i, j) => F[clamp(j, 0, FN - 1) * FN + clamp(i, 0, FN - 1)];
    for (let j = 0; j < w; j++) for (let i = 0; i < w; i++) { const k = (j * w + i) * 3, gi = oi + i * sk, gj = oj + j * sk, h = H(gi, gj); pos[k] = i * st; pos[k + 1] = h; pos[k + 2] = j * st; lo = Math.min(lo, h); hi = Math.max(hi, h); const a = H(gi - 1, gj) - H(gi + 1, gj), b = H(gi, gj - 1) - H(gi, gj + 1), l = Math.hypot(a, 2 * FS, b); nor[k] = a / l; nor[k + 1] = 2 * FS / l; nor[k + 2] = b / l; }
    let q = w * w; const skirt = f => { for (let i = 0; i < w; i++, q++) { const s = f(i) * 3, d = q * 3; pos[d] = pos[s]; pos[d + 1] = pos[s + 1] - st * 1.6; pos[d + 2] = pos[s + 2]; nor[d] = nor[s]; nor[d + 1] = nor[s + 1]; nor[d + 2] = nor[s + 2]; } }; skirt(i => i); skirt(i => seg * w + i); skirt(i => i * w); skirt(i => i * w + seg);
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.BufferAttribute(nor, 3)); g.setIndex(this.index(seg)); g.boundingSphere = new THREE.Sphere(new THREE.Vector3(CHUNK / 2, (lo + hi) / 2, CHUNK / 2), Math.hypot(CHUNK * .71, (hi - lo) / 2 + 3));
    const m = new THREE.Mesh(g, this.material); m.position.set(ox, 0, oz); m.receiveShadow = true; m.matrixAutoUpdate = false; m.updateMatrix(); return m;
  }
  seg(r) { return r <= 1 ? 64 : r <= 3 ? 32 : 16; }
  // Stream chunks around the focus point. Returns when `budget` chunks have been processed.
  update(x, z, budget = 2) {
    const R = this.game.sm.gfx.chunkRadius, cx = clamp(Math.floor((x + HALF) / CHUNK), 0, CHUNKS - 1), cz = clamp(Math.floor((z + HALF) / CHUNK), 0, CHUNKS - 1), key = cx + ',' + cz + ',' + R;
    if (key !== this.lastKey) {
      this.lastKey = key; this.cx = cx; this.cz = cz; this.queue = [];
      for (const [k, c] of this.chunks) if (Math.max(Math.abs(c.cx - cx), Math.abs(c.cz - cz)) > R + 1) { this.group.remove(c.mesh); c.mesh.geometry.setIndex(null); c.mesh.geometry.dispose(); this.chunks.delete(k); this.setMask(c.cx, c.cz, 0); this.game.veg.unloadChunk(c.cx, c.cz); }
      for (let j = -R; j <= R; j++) for (let i = -R; i <= R; i++) { const a = cx + i, b = cz + j; if (a < 0 || b < 0 || a >= CHUNKS || b >= CHUNKS) continue; const r = Math.max(Math.abs(i), Math.abs(j)), s = this.seg(r), c = this.chunks.get(a + ',' + b); if (!c || c.seg !== s) this.queue.push({ cx: a, cz: b, seg: s, r: Math.hypot(i, j) }); }
      this.queue.sort((a, b) => a.r - b.r);
    }
    while (budget-- > 0 && this.queue.length) {
      const q = this.queue.shift(), k = q.cx + ',' + q.cz, old = this.chunks.get(k); if (old) { this.group.remove(old.mesh); old.mesh.geometry.setIndex(null); old.mesh.geometry.dispose(); }
      const mesh = this.build(q.cx, q.cz, q.seg); this.group.add(mesh); this.chunks.set(k, { cx: q.cx, cz: q.cz, seg: q.seg, mesh }); if (!old) { this.setMask(q.cx, q.cz, 255); this.game.veg.loadChunk(q.cx, q.cz); }
    }
  }
  setMask(cx, cz, v) { this.maskData[(cz * CHUNKS + cx) * 4] = v; this.mask.needsUpdate = true; }
  // Trample the ground to dirt (used under buildings, also removes grass blades there).
  setVisible(v) { this.group.visible = v; }
  trample(x, z, r = 2.4) { let ch = false; const g = this.gen, A = g.splatA; g.each(x, z, r, (k, px, pz) => { if (Math.hypot(px - x, pz - z) > r + .8) return; const s = A[k * 4] + A[k * 4 + 1]; if (s > 4) { A[k * 4] = A[k * 4 + 1] = 0; A[k * 4 + 3] = Math.min(255, A[k * 4 + 3] + s); ch = true; } }); if (ch) this.splatA.needsUpdate = true; }
}
