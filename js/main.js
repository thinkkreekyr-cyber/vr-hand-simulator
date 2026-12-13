import { EnvironmentManager } from './envManager.js';
import { CameraTracker } from './cameraTracker.js';
import { SwitchController } from './switchController.js';
import { KeyboardController } from './keyboardController.js';
import { DEFAULT_CUSTOMS, CUSTOMS_PRESETS } from './drivingWorld.js';

const MODES = ['camera', 'switch', 'keyboard'];

const canvas = document.getElementById('viewport');
const envManager = new EnvironmentManager(canvas);

// Launch & ESC Environment Selection Overlay
const envMenuOverlay = document.getElementById('env-menu-overlay');
const btnOpenMenu = document.getElementById('btn-open-menu');
const btnMenuClose = document.getElementById('btn-menu-close');
const envCardButtons = Array.from(document.querySelectorAll('[data-select-env]'));

// Top-bar environment & mode switchers
const envButtons = Array.from(document.querySelectorAll('.env-btn'));
const modeButtons = Array.from(document.querySelectorAll('.mode-btn'));
const modePanels = {
  camera: document.getElementById('panel-camera'),
  switch: document.getElementById('panel-switch'),
  keyboard: document.getElementById('panel-keyboard'),
};
const panelBody = document.getElementById('panel-body');
const collapseBtn = document.getElementById('btn-collapse');

// Context-aware top actions
const actionsWorkbench = document.getElementById('actions-workbench');
const actionsDriving = document.getElementById('actions-driving');
const btnResetCube = document.getElementById('btn-reset-cube');
const btnAddCube = document.getElementById('btn-add-cube');
const btnRecenterView = document.getElementById('btn-recenter-view');
const btnCustoms = document.getElementById('btn-customs');
const btnHudToggle = document.getElementById('btn-hud-toggle');
const btnFlipCar = document.getElementById('btn-flip-car');
const btnCruise = document.getElementById('btn-cruise');
const btnResetCar = document.getElementById('btn-reset-car');
const btnDriveCam = document.getElementById('btn-drive-cam');

// Live Vehicle Customs Drawer & Chase Speedometer HUD
const customsDrawer = document.getElementById('customs-drawer');
const btnCustomsClose = document.getElementById('btn-customs-close');
const btnCustomsReset = document.getElementById('btn-customs-reset');
const presetButtons = Array.from(document.querySelectorAll('[data-preset]'));
const compoundButtons = Array.from(document.querySelectorAll('[data-compound]'));
const custWeightRange = document.getElementById('cust-weight-range');
const custWeightNum = document.getElementById('cust-weight-num');
const custMassKg = document.getElementById('cust-mass-kg');
const custTireGrip = document.getElementById('cust-tire-grip');
const custFrontGrip = document.getElementById('cust-front-grip');
const custRearGrip = document.getElementById('cust-rear-grip');
const custTurbo = document.getElementById('cust-turbo');
const custFinalDrive = document.getElementById('cust-final-drive');
const custBrakeForce = document.getElementById('cust-brake-force');
const custBrakeBias = document.getElementById('cust-brake-bias');
const custAwdSplit = document.getElementById('cust-awd-split');
const custSteerSpeed = document.getElementById('cust-steer-speed');
const custSteerLock = document.getElementById('cust-steer-lock');
const custRideH = document.getElementById('cust-ride-h');
const custComH = document.getElementById('cust-com-h');
const custSpring = document.getElementById('cust-spring');
const custDamper = document.getElementById('cust-damper');
const custPaintFinish = document.getElementById('cust-paint-finish');
const custPaintColor = document.getElementById('cust-paint-color');
const custRimColor = document.getElementById('cust-rim-color');
const custCaliperColor = document.getElementById('cust-caliper-color');
const custNeonColor = document.getElementById('cust-neon-color');
const custTint = document.getElementById('cust-tint');
const custNeonOn = document.getElementById('cust-neon-on');

const chaseSpeedoHud = document.getElementById('chase-speedo-hud');
const speedoDialCanvas = document.getElementById('speedo-dial-canvas');
const speedoDialCtx = speedoDialCanvas.getContext('2d');
const hudMphVal = document.getElementById('hud-mph-val');
const hudKmhVal = document.getElementById('hud-kmh-val');
const hudGearBig = document.getElementById('hud-gear-big');
const hudSelectorSpans = Array.from(document.querySelectorAll('#hud-selector-strip span'));
const hudBoostVal = document.getElementById('hud-boost-val');
const hudBoostFill = document.getElementById('hud-boost-fill');
const hudWeightVal = document.getElementById('hud-weight-val');
const hudSteerVal = document.getElementById('hud-steer-val');
const hudZoneBadge = document.getElementById('hud-zone-badge');
const hudMuBadge = document.getElementById('hud-mu-badge');

// Camera UI
const btnCamToggle = document.getElementById('btn-cam-toggle');
const btnCamSwap = document.getElementById('btn-cam-swap');
const selectCam1 = document.getElementById('select-cam1');
const selectCam2 = document.getElementById('select-cam2');
const selectMount1 = document.getElementById('select-mount1');
const selectMount2 = document.getElementById('select-mount2');
const chkDualCam = document.getElementById('chk-dual-cam');
const chkHandRot = document.getElementById('chk-hand-rot');
const chkMirror = document.getElementById('chk-mirror');
const chkInvertDepth = document.getElementById('chk-invert-depth');
const chkSwapHands = document.getElementById('chk-swap-hands');
const chkInvertZ = document.getElementById('chk-invert-z');
const btnCalRot = document.getElementById('btn-cal-rot');
const rangeDepth = document.getElementById('range-depth');
const rangeDepthOff = document.getElementById('range-depth-off');
const rangeReach = document.getElementById('range-reach');
const camStatusEl = document.getElementById('cam-status');
const cam2Row = document.getElementById('cam2-row');
const previewCam2Wrap = document.getElementById('preview-cam2-wrap');
const previewCam1 = document.getElementById('preview-cam1');
const previewCam2 = document.getElementById('preview-cam2');
const videoCam1 = document.getElementById('video-cam1');
const videoCam2 = document.getElementById('video-cam2');
const camRotL = document.getElementById('cam-rot-l');
const camRotR = document.getElementById('cam-rot-r');
const camSplayL = document.getElementById('cam-splay-l');
const camSplayR = document.getElementById('cam-splay-r');
const camEnvTip = document.getElementById('cam-env-tip');
const camDrivingBox = document.getElementById('cam-driving-box');
const selectCamPedals = document.getElementById('select-cam-pedals');
const btnCalDepth = document.getElementById('btn-cal-depth');
const rangeCamSteer = document.getElementById('range-cam-steer');
const camBrkPct = document.getElementById('cam-brk-pct');
const camGasPct = document.getElementById('cam-gas-pct');
const depthPedalZone = document.getElementById('depth-pedal-zone');
const depthPedalNeedle = document.getElementById('depth-pedal-needle');
const barCamGas = document.getElementById('bar-cam-gas');
const barCamBrk = document.getElementById('bar-cam-brk');
const barsL = Array.from(document.querySelectorAll('#bars-l span'));
const barsR = Array.from(document.querySelectorAll('#bars-r span'));

// Switch + Gyro UI
const switchStatusEl = document.getElementById('switch-status');
const gyroStatusEl = document.getElementById('gyro-status');
const btnGyroConnect = document.getElementById('btn-gyro-connect');
const btnGyroZero = document.getElementById('btn-gyro-zero');
const selectGyroMode = document.getElementById('select-gyro-mode');
const switchLayoutSelect = document.getElementById('select-switch-layout');
const switchSensRange = document.getElementById('range-switch-sens');
const gyroGainRange = document.getElementById('range-gyro-gain');
const gripPostureSelect = document.getElementById('select-grip-posture');
const chkInvertGyro = document.getElementById('chk-invert-gyro');
const chkPitchPedals = document.getElementById('chk-pitch-pedals');
const gyroRotL = document.getElementById('gyro-rot-l');
const gyroRotR = document.getElementById('gyro-rot-r');
const switchDotL = document.getElementById('stick-dot-l');
const switchDotR = document.getElementById('stick-dot-r');
const switchBtnsEl = document.getElementById('switch-active-btns');
const btnSwitchRecenter = document.getElementById('btn-switch-recenter');
const switchMapWorkbench = document.getElementById('switch-map-workbench');
const switchMapDriving = document.getElementById('switch-map-driving');

// Keyboard UI
const btnKeyRecenter = document.getElementById('btn-key-recenter');
const keyMapWorkbench = document.getElementById('key-map-workbench');
const keyMapDriving = document.getElementById('key-map-driving');
const keycapNodes = Array.from(document.querySelectorAll('[data-key]'));

// Bottom HUD
const hudLeftState = document.getElementById('hud-left-state');
const hudRightState = document.getElementById('hud-right-state');
const hudDrivePill = document.getElementById('hud-drive-pill');
const hudViewHint = document.getElementById('hud-view-hint');
const hudFps = document.getElementById('hud-fps');

let activeMode = 'camera';
let camPedalMode = 'depth'; // 'depth' (default Z-Depth Push/Pull) | 'grip'
let camSteerGain = 1.5;
let camNeutralDepth = 0.48;
let cockpitSpeedoEnabled = false; // Auto-ON in Chase View; user-toggleable in Cockpit/Wide
const camHoldState = { left: false, right: false };

function setMenuVisible(visible) {
  envMenuOverlay.classList.toggle('hidden', !visible);
}

function setCustomsVisible(visible) {
  customsDrawer.classList.toggle('hidden', !visible);
  btnCustoms.classList.toggle('active-chip', visible);
  chaseSpeedoHud.classList.toggle('shifted-left', visible);
  if (!visible && document.activeElement && document.activeElement !== document.body) {
    document.activeElement.blur();
  }
}

function renderSpeedoDial(mph, rpm) {
  const ctx = speedoDialCtx;
  const w = speedoDialCanvas.width;
  const h = speedoDialCanvas.height;
  ctx.clearRect(0, 0, w, h);

  const cx = w * 0.5;
  const cy = h * 0.58;
  const rOuter = 74;
  const rInner = 60;
  const startA = Math.PI * 0.78;
  const endA = Math.PI * 2.22;
  const span = endA - startA;

  // Outer Speedometer Arc (0..220 MPH)
  ctx.lineWidth = 8;
  ctx.lineCap = 'round';
  ctx.strokeStyle = 'rgba(30, 41, 59, 0.9)';
  ctx.beginPath();
  ctx.arc(cx, cy, rOuter, startA, endA);
  ctx.stroke();

  const spdFrac = Math.min(1, mph / 220);
  if (spdFrac > 0.005) {
    const grad = ctx.createLinearGradient(cx - rOuter, cy, cx + rOuter, cy);
    grad.addColorStop(0, '#38bdf8');
    grad.addColorStop(0.65, '#34d399');
    grad.addColorStop(1, '#fbbf24');
    ctx.strokeStyle = grad;
    ctx.beginPath();
    ctx.arc(cx, cy, rOuter, startA, startA + span * spdFrac);
    ctx.stroke();
  }

  // Inner Tachometer RPM Arc (850..7600 RPM with redline > 6400)
  ctx.lineWidth = 5;
  ctx.strokeStyle = 'rgba(30, 41, 59, 0.8)';
  ctx.beginPath();
  ctx.arc(cx, cy, rInner, startA, endA);
  ctx.stroke();

  const redStart = startA + span * ((6400 - 850) / (7600 - 850));
  ctx.strokeStyle = 'rgba(239, 68, 68, 0.45)';
  ctx.beginPath();
  ctx.arc(cx, cy, rInner, redStart, endA);
  ctx.stroke();

  const rpmFrac = Math.max(0, Math.min(1, (rpm - 850) / (7600 - 850)));
  if (rpmFrac > 0.01) {
    ctx.strokeStyle = rpm > 6400 ? '#ef4444' : rpm > 5000 ? '#f59e0b' : '#38bdf8';
    ctx.beginPath();
    ctx.arc(cx, cy, rInner, startA, startA + span * rpmFrac);
    ctx.stroke();
  }

  ctx.lineWidth = 1.5;
  for (let i = 0; i <= 11; i++) {
    const a = startA + (i / 11) * span;
    const x1 = cx + Math.cos(a) * (rOuter - 8);
    const y1 = cy + Math.sin(a) * (rOuter - 8);
    const x2 = cx + Math.cos(a) * (rOuter + 3);
    const y2 = cy + Math.sin(a) * (rOuter + 3);
    ctx.strokeStyle = i >= 9 ? '#fbbf24' : 'rgba(226, 232, 240, 0.45)';
    ctx.beginPath();
    ctx.moveTo(x1, y1);
    ctx.lineTo(x2, y2);
    ctx.stroke();
  }
}

function updateChaseSpeedoHud(d) {
  const showHud = envManager.activeEnvId === 'driving' && (d.viewMode === 'chase' || cockpitSpeedoEnabled);
  chaseSpeedoHud.classList.toggle('hidden', !showHud);
  if (!showHud) return;

  renderSpeedoDial(d.mph, d.rpm);
  hudMphVal.textContent = String(d.mph);
  hudKmhVal.textContent = `${d.kmh} KM/H`;

  hudSelectorSpans.forEach((sp) => {
    sp.classList.toggle('active', sp.dataset.sel === d.primarySelector);
  });
  hudGearBig.textContent = d.activeGearDigit;
  hudGearBig.classList.toggle('redline', d.rpm > 6450);

  hudBoostVal.textContent = `${d.boostPsi.toFixed(1)} PSI / ${d.boostBar.toFixed(2)} BAR`;
  const boostPct = d.maxBoostPsi > 0 ? Math.min(100, (d.boostPsi / d.maxBoostPsi) * 100) : 0;
  hudBoostFill.style.width = `${boostPct.toFixed(0)}%`;

  hudWeightVal.textContent = `${d.weightLbs.toLocaleString()} lb / ${d.massKg.toLocaleString()} kg`;
  hudSteerVal.textContent = `SW ${d.wheelDeg}° · TIRE ${d.centerTireDeg.toFixed(1)}°`;
  hudZoneBadge.textContent = d.isFlipped ? 'FLIPPED! PRESS R / FLIP' : d.onLoop ? '360° LOOP (μ 1.50)' : d.zone;
  hudMuBadge.textContent = `μ ${d.muSurface.toFixed(2)} × ${d.muTire.toFixed(2)} = ${d.muTotal.toFixed(2)}`;
}

function syncCustomsUiFromState(c) {
  custWeightRange.value = c.weightLbs;
  custWeightNum.value = c.weightLbs;
  custMassKg.textContent = `${Math.round(c.weightLbs * 0.45359237).toLocaleString()} kg`;

  custTireGrip.value = c.tireGripMult.toFixed(2);
  document.getElementById('val-tire-grip').textContent = `${c.tireGripMult.toFixed(2)}×`;
  compoundButtons.forEach((b) => b.classList.toggle('active', Math.abs(parseFloat(b.dataset.compound) - c.tireGripMult) < 0.03));

  custFrontGrip.value = c.frontGripMult.toFixed(2);
  document.getElementById('val-front-grip').textContent = `${c.frontGripMult.toFixed(2)}×`;
  custRearGrip.value = c.rearGripMult.toFixed(2);
  document.getElementById('val-rear-grip').textContent = `${c.rearGripMult.toFixed(2)}×`;

  custTurbo.value = c.turboMaxPsi;
  const mult = 1.0 + (c.turboMaxPsi / 45.0) * 2.5;
  document.getElementById('val-turbo').textContent = c.turboMaxPsi === 0 ? '0 PSI (NA 1.00×)' : `${c.turboMaxPsi} PSI (${mult.toFixed(2)}×)`;

  custFinalDrive.value = c.finalDrive.toFixed(2);
  document.getElementById('val-final-drive').textContent = c.finalDrive.toFixed(2);
  custBrakeForce.value = c.brakeForcePct;
  document.getElementById('val-brake-force').textContent = `${c.brakeForcePct}%`;
  const biasPct = Math.round(c.brakeBiasFront * 100);
  custBrakeBias.value = biasPct;
  document.getElementById('val-brake-bias').textContent = `${biasPct}%`;

  const fPct = Math.round(c.frontDriveSplit * 100);
  custAwdSplit.value = fPct;
  const label = fPct === 100 ? '100% FWD' : fPct === 0 ? '100% RWD' : `${fPct}% F / ${100 - fPct}% R (4WD)`;
  document.getElementById('val-awd-split').textContent = label;

  custSteerSpeed.value = c.wheelTurnSpeedDeg;
  document.getElementById('val-steer-speed').textContent = `${c.wheelTurnSpeedDeg}°/s`;
  custSteerLock.value = c.maxFrontTireDeg;
  document.getElementById('val-steer-lock').textContent = `${c.maxFrontTireDeg}°`;

  custRideH.value = c.rideHeightOffset.toFixed(2);
  document.getElementById('val-ride-h').textContent = `${c.rideHeightOffset >= 0 ? '+' : ''}${c.rideHeightOffset.toFixed(2)} m`;
  custComH.value = c.comHeightOffset.toFixed(2);
  document.getElementById('val-com-h').textContent = `${c.comHeightOffset >= 0 ? '+' : ''}${c.comHeightOffset.toFixed(2)} m`;
  custSpring.value = c.springStiffnessMult.toFixed(2);
  document.getElementById('val-spring').textContent = `${c.springStiffnessMult.toFixed(2)}×`;
  custDamper.value = c.damperReboundMult.toFixed(2);
  document.getElementById('val-damper').textContent = `${c.damperReboundMult.toFixed(2)}×`;

  custPaintFinish.value = c.paintFinish;
  custPaintColor.value = c.paintColor;
  custRimColor.value = c.rimColor;
  custCaliperColor.value = c.caliperColor;
  custNeonColor.value = c.underglowColor;
  const tintPct = Math.round(c.windowTint * 100);
  custTint.value = tintPct;
  document.getElementById('val-tint').textContent = `${tintPct}%`;
  custNeonOn.checked = Boolean(c.underglowEnabled);
}

function applyCustomsUpdate(partial) {
  envManager.driving.applyCustoms(partial);
  syncCustomsUiFromState(envManager.driving.getCustoms());
}

function updateDepthPedalHud(throttle, brake, depthOffsetNorm = 0) {
  const gPct = Math.round(throttle * 100);
  const bPct = Math.round(brake * 100);
  camGasPct.textContent = `${gPct}%`;
  camBrkPct.textContent = `${bPct}%`;
  barCamGas.style.width = `${gPct}%`;
  barCamBrk.style.width = `${bPct}%`;

  // Map [-1 (full brake), +1 (full throttle)] onto [4%, 96%] needle position
  const signed = gPct > 0 ? throttle : bPct > 0 ? -brake : Math.max(-0.2, Math.min(0.2, depthOffsetNorm * 2.5));
  const needleLeft = 50 + signed * 46;
  depthPedalNeedle.style.left = `${needleLeft.toFixed(1)}%`;

  if (gPct > 2) {
    depthPedalZone.textContent = `THROTTLE ${gPct}%`;
    depthPedalZone.style.color = '#6ee7b7';
  } else if (bPct > 2) {
    depthPedalZone.textContent = `BRAKE ${bPct}%`;
    depthPedalZone.style.color = '#fca5a5';
  } else {
    depthPedalZone.textContent = 'NEUTRAL';
    depthPedalZone.style.color = '#94a3b8';
  }
}

function computeCameraDriving(tracked) {
  const L = tracked.left;
  const R = tracked.right;
  const hasL = L.detected;
  const hasR = R.detected;

  // Hysteresis grasp & release per hand:
  //   - Closed Grip (> 45% mean 5-finger curl): snaps onto steering wheel rim
  //   - Open Hand (< 25% mean 5-finger curl): immediately releases wheel, fingers spread open freely
  if (!hasL) {
    camHoldState.left = false;
  } else {
    const flexL = typeof L.meanFlex === 'number' ? L.meanFlex : L.grip;
    if (!camHoldState.left && flexL > 0.45) camHoldState.left = true;
    else if (camHoldState.left && flexL < 0.25) camHoldState.left = false;
  }

  if (!hasR) {
    camHoldState.right = false;
  } else {
    const flexR = typeof R.meanFlex === 'number' ? R.meanFlex : R.grip;
    if (!camHoldState.right && flexR > 0.45) camHoldState.right = true;
    else if (camHoldState.right && flexR < 0.25) camHoldState.right = false;
  }

  if (!hasL && !hasR) {
    return { active: false, holdingLeft: false, holdingRight: false, steerDeg: null, throttle: 0, brake: 0, handbrake: false, depthOffsetNorm: 0 };
  }

  const holdingLeft = camHoldState.left;
  const holdingRight = camHoldState.right;

  // 1. Immediate 1:1 Reactive Virtual Steering Wheel (only drives wheel while at least one hand grips rim)
  let steerDeg = null;
  if (holdingLeft || holdingRight) {
    let rawTurnDeg = 0;
    if (holdingLeft && holdingRight) {
      const dy = L.position.y - R.position.y;
      const dx = Math.max(0.10, R.position.x - L.position.x);
      const twoHandDeg = (Math.atan2(dy, dx) * 180) / Math.PI;
      const wristRollDeg = -(L.eulerDeg.forearmRoll + R.eulerDeg.forearmRoll) * 0.5;
      rawTurnDeg = twoHandDeg * 0.85 + wristRollDeg * 0.35;
    } else {
      const h = holdingRight ? R : L;
      const rollDeg = -h.eulerDeg.forearmRoll;
      const xDeg = h.position.x * 115;
      rawTurnDeg = rollDeg * 0.72 + xDeg * 0.55;
    }

    const maxHandDeg = 48.0 / camSteerGain;
    steerDeg = 0;
    if (Math.abs(rawTurnDeg) > 2.0) {
      const norm = Math.min(1, (Math.abs(rawTurnDeg) - 2.0) / Math.max(8, maxHandDeg - 2.0));
      const x = Math.sign(rawTurnDeg) * norm;
      steerDeg = 450.0 * (0.30 * x * x * x + 0.70 * x);
    }
  }

  // 2. Camera-Based Throttle & Brake Control (Hands-Only Driving)
  let throttle = 0;
  let brake = 0;
  let handbrake = false;
  let depthOffsetNorm = 0;

  if (camPedalMode === 'depth') {
    const activeHands = [];
    if (holdingLeft) activeHands.push(L.depthNorm);
    if (holdingRight) activeHands.push(R.depthNorm);
    if (activeHands.length > 0) {
      const avgDepth = activeHands.reduce((a, b) => a + b, 0) / activeHands.length;
      const dz = 0.065; // Neutral coasting deadzone around calibrated plane
      depthOffsetNorm = avgDepth - camNeutralDepth;
      if (depthOffsetNorm > dz) {
        throttle = Math.max(0, Math.min(1, (depthOffsetNorm - dz) / 0.28));
      } else if (depthOffsetNorm < -dz) {
        brake = Math.max(0, Math.min(1, (-depthOffsetNorm - dz) / 0.26));
      }
    }
    handbrake = holdingLeft && holdingRight && L.grip > 0.86 && R.grip > 0.86;
  } else {
    // Alternate Hand-Grip Pedal mode: Right squeeze = Gas, Left squeeze = Brake, Both tight = Drift
    const rGrip = holdingRight ? Math.max(0, Math.min(1, (R.grip - 0.45) / 0.45)) : 0;
    const lGrip = holdingLeft ? Math.max(0, Math.min(1, (L.grip - 0.45) / 0.45)) : 0;
    if (holdingLeft && holdingRight && lGrip > 0.78 && rGrip > 0.78) {
      handbrake = true;
      throttle = 0.25;
      brake = 0;
    } else {
      throttle = rGrip;
      brake = lGrip;
    }
  }

  return { active: holdingLeft || holdingRight, holdingLeft, holdingRight, steerDeg, throttle, brake, handbrake, depthOffsetNorm };
}

function updateCruiseButton() {
  const on = envManager.driving.autoCruise;
  btnCruise.textContent = on ? 'Cruise: ON' : 'Cruise';
  btnCruise.classList.toggle('active-chip', on);
}

function handleGlobalAction(action) {
  if (action === 'toggleMenu') {
    setMenuVisible(envMenuOverlay.classList.contains('hidden'));
  } else if (action === 'toggleCustoms') {
    if (envManager.activeEnvId === 'driving') {
      setCustomsVisible(customsDrawer.classList.contains('hidden'));
    }
  } else if (action === 'flipOrReset') {
    if (envManager.activeEnvId === 'driving') envManager.driving.flipUpright();
    else envManager.workbench.resetCubes();
  } else if (action === 'resetSpawn' || action === 'resetPrimary') {
    if (envManager.activeEnvId === 'driving') envManager.driving.resetCar();
    else envManager.workbench.resetCubes();
  } else if (action === 'flipCar') {
    if (envManager.activeEnvId === 'driving') envManager.driving.flipUpright();
  } else if (action === 'gearDrive') {
    if (envManager.activeEnvId === 'driving') envManager.driving.setDriveMode('D');
  } else if (action === 'gearReverse') {
    if (envManager.activeEnvId === 'driving') envManager.driving.setDriveMode('R');
  } else if (action === 'gearUp') {
    if (envManager.activeEnvId === 'driving') envManager.driving.shiftGear(1);
  } else if (action === 'gearDown') {
    if (envManager.activeEnvId === 'driving') envManager.driving.shiftGear(-1);
  } else if (action === 'toggleCruise') {
    if (envManager.activeEnvId === 'driving') {
      envManager.driving.toggleAutoCruise();
      updateCruiseButton();
    }
  } else if (action === 'cycleMode') {
    const nextIdx = (MODES.indexOf(activeMode) + 1) % MODES.length;
    setControlMode(MODES[nextIdx]);
  }
}

const cameraTracker = new CameraTracker({
  primaryVideo: videoCam1,
  primaryCanvas: previewCam1,
  secondaryVideo: videoCam2,
  secondaryCanvas: previewCam2,
  onStatus: (text, kind) => {
    camStatusEl.textContent = text;
    camStatusEl.dataset.state = kind;
    btnCamToggle.textContent = cameraTracker.running ? 'Stop Camera' : 'Start Camera';
    btnCamToggle.classList.toggle('active', cameraTracker.running);
  },
  onDevices: (devices, primaryId, secondaryId) => {
    const populate = (selectEl, selectedId) => {
      selectEl.innerHTML = '';
      if (devices.length === 0) {
        const opt = document.createElement('option');
        opt.value = '';
        opt.textContent = 'Click "Start Camera" to detect';
        selectEl.appendChild(opt);
        return;
      }
      devices.forEach((dev, idx) => {
        const opt = document.createElement('option');
        opt.value = dev.deviceId;
        opt.textContent = dev.label || `Camera ${idx + 1}`;
        if (dev.deviceId === selectedId) opt.selected = true;
        selectEl.appendChild(opt);
      });
    };
    populate(selectCam1, primaryId);
    populate(selectCam2, secondaryId);
    btnCamSwap.disabled = devices.length < 2;
  },
});

const switchCtrl = new SwitchController({
  onAction: handleGlobalAction,
  onGyroStatus: (text, kind) => {
    gyroStatusEl.textContent = text;
    gyroStatusEl.dataset.state = kind;
  },
});

const keyCtrl = new KeyboardController({
  onAction: handleGlobalAction,
  getEnvId: () => envManager.activeEnvId,
});

function syncManualControllersFromHands() {
  if (envManager.activeEnvId !== 'workbench') return;
  const hands = envManager.getActiveHands();
  switchCtrl.state.left.position.copy(hands.left.root.position);
  switchCtrl.state.right.position.copy(hands.right.root.position);
  keyCtrl.state.left.position.copy(hands.left.root.position);
  keyCtrl.state.right.position.copy(hands.right.root.position);
}

function setControlMode(mode) {
  if (!MODES.includes(mode)) return;
  syncManualControllersFromHands();
  activeMode = mode;

  modeButtons.forEach((btn) => {
    const selected = btn.dataset.mode === mode;
    btn.classList.toggle('active', selected);
    btn.setAttribute('aria-pressed', String(selected));
  });

  for (const [k, panel] of Object.entries(modePanels)) {
    panel.classList.toggle('hidden', k !== mode);
  }
}

function setEnvironment(envId) {
  envManager.setEnvironment(envId);
  cameraTracker.resetFilters();

  const isDriving = envId === 'driving';
  envButtons.forEach((btn) => {
    const selected = btn.dataset.env === envId;
    btn.classList.toggle('active', selected);
    btn.setAttribute('aria-pressed', String(selected));
  });

  actionsWorkbench.classList.toggle('hidden', isDriving);
  actionsDriving.classList.toggle('hidden', !isDriving);
  hudDrivePill.classList.toggle('hidden', !isDriving);
  camDrivingBox.classList.toggle('hidden', !isDriving);
  switchMapWorkbench.classList.toggle('hidden', isDriving);
  switchMapDriving.classList.toggle('hidden', !isDriving);
  keyMapWorkbench.classList.toggle('hidden', isDriving);
  keyMapDriving.classList.toggle('hidden', !isDriving);

  hudViewHint.textContent = isDriving
    ? '1.4 km × 1.4 km Proving Grounds · Zero Destruction · Zero Smoke · ESC: Menu'
    : 'Free-Space 5-Finger Sandbox · Drag to orbit · Scroll to zoom · ESC: Menu';

  camEnvTip.textContent = isDriving
    ? 'Close hand (>45%) to grip wheel; push forward = Gas, pull back = Brake. Open hand (<25%) releases wheel to press 3D FLIP / P·R·N·D buttons.'
    : 'Move hands & all 5 fingers naturally with zero clamps. Twist forearm/wrist & reach forward/back using pinhole Z-depth.';

  if (!isDriving) {
    setCustomsVisible(false);
    chaseSpeedoHud.classList.add('hidden');
  }

  updateCruiseButton();
}

// Launch & ESC Environment Menu bindings
btnOpenMenu.addEventListener('click', () => setMenuVisible(true));
btnMenuClose.addEventListener('click', () => setMenuVisible(false));
envCardButtons.forEach((card) => {
  card.addEventListener('click', () => {
    setEnvironment(card.dataset.selectEnv);
    setMenuVisible(false);
  });
});

// Event bindings
envButtons.forEach((btn) => btn.addEventListener('click', () => setEnvironment(btn.dataset.env)));
modeButtons.forEach((btn) => btn.addEventListener('click', () => setControlMode(btn.dataset.mode)));

collapseBtn.addEventListener('click', () => {
  const collapsed = panelBody.classList.toggle('hidden');
  collapseBtn.textContent = collapsed ? '+' : '–';
});

// Top actions
btnResetCube.addEventListener('click', () => envManager.workbench.resetCubes());
btnAddCube.addEventListener('click', () => envManager.workbench.spawnExtraCube());
btnRecenterView.addEventListener('click', () => envManager.workbench.recenterCamera());

btnCustoms.addEventListener('click', () => {
  setCustomsVisible(customsDrawer.classList.contains('hidden'));
  btnCustoms.blur();
});
btnCustomsClose.addEventListener('click', () => setCustomsVisible(false));
btnHudToggle.addEventListener('click', () => {
  cockpitSpeedoEnabled = !cockpitSpeedoEnabled;
  btnHudToggle.classList.toggle('active-chip', cockpitSpeedoEnabled);
  btnHudToggle.blur();
});
btnFlipCar.addEventListener('click', () => { envManager.driving.flipUpright(); btnFlipCar.blur(); });
btnCruise.addEventListener('click', () => {
  envManager.driving.toggleAutoCruise();
  updateCruiseButton();
  btnCruise.blur();
});
btnResetCar.addEventListener('click', () => { envManager.driving.resetCar(); btnResetCar.blur(); });
btnDriveCam.addEventListener('click', () => {
  const label = envManager.driving.toggleCameraView();
  btnDriveCam.textContent = `View: ${label}`;
  btnDriveCam.blur();
});

// Live Vehicle Customs Event Bindings (zero car reset, auto-syncs physics + 3D materials)
presetButtons.forEach((btn) => {
  btn.addEventListener('click', () => {
    const p = CUSTOMS_PRESETS[btn.dataset.preset];
    if (p) applyCustomsUpdate(p);
    btn.blur();
  });
});
btnCustomsReset.addEventListener('click', () => {
  applyCustomsUpdate(DEFAULT_CUSTOMS);
  btnCustomsReset.blur();
});
compoundButtons.forEach((btn) => {
  btn.addEventListener('click', () => {
    applyCustomsUpdate({ tireGripMult: parseFloat(btn.dataset.compound) });
    btn.blur();
  });
});
custWeightRange.addEventListener('input', () => applyCustomsUpdate({ weightLbs: parseInt(custWeightRange.value, 10) }));
custWeightNum.addEventListener('change', () => applyCustomsUpdate({ weightLbs: parseInt(custWeightNum.value, 10) || 3300 }));
custTireGrip.addEventListener('input', () => applyCustomsUpdate({ tireGripMult: parseFloat(custTireGrip.value) }));
custFrontGrip.addEventListener('input', () => applyCustomsUpdate({ frontGripMult: parseFloat(custFrontGrip.value) }));
custRearGrip.addEventListener('input', () => applyCustomsUpdate({ rearGripMult: parseFloat(custRearGrip.value) }));
custTurbo.addEventListener('input', () => applyCustomsUpdate({ turboMaxPsi: parseInt(custTurbo.value, 10) }));
custFinalDrive.addEventListener('input', () => applyCustomsUpdate({ finalDrive: parseFloat(custFinalDrive.value) }));
custBrakeForce.addEventListener('input', () => applyCustomsUpdate({ brakeForcePct: parseInt(custBrakeForce.value, 10) }));
custBrakeBias.addEventListener('input', () => applyCustomsUpdate({ brakeBiasFront: parseInt(custBrakeBias.value, 10) / 100 }));
custAwdSplit.addEventListener('input', () => applyCustomsUpdate({ frontDriveSplit: parseInt(custAwdSplit.value, 10) / 100 }));
custSteerSpeed.addEventListener('input', () => applyCustomsUpdate({ wheelTurnSpeedDeg: parseInt(custSteerSpeed.value, 10) }));
custSteerLock.addEventListener('input', () => applyCustomsUpdate({ maxFrontTireDeg: parseInt(custSteerLock.value, 10) }));
custRideH.addEventListener('input', () => applyCustomsUpdate({ rideHeightOffset: parseFloat(custRideH.value) }));
custComH.addEventListener('input', () => applyCustomsUpdate({ comHeightOffset: parseFloat(custComH.value) }));
custSpring.addEventListener('input', () => applyCustomsUpdate({ springStiffnessMult: parseFloat(custSpring.value) }));
custDamper.addEventListener('input', () => applyCustomsUpdate({ damperReboundMult: parseFloat(custDamper.value) }));
custPaintFinish.addEventListener('change', () => applyCustomsUpdate({ paintFinish: custPaintFinish.value }));
custPaintColor.addEventListener('input', () => applyCustomsUpdate({ paintColor: custPaintColor.value }));
custRimColor.addEventListener('input', () => applyCustomsUpdate({ rimColor: custRimColor.value }));
custCaliperColor.addEventListener('input', () => applyCustomsUpdate({ caliperColor: custCaliperColor.value }));
custNeonColor.addEventListener('input', () => applyCustomsUpdate({ underglowColor: custNeonColor.value }));
custTint.addEventListener('input', () => applyCustomsUpdate({ windowTint: parseInt(custTint.value, 10) / 100 }));
custNeonOn.addEventListener('change', () => applyCustomsUpdate({ underglowEnabled: custNeonOn.checked }));
syncCustomsUiFromState(envManager.driving.getCustoms());

// Camera events
btnCamToggle.addEventListener('click', async () => {
  if (cameraTracker.running) {
    cameraTracker.stop();
  } else {
    btnCamToggle.textContent = 'Starting...';
    await cameraTracker.start();
  }
});

btnCamSwap.addEventListener('click', async () => cameraTracker.swapCameras());
selectCam1.addEventListener('change', async () => cameraTracker.setPrimaryDevice(selectCam1.value));
selectCam2.addEventListener('change', async () => cameraTracker.setSecondaryDevice(selectCam2.value));

selectMount1.addEventListener('change', () => {
  cameraTracker.primaryMount = selectMount1.value;
  cameraTracker.resetRotationCalibration();
});
selectMount2.addEventListener('change', () => {
  cameraTracker.secondaryMount = selectMount2.value;
  cameraTracker.resetRotationCalibration();
});

chkDualCam.addEventListener('change', async () => {
  const enabled = chkDualCam.checked;
  cam2Row.classList.toggle('hidden', !enabled);
  previewCam2Wrap.classList.toggle('hidden', !enabled);
  if (enabled && selectMount1.value === 'front' && selectMount2.value === 'front') {
    selectMount1.value = 'bottom';
    cameraTracker.primaryMount = 'bottom';
    selectMount2.value = 'front';
    cameraTracker.secondaryMount = 'front';
  }
  cameraTracker.dualCameraEnabled = enabled;
  cameraTracker.resetRotationCalibration();
  await cameraTracker.setDualCamera(enabled);
});

chkHandRot.addEventListener('change', () => { cameraTracker.rotationEnabled = chkHandRot.checked; });
chkMirror.addEventListener('change', () => { cameraTracker.mirror = chkMirror.checked; });
chkInvertDepth.addEventListener('change', () => { cameraTracker.invertDepth = chkInvertDepth.checked; });
chkSwapHands.addEventListener('change', () => { cameraTracker.swapHands = chkSwapHands.checked; });
chkInvertZ.addEventListener('change', () => { cameraTracker.invertBottomZ = chkInvertZ.checked; });
btnCalRot.addEventListener('click', () => cameraTracker.calibrateNeutralRotation());

rangeDepth.addEventListener('input', () => { cameraTracker.depthGain = parseFloat(rangeDepth.value); });
rangeDepthOff.addEventListener('input', () => { cameraTracker.depthOffset = parseFloat(rangeDepthOff.value); });
rangeReach.addEventListener('input', () => { cameraTracker.reachScale = parseFloat(rangeReach.value); });
selectCamPedals.addEventListener('change', () => { camPedalMode = selectCamPedals.value; });
btnCalDepth.addEventListener('click', () => {
  const vals = [];
  if (cameraTracker.latest.left.detected) vals.push(cameraTracker.latest.left.depthNorm);
  if (cameraTracker.latest.right.detected) vals.push(cameraTracker.latest.right.depthNorm);
  if (vals.length > 0) {
    const avg = vals.reduce((a, b) => a + b, 0) / vals.length;
    camNeutralDepth = Math.max(0.25, Math.min(0.75, avg));
  } else {
    camNeutralDepth = 0.48;
  }
});
rangeCamSteer.addEventListener('input', () => { camSteerGain = parseFloat(rangeCamSteer.value); });

// Switch + Gyro events
btnGyroConnect.addEventListener('click', async () => switchCtrl.connectGyro());
btnGyroZero.addEventListener('click', () => switchCtrl.zeroGyro(true));
selectGyroMode.addEventListener('change', () => { switchCtrl.gyroMode = selectGyroMode.value; });
switchLayoutSelect.addEventListener('change', () => { switchCtrl.layoutMode = switchLayoutSelect.value; });
switchSensRange.addEventListener('input', () => { switchCtrl.sensitivity = parseFloat(switchSensRange.value); });
gyroGainRange.addEventListener('input', () => { switchCtrl.gyro.gyroGain = parseFloat(gyroGainRange.value); });
gripPostureSelect.addEventListener('change', () => { switchCtrl.gyro.gripPosture = gripPostureSelect.value; switchCtrl.zeroGyro(false); });
chkInvertGyro.addEventListener('change', () => { switchCtrl.gyro.invertAxes = chkInvertGyro.checked; });
chkPitchPedals.addEventListener('change', () => { switchCtrl.motionPedalAssist = chkPitchPedals.checked; });
btnSwitchRecenter.addEventListener('click', () => switchCtrl.recenter());
btnKeyRecenter.addEventListener('click', () => keyCtrl.recenter());

// Initial setup
setEnvironment('workbench');
setControlMode('camera');
cameraTracker.refreshDevices();

function formatHandState(label, state, extra = '') {
  const map = {
    grabbing: `${label}: HOLDING ${extra || 'CUBE'}`,
    steering: `${label}: GRIPPING WHEEL`,
    hover: `${label}: ALIGNED (CLOSE TO GRAB)`,
    pinching: `${label}: CLOSED`,
    open: `${label}: OPEN`,
    idle: `${label}: STANDBY`,
  };
  return map[state] || `${label}: READY`;
}

function updateFingerBars(barEls, curls) {
  for (let i = 0; i < 5; i++) {
    const pct = Math.round(18 + (curls[i] || 0) * 82);
    barEls[i].style.height = `${pct}%`;
  }
}

// Main 60fps loop
let lastTime = performance.now();
let fpsAccum = 0;
let fpsFrames = 0;

function tick(now) {
  requestAnimationFrame(tick);
  const dt = Math.min((now - lastTime) / 1000, 0.05);
  lastTime = now;

  fpsAccum += dt;
  fpsFrames += 1;
  if (fpsAccum >= 0.4) {
    hudFps.textContent = `${Math.round(fpsFrames / fpsAccum)} FPS`;
    fpsAccum = 0;
    fpsFrames = 0;
  }

  const envId = envManager.activeEnvId;
  const activeWorld = envManager.getActiveWorld();
  const { left: leftHand, right: rightHand } = envManager.getActiveHands();
  const bounds = activeWorld.getWorkspaceBounds();
  const restPos = activeWorld.getRestPositions();

  let handTargets = null;
  let driveInputs = { mode: activeMode, steerInput: 0, throttle: 0, brake: 0, handbrake: false, directWheelAngle: null };

  if (activeMode === 'camera') {
    const tracked = cameraTracker.update(now, bounds);
    if (cameraTracker.running) {
      handTargets = {
        left: {
          visible: true,
          position: tracked.left.detected ? tracked.left.position : restPos.left,
          forearmQuat: tracked.left.forearmQuat,
          wristQuat: tracked.left.wristQuat,
          fingerJoints: tracked.left.detected ? tracked.left.fingerJoints : null,
          curls: tracked.left.detected ? tracked.left.curls : [0.08, 0.08, 0.08, 0.08, 0.08],
          grip: tracked.left.detected ? tracked.left.grip : 0,
          pinch: tracked.left.detected ? tracked.left.pinch : 0,
        },
        right: {
          visible: true,
          position: tracked.right.detected ? tracked.right.position : restPos.right,
          forearmQuat: tracked.right.forearmQuat,
          wristQuat: tracked.right.wristQuat,
          fingerJoints: tracked.right.detected ? tracked.right.fingerJoints : null,
          curls: tracked.right.detected ? tracked.right.curls : [0.08, 0.08, 0.08, 0.08, 0.08],
          grip: tracked.right.detected ? tracked.right.grip : 0,
          pinch: tracked.right.detected ? tracked.right.pinch : 0,
        },
      };
      updateFingerBars(barsL, tracked.left.curls);
      updateFingerBars(barsR, tracked.right.curls);
      camRotL.textContent = `${tracked.left.eulerDeg.forearmRoll}° / ${tracked.left.eulerDeg.wristPitch}°·${tracked.left.eulerDeg.wristYaw}°`;
      camRotR.textContent = `${tracked.right.eulerDeg.forearmRoll}° / ${tracked.right.eulerDeg.wristPitch}°·${tracked.right.eulerDeg.wristYaw}°`;
      const sL = tracked.left.splayDeg || [0, 0, 0, 0, 0];
      const sR = tracked.right.splayDeg || [0, 0, 0, 0, 0];
      camSplayL.textContent = `${sL[0]}·${sL[1]}·${sL[2]}·${sL[3]}·${sL[4]}° · ${tracked.left.depthCm ?? 55}cm`;
      camSplayR.textContent = `${sR[0]}·${sR[1]}·${sR[2]}·${sR[3]}·${sR[4]}° · ${tracked.right.depthCm ?? 55}cm`;
    } else {
      const bob = Math.sin(now * 0.0022) * 0.012;
      handTargets = {
        left: {
          visible: true,
          position: restPos.left.clone().setY(restPos.left.y + bob),
          curls: [0.12, 0.14, 0.14, 0.16, 0.18],
          grip: 0,
          pinch: 0,
        },
        right: {
          visible: true,
          position: restPos.right.clone().setY(restPos.right.y - bob),
          curls: [0.12, 0.14, 0.14, 0.16, 0.18],
          grip: 0,
          pinch: 0,
        },
      };
    }

    // Camera-based Driving: closed hand holds wheel; OPEN hand lets go so you can stretch fingers or press 3D cockpit buttons!
    const kbPedals = keyCtrl.getDrivingInputs();
    if (envId === 'driving' && cameraTracker.running) {
      const camDrive = computeCameraDriving(tracked);
      driveInputs.cameraHoldingLeft = camDrive.holdingLeft;
      driveInputs.cameraHoldingRight = camDrive.holdingRight;
      driveInputs.cameraSteerDeg = camDrive.steerDeg;
      driveInputs.leftCurlPreview = tracked.left.detected ? tracked.left.grip : 0.0;
      driveInputs.rightCurlPreview = tracked.right.detected ? tracked.right.grip : 0.0;
      driveInputs.throttle = Math.max(camDrive.throttle, kbPedals.throttle);
      driveInputs.brake = Math.max(camDrive.brake, kbPedals.brake);
      driveInputs.handbrake = camDrive.handbrake || kbPedals.handbrake;
      updateDepthPedalHud(driveInputs.throttle, driveInputs.brake, camDrive.depthOffsetNorm);
    } else {
      driveInputs.cameraHoldingLeft = false;
      driveInputs.cameraHoldingRight = false;
      driveInputs.throttle = kbPedals.throttle;
      driveInputs.brake = kbPedals.brake;
      driveInputs.handbrake = kbPedals.handbrake;
      updateDepthPedalHud(driveInputs.throttle, driveInputs.brake, 0);
    }
    switchCtrl.update(dt, false, envId);
  } else if (activeMode === 'switch') {
    handTargets = switchCtrl.update(dt, true, envId);
    driveInputs = { mode: 'switch', ...switchCtrl.getDrivingInputs() };
  } else {
    handTargets = keyCtrl.update(dt, true);
    driveInputs = { mode: 'keyboard', ...keyCtrl.getDrivingInputs() };
    switchCtrl.update(dt, false, envId);
  }

  // Step active environment
  if (envId === 'workbench') {
    const smoothRate = activeMode === 'camera' ? 16 : 22;
    leftHand.setTarget(handTargets.left);
    rightHand.setTarget(handTargets.right);
    leftHand.update(dt, smoothRate);
    rightHand.update(dt, smoothRate);

    const leftRes = envManager.workbench.syncHandInteraction('left', leftHand, dt);
    const rightRes = envManager.workbench.syncHandInteraction('right', rightHand, dt);

    const hoveredIds = new Set();
    if (leftRes.hoveredCube) hoveredIds.add(leftRes.hoveredCube.id);
    if (rightRes.hoveredCube) hoveredIds.add(rightRes.hoveredCube.id);

    envManager.workbench.step(dt, hoveredIds);

    hudLeftState.textContent = formatHandState('LEFT HAND', leftRes.state, leftRes.grabbedCube?.id?.toUpperCase());
    hudLeftState.dataset.state = leftRes.state;
    hudRightState.textContent = formatHandState('RIGHT HAND', rightRes.state, rightRes.grabbedCube?.id?.toUpperCase());
    hudRightState.dataset.state = rightRes.state;
  } else {
    // Driving Simulator: when Camera hands are open, handTargets drive them freely so they release the wheel & can press 3D buttons!
    if (activeMode === 'camera') {
      if (!driveInputs.cameraHoldingLeft) leftHand.setTarget(handTargets.left);
      if (!driveInputs.cameraHoldingRight) rightHand.setTarget(handTargets.right);
    }

    const driveRes = envManager.driving.stepDriving(dt, leftHand, rightHand, driveInputs);

    btnFlipCar.classList.toggle('active-chip', driveRes.isFlipped);
    hudLeftState.textContent = formatHandState('LEFT HAND', driveRes.leftState);
    hudLeftState.dataset.state = driveRes.leftState;
    hudRightState.textContent = formatHandState('RIGHT HAND', driveRes.rightState);
    hudRightState.dataset.state = driveRes.rightState;
    hudDrivePill.textContent = `${driveRes.mph} MPH (${driveRes.kmh} KM/H) · ${driveRes.gear} · SW ${driveRes.wheelDeg}° · μ=${driveRes.muTotal.toFixed(2)} (${driveRes.muSurface.toFixed(2)}×${driveRes.muTire.toFixed(2)}) · ${driveRes.isFlipped ? 'FLIPPED! PRESS R' : driveRes.onLoop ? '360° LOOP!' : driveRes.airborne ? 'AIRBORNE!' : driveRes.zone}`;
    updateChaseSpeedoHud(driveRes);
  }

  // Switch telemetry updates
  if (activeMode === 'switch') {
    const t = switchCtrl.telemetry;
    switchStatusEl.textContent = t.detectedType;
    switchStatusEl.dataset.state = t.connectedCount > 0 ? 'active' : 'idle';
    switchDotL.style.transform = `translate(${t.leftStick[0] * 16}px, ${t.leftStick[1] * 16}px)`;
    switchDotR.style.transform = `translate(${t.rightStick[0] * 16}px, ${t.rightStick[1] * 16}px)`;
    switchBtnsEl.textContent = t.activeButtons.length ? t.activeButtons.join(' · ') : 'None';
    gyroRotL.textContent = `${t.gyroEulerDeg.left.pitch}° / ${t.gyroEulerDeg.left.yaw}° / ${t.gyroEulerDeg.left.roll}°`;
    gyroRotR.textContent = `${t.gyroEulerDeg.right.pitch}° / ${t.gyroEulerDeg.right.yaw}° / ${t.gyroEulerDeg.right.roll}°`;
  }

  // Live keyboard highlights
  if (activeMode === 'keyboard') {
    for (const node of keycapNodes) {
      node.classList.toggle('pressed', keyCtrl.keys.has(node.dataset.key));
    }
  }
}

requestAnimationFrame(tick);
