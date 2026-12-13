import * as THREE from 'three';

/**
 * 1.4 km × 1.4 km Deterministic Multi-Friction Proving Grounds & Stunt Facility:
 *   - 100% Deterministic Friction Spectrum (μ = 0.01 to μ = 10.00) — ZERO random slipperiness or hidden drift modes!
 *   - Zero overlapping / Z-fighting roads: strict non-overlapping pad footprints + distinct Y strata + polygonOffset.
 *   - Main Highways & 360° Clothoid Loop-the-Loops locked at μ = 1.50 (High-Grip Performance Asphalt).
 *   - 8 Explicit Color-Coded & Gantry-Signed Surface Zones:
 *       1. μ = 0.01  CRYO BLACK ICE PAD        (Translucent Pale Cyan)
 *       2. μ = 0.15  WET OIL / TILE SKIDPAD    (Dark Reflective Slate)
 *       3. μ = 0.45  LOOSE GRAVEL RALLY        (Textured Tan Aggregate)
 *       4. μ = 1.00  STANDARD PUBLIC ASPHALT   (Classic Gray Tarmac)
 *       5. μ = 1.50  HIGH-GRIP HIGHWAY / LOOPS (Obsidian Asphalt + Apex Curbs)
 *       6. μ = 2.50  TRACK-DAY RACING SLICK    (Rubbered Dark Tarmac)
 *       7. μ = 5.00  HIGH-TRACTION POLYMER     (Cobalt-Blue Textured Grid: Ramps, 18° Banked Bowl & Pad)
 *       8. μ = 10.00 SUPER-GRIP ZONE           (Neon-Gold / Carbon-Hex Grid Test Arena)
 *   - ZERO road magnetism / ZERO spline following.
 */

export const FACILITY_HALF_SIZE = 700;

function createAsphaltPadTexture() {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 512;
  const ctx = canvas.getContext('2d');

  ctx.fillStyle = '#2d3440';
  ctx.fillRect(0, 0, 512, 512);

  ctx.strokeStyle = 'rgba(255, 255, 255, 0.04)';
  ctx.lineWidth = 2;
  for (let i = 0; i <= 512; i += 64) {
    ctx.beginPath(); ctx.moveTo(i, 0); ctx.lineTo(i, 512); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(0, i); ctx.lineTo(512, i); ctx.stroke();
  }

  for (let i = 0; i < 1800; i++) {
    const x = (i * 73) % 512;
    const y = (i * 151) % 512;
    ctx.fillStyle = i % 2 === 0 ? 'rgba(255,255,255,0.025)' : 'rgba(0,0,0,0.065)';
    ctx.fillRect(x, y, 2, 2);
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(140, 140);
  tex.anisotropy = 8;
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function createHighwayRoadTexture() {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 256;
  const ctx = canvas.getContext('2d');

  // Obsidian High-Grip Performance Asphalt (μ = 1.50)
  ctx.fillStyle = '#151922';
  ctx.fillRect(0, 0, 256, 256);

  // Subtle asphalt grain
  for (let i = 0; i < 500; i++) {
    ctx.fillStyle = i % 2 === 0 ? 'rgba(255,255,255,0.03)' : 'rgba(0,0,0,0.09)';
    ctx.fillRect((i * 53) % 256, (i * 97) % 256, 2, 2);
  }

  // Crisp amber highway shoulders
  ctx.fillStyle = '#f59e0b';
  ctx.fillRect(10, 0, 7, 256);
  ctx.fillRect(239, 0, 7, 256);

  // Dashed white centerline
  ctx.fillStyle = 'rgba(241, 245, 249, 0.9)';
  for (let y = 16; y < 256; y += 64) {
    ctx.fillRect(125, y, 6, 32);
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.ClampToEdgeWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.anisotropy = 8;
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function createSuperGripHexTexture() {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 256;
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = '#141310';
  ctx.fillRect(0, 0, 256, 256);

  // Carbon-hex grid with neon-gold highlights (μ = 10.00)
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
  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(14, 14);
  tex.anisotropy = 8;
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function createPolymerGridTexture() {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 256;
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = '#172d5c';
  ctx.fillRect(0, 0, 256, 256);
  ctx.strokeStyle = '#38bdf8';
  ctx.lineWidth = 3;
  for (let i = 0; i <= 256; i += 32) {
    ctx.beginPath(); ctx.moveTo(i, 0); ctx.lineTo(i, 256); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(0, i); ctx.lineTo(256, i); ctx.stroke();
  }
  ctx.fillStyle = 'rgba(56, 189, 248, 0.16)';
  for (let x = 0; x < 256; x += 64) {
    for (let y = 0; y < 256; y += 64) {
      ctx.fillRect(x + 4, y + 4, 24, 24);
      ctx.fillRect(x + 36, y + 36, 24, 24);
    }
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(12, 12);
  tex.anisotropy = 8;
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function createGravelTexture() {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 256;
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = '#7c5d3f';
  ctx.fillRect(0, 0, 256, 256);
  const tones = ['#967451', '#5f452d', '#b08e68', '#4d3722'];
  for (let i = 0; i < 1600; i++) {
    ctx.fillStyle = tones[i % tones.length];
    ctx.fillRect((i * 47) % 256, (i * 89) % 256, 3 + (i % 3), 2 + (i % 3));
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(14, 24);
  tex.anisotropy = 8;
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function createOilTileTexture() {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 256;
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = '#1e2c3a';
  ctx.fillRect(0, 0, 256, 256);
  ctx.strokeStyle = 'rgba(148, 163, 184, 0.25)';
  ctx.lineWidth = 2;
  for (let i = 0; i <= 256; i += 64) {
    ctx.beginPath(); ctx.moveTo(i, 0); ctx.lineTo(i, 256); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(0, i); ctx.lineTo(256, i); ctx.stroke();
  }
  ctx.fillStyle = 'rgba(56, 189, 248, 0.09)';
  ctx.fillRect(10, 10, 110, 110);
  ctx.fillRect(138, 138, 110, 110);
  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(10, 10);
  tex.anisotropy = 8;
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function createSlickTrackTexture() {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 256;
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = '#12151c';
  ctx.fillRect(0, 0, 256, 256);
  ctx.fillStyle = 'rgba(255, 255, 255, 0.04)';
  for (let x = 24; x < 256; x += 64) {
    ctx.fillRect(x, 0, 18, 256);
  }
  ctx.strokeStyle = 'rgba(239, 68, 68, 0.35)';
  ctx.lineWidth = 3;
  ctx.strokeRect(4, 4, 248, 248);
  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(8, 14);
  tex.anisotropy = 8;
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function createZoneSignTexture(muStr, title, accentHex) {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 128;
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = '#090f1d';
  ctx.fillRect(0, 0, 512, 128);
  ctx.strokeStyle = accentHex;
  ctx.lineWidth = 8;
  ctx.strokeRect(6, 6, 500, 116);
  ctx.fillStyle = accentHex;
  ctx.font = '800 38px "SF Mono", Menlo, monospace';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(muStr, 256, 44);
  ctx.fillStyle = '#f8fafc';
  ctx.font = '700 24px -apple-system, sans-serif';
  ctx.fillText(title, 256, 92);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function createHazardStripeTexture() {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 64;
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = '#f59e0b';
  ctx.fillRect(0, 0, 256, 64);
  ctx.fillStyle = '#1e293b';
  for (let x = -64; x < 320; x += 48) {
    ctx.beginPath();
    ctx.moveTo(x, 0); ctx.lineTo(x + 22, 0); ctx.lineTo(x + 4, 64); ctx.lineTo(x - 18, 64);
    ctx.closePath();
    ctx.fill();
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.ClampToEdgeWrapping;
  tex.repeat.set(42, 1);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function createLoopDeckTexture(accentHex) {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 512;
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = '#151922';
  ctx.fillRect(0, 0, 256, 512);
  ctx.fillStyle = accentHex;
  ctx.fillRect(0, 0, 18, 512);
  ctx.fillRect(238, 0, 18, 512);
  ctx.fillStyle = 'rgba(255,255,255,0.28)';
  for (let y = 32; y < 512; y += 64) {
    ctx.beginPath();
    ctx.moveTo(128, y - 20); ctx.lineTo(176, y + 12); ctx.lineTo(154, y + 12);
    ctx.lineTo(128, y - 6); ctx.lineTo(102, y + 12); ctx.lineTo(80, y + 12);
    ctx.closePath();
    ctx.fill();
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.ClampToEdgeWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(1, 14);
  tex.anisotropy = 8;
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export class TestFacility {
  constructor(scene) {
    this.scene = scene;
    this.staticBlocks = [];
    this.cones = [];

    // === 1. CENTRAL STUNT & TWIN-LOOP EXPRESSWAY (x = 0 -> +14.5 -> +29.5, locked at μ = 1.50) ===
    this.loops = [
      {
        name: 'MEGA LOOP #1 (μ=1.50)',
        entryX: 0.0,
        shiftX: 14.5,    // Clean 2.1m gap between entry [-6.2,+6.2] and exit [+8.3,+20.7] — zero lane overlap!
        centerZ: -40.0,
        radius: 18.0,    // 36m tall clothoid-entry vertical loop
        halfW: 6.2,
        clothoidLen: 18.0,
        mu: 1.50,
        crr: 0.010,
        accent: '#38bdf8',
      },
      {
        name: 'HYPER LOOP #2 (μ=1.50)',
        entryX: 14.5,    // Aligned straight with Loop #1's exit
        shiftX: 15.0,    // Exits cleanly at x = +29.5
        centerZ: -260.0,
        radius: 21.5,    // 43m tall hyper vertical loop
        halfW: 6.4,
        clothoidLen: 20.0,
        mu: 1.50,
        crr: 0.010,
        accent: '#f59e0b',
      },
    ];

    // === 2. EAST JUMP & SUSPENSION EXPRESSWAY (x = +155, Polymer Ramps μ = 5.00) ===
    this.smallRamp = {
      cx: 155, zStart: 120, zTopStart: 102, zTopEnd: 98, zEnd: 82, halfW: 6.5, height: 2.3,
    };
    this.megaJumpLaunch = {
      cx: 155, zStart: 18, zPeak: -12, halfW: 7.0, height: 5.8, dir: -1,
    };
    this.megaJumpLanding = {
      cx: 155, zStart: -62, zPeak: -34, halfW: 8.2, height: 4.8, dir: 1,
    };
    this.rampJump = {
      cx: 155, zStart: -105, zTopStart: -128, zTopEnd: -146, zEnd: -170, halfW: 7.5, height: 3.6,
    };
    this.washboard = {
      cx: 155, zMin: -305, zMax: -200, halfW: 7.2, wavelength: 10.5, amplitude: 0.25,
    };

    // === 3. WEST 18° HIGH-TRACTION POLYMER BANKED BOWL (μ = 5.00) ===
    this.bankedBowl = {
      cx: -215,
      cz: -85,
      rInner: 42,
      rOuter: 76,
      bankSlope: Math.tan(THREE.MathUtils.degToRad(18.0)),
      mu: 5.00,
    };

    // === 4. DETERMINISTIC 8-SURFACE FRICTION SPECTRUM ZONES (μ = 0.01 to μ = 10.00, ZERO OVERLAP!) ===
    this.frictionPads = [
      {
        id: 'super_grip',
        name: 'SUPER-GRIP ZONE',
        mu: 10.00,
        crr: 0.014,
        cx: 92,
        cz: 195,
        hx: 46,
        hz: 44,
        color: '#fbbf24',
        accent: '#fbbf24',
        kind: 'super',
      },
      {
        id: 'public_asphalt',
        name: 'PUBLIC ASPHALT',
        mu: 1.00,
        crr: 0.016,
        cx: 92,
        cz: 298,
        hx: 46,
        hz: 44,
        color: '#475569',
        accent: '#cbd5e1',
        kind: 'asphalt',
      },
      {
        id: 'wet_oil',
        name: 'WET OIL SKIDPAD',
        mu: 0.15,
        crr: 0.014,
        cx: 228,
        cz: 195,
        hx: 54,
        hz: 44,
        color: '#1e2c3a',
        accent: '#38bdf8',
        kind: 'oil',
      },
      {
        id: 'cryo_ice',
        name: 'CRYO BLACK ICE',
        mu: 0.01,
        crr: 0.006,
        cx: 228,
        cz: 298,
        hx: 54,
        hz: 44,
        color: '#bae6fd',
        accent: '#7dd3fc',
        kind: 'ice',
      },
      {
        id: 'gravel_rally',
        name: 'GRAVEL RALLY',
        mu: 0.45,
        crr: 0.044,
        cx: 352,
        cz: 246,
        hx: 52,
        hz: 96,
        color: '#7c5d3f',
        accent: '#d97706',
        kind: 'gravel',
      },
      {
        id: 'racing_slick',
        name: 'RACING SLICK TRACK',
        mu: 2.50,
        crr: 0.013,
        cx: -92,
        cz: 215,
        hx: 50,
        hz: 68,
        color: '#12151c',
        accent: '#ef4444',
        kind: 'slick',
      },
      {
        id: 'polymer_grid',
        name: 'POLYMER GRIP PAD',
        mu: 5.00,
        crr: 0.014,
        cx: -92,
        cz: 342,
        hx: 50,
        hz: 44,
        color: '#172d5c',
        accent: '#38bdf8',
        kind: 'polymer',
      },
    ];

    // Legacy aliases for radar map clarity
    this.wetPad = { cx: 228, cz: 195, radius: 44 };
    this.superGripPad = { cx: 92, cz: 195, hx: 46, hz: 44 };

    this._buildVisuals();
  }

  _evalWedgeRamp(x, z, r) {
    if (Math.abs(x - r.cx) > r.halfW) return 0.0;
    if (r.dir === -1) {
      if (z > r.zStart || z < r.zPeak) return 0.0;
      const t = (r.zStart - z) / (r.zStart - r.zPeak);
      return r.height * (0.72 * t + 0.28 * t * t);
    } else {
      if (z < r.zStart || z > r.zPeak) return 0.0;
      const t = (z - r.zStart) / (r.zPeak - r.zStart);
      return r.height * (0.72 * t + 0.28 * t * t);
    }
  }

  _evalTabletopRamp(x, z, r) {
    if (Math.abs(x - r.cx) > r.halfW) return 0.0;
    if (z <= r.zStart && z >= r.zTopStart) return r.height * ((r.zStart - z) / (r.zStart - r.zTopStart));
    if (z < r.zTopStart && z >= r.zTopEnd) return r.height;
    if (z < r.zTopEnd && z >= r.zEnd) return r.height * ((z - r.zEnd) / (r.zTopEnd - r.zEnd));
    return 0.0;
  }

  _heightOnly(x, z) {
    let y = 0.0;
    y = Math.max(y, this._evalWedgeRamp(x, z, this.megaJumpLaunch));
    y = Math.max(y, this._evalWedgeRamp(x, z, this.megaJumpLanding));
    y = Math.max(y, this._evalTabletopRamp(x, z, this.rampJump));
    y = Math.max(y, this._evalTabletopRamp(x, z, this.smallRamp));

    // Smooth cubic clothoid lead-in transition apron right before each loop's θ=0 base
    for (const lp of this.loops) {
      const len = lp.clothoidLen || 18.0;
      const zLeadStart = lp.centerZ + len;
      if (Math.abs(x - lp.entryX) <= lp.halfW && z <= zLeadStart && z >= lp.centerZ) {
        const s = (zLeadStart - z) / len;
        y = Math.max(y, 0.14 * s * s * s);
      }
    }

    const wb = this.washboard;
    if (Math.abs(x - wb.cx) <= wb.halfW && z >= wb.zMin && z <= wb.zMax) {
      const latFrac = Math.min(1, (wb.halfW - Math.abs(x - wb.cx)) / 0.8);
      const endFrac = Math.min(1, Math.min(z - wb.zMin, wb.zMax - z) / 2.5);
      const phase = ((z - wb.zMin) / wb.wavelength) * Math.PI * 2;
      y = Math.max(y, wb.amplitude * 0.5 * (1 - Math.cos(phase)) * latFrac * endFrac);
    }

    const bb = this.bankedBowl;
    const dxB = x - bb.cx;
    const dzB = z - bb.cz;
    const r = Math.hypot(dxB, dzB);
    if (r > bb.rInner && r < bb.rOuter + 10.0) {
      let bankY =
        r <= bb.rOuter
          ? (r - bb.rInner) * bb.bankSlope * (0.5 + 0.5 * Math.min(1, (r - bb.rInner) / 6.0))
          : (bb.rOuter - bb.rInner) * bb.bankSlope * Math.max(0, 1 - (r - bb.rOuter) / 10.0);
      // Smooth ground-level North & South Highway Entry/Exit Portals along x = bb.cx (-215) so users drive right in!
      const absDx = Math.abs(dxB);
      if (absDx < 18.0) {
        const portalBlend = absDx <= 10.0 ? 0.0 : 0.5 - 0.5 * Math.cos(((absDx - 10.0) / 8.0) * Math.PI);
        bankY *= portalBlend;
      }
      y = Math.max(y, bankY);
    }
    return y;
  }

  /**
   * 100% Deterministic Ground Surface Friction & Normal Sampler (ZERO randomness!):
   * Reads only the explicit μ_surface tagged on the physical collider beneath (x, z).
   */
  sampleSurface(x, z) {
    const h = this._heightOnly(x, z);
    const eps = 0.08;
    const dhdx = (this._heightOnly(x + eps, z) - this._heightOnly(x - eps, z)) / (2 * eps);
    const dhdz = (this._heightOnly(x, z + eps) - this._heightOnly(x, z - eps)) / (2 * eps);
    const normal = new THREE.Vector3(-dhdx, 1.0, -dhdz).normalize();

    // 1. Check explicit non-overlapping Friction Spectrum Pads (0.01, 0.15, 0.45, 1.00, 2.50, 5.00, 10.00)
    for (const p of this.frictionPads) {
      if (Math.abs(x - p.cx) <= p.hx && Math.abs(z - p.cz) <= p.hz) {
        return { height: h, normal, mu: p.mu, crr: p.crr, zone: p.name };
      }
    }

    // 2. Check West 18° High-Traction Polymer Banked Bowl (μ = 5.00)
    const rb = Math.hypot(x - this.bankedBowl.cx, z - this.bankedBowl.cz);
    if (rb >= this.bankedBowl.rInner && rb <= this.bankedBowl.rOuter + 6.0) {
      return { height: h, normal, mu: 5.00, crr: 0.014, zone: 'POLYMER BANKED BOWL' };
    }

    // 3. Check East Polymer Jump Ramps (μ = 5.00 on ramps; μ = 1.50 on flat Jump Expressway)
    if (Math.abs(x - 155) <= 10 && z <= 585 && z >= -585) {
      if (h > 0.12) {
        return { height: h, normal, mu: 5.00, crr: 0.014, zone: 'POLYMER STUNT RAMP' };
      }
      return { height: h, normal, mu: 1.50, crr: 0.012, zone: 'JUMP EXPRESSWAY' };
    }

    // 4. Check West Technical S-Curve Racing Slick Corridor (μ = 2.50)
    if (x >= -140 && x <= -45 && z >= -530 && z <= 145) {
      return { height: h, normal, mu: 2.50, crr: 0.013, zone: 'RACING SLICK S-CURVES' };
    }

    // 5. Check All Main Highways (Central Stunt, West Highway, South Connector, Perimeter Ring) -> LOCKED μ = 1.50!
    const onCentral =
      (Math.abs(x) <= 10 && z >= -45 && z <= 585) ||
      (Math.abs(x - 14.5) <= 10 && z >= -265 && z <= -35) ||
      (Math.abs(x - 29.5) <= 10 && z >= -590 && z <= -255);
    const onWestHwy = Math.abs(x + 215) <= 10 && z >= -590 && z <= 590;
    const onSouthConn = Math.abs(z - 420) <= 10 && Math.abs(x) <= 605;
    const onRing =
      (Math.abs(Math.abs(x) - 605) <= 12 && Math.abs(z) <= 615) ||
      (Math.abs(Math.abs(z) - 595) <= 12 && Math.abs(x) <= 615);

    if (onCentral) return { height: h, normal, mu: 1.50, crr: 0.012, zone: 'HIGH-GRIP HIGHWAY' };
    if (onWestHwy || onSouthConn || onRing) {
      return { height: h, normal, mu: 1.50, crr: 0.012, zone: 'PERFORMANCE HIGHWAY' };
    }

    // 6. Open Proving Ground Apron -> Standard Public Asphalt (μ = 1.00)
    return { height: h, normal, mu: 1.00, crr: 0.016, zone: 'PUBLIC ASPHALT' };
  }

  _evalLoopPoint(lp, px, py, pz) {
    const cy = lp.radius;
    const cz = lp.centerZ;
    const dy = py - cy;
    const dz = pz - cz;
    const radial = Math.hypot(dy, dz);

    let theta = Math.atan2(-dz, -dy);
    if (theta < 0) theta += Math.PI * 2;

    const candidates = [theta];
    if (theta < 0.7) candidates.push(theta + Math.PI * 2);
    if (theta > Math.PI * 2 - 0.7) candidates.push(theta - Math.PI * 2);

    let bestMatch = null;
    for (const th of candidates) {
      if (th < -0.22 || th > Math.PI * 2 + 0.22) continue;
      const frac = THREE.MathUtils.clamp(th / (Math.PI * 2), 0, 1);
      const trackX = lp.entryX + lp.shiftX * frac;
      const dx = px - trackX;
      if (Math.abs(dx) <= lp.halfW + 0.3) {
        if (!bestMatch || Math.abs(dx) < Math.abs(bestMatch.dx)) {
          bestMatch = { th, frac, trackX, dx, radial, dy, dz, cy, cz };
        }
      }
    }
    return bestMatch;
  }

  sampleWheelContact(worldMount, chassisUp, chassisDown, maxRay, restLen) {
    let best = null;

    // 1. Check Solid 360° Vertical Loop-de-Loops (locked μ = 1.50)
    for (const lp of this.loops) {
      const m = this._evalLoopPoint(lp, worldMount.x, worldMount.y, worldMount.z);
      if (!m) continue;
      if (m.radial < lp.radius - 3.6 || m.radial > lp.radius + 2.4) continue;

      const invR = 1 / Math.max(m.radial, 0.01);
      const normal = new THREE.Vector3(0, -m.dy * invR, -m.dz * invR).normalize();
      const align = chassisUp.dot(normal);
      if (align < 0.25) continue;

      const dist = (lp.radius - m.radial) / Math.max(align, 0.35);
      if (dist <= maxRay && dist >= -1.4) {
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

    // 2. Check Ground / Ramps / Banked Bowl / Washboard / Friction Spectrum Pads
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

    return best || { hit: false, dist: maxRay + 1, mu: 1.50, crr: 0.015, zone: 'AIRBORNE', isLoop: false };
  }

  resolveLoopSolidContainment(position, velocity, angularVelocity, quaternion) {
    const chassisUp = new THREE.Vector3(0, 1, 0).applyQuaternion(quaternion).normalize();
    let hitWall = false;

    for (const lp of this.loops) {
      const m = this._evalLoopPoint(lp, position.x, position.y, position.z);
      if (!m) continue;

      const invR = 1 / Math.max(m.radial, 0.01);
      const inwardN = new THREE.Vector3(0, -m.dy * invR, -m.dz * invR).normalize();

      if (m.th > 0.02 && m.th < Math.PI * 2 - 0.02) {
        const maxInsideR = lp.radius - 0.48;
        if (m.radial > maxInsideR && m.radial < lp.radius + 1.4 && chassisUp.dot(inwardN) > -0.1) {
          const pen = m.radial - maxInsideR;
          position.addScaledVector(inwardN, pen);
          const vOut = -velocity.dot(inwardN);
          if (vOut > 0) {
            velocity.addScaledVector(inwardN, vOut);
          }

          const speedMag = velocity.length();
          if (speedMag > 16) {
            const targetPitchRate = speedMag / lp.radius;
            angularVelocity.x = THREE.MathUtils.lerp(angularVelocity.x, targetPitchRate, 0.22);
            angularVelocity.z *= 0.88;
          }
        }

        // Solid lateral guardrails on elevated loop deck (smooth helical rail tangent glide)
        if (position.y > 0.8) {
          const maxDx = lp.halfW - 1.15;
          if (Math.abs(m.dx) > maxDx) {
            const sign = Math.sign(m.dx);
            position.x = m.trackX + sign * maxDx;
            const railVx = (lp.shiftX / (Math.PI * 2 * lp.radius)) * velocity.length();
            if (sign < 0 && velocity.x < railVx) {
              velocity.x = railVx;
            } else if (sign > 0 && velocity.x > railVx) {
              velocity.x = railVx;
            }
          }
        }
      }

      // Case B: Solid EXTERIOR shell collision
      if (position.y > 1.8 && m.th > 0.35 && m.th < Math.PI * 2 - 0.35 && m.radial > lp.radius + 0.5 && m.radial < lp.radius + 2.0 && chassisUp.dot(inwardN) <= -0.1) {
        const outwardN = inwardN.clone().negate();
        const push = (lp.radius + 2.0) - m.radial;
        position.addScaledVector(outwardN, push);
        const vn = velocity.dot(outwardN);
        if (vn < 0) {
          velocity.addScaledVector(outwardN, -1.22 * vn);
          angularVelocity.multiplyScalar(0.75);
          hitWall = true;
        }
      }
    }

    return hitWall;
  }

  _buildVisuals() {
    // 1. Massive 1400m × 1400m Base Proving Ground Pad (Standard Public Asphalt μ = 1.00)
    const floor = new THREE.Mesh(
      new THREE.PlaneGeometry(FACILITY_HALF_SIZE * 2 + 40, FACILITY_HALF_SIZE * 2 + 40),
      new THREE.MeshStandardMaterial({ map: createAsphaltPadTexture(), roughness: 0.88, metalness: 0.06 })
    );
    floor.rotation.x = -Math.PI / 2;
    this.scene.add(floor);

    // 2. Non-Overlapping Organized Highways (Zero Z-Fighting!)
    this._buildOrganizedRoadways();

    // 3. Dedicated 8-Surface Deterministic Friction Spectrum Park (μ = 0.01 to μ = 10.00)
    this._buildFrictionZones();

    // 4. Solid 360° Clothoid Vertical Loop-de-Loops
    for (const lp of this.loops) {
      this._buildLoopVisual(lp);
    }

    // 5. East Jump & Suspension Expressway (Cobalt-Blue Polymer Ramps μ = 5.00)
    const polymerTex = createPolymerGridTexture();
    this._buildHeightPatch(
      this.smallRamp.cx - this.smallRamp.halfW, this.smallRamp.cx + this.smallRamp.halfW,
      this.smallRamp.zEnd, this.smallRamp.zStart, 12, 32, '#1d4ed8', '#38bdf8', polymerTex
    );
    this._buildHeightPatch(
      this.megaJumpLaunch.cx - this.megaJumpLaunch.halfW, this.megaJumpLaunch.cx + this.megaJumpLaunch.halfW,
      this.megaJumpLaunch.zPeak, this.megaJumpLaunch.zStart, 14, 34, '#1d4ed8', '#38bdf8', polymerTex
    );
    this._buildHeightPatch(
      this.megaJumpLanding.cx - this.megaJumpLanding.halfW, this.megaJumpLanding.cx + this.megaJumpLanding.halfW,
      this.megaJumpLanding.zStart, this.megaJumpLanding.zPeak, 14, 34, '#1e40af', '#34d399', polymerTex
    );
    this._buildHeightPatch(
      this.rampJump.cx - this.rampJump.halfW, this.rampJump.cx + this.rampJump.halfW,
      this.rampJump.zEnd, this.rampJump.zStart, 14, 48, '#1d4ed8', '#f59e0b', polymerTex
    );
    this._buildHeightPatch(
      this.washboard.cx - this.washboard.halfW, this.washboard.cx + this.washboard.halfW,
      this.washboard.zMin, this.washboard.zMax, 16, 104, '#1e3a8a', '#f97316', polymerTex
    );

    // 6. West 18° High-Traction Polymer Banked Bowl (μ = 5.00)
    this._buildBankedBowlMesh(polymerTex);

    // 7. Perimeter Barriers, Hangars, Floodlights & Cones
    this._buildPerimeterAndStructures();
    this._buildTestCones();
  }

  _addStraightRoad(x, z, width, length, rotY = 0, layerY = 0.032, polyOffset = -2) {
    const tex = createHighwayRoadTexture();
    tex.repeat.set(1, Math.max(1, Math.round(length / 18)));
    const mesh = new THREE.Mesh(
      new THREE.PlaneGeometry(width, length),
      new THREE.MeshStandardMaterial({
        map: tex,
        roughness: 0.82,
        metalness: 0.08,
        polygonOffset: true,
        polygonOffsetFactor: polyOffset,
        polygonOffsetUnits: polyOffset,
      })
    );
    mesh.rotation.x = -Math.PI / 2;
    mesh.rotation.z = rotY;
    mesh.position.set(x, layerY, z);
    this.scene.add(mesh);
  }

  _buildOrganizedRoadways() {
    // Strictly separated Y layers (N-S roads at y=0.036 / offset -2; E-W connectors at y=0.024 / offset -1)
    // AND removed the glitchy z=210 boulevard that used to overlap the friction pads!

    // A) Central 1.1 km High-Grip Stunt & Twin-Loop Expressway (μ = 1.50)
    this._addStraightRoad(0, 265, 18, 610, 0, 0.036, -2);        // South Runway into Loop #1 (z = +570 -> -40)
    this._addStraightRoad(14.5, -150, 18, 220, 0, 0.036, -2);    // Connector Loop #1 exit -> Loop #2 entry
    this._addStraightRoad(29.5, -425, 18, 330, 0, 0.036, -2);    // North Straight out of Loop #2 to North Ring

    // B) East 1.15 km Jump & Suspension Expressway (x = +155, cleanly between Super-Grip [46..138] and Wet/Ice [174..282]!)
    this._addStraightRoad(155, 0, 18, 1170, 0, 0.036, -2);

    // C) West Handling & Polymer Banked-Bowl Highway (x = -215)
    this._addStraightRoad(-215, 290, 18, 590, 0, 0.036, -2);
    this._addStraightRoad(-215, -390, 18, 410, 0, 0.036, -2);

    // D) Cross-Connector Highways (ALL placed well clear of every friction test pad — ZERO Z-fighting!)
    this._addStraightRoad(0, 420, 18, 1190, Math.PI / 2, 0.024, -1);   // South Proving Connector (z = +420, south of all pads!)
    this._addStraightRoad(0, -595, 20, 1230, Math.PI / 2, 0.024, -1);  // North Ring Highway (z = -595)
    this._addStraightRoad(0, 595, 20, 1230, Math.PI / 2, 0.024, -1);   // South Ring Highway (z = +595)

    // E) Outer East & West Ring Highway legs (~4.8 km perimeter loop, y=0.036)
    this._addStraightRoad(605, 0, 20, 1170, 0, 0.036, -2);
    this._addStraightRoad(-605, 0, 20, 1170, 0, 0.036, -2);

    // F) West Technical Hairpin & S-Curve Racing Slick Road (μ = 2.50, starts north of Slick Pad at z=140 -> z=-520)
    const pts = [
      new THREE.Vector3(-88, 0.032, 138),
      new THREE.Vector3(-72, 0.032, 72),
      new THREE.Vector3(-124, 0.032, 18),
      new THREE.Vector3(-88, 0.032, -55),
      new THREE.Vector3(-124, 0.032, -155),
      new THREE.Vector3(-74, 0.032, -265),
      new THREE.Vector3(-98, 0.032, -395),
      new THREE.Vector3(-68, 0.032, -520),
    ];
    const curve = new THREE.CatmullRomCurve3(pts, false);
    const N = 150;
    const roadW = 14.0;
    const positions = [];
    const indices = [];
    const chevronMat = new THREE.MeshBasicMaterial({ color: '#f59e0b' });
    const postMat = new THREE.MeshStandardMaterial({ color: '#334155', roughness: 0.5, metalness: 0.7 });
    const curbRed = new THREE.MeshBasicMaterial({ color: '#ef4444' });
    const curbWhite = new THREE.MeshBasicMaterial({ color: '#f8fafc' });

    for (let i = 0; i <= N; i++) {
      const u = i / N;
      const p = curve.getPointAt(u);
      const t = curve.getTangentAt(u).normalize();
      const r = new THREE.Vector3().crossVectors(t, new THREE.Vector3(0, 1, 0)).normalize();
      const l = p.clone().addScaledVector(r, -roadW * 0.5);
      const rr = p.clone().addScaledVector(r, roadW * 0.5);
      positions.push(l.x, 0.032, l.z, rr.x, 0.032, rr.z);
      if (i < N) {
        const b = i * 2;
        indices.push(b, b + 1, b + 2, b + 1, b + 3, b + 2);
      }

      if (i > 4 && i < N - 4 && i % 3 === 0) {
        const tNext = curve.getTangentAt(Math.min(1, u + 0.03)).normalize();
        const turnCross = t.x * tNext.z - t.z * tNext.x;
        if (Math.abs(turnCross) > 0.04) {
          const insideSide = turnCross > 0 ? 1 : -1;
          const curb = new THREE.Mesh(
            new THREE.BoxGeometry(0.95, 0.14, 3.8),
            (i / 3) % 2 === 0 ? curbRed : curbWhite
          );
          curb.position.copy(p).addScaledVector(r, insideSide * (roadW * 0.5 + 0.45));
          curb.position.y = 0.07;
          curb.lookAt(curb.position.clone().add(t));
          this.scene.add(curb);

          if (i % 9 === 0) {
            const signPos = p.clone().addScaledVector(r, -insideSide * (roadW * 0.5 + 2.2));
            const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.08, 2.2, 6), postMat);
            pole.position.set(signPos.x, 1.1, signPos.z);
            const board = new THREE.Mesh(new THREE.BoxGeometry(1.5, 1.0, 0.12), chevronMat);
            board.position.set(signPos.x, 2.0, signPos.z);
            board.lookAt(p.x, 2.0, p.z);
            this.scene.add(pole, board);
          }
        }
      }
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    geo.setIndex(indices);
    geo.computeVertexNormals();
    this.scene.add(
      new THREE.Mesh(
        geo,
        new THREE.MeshStandardMaterial({
          color: '#12151c',
          roughness: 0.82,
          polygonOffset: true,
          polygonOffsetFactor: -2,
          polygonOffsetUnits: -2,
        })
      )
    );
    this.scene.add(
      new THREE.Line(
        new THREE.BufferGeometry().setFromPoints(curve.getPoints(160).map((p) => new THREE.Vector3(p.x, 0.055, p.z))),
        new THREE.LineBasicMaterial({ color: '#ef4444' })
      )
    );
  }

  _buildZoneGantry(x, z, muVal, title, accentHex) {
    const g = new THREE.Group();
    g.position.set(x, 0, z);
    const postMat = new THREE.MeshStandardMaterial({ color: '#334155', roughness: 0.45, metalness: 0.72 });
    for (const sx of [-7.5, 7.5]) {
      const p = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.22, 6.2, 8), postMat);
      p.position.set(sx, 3.1, 0);
      g.add(p);
    }
    const signTex = createZoneSignTexture(`μ = ${muVal.toFixed(2)}`, title, accentHex);
    const board = new THREE.Mesh(
      new THREE.BoxGeometry(15.2, 3.4, 0.25),
      new THREE.MeshBasicMaterial({ map: signTex })
    );
    board.position.set(0, 6.4, 0);
    g.add(board);
    this.scene.add(g);
  }

  _buildFrictionZones() {
    const texMap = {
      super: createSuperGripHexTexture(),
      polymer: createPolymerGridTexture(),
      gravel: createGravelTexture(),
      oil: createOilTileTexture(),
      slick: createSlickTrackTexture(),
    };

    for (const p of this.frictionPads) {
      const w = p.hx * 2;
      const d = p.hz * 2;
      let mat;
      if (p.kind === 'ice') {
        mat = new THREE.MeshStandardMaterial({
          color: '#cffafe',
          emissive: '#0ea5e9',
          emissiveIntensity: 0.14,
          roughness: 0.05,
          metalness: 0.35,
          polygonOffset: true,
          polygonOffsetFactor: -3,
          polygonOffsetUnits: -3,
        });
      } else if (p.kind === 'asphalt') {
        mat = new THREE.MeshStandardMaterial({
          color: '#475569',
          roughness: 0.88,
          metalness: 0.06,
          polygonOffset: true,
          polygonOffsetFactor: -3,
          polygonOffsetUnits: -3,
        });
      } else {
        mat = new THREE.MeshStandardMaterial({
          map: texMap[p.kind],
          roughness: p.kind === 'oil' ? 0.10 : p.kind === 'gravel' ? 0.96 : 0.48,
          metalness: p.kind === 'oil' ? 0.65 : p.kind === 'super' ? 0.42 : 0.18,
          polygonOffset: true,
          polygonOffsetFactor: -3,
          polygonOffsetUnits: -3,
        });
      }

      // Solid raised surface slab (y = 0.045, zero Z-fighting against base floor y = 0!)
      const padMesh = new THREE.Mesh(new THREE.PlaneGeometry(w, d), mat);
      padMesh.rotation.x = -Math.PI / 2;
      padMesh.position.set(p.cx, 0.045, p.cz);
      this.scene.add(padMesh);

      // Crisp Glowing Perimeter Frame around each test pad
      const borderMat = new THREE.MeshBasicMaterial({ color: p.accent });
      const borderH = 0.08;
      const bN = new THREE.Mesh(new THREE.BoxGeometry(w, borderH, 0.55), borderMat);
      bN.position.set(p.cx, 0.06, p.cz - p.hz);
      const bS = new THREE.Mesh(new THREE.BoxGeometry(w, borderH, 0.55), borderMat);
      bS.position.set(p.cx, 0.06, p.cz + p.hz);
      const bW = new THREE.Mesh(new THREE.BoxGeometry(0.55, borderH, d), borderMat);
      bW.position.set(p.cx - p.hx, 0.06, p.cz);
      const bE = new THREE.Mesh(new THREE.BoxGeometry(0.55, borderH, d), borderMat);
      bE.position.set(p.cx + p.hx, 0.06, p.cz);
      this.scene.add(bN, bS, bW, bE);

      // Overhead high-contrast μ gantry sign at the north edge of each pad
      this._buildZoneGantry(p.cx, p.cz - p.hz + 2.0, p.mu, p.name, p.accent);
    }
  }

  _buildLoopVisual(lp) {
    const segs = 108;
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

      leftRailPts.push(new THREE.Vector3(cx - lp.halfW, y + ny * 0.45, z + nz * 0.45));
      rightRailPts.push(new THREE.Vector3(cx + lp.halfW, y + ny * 0.45, z + nz * 0.45));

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

    this.scene.add(
      new THREE.Mesh(
        geo,
        new THREE.MeshStandardMaterial({
          map: createLoopDeckTexture(lp.accent),
          roughness: 0.52,
          metalness: 0.28,
          side: THREE.DoubleSide,
        })
      )
    );

    const railMat = new THREE.MeshStandardMaterial({ color: lp.accent, roughness: 0.35, metalness: 0.65 });
    this.scene.add(new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(leftRailPts), 96, 0.14, 6, false), railMat));
    this.scene.add(new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(rightRailPts), 96, 0.14, 6, false), railMat));

    const strutMat = new THREE.MeshStandardMaterial({ color: '#334155', roughness: 0.45, metalness: 0.72 });
    const glowMat = new THREE.MeshBasicMaterial({ color: lp.accent });
    const minLaneX = Math.min(lp.entryX, lp.entryX + lp.shiftX) - lp.halfW - 1.4;
    const maxLaneX = Math.max(lp.entryX, lp.entryX + lp.shiftX) + lp.halfW + 1.4;
    for (const frac of [0.24, 0.5, 0.76]) {
      const th = frac * Math.PI * 2;
      const y = cy - Math.cos(th) * lp.radius;
      const z = cz - Math.sin(th) * lp.radius;
      if (y > 2.5) {
        for (const px of [minLaneX, maxLaneX]) {
          const pillar = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.46, y, 8), strutMat);
          pillar.position.set(px, y * 0.5, z);
          this.scene.add(pillar);
        }
        const cross = new THREE.Mesh(new THREE.BoxGeometry(maxLaneX - minLaneX, 0.46, 0.46), strutMat);
        cross.position.set((minLaneX + maxLaneX) * 0.5, y + 0.4, z);
        this.scene.add(cross);
      }
    }

    const arch = new THREE.Group();
    arch.position.set(lp.entryX, 0, cz + 18);
    for (const sx of [-lp.halfW - 0.6, lp.halfW + 0.6]) {
      const post = new THREE.Mesh(new THREE.BoxGeometry(0.55, 5.4, 0.55), strutMat);
      post.position.set(sx, 2.7, 0);
      arch.add(post);
    }
    const bar = new THREE.Mesh(new THREE.BoxGeometry(lp.halfW * 2 + 2.0, 0.55, 0.55), glowMat);
    bar.position.set(0, 5.3, 0);
    arch.add(bar);
    this.scene.add(arch);
  }

  _buildHeightPatch(xMin, xMax, zMin, zMax, segX, segZ, bodyColor, stripeColor, mapTex = null) {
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
        const s = this.sampleSurface(x, z);
        positions.push(x, s.height + 0.048, z);
        normals.push(s.normal.x, s.normal.y, s.normal.z);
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
    this.scene.add(
      new THREE.Mesh(
        geo,
        new THREE.MeshStandardMaterial({
          color: mapTex ? '#ffffff' : bodyColor,
          map: mapTex || null,
          roughness: 0.55,
          metalness: 0.22,
          polygonOffset: true,
          polygonOffsetFactor: -4,
          polygonOffsetUnits: -4,
        })
      )
    );

    for (const edgeX of [xMin, xMax]) {
      const pts = [];
      for (let iz = 0; iz <= segZ; iz++) {
        const z = THREE.MathUtils.lerp(zMin, zMax, iz / segZ);
        pts.push(new THREE.Vector3(edgeX, this._heightOnly(edgeX, z) + 0.12, z));
      }
      this.scene.add(
        new THREE.Line(new THREE.BufferGeometry().setFromPoints(pts), new THREE.LineBasicMaterial({ color: stripeColor }))
      );
    }
  }

  _buildBankedBowlMesh(polymerTex) {
    const bb = this.bankedBowl;
    const radSegs = 24;
    const angSegs = 90;
    const positions = [];
    const normals = [];
    const uvs = [];
    const indices = [];
    for (let ir = 0; ir <= radSegs; ir++) {
      const u = ir / radSegs;
      const r = THREE.MathUtils.lerp(bb.rInner, bb.rOuter + 10.0, u);
      for (let ia = 0; ia <= angSegs; ia++) {
        const v = ia / angSegs;
        const a = v * Math.PI * 2;
        const x = bb.cx + Math.cos(a) * r;
        const z = bb.cz + Math.sin(a) * r;
        const s = this.sampleSurface(x, z);
        positions.push(x, s.height + 0.045, z);
        normals.push(s.normal.x, s.normal.y, s.normal.z);
        uvs.push(u * 2, v * 16);
      }
    }
    for (let ir = 0; ir < radSegs; ir++) {
      for (let ia = 0; ia < angSegs; ia++) {
        const a = ir * (angSegs + 1) + ia;
        const b = a + 1;
        const c = a + (angSegs + 1);
        const d = c + 1;
        indices.push(a, b, c, b, d, c);
      }
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    geo.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
    geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
    geo.setIndex(indices);
    this.scene.add(
      new THREE.Mesh(
        geo,
        new THREE.MeshStandardMaterial({
          map: polymerTex,
          roughness: 0.45,
          metalness: 0.25,
          side: THREE.DoubleSide,
          polygonOffset: true,
          polygonOffsetFactor: -3,
          polygonOffsetUnits: -3,
        })
      )
    );

    const rimPts = [];
    for (let ia = 0; ia <= angSegs; ia++) {
      const a = (ia / angSegs) * Math.PI * 2;
      const x = bb.cx + Math.cos(a) * bb.rOuter;
      const z = bb.cz + Math.sin(a) * bb.rOuter;
      rimPts.push(new THREE.Vector3(x, this._heightOnly(x, z) + 0.16, z));
    }
    this.scene.add(
      new THREE.Line(new THREE.BufferGeometry().setFromPoints(rimPts), new THREE.LineBasicMaterial({ color: '#38bdf8' }))
    );

    this._buildZoneGantry(bb.cx, bb.cz + bb.rOuter + 14, 5.00, 'POLYMER 18° BOWL', '#38bdf8');
  }

  _buildPerimeterAndStructures() {
    const wallMat = new THREE.MeshStandardMaterial({ color: '#334155', roughness: 0.72, metalness: 0.22 });
    const hazardMat = new THREE.MeshBasicMaterial({ map: createHazardStripeTexture() });
    const L = FACILITY_HALF_SIZE;
    const len = L * 2;

    const wallSpecs = [
      [0, -L, len, 2.6, 3.0],
      [0, L, len, 2.6, 3.0],
      [-L, 0, 3.0, 2.6, len],
      [L, 0, 3.0, 2.6, len],
    ];
    for (const [x, z, w, h, d] of wallSpecs) {
      const wall = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), wallMat);
      wall.position.set(x, h * 0.5, z);
      this.scene.add(wall);

      const stripe = new THREE.Mesh(
        new THREE.BoxGeometry(w > d ? w - 4 : w + 0.15, 0.6, d > w ? d - 4 : d + 0.15),
        hazardMat
      );
      stripe.position.set(x, h * 0.65, z);
      this.scene.add(stripe);
    }

    const hangarMat = new THREE.MeshStandardMaterial({ color: '#1e293b', roughness: 0.65, metalness: 0.35 });
    const roofMat = new THREE.MeshStandardMaterial({ color: '#0f172a', roughness: 0.5, metalness: 0.5 });
    const accentMat = new THREE.MeshBasicMaterial({ color: '#38bdf8' });

    const hangars = [
      { cx: -510, cz: -510, hx: 36, hz: 22, h: 16 },
      { cx: 510, cz: -510, hx: 36, hz: 22, h: 16 },
      { cx: -510, cz: 510, hx: 32, hz: 20, h: 14 },
      { cx: 510, cz: 510, hx: 32, hz: 20, h: 14 },
    ];
    for (const b of hangars) {
      const body = new THREE.Mesh(new THREE.BoxGeometry(b.hx * 2, b.h, b.hz * 2), hangarMat);
      body.position.set(b.cx, b.h * 0.5, b.cz);
      const roof = new THREE.Mesh(new THREE.BoxGeometry(b.hx * 2 + 2, 1.2, b.hz * 2 + 2), roofMat);
      roof.position.set(b.cx, b.h + 0.6, b.cz);
      const strip = new THREE.Mesh(new THREE.BoxGeometry(b.hx * 2 + 0.4, 0.55, b.hz * 2 + 0.4), accentMat);
      strip.position.set(b.cx, b.h - 1.4, b.cz);
      this.scene.add(body, roof, strip);
      this.staticBlocks.push(b);
    }

    const poleMat = new THREE.MeshStandardMaterial({ color: '#475569', roughness: 0.4, metalness: 0.7 });
    const lampMat = new THREE.MeshBasicMaterial({ color: '#e0f2fe' });
    const towers = [
      [-120, 260], [120, 260], [-120, -240], [120, -240],
      [-450, 0], [450, 0], [0, -520], [0, 520],
    ];
    for (const [tx, tz] of towers) {
      const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.48, 28, 8), poleMat);
      pole.position.set(tx, 14, tz);
      const head = new THREE.Mesh(new THREE.BoxGeometry(4.2, 1.0, 1.4), lampMat);
      head.position.set(tx, 28, tz);
      this.scene.add(pole, head);
    }
  }

  _buildTestCones() {
    const coneGeo = new THREE.ConeGeometry(0.30, 0.76, 10);
    const coneMat = new THREE.MeshStandardMaterial({ color: '#f97316', roughness: 0.45 });
    const baseGeo = new THREE.BoxGeometry(0.58, 0.08, 0.58);
    const baseMat = new THREE.MeshStandardMaterial({ color: '#1e293b', roughness: 0.8 });

    const coords = [];
    for (let i = 0; i < 6; i++) {
      coords.push([-12.0, 115 - i * 16]);
      coords.push([12.0, 115 - i * 16]);
    }
    for (let i = 0; i < 6; i++) {
      coords.push([145, 130 - i * 48]);
      coords.push([165, 130 - i * 48]);
    }

    for (const [x, z] of coords) {
      const g = new THREE.Group();
      const cone = new THREE.Mesh(coneGeo, coneMat);
      cone.position.y = 0.42;
      const base = new THREE.Mesh(baseGeo, baseMat);
      base.position.y = 0.04;
      g.add(cone, base);
      const y = this._heightOnly(x, z);
      g.position.set(x, y, z);
      this.scene.add(g);
      this.cones.push({
        mesh: g,
        home: new THREE.Vector3(x, y, z),
        vel: new THREE.Vector3(),
        knocked: false,
      });
    }
  }

  resetCones() {
    for (const c of this.cones) {
      c.mesh.position.copy(c.home);
      c.mesh.rotation.set(0, 0, 0);
      c.vel.set(0, 0, 0);
      c.knocked = false;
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
        c.vel.set((dx / dist) * push + carVel.x * 0.4, 3.2 + Math.random() * 1.8, (dz / dist) * push + carVel.z * 0.4);
        c.knocked = true;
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
      }
    }
  }
}
