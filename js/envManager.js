import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { SceneWorld } from './sceneWorld.js';
import { DrivingWorld } from './drivingWorld.js';
import { SandwichShopWorld } from './sandwichShopWorld.js';
import { HeroSimWorld } from './heroSimWorld.js';
import { HandRig } from './handRig.js';

/**
 * Manages ONE shared WebGLRenderer and seamless zero-leak switching across 3 isolated top-level tabs:
 *   - 'driving':   Tab 1 — Proving Grounds & Boss Battle Arena (Car / 6-DOF Jet / Bipedal Mecha, Joy-Con & Keyboard)
 *   - 'workbench': Tab 2 — Hand-Tracking Sandbox (5-Finger Webcam Calibration, Table Cube & Thumb+Index Orbit)
 *   - 'sandwich':  Tab 3 — Dedicated Sandwich Shop Game (Customer Order Queue, Patience Timers, Scoring & Persistent Wallet)
 */
export class EnvironmentManager {
  constructor(canvas) {
    this.canvas = canvas;
    const dpr = window.devicePixelRatio || 1;
    this.renderer = new THREE.WebGLRenderer({
      canvas: this.canvas,
      antialias: dpr < 1.5, // Retina screens are already sharp; MSAA there costs a lot for little
      powerPreference: 'high-performance',
      logarithmicDepthBuffer: true, // crisp roads on grass at long view distances
    });
    // Adaptive resolution: starts modest and is tuned every ~1.5 s from the real frame rate.
    this.maxPixelRatio = Math.min(dpr, 1.5);
    this.minPixelRatio = 0.5;
    this.pixelScale = Math.min(dpr, 1);
    this._fpsT = 0; this._fpsN = 0; this._lowStreak = 0;
    this.renderer.setPixelRatio(this.pixelScale);
    this.renderer.setSize(window.innerWidth, window.innerHeight);
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFShadowMap;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.12;

    this.workbench = new SceneWorld(this.renderer, this.canvas);
    this.driving = new DrivingWorld(this.renderer, this.canvas);
    this.sandwich = new SandwichShopWorld(this.renderer, this.canvas);
    this.hero = new HeroSimWorld(this.renderer, this.canvas);

    // Dedicated pair of 5-finger hands in each scene (keeps Three.js scene graphs completely isolated & zero-leak!)
    this.hands = {
      workbench: { left: new HandRig('left'), right: new HandRig('right') },
      driving: { left: new HandRig('left'), right: new HandRig('right') },
      sandwich: { left: new HandRig('left'), right: new HandRig('right') },
      hero: { left: new HandRig('left'), right: new HandRig('right') },
    };

    // Soft studio reflections on every scene so metal/paint/clearcoat surfaces read as
    // smooth and glossy instead of flat. Generated once and shared by all four worlds.
    try {
      const pmrem = new THREE.PMREMGenerator(this.renderer);
      const envTex = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
      pmrem.dispose();
      for (const w of [this.workbench, this.driving, this.sandwich, this.hero]) {
        if (!w?.scene) continue;
        w.scene.environment = envTex;
        w.scene.environmentIntensity = 0.3;
      }
    } catch (err) {
      console.warn('[EnvManager] Environment reflections unavailable:', err);
    }

    this.workbench.registerHand('left', this.hands.workbench.left);
    this.workbench.registerHand('right', this.hands.workbench.right);
    this.driving.registerHand('left', this.hands.driving.left);
    this.driving.registerHand('right', this.hands.driving.right);
    this.sandwich.registerHand('left', this.hands.sandwich.left);
    this.sandwich.registerHand('right', this.hands.sandwich.right);

    this.activeEnvId = 'driving';
    this.setEnvironment('driving');

    window.addEventListener('resize', () => this.resize());
  }

  getActiveWorld() {
    if (this.activeEnvId === 'driving') return this.driving;
    if (this.activeEnvId === 'sandwich') return this.sandwich;
    if (this.activeEnvId === 'hero') return this.hero;
    return this.workbench;
  }

  getActiveHands() {
    return this.hands[this.activeEnvId] || this.hands.workbench;
  }

  setEnvironment(envId) {
    if (envId !== 'workbench' && envId !== 'driving' && envId !== 'sandwich' && envId !== 'hero') return;
    this.activeEnvId = envId;
    this.workbench.setActive(envId === 'workbench');
    this.driving.setActive(envId === 'driving');
    this.sandwich.setActive(envId === 'sandwich');
    this.hero.setActive(envId === 'hero');
  }

  resize() {
    const w = window.innerWidth;
    const h = window.innerHeight;
    this.renderer.setSize(w, h);
    this.workbench.resize(w, h);
    this.driving.resize(w, h);
    this.sandwich.resize(w, h);
    this.hero.resize(w, h);
  }

  /** Call once per frame with the frame time; nudges render resolution to hold ~55-60 FPS. */
  tuneResolution(dt) {
    if (this.fixedQuality || !(dt > 0) || dt > 0.5) return;
    this._fpsT += dt; this._fpsN++;
    if (this._fpsT < 1.5) return;
    const fps = this._fpsN / this._fpsT;
    this._fpsT = 0; this._fpsN = 0;
    let next = this.pixelScale;
    if (fps < 50) next = Math.max(this.minPixelRatio, this.pixelScale * (fps < 35 ? 0.8 : 0.9));
    else if (fps > 58) next = Math.min(this.maxPixelRatio, this.pixelScale + 0.05);
    if (Math.abs(next - this.pixelScale) > 0.01) {
      this.pixelScale = next;
      this.renderer.setPixelRatio(next);
      this.renderer.setSize(window.innerWidth, window.innerHeight, false);
    }
  }
}

