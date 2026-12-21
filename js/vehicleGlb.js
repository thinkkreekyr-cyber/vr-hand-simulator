import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';

/**
 * Blender-made vehicle models (models/*.glb, own designs). Loaded once before the world is built;
 * if a file is missing or slow, the code-built bodies are used instead.
 * Naming in the files: 'brk_*' objects break off; 'rotor'/'tailRotor' spin; material 'Paint' takes the
 * live paint colour, 'Glass'/'Chrome'/'Trim' use the game's shared materials.
 */
const FILES = ['car_gt', 'car_pickup', 'car_semi', 'car_hyper', 'boat_fire', 'boat_speed', 'boat_yacht',
  'air_fighter', 'air_delta', 'air_airliner', 'air_helicopter', 'mecha_parts'];
const cache = {};

export async function preloadVehicleModels(timeoutMs = 15000) {
  const loader = new GLTFLoader();
  const one = (n) => new Promise((res) => loader.load(`./models/${n}.glb`, (g) => { cache[n] = g.scene; res(); }, undefined, () => res()));
  await Promise.race([Promise.all(FILES.map(one)), new Promise((r) => setTimeout(r, timeoutMs))]);
  return Object.keys(cache).length;
}

export const hasGlb = (n) => !!cache[n];

const lustre = new Map();
let carbon = null;

/**
 * Car paint: clear-coated metallic with tiny flakes. Each ~4 mm cell of the body tilts its normal a
 * little at random (hashed from object-space position, so flakes stay put on the car); the clear-coat
 * keeps the smooth normal, so you get a glossy top layer over sparkling base paint. Flakes fade out
 * with distance to avoid shimmer.
 */
export function enhancePaint(base) {
  const m = new THREE.MeshPhysicalMaterial({
    name: base.name || 'Paint', color: base.color, roughness: 0.3, metalness: 0.55,
    clearcoat: 1, clearcoatRoughness: 0.035, envMapIntensity: 1.9,
  });
  m.userData.flake = { value: 0.12 };
  m.onBeforeCompile = (sh) => {
    sh.uniforms.flakeStrength = m.userData.flake;
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vFlakePos;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvFlakePos = position;');
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vFlakePos;\nuniform float flakeStrength;')
      .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
      {
        vec3 fp = vFlakePos * 480.0;
        vec3 c = floor(fp);
        float h = fract(sin(dot(c, vec3(12.9898, 78.233, 37.719))) * 43758.5453);
        vec3 r = fract(sin(vec3(dot(c, vec3(127.1, 311.7, 74.7)), dot(c, vec3(269.5, 183.3, 246.1)), dot(c, vec3(113.5, 271.9, 124.6)))) * 43758.5453) * 2.0 - 1.0;
        float fade = clamp(1.0 - 1.4 * length(fwidth(fp)), 0.0, 1.0); // only where a flake spans more than ~1 pixel: no moire
        normal = normalize(normal + r * flakeStrength * fade * step(0.42, h));
      }`);
  };
  m.customProgramCacheKey = () => 'paint-flake';
  return m;
}

let tyre = null;
/**
 * Tyre rubber with a generated normal map: diagonal sipes and blocks across the tread, raised
 * lettering on the outer sidewall (an invented brand). UVs come from the Blender lathe: u runs round
 * the tyre, v across the profile (outer sidewall at the top of the map, tread in the middle).
 */
function tyreMaterial() {
  if (tyre) return tyre;
  const W = 2048, H = 512;
  const hc = document.createElement('canvas'); hc.width = W; hc.height = H;
  const g = hc.getContext('2d');
  g.fillStyle = '#808080'; g.fillRect(0, 0, W, H);
  // tread (middle band): blocks with diagonal sipes
  const t0 = H * 0.24, t1 = H * 0.76;
  for (let i = 0; i < 160; i++) {
    const x = (i / 160) * W;
    g.fillStyle = '#5a5a5a';
    g.save(); g.translate(x, (t0 + t1) / 2); g.rotate(0.5);
    g.fillRect(-2, -(t1 - t0) * 0.32, 3, (t1 - t0) * 0.64); g.restore();
    if (i % 2 === 0) { g.fillStyle = '#6a6a6a'; g.fillRect(x, t0 + 6, 2, (t1 - t0) * 0.12); g.fillRect(x, t1 - 6 - (t1 - t0) * 0.12, 2, (t1 - t0) * 0.12); }
  }
  // outer sidewall (top band): raised lettering and a rim-guard ring
  const color = document.createElement('canvas'); color.width = W; color.height = H;
  const cg = color.getContext('2d'); cg.fillStyle = '#141416'; cg.fillRect(0, 0, W, H);
  for (const [ctx, fill] of [[g, '#b8b8b8'], [cg, '#2a2b2e']]) {
    ctx.fillStyle = fill; ctx.font = '700 46px Arial, sans-serif'; ctx.textBaseline = 'middle';
    for (const x0 of [40, W / 2 + 40]) { ctx.fillText('ARCLINE', x0, H * 0.09); ctx.font = '600 30px Arial, sans-serif'; ctx.fillText('TRACK·R   315/30 ZR21   M+S', x0 + 260, H * 0.095); ctx.font = '700 46px Arial, sans-serif'; }
  }
  g.fillStyle = '#9a9a9a'; g.fillRect(0, H * 0.165, W, 4);
  // height map -> tangent-space normal map
  const src = g.getImageData(0, 0, W, H).data;
  const out = g.createImageData(W, H), d = out.data, k = 2.2;
  const hgt = (x, y) => src[(((y + H) % H) * W + ((x + W) % W)) * 4] / 255;
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const dx = (hgt(x + 1, y) - hgt(x - 1, y)) * k, dy = (hgt(x, y + 1) - hgt(x, y - 1)) * k;
    const inv = 1 / Math.hypot(dx, dy, 1), o = (y * W + x) * 4;
    d[o] = (-dx * inv * 0.5 + 0.5) * 255; d[o + 1] = (dy * inv * 0.5 + 0.5) * 255; d[o + 2] = (inv * 0.5 + 0.5) * 255; d[o + 3] = 255;
  }
  const nc = document.createElement('canvas'); nc.width = W; nc.height = H; nc.getContext('2d').putImageData(out, 0, 0);
  const nmap = new THREE.CanvasTexture(nc), cmap = new THREE.CanvasTexture(color);
  for (const t of [nmap, cmap]) { t.flipY = false; t.wrapS = THREE.RepeatWrapping; t.anisotropy = 4; }
  cmap.colorSpace = THREE.SRGBColorSpace;
  tyre = new THREE.MeshPhysicalMaterial({ name: 'Tyre', map: cmap, normalMap: nmap, normalScale: new THREE.Vector2(1.2, 1.2), roughness: 0.82, metalness: 0, sheen: 0.2, sheenRoughness: 0.8, envMapIntensity: 0.6 });
  return tyre;
}
/** 2x2 twill carbon weave: a small canvas tile, repeated per UV unit (UVs are cube-projected at 25 cm). */
function carbonMaterial() {
  if (carbon) return carbon;
  const N = 256, T = 16, c = document.createElement('canvas'); c.width = c.height = N;
  const g = c.getContext('2d'), k = N / T;
  for (let i = 0; i < T; i++) for (let j = 0; j < T; j++) {
    const warp = ((i + j) >> 1) % 2 === 0;          // twill: diagonal steps of two
    const grd = warp ? g.createLinearGradient(i * k, 0, (i + 1) * k, 0) : g.createLinearGradient(0, j * k, 0, (j + 1) * k);
    grd.addColorStop(0, '#0b0c0e'); grd.addColorStop(0.5, warp ? '#2b2e33' : '#1c1e22'); grd.addColorStop(1, '#0b0c0e');
    g.fillStyle = grd; g.fillRect(i * k, j * k, k, k);
  }
  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping; tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = 4;
  carbon = new THREE.MeshPhysicalMaterial({ name: 'Carbon', map: tex, roughness: 0.32, metalness: 0.25, clearcoat: 1, clearcoatRoughness: 0.06 });
  return carbon;
}
function mapMat(m, mats) {
  const n = m.name || '';
  if (n === 'Paint' && mats.paint) return mats.paint;
  if (n === 'Glass' && mats.glass) return mats.glass;
  if (n === 'Chrome' && mats.chrome) return mats.chrome;
  if (n === 'Trim' && mats.trim) return mats.trim;
  if (n === 'RimPaint' && mats.rim) return mats.rim;
  if (n === 'Caliper' && mats.caliper) return mats.caliper;
  if (n === 'Carbon') return carbonMaterial();
  if (n === 'Tyre') return tyreMaterial();
  const key = n + (m.color ? m.color.getHexString() : '');
  if (!lustre.has(key)) {
    // Same glossy clear-coat finish as the car paint.
    const p = new THREE.MeshPhysicalMaterial({
      name: n, color: m.color, roughness: Math.min(m.roughness ?? 0.4, n === 'Tyre' ? 0.9 : 0.45), metalness: m.metalness ?? 0.1,
      emissive: m.emissive, emissiveIntensity: m.emissive && m.emissive.getHex() ? 1.4 : 1,
      clearcoat: n === 'Tyre' || n === 'Teak' || n === 'DeckGrey' ? 0 : 0.8, clearcoatRoughness: 0.12,
      envMapIntensity: 1.8,
    });
    lustre.set(key, p);
  }
  return lustre.get(key);
}

function dress(root, mats) {
  root.traverse((o) => {
    if (!o.isMesh) return;
    o.material = Array.isArray(o.material) ? o.material.map((m) => mapMat(m, mats)) : mapMat(o.material, mats);
    o.castShadow = true;
  });
}

/**
 * Real-world size: the models are authored around the car's wheel layout, so aircraft and boats are
 * scaled up to the real size of their class (s) and lifted (lift, m) so they still sit on the gear /
 * float on the same waterline. Fighter-class jet ~15.7 m, light twin helicopter ~12.5 m, rescue
 * trimaran ~10 m, offshore catamaran ~11.5 m, flybridge yacht ~18 m.
 */
export const REAL_SIZE = {
  air_fighter: { s: 1.9, lift: 0.55 }, air_delta: { s: 1.9, lift: 0.3 }, air_helicopter: { s: 1.5, lift: 0.1 }, air_airliner: { s: 2.8, lift: 3.32 },
  boat_fire: { s: 1.5, lift: 0.1 }, boat_speed: { s: 1.55, lift: 0.11 }, boat_yacht: { s: 2.0, lift: 0.2 },
};

/** Scale and lift every direct child of a vehicle group (node level, so breakable parts keep their size when they fly off). */
export function applyRealSize(group, key) {
  const r = REAL_SIZE[key];
  if (!r || group.userData.realSized) return;
  for (const c of group.children) {
    if (c.isPoints) continue; // spray / water-jet particles live in world space
    c.position.multiplyScalar(r.s); c.position.y += r.lift; c.scale.multiplyScalar(r.s);
  }
  group.userData.realSized = r.s;
}

/** A whole vehicle body: { group, parts, nodes } with every top-level object a direct child of group. */
export function glbKit(name, mats) {
  const src = cache[name];
  if (!src) return null;
  const scene = src.clone(true);
  dress(scene, mats);
  const group = new THREE.Group();
  const parts = [], nodes = {};
  for (const c of [...scene.children]) {
    nodes[c.name] = c;
    if (c.name.startsWith('tpl_')) continue; // templates (e.g. detailed wheels) are cloned by the game
    group.add(c);
    if (c.name.startsWith('brk_')) parts.push(c);
  }
  if (name.startsWith('air_')) applyRealSize(group, name);
  return { group, parts, nodes, glb: true };
}

/** Mecha armour: swap each placeholder block (by its sculpt key) for the modelled piece + its detail.
 *  Pieces named '<key>@<look>' are per-car looks; setMechaLook() switches between them. */
let mechaState = null;
export function applyMechaGlb(root, mats) {
  const src = cache.mecha_parts;
  if (!src) return 0;
  const byName = {};
  src.traverse((o) => { byName[o.name] = o; });
  const targets = [];
  root.traverse((o) => { const key = o.isMesh && o.geometry?.userData?.sculpt?.opts?.key; if (key && byName[key]?.isMesh) targets.push([o, key]); });
  mechaState = { byName, targets, mats, look: null };
  setMechaLook('');
  return targets.length;
}

export function setMechaLook(look) {
  const st = mechaState;
  if (!st || st.look === look) return;
  st.look = look;
  for (const [mesh, key] of st.targets) {
    const piece = (look && st.byName[`${key}@${look}`]?.isMesh) ? st.byName[`${key}@${look}`] : st.byName[key];
    mesh.geometry = piece.geometry;
    for (const c of [...mesh.children]) if (c.userData.glbDetail) mesh.remove(c);
    for (const c of piece.children) {
      if (!c.name.includes('__')) continue;
      const d = c.clone(true);
      d.userData.glbDetail = true;
      dress(d, st.mats);
      mesh.add(d);
    }
  }
}
