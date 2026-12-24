import test from 'node:test';
import assert from 'node:assert/strict';
import {
  FpsMeter,
  computeVideoProjection,
  countActiveLandmarks,
  countDetectedHands,
  countExtendedFingers,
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

test('countActiveLandmarks and countExtendedFingers count landmarks and open vs closed fingers', () => {
  const openHand = [
    { x: 0.5, y: 0.8 }, // 0 wrist
    { x: 0.44, y: 0.74 }, // 1
    { x: 0.4, y: 0.68 }, // 2
    { x: 0.36, y: 0.64 }, // 3 thumb IP
    { x: 0.31, y: 0.6 }, // 4 thumb tip (extended away from pinky/index)
    { x: 0.45, y: 0.6 }, // 5 index MCP
    { x: 0.45, y: 0.5 }, // 6 index PIP
    { x: 0.45, y: 0.43 }, // 7
    { x: 0.45, y: 0.36 }, // 8 index tip
    { x: 0.5, y: 0.59 }, // 9 middle MCP
    { x: 0.5, y: 0.48 }, // 10 middle PIP
    { x: 0.5, y: 0.4 }, // 11
    { x: 0.5, y: 0.33 }, // 12 middle tip
    { x: 0.55, y: 0.6 }, // 13 ring MCP
    { x: 0.55, y: 0.5 }, // 14 ring PIP
    { x: 0.55, y: 0.43 }, // 15
    { x: 0.55, y: 0.36 }, // 16 ring tip
    { x: 0.6, y: 0.63 }, // 17 pinky MCP
    { x: 0.61, y: 0.54 }, // 18 pinky PIP
    { x: 0.62, y: 0.48 }, // 19
    { x: 0.63, y: 0.42 }, // 20 pinky tip
  ];

  const fistHand = openHand.map((pt, idx) => {
    if (idx === 4) return { x: 0.52, y: 0.63 }; // thumb tucked across palm
    if (idx === 8 || idx === 12 || idx === 16 || idx === 20) {
      return { x: pt.x, y: 0.72 }; // fingertips curled toward wrist
    }
    return pt;
  });

  const frame = {
    faceLandmarks: Array.from({ length: 478 }, () => ({ x: 0.5, y: 0.3 })),
    poseLandmarks: Array.from({ length: 33 }, () => ({ x: 0.5, y: 0.5 })),
    leftHandLandmarks: openHand,
    rightHandLandmarks: fistHand,
  };

  assert.equal(countExtendedFingers(frame), 5);
  assert.equal(countExtendedFingers({ ...frame, rightHandLandmarks: openHand }), 10);
  assert.equal(countActiveLandmarks(frame), 478 + 33 + 21 + 21);
  assert.equal(
    countActiveLandmarks(frame, { hands: true, face: false, eyesMouth: false, body: false }),
    42
  );
});
