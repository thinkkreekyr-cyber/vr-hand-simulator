import * as THREE from 'three';
import { WORKSPACE_BOUNDS, TABLE_TOP_Y } from './sceneWorld.js';

const PREVENT_DEFAULT_CODES = new Set([
  'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight',
  'Space', 'Tab',
]);

const DRIVE_BLUR_CODES = new Set([
  'KeyW', 'KeyA', 'KeyS', 'KeyD',
  'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight',
  'Space', 'KeyQ', 'KeyE', 'KeyH', 'KeyV', 'KeyG', 'KeyB', 'KeyF', 'KeyR', 'Enter',
  'Digit1', 'Digit2', 'Digit3', 'Digit4', 'Digit5', 'Digit6', 'Digit7', 'Digit8',
]);

/**
 * Order-Independent, Zero-Drop Multi-Key Keyboard Input Architecture:
 *   - Persistent physical event.code Set (`activeKeys`) updated via non-passive window listeners
 *   - Calls e.preventDefault() on control/arrow/space/tab keys so browser scrolling never steals focus
 *   - Automatically blurs focused UI sliders/buttons/selects the instant a driving key is pressed
 *   - Evaluates EVERY held key independently on every dt tick (no else-if chains; W+A, A+W, W+D+Shift, W+S+Space all simultaneous)
 *   - Q = Gear Down, E = Gear Up in Driving Simulator; T = Toggle Customs Garage; R = Flip Up (Shift+R = Reset Spawn)
 *   - Clears activeKeys ONLY on window.blur
 */
export class KeyboardController {
  constructor({ onAction, getEnvId } = {}) {
    this.onAction = onAction || (() => {});
    this.getEnvId = getEnvId || (() => 'workbench');

    this.activeKeys = new Set();
    this.keys = this.activeKeys; // Back-compat alias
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

    window.addEventListener('keydown', (e) => this._onKeyDown(e), { passive: false });
    window.addEventListener('keyup', (e) => this._onKeyUp(e), { passive: false });
    window.addEventListener('blur', () => this.activeKeys.clear());
  }

  _isTextEntryElement(el) {
    if (!el) return false;
    if (el.tagName === 'TEXTAREA') return true;
    if (el.tagName === 'INPUT') {
      const t = (el.type || '').toLowerCase();
      return t === 'text' || t === 'number' || t === 'search' || t === 'email' || t === 'password';
    }
    return false;
  }

  _blurNonTextUiFocus() {
    const el = document.activeElement;
    if (!el || el === document.body) return;
    if (!this._isTextEntryElement(el)) {
      el.blur();
    }
  }

  _onKeyDown(e) {
    const code = e.code;

    // Never intercept typing inside explicit numeric/text boxes (e.g., weight numeric entry in Customs)
    if (this._isTextEntryElement(e.target)) {
      if (code === 'Escape' || code === 'Enter') {
        e.target.blur();
      }
      return;
    }

    // Fullscreen Shortcut: F11 or Alt+Enter across all tabs
    if ((code === 'F11' || (code === 'Enter' && e.altKey)) && !e.repeat) {
      e.preventDefault();
      this.onAction('toggleFullscreen');
      return;
    }

    // Automatic UI Blur on Gameplay Input so focused sliders/buttons/selects NEVER swallow keys!
    if (DRIVE_BLUR_CODES.has(code)) {
      this._blurNonTextUiFocus();
    }

    const activeEnv = this.getEnvId();
    if (PREVENT_DEFAULT_CODES.has(code) || ((activeEnv === 'driving' || activeEnv === 'hero') && DRIVE_BLUR_CODES.has(code))) {
      e.preventDefault();
    }

    // Always record physical key in activeKeys immediately (order-independent!)
    this.activeKeys.add(code);

    if (code === 'Escape' && !e.repeat) {
      e.preventDefault();
      this.onAction('toggleMenu');
      return;
    }
      if (code === 'Tab') {
        e.preventDefault();
        if (this.getEnvId() === 'driving') this.onAction('cycleForm');
        else if (this.getEnvId() === 'hero') this.onAction('heroCycleForm');
        else this.onAction('cycleMode');
        return;
      }

    if (!e.repeat) {
      const envId = this.getEnvId();
      if (envId === 'hero') {
        if (code === 'KeyV') this.onAction('heroCycleForm');
        if (code === 'KeyE') this.onAction('heroSkillE');
        if (code === 'KeyR') this.onAction('heroUltR');
        if (code === 'Space') this.onAction('heroJumpTap');
        if (code === 'ShiftLeft' || code === 'ShiftRight') this.onAction('heroDashTap');
        if (code === 'BracketLeft') this.onAction('omnitrixPrev');
        if (code === 'BracketRight') this.onAction('omnitrixNext');
        if (code === 'KeyB') this.onAction('omnitrixToggleBank');
        if (code === 'Enter' || code === 'KeyF') this.onAction('omnitrixMorph');
        if (code.startsWith('Digit')) {
          const n = parseInt(code.slice(5), 10);
          if (n >= 1 && n <= 8) this.onAction('selectHeroIndex', n - 1);
        }
        return;
      }

      if (code === 'KeyT') {
        e.preventDefault();
        this.onAction('toggleCustoms');
      }
      if (code === 'KeyR') {
        if (e.shiftKey) this.onAction('resetSpawn');
        else this.onAction('flipOrReset');
      }
      if (code === 'KeyC') {
        this.onAction('toggleCruise');
      }
      if (code === 'KeyU') {
        this.onAction('flipCar');
      }
      if (envId === 'driving') {
        // Explicit Dual-Arm Weapons & Tri-Form Bindings:
        // E = Right Blaster, Q = Left Blaster, Shift+E = Right Forearm Sword, Shift+Q = Left Forearm Sword!
        if (code === 'KeyV') this.onAction('cycleForm');
        if (code === 'KeyF') this.onAction('toggleWeapons');
        if (code === 'KeyG') this.onAction('toggleLandingGear');
        if (code === 'KeyK') this.onAction('cycleVehicleModel');
        if (code === 'KeyM') this.onAction('toggleSettings');
        if (code === 'KeyE') {
          if (e.shiftKey) this.onAction('toggleSwordRight');
          else this.onAction('toggleBlasterRight');
        }
        if (code === 'KeyQ') {
          if (e.shiftKey) this.onAction('toggleSwordLeft');
          else this.onAction('toggleBlasterLeft');
        }
        if (code === 'BracketRight' || code === 'Equal') this.onAction('gearUp');
        if (code === 'BracketLeft' || code === 'Minus') this.onAction('gearDown');
        if (code === 'KeyH') this.onAction('reassembleCar');
        if (code === 'KeyL') this.onAction('toggleHeadlights');
        if (code === 'KeyZ') this.onAction('signalLeft');
        if (code === 'KeyX') this.onAction('signalRight');
      } else {
        if (code === 'KeyG') this.leftGripToggle = !this.leftGripToggle;
        if (code === 'Semicolon') this.rightGripToggle = !this.rightGripToggle;
      }
    }
  }

  _onKeyUp(e) {
    this.activeKeys.delete(e.code);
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

  /**
   * Independent, order-agnostic multi-key evaluation on every single tick:
   * Zero else-if chains; W+A, A+W, W+D+Shift, W+S+Space all execute simultaneously at full authority.
   */
  getDrivingInputs() {
    const steerLeft = this.activeKeys.has('KeyA') || this.activeKeys.has('ArrowLeft');
    const steerRight = this.activeKeys.has('KeyD') || this.activeKeys.has('ArrowRight');
    const keyboardSteer = (steerRight ? 1 : 0) - (steerLeft ? 1 : 0);

    const throttle = (this.activeKeys.has('KeyW') || this.activeKeys.has('ArrowUp')) ? 1 : 0;
    const brake = (this.activeKeys.has('KeyS') || this.activeKeys.has('ArrowDown')) ? 1 : 0;
    const handbrake = this.activeKeys.has('Space');
    const boostShift = this.activeKeys.has('ShiftLeft') || this.activeKeys.has('ShiftRight');

    // Tri-Form Jet & Mecha independent key channels (Comma/Period or Z/X for keyboard rudder yaw so Q/E stay clean for Left/Right Blasters!)
    const yawLeft = this.activeKeys.has('Comma') || this.activeKeys.has('KeyZ');
    const yawRight = this.activeKeys.has('Period') || this.activeKeys.has('KeyX');
    const yawKey = (yawRight ? 1 : 0) - (yawLeft ? 1 : 0);
    const jetThrottleUp = this.activeKeys.has('Equal') || this.activeKeys.has('BracketRight');
    const jetThrottleDown = this.activeKeys.has('Minus') || this.activeKeys.has('BracketLeft') || this.activeKeys.has('KeyB');
    const jetThrottleDelta = (jetThrottleUp ? 1 : 0) - (jetThrottleDown ? 1 : 0);
    const airbrake = this.activeKeys.has('KeyB') || this.activeKeys.has('ControlLeft');
    const walkSlow = this.activeKeys.has('AltLeft') || this.activeKeys.has('AltRight');
    const dashKey = this.activeKeys.has('ControlLeft') || this.activeKeys.has('ControlRight') || this.activeKeys.has('KeyC');
    const fireWeapon = this.activeKeys.has('Enter');

    return {
      keyboardSteer,
      throttle,
      brake,
      handbrake,
      boostShift,
      yawKey,
      jetThrottleDelta,
      airbrake,
      walkSlow,
      dashKey,
      fireWeapon,
    };
  }

  getHeroInputs() {
    return {
      forward: (this.activeKeys.has('KeyW') || this.activeKeys.has('ArrowUp')) ? 1 : 0,
      backward: (this.activeKeys.has('KeyS') || this.activeKeys.has('ArrowDown')) ? 1 : 0,
      left: (this.activeKeys.has('KeyA') || this.activeKeys.has('ArrowLeft')) ? 1 : 0,
      right: (this.activeKeys.has('KeyD') || this.activeKeys.has('ArrowRight')) ? 1 : 0,
      sprint: this.activeKeys.has('ShiftLeft') || this.activeKeys.has('ShiftRight'),
      jumpHeld: this.activeKeys.has('Space'),
    };
  }

  update(dt, active, bounds = WORKSPACE_BOUNDS) {
    if (active) {
      const slow = this.activeKeys.has('ShiftLeft') || this.activeKeys.has('ShiftRight') ? 0.4 : 1.0;
      const move = 0.78 * slow * dt;
      const rot = 2.0 * slow * dt;

      const L = this.state.left;
      if (this.activeKeys.has('KeyA')) L.position.x -= move;
      if (this.activeKeys.has('KeyD')) L.position.x += move;
      if (this.activeKeys.has('KeyW')) L.position.z -= move;
      if (this.activeKeys.has('KeyS')) L.position.z += move;
      if (this.activeKeys.has('KeyE')) L.position.y += move;
      if (this.activeKeys.has('KeyQ')) L.position.y -= move;
      if (this.activeKeys.has('KeyZ')) L.euler.z += rot;
      if (this.activeKeys.has('KeyX')) L.euler.z -= rot;
      L.grip = this.activeKeys.has('Space') || this.activeKeys.has('KeyF') || this.leftGripToggle ? 1 : 0;

      const R = this.state.right;
      if (this.activeKeys.has('KeyJ') || this.activeKeys.has('ArrowLeft')) R.position.x -= move;
      if (this.activeKeys.has('KeyL') || this.activeKeys.has('ArrowRight')) R.position.x += move;
      if (this.activeKeys.has('KeyI') || this.activeKeys.has('ArrowUp')) R.position.z -= move;
      if (this.activeKeys.has('KeyK') || this.activeKeys.has('ArrowDown')) R.position.z += move;
      if (this.activeKeys.has('KeyO')) R.position.y += move;
      if (this.activeKeys.has('KeyU')) R.position.y -= move;
      if (this.activeKeys.has('KeyN')) R.euler.z += rot;
      if (this.activeKeys.has('KeyM')) R.euler.z -= rot;
      R.grip = this.activeKeys.has('Enter') || this.activeKeys.has('KeyH') || this.rightGripToggle ? 1 : 0;

      for (const c of [L, R]) {
        c.position.x = THREE.MathUtils.clamp(c.position.x, bounds.minX, bounds.maxX);
        c.position.y = THREE.MathUtils.clamp(c.position.y, bounds.minY, bounds.maxY);
        c.position.z = THREE.MathUtils.clamp(c.position.z, bounds.minZ, bounds.maxZ);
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
