import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

/**
 * Statik sahnelerde aynı malzemeyi + gölge ayarlarını paylaşan yüzlerce küçük
 * mesh'i tek bir BufferGeometry'de birleştirir. Bu, özellikle gölge geçişinde
 * draw-call sayısını ciddi biçimde düşürür.
 *
 * Kullanım:
 *   batchStaticMeshes(group, { skipMaterials, skipMesh, minBucketSize });
 *
 * - Transparent / depthWrite=false malzemeler (cam, gölge lekeleri, tabela katmanları)
 *   otomatik olarak atlanır.
 * - InstancedMesh, SkinnedMesh ve ShaderMaterial'lı mesh'ler atlanır.
 * - userData.noBatch = true işaretli grupların altındaki hiçbir mesh'e dokunulmaz
 *   (ör. dönen fan grupları, menteşeli cam panel).
 */
export function batchStaticMeshes(root, options = {}) {
  const { skipMaterials = null, skipMesh = null, minBucketSize = 1 } = options;

  root.updateMatrixWorld(true);
  const inverseRoot = new THREE.Matrix4().copy(root.matrixWorld).invert();
  const relativeMatrix = new THREE.Matrix4();
  const buckets = new Map();

  root.traverse((object) => {
    if (!object.isMesh || object.isInstancedMesh || object.isSkinnedMesh) return;
    if (object.userData.noBatch === true) return;
    if (hasNoBatchAncestor(object, root)) return;

    const material = object.material;
    if (Array.isArray(material) || !material) return;
    if (material.transparent || material.depthWrite === false) return;
    if (material.isShaderMaterial) return;
    if (skipMaterials && skipMaterials.has(material)) return;
    if (typeof skipMesh === 'function' && skipMesh(object)) return;

    const key = `${material.uuid}|${object.castShadow ? 1 : 0}|${object.receiveShadow ? 1 : 0}`;
    let bucket = buckets.get(key);
    if (!bucket) {
      bucket = {
        material,
        castShadow: object.castShadow,
        receiveShadow: object.receiveShadow,
        geometries: [],
        sources: [],
      };
      buckets.set(key, bucket);
    }

    // Orijinal (önbelleklenmiş) geometriye dokunmadan root uzayına kopyala
    const geometry = object.geometry.index ? object.geometry.toNonIndexed() : object.geometry.clone();
    relativeMatrix.multiplyMatrices(inverseRoot, object.matrixWorld);
    geometry.applyMatrix4(relativeMatrix);

    // mergeGeometries için ortak öznitelik kümesi: position, normal, uv
    for (const attrName of Object.keys(geometry.attributes)) {
      if (attrName !== 'position' && attrName !== 'normal' && attrName !== 'uv') {
        geometry.deleteAttribute(attrName);
      }
    }
    if (!geometry.getAttribute('normal')) geometry.computeVertexNormals();
    if (!geometry.getAttribute('uv')) {
      const count = geometry.getAttribute('position').count;
      geometry.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(count * 2), 2));
    }
    geometry.morphAttributes = {};
    geometry.clearGroups();

    bucket.geometries.push(geometry);
    bucket.sources.push(object);
  });

  let mergedCount = 0;
  let removedCount = 0;

  for (const bucket of buckets.values()) {
    if (bucket.geometries.length < minBucketSize) {
      for (const geometry of bucket.geometries) geometry.dispose();
      continue;
    }

    const mergedGeometry = mergeGeometries(bucket.geometries, false);
    for (const geometry of bucket.geometries) geometry.dispose();
    if (!mergedGeometry) continue; // birleştirilemediyse kaynak mesh'ler yerinde kalır

    mergedGeometry.computeBoundingSphere();
    mergedGeometry.computeBoundingBox();

    const mergedMesh = new THREE.Mesh(mergedGeometry, bucket.material);
    mergedMesh.name = `static-batch-${mergedCount}-${bucket.material.name || bucket.material.uuid.slice(0, 6)}`;
    mergedMesh.castShadow = bucket.castShadow;
    mergedMesh.receiveShadow = bucket.receiveShadow;
    mergedMesh.matrixAutoUpdate = false;
    mergedMesh.updateMatrix();
    mergedMesh.userData.isStaticBatch = true;
    root.add(mergedMesh);
    mergedCount += 1;

    for (const mesh of bucket.sources) {
      if (mesh.parent) mesh.parent.remove(mesh);
      if (mesh.userData.ownedGeometry && mesh.geometry) mesh.geometry.dispose();
      removedCount += 1;
    }
  }

  return { mergedCount, removedCount };
}

function hasNoBatchAncestor(object, root) {
  let parent = object.parent;
  while (parent && parent !== root.parent) {
    if (parent.userData && parent.userData.noBatch === true) return true;
    if (parent === root) break;
    parent = parent.parent;
  }
  return false;
}
