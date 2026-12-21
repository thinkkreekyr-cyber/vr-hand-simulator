import * as THREE from 'three';

/**
 * Original race venues (own designs and names):
 *  - CYCLONE BOWL: a short banked stadium oval ringed by grandstands and light towers.
 *  - NEON HEIGHTS GRAND PRIX: a street circuit wrapped around the city, with kerbs, barriers,
 *    tyre stacks, a start gantry and a grandstand on the main straight.
 *  - SKY SPIRAL: a drivable helix tower that climbs to a rooftop platform 55 m up.
 * Rounded-rectangle paths are shared by the oval and the street circuit.
 */

// Point on a rounded rectangle centre line. t in [0,1), off = outward offset from the centre line.
export function rrPoint(s, t, off = 0) {
  const sx = (s.hx - s.rc) * 2, sz = (s.hz - s.rc) * 2, arc = (Math.PI / 2) * s.rc;
  const L = 2 * sx + 2 * sz + 4 * arc;
  let d = (((t % 1) + 1) % 1) * L;
  // Start mid bottom-straight (+z side), going toward +x (anticlockwise seen from above is -z... keep simple).
  const segs = [
    ['line', sx / 2, [0, s.hz], [1, 0]],
    ['arc', arc, [s.hx - s.rc, s.hz - s.rc], 0.5 * Math.PI, 0],
    ['line', sz, [s.hx, s.hz - s.rc], [0, -1]],
    ['arc', arc, [s.hx - s.rc, -(s.hz - s.rc)], 0, -0.5 * Math.PI],
    ['line', sx, [s.hx - s.rc, -s.hz], [-1, 0]],
    ['arc', arc, [-(s.hx - s.rc), -(s.hz - s.rc)], -0.5 * Math.PI, -Math.PI],
    ['line', sz, [-s.hx, -(s.hz - s.rc)], [0, 1]],
    ['arc', arc, [-(s.hx - s.rc), s.hz - s.rc], Math.PI, 0.5 * Math.PI],
    ['line', sx / 2, [-(s.hx - s.rc), s.hz], [1, 0]],
  ];
  for (const g of segs) {
    if (d > g[1] && g !== segs[segs.length - 1]) { d -= g[1]; continue; }
    if (g[0] === 'line') {
      const [p, dir] = [g[2], g[3]];
      const x = p[0] + dir[0] * d, z = p[1] + dir[1] * d;
      const nx = -dir[1], nz = dir[0]; // outward normal
      return { x: s.cx + x + nx * off, z: s.cz + z + nz * off, nx, nz, corner: false };
    }
    const a = g[3] + (g[4] - g[3]) * (d / g[1]);
    const nx = Math.cos(a), nz = Math.sin(a);
    return { x: s.cx + g[2][0] + nx * (s.rc + off), z: s.cz + g[2][1] + nz * (s.rc + off), nx, nz, corner: true };
  }
  return null;
}

// Signed offset of (x,z) from a rounded rectangle centre line (+ = outside) and whether it's on a corner.
function rrOffset(s, x, z) {
  const qx = Math.abs(x - s.cx) - (s.hx - s.rc), qz = Math.abs(z - s.cz) - (s.hz - s.rc);
  if (qx > 0 && qz > 0) return { off: Math.hypot(qx, qz) - s.rc, corner: true };
  return { off: Math.max(qx, qz) - s.rc, corner: false };
}

function stripeTexture(a, b, n = 8, w = 64, h = 8) {
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  const g = c.getContext('2d');
  for (let i = 0; i < n; i++) { g.fillStyle = i % 2 ? b : a; g.fillRect((i * w) / n, 0, w / n + 1, h); }
  const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

function crowdTexture() {
  const c = document.createElement('canvas'); c.width = 256; c.height = 128;
  const g = c.getContext('2d');
  g.fillStyle = '#334155'; g.fillRect(0, 0, 256, 128);
  const cols = ['#f87171', '#fbbf24', '#34d399', '#60a5fa', '#f472b6', '#e2e8f0', '#a78bfa', '#fb923c'];
  for (let row = 0; row < 16; row++) {
    g.fillStyle = 'rgba(15,23,42,0.6)'; g.fillRect(0, row * 8 + 6, 256, 2);
    for (let i = 0; i < 64; i++) {
      if (Math.random() < 0.12) continue;
      g.fillStyle = cols[(Math.random() * cols.length) | 0];
      g.fillRect(i * 4 + 1, row * 8 + 1, 3, 4);
    }
  }
  const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

function signTexture(title, sub, accent = '#fbbf24') {
  const c = document.createElement('canvas'); c.width = 512; c.height = 128;
  const g = c.getContext('2d');
  g.fillStyle = '#0b1220'; g.fillRect(0, 0, 512, 128);
  g.strokeStyle = accent; g.lineWidth = 6; g.strokeRect(4, 4, 504, 120);
  g.fillStyle = accent; g.textAlign = 'center';
  let fs = 54; g.font = `900 ${fs}px Arial`;
  while (g.measureText(title).width > 470 && fs > 20) { fs -= 2; g.font = `900 ${fs}px Arial`; }
  g.fillText(title, 256, 66);
  g.fillStyle = '#e2e8f0'; g.font = '700 22px Arial'; g.fillText(sub, 256, 104);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

/** Banked surface height of the stadium oval (also used by the terrain height field). */
export function stadiumHeightAt(s, x, z) {
  if (!s) return 0;
  const qx = Math.max(0, Math.abs(x - s.cx) - s.Ls);
  const r = Math.hypot(qx, z - s.cz);
  // East turn carries the BIG WALL: a much taller, steeper wall-ride lane you can drive up for a moment.
  const big = s.bigWall ? smooth01((x - s.cx - s.Ls * 0.4) / 50) : 0;
  // South gate: the wall and its back slope flatten out so you can drive straight in from the road.
  const gate = z > s.cz ? smooth01(1 - (Math.abs(x - s.cx) - 10) / 14) : 0;
  const wl = (s.wallLane || 0) + 7 * big, wh = ((s.wallH || 0) + 21 * big) * (1 - gate);
  const top = s.H + wh;
  const back = s.backSlope ? Math.max(3, top * s.backSlope) : 3;
  if (r < s.inner || r > s.outer + back) return 0;
  if (r > s.outer) return s.backSlope ? top * smooth01(1 - (r - s.outer) / back) : 0; // grassy back slope, no cliff
  const u = Math.min(1, (r - s.inner) / (s.outer - s.inner));
  const tf = Math.min(1, qx / 28); const bank = tf * tf * (3 - 2 * tf);
  let h = s.H * u * u * (0.08 + 0.92 * bank);
  // Wall-ride lane: the last few metres curve up steeply (to ~72 deg) all the way round, so with
  // enough speed the car is pressed onto the wall and can drive along it.
  if (wl > 0) { const w = Math.max(0, (r - (s.outer - wl)) / wl); h += wh * Math.pow(Math.min(1, w), 2.2); }
  return h;
}
const smooth01 = (t) => { const k = Math.min(1, Math.max(0, t)); return k * k * (3 - 2 * k); };

export class Circuits {
  constructor(facility, terrain, scene) {
    this.f = facility; this.t = terrain; this.scene = scene;
    this.spawns = {};
    this.lapCircuits = [];
    this.stadium = terrain.stadium || null;
    this.gp = terrain.city ? { cx: terrain.city.x, cz: terrain.city.z, hx: terrain.city.half + 18, hz: terrain.city.half + 18, rc: 30, halfW: 9 } : null;
    this.spiral = terrain.spiralSite ? { cx: terrain.spiralSite.x, cz: terrain.spiralSite.z, rIn: 10, rOut: 32, pitch: 9.5, turns: 6 } : null;
    if (this.spiral) this.spiral.top = this.spiral.pitch * this.spiral.turns;
    try { if (this.stadium) this._buildStadium(); } catch (e) { console.warn('stadium', e); }
    try { if (this.gp) this._buildGrandPrix(); } catch (e) { console.warn('grand prix', e); }
    try { if (this.spiral) this._buildSpiral(); } catch (e) { console.warn('spiral', e); }
  }

  // ---------- shared helpers ----------
  _ribbon(spec, offA, offB, yFn, mat, segs = 400, uRepeat = 1) {
    const pos = [], uv = [], idx = [], ok = [];
    for (let i = 0; i <= segs; i++) {
      const t = i / segs;
      const a = rrPoint(spec, t, offA), b = rrPoint(spec, t, offB);
      const ya = yFn(a.x, a.z, offA, t), yb = yFn(b.x, b.z, offB, t);
      ok.push(ya !== null && yb !== null); // null = leave a gap here
      pos.push(a.x, ya ?? 0, a.z, b.x, yb ?? 0, b.z);
      uv.push(t * uRepeat, 0, t * uRepeat, 1);
    }
    for (let i = 0; i < segs; i++) if (ok[i] && ok[i + 1]) { const k = i * 2; idx.push(k, k + 2, k + 1, k + 1, k + 2, k + 3); }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    g.setIndex(idx); g.computeVertexNormals();
    const m = new THREE.Mesh(g, mat);
    this.scene.add(m);
    return m;
  }

  _sign(x, y, z, rotY, title, sub, accent, w = 22) {
    const mat = new THREE.MeshBasicMaterial({ map: signTexture(title, sub, accent) });
    const board = new THREE.Mesh(new THREE.PlaneGeometry(w, w / 4), mat);
    board.position.set(x, y, z); board.rotation.y = rotY;
    const back = new THREE.Mesh(new THREE.PlaneGeometry(w, w / 4), mat);
    back.position.copy(board.position); back.rotation.y = rotY + Math.PI;
    this.scene.add(board, back);
    const postMat = this._postMat ||= new THREE.MeshStandardMaterial({ color: '#475569', metalness: 0.6, roughness: 0.4 });
    for (const s of [-1, 1]) {
      const p = new THREE.Mesh(new THREE.BoxGeometry(0.6, y, 0.6), postMat);
      p.position.set(x + Math.cos(rotY) * s * (w / 2 + 0.5), y / 2, z - Math.sin(rotY) * s * (w / 2 + 0.5));
      this.scene.add(p);
    }
  }

  // ---------- CYCLONE BOWL stadium oval ----------
  /** Height of the oval's banked surface (used by the terrain height field). */
  stadiumHeight(x, z) { return stadiumHeightAt(this.stadium, x, z); }

  _buildStadium() {
    const s = this.stadium;
    const spec = { cx: s.cx, cz: s.cz, hx: s.Ls + (s.inner + s.outer) / 2, hz: (s.inner + s.outer) / 2, rc: (s.inner + s.outer) / 2 };
    this.stadiumSpec = spec;
    const half = (s.outer - s.inner) / 2;
    const hy = (x, z) => this.stadiumHeight(x, z) + 0.04;
    // Track surface with lane stripes
    const asphalt = new THREE.MeshStandardMaterial({ color: '#2a2f38', roughness: 0.9, side: THREE.DoubleSide });
    const NS = 14; // strips across the width (denser on the steep wall lane)
    for (let k = 0; k < NS; k++) {
      const a = -half + (2 * half) * Math.pow(k / NS, 0.8), b = -half + (2 * half) * Math.pow((k + 1) / NS, 0.8);
      this._ribbon(spec, a, b, hy, asphalt, 260);
    }
    const wallPaint = new THREE.MeshStandardMaterial({ color: '#f97316', roughness: 0.6, side: THREE.DoubleSide });
    this._ribbon(spec, half - (s.wallLane || 0) - 0.3, half - (s.wallLane || 0) + 0.3, (x, z) => hy(x, z) + 0.03, wallPaint, 260);
    const white = new THREE.MeshBasicMaterial({ color: '#e2e8f0' });
    for (const o of [-half + 0.6, half - 0.6]) this._ribbon(spec, o - 0.25, o + 0.25, (x, z) => hy(x, z) + 0.02, white, 360);
    const apron = new THREE.MeshStandardMaterial({ color: '#3f4652', roughness: 0.95 });
    this._ribbon(spec, -half - 5, -half, () => 0.05, apron, 200);
    // Start/finish checker across the north straight
    const chk = new THREE.Mesh(new THREE.PlaneGeometry(2.4, s.outer - s.inner), new THREE.MeshBasicMaterial({ map: stripeTexture('#ffffff', '#111111', 12, 96, 8) }));
    chk.rotation.x = -Math.PI / 2; chk.rotation.z = Math.PI / 2;
    chk.material.map.repeat.set(1, 1);
    chk.position.set(s.cx, hy(s.cx, s.cz - (s.inner + s.outer) / 2) + 0.03, s.cz - (s.inner + s.outer) / 2);
    this.scene.add(chk);
    // Open venue: no outer wall, fence or grandstands. Behind the wall a grassy slope runs down to the ground.
    this.stadiumOpen = true;
    const grass = new THREE.MeshStandardMaterial({ color: '#3b6a2c', roughness: 1, side: THREE.DoubleSide });
    for (const [a, b] of [[0, 0.2], [0.2, 0.45], [0.45, 0.7], [0.7, 1]]) {
      const back = (s.H + s.wallH + 21) * s.backSlope; // ribbon reaches the widest slope; height fn returns 0 past the real one
      this._ribbon(spec, half + a * back, half + b * back, (x, z, o) => this.stadiumHeight(x, z) + 0.03, grass, 320);
    }
    const bigPaint = new THREE.MeshStandardMaterial({ color: '#0ea5e9', roughness: 0.55, side: THREE.DoubleSide });
    this._ribbon(spec, half - 1.6, half - 1.0, (x, z) => (x > s.cx + s.Ls * 0.4 ? hy(x, z) + 0.05 : null), bigPaint, 300);
    this._sign(s.cx + s.Ls + s.outer + 70, 14, s.cz, -Math.PI / 2, 'THE BIG WALL', 'HIT IT FAST · DRIVE THE CURVE', '#0ea5e9', 26);
    // Light towers at the four corners
    const lightMat = new THREE.MeshStandardMaterial({ color: '#fef9c3', emissive: '#fef3c7', emissiveIntensity: 2.2 });
    for (const t of [0.125, 0.375, 0.625, 0.875]) {
      const p = rrPoint(spec, t + 0.06, half + 46);
      const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.6, 0.9, 58, 8), this._postMat ||= new THREE.MeshStandardMaterial({ color: '#475569', metalness: 0.6, roughness: 0.4 }));
      pole.position.set(p.x, 29, p.z);
      const panel = new THREE.Mesh(new THREE.BoxGeometry(9, 4, 0.8), lightMat);
      panel.position.set(p.x, 59, p.z); panel.lookAt(s.cx, 0, s.cz);
      this.scene.add(pole, panel);
    }
    // Gate road + sign
    const gx = s.cx, gz = s.cz + s.outer + 50;
    const road = new THREE.Mesh(new THREE.PlaneGeometry(22, 60).rotateX(-Math.PI / 2), asphalt);
    road.position.set(gx, 0.05, s.cz + s.outer + 30); this.scene.add(road);
    this._sign(gx, 12, gz, 0, 'CYCLONE BOWL', 'STADIUM OVAL · LAP TIMER', '#f97316', 26);
    this.spawns.stadium = { label: 'Cyclone Bowl Stadium', x: gx, z: gz + 12, yaw: 0 };
    // Laps: four corners in order, line on the north straight.
    const gates = [0.0, 0.25, 0.5, 0.75].map((t) => { const p = rrPoint(spec, t + 0.5, 0); return { x: p.x, z: p.z, r: half + 6 }; });
    this.lapCircuits.push({ name: 'CYCLONE BOWL', gates });
  }

  _stadiumGate(x, z) {
    const s = this.stadium;
    return Math.abs(x - s.cx) < 12 && z > s.cz;
  }

  // ---------- NEON HEIGHTS GRAND PRIX street circuit ----------
  isPaved(x, z) {
    if (this.gp) { const o = rrOffset(this.gp, x, z).off; if (Math.abs(o) <= this.gp.halfW + 1) return true; }
    if (this.stadium) {
      const s = this.stadium, r = Math.hypot(Math.max(0, Math.abs(x - s.cx) - s.Ls), z - s.cz);
      if (r >= s.inner - 5 && r <= s.outer + 1) return true;
      if (Math.abs(x - s.cx) < 11 && z > s.cz + s.outer && z < s.cz + s.outer + 61) return true;
    }
    if (this.spiral && Math.hypot(x - this.spiral.cx, z - this.spiral.cz) < this.spiral.rOut + 2) return true;
    return false;
  }

  _gpGap(x, z) {
    const g = this.gp; // openings in the outer barrier at the middle of each side
    return (Math.abs(x - g.cx) < 14 && Math.abs(z - g.cz) > g.hz - 30) || (Math.abs(z - g.cz) < 14 && Math.abs(x - g.cx) > g.hx - 30);
  }

  _buildGrandPrix() {
    const g = this.gp, hw = g.halfW;
    const asphalt = new THREE.MeshStandardMaterial({ color: '#262a31', roughness: 0.92, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 });
    this._ribbon(g, -hw, hw, () => 0.07, asphalt, 400);
    // Red/white kerbs on both edges, raised a touch
    const kerb = new THREE.MeshStandardMaterial({ map: stripeTexture('#dc2626', '#f8fafc', 2, 32, 8), roughness: 0.7 });
    kerb.map.repeat.set(1, 1);
    for (const [a, b] of [[-hw - 1.4, -hw], [hw, hw + 1.4]]) this._ribbon(g, a, b, (x, z, o) => 0.1 + (Math.abs(o) > hw + 0.7 ? 0 : 0.05), kerb, 400, 520);
    // No outer barrier: the street circuit is open to the city on every side.
    // Tyre stacks on the outside of every corner
    const tyreMat = new THREE.MeshStandardMaterial({ color: '#111827', roughness: 0.95 });
    const tyreGeo = new THREE.CylinderGeometry(0.45, 0.45, 1.6, 10);
    for (const c of [[1, 1], [1, -1], [-1, -1], [-1, 1]]) {
      const ccx = g.cx + c[0] * (g.hx - g.rc), ccz = g.cz + c[1] * (g.hz - g.rc);
      for (let k = 0; k <= 8; k++) {
        const a = Math.atan2(c[1], c[0]) + (k / 8 - 0.5) * (Math.PI / 2);
        const m = new THREE.Mesh(tyreGeo, tyreMat);
        m.position.set(ccx + Math.cos(a) * (g.rc + hw + 3.4), 0.8, ccz + Math.sin(a) * (g.rc + hw + 3.4));
        this.scene.add(m);
      }
    }
    // Start/finish on the south straight: checker, grid boxes, gantry with start lights
    const sz = g.cz + g.hz;
    const chk = new THREE.Mesh(new THREE.PlaneGeometry(2.4, hw * 2), new THREE.MeshBasicMaterial({ map: stripeTexture('#ffffff', '#111111', 12, 96, 8) }));
    chk.rotation.x = -Math.PI / 2; chk.rotation.z = Math.PI / 2; chk.position.set(g.cx, 0.11, sz); this.scene.add(chk);
    const gridMat = new THREE.MeshBasicMaterial({ color: '#f8fafc' });
    for (let k = 1; k <= 6; k++) {
      const gb = new THREE.Mesh(new THREE.PlaneGeometry(0.3, 4).rotateX(-Math.PI / 2), gridMat);
      gb.position.set(g.cx - k * 9, 0.11, sz + (k % 2 ? -3.5 : 3.5)); this.scene.add(gb);
    }
    this._sign(g.cx + 6, 9, sz, Math.PI / 2, 'NEON HEIGHTS GRAND PRIX', 'STREET CIRCUIT · LAP TIMER', '#22d3ee', 24);
    const lampOff = new THREE.MeshStandardMaterial({ color: '#7f1d1d', emissive: '#ef4444', emissiveIntensity: 1.6 });
    for (let k = 0; k < 5; k++) {
      const lamp = new THREE.Mesh(new THREE.SphereGeometry(0.42, 12, 8), lampOff);
      lamp.position.set(g.cx + 6, 12.6, sz - 4 + k * 2); this.scene.add(lamp);
    }
    // Grandstand outside the main straight
    const crowd = new THREE.MeshStandardMaterial({ map: crowdTexture(), roughness: 0.9 });
    crowd.map.repeat.set(10, 1);
    const stand = new THREE.Mesh(new THREE.PlaneGeometry(220, 26), crowd);
    stand.rotation.x = -Math.PI / 2 + 0.5; stand.position.set(g.cx, 6, sz + hw + 18);
    const standBack = new THREE.Mesh(new THREE.BoxGeometry(220, 12.5, 1), new THREE.MeshStandardMaterial({ color: '#475569' }));
    standBack.position.set(g.cx, 6.2, sz + hw + 30);
    this.scene.add(stand, standBack);
    this.spawns.grandprix = { label: 'Neon Heights Grand Prix', x: g.cx - 20, z: sz, yaw: -Math.PI / 2 };
    const gates = [0.0, 0.25, 0.5, 0.75].map((t) => { const p = rrPoint(g, t, 0); return { x: p.x, z: p.z, r: hw + 8 }; });
    this.lapCircuits.push({ name: 'NEON HEIGHTS GP', gates });
  }

  // ---------- Grand Prix tube tunnels (drive up the walls / barrel-roll) ----------
  _buildGpTubes() {
    const g = this.gp, R = 9.5, axisY = R + 0.07;
    this.tubeR = R;
    this.tubeSegs = [];
    this.tubeGrid = new Map();
    const ranges = [[0.15, 0.45], [0.66, 0.84]]; // east straight + NE turn + part of north; most of the west straight
    const stripeTex = (() => {
      const c = document.createElement('canvas'); c.width = 64; c.height = 64; const x = c.getContext('2d');
      x.fillStyle = '#0b1220'; x.fillRect(0, 0, 64, 64);
      x.fillStyle = '#22d3ee'; x.fillRect(0, 0, 64, 6); x.fillStyle = '#f97316'; x.fillRect(0, 32, 64, 3);
      const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.colorSpace = THREE.SRGBColorSpace; return t;
    })();
    for (const [t0, t1] of ranges) {
      const pts = [];
      const L = 1772 * (t1 - t0), n = Math.ceil(L / 2);
      for (let i = 0; i <= n; i++) { const p = rrPoint(g, t0 + (t1 - t0) * (i / n), 0); pts.push(new THREE.Vector3(p.x, axisY, p.z)); }
      let cum = 0; const total = L;
      for (let i = 0; i < pts.length - 1; i++) {
        const A = pts[i], Bp = pts[i + 1];
        const T = Bp.clone().sub(A); const len = T.length(); T.multiplyScalar(1 / len);
        const seg = { A, T, len, first: i === 0, last: i === pts.length - 2, s0: cum, total };
        cum += len;
        const idx = this.tubeSegs.push(seg) - 1;
        const key = `${Math.floor(A.x / 25)},${Math.floor(A.z / 25)}`;
        for (const dx of [-1, 0, 1]) for (const dz of [-1, 0, 1]) {
          const k2 = `${Math.floor(A.x / 25) + dx},${Math.floor(A.z / 25) + dz}`;
          if (!this.tubeGrid.has(k2)) this.tubeGrid.set(k2, []);
          this.tubeGrid.get(k2).push(idx);
        }
        void key;
      }
      // Visual: shell (lit inside), twisted glowing stripes, entry rings.
      // Hand-built tube with the same flared radius as the physics, so what you see is what you ride.
      const radAt = (i) => { const sd = Math.min(i, n - i) * (L / n), k = Math.min(1, sd / 45); return R * (1 + 1.2 * (1 - k * k * (3 - 2 * k))); };
      const tubeGeo = (off) => {
        const RS = 32, pos = [], uvs = [], idx = [];
        for (let i = 0; i <= n; i++) {
          const P = pts[i], Q = pts[Math.min(n, i + 1)], Pp = pts[Math.max(0, i - 1)];
          const T = Q.clone().sub(Pp).setY(0).normalize(), N = new THREE.Vector3(-T.z, 0, T.x);
          const r = radAt(i) + off, cy = radAt(i) + 0.07;
          for (let j = 0; j <= RS; j++) {
            const a = (j / RS) * Math.PI * 2;
            pos.push(P.x + N.x * Math.cos(a) * r, cy + Math.sin(a) * r, P.z + N.z * Math.cos(a) * r);
            uvs.push((i / n) * (L / 6), j / RS + (i / n) * (L / 60)); // twisted stripes
          }
          if (i < n) for (let j = 0; j < RS; j++) { const k0 = i * (RS + 1) + j, k1 = k0 + RS + 1; idx.push(k0, k1, k0 + 1, k0 + 1, k1, k1 + 1); }
        }
        const geo = new THREE.BufferGeometry();
        geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
        geo.setIndex(idx); geo.computeVertexNormals(); return geo;
      };
      const shellMat = new THREE.MeshStandardMaterial({ color: '#1e293b', roughness: 0.6, metalness: 0.3, side: THREE.DoubleSide, transparent: true, opacity: 0.55 });
      this.scene.add(new THREE.Mesh(tubeGeo(0.15), shellMat));
      const stripes = new THREE.MeshBasicMaterial({ map: stripeTex.clone(), side: THREE.DoubleSide, transparent: true, opacity: 0.85 });
      stripes.map.needsUpdate = true;
      this.scene.add(new THREE.Mesh(tubeGeo(0.05), stripes));
      const ringMat = new THREE.MeshStandardMaterial({ color: '#22d3ee', emissive: '#22d3ee', emissiveIntensity: 1.6 });
      for (const [P, Q] of [[pts[0], pts[1]], [pts[pts.length - 1], pts[pts.length - 2]]]) {
        const rr = R * 2.2;
        const ring = new THREE.Mesh(new THREE.TorusGeometry(rr + 0.4, 0.4, 8, 48), ringMat);
        ring.position.set(P.x, rr + 0.07, P.z); ring.lookAt(Q.x, rr + 0.07, Q.z); this.scene.add(ring);
      }
    }
  }

  /** Tube radius at distance `s` along a tunnel: flares wide over the last 30 m so cars settle onto the road. */
  _tubeRadiusAt(sg, sLocal) {
    const d = Math.min(sg.s0 + sLocal, sg.total - sg.s0 - sLocal);
    const k = Math.min(1, Math.max(0, d / 45));
    return this.tubeR * (1 + 1.2 * (1 - k * k * (3 - 2 * k))); // mouths flare wider so the car settles before it exits
  }

  /** Segment of a tube tunnel whose axis is nearest (x,z), with the point's local frame. */
  _tubeNear(p) {
    if (!this.tubeSegs?.length) return null;
    const list = this.tubeGrid.get(`${Math.floor(p.x / 25)},${Math.floor(p.z / 25)}`);
    if (!list) return null;
    let best = null;
    for (const i of list) {
      const sg = this.tubeSegs[i];
      const rx = p.x - sg.A.x, ry = p.y - sg.A.y, rz = p.z - sg.A.z;
      let s = rx * sg.T.x + rz * sg.T.z;
      if ((s < 0 && sg.first) || (s > sg.len && sg.last)) continue; // past the tunnel mouth
      if (s < -1.5 || s > sg.len + 1.5) continue; // a neighbouring segment covers this point
      s = Math.max(0, Math.min(sg.len, s));
      const ax = sg.A.x + sg.T.x * s, az = sg.A.z + sg.T.z * s;
      const R = this._tubeRadiusAt(sg, s), ay = R + 0.07; // axis rises with the radius (tube stays tangent to the road)
      const d2 = (p.x - ax) ** 2 + (p.y - ay) ** 2 + (p.z - az) ** 2;
      const lat2 = (p.x - ax) ** 2 + (p.z - az) ** 2;
      if (!best || lat2 < best.lat2) best = { sg, ax, ay, az, d2, lat2, R };
      void ry;
    }
    return best;
  }

  /** Ray from a wheel mount along `dir` to the tube wall (from inside). */
  tubeHit(origin, dir, maxRay) {
    const nb = this._tubeNear(origin);
    if (!nb || nb.d2 > (nb.R + 0.6) ** 2) return null;
    const T = nb.sg.T;
    // Work in the plane perpendicular to the (locally straight) axis.
    const ox = origin.x - nb.ax, oy = origin.y - nb.ay, oz = origin.z - nb.az;
    const od = ox * T.x + oz * T.z, dd = dir.x * T.x + dir.z * T.z;
    const px = ox - T.x * od, py = oy, pz = oz - T.z * od;
    const vx = dir.x - T.x * dd, vy = dir.y, vz = dir.z - T.z * dd;
    const a = vx * vx + vy * vy + vz * vz, b = 2 * (px * vx + py * vy + pz * vz), c = px * px + py * py + pz * pz - nb.R ** 2;
    const disc = b * b - 4 * a * c;
    if (a < 1e-6 || disc < 0) return null;
    const tHit = (-b + Math.sqrt(disc)) / (2 * a); // exit point (we are inside)
    if (tHit < -0.3 || tHit > maxRay) return null;
    const hx = origin.x + dir.x * tHit, hy = origin.y + dir.y * tHit, hz = origin.z + dir.z * tHit;
    const n = new THREE.Vector3(px + vx * tHit, py + vy * tHit, pz + vz * tHit).multiplyScalar(-1).normalize();
    return { dist: tHit, point: new THREE.Vector3(hx, hy, hz), normal: n };
  }

  /** Keeps the car's centre inside the tube (soft wall) - the wheels do the actual riding. */
  resolveTube(position, velocity) {
    if (!this.tubeSegs?.length) return null;
    const nb = this._tubeNear(position);
    if (!nb) return null;
    const lim = nb.R - 0.55;
    const d = Math.sqrt(nb.d2);
    if (d > nb.R + 1.5 || d <= lim) return null;
    const nx = (position.x - nb.ax) / d, ny = (position.y - nb.ay) / d, nz = (position.z - nb.az) / d;
    position.x -= nx * (d - lim); position.y -= ny * (d - lim); position.z -= nz * (d - lim);
    const vn = velocity.x * nx + velocity.y * ny + velocity.z * nz;
    if (vn > 0) { velocity.x -= nx * vn; velocity.y -= ny * vn; velocity.z -= nz * vn; return { dv: vn, normal: new THREE.Vector3(-nx, -ny, -nz) }; }
    return { dv: 0, normal: null };
  }

  // ---------- SKY SPIRAL helix tower ----------
  /** Drivable surface of the spiral at or below probe height y (null when not over the tower). */
  helixSurface(x, y, z) {
    const s = this.spiral; if (!s) return null;
    const dx = x - s.cx, dz = z - s.cz, r = Math.hypot(dx, dz);
    if (r > s.rOut + 3) return null;
    const up = new THREE.Vector3(0, 1, 0);
    if (y >= s.top - 0.8) {
      // Launch kicker at the rooftop gap (angle pi): rises 2.4 m over the last 10 m before the edge.
      const th0 = Math.atan2(dz, dx);
      if (Math.abs(Math.abs(th0) - Math.PI) < 0.3 && r > s.rOut - 10 && r <= s.rOut + 0.5) {
        const u = Math.min(1, (r - (s.rOut - 10)) / 10), hk = 2.4 * u * u, slope = 4.8 * u / 10;
        return { height: s.top + hk, normal: new THREE.Vector3(slope * dx / r, 1, slope * dz / r).normalize(), mu: 1.0, crr: 0.012, zone: 'SKY SPIRAL LAUNCH' };
      }
      return { height: s.top, normal: up, mu: 1.0, crr: 0.014, zone: 'SKY SPIRAL ROOFTOP' };
    }
    if (r < s.rIn - 3) return null; // deep inside the solid core (walls keep the car out; wheels at the edge still find the deck)
    let th = Math.atan2(dz, dx); if (th < 0) th += Math.PI * 2;
    const base = (th / (Math.PI * 2)) * s.pitch;
    const k = Math.floor((y + 0.8 - base) / s.pitch);
    if (k < 0) return null;
    const h = Math.min(base + Math.min(k, s.turns - 1) * s.pitch, s.top);
    if (h < 0.3) return null; // ground-level start of the ramp: plain ground handles it
    const slope = s.pitch / (Math.PI * 2 * Math.max(r, 1));
    const tx = -Math.sin(th), tz = Math.cos(th);
    return { height: h, normal: new THREE.Vector3(-slope * tx, 1, -slope * tz).normalize(), mu: 1.0, crr: 0.014, zone: 'SKY SPIRAL' };
  }

  /** Keeps cars between the spiral's inner core and outer rail on the climbing levels. */
  resolveSpiralWalls(position, velocity) {
    const s = this.spiral; if (!s) return null;
    const dx = position.x - s.cx, dz = position.z - s.cz, r = Math.hypot(dx, dz);
    // Building shell (radius shellR): solid all round except the ground-floor door and the rooftop leap gap.
    const R = s.shellR;
    if (R && r > R - 1.4 && r < R + 1.4 && position.y < s.top + 1.2) {
      const th = Math.atan2(dz, dx);
      const door = th > -1.25 && th < -0.55 && position.y < 8;
      const leap = position.y > s.top - 1.5 && Math.abs(Math.abs(th) - Math.PI) < 0.32;
      if (!door && !leap) return r < R ? this._pushRadial(position, velocity, dx, dz, r, R - 1.4, -1) : this._pushRadial(position, velocity, dx, dz, r, R + 1.4, +1);
    }
    if (r > s.rOut + 2 || position.y > s.top + 4) return null;
    const surf = this.helixSurface(position.x, position.y, position.z);
    const onTop = position.y > s.top - 1.5;
    if (!onTop && (!surf || surf.height < 1.0 || position.y - surf.height > 3)) {
      // Ground level: the solid core still blocks.
      if (r < s.rIn && position.y < s.top) return this._pushRadial(position, velocity, dx, dz, r, s.rIn + 0.05, +1);
      return null;
    }
    if (onTop) {
      // Rooftop rail all round except a gap facing outward at angle ~pi (the "leap").
      const th = Math.atan2(dz, dx);
      if (Math.abs(Math.abs(th) - Math.PI) < 0.32) return null;
      if (r > s.rOut - 1.0) return this._pushRadial(position, velocity, dx, dz, r, s.rOut - 1.0, -1);
      return null;
    }
    if (r < s.rIn + 1.0) return this._pushRadial(position, velocity, dx, dz, r, s.rIn + 1.0, +1);
    if (r > s.rOut - 1.0) return this._pushRadial(position, velocity, dx, dz, r, s.rOut - 1.0, -1);
    return null;
  }

  /** Solid outer barrier of the street circuit (open at the four side gates). */
  resolveGpBarrier(position, velocity) {
    return null; // barrier removed (open city)
    const g = this.gp; if (!g || position.y > 4) return null;
    const { off } = rrOffset(g, position.x, position.z);
    const wall = g.halfW + 2.2;
    if (off < wall - 1.2 || off > wall + 1.5 || this._gpGap(position.x, position.z)) return null;
    // Outward normal from the rounded-rectangle geometry.
    const qx = Math.abs(position.x - g.cx) - (g.hx - g.rc), qz = Math.abs(position.z - g.cz) - (g.hz - g.rc);
    let nx, nz;
    if (qx > 0 && qz > 0) { const L = Math.hypot(qx, qz); nx = (qx / L) * Math.sign(position.x - g.cx); nz = (qz / L) * Math.sign(position.z - g.cz); }
    else if (qx > qz) { nx = Math.sign(position.x - g.cx); nz = 0; } else { nx = 0; nz = Math.sign(position.z - g.cz); }
    const inside = off < wall + 0.15;
    const sgn = inside ? -1 : 1, target = inside ? wall - 1.2 : wall + 1.5;
    const pen = Math.abs(off - target);
    position.x += nx * sgn * pen; position.z += nz * sgn * pen;
    const vn = (velocity.x * nx + velocity.z * nz) * sgn;
    if (vn < 0) { velocity.x -= nx * sgn * vn * 1.2; velocity.z -= nz * sgn * vn * 1.2; return { dv: -vn, normal: new THREE.Vector3(nx * sgn, 0, nz * sgn) }; }
    return { dv: 0, normal: null };
  }

  _pushRadial(position, velocity, dx, dz, r, target, sign) {
    const inv = 1 / Math.max(r, 0.01), nx = dx * inv * sign, nz = dz * inv * sign;
    position.x += nx * Math.abs(target - r); position.z += nz * Math.abs(target - r);
    const vn = velocity.x * nx + velocity.z * nz;
    if (vn < 0) { velocity.x -= nx * vn * 1.2; velocity.z -= nz * vn * 1.2; return { dv: -vn, normal: new THREE.Vector3(nx, 0, nz) }; }
    return { dv: 0, normal: null };
  }

  _buildSpiral() {
    const s = this.spiral;
    const N = s.turns * 72;
    const pos = [], idx = [];
    for (let i = 0; i <= N; i++) {
      const th = (i / 72) * Math.PI * 2, h = (i / 72) * s.pitch + 0.06;
      const c = Math.cos(th), sn = Math.sin(th);
      pos.push(s.cx + c * s.rIn, h, s.cz + sn * s.rIn, s.cx + c * s.rOut, h, s.cz + sn * s.rOut);
      pos.push(s.cx + c * s.rIn, h - 0.6, s.cz + sn * s.rIn, s.cx + c * s.rOut, h - 0.6, s.cz + sn * s.rOut);
      if (i < N) {
        const k = i * 4;
        idx.push(k, k + 1, k + 4, k + 1, k + 5, k + 4); // top
        idx.push(k + 2, k + 6, k + 3, k + 3, k + 6, k + 7); // underside
        idx.push(k + 1, k + 3, k + 5, k + 3, k + 7, k + 5); // outer edge
      }
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    geo.setIndex(idx); geo.computeVertexNormals();
    this.scene.add(new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ color: '#2b313b', roughness: 0.85, side: THREE.DoubleSide })));
    // Rails + glowing edge strip
    const railMat = new THREE.MeshStandardMaterial({ color: '#cbd5e1', metalness: 0.8, roughness: 0.3 });
    const glow = new THREE.MeshStandardMaterial({ color: '#22d3ee', emissive: '#22d3ee', emissiveIntensity: 1.8 });
    for (const [rr, mat, dy] of [[s.rOut - 0.2, railMat, 0.9], [s.rIn + 0.2, railMat, 0.9], [s.rOut + 0.05, glow, 0.02]]) {
      const pts = [];
      for (let i = 4; i <= N; i += 2) { const th = (i / 72) * Math.PI * 2; pts.push(new THREE.Vector3(s.cx + Math.cos(th) * rr, (i / 72) * s.pitch + dy, s.cz + Math.sin(th) * rr)); }
      this.scene.add(new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), N, mat === glow ? 0.08 : 0.12, 6, false), mat));
    }
    // Core column, outer posts, rooftop
    const conc = new THREE.MeshStandardMaterial({ color: '#64748b', roughness: 0.75 });
    const core = new THREE.Mesh(new THREE.CylinderGeometry(s.rIn - 0.4, s.rIn, s.top, 24), conc);
    core.position.set(s.cx, s.top / 2, s.cz); this.scene.add(core);
    for (let k = 0; k < 8; k++) {
      const a = (k / 8) * Math.PI * 2;
      const post = new THREE.Mesh(new THREE.CylinderGeometry(0.5, 0.6, s.top, 8), conc);
      post.position.set(s.cx + Math.cos(a) * (s.rOut + 0.9), s.top / 2, s.cz + Math.sin(a) * (s.rOut + 0.9));
      this.scene.add(post);
    }
    const roof = new THREE.Mesh(new THREE.CylinderGeometry(s.rOut, s.rOut, 0.6, 48), new THREE.MeshStandardMaterial({ color: '#334155', roughness: 0.8 }));
    roof.position.set(s.cx, s.top - 0.3, s.cz); this.scene.add(roof);
    const ring = new THREE.Mesh(new THREE.TorusGeometry(s.rOut - 1, 0.12, 6, 64, Math.PI * 2 - 0.64), railMat);
    ring.rotation.x = -Math.PI / 2; ring.rotation.z = Math.PI + 0.32; ring.position.set(s.cx, s.top + 0.9, s.cz);
    this.scene.add(ring);
    const pad = new THREE.Mesh(new THREE.CircleGeometry(6, 32).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: '#facc15' }));
    pad.position.set(s.cx, s.top + 0.02, s.cz); this.scene.add(pad);
    // Entry road leading onto the ramp start (ramp starts at angle 0, climbing toward +z)
    const ex = s.cx + (s.rIn + s.rOut) / 2;
    const road = new THREE.Mesh(new THREE.PlaneGeometry(s.rOut - s.rIn, 60).rotateX(-Math.PI / 2), new THREE.MeshStandardMaterial({ color: '#2b313b', roughness: 0.9 }));
    road.position.set(ex, 0.05, s.cz - 30); this.scene.add(road);
    this._sign(ex, 9, s.cz - 62, 0, 'SKY SPIRAL', `DRIVE UP ${Math.round(s.top)} M · ROOFTOP`, '#22d3ee', 20);
    this.spawns.spiral = { label: 'Sky Spiral Tower', x: ex, z: s.cz - 50, yaw: Math.PI };
    this._buildSpiralBuilding(conc, glow);
  }

  // ---------- the tower building around the spiral, and things to do in it ----------
  _buildSpiralBuilding(conc, glow) {
    const s = this.spiral, R = s.rOut + 4; s.shellR = R;
    const c = document.createElement('canvas'); c.width = 256; c.height = 256;
    const g = c.getContext('2d'); g.fillStyle = '#1e293b'; g.fillRect(0, 0, 256, 256);
    for (let i = 0; i < 8; i++) for (let j = 0; j < 8; j++) { g.fillStyle = Math.random() < 0.55 ? '#7dd3fc' : '#0f172a'; g.fillRect(i * 32 + 4, j * 32 + 6, 24, 18); }
    const tex = new THREE.CanvasTexture(c); tex.wrapS = tex.wrapT = THREE.RepeatWrapping; tex.repeat.set(14, Math.round(s.top / 8)); tex.colorSpace = THREE.SRGBColorSpace;
    const facade = new THREE.MeshStandardMaterial({ map: tex, emissiveMap: tex, emissive: '#ffffff', emissiveIntensity: 0.35, roughness: 0.4, metalness: 0.3, side: THREE.DoubleSide });
    // three.js cylinder angle a3 = pi/2 - th (our th = atan2(dz, dx))
    const band = (y0, y1, gapA, gapB) => {
      const len = gapA == null ? Math.PI * 2 : Math.PI * 2 - (gapB - gapA);
      const m = new THREE.Mesh(new THREE.CylinderGeometry(R, R, y1 - y0, 72, 1, true, gapA == null ? 0 : gapB, len), facade);
      m.position.set(s.cx, (y0 + y1) / 2, s.cz); this.scene.add(m); return m;
    };
    band(0, 8, Math.PI / 2 + 0.55, Math.PI / 2 + 1.25);        // ground floor with the door
    band(8, s.top, null);
    const parapet = new THREE.MeshStandardMaterial({ color: '#475569', roughness: 0.7, side: THREE.DoubleSide });
    const pm = new THREE.Mesh(new THREE.CylinderGeometry(R, R, 1.2, 72, 1, true, -Math.PI / 2 + 0.32, Math.PI * 2 - 0.64), parapet);
    pm.position.set(s.cx, s.top + 0.6, s.cz); this.scene.add(pm);
    const deck = new THREE.Mesh(new THREE.RingGeometry(s.rOut, R, 72).rotateX(-Math.PI / 2), parapet);
    deck.position.set(s.cx, s.top - 0.02, s.cz); this.scene.add(deck);
    // Door frame + sign over it
    const dth = -0.9, dx = s.cx + Math.cos(dth) * (R + 0.4), dz = s.cz + Math.sin(dth) * (R + 0.4);
    this._sign(dx, 10.5, dz, Math.PI / 2 - dth, 'SKY SPIRAL TOWER', 'COINS · CLIMB TIMER · ROOF LEAP', '#22d3ee', 18);
    // Rooftop kicker (matches helixSurface) + leap target on the ground outside the gap
    const kick = new THREE.Mesh(new THREE.BoxGeometry(10, 0.4, 10.5), new THREE.MeshStandardMaterial({ color: '#f97316', roughness: 0.6 }));
    const kg = kick.geometry, pa = kg.attributes.position;
    for (let i = 0; i < pa.count; i++) { const u = (5 - pa.getX(i)) / 10; pa.setY(i, pa.getY(i) > 0 ? 2.4 * u * u + 0.02 : 0); } // high end at -x (the edge)
    kg.computeVertexNormals();
    kick.position.set(s.cx - s.rOut + 5, s.top, s.cz); this.scene.add(kick);
    this.leapTarget = { x: s.cx - R - 75, z: s.cz };
    const tg = new THREE.Group();
    [[26, '#f8fafc'], [20, '#ef4444'], [14, '#f8fafc'], [8, '#ef4444'], [3, '#facc15']].forEach(([rr, col], k) => {
      const m = new THREE.Mesh(new THREE.CircleGeometry(rr, 48).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: col }));
      m.position.y = 0.06 + k * 0.01; tg.add(m);
    });
    tg.position.set(this.leapTarget.x, 0, this.leapTarget.z); this.scene.add(tg);
    // Coins up the ramp: 6 per turn, on the driving line
    const coinGeo = new THREE.CylinderGeometry(1.1, 1.1, 0.2, 20).rotateX(Math.PI / 2);
    const coinMat = new THREE.MeshStandardMaterial({ color: '#facc15', emissive: '#f59e0b', emissiveIntensity: 0.9, metalness: 0.8, roughness: 0.25 });
    this.coins = [];
    const n = s.turns * 6;
    this.coinMesh = new THREE.InstancedMesh(coinGeo, coinMat, n);
    for (let i = 0; i < n; i++) {
      const th = ((i + 0.5) / 6) * Math.PI * 2, rr = (s.rIn + s.rOut) / 2, y = ((i + 0.5) / 6) * s.pitch + 1.6;
      this.coins.push({ x: s.cx + Math.cos(th) * rr, y, z: s.cz + Math.sin(th) * rr, got: false });
    }
    this.scene.add(this.coinMesh);
    this._coinTmp = new THREE.Object3D(); this._coinSpin = 0;
    this.spiralClimb = { t: null, best: null }; this._leap = null;
  }

  /** Per-frame: spin and collect coins, time the climb, score the roof leap. */
  update(dt, P, toast) {
    const s = this.spiral; if (!s || !this.coins) return;
    const dx = P.x - s.cx, dz = P.z - s.cz, r = Math.hypot(dx, dz);
    this._coinSpin += dt * 2.5;
    const o = this._coinTmp;
    if (r < s.shellR + 60 || this._coinDirty) {
      this._coinDirty = false;
      let got = 0;
      this.coins.forEach((c, i) => {
        if (!c.got && Math.abs(P.y - c.y) < 2.6 && (P.x - c.x) ** 2 + (P.z - c.z) ** 2 < 9) { c.got = true; toast?.(`SPIRAL COIN ${this.coins.filter((k) => k.got).length}/${this.coins.length}`, '#facc15'); }
        if (c.got) got++;
        o.position.set(c.x, c.got ? -50 : c.y, c.z); o.rotation.set(0, this._coinSpin + i, 0); o.updateMatrix();
        this.coinMesh.setMatrixAt(i, o.matrix);
      });
      this.coinMesh.instanceMatrix.needsUpdate = true;
      if (got === this.coins.length) { toast?.('ALL SPIRAL COINS! They reset in 10 s', '#4ade80'); for (const c of this.coins) c.got = 'done'; setTimeout(() => { for (const c of this.coins) c.got = false; this._coinDirty = true; }, 10000); }
    }
    // Climb timer: starts on the ramp foot, stops on the roof
    const C = this.spiralClimb, now = performance.now() / 1000;
    const th = Math.atan2(dz, dx);
    if (r > s.rIn && r < s.rOut && P.y < 2.5 && th > 0 && th < 0.4) { if (C.t == null) { C.t = now; toast?.('CLIMB TIMER STARTED · reach the roof', '#22d3ee'); } }
    if (C.t != null && P.y > s.top - 1 && r < s.rOut) {
      const t = now - C.t; C.t = null;
      const pb = C.best == null || t < C.best; if (pb) C.best = t;
      toast?.(`ROOF IN ${t.toFixed(1)} s${pb ? ' · BEST!' : ` · best ${C.best.toFixed(1)} s`}`, '#4ade80');
    }
    if (C.t != null && now - C.t > 180) C.t = null;
    // Roof leap: off the roof through the gap, then land near the target
    if (P.y > s.top - 1 && r > s.rOut + 0.5 && Math.abs(Math.abs(th) - Math.PI) < 0.4) this._leap = { t: now };
    if (this._leap && P.y < 1.5) {
      const d = Math.hypot(P.x - this.leapTarget.x, P.z - this.leapTarget.z);
      const pts = d < 3 ? 500 : d < 8 ? 300 : d < 14 ? 150 : d < 20 ? 75 : d < 26 ? 25 : 0;
      toast?.(pts ? `ROOF LEAP · ${pts} POINTS (${d.toFixed(1)} m off)` : `ROOF LEAP · missed by ${(d - 26).toFixed(0)} m`, pts ? '#facc15' : '#94a3b8');
      this._leap = null;
    }
    if (this._leap && now - this._leap.t > 15) this._leap = null;
  }
}
