import test from 'node:test';
import assert from 'node:assert/strict';
import {
  FpsMeter,
  computeVideoProjection,
  countDetectedHands,
  extractFirstLandmarkList,
  getDeviceTrackingProfile,
  getOptimalDpr,
  normalizeHolisticResult,
  projectLandmark,
  shouldRunInference,
} from './trackingMath';
import { checkCameraEnvironment, classifyCameraError } from './cameraErrors';

test('computeVideoProjection cover handles landscape video in portrait mobile viewport', () => {
  const proj = computeVideoProjection(1280, 720, 360, 480, 'cover');
  // 16:9 inside 3:4 crops left/right
  assert.equal(proj.drawHeight, 480);
  assert.ok(proj.drawWidth > 360);
  assert.equal(proj.offsetY, 0);
  assert.ok(proj.offsetX < 0);
  assert.ok(proj.sourceX > 0);
  assert.equal(proj.sourceHeight, 720);
  assert.equal(Math.round(proj.sourceWidth), 540);
});

test('computeVideoProjection cover handles exact matching aspect ratio with zero crop', () => {
  const proj = computeVideoProjection(1280, 720, 640, 360, 'cover');
  assert.equal(proj.drawWidth, 640);
  assert.equal(proj.drawHeight, 360);
  assert.equal(proj.offsetX, 0);
  assert.equal(proj.offsetY, 0);
  assert.equal(proj.sourceX, 0);
  assert.equal(proj.sourceY, 0);
});

test('computeVideoProjection cover handles portrait video in landscape viewport', () => {
  const proj = computeVideoProjection(720, 1280, 640, 360, 'cover');
  assert.equal(proj.drawWidth, 640);
  assert.ok(proj.drawHeight > 360);
  assert.equal(proj.offsetX, 0);
  assert.ok(proj.offsetY < 0);
  assert.ok(proj.sourceY > 0);
});

test('projectLandmark applies mirroring accurately for front camera', () => {
  const proj = computeVideoProjection(1280, 720, 1000, 562.5, 'cover');
  const lm = { x: 0.25, y: 0.4 };
  const normal = projectLandmark(lm, proj, 1000, false);
  const mirrored = projectLandmark(lm, proj, 1000, true);
  assert.equal(Math.round(normal.x), 250);
  assert.equal(Math.round(mirrored.x), 750);
  assert.equal(normal.y, mirrored.y);
});

test('extractFirstLandmarkList supports nested and flat landmark arrays', () => {
  const pts = [
    { x: 0.1, y: 0.2 },
    { x: 0.3, y: 0.4 },
  ];
  assert.deepEqual(extractFirstLandmarkList([pts]), pts);
  assert.deepEqual(extractFirstLandmarkList(pts), pts);
  assert.deepEqual(extractFirstLandmarkList([]), []);
  assert.deepEqual(extractFirstLandmarkList(undefined), []);
});

test('normalizeHolisticResult and countDetectedHands count 0, 1, and 2 hands', () => {
  const hand21 = Array.from({ length: 21 }, (_, i) => ({ x: i / 21, y: 0.5 }));
  const face = Array.from({ length: 468 }, () => ({ x: 0.5, y: 0.5 }));
  const res = normalizeHolisticResult({
    faceLandmarks: [face],
    poseLandmarks: [],
    leftHandLandmarks: [hand21],
    rightHandLandmarks: [hand21],
  });
  assert.equal(res.faceLandmarks.length, 468);
  assert.equal(countDetectedHands(res), 2);
  assert.equal(
    countDetectedHands({ ...res, rightHandLandmarks: [] }),
    1
  );
  assert.equal(
    countDetectedHands({
      ...res,
      leftHandLandmarks: [{ x: 0, y: 0 }],
      rightHandLandmarks: [],
    }),
    0
  );
});

test('shouldRunInference skips unchanged video frames and respects throttle', () => {
  assert.equal(
    shouldRunInference({
      videoCurrentTime: 1.5,
      lastVideoTime: 1.5,
      nowMs: 100,
      lastInferenceMs: 0,
      minIntervalMs: 30,
    }),
    false
  );
  assert.equal(
    shouldRunInference({
      videoCurrentTime: 1.533,
      lastVideoTime: 1.5,
      nowMs: 110,
      lastInferenceMs: 100,
      minIntervalMs: 30,
    }),
    false
  );
  assert.equal(
    shouldRunInference({
      videoCurrentTime: 1.533,
      lastVideoTime: 1.5,
      nowMs: 135,
      lastInferenceMs: 100,
      minIntervalMs: 30,
    }),
    true
  );
});

test('FpsMeter computes steady FPS across rolling window and resets cleanly', () => {
  const meter = new FpsMeter(1000);
  let fps = 0;
  for (let i = 0; i < 31; i++) {
    fps = meter.tick(i * 33.333);
  }
  assert.ok(fps >= 29 && fps <= 31, `expected ~30 fps, got ${fps}`);
  meter.reset();
  assert.equal(meter.tick(2000), 0);
});

test('getOptimalDpr clamps DPR cleanly at 1.5', () => {
  assert.equal(getOptimalDpr(3, true), 1.5);
  assert.equal(getOptimalDpr(1.5, false), 1.5);
  assert.equal(getOptimalDpr(1.25, false), 1.25);
  assert.equal(getOptimalDpr(0, false), 1);
  assert.equal(getDeviceTrackingProfile(true).minInferenceIntervalMs >= 25, true);
});

test('checkCameraEnvironment and classifyCameraError identify key error cases', () => {
  assert.equal(checkCameraEnvironment(false, 'example.com', true)?.kind, 'insecure-context');
  assert.equal(checkCameraEnvironment(false, 'localhost', true), null);
  assert.equal(checkCameraEnvironment(true, 'example.com', false)?.kind, 'unsupported');
  assert.equal(classifyCameraError({ name: 'NotAllowedError' }).kind, 'permission-denied');
  assert.equal(classifyCameraError({ name: 'NotFoundError' }).kind, 'no-camera');
  assert.equal(classifyCameraError({ name: 'NotReadableError' }).kind, 'camera-in-use');
});
