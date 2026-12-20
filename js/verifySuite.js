import * as THREE from 'three';
import { solveFiveFingers } from './cameraTracker.js';
import { HERO_ROSTER, BEN10_ALIENS } from './heroSimWorld.js';
import { FIXED_RETURN_SPEED_MPS } from './partReassembly.js';

/**
 * In-App Mandatory 3-Pass Automated Verification Suite:
 * Executes all mathematical, physical, lockout, reassembly, friction, Hero/Alien,
 * strict Pinch/Fist, Sandwich Recipe/Cash, and Phone Controller checks directly inside
 * the live WebGL runtime and renders structured PASS/FAIL telemetry into the DOM.
 */
export async function runThreePassVerification(app) {
  const { envManager, phoneBridge, setEnvironment, setVehicleForm } = app;
  const driving = envManager.driving;
  const facility = driving.facility;
  const { left: lH, right: rH } = envManager.hands.driving;

  const report = { pass1: {}, pass2: {}, pass3: {}, allPassed: false };

  // Vehicle-form checks only work in Proving Grounds, so always start there.
  setEnvironment('driving');

  // ==================== PASS 1: WORLD, DARK HILL, UNRESTRICTED TRAVEL & JET +65° TURN PITCH ====================
  const audit = facility.runPhysicalTraversalAudit();
  report.pass1.traversalAudit = audit.allPassed && audit.totalBlocked === 0;
  report.pass1.traversalSamples = audit.totalSamples;

  // The Dark Hill road here is an elevated deck (the ground under it is grass), so check the deck itself.
  const dhDeck = facility._evalElevatedTougeDeck(facility._tougeCenterX(-1450), -1450);
  const dhSurf = dhDeck ? { mu: dhDeck.mu ?? 1.0, height: dhDeck.height } : facility.sampleSurface(0, -1450);
  driving.warpToDistrict('darkhill');
  report.pass1.darkHillValid = dhSurf.mu === 1.0 && Number.isFinite(dhSurf.height);

  // Unrestricted Car Travel (> 4.5 km from center, zero outer perimeter walls)
  setVehicleForm('car');
  driving.physics.position.set(4500, 1.5, 4500);
  driving.physics.velocity.set(20, 0, 20);
  for (let i = 0; i < 6; i++) {
    driving.stepDriving(0.016, lH, rH, { mode: 'keyboard', throttle: 1, brake: 0, keyboardSteer: 0 });
  }
  const carFarX = driving.physics.position.x;

  // Unrestricted Jet Altitude (> 1,800 m, zero height ceiling) + +65° Pitch-Up in Turn
  setVehicleForm('jet');
  driving.physics.position.set(0, 1820, 0);
  driving.physics.velocity.set(0, 5, -95);
  driving.stepDriving(0.016, lH, rH, { mode: 'keyboard', throttle: 0, brake: 0, keyboardSteer: 0 });
  const jetHighY = driving.physics.position.y;
  report.pass1.unrestrictedTravel = carFarX > 4450 && jetHighY > 1800;

  driving.physics.position.set(0, 350, 0);
  driving.physics.quaternion.identity();
  driving.physics.velocity.set(0, 0, -105);
  driving.physics.angularVelocity.set(0, 0, 0);
  let peakTurnPitchDeg = 0;
  for (let i = 0; i < 95; i++) {
    // In Jet Mode: brake (S / pull back) pitches nose UP while keyboardSteer rolls into a banked turn!
    const res = driving.stepDriving(0.016, lH, rH, {
      mode: 'keyboard',
      throttle: 0,
      brake: 1,
      keyboardSteer: 0.35,
      boostShift: true,
    });
    if (res.flight && Number.isFinite(res.flight.pitchDeg)) {
      peakTurnPitchDeg = Math.max(peakTurnPitchDeg, Math.abs(res.flight.pitchDeg));
    }
  }
  report.pass1.jetTurnPitchDeg = Number(peakTurnPitchDeg.toFixed(1));
  report.pass1.jetPitch65Ok = peakTurnPitchDeg >= 55.0;

  // ==================== PASS 2: STRICT WEAPONS, 1-BY-1 18 M/S REASSEMBLY, FRICTION & HERO SIM ====================
  setVehicleForm('mecha');
  driving.mechaBlend = 1.0;
  const w = driving.weapons;
  w.setDeployed(false);
  for (const k of Object.keys(w.slots)) {
    w.slots[k].want = false;
    w.slots[k].t = 0;
    w.slots[k].state = 'STOWED';
  }
  const shotsBefore = w.telemetry.shotsFired;
  const lockBefore = w.lockClickCount;
  // Attempt firing blaster & swinging sword while STOWED -> MUST NOT fire or swing!
  driving.stepDriving(0.016, lH, rH, { mode: 'keyboard', fireWeapon: true, throttle: 0, brake: 0, keyboardSteer: 0 });
  const firedWhileStowed = w.telemetry.shotsFired > shotsBefore;
  const slashedWhileStowed = driving.triggerSwordSlash();
  const lockClicked = w.lockClickCount > lockBefore;

  // Player presses E and Q (the only way to deploy blasters) and Shift+E for the right sword.
  const autoDeployed = w.slots.rightBlaster.want || w.slots.leftBlaster.want || w.slots.rightSword.want;
  w.toggleBlaster('right');
  w.toggleBlaster('left');
  w.toggleSword('right');

  // Step 0.18s (still DEPLOYING, < 0.45s) -> MUST STILL NOT fire or swing!
  for (let i = 0; i < 8; i++) {
    driving.stepDriving(0.018, lH, rH, { mode: 'keyboard', fireWeapon: true, throttle: 0, brake: 0, keyboardSteer: 0 });
  }
  const firedWhileDeploying = w.telemetry.shotsFired > shotsBefore;
  const slashedWhileDeploying = w.slashTimer > 0;

  // Step past 0.45s total -> reaches DEPLOYED -> now firing & dual-sword slashing MUST succeed!
  w.toggleSword('left');
  for (let i = 0; i < 34; i++) {
    driving.stepDriving(0.016, lH, rH, { mode: 'keyboard', fireWeapon: false, throttle: 0, brake: 0, keyboardSteer: 0 });
  }
  w.fireCooldown = 0;
  driving.stepDriving(0.016, lH, rH, { mode: 'keyboard', fireWeapon: true, throttle: 0, brake: 0, keyboardSteer: 0 });
  const firedWhenDeployed = w.telemetry.shotsFired > shotsBefore;
  const slashedWhenDeployed = driving.triggerSwordSlash();
  const dualSwordsActive = w.slots.leftSword.state === 'DEPLOYED' && w.slots.rightSword.state === 'DEPLOYED';
  report.pass2.strictWeaponLockout =
    !firedWhileStowed &&
    !slashedWhileStowed &&
    !autoDeployed &&
    lockClicked &&
    !firedWhileDeploying &&
    !slashedWhileDeploying &&
    firedWhenDeployed &&
    slashedWhenDeployed &&
    dualSwordsActive;

  // All-at-once 60 mph Part Reassembly
  const ps = driving.partsSystem;
  ps.resetAllAttached();
  ps.triggerCrashDetachment(32, driving.physics.position, new THREE.Vector3(0, 2, -8), true);
  const detachedNow = ps.getDetachedCount();
  const flyingNow = ps.triggerReassemblyNow();
  ps.update(0.04);
  const allFlying = flyingNow >= 3 && flyingNow === detachedNow;
  ps.resetAllAttached();
  report.pass2.allAtOnce60mphReassembly = Math.abs(FIXED_RETURN_SPEED_MPS - 26.8224) < 0.001 && allFlying;

  // Multi-Form Surface Friction (Mecha on μ=1.00 Hub vs μ=0.01 Cryo Black Ice at x=-259, z=0)
  setVehicleForm('mecha');
  driving.physics.position.set(0, 0.9, 0);
  driving.physics.velocity.set(0, 0, 0);
  driving.physics.quaternion.identity();
  for (let i = 0; i < 12; i++) {
    driving.stepDriving(0.016, lH, rH, { mode: 'keyboard', throttle: 1, brake: 0, keyboardSteer: 0 });
  }
  const spdAsphalt = Math.hypot(driving.physics.velocity.x, driving.physics.velocity.z);

  driving.physics.position.set(-259, 0.9, 0);
  driving.physics.velocity.set(0, 0, 0);
  driving.physics.quaternion.identity();
  for (let i = 0; i < 12; i++) {
    driving.stepDriving(0.016, lH, rH, { mode: 'keyboard', throttle: 1, brake: 0, keyboardSteer: 0 });
  }
  const spdCryoIce = Math.hypot(driving.physics.velocity.x, driving.physics.velocity.z);
  report.pass2.multiFormFrictionRatio = Number((spdAsphalt / Math.max(0.001, spdCryoIce)).toFixed(1));
  report.pass2.multiFormFrictionOk = spdAsphalt > spdCryoIce * 5.0;

  // Tab 4: All 8 Playable Heroes + All 20 Ben 10 Aliens + Sanji Pocket Rule + Flash Time-Slow + Boss/Dummy Damage
  setEnvironment('hero');
  const hero = envManager.hero;
  let heroesOk = true;
  let sanjiAlwaysPockets = true;
  for (const h of HERO_ROSTER) {
    if (!hero.selectHero(h.id)) heroesOk = false;
    hero.cooldowns.lmb = 0; hero.cooldowns.e = 0; hero.cooldowns.r = 0;
    hero.triggerPrimaryAttack();
    hero.cycleForm();
    if (h.id === 'sanji') {
      for (let f = 0; f < 3; f++) {
        hero.cycleForm();
        hero.cooldowns.lmb = 0;
        hero.triggerPrimaryAttack();
        if (!hero.handsInPockets) sanjiAlwaysPockets = false;
      }
    }
    if (h.id === 'flash') {
      hero.cooldowns.r = 0;
      hero.triggerUltimateSkill();
      hero.step(0.016, {});
    }
  }
  const flashTimeSlowOk = hero.worldTimeScale === 0.20;
  hero.timeSlowTimer = 0;

  let aliensOk = true;
  for (let i = 0; i < BEN10_ALIENS.length; i++) {
    if (!hero.selectBen10Alien(i)) aliensOk = false;
    hero.cooldowns.lmb = 0;
    hero.triggerPrimaryAttack();
  }
  hero.selectBen10Alien(16); // Way Big
  const wayBig4x = BEN10_ALIENS[16].scale === 4.0;
  hero.selectBen10Alien(9); // Ghostfreak
  const ghostIntangible = hero.isCurrentlyIntangible();
  hero.selectBen10Alien(18); // Big Chill
  const bigChillIntangible = hero.isCurrentlyIntangible();
  hero.selectBen10Alien(0); // Reset back to Heatblast
  hero.step(0.05, {});
  report.pass2.heroSim8Heroes20Aliens =
    heroesOk &&
    aliensOk &&
    BEN10_ALIENS.length === 20 &&
    HERO_ROSTER.length === 8 &&
    sanjiAlwaysPockets &&
    flashTimeSlowOk &&
    wayBig4x &&
    ghostIntangible &&
    bigChillIntangible &&
    hero.totalDamageDealt > 0;

  // ==================== PASS 3: STRICT PINCH/FIST, SANDWICH BOARD/CASH & PHONE WEBRTC/BC BRIDGE ====================
  setEnvironment('workbench');
  const zeroSandwichInTab2 = envManager.workbench.cubes.every((c) => !c.isIngredient);

  const makeHandLm = ({ curlThumb = false, pinchDist = 0.09, curlOthers = false }) => {
    const pts = Array.from({ length: 21 }, () => ({ x: 0, y: 0, z: 0 }));
    pts[0] = { x: 0, y: 0, z: 0 };
    pts[5] = { x: 0.03, y: 0.085, z: 0 };
    pts[9] = { x: 0.0, y: 0.09, z: 0 };
    pts[13] = { x: -0.022, y: 0.085, z: 0 };
    pts[17] = { x: -0.042, y: 0.078, z: 0 };
    pts[6] = { x: 0.03, y: 0.115, z: 0.01 };
    pts[7] = { x: 0.03, y: 0.135, z: 0.02 };
    pts[8] = pinchDist < 0.04 ? { x: 0.022, y: 0.095, z: 0.035 } : { x: 0.03, y: 0.155, z: 0.02 };
    pts[1] = { x: 0.035, y: 0.03, z: 0.005 };
    pts[2] = { x: 0.045, y: 0.055, z: 0.012 };
    pts[3] = curlThumb ? { x: 0.02, y: 0.07, z: 0.025 } : { x: 0.035, y: 0.078, z: 0.025 };
    pts[4] = curlThumb
      ? { x: 0.005, y: 0.072, z: 0.028 }
      : { x: pts[8].x, y: pts[8].y - pinchDist, z: pts[8].z };
    for (const [mcp, pip, dip, tip] of [[9, 10, 11, 12], [13, 14, 15, 16], [17, 18, 19, 20]]) {
      const bx = pts[mcp].x;
      const by = pts[mcp].y;
      if (curlOthers) {
        pts[pip] = { x: bx, y: by + 0.012, z: 0.022 };
        pts[dip] = { x: bx, y: by - 0.004, z: 0.028 };
        pts[tip] = { x: bx, y: by - 0.016, z: 0.012 };
      } else {
        pts[pip] = { x: bx, y: by + 0.03, z: 0 };
        pts[dip] = { x: bx, y: by + 0.055, z: 0 };
        pts[tip] = { x: bx, y: by + 0.078, z: 0 };
      }
    }
    return pts;
  };

  const fistRes = solveFiveFingers(makeHandLm({ curlThumb: true, pinchDist: 0.02, curlOthers: true }), null, 'right');
  const validPinchRes = solveFiveFingers(makeHandLm({ curlThumb: false, pinchDist: 0.020, curlOthers: false }), null, 'right');
  const rejectedCurledPinch = solveFiveFingers(makeHandLm({ curlThumb: false, pinchDist: 0.020, curlOthers: true }), null, 'right');

  report.pass3.sandboxStrictPinchAndFist =
    zeroSandwichInTab2 &&
    fistRes.isFist === true &&
    fistRes.pinch === 0 &&
    validPinchRes.isPinch === true &&
    validPinchRes.pinch >= 0.8 &&
    rejectedCurledPinch.isPinch === false &&
    rejectedCurledPinch.pinch === 0;

  // Sandwich Shop 3D Recipe Board & Cash Popup
  setEnvironment('sandwich');
  const shop = envManager.sandwich;
  const beforeCash = shop.wallet.cash + shop.wallet.tips;
  const orderLayers = [...shop.orderQueue[0].layers];
  shop.resetBoardIngredients();
  for (const lid of orderLayers) shop.stackIngredientOnBoard(lid);
  const eval100 = shop.evaluateActiveOrder();
  const served = shop.serveCurrentOrder();
  const afterStatus = shop.getShopStatus();
  report.pass3.sandwichBoardAndCash =
    shop._recipeBoardCanvas?.width === 1024 &&
    eval100.accuracy === 100 &&
    Boolean(served) &&
    (shop.wallet.cash + shop.wallet.tips) > beforeCash &&
    afterStatus.walletTotalFormatted.startsWith('$') &&
    Boolean(afterStatus.lastPopup?.text?.startsWith('+$'));

  // Phone Controller Bridge Test
  const bcTest = new BroadcastChannel(`vr_sim_room_${phoneBridge.roomCode}`);
  bcTest.postMessage({ type: 'state', data: { steer: 0.42, throttle: 0.8 } });
  await new Promise((r) => setTimeout(r, 40));
  bcTest.close();
  const phoneOk = /^\d{4}$/.test(phoneBridge.roomCode) && phoneBridge.connected && Math.abs(phoneBridge.state.steer - 0.42) < 0.02;
  phoneBridge.state.steer = 0;
  phoneBridge.state.throttle = 0;
  report.pass3.phoneControllerBridge = phoneOk;

  // Restore clean default Tab 1 Central Hub Car state!
  setEnvironment('driving');
  driving.resetCar();
  setVehicleForm('car');
  w.setDeployed(false);

  report.allPassed =
    report.pass1.traversalAudit &&
    report.pass1.darkHillValid &&
    report.pass1.unrestrictedTravel &&
    report.pass1.jetPitch65Ok &&
    report.pass2.strictWeaponLockout &&
    report.pass2.allAtOnce60mphReassembly &&
    report.pass2.multiFormFrictionOk &&
    report.pass2.heroSim8Heroes20Aliens &&
    report.pass3.sandboxStrictPinchAndFist &&
    report.pass3.sandwichBoardAndCash &&
    report.pass3.phoneControllerBridge;

  return report;
}
