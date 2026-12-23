import * as THREE from 'three';
import { smoothBox, sculptBox } from './smoothGeometry.js';
import { CAR_MODELS, JET_MODELS, CAR_LAYOUT, buildModelKits, buildBoatKit } from './vehicleModels.js';
import { TransformSwarm } from './transformSwarm.js';
import { buildBoat, BOAT_VARIANTS, BOAT_LABELS } from './boatBodies.js';
import { buildFighterKit, buildAirlinerBody, buildHelicopterBody, buildDeltaBody } from './aircraftBodies.js';
import { applyMechaGlb, setMechaLook, enhancePaint } from './vehicleGlb.js';
import { buildPickupBody, buildSemiBody, buildHyperBody, buildGtBody } from './vehicleBodies.js';
import { WorldLife } from './worldLife.js';
import { Overdrive } from './overdrive.js';
import { WORLD } from './worldPhysics.js';
import { buildCarBody, LOFT_HIDDEN_PARTS } from './carBody.js';
import { TestFacility, FACILITY_HALF_SIZE, DISTRICT_SPAWNS } from './testFacility.js';
import { VehiclePhysics, DEFAULT_CUSTOMS, CUSTOMS_PRESETS } from './vehiclePhysics.js';
import { FlightPhysics } from './flightPhysics.js';
import { MechaPhysics } from './mechaPhysics.js';
import { SteeringSystem } from './steeringSystem.js';
import { DetachablePartsSystem } from './partReassembly.js';
import { WeaponsSystem } from './weaponsSystem.js';
import { OmegaTitanBoss } from './bossArena.js';
import { loadModelGLB } from './glbLoader.js';

export { DEFAULT_CUSTOMS, CUSTOMS_PRESETS, DISTRICT_SPAWNS };
export const VEHICLE_FORMS = ['car', 'jet', 'mecha'];

function createCarbonWeaveTexture() {
  const c = document.createElement('canvas');
  c.width = 64;
  c.height = 64;
  const ctx = c.getContext('2d');
  ctx.fillStyle = '#111317';
  ctx.fillRect(0, 0, 64, 64);
  for (let y = 0; y < 64; y += 8) {
    for (let x = 0; x < 64; x += 8) {
      const alt = ((x + y) / 8) % 2 === 0;
      ctx.fillStyle = alt ? '#232730' : '#151820';
      ctx.fillRect(x, y, 7, 7);
      ctx.fillStyle = alt ? 'rgba(255,255,255,0.08)' : 'rgba(0,0,0,0.22)';
      ctx.fillRect(x, y, 7, 2);
    }
  }
  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(16, 16);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export const WHEEL_CENTER = new THREE.Vector3(0, 0.42, -0.34);
export const WHEEL_TILT_X = -0.34;
export const WHEEL_RADIUS = 0.195;

export const DRIVING_WORKSPACE_BOUNDS = {
  minX: -0.48,
  maxX: 0.60, // Extended right so open right hand easily reaches all 3D cockpit console buttons (P/R/N/D & FLIP)!
  minY: 0.12,
  maxY: 0.82,
  minZ: -0.60,
  maxZ: 0.04,
};

const PHYS_DT = 1 / 120;
const VIEW_MODES = ['cockpit', 'wide', 'chase'];

function createButtonLabelTexture(text, bgHex, fgHex = '#f8fafc') {
  const c = document.createElement('canvas');
  c.width = 128;
  c.height = 64;
  const ctx = c.getContext('2d');
  ctx.fillStyle = bgHex;
  ctx.fillRect(0, 0, 128, 64);
  ctx.strokeStyle = 'rgba(255,255,255,0.4)';
  ctx.lineWidth = 4;
  ctx.strokeRect(3, 3, 122, 58);
  ctx.fillStyle = fgHex;
  ctx.font = '800 28px "SF Mono", Menlo, monospace';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(text, 64, 34);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/**
 * Expanded 1400m × 1400m Rigid-Body Proving Grounds Driving Simulator (Zero Destruction, Zero Smoke):
 *   - 120 Hz Newtonian VehiclePhysics with dry tarmac grip (μ_lat 1.24, μ_long 1.10), solid clothoid loops & realistic roof flip friction
 *   - Hysteresis Open-Hand Release in Camera mode: >45% curl holds wheel; <25% curl releases wheel with full 5-finger tracking
 *   - Interactive 3D In-Cockpit Console Buttons (FLIP / RESET, P / R / N / D, G- / G+) pressable by fingertip touch OR mouse click
 *   - 3 Camera Views: Cockpit, Wide Cockpit, and Loop-Safe Chase Cam
 */
export class DrivingWorld {
  constructor(renderer, canvas) {
    this.id = 'driving';
    this.renderer = renderer;
    this.canvas = canvas;
    this.active = false;
    this.viewIndex = 0;

    this.autoCruise = false;
    this.cruiseTargetMps = 17.5;
    this._physAccumulator = 0;

    // Loop-safe Chase Cam + User-Relative Joy-Con Head-Look state
    this._chasePos = new THREE.Vector3(0, 2.8, 168);
    this._chaseLook = new THREE.Vector3(0, 0.8, 155);
    this._chaseUp = new THREE.Vector3(0, 1, 0);
    this._lookYawSmooth = 0;
    this._lookPitchSmooth = 0;
    this._carbonTex = createCarbonWeaveTexture();

    // Interactive 3D In-Cockpit Console Buttons
    this.cockpitButtons = [];
    this._raycaster = new THREE.Raycaster();
    this._lastTouchAt = 0;

    this._initScene();
    this.facility = new TestFacility(this.scene);
    this.coaster = this.facility.terrain?.coaster || null;
    this.physics = new VehiclePhysics(this.facility);
    this.flight = new FlightPhysics(this.physics, this.facility);
    this.mecha = new MechaPhysics(this.physics, this.facility);
    this.weapons = new WeaponsSystem(this.scene, this.facility);
    this.boss = new OmegaTitanBoss(this.scene, this.facility);
    this._mouseFiring = false;
    this.partsSystem = new DetachablePartsSystem(this.scene, this.facility, {
      onWheelDetachedChange: (wheelIndex, detached) => {
        if (this.physics.wheels[wheelIndex]) {
          this.physics.wheels[wheelIndex].detached = detached;
        }
      },
    });
    this.steering = new SteeringSystem({
      wheelbase: this.physics.wheelbase,
      trackWidth: this.physics.trackWidth,
    });

    // Tri-Form Transformation State Machine ('car' <-> 'jet' <-> 'mecha', 1.2s skeletal animation!)
    this.form = 'car';
    this.prevForm = 'car';
    this.transformT = 1.0;        // 0..1 progress of 1.2s mechanical articulation
    this.transformDuration = 1.2; // Exact 1.2s mechanical transformation animation
    this.jetBlend = 0.0;          // 0..1 jet wing/tail/nozzle deployment
    this.mechaBlend = 0.0;        // 0..1 bipedal mecha upright transformation

    // Ground-Pound Shockwave visual ring (expands on terrain upon heavy Mecha landing)
    this._shockwaveTimer = 0;
    this._shockwaveMesh = new THREE.Mesh(
      new THREE.RingGeometry(0.8, 1.8, 40),
      new THREE.MeshBasicMaterial({ color: '#38bdf8', transparent: true, opacity: 0, side: THREE.DoubleSide })
    );
    this._shockwaveMesh.rotation.x = -Math.PI / 2;
    this._shockwaveMesh.visible = false;
    this.scene.add(this._shockwaveMesh);

    // Functional Automotive Lighting & Fun Stunt Score state
    this.headlightMode = 'low'; // 'low' | 'high' | 'off'
    this.turnSignal = 'off';    // 'off' | 'left' | 'right'
    this._lastJumpIdSeen = 0;
    this.stuntScore = 0;

    this._buildCarRig();
    this._buildJetSubAssemblies();
    this._buildMechaSubAssemblies();
    applyMechaGlb(this.mechaGroup, { paint: this.bodyPaintMat, trim: this.trimMat, chrome: this.chromeMat, glass: this.glassMat });
    this.weapons.attachToRig({
      carBodyPivot: this.carBodyPivot,
      jetGroup: this.jetGroup,
      mechaArms: this.mechaArms,
      trimMat: this.trimMat,
      chromeMat: this.chromeMat,
      bodyPaintMat: this.bodyPaintMat,
    });
    this._syncVisualsFromPhysics();
    this._bindCanvasClick();
    this._attachBlenderSculptShells();
  }

  _attachBlenderSculptShells() {
    // Overlay smooth-shaded Blender MCP .glb Clearcoat/PBR body shells onto Car, Jet & Mecha pivots!
    // The sculpted body panels (smoothGeometry.js) replaced the old overlay shell, which used
    // to float a grey slab over the hood. Skipping it also saves a model download and GPU memory.
  }

  /** Transformation effect (own design): a scanning energy ring sweeps up the body and sparks spray off. */
  _startTransformFx(nextForm) {
    if (!this._tfx) {
      const ringMat = new THREE.MeshBasicMaterial({ color: '#7dd3fc', transparent: true, opacity: 0, side: THREE.DoubleSide, depthWrite: false, blending: THREE.AdditiveBlending });
      const ring = new THREE.Mesh(new THREE.TorusGeometry(2.2, 0.06, 8, 48), ringMat);
      ring.rotation.x = Math.PI / 2;
      const shock = new THREE.Mesh(new THREE.RingGeometry(0.8, 1.1, 48), ringMat.clone());
      shock.rotation.x = -Math.PI / 2;
      const N = 90, pos = new Float32Array(N * 3);
      const sg = new THREE.BufferGeometry(); sg.setAttribute('position', new THREE.BufferAttribute(pos, 3));
      const sparks = new THREE.Points(sg, new THREE.PointsMaterial({ color: '#fde68a', size: 0.12, transparent: true, opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending }));
      const g = new THREE.Group(); g.add(ring, shock, sparks); this.scene.add(g);
      this._tfx = { g, ring, shock, sparks, vel: new Float32Array(N * 3), t: 1 };
    }
    const fx = this._tfx; fx.t = 0; fx.kind = nextForm;
    fx.color = nextForm === 'jet' ? '#7dd3fc' : nextForm === 'mecha' ? '#f59e0b' : '#a3e635';
    fx.ring.material.color.set(fx.color); fx.shock.material.color.set(fx.color);
    const p = fx.sparks.geometry.attributes.position;
    for (let i = 0; i < p.count; i++) {
      const a = Math.random() * Math.PI * 2, r = 0.8 + Math.random() * 1.2;
      p.setXYZ(i, Math.cos(a) * r, 0.3 + Math.random() * 1.6, Math.sin(a) * r);
      fx.vel[i * 3] = Math.cos(a) * (2 + Math.random() * 4); fx.vel[i * 3 + 1] = 2 + Math.random() * 5; fx.vel[i * 3 + 2] = Math.sin(a) * (2 + Math.random() * 4);
    }
    p.needsUpdate = true;
  }

  _updateTransformFx(dt) {
    const fx = this._tfx;
    if (!fx) return;
    fx.t += dt;
    const k = fx.t / 1.1;
    fx.g.visible = k < 1;
    if (k >= 1) return;
    fx.g.position.copy(this.physics.position);
    const top = this.form === 'mecha' ? 4.6 : 1.8;
    fx.ring.position.y = -0.4 + top * Math.min(1, k * 1.4);
    fx.ring.scale.setScalar(1 - 0.25 * Math.sin(k * Math.PI));
    fx.ring.material.opacity = Math.sin(Math.min(1, k * 1.4) * Math.PI) * 0.9;
    fx.shock.position.y = -0.35;
    fx.shock.scale.setScalar(1 + k * 9);
    fx.shock.material.opacity = (1 - k) * 0.6;
    const p = fx.sparks.geometry.attributes.position;
    for (let i = 0; i < p.count; i++) {
      fx.vel[i * 3 + 1] -= 9.81 * dt;
      p.setXYZ(i, p.getX(i) + fx.vel[i * 3] * dt, p.getY(i) + fx.vel[i * 3 + 1] * dt, p.getZ(i) + fx.vel[i * 3 + 2] * dt);
    }
    p.needsUpdate = true;
    fx.sparks.material.opacity = 1 - k;
    // Panels "unfold": every attached body panel lifts out from the body and settles back in,
    // with a little twist, while the frame underneath reconfigures.
    if (fx.kind === 'boat' || fx.kind === 'boatOff' || this.swarm) return; // the plate swarm / boat hull animate the change; panels stay put
    const lift = Math.sin(Math.PI * Math.min(1, k)) * 0.32;
    for (const pt of this.partsSystem.parts) {
      if (pt.state !== 'attached' || pt.id.startsWith('wheel_')) continue;
      const out = pt.socketPos.clone();
      const len = out.length() || 1;
      pt.mesh.position.copy(pt.socketPos).addScaledVector(out, lift / len);
      pt.mesh.quaternion.copy(pt.socketQuat);
      if (lift > 0.001) pt.mesh.rotateY(lift * 0.6 * Math.sign(out.x || 1));
    }
    if (k + dt / 1.1 >= 1) for (const pt of this.partsSystem.parts) if (pt.state === 'attached' && !pt.id.startsWith('wheel_')) { pt.mesh.position.copy(pt.socketPos); pt.mesh.quaternion.copy(pt.socketQuat); }
  }

  /** Swap in the smooth lofted body (or remove it for boxy models like the pickup). */
  _applyLoftBody(loft) {
    if (this.loftGroup) {
      this.carBodyPivot.remove(this.loftGroup);
      this.loftGroup.traverse((o) => o.geometry?.dispose());
      this.loftGroup = null;
    }
    const tub = this.carBodyPivot.children.find((c) => c.geometry?.userData?.sculpt?.opts?.key === 'lowerTub');
    if (tub) tub.visible = !loft;
    // Block-style add-ons from the older kit are replaced by the curved shell.
    this.kits?.hyper.children.forEach((c) => { if (c.userData.blocky) c.visible = !loft; });
    if (!loft) return;
    // Hypercar keeps its intakes/flares kit; the extra body shell replaces the blocky tub.
    this.exteriorRoofGroup.scale.set(1, 1, 1);
    this.exteriorRoofGroup.position.z = 0;
    const g = new THREE.Group();
    // Dark metal chassis under the panels: what you see when the body gets torn up.
    this._chassisMat ||= new THREE.MeshStandardMaterial({ color: '#1f242c', roughness: 0.55, metalness: 0.75, side: THREE.DoubleSide });
    const shell = new THREE.Mesh(loft.shell, this._chassisMat);
    const canopy = new THREE.Mesh(loft.canopy, this._chassisMat); // pillars around the breakable glass
    this._chassisMat ||= new THREE.MeshStandardMaterial({ color: '#1f242c', roughness: 0.6, metalness: 0.7 });
    const frame = new THREE.Mesh(loft.frame, this._chassisMat);
    shell.castShadow = true;
    g.add(frame, shell, canopy);
    this.carBodyPivot.add(g);
    this.loftGroup = g;
    // Re-cut the real panels from the same surface, expressed in each part's own local space.
    this.carRig.updateMatrixWorld(true);
    const rigInv = new THREE.Matrix4().copy(this.carRig.matrixWorld).invert();
    for (const pt of this.partsSystem.parts) {
      const geo = loft.panels[pt.id];
      if (geo) {
        const toCar = new THREE.Matrix4().multiplyMatrices(rigInv, pt.mesh.matrixWorld);
        const local = geo.clone().applyMatrix4(toCar.invert());
        pt.mesh.userData.origGeo = pt.mesh.geometry;
        pt.mesh.geometry = local;
      } else if (LOFT_HIDDEN_PARTS.includes(pt.id)) {
        pt.mesh.userData.loftHidden = true;
        pt.mesh.scale.setScalar(0.0001);
      }
    }
    for (const k of Object.keys(loft.panels)) loft.panels[k].dispose();
  }

  /** Boat mode: car form only. Auto-switches at the shoreline; N toggles it by hand. */
  toggleBoatMode(force) {
    if (this.form !== 'car') return false;
    const next = force ?? !this.boatMode;
    if (next === this.boatMode || this._boatProbe) return this.boatMode;
    const tp = this.physics.position, ter = this.facility.terrain;
    if (!next && force === undefined && ter?.inLake(tp.x, tp.z)) return this.boatMode; // can't turn back into a car mid-lake
    // Same plate-swarm as the form changes: car pieces peel off and mold into the hull (and back).
    this.swarm ||= new TransformSwarm(this.scene);
    const keep = [this.camera, this.cockpitOnlyGroup].filter(Boolean);
    let src = [];
    try { this.swarm._restore(); if (this.boatKit) src = this.swarm.sample(this.carRig, keep); } catch (e) { src = []; }
    this.boatMode = next;
    if (!next) this.boatWheels = false;
    this._startTransformFx(next ? 'boat' : 'boatOff');
    if (this.boatKit && src.length) {
      try {
        const b0 = this.boatBlend, wb0 = this.boatWheelBlend || 0;
        this.boatBlend = next ? 1 : 0; this.boatWheelBlend = 0;
        this._boatProbe = true;
        this._updateBoat(0);
        this.carRig.updateMatrixWorld(true);
        const dst = this.swarm.sample(this.carRig, keep), holo = this.swarm.sample(this.carRig, keep, 700);
        this.boatBlend = b0; this.boatWheelBlend = wb0;
        this._updateBoat(0);
        this._boatProbe = false;
        this.swarm.start(src, dst, next ? '#ef4444' : '#a3e635', holo);
      } catch (e) { this._boatProbe = false; console.warn('boat swarm skipped', e); }
    }
    if (this._tfx) { const c = next ? '#38bdf8' : '#a3e635'; this._tfx.ring.material.color.set(c); this._tfx.shock.material.color.set(c); }
    return this.boatMode;
  }

  /** Boat form only: G drops three small wheels so the boat can drive on land. */
  toggleBoatWheels(force) {
    if (this.form !== 'car' || !this.boatMode) return null;
    this.boatWheels = force ?? !this.boatWheels;
    return this.boatWheels;
  }

  _buildBoatWheels() {
    const tire = new THREE.MeshStandardMaterial({ color: '#111827', roughness: 0.85 });
    const hub = new THREE.MeshStandardMaterial({ color: '#cbd5e1', roughness: 0.3, metalness: 0.9 });
    const g = new THREE.Group(), wheels = [];
    const tireGeo = new THREE.CylinderGeometry(0.2, 0.2, 0.14, 20); tireGeo.rotateZ(Math.PI / 2);
    const hubGeo = new THREE.CylinderGeometry(0.1, 0.1, 0.16, 12); hubGeo.rotateZ(Math.PI / 2);
    const strutGeo = new THREE.CylinderGeometry(0.035, 0.035, 1, 8); strutGeo.translate(0, -0.5, 0);
    for (const [x, z] of [[0, -1.55], [-0.82, 1.3], [0.82, 1.3]]) {
      const leg = new THREE.Group(); leg.position.set(x, -0.3, z);
      const strut = new THREE.Mesh(strutGeo, hub);
      const wheel = new THREE.Group(); wheel.add(new THREE.Mesh(tireGeo, tire), new THREE.Mesh(hubGeo, hub));
      leg.add(strut, wheel); g.add(leg); wheels.push({ leg, strut, wheel });
    }
    return { group: g, wheels };
  }

  /** K in boat mode: fire-rescue -> speed boat -> yacht, with the plate-swarm transformation. */
  cycleBoatVariant() {
    if (!this.boatKits) return null;
    const next = BOAT_VARIANTS[(BOAT_VARIANTS.indexOf(this.boatVariant) + 1) % BOAT_VARIANTS.length];
    return this._swarmAround(() => {
      this.boatKit.group.visible = false;
      this.boatVariant = next;
      this.boatKit = this.boatKits[next];
      this.boatKit.group.visible = true;
      this._updateBoat(0);
      return BOAT_LABELS[next];
    }, '#ef4444');
  }

  /** Q / E in boat mode toggle the left / right water monitor (fire-rescue vessel). */
  toggleMonitor(side) {
    this._monitorOn ||= { L: false, R: false };
    this._monitorOn[side] = !this._monitorOn[side];
    return this._monitorOn[side];
  }

  _updateBoat(dt) {
    const f = this.facility, t = f.terrain;
    if (!this.boatKit) {
      // Three boats (fire-rescue, speed, yacht); K switches between them while in boat mode.
      this.boatKits = {};
      for (const v of BOAT_VARIANTS) {
        const bk = buildBoat(v, { chrome: this.chromeMat });
        bk.group.visible = false;
        this.carRig.add(bk.group);
        this.scene.add(bk.spray, bk.jets);
        this._registerBreakables(bk.parts, bk.group, `boat_${v}_`, 'car');
        this.boatKits[v] = bk;
      }
      this.boatVariant ||= 'fire';
      this.boatKit = this.boatKits[this.boatVariant];
      this.boatBlend = 0;
      this.boatMode = false;
    }
    const p = this.physics.position;
    // Automatic switching at the shoreline (car form only).
    if (t && this.form === 'car' && !this.coaster?.riding) {
      const bed = t.lakeBed(p.x, p.z);
      if (!this.boatMode && bed < -0.5 && p.y < 0.6) this.toggleBoatMode(true);
      // Beached hull (no wheels down) turns back into the car by itself after a moment on land.
      // With G wheels down the boat stays a boat on land, by choice.
      const onLand = !t.inLake(p.x, p.z);
      this._landT = this.boatMode && onLand && !this.boatWheels ? (this._landT || 0) + (dt || 0) : 0;
      if (this._landT > 1.2) { this._landT = 0; this.toggleBoatMode(false); this.onBoatHint?.('BACK ON LAND · car mode'); }
    }
    if (this.form !== 'car' && this.boatMode) { this.boatMode = false; this.boatWheels = false; }
    // Nothing goes underwater: the car becomes a boat, the jet taxis like a seaplane, the mecha skims the surface.
    f.waterSurfaceActive = !!this.boatMode || this.form !== 'car';
    const onWater = !!(t && t.inLake(p.x, p.z) && p.y < 1.2);

    // Transformation, in three clean beats: wheels tuck away, hull rises around the body, motor swings down.
    const target = this.boatMode ? 1 : 0;
    this.boatBlend += Math.sign(target - this.boatBlend) * Math.min(Math.abs(target - this.boatBlend), dt / 1.0);
    const k = this.boatBlend;
    const sm = (x) => { x = Math.min(1, Math.max(0, x)); return x * x * (3 - 2 * x); };
    const eW = sm(k / 0.45), eH = sm((k - 0.25) / 0.55), eM = sm((k - 0.7) / 0.3);
    const bk = this.boatKit;
    bk.group.visible = eH > 0.005;
    if (!this.boatMode && this._monitorOn) { this._monitorOn.L = false; this._monitorOn.R = false; }
    for (const v in this.boatKits) if (this.boatKits[v] !== bk) this.boatKits[v].group.visible = false;
    // The car's body folds away into the fire boat (deck house replaces the cabin), so it reads as its own vehicle.
    const fullAir = this.form === 'jet' && (this._jetFull ?? (this.jetModel === 'airliner' || this.jetModel === 'helicopter')) && this.transformT >= 1;
    this.carBodyPivot.visible = !(this.form === 'car' && eH > 0.6) && !fullAir;
    if (this.air?.helicopter.group.visible && this.form === 'jet') {
      const spin = 8 + (this.flight?.throttle || 0) * 30;
      this.air.helicopter.rotor.rotation.y += dt * spin;
      this.air.helicopter.tailRotor.rotation.x += dt * spin * 3;
    }
    this._boatWater = (this._boatWater ?? 0) + ((onWater ? 1 : 0) - (this._boatWater ?? 0)) * Math.min(1, dt * 3);
    const bob = Math.sin(performance.now() * 0.003) * 0.04 * this._boatWater;
    bk.group.position.y = -1.0 * (1 - eH) + 0.26 - 0.2 * this._boatWater + bob;
    bk.group.scale.set(0.75 + 0.25 * eH, Math.max(0.05, eH), 0.85 + 0.15 * eH);
    bk.motor.rotation.x = (1 - eM) * -1.4;
    const spd = Math.hypot(this.physics.velocity.x, this.physics.velocity.z);
    bk.prop.rotation.z += dt * (6 + spd * 3) * eM;
    if (k > 0 || this._boatWheelsTouched) {
      this._boatWheelsTouched = k > 0;
      const L = CAR_LAYOUT[this.carModel] || CAR_LAYOUT.gt;
      for (const pt of this.partsSystem.parts) {
        if (!pt.id.startsWith('wheel_') || pt.state !== 'attached') continue;
        const w = Math.max(0.001, 1 - eW);
        pt.mesh.scale.set(L.wheel[0] * w, L.wheel[1] * w, L.wheel[2] * w);
        pt.mesh.visible = w > 0.01;
      }
    }

    // Small tricycle wheels (G): struts drop out of the hull and the boat rides up on them.
    if (!bk.tri) { bk.tri = this._buildBoatWheels(); bk.group.add(bk.tri.group); }
    const wTarget = this.boatMode && this.boatWheels ? 1 : 0;
    this.boatWheelBlend = (this.boatWheelBlend || 0) + Math.sign(wTarget - (this.boatWheelBlend || 0)) * Math.min(Math.abs(wTarget - (this.boatWheelBlend || 0)), dt / 0.55);
    const wb = sm(this.boatWheelBlend);
    bk.tri.group.visible = wb > 0.01;
    const reach = 0.05 + 0.5 * wb; // strut length below the hull
    for (const tw of bk.tri.wheels) {
      tw.strut.scale.y = reach;
      tw.wheel.position.y = -reach;
      tw.wheel.rotation.x -= (this.physics.forwardSpeedMps || 0) / 0.2 * dt * wb;
    }
    // Ride height follows the wheels so they really touch the ground.
    const ph = this.physics;
    if (wb > 0.001 && this._boatRestBase == null) this._boatRestBase = ph.restLen;
    if (this._boatRestBase != null) {
      ph.restLen = this._boatRestBase + 0.24 * wb;
      if (wb <= 0.001) { ph.restLen = this._boatRestBase; this._boatRestBase = null; }
    }

    // Boat top speed comes from _limitTopSpeed (Customs). On land: wheels down = slow buggy, wheels up = beached hull.
    if (this.boatMode && !onWater && k > 0.9 && (ph.wheels.some((w) => w.grounded) || ph.position.y < this.facility._heightOnly(ph.position.x, ph.position.z) + 1.5)) {
      const cap = wb > 0.9 ? 18 : 2.5;
      if (spd > cap) { const k3 = Math.exp(-3.0 * dt); ph.velocity.x *= k3; ph.velocity.z *= k3; }
    }
    // Fire boat: flashing light bar, and the water cannons spray while Fire is held.
    if (bk.lightRed) {
      const ph2 = (performance.now() / 160) | 0;
      bk.lightRed.emissiveIntensity = this.boatMode && ph2 % 2 === 0 ? 3 : 0.2;
      bk.lightBlue.emissiveIntensity = this.boatMode && ph2 % 2 === 1 ? 3 : 0.2;
    }
    if (bk.jets) {
      const jp = bk.jets.geometry.attributes.position;
      const mon = this._monitorOn || {};
      const firing = this.boatMode && eM > 0.9 && (this._fireHeld || mon.L || mon.R);
      // Monitors sweep gently while spraying (articulating nozzles).
      for (const c of bk.cannons) if (c.yoke) c.yoke.rotation.y = (this._fireHeld || mon[c.side]) ? Math.sin(performance.now() / 700 + (c.side === 'L' ? 0 : 1.5)) * 0.35 : 0;
      const fwd = new THREE.Vector3(0, 0, -1).applyQuaternion(this.carRig.quaternion);
      for (let i = 0; i < bk.jetAge.length; i++) {
        bk.jetAge[i] += dt;
        if (firing && bk.jetAge[i] > 1.4 && Math.random() < 0.5) {
          const c = bk.cannons[i % bk.cannons.length];
          if (!c || !(this._fireHeld || mon[c.side])) continue;
          const o = c.mount.getWorldPosition(new THREE.Vector3());
          bk.jetAge[i] = 0; jp.setXYZ(i, o.x, o.y + 0.3, o.z);
          const v = 22 + Math.random() * 3;
          bk.jetVel[i * 3] = fwd.x * v * Math.cos(c.pitch) + ph.velocity.x + (Math.random() - 0.5);
          bk.jetVel[i * 3 + 1] = v * Math.sin(c.pitch) + Math.random();
          bk.jetVel[i * 3 + 2] = fwd.z * v * Math.cos(c.pitch) + ph.velocity.z + (Math.random() - 0.5);
        }
        if (bk.jetAge[i] < 1.4) {
          bk.jetVel[i * 3 + 1] -= 9.8 * dt;
          jp.setXYZ(i, jp.getX(i) + bk.jetVel[i * 3] * dt, Math.max(0.05, jp.getY(i) + bk.jetVel[i * 3 + 1] * dt), jp.getZ(i) + bk.jetVel[i * 3 + 2] * dt);
        } else jp.setXYZ(i, 0, -999, 0);
      }
      jp.needsUpdate = true;
    }
    // Spray from the stern while moving on water.
    const pos = bk.spray.geometry.attributes.position;
    const back = new THREE.Vector3(0, 0, 2.3).applyQuaternion(this.physics.quaternion).add(p);
    for (let i = 0; i < pos.count; i++) {
      bk.sprayAge[i] += dt;
      if (bk.sprayAge[i] > 0.9 && eM > 0.9 && onWater && spd > 2 && Math.random() < 0.25) {
        bk.sprayAge[i] = 0; pos.setXYZ(i, back.x + (Math.random() - 0.5), 0.1, back.z + (Math.random() - 0.5));
        bk.sprayVel[i * 3] = (Math.random() - 0.5) * 3; bk.sprayVel[i * 3 + 1] = 1.5 + Math.random() * 2.5; bk.sprayVel[i * 3 + 2] = (Math.random() - 0.5) * 3;
      }
      if (bk.sprayAge[i] < 0.9) {
        bk.sprayVel[i * 3 + 1] -= 9.8 * dt;
        pos.setXYZ(i, pos.getX(i) + bk.sprayVel[i * 3] * dt, Math.max(0.05, pos.getY(i) + bk.sprayVel[i * 3 + 1] * dt), pos.getZ(i) + bk.sprayVel[i * 3 + 2] * dt);
      } else pos.setY(i, -50);
    }
    pos.needsUpdate = true;
  }

  _ensureKits() {
    if (this.kits) return;
    this.kits = buildModelKits(THREE, sculptBox, { paint: this.bodyPaintMat, trim: this.trimMat, chrome: this.chromeMat, glass: this.glassMat });
    // Pickup, semi cab and hypercar get complete purpose-built bodies (vehicleBodies.js); the shared
    // GT body is hidden while one of them is active.
    const bm = { paint: this.bodyPaintMat, trim: this.trimMat, chrome: this.chromeMat, glass: this.glassMat, rim: this.rimMat, caliper: this.caliperMat };
    for (const [key, fn] of [['truck', buildPickupBody], ['semi', buildSemiBody], ['hyper', buildHyperBody]]) {
      const b = fn(bm);
      if (b.nodes?.tpl_wheel) (this._wheelTpl ||= {})[key] = b.nodes; // modelled wheels + brakes for this body
      this.kits[key] = b.group;
      (this.kitParts ||= {})[key] = b.parts;
    }
    // Turn signals and reverse lamps placed on each dedicated body's own corners (Z / X blink them).
    const SIG = {
      gt: { f: [0.86, -0.02, -2.12], r: [0.72, 0.13, 2.26], rev: [0.3, -0.05, 2.3] },
      truck: { f: [0.93, 0.56, -2.53], r: [0.93, 0.85, 2.98], rev: [0.5, 0.0, 3.08] },
      semi: { f: [1.18, 0.82, -2.45], r: [0.9, 0.35, 3.4], rev: [0.6, 0.35, 3.4] },
      hyper: { f: [1.08, 0.06, -1.91], r: [1.02, 0.2, 2.13], rev: [0.3, -0.02, 2.47] },
    };
    this._kitSignalsFor = (key) => {
      const g = this.kits[key], p = SIG[key];
      if (!g || !p || g.userData.signals) return;
      for (const sx of [-1, 1]) {
        const mat = sx < 0 ? this.signalLeftMat : this.signalRightMat;
        for (const [pos, size, m] of [[p.f, [0.1, 0.05, 0.05], mat], [p.r, [0.1, 0.05, 0.04], mat], [p.rev, [0.09, 0.04, 0.03], this.reverseLightMat]]) {
          const lamp = new THREE.Mesh(new THREE.BoxGeometry(...size), m);
          lamp.position.set(sx * pos[0], pos[1], pos[2]);
          g.add(lamp);
        }
      }
      g.userData.signals = true;
    };
    // GT coupe also gets a dedicated Blender body when the model loaded.
    const gtb = buildGtBody(bm);
    if (gtb) { this.kits.gt = gtb.group; this.kitParts.gt = gtb.parts; if (gtb.nodes?.tpl_wheel) (this._wheelTpl ||= {}).gt = gtb.nodes; }
    this.sharedGate = { visible: true };
    for (const p of this.partsSystem.parts) {
      if (p.form === 'all' && !p.id.startsWith('wheel_')) p.gate = this.sharedGate;
    }
    this.carBodyPivot.add(this.kits.truck, this.kits.hyper, this.kits.semi);
    this.kits.truck.visible = this.kits.hyper.visible = this.kits.semi.visible = false;
    this._registerBreakables(this.kitParts.truck, this.kits.truck, 'kitTruck', 'car');
    this._registerBreakables(this.kitParts.hyper, this.kits.hyper, 'kitHyper', 'car');
    this._registerBreakables(this.kitParts.semi, this.kits.semi, 'kitSemi', 'car');
    if (this.kits.gt) {
      this.carBodyPivot.add(this.kits.gt); this.kits.gt.visible = false;
      this._registerBreakables(this.kitParts.gt, this.kits.gt, 'kitGt', 'car');
    }
    for (const side of ['left', 'right']) {
      this.jetWingPivots[side].add(this.kits.delta[side], this.kits.airliner[side]);
      this.kits.delta[side].visible = this.kits.airliner[side].visible = false;
    }
    // Base airframe pieces (shown for fighter/delta); airliner + helicopter replace them entirely.
    this._jetBase = [...this.jetGroup.children];
    this.jetGate = { visible: true };
    for (const p of this.partsSystem.parts) if (p.form === 'jet') p.gate = this.jetGate;
    this.jetGroup.add(this.kits.airliner.body);
    this.kits.airliner.body.visible = false;
    const am = { paint: this.bodyPaintMat, trim: this.trimMat, chrome: this.chromeMat, glass: this.glassMat };
    this.air = { fighter: buildFighterKit(am), airliner: buildAirlinerBody(am), helicopter: buildHelicopterBody(am) };
    const dl = buildDeltaBody(am);
    if (dl) this.air.delta = dl;
    // Airliner: its own little gear legs are too short at real size, so the game's gear hangs from its belly instead.
    if (this.air.airliner?.glb) {
      const al = this.air.airliner;
      for (const n of al.group.children.filter((c) => /^brk_gear/.test(c.name))) { al.group.remove(n); al.parts = al.parts.filter((p) => p !== n); }
    }
    for (const [k, b] of Object.entries(this.air)) {
      b.group.visible = false;
      this.jetGroup.add(b.group);
      this._registerBreakables(b.parts, b.group, `air_${k}_`, 'jet');
    }
    for (const side of ['left', 'right']) {
      this._registerBreakables([...this.kits.delta[side].children], this.kits.delta[side], `kitDelta${side}`, 'jet');
      this._registerBreakables([...this.kits.airliner[side].children], this.kits.airliner[side], `kitAir${side}`, 'jet');
    }
    this._registerBreakables([...this.kits.airliner.body.children], this.kits.airliner.body, 'kitAirBody', 'jet');
  }

  /** Switch body style for the ground form: 'gt' | 'truck' | 'supercar'. */
  setCarModel(id, animate = true) {
    const m = CAR_MODELS[id];
    if (!m) return null;
    if (animate && this.form === 'car' && this.carModel && this.carModel !== id) return this._swarmAround(() => this.setCarModel(id, false), '#f97316');
    this.carModel = id;
    this.partsSystem.resetAllAttached();
    // Put every part back to its original shape first (a previous loft body may have replaced it).
    for (const pt of this.partsSystem.parts) {
      if (pt.mesh.userData.origGeo) { pt.mesh.geometry = pt.mesh.userData.origGeo; delete pt.mesh.userData.origGeo; }
      if (pt.mesh.userData.loftHidden) { pt.mesh.scale.setScalar(1); delete pt.mesh.userData.loftHidden; }
    }
    const loft = buildCarBody(id);
    this.carModelScale = new THREE.Vector3(...(loft ? [1, 1, 1] : m.scale));
    const reshape = (root) => root.traverse((o) => {
      const sc = o.isMesh && o.geometry?.userData?.sculpt;
      if (!sc) return;
      const opts = m.shape(sc.opts.key, { ...sc.opts });
      const g = sculptBox(sc.w, sc.h, sc.d, opts);
      g.userData.sculpt = { ...sc }; // remember the original GT shape for the next switch
      o.geometry.dispose();
      o.geometry = g;
    });
    reshape(this.carBodyPivot);
    this._ensureKits();
    const L = CAR_LAYOUT[id] || CAR_LAYOUT.gt;
    this.exteriorRoofGroup.scale.set(...L.roof);
    this.exteriorRoofGroup.position.z = L.roofZ;
    this.trunkLid?.scale.setScalar(L.trunk);
    for (const p of this.partsSystem.parts) if (p.id.startsWith('wheel_')) p.mesh.scale.set(...L.wheel);
    this._applyChassis();
    this.kits.truck.visible = id === 'truck';
    this.kits.hyper.visible = id === 'supercar';
    this.kits.semi.visible = id === 'semi';
    if (this.kits.gt) this.kits.gt.visible = id === 'gt';
    this._setDetailWheels({ gt: 'gt', truck: 'truck', semi: 'semi', supercar: 'hyper' }[id] || null);
    if (this.getViewMode?.() !== 'chase') this._applyCameraMode?.(); // seat height follows the body
    const kitKey = { gt: 'gt', truck: 'truck', semi: 'semi', supercar: 'hyper' }[id];
    if (kitKey && this.kits[kitKey]?.children.length && (kitKey !== 'gt' || this.kits.gt)) this._kitSignalsFor?.(kitKey);
    setMechaLook({ truck: 'hauler', semi: 'titan', supercar: 'blade' }[id] || ''); // each car becomes its own mecha
    const dedicated = id === 'truck' || id === 'semi' || id === 'supercar' || (id === 'gt' && !!this.kits.gt);
    for (const m of this._stockSignals || []) m.visible = !dedicated;
    this._applyLoftBody(dedicated ? null : loft);
    this.sharedGate.visible = !dedicated;
    for (const p of this.partsSystem.parts) if (p.gate === this.sharedGate) p.mesh.visible = !dedicated;
    for (const c of this.carBodyPivot.children) {
      if (c === this.kits.truck || c === this.kits.hyper || c === this.kits.semi || c === this.kits.gt) continue;
      if (c.geometry?.userData?.sculpt?.opts?.key === 'lowerTub' || c === this.exteriorRoofGroup || c === this.spoilerGroup) c.visible = !dedicated;
    }
    if (dedicated) { this.carModelScale.set(1, 1, 1); this.exteriorRoofGroup.visible = false; }
    if (kitKey === 'hyper') this.weapons?.fitTurretsToHood?.(this.carBodyPivot, this.kits.hyper, [0.1, -0.2, 0.4], 0.78); // on top of the side pods
    else if (kitKey === 'truck') this.weapons?.fitTurretsToHood?.(this.carBodyPivot, this.kits.truck, [-2.0, -1.7, -2.3], 0.6);
    else if (kitKey === 'semi') this.weapons?.fitTurretsToHood?.(this.carBodyPivot, this.kits.semi, [-3.0, -2.7, -3.3, -2.4], 0.5);
    else this.weapons?.fitTurretsToHood?.(this.carBodyPivot, dedicated ? this.kits[kitKey] : null);
    if (this.spoilerGroup) {
      this.spoilerGroup.visible = m.spoiler !== false;
      this.spoilerGroup.scale.setScalar(m.spoilerScale ?? 1);
    }
    this.applyCustoms(m.customs);
    return m.label;
  }

  /** Which airframe pieces show for jet model `id`. A Blender airframe is a complete aircraft, so the car-derived base airframe hides. */
  _showAirframe(id) {
    this._ensureKits();
    this.jetModel ||= id;
    const full = id === 'airliner' || id === 'helicopter' || !!this.air[id]?.glb;
    this._jetFull = full;
    for (const c of this._jetBase) c.visible = !full;
    this.jetGate.visible = !full;
    if (full) for (const side of ['left', 'right']) this.kits.delta[side].visible = false;
    for (const [k, b] of Object.entries(this.air)) b.group.visible = k === id;
    // Gear stance per airframe: the real-size airliner gets a wide main gear and a nose leg far forward.
    const big = id === 'airliner' && !!this.air.airliner?.glb;
    const stance = big ? { nose: [0, -0.18, -12.5], left: [-3.3, -0.18, 1.7], right: [3.3, -0.18, 1.7] } : null;
    for (const gv of this.jetGearVisuals || []) {
      gv.home ??= gv.pivot.position.clone();
      if (stance) gv.pivot.position.set(...stance[gv.id]); else gv.pivot.position.copy(gv.home);
      gv.strutGroup.scale.set(big ? 1.7 : 1, 1, big ? 1.7 : 1);
    }
  }

  /** Switch airframe for the jet form: 'fighter' | 'delta' | 'airliner'. */
  setJetModel(id, animate = true) {
    const m = JET_MODELS[id];
    if (!m) return null;
    if (animate && this.form === 'jet' && this.jetModel && this.jetModel !== id) return this._swarmAround(() => this.setJetModel(id, false), '#38bdf8');
    this.jetModel = id;
    for (const [side, sign] of [['left', -1], ['right', 1]]) {
      const w = this.jetWingAssemblies?.[side];
      if (!w) continue;
      w.scale.set(...m.wingScale);
      w.rotation.y = -sign * m.sweep;
    }
    if (this.jetTailAssembly) this.jetTailAssembly.scale.set(...m.tailScale);
    this._ensureKits();
    const isDelta = id === 'delta', isAir = id === 'airliner';
    for (const side of ['left', 'right']) {
      // Delta: the classic wing panels fold away and the triangular delta takes over.
      if (isDelta) this.jetWingAssemblies?.[side]?.scale.set(0.0001, 0.0001, 0.0001);
      this.kits.delta[side].visible = isDelta;
      this.kits.airliner[side].visible = isAir;
    }
    // New full airframes: the old stretched-airliner kit is retired.
    for (const side of ['left', 'right']) this.kits.airliner[side].visible = false;
    this.kits.airliner.body.visible = false;
    this._showAirframe(id);
    if (this.jetNoseCone) this.jetNoseCone.scale.set(...m.noseScale);
    this.applyCustoms(m.customs);
    if (this.form === 'jet') this._applyFormWeight('jet');
    return m.label;
  }

  toggleWeapons() {
    return this.weapons.toggleDeployed();
  }

  toggleBlaster(side = 'right') {
    return this.weapons.toggleBlaster(side);
  }

  toggleSword(side = 'right') {
    return this.weapons.toggleSword(side);
  }

  triggerSwordSlash() {
    return this.weapons.triggerSwordSlash(this.form);
  }

  rematchBoss() {
    return this.boss.respawnRematch();
  }

  getForm() {
    return this.form;
  }

  /**
   * Seamless Tri-Form Transformation ('car' <-> 'jet' <-> 'mecha') at ANY speed (ground, jump, or mid-air!)
   * Preserves exact world position and momentum cleanly while running the 1.2s mechanical articulation.
   */
  /** Real-ish weights per form. Jets: a strike fighter is ~30,000 lb, the airliner is capped at the 40,000 lb limit. */
  _applyFormWeight(form) {
    if (form === 'jet') {
      const w = { fighter: 30000, delta: 24000, helicopter: 7500, airliner: 40000 }[this.jetModel || 'fighter'] || 30000;
      this.applyCustoms({ weightLbs: w });
    } else if (form === 'mecha') {
      // A walking robot carries its armour: 1.6x the vehicle it came from.
      const base = this._groundWeight && this.form === 'jet' ? this._groundWeight : this.physics.customs.weightLbs;
      this._mechaFrom = base; this.applyCustoms({ weightLbs: Math.min(40000, base * 1.6) });
    }
  }

  setForm(nextForm) {
    if (!VEHICLE_FORMS.includes(nextForm) || nextForm === this.form) return this.form;
    // Pieces of the current shape are sampled before anything changes...
    this.swarm ||= new TransformSwarm(this.scene);
    const swarmKeep = [this.camera, this.cockpitOnlyGroup].filter(Boolean);
    let srcPieces = [];
    try { this.swarm._restore(); srcPieces = this.swarm.sample(this.carRig, swarmKeep); } catch (e) { srcPieces = []; }
    if (nextForm === 'jet' && !this.jetModel) this._showAirframe('fighter'); // first flight: a complete airframe, not a car with wings
    this.prevForm = this.form;
    // Each form has its own weight: the car's weight is kept aside while flying and restored on landing.
    if (nextForm === 'jet') { if (this.form !== 'jet') this._groundWeight = this.physics.customs.weightLbs; this._applyFormWeight(nextForm); }
    else if (this.form === 'jet' && this._groundWeight) this.applyCustoms({ weightLbs: this._groundWeight });
    if (nextForm === 'mecha') this._applyFormWeight('mecha');
    else if (this.form === 'mecha' && this._mechaFrom) { this.applyCustoms({ weightLbs: this._mechaFrom }); this._mechaFrom = null; }
    this.form = nextForm;
    this.transformT = 0.0;
    this._applyChassis(); // real chassis for the car body; other forms keep the base layout
    if (this.getViewMode() !== 'chase') this._applyCameraMode(); // seat height depends on the form
    this._startTransformFx(nextForm);
    // ...and matched to the finished pose of the new form, which is posed for one instant to measure it.
    try {
      const jb = this.jetBlend, mb = this.mechaBlend;
      this.jetBlend = nextForm === 'jet' ? 1 : 0;
      this.mechaBlend = nextForm === 'mecha' ? 1 : 0;
      this._syncVisualsFromPhysics();
      const dstPieces = this.swarm.sample(this.carRig, swarmKeep);
      const holoPts = this.swarm.sample(this.carRig, swarmKeep, 700);
      this.jetBlend = jb; this.mechaBlend = mb;
      this._syncVisualsFromPhysics();
      const col = nextForm === 'jet' ? '#38bdf8' : nextForm === 'mecha' ? '#f59e0b' : '#a3e635';
      this.swarm.start(srcPieces, dstPieces, col, holoPts);
    } catch (e) { console.warn('transform swarm skipped', e); }

    if (nextForm === 'jet') {
      this.flight.enterFromVehicle();
      // Auto-switch to dynamic Chase Cam when transforming to Jet or Mecha so full transformation is visible!
      if (this.getViewMode() !== 'chase') {
        this.viewIndex = 2;
        this._applyCameraMode();
      }
    } else if (nextForm === 'mecha') {
      this.mecha.enterFromVehicle();
      if (this.getViewMode() !== 'chase') {
        this.viewIndex = 2;
        this._applyCameraMode();
      }
    } else {
      // Returning to Car Mode: preserve position & velocity cleanly, level pitch/roll slightly if near ground!
      const fwd = new THREE.Vector3(0, 0, -1).applyQuaternion(this.physics.quaternion);
      const yaw = Math.atan2(-fwd.x, -fwd.z);
      const surf = this.facility.sampleSupportSurface(this.physics.position.x, this.physics.position.y, this.physics.position.z);
      const agl = this.physics.position.y - surf.height;
      if (this.prevForm === 'mecha') {
        this.physics.position.y = Math.max(surf.height + 0.65, this.physics.position.y - 1.55);
      } else if (agl < 1.2) {
        this.physics.position.y = surf.height + 0.65;
      }
      if (agl < 4.0) {
        this.physics.quaternion.setFromEuler(new THREE.Euler(0, yaw, 0, 'YXZ'));
        this.physics.angularVelocity.multiplyScalar(0.25);
      }
      this.steering.reset();
    }

    this._applyCameraMode();
    return this.form;
  }

  /** V cycles car -> boat -> jet -> mecha -> car. The fire boat is part of the cycle (no separate key). */
  cycleForm() {
    if (this.form === 'car' && !this.boatMode && !this.coaster?.riding) {
      this.toggleBoatMode(true);
      if (this.boatMode) {
        const p = this.physics.position, t = this.facility.terrain;
        if (!t?.inLake(p.x, p.z)) this.toggleBoatWheels(true); // on land: wheels down so it can drive
        return 'boat';
      }
    }
    if (this.form === 'car' && this.boatMode) {
      this._boatProbe = false;
      this.boatMode = false; this.boatWheels = false; // leave boat straight into the jet transformation
    }
    const idx = VEHICLE_FORMS.indexOf(this.form);
    return this.setForm(VEHICLE_FORMS[(idx + 1) % VEHICLE_FORMS.length]);
  }

  toggleLandingGear() {
    return this.flight.toggleLandingGear();
  }

  getWorkspaceBounds() {
    return DRIVING_WORKSPACE_BOUNDS;
  }

  getRestPositions() {
    return {
      left: new THREE.Vector3(-0.22, 0.40, -0.22),
      right: new THREE.Vector3(0.22, 0.40, -0.22),
    };
  }

  setActive(active) {
    if (!active) { this.od?.silence(); this.od?.replay.close(); this.od?.photo.close(); this.od?.map.toggle(false); }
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

  /** Car form uses the selected body's real chassis (wheelbase, track, tyre size); other forms the base one. */
  _applyChassis() {
    const L = CAR_LAYOUT[this.carModel] || CAR_LAYOUT.gt;
    this.physics.setLayout(this.form === 'car' ? L.phys : CAR_LAYOUT.gt.phys);
  }

  /** Paint layers per finish: clear-coat amount, metallic flake strength, pearl colour-shift (iridescence). */
  _paintLayers(coat, flake, pearl) {
    const m = this.bodyPaintMat;
    if (!m.isMeshPhysicalMaterial) return;
    m.clearcoat = coat; m.iridescence = pearl; m.iridescenceIOR = 1.6;
    if (m.userData.flake) m.userData.flake.value = flake;
  }

  /** Vortex Monoposto rolls on its own modelled wheels and brakes; the stock wheel meshes hide while it is active. */
  _setDetailWheels(key) {
    if (!this._wheelTpl || !this.wheelVisuals) return;
    // One clone of each body's wheel/brake template per road wheel, made once; only the active body's show.
    if (!this._detailWheels) {
      this._detailWheels = this.wheelVisuals.map((wv, i) => {
        const left = this.physics.wheels[i].localMount.x < 0;
        const asm = wv.spinGroup.children[0];
        const stock = [...asm.children, ...wv.steerPivot.children.filter((c) => c.isMesh)];
        const sets = {};
        for (const [k, t] of Object.entries(this._wheelTpl)) {
          const rear = !this.physics.wheels[i].isFront; // trucks run dual tyres on the drive axle
          const w = ((rear && t.tpl_wheelRear) || t.tpl_wheel).clone(true), b = ((rear && t.tpl_brakeRear) || t.tpl_brake).clone(true);
          if (left) { w.rotation.y = Math.PI; b.rotation.y = Math.PI; }
          asm.add(w); wv.steerPivot.add(b);
          sets[k] = [w, b];
        }
        return { stock, sets };
      });
    }
    for (const d of this._detailWheels) {
      for (const [k, [w, b]] of Object.entries(d.sets)) w.visible = b.visible = k === key;
      for (const m of d.stock) m.visible = !d.sets[key];
    }
  }

  _syncSeatView(mode = this.getViewMode()) {
    const chase = mode === 'chase';
    // Modelled interiors ('int_*') would sit on the seat camera of every body; the Vortex also hides its
    // tub, canopy and mirror pods, which wrap the seat.
    for (const g of [...Object.values(this.kits || {}), ...Object.values(this.boatKits || {}).map((b) => b.group)]) {
      g?.traverse?.((o) => { if (o.name.startsWith('int_')) o.visible = chase; });
    }
    this.kits?.hyper?.traverse((o) => { if (/^(body|brk_canopy|canopy|brk_mirror|camLens|brk_hoop|airbox|brk_number)/.test(o.name)) o.visible = chase; });
  }

  _applyCameraMode() {
    const mode = this.getViewMode();
    // Seat, yoke and dash of a modelled interior would sit on the camera in the cockpit views.
    // The tub, canopy and mirror pods of the Vortex sit around the seat camera; from the seat the driver sees the
    // fender pods, nose wings and the game's own dash instead.
    this._syncSeatView(mode);
    if (mode === 'chase') {
      if (this.camera.parent !== this.scene) this.scene.add(this.camera);
      this.exteriorRoofGroup.visible = true;
      this.cockpitOnlyGroup.visible = false;
      const back = new THREE.Vector3(0, 2.4, 6.4).applyQuaternion(this.physics.quaternion);
      this._chasePos.copy(this.physics.position).add(back);
      this._chaseLook.copy(this.physics.position).add(new THREE.Vector3(0, 0.5, 0));
      this._chaseUp.set(0, 1, 0);
    } else {
      if (this.camera.parent !== this.carRig) this.carRig.add(this.camera);
      this.exteriorRoofGroup.visible = false;
      this.cockpitOnlyGroup.visible = true;
      this.camera.up.set(0, 1, 0);
      // Taller bodies seat the driver higher: camera and the cockpit dash move up together.
      const SEAT = { truck: [0, 1.42, -0.66], semi: [0, 1.12, -0.88] };
      const [sx, sy, sz] = (this.form === 'car' && SEAT[this.carModel]) || [0, 0, 0];
      this.cockpitOnlyGroup.position.set(sx, sy, sz);
      if (mode === 'wide') {
        this.camera.position.set(sx, 0.78 + sy, 0.34 + sz);
        this.camera.rotation.set(-0.14, 0, 0, 'YXZ');
      } else {
        this.camera.position.set(sx, 0.72 + sy, 0.16 + sz);
        this.camera.rotation.set(-0.10, 0, 0, 'YXZ');
      }
    }
  }

  toggleAutoCruise() {
    this.autoCruise = !this.autoCruise;
    return this.autoCruise;
  }

  flipUpright() {
    this.physics.flipUpright();
    this._syncVisualsFromPhysics();
  }

  setDriveMode(mode) {
    this.physics.setDriveMode(mode);
  }

  shiftGear(delta) {
    this.physics.shiftGear(delta);
  }

  /**
   * Live Vehicle Customs Application: updates real Newtonian physics, steering actuator/lock,
   * and 3D exterior paint/finish/rim/caliper/window/underglow materials in place without losing position!
   */
  applyCustoms(partial) {
    this.physics.applyCustoms(partial);
    const c = this.physics.customs;

    this.partsSystem.setTuning({
      fragilityMult: c.panelFragility,
      settleDelaySec: c.reassemblyDelaySec,
    });

    this.steering.setTuning({
      maxSlewDegPerSec: c.wheelTurnSpeedDeg,
      maxFrontTireDeg: c.maxFrontTireDeg,
    });

    if (this.bodyPaintMat) {
      this.bodyPaintMat.color.set(c.paintColor);
      if (c.paintFinish === 'matte') {
        this.bodyPaintMat.map = null;
        this.bodyPaintMat.roughness = 0.88;
        this.bodyPaintMat.metalness = 0.10;
        this._paintLayers(0, 0, 0);
        this.bodyPaintMat.emissive.set('#000000');
        this.bodyPaintMat.emissiveIntensity = 0;
      } else if (c.paintFinish === 'pearl') {
        this.bodyPaintMat.map = null;
        this.bodyPaintMat.roughness = 0.14;
        this.bodyPaintMat.metalness = 0.86;
        this._paintLayers(1, 0.07, 0.8);
        this.bodyPaintMat.emissive.set(c.paintColor);
        this.bodyPaintMat.emissiveIntensity = 0.16;
      } else if (c.paintFinish === 'chrome') {
        this.bodyPaintMat.map = null;
        this.bodyPaintMat.roughness = 0.04;
        this.bodyPaintMat.metalness = 0.98;
        this._paintLayers(0.4, 0, 0);
        this.bodyPaintMat.emissive.set('#1e293b');
        this.bodyPaintMat.emissiveIntensity = 0.08;
      } else if (c.paintFinish === 'carbon') {
        this.bodyPaintMat.map = this._carbonTex;
        this.bodyPaintMat.roughness = 0.36;
        this.bodyPaintMat.metalness = 0.42;
        this._paintLayers(1, 0, 0);
        this.bodyPaintMat.emissive.set('#000000');
        this.bodyPaintMat.emissiveIntensity = 0;
      } else {
        // Gloss Metallic (Default)
        this.bodyPaintMat.map = null;
        this.bodyPaintMat.roughness = 0.3;
        this.bodyPaintMat.metalness = 0.55;
        this.bodyPaintMat.emissive.set('#000000');
        this.bodyPaintMat.emissiveIntensity = 0;
        this._paintLayers(1, 0.12, 0);
      }
      this.bodyPaintMat.needsUpdate = true;
    }

    if (this.rimMat) {
      this.rimMat.color.set(c.rimColor);
    }
    if (this.caliperMat) {
      this.caliperMat.color.set(c.caliperColor);
      this.caliperMat.emissive.set(c.caliperColor);
      this.caliperMat.emissiveIntensity = 0.25;
    }
    if (this.glassMat) {
      this.glassMat.opacity = THREE.MathUtils.clamp(c.windowTint, 0.25, 0.96);
    }
    if (this.headMat) {
      this.headMat.color.set(c.underglowColor);
    }
    if (this.underglowMat && this.underglowLight) {
      this.underglowMat.color.set(c.underglowColor);
      this.underglowMat.visible = Boolean(c.underglowEnabled);
      this.underglowLight.color.set(c.underglowColor);
      this.underglowLight.intensity = c.underglowEnabled ? 2.8 : 0;
    }
  }

  getCustoms() {
    return { ...this.physics.customs };
  }

  resetCar() {
    this.partsSystem.resetAllAttached();
    this.flight.resetDamage();
    this.form = 'car';
    this.prevForm = 'car';
    this.transformT = 1.0;
    this.jetBlend = 0.0;
    this.mechaBlend = 0.0;
    this.physics.reset(0, 135, 0);
    this.steering.reset();
    this.facility.resetCones();
    this._syncVisualsFromPhysics();
    this._applyCameraMode();
  }

  warpToDistrict(districtId) {
    const d = DISTRICT_SPAWNS[districtId] || DISTRICT_SPAWNS.hub;
    this.partsSystem.resetAllAttached();
    this.flight.resetDamage();
    // Teleporting always lands you as a plain car (a boat left over from the lake would be beached).
    if (this.boatMode || this.boatWheels) {
      this.boatMode = false; this.boatWheels = false; this.boatBlend = 0; this.boatWheelBlend = 0;
      if (this._boatRestBase != null) { this.physics.restLen = this._boatRestBase; this._boatRestBase = null; }
    }
    this.physics.reset(d.x, d.z, d.yaw);
    this.physics._beachedT = 0; this.physics._loopExitGrace = 0;
    if (this.form === 'jet') this.flight.enterFromVehicle();
    else if (this.form === 'mecha') this.mecha.enterFromVehicle();
    this.steering.reset();
    this._syncVisualsFromPhysics();
    this._applyCameraMode();
    return d.label;
  }

  triggerReassembly() {
    return this.partsSystem.triggerReassemblyNow();
  }

  toggleHeadlights() {
    this.headlightMode = this.headlightMode === 'low' ? 'high' : this.headlightMode === 'high' ? 'off' : 'low';
    this._syncLighting();
    return this.headlightMode;
  }

  toggleTurnSignal(side) {
    this.turnSignal = this.turnSignal === side ? 'off' : side;
    return this.turnSignal;
  }

  _syncLighting() {
    if (!this.headSpotL) return;
    const isHigh = this.headlightMode === 'high';
    const isOff = this.headlightMode === 'off';
    const intensity = isOff ? 0 : isHigh ? 24 : 11;
    const dist = isHigh ? 140 : 65;
    const angle = isHigh ? 0.56 : 0.44;
    this.headSpotL.intensity = intensity;
    this.headSpotR.intensity = intensity;
    this.headSpotL.distance = dist;
    this.headSpotR.distance = dist;
    this.headSpotL.angle = angle;
    this.headSpotR.angle = angle;
    if (this.headMat) {
      this.headMat.color.set(isOff ? '#334155' : isHigh ? '#ffffff' : this.physics.customs.underglowColor || '#e0f2fe');
    }
  }

  _initScene() {
    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color('#0f1a2e');
    this.scene.fog = new THREE.FogExp2('#152238', 0.00028);

    this.camera = new THREE.PerspectiveCamera(
      62,
      window.innerWidth / window.innerHeight,
      0.04,
      9000
    );

    const hemi = new THREE.HemisphereLight('#c7e2ff', '#1e293b', 1.08);
    this.scene.add(hemi);

    const sun = new THREE.DirectionalLight('#fff3e0', 2.05);
    sun.position.set(-140, 180, -160);
    this.scene.add(sun);

    const fill = new THREE.DirectionalLight('#60a5fa', 0.55);
    fill.position.set(160, 95, 140);
    this.scene.add(fill);
  }

  _buildCarRig() {
    this.carRig = new THREE.Group();
    this.scene.add(this.carRig);



    // === INTACT RIGID EXTERIOR CHASSIS (LIVE CUSTOMS MATERIALS, ZERO DESTRUCTION / ZERO SMOKE) ===
    const bodyPaintMat = enhancePaint(new THREE.MeshStandardMaterial({ color: '#1d4ed8', roughness: 0.22, metalness: 0.72 })); // clear-coat + metallic flake
    const trimMat = new THREE.MeshStandardMaterial({ color: '#181e2c', roughness: 0.65, metalness: 0.3 });
    const chromeMat = new THREE.MeshStandardMaterial({ color: '#cbd5e1', roughness: 0.18, metalness: 0.95, envMapIntensity: 2.2 });
    const glassMat = new THREE.MeshStandardMaterial({
      color: '#16233a',
      roughness: 0.06,
      metalness: 0.9,
      envMapIntensity: 2.0,
      transparent: true,
      opacity: 0.86,
    });
    this.bodyPaintMat = bodyPaintMat;
    this.trimMat = trimMat;
    this.chromeMat = chromeMat;
    this.glassMat = glassMat;
    this.brakeLightMat = new THREE.MeshStandardMaterial({
      color: '#ef4444',
      emissive: '#ef4444',
      emissiveIntensity: 0.45,
    });

    // Core articulating chassis pivot (tilts +90 deg upright into Mecha torso during 1.2s transformation!)
    this.carBodyPivot = new THREE.Group();
    this.carRig.add(this.carBodyPivot);

    const lowerTub = new THREE.Mesh(sculptBox(1.66, 0.38, 4.02, { key: 'lowerTub', radius: 0.6, tumble: 0.05, taperFront: 0.1, taperRear: 0.06, crown: 0.08 }), bodyPaintMat);
    lowerTub.position.set(0, 0.04, 0.05);
    this.carBodyPivot.add(lowerTub);

    // === OMNI-PLANAR 6-PLANE DESTRUCTIBLE CAR & SHARED PANELS (FRONT / REAR / LEFT / RIGHT / TOP / BOTTOM) ===
    const hood = new THREE.Mesh(sculptBox(1.62, 0.14, 1.45, { key: 'hood', radius: 0.7, crown: 0.45, taperFront: 0.12, noseDrop: 0.5 }), bodyPaintMat);
    hood.position.set(0, 0.34, -1.40);
    hood.rotation.x = 0.05;
    this.carBodyPivot.add(hood);
    this.partsSystem.registerPart('hood', hood, this.carBodyPivot, { plane: 'top', form: 'all' });

    const frontBumper = new THREE.Mesh(sculptBox(1.82, 0.30, 0.24, { key: 'frontBumper', radius: 0.9, wrap: 0.55, tumble: 0.04 }), trimMat);
    frontBumper.position.set(0, 0.02, -2.14);
    this.carBodyPivot.add(frontBumper);
    this.partsSystem.registerPart('frontBumper', frontBumper, this.carBodyPivot, { plane: 'front', form: 'all' });

    const frontSplitter = new THREE.Mesh(sculptBox(1.88, 0.06, 0.34, { key: 'frontSplitter', radius: 0.9, wrap: 0.35, taperFront: 0.05 }), trimMat);
    frontSplitter.position.set(0, -0.16, -2.18);
    this.carBodyPivot.add(frontSplitter);
    this.partsSystem.registerPart('frontSplitter', frontSplitter, this.carBodyPivot, { plane: 'front', form: 'all' });

    const grille = new THREE.Mesh(sculptBox(1.24, 0.20, 0.10, { key: 'grille', radius: 0.9, wrap: 0.6 }), trimMat);
    grille.position.set(0, 0.16, -2.10);
    this.carBodyPivot.add(grille);
    this.partsSystem.registerPart('grille', grille, this.carBodyPivot, { plane: 'front', form: 'all' });

    const rearBumper = new THREE.Mesh(sculptBox(1.82, 0.30, 0.24, { key: 'rearBumper', radius: 0.9, wrap: -0.55, tumble: 0.04 }), trimMat);
    rearBumper.position.set(0, 0.02, 2.22);
    this.carBodyPivot.add(rearBumper);
    this.partsSystem.registerPart('rearBumper', rearBumper, this.carBodyPivot, { plane: 'rear', form: 'all' });

    const rearDiffuser = new THREE.Mesh(sculptBox(1.68, 0.12, 0.28, { key: 'rearDiffuser', radius: 0.9, wrap: -0.3 }), trimMat);
    rearDiffuser.position.set(0, -0.15, 2.20);
    this.carBodyPivot.add(rearDiffuser);
    this.partsSystem.registerPart('rearDiffuser', rearDiffuser, this.carBodyPivot, { plane: 'rear', form: 'all' });

    const leftDoor = new THREE.Mesh(sculptBox(0.11, 0.46, 1.56, { key: 'leftDoor', radius: 0.6, bulgeX: 0.02, side: -1 }), bodyPaintMat);
    leftDoor.position.set(-0.88, 0.14, 0.08);
    this.carBodyPivot.add(leftDoor);
    this.partsSystem.registerPart('leftDoor', leftDoor, this.carBodyPivot, { plane: 'left', form: 'all' });

    const rightDoor = new THREE.Mesh(sculptBox(0.11, 0.46, 1.56, { key: 'rightDoor', radius: 0.6, bulgeX: 0.02, side: 1 }), bodyPaintMat);
    rightDoor.position.set(0.88, 0.14, 0.08);
    this.carBodyPivot.add(rightDoor);
    this.partsSystem.registerPart('rightDoor', rightDoor, this.carBodyPivot, { plane: 'right', form: 'all' });

    // Front & Rear Fenders (Left & Right Lateral Planes)
    for (const sx of [-1, 1]) {
      const side = sx < 0 ? 'left' : 'right';
      const tag = sx < 0 ? 'L' : 'R';
      const fFender = new THREE.Mesh(sculptBox(0.12, 0.34, 1.05, { key: 'fFender', radius: 0.7, bulgeX: 0.03, side: sx }), bodyPaintMat);
      fFender.position.set(sx * 0.89, 0.18, -1.32);
      this.carBodyPivot.add(fFender);
      this.partsSystem.registerPart(`frontFender${tag}`, fFender, this.carBodyPivot, { plane: side, form: 'all' });

      const rFender = new THREE.Mesh(sculptBox(0.12, 0.34, 1.05, { key: 'rFender', radius: 0.7, bulgeX: 0.035, side: sx }), bodyPaintMat);
      rFender.position.set(sx * 0.89, 0.18, 1.42);
      this.carBodyPivot.add(rFender);
      this.partsSystem.registerPart(`rearFender${tag}`, rFender, this.carBodyPivot, { plane: side, form: 'all' });
    }

    const sideSkirtL = new THREE.Mesh(sculptBox(0.12, 0.14, 2.15, { key: 'sideSkirtL', radius: 0.9, taperFront: 0.3, taperRear: 0.3 }), trimMat);
    sideSkirtL.position.set(-0.90, -0.14, 0.08);
    this.carBodyPivot.add(sideSkirtL);
    this.partsSystem.registerPart('sideSkirtL', sideSkirtL, this.carBodyPivot, { plane: 'left', form: 'all' });

    const sideSkirtR = new THREE.Mesh(sculptBox(0.12, 0.14, 2.15, { key: 'sideSkirtR', radius: 0.9, taperFront: 0.3, taperRear: 0.3 }), trimMat);
    sideSkirtR.position.set(0.90, -0.14, 0.08);
    this.carBodyPivot.add(sideSkirtR);
    this.partsSystem.registerPart('sideSkirtR', sideSkirtR, this.carBodyPivot, { plane: 'right', form: 'all' });

    // Bottom Plane: Underbody Skid Plates & Side Steps!
    const underSkidFront = new THREE.Mesh(smoothBox(1.48, 0.06, 1.65), chromeMat);
    underSkidFront.position.set(0, -0.19, -0.95);
    this.carBodyPivot.add(underSkidFront);
    this.partsSystem.registerPart('underSkidFront', underSkidFront, this.carBodyPivot, { plane: 'bottom', form: 'all' });

    const underSkidRear = new THREE.Mesh(smoothBox(1.48, 0.06, 1.65), chromeMat);
    underSkidRear.position.set(0, -0.19, 1.05);
    this.carBodyPivot.add(underSkidRear);
    this.partsSystem.registerPart('underSkidRear', underSkidRear, this.carBodyPivot, { plane: 'bottom', form: 'all' });

    for (const sx of [-1, 1]) {
      const tag = sx < 0 ? 'L' : 'R';
      const step = new THREE.Mesh(smoothBox(0.18, 0.05, 1.65), trimMat);
      step.position.set(sx * 0.96, -0.20, 0.05);
      this.carBodyPivot.add(step);
      this.partsSystem.registerPart(`sideStep${tag}`, step, this.carBodyPivot, { plane: 'bottom', form: 'all' });
    }

    const headMat = new THREE.MeshBasicMaterial({ color: '#e0f2fe' });
    this.headMat = headMat;
    this.reverseLightMat = new THREE.MeshStandardMaterial({ color: '#f8fafc', emissive: '#ffffff', emissiveIntensity: 0.0 });
    this.signalLeftMat = new THREE.MeshStandardMaterial({ color: '#f59e0b', emissive: '#f59e0b', emissiveIntensity: 0.08 });
    this.signalRightMat = new THREE.MeshStandardMaterial({ color: '#f59e0b', emissive: '#f59e0b', emissiveIntensity: 0.08 });

    for (const sx of [-0.66, 0.66]) {
      const sideTag = sx < 0 ? 'L' : 'R';
      const hl = new THREE.Mesh(sculptBox(0.32, 0.12, 0.10, { key: 'hl', radius: 0.9, wrap: 0.25 }), headMat);
      hl.position.set(sx, 0.18, -2.11);
      this.carBodyPivot.add(hl);
      this.partsSystem.registerPart(`headlight${sideTag}`, hl, this.carBodyPivot, { plane: 'front', form: 'all' });

      const sigMat = sx < 0 ? this.signalLeftMat : this.signalRightMat;
      const fSig = new THREE.Mesh(smoothBox(0.14, 0.08, 0.08), sigMat);
      fSig.position.set(sx * 1.24, 0.18, -2.11);
      const rSig = new THREE.Mesh(smoothBox(0.14, 0.09, 0.08), sigMat);
      rSig.position.set(sx * 1.24, 0.24, 2.21);
      const revL = new THREE.Mesh(smoothBox(0.16, 0.09, 0.08), this.reverseLightMat);
      revL.position.set(sx * 0.48, 0.24, 2.21);
      this.carBodyPivot.add(fSig, rSig, revL);
      (this._stockSignals ||= []).push(fSig, rSig, revL);
    }

    // Functional High-Beam / Low-Beam Headlight SpotLights!
    const headTargetL = new THREE.Object3D();
    headTargetL.position.set(-0.66, -0.4, -22);
    const headTargetR = new THREE.Object3D();
    headTargetR.position.set(0.66, -0.4, -22);
    this.headSpotL = new THREE.SpotLight('#e0f2fe', 11, 65, 0.44, 0.45, 1.2);
    this.headSpotL.position.set(-0.66, 0.22, -2.12);
    this.headSpotL.target = headTargetL;
    this.headSpotR = new THREE.SpotLight('#e0f2fe', 11, 65, 0.44, 0.45, 1.2);
    this.headSpotR.position.set(0.66, 0.22, -2.12);
    this.headSpotR.target = headTargetR;
    this.carBodyPivot.add(this.headSpotL, headTargetL, this.headSpotR, headTargetR);

    // Clean Emissive Underglow Neon Strips + Point Light (Zero Smoke Particles!)
    this.underglowMat = new THREE.MeshBasicMaterial({ color: '#38bdf8' });
    const ugL = new THREE.Mesh(smoothBox(0.06, 0.03, 3.2), this.underglowMat);
    ugL.position.set(-0.84, -0.17, 0.05);
    const ugR = new THREE.Mesh(smoothBox(0.06, 0.03, 3.2), this.underglowMat);
    ugR.position.set(0.84, -0.17, 0.05);
    const ugF = new THREE.Mesh(smoothBox(1.56, 0.03, 0.06), this.underglowMat);
    ugF.position.set(0, -0.17, -1.96);
    const ugB = new THREE.Mesh(smoothBox(1.56, 0.03, 0.06), this.underglowMat);
    ugB.position.set(0, -0.17, 2.08);
    this.underglowLight = new THREE.PointLight('#38bdf8', 2.8, 6.5);
    this.underglowLight.position.set(0, -0.22, 0.05);
    this.carBodyPivot.add(ugL, ugR, ugF, ugB, this.underglowLight);

    // Clean Twin Emissive Blue Nitrous Exhaust Flame Cones (zero smoke particles!)
    this.nosFlames = [];
    const flameMat = new THREE.MeshBasicMaterial({ color: '#38bdf8', transparent: true, opacity: 0.88 });
    for (const sx of [-0.46, 0.46]) {
      const cone = new THREE.Mesh(new THREE.ConeGeometry(0.11, 0.85, 10), flameMat);
      cone.rotation.x = Math.PI / 2;
      cone.position.set(sx, -0.02, 2.74);
      cone.visible = false;
      this.carBodyPivot.add(cone);
      this.nosFlames.push(cone);
    }

    const trunkLid = new THREE.Mesh(sculptBox(1.66, 0.22, 0.95, { key: 'trunkLid', radius: 0.7, crown: 0.3, taperRear: 0.12, tumble: 0.04 }), bodyPaintMat);
    trunkLid.position.set(0, 0.36, 1.72);
    this.trunkLid = trunkLid;
    this.carBodyPivot.add(trunkLid);
    this.partsSystem.registerPart('trunkLid', trunkLid, this.carBodyPivot, { plane: 'rear', form: 'all' });

    const spoilerGroup = new THREE.Group();
    this.spoilerGroup = spoilerGroup;
    spoilerGroup.position.set(0, 0.62, 2.08);
    const spoilerWing = new THREE.Mesh(sculptBox(1.76, 0.06, 0.26, { key: 'spoilerWing', radius: 0.5, airfoil: 0.25, wrap: 0.25 }), trimMat);
    spoilerGroup.add(spoilerWing);
    for (const sx of [-0.6, 0.6]) {
      const sideTag = sx < 0 ? 'L' : 'R';
      const strut = new THREE.Mesh(smoothBox(0.08, 0.2, 0.14), trimMat);
      strut.position.set(sx, -0.10, -0.03);
      spoilerGroup.add(strut);
      const tail = new THREE.Mesh(sculptBox(0.34, 0.12, 0.09, { key: 'tail', radius: 0.9, wrap: -0.3 }), this.brakeLightMat);
      tail.position.set(sx * 1.05, 0.24, 2.21);
      this.carBodyPivot.add(tail);
      this.partsSystem.registerPart(`taillight${sideTag}`, tail, this.carBodyPivot, { plane: 'rear', form: 'all' });
    }
    this.carBodyPivot.add(spoilerGroup);
    this.partsSystem.registerPart('spoiler', spoilerGroup, this.carBodyPivot, { plane: 'rear', form: 'all' });

    // === INDIVIDUALLY DETACHABLE WINDOWS (Windshield/Canopy, Rear, Left, Right) + ROOF PANEL ===
    this.exteriorRoofGroup = new THREE.Group();
    const windshield = new THREE.Mesh(sculptBox(1.48, 0.62, 0.05, { key: 'windshield', radius: 0.9, bulgeZ: -0.09, tumble: 0.1 }), glassMat);
    windshield.position.set(0, 0.62, -0.66);
    windshield.rotation.x = 0.56;
    const rearWindow = new THREE.Mesh(sculptBox(1.48, 0.60, 0.05, { key: 'rearWindow', radius: 0.9, bulgeZ: 0.09, tumble: 0.1 }), glassMat);
    rearWindow.position.set(0, 0.62, 1.12);
    rearWindow.rotation.x = -0.52;
    const leftWindow = new THREE.Mesh(sculptBox(0.05, 0.48, 1.56, { key: 'leftWindow', radius: 0.9, bulgeX: 0.03, side: -1, taperFront: 0.0 }), glassMat);
    leftWindow.position.set(-0.76, 0.62, 0.22);
    const rightWindow = new THREE.Mesh(sculptBox(0.05, 0.48, 1.56, { key: 'rightWindow', radius: 0.9, bulgeX: 0.03, side: 1 }), glassMat);
    rightWindow.position.set(0.76, 0.62, 0.22);
    const roofCap = new THREE.Mesh(sculptBox(1.50, 0.08, 1.46, { key: 'roofCap', radius: 0.9, crown: 0.9, tumble: 0.06, taperFront: 0.06, taperRear: 0.08 }), bodyPaintMat);
    roofCap.position.set(0, 0.91, 0.25);

    this.exteriorRoofGroup.add(windshield, rearWindow, leftWindow, rightWindow, roofCap);
    this.carBodyPivot.add(this.exteriorRoofGroup);

    this.partsSystem.registerPart('windshield', windshield, this.exteriorRoofGroup, { plane: 'top', form: 'all' });
    this.partsSystem.registerPart('rearWindow', rearWindow, this.exteriorRoofGroup, { plane: 'top', form: 'all' });
    this.partsSystem.registerPart('leftWindow', leftWindow, this.exteriorRoofGroup, { plane: 'left', form: 'all' });
    this.partsSystem.registerPart('rightWindow', rightWindow, this.exteriorRoofGroup, { plane: 'right', form: 'all' });
    this.partsSystem.registerPart('roofCap', roofCap, this.exteriorRoofGroup, { plane: 'top', form: 'all' });

    // === 4 COMPLETE INDIVIDUALLY DETACHABLE WHEELS (Tire + Rim + Spokes + Hubcap!) ===
    this.wheelVisuals = [];
    const tireMat = new THREE.MeshStandardMaterial({ color: '#11161f', roughness: 0.88, metalness: 0.08 });
    const rimMat = new THREE.MeshStandardMaterial({ color: '#94a3b8', roughness: 0.26, metalness: 0.84 });
    const caliperMat = new THREE.MeshStandardMaterial({ color: '#ef4444', emissive: '#ef4444', emissiveIntensity: 0.25, roughness: 0.35, metalness: 0.5 });
    const spokeAccentMat = new THREE.MeshStandardMaterial({ color: '#38bdf8', roughness: 0.35, metalness: 0.6 });
    this.rimMat = rimMat;
    this.caliperMat = caliperMat;

    for (let i = 0; i < 4; i++) {
      const wPhys = this.physics.wheels[i];
      const steerPivot = new THREE.Group();
      steerPivot.position.set(wPhys.localMount.x, wPhys.hubLocalY, wPhys.localMount.z);

      // Non-spinning brake caliper & rotor hub (stays visible on chassis when wheel detaches!)
      const caliper = new THREE.Mesh(smoothBox(0.24, 0.15, 0.11), caliperMat);
      caliper.position.set(wPhys.localMount.x < 0 ? -0.04 : 0.04, 0.02, wPhys.isFront ? 0.11 : -0.11);
      const rotor = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.18, 0.05, 28), chromeMat);
      rotor.rotation.z = Math.PI / 2;
      steerPivot.add(caliper, rotor);

      const spinGroup = new THREE.Group();
      steerPivot.add(spinGroup);

      // Complete detachable wheel assembly (tire + rim + spokes + hubcap detach together as 1 physical wheel!)
      const wheelAssembly = new THREE.Group();
      const tire = new THREE.Mesh(
        new THREE.CylinderGeometry(this.physics.wheelRadius, this.physics.wheelRadius, 0.27, 28),
        tireMat
      );
      tire.rotation.z = Math.PI / 2;
      const rim = new THREE.Mesh(new THREE.CylinderGeometry(0.21, 0.21, 0.28, 28), rimMat);
      rim.rotation.z = Math.PI / 2;
      const spoke1 = new THREE.Mesh(smoothBox(0.29, 0.36, 0.05), spokeAccentMat);
      const spoke2 = new THREE.Mesh(smoothBox(0.29, 0.05, 0.36), chromeMat);
      const hubcap = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.18, 0.04, 28), chromeMat);
      hubcap.rotation.z = Math.PI / 2;
      hubcap.position.set(wPhys.localMount.x < 0 ? -0.15 : 0.15, 0, 0);

      wheelAssembly.add(tire, rim, spoke1, spoke2, hubcap);
      spinGroup.add(wheelAssembly);
      this.partsSystem.registerPart(`wheel_${wPhys.id}`, wheelAssembly, spinGroup, {
        wheelIndex: i,
        plane: wPhys.localMount.x < 0 ? 'left' : 'right',
        form: 'car',
      });

      this.carBodyPivot.add(steerPivot);
      this.wheelVisuals.push({ steerPivot, spinGroup });
    }

    // === COCKPIT INTERIOR + INTERACTIVE 3D CONSOLE BUTTONS ===
    this.cockpitOnlyGroup = new THREE.Group();
    this.carRig.add(this.cockpitOnlyGroup);

    const dashBody = new THREE.Mesh(smoothBox(1.62, 0.36, 0.62), trimMat);
    dashBody.position.set(0, 0.26, -0.72);
    this.cockpitOnlyGroup.add(dashBody);

    const bezel = new THREE.Mesh(smoothBox(0.46, 0.15, 0.08), trimMat);
    bezel.position.set(0, 0.465, -0.63); // whole cluster sits inside the upper opening of the wheel
    bezel.rotation.x = -0.14;
    this.cockpitOnlyGroup.add(bezel);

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
    clusterScreen.position.set(0, 0.468, -0.586); // seen through the upper half of the wheel, clear of the rim from both seat views
    clusterScreen.rotation.x = -0.14;
    this.cockpitOnlyGroup.add(clusterScreen);

    // A-pillars & roof header
    const pillarGeo = smoothBox(0.068, 0.78, 0.08);
    const leftPillar = new THREE.Mesh(pillarGeo, trimMat);
    leftPillar.position.set(-0.76, 0.76, -0.64);
    leftPillar.rotation.set(0.55, 0, -0.18);
    const rightPillar = new THREE.Mesh(pillarGeo, trimMat);
    rightPillar.position.set(0.76, 0.76, -0.64);
    rightPillar.rotation.set(0.55, 0, 0.18);
    const roofHeader = new THREE.Mesh(smoothBox(1.66, 0.08, 0.14), trimMat);
    roofHeader.position.set(0, 1.10, -0.32);
    this.cockpitOnlyGroup.add(leftPillar, rightPillar, roofHeader);

    for (const sx of [-0.90, 0.90]) {
      const sideTag = sx < 0 ? 'L' : 'R';
      const housing = new THREE.Mesh(sculptBox(0.16, 0.095, 0.08, { key: 'housing', radius: 0.9, taperFront: 0.3 }), bodyPaintMat);
      housing.position.set(sx, 0.52, -0.68);
      this.carBodyPivot.add(housing);
      this.partsSystem.registerPart(`mirror${sideTag}`, housing, this.carBodyPivot, {
        plane: sx < 0 ? 'left' : 'right',
        form: 'all',
      });
    }

    this._buildCockpitConsoleButtons(trimMat);
    this._buildSteeringWheel();
    this._applyCameraMode();
    this._renderDashboard({ wheelAngleDeg: 0, flDeg: 0, frDeg: 0, activeSource: 'CENTER' });
  }

  /**
   * Form 2 Deployable Aerodynamic Jet Fighter Sub-Assemblies:
   *   - Retractable Swept Wings + Articulated Ailerons + Wingtips (Left/Right planes -> asymmetric drag on loss!)
   *   - Twin Horizontal Stabilizers (Elevators) + Vertical Tail Stabilizer & Rudder (Top plane)
   *   - Nose Cone (Front plane) + Twin Afterburner Turbine Nozzles (Rear plane) + Retractable Tricycle Gear (Bottom plane)
   */
  _buildJetSubAssemblies() {
    this.jetGroup = new THREE.Group();
    this.jetGroup.visible = false;
    this.carRig.add(this.jetGroup);

    const paint = this.bodyPaintMat;
    const trim = this.trimMat;
    const chrome = this.chromeMat;
    const accentMat = new THREE.MeshStandardMaterial({ color: '#38bdf8', emissive: '#0284c7', emissiveIntensity: 0.45, roughness: 0.3, metalness: 0.6 });

    // Front Plane: Aerodynamic Nose Cone
    this.jetNosePivot = new THREE.Group();
    this.jetNosePivot.position.set(0, 0.06, -2.05);
    const noseCone = new THREE.Mesh(new THREE.ConeGeometry(0.68, 2.25, 28), paint);
    this.jetNoseCone = noseCone;
    noseCone.rotation.x = -Math.PI / 2;
    noseCone.position.set(0, 0, -1.05);
    this.jetNosePivot.add(noseCone);
    this.jetGroup.add(this.jetNosePivot);
    this.partsSystem.registerPart('jetNoseCone', noseCone, this.jetNosePivot, {
      plane: 'front', form: 'jet',
      onDetachChange: (lost) => this.flight.setDamageFlag('noseLost', lost),
    });

    // Left & Right Lateral Planes: Retractable Swept Delta Wings + Articulated Ailerons + Wingtips
    this.jetWingPivots = {};
    this.jetAilerons = {};
    for (const sx of [-1, 1]) {
      const side = sx < 0 ? 'left' : 'right';
      const tag = sx < 0 ? 'L' : 'R';
      const pivot = new THREE.Group();
      pivot.position.set(sx * 0.85, 0.12, 0.15);

      const wingAssembly = new THREE.Group();
      const wingMain = new THREE.Mesh(sculptBox(3.45, 0.10, 1.55, { key: 'wingMain', radius: 0.5, airfoil: 0.18 }), paint);
      wingMain.position.set(sx * 1.72, 0, 0.32);
      wingMain.rotation.y = sx * -0.34;
      const wingStripe = new THREE.Mesh(smoothBox(3.35, 0.11, 0.14), accentMat);
      wingStripe.position.set(sx * 1.72, 0.01, -0.32);
      wingStripe.rotation.y = sx * -0.34;

      const aileron = new THREE.Mesh(sculptBox(1.45, 0.07, 0.34, { key: 'aileron', radius: 0.5, airfoil: 0.25 }), trim);
      aileron.position.set(sx * 2.25, 0, 1.12);
      aileron.rotation.y = sx * -0.28;
      this.jetAilerons[side] = aileron;

      const wingtip = new THREE.Mesh(sculptBox(0.14, 0.42, 0.92, { key: 'wingtip', radius: 0.6, airfoil: 0.2, airfoilAxis: 'x', sweep: 0.18 }), accentMat);
      wingtip.position.set(sx * 3.38, 0.18, 0.86);

      wingAssembly.add(wingMain, wingStripe, aileron, wingtip);
      // Wing gun pod under each wing: folds down out of the wing when that side's blaster (Q / E) is deployed.
      const gun = new THREE.Group();
      const gunMat = new THREE.MeshStandardMaterial({ color: '#334155', metalness: 0.85, roughness: 0.3 });
      const pod = new THREE.Mesh(new THREE.CylinderGeometry(0.13, 0.16, 1.5, 12), gunMat); pod.rotation.x = Math.PI / 2;
      const barrel = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, 0.9, 8), gunMat); barrel.rotation.x = Math.PI / 2; barrel.position.z = -1.1;
      const muzzle = new THREE.Mesh(new THREE.TorusGeometry(0.07, 0.025, 6, 14), new THREE.MeshBasicMaterial({ color: '#38bdf8' })); muzzle.position.z = -1.56;
      gun.add(pod, barrel, muzzle);
      gun.position.set(sx * 1.55, -0.12, 0.05);
      gun.scale.setScalar(0.001);
      wingAssembly.add(gun);
      (this.jetWingGuns ||= {})[side] = gun;
      pivot.add(wingAssembly);
      (this.jetWingAssemblies ||= {})[side] = wingAssembly;
      this.jetGroup.add(pivot);
      this.jetWingPivots[side] = pivot;

      this.partsSystem.registerPart(`jetWing${tag}`, wingAssembly, pivot, {
        plane: side, form: 'jet',
        onDetachChange: (lost) => this.flight.setDamageFlag(side === 'left' ? 'leftWingLost' : 'rightWingLost', lost),
      });
    }

    // Top Plane: Vertical Tail Stabilizer & Articulated Rudder
    this.jetTailPivot = new THREE.Group();
    this.jetTailPivot.position.set(0, 0.42, 1.85);
    const tailAssembly = new THREE.Group();
    const vFin = new THREE.Mesh(sculptBox(0.12, 1.65, 1.35, { key: 'vFin', radius: 0.6, airfoil: 0.16, airfoilAxis: 'x', sweep: 0.42 }), paint);
    vFin.position.set(0, 0.82, 0.18);
    vFin.rotation.x = -0.28;
    const rudder = new THREE.Mesh(sculptBox(0.10, 1.35, 0.44, { key: 'rudder', radius: 0.6, airfoil: 0.25, airfoilAxis: 'x', sweep: 0.3 }), trim);
    rudder.position.set(0, 0.82, 0.88);
    this.jetRudder = rudder;
    tailAssembly.add(vFin, rudder);
    this.jetTailPivot.add(tailAssembly);
    this.jetTailAssembly = tailAssembly;
    this.jetGroup.add(this.jetTailPivot);
    this.partsSystem.registerPart('jetTailFin', tailAssembly, this.jetTailPivot, {
      plane: 'top', form: 'jet',
      onDetachChange: (lost) => this.flight.setDamageFlag('tailLost', lost),
    });

    // Rear Plane: Twin Horizontal Stabilizers (Elevators) + Twin Afterburner Turbine Nozzles
    this.jetElevators = [];
    this.jetAfterburnerCones = [];
    const abMat = new THREE.MeshBasicMaterial({ color: '#38bdf8', transparent: true, opacity: 0.92 });
    const abCoreMat = new THREE.MeshBasicMaterial({ color: '#fbbf24', transparent: true, opacity: 0.95 });
    for (const sx of [-1, 1]) {
      const tag = sx < 0 ? 'L' : 'R';
      const stabPivot = new THREE.Group();
      stabPivot.position.set(sx * 0.88, 0.22, 2.02);
      const stab = new THREE.Mesh(sculptBox(1.45, 0.08, 0.68, { key: 'stab', radius: 0.5, airfoil: 0.2 }), trim);
      stab.position.set(sx * 0.72, 0, 0.12);
      stab.rotation.y = sx * -0.22;
      stabPivot.add(stab);
      this.jetGroup.add(stabPivot);
      this.jetElevators.push(stabPivot);
      this.partsSystem.registerPart(`jetStab${tag}`, stab, stabPivot, { plane: 'rear', form: 'jet' });

      const nozPivot = new THREE.Group();
      nozPivot.position.set(sx * 0.48, 0.04, 2.25);
      const nozzle = new THREE.Mesh(new THREE.CylinderGeometry(0.26, 0.32, 0.72, 28), chrome);
      nozzle.rotation.x = Math.PI / 2;
      nozzle.position.set(0, 0, 0.28);
      nozPivot.add(nozzle);

      const abOuter = new THREE.Mesh(new THREE.ConeGeometry(0.24, 2.1, 12), abMat);
      abOuter.rotation.x = Math.PI / 2;
      abOuter.position.set(0, 0, 1.55);
      const abInner = new THREE.Mesh(new THREE.ConeGeometry(0.13, 1.25, 10), abCoreMat);
      abInner.rotation.x = Math.PI / 2;
      abInner.position.set(0, 0, 1.15);
      abOuter.add(abInner);
      abOuter.visible = false;
      nozPivot.add(abOuter);
      this.jetAfterburnerCones.push(abOuter);

      this.jetGroup.add(nozPivot);
      this.partsSystem.registerPart(`jetNozzle${tag}`, nozzle, nozPivot, { plane: 'rear', form: 'jet' });
    }

    // Bottom Plane: Retractable 3-Point Tricycle Landing Gear Struts (G Key!)
    this.jetGearVisuals = [];
    const gearSpecs = [
      { id: 'nose',  flag: 'gearNoseLost',  pos: [ 0.00, -0.18, -2.05] },
      { id: 'left',  flag: 'gearLeftLost',  pos: [-1.38, -0.18,  0.62] },
      { id: 'right', flag: 'gearRightLost', pos: [ 1.38, -0.18,  0.62] },
    ];
    const gearTireMat = new THREE.MeshStandardMaterial({ color: '#0f172a', roughness: 0.9 });
    for (const gs of gearSpecs) {
      const gPivot = new THREE.Group();
      gPivot.position.set(gs.pos[0], gs.pos[1], gs.pos[2]);
      const strutGroup = new THREE.Group();
      // Oleo strut: painted outer cylinder over a chrome sliding piston, torque (scissor) links,
      // axle fork, a tyre with a hub, and a gear door that folds with the leg.
      const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.085, 0.08, 0.38, 24), this.trimMat);
      leg.position.set(0, -0.19, 0);
      const piston = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.055, 0.32, 20), chrome);
      piston.position.set(0, -0.48, 0);
      const linkA = new THREE.Mesh(new THREE.BoxGeometry(0.03, 0.2, 0.04), this.trimMat);
      linkA.position.set(0, -0.32, -0.1); linkA.rotation.x = 0.55;
      const linkB = new THREE.Mesh(new THREE.BoxGeometry(0.03, 0.2, 0.04), this.trimMat);
      linkB.position.set(0, -0.5, -0.1); linkB.rotation.x = -0.55;
      const fork = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.06, 0.08), this.trimMat);
      fork.position.set(0, -0.63, 0);
      const wheel = new THREE.Mesh(new THREE.CylinderGeometry(0.17, 0.17, 0.14, 32), gearTireMat);
      wheel.rotation.z = Math.PI / 2;
      wheel.position.set(0, -0.64, 0);
      const hubCap = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.08, 0.15, 20), chrome);
      hubCap.rotation.z = Math.PI / 2; hubCap.position.copy(wheel.position);
      const door = new THREE.Mesh(new THREE.BoxGeometry(0.02, 0.42, 0.34), this.trimMat);
      door.position.set(gs.id === 'nose' ? 0.16 : Math.sign(gs.pos[0]) * 0.2, -0.2, 0);
      strutGroup.add(leg, piston, linkA, linkB, fork, wheel, hubCap, door);
      gPivot.add(strutGroup);
      this.jetGroup.add(gPivot);
      this.jetGearVisuals.push({ id: gs.id, pivot: gPivot, strutGroup });
      this.partsSystem.registerPart(`landingGear_${gs.id}`, strutGroup, gPivot, {
        plane: 'bottom', form: 'jet',
        onDetachChange: (lost) => this.flight.setDamageFlag(gs.flag, lost),
      });
    }
  }

  /**
   * Form 3 Articulated Bipedal Transformer Mecha Sub-Assemblies:
   *   - Hydraulic IK Legs (Hip, Thigh, Knee, Shin, Calf Thruster, Ankle, Wide Hydraulic Foot)
   *   - Armored Chest Core, Glowing Head Sensor Visor (Top Plane), Dorsal Jump-Jets
   *   - Articulated Shoulder Pauldrons, Upper Arms, Forearm Plates (Left/Right Planes) & 5-Finger Articulated Mecha Hands!
   */
  /** A small tyre + rim used on the mecha's shoulders and ankles. Axis along Y (rotate to place). */
  /** Same breakage rules for every model and form: each listed piece can be knocked off and recalled with H. */
  _registerBreakables(list, parent, prefix, form) {
    list.forEach((m, k) => {
      const p = m.position;
      const plane = p.z < -1.2 ? 'front' : p.z > 1.2 ? 'rear' : p.y > 0.9 ? 'top' : p.x < -0.5 ? 'left' : p.x > 0.5 ? 'right' : 'top';
      this.partsSystem.registerPart(`${prefix}${k}`, m, m.parent || parent, { plane, form, thresholdDv: 8, gate: parent });
    });
  }

  /** Plays the plate-swarm transformation around any change of look (model swaps included). */
  _swarmAround(change, color = '#a3e635') {
    this.swarm ||= new TransformSwarm(this.scene);
    const keep = [this.camera, this.cockpitOnlyGroup].filter(Boolean);
    let src = [];
    try { this.swarm._restore(); src = this.swarm.sample(this.carRig, keep); } catch (e) { src = []; }
    const out = change();
    try {
      this._syncVisualsFromPhysics();
      const dst = this.swarm.sample(this.carRig, keep), holo = this.swarm.sample(this.carRig, keep, 700);
      if (src.length && dst.length) this.swarm.start(src, dst, color, holo);
    } catch (e) { /* ignore */ }
    return out;
  }

  /** Hydraulic ram: chrome rod sliding out of a dark cylinder, length L along Y. */
  _mechaPiston(L) {
    const g = new THREE.Group();
    this._pistonBodyMat ||= new THREE.MeshStandardMaterial({ color: '#1f2937', roughness: 0.5, metalness: 0.6 });
    const body = new THREE.Mesh(new THREE.CylinderGeometry(0.065, 0.065, L * 0.55, 10), this._pistonBodyMat);
    body.position.y = L * 0.22;
    const rod = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.035, L * 0.6, 8), this.chromeMat);
    rod.position.y = -L * 0.2;
    g.add(body, rod);
    return g;
  }

  _mechaWheel(r, w, joint = false) {
    const g = new THREE.Group();
    if (joint) {
      // Joint wheel: thick tyre, deep dish rim, centre hub cap and lug nuts.
      this._mechaHubMat ||= new THREE.MeshStandardMaterial({ color: '#94a3b8', roughness: 0.35, metalness: 0.9 });
      const hub = new THREE.Mesh(new THREE.CylinderGeometry(r * 0.28, r * 0.32, w * 1.25, 14), this._mechaHubMat);
      g.add(hub);
      for (let k = 0; k < 5; k++) {
        const a = (k / 5) * Math.PI * 2;
        const lug = new THREE.Mesh(new THREE.CylinderGeometry(r * 0.05, r * 0.05, w * 1.35, 6), this._mechaHubMat);
        lug.position.set(Math.cos(a) * r * 0.2, 0, Math.sin(a) * r * 0.2);
        g.add(lug);
      }
    }
    this._mechaTyreMat ||= new THREE.MeshStandardMaterial({ color: '#111827', roughness: 0.9 });
    this._mechaRimMat ||= new THREE.MeshStandardMaterial({ color: '#cbd5e1', roughness: 0.3, metalness: 0.85 });
    const tyre = new THREE.Mesh(new THREE.TorusGeometry(r * 0.78, r * 0.24, 10, 24), this._mechaTyreMat);
    tyre.rotation.x = Math.PI / 2;
    const rim = new THREE.Mesh(new THREE.CylinderGeometry(r * 0.6, r * 0.6, w * 0.7, 16), this._mechaRimMat);
    g.add(tyre, rim);
    for (let k = 0; k < 5; k++) {
      const spoke = new THREE.Mesh(new THREE.BoxGeometry(r * 1.0, w * 0.8, r * 0.12), this._mechaRimMat);
      spoke.rotation.y = (k / 5) * Math.PI;
      g.add(spoke);
    }
    return g;
  }

  _buildMechaSubAssemblies() {
    this.mechaGroup = new THREE.Group();
    this.mechaGroup.visible = false;
    this.carRig.add(this.mechaGroup);

    const paint = this.bodyPaintMat;
    const trim = this.trimMat;
    const chrome = this.chromeMat;
    const visorMat = new THREE.MeshStandardMaterial({ color: '#38bdf8', emissive: '#38bdf8', emissiveIntensity: 1.5, roughness: 0.12 });
    const thrusterMat = new THREE.MeshBasicMaterial({ color: '#38bdf8', transparent: true, opacity: 0.9 });

    // Pelvis & Articulated Upper Torso Group
    this.mechaPelvis = new THREE.Group();
    this.mechaGroup.add(this.mechaPelvis);
    const pelvisBlock = new THREE.Mesh(sculptBox(1.55, 0.44, 0.92, { key: 'pelvisBlock', radius: 0.7, bottomTaper: 0.18 }), trim);
    this.mechaPelvis.add(pelvisBlock);

    this.mechaTorso = new THREE.Group();
    this.mechaTorso.position.set(0, 0.35, 0);
    this.mechaPelvis.add(this.mechaTorso);

    // Armored Chest Core
    const chestArmor = new THREE.Mesh(sculptBox(1.88, 1.38, 1.08, { key: 'chestArmor', radius: 0.4, bottomTaper: 0.2, crown: 0.05 }), paint);
    chestArmor.position.set(0, 0.85, -0.04);
    const reactorCore = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.24, 0.14, 28), visorMat);
    reactorCore.rotation.x = Math.PI / 2;
    reactorCore.position.set(0, 0.96, -0.56);
    this.mechaTorso.add(chestArmor, reactorCore);
    // Endoskeleton under the armour: stays put when the chest plating is blown off.
    const frameMat = new THREE.MeshStandardMaterial({ color: '#2b3340', roughness: 0.5, metalness: 0.8 });
    const spine = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.18, 1.25, 16), frameMat);
    const collar = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.08, 1.5, 12), frameMat);
    collar.rotation.z = Math.PI / 2;
    collar.position.y = 0.5;
    const ribs = new THREE.Mesh(new THREE.TorusGeometry(0.42, 0.05, 8, 24, Math.PI), frameMat);
    ribs.position.y = 0.05;
    this.mechaTorso.add(spine, collar, ribs);
    this.partsSystem.registerPart('mechaChest', chestArmor, this.mechaTorso, { plane: 'front', form: 'mecha', thresholdDv: 9 });
    // Raised ridges across the chest plate and twin abdominal rams (servo look).
    for (let k = 0; k < 4; k++) {
      const ridge = new THREE.Mesh(new THREE.BoxGeometry(1.5 - k * 0.18, 0.06, 0.08), chrome);
      ridge.position.set(0, 1.25 - k * 0.2, -0.6);
      this.mechaTorso.add(ridge);
    }
    for (const ax of [-0.36, 0.36]) {
      const ab = this._mechaPiston(0.62);
      ab.position.set(ax, 0.1, -0.42);
      this.mechaTorso.add(ab);
    }

    // Top Plane: Head Sensor Helmet + Glowing Visor
    this.mechaHeadPivot = new THREE.Group();
    this.mechaHeadPivot.position.set(0, 1.65, -0.05);
    const headUnit = new THREE.Group();
    const helmet = new THREE.Mesh(sculptBox(0.62, 0.56, 0.66, { key: 'helmet', radius: 0.7, crown: 0.15, bottomTaper: 0.12, taperFront: 0.12 }), paint);
    const visor = new THREE.Mesh(sculptBox(0.54, 0.18, 0.10, { key: 'visor', radius: 0.9, wrap: 0.45 }), visorMat);
    visor.position.set(0, 0.04, -0.32);
    const crest = new THREE.Mesh(sculptBox(0.10, 0.24, 0.54, { key: 'crest', radius: 0.8, airfoil: 0.3, airfoilAxis: 'x', sweep: 0.12 }), chrome);
    crest.position.set(0, 0.34, 0.02);
    headUnit.add(helmet, visor, crest);
    // Eyes: two bright lenses with dark rims, set into the visor so every look has a face.
    const eyeMat = new THREE.MeshStandardMaterial({ color: '#e0f7ff', emissive: '#7dd3fc', emissiveIntensity: 3.2, roughness: 0.05 });
    const eyeRimMat = new THREE.MeshStandardMaterial({ color: '#0b1220', roughness: 0.4, metalness: 0.6 });
    this.mechaEyes = [];
    for (const ex of [-1, 1]) {
      const rim = new THREE.Mesh(new THREE.CylinderGeometry(0.068, 0.068, 0.03, 20), eyeRimMat);
      rim.rotation.x = Math.PI / 2;
      rim.position.set(ex * 0.13, 0.045, -0.385);
      const lens = new THREE.Mesh(new THREE.SphereGeometry(0.05, 18, 12, 0, Math.PI * 2, 0, Math.PI / 2), eyeMat);
      lens.rotation.x = -Math.PI / 2;
      lens.scale.set(1, 0.45, 1);
      lens.position.set(ex * 0.13, 0.045, -0.398);
      rim.name = 'mechaEyeRim'; lens.name = 'mechaEye';
      headUnit.add(rim, lens);
      this.mechaEyes.push(rim, lens);
    }
    // Swept, pointed fins at the sides of the helmet ("ears").
    for (const ex of [-1, 1]) {
      const finGeo = new THREE.ConeGeometry(0.09, 0.46, 4);
      finGeo.rotateZ(ex * 0.5).rotateX(0.35);
      const fin = new THREE.Mesh(finGeo, chrome);
      fin.position.set(ex * 0.36, 0.2, 0.06);
      const finBase = new THREE.Mesh(sculptBox(0.1, 0.22, 0.22, { radius: 0.7 }), paint);
      finBase.position.set(ex * 0.33, 0.02, 0.04);
      headUnit.add(fin, finBase);
    }
    this.mechaHeadPivot.add(headUnit);
    this.mechaTorso.add(this.mechaHeadPivot);
    this.partsSystem.registerPart('mechaVisor', headUnit, this.mechaHeadPivot, { plane: 'top', form: 'mecha' });

    // The car's two doors fold onto the back like wings, windows and handles still on them.
    this.mechaDoorWings = [];
    for (const dx of [-1, 1]) {
      const pivot = new THREE.Group();
      pivot.position.set(dx * 0.42, 1.38, 0.56);
      pivot.rotation.set(0.18, dx * 0.35, dx * -0.42);
      const door = new THREE.Mesh(sculptBox(0.1, 0.82, 1.22, { key: 'door', radius: 0.5, crown: 0.1 }), paint);
      door.position.set(dx * 0.05, 0.25, 0.42);
      const glass = new THREE.Mesh(sculptBox(0.04, 0.34, 0.86, { radius: 0.6 }), visorMat);
      glass.position.set(dx * 0.11, 0.48, 0.4);
      const handle = new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.05, 0.2), chrome);
      handle.position.set(dx * 0.11, 0.12, 0.72);
      pivot.add(door, glass, handle);
      this.mechaTorso.add(pivot);
      this.mechaDoorWings.push(pivot);
      this.partsSystem.registerPart(`mechaDoorWing${dx < 0 ? 'L' : 'R'}`, door, pivot, { plane: 'rear', form: 'mecha' });
    }

    // Dorsal Jump-Jet Pack + Emissive Plasma Thruster Cones (Zero Smoke!)
    this.mechaThrusterCones = [];
    const jetPack = new THREE.Mesh(sculptBox(1.22, 1.05, 0.52, { key: 'jetPack', radius: 0.7, bottomTaper: 0.15, crown: 0.05 }), trim);
    jetPack.position.set(0, 0.92, 0.68);
    this.mechaTorso.add(jetPack);
    this.partsSystem.registerPart('mechaJetPack', jetPack, this.mechaTorso, { plane: 'rear', form: 'mecha' });
    for (const sx of [-0.38, 0.38]) {
      const pod = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.22, 0.45, 28), chrome);
      pod.position.set(sx, 0.55, 0.84);
      pod.rotation.x = 0.25;
      const flame = new THREE.Mesh(new THREE.ConeGeometry(0.18, 1.35, 10), thrusterMat);
      flame.position.set(0, -0.82, 0);
      flame.rotation.x = Math.PI;
      flame.visible = false;
      pod.add(flame);
      this.mechaTorso.add(pod);
      this.partsSystem.registerPart(`mechaPod${sx < 0 ? 'L' : 'R'}`, pod, this.mechaTorso, { plane: 'rear', form: 'mecha' });
      this.mechaThrusterCones.push(flame);
    }

    // Articulated Left & Right Arms + Shoulder Pauldrons + Forearm Armor + 5-Finger Mecha Hands!
    this.mechaArms = {};
    for (const sx of [-1, 1]) {
      const side = sx < 0 ? 'left' : 'right';
      const tag = sx < 0 ? 'L' : 'R';
      const shoulderPivot = new THREE.Group();
      shoulderPivot.position.set(sx * 1.18, 1.32, 0);
      this.mechaTorso.add(shoulderPivot);

      // Shoulder joint IS a wheel: the arm hangs from its hub, tyre and rim face outward on top.
      const pauldron = this._mechaWheel(0.46, 0.34, true);
      pauldron.rotation.z = Math.PI / 2;
      pauldron.position.set(sx * 0.16, 0.02, 0);
      shoulderPivot.add(pauldron);
      this.partsSystem.registerPart(`mechaShoulder${tag}`, pauldron, shoulderPivot, { plane: side, form: 'mecha' });
      // Servo housing behind the wheel + hydraulic ram down the upper arm.
      const servo = new THREE.Mesh(new THREE.CylinderGeometry(0.2, 0.2, 0.34, 14), trim);
      servo.rotation.z = Math.PI / 2; servo.position.set(sx * -0.06, 0.02, 0);
      shoulderPivot.add(servo);
      const ram = this._mechaPiston(0.62);
      ram.position.set(sx * 0.12, -0.42, 0.22);
      shoulderPivot.add(ram);

      const upperArm = new THREE.Mesh(sculptBox(0.36, 0.95, 0.38, { key: 'upperArm', radius: 0.8, bottomTaper: 0.15 }), trim);
      upperArm.position.set(sx * 0.12, -0.48, 0);
      shoulderPivot.add(upperArm);
      this.partsSystem.registerPart(`mechaUpperArm${tag}`, upperArm, shoulderPivot, { plane: side, form: 'mecha' });

      const elbowPivot = new THREE.Group();
      elbowPivot.position.set(sx * 0.12, -0.96, 0);
      shoulderPivot.add(elbowPivot);

      const forearmCore = new THREE.Mesh(sculptBox(0.34, 0.88, 0.36, { key: 'forearmCore', radius: 0.8, bottomTaper: -0.12 }), chrome);
      forearmCore.position.set(0, -0.44, 0);
      elbowPivot.add(forearmCore);
      this.partsSystem.registerPart(`mechaForearm${tag}`, forearmCore, elbowPivot, { plane: side, form: 'mecha', thresholdDv: 9 });

      // Destructible Forearm Armor Plate (Left/Right Plane)
      const armPlate = new THREE.Mesh(sculptBox(0.14, 0.78, 0.44, { key: 'armPlate', radius: 0.9, bulgeX: 0.05, side: sx }), paint);
      armPlate.position.set(sx * 0.22, -0.44, 0);
      elbowPivot.add(armPlate);
      this.partsSystem.registerPart(`mechaArmPlate${tag}`, armPlate, elbowPivot, { plane: side, form: 'mecha' });
      const elbowServo = new THREE.Mesh(new THREE.CylinderGeometry(0.17, 0.17, 0.42, 14), trim);
      elbowServo.rotation.z = Math.PI / 2;
      elbowPivot.add(elbowServo);
      for (let k = 0; k < 3; k++) {
        const rib = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.06, 0.4), chrome);
        rib.position.set(sx * 0.3, -0.2 - k * 0.2, 0);
        elbowPivot.add(rib);
      }

      // Articulated 5-Finger Mecha Hand (Palm + Thumb + 4 articulated fingers!)
      const handGroup = new THREE.Group();
      handGroup.position.set(0, -0.94, 0);
      const palm = new THREE.Mesh(sculptBox(0.28, 0.24, 0.16, { key: 'palm', radius: 0.85 }), trim);
      handGroup.add(palm);
      for (let f = 0; f < 4; f++) {
        const finger = new THREE.Mesh(smoothBox(0.05, 0.24, 0.05), chrome);
        finger.position.set(-0.09 + f * 0.06, -0.22, -0.02);
        finger.rotation.x = 0.22;
        handGroup.add(finger);
      }
      const thumb = new THREE.Mesh(smoothBox(0.055, 0.19, 0.055), chrome);
      thumb.position.set(-sx * 0.16, -0.08, -0.08);
      thumb.rotation.z = sx * 0.45;
      handGroup.add(thumb);
      elbowPivot.add(handGroup);
      this.partsSystem.registerPart(`mechaHand${tag}`, handGroup, elbowPivot, { plane: side, form: 'mecha', thresholdDv: 10 });

      this.mechaArms[side] = { shoulderPivot, elbowPivot, handGroup };
    }

    // Articulated Left & Right Hydraulic IK Legs (Thigh -> Knee -> Shin -> Calf Thruster -> Ankle -> Foot)
    this.mechaLegs = {};
    for (const sx of [-1, 1]) {
      const side = sx < 0 ? 'left' : 'right';
      const hipPivot = new THREE.Group();
      hipPivot.position.set(sx * this.mecha.footStanceX, 0, 0);
      this.mechaPelvis.add(hipPivot);

      const thigh = new THREE.Mesh(sculptBox(0.48, this.mecha.thighLen, 0.56, { key: 'thigh', radius: 0.75, bottomTaper: 0.2, bulgeZ: -0.04 }), paint);
      thigh.position.set(0, -this.mecha.thighLen * 0.5, 0);
      const piston = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.09, this.mecha.thighLen * 0.85, 28), chrome);
      piston.position.set(0, -this.mecha.thighLen * 0.5, -0.28);
      hipPivot.add(thigh, piston);
      const legSide = sx < 0 ? 'left' : 'right', legTag = sx < 0 ? 'L' : 'R';
      this.partsSystem.registerPart(`mechaThigh${legTag}`, thigh, hipPivot, { plane: legSide, form: 'mecha' });

      const kneePivot = new THREE.Group();
      kneePivot.position.set(0, -this.mecha.thighLen, 0);
      hipPivot.add(kneePivot);

      const kneeCap = new THREE.Mesh(sculptBox(0.52, 0.32, 0.44, { key: 'kneeCap', radius: 0.9, bulgeZ: -0.05 }), trim);
      kneeCap.position.set(0, 0, -0.18);
      const shin = new THREE.Mesh(sculptBox(0.46, this.mecha.shinLen, 0.52, { key: 'shin', radius: 0.75, bottomTaper: -0.15, bulgeZ: -0.05 }), paint);
      shin.position.set(0, -this.mecha.shinLen * 0.5, 0);
      const calfFlame = new THREE.Mesh(new THREE.ConeGeometry(0.14, 0.95, 8), thrusterMat);
      calfFlame.position.set(0, -this.mecha.shinLen * 0.65, 0.34);
      calfFlame.rotation.x = Math.PI + 0.25;
      calfFlame.visible = false;
      this.mechaThrusterCones.push(calfFlame);
      // Shin endoskeleton strut (the leg frame never comes off, only the armour).
      const shinStrut = new THREE.Mesh(new THREE.CylinderGeometry(0.085, 0.1, this.mecha.shinLen * 0.9, 16), chrome);
      shinStrut.position.copy(shin.position);
      kneePivot.add(kneeCap, shin, calfFlame, shinStrut);
      this.partsSystem.registerPart(`mechaKnee${legTag}`, kneeCap, kneePivot, { plane: 'front', form: 'mecha' });
      this.partsSystem.registerPart(`mechaShin${legTag}`, shin, kneePivot, { plane: legSide, form: 'mecha' });
      // Knee servo, hip servo disc and armour ridges down the shin.
      const kneeServo = new THREE.Mesh(new THREE.CylinderGeometry(0.2, 0.2, 0.6, 16), trim);
      kneeServo.rotation.z = Math.PI / 2; kneePivot.add(kneeServo);
      const hipServo = new THREE.Mesh(new THREE.CylinderGeometry(0.26, 0.26, 0.2, 16), trim);
      hipServo.rotation.z = Math.PI / 2; hipServo.position.set(sx * 0.3, 0, 0); hipPivot.add(hipServo);
      for (let k = 0; k < 4; k++) {
        const rib = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.05, 0.06), chrome);
        rib.position.set(0, -0.25 - k * (this.mecha.shinLen / 5), -0.29);
        kneePivot.add(rib);
      }
      const shinRam = this._mechaPiston(this.mecha.shinLen * 0.7);
      shinRam.position.set(sx * 0.27, -this.mecha.shinLen * 0.45, 0.12);
      kneePivot.add(shinRam);

      const anklePivot = new THREE.Group();
      anklePivot.position.set(0, -this.mecha.shinLen, 0);
      kneePivot.add(anklePivot);

      const footSole = new THREE.Mesh(sculptBox(0.58, 0.22, 1.05, { key: 'footSole', radius: 0.75, noseDrop: 0.45, taperFront: 0.25, crown: 0.15 }), trim);
      footSole.position.set(0, 0.11, -0.16);
      anklePivot.add(footSole);
      // Ankle joint IS a wheel: the foot extends from its hub, rim on the outside.
      const aWheel = this._mechaWheel(0.32, 0.3, true);
      aWheel.rotation.z = Math.PI / 2;
      aWheel.position.set(0, 0.02, 0);
      anklePivot.add(aWheel);
      this.partsSystem.registerPart(`mechaAnkleWheel${sx < 0 ? "L" : "R"}`, aWheel, anklePivot, { plane: 'bottom', form: 'mecha' });

      this.mechaLegs[side] = { hipPivot, kneePivot, anklePivot };
    }
  }

  /**
   * Builds real interactive 3D FLIP / RESET & P / R / N / D / G- / G+ buttons on the inside center console
   * positioned cleanly clear of the steering wheel rim (pressable by fingertip depth-touch OR mouse click).
   */
  _buildCockpitConsoleButtons(trimMat) {
    this.consoleGroup = new THREE.Group();
    // Mounted completely clear of the steering wheel rim & angled ergonomically toward the driver
    this.consoleGroup.position.set(0.40, 0.52, -0.49);
    this.consoleGroup.rotation.set(-0.18, -0.32, 0, 'YXZ');
    this.cockpitOnlyGroup.add(this.consoleGroup);

    const backing = new THREE.Mesh(smoothBox(0.255, 0.235, 0.032), trimMat);
    backing.position.set(0, 0, -0.016);
    this.consoleGroup.add(backing);

    const specs = [
      { id: 'flip-up',   label: 'FLIP UP', x:  0.000, y:  0.072, w: 0.224, h: 0.052, color: '#dc2626', action: () => this.flipUpright() },
      { id: 'gear-P',    label: 'P',       x: -0.084, y:  0.006, w: 0.050, h: 0.048, color: '#64748b', action: () => this.setDriveMode('P') },
      { id: 'gear-R',    label: 'R',       x: -0.028, y:  0.006, w: 0.050, h: 0.048, color: '#d97706', action: () => this.setDriveMode('R') },
      { id: 'gear-N',    label: 'N',       x:  0.028, y:  0.006, w: 0.050, h: 0.048, color: '#475569', action: () => this.setDriveMode('N') },
      { id: 'gear-D',    label: 'D',       x:  0.084, y:  0.006, w: 0.050, h: 0.048, color: '#059669', action: () => this.setDriveMode('D') },
      { id: 'gear-down', label: 'G-',      x: -0.056, y: -0.060, w: 0.104, h: 0.046, color: '#0284c7', action: () => this.shiftGear(-1) },
      { id: 'gear-up',   label: 'G+',      x:  0.056, y: -0.060, w: 0.104, h: 0.046, color: '#0284c7', action: () => this.shiftGear(1) },
    ];

    for (const s of specs) {
      const tex = createButtonLabelTexture(s.label, s.color);
      const mat = new THREE.MeshStandardMaterial({
        map: tex,
        emissive: new THREE.Color(s.color),
        emissiveIntensity: 0.35,
        roughness: 0.35,
        metalness: 0.2,
      });
      const mesh = new THREE.Mesh(smoothBox(s.w, s.h, 0.022), mat);
      mesh.position.set(s.x, s.y, 0.011);
      mesh.userData.cockpitBtnId = s.id;
      this.consoleGroup.add(mesh);

      this.cockpitButtons.push({
        ...s,
        mesh,
        mat,
        baseZ: 0.011,
        pressAnim: 0,
      });
    }
  }

  _bindCanvasClick() {
    this.canvas.addEventListener('contextmenu', (e) => {
      if (this.active) e.preventDefault();
    });
    this.canvas.addEventListener('pointerdown', (e) => {
      if (!this.active) return;
      // Right button: drag = orbit the camera around the vehicle; a plain click = mecha sword slash.
      // Touch: one finger dragged on the 3D view in chase view also orbits.
      if (e.button === 2 || e.pointerType === 'touch') {
        this._orbitDrag = { id: e.pointerId, x: e.clientX, y: e.clientY, moved: 0, right: e.button === 2 };
        if (e.button === 2) return;
      }
      if (e.button !== 0) return;

      // In Cockpit View, check interactive 3D console buttons first before firing lasers!
      if (this.getViewMode() !== 'chase') {
        const rect = this.canvas.getBoundingClientRect();
        const ndc = new THREE.Vector2(
          ((e.clientX - rect.left) / rect.width) * 2 - 1,
          -((e.clientY - rect.top) / rect.height) * 2 + 1
        );
        this._raycaster.setFromCamera(ndc, this.camera);
        const hits = this._raycaster.intersectObjects(this.cockpitButtons.map((b) => b.mesh), false);
        if (hits.length > 0) {
          const btn = this.cockpitButtons.find((b) => b.mesh === hits[0].object);
          if (btn) {
            this._triggerCockpitButton(btn);
            return;
          }
        }
      }

      // Left Click -> Auto-deploy & Fire Tri-Form Laser Blasters!
      this._mouseFiring = true;
    });
    window.addEventListener('pointermove', (e) => {
      const o = this._orbitDrag;
      if (!o || o.id !== e.pointerId) return;
      const dx = e.clientX - o.x, dy = e.clientY - o.y;
      o.x = e.clientX; o.y = e.clientY; o.moved += Math.abs(dx) + Math.abs(dy);
      if (o.moved > 6) {
        if (!o.right) this._mouseFiring = false; // a touch drag is a camera move, not a shot
        this._orbitYaw = (this._orbitYaw || 0) - dx * 0.0065;
        this._orbitPitch = THREE.MathUtils.clamp((this._orbitPitch || 0) + dy * 0.005, -0.35, 1.1);
        this._orbitIdle = 0;
      }
    });
    window.addEventListener('pointerup', (e) => {
      if (e.button === 0) this._mouseFiring = false;
      const o = this._orbitDrag;
      if (o && o.id === e.pointerId) {
        if (o.right && o.moved <= 6 && this.form === 'mecha') this.weapons.triggerSwordSlash('mecha');
        this._orbitDrag = null;
      }
    });
    window.addEventListener('blur', () => { this._mouseFiring = false; });
  }

  _triggerCockpitButton(btn) {
    btn.pressAnim = 1.0;
    btn.action();
  }

  _updateCockpitButtons(dt, leftHand, rightHand, leftFree, rightFree) {
    const now = performance.now();
    const probePts = [];
    if (leftFree && leftHand.visible) {
      probePts.push(leftHand.getIndexTipWorldPosition());
    }
    if (rightFree && rightHand.visible) {
      probePts.push(rightHand.getIndexTipWorldPosition());
    }

    const pulse = 0.55 + 0.45 * Math.sin(now * 0.012);
    const activeMode = this.physics.driveMode;

    for (const btn of this.cockpitButtons) {
      // Animate press depression & glow
      if (btn.pressAnim > 0) btn.pressAnim = Math.max(0, btn.pressAnim - dt * 5.0);
      btn.mesh.position.z = btn.baseZ - btn.pressAnim * 0.01;

      // Highlight currently engaged gear button & pulse FLIP UP button when flipped!
      let targetEmissive = 0.28;
      if (btn.id === `gear-${activeMode}`) targetEmissive = 1.05;
      if (btn.id === 'flip-up' && this.physics.isFlipped) targetEmissive = 0.45 + pulse * 1.4;
      if (btn.pressAnim > 0.1) targetEmissive = 1.6;
      btn.mat.emissiveIntensity = targetEmissive;

      // Open-hand fingertip touch trigger!
      if (probePts.length > 0 && now - this._lastTouchAt > 360) {
        const btnWorld = new THREE.Vector3();
        btn.mesh.getWorldPosition(btnWorld);
        for (const pt of probePts) {
          if (pt.distanceTo(btnWorld) < 0.068) {
            this._lastTouchAt = now;
            this._triggerCockpitButton(btn);
            break;
          }
        }
      }
    }
  }

  _buildSteeringWheel() {
    this.wheelMount = new THREE.Group();
    this.wheelMount.position.copy(WHEEL_CENTER);
    this.wheelMount.rotation.x = WHEEL_TILT_X;
    this.cockpitOnlyGroup.add(this.wheelMount);

    const colMat = new THREE.MeshStandardMaterial({ color: '#1b2230', roughness: 0.5, metalness: 0.6 });
    const column = new THREE.Mesh(new THREE.CylinderGeometry(0.036, 0.044, 0.26, 28), colMat);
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

    const spokeH = new THREE.Mesh(smoothBox(WHEEL_RADIUS * 1.84, 0.032, 0.018), spokeMat);
    spokeH.position.set(0, -0.012, -0.006);
    const spokeV = new THREE.Mesh(smoothBox(0.036, WHEEL_RADIUS * 0.92, 0.018), spokeMat);
    spokeV.position.set(0, -WHEEL_RADIUS * 0.46, -0.006);
    this.wheelGroup.add(spokeH, spokeV);

    const hub = new THREE.Mesh(new THREE.CylinderGeometry(0.056, 0.064, 0.038, 28), hubMat);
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
    this.cockpitOnlyGroup.add(handRig.root);
    handRig.guideGroup.visible = false;
  }

  _poseHandOnWheelRim(handRig, side, rimAngle, visualWheelRotZ, curlLevel = 0.88) {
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

    const c = THREE.MathUtils.clamp(curlLevel, 0.45, 1.0);
    handRig.setTarget({
      visible: true,
      position: rigPos,
      quaternion: rigQuat,
      curls: [c * 0.85, c, c, c, c * 0.95],
      grip: c,
      pinch: 0.5,
    });
  }

  _syncVisualsFromPhysics() {
    this.carRig.position.copy(this.physics.position);
    this.carRig.quaternion.copy(this.physics.quaternion);

    // === 1.2-SECOND MULTI-STAGE MECHANICAL SKELETAL TRANSFORMATION ANIMATION ===
    const jb = this.jetBlend;
    const mb = this.mechaBlend;
    if (this.kits) {
      const carish = Math.max(jb, mb) < 0.35;
      this.kits.truck.visible = carish && this.carModel === 'truck';
      this.kits.hyper.visible = carish && this.carModel === 'supercar';
      this.kits.semi.visible = carish && this.carModel === 'semi';
      if (this.kits.gt) this.kits.gt.visible = carish && this.carModel === 'gt';
    }
    if (this.carModelScale) {
      const k = 1 - Math.max(jb, mb);
      this.carBodyPivot.scale.set(
        1 + (this.carModelScale.x - 1) * k, 1 + (this.carModelScale.y - 1) * k, 1 + (this.carModelScale.z - 1) * k);
    }
    const carFactor = Math.max(0, 1.0 - Math.max(jb, mb));

    // Car Chassis Core articulates smoothly upright (+90 deg) into Mecha Chest during Mecha transform!
    if (this.carBodyPivot) {
      this.carBodyPivot.rotation.x = mb * (Math.PI * 0.5);
      this.carBodyPivot.position.set(0, mb * 0.92, mb * 0.12);
      const carScale = 1.0 - mb * 0.42;
      this.carBodyPivot.scale.set(carScale, carScale, carScale);
    }

    // 4 Car Wheels retract cleanly into fuselage in Jet Mode & onto back-pack in Mecha Mode!
    const wheelVisScale = Math.max(0.01, carFactor);
    for (let i = 0; i < 4; i++) {
      const w = this.physics.wheels[i];
      const vis = this.wheelVisuals[i];
      vis.steerPivot.position.set(w.localMount.x * (0.45 + 0.55 * carFactor), w.hubLocalY, w.localMount.z);
      vis.steerPivot.rotation.y = -w.steerRad;
      vis.spinGroup.rotation.x = -w.spinAngle;
      vis.steerPivot.scale.setScalar(wheelVisScale);
      vis.steerPivot.visible = carFactor > 0.04;
    }

    // Jet Fighter Sub-Assemblies: deploy swept wings, tail fin, nose cone, nozzles, control surfaces & landing gear!
    if (this.jetGroup) {
      this.jetGroup.visible = jb > 0.02;
      if (jb > 0.02) {
        const s = jb;
        if (this.jetNosePivot) {
          this.jetNosePivot.scale.set(s, s, s);
          this.jetNosePivot.position.z = THREE.MathUtils.lerp(-1.2, -2.05, s);
        }
        if (this.jetWingPivots.left) {
          this.jetWingPivots.left.scale.set(s, 1, s);
          this.jetWingPivots.left.rotation.z = (1 - s) * 0.95;
        }
        if (this.jetWingPivots.right) {
          this.jetWingPivots.right.scale.set(s, 1, s);
          this.jetWingPivots.right.rotation.z = -(1 - s) * 0.95;
        }
        if (this.jetTailPivot) {
          this.jetTailPivot.scale.set(1, s, s);
        }
        // Wing guns follow the blaster slots (Q = left, E = right).
        for (const side of ['left', 'right']) {
          const g = this.jetWingGuns?.[side];
          if (!g) continue;
          const slot = this.weapons?.slots?.[side === 'left' ? 'leftBlaster' : 'rightBlaster'];
          const want = slot && (slot.want || slot.state === 'DEPLOYED' || slot.state === 'DEPLOYING') ? 1 : 0;
          g.userData.k = (g.userData.k || 0) + (want - (g.userData.k || 0)) * 0.2;
          const k = g.userData.k;
          g.scale.setScalar(Math.max(0.001, k));
          g.position.y = -0.12 - 0.18 * k;
          g.visible = k > 0.02;
        }
        // Live aerodynamic control surface deflections (Ailerons, Elevators, Rudder)
        if (this.jetAilerons.left) this.jetAilerons.left.rotation.x = -this.flight.aileronDeflect * 0.45;
        if (this.jetAilerons.right) this.jetAilerons.right.rotation.x = this.flight.aileronDeflect * 0.45;
        if (this.jetRudder) this.jetRudder.rotation.y = -this.flight.rudderDeflect * 0.42;
        for (const el of this.jetElevators) {
          el.scale.set(s, 1, s);
          el.rotation.x = this.flight.elevatorDeflect * 0.38;
        }
        // Retractable Spring-Damper Landing Gear Struts (G key!)
        const gd = this.flight.gearDeploy * s;
        for (let i = 0; i < this.jetGearVisuals.length; i++) {
          const gv = this.jetGearVisuals[i];
          const st = this.flight.gearStruts[i];
          gv.pivot.visible = gd > 0.05;
          gv.pivot.rotation.x = (1 - gd) * (gv.id === 'nose' ? 1.45 : -1.45);
          gv.strutGroup.position.y = st ? st.comp * 0.65 : 0;
        }
        // Clean Emissive Jet Afterburner / Military Thrust Exhaust Cones (ZERO smoke!)
        const abOn = this.form === 'jet' && (this.flight.afterburner || this.flight.throttle > 0.15);
        const abScale = this.flight.afterburner ? 1.15 + Math.random() * 0.35 : 0.35 + this.flight.throttle * 0.55;
        for (const cone of this.jetAfterburnerCones) {
          cone.visible = abOn && jb > 0.45;
          if (cone.visible) {
            cone.scale.set(this.flight.afterburner ? 1.25 : 0.85, abScale, this.flight.afterburner ? 1.25 : 0.85);
          }
        }
      }
    }

    // Bipedal Transformer Mecha Sub-Assemblies: 2-Foot Terrain-Adaptive IK & Jump-Jet Flames!
    if (this.mechaGroup) {
      this.mechaGroup.visible = mb > 0.02;
      if (mb > 0.02) {
        const pose = this.mecha.ikPose;
        this.mechaGroup.scale.setScalar(0.35 + 0.65 * mb);
        this.mechaPelvis.position.y = pose.pelvisOffsetY * mb;
        this.mechaTorso.rotation.x = pose.torsoLeanX * mb;
        this.mechaTorso.rotation.y = pose.torsoTwistY * mb;

        for (const side of ['left', 'right']) {
          const leg = this.mechaLegs[side];
          const ik = side === 'left' ? pose.leftLeg : pose.rightLeg;
          leg.hipPivot.rotation.x = ik.hipPitch * mb;
          leg.hipPivot.rotation.z = ik.hipRoll * mb;
          leg.kneePivot.rotation.x = -ik.kneeFlex * mb;
          leg.anklePivot.rotation.x = (ik.kneeFlex - ik.hipPitch + ik.footPitch) * mb;
          leg.anklePivot.rotation.z = ik.footRoll * mb;

          const arm = this.mechaArms[side];
          const swing = side === 'left' ? pose.leftArmSwing : pose.rightArmSwing;
          const elbow = side === 'left' ? pose.leftElbowFlex : pose.rightElbowFlex;
          arm.shoulderPivot.rotation.x = swing * mb;
          arm.shoulderPivot.rotation.z = (side === 'left' ? -0.12 : 0.12) * (1 - mb);
          arm.elbowPivot.rotation.x = elbow * mb;
        }

        const jetGlow = mb > 0.6 && (pose.hoverFlames || pose.dashFlames);
        const flScale = (pose.dashFlames ? 1.45 : 1.0) + Math.random() * 0.35;
        for (const cone of this.mechaThrusterCones) {
          cone.visible = jetGlow;
          if (jetGlow) cone.scale.set(1, flScale, 1);
        }
      }
    }

    this.carRig.updateMatrixWorld(true);
  }

  /**
   * Distance culling for scenery (draw calls are expensive on Windows/Direct3D): every few frames,
   * small props far from the camera are hidden and come back when you get close. Only objects that
   * were part of the world at build time are touched, and only ones this hid are ever shown again.
   */
  _distanceCull() {
    if ((this._cullTick = (this._cullTick || 0) + 1) % 10 !== 1) return;
    if (!this._cullList) {
      const skip = new Set([this.carRig, this.camera, this.facility.terrain?.skyMesh].filter(Boolean));
      this._cullList = [];
      const box = new THREE.Box3(), sph = new THREE.Sphere();
      for (const o of this.scene.children) {
        if (skip.has(o) || o.isLight || !o.visible || o.frustumCulled === false) continue;
        box.setFromObject(o);
        if (box.isEmpty()) continue;
        box.getBoundingSphere(sph);
        const r = sph.radius;
        if (r > 400) continue; // ground, mountains, big landmarks stay on
        const local = o.worldToLocal(sph.center.clone());
        this._cullList.push({ o, local, r, far: r < 6 ? 700 : r < 40 ? 1200 : 2200, hidden: false });
      }
    }
    const cam = this.camera.getWorldPosition(this._cullCam || (this._cullCam = new THREE.Vector3()));
    const c = this._cullTmp || (this._cullTmp = new THREE.Vector3());
    for (const e of this._cullList) {
      const o = e.o;
      c.copy(e.local).applyMatrix4(o.matrixWorld);
      const out = c.distanceTo(cam) - e.r > e.far * (this.cullScale || 1);
      if (out && o.visible) { o.visible = false; e.hidden = true; }
      else if (!out && e.hidden) { o.visible = true; e.hidden = false; }
    }
  }

  /** Per-form top speed (mph, set in Customs). Boats: speed boat a bit quicker, yacht a bit slower. */
  _limitTopSpeed(dt) {
    // Boats weigh what boats weigh; the car's weight comes back when it leaves the water.
    const bw = this.boatMode && this.form === 'car' ? this.boatVariant : null;
    if (bw !== (this._boatWeighted ?? null)) {
      if (bw && this._boatWeighted == null) this._preBoatWeight = this.physics.customs.weightLbs;
      if (bw) this.applyCustoms({ weightLbs: { speed: 7000, fire: 26000, yacht: 40000 }[bw] || 9000 });
      else if (this._preBoatWeight) this.applyCustoms({ weightLbs: this._preBoatWeight });
      this._boatWeighted = bw;
    }
    const ph = this.physics, c = ph.customs || {};
    let mph;
    if (this.form === 'jet') mph = c.topSpeedJet ?? 900;
    else if (this.form === 'mecha') mph = c.topSpeedMecha ?? 90;
    else if (this.boatMode) mph = (c.topSpeedBoat ?? 60) * ({ speed: 1.15, fire: 0.95, yacht: 0.85 }[this.boatVariant] || 1);
    else mph = c.topSpeedCar ?? 220;
    const cap = mph * 0.44704, v = ph.velocity;
    const sp = this.form === 'jet' ? v.length() : Math.hypot(v.x, v.z);
    if (sp <= cap || sp < 0.1) return;
    const k = Math.max(cap / sp, Math.exp(-dt * 3)); // ease down to the cap, no hard snap
    v.x *= k; v.z *= k; if (this.form === 'jet') v.y *= k;
  }

  stepDriving(dt, leftHand, rightHand, driveInputs) {
    // Replay and photo mode own the frame: the world stands still behind them.
    if (this.od?.busy && this._lastRes) { this.od.takeover(Math.min(dt, 0.05)); return this._quietRes; }
    const realDt = Math.min(dt, 0.05);
    dt *= WORLD.time;
    const clampedDt = Math.min(dt, 0.05);
    // Model swaps and reassembly can re-show seat-area pieces; recheck a few times a second.
    this._seatT = (this._seatT || 0) + clampedDt;
    if (this._seatT > 0.25) { this._seatT = 0; if (this.getViewMode() !== 'chase') this._syncSeatView(); }
    this._limitTopSpeed(dt);
    const {
      mode = 'keyboard',
      rawStick = 0,
      rawStickY = 0,
      gyroTiltDeg = 0,
      lookYawDeg = 0,
      lookPitchDeg = 0,
      gyroEnabled = false,
      keyboardSteer = 0,
      cameraSteerDeg = null,
      cameraHoldingLeft = false,
      cameraHoldingRight = false,
      throttle = 0,
      brake = 0,
      handbrake = false,
      boostShift = false,
      yawKey = 0,
      jetThrottleDelta = 0,
      airbrake = false,
      walkSlow = false,
      dashKey = false,
      fireWeapon = false,
    } = driveInputs;
    this._fireHeld = Boolean(fireWeapon) || this._mouseFiring;

    // Advance 1.2-second smooth multi-stage mechanical skeletal transformation animation + Camera FOV pulse!
    if (this.transformT < 1.0) {
      this.transformT = Math.min(1.0, this.transformT + clampedDt / this.transformDuration);
      const pulse = Math.sin(this.transformT * Math.PI);
      this.camera.fov = 62 + pulse * 6.5;
      this.camera.updateProjectionMatrix();
    } else if (Math.abs(this.camera.fov - 62) > 0.05) {
      this.camera.fov = 62;
      this.camera.updateProjectionMatrix();
    }
    const targetJet = this.form === 'jet' ? 1.0 : 0.0;
    const targetMecha = this.form === 'mecha' ? 1.0 : 0.0;
    const morphStep = clampedDt / (this.transformDuration * 0.72);
    this.jetBlend = THREE.MathUtils.clamp(
      this.jetBlend + Math.sign(targetJet - this.jetBlend) * Math.min(Math.abs(targetJet - this.jetBlend), morphStep),
      0, 1
    );
    this.mechaBlend = THREE.MathUtils.clamp(
      this.mechaBlend + Math.sign(targetMecha - this.mechaBlend) * Math.min(Math.abs(targetMecha - this.mechaBlend), morphStep),
      0, 1
    );

    const cameraHoldingAny = mode === 'camera' && (cameraHoldingLeft || cameraHoldingRight);
    const maxW = this.steering.maxWheelDeg;
    const cameraWheelDeg = cameraHoldingAny ? THREE.MathUtils.clamp(cameraSteerDeg ?? 0, -maxW, maxW) : null;

    // === FIXED 120 Hz TRI-FORM PHYSICS ACCUMULATOR (Car <-> 6-DOF Jet <-> Bipedal Mecha) ===
    let effThrottle = throttle;
    if (this.form === 'car' && this.autoCruise && throttle < 0.05 && brake < 0.05 && !handbrake && !this.physics.isFlipped) {
      if (this.physics.forwardSpeedMps < this.cruiseTargetMps) {
        effThrottle = THREE.MathUtils.clamp((this.cruiseTargetMps - this.physics.forwardSpeedMps) * 0.22, 0, 0.65);
      }
    }

    // Compute unified Jet & Mecha inputs from Keyboard + User-Relative Joy-Con axes
    const gyroRollNorm = mode === 'switch' && gyroEnabled ? THREE.MathUtils.clamp(gyroTiltDeg / 55.0, -1, 1) : 0;
    const gyroPitchNorm = mode === 'switch' && gyroEnabled ? THREE.MathUtils.clamp(lookPitchDeg / 45.0, -1, 1) : 0;
    const gyroYawNorm = mode === 'switch' && gyroEnabled ? THREE.MathUtils.clamp(lookYawDeg / 55.0, -1, 1) : 0;

    const jetRollInput = Math.abs(rawStick) > 0.08 ? rawStick : (mode === 'switch' ? gyroRollNorm : keyboardSteer);
    // Pull back (S / ArrowDown / Stick back / Joy-Con Pitch back) -> Pitch Nose UP (+1); Push forward (W / ArrowUp) -> Dive (-1)
    const keyPitch = (brake > 0.5 ? 1 : 0) - (throttle > 0.5 ? 1 : 0);
    const jetPitchInput = Math.abs(rawStickY) > 0.08 ? rawStickY : (mode === 'switch' ? gyroPitchNorm : keyPitch);
    const jetYawInput = mode === 'switch' ? gyroYawNorm : yawKey;
    const jetAfterburner = Boolean(boostShift) || (mode === 'switch' && throttle > 0.85);
    const jetThrottleMove = jetThrottleDelta || (handbrake ? 1 : 0) - (airbrake ? 1 : 0);

    const mechaMoveFwd = mode === 'switch' ? (Math.abs(rawStickY) > 0.08 ? -rawStickY : throttle - brake) : (throttle - brake);
    const mechaTurn = mode === 'switch' ? (Math.abs(rawStick) > 0.08 ? rawStick : gyroRollNorm) : keyboardSteer;
    const mechaStrafe = yawKey;

    // At most 4 physics steps per frame: a slow frame must not schedule even more work for the next one.
    this._physAccumulator = Math.min(this._physAccumulator + clampedDt, 4 * PHYS_DT);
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
      if (this.form === 'jet') {
        this.flight.stepSubstep(PHYS_DT, {
          rollInput: jetRollInput,
          pitchInput: jetPitchInput,
          yawInput: jetYawInput,
          throttleDelta: jetThrottleMove,
          afterburner: jetAfterburner,
          airbrake: Boolean(airbrake) || (mode === 'switch' && brake > 0.5),
        });
      } else if (this.form === 'mecha') {
        this.mecha.stepSubstep(PHYS_DT, {
          moveForward: mechaMoveFwd,
          turnInput: mechaTurn,
          strafeInput: mechaStrafe,
          sprint: Boolean(boostShift),
          walkSlow: Boolean(walkSlow),
          jumpHeld: Boolean(handbrake),
          dashHeld: Boolean(dashKey),
        });
      } else {
        steerOut = this.steering.step(PHYS_DT, {
          mode: mode === 'camera' && !cameraHoldingAny ? 'free' : mode,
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
          nos: Boolean(boostShift),
        });
      }

      this._physAccumulator -= PHYS_DT;
    }

    const visualWheelRotZ = -steerOut.wheelAngleRad;
    this.wheelGroup.rotation.z = visualWheelRotZ;
    this.brakeLightMat.emissiveIntensity = brake > 0.05 || handbrake ? 2.8 : 0.45;
    if (this.reverseLightMat) {
      this.reverseLightMat.emissiveIntensity = this.form === 'car' && this.physics.getPrimarySelector() === 'R' ? 2.6 : 0.0;
    }
    const blinkOn = Math.floor(performance.now() / 360) % 2 === 0;
    if (this.signalLeftMat) this.signalLeftMat.emissiveIntensity = this.turnSignal === 'left' && blinkOn ? 2.6 : 0.06;
    if (this.signalRightMat) this.signalRightMat.emissiveIntensity = this.turnSignal === 'right' && blinkOn ? 2.6 : 0.06;

    // Consume high-impulse omni-planar crash events -> detach panels on struck plane cleanly!
    const crashEv = this.physics.consumeImpactEvent();
    if (crashEv) {
      this.od?.onCrash(crashEv);
      this.partsSystem.triggerCrashDetachment(crashEv.dv, crashEv.carPos, crashEv.carVel, false, {
        impactNormal: crashEv.impactNormal,
        carQuat: crashEv.carQuat,
        activeForm: this.form,
        explicitPlane: crashEv.explicitPlane,
      });
    }

    // Consume Mecha Ground-Pound Shockwave -> expand clean ring on terrain & launch nearby Bowling Pins / Cones!
    const shockEv = this.mecha.consumeShockwaveEvent();
    if (shockEv) {
      this._shockwaveTimer = 0.75;
      this._shockwaveMesh.position.copy(shockEv.pos);
      this._shockwaveMesh.scale.setScalar(1.0);
      this._shockwaveMesh.visible = true;
      this.stuntScore += 250;
      const blastR = 14.0 * shockEv.strength;
      for (const pin of this.facility.bowlingPins) {
        const d = pin.mesh.position.distanceTo(shockEv.pos);
        if (d < blastR) {
          const dir = pin.mesh.position.clone().sub(shockEv.pos).setY(0.45).normalize();
          pin.vel.copy(dir).multiplyScalar(18 * shockEv.strength);
          pin.angVel.set(6, 5, 6);
          if (!pin.knocked) this.stuntScore += 100;
          pin.knocked = true;
          pin.resetTimer = 8.0;
        }
      }
    }
    if (this._shockwaveTimer > 0) {
      this._shockwaveTimer = Math.max(0, this._shockwaveTimer - clampedDt);
      const u = 1.0 - this._shockwaveTimer / 0.75;
      this._shockwaveMesh.scale.setScalar(1.0 + u * 11.0);
      this._shockwaveMesh.material.opacity = (1 - u) * 0.85;
      if (this._shockwaveTimer <= 0) this._shockwaveMesh.visible = false;
    }

    // Driving Sim uses Joy-Con + Keyboard ONLY (both hands cleanly grip steering wheel!)
    this._poseHandOnWheelRim(leftHand, 'left', Math.PI - 0.12, visualWheelRotZ, 0.88);
    leftHand.update(clampedDt, 32);
    this._poseHandOnWheelRim(rightHand, 'right', 0.12, visualWheelRotZ, 0.88);
    rightHand.update(clampedDt, 32);
    this.gripMarkers.left.position.set(Math.cos(Math.PI - 0.12) * WHEEL_RADIUS, Math.sin(Math.PI - 0.12) * WHEEL_RADIUS, 0.015);
    this.gripMarkers.right.position.set(Math.cos(0.12) * WHEEL_RADIUS, Math.sin(0.12) * WHEEL_RADIUS, 0.015);
    this.gripMarkers.left.material.opacity = 0.65;
    this.gripMarkers.right.material.opacity = 0.65;

    const leftState = 'steering';
    const rightState = 'steering';
    leftHand.setInteractionState(leftState, null);
    rightHand.setInteractionState(rightState, null);
    this.rimGlowMat.color.set('#34d399');
    this.rimGlowMat.opacity = 0.72;

    if (this.nosFlames) {
      const flick = 0.8 + Math.random() * 0.5;
      for (const fl of this.nosFlames) {
        fl.visible = this.form === 'car' && this.physics.nosActive;
        if (fl.visible) fl.scale.set(1, flick, 1);
      }
    }

    // Sync Tri-Form rig, detachable parts, Tri-Form Weapons, OMEGA-TITAN Boss, interactive landmarks & cones (ZERO smoke!)
    this._updateBoat(clampedDt);
    if (this.facility.terrain) { try { (this.life ||= new WorldLife(this)).update(clampedDt); } catch (e) { if (!this._lifeErr) { this._lifeErr = true; console.warn('world life', e); } } }
    if (this.life) { try { (this.od ||= new Overdrive(this)).update(clampedDt, driveInputs); } catch (e) { if (!this._odErr) { this._odErr = true; console.warn('overdrive', e); } } }
    this.coaster?.afterPhysics(clampedDt, this, driveInputs);
    this._syncVisualsFromPhysics();
    const isFiring = Boolean(fireWeapon) || this._mouseFiring;
    const weaponRes = this.weapons.update(clampedDt, {
      activeForm: this.form,
      firing: isFiring,
      physics: this.physics,
      mechaArms: this.mechaArms,
      bossArena: this.boss,
      onScore: (pts) => { this.stuntScore += pts; },
    });
    const bossTelemetry = this.boss.update(clampedDt, this.physics.position, this.physics.velocity, this.form);
    if (weaponRes.bossHit?.defeatedNow) {
      this.stuntScore += 5000 * this.boss.tier + (this.boss.tagTeam?.bonus || 0);
    }
    if (this.facility.checkArenaRechargePads(0, this.physics.position)) {
      this.physics.nosFuel = 1.0;
      this.mecha.jumpJetFuel = 1.0;
      this.weapons.rechargeEnergy();
    }

    this.partsSystem.update(clampedDt);
    this._updateTransformFx(clampedDt);
    this.swarm?.update(clampedDt, this.carRig, [this.camera, this.cockpitOnlyGroup].filter(Boolean));
    this._updateCockpitButtons(clampedDt, leftHand, rightHand, false, false);
    this.facility.updateCones(clampedDt, this.physics.position, this.physics.velocity);
    const landmarkEv = this.facility.updateLandmarks(clampedDt, this.physics.position, this.physics.velocity, this.physics.forwardSpeedMps);

    if (landmarkEv.boostTriggered) {
      this.physics.applyBoostImpulse(landmarkEv.boostTriggered.boostMps);
      this.stuntScore += 150;
    }
    if (landmarkEv.ringTriggered) {
      this.stuntScore += landmarkEv.ringTriggered.points;
    }
    if (landmarkEv.pinsKnockedNow > 0) {
      this.stuntScore += landmarkEv.pinsKnockedNow * 100;
    }

    let newJump = null;
    if (this.form === 'car' && this.physics.lastJumpPopup && this.physics.lastJumpPopup.id !== this._lastJumpIdSeen) {
      this._lastJumpIdSeen = this.physics.lastJumpPopup.id;
      newJump = this.physics.lastJumpPopup;
      this.stuntScore += Math.round(newJump.distFt * 5);
    }

    // Smooth User-Relative Joy-Con Head-Look Glance (Yaw ψ_user) & Camera Pitch (Pitch θ_user)
    const allowHeadLook = this.form === 'car' && mode === 'switch' && gyroEnabled;
    const targetLookYaw = allowHeadLook ? THREE.MathUtils.degToRad(THREE.MathUtils.clamp(lookYawDeg, -52, 52)) : 0;
    const targetLookPitch = allowHeadLook ? THREE.MathUtils.degToRad(THREE.MathUtils.clamp(lookPitchDeg * 0.45, -20, 20)) : 0;
    const lookAlpha = 1 - Math.exp(-10 * clampedDt);
    this._lookYawSmooth = THREE.MathUtils.lerp(this._lookYawSmooth, targetLookYaw, lookAlpha);
    this._lookPitchSmooth = THREE.MathUtils.lerp(this._lookPitchSmooth, targetLookPitch, lookAlpha);

    // Form-Adaptive Chase Cam & Cockpit View
    if (this.getViewMode() === 'chase') {
      const fwd = new THREE.Vector3(0, 0, -1).applyQuaternion(this.physics.quaternion);
      const carUp = new THREE.Vector3(0, 1, 0).applyQuaternion(this.physics.quaternion);
      const follow3D = this.form === 'jet' || this.physics.onLoop;
      const targetUp = follow3D ? carUp : new THREE.Vector3(0, 1, 0);
      if (!follow3D) {
        fwd.y = 0;
        if (fwd.lengthSq() > 0.001) fwd.normalize();
        else fwd.set(0, 0, -1);
      }

      const boatCam = this.form === 'car' && (this.boatBlend || 0) > 0.5 ? ({ fire: [-14, 5.2], speed: [-14, 5], yacht: [-26, 10] }[this.boatVariant] || [-9, 3.4]) : null;
      const bigAir = this.form === 'jet' && this.jetModel === 'airliner' ? [-46, 13] : this.form === 'jet' && this.jetModel === 'helicopter' ? [-19, 6] : null;
      const camBack = boatCam ? boatCam[0] : bigAir ? bigAir[0] : this.form === 'jet' ? -19 : this.form === 'mecha' ? -8.2 : this.carModel === 'semi' ? -15 : this.carModel === 'truck' ? -11.5 : -6.5;
      const camUp = boatCam ? boatCam[1] : bigAir ? bigAir[1] : this.form === 'jet' ? 5.4 : this.form === 'mecha' ? 3.4 : this.carModel === 'semi' ? 5.6 : this.carModel === 'truck' ? 4.8 : 2.45;
      const lookAhead = this.form === 'jet' ? 6.5 : this.form === 'mecha' ? 2.5 : 3.4;
      const lookUp = this.form === 'mecha' ? 1.25 : 0.55;

      // Free orbit (right-drag / touch-drag): eases back behind the vehicle 2.5 s after you let go.
      this._orbitIdle = (this._orbitIdle || 0) + clampedDt;
      if (!this._orbitDrag && this._orbitIdle > 2.5) {
        const k = 1 - Math.exp(-3 * clampedDt);
        this._orbitYaw = (this._orbitYaw || 0) * (1 - k);
        this._orbitPitch = (this._orbitPitch || 0) * (1 - k);
      }
      const oYaw = this._orbitYaw || 0, oPitch = this._orbitPitch || 0;
      const lookFwd = fwd.clone().applyAxisAngle(targetUp, this._lookYawSmooth * 0.65 + oYaw);
      const orbitDist = Math.cos(oPitch);
      const desiredPos = this.physics.position
        .clone()
        .addScaledVector(lookFwd, camBack * orbitDist)
        .addScaledVector(targetUp, camUp + this._lookPitchSmooth * 1.4 + Math.sin(oPitch) * -camBack);
      const desiredLook = this.physics.position
        .clone()
        .addScaledVector(lookFwd, lookAhead)
        .addScaledVector(targetUp, lookUp);
      // Smooth only the camera's offset around the vehicle (its angle), never its distance: the camera
      // sits at the same spot behind you at 5 mph or 200 mph (no speed-dependent lag or zoom).
      const a = 1 - Math.exp(-(this.form === 'jet' ? 10.5 : 8.5) * clampedDt);
      const P = this.physics.position;
      this._chaseOff ||= desiredPos.clone().sub(P);
      this._chaseLookOff ||= desiredLook.clone().sub(P);
      this._chaseOff.lerp(desiredPos.clone().sub(P), a);
      this._chaseLookOff.lerp(desiredLook.clone().sub(P), a);
      this._chasePos.copy(P).add(this._chaseOff);
      this._chaseLook.copy(P).add(this._chaseLookOff);
      this._chaseUp.lerp(targetUp, 1 - Math.exp(-6.0 * clampedDt)).normalize();
      this.camera.up.copy(this._chaseUp);
      this.camera.position.copy(this._chasePos);
      this.camera.lookAt(this._chaseLook);
    } else {
      this.camera.up.set(0, 1, 0);
      const basePitch = this.getViewMode() === 'wide' ? -0.14 : -0.10;
      this.camera.rotation.set(basePitch + this._lookPitchSmooth, this._lookYawSmooth, 0, 'YXZ');
    }

    // True Speed & HUD Telemetry across Car, Jet & Mecha!
    const absFwdMps = this.form === 'jet'
      ? this.flight.telemetry.airspeedMps
      : Math.abs(this.physics.forwardSpeedMps);
    const mph = Math.round(absFwdMps * 2.23694);
    const kmh = Math.round(absFwdMps * 3.6);
    const gear = this.form === 'jet'
      ? (this.flight.afterburner ? 'AB' : `T${Math.round(this.flight.throttle * 10)}`)
      : this.form === 'mecha'
      ? this.mecha.gait.slice(0, 3)
      : this.physics.getGearLabel();
    this._renderDashboard(steerOut, mph, gear, throttle, brake);
    this._distanceCull();
    this.od?.cameraFx(realDt);
    if (this.od?.quality) this.od.draw(); else this.renderer.render(this.scene, this.camera);

    this._lastRes = {
      form: this.form,
      transformProgress: Number(this.transformT.toFixed(2)),
      flight: { ...this.flight.telemetry },
      mecha: { ...this.mecha.telemetry },
      weapons: { ...this.weapons.telemetry },
      boss: bossTelemetry,
      bossHit: weaponRes.bossHit,
      planes: this.partsSystem.getPlaneIntegritySummary(),
      shockwaveEvent: shockEv,
      leftState,
      rightState,
      mph,
      kmh,
      forwardSpeedMps: this.physics.forwardSpeedMps,
      gear,
      primarySelector: this.physics.getPrimarySelector(),
      activeGearDigit: this.physics.getActiveGearDigit(),
      driveMode: this.physics.driveMode,
      rpm: Math.round(this.physics.engineRpm),
      boostPsi: Number(this.physics.boostPsi.toFixed(1)),
      boostBar: Number((this.physics.boostPsi / 14.5038).toFixed(2)),
      maxBoostPsi: this.physics.customs.turboMaxPsi,
      weightLbs: Math.round(this.physics.weightLbs),
      massKg: Math.round(this.physics.mass),
      wheelDeg: Math.round(steerOut.wheelAngleDeg),
      centerTireDeg: Number(steerOut.centerTireDeg.toFixed(1)),
      flDeg: Number(steerOut.flDeg.toFixed(1)),
      frDeg: Number(steerOut.frDeg.toFixed(1)),
      activeSource: steerOut.activeSource,
      zone: this.physics.currentZone,
      muSurface: Number(this.physics.currentMuSurface.toFixed(2)),
      muTire: Number(this.physics.customs.tireGripMult.toFixed(2)),
      muTotal: Number(this.physics.currentMuTotal.toFixed(2)),
      mu: Number(this.physics.currentMuTotal.toFixed(2)),
      viewMode: this.getViewMode(),
      airborne: this.physics.airborneCount === 4,
      onLoop: this.physics.onLoop,
      isFlipped: this.physics.isFlipped,
      detachedCount: this.partsSystem.getDetachedCount(),
      partsStatus: this.partsSystem.getStatusLabel(),
      headlightMode: this.headlightMode,
      turnSignal: this.turnSignal,
      triggeredTrap: landmarkEv.triggeredTrap,
      lapEvent: landmarkEv.lapEvent,
      lapState: this.facility.lapState,
      boostTriggered: landmarkEv.boostTriggered,
      ringTriggered: landmarkEv.ringTriggered,
      pinsKnockedNow: landmarkEv.pinsKnockedNow,
      nosPct: this.form === 'mecha' ? this.mecha.telemetry.jumpJetPct : Math.round(this.physics.nosFuel * 100),
      nosActive: this.physics.nosActive || this.flight.afterburner || this.mecha.hoverActive,
      stuntScore: this.stuntScore,
      newJump,
    };
    this._quietRes = { ...this._lastRes, newJump: null, shockwaveEvent: null, boostTriggered: null, ringTriggered: null, pinsKnockedNow: 0, triggeredTrap: null, lapEvent: null, bossHit: null };
    return this._lastRes;
  }

  _renderDashboard(steerOut, mph = 0, gear = 'D1', throttle = 0, brake = 0) {
    // The in-car screen is only seen from the cockpit; redrawing + re-uploading it every frame
    // (a GPU sync on Windows) was wasted work in the outside views. 20 Hz is plenty for a gauge.
    const vm = this.getViewMode();
    if (vm === 'chase') return;
    const now = performance.now();
    if (now - (this._dashLastT || 0) < 50) return;
    this._dashLastT = now;
    const ctx = this.dashCtx;
    const w = this.dashCanvas.width;
    const h = this.dashCanvas.height;

    const alertBg = this.physics.isFlipped || this.physics.wallHitTimer > 0;
    ctx.fillStyle = alertBg ? '#2b1218' : '#090f1d';
    ctx.fillRect(0, 0, w, h);

    ctx.strokeStyle = this.physics.isFlipped ? '#ef4444' : this.physics.wallHitTimer > 0 ? '#f59e0b' : '#1e3a5f';
    ctx.lineWidth = 4;
    ctx.strokeRect(4, 4, w - 8, h - 8);

    // RPM bar across top
    const rpmFrac = THREE.MathUtils.clamp((this.physics.engineRpm - 850) / 6550, 0, 1);
    for (let i = 0; i < 24; i++) {
      const on = i / 24 < rpmFrac;
      const col = i > 19 ? '#ef4444' : i > 14 ? '#f59e0b' : '#38bdf8';
      ctx.fillStyle = on ? col : 'rgba(148, 163, 184, 0.14)';
      ctx.fillRect(28 + i * 19, 14, 14, 18);
    }

    // Center Digital Speedometer + Flip Alert
    ctx.fillStyle = this.physics.isFlipped ? '#fca5a5' : '#f8fafc';
    // Digits sit in the lower half of the screen, below the steering wheel rim seen from the seat.
    ctx.font = '800 52px "SF Mono", Menlo, monospace';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(this.physics.isFlipped ? 'FLIP' : String(mph).padStart(2, '0'), w / 2, 118);

    ctx.fillStyle = '#38bdf8';
    ctx.font = '700 15px "SF Mono", Menlo, monospace';
    ctx.fillText(
      this.physics.isFlipped ? 'PRESS FLIP UP BUTTON' : `MPH · ${gear} · SW ${Math.round(steerOut.wheelAngleDeg)}°`,
      w / 2,
      158
    );

    ctx.fillStyle = '#94a3b8';
    ctx.font = '600 12px "SF Mono", Menlo, monospace';
    ctx.fillText(`FL ${steerOut.flDeg.toFixed(1)}° / FR ${steerOut.frDeg.toFixed(1)}° · μ ${this.physics.currentMu.toFixed(2)}`.slice(0, 34), w / 2, 178);

    // Live GAS (green) & BRAKE (red) bars
    const pedH = 66;
    ctx.fillStyle = 'rgba(30, 41, 59, 0.85)';
    ctx.fillRect(156, 62, 10, pedH);
    ctx.fillRect(w - 166, 62, 10, pedH);
    ctx.fillStyle = '#ef4444';
    ctx.fillRect(156, 62 + pedH * (1 - brake), 10, pedH * brake);
    ctx.fillStyle = '#34d399';
    ctx.fillRect(w - 166, 62 + pedH * (1 - throttle), 10, pedH * throttle);

    // Left: 1400m × 1400m Organized Proving-Ground Radar Map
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

    // Draw 5.6 km Proving Grounds Arterial Network, Speedway Oval & 8-Friction Lanes on Radar
    ctx.strokeStyle = 'rgba(148, 163, 184, 0.35)';
    ctx.lineWidth = 2;
    const [cx0, cy0] = toMap(0, -1950);
    const [, cy1] = toMap(0, 1200);
    ctx.beginPath(); ctx.moveTo(cx0, cy0); ctx.lineTo(cx0, cy1); ctx.stroke();
    const [wx0, wy0] = toMap(-1350, 0);
    const [ex1] = toMap(1780, 0);
    ctx.beginPath(); ctx.moveTo(wx0, wy0); ctx.lineTo(ex1, wy0); ctx.stroke();

    // West 8 Parallel Friction Lanes
    for (const ln of this.facility.frictionLanes) {
      const [px1, pz1] = toMap(ln.cx - ln.hx, ln.cz - ln.hz);
      const [px2, pz2] = toMap(ln.cx + ln.hx, ln.cz + ln.hz);
      ctx.fillStyle = ln.accent;
      ctx.globalAlpha = 0.5;
      ctx.fillRect(px1, pz1, Math.max(2, px2 - px1), Math.max(3, pz2 - pz1));
      ctx.globalAlpha = 1.0;
    }

    // Twister Raceway road course
    const rw = this.facility.raceway;
    if (rw) {
      ctx.strokeStyle = '#f97316'; ctx.lineWidth = 2.5; ctx.beginPath();
      for (let i = 0; i <= rw.N; i += 12) { const [mx, mz] = toMap(rw.x[i % rw.N], rw.z[i % rw.N]); if (i) ctx.lineTo(mx, mz); else ctx.moveTo(mx, mz); }
      ctx.stroke();
    }

    for (const lp of this.facility.loops) {
      const [lx, lz] = toMap(lp.entryX + lp.shiftX * 0.5, lp.centerZ);
      ctx.strokeStyle = lp.accent;
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.arc(lx, lz, 4, 0, Math.PI * 2);
      ctx.stroke();
    }

    // Live Player Car Heading Arrow
    const [cx, cz] = toMap(this.physics.position.x, this.physics.position.z);
    const fwd = new THREE.Vector3(0, 0, -1).applyQuaternion(this.physics.quaternion);
    const ang = Math.atan2(fwd.z, fwd.x);
    ctx.save();
    ctx.translate(cx, cz);
    ctx.rotate(ang);
    ctx.fillStyle = '#34d399';
    ctx.beginPath();
    ctx.moveTo(7, 0); ctx.lineTo(-5, -4); ctx.lineTo(-5, 4);
    ctx.closePath();
    ctx.fill();
    ctx.restore();

    // Right: 4-Corner Suspension Load Bars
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
