import { ArrowLeft, Camera, RotateCcw } from 'lucide-react';
import type { EnginePhase, LayerVisibility } from '../types/tracking';
import { countEnabledLayers, DEFAULT_LAYERS } from '../utils/router';
import { LayerToggles } from './LayerToggles';

interface SettingsPageProps {
  layers: LayerVisibility;
  phase: EnginePhase;
  onToggleLayer: (key: keyof LayerVisibility) => void;
  onResetLayers: () => void;
  onBackToCamera: () => void;
}

export function SettingsPage({
  layers,
  phase,
  onToggleLayer,
  onResetLayers,
  onBackToCamera,
}: SettingsPageProps) {
  const enabledCount = countEnabledLayers(layers);
  const isDefault =
    layers.hands === DEFAULT_LAYERS.hands &&
    layers.face === DEFAULT_LAYERS.face &&
    layers.eyesMouth === DEFAULT_LAYERS.eyesMouth &&
    layers.body === DEFAULT_LAYERS.body;
  const cameraLive = phase === 'running';

  return (
    <section
      aria-labelledby="settings-heading"
      className="w-full max-w-3xl mx-auto flex-1 min-h-0 flex flex-col justify-center py-2"
    >
      <div className="glass-panel rounded-[22px] sm:rounded-[26px] p-4 sm:p-6 flex flex-col gap-4 sm:gap-5 max-h-full overflow-y-auto">
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <h1
              id="settings-heading"
              className="text-xl sm:text-2xl font-semibold tracking-tight text-white"
              style={{ fontFamily: 'var(--font-display)' }}
            >
              Tracking Settings
            </h1>
            <p className="text-xs sm:text-sm text-slate-400 mt-1">
              {cameraLive
                ? 'Camera stays live — changes apply instantly.'
                : 'Choose which tracking layers appear on the camera feed.'}
            </p>
          </div>

          <a
            href="/"
            onClick={(e) => {
              if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0) {
                return;
              }
              e.preventDefault();
              onBackToCamera();
            }}
            className="inline-flex items-center justify-center gap-1.5 min-h-[40px] px-3.5 rounded-xl text-xs sm:text-sm font-medium text-cyan-100 bg-white/[0.06] hover:bg-white/[0.11] border border-white/[0.1] transition-colors whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400/70"
          >
            <ArrowLeft className="w-4 h-4 text-cyan-300" aria-hidden="true" />
            <span>Camera</span>
          </a>
        </div>

        <div className="h-px bg-white/[0.06]" aria-hidden="true" />

        <div className="flex flex-col gap-2.5">
          <div className="flex items-center justify-between gap-2 text-xs text-slate-400">
            <span>Overlay layers</span>
            <span className="font-mono tabular-nums text-slate-300">
              {enabledCount}/4 active
            </span>
          </div>

          <LayerToggles
            layers={layers}
            onToggle={onToggleLayer}
            variant="detailed"
          />
        </div>

        <div className="h-px bg-white/[0.06]" aria-hidden="true" />

        <div className="flex flex-wrap items-center justify-between gap-2.5">
          <button
            type="button"
            onClick={onResetLayers}
            disabled={isDefault}
            className="inline-flex items-center justify-center gap-2 min-h-[42px] px-4 rounded-xl text-xs sm:text-sm font-medium text-slate-200 bg-white/[0.04] hover:bg-white/[0.09] disabled:opacity-40 disabled:cursor-not-allowed border border-white/[0.09] transition-colors cursor-pointer whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400/70"
          >
            <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
            <span>Reset defaults</span>
          </button>

          <a
            href="/"
            onClick={(e) => {
              if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0) {
                return;
              }
              e.preventDefault();
              onBackToCamera();
            }}
            className="inline-flex items-center justify-center gap-2 min-h-[42px] px-5 rounded-xl text-xs sm:text-sm font-semibold text-slate-950 bg-gradient-to-r from-cyan-300 via-teal-300 to-sky-300 hover:brightness-110 transition-[filter,transform] active:scale-[0.98] whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-200"
          >
            <Camera className="w-4 h-4" aria-hidden="true" />
            <span>{cameraLive ? 'Return to live view' : 'Open camera'}</span>
          </a>
        </div>
      </div>
    </section>
  );
}
