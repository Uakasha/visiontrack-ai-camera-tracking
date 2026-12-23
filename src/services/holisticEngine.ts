import type {
  HolisticFrameResult,
  ModelLoadProgress,
} from '../types/tracking';
import { normalizeHolisticResult } from '../utils/trackingMath';

// Official MediaPipe Tasks Vision CDN & Google Storage model asset URLs
export const TASKS_VISION_VERSION = '0.10.32';
export const TASKS_VISION_BUNDLE_URL = `https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@${TASKS_VISION_VERSION}/vision_bundle.mjs`;
export const TASKS_VISION_WASM_URL = `https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@${TASKS_VISION_VERSION}/wasm`;
const TASKS_VISION_BUNDLE_FALLBACK_URL =
  'https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@latest/vision_bundle.mjs';
const TASKS_VISION_WASM_FALLBACK_URL =
  'https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@latest/wasm';

/**
 * Lightest official unified Holistic model published by Google (float16 ~13.7 MB).
 * Contains pose (33), face (468 + 10 iris), and both hands (21 each).
 * No INT8 unified holistic_landmarker.task variant is published upstream.
 */
export const HOLISTIC_MODEL_URL =
  'https://storage.googleapis.com/mediapipe-models/holistic_landmarker/holistic_landmarker/float16/latest/holistic_landmarker.task';

const MODEL_CACHE_NAME = 'visiontrack-mediapipe-v1';

interface VisionModule {
  FilesetResolver: {
    forVisionTasks(basePath: string): Promise<unknown>;
  };
  HolisticLandmarker: {
    createFromOptions(
      vision: unknown,
      options: Record<string, unknown>
    ): Promise<HolisticLandmarkerInstance>;
  };
}

interface HolisticLandmarkerInstance {
  detectForVideo(video: HTMLVideoElement | HTMLCanvasElement, timestampMs: number): unknown;
  close(): void;
}

export interface HolisticEngine {
  delegate: 'GPU' | 'CPU';
  detectFrame: (video: HTMLVideoElement, timestampMs: number) => HolisticFrameResult;
  close: () => void;
}

export type PreloadState = 'idle' | 'loading' | 'ready' | 'error';

export interface PreloadSnapshot {
  state: PreloadState;
  progress: ModelLoadProgress;
  delegate: 'GPU' | 'CPU' | null;
  fromCache: boolean;
  error: unknown;
}

// Module-level singleton cache so the landmarker is fetched, compiled, and warmed ONCE.
let engineInstance: HolisticEngine | null = null;
let enginePromise: Promise<HolisticEngine> | null = null;
let preloadSnapshot: PreloadSnapshot = {
  state: 'idle',
  progress: { stage: 'Preparing tracker', percent: 0 },
  delegate: null,
  fromCache: false,
  error: null,
};
const listeners = new Set<(snap: PreloadSnapshot) => void>();

function emitSnapshot(next: Partial<PreloadSnapshot>): void {
  preloadSnapshot = { ...preloadSnapshot, ...next };
  for (const listener of listeners) {
    listener(preloadSnapshot);
  }
}

export function getPreloadSnapshot(): PreloadSnapshot {
  return preloadSnapshot;
}

export function subscribePreload(listener: (snap: PreloadSnapshot) => void): () => void {
  listeners.add(listener);
  listener(preloadSnapshot);
  return () => {
    listeners.delete(listener);
  };
}

/**
 * Dynamically imports the official @mediapipe/tasks-vision ESM bundle from
 * jsDelivr CDN (keeps the Vite static bundle tiny and zero-dependency).
 */
async function importVisionModule(): Promise<{
  mod: VisionModule;
  wasmUrl: string;
}> {
  try {
    const mod = (await import(
      /* @vite-ignore */ TASKS_VISION_BUNDLE_URL
    )) as unknown as VisionModule;
    if (mod?.FilesetResolver && mod?.HolisticLandmarker) {
      return { mod, wasmUrl: TASKS_VISION_WASM_URL };
    }
    throw new Error('HolisticLandmarker export unavailable in pinned bundle');
  } catch {
    const mod = (await import(
      /* @vite-ignore */ TASKS_VISION_BUNDLE_FALLBACK_URL
    )) as unknown as VisionModule;
    if (!mod?.FilesetResolver || !mod?.HolisticLandmarker) {
      throw new Error('MediaPipe HolisticLandmarker failed to load from CDN.');
    }
    return { mod, wasmUrl: TASKS_VISION_WASM_FALLBACK_URL };
  }
}

/**
 * Fetches the holistic_landmarker.task model binary using the browser Cache API
 * directly (so repeat visits load near-instantly even before SW takes control)
 * and streams progress on first download without unnecessary buffer duplication.
 */
async function fetchModelBuffer(
  url: string,
  onProgress: (p: ModelLoadProgress) => void
): Promise<{ buffer: Uint8Array; fromCache: boolean }> {
  let cachedResponse: Response | undefined;
  if (typeof caches !== 'undefined') {
    try {
      const cache = await caches.open(MODEL_CACHE_NAME);
      cachedResponse = (await cache.match(url, { ignoreVary: true })) ?? undefined;
    } catch {
      cachedResponse = undefined;
    }
  }

  if (cachedResponse && cachedResponse.ok) {
    onProgress({ stage: 'Loading cached model', percent: 74 });
    const buf = new Uint8Array(await cachedResponse.arrayBuffer());
    return { buffer: buf, fromCache: true };
  }

  const response = await fetch(url, { mode: 'cors', credentials: 'same-origin' });
  if (!response.ok) {
    throw new Error(`Model download failed (HTTP ${response.status}).`);
  }

  // Clone into Cache API in the background for instant future launches
  if (typeof caches !== 'undefined') {
    const cloneForCache = response.clone();
    caches
      .open(MODEL_CACHE_NAME)
      .then((cache) => cache.put(url, cloneForCache))
      .catch(() => {
        // Ignore storage quota limitations
      });
  }

  const totalHeader = response.headers.get('content-length');
  const totalBytes = totalHeader ? Number.parseInt(totalHeader, 10) : 0;

  if (!response.body) {
    const buf = new Uint8Array(await response.arrayBuffer());
    onProgress({ stage: 'Model downloaded', percent: 78 });
    return { buffer: buf, fromCache: false };
  }

  const reader = response.body.getReader();
  const chunks: Uint8Array[] = [];
  let loaded = 0;

  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    if (value) {
      chunks.push(value);
      loaded += value.byteLength;
      if (totalBytes > 0) {
        const fraction = Math.min(1, loaded / totalBytes);
        const mb = (loaded / (1024 * 1024)).toFixed(1);
        const totalMb = (totalBytes / (1024 * 1024)).toFixed(1);
        onProgress({
          stage: `Downloading model (${mb} / ${totalMb} MB)`,
          percent: Math.round(22 + fraction * 58),
        });
      } else {
        const mb = (loaded / (1024 * 1024)).toFixed(1);
        onProgress({
          stage: `Downloading model (${mb} MB)`,
          percent: 55,
        });
      }
    }
  }

  const combined = new Uint8Array(loaded);
  let offset = 0;
  for (const chunk of chunks) {
    combined.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return { buffer: combined, fromCache: false };
}

/**
 * Runs a single tiny blank frame through the newly compiled landmarker so
 * WebGL/TFLite shader & delegate initialization finishes before the first live
 * camera frame arrives.
 */
function warmupInstance(instance: HolisticLandmarkerInstance): void {
  if (typeof document === 'undefined') return;
  try {
    const canvas = document.createElement('canvas');
    canvas.width = 64;
    canvas.height = 64;
    const ctx = canvas.getContext('2d');
    if (ctx) {
      ctx.fillStyle = '#000000';
      ctx.fillRect(0, 0, 64, 64);
    }
    instance.detectForVideo(canvas, 0);
  } catch {
    // Non-fatal: some drivers throw on synthetic canvas warm-up
  }
}

async function initializeSingleton(): Promise<HolisticEngine> {
  const report = (progress: ModelLoadProgress) => {
    emitSnapshot({ state: 'loading', progress });
  };

  report({ stage: 'Loading vision runtime', percent: 6 });

  // Download JS runtime + model binary in parallel for maximum speed
  const visionModulePromise = importVisionModule();
  const modelPromise = fetchModelBuffer(HOLISTIC_MODEL_URL, report).catch(
    () => null
  );

  const { mod, wasmUrl } = await visionModulePromise;
  report({ stage: 'Initializing WebAssembly engine', percent: 18 });

  // Resolve WASM fileset in parallel with remaining model download
  const [vision, modelRes] = await Promise.all([
    mod.FilesetResolver.forVisionTasks(wasmUrl),
    modelPromise,
  ]);

  const modelBuffer = modelRes?.buffer ?? null;
  const fromCache = modelRes?.fromCache ?? false;

  const sharedOptions = {
    runningMode: 'VIDEO',
    outputFaceBlendshapes: false,
    outputPoseSegmentationMasks: false,
    // Tuned for stable hands/fingers, lips, eyes, and pose without flicker or dropouts
    minFaceDetectionConfidence: 0.4,
    minFacePresenceConfidence: 0.4,
    minHandLandmarksConfidence: 0.4,
    minPoseDetectionConfidence: 0.45,
    minPosePresenceConfidence: 0.45,
  };

  const buildBaseOptions = (delegate: 'GPU' | 'CPU', buffer: Uint8Array | null) => ({
    ...(buffer
      ? { modelAssetBuffer: buffer }
      : { modelAssetPath: HOLISTIC_MODEL_URL }),
    delegate,
  });

  let instance: HolisticLandmarkerInstance;
  let delegate: 'GPU' | 'CPU' = 'GPU';
  let lastTimestampMs = 0;

  report({ stage: 'Starting GPU tracker', percent: 86 });
  try {
    // Keep a separate view only if GPU creation might consume/detach the buffer
    const gpuBuffer = modelBuffer ? modelBuffer.slice() : null;
    instance = await mod.HolisticLandmarker.createFromOptions(vision, {
      ...sharedOptions,
      baseOptions: buildBaseOptions('GPU', gpuBuffer),
    });
    delegate = 'GPU';
  } catch {
    report({ stage: 'Switching to CPU fallback', percent: 91 });
    instance = await mod.HolisticLandmarker.createFromOptions(vision, {
      ...sharedOptions,
      baseOptions: buildBaseOptions('CPU', modelBuffer),
    });
    delegate = 'CPU';
  }

  report({ stage: 'Warming up tracker', percent: 96 });
  warmupInstance(instance);

  const engine: HolisticEngine = {
    delegate,
    detectFrame(video: HTMLVideoElement, timestampMs: number): HolisticFrameResult {
      // Strictly monotonic timestamp (> lastTimestampMs) prevents MediaPipe frame rejection
      const safeTs = timestampMs > lastTimestampMs ? timestampMs : lastTimestampMs + 1;
      lastTimestampMs = safeTs;
      const raw = instance.detectForVideo(video, safeTs);
      return normalizeHolisticResult(raw);
    },
    close() {
      // Keep singleton alive across start/stop & camera switches; explicit dispose only
      try {
        instance.close();
      } catch {
        // Ignore double-close errors
      }
      if (engineInstance === engine) {
        engineInstance = null;
        enginePromise = null;
      }
    },
  };

  engineInstance = engine;
  emitSnapshot({
    state: 'ready',
    progress: { stage: fromCache ? 'Ready (cached)' : 'Ready', percent: 100 },
    delegate,
    fromCache,
    error: null,
  });

  return engine;
}

/**
 * Returns the shared HolisticLandmarker singleton, starting load immediately
 * if not yet started. Safe to call eagerly on page load and again on Start Camera.
 */
export function ensureHolisticEngine(): Promise<HolisticEngine> {
  if (engineInstance) return Promise.resolve(engineInstance);
  if (enginePromise) return enginePromise;

  emitSnapshot({
    state: 'loading',
    progress: { stage: 'Loading vision runtime', percent: 4 },
    error: null,
  });

  enginePromise = initializeSingleton().catch((err) => {
    enginePromise = null;
    emitSnapshot({
      state: 'error',
      progress: { stage: 'Tracker load failed', percent: 0 },
      error: err,
    });
    throw err;
  });

  return enginePromise;
}

/**
 * Kicks off non-blocking background preload during browser idle time so the
 * model & WASM download before the user even taps Start Camera.
 */
export function startBackgroundPreload(): void {
  if (engineInstance || enginePromise || typeof window === 'undefined') return;
  const run = () => {
    void ensureHolisticEngine().catch(() => {
      // Handled silently in background; Start Camera will surface retryable error if needed
    });
  };
  const win = window as Window & {
    requestIdleCallback?: (cb: () => void, opts?: { timeout: number }) => number;
  };
  if (typeof win.requestIdleCallback === 'function') {
    win.requestIdleCallback(run, { timeout: 600 });
  } else {
    globalThis.setTimeout(run, 150);
  }
}

export function getLoadedEngine(): HolisticEngine | null {
  return engineInstance;
}
