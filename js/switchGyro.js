import * as THREE from 'three';

const NINTENDO_VID = 0x057e;
const PID_JOYCON_L = 0x2006;
const PID_JOYCON_R = 0x2007;
const PID_PRO = 0x2009;

// Switch IMU scaling constants (±2000 dps gyro, ±8G accel)
const GYRO_TO_RAD_S = (2000 / 32768) * (Math.PI / 180);
const ACCEL_TO_G = 8 / 32768;
const SAMPLE_DT = 0.005; // 3 samples per 15ms packet (~200Hz effective)

function makeSubcommandPacket(packetNum, subcommand, args = []) {
  const buf = new Uint8Array(48);
  buf[0] = packetNum & 0x0f;
  // Neutral rumble data bytes 1..8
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
 * Nintendo Switch WebHID 6-Axis IMU (Gyroscope + Accelerometer) Driver.
 * Streams 180-200Hz gyro + accel from Joy-Con (L), Joy-Con (R), and Switch Pro Controller
 * over Bluetooth via WebHID (Chrome / Edge on macOS), plus parses buttons & sticks directly.
 */
export class SwitchGyro {
  constructor({ onStatus } = {}) {
    this.onStatus = onStatus || (() => {});
    this.supported = typeof navigator !== 'undefined' && 'hid' in navigator;
    this.devices = new Map(); // device -> state
    this.gyroGain = 1.0;
    this.invertAxes = false;
    this.gripPosture = 'horizontal'; // 'horizontal' (wheel grip / Pro) | 'vertical' (single Joy-Con upright)

    if (this.supported) {
      navigator.hid.addEventListener('disconnect', (e) => {
        if (this.devices.has(e.device)) {
          this.devices.delete(e.device);
          this._emitStatus();
        }
      });
      // Re-attach any already-authorized Switch controllers on page load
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
      // Integrated orientation (Pitch X, Yaw Y, Roll Z in radians)
      euler: new THREE.Euler(-0.35, 0, 0, 'YXZ'),
      quaternion: new THREE.Quaternion().setFromEuler(new THREE.Euler(-0.35, 0, 0, 'YXZ')),
      // Dedicated low-pass-filtered steering tilt (rad: -CCW left, +CW right) + neutral tare
      steerFusedRad: 0,
      steerSmoothRad: 0,
      steerZeroRad: 0,
      steerTiltDeg: 0,
      gyroVel: new THREE.Vector3(), // rad/s
      accel: new THREE.Vector3(0, 1, 0),
      // Fallback WebHID buttons & stick values
      stickL: [0, 0],
      stickR: [0, 0],
      buttons: {
        zl: false,
        zr: false,
        l: false,
        r: false,
        sl: false,
        sr: false,
        a: false,
        b: false,
        x: false,
        y: false,
        plus: false,
        minus: false,
        home: false,
        capture: false,
        dUp: false,
        dDown: false,
        dLeft: false,
        dRight: false,
      },
      lastPacketAt: performance.now(),
    };

    device.addEventListener('inputreport', (e) => this._onInputReport(state, e));
    this.devices.set(device, state);

    // Initialize Switch HID: Enable IMU (0x40 = 0x01), then Standard Full 60Hz Report Mode (0x03 = 0x30)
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

  recenterAll(recalibrateBias = false) {
    for (const st of this.devices.values()) {
      st.euler.set(-0.35, 0, 0, 'YXZ');
      st.quaternion.setFromEuler(st.euler);
      st.steerZeroRad = st.steerSmoothRad;
      st.steerTiltDeg = 0;
      if (recalibrateBias) {
        st.calibrating = true;
        st.calSamples = 0;
        st.biasAccum.set(0, 0, 0);
      }
    }
  }

  _emitStatus() {
    const names = Array.from(this.devices.values()).map((d) => d.name);
    if (names.length === 0) {
      this.onStatus('Gyro disconnected (click Connect Switch Gyro)', 'idle');
    } else {
      this.onStatus(`Gyro Active: ${names.join(' + ')}`, 'active');
    }
  }

  _onInputReport(state, event) {
    const { reportId, data } = event;
    if (reportId !== 0x30 || data.byteLength < 48) return;

    state.lastPacketAt = performance.now();

    // 1. Parse Buttons (Bytes 2, 3, 4 after Report ID)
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

    // Home or Capture recenter gyro conveniently on the controller!
    if (state.buttons.home || state.buttons.capture) {
      state.euler.set(-0.35, 0, 0, 'YXZ');
      state.quaternion.setFromEuler(state.euler);
      state.steerZeroRad = state.steerSmoothRad;
      state.steerTiltDeg = 0;
    }

    // 2. Parse Analog Sticks (Bytes 5..7 Left, 8..10 Right — 12-bit packed)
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

    // 3. Parse 3 chronological 12-byte IMU frames starting at byte offset 12
    for (let i = 0; i < 3; i++) {
      const base = 12 + i * 12;
      const axRaw = data.getInt16(base + 0, true);
      const ayRaw = data.getInt16(base + 2, true);
      const azRaw = data.getInt16(base + 4, true);
      const gxRaw = data.getInt16(base + 6, true);
      const gyRaw = data.getInt16(base + 8, true);
      const gzRaw = data.getInt16(base + 10, true);

      if (state.calibrating) {
        state.biasAccum.x += gxRaw;
        state.biasAccum.y += gyRaw;
        state.biasAccum.z += gzRaw;
        state.calSamples += 1;
        if (state.calSamples >= 75) {
          state.bias.copy(state.biasAccum).divideScalar(state.calSamples);
          state.calibrating = false;
        }
        continue;
      }

      // Remove stationary bias and scale to rad/s
      const gx = (gxRaw - state.bias.x) * GYRO_TO_RAD_S * this.gyroGain;
      const gy = (gyRaw - state.bias.y) * GYRO_TO_RAD_S * this.gyroGain;
      const gz = (gzRaw - state.bias.z) * GYRO_TO_RAD_S * this.gyroGain;

      const ax = axRaw * ACCEL_TO_G;
      const ay = ayRaw * ACCEL_TO_G;
      const az = azRaw * ACCEL_TO_G;

      // Map hardware IMU frame -> User-Facing VR frame:
      // Per spec: Joy-Con YAW (gz) drives rotation ALONG THE FOREARM (forearm roll = euler.z), unclamped 360°!
      const inv = this.invertAxes ? -1 : 1;
      let dPitch, dWristYaw, dForearmRoll, accPitch, accRoll;
      if (state.kind === 'joycon_r') {
        // Joy-Con (R): Yaw (gz) = forearm roll; Pitch (gy) = wrist pitch; gx = wrist yaw
        dPitch = gy * inv;
        dForearmRoll = gz * inv;
        dWristYaw = gx * inv;
        accPitch = Math.atan2(-ax, Math.hypot(ay, az)) * inv;
        accRoll = Math.atan2(ay, az) * inv;
      } else if (state.kind === 'joycon_l') {
        // Joy-Con (L): Yaw (gz) = forearm roll; Pitch (-gy) = wrist pitch; -gx = wrist yaw
        dPitch = -gy * inv;
        dForearmRoll = gz * inv;
        dWristYaw = -gx * inv;
        accPitch = Math.atan2(ax, Math.hypot(ay, az)) * inv;
        accRoll = Math.atan2(-ay, az) * inv;
      } else {
        // Switch Pro Controller
        dPitch = -gy * inv;
        dWristYaw = gz * inv;
        dForearmRoll = -gx * inv;
        accPitch = Math.atan2(ax, Math.hypot(ay, az)) * inv;
        accRoll = Math.atan2(-ay, az) * inv;
      }

      const noiseGate = 0.024;
      if (Math.abs(dPitch) < noiseGate) dPitch = 0;
      if (Math.abs(dWristYaw) < noiseGate) dWristYaw = 0;
      if (Math.abs(dForearmRoll) < noiseGate) dForearmRoll = 0;

      state.gyroVel.set(dPitch, dWristYaw, dForearmRoll);
      state.accel.set(ax, ay, az);

      const aMag = Math.hypot(ax, ay, az);
      const epsG = Math.abs(aMag - 1.0);
      const alpha = epsG <= 0.20 ? 0.985 : 0.998;

      // Integrate full UNCLAMPED 3D orientation (no artificial angle stops!)
      state.euler.x = alpha * (state.euler.x + dPitch * SAMPLE_DT) + (1 - alpha) * (accPitch - 0.3);
      state.euler.y = state.euler.y + dWristYaw * SAMPLE_DT;
      state.euler.z = state.euler.z + dForearmRoll * SAMPLE_DT;

      // Dedicated steering tilt angle (+CW Right, -CCW Left) with 25ms LPF for jitter-free driving
      const omegaSteer = -dForearmRoll;
      const accSteer = -accRoll;
      state.steerFusedRad =
        state.kind === 'pro'
          ? alpha * (state.steerFusedRad + omegaSteer * SAMPLE_DT) + (1 - alpha) * accSteer
          : state.steerFusedRad + omegaSteer * SAMPLE_DT;
      const betaLp = SAMPLE_DT / (0.025 + SAMPLE_DT);
      state.steerSmoothRad += betaLp * (state.steerFusedRad - state.steerSmoothRad);
      state.steerTiltDeg = THREE.MathUtils.radToDeg(state.steerSmoothRad - state.steerZeroRad);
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
    // If only Joy-Con L is connected and user toggled single side to right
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
