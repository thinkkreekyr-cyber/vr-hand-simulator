import * as THREE from 'three';
import { glbKit } from './vehicleGlb.js';
import { sculptBox } from './smoothGeometry.js';

/**
 * Aircraft bodies (own designs). Jet space: forward = -Z. Every mesh pushed to `parts` can break off.
 *  fighterKit - extras on the base jet: bubble canopy, angular intakes, underwing pylons + tanks,
 *               twin canted fins, vectoring nozzles.
 *  airliner   - complete body: cylindrical fuselage with window rows, sloped windshield, swept wings
 *               with winglets + flap tracks, underwing nacelles, tall fin, stabilisers, APU tail cone.
 *  helicopter - complete body: bulbous glazed cabin, skids, mast + 4-blade main rotor, engine cowls
 *               with intakes, tail boom, fin, stabilisers and a tail rotor.
 */
function kit(mats) {
  const { paint, trim, chrome, glass } = mats;
  const dark = new THREE.MeshPhysicalMaterial({ color: '#111827', roughness: 0.35, metalness: 0.5, clearcoat: 0.6, clearcoatRoughness: 0.2 });
  const white = new THREE.MeshPhysicalMaterial({ color: '#f1f5f9', roughness: 0.25, metalness: 0.15, clearcoat: 1, clearcoatRoughness: 0.08 });
  const g = new THREE.Group(); const parts = [];
  const add = (geo, mat, x, y, z, rx = 0, ry = 0, rz = 0, breakable = true) => {
    const m = new THREE.Mesh(geo, mat); m.position.set(x, y, z); m.rotation.set(rx, ry, rz); g.add(m); if (breakable) parts.push(m); return m;
  };
  return { g, parts, add, M: { paint, trim, chrome, glass, dark, white } };
}
const B = (w, h, d) => sculptBox(w, h, d, { radius: 0.6 });
const C = (r1, r2, h, s = 18) => new THREE.CylinderGeometry(r1, r2, h, s);

// Thin swept wing panel as an extruded planform (x outward, z back), thickness t
function wingGeo(span, rootChord, tipChord, sweep, t = 0.12) {
  const sh = new THREE.Shape();
  sh.moveTo(0, 0); sh.lineTo(span, sweep); sh.lineTo(span, sweep + tipChord); sh.lineTo(0, rootChord); sh.lineTo(0, 0);
  const geo = new THREE.ExtrudeGeometry(sh, { depth: t, bevelEnabled: true, bevelSize: 0.05, bevelThickness: Math.min(0.05, t * 0.4), bevelSegments: 4 });
  geo.rotateX(Math.PI / 2); geo.translate(0, t / 2, 0);
  return geo;
}

export function buildFighterKit(mats) {
  const gk = glbKit('air_fighter', mats); if (gk) return gk;
  const K = kit(mats), M = K.M;
  const can = K.add(new THREE.SphereGeometry(0.42, 20, 12, 0, Math.PI * 2, 0, Math.PI / 2), M.glass, 0, 0.62, -1.2);
  can.scale.set(0.85, 0.9, 2.3);
  for (const sx of [-1, 1]) {
    K.add(B(0.42, 0.5, 1.4), M.trim, sx * 0.86, 0.05, -0.3, 0, 0, sx * 0.12);                 // angular intakes
    K.add(B(0.32, 0.36, 0.06), M.dark, sx * 0.86, 0.05, -1.02, 0, 0, sx * 0.12, false);
    K.add(C(0.06, 0.06, 0.5, 8), M.dark, sx * 2.1, -0.32, 0.2);                               // underwing pylon
    const tank = K.add(C(0.2, 0.2, 1.6, 14), M.white, sx * 2.1, -0.62, 0.2, Math.PI / 2, 0, 0); // drop tank
    tank.scale.set(1, 1, 1);
    K.add(B(0.06, 1.25, 1.1), M.paint, sx * 0.62, 0.95, 2.2, 0, 0, sx * -0.38);               // twin canted fins
    K.add(C(0.28, 0.24, 0.5, 14), M.dark, sx * 0.34, 0.1, 3.05, Math.PI / 2, 0, 0);          // vectoring nozzles
  }
  return { group: K.g, parts: K.parts };
}

export function buildAirlinerBody(mats) {
  const gk = glbKit('air_airliner', mats); if (gk) return gk;
  const K = kit(mats), M = K.M;
  K.add(C(0.85, 0.85, 9.0, 28), M.white, 0, 0.4, 0, Math.PI / 2, 0, 0);                      // fuselage
  const nose = K.add(new THREE.SphereGeometry(0.85, 24, 16), M.white, 0, 0.4, -4.5); nose.scale.set(1, 0.95, 1.5);
  K.add(B(0.9, 0.22, 0.04), M.dark, 0, 0.78, -5.35, -0.9, 0, 0, false);                       // sloped windshield
  K.add(C(0.85, 0.12, 2.4, 24), M.white, 0, 0.62, 5.6, -Math.PI / 2 + 0.1, 0, 0);            // tapering tail cone
  K.add(C(0.07, 0.04, 0.2, 8), M.dark, 0, 0.75, 6.8, Math.PI / 2, 0, 0, false);               // APU exhaust
  for (const sx of [-1, 1]) {
    for (let k = 0; k < 18; k++) K.add(new THREE.SphereGeometry(0.06, 8, 6), M.dark, sx * 0.84, 0.62, -3.4 + k * 0.42, 0, 0, 0, false); // oval windows
    const wg = K.add(wingGeo(5.4, 2.6, 0.9, 2.3), M.white, sx * 0.6, 0.05, -0.6);              // swept wing
    if (sx < 0) wg.scale.x = -1;
    K.add(B(0.06, 0.9, 0.7), M.paint, sx * 6.0, 0.45, 1.95, 0, 0, sx * -0.25);                // winglet
    for (let k = 0; k < 3; k++) K.add(B(0.1, 0.12, 0.5), M.dark, sx * (1.6 + k * 1.3), -0.06, 1.55 + k * 0.5, 0, 0, 0, false); // flap tracks
    K.add(B(0.12, 0.5, 0.9), M.dark, sx * 2.4, -0.3, -0.1, 0, 0, 0, false);                   // pylon
    const nac = K.add(C(0.48, 0.42, 1.7, 20), M.white, sx * 2.4, -0.72, -0.35, Math.PI / 2, 0, 0); // engine nacelle
    nac.scale.set(1, 1, 1);
    K.add(C(0.36, 0.36, 0.05, 20), M.dark, sx * 2.4, -0.72, -1.21, Math.PI / 2, 0, 0, false); // fan face
    const st = K.add(wingGeo(2.0, 1.3, 0.55, 1.1, 0.08), M.white, sx * 0.4, 0.62, 4.5);        // horizontal stabiliser
    if (sx < 0) st.scale.x = -1;
  }
  const fin = new THREE.Shape(); fin.moveTo(0, 0); fin.lineTo(1.6, 2.6); fin.lineTo(2.6, 2.6); fin.lineTo(2.6, 0); fin.lineTo(0, 0);
  const fg = new THREE.ExtrudeGeometry(fin, { depth: 0.08, bevelEnabled: true, bevelSize: 0.04, bevelThickness: 0.04, bevelSegments: 4 }); fg.rotateY(-Math.PI / 2); fg.translate(0.06, 0, 0);
  K.add(fg, M.paint, 0, 0.95, 3.7);                                                              // tall fin with rudder
  return { group: K.g, parts: K.parts };
}

export function buildHelicopterBody(mats) {
  const gk = glbKit('air_helicopter', mats); if (gk) return { ...gk, rotor: gk.nodes.rotor, tailRotor: gk.nodes.tailRotor };
  const K = kit(mats), M = K.M;
  const cabin = K.add(new THREE.SphereGeometry(1, 28, 18), M.paint, 0, 0.5, -0.3); cabin.scale.set(1.05, 1.0, 1.75);
  const glaze = K.add(new THREE.SphereGeometry(1.01, 28, 18, -Math.PI * 0.85, Math.PI * 0.7, Math.PI * 0.2, Math.PI * 0.55), M.glass, 0, 0.5, -0.3, 0, Math.PI, 0, false);
  glaze.scale.set(1.05, 1.0, 1.75);
  for (const sx of [-1, 1]) {                                                                   // tubular skids
    K.add(C(0.06, 0.06, 3.4, 10), M.dark, sx * 0.95, -0.72, -0.2, Math.PI / 2, 0, 0);
    for (const z of [-1.0, 0.7]) K.add(C(0.045, 0.045, 0.8, 8), M.dark, sx * 0.82, -0.36, z, 0, 0, sx * 0.3, false);
    K.add(B(0.35, 0.3, 0.45), M.dark, sx * 0.45, 1.5, 0.3, 0, 0, 0, false);                    // engine air intakes
  }
  K.add(B(1.2, 0.45, 1.9), M.trim, 0, 1.4, 0.55);                                              // cowled turboshaft housing
  K.add(C(0.09, 0.12, 0.6, 12), M.chrome, 0, 1.85, 0.05, 0, 0, 0, false);                     // mast
  const rotor = new THREE.Group(); rotor.position.set(0, 2.15, 0.05); K.g.add(rotor);
  rotor.add(new THREE.Mesh(C(0.22, 0.22, 0.14, 14), M.dark));
  for (let k = 0; k < 4; k++) { const bl = new THREE.Mesh(B(5.6, 0.05, 0.3), M.dark); bl.rotation.y = (k * Math.PI) / 4 * 2; bl.position.y = 0.04; rotor.add(bl); }
  K.add(C(0.32, 0.12, 4.4, 14), M.paint, 0, 0.85, 3.4, Math.PI / 2 - 0.06, 0, 0);            // tail boom
  K.add(B(0.08, 1.1, 0.8), M.paint, 0, 1.4, 5.5, 0.25, 0, 0);                                // vertical fin
  K.add(B(1.3, 0.06, 0.4), M.paint, 0, 0.92, 4.6);                                            // horizontal stabilisers
  const tailRotor = new THREE.Group(); tailRotor.position.set(0.18, 1.55, 5.65); K.g.add(tailRotor);
  for (let k = 0; k < 2; k++) { const bl = new THREE.Mesh(B(0.04, 1.1, 0.12), M.dark); bl.rotation.x = (k * Math.PI) / 2; tailRotor.add(bl); }
  return { group: K.g, parts: K.parts, rotor, tailRotor };
}

/** Delta interceptor (Blender model only; null when not loaded). */
export function buildDeltaBody(mats) { return glbKit('air_delta', mats); }
