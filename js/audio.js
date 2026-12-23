/**
 * All sound is synthesised live with Web Audio (no sound files).
 * Engine: the note is the real firing frequency, rpm / 60 x cylinders / 2, built from the harmonics of that engine
 * type (cross-plane V8 burble = strong half orders, V12 = clean high orders), driven through a soft clipper and a
 * low-pass that opens with the throttle. Tyres, wind, rain, jets and rotors are filtered noise.
 */
const ENG = {
  gt: { cyl: 6, k: 1, wave: [0, 0.55, 1, 0.35, 0.6, 0.15, 0.3], lp: 900, g: 0.5 },
  truck: { cyl: 8, k: 0.72, wave: [0, 1, 0.75, 0.7, 0.55, 0.45, 0.2, 0.25], lp: 520, g: 0.75 },
  supercar: { cyl: 12, k: 1.12, wave: [0, 0.2, 1, 0.12, 0.7, 0.1, 0.5, 0.05, 0.35], lp: 1700, g: 0.42 },
  semi: { cyl: 6, k: 0.3, wave: [0, 0.9, 1, 0.8, 0.7, 0.5, 0.45, 0.3], lp: 420, g: 0.85 },
};
export const HORNS = { classic: [[415, 0], [523, 0]], deep: [[155, 0], [185, 0], [233, 0]], train: [[277, 0], [349, 0], [415, 0], [554, 0]], melody: [[392, 0], [523, 0.16], [659, 0.32], [784, 0.48], [659, 0.74], [784, 0.9]], alien: [[880, 0, 220], [660, 0.1, 1320]], goose: [[330, 0, 250], [310, 0.32, 230]] };

export class GameAudio {
  constructor() {
    this.vol = 0.7; this.muted = false; this.ready = false; this.last = {};
    try { const v = localStorage.getItem('vrhs_vol'); if (v !== null) this.vol = Math.min(1, Math.max(0, +v)); this.muted = localStorage.getItem('vrhs_mute') === '1'; } catch (e) { /* storage off */ }
    const go = () => { this.start(); if (this.ctx?.state === 'suspended') this.ctx.resume(); };
    for (const e of ['pointerdown', 'keydown', 'touchend']) window.addEventListener(e, go, { passive: true });
    document.addEventListener('visibilitychange', () => { if (this.ctx) document.hidden ? this.ctx.suspend() : this.ctx.resume(); });
  }

  setVolume(v) { this.vol = v; this._vol(); try { localStorage.setItem('vrhs_vol', String(v)); } catch (e) { /* ignore */ } }
  setMuted(m) { this.muted = m; this._vol(); try { localStorage.setItem('vrhs_mute', m ? '1' : '0'); } catch (e) { /* ignore */ } }
  _vol() { if (this.master) this.master.gain.setTargetAtTime(this.muted ? 0 : this.vol * 0.8, this.ctx.currentTime, 0.05); }

  start() {
    if (this.ready) return;
    const AC = window.AudioContext || window.webkitAudioContext; if (!AC) return;
    try { this.ctx = new AC(); } catch (e) { return; }
    const c = this.ctx; this.ready = true;
    this.master = c.createGain(); this.master.gain.value = 0;
    const comp = c.createDynamicsCompressor(); comp.threshold.value = -16; comp.ratio.value = 5; this.master.connect(comp); comp.connect(c.destination);
    const n = c.sampleRate * 2, buf = c.createBuffer(1, n, c.sampleRate), d = buf.getChannelData(0); let b0 = 0; for (let i = 0; i < n; i++) { const w = Math.random() * 2 - 1; b0 = 0.97 * b0 + 0.03 * w; d[i] = w * 0.6 + b0 * 3; } this.noise = buf;
    // engine
    this.eng = c.createGain(); this.eng.gain.value = 0; this.engLP = c.createBiquadFilter(); this.engLP.type = 'lowpass'; this.engLP.Q.value = 0.9; const ws = c.createWaveShaper(), cv = new Float32Array(1024); for (let i = 0; i < 1024; i++) { const x = i / 512 - 1; cv[i] = Math.tanh(x * 2.6); } ws.curve = cv;
    this.osc = [0, 1].map((k) => { const o = c.createOscillator(); o.detune.value = k * 9; o.connect(ws); o.start(); return o; }); ws.connect(this.engLP); this.engLP.connect(this.eng); this.eng.connect(this.master); this.engKey = null;
    this.intake = this._bed('bandpass', 700, 0.8); this.tyre = this._bed('bandpass', 1150, 5); this.gravel = this._bed('lowpass', 420, 0.6); this.wind = this._bed('bandpass', 500, 0.4); this.rain = this._bed('highpass', 2600, 0.3); this.jet = this._bed('lowpass', 900, 0.7); this.nos = this._bed('highpass', 1900, 0.8);
    this.whine = c.createOscillator(); this.whine.type = 'sine'; this.whineG = c.createGain(); this.whineG.gain.value = 0; this.whine.connect(this.whineG); this.whineG.connect(this.master); this.whine.start();
    this.sirenO = c.createOscillator(); this.sirenO.type = 'triangle'; this.sirenG = c.createGain(); this.sirenG.gain.value = 0; this.sirenO.connect(this.sirenG); this.sirenG.connect(this.master); this.sirenO.start();
    this._vol();
  }

  _bed(type, f, q) { const c = this.ctx, s = c.createBufferSource(); s.buffer = this.noise; s.loop = true; const fl = c.createBiquadFilter(); fl.type = type; fl.frequency.value = f; fl.Q.value = q; const g = c.createGain(); g.gain.value = 0; s.connect(fl); fl.connect(g); g.connect(this.master); s.start(0, Math.random()); return { g: g.gain, f: fl.frequency }; }

  /** s: { on, form, model, boat, rpm, throttle, speed, slip, surface, nos, wind, rain, mechaStep, siren } */
  update(s) {
    if (!this.ready || this.ctx.state !== 'running') return;
    const t = this.ctx.currentTime, set = (p, v, k = 0.06) => p.setTargetAtTime(Number.isFinite(v) ? v : 0, t, k), on = s.on ? 1 : 0, car = s.form === 'car', heli = s.form === 'jet' && s.model === 'helicopter', jet = s.form === 'jet' && !heli;
    const key = car ? (s.boat ? 'truck' : s.model) : 'gt', E = ENG[key] || ENG.gt;
    if (this.engKey !== key) { this.engKey = key; const im = new Float32Array(E.wave), w = this.ctx.createPeriodicWave(new Float32Array(im.length), im); for (const o of this.osc) o.setPeriodicWave(w); }
    const rpm = s.boat ? 900 + s.throttle * 3200 : s.rpm, f = (rpm * E.k / 60) * (E.cyl / 2) / 2; // wave is written on half orders
    this.osc.forEach((o, i) => set(o.frequency, Math.max(14, f * (i ? 1.004 : 1)), 0.03));
    set(this.engLP.frequency, E.lp + (0.35 + s.throttle) * f * 5, 0.05); set(this.eng.gain, on * (car ? E.g * (0.16 + 0.26 * s.throttle + 0.1 * rpm / 7600) : 0), 0.05);
    set(this.intake.g, on * (car ? 0.05 * s.throttle * rpm / 5000 : 0)); set(this.intake.f, 300 + rpm * 0.18);
    const sl = car && !s.boat ? Math.min(1, s.slip) : 0; set(this.tyre.g, on * sl * 0.32 * (s.surface === 'soft' ? 0.15 : 1), 0.04); set(this.tyre.f, 850 + 500 * sl + Math.min(300, s.speed * 6));
    set(this.gravel.g, on * (s.surface === 'soft' && car ? Math.min(0.5, s.speed * 0.012) : car ? Math.min(0.1, s.speed * 0.0016) : 0)); set(this.gravel.f, s.surface === 'soft' ? 520 : 240 + s.speed * 6);
    set(this.wind.g, on * Math.min(0.34, (s.speed * s.speed) * 0.00005 + s.wind * 0.006), 0.15); set(this.wind.f, 260 + Math.min(1500, s.speed * 9 + s.wind * 10)); set(this.rain.g, on * s.rain * 0.13, 0.4); set(this.nos.g, on * (s.nos && car ? 0.16 : 0), 0.04);
    if (heli) { const chop = 0.5 + 0.5 * Math.sign(Math.sin(t * Math.PI * 2 * 9)); set(this.jet.g, on * (0.12 + 0.34 * s.throttle) * (0.35 + 0.65 * chop), 0.012); set(this.jet.f, 340); } else { set(this.jet.g, on * (jet ? 0.12 + 0.4 * s.throttle + (s.nos ? 0.25 : 0) : 0), 0.1); set(this.jet.f, 420 + 1900 * s.throttle); }
    set(this.whineG.gain, on * (jet || heli ? 0.02 + 0.02 * s.throttle : s.form === 'mecha' ? Math.min(0.03, s.speed * 0.004) : car && key === 'supercar' ? 0.012 * s.throttle : 0)); set(this.whine.frequency, jet || heli ? 900 + 2300 * s.throttle : s.form === 'mecha' ? 160 + s.speed * 30 : 1200 + rpm * 0.7);
    set(this.sirenG.gain, on * s.siren * 0.07, 0.1); this.sirenO.frequency.setValueAtTime(680 + 420 * Math.abs(((t * 0.55) % 1) * 2 - 1), t);
  }

  _n(dur, type, f0, f1, g, q = 1, at = 0) { const c = this.ctx, t = c.currentTime + at, s = c.createBufferSource(); s.buffer = this.noise; s.loop = true; const fl = c.createBiquadFilter(); fl.type = type; fl.Q.value = q; fl.frequency.setValueAtTime(f0, t); fl.frequency.exponentialRampToValueAtTime(Math.max(30, f1), t + dur); const a = c.createGain(); a.gain.setValueAtTime(g, t); a.gain.exponentialRampToValueAtTime(0.001, t + dur); s.connect(fl); fl.connect(a); a.connect(this.master); s.start(t, Math.random()); s.stop(t + dur + 0.02); }
  _t(dur, type, f0, f1, g, at = 0) { const c = this.ctx, t = c.currentTime + at, o = c.createOscillator(); o.type = type; o.frequency.setValueAtTime(f0, t); o.frequency.exponentialRampToValueAtTime(Math.max(20, f1), t + dur); const a = c.createGain(); a.gain.setValueAtTime(0.0001, t); a.gain.exponentialRampToValueAtTime(g, t + 0.008); a.gain.exponentialRampToValueAtTime(0.001, t + dur); o.connect(a); a.connect(this.master); o.start(t); o.stop(t + dur + 0.02); }

  fx(name, { gain: g = 1, k = 1 } = {}) {
    if (!this.ready || this.ctx.state !== 'running' || this.muted) return;
    const now = this.ctx.currentTime; if (now - (this.last[name] ?? -9) < 0.045) return; this.last[name] = now;
    const R = () => 0.85 + Math.random() * 0.3;
    switch (name) {
      case 'crash': this._n(0.35 + 0.25 * k, 'lowpass', 2600 * R(), 160, 0.7 * g * k, 0.8); this._t(0.22, 'square', 190 * R(), 45, 0.28 * g * k); for (let i = 0; i < 3 + k * 5; i++) this._t(0.12 + Math.random() * 0.3, 'triangle', 700 + Math.random() * 3400, 400, 0.05 * g * k, 0.03 + Math.random() * 0.45); break;
      case 'crunch': this._n(0.22, 'bandpass', 900 * R(), 260, 0.75 * g, 1.6); this._t(0.2, 'sawtooth', 130 * R(), 60, 0.16 * g); break;
      case 'shred': this._n(0.24, 'bandpass', 2100 * R(), 700, 0.6 * g, 2.5); this._t(0.2, 'sawtooth', 75 * R(), 48, 0.3 * g); break;
      case 'explode': this._n(1.3, 'lowpass', 1500, 45, 1 * g, 0.6); this._t(0.8, 'sine', 110, 26, 0.7 * g); break;
      case 'hydraulic': this._n(1.2, 'bandpass', 500, 1500, 0.16 * g, 3); this._t(1.2, 'sawtooth', 62, 88, 0.12 * g); break;
      case 'rail': this._t(1.7, 'sawtooth', 60, 950, 0.2 * g); this._n(1.6, 'bandpass', 400, 4200, 0.25 * g, 1.5); break;
      case 'magnet': this._t(0.9, 'square', 58, 62, 0.14 * g); this._t(0.2, 'square', 240, 120, 0.2 * g, 0.55); break;
      case 'sizzle': this._n(0.5, 'highpass', 3800, 2200, 0.26 * g, 0.6); break;
      case 'pop': this._t(0.13, 'square', 260 * R(), 70, 0.16 * g); this._n(0.09, 'bandpass', 1600, 500, 0.3 * g, 1); break;
      case 'laser': this._t(0.16, 'sawtooth', 1500 * R(), 180, 0.1 * g); break;
      case 'zap': this._t(0.3, 'square', 380, 90, 0.13 * g); this._n(0.25, 'highpass', 3000, 1500, 0.16 * g); break;
      case 'coin': this._t(0.1, 'square', 988, 988, 0.05 * g); this._t(0.28, 'square', 1319, 1319, 0.05 * g, 0.08); break;
      case 'beep': this._t(0.14, 'square', 620 * k, 620 * k, 0.07 * g); break;
      case 'click': this._t(0.05, 'triangle', 900, 600, 0.08 * g); break;
      case 'win': [523, 659, 784, 1047].forEach((f, i) => this._t(0.35, 'triangle', f, f, 0.14 * g, i * 0.12)); break;
      case 'lose': [392, 330, 262].forEach((f, i) => this._t(0.4, 'triangle', f, f * 0.97, 0.13 * g, i * 0.18)); break;
      case 'level': [659, 784, 988, 1319, 1568].forEach((f, i) => this._t(0.3, 'triangle', f, f, 0.12 * g, i * 0.08)); break;
      case 'thud': this._t(0.24, 'sine', 95 * R(), 34, 0.65 * g); this._n(0.12, 'lowpass', 600, 140, 0.3 * g); break;
      case 'kick': this._t(0.2, 'sine', 210, 65, 0.5 * g); this._n(0.05, 'bandpass', 1400, 700, 0.25 * g); break;
      case 'thunder': this._n(3.2, 'lowpass', 420, 40, 0.9 * g, 0.5, 0.1 + Math.random() * 0.6); this._n(0.3, 'highpass', 2500, 800, 0.3 * g, 0.4, 0.05); break;
      case 'splash': this._n(0.6, 'bandpass', 1300, 420, 0.4 * g, 0.7); break;
      case 'rope': this._n(0.22, 'bandpass', 2600, 700, 0.25 * g, 4); this._t(0.12, 'triangle', 500, 900, 0.1 * g); break;
      case 'whoosh': this._n(0.35, 'bandpass', 500, 1900, 0.35 * g, 1.2); break;
      case 'horn': this.horn('classic', g); break;
      case 'shutter': this._n(0.05, 'highpass', 3000, 2000, 0.3 * g); this._n(0.06, 'highpass', 2200, 1500, 0.25 * g, 1, 0.09); break;
      default: this._t(0.1, 'triangle', 500, 400, 0.08 * g);
    }
  }
  horn(id = 'classic', g = 1) { if (!this.ready || this.muted) return; for (const [f, at, f2] of HORNS[id] || HORNS.classic) { this._t(id === 'melody' ? 0.17 : 0.55, 'sawtooth', f, f2 || f, 0.09 * g, at); this._t(id === 'melody' ? 0.17 : 0.55, 'square', f * 1.003, f2 || f, 0.04 * g, at); } }
}
