/**
 * PeerJS / WebRTC + BroadcastChannel Wireless Phone Controller Bridge:
 *   - Generates a 4-digit Room Code (`XXXX`) and scannable QR Code URL (`/controller.html?room=XXXX`)
 *   - Connects peer-to-peer over PeerJS WebRTC DataChannel (<15ms latency across devices)
 *   - Also bridges via BroadcastChannel(`vr_sim_room_XXXX`) for zero-setup instant same-device/tab testing
 *   - Delivers calibrated gyroscope tilt steering, pedals, thumbstick, and button actions + reverse haptics!
 */

function loadExternalScript(src) {
  return new Promise((resolve, reject) => {
    const existing = document.querySelector(`script[src="${src}"]`);
    if (existing) {
      if (existing.dataset.loaded === '1') return resolve();
      existing.addEventListener('load', () => resolve(), { once: true });
      existing.addEventListener('error', (e) => reject(e), { once: true });
      return;
    }
    const s = document.createElement('script');
    s.src = src;
    s.async = true;
    s.onload = () => { s.dataset.loaded = '1'; resolve(); };
    s.onerror = (e) => reject(e);
    document.head.appendChild(s);
  });
}

export class PhoneControllerBridge {
  constructor({ onAction, onStatusChange } = {}) {
    this.onAction = onAction || (() => {});
    this.onStatusChange = onStatusChange || (() => {});

    this.roomCode = String(Math.floor(1000 + Math.random() * 9000));
    this.peerId = `vr-hand-sim-${this.roomCode}`;
    this.peer = null;
    this.conn = null;
    this.bc = null;
    this.connected = false;
    this.transport = 'idle';
    this.lastPacketMs = 0;

    this.state = {
      steer: 0,       // -1..+1 (calibrated DeviceOrientation tilt or virtual stick)
      pitch: 0,       // -1..+1
      stickX: 0,      // -1..+1
      stickY: 0,      // -1..+1
      throttle: 0,    // 0..1
      brake: 0,       // 0..1
      boost: false,
      jumpHeld: false,
      fireHeld: false,
      gyroActive: false,
    };

    this._initBroadcastFallback();
  }

  /** Contacts the pairing service the first time the phone dialog is opened, not on every page load. */
  ensureOnline() { if (this._online) return; this._online = true; this._initPeerJS(); }

  getControllerUrl() {
    const url = new URL('./controller.html', window.location.href);
    url.searchParams.set('room', this.roomCode);
    return url.toString();
  }

  regenerateRoom(customCode = null) {
    const code = customCode && /^\d{4}$/.test(String(customCode))
      ? String(customCode)
      : String(Math.floor(1000 + Math.random() * 9000));
    this.roomCode = code;
    this.peerId = `vr-hand-sim-${this.roomCode}`;
    this.connected = false;
    this.transport = 'waiting';
    this._initBroadcastFallback();
    this._online = true;
    this._initPeerJS();
    this._notifyStatus();
    return this.roomCode;
  }

  _initBroadcastFallback() {
    if (this.bc) {
      try { this.bc.close(); } catch { /* ignore */ }
    }
    if (typeof BroadcastChannel !== 'undefined') {
      this.bc = new BroadcastChannel(`vr_sim_room_${this.roomCode}`);
      this.bc.onmessage = (ev) => {
        const msg = ev.data;
        if (!msg || typeof msg !== 'object') return;
        if (msg.type === 'hello') {
          this.connected = true;
          if (this.transport !== 'webrtc') this.transport = 'local-channel';
          this.bc.postMessage({ type: 'welcome', room: this.roomCode });
          this._notifyStatus();
        } else if (msg.type === 'state' || msg.type === 'action') {
          if (!this.connected) {
            this.connected = true;
            if (this.transport !== 'webrtc') this.transport = 'local-channel';
            this._notifyStatus();
          }
          this._handleIncomingPacket(msg);
        }
      };
    }
  }

  async _initPeerJS() {
    if (this.peer) {
      try { this.peer.destroy(); } catch { /* ignore */ }
      this.peer = null;
      this.conn = null;
    }
    try {
      if (!window.Peer) {
        await loadExternalScript('https://unpkg.com/peerjs@1.5.4/dist/peerjs.min.js');
      }
      if (!window.Peer) return;
      this.peer = new window.Peer(this.peerId, { debug: 0 });
      this.peer.on('open', () => {
        if (!this.connected) {
          this.transport = 'ready';
          this._notifyStatus();
        }
      });
      this.peer.on('connection', (conn) => {
        this.conn = conn;
        conn.on('open', () => {
          this.connected = true;
          this.transport = 'webrtc';
          conn.send({ type: 'welcome', room: this.roomCode });
          this._notifyStatus();
        });
        conn.on('data', (data) => this._handleIncomingPacket(data));
        conn.on('close', () => {
          this.connected = false;
          this.transport = 'ready';
          this._notifyStatus();
        });
      });
      this.peer.on('error', () => {
        // Keep BroadcastChannel local fallback ready without throwing console errors
      });
    } catch {
      // Offline / sandboxed environment: BroadcastChannel fallback remains active
    }
  }

  _handleIncomingPacket(pkt) {
    this.lastPacketMs = performance.now();
    if (pkt.type === 'state' && pkt.data) {
      const d = pkt.data;
      this.state.steer = Math.max(-1, Math.min(1, Number(d.steer) || 0));
      this.state.pitch = Math.max(-1, Math.min(1, Number(d.pitch) || 0));
      this.state.stickX = Math.max(-1, Math.min(1, Number(d.stickX) || 0));
      this.state.stickY = Math.max(-1, Math.min(1, Number(d.stickY) || 0));
      this.state.throttle = Math.max(0, Math.min(1, Number(d.throttle) || 0));
      this.state.brake = Math.max(0, Math.min(1, Number(d.brake) || 0));
      this.state.boost = Boolean(d.boost);
      this.state.jumpHeld = Boolean(d.jumpHeld);
      this.state.fireHeld = Boolean(d.fireHeld);
      this.state.gyroActive = Boolean(d.gyroActive);
    } else if (pkt.type === 'action' && pkt.action) {
      this.onAction(pkt.action, pkt.payload);
    }
  }

  sendHaptic(durationMs = 45) {
    const payload = { type: 'haptic', durationMs };
    if (this.conn && this.conn.open) {
      try { this.conn.send(payload); } catch { /* ignore */ }
    }
    if (this.bc) {
      try { this.bc.postMessage(payload); } catch { /* ignore */ }
    }
  }

  isActiveInput() {
    return this.connected && (performance.now() - this.lastPacketMs < 3500);
  }

  _notifyStatus() {
    this.onStatusChange({
      roomCode: this.roomCode,
      connected: this.connected,
      transport: this.transport,
      url: this.getControllerUrl(),
    });
  }

  async renderQRCode(canvasEl) {
    if (!canvasEl) return;
    const url = this.getControllerUrl();
    const ctx = canvasEl.getContext('2d');
    const size = canvasEl.width;
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, size, size);

    try {
      if (!window.qrcode) {
        await loadExternalScript('https://cdn.jsdelivr.net/npm/qrcode-generator@1.4.4/qrcode.min.js');
      }
      if (window.qrcode) {
        const qr = window.qrcode(0, 'M');
        qr.addData(url);
        qr.make();
        const count = qr.getModuleCount();
        const pad = 12;
        const cell = (size - pad * 2) / count;
        ctx.fillStyle = '#0f172a';
        for (let r = 0; r < count; r++) {
          for (let c = 0; c < count; c++) {
            if (qr.isDark(r, c)) {
              ctx.fillRect(pad + c * cell, pad + r * cell, Math.ceil(cell), Math.ceil(cell));
            }
          }
        }
        return;
      }
    } catch {
      // Fallback Finder-Pattern Matrix Badge if offline
    }

    // Deterministic offline finder-pattern fallback + room code
    ctx.fillStyle = '#0f172a';
    const drawFinder = (ox, oy) => {
      ctx.fillRect(ox, oy, 42, 42);
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(ox + 6, oy + 6, 30, 30);
      ctx.fillStyle = '#0f172a';
      ctx.fillRect(ox + 12, oy + 12, 18, 18);
    };
    drawFinder(14, 14);
    drawFinder(size - 56, 14);
    drawFinder(14, size - 56);
    ctx.font = '800 22px "SF Mono", Menlo, monospace';
    ctx.textAlign = 'center';
    ctx.fillText(`ROOM ${this.roomCode}`, size / 2, size / 2 + 8);
  }
}
