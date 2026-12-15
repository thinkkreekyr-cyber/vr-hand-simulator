import * as THREE from 'three';

/**
 * Tri-Form Deployable Laser Blasters & Mecha Forearm-Folding Plasma Sword System:
 *   - 0.4s Articulated Servo Deployment Sequence (F key / Joy-Con D-Up / auto-deploy on fire or slash!)
 *   - Form 1 (Car): Hood-cowl hatches slide open, elevating twin motorized dual-barrel gimbal laser turrets.
 *   - Form 2 (Jet): Under-wing pylon & nose-chine bays open, extending twin wing-root laser cannons + HUD lead reticle.
 *   - Form 3 (Mecha Forearm-Folding Architecture):
 *       * Dorsal forearm armor plates hinge outward 115° on precision pivot pins, revealing twin forearm laser blasters.
 *       * Primary inner forearm housing splits & folds 180° forward as a segmented metallic hilt locks over the fist,
 *         igniting a 2.2m cyan/crimson plasma-edged energy blade with a sweeping 3-hit combo slash arc & glowing trail!
 */
export class WeaponsSystem {
  constructor(scene, facility) {
    this.scene = scene;
    this.facility = facility;

    // Weapon state
    this.deployed = false;
    this.deployT = 0.0;        // 0..1 over exact 0.4s mechanical servo sequence
    this.deployDuration = 0.4;
    this.swordDeployed = false;
    this.swordT = 0.0;         // 0..1 forearm-folding sword deployment

    // Rapid-fire laser blaster state
    this.fireCooldown = 0;
    this.fireInterval = 0.11;  // ~9 bolts/sec twin alternating/paired fire
    this.muzzleFlashTimer = 0;
    this.bolts = [];
    this.heat = 0;             // 0..100 weapon energy heat (cools fast & instantly resets on Energy Pads!)

    // Mecha 3-Hit Combo Sword Slash state
    this.comboStep = 0;        // 0 -> 1 -> 2 -> 3
    this.comboResetTimer = 0;
    this.slashTimer = 0;       // Active slash duration (0.34s)
    this.slashDuration = 0.34;
    this.slashHitDealt = false;
    this.activeSlashType = 0;

    // Shared bolt geometry & glowing materials (zero smoke particles!)
    this._boltGeo = new THREE.CylinderGeometry(0.11, 0.11, 3.6, 8);
    this._boltGeo.rotateX(Math.PI / 2);
    this._boltMat = new THREE.MeshBasicMaterial({ color: '#38bdf8' });
    this._boltCoreMat = new THREE.MeshBasicMaterial({ color: '#ffffff' });

    // Dynamic muzzle flash point light
    this.muzzleLight = new THREE.PointLight('#38bdf8', 0, 18);
    this.scene.add(this.muzzleLight);

    // References to mounted visual assemblies (populated by attachToRig)
    this.carTurrets = null;
    this.jetCannons = null;
    this.mechaWeapons = null;
    this.slashTrailMesh = null;

    this.telemetry = {
      deployed: false,
      deployPct: 0,
      swordDeployed: false,
      comboStep: 0,
      slashing: false,
      activeBolts: 0,
      heatPct: 0,
      shotsFired: 0,
      swordSwings: 0,
    };
  }

  /**
   * Builds and mounts form-specific mechanical weapon bays directly onto Car, Jet & Mecha skeletal pivots!
   */
  attachToRig({ carBodyPivot, jetGroup, mechaArms, trimMat, chromeMat, bodyPaintMat }) {
    const gunMetal = new THREE.MeshStandardMaterial({ color: '#1e293b', roughness: 0.35, metalness: 0.85 });
    const glowCyan = new THREE.MeshBasicMaterial({ color: '#38bdf8' });
    const glowCrimson = new THREE.MeshBasicMaterial({ color: '#f43f5e' });

    // === 1. CAR MODE: Sliding Hood-Cowl Hatches + Elevating Twin Dual-Barrel Gimbal Laser Turrets ===
    this.carTurrets = [];
    for (const sx of [-0.62, 0.62]) {
      const bay = new THREE.Group();
      bay.position.set(sx, 0.36, -1.18);
      carBodyPivot.add(bay);

      const hatch = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.05, 0.56), bodyPaintMat);
      hatch.position.set(0, 0.05, 0);
      bay.add(hatch);

      const elevator = new THREE.Group();
      elevator.position.set(0, -0.18, 0);
      bay.add(elevator);

      const gimbal = new THREE.Group();
      elevator.add(gimbal);

      const pod = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.16, 0.42), gunMetal);
      const b1 = new THREE.Mesh(new THREE.CylinderGeometry(0.032, 0.038, 0.72, 8), chromeMat);
      b1.rotation.x = Math.PI / 2;
      b1.position.set(-0.055, 0.02, -0.42);
      const b2 = new THREE.Mesh(new THREE.CylinderGeometry(0.032, 0.038, 0.72, 8), chromeMat);
      b2.rotation.x = Math.PI / 2;
      b2.position.set(0.055, 0.02, -0.42);
      const tip = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.06, 0.08), glowCyan);
      tip.position.set(0, 0.02, -0.76);
      gimbal.add(pod, b1, b2, tip);

      const muzzle = new THREE.Object3D();
      muzzle.position.set(0, 0.02, -0.84);
      gimbal.add(muzzle);

      this.carTurrets.push({ bay, hatch, elevator, gimbal, muzzle, sx });
    }

    // === 2. JET FIGHTER MODE: Hinged Under-Wing Weapon Bays + Twin Wing-Root High-Velocity Laser Cannons ===
    this.jetCannons = [];
    for (const sx of [-1.45, 1.45]) {
      const bay = new THREE.Group();
      bay.position.set(sx, -0.06, -0.45);
      jetGroup.add(bay);

      const door = new THREE.Mesh(new THREE.BoxGeometry(0.38, 0.05, 1.35), bodyPaintMat);
      door.position.set(0, -0.04, 0);
      bay.add(door);

      const cannon = new THREE.Group();
      cannon.position.set(0, 0.08, 0.4);
      bay.add(cannon);

      const shroud = new THREE.Mesh(new THREE.BoxGeometry(0.26, 0.20, 1.45), gunMetal);
      const barrel = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.068, 1.85, 10), chromeMat);
      barrel.rotation.x = Math.PI / 2;
      barrel.position.set(0, 0, -1.15);
      const coil = new THREE.Mesh(new THREE.CylinderGeometry(0.085, 0.085, 0.25, 10), glowCyan);
      coil.rotation.x = Math.PI / 2;
      coil.position.set(0, 0, -1.85);
      cannon.add(shroud, barrel, coil);

      const muzzle = new THREE.Object3D();
      muzzle.position.set(0, 0, -2.15);
      cannon.add(muzzle);

      this.jetCannons.push({ bay, door, cannon, muzzle, sx });
    }

    // === 3. TRANSFORMER MECHA MODE: FOREARM-FOLDING LASER BLASTERS + 180° FOLDING 2.2m HAND-SWORD ===
    this.mechaWeapons = { left: null, right: null };
    for (const side of ['left', 'right']) {
      const sx = side === 'left' ? -1 : 1;
      const elbowPivot = mechaArms[side].elbowPivot;

      // A. Hinged Dorsal Forearm Armor Flap (folds outward 115° along precision pivot pin!)
      const blasterBay = new THREE.Group();
      blasterBay.position.set(sx * 0.18, -0.42, -0.14);
      elbowPivot.add(blasterBay);

      const dorsalFlapPivot = new THREE.Group();
      dorsalFlapPivot.position.set(sx * 0.08, 0.28, 0);
      const dorsalFlap = new THREE.Mesh(new THREE.BoxGeometry(0.10, 0.64, 0.26), bodyPaintMat);
      dorsalFlap.position.set(0, -0.32, 0);
      dorsalFlapPivot.add(dorsalFlap);
      blasterBay.add(dorsalFlapPivot);

      // Recessed Twin-Barrel Forearm Laser Blaster (slides forward along wrist/knuckle axis!)
      const blasterBarrelGroup = new THREE.Group();
      blasterBarrelGroup.position.set(0, 0.16, 0);
      const housing = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.42, 0.22), gunMetal);
      const mb1 = new THREE.Mesh(new THREE.CylinderGeometry(0.032, 0.035, 0.56, 8), chromeMat);
      mb1.position.set(0, -0.44, -0.05);
      const mb2 = new THREE.Mesh(new THREE.CylinderGeometry(0.032, 0.035, 0.56, 8), chromeMat);
      mb2.position.set(0, -0.44, 0.05);
      const tipGlow = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.09, 0.18), glowCyan);
      tipGlow.position.set(0, -0.74, 0);
      const muzzle = new THREE.Object3D();
      muzzle.position.set(0, -0.82, 0);
      blasterBarrelGroup.add(housing, mb1, mb2, tipGlow, muzzle);
      blasterBay.add(blasterBarrelGroup);

      // B. Primary Right Forearm-Folding 2.2m Energy Sword (Inner Housing Folds Out 180° over Fist!)
      let swordRig = null;
      if (side === 'right') {
        const swordMount = new THREE.Group();
        swordMount.position.set(0, -0.88, -0.16);
        elbowPivot.add(swordMount);

        // Inner forearm housing panel splits & folds outward 180° forward over the wrist/fist
        const foldHinge = new THREE.Group();
        foldHinge.rotation.x = Math.PI; // Stowed flush against inner forearm (+Y); unfolds 180° -> 0 (-Y/forward)!
        swordMount.add(foldHinge);

        const housingPanel = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.52, 0.12), trimMat);
        housingPanel.position.set(0, -0.22, 0.04);
        const hilt = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.46, 0.16), chromeMat);
        hilt.position.set(0, -0.26, -0.04);
        const guard = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.10, 0.22), gunMetal);
        guard.position.set(0, -0.48, -0.04);
        const emitter = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.08, 0.16), glowCrimson);
        emitter.position.set(0, -0.54, -0.04);

        // 2.2-Meter High-Contrast Cyan/Crimson Plasma-Edged Energy Blade!
        const bladePivot = new THREE.Group();
        bladePivot.position.set(0, -0.56, -0.04);
        const coreBlade = new THREE.Mesh(new THREE.BoxGeometry(0.06, 2.20, 0.16), glowCyan);
        coreBlade.position.set(0, -1.10, 0);
        const edgeBlade = new THREE.Mesh(new THREE.BoxGeometry(0.11, 2.24, 0.06), glowCrimson);
        edgeBlade.position.set(0, -1.10, -0.06);
        const bladeTip = new THREE.Mesh(new THREE.ConeGeometry(0.11, 0.34, 4), glowCyan);
        bladeTip.rotation.x = Math.PI;
        bladeTip.position.set(0, -2.35, 0);
        bladePivot.add(coreBlade, edgeBlade, bladeTip);

        const bladeLight = new THREE.PointLight('#38bdf8', 0, 8);
        bladeLight.position.set(0, -1.4, 0);
        bladePivot.add(bladeLight);

        foldHinge.add(housingPanel, hilt, guard, emitter, bladePivot);
        swordRig = { swordMount, foldHinge, bladePivot, bladeLight };

        // Sweeping Glowing Energy Slash Arc Trail (visible during 3-hit combo!)
        this.slashTrailMesh = new THREE.Mesh(
          new THREE.RingGeometry(1.4, 3.6, 24, 1, -Math.PI * 0.55, Math.PI * 1.1),
          new THREE.MeshBasicMaterial({ color: '#38bdf8', transparent: true, opacity: 0, side: THREE.DoubleSide })
        );
        this.slashTrailMesh.visible = false;
        this.scene.add(this.slashTrailMesh);
      }

      this.mechaWeapons[side] = { dorsalFlapPivot, blasterBarrelGroup, muzzle, swordRig, sx };
    }
  }

  toggleDeployed() {
    this.deployed = !this.deployed;
    if (!this.deployed) {
      this.swordDeployed = false;
    }
    return this.deployed;
  }

  setDeployed(val) {
    this.deployed = Boolean(val);
    if (!this.deployed) this.swordDeployed = false;
  }

  rechargeEnergy() {
    this.heat = 0;
  }

  /**
   * Triggers a sweeping Mecha Forearm-Folding Sword 3-Hit Combo Slash!
   */
  triggerSwordSlash(activeForm) {
    if (activeForm !== 'mecha') return false;
    if (this.slashTimer > 0.08) return false;
    this.deployed = true;
    this.swordDeployed = true;
    this.comboStep = (this.comboStep % 3) + 1;
    this.activeSlashType = this.comboStep;
    this.slashTimer = this.slashDuration;
    this.comboResetTimer = 1.4;
    this.slashHitDealt = false;
    this.telemetry.swordSwings += 1;
    return true;
  }

  /**
   * Main weapon update tick: 0.4s deployment servos, rapid-fire laser bolts, sword 3-hit combo,
   * and hit detection against Boss, Destructible Cover Pillars & Giant Bowling Pins!
   */
  update(dt, {
    activeForm,
    firing = false,
    physics,
    mechaArms,
    bossArena,
    onScore,
  }) {
    // Auto-deploy smoothly when firing!
    if (firing && !this.deployed) {
      this.deployed = true;
    }

    // 1. Advance 0.4-second Mechanical Servo Deployment Sequence
    const deployDir = this.deployed ? 1 : -1;
    this.deployT = THREE.MathUtils.clamp(this.deployT + (deployDir * dt) / this.deployDuration, 0, 1);
    const swordTarget = activeForm === 'mecha' && (this.swordDeployed || this.deployed) ? 1 : 0;
    const swordDir = swordTarget > this.swordT ? 1 : -1;
    this.swordT = THREE.MathUtils.clamp(this.swordT + (swordDir * dt) / this.deployDuration, 0, 1);

    // Smooth ease-in-out
    const dEase = this.deployT * this.deployT * (3 - 2 * this.deployT);
    const sEase = this.swordT * this.swordT * (3 - 2 * this.swordT);

    // 2. Animate Form-Specific Weapon Assemblies
    // Car Mode: Slide hood hatches outward & elevate dual-barrel laser turrets with slight tracking!
    if (this.carTurrets) {
      const carVis = activeForm === 'car' && dEase > 0.01;
      for (const ct of this.carTurrets) {
        ct.bay.visible = activeForm === 'car';
        ct.hatch.position.x = ct.sx * 0.24 * dEase;
        ct.elevator.position.y = THREE.MathUtils.lerp(-0.20, 0.16, dEase);
        ct.elevator.visible = carVis;
        if (bossArena && bossArena.active && !bossArena.defeated) {
          // Subtle gimbal pitch/yaw tracking toward Boss when in Arena!
          const toBoss = bossArena.position.clone().sub(physics.position);
          if (toBoss.length() < 190) {
            const invQ = physics.quaternion.clone().invert();
            const loc = toBoss.applyQuaternion(invQ);
            ct.gimbal.rotation.y = THREE.MathUtils.clamp(Math.atan2(-loc.x, -loc.z), -0.35, 0.35);
            ct.gimbal.rotation.x = THREE.MathUtils.clamp(Math.atan2(loc.y, Math.max(4, -loc.z)), -0.25, 0.38);
          } else {
            ct.gimbal.rotation.set(0, 0, 0);
          }
        } else {
          ct.gimbal.rotation.set(0, 0, 0);
        }
      }
    }

    // Jet Mode: Open under-wing bay doors & extend twin high-velocity wing-root laser cannons!
    if (this.jetCannons) {
      for (const jc of this.jetCannons) {
        jc.bay.visible = activeForm === 'jet';
        jc.door.rotation.z = jc.sx * -1.45 * dEase;
        jc.cannon.position.y = THREE.MathUtils.lerp(0.10, -0.20, dEase);
        jc.cannon.position.z = THREE.MathUtils.lerp(0.45, -0.15, dEase);
        jc.cannon.visible = activeForm === 'jet' && dEase > 0.02;
      }
    }

    // Mecha Mode: Hinge dorsal forearm armor plates outward 115° + Fold 180° Forearm Hand-Sword!
    if (this.mechaWeapons) {
      for (const side of ['left', 'right']) {
        const mw = this.mechaWeapons[side];
        if (!mw) continue;
        // Dorsal forearm plate hinges outward 115° (~2.0 rad) cleanly along pivot pin!
        mw.dorsalFlapPivot.rotation.z = mw.sx * -2.0 * dEase;
        // Twin forearm laser barrels slide forward along wrist/knuckle axis
        mw.blasterBarrelGroup.position.y = THREE.MathUtils.lerp(0.18, -0.36, dEase);
        mw.blasterBarrelGroup.visible = activeForm === 'mecha' && dEase > 0.02;

        if (mw.swordRig) {
          // Inner housing panel splits & folds outward 180° (π -> 0) over fist, then ignites 2.2m plasma blade!
          mw.swordRig.foldHinge.rotation.x = (1 - sEase) * Math.PI;
          const bladeExtend = THREE.MathUtils.clamp((sEase - 0.35) / 0.65, 0, 1);
          mw.swordRig.bladePivot.scale.set(1, Math.max(0.001, bladeExtend), 1);
          mw.swordRig.bladePivot.visible = activeForm === 'mecha' && bladeExtend > 0.02;
          mw.swordRig.bladeLight.intensity = activeForm === 'mecha' ? bladeExtend * 3.2 : 0;
        }
      }
    }

    // 3. Mecha 3-Hit Combo Sword Slash Animation, Energy Trail & Melee Hitbox!
    let swordDamageEvent = null;
    if (this.comboResetTimer > 0) {
      this.comboResetTimer = Math.max(0, this.comboResetTimer - dt);
      if (this.comboResetTimer <= 0) this.comboStep = 0;
    }

    if (this.slashTimer > 0) {
      this.slashTimer = Math.max(0, this.slashTimer - dt);
      const u = 1.0 - this.slashTimer / this.slashDuration;
      // Override right Mecha arm rotation during active slash arc for unmistakable visual swing!
      if (activeForm === 'mecha' && mechaArms?.right) {
        const armR = mechaArms.right;
        if (this.activeSlashType === 1) {
          // Hit 1: High-right to low-left diagonal cleave
          armR.shoulderPivot.rotation.x = THREE.MathUtils.lerp(-1.95, 0.85, u);
          armR.shoulderPivot.rotation.z = THREE.MathUtils.lerp(0.85, -0.75, u);
          armR.elbowPivot.rotation.x = 0.22;
        } else if (this.activeSlashType === 2) {
          // Hit 2: Reverse low-left to high-right upward slash
          armR.shoulderPivot.rotation.x = THREE.MathUtils.lerp(0.75, -1.75, u);
          armR.shoulderPivot.rotation.z = THREE.MathUtils.lerp(-0.80, 0.95, u);
          armR.elbowPivot.rotation.x = 0.18;
        } else {
          // Hit 3: Heavy overhead crushing slam!
          armR.shoulderPivot.rotation.x = THREE.MathUtils.lerp(-2.55, 1.05, u);
          armR.shoulderPivot.rotation.z = 0.05;
          armR.elbowPivot.rotation.x = 0.12;
        }
      }

      // Position glowing energy slash arc right in front of the Mecha!
      if (this.slashTrailMesh) {
        const fwd = new THREE.Vector3(0, 0, -1).applyQuaternion(physics.quaternion);
        this.slashTrailMesh.visible = true;
        this.slashTrailMesh.position.copy(physics.position).addScaledVector(fwd, 2.4).add(new THREE.Vector3(0, 0.85, 0));
        this.slashTrailMesh.quaternion.copy(physics.quaternion);
        this.slashTrailMesh.rotateX(Math.PI / 2 + (this.activeSlashType === 1 ? 0.45 : this.activeSlashType === 2 ? -0.45 : 1.15));
        this.slashTrailMesh.rotateZ((u - 0.5) * 1.4);
        this.slashTrailMesh.material.color.set(this.activeSlashType === 3 ? '#f43f5e' : '#38bdf8');
        this.slashTrailMesh.material.opacity = Math.sin(u * Math.PI) * 0.9;
      }

      // Execute Melee Cleave Hitbox at midpoint of slash (huge damage + impulse knockback!)
      if (!this.slashHitDealt && u >= 0.35) {
        this.slashHitDealt = true;
        const fwd = new THREE.Vector3(0, 0, -1).applyQuaternion(physics.quaternion);
        const hitOrigin = physics.position.clone().addScaledVector(fwd, 4.2).add(new THREE.Vector3(0, 0.8, 0));
        const meleeDmg = this.activeSlashType === 3 ? 155 : 95;
        const hitRadius = 8.5;

        // Hit Boss!
        if (bossArena && bossArena.active && !bossArena.defeated) {
          const bossRes = bossArena.applyDamageAtPoint(hitOrigin, hitRadius + 4.5, meleeDmg, 'melee');
          if (bossRes.hit) {
            swordDamageEvent = bossRes;
            if (onScore) onScore(bossRes.critical ? 400 : 250);
          }
        }
        // Cleave Destructible Arena Cover Pillars!
        for (const pil of this.facility.bossArena.coverPillars) {
          if (!pil.destroyed && Math.hypot(pil.x - hitOrigin.x, pil.z - hitOrigin.z) < hitRadius + pil.r) {
            if (this.facility.damageCoverPillar(pil, meleeDmg) && onScore) onScore(150);
          }
        }
        // Knock Giant Bowling Pins flying!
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

    // 4. Rapid-Fire Laser Blasters (Left Click / Enter / Joy-Con ZR) with Recoil & Dynamic Muzzle Flash!
    if (this.fireCooldown > 0) this.fireCooldown = Math.max(0, this.fireCooldown - dt);
    this.heat = Math.max(0, this.heat - 24 * dt);

    if (firing && this.deployT > 0.55 && this.fireCooldown <= 0 && this.heat < 98) {
      this.fireCooldown = this.fireInterval;
      this.heat = Math.min(100, this.heat + 3.2);
      this.muzzleFlashTimer = 0.06;
      this.telemetry.shotsFired += 1;

      const fwd = new THREE.Vector3(0, 0, -1).applyQuaternion(physics.quaternion).normalize();
      // Aim subtly toward Boss if facing within ~28° cone in Arena!
      let aimDir = fwd.clone();
      if (bossArena && bossArena.active && !bossArena.defeated) {
        const bossAimPt = bossArena.getAimTargetWorld();
        const toBoss = bossAimPt.clone().sub(physics.position);
        const dist = toBoss.length();
        if (dist < 220 && toBoss.normalize().dot(fwd) > 0.86) {
          aimDir.copy(toBoss);
        }
      }

      // Collect live world muzzle origins for active form!
      const muzzles = [];
      if (activeForm === 'car' && this.carTurrets) {
        for (const ct of this.carTurrets) {
          const wp = new THREE.Vector3();
          ct.muzzle.getWorldPosition(wp);
          muzzles.push(wp);
        }
      } else if (activeForm === 'jet' && this.jetCannons) {
        for (const jc of this.jetCannons) {
          const wp = new THREE.Vector3();
          jc.muzzle.getWorldPosition(wp);
          muzzles.push(wp);
        }
      } else if (activeForm === 'mecha' && this.mechaWeapons) {
        // Raise left/right forearm slightly forward while firing blasters!
        for (const side of ['left', 'right']) {
          if (side === 'right' && this.slashTimer > 0) continue;
          const mw = this.mechaWeapons[side];
          if (mechaArms?.[side]) {
            mechaArms[side].shoulderPivot.rotation.x = -1.35;
            mechaArms[side].elbowPivot.rotation.x = 0.12;
          }
          mw.muzzle.updateWorldMatrix(true, false);
          const wp = new THREE.Vector3();
          mw.muzzle.getWorldPosition(wp);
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

      // Subtle authentic physical recoil impulse!
      const recoilDv = (activeForm === 'jet' ? 0.12 : 0.22) * (1497 / Math.max(450, physics.mass));
      physics.velocity.addScaledVector(aimDir, -recoilDv);
    }

    if (this.muzzleFlashTimer > 0) {
      this.muzzleFlashTimer = Math.max(0, this.muzzleFlashTimer - dt);
      if (this.muzzleFlashTimer <= 0) this.muzzleLight.intensity = 0;
    }

    // 5. Advance Laser Bolts & Perform Hit Detection
    let boltBossHit = null;
    for (let i = this.bolts.length - 1; i >= 0; i--) {
      const b = this.bolts[i];
      b.life -= dt;
      b.pos.addScaledVector(b.vel, dt);
      b.mesh.position.copy(b.pos);

      let remove = b.life <= 0;

      // Ground impact
      if (!remove) {
        const surf = this.facility.sampleSupportSurface(b.pos.x, b.pos.y, b.pos.z);
        if (b.pos.y <= surf.height) remove = true;
      }

      // Boss hit detection (armor plates + shoulder reactor weak points + body!)
      if (!remove && bossArena && bossArena.active && !bossArena.defeated) {
        const hitRes = bossArena.applyDamageAtPoint(b.pos, 3.2, b.damage, 'laser');
        if (hitRes.hit) {
          boltBossHit = hitRes;
          if (onScore) onScore(hitRes.critical ? 120 : 40);
          remove = true;
        }
      }

      // Destructible Cover Pillars
      if (!remove) {
        for (const pil of this.facility.bossArena.coverPillars) {
          if (!pil.destroyed && b.pos.y <= pil.h && Math.hypot(b.pos.x - pil.x, b.pos.z - pil.z) <= pil.r + 0.8) {
            if (this.facility.damageCoverPillar(pil, b.damage) && onScore) onScore(100);
            remove = true;
            break;
          }
        }
      }

      // Giant Bowling Pins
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
    this.telemetry.deployPct = Math.round(this.deployT * 100);
    this.telemetry.swordDeployed = this.swordT > 0.5;
    this.telemetry.comboStep = this.comboStep;
    this.telemetry.slashing = this.slashTimer > 0;
    this.telemetry.activeBolts = this.bolts.length;
    this.telemetry.heatPct = Math.round(this.heat);

    return {
      bossHit: swordDamageEvent || boltBossHit,
      slashing: this.slashTimer > 0,
    };
  }
}
