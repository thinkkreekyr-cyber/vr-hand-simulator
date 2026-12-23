import * as THREE from 'three';
import { store } from './scoring.js';

/** Graphics quality. Auto keeps ~60 fps by changing the render resolution; the others hold a fixed look. Ultra adds bloom so lights really glow. */
export const LEVELS = { auto: ['Auto', 'Adjusts itself to hold 60 fps'], low: ['Low', 'Older laptops and phones'], medium: ['Medium', 'No surprises'], high: ['High', 'Full resolution, longer view'], ultra: ['Ultra', 'High plus glow and soft shadows'] };
const SET = { low: { pr: 0.7, shadow: false, cull: 0.55, fx: 0.35 }, medium: { pr: 1, shadow: true, cull: 0.85, fx: 0.7 }, high: { pr: 1.5, shadow: true, cull: 1.4, fx: 1 }, ultra: { pr: 2, shadow: true, cull: 1.8, fx: 1, bloom: true }, auto: { pr: 0, shadow: true, cull: 1, fx: 0.8 } };
export class Quality {
  constructor(od) { this.od = od; this.d = od.d; const s = store.get('quality', 'auto'); this.level = SET[s] ? s : 'auto'; this.fx = 0.8; }
  init(env) { this.env = env; this.set(this.level); }
  set(l) {
    if (!SET[l]) return; this.level = l; store.set('quality', l); const q = SET[l], r = this.d.renderer, e = this.env; this.fx = q.fx; this.cull = q.cull; this.d.cullScale = q.cull;
    if (e) { e.fixedQuality = !!q.pr; const pr = q.pr ? Math.min(q.pr, Math.max(1, window.devicePixelRatio || 1) * (l === 'low' ? 0.7 : 1)) : Math.min(window.devicePixelRatio || 1, 1); e.pixelScale = pr; r.setPixelRatio(pr); r.setSize(window.innerWidth, window.innerHeight, false); }
    this.d.scene.traverse((o) => { if (o.isDirectionalLight && (o.castShadow || o.userData.qShadow)) { o.userData.qShadow = true; o.castShadow = q.shadow; } }); this.bloom = !!q.bloom; if (this.bloom) this._composer(); else this._free();
  }
  async _composer() {
    if (this.comp || this.loading) return; this.loading = true;
    try { const B = 'three/addons/postprocessing/', [{ EffectComposer }, { RenderPass }, { UnrealBloomPass }, { OutputPass }] = await Promise.all([import(`${B}EffectComposer.js`), import(`${B}RenderPass.js`), import(`${B}UnrealBloomPass.js`), import(`${B}OutputPass.js`)]); if (!this.bloom) return; const r = this.d.renderer, s = r.getDrawingBufferSize(new THREE.Vector2()), rt = new THREE.WebGLRenderTarget(s.x, s.y, { type: THREE.HalfFloatType, samples: 4 }), c = new EffectComposer(r, rt); c.setPixelRatio(1); c.setSize(s.x, s.y); c.addPass(new RenderPass(this.d.scene, this.d.camera)); this.bp = new UnrealBloomPass(new THREE.Vector2(s.x / 2, s.y / 2), 0.32, 0.55, 1.05); c.addPass(this.bp); c.addPass(new OutputPass()); this.size = s; this.comp = c; } catch (e) { console.warn('bloom', e); this.bloom = false; } finally { this.loading = false; }
  }
  _free() { if (this.comp) { this.comp.dispose?.(); this.comp = null; } }
  draw(scene, cam) { const r = this.d.renderer; if (!this.comp || !this.bloom) return r.render(scene, cam); const s = r.getDrawingBufferSize(this._s ||= new THREE.Vector2()); if (s.x !== this.size.x || s.y !== this.size.y) { this.size.copy(s); this.comp.setSize(s.x, s.y); } this.bp.strength = this.d.timeOfDay === 'night' ? 0.5 : this.d.timeOfDay === 'day' ? 0.16 : 0.3; this.comp.render(); }
}
