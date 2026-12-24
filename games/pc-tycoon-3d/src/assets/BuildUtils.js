import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { getContactShadowTexture } from './Textures.js';

/**
 * Ortak geometri önbelleği.
 * Aynı ölçülerdeki parçalar (masa ayakları, raf tahtaları, ürün kutuları...)
 * aynı BufferGeometry örneğini paylaşır; böylece hem bellek hem draw-call yükü azalır.
 */
const geometryCache = new Map();

function cachedGeometry(key, factory) {
  let geometry = geometryCache.get(key);
  if (!geometry) {
    geometry = factory();
    geometryCache.set(key, geometry);
  }
  return geometry;
}

export function getBoxGeometry(w, h, d) {
  return cachedGeometry(`box:${w}:${h}:${d}`, () => new THREE.BoxGeometry(w, h, d));
}

export function getRoundedBoxGeometry(w, h, d, radius = 0.04, segments = 2) {
  return cachedGeometry(`rbox:${w}:${h}:${d}:${radius}:${segments}`, () => {
    const safeRadius = Math.min(radius, Math.min(w, h, d) / 2 - 0.001);
    return new RoundedBoxGeometry(w, h, d, segments, safeRadius);
  });
}

export function getCylinderGeometry(rTop, rBottom, height, segments = 8, open = false) {
  return cachedGeometry(
    `cyl:${rTop}:${rBottom}:${height}:${segments}:${open}`,
    () => new THREE.CylinderGeometry(rTop, rBottom, height, segments, 1, open)
  );
}

export function getIcoGeometry(radius, detail = 1) {
  return cachedGeometry(`ico:${radius}:${detail}`, () => new THREE.IcosahedronGeometry(radius, detail));
}

export function getConeGeometry(radius, height, segments = 8) {
  return cachedGeometry(`cone:${radius}:${height}:${segments}`, () => new THREE.ConeGeometry(radius, height, segments));
}

export function getTorusGeometry(radius, tube, radialSegments = 6, tubularSegments = 16, arc = Math.PI * 2) {
  return cachedGeometry(
    `torus:${radius}:${tube}:${radialSegments}:${tubularSegments}:${arc}`,
    () => new THREE.TorusGeometry(radius, tube, radialSegments, tubularSegments, arc)
  );
}

export function getPlaneGeometry(w, h) {
  return cachedGeometry(`plane:${w}:${h}`, () => new THREE.PlaneGeometry(w, h));
}

function applyTransform(object, position, opts = {}) {
  const { rot = [0, 0, 0], scale = [1, 1, 1], name = '' } = opts;
  object.position.set(position[0], position[1], position[2]);
  object.rotation.set(rot[0], rot[1], rot[2]);
  if (Array.isArray(scale)) {
    object.scale.set(scale[0], scale[1], scale[2]);
  } else {
    object.scale.setScalar(scale);
  }
  if (name) object.name = name;
  return object;
}

/** Düz (veya yuvarlatılmış kenarlı) kutu ekler. */
export function addBox(parent, material, size, position, opts = {}) {
  const [w, h, d] = size;
  const { rounded = 0, segments = 2, cast = true, receive = true } = opts;
  const geometry = rounded > 0
    ? getRoundedBoxGeometry(w, h, d, rounded, segments)
    : getBoxGeometry(w, h, d);
  const mesh = new THREE.Mesh(geometry, material);
  mesh.castShadow = cast;
  mesh.receiveShadow = receive;
  applyTransform(mesh, position, opts);
  parent.add(mesh);
  return mesh;
}

/** Silindir / konik silindir ekler. */
export function addCylinder(parent, material, dims, position, opts = {}) {
  const [rTop, rBottom, height] = dims;
  const { segments = 8, open = false, cast = true, receive = true } = opts;
  const mesh = new THREE.Mesh(getCylinderGeometry(rTop, rBottom, height, segments, open), material);
  mesh.castShadow = cast;
  mesh.receiveShadow = receive;
  applyTransform(mesh, position, opts);
  parent.add(mesh);
  return mesh;
}

/** Low-poly ikosahedron (küre, eklem, yaprak, taş...). */
export function addSphere(parent, material, radius, position, opts = {}) {
  const { detail = 1, cast = true, receive = true } = opts;
  const mesh = new THREE.Mesh(getIcoGeometry(radius, detail), material);
  mesh.castShadow = cast;
  mesh.receiveShadow = receive;
  applyTransform(mesh, position, opts);
  parent.add(mesh);
  return mesh;
}

export function addCone(parent, material, radius, height, position, opts = {}) {
  const { segments = 8, cast = true, receive = true } = opts;
  const mesh = new THREE.Mesh(getConeGeometry(radius, height, segments), material);
  mesh.castShadow = cast;
  mesh.receiveShadow = receive;
  applyTransform(mesh, position, opts);
  parent.add(mesh);
  return mesh;
}

export function addTorus(parent, material, dims, position, opts = {}) {
  const [radius, tube, radialSegments = 6, tubularSegments = 16, arc = Math.PI * 2] = dims;
  const { cast = true, receive = true } = opts;
  const mesh = new THREE.Mesh(getTorusGeometry(radius, tube, radialSegments, tubularSegments, arc), material);
  mesh.castShadow = cast;
  mesh.receiveShadow = receive;
  applyTransform(mesh, position, opts);
  parent.add(mesh);
  return mesh;
}

export function addPlane(parent, material, size, position, opts = {}) {
  const [w, h] = size;
  const { cast = false, receive = true } = opts;
  const mesh = new THREE.Mesh(getPlaneGeometry(w, h), material);
  mesh.castShadow = cast;
  mesh.receiveShadow = receive;
  applyTransform(mesh, position, opts);
  parent.add(mesh);
  return mesh;
}

/** Catmull-Rom eğrisi boyunca kablo / hortum üretir. */
export function addTube(parent, material, points, radius, opts = {}) {
  const { segments = 20, radialSegments = 6, cast = true, receive = true, name = '' } = opts;
  const curve = new THREE.CatmullRomCurve3(points.map((p) => new THREE.Vector3(p[0], p[1], p[2])));
  const geometry = new THREE.TubeGeometry(curve, segments, radius, radialSegments, false);
  const mesh = new THREE.Mesh(geometry, material);
  mesh.castShadow = cast;
  mesh.receiveShadow = receive;
  // TubeGeometry önbelleğe alınmaz; dinamik nesneler silinirken bu geometri serbest bırakılabilir
  mesh.userData.ownedGeometry = true;
  if (name) mesh.name = name;
  parent.add(mesh);
  return mesh;
}

/**
 * Tek bir dönen fan grubu için birleştirilmiş kanat geometrisi üretir.
 * Kanonik dönüş ekseni Z'dir: kanatlar +Y yönünde uzanır ve Z etrafında dizilir.
 * X ekseni etrafında dönen fanlarda mesh'e rotation.y = Math.PI / 2 verilir.
 */
export function getFanBladeGeometry({
  blades = 7,
  chord = 0.014,
  length = 0.036,
  thickness = 0.005,
  tilt = 0.55,
  offset = 0.012,
} = {}) {
  const key = `fanblades:${blades}:${chord}:${length}:${thickness}:${tilt}:${offset}`;
  return cachedGeometry(key, () => {
    const parts = [];
    const tiltMatrix = new THREE.Matrix4().makeRotationY(tilt);
    const placeMatrix = new THREE.Matrix4().makeTranslation(0, offset + length / 2, 0);
    for (let i = 0; i < blades; i++) {
      const geo = new THREE.BoxGeometry(chord, length, thickness).toNonIndexed();
      geo.applyMatrix4(tiltMatrix);
      geo.applyMatrix4(placeMatrix);
      geo.applyMatrix4(new THREE.Matrix4().makeRotationZ((i / blades) * Math.PI * 2));
      parts.push(geo);
    }
    const merged = mergeGeometries(parts, false);
    for (const p of parts) p.dispose();
    return merged;
  });
}

/**
 * Çok sayıda tekrar eden kutuyu InstancedMesh ile çizer.
 * items: [{ pos:[x,y,z], scale:[w,h,d], rot:[[x,y,z]] }]
 */
export function addInstancedBoxes(parent, material, items, opts = {}) {
  const { cast = true, receive = true, rounded = 0, segments = 2, name = 'instances' } = opts;
  if (!items.length) return null;

  const geometry = rounded > 0
    ? new RoundedBoxGeometry(1, 1, 1, segments, rounded)
    : new THREE.BoxGeometry(1, 1, 1);

  const mesh = new THREE.InstancedMesh(geometry, material, items.length);
  mesh.name = name;
  mesh.castShadow = cast;
  mesh.receiveShadow = receive;

  const matrix = new THREE.Matrix4();
  const position = new THREE.Vector3();
  const quaternion = new THREE.Quaternion();
  const euler = new THREE.Euler();
  const scale = new THREE.Vector3();

  items.forEach((item, index) => {
    position.set(item.pos[0], item.pos[1], item.pos[2]);
    const r = item.rot || [0, 0, 0];
    euler.set(r[0], r[1], r[2]);
    quaternion.setFromEuler(euler);
    scale.set(item.scale[0], item.scale[1], item.scale[2]);
    matrix.compose(position, quaternion, scale);
    mesh.setMatrixAt(index, matrix);
  });

  mesh.instanceMatrix.needsUpdate = true;
  mesh.computeBoundingSphere();
  parent.add(mesh);
  return mesh;
}

/** Yumuşak temas gölgesi (sahte ambient occlusion) düzlemi ekler. */
export function addBlobShadow(parent, width, depth, x, y, z, opacity = 0.45, rotationY = 0) {
  const material = new THREE.MeshBasicMaterial({
    map: getContactShadowTexture(),
    color: 0x000000,
    transparent: true,
    opacity,
    depthWrite: false,
    toneMapped: false,
  });
  const mesh = new THREE.Mesh(getPlaneGeometry(width, depth), material);
  mesh.rotation.x = -Math.PI / 2;
  mesh.rotation.z = rotationY;
  mesh.position.set(x, y, z);
  mesh.renderOrder = 1;
  parent.add(mesh);
  return mesh;
}

/** Grubu kolayca oluşturur. */
export function addGroup(parent, name = 'group', x = 0, y = 0, z = 0, rot = [0, 0, 0]) {
  const group = new THREE.Group();
  group.name = name;
  group.position.set(x, y, z);
  group.rotation.set(rot[0], rot[1], rot[2]);
  if (parent) parent.add(group);
  return group;
}

export function setShadows(object, cast = true, receive = true) {
  object.traverse((child) => {
    if (child.isMesh) {
      child.castShadow = cast;
      child.receiveShadow = receive;
    }
  });
  return object;
}

/** Deterministik rastgele sayı üreteci (sahne her açılışta aynı görünsün). */
export function createRng(seed = 1337) {
  let state = seed >>> 0;
  return function next() {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
