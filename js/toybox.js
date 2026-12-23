import * as THREE from 'three';
import { WORLD, windAt } from './worldPhysics.js';

const _w = new THREE.Vector3();

/**
 * Physics toybox: traffic cones, oil barrels and wooden crates around the world (raceway, city streets,
 * the stunt plaza, ramp tops, the stadium). Drive, fly or stomp through them: they fly off with the
 * vehicle's momentum, tumble and bounce on the real ground height, and crates hit hard smash into planks.
 * Everything puts itself back 10 s later. One instanced mesh per kind, so the whole lot is a few draw calls.
 */
const KINDS = {
  cone: { r: 0.45, h: 0.9, mass: 4, slow: 0.0 },
  barrel: { r: 0.62, h: 1.25, mass: 60, slow: 0.02 },
  crate: { r: 0.8, h: 1.5, mass: 35, slow: 0.015 },
};
const RESET_S = 10, PLANKS = 4;

export class Toybox {
  constructor(driving) {
    this.d = driving; this.f = driving.facility; this.scene = driving.scene;
    this.items = []; this.planks = [];
    this._place();
    this._build();
    this._o = new THREE.Object3D();
    this.smashed = 0;
  }

  _add(kind, x, z, yaw = 0, y = null) {
    const gy = y ?? this.f._heightOnly(x, z);
    this.items.push({ kind, home: new THREE.Vector3(x, gy, z), pos: new THREE.Vector3(x, gy, z), rot: new THREE.Euler(0, yaw, 0), vel: new THREE.Vector3(), ang: new THREE.Vector3(), live: false, t: 0, broken: false, yaw });
  }

  _place() {
    const t = this.f.terrain, rw = this.f.raceway;
    // Raceway: a cone chicane on the start straight, barrel stacks outside the banked corners.
    if (rw) {
      for (let k = 0; k < 10; k++) this._add('cone', 870 + (k % 2 ? 3.5 : -3.5), 30 + k * 12);
      for (let i = 0; i < rw.N; i += 60) {
        if (Math.abs(rw.lat[i]) < 0.15) continue;
        const sd = Math.sign(rw.lat[i]), nx = rw.tz[i] * sd, nz = -rw.tx[i] * sd;
        for (let b = 0; b < 3; b++) { const x = rw.x[i] + nx * 12 + rw.tx[i] * (b - 1) * 1.5, z = rw.z[i] + nz * 12 + rw.tz[i] * (b - 1) * 1.5; this._add('barrel', x, z); }
      }
    }
    // City: roadworks at crossings (cones + barrels), crates on the plaza kickers and table-top.
    const c = t?.city;
    if (c?.streets) {
      const S = c.streets;
      for (const [i, j] of [[0, 1], [2, 5], [5, 2], [6, 6], [1, 4]]) {
        const x = c.x + S[i], z = c.z + S[j];
        for (let k = 0; k < 5; k++) this._add('cone', x - 6 + k * 3, z - 5);
        this._add('barrel', x + 6, z + 4); this._add('barrel', x + 7.3, z + 4.4); this._add('barrel', x + 6.6, z + 5.6);
      }
      for (const r of t.cityRamps || []) {
        if (r.qp) continue;
        const ex = r.x + r.dx * (r.len - 1.6), ez = r.z + r.dz * (r.len - 1.6); // on the ramp top, right at the lip
        this._add('crate', ex, ez, Math.atan2(r.dx, r.dz));
      }
      const tb = t.cityTable;
      if (tb) for (const [ox, oz] of [[-1.2, 0], [1.2, 0], [0, 0], [0, 1.6], [0, -1.6]]) this._add('crate', tb.x + ox * 1.6, tb.z + oz * 1.6, 0.3 * ox);
    }
    // Ramp tops: crates on the mega ramp lip and the west jumps.
    const m = t?.megaRamp;
    if (m) for (let k = -2; k <= 2; k++) { const u = m.runLen - 2; this._add('crate', m.x + m.dir.x * u + m.side.x * k * 2.2, m.z + m.dir.y * u + m.side.y * k * 2.2); }
    for (const j of this.f.megaJumps || []) for (let k = -1; k <= 1; k++) this._add('crate', j.cx + k * 2.2, j.zLaunchPeak + 1.5);
    // Stadium: a wall of barrels on the infield edge of the big-wall turn.
    const st = t?.stadium;
    if (st) for (let k = 0; k < 6; k++) { const a = -0.6 + k * 0.24; this._add('barrel', st.cx + st.Ls + Math.cos(a) * (st.inner - 3), st.cz + Math.sin(a) * (st.inner - 3)); }
    // Hub: a crate pyramid and a barrel ring to warm up on.
    for (let row = 0; row < 3; row++) for (let k = 0; k <= 2 - row; k++) this._add('crate', 30 + (k - (2 - row) / 2) * 1.62, 175, 0, this.f._heightOnly(30, 175) + row * 1.5);
    for (let k = 0; k < 8; k++) { const a = (k / 8) * Math.PI * 2; this._add('barrel', -30 + Math.cos(a) * 5, 175 + Math.sin(a) * 5); }
  }

  _build() {
    const coneTex = (() => { const cv = document.createElement('canvas'); cv.width = 16; cv.height = 64; const g = cv.getContext('2d');
      g.fillStyle = '#f97316'; g.fillRect(0, 0, 16, 64); g.fillStyle = '#f8fafc'; g.fillRect(0, 22, 16, 9); g.fillRect(0, 40, 16, 7);
      const tx = new THREE.CanvasTexture(cv); tx.colorSpace = THREE.SRGBColorSpace; return tx; })();
    const crateTex = (() => { const cv = document.createElement('canvas'); cv.width = 64; cv.height = 64; const g = cv.getContext('2d');
      g.fillStyle = '#b7834b'; g.fillRect(0, 0, 64, 64); g.strokeStyle = '#7c5530'; g.lineWidth = 3;
      for (let k = 0; k < 4; k++) { g.beginPath(); g.moveTo(0, k * 16 + 8); g.lineTo(64, k * 16 + 8); g.stroke(); }
      g.lineWidth = 7; g.strokeStyle = '#8b6136'; g.strokeRect(3, 3, 58, 58); g.beginPath(); g.moveTo(4, 4); g.lineTo(60, 60); g.stroke();
      const tx = new THREE.CanvasTexture(cv); tx.colorSpace = THREE.SRGBColorSpace; return tx; })();
    const geo = {
      cone: new THREE.ConeGeometry(0.32, 0.86, 16).translate(0, 0.47, 0),
      barrel: new THREE.CylinderGeometry(0.42, 0.42, 1.25, 18).translate(0, 0.625, 0),
      crate: new THREE.BoxGeometry(1.5, 1.5, 1.5).translate(0, 0.75, 0),
    };
    const mat = {
      cone: new THREE.MeshStandardMaterial({ map: coneTex, roughness: 0.6 }),
      barrel: new THREE.MeshStandardMaterial({ color: '#1d4ed8', roughness: 0.45, metalness: 0.55 }),
      crate: new THREE.MeshStandardMaterial({ map: crateTex, roughness: 0.85 }),
    };
    this.mesh = {};
    for (const k of Object.keys(KINDS)) {
      const list = this.items.filter((it) => it.kind === k);
      const im = new THREE.InstancedMesh(geo[k], mat[k], Math.max(1, list.length));
      im.count = list.length; im.frustumCulled = false; im.userData.dynamic = true;
      list.forEach((it, i) => { it.idx = i; });
      this.scene.add(im); this.mesh[k] = im;
    }
    const nCrates = this.items.filter((it) => it.kind === 'crate').length;
    this.plankMesh = new THREE.InstancedMesh(new THREE.BoxGeometry(1.5, 0.12, 0.36), mat.crate, Math.max(1, nCrates * PLANKS));
    this.plankMesh.count = 0; this.plankMesh.frustumCulled = false; this.plankMesh.userData.dynamic = true;
    this.scene.add(this.plankMesh);
    for (const it of this.items) this._write(it);
    for (const k of Object.keys(this.mesh)) this.mesh[k].instanceMatrix.needsUpdate = true;
  }

  _write(it) {
    const o = this._o || (this._o = new THREE.Object3D());
    o.position.copy(it.pos); o.rotation.copy(it.rot); o.scale.setScalar(it.broken ? 0.0001 : 1); o.updateMatrix();
    this.mesh[it.kind].setMatrixAt(it.idx, o.matrix);
  }

  /** Per frame: hit tests against the player and simple rigid tumbling for anything in flight. */
  update(dt, P, V, toast) {
    if (!this.items.length) return;
    dt = Math.min(dt, 0.05);
    const sp = Math.hypot(V.x, V.y, V.z), dirty = new Set();
    const reach = this.d.form === 'jet' ? 5 : this.d.form === 'mecha' ? 2.4 : 2.2;
    let smashedNow = 0;
    for (const it of this.items) {
      const K = KINDS[it.kind];
      if (!it.live && !it.broken) {
        const dx = it.pos.x - P.x, dz = it.pos.z - P.z;
        if (Math.abs(dx) > 8 || Math.abs(dz) > 8) continue;
        const dy = it.pos.y + K.h * 0.5 - P.y;
        if (dx * dx + dz * dz > (K.r + reach) ** 2 || Math.abs(dy) > 2.6 || sp < 1.5) continue;
        // Hit: momentum from the vehicle plus a push away from it; heavier props take less.
        const d = Math.max(0.3, Math.hypot(dx, dz)), lightness = 1 / (1 + K.mass / 60);
        it.vel.set(V.x * (0.9 + lightness * 0.5) + (dx / d) * 4, 2.5 + sp * 0.12 * (0.6 + lightness), V.z * (0.9 + lightness * 0.5) + (dz / d) * 4);
        it.ang.set((Math.random() - 0.5) * 12, (Math.random() - 0.5) * 8, (Math.random() - 0.5) * 12).multiplyScalar(0.5 + lightness);
        it.live = true; it.t = RESET_S;
        // anything stacked on top loses its support and falls too
        for (const o of this.items) if (!o.live && !o.broken && o !== it && o.pos.y > it.pos.y + 0.5 && Math.abs(o.pos.x - it.pos.x) < 1.9 && Math.abs(o.pos.z - it.pos.z) < 1.9) { o.live = true; o.t = RESET_S; o.vel.set(it.vel.x * 0.3, 0, it.vel.z * 0.3); }
        if (K.slow) { const k = 1 - K.slow * Math.min(1, sp / 30); V.x *= k; V.z *= k; }
        if (it.kind === 'crate' && sp > 11) { this._smash(it); smashedNow++; }
      }
      if (it.live && !it.broken) this._integrate(it, dt, K);
      if (it.live || it.broken) {
        it.t -= dt;
        if (it.t <= 0 && it.home.distanceTo(P) > 8) { it.pos.copy(it.home); it.rot.set(0, it.yaw, 0); it.vel.set(0, 0, 0); it.ang.set(0, 0, 0); it.live = false; it.broken = false; }
        dirty.add(it.kind); this._write(it);
      }
    }
    for (const k of dirty) this.mesh[k].instanceMatrix.needsUpdate = true;
    this._updatePlanks(dt);
    if (smashedNow) { this.smashed += smashedNow; toast?.(`CRATE SMASH${smashedNow > 1 ? ` x${smashedNow}` : ''} · ${this.smashed} total`, '#f59e0b'); }
  }

  _integrate(it, dt, K) {
    it.vel.y -= WORLD.g * dt;
    if (WORLD.vortex) { const w = windAt(it.pos.x, it.pos.y, it.pos.z, _w), k = Math.min(1, dt * 1.6 / (0.4 + KINDS[it.kind].mass / 40)); it.vel.x += (w.x - it.vel.x) * k; it.vel.y += w.y * k; it.vel.z += (w.z - it.vel.z) * k; }
    it.pos.addScaledVector(it.vel, dt);
    it.rot.x += it.ang.x * dt; it.rot.y += it.ang.y * dt; it.rot.z += it.ang.z * dt;
    const g = this.f._heightOnly(it.pos.x, it.pos.z);
    if (it.pos.y < g) {
      it.pos.y = g;
      if (it.vel.y < -1.5) { it.vel.y = -it.vel.y * (it.kind === 'barrel' ? 0.35 : 0.25); it.ang.multiplyScalar(0.7); }
      else it.vel.y = 0;
      const fr = Math.exp(-(it.kind === 'barrel' ? 1.4 : 3.0) * dt);
      it.vel.x *= fr; it.vel.z *= fr; it.ang.multiplyScalar(Math.exp(-2.5 * dt));
      // settle onto a side once it stops (barrels roll on their side, cones lie down)
      if (it.vel.lengthSq() < 0.2) { it.rot.x = Math.round(it.rot.x / (Math.PI / 2)) * (Math.PI / 2); it.rot.z = Math.round(it.rot.z / (Math.PI / 2)) * (Math.PI / 2); }
    }
  }

  _smash(it) {
    it.broken = true; it.live = false; it.t = RESET_S;
    for (let k = 0; k < PLANKS; k++) {
      this.planks.push({ pos: it.pos.clone().add(new THREE.Vector3((Math.random() - 0.5) * 1.2, 0.4 + k * 0.35, (Math.random() - 0.5) * 1.2)),
        vel: it.vel.clone().multiplyScalar(0.8).add(new THREE.Vector3((Math.random() - 0.5) * 8, 3 + Math.random() * 5, (Math.random() - 0.5) * 8)),
        rot: new THREE.Euler(Math.random() * 3, Math.random() * 3, Math.random() * 3), ang: new THREE.Vector3((Math.random() - 0.5) * 16, (Math.random() - 0.5) * 16, (Math.random() - 0.5) * 16), t: RESET_S - 0.5 });
    }
  }

  _updatePlanks(dt) {
    if (!this.planks.length && !this.plankMesh.count) return;
    const o = this._o;
    this.planks = this.planks.filter((p) => (p.t -= dt) > 0);
    const n = Math.min(this.planks.length, this.plankMesh.instanceMatrix.count);
    for (let i = 0; i < n; i++) {
      const p = this.planks[i];
      p.vel.y -= WORLD.g * dt; p.pos.addScaledVector(p.vel, dt);
      const g = this.f._heightOnly(p.pos.x, p.pos.z) + 0.06;
      if (p.pos.y < g) { p.pos.y = g; p.vel.y = Math.abs(p.vel.y) * 0.2; p.vel.x *= 0.9; p.vel.z *= 0.9; p.ang.multiplyScalar(0.8); if (p.vel.lengthSq() < 0.3) { p.rot.x = 0; p.rot.z = 0; p.ang.set(0, 0, 0); } }
      p.rot.x += p.ang.x * dt; p.rot.y += p.ang.y * dt; p.rot.z += p.ang.z * dt;
      o.position.copy(p.pos); o.rotation.copy(p.rot); o.scale.setScalar(1); o.updateMatrix();
      this.plankMesh.setMatrixAt(i, o.matrix);
    }
    this.plankMesh.count = n;
    this.plankMesh.instanceMatrix.needsUpdate = true;
  }
}
