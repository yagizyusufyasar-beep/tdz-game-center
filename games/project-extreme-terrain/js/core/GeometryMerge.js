// Merges many static meshes inside a Group by material to drastically reduce draw calls.
import * as THREE from 'three';

export function mergeGroupByMaterial(root, opts = {}) {
  root.updateMatrixWorld(true);
  const inv = new THREE.Matrix4().copy(root.matrixWorld).invert();
  const buckets = new Map();
  const remove = [];
  const rel = new THREE.Matrix4();
  root.traverse(obj => {
    if (!obj.isMesh || obj.isInstancedMesh || obj.isSkinnedMesh) return;
    if (Array.isArray(obj.material)) return;
    if (opts.skip && opts.skip(obj)) return;
    const mat = obj.material;
    if (mat.transparent || mat.userData?.noMerge) return;
    let g = obj.geometry;
    if (!g || !g.attributes || !g.attributes.position) return;
    rel.multiplyMatrices(inv, obj.matrixWorld);
    let ng = g.index ? g.toNonIndexed() : g.clone();
    ng.applyMatrix4(rel);
    if (!ng.attributes.normal) ng.computeVertexNormals();
    let arr = buckets.get(mat);
    if (!arr) { arr = []; buckets.set(mat, arr); }
    arr.push(ng);
    remove.push(obj);
  });
  if (!remove.length) return 0;

  let created = 0;
  for (const [mat, geos] of buckets) {
    let total = 0;
    for (const g of geos) total += g.attributes.position.count;
    const pos = new Float32Array(total * 3);
    const nor = new Float32Array(total * 3);
    const uv = new Float32Array(total * 2);
    let off = 0;
    for (const g of geos) {
      const p = g.attributes.position, n = g.attributes.normal, u = g.attributes.uv;
      const c = p.count;
      for (let i = 0; i < c; i++) {
        const i3 = (off + i) * 3, i2 = (off + i) * 2;
        pos[i3] = p.getX(i); pos[i3 + 1] = p.getY(i); pos[i3 + 2] = p.getZ(i);
        nor[i3] = n.getX(i); nor[i3 + 1] = n.getY(i); nor[i3 + 2] = n.getZ(i);
        if (u) { uv[i2] = u.getX(i); uv[i2 + 1] = u.getY(i); } else { uv[i2] = 0; uv[i2 + 1] = 0; }
      }
      off += c;
      g.dispose();
    }
    const merged = new THREE.BufferGeometry();
    merged.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    merged.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
    merged.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
    merged.computeBoundingSphere();
    merged.computeBoundingBox();
    const mesh = new THREE.Mesh(merged, mat);
    mesh.castShadow = opts.castShadow !== false;
    mesh.receiveShadow = opts.receiveShadow !== false;
    mesh.frustumCulled = true;
    root.add(mesh);
    created++;
  }
  for (const o of remove) {
    if (o.parent) o.parent.remove(o);
    // Shared geometries may still be used elsewhere — don't dispose geometry here (merged clones were disposed).
  }
  return created;
}
