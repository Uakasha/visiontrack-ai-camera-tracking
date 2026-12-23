import type {
  HolisticFrameResult,
  ModelLoadProgress,
} from '../types/tracking';
import { normalizeHolisticResult } from '../utils/trackingMath';

// Official MediaPipe Tasks Vision CDN & Google Storage model asset URLs
const TASKS_VISION_VERSION = '0.10.32';
const TASKS_VISION_BUNDLE_URL = `https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@${TASKS_VISION_VERSION}/vision_bundle.mjs`;
const TASKS_VISION_WASM_URL = `https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@${TASKS_VISION_VERSION}/wasm`;
const TASKS_VISION_BUNDLE_FALLBACK_URL =
  'https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@latest/vision_bundle.mjs';
const TASKS_VISION_WASM_FALLBACK_URL =
  'https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@latest/wasm';
const HOLISTIC_MODEL_URL =
  'https://storage.googleapis.com/mediapipe-models/holistic_landmarker/holistic_landmarker/float16/latest/holistic_landmarker.task';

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
  detectForVideo(video: HTMLVideoElement, timestampMs: number): unknown;
  close(): void;
}

export interface HolisticEngine {
  delegate: 'GPU' | 'CPU';
  detectFrame: (video: HTMLVideoElement, timestampMs: number) => HolisticFrameResult;
  close: () => void;
}

/**
 * Dynamically imports the official @mediapipe/tasks-vision ESM bundle from
 * jsDelivr CDN (keeping the Vite static bundle tiny and zero-dependency).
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
 * Fetches the holistic_landmarker.task model binary with streaming progress
 * reporting so users see accurate download feedback on first load.
 */
async function fetchModelBuffer(
  url: string,
  onProgress?: (p: ModelLoadProgress) => void
): Promise<Uint8Array> {
  const response = await fetch(url);
  if (!response.ok) {
    throw new Error(`Model download failed (HTTP ${response.status}).`);
  }

  const totalHeader = response.headers.get('content-length');
  const totalBytes = totalHeader ? Number.parseInt(totalHeader, 10) : 0;

  if (!response.body) {
    const buf = new Uint8Array(await response.arrayBuffer());
    onProgress?.({ stage: 'Model downloaded', percent: 80 });
    return buf;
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
        onProgress?.({
          stage: `Downloading model (${mb} / ${totalMb} MB)`,
          percent: Math.round(24 + fraction * 58),
        });
      } else {
        const mb = (loaded / (1024 * 1024)).toFixed(1);
        onProgress?.({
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
  return combined;
}

/**
 * Loads MediaPipe HolisticLandmarker entirely on-device with GPU acceleration
 * and automatic CPU fallback when WebGL2 / GPU delegate is unavailable.
 */
export async function createHolisticEngine(
  onProgress?: (progress: ModelLoadProgress) => void
): Promise<HolisticEngine> {
  onProgress?.({ stage: 'Loading vision runtime', percent: 8 });
  const { mod, wasmUrl } = await importVisionModule();

  onProgress?.({ stage: 'Initializing WebAssembly engine', percent: 18 });
  const vision = await mod.FilesetResolver.forVisionTasks(wasmUrl);

  let modelAssetBuffer: Uint8Array | null = null;
  try {
    modelAssetBuffer = await fetchModelBuffer(HOLISTIC_MODEL_URL, onProgress);
  } catch {
    // Fall back to direct URL path so MediaPipe's internal loader can retry
    onProgress?.({ stage: 'Loading model stream', percent: 60 });
  }

  const buildBaseOptions = (delegate: 'GPU' | 'CPU') => ({
    ...(modelAssetBuffer
      ? { modelAssetBuffer: modelAssetBuffer.slice() }
      : { modelAssetPath: HOLISTIC_MODEL_URL }),
    delegate,
  });

  const sharedOptions = {
    runningMode: 'VIDEO',
    outputFaceBlendshapes: false,
    outputPoseSegmentationMasks: false,
    minFaceDetectionConfidence: 0.45,
    minFacePresenceConfidence: 0.45,
    minHandLandmarksConfidence: 0.45,
    minPoseDetectionConfidence: 0.45,
    minPosePresenceConfidence: 0.45,
  };

  let instance: HolisticLandmarkerInstance;
  let delegate: 'GPU' | 'CPU' = 'GPU';

  onProgress?.({ stage: 'Warming up GPU tracker', percent: 86 });
  try {
    instance = await mod.HolisticLandmarker.createFromOptions(vision, {
      ...sharedOptions,
      baseOptions: buildBaseOptions('GPU'),
    });
    delegate = 'GPU';
  } catch {
    onProgress?.({ stage: 'Switching to CPU fallback', percent: 92 });
    instance = await mod.HolisticLandmarker.createFromOptions(vision, {
      ...sharedOptions,
      baseOptions: buildBaseOptions('CPU'),
    });
    delegate = 'CPU';
  }

  onProgress?.({ stage: 'Ready', percent: 100 });

  return {
    delegate,
    detectFrame(video: HTMLVideoElement, timestampMs: number): HolisticFrameResult {
      const raw = instance.detectForVideo(video, timestampMs);
      return normalizeHolisticResult(raw);
    },
    close() {
      try {
        instance.close();
      } catch {
        // Ignore double-close errors during teardown
      }
    },
  };
}
