import * as THREE from 'three';

/**
 * Full-Vehicle Detachable Crash Physics & Clean Levitating Self-Reassembly System:
 *   - Every exterior component of the car is individually detachable on collisions:
 *     all 4 complete wheels, all 4 windows (windshield, rear, left, right), roof, left & right doors,
 *     hood, front/rear bumpers, grille, trunk lid, spoiler, side mirrors, side skirts, headlights & taillights.
 *   - Detached wheels physically disable that wheel's tire/suspension contact until reattached!
 *   - After a 1.5s settle delay (or immediately on H key / Joy-Con D-Left), detached pieces cleanly levitate
 *     and follow a smooth cubic-Bezier homing trajectory back onto the moving or stationary chassis—with
 *     ZERO circular rings or clutter around returning pieces.
 */
export class DetachablePartsSystem {
  constructor(scene, facility, { onWheelDetachedChange } = {}) {
    this.scene = scene;
    this.facility = facility;
    this.onWheelDetachedChange = onWheelDetachedChange || (() => {});
    this.parts = [];
    this.settleDelaySec = 1.5;
    this.reassemblyDurationSec = 1.35;
  }

  registerPart(id, mesh, socketParent, { wheelIndex = -1 } = {}) {
    this.parts.push({
      id,
      mesh,
      socketParent,
      wheelIndex,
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

  getStatusLabel() {
    let detached = 0;
    let homing = 0;
    for (const p of this.parts) {
      if (p.state === 'detached') detached += 1;
      else if (p.state === 'reassembling') homing += 1;
    }
    if (homing > 0) return `REASSEMBLING (${homing}/${this.parts.length})`;
    if (detached > 0) return `${detached}/${this.parts.length} DETACHED (H: RECALL)`;
    return `INTACT (${this.parts.length}/${this.parts.length})`;
  }

  /**
   * Detaches exterior body parts (including doors, windows, roof & wheels!) proportional to impact impulse.
   */
  triggerCrashDetachment(impactDv, carPos, carVel, forceAll = false) {
    const severity = forceAll ? 1.0 : THREE.MathUtils.clamp((impactDv - 7.0) / 14.0, 0.38, 1.0);
    const maxDetach = forceAll ? this.parts.length : Math.max(6, Math.round(this.parts.length * severity));
    let count = 0;

    // Shuffle detachment priority slightly by impact velocity direction so front hits blow hood/windshield/front wheels first
    const hitDir = carVel.lengthSq() > 0.5 ? carVel.clone().normalize() : new THREE.Vector3(0, 0, -1);
    const candidates = this.parts
      .filter((p) => p.state === 'attached')
      .map((p, idx) => {
        p.mesh.updateWorldMatrix(true, false);
        const wp = new THREE.Vector3();
        p.mesh.getWorldPosition(wp);
        const rel = wp.clone().sub(carPos);
        const forwardScore = rel.dot(hitDir);
        return { p, score: forwardScore + (idx % 3) * 0.25 };
      })
      .sort((a, b) => b.score - a.score);

    for (let i = 0; i < candidates.length; i++) {
      if (!forceAll && count >= maxDetach) break;
      const p = candidates[i].p;

      p.mesh.updateWorldMatrix(true, false);
      p.mesh.getWorldPosition(p.worldPos);
      p.mesh.getWorldQuaternion(p.worldQuat);

      // Ensure part is visible even if detached while in Cockpit view
      p.mesh.visible = true;
      this.scene.add(p.mesh);
      p.mesh.position.copy(p.worldPos);
      p.mesh.quaternion.copy(p.worldQuat);

      const outDir = p.worldPos.clone().sub(carPos);
      if (outDir.lengthSq() < 0.05) outDir.set(i % 2 === 0 ? 1 : -1, 0.5, -1);
      outDir.normalize();
      const burst = (4.2 + severity * 8.5) * (0.72 + (i % 4) * 0.18);

      p.vel.copy(carVel).multiplyScalar(0.52)
        .addScaledVector(outDir, burst)
        .add(new THREE.Vector3(0, 2.8 + severity * 3.8 + (i % 4) * 0.55, 0));

      p.angVel.set(
        ((i * 3.7) % 7 - 3.5) * 2.4,
        ((i * 5.3) % 7 - 3.5) * 2.4,
        ((i * 2.9) % 7 - 3.5) * 2.4
      );

      p.state = 'detached';
      p.detachTimer = 0;
      p.reassembleT = 0;
      if (p.wheelIndex >= 0) {
        this.onWheelDetachedChange(p.wheelIndex, true);
      }
      count += 1;
    }
    return count;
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
      if (p.wheelIndex >= 0) {
        this.onWheelDetachedChange(p.wheelIndex, false);
      }
    }
  }

  _beginPartReassembly(p) {
    p.state = 'reassembling';
    p.reassembleT = 0;
    p.p0.copy(p.worldPos);
    p.p1.copy(p.worldPos).add(new THREE.Vector3(0, 2.2 + Math.random() * 1.1, 0));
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

        const groundY = this.facility.sampleSurface(p.worldPos.x, p.worldPos.z).height + (p.wheelIndex >= 0 ? 0.34 : 0.14);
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

        // Clean levitating cubic-Bezier homing trajectory directly back to moving chassis (ZERO circular rings!)
        const p2 = targetPos.clone().add(new THREE.Vector3(0, 1.35, 0));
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
          if (p.wheelIndex >= 0) {
            this.onWheelDetachedChange(p.wheelIndex, false);
          }
        }
      }
    }
  }
}
