import test from 'node:test';
import assert from 'node:assert/strict';
import {
  AdaptiveQualityController,
  HolisticTemporalStabilizer,
  LandmarkGroupSmoother,
} from './filters';
import type { HolisticFrameResult, NormalizedLandmark } from '../types/tracking';

test('LandmarkGroupSmoother damps jitter when stationary and stays responsive on fast moves', () => {
  const smoother = new LandmarkGroupSmoother({ minCutoff: 1.5, beta: 0.05 });
  const base = smoother.smooth([{ x: 0.5, y: 0.5 }], 1000);
  assert.equal(base[0].x, 0.5);

  // Small jitter step should be strongly damped
  const jitter = smoother.smooth([{ x: 0.51, y: 0.5 }], 1033);
  assert.ok(jitter[0].x > 0.5 && jitter[0].x < 0.506, `expected damped value, got ${jitter[0].x}`);

  // Large fast movement should track closely
  const fast = smoother.smooth([{ x: 0.9, y: 0.5 }], 1066);
  assert.ok(fast[0].x > 0.6, `expected responsive tracking, got ${fast[0].x}`);
});

test('HolisticTemporalStabilizer holds dropped landmarks briefly and clears after holdMs', () => {
  const stab = new HolisticTemporalStabilizer(200);
  const hand21: NormalizedLandmark[] = Array.from({ length: 21 }, (_, i) => ({
    x: i / 21,
    y: 0.5,
  }));
  const face468: NormalizedLandmark[] = Array.from({ length: 468 }, () => ({
    x: 0.4,
    y: 0.4,
  }));
  const empty: HolisticFrameResult = {
    leftHandLandmarks: [],
    rightHandLandmarks: [],
    faceLandmarks: [],
    poseLandmarks: [],
  };

  const first = stab.update(
    { ...empty, leftHandLandmarks: hand21, faceLandmarks: face468 },
    1000
  );
  assert.equal(first.leftHandLandmarks.length, 21);
  assert.equal(first.faceLandmarks.length, 468);

  // Dropout at +120ms: still held!
  const held = stab.update(empty, 1120);
  assert.equal(held.leftHandLandmarks.length, 21);
  assert.equal(held.faceLandmarks.length, 468);

  // Past hold window (+260ms): cleanly released
  const cleared = stab.update(empty, 1260);
  assert.equal(cleared.leftHandLandmarks.length, 0);
  assert.equal(cleared.faceLandmarks.length, 0);
});

test('AdaptiveQualityController steps down under load and recovers with headroom', () => {
  const qc = new AdaptiveQualityController('high');
  assert.equal(qc.getSettings().tier, 'high');

  // Sustained slow inference steps high -> balanced -> performance
  for (let i = 0; i < 40; i++) qc.recordInference(65);
  assert.equal(qc.getSettings().tier, 'performance');
  assert.equal(qc.getSettings().faceDotStride, 3);
  assert.equal(qc.getSettings().bodyFrameStride, 2);

  // Fast frames recover back to balanced -> high
  for (let i = 0; i < 80; i++) qc.recordInference(12);
  assert.equal(qc.getSettings().tier, 'high');
  assert.equal(qc.getSettings().faceDotStride, 1);
  assert.equal(qc.getSettings().bodyFrameStride, 1);
});
