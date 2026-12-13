# VR Hand Simulator & Proving Grounds Driving Simulator

A standalone, zero-build client-side 3D WebGL application combining **single-camera 21-landmark 5-finger articulated hand tracking**, **pinhole inverse-size monocular Z-depth estimation**, **user-relative Nintendo Switch Joy-Con WebHID 6-axis IMU steering**, and a **1.4 km × 1.4 km 120 Hz Newtonian 4WD Proving Grounds Driving Simulator** with **deterministic 0.01–10.00 multi-friction surfaces**, **Chase Speedometer & Current Gear HUD**, and a **Live Vehicle Customs & Tuning Garage (1,000–10,000 lbs)** (Car Crushers 2 inspired — strictly zero destruction and zero smoke).

**Live Deployment (GitHub Pages):** [https://thinkkreekyr-cyber.github.io/vr-hand-simulator/](https://thinkkreekyr-cyber.github.io/vr-hand-simulator/)

---

## Environments (Launch Overlay & `ESC` Menu)

1. **Mode 1 — Free-Space Articulated Hand Sandbox (`workbench`)**
   - Real-time 1:1 articulated 5-finger hands (Thumb CMC 2-DOF + MCP + IP; Index, Middle, Ring, Little MCP + PIP + DIP + splay) with **zero artificial angle clamps** on splay, flexion, hyperextension, or 360° forearm/wrist Swing-Twist rotation.
   - Live telemetry HUD for **5-Finger Flex**, **Forearm Pronation/Supination Roll**, **Wrist Pitch/Yaw**, **5-Finger Abduction Splay (°)**, and **Pinhole Monocular Z-Depth (cm)**.
   - Interactive `cannon-es` rigid-body studio table & physics cubes.
2. **Mode 2 — Proving Grounds Driving Simulator (`driving`)**
   - **1400 m × 1400 m** automotive test facility with non-overlapping roadways (zero Z-fighting), consecutive solid clothoid 360° loops (**Mega Loop #1** & **Hyper Loop #2**), East Polymer Jump Expressway & Washboard, and West **18° Polymer Banked Bowl** with smooth 20 m ground-level North/South entry portals.
   - **Deterministic Multi-Friction Surface Spectrum ($\mu = 0.01$ to $\mu = 10.00$)** — zero random slipperiness or hidden drift modes (`μ_total = μ_surface × μ_tire`):
     1. `μ = 0.01` — **Cryo Black Ice Pad** (Pale Cyan)
     2. `μ = 0.15` — **Wet Oil / Tile Skidpad** (Dark Reflective Slate)
     3. `μ = 0.45` — **Loose Gravel / Dirt Rally** (Textured Tan Aggregate)
     4. `μ = 1.00` — **Standard Public Asphalt** (Classic Gray Tarmac)
     5. `μ = 1.50` — **High-Grip Performance Highway & 360° Loops** (Default obsidian asphalt + apex curbs)
     6. `μ = 2.50` — **Track-Day Racing Slick** (Rubbered Dark Tarmac & West S-Curves)
     7. `μ = 5.00` — **High-Traction Polymer** (Cobalt-Blue Grid: Polymer Pad, 18° Banked Bowl & Stunt Ramps)
     8. `μ = 10.00` — **Super-Grip Zone** (Neon-Gold / Carbon-Hex Grid Test Arena)
   - **Fast-Turn 4WD 120 Hz Rigid-Body Physics**: default **1,440°/s** steering wheel rate (`96°/s` front tires, `15:1` ratio → `±30°` Ackermann), **50/50 4WD** center differential split, 6-speed `P/R/N/D1–D6/M1–M6` transmission, dynamic turbocharger boost (`0–45 PSI`), strictly intact body (zero damage/smoke), literal `0.0°` straight (zero road magnetism), realistic roof kinetic friction (`μ_body = 0.75`), and manual **Flip Upright**.
   - **Chase View Speedometer, Current Gear & Telemetry HUD**: analog speed + RPM dial, true chassis ground speed (`MPH` & `KM/H`), integrated `P/R/N/D` + oversized active gear (`1`–`6`/`R`/`N`/`P`), live Boost (`PSI`/`BAR`), Weight (`lbs`/`kg`), Steering (`SW°` / `TIRE°`), and combined friction (`μ_surf × μ_tire = μ_total`). Auto-shown in Chase View and toggleable in Cockpit View (`HUD` button).
   - **Live Vehicle Customs & Tuning Garage (`T` Key / `Customs` Button)**: real-time 1,000–10,000 lb weight scaling (recalculates mass $m$, inertia tensor $I$, springs $k$, dampers $c$), `0.10×–5.00×` tire compounds + front/rear grip, `0–45 PSI` turbo, final drive, brake force & bias, `100% FWD ↔ 50/50 4WD ↔ 100% RWD` split, `480–2,400°/s` wheel speed, `20°–45°` lock angle, ride height & CoM offset, live 3D paint finishes (Gloss/Matte/Pearl/Chrome/Carbon), rim/caliper/window/neon styling, and 4 one-click presets + Factory Reset.

---

## Controls Quick Reference

| Control Mode | Mode 1: Hand Sandbox | Mode 2: Proving Grounds Driving Simulator |
| :--- | :--- | :--- |
| **Camera (Single Webcam)** | Full 5-finger articulated tracking, unclamped splay/rotation, pinhole Z-depth reach, pinch/power grab cubes | **Closed hand (`>45%` curl)** grabs steering wheel 1:1; **Open hand (`<25%` curl)** releases wheel & spreads fingers to touch 3D **`FLIP UP` / `P` / `R` / `N` / `D` / `G-` / `G+`** cockpit buttons; **Z-Depth Push/Pull** = progressive Gas / Neutral / Brake |
| **Nintendo Switch (Bluetooth + User-Relative WebHID IMU)** | L/R Sticks move X/Z · `ZL`/`ZR` grab · WebHID IMU drives forearm/wrist 3D rotation | **User-Relative Roll ($\phi$)** = exclusive motion steering (`±3°` dz, `±100°` → `±450°`, `1,440°/s`) · **User Pitch ($\theta$)** = camera pitch / optional pedal assist · **User Yaw ($\psi$)** = head-look glance · **Stick Override (`50 ms`)** · `ZR`/`R`/`SR` Gas · `ZL`/`L`/`SL` Brake · `X`/`Y` D/R · `B`/`−`/`+` Flip · `L3`/`R3` Zero |
| **Keyboard (Order-Independent Zero-Drop)** | Left: `WASD`/`QE` + `Space`/`F` Grab (`G` Lock) + `Z`/`X` Roll · Right: `IJKL`/`UO` + `Enter`/`H` | `W`/`S` Gas/Brake (simultaneous opposing torques supported) · `A`/`D` or Arrows Steer · **`Q` Gear − / `E` Gear +** · `Space` Handbrake · **`T` Customs Garage** · `R` Flip Upright · `Shift+R` Reset Spawn · `C` Cruise · `ESC` Menu |

---

## Local Development

No build step required:

```bash
python3 server.py 8080 --open
```

Open `http://localhost:8080` in Chrome or Edge (recommended for WebHID Nintendo Switch Joy-Con 6-axis IMU support).
