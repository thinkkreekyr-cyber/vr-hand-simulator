import * as THREE from 'three';
import { FACILITY_HALF_SIZE } from './testFacility.js';
import { WORLD, weatherGrip, windAt, windy } from './worldPhysics.js';

/** Grip against tread temperature: a little down when cold, best at 65-110 C, greasy when overheated. */
export function tyreTempGrip(t) {
  if (t < 65) return 0.96 + 0.04 * Math.max(0, t) / 65;
  if (t < 110) return 1;
  return Math.max(0.74, 1 - (t - 110) * 0.0032);
}

const LBS_TO_KG = 0.45359237;
const BASE_WEIGHT_LBS = 3300.0;
const BASE_MASS_KG = BASE_WEIGHT_LBS * LBS_TO_KG; // 1496.8548 kg

export const DEFAULT_CUSTOMS = {
  weightLbs: 3300,
  tireGripMult: 1.00,
  frontGripMult: 1.00,
  rearGripMult: 1.00,
  turboMaxPsi: 14,          // 0 PSI (NA) .. 45 PSI (Stage 4 Twin-Turbo)
  finalDrive: 3.55,         // 2.40 (Tall) .. 4.80 (Short Accel)
  brakeForcePct: 100,       // 50% .. 250%
  brakeBiasFront: 0.62,     // 0.30 .. 0.85
  frontDriveSplit: 0.50,    // 1.00 = 100% FWD, 0.50 = 50/50 4WD (Default), 0.00 = 100% RWD
  wheelTurnSpeedDeg: 1440,  // 480 .. 2400°/s
  maxFrontTireDeg: 30,      // 20° .. 45°
  rideHeightOffset: 0.00,   // -0.15m .. +0.35m
  springStiffnessMult: 1.00,// 0.50 .. 2.20
  damperReboundMult: 1.00,  // 0.50 .. 2.20
  comHeightOffset: 0.00,    // -0.25m .. +0.30m
  paintColor: '#1d4ed8',
  paintFinish: 'gloss',     // 'gloss' | 'matte' | 'pearl' | 'chrome' | 'carbon'
  rimColor: '#94a3b8',
  caliperColor: '#ef4444',
  windowTint: 0.72,
  underglowColor: '#38bdf8',
  underglowEnabled: true,
  // Tri-Form Jet, Mecha & Omni-Planar Destruction Customs
  jetWingArea: 22.0,        // 12 .. 36 m^2
  jetThrustMult: 1.25,      // 0.50 .. 3.00x
  mechaServoSpeed: 1.15,    // 0.50 .. 2.50x
  mechaJumpPower: 1.20,     // 0.50 .. 2.50x
  topSpeedCar: 220,         // mph cap per form (Customs)
  topSpeedBoat: 60,
  topSpeedJet: 900,
  topSpeedMecha: 90,
  panelFragility: 1.15,     // 0.30 .. 3.00x
  reassemblyDelaySec: 1.8,  // 0.5 .. 10.0 s
};

export const CUSTOMS_PRESETS = {
  street: {
    ...DEFAULT_CUSTOMS,
    weightLbs: 3300,
    tireGripMult: 1.00,
    turboMaxPsi: 14,
    finalDrive: 3.55,
    frontDriveSplit: 0.50,
    wheelTurnSpeedDeg: 1440,
    maxFrontTireDeg: 30,
    paintColor: '#1d4ed8',
    paintFinish: 'gloss',
    underglowColor: '#38bdf8',
  },
  featherweight: {
    ...DEFAULT_CUSTOMS,
    weightLbs: 1000,
    tireGripMult: 1.85,
    turboMaxPsi: 24,
    finalDrive: 4.10,
    frontDriveSplit: 0.45,
    wheelTurnSpeedDeg: 1800,
    maxFrontTireDeg: 36,
    rideHeightOffset: -0.10,
    springStiffnessMult: 1.35,
    comHeightOffset: -0.16,
    paintColor: '#ef4444',
    paintFinish: 'pearl',
    rimColor: '#f8fafc',
    caliperColor: '#fbbf24',
    underglowColor: '#f43f5e',
  },
  supergrip: {
    ...DEFAULT_CUSTOMS,
    weightLbs: 2650,
    tireGripMult: 3.50,
    turboMaxPsi: 45,
    finalDrive: 3.90,
    brakeForcePct: 210,
    frontDriveSplit: 0.50,
    wheelTurnSpeedDeg: 2100,
    maxFrontTireDeg: 38,
    rideHeightOffset: -0.12,
    springStiffnessMult: 1.55,
    damperReboundMult: 1.40,
    comHeightOffset: -0.20,
    paintColor: '#18181b',
    paintFinish: 'carbon',
    rimColor: '#fbbf24',
    caliperColor: '#fbbf24',
    underglowColor: '#fbbf24',
  },
  juggernaut: {
    ...DEFAULT_CUSTOMS,
    weightLbs: 10000,
    tireGripMult: 1.40,
    turboMaxPsi: 42,
    finalDrive: 4.35,
    brakeForcePct: 225,
    frontDriveSplit: 0.50,
    wheelTurnSpeedDeg: 1200,
    maxFrontTireDeg: 32,
    rideHeightOffset: 0.24,
    springStiffnessMult: 1.25,
    damperReboundMult: 1.30,
    comHeightOffset: -0.08,
    paintColor: '#334155',
    paintFinish: 'matte',
    rimColor: '#475569',
    caliperColor: '#f97316',
    underglowColor: '#f97316',
  },
};

/**
 * Strictly Newtonian 6-DOF 4-Wheel-Drive Rigid-Body Vehicle Physics Engine (120 Hz):
 *   - 100% Deterministic Friction: μ_total = μ_surface × μ_tire × μ_axle (0.01 to 50.0+ stable!)
 *   - Live Vehicle Customs scaling: 1,000–10,000 lbs true mass, inertia tensor, springs, dampers & CoM
 *   - True 4WD Center Differential Split (default 50/50 Front/Rear) + 6-Speed P/R/N/D/M Gearbox
 *   - Dynamic Turbocharger Boost (0–45 PSI) with simultaneous W+S opposing torque support
 *   - Zero damage / zero smoke / zero road magnetism / realistic flipped roof Coulomb friction
 */
export class VehiclePhysics {
  constructor(facility) {
    this.facility = facility;
    this.customs = { ...DEFAULT_CUSTOMS };

    // Chassis geometry
    this.wheelbase = 2.72;
    this.trackWidth = 1.64;
    this.Lf = 1.3056;
    this.Lr = 1.4144;
    this.halfW = this.trackWidth * 0.5;
    this.mountY = 0.12;
    this.baseRestLen = 0.44;
    this.restLen = 0.44;
    this.maxTravel = 0.24;
    this.wheelRadius = 0.34;
    this.wheelInertia = 1.18;

    // Base Pacejka parameters: stiff zero-slip cornering bite, lateral capacity STRICTLY equal to longitudinal (μ_total * F_z)!
    this.loadSens = 0.045;
    this.Bx = 13.5; this.Cx = 1.48; this.Ex = 0.15;
    this.By = 22.0; this.Cy = 1.32; this.Ey = -0.35;

    // 6-Speed Gearbox + Reverse + Neutral: [R, N, 1, 2, 3, 4, 5, 6]
    this.gearRatios = [-3.15, 0, 3.65, 2.48, 1.78, 1.32, 1.02, 0.80];
    this.finalDrive = this.customs.finalDrive;
    this.driveMode = 'D'; // 'P' | 'R' | 'N' | 'D' (Auto 1-6) | 'M' (Manual 1-6)
    this.gearIndex = 2;
    this.engineRpm = 900;
    this.boostPsi = 0;
    this.nosFuel = 1.0; // Recharging Nitrous Oxide tank (0..1)
    // Garage upgrades (multipliers) and slipstream (0..1 share of drag removed by the car ahead)
    this.upg = { engine: 1, grip: 1, brake: 1, nos: 1, aero: 1, armor: 1 };
    this.draft = 0;
    this.nosActive = false;

    // 8 rigid chassis body collision corners (4 roof + 4 bumper)
    this.bodyCorners = [
      new THREE.Vector3(-0.76,  0.94, -1.05),
      new THREE.Vector3( 0.76,  0.94, -1.05),
      new THREE.Vector3(-0.76,  0.94,  1.25),
      new THREE.Vector3( 0.76,  0.94,  1.25),
      new THREE.Vector3(-0.88, -0.14, -2.08),
      new THREE.Vector3( 0.88, -0.14, -2.08),
      new THREE.Vector3(-0.88, -0.14,  2.14),
      new THREE.Vector3( 0.88, -0.14,  2.14),
      // Mid-belly points: with wheels knocked off on a hill crest the floorpan rests on the ground
      // instead of the middle of the car sinking into it.
      new THREE.Vector3(-0.82, -0.14,  0.05),
      new THREE.Vector3( 0.82, -0.14,  0.05),
    ];

    this._baseCorners = this.bodyCorners.map((c) => c.clone());

    this.position = new THREE.Vector3();
    this.quaternion = new THREE.Quaternion();
    this.velocity = new THREE.Vector3();
    this.angularVelocity = new THREE.Vector3();

    this.inertiaLocal = new THREE.Vector3();
    this.invInertiaLocal = new THREE.Vector3();

    // Per-wheel runtime state [FL, FR, RL, RR] — True 50/50 4WD default
    this.wheels = [
      { id: 'FL', isFront: true,  driveSplit: 0.25, localMount: new THREE.Vector3(-this.halfW, this.mountY, -this.Lf), k: 36000 },
      { id: 'FR', isFront: true,  driveSplit: 0.25, localMount: new THREE.Vector3( this.halfW, this.mountY, -this.Lf), k: 36000 },
      { id: 'RL', isFront: false, driveSplit: 0.25, localMount: new THREE.Vector3(-this.halfW, this.mountY,  this.Lr), k: 33000 },
      { id: 'RR', isFront: false, driveSplit: 0.25, localMount: new THREE.Vector3( this.halfW, this.mountY,  this.Lr), k: 33000 },
    ].map((w) => ({
      ...w,
      steerRad: 0,
      omega: 0,
      spinAngle: 0,
      compression: 0.105,
      prevCompression: 0.105,
      normalLoad: 0,
      grounded: true,
      detached: false,
      slipRatio: 0,
      slipAngleDeg: 0,
      contactPoint: new THREE.Vector3(),
      hubLocalY: this.mountY - (this.restLen - 0.105),
      muSurf: 1.00,
      muTotal: 1.00,
      crr: 0.014,
    }));

    // Live Telemetry, Crash Impulse & Jump Distance Tracking
    this.speedMps = 0;
    this.forwardSpeedMps = 0;
    this.currentZone = 'CENTRAL PROVING HUB';
    this.currentMuSurface = 1.00;
    this.currentMuTotal = 1.00;
    this.currentMu = 1.00;
    this.onLoop = false;
    this.isFlipped = false;
    this.airborneCount = 0;
    this.wallHitTimer = 0;
    this.effectiveComY = 0;
    this.lastImpactEvent = null; // { dv, impulseNs, carPos, carVel }
    this.crashThresholdDv = 7.5; // High-impulse threshold J_crash / m (~17 MPH sudden collision detaches parts!)
    this._airborneActive = false;
    this._jumpStartPos = new THREE.Vector3();
    this._jumpStartY = 0;
    this._jumpPeakRelH = 0;
    this._jumpAirtime = 0;
    this.lastJumpPopup = null; // { distM, distFt, peakM, peakFt, airtimeSec, id }
    this._jumpSeq = 0;

    this._matRot = new THREE.Matrix3();
    this._matRotT = new THREE.Matrix3();
    this._invIWorld = new THREE.Matrix3();
    this._IWorld = new THREE.Matrix3();
    this._forceNet = new THREE.Vector3();
    this._torqueNet = new THREE.Vector3();

    this.applyCustoms(DEFAULT_CUSTOMS);
    this.reset();
  }

  /**
   * Chassis geometry for the selected body: axle positions, track, tyre radius and the body's collision
   * corners. The mount height moves with the tyre radius so every body still rests on its suspension with
   * the rig origin at the same height above the road.
   */
  /** Inertia from the real mass and size (a box roughly the size of the car), not a fixed GT number. */
  _updateInertia() {
    if (!this.mass) return;
    const len = (this.wheelbase || 2.72) * 1.65, wid = (this.trackWidth || 1.64) * 1.18, hgt = 1.25 + Math.max(0, (this.wheelRadius || 0.34) - 0.34) * 2.2;
    const m = this.mass, k = 1 / 12;
    // x = pitch, y = yaw, z = roll; 1.15 accounts for mass sitting at the ends (engine, axles)
    this.inertiaLocal.set(k * m * (len * len + hgt * hgt) * 1.15, k * m * (len * len + wid * wid) * 1.15, k * m * (wid * wid + hgt * hgt));
    this.invInertiaLocal.set(1 / this.inertiaLocal.x, 1 / this.inertiaLocal.y, 1 / this.inertiaLocal.z);
    // wheel + tyre spin inertia grows with wheel size and vehicle weight
    this.wheelInertia = 1.18 * Math.sqrt(m / BASE_MASS_KG) * ((this.wheelRadius || 0.34) / 0.34) ** 2;
  }

  setLayout({ Lf = 1.3056, Lr = 1.4144, track = 1.64, radius = 0.34, cornerScale = null } = {}) {
    this.Lf = Lf; this.Lr = Lr; this.wheelbase = Lf + Lr;
    this.trackWidth = track; this.halfW = track * 0.5;
    this.wheelRadius = radius;
    this.mountY = 0.12 + (radius - 0.34);
    for (const w of this.wheels) {
      const sx = w.id[1] === 'L' ? -1 : 1;
      w.localMount.set(sx * this.halfW, this.mountY, w.isFront ? -Lf : Lr);
      w.hubLocalY = this.mountY - (this.restLen - w.compression);
    }
    this._updateInertia();
    const [cx, cy, cz] = cornerScale || [1, 1, 1];
    this.bodyCorners = this._baseCorners.map((c) => new THREE.Vector3(c.x * cx, c.y > 0 ? c.y * cy : c.y, c.z * cz));
  }

  /**
   * Live Newtonian Customs Re-parameterization (1,000–10,000 lbs true mass, inertia, springs, dampers, 4WD, turbo).
   */
  applyCustoms(partial) {
    Object.assign(this.customs, partial);
    const c = this.customs;

    // 1. Variable Vehicle Weight (1,000 lbs .. 10,000 lbs) -> Exact mass m & 3D inertia tensor I
    c.weightLbs = THREE.MathUtils.clamp(Number(c.weightLbs) || BASE_WEIGHT_LBS, 1000, 40000);
    this.weightLbs = c.weightLbs;
    this.mass = c.weightLbs * LBS_TO_KG;
    this.invMass = 1.0 / this.mass;

    const massScale = this.mass / BASE_MASS_KG;
    const sqrtMass = Math.sqrt(massScale);

    this._updateInertia();
    // Heavier vehicles carry bigger engines: torque grows a little slower than weight.
    this.engineScale = c.engineScale ?? Math.pow(massScale, 0.85);
    this.nominalLoad = (this.mass * 9.81) * 0.25;

    // 2. Proportional Suspension Scaling + Manual Customs Overrides
    const springMult = THREE.MathUtils.clamp(c.springStiffnessMult, 0.5, 2.2);
    const dampMult = THREE.MathUtils.clamp(c.damperReboundMult, 0.5, 2.2);
    this.kFront = 36500.0 * massScale * springMult;
    this.kRear = 33500.0 * massScale * springMult;
    this.bComp = 3250.0 * sqrtMass * dampMult;
    this.bReb = 4350.0 * sqrtMass * dampMult;
    this.kArbFront = 15000.0 * massScale * springMult;
    this.kArbRear = 12500.0 * massScale * springMult;
    this.kBumpstop = 210000.0 * massScale;

    this.wheels[0].k = this.kFront;
    this.wheels[1].k = this.kFront;
    this.wheels[2].k = this.kRear;
    this.wheels[3].k = this.kRear;

    // 3. Ride Height & Weight-Coupled Center-of-Mass / Rollover Physics:
    //    Heavy builds (6,000-10,000 lbs) carry low-slung chassis ballast + massive gravitational load (F_z = mg),
    //    pinning tires firmly into asphalt against inside-wheel lift.
    //    Lightweight builds (1,000-2,500 lbs) sit higher with lower gravitational restoring moment, naturally
    //    allowing inside-wheel lift & rollover in extreme high-G high-friction turns unless CoM is lowered!
    const rideOff = THREE.MathUtils.clamp(c.rideHeightOffset, -0.15, 0.35);
    this.restLen = this.baseRestLen + rideOff;
    this.maxTravel = 0.24 + Math.max(0, rideOff * 0.45);
    this.comHeightOffset = THREE.MathUtils.clamp(c.comHeightOffset, -0.25, 0.30);
    const weightBallastShift = -0.16 * THREE.MathUtils.clamp((c.weightLbs - 3300) / 6700, -0.45, 1.0);
    this.effectiveComY = this.comHeightOffset + weightBallastShift + rideOff * 0.35;

    // 4. Drivetrain 4WD Split & Final Drive
    const fSplit = THREE.MathUtils.clamp(c.frontDriveSplit, 0.0, 1.0);
    const rSplit = 1.0 - fSplit;
    this.wheels[0].driveSplit = fSplit * 0.5;
    this.wheels[1].driveSplit = fSplit * 0.5;
    this.wheels[2].driveSplit = rSplit * 0.5;
    this.wheels[3].driveSplit = rSplit * 0.5;

    this.finalDrive = THREE.MathUtils.clamp(c.finalDrive, 2.2, 5.2);

    // Immediately refresh combined friction telemetry even if flipped or airborne!
    this.currentMuTotal = this.currentMuSurface * THREE.MathUtils.clamp(c.tireGripMult, 0.10, 5.00);
    this.currentMu = this.currentMuTotal;
  }

  getEffectiveCrashThreshold() {
    const frag = THREE.MathUtils.clamp(this.customs.panelFragility ?? 1.15, 0.3, 3.0);
    return this.crashThresholdDv / frag;
  }

  reset(x = 0, z = 135, yawRad = 0) {
    // Support elevated spawns like +56m Mountain Summit Plaza cleanly!
    const highProbe = this.facility.sampleSupportSurface(x, 120, z);
    const surf = highProbe.height > 1.0 ? highProbe : this.facility.sampleSurface(x, z);
    this.position.set(x, surf.height + 0.55 + Math.max(0, this.customs.rideHeightOffset * 0.5), z);
    this.quaternion.setFromEuler(new THREE.Euler(0, yawRad, 0, 'YXZ'));
    this.velocity.set(0, 0, 0);
    this.angularVelocity.set(0, 0, 0);
    this.driveMode = 'D';
    this.gearIndex = 2;
    this.engineRpm = 900;
    this.boostPsi = 0;
    this.nosFuel = 1.0;
    this.nosActive = false;
    this.speedMps = 0;
    this.forwardSpeedMps = 0;
    this.onLoop = false;
    this.isFlipped = false;
    this.wallHitTimer = 0;
    this._airborneActive = false;
    this._noJumpT = 1.0;
    this.lastImpactEvent = null;

    for (const w of this.wheels) {
      w.steerRad = 0;
      w.omega = 0;
      w.compression = 0.105;
      w.prevCompression = 0.105;
      w.normalLoad = this.nominalLoad;
      w.grounded = true;
      w.detached = false;
      w.hubLocalY = this.mountY - (this.restLen - 0.105);
      w.muSurf = surf.mu;
      w.muTotal = surf.mu * this.customs.tireGripMult;
    }
    this.currentZone = surf.zone;
    this.currentMuSurface = surf.mu;
    this.currentMuTotal = surf.mu * this.customs.tireGripMult;
    this.currentMu = this.currentMuTotal;
  }

  /** Rights the car upright at its current location with ZERO linear & angular velocity! */
  flipUpright() {
    const fwd = new THREE.Vector3(0, 0, -1).applyQuaternion(this.quaternion);
    const yaw = Math.atan2(-fwd.x, -fwd.z);
    this.quaternion.setFromEuler(new THREE.Euler(0, yaw, 0, 'YXZ'));
    // Find a level spot for all four wheels: try in place, then step sideways away from rails/edges.
    const right = new THREE.Vector3(1, 0, 0).applyQuaternion(this.quaternion).setY(0).normalize();
    const fwdFlat = new THREE.Vector3(-Math.sin(yaw), 0, -Math.cos(yaw));
    const probeY = this.position.y + 1.5;
    const levelAt = (px, pz) => {
      let lo = Infinity, hi = -Infinity;
      for (const [a, b] of [[-0.9, -1.4], [0.9, -1.4], [-0.9, 1.4], [0.9, 1.4], [0, 0]]) {
        const hx = px + right.x * a + fwdFlat.x * b, hz = pz + right.z * a + fwdFlat.z * b;
        const hgt = this.facility.sampleSupportSurface(hx, probeY, hz).height;
        lo = Math.min(lo, hgt); hi = Math.max(hi, hgt);
      }
      return { ok: hi - lo < 0.35, top: hi };
    };
    let best = null;
    for (const off of [0, 1.2, -1.2, 2.4, -2.4, 3.6, -3.6]) {
      const px = this.position.x + right.x * off, pz = this.position.z + right.z * off;
      const L = levelAt(px, pz);
      if (L.ok && L.top > probeY - 6) { best = { px, pz, top: L.top }; break; }
    }
    if (best) { this.position.x = best.px; this.position.z = best.pz; }
    const surf = this.facility.sampleSupportSurface(this.position.x, probeY, this.position.z);
    const ground = best ? Math.max(best.top, surf.height) : surf.height;
    this.position.y = Math.max(this.position.y + 0.3, ground + 0.75 + Math.max(0, this.customs.rideHeightOffset));
    this.velocity.set(0, 0, 0);
    this.angularVelocity.set(0, 0, 0);
    for (const w of this.wheels) w.omega = 0;
    this.isFlipped = false;
    // Wedged against a wall at an angle: let the walls push the upright car back out into free space.
    for (let i = 0; i < 4; i++) {
      try { this.facility.resolveLoopSolidContainment(this.position, this.velocity, this.angularVelocity, this.quaternion); } catch (e) { /* ignore */ }
      try { this._resolveRigidBarriers?.(); } catch (e) { /* ignore */ }
    }
    this.velocity.set(0, 0, 0);
    this._airborneActive = false;
    this._noJumpT = 1.0;
    this.lastImpactEvent = null;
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

  /** Manual gear shift (Q = down, E = up): steps smoothly through R <-> N <-> 1..6 */
  shiftGear(delta) {
    const next = THREE.MathUtils.clamp(this.gearIndex + delta, 0, 7);
    this.gearIndex = next;
    if (next === 0) this.driveMode = 'R';
    else if (next === 1) this.driveMode = 'N';
    else this.driveMode = 'M';
  }

  getPrimarySelector() {
    if (this.driveMode === 'P') return 'P';
    if (this.driveMode === 'R' || this.gearIndex === 0) return 'R';
    if (this.driveMode === 'N' || this.gearIndex === 1) return 'N';
    return 'D';
  }

  getActiveGearDigit() {
    if (this.driveMode === 'P') return 'P';
    if (this.driveMode === 'N' || this.gearIndex === 1) return 'N';
    if (this.driveMode === 'R' || this.gearIndex === 0) return 'R';
    return String(this.gearIndex - 1); // '1'..'6'
  }

  getGearLabel() {
    if (this.driveMode === 'P') return 'P';
    if (this.driveMode === 'N' || this.gearIndex === 1) return 'N';
    if (this.driveMode === 'R' || this.gearIndex === 0) return 'R';
    return `${this.driveMode === 'M' ? 'M' : 'D'}${this.gearIndex - 1}`;
  }

  _engineTorqueCurve(rpm) {
    const r = THREE.MathUtils.clamp(rpm, 850, 7800);
    const norm = (r - 850) / (7800 - 850);
    const bell = Math.sin(norm * Math.PI * 0.85 + 0.30);
    // Base naturally aspirated torque (~390..710 N·m) multiplied by live Turbo Boost (1.0x up to 3.5x at 45 PSI)
    const boostMult = 1.0 + (this.boostPsi / 45.0) * 2.5;
    return (395 + 315 * Math.max(0, bell)) * boostMult;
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
      return;
    }
    // Automatic 6-Speed Drive ('D'): only auto-reverses if brake held WITHOUT throttle (so W+S applies true opposing torques!)
    const fwd = this.forwardSpeedMps;
    if (brake > 0.15 && fwd < 0.5 && throttle < 0.05) {
      this.gearIndex = 0;
    } else if (throttle > 0.05 && this.gearIndex === 0) {
      // W while rolling backwards now drives forward (slows the car) instead of accelerating in reverse.
      this.gearIndex = 2;
    } else if (this.gearIndex >= 2) {
      const avgOmega =
        Math.abs((this.wheels[0].omega + this.wheels[1].omega + this.wheels[2].omega + this.wheels[3].omega) * 0.25);
      const ratio = this.gearRatios[this.gearIndex] * this.finalDrive;
      // Shift on real road speed, not spinning wheels: wheelspin on a steep ramp used to upshift
      // all the way to 7th at 0 mph, leaving the car stuck on the redline with no torque.
      const roadOmega = Math.abs(fwd) / Math.max(0.2, this.wheelRadius);
      const shiftOmega = Math.min(avgOmega, roadOmega * 1.15 + 3);
      const estRpm = (shiftOmega * ratio * 60) / (2 * Math.PI);
      if (estRpm > 6450 && this.gearIndex < 7) this.gearIndex += 1;
      else if (estRpm < 2150 && this.gearIndex > 2) this.gearIndex -= 1;
    }
  }

  applyBoostImpulse(boostMps) {
    const chassisFwd = new THREE.Vector3(0, 0, -1).applyQuaternion(this.quaternion).normalize();
    this.velocity.addScaledVector(chassisFwd, boostMps);
  }

  stepSubstep(dt, { flRad = 0, frRad = 0, throttle = 0, brake = 0, handbrake = false, nos = false }) {
    this.wheels[0].steerRad = flRad;
    this.wheels[1].steerRad = frRad;
    this.wheels[2].steerRad = 0;
    this.wheels[3].steerRad = 0;

    const mat4 = new THREE.Matrix4().makeRotationFromQuaternion(this.quaternion);
    this._matRot.setFromMatrix4(mat4);
    const chassisUp = new THREE.Vector3(0, 1, 0).applyQuaternion(this.quaternion).normalize();
    const chassisFwd = new THREE.Vector3(0, 0, -1).applyQuaternion(this.quaternion).normalize();
    const chassisDown = chassisUp.clone().negate();

    // Exact ground speed strictly from rigid-body linear velocity projected onto chassis forward axis
    this.forwardSpeedMps = this.velocity.dot(chassisFwd);
    this.speedMps = this.velocity.length();
    this._updateTransmission(throttle, brake);

    const activeRatio = this.gearRatios[this.gearIndex] * this.finalDrive;
    const avgWheelOmega =
      (this.wheels[0].omega * this.wheels[0].driveSplit +
        this.wheels[1].omega * this.wheels[1].driveSplit +
        this.wheels[2].omega * this.wheels[2].driveSplit +
        this.wheels[3].omega * this.wheels[3].driveSplit);
    const rawRpm = Math.abs((avgWheelOmega * activeRatio * 60) / (2 * Math.PI));
    const revFloor = 900 + throttle * (brake > 0.05 ? 3600 : 2100);
    const targetRpm = THREE.MathUtils.clamp(Math.max(revFloor, rawRpm), 850, 7600);
    this.engineRpm = THREE.MathUtils.lerp(this.engineRpm, targetRpm, 1 - Math.exp(-16 * dt));

    // Dynamic Turbocharger Boost Spool Simulation (0 PSI NA .. 45 PSI Stage 4 Twin-Turbo)
    const maxPsi = THREE.MathUtils.clamp(this.customs.turboMaxPsi, 0, 45);
    const rpmSpool = THREE.MathUtils.clamp((this.engineRpm - 1800) / 3600, 0, 1);
    const targetPsi = maxPsi > 0 && throttle > 0.05 ? maxPsi * throttle * (0.22 + 0.78 * rpmSpool) : 0;
    const spoolRate = targetPsi > this.boostPsi ? (3.2 + maxPsi * 0.06) : 11.0;
    this.boostPsi = THREE.MathUtils.lerp(this.boostPsi, targetPsi, 1 - Math.exp(-spoolRate * dt));

    let driveTorqueTotal = 0;
    if (this.gearIndex === 1 || this.driveMode === 'P') {
      driveTorqueTotal = 0;
    } else if (this.gearIndex === 0) {
      const revPedal =
        this.driveMode === 'R'
          ? throttle
          : (brake > 0.1 && throttle < 0.05 && this.forwardSpeedMps <= 0.6 ? brake : 0);
      driveTorqueTotal = -revPedal * 480 * Math.abs(activeRatio) * (1.0 + (this.boostPsi / 45.0) * 1.2) * 0.68;
    } else {
      driveTorqueTotal = throttle * this._engineTorqueCurve(this.engineRpm) * activeRatio * 0.86 * (this.engineScale || 1) * this.upg.engine;
    }

    const bumpDamp = this.onLoop ? 1.55 : 1.0;
    const maxRay = this.restLen + this.wheelRadius;
    let groundedCount = 0;
    let loopCount = 0;
    let muSurfSum = 0;
    let muTotSum = 0;
    let zoneSample = this.currentZone;

    const tireBaseMult = THREE.MathUtils.clamp(this.customs.tireGripMult, 0.10, 5.00);
    const frontMult = THREE.MathUtils.clamp(this.customs.frontGripMult, 0.40, 2.00);
    const rearMult = THREE.MathUtils.clamp(this.customs.rearGripMult, 0.40, 2.00);

    for (let i = 0; i < 4; i++) {
      const w = this.wheels[i];
      if (w.detached) {
        w.grounded = false;
        w.prevCompression = w.compression;
        w.compression = 0;
        w.hubLocalY = this.mountY - this.restLen;
        w._rawSuspForce = 0;
        w.normalLoad = 0;
        w.omega = 0;
        continue;
      }
      const worldMount = w.localMount.clone().applyQuaternion(this.quaternion).add(this.position);
      const hit = this.facility.sampleWheelContact(worldMount, chassisUp, chassisDown, maxRay, this.restLen);
      w.muSurf = hit.mu * weatherGrip(this.speedMps);
      w.crr = hit.crr || 0.015;
      const axleMult = w.isFront ? frontMult : rearMult;
      w.muTotal = w.muSurf * tireBaseMult * axleMult * this.upg.grip;

      if (hit.hit) {
        w.grounded = true;
        groundedCount += 1;
        muSurfSum += w.muSurf;
        muTotSum += w.muTotal;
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
        const fBump = (hit.isLoop ? 160000 * (this.mass / BASE_MASS_KG) : this.kBumpstop) * bumpEx * bumpEx;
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
    if (this._noJumpT > 0) this._noJumpT -= dt;
    this.onLoop = loopCount > 0;
    if (groundedCount > 0) {
      this.currentMuSurface = muSurfSum / groundedCount;
      this.currentMuTotal = muTotSum / groundedCount;
      this.currentMu = this.currentMuTotal;
      this.currentZone = zoneSample;
    } else {
      this.currentZone = 'AIRBORNE';
    }

    // Track real Mega-Jump Launch -> Peak Height -> Airtime -> Landing Distance!
    const anyDetached = this.wheels.some((w) => w.detached);
    if (anyDetached || this.onLoop) { this._noJumpT = Math.max(this._noJumpT || 0, 0.6); }
    if (this.airborneCount === 4 && !this.onLoop && !anyDetached) {
      if (!this._airborneActive) {
        this._airborneActive = true;
        this._jumpStartPos.copy(this.position);
        this._jumpStartY = this.facility.sampleSurface(this.position.x, this.position.z).height;
        this._jumpPeakRelH = 0;
        this._jumpAirtime = 0;
        this._jumpLaunchSpd = Math.hypot(this.velocity.x, this.velocity.z);
        this._jumpMaxSpd = this._jumpLaunchSpd;
        this._jumpLaunchFwd = this.forwardSpeedMps;
      }
      this._jumpAirtime += dt;
      this._jumpMaxSpd = Math.max(this._jumpMaxSpd || 0, Math.hypot(this.velocity.x, this.velocity.z));
      const groundHere = this.facility.sampleSurface(this.position.x, this.position.z).height;
      this._jumpPeakRelH = Math.max(this._jumpPeakRelH, this.position.y - Math.min(this._jumpStartY, groundHere));
    } else if (this._airborneActive && groundedCount >= 2) {
      if (this._jumpAirtime >= 0.45) {
        const distM = Math.hypot(this.position.x - this._jumpStartPos.x, this.position.z - this._jumpStartPos.z);
        // A real jump: launched with speed, and the distance matches what that speed could cover
        // (wall-wedge pops and teleports/resets no longer count as MEGA JUMPS).
        // Real jumps only: real speed at take-off (forwards), real height and real airtime.
        const plausible = (this._jumpLaunchSpd || 0) > 10 && (this._jumpLaunchFwd || 0) > 8
          && this._jumpPeakRelH >= 1.2 && this._jumpAirtime >= 0.6
          && distM <= (this._jumpMaxSpd || 0) * this._jumpAirtime * 1.25 + 3 && !(this._noJumpT > 0);
        if (distM >= 12.0 && plausible) {
          this._jumpSeq += 1;
          this.lastJumpPopup = {
            id: this._jumpSeq,
            distM: Number(distM.toFixed(1)),
            distFt: Math.round(distM * 3.28084),
            peakM: Number(this._jumpPeakRelH.toFixed(1)),
            peakFt: Math.round(this._jumpPeakRelH * 3.28084),
            airtimeSec: Number(this._jumpAirtime.toFixed(2)),
          };
        }
      }
      this._airborneActive = false;
    }

    const arbF = this.kArbFront * (this.wheels[0].compression - this.wheels[1].compression);
    const arbR = this.kArbRear * (this.wheels[2].compression - this.wheels[3].compression);
    const arbForces = [arbF, -arbF, arbR, -arbR];

    // === FORCE & TORQUE ACCUMULATION ===
    this._forceNet.set(0, -WORLD.g * this.mass, 0);
    this._torqueNet.set(0, 0, 0);

    // Nitrous Oxide Thrust Boost (Hold Shift!): clean longitudinal thrust + recharging tank!
    if (nos && this.nosFuel > 0.02 && !this.isFlipped && this.driveMode !== 'P') {
      this.nosActive = true;
      this.nosFuel = Math.max(0, this.nosFuel - (0.26 / this.upg.nos) * dt);
      const nosThrust = 14.5 * this.mass * this.upg.nos;
      this._forceNet.addScaledVector(chassisFwd, nosThrust);
    } else {
      this.nosActive = false;
      this.nosFuel = Math.min(1.0, this.nosFuel + 0.14 * dt);
    }

    const speedSq = this.velocity.lengthSq();
    if (speedSq > 0.01) {
      const dragMag = 0.5 * 1.225 * 0.62 * speedSq * (1 - 0.55 * this.draft);
      this._forceNet.addScaledVector(this.velocity, -dragMag / Math.sqrt(speedSq));
      // Progressive aerodynamic downforce smoothly capped to avoid bumpstop chatter at 250+ MPH!
      const downMag = Math.min(2600 * (this.mass / BASE_MASS_KG), 0.5 * 1.225 * 0.36 * this.upg.aero * (1 - 0.35 * this.draft) * this.forwardSpeedMps * this.forwardSpeedMps);
      this._forceNet.addScaledVector(chassisUp, -downMag);
    }

    // Wind and tornado: F = 1/2 rho Cd A |v| v with the side / floor area of the body
    if (windy()) {
      const wv = windAt(this.position.x, this.position.y, this.position.z, this._wind || (this._wind = new THREE.Vector3()));
      const area = 3.2 * Math.cbrt(this.mass / BASE_MASS_KG), m = wv.length();
      // the push fades as the car itself reaches wind speed
      const k = 0.5 * 1.225 * 1.1 * area * Math.max(0, 1 - this.velocity.dot(wv) / Math.max(1, m * m));
      const cap = this.mass * 30; // N: keeps an extreme gust from exploding the integrator
      this._forceNet.x += THREE.MathUtils.clamp(k * m * wv.x, -cap, cap);
      this._forceNet.y += THREE.MathUtils.clamp(k * 2.4 * m * wv.y, -cap, cap);
      this._forceNet.z += THREE.MathUtils.clamp(k * m * wv.z, -cap, cap);
      if (WORLD.vortex && m > 30) this._torqueNet.y -= k * m * m * 0.12;
    }

    // Center & axle limited-slip differentials for balanced 4WD traction
    const lsdFront = THREE.MathUtils.clamp((this.wheels[1].omega - this.wheels[0].omega) * 18.0, -320, 320);
    const lsdRear = THREE.MathUtils.clamp((this.wheels[3].omega - this.wheels[2].omega) * 22.0, -380, 380);
    const brakeScale = (THREE.MathUtils.clamp(this.customs.brakeForcePct, 50, 250) / 100.0) * (this.mass / BASE_MASS_KG) * this.upg.brake;
    const brakeBiasF = THREE.MathUtils.clamp(this.customs.brakeBiasFront, 0.30, 0.85);

    for (let i = 0; i < 4; i++) {
      const w = this.wheels[i];
      let tDrive = driveTorqueTotal * w.driveSplit;
      if (i === 0) tDrive += lsdFront * this.customs.frontDriveSplit;
      if (i === 1) tDrive -= lsdFront * this.customs.frontDriveSplit;
      if (i === 2) tDrive += lsdRear * (1 - this.customs.frontDriveSplit);
      if (i === 3) tDrive -= lsdRear * (1 - this.customs.frontDriveSplit);

      // Traction control (like a real TCS): trims drive torque on a wheel that is spinning past ~10% slip,
      // so full throttle at speed can't light up the rears and spin the car. Off with customs.tractionControl = false.
      // Trimmed per axle (both wheels alike) so it never pushes one side harder and yaws the car.
      if (this.customs.tractionControl !== false && tDrive > 0 && Math.abs(this.forwardSpeedMps) > 3) {
        const pair = this.wheels.filter((q) => q.isFront === w.isFront);
        const over = Math.max(...pair.map((q) => (q.grounded ? q.slipRatio || 0 : 0))) - 0.06;
        if (over > 0) tDrive *= Math.max(0.15, 1 - over * 6);
      }
      const isParked = this.driveMode === 'P';
      // Simultaneous W+S applies TRUE opposing drive torque AND mechanical brake torque!
      const autoReversing = this.driveMode === 'D' && this.gearIndex === 0 && throttle < 0.05 && this.forwardSpeedMps <= 0.4;
      const serviceBrake = isParked ? 1.0 : (autoReversing ? 0 : brake);
      const axleBrakeBias = w.isFront ? brakeBiasF : (1.0 - brakeBiasF);
      let tBrake = serviceBrake * 4200.0 * brakeScale * axleBrakeBias;
      if (handbrake && !w.isFront) tBrake += 5200.0 * (this.mass / BASE_MASS_KG);
      if (isParked) tBrake = 6500.0 * (this.mass / BASE_MASS_KG);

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

      // Apply Weight-Coupled + Customs Center-of-Mass Height Offset to contact lever arm
      const rCp = w.contactPoint.clone().sub(this.position);
      rCp.addScaledVector(chassisUp, -this.effectiveComY);

      const vCp = this.velocity.clone().add(new THREE.Vector3().crossVectors(this.angularVelocity, rCp));
      const vx = vCp.dot(uT);
      const vr = vCp.dot(wT);

      const vDenom = Math.max(Math.abs(vx), 0.65);
      const kappa = THREE.MathUtils.clamp((w.omega * this.wheelRadius - vx) / vDenom, -1.6, 1.6);
      const alpha = Math.atan2(vr, vDenom);
      w.slipRatio = kappa;
      w.slipAngleDeg = THREE.MathUtils.radToDeg(alpha);

      const loadRatio = (fNormal - this.nominalLoad) / Math.max(1, this.nominalLoad);
      const loadFactor = THREE.MathUtils.clamp(1.0 - this.loadSens * loadRatio, 0.80, 1.15);

      // 100% Deterministic Zero-Slip Lateral Grip STRICTLY EQUAL to longitudinal wheel traction:
      // F_lateral_max = F_longitudinal_max = μ_total * F_z (no artificial lateral reduction!)
      const muEff = Math.max(0.005, w.muTotal);
      const fMaxX = Math.max(1e-3, muEff * loadFactor * fNormal * tyreTempGrip(w.temp ?? 60));
      const fMaxY = fMaxX;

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

      // Implicit low-speed/extreme-μ stability clamp (guarantees rock-solid physics even at μ=50.0 & 1,000 lbs!)
      const maxLateralStopForce = (this.mass * 0.24 * Math.abs(vr)) / dt;
      if (Math.abs(fy) > maxLateralStopForce && Math.abs(vr) < 4.0) {
        fy = -Math.sign(vr) * Math.min(Math.abs(fy), maxLateralStopForce);
      }

      if (Math.abs(vx) < 0.35 && Math.abs(vr) < 0.35 && throttle < 0.02 && ((brake > 0.05 && !autoReversing) || handbrake || isParked)) {
        const stopGain = Math.min(2600 * (this.mass / BASE_MASS_KG), (this.mass * 0.22) / dt);
        fx = THREE.MathUtils.clamp(-vx * stopGain, -fMaxX, fMaxX);
        fy = THREE.MathUtils.clamp(-vr * stopGain, -fMaxY, fMaxY);
      }

      // Tyre temperature: slip work heats the tread, flexing adds a little, airflow and water cool it.
      const slipW = Math.abs(fx * (w.omega * this.wheelRadius - vx)) + Math.abs(fy * vr) + fNormal * 0.008 * Math.abs(vx);
      const heatCap = 2600 * (this.mass / BASE_MASS_KG);
      w.temp = (w.temp ?? 60) + dt * (Math.min(slipW, 90000 * this.mass / BASE_MASS_KG) * 0.45 / heatCap - ((w.temp ?? 60) - 22) * (0.004 + 0.0005 * Math.abs(vx)) * (1 + 3 * WORLD.wet));
      w.temp = THREE.MathUtils.clamp(w.temp, 0, 220);

      const fRoll = -(w.crr || 0.015) * fNormal * Math.tanh(vx / 0.55);

      const tTire = fx * this.wheelRadius;
      const brakeSign = Math.abs(w.omega) > 0.05 ? Math.sign(w.omega) : Math.sign(vx);
      const tNet = tDrive - brakeSign * tBrake - tTire;
      const nextOmega = w.omega + (tNet / this.wheelInertia) * dt;
      if (tBrake > 0 && Math.abs(tDrive) < 10 && Math.sign(nextOmega) !== Math.sign(w.omega) && Math.abs(w.omega) < 4) {
        w.omega = 0;
      } else {
        w.omega = THREE.MathUtils.clamp(nextOmega, (this.gearIndex === 0 && tDrive < 0) ? Math.min(-42, w.omega) : -120, 320); // reverse tops out near 32 mph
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
    this.angularVelocity.multiplyScalar(Math.exp(-0.24 * dt));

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

    const crashThresh = this.getEffectiveCrashThreshold();
    const loopRes = this.facility.resolveLoopSolidContainment(this.position, this.velocity, this.angularVelocity, this.quaternion);
    if (loopRes.hitWall) {
      this.wallHitTimer = 0.45;
      if (loopRes.impactDv >= crashThresh) {
        this._recordCrashImpact(loopRes.impactDv, loopRes.impactNormal, null);
      }
    }

    this._loopSmooth = !!loopRes.loopBottomZone || this._loopExitGrace > 0.3;
    const bodyRes = this._resolveChassisBodyGroundContact(dt);
    this._loopSmooth = false;
    if (loopRes.loopBottomZone) this._loopExitGrace = 0.6;
    else if (this._loopExitGrace > 0) this._loopExitGrace -= dt;
    const bodyDv = bodyRes.dv;
    if (bodyDv >= crashThresh && !(this._loopExitGrace > 0)) {
      this._recordCrashImpact(bodyDv, bodyRes.normal, bodyRes.plane);
    }

    const barrierRes = this._resolveRigidBarriers();
    if (barrierRes.dv >= crashThresh) {
      this._recordCrashImpact(barrierRes.dv, barrierRes.normal, null);
    }

    const upNow = new THREE.Vector3(0, 1, 0).applyQuaternion(this.quaternion);
    this.isFlipped = !this.onLoop && upNow.y < 0.35;

    // Beached assist: chassis hung on a deck edge / kerb with some wheels dangling and no traction.
    // A real car would tip off; nudge it toward the dangling side so the player is never pinned.
    const nGround = this.wheels.reduce((n, w) => n + (w.grounded && !w.detached ? 1 : 0), 0);
    const tryingToMove = throttle > 0.1 || brake > 0.1;
    if (!this.isFlipped && !this.onLoop && nGround > 0 && nGround < 4 && tryingToMove && this.speedMps < 1.2) {
      this._beachedT = Math.min(3, (this._beachedT || 0) + dt);
    } else {
      this._beachedT = Math.max(0, (this._beachedT || 0) - (this.speedMps > 3 ? 4 : 0.5) * dt);
    }
    if (this._beachedT > 0.9) {
      let lx = 0, lz = 0;
      for (const w of this.wheels) {
        if (w.grounded && !w.detached) continue;
        lx += (w.id && w.id[1] === 'L') ? -this.halfW : this.halfW;
        lz += w.isFront ? -this.Lf : this.Lr;
      }
      const dir = new THREE.Vector3(lx, 0, lz).applyQuaternion(this.quaternion);
      dir.y = 0;
      if (dir.lengthSq() > 1e-4) {
        dir.normalize();
        this.velocity.addScaledVector(dir, 7.0 * dt);
        this.velocity.y -= 2.0 * dt;
      }
    }

    if (this.wallHitTimer > 0) this.wallHitTimer = Math.max(0, this.wallHitTimer - dt);
  }

  _recordCrashImpact(dv, impactNormal = null, explicitPlane = null) {
    if (this.lastImpactEvent && this.lastImpactEvent.dv >= dv) return;
    this.lastImpactEvent = {
      dv,
      impulseNs: dv * this.mass,
      carPos: this.position.clone(),
      carVel: this.velocity.clone(),
      carQuat: this.quaternion.clone(),
      impactNormal: impactNormal ? impactNormal.clone() : null,
      explicitPlane,
    };
  }

  consumeImpactEvent() {
    const ev = this.lastImpactEvent;
    this.lastImpactEvent = null;
    return ev;
  }

  _resolveChassisBodyGroundContact(dt) {
    let contactCount = 0;
    let maxImpactDv = 0;
    let impactNormal = null;
    let impactPlane = null;

    // With wheels knocked off the floorpan itself sits on the ground: use the body's real underside.
    const wheelsOff = this.wheels.some((w) => w.detached);
    for (let idx = 0; idx < this.bodyCorners.length; idx++) {
      const localCorner = this.bodyCorners[idx];
      const rWorld = localCorner.clone();
      if (wheelsOff && idx >= 4) rWorld.y -= 0.09;
      rWorld.applyQuaternion(this.quaternion);
      const worldPt = this.position.clone().add(rWorld);
      const surf = this.facility.sampleSupportSurface(worldPt.x, worldPt.y + 0.6, worldPt.z);

      const pen = surf.height - worldPt.y;
      if (pen > 0) {
        contactCount += 1;
        const n = surf.normal;
        this.position.addScaledVector(n, pen * 0.65);

        const vPt = this.velocity.clone().add(new THREE.Vector3().crossVectors(this.angularVelocity, rWorld));
        const vn = vPt.dot(n);

        if (vn < 0) {
          if (-vn > maxImpactDv) {
            maxImpactDv = -vn;
            impactNormal = n.clone();
            impactPlane = idx < 4 ? 'top' : 'bottom';
          }
          const rCrossN = new THREE.Vector3().crossVectors(rWorld, n);
          const angTerm = new THREE.Vector3()
            .crossVectors(rCrossN.clone().applyMatrix3(this._invIWorld), rWorld)
            .dot(n);
          const denom = this.invMass + angTerm;
          const jn = (-(1.12) * vn) / Math.max(denom, 1e-6);

          const impulseN = n.clone().multiplyScalar(jn);
          this.velocity.addScaledVector(impulseN, this.invMass);
          // At a loop mouth the belly brushing the deck must not kick the nose up (smooth, torque-free).
          if (!this._loopSmooth) this.angularVelocity.add(new THREE.Vector3().crossVectors(rWorld, impulseN).applyMatrix3(this._invIWorld));

          const vTan = vPt.clone().addScaledVector(n, -vn);
          const vTanMag = vTan.length();
          if (vTanMag > 1e-4 && !this._loopSmooth) {
            const tDir = vTan.divideScalar(vTanMag);
            const rCrossT = new THREE.Vector3().crossVectors(rWorld, tDir);
            const angTermT = new THREE.Vector3()
              .crossVectors(rCrossT.clone().applyMatrix3(this._invIWorld), rWorld)
              .dot(tDir);
            const jtUncapped = -vTanMag / Math.max(this.invMass + angTermT, 1e-6);
            const muBody = 0.75 * Math.max(0.15, Math.min(2.0, surf.mu / 1.50));
            const jt = THREE.MathUtils.clamp(jtUncapped, -muBody * jn, muBody * jn);

            const impulseT = tDir.multiplyScalar(jt);
            this.velocity.addScaledVector(impulseT, this.invMass);
            this.angularVelocity.add(new THREE.Vector3().crossVectors(rWorld, impulseT).applyMatrix3(this._invIWorld));
          }
        }
      }
    }

    if (contactCount > 0 && !this._loopSmooth) {
      const horizSpeed = Math.hypot(this.velocity.x, this.velocity.z);
      const surfHere = this.facility.sampleSupportSurface(this.position.x, this.position.y + 0.6, this.position.z);
      const decel = 7.8 * Math.max(0.15, Math.min(2.5, surfHere.mu / 1.50)) * ((this._beachedT || 0) > 0.9 ? 0.1 : 1);
      if (horizSpeed > 0.08) {
        const drop = Math.min(horizSpeed, decel * dt);
        const factor = (horizSpeed - drop) / horizSpeed;
        this.velocity.x *= factor;
        this.velocity.z *= factor;
      } else if (!((this._beachedT || 0) > 0.9)) {
        this.velocity.x = 0;
        this.velocity.z = 0;
      }
      this.angularVelocity.multiplyScalar(Math.exp(-5.5 * dt));
    }
    return { dv: maxImpactDv, normal: impactNormal, plane: impactPlane };
  }

  _resolveRigidBarriers() {
    const carRadius = 1.65;
    const limit = FACILITY_HALF_SIZE - 1.5 - carRadius;
    let maxImpactDv = 0;
    let impactNormal = null;

    const applyWallBounce = (nx, nz, pen) => {
      this.position.x += nx * pen;
      this.position.z += nz * pen;
      const vn = this.velocity.x * nx + this.velocity.z * nz;
      if (vn < 0) {
        if (-vn > maxImpactDv) {
          maxImpactDv = -vn;
          impactNormal = new THREE.Vector3(nx, 0, nz);
        }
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

    // Unrestricted Free World Travel: ZERO outer artificial boundary wall clamps!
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
    return { dv: maxImpactDv, normal: impactNormal };
  }
}
