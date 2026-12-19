import * as THREE from 'three';
import { mergeVertices, mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

/**
 * Curved car bodies built as one smooth lofted shell (cross-sections swept along the car),
 * with wheel arches, a glass canopy, and real panels (doors, hood, bumpers, engine cover,
 * glass, roof) cut from the SAME surface so they sit flush and still detach in crashes.
 * Car space: x = right, y = up (ground at about -0.56), z = back (front of the car is -z).
 */

const AXLE_Z = [-1.31, 1.31];
const WHEEL_R = 0.345, WHEEL_Y = -0.21;
const smooth = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
const lerp = (a, b, t) => a + (b - a) * t;
// piecewise-smooth profile from [z, value] keys
const profile = (keys) => (z) => {
  if (z <= keys[0][0]) return keys[0][1];
  for (let i = 1; i < keys.length; i++) {
    if (z <= keys[i][0]) { const [z0, v0] = keys[i - 1], [z1, v1] = keys[i]; const t = (z - z0) / (z1 - z0); return lerp(v0, v1, t * t * (3 - 2 * t)); }
  }
  return keys[keys.length - 1][1];
};

export const BODY_STYLES = {
  // Front-engine GT coupe: long hood, cabin set back, fastback roof.
  gt: {
    len: [-2.3, 2.3],
    halfW: profile([[-2.3, 0.62], [-2.05, 0.86], [-1.3, 0.92], [0, 0.9], [1.3, 0.93], [2.05, 0.86], [2.3, 0.7]]),
    top: profile([[-2.3, 0.05], [-2.1, 0.28], [-1.4, 0.42], [-0.9, 0.46], [1.2, 0.46], [1.9, 0.5], [2.3, 0.36]]),
    bot: -0.24,
    round: profile([[-2.3, 2.4], [-1.6, 3.2], [0, 3.6], [1.6, 3.2], [2.3, 2.6]]),
    canopy: { z0: -0.95, z1: 1.45, base: 0.42, top: profile([[-0.95, 0.42], [-0.35, 0.96], [0.55, 0.98], [1.45, 0.47]]), halfW: profile([[-0.95, 0.78], [0.2, 0.74], [1.45, 0.66]]) },
    beltY: 0.4,
    panels: { hood: [-2.1, -0.95], door: [-0.72, 0.78], trunk: [1.45, 2.2], bumperF: [-2.3, -1.98], bumperR: [1.98, 2.3] },
  },
  // Mid-engine hypercar: short sloping nose, cab-forward canopy, long vented rear deck, wide haunches.
  supercar: {
    engineRear: true,
    len: [-2.35, 2.35],
    halfW: profile([[-2.35, 0.55], [-2.1, 0.84], [-1.3, 0.93], [0.1, 0.9], [1.25, 1.0], [2.05, 0.94], [2.35, 0.78]]),
    top: profile([[-2.35, -0.02], [-2.05, 0.16], [-1.2, 0.3], [-0.7, 0.36], [0.8, 0.44], [1.8, 0.42], [2.35, 0.32]]),
    bot: -0.27,
    round: profile([[-2.35, 2.2], [-1.4, 3.0], [0, 3.4], [1.4, 3.0], [2.35, 2.4]]),
    canopy: { z0: -0.85, z1: 1.2, base: 0.34, top: profile([[-0.85, 0.34], [-0.2, 0.8], [0.45, 0.82], [1.2, 0.44]]), halfW: profile([[-0.85, 0.72], [0.2, 0.7], [1.2, 0.56]]) },
    beltY: 0.33,
    panels: { hood: [-2.1, -0.85], door: [-0.65, 0.7], trunk: [1.2, 2.25], bumperF: [-2.35, -2.02], bumperR: [2.0, 2.35] },
  },
};

// Lower edge of the body side: rises over each wheel to form a clean arch.
function bottomAt(style, z) {
  let y = style.bot;
  for (const az of AXLE_Z) {
    const dz = Math.abs(z - az);
    const arch = WHEEL_Y + Math.sqrt(Math.max(0, (WHEEL_R + 0.07) ** 2 - dz * dz)) + 0.02;
    if (dz < WHEEL_R + 0.07) y = Math.max(y, arch);
  }
  return y;
}

/** Point on the body surface. u: 0..1 along the car (front->rear); a: angle around (0 = right side, pi/2 = top). */
function bodyPoint(style, u, a, out) {
  const z = lerp(style.len[0], style.len[1], u);
  const hw = style.halfW(z), top = style.top(z), n = style.round(z);
  const c = Math.cos(a), s = Math.sin(a);
  const ex = 2 / n;
  const x = hw * Math.sign(c) * Math.pow(Math.abs(c), ex);
  // upper half follows the roof-line, lower half tucks in towards the (arched) bottom edge
  const yc = style.beltY * 0.5;
  let y;
  if (s >= 0) y = yc + (top - yc) * Math.pow(s, ex);
  else {
    const side = Math.abs(c) > 0.55 ? bottomAt(style, z) : style.bot;
    y = yc + (side - yc) * Math.pow(-s, ex);
  }
  return out.set(x, y, z);
}

function canopyPoint(style, u, a, out) {
  const cp = style.canopy;
  const z = lerp(cp.z0, cp.z1, u);
  const hw = cp.halfW(z) * (0.55 + 0.45 * Math.sin(Math.PI * Math.min(1, u * 1.25)) ** 0.3);
  const top = cp.top(z);
  const c = Math.cos(a), s = Math.sin(a);
  const x = hw * Math.sign(c) * Math.pow(Math.abs(c), 0.75) * (1 - 0.18 * s); // tumblehome
  const y = cp.base + (top - cp.base) * Math.pow(Math.max(0, s), 0.55);
  return out.set(x, y, z);
}

/** Build a surface patch over u in [u0,u1], a in [a0,a1]. offset pushes it outward (panels sit proud). */
function patch(pointFn, style, u0, u1, a0, a1, nu, na, offset = 0) {
  const pos = [], idx = [], p = new THREE.Vector3(), q = new THREE.Vector3(), r = new THREE.Vector3();
  for (let i = 0; i <= nu; i++) {
    const u = lerp(u0, u1, i / nu);
    for (let j = 0; j <= na; j++) {
      const a = lerp(a0, a1, j / na);
      pointFn(style, u, a, p);
      if (offset) {
        pointFn(style, Math.min(1, u + 0.002), a, q).sub(p);
        pointFn(style, u, a + 0.01, r).sub(p);
        const nrm = r.cross(q).normalize(); // outward: panels sit proud, the chassis sits inside
        p.addScaledVector(nrm, offset);
      }
      pos.push(p.x, p.y, p.z);
    }
  }
  const row = na + 1;
  for (let i = 0; i < nu; i++) for (let j = 0; j < na; j++) {
    const k = i * row + j;
    idx.push(k, k + 1, k + row, k + 1, k + row + 1, k + row); // outward-facing
  }
  let g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setIndex(idx);
  g = mergeVertices(g, 1e-5);
  g.computeVertexNormals();
  return g;
}

const zToU = (style, z) => (z - style.len[0]) / (style.len[1] - style.len[0]);
const czToU = (style, z) => (z - style.canopy.z0) / (style.canopy.z1 - style.canopy.z0);

/**
 * Build everything for one style. Returns:
 *  shell:  one smooth closed body (not detachable)
 *  canopy: glass greenhouse base (not detachable)
 *  panels: { key: geometry-in-car-space } for parts that can fly off
 */
export function buildCarBody(styleId) {
  const st = BODY_STYLES[styleId];
  if (!st) return null;
  const P = Math.PI, p = st.panels, OFF = 0.012;
  const zu = (z) => zToU(st, z);
  // Breakable body panels as rectangles in (u along the car, a around it) on the body surface.
  // a: 0 = right side, pi/2 = top, +-pi = left side, -pi/2 = underside.
  const defs = [
    ['hood', zu(p.hood[0]), zu(p.hood[1]), 0.5, P - 0.5],
    ['grille', 0.0, zu(p.hood[0]), 0.25, P - 0.25],
    ['trunkLid', zu(p.trunk[0]), zu(p.trunk[1]), 0.55, P - 0.55],
    ['leftDoor', zu(p.door[0]), zu(p.door[1]), P - 0.55, P + 0.62],
    ['rightDoor', zu(p.door[0]), zu(p.door[1]), -0.62, 0.55],
    ['frontFenderL', zu(p.bumperF[1]), zu(p.door[0]), P - 0.5, P + 0.62],
    ['frontFenderR', zu(p.bumperF[1]), zu(p.door[0]), -0.62, 0.5],
    ['rearFenderL', zu(p.door[1]), zu(p.bumperR[0]), P - 0.55, P + 0.62],
    ['rearFenderR', zu(p.door[1]), zu(p.bumperR[0]), -0.62, 0.55],
    ['sideSkirtL', zu(p.door[0]), zu(p.door[1]), P + 0.62, P + 1.15],
    ['sideSkirtR', zu(p.door[0]), zu(p.door[1]), -1.15, -0.62],
    ['frontBumper', zu(p.bumperF[0]) + 0.03, zu(p.bumperF[1]), -P + 0.7, -0.7],
    ['rearBumper', zu(p.bumperR[0]), zu(p.bumperR[1]) - 0.03, -P + 0.7, -0.7],
    ['frontSplitter', 0.0, zu(p.bumperF[1]) + 0.04, -P + 0.25, -P + 0.7],
    ['rearDiffuser', zu(p.bumperR[0]) - 0.04, 1.0, -0.7, -0.25],
  ];
  const norm = (x) => ((x % (2 * P)) + 2 * P) % (2 * P);
  const inArc = (a, a0, a1) => norm(a - a0) <= (a1 - a0);
  const covered = (u, a) => defs.some(([, u0, u1, a0, a1]) => u >= u0 && u <= u1 && inArc(a, a0, a1));
  const panels = {};
  for (const [key, u0, u1, a0, a1] of defs) {
    const nu = Math.max(4, Math.round((u1 - u0) * 64)), na = Math.max(4, Math.round((a1 - a0) * 9));
    panels[key] = patch(bodyPoint, st, u0, u1, a0, a1, nu, na, OFF);
  }
  // Painted shell = only the parts of the surface NOT covered by a breakable panel,
  // so knocking a panel off really opens the body up.
  const shell = shellExcept(st, covered, 64, 56);
  // Under the skin: an open tub (floor + sills), a tube roll-cage and an engine block.
  // Nothing here is a closed body, so a car that has shed its panels really looks wrecked.
  const frame = buildSkeleton(st);
  const glassDefs = [
    [0.02, czToU(st, -0.3), 0.35, P - 0.35],
    [czToU(st, st.canopy.z1 - 0.62), 0.98, 0.35, P - 0.35],
    [czToU(st, -0.28), czToU(st, st.canopy.z1 - 0.65), 0.75, P - 0.75],
    [czToU(st, -0.3), czToU(st, st.canopy.z1 - 0.6), P - 0.72, P - 0.08],
    [czToU(st, -0.3), czToU(st, st.canopy.z1 - 0.6), 0.08, 0.72],
  ];
  // Canopy = only the pillars and frame around the glass; the glass itself is breakable panels.
  const canopy = canopyExcept(st, (u, a) => glassDefs.some(([u0, u1, a0, a1]) => u >= u0 && u <= u1 && a >= a0 && a <= a1), 36, 40);
  Object.assign(panels, {
    windshield: patch(canopyPoint, st, 0.02, czToU(st, -0.3), 0.35, P - 0.35, 10, 16, 0.006),
    rearWindow: patch(canopyPoint, st, czToU(st, st.canopy.z1 - 0.62), 0.98, 0.35, P - 0.35, 10, 16, 0.006),
    roofCap: patch(canopyPoint, st, czToU(st, -0.28), czToU(st, st.canopy.z1 - 0.65), 0.75, P - 0.75, 12, 10, 0.008),
    leftWindow: patch(canopyPoint, st, czToU(st, -0.3), czToU(st, st.canopy.z1 - 0.6), P - 0.72, P - 0.08, 12, 6, 0.006),
    rightWindow: patch(canopyPoint, st, czToU(st, -0.3), czToU(st, st.canopy.z1 - 0.6), 0.08, 0.72, 12, 6, 0.006),
  });
  return { shell, frame, canopy, panels, style: st };
}

function canopyExcept(st, covered, nu, na) {
  const P = Math.PI, pos = [], idx = [], v = new THREE.Vector3();
  for (let i = 0; i <= nu; i++) for (let j = 0; j <= na; j++) {
    canopyPoint(st, i / nu, 0.02 + ((P - 0.04) * j) / na, v); pos.push(v.x, v.y, v.z);
  }
  const row = na + 1;
  for (let i = 0; i < nu; i++) for (let j = 0; j < na; j++) {
    const uc = (i + 0.5) / nu, ac = 0.02 + ((P - 0.04) * (j + 0.5)) / na;
    if (covered(uc, ac)) continue;
    const k = i * row + j;
    idx.push(k, k + 1, k + row, k + 1, k + row + 1, k + row);
  }
  let g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setIndex(idx);
  g = mergeVertices(g, 1e-5);
  g.computeVertexNormals();
  return g;
}

function tube(a, b, r) {
  const d = new THREE.Vector3().subVectors(b, a), len = d.length();
  const g = new THREE.CylinderGeometry(r, r, len, 6, 1, true);
  g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.normalize()));
  g.translate((a.x + b.x) / 2, (a.y + b.y) / 2, (a.z + b.z) / 2);
  return g;
}

/** Open tub + roll cage + engine block: what is left when the panels are gone. */
function buildSkeleton(st) {
  const P = Math.PI, parts = [], v = (fn, u, a, k = 0.9) => fn(st, u, a, new THREE.Vector3()).multiplyScalar(k);
  // Tub: the lower half of the body, inset, open at the top.
  const tub = patch(bodyPoint, st, 0.05, 0.95, -P + 0.02, -0.02, 30, 18);
  tub.scale(0.92, 0.9, 0.97);
  parts.push(tub);
  // Belt-line rails and crash beams.
  const R = 0.028;
  for (const a of [0.12, P - 0.12]) {
    for (let i = 0; i < 6; i++) parts.push(tube(v(bodyPoint, 0.05 + i * 0.15, a), v(bodyPoint, 0.2 + i * 0.15, a), R));
  }
  for (const u of [0.05, 0.3, 0.72, 0.95]) parts.push(tube(v(bodyPoint, u, 0.12), v(bodyPoint, u, P - 0.12), R));
  // Roll cage: hoops at the A, B and C pillars plus two roof rails.
  for (const u of [0.06, 0.55, 0.95]) {
    let prev = null;
    for (let j = 0; j <= 6; j++) {
      const p = v(canopyPoint, u, 0.06 + (j / 6) * (P - 0.12), 0.94);
      if (prev) parts.push(tube(prev, p, R));
      prev = p;
    }
  }
  for (const a of [0.8, P - 0.8]) parts.push(tube(v(canopyPoint, 0.06, a, 0.94), v(canopyPoint, 0.95, a, 0.94), R));
  // Engine block under the hood (or behind the cabin on the mid-engine supercar).
  const hz = (st.panels.hood[0] + st.panels.hood[1]) / 2;
  const ez = st.engineRear ? (st.panels.trunk[0] + st.panels.trunk[1]) / 2 : hz;
  const eng = new THREE.BoxGeometry(0.62, 0.32, 0.6);
  eng.translate(0, st.beltY * 0.5 - 0.05, ez);
  parts.push(eng);
  for (const g of parts) { if (g.index) continue; }
  const flat = parts.map((g) => (g.index ? g.toNonIndexed() : g));
  for (const g of flat) { for (const k of Object.keys(g.attributes)) if (k !== 'position' && k !== 'normal') g.deleteAttribute(k); if (!g.attributes.normal) g.computeVertexNormals(); }
  return mergeGeometries(flat, false);
}

function shellExcept(st, covered, nu, na) {
  const P = Math.PI, pos = [], idx = [], v = new THREE.Vector3();
  for (let i = 0; i <= nu; i++) for (let j = 0; j <= na; j++) {
    bodyPoint(st, i / nu, -P + (2 * P * j) / na, v); pos.push(v.x, v.y, v.z);
  }
  const row = na + 1;
  for (let i = 0; i < nu; i++) for (let j = 0; j < na; j++) {
    const uc = (i + 0.5) / nu, ac = -P + (2 * P * (j + 0.5)) / na;
    if (covered(uc, ac)) continue;
    const k = i * row + j;
    idx.push(k, k + 1, k + row, k + 1, k + row + 1, k + row);
  }
  let g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setIndex(idx);
  g = mergeVertices(g, 1e-5);
  g.computeVertexNormals();
  return g;
}

// Parts that a real car doesn't shed as separate blocks: hidden while a lofted body is active.
export const LOFT_HIDDEN_PARTS = ['underSkidFront', 'underSkidRear', 'sideStepL', 'sideStepR'];
