import {
  Camera,
  CameraOff,
  Maximize2,
  Minimize2,
  RefreshCw,
  Square,
} from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import type { PreloadSnapshot } from '../services/holisticEngine';
import type { CameraFacing, EnginePhase } from '../types/tracking';
import { CheckmarkDraw, useMagneticButton } from './MicroInteractions';

interface ControlBarProps {
  phase: EnginePhase;
  facing: CameraFacing;
  preload?: PreloadSnapshot;
  canSwitchCamera: boolean;
  isFullscreen: boolean;
  fullscreenSupported: boolean;
  onStart: () => void;
  onStop: () => void;
  onSwitchCamera: () => void;
  onScreenshot: () => void;
  onToggleFullscreen: () => void;
}

export function ControlBar({
  phase,
  facing,
  preload,
  canSwitchCamera,
  isFullscreen,
  fullscreenSupported,
  onStart,
  onStop,
  onSwitchCamera,
  onScreenshot,
  onToggleFullscreen,
}: ControlBarProps) {
  const isRunning = phase === 'running';
  const isBusy = phase === 'loading-model' || phase === 'requesting-camera';
  const canCapture = isRunning;

  // Non-blocking button-to-progress feedback on Start Camera
  const preloadState = preload?.state ?? 'idle';
  const preloadPercent = preload?.progress.percent ?? 0;
  const isPreloading = !isRunning && !isBusy && preloadState === 'loading';
  const prevPreloadRef = useRef(preloadState);
  const [showReadyFlash, setShowReadyFlash] = useState(false);

  useEffect(() => {
    const prev = prevPreloadRef.current;
    prevPreloadRef.current = preloadState;
    if (prev !== 'ready' && preloadState === 'ready') {
      setShowReadyFlash(true);
      const timer = window.setTimeout(() => setShowReadyFlash(false), 2200);
      return () => window.clearTimeout(timer);
    }
    return undefined;
  }, [preloadState]);

  const startMagnetic = useMagneticButton<HTMLButtonElement>(
    !isRunning && !isBusy,
    4
  );
  const snapshotMagnetic = useMagneticButton<HTMLButtonElement>(canCapture, 3.5);

  return (
    <div className="flex flex-wrap items-center justify-center sm:justify-between gap-2 sm:gap-3">
      {/* Primary Start / Stop Camera Button */}
      {isRunning || isBusy ? (
        <button
          type="button"
          onClick={onStop}
          className="inline-flex items-center justify-center gap-2 min-h-[44px] sm:min-h-[46px] px-5 sm:px-6 py-2.5 rounded-2xl text-sm font-semibold text-white bg-rose-500/90 hover:bg-rose-500 shadow-[0_0_28px_rgba(244,63,94,0.28)] transition-[background-color,box-shadow,transform] duration-150 whitespace-nowrap cursor-pointer w-full sm:w-auto focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-rose-300 active:scale-[0.98]"
        >
          {isRunning ? (
            <Square className="w-4 h-4 fill-current" aria-hidden="true" />
          ) : (
            <CameraOff className="w-4 h-4" aria-hidden="true" />
          )}
          <span>Stop Camera</span>
        </button>
      ) : (
        <button
          ref={startMagnetic.ref}
          {...startMagnetic.magneticProps}
          type="button"
          onClick={onStart}
          aria-label="Start Camera"
          className={`relative overflow-hidden inline-flex items-center justify-center gap-2 min-h-[44px] sm:min-h-[46px] px-5 sm:px-6 py-2.5 rounded-2xl text-sm font-semibold text-slate-950 transition-[filter,box-shadow,transform] duration-150 whitespace-nowrap cursor-pointer w-full sm:w-auto focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-200 active:scale-[0.98] ${
            showReadyFlash
              ? 'bg-gradient-to-r from-emerald-300 via-teal-300 to-cyan-300 shadow-[0_0_32px_rgba(52,211,153,0.34)]'
              : 'bg-gradient-to-r from-cyan-300 via-teal-300 to-sky-300 hover:brightness-110 shadow-[0_0_28px_rgba(34,211,238,0.28)]'
          }`}
        >
          {/* Non-blocking preload progress fill (compositor transform only) */}
          {isPreloading && (
            <span
              aria-hidden="true"
              className="pointer-events-none absolute inset-x-0 bottom-0 h-[3px] bg-slate-950/20"
            >
              <span
                className="block h-full w-full bg-slate-950/65 origin-left transition-transform duration-200"
                style={{
                  transform: `scaleX(${Math.max(0.06, Math.min(1, preloadPercent / 100))})`,
                }}
              />
            </span>
          )}

          {showReadyFlash ? (
            <CheckmarkDraw className="w-4 h-4 text-slate-950 shrink-0" />
          ) : (
            <Camera className="w-4 h-4 shrink-0" aria-hidden="true" />
          )}

          <span>
            {showReadyFlash ? 'Tracker Ready · Start' : 'Start Camera'}
          </span>

          {isPreloading && preloadPercent > 0 && (
            <span className="font-mono text-xs font-semibold tabular-nums text-slate-900/75">
              · {preloadPercent}%
            </span>
          )}
        </button>
      )}

      {/* Secondary Camera Utility Controls */}
      <div className="flex items-center justify-center gap-2 w-full sm:w-auto">
        {canSwitchCamera && (
          <button
            type="button"
            onClick={onSwitchCamera}
            disabled={isBusy}
            aria-label={`Switch to ${facing === 'user' ? 'back' : 'front'} camera`}
            className="inline-flex items-center justify-center gap-1.5 flex-1 sm:flex-initial min-h-[42px] sm:min-h-[46px] px-3 sm:px-4 py-2 rounded-2xl text-xs sm:text-sm font-medium text-slate-100 bg-white/[0.06] hover:bg-white/[0.11] disabled:opacity-40 disabled:cursor-not-allowed border border-white/[0.1] transition-[background-color,border-color,opacity,transform] duration-150 whitespace-nowrap cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400/70 active:scale-[0.98]"
          >
            <RefreshCw className="w-4 h-4 text-cyan-300 shrink-0" aria-hidden="true" />
            <span>{facing === 'user' ? 'Back Cam' : 'Front Cam'}</span>
          </button>
        )}

        <button
          ref={snapshotMagnetic.ref}
          {...snapshotMagnetic.magneticProps}
          type="button"
          onClick={onScreenshot}
          disabled={!canCapture}
          aria-label="Save screenshot PNG with tracking overlay"
          className="inline-flex items-center justify-center gap-1.5 flex-1 sm:flex-initial min-h-[42px] sm:min-h-[46px] px-3 sm:px-4 py-2 rounded-2xl text-xs sm:text-sm font-medium text-slate-100 bg-white/[0.06] hover:bg-white/[0.11] disabled:opacity-40 disabled:cursor-not-allowed border border-white/[0.1] transition-[background-color,border-color,opacity,transform] duration-150 whitespace-nowrap cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400/70 active:scale-[0.98]"
        >
          <Camera className="w-4 h-4 text-pink-300 shrink-0" aria-hidden="true" />
          <span>Snapshot</span>
        </button>

        {fullscreenSupported && (
          <button
            type="button"
            onClick={onToggleFullscreen}
            aria-label={isFullscreen ? 'Exit fullscreen' : 'Enter fullscreen'}
            className="inline-flex items-center justify-center min-h-[42px] min-w-[42px] sm:min-h-[46px] sm:min-w-[46px] px-2.5 sm:px-3 py-2 rounded-2xl text-slate-200 bg-white/[0.06] hover:bg-white/[0.11] border border-white/[0.1] transition-[background-color,border-color,transform] duration-150 shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400/70 active:scale-[0.98]"
          >
            {isFullscreen ? (
              <Minimize2 className="w-4 h-4" aria-hidden="true" />
            ) : (
              <Maximize2 className="w-4 h-4" aria-hidden="true" />
            )}
          </button>
        )}
      </div>
    </div>
  );
}
