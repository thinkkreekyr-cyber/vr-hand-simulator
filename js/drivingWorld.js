import * as THREE from 'three';

export const WHEEL_CENTER = new THREE.Vector3(0, 0.93, -0.44);
export const WHEEL_TILT_X = -0.34; // Tilted ergonomically toward driver
export const WHEEL_RADIUS = 0.195;
const MAX_WHEEL_ANGLE = THREE.MathUtils.degToRad(450); // 1.25 full turns each way

export const DRIVING_WORKSPACE_BOUNDS = {
  minX: -0.42,
  maxX: 0.42,
  minY: 0.68,
  maxY: 1.28,
  minZ: -0.62,
  maxZ: -0.10,
};

function wrapAngleDelta(a) {
  let d = a;
  while (d > Math.PI) d -= Math.PI * 2;
  while (d < -Math.PI) d += Math.PI * 2;
  return d;
}

/**
 * Interactive 3D Driving Simulator Environment:
 *   - First-person sports cockpit with interactive 3D steering wheel, live canvas gauges & side mirrors
 *   - Procedural curving twilight highway with lane markers, guardrails, streetlights & roadside trees
 *   - True 5-finger hand-on-wheel grabbing (one-hand or two-hand hand-over-hand) + Switch Gyro / Stick / Keyboard steering
 */
export class DrivingWorld {
  constructor(renderer, canvas) {
    this.id = 'driving';
    this.renderer = renderer;
    this.canvas = canvas;
    this.active = false;
    this.wideCamera = false;

    // Vehicle physics state
    this.wheelAngle = 0;      // radians (+ = left/CCW, - = right/CW)
    this.wheelVelocity = 0;
    this.speedMps = 0;        // meters/second (positive forward, negative reverse)
    this.carLaneX = 0;        // lateral offset from road center (-4.2 .. +4.2 m)
    this.distance = 0;        // forward distance along procedural curved road
    this.autoCruise = true;   // smooth 42 MPH cruise by default so webcam hand-steering is instant fun!
    this.cruiseTargetMps = 18.8; // ~42 MPH
    this.rpm = 900;

    // Per-hand steering wheel grab state
    this.wheelGrabs = {
      left: { grabbed: false, rimAngle: Math.PI, lastHandAngle: Math.PI },
      right: { grabbed: false, rimAngle: 0, lastHandAngle: 0 },
    };

    this._initScene();
    this._buildCockpit();
    this._buildSteeringWheel();
    this._buildHighwayWorld();
  }

  getWorkspaceBounds() {
    return DRIVING_WORKSPACE_BOUNDS;
  }

  getRestPositions() {
    return {
      left: new THREE.Vector3(-0.22, 0.94, -0.34),
      right: new THREE.Vector3(0.22, 0.94, -0.34),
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
    if (this.wideCamera) {
      this.camera.position.set(0, 1.28, 0.24);
      this.camera.lookAt(0, 0.96, -1.6);
    } else {
      this.camera.position.set(0, 1.23, 0.06);
      this.camera.lookAt(0, 1.0, -2.2);
    }
  }

  toggleAutoCruise() {
    this.autoCruise = !this.autoCruise;
    return this.autoCruise;
  }

  resetCar() {
    this.wheelAngle = 0;
    this.wheelVelocity = 0;
    this.speedMps = 0;
    this.carLaneX = 0;
    this.wheelGrabs.left.grabbed = false;
    this.wheelGrabs.right.grabbed = false;
  }

  _initScene() {
    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color('#0c1528');
    this.scene.fog = new THREE.FogExp2('#131e36', 0.0115);

    this.camera = new THREE.PerspectiveCamera(
      62,
      window.innerWidth / window.innerHeight,
      0.03,
      240
    );
    this._applyCameraPreset();

    // Twilight highway lighting + warm cockpit interior illumination
    const hemi = new THREE.HemisphereLight('#93c5fd', '#1e293b', 0.9);
    this.scene.add(hemi);

    const sun = new THREE.DirectionalLight('#fdba74', 2.1);
    sun.position.set(-18, 22, -65);
    this.scene.add(sun);

    const cockpitFill = new THREE.PointLight('#e2e8f0', 1.3, 3.2);
    cockpitFill.position.set(0, 1.38, -0.05);
    this.scene.add(cockpitFill);

    const dashGlow = new THREE.PointLight('#38bdf8', 0.6, 1.4);
    dashGlow.position.set(0, 1.0, -0.58);
    this.scene.add(dashGlow);
  }

  _buildCockpit() {
    this.cockpitGroup = new THREE.Group();
    this.scene.add(this.cockpitGroup);

    const dashMat = new THREE.MeshStandardMaterial({ color: '#181e2c', roughness: 0.72, metalness: 0.25 });
    const trimMat = new THREE.MeshStandardMaterial({ color: '#2b3648', roughness: 0.35, metalness: 0.75 });
    const hoodMat = new THREE.MeshStandardMaterial({ color: '#1e3a5f', roughness: 0.24, metalness: 0.72 });

    // Main sculpted dashboard shelf
    const dashBody = new THREE.Mesh(new THREE.BoxGeometry(1.62, 0.36, 0.62), dashMat);
    dashBody.position.set(0, 0.78, -0.82);
    this.cockpitGroup.add(dashBody);

    // Sleek low-profile instrument cluster bezel behind screen (never obscures gauges!)
    const bezel = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.17, 0.08), dashMat);
    bezel.position.set(0, 1.025, -0.73);
    bezel.rotation.x = -0.14;
    this.cockpitGroup.add(bezel);

    // Live Digital Instrument Cluster canvas (clearly visible through upper steering wheel rim)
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

    // Metallic dash accent strip
    const accentBar = new THREE.Mesh(new THREE.BoxGeometry(1.54, 0.014, 0.02), trimMat);
    accentBar.position.set(0, 0.92, -0.52);
    this.cockpitGroup.add(accentBar);

    // Center console divider on right
    const consoleBox = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.26, 0.75), dashMat);
    consoleBox.position.set(0.44, 0.62, -0.25);
    this.cockpitGroup.add(consoleBox);

    // Windshield A-pillars & roof header framing driver view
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

    // Car hood visible through lower windshield
    const hood = new THREE.Mesh(new THREE.BoxGeometry(1.48, 0.08, 1.25), hoodMat);
    hood.position.set(0, 0.88, -1.68);
    hood.rotation.x = 0.055;
    this.cockpitGroup.add(hood);

    // Left & Right side mirrors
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

    this._renderDashboard();
  }

  _buildSteeringWheel() {
    // Tilted steering column mount
    this.wheelMount = new THREE.Group();
    this.wheelMount.position.copy(WHEEL_CENTER);
    this.wheelMount.rotation.x = WHEEL_TILT_X;
    this.scene.add(this.wheelMount);

    const colMat = new THREE.MeshStandardMaterial({ color: '#1b2230', roughness: 0.5, metalness: 0.6 });
    const column = new THREE.Mesh(new THREE.CylinderGeometry(0.036, 0.044, 0.26, 14), colMat);
    column.rotation.x = Math.PI / 2;
    column.position.set(0, 0, -0.15);
    this.wheelMount.add(column);

    // Rotating Steering Wheel Group (rotates around local Z!)
    this.wheelGroup = new THREE.Group();
    this.wheelMount.add(this.wheelGroup);

    const rimMat = new THREE.MeshStandardMaterial({
      color: '#1f2530',
      roughness: 0.68,
      metalness: 0.18,
    });
    const spokeMat = new THREE.MeshStandardMaterial({
      color: '#94a3b8',
      roughness: 0.28,
      metalness: 0.82,
    });
    const hubMat = new THREE.MeshStandardMaterial({
      color: '#111827',
      roughness: 0.45,
      metalness: 0.55,
    });

    // Main circular padded steering wheel rim
    const rim = new THREE.Mesh(new THREE.TorusGeometry(WHEEL_RADIUS, 0.022, 18, 56), rimMat);
    this.wheelGroup.add(rim);

    // Glowing inner rim status ring (highlights when hovering/grabbing wheel!)
    this.rimGlowMat = new THREE.MeshBasicMaterial({
      color: '#38bdf8',
      transparent: true,
      opacity: 0.28,
    });
    const rimGlow = new THREE.Mesh(new THREE.TorusGeometry(WHEEL_RADIUS - 0.018, 0.0045, 10, 48), this.rimGlowMat);
    this.wheelGroup.add(rimGlow);

    // Bright red 12-o'clock motorsport top-center stripe
    const topStripe = new THREE.Mesh(
      new THREE.TorusGeometry(WHEEL_RADIUS, 0.0235, 14, 12, 0.16),
      new THREE.MeshStandardMaterial({ color: '#ef4444', emissive: '#ef4444', emissiveIntensity: 0.4, roughness: 0.4 })
    );
    topStripe.rotation.z = Math.PI / 2 - 0.08;
    this.wheelGroup.add(topStripe);

    // 3 Brushed Aluminum Spokes (Left, Right, Bottom)
    const spokeH = new THREE.Mesh(new THREE.BoxGeometry(WHEEL_RADIUS * 1.84, 0.032, 0.018), spokeMat);
    spokeH.position.set(0, -0.012, -0.006);
    const spokeV = new THREE.Mesh(new THREE.BoxGeometry(0.036, WHEEL_RADIUS * 0.92, 0.018), spokeMat);
    spokeV.position.set(0, -WHEEL_RADIUS * 0.46, -0.006);
    this.wheelGroup.add(spokeH, spokeV);

    // Center Airbag / Emblem Hub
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

    // Visual grip markers for left/right hands on rim
    const mkMarker = (color) =>
      new THREE.Mesh(
        new THREE.TorusGeometry(0.028, 0.005, 10, 20),
        new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0 })
      );
    this.gripMarkers = {
      left: mkMarker('#38bdf8'),
      right: mkMarker('#f59e0b'),
    };
    this.wheelGroup.add(this.gripMarkers.left, this.gripMarkers.right);
  }

  _buildHighwayWorld() {
    this.worldGroup = new THREE.Group();
    this.scene.add(this.worldGroup);

    // Ground terrain
    const ground = new THREE.Mesh(
      new THREE.PlaneGeometry(400, 320),
      new THREE.MeshStandardMaterial({ color: '#0f1c1d', roughness: 0.95 })
    );
    ground.rotation.x = -Math.PI / 2;
    ground.position.set(0, -0.05, -120);
    this.worldGroup.add(ground);

    // Distant twilight sunset glow disc + mountain silhouettes
    const sunDisc = new THREE.Mesh(
      new THREE.CircleGeometry(18, 32),
      new THREE.MeshBasicMaterial({ color: '#fb923c', fog: false })
    );
    sunDisc.position.set(-22, 16, -210);
    this.worldGroup.add(sunDisc);

    const mtnMat = new THREE.MeshBasicMaterial({ color: '#141e33', fog: false });
    for (let i = -5; i <= 5; i++) {
      const h = 14 + ((Math.abs(i * 17) % 14));
      const cone = new THREE.Mesh(new THREE.ConeGeometry(22 + (Math.abs(i) % 3) * 8, h, 5), mtnMat);
      cone.position.set(i * 28, h / 2 - 2, -195);
      this.worldGroup.add(cone);
    }

    // Dynamic segmented highway (48 segments × 4m = 192m visible road ahead!)
    this.roadSegments = [];
    this.segLen = 4.2;
    this.segCount = 46;

    const asphaltMat = new THREE.MeshStandardMaterial({ color: '#1e2430', roughness: 0.85, metalness: 0.08 });
    const laneMat = new THREE.MeshBasicMaterial({ color: '#e2e8f0' });
    const edgeMat = new THREE.MeshBasicMaterial({ color: '#f59e0b' });
    const railMat = new THREE.MeshStandardMaterial({ color: '#64748b', roughness: 0.4, metalness: 0.7 });
    const poleMat = new THREE.MeshStandardMaterial({ color: '#475569', roughness: 0.5, metalness: 0.7 });
    const lampMat = new THREE.MeshBasicMaterial({ color: '#bae6fd' });
    const trunkMat = new THREE.MeshStandardMaterial({ color: '#4a3525', roughness: 0.9 });
    const foliageMat = new THREE.MeshStandardMaterial({ color: '#14532d', roughness: 0.85 });

    const roadGeo = new THREE.PlaneGeometry(11.5, this.segLen + 0.15);
    const dashGeo = new THREE.PlaneGeometry(0.16, 1.9);
    const edgeGeo = new THREE.PlaneGeometry(0.15, this.segLen + 0.15);
    const railGeo = new THREE.BoxGeometry(0.14, 0.52, this.segLen + 0.15);

    for (let i = 0; i < this.segCount; i++) {
      const seg = new THREE.Group();

      const road = new THREE.Mesh(roadGeo, asphaltMat);
      road.rotation.x = -Math.PI / 2;
      seg.add(road);

      // Shoulder yellow stripes
      for (const sx of [-5.2, 5.2]) {
        const edge = new THREE.Mesh(edgeGeo, edgeMat);
        edge.rotation.x = -Math.PI / 2;
        edge.position.set(sx, 0.015, 0);
        seg.add(edge);

        const rail = new THREE.Mesh(railGeo, railMat);
        rail.position.set(sx > 0 ? 6.1 : -6.1, 0.45, 0);
        seg.add(rail);
      }

      // Dashed lane dividers (every other segment)
      if (i % 2 === 0) {
        for (const lx of [-1.85, 1.85]) {
          const dash = new THREE.Mesh(dashGeo, laneMat);
          dash.rotation.x = -Math.PI / 2;
          dash.position.set(lx, 0.018, 0);
          seg.add(dash);
        }
      }

      // Streetlights every 5 segments
      if (i % 5 === 0) {
        for (const side of [-1, 1]) {
          const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.11, 6.2, 6), poleMat);
          pole.position.set(side * 6.8, 3.1, 0);
          const arm = new THREE.Mesh(new THREE.BoxGeometry(1.8, 0.1, 0.1), poleMat);
          arm.position.set(side * 5.9, 6.15, 0);
          const bulb = new THREE.Mesh(new THREE.BoxGeometry(0.55, 0.08, 0.22), lampMat);
          bulb.position.set(side * 5.2, 6.08, 0);
          seg.add(pole, arm, bulb);
        }
      }

      // Roadside trees on alternating sides
      if (i % 3 === 1) {
        for (const side of [-1, 1]) {
          const xOff = side * (9.5 + ((i * 7) % 6));
          const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.32, 2.2, 6), trunkMat);
          trunk.position.set(xOff, 1.1, 0);
          const crown = new THREE.Mesh(new THREE.ConeGeometry(1.9, 5.2, 7), foliageMat);
          crown.position.set(xOff, 4.4, 0);
          seg.add(trunk, crown);
        }
      }

      this.worldGroup.add(seg);
      this.roadSegments.push(seg);
    }

    this._updateRoadGeometry();
  }

  _roadCurveX(s) {
    // Smooth scenic sweeping highway curves
    return Math.sin(s * 0.014) * 14.0 + Math.sin(s * 0.0062 + 1.1) * 9.5;
  }

  _roadHeading(s) {
    return Math.cos(s * 0.014) * 14.0 * 0.014 + Math.cos(s * 0.0062 + 1.1) * 9.5 * 0.0062;
  }

  _updateRoadGeometry() {
    const baseIdx = Math.floor(this.distance / this.segLen);
    const carRoadX = this._roadCurveX(this.distance);
    const carHeading = this._roadHeading(this.distance);

    for (let i = 0; i < this.segCount; i++) {
      const worldIdx = baseIdx + i - 2;
      const segS = worldIdx * this.segLen;
      const relZ = -(segS - this.distance);
      const curveOffset = this._roadCurveX(segS) - carRoadX - (segS - this.distance) * carHeading;
      const segAngle = -(this._roadHeading(segS) - carHeading);

      const seg = this.roadSegments[i];
      seg.position.set(curveOffset - this.carLaneX, 0, relZ);
      seg.rotation.y = segAngle;
    }
  }

  registerHand(handId, handRig) {
    this.scene.add(handRig.root);
    // Drop guides hidden in cockpit
    handRig.guideGroup.visible = false;
  }

  /**
   * Maps a hand pose at angle `rimAngle` on the steering wheel into world space so the 5-finger hand
   * wraps visually and ergonomically right onto the circular steering wheel rim!
   */
  _poseHandOnWheelRim(handRig, side, rimAngle) {
    const localRimPos = new THREE.Vector3(
      Math.cos(rimAngle) * WHEEL_RADIUS,
      Math.sin(rimAngle) * WHEEL_RADIUS,
      0.012
    );
    // Offset wrist slightly outward/back from rim so fingers curl cleanly over the rim!
    const radialOut = new THREE.Vector3(Math.cos(rimAngle), Math.sin(rimAngle), 0);
    const localWrist = localRimPos.clone().addScaledVector(radialOut, 0.055).add(new THREE.Vector3(0, -0.025, 0.085));

    const worldPos = this.wheelGroup.localToWorld(localWrist.clone());

    // Orient palm facing forward toward rim and rolled smoothly with rim tangent
    const rimTangentRoll = rimAngle - (side === 'left' ? Math.PI : 0);
    const wheelWorldQuat = new THREE.Quaternion();
    this.wheelGroup.getWorldQuaternion(wheelWorldQuat);

    const localHandEuler = new THREE.Euler(
      0.16,
      side === 'left' ? -0.28 : 0.28,
      rimTangentRoll * 0.65 + (side === 'left' ? -0.35 : 0.35),
      'YXZ'
    );
    const targetQuat = wheelWorldQuat.clone().multiply(new THREE.Quaternion().setFromEuler(localHandEuler));

    handRig.setTarget({
      visible: true,
      position: worldPos,
      quaternion: targetQuat,
      curls: [0.72, 0.88, 0.9, 0.88, 0.84],
      grip: 0.9,
      pinch: 0.5,
    });
  }

  /**
   * Synchronizes 5-finger hand interaction with the 3D steering wheel and updates vehicle physics.
   * `driveInputs`: { mode, steerInput, throttle, brake, handbrake, hasDirectSteer }
   */
  stepDriving(dt, leftHand, rightHand, driveInputs) {
    const clampedDt = Math.min(dt, 0.05);
    const { mode, steerInput = 0, throttle = 0, brake = 0, handbrake = false, directWheelAngle = null } = driveInputs;

    let leftState = 'open';
    let rightState = 'open';
    let anyGrabbing = false;
    let anyHovering = false;

    if (mode === 'camera') {
      // === CAMERA MODE: Real 5-finger hands reach out and grab/turn the circular steering wheel rim! ===
      const wheelInvMat = new THREE.Matrix4().copy(this.wheelMount.matrixWorld).invert();
      let deltaAngleSum = 0;
      let grabCount = 0;

      for (const [side, hand] of [['left', leftHand], ['right', rightHand]]) {
        const grab = this.wheelGrabs[side];
        const graspWorld = hand.getGraspCentroid();
        const localPt = graspWorld.clone().applyMatrix4(wheelInvMat);
        const r = Math.hypot(localPt.x, localPt.y);
        const rimDist = Math.abs(r - WHEEL_RADIUS);
        const depthDist = Math.abs(localPt.z);

        const isNearRim = hand.visible && rimDist < 0.135 && depthDist < 0.17;
        const graspSignal = Math.max(hand.grip, hand.pinch);
        const wantGrab = hand.visible && graspSignal > 0.44;
        const wantRelease = !hand.visible || graspSignal < 0.28;

        const currentHandAngle = Math.atan2(localPt.y, localPt.x);

        if (!grab.grabbed && wantGrab && isNearRim) {
          grab.grabbed = true;
          grab.lastHandAngle = currentHandAngle;
          // Store local rim angle inside rotating wheelGroup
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

          // Position glowing rim lock marker & visually wrap hand cleanly onto wheel rim
          marker.position.set(
            Math.cos(grab.rimAngle) * WHEEL_RADIUS,
            Math.sin(grab.rimAngle) * WHEEL_RADIUS,
            0.015
          );
          marker.material.opacity = 0.9;
          this._poseHandOnWheelRim(hand, side, grab.rimAngle);
          hand.update(clampedDt, 28);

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
        // Weighted power-steering feel (0.78 gain prevents jittery twitching)
        this.wheelAngle = THREE.MathUtils.clamp(
          this.wheelAngle + (deltaAngleSum / grabCount) * 0.78,
          -MAX_WHEEL_ANGLE,
          MAX_WHEEL_ANGLE
        );
      } else {
        // Natural self-centering caster torque when hands let go of wheel!
        const casterStrength = 2.4 + Math.abs(this.speedMps) * 0.12;
        this.wheelAngle *= Math.exp(-casterStrength * clampedDt);
      }
    } else {
      // === SWITCH (GYRO / STICK) OR KEYBOARD MODE ===
      this.wheelGrabs.left.grabbed = false;
      this.wheelGrabs.right.grabbed = false;
      anyGrabbing = true;

      if (directWheelAngle !== null) {
        // Smooth damped proportional steering (Switch Stick or Gyro Wheel)
        const target = THREE.MathUtils.clamp(directWheelAngle, -1.65, 1.65);
        this.wheelAngle = THREE.MathUtils.lerp(this.wheelAngle, target, 1 - Math.exp(-9.0 * clampedDt));
      } else if (Math.abs(steerInput) > 0.01) {
        // Calm, controlled keyboard steering rate (2.0 rad/s, capped at smooth highway angle)
        const targetAngle = THREE.MathUtils.clamp(
          this.wheelAngle + steerInput * 2.0 * clampedDt,
          -1.35,
          1.35
        );
        this.wheelAngle = targetAngle;
      } else {
        // Smooth self-centering return to 0°
        const caster = 4.6 + Math.abs(this.speedMps) * 0.1;
        this.wheelAngle *= Math.exp(-caster * clampedDt);
      }

      // Visually lock both 5-finger hands ergonomically at 9-and-3 o'clock on the steering wheel!
      this.wheelGroup.rotation.z = this.wheelAngle;
      this.wheelGroup.updateMatrixWorld(true);
      this._poseHandOnWheelRim(leftHand, 'left', Math.PI - 0.12);
      this._poseHandOnWheelRim(rightHand, 'right', 0.12);
      leftHand.update(clampedDt, 32);
      rightHand.update(clampedDt, 32);
      leftHand.setInteractionState('steering', null);
      rightHand.setInteractionState('steering', null);

      this.gripMarkers.left.position.set(Math.cos(Math.PI - 0.12) * WHEEL_RADIUS, Math.sin(Math.PI - 0.12) * WHEEL_RADIUS, 0.015);
      this.gripMarkers.right.position.set(Math.cos(0.12) * WHEEL_RADIUS, Math.sin(0.12) * WHEEL_RADIUS, 0.015);
      this.gripMarkers.left.material.opacity = 0.65;
      this.gripMarkers.right.material.opacity = 0.65;

      leftState = 'steering';
      rightState = 'steering';
    }

    // Apply wheel rotation & rim glow highlight
    this.wheelGroup.rotation.z = this.wheelAngle;
    this.wheelMount.updateMatrixWorld(true);
    this.rimGlowMat.color.set(anyGrabbing ? '#34d399' : anyHovering ? '#e0f2fe' : '#38bdf8');
    this.rimGlowMat.opacity = anyGrabbing ? 0.72 : anyHovering ? 0.55 : 0.24;

    // === VEHICLE LONGITUDINAL & LATERAL DYNAMICS ===
    let effThrottle = throttle;
    let effBrake = brake;
    if (this.autoCruise && throttle < 0.05 && brake < 0.05 && !handbrake) {
      if (this.speedMps < this.cruiseTargetMps) {
        effThrottle = THREE.MathUtils.clamp((this.cruiseTargetMps - this.speedMps) * 0.25, 0, 0.7);
      }
    }

    const maxFwdSpeed = 58.0; // ~130 MPH
    const maxRevSpeed = -12.0;

    if (handbrake) {
      this.speedMps *= Math.exp(-5.5 * clampedDt);
    } else if (effThrottle > 0.02) {
      this.speedMps = Math.min(maxFwdSpeed, this.speedMps + effThrottle * 14.5 * clampedDt);
    } else if (effBrake > 0.02) {
      if (this.speedMps > 0.5) {
        this.speedMps = Math.max(0, this.speedMps - effBrake * 22.0 * clampedDt);
      } else {
        this.speedMps = Math.max(maxRevSpeed, this.speedMps - effBrake * 8.5 * clampedDt);
      }
    } else {
      // Natural aerodynamic & rolling drag
      this.speedMps *= Math.exp(-0.35 * clampedDt);
      if (Math.abs(this.speedMps) < 0.04) this.speedMps = 0;
    }

    // Move along highway & steer laterally with calm, realistic highway sensitivity
    this.distance += this.speedMps * clampedDt;
    const roadCurvature = this._roadHeading(this.distance + 2.0) - this._roadHeading(this.distance);
    const rawSteer = THREE.MathUtils.clamp(this.wheelAngle / 1.45, -1.5, 1.5);
    // Gentle progressive response so small wheel angles make smooth lane adjustments
    const steerFactor = Math.sign(rawSteer) * (0.45 * Math.abs(rawSteer) + 0.55 * rawSteer * rawSteer);
    const speedDir = Math.sign(this.speedMps);
    const lateralSpeed = -steerFactor * Math.min(Math.abs(this.speedMps), 22) * 0.18 * speedDir;
    const curveDrift = -roadCurvature * this.speedMps * 1.1;

    this.carLaneX = THREE.MathUtils.clamp(this.carLaneX + (lateralSpeed + curveDrift) * clampedDt, -4.45, 4.45);

    // Subtle cockpit body roll & speed rumble for VR immersion
    const targetBodyRoll = THREE.MathUtils.clamp(-steerFactor * (this.speedMps / 40) * 0.028, -0.04, 0.04);
    this.cockpitGroup.rotation.z = THREE.MathUtils.lerp(this.cockpitGroup.rotation.z, targetBodyRoll, 6 * clampedDt);

    // Compute RPM for dashboard gauge
    const mph = Math.abs(this.speedMps * 2.23694);
    const gear = this.speedMps < -0.2 ? 'R' : mph < 0.5 ? 'N' : 'D';
    const gearBand = (mph % 26) / 26;
    const targetRpm = gear === 'N' ? 850 : 1400 + gearBand * 5400 + effThrottle * 900;
    this.rpm = THREE.MathUtils.lerp(this.rpm, targetRpm, 8 * clampedDt);

    this._updateRoadGeometry();
    this._renderDashboard(mph, gear);

    this.renderer.render(this.scene, this.camera);

    return {
      leftState,
      rightState,
      mph: Math.round(mph),
      gear,
      wheelDeg: Math.round(THREE.MathUtils.radToDeg(this.wheelAngle)),
    };
  }

  _renderDashboard(mph = 0, gear = 'N') {
    const ctx = this.dashCtx;
    const w = this.dashCanvas.width;
    const h = this.dashCanvas.height;

    ctx.fillStyle = '#090f1d';
    ctx.fillRect(0, 0, w, h);

    // Subtle glowing border
    ctx.strokeStyle = '#1e3a5f';
    ctx.lineWidth = 4;
    ctx.strokeRect(4, 4, w - 8, h - 8);

    // RPM Bar across top
    const rpmFrac = THREE.MathUtils.clamp((this.rpm - 800) / 6800, 0, 1);
    const barCount = 24;
    for (let i = 0; i < barCount; i++) {
      const active = i / barCount < rpmFrac;
      const col = i > 19 ? '#ef4444' : i > 14 ? '#f59e0b' : '#38bdf8';
      ctx.fillStyle = active ? col : 'rgba(148, 163, 184, 0.14)';
      ctx.fillRect(28 + i * 19, 20, 14, 24);
    }

    // Center Digital Speedometer
    ctx.fillStyle = '#f8fafc';
    ctx.font = '800 76px "SF Mono", Menlo, monospace';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(String(Math.round(mph)).padStart(2, '0'), w / 2, 108);

    ctx.fillStyle = '#64748b';
    ctx.font = '700 18px "SF Mono", Menlo, monospace';
    ctx.fillText('MPH', w / 2, 156);

    // Left: Gear Badge
    ctx.fillStyle = gear === 'R' ? '#f59e0b' : '#34d399';
    ctx.font = '800 48px "SF Mono", Menlo, monospace';
    ctx.fillText(gear, 82, 114);
    ctx.fillStyle = '#64748b';
    ctx.font = '600 14px "SF Mono", Menlo, monospace';
    ctx.fillText('GEAR', 82, 154);

    // Right: Steering Angle + Auto-Cruise
    const deg = Math.round(THREE.MathUtils.radToDeg(this.wheelAngle));
    ctx.fillStyle = '#38bdf8';
    ctx.font = '700 32px "SF Mono", Menlo, monospace';
    ctx.fillText(`${deg}°`, w - 92, 104);
    ctx.fillStyle = this.autoCruise ? '#34d399' : '#64748b';
    ctx.font = '700 14px "SF Mono", Menlo, monospace';
    ctx.fillText(this.autoCruise ? 'CRUISE ON' : 'MANUAL', w - 92, 148);

    this.dashTex.needsUpdate = true;
  }

  resize(w, h) {
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
  }
}
