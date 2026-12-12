import * as THREE from 'three';

export const WHEEL_CENTER = new THREE.Vector3(0, 0.93, -0.44);
export const WHEEL_TILT_X = -0.34;
export const WHEEL_RADIUS = 0.195;
const MAX_WHEEL_ANGLE = THREE.MathUtils.degToRad(450);

export const DRIVING_WORKSPACE_BOUNDS = {
  minX: -0.42,
  maxX: 0.42,
  minY: 0.68,
  maxY: 1.28,
  minZ: -0.62,
  maxZ: -0.10,
};

const ROAD_WIDTH = 12.6;
const HALF_ROAD = ROAD_WIDTH / 2;
const MAX_LANE_X = HALF_ROAD - 1.35; // Smooth guardrail margin

function wrapAngleDelta(a) {
  let d = a;
  while (d > Math.PI) d -= Math.PI * 2;
  while (d < -Math.PI) d += Math.PI * 2;
  return d;
}

function createRoadTexture() {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 512;
  const ctx = canvas.getContext('2d');

  // Rich dark asphalt base
  ctx.fillStyle = '#1f2530';
  ctx.fillRect(0, 0, 512, 512);

  // Subtle asphalt grain noise (deterministic so seamless!)
  for (let i = 0; i < 1800; i++) {
    const x = (i * 97) % 512;
    const y = (i * 193) % 512;
    ctx.fillStyle = i % 2 === 0 ? 'rgba(255,255,255,0.03)' : 'rgba(0,0,0,0.08)';
    ctx.fillRect(x, y, 2, 3);
  }

  // Red & white motorsport edge curbs on far left/right
  for (let y = 0; y < 512; y += 64) {
    ctx.fillStyle = (y / 64) % 2 === 0 ? '#ef4444' : '#f1f5f9';
    ctx.fillRect(0, y, 18, 64);
    ctx.fillRect(512 - 18, y, 18, 64);
  }

  // Solid amber/yellow shoulder lines
  ctx.fillStyle = '#f59e0b';
  ctx.fillRect(28, 0, 9, 512);
  ctx.fillRect(512 - 37, 0, 9, 512);

  // Crisp 3-lane dashed white lane dividers
  ctx.fillStyle = 'rgba(226, 232, 240, 0.9)';
  for (let y = 24; y < 512; y += 128) {
    ctx.fillRect(178, y, 8, 64);
    ctx.fillRect(326, y, 8, 64);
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

  ctx.fillStyle = '#f97316';
  ctx.fillRect(0, 0, 256, 64);

  ctx.fillStyle = '#f8fafc';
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
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/**
 * Interactive 3D Driving Simulator Environment on a Continuous Closed-Loop Circuit:
 *   - Single seamless high-res Catmull-Rom closed track (~1.15 km loop, zero treadmill jitter!)
 *   - Wide flowing curves, chicane bends, start/finish gantry, roadside trees, streetlights & turn signs
 *   - Interactive 3D road obstacles (traffic cones & hazard barricades) with knock-away physics & lap counter
 *   - Live digital cockpit dashboard with mini-map radar, MPH, RPM bar, gear & steering angle
 */
export class DrivingWorld {
  constructor(renderer, canvas) {
    this.id = 'driving';
    this.renderer = renderer;
    this.canvas = canvas;
    this.active = false;
    this.wideCamera = false;

    // Vehicle state along closed circuit
    this.wheelAngle = 0;
    this.speedMps = 0;
    this.carLaneX = 0;         // lateral offset across road (-MAX_LANE_X .. +MAX_LANE_X)
    this.distance = 0;         // total distance driven (meters)
    this.lap = 1;
    this.hits = 0;
    this.hitFlashTimer = 0;
    this.bumpShake = 0;
    this.autoCruise = true;
    this.cruiseTargetMps = 19.0; // ~42 MPH smooth cruise
    this.rpm = 900;
    this._smoothYawOffset = 0;
    this._smoothBodyRoll = 0;

    // Track & obstacles
    this.trackCurve = null;
    this.trackLength = 1000;
    this.trackMiniPts = [];
    this.obstacles = [];

    // Per-hand steering wheel grab state
    this.wheelGrabs = {
      left: { grabbed: false, rimAngle: Math.PI, lastHandAngle: Math.PI },
      right: { grabbed: false, rimAngle: 0, lastHandAngle: 0 },
    };

    this._initScene();
    this._buildClosedLoopCircuit();
    this._buildObstacles();
    this._buildCarRig();
    this._updateCarRigTransform(0);
  }

  getWorkspaceBounds() {
    return DRIVING_WORKSPACE_BOUNDS;
  }

  getRestPositions() {
    return {
      left: new THREE.Vector3(-0.22, 0.91, -0.34),
      right: new THREE.Vector3(0.22, 0.91, -0.34),
    };
  }

  setActive(active) {
    this.active = active;
  }

  toggleCameraView() {
    this.wideCamera = !this.wideCamera;
    this._applyCameraPreset();
    return this.wideCamera ? 'Wide' : 'Cockpit';
  }

  recenterCamera() {
    this.wideCamera = false;
    this._applyCameraPreset();
  }

  _applyCameraPreset() {
    // Use carRig-local rotation (not world-space lookAt) so toggling views works anywhere on the loop!
    if (this.wideCamera) {
      this.camera.position.set(0, 1.29, 0.25);
      this.camera.rotation.set(-0.14, 0, 0, 'YXZ');
    } else {
      this.camera.position.set(0, 1.23, 0.06);
      this.camera.rotation.set(-0.10, 0, 0, 'YXZ');
    }
  }

  toggleAutoCruise() {
    this.autoCruise = !this.autoCruise;
    return this.autoCruise;
  }

  resetCar() {
    this.wheelAngle = 0;
    this.speedMps = 0;
    this.carLaneX = 0;
    this.distance = 0;
    this.lap = 1;
    this.hits = 0;
    this.hitFlashTimer = 0;
    this.bumpShake = 0;
    this.wheelGrabs.left.grabbed = false;
    this.wheelGrabs.right.grabbed = false;
    this._resetAllObstacles();
    this._updateCarRigTransform(0);
  }

  _initScene() {
    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color('#0c1528');
    this.scene.fog = new THREE.FogExp2('#121d34', 0.0042);

    this.camera = new THREE.PerspectiveCamera(
      62,
      window.innerWidth / window.innerHeight,
      0.03,
      550
    );

    const hemi = new THREE.HemisphereLight('#a5cdfd', '#1c2638', 0.95);
    this.scene.add(hemi);

    const sun = new THREE.DirectionalLight('#fdba74', 2.1);
    sun.position.set(-80, 95, -160);
    this.scene.add(sun);

    // Subtle rim light from opposite sky so curves & obstacles always pop
    const moonFill = new THREE.DirectionalLight('#60a5fa', 0.55);
    moonFill.position.set(110, 60, 90);
    this.scene.add(moonFill);
  }

  /**
   * Builds a big, ultra-smooth closed-loop 3D driving circuit (~1,150 m) with flowing turns,
   * an S-chicane, a long backstretch, continuous asphalt ribbon, guardrails, streetlights, and trees.
   */
  _buildClosedLoopCircuit() {
    // Smooth closed loop control points (counter-clockwise big scenic track, ~420m × 300m)
    const controlPoints = [
      new THREE.Vector3(0, 0, 0),         // Start/Finish straight
      new THREE.Vector3(0, 0, -110),      // End of main straight
      new THREE.Vector3(-28, 0, -205),    // Turn 1: sweeping left
      new THREE.Vector3(-115, 0, -245),   // Turn 2: grand apex
      new THREE.Vector3(-210, 0, -210),   // Flowing left exit
      new THREE.Vector3(-255, 0, -130),   // Chicane entry
      new THREE.Vector3(-200, 0, -55),    // Right-hand S-bend
      new THREE.Vector3(-265, 0, 40),     // Left-hand S-bend
      new THREE.Vector3(-235, 0, 145),    // South sweeping curve
      new THREE.Vector3(-140, 0, 195),    // Backstretch entry
      new THREE.Vector3(-30, 0, 170),     // Fast sweeper
      new THREE.Vector3(24, 0, 95),       // Final turn onto main straight
    ];

    this.trackCurve = new THREE.CatmullRomCurve3(controlPoints, true, 'catmullrom', 0.5);
    this.trackLength = this.trackCurve.getLength();

    // Sample track frames densely (640 samples -> ~1.8m per quad, silky smooth around every turn!)
    const N = 640;
    const up = new THREE.Vector3(0, 1, 0);

    // Cache mini-map normalized points for dashboard radar
    let minX = Infinity, maxX = -Infinity, minZ = Infinity, maxZ = -Infinity;
    const rawMini = [];
    for (let i = 0; i < 120; i++) {
      const p = this.trackCurve.getPointAt(i / 120);
      rawMini.push(p);
      if (p.x < minX) minX = p.x;
      if (p.x > maxX) maxX = p.x;
      if (p.z < minZ) minZ = p.z;
      if (p.z > maxZ) maxZ = p.z;
    }
    const span = Math.max(maxX - minX, maxZ - minZ, 1);
    const cx = (minX + maxX) * 0.5;
    const cz = (minZ + maxZ) * 0.5;
    this.trackMiniBounds = { cx, cz, span };
    this.trackMiniPts = rawMini.map((p) => ({
      u: (p.x - cx) / span,
      v: (p.z - cz) / span,
    }));

    // Ground plane covering entire loop + surrounding horizon
    const ground = new THREE.Mesh(
      new THREE.CircleGeometry(650, 48),
      new THREE.MeshStandardMaterial({ color: '#101d20', roughness: 0.96, metalness: 0.04 })
    );
    ground.rotation.x = -Math.PI / 2;
    ground.position.set(cx, -0.06, cz);
    this.scene.add(ground);

    // Distant twilight mountains & sunset glow surrounding the circuit
    const mtnMat = new THREE.MeshBasicMaterial({ color: '#141e33' });
    for (let i = 0; i < 28; i++) {
      const a = (i / 28) * Math.PI * 2;
      const dist = 360 + (i % 3) * 45;
      const h = 28 + ((i * 19) % 34);
      const cone = new THREE.Mesh(new THREE.ConeGeometry(42 + (i % 4) * 12, h, 5), mtnMat);
      cone.position.set(cx + Math.cos(a) * dist, h / 2 - 2, cz + Math.sin(a) * dist);
      this.scene.add(cone);
    }

    const sunDisc = new THREE.Mesh(
      new THREE.CircleGeometry(28, 32),
      new THREE.MeshBasicMaterial({ color: '#fb923c', fog: false })
    );
    sunDisc.position.set(cx - 120, 42, cz - 380);
    sunDisc.lookAt(cx, 10, cz);
    this.scene.add(sunDisc);

    // === CONTINUOUS ROAD RIBBON GEOMETRY ===
    const roadPositions = [];
    const roadNormals = [];
    const roadUVs = [];
    const roadIndices = [];

    const leftRailPts = [];
    const rightRailPts = [];

    for (let i = 0; i <= N; i++) {
      const u = (i % N) / N;
      const pt = this.trackCurve.getPointAt(u);
      const tan = this.trackCurve.getTangentAt(u).normalize();
      // Right vector perpendicular to track tangent (tan × up)
      const right = new THREE.Vector3().crossVectors(tan, up).normalize();

      const leftEdge = pt.clone().addScaledVector(right, -HALF_ROAD);
      const rightEdge = pt.clone().addScaledVector(right, HALF_ROAD);

      roadPositions.push(leftEdge.x, 0.02, leftEdge.z);
      roadPositions.push(rightEdge.x, 0.02, rightEdge.z);
      roadNormals.push(0, 1, 0, 0, 1, 0);

      const vCoord = (i / N) * (this.trackLength / 10.5);
      roadUVs.push(0, vCoord, 1, vCoord);

      if (i < N) {
        const base = i * 2;
        roadIndices.push(base, base + 1, base + 2);
        roadIndices.push(base + 1, base + 3, base + 2);

        leftRailPts.push(pt.clone().addScaledVector(right, -(HALF_ROAD + 0.85)).setY(0.55));
        rightRailPts.push(pt.clone().addScaledVector(right, HALF_ROAD + 0.85).setY(0.55));
      }
    }

    const roadGeo = new THREE.BufferGeometry();
    roadGeo.setAttribute('position', new THREE.Float32BufferAttribute(roadPositions, 3));
    roadGeo.setAttribute('normal', new THREE.Float32BufferAttribute(roadNormals, 3));
    roadGeo.setAttribute('uv', new THREE.Float32BufferAttribute(roadUVs, 2));
    roadGeo.setIndex(roadIndices);

    const roadMesh = new THREE.Mesh(
      roadGeo,
      new THREE.MeshStandardMaterial({
        map: createRoadTexture(),
        roughness: 0.82,
        metalness: 0.08,
      })
    );
    this.scene.add(roadMesh);

    // Continuous smooth tubular guardrails along both sides of the loop
    const railMat = new THREE.MeshStandardMaterial({ color: '#64748b', roughness: 0.38, metalness: 0.72 });
    const leftRailCurve = new THREE.CatmullRomCurve3(leftRailPts, true);
    const rightRailCurve = new THREE.CatmullRomCurve3(rightRailPts, true);
    this.scene.add(new THREE.Mesh(new THREE.TubeGeometry(leftRailCurve, 320, 0.14, 6, true), railMat));
    this.scene.add(new THREE.Mesh(new THREE.TubeGeometry(rightRailCurve, 320, 0.14, 6, true), railMat));

    // Start / Finish Gantry Arch at u = 0
    this._buildStartArch();

    // Static roadside streetlights, pine trees, and curve chevron signs along the loop
    this._buildCircuitScenery();
  }

  _getTrackFrame(distanceMeters) {
    const wrapped = ((distanceMeters % this.trackLength) + this.trackLength) % this.trackLength;
    const u = wrapped / this.trackLength;
    const point = this.trackCurve.getPointAt(u);
    const tangent = this.trackCurve.getTangentAt(u).normalize();
    const right = new THREE.Vector3().crossVectors(tangent, new THREE.Vector3(0, 1, 0)).normalize();
    return { u, wrapped, point, tangent, right };
  }

  _buildStartArch() {
    const { point, tangent, right } = this._getTrackFrame(8);
    const arch = new THREE.Group();
    arch.position.copy(point);
    const lookTarget = point.clone().add(tangent);
    arch.lookAt(lookTarget);

    const pillarMat = new THREE.MeshStandardMaterial({ color: '#334155', roughness: 0.35, metalness: 0.75 });
    const glowMat = new THREE.MeshBasicMaterial({ color: '#38bdf8' });

    for (const sx of [-(HALF_ROAD + 1.1), HALF_ROAD + 1.1]) {
      const pillar = new THREE.Mesh(new THREE.BoxGeometry(0.65, 6.2, 0.65), pillarMat);
      pillar.position.set(sx, 3.1, 0);
      arch.add(pillar);
    }

    const banner = new THREE.Mesh(new THREE.BoxGeometry(ROAD_WIDTH + 2.8, 1.05, 0.65), pillarMat);
    banner.position.set(0, 5.9, 0);
    const strip = new THREE.Mesh(new THREE.BoxGeometry(ROAD_WIDTH + 2.0, 0.16, 0.7), glowMat);
    strip.position.set(0, 5.45, 0);
    arch.add(banner, strip);

    this.scene.add(arch);
  }

  _buildCircuitScenery() {
    const poleMat = new THREE.MeshStandardMaterial({ color: '#475569', roughness: 0.45, metalness: 0.7 });
    const lampMat = new THREE.MeshBasicMaterial({ color: '#bae6fd' });
    const trunkMat = new THREE.MeshStandardMaterial({ color: '#4a3525', roughness: 0.92 });
    const foliageMat = new THREE.MeshStandardMaterial({ color: '#14532d', roughness: 0.85 });
    const signMat = new THREE.MeshBasicMaterial({ color: '#f59e0b' });

    // Streetlights every 38m along alternating sides
    const lightStep = 38;
    for (let s = 18; s < this.trackLength - 18; s += lightStep) {
      const { point, tangent, right } = this._getTrackFrame(s);
      const side = Math.floor(s / lightStep) % 2 === 0 ? -1 : 1;

      const postGroup = new THREE.Group();
      postGroup.position.copy(point).addScaledVector(right, side * (HALF_ROAD + 1.7));
      postGroup.lookAt(postGroup.position.clone().add(tangent));

      const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.12, 6.4, 6), poleMat);
      pole.position.set(0, 3.2, 0);
      const arm = new THREE.Mesh(new THREE.BoxGeometry(2.1, 0.12, 0.12), poleMat);
      arm.position.set(-side * 1.0, 6.3, 0);
      const bulb = new THREE.Mesh(new THREE.BoxGeometry(0.65, 0.1, 0.25), lampMat);
      bulb.position.set(-side * 1.8, 6.22, 0);

      postGroup.add(pole, arm, bulb);
      this.scene.add(postGroup);
    }

    // Roadside pine trees outside the guardrails (never intruding on the track!)
    const treeStep = 24;
    for (let s = 12; s < this.trackLength; s += treeStep) {
      const { point, right } = this._getTrackFrame(s);
      for (const side of [-1, 1]) {
        const offset = HALF_ROAD + 5.8 + ((s * 13 + (side > 0 ? 7 : 3)) % 14);
        const pos = point.clone().addScaledVector(right, side * offset);
        // Ensure tree doesn't accidentally sit on another section of the loop
        let tooClose = false;
        for (let k = 0; k < 48; k++) {
          const checkPt = this.trackCurve.getPointAt(k / 48);
          if (pos.distanceToSquared(checkPt) < (HALF_ROAD + 2.8) ** 2) {
            tooClose = true;
            break;
          }
        }
        if (tooClose) continue;

        const scale = 0.85 + ((s * 7) % 5) * 0.14;
        const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.24 * scale, 0.36 * scale, 2.4 * scale, 6), trunkMat);
        trunk.position.set(pos.x, 1.2 * scale, pos.z);
        const crown = new THREE.Mesh(new THREE.ConeGeometry(2.1 * scale, 5.8 * scale, 7), foliageMat);
        crown.position.set(pos.x, 4.9 * scale, pos.z);
        this.scene.add(trunk, crown);
      }
    }

    // Subtle yellow curve marker posts on higher-curvature sections
    for (let s = 30; s < this.trackLength; s += 26) {
      const f0 = this._getTrackFrame(s);
      const f1 = this._getTrackFrame(s + 14);
      const crossY = f0.tangent.x * f1.tangent.z - f0.tangent.z * f1.tangent.x;
      if (Math.abs(crossY) > 0.085) {
        // Put chevron marker on outside of the curve
        const outsideSide = crossY > 0 ? -1 : 1;
        const marker = new THREE.Mesh(new THREE.BoxGeometry(0.18, 1.35, 0.9), signMat);
        marker.position.copy(f0.point).addScaledVector(f0.right, outsideSide * (HALF_ROAD + 1.35));
        marker.position.y = 1.25;
        marker.lookAt(marker.position.clone().add(f0.tangent));
        this.scene.add(marker);
      }
    }
  }

  /**
   * Spawns slalom traffic cones and striped hazard barricades strategically across lanes around the loop,
   * always leaving plenty of room to steer smoothly around them!
   */
  _buildObstacles() {
    const hazardTex = createHazardStripeTexture();
    const barrierMat = new THREE.MeshStandardMaterial({ map: hazardTex, roughness: 0.45, metalness: 0.15 });
    const legMat = new THREE.MeshStandardMaterial({ color: '#334155', roughness: 0.5, metalness: 0.7 });
    const beaconMat = new THREE.MeshBasicMaterial({ color: '#fbbf24' });
    const coneMat = new THREE.MeshStandardMaterial({ color: '#f97316', roughness: 0.42 });
    const coneStripeMat = new THREE.MeshBasicMaterial({ color: '#f8fafc' });
    const coneBaseMat = new THREE.MeshStandardMaterial({ color: '#1e293b', roughness: 0.85 });

    // Deterministic slalom layout spaced ~65-80m apart around the circuit (starting safely at s = 72m)
    const layout = [
      { s: 72,   laneX: 0.0,  type: 'cones' },
      { s: 145,  laneX: -2.8, type: 'barricade' },
      { s: 220,  laneX: 2.9,  type: 'cones' },
      { s: 295,  laneX: -0.4, type: 'barricade' },
      { s: 375,  laneX: 3.1,  type: 'barricade' },
      { s: 455,  laneX: -3.0, type: 'cones' },
      { s: 535,  laneX: 0.4,  type: 'cones' },
      { s: 615,  laneX: -2.9, type: 'barricade' },
      { s: 695,  laneX: 2.8,  type: 'cones' },
      { s: 775,  laneX: 0.0,  type: 'barricade' },
      { s: 860,  laneX: -3.1, type: 'cones' },
      { s: 945,  laneX: 2.7,  type: 'barricade' },
      { s: 1030, laneX: -0.5, type: 'cones' },
    ];

    for (const item of layout) {
      if (item.s >= this.trackLength - 55) continue;
      const { point, tangent, right } = this._getTrackFrame(item.s);
      const basePos = point.clone().addScaledVector(right, item.laneX);

      const group = new THREE.Group();
      group.position.copy(basePos);
      group.lookAt(basePos.clone().add(tangent));

      let halfWidth = 1.15;
      if (item.type === 'barricade') {
        halfWidth = 1.45;
        const board = new THREE.Mesh(new THREE.BoxGeometry(2.6, 0.56, 0.18), barrierMat);
        board.position.set(0, 0.92, 0);
        const legL = new THREE.Mesh(new THREE.BoxGeometry(0.14, 1.05, 0.55), legMat);
        legL.position.set(-1.05, 0.52, 0);
        const legR = legL.clone();
        legR.position.x = 1.05;
        const lampL = new THREE.Mesh(new THREE.SphereGeometry(0.11, 10, 8), beaconMat);
        lampL.position.set(-1.05, 1.28, 0);
        const lampR = lampL.clone();
        lampR.position.x = 1.05;
        group.add(board, legL, legR, lampL, lampR);
      } else {
        // Cluster of 3 high-visibility traffic cones
        halfWidth = 1.15;
        for (const cx of [-0.85, 0, 0.85]) {
          const cGroup = new THREE.Group();
          cGroup.position.set(cx, 0, cx === 0 ? -0.35 : 0.2);
          const base = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.07, 0.46), coneBaseMat);
          base.position.y = 0.035;
          const cone = new THREE.Mesh(new THREE.ConeGeometry(0.18, 0.82, 12), coneMat);
          cone.position.y = 0.46;
          const stripe = new THREE.Mesh(new THREE.CylinderGeometry(0.088, 0.118, 0.16, 12), coneStripeMat);
          stripe.position.y = 0.54;
          cGroup.add(base, cone, stripe);
          group.add(cGroup);
        }
      }

      this.scene.add(group);
      this.obstacles.push({
        s: item.s,
        laneX: item.laneX,
        halfWidth,
        type: item.type,
        group,
        homePos: basePos.clone(),
        homeQuat: group.quaternion.clone(),
        knocked: false,
        knockTimer: 0,
        vel: new THREE.Vector3(),
        angVel: new THREE.Vector3(),
        miniU: (basePos.x - this.trackMiniBounds.cx) / this.trackMiniBounds.span,
        miniV: (basePos.z - this.trackMiniBounds.cz) / this.trackMiniBounds.span,
      });
    }
  }

  _resetAllObstacles() {
    for (const obs of this.obstacles) {
      obs.knocked = false;
      obs.knockTimer = 0;
      obs.group.position.copy(obs.homePos);
      obs.group.quaternion.copy(obs.homeQuat);
    }
  }

  /**
   * Builds the Car Rig (cockpit interior, live dashboard, steering wheel, camera, and hand mounts).
   * Everything inside carRig moves smoothly along the static 3D circuit together!
   */
  _buildCarRig() {
    this.carRig = new THREE.Group();
    this.scene.add(this.carRig);

    // Mount driver camera & interior lighting inside carRig
    this.carRig.add(this.camera);
    this._applyCameraPreset();

    const cockpitFill = new THREE.PointLight('#e2e8f0', 1.35, 3.2);
    cockpitFill.position.set(0, 1.38, -0.05);
    this.carRig.add(cockpitFill);

    const dashGlow = new THREE.PointLight('#38bdf8', 0.6, 1.4);
    dashGlow.position.set(0, 1.0, -0.58);
    this.carRig.add(dashGlow);

    // Subtle headlights illuminating the road & obstacles ahead!
    const headlight = new THREE.SpotLight('#e0f2fe', 4.5, 58, Math.PI * 0.28, 0.55, 1.3);
    headlight.position.set(0, 0.82, -1.9);
    headlight.target.position.set(0, 0.1, -24);
    this.carRig.add(headlight, headlight.target);

    // Cockpit interior group (adds subtle body roll on curves!)
    this.cockpitGroup = new THREE.Group();
    this.carRig.add(this.cockpitGroup);

    const dashMat = new THREE.MeshStandardMaterial({ color: '#181e2c', roughness: 0.72, metalness: 0.25 });
    const trimMat = new THREE.MeshStandardMaterial({ color: '#2b3648', roughness: 0.35, metalness: 0.75 });
    const hoodMat = new THREE.MeshStandardMaterial({ color: '#1e3a5f', roughness: 0.24, metalness: 0.72 });

    const dashBody = new THREE.Mesh(new THREE.BoxGeometry(1.62, 0.36, 0.62), dashMat);
    dashBody.position.set(0, 0.78, -0.82);
    this.cockpitGroup.add(dashBody);

    const bezel = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.17, 0.08), dashMat);
    bezel.position.set(0, 1.025, -0.73);
    bezel.rotation.x = -0.14;
    this.cockpitGroup.add(bezel);

    // Live Digital Instrument Cluster (MPH + RPM + Mini-Map Radar + Lap)
    this.dashCanvas = document.createElement('canvas');
    this.dashCanvas.width = 512;
    this.dashCanvas.height = 192;
    this.dashCtx = this.dashCanvas.getContext('2d');
    this.dashTex = new THREE.CanvasTexture(this.dashCanvas);
    this.dashTex.colorSpace = THREE.SRGBColorSpace;

    const clusterScreen = new THREE.Mesh(
      new THREE.PlaneGeometry(0.42, 0.145),
      new THREE.MeshBasicMaterial({ map: this.dashTex })
    );
    clusterScreen.position.set(0, 1.028, -0.686);
    clusterScreen.rotation.x = -0.14;
    this.cockpitGroup.add(clusterScreen);

    const accentBar = new THREE.Mesh(new THREE.BoxGeometry(1.54, 0.014, 0.02), trimMat);
    accentBar.position.set(0, 0.92, -0.52);
    this.cockpitGroup.add(accentBar);

    const consoleBox = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.26, 0.75), dashMat);
    consoleBox.position.set(0.44, 0.62, -0.25);
    this.cockpitGroup.add(consoleBox);

    const pillarGeo = new THREE.BoxGeometry(0.068, 0.78, 0.08);
    const leftPillar = new THREE.Mesh(pillarGeo, dashMat);
    leftPillar.position.set(-0.76, 1.28, -0.74);
    leftPillar.rotation.set(0.55, 0, -0.18);
    const rightPillar = new THREE.Mesh(pillarGeo, dashMat);
    rightPillar.position.set(0.76, 1.28, -0.74);
    rightPillar.rotation.set(0.55, 0, 0.18);

    const roofHeader = new THREE.Mesh(new THREE.BoxGeometry(1.66, 0.08, 0.14), dashMat);
    roofHeader.position.set(0, 1.62, -0.42);
    this.cockpitGroup.add(leftPillar, rightPillar, roofHeader);

    const hood = new THREE.Mesh(new THREE.BoxGeometry(1.48, 0.08, 1.25), hoodMat);
    hood.position.set(0, 0.88, -1.68);
    hood.rotation.x = 0.055;
    this.cockpitGroup.add(hood);

    for (const sx of [-0.88, 0.88]) {
      const housing = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.095, 0.07), hoodMat);
      housing.position.set(sx, 1.03, -0.78);
      const glass = new THREE.Mesh(
        new THREE.PlaneGeometry(0.13, 0.072),
        new THREE.MeshStandardMaterial({ color: '#334155', roughness: 0.08, metalness: 0.95 })
      );
      glass.position.set(sx, 1.03, -0.742);
      this.cockpitGroup.add(housing, glass);
    }

    // Interactive Steering Wheel mounted inside carRig!
    this._buildSteeringWheel();
    this._renderDashboard();
  }

  _buildSteeringWheel() {
    this.wheelMount = new THREE.Group();
    this.wheelMount.position.copy(WHEEL_CENTER);
    this.wheelMount.rotation.x = WHEEL_TILT_X;
    this.carRig.add(this.wheelMount);

    const colMat = new THREE.MeshStandardMaterial({ color: '#1b2230', roughness: 0.5, metalness: 0.6 });
    const column = new THREE.Mesh(new THREE.CylinderGeometry(0.036, 0.044, 0.26, 14), colMat);
    column.rotation.x = Math.PI / 2;
    column.position.set(0, 0, -0.15);
    this.wheelMount.add(column);

    this.wheelGroup = new THREE.Group();
    this.wheelMount.add(this.wheelGroup);

    const rimMat = new THREE.MeshStandardMaterial({ color: '#1f2530', roughness: 0.68, metalness: 0.18 });
    const spokeMat = new THREE.MeshStandardMaterial({ color: '#94a3b8', roughness: 0.28, metalness: 0.82 });
    const hubMat = new THREE.MeshStandardMaterial({ color: '#111827', roughness: 0.45, metalness: 0.55 });

    this.wheelGroup.add(new THREE.Mesh(new THREE.TorusGeometry(WHEEL_RADIUS, 0.022, 18, 56), rimMat));

    this.rimGlowMat = new THREE.MeshBasicMaterial({ color: '#38bdf8', transparent: true, opacity: 0.28 });
    this.wheelGroup.add(new THREE.Mesh(new THREE.TorusGeometry(WHEEL_RADIUS - 0.018, 0.0045, 10, 48), this.rimGlowMat));

    const topStripe = new THREE.Mesh(
      new THREE.TorusGeometry(WHEEL_RADIUS, 0.0235, 14, 12, 0.16),
      new THREE.MeshStandardMaterial({ color: '#ef4444', emissive: '#ef4444', emissiveIntensity: 0.4, roughness: 0.4 })
    );
    topStripe.rotation.z = Math.PI / 2 - 0.08;
    this.wheelGroup.add(topStripe);

    const spokeH = new THREE.Mesh(new THREE.BoxGeometry(WHEEL_RADIUS * 1.84, 0.032, 0.018), spokeMat);
    spokeH.position.set(0, -0.012, -0.006);
    const spokeV = new THREE.Mesh(new THREE.BoxGeometry(0.036, WHEEL_RADIUS * 0.92, 0.018), spokeMat);
    spokeV.position.set(0, -WHEEL_RADIUS * 0.46, -0.006);
    this.wheelGroup.add(spokeH, spokeV);

    const hub = new THREE.Mesh(new THREE.CylinderGeometry(0.056, 0.064, 0.038, 24), hubMat);
    hub.rotation.x = Math.PI / 2;
    hub.position.set(0, -0.006, 0.005);
    this.wheelGroup.add(hub);

    const emblemRing = new THREE.Mesh(
      new THREE.TorusGeometry(0.024, 0.0035, 10, 24),
      new THREE.MeshBasicMaterial({ color: '#38bdf8' })
    );
    emblemRing.position.set(0, -0.006, 0.025);
    this.wheelGroup.add(emblemRing);

    const mkMarker = (color) =>
      new THREE.Mesh(
        new THREE.TorusGeometry(0.028, 0.005, 10, 20),
        new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0 })
      );
    this.gripMarkers = { left: mkMarker('#38bdf8'), right: mkMarker('#f59e0b') };
    this.wheelGroup.add(this.gripMarkers.left, this.gripMarkers.right);
  }

  registerHand(handId, handRig) {
    // Attach hands inside carRig so their coordinates remain strictly cockpit-local (zero world drift!)
    this.carRig.add(handRig.root);
    handRig.guideGroup.visible = false;
  }

  /**
   * Computes cockpit-local hand pose wrapped around the steering wheel rim at angle `rimAngle`.
   * Because both `handRig.root` and `wheelMount` live inside `carRig`, all math stays local to the cockpit!
   */
  _poseHandOnWheelRim(handRig, side, rimAngle) {
    const localRimPos = new THREE.Vector3(
      Math.cos(rimAngle) * WHEEL_RADIUS,
      Math.sin(rimAngle) * WHEEL_RADIUS,
      0.012
    );
    const radialOut = new THREE.Vector3(Math.cos(rimAngle), Math.sin(rimAngle), 0);
    const wheelLocalWrist = localRimPos
      .clone()
      .addScaledVector(radialOut, 0.055)
      .add(new THREE.Vector3(0, -0.025, 0.085));

    // Convert wheelGroup-local position into carRig-local position
    const wheelToRigMat = new THREE.Matrix4().makeTranslation(
      this.wheelMount.position.x,
      this.wheelMount.position.y,
      this.wheelMount.position.z
    );
    const wheelRot = new THREE.Quaternion()
      .setFromEuler(new THREE.Euler(WHEEL_TILT_X, 0, 0, 'XYZ'))
      .multiply(new THREE.Quaternion().setFromEuler(new THREE.Euler(0, 0, this.wheelAngle, 'XYZ')));
    wheelToRigMat.multiply(new THREE.Matrix4().makeRotationFromQuaternion(wheelRot));

    const rigPos = wheelLocalWrist.applyMatrix4(wheelToRigMat);

    const rimTangentRoll = rimAngle - (side === 'left' ? Math.PI : 0);
    const localHandEuler = new THREE.Euler(
      0.16,
      side === 'left' ? -0.28 : 0.28,
      rimTangentRoll * 0.65 + (side === 'left' ? -0.35 : 0.35),
      'YXZ'
    );
    const rigQuat = wheelRot.clone().multiply(new THREE.Quaternion().setFromEuler(localHandEuler));

    handRig.setTarget({
      visible: true,
      position: rigPos,
      quaternion: rigQuat,
      curls: [0.72, 0.88, 0.9, 0.88, 0.84],
      grip: 0.9,
      pinch: 0.5,
    });
  }

  _updateCarRigTransform(dt, steerFactor = 0) {
    const frame = this._getTrackFrame(this.distance);
    const carPos = frame.point.clone().addScaledVector(frame.right, this.carLaneX);

    // Subtle bump shake if an obstacle was struck
    const shakeY = this.bumpShake > 0 ? Math.sin(performance.now() * 0.055) * this.bumpShake * 0.045 : 0;
    carPos.y = shakeY;

    // Align carRig -Z forward along the track tangent (+ slight visual steering slip angle)
    const targetYawOffset = THREE.MathUtils.clamp(steerFactor * 0.075 * Math.min(Math.abs(this.speedMps) / 14, 1), -0.1, 0.1);
    this._smoothYawOffset = THREE.MathUtils.lerp(this._smoothYawOffset, targetYawOffset, 1 - Math.exp(-8 * Math.max(dt, 0.001)));

    const headingAngle = Math.atan2(-frame.tangent.x, -frame.tangent.z) + this._smoothYawOffset;
    this.carRig.position.copy(carPos);
    this.carRig.rotation.set(0, headingAngle, 0, 'YXZ');

    // Subtle cockpit body roll into corners
    const targetRoll = THREE.MathUtils.clamp(-steerFactor * (this.speedMps / 45) * 0.025, -0.035, 0.035);
    this._smoothBodyRoll = THREE.MathUtils.lerp(this._smoothBodyRoll, targetRoll, 1 - Math.exp(-7 * Math.max(dt, 0.001)));
    this.cockpitGroup.rotation.z = this._smoothBodyRoll;

    this.carRig.updateMatrixWorld(true);
    return frame;
  }

  _updateObstacles(dt, carWrappedS) {
    for (const obs of this.obstacles) {
      if (obs.knocked) {
        obs.knockTimer += dt;
        obs.vel.y -= 18 * dt;
        obs.group.position.addScaledVector(obs.vel, dt);
        if (obs.group.position.y < 0.05) {
          obs.group.position.y = 0.05;
          obs.vel.y *= -0.35;
          obs.vel.x *= 0.85;
          obs.vel.z *= 0.85;
        }
        obs.group.rotation.x += obs.angVel.x * dt;
        obs.group.rotation.y += obs.angVel.y * dt;
        obs.group.rotation.z += obs.angVel.z * dt;

        // Reset obstacle once the car has driven far past it
        if (obs.knockTimer > 5.0) {
          obs.knocked = false;
          obs.knockTimer = 0;
          obs.group.position.copy(obs.homePos);
          obs.group.quaternion.copy(obs.homeQuat);
        }
        continue;
      }

      // Shortest signed longitudinal distance around the loop
      let ds = obs.s - carWrappedS;
      if (ds > this.trackLength * 0.5) ds -= this.trackLength;
      if (ds < -this.trackLength * 0.5) ds += this.trackLength;

      if (Math.abs(ds) < 1.9 && Math.abs(obs.laneX - this.carLaneX) < obs.halfWidth + 0.85) {
        // Obstacle hit! Knock it flying cleanly and give tactile cockpit bump
        obs.knocked = true;
        obs.knockTimer = 0;
        this.hits += 1;
        this.hitFlashTimer = 1.1;
        this.bumpShake = 1.0;
        this.speedMps *= 0.62;

        const frame = this._getTrackFrame(obs.s);
        const sideKick = obs.laneX >= this.carLaneX ? 1 : -1;
        const speedMag = Math.max(Math.abs(this.speedMps), 10);
        obs.vel
          .copy(frame.tangent)
          .multiplyScalar(speedMag * 1.15)
          .addScaledVector(frame.right, sideKick * 5.5)
          .add(new THREE.Vector3(0, 6.2, 0));
        obs.angVel.set((Math.random() - 0.5) * 9, (Math.random() - 0.5) * 9, sideKick * 7);
      }
    }
  }

  stepDriving(dt, leftHand, rightHand, driveInputs) {
    const clampedDt = Math.min(dt, 0.05);
    const { mode, steerInput = 0, throttle = 0, brake = 0, handbrake = false, directWheelAngle = null } = driveInputs;

    let leftState = 'open';
    let rightState = 'open';
    let anyGrabbing = false;
    let anyHovering = false;

    if (mode === 'camera') {
      // Camera Mode: hands live inside carRig, compare directly against wheelMount local frame!
      const wheelLocalInv = new THREE.Matrix4().compose(
        this.wheelMount.position,
        new THREE.Quaternion().setFromEuler(new THREE.Euler(WHEEL_TILT_X, 0, 0)),
        new THREE.Vector3(1, 1, 1)
      ).invert();

      let deltaAngleSum = 0;
      let grabCount = 0;

      for (const [side, hand] of [['left', leftHand], ['right', rightHand]]) {
        const grab = this.wheelGrabs[side];
        // Compute grasp centroid in carRig-local space
        const graspWorld = hand.getGraspCentroid();
        const graspRig = this.carRig.worldToLocal(graspWorld.clone());
        const localPt = graspRig.applyMatrix4(wheelLocalInv);

        const r = Math.hypot(localPt.x, localPt.y);
        const rimDist = Math.abs(r - WHEEL_RADIUS);
        const depthDist = Math.abs(localPt.z);

        const isNearRim = hand.visible && rimDist < 0.14 && depthDist < 0.18;
        const graspSignal = Math.max(hand.grip, hand.pinch);
        const wantGrab = hand.visible && graspSignal > 0.44;
        const wantRelease = !hand.visible || graspSignal < 0.28;

        const currentHandAngle = Math.atan2(localPt.y, localPt.x);

        if (!grab.grabbed && wantGrab && isNearRim) {
          grab.grabbed = true;
          grab.lastHandAngle = currentHandAngle;
          grab.rimAngle = currentHandAngle - this.wheelAngle;
        } else if (grab.grabbed && wantRelease) {
          grab.grabbed = false;
        }

        const marker = this.gripMarkers[side];
        if (grab.grabbed) {
          const dAngle = wrapAngleDelta(currentHandAngle - grab.lastHandAngle);
          grab.lastHandAngle = currentHandAngle;
          deltaAngleSum += dAngle;
          grabCount += 1;
          anyGrabbing = true;

          marker.position.set(
            Math.cos(grab.rimAngle) * WHEEL_RADIUS,
            Math.sin(grab.rimAngle) * WHEEL_RADIUS,
            0.015
          );
          marker.material.opacity = 0.9;
          this._poseHandOnWheelRim(hand, side, grab.rimAngle);
          hand.update(clampedDt, 26);

          if (side === 'left') leftState = 'steering';
          else rightState = 'steering';
        } else {
          marker.material.opacity = 0;
          if (isNearRim) {
            anyHovering = true;
            if (side === 'left') leftState = 'hover';
            else rightState = 'hover';
          }
        }
        hand.setInteractionState(side === 'left' ? leftState : rightState, null);
      }

      if (grabCount > 0) {
        this.wheelAngle = THREE.MathUtils.clamp(
          this.wheelAngle + (deltaAngleSum / grabCount) * 0.78,
          -MAX_WHEEL_ANGLE,
          MAX_WHEEL_ANGLE
        );
      } else {
        const casterStrength = 2.4 + Math.abs(this.speedMps) * 0.12;
        this.wheelAngle *= Math.exp(-casterStrength * clampedDt);
      }
    } else {
      this.wheelGrabs.left.grabbed = false;
      this.wheelGrabs.right.grabbed = false;
      anyGrabbing = true;

      if (directWheelAngle !== null) {
        const target = THREE.MathUtils.clamp(directWheelAngle, -1.65, 1.65);
        this.wheelAngle = THREE.MathUtils.lerp(this.wheelAngle, target, 1 - Math.exp(-9.0 * clampedDt));
      } else if (Math.abs(steerInput) > 0.01) {
        this.wheelAngle = THREE.MathUtils.clamp(this.wheelAngle + steerInput * 2.0 * clampedDt, -1.35, 1.35);
      } else {
        const caster = 4.6 + Math.abs(this.speedMps) * 0.1;
        this.wheelAngle *= Math.exp(-caster * clampedDt);
      }

      this.wheelGroup.rotation.z = this.wheelAngle;
      this._poseHandOnWheelRim(leftHand, 'left', Math.PI - 0.12);
      this._poseHandOnWheelRim(rightHand, 'right', 0.12);
      leftHand.update(clampedDt, 30);
      rightHand.update(clampedDt, 30);
      leftHand.setInteractionState('steering', null);
      rightHand.setInteractionState('steering', null);

      this.gripMarkers.left.position.set(Math.cos(Math.PI - 0.12) * WHEEL_RADIUS, Math.sin(Math.PI - 0.12) * WHEEL_RADIUS, 0.015);
      this.gripMarkers.right.position.set(Math.cos(0.12) * WHEEL_RADIUS, Math.sin(0.12) * WHEEL_RADIUS, 0.015);
      this.gripMarkers.left.material.opacity = 0.65;
      this.gripMarkers.right.material.opacity = 0.65;

      leftState = 'steering';
      rightState = 'steering';
    }

    this.wheelGroup.rotation.z = this.wheelAngle;
    this.rimGlowMat.color.set(anyGrabbing ? '#34d399' : anyHovering ? '#e0f2fe' : '#38bdf8');
    this.rimGlowMat.opacity = anyGrabbing ? 0.72 : anyHovering ? 0.55 : 0.24;

    // === SMOOTH VEHICLE DYNAMICS ALONG CLOSED CIRCUIT ===
    let effThrottle = throttle;
    let effBrake = brake;
    if (this.autoCruise && throttle < 0.05 && brake < 0.05 && !handbrake) {
      if (this.speedMps < this.cruiseTargetMps) {
        effThrottle = THREE.MathUtils.clamp((this.cruiseTargetMps - this.speedMps) * 0.25, 0, 0.68);
      }
    }

    const maxFwdSpeed = 54.0; // ~120 MPH
    const maxRevSpeed = -12.0;

    if (handbrake) {
      this.speedMps *= Math.exp(-5.5 * clampedDt);
    } else if (effThrottle > 0.02) {
      this.speedMps = Math.min(maxFwdSpeed, this.speedMps + effThrottle * 14.0 * clampedDt);
    } else if (effBrake > 0.02) {
      if (this.speedMps > 0.5) {
        this.speedMps = Math.max(0, this.speedMps - effBrake * 21.0 * clampedDt);
      } else {
        this.speedMps = Math.max(maxRevSpeed, this.speedMps - effBrake * 8.5 * clampedDt);
      }
    } else {
      this.speedMps *= Math.exp(-0.32 * clampedDt);
      if (Math.abs(this.speedMps) < 0.04) this.speedMps = 0;
    }

    // Advance smoothly along track arc-length (zero discrete snapping!)
    const prevLap = Math.floor(Math.max(0, this.distance) / this.trackLength) + 1;
    this.distance += this.speedMps * clampedDt;
    if (this.distance < 0) this.distance += this.trackLength;
    this.lap = Math.floor(this.distance / this.trackLength) + 1;
    if (this.lap > prevLap) {
      this._resetAllObstacles();
    }

    // Calm progressive lateral lane steering
    const rawSteer = THREE.MathUtils.clamp(this.wheelAngle / 1.45, -1.5, 1.5);
    const steerFactor = Math.sign(rawSteer) * (0.45 * Math.abs(rawSteer) + 0.55 * rawSteer * rawSteer);
    const speedDir = Math.sign(this.speedMps);
    const lateralSpeed = -steerFactor * Math.min(Math.abs(this.speedMps), 22) * 0.18 * speedDir;
    this.carLaneX = THREE.MathUtils.clamp(this.carLaneX + lateralSpeed * clampedDt, -MAX_LANE_X, MAX_LANE_X);

    // Decay bump shake & hit flash
    if (this.bumpShake > 0) this.bumpShake = Math.max(0, this.bumpShake - clampedDt * 2.8);
    if (this.hitFlashTimer > 0) this.hitFlashTimer = Math.max(0, this.hitFlashTimer - clampedDt);

    // Update smooth car rig transform + check obstacle collisions
    const frame = this._updateCarRigTransform(clampedDt, steerFactor);
    this._updateObstacles(clampedDt, frame.wrapped);

    const mph = Math.abs(this.speedMps * 2.23694);
    const gear = this.speedMps < -0.2 ? 'R' : mph < 0.5 ? 'N' : 'D';
    const gearBand = (mph % 26) / 26;
    const targetRpm = gear === 'N' ? 850 : 1400 + gearBand * 5400 + effThrottle * 900;
    this.rpm = THREE.MathUtils.lerp(this.rpm, targetRpm, 8 * clampedDt);

    this._renderDashboard(mph, gear, frame.point);
    this.renderer.render(this.scene, this.camera);

    return {
      leftState,
      rightState,
      mph: Math.round(mph),
      gear,
      lap: this.lap,
      hits: this.hits,
      wheelDeg: Math.round(THREE.MathUtils.radToDeg(this.wheelAngle)),
    };
  }

  _renderDashboard(mph = 0, gear = 'N', carWorldPos = null) {
    const ctx = this.dashCtx;
    const w = this.dashCanvas.width;
    const h = this.dashCanvas.height;

    ctx.fillStyle = this.hitFlashTimer > 0 ? '#2b1015' : '#090f1d';
    ctx.fillRect(0, 0, w, h);

    ctx.strokeStyle = this.hitFlashTimer > 0 ? '#ef4444' : '#1e3a5f';
    ctx.lineWidth = 4;
    ctx.strokeRect(4, 4, w - 8, h - 8);

    // RPM bar across top
    const rpmFrac = THREE.MathUtils.clamp((this.rpm - 800) / 6800, 0, 1);
    const barCount = 24;
    for (let i = 0; i < barCount; i++) {
      const active = i / barCount < rpmFrac;
      const col = i > 19 ? '#ef4444' : i > 14 ? '#f59e0b' : '#38bdf8';
      ctx.fillStyle = active ? col : 'rgba(148, 163, 184, 0.14)';
      ctx.fillRect(28 + i * 19, 16, 14, 20);
    }

    // Center Digital Speedometer
    ctx.fillStyle = '#f8fafc';
    ctx.font = '800 72px "SF Mono", Menlo, monospace';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(String(Math.round(mph)).padStart(2, '0'), w / 2, 102);

    ctx.fillStyle = '#64748b';
    ctx.font = '700 16px "SF Mono", Menlo, monospace';
    ctx.fillText(`MPH · GEAR ${gear}`, w / 2, 152);

    // Left: Live Closed-Loop Circuit Mini-Map!
    const mapCx = 94;
    const mapCy = 114;
    const mapScale = 104;
    if (this.trackMiniPts.length > 0) {
      ctx.strokeStyle = 'rgba(148, 163, 184, 0.5)';
      ctx.lineWidth = 4;
      ctx.beginPath();
      this.trackMiniPts.forEach((p, idx) => {
        const mx = mapCx + p.u * mapScale;
        const my = mapCy + p.v * mapScale;
        if (idx === 0) ctx.moveTo(mx, my);
        else ctx.lineTo(mx, my);
      });
      ctx.closePath();
      ctx.stroke();

      // Obstacle dots on mini-map
      ctx.fillStyle = '#f97316';
      for (const obs of this.obstacles) {
        if (obs.knocked) continue;
        ctx.beginPath();
        ctx.arc(mapCx + obs.miniU * mapScale, mapCy + obs.miniV * mapScale, 2.5, 0, Math.PI * 2);
        ctx.fill();
      }

      // Live player car blip
      if (carWorldPos) {
        const cu = (carWorldPos.x - this.trackMiniBounds.cx) / this.trackMiniBounds.span;
        const cv = (carWorldPos.z - this.trackMiniBounds.cz) / this.trackMiniBounds.span;
        ctx.fillStyle = '#38bdf8';
        ctx.beginPath();
        ctx.arc(mapCx + cu * mapScale, mapCy + cv * mapScale, 5.2, 0, Math.PI * 2);
        ctx.fill();
      }
    }

    // Right: Lap, Steering Angle, and Status
    const deg = Math.round(THREE.MathUtils.radToDeg(this.wheelAngle));
    ctx.fillStyle = '#38bdf8';
    ctx.font = '700 28px "SF Mono", Menlo, monospace';
    ctx.fillText(`LAP ${this.lap}`, w - 92, 86);

    ctx.fillStyle = '#cbd5e1';
    ctx.font = '600 18px "SF Mono", Menlo, monospace';
    ctx.fillText(`${deg}°`, w - 92, 120);

    ctx.fillStyle = this.hitFlashTimer > 0 ? '#f87171' : this.autoCruise ? '#34d399' : '#64748b';
    ctx.font = '700 14px "SF Mono", Menlo, monospace';
    ctx.fillText(this.hitFlashTimer > 0 ? 'OBSTACLE!' : this.autoCruise ? 'CRUISE ON' : 'MANUAL', w - 92, 152);

    this.dashTex.needsUpdate = true;
  }

  resize(w, h) {
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
  }
}
