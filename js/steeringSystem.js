import * as THREE from 'three';

/**
 * Exact Dual-Input Steering Arbitrator & High-Speed Mechanical Steering Rack:
 *   - Input A: User-Relative Joy-Con Forearm Roll (±3.0° dz, ±100° -> 0.4x³ + 0.6x -> ±maxWheelDeg)
 *   - Input B: Analog Thumbstick (0.08 dz -> 0.7x³ + 0.3x -> ±maxWheelDeg)
 *   - Arbitration: Thumbstick Priority Override with 50 ms linear blend (no blind addition)
 *   - High-Speed Actuator Rate: default 1,440°/s on steering wheel (= 96.0°/s at front tires; 0°->30° in 0.31s)
 *   - Rack Reduction: 15:1 (±450° wheel -> ±30.0° centerline tires by default; Customs lock 20°..45°)
 *   - Geometry: Exact Ackermann turning-radius split (δ_FL, δ_FR)
 *
 * Sign Convention (Driver Perspective):
 *   - Negative = Counter-Clockwise / Left
 *   - Zero     = Exact Literal Straight (0.0° both front tires)
 *   - Positive = Clockwise / Right
 */
export class SteeringSystem {
  constructor({ wheelbase = 2.72, trackWidth = 1.64 } = {}) {
    this.wheelbase = wheelbase;
    this.trackWidth = trackWidth;

    // Delta Spec constants
    this.steeringRatio = 15.0;          // 15° steering wheel = 1° front tire
    this.maxFrontTireDeg = 30.0;        // Tunable in Customs: 20°..45° (default 30°)
    this.maxWheelDeg = this.maxFrontTireDeg * this.steeringRatio; // ±450° lock-to-lock = 900°
    this.maxSlewDegPerSec = 1440.0;     // Tunable in Customs: 480..2400°/s (default 1,440°/s = 96°/s tires)
    this.blendDurationSec = 0.050;      // 50 ms priority-override linear blend

    // User-Relative Forearm Roll gyro constants
    this.gyroDeadzoneDeg = 3.0;
    this.gyroMaxPhysicalDeg = 100.0;

    // Thumbstick constants
    this.stickDeadzone = 0.08;

    // Runtime state
    this.blendWeight = 0.0;
    this.wheelAngleDeg = 0.0;
    this.targetWheelDeg = 0.0;
    this.gyroTargetDeg = 0.0;
    this.stickTargetDeg = 0.0;
    this.centerTireDeg = 0.0;
    this.flDeg = 0.0;
    this.frDeg = 0.0;
    this.activeSource = 'CENTER';
  }

  setTuning({ maxSlewDegPerSec, maxFrontTireDeg } = {}) {
    if (typeof maxSlewDegPerSec === 'number') {
      this.maxSlewDegPerSec = THREE.MathUtils.clamp(maxSlewDegPerSec, 480, 2400);
    }
    if (typeof maxFrontTireDeg === 'number') {
      this.maxFrontTireDeg = THREE.MathUtils.clamp(maxFrontTireDeg, 20, 45);
      this.maxWheelDeg = this.maxFrontTireDeg * this.steeringRatio;
      this.wheelAngleDeg = THREE.MathUtils.clamp(this.wheelAngleDeg, -this.maxWheelDeg, this.maxWheelDeg);
    }
  }

  reset() {
    this.blendWeight = 0.0;
    this.wheelAngleDeg = 0.0;
    this.targetWheelDeg = 0.0;
    this.gyroTargetDeg = 0.0;
    this.stickTargetDeg = 0.0;
    this.centerTireDeg = 0.0;
    this.flDeg = 0.0;
    this.frDeg = 0.0;
    this.activeSource = 'CENTER';
  }

  /** Input A: Physical User-Relative Forearm Roll (deg, +CW right, -CCW left) -> Virtual wheel target (deg) */
  mapGyroDeg(physicalRollDeg) {
    const absDeg = Math.abs(physicalRollDeg);
    if (absDeg <= this.gyroDeadzoneDeg) return 0.0;

    const norm = THREE.MathUtils.clamp(
      (absDeg - this.gyroDeadzoneDeg) / (this.gyroMaxPhysicalDeg - this.gyroDeadzoneDeg),
      0.0,
      1.0
    );
    const xg = Math.sign(physicalRollDeg) * norm;
    const yg = 0.4 * xg * xg * xg + 0.6 * xg;
    return this.maxWheelDeg * yg;
  }

  /** Input B: Raw analog thumbstick s ∈ [-1, +1] (+right, -left) -> Virtual wheel target (deg) */
  mapStick(rawStick) {
    const absS = Math.abs(rawStick);
    if (absS <= this.stickDeadzone) return { active: false, deg: 0.0 };

    const norm = THREE.MathUtils.clamp(
      (absS - this.stickDeadzone) / (1.0 - this.stickDeadzone),
      0.0,
      1.0
    );
    const xs = Math.sign(rawStick) * norm;
    const ys = 0.7 * xs * xs * xs + 0.3 * xs;
    return { active: true, deg: this.maxWheelDeg * ys };
  }

  step(dt, {
    mode = 'switch',
    gyroTiltDeg = 0.0,
    gyroEnabled = false,
    rawStick = 0.0,
    keyboardSteer = 0.0,
    cameraWheelDeg = null,
    speedMps = 0.0,
  }) {
    if (mode === 'switch') {
      this.gyroTargetDeg = gyroEnabled ? this.mapGyroDeg(gyroTiltDeg) : 0.0;
      const stickRes = this.mapStick(rawStick);
      this.stickTargetDeg = stickRes.deg;

      // Priority Override: stick outside ±0.08 takes 100% ownership over 50 ms linear blend
      const wGoal = stickRes.active ? 1.0 : 0.0;
      const maxDw = dt / this.blendDurationSec;
      this.blendWeight += THREE.MathUtils.clamp(wGoal - this.blendWeight, -maxDw, maxDw);

      this.targetWheelDeg =
        (1.0 - this.blendWeight) * this.gyroTargetDeg +
        this.blendWeight * this.stickTargetDeg;

      if (this.blendWeight > 0.95) this.activeSource = 'STICK OVERRIDE';
      else if (this.blendWeight > 0.05) this.activeSource = 'BLENDING';
      else if (gyroEnabled && Math.abs(this.gyroTargetDeg) > 0.05) this.activeSource = 'GYRO ROLL';
      else this.activeSource = gyroEnabled ? 'GYRO (0°)' : 'CENTER';
    } else if (mode === 'camera' && cameraWheelDeg !== null) {
      this.targetWheelDeg = THREE.MathUtils.clamp(cameraWheelDeg, -this.maxWheelDeg, this.maxWheelDeg);
      this.activeSource = '5-FINGER HANDS';
    } else if (mode === 'keyboard') {
      if (Math.abs(keyboardSteer) > 0.01) {
        // Fast-turn keyboard steering scaled directly by Customs wheel turn speed!
        const rateDegPerSec = Math.min(this.maxSlewDegPerSec, this.maxSlewDegPerSec * 0.75);
        this.targetWheelDeg = THREE.MathUtils.clamp(
          Math.min(Math.abs(this.wheelAngleDeg), this.maxWheelDeg) * Math.sign(this.wheelAngleDeg) + keyboardSteer * rateDegPerSec * dt,
          -this.maxWheelDeg,
          this.maxWheelDeg
        );
        this.activeSource = 'KEYBOARD';
      } else {
        // Crisp mechanical self-centering caster return toward exact 0.0°
        const returnRate = Math.min(this.maxSlewDegPerSec, 620.0 + Math.abs(speedMps) * 28.0);
        const stepBack = Math.min(Math.abs(this.wheelAngleDeg), returnRate * dt);
        this.targetWheelDeg = this.wheelAngleDeg - Math.sign(this.wheelAngleDeg) * stepBack;
        this.activeSource = Math.abs(this.wheelAngleDeg) < 0.2 ? 'STRAIGHT 0.0°' : 'CASTER RETURN';
      }
    } else {
      const casterRate = Math.abs(speedMps) > 0.5 ? 240.0 + Math.abs(speedMps) * 16.0 : 0.0;
      const stepBack = Math.min(Math.abs(this.wheelAngleDeg), casterRate * dt);
      this.targetWheelDeg = this.wheelAngleDeg - Math.sign(this.wheelAngleDeg) * stepBack;
      this.activeSource = 'FREE CASTER';
    }

    // Speed-sensitive steering: at speed a real driver (and a variable-ratio rack) uses tiny angles.
    // Lock shrinks with speed so one key tap at 200 mph is a lane change, not a spin.
    const v = Math.abs(speedMps);
    // Tyre angle that asks for ~1.6 g of cornering at this speed (plus a little slip room); never more than full lock.
    const L = this.wheelbase || 2.72;
    const tyreLim = THREE.MathUtils.radToDeg((L * 1.6 * 9.81) / Math.max(v * v, 1)) + 0.35;
    const speedLock = Math.min(this.maxWheelDeg, tyreLim * this.steeringRatio);
    if (mode !== 'camera') this.targetWheelDeg = THREE.MathUtils.clamp(this.targetWheelDeg, -speedLock, speedLock);
    // Enforce high-speed steering wheel actuator rate (default 1,440°/s = 96.0°/s at front tires); slower at speed
    const maxStepDeg = this.maxSlewDegPerSec * dt * THREE.MathUtils.clamp(1 / (1 + v / 40), 0.3, 1);
    const delta = THREE.MathUtils.clamp(
      this.targetWheelDeg - this.wheelAngleDeg,
      -maxStepDeg,
      maxStepDeg
    );
    this.wheelAngleDeg = THREE.MathUtils.clamp(
      this.wheelAngleDeg + delta,
      -this.maxWheelDeg,
      this.maxWheelDeg
    );

    if (this.targetWheelDeg === 0.0 && Math.abs(this.wheelAngleDeg) < 0.02) {
      this.wheelAngleDeg = 0.0;
    }

    // 15:1 Mechanical Steering Gear Reduction
    this.centerTireDeg = this.wheelAngleDeg / this.steeringRatio;

    // Exact Ackermann Steering Geometry
    this._computeAckermann();

    return {
      wheelAngleDeg: this.wheelAngleDeg,
      wheelAngleRad: THREE.MathUtils.degToRad(this.wheelAngleDeg),
      centerTireDeg: this.centerTireDeg,
      flDeg: this.flDeg,
      frDeg: this.frDeg,
      flRad: THREE.MathUtils.degToRad(this.flDeg),
      frRad: THREE.MathUtils.degToRad(this.frDeg),
      activeSource: this.activeSource,
      blendWeight: this.blendWeight,
    };
  }

  _computeAckermann() {
    const absDeg = Math.abs(this.centerTireDeg);
    if (absDeg < 1e-5) {
      this.flDeg = 0.0;
      this.frDeg = 0.0;
      return;
    }

    const rad = THREE.MathUtils.degToRad(absDeg);
    const L = this.wheelbase;
    const halfW = this.trackWidth * 0.5;
    const R = L / Math.tan(rad);

    const innerDeg = THREE.MathUtils.radToDeg(Math.atan(L / Math.max(0.25, R - halfW)));
    const outerDeg = THREE.MathUtils.radToDeg(Math.atan(L / (R + halfW)));

    if (this.centerTireDeg > 0) {
      this.frDeg = innerDeg;
      this.flDeg = outerDeg;
    } else {
      this.flDeg = -innerDeg;
      this.frDeg = -outerDeg;
    }
  }
}
