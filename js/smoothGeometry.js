import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { mergeVertices } from 'three/addons/utils/BufferGeometryUtils.js';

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
  return g.clone();
}

/**
 * sculptBox(w, h, d, opts): a densely subdivided, rounded box that is then shaped like a
 * real body panel. It always stays inside the same w × h × d footprint as the box it
 * replaces, so part sockets, crash detachment and reassembly are unaffected.
 *
 * Axes: x = width (left/right), y = height, z = length (−z is the front of the vehicle).
 * opts (all optional, 0 = off):
 *   radius     corner rounding as a fraction of the smallest side (default 0.35)
 *   crown      top surface bulges up in the middle (fraction of h)
 *   tumble     top narrower than bottom, like a car cabin (fraction of w)
 *   taperFront / taperRear   ends narrower in x (fraction of w)
 *   noseDrop   front of the top surface slopes down (fraction of h)
 *   wrap       ends curve in z like a wrap-around bumper (+ = back, for front parts; − = forward)
 *   bulgeX     whole panel bows outward in x by this many metres (side = sign)
 *   bulgeZ     whole panel bows forward/back in z (glass, chest plates), metres
 *   airfoil    thin aerofoil profile across z (wings, fins); value = min edge thickness ratio
 *   airfoilAxis 'y' (default: wing, thickness in y) or 'x' (vertical fin, thickness in x)
 *   sweep      top of the part leans back in z by this many metres (fins)
 *   bottomTaper  bottom narrower than top in x and z (limbs, armour), fraction
 *   side       +1 / −1 for which way bulgeX bows (left parts pass −1)
 */
export function sculptBox(w = 1, h = 1, d = 1, opts = {}) {
  const o = { radius: 0.35, crown: 0, tumble: 0, taperFront: 0, taperRear: 0, noseDrop: 0, wrap: 0,
    bulgeX: 0, bulgeZ: 0, airfoil: 0, airfoilAxis: 'y', sweep: 0, bottomTaper: 0, side: 1, ...opts };
  const seg = (s) => THREE.MathUtils.clamp(Math.round(s / 0.14), 3, 14);
  let g = new THREE.BoxGeometry(w, h, d, seg(w), seg(h), seg(d));
  const hw = w / 2, hh = h / 2, hd = d / 2;
  const r = Math.min(w, h, d) * 0.5 * THREE.MathUtils.clamp(o.radius, 0, 0.98);
  const pos = g.attributes.position;
  const v = new THREE.Vector3(), inner = new THREE.Vector3();

  for (let i = 0; i < pos.count; i++) {
    v.fromBufferAttribute(pos, i);
    // 1. Round every edge and corner: push the point onto a sphere around the inner box.
    if (r > 0) {
      inner.set(
        THREE.MathUtils.clamp(v.x, -hw + r, hw - r),
        THREE.MathUtils.clamp(v.y, -hh + r, hh - r),
        THREE.MathUtils.clamp(v.z, -hd + r, hd - r)
      );
      const off = v.clone().sub(inner);
      if (off.lengthSq() > 1e-12) v.copy(inner).add(off.setLength(r));
    }

    const u = v.x / hw;          // −1..1 across width
    const t = v.y / hh;          // −1..1 bottom..top
    const s = v.z / hd;          // −1 front .. +1 rear
    const top = (t + 1) / 2;     // 0 bottom .. 1 top
    const front = (1 - s) / 2;   // 1 at front .. 0 at rear

    // 2. Thin aerofoil profile (wings and fins): thick 30% back from the leading edge.
    if (o.airfoil > 0) {
      const c = 1 - front;       // chord 0 leading .. 1 trailing
      const prof = Math.max(o.airfoil, 1.25 * Math.sqrt(Math.max(c, 0)) * (1 - c) + 0.08 * (1 - c));
      const k = Math.min(1, prof / 0.62);
      if (o.airfoilAxis === 'x') v.x *= k; else v.y *= k;
    }

    // 3. Width shaping: cabin tumblehome, tapered nose/tail, tapered bottoms.
    let sx = 1;
    if (o.tumble) sx *= 1 - o.tumble * Math.max(0, top - 0.35) / 0.65;
    if (o.taperFront) sx *= 1 - o.taperFront * Math.pow(Math.max(0, -s), 2);
    if (o.taperRear) sx *= 1 - o.taperRear * Math.pow(Math.max(0, s), 2);
    if (o.bottomTaper) sx *= 1 - o.bottomTaper * (1 - top);
    v.x *= sx;
    if (o.bottomTaper) v.z *= 1 - o.bottomTaper * 0.6 * (1 - top);

    // 4. Height shaping: crowned top, sloping nose.
    if (o.crown && t > -0.2) v.y += o.crown * h * (1 - u * u) * (1 - 0.6 * s * s) * Math.max(0, (t + 0.2) / 1.2);
    if (o.noseDrop && t > 0) v.y -= o.noseDrop * h * Math.pow(front, 2) * t;

    // 5. Length shaping: wrap-around ends, forward/back bow, swept fins.
    if (o.wrap) v.z += o.wrap * d * u * u; // +wrap: ends curve back (front bumper), −wrap: forward (rear)
    if (o.bulgeZ) v.z += o.bulgeZ * (1 - u * u) * (1 - 0.5 * t * t);
    if (o.sweep) v.z += o.sweep * top;

    // 6. Side panels bow outward (doors, fenders, armour plates).
    if (o.bulgeX) v.x += o.side * o.bulgeX * (1 - s * s) * (1 - 0.7 * t * t);

    pos.setXYZ(i, v.x, v.y, v.z);
  }

  // Weld the seams so lighting flows smoothly across the whole panel.
  g.deleteAttribute('normal');
  g.deleteAttribute('uv');
  g = mergeVertices(g, 1e-5);
  g.computeVertexNormals();
  g.userData.sculpt = { w, h, d, opts: { ...opts } };
  return g;
}
