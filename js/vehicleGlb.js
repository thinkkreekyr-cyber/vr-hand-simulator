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
function mapMat(m, mats) {
  const n = m.name || '';
  if (n === 'Paint' && mats.paint) return mats.paint;
  if (n === 'Glass' && mats.glass) return mats.glass;
  if (n === 'Chrome' && mats.chrome) return mats.chrome;
  if (n === 'Trim' && mats.trim) return mats.trim;
  const key = n + (m.color ? m.color.getHexString() : '');
  if (!lustre.has(key)) {
    // Same glossy clear-coat finish as the car paint.
    const p = new THREE.MeshPhysicalMaterial({
      name: n, color: m.color, roughness: Math.min(m.roughness ?? 0.4, n === 'Tyre' ? 0.9 : 0.45), metalness: m.metalness ?? 0.1,
      emissive: m.emissive, emissiveIntensity: m.emissive && m.emissive.getHex() ? 1.4 : 1,
      clearcoat: n === 'Tyre' || n === 'Teak' || n === 'DeckGrey' ? 0 : 0.8, clearcoatRoughness: 0.12,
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

/** A whole vehicle body: { group, parts, nodes } with every top-level object a direct child of group. */
export function glbKit(name, mats) {
  const src = cache[name];
  if (!src) return null;
  const scene = src.clone(true);
  dress(scene, mats);
  const group = new THREE.Group();
  const parts = [], nodes = {};
  for (const c of [...scene.children]) {
    group.add(c);
    nodes[c.name] = c;
    if (c.name.startsWith('brk_')) parts.push(c);
  }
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
