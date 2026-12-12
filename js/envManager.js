import * as THREE from 'three';
import { SceneWorld } from './sceneWorld.js';
import { DrivingWorld } from './drivingWorld.js';
import { HandRig } from './handRig.js';

/**
 * Manages the shared WebGLRenderer and seamless switching between 3D VR Environments:
 *   - 'workbench': Studio Workbench Lab (Table, Interactive Cubes & 5-Finger Physics)
 *   - 'driving':   First-Person Driving Simulator (Cockpit, Grabbable Steering Wheel & Highway)
 */
export class EnvironmentManager {
  constructor(canvas) {
    this.canvas = canvas;
    this.renderer = new THREE.WebGLRenderer({
      canvas: this.canvas,
      antialias: true,
      powerPreference: 'high-performance',
    });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    this.renderer.setSize(window.innerWidth, window.innerHeight);
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.12;

    this.workbench = new SceneWorld(this.renderer, this.canvas);
    this.driving = new DrivingWorld(this.renderer, this.canvas);

    // Dedicated pair of 5-finger hands in each scene (keeps Three.js scene graphs clean & zero-stutter!)
    this.hands = {
      workbench: { left: new HandRig('left'), right: new HandRig('right') },
      driving: { left: new HandRig('left'), right: new HandRig('right') },
    };

    this.workbench.registerHand('left', this.hands.workbench.left);
    this.workbench.registerHand('right', this.hands.workbench.right);
    this.driving.registerHand('left', this.hands.driving.left);
    this.driving.registerHand('right', this.hands.driving.right);

    this.activeEnvId = 'workbench';
    this.setEnvironment('workbench');

    window.addEventListener('resize', () => this.resize());
  }

  getActiveWorld() {
    return this.activeEnvId === 'driving' ? this.driving : this.workbench;
  }

  getActiveHands() {
    return this.hands[this.activeEnvId];
  }

  setEnvironment(envId) {
    if (envId !== 'workbench' && envId !== 'driving') return;
    this.activeEnvId = envId;
    this.workbench.setActive(envId === 'workbench');
    this.driving.setActive(envId === 'driving');
  }

  resize() {
    const w = window.innerWidth;
    const h = window.innerHeight;
    this.renderer.setSize(w, h);
    this.workbench.resize(w, h);
    this.driving.resize(w, h);
  }
}
