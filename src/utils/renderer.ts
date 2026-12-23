import type {
  HolisticFrameResult,
  LayerVisibility,
  NormalizedLandmark,
} from '../types/tracking';
import {
  FACE_OVAL_LOOP,
  FACE_ROBOT_STRUTS,
  FINGER_GROUPS,
  HAND_PALM_COLOR,
  HAND_PALM_OUTLINE,
  JAWLINE_PATH,
  LEFT_EYE_LOOP,
  LEFT_EYEBROW_PATH,
  LEFT_IRIS_CENTER,
  LEFT_IRIS_LOOP,
  LIP_CORNERS,
  LIPS_INNER_LOOP,
  LIPS_OUTER_LOOP,
  NOSE_BASE_PATH,
  NOSE_BRIDGE_PATH,
  NOSE_WING_LEFT,
  NOSE_WING_RIGHT,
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
  tessellationStride?: number;
  faceTessellationEdges?: Uint16Array | null;
  drawBody?: boolean;
}

// Reusable zero-allocation scratch buffers for hot-loop landmark projection
const handX = new Float32Array(21);
const handY = new Float32Array(21);
const faceX = new Float32Array(478);
const faceY = new Float32Array(478);
const poseX = new Float32Array(33);
const poseY = new Float32Array(33);
const poseVis = new Float32Array(33);

const POSE_JOINT_LIST: readonly number[] = Array.from(POSE_MAIN_JOINTS);
const POSE_JOINT_COLORS: readonly string[] = POSE_JOINT_LIST.map(
  (idx) => POSE_JOINT_COLOR[idx] ?? '#38bdf8'
);

function clamp(v: number, lo: number, hi: number): number {
  return v < lo ? lo : v > hi ? hi : v;
}

function projectFaceIntoBuffer(
  landmarks: NormalizedLandmark[],
  projection: VideoProjection,
  viewportWidth: number,
  mirrored: boolean
): number {
  const count = Math.min(478, landmarks.length);
  const { offsetX, offsetY, drawWidth, drawHeight } = projection;
  for (let i = 0; i < count; i++) {
    const lm = landmarks[i];
    if (!lm) continue;
    const rx = offsetX + lm.x * drawWidth;
    faceX[i] = mirrored ? viewportWidth - rx : rx;
    faceY[i] = offsetY + lm.y * drawHeight;
  }
  return count;
}

function traceFaceLoop(
  ctx: CanvasRenderingContext2D,
  indices: readonly number[],
  faceCount: number,
  closePath = true
): boolean {
  let started = false;
  for (let i = 0; i < indices.length; i++) {
    const idx = indices[i];
    if (idx >= faceCount) continue;
    const x = faceX[idx];
    const y = faceY[idx];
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
 * Robotic hand skeleton renderer scaled dynamically to the real detected hand
 * size (wrist-to-middle-MCP distance). Draws palm outline, every finger bone,
 * double-ring mechanical knuckle joints, and targeting-reticle fingertips.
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
    const rx = offsetX + lm.x * drawWidth;
    handX[i] = mirrored ? viewportWidth - rx : rx;
    handY[i] = offsetY + lm.y * drawHeight;
  }

  // Distance-responsive scale derived from wrist(0) -> middle MCP(9) span
  const palmSpan = Math.hypot(handX[9] - handX[0], handY[9] - handY[0]);
  const unit = clamp(palmSpan / 108, 0.55, 1.85);
  const useGlow = glowScale > 0.15;

  ctx.save();
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';

  // Subtle translucent robotic palm plate polygon
  ctx.beginPath();
  ctx.moveTo(handX[HAND_PALM_OUTLINE[0]], handY[HAND_PALM_OUTLINE[0]]);
  for (let i = 1; i < HAND_PALM_OUTLINE.length; i++) {
    ctx.lineTo(handX[HAND_PALM_OUTLINE[i]], handY[HAND_PALM_OUTLINE[i]]);
  }
  ctx.closePath();
  ctx.fillStyle = '#38bdf8';
  ctx.globalAlpha = 0.06;
  ctx.fill();
  ctx.strokeStyle = HAND_PALM_COLOR;
  ctx.globalAlpha = 0.62;
  ctx.lineWidth = 1.6 * unit;
  ctx.stroke();

  // Pass 1: finger skeleton bones & double-ring mechanical joints
  for (let f = 0; f < FINGER_GROUPS.length; f++) {
    const finger = FINGER_GROUPS[f];

    // All finger bones batched per color
    ctx.beginPath();
    for (let c = 0; c < finger.connections.length; c++) {
      const pair = finger.connections[c];
      ctx.moveTo(handX[pair[0]], handY[pair[0]]);
      ctx.lineTo(handX[pair[1]], handY[pair[1]]);
    }

    if (useGlow) {
      ctx.strokeStyle = finger.glow;
      ctx.globalAlpha = 0.25 * glowScale;
      ctx.lineWidth = 6.8 * unit;
      ctx.stroke();
    }

    ctx.strokeStyle = finger.color;
    ctx.globalAlpha = 0.96;
    ctx.lineWidth = 2.4 * unit;
    ctx.stroke();

    // Knuckle joint discs
    const tipIdx = finger.tip;
    ctx.fillStyle = finger.color;
    ctx.globalAlpha = 0.96;
    ctx.beginPath();
    for (let j = 0; j < finger.indices.length; j++) {
      const idx = finger.indices[j];
      const r = idx === tipIdx ? 4.4 * unit : 2.9 * unit;
      const x = handX[idx];
      const y = handY[idx];
      ctx.moveTo(x + r, y);
      ctx.arc(x, y, r, 0, Math.PI * 2);
    }
    ctx.fill();

    // Fingertip robotic reticle ring + soft glow halo
    const tx = handX[tipIdx];
    const ty = handY[tipIdx];
    if (useGlow) {
      ctx.fillStyle = finger.color;
      ctx.globalAlpha = 0.24 * glowScale;
      ctx.beginPath();
      ctx.arc(tx, ty, 9.6 * unit, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.strokeStyle = finger.color;
    ctx.globalAlpha = 0.92;
    ctx.lineWidth = 1.45 * unit;
    ctx.beginPath();
    ctx.arc(tx, ty, 7.2 * unit, 0, Math.PI * 2);
    ctx.stroke();
  }

  // Pass 2: inner bright mechanical pivot cores batched across the entire hand
  ctx.fillStyle = '#ffffff';
  ctx.globalAlpha = 0.96;
  ctx.beginPath();
  const wristCoreR = 2.1 * unit;
  ctx.moveTo(handX[0] + wristCoreR, handY[0]);
  ctx.arc(handX[0], handY[0], wristCoreR, 0, Math.PI * 2);
  for (let f = 0; f < FINGER_GROUPS.length; f++) {
    const finger = FINGER_GROUPS[f];
    for (let j = 0; j < finger.indices.length; j++) {
      const idx = finger.indices[j];
      const r = idx === finger.tip ? 2.0 * unit : 1.15 * unit;
      const x = handX[idx];
      const y = handY[idx];
      ctx.moveTo(x + r, y);
      ctx.arc(x, y, r, 0, Math.PI * 2);
    }
  }
  ctx.fill();

  // Pass 3: crisp wrist servo ring
  ctx.strokeStyle = '#67e8f9';
  ctx.globalAlpha = 0.85;
  ctx.lineWidth = 1.8 * unit;
  ctx.beginPath();
  ctx.arc(handX[0], handY[0], 5.6 * unit, 0, Math.PI * 2);
  ctx.stroke();

  ctx.restore();
}

/**
 * Full robotic face mesh tessellation + jawline + nose bridge/wings + 468 nodes.
 * Uses canonical MediaPipe FACE_LANDMARKS_TESSELATION Uint16Array when available
 * (single batched stroke!), falling back to sculpted anatomical wireframe struts.
 */
function drawFaceMesh(
  ctx: CanvasRenderingContext2D,
  faceCount: number,
  faceUnit: number,
  glowScale: number,
  tessellationStride: number,
  tessellationEdges: Uint16Array | null
): void {
  if (faceCount < 468) return;

  ctx.save();
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';

  // Fine triangulation wireframe hugging every facial contour
  if (tessellationEdges && tessellationEdges.length >= 2) {
    const pairStep = Math.max(1, tessellationStride) * 2;
    ctx.beginPath();
    for (let i = 0; i < tessellationEdges.length - 1; i += pairStep) {
      const a = tessellationEdges[i];
      const b = tessellationEdges[i + 1];
      if (a >= faceCount || b >= faceCount) continue;
      ctx.moveTo(faceX[a], faceY[a]);
      ctx.lineTo(faceX[b], faceY[b]);
    }
    ctx.strokeStyle = '#22d3ee';
    ctx.globalAlpha = 0.22;
    ctx.lineWidth = Math.max(0.55, 0.7 * faceUnit);
    ctx.stroke();
  } else {
    ctx.beginPath();
    for (let s = 0; s < FACE_ROBOT_STRUTS.length; s++) {
      traceFaceLoop(ctx, FACE_ROBOT_STRUTS[s], faceCount, false);
    }
    ctx.strokeStyle = '#22d3ee';
    ctx.globalAlpha = 0.32;
    ctx.lineWidth = Math.max(0.7, 0.9 * faceUnit);
    ctx.stroke();
  }

  // Defined nose bridge, wings, and base
  ctx.beginPath();
  traceFaceLoop(ctx, NOSE_BRIDGE_PATH, faceCount, false);
  traceFaceLoop(ctx, NOSE_WING_LEFT, faceCount, false);
  traceFaceLoop(ctx, NOSE_WING_RIGHT, faceCount, false);
  traceFaceLoop(ctx, NOSE_BASE_PATH, faceCount, false);
  ctx.strokeStyle = '#67e8f9';
  ctx.globalAlpha = 0.58;
  ctx.lineWidth = 1.15 * faceUnit;
  ctx.stroke();

  // Defined upper face oval + sharp lower jawline edge
  ctx.beginPath();
  traceFaceLoop(ctx, FACE_OVAL_LOOP, faceCount, true);
  ctx.strokeStyle = '#2dd4bf';
  ctx.globalAlpha = 0.42;
  ctx.lineWidth = 1.2 * faceUnit;
  ctx.stroke();

  ctx.beginPath();
  traceFaceLoop(ctx, JAWLINE_PATH, faceCount, false);
  if (glowScale > 0.2) {
    ctx.strokeStyle = '#2dd4bf';
    ctx.globalAlpha = 0.16 * glowScale;
    ctx.lineWidth = 3.8 * faceUnit;
    ctx.stroke();
  }
  ctx.strokeStyle = '#5eead4';
  ctx.globalAlpha = 0.76;
  ctx.lineWidth = 1.45 * faceUnit;
  ctx.stroke();

  // Subtle batched landmark vertex dots across all 468 face points (never dropped)
  ctx.fillStyle = '#67e8f9';
  ctx.globalAlpha = 0.5;
  const dotR = Math.max(0.75, 0.95 * faceUnit);
  ctx.beginPath();
  for (let i = 0; i < 468; i++) {
    const x = faceX[i];
    const y = faceY[i];
    ctx.moveTo(x + dotR, y);
    ctx.arc(x, y, dotR, 0, Math.PI * 2);
  }
  ctx.fill();

  ctx.restore();
}

/**
 * Precision robotic eyes, irises/pupils, eyebrows, and complete outer + inner
 * lip contours scaled directly with inter-ocular distance.
 */
function drawEyesAndMouth(
  ctx: CanvasRenderingContext2D,
  faceCount: number,
  faceUnit: number,
  glowScale: number
): void {
  if (faceCount < 400) return;

  const useGlow = glowScale > 0.15;

  ctx.save();
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';

  // Crisp eyebrows
  ctx.beginPath();
  traceFaceLoop(ctx, LEFT_EYEBROW_PATH, faceCount, false);
  traceFaceLoop(ctx, RIGHT_EYEBROW_PATH, faceCount, false);
  ctx.strokeStyle = '#38bdf8';
  ctx.globalAlpha = 0.78;
  ctx.lineWidth = 1.55 * faceUnit;
  ctx.stroke();

  // Eye almond contours (glow + sharp cyan outline)
  ctx.beginPath();
  traceFaceLoop(ctx, LEFT_EYE_LOOP, faceCount, true);
  traceFaceLoop(ctx, RIGHT_EYE_LOOP, faceCount, true);
  if (useGlow) {
    ctx.strokeStyle = '#06b6d4';
    ctx.globalAlpha = 0.28 * glowScale;
    ctx.lineWidth = 4.6 * faceUnit;
    ctx.stroke();
  }
  ctx.strokeStyle = '#67e8f9';
  ctx.globalAlpha = 0.98;
  ctx.lineWidth = 1.85 * faceUnit;
  ctx.stroke();

  // Iris targeting circles, subtle crosshairs & bright pupil cores
  if (faceCount >= 478) {
    const irises = [
      { loop: LEFT_IRIS_LOOP, center: LEFT_IRIS_CENTER },
      { loop: RIGHT_IRIS_LOOP, center: RIGHT_IRIS_CENTER },
    ];
    for (let k = 0; k < irises.length; k++) {
      const iris = irises[k];
      const cx = faceX[iris.center];
      const cy = faceY[iris.center];

      let avgR = 0;
      for (let i = 0; i < iris.loop.length; i++) {
        const idx = iris.loop[i];
        avgR += Math.hypot(faceX[idx] - cx, faceY[idx] - cy);
      }
      const r = Math.max(2.4 * faceUnit, avgR / iris.loop.length);

      if (useGlow) {
        ctx.fillStyle = '#22d3ee';
        ctx.globalAlpha = 0.22 * glowScale;
        ctx.beginPath();
        ctx.arc(cx, cy, r * 1.4, 0, Math.PI * 2);
        ctx.fill();
      }

      // Iris ring
      ctx.strokeStyle = '#a5f3fc';
      ctx.globalAlpha = 0.96;
      ctx.lineWidth = 1.4 * faceUnit;
      ctx.beginPath();
      ctx.arc(cx, cy, r, 0, Math.PI * 2);
      ctx.stroke();

      // Subtle robotic ocular crosshair ticks
      const tickIn = r * 0.65;
      const tickOut = r * 1.18;
      ctx.strokeStyle = '#67e8f9';
      ctx.globalAlpha = 0.65;
      ctx.lineWidth = Math.max(0.7, 0.85 * faceUnit);
      ctx.beginPath();
      ctx.moveTo(cx - tickOut, cy);
      ctx.lineTo(cx - tickIn, cy);
      ctx.moveTo(cx + tickIn, cy);
      ctx.lineTo(cx + tickOut, cy);
      ctx.moveTo(cx, cy - tickOut);
      ctx.lineTo(cx, cy - tickIn);
      ctx.moveTo(cx, cy + tickIn);
      ctx.lineTo(cx, cy + tickOut);
      ctx.stroke();

      // Crisp bright pupil dot
      ctx.fillStyle = '#f0f9ff';
      ctx.globalAlpha = 0.98;
      ctx.beginPath();
      ctx.arc(cx, cy, Math.max(1.6, r * 0.32), 0, Math.PI * 2);
      ctx.fill();
    }
  }

  // Outer lip contour (following exact mouth opening)
  ctx.beginPath();
  if (traceFaceLoop(ctx, LIPS_OUTER_LOOP, faceCount, true)) {
    ctx.fillStyle = '#f43f5e';
    ctx.globalAlpha = 0.12;
    ctx.fill();

    if (useGlow) {
      ctx.strokeStyle = '#f43f5e';
      ctx.globalAlpha = 0.28 * glowScale;
      ctx.lineWidth = 5.4 * faceUnit;
      ctx.stroke();
    }
    ctx.strokeStyle = '#fb7185';
    ctx.globalAlpha = 0.98;
    ctx.lineWidth = 2.0 * faceUnit;
    ctx.stroke();
  }

  // Inner lip contour
  ctx.beginPath();
  if (traceFaceLoop(ctx, LIPS_INNER_LOOP, faceCount, true)) {
    ctx.strokeStyle = '#f9a8d4';
    ctx.globalAlpha = 0.94;
    ctx.lineWidth = 1.35 * faceUnit;
    ctx.stroke();
  }

  // Crisp lip-corner anchor nodes
  ctx.fillStyle = '#fda4af';
  ctx.globalAlpha = 0.95;
  ctx.beginPath();
  const cornerR = 1.8 * faceUnit;
  for (let i = 0; i < LIP_CORNERS.length; i++) {
    const idx = LIP_CORNERS[i];
    if (idx >= faceCount) continue;
    const x = faceX[idx];
    const y = faceY[idx];
    ctx.moveTo(x + cornerR, y);
    ctx.arc(x, y, cornerR, 0, Math.PI * 2);
  }
  ctx.fill();

  ctx.restore();
}

/**
 * Full-body robotic pose skeleton scaled naturally to real shoulder width.
 */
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
  const useGlow = glowScale > 0.15;

  for (let i = 0; i < 33; i++) {
    const lm = landmarks[i];
    if (!lm) {
      poseVis[i] = 0;
      continue;
    }
    const rx = offsetX + lm.x * drawWidth;
    poseX[i] = mirrored ? viewportWidth - rx : rx;
    poseY[i] = offsetY + lm.y * drawHeight;
    poseVis[i] = lm.visibility ?? 1;
  }

  // Distance-responsive scale from shoulder span (11 <-> 12)
  const shoulderSpan =
    poseVis[11] >= minVisibility && poseVis[12] >= minVisibility
      ? Math.hypot(poseX[12] - poseX[11], poseY[12] - poseY[11])
      : Math.min(viewportWidth, drawHeight) * 0.32;
  const unit = clamp(shoulderSpan / 220, 0.62, 1.7);

  ctx.save();
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';

  // Skeletal bones + dual-tone gradient-free highlight + subtle cross-chest rib struts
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
    const isBrace = conn.startColor.startsWith('rgba(');

    ctx.beginPath();
    ctx.moveTo(ax, ay);
    ctx.lineTo(bx, by);

    if (isBrace) {
      ctx.strokeStyle = conn.startColor;
      ctx.globalAlpha = 0.7;
      ctx.lineWidth = 1.4 * unit;
      ctx.stroke();
      continue;
    }

    if (useGlow) {
      ctx.strokeStyle = conn.startColor;
      ctx.globalAlpha = 0.22 * glowScale * visAlpha;
      ctx.lineWidth = 8.0 * unit;
      ctx.stroke();
    }

    ctx.strokeStyle = conn.startColor;
    ctx.globalAlpha = visAlpha;
    ctx.lineWidth = 2.8 * unit;
    ctx.stroke();

    ctx.beginPath();
    ctx.moveTo((ax + bx) * 0.5, (ay + by) * 0.5);
    ctx.lineTo(bx, by);
    ctx.strokeStyle = conn.endColor;
    ctx.stroke();
  }

  // Double-ring robotic mechanical joints
  const haloR = 9.0 * unit;
  const ringR = 6.2 * unit;
  const discR = 4.2 * unit;
  const coreR = 1.9 * unit;

  for (let i = 0; i < POSE_JOINT_LIST.length; i++) {
    const idx = POSE_JOINT_LIST[i];
    if (poseVis[idx] < minVisibility) continue;
    const x = poseX[idx];
    const y = poseY[idx];
    const color = POSE_JOINT_COLORS[i];

    if (useGlow) {
      ctx.fillStyle = color;
      ctx.globalAlpha = 0.22 * glowScale;
      ctx.beginPath();
      ctx.arc(x, y, haloR, 0, Math.PI * 2);
      ctx.fill();
    }

    ctx.strokeStyle = color;
    ctx.globalAlpha = 0.85;
    ctx.lineWidth = 1.35 * unit;
    ctx.beginPath();
    ctx.arc(x, y, ringR, 0, Math.PI * 2);
    ctx.stroke();

    ctx.fillStyle = color;
    ctx.globalAlpha = 0.96;
    ctx.beginPath();
    ctx.arc(x, y, discR, 0, Math.PI * 2);
    ctx.fill();
  }

  // Batched white pivot cores
  ctx.fillStyle = '#ffffff';
  ctx.globalAlpha = 0.96;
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
 * Draws active tracking layers in exact anatomical z-order:
 * Body Skeleton -> Face Mesh Tessellation -> Eyes/Irises/Lips -> Hands (topmost).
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
    tessellationStride = 1,
    faceTessellationEdges = null,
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

  if ((layers.face || layers.eyesMouth) && result.faceLandmarks.length > 0) {
    const faceCount = projectFaceIntoBuffer(
      result.faceLandmarks,
      projection,
      viewportWidth,
      mirrored
    );

    // Distance-responsive face scale from outer eye-corner span (33 <-> 263)
    const eyeSpan =
      faceCount > 263
        ? Math.hypot(faceX[263] - faceX[33], faceY[263] - faceY[33])
        : Math.min(viewportWidth, projection.drawHeight) * 0.16;
    const faceUnit = clamp(eyeSpan / 92, 0.55, 1.85);

    if (layers.face) {
      drawFaceMesh(
        ctx,
        faceCount,
        faceUnit,
        glowScale,
        tessellationStride,
        faceTessellationEdges
      );
    }

    if (layers.eyesMouth) {
      drawEyesAndMouth(ctx, faceCount, faceUnit, glowScale);
    }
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
 * Captures the current video frame composited WITH the full robotic overlay
 * into a single PNG Blob, keeping mirroring and cover crop pixel-perfect.
 */
export function captureCompositedSnapshot(params: {
  video: HTMLVideoElement;
  viewportWidth: number;
  viewportHeight: number;
  result: HolisticFrameResult;
  layers: LayerVisibility;
  mirrored: boolean;
  faceTessellationEdges?: Uint16Array | null;
  dpr?: number;
}): Promise<Blob | null> {
  const {
    video,
    viewportWidth,
    viewportHeight,
    result,
    layers,
    mirrored,
    faceTessellationEdges = null,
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
    tessellationStride: 1,
    faceTessellationEdges,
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
