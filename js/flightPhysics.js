import * as THREE from 'three';
import { FACILITY_HALF_SIZE } from './testFacility.js';

const RHO_SEA_LEVEL = 1.225; // kg/m^3 at sea level
import { WORLD, windAt, windy } from './worldPhysics.js';
const STALL_AOA_DEG = 18.0;  // Critical angle of attack (~18 deg)
const STALL_AOA_RAD = THREE.MathUtils.degToRad(STALL_AOA_DEG);

/**
 * Full 6-DOF Newtonian Aerodynamic Jet Fighter Physics Engine (120 Hz):
 *   1. Lift:  L = 0.5 * rho(h) * V^2 * S_eff * C_L(alpha) perpendicular to relative airflow,
 *             with genuine stall drop & nose-down pitch recovery above |alpha| > 18 deg.
 *   2. Drag:  D = 0.5 * rho(h) * V^2 * S_eff * (C_D0 + C_L^2 / (pi * AR * e) + gear + airbrake).
 *   3. Thrust: Continuous 0..100% military turbine + 150% Afterburner (Shift / ZR) along fuselage -Z.
 *   4. Gravity: W = m * g strictly coupled to Customs Vehicle Weight (1,000 - 10,000 lbs).
 *   5. Asymmetric Wing-Loss & Tail-Loss Physics when panels shear off via omni-planar collisions!
 *   6. Retractable 3-Point Spring-Damper Landing Gear (G key) for runway taxi, takeoff & landing.
 */
export class FlightPhysics {
  constructor(vehiclePhysics, facility) {
    this.vp = vehiclePhysics;
    this.facility = facility;

    // Flight control & turbine state
    this.throttle = 0.65;        // 0..1 military power
    this.afterburner = false;    // true => 150% thrust
    this.gearDown = true;        // Retractable landing gear (G key)
    this.gearDeploy = 1.0;       // Smooth animation 0 (retracted) .. 1 (deployed)
    this.airbrake = false;

    // Control surface deflections (-1..+1) for visual ailerons/elevators/rudder
    this.aileronDeflect = 0;
    this.elevatorDeflect = 0;
    this.rudderDeflect = 0;

    // Live structural damage flags driven by Omni-Planar DetachablePartsSystem
    this.damage = {
      leftWingLost: false,
      rightWingLost: false,
      tailLost: false,
      noseLost: false,
      gearNoseLost: false,
      gearLeftLost: false,
      gearRightLost: false,
    };

    // Retractable Tricycle Landing Gear strut mount points in fuselage local space
    this.gearStruts = [
      { id: 'nose',  localMount: new THREE.Vector3( 0.00, -0.22, -2.05), restLen: 0.68, comp: 0, prevComp: 0, grounded: false, steerable: true },
      { id: 'left',  localMount: new THREE.Vector3(-1.38, -0.22,  0.62), restLen: 0.68, comp: 0, prevComp: 0, grounded: false, steerable: false },
      { id: 'right', localMount: new THREE.Vector3( 1.38, -0.22,  0.62), restLen: 0.68, comp: 0, prevComp: 0, grounded: false, steerable: false },
    ];

    // 6-Plane aircraft collision sample points (nose, tail, left/right wingtips, canopy top, belly)
    this.airframePts = [
      { pt: new THREE.Vector3( 0.0,  0.05, -3.10), plane: 'front' },
      { pt: new THREE.Vector3( 0.0,  0.10,  2.85), plane: 'rear' },
      { pt: new THREE.Vector3(-4.2,  0.00,  0.45), plane: 'left' },
      { pt: new THREE.Vector3( 4.2,  0.00,  0.45), plane: 'right' },
      { pt: new THREE.Vector3( 0.0,  1.25,  0.10), plane: 'top' },
      { pt: new THREE.Vector3( 0.0, -0.36,  0.00), plane: 'bottom' },
    ];

    // Live Flight Telemetry
    this.telemetry = {
      airspeedMps: 0,
      knots: 0,
      mph: 0,
      kmh: 0,
      mach: 0,
      altitudeM: 0,
      altitudeFt: 0,
      vsiMps: 0,
      vsiFpm: 0,
      aoaDeg: 0,
      sideslipDeg: 0,
      gForce: 1.0,
      pitchDeg: 0,
      rollDeg: 0,
      headingDeg: 0,
      throttlePct: 65,
      afterburner: false,
      stallWarning: false,
      gearDown: true,
      gearDeploy: 1.0,
      groundedGearCount: 0,
      liftN: 0,
      dragN: 0,
      thrustN: 0,
      wingIntegrityPct: 100,
    };

    this._force = new THREE.Vector3();
    this._torqueLocal = new THREE.Vector3();
    this._prevVel = new THREE.Vector3();
  }

  enterFromVehicle() {
    // Preserve exact world position & linear velocity; smoothly initialize flight controls!
    const surf = this.facility.sampleSupportSurface(this.vp.position.x, this.vp.position.y, this.vp.position.z);
    const agl = this.vp.position.y - surf.height;
    const spd = this.vp.velocity.length();
    this.gearDown = agl < 6.0;
    this.gearDeploy = this.gearDown ? 1.0 : 0.0;
    this.throttle = agl > 4.0 ? Math.max(0.75, THREE.MathUtils.clamp(spd / 75, 0.65, 1.0)) : Math.max(0.35, THREE.MathUtils.clamp(spd / 75, 0.35, 1.0));
    this.afterburner = false;
    this._prevVel.copy(this.vp.velocity);
    // Dampen extreme car spin rates smoothly upon unfolding wings
    this.vp.angularVelocity.multiplyScalar(0.35);
    if (agl < 0.78) {
      this.vp.position.y = surf.height + 0.88;
    }
  }

  toggleLandingGear() {
    this.gearDown = !this.gearDown;
    return this.gearDown;
  }

  setDamageFlag(key, lost) {
    if (key in this.damage) {
      this.damage[key] = Boolean(lost);
    }
  }

  resetDamage() {
    for (const k of Object.keys(this.damage)) this.damage[k] = false;
  }

  /**
   * Realistic Lift Coefficient curve C_L(alpha) with genuine stall beyond +/- 18 deg.
   */
  _evalLiftCoeff(alphaRad) {
    const absA = Math.abs(alphaRad);
    const clSlope = 4.65; // rad^-1
    const cl0 = 0.14;
    if (absA <= STALL_AOA_RAD) {
      return cl0 + clSlope * alphaRad;
    }
    // Smooth post-stall drop into turbulent bluff-body regime
    const peakCl = cl0 + clSlope * Math.sign(alphaRad) * STALL_AOA_RAD;
    const excess = Math.min(1.0, (absA - STALL_AOA_RAD) / THREE.MathUtils.degToRad(14.0));
    const postStall = 0.55 * Math.sin(2.0 * alphaRad);
    return THREE.MathUtils.lerp(peakCl, postStall, excess * excess * (3 - 2 * excess));
  }

  stepSubstep(dt, inputs = {}) {
    const vp = this.vp;
    const c = vp.customs;

    const {
      rollInput = 0,       // -1 Left, +1 Right (A/D or Joy-Con Roll)
      pitchInput = 0,      // -1 Dive (W/Up), +1 Pull Nose Up (S/Down or Joy-Con Pitch)
      yawInput = 0,        // -1 Left (Q), +1 Right (E or Joy-Con Yaw)
      throttleDelta = 0,   // +1 Increase throttle, -1 Decrease throttle
      afterburner = false, // Shift / ZR => 150% Afterburner
      airbrake = false,    // B / Ctrl / ZL brake
    } = inputs;

    // 1. Update continuous variable turbine throttle (0..100%) + 150% Afterburner
    if (throttleDelta !== 0) {
      this.throttle = THREE.MathUtils.clamp(this.throttle + throttleDelta * 0.65 * dt, 0, 1);
    }
    if (afterburner) {
      this.throttle = Math.min(1.0, this.throttle + 1.2 * dt);
    }
    this.afterburner = Boolean(afterburner);
    this.airbrake = Boolean(airbrake);

    // Smooth landing gear deployment animation
    const gearTarget = this.gearDown ? 1.0 : 0.0;
    this.gearDeploy = THREE.MathUtils.lerp(this.gearDeploy, gearTarget, 1 - Math.exp(-5.0 * dt));

    // Smooth control surface deflection for visual animation
    this.aileronDeflect = THREE.MathUtils.lerp(this.aileronDeflect, THREE.MathUtils.clamp(rollInput, -1, 1), 1 - Math.exp(-16 * dt));
    this.elevatorDeflect = THREE.MathUtils.lerp(this.elevatorDeflect, THREE.MathUtils.clamp(pitchInput, -1, 1), 1 - Math.exp(-16 * dt));
    this.rudderDeflect = THREE.MathUtils.lerp(this.rudderDeflect, THREE.MathUtils.clamp(yawInput, -1, 1), 1 - Math.exp(-14 * dt));

    // World basis vectors of the aircraft (Forward = -Z, Right = +X, Up = +Y)
    const invQuat = vp.quaternion.clone().invert();
    const fwdWorld = new THREE.Vector3(0, 0, -1).applyQuaternion(vp.quaternion).normalize();
    const rightWorld = new THREE.Vector3(1, 0, 0).applyQuaternion(vp.quaternion).normalize();
    const upWorld = new THREE.Vector3(0, 1, 0).applyQuaternion(vp.quaternion).normalize();

    // Local velocity & angular velocity in body frame
    const vLocal = vp.velocity.clone().applyQuaternion(invQuat);
    const wLocal = vp.angularVelocity.clone().applyQuaternion(invQuat);
    const vFwd = -vLocal.z;   // forward airspeed along nose (+ forward)
    const vRight = vLocal.x;  // right sideslip velocity
    const vUp = vLocal.y;     // upward velocity relative to nose
    const speed = vp.velocity.length();

    // 2. Atmospheric Density rho(h) & Dynamic Pressure q = 0.5 * rho * V^2
    const altM = Math.max(0, vp.position.y);
    const rho = RHO_SEA_LEVEL * Math.exp(-altM / 8500.0);
    const q = 0.5 * rho * speed * speed;

    // Wing Surface Area S from Customs (default 22 m^2, range 12..36 m^2), reduced by sheared wings!
    const baseWingArea = THREE.MathUtils.clamp(c.jetWingArea ?? 22.0, 12.0, 36.0);
    const wingLossMult =
      (this.damage.leftWingLost ? 0.62 : 1.0) *
      (this.damage.rightWingLost ? 0.62 : 1.0);
    const wScale = vp.mass / 1496.8548; // wing area and thrust grow with the aircraft's weight (same wing loading / thrust-to-weight)
    const S = baseWingArea * wingLossMult * wScale;
    const aspectRatio = 5.4;
    const oswaldE = 0.82;

    // 3. Angle of Attack (alpha) & Sideslip (beta)
    const alphaRad = speed > 2.5 ? Math.atan2(-vUp, Math.max(2.0, Math.abs(vFwd))) : 0;
    const betaRad = speed > 2.5 ? Math.atan2(vRight, Math.max(2.0, Math.abs(vFwd))) : 0;
    const aoaDeg = THREE.MathUtils.radToDeg(alphaRad);

    // 4. Fundamental Aerodynamic Forces: Lift, Induced+Parasitic Drag, Sideforce, Thrust & Gravity
    const cL = this._evalLiftCoeff(alphaRad);
    const cD0 = 0.024 + (this.damage.noseLost ? 0.022 : 0) + this.gearDeploy * 0.042 + (this.airbrake ? 0.14 : 0);
    const cDi = (cL * cL) / (Math.PI * aspectRatio * oswaldE);
    const cD = cD0 + cDi;

    const liftMag = q * S * cL;
    const dragMag = q * S * cD;

    // Lift direction: strictly perpendicular to airflow vector in the aircraft's pitch symmetry plane!
    // Right-hand rule: rightWorld (+X) x flowDir (-Z) = +Y (UPWARD lift on positive AoA!)
    const flowDir = speed > 0.5 ? vp.velocity.clone().divideScalar(speed) : fwdWorld.clone();
    const liftDir = new THREE.Vector3().crossVectors(rightWorld, flowDir);
    if (liftDir.lengthSq() < 1e-5) liftDir.copy(upWorld);
    else liftDir.normalize();

    this._force.set(0, -WORLD.g * vp.mass, 0);
    if (windy()) {
      const wv = windAt(vp.position.x, vp.position.y, vp.position.z, this._wind || (this._wind = new THREE.Vector3())), k = 0.5 * 1.225 * 1.1 * 5 * Math.cbrt(vp.mass / 1497), m = wv.length(), cap = vp.mass * 25;
      this._force.x += THREE.MathUtils.clamp(k * m * wv.x, -cap, cap); this._force.y += THREE.MathUtils.clamp(k * m * wv.y, -cap, cap); this._force.z += THREE.MathUtils.clamp(k * m * wv.z, -cap, cap);
    }
    this._torqueLocal.set(0, 0, 0);

    // Apply Lift & Drag
    if (speed > 0.5) {
      this._force.addScaledVector(liftDir, liftMag);
      this._force.addScaledVector(flowDir, -dragMag);

      // Lateral weathercock stability side-force (weakens if vertical tail fin is sheared off!)
      const tailFactor = this.damage.tailLost ? 0.25 : 1.0;
      const sideForce = -q * S * 0.85 * tailFactor * betaRad;
      this._force.addScaledVector(rightWorld, sideForce);
    }

    // Turbine Thrust & Afterburner (150% power, scaled by Customs jetThrustMult!)
    const thrustMult = THREE.MathUtils.clamp(c.jetThrustMult ?? 1.25, 0.5, 3.0);
    const militaryThrustN = 26500.0 * thrustMult * wScale;
    const effectivePower = this.afterburner ? 1.50 : this.throttle;
    const thrustN = militaryThrustN * effectivePower;
    this._force.addScaledVector(fwdWorld, thrustN);

    // 5. Aerodynamic Control Moments (Ailerons -> Roll, Elevators -> Pitch, Rudder -> Yaw)
    //    Authority scales with dynamic pressure q + 18% thrust vectoring for crisp stall/low-speed handling!
    const aeroAuth = THREE.MathUtils.clamp(q / 1450.0, 0.0, 2.2);
    const tvAuth = 0.22 * effectivePower;
    const ctrlAuth = Math.max(aeroAuth, tvAuth);

    const massScale = vp.mass / 1496.8548;
    const ix = vp.inertiaLocal.x;
    const iy = vp.inertiaLocal.y;
    const iz = vp.inertiaLocal.z;

    // Pitch (+X local = nose UP — boosted for full +65° pitch-up climb authority even during banked turns!),
    // Roll (-Z local = roll RIGHT), Yaw (-Y local = yaw RIGHT)
    const bankComp = 1.0 + 0.42 * Math.abs(this.aileronDeflect);
    const pitchMoment = this.elevatorDeflect * 3.55 * bankComp * ix * ctrlAuth;
    const rollMoment = -this.aileronDeflect * 4.40 * iz * ctrlAuth;
    const yawAuth = this.damage.tailLost ? 0.35 : 1.0;
    const yawMoment = -this.rudderDeflect * 1.85 * iy * ctrlAuth * yawAuth;

    // Natural static pitch/yaw weathercock stability + aerodynamic rotational damping
    const pitchStab = -alphaRad * 1.45 * ix * Math.min(1.6, aeroAuth);
    const yawStab = -betaRad * 1.90 * iy * Math.min(1.6, aeroAuth) * yawAuth;

    // Genuine Stall Nose-Down Pitching Moment when |alpha| > 18 deg!
    const isStalling =
      (speed > 8.0 && Math.abs(aoaDeg) > STALL_AOA_DEG) ||
      (altM > 5.0 && speed < 22.0 && !this.afterburner && this.telemetry.groundedGearCount === 0);
    let stallPitchMoment = 0;
    if (Math.abs(alphaRad) > STALL_AOA_RAD && speed > 6.0) {
      const excessRad = Math.abs(alphaRad) - STALL_AOA_RAD;
      stallPitchMoment = -Math.sign(alphaRad) * excessRad * 4.2 * ix * Math.max(0.4, aeroAuth);
    }

    // Asymmetric Wing-Loss Roll Torque & Yaw Drag when Left or Right Wing shears off!
    let asymRollTorque = 0;
    let asymYawTorque = 0;
    if (this.damage.leftWingLost && !this.damage.rightWingLost) {
      // Right wing still generates lift -> rolls hard LEFT (+Z local) and drags LEFT (+Y local)
      asymRollTorque = +0.55 * Math.abs(liftMag) * 1.65;
      asymYawTorque = +0.18 * dragMag * 1.4;
    } else if (this.damage.rightWingLost && !this.damage.leftWingLost) {
      // Left wing still generates lift -> rolls hard RIGHT (-Z local) and drags RIGHT (-Y local)
      asymRollTorque = -0.55 * Math.abs(liftMag) * 1.65;
      asymYawTorque = -0.18 * dragMag * 1.4;
    }

    // Aerodynamic angular rate damping (p, q, r)
    const dampPitch = -wLocal.x * (2.6 + 2.2 * aeroAuth) * ix;
    const dampYaw = -wLocal.y * (2.4 + 2.0 * aeroAuth * yawAuth) * iy;
    const dampRoll = -wLocal.z * (3.2 + 2.8 * aeroAuth) * iz;

    this._torqueLocal.set(
      pitchMoment + pitchStab + stallPitchMoment + dampPitch,
      yawMoment + yawStab + asymYawTorque + dampYaw,
      rollMoment + asymRollTorque + dampRoll
    );

    // 6. Retractable 3-Point Spring-Damper Landing Gear Ground Contact (Runway Taxi, Takeoff & Landing!)
    let groundedGear = 0;
    const strutK = 38000 * massScale;
    const strutC = 4400 * Math.sqrt(massScale);
    const gearReach = 0.68 * this.gearDeploy + 0.22;

    if (this.gearDeploy > 0.25) {
      for (const st of this.gearStruts) {
        const lost =
          (st.id === 'nose' && this.damage.gearNoseLost) ||
          (st.id === 'left' && this.damage.gearLeftLost) ||
          (st.id === 'right' && this.damage.gearRightLost);
        if (lost) {
          st.grounded = false;
          st.comp = 0;
          continue;
        }
        const worldMount = st.localMount.clone().applyQuaternion(vp.quaternion).add(vp.position);
        const surf = this.facility.sampleSupportSurface(worldMount.x, worldMount.y, worldMount.z);
        const dist = worldMount.y - surf.height;
        if (dist <= gearReach && upWorld.y > 0.35) {
          st.grounded = true;
          groundedGear += 1;
          const comp = THREE.MathUtils.clamp(gearReach - dist, 0, 0.45);
          const compVel = (comp - st.prevComp) / Math.max(dt, 1e-4);
          st.prevComp = comp;
          st.comp = comp;

          const fN = Math.max(0, strutK * comp + strutC * compVel);
          const n = surf.normal;
          const fGear = n.clone().multiplyScalar(fN);

          // Ground runway steering & tire rolling / brake friction
          const rArm = worldMount.clone().sub(vp.position);
          const vPt = vp.velocity.clone().add(new THREE.Vector3().crossVectors(vp.angularVelocity, rArm));
          const uFwd = fwdWorld.clone().addScaledVector(n, -fwdWorld.dot(n)).normalize();
          const uRight = rightWorld.clone().addScaledVector(n, -rightWorld.dot(n)).normalize();
          const vx = vPt.dot(uFwd);
          const vr = vPt.dot(uRight);

          // Nose-gear runway steering via rudder/roll input
          if (st.steerable && Math.abs(vx) > 0.4) {
            const steerYaw = -(this.rudderDeflect * 0.65 + this.aileronDeflect * 0.45) * 0.32;
            const fSteer = THREE.MathUtils.clamp(steerYaw * fN * 1.4, -fN * 0.9, fN * 0.9);
            fGear.addScaledVector(uRight, fSteer);
          }

          // Lateral runway grip + rolling resistance / wheel braking
          const muRunway = Math.max(0.05, surf.mu * c.tireGripMult);
          const fLat = THREE.MathUtils.clamp(-vr * fN * 0.55, -muRunway * fN, muRunway * fN);
          const brakeCoeff = this.airbrake ? 0.82 * muRunway : 0.018;
          const fLong = -Math.tanh(vx / 1.2) * brakeCoeff * fN;
          fGear.addScaledVector(uRight, fLat).addScaledVector(uFwd, fLong);

          this._force.add(fGear);
          const localTorqueGear = new THREE.Vector3().crossVectors(rArm, fGear).applyQuaternion(invQuat);
          this._torqueLocal.add(localTorqueGear);
        } else {
          st.grounded = false;
          st.prevComp = st.comp;
          st.comp = THREE.MathUtils.lerp(st.comp, 0, 10 * dt);
        }
      }
    } else {
      for (const st of this.gearStruts) {
        st.grounded = false;
        st.comp = 0;
      }
    }

    // 7. Integrate 6-DOF Rigid-Body Velocity, Position & Quaternion
    const accelWorld = this._force.clone().multiplyScalar(vp.invMass);
    vp.velocity.addScaledVector(accelWorld, dt);
    // Cap supersonic speed cleanly at Mach 1.6 (~540 m/s) for world scale stability
    if (vp.velocity.lengthSq() > 540 * 540) {
      vp.velocity.setLength(540);
    }

    const angAccelLocal = new THREE.Vector3(
      this._torqueLocal.x * vp.invInertiaLocal.x,
      this._torqueLocal.y * vp.invInertiaLocal.y,
      this._torqueLocal.z * vp.invInertiaLocal.z
    );
    wLocal.addScaledVector(angAccelLocal, dt);
    wLocal.x = THREE.MathUtils.clamp(wLocal.x, -4.5, 4.5);
    wLocal.y = THREE.MathUtils.clamp(wLocal.y, -3.5, 3.5);
    wLocal.z = THREE.MathUtils.clamp(wLocal.z, -6.5, 6.5);
    vp.angularVelocity.copy(wLocal).applyQuaternion(vp.quaternion);

    vp.position.addScaledVector(vp.velocity, dt);

    // Quaternion integration
    const wx = vp.angularVelocity.x * 0.5 * dt;
    const wy = vp.angularVelocity.y * 0.5 * dt;
    const wz = vp.angularVelocity.z * 0.5 * dt;
    const qCur = vp.quaternion;
    const dq = new THREE.Quaternion(
      wx * qCur.w + wy * qCur.z - wz * qCur.y,
      wy * qCur.w + wz * qCur.x - wx * qCur.z,
      wz * qCur.w + wx * qCur.y - wy * qCur.x,
      -wx * qCur.x - wy * qCur.y - wz * qCur.z
    );
    qCur.x += dq.x; qCur.y += dq.y; qCur.z += dq.z; qCur.w += dq.w;
    qCur.normalize();

    // 8. Omni-Planar 6-Plane Airframe Collision Resolution (Ground, Bridges, Walls, Loops & Sky Ceiling!)
    const hitInfo = this._resolveAirframeCollisions(dt);
    if (hitInfo.impactDv >= vp.getEffectiveCrashThreshold()) {
      vp._recordCrashImpact(hitInfo.impactDv, hitInfo.impactNormal, hitInfo.plane);
    }

    // 9. Update Telemetry for Jet Flight HUD
    const surfNow = this.facility.sampleSupportSurface(vp.position.x, vp.position.y, vp.position.z);
    const speedNow = vp.velocity.length();
    vp.speedMps = speedNow;
    vp.forwardSpeedMps = vp.velocity.dot(fwdWorld);
    vp.currentZone = groundedGear > 0 ? surfNow.zone : 'AIRSPACE';
    vp.currentMuSurface = surfNow.mu;
    vp.currentMuTotal = surfNow.mu * c.tireGripMult;
    vp.currentMu = vp.currentMuTotal;
    vp.airborneCount = groundedGear > 0 ? 0 : 4;
    vp.isFlipped = groundedGear === 0 && vp.position.y < surfNow.height + 1.2 && upWorld.y < 0.25;

    // True aerodynamic G-force felt by pilot (normal acceleration + gravity projection)
    const dVel = vp.velocity.clone().sub(this._prevVel).divideScalar(Math.max(dt, 1e-4));
    this._prevVel.copy(vp.velocity);
    const feltAccel = dVel.add(new THREE.Vector3(0, WORLD.g, 0));
    const gForce = THREE.MathUtils.clamp(feltAccel.dot(upWorld) / 9.81, -4.0, 12.0);

    const eulerYXZ = new THREE.Euler().setFromQuaternion(vp.quaternion, 'YXZ');
    const headingDeg = (360 - THREE.MathUtils.radToDeg(eulerYXZ.y) + 360) % 360;

    this.telemetry.airspeedMps = speedNow;
    this.telemetry.knots = Math.round(speedNow * 1.94384);
    this.telemetry.mph = Math.round(speedNow * 2.23694);
    this.telemetry.kmh = Math.round(speedNow * 3.6);
    this.telemetry.mach = Number((speedNow / 340.29).toFixed(2));
    this.telemetry.altitudeM = Math.max(0, Number(vp.position.y.toFixed(1)));
    this.telemetry.altitudeFt = Math.round(Math.max(0, vp.position.y) * 3.28084);
    this.telemetry.vsiMps = Number(vp.velocity.y.toFixed(1));
    this.telemetry.vsiFpm = Math.round(vp.velocity.y * 196.85);
    this.telemetry.aoaDeg = Number(aoaDeg.toFixed(1));
    this.telemetry.sideslipDeg = Number(THREE.MathUtils.radToDeg(betaRad).toFixed(1));
    this.telemetry.gForce = Number(gForce.toFixed(1));
    this.telemetry.pitchDeg = Number(THREE.MathUtils.radToDeg(eulerYXZ.x).toFixed(1));
    this.telemetry.rollDeg = Number(THREE.MathUtils.radToDeg(-eulerYXZ.z).toFixed(1));
    this.telemetry.headingDeg = Math.round(headingDeg);
    this.telemetry.throttlePct = Math.round(effectivePower * 100);
    this.telemetry.afterburner = this.afterburner;
    this.telemetry.stallWarning = isStalling;
    this.telemetry.gearDown = this.gearDown;
    this.telemetry.gearDeploy = this.gearDeploy;
    this.telemetry.groundedGearCount = groundedGear;
    this.telemetry.liftN = Math.round(liftMag);
    this.telemetry.dragN = Math.round(dragMag);
    this.telemetry.thrustN = Math.round(thrustN);
    this.telemetry.wingIntegrityPct = Math.round(wingLossMult * 100);
  }

  _resolveAirframeCollisions(dt) {
    const vp = this.vp;
    let maxDv = 0;
    let bestNormal = null;
    let bestPlane = null;

    // 1. Unrestricted Free World Travel & Unlimited Sky Ceiling (ZERO artificial outer walls or height caps!)
    const bounceWall = (nx, nz, pen) => {
      vp.position.x += nx * pen;
      vp.position.z += nz * pen;
      const vn = vp.velocity.x * nx + vp.velocity.z * nz;
      if (vn < 0) {
        if (-vn > maxDv) {
          maxDv = -vn;
          bestNormal = new THREE.Vector3(nx, 0, nz);
        }
        vp.velocity.x += nx * (-1.35 * vn);
        vp.velocity.z += nz * (-1.35 * vn);
      }
    };

    // 2. Static concrete barrier blocks
    for (const b of this.facility.staticBlocks) {
      if (vp.position.y > b.h + 1.2) continue;
      const dx = vp.position.x - b.cx;
      const dz = vp.position.z - b.cz;
      const ox = b.hx + 2.4 - Math.abs(dx);
      const oz = b.hz + 2.4 - Math.abs(dz);
      if (ox > 0 && oz > 0) {
        if (ox < oz) bounceWall(Math.sign(dx) || 1, 0, ox);
        else bounceWall(0, Math.sign(dz) || 1, oz);
      }
    }

    // 3. Loop exterior shell, guardrails & Speedway SAFER wall
    const loopRes = this.facility.resolveLoopSolidContainment(vp.position, vp.velocity, vp.angularVelocity, vp.quaternion);
    if (loopRes.hitWall && loopRes.impactDv > maxDv) {
      maxDv = loopRes.impactDv;
      bestNormal = loopRes.impactNormal;
    }

    // 4. 6-Plane Airframe vs Ground/Bridge/Summit Surface Contact (wingtip clip, belly slam, nose strike, canopy scrape!)
    for (const ap of this.airframePts) {
      if (ap.plane === 'left' && this.damage.leftWingLost) continue;
      if (ap.plane === 'right' && this.damage.rightWingLost) continue;
      const rWorld = ap.pt.clone().applyQuaternion(vp.quaternion);
      const worldPt = vp.position.clone().add(rWorld);
      const surf = this.facility.sampleSupportSurface(worldPt.x, worldPt.y, worldPt.z);
      const pen = surf.height - worldPt.y;
      if (pen > 0) {
        const n = surf.normal;
        vp.position.addScaledVector(n, pen * 0.72);
        const vPt = vp.velocity.clone().add(new THREE.Vector3().crossVectors(vp.angularVelocity, rWorld));
        const vn = vPt.dot(n);
        if (vn < 0) {
          if (-vn > maxDv) {
            maxDv = -vn;
            bestNormal = n.clone();
            bestPlane = ap.plane;
          }
          vp.velocity.addScaledVector(n, -1.18 * vn);
          // Kinetic fuselage ground-skid friction strictly governed by surface mu_surface (0.01 ice -> 10.00 super-grip)!
          const muSkid = THREE.MathUtils.clamp(surf.mu * (vp.customs.tireGripMult ?? 1.0), 0.02, 4.0);
          const damp = Math.exp(-3.6 * muSkid * dt);
          vp.velocity.x *= damp;
          vp.velocity.z *= damp;
          vp.angularVelocity.multiplyScalar(Math.exp(-4.5 * dt));
        }
      }
    }

    return { impactDv: maxDv, impactNormal: bestNormal, plane: bestPlane };
  }
}
