import * as THREE from 'three';
import { smoothBox } from './smoothGeometry.js';
import { loadModelGLB } from './glbLoader.js';

export const HERO_ROSTER = [
  {
    id: 'ben10',
    name: 'Ben 10',
    subtitle: 'Omnitrix Wielder · 20 Playable Aliens',
    glb: 'hero_ben10.glb',
    accent: '#22c55e',
    forms: ['Human (Omnitrix Ready)'],
    moves: { lmb: 'Omnitrix Pulse / Alien Move', e: 'Alien Signature Skill', r: 'Omnitrix Ultimate Burst' },
  },
  {
    id: 'superman',
    name: 'Superman',
    subtitle: 'Man of Steel · 6-DOF Mach Flight',
    glb: 'hero_superman.glb',
    accent: '#3b82f6',
    forms: ['Solar-Charged Suit', 'Solar Flare Overdrive'],
    moves: { lmb: 'Twin Heat-Vision Beams', e: 'Arctic Freeze Breath', r: 'Orbital Meteor Ground-Slam' },
  },
  {
    id: 'flash',
    name: 'The Flash',
    subtitle: 'Crimson Speedster · Wall-Run & Time-Slow',
    glb: 'hero_flash.glb',
    accent: '#ef4444',
    forms: ['Standard Speedster', 'Speed-Force Intangibility'],
    moves: { lmb: 'Lightning Throw Spear', e: 'Supersonic Tornado Vortex', r: 'Speed-Force Time-Slow (4s)' },
  },
  {
    id: 'ironman',
    name: 'Iron Man',
    subtitle: 'Mark L Nanotech & Hulkbuster Flight',
    glb: 'hero_ironman.glb',
    accent: '#f59e0b',
    forms: ['Mark L Nanotech Armor', 'Hulkbuster Heavy Armor'],
    moves: { lmb: 'Palm Repulsor Blast', e: 'Homing Micro-Missiles', r: 'Unibeam Chest Cannon' },
  },
  {
    id: 'spiderman',
    name: 'Spider-Man',
    subtitle: 'Pendulum Web-Swinging & Wall-Crawl',
    glb: 'hero_spiderman.glb',
    accent: '#dc2626',
    forms: ['Classic Red & Blue Suit', 'Black Symbiote Suit'],
    moves: { lmb: 'Web-Shooter Snare', e: 'Web-Strike Zip Kick', r: 'Radial Web-Bomb' },
  },
  {
    id: 'luffy',
    name: 'Monkey D. Luffy',
    subtitle: 'Elastic Grapple · Gears 2 / 4 / 5 Nika',
    glb: 'hero_luffy.glb',
    accent: '#f43f5e',
    forms: ['Base Post-Timeskip', 'Gear Second (Steam)', 'Gear Fourth (Boundman)', 'Gear Fifth (Sun God Nika)'],
    moves: { lmb: 'Jet Pistol / Red Hawk', e: 'Gum-Gum Gatling', r: 'Bajrang / Elephant Kong Gun' },
  },
  {
    id: 'zoro',
    name: 'Roronoa Zoro',
    subtitle: 'Three-Sword Style · King of Hell Haki',
    glb: 'hero_zoro.glb',
    accent: '#10b981',
    forms: ['Santoryu (Armament Haki)', 'Bandana + King of Hell (Enma)'],
    moves: { lmb: 'Onigiri Santoryu Slash', e: 'Dragon Twister Cyclone', r: '1080 Pound Phoenix' },
  },
  {
    id: 'sanji',
    name: 'Vinsmoke Sanji',
    subtitle: 'Sky Walk Geppo · Strictly Hands-in-Pockets Kicks',
    glb: 'hero_sanji.glb',
    accent: '#38bdf8',
    forms: ['Black Leg (Hands in Pockets)', 'Diable / Ifrit Jambe', 'Stealth Black Raid Suit'],
    moves: { lmb: 'Collier / Concasse Kick', e: 'Spectre Multi-Kick', r: 'Hell Memories / Boeuf Burst' },
  },
];

export const BEN10_ALIENS = [
  // === BANK 1 (1 - 10) ===
  { idx: 0,  bank: 1, id: 'heatblast',     name: 'Heatblast',     glb: 'alien_01_heatblast.glb',     move: 'Fireball Barrage',            color: '#f97316', scale: 1.05, effect: 'burn',   dmg: 34 },
  { idx: 1,  bank: 1, id: 'wildmutt',      name: 'Wildmutt',      glb: 'alien_02_wildmutt.glb',      move: 'Sonic Roar & Pounce',         color: '#fb923c', scale: 1.05, lunge: true,      dmg: 36 },
  { idx: 2,  bank: 1, id: 'diamondhead',   name: 'Diamondhead',   glb: 'alien_03_diamondhead.glb',   move: 'Crystal Shard Volley',        color: '#2dd4bf', scale: 1.12, spread: 3,        dmg: 28 },
  { idx: 3,  bank: 1, id: 'xlr8',          name: 'XLR8',          glb: 'alien_04_xlr8.glb',          move: 'Supersonic Vortex Dash',      color: '#38bdf8', scale: 1.02, speedMult: 2.35,  dmg: 32, lunge: true },
  { idx: 4,  bank: 1, id: 'greymatter',    name: 'Grey Matter',   glb: 'alien_05_greymatter.glb',    move: 'EMP Tech-Pulse',              color: '#94a3b8', scale: 0.45, aoe: 11,          dmg: 30 },
  { idx: 5,  bank: 1, id: 'fourarms',      name: 'Four Arms',     glb: 'alien_06_fourarms.glb',      move: 'Quad-Fist Thunderclap',       color: '#dc2626', scale: 1.38, aoe: 13,          dmg: 46 },
  { idx: 6,  bank: 1, id: 'stinkfly',      name: 'Stinkfly',      glb: 'alien_07_stinkfly.glb',      move: '3D Flight + Slime Blast',     color: '#84cc16', scale: 1.08, canFly: true,     effect: 'web', dmg: 30 },
  { idx: 7,  bank: 1, id: 'ripjaws',       name: 'Ripjaws',       glb: 'alien_08_ripjaws.glb',       move: 'Steel-Shredding Jaw Lunge',   color: '#22d3ee', scale: 1.10, lunge: true,      dmg: 44 },
  { idx: 8,  bank: 1, id: 'upgrade',       name: 'Upgrade',       glb: 'alien_09_upgrade.glb',       move: 'Optic Plasma Beam',           color: '#4ade80', scale: 1.06, beam: true,       dmg: 38 },
  { idx: 9,  bank: 1, id: 'ghostfreak',    name: 'Ghostfreak',    glb: 'alien_10_ghostfreak.glb',    move: 'Phase-Shift Intangibility',   color: '#c084fc', scale: 1.05, canFly: true,     intangible: true, dmg: 34 },
  // === BANK 2 (11 - 20) ===
  { idx: 10, bank: 2, id: 'cannonbolt',    name: 'Cannonbolt',    glb: 'alien_11_cannonbolt.glb',    move: 'High-Velocity Ricochet Sphere', color: '#facc15', scale: 1.18, ricochet: true, speedMult: 1.65, dmg: 42 },
  { idx: 11, bank: 2, id: 'wildvine',      name: 'Wildvine',      glb: 'alien_12_wildvine.glb',      move: 'Explosive Seed-Pod Barrage',  color: '#22c55e', scale: 1.12, spread: 3,        effect: 'web', dmg: 29 },
  { idx: 12, bank: 2, id: 'blitzwolfer',   name: 'Blitzwolfer',   glb: 'alien_13_blitzwolfer.glb',   move: 'Ultrasonic Howl Beam',        color: '#a855f7', scale: 1.15, beam: true,       dmg: 40 },
  { idx: 13, bank: 2, id: 'snareoh',       name: 'Snare-oh',      glb: 'alien_14_snareoh.glb',       move: 'Extending Bandage Grapple',   color: '#eab308', scale: 1.14, grapple: true,    effect: 'web', dmg: 35 },
  { idx: 14, bank: 2, id: 'frankenstrike', name: 'Frankenstrike', glb: 'alien_15_frankenstrike.glb', move: 'Twin-Coil Lightning Storm',   color: '#60a5fa', scale: 1.26, aoe: 14,          dmg: 45 },
  { idx: 15, bank: 2, id: 'upchuck',       name: 'Upchuck',       glb: 'alien_16_upchuck.glb',       move: 'Energy Swallow & Plasma Spit',color: '#a3e635', scale: 0.72, absorb: true,     dmg: 44 },
  { idx: 16, bank: 2, id: 'waybig',        name: 'Way Big',       glb: 'alien_17_waybig.glb',        move: '4x Cosmic Giant + Cross-Beam',color: '#ef4444', scale: 4.00, beam: true,       dmg: 78 },
  { idx: 17, bank: 2, id: 'swampfire',     name: 'Swampfire',     glb: 'alien_18_swampfire.glb',     move: 'Seed-Fire Blast & Regen',     color: '#fb923c', scale: 1.14, effect: 'burn',   regen: true, dmg: 38 },
  { idx: 18, bank: 2, id: 'bigchill',      name: 'Big Chill',     glb: 'alien_19_bigchill.glb',      move: 'Intangible Flight + Freeze',  color: '#38bdf8', scale: 1.12, canFly: true,     intangible: true, effect: 'freeze', dmg: 36 },
  { idx: 19, bank: 2, id: 'humungousaur',  name: 'Humungousaur',  glb: 'alien_20_humungousaur.glb',  move: 'Armored Dino Tectonic Stomp', color: '#b45309', scale: 1.88, aoe: 16,          dmg: 56 },
];

// Shared GPU resources: reused by every projectile/burst instead of allocating per shot.
const SHARED_SPHERE_GEO = new THREE.SphereGeometry(1, 28, 20);
const _basicMatCache = new Map();
function sharedBasicMat(color) {
  let m = _basicMatCache.get(color);
  if (!m) { m = new THREE.MeshBasicMaterial({ color }); _basicMatCache.set(color, m); }
  return m;
}
function makeSharedSphere(radius, color) {
  const mesh = new THREE.Mesh(SHARED_SPHERE_GEO, sharedBasicMat(color));
  mesh.scale.setScalar(radius);
  return mesh;
}
const _tv1 = new THREE.Vector3();

function makeDamageSprite(text, color = '#fbbf24') {
  const c = document.createElement('canvas');
  c.width = 192; c.height = 72;
  const ctx = c.getContext('2d');
  ctx.font = '900 38px "SF Mono", Menlo, sans-serif';
  ctx.textAlign = 'center';
  ctx.strokeStyle = '#020617';
  ctx.lineWidth = 7;
  ctx.strokeText(text, 96, 48);
  ctx.fillStyle = color;
  ctx.fillText(text, 96, 48);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  const mat = new THREE.SpriteMaterial({ map: tex, transparent: true, depthTest: false });
  const sp = new THREE.Sprite(mat);
  sp.scale.set(2.1, 0.78, 1);
  return sp;
}

export class HeroSimWorld {
  constructor(renderer, canvas) {
    this.id = 'hero';
    this.renderer = renderer;
    this.canvas = canvas;
    this.active = false;

    // Player Hero & Omnitrix State
    this.heroId = 'ben10';
    this.formIndex = 0;
    this.alienIndex = 0; // Active Ben 10 Alien (0..19), or -1 for Human Ben
    this.omnitrixBank = 1;
    this.dialSelectedIndex = 0;
    this.handsInPockets = false; // Strictly true whenever heroId === 'sanji'

    // Kinematics & Traversal State
    this.playerPos = new THREE.Vector3(0, 0, 16);
    this.playerVel = new THREE.Vector3(0, 0, 0);
    this.playerYaw = Math.PI; // Facing -Z into plaza/dojo/boss
    this.camYaw = 0;
    this.camPitch = 0.24;
    this.isGrounded = true;
    this.isFlying = false;
    this.isWallRunning = false;
    this.isWallCrawling = false;
    this.isSwinging = false;
    this.swingAnchor = new THREE.Vector3();
    this.swingLength = 14;
    this.machTier = 0;
    this.playerHp = 100;
    this.maxPlayerHp = 100;

    // Hybrid Targeting & Time-Slow State
    this.isAiming = false;
    this.pointerDragging = false;
    this.timeSlowTimer = 0; // Flash 4.0s Speed-Force Time-Slow
    this.worldTimeScale = 1.0;

    // Smooth Avatar / Form / Alien Morph Animation (0.55s)
    this.morphTimer = 0;
    this.morphDuration = 0.55;
    this.morphColor = new THREE.Color('#22c55e');

    // Combat Entities
    this.buildings = [];
    this.webAnchors = [];
    this.dummies = [];
    this.opponents = [];
    this.projectiles = [];
    this.vfxList = [];
    this.floatingNums = [];
    this.kickAnimTimer = 0;
    this.lastSpaceTapMs = 0;
    this.cooldowns = { lmb: 0, e: 0, r: 0 };
    this.totalDamageDealt = 0;
    this.koCount = 0;

    this._initScene();
    this._buildCityAndDojo();
    this._buildPlayerAvatar();
    this._spawnStrawDummies();
    this._spawnAIOpponents();
    this._spawnApexOverlordBoss(1);
    this._bindMouseControls();

    // Load initial Ben 10 Heatblast / Hero model cleanly
    this.selectHero('ben10', true);
  }

  setActive(active) {
    this.active = active;
    if (!active) {
      this.isAiming = false;
      this.pointerDragging = false;
    }
  }

  registerHand() {
    // Tab 4 uses Mouse/Keyboard, Joy-Con, Mobile Touch, and Wireless Phone Controller (zero webcam overhead)
  }

  getWorkspaceBounds() {
    return { minX: -1, maxX: 1, minY: 0, maxY: 2, minZ: -1, maxZ: 1 };
  }

  getRestPositions() {
    return { left: new THREE.Vector3(), right: new THREE.Vector3() };
  }

  _initScene() {
    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color('#0b1324');
    this.scene.fog = new THREE.FogExp2('#0b1324', 0.0038);

    this.camera = new THREE.PerspectiveCamera(58, window.innerWidth / window.innerHeight, 0.15, 900);
    this.camera.position.set(0, 4.5, 24);

    this.scene.add(new THREE.HemisphereLight('#e0f2fe', '#1e293b', 1.15));
    const sun = new THREE.DirectionalLight('#fffbeb', 1.95);
    sun.position.set(45, 85, 40);
    sun.castShadow = true;
    sun.shadow.mapSize.set(1024, 1024);
    sun.shadow.camera.left = -95;
    sun.shadow.camera.right = 95;
    sun.shadow.camera.top = 95;
    sun.shadow.camera.bottom = -95;
    this.scene.add(sun);

    const dojoGlow = new THREE.PointLight('#fb923c', 2.2, 42);
    dojoGlow.position.set(-34, 7, -18);
    this.scene.add(dojoGlow);

    const bossGlow = new THREE.PointLight('#a855f7', 3.0, 65);
    bossGlow.position.set(0, 12, -72);
    this.scene.add(bossGlow);
  }

  _buildCityAndDojo() {
    // Ground Plaza
    const ground = new THREE.Mesh(
      new THREE.PlaneGeometry(460, 460),
      new THREE.MeshStandardMaterial({ color: '#172033', roughness: 0.82, metalness: 0.12 })
    );
    ground.rotation.x = -Math.PI / 2;
    ground.receiveShadow = true;
    this.scene.add(ground);

    const grid = new THREE.GridHelper(320, 64, '#38bdf8', '#1e293b');
    grid.position.y = 0.02;
    this.scene.add(grid);

    // Traditional Wooden Martial Dojo Courtyard (West Zone: x = -34, z = -18)
    const dojoFloor = new THREE.Mesh(
      smoothBox(32, 0.35, 28),
      new THREE.MeshStandardMaterial({ color: '#7c2d12', roughness: 0.65 })
    );
    dojoFloor.position.set(-34, 0.175, -18);
    dojoFloor.receiveShadow = true;
    this.scene.add(dojoFloor);

    const roofMat = new THREE.MeshStandardMaterial({ color: '#991b1b', roughness: 0.45, metalness: 0.2 });
    const dojoGate = new THREE.Mesh(smoothBox(10, 0.9, 2.2), roofMat);
    dojoGate.position.set(-34, 6.4, -4);
    this.scene.add(dojoGate);
    for (const px of [-38, -30]) {
      const pillar = new THREE.Mesh(
        new THREE.CylinderGeometry(0.38, 0.44, 6.4, 28),
        new THREE.MeshStandardMaterial({ color: '#dc2626', roughness: 0.4 })
      );
      pillar.position.set(px, 3.2, -4);
      this.scene.add(pillar);
    }

    // Colossal Boss Ring (North Zone: x = 0, z = -72)
    const ringGeo = new THREE.RingGeometry(21.5, 23.0, 48);
    const ringMat = new THREE.MeshBasicMaterial({ color: '#a855f7', side: THREE.DoubleSide });
    const bossRing = new THREE.Mesh(ringGeo, ringMat);
    bossRing.rotation.x = -Math.PI / 2;
    bossRing.position.set(0, 0.05, -72);
    this.scene.add(bossRing);

    // Skyscrapers around City Perimeter & Avenues (supports Flash Wall-Running & Spider-Man Pendulum Web-Swinging!)
    const towerSpecs = [
      { x: 36,  z: -10, w: 14, d: 14, h: 42, color: '#1e3a5f' },
      { x: 36,  z: -42, w: 16, d: 14, h: 54, color: '#1e293b' },
      { x: -36, z: -52, w: 15, d: 15, h: 46, color: '#273449' },
      { x: 42,  z:  26, w: 16, d: 16, h: 38, color: '#1f2d42' },
      { x: -42, z:  26, w: 14, d: 14, h: 36, color: '#23324a' },
      { x: 0,   z:  54, w: 22, d: 14, h: 44, color: '#1b283d' },
      { x: 64,  z: -26, w: 18, d: 18, h: 62, color: '#172554' },
      { x: -64, z: -26, w: 18, d: 18, h: 58, color: '#1e1b4b' },
    ];
    const winTrimMat = new THREE.MeshBasicMaterial({ color: '#38bdf8' });

    for (const b of towerSpecs) {
      const mesh = new THREE.Mesh(
        smoothBox(b.w, b.h, b.d),
        new THREE.MeshStandardMaterial({ color: b.color, roughness: 0.32, metalness: 0.55 })
      );
      mesh.position.set(b.x, b.h * 0.5, b.z);
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      this.scene.add(mesh);

      const roofBeacon = new THREE.Mesh(smoothBox(b.w + 0.3, 0.45, b.d + 0.3), winTrimMat);
      roofBeacon.position.set(b.x, b.h + 0.22, b.z);
      this.scene.add(roofBeacon);

      this.buildings.push({
        minX: b.x - b.w * 0.5,
        maxX: b.x + b.w * 0.5,
        minZ: b.z - b.d * 0.5,
        maxZ: b.z + b.d * 0.5,
        height: b.h,
        center: new THREE.Vector3(b.x, b.h * 0.5, b.z),
      });

      // Overhead Web-Swinging Anchor Nodes at mid-high cornice & roofline
      this.webAnchors.push(new THREE.Vector3(b.x, Math.min(26, b.h * 0.72), b.z));
      this.webAnchors.push(new THREE.Vector3(b.x, b.h, b.z));
    }
    // Add aerial drone-pylon web anchors over central avenue so Spider-Man can swing anywhere!
    for (const [ax, az] of [[-14, 6], [14, 6], [-14, -28], [14, -28], [0, -46]]) {
      this.webAnchors.push(new THREE.Vector3(ax, 24, az));
    }
  }

  _buildPlayerAvatar() {
    this.playerRoot = new THREE.Group();
    this.playerRoot.position.copy(this.playerPos);
    this.scene.add(this.playerRoot);

    this.modelSlot = new THREE.Group();
    this.playerRoot.add(this.modelSlot);

    // Morph / Aura Sphere (smooth 0.55s energy flash on every Hero, Form & Omnitrix Alien change!)
    this.morphSphere = new THREE.Mesh(
      new THREE.SphereGeometry(1.15, 28, 20),
      new THREE.MeshBasicMaterial({ color: '#22c55e', transparent: true, opacity: 0, wireframe: false })
    );
    this.morphSphere.position.y = 1.05;
    this.playerRoot.add(this.morphSphere);

    this.auraRing = new THREE.Mesh(
      new THREE.TorusGeometry(0.95, 0.06, 10, 28),
      new THREE.MeshBasicMaterial({ color: '#22c55e', transparent: true, opacity: 0 })
    );
    this.auraRing.rotation.x = Math.PI / 2;
    this.auraRing.position.y = 0.12;
    this.playerRoot.add(this.auraRing);

    // Superman Flowing Physics Cape (visible when Superman is active!)
    // Curved cape hung from the shoulders (pivot at the top edge), tapered at the neck,
    // wrapped around the back and rippled per-vertex each frame.
    const capeGeo = new THREE.PlaneGeometry(0.9, 1.35, 12, 18);
    capeGeo.translate(0, -1.35 / 2, 0);
    const cp = capeGeo.attributes.position;
    for (let i = 0; i < cp.count; i++) {
      const t = -cp.getY(i) / 1.35;           // 0 at shoulders -> 1 at hem
      const x = cp.getX(i) * (0.5 + 0.5 * t);  // taper toward the neck
      const u = x / 0.45;
      cp.setX(i, x);
      cp.setZ(i, -0.16 * u * u * (1 - 0.45 * t)); // wrap around the back
    }
    this._capeBase = Float32Array.from(cp.array);
    capeGeo.computeVertexNormals();
    this.capeMesh = new THREE.Mesh(
      capeGeo,
      new THREE.MeshStandardMaterial({ color: '#c81e1e', roughness: 0.72, metalness: 0.0, side: THREE.DoubleSide })
    );
    this.capeMesh.castShadow = true;
    this.capeMesh.position.set(0, 1.5, 0.2);
    this.capeMesh.visible = false;
    this.playerRoot.add(this.capeMesh);

    // Sanji Animated Blazing Kick Leg Arc (strictly hands-in-pockets leg kick visual!)
    this.sanjiKickArc = new THREE.Mesh(
      new THREE.TorusGeometry(1.25, 0.09, 10, 24, Math.PI * 0.85),
      new THREE.MeshBasicMaterial({ color: '#f97316', transparent: true, opacity: 0 })
    );
    this.sanjiKickArc.position.y = 1.0;
    this.playerRoot.add(this.sanjiKickArc);

    // Web-Swing / Grapple Taut Line
    const lineGeo = new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(), new THREE.Vector3(0, 5, 0)]);
    this.webLine = new THREE.Line(
      lineGeo,
      new THREE.LineBasicMaterial({ color: '#f8fafc', linewidth: 2 })
    );
    this.webLine.visible = false;
    this.scene.add(this.webLine);

    // Continuous Beam Mesh (Superman Heat-Vision / Iron Man Unibeam / Upgrade / Way Big Cross-Beam)
    this.beamMesh = new THREE.Mesh(
      new THREE.CylinderGeometry(0.16, 0.22, 1, 28),
      new THREE.MeshBasicMaterial({ color: '#ef4444', transparent: true, opacity: 0.88 })
    );
    this.beamMesh.visible = false;
    this.scene.add(this.beamMesh);
    this.beamTimer = 0;
  }

  _triggerMorphTransition(hexColor) {
    this.morphTimer = this.morphDuration;
    this.morphColor.set(hexColor);
    this.morphSphere.material.color.set(hexColor);
    this.auraRing.material.color.set(hexColor);
  }

  _loadAvatarGLB(glbFile, targetScale = 1.0, tintHex = null, opacity = 1.0) {
    const reqToken = (this._loadToken = (this._loadToken || 0) + 1);
    loadModelGLB(glbFile).then((sceneClone) => {
      if (reqToken !== this._loadToken) return;
      while (this.modelSlot.children.length) {
        const old = this.modelSlot.children[0];
        this.modelSlot.remove(old);
        // Free per-form cloned materials so switching forms doesn't leak GPU memory.
        old.traverse((n) => { if (n.isMesh && n.material?.userData?.formClone) n.material.dispose(); });
      }
      // Normalize model bottom onto y = 0 and scale cleanly
      const box = new THREE.Box3().setFromObject(sceneClone);
      const h = Math.max(0.4, box.max.y - box.min.y);
      const normScale = (1.85 / h) * targetScale;
      sceneClone.scale.setScalar(normScale);
      const box2 = new THREE.Box3().setFromObject(sceneClone);
      sceneClone.position.y = -box2.min.y;

      if (tintHex || opacity < 1.0) {
        sceneClone.traverse((n) => {
          if (n.isMesh && n.material) {
            n.material = n.material.clone();
            n.material.userData.formClone = true;
            if (tintHex) n.material.emissive = new THREE.Color(tintHex);
            if (tintHex) n.material.emissiveIntensity = 0.28;
            if (opacity < 1.0) {
              n.material.transparent = true;
              n.material.opacity = opacity;
            }
          }
        });
      }
      // Superman gets the animated cloth cape instead of the model's stiff cape slab.
      this.modelSlot.add(sceneClone);
      if (this.heroId === 'superman') {
        // Anchor the cloth cape exactly where the model's cape slab was, then hide the slab.
        this.playerRoot.updateMatrixWorld(true);
        const inv = new THREE.Matrix4().copy(this.playerRoot.matrixWorld).invert();
        const capeBox = new THREE.Box3();
        sceneClone.traverse((n) => {
          if (n.isMesh && /cape/i.test(n.name)) {
            n.geometry.computeBoundingBox();
            capeBox.union(n.geometry.boundingBox.clone().applyMatrix4(n.matrixWorld).applyMatrix4(inv));
            n.visible = false;
          }
        });
        if (!capeBox.isEmpty()) {
          const back = Math.sign((capeBox.min.z + capeBox.max.z) * 0.5) || 1;
          this.capeMesh.position.set((capeBox.min.x + capeBox.max.x) * 0.5, capeBox.max.y, back > 0 ? capeBox.max.z : capeBox.min.z);
          this.capeMesh.rotation.y = back > 0 ? 0 : Math.PI;
        }
      }
    }).catch((err) => console.warn(`[HeroSim] Failed to load ${glbFile}:`, err));
  }

  selectHero(heroId, initial = false) {
    const spec = HERO_ROSTER.find((h) => h.id === heroId);
    if (!spec) return false;
    this.heroId = spec.id;
    this.formIndex = 0;
    this.isFlying = false;
    this.isSwinging = false;
    this.webLine.visible = false;
    this.handsInPockets = spec.id === 'sanji';
    this.capeMesh.visible = spec.id === 'superman';

    if (spec.id === 'ben10') {
      // Load active Omnitrix alien immediately (or Human Ben if alienIndex === -1)
      if (this.alienIndex >= 0) {
        this.selectBen10Alien(this.alienIndex);
        return true;
      }
    }

    if (!initial) this._triggerMorphTransition(spec.accent);
    this._refreshHeroAppearance();
    return true;
  }

  selectBen10Alien(alienIdx) {
    if (this.heroId !== 'ben10') this.heroId = 'ben10';
    this.handsInPockets = false;
    this.capeMesh.visible = false;

    if (alienIdx < 0) {
      this.alienIndex = -1;
      this.isFlying = false;
      this._triggerMorphTransition('#22c55e');
      this._loadAvatarGLB('hero_ben10.glb', 1.0);
      return true;
    }

    const clamped = ((alienIdx % BEN10_ALIENS.length) + BEN10_ALIENS.length) % BEN10_ALIENS.length;
    const alien = BEN10_ALIENS[clamped];
    this.alienIndex = clamped;
    this.dialSelectedIndex = clamped;
    this.omnitrixBank = alien.bank;
    if (!alien.canFly) this.isFlying = false;

    // Iconic Omnitrix green flash morph animation!
    this._triggerMorphTransition('#22c55e');
    const opacity = alien.intangible ? 0.62 : 1.0;
    this._loadAvatarGLB(alien.glb, alien.scale || 1.0, '#16a34a', opacity);
    return true;
  }

  rotateOmnitrixDial(delta = 1) {
    const bankStart = this.omnitrixBank === 1 ? 0 : 10;
    const localIdx = ((this.dialSelectedIndex - bankStart + delta) % 10 + 10) % 10;
    this.dialSelectedIndex = bankStart + localIdx;
    return BEN10_ALIENS[this.dialSelectedIndex];
  }

  setOmnitrixBank(bankNum) {
    this.omnitrixBank = bankNum === 2 ? 2 : 1;
    const bankStart = this.omnitrixBank === 1 ? 0 : 10;
    if (this.dialSelectedIndex < bankStart || this.dialSelectedIndex >= bankStart + 10) {
      this.dialSelectedIndex = bankStart;
    }
    return this.omnitrixBank;
  }

  cycleForm() {
    if (this.heroId === 'ben10') {
      const nextAlien = (this.alienIndex + 1) % BEN10_ALIENS.length;
      this.selectBen10Alien(nextAlien);
      return this.getActiveFormLabel();
    }
    const spec = HERO_ROSTER.find((h) => h.id === this.heroId);
    if (!spec) return '';
    this.formIndex = (this.formIndex + 1) % spec.forms.length;
    this._triggerMorphTransition(spec.accent);
    this._refreshHeroAppearance();
    return this.getActiveFormLabel();
  }

  _refreshHeroAppearance() {
    const spec = HERO_ROSTER.find((h) => h.id === this.heroId);
    if (!spec) return;
    let scale = 1.0;
    let tint = null;
    let opacity = 1.0;

    if (this.heroId === 'superman' && this.formIndex === 1) tint = '#f59e0b'; // Solar Flare Overdrive
    if (this.heroId === 'flash' && this.formIndex === 1) { tint = '#facc15'; opacity = 0.68; } // Speed-Force Intangibility
    if (this.heroId === 'ironman' && this.formIndex === 1) { scale = 1.75; tint = '#dc2626'; } // Hulkbuster Armor
    if (this.heroId === 'spiderman' && this.formIndex === 1) tint = '#0f172a'; // Black Symbiote Suit
    if (this.heroId === 'luffy') {
      if (this.formIndex === 1) tint = '#fb7185'; // Gear Second
      if (this.formIndex === 2) { scale = 1.45; tint = '#991b1b'; } // Gear Fourth Boundman
      if (this.formIndex === 3) { scale = 1.18; tint = '#f8fafc'; } // Gear Fifth Sun God Nika
    }
    if (this.heroId === 'zoro' && this.formIndex === 1) tint = '#10b981'; // Bandana + King of Hell Enma
    if (this.heroId === 'sanji') {
      this.handsInPockets = true; // Strictly hands in pockets across all forms!
      if (this.formIndex === 1) tint = '#38bdf8'; // Diable / Ifrit Jambe
      if (this.formIndex === 2) { tint = '#1e293b'; opacity = 0.30; } // Stealth Black Raid Suit
    }

    this._loadAvatarGLB(spec.glb, scale, tint, opacity);
  }

  getActiveFormLabel() {
    if (this.heroId === 'ben10') {
      if (this.alienIndex < 0) return 'Human Ben (Omnitrix Ready)';
      const a = BEN10_ALIENS[this.alienIndex];
      return `#${a.idx + 1} ${a.name} (Bank ${a.bank})`;
    }
    const spec = HERO_ROSTER.find((h) => h.id === this.heroId);
    return spec ? spec.forms[this.formIndex] : '';
  }

  isCurrentlyIntangible() {
    if (this.heroId === 'flash' && this.formIndex === 1) return true;
    if (this.heroId === 'ben10' && this.alienIndex >= 0) {
      return Boolean(BEN10_ALIENS[this.alienIndex]?.intangible);
    }
    return false;
  }

  canCurrentlyFly() {
    if (this.heroId === 'superman' || this.heroId === 'ironman') return true;
    if (this.heroId === 'luffy' && this.formIndex >= 2) return true; // Boundman & Gear 5 Nika
    if (this.heroId === 'ben10' && this.alienIndex >= 0) {
      return Boolean(BEN10_ALIENS[this.alienIndex]?.canFly);
    }
    return false;
  }

  _spawnStrawDummies() {
    const coords = [
      [-38, -14], [-34, -18], [-30, -14],
      [-38, -23], [-30, -23], [-12, -8],
    ];
    coords.forEach(([x, z], idx) => {
      const pivot = new THREE.Group();
      pivot.position.set(x, 0, z);
      this.scene.add(pivot);

      const fallback = new THREE.Mesh(
        new THREE.CylinderGeometry(0.42, 0.36, 1.75, 28),
        new THREE.MeshStandardMaterial({ color: '#d97706', roughness: 0.85 })
      );
      fallback.position.y = 0.95;
      pivot.add(fallback);

      // Status overlays (FROZEN ice block, BURNING ring, WEBBED cocoon)
      const iceMesh = new THREE.Mesh(
        smoothBox(1.15, 2.0, 1.15),
        new THREE.MeshStandardMaterial({ color: '#38bdf8', transparent: true, opacity: 0.48, roughness: 0.1 })
      );
      iceMesh.position.y = 1.0;
      iceMesh.visible = false;
      pivot.add(iceMesh);

      const webMesh = new THREE.Mesh(
        new THREE.SphereGeometry(0.75, 28, 20),
        new THREE.MeshBasicMaterial({ color: '#f8fafc', wireframe: true, transparent: true, opacity: 0.75 })
      );
      webMesh.position.y = 1.05;
      webMesh.visible = false;
      pivot.add(webMesh);

      const fireMesh = new THREE.Mesh(
        new THREE.TorusGeometry(0.62, 0.09, 8, 18),
        new THREE.MeshBasicMaterial({ color: '#f97316' })
      );
      fireMesh.rotation.x = Math.PI / 2;
      fireMesh.position.y = 0.85;
      fireMesh.visible = false;
      pivot.add(fireMesh);

      loadModelGLB('target_straw_dummy.glb').then((glb) => {
        fallback.visible = false;
        const box = new THREE.Box3().setFromObject(glb);
        const h = Math.max(0.4, box.max.y - box.min.y);
        glb.scale.setScalar(1.9 / h);
        const box2 = new THREE.Box3().setFromObject(glb);
        glb.position.y = -box2.min.y;
        pivot.add(glb);
      }).catch(() => {});

      this.dummies.push({
        id: `dummy-${idx + 1}`,
        type: 'dummy',
        pos: pivot.position,
        pivot,
        hp: 200,
        maxHp: 200,
        tiltX: 0,
        tiltZ: 0,
        velX: 0,
        velZ: 0,
        status: { freeze: 0, burn: 0, web: 0, burnTick: 0 },
        iceMesh,
        webMesh,
        fireMesh,
      });
    });
  }

  _spawnAIOpponents() {
    const specs = [
      { x: 18, z: -8,  isDrone: true,  name: 'Aero-Drone' },
      { x: -16, z: 6,  isDrone: true,  name: 'Sentry-Drone' },
      { x: 22, z: -32, isDrone: false, name: 'Cyber Rival' },
      { x: -18, z: -36,isDrone: false, name: 'Dojo Striker' },
    ];
    specs.forEach((s, idx) => {
      const root = new THREE.Group();
      root.position.set(s.x, s.isDrone ? 3.2 : 0, s.z);
      this.scene.add(root);

      const body = new THREE.Mesh(
        s.isDrone ? new THREE.OctahedronGeometry(0.75, 1) : new THREE.CapsuleGeometry(0.42, 1.0, 8, 14),
        new THREE.MeshStandardMaterial({
          color: s.isDrone ? '#38bdf8' : '#f43f5e',
          roughness: 0.3,
          metalness: 0.7,
          emissive: s.isDrone ? '#0284c7' : '#881337',
          emissiveIntensity: 0.35,
        })
      );
      body.position.y = s.isDrone ? 0 : 0.92;
      root.add(body);

      // Overhead Health Bar
      const hpBg = new THREE.Mesh(
        new THREE.PlaneGeometry(1.5, 0.16),
        new THREE.MeshBasicMaterial({ color: '#0f172a', side: THREE.DoubleSide })
      );
      hpBg.position.y = s.isDrone ? 1.25 : 2.25;
      root.add(hpBg);

      const hpFill = new THREE.Mesh(
        new THREE.PlaneGeometry(1.44, 0.11),
        new THREE.MeshBasicMaterial({ color: '#22c55e', side: THREE.DoubleSide })
      );
      hpFill.position.set(0, hpBg.position.y, 0.01);
      root.add(hpFill);

      this.opponents.push({
        id: `ai-${idx + 1}`,
        type: 'opponent',
        name: s.name,
        isDrone: s.isDrone,
        home: new THREE.Vector3(s.x, s.isDrone ? 3.2 : 0, s.z),
        pos: root.position,
        root,
        hpFill,
        hp: 160,
        maxHp: 160,
        respawnTimer: 0,
        fireCooldown: 1.5 + idx * 0.4,
        patrolPhase: idx * 1.57,
        status: { freeze: 0, burn: 0, web: 0, burnTick: 0 },
      });
    });
  }

  _spawnApexOverlordBoss(tier = 1) {
    this.bossTier = Math.max(1, tier);
    if (!this.bossRoot) {
      this.bossRoot = new THREE.Group();
      this.bossRoot.position.set(0, 0, -72);
      this.scene.add(this.bossRoot);

      const fallback = new THREE.Mesh(
        new THREE.CylinderGeometry(2.2, 2.8, 7.5, 28),
        new THREE.MeshStandardMaterial({ color: '#7e22ce', roughness: 0.25, metalness: 0.8 })
      );
      fallback.position.y = 3.75;
      this.bossRoot.add(fallback);

      loadModelGLB('boss_apex_overlord.glb').then((glb) => {
        fallback.visible = false;
        const box = new THREE.Box3().setFromObject(glb);
        const h = Math.max(1.0, box.max.y - box.min.y);
        glb.scale.setScalar(8.2 / h);
        const box2 = new THREE.Box3().setFromObject(glb);
        glb.position.y = -box2.min.y;
        this.bossRoot.add(glb);
      }).catch(() => {});
    }

    const maxHp = 1200 + (this.bossTier - 1) * 600;
    this.boss = {
      id: 'apex-overlord',
      name: `APEX OVERLORD · TIER ${this.bossTier}`,
      pos: this.bossRoot.position,
      root: this.bossRoot,
      hp: maxHp,
      maxHp,
      phase: 1,
      defeated: false,
      attackTimer: 2.4,
      status: { freeze: 0, burn: 0, web: 0, burnTick: 0 },
    };
    this.bossRoot.visible = true;
    this.bossRoot.position.set(0, 0, -72);
  }

  respawnBoss(nextTier = false) {
    const t = nextTier ? (this.bossTier || 1) + 1 : (this.bossTier || 1);
    this._spawnApexOverlordBoss(t);
    return this.boss;
  }

  _bindMouseControls() {
    this.canvas.addEventListener('contextmenu', (e) => {
      if (this.active) e.preventDefault();
    });

    this.canvas.addEventListener('mousedown', (e) => {
      if (!this.active) return;
      if (e.button === 2) {
        // Right-Click Hold: Fortnite-style Over-the-Shoulder Precision Aim (or Spider-Man Web-Swing when airborne!)
        this.isAiming = true;
        this.pointerDragging = true;
      } else if (e.button === 0) {
        this.pointerDragging = true;
        this.triggerPrimaryAttack();
      }
    });

    window.addEventListener('mouseup', (e) => {
      if (!this.active) return;
      if (e.button === 2) this.isAiming = false;
      this.pointerDragging = false;
    });

    window.addEventListener('mousemove', (e) => {
      if (!this.active) return;
      if (this.pointerDragging || this.isAiming || document.pointerLockElement === this.canvas) {
        this.camYaw -= e.movementX * 0.0042;
        this.camPitch = THREE.MathUtils.clamp(this.camPitch + e.movementY * 0.0034, -0.45, 1.15);
      }
    });
  }

  /** Hybrid Precision Targeting: Center reticle ray when Right-Click Aiming, or Smart Camera-Forward Soft Lock-On! */
  getTargetAimPoint() {
    const camForward = new THREE.Vector3(0, 0, -1).applyQuaternion(this.camera.quaternion).normalize();
    const origin = this.playerPos.clone().add(new THREE.Vector3(0, 1.35, 0));

    if (this.isAiming) {
      // Exact Fortnite-style center reticle ray intersection
      return origin.clone().addScaledVector(camForward, 36);
    }

    // Smart Camera-Forward Soft Lock-On (cone <= 30 deg, range <= 46m)
    const candidates = [
      ...this.dummies.map((d) => d.pos.clone().add(new THREE.Vector3(0, 1.1, 0))),
      ...this.opponents.filter((o) => o.hp > 0).map((o) => o.pos.clone().add(new THREE.Vector3(0, o.isDrone ? 0 : 1.0, 0))),
    ];
    if (this.boss && !this.boss.defeated) {
      candidates.push(this.boss.pos.clone().add(new THREE.Vector3(0, 3.6, 0)));
    }

    let bestPt = null;
    let bestScore = Infinity;
    for (const pt of candidates) {
      const to = pt.clone().sub(origin);
      const dist = to.length();
      if (dist > 48 || dist < 0.5) continue;
      const angle = camForward.angleTo(to.clone().normalize());
      if (angle < 0.55) {
        const score = dist + angle * 28;
        if (score < bestScore) {
          bestScore = score;
          bestPt = pt;
        }
      }
    }

    if (bestPt) return bestPt;
    const flatFwd = new THREE.Vector3(-Math.sin(this.camYaw), -Math.sin(this.camPitch) * 0.35, -Math.cos(this.camYaw)).normalize();
    return origin.clone().addScaledVector(flatFwd, 30);
  }

  _applyDamageToTarget(target, rawDamage, effect = null, knockDir = null) {
    const dmg = Math.max(1, Math.round(rawDamage));
    this.totalDamageDealt += dmg;

    // Floating Damage Number Sprite
    const color = effect === 'freeze' ? '#38bdf8' : effect === 'burn' ? '#f97316' : effect === 'web' ? '#f8fafc' : '#fbbf24';
    const sp = makeDamageSprite(`-${dmg}`, color);
    const yOff = target === this.boss ? 6.5 : 2.2;
    sp.position.copy(target.pos).add(new THREE.Vector3((Math.random() - 0.5) * 0.7, yOff, (Math.random() - 0.5) * 0.7));
    this.scene.add(sp);
    this.floatingNums.push({ sprite: sp, life: 0.95 });

    // Status Effects
    if (effect === 'freeze' && target.status) target.status.freeze = 3.5;
    if (effect === 'burn' && target.status) target.status.burn = 4.0;
    if (effect === 'web' && target.status) target.status.web = 3.5;

    if (target.type === 'dummy') {
      target.hp -= dmg;
      const dir = knockDir || new THREE.Vector3(0, 0, -1);
      target.velX += dir.z * 7.5;
      target.velZ -= dir.x * 7.5;
      // Golden Straw Particle Burst
      this._spawnBurstVFX(target.pos.clone().add(new THREE.Vector3(0, 1.1, 0)), '#f59e0b', 0.9);
      if (target.hp <= 0) {
        this.koCount += 1;
        target.hp = target.maxHp; // Auto-reset dummy!
      }
      return;
    }

    if (target.type === 'opponent') {
      if (target.hp <= 0) return;
      target.hp = Math.max(0, target.hp - dmg);
      const frac = target.hp / target.maxHp;
      target.hpFill.scale.x = Math.max(0.001, frac);
      target.hpFill.position.x = -(1 - frac) * 0.72;
      if (target.hp <= 0) {
        this.koCount += 1;
        target.respawnTimer = 6.0;
        target.root.visible = false;
      }
      return;
    }

    if (target === this.boss && !this.boss.defeated) {
      this.boss.hp = Math.max(0, this.boss.hp - dmg);
      const frac = this.boss.hp / this.boss.maxHp;
      this.boss.phase = frac < 0.34 ? 3 : frac < 0.67 ? 2 : 1;
      if (this.boss.hp <= 0) {
        this.boss.defeated = true;
        this.koCount += 1;
        this.boss.root.visible = false;
        this._spawnBurstVFX(this.boss.pos.clone().add(new THREE.Vector3(0, 3.5, 0)), '#a855f7', 5.5);
      }
    }
  }

  _spawnBurstVFX(pos, hexColor, radius = 2.2) {
    // Geometry is shared; the material is per-burst (it fades) and is disposed on removal.
    const mesh = new THREE.Mesh(
      SHARED_SPHERE_GEO,
      new THREE.MeshBasicMaterial({ color: hexColor, transparent: true, opacity: 0.82 })
    );
    mesh.position.copy(pos);
    this.scene.add(mesh);
    this.vfxList.push({ mesh, life: 0.36, maxLife: 0.36, targetScale: radius * 2.2 });
  }

  _spawnProjectile({ pos, dir, speed = 42, dmg = 32, color = '#22c55e', radius = 0.32, effect = null, homing = false, ricochet = 0 }) {
    const mesh = makeSharedSphere(radius, color);
    mesh.position.copy(pos);
    this.scene.add(mesh);
    this.projectiles.push({
      fromPlayer: true,
      mesh,
      pos: mesh.position,
      vel: dir.clone().normalize().multiplyScalar(speed),
      dmg,
      effect,
      homing,
      ricochet,
      life: 2.2,
    });
  }

  _damageRadiusAoE(center, radius, dmg, effect = null, vfxColor = '#fbbf24') {
    this._spawnBurstVFX(center, vfxColor, radius * 0.55);
    const hitCheck = (t, yCenter = 1.0) => {
      const p = t.pos.clone().add(new THREE.Vector3(0, yCenter, 0));
      if (p.distanceTo(center) <= radius) {
        const dir = p.sub(center).normalize();
        this._applyDamageToTarget(t, dmg, effect, dir);
      }
    };
    this.dummies.forEach((d) => hitCheck(d, 1.0));
    this.opponents.filter((o) => o.hp > 0).forEach((o) => hitCheck(o, o.isDrone ? 0 : 1.0));
    if (this.boss && !this.boss.defeated) hitCheck(this.boss, 3.2);
  }

  _fireInstantBeam(targetPt, dmg, colorHex, effect = null) {
    const start = this.playerPos.clone().add(new THREE.Vector3(0, this.heroId === 'superman' ? 1.65 : 1.35, 0));
    const delta = targetPt.clone().sub(start);
    const len = Math.max(1.5, delta.length());
    const mid = start.clone().addScaledVector(delta, 0.5);

    this.beamMesh.material.color.set(colorHex);
    this.beamMesh.scale.set(1, len, 1);
    this.beamMesh.position.copy(mid);
    this.beamMesh.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), delta.clone().normalize());
    this.beamMesh.visible = true;
    this.beamTimer = 0.22;

    this._damageRadiusAoE(targetPt, 3.4, dmg, effect, colorHex);
  }

  /** Left-Click / Primary Attack across all 8 Heroes & 20 Ben 10 Aliens */
  triggerPrimaryAttack() {
    if (this.cooldowns.lmb > 0) return false;
    this.cooldowns.lmb = 0.24;

    const aimPt = this.getTargetAimPoint();
    const origin = this.playerPos.clone().add(new THREE.Vector3(0, 1.32, 0));
    const dir = aimPt.clone().sub(origin).normalize();
    this.playerYaw = Math.atan2(dir.x, dir.z);

    if (this.heroId === 'ben10') {
      if (this.alienIndex < 0) {
        this._spawnProjectile({ pos: origin, dir, speed: 44, dmg: 24, color: '#22c55e' });
        return true;
      }
      const alien = BEN10_ALIENS[this.alienIndex];
      if (alien.beam) {
        this._fireInstantBeam(aimPt, alien.dmg, alien.color, alien.effect || null);
      } else if (alien.aoe) {
        this._damageRadiusAoE(this.playerPos.clone().addScaledVector(dir, 3.0), alien.aoe * 0.55, alien.dmg, alien.effect || null, alien.color);
      } else if (alien.lunge) {
        this.playerVel.addScaledVector(dir, 26);
        this._damageRadiusAoE(this.playerPos.clone().addScaledVector(dir, 3.2), 4.5, alien.dmg, alien.effect || null, alien.color);
      } else if (alien.grapple) {
        this.playerPos.addScaledVector(dir, Math.min(12, origin.distanceTo(aimPt) * 0.65));
        this._damageRadiusAoE(aimPt, 4.0, alien.dmg, 'web', alien.color);
      } else if (alien.spread) {
        for (const ang of [-0.16, 0, 0.16]) {
          const d = dir.clone().applyAxisAngle(new THREE.Vector3(0, 1, 0), ang);
          this._spawnProjectile({ pos: origin, dir: d, speed: 46, dmg: alien.dmg, color: alien.color, effect: alien.effect || null });
        }
      } else {
        this._spawnProjectile({
          pos: origin,
          dir,
          speed: 46,
          dmg: alien.dmg,
          color: alien.color,
          effect: alien.effect || null,
          ricochet: alien.ricochet ? 3 : 0,
        });
      }
      return true;
    }

    if (this.heroId === 'superman') {
      const mult = this.formIndex === 1 ? 1.45 : 1.0;
      this._fireInstantBeam(aimPt, 38 * mult, '#ef4444', 'burn');
    } else if (this.heroId === 'flash') {
      this._spawnProjectile({ pos: origin, dir, speed: 62, dmg: 34, color: '#facc15' });
    } else if (this.heroId === 'ironman') {
      const mult = this.formIndex === 1 ? 1.5 : 1.0;
      this._spawnProjectile({ pos: origin, dir, speed: 52, dmg: 34 * mult, color: '#38bdf8' });
    } else if (this.heroId === 'spiderman') {
      const mult = this.formIndex === 1 ? 1.3 : 1.0;
      this._spawnProjectile({ pos: origin, dir, speed: 50, dmg: 28 * mult, color: '#f8fafc', effect: 'web' });
    } else if (this.heroId === 'luffy') {
      const mult = 1 + this.formIndex * 0.28;
      const fx = this.formIndex >= 1 ? 'burn' : null;
      this._fireInstantBeam(aimPt, 36 * mult, this.formIndex === 3 ? '#f8fafc' : '#fb7185', fx);
    } else if (this.heroId === 'zoro') {
      const mult = this.formIndex === 1 ? 1.45 : 1.0;
      const col = this.formIndex === 1 ? '#10b981' : '#34d399';
      for (const ang of [-0.14, 0, 0.14]) {
        const d = dir.clone().applyAxisAngle(new THREE.Vector3(0, 1, 0), ang);
        this._spawnProjectile({ pos: origin, dir: d, speed: 44, dmg: 26 * mult, color: col });
      }
    } else if (this.heroId === 'sanji') {
      // STRICT HANDS-IN-POCKETS BLAZING LEG KICK COMBO!
      this.handsInPockets = true;
      this.kickAnimTimer = 0.28;
      const col = this.formIndex === 1 ? '#38bdf8' : '#f97316';
      this.sanjiKickArc.material.color.set(col);
      this.playerVel.addScaledVector(dir, 14);
      this._damageRadiusAoE(this.playerPos.clone().addScaledVector(dir, 2.8), 4.4, this.formIndex === 1 ? 48 : 36, 'burn', col);
    }
    return true;
  }

  /** E Key — Signature Secondary Skill */
  triggerSecondarySkill() {
    if (this.cooldowns.e > 0) return false;
    this.cooldowns.e = 0.75;
    const aimPt = this.getTargetAimPoint();
    const origin = this.playerPos.clone().add(new THREE.Vector3(0, 1.35, 0));
    const dir = aimPt.clone().sub(origin).normalize();

    if (this.heroId === 'ben10') {
      return this.triggerPrimaryAttack();
    }
    if (this.heroId === 'superman') {
      // Arctic Freeze Breath Cone!
      this._damageRadiusAoE(this.playerPos.clone().addScaledVector(dir, 5.0), 6.5, 34, 'freeze', '#38bdf8');
    } else if (this.heroId === 'flash') {
      // Supersonic Tornado Vortex!
      this._damageRadiusAoE(this.playerPos.clone().addScaledVector(dir, 4.0), 7.5, 42, null, '#f97316');
    } else if (this.heroId === 'ironman') {
      // 4 Homing Micro-Missiles!
      for (let i = 0; i < 4; i++) {
        const spreadDir = dir.clone().applyAxisAngle(new THREE.Vector3(0, 1, 0), (i - 1.5) * 0.22);
        this._spawnProjectile({ pos: origin, dir: spreadDir, speed: 38, dmg: 26, color: '#fb923c', homing: true });
      }
    } else if (this.heroId === 'spiderman') {
      // Web-Strike Zip Dash directly to target!
      this.playerPos.lerp(aimPt, 0.72);
      this._damageRadiusAoE(this.playerPos.clone(), 4.2, 42, 'web', '#f8fafc');
    } else if (this.heroId === 'luffy') {
      // Gum-Gum Gatling Multi-Fist Volley
      for (let i = -2; i <= 2; i++) {
        const d = dir.clone().applyAxisAngle(new THREE.Vector3(0, 1, 0), i * 0.09);
        this._spawnProjectile({ pos: origin, dir: d, speed: 50, dmg: 22 * (1 + this.formIndex * 0.2), color: '#fb7185' });
      }
    } else if (this.heroId === 'zoro') {
      // Tatsumaki Dragon Twister Cyclone
      this._damageRadiusAoE(this.playerPos.clone(), 7.0, this.formIndex === 1 ? 56 : 42, null, '#10b981');
    } else if (this.heroId === 'sanji') {
      // Spectre Aerial Multi-Kick (Hands Strictly in Pockets!)
      this.handsInPockets = true;
      this.kickAnimTimer = 0.35;
      this._damageRadiusAoE(this.playerPos.clone().addScaledVector(dir, 3.6), 5.6, 46, 'burn', '#38bdf8');
    }
    return true;
  }

  /** R Key — Signature Ultimate Move */
  triggerUltimateSkill() {
    if (this.cooldowns.r > 0) return false;
    this.cooldowns.r = 1.6;
    const aimPt = this.getTargetAimPoint();

    if (this.heroId === 'ben10') {
      const col = this.alienIndex >= 0 ? BEN10_ALIENS[this.alienIndex].color : '#22c55e';
      const baseDmg = this.alienIndex >= 0 ? BEN10_ALIENS[this.alienIndex].dmg * 1.8 : 65;
      this._fireInstantBeam(aimPt, baseDmg, col, this.alienIndex >= 0 ? BEN10_ALIENS[this.alienIndex].effect : null);
      return true;
    }
    if (this.heroId === 'superman') {
      // Orbital Meteor Ground-Slam!
      this.playerPos.x = aimPt.x;
      this.playerPos.z = aimPt.z;
      this.playerPos.y = 0;
      this.isFlying = false;
      this._damageRadiusAoE(this.playerPos.clone(), 11.0, this.formIndex === 1 ? 115 : 85, 'burn', '#f59e0b');
    } else if (this.heroId === 'flash') {
      // 4-Second Speed-Force Time-Slow Perception!
      this.timeSlowTimer = 4.0;
      this._spawnBurstVFX(this.playerPos.clone().add(new THREE.Vector3(0, 1, 0)), '#facc15', 7.0);
    } else if (this.heroId === 'ironman') {
      // Unibeam Chest Cannon!
      this._fireInstantBeam(aimPt, this.formIndex === 1 ? 110 : 84, '#38bdf8', 'burn');
    } else if (this.heroId === 'spiderman') {
      // Radial Web-Bomb!
      this._damageRadiusAoE(aimPt, 10.5, 68, 'web', '#f8fafc');
    } else if (this.heroId === 'luffy') {
      // Giant Elephant Gun / Bajrang Kong Gun!
      this._damageRadiusAoE(aimPt, 12.0, 75 + this.formIndex * 22, 'burn', this.formIndex === 3 ? '#f8fafc' : '#e11d48');
    } else if (this.heroId === 'zoro') {
      // 1080 Pound Phoenix Flying Air-Slashes!
      const origin = this.playerPos.clone().add(new THREE.Vector3(0, 1.4, 0));
      const dir = aimPt.clone().sub(origin).normalize();
      this._spawnProjectile({ pos: origin, dir, speed: 54, dmg: this.formIndex === 1 ? 105 : 80, color: '#10b981', radius: 0.95 });
    } else if (this.heroId === 'sanji') {
      // Hell Memories / Ifrit Boeuf Burst (Hands Strictly in Pockets!)
      this.handsInPockets = true;
      this.kickAnimTimer = 0.45;
      this.playerPos.lerp(aimPt, 0.8);
      this._damageRadiusAoE(this.playerPos.clone(), 9.5, 96, 'burn', '#38bdf8');
    }
    return true;
  }

  /** Spacebar Press Handler: Double-Tap 6-DOF Flight, Sanji Geppo Sky-Walk, Spider-Man Pendulum Swing, or Jump! */
  handleJumpTap(nowMs = performance.now()) {
    const dtTap = nowMs - this.lastSpaceTapMs;
    this.lastSpaceTapMs = nowMs;

    // Double-Tap Space toggles 6-DOF Flight for Superman, Iron Man, Luffy Gear 4/5, and Flying Ben 10 Aliens!
    if (dtTap < 340 && this.canCurrentlyFly()) {
      this.isFlying = !this.isFlying;
      if (this.isFlying) {
        this.playerPos.y = Math.max(this.playerPos.y + 1.2, 2.5);
        this.playerVel.y = 6.0;
        this._spawnBurstVFX(this.playerPos.clone(), '#38bdf8', 2.2);
      }
      return;
    }

    // Sanji Multi-Jump Sky Walk / Geppo (kicks off air shockwave rings indefinitely!)
    if (this.heroId === 'sanji') {
      this.handsInPockets = true;
      this.kickAnimTimer = 0.24;
      this.playerVel.y = 13.5;
      this.isGrounded = false;
      this._spawnBurstVFX(this.playerPos.clone(), '#e0f2fe', 1.4);
      return;
    }

    // Spider-Man Mid-Air Pendulum Web-Swing Latch!
    if (this.heroId === 'spiderman' && !this.isGrounded) {
      this._latchNearestWebAnchor();
      return;
    }

    if (this.isGrounded || this.isWallCrawling || this.isWallRunning) {
      const jumpImpulse = this.heroId === 'luffy' ? 16.5 : this.heroId === 'spiderman' ? 15.5 : 12.5;
      this.playerVel.y = jumpImpulse;
      this.isGrounded = false;
    }
  }

  _latchNearestWebAnchor() {
    let best = null;
    let bestD = 52;
    for (const a of this.webAnchors) {
      if (a.y <= this.playerPos.y + 2.5) continue;
      const d = a.distanceTo(this.playerPos);
      if (d < bestD) { bestD = d; best = a; }
    }
    if (best) {
      this.isSwinging = true;
      this.swingAnchor.copy(best);
      this.swingLength = THREE.MathUtils.clamp(bestD, 7.5, 26);
    }
  }

  getHeroStatus() {
    const heroSpec = HERO_ROSTER.find((h) => h.id === this.heroId);
    const activeAlien = this.heroId === 'ben10' && this.alienIndex >= 0 ? BEN10_ALIENS[this.alienIndex] : null;
    const dialAlien = BEN10_ALIENS[this.dialSelectedIndex];
    return {
      heroId: this.heroId,
      heroName: heroSpec ? heroSpec.name : this.heroId,
      formLabel: this.getActiveFormLabel(),
      handsInPockets: this.handsInPockets,
      isFlying: this.isFlying,
      isSwinging: this.isSwinging,
      isWallRunning: this.isWallRunning,
      isWallCrawling: this.isWallCrawling,
      isIntangible: this.isCurrentlyIntangible(),
      isAiming: this.isAiming,
      machTier: this.machTier,
      timeSlowActive: this.timeSlowTimer > 0,
      timeSlowRemaining: Number(this.timeSlowTimer.toFixed(1)),
      worldTimeScale: this.worldTimeScale,
      omnitrixBank: this.omnitrixBank,
      alienIndex: this.alienIndex,
      activeAlien,
      dialSelectedIndex: this.dialSelectedIndex,
      dialAlien,
      moves: activeAlien
        ? { lmb: activeAlien.move, e: activeAlien.move, r: `Ultimate ${activeAlien.name} Burst` }
        : heroSpec?.moves || {},
      totalDamageDealt: this.totalDamageDealt,
      koCount: this.koCount,
      boss: this.boss
        ? {
            name: this.boss.name,
            hp: this.boss.hp,
            maxHp: this.boss.maxHp,
            phase: this.boss.phase,
            defeated: this.boss.defeated,
            tier: this.bossTier,
          }
        : null,
    };
  }

  step(dt, input = {}) {
    const clampedDt = Math.min(dt, 0.05);
    this.cooldowns.lmb = Math.max(0, this.cooldowns.lmb - clampedDt);
    this.cooldowns.e = Math.max(0, this.cooldowns.e - clampedDt);
    this.cooldowns.r = Math.max(0, this.cooldowns.r - clampedDt);

    // Flash 4-second Speed-Force Time-Slow Perception (Player stays 1.0x; World slows to 0.20x!)
    if (this.timeSlowTimer > 0) {
      this.timeSlowTimer = Math.max(0, this.timeSlowTimer - clampedDt);
      this.worldTimeScale = 0.20;
    } else {
      this.worldTimeScale = 1.0;
    }
    const worldDt = clampedDt * this.worldTimeScale;

    // Swampfire Passive HP Regeneration
    if (this.heroId === 'ben10' && this.alienIndex === 17) {
      this.playerHp = Math.min(this.maxPlayerHp, this.playerHp + clampedDt * 8);
    }

    // === PLAYER LOCOMOTION, 6-DOF FLIGHT, PENDULUM WEB-SWING & WALL-RUN / WALL-CRAWL ===
    const fwdX = -Math.sin(this.camYaw);
    const fwdZ = -Math.cos(this.camYaw);
    const rightX = Math.cos(this.camYaw);
    const rightZ = -Math.sin(this.camYaw);

    const moveF = (input.forward || 0) - (input.backward || 0);
    const moveR = (input.right || 0) - (input.left || 0);
    const wish = new THREE.Vector3(fwdX * moveF + rightX * moveR, 0, fwdZ * moveF + rightZ * moveR);
    const hasMove = wish.lengthSq() > 0.001;
    if (hasMove) wish.normalize();

    let baseSpeed = 13.5;
    if (this.heroId === 'flash') {
      baseSpeed = input.sprint ? 42.0 : 22.0;
      this.machTier = hasMove ? (input.sprint ? 3 : 1) : 0;
    } else {
      this.machTier = 0;
      if (this.heroId === 'ben10' && this.alienIndex >= 0) {
        baseSpeed *= BEN10_ALIENS[this.alienIndex].speedMult || 1.0;
      }
      if (this.heroId === 'luffy' && this.formIndex >= 1) baseSpeed *= 1.32;
      if (this.heroId === 'sanji' && this.formIndex === 2) baseSpeed *= 1.28;
      if (input.sprint) baseSpeed *= 1.55;
    }

    // Spider-Man Web-Zip / Luffy Gum-Gum Rocket / Zoro Samurai Dash on Sprint Tap
    if (input.dashTap) {
      const aimPt = this.getTargetAimPoint();
      const zipDir = aimPt.clone().sub(this.playerPos).normalize();
      if (this.heroId === 'spiderman' || this.heroId === 'luffy') {
        this.playerVel.copy(zipDir.multiplyScalar(32));
        this.isGrounded = false;
      } else if (this.heroId === 'zoro') {
        this.playerPos.addScaledVector(hasMove ? wish : new THREE.Vector3(fwdX, 0, fwdZ), 7.5);
      }
    }

    if (this.isFlying && this.canCurrentlyFly()) {
      const flySpeed = this.heroId === 'superman' ? (input.sprint ? 52 : 30) : (input.sprint ? 38 : 24);
      const camDir = new THREE.Vector3(fwdX, -Math.sin(this.camPitch) * 0.85, fwdZ).normalize();
      const flyWish = new THREE.Vector3()
        .addScaledVector(camDir, moveF)
        .addScaledVector(new THREE.Vector3(rightX, 0, rightZ), moveR);
      if (input.jumpHeld) flyWish.y += 0.85;
      if (flyWish.lengthSq() > 0.001) flyWish.normalize();
      this.playerVel.lerp(flyWish.multiplyScalar(flySpeed), Math.min(1, clampedDt * 8));
      this.playerPos.addScaledVector(this.playerVel, clampedDt);
      if (this.heroId === 'superman' && this.playerVel.length() > 38 && Math.random() < 0.16) {
        // Supersonic Mach Boom Ring!
        this._spawnBurstVFX(this.playerPos.clone(), '#e0f2fe', 1.9);
      }
      if (this.playerPos.y <= 0.05 && !input.jumpHeld && moveF <= 0) {
        this.playerPos.y = 0;
        this.isFlying = false;
        this.isGrounded = true;
      }
    } else if (this.heroId === 'spiderman' && this.isSwinging && input.jumpHeld) {
      // === TRUE CIRCULAR PENDULUM WEB-SWINGING ===
      this.playerVel.y -= 26.0 * clampedDt;
      if (hasMove) this.playerVel.addScaledVector(wish, 18.0 * clampedDt);
      this.playerPos.addScaledVector(this.playerVel, clampedDt);

      const ropeVec = this.playerPos.clone().sub(this.swingAnchor);
      const dist = ropeVec.length();
      if (dist > this.swingLength) {
        const rHat = ropeVec.normalize();
        this.playerPos.copy(this.swingAnchor).addScaledVector(rHat, this.swingLength);
        const radialSpeed = this.playerVel.dot(rHat);
        if (radialSpeed > 0) {
          this.playerVel.addScaledVector(rHat, -radialSpeed);
        }
      }
      this.webLine.geometry.setFromPoints([
        this.playerPos.clone().add(_tv1.set(0, 1.45, 0)),
        this.swingAnchor,
      ]);
      this.webLine.visible = true;
      if (this.playerPos.y <= 0.1) {
        this.playerPos.y = 0;
        this.isSwinging = false;
        this.webLine.visible = false;
        this.isGrounded = true;
      }
    } else {
      if (this.isSwinging && !input.jumpHeld) {
        // Launching off peak of pendulum swing!
        this.isSwinging = false;
        this.webLine.visible = false;
        this.playerVel.multiplyScalar(1.14);
        this.playerVel.y = Math.max(this.playerVel.y, 7.5);
      }

      this.playerVel.x = THREE.MathUtils.lerp(this.playerVel.x, wish.x * baseSpeed, Math.min(1, clampedDt * 11));
      this.playerVel.z = THREE.MathUtils.lerp(this.playerVel.z, wish.z * baseSpeed, Math.min(1, clampedDt * 11));
      this.playerVel.y -= 28.0 * clampedDt;
      this.playerPos.addScaledVector(this.playerVel, clampedDt);
    }

    // === SKYSCRAPER COLLISION, INTANGIBILITY PHASE, FLASH WALL-RUN & SPIDER-MAN WALL-CRAWL ===
    this.isWallRunning = false;
    this.isWallCrawling = false;
    const intangible = this.isCurrentlyIntangible();

    if (!intangible) {
      const r = 0.65;
      for (const b of this.buildings) {
        if (
          this.playerPos.y < b.height &&
          this.playerPos.x > b.minX - r &&
          this.playerPos.x < b.maxX + r &&
          this.playerPos.z > b.minZ - r &&
          this.playerPos.z < b.maxZ + r
        ) {
          // Check landing on rooftop
          if (this.playerPos.y >= b.height - 1.1 && this.playerVel.y <= 0) {
            this.playerPos.y = b.height;
            this.playerVel.y = 0;
            this.isGrounded = true;
            continue;
          }

          // Push out nearest building face
          const dxMin = Math.abs(this.playerPos.x - (b.minX - r));
          const dxMax = Math.abs(this.playerPos.x - (b.maxX + r));
          const dzMin = Math.abs(this.playerPos.z - (b.minZ - r));
          const dzMax = Math.abs(this.playerPos.z - (b.maxZ + r));
          const m = Math.min(dxMin, dxMax, dzMin, dzMax);
          if (m === dxMin) this.playerPos.x = b.minX - r;
          else if (m === dxMax) this.playerPos.x = b.maxX + r;
          else if (m === dzMin) this.playerPos.z = b.minZ - r;
          else this.playerPos.z = b.maxZ + r;

          // The Flash Vertical Skyscraper Wall-Running!
          if (this.heroId === 'flash' && hasMove && input.sprint) {
            this.isWallRunning = true;
            this.playerVel.y = 24.0;
          }
          // Spider-Man Automatic Vertical Wall-Crawling!
          if (this.heroId === 'spiderman' && hasMove) {
            this.isWallCrawling = true;
            this.playerVel.y = moveF >= 0 ? 11.5 : -7.0;
          }
        }
      }
    }

    if (this.playerPos.y <= 0) {
      this.playerPos.y = 0;
      if (this.playerVel.y < 0) this.playerVel.y = 0;
      this.isGrounded = true;
    }

    if (hasMove && !this.isAiming) {
      this.playerYaw = Math.atan2(wish.x, wish.z);
    } else if (this.isAiming) {
      this.playerYaw = this.camYaw + Math.PI;
    }

    // === AVATAR VISUALS, MORPH PULSE, CAPE PHYSICS & SANJI KICK ARC ===
    this.playerRoot.position.copy(this.playerPos);
    this.playerRoot.rotation.y = this.playerYaw;

    if (this.morphTimer > 0) {
      this.morphTimer = Math.max(0, this.morphTimer - clampedDt);
      const t = this.morphTimer / this.morphDuration;
      this.morphSphere.material.opacity = Math.sin(t * Math.PI) * 0.68;
      this.morphSphere.scale.setScalar(0.75 + (1 - t) * 1.35);
      this.auraRing.material.opacity = t * 0.85;
      this.auraRing.scale.setScalar(0.8 + (1 - t) * 1.6);
      const pop = 1.0 + Math.sin(t * Math.PI) * 0.14;
      this.modelSlot.scale.setScalar(pop);
    } else {
      this.morphSphere.material.opacity = 0;
      this.auraRing.material.opacity = 0;
      this.modelSlot.scale.setScalar(1.0);
    }

    if (this.capeMesh.visible) {
      const spd = this.playerVel.length();
      const now = performance.now() * 0.001;
      this.capeMesh.rotation.x = -(0.12 + Math.min(1.15, spd * 0.034) + Math.sin(now * 2.2) * 0.04); // negative = hem swings out behind
      // Cloth ripple: stronger toward the hem and when moving fast.
      const pos = this.capeMesh.geometry.attributes.position;
      const base = this._capeBase;
      const amp = 0.035 + Math.min(0.09, spd * 0.004);
      for (let i = 0; i < pos.count; i++) {
        const bx = base[i * 3], by = base[i * 3 + 1], bz = base[i * 3 + 2];
        const t = -by / 1.35;
        pos.setZ(i, bz + Math.sin(now * 7.5 + t * 5.5 + bx * 4.0) * amp * t * t);
      }
      pos.needsUpdate = true;
      this.capeMesh.geometry.computeVertexNormals();
    }

    if (this.kickAnimTimer > 0) {
      this.kickAnimTimer = Math.max(0, this.kickAnimTimer - clampedDt);
      this.sanjiKickArc.material.opacity = (this.kickAnimTimer / 0.35) * 0.85;
      this.sanjiKickArc.rotation.y += clampedDt * 16;
    } else {
      this.sanjiKickArc.material.opacity = 0;
    }

    if (this.beamTimer > 0) {
      this.beamTimer = Math.max(0, this.beamTimer - clampedDt);
      if (this.beamTimer <= 0) this.beamMesh.visible = false;
    }

    // === STEP STRAW TRAINING DUMMIES (Damped Harmonic Spring Wobble + Status Effects) ===
    for (const d of this.dummies) {
      this._tickStatus(d, worldDt);
      if (d.status.freeze <= 0) {
        const k = 38.0;
        const c = 5.6;
        d.velX += (-k * d.tiltX - c * d.velX) * worldDt;
        d.velZ += (-k * d.tiltZ - c * d.velZ) * worldDt;
        d.tiltX = THREE.MathUtils.clamp(d.tiltX + d.velX * worldDt, -0.75, 0.75);
        d.tiltZ = THREE.MathUtils.clamp(d.tiltZ + d.velZ * worldDt, -0.75, 0.75);
        d.pivot.rotation.x = d.tiltX;
        d.pivot.rotation.z = d.tiltZ;
      }
      d.iceMesh.visible = d.status.freeze > 0;
      d.webMesh.visible = d.status.web > 0;
      d.fireMesh.visible = d.status.burn > 0;
    }

    // === STEP ROAMING AI OPPONENTS ===
    for (const o of this.opponents) {
      if (o.hp <= 0) {
        o.respawnTimer -= worldDt;
        if (o.respawnTimer <= 0) {
          o.hp = o.maxHp;
          o.hpFill.scale.x = 1;
          o.hpFill.position.x = 0;
          o.pos.copy(o.home);
          o.root.visible = true;
        }
        continue;
      }
      this._tickStatus(o, worldDt);
      o.hpFill.parent.lookAt(this.camera.position);
      if (o.status.freeze > 0 || o.status.web > 0) continue;

      o.patrolPhase += worldDt * 1.1;
      const toPlayer = this.playerPos.clone().sub(o.pos);
      const dist = toPlayer.length();
      if (dist < 28 && dist > 4.5) {
        toPlayer.y = 0;
        toPlayer.normalize();
        o.pos.addScaledVector(toPlayer, (o.isDrone ? 5.5 : 4.6) * worldDt);
      } else {
        o.pos.x = o.home.x + Math.cos(o.patrolPhase) * 4.5;
        o.pos.z = o.home.z + Math.sin(o.patrolPhase) * 4.5;
      }

      o.fireCooldown -= worldDt;
      if (o.fireCooldown <= 0 && dist < 30) {
        o.fireCooldown = 2.4;
        const pOrigin = o.pos.clone().add(_tv1.set(0, o.isDrone ? 0 : 1.1, 0));
        const pDir = this.playerPos.clone().add(_tv1.set(0, 1.0, 0)).sub(pOrigin).normalize();
        const mesh = makeSharedSphere(0.24, '#f43f5e');
        mesh.position.copy(pOrigin);
        this.scene.add(mesh);
        this.projectiles.push({ fromPlayer: false, mesh, pos: mesh.position, vel: pDir.multiplyScalar(18), dmg: 6, life: 2.5 });
      }
    }

    // === STEP COLOSSAL BOSS "APEX OVERLORD" ===
    if (this.boss && !this.boss.defeated) {
      this._tickStatus(this.boss, worldDt);
      if (this.boss.status.freeze <= 0) {
        const lookAng = Math.atan2(this.playerPos.x - this.boss.pos.x, this.playerPos.z - this.boss.pos.z);
        this.boss.root.rotation.y = lookAng;
        this.boss.attackTimer -= worldDt * (0.85 + this.boss.phase * 0.25);
        if (this.boss.attackTimer <= 0 && this.playerPos.distanceTo(this.boss.pos) < 55) {
          this.boss.attackTimer = 2.5;
          const bOrigin = this.boss.pos.clone().add(_tv1.set(0, 4.2, 0));
          const count = this.boss.phase + 1;
          for (let i = 0; i < count; i++) {
            const pDir = this.playerPos.clone().add(_tv1.set(0, 1.0, 0)).sub(bOrigin).normalize();
            pDir.applyAxisAngle(new THREE.Vector3(0, 1, 0), (i - (count - 1) * 0.5) * 0.18);
            const mesh = makeSharedSphere(0.42, '#c084fc');
            mesh.position.copy(bOrigin);
            this.scene.add(mesh);
            this.projectiles.push({ fromPlayer: false, mesh, pos: mesh.position, vel: pDir.multiplyScalar(22), dmg: 10, life: 2.8 });
          }
        }
      }
    }

    // === STEP PROJECTILES & VFX ===
    for (let i = this.projectiles.length - 1; i >= 0; i--) {
      const p = this.projectiles[i];
      const stepDt = p.fromPlayer ? clampedDt : worldDt;
      p.life -= stepDt;

      if (p.homing && p.fromPlayer) {
        const aim = this.getTargetAimPoint();
        const desired = aim.sub(p.pos).normalize().multiplyScalar(p.vel.length());
        p.vel.lerp(desired, Math.min(1, stepDt * 6));
      }
      p.pos.addScaledVector(p.vel, stepDt);

      let remove = p.life <= 0;
      if (p.fromPlayer && !remove) {
        const hitTarget = this._findProjectileHit(p.pos);
        if (hitTarget) {
          this._applyDamageToTarget(hitTarget, p.dmg, p.effect, p.vel.clone().normalize());
          if (p.ricochet > 0) {
            p.ricochet -= 1;
            p.vel.negate().applyAxisAngle(new THREE.Vector3(0, 1, 0), 0.7);
          } else {
            remove = true;
          }
        }
      } else if (!p.fromPlayer && !remove) {
        if (!intangible && p.pos.distanceTo(this.playerPos.clone().add(_tv1.set(0, 1.0, 0))) < 1.15) {
          this.playerHp = Math.max(15, this.playerHp - p.dmg);
          remove = true;
        }
      }

      if (remove) {
        this.scene.remove(p.mesh);
        this.projectiles.splice(i, 1);
      }
    }

    for (let i = this.vfxList.length - 1; i >= 0; i--) {
      const v = this.vfxList[i];
      v.life -= clampedDt;
      const prog = 1 - Math.max(0, v.life / v.maxLife);
      v.mesh.scale.setScalar(0.45 * (0.5 + prog * v.targetScale));
      v.mesh.material.opacity = (1 - prog) * 0.75;
      if (v.life <= 0) {
        this.scene.remove(v.mesh);
        v.mesh.material.dispose();
        this.vfxList.splice(i, 1);
      }
    }

    for (let i = this.floatingNums.length - 1; i >= 0; i--) {
      const f = this.floatingNums[i];
      f.life -= clampedDt;
      f.sprite.position.y += clampedDt * 1.8;
      f.sprite.material.opacity = Math.max(0, f.life / 0.95);
      if (f.life <= 0) {
        this.scene.remove(f.sprite);
        f.sprite.material.map?.dispose();
        f.sprite.material.dispose();
        this.floatingNums.splice(i, 1);
      }
    }

    // === CAMERA UPDATE (Over-the-Shoulder Fortnite Zoom Aim + Smooth 3rd-Person Chase + Morph FOV Pulse) ===
    const targetFov = this.isAiming ? 42 : this.morphTimer > 0 ? 63 : (this.machTier >= 3 ? 68 : 58);
    if (Math.abs(this.camera.fov - targetFov) > 0.1) {
      this.camera.fov = THREE.MathUtils.lerp(this.camera.fov, targetFov, Math.min(1, clampedDt * 10));
      this.camera.updateProjectionMatrix();
    }

    const scaleMult = this.heroId === 'ben10' && this.alienIndex === 16 ? 2.3 : 1.0; // Way Big camera pull-back
    const camDist = (this.isAiming ? 3.8 : 7.8) * scaleMult;
    const shoulderRight = this.isAiming ? 0.95 : 0.35;
    const focus = this.playerPos.clone().add(_tv1.set(0, 1.55 * scaleMult, 0));
    const camOffset = new THREE.Vector3(
      Math.sin(this.camYaw) * Math.cos(this.camPitch) * camDist + rightX * shoulderRight,
      Math.sin(this.camPitch) * camDist + 0.65,
      Math.cos(this.camYaw) * Math.cos(this.camPitch) * camDist + rightZ * shoulderRight
    );
    const desiredCam = focus.clone().add(camOffset);
    desiredCam.y = Math.max(0.6, desiredCam.y);
    this.camera.position.lerp(desiredCam, Math.min(1, clampedDt * 16));
    const lookTarget = focus.clone().add(new THREE.Vector3(rightX * shoulderRight * 0.7, 0.15, rightZ * shoulderRight * 0.7));
    this.camera.lookAt(lookTarget);

    this.renderer.render(this.scene, this.camera);
  }

  _tickStatus(entity, dt) {
    if (!entity.status) return;
    if (entity.status.freeze > 0) entity.status.freeze = Math.max(0, entity.status.freeze - dt);
    if (entity.status.web > 0) entity.status.web = Math.max(0, entity.status.web - dt);
    if (entity.status.burn > 0) {
      entity.status.burn = Math.max(0, entity.status.burn - dt);
      entity.status.burnTick += dt;
      if (entity.status.burnTick >= 0.75) {
        entity.status.burnTick = 0;
        this._applyDamageToTarget(entity, 9, null);
      }
    }
  }

  _findProjectileHit(pos) {
    for (const d of this.dummies) {
      if (pos.distanceTo(d.pos.clone().add(_tv1.set(0, 1.05, 0))) < 1.35) return d;
    }
    for (const o of this.opponents) {
      if (o.hp > 0 && pos.distanceTo(o.pos.clone().add(_tv1.set(0, o.isDrone ? 0 : 1.0, 0))) < 1.45) return o;
    }
    if (this.boss && !this.boss.defeated) {
      if (pos.distanceTo(this.boss.pos.clone().add(_tv1.set(0, 3.6, 0))) < 4.2) return this.boss;
    }
    return null;
  }

  resize(w, h) {
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
  }
}
