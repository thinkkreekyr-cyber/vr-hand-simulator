import * as THREE from 'three';
import { FACILITY_HALF_SIZE } from './testFacility.js';

/**
 * Strictly Newtonian 6-DOF Four-Wheeled Rigid-Body Vehicle Physics Engine (120 Hz):
 *   - Crisp, defined dry-road cornering (high lateral bite, AWD 35/65 traction — not slippery!)
 *   - Real multi-point chassis roof/side-to-ground Coulomb sliding friction when flipped (slides to a stop!)
 *   - Zero auto-flip: stays upside-down until player triggers Flip Upright button (`flipUpright()`)
 *   - 100% solid 360° vertical Loop-de-Loop containment (inner deck + guardrails + exterior shell)
 *   - Controllable Transmission: Drive (Auto 1–5), Reverse (R), Neutral (N), and Manual Shift (M1–M5)
 */
export class VehiclePhysics {
  constructor(facility) {
    this.facility = facility;

    // Rigid body mass & principal inertia (Three.js Y-Up: X=Pitch, Y=Yaw, Z=Roll)
    this.mass = 1480.0;
    this.invMass = 1.0 / this.mass;
    this.inertiaLocal = new THREE.Vector3(2450.0, 2680.0, 560.0);
    this.invInertiaLocal = new THREE.Vector3(
      1.0 / this.inertiaLocal.x,
      1.0 / this.inertiaLocal.y,
      1.0 / this.inertiaLocal.z
    );

    // Chassis & suspension geometry
    this.wheelbase = 2.72;
    this.trackWidth = 1.64;
    this.Lf = 1.3056;
    this.Lr = 1.4144;
    this.halfW = this.trackWidth * 0.5;
    this.mountY = 0.12;
    this.restLen = 0.44;
    this.maxTravel = 0.24;
    this.wheelRadius = 0.34;
    this.wheelInertia = 1.15;

    // Suspension & anti-roll bars (crisp, planted cornering with readable weight transfer)
    this.kFront = 36000.0;
    this.kRear = 33000.0;
    this.bComp = 3150.0;
    this.bReb = 4200.0;
    this.kArbFront = 14500.0;
    this.kArbRear = 12000.0;
    this.kBumpstop = 460000.0;

    // Spec dry-road friction: μ_lateral ≈ 1.15–1.30, μ_longitudinal ≈ 1.10 (scaled by surface μ_surf!)
    this.muLongBase = 1.10;
    this.muLatBase = 1.24;
    this.loadSens = 0.065;
    this.nominalLoad = (this.mass * 9.81) * 0.25;
    this.Bx = 11.8; this.Cx = 1.55; this.Ex = 0.30;
    this.By = 13.4; this.Cy = 1.44; this.Ey = 0.14;

    // 5-speed transmission + selectable P / R / N / D / M drive mode
    this.gearRatios = [-3.1, 0, 3.35, 2.22, 1.54, 1.12, 0.86];
    this.finalDrive = 3.55;
    this.driveMode = 'D'; // 'P' | 'R' | 'N' | 'D' (Auto 1-5) | 'M' (Manual 1-5)
    this.gearIndex = 2;
    this.engineRpm = 900;

    // 8 rigid chassis body collision corners (4 roof corners + 4 bumper corners) for realistic flipped friction!
    this.bodyCorners = [
      new THREE.Vector3(-0.76,  0.94, -1.05), // Roof FL
      new THREE.Vector3( 0.76,  0.94, -1.05), // Roof FR
      new THREE.Vector3(-0.76,  0.94,  1.25), // Roof RL
      new THREE.Vector3( 0.76,  0.94,  1.25), // Roof RR
      new THREE.Vector3(-0.88, -0.14, -2.08), // Bumper FL
      new THREE.Vector3( 0.88, -0.14, -2.08), // Bumper FR
      new THREE.Vector3(-0.88, -0.14,  2.14), // Bumper RL
      new THREE.Vector3( 0.88, -0.14,  2.14), // Bumper RR
    ];

    // Rigid chassis state
    this.position = new THREE.Vector3();
    this.quaternion = new THREE.Quaternion();
    this.velocity = new THREE.Vector3();
    this.angularVelocity = new THREE.Vector3();

    // Per-wheel runtime state [FL, FR, RL, RR] — AWD 35% Front / 65% Rear sport split!
    this.wheels = [
      { id: 'FL', isFront: true,  driveSplit: 0.175, localMount: new THREE.Vector3(-this.halfW, this.mountY, -this.Lf), k: this.kFront },
      { id: 'FR', isFront: true,  driveSplit: 0.175, localMount: new THREE.Vector3( this.halfW, this.mountY, -this.Lf), k: this.kFront },
      { id: 'RL', isFront: false, driveSplit: 0.325, localMount: new THREE.Vector3(-this.halfW, this.mountY,  this.Lr), k: this.kRear },
      { id: 'RR', isFront: false, driveSplit: 0.325, localMount: new THREE.Vector3( this.halfW, this.mountY,  this.Lr), k: this.kRear },
    ].map((w) => ({
      ...w,
      steerRad: 0,
      omega: 0,
      spinAngle: 0,
      compression: 0.105,
      prevCompression: 0.105,
      normalLoad: 0,
      grounded: true,
      slipRatio: 0,
      slipAngleDeg: 0,
      contactPoint: new THREE.Vector3(),
      hubLocalY: this.mountY - (this.restLen - 0.105),
      muSurf: 1.38,
      crr: 0.015,
    }));

    // Telemetry
    this.speedMps = 0;
    this.forwardSpeedMps = 0;
    this.currentZone = 'STUNT EXPRESSWAY';
    this.currentMu = 1.52;
    this.onLoop = false;
    this.isFlipped = false;
    this.airborneCount = 0;
    this.wallHitTimer = 0;

    this._matRot = new THREE.Matrix3();
    this._matRotT = new THREE.Matrix3();
    this._invIWorld = new THREE.Matrix3();
    this._IWorld = new THREE.Matrix3();
    this._forceNet = new THREE.Vector3();
    this._torqueNet = new THREE.Vector3();

    this.reset();
  }

  reset(x = 0, z = 160, yawRad = 0) {
    const surf = this.facility.sampleSurface(x, z);
    this.position.set(x, surf.height + 0.55, z);
    this.quaternion.setFromEuler(new THREE.Euler(0, yawRad, 0, 'YXZ'));
    this.velocity.set(0, 0, 0);
    this.angularVelocity.set(0, 0, 0);
    this.driveMode = 'D';
    this.gearIndex = 2;
    this.engineRpm = 900;
    this.speedMps = 0;
    this.forwardSpeedMps = 0;
    this.onLoop = false;
    this.isFlipped = false;
    this.wallHitTimer = 0;

    for (const w of this.wheels) {
      w.steerRad = 0;
      w.omega = 0;
      w.compression = 0.105;
      w.prevCompression = 0.105;
      w.normalLoad = this.nominalLoad;
      w.grounded = true;
      w.hubLocalY = this.mountY - (this.restLen - 0.105);
    }
  }

  /** Rights the car upright at its current location with ZERO linear & angular velocity! */
  flipUpright() {
    const fwd = new THREE.Vector3(0, 0, -1).applyQuaternion(this.quaternion);
    const yaw = Math.atan2(-fwd.x, -fwd.z);
    const surf = this.facility.sampleSurface(this.position.x, this.position.z);
    this.position.y = Math.max(this.position.y + 0.5, surf.height + 0.72);
    this.quaternion.setFromEuler(new THREE.Euler(0, yaw, 0, 'YXZ'));
    this.velocity.set(0, 0, 0);
    this.angularVelocity.set(0, 0, 0);
    for (const w of this.wheels) w.omega = 0;
    this.isFlipped = false;
  }

  setDriveMode(mode) {
    if (mode === 'P') {
      this.driveMode = 'P';
      this.gearIndex = 1;
    } else if (mode === 'R') {
      this.driveMode = 'R';
      this.gearIndex = 0;
    } else if (mode === 'N') {
      this.driveMode = 'N';
      this.gearIndex = 1;
    } else if (mode === 'D') {
      this.driveMode = 'D';
      if (this.gearIndex < 2) this.gearIndex = 2;
    } else if (mode === 'M') {
      this.driveMode = 'M';
      if (this.gearIndex < 2) this.gearIndex = 2;
    }
  }

  toggleDriveReverse() {
    this.setDriveMode(this.driveMode === 'R' ? 'D' : 'R');
  }

  shiftGear(delta) {
    this.driveMode = 'M';
    this.gearIndex = THREE.MathUtils.clamp(this.gearIndex + delta, 0, 6);
    if (this.gearIndex === 0) this.driveMode = 'R';
    else if (this.gearIndex === 1) this.driveMode = 'N';
  }

  getGearLabel() {
    if (this.driveMode === 'P') return 'P';
    if (this.driveMode === 'N' || this.gearIndex === 1) return 'N';
    if (this.driveMode === 'R' || this.gearIndex === 0) return 'R';
    return `${this.driveMode === 'M' ? 'M' : 'D'}${this.gearIndex - 1}`;
  }

  _engineTorqueCurve(rpm) {
    const r = THREE.MathUtils.clamp(rpm, 850, 7600);
    const norm = (r - 850) / (7600 - 850);
    const bell = Math.sin(norm * Math.PI * 0.85 + 0.30);
    return 390 + 320 * Math.max(0, bell);
  }

  _updateTransmission(throttle, brake) {
    if (this.driveMode === 'P' || this.driveMode === 'N') {
      this.gearIndex = 1;
      return;
    }
    if (this.driveMode === 'R') {
      this.gearIndex = 0;
      return;
    }
    if (this.driveMode === 'M') {
      return; // Stay in manually selected gear!
    }
    // Automatic Drive ('D'): shifts 1..5 cleanly; holding brake while stopped engages Reverse convenience
    const fwd = this.forwardSpeedMps;
    if (brake > 0.15 && fwd < 0.5 && throttle < 0.05) {
      this.gearIndex = 0;
    } else if (throttle > 0.05 && this.gearIndex === 0 && fwd > -0.6) {
      this.gearIndex = 2;
    } else if (this.gearIndex >= 2) {
      const wheelAvgOmega = Math.abs((this.wheels[2].omega + this.wheels[3].omega) * 0.5);
      const ratio = this.gearRatios[this.gearIndex] * this.finalDrive;
      const estRpm = (wheelAvgOmega * ratio * 60) / (2 * Math.PI);
      if (estRpm > 6300 && this.gearIndex < 6) this.gearIndex += 1;
      else if (estRpm < 2100 && this.gearIndex > 2) this.gearIndex -= 1;
    }
  }

  stepSubstep(dt, { flRad = 0, frRad = 0, throttle = 0, brake = 0, handbrake = false }) {
    this.wheels[0].steerRad = flRad;
    this.wheels[1].steerRad = frRad;
    this.wheels[2].steerRad = 0;
    this.wheels[3].steerRad = 0;

    const mat4 = new THREE.Matrix4().makeRotationFromQuaternion(this.quaternion);
    this._matRot.setFromMatrix4(mat4);
    const chassisUp = new THREE.Vector3(0, 1, 0).applyQuaternion(this.quaternion).normalize();
    const chassisFwd = new THREE.Vector3(0, 0, -1).applyQuaternion(this.quaternion).normalize();
    const chassisDown = chassisUp.clone().negate();

    this.forwardSpeedMps = this.velocity.dot(chassisFwd);
    this.speedMps = this.velocity.length();
    this._updateTransmission(throttle, brake);

    const activeRatio = this.gearRatios[this.gearIndex] * this.finalDrive;
    const rearOmega = (this.wheels[2].omega + this.wheels[3].omega) * 0.5;
    const rawRpm = Math.abs((rearOmega * activeRatio * 60) / (2 * Math.PI));
    const targetRpm = THREE.MathUtils.clamp(Math.max(900 + throttle * 1900, rawRpm), 850, 7400);
    this.engineRpm = THREE.MathUtils.lerp(this.engineRpm, targetRpm, 1 - Math.exp(-16 * dt));

    let driveTorqueTotal = 0;
    if (this.gearIndex === 1) {
      driveTorqueTotal = 0; // Neutral!
    } else if (this.gearIndex === 0) {
      // In explicit Reverse ('R'), throttle accelerates backward; in Auto ('D') brake pedal also reverses from stop
      const revPedal = this.driveMode === 'R' ? Math.max(throttle, brake * 0.6) : (brake > 0.1 && this.forwardSpeedMps <= 0.6 ? brake : 0);
      driveTorqueTotal = -revPedal * 440 * Math.abs(activeRatio) * 0.65;
    } else {
      driveTorqueTotal = throttle * this._engineTorqueCurve(this.engineRpm) * activeRatio * 0.84;
    }

    // Damp bumpstop rebound gently when riding high-G loop transitions so car stays planted on deck!
    const bumpDamp = this.onLoop ? 1.55 : 1.0;

    // === 4-CORNER SUSPENSION (3D OVERHANGING LOOP + TERRAIN) ===
    const maxRay = this.restLen + this.wheelRadius;
    let groundedCount = 0;
    let loopCount = 0;
    let muSum = 0;
    let zoneSample = this.currentZone;

    for (let i = 0; i < 4; i++) {
      const w = this.wheels[i];
      const worldMount = w.localMount.clone().applyQuaternion(this.quaternion).add(this.position);

      const hit = this.facility.sampleWheelContact(worldMount, chassisUp, chassisDown, maxRay, this.restLen);
      w.muSurf = hit.mu;
      w.crr = hit.crr || 0.015;

      if (hit.hit) {
        w.grounded = true;
        groundedCount += 1;
        muSum += hit.mu;
        if (hit.isLoop) loopCount += 1;
        if (i === 0 || hit.isLoop) zoneSample = hit.zone;

        const c = THREE.MathUtils.clamp(maxRay - hit.dist, 0, this.maxTravel);
        const rMount = worldMount.clone().sub(this.position);
        const vMount = this.velocity.clone().add(new THREE.Vector3().crossVectors(this.angularVelocity, rMount));
        const cDot = -vMount.dot(chassisUp);

        w.prevCompression = w.compression;
        w.compression = c;
        w.hubLocalY = this.mountY - (this.restLen - c);
        w.contactPoint.copy(hit.contactPoint);
        w._surfaceNormal = hit.normal;

        const b = (cDot >= 0 ? this.bComp : this.bReb) * bumpDamp;
        const bumpEx = Math.max(0, c - this.maxTravel * 0.85);
        const fBump = (hit.isLoop ? 160000 : this.kBumpstop) * bumpEx * bumpEx;
        w._rawSuspForce = w.k * c + b * cDot + fBump;
      } else {
        w.grounded = false;
        w.prevCompression = w.compression;
        w.compression = THREE.MathUtils.lerp(w.compression, 0, 12 * dt);
        w.hubLocalY = this.mountY - (this.restLen - w.compression);
        w._rawSuspForce = 0;
        w.normalLoad = 0;
      }
    }
    this.airborneCount = 4 - groundedCount;
    this.onLoop = loopCount > 0;
    if (groundedCount > 0) {
      this.currentMu = muSum / groundedCount;
      this.currentZone = zoneSample;
    } else {
      this.currentZone = 'AIRBORNE';
    }

    const arbF = this.kArbFront * (this.wheels[0].compression - this.wheels[1].compression);
    const arbR = this.kArbRear * (this.wheels[2].compression - this.wheels[3].compression);
    const arbForces = [arbF, -arbF, arbR, -arbR];

    // === FORCE & TORQUE ACCUMULATION ===
    this._forceNet.set(0, -9.81 * this.mass, 0);
    this._torqueNet.set(0, 0, 0);

    const speedSq = this.velocity.lengthSq();
    if (speedSq > 0.01) {
      const dragMag = 0.5 * 1.225 * 0.72 * speedSq;
      this._forceNet.addScaledVector(this.velocity, -dragMag / Math.sqrt(speedSq));
      // Subtle aerodynamic downforce helps keep tires planted at high speed & on loops!
      const downMag = 0.5 * 1.225 * 0.42 * this.forwardSpeedMps * this.forwardSpeedMps;
      this._forceNet.addScaledVector(chassisUp, -downMag);
    }

    const lsdRear = THREE.MathUtils.clamp((this.wheels[3].omega - this.wheels[2].omega) * 20.0, -320, 320);

    for (let i = 0; i < 4; i++) {
      const w = this.wheels[i];
      let tDrive = driveTorqueTotal * w.driveSplit;
      if (i === 2) tDrive += lsdRear;
      if (i === 3) tDrive -= lsdRear;

      const isParked = this.driveMode === 'P';
      const serviceBrake = isParked ? 1.0 : ((this.driveMode === 'D' && this.gearIndex === 0 && this.forwardSpeedMps <= 0.4) ? 0 : brake);
      const brakeBias = w.isFront ? 0.65 : 0.35;
      let tBrake = serviceBrake * 3800.0 * brakeBias;
      if (handbrake && !w.isFront) tBrake += 4600.0;
      if (isParked) tBrake = 5000.0;

      if (!w.grounded) {
        w.normalLoad = 0;
        w.slipRatio = 0;
        w.slipAngleDeg = 0;
        const tNet = tDrive - Math.sign(w.omega) * Math.min(tBrake, Math.abs(w.omega) * this.wheelInertia / dt);
        w.omega += (tNet / this.wheelInertia) * dt;
        w.omega *= Math.exp(-0.4 * dt);
        w.spinAngle += w.omega * dt;
        continue;
      }

      const n = w._surfaceNormal;
      const fNormal = Math.max(0, (w._rawSuspForce + arbForces[i]) * Math.max(0, chassisUp.dot(n)));
      w.normalLoad = fNormal;

      const localFwd = new THREE.Vector3(Math.sin(w.steerRad), 0, -Math.cos(w.steerRad));
      const worldFwd = localFwd.applyQuaternion(this.quaternion);
      const uT = worldFwd.clone().addScaledVector(n, -worldFwd.dot(n));
      if (uT.lengthSq() < 1e-6) uT.copy(chassisFwd);
      uT.normalize();
      const wT = new THREE.Vector3().crossVectors(uT, n).normalize();

      const rCp = w.contactPoint.clone().sub(this.position);
      const vCp = this.velocity.clone().add(new THREE.Vector3().crossVectors(this.angularVelocity, rCp));
      const vx = vCp.dot(uT);
      const vr = vCp.dot(wT);

      const vDenom = Math.max(Math.abs(vx), 0.55);
      const kappa = THREE.MathUtils.clamp((w.omega * this.wheelRadius - vx) / vDenom, -1.5, 1.5);
      const alpha = Math.atan2(vr, vDenom);
      w.slipRatio = kappa;
      w.slipAngleDeg = THREE.MathUtils.radToDeg(alpha);

      const loadRatio = (fNormal - this.nominalLoad) / this.nominalLoad;
      const loadFactor = THREE.MathUtils.clamp(1.0 - this.loadSens * loadRatio, 0.76, 1.15);
      // Surface multiplier normalized around dry road (1.24) so dry tarmac delivers exact μ_lat ≈ 1.24, μ_long ≈ 1.10!
      const surfNorm = w.muSurf / 1.24;
      const fMaxX = Math.max(1e-3, surfNorm * this.muLongBase * loadFactor * fNormal);
      const fMaxY = Math.max(1e-3, surfNorm * this.muLatBase * loadFactor * fNormal);

      const fx0 = fMaxX * Math.sin(
        this.Cx * Math.atan(this.Bx * kappa - this.Ex * (this.Bx * kappa - Math.atan(this.Bx * kappa)))
      );
      const fy0 = -fMaxY * Math.sin(
        this.Cy * Math.atan(this.By * alpha - this.Ey * (this.By * alpha - Math.atan(this.By * alpha)))
      );

      const rho = Math.hypot(fx0 / fMaxX, fy0 / fMaxY);
      const scale = rho > 1.0 ? 1.0 / rho : 1.0;
      let fx = fx0 * scale;
      let fy = fy0 * scale;

      if (Math.abs(vx) < 0.35 && Math.abs(vr) < 0.35 && throttle < 0.02 && (brake > 0.05 || handbrake || isParked)) {
        fx = THREE.MathUtils.clamp(-vx * 2400, -fMaxX, fMaxX);
        fy = THREE.MathUtils.clamp(-vr * 2400, -fMaxY, fMaxY);
      }

      const fRoll = -(w.crr || 0.015) * fNormal * Math.tanh(vx / 0.55);

      const tTire = fx * this.wheelRadius;
      const brakeSign = Math.abs(w.omega) > 0.05 ? Math.sign(w.omega) : Math.sign(vx);
      const tNet = tDrive - brakeSign * tBrake - tTire;
      const nextOmega = w.omega + (tNet / this.wheelInertia) * dt;
      if (tBrake > 0 && Math.abs(tDrive) < 10 && Math.sign(nextOmega) !== Math.sign(w.omega) && Math.abs(w.omega) < 4) {
        w.omega = 0;
      } else {
        w.omega = THREE.MathUtils.clamp(nextOmega, -120, 270);
      }
      w.spinAngle += w.omega * dt;

      const fWheel = new THREE.Vector3()
        .addScaledVector(n, fNormal)
        .addScaledVector(uT, fx + fRoll)
        .addScaledVector(wT, fy);

      this._forceNet.add(fWheel);
      this._torqueNet.add(new THREE.Vector3().crossVectors(rCp, fWheel));
    }

    // === WORLD INERTIA TENSOR & SYMPLECTIC EULER INTEGRATION ===
    this._matRotT.copy(this._matRot).transpose();
    const diagInvI = new THREE.Matrix3().set(
      this.invInertiaLocal.x, 0, 0,
      0, this.invInertiaLocal.y, 0,
      0, 0, this.invInertiaLocal.z
    );
    const diagI = new THREE.Matrix3().set(
      this.inertiaLocal.x, 0, 0,
      0, this.inertiaLocal.y, 0,
      0, 0, this.inertiaLocal.z
    );
    this._invIWorld.copy(this._matRot).multiply(diagInvI).multiply(this._matRotT);
    this._IWorld.copy(this._matRot).multiply(diagI).multiply(this._matRotT);

    const Iw = this.angularVelocity.clone().applyMatrix3(this._IWorld);
    const gyroTerm = new THREE.Vector3().crossVectors(this.angularVelocity, Iw);
    const angAccel = this._torqueNet.clone().sub(gyroTerm).applyMatrix3(this._invIWorld);

    this.velocity.addScaledVector(this._forceNet, this.invMass * dt);
    this.angularVelocity.addScaledVector(angAccel, dt);
    this.angularVelocity.multiplyScalar(Math.exp(-0.22 * dt));

    this.position.addScaledVector(this.velocity, dt);

    const wx = this.angularVelocity.x * 0.5 * dt;
    const wy = this.angularVelocity.y * 0.5 * dt;
    const wz = this.angularVelocity.z * 0.5 * dt;
    const q = this.quaternion;
    const dq = new THREE.Quaternion(
      wx * q.w + wy * q.z - wz * q.y,
      wy * q.w + wz * q.x - wx * q.z,
      wz * q.w + wx * q.y - wy * q.x,
      -wx * q.x - wy * q.y - wz * q.z
    );
    q.x += dq.x; q.y += dq.y; q.z += dq.z; q.w += dq.w;
    q.normalize();

    // === SOLID LOOP-DE-LOOP CONTAINMENT (NEVER PASSIVE / ZERO PASS-THROUGH!) ===
    if (this.facility.resolveLoopSolidContainment(this.position, this.velocity, this.angularVelocity, this.quaternion)) {
      this.wallHitTimer = 0.45;
    }

    // === MULTI-POINT RIGID ROOF/SIDE BODY-TO-GROUND CONTACT & COULOMB FRICTION ===
    this._resolveChassisBodyGroundContact(dt);

    // === RIGID PERIMETER & BLOCK BARRIER IMPULSES ===
    this._resolveRigidBarriers();

    // Update flipped state (upside-down or on side off the loop!)
    const upNow = new THREE.Vector3(0, 1, 0).applyQuaternion(this.quaternion);
    this.isFlipped = !this.onLoop && upNow.y < 0.35;

    if (this.wallHitTimer > 0) this.wallHitTimer = Math.max(0, this.wallHitTimer - dt);
  }

  /**
   * Resolves all 8 rigid chassis roof/bumper corners against ground terrain with REAL Coulomb sliding
   * friction so a flipped car scrapes, decelerates, and comes to a complete stop (NEVER slides frictionlessly!).
   */
  _resolveChassisBodyGroundContact(dt) {
    let contactCount = 0;

    for (const localCorner of this.bodyCorners) {
      const rWorld = localCorner.clone().applyQuaternion(this.quaternion);
      const worldPt = this.position.clone().add(rWorld);
      const surf = this.facility.sampleSurface(worldPt.x, worldPt.z);

      const pen = surf.height - worldPt.y;
      if (pen > 0) {
        contactCount += 1;
        const n = surf.normal;

        // Positional projection along surface normal
        this.position.addScaledVector(n, pen * 0.65);

        const vPt = this.velocity.clone().add(new THREE.Vector3().crossVectors(this.angularVelocity, rWorld));
        const vn = vPt.dot(n);

        if (vn < 0) {
          // Normal impulse (low restitution e = 0.12 for solid damped roof/metal contact)
          const rCrossN = new THREE.Vector3().crossVectors(rWorld, n);
          const angTerm = new THREE.Vector3()
            .crossVectors(rCrossN.clone().applyMatrix3(this._invIWorld), rWorld)
            .dot(n);
          const denom = this.invMass + angTerm;
          const jn = (-(1.12) * vn) / Math.max(denom, 1e-6);

          const impulseN = n.clone().multiplyScalar(jn);
          this.velocity.addScaledVector(impulseN, this.invMass);
          this.angularVelocity.add(new THREE.Vector3().crossVectors(rWorld, impulseN).applyMatrix3(this._invIWorld));

          // Strong Coulomb metal-on-asphalt sliding friction (μ_body = 0.72 * surf.mu)!
          const vTan = vPt.clone().addScaledVector(n, -vn);
          const vTanMag = vTan.length();
          if (vTanMag > 1e-4) {
            const tDir = vTan.divideScalar(vTanMag);
            const rCrossT = new THREE.Vector3().crossVectors(rWorld, tDir);
            const angTermT = new THREE.Vector3()
              .crossVectors(rCrossT.clone().applyMatrix3(this._invIWorld), rWorld)
              .dot(tDir);
            const jtUncapped = -vTanMag / Math.max(this.invMass + angTermT, 1e-6);
            const muBody = 0.75 * Math.max(0.45, surf.mu / 1.24);
            const jt = THREE.MathUtils.clamp(jtUncapped, -muBody * jn, muBody * jn);

            const impulseT = tDir.multiplyScalar(jt);
            this.velocity.addScaledVector(impulseT, this.invMass);
            this.angularVelocity.add(new THREE.Vector3().crossVectors(rWorld, impulseT).applyMatrix3(this._invIWorld));
          }
        }
      }
    }

    // Continuous sliding friction drag while resting/scraping on roof or side so car comes to a crisp dead stop!
    if (contactCount > 0) {
      const horizSpeed = Math.hypot(this.velocity.x, this.velocity.z);
      const surfHere = this.facility.sampleSurface(this.position.x, this.position.z);
      const decel = 7.8 * Math.max(0.35, surfHere.mu); // ~0.8g roof-on-asphalt sliding deceleration!
      if (horizSpeed > 0.08) {
        const drop = Math.min(horizSpeed, decel * dt);
        const factor = (horizSpeed - drop) / horizSpeed;
        this.velocity.x *= factor;
        this.velocity.z *= factor;
      } else {
        this.velocity.x = 0;
        this.velocity.z = 0;
      }
      this.angularVelocity.multiplyScalar(Math.exp(-5.5 * dt));
    }
  }

  _resolveRigidBarriers() {
    const carRadius = 1.65;
    const limit = FACILITY_HALF_SIZE - 1.5 - carRadius;

    const applyWallBounce = (nx, nz, pen) => {
      this.position.x += nx * pen;
      this.position.z += nz * pen;
      const vn = this.velocity.x * nx + this.velocity.z * nz;
      if (vn < 0) {
        const jn = -(1.22) * vn;
        this.velocity.x += nx * jn;
        this.velocity.z += nz * jn;
        const tx = -nz;
        const tz = nx;
        const vt = this.velocity.x * tx + this.velocity.z * tz;
        const jt = THREE.MathUtils.clamp(-vt, -0.38 * Math.abs(jn), 0.38 * Math.abs(jn));
        this.velocity.x += tx * jt;
        this.velocity.z += tz * jt;
        this.angularVelocity.y *= 0.6;
        if (Math.abs(vn) > 2.5) this.wallHitTimer = 0.55;
      }
    };

    if (this.position.x > limit) applyWallBounce(-1, 0, this.position.x - limit);
    if (this.position.x < -limit) applyWallBounce(1, 0, -limit - this.position.x);
    if (this.position.z > limit) applyWallBounce(0, -1, this.position.z - limit);
    if (this.position.z < -limit) applyWallBounce(0, 1, -limit - this.position.z);

    for (const b of this.facility.staticBlocks) {
      if (this.position.y > b.h + 0.8) continue;
      const dx = this.position.x - b.cx;
      const dz = this.position.z - b.cz;
      const ox = b.hx + carRadius - Math.abs(dx);
      const oz = b.hz + carRadius - Math.abs(dz);
      if (ox > 0 && oz > 0) {
        if (ox < oz) applyWallBounce(Math.sign(dx) || 1, 0, ox);
        else applyWallBounce(0, Math.sign(dz) || 1, oz);
      }
    }
  }
}
