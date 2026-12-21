import * as THREE from 'three';

/**
 * TWISTER RACEWAY: a 3.3 km closed road course on the old speedway land (east of the hub).
 * Climbs from the start straight up a fast banked sweep to a 12 m high carousel, drops through
 * esses and a hairpin, and runs back down. Corners are banked toward the inside; the road sits on
 * an embankment whose sides slope down to the grass, so there are no cliffs to fall off.
 * Height is a pure function of (x, z): the physics and the mesh read the same numbers.
 */
// x, z, elevation (m), bank (deg; the side is taken from the way the road turns)
const CTRL = [[870, -120, 0, 0], [870, 60, 0, 0], [880, 200, 0.5, 6], [960, 270, 1.5, 10], [1100, 260, 3, 8], [1220, 190, 5, 0],
  [1330, 240, 7, 6], [1470, 275, 9, 10], [1640, 270, 11, 14], [1820, 250, 12, 22], [1960, 170, 12, 26], [2000, 40, 11, 26],
  [1960, -80, 10, 22], [1850, -110, 8, 8], [1720, -60, 6, 6], [1600, -10, 6, 10], [1480, -60, 7, 8], [1440, -170, 8, 12],
  [1500, -260, 7, 16], [1380, -290, 5, 12], [1240, -250, 3, 0], [1120, -280, 2, 10], [990, -270, 1, 14], [895, -215, 0.3, 8]];
const HALF_W = 9, SLOPE = 1.6, CELL = 42;

export class Raceway {
  constructor() {
    const n = CTRL.length, per = 48, pts = [];
    const cr = (a, b, c, d, t) => 0.5 * (2 * b + (-a + c) * t + (2 * a - 5 * b + 4 * c - d) * t * t + (-a + 3 * b - 3 * c + d) * t * t * t);
    for (let i = 0; i < n; i++) {
      const p0 = CTRL[(i + n - 1) % n], p1 = CTRL[i], p2 = CTRL[(i + 1) % n], p3 = CTRL[(i + 2) % n];
      for (let k = 0; k < per; k++) {
        const t = k / per;
        pts.push([0, 1, 2, 3].map((j) => cr(p0[j], p1[j], p2[j], p3[j], t)));
      }
    }
    const N = pts.length;
    this.N = N;
    this.x = new Float32Array(N); this.z = new Float32Array(N); this.y = new Float32Array(N);
    this.tx = new Float32Array(N); this.tz = new Float32Array(N); this.lat = new Float32Array(N); this.s = new Float32Array(N);
    for (let i = 0; i < N; i++) { this.x[i] = pts[i][0]; this.z[i] = pts[i][1]; }
    let s = 0;
    for (let i = 0; i < N; i++) {
      const j = (i + 1) % N, h = (i + N - 1) % N;
      let dx = this.x[j] - this.x[h], dz = this.z[j] - this.z[h]; const L = Math.hypot(dx, dz) || 1;
      this.tx[i] = dx / L; this.tz[i] = dz / L;
      this.s[i] = s; s += Math.hypot(this.x[j] - this.x[i], this.z[j] - this.z[i]);
    }
    this.length = s;
    // Turn direction from the tangent change; left normal = (tz, -tx). Bank raises the outside of the turn.
    for (let i = 0; i < N; i++) {
      const j = (i + 4) % N, h = (i + N - 4) % N;
      const cross = this.tx[h] * this.tz[j] - this.tz[h] * this.tx[j]; // >0: turning toward the left normal side
      const sign = Math.abs(cross) < 0.004 ? 0 : -Math.sign(cross);
      const lat = Math.tan(THREE.MathUtils.degToRad(pts[i][3])) * sign;
      this.lat[i] = lat;
      this.y[i] = Math.max(pts[i][2] * 1.6, Math.abs(lat) * HALF_W + 0.12); // elevations x1.6: tops out near 19 m // inner edge never dips into the ground
    }
    // smooth bank and height a little so the road surface has no kinks
    for (const arr of [this.lat, this.y]) {
      const c = Float32Array.from(arr);
      for (let i = 0; i < N; i++) { let a = 0; for (let k = -6; k <= 6; k++) a += c[(i + k + N) % N]; arr[i] = a / 13; }
    }
    this.grid = new Map();
    for (let i = 0; i < N; i++) {
      const key = `${Math.floor(this.x[i] / CELL)},${Math.floor(this.z[i] / CELL)}`;
      (this.grid.get(key) || this.grid.set(key, []).get(key)).push(i);
    }
    let x0 = 1e9, x1 = -1e9, z0 = 1e9, z1 = -1e9;
    for (let i = 0; i < N; i++) { x0 = Math.min(x0, this.x[i]); x1 = Math.max(x1, this.x[i]); z0 = Math.min(z0, this.z[i]); z1 = Math.max(z1, this.z[i]); }
    this.box = { x0: x0 - 40, x1: x1 + 40, z0: z0 - 40, z1: z1 + 40 };
    this.start = { x: 870, z: 0, yaw: Math.PI }; // facing +z, the way the lap runs
  }

  /** Nearest point on the centre line: { i, t, off (signed, + = left normal), y, lat } or null if far. */
  locate(x, z) {
    const b = this.box;
    if (x < b.x0 || x > b.x1 || z < b.z0 || z > b.z1) return null;
    const cx = Math.floor(x / CELL), cz = Math.floor(z / CELL);
    let best = -1, bd = 1e12;
    for (let a = -1; a <= 1; a++) for (let c = -1; c <= 1; c++) {
      const list = this.grid.get(`${cx + a},${cz + c}`); if (!list) continue;
      for (const i of list) { const d = (this.x[i] - x) ** 2 + (this.z[i] - z) ** 2; if (d < bd) { bd = d; best = i; } }
    }
    if (best < 0) return null;
    const N = this.N, j = (best + 1) % N, h = (best + N - 1) % N;
    const seg = (p, q) => { const dx = this.x[q] - this.x[p], dz = this.z[q] - this.z[p], L2 = dx * dx + dz * dz || 1;
      const t = THREE.MathUtils.clamp(((x - this.x[p]) * dx + (z - this.z[p]) * dz) / L2, 0, 1);
      return { p, q, t, d: (this.x[p] + dx * t - x) ** 2 + (this.z[p] + dz * t - z) ** 2 }; };
    const A = seg(best, j), B = seg(h, best), r = A.d <= B.d ? A : B;
    const lerp = (arr) => arr[r.p] + (arr[r.q] - arr[r.p]) * r.t;
    const px = lerp(this.x), pz = lerp(this.z), tx = lerp(this.tx), tz = lerp(this.tz);
    const off = (x - px) * tz - (z - pz) * tx; // left normal (tz, -tx)
    return { i: r.p, t: r.t, off, y: lerp(this.y), lat: lerp(this.lat), s: this.s[r.p] };
  }

  height(x, z) {
    const L = this.locate(x, z); if (!L) return 0;
    const ao = Math.abs(L.off);
    if (ao <= HALF_W) return L.y + L.lat * L.off;
    const edge = L.y + L.lat * Math.sign(L.off) * HALF_W;
    return Math.max(0, edge - (ao - HALF_W) / SLOPE);
  }

  onRoad(x, z) { const L = this.locate(x, z); return !!L && Math.abs(L.off) <= HALF_W + 0.5; }

  /** Road ribbon, red/white kerbs and grassy embankments, built from the same height function. */
  build(scene) {
    const g = new THREE.Group(); g.name = 'twisterRaceway';
    const N = this.N, step = 2; // every 2nd sample (~3.4 m)
    const rows = Math.ceil(N / step) + 1;
    const make = (offs, yfn, mat, uScale) => {
      const cols = offs.length, pos = new Float32Array(rows * cols * 3), uv = new Float32Array(rows * cols * 2), idx = [];
      for (let r = 0; r < rows; r++) {
        const i = (r * step) % N, nx = this.tz[i], nz = -this.tx[i];
        for (let c = 0; c < cols; c++) {
          const o = offs[c], x = this.x[i] + nx * o, z = this.z[i] + nz * o, k = r * cols + c;
          pos.set([x, yfn(i, o, x, z), z], k * 3);
          uv.set([c / (cols - 1), (r * step * this.length / N) / uScale], k * 2);
        }
      }
      for (let r = 0; r < rows - 1; r++) for (let c = 0; c < cols - 1; c++) {
        const a = r * cols + c, b = a + cols; idx.push(a, b, a + 1, a + 1, b, b + 1);
      }
      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.BufferAttribute(pos, 3)); geo.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
      geo.setIndex(idx); geo.computeVertexNormals();
      const m = new THREE.Mesh(geo, mat); m.receiveShadow = true; g.add(m); return m;
    };
    const road = (i, o) => this.y[i] + this.lat[i] * o;
    const asphalt = new THREE.MeshStandardMaterial({ color: '#30353f', roughness: 0.88, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -2 });
    make([-HALF_W, -HALF_W * 0.5, 0, HALF_W * 0.5, HALF_W], (i, o) => road(i, o) + 0.06, asphalt, 10);
    // centre dashes
    const dashC = document.createElement('canvas'); dashC.width = 8; dashC.height = 64;
    const dg = dashC.getContext('2d'); dg.fillStyle = '#e2e8f0'; dg.fillRect(0, 0, 8, 28);
    const dashT = new THREE.CanvasTexture(dashC); dashT.wrapS = dashT.wrapT = THREE.RepeatWrapping;
    make([-0.18, 0.18], (i, o) => road(i, o) + 0.09, new THREE.MeshBasicMaterial({ map: dashT, transparent: true, side: THREE.DoubleSide }), 9);
    // kerbs
    const kc = document.createElement('canvas'); kc.width = 8; kc.height = 32;
    const kg = kc.getContext('2d'); kg.fillStyle = '#ef4444'; kg.fillRect(0, 0, 8, 16); kg.fillStyle = '#f8fafc'; kg.fillRect(0, 16, 8, 16);
    const kt = new THREE.CanvasTexture(kc); kt.wrapS = kt.wrapT = THREE.RepeatWrapping; kt.colorSpace = THREE.SRGBColorSpace;
    const kerb = new THREE.MeshStandardMaterial({ map: kt, roughness: 0.7, side: THREE.DoubleSide });
    for (const sgn of [-1, 1]) make([sgn * (HALF_W - 1.2), sgn * HALF_W], (i, o) => road(i, o) + 0.1, kerb, 4);
    // embankments: edge down to the grass at the same slope the physics uses
    const bank = new THREE.MeshStandardMaterial({ color: '#3b6a2c', roughness: 1, side: THREE.DoubleSide });
    const skirtW = 34;
    for (const sgn of [-1, 1]) {
      const offs = [0, 0.15, 0.35, 0.6, 1].map((u) => sgn * (HALF_W + u * skirtW));
      make(offs, (i, o) => {
        const edge = road(i, sgn * HALF_W), d = Math.abs(o) - HALF_W;
        return Math.max(0.02, edge - d / SLOPE) + (d < 0.1 ? 0.04 : 0);
      }, bank, 20);
    }
    // gantry over the start line + signs at the big corners
    const steel = new THREE.MeshStandardMaterial({ color: '#94a3b8', metalness: 0.7, roughness: 0.35 });
    const sx = this.start.x, sz = this.start.z;
    for (const s of [-1, 1]) { const leg = new THREE.Mesh(new THREE.BoxGeometry(0.6, 9, 0.6), steel); leg.position.set(sx + s * (HALF_W + 1.5), 4.5, sz); g.add(leg); }
    const banner = new THREE.Mesh(new THREE.BoxGeometry(HALF_W * 2 + 4, 2.2, 0.6), new THREE.MeshBasicMaterial({ map: signTex('TWISTER RACEWAY', '3.3 KM · BANKED · LAP TIMER') }));
    banner.position.set(sx, 9.6, sz); g.add(banner);
    const chk = new THREE.Mesh(new THREE.PlaneGeometry(HALF_W * 2, 2.4).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ map: checker() }));
    chk.position.set(sx, 0.13, sz); g.add(chk);
    const tyreMat = new THREE.MeshStandardMaterial({ color: '#111827', roughness: 0.95 });
    const tyreGeo = new THREE.CylinderGeometry(0.55, 0.55, 1.2, 10);
    for (let i = 0; i < N; i += 18) {
      if (Math.abs(this.lat[i]) < 0.12) continue; // only on the banked corners, outside edge
      const side = Math.sign(this.lat[i]), nx = this.tz[i], nz = -this.tx[i], o = side * (HALF_W + 3);
      const t = new THREE.Mesh(tyreGeo, tyreMat); t.position.set(this.x[i] + nx * o, this.height(this.x[i] + nx * o, this.z[i] + nz * o) + 0.6, this.z[i] + nz * o); g.add(t);
    }
    scene.add(g);
    this.group = g;
    // lap gates: four points around the lap, the line at the start
    this.gates = [0, 0.25, 0.5, 0.75].map((f) => { const i = Math.floor(f * N); return { x: this.x[i], z: this.z[i], r: HALF_W + 8 }; });
    return g;
  }
}

function signTex(title, sub) {
  const c = document.createElement('canvas'); c.width = 512; c.height = 64;
  const g = c.getContext('2d'); g.fillStyle = '#0b1220'; g.fillRect(0, 0, 512, 64);
  g.fillStyle = '#f97316'; g.font = '900 30px Arial'; g.textAlign = 'center'; g.fillText(title, 256, 32);
  g.fillStyle = '#e2e8f0'; g.font = '700 15px Arial'; g.fillText(sub, 256, 54);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
}
function checker() {
  const c = document.createElement('canvas'); c.width = 64; c.height = 8;
  const g = c.getContext('2d'); for (let i = 0; i < 16; i++) for (let j = 0; j < 2; j++) { g.fillStyle = (i + j) % 2 ? '#111' : '#fff'; g.fillRect(i * 4, j * 4, 4, 4); }
  const t = new THREE.CanvasTexture(c); t.magFilter = THREE.NearestFilter; return t;
}
