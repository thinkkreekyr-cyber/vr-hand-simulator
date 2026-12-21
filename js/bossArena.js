import * as THREE from 'three';
import { smoothBox } from './smoothGeometry.js';

/**
 * Colossal Multi-Phase Cyber-Mechanical Boss ("OMEGA-TITAN MK-IV" Siege Mech / Gunship):
 *   - Located inside the 250m Boss Battle Arena (cx=760, cz=840).
 *   - 8 Individually Destructible Armor Plates & Turret Pods + 2 Exposed Shoulder Reactor Weak-Points (2.5x Crit!).
 *   - Multi-Phase AI:
 *       * Phase 1 (100% -> 66% HP): Siege Walker — Telegraphed Twin Laser Barrages + Ground-Slam Shockwaves.
 *       * Phase 2 (66% -> 33% HP): Sweeping Plasma Beam — 140° sweeping beam (jump over in Mecha, outrun in Car, barrel-roll in Jet!).
 *       * Phase 3 (33% -> 0% HP): Airborne Gunship Hover (y = 24m) — Aerial volleys & elevated beams for Jet dogfights & Mecha hover duels!
 *   - Staggered Stun Windows (3.5s, 2x bonus damage) whenever an armor cluster / reactor core breaks.
 *   - Clean Non-Cluttered Core Overload Victory Sequence (zero smoke!) + Escalating Difficulty Tier Rematch!
 */
export class OmegaTitanBoss {
  constructor(scene, facility) {
    this.scene = scene;
    this.facility = facility;

    const ba = facility.bossArena;
    this.arenaCenter = new THREE.Vector3(ba.cx, 0, ba.cz);
    this.arenaRadius = ba.radius;

    this.tier = 1;
    this.active = true;
    this.defeated = false;
    this.maxHp = 2400;
    this.hp = 2400;
    this.phase = 1;           // 1, 2, 3
    this.stunTimer = 0;       // Staggered stun window (3.5s)
    this.victoryTimer = 0;

    this.position = new THREE.Vector3(ba.cx, 0, ba.cz);
    this.yaw = 0;
    this.hoverY = 0;

    // Attack State Machine
    this.attackState = 'IDLE'; // 'IDLE' | 'TELEGRAPH_LASER' | 'FIRE_LASER' | 'TELEGRAPH_BEAM' | 'SWEEP_BEAM' | 'TELEGRAPH_SLAM'
    this.stateTimer = 2.0;
    this.beamSweepYaw = 0;
    this.bossBolts = [];
    this.fallingArmor = [];
    this._shockwaveTimer = 0;
    this._shockwaveRadius = 0;
    this._playerHitCooldown = 0;

    // Player Shield HP inside Boss Arena (recharges on green Energy Pads or out of combat!)
    this.playerShield = 100;
    this.maxPlayerShield = 100;

    // Destructible Armor Plates & Weak Points
    this.armorPlates = [];
    this.weakPoints = [];

    this._buildBossRig();
  }

  _buildBossRig() {
    this.root = new THREE.Group();
    this.root.position.copy(this.position);
    this.scene.add(this.root);

    const chassisMat = new THREE.MeshStandardMaterial({ color: '#1e293b', roughness: 0.42, metalness: 0.78 });
    const armorMat = new THREE.MeshStandardMaterial({ color: '#334155', roughness: 0.35, metalness: 0.72 });
    const accentRed = new THREE.MeshStandardMaterial({ color: '#dc2626', emissive: '#dc2626', emissiveIntensity: 0.75, roughness: 0.25 });
    const coreMat = new THREE.MeshStandardMaterial({ color: '#fbbf24', emissive: '#f59e0b', emissiveIntensity: 1.8, roughness: 0.15 });
    const cyanGlow = new THREE.MeshBasicMaterial({ color: '#38bdf8', transparent: true, opacity: 0.85 });

    // Articulated Heavy Siege Legs
    this.legsGroup = new THREE.Group();
    this.root.add(this.legsGroup);
    for (const sx of [-3.4, 3.4]) {
      const leg = new THREE.Mesh(smoothBox(2.4, 7.2, 2.8), chassisMat);
      leg.position.set(sx, 3.6, 0);
      const foot = new THREE.Mesh(smoothBox(3.2, 1.2, 4.4), armorMat);
      foot.position.set(sx, 0.6, 0);
      this.legsGroup.add(leg, foot);
    }

    // Rotating Upper Siege Torso
    this.torsoPivot = new THREE.Group();
    this.torsoPivot.position.set(0, 8.2, 0);
    this.root.add(this.torsoPivot);

    const coreBody = new THREE.Mesh(smoothBox(7.2, 6.2, 5.2), chassisMat);
    coreBody.position.set(0, 2.2, 0);
    this.torsoPivot.add(coreBody);

    // Central Chest Reactor Core (Weak Point — exposed once Front Chest Armor breaks!)
    this.chestCoreMesh = new THREE.Mesh(new THREE.OctahedronGeometry(1.55, 1), coreMat);
    this.chestCoreMesh.position.set(0, 2.6, 2.65);
    this.torsoPivot.add(this.chestCoreMesh);
    this.weakPoints.push({ id: 'chestCore', mesh: this.chestCoreMesh, radius: 2.5, mult: 2.5, intact: true });

    // Glowing Eye Visor Head
    const head = new THREE.Mesh(smoothBox(3.2, 2.2, 3.0), chassisMat);
    head.position.set(0, 6.4, 0.4);
    this.eyeVisor = new THREE.Mesh(smoothBox(2.6, 0.65, 0.35), accentRed);
    this.eyeVisor.position.set(0, 6.5, 1.95);
    this.torsoPivot.add(head, this.eyeVisor);

    // Shoulder Reactor Cores (Weak Points L & R — 2.5x Critical Damage!)
    for (const sx of [-4.6, 4.6]) {
      const tag = sx < 0 ? 'L' : 'R';
      const reactor = new THREE.Mesh(new THREE.CylinderGeometry(1.15, 1.15, 2.4, 28), coreMat);
      reactor.position.set(sx, 5.6, 0);
      this.torsoPivot.add(reactor);
      this.weakPoints.push({ id: `shoulderCore${tag}`, mesh: reactor, radius: 2.4, mult: 2.5, intact: true });
    }

    // Dual Heavy Siege Cannon Arms
    this.armMuzzles = [];
    for (const sx of [-5.6, 5.6]) {
      const arm = new THREE.Mesh(smoothBox(2.2, 2.4, 6.4), chassisMat);
      arm.position.set(sx, 2.0, 2.2);
      const barrel = new THREE.Mesh(new THREE.CylinderGeometry(0.55, 0.65, 3.8, 28), accentRed);
      barrel.rotation.x = Math.PI / 2;
      barrel.position.set(sx, 2.0, 6.2);
      const muz = new THREE.Object3D();
      muz.position.set(sx, 2.0, 8.2);
      this.torsoPivot.add(arm, barrel, muz);
      this.armMuzzles.push(muz);
    }

    // Dorsal Hover Gunship Thrusters (ignite in Phase 3!)
    this.hoverFlames = [];
    for (const sx of [-2.4, 2.4]) {
      const cone = new THREE.Mesh(new THREE.ConeGeometry(1.1, 4.8, 12), cyanGlow);
      cone.rotation.x = Math.PI;
      cone.position.set(sx, -2.5, -2.8);
      cone.visible = false;
      this.torsoPivot.add(cone);
      this.hoverFlames.push(cone);
    }

    // 8 Individually Destructible Omni-Planar Armor Plates & Turret Pods!
    const plateSpecs = [
      { id: 'frontChestArmor',    pos: [ 0.0, 2.6,  3.15], size: [4.8, 3.6, 0.7], hp: 220 },
      { id: 'leftShoulderArmor',  pos: [-4.9, 5.6,  0.40], size: [2.6, 2.8, 3.6], hp: 180 },
      { id: 'rightShoulderArmor', pos: [ 4.9, 5.6,  0.40], size: [2.6, 2.8, 3.6], hp: 180 },
      { id: 'leftArmPod',         pos: [-6.4, 2.4,  2.60], size: [1.5, 2.6, 4.2], hp: 170 },
      { id: 'rightArmPod',        pos: [ 6.4, 2.4,  2.60], size: [1.5, 2.6, 4.2], hp: 170 },
      { id: 'backThrusterShield', pos: [ 0.0, 2.8, -3.10], size: [5.6, 4.2, 0.8], hp: 200 },
      { id: 'headCrown',          pos: [ 0.0, 7.9,  0.30], size: [3.6, 0.9, 3.4], hp: 150 },
      { id: 'legGuard',           pos: [ 0.0, -3.4, 1.80], size: [8.4, 2.2, 0.9], hp: 200 },
    ];
    for (const ps of plateSpecs) {
      const mesh = new THREE.Mesh(smoothBox(ps.size[0], ps.size[1], ps.size[2]), armorMat.clone());
      mesh.position.set(ps.pos[0], ps.pos[1], ps.pos[2]);
      this.torsoPivot.add(mesh);
      this.armorPlates.push({
        ...ps,
        maxHp: ps.hp,
        hp: ps.hp,
        broken: false,
        mesh,
        homePos: mesh.position.clone(),
        homeQuat: mesh.quaternion.clone(),
      });
    }

    // Sweeping Plasma Beam Mesh (Telegraph Line + Active Beam!)
    this.beamGroup = new THREE.Group();
    this.beamGroup.position.set(0, 2.6, 2.8);
    this.torsoPivot.add(this.beamGroup);

    this.beamTelegraphMat = new THREE.MeshBasicMaterial({ color: '#fbbf24', transparent: true, opacity: 0.45 });
    this.beamActiveMat = new THREE.MeshBasicMaterial({ color: '#ef4444', transparent: true, opacity: 0.92 });
    const bGeo = new THREE.CylinderGeometry(0.65, 0.65, 115, 28);
    bGeo.rotateX(Math.PI / 2);
    bGeo.translate(0, 0, 57.5);
    this.beamMesh = new THREE.Mesh(bGeo, this.beamTelegraphMat);
    this.beamMesh.visible = false;
    this.beamGroup.add(this.beamMesh);

    // Expanding Ground-Slam Shockwave Ring (jump over in Mecha, fly over in Jet, outrun in Car!)
    this.slamRing = new THREE.Mesh(
      new THREE.RingGeometry(1.0, 3.4, 48),
      new THREE.MeshBasicMaterial({ color: '#ef4444', transparent: true, opacity: 0, side: THREE.DoubleSide })
    );
    this.slamRing.rotation.x = -Math.PI / 2;
    this.slamRing.visible = false;
    this.scene.add(this.slamRing);

    // Clean Cyan-Gold Core Overload Victory Ring (zero smoke!)
    this.overloadSphere = new THREE.Mesh(
      new THREE.SphereGeometry(2.5, 28, 20),
      new THREE.MeshBasicMaterial({ color: '#38bdf8', transparent: true, opacity: 0, wireframe: true })
    );
    this.overloadSphere.visible = false;
    this.scene.add(this.overloadSphere);

    this._bossBoltGeo = new THREE.SphereGeometry(0.65, 28, 20);
    this._bossBoltMat = new THREE.MeshBasicMaterial({ color: '#f97316' });
  }

  getAimTargetWorld() {
    const wp = new THREE.Vector3();
    this.chestCoreMesh.getWorldPosition(wp);
    return wp;
  }

  getIntactArmorCount() {
    return this.armorPlates.filter((p) => !p.broken).length;
  }

  /** Respawns / Rematches OMEGA-TITAN MK-IV at next difficulty tier & regenerates Arena cover pillars! */
  respawnRematch(nextTier = null) {
    this.tier = nextTier !== null ? nextTier : (this.defeated ? this.tier + 1 : this.tier);
    this.formsUsed = new Set(); this.tagTeam = null;
    this.maxHp = Math.round(2400 * (1 + (this.tier - 1) * 0.45));
    this.hp = this.maxHp;
    this.phase = 1;
    this.defeated = false;
    this.stunTimer = 0;
    this.victoryTimer = 0;
    this.attackState = 'IDLE';
    this.stateTimer = 1.6;
    this.hoverY = 0;
    this.position.copy(this.arenaCenter);
    this.root.position.copy(this.position);
    this.root.visible = true;
    this.torsoPivot.rotation.set(0, 0, 0);
    this.torsoPivot.position.y = 8.2;
    this.beamMesh.visible = false;
    this.overloadSphere.visible = false;
    this.playerShield = this.maxPlayerShield;

    // Reattach & restore all 8 destructible armor plates
    for (const p of this.armorPlates) {
      p.broken = false;
      p.hp = Math.round(p.maxHp * (1 + (this.tier - 1) * 0.25));
      this.torsoPivot.add(p.mesh);
      p.mesh.position.copy(p.homePos);
      p.mesh.quaternion.copy(p.homeQuat);
      p.mesh.visible = true;
    }
    this.fallingArmor = [];
    for (const b of this.bossBolts) this.scene.remove(b.mesh);
    this.bossBolts = [];
    this.facility.regenerateArenaCoverPillars();
    return this.tier;
  }

  /**
   * Omni-Planar Hit Detection: checks Destructible Armor Plates first, then 2.5x Critical Weak Points, then Core Body!
   */
  applyDamageAtPoint(worldPt, hitRadius, baseDmg, source = 'laser') {
    if (this.defeated) return { hit: false };
    (this.formsUsed ||= new Set()).add(this._curForm || 'car'); // for the tag-team bonus

    const stunBonus = this.stunTimer > 0 ? 2.0 : 1.0;

    // 1. Check 8 Destructible Armor Plates
    for (const p of this.armorPlates) {
      if (p.broken) continue;
      p.mesh.updateWorldMatrix(true, false);
      const wp = new THREE.Vector3();
      p.mesh.getWorldPosition(wp);
      if (wp.distanceTo(worldPt) <= hitRadius + 3.0) {
        const dmg = Math.round(baseDmg * stunBonus);
        p.hp -= dmg;
        this.hp = Math.max(0, this.hp - Math.round(dmg * 0.85));
        let armorBroken = false;
        if (p.hp <= 0) {
          this._breakArmorPlate(p);
          armorBroken = true;
        }
        const defeatedNow = this._checkPhaseAndDefeat();
        return { hit: true, critical: false, armorBroken, partId: p.id, dmg, defeatedNow };
      }
    }

    // 2. Check Exposed Shoulder & Chest Reactor Weak Points (2.5x Critical Damage!)
    for (const wpObj of this.weakPoints) {
      wpObj.mesh.updateWorldMatrix(true, false);
      const wp = new THREE.Vector3();
      wpObj.mesh.getWorldPosition(wp);
      if (wp.distanceTo(worldPt) <= hitRadius + wpObj.radius) {
        const dmg = Math.round(baseDmg * wpObj.mult * stunBonus);
        this.hp = Math.max(0, this.hp - dmg);
        const defeatedNow = this._checkPhaseAndDefeat();
        return { hit: true, critical: true, armorBroken: false, partId: wpObj.id, dmg, defeatedNow };
      }
    }

    // 3. General Siege Chassis Torso/Legs Body Hit
    const bossCenter = this.position.clone().add(new THREE.Vector3(0, 8.5, 0));
    if (bossCenter.distanceTo(worldPt) <= hitRadius + 6.5) {
      const dmg = Math.round(baseDmg * stunBonus);
      this.hp = Math.max(0, this.hp - dmg);
      const defeatedNow = this._checkPhaseAndDefeat();
      return { hit: true, critical: false, armorBroken: false, partId: 'chassis', dmg, defeatedNow };
    }

    return { hit: false };
  }

  _breakArmorPlate(p) {
    p.broken = true;
    p.mesh.updateWorldMatrix(true, false);
    const wp = new THREE.Vector3();
    const wq = new THREE.Quaternion();
    p.mesh.getWorldPosition(wp);
    p.mesh.getWorldQuaternion(wq);
    this.scene.add(p.mesh);
    p.mesh.position.copy(wp);
    p.mesh.quaternion.copy(wq);
    const out = wp.clone().sub(this.position).setY(0.6).normalize();
    this.fallingArmor.push({
      mesh: p.mesh,
      vel: out.multiplyScalar(14).add(new THREE.Vector3(0, 7, 0)),
      angVel: new THREE.Vector3(4, 5, 3),
      life: 4.5,
    });
    // Breaking every 2nd armor plate triggers a dramatic 3.5-second STAGGERED STUN window!
    const brokenCount = this.armorPlates.filter((x) => x.broken).length;
    if (brokenCount % 2 === 1 && this.stunTimer <= 0) {
      this.stunTimer = 3.5;
      this.attackState = 'IDLE';
      this.beamMesh.visible = false;
    }
  }

  _checkPhaseAndDefeat() {
    const hpFrac = this.hp / this.maxHp;
    if (hpFrac <= 0 && !this.defeated) {
      this.defeated = true;
      // Tag-team bonus: beat it using more than one form (car / jet / mecha) in the same fight.
      const n = this.formsUsed?.size || 1;
      this.tagTeam = n >= 2 ? { forms: [...this.formsUsed], bonus: (n === 3 ? 6000 : 2500) * this.tier } : null;
      this.victoryTimer = 2.4;
      this.beamMesh.visible = false;
      this.overloadSphere.visible = true;
      this.overloadSphere.position.copy(this.position).add(new THREE.Vector3(0, 10, 0));
      this.overloadSphere.scale.setScalar(1.0);
      return true;
    }
    if (hpFrac <= 0.33) this.phase = 3;
    else if (hpFrac <= 0.66) this.phase = 2;
    else this.phase = 1;
    return false;
  }

  update(dt, playerPos, playerVel, playerForm) {
    this._curForm = playerForm;
    // Update tumbling broken Boss armor shards
    for (let i = this.fallingArmor.length - 1; i >= 0; i--) {
      const sh = this.fallingArmor[i];
      sh.life -= dt;
      sh.vel.y -= 9.81 * dt;
      sh.mesh.position.addScaledVector(sh.vel, dt);
      sh.mesh.rotation.x += sh.angVel.x * dt;
      sh.mesh.rotation.y += sh.angVel.y * dt;
      if (sh.mesh.position.y < 0.4) {
        sh.mesh.position.y = 0.4;
        sh.vel.y = Math.abs(sh.vel.y) * 0.3;
        sh.vel.x *= 0.85;
        sh.vel.z *= 0.85;
      }
      if (sh.life <= 0) {
        sh.mesh.visible = false;
        this.fallingArmor.splice(i, 1);
      }
    }

    // Victory Core Overload Collapse Sequence (clean cyan-gold sphere expansion, zero smoke!)
    if (this.defeated) {
      if (this.victoryTimer > 0) {
        this.victoryTimer = Math.max(0, this.victoryTimer - dt);
        const u = 1.0 - this.victoryTimer / 2.4;
        this.overloadSphere.scale.setScalar(1.0 + u * 14.0);
        this.overloadSphere.material.opacity = (1 - u) * 0.9;
        this.root.position.y = Math.max(-10, this.position.y - u * 6.0);
        if (this.victoryTimer <= 0) {
          this.root.visible = false;
          this.overloadSphere.visible = false;
        }
      }
      return this.getTelemetry(playerPos);
    }

    const distToPlayer = Math.hypot(playerPos.x - this.arenaCenter.x, playerPos.z - this.arenaCenter.z);
    const playerInArena = distToPlayer <= this.arenaRadius + 55;
    if (this._playerHitCooldown > 0) this._playerHitCooldown = Math.max(0, this._playerHitCooldown - dt);

    // Passive shield regen outside Arena
    if (!playerInArena) {
      this.playerShield = Math.min(this.maxPlayerShield, this.playerShield + 12 * dt);
    }

    // Energy Recharge Pads refill player shield instantly!
    if (this.facility.checkArenaRechargePads(dt, playerPos)) {
      this.playerShield = this.maxPlayerShield;
    }

    // Phase 3 Airborne Gunship Hover Altitude (y = 24m!)
    const targetHoverY = this.phase === 3 && this.stunTimer <= 0 ? 22.0 : 0.0;
    this.hoverY = THREE.MathUtils.lerp(this.hoverY, targetHoverY, 1 - Math.exp(-2.2 * dt));
    this.position.y = this.hoverY;
    this.root.position.copy(this.position);
    for (const fl of this.hoverFlames) {
      fl.visible = this.hoverY > 1.5;
      if (fl.visible) fl.scale.set(1, 0.85 + Math.random() * 0.4, 1);
    }

    // Staggered Stun Window (kneeling pose, glowing exposed core, pauses attacks!)
    if (this.stunTimer > 0) {
      this.stunTimer = Math.max(0, this.stunTimer - dt);
      this.torsoPivot.position.y = THREE.MathUtils.lerp(this.torsoPivot.position.y, 5.8, 8 * dt);
      this.torsoPivot.rotation.x = THREE.MathUtils.lerp(this.torsoPivot.rotation.x, 0.35, 8 * dt);
      this.beamMesh.visible = false;
      this.chestCoreMesh.rotation.y += dt * 6.0;
      return this.getTelemetry(playerPos);
    }
    this.torsoPivot.position.y = THREE.MathUtils.lerp(this.torsoPivot.position.y, 8.2, 6 * dt);
    this.torsoPivot.rotation.x = THREE.MathUtils.lerp(this.torsoPivot.rotation.x, 0, 6 * dt);
    this.chestCoreMesh.rotation.y += dt * 2.2;

    if (!playerInArena) {
      this.beamMesh.visible = false;
      return this.getTelemetry(playerPos);
    }

    // Track player yaw smoothly
    const desiredYaw = Math.atan2(playerPos.x - this.position.x, playerPos.z - this.position.z);
    if (this.attackState !== 'SWEEP_BEAM') {
      let diff = desiredYaw - this.yaw;
      while (diff > Math.PI) diff -= Math.PI * 2;
      while (diff < -Math.PI) diff += Math.PI * 2;
      this.yaw += THREE.MathUtils.clamp(diff, -1.6 * dt, 1.6 * dt);
      this.root.rotation.y = this.yaw;
    }

    // Escalating Attack Cadence per Tier & Phase
    const speedMult = 1.0 + (this.tier - 1) * 0.22 + (this.phase - 1) * 0.18;
    this.stateTimer -= dt * speedMult;

    if (this.attackState === 'IDLE' && this.stateTimer <= 0) {
      // Pick next telegraphed attack based on Phase
      const r = Math.random();
      if (this.phase >= 2 && r < 0.42) {
        this.attackState = 'TELEGRAPH_BEAM';
        this.stateTimer = 1.35;
        this.beamSweepYaw = -0.65;
        this.beamMesh.material = this.beamTelegraphMat;
        this.beamMesh.scale.set(0.35, 0.35, 1);
        this.beamMesh.visible = true;
      } else if (this.phase < 3 && r < 0.72) {
        this.attackState = 'TELEGRAPH_SLAM';
        this.stateTimer = 1.1;
      } else {
        this.attackState = 'TELEGRAPH_LASER';
        this.stateTimer = 0.75;
      }
    } else if (this.attackState === 'TELEGRAPH_LASER' && this.stateTimer <= 0) {
      // Fire twin dodgable plasma barrage!
      for (const muz of this.armMuzzles) {
        const origin = new THREE.Vector3();
        muz.getWorldPosition(origin);
        const dir = playerPos.clone().add(new THREE.Vector3(0, 1.2, 0)).sub(origin).normalize();
        const mesh = new THREE.Mesh(this._bossBoltGeo, this._bossBoltMat);
        mesh.position.copy(origin);
        this.scene.add(mesh);
        this.bossBolts.push({ mesh, pos: origin, vel: dir.multiplyScalar(78 + this.tier * 8), life: 3.2 });
      }
      this.attackState = 'IDLE';
      this.stateTimer = 1.65;
    } else if (this.attackState === 'TELEGRAPH_BEAM') {
      // Aim sweeping beam start line & pitch down slightly toward arena floor!
      this.beamGroup.rotation.set(this.phase === 3 ? 0.28 : 0.08, this.beamSweepYaw, 0, 'YXZ');
      if (this.stateTimer <= 0) {
        this.attackState = 'SWEEP_BEAM';
        this.stateTimer = 2.4;
        this.beamMesh.material = this.beamActiveMat;
        this.beamMesh.scale.set(1.35, 1.35, 1);
      }
    } else if (this.attackState === 'SWEEP_BEAM') {
      // Sweep 140° plasma beam cleanly across the arena (jump over in Mecha, outrun in Car, barrel-roll in Jet!)
      this.beamSweepYaw += 1.05 * dt;
      this.beamGroup.rotation.set(this.phase === 3 ? 0.26 : 0.07, this.beamSweepYaw, 0, 'YXZ');
      const beamOrigin = new THREE.Vector3();
      this.beamGroup.getWorldPosition(beamOrigin);
      const beamDir = new THREE.Vector3(0, 0, 1).applyQuaternion(this.beamGroup.getWorldQuaternion(new THREE.Quaternion())).normalize();
      const toPlayer = playerPos.clone().sub(beamOrigin);
      const proj = toPlayer.dot(beamDir);
      if (proj > 4 && proj < 115) {
        const perpDist = toPlayer.clone().addScaledVector(beamDir, -proj).length();
        if (perpDist < 2.6 && this._playerHitCooldown <= 0) {
          this.playerShield = Math.max(0, this.playerShield - 14);
          this._playerHitCooldown = 0.65;
          playerVel.addScaledVector(beamDir, 12);
        }
      }
      if (this.stateTimer <= 0) {
        this.beamMesh.visible = false;
        this.attackState = 'IDLE';
        this.stateTimer = 1.85;
      }
    } else if (this.attackState === 'TELEGRAPH_SLAM' && this.stateTimer <= 0) {
      // Launch expanding ground-slam shockwave ring!
      this._shockwaveTimer = 2.2;
      this._shockwaveRadius = 4.0;
      this.slamRing.position.set(this.position.x, 0.25, this.position.z);
      this.slamRing.visible = true;
      this.attackState = 'IDLE';
      this.stateTimer = 2.1;
    }

    // Update expanding Boss Ground-Slam Shockwave Ring
    if (this._shockwaveTimer > 0) {
      this._shockwaveTimer = Math.max(0, this._shockwaveTimer - dt);
      const u = 1.0 - this._shockwaveTimer / 2.2;
      this._shockwaveRadius = 4.0 + u * 105.0;
      this.slamRing.scale.setScalar(this._shockwaveRadius / 2.2);
      this.slamRing.material.opacity = (1 - u) * 0.85;
      const pDist = Math.hypot(playerPos.x - this.position.x, playerPos.z - this.position.z);
      // Player can jump cleanly OVER the shockwave (y > 3.2m)!
      if (Math.abs(pDist - this._shockwaveRadius) < 3.5 && playerPos.y < 3.2 && this._playerHitCooldown <= 0) {
        this.playerShield = Math.max(0, this.playerShield - 16);
        this._playerHitCooldown = 0.8;
        playerVel.y += 6.5;
      }
      if (this._shockwaveTimer <= 0) this.slamRing.visible = false;
    }

    // Update Boss Plasma Barrage Bolts (cover pillars block Boss fire!)
    for (let i = this.bossBolts.length - 1; i >= 0; i--) {
      const b = this.bossBolts[i];
      b.life -= dt;
      b.pos.addScaledVector(b.vel, dt);
      b.mesh.position.copy(b.pos);

      let remove = b.life <= 0 || b.pos.y <= 0.1;
      if (!remove) {
        for (const pil of this.facility.bossArena.coverPillars) {
          if (!pil.destroyed && b.pos.y <= pil.h && Math.hypot(b.pos.x - pil.x, b.pos.z - pil.z) <= pil.r + 0.8) {
            this.facility.damageCoverPillar(pil, 35);
            remove = true;
            break;
          }
        }
      }
      if (!remove && b.pos.distanceTo(playerPos) < 2.8 && this._playerHitCooldown <= 0) {
        this.playerShield = Math.max(0, this.playerShield - 12);
        this._playerHitCooldown = 0.5;
        remove = true;
      }
      if (remove) {
        this.scene.remove(b.mesh);
        this.bossBolts.splice(i, 1);
      }
    }

    return this.getTelemetry(playerPos);
  }

  getTelemetry(playerPos) {
    const dist = Math.round(Math.hypot(playerPos.x - this.arenaCenter.x, playerPos.z - this.arenaCenter.z));
    return {
      inArena: dist <= this.arenaRadius + 65,
      distM: dist,
      name: `OMEGA-TITAN MK-IV (TIER ${this.tier})`,
      tier: this.tier,
      hp: Math.round(this.hp),
      maxHp: this.maxHp,
      hpPct: Math.max(0, Math.round((this.hp / Math.max(1, this.maxHp)) * 100)),
      phase: this.phase,
      stunned: this.stunTimer > 0,
      defeated: this.defeated,
      attackState: this.attackState,
      armorIntact: this.getIntactArmorCount(),
      armorTotal: this.armorPlates.length,
      playerShieldPct: Math.round((this.playerShield / this.maxPlayerShield) * 100),
    };
  }
}
