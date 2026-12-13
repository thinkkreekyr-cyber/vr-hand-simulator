import * as THREE from 'three';

/**
 * Full 5-Finger Articulated Anthropomorphic Cyber-Hand + Forearm Rig
 *   - Unlimited 360° Forearm Roll (Swing-Twist quaternion decomposition, zero clamps!)
 *   - Unlimited Wrist Orientation (full 3D swing relative to forearm)
 *   - Full-range 5-Finger Splay (wide hand stretch), flexion & slight hyperextension
 *   - True 2-DOF Thumb CMC (radial spread + palmar lift/opposition) + MCP + IP joints
 */
export class HandRig {
  constructor(side = 'right') {
    this.side = side; // 'left' | 'right'
    this.mirrorSign = side === 'right' ? 1 : -1;
    this.baseColor = side === 'left' ? new THREE.Color('#38bdf8') : new THREE.Color('#f59e0b');

    this.root = new THREE.Group();
    this.visible = true;
    this.grip = 0;
    this.pinch = 0;

    // 5 finger joint states:
    //   Thumb [0]: { spread (radial wide stretch), lift (palmar opposition), mcp, ip }
    //   Fingers [1..4]: { splay (abduction), mcp, pip, dip }
    this.fingerJoints = [
      { spread: 0.45, lift: 0.25, mcp: 0.1, ip: 0.1 },
      { splay: 0.08, mcp: 0.1, pip: 0.12, dip: 0.08 },
      { splay: 0.0,  mcp: 0.1, pip: 0.12, dip: 0.08 },
      { splay: -0.06, mcp: 0.1, pip: 0.12, dip: 0.08 },
      { splay: -0.14, mcp: 0.1, pip: 0.12, dip: 0.08 },
    ];
    this._targetJoints = this.fingerJoints.map((j) => ({ ...j }));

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
    const shellMat = new THREE.MeshStandardMaterial({ color: '#8896ab', roughness: 0.32, metalness: 0.56 });
    const darkArmorMat = new THREE.MeshStandardMaterial({ color: '#323f54', roughness: 0.42, metalness: 0.65 });
    const jointMat = new THREE.MeshStandardMaterial({ color: '#1b2331', roughness: 0.45, metalness: 0.78 });
    const padMat = new THREE.MeshStandardMaterial({ color: '#141a24', roughness: 0.9, metalness: 0.08 });
    this.ledMat = new THREE.MeshStandardMaterial({
      color: this.baseColor,
      emissive: this.baseColor,
      emissiveIntensity: 1.35,
      roughness: 0.2,
      metalness: 0.25,
    });

    // === 1. FOREARM GROUP (Unclamped 360° Pronation / Supination Twist + Arm Heading) ===
    this.forearmGroup = new THREE.Group();
    this.root.add(this.forearmGroup);

    const forearmLen = 0.23;
    const forearmMain = new THREE.Mesh(
      new THREE.CylinderGeometry(0.029, 0.041, forearmLen, 14),
      darkArmorMat
    );
    forearmMain.rotation.x = Math.PI / 2;
    forearmMain.scale.set(1.12, 1.0, 0.82);
    forearmMain.position.set(0, -0.002, forearmLen / 2 + 0.018);
    forearmMain.castShadow = true;
    this.forearmGroup.add(forearmMain);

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

    const wristCollar = new THREE.Mesh(
      new THREE.TorusGeometry(0.031, 0.0038, 10, 24),
      this.ledMat
    );
    wristCollar.scale.set(1.12, 0.82, 1);
    wristCollar.position.set(0, 0, 0.018);
    this.forearmGroup.add(wristCollar);

    // === 2. WRIST GIMBAL GROUP ===
    this.wristGroup = new THREE.Group();
    this.forearmGroup.add(this.wristGroup);

    const wristJoint = new THREE.Mesh(new THREE.SphereGeometry(0.025, 14, 12), jointMat);
    wristJoint.scale.set(1.15, 0.78, 0.9);
    this.wristGroup.add(wristJoint);

    const palmLen = 0.086;
    const palmWidth = 0.078;
    const palmMesh = new THREE.Mesh(new THREE.BoxGeometry(palmWidth, 0.021, palmLen), shellMat);
    palmMesh.position.set(0, 0, -palmLen / 2 - 0.006);
    palmMesh.castShadow = true;
    this.wristGroup.add(palmMesh);

    const dorsalCore = new THREE.Mesh(new THREE.BoxGeometry(palmWidth * 0.55, 0.006, palmLen * 0.58), darkArmorMat);
    dorsalCore.position.set(0, 0.012, -palmLen * 0.5 - 0.006);
    this.wristGroup.add(dorsalCore);

    const palmLed = new THREE.Mesh(new THREE.BoxGeometry(palmWidth * 0.42, 0.004, 0.01), this.ledMat);
    palmLed.position.set(0, 0.016, -palmLen * 0.5 - 0.006);
    this.wristGroup.add(palmLed);

    const palmPad = new THREE.Mesh(new THREE.BoxGeometry(palmWidth * 0.82, 0.006, palmLen * 0.78), padMat);
    palmPad.position.set(0, -0.012, -palmLen * 0.52 - 0.006);
    this.wristGroup.add(palmPad);

    const knuckleBar = new THREE.Mesh(new THREE.CylinderGeometry(0.011, 0.011, palmWidth * 0.96, 12), darkArmorMat);
    knuckleBar.rotation.z = Math.PI / 2;
    knuckleBar.position.set(0, 0.001, -palmLen - 0.006);
    this.wristGroup.add(knuckleBar);

    this.palmAnchor = new THREE.Object3D();
    this.palmAnchor.position.set(0, -0.015, -palmLen * 0.55);
    this.wristGroup.add(this.palmAnchor);

    this.graspPocketAnchor = new THREE.Object3D();
    this.graspPocketAnchor.position.set(0, -0.042, -palmLen * 0.95);
    this.wristGroup.add(this.graspPocketAnchor);

    // === 3. FIVE ARTICULATED HUMAN-LIKE FINGERS ===
    const s = this.mirrorSign;
    this.fingers = [];
    this.fingers.push(this._buildThumb(s, shellMat, jointMat, padMat));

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
    // True anatomical CMC saddle joint at base of thumb (-X medial for right hand, +X medial for left hand)
    // Neutral mount points forward (-Z) with zero baked twist so spread (Y) & lift (X) match real 3D vector 1:1!
    const mount = new THREE.Group();
    mount.position.set(-0.038 * s, -0.006, -0.024);
    this.wristGroup.add(mount);

    // CMC 2-DOF joint: Y = radial spread out from palm (0 = tucked beside index, +1.4 rad = wide 80° stretch!),
    // X = palmar lift/opposition down toward palm (-X), Z = pronation roll as thumb opposes
    const cmcPivot = new THREE.Group();
    mount.add(cmcPivot);

    cmcPivot.add(new THREE.Mesh(new THREE.SphereGeometry(0.012, 12, 10), jointMat));

    const l0 = 0.038;
    const seg0 = new THREE.Mesh(new THREE.CylinderGeometry(0.0088, 0.0108, l0, 10), shellMat);
    seg0.rotation.x = Math.PI / 2;
    seg0.position.set(0, 0, -l0 / 2);
    seg0.castShadow = true;
    cmcPivot.add(seg0);

    // Thumb MCP joint
    const mcpPivot = new THREE.Group();
    mcpPivot.position.set(0, 0, -l0);
    cmcPivot.add(mcpPivot);
    mcpPivot.add(new THREE.Mesh(new THREE.SphereGeometry(0.0096, 10, 10), jointMat));

    const l1 = 0.029;
    const seg1 = new THREE.Mesh(new THREE.CylinderGeometry(0.0080, 0.0088, l1, 10), shellMat);
    seg1.rotation.x = Math.PI / 2;
    seg1.position.set(0, 0, -l1 / 2);
    seg1.castShadow = true;
    mcpPivot.add(seg1);

    // Thumb IP distal joint
    const ipPivot = new THREE.Group();
    ipPivot.position.set(0, 0, -l1);
    mcpPivot.add(ipPivot);
    ipPivot.add(new THREE.Mesh(new THREE.SphereGeometry(0.0082, 10, 10), jointMat));

    const l2 = 0.025;
    const seg2 = new THREE.Mesh(new THREE.CylinderGeometry(0.0068, 0.0080, l2, 10), shellMat);
    seg2.rotation.x = Math.PI / 2;
    seg2.position.set(0, 0, -l2 / 2);
    seg2.castShadow = true;
    ipPivot.add(seg2);

    const pad = new THREE.Mesh(new THREE.BoxGeometry(0.011, 0.005, l2 * 0.72), padMat);
    pad.position.set(0, -0.006, -l2 * 0.55);
    ipPivot.add(pad);

    const tipCap = new THREE.Mesh(new THREE.SphereGeometry(0.0072, 10, 8), this.ledMat);
    tipCap.position.set(0, -0.001, -l2);
    ipPivot.add(tipCap);

    const tipAnchor = new THREE.Object3D();
    tipAnchor.position.set(0, -0.003, -l2 - 0.004);
    ipPivot.add(tipAnchor);

    return { name: 'thumb', isThumb: true, mount, cmcPivot, mcpPivot, ipPivot, tipAnchor };
  }

  _buildFinger(spec, shellMat, jointMat, padMat) {
    const [l0, l1, l2] = spec.segs;
    const r = spec.r;

    const mount = new THREE.Group();
    mount.position.set(spec.x, spec.y, spec.z);
    this.wristGroup.add(mount);

    const mcpPivot = new THREE.Group();
    mount.add(mcpPivot);
    mcpPivot.add(new THREE.Mesh(new THREE.SphereGeometry(r * 1.15, 10, 10), jointMat));

    const proxMesh = new THREE.Mesh(new THREE.CylinderGeometry(r * 0.92, r * 1.02, l0, 10), shellMat);
    proxMesh.rotation.x = Math.PI / 2;
    proxMesh.position.set(0, 0, -l0 / 2);
    proxMesh.castShadow = true;
    mcpPivot.add(proxMesh);

    const pipPivot = new THREE.Group();
    pipPivot.position.set(0, 0, -l0);
    mcpPivot.add(pipPivot);
    pipPivot.add(new THREE.Mesh(new THREE.SphereGeometry(r * 0.98, 10, 10), jointMat));

    const midMesh = new THREE.Mesh(new THREE.CylinderGeometry(r * 0.82, r * 0.92, l1, 10), shellMat);
    midMesh.rotation.x = Math.PI / 2;
    midMesh.position.set(0, 0, -l1 / 2);
    midMesh.castShadow = true;
    pipPivot.add(midMesh);

    const dipPivot = new THREE.Group();
    dipPivot.position.set(0, 0, -l1);
    pipPivot.add(dipPivot);
    dipPivot.add(new THREE.Mesh(new THREE.SphereGeometry(r * 0.85, 10, 10), jointMat));

    const distMesh = new THREE.Mesh(new THREE.CylinderGeometry(r * 0.68, r * 0.82, l2, 10), shellMat);
    distMesh.rotation.x = Math.PI / 2;
    distMesh.position.set(0, 0, -l2 / 2);
    distMesh.castShadow = true;
    dipPivot.add(distMesh);

    const pad = new THREE.Mesh(new THREE.BoxGeometry(r * 1.4, 0.004, l2 * 0.72), padMat);
    pad.position.set(0, -r * 0.72, -l2 * 0.55);
    dipPivot.add(pad);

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
    this.guideLineMat = new THREE.LineBasicMaterial({ color: this.baseColor, transparent: true, opacity: 0.28 });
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
      // Exact unclamped Swing-Twist decomposition around forearm longitudinal Z axis!
      const twist = new THREE.Quaternion(0, 0, quaternion.z, quaternion.w);
      if (twist.lengthSq() > 1e-6) twist.normalize();
      else twist.identity();
      const swing = twist.clone().invert().multiply(quaternion);
      const id = new THREE.Quaternion();
      this._targetForearmQuat.copy(twist).multiply(id.clone().slerp(swing, 0.35));
      this._targetWristQuat.copy(id.clone().slerp(swing, 0.65));
    }

    if (fingerJoints && fingerJoints.length === 5) {
      // Thumb [0]
      const t0 = fingerJoints[0];
      this._targetJoints[0].spread = t0.spread ?? 0.45;
      this._targetJoints[0].lift = t0.lift ?? 0.25;
      this._targetJoints[0].mcp = t0.mcp ?? 0.1;
      this._targetJoints[0].ip = t0.ip ?? t0.dip ?? 0.1;
      // Fingers [1..4]
      for (let i = 1; i < 5; i++) {
        this._targetJoints[i].splay = fingerJoints[i].splay || 0;
        this._targetJoints[i].mcp = fingerJoints[i].mcp || 0;
        this._targetJoints[i].pip = fingerJoints[i].pip || 0;
        this._targetJoints[i].dip = fingerJoints[i].dip || 0;
      }
    } else if (curls && curls.length >= 5) {
      const c0 = THREE.MathUtils.clamp(curls[0], 0, 1);
      this._targetJoints[0].spread = THREE.MathUtils.lerp(0.62, 0.22, c0);
      this._targetJoints[0].lift = THREE.MathUtils.lerp(0.18, 0.78, c0);
      this._targetJoints[0].mcp = THREE.MathUtils.lerp(0.08, 0.78, c0);
      this._targetJoints[0].ip = THREE.MathUtils.lerp(0.06, 0.92, c0);

      for (let i = 1; i < 5; i++) {
        const c = THREE.MathUtils.clamp(curls[i], 0, 1);
        this._targetJoints[i].splay = (2.3 - i) * 0.08 * (1 - c);
        this._targetJoints[i].mcp = THREE.MathUtils.lerp(0.05, 1.38, c);
        this._targetJoints[i].pip = THREE.MathUtils.lerp(0.06, 1.52, c);
        this._targetJoints[i].dip = THREE.MathUtils.lerp(0.04, 1.05, c);
      }
    }

    if (typeof grip === 'number') this._targetGrip = THREE.MathUtils.clamp(grip, 0, 1);
    if (typeof pinch === 'number') this._targetPinch = THREE.MathUtils.clamp(pinch, 0, 1);
  }

  update(dt, smoothing = 20) {
    const alpha = 1 - Math.exp(-smoothing * Math.min(dt, 0.05));
    this.root.position.lerp(this._targetPos, alpha);
    this.forearmGroup.quaternion.slerp(this._targetForearmQuat, alpha);
    this.wristGroup.quaternion.slerp(this._targetWristQuat, alpha);

    // Thumb [0]
    const ct = this.fingerJoints[0];
    const tt = this._targetJoints[0];
    ct.spread = THREE.MathUtils.lerp(ct.spread, tt.spread, alpha);
    ct.lift = THREE.MathUtils.lerp(ct.lift, tt.lift, alpha);
    ct.mcp = THREE.MathUtils.lerp(ct.mcp, tt.mcp, alpha);
    ct.ip = THREE.MathUtils.lerp(ct.ip, tt.ip, alpha);

    // Fingers [1..4]
    for (let i = 1; i < 5; i++) {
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
    // Thumb [0]: exact radial spread (Y*s opens thumb wide sideways!) + palmar lift (-X) + opposition roll (Z*s)
    const tf = this.fingers[0];
    const tj = this.fingerJoints[0];
    const opposeRoll = THREE.MathUtils.clamp(tj.lift * 0.95, 0, 1.15);
    tf.cmcPivot.rotation.set(-tj.lift, tj.spread * s, opposeRoll * s, 'YXZ');
    tf.mcpPivot.rotation.x = -tj.mcp;
    tf.ipPivot.rotation.x = -tj.ip;

    // Fingers [1..4]: full-range unclamped splay (wide hand stretch!) + flexion/hyperextension
    for (let i = 1; i < 5; i++) {
      const f = this.fingers[i];
      const j = this.fingerJoints[i];
      f.mcpPivot.rotation.set(-j.mcp, j.splay * s, 0, 'YXZ');
      f.pipPivot.rotation.x = -j.pip;
      f.dipPivot.rotation.x = -j.dip;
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

  getIndexTipWorldPosition() {
    const v = new THREE.Vector3();
    this.fingers[1].tipAnchor.getWorldPosition(v);
    return v;
  }

  getGraspCentroid() {
    const tips = this.getTipWorldPositions();
    const pocket = new THREE.Vector3();
    this.graspPocketAnchor.getWorldPosition(pocket);
    const pinchCenter = new THREE.Vector3()
      .addScaledVector(tips[0], 0.36)
      .addScaledVector(tips[1], 0.34)
      .addScaledVector(tips[2], 0.30);
    return pinchCenter.lerp(pocket, 0.38);
  }
}
