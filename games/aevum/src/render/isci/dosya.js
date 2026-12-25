// The files of the unit bodies (assets/units): from the CDN, or from the host when the CDN cannot give one. Nothing here
// waits at the top of a module: the game starts with its simple bodies and the sculpted ones take over as they arrive.
import * as THREE from 'three';
import { assetUrls, cdnFailed } from '../../cdn.js';

async function first(rel, get) {
  const urls = assetUrls('units/' + rel);
  for (const [i, u] of urls.entries()) { try { return await get(u); } catch (err) { if (i === urls.length - 1) throw err; cdnFailed(); } }
}
function body(rel, kind) { return first(rel, async (u) => { const r = await fetch(u); if (!r.ok) throw new Error(r.status + ' ' + u); return r[kind](); }); }
// { bones, groups, bin }
export async function bodyFile(name) { const [j, bin] = await Promise.all([body(name + '.json', 'json'), body(name + '.bin', 'arrayBuffer')]); return { ...j, bin }; }

// phones and small machines get the pictures at half size: a quarter of the graphics memory, no difference on their screens
const SMALL = (() => { try { return (matchMedia('(pointer: coarse)').matches && Math.min(screen.width, screen.height) < 900) || navigator.deviceMemory <= 4; } catch { return false; } })();
const OPT = { premultiplyAlpha: 'none', colorSpaceConversion: 'none' };   // (alpha is the dye mask: the colours below it must stay as they are)
// The pictures are unpacked beside the game (createImageBitmap), so handing one to the graphics card takes a moment and not a
// frame. A browser that would darken the colours below the mask all the same takes the plain way (one pixel is tried out)
const PIXEL = 'UklGRh4AAABXRUJQVlA4TBEAAAAvAAAAEAdQsiJXpoCBiOh/AAA=';
let sure = null;
async function tryPixel() {
  if (typeof createImageBitmap !== 'function') return false; if (navigator.userAgentData) return true;
  try {
    const im = await createImageBitmap(new Blob([Uint8Array.from(atob(PIXEL), (c) => c.charCodeAt(0))], { type: 'image/webp' }), OPT), gl = document.createElement('canvas').getContext('webgl2'), px = new Uint8Array(4);
    gl.bindTexture(gl.TEXTURE_2D, gl.createTexture()); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, im); const all = gl.getParameter(gl.TEXTURE_BINDING_2D);
    gl.bindFramebuffer(gl.FRAMEBUFFER, gl.createFramebuffer()); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, all, 0); gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px);
    gl.getExtension('WEBGL_lose_context')?.loseContext(); return Math.abs(px[0] - 200) < 4 && Math.abs(px[1] - 100) < 4 && Math.abs(px[3] - 128) < 4;
  } catch { return false; }
}
async function unpack(u) {
  const r = await fetch(u); if (!r.ok) throw new Error(r.status + ' ' + u);
  const blob = await r.blob(), full = await createImageBitmap(blob, OPT); if (!SMALL) return full;
  const im = await createImageBitmap(blob, { ...OPT, resizeWidth: full.width >> 1, resizeHeight: full.height >> 1, resizeQuality: 'high' }); full.close(); return im;
}
// once a picture is on the graphics card its unpacked copy is let go (4 MB each); repaint() brings them back for a new context
const ours = new Map(), letGo = (t) => { if (t.image && t.image.close) { t.image.close(); t.image = null; } };
export function repaint() { for (const [t, rel] of ours) if (!t.image) first(rel, unpack).then((im) => { t.image = im; t.needsUpdate = true; }).catch((err) => console.warn('[units] picture', rel, err && err.message)); }
async function picture(name, more) {
  const rel = name + '.webp'; let t;
  if (await (sure ||= tryPixel())) { t = new THREE.Texture(await first(rel, unpack)); t.needsUpdate = true; t.onUpdate = letGo; ours.set(t, rel); }
  else t = await first(rel, (u) => new THREE.TextureLoader().loadAsync(u));
  return Object.assign(t, { flipY: false, anisotropy: 4 }, more);
}
export async function paint(name) { return picture(name, { colorSpace: THREE.SRGBColorSpace }); }
export async function bumps(name) { return picture(name + '-n').catch(() => null); }   // no such file: a plain painted body

// a long piece of work (a generator) done in small bites between the frames
export async function slowly(work) {
  for (;;) { const t = performance.now(); let r; do { r = work.next(); if (r.done) return r.value; } while (performance.now() - t < 5); await new Promise((go) => setTimeout(go, 12)); }
}
