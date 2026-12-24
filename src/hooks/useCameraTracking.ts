import { useCallback, useEffect, useRef, useState } from 'react';
import {
  ensureHolisticEngine,
  getLoadedEngine,
  startBackgroundPreload,
  subscribePreload,
  type HolisticEngine,
  type PreloadSnapshot,
} from '../services/holisticEngine';
import type {
  CameraFacing,
  EnginePhase,
  HolisticFrameResult,
  LayerVisibility,
  ModelLoadProgress,
  ToastItem,
  TrackingError,
  TrackingStatus,
} from '../types/tracking';
import {
  checkCameraEnvironment,
  classifyCameraError,
  classifyModelError,
} from '../utils/cameraErrors';
import {
  AdaptiveQualityController,
  HolisticTemporalStabilizer,
} from '../utils/filters';
import { captureCompositedSnapshot, renderHolisticOverlay } from '../utils/renderer';
import {
  FpsMeter,
  countActiveLandmarks,
  countDetectedHands,
  countExtendedFingers,
  getOptimalDpr,
} from '../utils/trackingMath';

const EMPTY_RESULT: HolisticFrameResult = {
  faceLandmarks: [],
  poseLandmarks: [],
  leftHandLandmarks: [],
  rightHandLandmarks: [],
};

const INITIAL_STATUS: TrackingStatus = {
  fps: 0,
  handsCount: 0,
  fingersCount: 0,
  landmarksCount: 0,
  faceDetected: false,
  bodyDetected: false,
  delegate: null,
};

function detectMobileViewport(): boolean {
  if (typeof window === 'undefined') return false;
  return (
    window.matchMedia('(max-width: 768px)').matches ||
    /android|iphone|ipad|ipod|mobile/i.test(navigator.userAgent)
  );
}

type VideoFrameCallback = (now: number, metadata: { mediaTime: number }) => void;
type VideoWithRVFC = HTMLVideoElement & {
  requestVideoFrameCallback?: (callback: VideoFrameCallback) => number;
  cancelVideoFrameCallback?: (handle: number) => void;
};

export function useCameraTracking(layers: LayerVisibility) {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const stageRef = useRef<HTMLDivElement | null>(null);

  const streamRef = useRef<MediaStream | null>(null);
  const engineRef = useRef<HolisticEngine | null>(getLoadedEngine());
  const rafRef = useRef<number | null>(null);
  const rvfcRef = useRef<number | null>(null);
  const usingRvfcRef = useRef<boolean>(false);
  const inferenceBusyRef = useRef<boolean>(false);
  const tabHiddenRef = useRef<boolean>(false);

  const layersRef = useRef<LayerVisibility>(layers);
  const stabilizerRef = useRef<HolisticTemporalStabilizer>(
    new HolisticTemporalStabilizer(180)
  );
  const qualityRef = useRef<AdaptiveQualityController>(
    new AdaptiveQualityController('high')
  );
  const lastResultRef = useRef<HolisticFrameResult>(EMPTY_RESULT);
  const lastPoseHoldRef = useRef<HolisticFrameResult['poseLandmarks']>([]);
  const frameCounterRef = useRef<number>(0);
  const lastVideoTimeRef = useRef<number>(-1);
  const lastStatusCommitMsRef = useRef<number>(0);
  const fpsMeterRef = useRef<FpsMeter>(new FpsMeter(1000));
  const sessionTokenRef = useRef<number>(0);
  const facingRef = useRef<CameraFacing>('user');
  const mirroredRef = useRef<boolean>(true);
  const canvasSizeRef = useRef<{ width: number; height: number; dpr: number }>({
    width: 0,
    height: 0,
    dpr: 1,
  });

  const [phase, setPhase] = useState<EnginePhase>('idle');
  const [facing, setFacing] = useState<CameraFacing>('user');
  const [error, setError] = useState<TrackingError | null>(null);
  const [progress, setProgress] = useState<ModelLoadProgress>({
    stage: 'Preparing tracker',
    percent: 0,
  });
  const [preload, setPreload] = useState<PreloadSnapshot>({
    state: 'idle',
    progress: { stage: 'Preparing tracker', percent: 0 },
    delegate: null,
    fromCache: false,
    error: null,
  });
  const [status, setStatus] = useState<TrackingStatus>(INITIAL_STATUS);
  const [canSwitchCamera, setCanSwitchCamera] = useState<boolean>(true);
  const [isFullscreen, setIsFullscreen] = useState<boolean>(false);
  const [flashKey, setFlashKey] = useState<number>(0);
  const [toasts, setToasts] = useState<ToastItem[]>([]);
  const toastTimersRef = useRef<Map<string, number>>(new Map());
  const toastIdRef = useRef<number>(0);
  const readyToastShownRef = useRef<boolean>(false);

  const dismissToast = useCallback((id: string) => {
    const timer = toastTimersRef.current.get(id);
    if (typeof timer === 'number') {
      window.clearTimeout(timer);
      toastTimersRef.current.delete(id);
    }
    setToasts((prev) => prev.filter((t) => t.id !== id));
  }, []);

  const pushToast = useCallback(
    (item: Omit<ToastItem, 'id'>, durationMs = 2800) => {
      const id = `vt-toast-${++toastIdRef.current}`;
      setToasts((prev) => {
        const deduped = prev.filter((t) => t.title !== item.title);
        return [{ ...item, id }, ...deduped].slice(0, 3);
      });
      const timer = window.setTimeout(() => {
        toastTimersRef.current.delete(id);
        setToasts((prev) => prev.filter((t) => t.id !== id));
      }, durationMs);
      toastTimersRef.current.set(id, timer);
    },
    []
  );

  // Immediately preload & warm up MediaPipe singleton on page load (zero idle delay)
  useEffect(() => {
    const unsubscribe = subscribePreload((snap) => {
      setPreload(snap);
      if (snap.state === 'loading') {
        setProgress(snap.progress);
      }
      if (snap.state === 'ready') {
        engineRef.current = getLoadedEngine();
        if (!readyToastShownRef.current) {
          readyToastShownRef.current = true;
          pushToast({
            title: 'Tracker ready',
            detail: snap.fromCache
              ? 'Loaded from offline cache'
              : 'On-device model compiled',
            tone: 'ready',
            withCheckmark: true,
          });
        }
      }
    });
    startBackgroundPreload();
    return unsubscribe;
  }, [pushToast]);

  // Pause inference while tab is hidden
  useEffect(() => {
    const handleVisibility = () => {
      tabHiddenRef.current = document.hidden;
      if (!document.hidden) {
        lastVideoTimeRef.current = -1;
        fpsMeterRef.current.reset();
      }
    };
    handleVisibility();
    document.addEventListener('visibilitychange', handleVisibility);
    return () => document.removeEventListener('visibilitychange', handleVisibility);
  }, []);

  // Re-render current cached landmarks instantaneously when layer toggles change
  useEffect(() => {
    layersRef.current = layers;
    if (phase === 'running') {
      const canvas = canvasRef.current;
      const video = videoRef.current;
      const { width, height, dpr } = canvasSizeRef.current;
      if (canvas && video && width > 0 && height > 0 && video.videoWidth > 0) {
        const ctx = canvas.getContext('2d');
        if (ctx) {
          const q = qualityRef.current.getSettings();
          ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
          ctx.clearRect(0, 0, width, height);
          renderHolisticOverlay({
            ctx,
            viewportWidth: width,
            viewportHeight: height,
            videoWidth: video.videoWidth,
            videoHeight: video.videoHeight,
            result: lastResultRef.current,
            layers,
            mirrored: mirroredRef.current,
            glowScale: q.glowIntensity,
            tessellationStride: q.tessellationStride,
            faceTessellationEdges: engineRef.current?.faceTessellationEdges ?? null,
            drawBody: true,
          });
        }
      }
    }
  }, [layers, phase]);

  // Keep canvas matched to stage CSS dimensions & DPR capped at 1.5
  const syncCanvasSize = useCallback(() => {
    const canvas = canvasRef.current;
    const container = stageRef.current;
    if (!canvas || !container) return;
    const rect = container.getBoundingClientRect();
    const width = Math.max(1, Math.round(rect.width));
    const height = Math.max(1, Math.round(rect.height));
    const dpr = getOptimalDpr(window.devicePixelRatio || 1, detectMobileViewport());

    if (
      canvasSizeRef.current.width !== width ||
      canvasSizeRef.current.height !== height ||
      canvasSizeRef.current.dpr !== dpr
    ) {
      canvas.width = Math.round(width * dpr);
      canvas.height = Math.round(height * dpr);
      canvasSizeRef.current = { width, height, dpr };
    }
  }, []);

  useEffect(() => {
    syncCanvasSize();
    const container = stageRef.current;
    if (!container) return;

    const ro = new ResizeObserver(() => syncCanvasSize());
    ro.observe(container);
    window.addEventListener('resize', syncCanvasSize);
    window.addEventListener('orientationchange', syncCanvasSize);

    return () => {
      ro.disconnect();
      window.removeEventListener('resize', syncCanvasSize);
      window.removeEventListener('orientationchange', syncCanvasSize);
    };
  }, [syncCanvasSize]);

  useEffect(() => {
    const handleFsChange = () => {
      setIsFullscreen(Boolean(document.fullscreenElement));
      syncCanvasSize();
    };
    document.addEventListener('fullscreenchange', handleFsChange);
    return () => document.removeEventListener('fullscreenchange', handleFsChange);
  }, [syncCanvasSize]);

  const stopStreamTracks = useCallback(() => {
    const stream = streamRef.current;
    if (stream) {
      const tracks = stream.getTracks();
      for (let i = 0; i < tracks.length; i++) {
        try {
          tracks[i].stop();
        } catch {
          // Ignore stop errors
        }
      }
      streamRef.current = null;
    }
    const video = videoRef.current;
    if (video) {
      try {
        video.pause();
      } catch {
        // Ignore pause errors
      }
      video.srcObject = null;
    }
  }, []);

  const stopLoop = useCallback(() => {
    if (rafRef.current !== null) {
      cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }
    const video = videoRef.current as VideoWithRVFC | null;
    if (rvfcRef.current !== null && video?.cancelVideoFrameCallback) {
      try {
        video.cancelVideoFrameCallback(rvfcRef.current);
      } catch {
        // Ignore cancel errors
      }
    }
    rvfcRef.current = null;
    usingRvfcRef.current = false;
    inferenceBusyRef.current = false;
  }, []);

  const clearCanvas = useCallback(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (ctx) {
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.clearRect(0, 0, canvas.width, canvas.height);
    }
  }, []);

  const stopCamera = useCallback(() => {
    sessionTokenRef.current += 1;
    stopLoop();
    stopStreamTracks();
    clearCanvas();
    stabilizerRef.current.reset();
    lastResultRef.current = EMPTY_RESULT;
    lastPoseHoldRef.current = [];
    lastVideoTimeRef.current = -1;
    frameCounterRef.current = 0;
    fpsMeterRef.current.reset();
    setError(null);
    // Warm singleton stays alive so restarting is instant
    setStatus((prev) => ({
      ...INITIAL_STATUS,
      delegate: prev.delegate,
    }));
    setPhase('idle');
  }, [clearCanvas, stopLoop, stopStreamTracks]);

  const startTrackingLoop = useCallback(() => {
    stopLoop();
    stabilizerRef.current.reset();
    qualityRef.current.reset(detectMobileViewport() ? 'balanced' : 'high');
    lastVideoTimeRef.current = -1;
    frameCounterRef.current = 0;
    lastStatusCommitMsRef.current = 0;
    fpsMeterRef.current.reset();

    const videoEl = videoRef.current as VideoWithRVFC | null;
    if (!videoEl) return;

    const processFrame = (frameMediaTime: number) => {
      const video = videoRef.current;
      const canvas = canvasRef.current;
      const engine = engineRef.current;

      if (!video || !canvas || !streamRef.current) {
        return;
      }

      // If engine is still finishing background load, show live video seamlessly
      // and snap straight into inference on the very first frame once ready.
      if (!engine || tabHiddenRef.current || inferenceBusyRef.current) {
        return;
      }

      const { width, height, dpr } = canvasSizeRef.current;
      if (
        width <= 0 ||
        height <= 0 ||
        video.readyState < 2 ||
        video.videoWidth <= 0 ||
        video.videoHeight <= 0
      ) {
        return;
      }

      if (frameMediaTime === lastVideoTimeRef.current) {
        return;
      }
      lastVideoTimeRef.current = frameMediaTime;
      inferenceBusyRef.current = true;

      const t0 = performance.now();
      try {
        const raw = engine.detectFrame(video, t0);
        const inferMs = performance.now() - t0;
        qualityRef.current.recordInference(inferMs);
        const q = qualityRef.current.getSettings();

        // Apply One Euro smoothing + capped velocity prediction using live measured latency
        const stabilized = stabilizerRef.current.update(raw, t0, q.emaInferenceMs);
        frameCounterRef.current += 1;

        // Under heavy load, reuse previous body pose on alternate frames while
        // always tracking hands+fingers, eyes/irises, lips, nose & jawline every frame!
        if (q.bodyFrameStride > 1 && frameCounterRef.current % q.bodyFrameStride !== 0) {
          stabilized.poseLandmarks = lastPoseHoldRef.current;
        } else {
          lastPoseHoldRef.current = stabilized.poseLandmarks;
        }

        lastResultRef.current = stabilized;

        const ctx = canvas.getContext('2d');
        if (ctx) {
          ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
          ctx.clearRect(0, 0, width, height);
          renderHolisticOverlay({
            ctx,
            viewportWidth: width,
            viewportHeight: height,
            videoWidth: video.videoWidth,
            videoHeight: video.videoHeight,
            result: stabilized,
            layers: layersRef.current,
            mirrored: mirroredRef.current,
            glowScale: q.glowIntensity,
            tessellationStride: q.tessellationStride,
            faceTessellationEdges: engine.faceTessellationEdges,
            drawBody: true,
          });
        }

        const fps = fpsMeterRef.current.tick(t0);
        // Throttle React status updates to ~3 Hz
        if (t0 - lastStatusCommitMsRef.current >= 320) {
          lastStatusCommitMsRef.current = t0;
          setStatus({
            fps,
            handsCount: countDetectedHands(stabilized),
            fingersCount: countExtendedFingers(stabilized),
            landmarksCount: countActiveLandmarks(stabilized, layersRef.current),
            faceDetected: stabilized.faceLandmarks.length >= 400,
            bodyDetected: stabilized.poseLandmarks.length >= 25,
            delegate: engine.delegate,
          });
        }
      } catch {
        // Skip single transient frame error cleanly
      } finally {
        inferenceBusyRef.current = false;
      }
    };

    if (typeof videoEl.requestVideoFrameCallback === 'function') {
      usingRvfcRef.current = true;
      const onVideoFrame: VideoFrameCallback = (_now, metadata) => {
        if (!streamRef.current || !usingRvfcRef.current) return;
        processFrame(metadata.mediaTime);
        if (streamRef.current && usingRvfcRef.current && videoEl.requestVideoFrameCallback) {
          rvfcRef.current = videoEl.requestVideoFrameCallback(onVideoFrame);
        }
      };
      rvfcRef.current = videoEl.requestVideoFrameCallback(onVideoFrame);
    } else {
      usingRvfcRef.current = false;
      const onRaf = () => {
        if (!streamRef.current) return;
        const v = videoRef.current;
        if (v) processFrame(v.currentTime);
        rafRef.current = requestAnimationFrame(onRaf);
      };
      rafRef.current = requestAnimationFrame(onRaf);
    }
  }, [stopLoop]);

  const requestCameraStream = useCallback(
    async (targetFacing: CameraFacing): Promise<MediaStream> => {
      const constraints: MediaStreamConstraints = {
        audio: false,
        video: {
          facingMode: { ideal: targetFacing },
          width: { ideal: 640, max: 960 },
          height: { ideal: 480, max: 720 },
          frameRate: { ideal: 30, max: 30 },
        },
      };

      try {
        return await navigator.mediaDevices.getUserMedia(constraints);
      } catch (firstErr) {
        const errName =
          firstErr && typeof firstErr === 'object' && 'name' in firstErr
            ? String((firstErr as { name: unknown }).name)
            : '';
        if (errName === 'OverconstrainedError' || errName === 'ConstraintNotSatisfiedError') {
          return navigator.mediaDevices.getUserMedia({
            audio: false,
            video: { facingMode: targetFacing },
          });
        }
        throw firstErr;
      }
    },
    []
  );

  const attachStreamToVideo = useCallback(async (stream: MediaStream) => {
    const video = videoRef.current;
    if (!video) return;
    video.srcObject = stream;
    video.playsInline = true;
    video.muted = true;
    await video.play();
  }, []);

  const refreshCameraInventory = useCallback(async () => {
    try {
      const devices = await navigator.mediaDevices.enumerateDevices();
      const videoInputs = devices.filter((d) => d.kind === 'videoinput');
      setCanSwitchCamera(videoInputs.length >= 2 || detectMobileViewport());
    } catch {
      setCanSwitchCamera(true);
    }
  }, []);

  /**
   * Instant Start: runs getUserMedia and tracker readiness strictly in parallel,
   * displays live camera immediately with zero blocking spinner, and runs
   * holistic inference on the very first ready frame.
   */
  const startCamera = useCallback(
    async (overrideFacing?: CameraFacing) => {
      const targetFacing = overrideFacing ?? facingRef.current;
      const envError = checkCameraEnvironment(
        window.isSecureContext,
        window.location.hostname,
        Boolean(navigator.mediaDevices && navigator.mediaDevices.getUserMedia)
      );

      if (envError) {
        setError(envError);
        setPhase('error');
        pushToast(
          { title: envError.title, detail: envError.message, tone: 'error' },
          3600
        );
        return;
      }

      const token = sessionTokenRef.current + 1;
      sessionTokenRef.current = token;

      stopLoop();
      stopStreamTracks();
      clearCanvas();
      setError(null);
      setPhase('requesting-camera');

      // Kick off camera + engine promise truly in parallel (no-op if engine already warm!)
      const enginePromise = ensureHolisticEngine();
      const cameraPromise = requestCameraStream(targetFacing);

      // Handle engine resolution asynchronously without ever blocking live video
      enginePromise
        .then((loaded) => {
          if (sessionTokenRef.current !== token) return;
          engineRef.current = loaded;
          lastVideoTimeRef.current = -1; // Force immediate inference on next video frame
          setStatus((prev) => ({
            ...prev,
            delegate: loaded.delegate,
          }));
        })
        .catch((err) => {
          if (sessionTokenRef.current !== token || !streamRef.current) return;
          stopLoop();
          stopStreamTracks();
          const modelErr = classifyModelError(err);
          setError(modelErr);
          setPhase('error');
          pushToast(
            { title: modelErr.title, detail: modelErr.message, tone: 'error' },
            3600
          );
        });

      let stream: MediaStream;
      try {
        stream = await cameraPromise;
      } catch (err) {
        if (sessionTokenRef.current !== token) return;
        const camErr = classifyCameraError(err);
        setError(camErr);
        setPhase('error');
        pushToast(
          { title: camErr.title, detail: camErr.message, tone: 'error' },
          3600
        );
        return;
      }

      if (sessionTokenRef.current !== token) {
        stream.getTracks().forEach((t) => t.stop());
        return;
      }

      streamRef.current = stream;
      facingRef.current = targetFacing;
      mirroredRef.current = targetFacing === 'user';
      setFacing(targetFacing);

      try {
        await attachStreamToVideo(stream);
        void refreshCameraInventory();
      } catch (err) {
        if (sessionTokenRef.current !== token) return;
        stopStreamTracks();
        const camErr = classifyCameraError(err);
        setError(camErr);
        setPhase('error');
        pushToast(
          { title: camErr.title, detail: camErr.message, tone: 'error' },
          3600
        );
        return;
      }

      if (sessionTokenRef.current !== token) return;

      const warmEngine = getLoadedEngine();
      if (warmEngine) {
        engineRef.current = warmEngine;
      }

      syncCanvasSize();
      setStatus({
        ...INITIAL_STATUS,
        delegate: warmEngine?.delegate ?? null,
      });
      // Immediately transition to running so live video shows with ZERO delay
      setPhase('running');
      pushToast({
        title: 'Camera ready',
        detail: warmEngine
          ? `Live tracking active · ${warmEngine.delegate}`
          : 'Live feed active · Finishing tracker warmup',
        tone: 'ready',
        withCheckmark: Boolean(warmEngine),
      });
      startTrackingLoop();
    },
    [
      attachStreamToVideo,
      clearCanvas,
      pushToast,
      refreshCameraInventory,
      requestCameraStream,
      startTrackingLoop,
      stopLoop,
      stopStreamTracks,
      syncCanvasSize,
    ]
  );

  const switchCamera = useCallback(async () => {
    const nextFacing: CameraFacing =
      facingRef.current === 'user' ? 'environment' : 'user';
    if (phase !== 'running') {
      facingRef.current = nextFacing;
      mirroredRef.current = nextFacing === 'user';
      setFacing(nextFacing);
      return;
    }

    const token = sessionTokenRef.current + 1;
    sessionTokenRef.current = token;
    stopLoop();
    stopStreamTracks();
    stabilizerRef.current.reset();
    lastResultRef.current = EMPTY_RESULT;
    lastPoseHoldRef.current = [];
    lastVideoTimeRef.current = -1;
    clearCanvas();

    try {
      const stream = await requestCameraStream(nextFacing);
      if (sessionTokenRef.current !== token) {
        stream.getTracks().forEach((t) => t.stop());
        return;
      }
      streamRef.current = stream;
      facingRef.current = nextFacing;
      mirroredRef.current = nextFacing === 'user';
      setFacing(nextFacing);
      await attachStreamToVideo(stream);
      syncCanvasSize();
      pushToast({
        title: nextFacing === 'user' ? 'Front camera active' : 'Back camera active',
        detail: nextFacing === 'user' ? 'Mirrored preview' : 'Unmirrored view',
        tone: 'info',
      });
      startTrackingLoop();
    } catch (err) {
      if (sessionTokenRef.current !== token) return;
      const camErr = classifyCameraError(err);
      setError(camErr);
      setPhase('error');
      pushToast(
        { title: camErr.title, detail: camErr.message, tone: 'error' },
        3600
      );
    }
  }, [
    attachStreamToVideo,
    clearCanvas,
    phase,
    pushToast,
    requestCameraStream,
    startTrackingLoop,
    stopLoop,
    stopStreamTracks,
    syncCanvasSize,
  ]);

  const takeScreenshot = useCallback(async () => {
    const video = videoRef.current;
    if (!video || phase !== 'running' || video.videoWidth <= 0) return;
    const { width, height, dpr } = canvasSizeRef.current;

    setFlashKey((k) => k + 1);
    const blob = await captureCompositedSnapshot({
      video,
      viewportWidth: width,
      viewportHeight: height,
      result: lastResultRef.current,
      layers: layersRef.current,
      mirrored: mirroredRef.current,
      faceTessellationEdges: engineRef.current?.faceTessellationEdges ?? null,
      dpr,
    });

    if (!blob) return;

    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    const stamp = new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19);
    a.href = url;
    a.download = `visiontrack-${stamp}.png`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    setTimeout(() => URL.revokeObjectURL(url), 1500);

    pushToast({
      title: 'Snapshot saved',
      detail: 'Composited PNG downloaded',
      tone: 'success',
      withCheckmark: true,
    });
  }, [phase, pushToast]);

  const toggleFullscreen = useCallback(async () => {
    const el = stageRef.current;
    if (!el) return;
    try {
      if (document.fullscreenElement) {
        await document.exitFullscreen();
      } else if (el.requestFullscreen) {
        await el.requestFullscreen();
      }
    } catch {
      // Ignore fullscreen rejection in restricted frames
    }
  }, []);

  useEffect(() => {
    const timers = toastTimersRef.current;
    return () => {
      sessionTokenRef.current += 1;
      stopLoop();
      stopStreamTracks();
      for (const timer of timers.values()) {
        window.clearTimeout(timer);
      }
      timers.clear();
    };
  }, [stopLoop, stopStreamTracks]);

  const isMirrored = facing === 'user';
  const fullscreenSupported =
    typeof document !== 'undefined' && Boolean(document.fullscreenEnabled);

  return {
    videoRef,
    canvasRef,
    stageRef,
    phase,
    facing,
    isMirrored,
    error,
    progress,
    preload,
    status,
    canSwitchCamera,
    isFullscreen,
    fullscreenSupported,
    flashKey,
    toasts,
    dismissToast,
    startCamera,
    stopCamera,
    switchCamera,
    takeScreenshot,
    toggleFullscreen,
  };
}
