import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import * as CANNON from 'cannon-es';

export const TABLE_TOP_Y = 0.78;
export const TABLE_WIDTH = 1.65;
export const TABLE_DEPTH = 0.96;
export const WORKSPACE_BOUNDS = {
  minX: -0.76,
  maxX: 0.76,
  minY: TABLE_TOP_Y + 0.045,
  maxY: 1.56,
  minZ: -0.44,
  maxZ: 0.46,
};

function createWoodTexture() {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 512;
  const ctx = canvas.getContext('2d');

  const grad = ctx.createLinearGradient(0, 0, 512, 0);
  grad.addColorStop(0, '#5a3d2b');
  grad.addColorStop(0.5, '#6a4833');
  grad.addColorStop(1, '#5a3d2b');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 512, 512);

  for (let i = 0; i < 160; i++) {
    const y = (i / 160) * 512;
    ctx.strokeStyle = i % 2 === 0 ? 'rgba(35, 20, 12, 0.16)' : 'rgba(145, 102, 70, 0.1)';
    ctx.lineWidth = 1 + (i % 3);
    ctx.beginPath();
    ctx.moveTo(0, y);
    for (let x = 0; x <= 512; x += 32) {
      const wave = Math.sin(x * 0.015 + i * 0.4) * 3.5;
      ctx.lineTo(x, y + wave);
    }
    ctx.stroke();
  }

  ctx.strokeStyle = 'rgba(255, 230, 200, 0.06)';
  ctx.lineWidth = 1;
  for (let g = 0; g <= 512; g += 64) {
    ctx.beginPath();
    ctx.moveTo(g, 0);
    ctx.lineTo(g, 512);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(0, g);
    ctx.lineTo(512, g);
    ctx.stroke();
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(2, 1.2);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function createCubeFaceTexture(accentHex, label) {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 256;
  const ctx = canvas.getContext('2d');

  ctx.fillStyle = '#1b2230';
  ctx.fillRect(0, 0, 256, 256);

  ctx.strokeStyle = 'rgba(255,255,255,0.035)';
  ctx.lineWidth = 2;
  for (let i = -256; i < 512; i += 24) {
    ctx.beginPath();
    ctx.moveTo(i, 0);
    ctx.lineTo(i + 256, 256);
    ctx.stroke();
  }

  ctx.strokeStyle = accentHex;
  ctx.lineWidth = 10;
  ctx.strokeRect(14, 14, 228, 228);

  ctx.strokeStyle = 'rgba(255,255,255,0.18)';
  ctx.lineWidth = 2;
  ctx.strokeRect(32, 32, 192, 192);

  ctx.fillStyle = accentHex;
  const b = 18;
  ctx.fillRect(10, 10, b, b);
  ctx.fillRect(256 - 10 - b, 10, b, b);
  ctx.fillRect(10, 256 - 10 - b, b, b);
  ctx.fillRect(256 - 10 - b, 256 - 10 - b, b, b);

  ctx.strokeStyle = accentHex;
  ctx.globalAlpha = 0.4;
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.arc(128, 128, 46, 0, Math.PI * 2);
  ctx.stroke();
  ctx.globalAlpha = 1;

  ctx.fillStyle = '#e6f2ff';
  ctx.font = '700 34px "SF Mono", Menlo, Consolas, monospace';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(label, 128, 130);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export class SceneWorld {
  constructor(renderer, canvas) {
    this.id = 'workbench';
    this.renderer = renderer;
    this.canvas = canvas;
    this.cubes = [];
    this.handColliders = new Map();
    this.grasps = new Map();
    this.active = true;

    this._initScene();
    this._initPhysics();
    this._buildRoomAndTable();
    this.spawnCube({ x: 0, y: TABLE_TOP_Y + 0.14, z: 0.02, accent: '#38bdf8', label: '01' });
  }

  getWorkspaceBounds() {
    return WORKSPACE_BOUNDS;
  }

  getRestPositions() {
    return {
      left: new THREE.Vector3(-0.25, TABLE_TOP_Y + 0.28, 0.22),
      right: new THREE.Vector3(0.25, TABLE_TOP_Y + 0.28, 0.22),
    };
  }

  setActive(active) {
    this.active = active;
    this.controls.enabled = active;
  }

  _initScene() {
    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color('#0c111b');
    this.scene.fog = new THREE.FogExp2('#0c111b', 0.14);

    this.camera = new THREE.PerspectiveCamera(
      50,
      window.innerWidth / window.innerHeight,
      0.04,
      30
    );
    this.defaultCamPos = new THREE.Vector3(0, 1.66, 1.44);
    this.defaultCamTarget = new THREE.Vector3(0, 0.88, 0.0);
    this.camera.position.copy(this.defaultCamPos);

    this.controls = new OrbitControls(this.camera, this.canvas);
    this.controls.target.copy(this.defaultCamTarget);
    this.controls.enableDamping = true;
    this.controls.dampingFactor = 0.08;
    this.controls.maxPolarAngle = Math.PI * 0.49;
    this.controls.minDistance = 0.65;
    this.controls.maxDistance = 3.8;
    this.controls.update();

    const hemiLight = new THREE.HemisphereLight('#c7dcff', '#1b2233', 0.88);
    this.scene.add(hemiLight);

    const keyLight = new THREE.DirectionalLight('#fff5e6', 2.2);
    keyLight.position.set(1.8, 3.4, 2.0);
    keyLight.castShadow = true;
    keyLight.shadow.mapSize.set(2048, 2048);
    keyLight.shadow.camera.near = 0.5;
    keyLight.shadow.camera.far = 9;
    const d = 1.8;
    keyLight.shadow.camera.left = -d;
    keyLight.shadow.camera.right = d;
    keyLight.shadow.camera.top = d;
    keyLight.shadow.camera.bottom = -d;
    keyLight.shadow.bias = -0.0004;
    this.scene.add(keyLight);

    const rimLight = new THREE.DirectionalLight('#38bdf8', 0.95);
    rimLight.position.set(-2.2, 2.2, -1.8);
    this.scene.add(rimLight);

    const frontFill = new THREE.PointLight('#e2e8f0', 0.95, 4.5);
    frontFill.position.set(0.0, 1.65, 1.45);
    this.scene.add(frontFill);
  }

  _initPhysics() {
    this.world = new CANNON.World({
      gravity: new CANNON.Vec3(0, -9.81, 0),
    });
    this.world.broadphase = new CANNON.SAPBroadphase(this.world);
    this.world.allowSleep = false;

    this.tableMat = new CANNON.Material('table');
    this.cubeMat = new CANNON.Material('cube');
    this.handMat = new CANNON.Material('hand');

    this.world.addContactMaterial(
      new CANNON.ContactMaterial(this.tableMat, this.cubeMat, { friction: 0.48, restitution: 0.14 })
    );
    this.world.addContactMaterial(
      new CANNON.ContactMaterial(this.cubeMat, this.cubeMat, { friction: 0.45, restitution: 0.12 })
    );
    this.world.addContactMaterial(
      new CANNON.ContactMaterial(this.handMat, this.cubeMat, { friction: 0.85, restitution: 0.05 })
    );

    const floorBody = new CANNON.Body({
      mass: 0,
      material: this.tableMat,
      shape: new CANNON.Plane(),
    });
    floorBody.quaternion.setFromEuler(-Math.PI / 2, 0, 0);
    this.world.addBody(floorBody);
  }

  _buildRoomAndTable() {
    const floor = new THREE.Mesh(
      new THREE.PlaneGeometry(16, 16),
      new THREE.MeshStandardMaterial({ color: '#111827', roughness: 0.88, metalness: 0.1 })
    );
    floor.rotation.x = -Math.PI / 2;
    floor.receiveShadow = true;
    this.scene.add(floor);

    const grid = new THREE.GridHelper(12, 24, '#243b55', '#172234');
    grid.position.y = 0.002;
    this.scene.add(grid);

    const tableGroup = new THREE.Group();
    const thickness = 0.06;
    const woodTex = createWoodTexture();

    const topMesh = new THREE.Mesh(
      new THREE.BoxGeometry(TABLE_WIDTH, thickness, TABLE_DEPTH),
      new THREE.MeshStandardMaterial({ map: woodTex, roughness: 0.56, metalness: 0.08 })
    );
    topMesh.position.y = TABLE_TOP_Y - thickness / 2;
    topMesh.castShadow = true;
    topMesh.receiveShadow = true;
    tableGroup.add(topMesh);

    const trimMat = new THREE.MeshStandardMaterial({ color: '#2c3647', roughness: 0.35, metalness: 0.72 });
    const trimFront = new THREE.Mesh(
      new THREE.BoxGeometry(TABLE_WIDTH + 0.014, thickness + 0.004, 0.014),
      trimMat
    );
    trimFront.position.set(0, TABLE_TOP_Y - thickness / 2, TABLE_DEPTH / 2 + 0.004);
    const trimBack = trimFront.clone();
    trimBack.position.z = -TABLE_DEPTH / 2 - 0.004;
    tableGroup.add(trimFront, trimBack);

    const borderPts = [
      new THREE.Vector3(-0.68, TABLE_TOP_Y + 0.002, -0.38),
      new THREE.Vector3(0.68, TABLE_TOP_Y + 0.002, -0.38),
      new THREE.Vector3(0.68, TABLE_TOP_Y + 0.002, 0.38),
      new THREE.Vector3(-0.68, TABLE_TOP_Y + 0.002, 0.38),
      new THREE.Vector3(-0.68, TABLE_TOP_Y + 0.002, -0.38),
    ];
    tableGroup.add(
      new THREE.Line(
        new THREE.BufferGeometry().setFromPoints(borderPts),
        new THREE.LineBasicMaterial({ color: '#38bdf8', transparent: true, opacity: 0.25 })
      )
    );

    const pad = new THREE.Mesh(
      new THREE.RingGeometry(0.11, 0.125, 48),
      new THREE.MeshBasicMaterial({ color: '#38bdf8', transparent: true, opacity: 0.22, side: THREE.DoubleSide })
    );
    pad.rotation.x = -Math.PI / 2;
    pad.position.set(0, TABLE_TOP_Y + 0.002, 0.02);
    tableGroup.add(pad);

    const legH = TABLE_TOP_Y - thickness;
    const legGeo = new THREE.BoxGeometry(0.06, legH, 0.06);
    const legMat = new THREE.MeshStandardMaterial({ color: '#1e2636', roughness: 0.42, metalness: 0.78 });
    const lx = TABLE_WIDTH / 2 - 0.1;
    const lz = TABLE_DEPTH / 2 - 0.1;
    for (const [x, z] of [[-lx, -lz], [lx, -lz], [-lx, lz], [lx, lz]]) {
      const leg = new THREE.Mesh(legGeo, legMat);
      leg.position.set(x, legH / 2, z);
      leg.castShadow = true;
      leg.receiveShadow = true;
      tableGroup.add(leg);
    }

    const railX = new THREE.Mesh(new THREE.BoxGeometry(lx * 2, 0.035, 0.035), legMat);
    railX.position.set(0, 0.18, -lz);
    const railLeft = new THREE.Mesh(new THREE.BoxGeometry(0.035, 0.035, lz * 2), legMat);
    railLeft.position.set(-lx, 0.18, 0);
    const railRight = railLeft.clone();
    railRight.position.x = lx;
    tableGroup.add(railX, railLeft, railRight);

    this.scene.add(tableGroup);

    this.world.addBody(
      new CANNON.Body({
        mass: 0,
        material: this.tableMat,
        shape: new CANNON.Box(new CANNON.Vec3(TABLE_WIDTH / 2, thickness / 2, TABLE_DEPTH / 2)),
        position: new CANNON.Vec3(0, TABLE_TOP_Y - thickness / 2, 0),
      })
    );
  }

  spawnCube({
    x = 0,
    y = TABLE_TOP_Y + 0.18,
    z = 0.02,
    size = 0.15,
    accent = '#38bdf8',
    label = null,
  } = {}) {
    const idx = this.cubes.length + 1;
    const tag = label || String(idx).padStart(2, '0');
    const faceTex = createCubeFaceTexture(accent, tag);

    const geo = new THREE.BoxGeometry(size, size, size);
    const mat = new THREE.MeshStandardMaterial({
      map: faceTex,
      roughness: 0.34,
      metalness: 0.42,
      emissive: new THREE.Color(accent),
      emissiveIntensity: 0.08,
    });
    const mesh = new THREE.Mesh(geo, mat);
    mesh.castShadow = true;
    mesh.receiveShadow = true;

    const highlightLine = new THREE.LineSegments(
      new THREE.EdgesGeometry(geo),
      new THREE.LineBasicMaterial({ color: '#34d399', transparent: true, opacity: 0 })
    );
    highlightLine.scale.setScalar(1.015);
    mesh.add(highlightLine);

    this.scene.add(mesh);

    const body = new CANNON.Body({
      mass: 0.45,
      material: this.cubeMat,
      shape: new CANNON.Box(new CANNON.Vec3(size / 2, size / 2, size / 2)),
      position: new CANNON.Vec3(x, y, z),
      linearDamping: 0.16,
      angularDamping: 0.28,
    });
    this.world.addBody(body);

    const cubeObj = {
      id: `cube-${idx}`,
      size,
      accent,
      mesh,
      body,
      highlightLine,
      grabbedBy: null,
      spawnPos: new THREE.Vector3(x, TABLE_TOP_Y + size / 2 + 0.04, z),
    };
    this.cubes.push(cubeObj);
    return cubeObj;
  }

  spawnExtraCube() {
    const palette = ['#38bdf8', '#f59e0b', '#a855f7', '#ec4899', '#10b981'];
    const accent = palette[this.cubes.length % palette.length];
    const x = (Math.random() - 0.5) * 0.55;
    const z = (Math.random() - 0.5) * 0.3;
    return this.spawnCube({ x, y: TABLE_TOP_Y + 0.32, z, accent });
  }

  resetCubes() {
    for (const handId of Array.from(this.grasps.keys())) {
      this.releaseGrasp(handId, false);
    }
    while (this.cubes.length > 1) {
      const extra = this.cubes.pop();
      this.scene.remove(extra.mesh);
      this.world.removeBody(extra.body);
    }
    const hero = this.cubes[0];
    if (hero) {
      hero.body.type = CANNON.Body.DYNAMIC;
      hero.body.mass = 0.45;
      hero.body.updateMassProperties();
      hero.body.position.set(0, TABLE_TOP_Y + hero.size / 2 + 0.06, 0.02);
      hero.body.velocity.set(0, 0, 0);
      hero.body.angularVelocity.set(0, 0, 0);
      hero.body.quaternion.set(0, 0, 0, 1);
      hero.grabbedBy = null;
    }
  }

  recenterCamera() {
    this.camera.position.copy(this.defaultCamPos);
    this.controls.target.copy(this.defaultCamTarget);
    this.controls.update();
  }

  registerHand(handId, handRig) {
    this.scene.add(handRig.root);
    this.scene.add(handRig.guideGroup);

    const makeKinematicSphere = (radius) => {
      const body = new CANNON.Body({
        mass: 0,
        type: CANNON.Body.KINEMATIC,
        material: this.handMat,
        shape: new CANNON.Sphere(radius),
      });
      body.position.set(0, -5, 0);
      this.world.addBody(body);
      return body;
    };

    const tipCount = handRig.fingers.length;
    this.handColliders.set(handId, {
      palm: makeKinematicSphere(0.038),
      tips: Array.from({ length: tipCount }, () => makeKinematicSphere(0.015)),
      prevPalmPos: new THREE.Vector3(),
      prevTipPos: Array.from({ length: tipCount }, () => new THREE.Vector3()),
    });
  }

  syncHandInteraction(handId, handRig, dt) {
    const col = this.handColliders.get(handId);
    if (!col) return { state: 'idle', hoveredCube: null, grabbedCube: null };

    const safeDt = Math.max(dt, 1 / 120);
    const active = handRig.visible;

    const graspPoint = handRig.getGraspCentroid();
    const tips = handRig.getTipWorldPositions();
    const palmPos = handRig.getPalmWorldPosition();
    const palmQuat = handRig.getWorldPalmQuaternion();

    let closestCube = null;
    let closestDist = Infinity;
    for (const cube of this.cubes) {
      if (cube.grabbedBy && cube.grabbedBy !== handId) continue;
      const cPos = new THREE.Vector3(cube.body.position.x, cube.body.position.y, cube.body.position.z);
      const dist = cPos.distanceTo(graspPoint);
      if (dist < closestDist) {
        closestDist = dist;
        closestCube = cube;
      }
    }

    const grabRadius = closestCube ? closestCube.size * 0.96 : 0.145;
    const isHovering = active && closestCube && closestDist < grabRadius;

    let activeGrasp = this.grasps.get(handId);
    const graspSignal = Math.max(handRig.grip, handRig.pinch);
    const wantGrab = active && graspSignal > 0.52;
    const wantRelease = !active || graspSignal < 0.34;

    if (!activeGrasp && wantGrab && isHovering) {
      this._startGrasp(handId, handRig, closestCube);
      activeGrasp = this.grasps.get(handId);
    } else if (activeGrasp && wantRelease) {
      this.releaseGrasp(handId, true);
      activeGrasp = null;
    }

    if (activeGrasp) {
      const { cube, localPos, localQuat } = activeGrasp;
      const targetWorldPos = localPos.clone().applyQuaternion(palmQuat).add(handRig.root.position);
      const targetWorldQuat = palmQuat.clone().multiply(localQuat);

      const minY = TABLE_TOP_Y + cube.size * 0.42;
      if (targetWorldPos.y < minY) targetWorldPos.y = minY;

      const linVel = targetWorldPos.clone().sub(activeGrasp.prevWorldPos).divideScalar(safeDt);
      const qDelta = targetWorldQuat.clone().multiply(activeGrasp.prevWorldQuat.clone().invert());
      const angle = 2 * Math.acos(THREE.MathUtils.clamp(qDelta.w, -1, 1));
      const sinHalf = Math.sqrt(Math.max(0.00001, 1 - qDelta.w * qDelta.w));
      const angVel = new THREE.Vector3(qDelta.x / sinHalf, qDelta.y / sinHalf, qDelta.z / sinHalf)
        .multiplyScalar(angle / safeDt);

      activeGrasp.velBuffer.push({ linVel, angVel });
      if (activeGrasp.velBuffer.length > 5) activeGrasp.velBuffer.shift();

      activeGrasp.prevWorldPos.copy(targetWorldPos);
      activeGrasp.prevWorldQuat.copy(targetWorldQuat);

      cube.body.position.set(targetWorldPos.x, targetWorldPos.y, targetWorldPos.z);
      cube.body.quaternion.set(targetWorldQuat.x, targetWorldQuat.y, targetWorldQuat.z, targetWorldQuat.w);
      cube.body.velocity.set(0, 0, 0);
      cube.body.angularVelocity.set(0, 0, 0);
    }

    const collidersEnabled = active && !activeGrasp;
    if (collidersEnabled) {
      const palmVel = palmPos.clone().sub(col.prevPalmPos).divideScalar(safeDt).clampLength(0, 3.2);
      col.palm.position.set(palmPos.x, palmPos.y, palmPos.z);
      col.palm.velocity.set(palmVel.x, palmVel.y, palmVel.z);
      col.prevPalmPos.copy(palmPos);

      for (let i = 0; i < col.tips.length; i++) {
        const tp = tips[i];
        const tVel = tp.clone().sub(col.prevTipPos[i]).divideScalar(safeDt).clampLength(0, 3.5);
        col.tips[i].position.set(tp.x, tp.y, tp.z);
        col.tips[i].velocity.set(tVel.x, tVel.y, tVel.z);
        col.prevTipPos[i].copy(tp);
      }
    } else {
      col.palm.position.set(0, -5, 0);
      col.palm.velocity.set(0, 0, 0);
      for (let i = 0; i < col.tips.length; i++) {
        col.tips[i].position.set(0, -5, 0);
        col.tips[i].velocity.set(0, 0, 0);
        col.prevTipPos[i].copy(tips[i]);
      }
      col.prevPalmPos.copy(palmPos);
    }

    const state = activeGrasp ? 'grabbing' : isHovering ? 'hover' : wantGrab ? 'pinching' : 'open';
    handRig.setInteractionState(state, TABLE_TOP_Y);

    return {
      state,
      hoveredCube: isHovering ? closestCube : null,
      grabbedCube: activeGrasp ? activeGrasp.cube : null,
    };
  }

  _startGrasp(handId, handRig, cube) {
    cube.grabbedBy = handId;
    cube.body.type = CANNON.Body.KINEMATIC;
    cube.body.velocity.set(0, 0, 0);
    cube.body.angularVelocity.set(0, 0, 0);

    const cubePos = new THREE.Vector3(cube.body.position.x, cube.body.position.y, cube.body.position.z);
    const cubeQuat = new THREE.Quaternion(
      cube.body.quaternion.x,
      cube.body.quaternion.y,
      cube.body.quaternion.z,
      cube.body.quaternion.w
    );

    const pocket = handRig.getGraspCentroid();
    cubePos.lerp(pocket, 0.32);

    const palmQuat = handRig.getWorldPalmQuaternion();
    const invPalmQuat = palmQuat.clone().invert();
    const localPos = cubePos.clone().sub(handRig.root.position).applyQuaternion(invPalmQuat);
    const localQuat = invPalmQuat.clone().multiply(cubeQuat);

    this.grasps.set(handId, {
      cube,
      localPos,
      localQuat,
      prevWorldPos: cubePos.clone(),
      prevWorldQuat: cubeQuat.clone(),
      velBuffer: [],
    });
  }

  releaseGrasp(handId, applyThrow = true) {
    const grasp = this.grasps.get(handId);
    if (!grasp) return;

    const { cube, velBuffer } = grasp;
    cube.grabbedBy = null;
    cube.body.type = CANNON.Body.DYNAMIC;
    cube.body.mass = 0.45;
    cube.body.updateMassProperties();

    if (applyThrow && velBuffer.length > 0) {
      const avgLin = new THREE.Vector3();
      const avgAng = new THREE.Vector3();
      for (const sample of velBuffer) {
        avgLin.add(sample.linVel);
        avgAng.add(sample.angVel);
      }
      avgLin.divideScalar(velBuffer.length).clampLength(0, 5.5);
      avgAng.divideScalar(velBuffer.length).clampLength(0, 8.0);
      cube.body.velocity.set(avgLin.x, avgLin.y, avgLin.z);
      cube.body.angularVelocity.set(avgAng.x, avgAng.y, avgAng.z);
    }

    this.grasps.delete(handId);
  }

  step(dt, hoveredIds = new Set()) {
    const clampedDt = Math.min(dt, 1 / 30);
    this.world.step(1 / 60, clampedDt, 4);

    for (const cube of this.cubes) {
      if (cube.body.position.y < -1.5 || Math.abs(cube.body.position.x) > 4.5 || Math.abs(cube.body.position.z) > 4.5) {
        cube.body.position.set(cube.spawnPos.x, cube.spawnPos.y + 0.15, cube.spawnPos.z);
        cube.body.velocity.set(0, 0, 0);
        cube.body.angularVelocity.set(0, 0, 0);
      }

      cube.mesh.position.copy(cube.body.position);
      cube.mesh.quaternion.copy(cube.body.quaternion);

      if (cube.grabbedBy) {
        cube.highlightLine.material.color.set('#34d399');
        cube.highlightLine.material.opacity = 0.95;
        cube.mesh.material.emissiveIntensity = 0.28;
      } else if (hoveredIds.has(cube.id)) {
        cube.highlightLine.material.color.set('#38bdf8');
        cube.highlightLine.material.opacity = 0.7;
        cube.mesh.material.emissiveIntensity = 0.18;
      } else {
        cube.highlightLine.material.opacity = 0;
        cube.mesh.material.emissiveIntensity = 0.08;
      }
    }

    this.controls.update();
    this.renderer.render(this.scene, this.camera);
  }

  resize(w, h) {
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
  }
}
