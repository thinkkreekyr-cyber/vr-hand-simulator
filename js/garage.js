import { store } from './scoring.js';
import { HORNS } from './audio.js';

/** Garage: spend what you earn. Upgrades apply to every vehicle; paint designs, horns and trails are yours to keep. Nothing that was free before is locked. */
export const UPGRADES = [['engine', 'Engine', 'More torque in every gear', [1.08, 1.17, 1.28]], ['grip', 'Tyres', 'More grip', [1.05, 1.1, 1.16]], ['brake', 'Brakes', 'Stop shorter', [1.12, 1.25, 1.4]], ['nos', 'Nitro', 'Stronger and lasts longer', [1.15, 1.35, 1.6]], ['aero', 'Aero', 'More downforce at speed', [1.35, 1.8, 2.4]], ['armor', 'Armour', 'Less damage from every hit', [1.2, 1.45, 1.8]]];
export const UPCOST = [800, 2600, 7000];
export const LIVERIES = [['None', 0], ['Racing stripes', 500], ['Two-tone', 700], ['Hex fade', 1200], ['Digital camo', 1500], ['Checkered tail', 1500], ['Flames', 2500], ['Nebula', 4000], ['Neon circuit', 6000]];
export const HORNLIST = [['classic', 'Classic', 0], ['deep', 'Truck', 400], ['goose', 'Goose', 600], ['train', 'Train', 900], ['melody', 'Melody', 1200], ['alien', 'Alien', 1500]];

export class Garage {
  constructor(od) {
    this.od = od; this.d = od.d; const s = store.get('garage', null) || {}; this.s = { up: s.up || {}, liv: s.liv || [0], horn: s.horn || ['classic'], livery: s.livery || 0, color2: /^#[0-9a-f]{6}$/i.test(s.color2) ? s.color2 : '#f8fafc', hornSel: HORNS[s.hornSel] ? s.hornSel : 'classic' }; this.apply();
    const look = store.get('look', null); if (look) { this.pending = look; }
  }
  get livery() { return this.s.livery; } get color2() { return this.s.color2; } get horn() { return this.s.hornSel; }
  apply() { const u = this.d.physics.upg; for (const [k, , , v] of UPGRADES) { const n = Math.min(3, this.s.up[k] || 0); u[k] = n ? v[n - 1] : 1; } const m = this.d.bodyPaintMat?.userData; if (m?.livery) { m.livery.value = this.s.livery; m.color2.value.set(this.s.color2); } }
  _buy(cost) { const life = this.d.life; if ((life?.cash || 0) < cost) { this.od.toast(`YOU NEED $${(cost - (life?.cash || 0)).toLocaleString()} MORE`, '#f87171'); this.od.audio?.fx('lose', { gain: 0.5 }); return false; } if (cost) { this.od.pay(-cost); this.od.audio?.fx('coin'); } return true; }
  upgrade(k) { const n = this.s.up[k] || 0; if (n >= 3 || !this._buy(UPCOST[n])) return; this.s.up[k] = n + 1; this.save(); }
  setLivery(i) { if (!this.s.liv.includes(i)) { if (!this._buy(LIVERIES[i][1])) return; this.s.liv.push(i); } this.s.livery = i; this.save(); }
  setColor2(c) { this.s.color2 = c; this.save(); }
  setHorn(id) { const h = HORNLIST.find((q) => q[0] === id); if (!h) return; if (!this.s.horn.includes(id)) { if (!this._buy(h[2])) return; this.s.horn.push(id); } this.s.hornSel = id; this.save(); this.od.audio?.horn(id); }
  save() { this.apply(); store.set('garage', this.s); }
  /** Remember the car, colours and tuning between visits. */
  update(dt) {
    const d = this.d; if (this.pending && d.carModel !== undefined || (this.pending && (this.wait = (this.wait || 0) + dt) > 0.5)) { const l = this.pending; this.pending = null; try { window.__simApp?.applyVehicleModel?.('car', ['gt', 'truck', 'supercar', 'semi'].includes(l.car) ? l.car : 'gt', false); if (l.c && typeof l.c === 'object') window.__simApp?.applyCustomsUpdate?.(l.c); } catch (e) { console.warn('garage restore', e); } }
    const m = d.bodyPaintMat?.userData; if (m?.rigInv) m.rigInv.value.copy(d.carRig.matrixWorld).invert();
    if ((this.t = (this.t || 0) + dt) > 4 && !this.pending) { this.t = 0; if (d.form !== 'car' || d.boatMode) return; const c = d.physics.customs, keep = {}; for (const k of ['paintColor', 'paintFinish', 'rimColor', 'caliperColor', 'underglowColor', 'underglowEnabled', 'windowTint']) keep[k] = c[k]; const j = JSON.stringify({ car: d.carModel || 'gt', c: keep }); if (j !== this._j) { this._j = j; store.set('look', JSON.parse(j)); } }
  }
}
