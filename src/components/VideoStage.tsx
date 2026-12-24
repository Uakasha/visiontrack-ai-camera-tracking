import {
  Camera,
  CameraOff,
  Loader2,
  RotateCcw,
  ShieldAlert,
  WifiOff,
} from 'lucide-react';
import { useEffect, useState, type RefObject } from 'react';
import type {
  EnginePhase,
  ModelLoadProgress,
  TrackingError,
} from '../types/tracking';
import { ScrambleText } from './MicroInteractions';

interface VideoStageProps {
  stageRef: RefObject<HTMLDivElement | null>;
  videoRef: RefObject<HTMLVideoElement | null>;
  canvasRef: RefObject<HTMLCanvasElement | null>;
  phase: EnginePhase;
  isMirrored: boolean;
  error: TrackingError | null;
  progress: ModelLoadProgress;
  flashKey: number;
  onStartCamera: () => void;
}

export function VideoStage({
  stageRef,
  videoRef,
  canvasRef,
  phase,
  isMirrored,
  error,
  progress,
  flashKey,
  onStartCamera,
}: VideoStageProps) {
  const isActive = phase === 'running';
  const isError = phase === 'error' && error !== null;
  const isLoading = phase === 'loading-model' || phase === 'requesting-camera';
  const isIdle = phase === 'idle';

  const [videoPainted, setVideoPainted] = useState(false);

  useEffect(() => {
    if (phase !== 'running') {
      setVideoPainted(false);
    } else if (videoRef.current && videoRef.current.readyState >= 2) {
      setVideoPainted(true);
    }
  }, [phase, videoRef]);

  const showShimmer = isIdle || isLoading || (isActive && !videoPainted);

  const errorIcon = (() => {
    if (!error) return <CameraOff className="w-7 h-7 text-rose-300" />;
    if (error.kind === 'insecure-context') {
      return <ShieldAlert className="w-7 h-7 text-amber-300" />;
    }
    if (error.kind === 'model-load-failed') {
      return <WifiOff className="w-7 h-7 text-rose-300" />;
    }
    return <CameraOff className="w-7 h-7 text-rose-300" />;
  })();

  return (
    <div
      ref={stageRef}
      data-testid="video-stage"
      data-phase={phase}
      className={`relative w-full mx-auto rounded-[24px] sm:rounded-[28px] overflow-hidden glass-panel border border-white/[0.1] bg-[#060913] shadow-[0_32px_90px_-30px_rgba(0,0,0,0.92)] select-none transition-[aspect-ratio,max-height] duration-300 ${
        isActive || isLoading
          ? 'aspect-[4/5] sm:aspect-[4/3] lg:aspect-video max-h-[60vh] lg:max-h-[56vh]'
          : 'aspect-[4/3] lg:aspect-video max-h-[42vh] sm:max-h-[50vh] lg:max-h-[54vh]'
      }`}
    >
      {/* Live Camera Video Element (cross-fades smoothly from skeleton shimmer) */}
      <video
        ref={videoRef}
        autoPlay
        muted
        playsInline
        data-testid="camera-video"
        onLoadedData={() => setVideoPainted(true)}
        onPlaying={() => setVideoPainted(true)}
        className={`absolute inset-0 w-full h-full object-cover transition-opacity duration-300 ${
          (isActive && videoPainted) || phase === 'loading-model'
            ? 'opacity-100'
            : 'opacity-0'
        } ${isMirrored ? '-scale-x-100' : ''}`}
      />

      {/* Aligned Tracking Overlay Canvas */}
      <canvas
        ref={canvasRef}
        data-testid="tracking-canvas"
        aria-label="Live landmark tracking overlay"
        className={`absolute inset-0 w-full h-full pointer-events-none transition-opacity duration-300 ${
          isActive && videoPainted ? 'opacity-100' : 'opacity-0'
        }`}
      />

      {/* Skeleton Viewport Shimmer (hands off smoothly to painted live feed) */}
      <div
        aria-hidden="true"
        className={`pointer-events-none absolute inset-0 overflow-hidden transition-opacity duration-300 ${
          showShimmer && !isError ? 'opacity-100' : 'opacity-0'
        }`}
      >
        <div
          className="skeleton-shimmer absolute inset-y-0 -inset-x-1/2"
          style={{
            background:
              'linear-gradient(105deg, transparent 32%, rgba(56, 189, 248, 0.08) 48%, rgba(168, 85, 247, 0.07) 54%, transparent 70%)',
          }}
        />
      </div>

      {/* Subtle corner reticle brackets */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-4 sm:inset-5 z-10"
      >
        <span
          className={`absolute top-0 left-0 w-6 h-6 border-t-2 border-l-2 rounded-tl-lg transition-colors duration-300 ${
            isActive ? 'border-cyan-300/80' : 'border-white/20'
          }`}
        />
        <span
          className={`absolute top-0 right-0 w-6 h-6 border-t-2 border-r-2 rounded-tr-lg transition-colors duration-300 ${
            isActive ? 'border-cyan-300/80' : 'border-white/20'
          }`}
        />
        <span
          className={`absolute bottom-0 left-0 w-6 h-6 border-b-2 border-l-2 rounded-bl-lg transition-colors duration-300 ${
            isActive ? 'border-cyan-300/80' : 'border-white/20'
          }`}
        />
        <span
          className={`absolute bottom-0 right-0 w-6 h-6 border-b-2 border-r-2 rounded-br-lg transition-colors duration-300 ${
            isActive ? 'border-cyan-300/80' : 'border-white/20'
          }`}
        />
      </div>

      {/* Idle State — Animated Optical Scanning Graphic & Instructions */}
      {isIdle && (
        <div className="absolute inset-0 flex flex-col items-center justify-center px-6 text-center overflow-hidden">
          {/* Subtle optical coordinate grid (never intercepts clicks) */}
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-0 opacity-[0.14]"
            style={{
              backgroundImage:
                'linear-gradient(to right, rgba(34,211,238,0.22) 1px, transparent 1px), linear-gradient(to bottom, rgba(34,211,238,0.22) 1px, transparent 1px)',
              backgroundSize: '48px 48px',
              maskImage:
                'radial-gradient(circle at center, black 25%, transparent 78%)',
              WebkitMaskImage:
                'radial-gradient(circle at center, black 25%, transparent 78%)',
            }}
          />

          {/* Vertical cyan scanning beam */}
          <div
            aria-hidden="true"
            className="scan-beam pointer-events-none absolute inset-x-0 top-0 h-28 bg-gradient-to-b from-transparent via-cyan-400/15 to-transparent"
          />

          <div className="relative z-10 flex flex-col items-center px-2">
            {/* Concentric rotating scanner emblem */}
            <div className="relative w-20 h-20 sm:w-28 sm:h-28 mb-3 sm:mb-5 flex items-center justify-center">
              <svg
                aria-hidden="true"
                viewBox="0 0 120 120"
                className="reticle-spin absolute inset-0 w-full h-full"
                fill="none"
              >
                <circle
                  cx="60"
                  cy="60"
                  r="52"
                  stroke="rgba(56, 189, 248, 0.35)"
                  strokeWidth="1.5"
                  strokeDasharray="16 10"
                />
                <circle
                  cx="60"
                  cy="60"
                  r="41"
                  stroke="rgba(192, 132, 252, 0.35)"
                  strokeWidth="1.5"
                  strokeDasharray="6 12"
                />
                <circle cx="60" cy="8" r="3" fill="#22d3ee" />
                <circle cx="112" cy="60" r="3" fill="#f472b6" />
                <circle cx="60" cy="112" r="3" fill="#34d399" />
                <circle cx="8" cy="60" r="3" fill="#fbbf24" />
              </svg>
              <div className="w-12 h-12 sm:w-16 sm:h-16 rounded-2xl bg-cyan-400/10 border border-cyan-300/30 backdrop-blur-md flex items-center justify-center shadow-[0_0_40px_rgba(34,211,238,0.2)]">
                <Camera className="w-5 h-5 sm:w-7 sm:h-7 text-cyan-200" aria-hidden="true" />
              </div>
            </div>

            <h1
              className="text-lg sm:text-3xl font-semibold tracking-tight text-white max-w-md"
              style={{ fontFamily: 'var(--font-display)', textWrap: 'balance' }}
            >
              <ScrambleText
                text="Real-time holistic camera tracking"
                active={isIdle}
              />
            </h1>
            <p
              className="mt-1.5 sm:mt-2 text-xs sm:text-[15px] text-slate-300 max-w-md leading-relaxed"
              style={{ textWrap: 'balance' }}
            >
              Track both hands, 468 face landmarks, eyes, lips, and your full body pose on-device.
            </p>
            <p className="mt-2.5 sm:mt-3 text-[11px] sm:text-xs text-cyan-200/75">
              Tap Start Camera below to begin.
            </p>
          </div>
        </div>
      )}

      {/* Loading State — Camera Request / MediaPipe Model Download Progress */}
      {isLoading && (
        <div
          className="absolute inset-0 z-10 flex flex-col items-center justify-center px-6 text-center bg-[#060913]/80 backdrop-blur-md"
          role="status"
          aria-live="polite"
        >
          <div className="w-14 h-14 rounded-2xl bg-cyan-500/12 border border-cyan-300/30 flex items-center justify-center mb-4 shadow-[0_0_32px_rgba(34,211,238,0.22)]">
            <Loader2
              className="w-7 h-7 text-cyan-300 animate-spin"
              aria-hidden="true"
            />
          </div>

          <p
            className="text-lg sm:text-xl font-semibold text-white"
            style={{ fontFamily: 'var(--font-display)' }}
          >
            {phase === 'requesting-camera'
              ? 'Requesting camera access'
              : 'Loading on-device tracker'}
          </p>
          <p className="mt-1.5 text-sm text-slate-300 max-w-sm">
            {phase === 'requesting-camera'
              ? 'Approve the camera permission prompt in your browser.'
              : progress.stage}
          </p>

          {phase === 'loading-model' && (
            <div className="w-full max-w-xs mt-5">
              <div className="h-2 w-full rounded-full bg-white/[0.08] overflow-hidden">
                <div
                  className="h-full rounded-full bg-gradient-to-r from-cyan-400 via-teal-300 to-violet-400 transition-all duration-300"
                  style={{ width: `${Math.max(4, Math.min(100, progress.percent))}%` }}
                />
              </div>
              <p className="mt-2 text-xs font-mono tabular-nums text-slate-400">
                {progress.percent}%
              </p>
            </div>
          )}
        </div>
      )}

      {/* Error State — Clear Diagnosis & Retry */}
      {isError && error && (
        <div
          className="absolute inset-0 z-10 flex flex-col items-center justify-center px-6 text-center bg-[#060913]/92 backdrop-blur-md"
          role="alert"
        >
          <div className="w-14 h-14 sm:w-16 sm:h-16 rounded-2xl bg-rose-500/12 border border-rose-400/25 flex items-center justify-center mb-4">
            {errorIcon}
          </div>
          <h2
            className="text-lg sm:text-2xl font-semibold text-white"
            style={{ fontFamily: 'var(--font-display)' }}
          >
            {error.title}
          </h2>
          <p
            className="mt-1.5 text-xs sm:text-sm text-slate-300 max-w-md leading-relaxed"
            style={{ textWrap: 'balance' }}
          >
            {error.message}
          </p>
          <p
            className="mt-1.5 text-[11px] sm:text-xs text-slate-400 max-w-md leading-relaxed"
            style={{ textWrap: 'balance' }}
          >
            {error.hint}
          </p>

          <button
            type="button"
            onClick={onStartCamera}
            className="mt-5 inline-flex items-center justify-center gap-2 min-h-[44px] px-6 py-2.5 rounded-xl text-sm font-semibold text-white bg-white/[0.1] hover:bg-white/[0.16] border border-white/[0.16] transition-all cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400/70 active:scale-[0.98]"
          >
            <RotateCcw className="w-4 h-4" aria-hidden="true" />
            <span>Retry</span>
          </button>
        </div>
      )}

      {/* Screenshot Flash Feedback */}
      {flashKey > 0 && (
        <div
          key={flashKey}
          aria-hidden="true"
          className="shutter-flash pointer-events-none absolute inset-0 bg-white"
        />
      )}
    </div>
  );
}
