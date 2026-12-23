import * as THREE from 'three';
import { activeRoot, vehicleBox } from './rigid.js';

/**
 * Crumpling metal. Real vertices of the car body move when it is hit or squeezed:
 *  - impact(): a crash pushes a bowl-shaped dent in along the hit direction. Depth comes from crash energy
 *    (v^2 / 2a at about 40 g of crush), with a wrinkle pattern so it looks like bent sheet metal.
 *  - plane(): anything past a moving plate is flattened onto it and spreads sideways (press, compactor, shredder).
 *  - repair(): the metal springs back to its original shape.
 * The original shape is kept once per mesh; the shared model files are never touched.
 */
const MAX = 0.75; // m, most a crash (not a crusher) can move one vertex
const _a = new THREE.Vector3(), _n = new THREE.Vector3(), _m = new THREE.Matrix4(), _s = new THREE.Vector3(), _w = new THREE.Vector3();
const wrinkle = (x, y, z) => 0.78 + 0.22 * Math.sin(x * 21 + z * 13) * Math.sin(y * 19 - z * 17) + 0.16 * Math.sin((x + y) * 47 + z * 39);

export class Dents {
  constructor(driving) { this.d = driving; this.meshes = new Map(); this.healT = 0; this.queue = []; }

  _own(mesh) {
    let e = this.meshes.get(mesh);
    if (e) return e;
    const g0 = mesh.geometry, g = g0.clone();
    if (g.attributes.position.isInterleavedBufferAttribute || !(g.attributes.position.array instanceof Float32Array)) return null;
    e = { mesh, shared: g0, geo: g, orig: g0.attributes.position.array, normal: g0.attributes.normal?.array, dirty: false };
    mesh.geometry = g; this.meshes.set(mesh, e);
    return e;
  }

  _each(fn, near = null, reach = 0) {
    const root = activeRoot(this.d); if (!root) return 0;
    root.updateMatrixWorld(true);
    let n = 0;
    root.traverseVisible((o) => {
      if (!o.isMesh || o.isInstancedMesh || !o.geometry?.attributes?.position || o.geometry.attributes.position.count > 90000) return;
      if (/^(rotor|tailRotor|tpl_|mechaEye)/.test(o.name)) return;
      if (near) {
        if (!o.geometry.boundingSphere) o.geometry.computeBoundingSphere();
        const b = o.geometry.boundingSphere; _w.copy(b.center).applyMatrix4(o.matrixWorld);
        if (_w.distanceTo(near) > reach + b.radius * o.matrixWorld.getMaxScaleOnAxis() + 0.1) return;
      }
      const e = this._own(o); if (!e) return;
      if (fn(e, o)) { n++; e.dirty = true; }
    });
    if (n) this.healing = false;
    return n;
  }

  /** Crash: normal points from the obstacle into the vehicle (world space), dv in m/s. */
  impact(dv, normal, point = null, armor = 1) {
    if (dv < 5) return;
    const d = this.d, ph = d.physics, depth = Math.min(0.62, (dv * dv) / (2 * 400)) / armor;
    if (depth < 0.02) return;
    const n = normal ? _n.copy(normal).normalize() : _n.set(0, 1, 0), q = ph.quaternion;
    let p = point;
    if (!p) { // where the obstacle touched: the face of the body box looking against the normal
      const b = vehicleBox(d), l = n.clone().applyQuaternion(q.clone().invert()).negate();
      const k = 1 / Math.max(Math.abs(l.x) / b.half.x, Math.abs(l.y) / b.half.y, Math.abs(l.z) / b.half.z, 1e-3);
      p = l.multiplyScalar(k); p.x += (Math.random() - 0.5) * b.half.x * 0.7; p.add(b.center).applyQuaternion(q).add(ph.position);
    }
    const R = 0.7 + Math.min(1.5, dv * 0.045), nn = n.clone(), pp = p.clone();
    this._each((e, o) => {
      const inv = _m.copy(o.matrixWorld).invert(), lp = _a.copy(pp).applyMatrix4(inv), sc = 1 / o.matrixWorld.getMaxScaleOnAxis();
      const ln = _s.copy(nn).transformDirection(inv), r = R * sc, r2 = r * r, dp = depth * sc, mx = MAX * sc;
      const P = e.geo.attributes.position.array, O = e.orig; let hit = false;
      for (let i = 0; i < P.length; i += 3) {
        const dx = P[i] - lp.x, dy = P[i + 1] - lp.y, dz = P[i + 2] - lp.z, q2 = dx * dx + dy * dy + dz * dz;
        if (q2 >= r2) continue;
        const f = 1 - q2 / r2, k = dp * f * f * wrinkle(O[i] / sc, O[i + 1] / sc, O[i + 2] / sc);
        let x = P[i] + ln.x * k - O[i], y = P[i + 1] + ln.y * k - O[i + 1], z = P[i + 2] + ln.z * k - O[i + 2];
        const L = Math.sqrt(x * x + y * y + z * z); if (L > mx) { const c = mx / L; x *= c; y *= c; z *= c; }
        P[i] = O[i] + x; P[i + 1] = O[i + 1] + y; P[i + 2] = O[i + 2] + z; hit = true;
      }
      return hit;
    }, pp, R);
    this._refresh();
  }

  /** Flatten everything on the far side of a plate. normal points to the free side. Returns the deepest overlap (m). */
  plane(point, normal, spread = 0.12) {
    let deepest = 0;
    const pt = point.clone(), nw = normal.clone().normalize();
    this._each((e, o) => {
      const inv = _m.copy(o.matrixWorld).invert(), lp = _a.copy(pt).applyMatrix4(inv), ln = _s.copy(nw).transformDirection(inv), S = o.matrixWorld.getMaxScaleOnAxis();
      if (!e.geo.boundingBox) e.geo.computeBoundingBox();
      const P = e.geo.attributes.position.array; let hit = false;
      for (let i = 0; i < P.length; i += 3) {
        const dist = (P[i] - lp.x) * ln.x + (P[i + 1] - lp.y) * ln.y + (P[i + 2] - lp.z) * ln.z;
        if (dist >= 0) continue;
        if (-dist * S > deepest) deepest = -dist * S;
        const k = -dist * (1 - 0.05 * wrinkle(P[i], P[i + 1], P[i + 2]));
        P[i] += ln.x * k; P[i + 1] += ln.y * k; P[i + 2] += ln.z * k;
        // squeezed metal has to go somewhere: push it outwards, away from the pressing direction
        const g = 1 + Math.min(0.02, k * spread);
        P[i] *= 1 + (g - 1) * (1 - Math.abs(ln.x)); P[i + 2] *= 1 + (g - 1) * (1 - Math.abs(ln.z)) * 0.6;
        hit = true;
      }
      return hit;
    });
    this._refresh();
    return deepest;
  }

  _refresh() {
    for (const e of this.meshes.values()) {
      if (!e.dirty) continue;
      e.dirty = false;
      e.geo.attributes.position.needsUpdate = true;
      if (e.geo.attributes.normal && e.geo.attributes.position.count < 60000) { e.geo.computeVertexNormals(); }
      e.geo.computeBoundingSphere();
    }
    this.damaged = this.meshes.size > 0;
  }

  repair() { if (this.meshes.size) { this.healing = true; this.healT = 0; } }
  clearNow() { for (const e of this.meshes.values()) { if (e.mesh.geometry === e.geo) e.mesh.geometry = e.shared; e.geo.dispose(); } this.meshes.clear(); this.healing = false; this.damaged = false; }

  update(dt) {
    if (!this.healing) return;
    this.healT += dt;
    const k = 1 - Math.exp(-dt * 7);
    if (this.healT > 0.9) return this.clearNow();
    for (const e of this.meshes.values()) {
      const P = e.geo.attributes.position.array, O = e.orig;
      for (let i = 0; i < P.length; i++) P[i] += (O[i] - P[i]) * k;
      e.geo.attributes.position.needsUpdate = true;
    }
  }
}
