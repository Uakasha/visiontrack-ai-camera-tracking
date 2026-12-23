import {
  Camera,
  CameraOff,
  Maximize2,
  Minimize2,
  RefreshCw,
  Square,
} from 'lucide-react';
import type { CameraFacing, EnginePhase } from '../types/tracking';

interface ControlBarProps {
  phase: EnginePhase;
  facing: CameraFacing;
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

  return (
    <div className="flex flex-wrap items-center justify-center sm:justify-between gap-3">
      {/* Primary Start / Stop Camera Button */}
      {isRunning || isBusy ? (
        <button
          type="button"
          onClick={onStop}
          className="inline-flex items-center justify-center gap-2.5 min-h-[48px] px-6 py-3 rounded-2xl text-sm font-semibold text-white bg-rose-500/90 hover:bg-rose-500 shadow-[0_0_28px_rgba(244,63,94,0.28)] transition-all duration-200 whitespace-nowrap cursor-pointer w-full sm:w-auto focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-rose-300 active:scale-[0.98]"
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
          type="button"
          onClick={onStart}
          className="inline-flex items-center justify-center gap-2.5 min-h-[48px] px-6 py-3 rounded-2xl text-sm font-semibold text-slate-950 bg-gradient-to-r from-cyan-300 via-teal-300 to-sky-300 hover:brightness-110 shadow-[0_0_28px_rgba(34,211,238,0.28)] transition-all duration-200 whitespace-nowrap cursor-pointer w-full sm:w-auto focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-200 active:scale-[0.98]"
        >
          <Camera className="w-4 h-4" aria-hidden="true" />
          <span>Start Camera</span>
        </button>
      )}

      {/* Secondary Camera Utility Controls */}
      <div className="flex items-center justify-center gap-2.5 w-full sm:w-auto">
        {canSwitchCamera && (
          <button
            type="button"
            onClick={onSwitchCamera}
            disabled={isBusy}
            aria-label={`Switch to ${facing === 'user' ? 'back' : 'front'} camera`}
            className="inline-flex items-center justify-center gap-2 flex-1 sm:flex-initial min-h-[46px] px-4 py-2.5 rounded-2xl text-sm font-medium text-slate-100 bg-white/[0.06] hover:bg-white/[0.11] disabled:opacity-40 disabled:cursor-not-allowed border border-white/[0.1] transition-all duration-200 whitespace-nowrap cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400/70 active:scale-[0.98]"
          >
            <RefreshCw className="w-4 h-4 text-cyan-300" aria-hidden="true" />
            <span>{facing === 'user' ? 'Back Cam' : 'Front Cam'}</span>
          </button>
        )}

        <button
          type="button"
          onClick={onScreenshot}
          disabled={!canCapture}
          aria-label="Save screenshot PNG with tracking overlay"
          className="inline-flex items-center justify-center gap-2 flex-1 sm:flex-initial min-h-[46px] px-4 py-2.5 rounded-2xl text-sm font-medium text-slate-100 bg-white/[0.06] hover:bg-white/[0.11] disabled:opacity-40 disabled:cursor-not-allowed border border-white/[0.1] transition-all duration-200 whitespace-nowrap cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400/70 active:scale-[0.98]"
        >
          <Camera className="w-4 h-4 text-pink-300" aria-hidden="true" />
          <span>Snapshot</span>
        </button>

        {fullscreenSupported && (
          <button
            type="button"
            onClick={onToggleFullscreen}
            aria-label={isFullscreen ? 'Exit fullscreen' : 'Enter fullscreen'}
            className="inline-flex items-center justify-center min-h-[46px] min-w-[46px] px-3 py-2.5 rounded-2xl text-slate-200 bg-white/[0.06] hover:bg-white/[0.11] border border-white/[0.1] transition-all duration-200 shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400/70 active:scale-[0.98]"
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
