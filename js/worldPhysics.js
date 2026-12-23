/**
 * World-wide physical conditions shared by every simulation (car, jet, mecha, loose parts, props, traffic).
 * Change a number here and everything that falls, slides or flies feels it.
 */
export const WORLD = {
  g: 9.81,        // m/s^2
  time: 1,        // time scale (slow motion < 1)
  wet: 0,         // 0 dry .. 1 standing water
  snow: 0,        // 0 .. 1 packed snow
  wind: { x: 0, y: 0, z: 0 },  // steady wind, m/s
  vortex: null,   // tornado: { x, z, core, vmax } (Rankine vortex)
};

/** Grip multiplier for a tyre at this speed. Wet roads lose ~30 %; past the aquaplaning speed the tyre lifts off
 *  the road on a film of water (Horne: V = 9 * sqrt(psi) knots, ~26 m/s at 32 psi). */
export function weatherGrip(speed) {
  if (!WORLD.wet && !WORLD.snow) return 1;
  let k = 1 - 0.3 * WORLD.wet;
  if (WORLD.wet > 0.35) {
    const film = (WORLD.wet - 0.35) / 0.65, over = Math.max(0, Math.min(1, (speed - 26) / 40));
    k *= 1 - 0.5 * film * over;
  }
  return k * (1 - 0.6 * WORLD.snow);
}

/** Local wind (steady + tornado) at a point. Rankine vortex: solid-body rotation inside the core, 1/r outside. */
export function windAt(x, y, z, out) {
  out.x = WORLD.wind.x; out.y = WORLD.wind.y; out.z = WORLD.wind.z;
  const t = WORLD.vortex;
  if (t) {
    const dx = x - t.x, dz = z - t.z, r = Math.hypot(dx, dz) || 0.01;
    if (r < t.core * 14) {
      const v = r < t.core ? t.vmax * r / t.core : t.vmax * t.core / r;
      const fade = Math.max(0, 1 - Math.max(0, y) / 260) * (1 - Math.min(1, r / (t.core * 14)) ** 4);
      const nx = dx / r, nz = dz / r;
      out.x += (-nz * v - nx * v * 0.45) * fade;           // swirl + inflow
      out.z += (nx * v - nz * v * 0.45) * fade;
      out.y += (r < t.core * 2.2 ? t.vmax * 0.75 * (1 - r / (t.core * 2.2)) : 0) * fade; // updraft near the core
    }
  }
  return out;
}
export const windy = () => !!(WORLD.vortex || WORLD.wind.x || WORLD.wind.z || WORLD.wind.y);
