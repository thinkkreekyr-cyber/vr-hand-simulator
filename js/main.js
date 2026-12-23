import { EnvironmentManager } from './envManager.js';
import { applyTimeOfDay } from './timeOfDay.js';
import { CameraTracker } from './cameraTracker.js';
import { SwitchController } from './switchController.js';
import { KeyboardController } from './keyboardController.js';
import { DEFAULT_CUSTOMS, CUSTOMS_PRESETS } from './drivingWorld.js';
import { HERO_ROSTER, BEN10_ALIENS } from './heroSimWorld.js';
import { PhoneControllerBridge } from './phoneBridge.js';
import { runThreePassVerification } from './verifySuite.js';
import { preloadVehicleModels } from './vehicleGlb.js';

const MODES = ['camera', 'switch', 'keyboard'];

const canvas = document.getElementById('viewport');
await preloadVehicleModels(); // Blender vehicle models; falls back to code-built bodies if missing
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

// Driving District, Weapons, Audit & Mystical Reassembly UI
const drivingDistrictBox = document.getElementById('driving-district-box');
const selectDistrict = document.getElementById('select-district');
const btnReassemble = document.getElementById('btn-reassemble');
const btnHeadlights = document.getElementById('btn-headlights');
const btnPanelWeapons = document.getElementById('btn-panel-weapons');
const btnPanelSlash = document.getElementById('btn-panel-slash');
const btnAuditWorld = document.getElementById('btn-audit-world');
const weaponsStatusBadge = document.getElementById('weapons-status-badge');
const partsStatusBadge = document.getElementById('parts-status-badge');
const worldEventToast = document.getElementById('world-event-toast');

// Boss Battle Arena HUD (OMEGA-TITAN MK-IV)
const bossHud = document.getElementById('boss-hud');
const bossNameLbl = document.getElementById('boss-name-lbl');
const bossPhaseBadge = document.getElementById('boss-phase-badge');
const bossArmorBadge = document.getElementById('boss-armor-badge');
const bossShieldBadge = document.getElementById('boss-shield-badge');
const bossHpFill = document.getElementById('boss-hp-fill');
const bossStateLbl = document.getElementById('boss-state-lbl');
const bossHpNum = document.getElementById('boss-hp-num');
const bossVictoryBar = document.getElementById('boss-victory-bar');
const btnBossRematch = document.getElementById('btn-boss-rematch');

// Dedicated Tab 3: Sandwich Shop Customer Queue, Patience & Persistent Wallet HUD
const sandwichShopHud = document.getElementById('sandwich-shop-hud');
const shopCashVal = document.getElementById('shop-cash-val');
const shopTipsVal = document.getElementById('shop-tips-val');
const shopStreakVal = document.getElementById('shop-streak-val');
const shopServedVal = document.getElementById('shop-served-val');
const shopAccuracyPill = document.getElementById('shop-accuracy-pill');
const shopQueueList = document.getElementById('shop-queue-list');
const shopActiveTitle = document.getElementById('shop-active-title');
const shopActivePay = document.getElementById('shop-active-pay');
const shopLayerList = document.getElementById('shop-layer-list');
const shopIngredientBtns = document.getElementById('shop-ingredient-btns');
const btnServeSandwich = document.getElementById('btn-serve-sandwich');
const btnResetSandwich = document.getElementById('btn-reset-sandwich');

// Context-aware top actions & global utility buttons
const actionsWorkbench = document.getElementById('actions-workbench');
const actionsSandwich = document.getElementById('actions-sandwich');
const actionsHero = document.getElementById('actions-hero');
const actionsDriving = document.getElementById('actions-driving');
const btnFullscreen = document.getElementById('btn-fullscreen');
const btnPhoneCtrl = document.getElementById('btn-phone-ctrl');
const btnMobileHudToggle = document.getElementById('btn-mobile-hud-toggle');
const btnBlasterL = document.getElementById('btn-blaster-l');
const btnBlasterR = document.getElementById('btn-blaster-r');
const btnSwordL = document.getElementById('btn-sword-l');
const btnSwordR = document.getElementById('btn-sword-r');
const shopTotalDollars = document.getElementById('shop-total-dollars');
const shopCashPopup = document.getElementById('shop-cash-popup');
const btnShopRecipes = document.getElementById('btn-shop-recipes');
const shopRecipeSheet = document.getElementById('shop-recipe-sheet');
const btnCloseRecipes = document.getElementById('btn-close-recipes');
const shopRecipeCards = document.getElementById('shop-recipe-cards');
const heroSimHud = document.getElementById('hero-sim-hud');
const heroRosterBar = document.getElementById('hero-roster-bar');
const heroActiveName = document.getElementById('hero-active-name');
const heroActiveForm = document.getElementById('hero-active-form');
const heroMovesStrip = document.getElementById('hero-moves-strip');
const heroSpecialFlags = document.getElementById('hero-special-flags');
const heroBossName = document.getElementById('hero-boss-name');
const heroBossHpTxt = document.getElementById('hero-boss-hp-txt');
const heroBossHpFill = document.getElementById('hero-boss-hp-fill');
const heroAimReticle = document.getElementById('hero-aim-reticle');
const omnitrixDialHud = document.getElementById('omnitrix-dial-hud');
const btnOmniBank1 = document.getElementById('btn-omni-bank1');
const btnOmniBank2 = document.getElementById('btn-omni-bank2');
const btnOmniPrev = document.getElementById('btn-omni-prev');
const btnOmniNext = document.getElementById('btn-omni-next');
const omniWatchCore = document.getElementById('omni-watch-core');
const omniHourglassSvg = document.getElementById('omni-hourglass-svg');
const omniDialName = document.getElementById('omni-dial-name');
const omniDialMove = document.getElementById('omni-dial-move');
const btnOmniSlam = document.getElementById('btn-omni-slam');
const omniAlienGrid = document.getElementById('omni-alien-grid');
const btnHeroForm = document.getElementById('btn-hero-form');
const btnHeroBossReset = document.getElementById('btn-hero-boss-reset');
const phoneModal = document.getElementById('phone-modal');
const btnPhoneClose = document.getElementById('btn-phone-close');
const phoneDirectLink = document.getElementById('phone-direct-link');
const phoneRoomCodeEl = document.getElementById('phone-room-code');
const btnPhoneNewRoom = document.getElementById('btn-phone-new-room');
const phoneQrCanvas = document.getElementById('phone-qr-canvas');
const phoneConnPill = document.getElementById('phone-conn-pill');
const mobileTouchHud = document.getElementById('mobile-touch-hud');
const mobStickBase = document.getElementById('mob-stick-base');
const mobStickKnob = document.getElementById('mob-stick-knob');
const ctxPillMode = document.getElementById('ctx-pill-mode');
const ctxPillKeys = document.getElementById('ctx-pill-keys');
const btnGotoSandwich = document.getElementById('btn-goto-sandwich');
const btnShopResetBoard = document.getElementById('btn-shop-reset-board');
const btnShopRecenter = document.getElementById('btn-shop-recenter');
const btnResetCube = document.getElementById('btn-reset-cube');
const btnAddCube = document.getElementById('btn-add-cube');
const btnRecenterView = document.getElementById('btn-recenter-view');
const btnWeaponsToggle = document.getElementById('btn-weapons-toggle');
const btnCustoms = document.getElementById('btn-customs');
const btnFormCycle = document.getElementById('btn-form-cycle');
const formPickButtons = Array.from(document.querySelectorAll('[data-form]'));
const selCarModel = document.getElementById('sel-car-model');
const selJetModel = document.getElementById('sel-jet-model');
function applyVehicleModel(kind, id, announce = true) {
  const d = envManager.driving;
  const label = kind === 'jet' ? d.setJetModel(id) : d.setCarModel(id);
  if (!label) return;
  if (kind === 'jet' && selJetModel) selJetModel.value = id;
  if (kind === 'car' && selCarModel) selCarModel.value = id;
  if (announce) showWorldToast(`${kind === 'jet' ? 'AIRCRAFT' : 'VEHICLE'} -> ${label.toUpperCase()}`, '#38bdf8');
}
function cycleVehicleModel() {
  const d = envManager.driving;
  const kind = d.getForm() === 'jet' ? 'jet' : 'car';
  const ids = kind === 'jet' ? ['fighter', 'delta', 'airliner', 'helicopter'] : ['gt', 'truck', 'supercar', 'semi'];
  const cur = kind === 'jet' ? (d.jetModel || 'fighter') : (d.carModel || 'gt');
  applyVehicleModel(kind, ids[(ids.indexOf(cur) + 1) % ids.length]);
}
selCarModel?.addEventListener('change', () => { applyVehicleModel('car', selCarModel.value); selCarModel.blur(); });
if (envManager.driving.coaster) envManager.driving.coaster.onEvent = (t) => showWorldToast(t, '#f472b6');
envManager.driving.onBoatHint = (t) => showWorldToast(t, '#38bdf8');
envManager.driving.onToast = (t, c) => showWorldToast(t, c || '#fbbf24');
// Start with the smooth curved GT body.
try { applyVehicleModel('car', 'gt', false); } catch (err) { console.warn('[Vehicle] GT body init failed', err); }
selJetModel?.addEventListener('change', () => { applyVehicleModel('jet', selJetModel.value); selJetModel.blur(); });
const btnHudToggle = document.getElementById('btn-hud-toggle');
const btnFlipCar = document.getElementById('btn-flip-car');
const btnCruise = document.getElementById('btn-cruise');
const btnResetCar = document.getElementById('btn-reset-car');
const btnDriveCam = document.getElementById('btn-drive-cam');

// Live Vehicle Customs Drawer & Chase Speedometer HUD
const customsDrawer = document.getElementById('customs-drawer');
// Customs "open" state is the sheet's customs tab when the bottom sheet is in use.
const customsIsOpen = () => (window.__sheet ? window.__sheet.isOpen('customs') : !customsDrawer.classList.contains('hidden'));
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
const TOP_SPEED_KEYS = [['topSpeedCar', 'car'], ['topSpeedBoat', 'boat'], ['topSpeedJet', 'jet'], ['topSpeedMecha', 'mecha']];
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
const jetLeadReticle = document.getElementById('jet-lead-reticle');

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
const keyMapHero = document.getElementById('key-map-hero');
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
let lastPopupRenderedId = 0;
let pendingHeroDashTap = false;

const mobileTouchState = {
  enabled: Boolean(window.matchMedia?.('(pointer: coarse)').matches || navigator.maxTouchPoints > 0),
  stickX: 0,
  stickY: 0,
  gas: 0,
  brake: 0,
  fire: false,
  nos: false,
  drift: false,
  reel: false,
  tilt: false,
};

function toggleFullscreen() {
  if (!document.fullscreenElement) {
    document.documentElement.requestFullscreen?.().catch(() => {});
  } else {
    document.exitFullscreen?.().catch(() => {});
  }
}
document.addEventListener('fullscreenchange', () => {
  const isFs = Boolean(document.fullscreenElement);
  if (btnFullscreen) { btnFullscreen.textContent = isFs ? '⤡' : '⛶'; btnFullscreen.classList.toggle('active-chip', isFs); }
  envManager.resize();
});

function showWorldToast(text, borderHex = '#fbbf24') {
  worldEventToast.textContent = text;
  worldEventToast.style.borderColor = borderHex;
  worldEventToast.classList.remove('hidden');
  if (toastTimer) clearTimeout(toastTimer);
  toastTimer = setTimeout(() => worldEventToast.classList.add('hidden'), 4200);
}

let shopButtonsInitialized = false;
function updateSandwichShopHud() {
  if (envManager.activeEnvId !== 'sandwich') return;
  const st = envManager.sandwich.getShopStatus();

  if (!shopButtonsInitialized && shopIngredientBtns) {
    shopButtonsInitialized = true;
    shopIngredientBtns.innerHTML = st.catalog
      .map((c) => `<button type="button" data-stack-ing="${c.id}">+ ${c.label}</button>`)
      .join('');
    shopIngredientBtns.querySelectorAll('[data-stack-ing]').forEach((b) => {
      b.addEventListener('click', () => {
        envManager.sandwich.stackIngredientOnBoard(b.dataset.stackIng);
        lastSandwichSig = '';
        updateSandwichShopHud();
        b.blur();
      });
    });
  }

  const qSig = st.queue.map((q) => `${q.orderId}:${q.patienceSec}`).join('|');
  const lSig = st.activeLayers.map((l) => (l.exact ? '2' : l.done ? '1' : '0')).join('');
  const sig = `${st.wallet.cash}:${st.wallet.tips}:${st.streak}:${st.accuracy}:${qSig}:${lSig}`;
  if (sig === lastSandwichSig) return;
  lastSandwichSig = sig;

  shopCashVal.textContent = `$${st.wallet.cash.toFixed(2)}`;
  shopTipsVal.textContent = `$${st.wallet.tips.toFixed(2)}`;
  if (shopTotalDollars) shopTotalDollars.textContent = st.walletTotalFormatted;
  if (st.lastPopup && st.lastPopup.id !== lastPopupRenderedId && shopCashPopup) {
    lastPopupRenderedId = st.lastPopup.id;
    shopCashPopup.textContent = st.lastPopup.text;
    shopCashPopup.classList.remove('hidden');
    shopCashPopup.style.animation = 'none';
    void shopCashPopup.offsetWidth;
    shopCashPopup.style.animation = '';
  }
  if (shopRecipeCards && st.recipes) {
    shopRecipeCards.innerHTML = st.recipes
      .map((r) => `
        <div class="recipe-card-item ${r.isActive ? 'active-order' : ''}">
          <strong style="color:${r.isActive ? '#fbbf24' : '#f8fafc'}">${r.isActive ? '★ ' : ''}${r.name}</strong>
          <div style="color:#34d399;font-family:monospace;margin:3px 0;">$${r.basePay.toFixed(2)} + Tip</div>
          <ol style="margin:4px 0 0 16px;padding:0;color:#cbd5e1;">
            ${r.layers.map((l) => `<li>${l}</li>`).join('')}
          </ol>
        </div>
      `)
      .join('');
  }
  shopStreakVal.textContent = `${st.streak}×`;
  shopServedVal.textContent = String(st.wallet.served);
  shopAccuracyPill.textContent = `Accuracy: ${st.accuracy}%`;

  shopQueueList.innerHTML = st.queue
    .map((q, idx) => `
      <div class="shop-queue-item ${idx === 0 ? 'active-cust' : ''}">
        <div class="shop-queue-top">
          <span>#${idx + 1} ${q.customer} · ${q.name}</span>
          <span>${q.patienceSec}s</span>
        </div>
        <div class="shop-patience-track">
          <div class="shop-patience-fill ${q.patiencePct < 30 ? 'low' : ''}" style="width:${q.patiencePct}%"></div>
        </div>
      </div>
    `)
    .join('');

  if (st.queue[0]) {
    shopActiveTitle.textContent = `${st.queue[0].customer}: ${st.queue[0].name}`;
    shopActivePay.textContent = `$${st.queue[0].basePay} + Tip`;
  }
  shopLayerList.innerHTML = st.activeLayers
    .map((l, idx) => `<li class="${l.done ? 'done' : ''}"><span>${idx + 1}. ${l.label}</span><span>${l.exact ? '★' : l.done ? '✓' : '○'}</span></li>`)
    .join('');
}

function updateBossHud(d) {
  const b = d.boss;
  const show = envManager.activeEnvId === 'driving' && b && b.inArena;
  bossHud.classList.toggle('hidden', !show);
  if (!show) return;

  bossHud.classList.toggle('below-jet', d.form === 'jet');
  bossNameLbl.textContent = b.name;
  bossPhaseBadge.textContent = b.defeated ? 'DEFEATED' : b.stunned ? 'STUNNED 2×!' : `PHASE ${b.phase}`;
  bossArmorBadge.textContent = `ARMOR ${b.armorIntact}/${b.armorTotal}`;
  bossShieldBadge.textContent = `SHIELD ${b.playerShieldPct}%`;
  bossHpFill.style.width = `${b.hpPct}%`;
  bossHpNum.textContent = `${b.hp} / ${b.maxHp} HP`;
  bossStateLbl.textContent = b.defeated
    ? 'CORE OVERLOAD COMPLETE · CLAIM VICTORY OR REMATCH'
    : b.stunned
    ? 'STAGGERED STUN WINDOW! STRIKE WITH MECHA SWORD OR LASERS (2× DMG)'
    : b.phase === 3
    ? 'PHASE 3: AIRBORNE GUNSHIP HOVER · JET DOGFIGHT / MECHA HOVER DUEL'
    : b.phase === 2
    ? 'PHASE 2: SWEEPING PLASMA BEAM · JUMP / OUTRUN / BARREL-ROLL'
    : 'PHASE 1: SIEGE WALKER · BREAK ARMOR & HIT SHOULDER CORES (2.5× CRIT)';
  bossVictoryBar.classList.toggle('hidden', !b.defeated);
}

function setMenuVisible(visible) {
  envMenuOverlay.classList.toggle('hidden', !visible);
}

function setCustomsVisible(visible) {
  if (window.__sheet) { visible ? window.__sheet.open('customs') : window.__sheet.close(); btnCustoms.classList.toggle('active-chip', visible); return; }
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

  // Live Boss Targeting Lead Reticle on Jet HUD when OMEGA-TITAN MK-IV is within range!
  if (jetLeadReticle && d.boss && d.boss.inArena && !d.boss.defeated) {
    const drv = envManager.driving;
    const targetPt = drv.boss.getAimTargetWorld().project(drv.camera);
    if (targetPt.z < 1 && Math.abs(targetPt.x) < 1.1 && Math.abs(targetPt.y) < 1.1) {
      jetLeadReticle.setAttribute('visibility', 'visible');
      jetLeadReticle.setAttribute('transform', `translate(${(targetPt.x * 78).toFixed(1)}, ${(-targetPt.y * 58).toFixed(1)})`);
    } else {
      jetLeadReticle.setAttribute('visibility', 'hidden');
    }
  } else if (jetLeadReticle) {
    jetLeadReticle.setAttribute('visibility', 'hidden');
  }
}

function updateChaseSpeedoHud(d) {
  const showHud = envManager.activeEnvId === 'driving' && (d.viewMode === 'chase' || cockpitSpeedoEnabled);
  chaseSpeedoHud.classList.toggle('hidden', !showHud);
  if (!showHud) return;

  renderSpeedoDial(d.mph, d.rpm);
  hudMphVal.textContent = String(d.mph);
  hudMphVal.classList.toggle('long', String(d.mph).length >= 4);
  hudKmhVal.textContent = `${d.kmh} KM/H`;

  hudSelectorSpans.forEach((sp) => {
    sp.classList.toggle('active', d.form === 'car' && sp.dataset.sel === d.primarySelector);
  });
  hudGearBig.textContent = d.form === 'jet' ? (d.flight?.afterburner ? 'AB' : 'JET') : d.form === 'mecha' ? (d.mecha?.gait?.slice(0, 3) || 'BOT') : d.activeGearDigit;
  hudGearBig.classList.toggle('redline', d.form === 'car' ? d.rpm > 6450 : Boolean(d.flight?.stallWarning));

  hudBoostVal.textContent = d.form === 'jet'
    ? `${d.flight.throttlePct}% · ${d.flight.knots} kt`
    : d.form === 'mecha'
    ? `${String(d.mecha.gait).toLowerCase()}`
    : `${d.boostPsi.toFixed(1)} psi`;
  const boostPct = d.form === 'jet'
    ? Math.min(100, (d.flight.throttlePct / 150) * 100)
    : d.form === 'mecha'
    ? Math.min(100, (d.mph / 75) * 100)
    : (d.maxBoostPsi > 0 ? Math.min(100, (d.boostPsi / d.maxBoostPsi) * 100) : 0);
  hudBoostFill.style.width = `${boostPct.toFixed(0)}%`;

  hudNosVal.textContent = d.stuntScore > 0 ? `${d.nosPct}% · ${d.stuntScore.toLocaleString()} pts` : `${d.nosPct}%`;
  hudNosFill.style.width = `${d.nosPct}%`;

  hudWeightVal.textContent = `${d.weightLbs.toLocaleString()} lb / ${d.massKg.toLocaleString()} kg`;
  hudSteerVal.textContent = d.form === 'jet'
    ? `ALT ${d.flight.altitudeFt} FT · AoA ${d.flight.aoaDeg}°`
    : d.form === 'mecha'
    ? `JUMP-JET ${d.mecha.jumpJetPct}% · ${d.mecha.grounded ? 'GROUND' : 'AIR'}`
    : `SW ${d.wheelDeg}° · TIRE ${d.centerTireDeg.toFixed(1)}°`;
  hudZoneBadge.textContent = d.isFlipped ? 'FLIPPED! PRESS R / FLIP' : d.onLoop ? `${d.zone} (μ ${d.muSurface.toFixed(2)})` : `${d.zone}`;
  hudMuBadge.textContent = `grip ${d.muTotal.toFixed(2)}`;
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
  for (const [k, id] of TOP_SPEED_KEYS) { const el = document.getElementById('cust-ts-' + id); if (el && c[k] != null) { el.value = c[k]; document.getElementById('val-ts-' + id).textContent = `${Math.round(c[k])} mph`; } }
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
  const bv = { fire: 'Fire Boat', speed: 'Speed Boat', yacht: 'Yacht' }[envManager.driving.boatVariant || 'fire'];
  btnFormCycle.textContent = f === 'car' && envManager.driving.boatMode ? (envManager.driving.boatWheels ? `Form: ${bv} (wheels)` : `Form: ${bv}`) : labels[f] || 'Form: Car';
  formPickButtons.forEach((b) => b.classList.toggle('active', b.dataset.form === f));
  const v = envManager.driving.getViewMode();
  btnDriveCam.textContent = `View: ${v === 'cockpit' ? 'Cockpit' : v === 'wide' ? 'Wide' : 'Chase'}`;
}

function setVehicleForm(nextForm) {
  if (envManager.activeEnvId !== 'driving') return;
  const f = nextForm ? envManager.driving.setForm(nextForm) : envManager.driving.cycleForm();
  syncFormUi();
  const banner = f === 'boat'
    ? 'TRANSFORMING -> EMERGENCY FIRE BOAT (FIRE: WATER CANNONS · G: WHEELS)'
    : f === 'jet'
    ? 'TRANSFORMING -> 6-DOF AERODYNAMIC JET MODE (G: GEAR · SHIFT: AFTERBURNER)'
    : f === 'mecha'
    ? 'TRANSFORMING -> BIPEDAL TRANSFORMER MECHA (SHIFT: SPRINT · SPACE: JUMP/HOVER · C: DASH)'
    : 'TRANSFORMING -> 4WD PROVING GROUNDS CAR MODE';
  showWorldToast(banner, f === 'boat' ? '#ef4444' : f === 'jet' ? '#38bdf8' : f === 'mecha' ? '#a855f7' : '#34d399');
}

function handleGlobalAction(action, payload) {
  if (action === 'toggleFullscreen') {
    toggleFullscreen();
  } else if (action === 'toggleMenu') {
    setMenuVisible(envMenuOverlay.classList.contains('hidden'));
  } else if (action === 'toggleBoat') {
    if (envManager.activeEnvId === 'driving') {
      const on = envManager.driving.toggleBoatMode();
      showWorldToast(on ? 'BOAT MODE · G for land wheels' : 'CAR MODE', '#38bdf8');
    }
  } else if (action === 'toggleSettings') {
    if (window.__sheet) window.__sheet.isOpen('settings') ? window.__sheet.close() : window.__sheet.open('settings');
  } else if (action === 'cycleCamera') {
    if (envManager.activeEnvId === 'driving') btnDriveCam.click();
  } else if (action === 'cycleVehicleModel') {
    const dw = envManager.driving;
    if (envManager.activeEnvId === 'driving' && dw.boatMode) { const n = dw.cycleBoatVariant(); if (n) showWorldToast(`BOAT -> ${n.toUpperCase()}`, '#ef4444'); syncFormUi?.(); }
    else if (envManager.activeEnvId === 'driving') cycleVehicleModel();
  } else if (action === 'cycleForm') {
    if (envManager.activeEnvId === 'driving') setVehicleForm(null);
    else if (envManager.activeEnvId === 'hero') {
      const f = envManager.hero.cycleForm();
      showWorldToast(`FORM / OMNITRIX -> ${f.toUpperCase()}`, '#22c55e');
      syncHeroSimUi();
    }
  } else if (action === 'toggleBlasterRight' || action === 'toggleBlasterR') {
    if (envManager.activeEnvId === 'driving' && (envManager.driving.boatMode || (envManager.driving.boatBlend || 0) > 0.4)) {
      if (envManager.driving.boatVariant !== 'fire') showWorldToast('WATER MONITORS ARE ON THE FIRE-RESCUE VESSEL (K)', '#94a3b8');
      else { const on = envManager.driving.toggleMonitor('R'); showWorldToast(`RIGHT WATER MONITOR ${on ? 'ON' : 'OFF'}`, on ? '#38bdf8' : '#94a3b8'); }
    } else if (envManager.activeEnvId === 'driving') {
      const on = envManager.driving.toggleBlaster('right');
      showWorldToast(on ? 'RIGHT BLASTER DEPLOYING (0.45s)' : 'RIGHT BLASTER STOWING', on ? '#38bdf8' : '#94a3b8');
    }
  } else if (action === 'toggleBlasterLeft' || action === 'toggleBlasterL') {
    if (envManager.activeEnvId === 'driving' && (envManager.driving.boatMode || (envManager.driving.boatBlend || 0) > 0.4)) {
      if (envManager.driving.boatVariant !== 'fire') showWorldToast('WATER MONITORS ARE ON THE FIRE-RESCUE VESSEL (K)', '#94a3b8');
      else { const on = envManager.driving.toggleMonitor('L'); showWorldToast(`LEFT WATER MONITOR ${on ? 'ON' : 'OFF'}`, on ? '#38bdf8' : '#94a3b8'); }
    } else if (envManager.activeEnvId === 'driving') {
      const on = envManager.driving.toggleBlaster('left');
      showWorldToast(on ? 'LEFT BLASTER DEPLOYING (0.45s)' : 'LEFT BLASTER STOWING', on ? '#38bdf8' : '#94a3b8');
    }
  } else if (action === 'toggleSwordRight' || action === 'toggleSwordR') {
    if (envManager.activeEnvId === 'driving') {
      if (envManager.driving.getForm() !== 'mecha') setVehicleForm('mecha');
      const on = envManager.driving.toggleSword('right');
      showWorldToast(on ? 'RIGHT FOREARM SWORD UNFOLDING (0.45s)' : 'RIGHT FOREARM SWORD STOWING', on ? '#a855f7' : '#94a3b8');
    }
  } else if (action === 'toggleSwordLeft' || action === 'toggleSwordL') {
    if (envManager.activeEnvId === 'driving') {
      if (envManager.driving.getForm() !== 'mecha') setVehicleForm('mecha');
      const on = envManager.driving.toggleSword('left');
      showWorldToast(on ? 'LEFT FOREARM SWORD UNFOLDING (0.45s)' : 'LEFT FOREARM SWORD STOWING', on ? '#a855f7' : '#94a3b8');
    }
  } else if (action === 'heroCycleForm') {
    const f = envManager.hero.cycleForm();
    showWorldToast(`HERO FORM -> ${f.toUpperCase()}`, '#22c55e');
    syncHeroSimUi();
  } else if (action === 'heroSkillE') {
    envManager.hero.triggerSecondarySkill();
  } else if (action === 'heroUltR') {
    envManager.hero.triggerUltimateSkill();
  } else if (action === 'heroJumpTap' || action === 'jumpTap') {
    if (envManager.activeEnvId === 'hero') envManager.hero.handleJumpTap(performance.now());
  } else if (action === 'heroDashTap') {
    pendingHeroDashTap = true;
  } else if (action === 'selectHeroIndex') {
    const h = HERO_ROSTER[payload];
    if (h) {
      envManager.hero.selectHero(h.id);
      syncHeroSimUi();
      showWorldToast(`HERO SELECTED · ${h.name.toUpperCase()}`, h.accent);
    }
  } else if (action === 'omnitrixPrev') {
    envManager.hero.rotateOmnitrixDial(-1);
    syncHeroSimUi();
  } else if (action === 'omnitrixNext') {
    envManager.hero.rotateOmnitrixDial(1);
    syncHeroSimUi();
  } else if (action === 'omnitrixToggleBank') {
    envManager.hero.setOmnitrixBank(envManager.hero.omnitrixBank === 1 ? 2 : 1);
    syncHeroSimUi();
  } else if (action === 'omnitrixMorph') {
    if (envManager.hero.heroId === 'ben10') {
      envManager.hero.selectBen10Alien(envManager.hero.dialSelectedIndex);
      syncHeroSimUi();
      showWorldToast(`OMNITRIX SLAM! -> ${envManager.hero.getActiveFormLabel().toUpperCase()}`, '#22c55e');
    }
  } else if (action === 'primaryFire') {
    if (envManager.activeEnvId === 'hero') envManager.hero.triggerPrimaryAttack();
  } else if (action === 'swordOrSkillE') {
    if (envManager.activeEnvId === 'hero') envManager.hero.triggerSecondarySkill();
    else if (envManager.activeEnvId === 'driving') envManager.driving.triggerSwordSlash();
  } else if (action === 'ultOrReassemble') {
    if (envManager.activeEnvId === 'hero') envManager.hero.triggerUltimateSkill();
    else if (envManager.activeEnvId === 'driving') envManager.driving.triggerReassembly();
  } else if (action === 'nextHero') {
    if (envManager.activeEnvId !== 'hero') setEnvironment('hero');
    const curIdx = HERO_ROSTER.findIndex((h) => h.id === envManager.hero.heroId);
    const nextH = HERO_ROSTER[(curIdx + 1) % HERO_ROSTER.length];
    envManager.hero.selectHero(nextH.id);
    syncHeroSimUi();
  } else if (action === 'nextAlien') {
    if (envManager.activeEnvId !== 'hero') setEnvironment('hero');
    envManager.hero.selectHero('ben10');
    envManager.hero.selectBen10Alien((envManager.hero.alienIndex + 1) % BEN10_ALIENS.length);
    syncHeroSimUi();
  } else if (action === 'toggleWeapons') {
    if (envManager.activeEnvId === 'driving') {
      const dep = envManager.driving.toggleWeapons();
      syncWeaponsUi(dep);
      showWorldToast(
        'ALL WEAPONS STOWED · DEPLOY WITH E / Q (BLASTERS) OR SHIFT+E / SHIFT+Q (BLADES)',
        dep ? '#38bdf8' : '#94a3b8'
      );
    }
  } else if (action === 'gearUpOrSlash') {
    if (envManager.activeEnvId === 'driving') {
      if (envManager.driving.getForm() === 'mecha') {
        if (envManager.driving.triggerSwordSlash()) syncWeaponsUi(true);
      } else if (envManager.driving.getForm() === 'car') {
        envManager.driving.shiftGear(1);
      }
    }
  } else if (action === 'gearDriveOrSlash') {
    if (envManager.activeEnvId === 'driving') {
      if (envManager.driving.getForm() === 'mecha') {
        if (envManager.driving.triggerSwordSlash()) syncWeaponsUi(true);
      } else {
        envManager.driving.setDriveMode('D');
      }
    }
  } else if (action === 'toggleLandingGear') {
    if (envManager.activeEnvId === 'driving' && envManager.driving.boatMode && envManager.driving.getForm() === 'car') {
      const down = envManager.driving.toggleBoatWheels();
      showWorldToast(down ? 'BOAT WHEELS DOWN · drive on land' : 'BOAT WHEELS UP', '#38bdf8');
    } else if (envManager.activeEnvId === 'driving' && envManager.driving.getForm() === 'jet') {
      const down = envManager.driving.toggleLandingGear();
      showWorldToast(`JET LANDING GEAR: ${down ? 'DEPLOYED (DOWN)' : 'RETRACTED (UP)'}`, down ? '#34d399' : '#38bdf8');
    }
  } else if (action === 'toggleCustoms') {
    if (envManager.activeEnvId === 'driving') {
      setCustomsVisible(!customsIsOpen());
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

function syncWeaponsUi(deployed) {
  const w = envManager.driving.weapons;
  const s = w?.slots;
  btnWeaponsToggle.textContent = deployed ? 'Arms: ON' : 'Arms: OFF';
  btnWeaponsToggle.classList.toggle('active-chip', deployed);
  btnPanelWeapons.innerHTML = 'Stow all <kbd>F</kbd>';
  if (s) {
    if (btnBlasterL) btnBlasterL.classList.toggle('active', s.leftBlaster.state === 'DEPLOYED' || s.leftBlaster.state === 'DEPLOYING');
    if (btnBlasterR) btnBlasterR.classList.toggle('active', s.rightBlaster.state === 'DEPLOYED' || s.rightBlaster.state === 'DEPLOYING');
    if (btnSwordL) btnSwordL.classList.toggle('active', s.leftSword.state === 'DEPLOYED' || s.leftSword.state === 'DEPLOYING');
    if (btnSwordR) btnSwordR.classList.toggle('active', s.rightSword.state === 'DEPLOYED' || s.rightSword.state === 'DEPLOYING');
  }
}

function initHeroRosterDom() {
  if (!heroRosterBar) return;
  heroRosterBar.innerHTML = HERO_ROSTER
    .map((h, i) => `<button type="button" class="hero-pick-btn" data-hero-id="${h.id}">${i + 1}. ${h.name}</button>`)
    .join('');
  heroRosterBar.querySelectorAll('[data-hero-id]').forEach((b) => {
    b.addEventListener('click', () => {
      envManager.hero.selectHero(b.dataset.heroId);
      syncHeroSimUi();
      b.blur();
    });
  });
}

let omniRotationDeg = 0;
function syncHeroSimUi() {
  if (!heroSimHud) return;
  const st = envManager.hero.getHeroStatus();
  heroRosterBar?.querySelectorAll('[data-hero-id]').forEach((b) => {
    b.classList.toggle('active', b.dataset.heroId === st.heroId);
  });
  heroActiveName.textContent = st.heroName;
  heroActiveForm.textContent = st.formLabel;
  heroMovesStrip.innerHTML = [
    `<span><b>LMB</b> ${st.moves.lmb || 'Attack'}</span>`,
    `<span><b>E</b> ${st.moves.e || 'Skill'}</span>`,
    `<span><b>R</b> ${st.moves.r || 'Ultimate'}</span>`,
    `<span><b>RMB</b> Zoom Aim</span>`,
  ].join('');

  const flags = [];
  if (st.handsInPockets) flags.push('HANDS IN POCKETS (KICKS ONLY)');
  if (st.isFlying) flags.push('6-DOF FLIGHT');
  if (st.isSwinging) flags.push('PENDULUM WEB-SWING');
  if (st.isWallRunning) flags.push('SKYSCRAPER WALL-RUN');
  if (st.isWallCrawling) flags.push('WALL-CRAWL');
  if (st.isIntangible) flags.push('INTANGIBLE PHASE');
  if (st.timeSlowActive) flags.push(`SPEED-FORCE TIME-SLOW (${st.timeSlowRemaining}s · 0.2×)`);
  if (st.machTier > 0) flags.push(`MACH ${st.machTier}`);
  heroSpecialFlags.textContent = flags.length ? flags.join(' · ') : `DMG DEALT: ${st.totalDamageDealt} · KOs: ${st.koCount}`;

  if (heroAimReticle) heroAimReticle.classList.toggle('zoomed', st.isAiming);

  if (st.boss) {
    heroBossName.textContent = st.boss.defeated ? `${st.boss.name} (DEFEATED)` : `${st.boss.name} · PHASE ${st.boss.phase}`;
    heroBossHpTxt.textContent = `${st.boss.hp} / ${st.boss.maxHp}`;
    heroBossHpFill.style.width = `${Math.round((st.boss.hp / st.boss.maxHp) * 100)}%`;
  }

  const showOmni = st.heroId === 'ben10';
  omnitrixDialHud.classList.toggle('hidden', !showOmni);
  if (showOmni) {
    btnOmniBank1.classList.toggle('active', st.omnitrixBank === 1);
    btnOmniBank2.classList.toggle('active', st.omnitrixBank === 2);
    if (st.dialAlien) {
      omniDialName.textContent = `#${st.dialAlien.idx + 1} ${st.dialAlien.name}`;
      omniDialMove.textContent = st.dialAlien.move;
    }
    const bankStart = st.omnitrixBank === 1 ? 0 : 10;
    const slice = BEN10_ALIENS.slice(bankStart, bankStart + 10);
    omniAlienGrid.innerHTML = slice
      .map((a) => `<button type="button" class="omni-alien-chip ${st.alienIndex === a.idx ? 'active' : ''}" data-alien-idx="${a.idx}" title="${a.name}: ${a.move}">#${a.idx + 1} ${a.name}</button>`)
      .join('');
    omniAlienGrid.querySelectorAll('[data-alien-idx]').forEach((chip) => {
      chip.addEventListener('click', () => {
        const idx = parseInt(chip.dataset.alienIdx, 10);
        envManager.hero.selectBen10Alien(idx);
        omniRotationDeg += 36;
        if (omniHourglassSvg) omniHourglassSvg.style.transform = `rotate(${omniRotationDeg}deg)`;
        syncHeroSimUi();
        chip.blur();
      });
    });
  }
}

let _lastFormKey = '';
function updateContextControlPill() {
  if (!ctxPillMode || !ctxPillKeys) return;
  if (envManager.activeEnvId === 'driving') {
    const dk = `${envManager.driving.getForm()}|${envManager.driving.boatMode}|${envManager.driving.boatWheels}|${envManager.driving.boatVariant}`;
    if (dk !== _lastFormKey) { _lastFormKey = dk; syncFormUi(); }
  }
  const envId = envManager.activeEnvId;
  if (envId === 'driving') {
    const f = envManager.driving.getForm();
    if (f === 'jet') {
      ctxPillMode.textContent = 'JET';
      ctxPillKeys.textContent = 'W/S pitch · A/D roll · Z/X rudder · ] throttle up · [ or B throttle down · Shift afterburner · G gear · Q/E wing guns · V transform';
    } else if (f === 'mecha') {
      ctxPillMode.textContent = 'MECHA';
      ctxPillKeys.textContent = 'WASD move · Shift sprint · Space jump · Q/E blasters · ⇧Q/⇧E blades · click fire · right-click slash';
    } else if (envManager.driving.boatMode) {
      ctxPillMode.textContent = 'BOAT';
      ctxPillKeys.textContent = 'W/S throttle · A/D steer · G land wheels · Q/E water monitors · K boat type · V next form';
    } else {
      ctxPillMode.textContent = 'CAR';
      ctxPillKeys.textContent = 'WASD drive · Space drift · Shift nitro · V form · K model · H repair · Q/E guns · Y grapple · I play · N map';
    }
  } else if (envId === 'workbench') {
    ctxPillMode.textContent = 'SANDBOX';
    ctxPillKeys.textContent = 'Close your fist to grab · pinch thumb + index to orbit · R reset';
  } else if (envId === 'sandwich') {
    ctxPillMode.textContent = 'SANDWICH SHOP';
    ctxPillKeys.textContent = 'Grab or click ingredients onto the board · check the recipe · serve for tips';
  } else if (envId === 'hero') {
    const st = envManager.hero.getHeroStatus();
    ctxPillMode.textContent = st.heroName.toUpperCase();
    ctxPillKeys.textContent = '1–8 heroes · WASD move · Space jump (double-tap fly) · Shift sprint · V form · click/E/R powers · right-click aim';
  }
}

function syncManualControllersFromHands() {
  if (envManager.activeEnvId === 'driving') return;
  const hands = envManager.getActiveHands();
  switchCtrl.state.left.position.copy(hands.left.root.position);
  switchCtrl.state.right.position.copy(hands.right.root.position);
  keyCtrl.state.left.position.copy(hands.left.root.position);
  keyCtrl.state.right.position.copy(hands.right.root.position);
}

function setControlMode(mode) {
  // Enforce Section 1: Driving Sim uses Joy-Con ('switch') + 'keyboard' ONLY!
  if ((envManager.activeEnvId === 'driving' || envManager.activeEnvId === 'hero') && mode === 'camera') {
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

function updateHeroPanelOffset() {
  const card = document.querySelector('.hero-status-card');
  if (!card || envManager.activeEnvId !== 'hero') return;
  const bottom = Math.round(card.getBoundingClientRect().bottom);
  if (bottom > 0) document.body.style.setProperty('--hero-hud-offset', `${bottom + 10}px`);
}
window.addEventListener('resize', updateHeroPanelOffset);

function setEnvironment(envId) {
  envManager.setEnvironment(envId);
  cameraTracker.resetFilters();

  const isDriving = envId === 'driving';
  const isWorkbench = envId === 'workbench';
  const isSandwich = envId === 'sandwich';
  const isHero = envId === 'hero';

  envButtons.forEach((btn) => {
    const selected = btn.dataset.env === envId;
    btn.classList.toggle('active', selected);
    btn.setAttribute('aria-pressed', String(selected));
  });

  // Hide Camera control option in Proving Grounds & Hero Sim (locked high-FPS physics); allow Camera in Sandbox & Sandwich Shop!
  btnCamMode.classList.toggle('hidden', isDriving || isHero);
  if ((isDriving || isHero) && activeMode === 'camera') {
    setControlMode('keyboard');
  }

  actionsWorkbench.classList.toggle('hidden', !isWorkbench);
  actionsSandwich.classList.toggle('hidden', !isSandwich);
  if (actionsHero) actionsHero.classList.toggle('hidden', !isHero);
  actionsDriving.classList.toggle('hidden', !isDriving);
  hudDrivePill.classList.toggle('hidden', !isDriving);
  drivingDistrictBox.classList.toggle('hidden', !isDriving);
  sandwichShopHud.classList.toggle('hidden', !isSandwich);
  if (shopRecipeSheet && !isSandwich) shopRecipeSheet.classList.add('hidden');
  if (heroSimHud) heroSimHud.classList.toggle('hidden', !isHero);
  switchMapWorkbench.classList.toggle('hidden', isDriving || isHero);
  switchMapDriving.classList.toggle('hidden', !isDriving);
  keyMapWorkbench.classList.toggle('hidden', isDriving || isHero);
  keyMapDriving.classList.toggle('hidden', !isDriving);
  if (keyMapHero) keyMapHero.classList.toggle('hidden', !isHero);
  document.body.dataset.env = envId;
  if (isHero) requestAnimationFrame(updateHeroPanelOffset);

  hudViewHint.textContent = isDriving
    ? 'Tab 1: Unrestricted World · V: Transform · Q/E: L/R Blasters · Shift+Q/E: Swords · F11: Fullscreen'
    : isHero
    ? 'Tab 4: Hero Sim · 8 Heroes & 20 Ben 10 Aliens · RMB Over-Shoulder Aim + Auto Lock-On · V: Form'
    : isSandwich
    ? 'Tab 3: Sandwich Shop · Check Lit 3D Recipe Board · Serve Customers for Cash + Tips'
    : 'Tab 2: Pure 5-Finger Hand Sandbox · Strict <0.035m Thumb+Index Orbit · ESC: Menu';

  camEnvTip.textContent = isSandwich
    ? 'Grab ingredients with 5-finger hands (or click directly on counter/buttons) and stack them onto the center maple board!'
    : 'Move hands & all 5 fingers naturally in open space. Strict Thumb+Index (<0.035m, 3 extended) pinch to orbit!';

  if (!isDriving) {
    setCustomsVisible(false);
    chaseSpeedoHud.classList.add('hidden');
    jetFlightHud.classList.add('hidden');
    bossHud.classList.add('hidden');
    if (isSandwich) {
      lastSandwichSig = '';
      updateSandwichShopHud();
    } else if (isHero) {
      syncHeroSimUi();
    }
  } else {
    syncFormUi();
    syncWeaponsUi(envManager.driving.weapons.deployed);
  }

  updateContextControlPill();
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

// Top actions — Tab 2 (Hand Sandbox) & Tab 3 (Dedicated Sandwich Shop)
btnGotoSandwich.addEventListener('click', () => {
  setEnvironment('sandwich');
  btnGotoSandwich.blur();
});
btnShopResetBoard.addEventListener('click', () => {
  envManager.sandwich.resetBoardIngredients();
  lastSandwichSig = '';
  updateSandwichShopHud();
  btnShopResetBoard.blur();
});
btnShopRecenter.addEventListener('click', () => {
  envManager.sandwich.recenterCamera();
  btnShopRecenter.blur();
});
btnResetCube.addEventListener('click', () => { envManager.workbench.resetCubes(); btnResetCube.blur(); });
btnAddCube.addEventListener('click', () => { envManager.workbench.spawnExtraCube(); btnAddCube.blur(); });
btnRecenterView.addEventListener('click', () => {
  envManager.workbench.focusStation('table');
  btnRecenterView.blur();
});

btnWeaponsToggle.addEventListener('click', () => {
  handleGlobalAction('toggleWeapons');
  btnWeaponsToggle.blur();
});
btnPanelWeapons.addEventListener('click', () => {
  handleGlobalAction('toggleWeapons');
  btnPanelWeapons.blur();
});
btnPanelSlash.addEventListener('click', () => {
  if (envManager.driving.getForm() !== 'mecha') setVehicleForm('mecha');
  const swung = envManager.driving.triggerSwordSlash();
  if (!swung) showWorldToast('FOREARM SWORD UNFOLDING (0.45s) · SLASH READY ONCE DEPLOYED!', '#a855f7');
  syncWeaponsUi(envManager.driving.weapons.deployed);
  btnPanelSlash.blur();
});

// Dual-Arm Weapon Buttons, Fullscreen, Recipe Sheet, Hero Sim, Omnitrix, Mobile Touch & Wireless Phone Controller
btnBlasterL?.addEventListener('click', () => { handleGlobalAction('toggleBlasterLeft'); btnBlasterL.blur(); });
btnBlasterR?.addEventListener('click', () => { handleGlobalAction('toggleBlasterRight'); btnBlasterR.blur(); });
btnSwordL?.addEventListener('click', () => { handleGlobalAction('toggleSwordLeft'); btnSwordL.blur(); });
btnSwordR?.addEventListener('click', () => { handleGlobalAction('toggleSwordRight'); btnSwordR.blur(); });
btnFullscreen?.addEventListener('click', () => { toggleFullscreen(); btnFullscreen.blur(); });

btnShopRecipes?.addEventListener('click', () => {
  shopRecipeSheet?.classList.toggle('hidden');
  btnShopRecipes.blur();
});
btnCloseRecipes?.addEventListener('click', () => shopRecipeSheet?.classList.add('hidden'));

initHeroRosterDom();
btnHeroForm?.addEventListener('click', () => { handleGlobalAction('heroCycleForm'); btnHeroForm.blur(); });
btnHeroBossReset?.addEventListener('click', () => {
  const b = envManager.hero.respawnBoss(true);
  syncHeroSimUi();
  showWorldToast(`${b.name} RESPAWNED!`, '#a855f7');
  btnHeroBossReset.blur();
});
btnOmniBank1?.addEventListener('click', () => { envManager.hero.setOmnitrixBank(1); syncHeroSimUi(); });
btnOmniBank2?.addEventListener('click', () => { envManager.hero.setOmnitrixBank(2); syncHeroSimUi(); });
btnOmniPrev?.addEventListener('click', () => {
  omniRotationDeg -= 36;
  if (omniHourglassSvg) omniHourglassSvg.style.transform = `rotate(${omniRotationDeg}deg)`;
  envManager.hero.rotateOmnitrixDial(-1);
  syncHeroSimUi();
});
btnOmniNext?.addEventListener('click', () => {
  omniRotationDeg += 36;
  if (omniHourglassSvg) omniHourglassSvg.style.transform = `rotate(${omniRotationDeg}deg)`;
  envManager.hero.rotateOmnitrixDial(1);
  syncHeroSimUi();
});
omniWatchCore?.addEventListener('click', () => handleGlobalAction('omnitrixMorph'));
btnOmniSlam?.addEventListener('click', () => { handleGlobalAction('omnitrixMorph'); btnOmniSlam.blur(); });

// Wireless Phone Controller Bridge (PeerJS WebRTC + BroadcastChannel + QR Code)
const phoneBridge = new PhoneControllerBridge({
  onAction: (act, payload) => handleGlobalAction(act, payload),
  onStatusChange: (info) => {
    if (phoneRoomCodeEl) phoneRoomCodeEl.textContent = info.roomCode;
    if (phoneDirectLink) {
      phoneDirectLink.href = info.url;
      phoneDirectLink.textContent = `/controller.html?room=${info.roomCode}`;
    }
    if (phoneConnPill) {
      phoneConnPill.textContent = info.connected
        ? `CONNECTED · PHONE PAD ACTIVE (${info.transport.toUpperCase()})`
        : `Waiting for Phone on Room ${info.roomCode}...`;
      phoneConnPill.dataset.state = info.connected ? 'active' : 'idle';
    }
    if (btnPhoneCtrl) btnPhoneCtrl.classList.toggle('active-chip', info.connected);
  },
});

function refreshPhoneModal() {
  if (phoneRoomCodeEl) phoneRoomCodeEl.textContent = phoneBridge.roomCode;
  if (phoneDirectLink) {
    phoneDirectLink.href = phoneBridge.getControllerUrl();
    phoneDirectLink.textContent = `/controller.html?room=${phoneBridge.roomCode}`;
  }
  phoneBridge.renderQRCode(phoneQrCanvas);
}
btnPhoneCtrl?.addEventListener('click', () => {
  phoneModal?.classList.toggle('hidden');
  if (!phoneModal?.classList.contains('hidden')) { phoneBridge.ensureOnline(); refreshPhoneModal(); }
  btnPhoneCtrl.blur();
});
btnPhoneClose?.addEventListener('click', () => phoneModal?.classList.add('hidden'));
btnPhoneNewRoom?.addEventListener('click', () => {
  phoneBridge.regenerateRoom();
  refreshPhoneModal();
});

// Responsive Mobile Multi-Touch HUD Setup
function setMobileHudEnabled(on) {
  mobileTouchState.enabled = Boolean(on);
  mobileTouchHud?.classList.toggle('hidden', !mobileTouchState.enabled);
  btnMobileHudToggle?.classList.toggle('active-chip', mobileTouchState.enabled);
  if (mobileTouchState.enabled) {
  }
}
setMobileHudEnabled(mobileTouchState.enabled);
btnMobileHudToggle?.addEventListener('click', () => {
  setMobileHudEnabled(!mobileTouchState.enabled);
  btnMobileHudToggle.blur();
});

if (mobStickBase) {
  let mobPtr = null;
  const moveStick = (cx, cy) => {
    const r = mobStickBase.getBoundingClientRect();
    const ox = r.left + r.width * 0.5;
    const oy = r.top + r.height * 0.5;
    const maxR = r.width * 0.36;
    let dx = cx - ox;
    let dy = cy - oy;
    const d = Math.hypot(dx, dy);
    if (d > maxR) { dx = (dx / d) * maxR; dy = (dy / d) * maxR; }
    mobileTouchState.stickX = dx / maxR;
    mobileTouchState.stickY = -dy / maxR;
    if (mobStickKnob) mobStickKnob.style.transform = `translate(${dx}px, ${dy}px)`;
  };
  const endStick = () => {
    mobPtr = null;
    mobileTouchState.stickX = 0;
    mobileTouchState.stickY = 0;
    if (mobStickKnob) mobStickKnob.style.transform = 'translate(0px,0px)';
  };
  mobStickBase.addEventListener('pointerdown', (e) => { mobPtr = e.pointerId; mobStickBase.setPointerCapture(e.pointerId); moveStick(e.clientX, e.clientY); });
  mobStickBase.addEventListener('pointermove', (e) => { if (e.pointerId === mobPtr) moveStick(e.clientX, e.clientY); });
  mobStickBase.addEventListener('pointerup', (e) => { if (e.pointerId === mobPtr) endStick(); });
  mobStickBase.addEventListener('pointercancel', endStick);
}
const bindMobHold = (id, fn) => {
  const el = document.getElementById(id);
  if (!el) return;
  el.addEventListener('pointerdown', (e) => { e.preventDefault(); fn(true); });
  el.addEventListener('pointerup', (e) => { e.preventDefault(); fn(false); });
  el.addEventListener('pointerleave', () => fn(false));
  el.addEventListener('pointercancel', () => fn(false));
};
bindMobHold('mob-pedal-gas', (v) => {
  mobileTouchState.gas = v ? 1 : 0;
  if (v && envManager.activeEnvId === 'hero') envManager.hero.handleJumpTap(performance.now());
});
bindMobHold('mob-pedal-brake', (v) => { mobileTouchState.brake = v ? 1 : 0; });
for (const [id, k] of [['mob-btn-nos', 'nos'], ['mob-btn-drift', 'drift']]) bindMobHold(id, (v) => { mobileTouchState[k] = v; });
bindMobHold('mob-btn-hook', (v) => { mobileTouchState.reel = v; if (v) envManager.driving.od?.grapple.press(); });
// Tilt steering: hold the phone like a wheel. iPhones ask for permission the first time.
let tiltZero = null;
function onTilt(e) {
  if (!mobileTouchState.tilt || e.beta === null) return;
  const a = (screen.orientation?.angle ?? window.orientation ?? 0), raw = a === 90 ? e.beta : a === 270 || a === -90 ? -e.beta : e.gamma;
  if (tiltZero === null) tiltZero = raw;
  const t = Math.max(-1, Math.min(1, (raw - tiltZero) / 28));
  mobileTouchState.stickX = Math.abs(t) < 0.06 ? 0 : t;
}
document.getElementById('mob-btn-tilt')?.addEventListener('click', async (e) => {
  const b = e.currentTarget;
  if (!mobileTouchState.tilt) {
    try { if (window.DeviceOrientationEvent?.requestPermission && await DeviceOrientationEvent.requestPermission() !== 'granted') { showWorldToast('MOTION ACCESS WAS NOT ALLOWED', '#f87171'); return; } } catch (err) { return; }
    window.addEventListener('deviceorientation', onTilt);
  } else { window.removeEventListener('deviceorientation', onTilt); mobileTouchState.stickX = 0; }
  mobileTouchState.tilt = !mobileTouchState.tilt; tiltZero = null; b.classList.toggle('on', mobileTouchState.tilt);
});
bindMobHold('mob-btn-fire', (v) => {
  mobileTouchState.fire = v;
  if (v && envManager.activeEnvId === 'hero') envManager.hero.triggerPrimaryAttack();
});
document.querySelectorAll('[data-mob-act]').forEach((b) => {
  b.addEventListener('pointerdown', (e) => {
    e.preventDefault();
    const a = b.dataset.mobAct;
    if (a === 'cycleForm') handleGlobalAction('cycleForm');
    if (a === 'view') handleGlobalAction('cycleCamera');
    if (a === 'flip') handleGlobalAction(envManager.driving.physics.isFlipped ? 'flipCar' : 'reassembleCar');
    if (a === 'model') handleGlobalAction('cycleVehicleModel');
    if (a === 'map') envManager.driving.od?.map.toggle();
    if (a === 'blasterL') handleGlobalAction('toggleBlasterLeft');
    if (a === 'blasterR') handleGlobalAction('toggleBlasterRight');
    if (a === 'slashOrSkill') handleGlobalAction('swordOrSkillE');
  });
});
btnAuditWorld.addEventListener('click', async () => {
  btnAuditWorld.textContent = 'Auditing...';
  const rep = await runThreePassVerification(window.__simApp);
  btnAuditWorld.textContent = rep.allPassed ? '3-Pass: PASS' : '3-Pass: CHECK';
  let outEl = document.getElementById('audit-report-dom');
  if (!outEl) {
    outEl = document.createElement('pre');
    outEl.id = 'audit-report-dom';
    outEl.style.cssText = 'margin:6px 0 0;padding:6px;background:#020617;border:1px solid #38bdf8;border-radius:8px;font:600 9.5px monospace;color:#a7f3d0;white-space:pre-wrap;max-height:160px;overflow:auto;';
    drivingDistrictBox.appendChild(outEl);
  }
  outEl.textContent = JSON.stringify(rep, null, 2);
  showWorldToast(
    rep.allPassed
      ? `3-PASS VERIFICATION SUITE: 100% PASSED (${rep.pass1.traversalSamples} SAMPLES · PITCH ${rep.pass1.jetTurnPitchDeg}°)`
      : '3-PASS SUITE COMPLETED — SEE PANEL DETAILS',
    rep.allPassed ? '#34d399' : '#ef4444'
  );
  btnAuditWorld.blur();
});
btnBossRematch.addEventListener('click', () => {
  const tier = envManager.driving.rematchBoss();
  showWorldToast(`OMEGA-TITAN MK-IV RESPAWNED · DIFFICULTY TIER ${tier}!`, '#ef4444');
  btnBossRematch.blur();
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
  setCustomsVisible(!customsIsOpen());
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
for (const [k, id] of TOP_SPEED_KEYS) document.getElementById('cust-ts-' + id)?.addEventListener('input', (e) => applyCustomsUpdate({ [k]: parseFloat(e.target.value) }));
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
// Time of day (Day / Golden Hour / Neon Night), remembered between visits.
function setTimeOfDay(mode) {
  applyTimeOfDay(envManager.driving, mode);
  document.querySelectorAll('.tod-chip').forEach((b) => b.classList.toggle('active', b.dataset.tod === mode));
  btnHeadlights.textContent = `Lights: ${envManager.driving.headlightMode.toUpperCase()}`;
  try { localStorage.setItem('vrhs.tod', mode); } catch (e) { /* storage off */ }
}
document.querySelectorAll('.tod-chip').forEach((b) => b.addEventListener('click', () => { setTimeOfDay(b.dataset.tod); b.blur(); }));
try { const saved = localStorage.getItem('vrhs.tod'); if (saved && saved !== 'golden') setTimeout(() => setTimeOfDay(saved), 0); } catch (e) { /* storage off */ }

btnHeadlights.addEventListener('click', () => {
  const m = envManager.driving.toggleHeadlights();
  btnHeadlights.textContent = `Lights: ${m.toUpperCase()}`;
  btnHeadlights.blur();
});
btnServeSandwich.addEventListener('click', () => {
  const res = envManager.sandwich.serveCurrentOrder();
  lastSandwichSig = '';
  updateSandwichShopHud();
  if (res) {
    showWorldToast(
      `SERVED ${res.customer.toUpperCase()} (${res.accuracy}% ACC) · +$${res.earnedCash} CASH + $${res.earnedTip} TIP!`,
      res.accuracy >= 75 ? '#34d399' : '#fbbf24'
    );
  } else {
    showWorldToast('STACK INGREDIENTS ON BOARD BEFORE SERVING!', '#f59e0b');
  }
  btnServeSandwich.blur();
});
btnResetSandwich.addEventListener('click', () => {
  envManager.sandwich.resetBoardIngredients();
  lastSandwichSig = '';
  updateSandwichShopHud();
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
chkPinchOrbit.addEventListener('change', () => {
  envManager.workbench.pinchOrbitEnabled = chkPinchOrbit.checked;
  envManager.sandwich.pinchOrbitEnabled = chkPinchOrbit.checked;
});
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

// Initial setup (Tab 1 Proving Grounds & Boss Arena active cleanly behind Launch Overlay!)
setEnvironment('driving');
setControlMode('keyboard');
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
  envManager.tuneResolution?.(dt);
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

  if (activeMode === 'camera' && envId !== 'driving') {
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

  // Merge Mobile On-Screen Touch & Wireless Phone Controller inputs seamlessly with Keyboard / Switch!
  const ph = phoneBridge.isActiveInput() ? phoneBridge.state : null;
  const mob = mobileTouchState.enabled ? mobileTouchState : null;
  if (ph || mob) {
    const addSteer = (ph ? ph.steer : 0) + (mob ? mob.stickX : 0);
    if (Math.abs(addSteer) > 0.04) {
      driveInputs.keyboardSteer = Math.max(-1, Math.min(1, (driveInputs.keyboardSteer || 0) + addSteer));
    }
    driveInputs.throttle = Math.max(driveInputs.throttle || 0, ph ? ph.throttle : 0, mob ? mob.gas : 0);
    driveInputs.brake = Math.max(driveInputs.brake || 0, ph ? ph.brake : 0, mob ? mob.brake : 0);
    driveInputs.boostShift = Boolean(driveInputs.boostShift || (ph && ph.boost) || (mob && mob.nos));
    driveInputs.handbrake = Boolean(driveInputs.handbrake || (ph && ph.jumpHeld) || (mob && mob.drift));
    if (mob && envId === 'driving') {
      const f = envManager.driving.getForm();
      // Jet: the stick flies it (pull down to climb), the pedals are throttle up / down. Mecha: push the stick to walk.
      if (f === 'jet') { if (Math.abs(mob.stickX) > 0.08) driveInputs.rawStick = mob.stickX; driveInputs.rawStickY = -mob.stickY; driveInputs.jetThrottleDelta = (driveInputs.jetThrottleDelta || 0) + mob.gas - mob.brake; driveInputs.throttle = driveInputs.brake = 0; }
      else if (f === 'mecha') { driveInputs.throttle = Math.max(driveInputs.throttle, mob.stickY); driveInputs.brake = Math.max(driveInputs.brake, -mob.stickY); }
    }
    driveInputs.fireWeapon = Boolean(driveInputs.fireWeapon || (ph && ph.fireHeld) || (mob && mob.fire));
  }

  updateContextControlPill();

  // Step active environment (Tab 1: Driving/Boss, Tab 2: Hand Sandbox, Tab 3: Sandwich Shop, Tab 4: Hero Sim)
  if (envId === 'hero') {
    const kh = keyCtrl.getHeroInputs();
    const heroIn = {
      forward: Math.max(kh.forward, ph ? Math.max(0, ph.stickY, ph.throttle) : 0, mob ? Math.max(0, mob.stickY) : 0),
      backward: Math.max(kh.backward, ph ? Math.max(0, -ph.stickY, ph.brake) : 0, mob ? Math.max(0, -mob.stickY, mob.brake) : 0),
      left: Math.max(kh.left, ph ? Math.max(0, -ph.steer) : 0, mob ? Math.max(0, -mob.stickX) : 0),
      right: Math.max(kh.right, ph ? Math.max(0, ph.steer) : 0, mob ? Math.max(0, mob.stickX) : 0),
      sprint: Boolean(kh.sprint || (ph && ph.boost)),
      jumpHeld: Boolean(kh.jumpHeld || (ph && ph.jumpHeld) || (mob && mob.gas > 0)),
      dashTap: pendingHeroDashTap,
    };
    pendingHeroDashTap = false;
    envManager.hero.step(dt, heroIn);
    syncHeroSimUi();
    hudLeftState.textContent = `HERO: ${envManager.hero.heroId.toUpperCase()}`;
    hudRightState.textContent = envManager.hero.getActiveFormLabel().toUpperCase();
  } else if (envId === 'workbench' || envId === 'sandwich') {
    const worldObj = envId === 'sandwich' ? envManager.sandwich : envManager.workbench;
    const smoothRate = activeMode === 'camera' ? 16 : 22;
    leftHand.setTarget(handTargets.left);
    rightHand.setTarget(handTargets.right);
    leftHand.update(dt, smoothRate);
    rightHand.update(dt, smoothRate);

    const leftRes = worldObj.syncHandInteraction('left', leftHand, dt);
    const rightRes = worldObj.syncHandInteraction('right', rightHand, dt);

    // Thumb+Index ONLY Pinch-to-Orbit Camera when open-air pinching!
    if (trackedCam && cameraTracker.running) {
      worldObj.updatePinchOrbit(trackedCam, Boolean(leftRes.grabbedCube), Boolean(rightRes.grabbedCube));
    }

    const hoveredIds = new Set();
    if (leftRes.hoveredCube) hoveredIds.add(leftRes.hoveredCube.id);
    if (rightRes.hoveredCube) hoveredIds.add(rightRes.hoveredCube.id);

    worldObj.step(dt, hoveredIds);
    if (envId === 'sandwich') updateSandwichShopHud();

    hudLeftState.textContent = formatHandState('LEFT HAND', leftRes.state, (leftRes.grabbedCube?.label || leftRes.grabbedCube?.id)?.toUpperCase());
    hudLeftState.dataset.state = leftRes.state;
    hudRightState.textContent = formatHandState('RIGHT HAND', rightRes.state, (rightRes.grabbedCube?.label || rightRes.grabbedCube?.id)?.toUpperCase());
    hudRightState.dataset.state = rightRes.state;
  } else {
    const driveRes = envManager.driving.stepDriving(dt, leftHand, rightHand, driveInputs);

    btnFlipCar.classList.toggle('active-chip', driveRes.isFlipped);
    partsStatusBadge.textContent = driveRes.partsStatus;
    if (driveRes.weapons) {
      const w = driveRes.weapons;
      syncWeaponsUi(w.deployed);
      const lb = (w.leftBlasterState || 'STO').slice(0, 3);
      const rb = (w.rightBlasterState || 'STO').slice(0, 3);
      const ls = (w.leftSwordState || 'STO').slice(0, 3);
      const rs = (w.rightSwordState || 'STO').slice(0, 3);
      weaponsStatusBadge.textContent = `G(L:${lb}/R:${rb}) S(L:${ls}/R:${rs}) · ${w.heatPct}%`;
    }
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
    updateBossHud(driveRes);

    // Instant World Event Popups (Boss Victory/Armor Break, Shockwave, Boost Pads, Stunt Rings, Bowling Pins, Mega-Jump, Speed-Trap, Speedway Lap)
    if (driveRes.bossHit?.defeatedNow) {
      const tt = envManager.driving.boss?.tagTeam;
      showWorldToast(tt ? `VICTORY · TAG-TEAM ${tt.forms.map((f) => f.toUpperCase()).join(' + ')} · +${5000 * driveRes.boss.tier + tt.bonus} PTS` : `OMEGA-TITAN MK-IV CORE OVERLOAD! VICTORY · +${5000 * driveRes.boss.tier} PTS`, tt ? '#facc15' : '#34d399');
    } else if (driveRes.bossHit?.armorBroken) {
      showWorldToast(`BOSS ARMOR DESTROYED · ${String(driveRes.bossHit.partId).replace(/([a-z])([A-Z])/g, '$1 $2').toUpperCase()} · WEAK POINT EXPOSED`, '#f97316');
    } else if (driveRes.shockwaveEvent) {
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
envManager.driving.keys = keyCtrl.activeKeys;
envManager.driving.mob = mobileTouchState;
window.__simApp = { applyVehicleModel, envManager, keyCtrl, switchCtrl, phoneBridge, applyCustomsUpdate, setEnvironment, setControlMode, setVehicleForm, toggleFullscreen, runThreePassVerification };

// === Bottom sheet (game-style): one dock at the bottom; Settings and Customs slide up as tabs ===
(function buildBottomSheet() {
  const panel = document.querySelector('.control-panel');
  if (!panel || !customsDrawer) return;
  const dock = document.createElement('nav');
  dock.id = 'bottom-dock';
  dock.innerHTML = '<button data-tab="settings"><span class="ico">⚙</span>Settings</button><button data-tab="customs"><span class="ico">🎨</span>Customs</button>';
  const sheet = document.createElement('section');
  sheet.id = 'bottom-sheet';
  sheet.innerHTML = '<div class="sheet-grip"></div><header class="sheet-tabs"><button data-tab="settings">Settings</button><button data-tab="customs">Customs</button><button class="sheet-close" title="Close">×</button></header><div class="sheet-body"><div class="sheet-pane" data-pane="settings"></div><div class="sheet-pane" data-pane="customs"></div></div>';
  document.body.append(sheet, dock);
  sheet.querySelector('[data-pane="settings"]').appendChild(panel);
  sheet.querySelector('[data-pane="customs"]').appendChild(customsDrawer);
  customsDrawer.classList.remove('hidden');
  let current = null;
  const show = (tab) => {
    current = tab;
    sheet.classList.toggle('open', !!tab);
    document.body.classList.toggle('sheet-open', !!tab);
    for (const b of sheet.querySelectorAll('[data-tab]')) b.classList.toggle('active', b.dataset.tab === tab);
    for (const b of dock.querySelectorAll('[data-tab]')) b.classList.toggle('active', b.dataset.tab === tab);
    for (const p of sheet.querySelectorAll('.sheet-pane')) p.classList.toggle('active', p.dataset.pane === tab);
    btnCustoms.classList.toggle('active-chip', tab === 'customs');
    if (!tab && document.activeElement && document.activeElement !== document.body) document.activeElement.blur();
  };
  window.__sheet = { open: (t) => show(t), close: () => show(null), isOpen: (t) => current === t };
  const toggle = (t) => show(current === t ? null : t);
  dock.addEventListener('click', (e) => { const b = e.target.closest('[data-tab]'); if (b) { toggle(b.dataset.tab); b.blur(); } });
  sheet.addEventListener('click', (e) => {
    if (e.target.closest('.sheet-close')) { show(null); return; }
    const b = e.target.closest('.sheet-tabs [data-tab]'); if (b) show(b.dataset.tab);
  });
  // Drag the grip down to close.
  let y0 = null;
  sheet.querySelector('.sheet-grip').addEventListener('pointerdown', (e) => { y0 = e.clientY; });
  window.addEventListener('pointerup', (e) => { if (y0 !== null && e.clientY - y0 > 40) show(null); y0 = null; });
  // The old in-panel collapse button now closes the sheet.
  document.querySelector('.control-panel .panel-collapse, #btn-panel-collapse')?.addEventListener('click', () => show(null));
})();

requestAnimationFrame(tick);
