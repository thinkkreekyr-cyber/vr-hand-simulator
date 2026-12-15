import * as THREE from 'three';
import { WORKSPACE_BOUNDS, TABLE_TOP_Y } from './sceneWorld.js';
import { SwitchGyro } from './switchGyro.js';

function deadzone(v, dz = 0.16) {
  if (Math.abs(v) < dz) return 0;
  return (v - Math.sign(v) * dz) / (1 - dz);
}

/** Progressive non-linear curve: ultra-calm near center, responsive at full deflection */
function progressiveCurve(v) {
  const a = Math.abs(v);
  return Math.sign(v) * (0.32 * a + 0.68 * a * a);
}

/**
 * Nintendo Switch Bluetooth Gamepad + WebHID 6-Axis Gyro Driver
 * Supports both Workbench Lab (5-finger hand & forearm/wrist control)
 * and Driving Simulator (6-axis Gyro Wheel Steering + Stick Steering + Pedals).
 */
export class SwitchController {
  constructor({ onAction, onGyroStatus } = {}) {
    this.onAction = onAction || (() => {});
    this.layoutMode = 'auto'; // 'auto' | 'dual' | 'single'
    this.gyroMode = 'rotate'; // 'rotate' | 'motion' | 'off'
    this.motionPedalAssist = false; // Optional Joy-Con User-Relative Pitch -> subtle forward-tilt throttle / back-tilt brake
    this.activeSingleSide = 'right';
    this.sensitivity = 0.85;
    this.drivingSteerSensitivity = 0.65;

    this.gyro = new SwitchGyro({ onStatus: onGyroStatus });

    this.state = {
      left: {
        position: new THREE.Vector3(-0.25, TABLE_TOP_Y + 0.28, 0.22),
        euler: new THREE.Euler(-0.32, 0, 0, 'YXZ'),
        quaternion: new THREE.Quaternion().setFromEuler(new THREE.Euler(-0.32, 0, 0, 'YXZ')),
        grip: 0,
      },
      right: {
        position: new THREE.Vector3(0.25, TABLE_TOP_Y + 0.28, 0.22),
        euler: new THREE.Euler(-0.32, 0, 0, 'YXZ'),
        quaternion: new THREE.Quaternion().setFromEuler(new THREE.Euler(-0.32, 0, 0, 'YXZ')),
        grip: 0,
      },
    };

    this.drivingInput = {
      rawStick: 0,       // Raw thumbstick X s ∈ [-1, +1] (- left, + right) for SteeringSystem & Jet Roll / Mecha Turn
      rawStickY: 0,      // Raw thumbstick Y (- up/forward, + down/pull-back) for Jet Pitch & Mecha Walk/Run
      gyroTiltDeg: 0,    // User-Relative ROLL φ_user around -Z_user (EXCLUSIVE steering / Jet Aileron Roll axis!)
      lookYawDeg: 0,     // User-Relative YAW ψ_user around +Y_user (Head-look in Car / Jet Rudder Yaw!)
      lookPitchDeg: 0,   // User-Relative PITCH θ_user around +X_user (Camera pitch in Car / Jet Elevator Pitch!)
      gyroEnabled: false,
      throttle: 0,
      brake: 0,
      handbrake: false,
      boostShift: false,
      fireWeapon: false,
    };

    this._prevButtons = new Map();
    this.telemetry = {
      connectedCount: 0,
      names: [],
      detectedType: 'Waiting for Bluetooth controller...',
      leftStick: [0, 0],
      rightStick: [0, 0],
      leftGrip: 0,
      rightGrip: 0,
      activeButtons: [],
      activeSide: this.activeSingleSide,
      gyroConnected: 0,
      gyroEulerDeg: { left: { pitch: 0, yaw: 0, roll: 0 }, right: { pitch: 0, yaw: 0, roll: 0 } },
    };

    window.addEventListener('gamepadconnected', () => this.pollTelemetryOnly());
    window.addEventListener('gamepaddisconnected', () => this.pollTelemetryOnly());
  }

  async connectGyro() {
    return await this.gyro.connect();
  }

  zeroGyro(recalibrate = false) {
    this.gyro.recenterAll(recalibrate);
  }

  recenter() {
    this.state.left.position.set(-0.25, TABLE_TOP_Y + 0.28, 0.22);
    this.state.left.euler.set(-0.32, 0, 0);
    this.state.left.quaternion.setFromEuler(this.state.left.euler);
    this.state.left.grip = 0;

    this.state.right.position.set(0.25, TABLE_TOP_Y + 0.28, 0.22);
    this.state.right.euler.set(-0.32, 0, 0);
    this.state.right.quaternion.setFromEuler(this.state.right.euler);
    this.state.right.grip = 0;

    this.gyro.recenterAll(false);
  }

  _classifyGamepad(gp) {
    const id = (gp.id || '').toLowerCase();
    const isJoyConL = id.includes('joy-con (l)') || id.includes('joy-con l') || id.includes('2006');
    const isJoyConR = id.includes('joy-con (r)') || id.includes('joy-con r') || id.includes('2007');
    const isCombined = id.includes('l+r') || id.includes('pro controller') || id.includes('2009') || id.includes('200e');
    if (isCombined) return 'pro_or_combined';
    if (isJoyConL) return 'joycon_l';
    if (isJoyConR) return 'joycon_r';
    if (gp.axes.length >= 4 && gp.mapping === 'standard') return 'standard_dual';
    return 'single_joycon';
  }

  _readSingleJoyConStick(gp) {
    if (gp.axes.length >= 2 && (Math.abs(gp.axes[0]) > 0.01 || Math.abs(gp.axes[1]) > 0.01)) {
      return [deadzone(gp.axes[0]), deadzone(gp.axes[1])];
    }
    if (gp.axes.length > 9 && gp.axes[9] <= 1.05 && gp.axes[9] >= -1.05) {
      const hat = gp.axes[9];
      const angle = ((hat + 1) / 2) * Math.PI * 2;
      return [Math.sin(angle), -Math.cos(angle)];
    }
    return [0, 0];
  }

  _justPressed(gpKey, btnIdx, pressed) {
    const k = `${gpKey}:${btnIdx}`;
    const prev = this._prevButtons.get(k) || false;
    this._prevButtons.set(k, pressed);
    return pressed && !prev;
  }

  pollTelemetryOnly() {
    const pads = Array.from(navigator.getGamepads ? navigator.getGamepads() : []).filter(Boolean);
    const gyroSummary = this.gyro.getSummary();
    this.telemetry.connectedCount = Math.max(pads.length, gyroSummary.connectedCount);
    this.telemetry.gyroConnected = gyroSummary.connectedCount;
    this.telemetry.names = pads.length ? pads.map((p) => p.id) : gyroSummary.names;
    if (this.telemetry.connectedCount === 0) {
      this.telemetry.detectedType = 'Press any button on Switch controller (or Connect Gyro)';
    }
  }

  getDrivingInputs() {
    return this.drivingInput;
  }

  update(dt, active, envId = 'workbench') {
    const pads = Array.from(navigator.getGamepads ? navigator.getGamepads() : []).filter(Boolean);
    const gyroSummary = this.gyro.getSummary();

    this.telemetry.connectedCount = Math.max(pads.length, gyroSummary.connectedCount);
    this.telemetry.gyroConnected = gyroSummary.connectedCount;
    this.telemetry.names = pads.length ? pads.map((p) => p.id) : gyroSummary.names;
    this.telemetry.activeButtons = [];
    this.telemetry.activeSide = this.activeSingleSide;

    // Reset driving inputs for this frame
    this.drivingInput = {
      rawStick: 0,
      rawStickY: 0,
      gyroTiltDeg: 0,
      lookYawDeg: 0,
      lookPitchDeg: 0,
      gyroEnabled: false,
      throttle: 0,
      brake: 0,
      handbrake: false,
      boostShift: false,
      fireWeapon: false,
    };

    const moveSpeed = 0.85 * this.sensitivity;
    const ySpeed = 0.72 * this.sensitivity;
    const rotSpeed = 2.1 * this.sensitivity;

    if (pads.length > 0) {
      const classified = pads.map((gp) => ({ gp, kind: this._classifyGamepad(gp) }));
      const joyL = classified.find((c) => c.kind === 'joycon_l');
      const joyR = classified.find((c) => c.kind === 'joycon_r');
      const dualPad = classified.find((c) => c.kind === 'pro_or_combined' || c.kind === 'standard_dual');

      pads.forEach((gp, pIdx) => {
        gp.buttons.forEach((b, bIdx) => {
          if (b.pressed) this.telemetry.activeButtons.push(`P${pIdx + 1}:B${bIdx}`);
        });
      });

      if (active) {
        if (envId === 'driving') {
          this._driveVehicleFromGamepad(dualPad, joyL, joyR, classified[0]);
        } else {
          const useSingle =
            this.layoutMode === 'single' ||
            (this.layoutMode === 'auto' && !dualPad && !(joyL && joyR));

          if (!useSingle && joyL && joyR) {
            this.telemetry.detectedType = 'Dual Joy-Cons (L + R)';
            this._driveJoyConHand(joyL.gp, 'left', dt, moveSpeed, ySpeed, rotSpeed);
            this._driveJoyConHand(joyR.gp, 'right', dt, moveSpeed, ySpeed, rotSpeed);
          } else if (!useSingle && (dualPad || pads[0])) {
            const gp = (dualPad || classified[0]).gp;
            this.telemetry.detectedType = 'Switch Pro / Dual-Stick Mode';
            this._driveDualStick(gp, dt, moveSpeed, ySpeed, rotSpeed);
          } else {
            const entry = joyL || joyR || classified[0];
            this.telemetry.detectedType = `Single Joy-Con (${this.activeSingleSide.toUpperCase()} Hand)`;
            this._driveJoyConHand(entry.gp, this.activeSingleSide, dt, moveSpeed, ySpeed, rotSpeed, true);
          }
        }
      } else {
        this.telemetry.detectedType = dualPad
          ? 'Switch Pro / Dual Joy-Con Ready'
          : joyL && joyR
          ? 'Dual Joy-Cons (L + R) Ready'
          : 'Single Joy-Con Ready';
      }
    } else if (gyroSummary.connectedCount > 0) {
      this.telemetry.detectedType = `WebHID Direct: ${gyroSummary.names.join(' + ')}`;
      if (active) {
        if (envId === 'driving') {
          this._driveVehicleFromWebHid();
        } else {
          this._driveFromWebHidFallback(dt, moveSpeed, ySpeed);
        }
      }
    } else {
      this.telemetry.detectedType = 'Press any button on Switch controller (or Connect Gyro)';
      this.telemetry.leftStick = [0, 0];
      this.telemetry.rightStick = [0, 0];
    }

    this._applyGyro(dt, active, envId);
    return this._buildTargets();
  }

  _driveVehicleFromGamepad(dualPad, joyL, joyR, fallback) {
    const primary = dualPad || joyL || joyR || fallback;
    if (!primary) return;
    const gp = primary.gp;
    const b = (i) => gp.buttons[i]?.pressed || false;
    const val = (i) => gp.buttons[i]?.value || 0;

    let rawLx = 0;
    let rawLy = 0;
    if (dualPad) {
      rawLx = gp.axes[0] || 0;
      rawLy = gp.axes[1] || 0;
      this.telemetry.detectedType = 'Switch Pro / Dual — Physics Driving';
    } else {
      if (gp.axes.length >= 2 && (Math.abs(gp.axes[0]) > 0.005 || Math.abs(gp.axes[1]) > 0.005)) {
        rawLx = gp.axes[0];
        rawLy = gp.axes[1];
      } else {
        [rawLx, rawLy] = this._readSingleJoyConStick(gp);
      }
      this.telemetry.detectedType = 'Switch Joy-Con — Physics Driving';
    }

    this.telemetry.leftStick = [deadzone(rawLx, 0.08), deadzone(rawLy, 0.08)];
    this.drivingInput.rawStick = THREE.MathUtils.clamp(rawLx, -1, 1);
    this.drivingInput.rawStickY = THREE.MathUtils.clamp(rawLy, -1, 1);

    // Exact Section 5 Joy-Con Bindings + Tri-Form Transform (Plus button / B9)!
    //   ZR(7) / R(5) / SR -> Progressive Throttle / Afterburner; ZL(6) / L(4) / SL -> Brake / Airbrake
    //   X(3) / Y(2) -> Gear Shift (D/R) or Landing Gear (Y in Jet); B(0) / Minus(8) -> Flip Upright; Plus(9) -> Transform Car/Jet/Mecha
    //   Stick-Click L3(10) / R3(11) -> Recenter Gyro Neutral
    let throttle = Math.max(val(7), val(5), b(7) || b(5) ? 1 : 0);
    let brake = Math.max(val(6), val(4), b(6) || b(4) ? 1 : 0);
    let handbrake = b(1); // A = Handbrake / Mecha Jump & Hover

    if (joyR && joyR !== primary) {
      const rb = (i) => joyR.gp.buttons[i]?.pressed || false;
      throttle = Math.max(throttle, rb(7) || rb(5) ? 1 : 0);
      brake = Math.max(brake, rb(6) || rb(4) ? 1 : 0);
    }

    this.drivingInput.throttle = throttle;
    this.drivingInput.brake = brake;
    this.drivingInput.handbrake = handbrake;
    this.drivingInput.boostShift = throttle > 0.85 && (b(5) || b(7));
    this.drivingInput.fireWeapon = b(7); // ZR = Rapid-Fire Laser Blasters (when deployed / in Arena!)

    if (this._justPressed(gp.index, 3, b(3))) this.onAction('gearDriveOrSlash'); // X = Drive (D) / Mecha Sword Slash!
    if (this._justPressed(gp.index, 2, b(2))) this.onAction('gearReverse');      // Y = Reverse (R) / Toggle Jet Gear
    if (this._justPressed(gp.index, 0, b(0)) || this._justPressed(gp.index, 8, b(8))) {
      this.onAction('flipCar');                                                  // B / Minus = Flip Upright
    }
    if (this._justPressed(gp.index, 9, b(9))) {
      this.onAction('cycleForm');                                                // Plus = Tri-Form Transform!
    }
    if (this._justPressed(gp.index, 10, b(10)) || this._justPressed(gp.index, 11, b(11))) {
      this.zeroGyro(false);                                                      // L3 / R3 = Recenter Gyro
    }
    if (this._justPressed(gp.index, 12, b(12))) this.onAction('toggleWeapons');  // D-Up = Deploy/Stow Laser Weapons!
    if (this._justPressed(gp.index, 13, b(13))) this.onAction('gearDown');
    if (this._justPressed(gp.index, 14, b(14))) this.onAction('reassembleCar');    // D-Left = Mystical Reassemble
    if (this._justPressed(gp.index, 15, b(15))) this.onAction('toggleHeadlights'); // D-Right = Headlights High/Low
  }

  _driveVehicleFromWebHid() {
    for (const dev of this.gyro.devices.values()) {
      const b = dev.buttons;
      const rawStick = dev.kind === 'joycon_r' ? dev.stickR : dev.stickL;
      const sx = THREE.MathUtils.clamp(rawStick[0], -1, 1);
      const sy = THREE.MathUtils.clamp(rawStick[1], -1, 1);
      this.telemetry.leftStick = [deadzone(sx, 0.08), deadzone(sy, 0.08)];

      if (Math.abs(sx) > Math.abs(this.drivingInput.rawStick)) {
        this.drivingInput.rawStick = sx;
      }
      if (Math.abs(sy) > Math.abs(this.drivingInput.rawStickY)) {
        this.drivingInput.rawStickY = sy;
      }
      if (b.zr || b.r || b.sr) this.drivingInput.throttle = 1;
      if (b.zl || b.l || b.sl) this.drivingInput.brake = 1;
      if (b.a) this.drivingInput.handbrake = true;
      if (b.zr && b.r) this.drivingInput.boostShift = true;
      if (b.zr) this.drivingInput.fireWeapon = true;

      if (this._justPressed(`hid-${dev.kind}`, 'x', b.x)) this.onAction('gearDriveOrSlash');
      if (this._justPressed(`hid-${dev.kind}`, 'y', b.y)) this.onAction('gearReverse');
      if (this._justPressed(`hid-${dev.kind}`, 'b', b.b) || this._justPressed(`hid-${dev.kind}`, 'minus', b.minus)) {
        this.onAction('flipCar');
      }
      if (this._justPressed(`hid-${dev.kind}`, 'plus', b.plus)) {
        this.onAction('cycleForm');
      }
      if (this._justPressed(`hid-${dev.kind}`, 'dUp', b.dUp)) this.onAction('toggleWeapons');
      if (this._justPressed(`hid-${dev.kind}`, 'dDown', b.dDown)) this.onAction('gearDown');
      if (this._justPressed(`hid-${dev.kind}`, 'dLeft', b.dLeft)) this.onAction('reassembleCar');
      if (this._justPressed(`hid-${dev.kind}`, 'dRight', b.dRight)) this.onAction('toggleHeadlights');
    }
  }

  _driveFromWebHidFallback(dt, moveSpeed, ySpeed) {
    for (const dev of this.gyro.devices.values()) {
      const b = dev.buttons;
      const side =
        dev.kind === 'joycon_l' ? 'left' : dev.kind === 'joycon_r' ? 'right' : this.activeSingleSide;

      if (dev.kind === 'pro') {
        const [lx, ly] = [deadzone(dev.stickL[0]), deadzone(dev.stickL[1])];
        const [rx, ry] = [deadzone(dev.stickR[0]), deadzone(dev.stickR[1])];
        this.telemetry.leftStick = [lx, ly];
        this.telemetry.rightStick = [rx, ry];

        this.state.left.position.x += lx * moveSpeed * dt;
        this.state.left.position.z += ly * moveSpeed * dt;
        if (b.dUp) this.state.left.position.y += ySpeed * dt;
        if (b.dDown) this.state.left.position.y -= ySpeed * dt;
        this.state.left.grip = b.zl || b.l ? 1 : 0;

        this.state.right.position.x += rx * moveSpeed * dt;
        this.state.right.position.z += ry * moveSpeed * dt;
        if (b.x) this.state.right.position.y += ySpeed * dt;
        if (b.b) this.state.right.position.y -= ySpeed * dt;
        this.state.right.grip = b.zr || b.r ? 1 : 0;

        if (this._justPressed('hid-pro', 'y', b.y)) this.onAction('resetPrimary');
        if (this._justPressed('hid-pro', 'a', b.a)) this.recenter();
        if (this._justPressed('hid-pro', 'plus', b.plus)) this.onAction('cycleMode');

        this._clampHand(this.state.left);
        this._clampHand(this.state.right);
      } else {
        const rawStick = dev.kind === 'joycon_l' ? dev.stickL : dev.stickR;
        const [sx, sy] = [deadzone(rawStick[0]), deadzone(rawStick[1])];
        if (side === 'left') this.telemetry.leftStick = [sx, sy];
        else this.telemetry.rightStick = [sx, sy];

        const hand = this.state[side];
        hand.position.x += sx * moveSpeed * dt;
        hand.position.z += sy * moveSpeed * dt;
        if (b.dUp || b.x) hand.position.y += ySpeed * dt;
        if (b.dDown || b.b) hand.position.y -= ySpeed * dt;
        hand.grip = b.zl || b.zr || b.l || b.r || b.sl || b.sr ? 1 : 0;
        if (this._justPressed(`hid-${dev.kind}`, 'plus', b.plus)) this.onAction('resetPrimary');
        this._clampHand(hand);
      }
    }
  }

  _applyGyro(dt, active, envId) {
    // In Driving Simulator: strictly separate User-Relative Roll (steering), Pitch (camera/optional pedal), Yaw (head-look)!
    if (active && envId === 'driving' && this.gyroMode !== 'off') {
      const imu =
        this.gyro.getBySide('right', this.activeSingleSide) ||
        this.gyro.getBySide('left', this.activeSingleSide);
      if (imu) {
        this.drivingInput.gyroEnabled = true;
        this.drivingInput.gyroTiltDeg = imu.userRollDeg;   // EXCLUSIVE Motion Steering Axis (φ_user)
        this.drivingInput.lookPitchDeg = imu.userPitchDeg; // Vertical Camera Pitch (θ_user)
        this.drivingInput.lookYawDeg = imu.userYawDeg;     // Horizontal Head-Look Glance (ψ_user)

        // Optional Pitch Motion Pedal Assist (disabled by default; NEVER affects steering)
        if (this.motionPedalAssist) {
          const p = imu.userPitchDeg; // Forward tilt down = negative pitch, Back tilt up = positive pitch
          if (p < -8.0) {
            const pitchGas = THREE.MathUtils.clamp((-p - 8.0) / 32.0, 0, 1);
            this.drivingInput.throttle = Math.max(this.drivingInput.throttle, pitchGas);
          } else if (p > 8.0) {
            const pitchBrk = THREE.MathUtils.clamp((p - 8.0) / 32.0, 0, 1);
            this.drivingInput.brake = Math.max(this.drivingInput.brake, pitchBrk);
          }
        }
      }
    }

    for (const side of ['left', 'right']) {
      const imu = this.gyro.getBySide(side, this.activeSingleSide);
      const hand = this.state[side];

      if (imu && this.gyroMode !== 'off') {
        if (active && envId !== 'driving') {
          hand.quaternion.copy(imu.quaternion);
          hand.euler.copy(imu.euler);

          if (this.gyroMode === 'motion') {
            const aimGain = 0.24 * this.sensitivity;
            hand.position.x -= imu.gyroVel.y * aimGain * dt;
            hand.position.y += imu.gyroVel.x * aimGain * dt;
            this._clampHand(hand);
          }
        }
        this.telemetry.gyroEulerDeg[side] = {
          pitch: Math.round(imu.userPitchDeg),
          yaw: Math.round(imu.userYawDeg),
          roll: Math.round(imu.userRollDeg),
        };
      } else {
        hand.quaternion.setFromEuler(hand.euler);
        this.telemetry.gyroEulerDeg[side] = {
          pitch: Math.round(THREE.MathUtils.radToDeg(hand.euler.x)),
          yaw: Math.round(THREE.MathUtils.radToDeg(hand.euler.y)),
          roll: Math.round(THREE.MathUtils.radToDeg(hand.euler.z)),
        };
      }
    }
  }

  _driveDualStick(gp, dt, moveSpeed, ySpeed, rotSpeed) {
    const b = (i) => gp.buttons[i]?.pressed || false;
    const val = (i) => gp.buttons[i]?.value || 0;

    const lx = deadzone(gp.axes[0] || 0);
    const ly = deadzone(gp.axes[1] || 0);
    const rx = deadzone(gp.axes[2] || 0);
    const ry = deadzone(gp.axes[3] || 0);

    this.telemetry.leftStick = [lx, ly];
    this.telemetry.rightStick = [rx, ry];

    const lMod = b(4);
    const rMod = b(5);

    const left = this.state.left;
    if (lMod) {
      left.position.y -= ly * ySpeed * dt;
      left.euler.z -= lx * rotSpeed * dt;
    } else {
      left.position.x += lx * moveSpeed * dt;
      left.position.z += ly * moveSpeed * dt;
    }
    if (b(12)) left.position.y += ySpeed * dt;
    if (b(13)) left.position.y -= ySpeed * dt;
    if (b(14)) left.euler.z += rotSpeed * dt;
    if (b(15)) left.euler.z -= rotSpeed * dt;

    const right = this.state.right;
    if (rMod) {
      right.position.y -= ry * ySpeed * dt;
      right.euler.z -= rx * rotSpeed * dt;
    } else {
      right.position.x += rx * moveSpeed * dt;
      right.position.z += ry * moveSpeed * dt;
    }
    if (b(3)) right.position.y += ySpeed * dt;
    if (b(0)) right.position.y -= ySpeed * dt;

    left.grip = Math.max(val(6), b(6) ? 1 : 0);
    right.grip = Math.max(val(7), b(7) ? 1 : 0);
    this.telemetry.leftGrip = left.grip;
    this.telemetry.rightGrip = right.grip;

    if (this._justPressed(gp.index, 2, b(2))) this.onAction('resetPrimary');
    if (this._justPressed(gp.index, 1, b(1))) this.recenter();
    if (this._justPressed(gp.index, 9, b(9))) this.onAction('cycleMode');

    this._clampHand(left);
    this._clampHand(right);
  }

  _driveJoyConHand(gp, side, dt, moveSpeed, ySpeed, rotSpeed, allowHandToggle = false) {
    const b = (i) => gp.buttons[i]?.pressed || false;
    const [sx, sy] = this._readSingleJoyConStick(gp);

    if (side === 'left') this.telemetry.leftStick = [sx, sy];
    else this.telemetry.rightStick = [sx, sy];

    const hand = this.state[side];
    hand.position.x += sx * moveSpeed * dt;
    hand.position.z += sy * moveSpeed * dt;

    if (b(3) || b(12)) hand.position.y += ySpeed * dt;
    if (b(0) || b(13)) hand.position.y -= ySpeed * dt;
    if (b(2) || b(14)) hand.euler.z += rotSpeed * dt;
    if (b(1) || b(15)) hand.euler.z -= rotSpeed * dt;

    const gripPressed = b(4) || b(5) || b(6) || b(7);
    hand.grip = gripPressed ? 1 : 0;
    if (side === 'left') this.telemetry.leftGrip = hand.grip;
    else this.telemetry.rightGrip = hand.grip;

    if (allowHandToggle && (this._justPressed(gp.index, 10, b(10)) || this._justPressed(gp.index, 8, b(8)))) {
      this.activeSingleSide = this.activeSingleSide === 'right' ? 'left' : 'right';
    }
    if (this._justPressed(gp.index, 9, b(9))) {
      this.onAction('resetPrimary');
    }

    this._clampHand(hand);
  }

  _clampHand(hand) {
    // Generous unclamped rotation & movement range (no artificial forearm/wrist limits!)
    hand.position.x = THREE.MathUtils.clamp(hand.position.x, -1.6, 1.6);
    hand.position.y = THREE.MathUtils.clamp(hand.position.y, 0.4, 2.2);
    hand.position.z = THREE.MathUtils.clamp(hand.position.z, -1.2, 1.2);
  }

  _buildTargets() {
    const build = (c) => ({
      visible: true,
      position: c.position.clone(),
      quaternion: c.quaternion.clone(),
      curls: [c.grip, c.grip, c.grip, c.grip, c.grip],
      grip: c.grip,
      pinch: c.grip,
    });
    return {
      left: build(this.state.left),
      right: build(this.state.right),
    };
  }
}
