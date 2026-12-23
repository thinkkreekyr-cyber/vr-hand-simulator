import * as THREE from 'three';
import { spawnModel, spawnMecha } from './bakedModels.js';
import { makeLiveryPaint } from './vehicleGlb.js';
import { collideSphere } from './rigid.js';

/**
 * Multiplayer. Browsers talk to each other directly (WebRTC through PeerJS); the PeerJS service is only used to
 * introduce them. One player's browser is the hub of the room; if they leave, the next player takes over.
 *  - Everyone simulates their own vehicle and sends position, speed and look 15 times a second.
 *  - Others are drawn ~110 ms in the past, interpolated between two real positions, so movement stays smooth.
 *  - No chat box and no typed names: names are picked from word lists and messages are fixed phrases.
 */
export const ADJ = ['Turbo', 'Rusty', 'Electric', 'Midnight', 'Golden', 'Sneaky', 'Thunder', 'Cosmic', 'Wobbly', 'Mighty', 'Silent', 'Neon', 'Dusty', 'Flying', 'Iron', 'Lucky'];
export const NOUN = ['Otter', 'Falcon', 'Badger', 'Comet', 'Walrus', 'Piston', 'Gecko', 'Moose', 'Rocket', 'Panda', 'Cactus', 'Shark', 'Waffle', 'Raven', 'Yeti', 'Bolt'];
export const PHRASES = ['Race me!', 'Crush yard?', 'Nice one!', 'Follow me', 'Good game', 'Too slow!'];
const PRE = 'vrhs3-', PUB = 8, MAXP = 8, HZ = 15, DELAY = 110, VER = 3;
const FORMS = ['car', 'jet', 'mecha', 'boat'], CARS = ['gt', 'truck', 'supercar', 'semi'], JETS = ['fighter', 'delta', 'airliner', 'helicopter'], BOATS = ['fire', 'speed', 'yacht'], LOOK = { gt: '', truck: 'hauler', semi: 'titan', supercar: 'blade' };
const MASS = { gt: 1500, truck: 4760, supercar: 1315, semi: 8600 };
const SCRIPT = 'https://unpkg.com/peerjs@1.5.4/dist/peerjs.min.js', SRI = 'sha384-nlUQ8ZqCbvStErob+biJNzSgltf6urV3VGqhfIfzhmg9RXmpeRm76ELw0pYnKlTR';
const num = (v, a, b, d = 0) => (typeof v === 'number' && Number.isFinite(v) ? Math.min(b, Math.max(a, v)) : d);
const int = (v, n) => Math.floor(num(v, 0, n - 1));
const code = () => Array.from({ length: 5 }, () => 'ABCDEFGHJKMNPQRSTUVWXYZ23456789'[(Math.random() * 31) | 0]).join('');
const nameOf = (n) => `${ADJ[n[0]]} ${NOUN[n[1]]} ${n[2]}`;

let lib;
const loadPeer = () => lib ||= new Promise((res, rej) => { if (window.Peer) return res(); const s = document.createElement('script'); s.src = SCRIPT; s.integrity = SRI; s.crossOrigin = 'anonymous'; s.onload = res; s.onerror = () => { lib = null; rej(new Error('load')); }; document.head.appendChild(s); });

export class Net {
  constructor(od) {
    this.od = od; this.d = od.d; this.state = 'off'; this.mem = new Map(); this.conns = new Map(); this.t = 0; this.seq = 0; this.gen = 0; this.combat = false; this.shots = []; this.score = {}; this.onChange = () => {};
    let n = null; try { n = JSON.parse(localStorage.getItem('vrhs_name')); } catch (e) { /* ignore */ } this.me = Array.isArray(n) && n.length === 3 ? [int(n[0], 16), int(n[1], 16), int(n[2], 100)] : this.newName();
    this.boltG = new THREE.BoxGeometry(0.14, 0.14, 3); this.boltM = new THREE.MeshBasicMaterial({ color: '#f472b6' });
  }
  newName() { this.me = [(Math.random() * 16) | 0, (Math.random() * 16) | 0, 1 + ((Math.random() * 98) | 0)]; try { localStorage.setItem('vrhs_name', JSON.stringify(this.me)); } catch (e) { /* ignore */ } return this.me; }
  get name() { return nameOf(this.me); }
  inRoom() { return this.state === 'room'; }
  slot() { return this.mySlot || 0; }
  _opts() { return { debug: 0, ...(window.__peerOpts || {}) }; }
  _pid(tag, gen = 0) { return `${PRE}${tag}${gen ? `-g${gen}` : ''}`; }
  _say(s) { this.msg = s; this.onChange(); }

  // ---------------------------------------------------------------- joining
  async _peer(id) { await loadPeer(); return new Promise((res, rej) => { const p = id ? new window.Peer(id, this._opts()) : new window.Peer(this._opts()); const to = setTimeout(() => { p.destroy(); rej(new Error('timeout')); }, 12000); p.on('open', () => { clearTimeout(to); res(p); }); p.on('error', (e) => { if (!p.open) { clearTimeout(to); p.destroy(); rej(e); } else this._peerErr?.(e); }); }); }
  async host(isPublic = false) {
    this.leave(true); this.state = 'connecting'; this._say('Opening a room…');
    try {
      if (isPublic) { for (let i = 1; i <= PUB && !this.peer; i++) { try { this.peer = await this._peer(this._pid(`pub${i}`)); this.tag = `pub${i}`; } catch (e) { if (e.type !== 'unavailable-id') throw e; } } if (!this.peer) { this.state = 'off'; return this._say('All public lobbies are taken. Join one, or open a private room.'); } }
      else { this.tag = code(); this.peer = await this._peer(this._pid(this.tag)); }
    } catch (e) { this.state = 'off'; return this._say(this._why(e)); }
    this.gen = 0; this._beHost(isPublic); this._say(''); this.od.toast(isPublic ? 'PUBLIC LOBBY OPEN' : `ROOM ${this.tag} OPEN · SHARE THE CODE`, '#4ade80'); this.od.stat('room');
  }
  _why(e) { return e?.message === 'load' ? 'Could not load the multiplayer library. Check your internet connection.' : e?.message === 'timeout' || e?.type === 'network' || e?.type === 'server-error' ? 'The connection service did not answer. Try again in a moment.' : e?.type === 'browser-incompatible' ? 'This browser does not support multiplayer.' : 'Could not connect.'; }
  /** Runs on a timer, not on frames, so a player whose tab is in the background stays in the room. */
  _beat() { clearInterval(this.hbT); this.heard = performance.now(); let miss = 0; this.hbT = setInterval(() => { if (this.state !== 'room') return; if (this.isHost) for (const c of this.conns.values()) { if (c.open) c.send({ t: 'hb' }); } else { if (this.hub?.open) this.hub.send({ t: 'hb' }); if (performance.now() - this.heard > 6500) { if (++miss > 1) { miss = 0; this._migrate(); } } else miss = 0; } }, 2000); }
  _beHost(pub) { this._beat(); this.isHost = true; this.pub = pub; this.id = this.peer.id; this.mySlot ??= 0; this.state = 'room'; this.peer.on('connection', (c) => this._incoming(c)); this.peer.on('disconnected', () => { try { this.peer?.reconnect(); } catch (e) { /* closed */ } }); this.onChange(); }
  _incoming(c) {
    let ok = false; const kill = setTimeout(() => { if (!ok) c.close(); }, 9000); let bucket = 60, last = performance.now();
    c.on('data', (m) => {
      const now = performance.now(); bucket = Math.min(90, bucket + (now - last) * 0.05); last = now; if (--bucket < 0 || !m || typeof m !== 'object') return; // flood guard
      if (m.t === 'probe') { c.send({ t: 'info', n: this.mem.size + 1, max: MAXP, v: VER }); return; }
      if (!ok) { if (m.t !== 'hello') return; if (m.v !== VER) { c.send({ t: 'no', w: 'ver' }); return; } if (this.mem.size + 1 >= MAXP) { c.send({ t: 'no', w: 'full' }); return; } ok = true; clearTimeout(kill); const used = new Set([this.mySlot, ...[...this.mem.values()].map((q) => q.slot)]); let slot = Number.isInteger(m.slot) && m.slot >= 0 && m.slot < MAXP && !used.has(m.slot) ? m.slot : 0; while (used.has(slot)) slot++; const n = this._name(m.n); this._add(c.peer, n, slot); this.conns.set(c.peer, c); c.send({ t: 'welcome', slot, gen: this.gen, combat: this.combat, mem: [[this.id, this.me, this.mySlot], ...[...this.mem].filter(([k]) => k !== c.peer).map(([k, q]) => [k, q.n, q.slot])] }); this._cast({ t: 'join', id: c.peer, n, slot }, c.peer); return; }
      if (m.t === 'hb') { const q = this.mem.get(c.peer); if (q) q.seen = now; return; }
      if (m.t === 's' || m.t === 'e') { m.id = c.peer; this._recv(m); this._cast(m, c.peer); }
    });
    const bye = () => { clearTimeout(kill); if (this.conns.get(c.peer) === c) { this.conns.delete(c.peer); this._drop(c.peer); this._cast({ t: 'leave', id: c.peer }); } }; c.on('close', bye); c.on('error', bye); c.on('iceStateChanged', (s) => { if (s === 'failed' || s === 'closed') bye(); });
  }
  _name(n) { return Array.isArray(n) ? [int(n[0], 16), int(n[1], 16), int(n[2], 100)] : [0, 0, 1]; }

  async join(tag) {
    tag = String(tag || '').toUpperCase().replace(/[^A-Z0-9]/g, ''); if (/^PUB\d$/.test(tag)) tag = tag.toLowerCase(); else if (tag.length !== 5) return this._say('Room codes have 5 letters or numbers.');
    this.leave(true); this.state = 'connecting'; this._say('Joining…'); this.tag = tag;
    try { this.peer = await this._peer(); } catch (e) { this.state = 'off'; return this._say(this._why(e)); }
    for (let g = 0; g < 4; g++) { const r = await this._dial(this._pid(tag, g)); if (r === true) { this.gen = g; this.pub = tag.startsWith('pub'); this.od.toast(`JOINED ${this.pub ? 'PUBLIC LOBBY' : `ROOM ${tag}`}`, '#4ade80'); this.od.stat('room'); return this._say(''); } if (r === 'full' || r === 'ver') { this.leave(true); return this._say(r === 'full' ? 'That room is full.' : 'That room runs a different version. Everyone should reload the page.'); } }
    this.leave(true); this._say('No room found with that code.');
  }
  _dial(pid, slot) {
    return new Promise((res) => {
      let done = false; const end = (v) => { if (done) return; done = true; clearTimeout(to); this._peerErr = null; if (v !== true) { try { c.close(); } catch (e) { /* ignore */ } } res(v); }; const c = this.peer.connect(pid, { reliable: true, serialization: 'json' }), to = setTimeout(() => end(false), 7000); this._peerErr = (e) => { if (e.type === 'peer-unavailable') end(false); };
      c.on('open', () => c.send({ t: 'hello', v: VER, n: this.me, slot }));
      c.on('data', (m) => { if (!m || typeof m !== 'object') return; if (m.t === 'no') return end(m.w === 'ver' ? 'ver' : 'full'); if (m.t === 'welcome') { this.hub = c; this.isHost = false; this.id = this.peer.id; this.mySlot = int(m.slot, MAXP); this.combat = !!m.combat; for (const q of (Array.isArray(m.mem) ? m.mem : []).slice(0, MAXP)) if (Array.isArray(q) && typeof q[0] === 'string') this._add(q[0], this._name(q[1]), int(q[2], MAXP), q === m.mem[0]); this.state = 'room'; this._beat(); this.onChange(); return end(true); }
        if (this.hub !== c) return; this.heard = performance.now(); if (m.t === 's' || m.t === 'e') this._recv(m); else if (m.t === 'join' && typeof m.id === 'string') this._add(m.id, this._name(m.n), int(m.slot, MAXP)); else if (m.t === 'leave') this._drop(m.id); else if (m.t === 'kick') { this.leave(); this._say('The host removed you from the room.'); } });
      const lost = () => { if (!done) return end(false); if (this.hub === c && this.state === 'room') this._migrate(); }; c.on('close', lost); c.on('iceStateChanged', (s) => { if (s === 'failed') lost(); });
    });
  }
  /** The hub left: lowest slot takes over under the next room id, everyone else reconnects to it. */
  async _migrate() {
    if (this.state !== 'room') return;
    this.hub = null; for (const [k, q] of this.mem) if (q.hub) this._drop(k); const slots = [...this.mem.values()].map((q) => q.slot), g = this.gen + 1, tag = this.tag, mine = this.mySlot, old = this.peer; this.state = 'connecting'; this._say('The host left. Moving the room…');
    if (slots.every((s) => mine < s)) { for (const k of [...this.mem.keys()]) this._drop(k, true); old.destroy(); try { this.peer = await this._peer(this._pid(tag, g)); } catch (e) { this.leave(true); return this._say('The room closed.'); } this.gen = g; this._beHost(tag.startsWith('pub')); this.od.toast('YOU ARE NOW HOSTING THE ROOM', '#4ade80'); return this._say(''); }
    for (const k of [...this.mem.keys()]) this._drop(k, true);
    for (let i = 0; i < 6; i++) { await new Promise((r) => setTimeout(r, 1200)); if (this.state !== 'connecting' || this.peer !== old) return; if (await this._dial(this._pid(tag, g), mine) === true) { this.gen = g; return this._say(''); } } this.leave(true); this._say('The room closed.');
  }
  async browse() {
    let p; try { p = await this._peer(); } catch (e) { return { err: this._why(e) }; }
    const out = await Promise.all(Array.from({ length: PUB }, (_, i) => new Promise((res) => { const tag = `pub${i + 1}`, c = p.connect(this._pid(tag), { reliable: true, serialization: 'json' }), to = setTimeout(() => res(null), 4500); c.on('open', () => c.send({ t: 'probe' })); c.on('data', (m) => { if (m?.t === 'info') { clearTimeout(to); res({ tag, n: int(m.n, 99), max: int(m.max, 99), same: m.v === VER }); } }); }))); p.destroy(); return { list: out.filter(Boolean) };
  }
  leave(quiet) { const was = this.state === 'room'; this.state = 'off'; for (const k of [...this.mem.keys()]) this._drop(k, true); const c = this.conns; this.conns = new Map(); for (const x of c.values()) { try { x.close(); } catch (e) { /* ignore */ } } try { this.hub?.close(); } catch (e) { /* ignore */ } this.hub = null; const p = this.peer; this.peer = null; if (p) setTimeout(() => { try { p.destroy(); } catch (e) { /* ignore */ } }, 60); this.isHost = false; clearInterval(this.hbT); this.mySlot = undefined; this.ballOwner = null; this.derby = null; for (const s of this.shots) this.d.scene.remove(s.m); this.shots = []; if (was && !quiet) this.od.toast('LEFT THE ROOM', '#94a3b8'); this.onChange(); }
  kick(id) { const c = this.conns.get(id); if (!this.isHost || !c) return; c.send({ t: 'kick' }); setTimeout(() => c.close(), 200); }

  // ---------------------------------------------------------------- traffic
  _cast(m, not) { if (this.isHost) { for (const [k, c] of this.conns) if (k !== not && c.open) { if (m.t === 's' && c.dataChannel?.bufferedAmount > 90000) continue; c.send(m); } } else if (this.hub?.open && !(m.t === 's' && this.hub.dataChannel?.bufferedAmount > 90000)) this.hub.send(m); }
  event(k, d = null) { if (this.inRoom()) this._cast({ t: 'e', id: this.id, k, d }); }
  _add(id, n, slot, hub = false) { if (this.mem.has(id) || id === this.id) return; this.mem.set(id, { id, n, slot, hub, name: nameOf(n), buf: [], off: null, pos: new THREE.Vector3(), vel: new THREE.Vector3(), quat: new THREE.Quaternion(), color: '#64748b', dmg: 0, total: 0, key: '' }); this.od.toast(`${nameOf(n).toUpperCase()} JOINED`, '#38bdf8'); this.onChange(); }
  _drop(id, quiet) { const q = this.mem.get(id); if (!q) return; if (q.g) { this.d.scene.remove(q.g); q.tag?.material.map?.dispose(); } this.mem.delete(id); if (this.ballOwner === id) this.ballOwner = null; if (!quiet) this.od.toast(`${q.name.toUpperCase()} LEFT`, '#94a3b8'); this.onChange(); }

  _state() {
    const d = this.d, ph = d.physics, P = ph.position, Q = ph.quaternion, V = ph.velocity, c = ph.customs, boat = d.boatMode && d.form === 'car', f = boat ? 3 : FORMS.indexOf(d.form), m = boat ? BOATS.indexOf(d.boatVariant) : d.form === 'jet' ? JETS.indexOf(d.jetModel || 'fighter') : CARS.indexOf(d.carModel || 'gt'), r = (v, k) => Math.round(v * k) / k, W = d.weapons, firing = d._fireHeld && ['leftBlaster', 'rightBlaster'].some((s) => W.slots[s].state === 'DEPLOYED') ? 1 : 0;
    const s = [Math.round(performance.now()), f, Math.max(0, m), firing | (ph.nosActive ? 2 : 0) | (this.od.crush?.down > 0 ? 4 : 0), r(P.x, 100), r(P.y, 100), r(P.z, 100), r(Q.x, 1e4), r(Q.y, 1e4), r(Q.z, 1e4), r(Q.w, 1e4), r(V.x, 50), r(V.y, 50), r(V.z, 50), parseInt((c.paintColor || '#64748b').slice(1), 16) || 0, this.od.garage?.livery || 0, parseInt((this.od.garage?.color2 || '#ffffff').slice(1), 16) || 0, Math.round(this.od.racing?.me?.total || 0), Math.round(this.od.crush?.damage || 0)];
    const G = this.od.goal; if (G?.ok && G.active && this.ballOwner === this.id) { const b = G.ball; s.push([b.pos.x, b.pos.y, b.pos.z, b.vel.x, b.vel.y, b.vel.z, b.spin.x, b.spin.y, b.spin.z].map((v) => r(v, 100)), Math.round(this.ballSeq || 0)); } return s;
  }
  _recv(m) {
    const q = this.mem.get(m.id); if (!q) return;
    if (m.t === 'e') return this._event(q, m.k, m.d);
    const a = m.d; if (!Array.isArray(a) || a.length < 19) return; const now = performance.now(), t = num(a[0], 0, 1e12), L = (i) => num(a[i], -9000, 9000), off = now - t; q.off = q.off === null || Math.abs(off - q.off) > 1500 ? off : off < q.off ? off : q.off + (off - q.off) * 0.01; if (q.buf.length && t <= q.buf[q.buf.length - 1].t) return;
    const s = { t, p: new THREE.Vector3(L(4), L(5), L(6)), q: new THREE.Quaternion(num(a[7], -1, 1), num(a[8], -1, 1), num(a[9], -1, 1), num(a[10], -1, 1, 1)).normalize(), v: new THREE.Vector3(num(a[11], -700, 700), num(a[12], -700, 700), num(a[13], -700, 700)) }; q.buf.push(s); if (q.buf.length > 12) q.buf.shift(); q.f = int(a[1], 4); q.m = int(a[2], q.f === 3 ? 3 : 4); q.fl = int(a[3], 8); const hex = (v) => `#${int(v, 0x1000000).toString(16).padStart(6, '0')}`; q.color = hex(a[14]); q.liv = int(a[15], 16); q.c2 = hex(a[16]); q.total = num(a[17], -999, 1e5); q.dmg = num(a[18], 0, 100); q.seen = now;
    if (Array.isArray(a[19]) && a[19].length === 9) { const sq = num(a[20], 0, 1e9); if (sq >= (this.ballSeq || 0)) { this.ballSeq = sq; this.ballOwner = m.id; this.ballS = { at: now, b: a[19].map((v) => num(v, -9000, 9000)) }; } }
  }
  _event(q, k, d) {
    if (k === 'say') { const i = int(d, PHRASES.length); q.say = PHRASES[i]; q.sayT = 4; this._tag(q); this.od.toast(`${q.name}: ${PHRASES[i]}`, q.color); this.od.audio?.fx('click'); }
    else if (k === 'horn') this.od.audio?.horn(['classic', 'deep', 'train', 'melody', 'alien', 'goose'][int(d, 6)], Math.max(0.05, 1 - q.pos.distanceTo(this.d.physics.position) / 250));
    else if (k === 'race' && q.hub) this.od.startRace(int(d, 6) || 2, true); else if (k === 'derby' && q.hub) this.startDerby(true); else if (k === 'combat' && q.hub) { this.combat = !!d; this.od.toast(`BLASTERS ${this.combat ? 'HURT PLAYERS' : 'ARE HARMLESS'}`, '#f472b6'); this.onChange(); }
    else if (k === 'finish') this.od.toast(`${q.name.toUpperCase()} FINISHED P${int(d?.p, 9)}`, '#38bdf8');
    else if (k === 'wreck') { this.od.toast(`${q.name.toUpperCase()} IS TOTALLED`, '#f97316'); if (this.derby) { this.derby.delete(q.id); this._derbyCheck(); } }
    else if (k === 'goal' && Array.isArray(d?.s)) { const G = this.od.goal; if (G?.active) { G.score = [int(d.s[0], 99), int(d.s[1], 99)]; G._kick(); this.od.toast('GOAL!', '#38bdf8'); } }
    else if (k === 'hit' && this.combat && d && d.to === this.id) { const ph = this.d.physics, v = new THREE.Vector3(num(d.x, -1, 1), num(d.y, -1, 1), num(d.z, -1, 1)); ph.velocity.addScaledVector(v, Math.min(3, 2400 / ph.mass)); this.od.shake(0.3); this.od.audio?.fx('zap'); if (Math.random() < 0.35) this.d.partsSystem.triggerCrashDetachment(9, ph.position, ph.velocity, false, { activeForm: this.d.form }); this.od.crush?.addDamage(1.5); }
  }
  say(i) { if (!this.inRoom() || !PHRASES[i] || (this.sayC || 0) > performance.now()) return; this.sayC = performance.now() + 900; this.event('say', i); this.od.toast(`You: ${PHRASES[i]}`, '#e2e8f0'); }
  setCombat(v) { if (!this.isHost) return; this.combat = v; this.event('combat', v ? 1 : 0); this.onChange(); }

  // ---------------------------------------------------------------- things other systems ask
  list() { return this.inRoom() ? [...this.mem.values()].filter((q) => q.g) : []; }
  racers() { return this.list().map((q) => ({ name: q.name, total: q.total })); }
  aim(P, f) { if (!this.combat) return null; let b = null, bs = 0.9; for (const q of this.list()) { const e = q.pos.clone().sub(P), L = e.length(); if (L > 200) continue; e.addScaledVector(q.vel, L / 215).normalize(); const s = e.dot(f); if (s > bs) { bs = s; b = e; } } return b; }
  takeBall() { if (!this.inRoom()) return; if (this.ballOwner !== this.id) { this.ballOwner = this.id; this.ballSeq = (this.ballSeq || 0) + 1; } }
  ballFresh() { return !!this.ballS && performance.now() - this.ballS.at < 700; }
  ballLerp(b, dt) { const s = this.ballS, a = Math.min(0.25, (performance.now() - s.at) / 1000), k = Math.min(1, dt * 12); b.vel.set(s.b[3], s.b[4], s.b[5]); b.spin.set(s.b[6], s.b[7], s.b[8]); b.pos.lerp(new THREE.Vector3(s.b[0] + s.b[3] * a, Math.max(2.4, s.b[1] + s.b[4] * a), s.b[2] + s.b[5] * a), k); }
  startDerby(remote) { const Y = this.od.crush; if (!Y?.ok) return; if (!remote) { if (!this.isHost) return; this.event('derby'); } this.derby = new Set([this.id, ...this.mem.keys()]); const a = this.slot() / MAXP * 6.283, x = Y.x - 36 + Math.cos(a) * 25, z = Y.z - 72 + Math.sin(a) * 25; this.d.setForm('car'); this.d.partsSystem.resetAllAttached(); this.od.dents.clearNow(); if (this.od.racing.mode) this.od.racing.stop(); if (this.od.goal.active) this.od.goal.stop(); Y.reset(); this.d.physics.reset(x, z, Math.atan2(Math.cos(a), Math.sin(a))); this.od.toast('ROOM DERBY · LAST ONE STANDING', '#84cc16'); this.od.audio?.fx('horn'); }
  derbyOut() { if (this.derby?.delete(this.id)) this._derbyCheck(); }
  _derbyCheck() { if (this.derby && this.derby.size <= 1) { const me = this.derby.has(this.id), w = me ? 'YOU' : this.mem.get([...this.derby][0])?.name; this.derby = null; if (w) this.od.toast(`${w.toUpperCase()} WON THE DERBY`, '#facc15'); if (me) { this.od.pay(1500); this.od.stat('derby'); this.od.audio?.fx('win'); } } }

  // ---------------------------------------------------------------- drawing the others
  _tag(q) { if (!q.g) return; const c = document.createElement('canvas'); c.width = 512; c.height = 128; const g = c.getContext('2d'); g.textAlign = 'center'; g.lineWidth = 9; g.lineJoin = 'round'; g.strokeStyle = 'rgba(8,12,22,.85)'; if (q.say && q.sayT > 0) { g.font = '700 40px Inter, Arial'; g.strokeText(q.say, 256, 42); g.fillStyle = '#fde68a'; g.fillText(q.say, 256, 42); } g.font = '800 44px Inter, Arial'; g.strokeText(q.name, 256, 100); g.fillStyle = '#f8fafc'; g.fillText(q.name, 256, 100); const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; if (!q.tag) { q.tag = new THREE.Sprite(new THREE.SpriteMaterial({ depthTest: false, transparent: true })); q.tag.renderOrder = 9; q.g.add(q.tag); } q.tag.material.map?.dispose(); q.tag.material.map = t; q.tag.material.needsUpdate = true; }
  _look(q) {
    const id = FORMS[q.f], key = `${q.f}|${q.m}`; if (q.key !== key) { q.key = key; if (q.g) this.d.scene.remove(q.g); q.g = id === 'mecha' ? spawnMecha(this.d, LOOK[CARS[q.m]]) : spawnModel(id, id === 'jet' ? JETS[q.m] : id === 'boat' ? BOATS[q.m] : CARS[q.m], {}); q.g.frustumCulled = false; this.d.scene.add(q.g); q.tag = null; q.paint = ''; this._tag(q); const b = q.g.userData.box; q.half = b ? (b.max.z - b.min.z) / 2 : 2; q.wid = b ? Math.min(3, (b.max.x - b.min.x) / 2 * (id === 'jet' ? 0.3 : 1)) : 1; q.top = b ? b.max.y : 2; q.mass = id === 'car' ? MASS[CARS[q.m]] : id === 'boat' ? 9000 : id === 'jet' ? 12000 : 6000; }
    const pk = `${q.color}|${q.liv}|${q.c2}`; if (q.paint !== pk) { q.paint = pk; q.mat?.dispose(); q.mat = makeLiveryPaint(q.color, q.liv, q.c2); q.g.traverse((o) => { if (o.isMesh && o.userData.paint) o.material = q.mat; }); }
  }
  update(dt) {
    if (!this.inRoom()) return; const now = performance.now(), d = this.d, P = d.physics.position;
    this.t += dt; if (this.t >= 1 / HZ) { this.t = Math.min(this.t - 1 / HZ, 1 / HZ); this._cast({ t: 's', id: this.id, d: this._state() }); }
    for (const q of this.mem.values()) {
      if (!q.buf.length) continue; if (now - q.seen > 12000 && this.isHost) { this.conns.get(q.id)?.close(); continue; } this._look(q); const T = now - q.off - DELAY, B = q.buf; let i = B.length - 1; while (i > 0 && B[i].t > T) i--; const a = B[i], b = B[i + 1];
      if (b && T >= a.t) { const h = (b.t - a.t) / 1000, u = Math.min(1, (T - a.t) / (b.t - a.t)); if (a.p.distanceToSquared(b.p) > 3600) q.pos.copy(b.p); else { const u2 = u * u, u3 = u2 * u; q.pos.copy(a.p).multiplyScalar(2 * u3 - 3 * u2 + 1).addScaledVector(a.v, (u3 - 2 * u2 + u) * h).addScaledVector(b.p, -2 * u3 + 3 * u2).addScaledVector(b.v, (u3 - u2) * h); } q.quat.slerpQuaternions(a.q, b.q, u); q.vel.lerpVectors(a.v, b.v, u); } else { const e = THREE.MathUtils.clamp((T - a.t) / 1000, 0, 0.25); q.pos.copy(a.p).addScaledVector(a.v, e); q.quat.copy(a.q); q.vel.copy(a.v); }
      q.g.position.copy(q.pos); q.g.quaternion.copy(q.quat); q.g.updateMatrixWorld(); if (q.mat?.userData.rigInv) q.mat.userData.rigInv.value.copy(q.g.matrixWorld).invert(); const D = q.pos.distanceTo(P); q.g.visible = D < 2600 && !(q.fl & 4); const lg = q.g.userData.legs; if (lg) { q.ph = (q.ph || 0) + dt * Math.min(9, q.vel.length()) * 0.9; const s = Math.min(0.7, q.vel.length() * 0.09); lg[0].rotation.x = Math.sin(q.ph) * s; lg[1].rotation.x = -Math.sin(q.ph) * s; }
      if (q.tag) { const s = THREE.MathUtils.clamp(D * 0.045, 1.4, 22); q.tag.scale.set(s * 4, s, 1); q.tag.position.copy(new THREE.Vector3(0, q.top + 0.9 + s * 0.5, 0).applyQuaternion(q.quat.clone().invert())); q.tag.visible = D < 1500; } if (q.sayT > 0 && (q.sayT -= dt) <= 0) { q.say = null; this._tag(q); }
      if (D < q.half + 14 && !(q.fl & 4)) { const f = new THREE.Vector3(0, 0, -1).applyQuaternion(q.quat), n = Math.max(2, Math.ceil(q.half / q.wid)), S = this._s ||= { pos: new THREE.Vector3(), vel: new THREE.Vector3() }; for (let k = 0; k < n; k++) { const u = (k / (n - 1) * 2 - 1) * Math.max(0, q.half - q.wid); S.pos.copy(q.pos).addScaledVector(f, u); S.pos.y += 0.3; S.vel.copy(q.vel); S.mass = q.mass; S.r = q.wid; const h = collideSphere(d, S, { e: 0.3 }); if (h?.dv > 3) this.od.crush && (this.od.crush._why = 'RAMMED'); } }
      if ((q.fl & 1) && D < 400) { q.cd = (q.cd || 0) - dt; if (q.cd <= 0) { q.cd = 0.13; const m = new THREE.Mesh(this.boltG, this.boltM); m.position.copy(q.pos).addScaledVector(new THREE.Vector3(0, 0, -1).applyQuaternion(q.quat), q.half + 0.6); m.position.y += 0.5; m.quaternion.copy(q.quat); d.scene.add(m); this.shots.push({ m, v: new THREE.Vector3(0, 0, -210).applyQuaternion(q.quat), t: 0.9 }); } }
      if (this.combat && D < 420) for (const b of d.weapons.bolts) if (b.life > 0 && !b.net && b.pos.distanceToSquared(q.pos) < (q.half + 1.6) ** 2) { b.life = 0; const v = b.vel.clone().normalize(); this.event('hit', { to: q.id, x: +v.x.toFixed(2), y: +v.y.toFixed(2), z: +v.z.toFixed(2) }); this.od.combo.add('HIT', 90); this.od.audio?.fx('zap', { gain: 0.4 }); }
    }
    for (let i = this.shots.length - 1; i >= 0; i--) { const s = this.shots[i]; s.m.position.addScaledVector(s.v, dt); if ((s.t -= dt) < 0) { d.scene.remove(s.m); this.shots.splice(i, 1); } }
  }
}
