// Aevum - the fog of war's soft shade, worked out once per change instead of in every pixel of the picture. Everything
// on the map used to blur the fog map itself, 25 texture reads per pixel (several times over where things overlap); the
// same blur is painted here into a small picture (SHARP texels per tile) that all materials read once.
import * as THREE from 'three';

const SHARP = 2;
const FRAG = `
uniform sampler2D uFow; uniform vec2 uSize;   // tiles, texels
void main(){
  vec2 uv = gl_FragCoord.xy / uSize.y; float s = 0.0;
  for (int k = -2; k <= 2; k++) for (int q = -2; q <= 2; q++) {
    float w = (k == 0 ? 6.0 : (k == 1 || k == -1) ? 4.0 : 1.0) * (q == 0 ? 6.0 : (q == 1 || q == -1) ? 4.0 : 1.0);
    s += w * texture2D(uFow, clamp(uv + vec2(float(k), float(q)) * 0.8 / uSize.x, 0.0, 1.0)).r;
  }
  gl_FragColor = vec4(s / 256.0, 0.0, 0.0, 1.0);
}`;

export class FowSoft {
  constructor(tex, N, uniform) {
    this.src = tex; this.N = N; this.u = uniform; this.dirty = true; this.plain = false;
    this.target = new THREE.WebGLRenderTarget(N * SHARP, N * SHARP, { depthBuffer: false, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter });
    this.mat = new THREE.ShaderMaterial({ uniforms: { uFow: { value: tex }, uSize: { value: new THREE.Vector2(N, N * SHARP) } }, vertexShader: 'void main(){ gl_Position = vec4(position.xy, 0.0, 1.0); }', fragmentShader: FRAG, depthTest: false, depthWrite: false });
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 3, -1, 0, -1, 3, 0], 3));
    const m = new THREE.Mesh(g, this.mat); m.frustumCulled = false;
    this.scene = new THREE.Scene(); this.scene.add(m); this.scene.matrixWorldAutoUpdate = false;
    this.cam = new THREE.Camera(); this.geo = g;
    uniform.value = this.target.texture;
  }
  // ask for the program that paints into this target; ready(): update() will not have to wait for it
  ask(gl) {
    const to = gl.getRenderTarget();
    gl.setRenderTarget(this.target);
    try { gl.compile(this.scene, this.cam); } finally { gl.setRenderTarget(to); }
  }
  ready(gl) { const ps = gl.properties.get(this.mat).programs; if (ps) for (const p of ps.values()) if (p.isReady && !p.isReady()) return false; return true; }
  // right before the picture is drawn; only when the fog map changed (or the graphics context came back)
  update(gl) {
    if (!this.dirty || this.plain) return;
    this.dirty = false;
    const to = gl.getRenderTarget();
    gl.setRenderTarget(this.target);
    gl.render(this.scene, this.cam);
    gl.setRenderTarget(to);
    // (a driver that cannot build even this: the fog map itself, a little less soft, instead of a black world)
    const p = gl.properties.get(this.mat).currentProgram;
    if (p && p.diagnostics && p.diagnostics.runnable === false && !gl.getContext().isContextLost()) { this.plain = true; this.u.value = this.src; }
  }
  dispose() { this.target.dispose(); this.mat.dispose(); this.geo.dispose(); }
}
