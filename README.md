# VR Hand Simulator, Sandwich Kitchen & 5.6 km Proving Grounds Driving Simulator

A standalone, zero-build client-side 3D WebGL application combining:
- **Mode 1 — Free-Space 5-Finger Hand Sandbox (Cube `01` on Table + Left-Wall Sandwich Bar)**: defaults to the interactive **Cube `01` on the center wooden table**, with the physical **Sandwich-Making Mini-Game** (`cannon-es`) mounted on the **Left Wall** (`Sandwich Wall` ↔ `Table Cube` toggle), single-camera 21-landmark articulated 5-finger hands (unclamped splay, Swing-Twist forearm/wrist rotation, pinhole Z-depth + 1€ filter), and **Thumb + Index ONLY Pinch-to-Orbit Camera**.
- **Mode 2 — Tri-Form 5.6 km Proving Grounds Simulator (`Car ↔ 6-DOF Aerodynamic Jet ↔ Bipedal Transformer Mecha`)**: **Joy-Con + Keyboard ONLY** (zero webcam overhead for locked 120 FPS), **1.2-second multi-stage mechanical skeletal transformation (`V` / `Tab` / Joy-Con `+`)** at any speed, **Real 6-DOF Jet Aerodynamics** ($L, D, T, W$, $18^\circ$ stall physics, asymmetric wing-loss drag, retractable `G` landing gear & SVG Artificial Horizon Flight HUD), **Bipedal Mecha Mode** (multi-gait Walk/Run/Sprint/Dash/Jump/Double-Jump/Hover Thrusters, Ground-Pound Shockwave & 2-foot terrain-adaptive IK on 30° banked speedways), **default $\mu = 1.00$**, **zero-slip lateral grip**, **weight-coupled rollover (1,000–10,000 lbs)**, **Omni-Planar 6-Plane 51-Part Collision Destruction** with **clean ring-free levitating self-reassembly**, **Described Live Vehicle Customs (Sections 1–10)**, and **Chase Speedometer / Jet Flight HUD**.

**Live Deployment (GitHub Pages):** [https://thinkkreekyr-cyber.github.io/vr-hand-simulator/](https://thinkkreekyr-cyber.github.io/vr-hand-simulator/)

---

## World Facilities & Districts (5.6 km × 5.6 km, Default $\mu = 1.00$)

- **Central Hub & Bidirectional Clothoid Loop-de-Loops**: Standard **25 m Radius Loop** (`50 m` tall) and Giant **40 m Radius High-Speed Loop** (`80 m` tall) with `14 m` wide decks, `4 m` helical lane gap, truss support columns to `y = 0`, solid exterior shells with zero ground-level invisible barriers, and symmetric `-0.05 m` flush clothoid aprons verified in BOTH **South→North** and **North→South** directions.
- **East Artery → 4.0 km Professional Banked Elliptical Superspeedway**: Two `1,000 m` straightaways + two 180° turns with progressive **`0° → 11.5° → 21.4° → 30.0°`** banking, outer structural piers to `y = 0`, SAFER walls, parallel Pit Lane, Start/Finish **Automatic Lap Timer**, and animated flags.
- **North Artery → Multi-Level Mountain Touge, Canyon Suspension Bridge (+26 m), Summit Turnaround Plaza (+56 m) & Flush Runaway Escape Ramps**: Elevated viaduct with constant `24 m` perpendicular deck width across all hairpins, floor support columns (`y = 0`), continuous perpendicular steel guardrails, elevated `+56 m` Summit Plaza with perimeter guardrail and gantry sign, and flush-connected uphill loose-gravel Runaway Truck Escape Ramps (`μ = 0.45`, `crr = 0.16`) — true multi-level deck collision (`sampleSupportSurface`) so the open terrain beneath has zero invisible barriers.
- **West Artery → 8 Parallel Multi-Friction Lanes (`0.01–10.00`), Guardrailed Mega-Jumps & 4.8 km Salt Flat**:
  - 8 side-by-side 640 m lanes: `0.01` Cryo Black Ice, `0.15` Wet Oil/Tile, `0.45` Loose Gravel/Dirt, `1.00` Public Asphalt, `1.50` High-Grip Tarmac, `2.50` Racing Slick, `5.00` Polymer Grip, and `10.00` **Neon-Gold Carbon-Hex Super-Grip Zone**.
  - Graduated **`15° / 25° / 35°` Mega-Jumps** with steel side guardrails, floor support columns (`y = 0`), matched landing aprons, `15 m` distance markers & instant **Jump Distance / Peak Height / Airtime HUD Popup**; offset moguls, washboards, guardrailed `20°/30°/40°` hill climbs, and a **4.8 km Laser-Flat Top-Speed Salt Flat**.
- **South Artery → Gymkhana Slalom Arena & Multi-Level Cloverleaf Overpass**: `50 m` / `100 m` concentric skidpads, auto-reset slalom corridor, figure-8, and a solid `8.5 m` elevated Cloverleaf Overpass with guardrails and floor columns supporting simultaneous overpass & underpass traffic.
- **Stunt Fun & Interactive Landmarks**: **`Shift` Nitrous Boost (`NOS`)** with twin clean blue emissive flames (zero smoke) and live recharging gauge, **7 glowing Speed-Boost Pads** (`+150 PTS`), **8 Giant Floating Stunt Sky-Rings** (`+500 PTS`), **20 Giant 3.6 m Physics Bowling Pins** (`+100 PTS/pin`, auto-resetting), 6 live glowing LED **Speed-Trap Radar Gantries**, working High/Low Beam Headlights (`L`), brake lights, white reverse lights, and blinking amber turn signals (`Z`/`X`).

---

## Controls Quick Reference

| Control Mode | Mode 1: Hand Sandbox & Sandwich Kitchen | Mode 2: Proving Grounds Driving Simulator |
| :--- | :--- | :--- |
| **Camera (Mode 1 Only)** | Full 5-finger articulated tracking, unclamped splay/rotation, pinhole Z-depth; defaults to Cube `01` on table with **Left-Wall Sandwich Bar** toggle; **Thumb + Index ONLY Pinch-to-Orbit** (middle/ring/pinky extended) | *(Removed from Driving Sim for locked 120 FPS)* |
| **Nintendo Switch (Bluetooth + User-Relative IMU)** | L/R Sticks move X/Z · `ZL`/`ZR` grab · WebHID IMU drives forearm/wrist 3D rotation | **User-Relative Roll ($\phi$)** = Car Steering / Jet Aileron Roll · **Pitch ($\theta$)** = Car Camera Pitch / Jet Elevator Pitch · **Yaw ($\psi$)** = Car Head-Look / Jet Rudder Yaw · **`+` (Plus)** Transform (`Car ↔ Jet ↔ Mecha`) · `ZR/R` Gas/Afterburner · `ZL/L` Brake/Airbrake · `A` Handbrake/Mecha Jump-Hover · `Y` Reverse/Jet Gear · `B/−` Flip · `D-Left` Reassemble · `L3/R3` Zero |
| **Keyboard (Order-Independent Zero-Drop)** | Left: `WASD`/`QE` + `Space`/`F` Grab (`G` Lock) + `Z`/`X` Roll · Right: `IJKL`/`UO` + `Enter`/`H` | **`V` / `Tab` Transform (`Car ↔ Jet ↔ Mecha`)** · **Car:** `WASD`, `Q/E` Gear −/+, `Shift` NOS, `Space` Drift · **Jet:** `W/S` Pitch, `A/D` Roll, `Q/E` Rudder, `Shift` 150% Afterburner, `G` Landing Gear, `B` Airbrake · **Mecha:** `WASD` Move (`Alt` Walk), `Shift` Sprint, `Space` Jump/Double-Jump/Hold Hover, `Ctrl`/`C` Dash · **Global:** `H` Ring-Free Reassemble · `T` Customs · `L` Lights · `R` Flip · `Shift+R` Spawn · `ESC` Menu |

---

## Local Development & GitHub Pages Deployment

No build step required locally (native ES modules + importmap):

```bash
python3 server.py 8080 --open
```

Vite production config (`vite.config.js` with `base: '/vr-hand-simulator/'`) and GitHub Actions Pages deployment workflow (`.github/workflows/deploy.yml`) are included so pushing to `main` publishes automatically to GitHub Pages with zero broken asset paths.

Open `http://localhost:8080` in Chrome or Edge (recommended for WebHID Nintendo Switch Joy-Con 6-axis IMU support).
