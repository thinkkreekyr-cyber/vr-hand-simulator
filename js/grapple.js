import * as THREE from 'three';
import { vehicleBox, applyImpulse } from './rigid.js';

/**
 * Grapple cable (Y). Fires along the view and hooks what it hits: buildings, the ground, traffic, props.
 * The cable only pulls (a spring-damper that goes slack), attached at the nose, so it swings, tows and yanks
 * for real. Hold Y to reel in, tap again to let go. Towing a car drags its mass along too.
 */
export class Grapple {
  constructor(od) { this.od = od; this.d = od.d; this.on = null; const g = new THREE.CylinderGeometry(0.06, 0.06, 1, 6); this.rope = new THREE.Mesh(g, new THREE.MeshBasicMaterial({ color: '#e2e8f0' })); this.hook = new THREE.Mesh(new THREE.OctahedronGeometry(0.4), new THREE.MeshBasicMaterial({ color: '#22d3ee' })); for (const m of [this.rope, this.hook]) { m.visible = false; m.frustumCulled = false; this.d.scene.add(m); } }
  /** Button down: hook on, or (already hooked) wait and see: a quick tap lets go, holding reels in. */
  press() { if (this.on) this.fresh = false; else { this.fire(); this.fresh = true; } }
  _nose() { const b = vehicleBox(this.d); return new THREE.Vector3(0, b.center.y + b.half.y * 0.3, b.center.z - b.half.z * 0.6).applyQuaternion(this.d.physics.quaternion); }
  fire() {
    if (this.on) { this.release(); return; }
    const d = this.d, cam = d.camera, o = cam.getWorldPosition(new THREE.Vector3()), dir = cam.getWorldDirection(new THREE.Vector3()), P = d.physics.position; dir.y += 0.1; dir.normalize();
    let best = null; const max = 170;
    const mv = []; for (const n of d.life?.npcs || []) mv.push({ pos: n.pos, vel: n.vel, mass: 1250, npc: n }); for (const c of this.od.police?.cars || []) mv.push({ pos: c.pos, vel: c.vel, mass: c.mass, ai: c }); for (const c of this.od.crush?.bots || []) mv.push({ pos: c.pos, vel: c.vel, mass: c.mass, ai: c }); if (this.od.goal?.active) mv.push({ pos: this.od.goal.ball.pos, vel: this.od.goal.ball.vel, mass: this.od.goal.ball.mass });
    for (const m of mv) { const r = m.pos.clone().sub(o), t = r.dot(dir); if (t < 4 || t > max) continue; const off = r.addScaledVector(dir, -t).length(); if (off < 2.2 + t * 0.045 && (!best || t < best.t)) best = { t, body: m }; }
    for (const b of d.facility.staticBlocks) { const t0 = this._slab(o, dir, b); if (t0 > 3 && t0 < max && (!best || t0 < best.t)) best = { t: t0, p: o.clone().addScaledVector(dir, t0) }; }
    for (let t = 6; t < (best?.t ?? max); t += 2.5) { const x = o.x + dir.x * t, y = o.y + dir.y * t, z = o.z + dir.z * t; if (y < d.facility._heightOnly(x, z)) { best = { t, p: new THREE.Vector3(x, d.facility._heightOnly(x, z) + 0.3, z) }; break; } }
    if (!best) { this.od.toast('NOTHING TO HOOK', '#94a3b8'); return; }
    this.on = best.body ? { body: best.body } : { p: best.p }; const A = this._anchor(); this.L = Math.max(4, A.distanceTo(P) * 0.96); this.held = 0; this.od.audio?.fx('rope'); this.od.stat('grapple'); if (best.body?.npc) best.body.npc.knocked = Math.max(best.body.npc.knocked, 1);
  }
  _slab(o, d, b) { let a = 0, c = 1e9; for (const [k, lo, hi] of [['x', b.cx - b.hx, b.cx + b.hx], ['y', 0, b.h], ['z', b.cz - b.hz, b.cz + b.hz]]) { const i = 1 / (d[k] || 1e-9); let t0 = (lo - o[k]) * i, t1 = (hi - o[k]) * i; if (t0 > t1) [t0, t1] = [t1, t0]; a = Math.max(a, t0); c = Math.min(c, t1); } return a <= c ? a : -1; }
  _anchor() { const b = this.on.body; return b ? b.pos.clone().setY(b.pos.y + 0.6) : this.on.p; }
  release() { if (!this.on) return; this.on = null; this.rope.visible = this.hook.visible = false; }
  update(dt, reel) {
    if (!reel && this.was && !this.fresh && this.held < 0.25) this.release(); if (!reel) this.fresh = false; this.was = reel;
    if (!this.on) return; const ph = this.d.physics, r = this._nose(), from = ph.position.clone().add(r), A = this._anchor(), e = A.clone().sub(from), L = e.length(); if (L > 260 || L < 0.01) return this.release(); e.divideScalar(L);
    this.held = reel ? this.held + dt : 0; if (this.held > 0.25) this.L = Math.max(5, this.L - dt * 16); this.L = Math.max(this.L - (this.L > L ? dt * 40 : 0), Math.min(this.L, L)); // takes up slack
    if (L > this.L) { const b = this.on.body, v = ph.velocity.clone().add(new THREE.Vector3().crossVectors(ph.angularVelocity, r)); if (b) v.sub(b.vel); const out = -v.dot(e), m = b ? 1 / (1 / ph.mass + 1 / b.mass) : ph.mass, k = 26 * m, F = Math.min(m * 75, Math.max(0, k * (L - this.L) + 2 * Math.sqrt(k * m) * 0.5 * out)), J = F * dt; applyImpulse(ph, e, J, r.multiplyScalar(this.d.form === 'car' ? 0.35 : 0), this.d.form === 'car'); if (b) { b.vel.addScaledVector(e, -J / b.mass); if (b.npc) { b.npc.knocked = Math.max(b.npc.knocked, 0.8); b.npc.spin.multiplyScalar(0.9); } } }
    this.rope.visible = this.hook.visible = true; this.rope.position.copy(from).add(A).multiplyScalar(0.5); this.rope.scale.y = L; this.rope.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), e); this.hook.position.copy(A);
  }
}
