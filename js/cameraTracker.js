import * as THREE from 'three';
import { WORKSPACE_BOUNDS, TABLE_TOP_Y } from './sceneWorld.js';

const MP_VERSION = '0.10.14';
const MP_BUNDLE_URL = `https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@${MP_VERSION}/vision_bundle.mjs`;
const MP_WASM_URL = `https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@${MP_VERSION}/wasm`;
const HAND_MODEL_URL =
  'https://storage.googleapis.com/mediapipe-models/hand_landmarker/hand_landmarker/float16/1/hand_landmarker.task';

const HAND_CONNECTIONS = [
  [0, 1], [1, 2], [2, 3], [3, 4],       // Thumb
  [0, 5], [5, 6], [6, 7], [7, 8],       // Index
  [0, 9], [9, 10], [10, 11], [11, 12],  // Middle
  [0, 13], [13, 14], [14, 15], [15, 16],// Ring
  [0, 17], [17, 18], [18, 19], [19, 20],// Pinky
  [5, 9], [9, 13], [13, 17], [0, 5], [0, 17],
];

const FINGER_TIPS = [4, 8, 12, 16, 20];
const FINGER_CHAINS = [
  [0, 1, 2, 3, 4],     // Thumb
  [0, 5, 6, 7, 8],     // Index
  [0, 9, 10, 11, 12],  // Middle
  [0, 13, 14, 15, 16], // Ring
  [0, 17, 18, 19, 20], // Pinky
];

export const MOUNT_LABELS = {
  front: 'SINGLE CAM · 5-FINGER 3D DEPTH',
  bottom: 'BOTTOM · TRANSVERSE (X-Z) & SAGITTAL',
  'side-left': 'SIDE-L · SAGITTAL (Y-Z)',
  'side-right': 'SIDE-R · SAGITTAL (Y-Z)',
};

/** Adaptive One-Euro Filter for jitter-free yet instant 3D hand tracking */
class OneEuroFilter {
  constructor(minCutoff = 1.4, beta = 0.25, dCutoff = 1.0) {
    this.minCutoff = minCutoff;
    this.beta = beta;
    this.dCutoff = dCutoff;
    this.xPrev = null;
    this.dxPrev = 0;
    this.tPrev = null;
  }

  _alpha(cutoff, dt) {
    const tau = 1 / (2 * Math.PI * cutoff);
    return 1 / (1 + tau / dt);
  }

  filter(x, tSec) {
    if (this.xPrev === null || this.tPrev === null) {
      this.xPrev = x;
      this.tPrev = tSec;
      return x;
    }
    const dt = Math.max(tSec - this.tPrev, 1 / 120);
    this.tPrev = tSec;

    const dx = (x - this.xPrev) / dt;
    const aD = this._alpha(this.dCutoff, dt);
    const dxHat = aD * dx + (1 - aD) * this.dxPrev;
    this.dxPrev = dxHat;

    const cutoff = this.minCutoff + this.beta * Math.abs(dxHat);
    const a = this._alpha(cutoff, dt);
    const xHat = a * x + (1 - a) * this.xPrev;
    this.xPrev = xHat;
    return xHat;
  }

  reset() {
    this.xPrev = null;
    this.dxPrev = 0;
    this.tPrev = null;
  }
}

function dist2(a, b) {
  return Math.hypot(a.x - b.x, a.y - b.y);
}

function dist3(a, b) {
  return Math.hypot(a.x - b.x, a.y - b.y, (a.z || 0) - (b.z || 0));
}

function vec3(p) {
  return new THREE.Vector3(p.x, p.y, p.z || 0);
}

function angleBetween(a, b) {
  const la = a.length();
  const lb = b.length();
  if (la < 1e-6 || lb < 1e-6) return 0;
  return Math.acos(THREE.MathUtils.clamp(a.dot(b) / (la * lb), -1, 1));
}

/**
 * Computes true, UNCLAMPED 3D anatomical joint angles for ALL FIVE fingers from 21 MediaPipe worldLandmarks:
 *   - Exact 2-DOF Thumb CMC (radial spread wide out from palm + palmar lift/opposition) + MCP + IP!
 *   - Full-range Finger Splay (wide stretched hand fan!) + signed flexion & natural hyperextension!
 */
export function solveFiveFingers(worldLm, imageLm, side) {
  const isMetricWorld = Boolean(worldLm && worldLm.length >= 21);
  const lm = isMetricWorld ? worldLm : imageLm;
  if (!lm || lm.length < 21) {
    return {
      fingerJoints: [
        { spread: 0.45, lift: 0.2, mcp: 0.1, ip: 0.1 },
        { splay: 0.08, mcp: 0.1, pip: 0.1, dip: 0.08 },
        { splay: 0.0,  mcp: 0.1, pip: 0.1, dip: 0.08 },
        { splay: -0.06, mcp: 0.1, pip: 0.1, dip: 0.08 },
        { splay: -0.14, mcp: 0.1, pip: 0.1, dip: 0.08 },
      ],
      curls: [0, 0, 0, 0, 0],
      splayDeg: [26, 5, 0, -3, -8],
      meanFlex: 0,
      grip: 0,
      pinch: 0,
      isPinch: false,
      isFist: false,
      thumbIndexDistMeters: 0.10,
    };
  }

  const pts = lm.map(vec3);
  const wrist = pts[0];
  const indexMcp = pts[5];
  const midMcp = pts[9];
  const pinkyMcp = pts[17];

  // Orthonormal palm coordinate frame in MediaPipe world space:
  //   palmFwd    = wrist -> middle MCP (along fingers)
  //   medialAxis = pinky MCP -> index MCP (points toward THUMB side for BOTH left and right hands!)
  //   dorsalAxis = perpendicular to palm pointing out of the back of the hand!
  const palmFwd = midMcp.clone().sub(wrist).normalize();
  const rawMedial = indexMcp.clone().sub(pinkyMcp);
  const medialAxis = rawMedial.clone().addScaledVector(palmFwd, -rawMedial.dot(palmFwd)).normalize();
  const dorsalRaw = new THREE.Vector3().crossVectors(palmFwd, medialAxis).normalize();
  // Keep dorsal sign consistent between left & right hands (in MP world: right hand F×M points dorsal; left is opposite)
  const dorsalAxis = side === 'right' ? dorsalRaw.clone().negate() : dorsalRaw.clone();
  const palmarAxis = dorsalAxis.clone().negate(); // Points out of the PALM face!

  const palmScale = Math.max(wrist.distanceTo(midMcp), 0.04);

  const fingerJoints = [];
  const curls = [];

  for (let f = 0; f < 5; f++) {
    const [i0, i1, i2, i3, i4] = FINGER_CHAINS[f];
    const v0 = pts[i1].clone().sub(pts[i0]);
    const v1 = pts[i2].clone().sub(pts[i1]);
    const v2 = pts[i3].clone().sub(pts[i2]);
    const v3 = pts[i4].clone().sub(pts[i3]);

    if (f === 0) {
      // === EXACT 3D THUMB KINEMATICS (matches stretching wide, thumbs-up, pinching & pinky touch!) ===
      // Project thumb metacarpal direction (CMC 1 -> MCP 2) into the hand's orthonormal frame!
      const thumbDir = v1.clone().normalize();
      const fComp = thumbDir.dot(palmFwd);     // Forward along fingers
      const mComp = thumbDir.dot(medialAxis);  // Outward/sideways away from index finger (+ = stretching wide!)
      const pComp = thumbDir.dot(palmarAxis);  // Out of the palm face (+ = lifting/opposing across palm!)

      // Exact radial abduction angle in palm plane (unclamped wide stretch up to ~100°!)
      const spread = Math.atan2(mComp, Math.max(0.05, fComp));
      // Exact palmar elevation / opposition angle out of the palm plane
      const lift = Math.atan2(pComp, Math.hypot(fComp, mComp));

      // Exact anatomical MCP (1->2 vs 2->3) and IP (2->3 vs 3->4) hinge flexion angles (no artificial cap!)
      const mcpFlex = angleBetween(v1, v2) * 1.1;
      const ipFlex = angleBetween(v2, v3) * 1.15;

      const thumbTipToIndexMcp = pts[4].distanceTo(indexMcp) / palmScale;
      const curl = THREE.MathUtils.clamp(
        Math.max((mcpFlex + ipFlex) / 1.9, 1 - (thumbTipToIndexMcp - 0.28) / 0.92),
        0,
        1
      );
      fingerJoints.push({ spread, lift, mcp: mcpFlex, ip: ipFlex });
      curls.push(curl);
    } else {
      // === UNCLAMPED FULL-RANGE INDEX, MIDDLE, RING, PINKY ===
      // Compute signed MCP angle so stretching fingers slightly backward (hyperextension) is captured too!
      const mcpMag = angleBetween(palmFwd, v1);
      const mcpPalmarDot = v1.clone().normalize().dot(palmarAxis);
      const mcpSigned = mcpPalmarDot >= 0 ? mcpMag * 1.08 : -mcpMag * 0.55;

      const pipAngle = angleBetween(v1, v2) * 1.08;
      const dipAngle = angleBetween(v2, v3) * 1.08;

      // Exact full-range finger splay (abduction) in palm plane — NO narrow clamp so stretching wide matches 1:1!
      const v1Plane = v1.clone().addScaledVector(dorsalAxis, -v1.dot(dorsalAxis));
      let splay = 0;
      if (v1Plane.lengthSq() > 1e-6) {
        v1Plane.normalize();
        // Angle of finger relative to palmFwd toward medialAxis (+ = toward thumb/index side, - = toward pinky side)
        const latAngle = Math.atan2(v1Plane.dot(medialAxis), Math.max(0.05, v1Plane.dot(palmFwd)));
        // Amplify slightly (1.18x) so maximum wide hand stretch visibly matches physical hand splay!
        splay = latAngle * 1.18;
      }

      const curl = THREE.MathUtils.clamp((Math.max(0, mcpSigned) * 0.42 + pipAngle * 0.42 + dipAngle * 0.16) / 1.28, 0, 1);
      fingerJoints.push({ splay, mcp: mcpSigned, pip: pipAngle, dip: dipAngle });
      curls.push(curl);
    }
  }

  // === STRICT METRIC 2-FINGER PINCH & ANATOMICAL CLOSED-FIST SNAP ===
  // Metric scale factor: MediaPipe worldLandmarks are in true meters; imageLandmarks normalize via 0.088m palm reference
  const metricScale = isMetricWorld ? 1.0 : (0.088 / palmScale);
  const thumbIndexDistMeters = pts[4].distanceTo(pts[8]) * metricScale;

  const fourFingerAvgRaw = (curls[1] + curls[2] + curls[3] + curls[4]) * 0.25;
  const meanFlexRaw = (curls[0] + curls[1] + curls[2] + curls[3] + curls[4]) * 0.2;

  // Closed-Fist Snap: When physical fingers close into a fist, snap cleanly to a solid anatomical closed-fist pose!
  const isFist = (fourFingerAvgRaw >= 0.72 && curls[0] >= 0.48) || meanFlexRaw >= 0.74;
  if (isFist) {
    fingerJoints[0] = { spread: -0.22, lift: 0.58, mcp: 1.18, ip: 1.15 };
    for (let f = 1; f <= 4; f++) {
      fingerJoints[f] = { splay: 0.0, mcp: 1.48, pip: 1.62, dip: 1.18 };
      curls[f] = 1.0;
    }
    curls[0] = 1.0;
  }

  // Strict Pinch Rule: Register a Pinch Gesture STRICTLY ONLY when:
  //   1) Thumb Tip (4) and Index Tip (8) metric distance < 0.035m, AND
  //   2) Middle (curls[2]), Ring (curls[3]), and Pinky (curls[4]) fingers remain extended (< 0.35), AND
  //   3) Not in a closed fist!
  const middleRingPinkyExtended = curls[2] < 0.35 && curls[3] < 0.35 && curls[4] < 0.35;
  const isPinch = !isFist && thumbIndexDistMeters < 0.035 && middleRingPinkyExtended;
  const pinch = isPinch
    ? THREE.MathUtils.clamp(0.80 + ((0.035 - thumbIndexDistMeters) / 0.023) * 0.20, 0.80, 1.0)
    : 0.0;

  const fourFingerAvg = (curls[1] + curls[2] + curls[3] + curls[4]) * 0.25;
  const grip = isFist ? 1.0 : THREE.MathUtils.clamp(Math.max(fourFingerAvg * 1.12, pinch * 0.92), 0, 1);
  const meanFlex = (curls[0] + curls[1] + curls[2] + curls[3] + curls[4]) * 0.2;

  // Individual finger abduction/splay angles in degrees for live Sandbox telemetry
  const splayDeg = [
    Math.round(THREE.MathUtils.radToDeg(fingerJoints[0].spread || 0)),
    Math.round(THREE.MathUtils.radToDeg(fingerJoints[1].splay || 0)),
    Math.round(THREE.MathUtils.radToDeg(fingerJoints[2].splay || 0)),
    Math.round(THREE.MathUtils.radToDeg(fingerJoints[3].splay || 0)),
    Math.round(THREE.MathUtils.radToDeg(fingerJoints[4].splay || 0)),
  ];

  return { fingerJoints, curls, splayDeg, meanFlex, grip, pinch, isPinch, isFist, thumbIndexDistMeters };
}

/**
 * Builds full 3D hand rotation quaternion + foreshortening palm-normal Z factor from 3D worldLandmarks.
 */
function computeHandBasis(worldLm, imageLm, side, mount, mirror, invertBottomZ) {
  const lm = worldLm && worldLm.length >= 21 ? worldLm : imageLm;
  if (!lm || lm.length < 21) {
    return { quaternion: new THREE.Quaternion(), palmNormalZ: 1 };
  }

  const toCamVec = (p) => new THREE.Vector3(mirror ? -p.x : p.x, -p.y, p.z || 0);
  const wrist = toCamVec(lm[0]);
  const indexMcp = toCamVec(lm[5]);
  const midMcp = toCamVec(lm[9]);
  const pinkyMcp = toCamVec(lm[17]);

  const forward = midMcp.clone().sub(wrist);
  const knuckle = indexMcp.clone().sub(pinkyMcp);
  if (forward.lengthSq() < 1e-6 || knuckle.lengthSq() < 1e-6) {
    return { quaternion: new THREE.Quaternion(), palmNormalZ: 1 };
  }
  forward.normalize();
  knuckle.normalize();

  // Consistent Right (+X), Dorsal Up (+Y), Wrist-Back (+Z) basis so fingers point along -Z
  const rightAxis = side === 'right' ? knuckle.clone().negate() : knuckle.clone();
  const zBack = forward.clone().negate();
  const upAxis = new THREE.Vector3().crossVectors(zBack, rightAxis);
  if (upAxis.lengthSq() < 1e-6) {
    return { quaternion: new THREE.Quaternion(), palmNormalZ: 1 };
  }
  upAxis.normalize();
  rightAxis.crossVectors(upAxis, zBack).normalize();

  // Foreshortening factor: |upAxis.z| tells how face-on the palm is to the camera lens!
  const palmNormalZ = Math.abs(upAxis.z);

  const rotMat = new THREE.Matrix4().makeBasis(rightAxis, upAxis, zBack);
  const camQuat = new THREE.Quaternion().setFromRotationMatrix(rotMat);

  const mountQuat = new THREE.Quaternion();
  if (mount === 'bottom') {
    mountQuat.setFromEuler(new THREE.Euler(invertBottomZ ? Math.PI / 2 : -Math.PI / 2, 0, 0, 'YXZ'));
  } else if (mount === 'side-left') {
    mountQuat.setFromEuler(new THREE.Euler(0, Math.PI / 2, 0, 'YXZ'));
  } else if (mount === 'side-right') {
    mountQuat.setFromEuler(new THREE.Euler(0, -Math.PI / 2, 0, 'YXZ'));
  }

  // Apply ergonomic user-facing pitch baseline (-35 deg) so holding your hand comfortably
  // angled up in front of a laptop webcam aims the virtual hand forward toward the table/wheel!
  const ergonomicOffset = mount === 'front'
    ? new THREE.Quaternion().setFromEuler(new THREE.Euler(-0.62, 0, 0, 'YXZ'))
    : new THREE.Quaternion();

  return { quaternion: mountQuat.multiply(camQuat).multiply(ergonomicOffset), palmNormalZ };
}

/**
 * Extracts monocular foreshortening-compensated depth, 3D position, 5-finger joints, and full rotation.
 */
function extractObservation(lm, worldLm, side, mount, opts) {
  const { mirror, invertDepth, invertBottomZ, reachScale, depthGain, depthOffset, bounds } = opts;
  const wrist = lm[0];
  const indexMcp = lm[5];
  const midMcp = lm[9];
  const pinkyMcp = lm[17];

  const px = (wrist.x + indexMcp.x + midMcp.x + pinkyMcp.x) * 0.25;
  const py = (wrist.y + indexMcp.y + midMcp.y + pinkyMcp.y) * 0.25;

  const { quaternion, palmNormalZ } = computeHandBasis(worldLm, lm, side, mount, mirror, invertBottomZ);
  const five = solveFiveFingers(worldLm, lm, side);

  // === PINHOLE CAMERA INVERSE-SIZE LAW MONOCULAR Z-DEPTH (Normalized by Webcam FOV Focal Length) ===
  // Uses rigid, fist-invariant palm spans: Wrist(0)->MiddleMCP(9) & IndexMCP(5)->PinkyMCP(17)
  const d09 = dist2(wrist, midMcp);
  const d517 = dist2(indexMcp, pinkyMcp);
  const triArea2D = Math.abs(
    (indexMcp.x - wrist.x) * (pinkyMcp.y - wrist.y) - (pinkyMcp.x - wrist.x) * (indexMcp.y - wrist.y)
  ) * 0.5;
  const compensatedAreaScale = Math.sqrt(triArea2D / Math.max(0.32, palmNormalZ));

  // Apparent observed palm size S_obs combining 0->9 span, 5->17 width & foreshortening-compensated area
  const sObserved = Math.max(0.035, d09 * 0.42 + d517 * 0.33 + compensatedAreaScale * 0.25);

  // Normalized pinhole focal length for standard 62° horizontal webcam FOV: f = 1 / (2 * tan(fov/2))
  const fovRad = THREE.MathUtils.degToRad(62);
  const focalNorm = 1.0 / (2.0 * Math.tan(fovRad * 0.5)); // ≈ 0.833
  const sReferenceMeters = 0.088; // Typical adult anatomical palm reference span (~8.8 cm)

  // Pinhole inverse-size law: Z_cam (meters from camera lens) = (S_ref * f_norm) / S_obs
  const zCameraMeters = THREE.MathUtils.clamp((sReferenceMeters * focalNorm) / sObserved, 0.20, 1.35);
  // Map physical reach range [0.78m far -> 0.28m close to lens] to normalized depth [0.0 -> 1.0]
  const depthNorm = THREE.MathUtils.clamp((0.78 - zCameraMeters) / (0.78 - 0.28), 0, 1);
  const depthMetric = sObserved;

  const u = mirror ? 1 - px : px;
  const v = 1 - py;

  const xHalf = (bounds.maxX - bounds.minX) * 0.5 * reachScale;
  const xCenter = (bounds.minX + bounds.maxX) * 0.5;
  const zHalf = (bounds.maxZ - bounds.minZ) * 0.5;
  const zCenter = (bounds.minZ + bounds.maxZ) * 0.5;

  let x, y, z;
  let planes = [];

  if (mount === 'front') {
    x = xCenter + (u - 0.5) * 2 * xHalf * 1.18;
    y = THREE.MathUtils.lerp(bounds.minY, bounds.maxY, THREE.MathUtils.clamp((v - 0.1) / 0.78, 0, 1));
    // User-facing depth: reaching forward toward the screen/camera increases palm size (depthNorm -> 1),
    // which moves the virtual hand FORWARD into the scene (bounds.maxZ -> bounds.minZ)!
    const dFactor = invertDepth ? 1 - depthNorm : depthNorm;
    const zRaw = THREE.MathUtils.lerp(bounds.maxZ, bounds.minZ, dFactor);
    z = zCenter + (zRaw - zCenter) * depthGain + depthOffset;
    planes = ['Coronal (X-Y)', 'Monocular Depth (Z)'];
  } else if (mount === 'bottom') {
    x = xCenter + (u - 0.5) * 2 * xHalf * 1.18;
    const zNorm = invertBottomZ ? v : 1 - v;
    z = zCenter + (zNorm - 0.5) * 2 * zHalf * 1.15 * depthGain + depthOffset;
    y = THREE.MathUtils.lerp(bounds.maxY, bounds.minY, depthNorm);
    planes = ['Transverse (X-Z)', 'Sagittal'];
  } else {
    const zSign = mount === 'side-left' ? 1 : -1;
    z = zCenter + (u - 0.5) * 2 * zHalf * 1.15 * zSign * depthGain + depthOffset;
    y = THREE.MathUtils.lerp(bounds.minY, bounds.maxY, THREE.MathUtils.clamp((v - 0.1) / 0.78, 0, 1));
    x = xCenter + THREE.MathUtils.lerp(xHalf, -xHalf, depthNorm) * zSign;
    planes = ['Sagittal (Y-Z)'];
  }

  return {
    mount,
    x,
    y,
    z,
    depthNorm,
    zCameraMeters,
    palmSize: depthMetric,
    quaternion,
    fingerJoints: five.fingerJoints,
    curls: five.curls,
    splayDeg: five.splayDeg,
    meanFlex: five.meanFlex,
    grip: five.grip,
    pinch: five.pinch,
    isPinch: five.isPinch,
    isFist: five.isFist,
    thumbIndexDistMeters: five.thumbIndexDistMeters,
    planes,
    confidence: Math.min(1, depthMetric * 5.0),
  };
}

export class CameraTracker {
  constructor({ primaryVideo, primaryCanvas, secondaryVideo, secondaryCanvas, onStatus, onDevices }) {
    this.primaryVideo = primaryVideo;
    this.primaryCanvas = primaryCanvas;
    this.secondaryVideo = secondaryVideo;
    this.secondaryCanvas = secondaryCanvas;
    this.onStatus = onStatus || (() => {});
    this.onDevices = onDevices || (() => {});

    this.devices = [];
    this.primaryDeviceId = '';
    this.secondaryDeviceId = '';
    this.dualCameraEnabled = false;

    this.primaryMount = 'front';
    this.secondaryMount = 'front';
    this.mirror = true;
    this.swapHands = false;
    this.invertDepth = false;
    this.invertBottomZ = false;
    this.rotationEnabled = true;
    this.depthGain = 1.15;
    this.depthOffset = 0.0;
    this.reachScale = 1.05;

    this._rotTare = { left: new THREE.Quaternion(), right: new THREE.Quaternion() };
    this._rawQuat = { left: new THREE.Quaternion(), right: new THREE.Quaternion() };

    // Per-hand adaptive One-Euro filters for ultra-smooth monocular 3D depth & position
    this._filters = {
      left: {
        x: new OneEuroFilter(1.5, 0.35),
        y: new OneEuroFilter(1.5, 0.35),
        z: new OneEuroFilter(1.1, 0.25),
      },
      right: {
        x: new OneEuroFilter(1.5, 0.35),
        y: new OneEuroFilter(1.5, 0.35),
        z: new OneEuroFilter(1.1, 0.25),
      },
    };

    this.primaryStream = null;
    this.secondaryStream = null;
    this.primaryLandmarker = null;
    this.secondaryLandmarker = null;
    this.running = false;
    this.modelLoading = false;
    this.modelReady = false;

    this._lastPrimaryTs = -1;
    this._lastSecondaryTs = -1;

    this._primaryObs = { left: null, right: null };
    this._secondaryObs = { left: null, right: null };

    const makeSlot = (x) => ({
      detected: false,
      lastSeen: 0,
      position: new THREE.Vector3(x, TABLE_TOP_Y + 0.28, 0.16),
      forearmQuat: new THREE.Quaternion().setFromEuler(new THREE.Euler(-0.18, 0, 0, 'YXZ')),
      wristQuat: new THREE.Quaternion().setFromEuler(new THREE.Euler(-0.14, 0, 0, 'YXZ')),
      quaternion: new THREE.Quaternion().setFromEuler(new THREE.Euler(-0.32, 0, 0, 'YXZ')),
      fingerJoints: [
        { spread: 0.45, lift: 0.2, mcp: 0.1, ip: 0.1 },
        { splay: 0.08, mcp: 0.1, pip: 0.12, dip: 0.08 },
        { splay: 0.0,  mcp: 0.1, pip: 0.12, dip: 0.08 },
        { splay: -0.06, mcp: 0.1, pip: 0.12, dip: 0.08 },
        { splay: -0.14, mcp: 0.1, pip: 0.12, dip: 0.08 },
      ],
      curls: [0, 0, 0, 0, 0],
      splayDeg: [26, 5, 0, -3, -8],
      meanFlex: 0,
      grip: 0,
      pinch: 0,
      depthNorm: 0.5,
      depthCm: 53,
      eulerDeg: { wristPitch: 0, wristYaw: 0, forearmRoll: 0 },
      planes: [],
    });

    this.latest = { left: makeSlot(-0.24), right: makeSlot(0.24) };
  }

  calibrateNeutralRotation() {
    const neutral = new THREE.Quaternion().setFromEuler(new THREE.Euler(-0.22, 0, 0, 'YXZ'));
    for (const side of ['left', 'right']) {
      if (this.latest[side].detected) {
        this._rotTare[side].copy(neutral).multiply(this._rawQuat[side].clone().invert());
      } else {
        this._rotTare[side].identity();
      }
    }
  }

  resetRotationCalibration() {
    this._rotTare.left.identity();
    this._rotTare.right.identity();
  }

  resetFilters() {
    for (const side of ['left', 'right']) {
      this._filters[side].x.reset();
      this._filters[side].y.reset();
      this._filters[side].z.reset();
    }
  }

  async refreshDevices() {
    if (!navigator.mediaDevices || !navigator.mediaDevices.enumerateDevices) {
      this.onStatus('Camera API unavailable (use HTTPS or localhost)', 'error');
      return [];
    }
    try {
      const all = await navigator.mediaDevices.enumerateDevices();
      this.devices = all.filter((d) => d.kind === 'videoinput');
      if (!this.primaryDeviceId && this.devices[0]) {
        this.primaryDeviceId = this.devices[0].deviceId;
      }
      if (!this.secondaryDeviceId && this.devices[1]) {
        this.secondaryDeviceId = this.devices[1].deviceId;
      }
      this.onDevices(this.devices, this.primaryDeviceId, this.secondaryDeviceId);
      return this.devices;
    } catch (err) {
      this.onStatus(`Device list error: ${err.message}`, 'error');
      return [];
    }
  }

  async _ensureModels(needSecondary = false) {
    if (this.modelReady && (!needSecondary || this.secondaryLandmarker)) return;
    if (this.modelLoading) return;

    this.modelLoading = true;
    this.onStatus('Loading MediaPipe 5-Finger 3D Hand AI...', 'loading');
    try {
      const visionModule = await import(MP_BUNDLE_URL);
      const { FilesetResolver, HandLandmarker } = visionModule;
      const vision = await FilesetResolver.forVisionTasks(MP_WASM_URL);

      const createLandmarker = async () => {
        try {
          return await HandLandmarker.createFromOptions(vision, {
            baseOptions: { modelAssetPath: HAND_MODEL_URL, delegate: 'GPU' },
            runningMode: 'VIDEO',
            numHands: 2,
            minHandDetectionConfidence: 0.5,
            minHandPresenceConfidence: 0.5,
            minTrackingConfidence: 0.5,
          });
        } catch {
          return await HandLandmarker.createFromOptions(vision, {
            baseOptions: { modelAssetPath: HAND_MODEL_URL, delegate: 'CPU' },
            runningMode: 'VIDEO',
            numHands: 2,
            minHandDetectionConfidence: 0.5,
            minHandPresenceConfidence: 0.5,
            minTrackingConfidence: 0.5,
          });
        }
      };

      if (!this.primaryLandmarker) this.primaryLandmarker = await createLandmarker();
      if (needSecondary && !this.secondaryLandmarker) this.secondaryLandmarker = await createLandmarker();
      this.modelReady = true;
    } finally {
      this.modelLoading = false;
    }
  }

  async start() {
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      this.onStatus('Browser blocked camera access (use HTTPS or localhost)', 'error');
      return false;
    }
    try {
      this.stopStreams();
      this.resetFilters();
      this.onStatus('Requesting camera permission...', 'loading');

      const primaryConstraints = {
        video: {
          ...(this.primaryDeviceId ? { deviceId: { exact: this.primaryDeviceId } } : { facingMode: 'user' }),
          width: { ideal: 640 },
          height: { ideal: 480 },
          frameRate: { ideal: 30 },
        },
        audio: false,
      };
      this.primaryStream = await navigator.mediaDevices.getUserMedia(primaryConstraints);
      this.primaryVideo.srcObject = this.primaryStream;
      await this.primaryVideo.play();

      await this.refreshDevices();
      const activeTrack = this.primaryStream.getVideoTracks()[0];
      if (activeTrack) {
        const settings = activeTrack.getSettings();
        if (settings.deviceId) this.primaryDeviceId = settings.deviceId;
        if (!this.secondaryDeviceId) {
          const other = this.devices.find((d) => d.deviceId !== this.primaryDeviceId);
          if (other) this.secondaryDeviceId = other.deviceId;
        }
        this.onDevices(this.devices, this.primaryDeviceId, this.secondaryDeviceId);
      }

      if (this.dualCameraEnabled && this.secondaryDeviceId && this.secondaryDeviceId !== this.primaryDeviceId) {
        await this._startSecondaryStream();
      }

      await this._ensureModels(this.dualCameraEnabled);
      this.running = true;
      this.onStatus(
        this.dualCameraEnabled && this.secondaryStream
          ? `Dual-Cam Active (${this.primaryMount.toUpperCase()} + ${this.secondaryMount.toUpperCase()})`
          : 'Single-Cam 5-Finger 3D Tracking Active',
        'active'
      );
      return true;
    } catch (err) {
      this.running = false;
      this.onStatus(`Camera error: ${err.message || err.name}`, 'error');
      return false;
    }
  }

  async _startSecondaryStream() {
    if (!this.secondaryDeviceId || this.secondaryDeviceId === this.primaryDeviceId) return;
    try {
      this.secondaryStream = await navigator.mediaDevices.getUserMedia({
        video: {
          deviceId: { exact: this.secondaryDeviceId },
          width: { ideal: 480 },
          height: { ideal: 360 },
          frameRate: { ideal: 30 },
        },
        audio: false,
      });
      this.secondaryVideo.srcObject = this.secondaryStream;
      await this.secondaryVideo.play();
    } catch (err) {
      console.warn('Secondary camera failed to start:', err);
      this.secondaryStream = null;
    }
  }

  stopStreams() {
    if (this.primaryStream) {
      this.primaryStream.getTracks().forEach((t) => t.stop());
      this.primaryStream = null;
    }
    if (this.secondaryStream) {
      this.secondaryStream.getTracks().forEach((t) => t.stop());
      this.secondaryStream = null;
    }
    this.primaryVideo.srcObject = null;
    this.secondaryVideo.srcObject = null;
  }

  stop() {
    this.running = false;
    this.stopStreams();
    this.onStatus('Camera Paused', 'idle');
  }

  async setPrimaryDevice(deviceId) {
    this.primaryDeviceId = deviceId;
    if (this.secondaryDeviceId === deviceId) {
      const alt = this.devices.find((d) => d.deviceId !== deviceId);
      this.secondaryDeviceId = alt ? alt.deviceId : '';
    }
    this.onDevices(this.devices, this.primaryDeviceId, this.secondaryDeviceId);
    if (this.running) await this.start();
  }

  async setSecondaryDevice(deviceId) {
    this.secondaryDeviceId = deviceId;
    this.onDevices(this.devices, this.primaryDeviceId, this.secondaryDeviceId);
    if (this.running && this.dualCameraEnabled) await this.start();
  }

  async swapCameras() {
    if (this.devices.length < 2) return;
    const prevPrimary = this.primaryDeviceId;
    const nextPrimary =
      this.secondaryDeviceId && this.secondaryDeviceId !== prevPrimary
        ? this.secondaryDeviceId
        : this.devices.find((d) => d.deviceId !== prevPrimary)?.deviceId;
    if (!nextPrimary) return;
    this.primaryDeviceId = nextPrimary;
    this.secondaryDeviceId = prevPrimary;
    this.onDevices(this.devices, this.primaryDeviceId, this.secondaryDeviceId);
    if (this.running) await this.start();
  }

  async setDualCamera(enabled) {
    this.dualCameraEnabled = enabled;
    if (this.running) await this.start();
  }

  update(nowMs, bounds = WORKSPACE_BOUNDS) {
    if (!this.running || !this.primaryLandmarker) return this.latest;

    let updated = false;

    if (
      this.primaryVideo.readyState >= 2 &&
      this.primaryVideo.currentTime !== this._lastPrimaryTs
    ) {
      this._lastPrimaryTs = this.primaryVideo.currentTime;
      const res1 = this.primaryLandmarker.detectForVideo(this.primaryVideo, nowMs);
      this._storeObservations(res1, this.primaryMount, this._primaryObs, bounds);
      this._drawOverlay(
        this.primaryCanvas,
        this.primaryVideo,
        res1,
        this.dualCameraEnabled
          ? `CAM 1 · ${MOUNT_LABELS[this.primaryMount] || this.primaryMount.toUpperCase()}`
          : 'SINGLE CAM · 5-FINGER 3D DEPTH'
      );
      updated = true;
    }

    if (
      this.dualCameraEnabled &&
      this.secondaryStream &&
      this.secondaryLandmarker &&
      this.secondaryVideo.readyState >= 2 &&
      this.secondaryVideo.currentTime !== this._lastSecondaryTs
    ) {
      this._lastSecondaryTs = this.secondaryVideo.currentTime;
      const res2 = this.secondaryLandmarker.detectForVideo(this.secondaryVideo, nowMs);
      this._storeObservations(res2, this.secondaryMount, this._secondaryObs, bounds);
      this._drawOverlay(
        this.secondaryCanvas,
        this.secondaryVideo,
        res2,
        `CAM 2 · ${MOUNT_LABELS[this.secondaryMount] || this.secondaryMount.toUpperCase()}`
      );
      updated = true;
    } else if (!this.dualCameraEnabled) {
      this._secondaryObs.left = null;
      this._secondaryObs.right = null;
    }

    if (updated) {
      this._fuseHands(nowMs, bounds);
    }

    for (const side of ['left', 'right']) {
      if (nowMs - this.latest[side].lastSeen > 900) {
        this.latest[side].detected = false;
      }
    }

    return this.latest;
  }

  _classifySide(handednessEntry) {
    // @mediapipe/tasks-vision >= 0.10.5 natively reports subject-relative handedness on raw video:
    // physical Left hand -> "Left", physical Right hand -> "Right" (no mirror swap needed!).
    const raw = handednessEntry?.[0]?.categoryName || 'Right';
    const base = raw === 'Left' ? 'left' : 'right';
    return this.swapHands ? (base === 'left' ? 'right' : 'left') : base;
  }

  _storeObservations(res, mount, targetMap, bounds) {
    targetMap.left = null;
    targetMap.right = null;
    if (!res?.landmarks?.length) return;

    const opts = {
      mirror: mount === 'side-left' || mount === 'side-right' ? false : this.mirror,
      invertDepth: this.invertDepth,
      invertBottomZ: this.invertBottomZ,
      reachScale: this.reachScale,
      depthGain: this.depthGain,
      depthOffset: this.depthOffset,
      bounds,
    };

    res.landmarks.forEach((lm, idx) => {
      const side = this._classifySide(res.handednesses?.[idx]);
      const worldLm = res.worldLandmarks?.[idx] || null;
      targetMap[side] = extractObservation(lm, worldLm, side, mount, opts);
    });
  }

  _fuseHands(nowMs, bounds) {
    const tSec = nowMs / 1000;

    for (const side of ['left', 'right']) {
      const o1 = this._primaryObs[side];
      const o2 = this.dualCameraEnabled ? this._secondaryObs[side] : null;
      if (!o1 && !o2) continue;

      const slot = this.latest[side];
      slot.detected = true;
      slot.lastSeen = nowMs;

      let x, y, z, fingerJoints, curls, splayDeg, meanFlex, grip, pinch, rawQuat, depthNorm, zCameraMeters;
      const planes = new Set();

      if (o1 && o2) {
        o1.planes.forEach((p) => planes.add(p));
        o2.planes.forEach((p) => planes.add(p));

        const pair = [o1, o2];
        const bottomObs = pair.find((o) => o.mount === 'bottom');
        const frontObs = pair.find((o) => o.mount === 'front');
        const sideObs = pair.find((o) => o.mount === 'side-left' || o.mount === 'side-right');

        if (bottomObs && frontObs) {
          x = frontObs.x * 0.6 + bottomObs.x * 0.4;
          y = frontObs.y;
          z = bottomObs.z;
        } else if (bottomObs && sideObs) {
          x = bottomObs.x;
          y = sideObs.y;
          z = bottomObs.z * 0.55 + sideObs.z * 0.45;
        } else if (frontObs && sideObs) {
          x = frontObs.x;
          y = frontObs.y * 0.55 + sideObs.y * 0.45;
          z = sideObs.z;
        } else {
          x = (o1.x + o2.x) * 0.5;
          y = (o1.y + o2.y) * 0.5;
          z = (o1.z + o2.z) * 0.5;
        }

        const w1 = o1.confidence / Math.max(0.01, o1.confidence + o2.confidence);
        fingerJoints = [
          {
            spread: (o1.fingerJoints[0].spread || 0) * w1 + (o2.fingerJoints[0].spread || 0) * (1 - w1),
            lift: (o1.fingerJoints[0].lift || 0) * w1 + (o2.fingerJoints[0].lift || 0) * (1 - w1),
            mcp: (o1.fingerJoints[0].mcp || 0) * w1 + (o2.fingerJoints[0].mcp || 0) * (1 - w1),
            ip: (o1.fingerJoints[0].ip || 0) * w1 + (o2.fingerJoints[0].ip || 0) * (1 - w1),
          },
          ...[1, 2, 3, 4].map((i) => ({
            splay: o1.fingerJoints[i].splay * w1 + o2.fingerJoints[i].splay * (1 - w1),
            mcp: o1.fingerJoints[i].mcp * w1 + o2.fingerJoints[i].mcp * (1 - w1),
            pip: o1.fingerJoints[i].pip * w1 + o2.fingerJoints[i].pip * (1 - w1),
            dip: o1.fingerJoints[i].dip * w1 + o2.fingerJoints[i].dip * (1 - w1),
          })),
        ];
        curls = [0, 1, 2, 3, 4].map((i) => o1.curls[i] * w1 + o2.curls[i] * (1 - w1));
        splayDeg = [0, 1, 2, 3, 4].map((i) => Math.round(o1.splayDeg[i] * w1 + o2.splayDeg[i] * (1 - w1)));
        meanFlex = o1.meanFlex * w1 + o2.meanFlex * (1 - w1);
        grip = Math.max(o1.grip, o2.grip);
        pinch = Math.max(o1.pinch, o2.pinch);
        depthNorm = o1.depthNorm * w1 + o2.depthNorm * (1 - w1);
        zCameraMeters = o1.zCameraMeters * w1 + o2.zCameraMeters * (1 - w1);
        rawQuat = o1.quaternion.clone().slerp(o2.quaternion, 1 - w1);
      } else {
        const obs = o1 || o2;
        obs.planes.forEach((p) => planes.add(p));
        x = obs.x;
        y = obs.y;
        z = obs.z;
        fingerJoints = obs.fingerJoints;
        curls = obs.curls;
        splayDeg = obs.splayDeg;
        meanFlex = obs.meanFlex;
        grip = obs.grip;
        pinch = obs.pinch;
        depthNorm = obs.depthNorm;
        zCameraMeters = obs.zCameraMeters;
        rawQuat = obs.quaternion.clone();
      }

      // Apply adaptive One-Euro filtering (generous unclamped movement space!)
      const flt = this._filters[side];
      const fx = flt.x.filter(x, tSec);
      const fy = flt.y.filter(y, tSec);
      const fz = flt.z.filter(z, tSec);

      slot.position.set(fx, fy, fz);
      slot.fingerJoints = fingerJoints;
      slot.curls = curls;
      slot.splayDeg = splayDeg;
      slot.meanFlex = meanFlex;
      slot.grip = grip;
      slot.pinch = pinch;
      slot.isPinch = pinch >= 0.80;
      slot.isFist = Boolean((o1 && o1.isFist) || (o2 && o2.isFist));
      slot.thumbIndexDistMeters = (o1 || o2)?.thumbIndexDistMeters ?? 0.1;
      slot.depthNorm = depthNorm;
      slot.depthCm = Math.round(zCameraMeters * 100);
      slot.planes = Array.from(planes);

      // UNLIMITED 360° Swing-Twist Quaternion Decomposition (Zero Euler Clamps, Zero Gimbal Lock!)
      this._rawQuat[side].copy(rawQuat);
      if (this.rotationEnabled) {
        const calQuat = this._rotTare[side].clone().multiply(rawQuat);
        slot.quaternion.copy(calQuat);

        // Extract pure unclamped Forearm Twist around longitudinal Z axis
        const twist = new THREE.Quaternion(0, 0, calQuat.z, calQuat.w);
        if (twist.lengthSq() > 1e-6) twist.normalize();
        else twist.identity();

        // Remaining 3D Swing (wrist pitch + yaw orthogonal to forearm axis, unlimited 360°!)
        const swing = twist.clone().invert().multiply(calQuat);
        const id = new THREE.Quaternion();
        slot.forearmQuat.copy(twist).multiply(id.clone().slerp(swing, 0.35));
        slot.wristQuat.copy(id.clone().slerp(swing, 0.65));

        const e = new THREE.Euler().setFromQuaternion(calQuat, 'YXZ');
        slot.eulerDeg = {
          wristPitch: Math.round(THREE.MathUtils.radToDeg(e.x)),
          wristYaw: Math.round(THREE.MathUtils.radToDeg(e.y)),
          forearmRoll: Math.round(THREE.MathUtils.radToDeg(e.z)),
        };
      } else {
        slot.forearmQuat.setFromEuler(new THREE.Euler(-0.18, 0, 0, 'YXZ'));
        slot.wristQuat.setFromEuler(new THREE.Euler(-0.14, 0, 0, 'YXZ'));
        slot.quaternion.setFromEuler(new THREE.Euler(-0.32, 0, 0, 'YXZ'));
        slot.eulerDeg = { wristPitch: -18, wristYaw: 0, forearmRoll: 0 };
      }
    }
  }

  _drawOverlay(canvas, video, res, badgeText) {
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    const w = canvas.width;
    const h = canvas.height;
    ctx.clearRect(0, 0, w, h);

    ctx.save();
    if (this.mirror) {
      ctx.translate(w, 0);
      ctx.scale(-1, 1);
    }
    ctx.drawImage(video, 0, 0, w, h);

    if (res?.landmarks?.length) {
      res.landmarks.forEach((lm, idx) => {
        const side = this._classifySide(res.handednesses?.[idx]);
        const color = side === 'left' ? '#38bdf8' : '#f59e0b';

        // All 21 skeleton connections
        ctx.strokeStyle = 'rgba(255, 255, 255, 0.52)';
        ctx.lineWidth = 1.5;
        for (const [a, b] of HAND_CONNECTIONS) {
          ctx.beginPath();
          ctx.moveTo(lm[a].x * w, lm[a].y * h);
          ctx.lineTo(lm[b].x * w, lm[b].y * h);
          ctx.stroke();
        }

        // Palm basis triad (green = wrist->middle forward, red = knuckle axis for forearm roll)
        ctx.strokeStyle = '#34d399';
        ctx.lineWidth = 2.4;
        ctx.beginPath();
        ctx.moveTo(lm[0].x * w, lm[0].y * h);
        ctx.lineTo(lm[9].x * w, lm[9].y * h);
        ctx.stroke();

        ctx.strokeStyle = '#f43f5e';
        ctx.lineWidth = 2.0;
        ctx.beginPath();
        ctx.moveTo(lm[17].x * w, lm[17].y * h);
        ctx.lineTo(lm[5].x * w, lm[5].y * h);
        ctx.stroke();

        // Highlight ALL FIVE tracked fingertips (Thumb=4, Index=8, Middle=12, Ring=16, Pinky=20)
        for (const tipIdx of FINGER_TIPS) {
          ctx.fillStyle = color;
          ctx.beginPath();
          ctx.arc(lm[tipIdx].x * w, lm[tipIdx].y * h, 4.6, 0, Math.PI * 2);
          ctx.fill();
          ctx.strokeStyle = '#0f172a';
          ctx.lineWidth = 1.4;
          ctx.stroke();
        }
      });
    }
    ctx.restore();

    // Badge
    ctx.fillStyle = 'rgba(10, 15, 26, 0.78)';
    ctx.fillRect(6, 6, Math.min(w - 12, badgeText.length * 6.3 + 14), 18);
    ctx.fillStyle = '#e2e8f0';
    ctx.font = '600 9.5px "SF Mono", Menlo, monospace';
    ctx.fillText(badgeText, 12, 18);
  }
}
