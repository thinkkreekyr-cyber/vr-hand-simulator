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

// Left-Wall Mounted Sandwich Kitchen Counter coordinates (facing +X into the room!)
const LEFT_WALL_X = -1.08;
const WALL_SHELF_Y = TABLE_TOP_Y + 0.14;
const BOARD_POS = new THREE.Vector3(-0.88, WALL_SHELF_Y + 0.022, 0.0);
const BOARD_HALF_W = 0.14;
const BOARD_HALF_D = 0.16;

export const SANDWICH_WORKSPACE_BOUNDS = {
  minX: -1.04,
  maxX: -0.50,
  minY: WALL_SHELF_Y + 0.04,
  maxY: WALL_SHELF_Y + 0.68,
  minZ: -0.44,
  maxZ: 0.44,
};

export const SANDWICH_ORDERS = [
  { name: 'Classic Club',   layers: ['bread_bottom', 'lettuce', 'tomato', 'cheese', 'patty', 'bread_top'] },
  { name: 'Cheeseburger',   layers: ['bread_bottom', 'patty', 'cheese', 'bread_top'] },
  { name: 'Garden Veggie',  layers: ['bread_bottom', 'lettuce', 'tomato', 'bread_top'] },
  { name: 'Chef Melt',      layers: ['bread_bottom', 'cheese', 'patty', 'lettuce', 'bread_top'] },
];

export const INGREDIENT_LABELS = {
  bread_bottom: 'Bottom Bread',
  lettuce: 'Crispy Lettuce',
  tomato: 'Ruby Tomato',
  cheese: 'Cheddar Cheese',
  patty: 'Seared Patty',
  bread_top: 'Sesame Top Bun',
};

export class SceneWorld {
  constructor(renderer, canvas) {
    this.id = 'workbench';
    this.renderer = renderer;
    this.canvas = canvas;
    this.cubes = [];
    this.handColliders = new Map();
    this.grasps = new Map();
    this.active = true;

    // Active station in Sandbox: default = 'table' (Cube on Table); 'sandwich' = Left-Wall Sandwich Kitchen!
    this.activeStation = 'table';

    // Pinch-to-Orbit Camera state (STRICTLY Thumb + Index finger ONLY!)
    this.pinchOrbitEnabled = true;
    this._orbitPinchActive = false;
    this._orbitPrevSingle = new THREE.Vector3();
    this._orbitPrevDist = 0;

    // Sandwich-Making Mini-Game state (mounted on the Left Wall!)
    this.orderIndex = 0;
    this.ordersServed = 0;
    this.orderComplete = false;
    this.completedLayers = [];

    this._initScene();
    this._initPhysics();
    this._buildRoomAndTable();
    this._buildSandwichKitchen();
    // Default Sandbox scene: classic Cube 01 front-and-center on the Table + Sandwich Kitchen on the Left Wall!
    this.spawnCube({ x: 0, y: TABLE_TOP_Y + 0.14, z: 0.02, accent: '#38bdf8', label: '01' });
    this._spawnSandwichIngredients();
  }

  getWorkspaceBounds() {
    return this.activeStation === 'sandwich' ? SANDWICH_WORKSPACE_BOUNDS : WORKSPACE_BOUNDS;
  }

  getRestPositions() {
    if (this.activeStation === 'sandwich') {
      return {
        left: new THREE.Vector3(-0.66, WALL_SHELF_Y + 0.24, 0.18),
        right: new THREE.Vector3(-0.66, WALL_SHELF_Y + 0.24, -0.18),
      };
    }
    return {
      left: new THREE.Vector3(-0.25, TABLE_TOP_Y + 0.28, 0.22),
      right: new THREE.Vector3(0.25, TABLE_TOP_Y + 0.28, 0.22),
    };
  }

  focusStation(station = 'table') {
    this.activeStation = station === 'sandwich' ? 'sandwich' : 'table';
    if (this.activeStation === 'sandwich') {
      this.camera.position.set(0.18, WALL_SHELF_Y + 0.56, 0.02);
      this.controls.target.set(-0.88, WALL_SHELF_Y + 0.08, 0.0);
    } else {
      this.camera.position.copy(this.defaultCamPos);
      this.controls.target.copy(this.defaultCamTarget);
    }
    this.controls.update();
    return this.activeStation;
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
    this.defaultCamPos = new THREE.Vector3(0.10, 1.72, 1.66);
    this.defaultCamTarget = new THREE.Vector3(-0.10, 0.90, 0.0);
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
    this.boardRing = pad;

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

  _buildSandwichKitchen() {
    // Left Studio Wall (x = -1.24, facing +X into the room so Sandwich Station is visibly built onto the Left Wall!)
    const wallMat = new THREE.MeshStandardMaterial({ color: '#182234', roughness: 0.78, metalness: 0.14 });
    const leftWall = new THREE.Mesh(new THREE.BoxGeometry(0.08, 2.5, 2.8), wallMat);
    leftWall.position.set(LEFT_WALL_X - 0.04, 1.25, 0);
    leftWall.receiveShadow = true;
    this.scene.add(leftWall);

    // Wall-mounted illuminated "SANDWICH KITCHEN" menu sign above the Left Wall counter
    const signCanvas = document.createElement('canvas');
    signCanvas.width = 512; signCanvas.height = 128;
    const sctx = signCanvas.getContext('2d');
    sctx.fillStyle = '#090f1d';
    sctx.fillRect(0, 0, 512, 128);
    sctx.strokeStyle = '#34d399';
    sctx.lineWidth = 8;
    sctx.strokeRect(6, 6, 500, 116);
    sctx.fillStyle = '#34d399';
    sctx.font = '800 36px "SF Mono", Menlo, monospace';
    sctx.textAlign = 'center';
    sctx.fillText('LEFT-WALL SANDWICH BAR', 256, 54);
    sctx.fillStyle = '#e2e8f0';
    sctx.font = '600 22px -apple-system, sans-serif';
    sctx.fillText('STACK INGREDIENTS ON CUTTING BOARD', 256, 96);
    const signTex = new THREE.CanvasTexture(signCanvas);
    signTex.colorSpace = THREE.SRGBColorSpace;
    const signBoard = new THREE.Mesh(
      new THREE.BoxGeometry(0.03, 0.24, 0.92),
      new THREE.MeshBasicMaterial({ map: signTex })
    );
    signBoard.position.set(LEFT_WALL_X + 0.02, WALL_SHELF_Y + 0.56, 0);
    this.scene.add(signBoard);

    const wallLight = new THREE.PointLight('#fef3c7', 1.4, 2.2);
    wallLight.position.set(LEFT_WALL_X + 0.35, WALL_SHELF_Y + 0.50, 0);
    this.scene.add(wallLight);

    // Wall-Mounted Counter Shelf jutting out from the Left Wall (solid cannon-es collider!)
    const shelfW = 0.44;
    const shelfD = 1.06;
    const shelfH = 0.036;
    const shelfX = LEFT_WALL_X + shelfW * 0.5;
    const shelfMesh = new THREE.Mesh(
      new THREE.BoxGeometry(shelfW, shelfH, shelfD),
      new THREE.MeshStandardMaterial({ color: '#475569', roughness: 0.45, metalness: 0.55 })
    );
    shelfMesh.position.set(shelfX, WALL_SHELF_Y - shelfH * 0.5, 0);
    shelfMesh.castShadow = true;
    shelfMesh.receiveShadow = true;
    this.scene.add(shelfMesh);

    // Support brackets under the Left Wall counter
    const brkMat = new THREE.MeshStandardMaterial({ color: '#1e293b', roughness: 0.4, metalness: 0.8 });
    for (const bz of [-0.40, 0.40]) {
      const brk = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.04, 0.04), brkMat);
      brk.position.set(LEFT_WALL_X + 0.18, WALL_SHELF_Y - 0.12, bz);
      brk.rotation.z = 0.45;
      this.scene.add(brk);
    }

    this.world.addBody(
      new CANNON.Body({
        mass: 0,
        material: this.tableMat,
        shape: new CANNON.Box(new CANNON.Vec3(shelfW * 0.5, shelfH * 0.5, shelfD * 0.5)),
        position: new CANNON.Vec3(shelfX, WALL_SHELF_Y - shelfH * 0.5, 0),
      })
    );

    // Center Maple Cutting Board mounted on the Left Wall Counter!
    const boardMat = new THREE.MeshStandardMaterial({ color: '#c89b6e', roughness: 0.52, metalness: 0.05 });
    const boardMesh = new THREE.Mesh(
      new THREE.BoxGeometry(BOARD_HALF_W * 2, 0.022, BOARD_HALF_D * 2),
      boardMat
    );
    boardMesh.position.copy(BOARD_POS);
    boardMesh.castShadow = true;
    boardMesh.receiveShadow = true;
    this.scene.add(boardMesh);

    this.boardGlowRing = new THREE.Mesh(
      new THREE.RingGeometry(0.095, 0.115, 40),
      new THREE.MeshBasicMaterial({ color: '#34d399', transparent: true, opacity: 0.55, side: THREE.DoubleSide })
    );
    this.boardGlowRing.rotation.x = -Math.PI / 2;
    this.boardGlowRing.position.set(BOARD_POS.x, BOARD_POS.y + 0.012, BOARD_POS.z);
    this.scene.add(this.boardGlowRing);

    this.world.addBody(
      new CANNON.Body({
        mass: 0,
        material: this.tableMat,
        shape: new CANNON.Box(new CANNON.Vec3(BOARD_HALF_W, 0.011, BOARD_HALF_D)),
        position: new CANNON.Vec3(BOARD_POS.x, BOARD_POS.y, BOARD_POS.z),
      })
    );

    // Front & Back Stainless Prep Trays on the Left Wall Counter
    const trayMat = new THREE.MeshStandardMaterial({ color: '#334155', roughness: 0.32, metalness: 0.78 });
    for (const tz of [-0.33, 0.33]) {
      const tray = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.010, 0.28), trayMat);
      tray.position.set(BOARD_POS.x, WALL_SHELF_Y + 0.005, tz);
      tray.receiveShadow = true;
      this.scene.add(tray);
    }
  }

  _createIngredientMesh(kind) {
    const g = new THREE.Group();
    if (kind === 'bread_bottom') {
      const crust = new THREE.Mesh(
        new THREE.BoxGeometry(0.16, 0.032, 0.16),
        new THREE.MeshStandardMaterial({ color: '#b47b3e', roughness: 0.75 })
      );
      const crumb = new THREE.Mesh(
        new THREE.BoxGeometry(0.145, 0.034, 0.145),
        new THREE.MeshStandardMaterial({ color: '#f3d9a4', roughness: 0.85 })
      );
      g.add(crust, crumb);
      return { mesh: g, halfExt: [0.08, 0.017, 0.08], size: 0.16 };
    }
    if (kind === 'bread_top') {
      const base = new THREE.Mesh(
        new THREE.CylinderGeometry(0.086, 0.088, 0.036, 20),
        new THREE.MeshStandardMaterial({ color: '#c98a42', roughness: 0.58 })
      );
      const dome = new THREE.Mesh(
        new THREE.SphereGeometry(0.086, 20, 10, 0, Math.PI * 2, 0, Math.PI * 0.48),
        new THREE.MeshStandardMaterial({ color: '#d49548', roughness: 0.52 })
      );
      dome.position.y = 0.014;
      const seedMat = new THREE.MeshBasicMaterial({ color: '#fef3c7' });
      for (let i = 0; i < 8; i++) {
        const a = (i / 8) * Math.PI * 2;
        const s = new THREE.Mesh(new THREE.BoxGeometry(0.010, 0.004, 0.006), seedMat);
        s.position.set(Math.cos(a) * 0.042, 0.045, Math.sin(a) * 0.042);
        s.rotation.y = a;
        g.add(s);
      }
      g.add(base, dome);
      return { mesh: g, halfExt: [0.085, 0.026, 0.085], size: 0.17 };
    }
    if (kind === 'lettuce') {
      const leaf = new THREE.Mesh(
        new THREE.CylinderGeometry(0.092, 0.086, 0.018, 12),
        new THREE.MeshStandardMaterial({ color: '#22c55e', roughness: 0.65 })
      );
      g.add(leaf);
      return { mesh: g, halfExt: [0.088, 0.010, 0.088], size: 0.17 };
    }
    if (kind === 'tomato') {
      const disc = new THREE.Mesh(
        new THREE.CylinderGeometry(0.074, 0.074, 0.018, 20),
        new THREE.MeshStandardMaterial({ color: '#dc2626', roughness: 0.25 })
      );
      const core = new THREE.Mesh(
        new THREE.CylinderGeometry(0.056, 0.056, 0.020, 16),
        new THREE.MeshStandardMaterial({ color: '#f87171', roughness: 0.3 })
      );
      g.add(disc, core);
      return { mesh: g, halfExt: [0.074, 0.010, 0.074], size: 0.15 };
    }
    if (kind === 'cheese') {
      const slice = new THREE.Mesh(
        new THREE.BoxGeometry(0.15, 0.014, 0.15),
        new THREE.MeshStandardMaterial({ color: '#f59e0b', roughness: 0.42 })
      );
      g.add(slice);
      return { mesh: g, halfExt: [0.076, 0.009, 0.076], size: 0.15 };
    }
    // patty
    const patty = new THREE.Mesh(
      new THREE.CylinderGeometry(0.082, 0.084, 0.030, 20),
      new THREE.MeshStandardMaterial({ color: '#5c2d16', roughness: 0.82 })
    );
    g.add(patty);
    return { mesh: g, halfExt: [0.082, 0.016, 0.082], size: 0.16 };
  }

  spawnIngredient(kind, x, z) {
    const { mesh, halfExt, size } = this._createIngredientMesh(kind);
    const y = WALL_SHELF_Y + halfExt[1] + 0.020;
    mesh.position.set(x, y, z);
    mesh.traverse((o) => {
      if (o.isMesh) {
        o.castShadow = true;
        o.receiveShadow = true;
      }
    });

    const highlightLine = new THREE.LineSegments(
      new THREE.EdgesGeometry(new THREE.BoxGeometry(halfExt[0] * 2.06, halfExt[1] * 2.2, halfExt[2] * 2.06)),
      new THREE.LineBasicMaterial({ color: '#34d399', transparent: true, opacity: 0 })
    );
    mesh.add(highlightLine);
    this.scene.add(mesh);

    const body = new CANNON.Body({
      mass: 0.30,
      material: this.cubeMat,
      shape: new CANNON.Box(new CANNON.Vec3(halfExt[0], halfExt[1], halfExt[2])),
      position: new CANNON.Vec3(x, y, z),
      linearDamping: 0.32,
      angularDamping: 0.55,
    });
    this.world.addBody(body);

    const item = {
      id: kind,
      isIngredient: true,
      ingredientKind: kind,
      label: INGREDIENT_LABELS[kind] || kind,
      size,
      halfH: halfExt[1],
      accent: '#34d399',
      mesh,
      body,
      highlightLine,
      grabbedBy: null,
      spawnPos: new THREE.Vector3(x, y + 0.03, z),
    };
    this.cubes.push(item);
    return item;
  }

  _spawnSandwichIngredients() {
    this.spawnIngredient('bread_bottom', -0.96,  0.26);
    this.spawnIngredient('lettuce',      -0.80,  0.26);
    this.spawnIngredient('tomato',       -0.88,  0.40);
    this.spawnIngredient('cheese',       -0.96, -0.26);
    this.spawnIngredient('patty',        -0.80, -0.26);
    this.spawnIngredient('bread_top',    -0.88, -0.40);
  }

  resetSandwich() {
    for (const handId of Array.from(this.grasps.keys())) {
      this.releaseGrasp(handId, false);
    }
    // Remove only sandwich ingredients (preserving table cubes!) and respawn them on the Left Wall counter!
    for (let i = this.cubes.length - 1; i >= 0; i--) {
      if (this.cubes[i].isIngredient) {
        const obj = this.cubes.splice(i, 1)[0];
        this.scene.remove(obj.mesh);
        this.world.removeBody(obj.body);
      }
    }
    this._spawnSandwichIngredients();
    this.orderComplete = false;
    this.completedLayers = [];
  }

  serveAndNextOrder() {
    if (this.orderComplete) {
      this.ordersServed += 1;
      this.orderIndex = (this.orderIndex + 1) % SANDWICH_ORDERS.length;
    }
    this.resetSandwich();
    return this.getSandwichStatus();
  }

  /** Evaluates physical 3D stack on the wooden Cutting Board against the active order recipe! */
  _evaluateSandwichOrder() {
    const order = SANDWICH_ORDERS[this.orderIndex];
    const onBoard = [];
    for (const item of this.cubes) {
      if (!item.isIngredient || item.grabbedBy) continue;
      const dx = item.body.position.x - BOARD_POS.x;
      const dz = item.body.position.z - BOARD_POS.z;
      const dy = item.body.position.y - BOARD_POS.y;
      if (Math.hypot(dx, dz) <= 0.17 && dy >= -0.02 && dy <= 0.35) {
        onBoard.push({ kind: item.ingredientKind, y: item.body.position.y });
      }
    }
    onBoard.sort((a, b) => a.y - b.y);

    // Match bottom-to-top layers in order
    const matched = [];
    let scanIdx = 0;
    for (const req of order.layers) {
      let found = false;
      for (let j = scanIdx; j < onBoard.length; j++) {
        if (onBoard[j].kind === req) {
          found = true;
          scanIdx = j + 1;
          break;
        }
      }
      matched.push(found);
    }

    this.completedLayers = matched;
    this.orderComplete = matched.every(Boolean);
    if (this.boardGlowRing) {
      this.boardGlowRing.material.color.set(this.orderComplete ? '#fbbf24' : '#34d399');
      this.boardGlowRing.material.opacity = this.orderComplete ? 0.95 : 0.48;
    }
  }

  getSandwichStatus() {
    const order = SANDWICH_ORDERS[this.orderIndex];
    return {
      orderName: order.name,
      layers: order.layers.map((k, i) => ({
        kind: k,
        label: INGREDIENT_LABELS[k] || k,
        done: Boolean(this.completedLayers[i]),
      })),
      complete: this.orderComplete,
      ordersServed: this.ordersServed,
    };
  }

  /**
   * Pinch-to-Orbit Camera (STRICTLY Thumb + Index Finger ONLY!):
   *   - Single-hand open-air Thumb+Index pinch (pinch > 0.78 while Middle, Ring & Pinky remain extended < 0.42)
   *     smoothly orbits the 3D camera around the active station!
   *   - Dual-hand Thumb+Index pinch pulls/pushes zoom distance smoothly!
   *   - Closed fists or middle/ring/pinky grabs NEVER trigger orbit!
   */
  updatePinchOrbit(tracked, leftGrabbing, rightGrabbing) {
    if (!this.pinchOrbitEnabled || !tracked) {
      this._orbitPinchActive = false;
      return false;
    }
    const isThumbIndexPinchOnly = (h, grabbing) => {
      if (!h || !h.detected || grabbing) return false;
      const c = h.curls || [0, 0, 0, 0, 0];
      return h.pinch > 0.78 && c[2] < 0.42 && c[3] < 0.42 && c[4] < 0.42;
    };

    const L = tracked.left;
    const R = tracked.right;
    const pinL = isThumbIndexPinchOnly(L, leftGrabbing);
    const pinR = isThumbIndexPinchOnly(R, rightGrabbing);

    if (!pinL && !pinR) {
      this._orbitPinchActive = false;
      return false;
    }

    const offset = this.camera.position.clone().sub(this.controls.target);
    const sph = new THREE.Spherical().setFromVector3(offset);

    if (pinL && pinR) {
      const dist = L.position.distanceTo(R.position);
      if (this._orbitPinchActive && this._orbitPrevDist > 0.01) {
        const delta = dist - this._orbitPrevDist;
        sph.radius = THREE.MathUtils.clamp(sph.radius - delta * 2.2, this.controls.minDistance, this.controls.maxDistance);
        offset.setFromSpherical(sph);
        this.camera.position.copy(this.controls.target).add(offset);
      }
      this._orbitPrevDist = dist;
      this._orbitPinchActive = true;
      return true;
    }

    const p = pinR ? R.position : L.position;
    if (this._orbitPinchActive && this._orbitPrevDist === 0) {
      const dx = p.x - this._orbitPrevSingle.x;
      const dy = p.y - this._orbitPrevSingle.y;
      sph.theta -= dx * 2.8;
      sph.phi = THREE.MathUtils.clamp(sph.phi + dy * 2.2, 0.25, Math.PI * 0.48);
      offset.setFromSpherical(sph);
      this.camera.position.copy(this.controls.target).add(offset);
    }
    this._orbitPrevSingle.copy(p);
    this._orbitPrevDist = 0;
    this._orbitPinchActive = true;
    return true;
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
    // Remove extra cubes, keep hero cube '01' centered on the wooden table & leave Left-Wall Sandwich intact!
    let keptHero = false;
    for (let i = this.cubes.length - 1; i >= 0; i--) {
      if (this.cubes[i].isIngredient) continue;
      if (!keptHero) {
        keptHero = true;
        const hero = this.cubes[i];
        hero.body.type = CANNON.Body.DYNAMIC;
        hero.body.mass = 0.45;
        hero.body.updateMassProperties();
        hero.body.position.set(0, TABLE_TOP_Y + hero.size / 2 + 0.06, 0.02);
        hero.body.velocity.set(0, 0, 0);
        hero.body.angularVelocity.set(0, 0, 0);
        hero.body.quaternion.set(0, 0, 0, 1);
        hero.grabbedBy = null;
      } else {
        const extra = this.cubes.splice(i, 1)[0];
        this.scene.remove(extra.mesh);
        this.world.removeBody(extra.body);
      }
    }
    if (!keptHero) {
      this.spawnCube({ x: 0, y: TABLE_TOP_Y + 0.14, z: 0.02, accent: '#38bdf8', label: '01' });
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
    cube.body.mass = cube.isIngredient ? 0.30 : 0.45;
    cube.body.updateMassProperties();

    // Gentle upright stack-assist when releasing a sandwich ingredient over the wooden cutting board!
    const overBoard =
      cube.isIngredient &&
      Math.hypot(cube.body.position.x - BOARD_POS.x, cube.body.position.z - BOARD_POS.z) <= 0.17;
    if (overBoard) {
      cube.body.quaternion.set(0, 0, 0, 1);
      cube.body.velocity.set(0, -0.15, 0);
      cube.body.angularVelocity.set(0, 0, 0);
    } else if (applyThrow && velBuffer.length > 0) {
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
        cube.body.quaternion.set(0, 0, 0, 1);
      }

      cube.mesh.position.copy(cube.body.position);
      cube.mesh.quaternion.copy(cube.body.quaternion);

      if (cube.grabbedBy) {
        cube.highlightLine.material.color.set('#34d399');
        cube.highlightLine.material.opacity = 0.95;
        if (cube.mesh.material?.emissiveIntensity !== undefined) cube.mesh.material.emissiveIntensity = 0.28;
      } else if (hoveredIds.has(cube.id)) {
        cube.highlightLine.material.color.set('#38bdf8');
        cube.highlightLine.material.opacity = 0.7;
        if (cube.mesh.material?.emissiveIntensity !== undefined) cube.mesh.material.emissiveIntensity = 0.18;
      } else {
        cube.highlightLine.material.opacity = 0;
        if (cube.mesh.material?.emissiveIntensity !== undefined) cube.mesh.material.emissiveIntensity = 0.08;
      }
    }

    this._evaluateSandwichOrder();
    this.controls.update();
    this.renderer.render(this.scene, this.camera);
  }

  resize(w, h) {
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
  }
}
