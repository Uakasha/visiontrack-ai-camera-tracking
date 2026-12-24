import type {
  HolisticFrameResult,
  LayerVisibility,
  NormalizedLandmark,
} from '../types/tracking';

export interface VideoProjection {
  /** Drawn width of the video inside the viewport (CSS px) */
  drawWidth: number;
  /** Drawn height of the video inside the viewport (CSS px) */
  drawHeight: number;
  /** Horizontal offset of the video relative to the viewport left edge (CSS px) */
  offsetX: number;
  /** Vertical offset of the video relative to the viewport top edge (CSS px) */
  offsetY: number;
  /** Source crop region on the raw video element (for canvas drawImage) */
  sourceX: number;
  sourceY: number;
  sourceWidth: number;
  sourceHeight: number;
}

/**
 * Computes exact video-to-viewport projection for both `object-fit: cover`
 * and `object-fit: contain`, ensuring landmark overlays align pixel-accurately
 * across desktop 16:9, mobile portrait, and resized viewports.
 */
export function computeVideoProjection(
  videoWidth: number,
  videoHeight: number,
  viewportWidth: number,
  viewportHeight: number,
  fit: 'cover' | 'contain' = 'cover'
): VideoProjection {
  if (
    videoWidth <= 0 ||
    videoHeight <= 0 ||
    viewportWidth <= 0 ||
    viewportHeight <= 0
  ) {
    return {
      drawWidth: viewportWidth,
      drawHeight: viewportHeight,
      offsetX: 0,
      offsetY: 0,
      sourceX: 0,
      sourceY: 0,
      sourceWidth: videoWidth,
      sourceHeight: videoHeight,
    };
  }

  const videoAspect = videoWidth / videoHeight;
  const viewAspect = viewportWidth / viewportHeight;

  if (fit === 'cover') {
    if (videoAspect > viewAspect) {
      // Video is wider than viewport: crop left/right equally
      const drawHeight = viewportHeight;
      const drawWidth = viewportHeight * videoAspect;
      const offsetX = (viewportWidth - drawWidth) / 2;
      const visibleSourceWidth = videoHeight * viewAspect;
      const sourceX = (videoWidth - visibleSourceWidth) / 2;
      return {
        drawWidth,
        drawHeight,
        offsetX,
        offsetY: 0,
        sourceX,
        sourceY: 0,
        sourceWidth: visibleSourceWidth,
        sourceHeight: videoHeight,
      };
    } else {
      // Video is taller than viewport: crop top/bottom equally
      const drawWidth = viewportWidth;
      const drawHeight = viewportWidth / videoAspect;
      const offsetY = (viewportHeight - drawHeight) / 2;
      const visibleSourceHeight = videoWidth / viewAspect;
      const sourceY = (videoHeight - visibleSourceHeight) / 2;
      return {
        drawWidth,
        drawHeight,
        offsetX: 0,
        offsetY,
        sourceX: 0,
        sourceY,
        sourceWidth: videoWidth,
        sourceHeight: visibleSourceHeight,
      };
    }
  }

  // fit === 'contain'
  if (videoAspect > viewAspect) {
    const drawWidth = viewportWidth;
    const drawHeight = viewportWidth / videoAspect;
    const offsetY = (viewportHeight - drawHeight) / 2;
    return {
      drawWidth,
      drawHeight,
      offsetX: 0,
      offsetY,
      sourceX: 0,
      sourceY: 0,
      sourceWidth: videoWidth,
      sourceHeight: videoHeight,
    };
  } else {
    const drawHeight = viewportHeight;
    const drawWidth = viewportHeight * videoAspect;
    const offsetX = (viewportWidth - drawWidth) / 2;
    return {
      drawWidth,
      drawHeight,
      offsetX,
      offsetY: 0,
      sourceX: 0,
      sourceY: 0,
      sourceWidth: videoWidth,
      sourceHeight: videoHeight,
    };
  }
}

/**
 * Projects a normalized [0..1] MediaPipe landmark into canvas CSS pixel coords,
 * applying exact object-fit projection and optional horizontal mirroring (for
 * front-facing cameras).
 */
export function projectLandmark(
  landmark: NormalizedLandmark,
  projection: VideoProjection,
  viewportWidth: number,
  mirrored: boolean
): { x: number; y: number } {
  const rawX = projection.offsetX + landmark.x * projection.drawWidth;
  const x = mirrored ? viewportWidth - rawX : rawX;
  const y = projection.offsetY + landmark.y * projection.drawHeight;
  return { x, y };
}

/**
 * Safely normalizes either `NormalizedLandmark[][]` (MediaPipe Tasks Vision
 * HolisticLandmarker format) or `NormalizedLandmark[]` (flat array) into a
 * single landmark list.
 */
export function extractFirstLandmarkList(
  value: unknown
): NormalizedLandmark[] {
  if (!Array.isArray(value) || value.length === 0) return [];
  const first = value[0];
  if (Array.isArray(first)) {
    return first as NormalizedLandmark[];
  }
  if (
    first &&
    typeof first === 'object' &&
    'x' in first &&
    'y' in first &&
    typeof (first as NormalizedLandmark).x === 'number' &&
    typeof (first as NormalizedLandmark).y === 'number'
  ) {
    return value as NormalizedLandmark[];
  }
  return [];
}

/**
 * Converts a raw MediaPipe HolisticLandmarker result object into our typed,
 * normalized frame structure.
 */
export function normalizeHolisticResult(raw: unknown): HolisticFrameResult {
  if (!raw || typeof raw !== 'object') {
    return {
      faceLandmarks: [],
      poseLandmarks: [],
      leftHandLandmarks: [],
      rightHandLandmarks: [],
    };
  }
  const r = raw as Record<string, unknown>;
  return {
    faceLandmarks: extractFirstLandmarkList(r.faceLandmarks),
    poseLandmarks: extractFirstLandmarkList(r.poseLandmarks),
    leftHandLandmarks: extractFirstLandmarkList(r.leftHandLandmarks),
    rightHandLandmarks: extractFirstLandmarkList(r.rightHandLandmarks),
  };
}

/**
 * Counts detected hands (0, 1, or 2) from a normalized holistic frame.
 */
export function countDetectedHands(result: HolisticFrameResult): 0 | 1 | 2 {
  const left = result.leftHandLandmarks.length >= 21 ? 1 : 0;
  const right = result.rightHandLandmarks.length >= 21 ? 1 : 0;
  return (left + right) as 0 | 1 | 2;
}

function sqDist2d(a: NormalizedLandmark, b: NormalizedLandmark): number {
  const dx = a.x - b.x;
  const dy = a.y - b.y;
  return dx * dx + dy * dy;
}

/**
 * Counts extended fingers (0..5) on a single 21-landmark hand using
 * rotation-invariant wrist/MCP distance ratios.
 */
export function countHandExtendedFingers(hand: NormalizedLandmark[]): number {
  if (hand.length < 21) return 0;
  const wrist = hand[0];
  let count = 0;

  // Index, middle, ring, pinky: compare squared wrist-to-tip vs wrist-to-PIP
  const fingerPairs: readonly [number, number][] = [
    [8, 6],
    [12, 10],
    [16, 14],
    [20, 18],
  ];
  for (let i = 0; i < fingerPairs.length; i++) {
    const [tipIdx, pipIdx] = fingerPairs[i];
    if (sqDist2d(wrist, hand[tipIdx]) > sqDist2d(wrist, hand[pipIdx]) * 1.24) {
      count += 1;
    }
  }

  // Thumb: compare distance from pinky MCP (17) to tip (4) vs IP (3), plus clearance from index MCP (5)
  const pinkyMcp = hand[17];
  const indexMcp = hand[5];
  const middleMcp = hand[9];
  const palmScaleSq = Math.max(1e-6, sqDist2d(indexMcp, middleMcp));
  if (
    sqDist2d(pinkyMcp, hand[4]) > sqDist2d(pinkyMcp, hand[3]) * 1.2 &&
    sqDist2d(indexMcp, hand[4]) > palmScaleSq * 0.72
  ) {
    count += 1;
  }

  return count;
}

/**
 * Counts total extended fingers across both detected hands (0..10).
 */
export function countExtendedFingers(result: HolisticFrameResult): number {
  return (
    countHandExtendedFingers(result.leftHandLandmarks) +
    countHandExtendedFingers(result.rightHandLandmarks)
  );
}

/**
 * Counts total actively tracked landmarks across visible layers.
 */
export function countActiveLandmarks(
  result: HolisticFrameResult,
  layers?: LayerVisibility
): number {
  let total = 0;
  if (!layers || layers.face || layers.eyesMouth) {
    total += result.faceLandmarks.length;
  }
  if (!layers || layers.hands) {
    total += result.leftHandLandmarks.length + result.rightHandLandmarks.length;
  }
  if (!layers || layers.body) {
    total += result.poseLandmarks.length;
  }
  return total;
}

/**
 * Determines whether inference should run on the current frame, preventing
 * duplicate work on unchanged video frames and gently throttling on mobile.
 */
export function shouldRunInference(params: {
  videoCurrentTime: number;
  lastVideoTime: number;
  nowMs: number;
  lastInferenceMs: number;
  minIntervalMs: number;
}): boolean {
  if (params.videoCurrentTime === params.lastVideoTime) return false;
  if (params.minIntervalMs > 0 && params.nowMs - params.lastInferenceMs < params.minIntervalMs) {
    return false;
  }
  return true;
}

/**
 * Rolling-window FPS calculator that avoids jittery frame-to-frame spikes.
 */
export class FpsMeter {
  private timestamps: number[] = [];
  private readonly windowMs: number;

  constructor(windowMs = 1000) {
    this.windowMs = windowMs;
  }

  tick(nowMs: number): number {
    this.timestamps.push(nowMs);
    const cutoff = nowMs - this.windowMs;
    while (this.timestamps.length > 0 && this.timestamps[0] < cutoff) {
      this.timestamps.shift();
    }
    if (this.timestamps.length < 2) return 0;
    const span = this.timestamps[this.timestamps.length - 1] - this.timestamps[0];
    if (span <= 0) return 0;
    return Math.round(((this.timestamps.length - 1) * 1000) / span);
  }

  reset(): void {
    this.timestamps = [];
  }
}

/**
 * Clamps devicePixelRatio at 1.5 so high-DPI screens stay razor-sharp
 * without starving the canvas compositor during live 30+ FPS tracking.
 */
export function getOptimalDpr(rawDpr: number, _isMobile?: boolean): number {
  const safeDpr = Number.isFinite(rawDpr) && rawDpr > 0 ? rawDpr : 1;
  return Math.min(safeDpr, 1.5);
}

/**
 * Computes responsive baseline canvas draw profile before adaptive EMA feedback
 * adjusts quality dynamically.
 */
export function getDeviceTrackingProfile(isMobile: boolean): {
  minInferenceIntervalMs: number;
  glowScale: number;
  faceDotStride: number;
} {
  return isMobile
    ? { minInferenceIntervalMs: 28, glowScale: 0.72, faceDotStride: 2 }
    : { minInferenceIntervalMs: 0, glowScale: 1, faceDotStride: 1 };
}
