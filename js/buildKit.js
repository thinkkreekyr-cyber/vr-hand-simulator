import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

/** Small helper for building sites: collects boxes / cylinders per material and merges them into one mesh each. */
export class Kit {
  constructor(scene, x = 0, z = 0) { this.g = new THREE.Group(); this.g.position.set(x, 0, z); this.g.frustumCulled = false; this.by = new Map(); scene.add(this.g); }
  add(mat, geo, x = 0, y = 0, z = 0, ry = 0, rx = 0, rz = 0) {
    const g = geo.index ? geo.toNonIndexed() : geo;
    if (rx || rz) g.applyMatrix4(new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(rx, 0, rz)));
    if (ry) g.rotateY(ry);
    g.translate(x, y, z);
    (this.by.get(mat) || this.by.set(mat, []).get(mat)).push(g); return this;
  }
  box(mat, w, h, d, x, y, z, ry = 0, rx = 0, rz = 0) { return this.add(mat, new THREE.BoxGeometry(w, h, d), x, y, z, ry, rx, rz); }
  cyl(mat, r0, r1, h, x, y, z, seg = 18, ry = 0, rx = 0, rz = 0) { return this.add(mat, new THREE.CylinderGeometry(r1, r0, h, seg), x, y, z, ry, rx, rz); }
  done(shadow = true) {
    for (const [m, l] of this.by) { const o = new THREE.Mesh(mergeGeometries(l, false), m); o.castShadow = shadow; o.receiveShadow = true; this.g.add(o); for (const g of l) g.dispose(); }
    this.by.clear(); return this.g;
  }
}
export const steel = (color = '#64748b', rough = 0.45, metal = 0.75) => new THREE.MeshStandardMaterial({ color, roughness: rough, metalness: metal });
export const glow = (color, k = 1.8) => new THREE.MeshStandardMaterial({ color, emissive: color, emissiveIntensity: k, roughness: 0.4 });

export function canvasTex(w, h, draw, repeat = null) {
  const c = document.createElement('canvas'); c.width = w; c.height = h; draw(c.getContext('2d'), w, h);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4;
  if (repeat) { t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(...repeat); }
  return t;
}
let hazard;
export const hazardMat = () => hazard ||= new THREE.MeshStandardMaterial({ roughness: 0.6, map: canvasTex(64, 64, (g) => { g.fillStyle = '#facc15'; g.fillRect(0, 0, 64, 64); g.fillStyle = '#111827'; for (let i = -1; i < 3; i++) { g.beginPath(); g.moveTo(i * 32, 64); g.lineTo(i * 32 + 16, 64); g.lineTo(i * 32 + 80, 0); g.lineTo(i * 32 + 64, 0); g.fill(); } }, [2, 1]) });

export function signMesh(title, sub, color = '#f97316', w = 14) {
  const t = canvasTex(768, 192, (g) => {
    g.fillStyle = '#0b1220'; g.fillRect(0, 0, 768, 192); g.strokeStyle = color; g.lineWidth = 8; g.strokeRect(8, 8, 752, 176);
    g.textAlign = 'center'; g.fillStyle = color; let s = 78; do { g.font = `900 ${s}px Arial`; s -= 4; } while (g.measureText(title).width > 700); g.fillText(title, 384, 104);
    g.fillStyle = '#e2e8f0'; s = 36; do { g.font = `700 ${s}px Arial`; s -= 2; } while (g.measureText(sub).width > 700); g.fillText(sub, 384, 158);
  });
  const m = new THREE.Mesh(new THREE.PlaneGeometry(w, w / 4), new THREE.MeshBasicMaterial({ map: t, side: THREE.DoubleSide })); return m;
}
/** Sign on two posts, facing the given yaw (0 = towards +z). */
export function postSign(kit, title, sub, color, x, z, yaw = 0, w = 14, y = 7.5) {
  const m = signMesh(title, sub, color, w); m.position.set(x, y, z); m.rotation.y = yaw; kit.g.add(m);
  const mat = (kit._post ||= steel('#475569')); const c = Math.cos(yaw), s = Math.sin(yaw);
  for (const k of [-1, 1]) kit.cyl(mat, 0.16, 0.16, y, x + c * k * w * 0.42 - s * 0.15, y / 2, z - s * k * w * 0.42 - c * 0.15, 8);
}
