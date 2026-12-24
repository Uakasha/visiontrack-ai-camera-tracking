import { ArrowLeft, Camera, Lock, ShieldCheck, SlidersHorizontal } from 'lucide-react';
import type { EnginePhase } from '../types/tracking';

interface HelpPageProps {
  phase: EnginePhase;
  onBackToCamera: () => void;
}

const HELP_ITEMS = [
  {
    icon: ShieldCheck,
    iconColor: 'text-teal-300',
    title: 'Fully on-device tracking',
    body: 'Runs MediaPipe Holistic directly in your browser (GPU with CPU fallback). No video or landmarks ever leave your device.',
  },
  {
    icon: SlidersHorizontal,
    iconColor: 'text-cyan-300',
    title: 'Controls & overlay layers',
    body: 'Switch front/back cameras, save PNG snapshots, and toggle Hands, Face, Eyes & Mouth, or Body in Settings without stopping tracking.',
  },
  {
    icon: Lock,
    iconColor: 'text-violet-300',
    title: 'Permission & troubleshooting',
    body: 'Allow camera access over HTTPS or localhost. If blocked, close other camera apps or update browser site permissions.',
  },
] as const;

export function HelpPage({ phase, onBackToCamera }: HelpPageProps) {
  const cameraLive = phase === 'running';

  return (
    <section
      aria-labelledby="help-heading"
      className="w-full max-w-3xl mx-auto flex-1 min-h-0 flex flex-col justify-center py-1.5"
    >
      <div className="glass-panel rounded-[22px] sm:rounded-[26px] p-3.5 sm:p-6 flex flex-col gap-3 sm:gap-4 max-h-full overflow-y-auto">
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <h1
              id="help-heading"
              className="text-lg sm:text-2xl font-semibold tracking-tight text-white"
              style={{ fontFamily: 'var(--font-display)' }}
            >
              How It Works
            </h1>
            <p className="text-xs sm:text-sm text-slate-400 mt-0.5">
              Live tracking, privacy, and camera tips.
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
            className="inline-flex items-center justify-center gap-1.5 min-h-[38px] px-3 rounded-xl text-xs sm:text-sm font-medium text-cyan-100 bg-white/[0.06] hover:bg-white/[0.11] border border-white/[0.1] transition-colors whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400/70"
          >
            <ArrowLeft className="w-3.5 h-3.5 text-cyan-300" aria-hidden="true" />
            <span>Camera</span>
          </a>
        </div>

        <div className="h-px bg-white/[0.06]" aria-hidden="true" />

        <div className="grid grid-cols-1 gap-1.5 sm:gap-2.5">
          {HELP_ITEMS.map(({ icon: Icon, iconColor, title, body }) => (
            <div
              key={title}
              className="flex items-start gap-2.5 sm:gap-3 py-1.5 sm:py-2 border-b border-white/[0.05] last:border-b-0 last:pb-0"
            >
              <span className="w-8 h-8 sm:w-9 sm:h-9 rounded-xl bg-white/[0.05] border border-white/[0.09] flex items-center justify-center shrink-0 mt-0.5">
                <Icon className={`w-4 h-4 ${iconColor}`} aria-hidden="true" />
              </span>
              <div className="min-w-0">
                <h2 className="text-[13px] sm:text-sm font-semibold text-white leading-snug">
                  {title}
                </h2>
                <p className="text-xs sm:text-[13px] text-slate-300 leading-relaxed mt-0.5">
                  {body}
                </p>
              </div>
            </div>
          ))}
        </div>

        <div className="h-px bg-white/[0.06]" aria-hidden="true" />

        <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] sm:text-xs text-slate-400">
          <span>
            Offline PWA ready · Front camera mirrors preview &amp; PNG snapshots.
          </span>
          <a
            href="/"
            onClick={(e) => {
              if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0) {
                return;
              }
              e.preventDefault();
              onBackToCamera();
            }}
            className="inline-flex items-center justify-center gap-2 min-h-[38px] px-4 rounded-xl text-xs sm:text-sm font-semibold text-slate-950 bg-gradient-to-r from-cyan-300 via-teal-300 to-sky-300 hover:brightness-110 transition-[filter,transform] active:scale-[0.98] whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-200"
          >
            <Camera className="w-3.5 h-3.5" aria-hidden="true" />
            <span>{cameraLive ? 'Return to live view' : 'Open camera'}</span>
          </a>
        </div>
      </div>
    </section>
  );
}
