import * as THREE from 'three';
import { WORLD, windAt } from './worldPhysics.js';

const ALL_PLANES = ['front', 'rear', 'left', 'right', 'top', 'bottom'];
export const RETURN_SPEED_MPH = 60;
export const FIXED_RETURN_SPEED_MPS = RETURN_SPEED_MPH * 0.44704; // 60 mph = 26.82 m/s

const _tmpTarget = new THREE.Vector3();
const _tmpDir = new THREE.Vector3();
const _tmpQuat = new THREE.Quaternion();
const _tmpDq = new THREE.Quaternion();
const _tmpEuler = new THREE.Euler();

/**
 * Omni-Planar 6-Plane Destructible Crash Physics & Simultaneous 60 mph Reassembly:
 *   - Subdivides all exterior panels across Car, Jet & Mecha into 6 planes (FRONT, REAR, LEFT, RIGHT, TOP, BOTTOM).
 *   - Detached parts tumble as independent 6-DOF rigid bodies with zero smoke clouds.
 *   - Auto-delay or pressing H recalls ALL detached parts at once, each flying straight at a constant
 *     60 mph (26.82 m/s) and rotating smoothly to snap back onto the moving vehicle.
 */
export class DetachablePartsSystem {
  constructor(scene, facility, { onWheelDetachedChange } = {}) {
    this.scene = scene;
    this.facility = facility;
    this.onWheelDetachedChange = onWheelDetachedChange || (() => {});
    this.parts = [];
    this.settleDelaySec = 1.8;
    this.returnSpeedMps = FIXED_RETURN_SPEED_MPS;
    this.fragilityMult = 1.15;
    this.lastStruckPlane = null;
  }

  setTuning({ fragilityMult, settleDelaySec } = {}) {
    if (typeof fragilityMult === 'number') {
      this.fragilityMult = THREE.MathUtils.clamp(fragilityMult, 0.3, 3.0);
    }
    if (typeof settleDelaySec === 'number') {
      this.settleDelaySec = THREE.MathUtils.clamp(settleDelaySec, 0.5, 10.0);
    }
  }

  registerPart(id, mesh, socketParent, {
    wheelIndex = -1,
    plane = 'front',
    form = 'all',
    thresholdDv = 7.5,
    onDetachChange = null,
    gate = null,
  } = {}) {
    this.parts.push({
      gate,
      id,
      mesh,
      socketParent,
      wheelIndex,
      plane,
      form,
      thresholdDv,
      onDetachChange,
      socketPos: mesh.position.clone(),
      socketQuat: mesh.quaternion.clone(),
      state: 'attached', // 'attached' | 'detached' | 'queued' | 'reassembling'
      worldPos: new THREE.Vector3(),
      worldQuat: new THREE.Quaternion(),
      vel: new THREE.Vector3(),
      angVel: new THREE.Vector3(),
      detachTimer: 0,
      initialDist: 1,
      lastStepSpeedMps: 0,
    });
  }

  getDetachedCount() {
    let n = 0;
    for (const p of this.parts) {
      if (p.state !== 'attached') n += 1;
    }
    return n;
  }

  getActiveReassemblingCount() {
    let n = 0;
    for (const p of this.parts) {
      if (p.state === 'reassembling') n += 1;
    }
    return n;
  }

  getTotalPartCount() {
    return this.parts.length;
  }

  getPlaneIntegritySummary() {
    const summary = {};
    for (const pl of ALL_PLANES) summary[pl] = { total: 0, detached: 0 };
    for (const p of this.parts) {
      const pl = summary[p.plane] ? p.plane : 'front';
      summary[pl].total += 1;
      if (p.state !== 'attached') summary[pl].detached += 1;
    }
    return summary;
  }

  getStatusLabel() {
    let detached = 0;
    let queued = 0;
    let homing = 0;
    for (const p of this.parts) {
      if (p.state === 'detached') detached += 1;
      else if (p.state === 'queued') queued += 1;
      else if (p.state === 'reassembling') homing += 1;
    }
    if (homing > 0 || queued > 0) {
      return `RECALL ALL @ 60 MPH (${homing + queued} FLYING)`;
    }
    if (detached > 0) {
      const tag = this.lastStruckPlane ? `${this.lastStruckPlane.toUpperCase()} · ` : '';
      return `${tag}${detached}/${this.parts.length} DETACHED (H)`;
    }
    return `INTACT (${this.parts.length}/${this.parts.length})`;
  }

  classifyImpactPlane(impactNormalWorld, carQuat, explicitPlane = null) {
    if (explicitPlane && ALL_PLANES.includes(explicitPlane)) return explicitPlane;
    if (!impactNormalWorld || !carQuat) return 'front';
    const invQ = carQuat.clone().invert();
    const localPush = impactNormalWorld.clone().applyQuaternion(invQ);
    const ax = Math.abs(localPush.x);
    const ay = Math.abs(localPush.y);
    const az = Math.abs(localPush.z);
    if (ay >= ax && ay >= az) return localPush.y > 0 ? 'bottom' : 'top';
    if (ax >= az) return localPush.x > 0 ? 'left' : 'right';
    return localPush.z > 0 ? 'front' : 'rear';
  }

  _notifyDetach(p, detached) {
    if (p.wheelIndex >= 0) this.onWheelDetachedChange(p.wheelIndex, detached);
    if (p.onDetachChange) p.onDetachChange(detached);
  }

  triggerCrashDetachment(impactDv, carPos, carVel, forceAll = false, opts = {}) {
    const {
      impactNormal = null,
      carQuat = null,
      activeForm = 'car',
      explicitPlane = null,
    } = opts || {};

    const struckPlane = this.classifyImpactPlane(impactNormal, carQuat, explicitPlane);
    this.lastStruckPlane = struckPlane;

    const effDv = impactDv * this.fragilityMult;
    const severity = forceAll ? 1.0 : THREE.MathUtils.clamp((effDv - 6.0) / 14.0, 0.32, 1.0);

    const eligible = this.parts.filter((p) => {
      if (p.state !== 'attached') return false;
      // Pieces of a kit that isn't in use (other car models, the boat when you're a car) stay put.
      if (p.gate && !p.gate.visible) return false;
      if (forceAll) return true;
      if (p.form !== 'all' && p.form !== activeForm) return false;
      return effDv >= p.thresholdDv * 0.65;
    });
    if (eligible.length === 0) return 0;

    const maxDetach = forceAll
      ? eligible.length
      : Math.max(4, Math.round(eligible.length * (0.28 + 0.72 * severity)));

    const hitDir = carVel.lengthSq() > 0.5 ? carVel.clone().normalize() : new THREE.Vector3(0, 0, -1);
    const candidates = eligible
      .map((p, idx) => {
        p.mesh.updateWorldMatrix(true, false);
        const wp = new THREE.Vector3();
        p.mesh.getWorldPosition(wp);
        const rel = wp.clone().sub(carPos);
        const planeBonus = p.plane === struckPlane ? 100.0 : 0.0;
        const formBonus = p.form === activeForm ? 12.0 : 0.0;
        const forwardScore = rel.dot(hitDir);
        return { p, score: planeBonus + formBonus + forwardScore + (idx % 3) * 0.2 };
      })
      .sort((a, b) => b.score - a.score);

    const oppositePlane = {
      front: 'rear', rear: 'front',
      left: 'right', right: 'left',
      top: 'bottom', bottom: 'top',
    }[struckPlane];

    let count = 0;
    for (let i = 0; i < candidates.length; i++) {
      if (!forceAll && count >= maxDetach) break;
      const p = candidates[i].p;
      if (!forceAll && impactDv < 34.0 && p.plane === oppositePlane) continue;
      if (!forceAll && severity < 0.78 && p.plane !== struckPlane && count >= 5) break;

      p.mesh.updateWorldMatrix(true, false);
      p.mesh.getWorldPosition(p.worldPos);
      p.mesh.getWorldQuaternion(p.worldQuat);

      p.mesh.visible = true;
      this.scene.add(p.mesh);
      p.mesh.position.copy(p.worldPos);
      p.mesh.quaternion.copy(p.worldQuat);

      const outDir = p.worldPos.clone().sub(carPos);
      if (outDir.lengthSq() < 0.05) outDir.set(i % 2 === 0 ? 1 : -1, 0.5, -1);
      outDir.normalize();
      const burst = (4.0 + severity * 9.0) * (0.72 + (i % 4) * 0.16);

      p.vel.copy(carVel).multiplyScalar(0.52)
        .addScaledVector(outDir, burst)
        .add(new THREE.Vector3(0, 2.6 + severity * 3.8 + (i % 4) * 0.5, 0));

      p.angVel.set(
        ((i * 3.7) % 7 - 3.5) * 2.4,
        ((i * 5.3) % 7 - 3.5) * 2.4,
        ((i * 2.9) % 7 - 3.5) * 2.4
      );

      p.state = 'detached';
      p.detachTimer = 0;
      this._notifyDetach(p, true);
      count += 1;
    }
    return count;
  }

  triggerPlaneImpactTest(plane, carPos, carVel, activeForm = 'car') {
    return this.triggerCrashDetachment(16.0, carPos, carVel, false, {
      explicitPlane: plane,
      activeForm,
    });
  }

  _beginReturn(p) {
    if (p.state !== 'detached' && p.state !== 'queued') return false;
    p.state = 'reassembling';
    p.socketParent.updateWorldMatrix(true, false);
    _tmpTarget.copy(p.socketPos).applyMatrix4(p.socketParent.matrixWorld);
    p.initialDist = Math.max(0.25, p.worldPos.distanceTo(_tmpTarget));
    return true;
  }

  // Recall EVERY detached part at once — all fly back together at 60 mph.
  triggerReassemblyNow() {
    for (const p of this.parts) this._beginReturn(p);
    return this.getActiveReassemblingCount();
  }

  resetAllAttached() {
    for (const p of this.parts) {
      p.socketParent.add(p.mesh);
      p.mesh.position.copy(p.socketPos);
      p.mesh.quaternion.copy(p.socketQuat);
      p.state = 'attached';
      p.detachTimer = 0;
      p.lastStepSpeedMps = 0;
      this._notifyDetach(p, false);
    }
    this.lastStruckPlane = null;
  }

  update(dt) {
    let settled = false;
    // 1. Physics tumble & ground friction for waiting ('detached' & 'queued') rigid-body parts
    for (const p of this.parts) {
      if (p.state === 'detached' || p.state === 'queued') {
        p.detachTimer += dt;
        p.vel.y -= WORLD.g * dt;
        if (WORLD.vortex) { const w = windAt(p.worldPos.x, p.worldPos.y, p.worldPos.z, _tmpDir), k = Math.min(1, dt * 1.4); p.vel.x += (w.x - p.vel.x) * k; p.vel.y += Math.max(0, w.y) * k * 0.9; p.vel.z += (w.z - p.vel.z) * k; }
        p.worldPos.addScaledVector(p.vel, dt);

        _tmpEuler.set(p.angVel.x * dt, p.angVel.y * dt, p.angVel.z * dt);
        p.worldQuat.premultiply(_tmpDq.setFromEuler(_tmpEuler)).normalize();

        const surf = this.facility.sampleSupportSurface(p.worldPos.x, p.worldPos.y + 0.6, p.worldPos.z);
        const groundY = surf.height + (p.wheelIndex >= 0 ? 0.34 : 0.14);
        if (p.worldPos.y < groundY) {
          p.worldPos.y = groundY;
          if (p.vel.y < 0) p.vel.y = -p.vel.y * (p.wheelIndex >= 0 ? 0.45 : 0.32);
          const damp = Math.exp((p.wheelIndex >= 0 ? -2.2 : -5.2) * dt);
          p.vel.x *= damp;
          p.vel.z *= damp;
          p.angVel.multiplyScalar(Math.exp((p.wheelIndex >= 0 ? -1.8 : -4.8) * dt));
        }

        p.mesh.position.copy(p.worldPos);
        p.mesh.quaternion.copy(p.worldQuat);

        if (p.state === 'detached' && p.detachTimer >= this.settleDelaySec) settled = true;
      }
    }

    // Once any part has settled, recall ALL detached parts together.
    if (settled && !this.holdReturn) this.triggerReassemblyNow();

    // 2. All returning parts fly together at 60 mph, plus however fast the vehicle itself is moving
    // (a jet at 400 kt would otherwise outrun its own panels forever) and a little more each second.
    for (const p of this.parts) {
      if (p.state !== 'reassembling') continue;
      p.socketParent.updateWorldMatrix(true, false);
      _tmpTarget.copy(p.socketPos).applyMatrix4(p.socketParent.matrixWorld);
      p.socketParent.getWorldQuaternion(_tmpQuat);
      _tmpQuat.multiply(p.socketQuat);

      p.returnT = (p.returnT || 0) + dt;
      const targetSpeed = p._lastTarget && dt > 0 ? p._lastTarget.distanceTo(_tmpTarget) / dt : 0;
      (p._lastTarget ||= new THREE.Vector3()).copy(_tmpTarget);
      const speed = this.returnSpeedMps + targetSpeed * 1.2 + 25 * p.returnT * p.returnT;
      let stepDist = speed * dt;
      if (p.returnT > 5) stepDist = Infinity; // never stall: after 5 s it simply snaps home

      _tmpDir.copy(_tmpTarget).sub(p.worldPos);
      const dist = _tmpDir.length();
      p.lastStepSpeedMps = speed;

      if (dist <= stepDist || dist < 0.05) {
        p.socketParent.add(p.mesh);
        p.mesh.position.copy(p.socketPos);
        p.mesh.quaternion.copy(p.socketQuat);
        p.state = 'attached';
        p.returnT = 0; p._lastTarget = null;
        this._notifyDetach(p, false);
      } else {
        p.worldPos.addScaledVector(_tmpDir.divideScalar(dist), stepDist);
        const rotFrac = THREE.MathUtils.clamp(stepDist / Math.max(0.25, dist), 0.12, 1.0);
        p.worldQuat.slerp(_tmpQuat, rotFrac);
        p.mesh.position.copy(p.worldPos);
        p.mesh.quaternion.copy(p.worldQuat);
      }
    }
  }
}
