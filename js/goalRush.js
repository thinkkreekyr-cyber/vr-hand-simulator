import * as THREE from 'three';
import { Kit, steel, glow, postSign, canvasTex } from './buildKit.js';
import { collideSphere } from './rigid.js';
import { AICar } from './aiCar.js';
import { WORLD, windAt, windy } from './worldPhysics.js';

/**
 * GOAL RUSH: football with vehicles. The ball is a real 90 kg, 4.8 m sphere (drag, bounce, spin, wind, gravity).
 * Solo it is 2 v 2 with computer drivers; in a multiplayer room everyone joins in, and whoever touched the ball
 * last simulates it for the room.
 */
const HX = 40, HZ = 65, GW = 9, GH = 7.5, GD = 9, R = 2.4, CEIL = 26;
export class GoalRush {
  constructor(od) {
    this.od = od; this.d = od.d; const s = this.d.facility.terrain?.goalSite; this.ok = !!s; if (!s) return; this.x = s.x; this.z = s.z; this.bots = []; this.score = [0, 0]; this.active = false; this.wait = 0;
    this.ball = { pos: new THREE.Vector3(s.x, R, s.z), vel: new THREE.Vector3(), spin: new THREE.Vector3(), mass: 90, r: R }; this.own = 0;
    (this.d.facility.extraZones ||= []).push({ x: s.x, z: s.z, r: 78, mu: 1.05, crr: 0.016, zone: 'GOAL RUSH STADIUM' }); this._build();
    const B = (u, v, hx, hz, h = 3.4) => this.d.facility.staticBlocks.push({ cx: s.x + u, cz: s.z + v, hx, hz, h });
    for (const a of [-1, 1]) { for (const b of [-1, 1]) { B(a * (HX + 0.6), b * (HZ / 2 + 3), 0.6, HZ / 2 - 3); B(b * (HX + GW) / 2, a * (HZ + 0.6), (HX - GW) / 2, 0.6); B(b * (GW + 0.5), a * (HZ + GD / 2), 0.5, GD / 2, 8); } B(0, a * (HZ + GD + 0.6), GW, 0.6, 8); }
    const el = this.el = document.createElement('div'); el.id = 'od-goal'; el.innerHTML = '<b class="bl">0</b><span>3:00</span><b class="or">0</b>'; document.body.appendChild(el); [this.e0, this.eT, this.e1] = el.children;
  }
  spawn() { return { label: 'Goal Rush Stadium', x: this.x, z: this.z + 34, yaw: 0 }; }
  _build() {
    const K = this.K = new Kit(this.d.scene, this.x, this.z), wall = steel('#1e3a5f', 0.6, 0.3), top = glow('#38bdf8', 1.6), t2 = glow('#fb923c', 1.6), post = steel('#f8fafc', 0.3, 0.6);
    const tx = canvasTex(512, 832, (c, w, h) => { for (let i = 0; i < 16; i++) { c.fillStyle = i % 2 ? '#2f7d32' : '#37913b'; c.fillRect(0, i * h / 16, w, h / 16 + 1); } const g = c.createLinearGradient(0, 0, 0, h); g.addColorStop(0, 'rgba(56,130,246,.35)'); g.addColorStop(0.45, 'rgba(0,0,0,0)'); g.addColorStop(0.55, 'rgba(0,0,0,0)'); g.addColorStop(1, 'rgba(249,115,22,.35)'); c.fillStyle = g; c.fillRect(0, 0, w, h); c.strokeStyle = 'rgba(255,255,255,.85)'; c.lineWidth = 5; c.strokeRect(8, 8, w - 16, h - 16); c.beginPath(); c.moveTo(8, h / 2); c.lineTo(w - 8, h / 2); c.stroke(); c.beginPath(); c.arc(w / 2, h / 2, 62, 0, 7); c.stroke(); for (const y of [8, h - 128]) c.strokeRect(w / 2 - 130, y, 260, 120); });
    const f = new THREE.Mesh(new THREE.PlaneGeometry(HX * 2, HZ * 2).rotateX(-Math.PI / 2), new THREE.MeshStandardMaterial({ map: tx, roughness: 0.95, polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -3 })); f.position.y = 0.05; f.receiveShadow = true; K.g.add(f);
    for (const a of [-1, 1]) { const tm = a < 0 ? top : t2; for (const b of [-1, 1]) { K.box(wall, 1.2, 3.4, HZ - 6, a * (HX + 0.6), 1.7, b * (HZ / 2 + 3)); K.box(b < 0 ? top : t2, 0.3, 0.18, HZ - 6, a * (HX + 0.6), 3.5, b * (HZ / 2 + 3)); K.box(wall, HX - GW, 3.4, 1.2, b * (HX + GW) / 2, 1.7, a * (HZ + 0.6)); K.box(tm, HX - GW, 0.18, 0.3, b * (HX + GW) / 2, 3.5, a * (HZ + 0.6)); K.cyl(post, 0.3, 0.3, GH, b * GW, GH / 2, a * HZ, 14); } K.box(post, GW * 2 + 0.6, 0.6, 0.6, 0, GH, a * HZ);
      const net = new THREE.Mesh(new THREE.BoxGeometry(GW * 2, GH, GD), new THREE.MeshBasicMaterial({ color: a < 0 ? '#60a5fa' : '#fdba74', wireframe: false, transparent: true, opacity: 0.16, side: THREE.BackSide, depthWrite: false })); net.position.set(0, GH / 2, a * (HZ + GD / 2)); K.g.add(net); }
    postSign(K, 'GOAL RUSH', 'DRIVE IN TO PLAY · 2 V 2 · FIRST TOUCH STARTS THE CLOCK', '#22c55e', HX + 14, 0, Math.PI / 2, 22, 11); K.done();
    const bt = canvasTex(512, 256, (c) => { c.fillStyle = '#f8fafc'; c.fillRect(0, 0, 512, 256); for (let i = 0; i < 8; i++) for (let j = 0; j < 4; j++) { c.fillStyle = (i + j) % 2 ? '#0f172a' : '#22d3ee'; c.beginPath(); const x = i * 64 + (j % 2) * 32, y = j * 64 + 32; for (let k = 0; k < 6; k++) { const a = k / 6 * 6.283; c.lineTo(x + Math.cos(a) * 20, y + Math.sin(a) * 20); } c.fill(); } });
    this.mesh = new THREE.Mesh(new THREE.SphereGeometry(R, 32, 20), new THREE.MeshStandardMaterial({ map: bt, roughness: 0.35, emissive: '#22d3ee', emissiveIntensity: 0.12 })); this.mesh.castShadow = true; this.mesh.frustumCulled = false; this.d.scene.add(this.mesh); this.sh = new THREE.Mesh(new THREE.RingGeometry(R * 0.7, R * 0.85, 32).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: '#facc15', transparent: true, opacity: 0.7 })); this.d.scene.add(this.sh);
  }
  inside(p, m = 0) { return Math.abs(p.x - this.x) < HX + m && Math.abs(p.z - this.z) < HZ + GD + m; }
  _kick() { const b = this.ball; b.pos.set(this.x, R + 2, this.z); b.vel.set(0, 0, 0); b.spin.set(0, 0, 0); this.freeze = 0.8; const T = [[-9, 30, 0], [9, -30, Math.PI], [-9, -30, Math.PI]]; this.bots.forEach((c, i) => c.place(this.x + T[i][0], this.z + T[i][1], T[i][2])); }
  start() { this.active = true; this.score = [0, 0]; this.time = 180; this.team = this.od.net?.inRoom?.() ? this.od.net.slot() % 2 : 0; if (!this.od.net?.inRoom?.()) this.bots = [['gt', '#3b82f6', 0], ['gt', '#f97316', 1], ['truck', '#ea580c', 1]].map(([model, color, team], i) => { const c = new AICar(this.d, { model, color, accel: 14, vmax: 32, grip: 2.1, hp: 1e9, mass: model === 'truck' ? 3000 : 1500 }); c.team = team; c.role = i; c.agile = true; c.lock = 0.42; return c; }); this._kick(); this.od.toast('GOAL RUSH · YOU ARE BLUE · SCORE IN THE ORANGE GOAL', '#38bdf8'); this.od.audio?.fx('horn'); }
  stop() { for (const c of this.bots) c.dispose(); this.bots = []; this.active = false; this.el.classList.remove('on'); this.wait = -3; }
  _goal(team) { this.score[team]++; const mine = team === this.team; this.od.audio?.fx(mine ? 'win' : 'lose'); if (mine && this.lastTouch === 'me') { this.od.stat('goal'); this.od.pay(150); this.od.combo.add('GOAL', 900); this.od.xp(60); } this.od.toast(mine ? 'GOAL!' : 'THEY SCORED', mine ? '#38bdf8' : '#fb923c'); this.od.shake(0.5); if (this._auth()) this.od.net?.event('goal', { s: this.score }); this._kick(); }
  _auth() { return !this.od.net?.inRoom?.() || this.od.net.ballOwner === this.od.net.id || (!this.od.net.ballOwner && this.od.net.isHost); }

  update(dt) {
    if (!this.ok) return; const P = this.d.physics.position, D = Math.hypot(P.x - this.x, P.z - this.z), far = D > 1300; this.K.g.visible = this.mesh.visible = this.sh.visible = !far; if (far) { if (this.active) this.stop(); return; }
    const b = this.ball; if (!this.active) { this.wait = this.inside(P) && P.y < 20 ? this.wait + dt : Math.min(0, this.wait + dt); if (this.wait > 1.2) this.start(); } else if (D > 170) return this.stop();
    if (this.freeze > 0) this.freeze -= dt;
    const n = Math.max(1, Math.ceil(dt / 0.01)), h = dt / n;
    if (this._auth() || !this.od.net.ballFresh()) for (let i = 0; i < n; i++) this._phys(b, h); else this.od.net.ballLerp(b, dt);
    if (D < 140) { const w = collideSphere(this.d, b, { e: 0.55, mu: 0.4 }); if (w && w.dv >= 0) { if (Math.abs(b.vel.lengthSq()) > 1) { this.lastTouch = 'me'; this.od.net?.takeBall?.(); } if (w.dv > 0.05) this.od.audio?.fx('kick', { gain: Math.min(1, 0.3 + w.dv * 0.4) }); } }
    this.mesh.position.copy(b.pos); const s = b.spin.length(); if (s > 0.01) this.mesh.quaternion.premultiply(new THREE.Quaternion().setFromAxisAngle(b.spin.clone().divideScalar(s), s * dt)); this.sh.position.set(b.pos.x, 0.12, b.pos.z); this.sh.scale.setScalar(1 + (b.pos.y - R) * 0.05);
    if (!this.active) return;
    for (const c of this.bots) { this._bot(c, dt); c.collidePlayer(0.25); for (const [k, q] of [[1, c.balls[0]], [-1, c.balls[1]]]) { const f = c.fwd(); q.pos.copy(c.pos).addScaledVector(f, k * (c.halfL - c.rad)); q.pos.y += c.rad * 0.8; const e = b.pos.clone().sub(q.pos), L = e.length(); if (L < R + c.rad && L > 0.01) { e.divideScalar(L); b.pos.addScaledVector(e, R + c.rad - L); const vr = b.vel.clone().sub(c.vel).dot(e); if (vr < 0) { const J = -1.5 * vr / (1 / b.mass + 1 / c.mass); b.vel.addScaledVector(e, J / b.mass); b.vel.y += Math.min(4, -vr * 0.12); c.vel.addScaledVector(e, -J / c.mass); this.lastTouch = 'bot'; this.od.audio?.fx('kick', { gain: 0.35 }); } } } }
    for (let i = 0; i < this.bots.length; i++) for (let j = i + 1; j < this.bots.length; j++) AICar.between(this.bots[i], this.bots[j]);
    this.time -= dt; const T = Math.max(0, this.time); this.el.classList.add('on'); this.e0.textContent = this.score[0]; this.e1.textContent = this.score[1]; this.eT.textContent = `${Math.floor(T / 60)}:${String(Math.floor(T % 60)).padStart(2, '0')}`;
    if (this.time <= 0) { const w = this.score[this.team] - this.score[1 - this.team]; if (w > 0) { this.od.pay(1200); this.od.stat('match'); } this.od.xp(200); this.od.toast(w > 0 ? 'MATCH WON · +$1,200' : w === 0 ? 'DRAW' : 'MATCH LOST', w > 0 ? '#facc15' : '#94a3b8'); this.od.audio?.fx(w > 0 ? 'win' : 'lose'); this.stop(); this.wait = -6; }
  }
  _phys(b, h) {
    if (this.freeze > 0) { b.vel.set(0, 0, 0); return; } b.vel.y -= WORLD.g * h; const v = b.vel.length(), k = 0.5 * 1.225 * 0.45 * Math.PI * R * R * v / b.mass; b.vel.multiplyScalar(Math.max(0, 1 - k * h)); if (windy()) { const w = windAt(b.pos.x, b.pos.y, b.pos.z, this._w ||= new THREE.Vector3()); b.vel.addScaledVector(w, h * 0.12); }
    b.vel.addScaledVector(this._m ||= new THREE.Vector3(), 0); this._m.copy(b.spin).cross(b.vel); b.vel.addScaledVector(this._m, h * 0.02); b.pos.addScaledVector(b.vel, h); // the cross term is Magnus lift: spin bends the shot
    const lx = b.pos.x - this.x, lz = b.pos.z - this.z, inGoal = Math.abs(lx) < GW - R * 0.4 && b.pos.y < GH - R * 0.2, bz = Math.abs(lz) > HZ - R && inGoal ? HZ + GD - R : HZ - R, bx = Math.abs(lz) > HZ ? GW - R * 0.5 : HX - R, out = Math.abs(lx) > HX + 30 || Math.abs(lz) > HZ + 40; if (out) { this._kick(); return; }
    const e = 0.74; if (b.pos.y < R) { b.pos.y = R; if (b.vel.y < 0) { b.vel.y = -b.vel.y * (b.vel.y < -1.2 ? e : 0); } b.spin.x += (b.vel.z / R - b.spin.x) * Math.min(1, h * 9); b.spin.z += (-b.vel.x / R - b.spin.z) * Math.min(1, h * 9); const r = Math.exp(-0.16 * h); b.vel.x *= r; b.vel.z *= r; } if (b.pos.y > CEIL) { b.pos.y = CEIL; b.vel.y = -Math.abs(b.vel.y) * e; }
    if (Math.abs(lx) > bx) { b.pos.x = this.x + Math.sign(lx) * bx; if (b.vel.x * lx > 0) b.vel.x *= -e; } if (Math.abs(lz) > bz) { b.pos.z = this.z + Math.sign(lz) * bz; if (b.vel.z * lz > 0) b.vel.z *= -e; }
    if (this.active && Math.abs(lz) > HZ + R * 0.6 && Math.abs(lx) < GW) this._goal(lz < 0 ? 0 : 1);
  }
  _bot(c, dt) { // blue attacks -z, orange attacks +z
    const b = this.ball.pos, dir = c.team === 0 ? -1 : 1, gx = this.x, gz = this.z + dir * HZ, lead = Math.min(1, c.pos.distanceTo(b) / 30), bx = b.x + this.ball.vel.x * lead, bz = b.z + this.ball.vel.z * lead; let ax = bx - gx, az = bz - gz; const l = Math.hypot(ax, az) || 1; ax /= l; az /= l; let tx = bx + ax * 9, tz = bz + az * 9, v = 26; const ox = c.pos.x - bx, oz = c.pos.z - bz, behind = ox * ax + oz * az, lat = ox * -az + oz * ax; // behind: on the far side of the ball from their goal
    c.agile = true; if (behind > 2.5 && Math.abs(lat) < 1.5 + behind * 0.65) { tx = bx + ax * 1.2; tz = bz + az * 1.2; v = 30; c.agile = Math.abs(lat) > 1.5; } else if (behind < 3) { const s = Math.sign(lat) || 1; tx += -az * 8 * s; tz += ax * 8 * s; }
    if (c.role === 2 && (bz - this.z) * dir > 8) { tx = gx + (bx - gx) * 0.35; tz = this.z - dir * (HZ - 14); v = c.pos.distanceTo(new THREE.Vector3(tx, 0, tz)) > 6 ? 20 : 0; }
    c.update(dt, THREE.MathUtils.clamp(tx, this.x - HX + 4, this.x + HX - 4), THREE.MathUtils.clamp(tz, this.z - HZ + 4, this.z + HZ - 4), this.freeze > 0 ? 0 : v);
  }
}
