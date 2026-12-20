import * as THREE from 'three';
import { sculptBox } from './smoothGeometry.js';
import { glbKit, hasGlb, applyRealSize } from './vehicleGlb.js';

/**
 * Three boats (own designs) sharing one interface used by the boat mode:
 *   fire  - high-speed fire-rescue vessel: planing monohull, sharp bow, gunwales, amidships pilot house
 *           with wrap windscreens + light bar, twin foredeck monitors, stern water-jets over twin props.
 *   speed - deep-V speed boat with strakes, smooth foredeck, recessed open cockpit, low wrap windscreen,
 *           twin outboards with submerged props and trim tabs.
 *   yacht - raked-bow yacht with anchor pockets, rails, tiered superstructure with flush glazing,
 *           side walkways, flybridge + radar arch with domes, stepped aft decks and a swim platform.
 * Boat space: forward = -Z, waterline around y = -0.2.
 */
export const BOAT_VARIANTS = ['fire', 'speed', 'yacht'];
export const BOAT_LABELS = { fire: 'Fire-Rescue Vessel', speed: 'Speed Boat', yacht: 'Motor Yacht' };

function hullGeometry(len, beam, depth, bowSharp, deadrise, zFront) {
  // Planing/deep-V hull: cross-section V with chines, bow tapers to a point and the keel sweeps up.
  const shape = new THREE.Shape();
  const b = beam / 2;
  shape.moveTo(0, -depth); shape.lineTo(b * 0.82, -depth + deadrise); shape.lineTo(b, -depth + deadrise + 0.12);
  shape.lineTo(b * 1.02, 0.12); shape.lineTo(-b * 1.02, 0.12); shape.lineTo(-b, -depth + deadrise + 0.12); shape.lineTo(-b * 0.82, -depth + deadrise); shape.lineTo(0, -depth);
  const geo = new THREE.ExtrudeGeometry(shape, { depth: len, bevelEnabled: true, bevelSize: 0.06, bevelThickness: 0.06, bevelSegments: 4, curveSegments: 6, steps: 48 });
  geo.translate(0, 0, zFront);
  const p = geo.attributes.position;
  const bowLen = len * bowSharp;
  for (let i = 0; i < p.count; i++) {
    const z = p.getZ(i), k = Math.min(1, Math.max(0, (zFront + bowLen - z) / bowLen));
    if (k <= 0) continue;
    const y = p.getY(i);
    p.setX(i, p.getX(i) * (1 - k * k * 0.98));            // tapers to a sharp stem
    p.setY(i, y + (0.12 - y) * 0.55 * k * k);             // keel rises toward the bow
  }
  geo.computeVertexNormals();
  return geo;
}

export function buildBoat(variant, mats) {
  const chrome = mats.chrome;
  // Glossy gel-coat finish on everything (clear-coated), matching the car paint look.
  const M = (c, r = 0.4, m = 0.15, extra = {}) => new THREE.MeshPhysicalMaterial({ color: c, roughness: Math.min(r, 0.35), metalness: m, clearcoat: 1, clearcoatRoughness: 0.08, ...extra });
  const g = new THREE.Group();
  const parts = [];
  const add = (geo, mat, x, y, z, rx = 0, ry = 0, rz = 0, breakable = true) => {
    const m = new THREE.Mesh(geo, mat); m.position.set(x, y, z); m.rotation.set(rx, ry, rz); g.add(m); if (breakable) parts.push(m); return m;
  };
  const B = (w, h, d) => sculptBox(w, h, d, { radius: 0.6 });
  const C = (r1, r2, h, s = 14) => new THREE.CylinderGeometry(r1, r2, h, s);
  const glass = M('#0f172a', 0.08, 0.7);
  let lightRed = null, lightBlue = null;
  const cannons = [];
  let hull, motor, prop;

  if (variant === 'fire') {
    const red = M('#b91c1c', 0.35), white = M('#f1f5f9', 0.45), grey = M('#374151', 0.85);
    hull = new THREE.Mesh(hullGeometry(6.6, 2.5, 0.75, 0.42, 0.22, -3.4), red); hull.position.y = -0.15; g.add(hull);
    add(B(2.2, 0.05, 4.6), grey, 0, -0.04, 0.6, 0, 0, 0, false);                   // main deck
    add(B(0.06, 0.14, 6.0), white, 1.28, -0.2, -0.2, 0, 0, 0, false);               // white rub line
    add(B(0.06, 0.14, 6.0), white, -1.28, -0.2, -0.2, 0, 0, 0, false);
    for (const sx of [-1, 1]) add(B(0.1, 0.32, 4.4), red, sx * 1.22, 0.14, 0.4);   // protective gunwales
    // Amidships deckhouse + pilot house with wrap-around windscreens + roof light bar
    add(B(1.7, 0.75, 1.9), white, 0, 0.36, 0.55);
    add(B(1.55, 0.6, 1.3), white, 0, 1.0, 0.65);
    add(B(1.58, 0.3, 1.1), glass, 0, 1.08, 0.6, 0, 0, 0, false);
    add(B(1.6, 0.32, 0.06), glass, 0, 1.06, 0.0, -0.35, 0, 0, false);              // raked front screen
    add(B(1.7, 0.06, 1.45), red, 0, 1.33, 0.65);
    lightRed = M('#ef4444', 0.3, 0, { emissive: '#ef4444', emissiveIntensity: 2 });
    lightBlue = M('#3b82f6', 0.3, 0, { emissive: '#3b82f6', emissiveIntensity: 2 });
    const LY = hasGlb('boat_fire') ? 2.31 : 1.42, LZ = hasGlb('boat_fire') ? 1.25 : 0.3; // on the roll-over arch of the Blender trimaran
    add(B(0.6, 0.12, 0.22), lightRed, -0.4, LY, LZ); add(B(0.6, 0.12, 0.22), lightBlue, 0.4, LY, LZ);
    add(C(0.02, 0.02, 0.7, 6), chrome, 0.5, 1.7, 0.9, 0, 0, 0, false);             // antenna
    // Twin articulating fire monitors on the foredeck (left = Q, right = E)
    const brass = M('#d4a017', 0.3, 0.9);
    for (const sx of [-1, 1]) {
      const mount = new THREE.Group(); if (hasGlb('boat_fire')) mount.position.set(sx * 1.38, 0.51, -1.55); else mount.position.set(sx * 0.55, 0.05, -1.25);
      const base = new THREE.Mesh(C(0.12, 0.17, 0.26), red); base.position.y = 0.13; mount.add(base);
      const yoke = new THREE.Group(); yoke.position.y = 0.3; mount.add(yoke);
      const barrel = new THREE.Mesh(C(0.05, 0.085, 0.75), brass); barrel.rotation.x = -Math.PI / 2 + 0.4; barrel.position.set(0, 0.12, -0.3); yoke.add(barrel);
      g.add(mount); parts.push(mount);
      cannons.push({ mount, yoke, pitch: 0.4, side: sx < 0 ? 'L' : 'R' });
    }
    add(B(0.1, 0.5, 0.1), red, 0, 0.2, -2.35);                                      // bow post
    // Stern: twin water-jet thrusters above twin props
    motor = new THREE.Group(); motor.position.set(0, -0.1, 3.25);
    prop = new THREE.Group(); prop.position.set(0, -0.6, 0.15);
    for (const sx of [-0.5, 0.5]) {
      const jet = new THREE.Mesh(C(0.16, 0.2, 0.5, 16), M('#1f2937', 0.5, 0.6)); jet.rotation.x = Math.PI / 2; jet.position.set(sx, 0.05, 0); motor.add(jet);
      const nozzle = new THREE.Mesh(C(0.12, 0.15, 0.12, 16), chrome); nozzle.rotation.x = Math.PI / 2; nozzle.position.set(sx, 0.05, 0.3); motor.add(nozzle);
      const hub = new THREE.Group(); hub.position.x = sx; prop.add(hub);
      for (let k = 0; k < 3; k++) { const bl = new THREE.Mesh(B(0.06, 0.32, 0.03), chrome); bl.rotation.z = (k * Math.PI * 2) / 3; hub.add(bl); }
    }
    motor.add(prop); g.add(motor);
  } else if (variant === 'speed') {
    const paint = M('#f8fafc', 0.25, 0.2), stripe = M('#0284c7', 0.3), dark = M('#111827', 0.6);
    hull = new THREE.Mesh(hullGeometry(6.4, 2.2, 0.7, 0.5, 0.08, -3.4), paint); hull.position.y = -0.18; g.add(hull);
    for (const sx of [-1, 1]) for (const k of [0.45, 0.75]) add(B(0.04, 0.04, 4.2), paint, sx * k, -0.62 + k * 0.32, 0.2, 0, 0, sx * 0.3, false); // strakes
    add(B(0.06, 0.12, 5.4), stripe, 1.12, -0.1, 0.1, 0, 0, 0, false); add(B(0.06, 0.12, 5.4), stripe, -1.12, -0.1, 0.1, 0, 0, 0, false);
    // Smooth contoured foredeck
    const fd = new THREE.Mesh(new THREE.SphereGeometry(1, 24, 10, 0, Math.PI * 2, 0, Math.PI / 2), paint);
    fd.scale.set(1.08, 0.32, 2.4); fd.position.set(0, -0.05, -0.9); g.add(fd); parts.push(fd);
    // Recessed open cockpit + low wrap windscreen + seats
    add(B(1.8, 0.06, 1.9), dark, 0, -0.1, 1.2, 0, 0, 0, false);
    const ws = new THREE.Mesh(new THREE.CylinderGeometry(1.0, 1.0, 0.32, 24, 1, true, -Math.PI * 0.42, Math.PI * 0.84), glass);
    ws.scale.set(0.95, 1, 0.55); ws.position.set(0, 0.28, 0.6); ws.rotation.y = Math.PI; g.add(ws); parts.push(ws);
    for (const sx of [-0.45, 0.45]) add(B(0.55, 0.4, 0.55), M('#e2e8f0', 0.8), sx, 0.12, 1.35);
    add(B(1.5, 0.35, 0.5), M('#e2e8f0', 0.8), 0, 0.08, 2.1);                         // rear bench
    // Twin outboards on the transom with props and trim tabs
    motor = new THREE.Group(); motor.position.set(0, 0.0, 3.1);
    prop = new THREE.Group(); prop.position.set(0, -0.85, 0.12);
    for (const sx of [-0.42, 0.42]) {
      const cowl = new THREE.Mesh(B(0.42, 0.62, 0.55), dark); cowl.position.set(sx, 0.25, 0); motor.add(cowl);
      const legm = new THREE.Mesh(C(0.07, 0.09, 0.9, 12), chrome); legm.position.set(sx, -0.4, 0); motor.add(legm);
      const hub = new THREE.Group(); hub.position.x = sx; prop.add(hub);
      for (let k = 0; k < 3; k++) { const bl = new THREE.Mesh(B(0.06, 0.32, 0.03), chrome); bl.rotation.z = (k * Math.PI * 2) / 3; hub.add(bl); }
    }
    for (const sx of [-0.85, 0.85]) { const tab = new THREE.Mesh(B(0.32, 0.03, 0.22), chrome); tab.position.set(sx, -0.55, 0.05); motor.add(tab); }
    motor.add(prop); g.add(motor);
  } else { // yacht
    const white = M('#f8fafc', 0.3, 0.1), navy = M('#0f172a', 0.4), teak = M('#a16207', 0.8), steel = chrome;
    hull = new THREE.Mesh(hullGeometry(8.6, 3.0, 1.0, 0.36, 0.3, -4.6), white); hull.position.y = -0.05; g.add(hull);
    add(B(0.05, 0.14, 7.4), navy, 1.53, -0.05, -0.2, 0, 0, 0, false); add(B(0.05, 0.14, 7.4), navy, -1.53, -0.05, -0.2, 0, 0, 0, false);
    for (const sx of [-1, 1]) add(B(0.06, 0.18, 0.35), navy, sx * 0.55, 0.0, -3.7, 0, 0, 0, false);          // anchor pockets
    add(B(2.7, 0.05, 6.4), teak, 0, 0.08, 0.2, 0, 0, 0, false);                                                // deck
    for (const sx of [-1, 1]) {                                                                                 // stainless rails
      add(B(0.03, 0.03, 4.4), steel, sx * 1.32, 0.62, -1.4, 0, 0, 0, false);
      for (let k = 0; k < 7; k++) add(C(0.015, 0.015, 0.55, 6), steel, sx * 1.32, 0.35, -3.4 + k * 0.7, 0, 0, 0, false);
    }
    // Tiered superstructure with flush wrap glazing and recessed side walkways
    add(B(2.3, 0.9, 3.8), white, 0, 0.55, 0.6);
    add(B(2.32, 0.42, 3.4), glass, 0, 0.62, 0.55, 0, 0, 0, false);
    add(B(2.0, 0.75, 2.6), white, 0, 1.35, 0.85);
    add(B(2.02, 0.32, 2.2), glass, 0, 1.4, 0.8, 0, 0, 0, false);
    // Flybridge + radar arch with satellite domes and antennas
    add(B(2.1, 0.1, 2.4), white, 0, 1.8, 1.1);
    add(B(1.9, 0.12, 0.25), white, 0, 2.6, 1.7);
    for (const sx of [-0.85, 0.85]) add(B(0.18, 0.8, 0.25), white, sx, 2.2, 1.7, 0, 0, sx * -0.15);
    for (const sx of [-0.45, 0.45]) add(new THREE.SphereGeometry(0.22, 16, 10), white, sx, 2.85, 1.7);
    for (const sx of [-0.15, 0.15]) add(C(0.015, 0.015, 0.9, 6), steel, sx, 3.05, 1.65, 0, 0, 0, false);
    // Stepped aft decks, swim platform, stairways
    add(B(2.4, 0.08, 1.2), teak, 0, 0.0, 3.2, 0, 0, 0, false);
    add(B(2.6, 0.08, 0.7), teak, 0, -0.32, 4.2);                                                                 // fold-down swim platform
    for (const sx of [-0.9, 0.9]) for (let k = 0; k < 3; k++) add(B(0.45, 0.06, 0.18), teak, sx, -0.25 + k * 0.12, 3.85 - k * 0.18, 0, 0, 0, false);
    add(B(1.3, 0.5, 0.06), navy, 0, -0.1, 3.86, 0, 0, 0, false);                                              // tender garage door
    motor = new THREE.Group(); motor.position.set(0, -0.6, 3.6);
    prop = new THREE.Group(); prop.position.set(0, -0.35, 0);
    for (const sx of [-0.6, 0.6]) {
      const hub = new THREE.Group(); hub.position.x = sx; prop.add(hub);
      for (let k = 0; k < 4; k++) { const bl = new THREE.Mesh(B(0.07, 0.38, 0.03), chrome); bl.rotation.z = (k * Math.PI) / 2; hub.add(bl); }
    }
    motor.add(prop); g.add(motor);
  }
  // wake/spray particles + water-monitor jets
  const N = 60, sg = new THREE.BufferGeometry(); sg.setAttribute('position', new THREE.BufferAttribute(new Float32Array(N * 3), 3));
  const spray = new THREE.Points(sg, new THREE.PointsMaterial({ color: '#e0f2fe', size: 0.18, transparent: true, opacity: 0.8, depthWrite: false }));
  spray.frustumCulled = false;
  const JN = 180, jg = new THREE.BufferGeometry(); jg.setAttribute('position', new THREE.BufferAttribute(new Float32Array(JN * 3), 3));
  const jets = new THREE.Points(jg, new THREE.PointsMaterial({ color: '#bae6fd', size: 0.26, transparent: true, opacity: 0.85, depthWrite: false }));
  jets.frustumCulled = false;
  // Blender hull + superstructure replace the code-built shell; monitors, light bar, motors and props stay.
  const gk = glbKit('boat_' + variant, { chrome, glass });
  if (gk) {
    const keep = new Set([motor, ...cannons.map((c) => c.mount)]);
    for (const c of [...g.children]) {
      if (keep.has(c) || c === spray || c === jets) continue;
      if (c.material && (c.material === lightRed || c.material === lightBlue)) continue;
      g.remove(c);
    }
    for (let i = parts.length - 1; i >= 0; i--) if (parts[i].parent !== g) parts.splice(i, 1);
    for (const c of [...gk.group.children]) g.add(c);
    parts.push(...gk.parts.filter((p) => p.name !== 'brk_hull'));
    hull = gk.nodes.brk_hull || hull;
    if (variant === 'speed') motor.traverse((c) => { if (c.isMesh) c.visible = false; }); // the model carries twin outboards
    applyRealSize(g, 'boat_' + variant); // monitors, light bar and motor scale with the hull
  }
  return { variant, group: g, hull, motor, prop, spray, sprayVel: new Float32Array(N * 3), sprayAge: new Float32Array(N).fill(9),
    lightRed, lightBlue, cannons, jets, jetVel: new Float32Array(JN * 3), jetAge: new Float32Array(JN).fill(9), parts };
}
