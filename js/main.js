import { EnvironmentManager } from './envManager.js';
import { CameraTracker } from './cameraTracker.js';
import { SwitchController } from './switchController.js';
import { KeyboardController } from './keyboardController.js';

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
const btnFlipCar = document.getElementById('btn-flip-car');
const btnCruise = document.getElementById('btn-cruise');
const btnResetCar = document.getElementById('btn-reset-car');
const btnDriveCam = document.getElementById('btn-drive-cam');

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
let camNeutralDepth = 0.48; // Calibrated neutral Z-depth driving plane
const camHoldState = { left: false, right: false }; // Hysteresis (>45% grab, <25% release)

function setMenuVisible(visible) {
  envMenuOverlay.classList.toggle('hidden', !visible);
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
  btnCruise.textContent = on ? 'Cruise: ON' : 'Cruise: OFF';
  btnCruise.classList.toggle('active-chip', on);
}

function handleGlobalAction(action) {
  if (action === 'toggleMenu') {
    setMenuVisible(envMenuOverlay.classList.contains('hidden'));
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

const keyCtrl = new KeyboardController({ onAction: handleGlobalAction });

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

btnFlipCar.addEventListener('click', () => envManager.driving.flipUpright());
btnCruise.addEventListener('click', () => {
  envManager.driving.toggleAutoCruise();
  updateCruiseButton();
});
btnResetCar.addEventListener('click', () => envManager.driving.resetCar());
btnDriveCam.addEventListener('click', () => {
  const label = envManager.driving.toggleCameraView();
  btnDriveCam.textContent = `View: ${label}`;
});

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
gripPostureSelect.addEventListener('change', () => { switchCtrl.gyro.gripPosture = gripPostureSelect.value; });
chkInvertGyro.addEventListener('change', () => { switchCtrl.gyro.invertAxes = chkInvertGyro.checked; });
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
    hudDrivePill.textContent = `${driveRes.mph} MPH · ${driveRes.gear} · SW ${driveRes.wheelDeg}° (FL ${driveRes.flDeg}°/FR ${driveRes.frDeg}°) · μ=${driveRes.mu} · ${driveRes.isFlipped ? 'FLIPPED! PRESS FLIP UP' : driveRes.onLoop ? '360° LOOP!' : driveRes.airborne ? 'AIRBORNE!' : driveRes.zone}`;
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
