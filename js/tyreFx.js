import * as THREE from 'three';

/** Skid marks (one ribbon mesh, no smoke), slipstream behind other cars, and the tyre temperature read-out. */
const MAXQ = 1600;
export class TyreFx {
  constructor(od) {
    this.od = od; this.d = od.d; this.n = 0; this.last = [null, null, null, null];
    const g = new THREE.BufferGeometry(); this.p = new Float32Array(MAXQ * 12); this.a = new Float32Array(MAXQ * 4); const ix = new Uint32Array(MAXQ * 6); for (let i = 0; i < MAXQ; i++) ix.set([i * 4, i * 4 + 1, i * 4 + 2, i * 4 + 1, i * 4 + 3, i * 4 + 2], i * 6);
    g.setAttribute('position', new THREE.BufferAttribute(this.p, 3).setUsage(THREE.DynamicDrawUsage)); g.setAttribute('al', new THREE.BufferAttribute(this.a, 1).setUsage(THREE.DynamicDrawUsage)); g.setIndex(new THREE.BufferAttribute(ix, 1));
    this.mesh = new THREE.Mesh(g, new THREE.ShaderMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -6, polygonOffsetUnits: -6, vertexShader: '#include <common>\n#include <logdepthbuf_pars_vertex>\nattribute float al; varying float v; void main(){ v = al; gl_Position = projectionMatrix*modelViewMatrix*vec4(position,1.);\n#include <logdepthbuf_vertex>\n}', fragmentShader: '#include <common>\n#include <logdepthbuf_pars_fragment>\nvarying float v; void main(){\n#include <logdepthbuf_fragment>\ngl_FragColor = vec4(.015,.015,.018,v); }' }));
    this.mesh.frustumCulled = false; this.mesh.renderOrder = 1; this.d.scene.add(this.mesh);
    const el = this.el = document.createElement('div'); el.id = 'od-tyres'; el.innerHTML = '<i></i><i></i><i></i><i></i><b></b>'; document.body.appendChild(el); this.c = [...el.querySelectorAll('i')]; this.lab = el.querySelector('b');
  }
  update(dt) {
    const d = this.d, ph = d.physics, car = d.form === 'car' && !d.boatMode; let smax = 0;
    if (car) for (let i = 0; i < 4; i++) {
      const w = ph.wheels[i], sl = w.grounded && !w.detached ? Math.max(0, Math.abs(w.slipRatio || 0) * 1.6 - 0.18) * Math.min(1, ph.speedMps / 3 + Math.abs(w.omega) / 40) + Math.max(0, Math.abs(w.slipAngleDeg || 0) - 7) / 16 * Math.min(1, ph.speedMps / 5) : 0; smax = Math.max(smax, sl);
      if (sl > 0.18 && w.contactPoint) { const n = w._surfaceNormal || { x: 0, y: 1, z: 0 }, c = w.contactPoint, hw = ph.wheelRadius > 0.6 ? 0.42 : 0.14, r = new THREE.Vector3(1, 0, 0).applyQuaternion(ph.quaternion), L = this.last[i], A = Math.min(0.75, sl * 0.8), pt = [c.x - r.x * hw + n.x * 0.03, c.y - r.y * hw + n.y * 0.03, c.z - r.z * hw + n.z * 0.03, c.x + r.x * hw + n.x * 0.03, c.y + r.y * hw + n.y * 0.03, c.z + r.z * hw + n.z * 0.03];
        if (L) { const q = (pt[0] - L.pt[0]) ** 2 + (pt[2] - L.pt[2]) ** 2; if (q > 0.09) { if (q < 25) { const k = this.n % MAXQ; this.p.set(L.pt, k * 12); this.p.set(pt, k * 12 + 6); this.a.set([L.A, L.A, A, A], k * 4); this.n++; this.dirty = true; for (let f = 1; f < 40; f++) { const o = ((k + f) % MAXQ) * 4; for (let j = 0; j < 4; j++) this.a[o + j] = Math.min(this.a[o + j], f / 60); } } this.last[i] = { pt, A }; } } else this.last[i] = { pt, A: 0 };
      } else this.last[i] = null;
    }
    if (this.dirty) { this.dirty = false; this.mesh.geometry.attributes.position.needsUpdate = this.mesh.geometry.attributes.al.needsUpdate = true; }
    this.slip = smax;
    // slipstream: the hole in the air behind a car, strongest 4-10 m back, gone by 32 m
    let dr = 0; if (car && ph.speedMps > 18) { const f = new THREE.Vector3(0, 0, -1).applyQuaternion(ph.quaternion), P = ph.position; for (const o of this.od.others()) { const dx = o.x - P.x, dz = o.z - P.z, a = dx * f.x + dz * f.z, s = Math.abs(dx * f.z - dz * f.x); if (a > 3 && a < 32 && s < 2.4 && Math.abs(o.y - P.y) < 3) dr = Math.max(dr, (1 - Math.max(0, a - 8) / 24) * (1 - s / 2.4)); } }
    ph.draft += (dr - ph.draft) * Math.min(1, dt * 4); if (ph.draft > 0.4) this.od.combo.add('SLIPSTREAM', dt * 60, true);
    this.ui = (this.ui || 0) + dt; if (this.ui > 0.2) { this.ui = 0; this.el.classList.toggle('on', car && !this.od.busy); if (car) { let hot = 0; ph.wheels.forEach((w, i) => { const t = w.temp ?? 60; hot = Math.max(hot, t); const h = t < 65 ? 205 : t < 110 ? 140 : Math.max(0, 60 - (t - 110) * 0.9); this.c[i].style.background = `hsl(${h} 85% ${t < 65 ? 55 : 48}%)`; }); this.lab.textContent = ph.draft > 0.25 ? 'SLIPSTREAM' : hot > 125 ? 'TYRES HOT' : `${Math.round(hot)}°C`; } }
  }
}
