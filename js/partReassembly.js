import * as THREE from 'three';

/**
 * Mystical Detachable Crash Physics & Magnetic Self-Reassembly System:
 *   - Manages 11 detachable exterior body components (Hood, Front Bumper, Rear Bumper,
 *     Left Door, Right Door, Trunk Lid, Spoiler, and 4 Hubcaps) — ZERO crushing or destruction.
 *   - On high-impulse impact (dv >= J_crash / m), parts physically detach into world space as
 *     independent dynamic rigid bodies with true momentum, tumbling spin, bounce & ground friction.
 *   - After a 1.5s post-impact settle delay (or immediately on H key / Joy-Con button), a cyan-gold
 *     energy shimmer outlines each detached part, levitates it off the ground, and guides it along
 *     a live cubic-Bezier homing trajectory directly back onto the moving or stationary car chassis,
 *     aligning 1:1 with its factory socket and locking back with a crisp energy pulse.
 */
export class DetachablePartsSystem {
  constructor(scene, facility) {
    this.scene = scene;
    this.facility = facility;
    this.parts = [];
    this.pulseLights = [];
    this.settleDelaySec = 1.5;
    this.reassemblyDurationSec = 1.35;

    this._shimmerGeo = new THREE.TorusGeometry(0.45, 0.025, 8, 24);
    this._shimmerMat = new THREE.MeshBasicMaterial({
      color: '#38bdf8',
      transparent: true,
      opacity: 0.85,
    });
    this._goldMat = new THREE.MeshBasicMaterial({
      color: '#fbbf24',
      transparent: true,
      opacity: 0.78,
    });
  }

  registerPart(id, mesh, socketParent) {
    const auraGroup = new THREE.Group();
    const rCyan = new THREE.Mesh(this._shimmerGeo, this._shimmerMat.clone());
    const rGold = new THREE.Mesh(this._shimmerGeo, this._goldMat.clone());
    rGold.rotation.x = Math.PI / 2;
    rGold.scale.setScalar(1.12);
    auraGroup.add(rCyan, rGold);
    auraGroup.visible = false;
    mesh.add(auraGroup);

    this.parts.push({
      id,
      mesh,
      socketParent,
      socketPos: mesh.position.clone(),
      socketQuat: mesh.quaternion.clone(),
      auraGroup,
      rCyan,
      rGold,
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
      lockPulse: 0,
    });
  }

  getDetachedCount() {
    let n = 0;
    for (const p of this.parts) {
      if (p.state !== 'attached') n += 1;
    }
    return n;
  }

  getStatusLabel() {
    let detached = 0;
    let homing = 0;
    for (const p of this.parts) {
      if (p.state === 'detached') detached += 1;
      else if (p.state === 'reassembling') homing += 1;
    }
    if (homing > 0) return `REASSEMBLING (${homing} PARTS)`;
    if (detached > 0) return `${detached} PARTS DETACHED (H: RECALL)`;
    return 'INTACT';
  }

  /**
   * Detaches exterior body parts dynamically when impact dv exceeds crash threshold.
   */
  triggerCrashDetachment(impactDv, carPos, carVel, forceAll = false) {
    const severity = forceAll ? 1.0 : THREE.MathUtils.clamp((impactDv - 8.5) / 14.0, 0.35, 1.0);
    const maxDetach = forceAll ? this.parts.length : Math.max(4, Math.round(this.parts.length * severity));
    let count = 0;

    for (let i = 0; i < this.parts.length; i++) {
      const p = this.parts[i];
      if (p.state !== 'attached') continue;
      if (!forceAll && count >= maxDetach) break;

      // Capture exact world transform before reparenting from chassis to scene
      p.mesh.updateWorldMatrix(true, false);
      p.mesh.getWorldPosition(p.worldPos);
      p.mesh.getWorldQuaternion(p.worldQuat);

      this.scene.add(p.mesh);
      p.mesh.position.copy(p.worldPos);
      p.mesh.quaternion.copy(p.worldQuat);

      // Realistic outward burst + upward pop + inherited vehicle momentum
      const outDir = p.worldPos.clone().sub(carPos);
      if (outDir.lengthSq() < 0.05) outDir.set((i % 2 === 0 ? 1 : -1), 0.5, -1);
      outDir.normalize();
      const burst = (4.5 + severity * 8.0) * (0.75 + (i % 3) * 0.22);

      p.vel.copy(carVel).multiplyScalar(0.55)
        .addScaledVector(outDir, burst)
        .add(new THREE.Vector3(0, 3.2 + severity * 3.8 + (i % 4) * 0.6, 0));

      p.angVel.set(
        ((i * 3.7) % 7 - 3.5) * 2.2,
        ((i * 5.3) % 7 - 3.5) * 2.4,
        ((i * 2.9) % 7 - 3.5) * 2.2
      );

      p.state = 'detached';
      p.detachTimer = 0;
      p.reassembleT = 0;
      p.auraGroup.visible = false;
      count += 1;
    }
    return count;
  }

  /** Immediately starts mystical cyan-gold levitating reassembly for all detached parts (H key / Joy-Con) */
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

  /** Instant hard reattach on full spawn reset */
  resetAllAttached() {
    for (const p of this.parts) {
      p.socketParent.add(p.mesh);
      p.mesh.position.copy(p.socketPos);
      p.mesh.quaternion.copy(p.socketQuat);
      p.state = 'attached';
      p.detachTimer = 0;
      p.reassembleT = 0;
      p.lockPulse = 0;
      p.auraGroup.visible = false;
    }
  }

  _beginPartReassembly(p) {
    p.state = 'reassembling';
    p.reassembleT = 0;
    p.p0.copy(p.worldPos);
    // Levitation control point P1 lifts smoothly 2.4m upward off the ground, defying gravity!
    p.p1.copy(p.worldPos).add(new THREE.Vector3(0, 2.4 + Math.random() * 1.2, 0));
    p.qStart.copy(p.worldQuat);
    p.auraGroup.visible = true;
  }

  update(dt) {
    const now = performance.now() * 0.006;

    for (const p of this.parts) {
      if (p.state === 'attached') {
        if (p.lockPulse > 0) {
          p.lockPulse = Math.max(0, p.lockPulse - dt * 3.2);
          p.auraGroup.visible = p.lockPulse > 0.02;
          const sc = 1.0 + (1.0 - p.lockPulse) * 0.65;
          p.auraGroup.scale.setScalar(sc);
          p.rCyan.material.opacity = p.lockPulse * 0.9;
          p.rGold.material.opacity = p.lockPulse * 0.85;
        }
        continue;
      }

      if (p.state === 'detached') {
        p.detachTimer += dt;

        // Dynamic free-body gravity, ground bounce & sliding Coulomb friction
        p.vel.y -= 9.81 * dt;
        p.worldPos.addScaledVector(p.vel, dt);

        const dq = new THREE.Quaternion().setFromEuler(
          new THREE.Euler(p.angVel.x * dt, p.angVel.y * dt, p.angVel.z * dt)
        );
        p.worldQuat.premultiply(dq).normalize();

        const groundY = this.facility.sampleSurface(p.worldPos.x, p.worldPos.z).height + 0.14;
        if (p.worldPos.y < groundY) {
          p.worldPos.y = groundY;
          if (p.vel.y < 0) p.vel.y = -p.vel.y * 0.34;
          const damp = Math.exp(-5.2 * dt);
          p.vel.x *= damp;
          p.vel.z *= damp;
          p.angVel.multiplyScalar(Math.exp(-4.8 * dt));
        }

        p.mesh.position.copy(p.worldPos);
        p.mesh.quaternion.copy(p.worldQuat);

        // Automatic mystical levitation after 1.5s post-impact settle delay!
        if (p.detachTimer >= this.settleDelaySec) {
          this._beginPartReassembly(p);
        }
      } else if (p.state === 'reassembling') {
        p.reassembleT = Math.min(1.0, p.reassembleT + dt / this.reassemblyDurationSec);
        // Smooth ease-in-out quintic progress
        const t = p.reassembleT;
        const u = t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;

        // Live target socket world transform on moving or stationary car chassis!
        p.socketParent.updateWorldMatrix(true, false);
        const targetPos = p.socketPos.clone().applyMatrix4(p.socketParent.matrixWorld);
        const parentQuat = new THREE.Quaternion();
        p.socketParent.getWorldQuaternion(parentQuat);
        const targetQuat = parentQuat.multiply(p.socketQuat);

        // Dynamic cubic-Bezier homing curve: P0 -> P1 (levitate) -> P2 (hover above socket) -> P3 (live socket)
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

        // Swirling cyan-gold mystical energy shimmer rings
        p.auraGroup.visible = true;
        p.auraGroup.scale.setScalar(1.0 + 0.14 * Math.sin(now * 2.5));
        p.rCyan.rotation.z = now * 1.8;
        p.rGold.rotation.y = -now * 2.1;
        p.rCyan.material.opacity = 0.85;
        p.rGold.material.opacity = 0.80;

        if (p.reassembleT >= 1.0) {
          // Lock cleanly back onto factory chassis socket with a crisp magnetic energy pulse!
          p.socketParent.add(p.mesh);
          p.mesh.position.copy(p.socketPos);
          p.mesh.quaternion.copy(p.socketQuat);
          p.state = 'attached';
          p.lockPulse = 1.0;
        }
      }
    }
  }
}
