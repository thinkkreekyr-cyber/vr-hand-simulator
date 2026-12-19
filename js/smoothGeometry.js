import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';

// Rounded, smooth-shaded replacement for THREE.BoxGeometry used by vehicles, weapons,
// the boss and the hands. Edge radius scales with the part size (capped at 12 cm) so
// small trim pieces get a soft bevel and big panels get gently rounded corners.
// Very thin parts (decals, stripes) stay as plain boxes.
const cache = new Map();
export function smoothBox(w = 1, h = 1, d = 1) {
  const min = Math.min(w, h, d);
  const r = Math.min(min * 0.2, 0.12);
  if (!(r >= 0.004)) return new THREE.BoxGeometry(w, h, d);
  const key = `${w}|${h}|${d}`;
  let g = cache.get(key);
  if (!g) {
    g = new RoundedBoxGeometry(w, h, d, 3, r);
    cache.set(key, g);
  }
  // Clone so callers that translate/rotate/scale the geometry don't affect each other.
  return g.clone();
}
