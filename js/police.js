import * as THREE from 'three';
import { AICar } from './aiCar.js';
import { glow } from './buildKit.js';

/** Police chases: hit three cars in traffic (or a patrol car) and they come for you. More stars, more and faster cars. */
export class Police {
  constructor(od) { this.od = od; this.d = od.d; this.cars = []; this.heat = 0; this.lost = 0; this.bust = 0; this.enabled = true; this.max = 0;
    const el = this.el = document.createElement('div'); el.id = 'od-stars'; el.innerHTML = '<span></span><small></small>'; document.body.appendChild(el); this.eS = el.querySelector('span'); this.eT = el.querySelector('small'); }
  get stars() { return Math.min(5, Math.floor(this.heat)); }
  crime(n) { if (!this.enabled || this.od.net?.inRoom() || this.od.busyMode()) return; const was = this.stars; this.heat = Math.min(5.9, this.heat + n); if (this.stars > was) { this.max = Math.max(this.max, this.stars); this.od.toast(this.stars === 1 ? 'POLICE CHASE · LOSE THEM' : `WANTED · ${this.stars} STARS`, '#60a5fa'); } }
  /** Straight at the target when the way is clear; through the city by its streets when buildings are in between. */
  _route(c, tx, tz) {
    const f = this.d.facility, C = f.terrain?.city, G = C?.grid, P = c.pos, clear = (x0, z0, x1, z1) => { const n = Math.min(24, Math.ceil(Math.hypot(x1 - x0, z1 - z0) / 6)); for (let i = 1; i <= n; i++) { const u = i / n, x = x0 + (x1 - x0) * u, z = z0 + (z1 - z0) * u; for (const b of f.staticBlocks) if (Math.abs(x - b.cx) < b.hx + 1.6 && Math.abs(z - b.cz) < b.hz + 1.6) return false; } return true; };
    c.look = (c.look || 0) - 1; if (c.look <= 0) { c.look = 10; c.open = clear(P.x, P.z, tx, tz); if (c.open) c.wp = null; } if (c.open || !G) return [tx, tz, 1];
    const w = G.period - G.block, L = (v, o) => Math.max(0, Math.min(G.n, Math.round((v - o - G.start + w / 2) / G.period))), at = (i, o) => o + G.start + i * G.period - w / 2;
    if (!c.wp || Math.hypot(c.wp[0] - P.x, c.wp[1] - P.z) < 9) { // next crossing: the neighbour that gets closest to the target by street distance
      const i = L(P.x, C.x), j = L(P.z, C.z); let best = 1e9, pick = null; const here = Math.hypot(at(i, C.x) - P.x, at(j, C.z) - P.z) > 11; for (const [a, b] of here ? [[0, 0]] : [[1, 0], [-1, 0], [0, 1], [0, -1]]) { if (i + a < 0 || j + b < 0 || i + a > G.n || j + b > G.n) continue; const x = at(i + a, C.x), z = at(j + b, C.z), s = Math.abs(x - tx) + Math.abs(z - tz) + (c.pv && c.pv[0] === x && c.pv[1] === z ? 90 : 0); if (s < best) { best = s; pick = [x, z]; } } c.pv = c.wp; c.wp = pick; }
    if (!c.wp) return [tx, tz, 1]; const d = Math.hypot(c.wp[0] - P.x, c.wp[1] - P.z); return [c.wp[0], c.wp[1], 0, 11 + d * 0.35];
  }
  _spawn() {
    const P = this.d.physics.position, v = this.d.physics.velocity, a = Math.atan2(v.z, v.x) + Math.PI + (Math.random() - 0.5) * 1.6, r = 110 + Math.random() * 40; let x = P.x + Math.cos(a) * r, z = P.z + Math.sin(a) * r; const C = this.d.facility.terrain?.city, G = C?.grid; if (G && Math.abs(x - C.x) < C.half && Math.abs(z - C.z) < C.half) { const w = G.period - G.block, q = (v, o) => o + G.start + Math.round((v - o - G.start + w / 2) / G.period) * G.period - w / 2; x = q(x, C.x); z = q(z, C.z); }
    for (const b of this.d.facility.staticBlocks) if (Math.abs(x - b.cx) < b.hx + 4 && Math.abs(z - b.cz) < b.hz + 4) return; if (this.d.facility.terrain?.inLake?.(x, z)) return;
    const s = this.stars, c = new AICar(this.d, { model: s >= 4 && Math.random() < 0.4 ? 'truck' : 'gt', color: '#0f172a', mass: s >= 4 ? 2300 : 1700, accel: 9 + s, vmax: 46 + s * 8, grip: 1.25, hp: 70 });
    const y = c.mesh.userData.box.max.y + 0.06, bar = new THREE.Group(); c.lampL = new THREE.Mesh(new THREE.BoxGeometry(0.55, 0.14, 0.3), glow('#ef4444', 4)); c.lampR = new THREE.Mesh(new THREE.BoxGeometry(0.55, 0.14, 0.3), glow('#3b82f6', 4)); c.lampL.position.x = -0.32; c.lampR.position.x = 0.32; bar.add(c.lampL, c.lampR); bar.position.set(0, y, 0.2); c.mesh.add(bar);
    c.agile = true; c.place(x, z, Math.atan2(-(P.x - x), -(P.z - z)), 20); this.cars.push(c);
  }
  update(dt) {
    const P = this.d.physics.position, sp = this.d.physics.speedMps, s = this.stars; let near = 1e9;
    if (s >= 1) { const want = [0, 2, 3, 4, 5, 6][s]; this.sp = (this.sp || 0) - dt; if (this.cars.filter((c) => c.hp > 0).length < want && this.sp < 0) { this.sp = 2; this._spawn(); } }
    for (let i = this.cars.length - 1; i >= 0; i--) {
      const c = this.cars[i], D = c.pos.distanceTo(P); if (D > 620 || c.dead > 7 || (!s && D > 60)) { c.dispose(); this.cars.splice(i, 1); continue; }
      if (c.hp <= 0) { if (!c.dead) { c.dead = 0.01; c.wreck(8); this.od.combo.add('COP DOWN', 700); this.od.pay(120); this.heat = Math.min(5.9, this.heat + 0.35); } c.dead += dt; c.update(dt, c.pos.x, c.pos.z, 0); c.lampL.visible = c.lampR.visible = false; continue; }
      near = Math.min(near, D); const V = this.d.physics.velocity, lead = Math.min(1.6, D / Math.max(20, c.speed)), off = i % 3 === 1 ? 5 : i % 3 === 2 ? -5 : 0, l = Math.hypot(V.x, V.z) || 1; let tx = P.x + V.x * lead - V.z / l * off * Math.min(1, D / 20), tz = P.z + V.z * lead + V.x / l * off * Math.min(1, D / 20);
      const flying = P.y - c.pos.y > 12; const rt = this._route(c, tx, tz); c.update(dt, rt[0], rt[1], Math.min(rt[3] ?? 99, s ? (flying ? 14 : Math.min(c.vmax, Math.max(12, sp + 8 + D * 0.12))) : 8));
      if (c.collidePlayer(0.3) > 3) this.heat = Math.min(5.9, this.heat + 0.12);
      const bl = Math.floor(performance.now() / 130 + i) % 2 === 0; c.lampL.visible = bl; c.lampR.visible = !bl; for (let j = 0; j < i; j++) AICar.between(c, this.cars[j]);
    }
    this.siren = s && near < 260 ? 1 - near / 260 : 0;
    if (s) {
      const hidden = near > 230 || P.y - this.d.facility._heightOnly(P.x, P.z) > 90; this.lost = hidden ? this.lost + dt : Math.max(0, this.lost - dt * 3);
      const caught = sp < 2.5 && near < 9 && !this.od.crush?.hold; this.bust = caught ? this.bust + dt : Math.max(0, this.bust - dt);
      if (this.lost > 10) { this.od.pay(300 * this.max); this.od.xp(150 * this.max); this.od.toast(`ESCAPED · +$${300 * this.max}`, '#4ade80'); this.od.stat('escape'); if (this.max === 5) this.od.stat('star5'); this.od.audio?.fx('win'); this._end(); }
      else if (this.bust > 3.5) { const life = this.d.life, fine = Math.min(life?.cash || 0, 200 * s); this.od.pay(-fine); this.od.toast(`BUSTED · FINED $${fine}`, '#ef4444'); this.od.audio?.fx('lose'); this._end(true); }
    }
    this.ui = (this.ui || 0) + dt; if (this.ui > 0.15) { this.ui = 0; this.el.classList.toggle('on', s > 0); if (s) { this.eS.textContent = '★'.repeat(s) + '☆'.repeat(5 - s); this.eT.textContent = this.bust > 0.3 ? `GET MOVING ${Math.ceil(3.5 - this.bust)}` : this.lost > 0.3 ? `LOSING THEM ${Math.ceil(10 - this.lost)}` : `${Math.round(near)} m`; } }
  }
  _end(clear = false) { this.heat = 0; this.max = 0; this.lost = this.bust = 0; if (clear) { for (const c of this.cars) c.dispose(); this.cars = []; } }
}
