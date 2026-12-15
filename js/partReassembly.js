import * as THREE from 'three';

const ALL_PLANES = ['front', 'rear', 'left', 'right', 'top', 'bottom'];

/**
 * Omni-Planar 6-Plane Destructible Crash Physics & Ring-Free Levitating Self-Reassembly System:
 *   - Subdivides all exterior panels across Car Mode, Jet Mode & Bipedal Transformer Mecha Mode
 *     into 6 explicit structural planes: FRONT, REAR, LEFT, RIGHT, TOP, and BOTTOM.
 *   - Impact normals in vehicle-local space shear off panels from the struck plane(s) cleanly as
 *     independent 6-DOF dynamic rigid bodies that bounce, tumble & scrape across multi-level terrain.
 *   - Triggers real mechanical/aerodynamic callbacks (wheel loss, Jet asymmetric wing/tail/gear loss!).
 *   - After configurable auto-reassembly delay (or immediately on H key / Joy-Con D-Left), detached parts
 *     levitate with a clean cyan-gold surface glow (ZERO circular torus rings!) and home along smooth
 *     cubic-Bezier trajectories straight back into their live sockets in Car, Jet, or Mecha form.
 */
export class DetachablePartsSystem {
  constructor(scene, facility, { onWheelDetachedChange } = {}) {
    this.scene = scene;
    this.facility = facility;
    this.onWheelDetachedChange = onWheelDetachedChange || (() => {});
    this.parts = [];
    this.settleDelaySec = 1.8;
    this.reassemblyDurationSec = 1.35;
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
    form = 'all', // 'all' | 'car' | 'jet' | 'mecha'
    thresholdDv = 7.5,
    onDetachChange = null,
  } = {}) {
    this.parts.push({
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
      state: 'attached', // 'attached' | 'detached' | 'reassembling'
      worldPos: new THREE.Vector3(),
      worldQuat: new THREE.Quaternion(),
      vel: new THREE.Vector3(),
      angVel: new THREE.Vector3(),
      detachTimer: 0,
      reassembleT: 0,
      p0: new THREE.Vector3(),
      p1: new THREE.Vector3(),
      qStart: new THREE.Quaternion(),
    });
  }

  getDetachedCount() {
    let n = 0;
    for (const p of this.parts) {
      if (p.state !== 'attached') n += 1;
    }
    return n;
  }

  getTotalPartCount() {
    return this.parts.length;
  }

  getPlaneIntegritySummary() {
    const summary = {};
    for (const pl of ALL_PLANES) {
      summary[pl] = { total: 0, detached: 0 };
    }
    for (const p of this.parts) {
      const pl = summary[p.plane] ? p.plane : 'front';
      summary[pl].total += 1;
      if (p.state !== 'attached') summary[pl].detached += 1;
    }
    return summary;
  }

  getStatusLabel() {
    let detached = 0;
    let homing = 0;
    for (const p of this.parts) {
      if (p.state === 'detached') detached += 1;
      else if (p.state === 'reassembling') homing += 1;
    }
    if (homing > 0) return `REASSEMBLING (${homing}/${this.parts.length})`;
    if (detached > 0) {
      const tag = this.lastStruckPlane ? `${this.lastStruckPlane.toUpperCase()} · ` : '';
      return `${tag}${detached}/${this.parts.length} DETACHED (H)`;
    }
    return `INTACT (${this.parts.length}/${this.parts.length})`;
  }

  /**
   * Resolves which of the 6 structural planes was struck from world impact normal + vehicle quaternion.
   * Local axes: -Z = Front, +Z = Rear, -X = Left, +X = Right, +Y = Top, -Y = Bottom.
   */
  classifyImpactPlane(impactNormalWorld, carQuat, explicitPlane = null) {
    if (explicitPlane && ALL_PLANES.includes(explicitPlane)) return explicitPlane;
    if (!impactNormalWorld || !carQuat) return 'front';
    // Surface pushes INWARD on the struck face, so outward face normal = -impactNormal
    const invQ = carQuat.clone().invert();
    const localPush = impactNormalWorld.clone().applyQuaternion(invQ);
    const ax = Math.abs(localPush.x);
    const ay = Math.abs(localPush.y);
    const az = Math.abs(localPush.z);
    if (ay >= ax && ay >= az) {
      return localPush.y > 0 ? 'bottom' : 'top';
    }
    if (ax >= az) {
      return localPush.x > 0 ? 'left' : 'right';
    }
    return localPush.z > 0 ? 'front' : 'rear';
  }

  _notifyDetach(p, detached) {
    if (p.wheelIndex >= 0) this.onWheelDetachedChange(p.wheelIndex, detached);
    if (p.onDetachChange) p.onDetachChange(detached);
  }

  /**
   * Omni-Planar Impulse Breakaway: shears panels matching the struck structural plane & active form!
   */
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

    // Filter eligible panels visible/active in current form (or all if forceAll)
    const eligible = this.parts.filter((p) => {
      if (p.state !== 'attached') return false;
      if (forceAll) return true;
      if (p.form !== 'all' && p.form !== activeForm) return false;
      return effDv >= p.thresholdDv * 0.65;
    });
    if (eligible.length === 0) return 0;

    // Plane-priority scoring: struck plane gets top priority so clipping Left Wing shears Left Plane,
    // belly slams shear Bottom Plane, rollovers shear Top Plane, nose hits shear Front Plane, etc.!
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
      // Preserve opposite-side panels on lateral/directional hits unless catastrophic (e.g. Left Wing clip shears ONLY Left Wing -> 62% integrity & asymmetric roll!)
      if (!forceAll && impactDv < 34.0 && p.plane === oppositePlane) continue;
      // On moderate impacts, keep detachment focused on the struck plane first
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
      p.reassembleT = 0;
      this._notifyDetach(p, true);
      count += 1;
    }
    return count;
  }

  /** Helper for explicit per-plane verification tests (Front/Rear/Left/Right/Top/Bottom) */
  triggerPlaneImpactTest(plane, carPos, carVel, activeForm = 'car') {
    return this.triggerCrashDetachment(16.0, carPos, carVel, false, {
      explicitPlane: plane,
      activeForm,
    });
  }

  triggerReassemblyNow() {
    let started = 0;
    for (const p of this.parts) {
      if (p.state === 'detached') {
        this._beginPartReassembly(p);
        started += 1;
      }
    }
    return started;
  }

  resetAllAttached() {
    for (const p of this.parts) {
      p.socketParent.add(p.mesh);
      p.mesh.position.copy(p.socketPos);
      p.mesh.quaternion.copy(p.socketQuat);
      p.state = 'attached';
      p.detachTimer = 0;
      p.reassembleT = 0;
      this._notifyDetach(p, false);
    }
    this.lastStruckPlane = null;
  }

  _beginPartReassembly(p) {
    p.state = 'reassembling';
    p.reassembleT = 0;
    p.p0.copy(p.worldPos);
    p.p1.copy(p.worldPos).add(new THREE.Vector3(0, 2.4 + Math.random() * 1.2, 0));
    p.qStart.copy(p.worldQuat);
  }

  update(dt) {
    for (const p of this.parts) {
      if (p.state === 'attached') continue;

      if (p.state === 'detached') {
        p.detachTimer += dt;

        p.vel.y -= 9.81 * dt;
        p.worldPos.addScaledVector(p.vel, dt);

        const dq = new THREE.Quaternion().setFromEuler(
          new THREE.Euler(p.angVel.x * dt, p.angVel.y * dt, p.angVel.z * dt)
        );
        p.worldQuat.premultiply(dq).normalize();

        // Multi-level terrain support so detached pieces bounce & rest on elevated Bridges & +56m Summit Plaza!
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

        if (p.detachTimer >= this.settleDelaySec) {
          this._beginPartReassembly(p);
        }
      } else if (p.state === 'reassembling') {
        p.reassembleT = Math.min(1.0, p.reassembleT + dt / this.reassemblyDurationSec);
        const t = p.reassembleT;
        const u = t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;

        p.socketParent.updateWorldMatrix(true, false);
        const targetPos = p.socketPos.clone().applyMatrix4(p.socketParent.matrixWorld);
        const parentQuat = new THREE.Quaternion();
        p.socketParent.getWorldQuaternion(parentQuat);
        const targetQuat = parentQuat.multiply(p.socketQuat);

        // Clean levitating cubic-Bezier homing trajectory directly back to moving Car / Jet / Mecha (ZERO circular rings!)
        const p2 = targetPos.clone().add(new THREE.Vector3(0, 1.45, 0));
        const one = 1 - u;
        const pos = new THREE.Vector3()
          .addScaledVector(p.p0, one * one * one)
          .addScaledVector(p.p1, 3 * one * one * u)
          .addScaledVector(p2, 3 * one * u * u)
          .addScaledVector(targetPos, u * u * u);

        p.worldPos.copy(pos);
        p.worldQuat.copy(p.qStart).slerp(targetQuat, u);
        p.mesh.position.copy(p.worldPos);
        p.mesh.quaternion.copy(p.worldQuat);

        if (p.reassembleT >= 1.0) {
          p.socketParent.add(p.mesh);
          p.mesh.position.copy(p.socketPos);
          p.mesh.quaternion.copy(p.socketQuat);
          p.state = 'attached';
          this._notifyDetach(p, false);
        }
      }
    }
  }
}
