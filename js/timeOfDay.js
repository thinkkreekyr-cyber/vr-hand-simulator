import * as THREE from 'three';

/**
 * Time of day for the driving world: 'day' | 'golden' (the original dusk look) | 'night'.
 * Changes the sky, sun/moon light, fog and exposure, and scales every glowing material so the
 * city windows, neon, signs and lamps pop at night (and calm down by day). No new lights are added.
 */
const MODES = {
  day: {
    sun: [0.35, 0.82, -0.45], sunColor: '#fff7ea', sunI: 2.6, hemiSky: '#dbeafe', hemiGround: '#4d5a3a', hemiI: 1.25, fillI: 0.45,
    bg: '#8fb8ea', fog: '#b9cde6', fogD: 0.00012, exposure: 1.05, glow: 0.45, dayK: 1, nightK: 0, stars: 0, env: 1.0,
  },
  golden: {
    sun: [-0.55, 0.16, -0.82], sunColor: '#ffd9b0', sunI: 2.05, hemiSky: '#bcd2ff', hemiGround: '#2f3b22', hemiI: 1.08, fillI: 0.55,
    bg: '#3a3f63', fog: '#4b4a66', fogD: 0.00019, exposure: 1.12, glow: 1, dayK: 0, nightK: 0, stars: 0.8, env: 1.0,
  },
  night: {
    sun: [0.3, 0.55, 0.6], sunColor: '#9fb6ff', sunI: 0.22, hemiSky: '#2a3d66', hemiGround: '#05070c', hemiI: 0.2, fillI: 0.05,
    bg: '#070a14', fog: '#0b1020', fogD: 0.00026, exposure: 0.9, glow: 3.2, dayK: 0, nightK: 1, stars: 1, env: 0.18,
  },
};
export const TIME_LABELS = { day: 'Day', golden: 'Golden Hour', night: 'Neon Night' };

export function applyTimeOfDay(driving, mode) {
  const m = MODES[mode] || MODES.golden;
  const scene = driving.scene, t = driving.facility?.terrain;
  const sunDir = new THREE.Vector3(...m.sun).normalize();
  if (t?.sunDir) t.sunDir.copy(sunDir); // the sky shader holds this same vector
  const u = t?.skyMesh?.material?.uniforms;
  if (u) { u.dayK.value = m.dayK; u.nightK.value = m.nightK; }
  if (t?.skyStars) { t.skyStars.material.opacity = m.stars; t.skyStars.visible = m.stars > 0; }
  scene.background = new THREE.Color(m.bg);
  scene.environmentIntensity = m.env; // reflections dim at night too
  if (scene.fog) { scene.fog.color.set(m.fog); scene.fog.density = m.fogD; }
  const life = driving.worldLife || driving.life;
  if (life) life._fog0 = m.fogD; // altitude haze fades from the new base density
  scene.traverse((o) => {
    if (o.isDirectionalLight) {
      if (o.intensity > 1.0 || o.userData.todSun) { o.userData.todSun = true; o.color.set(m.sunColor); o.intensity = m.sunI; o.position.copy(sunDir).multiplyScalar(260); }
      else { o.userData.todFill = true; o.intensity = m.fillI; }
    } else if (o.isHemisphereLight) { o.color.set(m.hemiSky); o.groundColor.set(m.hemiGround); o.intensity = m.hemiI; }
    const mats = o.material ? (Array.isArray(o.material) ? o.material : [o.material]) : [];
    for (const mt of mats) {
      if (mt.emissive && mt.emissiveIntensity > 0 && mt.emissive.getHex() !== 0) {
        mt.userData.todGlow ??= mt.emissiveIntensity;
        mt.emissiveIntensity = mt.userData.todGlow * m.glow;
      }
    }
  });
  const r = driving.renderer || driving.envRenderer;
  if (r) r.toneMappingExposure = m.exposure;
  // Headlights on after dark.
  if (mode === 'night' && driving.headlightMode === 'off') driving.toggleHeadlights?.();
  driving.timeOfDay = mode;
  return TIME_LABELS[mode] || mode;
}
