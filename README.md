# VR Hand Simulator, Sandwich Kitchen & 5.6 km Proving Grounds Driving Simulator

A standalone, zero-build client-side 3D WebGL application combining:
- **Mode 1 — Free-Space 5-Finger Hand Sandbox & Sandwich Kitchen**: single-camera 21-landmark articulated 5-finger hands (unclamped splay, Swing-Twist forearm/wrist rotation, pinhole Z-depth + 1€ filter), **Pinch-to-Orbit Camera**, and an interactive 3D physical **Sandwich-Making Mini-Game** (`cannon-es`).
- **Mode 2 — 5.6 km Proving Grounds & 4.0 km Elliptical Superspeedway Driving Simulator**: **Joy-Con + Keyboard ONLY** (zero webcam overhead for locked 120 FPS), **default $\mu = 1.00$**, **zero-slip lateral grip** ($F_{\text{lat,max}} = F_{\text{long,max}} = \mu_{\text{total}} F_z$), **weight-coupled rollover physics (1,000–10,000 lbs)**, **11-part Mystical Crash Detachment & Magnetic Self-Reassembly**, **Described Live Vehicle Customs**, and **Chase Speedometer & Current Gear HUD**.

**Live Deployment (GitHub Pages):** [https://thinkkreekyr-cyber.github.io/vr-hand-simulator/](https://thinkkreekyr-cyber.github.io/vr-hand-simulator/)

---

## World Facilities & Districts (5.6 km × 5.6 km, Default $\mu = 1.00$)

- **Central Hub & Bidirectional Clothoid Loop-de-Loops**: Standard **25 m Radius Loop** (`50 m` tall) and Giant **40 m Radius High-Speed Loop** (`80 m` tall) with `14 m` wide decks, `4 m` helical lane gap, and symmetric `-0.05 m` flush clothoid aprons verified in BOTH **South→North** and **North→South** directions.
- **East Artery → 4.0 km Professional Banked Elliptical Superspeedway**: Two `1,000 m` straightaways + two 180° turns with progressive **`0° → 11.5° → 21.4° → 30.0°`** banking, SAFER walls, parallel Pit Lane, Start/Finish **Automatic Lap Timer**, and animated flags.
- **North Artery → Mountain Touge, Canyon Suspension Bridge & Runaway Truck Escape Ramps**: Climbing switchbacks (`0 m → 26 m` bridge → `56 m` Summit Turnaround Plaza) + uphill loose-gravel arrestor beds (`μ = 0.45`, high rolling resistance `crr = 0.16`).
- **West Artery → 8 Parallel Multi-Friction Lanes (`0.01–10.00`), Mega-Jumps & 4.8 km Salt Flat**:
  - 8 side-by-side 640 m lanes: `0.01` Cryo Black Ice, `0.15` Wet Oil/Tile, `0.45` Loose Gravel/Dirt, `1.00` Public Asphalt, `1.50` High-Grip Tarmac, `2.50` Racing Slick, `5.00` Polymer Grip, and `10.00` **Neon-Gold Carbon-Hex Super-Grip Zone**.
  - Graduated **`15° / 25° / 35°` Mega-Jumps** with matched landing aprons, `15 m` distance markers & instant **Jump Distance / Peak Height / Airtime HUD Popup**; offset moguls, washboards, `20°/30°/40°` hill climbs, and a **4.8 km Laser-Flat Top-Speed Salt Flat** (verified `242+ MPH` glued with zero bounce).
- **South Artery → Gymkhana Slalom Arena & Multi-Level Cloverleaf Overpass**: `50 m` / `100 m` concentric skidpads, auto-reset slalom corridor, figure-8, and a solid `8.5 m` elevated Cloverleaf Overpass supporting simultaneous overpass & underpass traffic.
- **Interactive Landmarks & Functional Lights**: 6 live glowing LED **Speed-Trap Radar Gantries**, working High/Low Beam Headlights (`L`), brake lights, white reverse lights, and blinking amber turn signals (`Z`/`X`).

---

## Controls Quick Reference

| Control Mode | Mode 1: Hand Sandbox & Sandwich Kitchen | Mode 2: Proving Grounds Driving Simulator |
| :--- | :--- | :--- |
| **Camera (Mode 1 Only)** | Full 5-finger articulated tracking, unclamped splay/rotation, pinhole Z-depth; grab & stack Sandwich layers on the wooden cutting board; **Pinch open air to Orbit / Two-hand pinch to Zoom** | *(Removed from Driving Sim for locked 120 FPS)* |
| **Nintendo Switch (Bluetooth + User-Relative IMU)** | L/R Sticks move X/Z · `ZL`/`ZR` grab · WebHID IMU drives forearm/wrist 3D rotation | **User-Relative Roll ($\phi$)** = exclusive steering (`±3°` dz, `±100°` → `±450°`, `1,440°/s`, `50 ms` stick override) · **Pitch ($\theta$)** = camera/optional pedal assist · **Yaw ($\psi$)** = head-look · `ZR/R/SR` Gas · `ZL/L/SL` Brake · `X/Y` D/R · `B/−/+` Flip · `D-Left` Reassemble · `D-Right` Lights · `L3/R3` Zero |
| **Keyboard (Order-Independent Zero-Drop)** | Left: `WASD`/`QE` + `Space`/`F` Grab (`G` Lock) + `Z`/`X` Roll · Right: `IJKL`/`UO` + `Enter`/`H` | `W`/`S` Gas/Brake (simultaneous opposing torques) · `A`/`D` or Arrows Steer · **`Q` Gear − / `E` Gear +** · `Space` Drift · **`H` Mystical Reassemble** · **`T` Described Customs** · **`L` Headlights** · **`Z`/`X` Signals** · `R` Flip · `Shift+R` Spawn · `C` Cruise · `ESC` Menu |

---

## Local Development

No build step required:

```bash
python3 server.py 8080 --open
```

Open `http://localhost:8080` in Chrome or Edge (recommended for WebHID Nintendo Switch Joy-Con 6-axis IMU support).
