// Aevum - shader programs made ready before they are first needed.
// (owner 2026-12-22: the first look around a map, the first building site or arrow stopped the picture for 0.1-0.4 s)
// Such a freeze is the browser waiting for the graphics driver to finish a program the moment something new is drawn.
// Each view module names what a match brings later than its first frame (samples: a tiny mesh with the real material);
// here every sample's program is asked for in quiet frames, without waiting, and once it is ready it is drawn into one
// pixel that the frame's own picture covers right after. Nothing on screen changes.
// Programs are also kept: three throws one away with the last material using it, so every building site after a pause
// (and every match) built the same ones again.
import * as THREE from 'three';

const START = 1500;     // ms after the first frame (the menu's own first seconds stay free)
const SLOW = 30;        // ms: a frame this long is not a quiet one ...
const PATIENCE = 400;   // ... but after this long one sample goes on all the same
const LEAST = 300;      // ms between asking and drawing (a browser that cannot say when a program is ready gets this long)
const GIVE_UP = 8000;   // ms a program may take before it is drawn, ready or not

const SHADOW_SIDE = { [THREE.FrontSide]: THREE.BackSide, [THREE.BackSide]: THREE.FrontSide, [THREE.DoubleSide]: THREE.DoubleSide };
// the depth material three's shadow pass uses for this object (WebGLShadowMap.getDepthMaterial): the same program
function depthOf(o) {
  const m = o.material, d = o.customDepthMaterial ? o.customDepthMaterial.clone() : new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking });
  if (o.customDepthMaterial) { d.onBeforeCompile = o.customDepthMaterial.onBeforeCompile; d.customProgramCacheKey = o.customDepthMaterial.customProgramCacheKey; }
  d.side = m.shadowSide != null ? m.shadowSide : SHADOW_SIDE[m.side];
  d.map = m.map; d.alphaMap = m.alphaMap; d.alphaTest = m.alphaTest;
  if (m.clipShadows && m.clippingPlanes) { d.clipShadows = true; d.clippingPlanes = m.clippingPlanes; }
  return d;
}

export class Warmer {
  // samples(R): the meshes to make ready, asked for again after a lost context or a change of quality
  constructor(samples) {
    this.samples = samples; this.scene = null; this.q = []; this.of = null; this.low = null; this.full = false; this.at = 0; this.last = 0; this.did = 0;
    this.kept = new WeakSet(); this.n = 0; this.tail = null; this.done = 0;
  }

  // built-in materials' programs stay for good: few kinds, found again by their key. (Not those of ShaderMaterials: three
  // numbers their sources anew once the last user is gone, so a kept one would never be found again.)
  keep(r) {
    const ps = r.info.programs; if (!ps || (ps.length === this.n && ps[ps.length - 1] === this.tail)) return;
    this.n = ps.length; this.tail = ps[ps.length - 1];
    for (const p of ps) if (!this.kept.has(p) && p.type !== 'ShaderMaterial' && p.type !== 'RawShaderMaterial') { this.kept.add(p); p.usedTimes++; }
  }

  // samples of something that joined later (before the first filling they are found through samples())
  add(list) { if (this.full) this._take(list); }
  _take(list) {
    for (const o of list) {
      o.frustumCulled = false; if (o.isInstancedMesh) o.setMatrixAt(0, new THREE.Matrix4());
      this.q.push({ o, m: o.material, depth: false, asked: 0 });
      if (o.castShadow && !this.low) this.q.push({ o, m: depthOf(o), depth: true, asked: 0 });
    }
  }
  _fill(R) {
    this.q = [];
    this._take(this.samples(R));
    if (!this.scene) {
      this.scene = new THREE.Scene(); this.none = new THREE.Scene(); this.cam = new THREE.OrthographicCamera(-1, 1, 1, -1, -10, 10);
      this.sun = new THREE.DirectionalLight(0xffffff, 1);
      this.scene.add(new THREE.HemisphereLight(0xffffff, 0x444444, 1), this.sun, this.sun.target);
      this.rt = new THREE.WebGLRenderTarget(4, 4); this.vp = new THREE.Vector4();
    }
  }

  // once per drawn frame, right before the frame's own picture
  step(R) {
    const r = R.renderer, now = performance.now(), ft = now - this.last; this.last = now;
    this.keep(r);
    // (three makes a new `properties` for a new context, also when the browser gives the old canvas one)
    const low = R.quality === 'low';
    if (this.of !== r.properties || this.low !== low) { this.of = r.properties; this.low = low; this.at = now + START; this.q = []; this.full = false; return; }
    if (now < this.at) return;
    if (!this.full) { this.full = true; this._fill(R); return; }
    if (!this.q.length || (ft > SLOW && now - this.did < PATIENCE)) return;
    // first ask for all of them, one a frame: the driver builds them side by side; then draw each once it is ready
    const j = this.q.find((x) => !x.asked) || this.q.find((x) => now - x.asked > GIVE_UP || (now - x.asked > LEAST && this._ready(r, x)));
    if (!j) return;
    this.did = now;
    try { if (!j.asked) { j.asked = now; this._ask(R, r, j); } else { this.q.splice(this.q.indexOf(j), 1); this.done++; this._draw(R, r, j); } }
    catch (err) { const i = this.q.indexOf(j); if (i >= 0) this.q.splice(i, 1); console.warn('[warm]', err); }
    this.keep(r);
  }

  _ready(r, j) {
    const ps = r.properties.get(j.m).programs; if (!ps) return true;
    for (const p of ps.values()) if (p.isReady && !p.isReady()) return false;
    return true;
  }
  // sets the renderer up as the sample's own pass would, runs f, and puts everything back
  _as(R, r, s, f) {
    const { o, m, depth } = s, was = o.material, target = r.getRenderTarget(), sh = r.shadowMap, auto = sh.autoUpdate, need = sh.needsUpdate, clear = r.autoClear;
    o.material = m; sh.autoUpdate = sh.needsUpdate = false; r.autoClear = false; r.getViewport(this.vp);
    if (depth) r.setRenderTarget(this.rt); else r.setViewport(0, 0, 1, 1);
    // the same lights and haze as the game's scene (none for a shadow): the same program
    this.scene.fog = depth ? null : R.scene.fog; this.sun.castShadow = R.sun.castShadow;
    try { f(o, m); }
    finally { o.material = was; r.setRenderTarget(target); r.setViewport(this.vp); sh.autoUpdate = auto; sh.needsUpdate = need; r.autoClear = clear; }
  }
  _ask(R, r, s) {
    this._as(R, r, s, (o, m) => {
      const clip = m.clippingPlanes; let planes = null;
      // compile() takes the number of clipping planes from the last thing drawn: an empty picture sets it
      if (clip && clip.length) { planes = r.clippingPlanes; r.clippingPlanes = clip; r.render(this.none, this.cam); }
      try { r.compile(o, this.cam, this.scene); } finally { if (planes) { r.clippingPlanes = planes; r.render(this.none, this.cam); } }
    });
  }
  _draw(R, r, s) {
    this._as(R, r, s, (o) => { this.scene.add(o); try { r.render(this.scene, this.cam); } finally { this.scene.remove(o); } });
  }
}
