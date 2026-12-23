import * as THREE from 'three';
import { AICar } from './aiCar.js';
import { spawnModel } from './bakedModels.js';
import { WORLD, weatherGrip } from './worldPhysics.js';
import { store } from './scoring.js';

/**
 * Twister Raceway events.
 *  Grand Prix: five computer drivers on the real track. Each knows how fast every corner can be taken
 *  (v^2 = g r (mu + bank)) and brakes in time for the next one. In a multiplayer room the other players race instead.
 *  Time trial: your best lap is saved and drives beside you as a ghost; medals pay cash.
 */
export const MEDALS = [['GOLD', 85, 2000, '#facc15'], ['SILVER', 100, 900, '#cbd5e1'], ['BRONZE', 130, 400, '#d97706']];
const fmt = (t) => `${Math.floor(t / 60)}:${(t % 60).toFixed(2).padStart(5, '0')}`;

export class Racing {
  constructor(od) { this.od = od; this.d = od.d; this.rw = od.d.facility.raceway; this.mode = null; this.cars = []; this.ghost = store.get('ghost', null); this._profile();
    const el = this.el = document.createElement('div'); el.id = 'od-race'; document.body.appendChild(el); const c = this.big = document.createElement('div'); c.id = 'od-count'; document.body.appendChild(c);
    this.gm = new THREE.MeshBasicMaterial({ color: '#67e8f9', transparent: true, opacity: 0.32, depthWrite: false }); }
  _profile() { const r = this.rw, N = r.N, v = this.vp = new Float32Array(N), ds = r.length / N; for (let i = 0; i < N; i++) { const a = (i + N - 6) % N, b = (i + 6) % N, th = Math.abs(Math.atan2(r.tx[a] * r.tz[b] - r.tz[a] * r.tx[b], r.tx[a] * r.tx[b] + r.tz[a] * r.tz[b])), R = th < 1e-3 ? 1e4 : 12 * ds / th; v[i] = Math.min(75, Math.sqrt(9.81 * R * (0.95 + Math.abs(r.lat[i]) * 0.9))); } for (let p = 0; p < 2; p++) for (let i = N - 1; i >= 0; i--) { const j = (i + 1) % N; v[i] = Math.min(v[i], Math.sqrt(v[j] * v[j] + 2 * 7.5 * ds)); } }
  at(i, off = 0) { const r = this.rw, k = ((Math.round(i) % r.N) + r.N) % r.N; return [r.x[k] + r.tz[k] * off, r.z[k] - r.tx[k] * off, Math.atan2(-r.tx[k], -r.tz[k])]; }
  /** Metres round the lap from the start line, or null off the track. */
  prog(x, z) { const L = this.rw.locate(x, z); if (!L || Math.abs(L.off) > 40) return null; const s0 = this._s0 ??= this.rw.locate(this.rw.start.x, this.rw.start.z).s; return (L.s - s0 + this.rw.length) % this.rw.length; }
  _track(o, x, z) { const s = this.prog(x, z), L = this.rw.length; if (s === null) return o; if (o.s !== undefined) { let ds = s - o.s; if (ds < -L / 2) ds += L; if (ds > L / 2) ds -= L; if (Math.abs(ds) < 200) o.total += ds; } o.s = s; return o; }

  start(kind, laps = 2, at = 0) {
    this.stop(); const d = this.d; this.mode = kind; this.laps = kind === 'gp' ? laps : 1e9; this.t = -4.2 - at; this.done = false; this.last = 9; const i0 = this.rw.locate(this.rw.start.x, this.rw.start.z).i, room = this.od.net?.inRoom?.(); d.setForm('car'); if (d.boatMode) d.toggleBoatMode(false);
    const slot = room ? this.od.net.slot() : 5, put = (k) => this.at(i0 - 6 - k * 5, k % 2 ? 4 : -4); const [x, z, yaw] = kind === 'gp' ? put(slot) : this.at(i0 - 14); d.partsSystem.resetAllAttached(); this.od.dents.clearNow(); d.physics.reset(x, z, yaw); this.hold = { x, z }; this.me = { total: kind === 'gp' ? -(6 + slot * 5) * this.rw.length / this.rw.N : -14 * this.rw.length / this.rw.N, s: this.prog(x, z), lapT: 0 }; this.me.lap = 0;
    if (kind === 'gp' && !room) { const names = ['Rook', 'Mira', 'Dax', 'Juno', 'Vex'], cols = ['#f97316', '#22c55e', '#a855f7', '#eab308', '#06b6d4'], ms = ['supercar', 'gt', 'gt', 'supercar', 'gt']; this.cars = names.map((name, k) => { const c = new AICar(d, { model: ms[k], color: cols[k], accel: 9.6 - k * 0.4, vmax: 74, grip: 1.2, hp: 1e9 }); const [a, b, y] = put(k); c.place(a, b, y); Object.assign(c, { name, skill: 1.03 - k * 0.035, lane: (k % 2 ? 3.4 : -3.4), tot: { total: -(6 + k * 5) * this.rw.length / this.rw.N, s: this.prog(a, b) } }); return c; }); }
    if (kind === 'tt') { this.rec = []; this.recT = 0; if (this.ghost?.p?.length) { this.gmesh = spawnModel('car', this.ghost.m || 'gt', { lite: true, ghost: this.gm }); this.gmesh.visible = false; d.scene.add(this.gmesh); } }
    this.od.toast(kind === 'gp' ? `GRAND PRIX · ${laps} LAPS` : 'TIME TRIAL · BEAT YOUR GHOST', '#f97316');
  }
  stop() { for (const c of this.cars) c.dispose(); this.cars = []; if (this.gmesh) { this.d.scene.remove(this.gmesh); this.gmesh = null; } this.mode = null; this.el.classList.remove('on'); this.big.classList.remove('on'); }

  update(dt) {
    if (!this.mode) return; const d = this.d, ph = d.physics, L = this.rw.length; this.t += dt;
    if (this.t < 0) { const n = Math.ceil(-this.t); if (n !== this.last && n <= 3) { this.last = n; this.big.textContent = n; this.big.classList.add('on'); this.od.audio?.fx('beep'); } ph.velocity.x = ph.velocity.z = 0; ph.position.x = this.hold.x; ph.position.z = this.hold.z; for (const c of this.cars) c.update(dt, c.pos.x + c.fwd().x * 9, c.pos.z + c.fwd().z * 9, 0); return; }
    if (this.last !== 0) { this.last = 0; this.big.textContent = 'GO'; this.od.audio?.fx('beep', { k: 1.7 }); setTimeout(() => this.big.classList.remove('on'), 700); }
    const me = this.me, before = me.total; this._track(me, ph.position.x, ph.position.z); me.lapT += dt; const lap = Math.floor(me.total / L);
    if (before < 0 && me.total >= 0) { me.lapT = 0; if (this.mode === 'tt') this.rec = []; }
    if (lap > me.lap && me.total > 0) { me.lap = lap; if (!this.done) this._lap(me.lapT, lap); me.lapT = 0; if (this.mode === 'tt') this.rec = []; }
    for (const c of this.cars) {
      const i = this.rw.locate(c.pos.x, c.pos.z), base = i ? i.i : c.i || 0; c.i = base; const v = c.speed, look = 6 + Math.round(v * 0.32), others = [ph, ...this.cars.filter((q) => q !== c).map((q) => ({ position: q.pos }))], f = c.fwd(); let lane = c.lane;
      for (const o of others) { const dx = o.position.x - c.pos.x, dz = o.position.z - c.pos.z, a = dx * f.x + dz * f.z; if (a > 0 && a < 16 && Math.abs(dx * f.z - dz * f.x) < 3) lane = -Math.sign(this.rw.locate(o.position.x, o.position.z)?.off || lane) * 5.5; }
      c.laneNow = (c.laneNow ?? c.lane) + (lane - (c.laneNow ?? c.lane)) * Math.min(1, dt * 1.5); const [tx, tz] = this.at(base + look, c.laneNow); const gap = me.total - c.tot.total, band = 1 + THREE.MathUtils.clamp(gap / 900, -0.08, 0.08); c.update(dt, tx, tz, this.vp[(base + 4) % this.rw.N] * c.skill * band * Math.sqrt(weatherGrip(v))); c.collidePlayer(0.25); this._track(c.tot, c.pos.x, c.pos.z);
      const n = this.rw.N, k = ((base % n) + n) % n; if (i && Math.abs(i.off) > 30) { const [x, z, y] = this.at(k); c.place(x, z, y, 10); }
    }
    for (let i = 0; i < this.cars.length; i++) for (let j = i + 1; j < this.cars.length; j++) AICar.between(this.cars[i], this.cars[j]);
    if (this.mode === 'tt') { this.recT += dt; if (this.recT > 0.1 && me.total >= 0) { this.recT = 0; const q = ph.quaternion, P = ph.position; this.rec.push(+P.x.toFixed(1), +P.y.toFixed(2), +P.z.toFixed(1), +q.x.toFixed(3), +q.y.toFixed(3), +q.z.toFixed(3), +q.w.toFixed(3)); } if (this.gmesh) { const p = this.ghost.p, a = me.lapT * 10, i = Math.floor(a), u = a - i; this.gmesh.visible = me.total >= 0 && (i + 1) * 7 + 6 < p.length; if (this.gmesh.visible) { const A = i * 7, B = A + 7; this.gmesh.position.set(p[A] + (p[B] - p[A]) * u, p[A + 1] + (p[B + 1] - p[A + 1]) * u, p[A + 2] + (p[B + 2] - p[A + 2]) * u); this.gmesh.quaternion.set(p[A + 3], p[A + 4], p[A + 5], p[A + 6]).slerp(new THREE.Quaternion(p[B + 3], p[B + 4], p[B + 5], p[B + 6]), u).normalize(); } } }
    if (Math.hypot(ph.position.x - 1450, ph.position.z) > 1100) { this.od.toast('RACE LEFT', '#94a3b8'); return this.stop(); }
    this.ui = (this.ui || 0) + dt; if (this.ui > 0.12) { this.ui = 0; this._hud(L); }
    if (this.done && (this.endT -= dt) < 0) this.stop();
  }
  _order() { const l = [{ name: 'YOU', total: this.me.total, me: 1, fin: this.finT }]; for (const c of this.cars) l.push({ name: c.name, total: c.tot.total }); for (const r of this.od.net?.racers?.() || []) l.push(r); return l.sort((a, b) => b.total - a.total); }
  _hud(L) { this.el.classList.add('on'); const lap = Math.max(1, Math.min(this.laps, Math.floor(this.me.total / L) + 1)); if (this.mode === 'gp') { const o = this._order(), p = o.findIndex((x) => x.me) + 1; this.el.innerHTML = `<b>P${this.finPos || p}<small>/${o.length}</small></b><span>LAP ${lap}/${this.laps}</span><em>${fmt(Math.max(0, this.me.lapT))}</em><ol>${o.map((x) => `<li${x.me ? ' class="me"' : ''}>${x.name} <u>${x.me ? '' : `${x.total > this.me.total ? '+' : ''}${Math.round(x.total - this.me.total)} m`}</u></li>`).join('')}</ol>`; } else { const b = this.ghost?.t; this.el.innerHTML = `<b>${fmt(Math.max(0, this.me.lapT))}</b><span>${b ? `BEST ${fmt(b)}` : 'NO GHOST YET'}</span><em>GOLD ${fmt(MEDALS[0][1])}</em>`; } }
  _lap(t, lap) {
    this.od.stat('lap');
    if (this.mode === 'gp') { if (lap >= this.laps) { this.done = true; this.endT = 9; const o = this._order(), p = this.finPos = o.findIndex((x) => x.me) + 1, cash = [2500, 1400, 900, 500, 300, 200][p - 1] || 150; this.od.pay(cash); this.od.xp(cash / 4); this.od.toast(`FINISHED P${p} · +$${cash.toLocaleString()}`, p === 1 ? '#facc15' : '#38bdf8'); this.od.audio?.fx(p === 1 ? 'win' : 'level'); if (p === 1) this.od.stat('race'); this.od.net?.event('finish', { p }); setTimeout(() => { this.finPos = 0; }, 9500); } else this.od.toast(`LAP ${lap} · ${fmt(t)}`, '#38bdf8'); return; }
    if (t < 40) return; const m = MEDALS.find(([, lim]) => t <= lim), best = !this.ghost || t < this.ghost.t; const got = store.get('medal', 9), rank = m ? MEDALS.indexOf(m) : 9; if (rank < got) { store.set('medal', rank); this.od.pay(m[2]); if (rank === 0) this.od.stat('gold'); }
    this.od.toast(`${fmt(t)}${m ? ` · ${m[0]}` : ''}${best ? ' · NEW BEST, GHOST SAVED' : ''}`, m ? m[3] : '#38bdf8'); this.od.audio?.fx(best ? 'win' : 'coin'); this.od.xp(120);
    if (best) { this.ghost = { t, m: this.d.carModel || 'gt', p: this.rec.slice(0, 7 * 2400) }; store.set('ghost', this.ghost); if (this.gmesh) this.d.scene.remove(this.gmesh); this.gmesh = spawnModel('car', this.ghost.m, { lite: true, ghost: this.gm }); this.d.scene.add(this.gmesh); }
  }
}
