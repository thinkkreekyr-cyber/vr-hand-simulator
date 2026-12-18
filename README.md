# Multi-Mode 3D Vehicle/Jet/Mecha Simulator, Hand Sandbox, Sandwich Shop, Hero Sim Arena & Wireless Phone Controller

A production-ready, multi-tab 3D WebGL application (**Three.js + Cannon-es/Custom 120 Hz Rigid-Body Physics + MediaPipe 5-Finger Hand Tracking + PeerJS/WebRTC + Blender MCP `.glb` Asset Pipeline**) structured into **four isolated top-level tabs** plus a standalone **Wireless Phone Controller Web App (`/controller.html`)**:

- **Tab 1 — Proving Grounds & Boss Battle Arena (`Car ↔ 6-DOF Jet ↔ Bipedal Mecha`)**: Unrestricted free-world travel (zero outer walls or height ceilings), **Dark Hill Winding Pass**, `μ = 1.00` default friction physically governing all 3 forms (`0.01` Cryo Ice through `10.00` Super-Grip), `+65°+` Jet turn pitch-up authority, **sequential 1-by-1 fixed `18.0 m/s` part reassembly (`H`)**, and **Animated Dual-Arm Weapons (`0.45 s` servo + strict `DEPLOYED`-only firing lockout)**: `E` Right Blaster, `Q` Left Blaster, `Shift+E` Right Forearm Sword, `Shift+Q` Left Forearm Sword (dual-wield), plus the **250 m `OMEGA-TITAN MK-IV` Colosseum Boss**.
- **Tab 2 — Hand-Tracking Sandbox Studio**: Pure single-camera 21-landmark 5-finger articulated hand & pinhole Z-depth studio (zero sandwich stand), **anatomical closed-fist snap**, and **strict `< 0.035 m` Thumb+Index (`4`↔`8`) Pinch-to-Orbit** requiring Middle, Ring, and Pinky fingers extended.
- **Tab 3 — Sandwich Shop Customer Game**: Dedicated 5-finger webcam culinary mini-game with a **brightly lit 3D Menu & Recipe Display Board** behind/above the counter + toggleable HUD Recipe Sheet highlighting the active customer's order, Blender `.glb` ingredients, patience timers, 0–100% accuracy scoring, and top-corner **Cash & Tips Counter (`"$0.00"` with animated `"+$24.00"` popups)**.
- **Tab 4 — Unified "Hero Sim" City & Dojo Arena**: Playable 3D skyscraper city & martial dojo featuring **8 Playable Heroes** (**Ben 10**, **Superman**, **The Flash**, **Iron Man**, **Spider-Man**, **Monkey D. Luffy**, **Roronoa Zoro**, **Vinsmoke Sanji** with strict hands-in-pockets kick combat) + **20 Playable Ben 10 Aliens** across **Bank 1 (1–10)** and **Bank 2 (11–20)** via the bottom-right rotatable green **Omnitrix Watch Dial**, hybrid **Fortnite-style Right-Click over-the-shoulder aim + smart camera soft lock-on**, **Spring-Loaded Straw Training Dummies**, **Roaming AI Opponents**, and the **"APEX OVERLORD"** multi-phase Boss.
- **Companion Wireless Phone Controller (`/controller.html?room=XXXX`) & Responsive Mobile Mode**: Auto-detected multi-touch mobile HUD + standalone smartphone WebRTC controller paired via **4-digit Room Code & scannable QR Code** (`PeerJS` + `BroadcastChannel` fallback), streaming calibrated `DeviceOrientationEvent` gyro tilt steering (with iOS `requestPermission`), Gas/Brake pedals, virtual stick, action buttons, and haptic feedback.

**Live Deployment (GitHub Pages):** [https://thinkkreekyr-cyber.github.io/vr-hand-simulator/](https://thinkkreekyr-cyber.github.io/vr-hand-simulator/)  
**Companion Phone Controller:** [https://thinkkreekyr-cyber.github.io/vr-hand-simulator/controller.html](https://thinkkreekyr-cyber.github.io/vr-hand-simulator/controller.html)

---

## Global UX & Blender MCP Pipeline (`build_all_assets.py`)

- **One-Click Fullscreen (`F11` / `Alt+Enter` / Top-Right `⛶ Fullscreen` Button)**: Resizes WebGL canvas, HUD overlays, and camera aspect cleanly.
- **Context-Sensitive Control Hint Pill**: Live bottom-left pill updating automatically for active Tab, Vehicle Form, or Hero/Alien.
- **38 Smooth-Shaded Clearcoat/PBR `.glb` Assets (`public/models/`)**: Generated & code-audited via Blender MCP (`build_all_assets.py`) covering vehicles, weapons, hands, sandwich ingredients, all 8 Heroes, all 20 Ben 10 Aliens, Straw Dummy, and Apex Overlord Boss.

---

## Local Development & GitHub Pages Deployment

```bash
python3 server.py 8080 --open
```

Pushing to `main` automatically deploys the full static site (including `controller.html` and `public/models/*.glb`) to GitHub Pages via `.github/workflows/deploy.yml`.
