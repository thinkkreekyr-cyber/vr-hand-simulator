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

/** Paint designs, drawn in the vehicle's own frame (x across, y up, -z forward) so they line up over every panel. */
const LIVERY_GLSL = `varying vec3 vRig; uniform float livery; uniform vec3 livCol;
float lh(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float ln(vec2 p){ vec2 i = floor(p), f = fract(p); f = f*f*(3.-2.*f); return mix(mix(lh(i), lh(i+vec2(1,0)), f.x), mix(lh(i+vec2(0,1)), lh(i+vec2(1,1)), f.x), f.y); }
float liveryMask(vec3 p, float k){
  if (k < .5) return 0.;
  float ax = abs(p.x), w = fwidth(p.x) + fwidth(p.z) + fwidth(p.y) + .002;
  if (k < 1.5) return smoothstep(w, -w, abs(ax - .27) - .14);                                              // twin racing stripes
  if (k < 2.5) return smoothstep(-w, w, .3 + p.z * .07 - p.y);                                             // two-tone, rising line
  if (k < 3.5) { vec2 q = vec2(p.z, ax < .75 ? p.x : p.y) * 5.2; vec2 r = vec2(1., 1.732), h = r * .5; vec2 a = mod(q, r) - h, b = mod(q - h, r) - h; vec2 g = dot(a, a) < dot(b, b) ? a : b; vec2 id = q - g; float e = max(abs(g.x), dot(abs(g), vec2(.5, .866))); return step(.45, lh(floor(id * 3.1))) * smoothstep(.47, .43, e) * smoothstep(-1.6, 1.2, p.z); } // hex fade
  if (k < 4.5) { vec2 q = floor(vec2(p.z, p.y * 1.3 + p.x) * 5.); return step(.52, ln(q * .42) * .75 + lh(q) * .25); }                    // digital camo
  if (k < 5.5) { vec2 q = floor(vec2(p.x, p.z) * 4.4); return mod(q.x + q.y, 2.) * smoothstep(.25, .3, p.z * .5 - .15); }                 // checkered tail
  if (k < 6.5) { float n = ln(vec2(p.z * 1.1, (p.y + ax) * 4.)) * 1.5 + ln(vec2(p.z * 2.6, (p.y - ax) * 8.)) * .6; return smoothstep(-.06, .06, n - (p.z + 2.1) * .62); } // flames
  if (k < 7.5) { vec2 q = vec2(p.z + p.x * .4, p.y + p.x * .6); float n = ln(q * 1.3) * .6 + ln(q * 3.1 + 7.) * .4; float s = step(.992, lh(floor(vec2(p.z * 34. + p.y * 9., p.x * 34. + p.y * 21.)))); return clamp(smoothstep(.42, .8, n) * .85 + s, 0., 1.); } // nebula
  vec2 q = vec2(p.z, ax + p.y) * 3.; vec2 i = floor(q), f = fract(q) - .5; float t = lh(i) < .5 ? abs(f.x) : abs(f.y); if (lh(i + 9.) < .3) t = abs(length(f) - .22); return smoothstep(.055, .03, t); // glowing circuit
}`;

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
  m.userData.livery = { value: 0 }; m.userData.color2 = { value: new THREE.Color('#ffffff') }; m.userData.rigInv = { value: new THREE.Matrix4() };
  m.onBeforeCompile = (sh) => {
    sh.uniforms.flakeStrength = m.userData.flake; sh.uniforms.livery = m.userData.livery; sh.uniforms.livCol = m.userData.color2; sh.uniforms.rigInv = m.userData.rigInv;
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vFlakePos;\nvarying vec3 vRig;\nuniform mat4 rigInv;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvFlakePos = position;\nvRig = (rigInv * modelMatrix * vec4(position, 1.0)).xyz;');
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', `#include <common>
varying vec3 vFlakePos;
uniform float flakeStrength;
${LIVERY_GLSL}`)
      .replace('#include <color_fragment>', '#include <color_fragment>\nfloat livK = liveryMask(vRig, livery);\ndiffuseColor.rgb = mix(diffuseColor.rgb, livCol, livK);')
      .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\nif (livery > 7.5) totalEmissiveRadiance += livCol * livK * 1.8;')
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
  m.customProgramCacheKey = () => 'paint-flake-livery';
  return m;
}

/** Paint for another player's car: their colour, design and second colour, in their own frame. */
export function makeLiveryPaint(color, livery = 0, color2 = '#ffffff') {
  const m = enhancePaint({ name: 'Paint', color: new THREE.Color(color) });
  m.userData.livery.value = livery; m.userData.color2.value.set(color2);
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
export function glbKit(name, mats, { split = true } = {}) {
  const src = cache[name];
  if (!src) return null;
  const scene = src.clone(true);
  dress(scene, mats);
  const group = new THREE.Group();
  const parts = [], nodes = {};
  const details = [];
  for (const c of [...scene.children]) {
    nodes[c.name] = c;
    if (c.name.startsWith('tpl_')) continue; // templates (e.g. detailed wheels) are cloned by the game
    group.add(c);
    if (c.name.startsWith('brk_')) parts.push(c);
    else if (split && c.isMesh && c.name.startsWith('detail_')) details.push(c);
  }
  // Fine destruction: the merged detail meshes (bolts, vents, lights, trim...) are split back into their
  // separate pieces, grouped into ~70 small chunks per vehicle, and every chunk can break off on its own.
  const total = details.reduce((a, m) => a + m.geometry.attributes.position.count, 0) || 1;
  for (const m of details) {
    const share = Math.round(70 * m.geometry.attributes.position.count / total);
    const chunks = splitIntoChunks(m, THREE.MathUtils.clamp(share, 3, 28));
    if (chunks.length < 2) continue;
    group.remove(m);
    for (const ch of chunks) { group.add(ch); parts.push(ch); }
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

/** Split a mesh into its loose pieces (vertices welded by position), then cluster nearby pieces on a
 *  grid until there are at most maxChunks. Each chunk is its own mesh, pivoted at its centre. */
export function splitIntoChunks(mesh, maxChunks) {
  const g = mesh.geometry, pos = g.attributes.position, n = pos.count;
  const idx = g.index ? g.index.array : Uint32Array.from({ length: n }, (_, i) => i);
  const parent = new Int32Array(n); for (let i = 0; i < n; i++) parent[i] = i;
  const find = (a) => { while (parent[a] !== a) { parent[a] = parent[parent[a]]; a = parent[a]; } return a; };
  const uni = (a, b) => { a = find(a); b = find(b); if (a !== b) parent[a] = b; };
  const weld = new Map();
  for (let i = 0; i < n; i++) {
    const k = `${Math.round(pos.getX(i) * 1e4)},${Math.round(pos.getY(i) * 1e4)},${Math.round(pos.getZ(i) * 1e4)}`;
    const j = weld.get(k); if (j === undefined) weld.set(k, i); else uni(i, j);
  }
  for (let t = 0; t < idx.length; t += 3) { uni(idx[t], idx[t + 1]); uni(idx[t + 1], idx[t + 2]); }
  // islands -> centroid
  const isl = new Map();
  for (let t = 0; t < idx.length; t += 3) {
    const r = find(idx[t]); let e = isl.get(r);
    if (!e) isl.set(r, (e = { tris: [], x: 0, y: 0, z: 0, c: 0 }));
    e.tris.push(t); const v = idx[t]; e.x += pos.getX(v); e.y += pos.getY(v); e.z += pos.getZ(v); e.c++;
  }
  const islands = [...isl.values()];
  if (islands.length < 2) return [];
  g.computeBoundingBox(); const bb = g.boundingBox, span = Math.max(bb.max.x - bb.min.x, bb.max.y - bb.min.y, bb.max.z - bb.min.z);
  let cell = span / 12, groups;
  for (let k = 0; k < 20; k++) {
    groups = new Map();
    for (const e of islands) {
      const key = `${Math.floor(e.x / e.c / cell)},${Math.floor(e.y / e.c / cell)},${Math.floor(e.z / e.c / cell)}`;
      (groups.get(key) || groups.set(key, []).get(key)).push(e);
    }
    if (groups.size <= maxChunks) break;
    cell *= 1.35;
  }
  const attrs = Object.keys(g.attributes);
  const out = [];
  let k = 0;
  for (const list of groups.values()) {
    const map = new Map(), newIdx = [];
    for (const e of list) for (const t of e.tris) for (let q = 0; q < 3; q++) {
      const v = idx[t + q]; let m = map.get(v); if (m === undefined) { m = map.size; map.set(v, m); } newIdx.push(m);
    }
    const geo = new THREE.BufferGeometry(), verts = [...map.keys()];
    for (const a of attrs) {
      const src = g.attributes[a], arr = new src.array.constructor(verts.length * src.itemSize);
      verts.forEach((v, i) => { for (let c = 0; c < src.itemSize; c++) arr[i * src.itemSize + c] = src.array[v * src.itemSize + c]; });
      geo.setAttribute(a, new THREE.BufferAttribute(arr, src.itemSize, src.normalized));
    }
    geo.setIndex(newIdx);
    geo.computeBoundingBox(); const ctr = geo.boundingBox.getCenter(new THREE.Vector3());
    geo.translate(-ctr.x, -ctr.y, -ctr.z);
    const ch = new THREE.Mesh(geo, mesh.material);
    ch.name = `brk_chunk_${mesh.name}_${k++}`;
    ch.quaternion.copy(mesh.quaternion); ch.scale.copy(mesh.scale);
    ch.position.copy(ctr).multiply(mesh.scale).applyQuaternion(mesh.quaternion).add(mesh.position);
    ch.castShadow = mesh.castShadow; ch.receiveShadow = mesh.receiveShadow;
    out.push(ch);
  }
  return out;
}
