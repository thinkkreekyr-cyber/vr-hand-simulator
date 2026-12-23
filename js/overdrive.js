import * as THREE from 'three';
import { DISTRICT_SPAWNS } from './testFacility.js';
import { WORLD } from './worldPhysics.js';
import { GameAudio } from './audio.js';
import { Dents } from './dents.js';
import { CrushYard, YARD } from './crushYard.js';
import { Combo, Progress, store } from './scoring.js';
import { TyreFx } from './tyreFx.js';
import { Weather } from './weather.js';
import { Police } from './police.js';
import { Racing } from './racing.js';
import { Grapple } from './grapple.js';
import { GoalRush } from './goalRush.js';
import { Drones } from './drones.js';
import { BigMap, Bolts } from './bigMap.js';
import { Garage } from './garage.js';
import { Replay, Photo } from './replay.js';
import { Quality } from './quality.js';
import { Net } from './net.js';
import { buildUi } from './overdriveUi.js';

/** Runs every "Overdrive" system next to the driving world: created on the first driven frame, updated once per frame. */
export class Overdrive {
  constructor(d) {
    this.d = d; this.trauma = 0; this.opt = { police: true, shake: true, flash: true, ...store.get('opt', {}) }; this.reduceFlash = !this.opt.flash; this.clock = 0; this.lastHit = -9; this.shotSeen = 0;
    const make = (n, f) => { try { this[n] = f(); } catch (e) { console.warn('overdrive', n, e); } };
    make('audio', () => new GameAudio()); make('progress', () => new Progress(this)); make('dents', () => new Dents(d)); make('crush', () => new CrushYard(this)); make('combo', () => new Combo(this)); make('tyres', () => new TyreFx(this)); make('weather', () => new Weather(this)); make('police', () => new Police(this)); make('racing', () => new Racing(this)); make('goal', () => new GoalRush(this)); make('drones', () => new Drones(this)); make('grapple', () => new Grapple(this)); make('bolts', () => new Bolts(this)); make('map', () => new BigMap(this)); make('garage', () => new Garage(this)); make('replay', () => new Replay(this)); make('photo', () => new Photo(this)); make('quality', () => new Quality(this)); make('net', () => new Net(this));
    this.police.enabled = this.opt.police;
    if (this.crush.ok) DISTRICT_SPAWNS.crushyard = this.crush.spawn(); if (this.goal.ok) DISTRICT_SPAWNS.goalrush = this.goal.spawn();
    this._bits(); this._wrap(); this._keys(); make('ui', () => buildUi(this)); this.quality.init(window.__simApp?.envManager);
  }

  // ---------------------------------------------------------------- shared services
  toast(t, c) { this.d.onToast?.(t, c); }
  pay(n) { n = Math.round(n); if (!n) return; const l = this.d.life; if (l) { l._pay(Math.max(n, -l.cash)); } }
  xp(n) { this.progress.xp(n); } stat(k, n = 1, max = 0) { this.progress.stat(k, n, max); }
  shake(a) { if (this.opt.shake) this.trauma = Math.min(1.4, this.trauma + a); }
  setOpt(k, v) { this.opt[k] = v; store.set('opt', this.opt); this.reduceFlash = !this.opt.flash; this.police.enabled = this.opt.police; if (!this.opt.police) this.police._end(true); }
  get busy() { return this.replay.on || this.photo.on; }
  busyMode() { return !!(this.racing.mode || this.goal.active || this.drones.on || this.crush.inside()); }
  others() { const o = []; for (const n of this.d.life?.npcs || []) if (!(n.knocked > 0)) o.push(n.pos); for (const c of this.racing.cars) o.push(c.pos); for (const c of this.police.cars) o.push(c.pos); for (const q of this.net.list()) o.push(q.pos); return o; }
  movers() { const o = []; for (const n of this.d.life?.npcs || []) o.push(n.mesh); for (const c of [...this.racing.cars, ...this.police.cars, ...this.crush.bots || [], ...this.goal.bots || []]) o.push(c.mesh); for (const q of this.net.list()) o.push(q.g); for (const q of this.drones.list) o.push(q.m); if (this.goal.ok) o.push(this.goal.mesh); return o; }
  warp(id) { const wasRace = this.racing.mode; if (wasRace) this.racing.stop(); if (this.d.form !== 'car' && id !== 'moon') this.d.setForm('car'); const l = this.d.warpToDistrict(id); this.toast(`ARRIVED · ${String(l).toUpperCase()}`, '#38bdf8'); }
  startRace(laps = 2, remote = false) { if (this.net.inRoom() && !remote) { if (!this.net.isHost) return this.toast('ONLY THE HOST CAN START A RACE', '#94a3b8'); this.net.event('race', laps); } this.drones.stop(true); this.police._end(true); this.racing.start('gp', laps); }
  draw() { this.quality.draw(this.d.scene, this.d.camera); }

  _bits() { const g = new THREE.BoxGeometry(0.22, 0.22, 0.22); this.bm = new THREE.InstancedMesh(g, new THREE.MeshBasicMaterial({ color: '#fff' }), 160); this.bm.frustumCulled = false; this.bm.setColorAt(0, new THREE.Color('#fff')); this.bits = Array.from({ length: 160 }, () => ({ t: 0, p: new THREE.Vector3(), v: new THREE.Vector3() })); this.bi = 0; this.o = new THREE.Object3D(); this.d.scene.add(this.bm); this._bitsStep(0); }
  burst(p, color, n = 16) { const c = new THREE.Color(color); for (let i = 0; i < n; i++) { const k = this.bi = (this.bi + 1) % 160, b = this.bits[k]; b.t = 0.7 + Math.random() * 0.7; b.p.copy(p); b.v.set(Math.random() - 0.5, Math.random() * 0.8 - 0.1, Math.random() - 0.5).multiplyScalar(24); this.bm.setColorAt(k, c); } this.bm.instanceColor.needsUpdate = true; this.live = true; }
  _bitsStep(dt) { let any = false; this.bits.forEach((b, i) => { if (b.t > 0) { any = true; b.t -= dt; b.v.y -= WORLD.g * dt; b.p.addScaledVector(b.v, dt); this.o.rotation.set(b.t * 9, b.t * 7, 0); } this.o.position.copy(b.p); this.o.scale.setScalar(Math.max(0.0001, Math.min(1, b.t * 2))); this.o.updateMatrix(); this.bm.setMatrixAt(i, this.o.matrix); }); this.bm.instanceMatrix.needsUpdate = true; this.live = any; }

  /** Dents belong to the body that got them: hand the original shape back before that body changes. */
  _wrap() { const d = this.d; for (const n of ['setCarModel', 'setJetModel', 'setForm', 'cycleBoatVariant', 'toggleBoatMode', 'resetCar', 'warpToDistrict']) { const f = d[n].bind(d); d[n] = (...a) => { this.dents.clearNow(); if (n === 'warpToDistrict' || n === 'resetCar') { this.grapple.release(); this.crush.reset?.(); if (this.goal.active) this.goal.stop(); } return f(...a); }; } const r = d.triggerReassembly.bind(d); d.triggerReassembly = () => { const n = r(); if (this.dents.damaged) { this.dents.repair(); this.toast('BODYWORK REPAIRED', '#38bdf8'); } if (!(this.crush.down > 0)) this.crush.reset?.(); return n; }; }

  _keys() {
    const app = () => window.__simApp, live = () => app()?.envManager?.activeEnvId === 'driving' && document.getElementById('env-menu-overlay')?.classList.contains('hidden') !== false;
    window.addEventListener('keydown', (e) => {
      const el = e.target; if (el && (el.tagName === 'TEXTAREA' || (el.tagName === 'INPUT' && !['range', 'checkbox', 'color', 'button'].includes(el.type)))) return; if (!live()) return; const c = e.code, eat = () => { e.preventDefault(); e.stopImmediatePropagation(); };
      if (this.busy) { if (!e.repeat) { if (c === 'Escape' || (c === 'KeyO' && this.replay.on) || (c === 'KeyP' && this.photo.on)) { this.replay.close(); this.photo.close(); } else if (c === 'Space') { this.photo.on ? this.photo.shoot() : this.replay._b('play').click(); } } return eat(); }
      if (this.map.open && c === 'Escape') { this.map.toggle(false); return eat(); } if (e.repeat || e.metaKey || e.ctrlKey) return;
      if (c === 'KeyN') this.map.toggle(); else if (c === 'KeyI') this.ui.toggle('play'); else if (c === 'KeyO') this.replay.open(); else if (c === 'KeyP') this.photo.open(); else if (c === 'KeyY') this.grapple.press(); else if (c === 'Digit0') this.slow(); else if (c === 'KeyB' && this.d.form !== 'jet') this.horn(); else if (/^Digit[1-6]$/.test(c) && this.net.inRoom()) this.net.say(+c[5] - 1); else return;
      e.preventDefault();
    }, true);
    window.addEventListener('beforeunload', () => { this.progress.save(); this.net.leave(true); });
  }
  horn() { this.audio?.horn(this.garage.horn); this.net.event('horn', ['classic', 'deep', 'train', 'melody', 'alien', 'goose'].indexOf(this.garage.horn)); }
  slow() { if (this.net.inRoom()) return this.toast('SLOW MOTION IS OFF IN ROOMS', '#94a3b8'); WORLD.time = WORLD.time < 1 ? 1 : 0.3; this.toast(WORLD.time < 1 ? 'SLOW MOTION' : 'NORMAL SPEED', '#a78bfa'); this.ui?.sync?.(); }

  // ---------------------------------------------------------------- hooks from the driving loop
  onCrash(ev) {
    const dv = ev.dv, inYard = this.crush.inside(); this.dents.impact(dv, ev.impactNormal, null, this.d.physics.upg.armor); this.lastHit = this.clock; this.audio?.fx('crash', { k: Math.min(1, dv / 22), gain: Math.min(1, 0.25 + dv / 20) }); this.shake(Math.min(0.9, dv / 26));
    if (inYard) this.crush.crash(dv); else { if (dv > 9) this.combo.drop('CRASH'); } if (this.net.derby && this.crush.down > 0) this.net.derbyOut();
  }
  /** Before physics: returns true when replay or photo mode owns the frame. */
  takeover(dt) { if (this.replay.on) { this.replay.step(dt); return true; } if (this.photo.on) { this.photo.step(); return true; } return false; }

  update(dt, inp) {
    this.clock += dt; const d = this.d, ph = d.physics; if (this.net.inRoom()) { WORLD.time = 1; if (WORLD.g !== 9.81) WORLD.g = 9.81; }
    const run = (n, ...a) => { try { this[n]?.update?.(...a); } catch (e) { if (!(this._bad ||= {})[n]) { this._bad[n] = 1; console.warn('overdrive', n, e); } } };
    run('garage', dt); run('weather', dt); run('crush', dt); if (this.net.derby && this.crush.down > 0) this.net.derbyOut(); run('goal', dt); run('racing', dt); run('police', dt); run('drones', dt); run('grapple', dt, d.keys?.has('KeyY') || d.mob?.reel); run('net', dt); run('tyres', dt); run('combo', dt); run('bolts', dt); run('map', dt);
    if (this.live) this._bitsStep(dt);
    // traffic crimes
    for (const n of d.life?.npcs || []) { const k = n.knocked > 0; if (k && !n._was && n.pos.distanceToSquared(ph.position) < 60) { this.police.crime(n.r.banked ? 0.1 : 0.36); this.combo.add('TRAFFIC HIT', 120); this.audio?.fx('crash', { k: 0.4, gain: 0.5 }); } n._was = k; }
    // metal springs back once the parts are home (inside the crush yard the damage stays until you repair or total it)
    if (this.dents.damaged && !this.dents.healing && this.clock - this.lastHit > 3 && !d.partsSystem.getDetachedCount() && !(this.crush.inside() && this.crush.damage > 0)) this.dents.repair(); this.dents.update(dt);
    if (WORLD.vortex && d.form === 'car') { const v = WORLD.vortex, r = Math.hypot(ph.position.x - v.x, ph.position.z - v.z); if (r < 90) this.shake(dt * 1.2 * (1 - r / 90)); }
    this._sound(dt, inp); this.replay.record(dt);
    if ((this.saveT = (this.saveT || 0) + dt) > 5) { this.saveT = 0; this.progress.save(); } this.ui?.tick?.(dt);
  }
  _sound(dt, inp) {
    const d = this.d, ph = d.physics, a = this.audio; if (!a) return; const shots = d.weapons.telemetry.shotsFired || 0; if (shots !== this.shotSeen) { this.shotSeen = shots; a.fx('laser'); } if (d.form === 'mecha') { const s = Math.sign(d.mecha.ikPose?.leftArmSwing || 0); if (s && s !== this._st && ph.speedMps > 1.2 && !d.mecha.hoverActive) { a.fx('thud', { gain: 0.45 }); this.shake(0.05); } this._st = s; } if (ph.nosActive && !this._n) a.fx('whoosh'); this._n = ph.nosActive;
    a.update({ on: true, form: d.form, model: d.form === 'jet' ? d.jetModel : d.carModel || 'gt', boat: d.boatMode, rpm: ph.engineRpm, throttle: d.form === 'jet' ? Math.min(1, d.flight.throttle) : Math.max(inp.throttle || 0, d.autoCruise ? 0.3 : 0), speed: ph.speedMps ?? ph.velocity.length(), slip: Math.max(0, (this.tyres.slip || 0) - 0.12), surface: ph.airborneCount === 4 ? 'air' : ph.currentMuSurface < 0.7 && !WORLD.wet ? 'soft' : 'road', nos: ph.nosActive || d.flight.afterburner, wind: Math.hypot(WORLD.wind.x, WORLD.wind.z) + (WORLD.vortex ? 40 * Math.max(0, 1 - Math.hypot(ph.position.x - WORLD.vortex.x, ph.position.z - WORLD.vortex.z) / 260) : 0), rain: this.weather?.k.rain || 0, siren: this.police.siren || 0 });
  }
  silence() { this.audio?.update({ on: false, form: 'car', model: 'gt', rpm: 900, throttle: 0, speed: 0, slip: 0, wind: 0, rain: 0, siren: 0 }); }
  /** After the camera is placed: trauma-based shake (offset grows with the square, fades in ~0.6 s). */
  cameraFx(dt) {
    const y = this.crush, want = y.ok && y.feed != null && this.d.getViewMode() === 'chase' ? 1 : 0; this.hop = (this.hop || 0) + (want - (this.hop || 0)) * Math.min(1, dt * 5);
    if (this.hop > 0.02 && y.ok) { const c = this.d.camera, sx = y.x + YARD.shred[0], sz = y.z + YARD.shred[1]; c.position.lerp(this._hc ||= new THREE.Vector3(sx + 3, 15.5, sz + 15), this.hop); this._hl ||= new THREE.Vector3(sx, 2.5, sz); if (this.hop > 0.3) { const q = c.quaternion.clone(); c.lookAt(this._hl); c.quaternion.slerpQuaternions(q, c.quaternion.clone(), this.hop); } } // look into the shredder from its rim
    if (this.trauma <= 0.001) return; const s = this.trauma * this.trauma * 0.35, t = performance.now() * 0.03, c = this.d.camera; if (this.d.getViewMode() === 'chase') { c.position.x += Math.sin(t * 1.7) * s; c.position.y += Math.sin(t * 2.3 + 1) * s; c.position.z += Math.cos(t * 1.9) * s; } this.trauma = Math.max(0, this.trauma - dt * 1.7); }
}
