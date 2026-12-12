import * as THREE from 'three';

/**
 * Open Proving-Ground Stunt & Physics Test Facility (Strictly Intact Rigid World):
 *   - Multi-friction surface zones with distinct traction & rolling resistance:
 *       1. Dry Asphalt Pad        (μ = 1.12, C_rr = 0.015)
 *       2. High-Grip Stunt Runway (μ = 1.42, C_rr = 0.012) -> leads into the 360° Loop-de-Loop & Mega Jump!
 *       3. Wet Skidpad            (μ = 0.34, C_rr = 0.018)
 *       4. Ice Sheet Patch        (μ = 0.16, C_rr = 0.010)
 *       5. Gravel / Dirt Strip    (μ = 0.56, C_rr = 0.048)
 *   - True 3D Stunt Features (exact shared analytic surface queries + matching 3D meshes):
 *       - Two 360° Vertical Loop-de-Loops (helical lateral offset so entry/exit lanes never intersect!)
 *       - Mega Gap Jump (launch ramp + 18m gap + sloped landing ramp!)
 *       - Tabletop Jump & Quick Kicker Ramp
 *       - 18° Banked Bowl Turn
 *       - Sinusoidal Washboard Bump Strip
 *       - Painted Left-Curving Test Road (pure paint — zero road magnetism!)
 *       - Concrete Perimeter Barriers + Knockable Slalom Cones
 */

export const FACILITY_HALF_SIZE = 185; // 370m × 370m proving ground

function createAsphaltPadTexture() {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 512;
  const ctx = canvas.getContext('2d');

  ctx.fillStyle = '#252b36';
  ctx.fillRect(0, 0, 512, 512);

  ctx.strokeStyle = 'rgba(255, 255, 255, 0.055)';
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

  for (let i = 0; i < 2200; i++) {
    const x = (i * 73) % 512;
    const y = (i * 151) % 512;
    ctx.fillStyle = i % 2 === 0 ? 'rgba(255,255,255,0.03)' : 'rgba(0,0,0,0.08)';
    ctx.fillRect(x, y, 2, 2);
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(40, 40);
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
  ctx.fillStyle = '#1e2636';
  ctx.fillRect(0, 0, 256, 256);

  // Side glowing edge rails
  ctx.fillStyle = accentColor;
  ctx.fillRect(0, 0, 14, 256);
  ctx.fillRect(242, 0, 14, 256);

  // Forward directional chevrons
  ctx.strokeStyle = 'rgba(248, 250, 252, 0.35)';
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
  tex.repeat.set(1, 14);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export class TestFacility {
  constructor(scene) {
    this.scene = scene;
    this.cones = [];
    this.staticBlocks = [];

    // === 360° VERTICAL LOOP-DE-LOOPS (True 3D Overhanging Cylindrical-Helical Surfaces!) ===
    // Placed straight ahead-right of spawn (0, 0, 20) along -Z with clear runway!
    this.loops = [
      {
        name: 'MEGA LOOP #1',
        entryX: 16,      // Entry lane X at θ=0
        shiftX: 10.5,    // Smooth helical lateral shift across 360° so exit doesn't overlap entry
        centerZ: -58,    // Center Z of vertical circle
        radius: 13.0,    // 26m tall vertical loop!
        halfW: 5.0,      // 10m wide stunt track
        mu: 1.48,        // High-grip stunt deck so centripetal force + torque stick cleanly
        crr: 0.010,
        accent: '#38bdf8',
      },
      {
        name: 'HYPER LOOP #2',
        entryX: -54,
        shiftX: -11.0,
        centerZ: -74,
        radius: 15.5,    // 31m tall mega loop!
        halfW: 5.2,
        mu: 1.50,
        crr: 0.010,
        accent: '#f59e0b',
      },
    ];

    // === STUNT JUMPS ===
    // 1. Mega Gap Jump straight ahead-left from spawn (launch ramp -> 16m open air gap -> down-ramp!)
    this.megaJumpLaunch = {
      cx: -20,
      zStart: -16,
      zPeak: -40,
      halfW: 6.2,
      height: 5.2,
      dir: -1, // Rises going toward -Z
    };
    this.megaJumpLanding = {
      cx: -20,
      zStart: -82,
      zPeak: -58,
      halfW: 7.4,
      height: 4.4,
      dir: 1, // Rises going toward +Z (sloped down-ramp for smooth landings!)
    };

    // 2. Tabletop Jump
    this.rampJump = {
      cx: -88,
      zStart: 10,
      zTopStart: -12,
      zTopEnd: -28,
      zEnd: -50,
      halfW: 7.0,
      height: 3.3,
    };

    // 3. Quick Kicker Ramp straight ahead near spawn for instant airtime!
    this.smallRamp = {
      cx: 40,
      zStart: -14,
      zTopStart: -28,
      zTopEnd: -31,
      zEnd: -44,
      halfW: 5.6,
      height: 2.1,
    };

    // === OTHER PROVING GROUND FEATURES ===
    this.washboard = {
      cx: 66,
      zMin: -72,
      zMax: 16,
      halfW: 6.5,
      wavelength: 10.0,
      amplitude: 0.26,
    };

    this.bankedBowl = {
      cx: -88,
      cz: 74,
      rInner: 30,
      rOuter: 56,
      bankSlope: Math.tan(THREE.MathUtils.degToRad(18.0)),
    };

    // Multi-Friction Surface Zones
    this.wetPad = { cx: 74, cz: 78, radius: 44, mu: 0.34, crr: 0.018 };
    this.icePatch = { cx: 74, cz: 78, radius: 18, mu: 0.16, crr: 0.009 };
    this.gravelStrip = { cx: 112, zMin: -80, zMax: 24, halfW: 12, mu: 0.56, crr: 0.048 };

    this._buildVisuals();
  }

  _evalWedgeRamp(x, z, r) {
    if (Math.abs(x - r.cx) > r.halfW) return 0.0;
    if (r.dir === -1) {
      if (z > r.zStart || z < r.zPeak) return 0.0;
      const t = (r.zStart - z) / (r.zStart - r.zPeak);
      // Smooth curved kicker lip for soaring trajectories!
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

    const wb = this.washboard;
    if (Math.abs(x - wb.cx) <= wb.halfW && z >= wb.zMin && z <= wb.zMax) {
      const latFrac = Math.min(1, (wb.halfW - Math.abs(x - wb.cx)) / 0.8);
      const endFrac = Math.min(1, Math.min(z - wb.zMin, wb.zMax - z) / 2.5);
      const phase = ((z - wb.zMin) / wb.wavelength) * Math.PI * 2;
      y = Math.max(y, wb.amplitude * 0.5 * (1 - Math.cos(phase)) * latFrac * endFrac);
    }

    const bb = this.bankedBowl;
    const r = Math.hypot(x - bb.cx, z - bb.cz);
    if (r > bb.rInner && r < bb.rOuter + 6.0) {
      const bankY =
        r <= bb.rOuter
          ? (r - bb.rInner) * bb.bankSlope * (0.5 + 0.5 * Math.min(1, (r - bb.rInner) / 5.0))
          : (bb.rOuter - bb.rInner) * bb.bankSlope * (1 - (r - bb.rOuter) / 6.0);
      y = Math.max(y, bankY);
    }
    return y;
  }

  /**
   * Standard ground-plane surface sample at (x, z) with exact normal, friction μ & rolling drag C_rr.
   */
  sampleSurface(x, z) {
    const h = this._heightOnly(x, z);
    const eps = 0.08;
    const dhdx = (this._heightOnly(x + eps, z) - this._heightOnly(x - eps, z)) / (2 * eps);
    const dhdz = (this._heightOnly(x, z + eps) - this._heightOnly(x, z - eps)) / (2 * eps);
    const normal = new THREE.Vector3(-dhdx, 1.0, -dhdz).normalize();

    let mu = 1.12;
    let crr = 0.015;
    let zone = 'DRY ASPHALT';

    // Check high-grip loop & jump approach runways
    const onRunway =
      (Math.abs(x - this.loops[0].entryX) <= 6.5 && z <= 25 && z >= -46) ||
      (Math.abs(x - this.megaJumpLaunch.cx) <= 6.8 && z <= 25 && z >= -16);

    const distIce = Math.hypot(x - this.icePatch.cx, z - this.icePatch.cz);
    const distWet = Math.hypot(x - this.wetPad.cx, z - this.wetPad.cz);
    const gs = this.gravelStrip;

    if (distIce <= this.icePatch.radius) {
      mu = this.icePatch.mu;
      crr = this.icePatch.crr;
      zone = 'ICE SHEET (μ=0.16)';
    } else if (distWet <= this.wetPad.radius) {
      mu = this.wetPad.mu;
      crr = this.wetPad.crr;
      zone = 'WET SKIDPAD (μ=0.34)';
    } else if (Math.abs(x - gs.cx) <= gs.halfW && z >= gs.zMin && z <= gs.zMax) {
      mu = gs.mu;
      crr = gs.crr;
      zone = 'GRAVEL STRIP (μ=0.56)';
    } else if (onRunway) {
      mu = 1.42;
      crr = 0.012;
      zone = 'GRIP RUNWAY (μ=1.42)';
    } else if (h > 0.15) {
      mu = 1.05;
      crr = 0.015;
      zone = Math.abs(x - this.washboard.cx) <= this.washboard.halfW ? 'WASHBOARD BUMPS' : 'STUNT RAMP';
    } else {
      const rb = Math.hypot(x - this.bankedBowl.cx, z - this.bankedBowl.cz);
      if (rb >= this.bankedBowl.rInner && rb <= this.bankedBowl.rOuter) {
        mu = 1.14;
        zone = '18° BANKED BOWL';
      }
    }

    return { height: h, normal, mu, crr, zone };
  }

  /**
   * Full 3D Contact Query for a Wheel Shock Mount (supports overhanging 360° Loop-de-Loops AND terrain!).
   * Returns { hit, dist, contactPoint, normal, mu, crr, zone, isLoop }.
   */
  sampleWheelContact(worldMount, chassisUp, chassisDown, maxRay, restLen) {
    let best = null;

    // 1. Check all 360° Vertical Loop-de-Loops first (true 3D cylindrical-helical surface!)
    for (const lp of this.loops) {
      const cy = lp.radius; // Bottom of loop sits flush at y = 0.0!
      const cz = lp.centerZ;
      const dy = worldMount.y - cy;
      const dz = worldMount.z - cz;
      const radial = Math.hypot(dy, dz);

      // Quick radial bounding check (wheel must be inside loop cylinder near the track deck)
      if (radial < lp.radius - 3.0 || radial > lp.radius + 1.8) continue;

      // Angle θ ∈ [0, 2π]: θ=0 at bottom (dy=-R, dz=0), θ=π/2 climbing (dy=0, dz=-R),
      // θ=π inverted top (dy=+R, dz=0), θ=3π/2 descending (dy=0, dz=+R)
      let theta = Math.atan2(-dz, -dy);
      if (theta < 0) theta += Math.PI * 2;

      // Check lateral X against helical track centerline x(θ) (plus entry/exit wrap at θ near 0 or 2π)
      const candidates = [theta];
      if (theta < 0.45) candidates.push(theta + Math.PI * 2);
      if (theta > Math.PI * 2 - 0.45) candidates.push(theta - Math.PI * 2);

      for (const th of candidates) {
        if (th < -0.18 || th > Math.PI * 2 + 0.18) continue;
        const frac = THREE.MathUtils.clamp(th / (Math.PI * 2), 0, 1);
        const trackX = lp.entryX + lp.shiftX * frac;
        if (Math.abs(worldMount.x - trackX) > lp.halfW) continue;

        // Inward unit normal points toward the loop center (0, cy, cz)
        const normal = new THREE.Vector3(0, -dy / Math.max(radial, 0.01), -dz / Math.max(radial, 0.01)).normalize();
        const align = chassisUp.dot(normal);
        if (align < 0.35) continue;

        // Distance from wheel shock mount outward to loop surface at radius R
        const dist = (lp.radius - radial) / Math.max(align, 0.35);
        if (dist <= maxRay && dist >= -0.65) {
          const contactPoint = new THREE.Vector3(
            worldMount.x,
            cy + (dy / Math.max(radial, 0.01)) * lp.radius,
            cz + (dz / Math.max(radial, 0.01)) * lp.radius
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
    }

    // 2. Check Ground / Ramps / Banked Bowl / Washboard
    if (chassisUp.y > 0.25) {
      const probe = worldMount.clone().addScaledVector(chassisDown, restLen);
      const surf = this.sampleSurface(probe.x, probe.z);
      const align = chassisUp.dot(surf.normal);
      if (align > 0.25) {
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

    return best || { hit: false, dist: maxRay + 1, mu: 1.0, crr: 0.015, zone: 'AIRBORNE', isLoop: false };
  }

  _buildVisuals() {
    // 1. Main Proving-Ground Asphalt Floor
    const floor = new THREE.Mesh(
      new THREE.PlaneGeometry(FACILITY_HALF_SIZE * 2 + 20, FACILITY_HALF_SIZE * 2 + 20),
      new THREE.MeshStandardMaterial({
        map: createAsphaltPadTexture(),
        roughness: 0.84,
        metalness: 0.08,
      })
    );
    floor.rotation.x = -Math.PI / 2;
    this.scene.add(floor);

    // 2. Painted Left-Curving Test Road (PURE PAINT — ZERO ROAD MAGNETISM!)
    this._buildPaintedTestCourse();

    // 3. Multi-Friction Surface Zones (High-Grip Runways, Wet Pad, Ice Sheet, Gravel Strip)
    this._buildFrictionZones();

    // 4. True 360° Vertical Loop-de-Loops!
    for (const lp of this.loops) {
      this._buildLoopVisual(lp);
    }

    // 5. Mega Gap Jump, Tabletop Jump, Quick Kicker & Washboard
    this._buildHeightPatch(
      this.megaJumpLaunch.cx - this.megaJumpLaunch.halfW,
      this.megaJumpLaunch.cx + this.megaJumpLaunch.halfW,
      this.megaJumpLaunch.zPeak,
      this.megaJumpLaunch.zStart,
      14, 34, '#3b4a62', '#38bdf8'
    );
    this._buildHeightPatch(
      this.megaJumpLanding.cx - this.megaJumpLanding.halfW,
      this.megaJumpLanding.cx + this.megaJumpLanding.halfW,
      this.megaJumpLanding.zStart,
      this.megaJumpLanding.zPeak,
      14, 34, '#3b4a62', '#34d399'
    );
    this._buildHeightPatch(
      this.rampJump.cx - this.rampJump.halfW,
      this.rampJump.cx + this.rampJump.halfW,
      this.rampJump.zEnd,
      this.rampJump.zStart,
      14, 48, '#475569', '#f59e0b'
    );
    this._buildHeightPatch(
      this.smallRamp.cx - this.smallRamp.halfW,
      this.smallRamp.cx + this.smallRamp.halfW,
      this.smallRamp.zEnd,
      this.smallRamp.zStart,
      12, 32, '#475569', '#38bdf8'
    );
    this._buildHeightPatch(
      this.washboard.cx - this.washboard.halfW,
      this.washboard.cx + this.washboard.halfW,
      this.washboard.zMin,
      this.washboard.zMax,
      16, 92, '#3b4252', '#f97316'
    );
    this._buildBankedBowlMesh();

    // 6. Perimeter Barriers, Hangars, Floodlights & Cones
    this._buildPerimeterAndStructures();
    this._buildTestCones();
  }

  _buildFrictionZones() {
    // High-grip launch runways leading straight into Loop #1 and Mega Gap Jump!
    const runwayMat = new THREE.MeshStandardMaterial({ color: '#181e29', roughness: 0.92 });
    const stripeMat = new THREE.MeshBasicMaterial({ color: '#34d399' });

    for (const rx of [this.loops[0].entryX, this.megaJumpLaunch.cx]) {
      const rw = new THREE.Mesh(new THREE.PlaneGeometry(11, 74), runwayMat);
      rw.rotation.x = -Math.PI / 2;
      rw.position.set(rx, 0.015, -10);
      this.scene.add(rw);

      for (const sx of [-5.2, 5.2]) {
        const edge = new THREE.Mesh(new THREE.PlaneGeometry(0.35, 74), stripeMat);
        edge.rotation.x = -Math.PI / 2;
        edge.position.set(rx + sx, 0.02, -10);
        this.scene.add(edge);
      }
    }

    // Wet Skidpad (μ = 0.34)
    const wetMesh = new THREE.Mesh(
      new THREE.CircleGeometry(this.wetPad.radius, 48),
      new THREE.MeshStandardMaterial({ color: '#24455e', roughness: 0.14, metalness: 0.58 })
    );
    wetMesh.rotation.x = -Math.PI / 2;
    wetMesh.position.set(this.wetPad.cx, 0.015, this.wetPad.cz);
    this.scene.add(wetMesh);

    const wetRing = new THREE.Mesh(
      new THREE.RingGeometry(this.wetPad.radius - 0.6, this.wetPad.radius, 48),
      new THREE.MeshBasicMaterial({ color: '#38bdf8', side: THREE.DoubleSide })
    );
    wetRing.rotation.x = -Math.PI / 2;
    wetRing.position.set(this.wetPad.cx, 0.022, this.wetPad.cz);
    this.scene.add(wetRing);

    // Inner Ice Sheet Patch (μ = 0.16!)
    const iceMesh = new THREE.Mesh(
      new THREE.CircleGeometry(this.icePatch.radius, 40),
      new THREE.MeshStandardMaterial({ color: '#bae6fd', roughness: 0.06, metalness: 0.35 })
    );
    iceMesh.rotation.x = -Math.PI / 2;
    iceMesh.position.set(this.icePatch.cx, 0.024, this.icePatch.cz);
    this.scene.add(iceMesh);

    // Gravel / Dirt Off-Road Strip (μ = 0.56, high rolling resistance)
    const gs = this.gravelStrip;
    const gravelMesh = new THREE.Mesh(
      new THREE.PlaneGeometry(gs.halfW * 2, gs.zMax - gs.zMin),
      new THREE.MeshStandardMaterial({ color: '#6b4f35', roughness: 0.98, metalness: 0.02 })
    );
    gravelMesh.rotation.x = -Math.PI / 2;
    gravelMesh.position.set(gs.cx, 0.018, (gs.zMin + gs.zMax) * 0.5);
    this.scene.add(gravelMesh);
  }

  _buildLoopVisual(lp) {
    const segs = 96;
    const positions = [];
    const normals = [];
    const uvs = [];
    const indices = [];

    const cy = lp.radius;
    const cz = lp.centerZ;

    for (let i = 0; i <= segs; i++) {
      const frac = i / segs;
      const th = frac * Math.PI * 2;
      const cx = lp.entryX + lp.shiftX * frac;
      const y = cy - Math.cos(th) * lp.radius;
      const z = cz - Math.sin(th) * lp.radius;

      // Inward normal
      const ny = Math.cos(th);
      const nz = Math.sin(th);

      positions.push(cx - lp.halfW, y, z, cx + lp.halfW, y, z);
      normals.push(0, ny, nz, 0, ny, nz);
      uvs.push(0, frac, 1, frac);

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

    const deckMat = new THREE.MeshStandardMaterial({
      map: createLoopDeckTexture(lp.accent),
      roughness: 0.55,
      metalness: 0.28,
      side: THREE.DoubleSide,
    });
    this.scene.add(new THREE.Mesh(geo, deckMat));

    // Steel structural support trusses placed strictly outside the entry/exit lanes!
    const strutMat = new THREE.MeshStandardMaterial({ color: '#334155', roughness: 0.45, metalness: 0.72 });
    const glowMat = new THREE.MeshBasicMaterial({ color: lp.accent });
    const minLaneX = Math.min(lp.entryX, lp.entryX + lp.shiftX) - lp.halfW - 1.2;
    const maxLaneX = Math.max(lp.entryX, lp.entryX + lp.shiftX) + lp.halfW + 1.2;
    for (const frac of [0.24, 0.5, 0.76]) {
      const th = frac * Math.PI * 2;
      const cx = lp.entryX + lp.shiftX * frac;
      const y = cy - Math.cos(th) * lp.radius;
      const z = cz - Math.sin(th) * lp.radius;
      if (y > 2.5) {
        for (const px of [minLaneX, maxLaneX]) {
          const pillar = new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.42, y, 8), strutMat);
          pillar.position.set(px, y * 0.5, z);
          this.scene.add(pillar);
        }
        const cross = new THREE.Mesh(new THREE.BoxGeometry(maxLaneX - minLaneX, 0.42, 0.42), strutMat);
        cross.position.set((minLaneX + maxLaneX) * 0.5, y + 0.35, z);
        this.scene.add(cross);
      }
    }

    // Glowing entry gateway arch so you can line up with the loop from across the arena!
    const arch = new THREE.Group();
    arch.position.set(lp.entryX, 0, cz + 14);
    for (const sx of [-lp.halfW - 0.6, lp.halfW + 0.6]) {
      const post = new THREE.Mesh(new THREE.BoxGeometry(0.5, 5.2, 0.5), strutMat);
      post.position.set(sx, 2.6, 0);
      arch.add(post);
    }
    const bar = new THREE.Mesh(new THREE.BoxGeometry(lp.halfW * 2 + 1.8, 0.5, 0.5), glowMat);
    bar.position.set(0, 5.1, 0);
    arch.add(bar);
    this.scene.add(arch);
  }

  _buildPaintedTestCourse() {
    const pts = [
      new THREE.Vector3(0, 0.018, 22),
      new THREE.Vector3(0, 0.018, -28),
      new THREE.Vector3(-18, 0.018, -74),
      new THREE.Vector3(-72, 0.018, -108),
      new THREE.Vector3(-128, 0.018, -74),
      new THREE.Vector3(-130, 0.018, -6),
      new THREE.Vector3(-76, 0.018, 16),
      new THREE.Vector3(-24, 0.018, 46),
      new THREE.Vector3(0, 0.018, 52),
    ];
    const curve = new THREE.CatmullRomCurve3(pts, true);
    const N = 160;
    const roadW = 10.2;
    const positions = [];
    const indices = [];

    for (let i = 0; i <= N; i++) {
      const u = (i % N) / N;
      const p = curve.getPointAt(u);
      const t = curve.getTangentAt(u).normalize();
      const r = new THREE.Vector3().crossVectors(t, new THREE.Vector3(0, 1, 0)).normalize();
      const lPt = p.clone().addScaledVector(r, -roadW * 0.5);
      const rPt = p.clone().addScaledVector(r, roadW * 0.5);
      positions.push(lPt.x, 0.014, lPt.z, rPt.x, 0.014, rPt.z);
      if (i < N) {
        const b = i * 2;
        indices.push(b, b + 1, b + 2, b + 1, b + 3, b + 2);
      }
    }

    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    geo.setIndex(indices);
    geo.computeVertexNormals();
    this.scene.add(new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ color: '#1b2029', roughness: 0.88 })));

    const linePts = curve.getPoints(180).map((p) => new THREE.Vector3(p.x, 0.022, p.z));
    this.scene.add(
      new THREE.Line(
        new THREE.BufferGeometry().setFromPoints(linePts),
        new THREE.LineBasicMaterial({ color: '#f59e0b' })
      )
    );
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
        positions.push(x, s.height + 0.01, z);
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

    this.scene.add(
      new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ color: bodyColor, roughness: 0.72, metalness: 0.18 }))
    );

    for (const edgeX of [xMin, xMax]) {
      const pts = [];
      for (let iz = 0; iz <= segZ; iz++) {
        const z = THREE.MathUtils.lerp(zMin, zMax, iz / segZ);
        pts.push(new THREE.Vector3(edgeX, this._heightOnly(edgeX, z) + 0.08, z));
      }
      this.scene.add(
        new THREE.Line(new THREE.BufferGeometry().setFromPoints(pts), new THREE.LineBasicMaterial({ color: stripeColor }))
      );
    }
  }

  _buildBankedBowlMesh() {
    const bb = this.bankedBowl;
    const radSegs = 22;
    const angSegs = 84;
    const positions = [];
    const normals = [];
    const indices = [];

    for (let ir = 0; ir <= radSegs; ir++) {
      const r = THREE.MathUtils.lerp(bb.rInner, bb.rOuter + 6.0, ir / radSegs);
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
      rimPts.push(new THREE.Vector3(x, this._heightOnly(x, z) + 0.1, z));
    }
    this.scene.add(
      new THREE.Line(new THREE.BufferGeometry().setFromPoints(rimPts), new THREE.LineBasicMaterial({ color: '#f59e0b' }))
    );
  }

  _buildPerimeterAndStructures() {
    const H = FACILITY_HALF_SIZE;
    const wallMat = new THREE.MeshStandardMaterial({ color: '#3b4759', roughness: 0.75, metalness: 0.2 });
    const stripeMat = new THREE.MeshStandardMaterial({ map: createHazardStripeTexture(), roughness: 0.5 });

    for (const w of [
      { x: 0, z: -H, w: H * 2, d: 2.0 },
      { x: 0, z: H, w: H * 2, d: 2.0 },
      { x: -H, z: 0, w: 2.0, d: H * 2 },
      { x: H, z: 0, w: 2.0, d: H * 2 },
    ]) {
      const wall = new THREE.Mesh(new THREE.BoxGeometry(w.w, 3.4, w.d), wallMat);
      wall.position.set(w.x, 1.7, w.z);
      const strip = new THREE.Mesh(new THREE.BoxGeometry(w.w + 0.04, 0.55, w.d + 0.04), stripeMat);
      strip.position.set(w.x, 1.0, w.z);
      this.scene.add(wall, strip);
    }

    const hangarMat = new THREE.MeshStandardMaterial({ color: '#1e293b', roughness: 0.6, metalness: 0.45 });
    const roofMat = new THREE.MeshStandardMaterial({ color: '#0f172a', roughness: 0.5, metalness: 0.5 });
    const glowMat = new THREE.MeshBasicMaterial({ color: '#bae6fd' });

    for (const [hx, hz, rot] of [
      [-115, -H - 18, 0],
      [105, -H - 18, 0],
      [H + 18, -60, Math.PI / 2],
      [-H - 18, 70, Math.PI / 2],
    ]) {
      const hangar = new THREE.Group();
      hangar.position.set(hx, 0, hz);
      hangar.rotation.y = rot;
      const body = new THREE.Mesh(new THREE.BoxGeometry(54, 16, 24), hangarMat);
      body.position.y = 8;
      const roof = new THREE.Mesh(new THREE.BoxGeometry(56, 1.4, 26), roofMat);
      roof.position.y = 16.7;
      const sign = new THREE.Mesh(new THREE.BoxGeometry(18, 1.2, 0.5), glowMat);
      sign.position.set(0, 12.5, 12.2);
      hangar.add(body, roof, sign);
      this.scene.add(hangar);
    }

    const poleMat = new THREE.MeshStandardMaterial({ color: '#475569', roughness: 0.45, metalness: 0.7 });
    for (const [tx, tz] of [
      [-H + 4, -H + 4], [H - 4, -H + 4], [-H + 4, H - 4], [H - 4, H - 4],
      [0, -H + 4], [0, H - 4], [-H + 4, 0], [H - 4, 0],
    ]) {
      const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.42, 24, 8), poleMat);
      pole.position.set(tx, 12, tz);
      const bank = new THREE.Mesh(new THREE.BoxGeometry(4.2, 1.4, 1.2), glowMat);
      bank.position.set(tx, 24, tz);
      bank.lookAt(0, 2, 0);
      this.scene.add(pole, bank);
    }

    const blockCoords = [
      { cx: 4, cz: -120, hx: 4.0, hz: 1.0, h: 1.4 },
      { cx: -5, cz: 95, hx: 4.0, hz: 1.0, h: 1.4 },
    ];
    for (const b of blockCoords) {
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

    const coords = [
      [0, -24], [-6, -42], [6, -60],
      [11, -34], [21, -34],
      [58, 62], [74, 78], [90, 94], [58, 94], [90, 62],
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
