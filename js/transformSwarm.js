import * as THREE from 'three';

/**
 * "Pieces come out and mold into the next form" transformation effect.
 *
 * When the vehicle changes form, the outgoing shape is sampled into ~100 armour plates
 * (position, surface normal and paint colour taken from the real meshes). The real
 * vehicle hides, the plates unbolt from the surface, swirl around the vehicle and fly to
 * matching spots on the incoming shape, where they press into the surface and the new
 * form is revealed underneath. Plates live in rig space, so the effect follows the
 * vehicle even at speed.
 */
const N = 190;
const DUR = 1.3;
const HIDE_FROM = 0.03;
const REVEAL_AT = 0.82;

const _m = new THREE.Matrix4();
const _inv = new THREE.Matrix4();
const _nm = new THREE.Matrix3();
const _v = new THREE.Vector3();
const _n = new THREE.Vector3();
const _q = new THREE.Quaternion();
const _q2 = new THREE.Quaternion();
const _s = new THREE.Vector3();
const _c = new THREE.Color();
const UP = new THREE.Vector3(0, 1, 0);

const smooth = (x) => { x = Math.min(1, Math.max(0, x)); return x * x * (3 - 2 * x); };

export class TransformSwarm {
  constructor(scene) {
    this.group = new THREE.Group();
    this.group.name = 'transformSwarm';
    this.group.visible = false;
    scene.add(this.group);
    this.mat = new THREE.MeshStandardMaterial({ color: '#ffffff', metalness: 0.55, roughness: 0.32, emissive: '#38bdf8', emissiveIntensity: 0 });
    const geo = new THREE.BoxGeometry(1, 1, 1);
    // bevel-ish look: slightly pinch the top face so plates read as armour, not cubes
    const p = geo.attributes.position;
    for (let i = 0; i < p.count; i++) if (p.getY(i) > 0) { p.setX(i, p.getX(i) * 0.86); p.setZ(i, p.getZ(i) * 0.86); }
    geo.computeVertexNormals();
    this.mesh = new THREE.InstancedMesh(geo, this.mat, N);
    this.mesh.frustumCulled = false;
    this.mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    for (let i = 0; i < N; i++) this.mesh.setColorAt(i, _c.set('#ffffff'));
    this.group.add(this.mesh);
    // Energy seams: a glowing line from each plate back to where it came from while it flies.
    const lg = new THREE.BufferGeometry();
    lg.setAttribute('position', new THREE.BufferAttribute(new Float32Array(N * 6), 3));
    this.lines = new THREE.LineSegments(lg, new THREE.LineBasicMaterial({ color: '#7dd3fc', transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false }));
    this.lines.frustumCulled = false;
    this.lines.visible = false;
    this.group.add(this.lines);
    // Hologram 'blueprint' of the new form that glows in as the plates arrive.
    const HG = 700;
    const hg = new THREE.BufferGeometry();
    hg.setAttribute('position', new THREE.BufferAttribute(new Float32Array(HG * 3), 3));
    this.holo = new THREE.Points(hg, new THREE.PointsMaterial({ color: '#7dd3fc', size: 0.09, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false }));
    this.holo.frustumCulled = false;
    this.group.add(this.holo);
    this.HG = HG;
    this.t = DUR;
    this.active = false;
    this.items = [];
    this._hidden = null;
  }

  /** Sample points spread evenly over the visible surface (area-weighted triangles), in rig space. */
  sample(rig, exclude = [], count = N) {
    rig.updateMatrixWorld(true);
    _inv.copy(rig.matrixWorld).invert();
    const tris = []; // flat list: [ax,ay,az,bx,by,bz,cx,cy,cz, cumulativeArea, r,g,b]
    let total = 0;
    const A = new THREE.Vector3(), B = new THREE.Vector3(), C = new THREE.Vector3(), e1 = new THREE.Vector3(), e2 = new THREE.Vector3();
    rig.traverseVisible((o) => {
      if (!o.isMesh || o.isInstancedMesh || exclude.includes(o)) return;
      for (let a = o.parent; a && a !== rig; a = a.parent) if (exclude.includes(a)) return;
      const mat = Array.isArray(o.material) ? o.material[0] : o.material;
      if (!mat || (mat.transparent && mat.opacity < 0.55) || mat.blending === THREE.AdditiveBlending) return;
      const pos = o.geometry?.attributes?.position;
      if (!pos || pos.count < 3) return;
      _m.multiplyMatrices(_inv, o.matrixWorld);
      const idx = o.geometry.index;
      const nt = idx ? idx.count / 3 : pos.count / 3;
      const step = Math.max(1, Math.floor(nt / 1500)); // cap work on dense meshes
      const col = mat.color || new THREE.Color('#94a3b8');
      for (let t = 0; t < nt; t += step) {
        const i0 = idx ? idx.getX(t * 3) : t * 3, i1 = idx ? idx.getX(t * 3 + 1) : t * 3 + 1, i2 = idx ? idx.getX(t * 3 + 2) : t * 3 + 2;
        A.fromBufferAttribute(pos, i0).applyMatrix4(_m);
        B.fromBufferAttribute(pos, i1).applyMatrix4(_m);
        C.fromBufferAttribute(pos, i2).applyMatrix4(_m);
        const area = e1.subVectors(B, A).cross(e2.subVectors(C, A)).length() * 0.5 * step;
        if (!(area > 1e-6)) continue;
        total += area;
        tris.push(A.x, A.y, A.z, B.x, B.y, B.z, C.x, C.y, C.z, total, col.r, col.g, col.b);
      }
    });
    const out = [];
    const T = tris.length / 13;
    if (!T) return out;
    for (let i = 0; i < count; i++) {
      // stratified pick so points spread evenly
      const target = ((i + Math.random()) / count) * total;
      let lo = 0, hi = T - 1;
      while (lo < hi) { const mid = (lo + hi) >> 1; if (tris[mid * 13 + 9] < target) lo = mid + 1; else hi = mid; }
      const o = lo * 13;
      let u = Math.random(), v = Math.random();
      if (u + v > 1) { u = 1 - u; v = 1 - v; }
      A.set(tris[o], tris[o + 1], tris[o + 2]); B.set(tris[o + 3], tris[o + 4], tris[o + 5]); C.set(tris[o + 6], tris[o + 7], tris[o + 8]);
      const p = new THREE.Vector3().copy(A).addScaledVector(e1.subVectors(B, A), u).addScaledVector(e2.subVectors(C, A), v);
      const n = new THREE.Vector3().crossVectors(e1.subVectors(B, A), e2.subVectors(C, A)).normalize();
      // make normals point away from the vehicle's centre line so plates lift outward
      if (n.dot(_v.set(p.x, p.y - 0.3, p.z)) < 0) n.negate();
      out.push({ p, n, color: new THREE.Color(tris[o + 10], tris[o + 11], tris[o + 12]) });
    }
    // shuffle so pairing by sort key is not biased by traversal order
    for (let i = out.length - 1; i > 0; i--) { const j = (Math.random() * (i + 1)) | 0; [out[i], out[j]] = [out[j], out[i]]; }
    return out;
  }

  /** Begin the swarm from `src` samples to `dst` samples. */
  start(src, dst, color = '#38bdf8', holo = null) {
    if (!src.length || !dst.length) return;
    const hp = this.holo.geometry.attributes.position;
    const pts = holo && holo.length ? holo : dst;
    for (let i = 0; i < this.HG; i++) { const q = pts[i % pts.length].p; hp.setXYZ(i, q.x, q.y, q.z); }
    hp.needsUpdate = true;
    this.holo.material.color.set(color);
    // Pair plates so each one travels to the nearest-ish free spot on the new shape (sorted by height, then side).
    const key = (s) => s.p.y * 3 + s.p.z * 0.4 + Math.atan2(s.p.x, s.p.z) * 0.15;
    const A = [...src].sort((a, b) => key(a) - key(b));
    const B = [...dst].sort((a, b) => key(a) - key(b));
    this.items = [];
    for (let i = 0; i < N; i++) {
      const a = A[i % A.length], b = B[i % B.length];
      const q0 = new THREE.Quaternion().setFromUnitVectors(UP, a.n).multiply(_q.setFromAxisAngle(UP, Math.random() * Math.PI));
      const q1 = new THREE.Quaternion().setFromUnitVectors(UP, b.n).multiply(_q.setFromAxisAngle(UP, Math.random() * Math.PI));
      const swirl = (Math.random() < 0.5 ? -1 : 1) * (0.25 + Math.random() * 0.55);
      this.items.push({
        a, b, q0, q1, swirl,
        // front-to-back wave so the change reads as one sweep across the vehicle
        delay: Math.random() * 0.05 + Math.min(0.15, Math.max(0, (a.p.z + 3) * 0.025)),
        lift: 0.12 + Math.random() * 0.22,
        arc: 0.25 + Math.random() * 0.7,
        spinAxis: new THREE.Vector3(Math.random() - 0.5, Math.random() - 0.5, Math.random() - 0.5).normalize(),
        spin: (1.5 + Math.random() * 3) * (Math.random() < 0.5 ? -1 : 1),
        size: new THREE.Vector3(0.14 + Math.random() * 0.2, 0.03 + Math.random() * 0.025, 0.12 + Math.random() * 0.18),
      });
      this.mesh.setColorAt(i, a.color);
    }
    this.mesh.instanceColor.needsUpdate = true;
    this.mat.emissive.set(color);
    this.lines.material.color.set(color);
    this.t = 0;
    this.active = true;
    this.group.visible = true;
  }

  /** Advance. Hides the real vehicle (children of rig except `keep`) while the plates are in the air. */
  update(dt, rig, keep = []) {
    if (!this.active) { this._restore(); return; }
    this.t += dt;
    const t = this.t;
    this.group.position.copy(rig.position);
    this.group.quaternion.copy(rig.quaternion);

    // Hide / reveal the real vehicle.
    if (t >= HIDE_FROM && t < REVEAL_AT) {
      if (!this._hidden) { this._hidden = new Map(); for (const c of rig.children) if (!keep.includes(c)) this._hidden.set(c, c.visible); }
      for (const c of this._hidden.keys()) c.visible = false;
    } else if (t >= REVEAL_AT) this._restore();

    const lp = this.lines.geometry.attributes.position;
    const mid = new THREE.Vector3(), p0 = new THREE.Vector3(), p1 = new THREE.Vector3(), pos = new THREE.Vector3();
    for (let i = 0; i < this.items.length; i++) {
      const it = this.items[i];
      const u = Math.min(1, Math.max(0, (t - it.delay) / 0.85));
      // beats: unbolt 0-0.18, fly 0.18-0.62, press in 0.62-0.85, then melt into the surface
      const eOut = smooth(u / 0.18), eFly = smooth((u - 0.18) / 0.44), eIn = smooth((u - 0.62) / 0.23);
      p0.copy(it.a.p).addScaledVector(it.a.n, it.lift * eOut);
      p1.copy(it.b.p).addScaledVector(it.b.n, it.lift * (1 - eIn));
      // arc: lift up and swirl around the vertical axis through the vehicle
      mid.lerpVectors(p0, p1, 0.5);
      mid.y += it.arc;
      const ang = it.swirl * Math.sin(Math.PI * eFly);
      const ca = Math.cos(ang), sa = Math.sin(ang);
      const mx = mid.x * ca - mid.z * sa, mz = mid.x * sa + mid.z * ca;
      mid.x = mx * 1.12; mid.z = mz;
      const f = eFly, g = 1 - f;
      pos.set(
        g * g * p0.x + 2 * g * f * mid.x + f * f * p1.x,
        g * g * p0.y + 2 * g * f * mid.y + f * f * p1.y,
        g * g * p0.z + 2 * g * f * mid.z + f * f * p1.z);
      _q.slerpQuaternions(it.q0, it.q1, eFly);
      _q2.setFromAxisAngle(it.spinAxis, it.spin * Math.sin(Math.PI * eFly));
      _q.multiply(_q2);
      const shrink = 1 - smooth((u - 0.84) / 0.16);
      const grow = 1 + 0.25 * Math.sin(Math.PI * eFly);
      _s.copy(it.size).multiplyScalar(grow * shrink + 1e-4);
      _m.compose(pos, _q, _s);
      this.mesh.setMatrixAt(i, _m);
      // colour shifts from the old paint to the new one mid-flight
      _c.copy(it.a.color).lerp(it.b.color, eFly);
      this.mesh.setColorAt(i, _c);
      lp.setXYZ(i * 2, pos.x, pos.y, pos.z);
      lp.setXYZ(i * 2 + 1, it.b.p.x, it.b.p.y, it.b.p.z);
    }
    this.mesh.instanceMatrix.needsUpdate = true;
    this.mesh.instanceColor.needsUpdate = true;
    lp.needsUpdate = true;
    const k = t / DUR;
    this.mat.emissiveIntensity = 0.04 + 0.12 * Math.sin(Math.PI * Math.min(1, k)) ** 2 + (t > REVEAL_AT - 0.06 && t < REVEAL_AT + 0.08 ? 0.8 : 0);
    this.lines.material.opacity = 0;
    this.holo.material.opacity = 0.9 * smooth((k - 0.22) / 0.25) * (1 - smooth((k - 0.66) / 0.14));
    this.holo.scale.setScalar(1 + 0.04 * Math.sin(t * 40) * (1 - smooth((k - 0.5) / 0.2)));
    if (t >= DUR) { this.active = false; this.group.visible = false; this._restore(); }
  }

  _restore() {
    if (!this._hidden) return;
    for (const [c, v] of this._hidden) c.visible = v;
    this._hidden = null;
  }

  get running() { return this.active; }
}
