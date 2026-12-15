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
const btnCamMode = document.getElementById('btn-cam-mode');
const modePanels = {
  camera: document.getElementById('panel-camera'),
  switch: document.getElementById('panel-switch'),
  keyboard: document.getElementById('panel-keyboard'),
};
const panelBody = document.getElementById('panel-body');
const collapseBtn = document.getElementById('btn-collapse');

// Driving District & Mystical Reassembly UI
const drivingDistrictBox = document.getElementById('driving-district-box');
const selectDistrict = document.getElementById('select-district');
const btnReassemble = document.getElementById('btn-reassemble');
const btnHeadlights = document.getElementById('btn-headlights');
const partsStatusBadge = document.getElementById('parts-status-badge');
const worldEventToast = document.getElementById('world-event-toast');

// Sandbox Sandwich Kitchen UI
const sandwichOrderCard = document.getElementById('sandwich-order-card');
const sandwichOrderTitle = document.getElementById('sandwich-order-title');
const sandwichServedCount = document.getElementById('sandwich-served-count');
const sandwichLayerList = document.getElementById('sandwich-layer-list');
const btnServeSandwich = document.getElementById('btn-serve-sandwich');
const btnResetSandwich = document.getElementById('btn-reset-sandwich');

// Context-aware top actions
const actionsWorkbench = document.getElementById('actions-workbench');
const actionsDriving = document.getElementById('actions-driving');
const btnSandwichStation = document.getElementById('btn-sandwich-station');
const btnResetCube = document.getElementById('btn-reset-cube');
const btnAddCube = document.getElementById('btn-add-cube');
const btnRecenterView = document.getElementById('btn-recenter-view');
const btnCustoms = document.getElementById('btn-customs');
const btnFormCycle = document.getElementById('btn-form-cycle');
const formPickButtons = Array.from(document.querySelectorAll('[data-form]'));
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
const custJetWing = document.getElementById('cust-jet-wing');
const custJetThrust = document.getElementById('cust-jet-thrust');
const custMechaSpeed = document.getElementById('cust-mecha-speed');
const custMechaJump = document.getElementById('cust-mecha-jump');
const custFragility = document.getElementById('cust-fragility');
const custReassemblyDelay = document.getElementById('cust-reassembly-delay');

// Form 2 Jet Flight HUD elements
const jetFlightHud = document.getElementById('jet-flight-hud');
const jetStallBanner = document.getElementById('jet-stall-banner');
const jetHorizonGroup = document.getElementById('jet-horizon-group');
const jetKnotsVal = document.getElementById('jet-knots-val');
const jetMphVal = document.getElementById('jet-mph-val');
const jetMachVal = document.getElementById('jet-mach-val');
const jetAltFtVal = document.getElementById('jet-alt-ft-val');
const jetAltMVal = document.getElementById('jet-alt-m-val');
const jetVsiVal = document.getElementById('jet-vsi-val');
const jetHdgVal = document.getElementById('jet-hdg-val');
const jetPitchVal = document.getElementById('jet-pitch-val');
const jetRollVal = document.getElementById('jet-roll-val');
const jetAoaVal = document.getElementById('jet-aoa-val');
const jetGVal = document.getElementById('jet-g-val');
const jetThrVal = document.getElementById('jet-thr-val');
const jetGearVal = document.getElementById('jet-gear-val');
const jetWingVal = document.getElementById('jet-wing-val');

const chaseSpeedoHud = document.getElementById('chase-speedo-hud');
const speedoDialCanvas = document.getElementById('speedo-dial-canvas');
const speedoDialCtx = speedoDialCanvas.getContext('2d');
const hudMphVal = document.getElementById('hud-mph-val');
const hudKmhVal = document.getElementById('hud-kmh-val');
const hudGearBig = document.getElementById('hud-gear-big');
const hudSelectorSpans = Array.from(document.querySelectorAll('#hud-selector-strip span'));
const hudBoostVal = document.getElementById('hud-boost-val');
const hudBoostFill = document.getElementById('hud-boost-fill');
const hudNosVal = document.getElementById('hud-nos-val');
const hudNosFill = document.getElementById('hud-nos-fill');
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
const chkPinchOrbit = document.getElementById('chk-pinch-orbit');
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
let cockpitSpeedoEnabled = false;
let toastTimer = null;
let lastSandwichSig = '';

function showWorldToast(text, borderHex = '#fbbf24') {
  worldEventToast.textContent = text;
  worldEventToast.style.borderColor = borderHex;
  worldEventToast.classList.remove('hidden');
  if (toastTimer) clearTimeout(toastTimer);
  toastTimer = setTimeout(() => worldEventToast.classList.add('hidden'), 4200);
}

function updateSandwichHud() {
  if (envManager.activeEnvId !== 'workbench') return;
  const st = envManager.workbench.getSandwichStatus();
  const sig = `${st.orderName}:${st.ordersServed}:${st.complete}:${st.layers.map((l) => l.done ? '1' : '0').join('')}`;
  if (sig === lastSandwichSig) return;
  lastSandwichSig = sig;

  sandwichOrderTitle.textContent = st.complete ? `READY! ${st.orderName}` : `Order: ${st.orderName}`;
  sandwichServedCount.textContent = `Served: ${st.ordersServed}`;
  btnServeSandwich.disabled = !st.complete;
  sandwichLayerList.innerHTML = st.layers
    .map((l, idx) => `<li class="${l.done ? 'done' : ''}"><span>${idx + 1}. ${l.label}</span><span>${l.done ? '✓' : '○'}</span></li>`)
    .join('');
}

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

function updateJetFlightHud(d) {
  const showJet = envManager.activeEnvId === 'driving' && d.form === 'jet';
  jetFlightHud.classList.toggle('hidden', !showJet);
  if (!showJet || !d.flight) return;

  const f = d.flight;
  jetStallBanner.classList.toggle('hidden', !f.stallWarning);
  jetKnotsVal.textContent = String(f.knots);
  jetMphVal.textContent = String(f.mph);
  jetMachVal.textContent = `M ${f.mach.toFixed(2)}`;
  jetAltFtVal.textContent = String(f.altitudeFt);
  jetAltMVal.textContent = String(Math.round(f.altitudeM));
  jetVsiVal.textContent = `${f.vsiFpm >= 0 ? '+' : ''}${f.vsiFpm}`;
  jetHdgVal.textContent = `${String(f.headingDeg).padStart(3, '0')}°`;
  jetPitchVal.textContent = `${f.pitchDeg >= 0 ? '+' : ''}${f.pitchDeg.toFixed(0)}°`;
  jetRollVal.textContent = `${f.rollDeg >= 0 ? '+' : ''}${f.rollDeg.toFixed(0)}°`;
  jetAoaVal.textContent = `${f.aoaDeg.toFixed(1)}°`;
  jetAoaVal.style.color = f.stallWarning ? '#f87171' : '#f8fafc';
  jetGVal.textContent = `${f.gForce.toFixed(1)}G`;
  jetThrVal.textContent = f.afterburner ? '150% AB' : `${f.throttlePct}%`;
  jetThrVal.style.color = f.afterburner ? '#fbbf24' : '#38bdf8';
  jetGearVal.textContent = f.gearDown ? 'DOWN' : 'UP';
  jetGearVal.style.color = f.gearDown ? '#34d399' : '#94a3b8';
  jetWingVal.textContent = `${f.wingIntegrityPct}%`;
  jetWingVal.style.color = f.wingIntegrityPct < 100 ? '#f87171' : '#34d399';

  // Rotate Artificial Horizon by -roll and translate vertically by pitch (2.2 px per degree)
  const pitchPx = Math.max(-54, Math.min(54, f.pitchDeg * 2.2));
  jetHorizonGroup.setAttribute('transform', `rotate(${(-f.rollDeg).toFixed(1)}) translate(0, ${pitchPx.toFixed(1)})`);
}

function updateChaseSpeedoHud(d) {
  const showHud = envManager.activeEnvId === 'driving' && (d.viewMode === 'chase' || cockpitSpeedoEnabled);
  chaseSpeedoHud.classList.toggle('hidden', !showHud);
  if (!showHud) return;

  renderSpeedoDial(d.mph, d.rpm);
  hudMphVal.textContent = String(d.mph);
  hudKmhVal.textContent = `${d.kmh} KM/H`;

  hudSelectorSpans.forEach((sp) => {
    sp.classList.toggle('active', d.form === 'car' && sp.dataset.sel === d.primarySelector);
  });
  hudGearBig.textContent = d.form === 'jet' ? (d.flight?.afterburner ? 'AB' : 'JET') : d.form === 'mecha' ? (d.mecha?.gait?.slice(0, 3) || 'BOT') : d.activeGearDigit;
  hudGearBig.classList.toggle('redline', d.form === 'car' ? d.rpm > 6450 : Boolean(d.flight?.stallWarning));

  hudBoostVal.textContent = d.form === 'jet'
    ? `THR ${d.flight.throttlePct}% · ${d.flight.knots} KTS`
    : d.form === 'mecha'
    ? `GAIT ${d.mecha.gait} · L${d.mecha.leftSlopeDeg}°/R${d.mecha.rightSlopeDeg}°`
    : `${d.boostPsi.toFixed(1)} PSI / ${d.boostBar.toFixed(2)} BAR`;
  const boostPct = d.form === 'jet'
    ? Math.min(100, (d.flight.throttlePct / 150) * 100)
    : d.form === 'mecha'
    ? Math.min(100, (d.mph / 75) * 100)
    : (d.maxBoostPsi > 0 ? Math.min(100, (d.boostPsi / d.maxBoostPsi) * 100) : 0);
  hudBoostFill.style.width = `${boostPct.toFixed(0)}%`;

  hudNosVal.textContent = `${d.nosPct}% · ${d.stuntScore.toLocaleString()} PTS`;
  hudNosFill.style.width = `${d.nosPct}%`;

  hudWeightVal.textContent = `${d.weightLbs.toLocaleString()} lb / ${d.massKg.toLocaleString()} kg`;
  hudSteerVal.textContent = d.form === 'jet'
    ? `ALT ${d.flight.altitudeFt} FT · AoA ${d.flight.aoaDeg}°`
    : d.form === 'mecha'
    ? `JUMP-JET ${d.mecha.jumpJetPct}% · ${d.mecha.grounded ? 'GROUND' : 'AIR'}`
    : `SW ${d.wheelDeg}° · TIRE ${d.centerTireDeg.toFixed(1)}°`;
  hudZoneBadge.textContent = d.isFlipped ? 'FLIPPED! PRESS R / FLIP' : d.onLoop ? `${d.zone} (μ ${d.muSurface.toFixed(2)})` : `${d.form.toUpperCase()} · ${d.zone}`;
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

  // Sections 8, 9 & 10: Jet Aerodynamics, Mecha Servos/Jump-Jets & Panel Fragility/Reassembly Delay
  custJetWing.value = c.jetWingArea.toFixed(1);
  document.getElementById('val-jet-wing').textContent = `${c.jetWingArea.toFixed(1)} m²`;
  custJetThrust.value = c.jetThrustMult.toFixed(2);
  document.getElementById('val-jet-thrust').textContent = `${c.jetThrustMult.toFixed(2)}×`;
  custMechaSpeed.value = c.mechaServoSpeed.toFixed(2);
  document.getElementById('val-mecha-speed').textContent = `${c.mechaServoSpeed.toFixed(2)}×`;
  custMechaJump.value = c.mechaJumpPower.toFixed(2);
  document.getElementById('val-mecha-jump').textContent = `${c.mechaJumpPower.toFixed(2)}×`;
  custFragility.value = c.panelFragility.toFixed(2);
  document.getElementById('val-fragility').textContent = `${c.panelFragility.toFixed(2)}×`;
  custReassemblyDelay.value = c.reassemblyDelaySec.toFixed(1);
  document.getElementById('val-reassembly-delay').textContent = `${c.reassemblyDelaySec.toFixed(1)} s`;

  // Live Build Dynamics Summary (Power-to-Weight, Rollover Static Stability Factor, Peak Super-Grip μ)
  const peakHp = 480 * (1.0 + (c.turboMaxPsi / 45.0) * 2.5);
  const tons = (c.weightLbs * 0.45359237) / 1000;
  const hpPerTon = Math.round(peakHp / Math.max(0.2, tons));
  const effCom = Math.max(0.22, 0.54 + envManager.driving.physics.effectiveComY);
  const ssf = (envManager.driving.physics.trackWidth / (2 * effCom)).toFixed(2);
  document.getElementById('cust-hp-ton').textContent = `${hpPerTon} HP/t`;
  document.getElementById('cust-ssf-g').textContent = `${ssf} G`;
  document.getElementById('cust-peak-mu').textContent = `${(10.0 * c.tireGripMult).toFixed(1)} μ`;
}

function applyCustomsUpdate(partial) {
  envManager.driving.applyCustoms(partial);
  syncCustomsUiFromState(envManager.driving.getCustoms());
}

function updateCruiseButton() {
  const on = envManager.driving.autoCruise;
  btnCruise.textContent = on ? 'Cruise: ON' : 'Cruise';
  btnCruise.classList.toggle('active-chip', on);
}

function syncFormUi() {
  const f = envManager.driving.getForm();
  const labels = { car: 'Form: Car', jet: 'Form: Jet', mecha: 'Form: Mecha' };
  btnFormCycle.textContent = labels[f] || 'Form: Car';
  formPickButtons.forEach((b) => b.classList.toggle('active', b.dataset.form === f));
  const v = envManager.driving.getViewMode();
  btnDriveCam.textContent = `View: ${v === 'cockpit' ? 'Cockpit' : v === 'wide' ? 'Wide' : 'Chase'}`;
}

function setVehicleForm(nextForm) {
  if (envManager.activeEnvId !== 'driving') return;
  const f = nextForm ? envManager.driving.setForm(nextForm) : envManager.driving.cycleForm();
  syncFormUi();
  const banner = f === 'jet'
    ? 'TRANSFORMING -> 6-DOF AERODYNAMIC JET MODE (G: GEAR · SHIFT: AFTERBURNER)'
    : f === 'mecha'
    ? 'TRANSFORMING -> BIPEDAL TRANSFORMER MECHA (SHIFT: SPRINT · SPACE: JUMP/HOVER · C: DASH)'
    : 'TRANSFORMING -> 4WD PROVING GROUNDS CAR MODE';
  showWorldToast(banner, f === 'jet' ? '#38bdf8' : f === 'mecha' ? '#a855f7' : '#34d399');
}

function handleGlobalAction(action) {
  if (action === 'toggleMenu') {
    setMenuVisible(envMenuOverlay.classList.contains('hidden'));
  } else if (action === 'cycleForm') {
    if (envManager.activeEnvId === 'driving') setVehicleForm(null);
  } else if (action === 'toggleLandingGear') {
    if (envManager.activeEnvId === 'driving' && envManager.driving.getForm() === 'jet') {
      const down = envManager.driving.toggleLandingGear();
      showWorldToast(`JET LANDING GEAR: ${down ? 'DEPLOYED (DOWN)' : 'RETRACTED (UP)'}`, down ? '#34d399' : '#38bdf8');
    }
  } else if (action === 'toggleCustoms') {
    if (envManager.activeEnvId === 'driving') {
      setCustomsVisible(customsDrawer.classList.contains('hidden'));
    }
  } else if (action === 'reassembleCar') {
    if (envManager.activeEnvId === 'driving') {
      const n = envManager.driving.triggerReassembly();
      if (n > 0) showWorldToast(`MYSTICAL REASSEMBLY · ${n} PARTS HOMING`, '#38bdf8');
    }
  } else if (action === 'toggleHeadlights') {
    if (envManager.activeEnvId === 'driving') {
      const m = envManager.driving.toggleHeadlights();
      btnHeadlights.textContent = `Lights: ${m.toUpperCase()}`;
    }
  } else if (action === 'signalLeft') {
    if (envManager.activeEnvId === 'driving') envManager.driving.toggleTurnSignal('left');
  } else if (action === 'signalRight') {
    if (envManager.activeEnvId === 'driving') envManager.driving.toggleTurnSignal('right');
  } else if (action === 'flipOrReset') {
    if (envManager.activeEnvId === 'driving') envManager.driving.flipUpright();
    else envManager.workbench.resetCubes();
  } else if (action === 'resetSpawn' || action === 'resetPrimary') {
    if (envManager.activeEnvId === 'driving') {
      envManager.driving.resetCar();
      selectDistrict.value = 'hub';
      syncFormUi();
    } else {
      envManager.workbench.resetCubes();
    }
  } else if (action === 'flipCar') {
    if (envManager.activeEnvId === 'driving') envManager.driving.flipUpright();
  } else if (action === 'gearDrive') {
    if (envManager.activeEnvId === 'driving') envManager.driving.setDriveMode('D');
  } else if (action === 'gearReverse') {
    if (envManager.activeEnvId === 'driving') {
      if (envManager.driving.getForm() === 'jet') {
        const down = envManager.driving.toggleLandingGear();
        showWorldToast(`JET LANDING GEAR: ${down ? 'DEPLOYED' : 'RETRACTED'}`, '#34d399');
      } else {
        envManager.driving.setDriveMode('R');
      }
    }
  } else if (action === 'gearUp') {
    if (envManager.activeEnvId === 'driving' && envManager.driving.getForm() === 'car') envManager.driving.shiftGear(1);
  } else if (action === 'gearDown') {
    if (envManager.activeEnvId === 'driving' && envManager.driving.getForm() === 'car') envManager.driving.shiftGear(-1);
  } else if (action === 'toggleCruise') {
    if (envManager.activeEnvId === 'driving' && envManager.driving.getForm() === 'car') {
      envManager.driving.toggleAutoCruise();
      updateCruiseButton();
    }
  } else if (action === 'cycleMode') {
    const allowed = envManager.activeEnvId === 'driving' ? ['switch', 'keyboard'] : MODES;
    const cur = allowed.indexOf(activeMode);
    setControlMode(allowed[(cur + 1) % allowed.length]);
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
  // Enforce Section 1: Driving Sim uses Joy-Con ('switch') + 'keyboard' ONLY!
  if (envManager.activeEnvId === 'driving' && mode === 'camera') {
    mode = 'keyboard';
  }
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

  // Hide Camera control option in Driving Sim & auto-switch to Keyboard for zero webcam overhead!
  btnCamMode.classList.toggle('hidden', isDriving);
  if (isDriving && activeMode === 'camera') {
    setControlMode('keyboard');
  }

  actionsWorkbench.classList.toggle('hidden', isDriving);
  actionsDriving.classList.toggle('hidden', !isDriving);
  hudDrivePill.classList.toggle('hidden', !isDriving);
  drivingDistrictBox.classList.toggle('hidden', !isDriving);
  sandwichOrderCard.classList.toggle('hidden', isDriving || envManager.workbench.activeStation !== 'sandwich');
  switchMapWorkbench.classList.toggle('hidden', isDriving);
  switchMapDriving.classList.toggle('hidden', !isDriving);
  keyMapWorkbench.classList.toggle('hidden', isDriving);
  keyMapDriving.classList.toggle('hidden', !isDriving);

  hudViewHint.textContent = isDriving
    ? '5.6 km Proving Grounds · μ=1.00 Default · Joy-Con/Keyboard Only · H: Reassemble · T: Customs'
    : 'Workbench Cube (Default) · Left Wall: Sandwich Bar · Thumb+Index Pinch to Orbit · ESC: Menu';

  camEnvTip.textContent =
    'Move hands & all 5 fingers naturally. Default is Table Cube; click "Sandwich Wall" to play on the Left Wall! Thumb+Index pinch open air to orbit.';

  if (!isDriving) {
    setCustomsVisible(false);
    chaseSpeedoHud.classList.add('hidden');
    jetFlightHud.classList.add('hidden');
    lastSandwichSig = '';
    updateSandwichHud();
  } else {
    syncFormUi();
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
function syncSandboxStationUi() {
  const isSw = envManager.workbench.activeStation === 'sandwich';
  btnSandwichStation.textContent = isSw ? 'Table Cube' : 'Sandwich Wall';
  btnSandwichStation.classList.toggle('active-chip', isSw);
  sandwichOrderCard.classList.toggle('hidden', envManager.activeEnvId !== 'workbench' || !isSw);
  const rest = envManager.workbench.getRestPositions();
  keyCtrl.state.left.position.copy(rest.left);
  keyCtrl.state.right.position.copy(rest.right);
  switchCtrl.state.left.position.copy(rest.left);
  switchCtrl.state.right.position.copy(rest.right);
  if (isSw) {
    lastSandwichSig = '';
    updateSandwichHud();
  }
}

btnSandwichStation.addEventListener('click', () => {
  const next = envManager.workbench.activeStation === 'sandwich' ? 'table' : 'sandwich';
  envManager.workbench.focusStation(next);
  syncSandboxStationUi();
  btnSandwichStation.blur();
});
btnResetCube.addEventListener('click', () => { envManager.workbench.resetCubes(); btnResetCube.blur(); });
btnAddCube.addEventListener('click', () => { envManager.workbench.spawnExtraCube(); btnAddCube.blur(); });
btnRecenterView.addEventListener('click', () => {
  envManager.workbench.focusStation('table');
  syncSandboxStationUi();
  btnRecenterView.blur();
});

btnFormCycle.addEventListener('click', () => {
  setVehicleForm(null);
  btnFormCycle.blur();
});
formPickButtons.forEach((btn) => {
  btn.addEventListener('click', () => {
    setVehicleForm(btn.dataset.form);
    btn.blur();
  });
});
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
btnResetCar.addEventListener('click', () => {
  envManager.driving.resetCar();
  selectDistrict.value = 'hub';
  syncFormUi();
  btnResetCar.blur();
});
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
custJetWing.addEventListener('input', () => applyCustomsUpdate({ jetWingArea: parseFloat(custJetWing.value) }));
custJetThrust.addEventListener('input', () => applyCustomsUpdate({ jetThrustMult: parseFloat(custJetThrust.value) }));
custMechaSpeed.addEventListener('input', () => applyCustomsUpdate({ mechaServoSpeed: parseFloat(custMechaSpeed.value) }));
custMechaJump.addEventListener('input', () => applyCustomsUpdate({ mechaJumpPower: parseFloat(custMechaJump.value) }));
custFragility.addEventListener('input', () => applyCustomsUpdate({ panelFragility: parseFloat(custFragility.value) }));
custReassemblyDelay.addEventListener('input', () => applyCustomsUpdate({ reassemblyDelaySec: parseFloat(custReassemblyDelay.value) }));
syncCustomsUiFromState(envManager.driving.getCustoms());

// District Teleport, Reassembly, Headlights & Sandwich Kitchen Events
selectDistrict.addEventListener('change', () => {
  const label = envManager.driving.warpToDistrict(selectDistrict.value);
  showWorldToast(`WARPED TO · ${label.toUpperCase()}`, '#38bdf8');
  selectDistrict.blur();
});
btnReassemble.addEventListener('click', () => {
  const n = envManager.driving.triggerReassembly();
  if (n > 0) showWorldToast(`MYSTICAL REASSEMBLY · ${n} PARTS HOMING`, '#38bdf8');
  btnReassemble.blur();
});
btnHeadlights.addEventListener('click', () => {
  const m = envManager.driving.toggleHeadlights();
  btnHeadlights.textContent = `Lights: ${m.toUpperCase()}`;
  btnHeadlights.blur();
});
btnServeSandwich.addEventListener('click', () => {
  envManager.workbench.serveAndNextOrder();
  lastSandwichSig = '';
  updateSandwichHud();
  showWorldToast('SANDWICH SERVED! NEXT ORDER READY', '#34d399');
  btnServeSandwich.blur();
});
btnResetSandwich.addEventListener('click', () => {
  envManager.workbench.resetSandwich();
  lastSandwichSig = '';
  updateSandwichHud();
  btnResetSandwich.blur();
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
chkPinchOrbit.addEventListener('change', () => { envManager.workbench.pinchOrbitEnabled = chkPinchOrbit.checked; });
chkInvertDepth.addEventListener('change', () => { cameraTracker.invertDepth = chkInvertDepth.checked; });
chkSwapHands.addEventListener('change', () => { cameraTracker.swapHands = chkSwapHands.checked; });
chkInvertZ.addEventListener('change', () => { cameraTracker.invertBottomZ = chkInvertZ.checked; });
btnCalRot.addEventListener('click', () => cameraTracker.calibrateNeutralRotation());

rangeDepth.addEventListener('input', () => { cameraTracker.depthGain = parseFloat(rangeDepth.value); });
rangeDepthOff.addEventListener('input', () => { cameraTracker.depthOffset = parseFloat(rangeDepthOff.value); });
rangeReach.addEventListener('input', () => { cameraTracker.reachScale = parseFloat(rangeReach.value); });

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
  let trackedCam = null;
  let driveInputs = { mode: activeMode, steerInput: 0, throttle: 0, brake: 0, handbrake: false, directWheelAngle: null };

  if (activeMode === 'camera' && envId === 'workbench') {
    trackedCam = cameraTracker.update(now, bounds);
    if (cameraTracker.running) {
      handTargets = {
        left: {
          visible: true,
          position: trackedCam.left.detected ? trackedCam.left.position : restPos.left,
          forearmQuat: trackedCam.left.forearmQuat,
          wristQuat: trackedCam.left.wristQuat,
          fingerJoints: trackedCam.left.detected ? trackedCam.left.fingerJoints : null,
          curls: trackedCam.left.detected ? trackedCam.left.curls : [0.08, 0.08, 0.08, 0.08, 0.08],
          grip: trackedCam.left.detected ? trackedCam.left.grip : 0,
          pinch: trackedCam.left.detected ? trackedCam.left.pinch : 0,
        },
        right: {
          visible: true,
          position: trackedCam.right.detected ? trackedCam.right.position : restPos.right,
          forearmQuat: trackedCam.right.forearmQuat,
          wristQuat: trackedCam.right.wristQuat,
          fingerJoints: trackedCam.right.detected ? trackedCam.right.fingerJoints : null,
          curls: trackedCam.right.detected ? trackedCam.right.curls : [0.08, 0.08, 0.08, 0.08, 0.08],
          grip: trackedCam.right.detected ? trackedCam.right.grip : 0,
          pinch: trackedCam.right.detected ? trackedCam.right.pinch : 0,
        },
      };
      updateFingerBars(barsL, trackedCam.left.curls);
      updateFingerBars(barsR, trackedCam.right.curls);
      camRotL.textContent = `${trackedCam.left.eulerDeg.forearmRoll}° / ${trackedCam.left.eulerDeg.wristPitch}°·${trackedCam.left.eulerDeg.wristYaw}°`;
      camRotR.textContent = `${trackedCam.right.eulerDeg.forearmRoll}° / ${trackedCam.right.eulerDeg.wristPitch}°·${trackedCam.right.eulerDeg.wristYaw}°`;
      const sL = trackedCam.left.splayDeg || [0, 0, 0, 0, 0];
      const sR = trackedCam.right.splayDeg || [0, 0, 0, 0, 0];
      camSplayL.textContent = `${sL[0]}·${sL[1]}·${sL[2]}·${sL[3]}·${sL[4]}° · ${trackedCam.left.depthCm ?? 55}cm`;
      camSplayR.textContent = `${sR[0]}·${sR[1]}·${sR[2]}·${sR[3]}·${sR[4]}° · ${trackedCam.right.depthCm ?? 55}cm`;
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
    switchCtrl.update(dt, false, envId);
  } else if (activeMode === 'switch') {
    handTargets = switchCtrl.update(dt, true, envId);
    driveInputs = { mode: 'switch', ...switchCtrl.getDrivingInputs() };
  } else {
    handTargets = keyCtrl.update(dt, true, bounds);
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

    // Pinch-to-Orbit Camera when open-air pinching (not holding an ingredient/cube!)
    if (trackedCam && cameraTracker.running) {
      envManager.workbench.updatePinchOrbit(trackedCam, Boolean(leftRes.grabbedCube), Boolean(rightRes.grabbedCube));
    }

    const hoveredIds = new Set();
    if (leftRes.hoveredCube) hoveredIds.add(leftRes.hoveredCube.id);
    if (rightRes.hoveredCube) hoveredIds.add(rightRes.hoveredCube.id);

    envManager.workbench.step(dt, hoveredIds);
    updateSandwichHud();

    hudLeftState.textContent = formatHandState('LEFT HAND', leftRes.state, (leftRes.grabbedCube?.label || leftRes.grabbedCube?.id)?.toUpperCase());
    hudLeftState.dataset.state = leftRes.state;
    hudRightState.textContent = formatHandState('RIGHT HAND', rightRes.state, (rightRes.grabbedCube?.label || rightRes.grabbedCube?.id)?.toUpperCase());
    hudRightState.dataset.state = rightRes.state;
  } else {
    const driveRes = envManager.driving.stepDriving(dt, leftHand, rightHand, driveInputs);

    btnFlipCar.classList.toggle('active-chip', driveRes.isFlipped);
    partsStatusBadge.textContent = driveRes.partsStatus;
    hudLeftState.textContent = formatHandState('LEFT HAND', driveRes.leftState);
    hudLeftState.dataset.state = driveRes.leftState;
    hudRightState.textContent = formatHandState('RIGHT HAND', driveRes.rightState);
    hudRightState.dataset.state = driveRes.rightState;
    hudDrivePill.textContent = driveRes.form === 'jet'
      ? `JET · ${driveRes.flight.knots} KTS (${driveRes.mph} MPH) · ALT ${driveRes.flight.altitudeFt} FT · AoA ${driveRes.flight.aoaDeg}° · ${driveRes.flight.stallWarning ? 'STALL!' : driveRes.flight.afterburner ? 'AFTERBURNER 150%' : `THR ${driveRes.flight.throttlePct}%`}`
      : driveRes.form === 'mecha'
      ? `MECHA · ${driveRes.mecha.gait} · ${driveRes.mph} MPH · JET ${driveRes.mecha.jumpJetPct}% · SLOPE L${driveRes.mecha.leftSlopeDeg}°/R${driveRes.mecha.rightSlopeDeg}° · ${driveRes.zone}`
      : `${driveRes.mph} MPH (${driveRes.kmh} KM/H) · ${driveRes.gear} · SW ${driveRes.wheelDeg}° · μ=${driveRes.muTotal.toFixed(2)} (${driveRes.muSurface.toFixed(2)}×${driveRes.muTire.toFixed(2)}) · ${driveRes.isFlipped ? 'FLIPPED! PRESS R' : driveRes.onLoop ? '360° LOOP!' : driveRes.airborne ? 'AIRBORNE!' : driveRes.zone}`;
    updateChaseSpeedoHud(driveRes);
    updateJetFlightHud(driveRes);

    // Instant World Event Popups (Shockwave, Boost Pads, Stunt Rings, Bowling Pins, Mega-Jump, Speed-Trap, Speedway Lap)
    if (driveRes.shockwaveEvent) {
      showWorldToast(`MECHA GROUND-POUND SHOCKWAVE! (${driveRes.shockwaveEvent.dropM}M DROP) · +250 PTS`, '#a855f7');
    } else if (driveRes.boostTriggered) {
      showWorldToast(`BOOST PAD! (${driveRes.boostTriggered.name}) · +150 PTS`, '#00f5d4');
    } else if (driveRes.ringTriggered) {
      showWorldToast(`STUNT RING! (${driveRes.ringTriggered.name}) · +${driveRes.ringTriggered.points} PTS`, '#fbbf24');
    } else if (driveRes.pinsKnockedNow > 0) {
      showWorldToast(`BOWLING PINS! +${driveRes.pinsKnockedNow * 100} PTS · TOTAL ${driveRes.stuntScore.toLocaleString()}`, '#f472b6');
    } else if (driveRes.newJump) {
      const j = driveRes.newJump;
      showWorldToast(`MEGA JUMP · ${j.distFt} FT (${j.distM} M) · PEAK ${j.peakFt} FT · ${j.airtimeSec}s AIRTIME`, '#34d399');
    } else if (driveRes.triggeredTrap) {
      const t = driveRes.triggeredTrap;
      showWorldToast(`SPEED TRAP (${t.name}) · ${t.mph} MPH (${t.kmh} KM/H)`, '#fbbf24');
    } else if (driveRes.lapEvent) {
      const lp = driveRes.lapEvent;
      showWorldToast(`SPEEDWAY LAP ${lp.lap}: ${lp.lapSec}s · BEST ${lp.bestLapSec}s · TOP ${lp.topMph} MPH`, '#38bdf8');
    }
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

// Expose clean runtime API for automated telemetry & 3-pass physics/geometry verification
window.__simApp = { envManager, keyCtrl, switchCtrl, applyCustomsUpdate, setEnvironment, setControlMode, setVehicleForm };

requestAnimationFrame(tick);
