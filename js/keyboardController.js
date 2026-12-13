import * as THREE from 'three';
import { WORKSPACE_BOUNDS, TABLE_TOP_Y } from './sceneWorld.js';

export class KeyboardController {
  constructor({ onAction } = {}) {
    this.onAction = onAction || (() => {});
    this.keys = new Set();
    this.leftGripToggle = false;
    this.rightGripToggle = false;

    this.state = {
      left: {
        position: new THREE.Vector3(-0.25, TABLE_TOP_Y + 0.28, 0.22),
        euler: new THREE.Euler(-0.32, 0, 0, 'YXZ'),
        grip: 0,
      },
      right: {
        position: new THREE.Vector3(0.25, TABLE_TOP_Y + 0.28, 0.22),
        euler: new THREE.Euler(-0.32, 0, 0, 'YXZ'),
        grip: 0,
      },
    };

    window.addEventListener('keydown', (e) => this._onKeyDown(e));
    window.addEventListener('keyup', (e) => this._onKeyUp(e));
    window.addEventListener('blur', () => this.keys.clear());
  }

  _isTypingTarget(el) {
    if (!el) return false;
    const tag = el.tagName;
    return tag === 'INPUT' || tag === 'SELECT' || tag === 'TEXTAREA';
  }

  _onKeyDown(e) {
    if (this._isTypingTarget(e.target)) return;

    const code = e.code;
    if (code === 'Escape' && !e.repeat) {
      e.preventDefault();
      this.onAction('toggleMenu');
      return;
    }
    if (code === 'Tab') {
      e.preventDefault();
      this.onAction('cycleMode');
      return;
    }
    if (code === 'KeyR' && !e.repeat) {
      if (e.shiftKey) this.onAction('resetSpawn');
      else this.onAction('flipOrReset');
      return;
    }
    if (code === 'KeyC' && !e.repeat) {
      this.onAction('toggleCruise');
      return;
    }
    if (code === 'KeyU' && !e.repeat) {
      this.onAction('flipCar');
    }
    if (code === 'Space' || code.startsWith('Arrow')) {
      e.preventDefault();
    }

    if (!e.repeat) {
      if (code === 'KeyG') this.leftGripToggle = !this.leftGripToggle;
      if (code === 'Semicolon') this.rightGripToggle = !this.rightGripToggle;
      if (code === 'BracketRight' || code === 'Equal') this.onAction('gearUp');
      if (code === 'BracketLeft' || code === 'Minus') this.onAction('gearDown');
    }

    this.keys.add(code);
  }

  _onKeyUp(e) {
    this.keys.delete(e.code);
  }

  recenter() {
    this.leftGripToggle = false;
    this.rightGripToggle = false;
    this.state.left.position.set(-0.25, TABLE_TOP_Y + 0.28, 0.22);
    this.state.left.euler.set(-0.32, 0, 0);
    this.state.left.grip = 0;

    this.state.right.position.set(0.25, TABLE_TOP_Y + 0.28, 0.22);
    this.state.right.euler.set(-0.32, 0, 0);
    this.state.right.grip = 0;
  }

  getDrivingInputs() {
    // Sign convention matching SteeringSystem: -1 = CCW Left, +1 = CW Right
    let keyboardSteer = 0;
    if (this.keys.has('KeyA') || this.keys.has('ArrowLeft')) keyboardSteer -= 1;
    if (this.keys.has('KeyD') || this.keys.has('ArrowRight')) keyboardSteer += 1;

    const throttle = this.keys.has('KeyW') || this.keys.has('ArrowUp') ? 1 : 0;
    const brake = this.keys.has('KeyS') || this.keys.has('ArrowDown') ? 1 : 0;
    const handbrake = this.keys.has('Space');

    return {
      keyboardSteer,
      throttle,
      brake,
      handbrake,
    };
  }

  update(dt, active) {
    if (active) {
      const slow = this.keys.has('ShiftLeft') || this.keys.has('ShiftRight') ? 0.4 : 1.0;
      const move = 0.78 * slow * dt;
      const rot = 2.0 * slow * dt;

      // Left Hand: WASD (XZ), Q/E (Y), Z/X (Forearm Roll), Space/F (hold grip), G (toggle grip)
      const L = this.state.left;
      if (this.keys.has('KeyA')) L.position.x -= move;
      if (this.keys.has('KeyD')) L.position.x += move;
      if (this.keys.has('KeyW')) L.position.z -= move;
      if (this.keys.has('KeyS')) L.position.z += move;
      if (this.keys.has('KeyE')) L.position.y += move;
      if (this.keys.has('KeyQ')) L.position.y -= move;
      if (this.keys.has('KeyZ')) L.euler.z += rot;
      if (this.keys.has('KeyX')) L.euler.z -= rot;
      L.grip = this.keys.has('Space') || this.keys.has('KeyF') || this.leftGripToggle ? 1 : 0;

      // Right Hand: IJKL or Arrows (XZ), U/O (Y), N/M (Forearm Roll), Enter/H (hold grip), ; (toggle grip)
      const R = this.state.right;
      if (this.keys.has('KeyJ') || this.keys.has('ArrowLeft')) R.position.x -= move;
      if (this.keys.has('KeyL') || this.keys.has('ArrowRight')) R.position.x += move;
      if (this.keys.has('KeyI') || this.keys.has('ArrowUp')) R.position.z -= move;
      if (this.keys.has('KeyK') || this.keys.has('ArrowDown')) R.position.z += move;
      if (this.keys.has('KeyO')) R.position.y += move;
      if (this.keys.has('KeyU')) R.position.y -= move;
      if (this.keys.has('KeyN')) R.euler.z += rot;
      if (this.keys.has('KeyM')) R.euler.z -= rot;
      R.grip = this.keys.has('Enter') || this.keys.has('KeyH') || this.rightGripToggle ? 1 : 0;

      for (const c of [L, R]) {
        c.position.x = THREE.MathUtils.clamp(c.position.x, WORKSPACE_BOUNDS.minX, WORKSPACE_BOUNDS.maxX);
        c.position.y = THREE.MathUtils.clamp(c.position.y, WORKSPACE_BOUNDS.minY, WORKSPACE_BOUNDS.maxY);
        c.position.z = THREE.MathUtils.clamp(c.position.z, WORKSPACE_BOUNDS.minZ, WORKSPACE_BOUNDS.maxZ);
        c.euler.z = THREE.MathUtils.clamp(c.euler.z, -2.2, 2.2);
      }
    }

    const build = (c) => ({
      visible: true,
      position: c.position.clone(),
      quaternion: new THREE.Quaternion().setFromEuler(c.euler),
      curls: [c.grip, c.grip, c.grip, c.grip, c.grip],
      grip: c.grip,
      pinch: c.grip,
    });

    return {
      left: build(this.state.left),
      right: build(this.state.right),
    };
  }
}
