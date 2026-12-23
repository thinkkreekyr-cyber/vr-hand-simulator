import * as THREE from 'three';
import { smoothBox } from './smoothGeometry.js';

const DEPLOY_DURATION_SEC = 0.45; // Exact 0.45s smooth mechanical servo deployment sequence!

function makeSlot() {
  return { want: false, t: 0.0, state: 'STOWED' }; // 'STOWED' | 'DEPLOYING' | 'DEPLOYED' | 'STOWING'
}

function advanceSlot(slot, dt) {
  if (slot.want) {
    slot.t = Math.min(1.0, slot.t + dt / DEPLOY_DURATION_SEC);
    slot.state = slot.t >= 0.999 ? 'DEPLOYED' : 'DEPLOYING';
  } else {
    slot.t = Math.max(0.0, slot.t - dt / DEPLOY_DURATION_SEC);
    slot.state = slot.t <= 0.001 ? 'STOWED' : 'STOWING';
  }
  return slot.t * slot.t * (3 - 2 * slot.t);
}

/**
 * Animated Dual-Arm Equipable Weapons System (0.45s Servo Deployment + Strict Deployed-Only Lockout):
 *   - Key E:       Deploy / Stow Right-Arm Blaster (Right Forearm Blaster in Mecha; Right Fender/Wing Blaster in Car/Jet)
 *   - Key Q:       Deploy / Stow Left-Arm Blaster  (Left Forearm Blaster in Mecha; Left Fender/Wing Blaster in Car/Jet)
 *   - Shift + E:   Unfold / Stow Right-Arm Forearm-Folding 2.2m Energy Sword (Mecha Mode)
 *   - Shift + Q:   Unfold / Stow Left-Arm Forearm-Folding 2.2m Energy Sword  (Mecha Mode — Dual-Wielding!)
 *   - STRICT LOCKOUT:
 *       * Laser Blasters MUST NOT fire, deal damage, or spawn bolts unless state === 'DEPLOYED'!
 *       * Forearm Swords MUST NOT swing or deal damage unless state === 'DEPLOYED'!
 */
export class WeaponsSystem {
  constructor(scene, facility) {
    this.scene = scene;
    this.facility = facility;

    // Independent 4-slot servo state machine
    this.slots = {
      rightBlaster: makeSlot(),
      leftBlaster: makeSlot(),
      rightSword: makeSlot(),
      leftSword: makeSlot(),
    };
    this.lockClickCount = 0;

    // Rapid-fire laser blaster state
    this.fireCooldown = 0;
    this.fireInterval = 0.11;
    this.muzzleFlashTimer = 0;
    this.bolts = [];
    this.heat = 0;

    // Mecha 3-Hit Combo Sword Slash state (supports Single OR Dual-Wielding!)
    this.comboStep = 0;
    this.comboResetTimer = 0;
    this.slashTimer = 0;
    this.slashDuration = 0.34;
    this.slashHitDealt = false;
    this.activeSlashType = 0;

    this._boltGeo = new THREE.CylinderGeometry(0.11, 0.11, 3.6, 28);
    this._boltGeo.rotateX(Math.PI / 2);
    this._boltMat = new THREE.MeshBasicMaterial({ color: '#38bdf8' });
    this._boltCoreMat = new THREE.MeshBasicMaterial({ color: '#ffffff' });

    this.muzzleLight = new THREE.PointLight('#38bdf8', 0, 18);
    this.scene.add(this.muzzleLight);

    this.carTurrets = { left: null, right: null };
    this.jetCannons = { left: null, right: null };
    this.mechaWeapons = { left: null, right: null };
    this.slashTrailMesh = null;

    this.telemetry = {
      deployed: false,
      rightBlasterState: 'STOWED',
      leftBlasterState: 'STOWED',
      rightSwordState: 'STOWED',
      leftSwordState: 'STOWED',
      dualSwords: false,
      comboStep: 0,
      slashing: false,
      activeBolts: 0,
      heatPct: 0,
      shotsFired: 0,
      swordSwings: 0,
      lockClicks: 0,
    };
  }

  get deployed() {
    return (
      this.slots.rightBlaster.want ||
      this.slots.leftBlaster.want ||
      this.slots.rightSword.want ||
      this.slots.leftSword.want
    );
  }

  toggleBlaster(side = 'right') {
    const slot = side === 'left' ? this.slots.leftBlaster : this.slots.rightBlaster;
    slot.want = !slot.want;
    return slot.want;
  }

  toggleSword(side = 'right') {
    const slot = side === 'left' ? this.slots.leftSword : this.slots.rightSword;
    slot.want = !slot.want;
    return slot.want;
  }

  toggleDeployed() {
    // F / "Stow All": puts every weapon away. Deploying is only ever E / Q (blasters)
    // and Shift+E / Shift+Q (swords), one arm at a time.
    for (const k of Object.keys(this.slots)) this.slots[k].want = false;
    return false;
  }

  setDeployed(val) {
    const on = Boolean(val);
    this.slots.rightBlaster.want = on;
    this.slots.leftBlaster.want = on;
    if (!on) {
      this.slots.rightSword.want = false;
      this.slots.leftSword.want = false;
    }
  }

  rechargeEnergy() {
    this.heat = 0;
  }

  /** Seat each hood gun just under the body surface at its spot, so it pops up out of the hood on any car. */
  fitTurretsToHood(pivot, kit, zs = [-1.18, -1.5, -0.9, -1.9, -2.3, -2.7, -3.0], xs = 0.62) {
    const ray = this._hoodRay ??= new THREE.Raycaster();
    pivot.updateMatrixWorld(true);
    for (const ct of Object.values(this.carTurrets)) {
      let y = 0.36, z = -1.18;
      if (kit) {
        let hitY = null;
        for (const zz of zs) {
          const o = pivot.localToWorld(new THREE.Vector3(ct.sx * xs, 6, zz));
          const d = pivot.localToWorld(new THREE.Vector3(ct.sx * xs, 5, zz)).sub(o).normalize();
          ray.set(o, d); ray.far = 12;
          const hit = ray.intersectObject(kit, true).find((h) => h.object.visible && !/int_|tpl_|rotor/.test(h.object.name));
          if (hit) { const hy = pivot.worldToLocal(hit.point.clone()).y; if (hy < 2.6) { hitY = hy; z = zz; break; } }
        }
        if (hitY != null) y = hitY - 0.02; else z = -1.18;
      }
      ct.bay.position.set(ct.sx * (kit ? xs : 0.62), y, z);
    }
  }

  attachToRig({ carBodyPivot, jetGroup, mechaArms, trimMat, chromeMat, bodyPaintMat }) {
    const gunMetal = new THREE.MeshStandardMaterial({ color: '#1e293b', roughness: 0.32, metalness: 0.85 });
    const glowCyan = new THREE.MeshBasicMaterial({ color: '#38bdf8' });
    const glowCrimson = new THREE.MeshBasicMaterial({ color: '#f43f5e' });

    // 1. CAR MODE: Independent Left (Q) & Right (E) Hood-Cowl Laser Turrets
    for (const side of ['left', 'right']) {
      const sx = side === 'left' ? -0.62 : 0.62;
      const bay = new THREE.Group();
      bay.position.set(sx, 0.36, -1.18);
      carBodyPivot.add(bay);

      // No separate cover: the gun rises straight out of a slot in the hood (fitTurretsToHood sets the height).
      const hatch = new THREE.Object3D();
      bay.add(hatch);

      const elevator = new THREE.Group();
      elevator.position.set(0, -0.18, 0);
      bay.add(elevator);

      const gimbal = new THREE.Group();
      elevator.add(gimbal);

      const pod = new THREE.Mesh(smoothBox(0.24, 0.16, 0.42), gunMetal);
      const b1 = new THREE.Mesh(new THREE.CylinderGeometry(0.032, 0.038, 0.72, 28), chromeMat);
      b1.rotation.x = Math.PI / 2; b1.position.set(-0.055, 0.02, -0.42);
      const b2 = new THREE.Mesh(new THREE.CylinderGeometry(0.032, 0.038, 0.72, 28), chromeMat);
      b2.rotation.x = Math.PI / 2; b2.position.set(0.055, 0.02, -0.42);
      const tip = new THREE.Mesh(smoothBox(0.18, 0.06, 0.08), glowCyan);
      tip.position.set(0, 0.02, -0.76);
      gimbal.add(pod, b1, b2, tip);

      const muzzle = new THREE.Object3D();
      muzzle.position.set(0, 0.02, -0.84);
      gimbal.add(muzzle);

      this.carTurrets[side] = { bay, hatch, elevator, gimbal, muzzle, sx: Math.sign(sx) };
    }

    // 2. JET MODE: Independent Left (Q) & Right (E) Under-Wing Laser Cannons
    for (const side of ['left', 'right']) {
      const sx = side === 'left' ? -1.45 : 1.45;
      const bay = new THREE.Group();
      bay.position.set(sx, -0.06, -0.45);
      jetGroup.add(bay);

      const door = new THREE.Mesh(smoothBox(0.38, 0.05, 1.35), bodyPaintMat);
      door.position.set(0, -0.04, 0);
      bay.add(door);

      const cannon = new THREE.Group();
      cannon.position.set(0, 0.08, 0.4);
      bay.add(cannon);

      const shroud = new THREE.Mesh(smoothBox(0.26, 0.20, 1.45), gunMetal);
      const barrel = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.068, 1.85, 28), chromeMat);
      barrel.rotation.x = Math.PI / 2; barrel.position.set(0, 0, -1.15);
      const coil = new THREE.Mesh(new THREE.CylinderGeometry(0.085, 0.085, 0.25, 28), glowCyan);
      coil.rotation.x = Math.PI / 2; coil.position.set(0, 0, -1.85);
      cannon.add(shroud, barrel, coil);

      const muzzle = new THREE.Object3D();
      muzzle.position.set(0, 0, -2.15);
      cannon.add(muzzle);

      this.jetCannons[side] = { bay, door, cannon, muzzle, sx: Math.sign(sx) };
    }

    // 3. MECHA MODE: Independent Left & Right Forearm-Folding Blasters (Q/E) AND Dual Forearm-Folding Swords (Shift+Q / Shift+E)!
    for (const side of ['left', 'right']) {
      const sx = side === 'left' ? -1 : 1;
      const elbowPivot = mechaArms[side].elbowPivot;

      const blasterBay = new THREE.Group();
      blasterBay.position.set(sx * 0.18, -0.42, -0.14);
      elbowPivot.add(blasterBay);

      const dorsalFlapPivot = new THREE.Group();
      dorsalFlapPivot.position.set(sx * 0.08, 0.28, 0);
      const dorsalFlap = new THREE.Mesh(smoothBox(0.10, 0.64, 0.26), bodyPaintMat);
      dorsalFlap.position.set(0, -0.32, 0);
      dorsalFlapPivot.add(dorsalFlap);
      blasterBay.add(dorsalFlapPivot);

      const blasterBarrelGroup = new THREE.Group();
      blasterBarrelGroup.position.set(0, 0.16, 0);
      const housing = new THREE.Mesh(smoothBox(0.18, 0.42, 0.22), gunMetal);
      const mb1 = new THREE.Mesh(new THREE.CylinderGeometry(0.032, 0.035, 0.56, 28), chromeMat);
      mb1.position.set(0, -0.44, -0.05);
      const mb2 = new THREE.Mesh(new THREE.CylinderGeometry(0.032, 0.035, 0.56, 28), chromeMat);
      mb2.position.set(0, -0.44, 0.05);
      const tipGlow = new THREE.Mesh(smoothBox(0.12, 0.09, 0.18), glowCyan);
      tipGlow.position.set(0, -0.74, 0);
      const muzzle = new THREE.Object3D();
      muzzle.position.set(0, -0.82, 0);
      blasterBarrelGroup.add(housing, mb1, mb2, tipGlow, muzzle);
      blasterBay.add(blasterBarrelGroup);

      // Dual-capable Forearm-Folding 2.2m Energy Sword on BOTH Left & Right Forearms!
      const swordMount = new THREE.Group();
      swordMount.position.set(0, -0.88, -0.16);
      elbowPivot.add(swordMount);

      const foldHinge = new THREE.Group();
      foldHinge.rotation.x = Math.PI;
      swordMount.add(foldHinge);

      const housingPanel = new THREE.Mesh(smoothBox(0.18, 0.52, 0.12), trimMat);
      housingPanel.position.set(0, -0.22, 0.04);
      const hilt = new THREE.Mesh(smoothBox(0.14, 0.46, 0.16), chromeMat);
      hilt.position.set(0, -0.26, -0.04);
      const guard = new THREE.Mesh(smoothBox(0.42, 0.10, 0.22), gunMetal);
      guard.position.set(0, -0.48, -0.04);
      const emitter = new THREE.Mesh(smoothBox(0.18, 0.08, 0.16), glowCrimson);
      emitter.position.set(0, -0.54, -0.04);

      const bladePivot = new THREE.Group();
      bladePivot.position.set(0, -0.56, -0.04);
      const coreBlade = new THREE.Mesh(smoothBox(0.06, 2.20, 0.16), glowCyan);
      coreBlade.position.set(0, -1.10, 0);
      const edgeBlade = new THREE.Mesh(smoothBox(0.11, 2.24, 0.06), glowCrimson);
      edgeBlade.position.set(0, -1.10, -0.06);
      const bladeTip = new THREE.Mesh(new THREE.ConeGeometry(0.11, 0.34, 4), glowCyan);
      bladeTip.rotation.x = Math.PI;
      bladeTip.position.set(0, -2.35, 0);
      bladePivot.add(coreBlade, edgeBlade, bladeTip);

      const bladeLight = new THREE.PointLight('#38bdf8', 0, 8);
      bladeLight.position.set(0, -1.4, 0);
      bladePivot.add(bladeLight);

      foldHinge.add(housingPanel, hilt, guard, emitter, bladePivot);
      const swordRig = { swordMount, foldHinge, bladePivot, bladeLight };

      // --- Arm-cannon transformation parts (own design): telescoping sleeves, rotor drum, charge rings ---
      const sleeves = [];
      for (let i = 0; i < 3; i++) {
        const sl = new THREE.Mesh(new THREE.CylinderGeometry(0.075 - i * 0.012, 0.085 - i * 0.012, 0.22, 24, 1, true), chromeMat);
        sl.position.set(0, -0.36, 0);
        blasterBarrelGroup.add(sl);
        sleeves.push(sl);
      }
      const drum = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.11, 0.16, 6), gunMetal);
      drum.position.set(0, -0.22, 0);
      blasterBarrelGroup.add(drum);
      const chargeMat = new THREE.MeshBasicMaterial({ color: '#38bdf8', transparent: true, opacity: 0 });
      const chargeRings = [];
      for (let i = 0; i < 3; i++) {
        const cr = new THREE.Mesh(new THREE.TorusGeometry(0.09, 0.012, 6, 20), chargeMat);
        cr.rotation.x = Math.PI / 2;
        cr.position.set(0, -0.5 - i * 0.1, 0);
        blasterBarrelGroup.add(cr);
        chargeRings.push(cr);
      }
      const flash = new THREE.Mesh(new THREE.SphereGeometry(0.16, 12, 8), new THREE.MeshBasicMaterial({ color: '#e0f2fe', transparent: true, opacity: 0 }));
      flash.position.copy(muzzle.position);
      blasterBarrelGroup.add(flash);

      // --- Segmented energy blade: three sections ignite one after another ---
      coreBlade.visible = false;
      edgeBlade.visible = false;
      const segs = [];
      const segMatCore = new THREE.MeshBasicMaterial({ color: '#7dd3fc', transparent: true, opacity: 0.95 });
      const segMatEdge = new THREE.MeshBasicMaterial({ color: '#f43f5e', transparent: true, opacity: 0.85 });
      for (let i = 0; i < 3; i++) {
        const g = new THREE.Group();
        g.position.set(0, -i * 0.74, 0);
        const c = new THREE.Mesh(smoothBox(0.1, 0.74, 0.24), segMatCore);
        c.position.y = -0.37;
        const e = new THREE.Mesh(smoothBox(0.15, 0.76, 0.06), segMatEdge);
        e.position.set(0, -0.37, -0.07);
        g.add(c, e);
        bladePivot.add(g);
        segs.push(g);
      }
      const bladeGlow = new THREE.Mesh(new THREE.CylinderGeometry(0.3, 0.08, 2.3, 12, 1, true),
        new THREE.MeshBasicMaterial({ color: '#38bdf8', transparent: true, opacity: 0, side: THREE.DoubleSide, depthWrite: false, blending: THREE.AdditiveBlending }));
      bladeGlow.position.y = -1.15;
      bladePivot.add(bladeGlow);
      Object.assign(swordRig, { segs, segMatCore, bladeGlow, bladeTip });

      this.mechaWeapons[side] = { dorsalFlapPivot, blasterBarrelGroup, muzzle, swordRig, sx, sleeves, drum, chargeMat, chargeRings, flash, hand: mechaArms[side].handGroup, recoil: 0 };
    }

    this.slashTrailMesh = new THREE.Mesh(
      new THREE.RingGeometry(1.4, 3.6, 24, 1, -Math.PI * 0.55, Math.PI * 1.1),
      new THREE.MeshBasicMaterial({ color: '#38bdf8', transparent: true, opacity: 0, side: THREE.DoubleSide })
    );
    this.slashTrailMesh.visible = false;
    this.scene.add(this.slashTrailMesh);
  }

  /**
   * STRICT DEPLOYED-ONLY SWORD SLASH LOCKOUT:
   * Only executes slash if at least one forearm sword has completed its 0.45s unfold (state === 'DEPLOYED')!
   * Pressing slash while stowed plays lock-click & initiates unfold without swinging/dealing damage.
   */
  triggerSwordSlash(activeForm) {
    if (activeForm !== 'mecha') return false;
    const rReady = this.slots.rightSword.state === 'DEPLOYED';
    const lReady = this.slots.leftSword.state === 'DEPLOYED';
    if (!rReady && !lReady) {
      this.lockClickCount += 1; // swords deploy only with Shift+E / Shift+Q
      return false;
    }
    if (this.slashTimer > 0.08) return false;
    this.comboStep = (this.comboStep % 3) + 1;
    this.activeSlashType = this.comboStep;
    this.slashTimer = this.slashDuration;
    this.comboResetTimer = 1.4;
    this.slashHitDealt = false;
    this.telemetry.swordSwings += 1;
    return true;
  }

  update(dt, { activeForm, firing = false, physics, mechaArms, bossArena, onScore }) {
    // STRICT DEPLOYED-ONLY LASER LOCKOUT:
    // If player presses fire while both blasters are stowed, trigger 0.45s auto-deploy & record lock click — NEVER fire until DEPLOYED!
    // Blasters deploy ONLY with E (right) / Q (left). Firing while stowed just clicks the lock.
    if (firing && !this.slots.rightBlaster.want && !this.slots.leftBlaster.want && !this._lockHeld) {
      this.lockClickCount += 1;
    }
    this._lockHeld = Boolean(firing);
    if (activeForm !== 'mecha') {
      this.slots.rightSword.want = false;
      this.slots.leftSword.want = false;
    }

    // 1. Advance 0.45s Servo Deployment Curves independently per arm/weapon
    const rBlastE = advanceSlot(this.slots.rightBlaster, dt);
    const lBlastE = advanceSlot(this.slots.leftBlaster, dt);
    const rSwordE = advanceSlot(this.slots.rightSword, dt);
    const lSwordE = advanceSlot(this.slots.leftSword, dt);

    // 2. Animate Car, Jet & Mecha Weapon Bays per Side
    for (const side of ['left', 'right']) {
      const bEase = side === 'left' ? lBlastE : rBlastE;
      const sEase = side === 'left' ? lSwordE : rSwordE;

      const ct = this.carTurrets[side];
      if (ct) {
        ct.bay.visible = activeForm === 'car';
        ct.elevator.position.y = THREE.MathUtils.lerp(-0.20, 0.16, bEase);
        ct.elevator.visible = activeForm === 'car' && bEase > 0.01;
        if (bossArena && bossArena.active && !bossArena.defeated) {
          const toBoss = bossArena.position.clone().sub(physics.position);
          if (toBoss.length() < 190) {
            const loc = toBoss.applyQuaternion(physics.quaternion.clone().invert());
            ct.gimbal.rotation.y = THREE.MathUtils.clamp(Math.atan2(-loc.x, -loc.z), -0.35, 0.35);
            ct.gimbal.rotation.x = THREE.MathUtils.clamp(Math.atan2(loc.y, Math.max(4, -loc.z)), -0.25, 0.38);
          } else ct.gimbal.rotation.set(0, 0, 0);
        } else ct.gimbal.rotation.set(0, 0, 0);
      }

      const jc = this.jetCannons[side];
      if (jc) {
        jc.bay.visible = activeForm === 'jet';
        jc.door.rotation.z = jc.sx * -1.45 * bEase;
        jc.cannon.position.y = THREE.MathUtils.lerp(0.10, -0.20, bEase);
        jc.cannon.position.z = THREE.MathUtils.lerp(0.45, -0.15, bEase);
        jc.cannon.visible = activeForm === 'jet' && bEase > 0.02;
      }

      const mw = this.mechaWeapons[side];
      if (mw) {
        mw.dorsalFlapPivot.rotation.z = mw.sx * -2.0 * bEase;
        mw.blasterBarrelGroup.position.y = THREE.MathUtils.lerp(0.18, -0.36, bEase);
        mw.blasterBarrelGroup.visible = activeForm === 'mecha' && bEase > 0.02;

        // Arm-cannon transformation: hand folds away -> sleeves telescope out -> drum spins up -> charge rings light.
        const ph = (a, b) => THREE.MathUtils.smoothstep(bEase, a, b);
        const handAway = ph(0.0, 0.35);
        if (mw.hand) {
          mw.hand.rotation.x = handAway * 1.6;
          mw.hand.scale.setScalar(1 - 0.75 * handAway);
          mw.hand.visible = handAway < 0.98;
        }
        mw.sleeves.forEach((sl, i) => { sl.position.y = -0.36 - ph(0.3 + i * 0.15, 0.55 + i * 0.15) * (0.14 + i * 0.13); });
        mw.drum.rotation.y += dt * (2 + 24 * ph(0.6, 1.0)) * (firing ? 2.2 : 1);
        const heatK = this.heat / 100;
        mw.chargeMat.opacity = ph(0.75, 1.0) * (0.55 + 0.45 * Math.sin(performance.now() * 0.012));
        mw.chargeMat.color.setRGB(0.22 + heatK * 0.76, 0.74 - heatK * 0.5, 0.97 - heatK * 0.8);
        mw.chargeRings.forEach((cr, i) => cr.scale.setScalar(1 + 0.15 * Math.sin(performance.now() * 0.02 + i)));
        // Recoil kick and muzzle flash on each shot.
        mw.recoil = Math.max(0, mw.recoil - dt * 9);
        mw.blasterBarrelGroup.position.y = THREE.MathUtils.lerp(0.18, -0.36, bEase) + mw.recoil * 0.12;
        mw.flash.material.opacity = mw.recoil > 0.6 ? (mw.recoil - 0.6) * 2.2 : 0;
        mw.flash.scale.setScalar(0.6 + mw.recoil * 1.2);

        // Energy blade: hilt flips out, then three blade sections ignite in sequence with a glow sheath.
        mw.swordRig.foldHinge.rotation.x = (1 - sEase) * Math.PI;
        // Draw flourish: the blade swings out to the side and spins back in as it ignites.
        mw.swordRig.foldHinge.rotation.z = Math.sin(Math.PI * Math.min(1, sEase)) * 0.9 * mw.sx;
        mw.swordRig.bladePivot.rotation.y = sEase < 1 ? (1 - sEase) * Math.PI * 2 : 0;
        const bladeExtend = THREE.MathUtils.clamp((sEase - 0.35) / 0.65, 0, 1);
        mw.swordRig.bladePivot.scale.set(1, 1, 1);
        mw.swordRig.segs.forEach((g, i) => {
          const k = THREE.MathUtils.clamp(bladeExtend * 3 - i, 0, 1);
          g.scale.set(1, Math.max(0.001, k), 1);
          g.visible = k > 0.01;
        });
        mw.swordRig.bladeTip.visible = bladeExtend > 0.97;
        const hum = 0.85 + 0.15 * Math.sin(performance.now() * 0.03 + mw.sx);
        mw.swordRig.segMatCore.opacity = 0.9 * hum;
        mw.swordRig.bladeGlow.material.opacity = bladeExtend * 0.28 * hum * (this.slashTimer > 0 ? 1.8 : 1);
        mw.swordRig.bladeGlow.scale.set(1, Math.max(0.001, bladeExtend), 1);
        mw.swordRig.bladePivot.visible = activeForm === 'mecha' && bladeExtend > 0.02;
        mw.swordRig.bladeLight.intensity = activeForm === 'mecha' ? bladeExtend * 3.2 * hum : 0;
      }
    }

    // 3. Mecha Sword Combo Slash (Single or Dual-Wielded — ONLY when sword state === 'DEPLOYED')
    let swordDamageEvent = null;
    if (this.comboResetTimer > 0) {
      this.comboResetTimer = Math.max(0, this.comboResetTimer - dt);
      if (this.comboResetTimer <= 0) this.comboStep = 0;
    }

    const rSwordReady = this.slots.rightSword.state === 'DEPLOYED';
    const lSwordReady = this.slots.leftSword.state === 'DEPLOYED';
    const dualWield = rSwordReady && lSwordReady;

    if (this.slashTimer > 0 && (rSwordReady || lSwordReady)) {
      this.slashTimer = Math.max(0, this.slashTimer - dt);
      const u = 1.0 - this.slashTimer / this.slashDuration;
      if (activeForm === 'mecha') {
        if (rSwordReady && mechaArms?.right) {
          const armR = mechaArms.right;
          armR.shoulderPivot.rotation.x = this.activeSlashType === 2
            ? THREE.MathUtils.lerp(0.75, -1.75, u)
            : THREE.MathUtils.lerp(-2.15, 0.95, u);
          armR.shoulderPivot.rotation.z = this.activeSlashType === 3 ? 0.05 : THREE.MathUtils.lerp(0.85, -0.75, u);
          armR.elbowPivot.rotation.x = 0.18;
        }
        if (lSwordReady && mechaArms?.left) {
          const armL = mechaArms.left;
          armL.shoulderPivot.rotation.x = THREE.MathUtils.lerp(-2.05, 0.95, u);
          armL.shoulderPivot.rotation.z = this.activeSlashType === 3 ? -0.05 : THREE.MathUtils.lerp(-0.85, 0.75, u);
          armL.elbowPivot.rotation.x = 0.18;
        }
      }

      if (this.slashTrailMesh) {
        const fwd = new THREE.Vector3(0, 0, -1).applyQuaternion(physics.quaternion);
        this.slashTrailMesh.visible = true;
        this.slashTrailMesh.position.copy(physics.position).addScaledVector(fwd, 2.4).add(new THREE.Vector3(0, 0.85, 0));
        this.slashTrailMesh.quaternion.copy(physics.quaternion);
        this.slashTrailMesh.rotateX(Math.PI / 2 + (this.activeSlashType === 1 ? 0.45 : this.activeSlashType === 2 ? -0.45 : 1.15));
        this.slashTrailMesh.rotateZ((u - 0.5) * 1.4);
        this.slashTrailMesh.material.color.set(dualWield || this.activeSlashType === 3 ? '#f43f5e' : '#38bdf8');
        this.slashTrailMesh.material.opacity = Math.sin(u * Math.PI) * 0.9;
      }

      if (!this.slashHitDealt && u >= 0.35) {
        this.slashHitDealt = true;
        const fwd = new THREE.Vector3(0, 0, -1).applyQuaternion(physics.quaternion);
        const hitOrigin = physics.position.clone().addScaledVector(fwd, 4.2).add(new THREE.Vector3(0, 0.8, 0));
        const meleeDmg = Math.round((this.activeSlashType === 3 ? 155 : 95) * (dualWield ? 1.55 : 1.0));
        const hitRadius = 8.5;

        if (bossArena && bossArena.active && !bossArena.defeated) {
          const bossRes = bossArena.applyDamageAtPoint(hitOrigin, hitRadius + 4.5, meleeDmg, 'melee');
          if (bossRes.hit) {
            swordDamageEvent = bossRes;
            if (onScore) onScore(bossRes.critical ? 400 : 250);
          }
        }
        for (const pil of this.facility.bossArena.coverPillars) {
          if (!pil.destroyed && Math.hypot(pil.x - hitOrigin.x, pil.z - hitOrigin.z) < hitRadius + pil.r) {
            if (this.facility.damageCoverPillar(pil, meleeDmg) && onScore) onScore(150);
          }
        }
        for (const pin of this.facility.bowlingPins) {
          if (pin.mesh.position.distanceTo(hitOrigin) < hitRadius) {
            pin.vel.copy(fwd).multiplyScalar(28).add(new THREE.Vector3(0, 10, 0));
            pin.angVel.set(8, 6, 8);
            if (!pin.knocked && onScore) onScore(100);
            pin.knocked = true;
            pin.resetTimer = 8.0;
          }
        }
      }
    } else if (this.slashTrailMesh) {
      this.slashTrailMesh.visible = false;
    }

    // 4. Rapid-Fire Laser Blasters — STRICTLY ONLY FROM ARMS IN 'DEPLOYED' STATE!
    if (this.fireCooldown > 0) this.fireCooldown = Math.max(0, this.fireCooldown - dt);
    this.heat = Math.max(0, this.heat - 24 * dt);

    const rBlastReady = this.slots.rightBlaster.state === 'DEPLOYED';
    const lBlastReady = this.slots.leftBlaster.state === 'DEPLOYED';

    if (firing && (rBlastReady || lBlastReady) && this.fireCooldown <= 0 && this.heat < 98) {
      this.fireCooldown = this.fireInterval;
      this.heat = Math.min(100, this.heat + 3.0);
      this.muzzleFlashTimer = 0.06;
      for (const sd of ['left', 'right']) {
        const mwS = this.mechaWeapons[sd];
        if (mwS && this.slots[sd === 'left' ? 'leftBlaster' : 'rightBlaster'].state === 'DEPLOYED') mwS.recoil = 1;
      }
      this.telemetry.shotsFired += 1;

      const fwd = new THREE.Vector3(0, 0, -1).applyQuaternion(physics.quaternion).normalize();
      let aimDir = fwd.clone();
      if (bossArena && bossArena.active && !bossArena.defeated) {
        const bossAimPt = bossArena.getAimTargetWorld();
        const toBoss = bossAimPt.clone().sub(physics.position);
        if (toBoss.length() < 220 && toBoss.normalize().dot(fwd) > 0.86) aimDir.copy(toBoss);
      }
      const lock = this.aimHelper?.(physics.position, fwd); // drones and, when allowed, other players
      if (lock) aimDir.copy(lock);

      const activeSides = [];
      if (lBlastReady) activeSides.push('left');
      if (rBlastReady) activeSides.push('right');

      const muzzles = [];
      for (const side of activeSides) {
        if (activeForm === 'car' && this.carTurrets[side]) {
          const wp = new THREE.Vector3();
          this.carTurrets[side].muzzle.getWorldPosition(wp);
          muzzles.push(wp);
        } else if (activeForm === 'jet' && this.jetCannons[side]) {
          const wp = new THREE.Vector3();
          this.jetCannons[side].muzzle.getWorldPosition(wp);
          muzzles.push(wp);
        } else if (activeForm === 'mecha' && this.mechaWeapons[side]) {
          if (this.slashTimer <= 0 && mechaArms?.[side]) {
            mechaArms[side].shoulderPivot.rotation.x = -1.35;
            mechaArms[side].elbowPivot.rotation.x = 0.12;
          }
          this.mechaWeapons[side].muzzle.updateWorldMatrix(true, false);
          const wp = new THREE.Vector3();
          this.mechaWeapons[side].muzzle.getWorldPosition(wp);
          muzzles.push(wp);
        }
      }

      const boltSpeed = activeForm === 'jet' ? 280 : 210;
      const boltDmg = activeForm === 'jet' ? 28 : 24;
      for (const origin of muzzles) {
        const mesh = new THREE.Mesh(this._boltGeo, activeForm === 'jet' ? this._boltCoreMat : this._boltMat);
        mesh.position.copy(origin);
        mesh.lookAt(origin.clone().add(aimDir));
        this.scene.add(mesh);
        this.bolts.push({
          mesh,
          pos: origin.clone(),
          vel: aimDir.clone().multiplyScalar(boltSpeed).addScaledVector(physics.velocity, 0.25),
          life: 1.6,
          damage: boltDmg,
        });
      }

      if (muzzles.length > 0) {
        this.muzzleLight.position.copy(muzzles[0]);
        this.muzzleLight.intensity = 14;
      }

      const recoilDv = (activeForm === 'jet' ? 0.10 : 0.18) * (1497 / Math.max(450, physics.mass));
      physics.velocity.addScaledVector(aimDir, -recoilDv);
    }

    if (this.muzzleFlashTimer > 0) {
      this.muzzleFlashTimer = Math.max(0, this.muzzleFlashTimer - dt);
      if (this.muzzleFlashTimer <= 0) this.muzzleLight.intensity = 0;
    }

    // 5. Advance Laser Bolts & Hit Detection
    let boltBossHit = null;
    for (let i = this.bolts.length - 1; i >= 0; i--) {
      const b = this.bolts[i];
      b.life -= dt;
      b.pos.addScaledVector(b.vel, dt);
      b.mesh.position.copy(b.pos);

      let remove = b.life <= 0;
      if (!remove) {
        const surf = this.facility.sampleSupportSurface(b.pos.x, b.pos.y, b.pos.z);
        if (b.pos.y <= surf.height) remove = true;
      }
      if (!remove && bossArena && bossArena.active && !bossArena.defeated) {
        const hitRes = bossArena.applyDamageAtPoint(b.pos, 3.2, b.damage, 'laser');
        if (hitRes.hit) {
          boltBossHit = hitRes;
          if (onScore) onScore(hitRes.critical ? 120 : 40);
          remove = true;
        }
      }
      if (!remove) {
        for (const pil of this.facility.bossArena.coverPillars) {
          if (!pil.destroyed && b.pos.y <= pil.h && Math.hypot(b.pos.x - pil.x, b.pos.z - pil.z) <= pil.r + 0.8) {
            if (this.facility.damageCoverPillar(pil, b.damage) && onScore) onScore(100);
            remove = true;
            break;
          }
        }
      }
      if (!remove) {
        for (const pin of this.facility.bowlingPins) {
          if (b.pos.distanceTo(pin.mesh.position) < 2.4) {
            pin.vel.copy(b.vel).normalize().multiplyScalar(22).add(new THREE.Vector3(0, 6, 0));
            pin.angVel.set(7, 5, 7);
            if (!pin.knocked && onScore) onScore(100);
            pin.knocked = true;
            pin.resetTimer = 8.0;
            remove = true;
            break;
          }
        }
      }
      if (remove) {
        this.scene.remove(b.mesh);
        this.bolts.splice(i, 1);
      }
    }

    this.telemetry.deployed = this.deployed;
    this.telemetry.rightBlasterState = this.slots.rightBlaster.state;
    this.telemetry.leftBlasterState = this.slots.leftBlaster.state;
    this.telemetry.rightSwordState = this.slots.rightSword.state;
    this.telemetry.leftSwordState = this.slots.leftSword.state;
    this.telemetry.dualSwords = dualWield;
    this.telemetry.comboStep = this.comboStep;
    this.telemetry.slashing = this.slashTimer > 0;
    this.telemetry.activeBolts = this.bolts.length;
    this.telemetry.heatPct = Math.round(this.heat);
    this.telemetry.lockClicks = this.lockClickCount;

    return {
      bossHit: swordDamageEvent || boltBossHit,
      slashing: this.slashTimer > 0,
    };
  }
}
