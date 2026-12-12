import * as THREE from 'three';

/**
 * Articulated 3-Finger Mechanical VR Claw
 * Orientation convention in claw local space:
 *   - Wrist/forearm sits at +Z
 *   - Palm hub sits at (0, 0, 0)
 *   - 3 articulated claw fingers extend forward toward -Z (into the workspace)
 */
export class ClawRig {
  constructor(side = 'right') {
    this.side = side; // 'left' | 'right'
    this.baseColor = side === 'left' ? new THREE.Color('#38bdf8') : new THREE.Color('#f59e0b');
    this.root = new THREE.Group();
    this.visible = true;

    this.grip = 0; // 0 = open, 1 = closed
    this.fingerCurls = [0, 0, 0]; // [thumb, upper-left, upper-right]
    this._targetPos = new THREE.Vector3(side === 'left' ? -0.26 : 0.26, 1.05, 0.16);
    this._targetQuat = new THREE.Quaternion().setFromEuler(new THREE.Euler(-0.42, 0, 0, 'YXZ'));
    this._targetCurls = [0, 0, 0];
    this._targetGrip = 0;

    this._buildMesh();
    this._buildDropGuide();

    this.root.position.copy(this._targetPos);
    this.root.quaternion.copy(this._targetQuat);
  }

  _buildMesh() {
    const chassisMat = new THREE.MeshStandardMaterial({
      color: '#7c8ba1',
      roughness: 0.34,
      metalness: 0.52,
    });
    const jointMat = new THREE.MeshStandardMaterial({
      color: '#2d3748',
      roughness: 0.4,
      metalness: 0.7,
    });
    const gripPadMat = new THREE.MeshStandardMaterial({
      color: '#1e293b',
      roughness: 0.88,
      metalness: 0.12,
    });
    this.ledMat = new THREE.MeshStandardMaterial({
      color: this.baseColor,
      emissive: this.baseColor,
      emissiveIntensity: 1.4,
      roughness: 0.2,
      metalness: 0.2,
    });

    // Compact forearm cuff (+Z side) so 3 claw fingers stay clearly visible from VR viewpoint
    const cuff = new THREE.Mesh(
      new THREE.CylinderGeometry(0.03, 0.036, 0.068, 12),
      chassisMat
    );
    cuff.rotation.x = Math.PI / 2;
    cuff.position.set(0, 0, 0.056);
    cuff.castShadow = true;
    this.root.add(cuff);

    // Glowing wrist telemetry ring
    const wristRing = new THREE.Mesh(
      new THREE.TorusGeometry(0.034, 0.0045, 10, 24),
      this.ledMat
    );
    wristRing.position.set(0, 0, 0.032);
    this.root.add(wristRing);

    // Hexagonal palm core hub
    const palmHub = new THREE.Mesh(
      new THREE.CylinderGeometry(0.048, 0.044, 0.042, 6),
      chassisMat
    );
    palmHub.rotation.x = Math.PI / 2;
    palmHub.position.set(0, 0, 0.008);
    palmHub.castShadow = true;
    this.root.add(palmHub);

    // Center palm sensor emitter (faces forward toward -Z)
    const palmEmitter = new THREE.Mesh(
      new THREE.CylinderGeometry(0.018, 0.022, 0.012, 16),
      this.ledMat
    );
    palmEmitter.rotation.x = Math.PI / 2;
    palmEmitter.position.set(0, 0, -0.015);
    this.root.add(palmEmitter);

    // Reference anchor for palm center & grasp pocket
    this.palmAnchor = new THREE.Object3D();
    this.palmAnchor.position.set(0, 0, 0);
    this.root.add(this.palmAnchor);

    this.graspPocketAnchor = new THREE.Object3D();
    this.graspPocketAnchor.position.set(0, 0, -0.095);
    this.root.add(this.graspPocketAnchor);

    // 3 Articulated Claw Fingers spaced radially at 120° around the palm:
    //   0: Bottom opposable thumb prong (-90° = down)
    //   1: Upper-left prong (+150°)
    //   2: Upper-right prong (+30°)
    const fingerAngles = [-Math.PI / 2, (5 * Math.PI) / 6, Math.PI / 6];
    this.fingers = [];

    for (let i = 0; i < 3; i++) {
      const mountAngle = fingerAngles[i];
      // Mount container rotated around Z so local +Y points radially outward from palm center
      const mount = new THREE.Group();
      mount.rotation.z = mountAngle - Math.PI / 2;
      this.root.add(mount);

      // Base knuckle pivot located on palm rim at radial +Y = 0.044, Z = -0.01
      const basePivot = new THREE.Group();
      basePivot.position.set(0, 0.044, -0.01);
      mount.add(basePivot);

      // Base joint cylinder
      const baseJoint = new THREE.Mesh(
        new THREE.CylinderGeometry(0.012, 0.012, 0.024, 12),
        jointMat
      );
      baseJoint.rotation.z = Math.PI / 2;
      baseJoint.castShadow = true;
      basePivot.add(baseJoint);

      // Proximal phalanx extending forward (-Z) and slightly outward (+Y)
      const proxLen = 0.068;
      const proxMesh = new THREE.Mesh(
        new THREE.BoxGeometry(0.018, 0.018, proxLen),
        chassisMat
      );
      proxMesh.position.set(0, 0.004, -proxLen / 2);
      proxMesh.castShadow = true;
      basePivot.add(proxMesh);

      // Accent strip along outer spine of proximal segment
      const spineLed = new THREE.Mesh(
        new THREE.BoxGeometry(0.006, 0.004, proxLen * 0.72),
        this.ledMat
      );
      spineLed.position.set(0, 0.014, -proxLen / 2);
      basePivot.add(spineLed);

      // Mid knuckle pivot at end of proximal segment
      const midPivot = new THREE.Group();
      midPivot.position.set(0, 0.004, -proxLen);
      basePivot.add(midPivot);

      const midJoint = new THREE.Mesh(
        new THREE.CylinderGeometry(0.01, 0.01, 0.022, 12),
        jointMat
      );
      midJoint.rotation.z = Math.PI / 2;
      midJoint.castShadow = true;
      midPivot.add(midJoint);

      // Distal tapered claw tip
      const distLen = 0.062;
      const distMesh = new THREE.Mesh(
        new THREE.BoxGeometry(0.015, 0.014, distLen),
        chassisMat
      );
      distMesh.position.set(0, -0.004, -distLen / 2);
      distMesh.castShadow = true;
      midPivot.add(distMesh);

      // Rubberized high-friction inner grip pad
      const pad = new THREE.Mesh(
        new THREE.BoxGeometry(0.016, 0.007, distLen * 0.75),
        gripPadMat
      );
      pad.position.set(0, -0.011, -distLen * 0.54);
      midPivot.add(pad);

      // Tapered claw tip cap + fingertip tracker anchor
      const tipCap = new THREE.Mesh(
        new THREE.ConeGeometry(0.0095, 0.022, 6),
        this.ledMat
      );
      tipCap.rotation.x = -Math.PI / 2;
      tipCap.position.set(0, -0.006, -distLen - 0.009);
      midPivot.add(tipCap);

      const tipAnchor = new THREE.Object3D();
      tipAnchor.position.set(0, -0.008, -distLen - 0.008);
      midPivot.add(tipAnchor);

      this.fingers.push({ mount, basePivot, midPivot, tipAnchor });
    }

    this._applyFingerPoses();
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
      opacity: 0.3,
    });
    this.guideLine = new THREE.Line(lineGeo, this.guideLineMat);
    this.guideGroup.add(this.guideLine);

    const ringGeo = new THREE.RingGeometry(0.026, 0.038, 32);
    this.guideRingMat = new THREE.MeshBasicMaterial({
      color: this.baseColor,
      transparent: true,
      opacity: 0.45,
      side: THREE.DoubleSide,
    });
    this.guideRing = new THREE.Mesh(ringGeo, this.guideRingMat);
    this.guideRing.rotation.x = -Math.PI / 2;
    this.guideGroup.add(this.guideRing);
  }

  setTarget({ position, quaternion, curls, grip, visible = true }) {
    this.visible = visible;
    this.root.visible = visible;
    this.guideGroup.visible = visible;
    if (!visible) return;

    if (position) this._targetPos.copy(position);
    if (quaternion) this._targetQuat.copy(quaternion);
    if (curls) {
      for (let i = 0; i < 3; i++) {
        this._targetCurls[i] = THREE.MathUtils.clamp(curls[i], 0, 1);
      }
    }
    if (typeof grip === 'number') {
      this._targetGrip = THREE.MathUtils.clamp(grip, 0, 1);
    }
  }

  update(dt, smoothing = 16) {
    const alpha = 1 - Math.exp(-smoothing * Math.min(dt, 0.05));
    this.root.position.lerp(this._targetPos, alpha);
    this.root.quaternion.slerp(this._targetQuat, alpha);

    for (let i = 0; i < 3; i++) {
      this.fingerCurls[i] = THREE.MathUtils.lerp(this.fingerCurls[i], this._targetCurls[i], alpha);
    }
    this.grip = THREE.MathUtils.lerp(this.grip, this._targetGrip, alpha);

    this._applyFingerPoses();
    this.root.updateMatrixWorld(true);
  }

  _applyFingerPoses() {
    for (let i = 0; i < 3; i++) {
      const c = this.fingerCurls[i];
      // Positive X rotation bends the finger radially outward (+Y); negative X closes it inward (-Y)
      const baseAngle = THREE.MathUtils.lerp(0.66, -0.04, c);
      const midAngle = THREE.MathUtils.lerp(-0.32, -1.16, c);
      this.fingers[i].basePivot.rotation.x = baseAngle;
      this.fingers[i].midPivot.rotation.x = midAngle;
    }
  }

  setInteractionState(state, tableTopY) {
    let color = this.baseColor;
    let intensity = 1.3;
    let ringScale = 1.0;

    if (state === 'grabbing') {
      color = new THREE.Color('#34d399');
      intensity = 2.4;
      ringScale = 1.25;
    } else if (state === 'hover') {
      color = new THREE.Color('#e0f2fe');
      intensity = 2.0;
      ringScale = 1.45;
    } else if (state === 'pinching') {
      intensity = 1.8;
      ringScale = 0.8;
    }

    this.ledMat.color.copy(color);
    this.ledMat.emissive.copy(color);
    this.ledMat.emissiveIntensity = intensity;

    // Update vertical drop reticle onto the table top
    const centroid = this.getGraspCentroid();
    const dropY = tableTopY + 0.004;
    const posAttr = this.guideLine.geometry.attributes.position;
    posAttr.setXYZ(0, centroid.x, centroid.y, centroid.z);
    posAttr.setXYZ(1, centroid.x, Math.min(centroid.y, dropY), centroid.z);
    posAttr.needsUpdate = true;

    this.guideRing.position.set(centroid.x, dropY, centroid.z);
    this.guideRing.scale.setScalar(ringScale);
    this.guideLineMat.color.copy(color);
    this.guideRingMat.color.copy(color);
    this.guideRingMat.opacity = state === 'hover' || state === 'grabbing' ? 0.85 : 0.35;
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
    const tipMean = new THREE.Vector3()
      .add(tips[0])
      .add(tips[1])
      .add(tips[2])
      .multiplyScalar(1 / 3);
    // Blend tip centroid and palm pocket for consistent grab point whether open or closed
    return tipMean.lerp(pocket, 0.35);
  }
}
