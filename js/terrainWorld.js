import * as THREE from 'three';
import { stadiumHeightAt } from './circuits.js';
import { RollerCoaster } from './rollerCoaster.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

/**
 * Terrain & environment dressing for the Proving Grounds.
 *
 *  - Dusk sky dome (gradient, sun glow, stars) that follows the camera.
 *  - Grassy ground with colour variation instead of an endless asphalt sheet.
 *  - Rolling hills placed only in empty land (never on roads, tracks, arenas or pads),
 *    and a mountain range circling the whole facility.
 *  - Hills and mountains are SOLID: they feed the facility's height function, so every
 *    form drives, walks and lands on them.
 *  - "Highlands Hill Run": a new district with a hill cluster, crest sky-rings and boost pads.
 */

const MOUNTAIN_START = 3300;   // metres from the centre where the foothills begin
const MOUNTAIN_PEAK = 4700;    // radius of the main ridge line
const MOUNTAIN_END = 6000;     // ridge falls away again (keeps far test spots flat)

// Small deterministic RNG so the world is identical on every visit.
function mulberry32(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// Smooth value noise (for ground colour and ridge variation).
function hash2(x, y) {
  const s = Math.sin(x * 127.1 + y * 311.7) * 43758.5453;
  return s - Math.floor(s);
}
function noise2(x, y) {
  const xi = Math.floor(x), yi = Math.floor(y);
  const xf = x - xi, yf = y - yi;
  const u = xf * xf * (3 - 2 * xf), v = yf * yf * (3 - 2 * yf);
  const a = hash2(xi, yi), b = hash2(xi + 1, yi), c = hash2(xi, yi + 1), d = hash2(xi + 1, yi + 1);
  return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
}
function fbm(x, y) {
  return 0.55 * noise2(x, y) + 0.3 * noise2(x * 2.03, y * 2.03) + 0.15 * noise2(x * 4.1, y * 4.1);
}

/**
 * A huge flat square with a square hole in the middle (as 4 strips), so far-away ground planes are
 * not shaded underneath the terrain mesh as well (that hidden overdraw was a big per-pixel cost).
 */
export function ringPlaneGeometry(size, hole) {
  const H = size / 2, h = hole / 2;
  const rects = [[-H, -H, H, -h], [-H, h, H, H], [-H, -h, -h, h], [h, -h, H, h]];
  const pos = [], uv = [], nrm = [];
  for (const [x0, z0, x1, z1] of rects) {
    const quad = [[x0, z0], [x0, z1], [x1, z1], [x0, z0], [x1, z1], [x1, z0]];
    for (const [x, z] of quad) { pos.push(x, 0, z); nrm.push(0, 1, 0); uv.push((x + H) / size, 1 - (z + H) / size); }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nrm, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.computeBoundingSphere();
  return g;
}

export class TerrainWorld {
  constructor(facility, scene, spawns = {}) {
    this.extraHeights = []; // sites added later: { x, z, r, fn(localX, localZ) }
    this.spawns = spawns;
    this.facility = facility;
    this.scene = scene;
    this.hills = [];
    this.grid = new Map();
    this.cell = 400;
    this.highlandsSpawn = null;

    try {
      const blocked = this._collectBlockedAreas();
      this._placeHills(blocked);
      this._buildGround();
      this._buildMountains();
      this._buildSky();
      this._buildHighlandsFun();
      this._buildStuntStructures();
      this._buildTurbinesAndBalloons();
      this._buildCity();
      this._buildLake();
      if (this.coasterSite) {
        // Track spans roughly x 0..140, z -365..60 around its origin: centre it on the site.
        this.coaster = new RollerCoaster(this.scene, new THREE.Vector3(this.coasterSite.x - 70, 0, this.coasterSite.z + 150));
        this.coasterSpawn = this.coaster.spawn;
      }
      this._buildRanchFences();
    } catch (err) {
      console.warn('[Terrain] dressing failed, falling back to flat ground:', err);
      this.hills = [];
      this.grid.clear();
    }
  }

  // ---------- Height (physics) ----------

  /** Extra terrain height at (x, z). 0 wherever the original facility lives. */
  heightAt(x, z) {
    let y = 0;
    const cx = Math.floor(x / this.cell), cz = Math.floor(z / this.cell);
    const list = this.grid.get(`${cx},${cz}`);
    if (list) {
      for (const h of list) {
        const dx = x - h.x, dz = z - h.z;
        const d2 = dx * dx + dz * dz;
        if (d2 >= h.r2) continue;
        const k = Math.sqrt(d2) / h.r;
        y = Math.max(y, h.h * 0.5 * (1 + Math.cos(Math.PI * k)));
      }
    }
    y = Math.max(y, this._mountainHeight(x, z));
    if (this.bowl) y = Math.max(y, this._bowlHeight(x, z));
    if (this.megaRamp) y = Math.max(y, this._megaRampHeight(x, z));
    if (this.stadium) y = Math.max(y, stadiumHeightAt(this.stadium, x, z));
    if (this.cityRamps && Math.abs(x - this.city.x) < 80 && Math.abs(z - this.city.z) < 80) y = Math.max(y, this._cityRampHeight(x, z));
    if (this.city?.grid && Math.abs(x - this.city.x) < this.city.half && Math.abs(z - this.city.z) < this.city.half) y = Math.max(y, this._citySidewalkHeight(x, z));
    for (const e of this.extraHeights) if (Math.abs(x - e.x) < e.r && Math.abs(z - e.z) < e.r) y = Math.max(y, e.fn(x - e.x, z - e.z));
    return y;
  }

  // Skate-style stunt bowl: flat floor, curved walls that get steep, rim deck, gentle outside slope.
  _bowlHeight(x, z) {
    const b = this.bowl, r = Math.hypot(x - b.x, z - b.z);
    if (r >= b.outer) return 0;
    if (r <= b.floor) return 0;
    if (r <= b.wall) { const t = (r - b.floor) / (b.wall - b.floor); return b.H * (1 - Math.sqrt(Math.max(0, 1 - t * t * 0.96))); }
    if (r <= b.deck) return b.H * (1 - Math.sqrt(0.04));
    const t = (r - b.deck) / (b.outer - b.deck);
    return b.H * (1 - Math.sqrt(0.04)) * (1 - t * t * (3 - 2 * t));
  }

  // Mega ramp: long run-up wedge that ends in a sheer lip, a gap, then a landing slope.
  _megaRampHeight(x, z) {
    const m = this.megaRamp;
    const dx = x - m.x, dz = z - m.z;
    const u = dx * m.dir.x + dz * m.dir.y, v = Math.abs(dx * m.side.x + dz * m.side.y);
    if (v > m.halfW) return 0;
    if (u >= 0 && u <= m.runLen) { const t = u / m.runLen; return m.H * (1.45 * t * t - 0.45 * t * t * t); }
    const l0 = m.runLen + m.gap, l1 = l0 + m.landLen;
    if (u >= l0 && u <= l1) { const t = (u - l0) / m.landLen; return m.landH * (1 - t) * (1 - t) * (1 + 0.6 * t); }
    return 0;
  }

  _mountainHeight(x, z) {
    const r = Math.hypot(x, z);
    if (r <= MOUNTAIN_START || r >= MOUNTAIN_END) return 0;
    const ang = Math.atan2(z, x);
    // Ridge profile: smooth rise, rounded crest, smooth fall.
    let prof;
    if (r < MOUNTAIN_PEAK) {
      const t = (r - MOUNTAIN_START) / (MOUNTAIN_PEAK - MOUNTAIN_START);
      prof = t * t * (3 - 2 * t);
    } else {
      const t = (r - MOUNTAIN_PEAK) / (MOUNTAIN_END - MOUNTAIN_PEAK);
      prof = 1 - t * t * (3 - 2 * t);
    }
    // Peaks and saddles around the ring.
    const ridge = 0.45 + 0.55 * fbm(Math.cos(ang) * 6 + 10, Math.sin(ang) * 6 + 10);
    const peaks = 0.65 + 0.35 * Math.pow(Math.abs(Math.sin(ang * 7.0 + 1.3)), 0.7);
    return 520 * prof * ridge * peaks;
  }

  // ---------- Placement ----------

  _collectBlockedAreas() {
    // Every facility mesh (roads, tracks, arenas, ramps, pads, signs...) blocks hills.
    const boxes = [];
    const tmp = new THREE.Box3();
    this.scene.updateMatrixWorld(true);
    this.scene.traverse((o) => {
      if (!o.isMesh || !o.geometry) return;
      if (o.userData?.isFloor) return;
      tmp.setFromObject(o);
      if (tmp.isEmpty()) return;
      const sx = tmp.max.x - tmp.min.x, sz = tmp.max.z - tmp.min.z;
      if (sx > 20000 || sz > 20000) return; // the old endless floor
      boxes.push({ minX: tmp.min.x, maxX: tmp.max.x, minZ: tmp.min.z, maxZ: tmp.max.z });
    });
    // Keep every district spawn point clear.
    for (const s of Object.values(this.spawns)) {
      boxes.push({ minX: s.x - 90, maxX: s.x + 90, minZ: s.z - 90, maxZ: s.z + 90 });
    }
    return boxes;
  }

  _footprintFree(blocked, x, z, r, margin) {
    for (const b of blocked) {
      const nx = Math.max(b.minX, Math.min(x, b.maxX));
      const nz = Math.max(b.minZ, Math.min(z, b.maxZ));
      const dx = x - nx, dz = z - nz;
      if (dx * dx + dz * dz < (r + margin) * (r + margin)) return false;
    }
    return true;
  }

  _addHill(x, z, r, h) {
    const hill = { x, z, r, h, r2: r * r };
    this.hills.push(hill);
    const c = this.cell;
    for (let cx = Math.floor((x - r) / c); cx <= Math.floor((x + r) / c); cx++) {
      for (let cz = Math.floor((z - r) / c); cz <= Math.floor((z + r) / c); cz++) {
        const k = `${cx},${cz}`;
        if (!this.grid.has(k)) this.grid.set(k, []);
        this.grid.get(k).push(hill);
      }
    }
  }

  _placeHills(blocked) {
    const rnd = mulberry32(20261219);
    const margin = 45;

    // 1. Highlands Hill Run: find the most open spot near the facility and build a valley there.
    let best = null;
    for (let gx = -3000; gx <= 3000; gx += 100) {
      for (let gz = -3000; gz <= 3000; gz += 100) {
        const d = Math.hypot(gx, gz);
        if (d < 700 || d > 2900) continue;
        let free = 0;
        for (const rr of [300, 420, 540, 660]) {
          if (this._footprintFree(blocked, gx, gz, rr, 20)) free = rr; else break;
        }
        if (free >= 540 && (!best || free > best.free || (free === best.free && d < best.d))) best = { x: gx, z: gz, free, d };
      }
    }
    if (best) {
      // Valley runs from the spawn toward the facility centre-out direction.
      const dir = new THREE.Vector2(best.x, best.z).normalize();
      const side = new THREE.Vector2(-dir.y, dir.x);
      const spawn = new THREE.Vector2(best.x, best.z).addScaledVector(dir, -best.free * 0.55);
      this.highlandsSpawn = { x: spawn.x, z: spawn.y, yaw: Math.atan2(-dir.x, -dir.y), dir, side, center: best };
      // Rolling jump hills straight down the valley (gentle enough to drive, steep enough to fly).
      for (let i = 0; i < 5; i++) {
        const along = -best.free * 0.3 + i * (best.free * 0.26);
        const p = new THREE.Vector2(best.x, best.z).addScaledVector(dir, along);
        this._addHill(p.x, p.y, 70 + i * 6, 9 + i * 3.5);
      }
      // Bigger flanking hills on both sides make it a valley.
      for (let i = 0; i < 6; i++) {
        for (const s of [-1, 1]) {
          const along = -best.free * 0.45 + i * (best.free * 0.18);
          const p = new THREE.Vector2(best.x, best.z).addScaledVector(dir, along).addScaledVector(side, s * (170 + rnd() * 60));
          if (this._footprintFree(blocked, p.x, p.y, 120, 10)) this._addHill(p.x, p.y, 120 + rnd() * 60, 28 + rnd() * 30);
        }
      }
    }

    // 2. Stunt Bowl and Mega Ramp sites in other open land.
    const findSpot = (need, avoid) => {
      let best2 = null;
      for (let gx = -3000; gx <= 3000; gx += 100) for (let gz = -3000; gz <= 3000; gz += 100) {
        const d = Math.hypot(gx, gz);
        if (d < 500 || d > 2900) continue;
        if (avoid.some((a) => Math.hypot(gx - a.x, gz - a.z) < a.r + need + 80)) continue;
        if (!this._footprintFree(blocked, gx, gz, need, 25)) continue;
        if (!best2 || d < best2.d) best2 = { x: gx, z: gz, d };
      }
      return best2;
    };
    const avoid = best ? [{ x: best.x, z: best.z, r: best.free }] : [];
    const bs = findSpot(190, avoid);
    if (bs) {
      this.bowl = { x: bs.x, z: bs.z, floor: 55, wall: 100, deck: 114, outer: 175, H: 20 };
      avoid.push({ x: bs.x, z: bs.z, r: 190 });
      blocked.push({ minX: bs.x - 190, maxX: bs.x + 190, minZ: bs.z - 190, maxZ: bs.z + 190 });
    }
    const ms = findSpot(200, avoid);
    if (ms) {
      const dir = new THREE.Vector2(ms.x, ms.z).normalize();
      const total = 110 + 55 + 130;
      const start = new THREE.Vector2(ms.x, ms.z).addScaledVector(dir, -total / 2);
      this.megaRamp = { x: start.x, z: start.y, dir, side: new THREE.Vector2(-dir.y, dir.x), halfW: 11, runLen: 110, gap: 55, landLen: 130, H: 24, landH: 18 };
      blocked.push({ minX: ms.x - 200, maxX: ms.x + 200, minZ: ms.z - 200, maxZ: ms.z + 200 });
    }

    const cs = findSpot(410, avoid); // 8 x 8 blocks
    if (cs) {
      this.city = { x: cs.x, z: cs.z, half: 376 };
      avoid.push({ x: cs.x, z: cs.z, r: 410 });
      blocked.push({ minX: cs.x - 410, maxX: cs.x + 410, minZ: cs.z - 410, maxZ: cs.z + 410 });
    }
    const ls = findSpot(360, avoid);
    if (ls) {
      this.lake = { x: ls.x, z: ls.z, rx: 320, rz: 240, depth: 10, shore: 45 };
      avoid.push({ x: ls.x, z: ls.z, r: 360 });
      blocked.push({ minX: ls.x - 360, maxX: ls.x + 360, minZ: ls.z - 360, maxZ: ls.z + 360 });
    }
    const cos = findSpot(245, avoid);
    if (cos) {
      this.coasterSite = { x: cos.x, z: cos.z };
      avoid.push({ x: cos.x, z: cos.z, r: 245 });
      blocked.push({ minX: cos.x - 245, maxX: cos.x + 245, minZ: cos.z - 245, maxZ: cos.z + 245 });
    }
    const rs = findSpot(150, avoid);
    if (rs) {
      this.ranch = { x: rs.x, z: rs.z, half: 120 };
      blocked.push({ minX: rs.x - 150, maxX: rs.x + 150, minZ: rs.z - 150, maxZ: rs.z + 150 });
    }
    // Cyclone Bowl stadium oval and the Sky Spiral tower (see circuits.js).
    const st = findSpot(205, avoid);
    if (st) {
      this.stadium = { cx: st.x, cz: st.z, Ls: 80, inner: 52, outer: 72, H: 5, wallLane: 5, wallH: 11, bigWall: true, backSlope: 1.3 };
      avoid.push({ x: st.x, z: st.z, r: 205 });
      blocked.push({ minX: st.x - 205, maxX: st.x + 205, minZ: st.z - 205, maxZ: st.z + 205 });
    }
    const sp = findSpot(150, avoid); // tower + the roof-leap landing target to its west
    if (sp) {
      this.spiralSite = { x: sp.x, z: sp.z };
      avoid.push({ x: sp.x, z: sp.z, r: 150 });
      blocked.push({ minX: sp.x - 150, maxX: sp.x + 150, minZ: sp.z - 150, maxZ: sp.z + 150 });
    }

    // Crush yard and the car-football ground (crushYard.js, goalRush.js build on these).
    const cy = findSpot(195, avoid);
    if (cy) {
      this.crushSite = { x: cy.x, z: cy.z };
      avoid.push({ x: cy.x, z: cy.z, r: 195 });
      blocked.push({ minX: cy.x - 195, maxX: cy.x + 195, minZ: cy.z - 195, maxZ: cy.z + 195 });
    }
    const gr = findSpot(105, avoid);
    if (gr) {
      this.goalSite = { x: gr.x, z: gr.z };
      avoid.push({ x: gr.x, z: gr.z, r: 105 });
      blocked.push({ minX: gr.x - 105, maxX: gr.x + 105, minZ: gr.z - 105, maxZ: gr.z + 105 });
    }

    // 3. Scattered rolling hills across the rest of the open land.
    let tries = 0;
    while (this.hills.length < 70 && tries < 6000) {
      tries++;
      const ang = rnd() * Math.PI * 2;
      const dist = 600 + rnd() * 2600;
      const x = Math.cos(ang) * dist, z = Math.sin(ang) * dist;
      const r = 140 + rnd() * 220;
      const h = 12 + rnd() * (r * 0.22);
      if (Math.hypot(x, z) + r > MOUNTAIN_START + 200) continue;
      if (!this._footprintFree(blocked, x, z, r, margin)) continue;
      this._addHill(x, z, r, h);
    }
  }

  // ---------- Visuals ----------

  _groundColor(x, z, y, slope, out) {
    const n = fbm(x * 0.004, z * 0.004);
    const n2 = noise2(x * 0.03, z * 0.03);
    // grass palette
    const g1 = [0.16, 0.30, 0.13], g2 = [0.27, 0.40, 0.16], dry = [0.42, 0.40, 0.22], dirt = [0.36, 0.28, 0.18];
    const rock = [0.36, 0.35, 0.37], snow = [0.86, 0.89, 0.94];
    let c = [0, 1, 2].map((i) => g1[i] + (g2[i] - g1[i]) * n);
    const dryK = THREE.MathUtils.smoothstep(n2, 0.6, 0.85) * 0.6;
    c = c.map((v, i) => v + (dry[i] - v) * dryK);
    const steep = THREE.MathUtils.smoothstep(slope, 0.45, 0.85);
    c = c.map((v, i) => v + (dirt[i] - v) * steep * 0.6);
    const rockK = THREE.MathUtils.smoothstep(y, 90, 200) * 0.8 + THREE.MathUtils.smoothstep(slope, 0.8, 1.2) * 0.5;
    c = c.map((v, i) => v + (rock[i] - v) * Math.min(1, rockK));
    const snowK = THREE.MathUtils.smoothstep(y + n * 60, 300, 380);
    c = c.map((v, i) => v + (snow[i] - v) * snowK);
    out.setRGB(c[0], c[1], c[2], THREE.SRGBColorSpace);
    return out;
  }

  _buildTerrainMesh(size, seg, cx, cz, heightFn, yBias = 0) {
    const geo = new THREE.PlaneGeometry(size, size, seg, seg);
    geo.rotateX(-Math.PI / 2);
    const pos = geo.attributes.position;
    const colors = new Float32Array(pos.count * 3);
    const col = new THREE.Color();
    const e = size / seg;
    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i) + cx, z = pos.getZ(i) + cz;
      const y = heightFn(x, z);
      const sx = (heightFn(x + e, z) - heightFn(x - e, z)) / (2 * e);
      const sz = (heightFn(x, z + e) - heightFn(x, z - e)) / (2 * e);
      pos.setXYZ(i, x, y + yBias, z);
      this._groundColor(x, z, y, Math.hypot(sx, sz), col);
      colors[i * 3] = col.r; colors[i * 3 + 1] = col.g; colors[i * 3 + 2] = col.b;
    }
    geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    geo.computeVertexNormals();
    const mat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.95, metalness: 0.0, map: this._grassDetail() });
    const mesh = new THREE.Mesh(geo, mat);
    mesh.receiveShadow = true;
    mesh.userData.isFloor = true;
    return mesh;
  }

  _grassDetail() {
    if (this._detailTex) return this._detailTex;
    const c = document.createElement('canvas');
    c.width = c.height = 128;
    const ctx = c.getContext('2d');
    ctx.fillStyle = '#d9d9d9';
    ctx.fillRect(0, 0, 128, 128);
    const rnd = mulberry32(7);
    for (let i = 0; i < 1800; i++) {
      const v = 170 + Math.floor(rnd() * 85);
      ctx.fillStyle = `rgb(${v},${v},${v})`;
      ctx.fillRect(rnd() * 128, rnd() * 128, 1 + rnd() * 2, 1 + rnd() * 3);
    }
    const tex = new THREE.CanvasTexture(c);
    tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
    tex.repeat.set(900, 900);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.anisotropy = 4;
    this._detailTex = tex;
    return tex;
  }

  _buildGround() {
    // Hide the old endless asphalt sheet; grass terrain replaces it.
    this.scene.traverse((o) => {
      if (o.isMesh && o.geometry?.type === 'PlaneGeometry' && o.geometry.parameters?.width >= 30000) o.visible = false;
    });
    const hillsOnly = (x, z) => {
      let y = 0;
      const list = this.grid.get(`${Math.floor(x / this.cell)},${Math.floor(z / this.cell)}`);
      if (list) for (const h of list) {
        const d2 = (x - h.x) ** 2 + (z - h.z) ** 2;
        if (d2 < h.r2) y = Math.max(y, h.h * 0.5 * (1 + Math.cos(Math.PI * Math.sqrt(d2) / h.r)));
      }
      return y;
    };
    // Fine 10 m patch over the Highlands valley (small jump hills need the detail)...
    const hs = this.highlandsSpawn;
    let patch = null;
    if (hs) {
      const size = Math.min(1500, hs.center.free * 2.2);
      patch = { x: hs.center.x, z: hs.center.z, half: size / 2 };
      const fine = this._buildTerrainMesh(size, Math.round(size / 10), patch.x, patch.z, hillsOnly);
      fine.material.polygonOffset = true;
      fine.material.polygonOffsetFactor = 1;
      fine.material.polygonOffsetUnits = 1;
      this.scene.add(fine);
    }
    // ...and a lighter 27 m grid everywhere else (sunk under the patch so they never overlap).
    const inPatch = (x, z) => patch && Math.abs(x - patch.x) < patch.half - 15 && Math.abs(z - patch.z) < patch.half - 15;
    const inner = this._buildTerrainMesh(7000, 260, 0, 0, (x, z) => (inPatch(x, z) ? hillsOnly(x, z) - 3 : hillsOnly(x, z)));
    // Keep flat ground a hair under the roads/tracks so nothing flickers.
    inner.material.polygonOffset = true;
    inner.material.polygonOffsetFactor = 2;
    inner.material.polygonOffsetUnits = 2;
    this.scene.add(inner);

    // Endless grass beyond the mountains.
    const far = new THREE.Mesh(
      ringPlaneGeometry(40000, 6900),
      new THREE.MeshLambertMaterial({ color: '#2b4420' })
    );
    far.position.y = -0.6;
    far.userData.isFloor = true;
    this.scene.add(far);
  }

  _buildMountains() {
    // Ring mesh (polar grid) so detail sits where the mountains are.
    const radial = 70, around = 360;
    const pos = [], colors = [], idx = [];
    const col = new THREE.Color();
    const rMin = 3450, rMax = MOUNTAIN_END + 600;
    for (let i = 0; i <= radial; i++) {
      const r = rMin + (rMax - rMin) * (i / radial);
      for (let j = 0; j <= around; j++) {
        const a = (j / around) * Math.PI * 2;
        const x = Math.cos(a) * r, z = Math.sin(a) * r;
        const y = this._mountainHeight(x, z);
        const e = 25;
        const sl = Math.hypot(this._mountainHeight(x + e, z) - this._mountainHeight(x - e, z),
          this._mountainHeight(x, z + e) - this._mountainHeight(x, z - e)) / (2 * e);
        pos.push(x, y - 0.3, z);
        this._groundColor(x, z, y, sl, col);
        colors.push(col.r, col.g, col.b);
      }
    }
    const row = around + 1;
    for (let i = 0; i < radial; i++) {
      for (let j = 0; j < around; j++) {
        const a = i * row + j, b = a + 1, c = a + row, d = c + 1;
        idx.push(a, c, b, b, c, d);
      }
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    geo.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
    geo.setIndex(idx);
    geo.computeVertexNormals();
    const mesh = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.92, flatShading: false }));
    mesh.userData.isFloor = true;
    this.scene.add(mesh);

    // Pine forests on the lower mountain slopes (visual scenery, far from any track).
    const rnd = mulberry32(99);
    const trunkGeo = new THREE.CylinderGeometry(0.6, 0.9, 6, 5, 1, true);
    const crownGeo = new THREE.ConeGeometry(5, 16, 7, 1, true);
    const count = 1400;
    const trunks = new THREE.InstancedMesh(trunkGeo, new THREE.MeshStandardMaterial({ color: '#4a3424', roughness: 1 }), count);
    const crowns = new THREE.InstancedMesh(crownGeo, new THREE.MeshStandardMaterial({ color: '#1f3d24', roughness: 0.9 }), count);
    const m = new THREE.Matrix4(), q = new THREE.Quaternion(), s = new THREE.Vector3(), p = new THREE.Vector3();
    let n = 0;
    for (let t = 0; t < count * 6 && n < count; t++) {
      const a = rnd() * Math.PI * 2, r = 3400 + rnd() * 1500;
      const x = Math.cos(a) * r, z = Math.sin(a) * r;
      const y = this._mountainHeight(x, z);
      if (y < 4 || y > 220) continue;
      const k = 0.7 + rnd() * 0.9;
      q.setFromAxisAngle(p.set(0, 1, 0), rnd() * 6.28);
      trunks.setMatrixAt(n, m.compose(p.set(x, y + 3 * k, z), q, s.set(k, k, k)));
      crowns.setMatrixAt(n, m.compose(p.set(x, y + (6 + 8) * k, z), q, s.set(k, k * (0.9 + rnd() * 0.4), k)));
      n++;
    }
    trunks.count = crowns.count = n;
    this.scene.add(trunks, crowns);
  }

  _buildSky() {
    const geo = new THREE.SphereGeometry(5200, 48, 24);
    const sunDir = new THREE.Vector3(-0.55, 0.16, -0.82).normalize();
    this.sunDir = sunDir;
    const mat = new THREE.ShaderMaterial({
      side: THREE.BackSide,
      depthWrite: false,
      fog: false,
      uniforms: { sunDir: { value: sunDir }, space: { value: 0 }, dayK: { value: 0 }, nightK: { value: 0 }, storm: { value: 0 }, flash: { value: 0 } },
      vertexShader: `varying vec3 vDir; void main(){ vDir = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }`,
      fragmentShader: `
        uniform vec3 sunDir; uniform float space; uniform float dayK; uniform float nightK; uniform float storm; uniform float flash; varying vec3 vDir;
        float ch(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
        float cn(vec2 p){ vec2 i = floor(p), f = fract(p); f = f*f*(3.0-2.0*f); return mix(mix(ch(i), ch(i+vec2(1,0)), f.x), mix(ch(i+vec2(0,1)), ch(i+vec2(1,1)), f.x), f.y); }
        void main(){
          float h = clamp(vDir.y, -0.2, 1.0);
          vec3 zenith = vec3(0.05, 0.09, 0.22);
          vec3 mid = vec3(0.20, 0.27, 0.48);
          vec3 horizon = vec3(0.96, 0.58, 0.36);
          vec3 c = mix(horizon, mid, smoothstep(0.0, 0.22, h));
          c = mix(c, zenith, smoothstep(0.22, 0.85, h));
          float sd = max(dot(normalize(vDir), sunDir), 0.0);
          c += vec3(1.0, 0.62, 0.32) * pow(sd, 18.0) * 0.55;   // warm glow
          c += vec3(1.0, 0.92, 0.75) * smoothstep(0.99975, 0.99988, sd); // sun disc
          // Day: clear blue sky with a white sun; Night: deep navy with a cool moon.
          vec3 dayC = mix(vec3(0.72, 0.84, 0.96), vec3(0.28, 0.52, 0.88), smoothstep(0.0, 0.6, h));
          dayC += vec3(1.0, 0.97, 0.9) * (pow(sd, 40.0) * 0.35 + smoothstep(0.99975, 0.99988, sd));
          vec3 nightC = mix(vec3(0.06, 0.08, 0.16), vec3(0.008, 0.012, 0.035), smoothstep(0.0, 0.5, h));
          nightC += vec3(0.75, 0.82, 1.0) * (pow(sd, 60.0) * 0.12 + smoothstep(0.99965, 0.9998, sd) * 0.9);
          c = mix(c, dayC, dayK); c = mix(c, nightC, nightK);
          if (storm > 0.0) { // overcast: a lumpy grey ceiling closes over the sky
            vec2 q = vDir.xz / (abs(vDir.y) + 0.12) * 1.3; float n = cn(q) * 0.5 + cn(q * 2.3 + 7.0) * 0.3 + cn(q * 5.1) * 0.2;
            vec3 grey = mix(vec3(0.42, 0.45, 0.50), vec3(0.17, 0.19, 0.23), smoothstep(0.25, 0.8, n * 0.7 + h * 0.5)) * mix(1.0, 0.16, nightK);
            c = mix(c, grey + vec3(0.55, 0.6, 0.75) * flash * (0.4 + n), storm);
          }
          if (h < 0.0) c = mix(c, vec3(0.13, 0.14, 0.18) * (1.0 - 0.7 * nightK), smoothstep(0.0, -0.15, h));
          // High altitude: the atmosphere thins to black space with a thin blue limb at the horizon.
          vec3 spaceC = vec3(0.0, 0.0, 0.015) + vec3(0.15, 0.35, 0.9) * pow(1.0 - abs(h), 14.0) * 0.6 + vec3(1.0, 0.95, 0.85) * smoothstep(0.9996, 0.99985, sd);
          c = mix(c, spaceC, space);
          gl_FragColor = vec4(c, 1.0);
          #include <colorspace_fragment>
        }`,
    });
    const sky = new THREE.Mesh(geo, mat);
    this.skyMesh = sky;
    sky.frustumCulled = false;
    mat.depthTest = false;
    sky.renderOrder = -10;
    sky.onBeforeRender = (r, s, cam) => { sky.position.copy(cam.position); sky.updateMatrixWorld(); };
    this.scene.add(sky);

    // Stars in the darker half of the sky.
    const rnd = mulberry32(42);
    const starPos = [];
    for (let i = 0; i < 1600; i++) {
      const u = rnd() * 2 - 1, a = rnd() * Math.PI * 2;
      const y = 0.25 + Math.abs(u) * 0.75;
      const rr = Math.sqrt(1 - y * y);
      const d = new THREE.Vector3(Math.cos(a) * rr, y, Math.sin(a) * rr);
      if (d.dot(sunDir) > 0.2) continue;
      starPos.push(d.x * 5000, d.y * 5000, d.z * 5000);
    }
    const sg = new THREE.BufferGeometry();
    sg.setAttribute('position', new THREE.Float32BufferAttribute(starPos, 3));
    const stars = new THREE.Points(sg, new THREE.PointsMaterial({ color: '#e2e8f0', size: 2.2, sizeAttenuation: false, fog: false, transparent: true, opacity: 0.8, depthWrite: false }));
    stars.renderOrder = -9;
    sky.add(stars);
    this.skyStars = stars;

    // Matching horizon haze and warmer, lower sun light.
    this.scene.background = new THREE.Color('#3a3f63');
    this.scene.fog = new THREE.FogExp2('#4b4a66', 0.00019);
    this.applyLighting();
  }

  /** Warm, low sun and grassy bounce light to match the dusk sky (call after lights exist). */
  applyLighting() {
    if (!this.sunDir) return;
    const sunDir = this.sunDir;
    this.scene.traverse((o) => {
      if (o.isDirectionalLight && o.intensity > 1.5) {
        o.color.set('#ffd9b0');
        o.position.copy(sunDir).multiplyScalar(260);
      }
      if (o.isHemisphereLight) { o.color.set('#bcd2ff'); o.groundColor.set('#2f3b22'); }
    });
  }

  _buildStuntStructures() {
    const concrete = new THREE.MeshStandardMaterial({ color: '#b9bcc4', roughness: 0.8 });
    const paintMat = new THREE.MeshStandardMaterial({ color: '#f97316', roughness: 0.55 });
    if (this.bowl) {
      const b = this.bowl;
      // Polar mesh following the exact bowl surface.
      const rings = 90, around = 120, pos = [], idx = [], col = [];
      const c1 = new THREE.Color('#c7cad1'), c2 = new THREE.Color('#f97316'), c3 = new THREE.Color('#38bdf8'), cc = new THREE.Color();
      for (let i = 0; i <= rings; i++) {
        const r = (i / rings) * b.outer;
        for (let j = 0; j <= around; j++) {
          const a = (j / around) * Math.PI * 2, x = b.x + Math.cos(a) * r, z = b.z + Math.sin(a) * r;
          pos.push(x, this._bowlHeight(x, z) + 0.04, z);
          cc.copy(c1);
          if (Math.abs(r - b.wall) < 2.5) cc.copy(c2);           // coping stripe on the lip
          else if (r < b.floor && Math.abs(r - b.floor * 0.5) < 2) cc.copy(c3); // floor target ring
          else if (r > b.deck) cc.lerp(new THREE.Color('#556b3a'), Math.min(1, (r - b.deck) / 30));
          col.push(cc.r, cc.g, cc.b);
        }
      }
      const row = around + 1;
      for (let i = 0; i < rings; i++) for (let j = 0; j < around; j++) { const a = i * row + j; idx.push(a, a + 1, a + row, a + 1, a + row + 1, a + row); }
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
      g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
      g.setIndex(idx); g.computeVertexNormals();
      const mesh = new THREE.Mesh(g, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.75 }));
      mesh.receiveShadow = true;
      this.scene.add(mesh);
      // Sky-rings to hit when you launch off the wall.
      for (let k = 0; k < 4; k++) {
        const a = (k / 4) * Math.PI * 2 + 0.4, pos3 = new THREE.Vector3(b.x + Math.cos(a) * (b.wall - 6), b.H + 9, b.z + Math.sin(a) * (b.wall - 6));
        const ring = new THREE.Mesh(new THREE.TorusGeometry(7, 0.45, 12, 36), new THREE.MeshBasicMaterial({ color: '#f472b6' }));
        ring.position.copy(pos3); ring.rotation.y = -a; this.scene.add(ring);
        this.facility.stuntRings.push({ name: `STUNT BOWL AIR RING ${k + 1}`, pos: pos3, radius: 7, color: '#f472b6', rotY: -a, mesh: ring, cooldown: 0, pulse: 0 });
      }
      this.bowlSpawn = { x: b.x + b.outer + 40, z: b.z, yaw: Math.PI / 2 };
    }
    if (this.megaRamp) {
      const m = this.megaRamp;
      const build = (u0, u1, fn, mat) => {
        const segU = 40, pos = [], idx = [];
        for (let i = 0; i <= segU; i++) {
          const u = u0 + (u1 - u0) * (i / segU), h = fn(u);
          for (const v of [-m.halfW, m.halfW]) {
            const x = m.x + m.dir.x * u + m.side.x * v, z = m.z + m.dir.y * u + m.side.y * v;
            pos.push(x, h + 0.05, z, x, 0, z);
          }
        }
        for (let i = 0; i < segU; i++) {
          const a = i * 4, b2 = a + 4;
          idx.push(a, a + 2, b2, b2, a + 2, b2 + 2);           // top deck
          idx.push(a + 1, a, b2 + 1, b2 + 1, a, b2);           // side 1
          idx.push(a + 2, a + 3, b2 + 2, b2 + 2, a + 3, b2 + 3); // side 2
        }
        // End faces: the tall lip of the run-up and the front wall of the landing are solid,
        // so they must be drawn too (otherwise they act like invisible walls).
        const e0 = 0, e1 = segU * 4;
        idx.push(e0, e0 + 1, e0 + 2, e0 + 2, e0 + 1, e0 + 3);
        idx.push(e1, e1 + 2, e1 + 1, e1 + 1, e1 + 2, e1 + 3);
        const g = new THREE.BufferGeometry();
        g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setIndex(idx); g.computeVertexNormals();
        const mesh = new THREE.Mesh(g, mat); mesh.material.side = THREE.DoubleSide; this.scene.add(mesh);
      };
      build(0, m.runLen, (u) => this._megaRampHeight(m.x + m.dir.x * u, m.z + m.dir.y * u), concrete);
      build(m.runLen + m.gap, m.runLen + m.gap + m.landLen, (u) => this._megaRampHeight(m.x + m.dir.x * u, m.z + m.dir.y * u), paintMat);
      // Ring floating over the gap, plus a boost pad at the bottom of the run-up.
      const gapMid = m.runLen + m.gap / 2;
      const rp = new THREE.Vector3(m.x + m.dir.x * gapMid, m.H + 14, m.z + m.dir.y * gapMid);
      const ring = new THREE.Mesh(new THREE.TorusGeometry(10, 0.6, 12, 40), new THREE.MeshBasicMaterial({ color: '#fbbf24' }));
      ring.position.copy(rp); ring.rotation.y = Math.atan2(m.dir.x, m.dir.y); this.scene.add(ring);
      this.facility.stuntRings.push({ name: 'MEGA RAMP GAP RING', pos: rp, radius: 10, color: '#fbbf24', rotY: ring.rotation.y, mesh: ring, cooldown: 0, pulse: 0 });
      const px = m.x - m.dir.x * 40, pz = m.z - m.dir.y * 40;
      const glowMat = new THREE.MeshBasicMaterial({ color: '#00f5d4', transparent: true, opacity: 0.8, side: THREE.DoubleSide });
      const pad = new THREE.Mesh(new THREE.PlaneGeometry(16, 16), glowMat); pad.rotation.x = -Math.PI / 2; pad.position.set(px, 0.07, pz); this.scene.add(pad);
      this.facility.boostPads.push({ name: 'MEGA RAMP ROCKET PAD', x: px, z: pz, halfW: 8, halfD: 8, boostMps: 32, y: 0.07, glowMat, cooldown: 0 });
      this.megaSpawn = { x: m.x - m.dir.x * 160, z: m.z - m.dir.y * 160, yaw: Math.atan2(-m.dir.x, -m.dir.y) };
    }
  }

  _buildTurbinesAndBalloons() {
    this.turbines = [];
    const white = new THREE.MeshStandardMaterial({ color: '#eef2f7', roughness: 0.45 });
    const bladeGeo = new THREE.BoxGeometry(0.9, 22, 0.25).translate(0, 11, 0);
    const big = this.hills.slice(5).filter((h) => h.h > 30).sort((a, b) => b.h - a.h).slice(0, 8);
    for (const h of big) {
      const g = new THREE.Group(); g.position.set(h.x, h.h - 0.5, h.z);
      const tower = new THREE.Mesh(new THREE.CylinderGeometry(0.7, 1.3, 40, 12), white);
      tower.position.y = 20;
      g.add(tower);
      const head = new THREE.Group(); head.position.set(0, 40, 0); head.rotation.y = Math.random() * 6.28; g.add(head);
      head.add(new THREE.Mesh(new THREE.BoxGeometry(2, 2, 4.5), white));
      const rotor = new THREE.Group(); rotor.position.set(0, 0, -2.4); head.add(rotor);
      for (let k = 0; k < 3; k++) { const bl = new THREE.Mesh(bladeGeo, white); bl.rotation.z = (k * Math.PI * 2) / 3; rotor.add(bl); }
      this.scene.add(g); this.turbines.push(rotor);
    }
    // Hot-air balloons drifting in slow circles.
    this.balloons = [];
    const cols = ['#ef4444', '#f59e0b', '#22c55e', '#3b82f6', '#a855f7', '#ec4899'];
    const envGeo = new THREE.SphereGeometry(9, 20, 14); envGeo.scale(1, 1.15, 1);
    const basketGeo = new THREE.BoxGeometry(2.4, 1.6, 2.4);
    const basketMat = new THREE.MeshStandardMaterial({ color: '#7c5a3a', roughness: 1 });
    for (let i = 0; i < 6; i++) {
      const g = new THREE.Group();
      const env = new THREE.Mesh(envGeo, new THREE.MeshStandardMaterial({ color: cols[i], roughness: 0.6 }));
      env.position.y = 14; g.add(env);
      g.add(new THREE.Mesh(basketGeo, basketMat));
      const a0 = (i / 6) * Math.PI * 2;
      this.balloons.push({ g, a: a0, R: 700 + i * 260, y: 140 + (i % 3) * 60, w: 0.012 + (i % 2) * 0.006 });
      this.scene.add(g);
    }
    this.update(0);
  }

  /** Lake bed height (negative inside the lake, 0 elsewhere). */
  lakeBed(x, z) {
    const L = this.lake; if (!L) return 0;
    const e = Math.hypot((x - L.x) / L.rx, (z - L.z) / L.rz);
    if (e >= 1) return 0;
    const distIn = (1 - e) * Math.min(L.rx, L.rz);          // approx metres inside the shoreline
    const k = Math.min(1, distIn / L.shore);
    return -L.depth * k * k * (3 - 2 * k);
  }
  inLake(x, z) { const L = this.lake; return !!L && Math.hypot((x - L.x) / L.rx, (z - L.z) / L.rz) < 1; }

  _buildLake() {
    const L = this.lake; if (!L) return;
    // Sandy lake bowl following the bed, plus a gently animated water surface.
    const bowl = this._buildTerrainMesh(Math.max(L.rx, L.rz) * 2 + 40, 90, L.x, L.z, (x, z) => this.lakeBed(x, z) - 0.02);
    bowl.material.vertexColors = false; bowl.material.map = null; bowl.material.color.set('#8d7a55');
    bowl.material.polygonOffset = true; bowl.material.polygonOffsetFactor = -1; bowl.material.polygonOffsetUnits = -1;
    // keep only the lake interior visible: push outside vertices under the grass
    const pa = bowl.geometry.attributes.position;
    for (let i = 0; i < pa.count; i++) if (!this.inLake(pa.getX(i), pa.getZ(i))) pa.setY(i, -2);
    pa.needsUpdate = true; bowl.geometry.computeVertexNormals();
    this.scene.add(bowl);
    const wg = new THREE.CircleGeometry(1, 72); wg.rotateX(-Math.PI / 2); wg.scale(L.rx, 1, L.rz);
    this.waterMat = new THREE.MeshStandardMaterial({ color: '#1e6f9f', roughness: 0.12, metalness: 0.1, transparent: true, opacity: 0.82 });
    const water = new THREE.Mesh(wg, this.waterMat);
    water.position.set(L.x, 0.05, L.z);
    this.scene.add(water);
    // Buoys and a jetty with a sign
    const buoyMat = new THREE.MeshStandardMaterial({ color: '#f97316', roughness: 0.5 });
    this.buoys = [];
    for (let i = 0; i < 10; i++) {
      const a = (i / 10) * Math.PI * 2, b = new THREE.Mesh(new THREE.SphereGeometry(0.8, 12, 8), buoyMat);
      b.position.set(L.x + Math.cos(a) * L.rx * 0.6, 0.3, L.z + Math.sin(a) * L.rz * 0.6); this.scene.add(b); this.buoys.push(b);
    }
    const wood = new THREE.MeshStandardMaterial({ color: '#7c5a3a', roughness: 0.9 });
    const jetty = new THREE.Mesh(new THREE.BoxGeometry(6, 0.4, 40), wood);
    jetty.position.set(L.x, 0.35, L.z + L.rz - 12); this.scene.add(jetty);
    this.lakeSpawn = { x: L.x, z: L.z + L.rz + 45, yaw: 0 };
    // Ring course over the water
    for (let k = 0; k < 4; k++) {
      const a = (k / 4) * Math.PI * 2 + 0.3;
      const pos = new THREE.Vector3(L.x + Math.cos(a) * L.rx * 0.45, 3.5, L.z + Math.sin(a) * L.rz * 0.45);
      const ring = new THREE.Mesh(new THREE.TorusGeometry(5, 0.35, 10, 32), new THREE.MeshBasicMaterial({ color: '#38bdf8' }));
      ring.position.copy(pos); ring.rotation.y = -a; this.scene.add(ring);
      this.facility.stuntRings.push({ name: `LAKE RING ${k + 1}`, pos, radius: 5, color: '#38bdf8', rotY: -a, mesh: ring, cooldown: 0, pulse: 0 });
    }
  }

  _windowTexture() {
    const c = document.createElement('canvas'); c.width = 64; c.height = 64;
    const x = c.getContext('2d');
    x.fillStyle = '#1b2230'; x.fillRect(0, 0, 64, 64);
    const rnd = mulberry32(5);
    for (let r = 0; r < 4; r++) for (let k = 0; k < 4; k++) {
      const lit = rnd() < 0.55;
      x.fillStyle = lit ? (rnd() < 0.5 ? '#fde68a' : '#bae6fd') : '#0f172a';
      x.fillRect(k * 16 + 3, r * 16 + 4, 10, 9);
    }
    const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.colorSpace = THREE.SRGBColorSpace; return t;
  }

  _buildCity() {
    const c = this.city; if (!c) return;
    const f = this.facility;
    const winTex = this._windowTexture();
    const rnd = mulberry32(314);
    // Separate texture objects for colour and glow: some GPU drivers reject one texture bound to both.
    const facade = new THREE.MeshStandardMaterial({ map: winTex, emissiveMap: winTex.clone(), emissive: '#ffffff', emissiveIntensity: 0.55, roughness: 0.6, metalness: 0.3 });
    const roofMat = new THREE.MeshStandardMaterial({ color: '#2a3140', roughness: 0.8 });
    const asphalt = new THREE.MeshStandardMaterial({ color: '#23272f', roughness: 0.95 });
    const neonCols = ['#f472b6', '#22d3ee', '#a3e635', '#fbbf24', '#c084fc'];
    // Street grid base
    const base = new THREE.Mesh(new THREE.PlaneGeometry(c.half * 2 + 30, c.half * 2 + 30).rotateX(-Math.PI / 2), asphalt);
    base.position.set(c.x, 0.03, c.z); this.scene.add(base);
    const blockSize = 70, street = 24, n = 8;
    const start = -((n * blockSize + (n - 1) * street) / 2);
    c.grid = { start, period: blockSize + street, block: blockSize, n, curb: 0.16 };
    this._buildCityStreets(c, n, blockSize, street, start);
    // Buildings: each lot in the grid gets a tower (centre plaza left open for stunts).
    for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) {
      if ((i === 3 || i === 4) && (j === 3 || j === 4)) continue; // central stunt plaza (four lots)
      const cx = c.x + start + i * (blockSize + street) + blockSize / 2;
      const cz = c.z + start + j * (blockSize + street) + blockSize / 2;
      const w = 34 + rnd() * 26, d = 34 + rnd() * 26;
      const centreBoost = 1.7 - Math.hypot(i - 3.5, j - 3.5) * 0.2;
      const h = (18 + rnd() * 50) * centreBoost;
      const g = new THREE.BoxGeometry(w, h, d);
      const uv = g.attributes.uv; // tile windows by real size (one 4x4 window tile = 12 m)
      const nrm = g.attributes.normal;
      for (let k = 0; k < uv.count; k++) {
        const ax = Math.abs(nrm.getX(k)) > 0.5 ? d : w;
        if (Math.abs(nrm.getY(k)) > 0.5) uv.setXY(k, 0, 0); else uv.setXY(k, uv.getX(k) * ax / 12, uv.getY(k) * h / 12);
      }
      g.translate(cx, h / 2, cz);
      (this._cityGeo ||= []).push(g); // merged after the loop: 2 draw calls for the whole skyline
      f.staticBlocks.push({ cx, cz, hx: w / 2, hz: d / 2, h });
      // Neon trim band and a rooftop beacon on the taller towers
      const ng = new THREE.BoxGeometry(w + 0.6, 0.6, d + 0.6).toNonIndexed();
      ng.deleteAttribute('uv');
      ng.translate(cx, Math.min(h - 2, 9), cz);
      const nc = new THREE.Color(neonCols[(i + j) % neonCols.length]);
      ng.setAttribute('color', new THREE.Float32BufferAttribute(new Array(ng.attributes.position.count).fill(0).flatMap(() => [nc.r, nc.g, nc.b]), 3));
      (this._neonGeo ||= []).push(ng);
      if (h > 55) {
        const bg = new THREE.SphereGeometry(1.2, 10, 8); bg.translate(cx, h + 3, cz);
        (this._beaconGeo ||= []).push(bg);
      }
    }
    {
      // Split every tower into wall triangles and roof triangles, then merge: one mesh per material.
      const walls = [], roofs = [];
      for (const g of this._cityGeo) {
        const ng = g.toNonIndexed(); // BoxGeometry face order: +x, -x, +y, -y, +z, -z (6 vertices each)
        const part = (ranges) => {
          const out = new THREE.BufferGeometry();
          for (const name of ['position', 'normal', 'uv']) {
            const a = ng.attributes[name], arr = [];
            for (const [r0, r1] of ranges) for (let v = r0; v < r1; v++) for (let c = 0; c < a.itemSize; c++) arr.push(a.array[v * a.itemSize + c]);
            out.setAttribute(name, new THREE.Float32BufferAttribute(arr, a.itemSize));
          }
          return out;
        };
        walls.push(part([[0, 12], [24, 36]]));
        roofs.push(part([[12, 24]]));
      }
      this.scene.add(new THREE.Mesh(mergeGeometries(walls, false), facade));
      this.scene.add(new THREE.Mesh(mergeGeometries(roofs, false), roofMat));
      this.scene.add(new THREE.Mesh(mergeGeometries(this._neonGeo, false), new THREE.MeshBasicMaterial({ vertexColors: true })));
      if (this._beaconGeo?.length) {
        const bm = new THREE.Mesh(mergeGeometries(this._beaconGeo, false), new THREE.MeshBasicMaterial({ color: '#ef4444' }));
        this.scene.add(bm); (this.beacons ||= []).push(bm);
      }
      this._cityGeo = this._neonGeo = this._beaconGeo = null;
    }
    c.streets = []; for (let i = 0; i < n - 1; i++) c.streets.push(start + (i + 1) * blockSize + i * street + street / 2);
    this._buildCitySigns(c, c.streets, street);
    this._buildCityPlaza(c);
    // Rooftop sky-rings hopping between the tallest towers for the jet.
    for (let k = 0; k < 4; k++) {
      const a = (k / 4) * Math.PI * 2 + 0.6;
      const pos = new THREE.Vector3(c.x + Math.cos(a) * 95, 92, c.z + Math.sin(a) * 95);
      const ring = new THREE.Mesh(new THREE.TorusGeometry(12, 0.7, 12, 40), new THREE.MeshBasicMaterial({ color: '#22d3ee' }));
      ring.position.copy(pos); ring.rotation.y = -a; this.scene.add(ring);
      f.stuntRings.push({ name: `NEON HEIGHTS SKY RING ${k + 1}`, pos, radius: 12, color: '#22d3ee', rotY: -a, mesh: ring, cooldown: 0, pulse: 0 });
    }
    // Spawn on the first north-south avenue, just south of town, facing up the street.
    this.citySpawn = { x: c.x + start + blockSize + street / 2, z: c.z + c.half + 35, yaw: 0 };
  }

  /** Sidewalks on every lot (raised kerb), double yellow centre lines, white edge lines, zebra crossings, street lights. */
  _buildCityStreets(c, n, block, street, start) {
    const plaza = (i, j) => (i === 3 || i === 4) && (j === 3 || j === 4);
    const G = c.grid, walk = [], kerb = [], yellow = [], white = [], zebra = [], poles = [], lamps = [];
    const span = n * block + (n - 1) * street;
    for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) {
      if (plaza(i, j)) continue;
      const cx = c.x + start + i * G.period + block / 2, cz = c.z + start + j * G.period + block / 2;
      const sw = new THREE.BoxGeometry(block - 0.7, G.curb, block - 0.7); sw.translate(cx, G.curb / 2, cz); walk.push(sw);
      const kb = new THREE.BoxGeometry(block, G.curb * 0.7, block); kb.translate(cx, G.curb * 0.35, cz); kerb.push(kb);
      for (const [dx, dz] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) { // street lights on the lot corners
        const px = cx + dx * (block / 2 - 1.6), pz = cz + dz * (block / 2 - 1.6);
        const pg = new THREE.CylinderGeometry(0.11, 0.15, 7.5, 6); pg.translate(px, G.curb + 3.75, pz); poles.push(pg);
        const lg = new THREE.BoxGeometry(0.5, 0.22, 0.9); lg.translate(px - dx * 0.6, G.curb + 7.5, pz - dz * 0.6); lamps.push(lg);
      }
    }
    const half = span / 2;
    for (let k = 0; k < n - 1; k++) {
      const o = start + (k + 1) * block + k * street + street / 2;
      for (const vert of [true, false]) {
        // centre double yellow line and white edge lines, broken at every crossing
        for (let s = 0; s < n; s++) {
          if (k === 3 && (s === 3 || s === 4)) continue; // open stunt plaza: no lane lines
          const a = start + s * G.period, len = block - 4, mid = a + block / 2;
          const put = (arr, off, w) => { const g = new THREE.PlaneGeometry(vert ? w : len, vert ? len : w).rotateX(-Math.PI / 2);
            g.translate(c.x + (vert ? o + off : mid), 0.05, c.z + (vert ? mid : o + off)); arr.push(g); };
          put(yellow, -0.18, 0.15); put(yellow, 0.18, 0.15);
          put(white, -street / 2 + 1.2, 0.15); put(white, street / 2 - 1.2, 0.15);
        }
      }
      // zebra crossings on all four sides of each crossing
      for (let m = 0; m < n - 1; m++) {
        if (k === 3 && m === 3) continue; // plaza centre
        const ox = start + (k + 1) * block + k * street + street / 2, oz = start + (m + 1) * block + m * street + street / 2;
        for (const [ax, az, along] of [[0, -1, 'x'], [0, 1, 'x'], [-1, 0, 'z'], [1, 0, 'z']]) {
          for (let t = -4; t <= 4; t++) {
            const g = new THREE.PlaneGeometry(along === 'x' ? 0.9 : 3.2, along === 'x' ? 3.2 : 0.9).rotateX(-Math.PI / 2);
            const bx = ox + ax * (street / 2 + 1.8) + (along === 'x' ? t * 2.1 : 0), bz = oz + az * (street / 2 + 1.8) + (along === 'z' ? t * 2.1 : 0);
            g.translate(c.x + bx, 0.055, c.z + bz); zebra.push(g);
          }
        }
      }
    }
    const add = (arr, mat) => { if (arr.length) this.scene.add(new THREE.Mesh(mergeGeometries(arr, false), mat)); };
    add(walk, new THREE.MeshStandardMaterial({ color: '#9ca3af', roughness: 0.9 }));
    add(kerb, new THREE.MeshStandardMaterial({ color: '#d1d5db', roughness: 0.8 }));
    add(yellow, new THREE.MeshBasicMaterial({ color: '#facc15' }));
    add(white, new THREE.MeshBasicMaterial({ color: '#f1f5f9' }));
    add(zebra, new THREE.MeshBasicMaterial({ color: '#f8fafc' }));
    add(poles, new THREE.MeshStandardMaterial({ color: '#475569', metalness: 0.6, roughness: 0.4 }));
    add(lamps, new THREE.MeshStandardMaterial({ color: '#fef9c3', emissive: '#fde68a', emissiveIntensity: 2.4 }));
  }

  /** Raised sidewalk height (kerb ramps up over 0.35 m so wheels roll onto it instead of hitting a wall). */
  _citySidewalkHeight(x, z) {
    const c = this.city, G = c?.grid; if (!G) return 0;
    const u = x - (c.x + G.start), v = z - (c.z + G.start);
    const i = Math.floor(u / G.period), j = Math.floor(v / G.period);
    if (i < 0 || j < 0 || i >= G.n || j >= G.n || ((i === 3 || i === 4) && (j === 3 || j === 4))) return 0;
    const ru = u - i * G.period, rv = v - j * G.period;
    if (ru > G.block || rv > G.block) return 0;
    const d = Math.min(ru, G.block - ru, rv, G.block - rv);
    return G.curb * Math.min(1, d / 0.35);
  }

  /** A street-name sign at every intersection (avenues run north-south, streets east-west). */
  _buildCitySigns(c, S, street) {
    const AVES = ['MAPLE AVE', 'CEDAR AVE', 'PINE AVE', 'OAK AVE', 'ELM AVE', 'BIRCH AVE', 'WILLOW AVE'];
    const STS = ['1ST ST', '2ND ST', '3RD ST', '4TH ST', '5TH ST', '6TH ST', '7TH ST'];
    const tex = (name, col) => { const cv = document.createElement('canvas'); cv.width = 256; cv.height = 48;
      const g = cv.getContext('2d'); g.fillStyle = col; g.fillRect(0, 0, 256, 48); g.strokeStyle = '#f8fafc'; g.lineWidth = 3; g.strokeRect(3, 3, 250, 42);
      g.fillStyle = '#f8fafc'; g.font = '900 28px Arial'; g.textAlign = 'center'; g.fillText(name, 128, 34);
      const t = new THREE.CanvasTexture(cv); t.colorSpace = THREE.SRGBColorSpace; return t; };
    const posts = [];
    const blades = new Map();
    const add = (name, geo) => { (blades.get(name) || blades.set(name, []).get(name)).push(geo); };
    S.forEach((ax, i) => S.forEach((az, j) => {
      if (i === 3 && j === 3) return; // plaza centre (the table top)
      const px = c.x + ax + street / 2 + 2.2, pz = c.z + az + street / 2 + 2.2; // on the south-east corner sidewalk
      const pg = new THREE.CylinderGeometry(0.12, 0.12, 5.4, 6); pg.translate(px, 2.86, pz); posts.push(pg);
      const a = new THREE.PlaneGeometry(4.6, 0.86); a.rotateY(Math.PI / 2); a.translate(px, 5.0, pz - 2.1); add(AVES[i % AVES.length], a);
      const b = new THREE.PlaneGeometry(4.6, 0.86); b.translate(px - 2.1, 5.8, pz); add(STS[j % STS.length], b);
    }));
    this.scene.add(new THREE.Mesh(mergeGeometries(posts, false), new THREE.MeshStandardMaterial({ color: '#64748b', metalness: 0.6, roughness: 0.4 })));
    for (const [name, list] of blades) this.scene.add(new THREE.Mesh(mergeGeometries(list, false), new THREE.MeshBasicMaterial({ map: tex(name, name.endsWith('AVE') ? '#15803d' : '#1d4ed8'), side: THREE.DoubleSide })));
    // Welcome arch over the south entrance avenue
    const wc = document.createElement('canvas'); wc.width = 512; wc.height = 96;
    const wg = wc.getContext('2d'); wg.fillStyle = '#0b1220'; wg.fillRect(0, 0, 512, 96); wg.fillStyle = '#f472b6'; wg.font = '900 44px Arial'; wg.textAlign = 'center';
    wg.fillText('NEON HEIGHTS', 256, 50); wg.fillStyle = '#e2e8f0'; wg.font = '700 20px Arial'; wg.fillText('DOWNTOWN · STUNT PLAZA AHEAD', 256, 82);
    const wt = new THREE.CanvasTexture(wc); wt.colorSpace = THREE.SRGBColorSpace;
    for (const ax of [S[0], S[S.length - 1]]) {
      const arch = new THREE.Mesh(new THREE.BoxGeometry(street, 3.4, 0.5), new THREE.MeshBasicMaterial({ map: wt }));
      arch.position.set(c.x + ax, 11, c.z + c.half - 4); this.scene.add(arch);
      for (const sx of [-1, 1]) { const leg = new THREE.Mesh(new THREE.BoxGeometry(0.6, 11, 0.6), new THREE.MeshStandardMaterial({ color: '#94a3b8' })); leg.position.set(c.x + ax + sx * (street / 2 + 0.5), 5.5, c.z + c.half - 4); this.scene.add(leg); }
    }
  }

  /** Central stunt plaza: four kicker ramps facing a centre table-top, plus a quarter-pipe on each side. */
  _buildCityPlaza(c) {
    const R = [];
    for (let k = 0; k < 4; k++) {
      const a = (k / 4) * Math.PI * 2, dx = Math.cos(a), dz = Math.sin(a);
      R.push({ x: c.x - dx * 52, z: c.z - dz * 52, dx, dz, len: 16, w: 10, h: 3.2 });       // kicker pointing at the centre
      R.push({ x: c.x + dx * 64, z: c.z + dz * 64, dx, dz, len: 12, w: 26, h: 6.5, qp: 1 }); // quarter-pipe at the plaza edge
    }
    this.cityRamps = R;
    this.cityTable = { x: c.x, z: c.z, r: 14, h: 2.2 };
    const mat = new THREE.MeshStandardMaterial({ color: '#f59e0b', roughness: 0.55 });
    const qmat = new THREE.MeshStandardMaterial({ color: '#22d3ee', roughness: 0.5 });
    for (const r of R) {
      const segs = 12, pos = [], idx = [];
      for (let i = 0; i <= segs; i++) {
        const u = i / segs, y = this._rampProfile(r, u) + 0.03;
        for (const sd of [-1, 1]) {
          const along = u * r.len, x = r.x + r.dx * along - r.dz * sd * r.w / 2, z = r.z + r.dz * along + r.dx * sd * r.w / 2;
          pos.push(x, y, z, x, 0.02, z);
        }
        if (i < segs) { const k = i * 4; idx.push(k, k + 2, k + 4, k + 2, k + 6, k + 4, k, k + 4, k + 1, k + 1, k + 4, k + 5, k + 2, k + 3, k + 6, k + 3, k + 7, k + 6); }
      }
      const e = segs * 4; idx.push(e, e + 2, e + 1, e + 1, e + 2, e + 3); // back face
      const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setIndex(idx); g.computeVertexNormals();
      const m = new THREE.Mesh(g, r.qp ? qmat : mat); m.material.side = THREE.DoubleSide; this.scene.add(m);
    }
    const t = this.cityTable;
    const tb = new THREE.Mesh(new THREE.CylinderGeometry(t.r, t.r + t.h * 2.2, t.h, 40), new THREE.MeshStandardMaterial({ color: '#a855f7', roughness: 0.5 }));
    tb.position.set(t.x, t.h / 2, t.z); this.scene.add(tb);
  }

  _rampProfile(r, u) { return r.qp ? r.h * Math.pow(u, 2.2) : r.h * u; }

  _cityRampHeight(x, z) {
    let y = 0;
    for (const r of this.cityRamps || []) {
      const px = x - r.x, pz = z - r.z, along = px * r.dx + pz * r.dz, side = -px * r.dz + pz * r.dx;
      if (along < 0 || along > r.len || Math.abs(side) > r.w / 2) continue;
      y = Math.max(y, this._rampProfile(r, along / r.len));
    }
    const t = this.cityTable;
    if (t) { const d = Math.hypot(x - t.x, z - t.z); if (d < t.r + t.h * 2.2) y = Math.max(y, d <= t.r ? t.h : t.h * (1 - (d - t.r) / (t.h * 2.2))); }
    return y;
  }

  _buildRanchFences() {
    const r = this.ranch; if (!r) return;
    const wood = new THREE.MeshStandardMaterial({ color: '#8a6a45', roughness: 0.95 });
    const postGeo = new THREE.BoxGeometry(0.22, 1.5, 0.22);
    const railGeo = new THREE.BoxGeometry(0.1, 0.16, 3.0);
    this.fenceSegs = [];
    const addLine = (x0, z0, x1, z1) => {
      const len = Math.hypot(x1 - x0, z1 - z0), n = Math.floor(len / 3);
      const ang = Math.atan2(x1 - x0, z1 - z0);
      for (let i = 0; i < n; i++) {
        const t = (i + 0.5) / n;
        this.fenceSegs.push({ x: x0 + (x1 - x0) * t, z: z0 + (z1 - z0) * t, ang, fall: 0, fallen: false, dir: 1, timer: 0 });
      }
    };
    // Paddock with a gate gap on each side, plus a hay-bale jump line in the middle.
    const h = r.half;
    for (const [ax, az, bx, bz] of [[-h, -h, -12, -h], [12, -h, h, -h], [h, -h, h, -12], [h, 12, h, h], [h, h, 12, h], [-12, h, -h, h], [-h, h, -h, 12], [-h, -12, -h, -h]]) addLine(r.x + ax, r.z + az, r.x + bx, r.z + bz);
    for (let k = -2; k <= 2; k++) addLine(r.x - 40 + k * 18, r.z - 20, r.x - 40 + k * 18, r.z + 20);
    // One instanced mesh for all posts and one for all rails: ~2 draw calls for the whole paddock.
    const n = this.fenceSegs.length;
    this.fencePosts = new THREE.InstancedMesh(postGeo, wood, n);
    this.fenceRails = new THREE.InstancedMesh(railGeo, wood, n * 2);
    this.scene.add(this.fencePosts, this.fenceRails);
    this._fenceTmp = { g: new THREE.Object3D(), c: new THREE.Object3D() };
    this.fenceSegs.forEach((sg, i) => this._placeFence(sg, i));
    const hay = new THREE.MeshStandardMaterial({ color: '#d6b34c', roughness: 1 });
    for (let k = 0; k < 6; k++) {
      const bale = new THREE.Mesh(new THREE.CylinderGeometry(0.9, 0.9, 1.6, 16), hay);
      bale.rotation.z = Math.PI / 2; bale.position.set(r.x + 40, 0.9, r.z - 40 + k * 16); this.scene.add(bale);
    }
    this.ranchSpawn = { x: r.x, z: r.z + h + 40, yaw: 0 };
  }

  _placeFence(sg, i) {
    const { g, c } = this._fenceTmp;
    g.position.set(sg.x, 0, sg.z); g.rotation.set(0, sg.ang, 0); g.rotateZ(sg.dir * sg.fall * 1.45); g.updateMatrix();
    const put = (mesh, idx, x, y, z) => { c.position.set(x, y, z); c.updateMatrix(); c.matrix.premultiply(g.matrix); mesh.setMatrixAt(idx, c.matrix); };
    put(this.fencePosts, i, 0, 0.75, -1.5);
    put(this.fenceRails, i * 2, 0, 0.55, 0);
    put(this.fenceRails, i * 2 + 1, 0, 1.1, 0);
  }

  /** Animate turbines and balloons, knock over fences you drive through (called every frame). */
  update(dt, carPos = null, carVel = null) {
    for (const b of this.beacons || []) b.visible = (performance.now() % 1400) < 700;
    const tNow = performance.now() * 0.001;
    (this.buoys || []).forEach((b, i) => { b.position.y = 0.3 + Math.sin(tNow * 1.6 + i) * 0.15; });
    if (carPos && this.fenceSegs && Math.abs(carPos.x - this.ranch.x) < this.ranch.half + 10 && Math.abs(carPos.z - this.ranch.z) < this.ranch.half + 10) {
      let moved = false;
      for (const s of this.fenceSegs) {
        if (!s.fallen && Math.abs(carPos.x - s.x) < 2.6 && Math.abs(carPos.z - s.z) < 2.6 && carPos.y < 3) {
          s.fallen = true;
          const side = carVel ? Math.sign((carVel.x * Math.cos(s.ang) - carVel.z * Math.sin(s.ang)) || 1) : 1;
          s.dir = side; s.timer = 12; s.idx ??= this.fenceSegs.indexOf(s);
        }
        if (s.fallen) {
          s.fall = Math.min(1, s.fall + dt * 3);
          s.timer -= dt;
          if (s.timer <= 0) { s.fall = Math.max(0, s.fall - dt * 2); if (s.fall === 0) s.fallen = false; } // fence rebuilds itself
          this._placeFence(s, s.idx ?? this.fenceSegs.indexOf(s));
          moved = true;
        }
      }
      if (moved) { this.fencePosts.instanceMatrix.needsUpdate = true; this.fenceRails.instanceMatrix.needsUpdate = true; }
    }
    for (const r of this.turbines || []) r.rotation.z += dt * 1.1;
    for (const b of this.balloons || []) {
      b.a += dt * b.w;
      b.g.position.set(Math.cos(b.a) * b.R, b.y + Math.sin(b.a * 3) * 6, Math.sin(b.a) * b.R);
    }
  }

  _buildHighlandsFun() {
    const hs = this.highlandsSpawn;
    if (!hs) return;
    const f = this.facility;
    // Sky-rings floating above every jump hill crest in the valley.
    const colors = ['#22d3ee', '#a3e635', '#fbbf24', '#f472b6', '#c084fc'];
    const valleyHills = this.hills.slice(0, 5);
    valleyHills.forEach((h, i) => {
      const pos = new THREE.Vector3(h.x, h.h + 10 + i * 2, h.z);
      const radius = 8;
      const mesh = new THREE.Mesh(new THREE.TorusGeometry(radius, 0.5, 12, 40), new THREE.MeshBasicMaterial({ color: colors[i % colors.length] }));
      mesh.position.copy(pos);
      mesh.rotation.y = Math.atan2(hs.dir.x, hs.dir.y);
      this.scene.add(mesh);
      f.stuntRings.push({ name: `HIGHLANDS CREST RING ${i + 1}`, pos, radius, color: colors[i % colors.length], rotY: mesh.rotation.y, mesh, cooldown: 0, pulse: 0 });
    });
    // High rings over the big flanking hills for the jet.
    this.hills.slice(5, 11).forEach((h, i) => {
      const pos = new THREE.Vector3(h.x, h.h + 45, h.z);
      const mesh = new THREE.Mesh(new THREE.TorusGeometry(10, 0.6, 12, 40), new THREE.MeshBasicMaterial({ color: '#f59e0b' }));
      mesh.position.copy(pos);
      this.scene.add(mesh);
      f.stuntRings.push({ name: `HIGHLANDS SKY RING ${i + 1}`, pos, radius: 10, color: '#f59e0b', rotY: 0, mesh, cooldown: 0, pulse: 0 });
    });
    // Boost pads on the valley floor between jump hills.
    for (let i = 0; i < 3; i++) {
      const along = -hs.center.free * 0.43 + i * (hs.center.free * 0.26);
      const p = new THREE.Vector2(hs.center.x, hs.center.z).addScaledVector(hs.dir, along);
      if (this.heightAt(p.x, p.y) > 0.05) continue;
      const ps = { name: `HIGHLANDS BOOST ${i + 1}`, x: p.x, z: p.y, halfW: 7, halfD: 11, boostMps: 18 + i * 3 };
      const y = 0.065;
      const glowMat = new THREE.MeshBasicMaterial({ color: '#a3e635', transparent: true, opacity: 0.8, side: THREE.DoubleSide });
      const base = new THREE.Mesh(new THREE.PlaneGeometry(ps.halfW * 2, ps.halfD * 2), glowMat);
      base.rotation.x = -Math.PI / 2;
      base.position.set(ps.x, y, ps.z);
      this.scene.add(base);
      f.boostPads.push({ ...ps, y, glowMat, cooldown: 0 });
    }
  }
}
