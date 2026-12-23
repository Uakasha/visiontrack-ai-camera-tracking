import type { HolisticFrameResult, NormalizedLandmark } from '../types/tracking';

/**
 * Low-pass / One Euro Filter for crisp, low-latency landmark stabilization.
 * Adapts cutoff frequency based on velocity: smooth when still, snappy when moving.
 */
function smoothingFactor(teSec: number, cutoffHz: number): number {
  const r = 2 * Math.PI * cutoffHz * teSec;
  return r / (r + 1);
}

export interface OneEuroParams {
  minCutoff: number;
  beta: number;
  dCutoff?: number;
}

class PointFilter2D3D {
  private prevX = 0;
  private prevY = 0;
  private prevZ = 0;
  private dx = 0;
  private dy = 0;
  private initialized = false;

  reset(): void {
    this.initialized = false;
    this.dx = 0;
    this.dy = 0;
  }

  filter(
    lm: NormalizedLandmark,
    dtSec: number,
    minCutoff: number,
    beta: number,
    dCutoff: number,
    out: NormalizedLandmark
  ): void {
    if (!this.initialized || dtSec <= 0 || dtSec > 0.5) {
      this.prevX = lm.x;
      this.prevY = lm.y;
      this.prevZ = lm.z ?? 0;
      this.dx = 0;
      this.dy = 0;
      this.initialized = true;
      out.x = lm.x;
      out.y = lm.y;
      out.z = lm.z;
      out.visibility = lm.visibility;
      out.presence = lm.presence;
      return;
    }

    const rawDx = (lm.x - this.prevX) / dtSec;
    const rawDy = (lm.y - this.prevY) / dtSec;
    const aD = smoothingFactor(dtSec, dCutoff);
    this.dx += aD * (rawDx - this.dx);
    this.dy += aD * (rawDy - this.dy);

    const speed = Math.hypot(this.dx, this.dy);
    const cutoff = minCutoff + beta * speed;
    const a = smoothingFactor(dtSec, cutoff);

    const x = this.prevX + a * (lm.x - this.prevX);
    const y = this.prevY + a * (lm.y - this.prevY);
    const z =
      lm.z !== undefined ? this.prevZ + a * (lm.z - this.prevZ) : undefined;

    this.prevX = x;
    this.prevY = y;
    this.prevZ = z ?? 0;

    out.x = x;
    out.y = y;
    out.z = z;
    out.visibility = lm.visibility;
    out.presence = lm.presence;
  }
}

/**
 * Reusable zero-allocation landmark group smoother powered by per-point
 * One Euro filters. Reuses internal output array every frame.
 */
export class LandmarkGroupSmoother {
  private filters: PointFilter2D3D[] = [];
  private out: NormalizedLandmark[] = [];
  private lastTimestampMs = -1;
  private readonly minCutoff: number;
  private readonly beta: number;
  private readonly dCutoff: number;

  constructor(params: OneEuroParams) {
    this.minCutoff = params.minCutoff;
    this.beta = params.beta;
    this.dCutoff = params.dCutoff ?? 1.0;
  }

  reset(): void {
    this.lastTimestampMs = -1;
    for (let i = 0; i < this.filters.length; i++) {
      this.filters[i].reset();
    }
  }

  smooth(landmarks: NormalizedLandmark[], timestampMs: number): NormalizedLandmark[] {
    const len = landmarks.length;
    if (len === 0) {
      this.reset();
      return [];
    }

    if (this.filters.length < len) {
      for (let i = this.filters.length; i < len; i++) {
        this.filters.push(new PointFilter2D3D());
        this.out.push({ x: 0, y: 0 });
      }
    }

    const dtSec =
      this.lastTimestampMs > 0 ? (timestampMs - this.lastTimestampMs) / 1000 : 0;
    this.lastTimestampMs = timestampMs;

    if (this.out.length !== len) {
      this.out.length = len;
      for (let i = 0; i < len; i++) {
        if (!this.out[i]) this.out[i] = { x: 0, y: 0 };
      }
    }

    for (let i = 0; i < len; i++) {
      const lm = landmarks[i];
      if (!lm) continue;
      this.filters[i].filter(
        lm,
        dtSec,
        this.minCutoff,
        this.beta,
        this.dCutoff,
        this.out[i]
      );
    }

    return this.out;
  }
}

/**
 * Per-group tuned smoother + momentary dropout hold buffer (default 200ms).
 * Hands/fingertips stay ultra-responsive while face mesh and body stabilize smoothly.
 * Eyes & lips receive slightly lighter cutoff than outer face mesh.
 */
const DEFAULT_HOLD_MS = 200;

export class HolisticTemporalStabilizer {
  private readonly leftHandSmoother = new LandmarkGroupSmoother({
    minCutoff: 2.3,
    beta: 0.08,
  });
  private readonly rightHandSmoother = new LandmarkGroupSmoother({
    minCutoff: 2.3,
    beta: 0.08,
  });
  private readonly faceSmoother = new LandmarkGroupSmoother({
    minCutoff: 1.25,
    beta: 0.03,
  });
  private readonly poseSmoother = new LandmarkGroupSmoother({
    minCutoff: 1.0,
    beta: 0.02,
  });

  private lastSeen = {
    leftHand: -1,
    rightHand: -1,
    face: -1,
    pose: -1,
  };

  private held: HolisticFrameResult = {
    leftHandLandmarks: [],
    rightHandLandmarks: [],
    faceLandmarks: [],
    poseLandmarks: [],
  };

  private readonly holdMs: number;

  constructor(holdMs = DEFAULT_HOLD_MS) {
    this.holdMs = holdMs;
  }

  reset(): void {
    this.leftHandSmoother.reset();
    this.rightHandSmoother.reset();
    this.faceSmoother.reset();
    this.poseSmoother.reset();
    this.lastSeen.leftHand = -1;
    this.lastSeen.rightHand = -1;
    this.lastSeen.face = -1;
    this.lastSeen.pose = -1;
    this.held.leftHandLandmarks = [];
    this.held.rightHandLandmarks = [];
    this.held.faceLandmarks = [];
    this.held.poseLandmarks = [];
  }

  /**
   * Returns a stabilized result with brief dropout holding per group so
   * fleeting 1-3 frame misses do not cause flicker.
   */
  update(raw: HolisticFrameResult, nowMs: number): HolisticFrameResult {
    // Left hand
    if (raw.leftHandLandmarks.length >= 21) {
      this.held.leftHandLandmarks = this.leftHandSmoother.smooth(
        raw.leftHandLandmarks,
        nowMs
      );
      this.lastSeen.leftHand = nowMs;
    } else if (
      this.lastSeen.leftHand >= 0 &&
      nowMs - this.lastSeen.leftHand > this.holdMs
    ) {
      this.held.leftHandLandmarks = [];
      this.leftHandSmoother.reset();
      this.lastSeen.leftHand = -1;
    }

    // Right hand
    if (raw.rightHandLandmarks.length >= 21) {
      this.held.rightHandLandmarks = this.rightHandSmoother.smooth(
        raw.rightHandLandmarks,
        nowMs
      );
      this.lastSeen.rightHand = nowMs;
    } else if (
      this.lastSeen.rightHand >= 0 &&
      nowMs - this.lastSeen.rightHand > this.holdMs
    ) {
      this.held.rightHandLandmarks = [];
      this.rightHandSmoother.reset();
      this.lastSeen.rightHand = -1;
    }

    // Face (includes 468 mesh + eyes/irises/lips)
    if (raw.faceLandmarks.length >= 400) {
      this.held.faceLandmarks = this.faceSmoother.smooth(
        raw.faceLandmarks,
        nowMs
      );
      this.lastSeen.face = nowMs;
    } else if (
      this.lastSeen.face >= 0 &&
      nowMs - this.lastSeen.face > this.holdMs
    ) {
      this.held.faceLandmarks = [];
      this.faceSmoother.reset();
      this.lastSeen.face = -1;
    }

    // Body pose
    if (raw.poseLandmarks.length >= 25) {
      this.held.poseLandmarks = this.poseSmoother.smooth(
        raw.poseLandmarks,
        nowMs
      );
      this.lastSeen.pose = nowMs;
    } else if (
      this.lastSeen.pose >= 0 &&
      nowMs - this.lastSeen.pose > this.holdMs
    ) {
      this.held.poseLandmarks = [];
      this.poseSmoother.reset();
      this.lastSeen.pose = -1;
    }

    return this.held;
  }
}

export type QualityTier = 'high' | 'balanced' | 'performance';

export interface AdaptiveRenderSettings {
  tier: QualityTier;
  faceDotStride: number;
  glowIntensity: number;
  bodyFrameStride: number;
  emaInferenceMs: number;
}

/**
 * EMA-based adaptive quality controller with hysteresis.
 * Never skips hands/fingers, eyes, or lips — only adjusts face-mesh dot density,
 * halo intensity, and body pose update cadence on slow devices.
 */
export class AdaptiveQualityController {
  private emaMs = 20;
  private tier: QualityTier;
  private cooldownFrames = 0;
  private readonly alpha = 0.2;

  constructor(initialTier: QualityTier = 'high') {
    this.tier = initialTier;
  }

  reset(initialTier: QualityTier = 'high'): void {
    this.tier = initialTier;
    this.emaMs = initialTier === 'performance' ? 50 : initialTier === 'balanced' ? 32 : 20;
    this.cooldownFrames = 0;
  }

  recordInference(durationMs: number): QualityTier {
    if (!Number.isFinite(durationMs) || durationMs < 0) return this.tier;
    this.emaMs = this.emaMs + this.alpha * (durationMs - this.emaMs);

    if (this.cooldownFrames > 0) {
      this.cooldownFrames -= 1;
      return this.tier;
    }

    // Step down promptly when inference slows; step back up conservatively with headroom
    if (this.tier === 'high' && this.emaMs > 36) {
      this.tier = 'balanced';
      this.cooldownFrames = 14;
    } else if (this.tier === 'balanced') {
      if (this.emaMs > 54) {
        this.tier = 'performance';
        this.cooldownFrames = 18;
      } else if (this.emaMs < 24) {
        this.tier = 'high';
        this.cooldownFrames = 24;
      }
    } else if (this.tier === 'performance' && this.emaMs < 38) {
      this.tier = 'balanced';
      this.cooldownFrames = 24;
    }

    return this.tier;
  }

  getSettings(): AdaptiveRenderSettings {
    if (this.tier === 'performance') {
      return {
        tier: 'performance',
        faceDotStride: 3,
        glowIntensity: 0.45,
        bodyFrameStride: 2,
        emaInferenceMs: Math.round(this.emaMs),
      };
    }
    if (this.tier === 'balanced') {
      return {
        tier: 'balanced',
        faceDotStride: 2,
        glowIntensity: 0.72,
        bodyFrameStride: 1,
        emaInferenceMs: Math.round(this.emaMs),
      };
    }
    return {
      tier: 'high',
      faceDotStride: 1,
      glowIntensity: 1,
      bodyFrameStride: 1,
      emaInferenceMs: Math.round(this.emaMs),
    };
  }
}
