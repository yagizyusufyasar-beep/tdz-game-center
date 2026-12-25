// The foot soldiers in the workers' style and on the workers' skeleton: body from Tripo, gear from donanim.js, clips from anim/<type>.js.
// Loaded per type on first use: await loadSoldier('spearman'), then makeSoldier(color, level, 'spearman').
import * as THREE from 'three';
import { geometry, paintMaterial, FARMAT, makeFigure, rigKit } from '../isci/isci.js';
import { bodyFile, paint, bumps } from '../isci/dosya.js';
import { GEAR, gearGeometry, GEARHEAD, WORNHEAD, WORN } from './donanim.js';
const V3 = THREE.Vector3;
export const TYPES = ['spearman', 'swordsman', 'heavyinf', 'guardsman', 'bayonet', 'archer', 'longbow', 'crossbow', 'musketeer', 'rifleman', 'sharpshooter', 'healer'], RIDERS = { lightcav: 'at', cuirassier: 'at', knight: 'savasati' };
export const SOLDIERS = {};   // type -> { data, map, mat, clips, animate }
const wait = {};
export const loadSoldier = (type) => wait[type] ||= (async () => {
  const n = 'asker-' + type, [data, map, anim, nor] = await Promise.all([bodyFile(n), paint(n), import('./anim/' + type + '.js'), bumps(n)]);
  return (SOLDIERS[type] = { data, map, nor, mat: paintMaterial(map, nor), clips: anim.CLIPS, animate: anim.animate });
})().catch((err) => { delete wait[type]; throw err; });
const GEARMAT = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: .85, metalness: 0, side: THREE.DoubleSide });
GEARMAT.onBeforeCompile = (s) => { s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\n' + GEARHEAD).replace('#include <begin_vertex>', '#include <begin_vertex>\nvKind = aKind; vLoc = position;'); s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\n' + WORNHEAD).replace('#include <color_fragment>', '#include <color_fragment>\n' + WORN).replace('#include <metalnessmap_fragment>', 'roughnessFactor = mix(.88, .4, gShine); float metalnessFactor = gShine * .5;'); };
// level: 0, 1 = the full body, 2 = the middle one, 3 = the far crowd
export function makeSoldier(color, level, type) {
  const S = SOLDIERS[type], tint = color == null ? new THREE.Color(1, 1, 1) : new THREE.Color(color).lerp(new THREE.Color('#46607c'), .46).multiplyScalar(1.14);
  const { root, B, mesh } = makeFigure(geometry(['body', 'body', 'far', 'crowd'][level], tint, S.data), level > 2 ? FARMAT : S.mat), slots = {};
  // each slot is one bone of the gear: a string corner may hang on another slot than its neighbour
  const bones = GEAR[type].slots.map((n) => { const o = slots[n] = new THREE.Bone(); o.name = n; root.add(o); return o; }), g = gearGeometry(type, level > 1), n = g.attributes.position.count, si = new Uint16Array(n * 4), sw = new Float32Array(n * 4), c = g.attributes.color.array, t = g.attributes.aTeam.array;
  for (let i = 0; i < n; i++) { si[i * 4] = g.attributes.slot.array[i]; sw[i * 4] = 1; if (t[i]) { c[i * 3] *= tint.r * 1.3; c[i * 3 + 1] *= tint.g * 1.3; c[i * 3 + 2] *= tint.b * 1.3; } }
  g.setAttribute('skinIndex', new THREE.BufferAttribute(si, 4)); g.setAttribute('skinWeight', new THREE.BufferAttribute(sw, 4));
  const gear = new THREE.SkinnedMesh(g, GEARMAT); root.add(gear); gear.bind(new THREE.Skeleton(bones, bones.map(() => new THREE.Matrix4())), new THREE.Matrix4()); gear.castShadow = gear.receiveShadow = true; gear.frustumCulled = false;
  const kit = rigKit(root, B, slots), pose1 = S.animate({ ...kit, root, B, slots, THREE, V3 });
  function pose(clip, time) {
    for (const k in B) B[k].quaternion.identity(); for (const k in slots) { slots[k].visible = false; slots[k].position.set(0, 0, 0); slots[k].quaternion.identity(); slots[k].scale.setScalar(1); }
    B.hips.position.copy(B.hips.userData.rest ||= B.hips.position.clone()); kit.sync(); const C = S.clips[clip]; pose1(clip, C.once ? Math.min(time, C.T) : ((time % C.T) + C.T) % C.T);
    for (const k in slots) if (!slots[k].visible) slots[k].scale.setScalar(.0001);   // a piece the clip did not place is not drawn
  }
  return { root, B, slots, mesh, gear, kit, pose, err: kit.errs };
}
