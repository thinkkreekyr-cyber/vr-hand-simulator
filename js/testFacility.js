import * as THREE from 'three';

/**
 * Open Proving-Ground Test Facility (Car Crushers 2 Inspired — Strictly Intact Rigid World):
 *   - 360m × 360m enclosed concrete/asphalt test facility (Three.js Y-Up world coordinates)
 *   - ZERO track splines, ZERO lane magnetism — painted road curves on flat ground are pure paint!
 *   - Analytic exact surface height + normal + friction database shared 1:1 between 3D visuals & 120 Hz physics:
 *       1. Central High-Grip Asphalt Pad + Painted Left-Curving Test Road (proves 0.0° straight exits curve!)
 *       2. South-West 18° Banked Bowl Turn (real super-elevation normal force!)
 *       3. North-West Launch Ramp & Tabletop Jump (real airborne trajectory & 4-wheel suspension compression!)
 *       4. East Sinusoidal Washboard Bump Strip (visible front/rear suspension pitch oscillation!)
 *       5. South-East Low-Traction Wet/Ice Skidpad (μ = 0.34 for catchable drift testing!)
 *       6. Rigid Concrete Perimeter Barriers + Knockable Traffic Cones
 */

export const FACILITY_HALF_SIZE = 165; // 330m × 330m drivable arena inside perimeter walls

function createAsphaltPadTexture() {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 512;
  const ctx = canvas.getContext('2d');

  ctx.fillStyle = '#252b36';
  ctx.fillRect(0, 0, 512, 512);

  // Subtle concrete/asphalt expansion grid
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

  // Fine aggregate grain
  for (let i = 0; i < 2200; i++) {
    const x = (i * 73) % 512;
    const y = (i * 151) % 512;
    ctx.fillStyle = i % 2 === 0 ? 'rgba(255,255,255,0.03)' : 'rgba(0,0,0,0.08)';
    ctx.fillRect(x, y, 2, 2);
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(36, 36);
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

export class TestFacility {
  constructor(scene) {
    this.scene = scene;
    this.cones = [];
    this.staticBlocks = []; // Solid rigid obstacle boxes { cx, cz, hx, hz, h }

    // Feature definitions (shared identically by physics heightfield & 3D mesh builders!)
    this.rampJump = {
      // North-West launch ramp + tabletop jump aligned along -Z
      cx: -36,
      zStart: -15,
      zTopStart: -37,
      zTopEnd: -55,
      zEnd: -77,
      halfW: 7.5,
      height: 3.1,
    };

    this.smallRamp = {
      // Quick kicker ramp straight ahead-right for instant suspension airtime testing
      cx: 26,
      zStart: -22,
      zTopStart: -34,
      zTopEnd: -37,
      zEnd: -49,
      halfW: 5.5,
      height: 1.65,
    };

    this.washboard = {
      // East sinusoidal bump strip (runs along -Z, 8 smooth speed bumps!)
      cx: 54,
      zMin: -68,
      zMax: 12,
      halfW: 6.5,
      wavelength: 10.0,
      amplitude: 0.24,
    };

    this.bankedBowl = {
      // West-South sweeping 18° banked circular turn arc (center at (-72, 48), inner R=32, outer R=58)
      cx: -72,
      cz: 48,
      rInner: 30,
      rOuter: 56,
      bankSlope: Math.tan(THREE.MathUtils.degToRad(17.5)), // ~17.5° real super-elevation!
    };

    this.wetPad = {
      // South-East low-traction wet drift pad (μ = 0.34)
      cx: 68,
      cz: 66,
      radius: 42,
      mu: 0.34,
    };

    this._buildVisuals();
  }

  /**
   * Exact deterministic height at world (x, z) in Three.js Y-Up coordinates.
   * Used both to build matching visual meshes and to compute exact 120 Hz contact normals!
   */
  _heightOnly(x, z) {
    let y = 0.0;

    // 1. North-West Tabletop Launch Ramp
    y = Math.max(y, this._evalTabletopRamp(x, z, this.rampJump));

    // 2. Quick Kicker Ramp
    y = Math.max(y, this._evalTabletopRamp(x, z, this.smallRamp));

    // 3. East Washboard Bump Strip
    const wb = this.washboard;
    if (Math.abs(x - wb.cx) <= wb.halfW && z >= wb.zMin && z <= wb.zMax) {
      // Smooth lateral taper at edges of bump strip
      const latFrac = Math.min(1, (wb.halfW - Math.abs(x - wb.cx)) / 0.8);
      const endFrac = Math.min(1, Math.min(z - wb.zMin, wb.zMax - z) / 2.5);
      const phase = ((z - wb.zMin) / wb.wavelength) * Math.PI * 2;
      const bumpH = wb.amplitude * 0.5 * (1 - Math.cos(phase)) * latFrac * endFrac;
      y = Math.max(y, bumpH);
    }

    // 4. South-West 18° Banked Bowl (360° circular bowl with smooth entry apron!)
    const bb = this.bankedBowl;
    const dx = x - bb.cx;
    const dz = z - bb.cz;
    const r = Math.hypot(dx, dz);
    if (r > bb.rInner && r < bb.rOuter + 6.0) {
      let bankY = 0;
      if (r <= bb.rOuter) {
        // Smooth quadratic transition from flat at rInner to full 17.5° bank slope
        const d = r - bb.rInner;
        const rampIn = Math.min(1, d / 5.0);
        bankY = d * bb.bankSlope * (0.5 + 0.5 * rampIn);
      } else {
        // Smooth outer lip roll-off back down to ground
        const t = (r - bb.rOuter) / 6.0;
        const peakY = (bb.rOuter - bb.rInner) * bb.bankSlope;
        bankY = peakY * (1 - t);
      }
      y = Math.max(y, bankY);
    }

    return y;
  }

  _evalTabletopRamp(x, z, r) {
    if (Math.abs(x - r.cx) > r.halfW) return 0.0;
    if (z > r.zStart || z < r.zEnd) return 0.0;

    if (z <= r.zStart && z >= r.zTopStart) {
      const t = (r.zStart - z) / (r.zStart - r.zTopStart);
      return r.height * t;
    }
    if (z < r.zTopStart && z >= r.zTopEnd) {
      return r.height;
    }
    if (z < r.zTopEnd && z >= r.zEnd) {
      const t = (z - r.zEnd) / (r.zTopEnd - r.zEnd);
      return r.height * t;
    }
    return 0.0;
  }

  /**
   * Returns exact ground contact properties at world (x, z):
   *   { height, normal: THREE.Vector3 (unit Y-Up), mu, zone }
   */
  sampleSurface(x, z) {
    const h = this._heightOnly(x, z);
    const eps = 0.08;
    const hx1 = this._heightOnly(x + eps, z);
    const hx0 = this._heightOnly(x - eps, z);
    const hz1 = this._heightOnly(x, z + eps);
    const hz0 = this._heightOnly(x, z - eps);

    const dhdx = (hx1 - hx0) / (2 * eps);
    const dhdz = (hz1 - hz0) / (2 * eps);
    const normal = new THREE.Vector3(-dhdx, 1.0, -dhdz).normalize();

    // Surface friction lookup
    let mu = 1.0;
    let zone = 'ASPHALT PAD';

    const wp = this.wetPad;
    if (Math.hypot(x - wp.cx, z - wp.cz) <= wp.radius) {
      mu = wp.mu;
      zone = 'WET SKIDPAD (LOW μ)';
    } else if (Math.hypot(x - this.bankedBowl.cx, z - this.bankedBowl.cz) >= this.bankedBowl.rInner &&
               Math.hypot(x - this.bankedBowl.cx, z - this.bankedBowl.cz) <= this.bankedBowl.rOuter) {
      mu = 1.04;
      zone = '18° BANKED BOWL';
    } else if (h > 0.15) {
      mu = 0.96;
      zone = Math.abs(x - this.washboard.cx) <= this.washboard.halfW ? 'WASHBOARD BUMPS' : 'JUMP RAMP';
    }

    return { height: h, normal, mu, zone };
  }

  _buildVisuals() {
    // 1. Main Test-Facility Asphalt Floor
    const floor = new THREE.Mesh(
      new THREE.PlaneGeometry(FACILITY_HALF_SIZE * 2 + 20, FACILITY_HALF_SIZE * 2 + 20),
      new THREE.MeshStandardMaterial({
        map: createAsphaltPadTexture(),
        roughness: 0.84,
        metalness: 0.08,
      })
    );
    floor.rotation.x = -Math.PI / 2;
    floor.receiveShadow = true;
    this.scene.add(floor);

    // 2. Painted Sweeping Left-Curving Test Road on Flat Ground (PURE PAINT — ZERO ROAD MAGNETISM!)
    // Placed right ahead of the spawn point (0, 0, 0) curving smoothly left so holding 0.0° straight
    // visually demonstrates driving straight tangent right off the painted curve!
    this._buildPaintedTestCourse();

    // 3. Wet / Low-Traction Skidpad (South-East)
    const wetMesh = new THREE.Mesh(
      new THREE.CircleGeometry(this.wetPad.radius, 48),
      new THREE.MeshStandardMaterial({
        color: '#254259',
        roughness: 0.16,
        metalness: 0.55,
      })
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

    // 4. Build Exact Heightfield Meshes for Ramps, Washboard & 18° Banked Bowl
    this._buildHeightPatch(
      this.rampJump.cx - this.rampJump.halfW,
      this.rampJump.cx + this.rampJump.halfW,
      this.rampJump.zEnd,
      this.rampJump.zStart,
      16,
      56,
      '#475569',
      '#f59e0b'
    );

    this._buildHeightPatch(
      this.smallRamp.cx - this.smallRamp.halfW,
      this.smallRamp.cx + this.smallRamp.halfW,
      this.smallRamp.zEnd,
      this.smallRamp.zStart,
      14,
      36,
      '#475569',
      '#38bdf8'
    );

    this._buildHeightPatch(
      this.washboard.cx - this.washboard.halfW,
      this.washboard.cx + this.washboard.halfW,
      this.washboard.zMin,
      this.washboard.zMax,
      18,
      96,
      '#3b4252',
      '#f97316'
    );

    this._buildBankedBowlMesh();

    // 5. Perimeter Concrete Barriers & Test-Facility Industrial Architecture
    this._buildPerimeterAndStructures();

    // 6. Knockable Slalom Cones near spawn pad & wet skidpad
    this._buildTestCones();
  }

  _buildPaintedTestCourse() {
    // Purely visual painted oval/S-curve starting straight ahead from (0, 0, -10) and sweeping left
    const pts = [
      new THREE.Vector3(0, 0.018, 15),
      new THREE.Vector3(0, 0.018, -32),
      new THREE.Vector3(-18, 0.018, -78),
      new THREE.Vector3(-72, 0.018, -108),
      new THREE.Vector3(-124, 0.018, -74),
      new THREE.Vector3(-126, 0.018, -8),
      new THREE.Vector3(-76, 0.018, 12),
      new THREE.Vector3(-24, 0.018, 42),
      new THREE.Vector3(0, 0.018, 48),
    ];
    const curve = new THREE.CatmullRomCurve3(pts, true);
    const N = 160;
    const roadW = 10.5;
    const positions = [];
    const indices = [];

    for (let i = 0; i <= N; i++) {
      const u = (i % N) / N;
      const p = curve.getPointAt(u);
      const t = curve.getTangentAt(u).normalize();
      const r = new THREE.Vector3().crossVectors(t, new THREE.Vector3(0, 1, 0)).normalize();
      const lPt = p.clone().addScaledVector(r, -roadW * 0.5);
      const rPt = p.clone().addScaledVector(r, roadW * 0.5);
      positions.push(lPt.x, 0.016, lPt.z, rPt.x, 0.016, rPt.z);
      if (i < N) {
        const b = i * 2;
        indices.push(b, b + 1, b + 2, b + 1, b + 3, b + 2);
      }
    }

    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    geo.setIndex(indices);
    geo.computeVertexNormals();
    this.scene.add(
      new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ color: '#1b2029', roughness: 0.88 }))
    );

    // Crisp painted white/yellow lane lines (visual reference ONLY — zero guidance!)
    const linePts = curve.getPoints(180).map((p) => new THREE.Vector3(p.x, 0.025, p.z));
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
      new THREE.Mesh(
        geo,
        new THREE.MeshStandardMaterial({ color: bodyColor, roughness: 0.72, metalness: 0.18 })
      )
    );

    // Side safety rails/stripes marking the feature edges
    for (const edgeX of [xMin, xMax]) {
      const pts = [];
      for (let iz = 0; iz <= segZ; iz++) {
        const z = THREE.MathUtils.lerp(zMin, zMax, iz / segZ);
        pts.push(new THREE.Vector3(edgeX, this._heightOnly(edgeX, z) + 0.08, z));
      }
      this.scene.add(
        new THREE.Line(
          new THREE.BufferGeometry().setFromPoints(pts),
          new THREE.LineBasicMaterial({ color: stripeColor })
        )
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

    this.scene.add(
      new THREE.Mesh(
        geo,
        new THREE.MeshStandardMaterial({ color: '#334155', roughness: 0.78, metalness: 0.14 })
      )
    );

    // Highlight upper rim ring of the 18° banked bowl
    const rimPts = [];
    for (let ia = 0; ia <= angSegs; ia++) {
      const a = (ia / angSegs) * Math.PI * 2;
      const x = bb.cx + Math.cos(a) * bb.rOuter;
      const z = bb.cz + Math.sin(a) * bb.rOuter;
      rimPts.push(new THREE.Vector3(x, this._heightOnly(x, z) + 0.1, z));
    }
    this.scene.add(
      new THREE.Line(
        new THREE.BufferGeometry().setFromPoints(rimPts),
        new THREE.LineBasicMaterial({ color: '#f59e0b' })
      )
    );
  }

  _buildPerimeterAndStructures() {
    const H = FACILITY_HALF_SIZE;
    const wallMat = new THREE.MeshStandardMaterial({ color: '#3b4759', roughness: 0.75, metalness: 0.2 });
    const stripeMat = new THREE.MeshStandardMaterial({ map: createHazardStripeTexture(), roughness: 0.5 });

    const walls = [
      { x: 0, z: -H, w: H * 2, d: 2.0 },
      { x: 0, z: H, w: H * 2, d: 2.0 },
      { x: -H, z: 0, w: 2.0, d: H * 2 },
      { x: H, z: 0, w: 2.0, d: H * 2 },
    ];
    for (const w of walls) {
      const wall = new THREE.Mesh(new THREE.BoxGeometry(w.w, 3.2, w.d), wallMat);
      wall.position.set(w.x, 1.6, w.z);
      this.scene.add(wall);

      const strip = new THREE.Mesh(new THREE.BoxGeometry(w.w + 0.04, 0.55, w.d + 0.04), stripeMat);
      strip.position.set(w.x, 1.0, w.z);
      this.scene.add(strip);
    }

    // Industrial test-facility hangars & floodlight towers outside perimeter (Car Crushers 2 facility vibe!)
    const hangarMat = new THREE.MeshStandardMaterial({ color: '#1e293b', roughness: 0.6, metalness: 0.45 });
    const roofMat = new THREE.MeshStandardMaterial({ color: '#0f172a', roughness: 0.5, metalness: 0.5 });
    const glowMat = new THREE.MeshBasicMaterial({ color: '#bae6fd' });

    for (const [hx, hz, rot] of [
      [-110, -H - 18, 0],
      [95, -H - 18, 0],
      [H + 18, -60, Math.PI / 2],
      [-H - 18, 70, Math.PI / 2],
    ]) {
      const hangar = new THREE.Group();
      hangar.position.set(hx, 0, hz);
      hangar.rotation.y = rot;
      const body = new THREE.Mesh(new THREE.BoxGeometry(52, 16, 24), hangarMat);
      body.position.y = 8;
      const roof = new THREE.Mesh(new THREE.BoxGeometry(54, 1.4, 26), roofMat);
      roof.position.y = 16.7;
      const sign = new THREE.Mesh(new THREE.BoxGeometry(18, 1.2, 0.5), glowMat);
      sign.position.set(0, 12.5, 12.2);
      hangar.add(body, roof, sign);
      this.scene.add(hangar);
    }

    // Stadium floodlight towers around perimeter
    const poleMat = new THREE.MeshStandardMaterial({ color: '#475569', roughness: 0.45, metalness: 0.7 });
    for (const [tx, tz] of [
      [-H + 4, -H + 4], [H - 4, -H + 4], [-H + 4, H - 4], [H - 4, H - 4],
      [0, -H + 4], [0, H - 4], [-H + 4, 0], [H - 4, 0],
    ]) {
      const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.42, 22, 8), poleMat);
      pole.position.set(tx, 11, tz);
      const bank = new THREE.Mesh(new THREE.BoxGeometry(4.2, 1.4, 1.2), glowMat);
      bank.position.set(tx, 22, tz);
      bank.lookAt(0, 2, 0);
      this.scene.add(pole, bank);
    }

    // Two rigid concrete test divider blocks on the open pad (for clean rigid impulse bounce testing!)
    const blockCoords = [
      { cx: 4, cz: -85, hx: 3.5, hz: 1.0, h: 1.4 },
      { cx: -5, cz: 78, hx: 3.5, hz: 1.0, h: 1.4 },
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

    // Slalom line of cones + skidpad gate cones
    const coords = [
      [0, -28], [-6, -44], [6, -60], [-6, -76],
      [18, -14], [34, -14],
      [56, 52], [68, 66], [80, 80], [56, 80], [80, 52],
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
