import * as THREE from 'three';
import { FACILITY_HALF_SIZE } from './testFacility.js';

import { WORLD } from './worldPhysics.js';
const BASE_MASS_KG = 3300.0 * 0.45359237;

/**
 * Analytical 2-Bone Inverse Kinematics Solver (Thigh L1 + Shin L2 -> Foot Target)
 * Returns { hipPitch, kneeFlex } in radians so Mecha legs plant cleanly onto banked speedways,
 * Mountain Touge switchbacks, ramps & loop decks with zero floating or ground clipping!
 */
export function solveTwoBoneLegIK(hipLocal, targetLocal, thighLen = 1.15, shinLen = 1.15) {
  const dx = targetLocal.x - hipLocal.x;
  const dy = targetLocal.y - hipLocal.y; // negative = down toward ground
  const dz = targetLocal.z - hipLocal.z; // negative = forward, positive = backward

  const planarDist = Math.hypot(dy, dz);
  const reach = THREE.MathUtils.clamp(planarDist, 0.25, (thighLen + shinLen) * 0.992);

  // Law of cosines for knee bend angle
  const cosKnee = THREE.MathUtils.clamp(
    (thighLen * thighLen + shinLen * shinLen - reach * reach) / (2 * thighLen * shinLen),
    -1,
    1
  );
  const interiorKnee = Math.acos(cosKnee);
  const kneeFlex = Math.PI - interiorKnee; // 0 = straight leg, positive = knee bends forward

  // Angle from straight-down (-Y) to target vector in sagittal plane (Y-Z)
  const targetAngle = Math.atan2(-dz, -dy); // positive when foot is forward (-Z)
  const cosHipOff = THREE.MathUtils.clamp(
    (thighLen * thighLen + reach * reach - shinLen * shinLen) / (2 * thighLen * reach),
    -1,
    1
  );
  const hipOffset = Math.acos(cosHipOff);

  // Humanoid/Mecha knee bends forward: thigh tilts forward (+hipPitch), shin bends back (-kneeFlex)
  const hipPitch = targetAngle + hipOffset;
  const hipRoll = THREE.MathUtils.clamp(Math.atan2(dx, Math.max(0.4, -dy)), -0.35, 0.35);

  return { hipPitch, kneeFlex, hipRoll };
}

/**
 * Bipedal Transformer Mecha Kinematics, Terrain-Adaptive 2-Foot IK & Jump-Jet Physics Engine:
 *   - Multi-Gait Locomotion: IDLE -> Precision WALK -> JOG/RUN -> Full SPRINT (Shift) -> DASH/SLIDE (Ctrl/C)
 *   - Weight-Coupled Jump (Space), Double-Jump (2nd tap Space) & Dorsal/Calf Jump-Jet Hover (Hold Space mid-air)
 *   - Ground-Pound / Shockwave Landing from > 6m drop (knocks bowling pins & cones radially!)
 *   - Exact 2-Foot Surface Raycasting on Banked Speedways, Mountain Touge (+56m), Ramps & Loops
 */
export class MechaPhysics {
  constructor(vehiclePhysics, facility) {
    this.vp = vehiclePhysics;
    this.facility = facility;

    this.hipHeight = 2.25;     // Standing pelvis height above feet
    this.thighLen = 1.15;
    this.shinLen = 1.15;
    this.footStanceX = 0.72;

    this.yaw = 0;
    this.gait = 'IDLE';        // 'IDLE' | 'WALK' | 'RUN' | 'SPRINT' | 'DASH' | 'JUMP' | 'HOVER' | 'GROUND_POUND'
    this.stridePhase = 0;
    this.grounded = true;
    this.jumpsRemaining = 2;   // Ground Jump + Mid-Air Double-Jump!
    this.jumpJetFuel = 1.0;    // 0..1 recharging hover thruster tank
    this.hoverActive = false;
    this.dashTimer = 0;
    this.dashCooldown = 0;
    this.airPeakY = 0;
    this._prevSpace = false;
    this._prevDash = false;

    // Ground-Pound Shockwave Event
    this.lastShockwaveEvent = null; // { pos, strength, id }
    this._shockSeq = 0;

    // Live Procedural IK Pose State (read directly by DrivingWorld 3D Mecha Rig)
    this.ikPose = {
      pelvisOffsetY: 0,
      torsoLeanX: 0,
      torsoTwistY: 0,
      leftLeg: { hipPitch: 0, kneeFlex: 0.15, hipRoll: 0, footPitch: 0, footRoll: 0, groundSlopeDeg: 0, grounded: true },
      rightLeg: { hipPitch: 0, kneeFlex: 0.15, hipRoll: 0, footPitch: 0, footRoll: 0, groundSlopeDeg: 0, grounded: true },
      leftArmSwing: 0,
      rightArmSwing: 0,
      leftElbowFlex: 0.25,
      rightElbowFlex: 0.25,
      hoverFlames: false,
      dashFlames: false,
    };

    this.telemetry = {
      gait: 'IDLE',
      mph: 0,
      kmh: 0,
      altitudeM: 0,
      jumpJetPct: 100,
      grounded: true,
      leftSlopeDeg: 0,
      rightSlopeDeg: 0,
      dashReady: true,
    };
  }

  enterFromVehicle() {
    const vp = this.vp;
    const fwd = new THREE.Vector3(0, 0, -1).applyQuaternion(vp.quaternion);
    this.yaw = Math.atan2(-fwd.x, -fwd.z);
    vp.quaternion.setFromEuler(new THREE.Euler(0, this.yaw, 0, 'YXZ'));
    vp.angularVelocity.set(0, 0, 0);

    const surf = this.facility.sampleSupportSurface(vp.position.x, vp.position.y + 1.2, vp.position.z);
    if (vp.position.y < surf.height + this.hipHeight) {
      vp.position.y = surf.height + this.hipHeight;
      if (vp.velocity.y < 0) vp.velocity.y = 0;
      this.grounded = true;
      this.jumpsRemaining = 2;
    } else {
      this.grounded = false;
      this.airPeakY = vp.position.y;
      this.jumpsRemaining = 1;
    }
    this.dashTimer = 0;
    this.hoverActive = false;
    this._prevSpace = false;
  }

  consumeShockwaveEvent() {
    const ev = this.lastShockwaveEvent;
    this.lastShockwaveEvent = null;
    return ev;
  }

  stepSubstep(dt, inputs = {}) {
    const vp = this.vp;
    const c = vp.customs;

    const {
      moveForward = 0, // -1 back, +1 forward
      turnInput = 0,   // -1 left, +1 right
      strafeInput = 0, // -1 left (Q), +1 right (E)
      sprint = false,  // Shift
      walkSlow = false,// Alt / gentle stick
      jumpHeld = false,// Spacebar (Tap = Jump / Double-Jump, Hold mid-air = Jump-Jet Hover!)
      dashHeld = false,// Ctrl / C
    } = inputs;

    const servoMult = THREE.MathUtils.clamp(c.mechaServoSpeed ?? 1.15, 0.5, 2.5);
    const jumpPowerMult = THREE.MathUtils.clamp(c.mechaJumpPower ?? 1.20, 0.5, 2.5);
    const weightRatio = vp.mass / BASE_MASS_KG;
    const weightJumpScale = THREE.MathUtils.clamp(Math.pow(1.0 / weightRatio, 0.36), 0.58, 1.55);

    // 1. Smooth Yaw Turning
    const turnRate = (this.grounded ? 2.45 : 1.55) * Math.min(1.4, servoMult);
    this.yaw -= turnInput * turnRate * dt;
    vp.quaternion.setFromEuler(new THREE.Euler(0, this.yaw, 0, 'YXZ'));

    const fwd = new THREE.Vector3(-Math.sin(this.yaw), 0, -Math.cos(this.yaw));
    const right = new THREE.Vector3(Math.cos(this.yaw), 0, -Math.sin(this.yaw));

    // 2. Dash / Slide Thruster Boost (Ctrl / C)
    if (this.dashCooldown > 0) this.dashCooldown = Math.max(0, this.dashCooldown - dt);
    if (this.dashTimer > 0) this.dashTimer = Math.max(0, this.dashTimer - dt);
    const dashJustPressed = dashHeld && !this._prevDash;
    this._prevDash = dashHeld;

    if (dashJustPressed && this.dashCooldown <= 0) {
      this.dashTimer = 0.38;
      this.dashCooldown = 1.35;
      const dashDir = fwd.clone().multiplyScalar(moveForward < -0.1 ? -1 : 1).addScaledVector(right, strafeInput * 0.5).normalize();
      const dashSpd = 42.0 * servoMult;
      vp.velocity.x = dashDir.x * dashSpd;
      vp.velocity.z = dashDir.z * dashSpd;
      if (!this.grounded && vp.velocity.y < 1.5) vp.velocity.y = 2.0;
    }

    // 3. Multi-Gait Target Speed & Horizontal Locomotion
    const wishVec = new THREE.Vector3()
      .addScaledVector(fwd, moveForward)
      .addScaledVector(right, strafeInput);
    const wishMag = Math.min(1.0, wishVec.length());
    if (wishMag > 0.01) wishVec.divideScalar(wishMag);

    let maxSpd = 17.5 * servoMult; // Default JOG/RUN
    if (walkSlow || (wishMag > 0.01 && wishMag < 0.42)) {
      maxSpd = 6.8 * servoMult;    // Precision WALK
    } else if (sprint) {
      maxSpd = 33.0 * servoMult;   // Full Mecha SPRINT
    }

    if (this.dashTimer <= 0) {
      // Surface friction mu_surface physically governs Mecha foot traction (0.01 Cryo Ice slides; 10.00 Super-Grip bites instantly!)
      const footSurfNow = this.facility.sampleSupportSurface(vp.position.x, vp.position.y, vp.position.z);
      const muFoot = THREE.MathUtils.clamp(footSurfNow.mu * (c.tireGripMult ?? 1.0), 0.03, 3.0);
      const accelRate = this.grounded ? 14.0 * muFoot : 4.2;
      const targetVx = wishVec.x * maxSpd * wishMag;
      const targetVz = wishVec.z * maxSpd * wishMag;
      const alpha = 1 - Math.exp(-accelRate * dt);
      vp.velocity.x = THREE.MathUtils.lerp(vp.velocity.x, targetVx, alpha);
      vp.velocity.z = THREE.MathUtils.lerp(vp.velocity.z, targetVz, alpha);
    }

    // 4. Variable Hydraulic Jump, Double-Jump & Dorsal/Calf Jump-Jet Hover (Spacebar!)
    const jumpJustPressed = jumpHeld && !this._prevSpace;
    this._prevSpace = jumpHeld;

    if (jumpJustPressed && this.jumpsRemaining > 0) {
      const baseJumpV = this.grounded ? 14.5 : 13.0; // Ground jump or Mid-Air Double Jump!
      vp.velocity.y = baseJumpV * weightJumpScale * Math.sqrt(jumpPowerMult);
      this.grounded = false;
      this.jumpsRemaining -= 1;
      this.airPeakY = Math.max(this.airPeakY, vp.position.y);
    }

    // Hold Spacebar while airborne -> fire Dorsal & Calf Jump-Jets for controlled hover-gliding!
    this.hoverActive = false;
    if (!this.grounded && jumpHeld && !jumpJustPressed && this.jumpJetFuel > 0.02 && vp.velocity.y < 12.0) {
      this.hoverActive = true;
      const hoverAccel = WORLD.g * (1.38 * jumpPowerMult * Math.max(0.75, weightJumpScale));
      vp.velocity.y += hoverAccel * dt;
      vp.velocity.y = Math.min(vp.velocity.y, 14.5 * Math.sqrt(jumpPowerMult));
      const burnRate = 0.24 / Math.max(0.5, jumpPowerMult);
      this.jumpJetFuel = Math.max(0, this.jumpJetFuel - burnRate * dt);
    } else if (this.grounded) {
      this.jumpJetFuel = Math.min(1.0, this.jumpJetFuel + 0.42 * dt);
    } else {
      this.jumpJetFuel = Math.min(1.0, this.jumpJetFuel + 0.08 * dt);
    }

    // Gravity
    vp.velocity.y -= WORLD.g * dt;
    vp.position.addScaledVector(vp.velocity, dt);

    // 5. Multi-Level Terrain Support & Ground-Pound Shockwave Landing Detection!
    const surf = this.facility.sampleSupportSurface(vp.position.x, vp.position.y, vp.position.z);
    const minHipY = surf.height + this.hipHeight;

    if (vp.position.y <= minHipY) {
      const impactVy = -vp.velocity.y;
      const dropHeight = Math.max(0, this.airPeakY - minHipY);

      vp.position.y = minHipY;
      vp.velocity.y = 0;

      // Ground-Pound Shockwave Landing when dropping from > 6m height (or fast slam)!
      if (!this.grounded && (dropHeight >= 6.0 || impactVy >= 15.5)) {
        this._shockSeq += 1;
        this.lastShockwaveEvent = {
          id: this._shockSeq,
          pos: new THREE.Vector3(vp.position.x, surf.height + 0.08, vp.position.z),
          strength: THREE.MathUtils.clamp(dropHeight / 10.0, 0.8, 3.0),
          dropM: Number(dropHeight.toFixed(1)),
        };
        this.gait = 'GROUND_POUND';
        // Extreme 25+ m un-cushioned slams can trigger Bottom-Plane panel breakaway!
        if (impactVy >= vp.getEffectiveCrashThreshold() * 2.1) {
          vp._recordCrashImpact(impactVy * 0.72, new THREE.Vector3(0, 1, 0), 'bottom');
        }
      }

      this.grounded = true;
      this.jumpsRemaining = 2;
      this.airPeakY = vp.position.y;
    } else {
      if (this.grounded && vp.position.y > minHipY + 0.45) {
        this.grounded = false;
        this.jumpsRemaining = 1;
        this.airPeakY = vp.position.y;
      }
      if (!this.grounded) {
        this.airPeakY = Math.max(this.airPeakY, vp.position.y);
      }
    }

    // 6. Solid World Barriers, Static Blocks, Guardrails & Loop Containment
    const impact = this._resolveMechaCollisions();
    if (impact.impactDv >= vp.getEffectiveCrashThreshold()) {
      vp._recordCrashImpact(impact.impactDv, impact.impactNormal, null);
    }

    // 7. Determine Active Gait State & Stride Cycle
    const horizSpd = Math.hypot(vp.velocity.x, vp.velocity.z);
    const fwdSpd = vp.velocity.x * fwd.x + vp.velocity.z * fwd.z;
    if (this.dashTimer > 0) {
      this.gait = 'DASH';
    } else if (!this.grounded) {
      this.gait = this.hoverActive ? 'HOVER' : 'JUMP';
    } else if (horizSpd < 0.6) {
      this.gait = 'IDLE';
    } else if (horizSpd < 9.5) {
      this.gait = 'WALK';
    } else if (horizSpd < 22.0) {
      this.gait = 'RUN';
    } else {
      this.gait = 'SPRINT';
    }

    if (this.grounded && horizSpd > 0.5) {
      const freq = this.gait === 'SPRINT' ? 1.55 : this.gait === 'RUN' ? 1.25 : 0.95;
      this.stridePhase += (horizSpd / 4.2) * freq * Math.PI * dt;
    } else if (this.gait === 'IDLE') {
      // Smoothly relax stride phase toward neutral stance
      const targetPhase = Math.round(this.stridePhase / Math.PI) * Math.PI;
      this.stridePhase = THREE.MathUtils.lerp(this.stridePhase, targetPhase, 1 - Math.exp(-8 * dt));
    }

    // 8. 2-Foot Terrain-Adaptive Procedural IK (Plants Feet Flush on Banked Speedways, Canyon Slopes & Loops!)
    this._solveBipedalTerrainIK(fwd, right, surf.height, horizSpd, fwdSpd);

    // 9. Update Shared VehiclePhysics & Mecha Telemetry
    vp.speedMps = vp.velocity.length();
    vp.forwardSpeedMps = fwdSpd;
    vp.currentZone = this.grounded ? surf.zone : 'AIRBORNE';
    vp.currentMuSurface = surf.mu;
    vp.currentMuTotal = surf.mu * c.tireGripMult;
    vp.currentMu = vp.currentMuTotal;
    vp.airborneCount = this.grounded ? 0 : 4;
    vp.isFlipped = false;

    this.telemetry.gait = this.gait;
    this.telemetry.mph = Math.round(horizSpd * 2.23694);
    this.telemetry.kmh = Math.round(horizSpd * 3.6);
    this.telemetry.altitudeM = Math.max(0, Number((vp.position.y - this.hipHeight).toFixed(1)));
    this.telemetry.jumpJetPct = Math.round(this.jumpJetFuel * 100);
    this.telemetry.grounded = this.grounded;
    this.telemetry.leftSlopeDeg = this.ikPose.leftLeg.groundSlopeDeg;
    this.telemetry.rightSlopeDeg = this.ikPose.rightLeg.groundSlopeDeg;
    this.telemetry.dashReady = this.dashCooldown <= 0;
  }

  _solveBipedalTerrainIK(fwd, right, centerGroundY, horizSpd, fwdSpd) {
    const vp = this.vp;
    const isMoving = this.grounded && horizSpd > 0.5;
    const strideAmp = this.gait === 'SPRINT' ? 1.15 : this.gait === 'RUN' ? 0.82 : this.gait === 'WALK' ? 0.45 : 0;
    const liftAmp = this.gait === 'SPRINT' ? 0.56 : this.gait === 'RUN' ? 0.36 : this.gait === 'WALK' ? 0.18 : 0;
    const dirSign = fwdSpd < -0.5 ? -1 : 1;

    const computeFoot = (sideSign, phaseOffset) => {
      const ph = this.stridePhase + phaseOffset;
      const swingZ = isMoving ? -Math.sin(ph) * strideAmp * dirSign : 0;
      const liftY = isMoving ? Math.max(0, Math.cos(ph)) * liftAmp : 0;

      // Exact world foot probe coordinates for independent Left/Right terrain raycast!
      const footWorldX = vp.position.x + right.x * (sideSign * this.footStanceX) + fwd.x * (-swingZ);
      const footWorldZ = vp.position.z + right.z * (sideSign * this.footStanceX) + fwd.z * (-swingZ);
      const footSurf = this.facility.sampleSupportSurface(footWorldX, vp.position.y + 0.5, footWorldZ);

      let targetLocalY;
      let targetLocalZ = swingZ;
      if (this.grounded) {
        // Plant foot strictly onto local terrain height + swing arc lift!
        const groundLocalY = THREE.MathUtils.clamp(footSurf.height - vp.position.y, -2.30, -1.45);
        targetLocalY = groundLocalY + liftY;
      } else {
        // Airborne / Hover athletic knee tuck
        targetLocalY = this.hoverActive ? -1.92 : -1.72;
        targetLocalZ = sideSign < 0 ? -0.25 : 0.25;
      }

      const hipLocal = new THREE.Vector3(sideSign * this.footStanceX, 0, 0);
      const targetLocal = new THREE.Vector3(sideSign * this.footStanceX, targetLocalY, targetLocalZ);
      const ik = solveTwoBoneLegIK(hipLocal, targetLocal, this.thighLen, this.shinLen);

      // Align ankle pitch & roll to local terrain normal (e.g., 30 deg Speedway banking or Mountain Touge slope!)
      const n = footSurf.normal;
      const slopeFwd = n.dot(fwd);
      const slopeRight = n.dot(right);
      const footPitch = this.grounded ? Math.asin(THREE.MathUtils.clamp(slopeFwd, -0.7, 0.7)) : -0.22;
      const footRoll = this.grounded ? Math.asin(THREE.MathUtils.clamp(-slopeRight, -0.7, 0.7)) : 0;
      const groundSlopeDeg = Math.round(THREE.MathUtils.radToDeg(Math.acos(THREE.MathUtils.clamp(n.y, -1, 1))));

      return {
        hipPitch: ik.hipPitch,
        kneeFlex: ik.kneeFlex,
        hipRoll: ik.hipRoll,
        footPitch,
        footRoll,
        groundSlopeDeg,
        grounded: this.grounded && liftY < 0.08,
      };
    };

    this.ikPose.leftLeg = computeFoot(-1, 0);
    this.ikPose.rightLeg = computeFoot(1, Math.PI);

    // Pelvis vertical bounce, sprint forward lean & natural counter-swinging mecha arms!
    this.ikPose.pelvisOffsetY = isMoving ? Math.abs(Math.sin(this.stridePhase)) * (this.gait === 'SPRINT' ? 0.16 : 0.08) : 0;
    const targetLean =
      this.gait === 'DASH' ? -0.44 :
      this.gait === 'SPRINT' ? -0.34 :
      this.gait === 'RUN' ? -0.18 :
      this.gait === 'HOVER' ? -0.16 :
      this.gait === 'WALK' ? -0.06 : 0;
    this.ikPose.torsoLeanX = THREE.MathUtils.lerp(this.ikPose.torsoLeanX, targetLean, 0.22);
    this.ikPose.torsoTwistY = isMoving ? Math.sin(this.stridePhase) * (this.gait === 'SPRINT' ? 0.22 : 0.12) : 0;

    const armAmp = this.gait === 'SPRINT' ? 0.92 : this.gait === 'RUN' ? 0.58 : this.gait === 'WALK' ? 0.26 : 0.04;
    this.ikPose.leftArmSwing = isMoving ? -Math.sin(this.stridePhase) * armAmp * dirSign : -0.05;
    this.ikPose.rightArmSwing = isMoving ? Math.sin(this.stridePhase) * armAmp * dirSign : -0.05;
    this.ikPose.leftElbowFlex = this.gait === 'SPRINT' ? 1.05 : this.gait === 'RUN' ? 0.72 : 0.28;
    this.ikPose.rightElbowFlex = this.gait === 'SPRINT' ? 1.05 : this.gait === 'RUN' ? 0.72 : 0.28;
    this.ikPose.hoverFlames = this.hoverActive || (!this.grounded && this.vp.velocity.y > 6.0);
    this.ikPose.dashFlames = this.dashTimer > 0;
  }

  _resolveMechaCollisions() {
    const vp = this.vp;
    const radius = 1.35;
    const limit = FACILITY_HALF_SIZE - 2.0 - radius;
    let maxDv = 0;
    let bestNormal = null;

    const bounce = (nx, nz, pen) => {
      vp.position.x += nx * pen;
      vp.position.z += nz * pen;
      const vn = vp.velocity.x * nx + vp.velocity.z * nz;
      if (vn < 0) {
        if (-vn > maxDv) {
          maxDv = -vn;
          bestNormal = new THREE.Vector3(nx, 0, nz);
        }
        vp.velocity.x += nx * (-1.25 * vn);
        vp.velocity.z += nz * (-1.25 * vn);
      }
    };

    // Unrestricted Free World Travel: ZERO outer boundary clamps!
    for (const b of this.facility.staticBlocks) {
      if (vp.position.y - this.hipHeight > b.h + 0.4) continue;
      const dx = vp.position.x - b.cx;
      const dz = vp.position.z - b.cz;
      const ox = b.hx + radius - Math.abs(dx);
      const oz = b.hz + radius - Math.abs(dz);
      if (ox > 0 && oz > 0) {
        if (ox < oz) bounce(Math.sign(dx) || 1, 0, ox);
        else bounce(0, Math.sign(dz) || 1, oz);
      }
    }

    const loopRes = this.facility.resolveLoopSolidContainment(vp.position, vp.velocity, vp.angularVelocity, vp.quaternion);
    if (loopRes.hitWall && loopRes.impactDv > maxDv) {
      maxDv = loopRes.impactDv;
      bestNormal = loopRes.impactNormal;
    }

    return { impactDv: maxDv, impactNormal: bestNormal };
  }
}
