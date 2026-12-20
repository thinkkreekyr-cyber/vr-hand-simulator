import * as THREE from 'three';
import { glbKit } from './vehicleGlb.js';
import { sculptBox } from './smoothGeometry.js';

/** Profile with every corner rounded (radius r), so extruded panels read as curved bodywork. */
export function roundedShape(pts, r = 0.18) {
  const sh = new THREE.Shape();
  const n = pts.length;
  const P = (i) => pts[(i + n) % n];
  for (let i = 0; i < n; i++) {
    const [x, y] = P(i), [px, py] = P(i - 1), [nx, ny] = P(i + 1);
    const d1 = Math.hypot(x - px, y - py), d2 = Math.hypot(nx - x, ny - y);
    const rr = Math.min(r, d1 * 0.45, d2 * 0.45);
    const ax = x + ((px - x) / d1) * rr, ay = y + ((py - y) / d1) * rr;
    const bx = x + ((nx - x) / d2) * rr, by = y + ((ny - y) / d2) * rr;
    if (i === 0) sh.moveTo(ax, ay); else sh.lineTo(ax, ay);
    sh.quadraticCurveTo(x, y, bx, by);
  }
  sh.closePath();
  return sh;
}


/**
 * Full, purpose-built bodies (own designs) for the pickup, the semi cab and the hypercar.
 * Car space: forward = -Z, wheels at x = +-0.82, front axle z = -1.31, rear axle z = +1.41,
 * wheel centres y = -0.22, ground y = -0.56. Every mesh pushed to `parts` can break off.
 */

function kit(mats) {
  const { paint, trim, chrome, glass } = mats;
  const dark = new THREE.MeshPhysicalMaterial({ color: '#0b0f17', roughness: 0.45, metalness: 0.3, clearcoat: 0.5, clearcoatRoughness: 0.3 });
  const carbon = new THREE.MeshPhysicalMaterial({ color: '#141821', roughness: 0.3, metalness: 0.5, clearcoat: 1, clearcoatRoughness: 0.12 });
  const lamp = new THREE.MeshStandardMaterial({ color: '#f8fafc', emissive: '#e0f2fe', emissiveIntensity: 1.4 });
  const amber = new THREE.MeshStandardMaterial({ color: '#f59e0b', emissive: '#f59e0b', emissiveIntensity: 0.8 });
  const tail = new THREE.MeshStandardMaterial({ color: '#b91c1c', emissive: '#ef4444', emissiveIntensity: 1.1 });
  const tyre = new THREE.MeshStandardMaterial({ color: '#111318', roughness: 0.95 });
  const g = new THREE.Group();
  const parts = [];
  const box = (w, h, d, mat, x, y, z, rx = 0, ry = 0, rz = 0, breakable = true) => {
    const m = new THREE.Mesh(sculptBox(w, h, d, { radius: 0.55 }), mat);
    m.position.set(x, y, z); m.rotation.set(rx, ry, rz); g.add(m); if (breakable) parts.push(m); return m;
  };
  const cyl = (r1, r2, h, mat, x, y, z, rx = 0, ry = 0, rz = 0, seg = 16, breakable = true) => {
    const m = new THREE.Mesh(new THREE.CylinderGeometry(r1, r2, h, seg), mat);
    m.position.set(x, y, z); m.rotation.set(rx, ry, rz); g.add(m); if (breakable) parts.push(m); return m;
  };
  // Extruded side profile (points in z,y), width w, centred at x
  const prism = (pts, w, mat, x = 0, breakable = true) => {
    const sh = roundedShape(pts, 0.22);
    const bev = Math.min(0.14, w * 0.18);
    const geo = new THREE.ExtrudeGeometry(sh, { depth: Math.max(0.01, w - bev * 2), bevelEnabled: true, bevelSize: bev, bevelThickness: bev, bevelSegments: 5, curveSegments: 8 });
    geo.translate(0, 0, bev); // keep the overall width = w
    geo.rotateY(-Math.PI / 2); geo.translate(x + w / 2, 0, 0); // shape x->z, y->y, extrude across x
    const m = new THREE.Mesh(geo, mat); g.add(m); if (breakable) parts.push(m); return m;
  };
  const dummyWheel = (x, z, r, w) => { // visual-only extra axle wheels
    const wg = new THREE.Group(); wg.position.set(x, -0.56 + r, z);
    const t = new THREE.Mesh(new THREE.CylinderGeometry(r, r, w, 20), tyre); t.rotation.z = Math.PI / 2; wg.add(t);
    const h = new THREE.Mesh(new THREE.CylinderGeometry(r * 0.55, r * 0.55, w + 0.02, 12), chrome); h.rotation.z = Math.PI / 2; wg.add(h);
    g.add(wg); return wg;
  };
  return { g, parts, box, cyl, prism, dummyWheel, mats: { paint, trim, chrome, glass, dark, carbon, lamp, amber, tail, tyre } };
}

/** High-riding pickup: bluff grille, heavy bumper, stacked lamps, crew cab, open bed + tailgate, hitch. */
export function buildPickupBody(mats) {
  const gk = glbKit('car_pickup', mats); if (gk) return gk;
  const K = kit(mats), M = K.mats;
  const yb = -0.05; // body sill height (high ground clearance)
  // Ladder frame rails
  for (const sx of [-0.5, 0.5]) K.box(0.12, 0.16, 5.0, M.dark, sx, -0.2, 0.1, 0, 0, 0, false);
  // Front clip: bluff fascia + tall hood
  K.prism([[-2.42, yb], [-2.42, 0.78], [-2.3, 0.86], [-0.85, 0.92], [-0.75, 0.9], [-0.75, yb]], 1.94, M.paint);
  K.box(1.3, 0.56, 0.06, M.chrome, 0, 0.45, -2.45);                      // grille surround
  K.box(1.18, 0.44, 0.04, M.dark, 0, 0.45, -2.48);                       // grille mesh
  for (let i = 0; i < 3; i++) K.box(1.18, 0.04, 0.03, M.chrome, 0, 0.3 + i * 0.15, -2.5, 0, 0, 0, false);
  for (const sx of [-1, 1]) {                                            // stacked headlamps
    K.box(0.26, 0.17, 0.05, M.lamp, sx * 0.82, 0.62, -2.46);
    K.box(0.26, 0.13, 0.05, M.lamp, sx * 0.82, 0.43, -2.46);
    K.box(0.26, 0.07, 0.05, M.amber, sx * 0.82, 0.29, -2.46);
  }
  K.box(2.08, 0.3, 0.26, M.dark, 0, 0.04, -2.55);                        // heavy-duty bumper
  K.box(0.8, 0.12, 0.2, M.chrome, 0, -0.16, -2.5);                       // skid plate
  // Crew cab (4 doors)
  K.prism([[-0.75, yb], [-0.75, 0.92], [-0.35, 1.62], [0.95, 1.64], [1.0, 1.56], [1.0, yb]], 1.96, M.paint);
  K.prism([[-0.7, 0.98], [-0.38, 1.56], [0.92, 1.58], [0.95, 0.98]], 1.98, M.glass, 0, false);
  for (const z of [-0.05, 0.6]) for (const sx of [-1, 1]) K.box(0.02, 0.9, 0.02, M.dark, sx * 0.99, 0.45, z, 0, 0, 0, false); // door seams
  for (const sx of [-1, 1]) {
    K.box(0.06, 0.22, 0.3, M.dark, sx * 1.12, 1.05, -0.62);              // big mirrors
    K.box(0.18, 0.05, 0.05, M.dark, sx * 1.04, 1.05, -0.62, 0, 0, 0, false);
    K.box(0.1, 0.06, 1.6, M.dark, sx * 1.02, -0.12, 0.1);                // running boards
  }
  // Wide wheel-arch flares
  for (const [z] of [[-1.31], [1.41]]) for (const sx of [-1, 1]) K.box(0.14, 0.12, 1.05, M.dark, sx * 1.0, 0.24, z);
  // Bed: floor, two sides + front wall, hinged tailgate, vertical tail lamps, step bumper + hitch
  K.box(1.8, 0.06, 1.75, M.dark, 0, 0.18, 1.9, 0, 0, 0, false);
  for (const sx of [-1, 1]) K.box(0.08, 0.62, 1.8, M.paint, sx * 0.95, 0.48, 1.9);
  K.box(1.92, 0.62, 0.08, M.paint, 0, 0.48, 1.02);
  const gate = K.box(1.92, 0.6, 0.08, M.paint, 0, 0.48, 2.82);
  K.box(0.5, 0.05, 0.02, M.chrome, 0, 0.62, 2.87, 0, 0, 0, false); gate.name = 'tailgate';
  for (const sx of [-1, 1]) K.box(0.08, 0.5, 0.06, M.tail, sx * 0.95, 0.5, 2.86);
  K.box(2.0, 0.18, 0.24, M.chrome, 0, -0.08, 2.95);                      // step bumper
  K.box(0.12, 0.12, 0.3, M.dark, 0, -0.18, 3.12);                        // hitch receiver
  return { group: K.g, parts: K.parts };
}

/** Conventional semi tractor: long sloped hood, tall grille, sleeper + roof fairing, stacks, tanks, tandem drive. */
export function buildSemiBody(mats) {
  const gk = glbKit('car_semi', mats); if (gk) return gk;
  const K = kit(mats), M = K.mats;
  for (const sx of [-0.48, 0.48]) K.box(0.16, 0.24, 6.6, M.dark, sx, -0.12, 1.0, 0, 0, 0, false); // chassis rails
  // Long hood sloping down to a tall grille
  K.prism([[-2.95, 0.0], [-2.95, 1.42], [-2.85, 1.5], [-0.95, 1.72], [-0.95, 0.0]], 2.0, M.paint);
  K.box(1.18, 1.18, 0.08, M.chrome, 0, 0.84, -3.0);                       // tall radiator grille
  for (let i = 0; i < 9; i++) K.box(1.02, 0.03, 0.04, M.dark, 0, 0.36 + i * 0.12, -3.05, 0, 0, 0, false);
  K.box(2.4, 0.38, 0.34, M.chrome, 0, -0.08, -3.05);                     // reinforced bumper
  for (const sx of [-1, 1]) {
    K.prism([[-2.55, -0.1], [-2.6, 0.5], [-1.9, 0.68], [-0.95, 0.5], [-0.95, -0.1]], 0.42, M.paint, sx * 1.12); // front fenders
    K.box(0.34, 0.16, 0.3, M.lamp, sx * 1.12, 0.52, -2.66, 0, sx * 0.5, 0);          // swept-back headlamps
    K.box(0.1, 0.08, 0.3, M.amber, sx * 1.3, 0.5, -2.5, 0, sx * 0.5, 0);
  }
  // Day cab + sleeper berth with curved roof fairing
  K.prism([[-0.95, 0.0], [-0.95, 1.72], [-0.55, 2.62], [0.45, 2.66], [0.45, 0.0]], 2.3, M.paint);
  K.prism([[-0.9, 1.82], [-0.58, 2.52], [0.2, 2.55], [0.2, 1.82]], 2.32, M.glass, 0, false);
  K.prism([[0.45, 0.0], [0.45, 2.66], [0.7, 3.2], [1.9, 3.32], [2.2, 3.1], [2.2, 0.0]], 2.3, M.paint);
  for (const sx of [-1, 1]) {
    K.box(0.05, 2.3, 0.7, M.paint, sx * 1.2, 1.6, 2.5);                  // side aero extenders
    K.cyl(0.09, 0.09, 3.2, M.chrome, sx * 1.22, 2.05, 0.5);              // twin vertical stacks
    K.cyl(0.1, 0.09, 0.15, M.dark, sx * 1.22, 3.68, 0.5, 0, 0, 0, 10, false);
    K.box(0.32, 0.06, 0.06, M.chrome, sx * 1.32, 2.05, -0.82, 0, 0, 0, false);       // mirror arm
    K.box(0.08, 0.6, 0.24, M.dark, sx * 1.52, 1.95, -0.82);                          // wide-angle mirror
    K.cyl(0.34, 0.34, 1.05, M.chrome, sx * 1.0, 0.15, 0.65, Math.PI / 2, 0, 0, 20);  // fuel tanks
    for (let k = 0; k < 2; k++) K.box(0.4, 0.04, 0.3, M.dark, sx * 1.22, 0.3 + k * 0.45, -0.3, 0, 0, 0, false); // entry steps
  }
  // Tandem rear drive axles: physics wheel at z 1.41 plus a visual second axle; fifth-wheel plate on top
  for (const sx of [-1, 1]) K.dummyWheel(sx * 0.82, 2.75, 0.47, 0.42);
  for (const z of [1.41, 2.75]) K.box(2.6, 0.08, 1.1, M.dark, 0, 0.42, z);     // fenders over drive axles
  K.cyl(0.75, 0.75, 0.1, M.dark, 0, 0.36, 2.1, 0, 0, 0, 24);                     // fifth-wheel coupling plate
  K.box(0.18, 0.12, 0.6, M.dark, 0, 0.42, 2.6, 0, 0, 0, false);
  return { group: K.g, parts: K.parts };
}

/** Single-seat monoposto hypercar (own design): low central fuselage, detached wheel pods, canopy, spine + split wing. */
export function buildHyperBody(mats) {
  const gk = glbKit('car_hyper', mats); if (gk) return gk;
  const K = kit(mats), M = K.mats;
  // Central monoposto fuselage: sharp nose sweeping up to the canopy, then the engine cover
  K.prism([[-2.55, -0.3], [-2.55, -0.18], [-1.3, 0.12], [-0.4, 0.3], [0.9, 0.42], [2.2, 0.3], [2.35, -0.05], [2.35, -0.3]], 0.92, M.paint);
  K.box(2.2, 0.05, 0.7, M.carbon, 0, -0.34, -2.35);                        // carbon splitter
  for (const sx of [-1, 1]) K.box(0.04, 0.12, 0.6, M.carbon, sx * 0.95, -0.27, -2.3, 0, 0, 0, false); // splitter fences
  // Forward-hinged bubble canopy
  const can = new THREE.Mesh(new THREE.SphereGeometry(0.5, 20, 12, 0, Math.PI * 2, 0, Math.PI / 2), M.glass);
  can.scale.set(0.78, 0.62, 1.7); can.position.set(0, 0.28, -0.35); K.g.add(can); K.parts.push(can);
  // Detached fender pods over each wheel, joined by thin struts (air channels between)
  for (const [z, len] of [[-1.31, 1.0], [1.41, 1.15]]) for (const sx of [-1, 1]) {
    K.prism([[z - len / 2, -0.02], [z - len / 2 + 0.12, 0.2], [z + len / 2 - 0.1, 0.24], [z + len / 2, 0.02]], 0.42, M.paint, sx * 0.88);
    K.box(0.42, 0.04, 0.08, M.carbon, sx * 0.62, 0.0, z, 0, 0, 0, false);      // exposed suspension arms
    K.box(0.42, 0.04, 0.08, M.carbon, sx * 0.62, -0.18, z + 0.1, 0, 0, 0, false);
    const disc = K.cyl(0.24, 0.24, 0.04, M.chrome, sx * 0.64, -0.22, z, 0, 0, Math.PI / 2, 24, false); // vented rotor
    disc.material = M.chrome;
  }
  // Angular twin-slash headlamps on the nose
  for (const sx of [-1, 1]) {
    K.box(0.42, 0.04, 0.05, M.lamp, sx * 0.3, -0.08, -2.18, 0, sx * -0.35, sx * 0.25);
    K.box(0.28, 0.04, 0.05, M.lamp, sx * 0.24, -0.16, -2.3, 0, sx * -0.35, sx * -0.3);
  }
  // Engine cover spine fin + split rear wing on twin pylons
  K.prism([[0.6, 0.42], [1.2, 0.95], [2.0, 0.95], [2.2, 0.3]], 0.06, M.paint);
  for (const sx of [-1, 1]) {
    K.box(0.05, 0.55, 0.22, M.carbon, sx * 0.32, 0.66, 2.05);
    K.box(0.7, 0.05, 0.42, M.carbon, sx * 0.55, 0.95, 2.1, 0.12, 0, 0);       // split wing halves
    K.box(0.04, 0.22, 0.45, M.carbon, sx * 0.92, 0.92, 2.1);                  // end plates
    K.box(0.5, 0.04, 0.05, M.tail, sx * 0.32, 0.12, 2.38, 0, 0, sx * 0.4);    // angular tail lamps
    K.box(0.3, 0.04, 0.05, M.tail, sx * 0.25, 0.02, 2.38, 0, 0, sx * -0.4);
  }
  // Stacked hexagonal exhaust outlets + deep diffuser fins
  for (const [y, sx] of [[0.08, -0.09], [0.08, 0.09], [-0.08, 0]]) K.cyl(0.08, 0.08, 0.2, M.chrome, sx, y, 2.42, Math.PI / 2, 0, 0, 6);
  for (let i = -2; i <= 2; i++) K.box(0.03, 0.2, 0.5, M.carbon, i * 0.22, -0.3, 2.15, 0.3, 0, 0, false);
  K.box(1.4, 0.04, 0.55, M.carbon, 0, -0.38, 2.1, 0.28, 0, 0, false);
  return { group: K.g, parts: K.parts };
}

/** GT coupe body from the Blender model (null when not loaded). */
export function buildGtBody(mats) { return glbKit('car_gt', mats); }
