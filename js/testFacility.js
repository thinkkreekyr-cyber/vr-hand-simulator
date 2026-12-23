import * as THREE from 'three';
import { TerrainWorld, ringPlaneGeometry } from './terrainWorld.js';
import { Circuits } from './circuits.js';
import { Raceway } from './raceway.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

/**
 * 5.6 km × 5.6 km Interconnected Automotive Proving Grounds, Elliptical Superspeedway & Open-Road Network:
 *   - Default ground/highway/loop friction: strictly μ_surface = 1.00 (deterministic, zero RNG slipperiness).
 *   - ZERO passive/ghost geometry: every highway, loop, bridge, overpass, bank, ramp & lane is backed by
 *     active multi-level 3D contact colliders with verified outward normals.
 *
 * Districts:
 *   A. Central Proving Grounds Hub (x=0, z=0) & TWO Bidirectional Loop-de-Loops (R=25m & R=40m, 14m decks,
 *      symmetric -0.05m flush clothoid entrances on BOTH North & South mouths).
 *   B. East Artery -> 4.0 km Professional Banked Elliptical Superspeedway (two 1,000m straights, 0°->12°->22°->30°
 *      progressive banking, SAFER walls, parallel Pit Lane, Start/Finish Lap Timer & Animated Flags).
 *   C. North Artery -> Mountain Touge Switchbacks, Canyon Suspension Bridge, Summit Turnaround Plaza &
 *      Runaway Truck Gravel Escape Ramps (μ=0.45, high rolling resistance).
 *   D. West Artery -> 8 Parallel Multi-Friction Lanes (μ = 0.01, 0.15, 0.45, 1.00, 1.50, 2.50, 5.00, 10.00),
 *      Graduated 15°/25°/35° Mega-Jumps with matched landing aprons & 15m markers, Suspension Moguls/Washboards,
 *      20°/30°/40° Hill-Climb Grades & 4.8 km Top-Speed Salt Flat.
 *   E. South Artery -> Gymkhana 50m/100m Concentric Skidpads, Auto-Reset Slalom Corridor, Figure-8 &
 *      Multi-Level Cloverleaf Highway Overpass (y = 8.5m solid bridge deck + 4 corkscrew ramps).
 *   F. Interactive World Landmarks: 6 Live LED Speed-Trap Radar Gantries & Animated Speedway Wind-Socks/Flags.
 */

export const FACILITY_HALF_SIZE = 2800;

export const DISTRICT_SPAWNS = {
  hub:       { label: 'Central Hub & Loops',         x: 0,     z: 135,   yaw: 0 },
  arena:     { label: 'Boss Arena (OMEGA-TITAN)',    x: 760,   z: 942,   yaw: 0 },
  raceway:   { label: 'Twister Raceway',             x: 870,   z: -60,   yaw: Math.PI },
  touge:     { label: 'North Mountain Touge',        x: 0,     z: -512,  yaw: 0 },
  darkhill:  { label: 'Dark Hill Winding Pass',      x: 0,     z: -1190, yaw: 0 },
  summit:    { label: 'Mountain Summit (+56m)',      x: 0,     z: -1940, yaw: Math.PI },
  friction:  { label: '8-Friction Complex',          x: -367,  z: 270,   yaw: 0 },
  supergrip: { label: 'μ=10.00 Super-Grip',          x: -540,  z: 250,   yaw: 0 },
  jumps:     { label: 'Mega-Jumps & Moguls',         x: -730,  z: 260,   yaw: 0 },
  saltflat:  { label: '4.8km Salt Flat',             x: -1320, z: 1800,  yaw: 0 },
  gymkhana:  { label: 'Gymkhana & Overpass',         x: 0,     z: 360,   yaw: Math.PI },
};

// === PROCEDURAL TEXTURES ===

function createAsphaltPadTexture() {
  const c = document.createElement('canvas');
  c.width = 512; c.height = 512;
  const ctx = c.getContext('2d');
  ctx.fillStyle = '#2b323d';
  ctx.fillRect(0, 0, 512, 512);
  ctx.strokeStyle = 'rgba(255,255,255,0.035)';
  ctx.lineWidth = 2;
  for (let i = 0; i <= 512; i += 64) {
    ctx.beginPath(); ctx.moveTo(i, 0); ctx.lineTo(i, 512); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(0, i); ctx.lineTo(512, i); ctx.stroke();
  }
  for (let i = 0; i < 1600; i++) {
    ctx.fillStyle = i % 2 === 0 ? 'rgba(255,255,255,0.025)' : 'rgba(0,0,0,0.06)';
    ctx.fillRect((i * 73) % 512, (i * 151) % 512, 2, 2);
  }
  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(320, 320);
  tex.anisotropy = 8;
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function createHighwayTexture(asphaltHex = '#232934', centerColor = '#f8fafc', edgeColor = '#f59e0b') {
  const c = document.createElement('canvas');
  c.width = 256; c.height = 256;
  const ctx = c.getContext('2d');
  ctx.fillStyle = asphaltHex;
  ctx.fillRect(0, 0, 256, 256);
  for (let i = 0; i < 400; i++) {
    ctx.fillStyle = i % 2 === 0 ? 'rgba(255,255,255,0.03)' : 'rgba(0,0,0,0.08)';
    ctx.fillRect((i * 53) % 256, (i * 97) % 256, 2, 2);
  }
  ctx.fillStyle = edgeColor;
  ctx.fillRect(10, 0, 6, 256);
  ctx.fillRect(240, 0, 6, 256);
  ctx.fillStyle = centerColor;
  for (let y = 16; y < 256; y += 64) {
    ctx.fillRect(125, y, 6, 32);
  }
  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = THREE.ClampToEdgeWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.anisotropy = 8;
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function createSuperGripHexTexture() {
  const c = document.createElement('canvas');
  c.width = 256; c.height = 256;
  const ctx = c.getContext('2d');
  ctx.fillStyle = '#141310';
  ctx.fillRect(0, 0, 256, 256);
  const r = 24;
  const dx = r * 1.5;
  const dy = r * Math.sqrt(3);
  ctx.strokeStyle = '#fbbf24';
  ctx.lineWidth = 2.2;
  for (let row = -1; row < 8; row++) {
    for (let col = -1; col < 10; col++) {
      const cx = col * dx;
      const cy = row * dy + (col % 2 === 0 ? 0 : dy * 0.5);
      ctx.beginPath();
      for (let k = 0; k < 6; k++) {
        const a = (k * Math.PI) / 3;
        const px = cx + r * Math.cos(a);
        const py = cy + r * Math.sin(a);
        if (k === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      }
      ctx.closePath();
      ctx.stroke();
    }
  }
  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(14, 48);
  tex.anisotropy = 8;
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function createPolymerGridTexture() {
  const c = document.createElement('canvas');
  c.width = 256; c.height = 256;
  const ctx = c.getContext('2d');
  ctx.fillStyle = '#172d5c';
  ctx.fillRect(0, 0, 256, 256);
  ctx.strokeStyle = '#38bdf8';
  ctx.lineWidth = 3;
  for (let i = 0; i <= 256; i += 32) {
    ctx.beginPath(); ctx.moveTo(i, 0); ctx.lineTo(i, 256); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(0, i); ctx.lineTo(256, i); ctx.stroke();
  }
  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(5, 42);
  tex.anisotropy = 8;
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function createGravelTexture() {
  const c = document.createElement('canvas');
  c.width = 256; c.height = 256;
  const ctx = c.getContext('2d');
  ctx.fillStyle = '#7c5d3f';
  ctx.fillRect(0, 0, 256, 256);
  const tones = ['#967451', '#5f452d', '#b08e68', '#4d3722'];
  for (let i = 0; i < 1600; i++) {
    ctx.fillStyle = tones[i % tones.length];
    ctx.fillRect((i * 47) % 256, (i * 89) % 256, 3 + (i % 3), 2 + (i % 3));
  }
  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(5, 48);
  tex.anisotropy = 8;
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function createOilTileTexture() {
  const c = document.createElement('canvas');
  c.width = 256; c.height = 256;
  const ctx = c.getContext('2d');
  ctx.fillStyle = '#1e2c3a';
  ctx.fillRect(0, 0, 256, 256);
  ctx.strokeStyle = 'rgba(148,163,184,0.28)';
  ctx.lineWidth = 2;
  for (let i = 0; i <= 256; i += 64) {
    ctx.beginPath(); ctx.moveTo(i, 0); ctx.lineTo(i, 256); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(0, i); ctx.lineTo(256, i); ctx.stroke();
  }
  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(5, 48);
  tex.anisotropy = 8;
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function createSlickTrackTexture() {
  const c = document.createElement('canvas');
  c.width = 256; c.height = 256;
  const ctx = c.getContext('2d');
  ctx.fillStyle = '#11141a';
  ctx.fillRect(0, 0, 256, 256);
  ctx.fillStyle = 'rgba(255,255,255,0.045)';
  for (let x = 24; x < 256; x += 64) ctx.fillRect(x, 0, 18, 256);
  ctx.strokeStyle = 'rgba(239,68,68,0.45)';
  ctx.lineWidth = 3;
  ctx.strokeRect(4, 4, 248, 248);
  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(4, 48);
  tex.anisotropy = 8;
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function createLoopDeckTexture(accentHex) {
  const c = document.createElement('canvas');
  c.width = 256; c.height = 512;
  const ctx = c.getContext('2d');
  ctx.fillStyle = '#1f2631';
  ctx.fillRect(0, 0, 256, 512);
  ctx.fillStyle = accentHex;
  ctx.fillRect(0, 0, 16, 512);
  ctx.fillRect(240, 0, 16, 512);
  // Bidirectional double-diamond center markers
  ctx.fillStyle = 'rgba(255,255,255,0.32)';
  for (let y = 32; y < 512; y += 64) {
    ctx.beginPath();
    ctx.moveTo(128, y - 16); ctx.lineTo(154, y); ctx.lineTo(128, y + 16); ctx.lineTo(102, y);
    ctx.closePath();
    ctx.fill();
  }
  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = THREE.ClampToEdgeWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(1, 18);
  tex.anisotropy = 8;
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function createSignTexture(topText, subText, accentHex = '#38bdf8') {
  const c = document.createElement('canvas');
  c.width = 512; c.height = 128;
  const ctx = c.getContext('2d');
  ctx.fillStyle = '#090f1d';
  ctx.fillRect(0, 0, 512, 128);
  ctx.strokeStyle = accentHex;
  ctx.lineWidth = 8;
  ctx.strokeRect(6, 6, 500, 116);
  ctx.fillStyle = accentHex;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  // Shrink each line until it fits inside the frame, so long names never clip off the board.
  const fit = (text, weight, size, family, maxW) => {
    let px = size;
    do { ctx.font = `${weight} ${px}px ${family}`; px -= 1; } while (ctx.measureText(text).width > maxW && px > 10);
  };
  fit(topText, 800, 36, '"SF Mono", Menlo, monospace', 470);
  ctx.fillText(topText, 256, 44);
  ctx.fillStyle = '#f8fafc';
  fit(subText, 700, 22, '-apple-system, sans-serif', 470);
  ctx.fillText(subText, 256, 92);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function createHazardStripeTexture() {
  const c = document.createElement('canvas');
  c.width = 256; c.height = 64;
  const ctx = c.getContext('2d');
  ctx.fillStyle = '#f59e0b';
  ctx.fillRect(0, 0, 256, 64);
  ctx.fillStyle = '#1e293b';
  for (let x = -64; x < 320; x += 48) {
    ctx.beginPath();
    ctx.moveTo(x, 0); ctx.lineTo(x + 22, 0); ctx.lineTo(x + 4, 64); ctx.lineTo(x - 18, 64);
    ctx.closePath(); ctx.fill();
  }
  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.ClampToEdgeWrapping;
  tex.repeat.set(96, 1);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export class TestFacility {
  constructor(scene) {
    this.scene = scene;
    this.staticBlocks = [];
    this.cones = [];
    this.speedTraps = [];
    this.flags = [];
    this.boostPads = [];
    this.stuntRings = [];
    this.bowlingPins = [];
    this.rampGuardrails = []; // { xMin, xMax, zMin, zMax, minY } for solid physical ramp guardrails!
    this._flagPhase = 0;

    // === A. CENTRAL HUB BIDIRECTIONAL LOOP-DE-LOOPS (μ = 1.00, 14m WIDE DECKS, SYMMETRIC -0.05m CLOTHOIDS) ===
    this.loops = [
      {
        name: 'BIDIRECTIONAL LOOP 25M',
        entryX: 0.0,       // South Mouth center
        shiftX: 18.0,      // North Mouth center at x = +18.0 (clean 4.0m gap between 14m decks!)
        centerZ: -65.0,
        radius: 25.0,      // Standard 25m Radius Loop (50m tall!)
        halfW: 7.0,        // 14.0m wide deck
        clothoidLen: 24.0, // Symmetric North & South flush clothoid aprons (-0.05m under ground)
        mu: 1.00,
        crr: 0.012,
        accent: '#38bdf8',
      },
      {
        name: 'GIANT HIGH-SPEED LOOP 40M',
        entryX: 18.0,      // Aligned straight with Loop #1's North Mouth!
        shiftX: 18.0,      // North Mouth center at x = +36.0
        centerZ: -340.0,
        radius: 40.0,      // Giant 40m Radius High-Speed Loop (80m tall!)
        halfW: 7.0,        // 14.0m wide deck
        clothoidLen: 32.0,
        mu: 1.00,
        crr: 0.012,
        accent: '#f59e0b',
      },
    ];

    // === B. EAST 4.0 KM PROFESSIONAL ELLIPTICAL SUPERSPEEDWAY (μ = 1.00) ===
    // Two 1,000m straightaways (x ∈ [780, 1780]) + two 180° banked turns (R_inner=260m, R_outer=304m, trackW=44m)
    this.speedway = {
      xMin: 780,
      xMax: 1780,
      cz: 0,
      rApronInner: 244,
      rInner: 260,
      rOuter: 304,
      trackW: 44,
      startFinishX: 1280,
      startFinishZ: 282,
      pitZMin: 222,
      pitZMax: 244,
      pitXMin: 880,
      pitXMax: 1680,
    };
    // Ramps up onto the banking where roads meet the outer wall (wall is open there).
    // Each entry runs radially out from the west turn centre (xMin, cz) along (ux, uz).
    // The superspeedway is gone: park its numbers far off the map so none of its checks ever match,
    // and put the Twister Raceway road course on its land.
    this.speedway.entries = [];
    Object.assign(this.speedway, { xMin: 1e6, xMax: 1e6 + 1000, cz: 1e6, startFinishX: 1e6, startFinishZ: 1e6 });
    this.raceway = new Raceway();
    this.lapState = {
      lapCount: 0,
      currentLapStart: null,
      lastLapSec: null,
      bestLapSec: null,
      topSpeedMph: 0,
      _prevSide: 0,
    };

    // === C. NORTH MOUNTAIN TOUGE, CANYON SUSPENSION BRIDGE & RUNAWAY ESCAPE RAMPS ===
    // Both Runaway Truck Gravel Escape Ramps branch DIRECTLY and FLUSH off the Touge viaduct!
    this.touge = {
      zStart: -520,
      zBridgeStart: -960,
      zBridgeEnd: -1180,
      bridgeY: 26.0,
      zSummit: -1940,
      summitY: 56.0,
      summitR: 54.0,
      // The two straight runaway ramps crossed the curving road diagonally (rails and deck across the lane);
      // removed until they can follow the road properly.
      escapeRamps: [],
    };

    // === D. WEST 8 PARALLEL MULTI-FRICTION TEST LANES (μ = 0.01 to 10.00, 640m LONG, ZERO OVERLAP!) ===
    this.frictionLanes = [
      { id: 'cryo_ice',     name: 'CRYO BLACK ICE',     mu: 0.01,  crr: 0.006, cx: -259, cz: 0, hx: 17, hz: 320, accent: '#7dd3fc', kind: 'ice' },
      { id: 'wet_oil',      name: 'WET OIL / TILE',     mu: 0.15,  crr: 0.012, cx: -295, cz: 0, hx: 17, hz: 320, accent: '#38bdf8', kind: 'oil' },
      { id: 'gravel_dirt',  name: 'LOOSE GRAVEL / DIRT',mu: 0.45,  crr: 0.044, cx: -331, cz: 0, hx: 17, hz: 320, accent: '#d97706', kind: 'gravel' },
      { id: 'public_asph',  name: 'PUBLIC ASPHALT',     mu: 1.00,  crr: 0.015, cx: -367, cz: 0, hx: 17, hz: 320, accent: '#cbd5e1', kind: 'asphalt' },
      { id: 'perf_tarmac',  name: 'PERFORMANCE TARMAC', mu: 1.50,  crr: 0.013, cx: -403, cz: 0, hx: 17, hz: 320, accent: '#34d399', kind: 'perf' },
      { id: 'racing_slick', name: 'RACING SLICK TRACK', mu: 2.50,  crr: 0.012, cx: -439, cz: 0, hx: 17, hz: 320, accent: '#ef4444', kind: 'slick' },
      { id: 'polymer_bank', name: 'POLYMER GRIP LANE',  mu: 5.00,  crr: 0.013, cx: -475, cz: 0, hx: 17, hz: 320, accent: '#60a5fa', kind: 'polymer' },
      { id: 'super_grip',   name: 'SUPER-GRIP ZONE',    mu: 10.00, crr: 0.014, cx: -540, cz: 0, hx: 46, hz: 320, accent: '#fbbf24', kind: 'super' },
    ];

    // Graduated Mega-Jumps (15°, 25°, 35° takeoffs + matched wide landing aprons!)
    this.megaJumps = [
      {
        name: '15° STUNT JUMP', cx: -660, halfW: 11,
        zLaunchStart: 180, zLaunchPeak: 140, launchH: 10.7,  // atan(10.7/40) = 15°
        zLandPeak: 92, zLandEnd: 32, landH: 9.0, accent: '#34d399',
      },
      {
        name: '25° MEGA JUMP', cx: -730, halfW: 12,
        zLaunchStart: 180, zLaunchPeak: 144, launchH: 16.8,  // atan(16.8/36) = 25°
        zLandPeak: 82, zLandEnd: 12, landH: 14.0, accent: '#38bdf8',
      },
      {
        name: '35° EXTREME LAUNCH', cx: -800, halfW: 13,
        zLaunchStart: 180, zLaunchPeak: 148, launchH: 22.4,  // atan(22.4/32) = 35°
        zLandPeak: 68, zLandEnd: -18, landH: 18.0, accent: '#f59e0b',
      },
    ];

    // Suspension Articulation & Hill-Climb Grades (20° / 30° / 40°)
    this.moguls = { cx: -905, zMin: -120, zMax: 160, halfW: 9.5 };
    this.washboard = { cx: -955, zMin: -120, zMax: 160, halfW: 9.5, wavelength: 10.0, amplitude: 0.28 };
    this.hillClimbs = [
      { name: '20° HILL CLIMB', cx: -1010, zStart: 160, zTopStart: 105, zTopEnd: 85, zEnd: 30, halfW: 9, height: 20.0, mu: 1.50 },
      { name: '30° HILL CLIMB', cx: -1050, zStart: 160, zTopStart: 115, zTopEnd: 95, zEnd: 40, halfW: 9, height: 26.0, mu: 2.50 },
      { name: '40° HILL CLIMB', cx: -1090, zStart: 160, zTopStart: 122, zTopEnd: 102, zEnd: 48, halfW: 9, height: 32.0, mu: 5.00 },
    ];

    // 4.8 km Laser-Flat Top-Speed Salt Flat (x = -1320, z ∈ [-2400, +2400])
    this.saltFlat = { cx: -1320, hx: 36, zMin: -2400, zMax: 2400, mu: 1.00, crr: 0.010 };

    // === E. SOUTH GYMKHANA SKIDPADS, SLALOM & MULTI-LEVEL CLOVERLEAF OVERPASS ===
    this.gymkhana = {
      cx: 0, cz: 560, rSmall: 50, rLarge: 100,
      slalomX: 135, slalomZStart: 430, slalomZEnd: 690,
      fig8X: -145, fig8Z: 560, fig8R: 42,
    };
    this.overpass = {
      cx: 0, cz: 1060, deckY: 8.5,
      bridgeHalfZ: 11, bridgeHalfX: 140, // E-W elevated bridge spanning over N-S highway!
      rampLen: 95,
      loopR: 46, // 4 corkscrew cloverleaf connector loops in each quadrant
    };

    // === F. COLOSSEUM BOSS BATTLE ARENA (250m DIAMETER, 4 OPEN 28m GATES, MULTI-TIERED PLATFORMS & DESTRUCTIBLE PILLARS) ===
    this.bossArena = {
      cx: 760,
      cz: 840,
      radius: 125,          // 250m diameter hollow Colosseum!
      wallH: 15.0,          // Open sky dome above y = 15m so Jet flies freely in & out!
      gateHalfAng: 0.145,   // ~36m wide open gates at N( -π/2 ), S( +π/2 ), E( 0 ), W( π )!
      platforms: [],        // Multi-level walkable/jumpable decks (car/mecha can walk UNDER & ON TOP!)
      coverPillars: [],     // Destructible cover pillars { id, x, z, r, h, hp, maxHp, destroyed, mesh, shards }
      rechargePads: [],     // Glowing energy recharge pads { x, z, r, glowMat, cooldown }
    };
    // Populate 8 Multi-Tiered Jump Platforms & Elevated Catwalks (diagonal quadrants clear of 4 gates!)
    for (let k = 0; k < 4; k++) {
      const ang = (Math.PI / 4) + k * (Math.PI / 2);
      // Tier 1 Jump Platform (y = 6.5m, R = 68m)
      this.bossArena.platforms.push({
        cx: 760 + Math.cos(ang) * 68,
        cz: 840 + Math.sin(ang) * 68,
        hx: 11.5, hz: 11.5, deckY: 6.5, label: `ARENA PLATFORM T1-${k + 1}`,
      });
      // Tier 2 Elevated Catwalk (y = 13.0m, R = 96m)
      this.bossArena.platforms.push({
        cx: 760 + Math.cos(ang) * 96,
        cz: 840 + Math.sin(ang) * 96,
        hx: 13.0, hz: 9.5, deckY: 13.0, label: `ARENA CATWALK T2-${k + 1}`,
      });
    }

    this._buildVisuals();

    // Grass, solid rolling hills, mountains, dusk sky and the Highlands Hill Run district.
    this.terrain = new TerrainWorld(this, this.scene, DISTRICT_SPAWNS);
    // No floating rings anywhere on the map: drop every stunt ring the districts built.
    for (const r of this.stuntRings) { if (r.mesh) { this.scene.remove(r.mesh); r.mesh.geometry.dispose(); r.mesh.material.dispose(); } }
    this.stuntRings.length = 0;
    if (this.terrain.highlandsSpawn) {
      const hs = this.terrain.highlandsSpawn;
      DISTRICT_SPAWNS.highlands = { label: 'Highlands Hill Run', x: hs.x, z: hs.z, yaw: hs.yaw };
    }
    if (this.terrain.bowlSpawn) DISTRICT_SPAWNS.bowl = { label: 'Stunt Bowl', ...this.terrain.bowlSpawn };
    if (this.terrain.megaSpawn) DISTRICT_SPAWNS.megaramp = { label: 'Mega Ramp', ...this.terrain.megaSpawn };
    if (this.terrain.citySpawn) DISTRICT_SPAWNS.city = { label: 'Neon Heights City', ...this.terrain.citySpawn };
    if (this.terrain.ranchSpawn) DISTRICT_SPAWNS.ranch = { label: 'Ranch Paddock', ...this.terrain.ranchSpawn };
    if (this.terrain.lakeSpawn) DISTRICT_SPAWNS.lake = { label: 'Crystal Lake (Boat Mode)', ...this.terrain.lakeSpawn };
    if (this.terrain.coasterSpawn) DISTRICT_SPAWNS.coaster = { label: 'Skyloop Coaster', ...this.terrain.coasterSpawn };
    try {
      this.circuits = new Circuits(this, this.terrain, this.scene);
      Object.assign(DISTRICT_SPAWNS, this.circuits.spawns);
      if (this.raceway.gates) this.circuits.lapCircuits.push({ name: 'TWISTER RACEWAY', gates: this.raceway.gates });
    } catch (e) { console.warn('circuits', e); }
    try { this._flushSupportColumns(); } catch (e) { console.warn('pillars', e); }
    try { this._batchStaticMeshes(); } catch (e) { console.warn('static batching skipped', e); }
  }

  // === ANALYTICAL TERRAIN & MULTI-LEVEL DECK EVALUATORS ===

  _evalWedgeRamp(x, z, cx, halfW, zStart, zPeak, height, dir) {
    if (Math.abs(x - cx) > halfW) return 0.0;
    // Curved transition at the ground end (zero slope where it meets the flat), straight face to the lip:
    // the old profile started at ~20° straight off the flat, which slammed the car's belly into the ramp.
    const f = 0.32, k = 1 / (1 - f / 2);
    const prof = (t) => (t < f ? (k * t * t) / (2 * f) : k * (t - f / 2));
    if (dir === -1) {
      if (z > zStart || z < zPeak) return 0.0;
      return height * prof((zStart - z) / (zStart - zPeak));
    } else {
      if (z < zStart || z > zPeak) return 0.0;
      return height * prof((z - zStart) / (zPeak - zStart));
    }
  }

  _evalTabletop(x, z, r) {
    if (Math.abs(x - r.cx) > r.halfW) return 0.0;
    // Rounded base and crest on both slopes (no hard kinks that stop the car dead).
    const f = 0.22, k = 1 / (1 - f);
    const ease = (t) => (t < f ? (k * t * t) / (2 * f) : t > 1 - f ? 1 - (k * (1 - t) * (1 - t)) / (2 * f) : k * (t - f / 2));
    if (z <= r.zStart && z >= r.zTopStart) return r.height * ease((r.zStart - z) / (r.zStart - r.zTopStart));
    if (z < r.zTopStart && z >= r.zTopEnd) return r.height;
    if (z < r.zTopEnd && z >= r.zEnd) return r.height * ease((z - r.zEnd) / (r.zTopEnd - r.zEnd));
    return 0.0;
  }

  /** Smooth Speedway Progressive Banking Height: 0° inner apron -> 12° -> 22° -> 30° upper wall */
  /** The speedway entry ramp a point lies on (within 16 m of its centre line), or null. */
  _speedwayEntryAt(x, z, halfW = 16) {
    const sw = this.speedway;
    if (x >= sw.xMin || !sw.entries) return null;
    const rx = x - sw.xMin, rz = z - sw.cz;
    for (const e of sw.entries) {
      const along = rx * e.ux + rz * e.uz;
      if (along > 0 && Math.abs(rx * e.uz - rz * e.ux) < halfW) return e;
    }
    return null;
  }

  _evalSpeedwayHeight(x, z) {
    const sw = this.speedway;
    const xClamp = THREE.MathUtils.clamp(x, sw.xMin, sw.xMax);
    const dx = x - xClamp;
    const dz = z - sw.cz;
    const r = Math.hypot(dx, dz);
    if (r <= sw.rInner || r > sw.rOuter + 70.0) return 0.0;

    // Turn factor: smooth blend from 5° straightaway crown to full 12°/22°/30° banking in 180° turns!
    const inTurn = Math.abs(dx) > 0.01 ? Math.min(1.0, Math.abs(dx) / 55.0) : 0.0;
    const bankScale = 0.20 + 0.80 * (0.5 - 0.5 * Math.cos(inTurn * Math.PI));

    if (r <= sw.rOuter + 0.05) { // small tolerance: rim vertices computed as centre + n * rOuter land a hair outside
      const u = Math.min(1, (r - sw.rInner) / sw.trackW); // 0 .. 1 across 44m width
      // Exact integral of progressive banking: 0° apron -> 11.5° lower -> 21.4° mid -> 30.0° upper wall!
      const yFull = sw.trackW * (0.36 * u * u - 0.047 * u * u * u);
      return yFull * bankScale;
    }
    // Outside the wall is open ground. The only exception is the west entry ramp (|z| < 16),
    // a 70 m drawn ramp that climbs to the top of the banking where the wall is open.
    if (r <= sw.rOuter + 70 && this._speedwayEntryAt(x, z)) {
      const yPeak = sw.trackW * 0.313 * bankScale;
      const t = 1 - (r - sw.rOuter) / 70; // 0 at the bottom, 1 at the top
      const f = 0.25, k = 1 / (1 - f);
      const e = t < f ? (k * t * t) / (2 * f) : t > 1 - f ? 1 - (k * (1 - t) * (1 - t)) / (2 * f) : k * (t - f / 2);
      return yPeak * e;
    }
    return 0.0;
  }

  /** North Mountain Touge centerline X(z) & smooth climbing elevation Y(z) */
  _tougeCenterX(z) {
    if (z > -520) return 0;
    if (z >= -960) {
      // Lower valley sweep into Canyon Bridge approach (passes cleanly through x=0 at z=-740)
      const u = (-520 - z) / 440;
      return Math.sin(u * Math.PI * 2) * 62 * Math.sin(u * Math.PI);
    }
    if (z >= -1180) {
      // Straight Canyon Suspension Bridge
      return 0;
    }
    if (z >= -1880) {
      // Upper Hairpin Switchbacks climbing smoothly to +56m summit (passes cleanly through x=0 at z=-1413.3 & -1646.7)
      const u = (-1180 - z) / 700;
      return Math.sin(u * Math.PI * 3) * 95 * Math.sin(u * Math.PI);
    }
    return 0;
  }

  /** Analytical horizontal slope dx/dz of the Touge centerline so perpendicular deck width is ALWAYS 24m! */
  _tougeSlopeX(z) {
    const dz = 0.5;
    return (this._tougeCenterX(z + dz) - this._tougeCenterX(z - dz)) / (2 * dz);
  }

  /**
   * Evaluates elevated North Touge / Canyon Bridge / Summit Plaza / Runaway Escape Ramp deck height
   * strictly inside the actual paved deck footprint (constant 24m perpendicular width, ZERO ground-level cliffs!).
   */
  _evalElevatedTougeDeck(x, z) {
    const tg = this.touge;
    if (z > tg.zStart || z < tg.zSummit - tg.summitR - 4) return null;

    // 1. Summit Turnaround Plaza (flat circular overlook at y = +56m!)
    const dSum = Math.hypot(x, z - tg.zSummit);
    if (dSum <= tg.summitR + 1.5) {
      return { height: tg.summitY, mu: 1.00, crr: 0.013, zone: 'MOUNTAIN SUMMIT PLAZA', cx: 0, halfW: tg.summitR, perpHalfW: tg.summitR, slopeX: 0, isSummit: true };
    }

    // 2. Runaway Truck Escape Ramps (branching flush off Touge downhill, climbing uphill in loose gravel μ=0.45!)
    for (const er of tg.escapeRamps) {
      if (Math.abs(x - er.cx) <= er.halfW + 0.6 && z >= er.zStart && z <= er.zEnd) {
        // s = 0 at mouth (zStart, connected flush to Touge elevation), s = 1 at uphill arrestor top (zEnd)
        const s = (z - er.zStart) / (er.zEnd - er.zStart);
        const mouthY = this._tougeBaseY(er.zStart);
        const h = mouthY + er.height * (0.65 * s + 0.35 * s * s);
        return { height: h, mu: er.mu, crr: er.crr, zone: er.name, cx: er.cx, halfW: er.halfW, perpHalfW: er.halfW, slopeX: 0, isEscape: true };
      }
    }

    // 3. Elevated Mountain Touge Viaduct & Canyon Suspension Bridge (constant 24m perpendicular road width!)
    const cx = this._tougeCenterX(z);
    const slopeX = this._tougeSlopeX(z);
    const sec = Math.hypot(1, slopeX);
    const halfRoadX = 12.2 * sec; // Keeps perpendicular width strictly 24.4m even on steep hairpins!
    if (Math.abs(x - cx) <= halfRoadX) {
      const baseY = this._tougeBaseY(z);
      const bankFrac = (x - cx) / halfRoadX;
      const bank = bankFrac * (cx !== 0 ? Math.sign(cx) * 0.42 : 0);
      const isBridge = z <= tg.zBridgeStart && z >= tg.zBridgeEnd;
      const isDarkHill = z < tg.zBridgeEnd && z > tg.zSummit + 60;
      return {
        height: Math.max(0, baseY + bank),
        mu: 1.00,
        crr: 0.013,
        zone: isBridge ? 'CANYON SUSPENSION BRIDGE' : isDarkHill ? 'DARK HILL WINDING PASS' : 'MOUNTAIN TOUGE PASS',
        cx,
        halfW: halfRoadX,
        perpHalfW: 12.2,
        slopeX,
        isSummit: false,
        isEscape: false,
      };
    }
    return null;
  }

  _evalTougeHeight(x, z) {
    // Ground-level heightfield ONLY includes the smooth entry ramp (z ∈ [-520, -610] where y < 3.0m)!
    // Everything higher is resolved cleanly via multi-level elevated deck contact so ground below is 100% open!
    if (z > this.touge.zStart || z < -610) return 0.0;
    const deck = this._evalElevatedTougeDeck(x, z);
    if (!deck || deck.height > 3.2) return 0.0;
    return deck.height;
  }

  _tougeBaseY(z) {
    const tg = this.touge;
    if (z >= tg.zStart) return 0;
    if (z >= tg.zBridgeStart) {
      const u = (tg.zStart - z) / (tg.zStart - tg.zBridgeStart);
      return tg.bridgeY * (0.5 - 0.5 * Math.cos(u * Math.PI));
    }
    if (z >= tg.zBridgeEnd) {
      return tg.bridgeY; // Flat elevated Canyon Suspension Bridge!
    }
    if (z >= tg.zSummit) {
      const u = (tg.zBridgeEnd - z) / (tg.zBridgeEnd - tg.zSummit);
      return tg.bridgeY + (tg.summitY - tg.bridgeY) * (0.5 - 0.5 * Math.cos(u * Math.PI));
    }
    return tg.summitY;
  }

  /** East Connecting Highway gentle elevation crest & S-curve */
  _evalEastArteryHeight(x, z) {
    // Crest only along the drawn road (it used to run on to x=620, an invisible hump inside the speedway).
    if (x < 220 || x > 396 || Math.abs(z) > 22) return 0.0;
    const u = (x - 220) / 176;
    const crest = 5.5 * Math.sin(u * Math.PI);
    const lat = Math.abs(z) <= 13 ? 1.0 : Math.max(0, 1 - (Math.abs(z) - 13) / 9);
    return crest * lat;
  }

  /** South Cloverleaf Overpass corkscrew ramps (ground <-> y=8.5m deck) */
  _evalOverpassGroundRampHeight(x, z) {
    const ov = this.overpass;
    // E-W highway approaches climbing onto the elevated overpass (outside the underpass span |x| > 24)
    if (Math.abs(z - ov.cz) <= ov.bridgeHalfZ + 4) {
      const absX = Math.abs(x - ov.cx);
      if (absX >= ov.bridgeHalfX && absX <= ov.bridgeHalfX + ov.rampLen) {
        const u = 1.0 - (absX - ov.bridgeHalfX) / ov.rampLen;
        return ov.deckY * (0.5 - 0.5 * Math.cos(u * Math.PI));
      }
    }
    // 4 Corkscrew Cloverleaf connector loops (in quadrants ±58, ±58 from overpass center)
    for (const sx of [-1, 1]) {
      for (const sz of [-1, 1]) {
        const lcx = ov.cx + sx * 56;
        const lcz = ov.cz + sz * 56;
        const r = Math.hypot(x - lcx, z - lcz);
        if (Math.abs(r - ov.loopR) <= 9.0) {
          // Angle 0 at N-S highway side (y=0) sweeping 270° to E-W bridge side (y=deckY)
          const ang = Math.atan2((z - lcz) * sz, (x - lcx) * sx); // -π..π
          const norm = THREE.MathUtils.clamp((ang + Math.PI) / (Math.PI * 1.65), 0, 1);
          const radFade = Math.abs(r - ov.loopR) <= 6.5 ? 1.0 : Math.max(0, 1 - (Math.abs(r - ov.loopR) - 6.5) / 2.5);
          const eased = norm * norm * (3 - 2 * norm); // flat where it meets the highway and the bridge
          return ov.deckY * eased * radFade;
        }
      }
    }
    return 0.0;
  }

  /** Boss Arena perimeter strafing banking ramps (smooth 0 -> 5.2m bowl rim, cleanly flat at all 4 wide entry gates!) */
  _evalBossArenaRimHeight(x, z) {
    const ba = this.bossArena;
    const dx = x - ba.cx;
    const dz = z - ba.cz;
    const r = Math.hypot(dx, dz);
    if (r < 98 || r > ba.radius - 1) return 0.0;
    // Smooth flat gate openings at N, S, E, W so cars/mechas enter flush at y = 0!
    const ang = Math.atan2(dz, dx);
    let minGateDist = Math.PI;
    for (const ga of [0, Math.PI / 2, Math.PI, -Math.PI, -Math.PI / 2]) {
      minGateDist = Math.min(minGateDist, Math.abs(ang - ga));
    }
    if (minGateDist < ba.gateHalfAng + 0.04) return 0.0;
    const gateFade = THREE.MathUtils.clamp((minGateDist - (ba.gateHalfAng + 0.04)) / 0.14, 0, 1);
    const u = (r - 98) / (ba.radius - 1 - 98);
    return 5.2 * (u * u) * gateFade;
  }

  /** Ground-layer heightfield (excludes elevated loops & overpass span above underpass) */
  _heightOnly(x, z) {
    let y = 0.0;

    // 1. Symmetric Flush Clothoid Aprons on BOTH North & South Mouths of Every Loop-de-Loop!
    for (const lp of this.loops) {
      const len = lp.clothoidLen;
      // South mouth (x ≈ entryX, z ∈ [centerZ, centerZ + len])
      if (Math.abs(x - lp.entryX) <= lp.halfW && z <= lp.centerZ + len && z >= lp.centerZ) {
        const s = (lp.centerZ + len - z) / len;
        y = Math.max(y, 0.14 * s * s * s);
      }
      // North mouth (x ≈ entryX + shiftX, z ∈ [centerZ - len, centerZ])
      const northX = lp.entryX + lp.shiftX;
      if (Math.abs(x - northX) <= lp.halfW && z >= lp.centerZ - len && z <= lp.centerZ) {
        const s = (z - (lp.centerZ - len)) / len;
        y = Math.max(y, 0.14 * s * s * s);
      }
    }

    // 2. East 4.0 km Elliptical Superspeedway Progressive Banking
    y = Math.max(y, this.raceway.height(x, z));
    y = Math.max(y, this._evalEastArteryHeight(x, z));

    // 3. North Mountain Touge, Canyon Suspension Bridge & Runaway Escape Ramps
    y = Math.max(y, this._evalTougeHeight(x, z));

    // 4. West Graduated Mega-Jumps (15°, 25°, 35° + matched landing aprons)
    for (const j of this.megaJumps) {
      y = Math.max(y, this._evalWedgeRamp(x, z, j.cx, j.halfW, j.zLaunchStart, j.zLaunchPeak, j.launchH, -1));
      y = Math.max(y, this._evalWedgeRamp(x, z, j.cx, j.halfW + 3, j.zLandEnd, j.zLandPeak, j.landH, 1));
    }

    // 5. West Suspension Moguls, Washboard & 20°/30°/40° Hill Climbs
    const mg = this.moguls;
    if (Math.abs(x - mg.cx) <= mg.halfW && z >= mg.zMin && z <= mg.zMax) {
      const sideSign = x >= mg.cx ? 1 : -1;
      const lat = Math.sin(Math.min(1, Math.abs(x - mg.cx) / mg.halfW) * Math.PI);
      const endFade = Math.min(1, Math.min(z - mg.zMin, mg.zMax - z) / 6.0);
      const wave = 0.5 * (1 - Math.cos(((z - mg.zMin) / 14.0) * Math.PI * 2 + (sideSign > 0 ? Math.PI : 0)));
      y = Math.max(y, 0.58 * wave * lat * endFade);
    }

    const wb = this.washboard;
    if (Math.abs(x - wb.cx) <= wb.halfW && z >= wb.zMin && z <= wb.zMax) {
      const lat = Math.min(1, (wb.halfW - Math.abs(x - wb.cx)) / 0.8);
      const end = Math.min(1, Math.min(z - wb.zMin, wb.zMax - z) / 3.0);
      const phase = ((z - wb.zMin) / wb.wavelength) * Math.PI * 2;
      y = Math.max(y, wb.amplitude * 0.5 * (1 - Math.cos(phase)) * lat * end);
    }

    for (const hc of this.hillClimbs) {
      y = Math.max(y, this._evalTabletop(x, z, hc));
    }

    // 6. South Cloverleaf Overpass Approach Ramps & Corkscrews
    y = Math.max(y, this._evalOverpassGroundRampHeight(x, z));

    // 7. Boss Battle Arena Perimeter Strafing Ramps (flat at all 4 wide gates!)
    y = Math.max(y, this._evalBossArenaRimHeight(x, z));

    // 8. Rolling hills & mountain range (only ever in open land, see terrainWorld.js)
    if (this.terrain) y = Math.max(y, this.terrain.heightAt(x, z));
    // 9. Lake: bed dips below 0. A boat (waterSurfaceActive) rides on the surface at y = 0.
    if (this.terrain && y <= 0.0001) {
      const bed = this.terrain.lakeBed(x, z);
      if (bed < 0) y = this.waterSurfaceActive ? 0 : bed;
    }

    return y;
  }

  /**
   * 100% Deterministic Ground Surface Friction & Normal Sampler (Default μ = 1.00 everywhere!).
   */
  /** True on any paved ground: road strips, raised ramps/decks, or a district's asphalt pads. */
  _isPaved(x, z, h) {
    if (h > 0.05 + (this.terrain?.heightAt?.(x, z) ?? 0)) return true; // built structure above the ground
    if (Math.hypot(x, z - 135) < 22) return true;
    for (const r of this.roadRects || []) {
      const lx = x - r.x, lz = z - r.z;
      if (Math.abs(lx * r.c - lz * r.s) <= r.hw && Math.abs(lx * r.s + lz * r.c) <= r.hl) return true;
    }
    const g = this.gymkhana;
    if (Math.hypot(x - g.cx, z - g.cz) < g.rLarge + 12) return true;
    if (Math.abs(x - g.slalomX) < 16 && z > g.slalomZStart - 15 && z < g.slalomZEnd + 15) return true;
    if (Math.hypot(x - g.fig8X, z - g.fig8Z) < g.fig8R * 2 + 12) return true;
    if (this._evalTougeHeight(x, z) > 0.01) return true;
    if (this.circuits?.isPaved(x, z)) return true;
    return false;
  }

  sampleSurface(x, z) {
    const h = this._heightOnly(x, z);
    const eps = 0.10;
    const dhdx = (this._heightOnly(x + eps, z) - this._heightOnly(x - eps, z)) / (2 * eps);
    const dhdz = (this._heightOnly(x, z + eps) - this._heightOnly(x, z - eps)) / (2 * eps);
    const normal = new THREE.Vector3(-dhdx, 1.0, -dhdz).normalize();

    // 0. Water: slippery, boat-like grip on the lake surface.
    if (this.waterSurfaceActive && this.terrain?.inLake(x, z)) return { height: h, normal, mu: 0.32, crr: 0.03, zone: 'LAKE WATER' };

    for (const e of this.extraZones || []) if (Math.abs(x - e.x) < e.r && Math.abs(z - e.z) < e.r) return { height: h, normal, mu: e.mu, crr: e.crr, zone: e.zone };

    // 1. Check West 8 Parallel Multi-Friction Lanes (0.01 .. 10.00)
    for (const ln of this.frictionLanes) {
      if (Math.abs(x - ln.cx) <= ln.hx && Math.abs(z - ln.cz) <= ln.hz) {
        return { height: h, normal, mu: ln.mu, crr: ln.crr, zone: ln.name };
      }
    }

    // 2. Check North Touge Runaway Truck Gravel Escape Ramps (μ = 0.45, high rolling resistance)
    for (const er of this.touge.escapeRamps) {
      if (Math.abs(x - er.cx) <= er.halfW && z <= er.zEnd && z >= er.zStart) {
        return { height: h, normal, mu: er.mu, crr: er.crr, zone: er.name };
      }
    }

    // 3. Check West Hill-Climb Test Grades
    for (const hc of this.hillClimbs) {
      if (Math.abs(x - hc.cx) <= hc.halfW && z <= hc.zStart && z >= hc.zEnd) {
        return { height: h, normal, mu: hc.mu, crr: 0.015, zone: hc.name };
      }
    }

    // 4. Check West Mega-Jumps (μ = 1.00 launch/landing ramps)
    for (const j of this.megaJumps) {
      if (Math.abs(x - j.cx) <= j.halfW + 3 && z <= j.zLaunchStart && z >= j.zLandEnd) {
        return { height: h, normal, mu: 1.00, crr: 0.013, zone: j.name };
      }
    }

    // 5. Check 4.8 km Top-Speed Salt Flat (μ = 1.00)
    const sf = this.saltFlat;
    if (Math.abs(x - sf.cx) <= sf.hx && z >= sf.zMin && z <= sf.zMax) {
      return { height: h, normal, mu: sf.mu, crr: sf.crr, zone: 'TOP-SPEED SALT FLAT' };
    }

    // 6. Twister Raceway road course
    if (this.raceway.onRoad(x, z)) return { height: h, normal, mu: 1.0, crr: 0.012, zone: 'TWISTER RACEWAY' };
    // (old superspeedway check, parked off-map)
    const sw = this.speedway;
    const xClamp = THREE.MathUtils.clamp(x, sw.xMin, sw.xMax);
    const rSw = Math.hypot(x - xClamp, z - sw.cz);
    if (rSw >= sw.rApronInner && rSw <= sw.rOuter + 6) {
      const inPit = z >= sw.pitZMin && z <= sw.pitZMax && x >= sw.pitXMin && x <= sw.pitXMax;
      const pv = rSw <= sw.rOuter + 0.5 || this._isPaved(x, z, h);
      return { height: h, normal, mu: pv ? 1.00 : 0.65, crr: pv ? 0.012 : 0.03, zone: inPit ? 'SPEEDWAY PIT LANE' : '4KM SUPERSPEEDWAY' };
    }

    // 7. Check North Mountain Touge & Canyon Bridge (μ = 1.00)
    if (z <= this.touge.zStart && z >= this.touge.zSummit - 80 && Math.abs(x) < 260) {
      if (z <= this.touge.zBridgeStart && z >= this.touge.zBridgeEnd && Math.abs(x) < 20) {
        return { height: h, normal, mu: 1.00, crr: 0.013, zone: 'CANYON SUSPENSION BRIDGE' };
      }
      if (Math.hypot(x, z - this.touge.zSummit) <= this.touge.summitR + 10) {
        return { height: h, normal, mu: 1.00, crr: 0.013, zone: 'MOUNTAIN SUMMIT PLAZA' };
      }
      const pv = this._isPaved(x, z, h);
      return { height: h, normal, mu: pv ? 1.00 : 0.65, crr: pv ? 0.014 : 0.03, zone: 'MOUNTAIN TOUGE PASS' };
    }

    // 8. Check South Gymkhana & Cloverleaf (μ = 1.00)
    if (z > 320 && z < 840 && Math.abs(x) < 240) {
      const pv = this._isPaved(x, z, h);
      return { height: h, normal, mu: pv ? 1.00 : 0.65, crr: pv ? 0.014 : 0.03, zone: 'GYMKHANA SKIDPAD ARENA' };
    }
    if (z >= 840 && z <= 1320 && Math.abs(x) < 280) {
      const pv = this._isPaved(x, z, h);
      return { height: h, normal, mu: pv ? 1.00 : 0.65, crr: pv ? 0.014 : 0.03, zone: 'CLOVERLEAF INTERCHANGE' };
    }

    // 8B. Check Boss Battle Arena (250m Colosseum, μ = 1.00)
    if (Math.hypot(x - this.bossArena.cx, z - this.bossArena.cz) <= this.bossArena.radius + 8) {
      return { height: h, normal, mu: 1.00, crr: 0.013, zone: 'BOSS BATTLE ARENA' };
    }

    // 9. Districts on the terrain and plain ground: roads are asphalt (μ 1.00), open grass is μ 0.65.
    const onRoad = Math.hypot(x, z - 135) < 22 || (this.roadRects || []).some((r) => {
      const lx = x - r.x, lz = z - r.z;
      const u = lx * r.c - lz * r.s, v = lx * r.s + lz * r.c; // into the road's own frame
      return Math.abs(u) <= r.hw && Math.abs(v) <= r.hl;
    });
    const T = this.terrain;
    if (T) {
      if (T.city && Math.abs(x - T.city.x) < T.city.half + 50 && Math.abs(z - T.city.z) < T.city.half + 50) {
        const pv = (Math.abs(x - T.city.x) < T.city.half && Math.abs(z - T.city.z) < T.city.half) || onRoad || !!this.circuits?.isPaved(x, z);
        if (this.circuits?.gp && this.circuits.isPaved(x, z) && !(Math.abs(x - T.city.x) < T.city.half && Math.abs(z - T.city.z) < T.city.half)) return { height: h, normal, mu: 1.0, crr: 0.013, zone: 'NEON HEIGHTS GRAND PRIX' };
        return { height: h, normal, mu: pv ? 1.00 : 0.65, crr: pv ? 0.014 : 0.03, zone: 'NEON HEIGHTS CITY' };
      }
      if (T.stadium) {
        const st = T.stadium, rr = Math.hypot(Math.max(0, Math.abs(x - st.cx) - st.Ls), z - st.cz);
        if (rr < st.outer + 45) { const pv = this._isPaved(x, z, h); return { height: h, normal, mu: pv ? 1.0 : 0.65, crr: pv ? 0.013 : 0.03, zone: rr > st.inner - 5 && pv ? 'CYCLONE BOWL' : 'CYCLONE BOWL INFIELD' }; }
      }
      if (T.spiralSite && Math.hypot(x - T.spiralSite.x, z - T.spiralSite.z) < 70) { const pv = this._isPaved(x, z, h); return { height: h, normal, mu: pv ? 1.0 : 0.65, crr: pv ? 0.014 : 0.03, zone: 'SKY SPIRAL' }; }
      if (T.bowl && Math.hypot(x - T.bowl.x, z - T.bowl.z) < T.bowl.outer) return { height: h, normal, mu: 1.00, crr: 0.013, zone: 'STUNT BOWL' };
      if (T.megaRamp && T._megaRampHeight(x, z) > 0.01) return { height: h, normal, mu: 1.00, crr: 0.013, zone: 'MEGA RAMP' };
      if (T.ranch && Math.abs(x - T.ranch.x) < T.ranch.half && Math.abs(z - T.ranch.z) < T.ranch.half) return { height: h, normal, mu: 0.65, crr: 0.03, zone: 'RANCH PADDOCK' };
      if (T.lake && Math.hypot((x - T.lake.x) / (T.lake.rx + 40), (z - T.lake.z) / (T.lake.rz + 40)) < 1) return { height: h, normal, mu: 0.65, crr: 0.03, zone: 'CRYSTAL LAKE' };
    }
    if (rSw < sw.rApronInner && x > sw.xMin - 250 && x < sw.xMax + 250) return { height: h, normal, mu: onRoad ? 1.0 : 0.65, crr: onRoad ? 0.014 : 0.03, zone: 'SPEEDWAY INFIELD' };
    if (onRoad) return { height: h, normal, mu: 1.00, crr: 0.014, zone: 'CENTRAL PROVING HUB' };
    return { height: h, normal, mu: 0.65, crr: 0.03, zone: 'OPEN COUNTRY' };
  }

  _evalLoopPoint(lp, px, py, pz) {
    const cy = lp.radius;
    const cz = lp.centerZ;
    const dy = py - cy;
    const dz = pz - cz;
    const radial = Math.hypot(dy, dz);
    // Only points actually near the loop ring count. Without this, the loop's side rails
    // extended as invisible walls across the whole map for anything above 0.85 m.
    if (radial > lp.radius + 6) return null;

    let theta = Math.atan2(-dz, -dy);
    if (theta < 0) theta += Math.PI * 2;

    const candidates = [theta];
    if (theta < 0.75) candidates.push(theta + Math.PI * 2);
    if (theta > Math.PI * 2 - 0.75) candidates.push(theta - Math.PI * 2);

    let bestMatch = null;
    for (const th of candidates) {
      // Only the real ring (0..2π). Past either mouth the track is flat apron: the circle used to carry on
      // as a ~1 m kicker there, launching cars nose-up as they left the loop.
      if (th < 0 || th > Math.PI * 2) continue;
      const frac = THREE.MathUtils.clamp(th / (Math.PI * 2), 0, 1);
      const trackX = lp.entryX + lp.shiftX * frac;
      const dx = px - trackX;
      if (Math.abs(dx) <= lp.halfW + 0.35) {
        if (!bestMatch || Math.abs(dx) < Math.abs(bestMatch.dx)) {
          bestMatch = { th, frac, trackX, dx, radial, dy, dz, cy, cz };
        }
      }
    }
    return bestMatch;
  }

  /**
   * Multi-Level 3D Support Surface Sampler (handles Elevated Touge +56m, Canyon Bridge +26m,
   * Escape Ramps, Cloverleaf Overpass +8.5m, AND ground terrain cleanly for chassis, Jet gear, Mecha IK & detached parts!).
   */
  sampleSupportSurface(x, y, z) {
    const hs = this.circuits?.helixSurface(x, y, z);
    if (hs) return hs;
    // 1. Elevated Cloverleaf Overpass Deck (y = 8.5m)
    const ov = this.overpass;
    if (
      y >= ov.deckY - 2.4 &&
      Math.abs(x - ov.cx) <= ov.bridgeHalfX &&
      Math.abs(z - ov.cz) <= ov.bridgeHalfZ
    ) {
      return {
        height: ov.deckY,
        normal: new THREE.Vector3(0, 1, 0),
        mu: 1.00,
        crr: 0.014,
        zone: 'CLOVERLEAF OVERPASS DECK',
      };
    }

    // 2. Elevated North Mountain Touge, Canyon Suspension Bridge (+26m), Summit Plaza (+56m) & Escape Ramps
    if (z <= this.touge.zStart) {
      const tDeck = this._evalElevatedTougeDeck(x, z);
      if (tDeck && y >= tDeck.height - 2.6) {
        const eps = 0.25;
        const dXp = this._evalElevatedTougeDeck(x + eps, z);
        const dXm = this._evalElevatedTougeDeck(x - eps, z);
        const dZp = this._evalElevatedTougeDeck(x, z + eps);
        const dZm = this._evalElevatedTougeDeck(x, z - eps);
        const dhdx = dXp && dXm ? (dXp.height - dXm.height) / (2 * eps) : 0;
        const dhdz = dZp && dZm ? (dZp.height - dZm.height) / (2 * eps) : 0;
        return {
          height: tDeck.height,
          normal: new THREE.Vector3(-dhdx, 1.0, -dhdz).normalize(),
          mu: tDeck.mu,
          crr: tDeck.crr,
          zone: tDeck.zone,
        };
      }
    }

    // 2B. Boss Battle Arena Multi-Tiered Jump Platforms & Elevated Catwalks (walk UNDER or ON TOP!)
    for (const pl of this.bossArena.platforms) {
      if (
        y >= pl.deckY - 1.6 &&
        Math.abs(x - pl.cx) <= pl.hx &&
        Math.abs(z - pl.cz) <= pl.hz
      ) {
        return {
          height: pl.deckY,
          normal: new THREE.Vector3(0, 1, 0),
          mu: 1.15,
          crr: 0.013,
          zone: pl.label,
        };
      }
    }

    // 3. Ground terrain heightfield (Speedway banking, Mega-Jumps, Friction Lanes, Salt Flat, Hub)
    return this.sampleSurface(x, z);
  }

  /**
   * Multi-Level 3D Wheel Contact Query:
   *   1. Bidirectional 360° Vertical Loop-de-Loops (μ = 1.00)
   *   2. Elevated Cloverleaf Overpass Bridge Deck (y = 8.5m, allows cars both OVER and UNDER cleanly!)
   *   3. Ground / Speedway Banking / Touge / Mega-Jumps / 8-Friction Lanes
   */
  sampleWheelContact(worldMount, chassisUp, chassisDown, maxRay, restLen) {
    let best = null;

    // 1. Bidirectional 360° Vertical Loop-de-Loops
    for (const lp of this.loops) {
      const m = this._evalLoopPoint(lp, worldMount.x, worldMount.y, worldMount.z);
      if (!m) continue;
      if (m.radial < lp.radius - 4.0 || m.radial > lp.radius + 2.6) continue;

      const invR = 1 / Math.max(m.radial, 0.01);
      const normal = new THREE.Vector3(0, -m.dy * invR, -m.dz * invR).normalize();
      const align = chassisUp.dot(normal);
      if (align < 0.25) continue;

      const dist = (lp.radius - m.radial) / Math.max(align, 0.35);
      if (dist <= maxRay && dist >= -1.5) {
        const contactPoint = new THREE.Vector3(
          worldMount.x,
          m.cy + m.dy * invR * lp.radius,
          m.cz + m.dz * invR * lp.radius
        );
        if (!best || dist < best.dist) {
          best = {
            hit: true,
            dist: Math.max(0.02, dist),
            contactPoint,
            normal,
            mu: lp.mu,
            crr: lp.crr,
            zone: lp.name,
            isLoop: true,
          };
        }
      }
    }

    // 2. Elevated Cloverleaf Overpass Deck (y = 8.5m solid bridge deck — active only when car is ABOVE y = 6.2m!)
    const ov = this.overpass;
    if (
      chassisUp.y > 0.25 &&
      worldMount.y >= ov.deckY - 1.8 &&
      Math.abs(worldMount.x - ov.cx) <= ov.bridgeHalfX &&
      Math.abs(worldMount.z - ov.cz) <= ov.bridgeHalfZ
    ) {
      const dist = (worldMount.y - ov.deckY) / chassisUp.y;
      if (dist <= maxRay && dist >= -0.8 && (!best || dist < best.dist)) {
        best = {
          hit: true,
          dist: Math.max(0.02, dist),
          contactPoint: new THREE.Vector3(worldMount.x, ov.deckY, worldMount.z),
          normal: new THREE.Vector3(0, 1, 0),
          mu: 1.00,
          crr: 0.014,
          zone: 'CLOVERLEAF OVERPASS DECK',
          isLoop: false,
        };
      }
    }

    // 2B. Elevated North Mountain Touge Viaduct, Canyon Suspension Bridge, Summit Plaza & Escape Ramps!
    //     Active ONLY when car is riding near/above the elevated deck -> ZERO invisible walls on open ground below!
    if (chassisUp.y > 0.22 && worldMount.z <= this.touge.zStart) {
      const probe = worldMount.clone().addScaledVector(chassisDown, restLen);
      const tDeck = this._evalElevatedTougeDeck(probe.x, probe.z);
      if (tDeck && worldMount.y >= tDeck.height - 2.2) {
        const eps = 0.25;
        const dXp = this._evalElevatedTougeDeck(probe.x + eps, probe.z);
        const dXm = this._evalElevatedTougeDeck(probe.x - eps, probe.z);
        const dZp = this._evalElevatedTougeDeck(probe.x, probe.z + eps);
        const dZm = this._evalElevatedTougeDeck(probe.x, probe.z - eps);
        const dhdx = dXp && dXm ? (dXp.height - dXm.height) / (2 * eps) : 0;
        const dhdz = dZp && dZm ? (dZp.height - dZm.height) / (2 * eps) : 0;
        const nDeck = new THREE.Vector3(-dhdx, 1.0, -dhdz).normalize();
        const align = chassisUp.dot(nDeck);
        if (align > 0.22) {
          const dist = (worldMount.y - tDeck.height) / align;
          if (dist <= maxRay && dist >= -1.2 && (!best || dist < best.dist)) {
            best = {
              hit: true,
              dist: Math.max(0.02, dist),
              contactPoint: new THREE.Vector3(probe.x, tDeck.height, probe.z),
              normal: nDeck,
              mu: tDeck.mu,
              crr: tDeck.crr,
              zone: tDeck.zone,
              isLoop: false,
            };
          }
        }
      }
    }

    // 2C. Boss Battle Arena Multi-Tiered Jump Platforms & Catwalks (wheels land cleanly on top!)
    if (chassisUp.y > 0.25) {
      for (const pl of this.bossArena.platforms) {
        if (
          worldMount.y >= pl.deckY - 1.4 &&
          Math.abs(worldMount.x - pl.cx) <= pl.hx &&
          Math.abs(worldMount.z - pl.cz) <= pl.hz
        ) {
          const dist = (worldMount.y - pl.deckY) / chassisUp.y;
          if (dist <= maxRay && dist >= -0.8 && (!best || dist < best.dist)) {
            best = {
              hit: true,
              dist: Math.max(0.02, dist),
              contactPoint: new THREE.Vector3(worldMount.x, pl.deckY, worldMount.z),
              normal: new THREE.Vector3(0, 1, 0),
              mu: 1.15,
              crr: 0.013,
              zone: pl.label,
              isLoop: false,
            };
          }
        }
      }
    }

    // 2B. Grand Prix tube tunnels: wheels ride the inside of the tube in any orientation
    if (this.circuits?.tubeSegs?.length) {
      const th = this.circuits.tubeHit(worldMount, chassisDown, maxRay);
      if (th && (!best || th.dist < best.dist)) {
        best = { hit: true, dist: Math.max(0.02, th.dist), contactPoint: th.point, normal: th.normal, mu: 1.05, crr: 0.013, zone: 'GP TUBE TUNNEL', isLoop: false, isTube: true };
      }
    }

    // 2C. Sky Spiral helix decks (multi-level)
    if (this.circuits?.spiral && chassisUp.y > 0.22) {
      const probe = worldMount.clone().addScaledVector(chassisDown, restLen);
      const hs = this.circuits.helixSurface(probe.x, worldMount.y, probe.z);
      if (hs) {
        const align = chassisUp.dot(hs.normal);
        const dist = (worldMount.y - hs.height) / Math.max(align, 0.22);
        if (dist >= -0.3 && dist <= maxRay && (!best || dist < best.dist)) {
          best = { hit: true, dist: Math.max(0.02, dist), contactPoint: new THREE.Vector3(probe.x, hs.height, probe.z), normal: hs.normal, mu: hs.mu, crr: hs.crr, zone: hs.zone, isLoop: false };
        }
      }
    }

    // 3. Ground / Speedway / Touge / Ramps / 8-Friction Lanes
    if (chassisUp.y > 0.22) {
      const probe = worldMount.clone().addScaledVector(chassisDown, restLen);
      const surf = this.sampleSurface(probe.x, probe.z);
      const align = chassisUp.dot(surf.normal);
      if (align > 0.22) {
        const dist = (worldMount.y - surf.height) / align;
        if (dist <= maxRay && (!best || dist < best.dist)) {
          best = {
            hit: true,
            dist: Math.max(0.02, dist),
            contactPoint: new THREE.Vector3(probe.x, surf.height, probe.z),
            normal: surf.normal,
            mu: surf.mu,
            crr: surf.crr,
            zone: surf.zone,
            isLoop: false,
          };
        }
      }
    }

    return best || { hit: false, dist: maxRay + 1, mu: 1.00, crr: 0.014, zone: 'AIRBORNE', isLoop: false };
  }

  /**
   * Bidirectional Solid 3D Loop Containment + Speedway SAFER Wall Containment!
   * Returns { hitWall: boolean, impactDv: number, impactNormal: Vector3 | null }.
   */
  resolveLoopSolidContainment(position, velocity, angularVelocity, quaternion) {
    const chassisUp = new THREE.Vector3(0, 1, 0).applyQuaternion(quaternion).normalize();
    let hitWall = false;
    let maxImpactDv = 0;
    let loopBottomZone = false;
    let impactNormal = null;

    // 1. Bidirectional Loop-de-Loop Interior Deck, Helical Guardrails & Exterior Shell
    for (const lp of this.loops) {
      const m = this._evalLoopPoint(lp, position.x, position.y, position.z);
      if (!m) continue;

      // Car at ground level UNDER the loop deck (drove in from the side, not up the mouth):
      // low deck = solid kerb wall, high deck = open space to drive under. Never trap the car inside.
      const deckYHere = m.cy - Math.cos(m.th) * lp.radius;
      // (outside the ring, low section only: inside the ring is the normal loop ride, even upside down)
      if (m.th > 0.05 && m.th < Math.PI * 2 - 0.05 && m.radial > lp.radius + 0.2 && deckYHere < 3.5 && position.y < deckYHere - 0.4) {
        if (deckYHere < position.y + 1.6) {
          const sign = Math.sign(m.dx) || 1;
          position.x = m.trackX + sign * (lp.halfW + 0.4);
          const vIn = -velocity.x * sign;
          if (vIn > 0) {
            if (vIn > maxImpactDv) {
              maxImpactDv = vIn;
              impactNormal = new THREE.Vector3(sign, 0, 0);
            }
            velocity.x = sign * vIn * 0.25;
            hitWall = true;
          }
        }
        continue;
      }

      // Bottom quarter of a loop (entry / exit transition onto flat ground): the car is still pitched
      // from the ride, so its belly brushing the apron is not a crash.
      if ((m.th < 0.75 || m.th > Math.PI * 2 - 0.75) && m.radial > lp.radius - 4 && Math.abs(m.dx) < lp.halfW + 0.35) loopBottomZone = true;

      const invR = 1 / Math.max(m.radial, 0.01);
      const inwardN = new THREE.Vector3(0, -m.dy * invR, -m.dz * invR).normalize();
      // +θ tangent direction: (0, sin θ, -cos θ) — works identically for Southbound (vTheta<0) & Northbound (vTheta>0)!
      const tTheta = new THREE.Vector3(0, Math.sin(m.th), -Math.cos(m.th));
      const vTheta = velocity.dot(tTheta);

      if (m.th > 0.015 && m.th < Math.PI * 2 - 0.015) {
        const maxInsideR = lp.radius - 0.48;
        if (m.radial > maxInsideR && m.radial < lp.radius + 1.5 && chassisUp.dot(inwardN) > -0.1) {
          const pen = m.radial - maxInsideR;
          position.addScaledVector(inwardN, pen);
          const vOut = -velocity.dot(inwardN);
          if (vOut > 0) {
            velocity.addScaledVector(inwardN, vOut);
          }

          // Bidirectional tangent pitch alignment: works identically entering North OR South!
          const absV = Math.abs(vTheta);
          if (absV > 14) {
            // Ease the forced pitch rate out over the last ~15° at either mouth, so the car leaves the
            // curve level instead of kicking its nose up off the flat apron.
            const toBottom = Math.min(m.th, Math.PI * 2 - m.th);
            const ease = Math.min(1, toBottom / 0.26);
            const targetPitchRate = (vTheta / lp.radius) * ease * ease;
            // Rate match plus an attitude term: the car's up vector is steered onto the track normal so
            // it reaches the bottom level instead of nose-down (which dug the bumper into the apron).
            const misX = chassisUp.y * inwardN.z - chassisUp.z * inwardN.y; // (up × n).x
            angularVelocity.x = THREE.MathUtils.lerp(angularVelocity.x, targetPitchRate + misX * 8.0, 0.24);
            angularVelocity.z *= 0.86;
          }
        }

        // Bidirectional Helical Guardrail Glide (smoothly guides exit in EITHER direction!)
        if (position.y > 0.85) {
          const maxDx = lp.halfW - 1.15;
          if (Math.abs(m.dx) > maxDx) {
            const sign = Math.sign(m.dx);
            position.x = m.trackX + sign * maxDx;
            const railVx = (lp.shiftX / (Math.PI * 2 * lp.radius)) * vTheta;
            if ((sign < 0 && velocity.x < railVx) || (sign > 0 && velocity.x > railVx)) {
              const dv = Math.abs(velocity.x - railVx);
              if (dv > maxImpactDv) {
                maxImpactDv = dv;
                impactNormal = new THREE.Vector3(-sign, 0, 0);
              }
              velocity.x = railVx;
            }
          }
        }
      }

      // Solid Exterior Shell (ZERO passive areas AND ZERO ground-level invisible barriers underneath!)
      // Strictly active only when car physically touches the actual 3D loop deck height (|y - deckY| <= 1.45m)!
      const deckY = m.cy - Math.cos(m.th) * lp.radius;
      if (
        m.th > 0.16 &&
        m.th < Math.PI * 2 - 0.16 &&
        m.radial > lp.radius + 0.30 &&
        m.radial < lp.radius + 2.6 &&
        Math.abs(position.y - deckY) <= 1.45
      ) {
        const outwardN = inwardN.clone().negate();
        const push = (lp.radius + 2.6) - m.radial;
        position.addScaledVector(outwardN, push);
        const vn = velocity.dot(outwardN);
        if (vn < 0) {
          if (-vn > maxImpactDv) {
            maxImpactDv = -vn;
            impactNormal = outwardN.clone();
          }
          velocity.addScaledVector(outwardN, -1.24 * vn);
          angularVelocity.multiplyScalar(0.75);
          hitWall = true;
        }
      }
    }

    // 1A. Low touge entry deck (0.7–3.2 m high near the ground): its side face is a solid kerb from the
    // field, instead of popping a car straight up onto the road (that launched cars leaving Loop #2).
    if (position.z <= this.touge.zStart && position.z >= -650 && position.y < 4.5) {
      const cxT = this._tougeCenterX(position.z);
      const halfT = 12.2 * Math.hypot(1, this._tougeSlopeX(position.z));
      const deckH = this._tougeBaseY(position.z);
      const dist = Math.abs(position.x - cxT);
      if (deckH > 0.7 && deckH < 4.2 && dist > halfT - 1.2 && dist < halfT + 2.4 && position.y < deckH + 0.15) {
        const sign = Math.sign(position.x - cxT) || 1;
        position.x = cxT + sign * (halfT + 2.4);
        const vIn = -velocity.x * sign;
        if (vIn > 0) {
          if (vIn > maxImpactDv) { maxImpactDv = vIn; impactNormal = new THREE.Vector3(sign, 0, 0); }
          velocity.x = sign * vIn * 0.3;
          hitWall = true;
        }
      }
    }

    // 1B. Solid Ramp & Elevated Road Side Guardrails — EXACT height-matched to rendered steel rail (ZERO sky curtains!)
    for (const gr of this.rampGuardrails) {
      if (position.z < gr.zMin || position.z > gr.zMax) continue;
      const localRampY = gr.heightFn ? gr.heightFn(gr.cx, position.z) : this._heightOnly(gr.cx, position.z);
      if (position.y < localRampY - 0.3 || position.y > localRampY + 1.95) continue;
      const halfSpan = gr.halfW - 1.15;
      const dx = position.x - gr.cx;
      if (gr.skipFn && gr.skipFn(gr.cx + Math.sign(dx) * gr.halfW, position.z)) continue;
      if (Math.abs(dx) > halfSpan && Math.abs(dx) < gr.halfW + 1.4) {
        const sign = Math.sign(dx);
        position.x = gr.cx + sign * halfSpan;
        if (velocity.x * sign > 0) {
          const dv = Math.abs(velocity.x);
          if (dv > maxImpactDv) {
            maxImpactDv = dv;
            impactNormal = new THREE.Vector3(-sign, 0, 0);
          }
          velocity.x *= -0.25;
          hitWall = true;
        }
      }
    }

    // Elevated Touge / Canyon Bridge perpendicular side guardrails + Summit Plaza safety wall!
    if (position.z <= this.touge.zStart && position.z >= this.touge.zSummit - this.touge.summitR - 4) {
      const tDeck = this._evalElevatedTougeDeck(position.x, position.z);
      if (tDeck && Math.abs(position.y - tDeck.height) < 2.6) {
        if (tDeck.isSummit) {
          // Circular perimeter guardrail around +56m Mountain Summit Plaza (with open mouth facing Touge at South!)
          const dSum = Math.hypot(position.x, position.z - this.touge.zSummit);
          const inRoadMouth = position.z > this.touge.zSummit + this.touge.summitR - 12 && Math.abs(position.x) < 13;
          const maxR = this.touge.summitR - 1.4;
          if (!inRoadMouth && dSum > maxR) {
            const inv = 1 / Math.max(dSum, 0.01);
            const nx = -position.x * inv;
            const nz = -(position.z - this.touge.zSummit) * inv;
            position.x = -nx * maxR;
            position.z = this.touge.zSummit - nz * maxR;
            const vn = velocity.x * nx + velocity.z * nz;
            if (vn < 0) {
              if (-vn > maxImpactDv) {
                maxImpactDv = -vn;
                impactNormal = new THREE.Vector3(nx, 0, nz);
              }
              velocity.x += nx * (-1.2 * vn);
              velocity.z += nz * (-1.2 * vn);
              hitWall = true;
            }
          }
        } else if (!tDeck.isEscape) {
          // True perpendicular guardrail containment along sweeping hairpins (with clean opening at Escape Ramp mouths!)
          const sec = Math.hypot(1, tDeck.slopeX || 0);
          const halfSpan = tDeck.halfW - 1.25 * sec;
          const dx = position.x - tDeck.cx;
          const nearEscapeMouth = this.touge.escapeRamps.some(
            (er) => position.z >= er.zStart - 14 && position.z <= er.zStart + 18 && Math.sign(dx) === er.side
          );
          if (!nearEscapeMouth && Math.abs(dx) > halfSpan) {
            const sign = Math.sign(dx);
            const nx = -sign / sec;
            const nz = (sign * (tDeck.slopeX || 0)) / sec;
            const penPerp = (Math.abs(dx) - halfSpan) / sec;
            position.x += nx * penPerp;
            position.z += nz * penPerp;
            const vn = velocity.x * nx + velocity.z * nz;
            if (vn < 0) {
              if (-vn > maxImpactDv) {
                maxImpactDv = -vn;
                impactNormal = new THREE.Vector3(nx, 0, nz);
              }
              velocity.x += nx * (-1.22 * vn);
              velocity.z += nz * (-1.22 * vn);
              hitWall = true;
            }
          }
        }
      }
    }

    // 2. Speedway Outside SAFER Barrier Wall Containment — HOLLOW at West Highway Access Tunnel (|z|<18) & exact wall height!
    const sw = this.speedway;
    const xClamp = THREE.MathUtils.clamp(position.x, sw.xMin, sw.xMax);
    const dx = position.x - xClamp;
    const dz = position.z - sw.cz;
    const rSw = Math.hypot(dx, dz);
    const inWestAccessTunnel = !!this._speedwayEntryAt(position.x, position.z);
    const rW = Math.min(rSw, sw.rOuter - 0.01) / Math.max(rSw, 0.01);
    const bankWallTop = this._evalSpeedwayHeight(xClamp + dx * rW, sw.cz + dz * rW) + 3.4;
    if (!inWestAccessTunnel && rSw > sw.rOuter - 1.8 && rSw < sw.rOuter + 2.6 && position.y < bankWallTop + 4.5) { // wall + catch fence
      // Two-sided: a car hitting the wall from OUTSIDE used to get pulled through it into the track.
      const inv = 1 / Math.max(rSw, 0.01);
      const insideWall = rSw < sw.rOuter + 0.4;
      const nx = (insideWall ? -dx : dx) * inv;
      const nz = (insideWall ? -dz : dz) * inv;
      const pen = insideWall ? rSw - (sw.rOuter - 1.8) : (sw.rOuter + 2.6) - rSw;
      position.x += nx * pen;
      position.z += nz * pen;
      const vn = velocity.x * nx + velocity.z * nz;
      if (vn < 0) {
        if (-vn > maxImpactDv) {
          maxImpactDv = -vn;
          impactNormal = new THREE.Vector3(nx, 0, nz);
        }
        velocity.x += nx * (-1.18 * vn);
        velocity.z += nz * (-1.18 * vn);
        hitWall = true;
      }
    }

    // 2B. Cyclone Bowl outer wall (open at the south gate) and Sky Spiral rails
    const C = this.circuits;
    if (C?.stadium && !C.stadiumOpen) {
      const st = C.stadium;
      const qx = Math.max(0, Math.abs(position.x - st.cx) - st.Ls), qz = position.z - st.cz;
      const r = Math.hypot(qx, qz), wallR = st.outer + 0.6;
      const top = C.stadiumHeight(position.x, position.z) + 7.5;
      if (r > wallR - 1.6 && r < wallR + 2.2 && position.y < top && !C._stadiumGate(position.x, position.z)) {
        const inside = r < wallR + 0.3;
        const sx = Math.sign(position.x - st.cx) || 1;
        const nx = (qx / Math.max(r, 0.01)) * sx * (inside ? -1 : 1), nz = (qz / Math.max(r, 0.01)) * (inside ? -1 : 1);
        const pen = inside ? r - (wallR - 1.6) : (wallR + 2.2) - r;
        position.x += nx * pen; position.z += nz * pen;
        const vn = velocity.x * nx + velocity.z * nz;
        if (vn < 0) {
          if (-vn > maxImpactDv) { maxImpactDv = -vn; impactNormal = new THREE.Vector3(nx, 0, nz); }
          velocity.x -= nx * vn * 1.18; velocity.z -= nz * vn * 1.18; hitWall = true;
        }
      }
    }
    const tbw = C?.resolveTube?.(position, velocity);
    if (tbw && tbw.dv > 0) { if (tbw.dv > maxImpactDv) { maxImpactDv = tbw.dv; impactNormal = tbw.normal; } hitWall = true; }
    const gpw = C?.resolveGpBarrier(position, velocity);
    if (gpw && gpw.dv > 0) { if (gpw.dv > maxImpactDv) { maxImpactDv = gpw.dv; impactNormal = gpw.normal; } hitWall = true; }
    const spw = C?.resolveSpiralWalls(position, velocity);
    if (spw && spw.dv > 0) { if (spw.dv > maxImpactDv) { maxImpactDv = spw.dv; impactNormal = spw.normal; } hitWall = true; }

    // 3. Boss Battle Arena Hollow Colosseum Perimeter Wall (open at all 4 36m Gates & open sky dome above y = 15m!)
    const ba = this.bossArena;
    const bdx = position.x - ba.cx;
    const bdz = position.z - ba.cz;
    const bR = Math.hypot(bdx, bdz);
    if (bR > ba.radius - 2.2 && bR < ba.radius + 3.2 && position.y < ba.wallH) {
      const ang = Math.atan2(bdz, bdx);
      let inGate = false;
      for (const ga of [0, Math.PI / 2, Math.PI, -Math.PI, -Math.PI / 2]) {
        if (Math.abs(ang - ga) < ba.gateHalfAng) { inGate = true; break; }
      }
      if (!inGate) {
        const inv = 1 / Math.max(bR, 0.01);
        const inside = bR < ba.radius + 0.5;
        const nx = (inside ? -bdx : bdx) * inv;
        const nz = (inside ? -bdz : bdz) * inv;
        const targetR = inside ? ba.radius - 2.2 : ba.radius + 3.2;
        position.x = ba.cx + (bdx * inv) * targetR;
        position.z = ba.cz + (bdz * inv) * targetR;
        const vn = velocity.x * nx + velocity.z * nz;
        if (vn < 0) {
          if (-vn > maxImpactDv) {
            maxImpactDv = -vn;
            impactNormal = new THREE.Vector3(nx, 0, nz);
          }
          velocity.x += nx * (-1.18 * vn);
          velocity.z += nz * (-1.18 * vn);
          hitWall = true;
        }
      }
    }

    // 4. Boss Arena Destructible Cover Pillars (only solid while NOT destroyed!)
    for (const pil of ba.coverPillars) {
      if (pil.destroyed || position.y > pil.h + 1.2) continue;
      const pdx = position.x - pil.x;
      const pdz = position.z - pil.z;
      const dist = Math.hypot(pdx, pdz);
      const minD = pil.r + 1.5;
      if (dist < minD) {
        const inv = 1 / Math.max(dist, 0.01);
        const nx = pdx * inv;
        const nz = pdz * inv;
        position.x = pil.x + nx * minD;
        position.z = pil.z + nz * minD;
        const vn = velocity.x * nx + velocity.z * nz;
        if (vn < 0) {
          if (-vn > maxImpactDv) {
            maxImpactDv = -vn;
            impactNormal = new THREE.Vector3(nx, 0, nz);
          }
          velocity.x += nx * (-1.22 * vn);
          velocity.z += nz * (-1.22 * vn);
          hitWall = true;
        }
      }
    }

    return { hitWall, impactDv: maxImpactDv, impactNormal, loopBottomZone };
  }

  // === INTERACTIVE LANDMARKS: SPEED-TRAP RADARS, LAP TIMER & ANIMATED FLAGS ===

  updateLandmarks(dt, carPos, carVel, forwardSpeedMps) {
    this.terrain?.update(dt, carPos, carVel);
    const mph = Math.round(Math.abs(forwardSpeedMps * 2.23694));
    const kmh = Math.round(Math.abs(forwardSpeedMps * 3.6));
    let triggeredTrap = null;

    // 1. Live Speed-Trap Radar Gantries
    for (const trap of this.speedTraps) {
      if (trap.cooldown > 0) trap.cooldown = Math.max(0, trap.cooldown - dt);
      const dx = Math.abs(carPos.x - trap.x);
      const dz = Math.abs(carPos.z - trap.z);
      if (trap.cooldown <= 0 && dx < trap.halfW && dz < trap.halfD && mph >= 5) {
        trap.cooldown = 3.0;
        trap.lastMph = mph;
        trap.lastKmh = kmh;
        this._paintSpeedTrapBoard(trap, mph, kmh);
        triggeredTrap = { name: trap.name, mph, kmh };
      }
    }

    // 2. Speedway Start/Finish Lap Timer & Sector Top Speed
    const sw = this.speedway;
    const onFrontStretch = Math.abs(carPos.z - sw.startFinishZ) < 28 && Math.abs(carPos.x - sw.startFinishX) < 60;
    let lapEvent = null;
    if (onFrontStretch) {
      const side = carPos.x >= sw.startFinishX ? 1 : -1;
      if (this.lapState._prevSide !== 0 && side !== this.lapState._prevSide) {
        const now = performance.now() / 1000;
        if (this.lapState.currentLapStart !== null && now - this.lapState.currentLapStart > 12.0) {
          const lapSec = now - this.lapState.currentLapStart;
          this.lapState.lapCount += 1;
          this.lapState.lastLapSec = lapSec;
          if (this.lapState.bestLapSec === null || lapSec < this.lapState.bestLapSec) {
            this.lapState.bestLapSec = lapSec;
          }
          lapEvent = {
            lap: this.lapState.lapCount,
            lapSec: Number(lapSec.toFixed(2)),
            bestLapSec: Number(this.lapState.bestLapSec.toFixed(2)),
            topMph: Math.round(this.lapState.topSpeedMph),
          };
          this.lapState.topSpeedMph = mph;
        }
        this.lapState.currentLapStart = now;
      }
      this.lapState._prevSide = side;
    } else if (Math.abs(carPos.x - sw.startFinishX) > 100) {
      this.lapState._prevSide = 0;
    }
    if (this.lapState.currentLapStart !== null && mph > this.lapState.topSpeedMph) {
      this.lapState.topSpeedMph = mph;
    }

    // 3. Animate Speedway Wind-Socks / Flags
    this._flagPhase += dt * 4.2;
    for (let i = 0; i < this.flags.length; i++) {
      const f = this.flags[i];
      f.rotation.y = Math.sin(this._flagPhase + i * 0.7) * 0.28;
      f.rotation.z = Math.cos(this._flagPhase * 1.4 + i * 0.5) * 0.08;
    }

    // 4. Interactive Speed-Boost Pads (instant exhilarating speed burst!)
    let boostTriggered = null;
    for (const bp of this.boostPads) {
      if (bp.cooldown > 0) bp.cooldown = Math.max(0, bp.cooldown - dt);
      bp.glowMat.opacity = 0.55 + 0.35 * Math.sin(this._flagPhase * 2.2);
      if (
        bp.cooldown <= 0 &&
        Math.abs(carPos.x - bp.x) <= bp.halfW &&
        Math.abs(carPos.z - bp.z) <= bp.halfD &&
        Math.abs(carPos.y - bp.y) <= 2.4
      ) {
        bp.cooldown = 2.2;
        boostTriggered = { name: bp.name, boostMps: bp.boostMps };
      }
    }

    // 5. Giant Floating Stunt Score Rings (fly through for +500 PTS!)
    let ringTriggered = null;
    for (const ring of this.stuntRings) {
      ring.mesh.rotation.z += dt * 1.2;
      if (ring.cooldown > 0) ring.cooldown = Math.max(0, ring.cooldown - dt);
      if (ring.cooldown <= 0 && carPos.distanceTo(ring.pos) < ring.radius + 1.8) {
        ring.cooldown = 6.0;
        ring.pulse = 1.0;
        ringTriggered = { name: ring.name, points: 500 };
      }
      if (ring.pulse > 0) {
        ring.pulse = Math.max(0, ring.pulse - dt * 2.5);
        ring.mesh.scale.setScalar(1.0 + ring.pulse * 0.38);
      }
    }

    // 6. Giant 3.6m Physics Bowling Pins (plow through for STRIKE!)
    let pinsKnockedNow = 0;
    let totalKnockedGroup = 0;
    for (const pin of this.bowlingPins) {
      const dx = pin.mesh.position.x - carPos.x;
      const dz = pin.mesh.position.z - carPos.z;
      const dy = pin.mesh.position.y - carPos.y;
      if (dx * dx + dz * dz < 4.8 && Math.abs(dy) < 2.6) {
        if (!pin.knocked) pinsKnockedNow += 1;
        const dist = Math.max(0.3, Math.hypot(dx, dz));
        const kick = Math.max(10, carVel.length() * 1.25);
        pin.vel.set((dx / dist) * kick + carVel.x * 0.5, 4.5 + Math.random() * 3.5, (dz / dist) * kick + carVel.z * 0.5);
        pin.angVel.set((Math.random() - 0.5) * 10, (Math.random() - 0.5) * 8, (Math.random() - 0.5) * 10);
        pin.knocked = true;
        pin.resetTimer = 8.0;
      }
      if (pin.knocked) {
        totalKnockedGroup += 1;
        pin.vel.y -= 9.81 * dt;
        pin.mesh.position.addScaledVector(pin.vel, dt);
        pin.mesh.rotation.x += pin.angVel.x * dt;
        pin.mesh.rotation.y += pin.angVel.y * dt;
        pin.mesh.rotation.z += pin.angVel.z * dt;
        const gY = this._heightOnly(pin.mesh.position.x, pin.mesh.position.z) + 0.5;
        if (pin.mesh.position.y < gY) {
          pin.mesh.position.y = gY;
          pin.vel.y = Math.abs(pin.vel.y) * 0.32;
          pin.vel.x *= Math.exp(-3.2 * dt);
          pin.vel.z *= Math.exp(-3.2 * dt);
          pin.angVel.multiplyScalar(Math.exp(-3.5 * dt));
        }
        pin.resetTimer -= dt;
        if (pin.resetTimer <= 0 && pin.home.distanceTo(carPos) > 10.0) {
          pin.mesh.position.copy(pin.home);
          pin.mesh.rotation.set(0, 0, 0);
          pin.vel.set(0, 0, 0);
          pin.angVel.set(0, 0, 0);
          pin.knocked = false;
        }
      }
    }

    return { triggeredTrap, lapEvent, boostTriggered, ringTriggered, pinsKnockedNow, totalKnockedPins: totalKnockedGroup };
  }

  _paintSpeedTrapBoard(trap, mph, kmh) {
    const ctx = trap.ctx;
    ctx.fillStyle = '#070b14';
    ctx.fillRect(0, 0, 512, 160);
    ctx.strokeStyle = mph > 0 ? '#fbbf24' : '#38bdf8';
    ctx.lineWidth = 8;
    ctx.strokeRect(6, 6, 500, 148);
    ctx.fillStyle = '#94a3b8';
    ctx.font = '700 22px "SF Mono", Menlo, monospace';
    ctx.textAlign = 'center';
    ctx.fillText(`SPEED TRAP · ${trap.name}`, 256, 36);
    ctx.fillStyle = mph >= 150 ? '#f87171' : mph > 0 ? '#fbbf24' : '#38bdf8';
    ctx.font = '900 58px "SF Mono", Menlo, monospace';
    ctx.fillText(mph > 0 ? `${mph} MPH` : 'READY', 256, 98);
    ctx.fillStyle = '#cbd5e1';
    ctx.font = '700 24px "SF Mono", Menlo, monospace';
    ctx.fillText(mph > 0 ? `${kmh} KM/H` : 'PASS UNDERNEATH', 256, 138);
    trap.tex.needsUpdate = true;
  }

  _addSpeedTrapGantry(name, x, z, rotY = 0, spanW = 24) {
    const g = new THREE.Group();
    g.position.set(x, this._heightOnly(x, z), z);
    g.rotation.y = rotY;
    const postMat = new THREE.MeshStandardMaterial({ color: '#334155', roughness: 0.4, metalness: 0.75 });
    for (const sx of [-spanW * 0.5, spanW * 0.5]) {
      const p = new THREE.Mesh(new THREE.BoxGeometry(0.65, 8.2, 0.65), postMat);
      p.position.set(sx, 4.1, 0);
      g.add(p);
    }
    const c = document.createElement('canvas');
    c.width = 512; c.height = 160;
    const ctx = c.getContext('2d');
    const tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace;
    const board = new THREE.Mesh(
      new THREE.BoxGeometry(spanW + 1.2, 3.8, 0.45),
      new THREE.MeshBasicMaterial({ map: tex })
    );
    board.position.set(0, 8.6, 0);
    g.add(board);
    this.scene.add(g);

    const trap = {
      name, x, z, ctx, tex,
      halfW: Math.abs(Math.sin(rotY)) > 0.5 ? 12 : spanW * 0.55,
      halfD: Math.abs(Math.sin(rotY)) > 0.5 ? spanW * 0.55 : 12,
      cooldown: 0, lastMph: 0, lastKmh: 0,
    };
    this._paintSpeedTrapBoard(trap, 0, 0);
    this.speedTraps.push(trap);
  }

  // === VISUAL WORLD BUILDER (ALL ACTIVE SOLID GEOMETRY, ZERO Z-FIGHTING) ===

  _buildVisuals() {
    // 1. Unrestricted Open-World Ground Apron (36 km × 36 km Standard Public Asphalt μ = 1.00 — ZERO artificial boundary walls!)
    const floor = new THREE.Mesh(
      ringPlaneGeometry(36000, 6900),
      new THREE.MeshStandardMaterial({ map: createAsphaltPadTexture(), roughness: 0.88, metalness: 0.05 })
    );
    floor.position.y = -0.12; // sits just under the terrain mesh so the two never fight for the same pixels
    this.scene.add(floor);

    this._buildCentralHubAndArteries();
    for (const lp of this.loops) this._buildBidirectionalLoopVisual(lp);
    this.raceway.build(this.scene);
    this._buildNorthTougeVisual();
    this._buildWestFrictionAndStuntsVisual();
    this._buildSouthGymkhanaAndOverpassVisual();
    this._buildBossBattleArenaVisual();
    this._buildSpeedTrapsAndPerimeter();
    this._buildSlalomAndTestCones();
    this._buildFunStuntElements();
  }

  /**
   * Builds crisp dual-beam steel side guardrails (visual + solid physical rails) along any Z-aligned ramp!
   * Stores heightFn so the physical collider exists strictly at the actual rendered steel rail height (ZERO sky curtains!).
   */
  _addRampGuardrails(cx, halfW, zMin, zMax, accentHex = '#f59e0b', evalHeightFn = null, registerPhysics = true, skipFn = null) {
    const hFn = evalHeightFn || ((x, z) => this._heightOnly(x, z));
    const postMat = new THREE.MeshStandardMaterial({ color: '#475569', roughness: 0.45, metalness: 0.75 });
    const railMat = new THREE.MeshStandardMaterial({ color: '#cbd5e1', roughness: 0.32, metalness: 0.80 });
    const accentMat = new THREE.MeshBasicMaterial({ color: accentHex });

    let maxH = 0;
    const segs = Math.max(8, Math.round((zMax - zMin) / 4));
    for (const side of [-1, 1]) {
      const gx = cx + side * (halfW - 0.15);
      let ptsLow = [];
      let ptsHigh = [];
      const flush = () => {
        if (ptsLow.length >= 2) {
          this.scene.add(new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(ptsLow), ptsLow.length * 2, 0.085, 6, false), railMat));
          this.scene.add(new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(ptsHigh), ptsHigh.length * 2, 0.07, 6, false), accentMat));
        }
        ptsLow = []; ptsHigh = [];
      };
      for (let i = 0; i <= segs; i++) {
        const z = THREE.MathUtils.lerp(zMin, zMax, i / segs);
        if (skipFn && skipFn(gx, z)) { flush(); continue; } // open where a road crosses the rail line
        const y = hFn(gx, z);
        if (y > maxH) maxH = y;
        ptsLow.push(new THREE.Vector3(gx, y + 0.48, z));
        ptsHigh.push(new THREE.Vector3(gx, y + 0.92, z));
        if (i % 2 === 0) {
          const post = new THREE.Mesh(new THREE.BoxGeometry(0.14, 1.02, 0.14), postMat);
          post.position.set(gx, y + 0.50, z);
          this.scene.add(post);
        }
      }
      flush();
    }

    if (registerPhysics) {
      this.rampGuardrails.push({ cx, halfW, zMin, zMax, heightFn: hFn, maxH, skipFn });
    }
  }

  /**
   * Static batching: every scenery mesh that never moves is merged with the others that share its
   * material, cutting ~800 separate draw calls to a few dozen. Anything the game keeps a reference to
   * (pins, cones, rings, flags, coaster, beacons, fences...) is treated as dynamic and left alone.
   */
  _batchStaticMeshes() {
    const dynamic = new Set();
    const seen = new Set();
    const collect = (v, depth) => {
      if (!v || typeof v !== 'object' || seen.has(v) || depth > 4) return;
      seen.add(v);
      if (v.isScene || v.isCamera) return;
      if (v.isObject3D) { v.traverse((o) => dynamic.add(o)); return; }
      if (v.isMaterial || v.isTexture || v.isBufferGeometry || v.isVector3 || v.isColor) return;
      const vals = Array.isArray(v) ? v : Object.values(v);
      for (const x of vals) collect(x, depth + 1);
    };
    for (const [k, v] of Object.entries(this)) if (k !== 'scene' && k !== 'terrain') collect(v, 0);
    if (this.terrain) for (const [k, v] of Object.entries(this.terrain)) if (k !== 'scene' && k !== 'facility') collect(v, 0);
    const groups = new Map();
    for (const m of [...this.scene.children]) {
      if (!m.isMesh || m.isInstancedMesh || m.isSkinnedMesh || dynamic.has(m) || m.children.length) continue;
      if (Array.isArray(m.material) || m.onBeforeRender !== THREE.Object3D.prototype.onBeforeRender || m.renderOrder !== 0 || !m.frustumCulled || !m.visible) continue;
      const g = m.geometry;
      if (!g?.attributes?.position || g.morphAttributes?.position) continue;
      const mt = m.material;
      // Identical-looking simple materials merge too (most props create their own material object).
      const sig = (mt.map || mt.emissiveMap || mt.alphaMap || mt.normalMap || mt.isShaderMaterial) ? mt.uuid
        : [mt.type, mt.color?.getHex(), mt.emissive?.getHex(), mt.emissiveIntensity, mt.roughness, mt.metalness, mt.transparent, mt.opacity, mt.side, mt.vertexColors, mt.wireframe, mt.depthWrite, mt.depthTest, mt.blending, mt.polygonOffset, mt.polygonOffsetFactor, mt.fog].join(',');
      // Bucket by 600 m map cell too, so off-screen chunks still get frustum-culled.
      m.updateMatrixWorld(true);
      if (!g.boundingSphere) g.computeBoundingSphere();
      const wc = g.boundingSphere.center.clone().applyMatrix4(m.matrixWorld);
      const cell = Math.floor(wc.x / 600) + ',' + Math.floor(wc.z / 600);
      const key = cell + '|' + sig + '|' + (g.attributes.uv ? 'uv' : '') + (g.attributes.color ? 'c' : '') + (g.attributes.normal ? 'n' : '');
      if (!groups.has(key)) groups.set(key, []);
      groups.get(key).push(m);
    }
    let removed = 0;
    for (const list of groups.values()) {
      if (list.length < 2) continue;
      const geos = [];
      for (const m of list) {
        m.updateMatrixWorld(true);
        let g = m.geometry.index ? m.geometry.toNonIndexed() : m.geometry.clone();
        for (const name of Object.keys(g.attributes)) if (!['position', 'normal', 'uv', 'color'].includes(name)) g.deleteAttribute(name);
        g.clearGroups();
        g.applyMatrix4(m.matrixWorld);
        geos.push(g);
      }
      const merged = mergeGeometries(geos, false);
      if (!merged) continue;
      const mesh = new THREE.Mesh(merged, list[0].material);
      mesh.castShadow = list.some((m) => m.castShadow);
      mesh.receiveShadow = list.some((m) => m.receiveShadow);
      mesh.name = 'staticBatch';
      const used = new Set();
      this.scene.traverse((o) => { if (o.geometry && !list.includes(o)) used.add(o.geometry); });
      for (const m of list) {
        this.scene.remove(m); removed++;
        if (!used.has(m.geometry)) m.geometry.dispose(); // free the originals' GPU/CPU memory
      }
      for (const g of geos) g.dispose();
      this.scene.add(mesh);
    }
    this.staticBatchInfo = { removed, batches: groups.size };
  }

  /** Builds Boost Pads, Giant Stunt Sky-Rings & Giant 3.6m Bowling Pin Pyramids for maximum fun! */
  _buildFunStuntElements() {
    // 1. Glowing Neon Speed-Boost Pads
    const padSpecs = [
      { name: 'LOOP #1 LAUNCH PAD',  x: 0,     z: 45,    halfW: 6, halfD: 11, boostMps: 22 },
      { name: 'LOOP #2 HYPER BOOST', x: 18,    z: -210,  halfW: 6, halfD: 11, boostMps: 26 },
      { name: '25° JUMP BOOSTER',    x: -730,  z: 225,   halfW: 7, halfD: 12, boostMps: 24 },
      { name: '35° MEGA BOOSTER',    x: -800,  z: 225,   halfW: 7, halfD: 12, boostMps: 28 },
      { name: 'SALT FLAT AFTERBURN', x: -1320, z: 1200,  halfW: 12, halfD: 16, boostMps: 30 },
      { name: 'SPEEDWAY BACK BOOST', x: 1280,  z: -282,  halfW: 16, halfD: 10, boostMps: 24 },
      { name: 'GYMKHANA LAUNCH',     x: 0,     z: 420,   halfW: 7, halfD: 11, boostMps: 20 },
    ];
    for (const ps of padSpecs) {
      const y = this._heightOnly(ps.x, ps.z) + 0.065;
      const glowMat = new THREE.MeshBasicMaterial({ color: '#00f5d4', transparent: true, opacity: 0.78, side: THREE.DoubleSide });
      const base = new THREE.Mesh(new THREE.PlaneGeometry(ps.halfW * 2, ps.halfD * 2), glowMat);
      base.rotation.x = -Math.PI / 2;
      base.position.set(ps.x, y, ps.z);
      const border = new THREE.Mesh(
        new THREE.BoxGeometry(ps.halfW * 2 + 0.6, 0.14, ps.halfD * 2 + 0.6),
        new THREE.MeshBasicMaterial({ color: '#fbbf24', wireframe: true })
      );
      border.position.set(ps.x, y + 0.06, ps.z);
      this.scene.add(base, border);
      this.boostPads.push({ ...ps, y, glowMat, cooldown: 0 });
    }

    // 2. Giant Floating Stunt Sky-Rings (+500 PTS when flown through!)
    const ringSpecs = [
      { name: 'LOOP #1 APEX RING',    pos: new THREE.Vector3(9, 46, -65),      radius: 7.5, color: '#38bdf8', rotY: 0 },
      { name: 'LOOP #2 APEX RING',    pos: new THREE.Vector3(27, 76, -340),    radius: 8.5, color: '#fbbf24', rotY: 0 },
      { name: '15° JUMP SKY RING',    pos: new THREE.Vector3(-660, 16, 118),   radius: 7.0, color: '#34d399', rotY: 0 },
      { name: '25° JUMP SKY RING',    pos: new THREE.Vector3(-730, 26, 112),   radius: 7.5, color: '#38bdf8', rotY: 0 },
      { name: '35° EXTREME SKY RING', pos: new THREE.Vector3(-800, 38, 102),   radius: 8.5, color: '#f59e0b', rotY: 0 },
      { name: 'CANYON BRIDGE RING',   pos: new THREE.Vector3(0, 31, -1070),    radius: 7.0, color: '#f472b6', rotY: 0 },
      { name: 'SALT FLAT MACH RING',  pos: new THREE.Vector3(-1320, 4.5, -500),radius: 8.0, color: '#38bdf8', rotY: 0 },
      { name: 'SPEEDWAY TURN 2 RING', pos: new THREE.Vector3(1780 + 282, 9, 0),radius: 8.0, color: '#fbbf24', rotY: 0 },
    ];
    for (const rs of ringSpecs) {
      const mesh = new THREE.Mesh(
        new THREE.TorusGeometry(rs.radius, 0.42, 10, 36),
        new THREE.MeshBasicMaterial({ color: rs.color })
      );
      mesh.position.copy(rs.pos);
      mesh.rotation.y = rs.rotY;
      this.scene.add(mesh);
      this.stuntRings.push({ ...rs, mesh, cooldown: 0, pulse: 0 });
    }

    // 3. Giant 3.6m Physics Bowling Pin Pyramids (Hub & Gymkhana!)
    const bodyMat = new THREE.MeshStandardMaterial({ color: '#f8fafc', roughness: 0.28, metalness: 0.08 });
    const stripeMat = new THREE.MeshBasicMaterial({ color: '#ef4444' });
    const makeBowlingPin = (x, z) => {
      const g = new THREE.Group();
      const belly = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.58, 2.2, 12), bodyMat);
      belly.position.y = 1.1;
      const neck = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.30, 0.9, 12), stripeMat);
      neck.position.y = 2.55;
      const head = new THREE.Mesh(new THREE.SphereGeometry(0.36, 12, 10), bodyMat);
      head.position.y = 3.25;
      g.add(belly, neck, head);
      const y = this._heightOnly(x, z);
      g.position.set(x, y, z);
      this.scene.add(g);
      this.bowlingPins.push({
        mesh: g, home: new THREE.Vector3(x, y, z), vel: new THREE.Vector3(), angVel: new THREE.Vector3(), knocked: false, resetTimer: 0,
      });
    };
    for (const [bx, bz] of [[38, 42], [0, 495]]) {
      for (let row = 0; row < 4; row++) {
        for (let col = 0; col <= row; col++) {
          const px = bx + (col - row * 0.5) * 2.2;
          const pz = bz - row * 2.2;
          makeBowlingPin(px, pz);
        }
      }
    }
  }

  _addSupportColumn(x, z, topY, radius = 0.85, addCollider = false) {
    if (topY < 0.7) return;
    if (addCollider) this.staticBlocks.push({ cx: x, cz: z, hx: radius, hz: radius, h: topY });
    // Visuals are placed once the whole world exists, so each pillar can be checked against every road.
    (this._colQueue ||= []).push([x, z, topY, radius, addCollider]);
  }

  /** Places queued pillars: never through a lower deck/road, never buried, never standing on a road. */
  _flushSupportColumns() {
    for (const [x, z, topY, radius, solid] of this._colQueue || []) {
      const ground = this.terrain?.heightAt?.(x, z) ?? 0;
      let top = topY;
      // A drivable surface between the ground and the pillar top: tuck the pillar under it instead.
      const mid = this.sampleSupportSurface(x, top - 0.6, z).height;
      if (mid > ground + 0.4 && mid < top - 0.6) top = mid;
      if (top - ground < 1.0) continue;
      if (!solid && ground < 0.5 && this._isPaved(x, z, ground) && radius < 2) continue; // would stand in a road
      this._placeColumn(x, z, top, radius, ground);
    }
    this.columnStats = { queued: (this._colQueue || []).length, placed: this._colPlaced || 0 };
    this._colQueue = [];
  }

  _placeColumn(x, z, topY, radius, ground = 0) {
    if (!this._colMat) {
      this._colMat = new THREE.MeshStandardMaterial({ color: '#475569', roughness: 0.72, metalness: 0.22 });
      this._capMat = new THREE.MeshStandardMaterial({ color: '#334155', roughness: 0.65, metalness: 0.35 });
    }
    // Cap tucks under the deck (top 0.35 m below it) so nothing pokes through the road surface.
    const top = topY - 0.35, base = ground - 0.6;
    const shaft = new THREE.Mesh(new THREE.CylinderGeometry(radius * 0.88, radius, top - base, 10), this._colMat);
    shaft.position.set(x, (top + base) * 0.5, z);
    const cap = new THREE.Mesh(new THREE.BoxGeometry(radius * 2.5, 0.5, radius * 2.5), this._capMat);
    cap.position.set(x, top - 0.25, z);
    this.scene.add(shaft, cap);
    this._colPlaced = (this._colPlaced || 0) + 1;
  }

  _addFlatRoad(x, z, w, l, rotY = 0, y = 0.03, offset = -2, tex = null) {
    (this.roadRects ||= []).push({ x, z, hw: w / 2 + 1.5, hl: l / 2, c: Math.cos(rotY), s: Math.sin(rotY) });
    const t = tex || createHighwayTexture();
    t.repeat.set(1, Math.max(1, Math.round(l / 22)));
    const mesh = new THREE.Mesh(
      new THREE.PlaneGeometry(w, l),
      new THREE.MeshStandardMaterial({
        map: t, roughness: 0.84, metalness: 0.06,
        polygonOffset: true, polygonOffsetFactor: offset, polygonOffsetUnits: offset,
      })
    );
    mesh.rotation.x = -Math.PI / 2;
    mesh.rotation.z = rotY;
    mesh.position.set(x, y, z);
    this.scene.add(mesh);
  }

  _buildSignGantry(x, z, topText, subText, accentHex, rotY = 0, span = 18, baseY = null) {
    const g = new THREE.Group();
    const y0 = baseY !== null ? baseY : this._heightOnly(x, z);
    g.position.set(x, y0, z);
    g.rotation.y = rotY;
    const postMat = new THREE.MeshStandardMaterial({ color: '#334155', roughness: 0.45, metalness: 0.72 });
    for (const sx of [-span * 0.5, span * 0.5]) {
      const p = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.24, 6.4, 8), postMat);
      p.position.set(sx, 3.2, 0);
      g.add(p);
    }
    const board = new THREE.Mesh(
      new THREE.BoxGeometry(span + 0.8, 3.2, 0.26),
      new THREE.MeshBasicMaterial({ map: createSignTexture(topText, subText, accentHex) })
    );
    board.position.set(0, 6.6, 0);
    g.add(board);
    this.scene.add(g);
  }

  _buildCentralHubAndArteries() {
    // Central Spawn Plaza Ring
    const hubRing = new THREE.Mesh(
      new THREE.RingGeometry(18, 20, 48),
      new THREE.MeshBasicMaterial({ color: '#38bdf8', side: THREE.DoubleSide })
    );
    hubRing.rotation.x = -Math.PI / 2;
    hubRing.position.set(0, 0.04, 135);
    this.scene.add(hubRing);

    // Central N-S Highway Spine (South Hub -> Loop #1 -> Loop #2 -> Smooth Connector into North Touge!)
    this._addFlatRoad(0, 145, 20, 420, 0, 0.032, -2);        // z = -65 .. +355
    this._addFlatRoad(18, -202, 20, 275, 0, 0.032, -2);      // Connector Loop #1 North -> Loop #2 South
    this._addFlatRoad(36, -420, 20, 160, 0, 0.032, -2);      // Loop #2 North Exit
    // Smooth wide connector curving cleanly from Loop #2 North Exit (x=36, z=-455) to North Touge Base (x=0, z=-520)
    this._addFlatRoad(18, -488, 22, 92, Math.atan2(36, 85), 0.028, -2);
    this._addFlatRoad(0, 860, 20, 1020, 0, 0.032, -2);       // South Artery -> Gymkhana & Cloverleaf

    // East & West Highway Arteries (y = 0.024 so zero Z-fighting with N-S at y = 0.032!)
    this._addFlatRoad(268, 0, 24, 276, Math.PI / 2, 0.024, -1); // East Artery
    this._addFlatRoad(633, 0, 24, 454, Math.PI / 2, 0.024, -1); // ...on to the Twister Raceway start straight (x ~860)
    this._addFlatRoad(-120, 135, 22, 240, Math.PI / 2, 0.024, -1); // West Artery -> Friction Lanes
    this._addFlatRoad(-960, 290, 22, 760, Math.PI / 2, 0.024, -1); // West Deep Artery -> Jumps & Salt Flat

    // Hub Directional Overhead Signage (N / S / E / W)
    this._buildSignGantry(0, 60, 'NORTH · LOOPS & TOUGE', '25M/40M BIDIRECTIONAL LOOPS · CANYON PASS', '#38bdf8', 0, 22);
    this._buildSignGantry(115, 0, 'EAST · 4KM SUPERSPEEDWAY', '30° PROGRESSIVE BANKING · PIT & LAP TIMER', '#fbbf24', Math.PI / 2, 22);
    this._buildSignGantry(-135, 135, 'WEST · FRICTION & JUMPS', 'μ 0.01–10.00 LANES · 35° JUMPS · SALT FLAT', '#34d399', -Math.PI / 2, 22);
    this._buildSignGantry(0, 250, 'SOUTH · GYMKHANA & OVERPASS', '50M/100M SKIDPADS · SLALOM · CLOVERLEAF', '#f472b6', Math.PI, 22);
    // Arterial Boulevards connecting directly into the 250m Boss Battle Arena West & North Gates!
    this._addFlatRoad(318, 840, 24, 635, Math.PI / 2, 0.026, -1); // West Boulevard (x=0..635 -> Boss Arena West Gate!)
    this._addFlatRoad(760, 515, 24, 410, 0, 0.026, -1);           // North Boulevard (Speedway South -> Boss Arena North Gate!)
    this._buildSignGantry(480, 840, 'EAST · BOSS BATTLE ARENA', 'OMEGA-TITAN MK-IV · 250M COLOSSEUM', '#ef4444', Math.PI / 2, 24);
  }

  _buildBidirectionalLoopVisual(lp) {
    const segs = 120;
    const positions = [];
    const normals = [];
    const uvs = [];
    const indices = [];
    const cy = lp.radius;
    const cz = lp.centerZ;
    const leftRailPts = [];
    const rightRailPts = [];

    for (let i = 0; i <= segs; i++) {
      const frac = i / segs;
      const th = frac * Math.PI * 2;
      const cx = lp.entryX + lp.shiftX * frac;
      const y = cy - Math.cos(th) * lp.radius;
      const z = cz - Math.sin(th) * lp.radius;
      const ny = Math.cos(th);
      const nz = Math.sin(th);

      positions.push(cx - lp.halfW, y, z, cx + lp.halfW, y, z);
      normals.push(0, ny, nz, 0, ny, nz);
      uvs.push(0, frac, 1, frac);
      leftRailPts.push(new THREE.Vector3(cx - lp.halfW, y + ny * 0.55, z + nz * 0.55));
      rightRailPts.push(new THREE.Vector3(cx + lp.halfW, y + ny * 0.55, z + nz * 0.55));

      if (i < segs) {
        const b = i * 2;
        indices.push(b, b + 1, b + 2, b + 1, b + 3, b + 2);
      }
    }

    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    geo.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
    geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
    geo.setIndex(indices);
    this.scene.add(new THREE.Mesh(
      geo,
      new THREE.MeshStandardMaterial({ map: createLoopDeckTexture(lp.accent), roughness: 0.55, metalness: 0.25, side: THREE.DoubleSide })
    ));

    // High Side Guardrails
    const railMat = new THREE.MeshStandardMaterial({ color: lp.accent, roughness: 0.35, metalness: 0.65 });
    this.scene.add(new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(leftRailPts), 108, 0.18, 6, false), railMat));
    this.scene.add(new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(rightRailPts), 108, 0.18, 6, false), railMat));

    // Symmetric Flush Clothoid Entrance Aprons extending -0.05m below ground on BOTH North & South mouths!
    const apronMat = new THREE.MeshStandardMaterial({ color: '#1f2631', roughness: 0.68, metalness: 0.18, side: THREE.DoubleSide });
    const buildClothoidApron = (mouthX, z0, z1) => {
      const aPos = [];
      const aIdx = [];
      const steps = 16;
      for (let i = 0; i <= steps; i++) {
        const s = i / steps; // 0 at outer ground lip (-0.05m!), 1 at loop tangent mouth (z=centerZ)
        const z = THREE.MathUtils.lerp(z0, z1, s);
        const y = -0.05 + 0.19 * s * s * s;
        aPos.push(mouthX - lp.halfW, y, z, mouthX + lp.halfW, y, z);
        if (i < steps) {
          const b = i * 2;
          aIdx.push(b, b + 1, b + 2, b + 1, b + 3, b + 2);
        }
      }
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.Float32BufferAttribute(aPos, 3));
      g.setIndex(aIdx);
      g.computeVertexNormals();
      this.scene.add(new THREE.Mesh(g, apronMat));
    };
    buildClothoidApron(lp.entryX, cz + lp.clothoidLen, cz);               // South Mouth Clothoid
    buildClothoidApron(lp.entryX + lp.shiftX, cz - lp.clothoidLen, cz);   // North Mouth Clothoid

    // External Support Columns to floor (y = 0) strictly outside BOTH 14m lanes — with solid colliders!
    const strutMat = new THREE.MeshStandardMaterial({ color: '#334155', roughness: 0.45, metalness: 0.72 });
    const minX = lp.entryX - lp.halfW - 2.4;
    const maxX = lp.entryX + lp.shiftX + lp.halfW + 2.4;
    for (const frac of [0.16, 0.28, 0.42, 0.58, 0.72, 0.84]) {
      const th = frac * Math.PI * 2;
      const y = cy - Math.cos(th) * lp.radius;
      const z = cz - Math.sin(th) * lp.radius;
      if (y > 2.2) {
        for (const px of [minX, maxX]) {
          this._addSupportColumn(px, z, y + 0.3, 0.7, true);
        }
        const beam = new THREE.Mesh(new THREE.BoxGeometry(maxX - minX, 0.62, 0.62), strutMat);
        beam.position.set((minX + maxX) * 0.5, y + 0.5, z);
        this.scene.add(beam);
      }
    }

    // Bidirectional Entry Gantries on BOTH South & North mouths!
    this._buildSignGantry(lp.entryX, cz + lp.clothoidLen + 30, lp.name, 'SOUTH ENTRY · BIDIRECTIONAL (μ=1.00)', lp.accent, 0, lp.halfW * 2 + 2);
    this._buildSignGantry(lp.entryX + lp.shiftX, cz - lp.clothoidLen - 30, lp.name, 'NORTH ENTRY · BIDIRECTIONAL (μ=1.00)', lp.accent, Math.PI, lp.halfW * 2 + 2);
  }

  _buildEllipticalSpeedwayVisual() {
    const sw = this.speedway;
    // Build continuous 4.0 km capsule/elliptical superspeedway mesh with progressive 0°->12°->22°->30° banking!
    const spineSegs = 140;
    const radSegs = 16;
    const positions = [];
    const normals = [];
    const colors = [];
    const indices = [];

    // Parameterize perimeter around capsule spine (two 1,000m straights + two 180° semicircles)
    const sampleCapsulePoint = (t) => {
      const straightL = sw.xMax - sw.xMin;
      const arcL = Math.PI * sw.rInner;
      const totalL = 2 * straightL + 2 * arcL;
      let d = ((t % 1) + 1) % 1 * totalL;
      if (d < straightL) {
        return { x: sw.xMin + d, z: sw.cz, nx: 0, nz: 1 }; // Frontstretch (+Z)
      }
      d -= straightL;
      if (d < arcL) {
        const a = Math.PI / 2 - (d / arcL) * Math.PI; // +π/2 -> -π/2 (East Turn 1-2)
        return { x: sw.xMax, z: sw.cz, nx: Math.cos(a), nz: Math.sin(a) };
      }
      d -= arcL;
      if (d < straightL) {
        return { x: sw.xMax - d, z: sw.cz, nx: 0, nz: -1 }; // Backstretch (-Z)
      }
      d -= straightL;
      const a = -Math.PI / 2 - (d / arcL) * Math.PI; // -π/2 -> -3π/2 (West Turn 3-4)
      return { x: sw.xMin, z: sw.cz, nx: Math.cos(a), nz: Math.sin(a) };
    };

    const outerWallPts = [];
    const innerCurbPts = [];
    for (let is = 0; is <= spineSegs; is++) {
      const sp = sampleCapsulePoint(is / spineSegs);
      for (let ir = 0; ir <= radSegs; ir++) {
        const u = ir / radSegs;
        const r = THREE.MathUtils.lerp(sw.rApronInner, sw.rOuter, u);
        const wx = sp.x + sp.nx * r;
        const wz = sp.z + sp.nz * r;
        const s = this.sampleSurface(wx, wz);
        positions.push(wx, s.height + 0.045, wz);
        normals.push(s.normal.x, s.normal.y, s.normal.z);

        // Crisp track markings: Apron gray, Red/White inner curb, Lane lines, Upper asphalt
        let col = new THREE.Color('#212732');
        if (r < sw.rInner - 1.5) col.set('#334155');
        else if (r <= sw.rInner + 1.2) col.set(is % 2 === 0 ? '#ef4444' : '#f8fafc');
        else if (Math.abs(u - 0.52) < 0.035 || Math.abs(u - 0.78) < 0.035) col.set('#e2e8f0');
        else if (u > 0.94) col.set('#fbbf24');
        colors.push(col.r, col.g, col.b);

        if (ir === radSegs) outerWallPts.push(new THREE.Vector3(wx, s.height + 1.1, wz));
        if (ir === 2) innerCurbPts.push(new THREE.Vector3(wx, s.height + 0.14, wz));
      }
    }

    for (let is = 0; is < spineSegs; is++) {
      for (let ir = 0; ir < radSegs; ir++) {
        const a = is * (radSegs + 1) + ir;
        const b = a + 1;
        const c = a + (radSegs + 1);
        const d = c + 1;
        indices.push(a, b, c, b, d, c);
      }
    }

    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    geo.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
    geo.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
    geo.setIndex(indices);
    this.scene.add(new THREE.Mesh(
      geo,
      new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.78, metalness: 0.10, side: THREE.DoubleSide })
    ));

    // Outside SAFER Barrier Wall + Catch-Fence Ring
    const saferMat = new THREE.MeshStandardMaterial({ color: '#e2e8f0', roughness: 0.55, metalness: 0.15 });
    // The wall is open at the west entry ramp, so draw it in runs that skip the gap.
    const inGap = (v) => !!this._speedwayEntryAt(v.x, v.z, 17);
    let run = [];
    const flush = () => { if (run.length > 3) this.scene.add(new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(run), run.length * 2, 0.9, 6, false), saferMat)); run = []; };
    const startIdx = outerWallPts.findIndex(inGap);
    const n = outerWallPts.length;
    for (let k = 0; k <= n; k++) {
      const v = outerWallPts[(Math.max(0, startIdx) + k) % n];
      if (inGap(v)) flush(); else run.push(v);
    }
    flush();
    // West entry ramp up onto the banking (ground level -> top of the wall gap), drawn from the same height function.
    for (const e of sw.entries) {
      const px = -e.uz, pz = e.ux; // across the ramp
      const pts = [];
      for (const a of [sw.rOuter + 1, sw.rOuter + 70]) for (const l of [-16, 16]) pts.push([sw.xMin + e.ux * a + px * l, sw.cz + e.uz * a + pz * l]);
      const xs = pts.map((q) => q[0]), zs = pts.map((q) => q[1]);
      const along = Math.abs(e.ux) > Math.abs(e.uz);
      this._buildHeightPatch(Math.min(...xs), Math.max(...xs), Math.min(...zs), Math.max(...zs), along ? 36 : 10, along ? 10 : 36, '#2b3442', '#fbbf24');
      const gx = sw.xMin + e.ux * (sw.rOuter + 94), gz = sw.cz + e.uz * (sw.rOuter + 94); // well before the ramp foot
      this._buildSignGantry(gx, gz, 'SUPERSPEEDWAY ENTRY', 'RAMP UP ONTO THE BANKING', '#fbbf24', Math.atan2(-e.ux, -e.uz), 34);
    }

    // Parallel Pit Lane & Pit Wall along Frontstretch
    const pitMat = new THREE.MeshStandardMaterial({ color: '#1e293b', roughness: 0.8 });
    const pitSlab = new THREE.Mesh(new THREE.PlaneGeometry(sw.pitXMax - sw.pitXMin, sw.pitZMax - sw.pitZMin), pitMat);
    pitSlab.rotation.x = -Math.PI / 2;
    pitSlab.position.set((sw.pitXMin + sw.pitXMax) * 0.5, 0.05, (sw.pitZMin + sw.pitZMax) * 0.5);
    this.scene.add(pitSlab);

    const pitWall = new THREE.Mesh(new THREE.BoxGeometry(680, 1.3, 0.8), saferMat);
    pitWall.position.set(1280, 0.65, sw.pitZMax + 1.0);
    this.scene.add(pitWall);

    // Start/Finish Gantry & Animated Speedway Flags / Wind-Socks!
    this._buildSignGantry(sw.startFinishX, sw.startFinishZ, 'START / FINISH · 4.0 KM OVAL', 'LAP TIMER ACTIVE · 30° BANKED SUPERSPEEDWAY', '#fbbf24', Math.PI / 2, 46);

    const poleMat = new THREE.MeshStandardMaterial({ color: '#94a3b8', metalness: 0.8, roughness: 0.3 });
    const flagColors = ['#ef4444', '#38bdf8', '#fbbf24', '#34d399', '#a855f7'];
    for (let i = 0; i < 10; i++) {
      const fx = 920 + i * 80;
      const fz = sw.rOuter + 14;
      const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.2, 16, 6), poleMat);
      pole.position.set(fx, 8, fz);
      const cloth = new THREE.Mesh(
        new THREE.BoxGeometry(4.2, 1.8, 0.08),
        new THREE.MeshBasicMaterial({ color: flagColors[i % flagColors.length] })
      );
      cloth.position.set(fx + 2.1, 14.8, fz);
      this.scene.add(pole, cloth);
      this.flags.push(cloth);
    }

    // Structural Stadium Support Columns down to y = 0 under the entire elevated 4.0 km Speedway Banking!
    for (let is = 0; is < spineSegs; is += 3) {
      const sp = sampleCapsulePoint(is / spineSegs);
      for (const rCol of [sw.rInner + 24, sw.rOuter - 2]) {
        const cx = sp.x + sp.nx * rCol;
        const cz = sp.z + sp.nz * rCol;
        const hCol = this._heightOnly(cx, cz);
        if (hCol > 1.2) this._addSupportColumn(cx, cz, hCol, 1.05, false);
      }
    }

    // East Highway Elevation Crest visual strip + twin support columns + side guardrails!
    this._buildHeightPatch(220, 620, -13, 13, 32, 8, '#232934', '#f59e0b');
    // Hollow Open-Front Speedway Pit-Lane Garage Stalls (drive & walk right inside every stall — ZERO closed AABB!)
    const stallRoofMat = new THREE.MeshStandardMaterial({ color: '#1e293b', roughness: 0.65, metalness: 0.35 });
    const stallPostMat = new THREE.MeshStandardMaterial({ color: '#64748b', roughness: 0.4, metalness: 0.7 });
    const stallBayMat = new THREE.MeshBasicMaterial({ color: '#fbbf24', wireframe: true });
    for (let sx = 940; sx <= 1620; sx += 95) {
      const canopy = new THREE.Mesh(new THREE.BoxGeometry(26, 0.45, 14), stallRoofMat);
      canopy.position.set(sx, 5.2, 228);
      this.scene.add(canopy);
      for (const px of [-12.5, 12.5]) {
        const post = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.24, 5.2, 8), stallPostMat);
        post.position.set(sx + px, 2.6, 221.5);
        this.scene.add(post);
      }
      const bayOutline = new THREE.Mesh(new THREE.BoxGeometry(22, 0.08, 12), stallBayMat);
      bayOutline.position.set(sx, 0.08, 229);
      this.scene.add(bayOutline);
    }
    const crestRailMat = new THREE.MeshStandardMaterial({ color: '#cbd5e1', metalness: 0.8, roughness: 0.35 });
    for (const gz of [-12.6, 12.6]) {
      const pts = [];
      for (let x = 220; x <= 620; x += 12) pts.push(new THREE.Vector3(x, this._heightOnly(x, 0) + 0.72, gz));
      this.scene.add(new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 64, 0.10, 6, false), crestRailMat));
    }
    for (let x = 260; x <= 580; x += 40) {
      const hCrest = this._heightOnly(x, 0);
      // (solid embankment: no pillars poking through the asphalt)
      void hCrest;
    }
  }

  _buildNorthTougeVisual() {
    const tg = this.touge;
    const steps = 200;
    const baseHalfW = 11.8;
    const pos = [];
    const norm = [];
    const idx = [];
    const chevronMat = new THREE.MeshBasicMaterial({ color: '#f59e0b' });
    const postMat = new THREE.MeshStandardMaterial({ color: '#334155', metalness: 0.7, roughness: 0.4 });

    const tougeLeftPts = [];
    const tougeRightPts = [];
    for (let i = 0; i <= steps; i++) {
      const z = THREE.MathUtils.lerp(tg.zStart, tg.zSummit + tg.summitR * 0.7, i / steps);
      const cx = this._tougeCenterX(z);
      const slopeX = this._tougeSlopeX(z);
      const sec = Math.hypot(1, slopeX);
      const hwX = baseHalfW * sec;
      const dL = this._evalElevatedTougeDeck(cx - hwX * 0.96, z) || { height: this._tougeBaseY(z) };
      const dR = this._evalElevatedTougeDeck(cx + hwX * 0.96, z) || { height: this._tougeBaseY(z) };
      pos.push(cx - hwX, dL.height + 0.05, z, cx + hwX, dR.height + 0.05, z);
      norm.push(0, 1, 0, 0, 1, 0);
      tougeLeftPts.push(new THREE.Vector3(cx - hwX, dL.height + 0.82, z));
      tougeRightPts.push(new THREE.Vector3(cx + hwX, dR.height + 0.82, z));
      if (i < steps) {
        const b = i * 2;
        idx.push(b, b + 1, b + 2, b + 1, b + 3, b + 2);
      }

      // Dark Hill Zone (z ∈ [-1880, -1180]): Roadside Glowing Reflector Beacons & Atmospheric Rim Lighting!
      if (z <= -1180 && z >= -1880 && i % 4 === 0) {
        const beaconMat = (i / 4) % 2 === 0
          ? new THREE.MeshBasicMaterial({ color: '#38bdf8' })
          : new THREE.MeshBasicMaterial({ color: '#fbbf24' });
        for (const sideS of [-1, 1]) {
          const bx = cx + sideS * (hwX + 0.35);
          const by = (sideS < 0 ? dL.height : dR.height) + 1.15;
          const beacon = new THREE.Mesh(new THREE.SphereGeometry(0.24, 8, 6), beaconMat);
          beacon.position.set(bx, by, z);
          this.scene.add(beacon);
        }
      }

      // Illuminated apex chevron signs along switchbacks
      if (i % 10 === 0 && Math.abs(cx) > 30) {
        const outSign = Math.sign(cx);
        const sx = cx + outSign * (hwX + 2.5);
        const sy = outSign > 0 ? dR.height : dL.height;
        const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.12, 2.8, 6), postMat);
        pole.position.set(sx, sy + 1.4, z);
        const board = new THREE.Mesh(new THREE.BoxGeometry(2.4, 1.3, 0.18), chevronMat);
        board.position.set(sx, sy + 2.6, z);
        this.scene.add(pole, board);
      }
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    geo.setAttribute('normal', new THREE.Float32BufferAttribute(norm, 3));
    geo.setIndex(idx);
    geo.computeVertexNormals();
    this.scene.add(new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ color: '#222833', roughness: 0.82, side: THREE.DoubleSide })));

    // Continuous Steel Side Guardrails along the ENTIRE North Mountain Touge & Canyon Suspension Bridge!
    const tRailMat = new THREE.MeshStandardMaterial({ color: '#cbd5e1', roughness: 0.35, metalness: 0.78 });
    this.scene.add(new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(tougeLeftPts), 220, 0.14, 6, false), tRailMat));
    this.scene.add(new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(tougeRightPts), 220, 0.14, 6, false), tRailMat));

    // Concrete Viaduct Support Columns down to floor (y = 0) along the ENTIRE climbing Mountain Touge!
    for (let z = tg.zStart - 30; z >= tg.zSummit + 40; z -= 38) {
      const cx = this._tougeCenterX(z);
      const sec = Math.hypot(1, this._tougeSlopeX(z));
      const td = this._evalElevatedTougeDeck(cx, z);
      const hy = td ? td.height : 0;
      if (hy > 1.5) {
        for (const side of [-1, 1]) {
          const px = cx + side * 9.0 * sec;
          const dk = this._evalElevatedTougeDeck(px, z);
          this._addSupportColumn(px, z, Math.min(hy, dk ? dk.height : hy), 1.05, false);
        }
      }
    }

    // Canyon Suspension Bridge Towers & Cables (z ∈ [-1180, -960], y = 26m)
    const steelMat = new THREE.MeshStandardMaterial({ color: '#dc2626', roughness: 0.42, metalness: 0.65 });
    const cableMat = new THREE.LineBasicMaterial({ color: '#cbd5e1' });
    for (const tz of [-1010, -1130]) {
      for (const tx of [-12.5, 12.5]) {
        const tower = new THREE.Mesh(new THREE.BoxGeometry(1.6, 56, 1.6), steelMat);
        tower.position.set(tx, 28, tz);
        this.scene.add(tower);
      }
      const cross = new THREE.Mesh(new THREE.BoxGeometry(26.5, 1.6, 1.6), steelMat);
      cross.position.set(0, 52, tz);
      this.scene.add(cross);
    }
    for (const tx of [-12.5, 12.5]) {
      const cPts = [];
      for (let k = 0; k <= 24; k++) {
        const u = k / 24;
        const z = THREE.MathUtils.lerp(-960, -1180, u);
        const sag = 52 - 16 * Math.sin(u * Math.PI);
        cPts.push(new THREE.Vector3(tx, sag, z));
      }
      this.scene.add(new THREE.Line(new THREE.BufferGeometry().setFromPoints(cPts), cableMat));
    }

    // Summit Turnaround Plaza (flat circular overlook at y = +56m) + Perimeter Steel Guardrail + Elevated Gantry Sign!
    const sumMesh = new THREE.Mesh(
      new THREE.CircleGeometry(tg.summitR, 48),
      new THREE.MeshStandardMaterial({ color: '#263040', roughness: 0.82 })
    );
    sumMesh.rotation.x = -Math.PI / 2;
    sumMesh.position.set(0, tg.summitY + 0.05, tg.zSummit);
    this.scene.add(sumMesh);

    const sumRailPts = [];
    // Opening centred on the real road mouth (the pass meets the plaza off-centre) and wider than the road.
    const mouthX = this._tougeCenterX(tg.zSummit + tg.summitR + 4);
    const a0 = Math.atan2(mouthX, tg.summitR);
    const halfOpen = Math.asin(Math.min(0.95, 16 / tg.summitR));
    this.summitRailGap = { a0, halfOpen };
    for (let k = 0; k <= 40; k++) {
      const a = a0 + halfOpen + (k / 40) * (Math.PI * 2 - 2 * halfOpen);
      sumRailPts.push(new THREE.Vector3(Math.sin(a) * (tg.summitR - 0.6), tg.summitY + 0.85, tg.zSummit + Math.cos(a) * (tg.summitR - 0.6)));
    }
    this.scene.add(new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(sumRailPts), 64, 0.16, 6, false), tRailMat));

    // Support columns under the +56m Mountain Summit Turnaround Plaza down to y = 0!
    this._addSupportColumn(0, tg.zSummit, tg.summitY, 4.2, false);
    for (let k = 0; k < 8; k++) {
      const a = (k / 8) * Math.PI * 2;
      this._addSupportColumn(Math.cos(a) * (tg.summitR - 8), tg.zSummit + Math.sin(a) * (tg.summitR - 8), tg.summitY, 1.6, false);
    }
    this._buildSignGantry(0, tg.zSummit - 22, 'MOUNTAIN SUMMIT · +56M', 'TURNAROUND PLAZA · FLY OR DESCEND TO ESCAPE RAMPS', '#38bdf8', 0, 26, tg.summitY);

    // Runaway Truck Gravel Escape Ramps (μ = 0.45, high drag) connected FLUSH to Touge + Support Columns + Guardrails + Elevated Signs!
    const gravTex = createGravelTexture();
    for (const er of tg.escapeRamps) {
      const erH = (x, z) => {
        const d = this._evalElevatedTougeDeck(er.cx, z);
        return d ? d.height : this._tougeBaseY(er.zStart);
      };
      this._buildHeightPatch(er.cx - er.halfW, er.cx + er.halfW, er.zStart, er.zEnd, 8, 24, '#7c5d3f', '#f59e0b', gravTex, erH);
      // No rail where the touge road itself sweeps across the ramp's side line (that was a rail across the road).
      const onTouge = (x, z) => Math.abs(x - this._tougeCenterX(z)) < 11.8 * Math.hypot(1, this._tougeSlopeX(z)) + 1.5;
      this._addRampGuardrails(er.cx, er.halfW, er.zStart, er.zEnd, '#f59e0b', erH, true, onTouge);
      for (let z = er.zStart + 8; z <= er.zEnd - 4; z += 18) {
        const hy = erH(er.cx, z);
        if (hy > 1.2) {
          this._addSupportColumn(er.cx - er.halfW + 1.5, z, hy, 0.85, false);
          this._addSupportColumn(er.cx + er.halfW - 1.5, z, hy, 0.85, false);
        }
      }
      this._buildSignGantry(er.cx, er.zStart + 4, 'RUNAWAY TRUCK RAMP', 'LOOSE GRAVEL ARRESTOR (μ=0.45)', '#f59e0b', Math.PI, 18, erH(er.cx, er.zStart + 4));
    }
  }

  _buildWestFrictionAndStuntsVisual() {
    // 1. All 8 Parallel Side-by-Side Multi-Friction Test Lanes (μ = 0.01 .. 10.00)
    const texMap = {
      oil: createOilTileTexture(),
      gravel: createGravelTexture(),
      slick: createSlickTrackTexture(),
      polymer: createPolymerGridTexture(),
      super: createSuperGripHexTexture(),
    };
    for (const ln of this.frictionLanes) {
      let mat;
      if (ln.kind === 'ice') {
        mat = new THREE.MeshStandardMaterial({ color: '#cffafe', emissive: '#0ea5e9', emissiveIntensity: 0.16, roughness: 0.05, metalness: 0.35, polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -3 });
      } else if (ln.kind === 'asphalt' || ln.kind === 'perf') {
        mat = new THREE.MeshStandardMaterial({ color: ln.kind === 'perf' ? '#151922' : '#475569', roughness: 0.82, metalness: 0.08, polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -3 });
      } else {
        mat = new THREE.MeshStandardMaterial({ map: texMap[ln.kind], roughness: ln.kind === 'oil' ? 0.10 : ln.kind === 'gravel' ? 0.96 : 0.46, metalness: ln.kind === 'oil' ? 0.65 : 0.25, polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -3 });
      }
      const mesh = new THREE.Mesh(new THREE.PlaneGeometry(ln.hx * 2, ln.hz * 2), mat);
      mesh.rotation.x = -Math.PI / 2;
      mesh.position.set(ln.cx, 0.045, ln.cz);
      this.scene.add(mesh);

      // Lane borders & overhead μ gantry sign at South & North ends!
      const bMat = new THREE.MeshBasicMaterial({ color: ln.accent });
      for (const sx of [-ln.hx, ln.hx]) {
        const strip = new THREE.Mesh(new THREE.BoxGeometry(0.45, 0.09, ln.hz * 2), bMat);
        strip.position.set(ln.cx + sx, 0.06, ln.cz);
        this.scene.add(strip);
      }
      this._buildSignGantry(ln.cx, ln.cz + 260, `μ = ${ln.mu.toFixed(2)}`, ln.name, ln.accent, 0, Math.min(34, ln.hx * 2));
    }

    // 2. Graduated 15° / 25° / 35° Mega-Jumps + Matched Landing Aprons + Guardrails + Support Columns to y = 0!
    for (const j of this.megaJumps) {
      this._buildHeightPatch(j.cx - j.halfW, j.cx + j.halfW, j.zLaunchPeak, j.zLaunchStart, 10, 48, '#2d3a4f', j.accent);
      this._buildHeightPatch(j.cx - (j.halfW + 3), j.cx + (j.halfW + 3), j.zLandEnd, j.zLandPeak, 12, 56, '#243447', '#34d399');
      // Solid visual + physical side guardrails on BOTH Launch Ramps AND Landing Aprons!
      this._addRampGuardrails(j.cx, j.halfW, j.zLaunchPeak, j.zLaunchStart, j.accent, null, true);
      this._addRampGuardrails(j.cx, j.halfW + 3, j.zLandEnd, j.zLandPeak, '#34d399', null, true);
      // Columns to y = 0 under launch & landing ramps!
      for (let z = j.zLaunchPeak + 2; z <= j.zLaunchStart - 6; z += 12) {
        const hy = this._heightOnly(j.cx, z);
        if (hy > 1.2) {
          this._addSupportColumn(j.cx - j.halfW + 1.5, z, hy, 0.8, false);
          this._addSupportColumn(j.cx + j.halfW - 1.5, z, hy, 0.8, false);
        }
      }
      for (let z = j.zLandEnd + 6; z <= j.zLandPeak - 2; z += 14) {
        const hy = this._heightOnly(j.cx, z);
        if (hy > 1.2) {
          this._addSupportColumn(j.cx - j.halfW, z, hy, 0.8, false);
          this._addSupportColumn(j.cx + j.halfW, z, hy, 0.8, false);
        }
      }
      this._buildSignGantry(j.cx, j.zLaunchStart + 18, j.name, 'MATCHED LANDING APRON · GUARDRAILS · JUMP HUD', j.accent, 0, j.halfW * 2 + 2);

      for (let d = 15; d <= 150; d += 15) {
        const mz = j.zLaunchPeak - d;
        const post = new THREE.Mesh(new THREE.BoxGeometry(0.5, 2.2, 0.5), new THREE.MeshBasicMaterial({ color: j.accent }));
        post.position.set(j.cx + j.halfW + 4.5, 1.1, mz);
        this.scene.add(post);
      }
    }

    // 3. Suspension Moguls, Washboard & 20° / 30° / 40° Hill Climbs + Guardrails + Support Columns to y = 0!
    this._buildHeightPatch(this.moguls.cx - this.moguls.halfW, this.moguls.cx + this.moguls.halfW, this.moguls.zMin, this.moguls.zMax, 14, 90, '#334155', '#a855f7');
    this._buildHeightPatch(this.washboard.cx - this.washboard.halfW, this.washboard.cx + this.washboard.halfW, this.washboard.zMin, this.washboard.zMax, 12, 90, '#3b4252', '#f97316');
    for (const hc of this.hillClimbs) {
      this._buildHeightPatch(hc.cx - hc.halfW, hc.cx + hc.halfW, hc.zEnd, hc.zStart, 10, 90, '#1e3a5f', '#38bdf8');
      this._addRampGuardrails(hc.cx, hc.halfW, hc.zEnd, hc.zStart, '#38bdf8', null, true);
      for (let z = hc.zEnd + 8; z <= hc.zStart - 8; z += 18) {
        const hy = this._heightOnly(hc.cx, z);
        if (hy > 1.5) {
          this._addSupportColumn(hc.cx - hc.halfW + 1.5, z, hy, 0.9, false);
          this._addSupportColumn(hc.cx + hc.halfW - 1.5, z, hy, 0.9, false);
        }
      }
      this._buildSignGantry(hc.cx, hc.zStart + 10, hc.name, `GRADE TEST · GUARDRAILS · μ=${hc.mu.toFixed(2)}`, '#38bdf8', 0, 18);
    }

    // 4. 3-Mile (4.8 km) Laser-Flat Top-Speed Salt Flat!
    const sf = this.saltFlat;
    const saltMesh = new THREE.Mesh(
      new THREE.PlaneGeometry(sf.hx * 2, sf.zMax - sf.zMin),
      new THREE.MeshStandardMaterial({ color: '#cbd5e1', roughness: 0.72, metalness: 0.08, polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -3 })
    );
    saltMesh.rotation.x = -Math.PI / 2;
    saltMesh.position.set(sf.cx, 0.042, (sf.zMin + sf.zMax) * 0.5);
    this.scene.add(saltMesh);
    this._buildSignGantry(sf.cx, 1720, '4.8 KM TOP-SPEED SALT FLAT', 'LASER FLAT · 250+ MPH TWIN-TURBO RUNWAY', '#f8fafc', 0, 32);
  }

  _buildSouthGymkhanaAndOverpassVisual() {
    const gk = this.gymkhana;
    // Concentric 50m & 100m Skidpad Circles
    for (const [r, col] of [[gk.rSmall, '#38bdf8'], [gk.rLarge, '#fbbf24']]) {
      const ring = new THREE.Mesh(
        new THREE.RingGeometry(r - 0.65, r + 0.65, 72),
        new THREE.MeshBasicMaterial({ color: col, side: THREE.DoubleSide })
      );
      ring.rotation.x = -Math.PI / 2;
      ring.position.set(gk.cx, 0.055, gk.cz);
      this.scene.add(ring);
    }
    // Figure-Eight Rings
    for (const dz of [-gk.fig8R, gk.fig8R]) {
      const f8 = new THREE.Mesh(
        new THREE.RingGeometry(gk.fig8R - 0.6, gk.fig8R + 0.6, 56),
        new THREE.MeshBasicMaterial({ color: '#f472b6', side: THREE.DoubleSide })
      );
      f8.rotation.x = -Math.PI / 2;
      f8.position.set(gk.fig8X, 0.055, gk.fig8Z + dz);
      this.scene.add(f8);
    }

    // Multi-Level Cloverleaf Elevated Overpass Deck (y = 8.5m!) + Steel Side Guardrails!
    const ov = this.overpass;
    const deckMat = new THREE.MeshStandardMaterial({ color: '#2b3342', roughness: 0.78, metalness: 0.14 });
    const deck = new THREE.Mesh(new THREE.BoxGeometry(ov.bridgeHalfX * 2, 0.7, ov.bridgeHalfZ * 2), deckMat);
    deck.position.set(ov.cx, ov.deckY - 0.35, ov.cz);
    this.scene.add(deck);
    const ovRailMat = new THREE.MeshStandardMaterial({ color: '#cbd5e1', metalness: 0.8, roughness: 0.3 });
    for (const rz of [-ov.bridgeHalfZ + 0.25, ov.bridgeHalfZ - 0.25]) {
      const rail = new THREE.Mesh(new THREE.BoxGeometry(ov.bridgeHalfX * 2, 0.95, 0.28), ovRailMat);
      rail.position.set(ov.cx, ov.deckY + 0.45, ov.cz + rz);
      this.scene.add(rail);
    }

    // Bridge Support Columns outside N-S underpass highway + under E-W approach ramps + all 4 corkscrew loops!
    for (const px of [-24, 24, -62, 62, -102, 102, -134, 134]) {
      for (const pz of [-ov.bridgeHalfZ + 1.5, ov.bridgeHalfZ - 1.5]) {
        this._addSupportColumn(ov.cx + px, ov.cz + pz, ov.deckY - 0.3, 0.85, Math.abs(px) === 24);
      }
    }
    this._buildHeightPatch(ov.cx + ov.bridgeHalfX, ov.cx + ov.bridgeHalfX + ov.rampLen, ov.cz - ov.bridgeHalfZ - 4, ov.cz + ov.bridgeHalfZ + 4, 24, 8, '#2b3342', '#38bdf8');
    this._buildHeightPatch(ov.cx - ov.bridgeHalfX - ov.rampLen, ov.cx - ov.bridgeHalfX, ov.cz - ov.bridgeHalfZ - 4, ov.cz + ov.bridgeHalfZ + 4, 24, 8, '#2b3342', '#38bdf8');
    for (const sgn of [-1, 1]) {
      for (let d = 18; d <= ov.rampLen - 14; d += 24) {
        const rx = ov.cx + sgn * (ov.bridgeHalfX + d);
        const hy = this._heightOnly(rx, ov.cz);
        if (hy > 1.0) {
          this._addSupportColumn(rx, ov.cz - ov.bridgeHalfZ + 1.5, hy, 0.78, false);
          this._addSupportColumn(rx, ov.cz + ov.bridgeHalfZ - 1.5, hy, 0.78, false);
        }
      }
    }
    for (const sx of [-1, 1]) {
      for (const sz of [-1, 1]) {
        const lcx = ov.cx + sx * 56;
        const lcz = ov.cz + sz * 56;
        this._buildHeightPatch(lcx - ov.loopR - 9, lcx + ov.loopR + 9, lcz - ov.loopR - 9, lcz + ov.loopR + 9, 24, 24, '#242c3a', '#f472b6');
        // Columns down to y = 0 around every elevated corkscrew cloverleaf loop!
        for (let k = 0; k < 8; k++) {
          const a = (k / 8) * Math.PI * 2;
          const px = lcx + Math.cos(a) * ov.loopR;
          const pz = lcz + Math.sin(a) * ov.loopR;
          const hy = this._heightOnly(px, pz);
          if (hy > 1.2) this._addSupportColumn(px, pz, hy, 0.72, false);
        }
      }
    }
  }

  /**
   * Builds the 250m Diameter Hollow Cyber-Mechanical Boss Battle Arena Colosseum:
   *   - 4 Open 36m Wide × 18m Tall Entry Gates (N, S, E, W) + Open Sky Dome above y = 15m
   *   - Perimeter Banking Strafing Ramps for Car Mode
   *   - 8 Multi-Tiered Jump Platforms & Elevated Catwalks (y = 6.5m & y = 13.0m) with floor columns
   *   - 8 Destructible Cyber-Mechanical Cover Pillars & 4 Glowing Energy Recharge Pads
   */
  _buildBossBattleArenaVisual() {
    const ba = this.bossArena;
    const cx = ba.cx;
    const cz = ba.cz;
    const R = ba.radius;

    // 1. Cyber-Colosseum Floor Disc & Concentric Battle Rings
    const floorDisc = new THREE.Mesh(
      new THREE.CircleGeometry(R + 3, 72),
      new THREE.MeshStandardMaterial({ color: '#171e2b', roughness: 0.72, metalness: 0.22, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 })
    );
    floorDisc.rotation.x = -Math.PI / 2;
    floorDisc.position.set(cx, 0.045, cz);
    this.scene.add(floorDisc);

    for (const [rad, col] of [[24, '#ef4444'], [58, '#38bdf8'], [96, '#f59e0b']]) {
      const ring = new THREE.Mesh(
        new THREE.RingGeometry(rad - 0.55, rad + 0.55, 64),
        new THREE.MeshBasicMaterial({ color: col, side: THREE.DoubleSide })
      );
      ring.rotation.x = -Math.PI / 2;
      ring.position.set(cx, 0.06, cz);
      this.scene.add(ring);
    }

    // 2. Perimeter Strafing Banking Ramps (smooth bowl walls between the 4 open gates!)
    const rimPos = [];
    const rimIdx = [];
    const segs = 128;
    for (let i = 0; i <= segs; i++) {
      const a = (i / segs) * Math.PI * 2;
      const ca = Math.cos(a);
      const sa = Math.sin(a);
      const x0 = cx + ca * 98;
      const z0 = cz + sa * 98;
      const x1 = cx + ca * (R - 1);
      const z1 = cz + sa * (R - 1);
      const y0 = this._evalBossArenaRimHeight(x0, z0);
      const y1 = this._evalBossArenaRimHeight(x1, z1);
      rimPos.push(x0, y0 + 0.055, z0, x1, y1 + 0.055, z1);
      if (i < segs) {
        const b = i * 2;
        rimIdx.push(b, b + 1, b + 2, b + 1, b + 3, b + 2);
      }
    }
    const rimGeo = new THREE.BufferGeometry();
    rimGeo.setAttribute('position', new THREE.Float32BufferAttribute(rimPos, 3));
    rimGeo.setIndex(rimIdx);
    rimGeo.computeVertexNormals();
    this.scene.add(new THREE.Mesh(rimGeo, new THREE.MeshStandardMaterial({ color: '#222b3a', roughness: 0.68, metalness: 0.25, side: THREE.DoubleSide })));

    // 3. Hollow Segmented Colosseum Perimeter Wall (OPEN at N, S, E, W Gates & OPEN Sky Dome above y = 15m!)
    const wallMat = new THREE.MeshStandardMaterial({ color: '#1e293b', roughness: 0.55, metalness: 0.45 });
    const neonTrimMat = new THREE.MeshBasicMaterial({ color: '#ef4444' });
    const gateAngles = [0, Math.PI / 2, Math.PI, -Math.PI / 2];
    const wallSegs = 48;
    for (let i = 0; i < wallSegs; i++) {
      const aMid = ((i + 0.5) / wallSegs) * Math.PI * 2 - Math.PI;
      let isGate = false;
      for (const ga of [...gateAngles, -Math.PI]) {
        if (Math.abs(aMid - ga) < ba.gateHalfAng + 0.01) { isGate = true; break; }
      }
      if (isGate) continue;
      const segArc = (Math.PI * 2 * R) / wallSegs;
      const wMesh = new THREE.Mesh(new THREE.BoxGeometry(segArc + 0.8, ba.wallH, 3.2), wallMat);
      wMesh.position.set(cx + Math.cos(aMid) * R, ba.wallH * 0.5, cz + Math.sin(aMid) * R);
      wMesh.rotation.y = -aMid + Math.PI / 2;
      const trim = new THREE.Mesh(new THREE.BoxGeometry(segArc + 0.8, 0.5, 3.4), neonTrimMat);
      trim.position.set(cx + Math.cos(aMid) * R, ba.wallH + 0.25, cz + Math.sin(aMid) * R);
      trim.rotation.y = -aMid + Math.PI / 2;
      this.scene.add(wMesh, trim);
    }

    // 4 Wide Hollow Entry Gate Archways (36m wide × 18m tall — Drive, Walk & Fly right through!)
    const gateLabels = [
      { ang:  Math.PI / 2, rotY: 0,           title: 'SOUTH GATE · BOSS ARENA' },
      { ang: -Math.PI / 2, rotY: Math.PI,     title: 'NORTH GATE · BOSS ARENA' },
      { ang:  Math.PI,     rotY: Math.PI / 2, title: 'WEST GATE · BOSS ARENA' },
      { ang:  0,           rotY: -Math.PI / 2,title: 'EAST GATE · BOSS ARENA' },
    ];
    for (const gl of gateLabels) {
      const gx = cx + Math.cos(gl.ang) * (R + 1.5);
      const gz = cz + Math.sin(gl.ang) * (R + 1.5);
      const g = new THREE.Group();
      g.position.set(gx, 0, gz);
      g.rotation.y = gl.rotY;
      for (const sx of [-18.5, 18.5]) {
        const pylon = new THREE.Mesh(new THREE.BoxGeometry(2.6, 18.5, 3.6), wallMat);
        pylon.position.set(sx, 9.25, 0);
        g.add(pylon);
      }
      const header = new THREE.Mesh(
        new THREE.BoxGeometry(39.6, 3.4, 2.2),
        new THREE.MeshBasicMaterial({ map: createSignTexture(gl.title, 'OMEGA-TITAN MK-IV · OPEN GATE', '#ef4444') })
      );
      header.position.set(0, 18.5, 0);
      g.add(header);
      this.scene.add(g);
    }

    // 4. Multi-Tiered Jump Platforms & Elevated Catwalks (with floor columns down to y = 0!)
    const platMat = new THREE.MeshStandardMaterial({ color: '#273449', roughness: 0.62, metalness: 0.35 });
    const platEdgeMat = new THREE.MeshBasicMaterial({ color: '#38bdf8' });
    for (const pl of ba.platforms) {
      const slab = new THREE.Mesh(new THREE.BoxGeometry(pl.hx * 2, 0.75, pl.hz * 2), platMat);
      slab.position.set(pl.cx, pl.deckY - 0.38, pl.cz);
      const glow = new THREE.Mesh(new THREE.BoxGeometry(pl.hx * 2 + 0.3, 0.16, pl.hz * 2 + 0.3), platEdgeMat);
      glow.position.set(pl.cx, pl.deckY - 0.05, pl.cz);
      this.scene.add(slab, glow);
      for (const sx of [-pl.hx + 1.5, pl.hx - 1.5]) {
        for (const sz of [-pl.hz + 1.5, pl.hz - 1.5]) {
          this._addSupportColumn(pl.cx + sx, pl.cz + sz, pl.deckY - 0.5, 0.55, false);
        }
      }
    }

    // 5. 8 Destructible Cyber-Mechanical Cover Pillars (R = 54m)
    const pillarMat = new THREE.MeshStandardMaterial({ color: '#334155', roughness: 0.45, metalness: 0.6 });
    const coreBandMat = new THREE.MeshBasicMaterial({ color: '#f59e0b' });
    for (let k = 0; k < 8; k++) {
      const a = (k / 8) * Math.PI * 2 + Math.PI / 8;
      const px = cx + Math.cos(a) * 54;
      const pz = cz + Math.sin(a) * 54;
      const grp = new THREE.Group();
      grp.position.set(px, 0, pz);
      const col = new THREE.Mesh(new THREE.CylinderGeometry(2.1, 2.4, 9.0, 8), pillarMat);
      col.position.y = 4.5;
      const band = new THREE.Mesh(new THREE.CylinderGeometry(2.22, 2.22, 0.55, 8), coreBandMat);
      band.position.y = 4.5;
      const cap = new THREE.Mesh(new THREE.CylinderGeometry(2.6, 2.2, 0.8, 8), pillarMat);
      cap.position.y = 9.2;
      grp.add(col, band, cap);
      this.scene.add(grp);
      ba.coverPillars.push({
        id: `arena_pillar_${k}`,
        x: px, z: pz, r: 2.4, h: 9.5,
        hp: 120, maxHp: 120, destroyed: false, mesh: grp,
      });
    }

    // 6. 4 Glowing Energy Recharge Pads (R = 40m — refills NOS, Jump-Jet Fuel & Player Shield!)
    for (let k = 0; k < 4; k++) {
      const a = k * (Math.PI / 2) + Math.PI / 4;
      const rx = cx + Math.cos(a) * 40;
      const rz = cz + Math.sin(a) * 40;
      const glowMat = new THREE.MeshBasicMaterial({ color: '#34d399', transparent: true, opacity: 0.8, side: THREE.DoubleSide });
      const pad = new THREE.Mesh(new THREE.CircleGeometry(4.8, 24), glowMat);
      pad.rotation.x = -Math.PI / 2;
      pad.position.set(rx, 0.08, rz);
      const ring = new THREE.Mesh(new THREE.RingGeometry(4.8, 5.5, 24), new THREE.MeshBasicMaterial({ color: '#00f5d4', side: THREE.DoubleSide }));
      ring.rotation.x = -Math.PI / 2;
      ring.position.set(rx, 0.09, rz);
      this.scene.add(pad, ring);
      ba.rechargePads.push({ x: rx, z: rz, r: 5.5, glowMat, cooldown: 0 });
    }
  }

  /** Damages a destructible Boss Arena cover pillar (from player lasers/sword or Boss beam!) */
  damageCoverPillar(pillar, dmg) {
    if (!pillar || pillar.destroyed) return false;
    pillar.hp -= dmg;
    if (pillar.hp <= 0) {
      pillar.hp = 0;
      pillar.destroyed = true;
      pillar.mesh.visible = false;
      return true;
    }
    return false;
  }

  regenerateArenaCoverPillars() {
    for (const pil of this.bossArena.coverPillars) {
      pil.hp = pil.maxHp;
      pil.destroyed = false;
      pil.mesh.visible = true;
    }
  }

  checkArenaRechargePads(dt, pos) {
    let recharged = false;
    for (const rp of this.bossArena.rechargePads) {
      if (rp.cooldown > 0) rp.cooldown = Math.max(0, rp.cooldown - dt);
      rp.glowMat.opacity = rp.cooldown > 0 ? 0.22 : (0.55 + 0.3 * Math.sin(this._flagPhase * 2.5));
      if (rp.cooldown <= 0 && Math.hypot(pos.x - rp.x, pos.z - rp.z) <= rp.r && pos.y < 5.0) {
        rp.cooldown = 6.0;
        recharged = true;
      }
    }
    return recharged;
  }

  /**
   * Mandatory Automated Physical Traversal Audit across ALL 7 World Structures & Destinations
   * in Car Mode (y=0.6), Mecha Mode (y=2.25), and Jet Mode (y=12..60)!
   * Verifies ZERO accidental invisible walls blocking entrances, tunnels, bridges, overpasses, pit stalls, loops, or arena gates.
   */
  runPhysicalTraversalAudit() {
    const qIdent = new THREE.Quaternion();
    const probeBlocked = (x, y, z, vx, vy, vz) => {
      const p = new THREE.Vector3(x, y, z);
      const v = new THREE.Vector3(vx, vy, vz);
      const w = new THREE.Vector3();
      const res = this.resolveLoopSolidContainment(p, v, w, qIdent);
      let blockHit = false;
      for (const b of this.staticBlocks) {
        if (y <= b.h + 0.8 && Math.abs(x - b.cx) < b.hx + 1.5 && Math.abs(z - b.cz) < b.hz + 1.5) {
          blockHit = true;
        }
      }
      return res.hitWall || blockHit;
    };

    const checks = [];
    const runSweep = (name, samples) => {
      let blocked = 0;
      const blockedPts = [];
      for (const [x, y, z, vx, vy, vz] of samples) {
        if (probeBlocked(x, y, z, vx, vy, vz)) {
          blocked += 1;
          if (blockedPts.length < 3) blockedPts.push({ x: Math.round(x), y: Number(y.toFixed(1)), z: Math.round(z) });
        }
      }
      checks.push({ name, tested: samples.length, blocked, pass: blocked === 0, blockedPts });
    };

    // 1. Central Hub & Garage Pad (Car + Mecha)
    runSweep('1. Central Hub & Spawn Plaza (Car/Mecha)', [
      [0, 0.6, 135, 0, 0, -20], [0, 2.25, 135, 0, 0, -10], [18, 0.6, 100, 0, 0, -20], [-18, 2.25, 100, 0, 0, -10],
    ]);

    // 2. Both North & South Entrances of Loop #1 (25m) & Loop #2 (40m) + Jet Center Fly-Through
    const loopPts = [];
    for (const lp of this.loops) {
      // South mouth drive/walk in
      for (let dz = 35; dz >= 2; dz -= 4) loopPts.push([lp.entryX, 0.65, lp.centerZ + dz, 0, 0, -30]);
      // North mouth drive/walk in (bidirectional!)
      for (let dz = 35; dz >= 2; dz -= 4) loopPts.push([lp.entryX + lp.shiftX, 0.65, lp.centerZ - dz, 0, 0, 30]);
      // Jet fly cleanly through center hole of loop
      loopPts.push([lp.entryX + lp.shiftX * 0.5, lp.radius, lp.centerZ, 0, 0, -60]);
    }
    runSweep('2. Bidirectional Loop-de-Loops (S->N, N->S & Jet Center)', loopPts);

    // 3. East Highway -> Hollow Speedway West Access Tunnel, Banked Oval & Open Pit-Lane Stalls!
    const swPts = [];
    for (let x = 220; x <= 620; x += 12) swPts.push([x, this._heightOnly(x, 0) + 0.65, 0, 30, 0, 0]);
    // Open Pit-Lane Stalls interiors (Car & Mecha!)
    for (let sx = 940; sx <= 1620; sx += 95) {
      swPts.push([sx, 0.65, 229, 0, 0, -10], [sx, 2.25, 229, 0, 0, -10]);
    }
    // Jet flying over Speedway outer wall
    swPts.push([1280, 18.0, 304, 0, 0, 60], [1780 + 304, 22.0, 0, 60, 0, 0]);
    runSweep('3. East Highway -> Speedway Tunnel, Banked Oval & Pit Stalls', swPts);

    // 4. North Mountain Touge, +26m Canyon Bridge (Over + Jet Fly Under!) & +56m Summit Plaza
    const tougePts = [];
    for (let z = -520; z >= -1940; z -= 24) {
      const cx = this._tougeCenterX(z);
      const y = this._tougeBaseY(z);
      tougePts.push([cx, y + 0.65, z, 0, 0, -25]);
    }
    // Jet flying underneath +26m Canyon Bridge (y = 8..18m) & driving on open ground underneath Touge!
    for (let z = -700; z >= -1600; z -= 80) tougePts.push([0, 10.0, z, 0, 0, -50]);
    runSweep('4. North Touge, +26m Bridge (Over & Under) & +56m Summit', tougePts);

    // 5. West 8 Friction Lanes, Guardrailed Mega-Jumps (On Ramp + Jet Fly Over!) & 4.8km Salt Flat
    const westPts = [];
    for (const ln of this.frictionLanes) westPts.push([ln.cx, 0.65, 0, 0, 0, -30]);
    for (const j of this.megaJumps) {
      westPts.push([j.cx, this._heightOnly(j.cx, j.zLaunchStart - 10) + 0.65, j.zLaunchStart - 10, 0, 0, -40]);
      // Jet flying 8m above ramp entry (must NOT hit sky curtain!)
      westPts.push([j.cx + j.halfW - 0.5, 12.0, j.zLaunchStart - 4, 0, 0, -50]);
    }
    westPts.push([-1320, 0.65, 0, 0, 0, -80]);
    runSweep('5. West 8-Friction Lanes, Mega-Jumps (Drive + Low Flyover) & Salt Flat', westPts);

    // 6. South Gymkhana & Cloverleaf Overpass (Drive OVER y=8.5m AND Drive/Fly UNDERNEATH!)
    const southPts = [
      [0, 0.65, 560, 0, 0, 20],
      // Underpass N-S highway underneath y=8.5m bridge!
      [0, 0.65, 1040, 0, 0, 30], [0, 0.65, 1060, 0, 0, 30], [0, 2.25, 1060, 0, 0, 15], [0, 4.5, 1060, 0, 0, 40],
      // Overpass E-W bridge deck ON TOP (y=8.5m)!
      [-80, 9.15, 1060, 30, 0, 0], [0, 9.15, 1060, 30, 0, 0], [80, 9.15, 1060, 30, 0, 0],
    ];
    runSweep('6. South Gymkhana & Cloverleaf Overpass (Over + Under)', southPts);

    // 7. Boss Battle Arena (All 4 Open Gates, Interior Bowl, Multi-Tiered Platforms, Open Sky Dome!)
    const ba = this.bossArena;
    const arenaPts = [
      // South Gate drive/walk in
      [ba.cx, 0.65, ba.cz + ba.radius + 10, 0, 0, -30],
      [ba.cx, 0.65, ba.cz + ba.radius, 0, 0, -30],
      [ba.cx, 2.25, ba.cz + ba.radius - 2, 0, 0, -15],
      // North Gate
      [ba.cx, 0.65, ba.cz - ba.radius, 0, 0, 30],
      // West Gate (from Boulevard)
      [ba.cx - ba.radius, 0.65, ba.cz, 30, 0, 0],
      // East Gate
      [ba.cx + ba.radius, 0.65, ba.cz, -30, 0, 0],
      // Jet flying over open sky dome (y = 22..50m)
      [ba.cx, 22.0, ba.cz + ba.radius, 0, 0, -60],
      [ba.cx, 45.0, ba.cz, 0, 0, -60],
      // Walking/jumping on Tier 1 & Tier 2 platforms
      ...ba.platforms.map((pl) => [pl.cx, pl.deckY + 2.25, pl.cz, 10, 0, 0]),
    ];
    runSweep('7. Boss Battle Arena (4 Open Gates, Sky Dome & Multi-Tier Platforms)', arenaPts);

    const totalBlocked = checks.reduce((s, c) => s + c.blocked, 0);
    return {
      allPassed: totalBlocked === 0,
      totalBlocked,
      totalSamples: checks.reduce((s, c) => s + c.tested, 0),
      checks,
    };
  }

  _buildHeightPatch(xMin, xMax, zMin, zMax, segX, segZ, bodyColor, stripeColor, mapTex = null, customHeightFn = null) {
    const positions = [];
    const normals = [];
    const uvs = [];
    const indices = [];
    for (let iz = 0; iz <= segZ; iz++) {
      const v = iz / segZ;
      const z = THREE.MathUtils.lerp(zMin, zMax, v);
      for (let ix = 0; ix <= segX; ix++) {
        const u = ix / segX;
        const x = THREE.MathUtils.lerp(xMin, xMax, u);
        if (customHeightFn) {
          positions.push(x, customHeightFn(x, z) + 0.048, z);
          normals.push(0, 1, 0);
        } else {
          const s = this.sampleSurface(x, z);
          positions.push(x, s.height + 0.048, z);
          normals.push(s.normal.x, s.normal.y, s.normal.z);
        }
        uvs.push(u, v * 4);
      }
    }
    for (let iz = 0; iz < segZ; iz++) {
      for (let ix = 0; ix < segX; ix++) {
        const a = iz * (segX + 1) + ix;
        const b = a + 1;
        const c = a + (segX + 1);
        const d = c + 1;
        indices.push(a, c, b, b, c, d);
      }
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    geo.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
    geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
    geo.setIndex(indices);
    if (customHeightFn) geo.computeVertexNormals();
    this.scene.add(new THREE.Mesh(
      geo,
      new THREE.MeshStandardMaterial({
        color: mapTex ? '#ffffff' : bodyColor,
        map: mapTex || null,
        roughness: 0.65,
        metalness: 0.16,
        polygonOffset: true,
        polygonOffsetFactor: -4,
        polygonOffsetUnits: -4,
      })
    ));
  }

  _buildSpeedTrapsAndPerimeter() {
    // 6 Live LED Speed-Trap Radar Gantries across all major arteries!
    this._addSpeedTrapGantry('CENTRAL RUNWAY', 0, 32, 0, 24); // midway between the district sign and the loop sign so each shows on approach
    this._addSpeedTrapGantry('SPEEDWAY BACKSTRETCH', 1280, -282, Math.PI / 2, 46);
    this._addSpeedTrapGantry('SALT FLAT MID', -1320, 0, 0, 42);
    this._addSpeedTrapGantry('SALT FLAT NORTH', -1320, -1400, 0, 42);
    this._addSpeedTrapGantry('EAST HIGHWAY', 300, 0, Math.PI / 2, 26);
    this._addSpeedTrapGantry('SUPER-GRIP DRAG', -540, -120, 0, 42);

    // Unrestricted Free World Travel: ZERO outer perimeter walls (cars, jets & mechas can travel freely anywhere!)

    // Heavy Crash-Test Concrete Barrier Blocks near Hub (for testing Mystical Part-Reassembly crashes!)
    const blockMat = new THREE.MeshStandardMaterial({ color: '#f59e0b', roughness: 0.55, metalness: 0.2 });
    const blocks = [
      { cx: 52, cz: 95, hx: 3.5, hz: 2.0, h: 2.4 },
      { cx: -52, cz: 95, hx: 3.5, hz: 2.0, h: 2.4 },
    ];
    for (const b of blocks) {
      const mesh = new THREE.Mesh(new THREE.BoxGeometry(b.hx * 2, b.h, b.hz * 2), blockMat);
      mesh.position.set(b.cx, b.h * 0.5, b.cz);
      this.scene.add(mesh);
      this.staticBlocks.push(b);
    }
  }

  _buildSlalomAndTestCones() {
    const coneGeo = new THREE.ConeGeometry(0.32, 0.80, 10);
    const coneMat = new THREE.MeshStandardMaterial({ color: '#f97316', roughness: 0.45 });
    const baseGeo = new THREE.BoxGeometry(0.60, 0.08, 0.60);
    const baseMat = new THREE.MeshStandardMaterial({ color: '#1e293b', roughness: 0.8 });

    const coords = [];
    // South Gymkhana Slalom Corridor (auto-resetting cones!)
    for (let z = this.gymkhana.slalomZStart; z <= this.gymkhana.slalomZEnd; z += 22) {
      coords.push([this.gymkhana.slalomX, z]);
    }
    // Hub Launch Markers
    for (let i = 0; i < 4; i++) {
      coords.push([-12.5, 115 - i * 18]);
      coords.push([12.5, 115 - i * 18]);
    }

    for (const [x, z] of coords) {
      const g = new THREE.Group();
      const cone = new THREE.Mesh(coneGeo, coneMat);
      cone.position.y = 0.44;
      const base = new THREE.Mesh(baseGeo, baseMat);
      base.position.y = 0.04;
      g.add(cone, base);
      const y = this._heightOnly(x, z);
      g.position.set(x, y, z);
      this.scene.add(g);
      this.cones.push({
        mesh: g, home: new THREE.Vector3(x, y, z), vel: new THREE.Vector3(), knocked: false, resetTimer: 0,
      });
    }
  }

  resetCones() {
    for (const c of this.cones) {
      c.mesh.position.copy(c.home);
      c.mesh.rotation.set(0, 0, 0);
      c.vel.set(0, 0, 0);
      c.knocked = false;
      c.resetTimer = 0;
    }
  }

  updateCones(dt, carPos, carVel) {
    for (const c of this.cones) {
      const dx = c.mesh.position.x - carPos.x;
      const dz = c.mesh.position.z - carPos.z;
      const dy = c.mesh.position.y - carPos.y;
      const distSq = dx * dx + dz * dz;

      if (distSq < 2.25 && Math.abs(dy) < 1.6) {
        const dist = Math.max(0.25, Math.sqrt(distSq));
        const push = Math.max(6, carVel.length() * 1.15);
        c.vel.set((dx / dist) * push + carVel.x * 0.4, 3.2 + Math.random() * 1.6, (dz / dist) * push + carVel.z * 0.4);
        c.knocked = true;
        c.resetTimer = 6.0; // Auto-reset slalom cones cleanly after 6s!
      }

      if (c.knocked) {
        c.vel.y -= 9.81 * dt;
        c.mesh.position.addScaledVector(c.vel, dt);
        c.mesh.rotation.x += c.vel.z * 0.35 * dt;
        c.mesh.rotation.z -= c.vel.x * 0.35 * dt;
        const groundY = this._heightOnly(c.mesh.position.x, c.mesh.position.z);
        if (c.mesh.position.y < groundY) {
          c.mesh.position.y = groundY;
          c.vel.y = Math.abs(c.vel.y) * 0.25;
          c.vel.x *= 0.84;
          c.vel.z *= 0.84;
          if (c.vel.lengthSq() < 0.04) c.vel.set(0, 0, 0);
        }
        c.resetTimer -= dt;
        if (c.resetTimer <= 0 && c.home.distanceTo(carPos) > 4.5) {
          c.mesh.position.copy(c.home);
          c.mesh.rotation.set(0, 0, 0);
          c.vel.set(0, 0, 0);
          c.knocked = false;
        }
      }
    }
  }
}
