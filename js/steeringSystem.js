import * as THREE from 'three';

/**
 * Exact Dual-Input Steering Arbitrator & Mechanical Steering Rack:
 *   - Input A: Joy-Con Gyroscope (±3.0° deadzone, ±100° physical -> 0.4x³ + 0.6x -> ±450° wheel, 1:4.5 gain)
 *   - Input B: Analog Thumbstick (0.08 deadzone -> 0.7x³ + 0.3x -> ±450° wheel)
 *   - Arbitration: Thumbstick Priority Override with 65 ms linear blend (no blind addition)
 *   - Damper: 720°/s max steering wheel slew rate (= 48°/s at front tires)
 *   - Rack Reduction: 15:1 (±450° wheel -> ±30.0° centerline tires)
 *   - Geometry: Exact Ackermann turning-radius split (δ_FL, δ_FR)
 *
 * Sign Convention (Driver Perspective):
 *   - Negative = Counter-Clockwise / Left  (-450° wheel -> -30° centerline)
 *   - Zero     = Exact Literal Straight    (0.0° wheel  -> 0.0° both front tires)
 *   - Positive = Clockwise / Right         (+450° wheel -> +30° centerline)
 */
export class SteeringSystem {
  constructor({ wheelbase = 2.72, trackWidth = 1.64 } = {}) {
    this.wheelbase = wheelbase;
    this.trackWidth = trackWidth;

    // Spec constants
    this.maxWheelDeg = 450.0;
    this.steeringRatio = 15.0; // 15:1 -> ±30.0° centerline
    this.maxSlewDegPerSec = 720.0; // 720°/s wheel = 48°/s tires
    this.blendDurationSec = 0.065; // 65 ms priority-override blend (within 50-80 ms spec)

    // Gyro mapping constants
    this.gyroDeadzoneDeg = 3.0;
    this.gyroMaxPhysicalDeg = 100.0;

    // Thumbstick constants
    this.stickDeadzone = 0.08;

    // Runtime state
    this.blendWeight = 0.0; // 0 = 100% Gyro, 1 = 100% Stick
    this.wheelAngleDeg = 0.0;
    this.targetWheelDeg = 0.0;
    this.gyroTargetDeg = 0.0;
    this.stickTargetDeg = 0.0;
    this.centerTireDeg = 0.0;
    this.flDeg = 0.0;
    this.frDeg = 0.0;
    this.activeSource = 'CENTER';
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

  /** Input A: Physical Joy-Con tilt (deg, +CW right, -CCW left) -> Virtual steering wheel target (deg) */
  mapGyroDeg(physicalTiltDeg) {
    const absDeg = Math.abs(physicalTiltDeg);
    if (absDeg <= this.gyroDeadzoneDeg) return 0.0;

    const norm = THREE.MathUtils.clamp(
      (absDeg - this.gyroDeadzoneDeg) / (this.gyroMaxPhysicalDeg - this.gyroDeadzoneDeg),
      0.0,
      1.0
    );
    const xg = Math.sign(physicalTiltDeg) * norm;
    // Non-linear gyro curve: 0.4x³ + 0.6x
    const yg = 0.4 * xg * xg * xg + 0.6 * xg;
    return this.maxWheelDeg * yg;
  }

  /** Input B: Raw analog thumbstick s ∈ [-1, +1] (+right, -left) -> Virtual steering wheel target (deg) */
  mapStick(rawStick) {
    const absS = Math.abs(rawStick);
    if (absS <= this.stickDeadzone) return { active: false, deg: 0.0 };

    const norm = THREE.MathUtils.clamp(
      (absS - this.stickDeadzone) / (1.0 - this.stickDeadzone),
      0.0,
      1.0
    );
    const xs = Math.sign(rawStick) * norm;
    // Cubic precision curve: 0.7x³ + 0.3x
    const ys = 0.7 * xs * xs * xs + 0.3 * xs;
    return { active: true, deg: this.maxWheelDeg * ys };
  }

  /**
   * Step steering arbitration, 720°/s mechanical slew limiter, 15:1 reduction & Ackermann geometry.
   * Modes:
   *   - 'switch': Dual-input Joy-Con Gyro + Thumbstick Priority Override
   *   - 'keyboard': Direct keyboard target with self-centering + 720°/s damper
   *   - 'camera': Direct 5-finger hand-on-wheel target + 720°/s damper
   */
  step(dt, {
    mode = 'switch',
    gyroTiltDeg = 0.0,
    gyroEnabled = false,
    rawStick = 0.0,
    keyboardSteer = 0.0, // -1 left, 0 neutral, +1 right
    cameraWheelDeg = null,
    speedMps = 0.0,
  }) {
    if (mode === 'switch') {
      this.gyroTargetDeg = gyroEnabled ? this.mapGyroDeg(gyroTiltDeg) : 0.0;
      const stickRes = this.mapStick(rawStick);
      this.stickTargetDeg = stickRes.deg;

      // Priority Override: stick outside ±0.08 takes 100% ownership over 65 ms linear blend
      const wGoal = stickRes.active ? 1.0 : 0.0;
      const maxDw = dt / this.blendDurationSec;
      this.blendWeight += THREE.MathUtils.clamp(wGoal - this.blendWeight, -maxDw, maxDw);

      this.targetWheelDeg =
        (1.0 - this.blendWeight) * this.gyroTargetDeg +
        this.blendWeight * this.stickTargetDeg;

      if (this.blendWeight > 0.95) this.activeSource = 'STICK OVERRIDE';
      else if (this.blendWeight > 0.05) this.activeSource = 'BLENDING';
      else if (gyroEnabled && Math.abs(this.gyroTargetDeg) > 0.05) this.activeSource = 'GYRO';
      else this.activeSource = gyroEnabled ? 'GYRO (0°)' : 'CENTER';
    } else if (mode === 'camera' && cameraWheelDeg !== null) {
      this.targetWheelDeg = THREE.MathUtils.clamp(cameraWheelDeg, -this.maxWheelDeg, this.maxWheelDeg);
      this.activeSource = '5-FINGER HANDS';
    } else if (mode === 'keyboard') {
      if (Math.abs(keyboardSteer) > 0.01) {
        // Progressive keyboard steering ramp (comfortable control, up to full ±450° lock)
        const rateDegPerSec = 310.0;
        this.targetWheelDeg = THREE.MathUtils.clamp(
          this.wheelAngleDeg + keyboardSteer * rateDegPerSec * dt,
          -this.maxWheelDeg,
          this.maxWheelDeg
        );
        this.activeSource = 'KEYBOARD';
      } else {
        // Pure mechanical self-centering caster return toward 0.0° when keys released
        const returnRate = 260.0 + Math.abs(speedMps) * 14.0;
        const stepBack = Math.min(Math.abs(this.wheelAngleDeg), returnRate * dt);
        this.targetWheelDeg = this.wheelAngleDeg - Math.sign(this.wheelAngleDeg) * stepBack;
        this.activeSource = Math.abs(this.wheelAngleDeg) < 0.2 ? 'STRAIGHT 0.0°' : 'CASTER RETURN';
      }
    } else {
      // Unheld camera wheel gently returns toward 0.0° via mechanical caster torque
      const casterRate = Math.abs(speedMps) > 0.5 ? 120.0 + Math.abs(speedMps) * 10.0 : 0.0;
      const stepBack = Math.min(Math.abs(this.wheelAngleDeg), casterRate * dt);
      this.targetWheelDeg = this.wheelAngleDeg - Math.sign(this.wheelAngleDeg) * stepBack;
      this.activeSource = 'FREE CASTER';
    }

    // Enforce 720°/s mechanical angular velocity damper (48°/s at front tires)
    const maxStepDeg = this.maxSlewDegPerSec * dt;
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

    // Snap sub-0.01° dust to exact 0.0° straight when target is 0.0°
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
      // Literal straight: exactly 0.0° relative to chassis longitudinal centerline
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
      // Clockwise Right Turn -> Right front tire is inside (sharper), Left front tire is outside
      this.frDeg = innerDeg;
      this.flDeg = outerDeg;
    } else {
      // Counter-Clockwise Left Turn -> Left front tire is inside (sharper), Right front tire is outside
      this.flDeg = -innerDeg;
      this.frDeg = -outerDeg;
    }
  }
}
