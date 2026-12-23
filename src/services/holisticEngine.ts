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
 * Tracks full face (468 + 10 iris), both hands (21 each), and 33 body pose landmarks.
 */
export const HOLISTIC_MODEL_URL =
  'https://storage.googleapis.com/mediapipe-models/holistic_landmarker/holistic_landmarker/float16/latest/holistic_landmarker.task';

const MODEL_CACHE_NAME = 'visiontrack-mediapipe-v1';

interface RawConnection {
  start: number;
  end: number;
}

interface VisionModule {
  FilesetResolver: {
    forVisionTasks(basePath: string): Promise<unknown>;
  };
  HolisticLandmarker: {
    createFromOptions(
      vision: unknown,
      options: Record<string, unknown>
    ): Promise<HolisticLandmarkerInstance>;
    FACE_LANDMARKS_TESSELATION?: RawConnection[];
    FACE_LANDMARKS_FACE_OVAL?: RawConnection[];
  };
  FaceLandmarker?: {
    FACE_LANDMARKS_TESSELATION?: RawConnection[];
  };
}

interface HolisticLandmarkerInstance {
  detectForVideo(video: HTMLVideoElement | HTMLCanvasElement, timestampMs: number): unknown;
  close(): void;
}

export interface HolisticEngine {
  delegate: 'GPU' | 'CPU';
  /** Flat Uint16Array of canonical MediaPipe face tessellation edge pairs [a0, b0, ...] */
  faceTessellationEdges: Uint16Array | null;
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

// Module-level singleton cache: fetched, compiled, and warmed up ONCE in background.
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

function packConnections(conns: RawConnection[] | undefined): Uint16Array | null {
  if (!Array.isArray(conns) || conns.length === 0) return null;
  const arr = new Uint16Array(conns.length * 2);
  let k = 0;
  for (let i = 0; i < conns.length; i++) {
    const c = conns[i];
    if (typeof c?.start === 'number' && typeof c?.end === 'number') {
      arr[k++] = c.start;
      arr[k++] = c.end;
    }
  }
  return k > 0 ? arr.subarray(0, k) : null;
}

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
    onProgress({ stage: 'Loading cached model', percent: 76 });
    const buf = new Uint8Array(await cachedResponse.arrayBuffer());
    return { buffer: buf, fromCache: true };
  }

  // Matches <link rel="preload" crossorigin="anonymous"> credentials mode so browser reuses preload
  const response = await fetch(url, { mode: 'cors', credentials: 'same-origin' });
  if (!response.ok) {
    throw new Error(`Model download failed (HTTP ${response.status}).`);
  }

  if (typeof caches !== 'undefined') {
    const cloneForCache = response.clone();
    caches
      .open(MODEL_CACHE_NAME)
      .then((cache) => cache.put(url, cloneForCache))
      .catch(() => {
        // Ignore storage quota errors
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
 * Warms up WebGL shaders & TFLite kernels in the background with two tiny frames
 * so the user's VERY FIRST live camera frame executes at full speed with zero stall.
 */
function warmupInstance(instance: HolisticLandmarkerInstance): number {
  let ts = 1;
  if (typeof document === 'undefined') return ts;
  try {
    const canvas = document.createElement('canvas');
    canvas.width = 160;
    canvas.height = 120;
    const ctx = canvas.getContext('2d');
    if (ctx) {
      ctx.fillStyle = '#080b12';
      ctx.fillRect(0, 0, 160, 120);
      // Light neutral gradient triggers realistic input normalization path
      ctx.fillStyle = '#202636';
      ctx.fillRect(48, 24, 64, 72);
    }
    instance.detectForVideo(canvas, ts);
    ts += 16;
    instance.detectForVideo(canvas, ts);
  } catch {
    // Non-fatal on restricted drivers
  }
  return ts;
}

async function initializeSingleton(): Promise<HolisticEngine> {
  const report = (progress: ModelLoadProgress) => {
    emitSnapshot({ state: 'loading', progress });
  };

  report({ stage: 'Loading vision runtime', percent: 6 });

  // Download runtime module + model binary simultaneously
  const visionModulePromise = importVisionModule();
  const modelPromise = fetchModelBuffer(HOLISTIC_MODEL_URL, report).catch(
    () => null
  );

  const { mod, wasmUrl } = await visionModulePromise;
  report({ stage: 'Initializing WebAssembly engine', percent: 18 });

  const [vision, modelRes] = await Promise.all([
    mod.FilesetResolver.forVisionTasks(wasmUrl),
    modelPromise,
  ]);

  const modelBuffer = modelRes?.buffer ?? null;
  const fromCache = modelRes?.fromCache ?? false;

  // Pack real canonical MediaPipe FaceMesh triangulation ONCE into a flat Uint16Array
  const faceTessellationEdges =
    packConnections(mod.HolisticLandmarker.FACE_LANDMARKS_TESSELATION) ??
    packConnections(mod.FaceLandmarker?.FACE_LANDMARKS_TESSELATION);

  const sharedOptions = {
    runningMode: 'VIDEO',
    outputFaceBlendshapes: false,
    outputPoseSegmentationMasks: false,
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

  report({ stage: 'Starting GPU tracker', percent: 86 });
  try {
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
  let lastTimestampMs = warmupInstance(instance);

  const engine: HolisticEngine = {
    delegate,
    faceTessellationEdges,
    detectFrame(video: HTMLVideoElement, timestampMs: number): HolisticFrameResult {
      const safeTs = timestampMs > lastTimestampMs ? timestampMs : lastTimestampMs + 1;
      lastTimestampMs = safeTs;
      const raw = instance.detectForVideo(video, safeTs);
      return normalizeHolisticResult(raw);
    },
    close() {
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
 * Returns the shared HolisticLandmarker singleton, starting immediately if not
 * yet initialized. Safe to call eagerly on load and concurrently from Start Camera.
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
 * Starts full preload + kernel warm-up immediately on page load (no idle delay)
 * so the tracker is already compiled and warm before Start Camera is tapped.
 */
export function startBackgroundPreload(): void {
  if (engineInstance || enginePromise || typeof window === 'undefined') return;
  void ensureHolisticEngine().catch(() => {
    // Non-blocking background failure; surfaced cleanly with Retry when camera opens
  });
}

export function getLoadedEngine(): HolisticEngine | null {
  return engineInstance;
}
