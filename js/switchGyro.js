import * as THREE from 'three';

const NINTENDO_VID = 0x057e;
const PID_JOYCON_L = 0x2006;
const PID_JOYCON_R = 0x2007;
const PID_PRO = 0x2009;

const GYRO_TO_RAD_S = (2000 / 32768) * (Math.PI / 180);
const ACCEL_TO_G = 8 / 32768;
const SAMPLE_DT = 0.005; // 3 samples per 15ms packet (~200Hz effective)

function makeSubcommandPacket(packetNum, subcommand, args = []) {
  const buf = new Uint8Array(48);
  buf[0] = packetNum & 0x0f;
  buf[1] = 0x00; buf[2] = 0x01; buf[3] = 0x40; buf[4] = 0x40;
  buf[5] = 0x00; buf[6] = 0x01; buf[7] = 0x40; buf[8] = 0x40;
  buf[9] = subcommand;
  for (let i = 0; i < args.length; i++) {
    buf[10 + i] = args[i];
  }
  return buf;
}

function classifyPid(pid) {
  if (pid === PID_JOYCON_L) return 'joycon_l';
  if (pid === PID_JOYCON_R) return 'joycon_r';
  if (pid === PID_PRO) return 'pro';
  return 'unknown';
}

/**
 * Nintendo Switch WebHID 6-Axis IMU Driver with Strict User-Relative Coordinate Calibration:
 *   Player-Relative Frame:
 *     +X_user = Player's Right
 *     +Y_user = Straight Up toward ceiling (captured resting gravity vector g0)
 *     -Z_user = Forward toward the monitor (forearm longitudinal axis)
 *
 *   On initial connection or Recenter Neutral, captures resting gravity g0 and nominal resting forward
 *   direction to build an exact orthonormal calibration Matrix3 R_cal mapping raw IMU gyro/accel into:
 *     - User-Relative ROLL  (φ_user, rotation around -Z_user forearm axis): EXCLUSIVE Motion Steering Axis
 *     - User-Relative PITCH (θ_user, rotation around +X_user horizontal axis): Camera Pitch / Optional Pedal Assist
 *     - User-Relative YAW   (ψ_user, rotation around +Y_user vertical gravity axis): Driver Head-Look / Glance Yaw
 */
export class SwitchGyro {
  constructor({ onStatus } = {}) {
    this.onStatus = onStatus || (() => {});
    this.supported = typeof navigator !== 'undefined' && 'hid' in navigator;
    this.devices = new Map();
    this.gyroGain = 1.0;
    this.invertAxes = false;
    this.gripPosture = 'horizontal'; // 'horizontal' | 'vertical'

    if (this.supported) {
      navigator.hid.addEventListener('disconnect', (e) => {
        if (this.devices.has(e.device)) {
          this.devices.delete(e.device);
          this._emitStatus();
        }
      });
      this._autoAttachAuthorized();
    }
  }

  async _autoAttachAuthorized() {
    try {
      const granted = await navigator.hid.getDevices();
      for (const dev of granted) {
        if (dev.vendorId === NINTENDO_VID) {
          await this._attachDevice(dev);
        }
      }
    } catch {
      // Silent on startup
    }
  }

  async connect() {
    if (!this.supported) {
      this.onStatus('WebHID requires Chrome or Edge (Safari lacks WebHID)', 'error');
      return false;
    }
    try {
      const selected = await navigator.hid.requestDevice({
        filters: [
          { vendorId: NINTENDO_VID, productId: PID_JOYCON_L },
          { vendorId: NINTENDO_VID, productId: PID_JOYCON_R },
          { vendorId: NINTENDO_VID, productId: PID_PRO },
        ],
      });
      if (!selected.length) return false;

      for (const dev of selected) {
        await this._attachDevice(dev);
      }
      return true;
    } catch (err) {
      this.onStatus(`WebHID connect error: ${err.message || err.name}`, 'error');
      return false;
    }
  }

  /**
   * Builds exact orthonormal Sensor-to-User rotation matrix R_cal from captured resting gravity g0
   * and nominal resting forward axis so (+X_user=Right, +Y_user=Up, -Z_user=Forward toward monitor).
   */
  _buildUserCalibrationMatrix(state, rawGravityVec) {
    const upSensor = rawGravityVec.clone();
    if (upSensor.lengthSq() < 0.05) upSensor.set(0, 0, 1);
    upSensor.normalize();

    // Nominal resting forward (-Z_user) direction in controller sensor coordinates by hardware & grip posture
    let fwdGuess;
    if (state.kind === 'pro') {
      fwdGuess = new THREE.Vector3(1, 0, 0);
    } else if (this.gripPosture === 'vertical') {
      // Vertical single Joy-Con: top rail / trigger pointing forward toward monitor
      fwdGuess = state.kind === 'joycon_r' ? new THREE.Vector3(-1, 0, 0) : new THREE.Vector3(1, 0, 0);
    } else {
      // Horizontal wheel grip: SL/SR edge pointing forward toward monitor
      fwdGuess = state.kind === 'joycon_r' ? new THREE.Vector3(0, -1, 0) : new THREE.Vector3(0, 1, 0);
    }

    // Orthogonalize forward vector perpendicular to captured gravity g0
    const fwdSensor = fwdGuess.clone().addScaledVector(upSensor, -fwdGuess.dot(upSensor));
    if (fwdSensor.lengthSq() < 1e-3) {
      // Fallback perpendicular axis if held straight vertical on its end
      const alt = Math.abs(upSensor.x) < 0.8 ? new THREE.Vector3(1, 0, 0) : new THREE.Vector3(0, 1, 0);
      fwdSensor.copy(alt).addScaledVector(upSensor, -alt.dot(upSensor));
    }
    fwdSensor.normalize();

    // +Z_user = -Forward, +X_user = Forward × Up (Player's Right)
    const rightSensor = new THREE.Vector3().crossVectors(fwdSensor, upSensor).normalize();
    const backSensor = fwdSensor.clone().negate();

    // Rows of R_cal are [rightSensor^T; upSensor^T; backSensor^T] so v_user = R_cal * v_sensor
    state.calMatrix.set(
      rightSensor.x, rightSensor.y, rightSensor.z,
      upSensor.x,    upSensor.y,    upSensor.z,
      backSensor.x,  backSensor.y,  backSensor.z
    );
    state.g0Sensor.copy(upSensor);
    state.calibratedFrame = true;
  }

  async _attachDevice(device) {
    if (this.devices.has(device)) return;
    if (!device.opened) {
      await device.open();
    }

    const kind = classifyPid(device.productId);
    const state = {
      device,
      kind,
      name:
        kind === 'joycon_l'
          ? 'Joy-Con (L)'
          : kind === 'joycon_r'
          ? 'Joy-Con (R)'
          : kind === 'pro'
          ? 'Switch Pro'
          : device.productName || 'Switch HID',
      packetNum: 0,
      calibrating: true,
      calSamples: 0,
      bias: new THREE.Vector3(),
      biasAccum: new THREE.Vector3(),
      accelAccum: new THREE.Vector3(),
      g0Sensor: new THREE.Vector3(0, 0, 1),
      calMatrix: new THREE.Matrix3().identity(),
      calibratedFrame: false,
      // Sandbox 3D hand orientation
      euler: new THREE.Euler(-0.35, 0, 0, 'YXZ'),
      quaternion: new THREE.Quaternion().setFromEuler(new THREE.Euler(-0.35, 0, 0, 'YXZ')),
      // Strictly separated Player-Relative Angles (radians & degrees):
      userRollRad: 0,    // φ_user around -Z_user (forearm axis): EXCLUSIVE steering axis (+CW right, -CCW left)
      userPitchRad: 0,   // θ_user around +X_user (horizontal left-right): camera pitch / optional pedal assist
      userYawRad: 0,     // ψ_user around +Y_user (vertical gravity): horizontal head-look glance
      userRollSmoothRad: 0,
      userRollDeg: 0,
      userPitchDeg: 0,
      userYawDeg: 0,
      steerTiltDeg: 0,   // Alias to userRollDeg for SteeringSystem
      gyroVel: new THREE.Vector3(), // Player-relative [ω_pitch, ω_yaw, ω_roll] rad/s
      accel: new THREE.Vector3(0, 1, 0),
      lastRawAccel: new THREE.Vector3(0, 0, 1),
      stickL: [0, 0],
      stickR: [0, 0],
      buttons: {
        zl: false, zr: false, l: false, r: false, sl: false, sr: false,
        a: false, b: false, x: false, y: false,
        plus: false, minus: false, home: false, capture: false,
        dUp: false, dDown: false, dLeft: false, dRight: false,
      },
      lastPacketAt: performance.now(),
    };

    device.addEventListener('inputreport', (e) => this._onInputReport(state, e));
    this.devices.set(device, state);

    await this._sendSubcommand(state, 0x40, [0x01]);
    await new Promise((r) => setTimeout(r, 40));
    await this._sendSubcommand(state, 0x03, [0x30]);

    this._emitStatus();
  }

  async _sendSubcommand(state, subcmd, args) {
    try {
      const pkt = makeSubcommandPacket(state.packetNum++, subcmd, args);
      await state.device.sendReport(0x01, pkt);
    } catch (err) {
      console.warn('Switch WebHID subcommand failed:', err);
    }
  }

  /**
   * Captures current resting gravity g0 and forward reference, zeroing Player-Relative Roll, Pitch, and Yaw.
   */
  recenterAll(recalibrateBias = false) {
    for (const st of this.devices.values()) {
      this._buildUserCalibrationMatrix(st, st.lastRawAccel);
      st.euler.set(-0.35, 0, 0, 'YXZ');
      st.quaternion.setFromEuler(st.euler);
      st.userRollRad = 0;
      st.userRollSmoothRad = 0;
      st.userPitchRad = 0;
      st.userYawRad = 0;
      st.userRollDeg = 0;
      st.userPitchDeg = 0;
      st.userYawDeg = 0;
      st.steerTiltDeg = 0;
      if (recalibrateBias) {
        st.calibrating = true;
        st.calSamples = 0;
        st.biasAccum.set(0, 0, 0);
        st.accelAccum.set(0, 0, 0);
      }
    }
  }

  _emitStatus() {
    const names = Array.from(this.devices.values()).map((d) => d.name);
    if (names.length === 0) {
      this.onStatus('Gyro disconnected (click Connect Switch Gyro)', 'idle');
    } else {
      this.onStatus(`User-Relative IMU Active: ${names.join(' + ')}`, 'active');
    }
  }

  _onInputReport(state, event) {
    const { reportId, data } = event;
    if (reportId !== 0x30 || data.byteLength < 48) return;

    state.lastPacketAt = performance.now();

    // 1. Parse Buttons
    const bRight = data.getUint8(2);
    const bShared = data.getUint8(3);
    const bLeft = data.getUint8(4);

    state.buttons.y = Boolean(bRight & 0x01);
    state.buttons.x = Boolean(bRight & 0x02);
    state.buttons.b = Boolean(bRight & 0x04);
    state.buttons.a = Boolean(bRight & 0x08);
    state.buttons.r = Boolean(bRight & 0x40);
    state.buttons.zr = Boolean(bRight & 0x80);

    state.buttons.minus = Boolean(bShared & 0x01);
    state.buttons.plus = Boolean(bShared & 0x02);
    state.buttons.home = Boolean(bShared & 0x10);
    state.buttons.capture = Boolean(bShared & 0x20);

    state.buttons.dDown = Boolean(bLeft & 0x01);
    state.buttons.dUp = Boolean(bLeft & 0x02);
    state.buttons.dRight = Boolean(bLeft & 0x04);
    state.buttons.dLeft = Boolean(bLeft & 0x08);
    state.buttons.l = Boolean(bLeft & 0x40);
    state.buttons.zl = Boolean(bLeft & 0x80);
    state.buttons.sr = Boolean((bRight & 0x10) || (bLeft & 0x10));
    state.buttons.sl = Boolean((bRight & 0x20) || (bLeft & 0x20));

    if (state.buttons.home || state.buttons.capture) {
      this._buildUserCalibrationMatrix(state, state.lastRawAccel);
      state.euler.set(-0.35, 0, 0, 'YXZ');
      state.quaternion.setFromEuler(state.euler);
      state.userRollRad = 0;
      state.userRollSmoothRad = 0;
      state.userPitchRad = 0;
      state.userYawRad = 0;
      state.userRollDeg = 0;
      state.userPitchDeg = 0;
      state.userYawDeg = 0;
      state.steerTiltDeg = 0;
    }

    // 2. Parse Analog Sticks
    const lxRaw = data.getUint8(5) | ((data.getUint8(6) & 0x0f) << 8);
    const lyRaw = (data.getUint8(6) >> 4) | (data.getUint8(7) << 4);
    const rxRaw = data.getUint8(8) | ((data.getUint8(9) & 0x0f) << 8);
    const ryRaw = (data.getUint8(9) >> 4) | (data.getUint8(10) << 4);
    state.stickL = [
      THREE.MathUtils.clamp((lxRaw - 2048) / 1450, -1, 1),
      THREE.MathUtils.clamp(-(lyRaw - 2048) / 1450, -1, 1),
    ];
    state.stickR = [
      THREE.MathUtils.clamp((rxRaw - 2048) / 1450, -1, 1),
      THREE.MathUtils.clamp(-(ryRaw - 2048) / 1450, -1, 1),
    ];

    // 3. Parse 3 chronological 12-byte IMU frames at ~200 Hz
    for (let i = 0; i < 3; i++) {
      const base = 12 + i * 12;
      const axRaw = data.getInt16(base + 0, true);
      const ayRaw = data.getInt16(base + 2, true);
      const azRaw = data.getInt16(base + 4, true);
      const gxRaw = data.getInt16(base + 6, true);
      const gyRaw = data.getInt16(base + 8, true);
      const gzRaw = data.getInt16(base + 10, true);

      const ax = axRaw * ACCEL_TO_G;
      const ay = ayRaw * ACCEL_TO_G;
      const az = azRaw * ACCEL_TO_G;
      state.lastRawAccel.set(ax, ay, az);

      if (state.calibrating) {
        state.biasAccum.x += gxRaw;
        state.biasAccum.y += gyRaw;
        state.biasAccum.z += gzRaw;
        state.accelAccum.x += ax;
        state.accelAccum.y += ay;
        state.accelAccum.z += az;
        state.calSamples += 1;
        if (state.calSamples >= 75) {
          state.bias.copy(state.biasAccum).divideScalar(state.calSamples);
          const meanG = state.accelAccum.clone().divideScalar(state.calSamples);
          this._buildUserCalibrationMatrix(state, meanG);
          state.calibrating = false;
        }
        continue;
      }

      if (!state.calibratedFrame) {
        this._buildUserCalibrationMatrix(state, state.lastRawAccel);
      }

      const rawOmega = new THREE.Vector3(
        (gxRaw - state.bias.x) * GYRO_TO_RAD_S * this.gyroGain,
        (gyRaw - state.bias.y) * GYRO_TO_RAD_S * this.gyroGain,
        (gzRaw - state.bias.z) * GYRO_TO_RAD_S * this.gyroGain
      );
      const rawAccel = new THREE.Vector3(ax, ay, az);

      // Transform raw controller IMU vectors strictly into Player-Relative Frame (+X=Right, +Y=Up, -Z=Forward)
      const inv = this.invertAxes ? -1 : 1;
      const wUser = rawOmega.clone().applyMatrix3(state.calMatrix).multiplyScalar(inv);
      const aUser = rawAccel.clone().applyMatrix3(state.calMatrix);

      // Noise gate per axis
      const noiseGate = 0.022;
      const omegaPitch = Math.abs(wUser.x) < noiseGate ? 0 : wUser.x;     // Around +X_user (Up/Down tilt)
      const omegaYaw = Math.abs(wUser.y) < noiseGate ? 0 : wUser.y;       // Around +Y_user (Compass left/right)
      // Forearm Roll φ_user: +CW right = rotation around -Z_user = -wUser.z!
      const omegaRollCW = Math.abs(wUser.z) < noiseGate ? 0 : -wUser.z;

      state.gyroVel.set(omegaPitch, omegaYaw, -omegaRollCW);
      state.accel.copy(aUser);

      // Gravity-vector complementary fusion in Player-Relative Frame
      const aMag = aUser.length();
      const alpha = Math.abs(aMag - 1.0) <= 0.22 ? 0.985 : 0.998;
      // When tilted CW around -Z_user by +φ, gravity vector in rotated controller frame has +X component = sin(φ), +Y = cos(φ)
      const accRollCW = Math.atan2(aUser.x, Math.hypot(aUser.y, aUser.z));
      // When pitched nose-up (+θ around +X_user), gravity has +Z component = sin(θ)
      const accPitch = Math.atan2(aUser.z, Math.hypot(aUser.x, aUser.y));

      // 1) User-Relative ROLL (φ_user) — EXCLUSIVE Steering Axis
      state.userRollRad = alpha * (state.userRollRad + omegaRollCW * SAMPLE_DT) + (1 - alpha) * accRollCW;
      const betaLp = SAMPLE_DT / (0.024 + SAMPLE_DT);
      state.userRollSmoothRad += betaLp * (state.userRollRad - state.userRollSmoothRad);
      state.userRollDeg = THREE.MathUtils.radToDeg(state.userRollSmoothRad);
      state.steerTiltDeg = state.userRollDeg;

      // 2) User-Relative PITCH (θ_user) — Camera Pitch / Optional Pedal Assist (NEVER steers!)
      state.userPitchRad = alpha * (state.userPitchRad + omegaPitch * SAMPLE_DT) + (1 - alpha) * accPitch;
      state.userPitchDeg = THREE.MathUtils.radToDeg(state.userPitchRad);

      // 3) User-Relative YAW (ψ_user) — Driver Head-Look Glance Camera Yaw (NEVER steers!)
      state.userYawRad = THREE.MathUtils.clamp(state.userYawRad + omegaYaw * SAMPLE_DT, -1.25, 1.25);
      state.userYawDeg = THREE.MathUtils.radToDeg(state.userYawRad);

      // Sandbox 3D hand orientation (unclamped full 360°)
      state.euler.x = alpha * (state.euler.x + omegaPitch * SAMPLE_DT) + (1 - alpha) * (accPitch - 0.3);
      state.euler.y = state.euler.y + omegaYaw * SAMPLE_DT;
      state.euler.z = state.euler.z - omegaRollCW * SAMPLE_DT;
    }

    state.quaternion.setFromEuler(state.euler);
  }

  getBySide(side, activeSingleSide = 'right') {
    const list = Array.from(this.devices.values());
    if (list.length === 0) return null;

    if (side === 'left') {
      const jl = list.find((d) => d.kind === 'joycon_l');
      if (jl) return jl;
      const pro = list.find((d) => d.kind === 'pro');
      if (pro && activeSingleSide === 'left') return pro;
      return null;
    }

    const jr = list.find((d) => d.kind === 'joycon_r');
    if (jr) return jr;
    const pro = list.find((d) => d.kind === 'pro');
    if (pro) return pro;
    if (list.length === 1 && activeSingleSide === 'right') return list[0];
    return null;
  }

  getSummary() {
    const list = Array.from(this.devices.values());
    return {
      supported: this.supported,
      connectedCount: list.length,
      names: list.map((d) => d.name),
      devices: list,
    };
  }
}
