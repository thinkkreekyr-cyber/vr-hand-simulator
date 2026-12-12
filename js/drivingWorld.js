import * as THREE from 'three';
import { TestFacility, FACILITY_HALF_SIZE } from './testFacility.js';
import { VehiclePhysics } from './vehiclePhysics.js';
import { SteeringSystem } from './steeringSystem.js';

export const WHEEL_CENTER = new THREE.Vector3(0, 0.42, -0.34); // Relative to car CoM (CoM is ~0.55m above ground)
export const WHEEL_TILT_X = -0.34;
export const WHEEL_RADIUS = 0.195;

export const DRIVING_WORKSPACE_BOUNDS = {
  minX: -0.42,
  maxX: 0.42,
  minY: 0.16,
  maxY: 0.78,
  minZ: -0.54,
  maxZ: 0.02,
};

const PHYS_DT = 1 / 120; // Fixed 120 Hz Newtonian physics substep
const VIEW_MODES = ['cockpit', 'wide', 'chase'];

function wrapAngleDelta(a) {
  let d = a;
  while (d > Math.PI) d -= Math.PI * 2;
  while (d < -Math.PI) d += Math.PI * 2;
  return d;
}

/**
 * Open Test-Facility Rigid-Body Driving Simulator:
 *   - 100% Newtonian 4-wheeled rigid body (`VehiclePhysics`, 120 Hz fixed substep, zero spline/road magnetism)
 *   - Exact 15:1 steering rack + Ackermann geometry + Joy-Con Gyro/Thumbstick Priority Override (`SteeringSystem`)
 *   - Intact 3D test-facility coupe with 4 independently suspending/steering/spinning wheels
 *   - 3 camera views: Cockpit (with 5-finger hands & live telemetry cluster), Wide Cockpit, and Chase Cam
 */
export class DrivingWorld {
  constructor(renderer, canvas) {
    this.id = 'driving';
    this.renderer = renderer;
    this.canvas = canvas;
    this.active = false;
    this.viewIndex = 0; // 0=cockpit, 1=wide, 2=chase

    this.autoCruise = false;
    this.cruiseTargetMps = 16.5; // ~37 MPH test cruise
    this._physAccumulator = 0;
    this._cameraWheelTargetDeg = 0;

    // Chase cam smoothed world position & up vector (loop-safe 360° tracking!)
    this._chasePos = new THREE.Vector3(0, 2.8, 21.5);
    this._chaseLook = new THREE.Vector3(0, 0.8, 12);
    this._chaseUp = new THREE.Vector3(0, 1, 0);

    // 3D Tire Friction / Skid Smoke Particle Pool
    this._smokePool = [];
    this._smokeCursor = 0;
    this._smokeEmitAccum = 0;

    // Per-hand steering wheel rim grab state (Camera mode)
    this.wheelGrabs = {
      left: { grabbed: false, rimAngle: Math.PI, lastHandAngle: Math.PI },
      right: { grabbed: false, rimAngle: 0, lastHandAngle: 0 },
    };

    this._initScene();
    this.facility = new TestFacility(this.scene);
    this.physics = new VehiclePhysics(this.facility);
    this.steering = new SteeringSystem({
      wheelbase: this.physics.wheelbase,
      trackWidth: this.physics.trackWidth,
    });

    this._buildCarRig();
    this._initSmokeParticles();
    this._syncVisualsFromPhysics();
  }

  _initSmokeParticles() {
    const geo = new THREE.SphereGeometry(0.24, 7, 6);
    for (let i = 0; i < 64; i++) {
      const mat = new THREE.MeshBasicMaterial({
        color: '#cbd5e1',
        transparent: true,
        opacity: 0,
        depthWrite: false,
      });
      const mesh = new THREE.Mesh(geo, mat);
      mesh.visible = false;
      this.scene.add(mesh);
      this._smokePool.push({
        mesh,
        mat,
        life: 0,
        maxLife: 0.65,
        vel: new THREE.Vector3(),
      });
    }
  }

  _updateTireSmoke(dt) {
    this._smokeEmitAccum += dt;
    const emitNow = this._smokeEmitAccum >= 0.025;
    if (emitNow) this._smokeEmitAccum = 0;

    if (emitNow) {
      for (let i = 0; i < 4; i++) {
        const w = this.physics.wheels[i];
        if (!w.grounded) continue;
        const slipping = Math.abs(w.slipRatio) > 0.22 || Math.abs(w.slipAngleDeg) > 10.5;
        if (!slipping || this.physics.speedMps < 2.2) continue;

        const p = this._smokePool[this._smokeCursor];
        this._smokeCursor = (this._smokeCursor + 1) % this._smokePool.length;
        p.life = 0.001;
        p.maxLife = 0.55 + Math.random() * 0.25;
        p.mesh.visible = true;
        p.mesh.position.copy(w.contactPoint).add(new THREE.Vector3(0, 0.14, 0));
        p.mesh.scale.setScalar(0.65);

        // Surface-dependent friction smoke / spray / dust color!
        if (w.muSurf <= 0.36) p.mat.color.set('#bae6fd');       // Wet spray / Ice mist
        else if (w.muSurf <= 0.62) p.mat.color.set('#b08d69');  // Gravel dust cloud
        else p.mat.color.set('#d1d5db');                        // Asphalt tire smoke

        p.mat.opacity = 0.48;
        p.vel.set((Math.random() - 0.5) * 1.4, 1.1 + Math.random() * 0.8, (Math.random() - 0.5) * 1.4);
      }
    }

    for (const p of this._smokePool) {
      if (p.life <= 0) continue;
      p.life += dt;
      if (p.life >= p.maxLife) {
        p.life = 0;
        p.mesh.visible = false;
        continue;
      }
      const t = p.life / p.maxLife;
      p.mesh.position.addScaledVector(p.vel, dt);
      p.mesh.scale.setScalar(0.65 + t * 2.4);
      p.mat.opacity = (1 - t) * 0.45;
    }
  }

  getWorkspaceBounds() {
    return DRIVING_WORKSPACE_BOUNDS;
  }

  getRestPositions() {
    return {
      left: new THREE.Vector3(-0.22, 0.40, -0.24),
      right: new THREE.Vector3(0.22, 0.40, -0.24),
    };
  }

  setActive(active) {
    this.active = active;
  }

  getViewMode() {
    return VIEW_MODES[this.viewIndex];
  }

  toggleCameraView() {
    this.viewIndex = (this.viewIndex + 1) % VIEW_MODES.length;
    const mode = this.getViewMode();
    this._applyCameraMode();
    return mode === 'cockpit' ? 'Cockpit' : mode === 'wide' ? 'Wide' : 'Chase';
  }

  recenterCamera() {
    this.viewIndex = 0;
    this._applyCameraMode();
  }

  _applyCameraMode() {
    const mode = this.getViewMode();
    if (mode === 'chase') {
      // Detach camera to world scene for smooth spring-damped third-person chase tracking
      if (this.camera.parent !== this.scene) this.scene.add(this.camera);
      this.exteriorRoofGroup.visible = true;
      this.cockpitOnlyGroup.visible = false;
      const back = new THREE.Vector3(0, 2.4, 6.4).applyQuaternion(this.physics.quaternion);
      this._chasePos.copy(this.physics.position).add(back);
      this._chaseLook.copy(this.physics.position).add(new THREE.Vector3(0, 0.5, 0));
    } else {
      if (this.camera.parent !== this.carRig) this.carRig.add(this.camera);
      this.exteriorRoofGroup.visible = false;
      this.cockpitOnlyGroup.visible = true;
      if (mode === 'wide') {
        this.camera.position.set(0, 0.78, 0.34);
        this.camera.rotation.set(-0.14, 0, 0, 'YXZ');
      } else {
        this.camera.position.set(0, 0.72, 0.16);
        this.camera.rotation.set(-0.10, 0, 0, 'YXZ');
      }
    }
  }

  toggleAutoCruise() {
    this.autoCruise = !this.autoCruise;
    return this.autoCruise;
  }

  resetCar() {
    this.physics.reset(0, 14, 0);
    this.steering.reset();
    this._cameraWheelTargetDeg = 0;
    this.facility.resetCones();
    this.wheelGrabs.left.grabbed = false;
    this.wheelGrabs.right.grabbed = false;
    this._syncVisualsFromPhysics();
    this._applyCameraMode();
  }

  _initScene() {
    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color('#0f1a2e');
    this.scene.fog = new THREE.FogExp2('#152238', 0.0028);

    this.camera = new THREE.PerspectiveCamera(
      62,
      window.innerWidth / window.innerHeight,
      0.04,
      620
    );

    const hemi = new THREE.HemisphereLight('#c7e2ff', '#1e293b', 1.05);
    this.scene.add(hemi);

    const sun = new THREE.DirectionalLight('#fff3e0', 2.0);
    sun.position.set(-90, 130, -110);
    this.scene.add(sun);

    const fill = new THREE.DirectionalLight('#60a5fa', 0.55);
    fill.position.set(110, 75, 95);
    this.scene.add(fill);
  }

  _buildCarRig() {
    this.carRig = new THREE.Group();
    this.scene.add(this.carRig);

    // Cockpit lights
    const cockpitFill = new THREE.PointLight('#e2e8f0', 1.35, 3.2);
    cockpitFill.position.set(0, 0.88, 0.05);
    this.carRig.add(cockpitFill);

    const dashGlow = new THREE.PointLight('#38bdf8', 0.55, 1.4);
    dashGlow.position.set(0, 0.50, -0.48);
    this.carRig.add(dashGlow);

    // === INTACT RIGID EXTERIOR CHASSIS (VISIBLE IN CHASE CAM + HOOD/MIRRORS IN COCKPIT) ===
    const bodyPaintMat = new THREE.MeshStandardMaterial({ color: '#1d4ed8', roughness: 0.24, metalness: 0.72 });
    const trimMat = new THREE.MeshStandardMaterial({ color: '#181e2c', roughness: 0.65, metalness: 0.3 });
    const chromeMat = new THREE.MeshStandardMaterial({ color: '#cbd5e1', roughness: 0.25, metalness: 0.85 });
    const glassMat = new THREE.MeshStandardMaterial({
      color: '#0f172a',
      roughness: 0.08,
      metalness: 0.9,
      transparent: true,
      opacity: 0.72,
    });
    this.brakeLightMat = new THREE.MeshStandardMaterial({
      color: '#ef4444',
      emissive: '#ef4444',
      emissiveIntensity: 0.45,
    });

    // Lower rigid tub & front/rear fenders (always visible)
    const lowerTub = new THREE.Mesh(new THREE.BoxGeometry(1.78, 0.44, 4.35), bodyPaintMat);
    lowerTub.position.set(0, 0.05, 0.05);
    this.carRig.add(lowerTub);

    // Hood visible through cockpit windshield
    const hood = new THREE.Mesh(new THREE.BoxGeometry(1.62, 0.14, 1.45), bodyPaintMat);
    hood.position.set(0, 0.34, -1.40);
    hood.rotation.x = 0.05;
    this.carRig.add(hood);

    // Front grille & headlights
    const grille = new THREE.Mesh(new THREE.BoxGeometry(1.32, 0.22, 0.08), trimMat);
    grille.position.set(0, 0.04, -2.14);
    this.carRig.add(grille);

    const headMat = new THREE.MeshBasicMaterial({ color: '#e0f2fe' });
    for (const sx of [-0.66, 0.66]) {
      const hl = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.12, 0.08), headMat);
      hl.position.set(sx, 0.18, -2.13);
      this.carRig.add(hl);
    }

    // Rear spoiler & brake lights (brighten under braking!)
    const rearDeck = new THREE.Mesh(new THREE.BoxGeometry(1.66, 0.22, 0.95), bodyPaintMat);
    rearDeck.position.set(0, 0.36, 1.72);
    const spoilerWing = new THREE.Mesh(new THREE.BoxGeometry(1.76, 0.06, 0.26), trimMat);
    spoilerWing.position.set(0, 0.62, 2.08);
    for (const sx of [-0.6, 0.6]) {
      const strut = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.2, 0.14), trimMat);
      strut.position.set(sx, 0.52, 2.05);
      const tail = new THREE.Mesh(new THREE.BoxGeometry(0.38, 0.12, 0.08), this.brakeLightMat);
      tail.position.set(sx, 0.24, 2.23);
      this.carRig.add(strut, tail);
    }
    this.carRig.add(rearDeck, spoilerWing);

    // Exterior roof & greenhouse (shown in Chase Cam, hidden in Cockpit so it doesn't clip camera!)
    this.exteriorRoofGroup = new THREE.Group();
    const cabin = new THREE.Mesh(new THREE.BoxGeometry(1.52, 0.56, 1.95), glassMat);
    cabin.position.set(0, 0.62, 0.22);
    const roofCap = new THREE.Mesh(new THREE.BoxGeometry(1.48, 0.08, 1.42), bodyPaintMat);
    roofCap.position.set(0, 0.91, 0.25);
    this.exteriorRoofGroup.add(cabin, roofCap);
    this.carRig.add(this.exteriorRoofGroup);

    // === 4 ARTICULATED SUSPENSION WHEELS (VISIBLE STEERING, ACKERMANN, COMPRESSION & SPIN!) ===
    this.wheelVisuals = [];
    const tireMat = new THREE.MeshStandardMaterial({ color: '#11161f', roughness: 0.88, metalness: 0.08 });
    const rimMat = new THREE.MeshStandardMaterial({ color: '#94a3b8', roughness: 0.26, metalness: 0.84 });
    const spokeAccentMat = new THREE.MeshStandardMaterial({ color: '#38bdf8', roughness: 0.35, metalness: 0.6 });

    for (let i = 0; i < 4; i++) {
      const wPhys = this.physics.wheels[i];
      const steerPivot = new THREE.Group();
      steerPivot.position.set(wPhys.localMount.x, wPhys.hubLocalY, wPhys.localMount.z);

      const spinGroup = new THREE.Group();
      steerPivot.add(spinGroup);

      // Tire cylinder (axis along X)
      const tire = new THREE.Mesh(
        new THREE.CylinderGeometry(this.physics.wheelRadius, this.physics.wheelRadius, 0.27, 22),
        tireMat
      );
      tire.rotation.z = Math.PI / 2;
      spinGroup.add(tire);

      // Alloy rim + 5-spoke bar so wheel spin & lockup are super visible!
      const rim = new THREE.Mesh(new THREE.CylinderGeometry(0.21, 0.21, 0.28, 16), rimMat);
      rim.rotation.z = Math.PI / 2;
      spinGroup.add(rim);

      const spoke1 = new THREE.Mesh(new THREE.BoxGeometry(0.29, 0.36, 0.05), spokeAccentMat);
      const spoke2 = new THREE.Mesh(new THREE.BoxGeometry(0.29, 0.05, 0.36), chromeMat);
      spinGroup.add(spoke1, spoke2);

      this.carRig.add(steerPivot);
      this.wheelVisuals.push({ steerPivot, spinGroup });
    }

    // === COCKPIT INTERIOR (SHOWN IN COCKPIT & WIDE VIEWS) ===
    this.cockpitOnlyGroup = new THREE.Group();
    this.carRig.add(this.cockpitOnlyGroup);

    const dashBody = new THREE.Mesh(new THREE.BoxGeometry(1.62, 0.36, 0.62), trimMat);
    dashBody.position.set(0, 0.26, -0.72);
    this.cockpitOnlyGroup.add(dashBody);

    const bezel = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.17, 0.08), trimMat);
    bezel.position.set(0, 0.515, -0.63);
    bezel.rotation.x = -0.14;
    this.cockpitOnlyGroup.add(bezel);

    // Live Digital Instrument Cluster (MPH + RPM + Ackermann + 4-Corner Suspension + Radar Map)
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
    clusterScreen.position.set(0, 0.518, -0.586);
    clusterScreen.rotation.x = -0.14;
    this.cockpitOnlyGroup.add(clusterScreen);

    // A-pillars & roof header
    const pillarGeo = new THREE.BoxGeometry(0.068, 0.78, 0.08);
    const leftPillar = new THREE.Mesh(pillarGeo, trimMat);
    leftPillar.position.set(-0.76, 0.76, -0.64);
    leftPillar.rotation.set(0.55, 0, -0.18);
    const rightPillar = new THREE.Mesh(pillarGeo, trimMat);
    rightPillar.position.set(0.76, 0.76, -0.64);
    rightPillar.rotation.set(0.55, 0, 0.18);
    const roofHeader = new THREE.Mesh(new THREE.BoxGeometry(1.66, 0.08, 0.14), trimMat);
    roofHeader.position.set(0, 1.10, -0.32);
    this.cockpitOnlyGroup.add(leftPillar, rightPillar, roofHeader);

    // Side mirrors
    for (const sx of [-0.90, 0.90]) {
      const housing = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.095, 0.07), bodyPaintMat);
      housing.position.set(sx, 0.52, -0.68);
      this.carRig.add(housing);
    }

    // 900° Interactive Steering Wheel
    this._buildSteeringWheel();
    this._applyCameraMode();
    this._renderDashboard({ wheelAngleDeg: 0, flDeg: 0, frDeg: 0, activeSource: 'CENTER' });
  }

  _buildSteeringWheel() {
    this.wheelMount = new THREE.Group();
    this.wheelMount.position.copy(WHEEL_CENTER);
    this.wheelMount.rotation.x = WHEEL_TILT_X;
    this.cockpitOnlyGroup.add(this.wheelMount);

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
    // Attach hands inside cockpitOnlyGroup so they disappear cleanly in Chase Cam and stay local in Cockpit!
    this.cockpitOnlyGroup.add(handRig.root);
    handRig.guideGroup.visible = false;
  }

  _poseHandOnWheelRim(handRig, side, rimAngle, visualWheelRotZ) {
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

    const wheelToRigMat = new THREE.Matrix4().makeTranslation(
      this.wheelMount.position.x,
      this.wheelMount.position.y,
      this.wheelMount.position.z
    );
    const wheelRot = new THREE.Quaternion()
      .setFromEuler(new THREE.Euler(WHEEL_TILT_X, 0, 0, 'XYZ'))
      .multiply(new THREE.Quaternion().setFromEuler(new THREE.Euler(0, 0, visualWheelRotZ, 'XYZ')));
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

  _syncVisualsFromPhysics() {
    this.carRig.position.copy(this.physics.position);
    this.carRig.quaternion.copy(this.physics.quaternion);
    this.carRig.updateMatrixWorld(true);

    // Sync all 4 independent wheel visuals (compression height, Ackermann steer angle, spin!)
    for (let i = 0; i < 4; i++) {
      const w = this.physics.wheels[i];
      const vis = this.wheelVisuals[i];
      vis.steerPivot.position.set(w.localMount.x, w.hubLocalY, w.localMount.z);
      // Steering sign: +steerRad = CW right turn -> negative Three.js Y rotation!
      vis.steerPivot.rotation.y = -w.steerRad;
      // Forward spin (+omega) rolls wheel forward (-X rotation in Three.js!)
      vis.spinGroup.rotation.x = -w.spinAngle;
    }
  }

  stepDriving(dt, leftHand, rightHand, driveInputs) {
    const clampedDt = Math.min(dt, 0.05);
    const {
      mode = 'keyboard',
      rawStick = 0,
      gyroTiltDeg = 0,
      gyroEnabled = false,
      keyboardSteer = 0,
      cameraSteerDeg = null,
      cameraActive = false,
      leftCurlPreview = 0.85,
      rightCurlPreview = 0.85,
      throttle = 0,
      brake = 0,
      handbrake = false,
    } = driveInputs;

    let leftState = 'open';
    let rightState = 'open';
    let anyGrabbing = false;
    let anyHovering = false;
    let cameraWheelDeg = null;

    // Visual Three.js rotation around +Z: negative wheelAngleDeg (CCW left) -> positive rotation.z!
    let visualWheelRotZ = -THREE.MathUtils.degToRad(this.steering.wheelAngleDeg);

    // === REACTIVE CAMERA-BASED VIRTUAL STEERING WHEEL ===
    if (mode === 'camera' && cameraActive && cameraSteerDeg !== null) {
      cameraWheelDeg = THREE.MathUtils.clamp(cameraSteerDeg, -450, 450);
      anyGrabbing = true;
      leftState = brake > 0.1 ? 'grabbing' : 'steering';
      rightState = throttle > 0.1 ? 'grabbing' : 'steering';
    }

    // === FIXED 120 Hz NEWTONIAN RIGID-BODY & STEERING ACCUMULATOR ===
    let effThrottle = throttle;
    if (this.autoCruise && throttle < 0.05 && brake < 0.05 && !handbrake) {
      if (this.physics.forwardSpeedMps < this.cruiseTargetMps) {
        effThrottle = THREE.MathUtils.clamp((this.cruiseTargetMps - this.physics.forwardSpeedMps) * 0.22, 0, 0.65);
      }
    }

    this._physAccumulator = Math.min(this._physAccumulator + clampedDt, 0.06);
    let steerOut = {
      wheelAngleDeg: this.steering.wheelAngleDeg,
      wheelAngleRad: THREE.MathUtils.degToRad(this.steering.wheelAngleDeg),
      centerTireDeg: this.steering.centerTireDeg,
      flDeg: this.steering.flDeg,
      frDeg: this.steering.frDeg,
      flRad: THREE.MathUtils.degToRad(this.steering.flDeg),
      frRad: THREE.MathUtils.degToRad(this.steering.frDeg),
      activeSource: this.steering.activeSource,
      blendWeight: this.steering.blendWeight,
    };

    while (this._physAccumulator >= PHYS_DT) {
      steerOut = this.steering.step(PHYS_DT, {
        mode: mode === 'camera' && cameraWheelDeg === null ? 'free' : mode,
        gyroTiltDeg,
        gyroEnabled,
        rawStick,
        keyboardSteer,
        cameraWheelDeg,
        speedMps: this.physics.forwardSpeedMps,
      });

      this.physics.stepSubstep(PHYS_DT, {
        flRad: steerOut.flRad,
        frRad: steerOut.frRad,
        throttle: effThrottle,
        brake,
        handbrake,
      });

      this._physAccumulator -= PHYS_DT;
    }

    // Update wheel mesh & brake lights
    visualWheelRotZ = -steerOut.wheelAngleRad;
    this.wheelGroup.rotation.z = visualWheelRotZ;
    this.brakeLightMat.emissiveIntensity = brake > 0.05 || handbrake ? 2.6 : 0.45;

    // Pose 5-finger hands ergonomically on the 900° steering wheel (reflects live grip curl in Camera mode too!)
    const lockHandsOnWheel = mode !== 'camera' || cameraActive;
    if (lockHandsOnWheel) {
      anyGrabbing = true;
      this._poseHandOnWheelRim(leftHand, 'left', Math.PI - 0.12, visualWheelRotZ);
      this._poseHandOnWheelRim(rightHand, 'right', 0.12, visualWheelRotZ);
      if (mode === 'camera') {
        const lc = THREE.MathUtils.clamp(0.35 + leftCurlPreview * 0.65, 0.3, 1.0);
        const rc = THREE.MathUtils.clamp(0.35 + rightCurlPreview * 0.65, 0.3, 1.0);
        leftHand.setTarget({ curls: [lc * 0.85, lc, lc, lc, lc * 0.95], grip: leftCurlPreview });
        rightHand.setTarget({ curls: [rc * 0.85, rc, rc, rc, rc * 0.95], grip: rightCurlPreview });
      }
      leftHand.update(clampedDt, 32);
      rightHand.update(clampedDt, 32);
      leftHand.setInteractionState(leftState === 'open' ? 'steering' : leftState, null);
      rightHand.setInteractionState(rightState === 'open' ? 'steering' : rightState, null);

      this.gripMarkers.left.position.set(Math.cos(Math.PI - 0.12) * WHEEL_RADIUS, Math.sin(Math.PI - 0.12) * WHEEL_RADIUS, 0.015);
      this.gripMarkers.right.position.set(Math.cos(0.12) * WHEEL_RADIUS, Math.sin(0.12) * WHEEL_RADIUS, 0.015);
      this.gripMarkers.left.material.opacity = brake > 0.1 ? 0.95 : 0.6;
      this.gripMarkers.right.material.opacity = throttle > 0.1 ? 0.95 : 0.6;
      if (mode !== 'camera') {
        leftState = 'steering';
        rightState = 'steering';
      }
    } else {
      this.gripMarkers.left.material.opacity = 0;
      this.gripMarkers.right.material.opacity = 0;
    }

    this.rimGlowMat.color.set(anyGrabbing ? '#34d399' : anyHovering ? '#e0f2fe' : '#38bdf8');
    this.rimGlowMat.opacity = anyGrabbing ? 0.72 : anyHovering ? 0.55 : 0.24;

    // Sync intact 3D vehicle body, 4 suspension wheels, tire smoke & knockable cones
    this._syncVisualsFromPhysics();
    this._updateTireSmoke(clampedDt);
    this.facility.updateCones(clampedDt, this.physics.position, this.physics.velocity);

    // Loop-safe Chase Cam: follows upright on ground, smoothly follows chassisUp through 360° vertical loops!
    if (this.getViewMode() === 'chase') {
      const fwd = new THREE.Vector3(0, 0, -1).applyQuaternion(this.physics.quaternion);
      const carUp = new THREE.Vector3(0, 1, 0).applyQuaternion(this.physics.quaternion);
      const targetUp = this.physics.onLoop ? carUp : new THREE.Vector3(0, 1, 0);
      if (!this.physics.onLoop) {
        fwd.y = 0;
        if (fwd.lengthSq() > 0.001) fwd.normalize();
        else fwd.set(0, 0, -1);
      }

      const desiredPos = this.physics.position
        .clone()
        .addScaledVector(fwd, -6.4)
        .addScaledVector(targetUp, 2.35);
      const desiredLook = this.physics.position
        .clone()
        .addScaledVector(fwd, 3.4)
        .addScaledVector(targetUp, 0.55);
      const a = 1 - Math.exp(-8.5 * clampedDt);
      this._chasePos.lerp(desiredPos, a);
      this._chaseLook.lerp(desiredLook, a);
      this._chaseUp.lerp(targetUp, 1 - Math.exp(-6.0 * clampedDt)).normalize();
      this.camera.up.copy(this._chaseUp);
      this.camera.position.copy(this._chasePos);
      this.camera.lookAt(this._chaseLook);
    } else {
      this.camera.up.set(0, 1, 0);
    }

    const mph = Math.round(Math.abs(this.physics.forwardSpeedMps * 2.23694));
    const gear = this.physics.getGearLabel();
    this._renderDashboard(steerOut, mph, gear, throttle, brake);
    this.renderer.render(this.scene, this.camera);

    return {
      leftState,
      rightState,
      mph,
      gear,
      wheelDeg: Math.round(steerOut.wheelAngleDeg),
      flDeg: Number(steerOut.flDeg.toFixed(1)),
      frDeg: Number(steerOut.frDeg.toFixed(1)),
      activeSource: steerOut.activeSource,
      zone: this.physics.currentZone,
      mu: Number(this.physics.currentMu.toFixed(2)),
      airborne: this.physics.airborneCount === 4,
      onLoop: this.physics.onLoop,
    };
  }

  _renderDashboard(steerOut, mph = 0, gear = 'N', throttle = 0, brake = 0) {
    const ctx = this.dashCtx;
    const w = this.dashCanvas.width;
    const h = this.dashCanvas.height;

    ctx.fillStyle = this.physics.wallHitTimer > 0 ? '#2b1218' : '#090f1d';
    ctx.fillRect(0, 0, w, h);

    ctx.strokeStyle = this.physics.wallHitTimer > 0 ? '#f59e0b' : '#1e3a5f';
    ctx.lineWidth = 4;
    ctx.strokeRect(4, 4, w - 8, h - 8);

    // RPM Bar across top
    const rpmFrac = THREE.MathUtils.clamp((this.physics.engineRpm - 850) / 6350, 0, 1);
    for (let i = 0; i < 24; i++) {
      const on = i / 24 < rpmFrac;
      const col = i > 19 ? '#ef4444' : i > 14 ? '#f59e0b' : '#38bdf8';
      ctx.fillStyle = on ? col : 'rgba(148, 163, 184, 0.14)';
      ctx.fillRect(28 + i * 19, 14, 14, 18);
    }

    // Center Digital Speedometer + Ackermann Readout
    ctx.fillStyle = '#f8fafc';
    ctx.font = '800 66px "SF Mono", Menlo, monospace';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(String(mph).padStart(2, '0'), w / 2, 88);

    ctx.fillStyle = '#38bdf8';
    ctx.font = '700 15px "SF Mono", Menlo, monospace';
    ctx.fillText(`MPH · GEAR ${gear} · ${Math.round(steerOut.wheelAngleDeg)}°`, w / 2, 134);

    ctx.fillStyle = '#94a3b8';
    ctx.font = '600 12px "SF Mono", Menlo, monospace';
    ctx.fillText(`FL ${steerOut.flDeg.toFixed(1)}° / FR ${steerOut.frDeg.toFixed(1)}° · μ ${this.physics.currentMu.toFixed(2)}`, w / 2, 160);

    // Tiny live GAS (green) & BRAKE (red) bars flanking center speedo
    const pedH = 66;
    ctx.fillStyle = 'rgba(30, 41, 59, 0.85)';
    ctx.fillRect(156, 62, 10, pedH);
    ctx.fillRect(w - 166, 62, 10, pedH);
    ctx.fillStyle = '#ef4444';
    ctx.fillRect(156, 62 + pedH * (1 - brake), 10, pedH * brake);
    ctx.fillStyle = '#34d399';
    ctx.fillRect(w - 166, 62 + pedH * (1 - throttle), 10, pedH * throttle);

    // Left: Open Proving Ground Facility Radar Map
    const mapCx = 82;
    const mapCy = 110;
    const mapR = 54;
    ctx.fillStyle = '#111827';
    ctx.fillRect(mapCx - mapR, mapCy - mapR, mapR * 2, mapR * 2);
    ctx.strokeStyle = '#334155';
    ctx.lineWidth = 2;
    ctx.strokeRect(mapCx - mapR, mapCy - mapR, mapR * 2, mapR * 2);

    const toMap = (wx, wz) => [
      mapCx + (wx / FACILITY_HALF_SIZE) * (mapR - 4),
      mapCy + (wz / FACILITY_HALF_SIZE) * (mapR - 4),
    ];

    // Wet skidpad circle (cyan), banked bowl (amber), ramps (slate)
    const [wpx, wpz] = toMap(this.facility.wetPad.cx, this.facility.wetPad.cz);
    ctx.fillStyle = 'rgba(56, 189, 248, 0.32)';
    ctx.beginPath();
    ctx.arc(wpx, wpz, (this.facility.wetPad.radius / FACILITY_HALF_SIZE) * mapR, 0, Math.PI * 2);
    ctx.fill();

    const [bbx, bbz] = toMap(this.facility.bankedBowl.cx, this.facility.bankedBowl.cz);
    ctx.strokeStyle = 'rgba(245, 158, 11, 0.7)';
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.arc(bbx, bbz, ((this.facility.bankedBowl.rInner + this.facility.bankedBowl.rOuter) * 0.5 / FACILITY_HALF_SIZE) * mapR, 0, Math.PI * 2);
    ctx.stroke();

    // Loop-de-Loop markers on proving-ground radar (bright cyan & amber rings)
    for (const lp of this.facility.loops) {
      const [lx, lz] = toMap(lp.entryX + lp.shiftX * 0.5, lp.centerZ);
      ctx.strokeStyle = lp.accent;
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.arc(lx, lz, 4.5, 0, Math.PI * 2);
      ctx.stroke();
    }

    // Live Car Position & Heading Arrow
    const [cx, cz] = toMap(this.physics.position.x, this.physics.position.z);
    const fwd = new THREE.Vector3(0, 0, -1).applyQuaternion(this.physics.quaternion);
    const ang = Math.atan2(fwd.z, fwd.x);
    ctx.save();
    ctx.translate(cx, cz);
    ctx.rotate(ang);
    ctx.fillStyle = '#34d399';
    ctx.beginPath();
    ctx.moveTo(7, 0);
    ctx.lineTo(-5, -4);
    ctx.lineTo(-5, 4);
    ctx.closePath();
    ctx.fill();
    ctx.restore();

    // Right: 4-Corner Suspension Load & Weight-Transfer Telemetry Bars (FL, FR, RL, RR)
    const boxX = w - 134;
    ctx.fillStyle = '#94a3b8';
    ctx.font = '700 11px "SF Mono", Menlo, monospace';
    ctx.textAlign = 'left';
    ctx.fillText(steerOut.activeSource.slice(0, 14), boxX, 54);

    const labels = ['FL', 'FR', 'RL', 'RR'];
    for (let i = 0; i < 4; i++) {
      const col = i % 2;
      const row = Math.floor(i / 2);
      const bx = boxX + col * 58;
      const by = 70 + row * 48;
      const loadFrac = THREE.MathUtils.clamp(this.physics.wheels[i].normalLoad / 7500, 0, 1);

      ctx.fillStyle = 'rgba(30, 41, 59, 0.85)';
      ctx.fillRect(bx, by, 48, 34);
      const fillH = Math.round(loadFrac * 30);
      ctx.fillStyle = this.physics.wheels[i].grounded
        ? loadFrac > 0.72 ? '#f59e0b' : '#34d399'
        : '#ef4444';
      ctx.fillRect(bx + 2, by + 32 - fillH, 44, fillH);

      ctx.fillStyle = '#f8fafc';
      ctx.font = '700 10px "SF Mono", Menlo, monospace';
      ctx.fillText(labels[i], bx + 6, by + 13);
    }

    this.dashTex.needsUpdate = true;
  }

  resize(w, h) {
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
  }
}
