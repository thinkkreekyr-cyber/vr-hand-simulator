import * as THREE from 'three';

/**
 * Skyloop Coaster: a closed steel track with a lift hill, a big drop, airtime hills, a helix
 * and a vertical loop. Drive (car form) slowly into the station and your vehicle locks onto
 * the track, rides one full lap with real energy physics, and is released back at the station.
 */
export class RollerCoaster {
  constructor(scene, origin, dirAngle = 0) {
    this.scene = scene;
    this.origin = origin;
    this.riding = false;
    this.s = 0; this.v = 0;
    const R = new THREE.Matrix4().makeRotationY(dirAngle);
    const P = (x, y, z) => new THREE.Vector3(x, y, z).applyMatrix4(R).add(origin);
    // Station along -z, lift up, drop, hills, loop (offset sideways so it doesn't hit itself), helix, brakes.
    const pts = [
      P(0, 2, 40), P(0, 2, 0), P(0, 2, -30),              // station + exit
      P(0, 10, -60), P(0, 26, -90), P(0, 42, -115),       // lift hill
      P(0, 44, -130), P(4, 36, -150), P(12, 8, -185),     // crest + big drop
      P(22, 4, -215), P(34, 20, -245), P(46, 6, -280),    // airtime hill
      P(60, 4, -310),
      // vertical loop (radius ~13), entering low, exiting low and shifted +x by 8
      P(68, 6, -330), P(72, 16, -342), P(74, 28, -334), P(75, 31, -322), P(76, 27, -311), P(78, 16, -314), P(82, 6, -330), P(88, 4, -350),
      P(105, 6, -365), P(130, 12, -350),                  // rise into helix
      P(140, 14, -320), P(130, 12, -290), P(110, 10, -300), P(102, 9, -330), P(115, 8, -350), P(135, 7, -330), // helix
      P(130, 6, -270), P(105, 5, -200), P(80, 4, -120),   // return run
      P(55, 3, -40), P(35, 2, 20), P(15, 2, 50), P(3, 2, 60),
    ];
    this.curve = new THREE.CatmullRomCurve3(pts, true, 'centripetal', 0.5);
    this.length = this.curve.getLength();
    this.N = 900;
    this._buildFrames();
    this._buildVisuals();
    this.stationS = this._closestS(P(0, 2, 10));
    this.stationPos = this.curve.getPointAt(this.stationS / this.length);
    this.spawn = { x: P(0, 0, 70).x, z: P(0, 0, 70).z, yaw: dirAngle };
  }

  // Parallel-transport frames that start "up", so the car stays upright except through the loop.
  _buildFrames() {
    this.T = []; this.Nrm = []; this.B = [];
    let n = new THREE.Vector3(0, 1, 0);
    for (let i = 0; i <= this.N; i++) {
      const t = this.curve.getTangentAt(i / this.N).normalize();
      n = n.sub(t.clone().multiplyScalar(n.dot(t))).normalize();
      // gently pull back toward world-up where the track isn't steep (prevents drift outside the loop)
      const up = new THREE.Vector3(0, 1, 0).sub(t.clone().multiplyScalar(t.y));
      if (Math.abs(t.y) < 0.6 && up.lengthSq() > 0.01 && n.y > -0.2) n.lerp(up.normalize(), 0.08).normalize();
      this.T.push(t); this.Nrm.push(n.clone()); this.B.push(new THREE.Vector3().crossVectors(t, n).normalize());
    }
  }

  _frameAt(s) {
    const u = ((s % this.length) + this.length) % this.length / this.length;
    const i = Math.min(this.N - 1, Math.floor(u * this.N)), f = u * this.N - i;
    const T = this.T[i].clone().lerp(this.T[i + 1], f).normalize();
    const N = this.Nrm[i].clone().lerp(this.Nrm[i + 1], f).normalize();
    return { p: this.curve.getPointAt(u), T, N, B: new THREE.Vector3().crossVectors(T, N).normalize() };
  }

  _closestS(target) {
    let best = 0, bd = Infinity;
    for (let i = 0; i <= 400; i++) { const d = this.curve.getPointAt(i / 400).distanceTo(target); if (d < bd) { bd = d; best = i / 400; } }
    return best * this.length;
  }

  _buildVisuals() {
    const railMat = new THREE.MeshStandardMaterial({ color: '#e11d48', roughness: 0.35, metalness: 0.6 });
    const spineMat = new THREE.MeshStandardMaterial({ color: '#f8fafc', roughness: 0.4, metalness: 0.5 });
    const steps = 700;
    const mkRail = (side, down) => {
      const pts = [];
      for (let i = 0; i <= steps; i++) {
        const f = this._frameAt((i / steps) * this.length);
        pts.push(f.p.clone().addScaledVector(f.B, side).addScaledVector(f.N, -down));
      }
      return new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts, true), steps, side === 0 ? 0.22 : 0.09, 8, true), side === 0 ? spineMat : railMat);
    };
    this.scene.add(mkRail(-0.75, 0), mkRail(0.75, 0), mkRail(0, 0.45));
    // cross-ties
    const nTies = Math.floor(this.length / 2);
    const ties = new THREE.InstancedMesh(new THREE.BoxGeometry(1.7, 0.12, 0.18), spineMat, nTies);
    const m = new THREE.Matrix4(), q = new THREE.Quaternion(), basis = new THREE.Matrix4(), one = new THREE.Vector3(1, 1, 1);
    for (let i = 0; i < nTies; i++) {
      const f = this._frameAt((i / nTies) * this.length);
      basis.makeBasis(f.B, f.N, f.T.clone().negate()); q.setFromRotationMatrix(basis);
      ties.setMatrixAt(i, m.compose(f.p.clone().addScaledVector(f.N, -0.1), q, one));
    }
    this.scene.add(ties);
    // support columns (only where the track is high and upright)
    const supGeo = new THREE.CylinderGeometry(0.35, 0.5, 1, 10);
    const supports = new THREE.InstancedMesh(supGeo, spineMat, 200);
    let ns = 0;
    for (let s = 0; s < this.length && ns < 200; s += 9) {
      const f = this._frameAt(s);
      if (f.p.y < 4 || f.N.y < 0.6) continue;
      const h = f.p.y - 0.6 - this.origin.y;
      supports.setMatrixAt(ns++, m.compose(new THREE.Vector3(f.p.x, this.origin.y + h / 2, f.p.z), new THREE.Quaternion(), new THREE.Vector3(1, h, 1)));
    }
    supports.count = ns; this.scene.add(supports);
    // station: platform, roof, animated gate arms, sign
    const f0 = this._frameAt(this._closestS(this.origin.clone().add(new THREE.Vector3(0, 2, 10))));
    const st = new THREE.Group(); st.position.copy(f0.p); st.rotation.y = Math.atan2(-f0.T.x, -f0.T.z);
    const plat = new THREE.Mesh(new THREE.BoxGeometry(6, 0.4, 30), new THREE.MeshStandardMaterial({ color: '#475569' })); plat.position.set(-4, -1.6, 0); st.add(plat);
    const roof = new THREE.Mesh(new THREE.BoxGeometry(12, 0.3, 32), new THREE.MeshStandardMaterial({ color: '#0f172a' })); roof.position.set(-1, 5, 0); st.add(roof);
    for (const z of [-14, 14]) for (const x of [-6.5, 4.5]) { const c = new THREE.Mesh(new THREE.CylinderGeometry(0.2, 0.2, 6.6, 8), spineMat); c.position.set(x, 1.7, z); st.add(c); }
    this.gates = [];
    for (const side of [-1, 1]) {
      const pivot = new THREE.Group(); pivot.position.set(side * 2.2, -0.6, 15); st.add(pivot);
      const arm = new THREE.Mesh(new THREE.BoxGeometry(2.1, 0.15, 0.15), new THREE.MeshBasicMaterial({ color: '#fbbf24' })); arm.position.x = -side * 1.05; pivot.add(arm);
      pivot.userData.side = side; this.gates.push(pivot);
    }
    const sign = new THREE.Mesh(new THREE.PlaneGeometry(9, 1.6), new THREE.MeshBasicMaterial({ map: this._signTex(), side: THREE.DoubleSide }));
    sign.position.set(-1, 6.2, 15.6); st.add(sign);
    this.scene.add(st);
    this.gateOpen = 0;
  }

  _signTex() {
    const c = document.createElement('canvas'); c.width = 512; c.height = 96;
    const x = c.getContext('2d'); x.fillStyle = '#0f172a'; x.fillRect(0, 0, 512, 96);
    x.fillStyle = '#f472b6'; x.font = 'bold 54px sans-serif'; x.textAlign = 'center'; x.fillText('SKYLOOP COASTER', 256, 66);
    const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
  }

  /** Called every frame after the vehicle physics step. */
  afterPhysics(dt, world, inputs = {}) {
    const ph = world.physics;
    const p = ph.position;
    const nearStation = p.distanceTo(this.stationPos) < 14;
    this.gateOpen += ((nearStation || this.riding ? 1 : 0) - this.gateOpen) * Math.min(1, dt * 3);
    for (const g of this.gates) g.rotation.y = g.userData.side * this.gateOpen * 1.4;
    if (!this.riding) {
      const fwdSpeed = Math.hypot(ph.velocity.x, ph.velocity.z);
      if (world.getForm() === 'car' && !world.boatMode && p.distanceTo(this.stationPos) < 6 && fwdSpeed < 9 && performance.now() > (this.cooldownUntil || 0)) this.start(world);
      return;
    }
    // Ride: lift-hill chain, then gravity + friction along the track.
    const f = this._frameAt(this.s);
    const onLift = this._isLift(this.s);
    if (onLift) this.v = Math.max(this.v, 7);
    else {
      this.v = this.v - 9.81 * f.T.y * dt - 0.0016 * this.v * this.v * dt - 0.12 * dt;
      if (this.v < 9) this.v += 6 * dt; // tyre boosters keep the train moving on flat sections
      this.v = Math.max(4, this.v);
    }
    if (inputs.brake > 0.5) this.v = Math.max(3, this.v - 8 * dt);
    this.s += this.v * dt;
    this.travelled += this.v * dt;
    const g = this._frameAt(this.s);
    ph.position.copy(g.p).addScaledVector(g.N, 0.75);
    const basis = new THREE.Matrix4().makeBasis(g.B, g.N, g.T.clone().negate());
    ph.quaternion.setFromRotationMatrix(basis);
    ph.velocity.copy(g.T).multiplyScalar(this.v);
    if (ph.angularVelocity) ph.angularVelocity.set(0, 0, 0);
    ph.isFlipped = false; // upside down in the loop is the whole point: no "FLIPPED" warning on the ride
    this.lastSpeed = this.v;
    if (this.travelled > this.length - 2) this.finish(world);
  }

  _isLift(s) {
    const u = (((s - this.stationS) % this.length) + this.length) % this.length;
    return u > 25 && u < 135;
  }

  start(world) {
    this.riding = true;
    this.s = this.stationS; this.v = 6; this.travelled = 0;
    world.partsSystem.resetAllAttached();
    this.onEvent?.('SKYLOOP COASTER · HOLD ON! (S / brake slows the ride)');
  }

  finish(world) {
    this.riding = false;
    const f = this._frameAt(this.stationS + 20);
    world.physics.position.copy(f.p).add(new THREE.Vector3(0, 0.1, 0));
    world.physics.velocity.copy(f.T).multiplyScalar(6);
    world.physics.velocity.y = 0;
    this.onEvent?.('RIDE COMPLETE · drive out to the right');
    this.cooldownUntil = performance.now() + 4000;
  }
}
