import * as THREE from 'three';
import { WORLD } from './worldPhysics.js';

/**
 * Weather with consequences: rain wets the road over ~20 s (grip falls, tyres aquaplane at speed, asphalt gets
 * shiny), snow is slick, storms bring gusts and lightning, and the tornado is a real wind field (Rankine vortex)
 * that pulls on cars, traffic, loose parts and props.
 */
export const WEATHER = {
  clear: { label: 'Clear', rain: 0, snow: 0, wind: 0 }, rain: { label: 'Rain', rain: 0.7, snow: 0, wind: 4 }, storm: { label: 'Storm', rain: 1, snow: 0, wind: 13, bolt: 1 },
  snow: { label: 'Snow', rain: 0, snow: 1, wind: 3 }, tornado: { label: 'Tornado', rain: 0.35, snow: 0, wind: 9, bolt: 0.5, twist: 1 },
};
const N = 2600;

export class Weather {
  constructor(od) {
    this.od = od; this.d = od.d; this.mode = 'clear'; this.k = { rain: 0, snow: 0, wind: 0 }; this.gust = 0; this.next = 4; this.flash = 0;
    const pos = new Float32Array(N * 6), sd = new Float32Array(N * 8), i4 = N * 2; let p = 0, q = 0;
    for (let i = 0; i < N; i++) { const a = Math.random(), b = Math.random(), c = Math.random(), e = Math.random(); for (let k = 0; k < 2; k++) { pos[p++] = 0; pos[p++] = k; pos[p++] = 0; sd[q++] = a; sd[q++] = b; sd[q++] = c; sd[q++] = e; } }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setAttribute('seed', new THREE.BufferAttribute(sd, 4)); g.setDrawRange(0, i4);
    const vs = (body) => `#include <common>\n#include <logdepthbuf_pars_vertex>\nattribute vec4 seed; uniform float t, k; uniform vec3 cam, wind, camV; varying float a;\nvoid main(){\n${body}\n}`;
    const fs = (c) => `#include <common>\n#include <logdepthbuf_pars_fragment>\nvarying float a;\nvoid main(){\n#include <logdepthbuf_fragment>\n${c}\n}`;
    this.u = { t: { value: 0 }, k: { value: 0 }, cam: { value: new THREE.Vector3() }, wind: { value: new THREE.Vector3() }, camV: { value: new THREE.Vector3() }, col: { value: 1 } };
    // each drop falls through a 60 m box that wraps around the camera; its streak is its real velocity over 1/40 s
    this.rainM = new THREE.LineSegments(g, new THREE.ShaderMaterial({ uniforms: this.u, transparent: true, depthWrite: false,
      vertexShader: vs('vec3 v = vec3(wind.x, -24.0 - 6.0*seed.w, wind.z); vec3 b = vec3(60.,34.,60.); vec3 q = seed.xyz*b + v*t; q = mod(q - cam, b) - b*0.5; q += position.y * (v - camV) * 0.024; a = step(seed.w, k) * smoothstep(30., 18., length(q.xz)); gl_Position = projectionMatrix * viewMatrix * vec4(q + cam, 1.0);\n#include <logdepthbuf_vertex>'), fragmentShader: fs('gl_FragColor = vec4(.72,.8,.92, a*.62);') }));
    const sg = new THREE.BufferGeometry(); sg.setAttribute('position', new THREE.BufferAttribute(new Float32Array(N * 3), 3)); const s1 = new Float32Array(N * 4); for (let i = 0; i < s1.length; i++) s1[i] = Math.random(); sg.setAttribute('seed', new THREE.BufferAttribute(s1, 4));
    this.snowM = new THREE.Points(sg, new THREE.ShaderMaterial({ uniforms: this.u, transparent: true, depthWrite: false,
      vertexShader: vs('vec3 v = vec3(wind.x, -2.2 - 1.6*seed.w, wind.z); vec3 b = vec3(50.,28.,50.); vec3 q = seed.xyz*b + v*t + vec3(sin(t*1.3+seed.x*40.), 0., cos(t+seed.z*40.))*.7; q = mod(q - cam, b) - b*0.5; a = step(seed.w, k) * smoothstep(25., 14., length(q.xz)); vec4 mv = viewMatrix * vec4(q + cam, 1.0); gl_Position = projectionMatrix * mv; gl_PointSize = clamp(60.0 / -mv.z, 1.6, 11.0);\n#include <logdepthbuf_vertex>'), fragmentShader: fs('vec2 c = gl_PointCoord - .5; gl_FragColor = vec4(.96,.98,1., a * smoothstep(.5,.15,length(c)) * .85);') }));
    for (const m of [this.rainM, this.snowM]) { m.frustumCulled = false; m.visible = false; m.renderOrder = 5; this.d.scene.add(m); }
    // tornado funnel: nested spinning shells with a noise shader
    const f = this.funnel = new THREE.Group(); f.visible = false; f.frustumCulled = false; this.fu = { t: this.u.t };
    const prof = []; for (let i = 0; i <= 30; i++) { const y = i / 30; prof.push(new THREE.Vector2(7 + 52 * y ** 1.9 + 5 * Math.exp(-y * 14), y * 240)); }
    for (let i = 0; i < 3; i++) { const m = new THREE.Mesh(new THREE.LatheGeometry(prof.map((v) => new THREE.Vector2(v.x * (1 - i * 0.24), v.y)), 48), new THREE.ShaderMaterial({ uniforms: { t: this.u.t, s: { value: 1 + i * 0.5 } }, transparent: true, depthWrite: false, side: THREE.DoubleSide,
      vertexShader: '#include <common>\n#include <logdepthbuf_pars_vertex>\nuniform float t; varying vec2 w; void main(){ w = uv; vec3 p = position; float h = p.y/240.; p.x += sin(t*.7+h*5.)*14.*h; p.z += cos(t*.55+h*4.)*14.*h; gl_Position = projectionMatrix*modelViewMatrix*vec4(p,1.);\n#include <logdepthbuf_vertex>\n}',
      fragmentShader: `#include <common>\n#include <logdepthbuf_pars_fragment>\nuniform float t, s; varying vec2 w; float h(vec2 a){return fract(sin(dot(a,vec2(127.1,311.7)))*43758.5453);} float n(vec2 a){vec2 i=floor(a),f=fract(a);f=f*f*(3.-2.*f);float W=24.;return mix(mix(h(mod(i,vec2(W,999.))),h(mod(i+vec2(1,0),vec2(W,999.))),f.x),mix(h(mod(i+vec2(0,1),vec2(W,999.))),h(mod(i+vec2(1,1),vec2(W,999.))),f.x),f.y);}\nvoid main(){\n#include <logdepthbuf_fragment>\nvec2 q = vec2(fract(w.x - t*.32*s - w.y*1.3)*24., w.y*17. - t*1.4); float a = n(q)*.6 + n(vec2(mod(q.x*2.,24.), q.y*2.3))*.4; float d = smoothstep(.22,.75,a); gl_FragColor = vec4(mix(vec3(.20,.21,.24), vec3(.46,.47,.52), a), d*.62*smoothstep(1.,.75,w.y));\n#include <tonemapping_fragment>\n#include <colorspace_fragment>\n}` })); m.frustumCulled = false; m.renderOrder = 4; f.add(m); }
    // debris circling the funnel
    this.deb = new THREE.InstancedMesh(new THREE.BoxGeometry(1.1, 0.25, 0.7), new THREE.MeshStandardMaterial({ color: '#57493b', roughness: 1 }), 90); this.deb.frustumCulled = false; this.debS = Array.from({ length: 90 }, () => ({ a: Math.random() * 6.28, r: 8 + Math.random() * 34, y: Math.random() * 90, w: 0.6 + Math.random() })); f.add(this.deb); this.o = new THREE.Object3D(); this.d.scene.add(f);
    // lightning
    const bg = new THREE.BufferGeometry(); bg.setAttribute('position', new THREE.BufferAttribute(new Float32Array(3 * 120), 3)); this.bolt = new THREE.LineSegments(bg, new THREE.LineBasicMaterial({ color: '#dbeafe', transparent: true })); this.bolt.frustumCulled = false; this.bolt.visible = false; this.d.scene.add(this.bolt);
  }

  /** Snow settles on everything that faces the sky (added the first time it snows). */
  _snowable() {
    if (this.sk) return; const sk = this.sk = { value: 0 }, seen = new Set(), rig = this.d.rig;
    this.d.scene.traverse((o) => { const m = o.material; if (!o.isMesh || !m || Array.isArray(m) || seen.has(m) || !m.isMeshStandardMaterial || m.isMeshPhysicalMaterial || m.transparent || m.flatShading || m.roughness < 0.55 || m.metalness > 0.45) return; seen.add(m); const own = (k) => (Object.prototype.hasOwnProperty.call(m, k) ? m[k].bind(m) : null), prev = own('onBeforeCompile'), pk = own('customProgramCacheKey'), id = prev ? `${pk ? pk() : m.uuid}` : ''; for (let q = o; q; q = q.parent) if (q === rig) return;
      m.onBeforeCompile = (s, r) => { prev?.(s, r); s.uniforms.snowK = sk; s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nuniform float snowK;').replace('#include <color_fragment>', '#include <color_fragment>\nif (snowK > 0.0) { float up = inverseTransformDirection(normalize(vNormal), viewMatrix).y; diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.80,.85,.92), snowK * .86 * smoothstep(.45, .8, up)); }'); }; m.customProgramCacheKey = () => `snow${id}`; m.needsUpdate = true; });
  }
  /** Sky, haze and light follow the weather. */
  _mood(k) {
    const u = this.d.facility.terrain?.skyMesh?.material.uniforms, f = this.d.scene.fog, L = this.d.life, tod = this.d.timeOfDay || 'golden'; const o = Math.min(1, k.rain * 1.05 + k.snow * 0.8) * (1 - (L?.space || 0)); if (u?.storm) { u.storm.value = o; u.flash.value = Math.max(0, this.flash) * (this.od.reduceFlash ? 0.12 : 0.8); }
    if (f && L) { if (this._ft !== tod) { this._ft = tod; this.fd = L._fog0 ?? f.density; this.fc = f.color.clone(); } L._fog0 = this.fd * (1 + 5 * o); f.color.copy(this.fc).lerp(this._gc ||= new THREE.Color(), o); this._gc.setRGB(0.15, 0.165, 0.19).multiplyScalar(tod === 'night' ? 0.2 : 1); }
    const st = this.d.facility.terrain?.skyStars; if (st) st.visible = o < 0.4 && st.material.opacity > 0; if (this.sk) this.sk.value = WORLD.snow;
  }

  set(mode) { if (!WEATHER[mode]) return; this.mode = mode; if (mode === 'snow') this._snowable(); if (mode === 'tornado') { const P = this.d.physics.position, a = Math.random() * 6.28; this.tw = { x: P.x + Math.cos(a) * 420, z: P.z + Math.sin(a) * 420, h: a + Math.PI, v: 0 }; } }

  _asphalt() { // dark, rough ground materials get a wet sheen
    this.road = []; const seen = new Set(), hsl = {};
    this.d.scene.traverse((o) => { const m = o.material; if (!m || Array.isArray(m) || seen.has(m) || !m.isMeshStandardMaterial || m.transparent || m.vertexColors || (m.metalness || 0) > 0.3 || (m.roughness ?? 0) < 0.8) return; seen.add(m); m.color.getHSL(hsl); if (m.map || (hsl.s < 0.3 && hsl.l < 0.35)) this.road.push([m, m.roughness, m.envMapIntensity ?? 1]); });
  }

  update(dt) {
    const w = WEATHER[this.mode], k = this.k, sp = this.d.life?.space || 0, P = this.d.physics.position, cam = this.d.camera; this.t = (this.t || 0) + dt;
    k.rain += Math.sign(w.rain - k.rain) * Math.min(Math.abs(w.rain - k.rain), dt * 0.35); k.snow += Math.sign(w.snow - k.snow) * Math.min(Math.abs(w.snow - k.snow), dt * 0.3); k.wind += (w.wind - k.wind) * Math.min(1, dt * 0.4);
    const idle = this.mode === 'clear' && k.rain < 0.01 && k.snow < 0.01 && k.wind < 0.15 && WORLD.wet < 0.01 && WORLD.snow < 0.01;
    if (idle) { if (!this.idle) { this.idle = true; WORLD.wet = WORLD.snow = 0; WORLD.wind.x = WORLD.wind.z = 0; WORLD.vortex = null; this.rainM.visible = this.snowM.visible = this.funnel.visible = this.bolt.visible = false; this._sheen(0); this._light(1); this._mood({ rain: 0, snow: 0 }); } return; }
    this.idle = false; this._mood(k);
    WORLD.wet += Math.sign(k.rain - WORLD.wet) * Math.min(Math.abs(k.rain - WORLD.wet), dt * (k.rain > WORLD.wet ? 0.05 : 0.025)); WORLD.snow += Math.sign(k.snow - WORLD.snow) * Math.min(Math.abs(k.snow - WORLD.snow), dt * 0.05);
    this.gust = 0.6 + 0.4 * Math.sin(this.t * 0.7) * Math.sin(this.t * 0.23 + 1) + (k.wind > 9 ? 0.5 * Math.max(0, Math.sin(this.t * 1.9) * Math.sin(this.t * 0.41)) : 0); const wa = this.t * 0.03, ws = k.wind * this.gust * (1 - sp); WORLD.wind.x = Math.cos(wa) * ws; WORLD.wind.z = Math.sin(wa) * ws;
    const c = this.u.cam.value, cp = cam.getWorldPosition(this._cp ||= new THREE.Vector3()); if (dt > 0) this.u.camV.value.copy(cp).sub(c).divideScalar(dt).clampLength(0, 90); c.copy(cp); this.u.t.value = this.t % 1000; this.u.wind.value.set(WORLD.wind.x, 0, WORLD.wind.z); this.u.k.value = Math.max(k.rain, k.snow) * (1 - sp) * (this.od.quality?.fx ?? 1);
    this.rainM.visible = k.rain > 0.02 && sp < 0.9; this.snowM.visible = k.snow > 0.02 && sp < 0.9;
    if ((this._st = (this._st || 0) + dt) > 0.3) { this._st = 0; this._sheen(WORLD.wet); this._light(1 - 0.45 * k.rain - 0.12 * k.snow); }
    // tornado walks towards the player's area, wandering
    if (w.twist && this.tw) { const T = this.tw, to = Math.atan2(P.z - T.z, P.x - T.x), df = Math.atan2(Math.sin(to - T.h), Math.cos(to - T.h)); T.h += (df * 0.9 + Math.sin(this.t * 0.4) * 0.55) * dt; T.v = Math.min(1, T.v + dt * 0.25); T.x += Math.cos(T.h) * 11 * dt; T.z += Math.sin(T.h) * 11 * dt; }
    else if (this.tw) { this.tw.v -= dt * 0.4; if (this.tw.v <= 0) this.tw = null; }
    if (this.tw) { const T = this.tw; WORLD.vortex = { x: T.x, z: T.z, core: 14, vmax: 88 * T.v }; this.funnel.visible = true; this.funnel.position.set(T.x, this.d.facility._heightOnly(T.x, T.z), T.z); this.funnel.scale.setScalar(Math.max(0.05, T.v)); this.debS.forEach((s, i) => { s.a += dt * 62 / s.r * 0.6; s.y = (s.y + dt * 9 * s.w) % 100; const r = s.r * (0.6 + s.y / 90); this.o.position.set(Math.cos(s.a) * r, s.y, Math.sin(s.a) * r); this.o.rotation.set(s.a * 3, s.a * 2, s.a); this.o.updateMatrix(); this.deb.setMatrixAt(i, this.o.matrix); }); this.deb.instanceMatrix.needsUpdate = true; if (Math.hypot(P.x - T.x, P.z - T.z) < 16 && P.y > 12) this.od.stat('tornado'); } else { WORLD.vortex = null; this.funnel.visible = false; }
    // lightning
    if (w.bolt && k.rain > 0.3 && (this.next -= dt) < 0) { this.next = (3 + Math.random() * 9) / w.bolt; this._strike(P); }
    if (this.flash > 0) { this.flash -= dt * 3.5; this.bolt.visible = this.flash > 0.35; this.bolt.material.opacity = Math.max(0, this.flash); if (this.hemi) this.hemi.intensity = this.hemi0 * (1 - 0.45 * k.rain) + Math.max(0, this.flash) * 3 * (this.od.reduceFlash ? 0.15 : 1); }
  }

  _strike(P) { const a = Math.random() * 6.28, r = 60 + Math.random() * 420, x = P.x + Math.cos(a) * r, z = P.z + Math.sin(a) * r, y = this.d.facility._heightOnly(x, z), p = this.bolt.geometry.attributes.position; let cx = x + (Math.random() - 0.5) * 60, cy = 420, cz = z + (Math.random() - 0.5) * 60; const n = 60; for (let i = 0; i < n; i++) { p.setXYZ(i * 2, cx, cy, cz); const u = (i + 1) / n; cx += (x - cx) * u * 0.4 + (Math.random() - 0.5) * 14 * (1 - u); cz += (z - cz) * u * 0.4 + (Math.random() - 0.5) * 14 * (1 - u); cy = 420 + (y - 420) * u; p.setXYZ(i * 2 + 1, cx, cy, cz); } p.needsUpdate = true; this.flash = 1; this.od.audio?.fx('thunder', { gain: Math.max(0.2, 1 - r / 600) }); if (r < 110) this.od.shake(0.4); }
  _sheen(w) { if (!this.road) this._asphalt(); for (const [m, r, e] of this.road) { m.roughness = r * (1 - 0.62 * w); m.envMapIntensity = e * (1 + 1.6 * w); } }
  _light(k) { if (!this.hemi) { this.d.scene.traverse((o) => { if (o.isHemisphereLight) this.hemi = o; if (o.isDirectionalLight && (o.intensity > 1 || o.userData.todSun)) this.sun = o; }); } const tod = this.d.timeOfDay || "golden"; if (this._base !== tod) { this._base = tod; this.hemi0 = this.hemi?.intensity ?? 1; this.sun0 = this.sun?.intensity ?? 1; this._k = 1; } if (this.hemi) this.hemi.intensity = this.hemi0 * k; if (this.sun) this.sun.intensity = this.sun0 * Math.max(0.12, k * k * k); }
}
