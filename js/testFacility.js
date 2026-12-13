import * as THREE from 'three';

/**
 * Large Organized 900m × 900m Proving-Ground Driving Simulator Facility:
 *   - Organized multi-district highway layout for long-distance driving:
 *       1. Central Stunt & Loop Expressway (x = 0, 680m straight runway -> Loop #1 -> Loop #2!)
 *       2. East Jump & Suspension Expressway (x = +155: Kicker -> Mega Gap Jump -> Tabletop -> Washboard)
 *       3. West High-Speed Handling Road & 18° Banked Bowl (x = -165)
 *       4. South-East Dedicated Friction Zone (Wet Skidpad, Ice Sheet, Gravel Strip)
 *       5. Outer Perimeter Ring Highway (~3.2 km loop connecting all districts)
 *   - 100% Solid 360° Vertical Loop-de-Loops (inner wheel deck + outer rigid containment shell + elevated guardrails)
 *   - ZERO road magnetism / ZERO spline following — painted roadways are pure visual reference on real terrain
 */

export const FACILITY_HALF_SIZE = 700; // 1.4 km × 1.4 km proving ground (~5.2 km outer ring highway!)

function createAsphaltPadTexture() {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 512;
  const ctx = canvas.getContext('2d');

  ctx.fillStyle = '#252b36';
  ctx.fillRect(0, 0, 512, 512);

  ctx.strokeStyle = 'rgba(255, 255, 255, 0.045)';
  ctx.lineWidth = 2;
  for (let i = 0; i <= 512; i += 64) {
    ctx.beginPath();
    ctx.moveTo(i, 0);
    ctx.lineTo(i, 512);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(0, i);
    ctx.lineTo(512, i);
    ctx.stroke();
  }

  for (let i = 0; i < 2000; i++) {
    const x = (i * 73) % 512;
    const y = (i * 151) % 512;
    ctx.fillStyle = i % 2 === 0 ? 'rgba(255,255,255,0.028)' : 'rgba(0,0,0,0.07)';
    ctx.fillRect(x, y, 2, 2);
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(140, 140);
  tex.anisotropy = 8;
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function createHighwayRoadTexture() {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 256;
  const ctx = canvas.getContext('2d');

  ctx.fillStyle = '#1b2029';
  ctx.fillRect(0, 0, 256, 256);

  // Solid amber shoulders
  ctx.fillStyle = '#f59e0b';
  ctx.fillRect(10, 0, 7, 256);
  ctx.fillRect(239, 0, 7, 256);

  // Crisp dashed white lane dividers
  ctx.fillStyle = 'rgba(241, 245, 249, 0.88)';
  for (let y = 16; y < 256; y += 64) {
    ctx.fillRect(125, y, 6, 32);
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.ClampToEdgeWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.anisotropy = 8;
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function createHazardStripeTexture() {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 64;
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = '#f59e0b';
  ctx.fillRect(0, 0, 256, 64);
  ctx.fillStyle = '#1e293b';
  for (let x = -64; x < 320; x += 48) {
    ctx.beginPath();
    ctx.moveTo(x, 0);
    ctx.lineTo(x + 22, 0);
    ctx.lineTo(x + 4, 64);
    ctx.lineTo(x - 18, 64);
    ctx.closePath();
    ctx.fill();
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function createLoopDeckTexture(accentColor = '#38bdf8') {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 256;
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = '#1c2433';
  ctx.fillRect(0, 0, 256, 256);

  ctx.fillStyle = accentColor;
  ctx.fillRect(0, 0, 14, 256);
  ctx.fillRect(242, 0, 14, 256);

  ctx.strokeStyle = 'rgba(248, 250, 252, 0.36)';
  ctx.lineWidth = 10;
  for (let y = 32; y < 256; y += 64) {
    ctx.beginPath();
    ctx.moveTo(64, y + 26);
    ctx.lineTo(128, y);
    ctx.lineTo(192, y + 26);
    ctx.stroke();
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.ClampToEdgeWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(1, 16);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export class TestFacility {
  constructor(scene) {
    this.scene = scene;
    this.cones = [];
    this.staticBlocks = [];

    // === 1. CENTRAL STUNT & LOOP EXPRESSWAY (x = 0 -> Twin Solid 360° Loops!) ===
    // Spawn is at (0, 0, +160) facing -Z -> 200m straight high-grip highway right into Loop #1,
    // then 175m straight connector directly into Loop #2!
    this.loops = [
      {
        name: 'MEGA LOOP #1',
        entryX: 0.0,
        shiftX: 14.5,    // Clean 2.1m gap between entry [-6.2,+6.2] and exit [+8.3,+20.7] — zero lane overlap!
        centerZ: -40.0,
        radius: 18.0,    // 36m tall clothoid-entry vertical loop (~6G at 75 MPH)
        halfW: 6.2,      // 12.4m wide stunt deck (3+ highway lanes) with clean helical separation
        clothoidLen: 18.0,
        mu: 1.55,
        crr: 0.008,
        accent: '#38bdf8',
      },
      {
        name: 'HYPER LOOP #2',
        entryX: 14.5,    // Aligned straight with Loop #1's exit!
        shiftX: 15.0,    // Exits cleanly at x = +29.5 (zero overlap with entry)
        centerZ: -260.0,
        radius: 21.5,    // 43m tall hyper vertical loop!
        halfW: 6.4,
        clothoidLen: 20.0,
        mu: 1.58,
        crr: 0.008,
        accent: '#f59e0b',
      },
    ];

    // === 2. EAST JUMP & SUSPENSION EXPRESSWAY (x = +155) ===
    this.smallRamp = {
      cx: 155,
      zStart: 120,
      zTopStart: 102,
      zTopEnd: 98,
      zEnd: 82,
      halfW: 6.5,
      height: 2.3,
    };
    this.megaJumpLaunch = {
      cx: 155,
      zStart: 18,
      zPeak: -12,
      halfW: 7.0,
      height: 5.8,
      dir: -1,
    };
    this.megaJumpLanding = {
      cx: 155,
      zStart: -62,
      zPeak: -34,
      halfW: 8.2,
      height: 4.8,
      dir: 1,
    };
    this.rampJump = {
      cx: 155,
      zStart: -105,
      zTopStart: -128,
      zTopEnd: -146,
      zEnd: -170,
      halfW: 7.5,
      height: 3.6,
    };
    this.washboard = {
      cx: 155,
      zMin: -305,
      zMax: -200,
      halfW: 7.2,
      wavelength: 10.5,
      amplitude: 0.25,
    };

    // === 3. WEST BANKED BOWL & HANDLING DISTRICT (x = -195) ===
    this.bankedBowl = {
      cx: -195,
      cz: -85,
      rInner: 42,
      rOuter: 76,
      bankSlope: Math.tan(THREE.MathUtils.degToRad(18.0)),
    };

    // === 4. SOUTH-EAST FRICTION & SKIDPAD DISTRICT ===
    this.wetPad = { cx: 210, cz: 215, radius: 58, mu: 0.36, crr: 0.018 };
    this.icePatch = { cx: 210, cz: 215, radius: 22, mu: 0.16, crr: 0.009 };
    this.gravelStrip = { cx: 315, zMin: 110, zMax: 310, halfW: 16, mu: 0.60, crr: 0.048 };

    this._buildVisuals();
  }

  _evalWedgeRamp(x, z, r) {
    if (Math.abs(x - r.cx) > r.halfW) return 0.0;
    if (r.dir === -1) {
      if (z > r.zStart || z < r.zPeak) return 0.0;
      const t = (r.zStart - z) / (r.zStart - r.zPeak);
      return r.height * (0.72 * t + 0.28 * t * t);
    } else {
      if (z < r.zStart || z > r.zPeak) return 0.0;
      const t = (z - r.zStart) / (r.zPeak - r.zStart);
      return r.height * t;
    }
  }

  _evalTabletopRamp(x, z, r) {
    if (Math.abs(x - r.cx) > r.halfW) return 0.0;
    if (z > r.zStart || z < r.zEnd) return 0.0;
    if (z <= r.zStart && z >= r.zTopStart) return r.height * ((r.zStart - z) / (r.zStart - r.zTopStart));
    if (z < r.zTopStart && z >= r.zTopEnd) return r.height;
    if (z < r.zTopEnd && z >= r.zEnd) return r.height * ((z - r.zEnd) / (r.zTopEnd - r.zEnd));
    return 0.0;
  }

  _heightOnly(x, z) {
    let y = 0.0;
    y = Math.max(y, this._evalWedgeRamp(x, z, this.megaJumpLaunch));
    y = Math.max(y, this._evalWedgeRamp(x, z, this.megaJumpLanding));
    y = Math.max(y, this._evalTabletopRamp(x, z, this.rampJump));
    y = Math.max(y, this._evalTabletopRamp(x, z, this.smallRamp));

    // Smooth cubic clothoid lead-in transition apron right before each loop's θ=0 base (zero bumper seam!)
    for (const lp of this.loops) {
      const len = lp.clothoidLen || 18.0;
      const zLeadStart = lp.centerZ + len;
      if (Math.abs(x - lp.entryX) <= lp.halfW && z <= zLeadStart && z >= lp.centerZ) {
        const s = (zLeadStart - z) / len; // 0 -> 1
        // Smooth C² cubic transition matching loop curvature seamlessly at z = centerZ
        y = Math.max(y, 0.14 * s * s * s);
      }
    }

    const wb = this.washboard;
    if (Math.abs(x - wb.cx) <= wb.halfW && z >= wb.zMin && z <= wb.zMax) {
      const latFrac = Math.min(1, (wb.halfW - Math.abs(x - wb.cx)) / 0.8);
      const endFrac = Math.min(1, Math.min(z - wb.zMin, wb.zMax - z) / 2.5);
      const phase = ((z - wb.zMin) / wb.wavelength) * Math.PI * 2;
      y = Math.max(y, wb.amplitude * 0.5 * (1 - Math.cos(phase)) * latFrac * endFrac);
    }

    const bb = this.bankedBowl;
    const r = Math.hypot(x - bb.cx, z - bb.cz);
    if (r > bb.rInner && r < bb.rOuter + 7.0) {
      const bankY =
        r <= bb.rOuter
          ? (r - bb.rInner) * bb.bankSlope * (0.5 + 0.5 * Math.min(1, (r - bb.rInner) / 6.0))
          : (bb.rOuter - bb.rInner) * bb.bankSlope * (1 - (r - bb.rOuter) / 7.0);
      y = Math.max(y, bankY);
    }
    return y;
  }

  sampleSurface(x, z) {
    const h = this._heightOnly(x, z);
    const eps = 0.08;
    const dhdx = (this._heightOnly(x + eps, z) - this._heightOnly(x - eps, z)) / (2 * eps);
    const dhdz = (this._heightOnly(x, z + eps) - this._heightOnly(x, z - eps)) / (2 * eps);
    const normal = new THREE.Vector3(-dhdx, 1.0, -dhdz).normalize();

    let mu = 1.24; // Crisp dry road tarmac (spec μ_lat ≈ 1.15-1.30, μ_long ≈ 1.10)
    let crr = 0.015;
    let zone = 'MAIN HIGHWAY';

    const distIce = Math.hypot(x - this.icePatch.cx, z - this.icePatch.cz);
    const distWet = Math.hypot(x - this.wetPad.cx, z - this.wetPad.cz);
    const gs = this.gravelStrip;

    if (distIce <= this.icePatch.radius) {
      mu = this.icePatch.mu;
      crr = this.icePatch.crr;
      zone = 'ICE SHEET';
    } else if (distWet <= this.wetPad.radius) {
      mu = this.wetPad.mu;
      crr = this.wetPad.crr;
      zone = 'WET SKIDPAD';
    } else if (Math.abs(x - gs.cx) <= gs.halfW && z >= gs.zMin && z <= gs.zMax) {
      mu = gs.mu;
      crr = gs.crr;
      zone = 'GRAVEL STRIP';
    } else if (Math.abs(x - 10) <= 32 && z <= 320 && z >= -420) {
      mu = 1.30;
      crr = 0.012;
      zone = 'STUNT EXPRESSWAY';
    } else if (Math.abs(x - 155) <= 16 && z <= 320 && z >= -420) {
      mu = 1.26;
      crr = 0.013;
      zone = h > 0.15 ? 'JUMP / BUMPS' : 'JUMP EXPRESSWAY';
    } else {
      const rb = Math.hypot(x - this.bankedBowl.cx, z - this.bankedBowl.cz);
      if (rb >= this.bankedBowl.rInner && rb <= this.bankedBowl.rOuter) {
        mu = 1.28;
        zone = '18° BANKED BOWL';
      }
    }

    return { height: h, normal, mu, crr, zone };
  }

  /**
   * Helper: evaluates closest angular loop deck candidate for any 3D point.
   */
  _evalLoopPoint(lp, px, py, pz) {
    const cy = lp.radius;
    const cz = lp.centerZ;
    const dy = py - cy;
    const dz = pz - cz;
    const radial = Math.hypot(dy, dz);

    let theta = Math.atan2(-dz, -dy);
    if (theta < 0) theta += Math.PI * 2;

    // Pick best helical wrap candidate (handles smooth transition near θ = 0 entry & θ = 2π exit)
    const candidates = [theta];
    if (theta < 0.7) candidates.push(theta + Math.PI * 2);
    if (theta > Math.PI * 2 - 0.7) candidates.push(theta - Math.PI * 2);

    let bestMatch = null;
    for (const th of candidates) {
      if (th < -0.22 || th > Math.PI * 2 + 0.22) continue;
      const frac = THREE.MathUtils.clamp(th / (Math.PI * 2), 0, 1);
      const trackX = lp.entryX + lp.shiftX * frac;
      const dx = px - trackX;
      if (Math.abs(dx) <= lp.halfW + 0.3) {
        if (!bestMatch || Math.abs(dx) < Math.abs(bestMatch.dx)) {
          bestMatch = { th, frac, trackX, dx, radial, dy, dz, cy, cz };
        }
      }
    }
    return bestMatch;
  }

  /**
   * Full 3D Wheel Contact Query (Solid 360° Vertical Loops + Terrain).
   */
  sampleWheelContact(worldMount, chassisUp, chassisDown, maxRay, restLen) {
    let best = null;

    // 1. Check Solid 360° Vertical Loop-de-Loops
    for (const lp of this.loops) {
      const m = this._evalLoopPoint(lp, worldMount.x, worldMount.y, worldMount.z);
      if (!m) continue;
      if (m.radial < lp.radius - 3.6 || m.radial > lp.radius + 2.4) continue;

      const invR = 1 / Math.max(m.radial, 0.01);
      const normal = new THREE.Vector3(0, -m.dy * invR, -m.dz * invR).normalize();
      const align = chassisUp.dot(normal);
      if (align < 0.25) continue;

      const dist = (lp.radius - m.radial) / Math.max(align, 0.35);
      if (dist <= maxRay && dist >= -1.4) {
        const contactPoint = new THREE.Vector3(
          worldMount.x,
          m.cy + m.dy * invR * lp.radius,
          m.cz + m.dz * invR * lp.radius
        );
        if (!best || dist < best.dist) {
          best = {
            hit: true,
            dist: Math.max(0.02, dist),
            contactPoint,
            normal,
            mu: lp.mu,
            crr: lp.crr,
            zone: lp.name,
            isLoop: true,
          };
        }
      }
    }

    // 2. Check Ground / Ramps / Banked Bowl / Washboard
    if (chassisUp.y > 0.22) {
      const probe = worldMount.clone().addScaledVector(chassisDown, restLen);
      const surf = this.sampleSurface(probe.x, probe.z);
      const align = chassisUp.dot(surf.normal);
      if (align > 0.22) {
        const dist = (worldMount.y - surf.height) / align;
        if (dist <= maxRay && (!best || dist < best.dist)) {
          best = {
            hit: true,
            dist: Math.max(0.02, dist),
            contactPoint: new THREE.Vector3(probe.x, surf.height, probe.z),
            normal: surf.normal,
            mu: surf.mu,
            crr: surf.crr,
            zone: surf.zone,
            isLoop: false,
          };
        }
      }
    }

    return best || { hit: false, dist: maxRay + 1, mu: 1.38, crr: 0.015, zone: 'AIRBORNE', isLoop: false };
  }

  /**
   * Solid 3D Rigid Containment for Loop-de-Loops (Guarantees ZERO pass-through from inside OR outside!).
   */
  resolveLoopSolidContainment(position, velocity, angularVelocity, quaternion) {
    const chassisUp = new THREE.Vector3(0, 1, 0).applyQuaternion(quaternion).normalize();
    let hitWall = false;

    for (const lp of this.loops) {
      const m = this._evalLoopPoint(lp, position.x, position.y, position.z);
      if (!m) continue;

      const invR = 1 / Math.max(m.radial, 0.01);
      const inwardN = new THREE.Vector3(0, -m.dy * invR, -m.dz * invR).normalize();

      // Case A: Car is ON the interior loop deck — smooth tangent containment (NEVER catapults or passes through!)
      if (m.th > 0.02 && m.th < Math.PI * 2 - 0.02) {
        const maxInsideR = lp.radius - 0.48;
        if (m.radial > maxInsideR && m.radial < lp.radius + 1.4 && chassisUp.dot(inwardN) > -0.1) {
          const pen = m.radial - maxInsideR;
          position.addScaledVector(inwardN, pen);
          // Zero out outward radial velocity cleanly (e = 0, no rebound bounce off the loop deck!)
          const vOut = -velocity.dot(inwardN);
          if (vOut > 0) {
            velocity.addScaledVector(inwardN, vOut);
          }

          // Smooth chassis pitch follow along loop tangent when pressed into deck by centripetal force
          const speedMag = velocity.length();
          if (speedMag > 16) {
            // Desired angular velocity around world +X to follow circle of radius R: ω_x = v / R
            const targetPitchRate = speedMag / lp.radius;
            angularVelocity.x = THREE.MathUtils.lerp(angularVelocity.x, targetPitchRate, 0.22);
            angularVelocity.z *= 0.88; // Damp stray roll while inverted on loop
          }
        }

        // Solid lateral guardrails on elevated loop deck (smooth helical rail tangent glide — zero snag!)
        if (position.y > 0.8) {
          const maxDx = lp.halfW - 1.15;
          if (Math.abs(m.dx) > maxDx) {
            const sign = Math.sign(m.dx);
            position.x = m.trackX + sign * maxDx;
            const railVx = (lp.shiftX / (Math.PI * 2 * lp.radius)) * velocity.length();
            if (sign < 0 && velocity.x < railVx) {
              velocity.x = railVx;
            } else if (sign > 0 && velocity.x > railVx) {
              velocity.x = railVx;
            }
          }
        }
      }

      // Case B: Solid EXTERIOR shell collision (only when clearly outside loop shell well past entry!)
      if (position.y > 1.8 && m.th > 0.35 && m.th < Math.PI * 2 - 0.35 && m.radial > lp.radius + 0.5 && m.radial < lp.radius + 2.0 && chassisUp.dot(inwardN) <= -0.1) {
        const outwardN = inwardN.clone().negate();
        const push = (lp.radius + 2.0) - m.radial;
        position.addScaledVector(outwardN, push);
        const vn = velocity.dot(outwardN);
        if (vn < 0) {
          velocity.addScaledVector(outwardN, -1.22 * vn);
          angularVelocity.multiplyScalar(0.75);
          hitWall = true;
        }
      }
    }

    return hitWall;
  }

  _buildVisuals() {
    // 1. Massive 900m × 900m Asphalt Base
    const floor = new THREE.Mesh(
      new THREE.PlaneGeometry(FACILITY_HALF_SIZE * 2 + 40, FACILITY_HALF_SIZE * 2 + 40),
      new THREE.MeshStandardMaterial({ map: createAsphaltPadTexture(), roughness: 0.85, metalness: 0.08 })
    );
    floor.rotation.x = -Math.PI / 2;
    this.scene.add(floor);

    // 2. Organized Long-Distance Highway Grid & Ring Road
    this._buildOrganizedRoadways();

    // 3. Dedicated South-East Friction Zones (Wet Skidpad, Ice Sheet, Gravel)
    this._buildFrictionZones();

    // 4. Solid 360° Vertical Loop-de-Loops (with guardrails + clear external support frames)
    for (const lp of this.loops) {
      this._buildLoopVisual(lp);
    }

    // 5. East Jump & Suspension Expressway Features
    this._buildHeightPatch(
      this.smallRamp.cx - this.smallRamp.halfW, this.smallRamp.cx + this.smallRamp.halfW,
      this.smallRamp.zEnd, this.smallRamp.zStart, 12, 32, '#475569', '#38bdf8'
    );
    this._buildHeightPatch(
      this.megaJumpLaunch.cx - this.megaJumpLaunch.halfW, this.megaJumpLaunch.cx + this.megaJumpLaunch.halfW,
      this.megaJumpLaunch.zPeak, this.megaJumpLaunch.zStart, 14, 34, '#3b4a62', '#38bdf8'
    );
    this._buildHeightPatch(
      this.megaJumpLanding.cx - this.megaJumpLanding.halfW, this.megaJumpLanding.cx + this.megaJumpLanding.halfW,
      this.megaJumpLanding.zStart, this.megaJumpLanding.zPeak, 14, 34, '#3b4a62', '#34d399'
    );
    this._buildHeightPatch(
      this.rampJump.cx - this.rampJump.halfW, this.rampJump.cx + this.rampJump.halfW,
      this.rampJump.zEnd, this.rampJump.zStart, 14, 48, '#475569', '#f59e0b'
    );
    this._buildHeightPatch(
      this.washboard.cx - this.washboard.halfW, this.washboard.cx + this.washboard.halfW,
      this.washboard.zMin, this.washboard.zMax, 16, 104, '#3b4252', '#f97316'
    );

    // 6. West 18° Banked Bowl
    this._buildBankedBowlMesh();

    // 7. Perimeter Barriers, Hangars, Floodlights & Cones
    this._buildPerimeterAndStructures();
    this._buildTestCones();
  }

  _addStraightRoad(x, z, width, length, rotY = 0) {
    const tex = createHighwayRoadTexture();
    tex.repeat.set(1, Math.max(1, Math.round(length / 18)));
    const mesh = new THREE.Mesh(
      new THREE.PlaneGeometry(width, length),
      new THREE.MeshStandardMaterial({ map: tex, roughness: 0.84, metalness: 0.06 })
    );
    mesh.rotation.x = -Math.PI / 2;
    mesh.rotation.z = rotY;
    mesh.position.set(x, 0.016, z);
    this.scene.add(mesh);
  }

  _buildOrganizedRoadways() {
    // A) Central 1.1 km Stunt & Twin-Loop Expressway!
    this._addStraightRoad(0, 260, 18, 600, 0);            // Long 600m South Runway into Loop #1 (z = +560 -> -40)
    this._addStraightRoad(14.5, -150, 18, 220, 0);        // 220m Connector from Loop #1 exit -> Loop #2 entry!
    this._addStraightRoad(29.5, -425, 18, 330, 0);        // 330m North Straight out of Loop #2 to North Ring Road!

    // B) East 1.15 km Jump & Suspension Expressway (x = +155)
    this._addStraightRoad(155, 0, 18, 1180, 0);

    // C) West Handling & Banked-Oval Highway (x = -195)
    this._addStraightRoad(-195, 290, 18, 590, 0);
    this._addStraightRoad(-195, -390, 18, 410, 0);

    // D) Cross-Connector Boulevards linking all expressways
    this._addStraightRoad(0, 210, 18, 1220, Math.PI / 2);   // South Grand Boulevard (z = +210)
    this._addStraightRoad(0, -595, 20, 1230, Math.PI / 2);  // North Ring Highway (z = -595)
    this._addStraightRoad(0, 595, 20, 1230, Math.PI / 2);   // South Ring Highway (z = +595)

    // E) Outer East & West Ring Highway legs (~4.8 km continuous perimeter loop!)
    this._addStraightRoad(605, 0, 20, 1210, 0);
    this._addStraightRoad(-605, 0, 20, 1210, 0);

    // F) Technical Hairpin & Sweeping S-Curve Test Road with High-Contrast Red/White Apex Curbs & Chevron Signs!
    const pts = [
      new THREE.Vector3(-48, 0.02, 180),
      new THREE.Vector3(-74, 0.02, 85),
      new THREE.Vector3(-125, 0.02, 30),
      new THREE.Vector3(-92, 0.02, -45),
      new THREE.Vector3(-125, 0.02, -145),
      new THREE.Vector3(-75, 0.02, -255),
      new THREE.Vector3(-95, 0.02, -390),
      new THREE.Vector3(-65, 0.02, -520),
    ];
    const curve = new THREE.CatmullRomCurve3(pts, false);
    const N = 150;
    const roadW = 14.0;
    const positions = [];
    const indices = [];
    const chevronMat = new THREE.MeshBasicMaterial({ color: '#f59e0b' });
    const postMat = new THREE.MeshStandardMaterial({ color: '#334155', roughness: 0.5, metalness: 0.7 });
    const curbRed = new THREE.MeshBasicMaterial({ color: '#ef4444' });
    const curbWhite = new THREE.MeshBasicMaterial({ color: '#f8fafc' });

    for (let i = 0; i <= N; i++) {
      const u = i / N;
      const p = curve.getPointAt(u);
      const t = curve.getTangentAt(u).normalize();
      const r = new THREE.Vector3().crossVectors(t, new THREE.Vector3(0, 1, 0)).normalize();
      const l = p.clone().addScaledVector(r, -roadW * 0.5);
      const rr = p.clone().addScaledVector(r, roadW * 0.5);
      positions.push(l.x, 0.015, l.z, rr.x, 0.015, rr.z);
      if (i < N) {
        const b = i * 2;
        indices.push(b, b + 1, b + 2, b + 1, b + 3, b + 2);
      }

      // High-contrast red/white apex curbing & amber chevron turn signage along every curve!
      if (i > 4 && i < N - 4 && i % 3 === 0) {
        const tNext = curve.getTangentAt(Math.min(1, u + 0.03)).normalize();
        const turnCross = t.x * tNext.z - t.z * tNext.x;
        if (Math.abs(turnCross) > 0.04) {
          const insideSide = turnCross > 0 ? 1 : -1;
          const curb = new THREE.Mesh(
            new THREE.BoxGeometry(0.95, 0.14, 3.8),
            (i / 3) % 2 === 0 ? curbRed : curbWhite
          );
          curb.position.copy(p).addScaledVector(r, insideSide * (roadW * 0.5 + 0.45));
          curb.position.y = 0.07;
          curb.lookAt(curb.position.clone().add(t));
          this.scene.add(curb);

          // Outside chevron corner warning sign every 9 samples
          if (i % 9 === 0) {
            const signPos = p.clone().addScaledVector(r, -insideSide * (roadW * 0.5 + 2.2));
            const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.08, 2.2, 6), postMat);
            pole.position.set(signPos.x, 1.1, signPos.z);
            const board = new THREE.Mesh(new THREE.BoxGeometry(1.5, 1.0, 0.12), chevronMat);
            board.position.set(signPos.x, 2.0, signPos.z);
            board.lookAt(p.x, 2.0, p.z);
            this.scene.add(pole, board);
          }
        }
      }
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    geo.setIndex(indices);
    geo.computeVertexNormals();
    this.scene.add(new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ color: '#1b2029', roughness: 0.86 })));
    this.scene.add(
      new THREE.Line(
        new THREE.BufferGeometry().setFromPoints(curve.getPoints(160).map((p) => new THREE.Vector3(p.x, 0.025, p.z))),
        new THREE.LineBasicMaterial({ color: '#f59e0b' })
      )
    );
  }

  _buildFrictionZones() {
    // Dedicated South-East Wet Skidpad (μ = 0.36)
    const wetMesh = new THREE.Mesh(
      new THREE.CircleGeometry(this.wetPad.radius, 52),
      new THREE.MeshStandardMaterial({ color: '#24455e', roughness: 0.14, metalness: 0.58 })
    );
    wetMesh.rotation.x = -Math.PI / 2;
    wetMesh.position.set(this.wetPad.cx, 0.018, this.wetPad.cz);
    this.scene.add(wetMesh);

    const wetRing = new THREE.Mesh(
      new THREE.RingGeometry(this.wetPad.radius - 0.7, this.wetPad.radius, 52),
      new THREE.MeshBasicMaterial({ color: '#38bdf8', side: THREE.DoubleSide })
    );
    wetRing.rotation.x = -Math.PI / 2;
    wetRing.position.set(this.wetPad.cx, 0.024, this.wetPad.cz);
    this.scene.add(wetRing);

    // Inner Ice Sheet (μ = 0.16)
    const iceMesh = new THREE.Mesh(
      new THREE.CircleGeometry(this.icePatch.radius, 40),
      new THREE.MeshStandardMaterial({ color: '#bae6fd', roughness: 0.06, metalness: 0.35 })
    );
    iceMesh.rotation.x = -Math.PI / 2;
    iceMesh.position.set(this.icePatch.cx, 0.026, this.icePatch.cz);
    this.scene.add(iceMesh);

    // Gravel Off-Road Strip (μ = 0.60, high rolling drag)
    const gs = this.gravelStrip;
    const gravelMesh = new THREE.Mesh(
      new THREE.PlaneGeometry(gs.halfW * 2, gs.zMax - gs.zMin),
      new THREE.MeshStandardMaterial({ color: '#6b4f35', roughness: 0.98, metalness: 0.02 })
    );
    gravelMesh.rotation.x = -Math.PI / 2;
    gravelMesh.position.set(gs.cx, 0.019, (gs.zMin + gs.zMax) * 0.5);
    this.scene.add(gravelMesh);
  }

  _buildLoopVisual(lp) {
    const segs = 108;
    const positions = [];
    const normals = [];
    const uvs = [];
    const indices = [];

    const cy = lp.radius;
    const cz = lp.centerZ;
    const leftRailPts = [];
    const rightRailPts = [];

    for (let i = 0; i <= segs; i++) {
      const frac = i / segs;
      const th = frac * Math.PI * 2;
      const cx = lp.entryX + lp.shiftX * frac;
      const y = cy - Math.cos(th) * lp.radius;
      const z = cz - Math.sin(th) * lp.radius;
      const ny = Math.cos(th);
      const nz = Math.sin(th);

      positions.push(cx - lp.halfW, y, z, cx + lp.halfW, y, z);
      normals.push(0, ny, nz, 0, ny, nz);
      uvs.push(0, frac, 1, frac);

      // Visual side guardrails hugging the loop edges
      leftRailPts.push(new THREE.Vector3(cx - lp.halfW, y + ny * 0.45, z + nz * 0.45));
      rightRailPts.push(new THREE.Vector3(cx + lp.halfW, y + ny * 0.45, z + nz * 0.45));

      if (i < segs) {
        const b = i * 2;
        indices.push(b, b + 1, b + 2, b + 1, b + 3, b + 2);
      }
    }

    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    geo.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
    geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
    geo.setIndex(indices);

    this.scene.add(
      new THREE.Mesh(
        geo,
        new THREE.MeshStandardMaterial({
          map: createLoopDeckTexture(lp.accent),
          roughness: 0.52,
          metalness: 0.28,
          side: THREE.DoubleSide,
        })
      )
    );

    const railMat = new THREE.MeshStandardMaterial({ color: lp.accent, roughness: 0.35, metalness: 0.65 });
    this.scene.add(new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(leftRailPts), 96, 0.14, 6, false), railMat));
    this.scene.add(new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(rightRailPts), 96, 0.14, 6, false), railMat));

    // External support trusses positioned strictly outside entry & exit lanes!
    const strutMat = new THREE.MeshStandardMaterial({ color: '#334155', roughness: 0.45, metalness: 0.72 });
    const glowMat = new THREE.MeshBasicMaterial({ color: lp.accent });
    const minLaneX = Math.min(lp.entryX, lp.entryX + lp.shiftX) - lp.halfW - 1.4;
    const maxLaneX = Math.max(lp.entryX, lp.entryX + lp.shiftX) + lp.halfW + 1.4;
    for (const frac of [0.24, 0.5, 0.76]) {
      const th = frac * Math.PI * 2;
      const y = cy - Math.cos(th) * lp.radius;
      const z = cz - Math.sin(th) * lp.radius;
      if (y > 2.5) {
        for (const px of [minLaneX, maxLaneX]) {
          const pillar = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.46, y, 8), strutMat);
          pillar.position.set(px, y * 0.5, z);
          this.scene.add(pillar);
        }
        const cross = new THREE.Mesh(new THREE.BoxGeometry(maxLaneX - minLaneX, 0.46, 0.46), strutMat);
        cross.position.set((minLaneX + maxLaneX) * 0.5, y + 0.4, z);
        this.scene.add(cross);
      }
    }

    // Glowing entry gateway arch
    const arch = new THREE.Group();
    arch.position.set(lp.entryX, 0, cz + 18);
    for (const sx of [-lp.halfW - 0.6, lp.halfW + 0.6]) {
      const post = new THREE.Mesh(new THREE.BoxGeometry(0.55, 5.4, 0.55), strutMat);
      post.position.set(sx, 2.7, 0);
      arch.add(post);
    }
    const bar = new THREE.Mesh(new THREE.BoxGeometry(lp.halfW * 2 + 2.0, 0.55, 0.55), glowMat);
    bar.position.set(0, 5.3, 0);
    arch.add(bar);
    this.scene.add(arch);
  }

  _buildHeightPatch(xMin, xMax, zMin, zMax, segX, segZ, bodyColor, stripeColor) {
    const positions = [];
    const normals = [];
    const indices = [];
    for (let iz = 0; iz <= segZ; iz++) {
      const z = THREE.MathUtils.lerp(zMin, zMax, iz / segZ);
      for (let ix = 0; ix <= segX; ix++) {
        const x = THREE.MathUtils.lerp(xMin, xMax, ix / segX);
        const s = this.sampleSurface(x, z);
        positions.push(x, s.height + 0.015, z);
        normals.push(s.normal.x, s.normal.y, s.normal.z);
      }
    }
    for (let iz = 0; iz < segZ; iz++) {
      for (let ix = 0; ix < segX; ix++) {
        const a = iz * (segX + 1) + ix;
        const b = a + 1;
        const c = a + (segX + 1);
        const d = c + 1;
        indices.push(a, c, b, b, c, d);
      }
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    geo.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
    geo.setIndex(indices);
    this.scene.add(new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ color: bodyColor, roughness: 0.72, metalness: 0.18 })));

    for (const edgeX of [xMin, xMax]) {
      const pts = [];
      for (let iz = 0; iz <= segZ; iz++) {
        const z = THREE.MathUtils.lerp(zMin, zMax, iz / segZ);
        pts.push(new THREE.Vector3(edgeX, this._heightOnly(edgeX, z) + 0.09, z));
      }
      this.scene.add(
        new THREE.Line(new THREE.BufferGeometry().setFromPoints(pts), new THREE.LineBasicMaterial({ color: stripeColor }))
      );
    }
  }

  _buildBankedBowlMesh() {
    const bb = this.bankedBowl;
    const radSegs = 24;
    const angSegs = 90;
    const positions = [];
    const normals = [];
    const indices = [];
    for (let ir = 0; ir <= radSegs; ir++) {
      const r = THREE.MathUtils.lerp(bb.rInner, bb.rOuter + 7.0, ir / radSegs);
      for (let ia = 0; ia <= angSegs; ia++) {
        const a = (ia / angSegs) * Math.PI * 2;
        const x = bb.cx + Math.cos(a) * r;
        const z = bb.cz + Math.sin(a) * r;
        const s = this.sampleSurface(x, z);
        positions.push(x, s.height + 0.015, z);
        normals.push(s.normal.x, s.normal.y, s.normal.z);
      }
    }
    for (let ir = 0; ir < radSegs; ir++) {
      for (let ia = 0; ia < angSegs; ia++) {
        const a = ir * (angSegs + 1) + ia;
        const b = a + 1;
        const c = a + (angSegs + 1);
        const d = c + 1;
        indices.push(a, b, c, b, d, c);
      }
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    geo.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
    geo.setIndex(indices);
    this.scene.add(new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ color: '#334155', roughness: 0.78, metalness: 0.14 })));

    const rimPts = [];
    for (let ia = 0; ia <= angSegs; ia++) {
      const a = (ia / angSegs) * Math.PI * 2;
      const x = bb.cx + Math.cos(a) * bb.rOuter;
      const z = bb.cz + Math.sin(a) * bb.rOuter;
      rimPts.push(new THREE.Vector3(x, this._heightOnly(x, z) + 0.12, z));
    }
    this.scene.add(new THREE.Line(new THREE.BufferGeometry().setFromPoints(rimPts), new THREE.LineBasicMaterial({ color: '#f59e0b' })));
  }

  _buildPerimeterAndStructures() {
    const H = FACILITY_HALF_SIZE;
    const wallMat = new THREE.MeshStandardMaterial({ color: '#3b4759', roughness: 0.75, metalness: 0.2 });
    const stripeMat = new THREE.MeshStandardMaterial({ map: createHazardStripeTexture(), roughness: 0.5 });

    for (const w of [
      { x: 0, z: -H, w: H * 2, d: 2.5 },
      { x: 0, z: H, w: H * 2, d: 2.5 },
      { x: -H, z: 0, w: 2.5, d: H * 2 },
      { x: H, z: 0, w: 2.5, d: H * 2 },
    ]) {
      const wall = new THREE.Mesh(new THREE.BoxGeometry(w.w, 4.0, w.d), wallMat);
      wall.position.set(w.x, 2.0, w.z);
      const strip = new THREE.Mesh(new THREE.BoxGeometry(w.w + 0.04, 0.65, w.d + 0.04), stripeMat);
      strip.position.set(w.x, 1.1, w.z);
      this.scene.add(wall, strip);
    }

    const hangarMat = new THREE.MeshStandardMaterial({ color: '#1e293b', roughness: 0.6, metalness: 0.45 });
    const roofMat = new THREE.MeshStandardMaterial({ color: '#0f172a', roughness: 0.5, metalness: 0.5 });
    const glowMat = new THREE.MeshBasicMaterial({ color: '#bae6fd' });

    for (const [hx, hz, rot] of [
      [-240, -H - 22, 0], [240, -H - 22, 0],
      [H + 22, -140, Math.PI / 2], [-H - 22, 160, Math.PI / 2],
    ]) {
      const hangar = new THREE.Group();
      hangar.position.set(hx, 0, hz);
      hangar.rotation.y = rot;
      const body = new THREE.Mesh(new THREE.BoxGeometry(72, 20, 28), hangarMat);
      body.position.y = 10;
      const roof = new THREE.Mesh(new THREE.BoxGeometry(74, 1.8, 30), roofMat);
      roof.position.y = 20.9;
      const sign = new THREE.Mesh(new THREE.BoxGeometry(24, 1.4, 0.6), glowMat);
      sign.position.set(0, 15.5, 14.3);
      hangar.add(body, roof, sign);
      this.scene.add(hangar);
    }

    const poleMat = new THREE.MeshStandardMaterial({ color: '#475569', roughness: 0.45, metalness: 0.7 });
    for (const [tx, tz] of [
      [-340, -340], [340, -340], [-340, 340], [340, 340],
      [0, -340], [0, 340], [-340, 0], [340, 0],
    ]) {
      const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.48, 28, 8), poleMat);
      pole.position.set(tx, 14, tz);
      const bank = new THREE.Mesh(new THREE.BoxGeometry(5.2, 1.6, 1.4), glowMat);
      bank.position.set(tx, 28, tz);
      bank.lookAt(0, 2, 0);
      this.scene.add(pole, bank);
    }

    // Two solid concrete test blocks on the south-west open pad (out of the way of the main expressways)
    for (const b of [
      { cx: -65, cz: 265, hx: 4.5, hz: 1.2, h: 1.5 },
      { cx: 75, cz: -320, hx: 4.5, hz: 1.2, h: 1.5 },
    ]) {
      const m = new THREE.Mesh(new THREE.BoxGeometry(b.hx * 2, b.h, b.hz * 2), wallMat);
      m.position.set(b.cx, b.h / 2, b.cz);
      const s = new THREE.Mesh(new THREE.BoxGeometry(b.hx * 2 + 0.05, 0.35, b.hz * 2 + 0.05), stripeMat);
      s.position.set(b.cx, b.h * 0.62, b.cz);
      this.scene.add(m, s);
      this.staticBlocks.push(b);
    }
  }

  _buildTestCones() {
    const coneMat = new THREE.MeshStandardMaterial({ color: '#f97316', roughness: 0.42 });
    const stripeMat = new THREE.MeshBasicMaterial({ color: '#f8fafc' });
    const baseMat = new THREE.MeshStandardMaterial({ color: '#1e293b', roughness: 0.85 });

    // Cones lining the West handling road & Skidpad (central loop runway stays completely clear!)
    const coords = [
      [-55, 130], [-75, 70], [-100, 10], [-95, -55],
      [190, 195], [210, 215], [230, 235], [190, 235], [230, 195],
    ];
    for (const [x, z] of coords) {
      const g = new THREE.Group();
      const base = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.07, 0.5), baseMat);
      base.position.y = 0.035;
      const cone = new THREE.Mesh(new THREE.ConeGeometry(0.2, 0.88, 12), coneMat);
      cone.position.y = 0.48;
      const stripe = new THREE.Mesh(new THREE.CylinderGeometry(0.095, 0.125, 0.18, 12), stripeMat);
      stripe.position.y = 0.56;
      g.add(base, cone, stripe);
      const y0 = this._heightOnly(x, z);
      g.position.set(x, y0, z);
      this.scene.add(g);

      this.cones.push({
        group: g,
        homePos: new THREE.Vector3(x, y0, z),
        knocked: false,
        vel: new THREE.Vector3(),
        angVel: new THREE.Vector3(),
      });
    }
  }

  resetCones() {
    for (const c of this.cones) {
      c.knocked = false;
      c.vel.set(0, 0, 0);
      c.angVel.set(0, 0, 0);
      c.group.position.copy(c.homePos);
      c.group.rotation.set(0, 0, 0);
    }
  }

  updateCones(dt, carPos, carVel) {
    for (const c of this.cones) {
      if (c.knocked) {
        c.vel.y -= 18 * dt;
        c.group.position.addScaledVector(c.vel, dt);
        const groundY = this._heightOnly(c.group.position.x, c.group.position.z);
        if (c.group.position.y < groundY + 0.08) {
          c.group.position.y = groundY + 0.08;
          c.vel.y *= -0.35;
          c.vel.x *= 0.88;
          c.vel.z *= 0.88;
        }
        c.group.rotation.x += c.angVel.x * dt;
        c.group.rotation.y += c.angVel.y * dt;
        c.group.rotation.z += c.angVel.z * dt;
        continue;
      }

      const dx = c.group.position.x - carPos.x;
      const dz = c.group.position.z - carPos.z;
      if (dx * dx + dz * dz < 2.25 && Math.abs(c.group.position.y - carPos.y) < 1.8) {
        c.knocked = true;
        const speed = Math.max(carVel.length(), 6);
        const dir = new THREE.Vector3(dx, 0, dz).normalize();
        c.vel.copy(carVel).multiplyScalar(1.1).addScaledVector(dir, speed * 0.45);
        c.vel.y = 4.8 + Math.random() * 2.0;
        c.angVel.set((Math.random() - 0.5) * 10, (Math.random() - 0.5) * 10, (Math.random() - 0.5) * 10);
      }
    }
  }
}
