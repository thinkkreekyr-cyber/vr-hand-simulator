import * as THREE from 'three';
import * as CANNON from 'cannon-es';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';

export const SHOP_COUNTER_Y = 0.88;
export const SHOP_WORKSPACE_BOUNDS = {
  minX: -0.78,
  maxX: 0.78,
  minY: SHOP_COUNTER_Y + 0.04,
  maxY: SHOP_COUNTER_Y + 0.72,
  minZ: -0.52,
  maxZ: 0.52,
};

const WALLET_STORAGE_KEY = 'vr_sandwich_shop_wallet_v1';

const INGREDIENT_CATALOG = [
  { id: 'bottom_bun', label: 'Bottom Bun',  color: '#d97706', size: [0.22, 0.048, 0.22], trayPos: [-0.48, -0.18] },
  { id: 'patty',      label: 'Seared Patty',color: '#78350f', size: [0.20, 0.042, 0.20], trayPos: [-0.24, -0.18] },
  { id: 'cheese',     label: 'Cheddar',     color: '#facc15', size: [0.21, 0.022, 0.21], trayPos: [ 0.00, -0.18] },
  { id: 'lettuce',    label: 'Lettuce',     color: '#22c55e', size: [0.22, 0.028, 0.22], trayPos: [ 0.24, -0.18] },
  { id: 'tomato',     label: 'Tomato',      color: '#ef4444', size: [0.19, 0.030, 0.19], trayPos: [ 0.48, -0.18] },
  { id: 'bacon',      label: 'Crispy Bacon',color: '#b91c1c', size: [0.20, 0.024, 0.14], trayPos: [-0.36,  0.24] },
  { id: 'top_bun',    label: 'Top Bun',     color: '#f59e0b', size: [0.22, 0.056, 0.22], trayPos: [ 0.36,  0.24] },
];

const CUSTOMER_RECIPES = [
  { name: 'Classic Cheeseburger', basePay: 14, patienceSec: 55, layers: ['bottom_bun', 'patty', 'cheese', 'top_bun'] },
  { name: 'Deluxe BLT Stack',     basePay: 18, patienceSec: 65, layers: ['bottom_bun', 'bacon', 'lettuce', 'tomato', 'top_bun'] },
  { name: 'Proving Grounds Club', basePay: 22, patienceSec: 75, layers: ['bottom_bun', 'patty', 'cheese', 'lettuce', 'tomato', 'top_bun'] },
  { name: 'Triple Bacon Melt',    basePay: 25, patienceSec: 80, layers: ['bottom_bun', 'patty', 'cheese', 'bacon', 'tomato', 'top_bun'] },
];

const CUSTOMER_NAMES = ['Alex', 'Maya', 'Kenji', 'Sofia', 'Marcus', 'Chloe', 'Devon', 'Priya'];

function createBoardTexture() {
  const c = document.createElement('canvas');
  c.width = 256; c.height = 256;
  const ctx = c.getContext('2d');
  ctx.fillStyle = '#c89b6e';
  ctx.fillRect(0, 0, 256, 256);
  ctx.strokeStyle = 'rgba(120, 72, 32, 0.25)';
  ctx.lineWidth = 3;
  for (let y = 8; y < 256; y += 16) {
    ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(256, y); ctx.stroke();
  }
  ctx.strokeStyle = '#38bdf8';
  ctx.lineWidth = 8;
  ctx.strokeRect(14, 14, 228, 228);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/**
 * Dedicated Tab 3: Full-Screen 3D 5-Finger Pinch-to-Orbit Sandwich Shop Customer Mini-Game:
 *   - Isolated Three.js + cannon-es kitchen scene sharing the app's single WebGLRenderer (zero context leaks!)
 *   - Physical ingredient prep station + maple cutting board (grab via Webcam 5-finger hands, Switch, Keyboard, OR direct Click-to-Stack!)
 *   - 3-Customer Order Queue with live patience timer bars, accuracy scoring (0-100%), combo multiplier & persistent cash/tip wallet!
 *   - Strict Thumb + Index ONLY Pinch-to-Orbit Camera + Two-Hand Pinch Zoom!
 */
export class SandwichShopWorld {
  constructor(renderer, canvas) {
    this.id = 'sandwich';
    this.renderer = renderer;
    this.canvas = canvas;
    this.active = false;
    this.pinchOrbitEnabled = true;

    this._pinchOrbitState = { active: false, lastX: 0, lastY: 0, lastPinchDist: null };
    this.grabbedByHand = { left: null, right: null };
    this._raycaster = new THREE.Raycaster();

    // Persistent Wallet & Order Queue State
    this.wallet = this._loadWallet();
    this.streak = 0;
    this.ordersServed = 0;
    this.ordersMissed = 0;
    this.lastServeResult = null;
    this.orderQueue = [];
    this._orderSeq = 1;

    this._initScene();
    this._initPhysics();
    this._buildKitchen();
    this._spawnIngredients();
    this._fillOrderQueue();
    this._bindDirectPointerStacking();
  }

  _loadWallet() {
    try {
      const raw = localStorage.getItem(WALLET_STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        return {
          cash: Number(parsed.cash) || 0,
          tips: Number(parsed.tips) || 0,
          served: Number(parsed.served) || 0,
        };
      }
    } catch { /* ignore private mode */ }
    return { cash: 0, tips: 0, served: 0 };
  }

  _saveWallet() {
    try {
      localStorage.setItem(WALLET_STORAGE_KEY, JSON.stringify(this.wallet));
    } catch { /* ignore */ }
  }

  getWorkspaceBounds() {
    return SHOP_WORKSPACE_BOUNDS;
  }

  getRestPositions() {
    return {
      left: new THREE.Vector3(-0.28, SHOP_COUNTER_Y + 0.30, 0.24),
      right: new THREE.Vector3(0.28, SHOP_COUNTER_Y + 0.30, 0.24),
    };
  }

  setActive(active) {
    this.active = active;
    if (this.controls) this.controls.enabled = active;
  }

  recenterCamera() {
    this.camera.position.set(0, 1.72, 1.32);
    this.controls.target.set(0, SHOP_COUNTER_Y + 0.08, 0.0);
    this.controls.update();
  }

  registerHand(handId, handRig) {
    this.scene.add(handRig.root);
    this.scene.add(handRig.guideGroup);
  }

  _initScene() {
    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color('#141c2b');
    this.scene.fog = new THREE.FogExp2('#141c2b', 0.09);

    this.camera = new THREE.PerspectiveCamera(48, window.innerWidth / window.innerHeight, 0.04, 40);
    this.camera.position.set(0, 1.72, 1.32);

    this.controls = new OrbitControls(this.camera, this.canvas);
    this.controls.enableDamping = true;
    this.controls.dampingFactor = 0.08;
    this.controls.target.set(0, SHOP_COUNTER_Y + 0.08, 0.0);
    this.controls.minDistance = 0.55;
    this.controls.maxDistance = 3.2;
    this.controls.maxPolarAngle = Math.PI * 0.48;
    this.controls.enabled = false;
    this.controls.update();

    this.scene.add(new THREE.HemisphereLight('#fff7ed', '#1e293b', 1.15));
    const key = new THREE.DirectionalLight('#fffbeb', 1.85);
    key.position.set(1.6, 3.4, 2.0);
    key.castShadow = true;
    key.shadow.mapSize.set(1024, 1024);
    this.scene.add(key);

    const warmFill = new THREE.PointLight('#fbbf24', 1.4, 5.0);
    warmFill.position.set(-1.2, 1.8, -0.5);
    this.scene.add(warmFill);
  }

  _initPhysics() {
    this.world = new CANNON.World({ gravity: new CANNON.Vec3(0, -9.81, 0) });
    this.world.broadphase = new CANNON.NaiveBroadphase();
    this.world.solver.iterations = 10;

    this.itemMat = new CANNON.Material('ingredient');
    this.counterMat = new CANNON.Material('counter');
    this.world.addContactMaterial(
      new CANNON.ContactMaterial(this.itemMat, this.counterMat, { friction: 0.72, restitution: 0.08 })
    );
    this.world.addContactMaterial(
      new CANNON.ContactMaterial(this.itemMat, this.itemMat, { friction: 0.78, restitution: 0.06 })
    );

    const counterBody = new CANNON.Body({ mass: 0, material: this.counterMat });
    counterBody.addShape(new CANNON.Box(new CANNON.Vec3(1.15, 0.06, 0.65)));
    counterBody.position.set(0, SHOP_COUNTER_Y - 0.06, 0);
    this.world.addBody(counterBody);
  }

  _buildKitchen() {
    // Cafe Floor & Warm Back Wall
    const floor = new THREE.Mesh(
      new THREE.PlaneGeometry(12, 12),
      new THREE.MeshStandardMaterial({ color: '#1e293b', roughness: 0.85 })
    );
    floor.rotation.x = -Math.PI / 2;
    this.scene.add(floor);

    const backWall = new THREE.Mesh(
      new THREE.BoxGeometry(4.8, 2.8, 0.12),
      new THREE.MeshStandardMaterial({ color: '#1f2937', roughness: 0.82 })
    );
    backWall.position.set(0, 1.4, -0.82);
    this.scene.add(backWall);

    // Illuminated Bistro Menu Sign on Back Wall
    const signC = document.createElement('canvas');
    signC.width = 512; signC.height = 112;
    const ctx = signC.getContext('2d');
    ctx.fillStyle = '#0f172a';
    ctx.fillRect(0, 0, 512, 112);
    ctx.strokeStyle = '#fbbf24';
    ctx.lineWidth = 6;
    ctx.strokeRect(5, 5, 502, 102);
    ctx.fillStyle = '#fbbf24';
    ctx.font = '800 34px "SF Mono", Menlo, monospace';
    ctx.textAlign = 'center';
    ctx.fillText('VR 5-FINGER SANDWICH SHOP', 256, 48);
    ctx.fillStyle = '#e2e8f0';
    ctx.font = '600 18px -apple-system, sans-serif';
    ctx.fillText('STACK LAYERS ON BOARD · SERVE CUSTOMERS FOR TIPS', 256, 86);
    const signTex = new THREE.CanvasTexture(signC);
    signTex.colorSpace = THREE.SRGBColorSpace;
    const sign = new THREE.Mesh(new THREE.PlaneGeometry(1.75, 0.38), new THREE.MeshBasicMaterial({ map: signTex }));
    sign.position.set(0, 1.82, -0.75);
    this.scene.add(sign);

    // Stainless Prep Counter
    const counter = new THREE.Mesh(
      new THREE.BoxGeometry(2.2, 0.10, 1.2),
      new THREE.MeshStandardMaterial({ color: '#334155', roughness: 0.38, metalness: 0.65 })
    );
    counter.position.set(0, SHOP_COUNTER_Y - 0.05, 0);
    counter.receiveShadow = true;
    this.scene.add(counter);

    // Center Maple Cutting Board (Target Assembly Zone at x=0, z=0.08!)
    this.boardPos = new THREE.Vector3(0, SHOP_COUNTER_Y + 0.012, 0.08);
    const board = new THREE.Mesh(
      new THREE.BoxGeometry(0.42, 0.024, 0.38),
      new THREE.MeshStandardMaterial({ map: createBoardTexture(), roughness: 0.7 })
    );
    board.position.copy(this.boardPos);
    board.receiveShadow = true;
    this.scene.add(board);

    // Visual Ingredient Trays along rear prep rail
    const trayMat = new THREE.MeshStandardMaterial({ color: '#475569', roughness: 0.45, metalness: 0.55 });
    for (const spec of INGREDIENT_CATALOG) {
      const tray = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.016, 0.22), trayMat);
      tray.position.set(spec.trayPos[0], SHOP_COUNTER_Y + 0.008, spec.trayPos[1]);
      this.scene.add(tray);
    }
  }

  _spawnIngredients() {
    this.items = [];
    for (const spec of INGREDIENT_CATALOG) {
      const mat = new THREE.MeshStandardMaterial({ color: spec.color, roughness: 0.52, metalness: 0.06 });
      const geo = spec.id === 'top_bun'
        ? new THREE.CylinderGeometry(spec.size[0] * 0.44, spec.size[0] * 0.52, spec.size[1], 18)
        : spec.id === 'bottom_bun' || spec.id === 'patty' || spec.id === 'tomato'
        ? new THREE.CylinderGeometry(spec.size[0] * 0.50, spec.size[0] * 0.50, spec.size[1], 18)
        : new THREE.BoxGeometry(spec.size[0], spec.size[1], spec.size[2]);

      const mesh = new THREE.Mesh(geo, mat);
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      mesh.userData.ingredientId = spec.id;
      this.scene.add(mesh);

      const body = new CANNON.Body({ mass: 0.28, material: this.itemMat, linearDamping: 0.35, angularDamping: 0.45 });
      body.addShape(new CANNON.Box(new CANNON.Vec3(spec.size[0] * 0.5, spec.size[1] * 0.5, spec.size[2] * 0.5)));
      const home = new THREE.Vector3(spec.trayPos[0], SHOP_COUNTER_Y + spec.size[1] * 0.5 + 0.025, spec.trayPos[1]);
      body.position.set(home.x, home.y, home.z);
      this.world.addBody(body);

      this.items.push({
        id: spec.id,
        label: spec.label,
        size: spec.size,
        home,
        mesh,
        body,
        grabbedBy: null,
        grabOffset: new THREE.Vector3(),
      });
    }
  }

  /** Allows clicking an ingredient on the counter directly to stack it smoothly onto the cutting board (great with or without webcam!) */
  _bindDirectPointerStacking() {
    this.canvas.addEventListener('pointerdown', (e) => {
      if (!this.active || e.button !== 0) return;
      const rect = this.canvas.getBoundingClientRect();
      const ndc = new THREE.Vector2(
        ((e.clientX - rect.left) / rect.width) * 2 - 1,
        -((e.clientY - rect.top) / rect.height) * 2 + 1
      );
      this._raycaster.setFromCamera(ndc, this.camera);
      const hits = this._raycaster.intersectObjects(this.items.map((it) => it.mesh), false);
      if (hits.length > 0) {
        const it = this.items.find((x) => x.mesh === hits[0].object);
        if (it) this.stackIngredientOnBoard(it.id);
      }
    });
  }

  /** Cleanly places an ingredient onto the top of the current sandwich stack on the cutting board */
  stackIngredientOnBoard(ingredientId) {
    const it = this.items.find((x) => x.id === ingredientId);
    if (!it) return false;
    const onBoard = this._getBoardStack();
    let topY = SHOP_COUNTER_Y + 0.028;
    for (const b of onBoard) {
      if (b.id !== it.id) {
        topY = Math.max(topY, b.body.position.y + b.size[1] * 0.5);
      }
    }
    it.body.velocity.set(0, 0, 0);
    it.body.angularVelocity.set(0, 0, 0);
    it.body.quaternion.set(0, 0, 0, 1);
    it.body.position.set(this.boardPos.x, topY + it.size[1] * 0.5 + 0.008, this.boardPos.z);
    return true;
  }

  resetBoardIngredients() {
    for (const it of this.items) {
      it.grabbedBy = null;
      it.body.type = CANNON.Body.DYNAMIC;
      it.body.mass = 0.28;
      it.body.updateMassProperties();
      it.body.position.set(it.home.x, it.home.y, it.home.z);
      it.body.quaternion.set(0, 0, 0, 1);
      it.body.velocity.set(0, 0, 0);
      it.body.angularVelocity.set(0, 0, 0);
    }
    this.grabbedByHand.left = null;
    this.grabbedByHand.right = null;
  }

  _fillOrderQueue() {
    while (this.orderQueue.length < 3) {
      const rec = CUSTOMER_RECIPES[(this._orderSeq - 1) % CUSTOMER_RECIPES.length];
      const custName = CUSTOMER_NAMES[(this._orderSeq - 1) % CUSTOMER_NAMES.length];
      this.orderQueue.push({
        orderId: this._orderSeq++,
        customer: custName,
        name: rec.name,
        basePay: rec.basePay,
        maxPatience: rec.patienceSec,
        patience: rec.patienceSec,
        layers: [...rec.layers],
      });
    }
  }

  _getBoardStack() {
    return this.items
      .filter((it) => {
        const dx = Math.abs(it.body.position.x - this.boardPos.x);
        const dz = Math.abs(it.body.position.z - this.boardPos.z);
        return dx < 0.22 && dz < 0.20 && it.body.position.y >= SHOP_COUNTER_Y - 0.02;
      })
      .sort((a, b) => a.body.position.y - b.body.position.y);
  }

  /** Computes exact Stacking Accuracy (0-100%) comparing physical board stack vs active customer ticket */
  evaluateActiveOrder() {
    const activeOrder = this.orderQueue[0];
    if (!activeOrder) return { accuracy: 0, complete: false, layers: [], stackIds: [] };

    const stack = this._getBoardStack();
    const stackIds = stack.map((x) => x.id);
    let exactMatches = 0;
    let presentMatches = 0;
    const layers = activeOrder.layers.map((reqId, idx) => {
      const doneExact = stackIds[idx] === reqId;
      const present = stackIds.includes(reqId);
      if (doneExact) exactMatches += 1;
      if (present) presentMatches += 1;
      const cat = INGREDIENT_CATALOG.find((c) => c.id === reqId);
      return { id: reqId, label: cat ? cat.label : reqId, done: present, exact: doneExact };
    });

    const extraPenalty = Math.max(0, stackIds.length - activeOrder.layers.length) * 12;
    const rawAcc = ((exactMatches * 0.7 + presentMatches * 0.3) / activeOrder.layers.length) * 100 - extraPenalty;
    const accuracy = Math.max(0, Math.min(100, Math.round(rawAcc)));
    const complete = presentMatches === activeOrder.layers.length;
    return { accuracy, complete, layers, stackIds };
  }

  /** Serves current sandwich on the cutting board to Customer #1, awards Cash + Speed/Accuracy Tips & saves Wallet! */
  serveCurrentOrder() {
    const order = this.orderQueue[0];
    if (!order) return null;
    const evalRes = this.evaluateActiveOrder();
    if (evalRes.stackIds.length === 0) return null;

    const accFrac = evalRes.accuracy / 100;
    const patienceFrac = Math.max(0, order.patience / order.maxPatience);
    const earnedCash = Math.round(order.basePay * (0.4 + 0.6 * accFrac));
    const streakBonus = evalRes.accuracy >= 80 ? Math.min(12, this.streak * 2) : 0;
    const earnedTip = evalRes.accuracy >= 60 ? Math.round((3 + 7 * patienceFrac * accFrac) + streakBonus) : 0;

    if (evalRes.accuracy >= 75) this.streak += 1;
    else this.streak = 0;

    this.wallet.cash += earnedCash;
    this.wallet.tips += earnedTip;
    this.wallet.served += 1;
    this.ordersServed += 1;
    this._saveWallet();

    this.lastServeResult = {
      customer: order.customer,
      orderName: order.name,
      accuracy: evalRes.accuracy,
      earnedCash,
      earnedTip,
      totalEarned: earnedCash + earnedTip,
      streak: this.streak,
    };

    this.orderQueue.shift();
    this._fillOrderQueue();
    this.resetBoardIngredients();
    return this.lastServeResult;
  }

  syncHandInteraction(handId, handRig, dt) {
    const tip = handRig.getGraspCentroid();
    const grip = handRig.grip;
    let grabbed = this.grabbedByHand[handId];

    if (grabbed) {
      if (grip < 0.35) {
        grabbed.grabbedBy = null;
        grabbed.body.type = CANNON.Body.DYNAMIC;
        grabbed.body.mass = 0.28;
        grabbed.body.updateMassProperties();
        this.grabbedByHand[handId] = null;
        return { state: 'open', grabbedCube: null, hoveredCube: null };
      }
      grabbed.body.position.set(tip.x, Math.max(SHOP_COUNTER_Y + 0.03, tip.y), tip.z);
      grabbed.body.velocity.set(0, 0, 0);
      return { state: 'grabbing', grabbedCube: grabbed, hoveredCube: grabbed };
    }

    let closest = null;
    let bestD = 0.16;
    for (const it of this.items) {
      if (it.grabbedBy) continue;
      const d = tip.distanceTo(it.mesh.position);
      if (d < bestD) { bestD = d; closest = it; }
    }

    if (closest && grip > 0.58) {
      closest.grabbedBy = handId;
      closest.body.type = CANNON.Body.KINEMATIC;
      closest.body.velocity.set(0, 0, 0);
      closest.body.angularVelocity.set(0, 0, 0);
      this.grabbedByHand[handId] = closest;
      return { state: 'grabbing', grabbedCube: closest, hoveredCube: closest };
    }

    return {
      state: closest ? 'hover' : grip > 0.58 ? 'pinching' : 'open',
      grabbedCube: null,
      hoveredCube: closest,
    };
  }

  /** Strict Thumb + Index ONLY Pinch-to-Orbit Camera (middle, ring, pinky extended!) */
  updatePinchOrbit(trackedCam, leftHolding, rightHolding) {
    if (!this.pinchOrbitEnabled || !trackedCam) {
      this._pinchOrbitState.active = false;
      return;
    }
    const isThumbIndexOnly = (h, holding) => {
      if (!h || !h.detected || holding) return false;
      const c = h.curls || [0, 0, 0, 0, 0];
      return h.pinch > 0.78 && c[2] < 0.42 && c[3] < 0.42 && c[4] < 0.42;
    };
    const lFree = isThumbIndexOnly(trackedCam.left, leftHolding);
    const rFree = isThumbIndexOnly(trackedCam.right, rightHolding);

    if (lFree && rFree) {
      const dist = trackedCam.left.position.distanceTo(trackedCam.right.position);
      if (this._pinchOrbitState.lastPinchDist !== null) {
        const delta = dist - this._pinchOrbitState.lastPinchDist;
        const offset = this.camera.position.clone().sub(this.controls.target);
        const nextLen = THREE.MathUtils.clamp(offset.length() * (1 - delta * 2.2), 0.55, 3.2);
        offset.setLength(nextLen);
        this.camera.position.copy(this.controls.target).add(offset);
      }
      this._pinchOrbitState.lastPinchDist = dist;
      this._pinchOrbitState.active = false;
      return;
    }
    this._pinchOrbitState.lastPinchDist = null;
    const activeH = lFree ? trackedCam.left : rFree ? trackedCam.right : null;
    if (!activeH) {
      this._pinchOrbitState.active = false;
      return;
    }
    if (!this._pinchOrbitState.active) {
      this._pinchOrbitState.active = true;
      this._pinchOrbitState.lastX = activeH.position.x;
      this._pinchOrbitState.lastY = activeH.position.y;
      return;
    }
    const dx = activeH.position.x - this._pinchOrbitState.lastX;
    const dy = activeH.position.y - this._pinchOrbitState.lastY;
    this._pinchOrbitState.lastX = activeH.position.x;
    this._pinchOrbitState.lastY = activeH.position.y;
    const offset = this.camera.position.clone().sub(this.controls.target);
    const sph = new THREE.Spherical().setFromVector3(offset);
    sph.theta -= dx * 4.2;
    sph.phi = THREE.MathUtils.clamp(sph.phi + dy * 3.0, 0.28, Math.PI * 0.48);
    offset.setFromSpherical(sph);
    this.camera.position.copy(this.controls.target).add(offset);
  }

  getShopStatus() {
    const evalRes = this.evaluateActiveOrder();
    return {
      wallet: { ...this.wallet },
      streak: this.streak,
      ordersServed: this.ordersServed,
      ordersMissed: this.ordersMissed,
      accuracy: evalRes.accuracy,
      complete: evalRes.complete,
      activeLayers: evalRes.layers,
      queue: this.orderQueue.map((o) => ({
        orderId: o.orderId,
        customer: o.customer,
        name: o.name,
        basePay: o.basePay,
        patiencePct: Math.max(0, Math.round((o.patience / o.maxPatience) * 100)),
        patienceSec: Math.ceil(o.patience),
      })),
      catalog: INGREDIENT_CATALOG.map((c) => ({ id: c.id, label: c.label })),
    };
  }

  step(dt, hoveredIds = new Set()) {
    const clampedDt = Math.min(dt, 0.05);
    // Tick customer patience timers cleanly while Sandwich Shop tab is active
    if (this.active && this.orderQueue.length > 0) {
      for (let i = 0; i < this.orderQueue.length; i++) {
        // Active front customer loses patience at 1.0x, waiting customers at 0.35x
        this.orderQueue[i].patience -= clampedDt * (i === 0 ? 1.0 : 0.35);
      }
      if (this.orderQueue[0].patience <= 0) {
        this.orderQueue.shift();
        this.ordersMissed += 1;
        this.streak = 0;
        this._fillOrderQueue();
      }
    }

    this.world.step(1 / 60, clampedDt, 3);
    for (const it of this.items) {
      // Respawn if knocked off the counter!
      if (it.body.position.y < SHOP_COUNTER_Y - 0.5) {
        it.body.position.set(it.home.x, it.home.y, it.home.z);
        it.body.velocity.set(0, 0, 0);
        it.body.angularVelocity.set(0, 0, 0);
      }
      it.mesh.position.copy(it.body.position);
      it.mesh.quaternion.copy(it.body.quaternion);
      it.mesh.material.emissive.set(hoveredIds.has(it.id) ? '#38bdf8' : '#000000');
      it.mesh.material.emissiveIntensity = hoveredIds.has(it.id) ? 0.45 : 0;
    }

    this.controls.update();
    this.renderer.render(this.scene, this.camera);
  }

  resize(w, h) {
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
  }
}
