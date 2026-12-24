import { AlertTriangle, Camera, Info, X } from 'lucide-react';
import type { ToastItem } from '../types/tracking';
import { CheckmarkDraw } from './MicroInteractions';

interface ToastStackProps {
  toasts: ToastItem[];
  onDismiss: (id: string) => void;
}

const TONE_STYLES: Record<
  ToastItem['tone'],
  { border: string; iconWrap: string; text: string }
> = {
  ready: {
    border: 'border-teal-300/35 bg-[#0a1322]/90',
    iconWrap: 'bg-teal-400/15 text-teal-300 border-teal-300/30',
    text: 'text-teal-50',
  },
  success: {
    border: 'border-cyan-300/35 bg-[#0a1322]/90',
    iconWrap: 'bg-cyan-400/15 text-cyan-300 border-cyan-300/30',
    text: 'text-cyan-50',
  },
  info: {
    border: 'border-white/15 bg-[#0d1323]/90',
    iconWrap: 'bg-white/[0.08] text-cyan-200 border-white/15',
    text: 'text-slate-100',
  },
  error: {
    border: 'border-rose-400/35 bg-[#190c14]/92',
    iconWrap: 'bg-rose-500/18 text-rose-300 border-rose-400/30',
    text: 'text-rose-100',
  },
};

export function ToastStack({ toasts, onDismiss }: ToastStackProps) {
  if (toasts.length === 0) return null;

  return (
    <aside
      aria-label="Notifications"
      aria-live="polite"
      className="pointer-events-none fixed top-[4.25rem] left-3 right-3 sm:left-auto sm:right-6 sm:w-80 z-40 flex flex-col gap-2"
    >
      {toasts.map((toast) => {
        const style = TONE_STYLES[toast.tone];
        return (
          <div
            key={toast.id}
            role={toast.tone === 'error' ? 'alert' : 'status'}
            className={`toast-enter pointer-events-auto flex items-center gap-2.5 rounded-2xl border px-3.5 py-2.5 backdrop-blur-md shadow-[0_14px_34px_-12px_rgba(0,0,0,0.8)] ${style.border}`}
          >
            <span
              className={`w-7 h-7 rounded-xl border flex items-center justify-center shrink-0 ${style.iconWrap}`}
              aria-hidden="true"
            >
              {toast.withCheckmark ? (
                <CheckmarkDraw className="w-4 h-4" />
              ) : toast.tone === 'error' ? (
                <AlertTriangle className="w-3.5 h-3.5" />
              ) : toast.tone === 'ready' ? (
                <Camera className="w-3.5 h-3.5" />
              ) : (
                <Info className="w-3.5 h-3.5" />
              )}
            </span>

            <div className="min-w-0 flex-1">
              <p className={`text-xs font-semibold leading-tight truncate ${style.text}`}>
                {toast.title}
              </p>
              {toast.detail && (
                <p className="text-[11px] text-slate-400 leading-snug truncate mt-0.5">
                  {toast.detail}
                </p>
              )}
            </div>

            <button
              type="button"
              onClick={() => onDismiss(toast.id)}
              aria-label={`Dismiss notification: ${toast.title}`}
              className="w-7 h-7 rounded-lg flex items-center justify-center text-slate-400 hover:text-white hover:bg-white/[0.08] transition-colors shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400/70"
            >
              <X className="w-3.5 h-3.5" aria-hidden="true" />
            </button>
          </div>
        );
      })}
    </aside>
  );
}
