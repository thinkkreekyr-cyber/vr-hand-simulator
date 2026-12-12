import * as THREE from 'three';
import { FACILITY_HALF_SIZE } from './testFacility.js';

/**
 * Strictly Newtonian 6-DOF Four-Wheeled Rigid-Body Vehicle Physics Engine (Three.js Y-Up):
 *   - Fixed 120 Hz physics substep (Δt = 1/120 s) via Semi-Implicit (Symplectic) Euler
 *   - Zero spline/track/lane awareness: 0.0° steering = exact straight world tangent
 *   - 4 independent spring/damper/bumpstop/ARB suspension corners with emergent pitch/roll weight transfer
 *   - Pacejka Magic Formula tire forces + load sensitivity + combined-slip friction ellipse
 *   - Individual wheel rotational spin inertia, automatic 5-speed gearbox, LSD rear drive & 65/35 brakes
 *   - Rigid concrete barrier impulse collisions (strictly intact chassis — zero damage/deformation)
 */
export class VehiclePhysics {
  constructor(facility) {
    this.facility = facility;

    // === RIGID BODY MASS & PRINCIPAL INERTIA (Three.js Y-Up: X=Pitch, Y=Yaw, Z=Roll) ===
    this.mass = 1480.0; // kg
    this.invMass = 1.0 / this.mass;
    this.inertiaLocal = new THREE.Vector3(2450.0, 2680.0, 560.0); // [Pitch I_x, Yaw I_y, Roll I_z]
    this.invInertiaLocal = new THREE.Vector3(
      1.0 / this.inertiaLocal.x,
      1.0 / this.inertiaLocal.y,
      1.0 / this.inertiaLocal.z
    );

    // === CHASSIS & SUSPENSION GEOMETRY ===
    this.wheelbase = 2.72;
    this.trackWidth = 1.64;
    this.Lf = 1.3056; // 52% front static load
    this.Lr = 1.4144; // 48% rear static load
    this.halfW = this.trackWidth * 0.5;
    this.mountY = 0.12;   // Shock tower mount local Y (above CoM)
    this.restLen = 0.44;  // Uncompressed suspension length
    this.maxTravel = 0.24;
    this.wheelRadius = 0.34;
    this.wheelInertia = 1.15; // kg·m²

    // Spring, asymmetric damper & anti-roll bar constants
    this.kFront = 34500.0;
    this.kRear = 31500.0;
    this.bComp = 2950.0;
    this.bReb = 3950.0;
    this.kArbFront = 11500.0;
    this.kArbRear = 9000.0;
    this.kBumpstop = 420000.0;

    // Tire Magic Formula parameters (arcade-accessible yet physically genuine breakaway)
    this.muBase = 1.16;
    this.loadSens = 0.08;
    this.nominalLoad = (this.mass * 9.81) * 0.25;
    this.Bx = 10.0; this.Cx = 1.55; this.Ex = 0.45;
    this.By = 8.4;  this.Cy = 1.38; this.Ey = 0.32;

    // Drivetrain (5-speed automatic RWD test coupe)
    this.gearRatios = [-3.1, 0, 3.45, 2.25, 1.56, 1.14, 0.88]; // idx 0=R, 1=N, 2..6=1..5
    this.finalDrive = 3.55;
    this.gearIndex = 2; // Start in 1st gear
    this.engineRpm = 900;

    // Rigid chassis state
    this.position = new THREE.Vector3();
    this.quaternion = new THREE.Quaternion();
    this.velocity = new THREE.Vector3();
    this.angularVelocity = new THREE.Vector3();

    // Per-wheel runtime state [FL, FR, RL, RR]
    this.wheels = [
      { id: 'FL', isFront: true,  isDriven: false, localMount: new THREE.Vector3(-this.halfW, this.mountY, -this.Lf), k: this.kFront },
      { id: 'FR', isFront: true,  isDriven: false, localMount: new THREE.Vector3( this.halfW, this.mountY, -this.Lf), k: this.kFront },
      { id: 'RL', isFront: false, isDriven: true,  localMount: new THREE.Vector3(-this.halfW, this.mountY,  this.Lr), k: this.kRear },
      { id: 'RR', isFront: false, isDriven: true,  localMount: new THREE.Vector3( this.halfW, this.mountY,  this.Lr), k: this.kRear },
    ].map((w) => ({
      ...w,
      steerRad: 0,
      omega: 0,           // spin rad/s
      spinAngle: 0,       // visual rotation rad
      compression: 0.11,
      prevCompression: 0.11,
      normalLoad: 0,
      grounded: true,
      slipRatio: 0,
      slipAngleDeg: 0,
      contactPoint: new THREE.Vector3(),
      hubLocalY: this.mountY - (this.restLen - 0.11),
      muSurf: 1.0,
    }));

    // Telemetry
    this.speedMps = 0;
    this.forwardSpeedMps = 0;
    this.currentZone = 'ASPHALT PAD';
    this.airborneCount = 0;
    this.wallHitTimer = 0;

    // Reusable math temporaries
    this._matRot = new THREE.Matrix3();
    this._matRotT = new THREE.Matrix3();
    this._invIWorld = new THREE.Matrix3();
    this._IWorld = new THREE.Matrix3();
    this._forceNet = new THREE.Vector3();
    this._torqueNet = new THREE.Vector3();

    this.reset();
  }

  reset(x = 0, z = 14, yawRad = 0) {
    const surf = this.facility.sampleSurface(x, z);
    // Exact static equilibrium CoM height = surfaceY + 0.55m
    this.position.set(x, surf.height + 0.55, z);
    this.quaternion.setFromEuler(new THREE.Euler(0, yawRad, 0, 'YXZ'));
    this.velocity.set(0, 0, 0);
    this.angularVelocity.set(0, 0, 0);
    this.gearIndex = 2;
    this.engineRpm = 900;
    this.speedMps = 0;
    this.forwardSpeedMps = 0;
    this.wallHitTimer = 0;

    for (const w of this.wheels) {
      w.steerRad = 0;
      w.omega = 0;
      w.compression = 0.11;
      w.prevCompression = 0.11;
      w.normalLoad = this.nominalLoad;
      w.grounded = true;
      w.hubLocalY = this.mountY - (this.restLen - 0.11);
    }
  }

  _engineTorqueCurve(rpm) {
    // Smooth V8 street-coupe torque curve (Nm): strong low-end torque, peaks ~520 Nm @ 4600 RPM
    const r = THREE.MathUtils.clamp(rpm, 850, 7200);
    const norm = (r - 850) / (7200 - 850);
    const bell = Math.sin(norm * Math.PI * 0.85 + 0.28);
    return 290 + 235 * Math.max(0, bell);
  }

  _updateAutomaticGearbox(throttle, brake) {
    const fwd = this.forwardSpeedMps;
    if (brake > 0.15 && fwd < 0.6 && throttle < 0.05) {
      this.gearIndex = 0; // Reverse
    } else if (throttle > 0.05 && this.gearIndex === 0 && fwd > -0.6) {
      this.gearIndex = 2; // 1st Gear
    } else if (this.gearIndex >= 2) {
      const wheelAvgOmega = Math.abs((this.wheels[2].omega + this.wheels[3].omega) * 0.5);
      const ratio = this.gearRatios[this.gearIndex] * this.finalDrive;
      const estRpm = (wheelAvgOmega * ratio * 60) / (2 * Math.PI);
      if (estRpm > 6250 && this.gearIndex < 6) this.gearIndex += 1;
      else if (estRpm < 2100 && this.gearIndex > 2) this.gearIndex -= 1;
    }
  }

  getGearLabel() {
    if (this.gearIndex === 0) return 'R';
    if (Math.abs(this.forwardSpeedMps) < 0.25 && this.engineRpm < 1100) return 'N';
    return String(this.gearIndex - 1);
  }

  /**
   * Executes ONE deterministic fixed physics substep (Δt = 1/120 s).
   * Inputs: { flRad, frRad, throttle [0..1], brake [0..1], handbrake (bool) }
   */
  stepSubstep(dt, { flRad = 0, frRad = 0, throttle = 0, brake = 0, handbrake = false }) {
    this.wheels[0].steerRad = flRad;
    this.wheels[1].steerRad = frRad;
    this.wheels[2].steerRad = 0;
    this.wheels[3].steerRad = 0;

    // Rotation matrix R and world basis vectors
    const mat4 = new THREE.Matrix4().makeRotationFromQuaternion(this.quaternion);
    this._matRot.setFromMatrix4(mat4);
    const chassisUp = new THREE.Vector3(0, 1, 0).applyQuaternion(this.quaternion).normalize();
    const chassisFwd = new THREE.Vector3(0, 0, -1).applyQuaternion(this.quaternion).normalize();
    const chassisDown = chassisUp.clone().negate();

    this.forwardSpeedMps = this.velocity.dot(chassisFwd);
    this.speedMps = this.velocity.length();
    this._updateAutomaticGearbox(throttle, brake);

    // Compute engine RPM & drive torque at rear axle
    const activeRatio = this.gearRatios[this.gearIndex] * this.finalDrive;
    const rearOmega = (this.wheels[2].omega + this.wheels[3].omega) * 0.5;
    const rawRpm = Math.abs((rearOmega * activeRatio * 60) / (2 * Math.PI));
    const targetRpm = THREE.MathUtils.clamp(Math.max(900 + throttle * 1600, rawRpm), 850, 7200);
    this.engineRpm = THREE.MathUtils.lerp(this.engineRpm, targetRpm, 1 - Math.exp(-16 * dt));

    let driveTorqueTotal = 0;
    if (this.gearIndex === 0) {
      // Reverse uses brake pedal as reverse throttle when stopped
      const revPedal = brake > 0.1 && this.forwardSpeedMps <= 0.6 ? brake : 0;
      driveTorqueTotal = -revPedal * 360 * Math.abs(activeRatio) * 0.55;
    } else {
      driveTorqueTotal = throttle * this._engineTorqueCurve(this.engineRpm) * activeRatio * 0.72;
    }

    // === STAGE 5: 4-CORNER INDEPENDENT SUSPENSION ===
    const maxRay = this.restLen + this.wheelRadius;
    let groundedCount = 0;
    let zoneSample = this.currentZone;

    for (let i = 0; i < 4; i++) {
      const w = this.wheels[i];
      const worldMount = w.localMount.clone().applyQuaternion(this.quaternion).add(this.position);

      // Exact analytic terrain sample directly beneath wheel contact point
      const probe = worldMount.clone().addScaledVector(chassisDown, this.restLen);
      const surf = this.facility.sampleSurface(probe.x, probe.z);
      w.muSurf = surf.mu;
      if (i === 0) zoneSample = surf.zone;

      // Vertical clearance from shock mount down to ground along chassisDown
      const upDotNorm = Math.max(0.15, chassisUp.dot(surf.normal));
      const distToGround = (worldMount.y - surf.height) / upDotNorm;

      if (distToGround <= maxRay && chassisUp.y > 0.2) {
        w.grounded = true;
        groundedCount += 1;
        const c = THREE.MathUtils.clamp(maxRay - distToGround, 0, this.maxTravel);
        const rMount = worldMount.clone().sub(this.position);
        const vMount = this.velocity.clone().add(new THREE.Vector3().crossVectors(this.angularVelocity, rMount));
        const cDot = -vMount.dot(chassisUp);

        w.prevCompression = w.compression;
        w.compression = c;
        w.hubLocalY = this.mountY - (this.restLen - c);
        w.contactPoint.set(probe.x, surf.height, probe.z);
        w._surfaceNormal = surf.normal;

        // Hooke spring + asymmetric bump/rebound damper + progressive bumpstop
        const b = cDot >= 0 ? this.bComp : this.bReb;
        const bumpEx = Math.max(0, c - this.maxTravel * 0.85);
        const fBump = this.kBumpstop * bumpEx * bumpEx;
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
    this.currentZone = zoneSample;

    // Axle Anti-Roll Bars (left/right coupling)
    const arbF = this.kArbFront * (this.wheels[0].compression - this.wheels[1].compression);
    const arbR = this.kArbRear * (this.wheels[2].compression - this.wheels[3].compression);
    const arbForces = [arbF, -arbF, arbR, -arbR];

    // === STAGE 6 & 7: TIRE SLIP, FRICTION ELLIPSE, FORCE & TORQUE ACCUMULATION ===
    this._forceNet.set(0, -9.81 * this.mass, 0); // Gravity
    this._torqueNet.set(0, 0, 0);

    // Aerodynamic drag & downforce
    const speedSq = this.velocity.lengthSq();
    if (speedSq > 0.01) {
      const dragMag = 0.5 * 1.225 * 0.72 * speedSq;
      this._forceNet.addScaledVector(this.velocity, -dragMag / Math.sqrt(speedSq));
      const downMag = 0.5 * 1.225 * 0.28 * this.forwardSpeedMps * this.forwardSpeedMps;
      this._forceNet.addScaledVector(chassisUp, -downMag);
    }

    // Limited-slip differential torque bias between RL & RR
    const lsdBias = THREE.MathUtils.clamp((this.wheels[3].omega - this.wheels[2].omega) * 18.0, -280, 280);

    for (let i = 0; i < 4; i++) {
      const w = this.wheels[i];

      // Drive & brake torques on this wheel
      let tDrive = 0;
      if (w.isDriven) {
        tDrive = driveTorqueTotal * 0.5 + (i === 2 ? lsdBias : -lsdBias);
      }

      const serviceBrake = this.gearIndex === 0 && this.forwardSpeedMps <= 0.4 ? 0 : brake;
      const brakeBias = w.isFront ? 0.65 : 0.35;
      let tBrake = serviceBrake * 3400.0 * brakeBias;
      if (handbrake && !w.isFront) tBrake += 4200.0;

      if (!w.grounded) {
        w.normalLoad = 0;
        w.slipRatio = 0;
        w.slipAngleDeg = 0;
        // Free-spinning airborne wheel
        const tNet = tDrive - Math.sign(w.omega) * Math.min(tBrake, Math.abs(w.omega) * this.wheelInertia / dt);
        w.omega += (tNet / this.wheelInertia) * dt;
        w.omega *= Math.exp(-0.4 * dt);
        w.spinAngle += w.omega * dt;
        continue;
      }

      const n = w._surfaceNormal;
      const fNormal = Math.max(0, (w._rawSuspForce + arbForces[i]) * Math.max(0, chassisUp.dot(n)));
      w.normalLoad = fNormal;

      // Steered tire basis projected onto exact local surface tangent plane (works on ramps & 18° banks!)
      const localFwd = new THREE.Vector3(Math.sin(w.steerRad), 0, -Math.cos(w.steerRad));
      const worldFwd = localFwd.applyQuaternion(this.quaternion);
      const uT = worldFwd.clone().addScaledVector(n, -worldFwd.dot(n));
      if (uT.lengthSq() < 1e-6) uT.copy(chassisFwd);
      uT.normalize();
      // Right vector on tangent plane: uT × n (check: (0,0,-1) × (0,1,0) = (+1,0,0) = RIGHT!)
      const wT = new THREE.Vector3().crossVectors(uT, n).normalize();

      // Contact patch velocity & lever arm from CoM
      const rCp = w.contactPoint.clone().sub(this.position);
      const vCp = this.velocity.clone().add(new THREE.Vector3().crossVectors(this.angularVelocity, rCp));
      const vx = vCp.dot(uT);
      const vr = vCp.dot(wT); // + = sliding RIGHT

      // Regularized slip ratio & slip angle (smooth at 0 m/s!)
      const vEps = 0.65;
      const vDenom = Math.max(Math.abs(vx), vEps);
      const kappa = THREE.MathUtils.clamp((w.omega * this.wheelRadius - vx) / vDenom, -1.5, 1.5);
      const alpha = Math.atan2(vr, vDenom); // + when sliding right -> force must push LEFT (-wT)
      w.slipRatio = kappa;
      w.slipAngleDeg = THREE.MathUtils.radToDeg(alpha);

      // Load-sensitive friction coefficient
      const loadRatio = (fNormal - this.nominalLoad) / this.nominalLoad;
      const muEff = w.muSurf * this.muBase * THREE.MathUtils.clamp(1.0 - this.loadSens * loadRatio, 0.72, 1.15);
      const fMax = Math.max(1e-3, muEff * fNormal);

      // Pacejka Magic Formula (pure longitudinal & pure lateral)
      const fx0 = fMax * Math.sin(
        this.Cx * Math.atan(this.Bx * kappa - this.Ex * (this.Bx * kappa - Math.atan(this.Bx * kappa)))
      );
      const fy0 = -fMax * Math.sin(
        this.Cy * Math.atan(this.By * alpha - this.Ey * (this.By * alpha - Math.atan(this.By * alpha)))
      );

      // Combined-slip Friction Ellipse coupling
      const rho = Math.hypot(fx0 / fMax, fy0 / fMax);
      const scale = rho > 1.0 ? 1.0 / rho : 1.0;
      let fx = fx0 * scale;
      let fy = fy0 * scale;

      // Low-speed static rest damping so parked car stays dead still (zero micro-creep!)
      if (Math.abs(vx) < 0.35 && Math.abs(vr) < 0.35 && throttle < 0.02 && (brake > 0.05 || handbrake)) {
        fx = THREE.MathUtils.clamp(-vx * 2200, -fMax, fMax);
        fy = THREE.MathUtils.clamp(-vr * 2200, -fMax, fMax);
      }

      // Rolling resistance
      const fRoll = -0.015 * fNormal * Math.tanh(vx / 0.6);

      // Update individual wheel spin rate Ω_i
      const tTire = fx * this.wheelRadius;
      const brakeSign = Math.abs(w.omega) > 0.05 ? Math.sign(w.omega) : Math.sign(vx);
      const tNet = tDrive - brakeSign * tBrake - tTire;
      const nextOmega = w.omega + (tNet / this.wheelInertia) * dt;
      // Prevent brake torque from reversing wheel spin within one substep
      if (tBrake > 0 && Math.abs(tDrive) < 10 && Math.sign(nextOmega) !== Math.sign(w.omega) && Math.abs(w.omega) < 4) {
        w.omega = 0;
      } else {
        w.omega = THREE.MathUtils.clamp(nextOmega, -120, 220);
      }
      w.spinAngle += w.omega * dt;

      // Combine 3D wheel reaction force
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

    // Gyroscopic Euler torque term: τ_net - ω × (I_world · ω)
    const Iw = this.angularVelocity.clone().applyMatrix3(this._IWorld);
    const gyroTerm = new THREE.Vector3().crossVectors(this.angularVelocity, Iw);
    const effTorque = this._torqueNet.clone().sub(gyroTerm);
    const angAccel = effTorque.applyMatrix3(this._invIWorld);

    // Symplectic Euler: update velocity first, then pose
    this.velocity.addScaledVector(this._forceNet, this.invMass * dt);
    this.angularVelocity.addScaledVector(angAccel, dt);
    // Tiny aerodynamic angular damping (0.15/s) keeps airborne jumps clean & prevents numerical ringing
    this.angularVelocity.multiplyScalar(Math.exp(-0.18 * dt));

    this.position.addScaledVector(this.velocity, dt);

    // Quaternion derivative: dq/dt = 0.5 * [0, ω] ⊗ q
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
    q.x += dq.x;
    q.y += dq.y;
    q.z += dq.z;
    q.w += dq.w;
    q.normalize();

    // Prevent chassis belly from clipping into terrain on huge ramp landings (rigid floor contact)
    const centerSurf = this.facility.sampleSurface(this.position.x, this.position.z);
    if (this.position.y < centerSurf.height + 0.34) {
      this.position.y = centerSurf.height + 0.34;
      if (this.velocity.y < 0) this.velocity.y *= -0.18;
    }

    // === RIGID PERIMETER & CONCRETE BLOCK BARRIER IMPULSES (ZERO DAMAGE/DEFORMATION) ===
    this._resolveRigidBarriers();

    if (this.wallHitTimer > 0) this.wallHitTimer = Math.max(0, this.wallHitTimer - dt);
  }

  _resolveRigidBarriers() {
    const carRadius = 1.65;
    const limit = FACILITY_HALF_SIZE - 1.2 - carRadius;

    const applyWallBounce = (nx, nz, pen) => {
      this.position.x += nx * pen;
      this.position.z += nz * pen;
      const vn = this.velocity.x * nx + this.velocity.z * nz;
      if (vn < 0) {
        const e = 0.22; // Rigid concrete restitution
        const jn = -(1 + e) * vn;
        this.velocity.x += nx * jn;
        this.velocity.z += nz * jn;
        // Tangent wall slide friction (μ = 0.35)
        const tx = -nz;
        const tz = nx;
        const vt = this.velocity.x * tx + this.velocity.z * tz;
        const jt = THREE.MathUtils.clamp(-vt, -0.35 * Math.abs(jn), 0.35 * Math.abs(jn));
        this.velocity.x += tx * jt;
        this.velocity.z += tz * jt;
        this.angularVelocity.y *= 0.6;
        if (Math.abs(vn) > 2.5) this.wallHitTimer = 0.55;
      }
    };

    // Perimeter concrete walls
    if (this.position.x > limit) applyWallBounce(-1, 0, this.position.x - limit);
    if (this.position.x < -limit) applyWallBounce(1, 0, -limit - this.position.x);
    if (this.position.z > limit) applyWallBounce(0, -1, this.position.z - limit);
    if (this.position.z < -limit) applyWallBounce(0, 1, -limit - this.position.z);

    // Rigid concrete test blocks on open pad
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
