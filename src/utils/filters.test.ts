import test from 'node:test';
import assert from 'node:assert/strict';
import {
  AdaptiveQualityController,
  HolisticTemporalStabilizer,
  LandmarkGroupSmoother,
} from './filters';
import type { HolisticFrameResult, NormalizedLandmark } from '../types/tracking';

test('LandmarkGroupSmoother damps stationary jitter and applies capped velocity lead on fast motion', () => {
  const smoother = new LandmarkGroupSmoother({
    minCutoff: 2.0,
    beta: 0.1,
    maxLeadSec: 0.03,
    maxLeadDist: 0.04,
    deadzoneSpeed: 0.15,
  });
  const base = smoother.smooth([{ x: 0.5, y: 0.5 }], 1000, 20);
  assert.equal(base[0].x, 0.5);

  // Small jitter step stays tightly damped (no overshoot)
  const jitter = smoother.smooth([{ x: 0.506, y: 0.5 }], 1033, 20);
  assert.ok(jitter[0].x >= 0.5 && jitter[0].x < 0.506, `expected damped jitter, got ${jitter[0].x}`);

  // Fast movement triggers bounded lead without exploding
  const fast = smoother.smooth([{ x: 0.8, y: 0.5 }], 1066, 30);
  assert.ok(fast[0].x > 0.62 && fast[0].x <= 0.84, `expected bounded responsive lead, got ${fast[0].x}`);
});

test('HolisticTemporalStabilizer keeps left/right hands isolated, holds dropouts, and snaps on re-acquire', () => {
  const stab = new HolisticTemporalStabilizer(180);
  const leftHand: NormalizedLandmark[] = Array.from({ length: 21 }, (_, i) => ({
    x: 0.2 + i * 0.005,
    y: 0.5,
  }));
  const rightHand: NormalizedLandmark[] = Array.from({ length: 21 }, (_, i) => ({
    x: 0.7 + i * 0.005,
    y: 0.5,
  }));
  const empty: HolisticFrameResult = {
    leftHandLandmarks: [],
    rightHandLandmarks: [],
    faceLandmarks: [],
    poseLandmarks: [],
  };

  // Both hands present
  const s1 = stab.update({ ...empty, leftHandLandmarks: leftHand, rightHandLandmarks: rightHand }, 1000, 16);
  assert.ok(s1.leftHandLandmarks[0].x < 0.3);
  assert.ok(s1.rightHandLandmarks[0].x > 0.65);

  // Left hand drops for 100ms — held without swapping with right
  const held = stab.update({ ...empty, rightHandLandmarks: rightHand }, 1100, 16);
  assert.equal(held.leftHandLandmarks.length, 21);
  assert.ok(held.leftHandLandmarks[0].x < 0.3);
  assert.ok(held.rightHandLandmarks[0].x > 0.65);

  // Past hold window (+230ms): left cleared, right untouched
  const cleared = stab.update({ ...empty, rightHandLandmarks: rightHand }, 1230, 16);
  assert.equal(cleared.leftHandLandmarks.length, 0);
  assert.equal(cleared.rightHandLandmarks.length, 21);

  // Re-acquire left hand at new location: snaps immediately
  const movedLeft = leftHand.map((lm) => ({ ...lm, x: 0.45 }));
  const reacquired = stab.update({ ...empty, leftHandLandmarks: movedLeft }, 1300, 16);
  assert.equal(reacquired.leftHandLandmarks[0].x, 0.45);
});

test('AdaptiveQualityController thins decorative tessellation only and never drops landmarks', () => {
  const qc = new AdaptiveQualityController('high');
  assert.equal(qc.getSettings().tessellationStride, 1);
  assert.equal(qc.getSettings().faceDotStride, 1);

  for (let i = 0; i < 40; i++) qc.recordInference(65);
  assert.equal(qc.getSettings().tier, 'performance');
  assert.equal(qc.getSettings().tessellationStride, 3);
  assert.equal(qc.getSettings().faceDotStride, 1); // Never drops landmarks!

  for (let i = 0; i < 80; i++) qc.recordInference(12);
  assert.equal(qc.getSettings().tier, 'high');
  assert.equal(qc.getSettings().tessellationStride, 1);
});
