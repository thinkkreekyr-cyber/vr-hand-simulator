import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { glbKit, applyRealSize, hasGlb, enhancePaint } from './vehicleGlb.js';
import { CAR_LAYOUT } from './vehicleModels.js';
import { setMechaLook } from './vehicleGlb.js';

/**
 * Cheap copies of the real vehicle models for everyone else in the world (other players, police, racers,
 * ghosts): each model is merged once into one mesh per material and the geometry is shared by every copy.
 * Origin and axes match the player's rig: forward is -z, ground about y = -0.56.
 */
const CAR = { gt: 'car_gt', truck: 'car_pickup', supercar: 'car_hyper', semi: 'car_semi' };
const JET = { fighter: 'air_fighter', delta: 'air_delta', airliner: 'air_airliner', helicopter: 'air_helicopter' };
const BOAT = { fire: 'boat_fire', speed: 'boat_speed', yacht: 'boat_yacht' };
const cache = new Map();
const shared = {
  glass: new THREE.MeshPhysicalMaterial({ name: 'Glass', color: '#0b1220', roughness: 0.06, metalness: 0.2, transparent: true, opacity: 0.72, envMapIntensity: 2 }),
  chrome: new THREE.MeshStandardMaterial({ name: 'Chrome', color: '#e5e7eb', roughness: 0.12, metalness: 1, envMapIntensity: 2 }),
  trim: new THREE.MeshStandardMaterial({ name: 'Trim', color: '#111827', roughness: 0.6, metalness: 0.2 }),
  rim: new THREE.MeshStandardMaterial({ name: 'RimPaint', color: '#9ca3af', roughness: 0.25, metalness: 0.9 }),
  caliper: new THREE.MeshStandardMaterial({ name: 'Caliper', color: '#ef4444', roughness: 0.4 }),
};
const PAINT = new THREE.MeshStandardMaterial({ name: 'Paint' }); // placeholder swapped for each copy's own colour

function bake(root, { lite = false } = {}) {
  root.updateMatrixWorld(true);
  const inv = root.matrixWorld.clone().invert(), by = new Map(), m4 = new THREE.Matrix4();
  const walk = (o) => {
    if (o !== root && !o.visible) return;
    if (/^int_|^tpl_brake/.test(o.name) || o.isPoints || o.isLight) return;
    if (lite && /^detail_|chunk_detail/.test(o.name)) return;
    if (o.isMesh && o.geometry?.attributes?.position && !Array.isArray(o.material) && !(o.material.transparent && o.material.opacity < 0.05)) {
      let g = o.geometry.index ? o.geometry.toNonIndexed() : o.geometry.clone();
      for (const n of Object.keys(g.attributes)) if (!['position', 'normal', 'uv'].includes(n)) g.deleteAttribute(n);
      if (!g.attributes.normal) g.computeVertexNormals();
      if (!g.attributes.uv) g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(g.attributes.position.count * 2), 2));
      for (const n of ['position', 'normal', 'uv']) { // quantised attributes would not merge
        const a = g.attributes[n];
        if (!(a.array instanceof Float32Array) || a.isInterleavedBufferAttribute) {
          const f = new Float32Array(a.count * a.itemSize);
          for (let i = 0; i < a.count; i++) for (let c = 0; c < a.itemSize; c++) f[i * a.itemSize + c] = a.getComponent(i, c);
          g.setAttribute(n, new THREE.BufferAttribute(f, a.itemSize));
        }
      }
      g.morphAttributes = {}; g.clearGroups();
      g.applyMatrix4(m4.multiplyMatrices(inv, o.matrixWorld));
      if (m4.determinant() < 0) { const p = g.attributes; for (const n of ['position', 'normal', 'uv']) { const a = p[n], s = a.itemSize; for (let i = 0; i < a.count; i += 3) for (let c = 0; c < s; c++) { const t = a.array[(i + 1) * s + c]; a.array[(i + 1) * s + c] = a.array[(i + 2) * s + c]; a.array[(i + 2) * s + c] = t; } } }
      (by.get(o.material) || by.set(o.material, []).get(o.material)).push(g);
    }
    for (const c of o.children) walk(c);
  };
  walk(root);
  const out = [], box = new THREE.Box3();
  for (const [mat, list] of by) {
    const geo = mergeGeometries(list, false); for (const g of list) g.dispose();
    if (!geo) continue;
    geo.computeBoundingBox(); geo.computeBoundingSphere(); box.union(geo.boundingBox);
    out.push({ geo, mat, paint: mat === PAINT || mat.name === 'Paint' });
  }
  return { parts: out, box };
}

function buildSource(kind, id) {
  const mats = { paint: PAINT, ...shared };
  if (kind === 'car') {
    const kit = glbKit(CAR[id] || CAR.gt, mats, { split: false }); if (!kit) return null;
    const L = CAR_LAYOUT[id] || CAR_LAYOUT.gt, P = L.phys;
    for (const [sx, z, rear] of [[-1, -P.Lf], [1, -P.Lf], [-1, P.Lr, 1], [1, P.Lr, 1]]) {
      const t = (rear && kit.nodes.tpl_wheelRear) || kit.nodes.tpl_wheel; if (!t) continue;
      const w = t.clone(true); if (sx < 0) w.rotation.y = Math.PI;
      const h = new THREE.Group(); h.add(w); h.scale.set(...L.wheel); h.position.set(sx * P.track / 2, -0.56 + P.radius, z); kit.group.add(h);
    }
    return kit.group;
  }
  if (kind === 'jet') return glbKit(JET[id] || JET.fighter, mats, { split: false })?.group || null;
  const kit = glbKit(BOAT[id] || BOAT.fire, mats, { split: false });
  if (kit) applyRealSize(kit.group, BOAT[id] || BOAT.fire);
  return kit?.group || null;
}

export function bakedSource(kind, id, lite = false) {
  const key = `${kind}:${id}:${lite ? 1 : 0}`;
  if (!cache.has(key)) { const g = buildSource(kind, id); cache.set(key, g ? bake(g, { lite }) : null); }
  return cache.get(key);
}

/** The mecha rig is built in code, so it is baked from the player's own rig (posed standing) in three pieces: body + two legs. */
export function bakedMecha(driving, look) {
  const key = `mecha:${look}`;
  if (cache.has(key)) return cache.get(key);
  const root = driving.mechaGroup; if (!root) return null;
  const cur = { gt: '', truck: 'hauler', semi: 'titan', supercar: 'blade' }[driving.carModel] || '';
  setMechaLook(look);
  const s = root.scale.clone(), vis = root.visible; root.scale.setScalar(1); root.visible = true;
  const hips = [driving.mechaLegs.left.hipPivot, driving.mechaLegs.right.hipPivot], rot = [];
  root.traverse((o) => { if (/Pivot/i.test(o.name) || hips.includes(o)) rot.push([o, o.rotation.clone()]); });
  for (const sd of ['left', 'right']) { const l = driving.mechaLegs[sd]; for (const pv of [l.hipPivot, l.kneePivot, l.anklePivot]) { rot.push([pv, pv.rotation.clone()]); pv.rotation.set(0, 0, 0); } }
  root.updateMatrixWorld(true);
  const paint = driving.bodyPaintMat, inv = root.matrixWorld.clone().invert();
  const legs = hips.map((h) => { const b = bake(h); const m = new THREE.Matrix4().multiplyMatrices(inv, h.matrixWorld); return { ...b, at: new THREE.Vector3().setFromMatrixPosition(m) }; });
  const hv = hips.map((h) => h.visible); hips.forEach((h) => { h.visible = false; });
  const body = bake(root);
  hips.forEach((h, i) => { h.visible = hv[i]; });
  for (const b of [body, ...legs]) for (const q of b.parts) q.paint = q.mat === paint;
  for (const [o, r] of rot) o.rotation.copy(r);
  root.scale.copy(s); root.visible = vis; root.updateMatrixWorld(true);
  setMechaLook(cur);
  const res = { body, legs }; cache.set(key, res); return res;
}

const paintPool = new Map();
/** Shared paint per colour so 20 cars of one colour use one material. */
function paintFor(color, opacity) {
  const k = `${color}|${opacity}`;
  if (!paintPool.has(k)) {
    const m = new THREE.MeshPhysicalMaterial({ name: 'Paint', color, roughness: 0.3, metalness: 0.5, clearcoat: 0.9, clearcoatRoughness: 0.08, envMapIntensity: 1.6 });
    paintPool.set(k, m);
  }
  return paintPool.get(k);
}

/** One copy of a model as a Group. opts: { color, lite, ghost } */
export function spawnModel(kind, id, { color = '#64748b', lite = false, ghost = null } = {}) {
  const src = bakedSource(kind, id, lite), g = new THREE.Group();
  g.userData.box = src?.box || new THREE.Box3(new THREE.Vector3(-1, -0.56, -2.2), new THREE.Vector3(1, 0.8, 2.2));
  addParts(g, src, color, ghost);
  if (!src) { const m = new THREE.Mesh(new THREE.BoxGeometry(1.9, 1.1, 4.4), paintFor(color)); g.add(m); }
  return g;
}
export function spawnMecha(driving, look, { color = '#64748b' } = {}) {
  const src = bakedMecha(driving, look), g = new THREE.Group(); if (!src) return g;
  addParts(g, src.body, color, null);
  g.userData.legs = src.legs.map((l) => { const h = new THREE.Group(); h.position.copy(l.at); addParts(h, l, color, null); g.add(h); return h; });
  g.userData.box = src.body.box;
  return g;
}
function addParts(g, src, color, ghost) {
  for (const p of src?.parts || []) {
    const m = new THREE.Mesh(p.geo, ghost || (p.paint ? paintFor(color) : p.mat));
    m.castShadow = !ghost; m.userData.paint = p.paint; g.add(m);
  }
}
export function recolor(group, color) { group.traverse((o) => { if (o.isMesh && o.userData.paint) o.material = paintFor(color); }); }
export { hasGlb, enhancePaint };
