// Vehicle body styles. Each style re-sculpts the same detachable parts (so crashes and the
// 60 mph reassembly keep working) and loads matching physics from the customs system.
// No new textures or model files: every style costs zero extra memory beyond the shared parts.

const CAR_BODY_KEYS = new Set([
  'lowerTub', 'hood', 'frontBumper', 'frontSplitter', 'grille', 'rearBumper', 'rearDiffuser',
  'leftDoor', 'rightDoor', 'fFender', 'rFender', 'sideSkirtL', 'sideSkirtR', 'hl', 'trunkLid',
  'tail', 'windshield', 'rearWindow', 'leftWindow', 'rightWindow', 'roofCap', 'housing',
]);

export const CAR_MODELS = {
  gt: {
    label: 'GT Coupe',
    scale: [1, 1, 1],
    shape: (key, o) => o,
    customs: {
      weightLbs: 3300, tireGripMult: 1.0, turboMaxPsi: 14, finalDrive: 3.55, frontDriveSplit: 0.5,
      rideHeightOffset: 0, comHeightOffset: 0, paintColor: '#1d4ed8', paintFinish: 'gloss',
    },
  },

  truck: {
    label: 'Ridge Hauler Pickup',
    scale: [1.12, 1.32, 1.14],
    spoiler: false,
    // Boxy, upright panels: less rounding, flat hood, square bumpers.
    shape: (key, o) => {
      if (!CAR_BODY_KEYS.has(key)) return o;
      const r = { ...o, radius: Math.min(o.radius ?? 0.35, 0.3), crown: (o.crown || 0) * 0.25, noseDrop: 0,
        taperFront: (o.taperFront || 0) * 0.25, taperRear: (o.taperRear || 0) * 0.25, tumble: (o.tumble || 0) * 0.35,
        wrap: (o.wrap || 0) * 0.3, bulgeX: (o.bulgeX || 0) * 0.5 };
      if (key === 'grille' || key === 'frontBumper' || key === 'rearBumper') r.radius = 0.5;
      return r;
    },
    customs: {
      weightLbs: 6200, tireGripMult: 1.1, turboMaxPsi: 8, finalDrive: 4.1, frontDriveSplit: 0.5,
      rideHeightOffset: 0.18, comHeightOffset: 0.12, springStiffnessMult: 0.8, paintColor: '#64748b', paintFinish: 'matte',
    },
  },

  semi: {
    label: 'Longhaul Semi Cab',
    scale: [1.18, 1.5, 1.3],
    spoiler: false,
    shape: (key, o) => {
      if (!CAR_BODY_KEYS.has(key)) return o;
      return { ...o, radius: Math.min(o.radius ?? 0.35, 0.28), crown: 0, noseDrop: 0, taperFront: 0, taperRear: 0, tumble: 0, wrap: 0 };
    },
    customs: {
      weightLbs: 9800, tireGripMult: 1.15, turboMaxPsi: 22, finalDrive: 4.6, frontDriveSplit: 0.0,
      rideHeightOffset: 0.28, comHeightOffset: 0.2, springStiffnessMult: 1.1, paintColor: '#1e3a8a', paintFinish: 'gloss',
    },
  },

  supercar: {
    label: 'Vortex Hypercar',
    scale: [1.06, 0.78, 1.06],
    spoilerScale: 1.18,
    // Low wedge: steep sloping nose, bubble canopy, wide wrap-around bumpers.
    shape: (key, o) => {
      switch (key) {
        case 'hood': return { ...o, noseDrop: 1.1, taperFront: 0.26, crown: 0.6 };
        case 'lowerTub': return { ...o, taperFront: 0.22, taperRear: 0.1, tumble: 0.1, crown: 0.14 };
        case 'roofCap': return { ...o, crown: 1.4, tumble: 0.2, taperFront: 0.15, taperRear: 0.15 };
        case 'windshield': return { ...o, bulgeZ: -0.14, tumble: 0.22 };
        case 'rearWindow': return { ...o, bulgeZ: 0.12, tumble: 0.22 };
        case 'frontBumper': case 'frontSplitter': return { ...o, wrap: (o.wrap || 0) * 1.6, taperFront: 0.12 };
        case 'leftDoor': case 'rightDoor': return { ...o, bulgeX: 0.035, radius: 0.85 };
        case 'fFender': case 'rFender': return { ...o, bulgeX: 0.07, radius: 0.9 };
        case 'trunkLid': return { ...o, crown: 0.5, taperRear: 0.2 };
        default: return o;
      }
    },
    customs: {
      weightLbs: 2900, tireGripMult: 1.35, turboMaxPsi: 30, finalDrive: 3.25, frontDriveSplit: 0.35,
      rideHeightOffset: -0.08, comHeightOffset: -0.1, springStiffnessMult: 1.4, paintColor: '#dc2626', paintFinish: 'pearl',
    },
  },
};

export const JET_MODELS = {
  fighter: {
    label: 'Strike Fighter',
    wingScale: [1, 1, 1], sweep: 0, tailScale: [1, 1, 1], noseScale: [1, 1, 1],
    customs: { jetThrustMult: 1.25, jetWingArea: 22 },
  },
  delta: {
    label: 'Delta Interceptor',
    // Short, deep, swept-back delta wings and a long needle nose: fast, less lift.
    wingScale: [0.8, 1, 1.6], sweep: 0.45, tailScale: [1, 0.85, 1.25], noseScale: [0.9, 1.35, 0.9],
    customs: { jetThrustMult: 1.95, jetWingArea: 17 },
  },
  airliner: {
    label: 'Sky Cruiser Airliner',
    // Long straight wings, tall tail, blunt nose: lots of lift, gentle and slower.
    wingScale: [1.75, 1, 0.78], sweep: 0.14, tailScale: [1, 1.4, 1.15], noseScale: [1.25, 0.7, 1.25],
    customs: { jetThrustMult: 0.85, jetWingArea: 34 },
  },
};

// ---------------------------------------------------------------------------------------
// Model kits: extra shapes that give each style its own silhouette. Built once, shown only
// for their model. Shared geometry + the car's existing materials keep memory tiny.
// ---------------------------------------------------------------------------------------
export function buildModelKits(THREE, sculptBox, mats) {
  const { paint, trim, chrome, glass } = mats;
  const dark = new THREE.MeshStandardMaterial({ color: '#0b0f17', roughness: 0.7, metalness: 0.2 });
  const lightBar = new THREE.MeshStandardMaterial({ color: '#fef9c3', emissive: '#fde68a', emissiveIntensity: 1.2 });
  const white = new THREE.MeshStandardMaterial({ color: '#f1f5f9', roughness: 0.35, metalness: 0.25 });
  const add = (g, geo, mat, x, y, z, rx = 0, ry = 0, rz = 0) => {
    const m = new THREE.Mesh(geo, mat); m.position.set(x, y, z); m.rotation.set(rx, ry, rz); g.add(m); return m;
  };
  const tube = (r, len, seg = 14) => new THREE.CylinderGeometry(r, r, len, seg);

  // ---- Pickup truck: open bed, bull bar, light bar, exhaust stacks ----
  const truck = new THREE.Group();
  for (const sx of [-1, 1]) {
    add(truck, sculptBox(0.09, 0.42, 1.3, { radius: 0.5 }), paint, sx * 0.79, 0.46, 1.36);   // bed walls
    add(truck, tube(0.05, 1.05), chrome, sx * 0.55, 0.95, 0.35);                            // exhaust stacks
    add(truck, sculptBox(0.16, 0.22, 0.04, { radius: 0.4 }), dark, sx * 0.72, -0.02, 2.06); // mud flaps
  }
  add(truck, sculptBox(1.6, 0.42, 0.09, { radius: 0.5 }), paint, 0, 0.46, 2.02);             // tailgate
  add(truck, sculptBox(1.5, 0.04, 1.28, { radius: 0.3 }), dark, 0, 0.27, 1.36);             // bed floor
  add(truck, tube(0.045, 1.7), chrome, 0, 0.28, -2.2, 0, 0, Math.PI / 2);                   // bull bar
  add(truck, tube(0.045, 1.4), chrome, 0, 0.52, -2.14, 0, 0, Math.PI / 2);
  for (const sx of [-0.55, 0, 0.55]) add(truck, tube(0.04, 0.3), chrome, sx, 0.4, -2.18);
  add(truck, sculptBox(1.1, 0.08, 0.14, { radius: 0.6 }), lightBar, 0, 1.0, -0.42);         // roof light bar
  truck.rotation.order = 'YXZ';

  // ---- Hypercar: side intakes, flared rear fenders, canards, quad exhaust ----
  const hyper = new THREE.Group();
  for (const sx of [-1, 1]) {
    add(hyper, sculptBox(0.08, 0.26, 0.62, { radius: 0.8, taperFront: 0.6 }), dark, sx * 0.97, 0.12, 0.72);   // intakes
    add(hyper, sculptBox(0.16, 0.36, 1.1, { radius: 0.9, bulgeX: 0.07, side: sx }), paint, sx * 0.93, 0.2, 1.38).userData.blocky = true; // flares
    add(hyper, sculptBox(0.34, 0.03, 0.16, { radius: 0.6, airfoil: 0.3 }), trim, sx * 0.78, 0.02, -2.06, 0, sx * 0.25, 0).userData.blocky = true; // canards
    for (const o of [0.12, 0.27]) add(hyper, tube(0.055, 0.14), chrome, sx * o, -0.04, 2.1, Math.PI / 2);   // quad exhaust
  }
  add(hyper, sculptBox(1.3, 0.03, 0.42, { radius: 0.6, crown: 0.6 }), dark, 0, 0.45, -1.35).userData.blocky = true;  // hood vent panel
  add(hyper, sculptBox(1.5, 0.05, 0.08, { radius: 0.8, wrap: 0.4 }), lightBar, 0, 0.3, -2.08).userData.blocky = true; // LED light strip

  // ---- Delta interceptor: one triangular delta wing per side ----
  const deltaGeo = (() => {
    const sh = new THREE.Shape();
    sh.moveTo(0, -1.4); sh.lineTo(3.1, 1.25); sh.lineTo(0, 1.55); sh.closePath(); // root chord → tip
    const g = new THREE.ExtrudeGeometry(sh, { depth: 0.08, bevelEnabled: true, bevelThickness: 0.04, bevelSize: 0.05, bevelSegments: 2 });
    g.rotateX(Math.PI / 2);
    g.computeVertexNormals();
    return g;
  })();
  const delta = { left: new THREE.Group(), right: new THREE.Group() };
  for (const [side, sx] of [['left', -1], ['right', 1]]) {
    const w = add(delta[side], deltaGeo, paint, 0, 0.04, 0.2);
    w.scale.x = sx;
    add(delta[side], sculptBox(0.06, 0.5, 0.9, { radius: 0.6, airfoil: 0.3, airfoilAxis: 'x', sweep: 0.3 }), trim, sx * 3.0, 0.26, 1.1); // tip fins
  }

  // ---- Airliner: long fuselage with window rows, under-wing engines, winglets ----
  const winTex = (() => {
    // u runs around the fuselage (sides at u = 0.25 / 0.75), v runs along it.
    const c = document.createElement('canvas'); c.width = 128; c.height = 256;
    const x = c.getContext('2d'); x.fillStyle = '#f1f5f9'; x.fillRect(0, 0, 128, 256);
    for (const u of [0.25, 0.75]) {
      x.fillStyle = '#1d4ed8'; x.fillRect(u * 128 - 7, 0, 4, 256);           // cheat line
      x.fillStyle = '#0f172a'; for (let i = 0; i < 22; i++) x.fillRect(u * 128 - 1, 6 + i * 11, 5, 6); // windows
    }
    const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
  })();
  const airliner = { body: new THREE.Group(), left: new THREE.Group(), right: new THREE.Group() };
  add(airliner.body, new THREE.CylinderGeometry(1.0, 1.0, 6.2, 28, 1, true), new THREE.MeshStandardMaterial({ map: winTex, roughness: 0.35, metalness: 0.2, side: THREE.DoubleSide }), 0, 0.42, 0.6, Math.PI / 2);
  add(airliner.body, new THREE.SphereGeometry(1.0, 28, 16, 0, Math.PI * 2, 0, Math.PI / 2), white, 0, 0.42, 3.7, Math.PI / 2);   // tail cone
  for (const [side, sx] of [['left', -1], ['right', 1]]) {
    const g = airliner[side];
    add(g, new THREE.CylinderGeometry(0.34, 0.3, 1.5, 22), white, sx * 2.5, -0.42, 0.15, Math.PI / 2);          // engine nacelle
    add(g, new THREE.CylinderGeometry(0.24, 0.24, 0.05, 22), dark, sx * 2.5, -0.42, -0.61, Math.PI / 2);        // intake
    add(g, sculptBox(0.08, 0.36, 0.5, { radius: 0.6 }), trim, sx * 2.5, -0.12, 0.25);                              // pylon
    add(g, sculptBox(0.07, 0.75, 0.55, { radius: 0.6, airfoil: 0.3, airfoilAxis: 'x', sweep: 0.3 }), white, sx * 6.0, 0.4, 0.95, 0, 0, -sx * 0.25); // winglets
  }
  // ---- Semi-truck tractor (cab only, no trailer): sleeper box, tall stacks, fifth wheel, fuel tanks ----
  const semi = new THREE.Group();
  add(semi, sculptBox(1.78, 1.05, 1.15, { radius: 0.35, crown: 0.1 }), paint, 0, 1.25, 0.95);      // sleeper box
  add(semi, sculptBox(1.7, 0.32, 0.9, { radius: 0.5, taperFront: 0.3 }), paint, 0, 1.92, 0.2);      // roof fairing
  add(semi, sculptBox(1.2, 0.95, 0.12, { radius: 0.3 }), chrome, 0, 0.42, -2.18);                   // tall grille
  add(semi, sculptBox(1.95, 0.28, 0.3, { radius: 0.5 }), chrome, 0, -0.05, -2.32);                 // big bumper
  for (const sx of [-1, 1]) {
    add(semi, tube(0.075, 2.3), chrome, sx * 0.9, 1.45, 0.42);                                       // exhaust stacks
    add(semi, tube(0.09, 0.08), dark, sx * 0.9, 2.62, 0.42);                                         // stack caps
    add(semi, tube(0.26, 0.9, 18), chrome, sx * 0.95, 0.12, 0.25, 0, 0, Math.PI / 2 * 0);            // fuel tanks
    add(semi, tube(0.04, 0.42), chrome, sx * 0.45, 2.12, -0.15, Math.PI / 2, 0, 0);                  // air horns
    add(semi, sculptBox(0.06, 0.5, 0.3, { radius: 0.4 }), dark, sx * 1.0, 1.15, -0.9);               // mirrors
  }
  semi.children.filter((m) => m.geometry.type === 'CylinderGeometry' && Math.abs(m.position.y - 0.12) < 0.01).forEach((m) => { m.rotation.set(Math.PI / 2, 0, 0); });
  add(semi, tube(0.62, 0.08, 24), dark, 0, 0.52, 1.95);                                              // fifth wheel plate
  add(semi, sculptBox(1.6, 0.14, 1.6, { radius: 0.2 }), dark, 0, 0.36, 2.0);                        // rear deck
  for (const sx of [-1, 1]) add(semi, sculptBox(0.12, 0.5, 0.04, { radius: 0.4 }), dark, sx * 0.82, 0.05, 2.75); // mud flaps
  return { truck, hyper, semi, delta, airliner, deltaGeo };
}

// How each model arranges the shared car parts (cab length, canopy height, wheel size).
export const CAR_LAYOUT = {
  gt:       { roof: [1, 1, 1], roofZ: 0, trunk: 1, wheel: [1, 1, 1] },
  truck:    { roof: [1, 1.05, 0.62], roofZ: -0.25, trunk: 0.0001, wheel: [1.22, 1.3, 1.3] },
  supercar: { roof: [0.94, 0.7, 0.78], roofZ: 0.12, trunk: 1, wheel: [1.4, 0.98, 0.98] },
  semi:     { roof: [1.05, 1.25, 0.55], roofZ: -0.55, trunk: 0.0001, wheel: [1.35, 1.38, 1.38] },
};

// ---- Boat kit: V-hull, side pontoons, outboard motor with spinning prop, windscreen ----
export function buildBoatKit(THREE, sculptBox, mats) {
  const { paint, trim, chrome } = mats;
  // Emergency fire boat: red hull, white stripe, wheelhouse, light bar and two water cannons.
  const hullMat = new THREE.MeshStandardMaterial({ color: '#b91c1c', roughness: 0.35, metalness: 0.15 });
  const stripe = new THREE.MeshStandardMaterial({ color: '#f8fafc', roughness: 0.4 });
  const g = new THREE.Group();
  // Deep-V hull, wider than the car so it reads clearly as a boat, with a raised pointed bow.
  const shape = new THREE.Shape();
  shape.moveTo(0, -0.6); shape.quadraticCurveTo(1.1, -0.45, 1.24, 0.15); shape.lineTo(-1.24, 0.15); shape.quadraticCurveTo(-1.1, -0.45, 0, -0.6);
  const LEN = 5.45, Z0 = -3.0;
  const hullGeo = new THREE.ExtrudeGeometry(shape, { depth: LEN, bevelEnabled: true, bevelSize: 0.05, bevelThickness: 0.05, bevelSegments: 3, curveSegments: 14, steps: 24 });
  hullGeo.translate(0, 0, Z0);
  const bowK = (z) => Math.min(1, Math.max(0, (-1.6 - z) / 1.45));
  const p = hullGeo.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const z = p.getZ(i), k = bowK(z);
    if (k <= 0) continue;
    const y = p.getY(i), low = (0.15 - y) / 0.75; // 0 at gunwale, 1 at keel
    p.setX(i, p.getX(i) * (1 - 0.94 * k * k));
    p.setY(i, y + 0.42 * k * k * low + 0.16 * k * (1 - low));
  }
  hullGeo.computeVertexNormals();
  const hull = new THREE.Mesh(hullGeo, hullMat);
  hull.position.y = -0.2;
  g.add(hull);
  // Rub rail around the gunwale, following the bow taper.
  const pts = [];
  const rim = (side, z) => { const k = bowK(z); return new THREE.Vector3(side * 1.27 * (1 - 0.94 * k * k), 0.15 + 0.16 * k - 0.2, z); };
  for (let i = 0; i <= 20; i++) pts.push(rim(1, Z0 + LEN - (i / 20) * LEN));
  for (let i = 1; i < 20; i++) pts.push(rim(-1, Z0 + (i / 20) * LEN));
  const rail = new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts, true), 120, 0.055, 8, true), stripe);
  g.add(rail);
  // Waterline stripe
  const wl = new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts.map((v) => new THREE.Vector3(v.x * 0.93, v.y - 0.33, v.z)), true), 120, 0.03, 6, true), trim);
  g.add(wl);
  // Wheelhouse with wrap-around windows.
  const white = new THREE.MeshStandardMaterial({ color: '#f1f5f9', roughness: 0.45 });
  const glassM = new THREE.MeshStandardMaterial({ color: '#0f172a', roughness: 0.1, metalness: 0.6 });
  const house = new THREE.Mesh(sculptBox(1.5, 0.75, 1.5, { radius: 0.35, crown: 0.1 }), white);
  house.position.set(0, 0.42, 0.55); g.add(house);
  const win = new THREE.Mesh(sculptBox(1.52, 0.28, 1.2, { radius: 0.4 }), glassM);
  win.position.set(0, 0.55, 0.45); g.add(win);
  const roof = new THREE.Mesh(sculptBox(1.6, 0.1, 1.62, { radius: 0.5 }), trim);
  roof.position.set(0, 0.84, 0.55); g.add(roof);
  // Light bar: red and blue halves flash (driven by the boat update).
  const lightRed = new THREE.MeshStandardMaterial({ color: '#ef4444', emissive: '#ef4444', emissiveIntensity: 2 });
  const lightBlue = new THREE.MeshStandardMaterial({ color: '#3b82f6', emissive: '#3b82f6', emissiveIntensity: 2 });
  const lr = new THREE.Mesh(sculptBox(0.5, 0.12, 0.18, { radius: 0.6 }), lightRed); lr.position.set(-0.3, 0.95, 0.4);
  const lb = new THREE.Mesh(sculptBox(0.5, 0.12, 0.18, { radius: 0.6 }), lightBlue); lb.position.set(0.3, 0.95, 0.4);
  g.add(lr, lb);
  // Two water cannons (monitors): one on the bow, one on the wheelhouse roof.
  const cannons = [];
  const brass = new THREE.MeshStandardMaterial({ color: '#d4a017', roughness: 0.3, metalness: 0.9 });
  for (const [cy, cz, pitch] of [[0.2, -1.6, 0.45], [1.0, 0.9, 0.35]]) {
    const mount = new THREE.Group(); mount.position.set(0, cy, cz);
    const base = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.16, 0.24, 12), brass); mount.add(base);
    const barrel = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.09, 0.7, 12), brass);
    barrel.rotation.x = -Math.PI / 2 + pitch; barrel.position.set(0, 0.2, -0.3); mount.add(barrel);
    g.add(mount); cannons.push({ mount, pitch });
  }
  // Rescue ladder along the wheelhouse side + bow rails.
  for (const lx of [-0.78, 0.78]) {
    const rail = new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.04, 2.2), chrome); rail.position.set(lx * 1.25, 0.35, -1.3); g.add(rail);
  }
  const ladder = new THREE.Group(); ladder.position.set(0.77, 0.4, 1.0);
  for (const ly of [-0.12, 0.12]) { const s2 = new THREE.Mesh(new THREE.BoxGeometry(0.03, 0.03, 1.1), chrome); s2.position.y = ly; ladder.add(s2); }
  for (let k = 0; k < 6; k++) { const rung = new THREE.Mesh(new THREE.BoxGeometry(0.03, 0.26, 0.03), chrome); rung.position.z = -0.5 + k * 0.2; ladder.add(rung); }
  g.add(ladder);
  // Water-cannon jet particles.
  const JN = 140, jpos = new Float32Array(JN * 3);
  const jg = new THREE.BufferGeometry(); jg.setAttribute('position', new THREE.BufferAttribute(jpos, 3));
  const jets = new THREE.Points(jg, new THREE.PointsMaterial({ color: '#bae6fd', size: 0.26, transparent: true, opacity: 0.85, depthWrite: false }));
  jets.frustumCulled = false;

  // outboard motor
  const motor = new THREE.Group(); motor.position.set(0, 0.1, 2.62);
  const cowl = new THREE.Mesh(sculptBox(0.42, 0.55, 0.5, { radius: 0.7, crown: 0.2 }), trim); cowl.position.y = 0.2; motor.add(cowl);
  const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.09, 0.9, 12), chrome); leg.position.y = -0.4; motor.add(leg);
  const prop = new THREE.Group(); prop.position.set(0, -0.82, 0.12); motor.add(prop);
  for (let k = 0; k < 3; k++) { const bl = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.32, 0.03), chrome); bl.rotation.z = (k * Math.PI * 2) / 3; bl.position.y = 0; prop.add(bl); }
  g.add(motor);
  // wake/spray particles
  const N = 60, pos = new Float32Array(N * 3);
  const sg = new THREE.BufferGeometry(); sg.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  const spray = new THREE.Points(sg, new THREE.PointsMaterial({ color: '#e0f2fe', size: 0.18, transparent: true, opacity: 0.8, depthWrite: false }));
  spray.frustumCulled = false;
  return { group: g, hull, motor, prop, spray, sprayVel: new Float32Array(N * 3), sprayAge: new Float32Array(N).fill(9),
    lightRed, lightBlue, cannons, jets, jetVel: new Float32Array(JN * 3), jetAge: new Float32Array(JN).fill(9) };
}
