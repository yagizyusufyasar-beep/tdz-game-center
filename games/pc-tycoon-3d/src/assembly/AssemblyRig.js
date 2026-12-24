/**
 * PC TYCOON 3D — Elle Montaj Görsel Katmanı (AssemblyRig)
 *
 * Kasa-yerel koordinatlarda tıklanabilir hedef işaretleri, parça vurguları,
 * hayalet parça, montaj önizleme çerçevesi ve vida/yerleşme efektlerini çizer.
 * Rig kökü her karede seçili PCBuilder.group dönüşümüne senkronlanır; böylece
 * hangi istasyonda/kasada olursa olsun işaretler gerçek 3B parçalarla çakışır.
 */

import * as THREE from 'three';

const UNIT_BOX = new THREE.BoxGeometry(1, 1, 1);
const UNIT_EDGES = new THREE.EdgesGeometry(UNIT_BOX);
const RING_GEO = new THREE.TorusGeometry(0.03, 0.0042, 6, 22);
const SCREW_RING = new THREE.TorusGeometry(0.013, 0.0024, 6, 16);
const SCREW_BAR = new THREE.BoxGeometry(0.004, 0.026, 0.004);

const HOVER_COLOR = '#e8fbff';
const HOVER_EDGE = '#ffffff';

export class AssemblyRig {
  constructor(scene) {
    this.scene = scene;
    this.root = new THREE.Group();
    this.root.name = 'assembly-rig';
    this.root.visible = false;
    scene.add(this.root);

    this.targetsGroup = new THREE.Group();
    this.targetsGroup.name = 'rig-targets';
    this.picksGroup = new THREE.Group();
    this.picksGroup.name = 'rig-picks';
    this.fxGroup = new THREE.Group();
    this.fxGroup.name = 'rig-fx';
    this.root.add(this.targetsGroup, this.picksGroup, this.fxGroup);

    this.ghost = null;
    this.snap = null;
    this.snapMat = null;
    this.snapEdgeMat = null;

    this.targets = [];
    this.picks = [];
    this.hitMeshes = [];
    this.pickMeshes = [];
    this.pulseList = [];
    this.fx = [];
    this._hoverTarget = null;
    this._hoverPick = null;
    this._materials = [];
    this._pickMaterials = [];
    this._time = 0;
  }

  /* ---------------------------------------------------------------- */
  /* Kök senkronu                                                     */
  /* ---------------------------------------------------------------- */

  setActive(active) {
    this.root.visible = Boolean(active);
    if (!active) {
      this.clearTargets();
      this.hideGhost();
      this.hideSnap();
    }
  }

  sync(builderGroup) {
    if (!builderGroup) return;
    this.root.position.copy(builderGroup.position);
    this.root.quaternion.copy(builderGroup.quaternion);
    this.root.scale.copy(builderGroup.scale);
    this.root.updateMatrixWorld(true);
  }

  localToWorld(x, y, z, target = new THREE.Vector3()) {
    target.set(x, y, z);
    return target.applyMatrix4(this.root.matrixWorld);
  }

  worldToLocal(vec) {
    return vec.clone().applyMatrix4(this._invMatrix());
  }

  _invMatrix() {
    if (!this._inv) this._inv = new THREE.Matrix4();
    this.root.updateMatrixWorld(true);
    return this._inv.copy(this.root.matrixWorld).invert();
  }

  /* ---------------------------------------------------------------- */
  /* Hedef işaretleri                                                 */
  /* ---------------------------------------------------------------- */

  _owned(mat) {
    mat.__owned = true;
    this._materials.push(mat);
    return mat;
  }

  clearTargets() {
    this._hoverTarget = null;
    this._hoverPick = null;
    this.targets = [];
    this.picks = [];
    this.hitMeshes = [];
    this.pickMeshes = [];
    this.pulseList = [];
    this._disposeGroup(this.targetsGroup, this._materials);
    this._disposeGroup(this.picksGroup, this._pickMaterials);
    this._materials = [];
    this._pickMaterials = [];
  }

  _disposeGroup(group, list) {
    while (group.children.length > 0) group.remove(group.children[0]);
    for (const mat of list) {
      try {
        mat.dispose();
      } catch (error) {
        // yoksay
      }
    }
    list.length = 0;
  }

  /**
   * Tıklanabilir hedef işareti ekler.
   * @param {{id:string, box:{min:number[],max:number[]}, color?:string,
   *          opacity?:number, edgeOpacity?:number, pulse?:boolean,
   *          hitPad?:number, visible?:boolean, label?:string, detail?:string,
   *          kind?:string, data?:object, onActivate?:Function}} spec
   */
  addTarget(spec) {
    const { min, max } = spec.box;
    const cx = (min[0] + max[0]) / 2;
    const cy = (min[1] + max[1]) / 2;
    const cz = (min[2] + max[2]) / 2;
    const sx = Math.max(0.004, max[0] - min[0]);
    const sy = Math.max(0.004, max[1] - min[1]);
    const sz = Math.max(0.004, max[2] - min[2]);
    const color = spec.color || '#fbbf24';

    const group = new THREE.Group();
    group.position.set(cx, cy, cz);
    group.name = `rig-target-${spec.id}`;

    const mat = this._owned(
      new THREE.MeshBasicMaterial({
        color,
        transparent: true,
        opacity: spec.opacity ?? 0.24,
        depthTest: false,
        depthWrite: false,
        toneMapped: false,
      })
    );
    const fill = new THREE.Mesh(UNIT_BOX, mat);
    fill.scale.set(sx, sy, sz);
    fill.renderOrder = 60;

    const edgeMat = this._owned(
      new THREE.LineBasicMaterial({
        color,
        transparent: true,
        opacity: spec.edgeOpacity ?? 0.95,
        depthTest: false,
        depthWrite: false,
        toneMapped: false,
      })
    );
    const edges = new THREE.LineSegments(UNIT_EDGES, edgeMat);
    edges.scale.set(sx, sy, sz);
    edges.renderOrder = 61;

    const hitMat = this._owned(
      new THREE.MeshBasicMaterial({
        transparent: true,
        opacity: 0,
        depthTest: false,
        depthWrite: false,
        colorWrite: false,
      })
    );
    const pad = spec.hitPad ?? 1.55;
    // Küçük vidalarda en az ~2.2 cm tıklama alanı bırak
    const hx = Math.max(sx * pad, 0.022);
    const hy = Math.max(sy * pad, 0.022);
    const hz = Math.max(sz * pad, 0.022);
    const hit = new THREE.Mesh(UNIT_BOX, hitMat);
    hit.scale.set(hx, hy, hz);
    hit.userData.rigMarker = spec;
    hit.userData.rigRole = 'target';

    group.add(fill, edges, hit);
    const visible = spec.visible !== false;
    group.visible = visible;

    spec._group = group;
    spec._center = [cx, cy, cz];
    spec._mat = mat;
    spec._edgeMat = edgeMat;
    spec._fill = fill;
    spec._edges = edges;
    spec._baseOpacity = spec.opacity ?? 0.24;
    spec._baseEdgeOpacity = spec.edgeOpacity ?? 0.95;
    spec._pulse = Boolean(spec.pulse);

    this.targetsGroup.add(group);
    this.targets.push(spec);
    if (visible) this.hitMeshes.push(hit);
    if (visible && spec._pulse) this.pulseList.push(spec);
    return spec;
  }

  /**
   * Kasa içindeki monte parçalar için tıklama/vurgu kutusu ekler.
   * Vurgu yalnızca hover'da görünür; tıklama kutusu her zaman ışınlanabilir.
   */
  addPick(spec) {
    const { min, max } = spec.box;
    const cx = (min[0] + max[0]) / 2;
    const cy = (min[1] + max[1]) / 2;
    const cz = (min[2] + max[2]) / 2;
    const sx = Math.max(0.008, max[0] - min[0]);
    const sy = Math.max(0.008, max[1] - min[1]);
    const sz = Math.max(0.008, max[2] - min[2]);

    const group = new THREE.Group();
    group.position.set(cx, cy, cz);
    group.visible = false;
    group.name = `rig-pick-${spec.id}`;

    const mat = new THREE.MeshBasicMaterial({
      color: '#4ade80',
      transparent: true,
      opacity: 0.14,
      depthTest: false,
      depthWrite: false,
      toneMapped: false,
    });
    const edgeMat = new THREE.LineBasicMaterial({
      color: '#4ade80',
      transparent: true,
      opacity: 0.85,
      depthTest: false,
      depthWrite: false,
      toneMapped: false,
    });
    this._pickMaterials.push(mat, edgeMat);

    const fill = new THREE.Mesh(UNIT_BOX, mat);
    fill.scale.set(sx, sy, sz);
    fill.renderOrder = 55;
    const edges = new THREE.LineSegments(UNIT_EDGES, edgeMat);
    edges.scale.set(sx, sy, sz);
    edges.renderOrder = 56;
    group.add(fill, edges);

    const hitMat = new THREE.MeshBasicMaterial({
      transparent: true,
      opacity: 0,
      depthTest: false,
      depthWrite: false,
      colorWrite: false,
    });
    this._pickMaterials.push(hitMat);
    const hit = new THREE.Mesh(UNIT_BOX, hitMat);
    hit.scale.set(sx, sy, sz);
    hit.userData.rigMarker = spec;
    hit.userData.rigRole = 'pick';
    group.add(hit);

    spec._group = group;
    spec._center = [cx, cy, cz];
    spec._mat = mat;
    spec._edgeMat = edgeMat;
    spec._fill = fill;
    spec._edges = edges;

    this.picksGroup.add(group);
    this.picks.push(spec);
    this.pickMeshes.push(hit);
    return spec;
  }

  /**
   * Işın sonucu: önce hedef işaretleri (öncelik 0), sonra monte parçalar.
   * Üst üste binen küçük işaretlerde (örn. arka arkaya PCIe kapakları)
   * imlecin ekranda işaret merkezine en yakın olduğu hedef seçilir.
   */
  raycast(raycaster, { includePicks = true, pointer = null, project = null } = {}) {
    if (!this.root.visible) return null;
    const distOf = (h) => {
      if (!pointer || !project) return 0;
      const m = h.object.userData.rigMarker;
      if (!m || !m._center) return 0;
      const p = project(m._center);
      if (!p) return 0;
      return Math.hypot(p.x - pointer.x, p.y - pointer.y);
    };
    // Üst üste binen işaretlerde imlecin ekranda merkeze en yakın olduğu seçilir.
    const bestOf = (hits) => {
      if (hits.length === 0) return null;
      let best = hits[0];
      let bestDist = distOf(best);
      for (let i = 1; i < hits.length; i++) {
        const d = distOf(hits[i]);
        if (d < bestDist) {
          bestDist = d;
          best = hits[i];
        }
      }
      return { hit: best, dist: bestDist };
    };
    const pack = (entry, role) => ({
      role,
      marker: entry.hit.object.userData.rigMarker,
      point: entry.hit.point,
      distance: entry.hit.distance,
    });

    const t = bestOf(raycaster.intersectObjects(this.hitMeshes, false));
    const p = includePicks ? bestOf(raycaster.intersectObjects(this.pickMeshes, false)) : null;
    if (t && p && pointer && project) {
      // Küçük hedef işaretleri önceliklidir; ancak imleç doğrudan monte parçanın
      // üzerindeyse (işaret merkezi belirgin biçimde uzaktaysa) parça seçilir.
      return t.dist <= p.dist + 5 ? pack(t, 'target') : pack(p, 'pick');
    }
    if (t) return pack(t, 'target');
    if (p) return pack(p, 'pick');
    return null;
  }

  /** Hover görsellerini günceller (önceki hedef/parça vurgusunu sıfırlar). */
  setHover(targetSpec, pickSpec = null, pickColor = '#4ade80') {
    if (this._hoverTarget && this._hoverTarget !== targetSpec) {
      const prev = this._hoverTarget;
      prev._mat.color.set(prev.color || '#fbbf24');
      prev._mat.opacity = prev._baseOpacity;
      prev._edgeMat.color.set(prev.color || '#fbbf24');
      prev._edgeMat.opacity = prev._baseEdgeOpacity;
    }
    if (this._hoverPick && this._hoverPick !== pickSpec) {
      this._hoverPick._group.visible = false;
    }
    this._hoverTarget = null;
    this._hoverPick = null;

    if (targetSpec && targetSpec._mat) {
      targetSpec._mat.color.set(HOVER_COLOR);
      targetSpec._mat.opacity = 0.46;
      targetSpec._edgeMat.color.set(HOVER_EDGE);
      targetSpec._edgeMat.opacity = 1;
      this._hoverTarget = targetSpec;
    }
    if (pickSpec && pickSpec._group) {
      pickSpec._group.visible = true;
      pickSpec._mat.color.set(pickColor);
      pickSpec._mat.opacity = 0.14;
      pickSpec._edgeMat.color.set(pickColor);
      pickSpec._edgeMat.opacity = 0.9;
      this._hoverPick = pickSpec;
    }
  }

  /* ---------------------------------------------------------------- */
  /* Hayalet parça, snap önizleme, efektler                           */
  /* ---------------------------------------------------------------- */

  showGhost(spec, rotStep = 0) {
    this.hideGhost();
    const [sx, sy, sz] = spec.size;
    const group = new THREE.Group();
    group.name = 'assembly-ghost';

    const mat = new THREE.MeshBasicMaterial({
      color: spec.color || '#38bdf8',
      transparent: true,
      opacity: 0.55,
      depthTest: false,
      depthWrite: false,
      toneMapped: false,
    });
    const fill = new THREE.Mesh(UNIT_BOX, mat);
    fill.scale.set(sx, sy, sz);
    fill.renderOrder = 70;

    const edgeMat = new THREE.LineBasicMaterial({
      color: spec.color || '#38bdf8',
      transparent: true,
      opacity: 0.98,
      depthTest: false,
      depthWrite: false,
      toneMapped: false,
    });
    const edges = new THREE.LineSegments(UNIT_EDGES, edgeMat);
    edges.scale.set(sx, sy, sz);
    edges.renderOrder = 71;
    group.add(fill, edges);

    // Yön işareti: altın köşe pini (CPU/RAM çentik yönü)
    let pin = null;
    if (spec.notch) {
      pin = new THREE.Mesh(
        UNIT_BOX,
        new THREE.MeshBasicMaterial({ color: '#fbbf24', depthTest: false, depthWrite: false, toneMapped: false })
      );
      pin.scale.set(0.012, 0.012, 0.012);
      pin.position.set(-sx / 2 - 0.004, -sy / 2 + 0.008, -sz / 2 + 0.008);
      pin.renderOrder = 72;
      group.add(pin);
    }

    group.rotation.x = rotStep * (Math.PI / 2);
    this.root.add(group);
    this.ghost = { group, fill, edges, mat, edgeMat, pin, size: [sx, sy, sz] };
    return group;
  }

  setGhostColor(color) {
    if (!this.ghost) return;
    this.ghost.mat.color.set(color);
    this.ghost.edgeMat.color.set(color);
    this.ghost.mat.opacity = 0.55;
  }

  setGhostPosition(x, y, z) {
    if (this.ghost) this.ghost.group.position.set(x, y, z);
  }

  setGhostRotation(rotStep) {
    if (this.ghost) this.ghost.group.rotation.x = rotStep * (Math.PI / 2);
  }

  hideGhost() {
    if (!this.ghost) return;
    this.root.remove(this.ghost.group);
    this.ghost.mat.dispose();
    this.ghost.edgeMat.dispose();
    if (this.ghost.pin) this.ghost.pin.material.dispose();
    this.ghost = null;
  }

  showSnap(anchor, size, color = '#38bdf8') {
    this.hideSnap();
    const group = new THREE.Group();
    group.name = 'assembly-snap';
    group.position.set(anchor[0], anchor[1], anchor[2]);
    const mat = new THREE.MeshBasicMaterial({
      color,
      transparent: true,
      opacity: 0.08,
      depthTest: false,
      depthWrite: false,
      toneMapped: false,
    });
    const edgeMat = new THREE.LineBasicMaterial({
      color,
      transparent: true,
      opacity: 0.75,
      depthTest: false,
      depthWrite: false,
      toneMapped: false,
    });
    const box = new THREE.Mesh(UNIT_BOX, mat);
    box.scale.set(size[0] * 1.16, size[1] * 1.16, size[2] * 1.16);
    box.renderOrder = 50;
    const edges = new THREE.LineSegments(UNIT_EDGES, edgeMat);
    edges.scale.copy(box.scale);
    edges.renderOrder = 51;
    group.add(box, edges);
    this.root.add(group);
    this.snap = group;
    this.snapMat = mat;
    this.snapEdgeMat = edgeMat;
  }

  setSnapColor(color) {
    if (!this.snap) return;
    this.snapMat.color.set(color);
    this.snapEdgeMat.color.set(color);
  }

  hideSnap() {
    if (!this.snap) return;
    this.root.remove(this.snap);
    this.snapMat.dispose();
    this.snapEdgeMat.dispose();
    this.snap = null;
    this.snapMat = null;
    this.snapEdgeMat = null;
  }

  /** Parça yerleştirme halkası. */
  flashAt(localPos, color = '#4ade80') {
    const mat = new THREE.MeshBasicMaterial({
      color,
      transparent: true,
      opacity: 0.9,
      depthTest: false,
      depthWrite: false,
      toneMapped: false,
    });
    const ring = new THREE.Mesh(RING_GEO, mat);
    ring.position.set(localPos[0], localPos[1], localPos[2]);
    ring.rotation.y = Math.PI / 2;
    ring.renderOrder = 75;
    this.fxGroup.add(ring);
    this.fx.push({ type: 'ring', obj: ring, mat, age: 0, life: 0.45, color });
  }

  /** Vidalama efekti: dönen tornavida ucu + halka. */
  screwFx(localPos, color = '#7dd3fc') {
    const group = new THREE.Group();
    group.position.set(localPos[0], localPos[1], localPos[2]);
    const ringMat = new THREE.MeshBasicMaterial({
      color,
      transparent: true,
      opacity: 0.95,
      depthTest: false,
      depthWrite: false,
      toneMapped: false,
    });
    const ring = new THREE.Mesh(SCREW_RING, ringMat);
    ring.rotation.y = Math.PI / 2;
    ring.renderOrder = 76;
    const barMat = new THREE.MeshBasicMaterial({
      color: '#f8fdff',
      transparent: true,
      opacity: 0.95,
      depthTest: false,
      depthWrite: false,
      toneMapped: false,
    });
    const bar = new THREE.Mesh(SCREW_BAR, barMat);
    bar.position.x = 0.006;
    bar.renderOrder = 77;
    group.add(ring, bar);
    this.fxGroup.add(group);
    this.fx.push({ type: 'screw', obj: group, mat: ringMat, mat2: barMat, age: 0, life: 0.42, bar, color });
  }

  clearFx() {
    for (const fx of this.fx) {
      this.fxGroup.remove(fx.obj);
      fx.mat.dispose();
      if (fx.mat2) fx.mat2.dispose();
    }
    this.fx = [];
  }

  /* ---------------------------------------------------------------- */
  /* Kare güncellemesi                                                */
  /* ---------------------------------------------------------------- */

  update(dt, elapsed) {
    this._time = elapsed;
    for (const spec of this.pulseList) {
      if (!spec._group || !spec._group.visible) continue;
      const s = 1 + Math.sin(elapsed * 4.2 + (spec._phase ?? 0)) * 0.07;
      spec._group.scale.setScalar(s);
      if (!this._hoverTarget || spec !== this._hoverTarget) {
        spec._mat.opacity = spec._baseOpacity + Math.sin(elapsed * 4.2) * 0.06;
      }
    }

    for (let i = this.fx.length - 1; i >= 0; i--) {
      const fx = this.fx[i];
      fx.age += dt;
      const t = Math.min(1, fx.age / fx.life);
      if (fx.type === 'ring') {
        const s = 1 + t * 2.4;
        fx.obj.scale.setScalar(s);
        fx.mat.opacity = (1 - t) * 0.9;
      } else if (fx.type === 'screw') {
        fx.obj.rotation.x += dt * 26;
        fx.mat.opacity = (1 - t) * 0.95;
        fx.mat2.opacity = (1 - t) * 0.95;
        fx.obj.scale.setScalar(1 + Math.sin(t * Math.PI) * 0.25);
      }
      if (fx.age >= fx.life) {
        this.fxGroup.remove(fx.obj);
        fx.mat.dispose();
        if (fx.mat2) fx.mat2.dispose();
        this.fx.splice(i, 1);
      }
    }
  }

  dispose() {
    this.clearTargets();
    this.clearFx();
    this.hideGhost();
    this.hideSnap();
    if (this.root.parent) this.root.parent.remove(this.root);
  }
}
