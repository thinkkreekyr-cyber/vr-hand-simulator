# VR Hand Simulator

An interactive 3D browser VR environment featuring **single-camera 5-finger articulated hand & forearm tracking**, **foreshortening-compensated monocular depth perception**, an **Environment Selector** (**Workbench Lab** + **Driving Simulator**), and **Nintendo Switch Bluetooth + 6-Axis Gyroscope** controls.

## Features

- **Single-Camera 5-Finger Hand & Forearm Tracking**:
  - Tracks all 21 MediaPipe 3D hand landmarks from a single laptop or monitor webcam (with an optional Dual-Camera Orthogonal Planes mode for Bottom Transverse/Sagittal + Front/Side Coronal fusion).
  - Drives full **5-finger human-like mechanical hands** (Thumb CMC/MCP/IP + Index, Middle, Ring, Pinky MCP/PIP/DIP + finger splay).
  - Separates **Forearm Pronation/Supination Roll** from **Wrist Flexion/Extension (Pitch)** and **Radial/Ulnar Deviation (Yaw)** with 1-click neutral pose calibration.
  - Uses a foreshortening-compensated rigid palm triangle estimator + adaptive One-Euro low-pass filtering for smooth, fist-invariant monocular depth perception.
- **Environment Selector**:
  - **Workbench Lab**: Interactive studio workbench table and physics cubes (`cannon-es`) with 5 fingertip colliders, palm collider, pinching/power grasping, and momentum throwing.
  - **Driving Simulator**: First-person sports cockpit with a grabbable 3D steering wheel (supporting 1-hand or 2-hand hand-over-hand steering), live digital dashboard (`MPH`, `RPM`, `Gear`, steering angle), auto-cruise, and a procedural curving twilight highway.
- **Multi-Control Toggle (`Camera` | `Switch` | `Keyboard`)**:
  - **Nintendo Switch Bluetooth + WebHID 6-Axis Gyro**: Connect **Joy-Con (L)**, **Joy-Con (R)**, or **Switch Pro Controller** over Bluetooth. In Chrome/Edge, click **Connect Switch Gyro** to stream native 180–200Hz 6-axis IMU data for 3-DOF forearm/wrist rotation and **Gyro Wheel Steering** in the Driving Simulator!
  - **Keyboard Controls**: Full dual-hand controls in Workbench Lab and `W/A/S/D` + `Space` + `C` (Cruise) + `R` (Reset) in the Driving Simulator.

## Controls Quick Reference

| Control Mode | Workbench Lab | Driving Simulator |
| :--- | :--- | :--- |
| **Camera** | Move hands in 3D, twist forearm/wrist, pinch or close 5 fingers to grab & toss cubes | Reach 1 or 2 hands to wheel rim and close fingers to turn wheel (`W`/`S` or Auto-Cruise for speed) |
| **Switch** | L/R Sticks move hands · `ZL`/`ZR` grab · WebHID Gyro rotates forearms/wrists | Tilt controller (WebHID Gyro) or Left Stick to steer · `ZR`/`A` Gas · `ZL`/`B` Brake · `X` Cruise · `Y` Reset Car |
| **Keyboard** | Left: `WASD`/`QE` + `Space`/`F` Grab (`G` Lock) + `Z`/`X` Roll · Right: `IJKL`/`UO` + `Enter`/`H` | `A`/`D` or `←`/`→` Steer · `W`/`↑` Gas · `S`/`↓` Brake · `Space` Handbrake · `C` Cruise · `R` Reset Car |

## Local Development

No build step or Node.js required:
```bash
python3 server.py 8080 --open
```
Open `http://localhost:8080` in Chrome or Edge (recommended for WebHID Nintendo Switch Gyro).
