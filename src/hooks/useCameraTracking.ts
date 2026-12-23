import { useCallback, useEffect, useRef, useState } from 'react';
import {
  createHolisticEngine,
  type HolisticEngine,
} from '../services/holisticEngine';
import type {
  CameraFacing,
  EnginePhase,
  HolisticFrameResult,
  LayerVisibility,
  ModelLoadProgress,
  TrackingError,
  TrackingStatus,
} from '../types/tracking';
import {
  checkCameraEnvironment,
  classifyCameraError,
  classifyModelError,
} from '../utils/cameraErrors';
import { captureCompositedSnapshot, renderHolisticOverlay } from '../utils/renderer';
import {
  FpsMeter,
  countDetectedHands,
  getDeviceTrackingProfile,
  getOptimalDpr,
  shouldRunInference,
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

export function useCameraTracking(layers: LayerVisibility) {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const stageRef = useRef<HTMLDivElement | null>(null);

  const streamRef = useRef<MediaStream | null>(null);
  const engineRef = useRef<HolisticEngine | null>(null);
  const rafRef = useRef<number | null>(null);
  const layersRef = useRef<LayerVisibility>(layers);
  const lastResultRef = useRef<HolisticFrameResult>(EMPTY_RESULT);
  const lastVideoTimeRef = useRef<number>(-1);
  const lastInferenceMsRef = useRef<number>(0);
  const lastStatusCommitMsRef = useRef<number>(0);
  const fpsMeterRef = useRef<FpsMeter>(new FpsMeter(1000));
  const sessionTokenRef = useRef<number>(0);
  const facingRef = useRef<CameraFacing>('user');
  const mirroredRef = useRef<boolean>(true);
  const isMobileRef = useRef<boolean>(false);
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
  const [status, setStatus] = useState<TrackingStatus>(INITIAL_STATUS);
  const [canSwitchCamera, setCanSwitchCamera] = useState<boolean>(true);
  const [isFullscreen, setIsFullscreen] = useState<boolean>(false);
  const [flashKey, setFlashKey] = useState<number>(0);
  const [captureFeedback, setCaptureFeedback] = useState<string | null>(null);

  // Keep latest layer toggles synced without restarting the loop
  useEffect(() => {
    layersRef.current = layers;
    // Redraw immediately with cached landmarks when paused between video frames
    if (phase === 'running') {
      const canvas = canvasRef.current;
      const video = videoRef.current;
      const { width, height, dpr } = canvasSizeRef.current;
      if (canvas && video && width > 0 && height > 0 && video.videoWidth > 0) {
        const ctx = canvas.getContext('2d');
        if (ctx) {
          ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
          ctx.clearRect(0, 0, width, height);
          const profile = getDeviceTrackingProfile(isMobileRef.current);
          renderHolisticOverlay({
            ctx,
            viewportWidth: width,
            viewportHeight: height,
            videoWidth: video.videoWidth,
            videoHeight: video.videoHeight,
            result: lastResultRef.current,
            layers,
            mirrored: mirroredRef.current,
            glowScale: profile.glowScale,
            faceDotStride: profile.faceDotStride,
          });
        }
      }
    }
  }, [layers, phase]);

  // Keep canvas resolution synced to container size & devicePixelRatio
  const syncCanvasSize = useCallback(() => {
    const canvas = canvasRef.current;
    const container = stageRef.current;
    if (!canvas || !container) return;
    const rect = container.getBoundingClientRect();
    const width = Math.max(1, Math.round(rect.width));
    const height = Math.max(1, Math.round(rect.height));
    const isMobile = detectMobileViewport();
    isMobileRef.current = isMobile;
    const dpr = getOptimalDpr(window.devicePixelRatio || 1, isMobile);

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

  // Track fullscreen changes
  useEffect(() => {
    const handleFsChange = () => {
      setIsFullscreen(Boolean(document.fullscreenElement));
      syncCanvasSize();
    };
    document.addEventListener('fullscreenchange', handleFsChange);
    return () => document.removeEventListener('fullscreenchange', handleFsChange);
  }, [syncCanvasSize]);

  // Release every camera track & stop loop cleanly
  const stopStreamTracks = useCallback(() => {
    const stream = streamRef.current;
    if (stream) {
      for (const track of stream.getTracks()) {
        try {
          track.stop();
        } catch {
          // Ignore track stop errors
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
    lastResultRef.current = EMPTY_RESULT;
    lastVideoTimeRef.current = -1;
    lastInferenceMsRef.current = 0;
    fpsMeterRef.current.reset();
    setError(null);
    setStatus((prev) => ({
      ...INITIAL_STATUS,
      delegate: prev.delegate,
    }));
    setPhase('idle');
  }, [clearCanvas, stopLoop, stopStreamTracks]);

  const startTrackingLoop = useCallback(() => {
    stopLoop();
    lastVideoTimeRef.current = -1;
    lastInferenceMsRef.current = 0;
    fpsMeterRef.current.reset();

    const loop = () => {
      const video = videoRef.current;
      const canvas = canvasRef.current;
      const engine = engineRef.current;

      if (!video || !canvas || !engine || !streamRef.current) {
        return;
      }

      const { width, height, dpr } = canvasSizeRef.current;
      const ready = video.readyState >= 2 && video.videoWidth > 0 && video.videoHeight > 0;

      if (ready && width > 0 && height > 0) {
        const nowMs = performance.now();
        const profile = getDeviceTrackingProfile(isMobileRef.current);

        if (
          shouldRunInference({
            videoCurrentTime: video.currentTime,
            lastVideoTime: lastVideoTimeRef.current,
            nowMs,
            lastInferenceMs: lastInferenceMsRef.current,
            minIntervalMs: profile.minInferenceIntervalMs,
          })
        ) {
          lastVideoTimeRef.current = video.currentTime;
          lastInferenceMsRef.current = nowMs;

          try {
            // Ensure monotonic timestamp for MediaPipe VIDEO mode
            const result = engine.detectFrame(video, nowMs);
            lastResultRef.current = result;

            const fps = fpsMeterRef.current.tick(nowMs);
            // Commit React status at ~6Hz max so HUD stays responsive without hurting frame rate
            if (nowMs - lastStatusCommitMsRef.current >= 160) {
              lastStatusCommitMsRef.current = nowMs;
              const handsCount = countDetectedHands(result);
              setStatus({
                fps,
                handsCount,
                faceDetected: result.faceLandmarks.length >= 400,
                bodyDetected: result.poseLandmarks.length >= 25,
                delegate: engine.delegate,
              });
            }
          } catch {
            // Skip single transient frame error without crashing camera loop
          }
        }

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
            result: lastResultRef.current,
            layers: layersRef.current,
            mirrored: mirroredRef.current,
            glowScale: profile.glowScale,
            faceDotStride: profile.faceDotStride,
          });
        }
      }

      rafRef.current = requestAnimationFrame(loop);
    };

    rafRef.current = requestAnimationFrame(loop);
  }, [stopLoop]);

  const requestCameraStream = useCallback(
    async (targetFacing: CameraFacing): Promise<MediaStream> => {
      const isMobile = detectMobileViewport();
      const constraints: MediaStreamConstraints = {
        audio: false,
        video: {
          facingMode: { ideal: targetFacing },
          width: { ideal: isMobile ? 960 : 1280 },
          height: { ideal: isMobile ? 720 : 720 },
          frameRate: { ideal: 30, max: 60 },
        },
      };

      try {
        return await navigator.mediaDevices.getUserMedia(constraints);
      } catch (firstErr) {
        const errName =
          firstErr && typeof firstErr === 'object' && 'name' in firstErr
            ? String((firstErr as { name: unknown }).name)
            : '';
        // Retry with minimal constraints if exact resolution/facing was overconstrained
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
      // Always leave switch available on mobile devices even if browser reports 1 until toggled
      setCanSwitchCamera(videoInputs.length >= 2 || detectMobileViewport());
    } catch {
      setCanSwitchCamera(true);
    }
  }, []);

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
        return;
      }

      const token = sessionTokenRef.current + 1;
      sessionTokenRef.current = token;

      stopLoop();
      stopStreamTracks();
      clearCanvas();
      setError(null);
      setPhase('requesting-camera');

      let stream: MediaStream;
      try {
        stream = await requestCameraStream(targetFacing);
      } catch (err) {
        if (sessionTokenRef.current !== token) return;
        setError(classifyCameraError(err));
        setPhase('error');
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
        setError(classifyCameraError(err));
        setPhase('error');
        return;
      }

      // Load MediaPipe HolisticLandmarker once and reuse across camera switches/restarts
      if (!engineRef.current) {
        setPhase('loading-model');
        setProgress({ stage: 'Loading vision runtime', percent: 5 });
        try {
          const engine = await createHolisticEngine((p) => {
            if (sessionTokenRef.current === token) {
              setProgress(p);
            }
          });
          if (sessionTokenRef.current !== token) {
            engine.close();
            return;
          }
          engineRef.current = engine;
        } catch (err) {
          if (sessionTokenRef.current !== token) return;
          stopStreamTracks();
          setError(classifyModelError(err));
          setPhase('error');
          return;
        }
      }

      syncCanvasSize();
      setStatus({
        ...INITIAL_STATUS,
        delegate: engineRef.current.delegate,
      });
      setPhase('running');
      startTrackingLoop();
    },
    [
      attachStreamToVideo,
      clearCanvas,
      refreshCameraInventory,
      requestCameraStream,
      startTrackingLoop,
      stopLoop,
      stopStreamTracks,
      syncCanvasSize,
    ]
  );

  const switchCamera = useCallback(async () => {
    const nextFacing: CameraFacing = facingRef.current === 'user' ? 'environment' : 'user';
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
    lastResultRef.current = EMPTY_RESULT;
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
      startTrackingLoop();
    } catch (err) {
      if (sessionTokenRef.current !== token) return;
      // Fallback error state if requested camera isn't available
      setError(classifyCameraError(err));
      setPhase('error');
    }
  }, [
    attachStreamToVideo,
    clearCanvas,
    phase,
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
      dpr,
    });

    if (!blob) return;

    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    const stamp = new Date()
      .toISOString()
      .replace(/[:.]/g, '-')
      .slice(0, 19);
    a.href = url;
    a.download = `visiontrack-${stamp}.png`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    setTimeout(() => URL.revokeObjectURL(url), 1500);

    setCaptureFeedback('Snapshot saved');
    window.setTimeout(() => {
      setCaptureFeedback((prev) => (prev === 'Snapshot saved' ? null : prev));
    }, 2200);
  }, [phase]);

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
      // Ignore fullscreen rejection in restricted iframes/browsers
    }
  }, []);

  // Full cleanup on unmount
  useEffect(() => {
    return () => {
      sessionTokenRef.current += 1;
      stopLoop();
      stopStreamTracks();
      if (engineRef.current) {
        engineRef.current.close();
        engineRef.current = null;
      }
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
    status,
    canSwitchCamera,
    isFullscreen,
    fullscreenSupported,
    flashKey,
    captureFeedback,
    startCamera,
    stopCamera,
    switchCamera,
    takeScreenshot,
    toggleFullscreen,
  };
}
