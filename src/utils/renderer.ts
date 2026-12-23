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
import {
  computeVideoProjection,
  projectLandmark,
  type VideoProjection,
} from './trackingMath';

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
}

function drawClosedLoop(
  ctx: CanvasRenderingContext2D,
  landmarks: NormalizedLandmark[],
  indices: readonly number[],
  projection: VideoProjection,
  viewportWidth: number,
  mirrored: boolean,
  closePath = true
): boolean {
  let started = false;
  ctx.beginPath();
  for (let i = 0; i < indices.length; i++) {
    const lm = landmarks[indices[i]];
    if (!lm) continue;
    const p = projectLandmark(lm, projection, viewportWidth, mirrored);
    if (!started) {
      ctx.moveTo(p.x, p.y);
      started = true;
    } else {
      ctx.lineTo(p.x, p.y);
    }
  }
  if (started && closePath) {
    ctx.closePath();
  }
  return started;
}

function drawHand(
  ctx: CanvasRenderingContext2D,
  landmarks: NormalizedLandmark[],
  projection: VideoProjection,
  viewportWidth: number,
  mirrored: boolean,
  glowScale: number
): void {
  if (landmarks.length < 21) return;

  const pts = landmarks.map((lm) =>
    projectLandmark(lm, projection, viewportWidth, mirrored)
  );

  // Scale stroke & joint size naturally with frame width
  const unit = Math.max(0.75, Math.min(1.5, Math.min(viewportWidth, projection.drawHeight) / 680));

  ctx.save();
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';

  // Palm bridge connections (subtle luminous white/silver)
  ctx.strokeStyle = 'rgba(226, 232, 240, 0.55)';
  ctx.lineWidth = 2.0 * unit;
  ctx.shadowColor = HAND_PALM_COLOR;
  ctx.shadowBlur = 5 * glowScale;
  ctx.beginPath();
  for (const [a, b] of HAND_PALM_CONNECTIONS) {
    ctx.moveTo(pts[a].x, pts[a].y);
    ctx.lineTo(pts[b].x, pts[b].y);
  }
  ctx.stroke();

  // Wrist root joint
  ctx.fillStyle = '#f8fafc';
  ctx.shadowColor = '#38bdf8';
  ctx.shadowBlur = 10 * glowScale;
  ctx.beginPath();
  ctx.arc(pts[0].x, pts[0].y, 4.6 * unit, 0, Math.PI * 2);
  ctx.fill();

  // Each finger drawn in its own vivid neon hue with larger glowing fingertips
  for (const finger of FINGER_GROUPS) {
    ctx.strokeStyle = finger.color;
    ctx.lineWidth = 2.8 * unit;
    ctx.shadowColor = finger.glow;
    ctx.shadowBlur = 10 * glowScale;
    ctx.beginPath();
    for (const [a, b] of finger.connections) {
      ctx.moveTo(pts[a].x, pts[a].y);
      ctx.lineTo(pts[b].x, pts[b].y);
    }
    ctx.stroke();

    // Knuckle/phalanx joints
    for (const idx of finger.indices) {
      const p = pts[idx];
      const isTip = idx === finger.tip;
      if (isTip) {
        // Soft outer neon halo on fingertip
        ctx.save();
        ctx.fillStyle = finger.color;
        ctx.globalAlpha = 0.28;
        ctx.shadowColor = finger.glow;
        ctx.shadowBlur = 16 * glowScale;
        ctx.beginPath();
        ctx.arc(p.x, p.y, 9.5 * unit, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();

        // Crisp bright fingertip disc
        ctx.fillStyle = finger.color;
        ctx.shadowColor = finger.glow;
        ctx.shadowBlur = 14 * glowScale;
        ctx.beginPath();
        ctx.arc(p.x, p.y, 5.6 * unit, 0, Math.PI * 2);
        ctx.fill();

        // White luminous core
        ctx.shadowBlur = 0;
        ctx.fillStyle = '#ffffff';
        ctx.beginPath();
        ctx.arc(p.x, p.y, 2.2 * unit, 0, Math.PI * 2);
        ctx.fill();
      } else {
        ctx.fillStyle = finger.color;
        ctx.shadowColor = finger.glow;
        ctx.shadowBlur = 6 * glowScale;
        ctx.beginPath();
        ctx.arc(p.x, p.y, 3.2 * unit, 0, Math.PI * 2);
        ctx.fill();

        ctx.shadowBlur = 0;
        ctx.fillStyle = '#f8fafc';
        ctx.beginPath();
        ctx.arc(p.x, p.y, 1.2 * unit, 0, Math.PI * 2);
        ctx.fill();
      }
    }
  }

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

  const unit = Math.max(0.75, Math.min(1.4, Math.min(viewportWidth, projection.drawHeight) / 680));

  ctx.save();

  // Subtle teal face oval outline
  ctx.strokeStyle = 'rgba(45, 212, 191, 0.36)';
  ctx.lineWidth = 1.2 * unit;
  ctx.shadowColor = '#2dd4bf';
  ctx.shadowBlur = 5 * glowScale;
  if (
    drawClosedLoop(
      ctx,
      landmarks,
      FACE_OVAL_LOOP,
      projection,
      viewportWidth,
      mirrored,
      true
    )
  ) {
    ctx.stroke();
  }

  // Batched 468 cyan/teal mesh dots in a single path for fast 60fps Canvas draws
  ctx.shadowBlur = 0;
  ctx.fillStyle = 'rgba(34, 211, 238, 0.56)';
  const radius = Math.max(1.0, 1.3 * unit);
  const count = Math.min(468, landmarks.length);
  ctx.beginPath();
  for (let i = 0; i < count; i += faceDotStride) {
    const lm = landmarks[i];
    if (!lm) continue;
    const p = projectLandmark(lm, projection, viewportWidth, mirrored);
    ctx.moveTo(p.x + radius, p.y);
    ctx.arc(p.x, p.y, radius, 0, Math.PI * 2);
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

  const unit = Math.max(0.8, Math.min(1.45, Math.min(viewportWidth, projection.drawHeight) / 680));

  ctx.save();
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';

  // Eyebrows (soft electric sky tint)
  ctx.strokeStyle = 'rgba(125, 211, 252, 0.65)';
  ctx.lineWidth = 1.5 * unit;
  ctx.shadowColor = '#38bdf8';
  ctx.shadowBlur = 5 * glowScale;
  for (const brow of [LEFT_EYEBROW_PATH, RIGHT_EYEBROW_PATH]) {
    if (
      drawClosedLoop(ctx, landmarks, brow, projection, viewportWidth, mirrored, false)
    ) {
      ctx.stroke();
    }
  }

  // Eye contours (vivid luminous cyan/aqua)
  ctx.strokeStyle = '#67e8f9';
  ctx.lineWidth = 2.0 * unit;
  ctx.shadowColor = '#06b6d4';
  ctx.shadowBlur = 11 * glowScale;
  for (const eye of [LEFT_EYE_LOOP, RIGHT_EYE_LOOP]) {
    if (
      drawClosedLoop(ctx, landmarks, eye, projection, viewportWidth, mirrored, true)
    ) {
      ctx.stroke();
    }
  }

  // Irises (when Holistic supplies landmarks 468..477)
  if (landmarks.length >= 478) {
    const irises = [
      { loop: LEFT_IRIS_LOOP, center: LEFT_IRIS_CENTER },
      { loop: RIGHT_IRIS_LOOP, center: RIGHT_IRIS_CENTER },
    ];
    for (const iris of irises) {
      const centerLm = landmarks[iris.center];
      if (!centerLm) continue;
      const c = projectLandmark(centerLm, projection, viewportWidth, mirrored);

      // Compute iris radius dynamically from loop points
      let avgR = 0;
      let valid = 0;
      for (const idx of iris.loop) {
        const edgeLm = landmarks[idx];
        if (!edgeLm) continue;
        const e = projectLandmark(edgeLm, projection, viewportWidth, mirrored);
        avgR += Math.hypot(e.x - c.x, e.y - c.y);
        valid++;
      }
      const r = valid > 0 ? Math.max(2.5 * unit, avgR / valid) : 4 * unit;

      // Glowing iris ring
      ctx.strokeStyle = '#a5f3fc';
      ctx.lineWidth = 1.6 * unit;
      ctx.shadowColor = '#22d3ee';
      ctx.shadowBlur = 12 * glowScale;
      ctx.beginPath();
      ctx.arc(c.x, c.y, r, 0, Math.PI * 2);
      ctx.stroke();

      // Subtle translucent iris wash
      ctx.fillStyle = 'rgba(34, 211, 238, 0.2)';
      ctx.fill();

      // Bright pupil dot
      ctx.fillStyle = '#e0f2fe';
      ctx.shadowColor = '#38bdf8';
      ctx.shadowBlur = 10 * glowScale;
      ctx.beginPath();
      ctx.arc(c.x, c.y, Math.max(1.8, r * 0.34), 0, Math.PI * 2);
      ctx.fill();
    }
  }

  // Lips outer contour (vivid pink/rose)
  ctx.strokeStyle = '#fb7185';
  ctx.lineWidth = 2.2 * unit;
  ctx.shadowColor = '#f43f5e';
  ctx.shadowBlur = 12 * glowScale;
  if (
    drawClosedLoop(
      ctx,
      landmarks,
      LIPS_OUTER_LOOP,
      projection,
      viewportWidth,
      mirrored,
      true
    )
  ) {
    ctx.stroke();
    ctx.fillStyle = 'rgba(244, 63, 94, 0.1)';
    ctx.fill();
  }

  // Lips inner contour (bright magenta/pink)
  ctx.strokeStyle = '#f9a8d4';
  ctx.lineWidth = 1.4 * unit;
  ctx.shadowColor = '#ec4899';
  ctx.shadowBlur = 7 * glowScale;
  if (
    drawClosedLoop(
      ctx,
      landmarks,
      LIPS_INNER_LOOP,
      projection,
      viewportWidth,
      mirrored,
      true
    )
  ) {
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

  const minVisibility = 0.35;
  const unit = Math.max(0.8, Math.min(1.5, Math.min(viewportWidth, projection.drawHeight) / 680));

  ctx.save();
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';

  // Rainbow/gradient skeletal bones
  for (const conn of POSE_CONNECTIONS) {
    const a = landmarks[conn.from];
    const b = landmarks[conn.to];
    if (!a || !b) continue;
    const visA = a.visibility ?? 1;
    const visB = b.visibility ?? 1;
    if (visA < minVisibility || visB < minVisibility) continue;

    const pA = projectLandmark(a, projection, viewportWidth, mirrored);
    const pB = projectLandmark(b, projection, viewportWidth, mirrored);

    const grad = ctx.createLinearGradient(pA.x, pA.y, pB.x, pB.y);
    grad.addColorStop(0, conn.startColor);
    grad.addColorStop(1, conn.endColor);

    ctx.strokeStyle = grad;
    ctx.globalAlpha = Math.min(0.92, Math.min(visA, visB) + 0.15);
    ctx.lineWidth = 3.2 * unit;
    ctx.shadowColor = conn.startColor;
    ctx.shadowBlur = 10 * glowScale;
    ctx.beginPath();
    ctx.moveTo(pA.x, pA.y);
    ctx.lineTo(pB.x, pB.y);
    ctx.stroke();
  }

  // Joints — larger glowing rings on major skeletal joints
  for (const idx of POSE_MAIN_JOINTS) {
    const lm = landmarks[idx];
    if (!lm) continue;
    const vis = lm.visibility ?? 1;
    if (vis < minVisibility) continue;

    const p = projectLandmark(lm, projection, viewportWidth, mirrored);
    const color = POSE_JOINT_COLOR[idx] ?? '#38bdf8';

    ctx.globalAlpha = 0.26;
    ctx.fillStyle = color;
    ctx.shadowColor = color;
    ctx.shadowBlur = 14 * glowScale;
    ctx.beginPath();
    ctx.arc(p.x, p.y, 9.5 * unit, 0, Math.PI * 2);
    ctx.fill();

    ctx.globalAlpha = 0.98;
    ctx.fillStyle = color;
    ctx.shadowColor = color;
    ctx.shadowBlur = 10 * glowScale;
    ctx.beginPath();
    ctx.arc(p.x, p.y, 5.2 * unit, 0, Math.PI * 2);
    ctx.fill();

    ctx.shadowBlur = 0;
    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.arc(p.x, p.y, 2.0 * unit, 0, Math.PI * 2);
    ctx.fill();
  }

  ctx.restore();
}

/**
 * Draws all active tracking layers onto the overlay canvas in proper z-order:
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
  } = options;

  if (viewportWidth <= 0 || viewportHeight <= 0 || videoWidth <= 0 || videoHeight <= 0) {
    return;
  }

  const projection = computeVideoProjection(
    videoWidth,
    videoHeight,
    viewportWidth,
    viewportHeight,
    'cover'
  );

  if (layers.body && result.poseLandmarks.length > 0) {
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
 * into a single high-resolution PNG Blob, preserving front-camera mirroring and
 * exact object-fit alignment.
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
    dpr = 2,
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

  // Dark matte backdrop
  ctx.fillStyle = '#05070e';
  ctx.fillRect(0, 0, viewportWidth, viewportHeight);

  const projection = computeVideoProjection(
    videoWidth,
    videoHeight,
    viewportWidth,
    viewportHeight,
    'cover'
  );

  // Draw current video frame matching preview mirroring & cover crop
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

  // Render crisp full-detail tracking overlay directly over the frame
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
  });

  // Subtle corner watermark
  ctx.save();
  ctx.font = '600 12px "Outfit", system-ui, sans-serif';
  ctx.fillStyle = 'rgba(241, 245, 249, 0.72)';
  ctx.shadowColor = 'rgba(0, 0, 0, 0.65)';
  ctx.shadowBlur = 6;
  ctx.textAlign = 'right';
  ctx.fillText('VisionTrack AI', viewportWidth - 16, viewportHeight - 14);
  ctx.restore();

  return new Promise((resolve) => {
    offscreen.toBlob((blob) => resolve(blob), 'image/png', 1.0);
  });
}
