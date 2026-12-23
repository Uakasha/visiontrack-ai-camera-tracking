import type {
  HolisticFrameResult,
  LayerVisibility,
  NormalizedLandmark,
} from '../types/tracking';
import {
  FACE_OVAL_LOOP,
  FINGER_GROUPS,
  HAND_PALM_COLOR,
  HAND_PALM_CONNECTIONS,
  LEFT_EYE_LOOP,
  LEFT_EYEBROW_PATH,
  LEFT_IRIS_CENTER,
  LEFT_IRIS_LOOP,
  LIPS_INNER_LOOP,
  LIPS_OUTER_LOOP,
  POSE_CONNECTIONS,
  POSE_JOINT_COLOR,
  POSE_MAIN_JOINTS,
  RIGHT_EYE_LOOP,
  RIGHT_EYEBROW_PATH,
  RIGHT_IRIS_CENTER,
  RIGHT_IRIS_LOOP,
} from './landmarks';
import { computeVideoProjection, type VideoProjection } from './trackingMath';

export interface RenderOptions {
  ctx: CanvasRenderingContext2D;
  viewportWidth: number;
  viewportHeight: number;
  videoWidth: number;
  videoHeight: number;
  result: HolisticFrameResult;
  layers: LayerVisibility;
  mirrored: boolean;
  glowScale?: number;
  faceDotStride?: number;
  drawBody?: boolean;
}

// Reusable zero-allocation scratch buffers for hot-loop landmark projection
const handX = new Float32Array(21);
const handY = new Float32Array(21);
const poseX = new Float32Array(33);
const poseY = new Float32Array(33);
const poseVis = new Float32Array(33);

// Precomputed joint list for pose drawing without Set iteration allocations
const POSE_JOINT_LIST: readonly number[] = Array.from(POSE_MAIN_JOINTS);
const POSE_JOINT_COLORS: readonly string[] = POSE_JOINT_LIST.map(
  (idx) => POSE_JOINT_COLOR[idx] ?? '#38bdf8'
);

// Inline projection helper avoiding per-point object allocations
function projX(
  xNorm: number,
  offsetX: number,
  drawWidth: number,
  viewportWidth: number,
  mirrored: boolean
): number {
  const rawX = offsetX + xNorm * drawWidth;
  return mirrored ? viewportWidth - rawX : rawX;
}

function traceLoop(
  ctx: CanvasRenderingContext2D,
  landmarks: NormalizedLandmark[],
  indices: readonly number[],
  offsetX: number,
  offsetY: number,
  drawWidth: number,
  drawHeight: number,
  viewportWidth: number,
  mirrored: boolean,
  closePath = true
): boolean {
  let started = false;
  for (let i = 0; i < indices.length; i++) {
    const lm = landmarks[indices[i]];
    if (!lm) continue;
    const x = projX(lm.x, offsetX, drawWidth, viewportWidth, mirrored);
    const y = offsetY + lm.y * drawHeight;
    if (!started) {
      ctx.moveTo(x, y);
      started = true;
    } else {
      ctx.lineTo(x, y);
    }
  }
  if (started && closePath) ctx.closePath();
  return started;
}

/**
 * Fast, shadowBlur-free neon hand renderer using batched wide translucent glow
 * under-strokes + crisp bright core strokes + batched joint dots per finger.
 */
function drawHand(
  ctx: CanvasRenderingContext2D,
  landmarks: NormalizedLandmark[],
  projection: VideoProjection,
  viewportWidth: number,
  mirrored: boolean,
  glowScale: number
): void {
  if (landmarks.length < 21) return;

  const { offsetX, offsetY, drawWidth, drawHeight } = projection;
  for (let i = 0; i < 21; i++) {
    const lm = landmarks[i];
    handX[i] = projX(lm.x, offsetX, drawWidth, viewportWidth, mirrored);
    handY[i] = offsetY + lm.y * drawHeight;
  }

  const unit = Math.max(0.75, Math.min(1.45, Math.min(viewportWidth, drawHeight) / 620));
  const useGlow = glowScale > 0.15;

  ctx.save();
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';

  // Palm bridge connections (single batched path)
  ctx.strokeStyle = HAND_PALM_COLOR;
  ctx.globalAlpha = 0.5;
  ctx.lineWidth = 2.0 * unit;
  ctx.beginPath();
  for (let i = 0; i < HAND_PALM_CONNECTIONS.length; i++) {
    const pair = HAND_PALM_CONNECTIONS[i];
    ctx.moveTo(handX[pair[0]], handY[pair[0]]);
    ctx.lineTo(handX[pair[1]], handY[pair[1]]);
  }
  ctx.stroke();

  // Pass 1: per-finger bones (glow under-stroke + crisp core stroke)
  for (let f = 0; f < FINGER_GROUPS.length; f++) {
    const finger = FINGER_GROUPS[f];
    ctx.beginPath();
    for (let c = 0; c < finger.connections.length; c++) {
      const pair = finger.connections[c];
      ctx.moveTo(handX[pair[0]], handY[pair[0]]);
      ctx.lineTo(handX[pair[1]], handY[pair[1]]);
    }

    if (useGlow) {
      ctx.strokeStyle = finger.glow;
      ctx.globalAlpha = 0.28 * glowScale;
      ctx.lineWidth = 7.4 * unit;
      ctx.stroke();
    }

    ctx.strokeStyle = finger.color;
    ctx.globalAlpha = 0.96;
    ctx.lineWidth = 2.7 * unit;
    ctx.stroke();

    // Knuckle discs & outer fingertip halo batched per finger color
    ctx.fillStyle = finger.color;
    if (useGlow) {
      const tx = handX[finger.tip];
      const ty = handY[finger.tip];
      const haloR = 10.5 * unit;
      ctx.globalAlpha = 0.24 * glowScale;
      ctx.beginPath();
      ctx.arc(tx, ty, haloR, 0, Math.PI * 2);
      ctx.fill();
    }

    ctx.globalAlpha = 0.98;
    ctx.beginPath();
    const tipIdx = finger.tip;
    for (let j = 0; j < finger.indices.length; j++) {
      const idx = finger.indices[j];
      const r = idx === tipIdx ? 5.3 * unit : 3.1 * unit;
      const x = handX[idx];
      const y = handY[idx];
      ctx.moveTo(x + r, y);
      ctx.arc(x, y, r, 0, Math.PI * 2);
    }
    ctx.fill();
  }

  // Pass 2: crisp white luminous inner cores batched across the entire hand
  ctx.fillStyle = '#ffffff';
  ctx.globalAlpha = 0.95;
  ctx.beginPath();
  // Wrist root
  const wristR = 2.2 * unit;
  ctx.moveTo(handX[0] + wristR, handY[0]);
  ctx.arc(handX[0], handY[0], wristR, 0, Math.PI * 2);
  for (let f = 0; f < FINGER_GROUPS.length; f++) {
    const finger = FINGER_GROUPS[f];
    for (let j = 0; j < finger.indices.length; j++) {
      const idx = finger.indices[j];
      const r = idx === finger.tip ? 2.1 * unit : 1.15 * unit;
      const x = handX[idx];
      const y = handY[idx];
      ctx.moveTo(x + r, y);
      ctx.arc(x, y, r, 0, Math.PI * 2);
    }
  }
  ctx.fill();

  // Wrist ring accent
  ctx.strokeStyle = '#38bdf8';
  ctx.globalAlpha = 0.78;
  ctx.lineWidth = 1.7 * unit;
  ctx.beginPath();
  const wrOuter = 4.6 * unit;
  ctx.arc(handX[0], handY[0], wrOuter, 0, Math.PI * 2);
  ctx.stroke();

  ctx.restore();
}

function drawFaceMesh(
  ctx: CanvasRenderingContext2D,
  landmarks: NormalizedLandmark[],
  projection: VideoProjection,
  viewportWidth: number,
  mirrored: boolean,
  glowScale: number,
  faceDotStride: number
): void {
  if (landmarks.length < 468) return;

  const { offsetX, offsetY, drawWidth, drawHeight } = projection;
  const unit = Math.max(0.75, Math.min(1.35, Math.min(viewportWidth, drawHeight) / 620));

  ctx.save();
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';

  // Subtle teal face oval outline
  ctx.beginPath();
  if (
    traceLoop(
      ctx,
      landmarks,
      FACE_OVAL_LOOP,
      offsetX,
      offsetY,
      drawWidth,
      drawHeight,
      viewportWidth,
      mirrored,
      true
    )
  ) {
    if (glowScale > 0.25) {
      ctx.strokeStyle = '#2dd4bf';
      ctx.globalAlpha = 0.14 * glowScale;
      ctx.lineWidth = 4.0 * unit;
      ctx.stroke();
    }
    ctx.strokeStyle = '#2dd4bf';
    ctx.globalAlpha = 0.36;
    ctx.lineWidth = 1.2 * unit;
    ctx.stroke();
  }

  // Single batched path for 468 cyan/teal face mesh dots
  ctx.fillStyle = '#22d3ee';
  ctx.globalAlpha = 0.56;
  const radius = Math.max(1.0, 1.3 * unit);
  const count = Math.min(468, landmarks.length);
  const step = Math.max(1, faceDotStride);
  ctx.beginPath();
  for (let i = 0; i < count; i += step) {
    const lm = landmarks[i];
    if (!lm) continue;
    const x = projX(lm.x, offsetX, drawWidth, viewportWidth, mirrored);
    const y = offsetY + lm.y * drawHeight;
    ctx.moveTo(x + radius, y);
    ctx.arc(x, y, radius, 0, Math.PI * 2);
  }
  ctx.fill();

  ctx.restore();
}

function drawEyesAndMouth(
  ctx: CanvasRenderingContext2D,
  landmarks: NormalizedLandmark[],
  projection: VideoProjection,
  viewportWidth: number,
  mirrored: boolean,
  glowScale: number
): void {
  if (landmarks.length < 400) return;

  const { offsetX, offsetY, drawWidth, drawHeight } = projection;
  const unit = Math.max(0.8, Math.min(1.4, Math.min(viewportWidth, drawHeight) / 620));
  const useGlow = glowScale > 0.15;

  ctx.save();
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';

  // Both eyebrows batched together
  ctx.beginPath();
  traceLoop(ctx, landmarks, LEFT_EYEBROW_PATH, offsetX, offsetY, drawWidth, drawHeight, viewportWidth, mirrored, false);
  traceLoop(ctx, landmarks, RIGHT_EYEBROW_PATH, offsetX, offsetY, drawWidth, drawHeight, viewportWidth, mirrored, false);
  ctx.strokeStyle = '#38bdf8';
  ctx.globalAlpha = 0.65;
  ctx.lineWidth = 1.55 * unit;
  ctx.stroke();

  // Both eye contours batched together (glow under-stroke + vivid cyan line)
  ctx.beginPath();
  traceLoop(ctx, landmarks, LEFT_EYE_LOOP, offsetX, offsetY, drawWidth, drawHeight, viewportWidth, mirrored, true);
  traceLoop(ctx, landmarks, RIGHT_EYE_LOOP, offsetX, offsetY, drawWidth, drawHeight, viewportWidth, mirrored, true);
  if (useGlow) {
    ctx.strokeStyle = '#06b6d4';
    ctx.globalAlpha = 0.28 * glowScale;
    ctx.lineWidth = 5.2 * unit;
    ctx.stroke();
  }
  ctx.strokeStyle = '#67e8f9';
  ctx.globalAlpha = 0.98;
  ctx.lineWidth = 1.95 * unit;
  ctx.stroke();

  // Irises (when Holistic supplies landmarks 468..477)
  if (landmarks.length >= 478) {
    const irises = [
      { loop: LEFT_IRIS_LOOP, center: LEFT_IRIS_CENTER },
      { loop: RIGHT_IRIS_LOOP, center: RIGHT_IRIS_CENTER },
    ];
    for (let k = 0; k < irises.length; k++) {
      const iris = irises[k];
      const centerLm = landmarks[iris.center];
      if (!centerLm) continue;
      const cx = projX(centerLm.x, offsetX, drawWidth, viewportWidth, mirrored);
      const cy = offsetY + centerLm.y * drawHeight;

      let avgR = 0;
      let valid = 0;
      for (let i = 0; i < iris.loop.length; i++) {
        const edgeLm = landmarks[iris.loop[i]];
        if (!edgeLm) continue;
        const ex = projX(edgeLm.x, offsetX, drawWidth, viewportWidth, mirrored);
        const ey = offsetY + edgeLm.y * drawHeight;
        avgR += Math.hypot(ex - cx, ey - cy);
        valid++;
      }
      const r = valid > 0 ? Math.max(2.5 * unit, avgR / valid) : 4 * unit;

      if (useGlow) {
        ctx.fillStyle = '#22d3ee';
        ctx.globalAlpha = 0.24 * glowScale;
        ctx.beginPath();
        ctx.arc(cx, cy, r * 1.45, 0, Math.PI * 2);
        ctx.fill();
      }

      ctx.strokeStyle = '#a5f3fc';
      ctx.globalAlpha = 0.95;
      ctx.lineWidth = 1.55 * unit;
      ctx.beginPath();
      ctx.arc(cx, cy, r, 0, Math.PI * 2);
      ctx.stroke();

      ctx.fillStyle = '#e0f2fe';
      ctx.globalAlpha = 0.96;
      ctx.beginPath();
      ctx.arc(cx, cy, Math.max(1.8, r * 0.34), 0, Math.PI * 2);
      ctx.fill();
    }
  }

  // Outer lip contour (glow + translucent wash + vivid pink/rose outline)
  ctx.beginPath();
  if (
    traceLoop(
      ctx,
      landmarks,
      LIPS_OUTER_LOOP,
      offsetX,
      offsetY,
      drawWidth,
      drawHeight,
      viewportWidth,
      mirrored,
      true
    )
  ) {
    ctx.fillStyle = '#f43f5e';
    ctx.globalAlpha = 0.12;
    ctx.fill();

    if (useGlow) {
      ctx.strokeStyle = '#f43f5e';
      ctx.globalAlpha = 0.26 * glowScale;
      ctx.lineWidth = 6.0 * unit;
      ctx.stroke();
    }
    ctx.strokeStyle = '#fb7185';
    ctx.globalAlpha = 0.98;
    ctx.lineWidth = 2.15 * unit;
    ctx.stroke();
  }

  // Inner lip contour
  ctx.beginPath();
  if (
    traceLoop(
      ctx,
      landmarks,
      LIPS_INNER_LOOP,
      offsetX,
      offsetY,
      drawWidth,
      drawHeight,
      viewportWidth,
      mirrored,
      true
    )
  ) {
    ctx.strokeStyle = '#f9a8d4';
    ctx.globalAlpha = 0.9;
    ctx.lineWidth = 1.4 * unit;
    ctx.stroke();
  }

  ctx.restore();
}

function drawBodyPose(
  ctx: CanvasRenderingContext2D,
  landmarks: NormalizedLandmark[],
  projection: VideoProjection,
  viewportWidth: number,
  mirrored: boolean,
  glowScale: number
): void {
  if (landmarks.length < 33) return;

  const { offsetX, offsetY, drawWidth, drawHeight } = projection;
  const minVisibility = 0.35;
  const unit = Math.max(0.8, Math.min(1.45, Math.min(viewportWidth, drawHeight) / 620));
  const useGlow = glowScale > 0.15;

  for (let i = 0; i < 33; i++) {
    const lm = landmarks[i];
    if (!lm) {
      poseVis[i] = 0;
      continue;
    }
    poseX[i] = projX(lm.x, offsetX, drawWidth, viewportWidth, mirrored);
    poseY[i] = offsetY + lm.y * drawHeight;
    poseVis[i] = lm.visibility ?? 1;
  }

  ctx.save();
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';

  // Fast solid-color bone segments with soft under-glow (no per-frame createLinearGradient)
  for (let i = 0; i < POSE_CONNECTIONS.length; i++) {
    const conn = POSE_CONNECTIONS[i];
    const vA = poseVis[conn.from];
    const vB = poseVis[conn.to];
    if (vA < minVisibility || vB < minVisibility) continue;

    const ax = poseX[conn.from];
    const ay = poseY[conn.from];
    const bx = poseX[conn.to];
    const by = poseY[conn.to];
    const visAlpha = Math.min(0.92, Math.min(vA, vB) + 0.15);

    ctx.beginPath();
    ctx.moveTo(ax, ay);
    ctx.lineTo(bx, by);

    if (useGlow) {
      ctx.strokeStyle = conn.startColor;
      ctx.globalAlpha = 0.22 * glowScale * visAlpha;
      ctx.lineWidth = 8.4 * unit;
      ctx.stroke();
    }

    ctx.strokeStyle = conn.startColor;
    ctx.globalAlpha = visAlpha;
    ctx.lineWidth = 3.1 * unit;
    ctx.stroke();

    // Dual-tone mid-to-end highlight overlay for rich rainbow look without gradient allocations
    ctx.beginPath();
    ctx.moveTo((ax + bx) * 0.5, (ay + by) * 0.5);
    ctx.lineTo(bx, by);
    ctx.strokeStyle = conn.endColor;
    ctx.stroke();
  }

  // Major skeletal joint discs + halos
  const haloR = 9.2 * unit;
  const discR = 5.0 * unit;
  const coreR = 2.0 * unit;

  for (let i = 0; i < POSE_JOINT_LIST.length; i++) {
    const idx = POSE_JOINT_LIST[i];
    if (poseVis[idx] < minVisibility) continue;
    const x = poseX[idx];
    const y = poseY[idx];
    const color = POSE_JOINT_COLORS[i];

    ctx.fillStyle = color;
    if (useGlow) {
      ctx.globalAlpha = 0.24 * glowScale;
      ctx.beginPath();
      ctx.arc(x, y, haloR, 0, Math.PI * 2);
      ctx.fill();
    }

    ctx.globalAlpha = 0.96;
    ctx.beginPath();
    ctx.arc(x, y, discR, 0, Math.PI * 2);
    ctx.fill();
  }

  // Batched white joint cores in a single draw call
  ctx.fillStyle = '#ffffff';
  ctx.globalAlpha = 0.95;
  ctx.beginPath();
  for (let i = 0; i < POSE_JOINT_LIST.length; i++) {
    const idx = POSE_JOINT_LIST[i];
    if (poseVis[idx] < minVisibility) continue;
    const x = poseX[idx];
    const y = poseY[idx];
    ctx.moveTo(x + coreR, y);
    ctx.arc(x, y, coreR, 0, Math.PI * 2);
  }
  ctx.fill();

  ctx.restore();
}

/**
 * Draws active tracking layers in z-order:
 * Body Skeleton -> Face Mesh -> Eyes & Mouth -> Hands (topmost, brightest).
 */
export function renderHolisticOverlay(options: RenderOptions): void {
  const {
    ctx,
    viewportWidth,
    viewportHeight,
    videoWidth,
    videoHeight,
    result,
    layers,
    mirrored,
    glowScale = 1,
    faceDotStride = 1,
    drawBody = true,
  } = options;

  if (
    viewportWidth <= 0 ||
    viewportHeight <= 0 ||
    videoWidth <= 0 ||
    videoHeight <= 0
  ) {
    return;
  }

  const projection = computeVideoProjection(
    videoWidth,
    videoHeight,
    viewportWidth,
    viewportHeight,
    'cover'
  );

  if (drawBody && layers.body && result.poseLandmarks.length > 0) {
    drawBodyPose(
      ctx,
      result.poseLandmarks,
      projection,
      viewportWidth,
      mirrored,
      glowScale
    );
  }

  if (layers.face && result.faceLandmarks.length > 0) {
    drawFaceMesh(
      ctx,
      result.faceLandmarks,
      projection,
      viewportWidth,
      mirrored,
      glowScale,
      faceDotStride
    );
  }

  if (layers.eyesMouth && result.faceLandmarks.length > 0) {
    drawEyesAndMouth(
      ctx,
      result.faceLandmarks,
      projection,
      viewportWidth,
      mirrored,
      glowScale
    );
  }

  if (layers.hands) {
    if (result.leftHandLandmarks.length > 0) {
      drawHand(
        ctx,
        result.leftHandLandmarks,
        projection,
        viewportWidth,
        mirrored,
        glowScale
      );
    }
    if (result.rightHandLandmarks.length > 0) {
      drawHand(
        ctx,
        result.rightHandLandmarks,
        projection,
        viewportWidth,
        mirrored,
        glowScale
      );
    }
  }
}

/**
 * Captures the current video frame composited WITH the live tracking overlay
 * into a single PNG Blob, preserving front-camera mirroring and cover alignment.
 */
export function captureCompositedSnapshot(params: {
  video: HTMLVideoElement;
  viewportWidth: number;
  viewportHeight: number;
  result: HolisticFrameResult;
  layers: LayerVisibility;
  mirrored: boolean;
  dpr?: number;
}): Promise<Blob | null> {
  const {
    video,
    viewportWidth,
    viewportHeight,
    result,
    layers,
    mirrored,
    dpr = 1.5,
  } = params;

  const videoWidth = video.videoWidth;
  const videoHeight = video.videoHeight;
  if (!videoWidth || !videoHeight || !viewportWidth || !viewportHeight) {
    return Promise.resolve(null);
  }

  const outScale = Math.max(1, Math.min(2, dpr));
  const offscreen = document.createElement('canvas');
  offscreen.width = Math.round(viewportWidth * outScale);
  offscreen.height = Math.round(viewportHeight * outScale);

  const ctx = offscreen.getContext('2d');
  if (!ctx) return Promise.resolve(null);

  ctx.scale(outScale, outScale);
  ctx.fillStyle = '#05070e';
  ctx.fillRect(0, 0, viewportWidth, viewportHeight);

  const projection = computeVideoProjection(
    videoWidth,
    videoHeight,
    viewportWidth,
    viewportHeight,
    'cover'
  );

  ctx.save();
  if (mirrored) {
    ctx.translate(viewportWidth, 0);
    ctx.scale(-1, 1);
  }
  ctx.drawImage(
    video,
    projection.sourceX,
    projection.sourceY,
    projection.sourceWidth,
    projection.sourceHeight,
    0,
    0,
    viewportWidth,
    viewportHeight
  );
  ctx.restore();

  renderHolisticOverlay({
    ctx,
    viewportWidth,
    viewportHeight,
    videoWidth,
    videoHeight,
    result,
    layers,
    mirrored,
    glowScale: 1,
    faceDotStride: 1,
    drawBody: true,
  });

  ctx.save();
  ctx.font = '600 12px "Outfit", system-ui, sans-serif';
  ctx.fillStyle = 'rgba(241, 245, 249, 0.72)';
  ctx.textAlign = 'right';
  ctx.fillText('VisionTrack AI', viewportWidth - 16, viewportHeight - 14);
  ctx.restore();

  return new Promise((resolve) => {
    offscreen.toBlob((blob) => resolve(blob), 'image/png', 1.0);
  });
}
