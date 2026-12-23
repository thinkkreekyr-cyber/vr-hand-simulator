import * as THREE from 'three';
import { WORLD, windAt } from './worldPhysics.js';
import { Toybox } from './toybox.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

/**
 * World life for the Proving Grounds:
 *  - NPC traffic: cars that drive the Neon Heights street grid and lap the Superspeedway.
 *    They are real obstacles: hit one and momentum is exchanged; it tumbles away, you take the impact.
 *  - Jobs: GTA-style yellow markers. Drive into one to start a timed mini-task
 *    (Courier, Takedown, Demolition, Sky Run, Orbit Run). Cash is kept between visits.
 *  - Space: climb high in the jet and the sky turns to space; an orbital ring station waits up there.
 */

const NPC_MASS = 1250;
const PLAYER_MASS = 1500;
const PAINTS = ['#ef4444', '#f59e0b', '#eab308', '#22c55e', '#14b8a6', '#3b82f6', '#8b5cf6', '#ec4899', '#e5e7eb', '#334155'];

export class WorldLife {
  constructor(driving) {
    this.d = driving;
    this.scene = driving.scene;
    this.f = driving.facility;
    this.t = driving.facility.terrain;
    this.npcs = [];
    this.cash = 0;
    try { this.cash = +(localStorage.getItem('vrhs_cash') || 0) || 0; } catch (e) { /* storage may be blocked */ }
    this.mission = null;
    this.cooldown = 0;
    this._buildRoutes();
    this._buildTraffic();
    this._buildJobs();
    this._buildSpace();
    this._buildHud();
    this._onKey = (e) => { if (e.code === 'KeyJ' && this.mission) this._end(false, 'Job abandoned'); };
    document.addEventListener('keydown', this._onKey);
  }

  // ---------------------------------------------------------------- traffic
  _buildRoutes() {
    this.routes = [];
    const c = this.t?.city;
    if (c) {
      // Street centre-lines of the city grid (set by terrainWorld._buildCity); loops on the outer and inner rings.
      const SS = c.streets || [-141, -47, 47, 141], S = [SS[0], SS[2], SS[SS.length - 3], SS[SS.length - 1]];
      const loop = (x0, z0, x1, z1) => [[x0, z0], [x1, z0], [x1, z1], [x0, z1]].map(([x, z]) => new THREE.Vector3(c.x + x, 0, c.z + z));
      this.routes.push({ pts: loop(S[0], S[0], S[3], S[3]), lane: 4, speed: 15, n: 4 });
      this.routes.push({ pts: loop(S[1], S[1], S[2], S[2]), lane: 4, speed: 12, n: 3 });
      this.routes.push({ pts: loop(S[0], S[1], S[3], S[2]).reverse(), lane: 4, speed: 14, n: 3 });
    }
    // Twister Raceway: NPC racers lap the road course.
    const rw = this.d.facility.raceway;
    if (rw) {
      const lap = [];
      for (let i = 0; i < rw.N; i += 8) lap.push(new THREE.Vector3(rw.x[i], 0, rw.z[i]));
      this.routes.push({ pts: lap, lane: 0, speed: 30, n: 5, banked: true });
    }
  }

  _npcMesh(color) {
    // One merged, vertex-coloured mesh per car (1 draw call instead of ~13).
    const parts = [];
    const add = (geo, hex, x, y, z) => {
      const g = geo.index ? geo.toNonIndexed() : geo;
      g.deleteAttribute('uv');
      g.translate(x, y, z);
      const c = new THREE.Color(hex), n = g.attributes.position.count, arr = new Float32Array(n * 3);
      for (let i = 0; i < n; i++) arr.set([c.r, c.g, c.b], i * 3);
      g.setAttribute('color', new THREE.BufferAttribute(arr, 3));
      parts.push(g);
      return n;
    };
    const paintVerts = add(new THREE.BoxGeometry(1.8, 0.55, 4.2), color, 0, 0.55, 0);
    add(new THREE.BoxGeometry(1.55, 0.5, 2.0), '#0f172a', 0, 1.05, 0.2);
    const wGeo = new THREE.CylinderGeometry(0.34, 0.34, 0.26, 12); wGeo.rotateZ(Math.PI / 2);
    for (const [x, z] of [[-0.85, -1.35], [0.85, -1.35], [-0.85, 1.35], [0.85, 1.35]]) add(wGeo.clone(), '#111827', x, 0.34, z);
    for (const x of [-0.6, 0.6]) { add(new THREE.BoxGeometry(0.4, 0.12, 0.05), '#fef9c3', x, 0.62, -2.11); add(new THREE.BoxGeometry(0.4, 0.12, 0.05), '#ef4444', x, 0.62, 2.11); }
    const geo = mergeGeometries(parts, false);
    this._npcMat ||= new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.4, metalness: 0.45 });
    const mesh = new THREE.Mesh(geo, this._npcMat);
    mesh.castShadow = true;
    mesh.userData.paintVerts = paintVerts;
    return mesh;
  }

  _paint(n, hex) {
    const col = n.mesh.geometry.attributes.color, c = new THREE.Color(hex);
    for (let i = 0; i < n.mesh.userData.paintVerts; i++) col.setXYZ(i, c.r, c.g, c.b);
    col.needsUpdate = true;
  }

  _buildTraffic() {
    for (const r of this.routes) {
      let len = 0; r.cum = [0];
      for (let i = 0; i < r.pts.length; i++) { len += r.pts[i].distanceTo(r.pts[(i + 1) % r.pts.length]); r.cum.push(len); }
      r.len = len;
      for (let k = 0; k < r.n; k++) {
        const mesh = this._npcMesh(PAINTS[(this.npcs.length * 3) % PAINTS.length]);
        this.scene.add(mesh);
        this.npcs.push({ r, s: (k / r.n) * len, speed: r.speed * (0.85 + Math.random() * 0.3), mesh, pos: new THREE.Vector3(), vel: new THREE.Vector3(), yaw: 0, knocked: 0, spin: new THREE.Vector3(), role: null });
      }
    }
  }

  _routePoint(r, s, out) {
    s = ((s % r.len) + r.len) % r.len;
    let i = 0; while (r.cum[i + 1] < s) i++;
    const a = r.pts[i], b = r.pts[(i + 1) % r.pts.length];
    const u = (s - r.cum[i]) / Math.max(1e-6, r.cum[i + 1] - r.cum[i]);
    out.lerpVectors(a, b, u);
    const dir = new THREE.Vector3().subVectors(b, a).normalize();
    if (r.lane) out.addScaledVector(new THREE.Vector3(-dir.z, 0, dir.x), r.lane);
    return dir;
  }

  _groundY(x, z) {
    const s = this.f.sampleSupportSurface ? this.f.sampleSupportSurface(x, 8, z) : null;
    return Math.max(this.f._heightOnly(x, z), s && isFinite(s.height) && s.height < 8 ? s.height : 0);
  }

  _updateTraffic(dt, P, V) {
    const near = (n) => Math.abs(n.pos.x - P.x) < 900 && Math.abs(n.pos.z - P.z) < 900;
    for (const n of this.npcs) {
      if (n.knocked > 0) {
        // Tumbling after a hit: plain ballistic flight + ground bounce, then it rejoins traffic.
        n.knocked -= dt;
        n.vel.y -= WORLD.g * dt;
        if (WORLD.vortex) { const w = windAt(n.pos.x, n.pos.y, n.pos.z, this._tw ||= new THREE.Vector3()), k = Math.min(1, dt * 0.7); n.vel.x += (w.x - n.vel.x) * k; n.vel.y += Math.max(0, w.y) * k * 1.2; n.vel.z += (w.z - n.vel.z) * k; }
        n.pos.addScaledVector(n.vel, dt);
        const gy = this._groundY(n.pos.x, n.pos.z);
        if (n.pos.y < gy) { n.pos.y = gy; n.vel.y = Math.abs(n.vel.y) * 0.3; n.vel.x *= 0.8; n.vel.z *= 0.8; n.spin.multiplyScalar(0.7); }
        n.mesh.position.copy(n.pos);
        n.mesh.rotation.x += n.spin.x * dt; n.mesh.rotation.y += n.spin.y * dt; n.mesh.rotation.z += n.spin.z * dt;
        if (n.knocked <= 0) { n.mesh.rotation.set(0, 0, 0); if (n.role === 'target') n.role = 'target'; }
        continue;
      }
      // Drive the route; brake for anything just ahead in the same lane (including the player).
      let speed = n.speed;
      if (n.role === 'target') speed = n.fleeSpeed || 30;
      const ahead = (this._tmpA ||= new THREE.Vector3());
      const dir = this._routePoint(n.r, n.s + 9, ahead);
      if (Math.hypot(P.x - ahead.x, P.z - ahead.z) < 7 && n.role !== 'target') speed *= 0.2;
      n.s += speed * dt;
      const p = (this._tmpP ||= new THREE.Vector3());
      this._routePoint(n.r, n.s, p);
      // Ground height: every frame only when close to the player; far cars refresh it every 8th frame.
      n._gTick = ((n._gTick ?? (this.npcs.indexOf(n) & 7)) + 1) & 7;
      const close = Math.abs(p.x - P.x) < 250 && Math.abs(p.z - P.z) < 250;
      if (close || n._gTick === 0 || n._gy === undefined) n._gy = this._groundY(p.x, p.z);
      p.y = n._gy;
      n.vel.subVectors(p, n.pos).divideScalar(Math.max(dt, 1e-3));
      if (n.vel.length() > 120) n.vel.set(dir.x * speed, 0, dir.z * speed); // first frame / route wrap
      n.pos.copy(p);
      const targetYaw = Math.atan2(-dir.x, -dir.z);
      let dy = targetYaw - n.yaw; dy = Math.atan2(Math.sin(dy), Math.cos(dy));
      n.yaw += dy * Math.min(1, dt * 6);
      n.mesh.visible = near(n);
      n.mesh.position.copy(n.pos);
      n.mesh.rotation.set(0, n.yaw, 0);
      if (n.r.banked) { const sp = this.f.sampleSupportSurface?.(p.x, 8, p.z); if (sp?.normal) n.mesh.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), sp.normal).multiply(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), n.yaw)); }
    }
    this._collide(P, V);
  }

  /** Player vs NPC: a momentum exchange along the contact normal. No scripting — the harder you hit, the worse it gets. */
  _collide(P, V) {
    if (this.d.form === 'jet' && P.y - this.f._heightOnly(P.x, P.z) > 4) return;
    const radius = this.d.form === 'mecha' ? 3.2 : 2.4;
    for (const n of this.npcs) {
      const dx = n.pos.x - P.x, dz = n.pos.z - P.z, dy = (n.pos.y + 0.6) - P.y;
      const dist = Math.hypot(dx, dz);
      if (dist > radius || Math.abs(dy) > 2.2 || n.knocked > 0.6) continue;
      const nx = dx / (dist || 1), nz = dz / (dist || 1);
      const vRel = (V.x - n.vel.x) * nx + (V.z - n.vel.z) * nz; // closing speed along the normal
      if (vRel <= 0.5) continue;
      const e = 0.35; // restitution
      const j = ((1 + e) * vRel) / (1 / PLAYER_MASS + 1 / NPC_MASS);
      V.x -= (j / PLAYER_MASS) * nx; V.z -= (j / PLAYER_MASS) * nz;
      n.vel.x += (j / NPC_MASS) * nx; n.vel.z += (j / NPC_MASS) * nz;
      n.vel.y = 1.5 + vRel * 0.18;
      n.spin.set((Math.random() - 0.5) * vRel * 0.3, (Math.random() - 0.5) * vRel * 0.5, (Math.random() - 0.5) * vRel * 0.3);
      n.knocked = n.role === 'target' ? 2.5 : 6 + Math.random() * 3;
      const ph = this.d.physics;
      const dvPlayer = j / PLAYER_MASS;
      if (this.d.form === 'car' && ph._recordCrashImpact && dvPlayer > 6) ph._recordCrashImpact(dvPlayer, new THREE.Vector3(-nx, 0, -nz), null);
      if (this.mission?.type === 'takedown' && n.role === 'target') this._takedownHit(vRel);
      else if (this.mission?.type !== 'takedown') this._pay(Math.round(vRel * 2), null); // insurance fraud is still income
    }
  }

  // ---------------------------------------------------------------- jobs
  _spot(name) {
    const S = { hub: [0, 135], city: this.t?.citySpawn && [this.t.citySpawn.x, this.t.citySpawn.z], ranch: this.t?.ranchSpawn && [this.t.ranchSpawn.x, this.t.ranchSpawn.z], lake: this.t?.lakeSpawn && [this.t.lakeSpawn.x, this.t.lakeSpawn.z], raceway: [870, -60], highlands: [573, -717], arena: [760, 942], jumps: [-730, 260], gymkhana: [0, 360], coaster: [-670, -880], saltflat: [-1320, 1600] };
    const v = S[name]; return v ? new THREE.Vector3(v[0], 0, v[1]) : null;
  }

  _beam(color, h = 60, r = 3.2) {
    const g = new THREE.Group();
    const mat = new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.32, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide });
    const beam = new THREE.Mesh(new THREE.CylinderGeometry(r, r, h, 24, 1, true), mat); beam.position.y = h / 2; g.add(beam);
    const ring = new THREE.Mesh(new THREE.TorusGeometry(r + 0.4, 0.18, 8, 40), new THREE.MeshBasicMaterial({ color })); ring.rotation.x = Math.PI / 2; ring.position.y = 0.3; g.add(ring);
    g.userData = { beam, ring };
    this.scene.add(g);
    return g;
  }

  _buildJobs() {
    const jobs = [
      { type: 'courier', title: 'COURIER', at: 'hub', off: [26, -20], desc: 'Deliver the package across the map before time runs out.' },
      { type: 'takedown', title: 'TAKEDOWN', at: 'city', off: [0, -40], desc: 'A getaway car is loose in Neon Heights. Ram it 3 times.' },
      { type: 'demolition', title: 'DEMOLITION', at: 'ranch', off: [-30, 0], desc: 'Flatten 25 fence sections at the Ranch.' },
      { type: 'skyrun', title: 'SKY RUN', at: 'gymkhana', off: [40, 0], desc: 'Jet form. Fly through every gate in order.' },
      { type: 'orbit', title: 'ORBIT RUN', at: 'saltflat', off: [0, 60], desc: 'Jet form. Climb to space and fly through the orbital station ring.' },
    ];
    this.jobs = [];
    for (const j of jobs) {
      const base = this._spot(j.at);
      if (!base) continue;
      j.pos = base.add(new THREE.Vector3(j.off[0], 0, j.off[1]));
      j.pos.y = this._groundY(j.pos.x, j.pos.z);
      j.marker = this._beam('#facc15', 70, 3.4);
      j.marker.position.copy(j.pos);
      this.jobs.push(j);
    }
    this.target = this._beam('#22d3ee', 400, 4);
    this.target.visible = false;
    // Arrow that floats over the vehicle and points at the current objective.
    const arrow = new THREE.Mesh(new THREE.ConeGeometry(0.7, 2.2, 4), new THREE.MeshBasicMaterial({ color: '#22d3ee' }));
    arrow.geometry.rotateX(Math.PI / 2);
    arrow.visible = false;
    this.arrow = arrow; this.scene.add(arrow);
  }

  _start(job) {
    const m = { type: job.type, title: job.title, time: 0, limit: 90, done: 0, need: 1 };
    const P = this.d.physics.position;
    if (job.type === 'courier') {
      const choices = ['arena', 'ranch', 'lake', 'raceway', 'highlands', 'jumps', 'coaster', 'city'].map((k) => [k, this._spot(k)]).filter(([, v]) => v && v.distanceTo(P) > 500);
      const [name, dest] = choices[(Math.random() * choices.length) | 0];
      m.dest = dest; m.label = name.toUpperCase();
      m.limit = Math.round(dest.distanceTo(P) / 38 + 25);
      m.text = () => `Deliver to ${m.label} · ${Math.round(m.dest.distanceTo(this.d.physics.position))} m`;
      m.reward = 400 + Math.round(dest.distanceTo(P) / 4);
    } else if (job.type === 'takedown') {
      const cityNpcs = this.npcs.filter((n) => !n.r.banked);
      const tgt = cityNpcs.sort((a, b) => b.pos.distanceTo(P) - a.pos.distanceTo(P))[0];
      tgt.role = 'target'; tgt.fleeSpeed = 26;
      this._paint(tgt, '#dc2626');
      m.npc = tgt; m.need = 3; m.limit = 120; m.reward = 900;
      m.text = () => `Ram the getaway car · ${m.done}/${m.need} hits`;
    } else if (job.type === 'demolition') {
      m.need = 25; m.limit = 75; m.reward = 600;
      m.start = (this.t.fenceSegs || []).filter((s) => s.fallen).length;
      m.text = () => `Flatten fences · ${m.done}/${m.need}`;
    } else if (job.type === 'skyrun') {
      if (this.d.form !== 'jet') this.d.setForm('jet');
      const c = job.pos;
      m.gates = [];
      for (let i = 0; i < 8; i++) {
        const a = i * 0.8, r = 260 + i * 30;
        const g = new THREE.Mesh(new THREE.TorusGeometry(14, 1.1, 10, 40), new THREE.MeshBasicMaterial({ color: i === 0 ? '#22d3ee' : '#64748b' }));
        g.position.set(c.x + Math.cos(a) * r, 80 + i * 22, c.z - 200 - i * 160 + Math.sin(a) * 120);
        this.scene.add(g); m.gates.push(g);
      }
      for (let i = 0; i < m.gates.length; i++) { const nx = m.gates[Math.min(i + 1, m.gates.length - 1)], pv = m.gates[Math.max(0, i - 1)]; m.gates[i].lookAt(i < m.gates.length - 1 ? nx.position : pv.position); }
      m.need = m.gates.length; m.limit = 150; m.reward = 1200;
      m.text = () => `Fly through gate ${m.done + 1}/${m.need}`;
    } else if (job.type === 'orbit') {
      if (this.d.form !== 'jet') this.d.setForm('jet');
      m.limit = 240; m.reward = 3000;
      m.text = () => `Reach orbit: ${Math.round(this.d.physics.position.y)} / ${Math.round(this.station.position.y)} m · fly through the station ring`;
    }
    this.mission = m;
    this._toast(`${job.title} · ${job.desc}`, '#facc15');
    this.hud.style.display = 'block';
  }

  _takedownHit(vRel) {
    const m = this.mission;
    if (vRel < 4) return;
    m.done++;
    m.npc.fleeSpeed = Math.min(40, m.npc.fleeSpeed + 4);
    this._toast(`HIT ${m.done}/${m.need}`, '#f97316');
  }

  _end(win, why) {
    const m = this.mission;
    if (!m) return;
    if (m.gates) for (const g of m.gates) this.scene.remove(g);
    if (m.npc) { m.npc.role = null; this._paint(m.npc, PAINTS[(Math.random() * PAINTS.length) | 0]); }
    this.mission = null;
    this.cooldown = 4;
    this.target.visible = false;
    this.arrow.visible = false;
    if (win) { const bonus = Math.max(0, Math.round((m.limit - m.time) * 5)); this._pay(m.reward + bonus, `${m.title} COMPLETE · $${(m.reward + bonus).toLocaleString()}`); }
    else this._toast(`${m.title} FAILED · ${why}`, '#ef4444');
    this.hud.style.display = this.cash ? 'block' : 'none';
  }

  _pay(amount, msg) {
    if (!amount) return;
    this.cash = Math.max(0, this.cash + amount);
    try { localStorage.setItem('vrhs_cash', String(this.cash)); } catch (e) { /* ignore */ }
    if (msg) this._toast(msg, '#22c55e');
  }

  _toast(text, color) { this.d.onToast?.(text, color); }

  _updateMissions(dt, P) {
    const tNow = performance.now() * 0.001;
    for (const j of this.jobs) {
      j.marker.visible = !this.mission;
      j.marker.userData.ring.rotation.z = tNow;
      j.marker.userData.beam.material.opacity = 0.22 + 0.12 * Math.sin(tNow * 3);
      if (!this.mission && this.cooldown <= 0 && Math.hypot(P.x - j.pos.x, P.z - j.pos.z) < 5 && P.y - j.pos.y < 6) this._start(j);
    }
    if (this.cooldown > 0) this.cooldown -= dt;
    const m = this.mission;
    let goal = null;
    if (m) {
      m.time += dt;
      if (m.type === 'courier') { goal = m.dest; if (Math.hypot(P.x - goal.x, P.z - goal.z) < 12) return this._end(true); }
      if (m.type === 'takedown') { goal = m.npc.pos; if (m.done >= m.need) return this._end(true); }
      if (m.type === 'demolition') {
        m.done = Math.max(0, (this.t.fenceSegs || []).filter((s) => s.fallen).length - m.start);
        goal = new THREE.Vector3(this.t.ranch.x, 0, this.t.ranch.z);
        if (m.done >= m.need) return this._end(true);
      }
      if (m.type === 'skyrun') {
        const g = m.gates[m.done];
        goal = g.position;
        if (g.position.distanceTo(P) < 15) {
          g.material.color.set('#22c55e'); m.done++;
          if (m.gates[m.done]) m.gates[m.done].material.color.set('#22d3ee');
          if (m.done >= m.need) return this._end(true);
        }
      }
      if (m.type === 'orbit') { goal = this.station.position; if (this.station.position.distanceTo(P) < 60) return this._end(true); }
      if (m.time > m.limit) return this._end(false, 'out of time');
      this.hudTitle.textContent = m.title;
      this.hudText.textContent = m.text();
      const left = Math.max(0, m.limit - m.time);
      this.hudTime.textContent = `${Math.floor(left / 60)}:${String(Math.floor(left % 60)).padStart(2, '0')}`;
      this.hudTime.style.color = left < 15 ? '#f87171' : '#e2e8f0';
    } else {
      this.hudTitle.textContent = 'FREE ROAM';
      this.hudText.textContent = 'Drive into a yellow beam to take a job';
      this.hudTime.textContent = '';
    }
    this.hudCash.textContent = `$${this.cash.toLocaleString()}`;
    // Objective beam + arrow
    this.target.visible = !!goal && m?.type !== 'skyrun' && m?.type !== 'orbit';
    if (goal && this.target.visible) { this.target.position.set(goal.x, this._groundY(goal.x, goal.z), goal.z); }
    this.arrow.visible = !!goal;
    if (goal) {
      this.arrow.position.set(P.x, P.y + (this.d.form === 'mecha' ? 7 : 3.4), P.z);
      this.arrow.lookAt(goal.x, m.type === 'skyrun' || m.type === 'orbit' ? goal.y : this.arrow.position.y, goal.z);
    }
  }

  // ---------------------------------------------------------------- space
  _buildSpace() {
    // Stars: only visible as the sky darkens with altitude.
    const N = 2500, pos = new Float32Array(N * 3);
    for (let i = 0; i < N; i++) {
      const u = Math.random() * 2 - 1, a = Math.random() * Math.PI * 2, s = Math.sqrt(1 - u * u);
      pos.set([Math.cos(a) * s * 4800, u * 4800, Math.sin(a) * s * 4800], i * 3);
    }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    this.stars = new THREE.Points(g, new THREE.PointsMaterial({ color: '#ffffff', size: 2.2, sizeAttenuation: false, transparent: true, opacity: 0, depthWrite: false, fog: false }));
    this.stars.frustumCulled = false; this.stars.renderOrder = -9;
    this.scene.add(this.stars);
    // Orbital ring station high above the salt flat.
    const st = new THREE.Group();
    const metal = new THREE.MeshStandardMaterial({ color: '#cbd5e1', metalness: 0.8, roughness: 0.3, emissive: '#0ea5e9', emissiveIntensity: 0.15 });
    st.add(new THREE.Mesh(new THREE.TorusGeometry(55, 6, 16, 64), metal));
    for (let i = 0; i < 6; i++) { const spoke = new THREE.Mesh(new THREE.CylinderGeometry(1.4, 1.4, 52, 8), metal); spoke.rotation.z = (i / 6) * Math.PI; st.add(spoke); }
    const hubM = new THREE.Mesh(new THREE.SphereGeometry(9, 20, 14), metal); st.add(hubM);
    const lights = new THREE.Mesh(new THREE.TorusGeometry(61.5, 0.8, 6, 64), new THREE.MeshBasicMaterial({ color: '#38bdf8' })); st.add(lights);
    st.position.set(-1320, 3400, 700);
    st.rotation.y = 0.3;
    this.station = st; this.scene.add(st);
    // A planet hangs in the sky up there.
    const planet = new THREE.Mesh(new THREE.SphereGeometry(600, 40, 24), new THREE.MeshStandardMaterial({ color: '#7c3aed', roughness: 0.9, emissive: '#1e1b4b', emissiveIntensity: 0.4, fog: false }));
    planet.position.set(-3500, 4200, -2500);
    this.planet = planet; this.scene.add(planet);
    // Craters so the moon reads as rock you can land on.
    const craterMat = new THREE.MeshStandardMaterial({ color: '#5b21b6', roughness: 1, fog: false });
    for (let i = 0; i < 26; i++) {
      const u = Math.random() * 2 - 1, a = Math.random() * Math.PI * 2, s2 = Math.sqrt(1 - u * u);
      const n = new THREE.Vector3(Math.cos(a) * s2, u, Math.sin(a) * s2);
      const cr = new THREE.Mesh(new THREE.CylinderGeometry(20 + Math.random() * 50, 10 + Math.random() * 30, 6, 24, 1, true), craterMat);
      cr.position.copy(n).multiplyScalar(598); cr.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), n);
      planet.add(cr);
    }
    this._moonR = 600;
  }

  // Small purple moon: solid, with weak gravity inside ~3 radii (about a fifth of Earth's at the surface).
  _updateMoon(dt) {
    const pl = this.planet; if (!pl) return;
    const P = this.d.physics.position, V = this.d.physics.velocity;
    const dx = P.x - pl.position.x, dy = P.y - pl.position.y, dz = P.z - pl.position.z;
    const dist = Math.hypot(dx, dy, dz) || 1, R = this._moonR;
    if (dist > R * 3) { this.onMoon = false; return; }
    const nx = dx / dist, ny = dy / dist, nz = dz / dist;
    const g = 2.0 * (R / Math.max(dist, R)) ** 2; // m/s^2, falls off with distance squared
    V.x -= nx * g * dt; V.y -= ny * g * dt; V.z -= nz * g * dt;
    V.y += WORLD.g * dt * THREE.MathUtils.clamp(1.5 - dist / R * 0.5, 0, 1); // the moon's pull mostly cancels Earth's near it
    const clear = R + 1.2;
    if (dist < clear) {
      P.x = pl.position.x + nx * clear; P.y = pl.position.y + ny * clear; P.z = pl.position.z + nz * clear;
      const vn = V.x * nx + V.y * ny + V.z * nz;
      if (vn < 0) { V.x -= vn * nx; V.y -= vn * ny; V.z -= vn * nz; }
      const f = Math.exp(-dt * 1.5); V.x *= f; V.y *= f; V.z *= f; // dusty surface friction
      if (!this.onMoon) this._toast('Touchdown on the purple moon', '#a78bfa');
      this.onMoon = true;
    } else if (dist > clear + 30) this.onMoon = false;
  }

  _updateSpace(dt, P) {
    const alt = P.y;
    const k = THREE.MathUtils.smoothstep(alt, 700, 2600); // 0 on the ground, 1 in space
    this.space = k;
    this.stars.material.opacity = k;
    this.station.rotation.z += dt * 0.15;
    this.planet.visible = k > 0.05;
    const sky = this.t?.skyMesh;
    if (sky?.material?.uniforms?.space) sky.material.uniforms.space.value = k;
    if (this.scene.fog) { this._fog0 ??= this.scene.fog.density; this.scene.fog.density = this._fog0 * (1 - k * 0.97); }
    if (k > 0.95 && !this._spaceSaid) { this._spaceSaid = true; this._toast('SPACE · the air is thin up here', '#a78bfa'); }
    if (k < 0.5) this._spaceSaid = false;
  }

  // ---------------------------------------------------------------- HUD
  _buildHud() {
    const el = document.createElement('div');
    el.id = 'job-hud';
    el.style = el.style || {};
    el.style.cssText = 'position:fixed;top:54px;left:50%;transform:translateX(-50%);z-index:16;min-width:300px;padding:8px 14px;border-radius:12px;background:rgba(10,15,26,0.82);border:1px solid rgba(148,163,184,0.18);backdrop-filter:blur(14px);font:600 12px Inter,system-ui,sans-serif;color:#e2e8f0;pointer-events:none;text-align:center;display:none';
    el.innerHTML = '<div style="display:flex;justify-content:space-between;gap:16px;align-items:center"><span id="job-title" style="letter-spacing:.1em;color:#facc15;font-size:11px"></span><span id="job-time" style="font:700 14px ui-monospace,Menlo,monospace"></span><span id="job-cash" style="color:#4ade80;font:700 13px ui-monospace,Menlo,monospace"></span></div><div id="job-text" style="margin-top:4px;color:#cbd5e1;font-weight:500"></div>';
    document.body?.appendChild?.(el);
    this.hud = el;
    const q = (id) => (el.querySelector ? el.querySelector(id) : null) || { textContent: '', style: {} };
    this.hudTitle = q('#job-title');
    this.hudText = q('#job-text');
    this.hudTime = q('#job-time');
    this.hudCash = q('#job-cash');
    this.hud.style.display = 'block';
  }

  setVisible(v) { this.hud.style.display = v ? 'block' : 'none'; }

  update(dt) {
    const P = this.d.physics.position, V = this.d.physics.velocity;
    this._updateTraffic(dt, P, V);
    this._updateMissions(dt, P);
    this._updateSpace(dt, P);
    this._updateMoon(dt);
    this.d.facility.circuits?.update?.(dt, P, (t, c) => this._toast(t, c));
    try { (this.toybox ||= new Toybox(this.d)).update(dt, P, V, (t, c) => this._toast(t, c)); } catch (e) { if (!this._tbErr) { this._tbErr = true; console.warn('toybox', e); } }
    this._updateLaps(dt, P);
  }

  /** Lap timer for the circuits: pass the corner gates in order, then cross the start gate again. */
  _updateLaps(dt, P) {
    const list = this.d.facility.circuits?.lapCircuits;
    if (!list?.length) return;
    this._laps ||= list.map(() => ({ next: 0, t: 0, running: false }));
    list.forEach((c, i) => {
      const L = this._laps[i];
      if (L.running) L.t += dt;
      const g = c.gates[L.next];
      if (Math.hypot(P.x - g.x, P.z - g.z) > g.r) return;
      if (L.next === 0) {
        if (L.running && L.t > 8) {
          const key = 'vrhs_best_' + c.name.replace(/\W+/g, '_');
          let best = Infinity; try { best = Number(localStorage.getItem(key)) || Infinity; } catch { /* ignore */ }
          const fmt = (t) => `${Math.floor(t / 60)}:${(t % 60).toFixed(2).padStart(5, '0')}`;
          const isBest = L.t < best;
          if (isBest) { best = L.t; try { localStorage.setItem(key, String(best)); } catch { /* ignore */ } }
          this.d.onToast?.(`${c.name} · LAP ${fmt(L.t)}${isBest ? ' · NEW BEST!' : ` · best ${fmt(best)}`}`, '#facc15');
        } else if (!L.running) {
          this.d.onToast?.(`${c.name} · LAP STARTED`, '#22d3ee');
        }
        L.running = true; L.t = 0;
      }
      L.next = (L.next + 1) % c.gates.length;
    });
  }
}
