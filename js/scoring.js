import * as THREE from 'three';

export const store = {
  get(k, d) { try { const v = localStorage.getItem('vrhs_' + k); return v === null ? d : JSON.parse(v); } catch (e) { return d; } },
  set(k, v) { try { localStorage.setItem('vrhs_' + k, JSON.stringify(v)); } catch (e) { /* storage may be blocked */ } },
};

/** Trick chain: drifts, air time, near misses, smashes and wall rides add up while the multiplier climbs; stay clean to bank it. */
export class Combo {
  constructor(od) { this.od = od; this.d = od.d; this.items = new Map(); this.pts = 0; this.mult = 1; this.t = 0; this.best = store.get('bestCombo', 0); this.drift = 0; this.airT = 0; this.miss = new WeakMap();
    const el = this.el = document.createElement('div'); el.id = 'od-combo'; el.innerHTML = '<div class="c-top"><b></b><i></i></div><div class="c-list"></div><div class="c-bar"><span></span></div>'; document.body.appendChild(el); [this.eP, this.eM] = el.querySelectorAll('b,i'); this.eL = el.querySelector('.c-list'); this.eB = el.querySelector('.c-bar span'); }
  add(name, pts, cont = false) {
    if (this.od.net?.spectating) return;
    const it = this.items.get(name) || { p: 0, n: 0 }; it.p += pts; if (!cont) { it.n++; this.mult = Math.min(10, this.mult + 0.25); } else if (!it.n) { it.n = 1; this.mult = Math.min(10, this.mult + 0.5); }
    this.items.set(name, it); this.pts += pts; this.t = 2.6; this.dirty = true;
  }
  drop(why) { if (this.pts > 400) this.od.toast(`COMBO LOST · ${why}`, '#94a3b8'); this._clear(); }
  _clear() { this.items.clear(); this.pts = 0; this.mult = 1; this.t = 0; this.dirty = true; }
  bank() { const total = Math.round(this.pts * this.mult); if (total >= 200) { const cash = Math.round(total / 40); this.d.stuntScore += total; this.od.pay(cash); this.od.xp(total / 20); this.od.stat('combo', 0, total); if (total > this.best) { this.best = total; store.set('bestCombo', total); if (total > 1500) this.od.toast(`BEST COMBO · ${total.toLocaleString()} · +$${cash}`, '#facc15'); } else if (total > 3000) this.od.toast(`COMBO BANKED · ${total.toLocaleString()} · +$${cash}`, '#4ade80'); this.od.audio?.fx('coin'); } this._clear(); }
  update(dt) {
    const d = this.d, ph = d.physics, v = ph.velocity, sp = Math.hypot(v.x, v.z), car = d.form === 'car' && !d.boatMode;
    if (car && ph.airborneCount < 3 && !ph.isFlipped && sp > 9) { const f = new THREE.Vector3(0, 0, -1).applyQuaternion(ph.quaternion), b = Math.abs(Math.atan2(f.x * v.z - f.z * v.x, f.x * v.x + f.z * v.z)) * 57.3; if (b > 14 && b < 110) { this.drift += dt; if (this.drift > 0.35) this.add('DRIFT', dt * sp * b * 0.55, true); } else this.drift = 0; } else this.drift = 0;
    if (car && ph.airborneCount === 4 && !ph.onLoop && ph.position.y - d.facility._heightOnly(ph.position.x, ph.position.z) > 1.6) { this.airT += dt; if (this.airT > 0.7) this.add('AIR', dt * 320, true); } else { if (this.airT > 1.2) this.od.stat('air', this.airT); this.airT = 0; }
    if (car && ph.onLoop) this.add('LOOP', dt * 400, true);
    if (car && !ph.onLoop && ph.airborneCount < 2 && sp > 12 && new THREE.Vector3(0, 1, 0).applyQuaternion(ph.quaternion).y < 0.72) this.add('WALL RIDE', dt * 380, true);
    if (sp > 14 && d.form !== 'mecha') for (const n of d.life?.npcs || []) { if (n.knocked > 0) { this.miss.delete(n); continue; } const dx = n.pos.x - ph.position.x, dz = n.pos.z - ph.position.z, q = dx * dx + dz * dz, was = this.miss.get(n); if (q < 20 && Math.abs(ph.position.y - n.pos.y) < 3) this.miss.set(n, Math.min(was || 99, q)); else if (was && q > 60) { this.miss.delete(n); this.add('NEAR MISS', 180); this.od.stat('near'); this.od.audio?.fx('whoosh', { gain: 0.6 }); } }
    if (this.t > 0) { if (!(this.drift > 0.35) && !(this.airT > 0.7)) this.t -= dt; if (this.t <= 0) this.bank(); }
    this.ui = (this.ui || 0) + dt; if (this.ui > 0.08) { this.ui = 0; const on = this.pts > 60; this.el.classList.toggle('on', on); if (on) { this.eP.textContent = Math.round(this.pts).toLocaleString(); this.eM.textContent = `x${this.mult.toFixed(2).replace(/0$/, '')}`; this.eB.style.width = `${Math.max(0, this.t / 2.6) * 100}%`; if (this.dirty) { this.dirty = false; this.eL.textContent = [...this.items].slice(-4).map(([k, i]) => i.n > 1 ? `${k} x${i.n}` : k).join(' + '); } } }
  }
}

export const ACH = [
  ['first', 'Scrap Merchant', 'Total a vehicle in the crush yard', 'totalled', 1, 300], ['scrap10', 'Insurance Nightmare', 'Total 10 vehicles', 'totalled', 10, 2500], ['lava', 'Loose Wheels', 'Clear the lava leap', 'lava', 1, 500], ['derby', 'Last One Moving', 'Win a demolition derby', 'derby', 1, 1000],
  ['race', 'Checkered Flag', 'Win a Grand Prix', 'race', 1, 1000], ['race5', 'Champion', 'Win 5 Grands Prix', 'race', 5, 4000], ['gold', 'Gold Standard', 'Earn a gold medal in a time trial', 'gold', 1, 1500], ['near50', 'Paint Swapper', '50 near misses', 'near', 50, 800],
  ['combo', 'Chain Reaction', 'Bank a 10,000 point combo', 'combo', 10000, 1000, 1], ['combo2', 'Unstoppable', 'Bank a 50,000 point combo', 'combo', 50000, 5000, 1], ['escape', 'Gone', 'Escape a police chase', 'escape', 1, 700], ['escape5', 'Most Wanted List', 'Escape at 5 stars', 'star5', 1, 3000],
  ['goal', 'Striker', 'Score 10 goals in Goal Rush', 'goal', 10, 900], ['match', 'Full Time', 'Win a Goal Rush match', 'match', 1, 900], ['drone', 'Air Defence', 'Shoot down 50 drones', 'drone', 50, 1200], ['wave', 'Wave Ten', 'Reach drone wave 10', 'wave', 10, 3000, 1],
  ['bolt', 'Nuts and Bolts', 'Find 10 golden bolts', 'bolt', 10, 1000], ['bolts', 'Fully Assembled', 'Find all 40 golden bolts', 'bolt', 40, 10000], ['storm', 'Not in Kansas', 'Get lifted by the tornado', 'tornado', 1, 800], ['net', 'Better Together', 'Play in a multiplayer room', 'room', 1, 500], ['grap', 'Hook, Line and Bumper', 'Grapple 25 times', 'grapple', 25, 600], ['photo', 'Say Cheese', 'Take a photo in photo mode', 'photo', 1, 200],
];
const DAILY = [['near', 'near misses', [15, 25, 40], 1], ['totalled', 'vehicles totalled in the crush yard', [2, 3, 5], 1], ['smack', 'hits from crush yard machines', [8, 12, 20], 1], ['drone', 'drones shot down', [15, 25, 40], 1], ['goal', 'goals in Goal Rush', [3, 5, 8], 1], ['combo', 'points in one combo', [5000, 9000, 15000], 1, 1], ['grapple', 'grapples', [5, 10, 15], 1], ['lap', 'laps of the Twister Raceway', [2, 3, 5], 1], ['bolt', 'golden bolts found', [1, 2, 3], 1], ['escape', 'police escapes', [1, 1, 2], 1]];

/** XP, levels, achievements and three challenges a day (same for everyone, picked from the date). */
export class Progress {
  constructor(od) { this.od = od; const s = store.get('progress', null) || {}; this.s = { xp: +s.xp || 0, stats: s.stats || {}, done: s.done || [], day: s.day || '', base: s.base || {}, claimed: s.claimed || [] }; this._day(); }
  _day() {
    const n = new Date(), key = `${n.getFullYear()}-${n.getMonth() + 1}-${n.getDate()}`; let h = 0; for (const c of key) h = (h * 31 + c.charCodeAt(0)) >>> 0;
    const pool = [...DAILY]; this.daily = []; for (let i = 0; i < 3; i++) { h = (h * 1103515245 + 12345) >>> 0; const [stat, label, tiers, , max] = pool.splice((h >>> 8) % pool.length, 1)[0]; h = (h * 1103515245 + 12345) >>> 0; this.daily.push({ stat, label, need: tiers[(h >>> 8) % 3], max, reward: 600 + 300 * i }); }
    if (this.s.day !== key) { this.s.day = key; this.s.base = { ...this.s.stats }; this.s.claimed = []; this.s.dayMax = {}; }
  }
  get level() { return 1 + Math.floor(Math.sqrt(this.s.xp / 250)); }
  get frac() { const L = this.level, a = 250 * (L - 1) ** 2, b = 250 * L * L; return (this.s.xp - a) / (b - a); }
  xp(n) { const L = this.level; this.s.xp += n; if (this.level > L) { const cash = this.level * 150; this.od.pay(cash); this.od.toast(`LEVEL ${this.level} · +$${cash.toLocaleString()}`, '#a78bfa'); this.od.audio?.fx('level'); } this.dirty = true; }
  dayVal(c) { return c.max ? (this.s.dayMax || {})[c.stat] || 0 : (this.s.stats[c.stat] || 0) - (this.s.base[c.stat] || 0); }
  stat(k, n = 1, max = 0) {
    const S = this.s.stats; if (max) { S[k] = Math.max(S[k] || 0, max); (this.s.dayMax ||= {})[k] = Math.max(this.s.dayMax[k] || 0, max); } else S[k] = (S[k] || 0) + n; this.dirty = true;
    for (const [id, name, , st, need, cash] of ACH) if (st === k && !this.s.done.includes(id) && S[k] >= need) { this.s.done.push(id); this.od.pay(cash); this.s.xp += cash / 4; this.od.toast(`ACHIEVEMENT · ${name.toUpperCase()} · +$${cash.toLocaleString()}`, '#facc15'); this.od.audio?.fx('win'); }
    this.daily.forEach((c, i) => { if (c.stat === k && !this.s.claimed.includes(i) && this.dayVal(c) >= c.need) { this.s.claimed.push(i); this.od.pay(c.reward); this.xp(c.reward / 3); this.od.toast(`DAILY CHALLENGE DONE · +$${c.reward}`, '#4ade80'); this.od.audio?.fx('win'); } });
  }
  save() { if (this.dirty) { this.dirty = false; store.set('progress', this.s); } }
}
