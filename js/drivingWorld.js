import * as THREE from 'three';
import { TestFacility, FACILITY_HALF_SIZE, DISTRICT_SPAWNS } from './testFacility.js';
import { VehiclePhysics, DEFAULT_CUSTOMS, CUSTOMS_PRESETS } from './vehiclePhysics.js';
import { SteeringSystem } from './steeringSystem.js';
import { DetachablePartsSystem } from './partReassembly.js';

export { DEFAULT_CUSTOMS, CUSTOMS_PRESETS, DISTRICT_SPAWNS };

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
    this.physics = new VehiclePhysics(this.facility);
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

    // Functional Automotive Lighting & Fun Stunt Score state
    this.headlightMode = 'low'; // 'low' | 'high' | 'off'
    this.turnSignal = 'off';    // 'off' | 'left' | 'right'
    this._lastJumpIdSeen = 0;
    this.stuntScore = 0;

    this._buildCarRig();
    this._syncVisualsFromPhysics();
    this._bindCanvasClick();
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
        this.bodyPaintMat.emissive.set('#000000');
        this.bodyPaintMat.emissiveIntensity = 0;
      } else if (c.paintFinish === 'pearl') {
        this.bodyPaintMat.map = null;
        this.bodyPaintMat.roughness = 0.14;
        this.bodyPaintMat.metalness = 0.86;
        this.bodyPaintMat.emissive.set(c.paintColor);
        this.bodyPaintMat.emissiveIntensity = 0.16;
      } else if (c.paintFinish === 'chrome') {
        this.bodyPaintMat.map = null;
        this.bodyPaintMat.roughness = 0.04;
        this.bodyPaintMat.metalness = 0.98;
        this.bodyPaintMat.emissive.set('#1e293b');
        this.bodyPaintMat.emissiveIntensity = 0.08;
      } else if (c.paintFinish === 'carbon') {
        this.bodyPaintMat.map = this._carbonTex;
        this.bodyPaintMat.roughness = 0.36;
        this.bodyPaintMat.metalness = 0.42;
        this.bodyPaintMat.emissive.set('#000000');
        this.bodyPaintMat.emissiveIntensity = 0;
      } else {
        // Gloss Metallic (Default)
        this.bodyPaintMat.map = null;
        this.bodyPaintMat.roughness = 0.22;
        this.bodyPaintMat.metalness = 0.72;
        this.bodyPaintMat.emissive.set('#000000');
        this.bodyPaintMat.emissiveIntensity = 0;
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
    this.physics.reset(0, 135, 0);
    this.steering.reset();
    this.facility.resetCones();
    this._syncVisualsFromPhysics();
    this._applyCameraMode();
  }

  warpToDistrict(districtId) {
    const d = DISTRICT_SPAWNS[districtId] || DISTRICT_SPAWNS.hub;
    this.partsSystem.resetAllAttached();
    this.physics.reset(d.x, d.z, d.yaw);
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
      3600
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

    const cockpitFill = new THREE.PointLight('#e2e8f0', 1.35, 3.2);
    cockpitFill.position.set(0, 0.88, 0.05);
    this.carRig.add(cockpitFill);

    const dashGlow = new THREE.PointLight('#38bdf8', 0.55, 1.4);
    dashGlow.position.set(0, 0.50, -0.48);
    this.carRig.add(dashGlow);

    // === INTACT RIGID EXTERIOR CHASSIS (LIVE CUSTOMS MATERIALS, ZERO DESTRUCTION / ZERO SMOKE) ===
    const bodyPaintMat = new THREE.MeshStandardMaterial({ color: '#1d4ed8', roughness: 0.22, metalness: 0.72 });
    const trimMat = new THREE.MeshStandardMaterial({ color: '#181e2c', roughness: 0.65, metalness: 0.3 });
    const chromeMat = new THREE.MeshStandardMaterial({ color: '#cbd5e1', roughness: 0.25, metalness: 0.85 });
    const glassMat = new THREE.MeshStandardMaterial({
      color: '#0f172a',
      roughness: 0.08,
      metalness: 0.9,
      transparent: true,
      opacity: 0.72,
    });
    this.bodyPaintMat = bodyPaintMat;
    this.glassMat = glassMat;
    this.brakeLightMat = new THREE.MeshStandardMaterial({
      color: '#ef4444',
      emissive: '#ef4444',
      emissiveIntensity: 0.45,
    });

    const lowerTub = new THREE.Mesh(new THREE.BoxGeometry(1.66, 0.38, 4.02), bodyPaintMat);
    lowerTub.position.set(0, 0.04, 0.05);
    this.carRig.add(lowerTub);

    // === 25 INDIVIDUALLY DETACHABLE EXTERIOR PARTS (Wheels, Windows, Doors, Roof, Hood, Bumpers, Lights, Mirrors, Skirts, Trunk, Spoiler) ===
    const hood = new THREE.Mesh(new THREE.BoxGeometry(1.62, 0.14, 1.45), bodyPaintMat);
    hood.position.set(0, 0.34, -1.40);
    hood.rotation.x = 0.05;
    this.carRig.add(hood);
    this.partsSystem.registerPart('hood', hood, this.carRig);

    const frontBumper = new THREE.Mesh(new THREE.BoxGeometry(1.82, 0.30, 0.24), trimMat);
    frontBumper.position.set(0, 0.02, -2.14);
    this.carRig.add(frontBumper);
    this.partsSystem.registerPart('frontBumper', frontBumper, this.carRig);

    const grille = new THREE.Mesh(new THREE.BoxGeometry(1.24, 0.20, 0.10), trimMat);
    grille.position.set(0, 0.16, -2.10);
    this.carRig.add(grille);
    this.partsSystem.registerPart('grille', grille, this.carRig);

    const rearBumper = new THREE.Mesh(new THREE.BoxGeometry(1.82, 0.30, 0.24), trimMat);
    rearBumper.position.set(0, 0.02, 2.22);
    this.carRig.add(rearBumper);
    this.partsSystem.registerPart('rearBumper', rearBumper, this.carRig);

    const leftDoor = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.46, 1.56), bodyPaintMat);
    leftDoor.position.set(-0.88, 0.14, 0.08);
    this.carRig.add(leftDoor);
    this.partsSystem.registerPart('leftDoor', leftDoor, this.carRig);

    const rightDoor = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.46, 1.56), bodyPaintMat);
    rightDoor.position.set(0.88, 0.14, 0.08);
    this.carRig.add(rightDoor);
    this.partsSystem.registerPart('rightDoor', rightDoor, this.carRig);

    const sideSkirtL = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.14, 2.15), trimMat);
    sideSkirtL.position.set(-0.90, -0.14, 0.08);
    this.carRig.add(sideSkirtL);
    this.partsSystem.registerPart('sideSkirtL', sideSkirtL, this.carRig);

    const sideSkirtR = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.14, 2.15), trimMat);
    sideSkirtR.position.set(0.90, -0.14, 0.08);
    this.carRig.add(sideSkirtR);
    this.partsSystem.registerPart('sideSkirtR', sideSkirtR, this.carRig);

    const headMat = new THREE.MeshBasicMaterial({ color: '#e0f2fe' });
    this.headMat = headMat;
    this.reverseLightMat = new THREE.MeshStandardMaterial({ color: '#f8fafc', emissive: '#ffffff', emissiveIntensity: 0.0 });
    this.signalLeftMat = new THREE.MeshStandardMaterial({ color: '#f59e0b', emissive: '#f59e0b', emissiveIntensity: 0.08 });
    this.signalRightMat = new THREE.MeshStandardMaterial({ color: '#f59e0b', emissive: '#f59e0b', emissiveIntensity: 0.08 });

    for (const sx of [-0.66, 0.66]) {
      const sideTag = sx < 0 ? 'L' : 'R';
      const hl = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.12, 0.10), headMat);
      hl.position.set(sx, 0.18, -2.11);
      this.carRig.add(hl);
      this.partsSystem.registerPart(`headlight${sideTag}`, hl, this.carRig);

      const sigMat = sx < 0 ? this.signalLeftMat : this.signalRightMat;
      const fSig = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.08, 0.08), sigMat);
      fSig.position.set(sx * 1.24, 0.18, -2.11);
      const rSig = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.09, 0.08), sigMat);
      rSig.position.set(sx * 1.24, 0.24, 2.21);
      const revL = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.09, 0.08), this.reverseLightMat);
      revL.position.set(sx * 0.48, 0.24, 2.21);
      this.carRig.add(fSig, rSig, revL);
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
    this.carRig.add(this.headSpotL, headTargetL, this.headSpotR, headTargetR);

    // Clean Emissive Underglow Neon Strips + Point Light (Zero Smoke Particles!)
    this.underglowMat = new THREE.MeshBasicMaterial({ color: '#38bdf8' });
    const ugL = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.03, 3.2), this.underglowMat);
    ugL.position.set(-0.84, -0.17, 0.05);
    const ugR = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.03, 3.2), this.underglowMat);
    ugR.position.set(0.84, -0.17, 0.05);
    const ugF = new THREE.Mesh(new THREE.BoxGeometry(1.56, 0.03, 0.06), this.underglowMat);
    ugF.position.set(0, -0.17, -1.96);
    const ugB = new THREE.Mesh(new THREE.BoxGeometry(1.56, 0.03, 0.06), this.underglowMat);
    ugB.position.set(0, -0.17, 2.08);
    this.underglowLight = new THREE.PointLight('#38bdf8', 2.8, 6.5);
    this.underglowLight.position.set(0, -0.22, 0.05);
    this.carRig.add(ugL, ugR, ugF, ugB, this.underglowLight);

    // Clean Twin Emissive Blue Nitrous Exhaust Flame Cones (zero smoke particles!)
    this.nosFlames = [];
    const flameMat = new THREE.MeshBasicMaterial({ color: '#38bdf8', transparent: true, opacity: 0.88 });
    for (const sx of [-0.46, 0.46]) {
      const cone = new THREE.Mesh(new THREE.ConeGeometry(0.11, 0.85, 10), flameMat);
      cone.rotation.x = Math.PI / 2;
      cone.position.set(sx, -0.02, 2.74);
      cone.visible = false;
      this.carRig.add(cone);
      this.nosFlames.push(cone);
    }

    const trunkLid = new THREE.Mesh(new THREE.BoxGeometry(1.66, 0.22, 0.95), bodyPaintMat);
    trunkLid.position.set(0, 0.36, 1.72);
    this.carRig.add(trunkLid);
    this.partsSystem.registerPart('trunkLid', trunkLid, this.carRig);

    const spoilerGroup = new THREE.Group();
    spoilerGroup.position.set(0, 0.62, 2.08);
    const spoilerWing = new THREE.Mesh(new THREE.BoxGeometry(1.76, 0.06, 0.26), trimMat);
    spoilerGroup.add(spoilerWing);
    for (const sx of [-0.6, 0.6]) {
      const sideTag = sx < 0 ? 'L' : 'R';
      const strut = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.2, 0.14), trimMat);
      strut.position.set(sx, -0.10, -0.03);
      spoilerGroup.add(strut);
      const tail = new THREE.Mesh(new THREE.BoxGeometry(0.34, 0.12, 0.09), this.brakeLightMat);
      tail.position.set(sx * 1.05, 0.24, 2.21);
      this.carRig.add(tail);
      this.partsSystem.registerPart(`taillight${sideTag}`, tail, this.carRig);
    }
    this.carRig.add(spoilerGroup);
    this.partsSystem.registerPart('spoiler', spoilerGroup, this.carRig);

    // === INDIVIDUALLY DETACHABLE WINDOWS (Windshield, Rear, Left, Right) + ROOF PANEL ===
    this.exteriorRoofGroup = new THREE.Group();
    const windshield = new THREE.Mesh(new THREE.BoxGeometry(1.48, 0.62, 0.05), glassMat);
    windshield.position.set(0, 0.62, -0.66);
    windshield.rotation.x = 0.56;
    const rearWindow = new THREE.Mesh(new THREE.BoxGeometry(1.48, 0.60, 0.05), glassMat);
    rearWindow.position.set(0, 0.62, 1.12);
    rearWindow.rotation.x = -0.52;
    const leftWindow = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.48, 1.56), glassMat);
    leftWindow.position.set(-0.76, 0.62, 0.22);
    const rightWindow = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.48, 1.56), glassMat);
    rightWindow.position.set(0.76, 0.62, 0.22);
    const roofCap = new THREE.Mesh(new THREE.BoxGeometry(1.50, 0.08, 1.46), bodyPaintMat);
    roofCap.position.set(0, 0.91, 0.25);

    this.exteriorRoofGroup.add(windshield, rearWindow, leftWindow, rightWindow, roofCap);
    this.carRig.add(this.exteriorRoofGroup);

    this.partsSystem.registerPart('windshield', windshield, this.exteriorRoofGroup);
    this.partsSystem.registerPart('rearWindow', rearWindow, this.exteriorRoofGroup);
    this.partsSystem.registerPart('leftWindow', leftWindow, this.exteriorRoofGroup);
    this.partsSystem.registerPart('rightWindow', rightWindow, this.exteriorRoofGroup);
    this.partsSystem.registerPart('roofCap', roofCap, this.exteriorRoofGroup);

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
      const caliper = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.15, 0.11), caliperMat);
      caliper.position.set(wPhys.localMount.x < 0 ? -0.04 : 0.04, 0.02, wPhys.isFront ? 0.11 : -0.11);
      const rotor = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.18, 0.05, 16), chromeMat);
      rotor.rotation.z = Math.PI / 2;
      steerPivot.add(caliper, rotor);

      const spinGroup = new THREE.Group();
      steerPivot.add(spinGroup);

      // Complete detachable wheel assembly (tire + rim + spokes + hubcap detach together as 1 physical wheel!)
      const wheelAssembly = new THREE.Group();
      const tire = new THREE.Mesh(
        new THREE.CylinderGeometry(this.physics.wheelRadius, this.physics.wheelRadius, 0.27, 22),
        tireMat
      );
      tire.rotation.z = Math.PI / 2;
      const rim = new THREE.Mesh(new THREE.CylinderGeometry(0.21, 0.21, 0.28, 16), rimMat);
      rim.rotation.z = Math.PI / 2;
      const spoke1 = new THREE.Mesh(new THREE.BoxGeometry(0.29, 0.36, 0.05), spokeAccentMat);
      const spoke2 = new THREE.Mesh(new THREE.BoxGeometry(0.29, 0.05, 0.36), chromeMat);
      const hubcap = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.18, 0.04, 14), chromeMat);
      hubcap.rotation.z = Math.PI / 2;
      hubcap.position.set(wPhys.localMount.x < 0 ? -0.15 : 0.15, 0, 0);

      wheelAssembly.add(tire, rim, spoke1, spoke2, hubcap);
      spinGroup.add(wheelAssembly);
      this.partsSystem.registerPart(`wheel_${wPhys.id}`, wheelAssembly, spinGroup, { wheelIndex: i });

      this.carRig.add(steerPivot);
      this.wheelVisuals.push({ steerPivot, spinGroup });
    }

    // === COCKPIT INTERIOR + INTERACTIVE 3D CONSOLE BUTTONS ===
    this.cockpitOnlyGroup = new THREE.Group();
    this.carRig.add(this.cockpitOnlyGroup);

    const dashBody = new THREE.Mesh(new THREE.BoxGeometry(1.62, 0.36, 0.62), trimMat);
    dashBody.position.set(0, 0.26, -0.72);
    this.cockpitOnlyGroup.add(dashBody);

    const bezel = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.17, 0.08), trimMat);
    bezel.position.set(0, 0.515, -0.63);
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

    for (const sx of [-0.90, 0.90]) {
      const sideTag = sx < 0 ? 'L' : 'R';
      const housing = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.095, 0.08), bodyPaintMat);
      housing.position.set(sx, 0.52, -0.68);
      this.carRig.add(housing);
      this.partsSystem.registerPart(`mirror${sideTag}`, housing, this.carRig);
    }

    this._buildCockpitConsoleButtons(trimMat);
    this._buildSteeringWheel();
    this._applyCameraMode();
    this._renderDashboard({ wheelAngleDeg: 0, flDeg: 0, frDeg: 0, activeSource: 'CENTER' });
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

    const backing = new THREE.Mesh(new THREE.BoxGeometry(0.255, 0.235, 0.032), trimMat);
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
      const mesh = new THREE.Mesh(new THREE.BoxGeometry(s.w, s.h, 0.022), mat);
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
    this.canvas.addEventListener('pointerdown', (e) => {
      if (!this.active || this.getViewMode() === 'chase') return;
      const rect = this.canvas.getBoundingClientRect();
      const ndc = new THREE.Vector2(
        ((e.clientX - rect.left) / rect.width) * 2 - 1,
        -((e.clientY - rect.top) / rect.height) * 2 + 1
      );
      this._raycaster.setFromCamera(ndc, this.camera);
      const hits = this._raycaster.intersectObjects(this.cockpitButtons.map((b) => b.mesh), false);
      if (hits.length > 0) {
        const btn = this.cockpitButtons.find((b) => b.mesh === hits[0].object);
        if (btn) this._triggerCockpitButton(btn);
      }
    });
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
    this.carRig.updateMatrixWorld(true);

    for (let i = 0; i < 4; i++) {
      const w = this.physics.wheels[i];
      const vis = this.wheelVisuals[i];
      vis.steerPivot.position.set(w.localMount.x, w.hubLocalY, w.localMount.z);
      vis.steerPivot.rotation.y = -w.steerRad;
      vis.spinGroup.rotation.x = -w.spinAngle;
    }
  }

  stepDriving(dt, leftHand, rightHand, driveInputs) {
    const clampedDt = Math.min(dt, 0.05);
    const {
      mode = 'keyboard',
      rawStick = 0,
      gyroTiltDeg = 0,
      lookYawDeg = 0,
      lookPitchDeg = 0,
      gyroEnabled = false,
      keyboardSteer = 0,
      cameraSteerDeg = null,
      cameraHoldingLeft = false,
      cameraHoldingRight = false,
      leftCurlPreview = 0.85,
      rightCurlPreview = 0.85,
      throttle = 0,
      brake = 0,
      handbrake = false,
      boostShift = false,
    } = driveInputs;

    const cameraHoldingAny = mode === 'camera' && (cameraHoldingLeft || cameraHoldingRight);
    const maxW = this.steering.maxWheelDeg;
    const cameraWheelDeg = cameraHoldingAny ? THREE.MathUtils.clamp(cameraSteerDeg ?? 0, -maxW, maxW) : null;

    // === FIXED 120 Hz NEWTONIAN PHYSICS & STEERING ACCUMULATOR ===
    let effThrottle = throttle;
    if (this.autoCruise && throttle < 0.05 && brake < 0.05 && !handbrake && !this.physics.isFlipped) {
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

      this._physAccumulator -= PHYS_DT;
    }

    const visualWheelRotZ = -steerOut.wheelAngleRad;
    this.wheelGroup.rotation.z = visualWheelRotZ;
    this.brakeLightMat.emissiveIntensity = brake > 0.05 || handbrake ? 2.8 : 0.45;
    if (this.reverseLightMat) {
      this.reverseLightMat.emissiveIntensity = this.physics.getPrimarySelector() === 'R' ? 2.6 : 0.0;
    }
    const blinkOn = Math.floor(performance.now() / 360) % 2 === 0;
    if (this.signalLeftMat) this.signalLeftMat.emissiveIntensity = this.turnSignal === 'left' && blinkOn ? 2.6 : 0.06;
    if (this.signalRightMat) this.signalRightMat.emissiveIntensity = this.turnSignal === 'right' && blinkOn ? 2.6 : 0.06;

    // Consume high-impulse crash events -> detach exterior panels dynamically (NEVER destroys chassis!)
    const crashEv = this.physics.consumeImpactEvent();
    if (crashEv) {
      this.partsSystem.triggerCrashDetachment(crashEv.dv, crashEv.carPos, crashEv.carVel, false);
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
        fl.visible = this.physics.nosActive;
        if (fl.visible) fl.scale.set(1, flick, 1);
      }
    }

    // Sync intact chassis, 4 suspension wheels, mystical detachable parts, interactive landmarks & cones (ZERO smoke!)
    this._syncVisualsFromPhysics();
    this.partsSystem.update(clampedDt);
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
    if (this.physics.lastJumpPopup && this.physics.lastJumpPopup.id !== this._lastJumpIdSeen) {
      this._lastJumpIdSeen = this.physics.lastJumpPopup.id;
      newJump = this.physics.lastJumpPopup;
      this.stuntScore += Math.round(newJump.distFt * 5);
    }

    // Smooth User-Relative Joy-Con Head-Look Glance (Yaw ψ_user) & Camera Pitch (Pitch θ_user) — NEVER affects steering!
    const targetLookYaw = mode === 'switch' && gyroEnabled ? THREE.MathUtils.degToRad(THREE.MathUtils.clamp(lookYawDeg, -52, 52)) : 0;
    const targetLookPitch = mode === 'switch' && gyroEnabled ? THREE.MathUtils.degToRad(THREE.MathUtils.clamp(lookPitchDeg * 0.45, -20, 20)) : 0;
    const lookAlpha = 1 - Math.exp(-10 * clampedDt);
    this._lookYawSmooth = THREE.MathUtils.lerp(this._lookYawSmooth, targetLookYaw, lookAlpha);
    this._lookPitchSmooth = THREE.MathUtils.lerp(this._lookPitchSmooth, targetLookPitch, lookAlpha);

    // Loop-safe Chase Cam & Cockpit Head-Look
    if (this.getViewMode() === 'chase') {
      const fwd = new THREE.Vector3(0, 0, -1).applyQuaternion(this.physics.quaternion);
      const carUp = new THREE.Vector3(0, 1, 0).applyQuaternion(this.physics.quaternion);
      const targetUp = this.physics.onLoop ? carUp : new THREE.Vector3(0, 1, 0);
      if (!this.physics.onLoop) {
        fwd.y = 0;
        if (fwd.lengthSq() > 0.001) fwd.normalize();
        else fwd.set(0, 0, -1);
      }

      const lookFwd = fwd.clone().applyAxisAngle(targetUp, this._lookYawSmooth * 0.65);
      const desiredPos = this.physics.position
        .clone()
        .addScaledVector(lookFwd, -6.5)
        .addScaledVector(targetUp, 2.45 + this._lookPitchSmooth * 1.4);
      const desiredLook = this.physics.position
        .clone()
        .addScaledVector(lookFwd, 3.4)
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
      const basePitch = this.getViewMode() === 'wide' ? -0.14 : -0.10;
      this.camera.rotation.set(basePitch + this._lookPitchSmooth, this._lookYawSmooth, 0, 'YXZ');
    }

    // True Ground Speed strictly from rigid-body linear velocity projected onto chassis forward axis!
    const absFwdMps = Math.abs(this.physics.forwardSpeedMps);
    const mph = Math.round(absFwdMps * 2.23694);
    const kmh = Math.round(absFwdMps * 3.6);
    const gear = this.physics.getGearLabel();
    this._renderDashboard(steerOut, mph, gear, throttle, brake);
    this.renderer.render(this.scene, this.camera);

    return {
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
      nosPct: Math.round(this.physics.nosFuel * 100),
      nosActive: this.physics.nosActive,
      stuntScore: this.stuntScore,
      newJump,
    };
  }

  _renderDashboard(steerOut, mph = 0, gear = 'D1', throttle = 0, brake = 0) {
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
    ctx.font = '800 64px "SF Mono", Menlo, monospace';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(this.physics.isFlipped ? 'FLIP' : String(mph).padStart(2, '0'), w / 2, 86);

    ctx.fillStyle = '#38bdf8';
    ctx.font = '700 15px "SF Mono", Menlo, monospace';
    ctx.fillText(
      this.physics.isFlipped ? 'PRESS FLIP UP BUTTON' : `MPH · ${gear} · SW ${Math.round(steerOut.wheelAngleDeg)}°`,
      w / 2,
      134
    );

    ctx.fillStyle = '#94a3b8';
    ctx.font = '600 12px "SF Mono", Menlo, monospace';
    ctx.fillText(`FL ${steerOut.flDeg.toFixed(1)}° / FR ${steerOut.frDeg.toFixed(1)}° · μ ${this.physics.currentMu.toFixed(2)}`, w / 2, 160);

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

    // East 4.0 km Elliptical Superspeedway Oval
    const [swL, swT] = toMap(this.facility.speedway.xMin - 280, -280);
    const [swR, swB] = toMap(this.facility.speedway.xMax + 280, 280);
    ctx.strokeStyle = '#fbbf24';
    ctx.lineWidth = 2.5;
    ctx.strokeRect(swL, swT, swR - swL, swB - swT);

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
