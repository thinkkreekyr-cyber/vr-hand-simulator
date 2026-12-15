# VR Hand Simulator, Sandwich Shop & Tri-Form Proving Grounds / Boss Battle Arena

A standalone, zero-build client-side 3D WebGL application organized into **3 clean, isolated top-level tabs** sharing a single zero-leak `WebGLRenderer`:
- **Tab 1 — Proving Grounds & Boss Battle Arena (`Car ↔ 6-DOF Jet ↔ Bipedal Mecha`)**: **Joy-Con + Keyboard ONLY** (locked 120 FPS), **1.2 s Tri-Form transformation (`V` / `Tab`)**, **Deployable Tri-Form Laser Blasters (`F` / Left-Click / `Enter`)** & **Mecha Forearm-Folding 2.2 m Plasma Sword (`E` / Right-Click 3-hit combo)**, **250 m Hollow Boss Battle Arena (`OMEGA-TITAN MK-IV` Multi-Phase Siege Mech / Gunship + Tier 2+ Rematch)**, **Global Invisible-Wall Purge (`205/205` Physical Traversal Audit clear)**, **51-Part Omni-Planar 6-Plane Destruction** with **ring-free levitating self-reassembly**, and **Described Vehicle Customs (Sections 1–10)**.
- **Tab 2 — Hand-Tracking Sandbox Studio**: single-camera 21-landmark articulated 5-finger hands (unclamped splay, Swing-Twist forearm/wrist rotation, pinhole Z-depth + 1€ filter), interactive **Table Cube `01`**, **Thumb + Index ONLY Pinch-to-Orbit Camera**, and one-click link to the Sandwich Shop tab.
- **Tab 3 — Dedicated Sandwich Shop Customer Game**: full-screen 3D 5-finger Pinch-to-Orbit culinary game with physical ingredient prep station (`cannon-es`), **3-customer order queue**, **live patience timer bars**, **0–100% stacking accuracy scoring**, **combo streaks**, and **persistent Cash & Tip Wallet (`localStorage`)**.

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
- **South-East Arterial Boulevard → 250 m Hollow Boss Battle Arena (`OMEGA-TITAN MK-IV`)**: 4 wide open `36 m × 18 m` gates, open sky dome for Jet dogfights, perimeter strafing ramps, 8 multi-tiered jump platforms & catwalks (`y = 6.5 m` & `13.0 m`), 8 destructible cover pillars, 4 glowing Energy Recharge Pads, and a 3-phase colossal Siege Mech / Gunship Boss with 8 destructible armor plates, `2.5×` critical Shoulder/Chest Reactor Cores, staggered stun windows, Core Overload victory, and escalating Tier 2+ Rematch.
- **Global Physical Accessibility Audit (`Run Audit`)**: Programmatically sweeps 205 drive/walk/fly samples across all 7 structures (Central Hub, Bidirectional Loops, Hollow Speedway West Access Tunnel & Open Pit-Lane Stalls, North Touge / +26 m Canyon Bridge over & under / +56 m Summit, West Friction Lanes & Low-Flyover Mega-Jumps, Cloverleaf Overpass over & under, and Boss Arena gates/sky/platforms) with **zero invisible walls**.

---

## Controls Quick Reference

| Control Mode | Mode 1: Hand Sandbox & Sandwich Kitchen | Mode 2: Proving Grounds Driving Simulator |
| :--- | :--- | :--- |
| **Camera (Mode 1 Only)** | Full 5-finger articulated tracking, unclamped splay/rotation, pinhole Z-depth; defaults to Cube `01` on table with **Left-Wall Sandwich Bar** toggle; **Thumb + Index ONLY Pinch-to-Orbit** (middle/ring/pinky extended) | *(Removed from Driving Sim for locked 120 FPS)* |
| **Nintendo Switch (Bluetooth + User-Relative IMU)** | L/R Sticks move X/Z · `ZL`/`ZR` grab · WebHID IMU drives forearm/wrist 3D rotation | **User-Relative Roll ($\phi$)** = Car Steering / Jet Aileron Roll · **Pitch ($\theta$)** = Car Camera Pitch / Jet Elevator Pitch · **Yaw ($\psi$)** = Car Head-Look / Jet Rudder Yaw · **`+` (Plus)** Transform (`Car ↔ Jet ↔ Mecha`) · `ZR/R` Gas/Afterburner · `ZL/L` Brake/Airbrake · `A` Handbrake/Mecha Jump-Hover · `Y` Reverse/Jet Gear · `B/−` Flip · `D-Left` Reassemble · `L3/R3` Zero |
| **Keyboard (Order-Independent Zero-Drop)** | Left: `WASD`/`QE` + `Space`/`F` Grab (`G` Lock) + `Z`/`X` Roll · Right: `IJKL`/`UO` + `Enter`/`H` | **`V` / `Tab` Transform (`Car ↔ Jet ↔ Mecha`)** · **`F` Deploy/Stow Weapons** · **`Enter` / Left-Click Fire Laser Blasters** · **`E` / Right-Click Mecha Forearm-Sword 3-Hit Combo** · **Car:** `WASD`, `Q/E` Gear −/+, `Shift` NOS, `Space` Drift · **Jet:** `W/S` Pitch, `A/D` Roll, `Q/E` Rudder, `Shift` 150% Afterburner, `G` Landing Gear, `B` Airbrake · **Mecha:** `WASD` Move (`Alt` Walk), `Shift` Sprint, `Space` Jump/Double-Jump/Hold Hover, `Ctrl`/`C` Dash · **Global:** `H` Ring-Free Reassemble · `T` Customs · `L` Lights · `R` Flip · `Shift+R` Spawn · `ESC` Menu |

---

## Local Development & GitHub Pages Deployment

No build step required locally (native ES modules + importmap):

```bash
python3 server.py 8080 --open
```

Vite production config (`vite.config.js` with `base: '/vr-hand-simulator/'`) and GitHub Actions Pages deployment workflow (`.github/workflows/deploy.yml`) are included so pushing to `main` publishes automatically to GitHub Pages with zero broken asset paths.

Open `http://localhost:8080` in Chrome or Edge (recommended for WebHID Nintendo Switch Joy-Con 6-axis IMU support).
