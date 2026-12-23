import * as THREE from 'three';
import { WORLD, weatherGrip, windAt } from './worldPhysics.js';
import { spawnModel } from './bakedModels.js';
import { collideSphere } from './rigid.js';

/**
 * A car driven by the computer (police, racers, derby bots). Bicycle-model steering limited by tyre grip,
 * engine and brake limits, sideways slides that bleed off through friction, jumps, and real momentum
 * exchange with the player and with each other. Smashed ones lose control and tumble.
 */
const _f = new THREE.Vector3(), _r = new THREE.Vector3(), _u = new THREE.Vector3(), _q = new THREE.Quaternion(), _q2 = new THREE.Quaternion(), _w = new THREE.Vector3(), UP = new THREE.Vector3(0, 1, 0);

export class AICar {
  constructor(d, { model = 'gt', color = '#64748b', mass = 1500, accel = 8, vmax = 60, grip = 1.05, hp = 100, lite = true } = {}) {
    Object.assign(this, { d, f: d.facility, mass, accel, vmax, grip, hp, maxHp: hp });
    this.mesh = spawnModel('car', model, { color, lite }); this.mesh.frustumCulled = false;
    d.scene.add(this.mesh);
    const b = this.mesh.userData.box; this.halfL = Math.max(1.6, (b.max.z - b.min.z) / 2); this.rad = Math.min(1.7, Math.max(0.95, (b.max.x - b.min.x) / 2)); this.lift = -b.min.y;
    this.pos = new THREE.Vector3(); this.vel = new THREE.Vector3(); this.yaw = 0; this.yawRate = 0; this.air = 0; this.stuck = 0; this.rev = 0; this.out = 0;
    this.normal = new THREE.Vector3(0, 1, 0); this.spin = new THREE.Vector3(); this.tumble = 0; this.tq = new THREE.Quaternion();
    this.balls = [0, 1].map(() => ({ pos: new THREE.Vector3(), vel: new THREE.Vector3(), mass, r: this.rad }));
  }

  place(x, z, yaw, v = 0) {
    this.pos.set(x, this.f._heightOnly(x, z), z); this.yaw = yaw; this.yawRate = 0; this.tumble = 0; this.stuck = 0; this.rev = 0;
    this.vel.set(-Math.sin(yaw) * v, 0, -Math.cos(yaw) * v); this.hp = this.maxHp; this.out = 0; this.sync(0); return this;
  }

  fwd(out = _f) { return out.set(-Math.sin(this.yaw), 0, -Math.cos(this.yaw)); }
  get speed() { return Math.hypot(this.vel.x, this.vel.z); }

  /** Drive towards (tx, tz) at the wanted speed. */
  update(dt, tx, tz, want) {
    const { pos, vel } = this, f = this.fwd(), r = _r.set(Math.cos(this.yaw), 0, -Math.sin(this.yaw));
    const gy = this.f._heightOnly(pos.x, pos.z);
    if (WORLD.vortex) { const w = windAt(pos.x, pos.y, pos.z, _w), k = Math.min(1, dt * 0.6); vel.x += (w.x - vel.x) * k * (w.lengthSq() > 300 ? 1 : 0); vel.z += (w.z - vel.z) * k * (w.lengthSq() > 300 ? 1 : 0); vel.y += Math.max(0, w.y) * k * 1.3; }
    if (this.tumble > 0) {
      this.tumble -= dt; vel.y -= WORLD.g * dt; pos.addScaledVector(vel, dt);
      if (pos.y < gy + 0.3) { pos.y = gy + 0.3; if (vel.y < 0) vel.y *= -0.28; const k = Math.exp(-1.7 * dt); vel.x *= k; vel.z *= k; this.spin.multiplyScalar(Math.exp(-1.5 * dt)); }
      _q.setFromAxisAngle(_u.copy(this.spin).normalize(), this.spin.length() * dt); this.tq.premultiply(_q);
      this.mesh.position.set(pos.x, pos.y + this.lift * 0.8, pos.z); this.mesh.quaternion.copy(this.tq);
      if (this.tumble <= 0) { this.yaw = Math.atan2(-vel.x, -vel.z); this.yawRate = 0; }
      return;
    }
    let vf = vel.x * f.x + vel.z * f.z, vl = vel.x * r.x + vel.z * r.z;
    const grounded = pos.y <= gy + 0.08, mu = this.grip * weatherGrip(Math.abs(vf)), dx = tx - pos.x, dz = tz - pos.z, dist = Math.hypot(dx, dz) || 1;
    let err = Math.atan2(-dx, -dz) - this.yaw; err = Math.atan2(Math.sin(err), Math.cos(err));
    if (this.out > 0) { this.out -= dt; want = 0; }
    if (this.agile) want = Math.min(want, Math.max(6, Math.sqrt(mu * WORLD.g * dist / (2 * Math.max(0.05, Math.abs(err) > 1.57 ? 1 : Math.abs(Math.sin(err))))))); // slow enough to actually make the turn
    if (grounded) {
      // stuck against something: back out with opposite lock
      if (want > 3 && Math.abs(vf) < 1.2) this.stuck += dt; else this.stuck = Math.max(0, this.stuck - dt * 2);
      if (this.stuck > 1.4) { this.rev = 1.3; this.stuck = 0; }
      if (this.rev > 0) { this.rev -= dt; want = -9; err = -err; }
      const lock = this.lock || 0.24, kMax = Math.min(lock, mu * WORLD.g / Math.max(4, vf * vf)), k = THREE.MathUtils.clamp(2 * Math.sin(err) / Math.min(dist, 30) * (Math.abs(err) > 1.2 ? 3 : 1), -kMax, kMax);
      const yr = k * vf; this.yawRate += (yr - this.yawRate) * Math.min(1, dt * 7);
      const dv = want - vf, aMax = Math.min(dv > 0 ? this.accel * Math.max(0.12, 1 - Math.max(0, vf) / (this.vmax * 1.12)) : 11, mu * WORLD.g);
      vf += THREE.MathUtils.clamp(dv, -aMax * dt, aMax * dt);
      const grab = mu * WORLD.g * dt * 1.1; vl -= THREE.MathUtils.clamp(vl, -grab, grab);
      this.slip = Math.abs(vl);
      this.yaw += this.yawRate * dt;
      const f2 = this.fwd(), rx = Math.cos(this.yaw), rz = -Math.sin(this.yaw);
      vel.x = f2.x * vf + rx * vl; vel.z = f2.z * vf + rz * vl;
    } else { this.yaw += this.yawRate * dt; this.yawRate *= Math.exp(-0.6 * dt); }
    vel.y -= WORLD.g * dt; pos.addScaledVector(vel, dt);
    const g2 = this.f._heightOnly(pos.x, pos.z);
    if (pos.y <= g2) { const climb = (g2 - pos.y) / Math.max(dt, 1e-3); pos.y = g2; vel.y = Math.max(vel.y, Math.min(climb, 14)); if (vel.y < 0) vel.y = 0; }
    if (pos.y > g2 + 0.02 && pos.y < g2 + 0.35 && vel.y < 1.5) { pos.y = g2; vel.y = 0; } // follow the road over crests
    this._walls();
    const e = 1.4; this.normal.lerp(_u.set(this.f._heightOnly(pos.x - e, pos.z) - this.f._heightOnly(pos.x + e, pos.z), 2 * e, this.f._heightOnly(pos.x, pos.z - e) - this.f._heightOnly(pos.x, pos.z + e)).normalize(), Math.min(1, dt * 9)).normalize();
    this.sync(THREE.MathUtils.clamp(-this.yawRate * vf * 0.004, -0.09, 0.09));
  }

  sync(roll) {
    _q.setFromUnitVectors(UP, this.normal); _q2.setFromEuler(new THREE.Euler(0, this.yaw, roll, 'YXZ'));
    this.mesh.position.set(this.pos.x, this.pos.y + this.lift, this.pos.z); this.mesh.quaternion.copy(_q).multiply(_q2);
  }

  _walls() {
    const bl = this.f.staticBlocks || [], P = this.pos;
    for (const b of bl) {
      const dx = P.x - b.cx, dz = P.z - b.cz, ox = b.hx + 1.5 - Math.abs(dx), oz = b.hz + 1.5 - Math.abs(dz);
      if (ox <= 0 || oz <= 0 || P.y > b.h) continue;
      if (ox < oz) { const s = Math.sign(dx) || 1; P.x += s * ox; if (this.vel.x * s < 0) { this.hit(-this.vel.x * s); this.vel.x *= -0.3; } } else { const s = Math.sign(dz) || 1; P.z += s * oz; if (this.vel.z * s < 0) { this.hit(-this.vel.z * s); this.vel.z *= -0.3; } }
    }
  }

  hit(dv) { if (dv > 5) this.hp -= (dv - 4) * 2.4; }
  wreck(dv, dir) { this.tumble = 2.6; this.tq.copy(this.mesh.quaternion); this.spin.set((Math.random() - 0.5) * dv * 0.5, (Math.random() - 0.5) * dv * 0.6, (Math.random() - 0.5) * dv * 0.5); this.vel.y += 2 + dv * 0.14; if (dir) this.vel.addScaledVector(dir, dv * 0.2); }

  /** Momentum exchange with the player's vehicle. Returns the player's change of speed. */
  collidePlayer(e = 0.3) {
    const P = this.d.physics.position; if (P.distanceToSquared(this.pos) > 260) return 0;
    const f = this.fwd(); let best = 0;
    for (const [i, s] of [[0, 1], [1, -1]]) {
      const b = this.balls[i]; b.pos.copy(this.pos).addScaledVector(f, s * (this.halfL - this.rad)); b.pos.y += this.rad * 0.75; b.vel.copy(this.vel); b.r = this.rad;
      const h = collideSphere(this.d, b, { e, mu: 0.25 }); if (!h || !h.dv) continue;
      const mine = h.dv * this.d.physics.mass / this.mass;
      this.pos.x += (b.pos.x - this.pos.x - f.x * s * (this.halfL - this.rad)); this.pos.z += (b.pos.z - this.pos.z - f.z * s * (this.halfL - this.rad));
      this.vel.copy(b.vel); this.yawRate += THREE.MathUtils.clamp(mine * 0.12 * s * (h.normal.x * f.z - h.normal.z * f.x), -4, 4);
      this.hit(mine); if (mine > 13) this.wreck(mine);
      best = Math.max(best, h.dv);
    }
    return best;
  }

  static between(a, b) {
    const dx = b.pos.x - a.pos.x, dz = b.pos.z - a.pos.z, d = Math.hypot(dx, dz), m = a.rad + b.rad + 0.7;
    if (d > m || d < 1e-3 || Math.abs(a.pos.y - b.pos.y) > 2) return 0;
    const nx = dx / d, nz = dz / d, push = (m - d) / 2; a.pos.x -= nx * push; a.pos.z -= nz * push; b.pos.x += nx * push; b.pos.z += nz * push;
    const vr = (a.vel.x - b.vel.x) * nx + (a.vel.z - b.vel.z) * nz; if (vr <= 0) return 0;
    const j = 1.3 * vr / (1 / a.mass + 1 / b.mass); a.vel.x -= nx * j / a.mass; a.vel.z -= nz * j / a.mass; b.vel.x += nx * j / b.mass; b.vel.z += nz * j / b.mass;
    a.hit(j / a.mass); b.hit(j / b.mass); return vr;
  }

  dispose() { this.d.scene.remove(this.mesh); }
}
