import { Activity, Hand, Loader2, PersonStanding, ScanFace } from 'lucide-react';
import type { PreloadSnapshot } from '../services/holisticEngine';
import type { EnginePhase, TrackingStatus } from '../types/tracking';
import { CheckmarkDraw, NumberOdometer } from './MicroInteractions';

interface StatusStripProps {
  status: TrackingStatus;
  phase: EnginePhase;
  preload?: PreloadSnapshot;
}

export function StatusStrip({ status, phase, preload }: StatusStripProps) {
  const isRunning = phase === 'running';
  const handsActive = isRunning && status.handsCount > 0;
  const faceActive = isRunning && status.faceDetected;
  const bodyActive = isRunning && status.bodyDetected;
  const showPreload =
    preload !== undefined &&
    (preload.state === 'loading' || (!isRunning && preload.state === 'ready'));

  return (
    <div
      className="flex flex-wrap items-center justify-center sm:justify-between gap-1.5 sm:gap-2"
      aria-label="Live tracking status"
    >
      {/* FPS & Landmark Count Odometer + non-blocking tracker preload state */}
      <div className="flex items-center gap-1.5 sm:gap-2 flex-wrap justify-center">
        <div
          data-testid="status-fps"
          className="inline-flex items-center gap-1.5 min-h-[34px] px-2.5 sm:px-3.5 py-1 rounded-xl bg-white/[0.04] border border-white/[0.08] text-[11px] sm:text-xs font-medium text-slate-300 whitespace-nowrap"
        >
          <Activity
            className={`w-3.5 h-3.5 ${
              isRunning ? 'text-cyan-300' : 'text-slate-500'
            }`}
            aria-hidden="true"
          />
          <NumberOdometer
            value={status.fps}
            active={isRunning && status.fps > 0}
            fallback="--"
            className="font-mono text-white font-semibold"
          />
          <span className="text-slate-400">FPS</span>

          <span className="text-slate-600" aria-hidden="true">
            ·
          </span>
          <span
            data-testid="status-landmarks"
            className="inline-flex items-center gap-1 text-slate-300"
          >
            <NumberOdometer
              value={status.landmarksCount}
              active={isRunning}
              fallback="0"
              className="font-mono text-cyan-200 font-semibold"
            />
            <span className="text-slate-400">pts</span>
          </span>

          {isRunning && status.delegate && (
            <>
              <span className="text-slate-600" aria-hidden="true">
                ·
              </span>
              <span className="text-slate-400 font-mono text-[11px]">
                {status.delegate}
              </span>
            </>
          )}
        </div>

        {showPreload && (
          <span
            data-testid="status-preload"
            className="inline-flex items-center gap-1.5 text-[11px] text-slate-400 whitespace-nowrap px-1"
          >
            {preload.state === 'loading' ? (
              <>
                <Loader2 className="w-3 h-3 text-cyan-300 animate-spin" aria-hidden="true" />
                <span className="tabular-nums">
                  Loading tracker {preload.progress.percent > 0 ? `${preload.progress.percent}%` : '…'}
                </span>
              </>
            ) : (
              <span className="inline-flex items-center gap-1 text-teal-300/90">
                <CheckmarkDraw className="w-3.5 h-3.5 text-teal-300" />
                <span>Tracker ready{preload.fromCache ? ' · cached' : ''}</span>
              </span>
            )}
          </span>
        )}
      </div>

      {/* Detection Status Chips (light up when detected) */}
      <div className="flex items-center gap-1.5 sm:gap-2">
        <div
          data-testid="status-hands"
          data-active={handsActive}
          className={`inline-flex items-center gap-1.5 min-h-[34px] px-2.5 sm:px-3.5 py-1 rounded-xl border text-[11px] sm:text-xs font-medium transition-all duration-200 whitespace-nowrap ${
            handsActive
              ? 'bg-emerald-400/14 border-emerald-300/45 text-emerald-100 shadow-[0_0_20px_rgba(52,211,153,0.22)]'
              : 'bg-white/[0.03] border-white/[0.08] text-slate-400'
          }`}
        >
          <Hand
            className={`w-3.5 h-3.5 ${
              handsActive ? 'text-emerald-300' : 'text-slate-500'
            }`}
            aria-hidden="true"
          />
          <span>Hands</span>
          <span
            className={`inline-flex items-baseline font-mono font-semibold ${
              handsActive ? 'text-emerald-200' : 'text-slate-500'
            }`}
          >
            <NumberOdometer value={isRunning ? status.handsCount : 0} active />
            <span>/2</span>
          </span>
          {handsActive && (
            <>
              <span className="text-emerald-300/40" aria-hidden="true">
                ·
              </span>
              <span
                data-testid="status-fingers"
                className="inline-flex items-baseline gap-0.5 font-mono text-emerald-200"
                title="Extended fingers detected"
              >
                <NumberOdometer value={status.fingersCount} active />
                <span className="text-[10px] text-emerald-300/80">f</span>
              </span>
            </>
          )}
        </div>

        <div
          data-testid="status-face"
          data-active={faceActive}
          className={`inline-flex items-center gap-1.5 min-h-[34px] px-2.5 sm:px-3.5 py-1 rounded-xl border text-[11px] sm:text-xs font-medium transition-all duration-200 whitespace-nowrap ${
            faceActive
              ? 'bg-cyan-400/14 border-cyan-300/45 text-cyan-100 shadow-[0_0_20px_rgba(34,211,238,0.22)]'
              : 'bg-white/[0.03] border-white/[0.08] text-slate-400'
          }`}
        >
          <ScanFace
            className={`w-3.5 h-3.5 ${
              faceActive ? 'text-cyan-300' : 'text-slate-500'
            }`}
            aria-hidden="true"
          />
          <span>Face</span>
        </div>

        <div
          data-testid="status-body"
          data-active={bodyActive}
          className={`inline-flex items-center gap-1.5 min-h-[34px] px-2.5 sm:px-3.5 py-1 rounded-xl border text-[11px] sm:text-xs font-medium transition-all duration-200 whitespace-nowrap ${
            bodyActive
              ? 'bg-violet-400/16 border-violet-300/45 text-violet-100 shadow-[0_0_20px_rgba(167,139,250,0.22)]'
              : 'bg-white/[0.03] border-white/[0.08] text-slate-400'
          }`}
        >
          <PersonStanding
            className={`w-3.5 h-3.5 ${
              bodyActive ? 'text-violet-300' : 'text-slate-500'
            }`}
            aria-hidden="true"
          />
          <span>Body</span>
        </div>
      </div>
    </div>
  );
}
