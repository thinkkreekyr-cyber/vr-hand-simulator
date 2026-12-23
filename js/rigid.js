import * as THREE from 'three';

/**
 * Contact maths between the player's vehicle (a rigid box with real mass and inertia) and other moving
 * things: balls, wrecking balls, hammers, other cars. Impulses follow J = -(1+e) v_rel / (1/m1 + 1/m2 + angular terms).
 */
const _l = new THREE.Vector3(), _p = new THREE.Vector3(), _n = new THREE.Vector3(), _r = new THREE.Vector3(), _v = new THREE.Vector3(), _c = new THREE.Vector3(), _q = new THREE.Quaternion(), _t = new THREE.Vector3();

/** Half extents and centre of the vehicle's current shape, in its own frame (measured once per model). */
const boxes = new Map();
export function vehicleBox(d) {
  const root = activeRoot(d);
  const key = `${d.form}|${d.form === 'jet' ? d.jetModel : d.boatMode ? 'b' + d.boatVariant : d.carModel}`;
  if (boxes.has(key)) return boxes.get(key);
  if (d.form === 'mecha') { const b = { half: new THREE.Vector3(1.5, 2.6, 1.2), center: new THREE.Vector3(0, 1.2, 0) }; boxes.set(key, b); return b; }
  if (!root || (d.transformT ?? 1) < 1) return { half: new THREE.Vector3(1, 0.7, 2.2), center: new THREE.Vector3(0, 0.1, 0) };
  d.carRig.updateMatrixWorld(true);
  const inv = d.carRig.matrixWorld.clone().invert(), bb = new THREE.Box3(), b1 = new THREE.Box3(), m = new THREE.Matrix4();
  root.traverseVisible((o) => { if (!o.isMesh || !o.geometry?.attributes?.position) return; if (!o.geometry.boundingBox) o.geometry.computeBoundingBox(); b1.copy(o.geometry.boundingBox).applyMatrix4(m.multiplyMatrices(inv, o.matrixWorld)); bb.union(b1); });
  if (bb.isEmpty()) return { half: new THREE.Vector3(1, 0.7, 2.2), center: new THREE.Vector3(0, 0.1, 0) };
  if (d.form === 'car' && !d.boatMode) { bb.min.y = Math.min(bb.min.y, -0.5); }
  const b = { half: bb.getSize(new THREE.Vector3()).multiplyScalar(0.5), center: bb.getCenter(new THREE.Vector3()) };
  if (d.form === 'jet') { b.half.x *= 0.45; b.half.y *= 0.6; } // wings are thin; use the fuselage and inner wing
  boxes.set(key, b); return b;
}

/** The object that holds the visible body of the current form. */
export function activeRoot(d) {
  if (d.form === 'mecha') return d.mechaGroup;
  if (d.form === 'jet') return d.air?.[d.jetModel || 'fighter']?.group || d.jetGroup;
  if (d.boatMode) return d.boatKit?.group || d.carBodyPivot;
  return d.kits?.[{ gt: 'gt', truck: 'truck', semi: 'semi', supercar: 'hyper' }[d.carModel]] || d.carBodyPivot;
}

/**
 * Sphere against the vehicle. s = { pos, vel, mass, r } (mass Infinity = driven by a motor).
 * Returns { dv, point, normal } (normal points from the sphere into the vehicle) or null.
 */
export function collideSphere(d, s, { e = 0.35, mu = 0.35, record = true } = {}) {
  const ph = d.physics, box = vehicleBox(d);
  _q.copy(ph.quaternion).invert();
  _l.copy(s.pos).sub(ph.position);
  if (_l.lengthSq() > (box.half.length() + box.center.length() + s.r) ** 2) return null;
  _l.applyQuaternion(_q).sub(box.center);
  _c.set(THREE.MathUtils.clamp(_l.x, -box.half.x, box.half.x), THREE.MathUtils.clamp(_l.y, -box.half.y, box.half.y), THREE.MathUtils.clamp(_l.z, -box.half.z, box.half.z));
  const inside = _c.distanceToSquared(_l) < 1e-8;
  let pen;
  if (inside) { // centre inside the body: push out through the nearest face
    const ax = box.half.x - Math.abs(_l.x), ay = box.half.y - Math.abs(_l.y), az = box.half.z - Math.abs(_l.z), m = Math.min(ax, ay, az);
    _n.set(m === ax ? -Math.sign(_l.x || 1) : 0, m === ay && m !== ax ? -Math.sign(_l.y || 1) : 0, m === az && m !== ax && m !== ay ? -Math.sign(_l.z || 1) : 0);
    pen = m + s.r;
  } else { _n.copy(_c).sub(_l); const dist = _n.length(); if (dist > s.r) return null; _n.divideScalar(dist); pen = s.r - dist; }
  _p.copy(_c).add(box.center).applyQuaternion(ph.quaternion).add(ph.position);
  _n.applyQuaternion(ph.quaternion);
  const im1 = 1 / ph.mass, im2 = s.mass === Infinity ? 0 : 1 / s.mass;
  // separate
  const share = im1 / (im1 + im2);
  ph.position.addScaledVector(_n, pen * share);
  if (im2) s.pos.addScaledVector(_n, -pen * (1 - share));
  _r.copy(_p).sub(ph.position);
  _v.copy(ph.angularVelocity).cross(_r).add(ph.velocity).sub(s.vel);
  const vn = _v.dot(_n);
  if (vn >= 0) return { dv: 0, point: _p, normal: _n };
  const I = ph.inertiaLocal, rxn = _c.clone().add(box.center).cross(_n.clone().applyQuaternion(_q));
  const ang = d.form === 'car' ? rxn.x * rxn.x / I.x + rxn.y * rxn.y / I.y + rxn.z * rxn.z / I.z : 0;
  const J = -(1 + e) * vn / (im1 + im2 + ang);
  applyImpulse(ph, _n, J, _r, d.form === 'car');
  if (im2) s.vel.addScaledVector(_n, -J * im2);
  _t.copy(_v).addScaledVector(_n, -vn); const vt = _t.length();
  if (vt > 0.05) { _t.divideScalar(-vt); const Jt = Math.min(mu * J, vt / (im1 + im2)); applyImpulse(ph, _t, Jt, _r, d.form === 'car'); if (im2) s.vel.addScaledVector(_t, -Jt * im2); if (s.spin) s.spin.addScaledVector(_l.copy(_n).cross(_t), Jt * im2 / s.r); }
  const dv = J * im1;
  if (record && dv > 4) ph._recordCrashImpact(dv, _n, null);
  return { dv, point: _p, normal: _n };
}

export function applyImpulse(ph, dir, J, r, spin = true) {
  ph.velocity.addScaledVector(dir, J / ph.mass);
  if (!spin) return;
  const q = ph.quaternion.clone().invert(), t = new THREE.Vector3().copy(r).cross(new THREE.Vector3().copy(dir).multiplyScalar(J)).applyQuaternion(q);
  t.set(t.x / ph.inertiaLocal.x, t.y / ph.inertiaLocal.y, t.z / ph.inertiaLocal.z).applyQuaternion(ph.quaternion);
  ph.angularVelocity.add(t); if (ph.angularVelocity.length() > 14) ph.angularVelocity.setLength(14);
}
