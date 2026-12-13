# VR Hand Simulator & Proving Grounds Driving Simulator

A standalone, zero-build client-side 3D WebGL application combining **single-camera 21-landmark 5-finger articulated hand tracking**, **pinhole inverse-size monocular Z-depth estimation**, **Nintendo Switch Joy-Con WebHID 6-axis IMU forearm steering**, and a **1.4 km × 1.4 km 120 Hz Newtonian Proving Grounds Driving Simulator** (Car Crushers 2 inspired — strictly zero destruction and zero smoke).

**Live Deployment (GitHub Pages):** [https://thinkkreekyr-cyber.github.io/vr-hand-simulator/](https://thinkkreekyr-cyber.github.io/vr-hand-simulator/)

---

## Environments (Launch Overlay & `ESC` Menu)

1. **Mode 1 — Free-Space Articulated Hand Sandbox (`workbench`)**
   - Real-time 1:1 articulated 5-finger hands (Thumb CMC 2-DOF + MCP + IP; Index, Middle, Ring, Little MCP + PIP + DIP + splay) with **zero artificial angle clamps** on splay, flexion, hyperextension, or 360° forearm/wrist Swing-Twist rotation.
   - Live telemetry HUD for **5-Finger Flex**, **Forearm Pronation/Supination Roll**, **Wrist Pitch/Yaw**, **5-Finger Abduction Splay (°)**, and **Pinhole Monocular Z-Depth (cm)**.
   - Interactive `cannon-es` rigid-body studio table & physics cubes.
2. **Mode 2 — Proving Grounds Driving Simulator (`driving`)**
   - **1400 m × 1400 m** automotive test facility (~4.8 km perimeter ring highway, 1.1 km central twin-loop expressway, 1.15 km east jump/washboard expressway, west 18° banked oval & high-contrast apex-curb S-curves, south-east wet/ice/gravel friction pad).
   - **120 Hz 4-Wheel Rigid-Body Suspension Physics**: strictly intact chassis (zero destruction/deformation), zero tire/exhaust smoke, literal `0.0°` straight (zero road magnetism), Pacejka-style dry tarmac grip ($\mu_{\text{lat}} \approx 1.24\text{–}1.30$, $\mu_{\text{long}} \approx 1.10$), realistic roof/body kinetic friction ($\mu_{\text{body}} \approx 0.75$) so flipped vehicles scrape to a complete stop, and manual **Flip Upright** recovery.
   - **Solid Clothoid 360° Loop-the-Loops**: active solid inner deck + outer shell + helical tangent guardrails ($R = 18.0\text{ m}$ and $R = 21.5\text{ m}$), relying strictly on real centripetal acceleration ($a_c = v^2 / r \ge g \cos\theta$) with zero artificial magnetic gravity.
   - **900° Steering Wheel (`-450°` to `+450°`) & 15:1 Rack + Ackermann Geometry**: exact `±30.0°` centerline front tire lock split into $\delta_{\text{inner}}$ / $\delta_{\text{outer}}$ from wheelbase $L = 2.68\text{ m}$ and track width $W = 1.66\text{ m}$.

---

## Controls Quick Reference

| Control Mode | Mode 1: Hand Sandbox | Mode 2: Proving Grounds Driving Simulator |
| :--- | :--- | :--- |
| **Camera (Single Webcam)** | Full 5-finger articulated tracking, unclamped splay/rotation, pinhole Z-depth reach, pinch/power grab cubes | **Closed hand (`>45%` curl)** grabs steering wheel 1:1; **Open hand (`<25%` curl)** releases wheel & spreads fingers to touch 3D **`FLIP UP` / `P` / `R` / `N` / `D` / `G-` / `G+`** cockpit buttons; **Z-Depth Push/Pull** = progressive Gas / Neutral / Brake |
| **Nintendo Switch (Bluetooth + WebHID IMU)** | L/R Sticks move X/Z · `ZL`/`ZR` grab · WebHID IMU drives forearm/wrist 3D rotation | **Forearm-Axis Gyro** (`±3°` dz, `±100°` → `±450°` wheel) + **Thumbstick Priority Override** (`0.08` dz, `0.7x³+0.3x`, `60 ms` blend, `720°/s` slew limit) · `ZR`/`R`/`SR` Gas · `ZL`/`L`/`SL` Brake · `X`/`Y` Drive/Reverse · `B`/`−`/`+` Flip Upright · `L3`/`R3` Zero Gyro · `A` Handbrake |
| **Keyboard** | Left: `WASD`/`QE` + `Space`/`F` Grab (`G` Lock) + `Z`/`X` Roll · Right: `IJKL`/`UO` + `Enter`/`H` | `A`/`D` or `←`/`→` Steer · `W`/`↑` Gas · `S`/`↓` Brake · `Space` Handbrake · `[` / `]` Manual Gear −/+ · `R` Flip Upright · `Shift+R` Reset Spawn · `C` Cruise · `ESC` Environment Menu |

---

## Project Structure

```text
vr-claw-lab/
├── index.html               # App shell, ESM importmap, Launch/ESC Environment Menu, HUD & panels
├── styles.css               # Glassmorphic HUD, single-row top bar, Z-depth pedal gauge, overlay styles
├── package.json             # Project metadata & dev/preview scripts
├── server.py                # Zero-dependency local HTTP server with proper ESM MIME headers
├── README.md
└── js/
    ├── main.js              # Orchestrator, 60fps loop, hysteresis camera driving & telemetry HUD
    ├── envManager.js        # Dual-environment renderer & per-world 5-finger hand rig manager
    ├── handRig.js           # Unclamped 5-finger anatomical hand + forearm Swing-Twist 3D rig
    ├── cameraTracker.js     # MediaPipe Tasks Vision 21-landmark solver, pinhole Z-depth & 1€ filter
    ├── sceneWorld.js        # Mode 1: Free-Space Articulated Hand Sandbox (cannon-es physics)
    ├── drivingWorld.js      # Mode 2: Intact 3D coupe, 900° wheel, 3D P/R/N/D+FLIP console & chase cam
    ├── testFacility.js      # 1.4 km × 1.4 km proving grounds, clothoid 360° loops, ramps & multi-μ zones
    ├── vehiclePhysics.js    # 120 Hz Newtonian 4-wheel suspension rigid-body, Pacejka grip & roof friction
    ├── steeringSystem.js    # Dual-input Priority Override (60ms blend), 15:1 rack, 720°/s damper & Ackermann
    ├── switchController.js  # Gamepad API + Joy-Con bindings & unified WebHID IMU consumer
    ├── switchGyro.js        # 200 Hz WebHID 6-axis IMU packet parser, complementary filter & forearm roll
    └── keyboardController.js# Keyboard bindings for Sandbox & Proving Grounds (R Flip, Shift+R Spawn, ESC Menu)
```

---

## Local Development

No build step required:

```bash
python3 server.py 8080 --open
```

Open `http://localhost:8080` in Chrome or Edge (recommended for WebHID Nintendo Switch Joy-Con 6-axis IMU support).
