import type { HolisticFrameResult, NormalizedLandmark } from '../types/tracking';

/**
 * Low-pass / One Euro Filter with capped velocity-based lead prediction.
 * - Stationary points: smooth & jitter-free (prediction decays smoothly to 0).
 * - Fast motion: snaps ahead by measured inference latency (capped ~1 frame)
 *   so the robotic mesh stays glued to real anatomy without overshoot.
 */
function smoothingFactor(teSec: number, cutoffHz: number): number {
  const r = 2 * Math.PI * cutoffHz * teSec;
  return r / (r + 1);
}

export interface OneEuroParams {
  minCutoff: number;
  beta: number;
  dCutoff?: number;
  /** Maximum look-ahead prediction time in seconds (capped ~1 frame) */
  maxLeadSec?: number;
  /** Maximum predicted displacement in normalized [0..1] units */
  maxLeadDist?: number;
  /** Speed (units/sec) below which prediction smoothly fades to zero */
  deadzoneSpeed?: number;
  /** Optional per-index boost (e.g. faster cutoff for fingertips) */
  tipIndices?: ReadonlySet<number>;
  tipMinCutoff?: number;
  tipBeta?: number;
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
    leadSec: number,
    minCutoff: number,
    beta: number,
    dCutoff: number,
    maxLeadDist: number,
    deadzoneSpeed: number,
    out: NormalizedLandmark
  ): void {
    // Snap immediately on first frame after spawn or gap (instant re-acquisition)
    if (!this.initialized || dtSec <= 0 || dtSec > 0.35) {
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

    const smoothX = this.prevX + a * (lm.x - this.prevX);
    const smoothY = this.prevY + a * (lm.y - this.prevY);
    const smoothZ =
      lm.z !== undefined ? this.prevZ + a * (lm.z - this.prevZ) : undefined;

    this.prevX = smoothX;
    this.prevY = smoothY;
    this.prevZ = smoothZ ?? 0;

    // Velocity-based lead compensation with smooth deadzone & clamp (zero overshoot)
    let predX = 0;
    let predY = 0;
    if (leadSec > 0 && speed > deadzoneSpeed) {
      const ramp = Math.min(1, (speed - deadzoneSpeed) / (deadzoneSpeed * 2.5 + 0.001));
      predX = this.dx * leadSec * ramp;
      predY = this.dy * leadSec * ramp;
      const dist = Math.hypot(predX, predY);
      if (dist > maxLeadDist && maxLeadDist > 0) {
        const s = maxLeadDist / dist;
        predX *= s;
        predY *= s;
      }
    }

    out.x = smoothX + predX;
    out.y = smoothY + predY;
    out.z = smoothZ;
    out.visibility = lm.visibility;
    out.presence = lm.presence;
  }
}

/**
 * Reusable zero-allocation landmark group smoother powered by per-point
 * One Euro filters + optional capped latency prediction.
 */
export class LandmarkGroupSmoother {
  private filters: PointFilter2D3D[] = [];
  private out: NormalizedLandmark[] = [];
  private lastTimestampMs = -1;
  private readonly minCutoff: number;
  private readonly beta: number;
  private readonly dCutoff: number;
  private readonly maxLeadSec: number;
  private readonly maxLeadDist: number;
  private readonly deadzoneSpeed: number;
  private readonly tipIndices: ReadonlySet<number> | null;
  private readonly tipMinCutoff: number;
  private readonly tipBeta: number;

  constructor(params: OneEuroParams) {
    this.minCutoff = params.minCutoff;
    this.beta = params.beta;
    this.dCutoff = params.dCutoff ?? 1.1;
    this.maxLeadSec = params.maxLeadSec ?? 0;
    this.maxLeadDist = params.maxLeadDist ?? 0;
    this.deadzoneSpeed = params.deadzoneSpeed ?? 0.14;
    this.tipIndices = params.tipIndices ?? null;
    this.tipMinCutoff = params.tipMinCutoff ?? params.minCutoff;
    this.tipBeta = params.tipBeta ?? params.beta;
  }

  reset(): void {
    this.lastTimestampMs = -1;
    for (let i = 0; i < this.filters.length; i++) {
      this.filters[i].reset();
    }
  }

  smooth(
    landmarks: NormalizedLandmark[],
    timestampMs: number,
    measuredLatencyMs = 0
  ): NormalizedLandmark[] {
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

    const leadSec =
      this.maxLeadSec > 0 && measuredLatencyMs > 0
        ? Math.min(this.maxLeadSec, measuredLatencyMs / 1000)
        : 0;

    if (this.out.length !== len) {
      this.out.length = len;
      for (let i = 0; i < len; i++) {
        if (!this.out[i]) this.out[i] = { x: 0, y: 0 };
      }
    }

    for (let i = 0; i < len; i++) {
      const lm = landmarks[i];
      if (!lm) continue;
      const isTip = this.tipIndices !== null && this.tipIndices.has(i);
      this.filters[i].filter(
        lm,
        dtSec,
        leadSec,
        isTip ? this.tipMinCutoff : this.minCutoff,
        isTip ? this.tipBeta : this.beta,
        this.dCutoff,
        this.maxLeadDist,
        this.deadzoneSpeed,
        this.out[i]
      );
    }

    return this.out;
  }
}

const HAND_TIPS = new Set<number>([4, 8, 12, 16, 20]);
const DEFAULT_HOLD_MS = 180;

/**
 * Per-group tuned stabilizer + separate left/right hand slot persistence.
 * - Never swaps left/right hand slots across dropouts.
 * - Snaps immediately upon re-acquisition.
 * - Applies capped latency prediction so fast gestures stay locked on.
 */
export class HolisticTemporalStabilizer {
  private readonly leftHandSmoother = new LandmarkGroupSmoother({
    minCutoff: 2.8,
    beta: 0.14,
    dCutoff: 1.3,
    tipIndices: HAND_TIPS,
    tipMinCutoff: 3.5,
    tipBeta: 0.18,
    maxLeadSec: 0.032,
    maxLeadDist: 0.042,
    deadzoneSpeed: 0.18,
  });
  private readonly rightHandSmoother = new LandmarkGroupSmoother({
    minCutoff: 2.8,
    beta: 0.14,
    dCutoff: 1.3,
    tipIndices: HAND_TIPS,
    tipMinCutoff: 3.5,
    tipBeta: 0.18,
    maxLeadSec: 0.032,
    maxLeadDist: 0.042,
    deadzoneSpeed: 0.18,
  });
  private readonly faceSmoother = new LandmarkGroupSmoother({
    minCutoff: 1.35,
    beta: 0.035,
    dCutoff: 1.0,
    maxLeadSec: 0.022,
    maxLeadDist: 0.022,
    deadzoneSpeed: 0.12,
  });
  private readonly poseSmoother = new LandmarkGroupSmoother({
    minCutoff: 1.1,
    beta: 0.025,
    dCutoff: 1.0,
    maxLeadSec: 0.024,
    maxLeadDist: 0.026,
    deadzoneSpeed: 0.12,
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

  update(
    raw: HolisticFrameResult,
    nowMs: number,
    measuredLatencyMs = 0
  ): HolisticFrameResult {
    // Left hand (strictly isolated slot)
    if (raw.leftHandLandmarks.length >= 21) {
      this.held.leftHandLandmarks = this.leftHandSmoother.smooth(
        raw.leftHandLandmarks,
        nowMs,
        measuredLatencyMs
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

    // Right hand (strictly isolated slot)
    if (raw.rightHandLandmarks.length >= 21) {
      this.held.rightHandLandmarks = this.rightHandSmoother.smooth(
        raw.rightHandLandmarks,
        nowMs,
        measuredLatencyMs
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

    // Face (468 mesh + iris + eyes + lips + nose + jawline)
    if (raw.faceLandmarks.length >= 400) {
      this.held.faceLandmarks = this.faceSmoother.smooth(
        raw.faceLandmarks,
        nowMs,
        measuredLatencyMs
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
        nowMs,
        measuredLatencyMs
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
  tessellationStride: number;
  glowIntensity: number;
  bodyFrameStride: number;
  emaInferenceMs: number;
}

/**
 * EMA-based adaptive quality controller with hysteresis.
 * Never skips hands/fingers, eyes, lips, nose, jawline, or landmark nodes —
 * only adjusts decorative face tessellation line density, glow intensity,
 * and alternate-frame body smoothing cadence under heavy load.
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
    this.emaMs =
      initialTier === 'performance' ? 50 : initialTier === 'balanced' ? 32 : 20;
    this.cooldownFrames = 0;
  }

  recordInference(durationMs: number): QualityTier {
    if (!Number.isFinite(durationMs) || durationMs < 0) return this.tier;
    this.emaMs = this.emaMs + this.alpha * (durationMs - this.emaMs);

    if (this.cooldownFrames > 0) {
      this.cooldownFrames -= 1;
      return this.tier;
    }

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
        faceDotStride: 1, // Keep all landmarks rendered
        tessellationStride: 3, // Thin decorative mesh triangles only
        glowIntensity: 0.45,
        bodyFrameStride: 2,
        emaInferenceMs: Math.round(this.emaMs),
      };
    }
    if (this.tier === 'balanced') {
      return {
        tier: 'balanced',
        faceDotStride: 1,
        tessellationStride: 2,
        glowIntensity: 0.72,
        bodyFrameStride: 1,
        emaInferenceMs: Math.round(this.emaMs),
      };
    }
    return {
      tier: 'high',
      faceDotStride: 1,
      tessellationStride: 1,
      glowIntensity: 1,
      bodyFrameStride: 1,
      emaInferenceMs: Math.round(this.emaMs),
    };
  }
}
