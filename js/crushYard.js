import * as THREE from 'three';
import { Kit, steel, glow, hazardMat, postSign, canvasTex } from './buildKit.js';
import { collideSphere, vehicleBox } from './rigid.js';
import { AICar } from './aiCar.js';
import { WORLD } from './worldPhysics.js';

/**
 * SCRAPSTORM YARD: ten machines that wreck your vehicle, a damage meter and credits for every bit of it.
 * Each machine is a moving body with real forces: the press and compactor squeeze the metal between plates,
 * the wrecking ball is a 6-tonne pendulum that loses energy to you, the crane drops you, the rail gun
 * throws you at a wall. Damage always comes from the measured change of speed or how far the metal was squeezed.
 */
export const YARD = { press: [-60, 70], compact: [-112, 70], shred: [-112, -22], slam: [-105, -135], lava: [104, -104], ball: [0, 18], hammers: [62, 92], spin: [118, 66], crane: [52, -30], drop: [96, -26], derby: [-36, -72] };
const VALUE = { gt: 1, truck: 1.4, supercar: 2.2, semi: 1.6 };
const DR = 36; // derby pit radius
const lin = (t) => Math.min(1, Math.max(0, t));

export function yardHeight(u, v) {
  let y = 0;
  { // shredder: ramp from the south up to a deck with an open hopper in the middle
    const x = u - YARD.shred[0], z = v - YARD.shred[1];
    if (Math.abs(x) < 9 && Math.abs(z) < 12) { if (!(Math.abs(x) < 4.6 && Math.abs(z) < 7.5)) y = 6; }
    else if (Math.abs(x) < 7 && z >= 12 && z < 46) y = Math.max(y, 6 * (1 - (z - 12) / 34));
  }
  { // lava pool: raised rim, kicker ramps north and south
    const x = u - YARD.lava[0], z = v - YARD.lava[1], r = Math.hypot(x, z);
    if (r > 21 && r < 38) y = Math.max(y, r < 25 ? 2.4 : 2.4 * (1 - (r - 25) / 13));
    const a = Math.abs(z); if (Math.abs(x) < 7 && a > 20.5 && a < 72) y = Math.max(y, 5.6 * (1 - (a - 20.5) / 51.5) ** 1.35);
  }
  { // derby pit: a ring wall with one gate towards the yard
    const x = u - YARD.derby[0], z = v - YARD.derby[1], r = Math.hypot(x, z);
    if (r > DR - 3 && r < DR + 11) { const gate = lin((Math.abs(Math.atan2(x, z)) * r - 7) / 5); y = Math.max(y, gate * (r < DR ? 3 * ((r - DR + 3) / 3) ** 2 : 3 * (1 - (r - DR) / 11))); }
  }
  return y;
}

export class CrushYard {
  constructor(od) {
    this.od = od; this.d = od.d; const f = this.f = this.d.facility, s = f.terrain?.crushSite;
    this.ok = !!s; if (!s) return;
    this.x = s.x; this.z = s.z;
    f.terrain.extraHeights.push({ x: s.x, z: s.z, r: 185, fn: yardHeight });
    (f.extraZones ||= []).push({ x: s.x, z: s.z, r: 175, mu: 1.0, crr: 0.014, zone: 'SCRAPSTORM YARD' });
    this.damage = 0; this.earned = 0; this.combo = 0; this.bots = []; this.t = 0; this.down = 0;
    this._build();
    this._solids();
  }

  spawn() { return { label: 'Scrapstorm Crush Yard', x: this.x, z: this.z + 152, yaw: 0 }; }

  _solids() {
    const S = (u, v, hx, hz, h) => this.f.staticBlocks.push({ cx: this.x + u, cz: this.z + v, hx, hz, h });
    const [sx, sz] = YARD.shred; S(sx - 9.6, sz, 0.5, 12, 5); S(sx + 9.6, sz, 0.5, 12, 5); S(sx, sz - 12.6, 9, 0.5, 5);
    const [px, pz] = YARD.press; for (const a of [-1, 1]) for (const b of [-1, 1]) S(px + a * 6.6, pz + b * 6, 0.5, 0.5, 14);
    const [wx, wz] = YARD.ball; for (const a of [-1, 1]) for (const b of [-1, 1]) S(wx + a * 17, wz + b * 9, 0.6, 0.6, 24);
    S(YARD.slam[0] + 156, YARD.slam[1], 2.5, 9, 14);
    S(YARD.crane[0] - 12, YARD.crane[1] - 12, 1.6, 1.6, 40);
    const [hx, hz] = YARD.hammers; for (let i = 0; i < 4; i++) for (const a of [-1, 1]) S(hx + a * 9.5, hz - 24 + i * 16, 0.5, 0.5, 12);
  }

  _build() {
    const K = this.K = new Kit(this.d.scene, this.x, this.z), g = K.g;
    const dark = steel('#334155'), mid = steel('#64748b'), red = steel('#b91c1c', 0.4, 0.5), yel = steel('#eab308', 0.45, 0.4), con = new THREE.MeshStandardMaterial({ color: '#6b7280', roughness: 0.95 }), hz = hazardMat();
    // ground: stained concrete slabs with painted lanes to each machine
    const tex = canvasTex(1024, 1024, (c) => {
      c.fillStyle = '#4b5563'; c.fillRect(0, 0, 1024, 1024);
      for (let i = 0; i < 900; i++) { c.fillStyle = `rgba(${Math.random() < 0.5 ? '20,24,30' : '130,135,145'},${Math.random() * 0.08})`; c.beginPath(); c.arc(Math.random() * 1024, Math.random() * 1024, 4 + Math.random() * 34, 0, 7); c.fill(); }
      c.strokeStyle = 'rgba(17,24,39,.55)'; c.lineWidth = 2; for (let i = 0; i <= 24; i++) { const p = i * 1024 / 24; c.beginPath(); c.moveTo(p, 0); c.lineTo(p, 1024); c.moveTo(0, p); c.lineTo(1024, p); c.stroke(); }
      const m = (u, v) => [(u + 175) / 350 * 1024, (v + 175) / 350 * 1024];
      c.strokeStyle = 'rgba(250,204,21,.75)'; c.lineWidth = 5; c.setLineDash([22, 16]);
      for (const k of ['press', 'compact', 'hammers', 'spin', 'crane', 'derby', 'ball']) { const [x, y] = m(...YARD[k]), [sx, sy] = m(0, 140); c.beginPath(); c.moveTo(sx, sy); c.quadraticCurveTo(sx, y, x, y); c.stroke(); }
      c.setLineDash([]); c.strokeStyle = 'rgba(248,250,252,.8)'; c.lineWidth = 4;
      for (const [k, r] of [['press', 9], ['compact', 9], ['spin', 15], ['crane', 6], ['drop', 9], ['ball', 20]]) { const [x, y] = m(...YARD[k]); c.beginPath(); c.arc(x, y, r / 350 * 1024, 0, 7); c.stroke(); }
    });
    const pad = new THREE.Mesh(new THREE.CircleGeometry(175, 72).rotateX(-Math.PI / 2), new THREE.MeshStandardMaterial({ map: tex, roughness: 0.93, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 }));
    pad.geometry.attributes.uv.needsUpdate = true; pad.position.y = 0.035; pad.receiveShadow = true; g.add(pad);
    postSign(K, 'SCRAPSTORM YARD', 'WRECK IT · GET PAID · REPAIR AND REPEAT', '#f97316', 0, 128, 0, 30, 14);

    // 1. hydraulic press
    { const [x, z] = YARD.press;
      for (const a of [-1, 1]) for (const b of [-1, 1]) { K.box(yel, 1, 14, 1, x + a * 6.6, 7, z + b * 6); K.box(hz, 1.06, 2, 1.06, x + a * 6.6, 1, z + b * 6); }
      K.box(dark, 15.4, 2.2, 14, x, 15, z); K.box(hz, 10, 0.12, 12, x, 0.06, z);
      const p = this.press = new THREE.Group(); const plate = new THREE.Mesh(new THREE.BoxGeometry(11, 1.2, 12.5), red); plate.position.y = 0.66; plate.castShadow = true;
      const teeth = new THREE.Mesh(new THREE.BoxGeometry(11.02, 0.3, 12.52), hz); teeth.position.y = 0.15; p.add(plate, teeth);
      for (const a of [-1, 1]) for (const b of [-1, 1]) { const rod = new THREE.Mesh(new THREE.CylinderGeometry(0.45, 0.45, 13, 16), steel('#e5e7eb', 0.15, 1)); rod.position.set(a * 3.6, 7.6, b * 4); p.add(rod); }
      p.position.set(x, 11, z); g.add(p); postSign(K, 'HYDRAULIC PRESS', '800 TONNES · DRIVE UNDER IT', '#ef4444', x, z + 14, 0, 12, 18.5); this.pressY = 11; this.pressS = 'idle'; }
    // 2. compactor
    { const [x, z] = YARD.compact; K.box(hz, 20, 0.12, 13, x, 0.06, z); this.jaws = [];
      for (const s of [-1, 1]) { const j = new THREE.Group(); const w = new THREE.Mesh(new THREE.BoxGeometry(1.4, 5.5, 13), red); w.position.y = 2.75; w.castShadow = true; const h = new THREE.Mesh(new THREE.BoxGeometry(1.44, 0.7, 13.04), hz); h.position.y = 5.2; j.add(w, h);
        for (const b of [-4, 0, 4]) { const r = new THREE.Mesh(new THREE.CylinderGeometry(0.4, 0.4, 8, 14).rotateZ(Math.PI / 2), steel('#e5e7eb', 0.15, 1)); r.position.set(s * 4.4, 2.8, b); j.add(r); }
        j.position.set(x + s * 9.5, 0, z); g.add(j); this.jaws.push(j); K.box(dark, 4, 6, 13.5, x + s * 16.5, 3, z); }
      postSign(K, 'SIDE COMPACTOR', 'WIDE CARS BECOME THIN CARS', '#38bdf8', x, z + 14, 0, 12, 9); this.jawX = 9.5; this.jawS = 'idle'; }
    // 3. shredder
    { const [x, z] = YARD.shred;
      for (const [w, d, ox, oz] of [[4.4, 24, -6.8, 0], [4.4, 24, 6.8, 0], [9.2, 4.5, 0, -9.75], [9.2, 4.5, 0, 9.75]]) K.box(con, w, 6, d, x + ox, 3, z + oz);
      const L = Math.hypot(34, 6); K.box(con, 14, 0.5, L, x, 2.78, z + 29, 0, Math.atan2(6, 34)); for (const s of [-1, 1]) K.box(hz, 0.5, 1.1, L, x + s * 7.2, 3.3, z + 29, 0, Math.atan2(6, 34));
      for (const [w, d, ox, oz] of [[0.4, 15.4, -4.8, 0], [0.4, 15.4, 4.8, 0], [9.6, 0.4, 0, -7.7], [9.6, 0.4, 0, 7.7]]) K.box(hz, w, 0.35, d, x + ox, 6.18, z + oz);
      this.rollers = []; const tooth = steel('#9ca3af', 0.3, 0.95);
      for (const s of [-1, 1]) { const r = new THREE.Group(); const k = new Kit(r); k.add(dark, new THREE.CylinderGeometry(1.25, 1.25, 14.6, 20).rotateX(Math.PI / 2)); for (let i = 0; i < 13; i++) for (let a = 0; a < 6; a++) { const t = a / 6 * 6.283 + i * 0.35 * s; k.box(tooth, 0.75, 0.75, 0.55, Math.cos(t) * 1.45, Math.sin(t) * 1.45, -6.6 + i * 1.1, 0, 0, t); } k.done(); r.position.set(x + s * 1.95, 2.6, z); g.add(r); this.rollers.push(r); }
      postSign(K, 'TWIN-ROLL SHREDDER', 'UP THE RAMP · INTO THE TEETH', '#a855f7', x, z - 11.5, 0, 14, 12); }
    // 4. rail slammer
    { const [x, z] = YARD.slam; for (const s of [-1, 1]) K.box(steel('#38bdf8', 0.3, 0.8), 146, 0.18, 0.4, x + 76, 0.12, z + s * 3.4); K.box(hz, 10, 0.12, 9, x, 0.07, z); for (let i = 0; i < 12; i++) for (const s of [-1, 1]) K.box(glow('#22d3ee', 2.2), 0.5, 2.6, 0.4, x + 12 + i * 11, 1.3, z + s * 5.6);
      K.box(con, 5, 14, 18, x + 156, 7, z); K.box(hz, 0.2, 5, 14, x + 153.4, 3, z); postSign(K, 'RAIL SLAMMER', '0-165 MPH · THEN A WALL', '#22d3ee', x, z + 11, 0, 13); }
    // 5. lava pool
    { const [x, z] = YARD.lava; const rim = []; for (let i = 0; i <= 64; i++) rim.push(i / 64 * Math.PI * 2);
      const ring = new THREE.RingGeometry(20.6, 39, 72, 8).rotateX(-Math.PI / 2), pa = ring.attributes.position; for (let i = 0; i < pa.count; i++) pa.setY(i, yardHeight(x + pa.getX(i), z + pa.getZ(i)) + 0.05); ring.computeVertexNormals(); const rm = new THREE.Mesh(ring, new THREE.MeshStandardMaterial({ color: '#3f3f46', roughness: 0.95 })); rm.position.set(x, 0, z); rm.receiveShadow = true; g.add(rm);
      K.add(con, new THREE.CylinderGeometry(21, 21, 2.45, 72, 1, true), x, 1.2, z);
      for (const s of [-1, 1]) { const n = 26, pos = [], idx = []; for (let i = 0; i <= n; i++) { const a = 20.8 + i / n * 51, y = yardHeight(x, z + s * a) + 0.07; pos.push(-7, y, s * a, 7, y, s * a, -7, 0, s * a, 7, 0, s * a); if (i < n) { const k = i * 4; idx.push(k, k + 1, k + 4, k + 1, k + 5, k + 4, k, k + 4, k + 2, k + 2, k + 4, k + 6, k + 1, k + 3, k + 5, k + 3, k + 7, k + 5); } } idx.push(0, 2, 1, 1, 2, 3); const q = new THREE.BufferGeometry(); q.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); q.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array(pos.length / 3 * 2), 2)); q.setIndex(idx); q.computeVertexNormals(); const m = new THREE.Mesh(q, new THREE.MeshStandardMaterial({ color: '#9a3412', roughness: 0.8, side: THREE.DoubleSide })); m.position.set(x, 0, z); g.add(m); }
      this.lavaMat = new THREE.ShaderMaterial({ uniforms: { t: { value: 0 } }, vertexShader: '#include <common>\n#include <logdepthbuf_pars_vertex>\nvarying vec2 p; void main(){ p = position.xz; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0);\n#include <logdepthbuf_vertex>\n}',
        fragmentShader: `#include <common>
#include <logdepthbuf_pars_fragment>
uniform float t; varying vec2 p;
float h(vec2 a){ return fract(sin(dot(a, vec2(127.1,311.7)))*43758.5453); }
float n(vec2 a){ vec2 i=floor(a), f=fract(a); f=f*f*(3.-2.*f); return mix(mix(h(i),h(i+vec2(1,0)),f.x),mix(h(i+vec2(0,1)),h(i+vec2(1,1)),f.x),f.y); }
void main(){
  #include <logdepthbuf_fragment>
  vec2 q = p*0.28 + vec2(sin(t*.13), cos(t*.11));
  float a = n(q + n(q*1.7 + t*.12)*1.6), b = n(q*2.6 - t*.1);
  float crust = smoothstep(.42,.7,a*.7+b*.3);
  vec3 hot = mix(vec3(1.,.28,.02), vec3(1.,.85,.25), smoothstep(.0,.42,.5-a*.7));
  gl_FragColor = vec4(mix(hot*1.5, vec3(.13,.035,.02), crust), 1.);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}` });
      const lv = new THREE.Mesh(new THREE.CircleGeometry(21, 48).rotateX(-Math.PI / 2), this.lavaMat); lv.position.set(x, 1.9, z); g.add(lv); postSign(K, 'LAVA LEAP', 'CLEAR IT OR MELT', '#ef4444', x + 14, z + 74, 0, 12); }
    // 6. wrecking ball
    { const [x, z] = YARD.ball; for (const a of [-1, 1]) for (const b of [-1, 1]) K.box(yel, 1.2, 25, 1.2, x + a * 17, 12.5, z + b * 9); for (const b of [-1, 1]) K.box(yel, 35, 1.4, 1.4, x, 25, z + b * 9); K.box(dark, 3, 1.6, 19.5, x, 25.4, z);
      const ball = new THREE.Mesh(new THREE.SphereGeometry(2.2, 32, 20), steel('#1f2937', 0.35, 0.9)); ball.castShadow = true; g.add(ball); const ch = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.14, 1, 8), steel('#cbd5e1', 0.3, 1)); g.add(ch);
      this.ball = { mesh: ball, chain: ch, L: 22.2, pivot: new THREE.Vector3(x, 24.6, z), pos: new THREE.Vector3(x + 15, 24.6 - Math.sqrt(22.2 * 22.2 - 225), z), vel: new THREE.Vector3(), mass: 6000, r: 2.2 }; postSign(K, 'WRECKING BALL', '6 TONNES · KEEPS SWINGING', '#f59e0b', x, z + 24, 0, 13); }
    // 7. hammer gauntlet
    { const [x, z] = YARD.hammers; this.hammers = []; for (let i = 0; i < 4; i++) { const hz0 = z - 24 + i * 16; for (const a of [-1, 1]) K.box(dark, 1, 12, 1, x + a * 9.5, 6, hz0); K.box(dark, 20, 1, 1, x, 12.2, hz0);
        const h = new THREE.Group(); const arm = new THREE.Mesh(new THREE.BoxGeometry(0.5, 9.4, 0.5), mid); arm.position.y = -4.7; const hd = new THREE.Mesh(new THREE.BoxGeometry(4, 2.6, 2.6), red); hd.position.y = -10; hd.castShadow = true; h.add(arm, hd); h.position.set(x, 12, hz0); g.add(h); this.hammers.push({ g: h, ph: i * 1.55, z: hz0, s: { pos: new THREE.Vector3(), vel: new THREE.Vector3(), mass: Infinity, r: 1.75 } }); }
      postSign(K, 'HAMMER GAUNTLET', 'TIME IT · OR DO NOT', '#f43f5e', x, z + 34, 0, 13); }
    // 8. spinner
    { const [x, z] = YARD.spin; K.cyl(dark, 2.4, 1.8, 2.4, x, 1.2, z, 24); const s = this.spinner = new THREE.Group(); const bar = new THREE.Mesh(new THREE.BoxGeometry(20, 1.2, 1.1), red); bar.castShadow = true; s.add(bar); for (const a of [-1, 1]) { const e = new THREE.Mesh(new THREE.BoxGeometry(2.4, 1.7, 1.7), hz); e.position.x = a * 9.2; s.add(e); } s.position.set(x, 1.25, z); g.add(s); this.spinA = 0; this.spinW = 2.1; this.spinB = { pos: new THREE.Vector3(), vel: new THREE.Vector3(), mass: Infinity, r: 0.95 }; postSign(K, 'THE SPINNER', 'STAY OUT OF REACH', '#eab308', x, z + 21, 0, 12); }
    // 9. magnet crane
    { const [x, z] = YARD.crane; K.box(yel, 2.6, 42, 2.6, x - 12, 21, z - 12); K.box(dark, 5, 1, 5, x - 12, 0.5, z - 12); K.cyl(hz, 5, 5, 0.14, x, 0.08, z, 32); const [dx, dz] = YARD.drop; K.box(con, 15, 0.16, 15, dx, 0.09, dz); for (let i = -2; i <= 2; i++) for (let j = -2; j <= 2; j++) K.cyl(steel('#6b7280', 0.3, 0.9), 0.35, 0.02, 0.9, dx + i * 2.8, 0.5, dz + j * 2.8, 8);
      const b = this.boom = new THREE.Group(); const jib = new THREE.Mesh(new THREE.BoxGeometry(62, 1.6, 1.6), yel); jib.position.x = 24; const cw = new THREE.Mesh(new THREE.BoxGeometry(5, 4, 4), dark); cw.position.x = -8; b.add(jib, cw); b.position.set(x - 12, 42.5, z - 12); g.add(b);
      const m = this.magnet = new THREE.Group(); const disc = new THREE.Mesh(new THREE.CylinderGeometry(2.6, 2.6, 0.9, 28), red); const ring = new THREE.Mesh(new THREE.CylinderGeometry(2.3, 2.3, 0.1, 28), glow('#60a5fa', 1.2)); ring.position.y = -0.48; this.magRing = ring; m.add(disc, ring); g.add(m); this.cable = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.1, 1, 6), dark); g.add(this.cable); this.magP = new THREE.Vector3(x, 16, z); postSign(K, 'MAGNET CRANE', 'PARK ON THE PAD · ENJOY THE VIEW', '#60a5fa', x, z + 13, 0, 13); }
    // 10. derby pit
    { const [x, z] = YARD.derby; const geo = new THREE.RingGeometry(DR - 3, DR + 11, 120, 14).rotateX(-Math.PI / 2), pa = geo.attributes.position; for (let i = 0; i < pa.count; i++) pa.setY(i, yardHeight(x + pa.getX(i), z + pa.getZ(i)) + 0.05); geo.computeVertexNormals(); const m = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ color: '#57534e', roughness: 1, side: THREE.DoubleSide })); m.position.set(x, 0, z); m.receiveShadow = true; g.add(m);
      const dirt = new THREE.Mesh(new THREE.CircleGeometry(DR - 2.8, 64).rotateX(-Math.PI / 2), new THREE.MeshStandardMaterial({ color: '#6b4f3a', roughness: 1, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4 })); dirt.position.set(x, 0.07, z); dirt.receiveShadow = true; g.add(dirt); postSign(K, 'DERBY PIT', 'LAST CAR MOVING WINS', '#84cc16', x + 14, z + DR + 10, 0, 12); }
    // floodlights
    const lamp = glow('#fef9c3', 2.6); for (let i = 0; i < 10; i++) { const a = i / 10 * 6.283 + 0.31, x = Math.cos(a) * 166, z = Math.sin(a) * 166; K.cyl(mid, 0.3, 0.2, 17, x, 8.5, z, 8); K.box(lamp, 3.4, 1, 0.5, x * 0.99, 17, z * 0.99, -a + Math.PI / 2); }
    K.done();
  }

  get P() { return this.d.physics.position; }
  local() { return [this.P.x - this.x, this.P.z - this.z]; }
  inside() { if (!this.ok) return false; const [u, v] = this.local(); return u * u + v * v < 185 * 185 && this.P.y < 80; }

  /** Damage in percent points; pays credits while in the yard. */
  addDamage(pts, why = '') {
    if (!(pts > 0) || this.down > 0) return;
    const before = this.damage; this.damage = Math.min(100, this.damage + pts / this.d.physics.upg.armor);
    if (!this.inside()) return;
    const got = this.damage - before, val = this.d.form === 'jet' ? 3 : this.d.form === 'mecha' ? 2 : VALUE[this.d.carModel] || 1, cash = Math.round(got * 6 * val);
    this.earned += cash; this.od.pay(cash); this.od.combo?.add('WRECK', Math.round(got * 12));
    if (why && got > 3) this.od.toast(`${why} · ${Math.round(got)}% DAMAGE · +$${cash}`, '#f97316');
    if (this.damage >= 100) this._totalled(val);
  }

  _totalled(val) {
    const bonus = Math.round(250 * val); this.od.pay(bonus); this.earned += bonus; this.down = 3.6; this.hold = null;
    this.od.stat('totalled'); this.od.toast(`TOTALLED · +$${bonus} BONUS · $${this.earned.toLocaleString()} FROM THIS WRECK`, '#facc15');
    const ph = this.d.physics; this.d.partsSystem.holdReturn = true;
    this.d.partsSystem.triggerCrashDetachment(45, ph.position, ph.velocity.clone().setY(4), false, { activeForm: this.d.form });
    this.od.audio?.fx('explode', { gain: 0.9 }); this.od.shake(1.2); this.od.net?.event('wreck');
  }

  reset() { this.damage = 0; this.earned = 0; this.hold = null; this.down = 0; this.d.partsSystem.holdReturn = false; }

  crash(dv) { this.addDamage(Math.max(0, dv - 4) * 1.5, dv > 9 ? (this._why || 'CRASH') : ''); this._why = null; }

  update(dt) {
    if (!this.ok) return;
    const near = this.inside(), g = this.K.g, far = Math.hypot(...this.local()) < 1500; g.visible = far;
    this.t += dt;
    if (!far) { if (this.bots.length) this._endDerby(false); return; }
    const d = this.d, ph = d.physics, [u, v] = this.local();
    this.lavaMat.uniforms.t.value = this.t;
    this._ball(dt, near); this._hammers(dt, near); this._spin(dt, near); this._crane(dt, u, v, near);
    this._press(dt, u, v, near); this._compact(dt, u, v, near); this._shred(dt, u, v, near); this._slam(dt, u, v, near); this._lava(dt, u, v, near); this._derby(dt, u, v, near);
    if (this.down > 0) {
      this.down -= dt; ph.velocity.x *= Math.exp(-3 * dt); ph.velocity.z *= Math.exp(-3 * dt);
      if (this.down <= 0) { const s = this.spawn(); d.partsSystem.holdReturn = false; this.reset(); d.partsSystem.resetAllAttached(); this.od.dents.clearNow(); ph.reset(s.x, s.z - 12, 0); if (d.form === 'jet') d.setForm('car'); else if (d.form === 'mecha') d.mecha.enterFromVehicle(); }
    }
    if (!near && this.damage > 0 && !d.partsSystem.getDetachedCount()) this.damage = Math.max(0, this.damage - dt * 25);
  }

  /** Vehicle size measured across the world axes at its current heading. */
  _span() { const b = vehicleBox(this.d), a = this.d.physics.quaternion, r = new THREE.Vector3(1, 0, 0).applyQuaternion(a), f = new THREE.Vector3(0, 0, 1).applyQuaternion(a), y = new THREE.Vector3(0, 1, 0).applyQuaternion(a), s = (k) => Math.abs(r[k]) * b.half.x + Math.abs(y[k]) * b.half.y + Math.abs(f[k]) * b.half.z; return { x: s('x'), y: s('y'), z: s('z'), c: b.center.clone().applyQuaternion(a) }; }
  _grip(dt, k = 9) { const p = this.d.physics, e = Math.exp(-k * dt); p.velocity.x *= e; p.velocity.z *= e; p.angularVelocity.multiplyScalar(e); }

  _press(dt, u, v, near) {
    const [x, z] = YARD.press, on = near && !this.down && Math.abs(u - x) < 4.5 && Math.abs(v - z) < 5 && this.P.y < 7;
    if (this.pressS === 'idle') { this.pressT = on ? (this.pressT || 0) + dt : 0; if (this.pressT > 0.9) { this.pressS = 'down'; this.pressPk = 0; this.od.audio?.fx('hydraulic', { gain: 0.7 }); } }
    else if (this.pressS === 'down') {
      const sp = this._span(), top = this.P.y + sp.c.y + sp.y, touching = on && this.pressY < top;
      this.pressY -= dt * (touching ? 1.1 : 4.5);
      if (touching) {
        this._grip(dt); this.d.physics.velocity.y = Math.min(0, this.d.physics.velocity.y); this.tick = (this.tick || 0) + dt;
        if (this.tick > 0.14) { this.tick = 0; const over = this.od.dents.plane(new THREE.Vector3(this.P.x, this.pressY, this.P.z), new THREE.Vector3(0, -1, 0)); const pk = Math.min(1, (top - this.pressY) / Math.max(1, sp.y * 1.7)); this.addDamage(Math.max(0, pk - this.pressPk) * 100, over > 0 && pk > 0.9 ? 'FLATTENED' : ''); this.pressPk = Math.max(pk, this.pressPk); this.od.audio?.fx('crunch', { gain: 0.5 }); this.od.shake(0.15); }
      }
      if (this.pressY <= (on ? 0.6 : 0.5)) { this.pressS = 'hold'; this.pressT = 0.5; if (on) { this.od.shake(0.7); if (this.damage < 100) this.d.partsSystem.triggerCrashDetachment(24, this.P, new THREE.Vector3(0, 1, 0), false, { activeForm: this.d.form }); } }
    } else if (this.pressS === 'hold') { this.pressT -= dt; if (on) this._grip(dt); if (this.pressT <= 0) this.pressS = 'up'; }
    else { this.pressY += dt * 4; if (this.pressY >= 11) { this.pressY = 11; this.pressS = 'idle'; this.pressT = -1.5; } }
    this.press.position.y = this.pressY;
  }

  _compact(dt, u, v, near) {
    const [x, z] = YARD.compact, on = near && !this.down && Math.abs(u - x) < 5 && Math.abs(v - z) < 5 && this.P.y < 5;
    if (this.jawS === 'idle') { this.jawT = on ? (this.jawT || 0) + dt : 0; if (this.jawT > 0.9) { this.jawS = 'in'; this.jawPk = 0; this.od.audio?.fx('hydraulic', { gain: 0.7 }); } }
    else if (this.jawS === 'in') {
      const sp = this._span(), face = this.jawX - 0.7, touching = on && face < sp.x + 0.05; this.jawX -= dt * (touching ? 0.7 : 3);
      if (on && face < sp.x + 1.2) { // the jaws centre the car between them
        this.P.x += (this.x + x - this.P.x) * Math.min(1, dt * 5); this._grip(dt, 7); }
      if (touching) { this.tick2 = (this.tick2 || 0) + dt; if (this.tick2 > 0.14) { this.tick2 = 0; for (const s of [-1, 1]) this.od.dents.plane(new THREE.Vector3(this.x + x + s * face, this.P.y, this.P.z), new THREE.Vector3(-s, 0, 0)); const pk = Math.min(1, 1 - face / Math.max(0.6, sp.x)) / 0.62; this.addDamage(Math.max(0, pk - this.jawPk) * 100, pk > 0.85 ? 'COMPACTED' : ''); this.jawPk = Math.max(this.jawPk, pk); this.od.audio?.fx('crunch', { gain: 0.5 }); this.od.shake(0.15); } }
      if (this.jawX - 0.7 < (on ? sp.x * 0.38 : 1)) { this.jawS = 'out'; if (on && this.damage < 100) this.d.partsSystem.triggerCrashDetachment(22, this.P, new THREE.Vector3(0, 2, 0), false, { activeForm: this.d.form }); }
    } else { this.jawX += dt * 3.4; if (this.jawX >= 9.5) { this.jawX = 9.5; this.jawS = 'idle'; this.jawT = -1.5; } }
    this.jaws[0].position.x = x - this.jawX; this.jaws[1].position.x = x + this.jawX;
  }

  _shred(dt, u, v, near) {
    const [x, z] = YARD.shred, in_ = near && Math.abs(u - x) < 4.4 && Math.abs(v - z) < 7.3 && this.P.y < 6.4, w = in_ ? 5 : 1.6;
    this.rollers[0].rotation.z -= dt * w; this.rollers[1].rotation.z += dt * w;
    if (!in_ || this.down) { this.feed = null; return; }
    const ph = this.d.physics, sp = this._span(), bite = 3.9;
    this.feed ??= Math.min(this.P.y, bite + sp.y);
    this.feed -= dt * 0.55 * (this.d.physics.mass > 6000 ? 0.7 : 1);
    ph.position.y = Math.min(ph.position.y, this.feed + 0.04 * Math.sin(this.t * 47)); ph.position.x += (this.x + x - ph.position.x) * Math.min(1, dt * 2) + Math.sin(this.t * 38) * 0.02;
    if (ph.velocity.y < 0) ph.velocity.y = 0; this._grip(dt, 12); ph.position.y = Math.max(ph.position.y, this.feed);
    this.tick3 = (this.tick3 || 0) + dt;
    if (this.tick3 > 0.2) { this.tick3 = 0; const low = this.P.y + sp.c.y - sp.y;
      if (low < bite) { this.od.dents.plane(new THREE.Vector3(this.P.x, bite - 0.4, this.P.z), new THREE.Vector3(0, 1, 0), 0.02); this.addDamage(4.2); this.od.audio?.fx('shred', { gain: 0.6 }); this.od.shake(0.25); if (Math.random() < 0.45) this.d.partsSystem.triggerCrashDetachment(8 + Math.random() * 8, this.P, new THREE.Vector3((Math.random() - 0.5) * 8, 7, (Math.random() - 0.5) * 8), false, { activeForm: this.d.form }); } }
  }

  _slam(dt, u, v, near) {
    const [x, z] = YARD.slam; if (!near || this.down) { this.rail = null; return; }
    const ph = this.d.physics, on = Math.abs(u - x) < 4.5 && Math.abs(v - z) < 4 && this.P.y < 4;
    if (!this.rail && on && ph.speedMps < 9) { this.railT = (this.railT || 0) + dt; if (this.railT > 0.4) this._grip(dt, 5); if (this.railT > 1.6) { this.rail = { v: 0 }; this.railT = -3; this.od.audio?.fx('rail', { gain: 0.8 }); this.od.toast('LAUNCH!', '#22d3ee'); } } else if (!on) this.railT = Math.max(0, (this.railT || 0) - dt);
    if (this.rail) { // linear motor: constant 45 m/s^2 along the rails until the wall
      this.rail.v = Math.min(74, this.rail.v + 45 * dt); const yaw = -Math.PI / 2, q = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), yaw);
      ph.quaternion.slerp(q, Math.min(1, dt * 10)); ph.velocity.x = this.rail.v; ph.velocity.z = (this.z + z - ph.position.z) * 6; ph.angularVelocity.multiplyScalar(0.8); this._why = 'WALL IMPACT';
      if (u > x + 146 || Math.abs(v - z) > 7) this.rail = null; }
  }

  _lava(dt, u, v, near) {
    const [x, z] = YARD.lava, r = Math.hypot(u - x, v - z); if (!near || r > 20.8 || this.P.y > 2.7 || this.down) { this.melt = 0; if (near && r < 20 && this.P.y > 3) this._over = true; else if (this._over && r > 26 && r < 80 && this.P.y < 7) { this._over = false; if (!this.melted) { this.od.pay(300); this.od.combo?.add('LAVA LEAP', 1500); this.od.stat('lava'); this.od.toast('LAVA LEAP CLEARED · +$300', '#4ade80'); } } if (r > 26) this.melted = false; return; }
    this.melted = true; this._over = false; const ph = this.d.physics; this.melt += dt; const k = Math.exp(-4 * dt); ph.velocity.x *= k; ph.velocity.z *= k; ph.velocity.y = Math.max(ph.velocity.y, -0.5); // molten rock: thick and buoyant
    ph.position.y = Math.max(ph.position.y, 2.1 - this.melt * 0.35); this.addDamage(24 * dt);
    this.tick4 = (this.tick4 || 0) + dt; if (this.tick4 > 0.3) { this.tick4 = 0; this.od.audio?.fx('sizzle', { gain: 0.6 }); this.od.dents.plane(new THREE.Vector3(this.P.x, this.P.y + 1.4 - this.melt * 0.35, this.P.z), new THREE.Vector3(0.1, -1, 0.05), 0.2); }
  }

  _ball(dt, near) {
    const b = this.ball, n = Math.max(1, Math.ceil(dt / 0.012)), h = dt / n, rel = new THREE.Vector3();
    for (let i = 0; i < n; i++) {
      b.vel.y -= WORLD.g * h; b.pos.addScaledVector(b.vel, h); rel.copy(b.pos).sub(b.pivot).normalize(); b.pos.copy(b.pivot).addScaledVector(rel, b.L); b.vel.addScaledVector(rel, -b.vel.dot(rel)); // rigid rod constraint
      const E = 0.5 * b.vel.lengthSq() + WORLD.g * (b.pos.y - (b.pivot.y - b.L)), want = WORLD.g * 6.4, sp = b.vel.length(); if (E < want && sp > 0.3) { const k = 1 + Math.min(0.02, (want - E) * 0.0006); b.vel.multiplyScalar(k); } b.vel.z -= (b.pos.z - b.pivot.z) * 0.12 * h; if (sp < 0.3 && E < 4) b.vel.x += 3 * h; // the crane motor tops the swing back up
    }
    b.mesh.position.copy(b.pos); b.chain.position.copy(b.pos).add(b.pivot).multiplyScalar(0.5); b.chain.scale.y = b.L; b.chain.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), rel.copy(b.pivot).sub(b.pos).normalize());
    if (near) this._strike(b, 'WRECKING BALL', true);
  }

  /** Test one moving body (yard coordinates) against the vehicle. */
  _strike(s, why, twoWay = false) {
    const w = this._w ||= { pos: new THREE.Vector3(), vel: new THREE.Vector3() }; w.pos.set(s.pos.x + this.x, s.pos.y, s.pos.z + this.z); w.vel.copy(s.vel); w.mass = s.mass; w.r = s.r;
    const h = collideSphere(this.d, w, { e: 0.35 }); if (!h) return;
    if (twoWay) { s.vel.copy(w.vel); s.pos.set(w.pos.x - this.x, w.pos.y, w.pos.z - this.z); }
    if (h.dv > 4) { this._why = why; this.od.stat('smack'); }
  }

  _hammers(dt, near) { const [x] = YARD.hammers; for (const h of this.hammers) { const A = 1.15, w = 1.9, a = A * Math.sin(this.t * w + h.ph), va = A * w * Math.cos(this.t * w + h.ph), L = 10; h.g.rotation.z = a; h.s.pos.set(x + Math.sin(a) * L, 12 - Math.cos(a) * L, h.z); h.s.vel.set(Math.cos(a) * L * va, Math.sin(a) * L * va, 0); if (near) this._strike(h.s, 'HAMMERED'); } }

  _spin(dt, near) { this.spinA += this.spinW * dt; this.spinner.rotation.y = -this.spinA; const [x, z] = YARD.spin; if (!near) return; const [u, v] = this.local(), cx = Math.cos(this.spinA), sz = Math.sin(this.spinA), t = THREE.MathUtils.clamp((u - x) * cx + (v - z) * sz, -10, 10), s = this.spinB; s.pos.set(x + cx * t, 1.25, z + sz * t); s.vel.set(-sz * t * this.spinW, 0, cx * t * this.spinW); this._strike(s, 'SPINNER'); }

  _crane(dt, u, v, near) {
    const [x, z] = YARD.crane, [dx, dz] = YARD.drop, ph = this.d.physics, c = this.cr ||= { s: 'idle', t: 0 }, M = this.magP, b = vehicleBox(this.d), top = b.center.y + b.half.y;
    const on = near && !this.down && Math.hypot(u - x, v - z) < 4.6; const go = (tx, ty, tz, sp) => { const e = new THREE.Vector3(tx - M.x, ty - M.y, tz - M.z), L = e.length(); if (L > 0.02) M.addScaledVector(e, Math.min(1, sp * dt / L)); return L < 0.4; };
    if (c.s === 'idle') { go(x, 14, z, 12); c.t = on && this.P.y < 4 && ph.speedMps < 4 ? c.t + dt : 0; if (c.t > 0.8) { c.s = 'grab'; this.od.audio?.fx('magnet', { gain: 0.6 }); } }
    else if (c.s === 'grab') { if (go(this.P.x - this.x, this.P.y + top + 0.5, this.P.z - this.z, 14)) c.s = 'lift'; if (!on) c.s = 'idle'; }
    else if (c.s === 'lift') { if (go(M.x, 36, M.z, 11)) c.s = 'move'; } else if (c.s === 'move') { if (go(dx, 36, dz, 14)) { c.s = 'wait'; c.t = 0.7; } }
    else if (c.s === 'wait') { c.t -= dt; if (c.t <= 0) { c.s = 'drop'; c.t = 2.5; ph.velocity.set(0, 0, 0); this.od.toast('RELEASED', '#60a5fa'); } } else if ((c.t -= dt) <= 0) c.s = 'idle';
    if (['lift', 'move', 'wait'].includes(c.s)) { if (!near || this.d.partsSystem.getDetachedCount() > 200) c.s = 'idle'; ph.position.set(this.x + M.x, M.y - top - 0.5, this.z + M.z); ph.velocity.set(0, 0, 0); ph.angularVelocity.multiplyScalar(0.9); }
    this.magRing.material.emissiveIntensity = ['grab', 'lift', 'move', 'wait'].includes(c.s) ? 4 : 0.8; this.magnet.position.copy(M); const jx = x - 12, jz = z - 12; this.boom.rotation.y = -Math.atan2(M.z - jz, M.x - jx); this.cable.position.set(M.x, (M.y + 42) / 2, M.z); this.cable.scale.y = 42 - M.y;
    if (c.s === 'drop') this._why = 'DROPPED FROM 118 FT';
  }

  _derby(dt, u, v, near) {
    const [x, z] = YARD.derby, r = Math.hypot(u - x, v - z), wx = this.x + x, wz = this.z + z;
    if (!this.bots.length) { this.dT = near && !this.down && r < DR - 6 && this.d.form !== 'jet' && !this.od.net?.inRoom?.() ? (this.dT || 0) + dt : Math.min(0, (this.dT || 0) + dt); if (this.dT > 1.5) this._startDerby(wx, wz); return; }
    if (!near || r > DR + 30) return this._endDerby(false);
    if (this.down > 0 && !this.dOver) { this._endDerby(false); return; }
    const alive = this.bots.filter((b) => b.hp > 0);
    for (const b of this.bots) {
      if (b.hp <= 0) { if (!b.ko) { b.ko = true; b.wreck(9); this.kos++; this.od.pay(150); this.od.combo?.add('DERBY KO', 800); this.od.toast(`BOT OUT · ${alive.length} LEFT · +$150`, '#84cc16'); this.od.audio?.fx('explode', { gain: 0.5 }); } b.update(dt, b.pos.x, b.pos.z, 0); continue; }
      b.think -= dt; if (b.think <= 0) { b.think = 1.5 + Math.random() * 2; const o = alive.filter((q) => q !== b); b.tgt = Math.random() < 0.6 || !o.length ? null : o[(Math.random() * o.length) | 0]; }
      const T = b.tgt && b.tgt.hp > 0 ? b.tgt : { pos: this.P, vel: this.d.physics.velocity }, lead = Math.min(1, b.pos.distanceTo(T.pos) / 25); let tx = T.pos.x + T.vel.x * lead, tz = T.pos.z + T.vel.z * lead;
      const rr = Math.hypot(b.pos.x - wx, b.pos.z - wz); if (rr > DR - 7) { tx = wx; tz = wz; } b.update(dt, tx, tz, 17);
      if (rr > DR - 3.6) { const nx = (b.pos.x - wx) / rr, nz = (b.pos.z - wz) / rr, k = rr - DR + 3.6; b.pos.x -= nx * k; b.pos.z -= nz * k; const vn = b.vel.x * nx + b.vel.z * nz; if (vn > 0) { b.vel.x -= nx * vn * 1.3; b.vel.z -= nz * vn * 1.3; } }
      const dv = b.collidePlayer(); if (dv > 3) this._why = 'RAMMED';
    }
    for (let i = 0; i < this.bots.length; i++) for (let j = i + 1; j < this.bots.length; j++) AICar.between(this.bots[i], this.bots[j]);
    if (!alive.length && !this.dOver) { this.dOver = 3; this.od.pay(1000); this.od.stat('derby'); this.od.combo?.add('DERBY WIN', 4000); this.od.toast('DERBY WON · +$1,000', '#facc15'); this.od.audio?.fx('win'); }
    if (this.dOver) { this.dOver -= dt; if (this.dOver <= 0) this._endDerby(true); }
  }
  _startDerby(wx, wz) { this.kos = 0; this.dOver = 0; const cols = ['#dc2626', '#f59e0b', '#22c55e', '#8b5cf6', '#ec4899'], ms = ['gt', 'gt', 'truck', 'gt', 'gt']; this.bots = cols.map((color, i) => { const b = new AICar(this.d, { model: ms[i], color, mass: ms[i] === 'truck' ? 3200 : 1500, accel: 10, vmax: 24, hp: 60 }); const a = i / 5 * 6.283 + 0.6; b.place(wx + Math.cos(a) * (DR - 9), wz + Math.sin(a) * (DR - 9), Math.atan2(Math.cos(a), Math.sin(a))); b.think = 0.5 + i * 0.3; b.agile = true; return b; }); this.od.toast('DEMOLITION DERBY · KNOCK OUT ALL 5', '#84cc16'); this.od.audio?.fx('horn'); }
  _endDerby(won) { if (!this.bots.length) return; for (const b of this.bots) b.dispose(); this.bots = []; this.dOver = 0; this.dT = -4; if (!won) this.od.toast(`DERBY OVER · ${this.kos} KNOCKED OUT`, '#94a3b8'); }
}
