import * as THREE from 'three';

/**
 * Full 5-Finger Articulated Anthropomorphic Cyber-Hand + Forearm Rig
 * Kinematic chain:
 *   root (world wrist position)
 *     └─ forearmGroup (carries Forearm Pronation/Supination Roll + arm heading)
 *          ├─ forearm mesh cuff (+Z extending back toward elbow)
 *          └─ wristGroup (carries Wrist Flexion/Extension Pitch + Radial/Ulnar Yaw)
 *               ├─ sculpted metacarpal palm (-Z)
 *               ├─ Thumb (CMC opposition/abduction -> MCP -> IP -> tip)
 *               ├─ Index (MCP splay+flex -> PIP -> DIP -> tip)
 *               ├─ Middle (MCP splay+flex -> PIP -> DIP -> tip)
 *               ├─ Ring (MCP splay+flex -> PIP -> DIP -> tip)
 *               └─ Pinky (MCP splay+flex -> PIP -> DIP -> tip)
 */
export class HandRig {
  constructor(side = 'right') {
    this.side = side; // 'left' | 'right'
    this.mirrorSign = side === 'right' ? 1 : -1; // +1 for right hand (thumb on -X side when palm down), -1 for left
    this.baseColor = side === 'left' ? new THREE.Color('#38bdf8') : new THREE.Color('#f59e0b');

    this.root = new THREE.Group();
    this.visible = true;
    this.grip = 0;
    this.pinch = 0;

    // 5 finger joint states: [{ splay, mcp, pip, dip }, ...] (radians)
    this.fingerJoints = Array.from({ length: 5 }, () => ({ splay: 0, mcp: 0.12, pip: 0.15, dip: 0.1 }));
    this._targetJoints = Array.from({ length: 5 }, () => ({ splay: 0, mcp: 0.12, pip: 0.15, dip: 0.1 }));

    this._targetPos = new THREE.Vector3(side === 'left' ? -0.24 : 0.24, 1.06, 0.18);
    this._targetForearmQuat = new THREE.Quaternion().setFromEuler(new THREE.Euler(-0.18, 0, 0, 'YXZ'));
    this._targetWristQuat = new THREE.Quaternion().setFromEuler(new THREE.Euler(-0.14, 0, 0, 'YXZ'));
    this._targetGrip = 0;
    this._targetPinch = 0;

    this._buildMesh();
    this._buildDropGuide();

    this.root.position.copy(this._targetPos);
    this.forearmGroup.quaternion.copy(this._targetForearmQuat);
    this.wristGroup.quaternion.copy(this._targetWristQuat);
  }

  _buildMesh() {
    const shellMat = new THREE.MeshStandardMaterial({
      color: '#8896ab',
      roughness: 0.32,
      metalness: 0.56,
    });
    const darkArmorMat = new THREE.MeshStandardMaterial({
      color: '#323f54',
      roughness: 0.42,
      metalness: 0.65,
    });
    const jointMat = new THREE.MeshStandardMaterial({
      color: '#1b2331',
      roughness: 0.45,
      metalness: 0.78,
    });
    const padMat = new THREE.MeshStandardMaterial({
      color: '#141a24',
      roughness: 0.9,
      metalness: 0.08,
    });
    this.ledMat = new THREE.MeshStandardMaterial({
      color: this.baseColor,
      emissive: this.baseColor,
      emissiveIntensity: 1.35,
      roughness: 0.2,
      metalness: 0.25,
    });

    // === 1. FOREARM GROUP (Pronation / Supination Roll + Arm Heading) ===
    this.forearmGroup = new THREE.Group();
    this.root.add(this.forearmGroup);

    // Tapered anatomical forearm sleeve extending behind wrist (+Z)
    const forearmLen = 0.23;
    const forearmMain = new THREE.Mesh(
      new THREE.CylinderGeometry(0.029, 0.041, forearmLen, 14),
      darkArmorMat
    );
    forearmMain.rotation.x = Math.PI / 2;
    forearmMain.scale.set(1.12, 1.0, 0.82); // Slightly elliptical like a real forearm (radius + ulna)
    forearmMain.position.set(0, -0.002, forearmLen / 2 + 0.018);
    forearmMain.castShadow = true;
    this.forearmGroup.add(forearmMain);

    // Dorsal forearm armor plate & radius/ulna twin struts (makes forearm rotation super visible!)
    const dorsalPlate = new THREE.Mesh(
      new THREE.BoxGeometry(0.042, 0.011, forearmLen * 0.78),
      shellMat
    );
    dorsalPlate.position.set(0, 0.024, forearmLen * 0.52 + 0.016);
    dorsalPlate.castShadow = true;
    this.forearmGroup.add(dorsalPlate);

    const dorsalLed = new THREE.Mesh(
      new THREE.BoxGeometry(0.01, 0.004, forearmLen * 0.66),
      this.ledMat
    );
    dorsalLed.position.set(0, 0.031, forearmLen * 0.52 + 0.016);
    this.forearmGroup.add(dorsalLed);

    // Glowing wrist collar ring showing forearm twist clearly
    const wristCollar = new THREE.Mesh(
      new THREE.TorusGeometry(0.031, 0.0038, 10, 24),
      this.ledMat
    );
    wristCollar.scale.set(1.12, 0.82, 1);
    wristCollar.position.set(0, 0, 0.018);
    this.forearmGroup.add(wristCollar);

    // === 2. WRIST GIMBAL GROUP (Flexion/Extension Pitch + Radial/Ulnar Yaw) ===
    this.wristGroup = new THREE.Group();
    this.forearmGroup.add(this.wristGroup);

    // Wrist ball joint
    const wristJoint = new THREE.Mesh(
      new THREE.SphereGeometry(0.025, 14, 12),
      jointMat
    );
    wristJoint.scale.set(1.15, 0.78, 0.9);
    this.wristGroup.add(wristJoint);

    // Sculpted anatomical palm extending forward along -Z
    const palmLen = 0.086;
    const palmWidth = 0.078;
    const palmMesh = new THREE.Mesh(
      new THREE.BoxGeometry(palmWidth, 0.021, palmLen),
      shellMat
    );
    palmMesh.position.set(0, 0, -palmLen / 2 - 0.006);
    palmMesh.castShadow = true;
    this.wristGroup.add(palmMesh);

    // Dorsal metacarpal accent core
    const dorsalCore = new THREE.Mesh(
      new THREE.BoxGeometry(palmWidth * 0.55, 0.006, palmLen * 0.58),
      darkArmorMat
    );
    dorsalCore.position.set(0, 0.012, -palmLen * 0.5 - 0.006);
    this.wristGroup.add(dorsalCore);

    const palmLed = new THREE.Mesh(
      new THREE.BoxGeometry(palmWidth * 0.42, 0.004, 0.01),
      this.ledMat
    );
    palmLed.position.set(0, 0.016, -palmLen * 0.5 - 0.006);
    this.wristGroup.add(palmLed);

    // Palmar rubberized grip pad (underside -Y)
    const palmPad = new THREE.Mesh(
      new THREE.BoxGeometry(palmWidth * 0.82, 0.006, palmLen * 0.78),
      padMat
    );
    palmPad.position.set(0, -0.012, -palmLen * 0.52 - 0.006);
    this.wristGroup.add(palmPad);

    // Knuckle bar across distal palm
    const knuckleBar = new THREE.Mesh(
      new THREE.CylinderGeometry(0.011, 0.011, palmWidth * 0.96, 12),
      darkArmorMat
    );
    knuckleBar.rotation.z = Math.PI / 2;
    knuckleBar.position.set(0, 0.001, -palmLen - 0.006);
    this.wristGroup.add(knuckleBar);

    // Reference anchors
    this.palmAnchor = new THREE.Object3D();
    this.palmAnchor.position.set(0, -0.015, -palmLen * 0.55);
    this.wristGroup.add(this.palmAnchor);

    this.graspPocketAnchor = new THREE.Object3D();
    this.graspPocketAnchor.position.set(0, -0.042, -palmLen * 0.95);
    this.wristGroup.add(this.graspPocketAnchor);

    // === 3. FIVE ARTICULATED HUMAN-LIKE FINGERS ===
    // Right hand (mirrorSign = +1): Thumb on -X (medial/left side when palm faces down),
    //   Index = -0.029, Middle = -0.009, Ring = +0.011, Pinky = +0.030
    // Left hand (mirrorSign = -1): mirrored across X!
    const s = this.mirrorSign;
    this.fingers = [];

    // --- FINGER 0: THUMB (CMC opposition base + MCP + IP) ---
    this.fingers.push(this._buildThumb(s, shellMat, jointMat, padMat));

    // --- FINGERS 1..4: INDEX, MIDDLE, RING, PINKY ---
    const fingerSpecs = [
      { name: 'index',  x: -0.029 * s, z: -0.092, y: 0.001, r: 0.0082, segs: [0.040, 0.026, 0.021] },
      { name: 'middle', x: -0.009 * s, z: -0.095, y: 0.003, r: 0.0085, segs: [0.045, 0.029, 0.022] },
      { name: 'ring',   x:  0.011 * s, z: -0.092, y: 0.002, r: 0.0080, segs: [0.041, 0.026, 0.021] },
      { name: 'pinky',  x:  0.030 * s, z: -0.086, y: -0.001, r: 0.0070, segs: [0.033, 0.021, 0.018] },
    ];

    for (const spec of fingerSpecs) {
      this.fingers.push(this._buildFinger(spec, shellMat, jointMat, padMat));
    }

    this._applyFingerJoints();
  }

  _buildThumb(s, shellMat, jointMat, padMat) {
    // Anatomical thumb saddle mount at medial-palmar base of palm
    const mount = new THREE.Group();
    mount.position.set(-0.039 * s, -0.008, -0.026);
    // Natural anatomical cant: angled ~42° outward and ~38° rotated inward around its axis for opposition
    mount.rotation.set(-0.22, 0.65 * s, 0.85 * s, 'YXZ');
    this.wristGroup.add(mount);

    // CMC opposition/abduction pivot
    const mcpPivot = new THREE.Group();
    mount.add(mcpPivot);

    const cmcJoint = new THREE.Mesh(new THREE.SphereGeometry(0.012, 12, 10), jointMat);
    mcpPivot.add(cmcJoint);

    // Metacarpal + Proximal thumb segment
    const l0 = 0.037;
    const seg0 = new THREE.Mesh(new THREE.CylinderGeometry(0.0088, 0.0105, l0, 10), shellMat);
    seg0.rotation.x = Math.PI / 2;
    seg0.position.set(0, 0, -l0 / 2);
    seg0.castShadow = true;
    mcpPivot.add(seg0);

    // Thumb MCP flexion pivot
    const pipPivot = new THREE.Group();
    pipPivot.position.set(0, 0, -l0);
    mcpPivot.add(pipPivot);

    const mcpBall = new THREE.Mesh(new THREE.SphereGeometry(0.0095, 10, 10), jointMat);
    pipPivot.add(mcpBall);

    const l1 = 0.028;
    const seg1 = new THREE.Mesh(new THREE.CylinderGeometry(0.0080, 0.0088, l1, 10), shellMat);
    seg1.rotation.x = Math.PI / 2;
    seg1.position.set(0, 0, -l1 / 2);
    seg1.castShadow = true;
    pipPivot.add(seg1);

    // Thumb IP distal pivot
    const dipPivot = new THREE.Group();
    dipPivot.position.set(0, 0, -l1);
    pipPivot.add(dipPivot);

    const ipBall = new THREE.Mesh(new THREE.SphereGeometry(0.0082, 10, 10), jointMat);
    dipPivot.add(ipBall);

    const l2 = 0.024;
    const seg2 = new THREE.Mesh(new THREE.CylinderGeometry(0.0068, 0.0080, l2, 10), shellMat);
    seg2.rotation.x = Math.PI / 2;
    seg2.position.set(0, 0, -l2 / 2);
    seg2.castShadow = true;
    dipPivot.add(seg2);

    const pad = new THREE.Mesh(new THREE.BoxGeometry(0.011, 0.005, l2 * 0.72), padMat);
    pad.position.set(0, -0.006, -l2 * 0.55);
    dipPivot.add(pad);

    const tipCap = new THREE.Mesh(new THREE.SphereGeometry(0.0072, 10, 8), this.ledMat);
    tipCap.position.set(0, -0.001, -l2);
    dipPivot.add(tipCap);

    const tipAnchor = new THREE.Object3D();
    tipAnchor.position.set(0, -0.003, -l2 - 0.004);
    dipPivot.add(tipAnchor);

    return { name: 'thumb', isThumb: true, mount, mcpPivot, pipPivot, dipPivot, tipAnchor };
  }

  _buildFinger(spec, shellMat, jointMat, padMat) {
    const [l0, l1, l2] = spec.segs;
    const r = spec.r;

    const mount = new THREE.Group();
    mount.position.set(spec.x, spec.y, spec.z);
    this.wristGroup.add(mount);

    // MCP joint (splay Y + flexion X)
    const mcpPivot = new THREE.Group();
    mount.add(mcpPivot);

    const mcpBall = new THREE.Mesh(new THREE.SphereGeometry(r * 1.15, 10, 10), jointMat);
    mcpPivot.add(mcpBall);

    const proxMesh = new THREE.Mesh(new THREE.CylinderGeometry(r * 0.92, r * 1.02, l0, 10), shellMat);
    proxMesh.rotation.x = Math.PI / 2;
    proxMesh.position.set(0, 0, -l0 / 2);
    proxMesh.castShadow = true;
    mcpPivot.add(proxMesh);

    // PIP joint
    const pipPivot = new THREE.Group();
    pipPivot.position.set(0, 0, -l0);
    mcpPivot.add(pipPivot);

    const pipBall = new THREE.Mesh(new THREE.SphereGeometry(r * 0.98, 10, 10), jointMat);
    pipPivot.add(pipBall);

    const midMesh = new THREE.Mesh(new THREE.CylinderGeometry(r * 0.82, r * 0.92, l1, 10), shellMat);
    midMesh.rotation.x = Math.PI / 2;
    midMesh.position.set(0, 0, -l1 / 2);
    midMesh.castShadow = true;
    pipPivot.add(midMesh);

    // DIP joint
    const dipPivot = new THREE.Group();
    dipPivot.position.set(0, 0, -l1);
    pipPivot.add(dipPivot);

    const dipBall = new THREE.Mesh(new THREE.SphereGeometry(r * 0.85, 10, 10), jointMat);
    dipPivot.add(dipBall);

    const distMesh = new THREE.Mesh(new THREE.CylinderGeometry(r * 0.68, r * 0.82, l2, 10), shellMat);
    distMesh.rotation.x = Math.PI / 2;
    distMesh.position.set(0, 0, -l2 / 2);
    distMesh.castShadow = true;
    dipPivot.add(distMesh);

    // Rubberized fingertip pad on palmar face (-Y)
    const pad = new THREE.Mesh(new THREE.BoxGeometry(r * 1.4, 0.004, l2 * 0.72), padMat);
    pad.position.set(0, -r * 0.72, -l2 * 0.55);
    dipPivot.add(pad);

    // Tactile glowing fingertip sensor dome
    const tipCap = new THREE.Mesh(new THREE.SphereGeometry(r * 0.74, 10, 8), this.ledMat);
    tipCap.position.set(0, 0, -l2);
    dipPivot.add(tipCap);

    const tipAnchor = new THREE.Object3D();
    tipAnchor.position.set(0, -0.003, -l2 - 0.003);
    dipPivot.add(tipAnchor);

    return { name: spec.name, isThumb: false, mount, mcpPivot, pipPivot, dipPivot, tipAnchor };
  }

  _buildDropGuide() {
    this.guideGroup = new THREE.Group();

    const lineGeo = new THREE.BufferGeometry().setFromPoints([
      new THREE.Vector3(0, 0, 0),
      new THREE.Vector3(0, -1, 0),
    ]);
    this.guideLineMat = new THREE.LineBasicMaterial({
      color: this.baseColor,
      transparent: true,
      opacity: 0.28,
    });
    this.guideLine = new THREE.Line(lineGeo, this.guideLineMat);
    this.guideGroup.add(this.guideLine);

    const ringGeo = new THREE.RingGeometry(0.026, 0.038, 32);
    this.guideRingMat = new THREE.MeshBasicMaterial({
      color: this.baseColor,
      transparent: true,
      opacity: 0.42,
      side: THREE.DoubleSide,
    });
    this.guideRing = new THREE.Mesh(ringGeo, this.guideRingMat);
    this.guideRing.rotation.x = -Math.PI / 2;
    this.guideGroup.add(this.guideRing);
  }

  /**
   * Set target pose for the 5-finger hand + forearm.
   * Supports either decomposed { forearmQuat, wristQuat } or a combined { quaternion }.
   * Supports either exact { fingerJoints: [{splay, mcp, pip, dip} × 5] } or scalar { curls: [c0..c4] }.
   */
  setTarget({
    position,
    forearmQuat,
    wristQuat,
    quaternion,
    fingerJoints,
    curls,
    grip,
    pinch,
    visible = true,
  }) {
    this.visible = visible;
    this.root.visible = visible;
    this.guideGroup.visible = visible;
    if (!visible) return;

    if (position) this._targetPos.copy(position);

    if (forearmQuat && wristQuat) {
      this._targetForearmQuat.copy(forearmQuat);
      this._targetWristQuat.copy(wristQuat);
    } else if (quaternion) {
      // Decompose combined quaternion: carry roll on forearm, pitch/yaw on wrist for natural look!
      const e = new THREE.Euler().setFromQuaternion(quaternion, 'YXZ');
      this._targetForearmQuat.setFromEuler(new THREE.Euler(e.x * 0.4, e.y * 0.45, e.z, 'YXZ'));
      this._targetWristQuat.setFromEuler(new THREE.Euler(e.x * 0.6, e.y * 0.55, 0, 'YXZ'));
    }

    if (fingerJoints && fingerJoints.length === 5) {
      for (let i = 0; i < 5; i++) {
        this._targetJoints[i].splay = fingerJoints[i].splay || 0;
        this._targetJoints[i].mcp = fingerJoints[i].mcp || 0;
        this._targetJoints[i].pip = fingerJoints[i].pip || 0;
        this._targetJoints[i].dip = fingerJoints[i].dip || 0;
      }
    } else if (curls && curls.length >= 5) {
      for (let i = 0; i < 5; i++) {
        const c = THREE.MathUtils.clamp(curls[i], 0, 1);
        if (i === 0) {
          this._targetJoints[i].splay = THREE.MathUtils.lerp(0.0, 0.55, c);
          this._targetJoints[i].mcp = THREE.MathUtils.lerp(0.08, 0.85, c);
          this._targetJoints[i].pip = THREE.MathUtils.lerp(0.08, 0.72, c);
          this._targetJoints[i].dip = THREE.MathUtils.lerp(0.06, 0.85, c);
        } else {
          this._targetJoints[i].splay = (i - 2.5) * -0.05 * (1 - c);
          this._targetJoints[i].mcp = THREE.MathUtils.lerp(0.06, 1.32, c);
          this._targetJoints[i].pip = THREE.MathUtils.lerp(0.08, 1.48, c);
          this._targetJoints[i].dip = THREE.MathUtils.lerp(0.05, 1.02, c);
        }
      }
    }

    if (typeof grip === 'number') this._targetGrip = THREE.MathUtils.clamp(grip, 0, 1);
    if (typeof pinch === 'number') this._targetPinch = THREE.MathUtils.clamp(pinch, 0, 1);
  }

  update(dt, smoothing = 18) {
    const alpha = 1 - Math.exp(-smoothing * Math.min(dt, 0.05));
    this.root.position.lerp(this._targetPos, alpha);
    this.forearmGroup.quaternion.slerp(this._targetForearmQuat, alpha);
    this.wristGroup.quaternion.slerp(this._targetWristQuat, alpha);

    for (let i = 0; i < 5; i++) {
      const cur = this.fingerJoints[i];
      const tgt = this._targetJoints[i];
      cur.splay = THREE.MathUtils.lerp(cur.splay, tgt.splay, alpha);
      cur.mcp = THREE.MathUtils.lerp(cur.mcp, tgt.mcp, alpha);
      cur.pip = THREE.MathUtils.lerp(cur.pip, tgt.pip, alpha);
      cur.dip = THREE.MathUtils.lerp(cur.dip, tgt.dip, alpha);
    }

    this.grip = THREE.MathUtils.lerp(this.grip, this._targetGrip, alpha);
    this.pinch = THREE.MathUtils.lerp(this.pinch, this._targetPinch, alpha);

    this._applyFingerJoints();
    this.root.updateMatrixWorld(true);
  }

  _applyFingerJoints() {
    const s = this.mirrorSign;
    for (let i = 0; i < 5; i++) {
      const f = this.fingers[i];
      const j = this.fingerJoints[i];
      if (f.isThumb) {
        // Thumb opposition swings inward (-Y*s) and curls toward palm (-X)
        f.mcpPivot.rotation.set(-j.mcp * 0.55, -j.splay * s, 0, 'YXZ');
        f.pipPivot.rotation.x = -j.pip;
        f.dipPivot.rotation.x = -j.dip;
      } else {
        // Fingers curl downward toward palmar side (-X rotation bends -Z toward -Y!)
        f.mcpPivot.rotation.set(-j.mcp, j.splay * s, 0, 'YXZ');
        f.pipPivot.rotation.x = -j.pip;
        f.dipPivot.rotation.x = -j.dip;
      }
    }
  }

  setInteractionState(state, guideFloorY = null) {
    let color = this.baseColor;
    let intensity = 1.3;
    let ringScale = 1.0;

    if (state === 'grabbing' || state === 'steering') {
      color = new THREE.Color('#34d399');
      intensity = 2.4;
      ringScale = 1.25;
    } else if (state === 'hover') {
      color = new THREE.Color('#e0f2fe');
      intensity = 2.0;
      ringScale = 1.45;
    } else if (state === 'pinching') {
      intensity = 1.85;
      ringScale = 0.85;
    }

    this.ledMat.color.copy(color);
    this.ledMat.emissive.copy(color);
    this.ledMat.emissiveIntensity = intensity;

    if (guideFloorY === null) {
      this.guideGroup.visible = false;
      return;
    }

    this.guideGroup.visible = this.visible;
    const centroid = this.getGraspCentroid();
    const dropY = guideFloorY + 0.004;
    const posAttr = this.guideLine.geometry.attributes.position;
    posAttr.setXYZ(0, centroid.x, centroid.y, centroid.z);
    posAttr.setXYZ(1, centroid.x, Math.min(centroid.y, dropY), centroid.z);
    posAttr.needsUpdate = true;

    this.guideRing.position.set(centroid.x, dropY, centroid.z);
    this.guideRing.scale.setScalar(ringScale);
    this.guideLineMat.color.copy(color);
    this.guideRingMat.color.copy(color);
    this.guideRingMat.opacity = state === 'hover' || state === 'grabbing' ? 0.85 : 0.34;
  }

  getWorldPalmQuaternion() {
    const q = new THREE.Quaternion();
    this.wristGroup.getWorldQuaternion(q);
    return q;
  }

  getPalmWorldPosition() {
    const v = new THREE.Vector3();
    this.palmAnchor.getWorldPosition(v);
    return v;
  }

  getTipWorldPositions() {
    return this.fingers.map((f) => {
      const v = new THREE.Vector3();
      f.tipAnchor.getWorldPosition(v);
      return v;
    });
  }

  getGraspCentroid() {
    const tips = this.getTipWorldPositions();
    const pocket = new THREE.Vector3();
    this.graspPocketAnchor.getWorldPosition(pocket);
    // Weighted blend of thumb + index + middle tips and palm pocket for natural pinch & full-hand grasping
    const pinchCenter = new THREE.Vector3()
      .addScaledVector(tips[0], 0.36)
      .addScaledVector(tips[1], 0.34)
      .addScaledVector(tips[2], 0.30);
    return pinchCenter.lerp(pocket, 0.38);
  }
}
