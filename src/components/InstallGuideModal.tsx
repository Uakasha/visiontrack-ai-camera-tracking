import { MonitorSmartphone, Share, PlusSquare, X } from 'lucide-react';
import { useEffect } from 'react';

interface InstallGuideModalProps {
  open: boolean;
  isIOS: boolean;
  onClose: () => void;
}

export function InstallGuideModal({
  open,
  isIOS,
  onClose,
}: InstallGuideModalProps) {
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/70 backdrop-blur-md"
      role="dialog"
      aria-modal="true"
      aria-labelledby="install-guide-title"
      onClick={onClose}
    >
      <div
        className="glass-panel w-full max-w-md rounded-3xl p-6 text-slate-100 relative"
        onClick={(e) => e.stopPropagation()}
      >
        <button
          type="button"
          onClick={onClose}
          aria-label="Close install instructions"
          className="absolute top-4 right-4 w-10 h-10 rounded-xl flex items-center justify-center text-slate-400 hover:text-white hover:bg-white/[0.08] transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400/70"
        >
          <X className="w-5 h-5" />
        </button>

        <div className="flex items-center gap-3 mb-4 pr-10">
          <img
            src="./icon.svg"
            alt="VisionTrack AI icon"
            width={44}
            height={44}
            className="w-11 h-11 rounded-2xl shrink-0"
          />
          <div>
            <h2
              id="install-guide-title"
              className="text-lg font-semibold text-white leading-tight"
              style={{ fontFamily: 'var(--font-display)' }}
            >
              Install VisionTrack AI
            </h2>
            <p className="text-xs text-slate-400 mt-0.5">
              Launch fullscreen from your home screen
            </p>
          </div>
        </div>

        {isIOS ? (
          <ol className="space-y-3 text-sm text-slate-200 leading-relaxed mt-5">
            <li className="flex items-start gap-3">
              <span className="w-7 h-7 rounded-lg bg-cyan-500/15 border border-cyan-400/25 text-cyan-300 flex items-center justify-center shrink-0 mt-0.5">
                <Share className="w-4 h-4" aria-hidden="true" />
              </span>
              <span>
                Tap the <strong className="text-white font-semibold">Share</strong> button in Safari&rsquo;s toolbar.
              </span>
            </li>
            <li className="flex items-start gap-3">
              <span className="w-7 h-7 rounded-lg bg-cyan-500/15 border border-cyan-400/25 text-cyan-300 flex items-center justify-center shrink-0 mt-0.5">
                <PlusSquare className="w-4 h-4" aria-hidden="true" />
              </span>
              <span>
                Scroll down and select{' '}
                <strong className="text-white font-semibold">Add to Home Screen</strong>.
              </span>
            </li>
          </ol>
        ) : (
          <div className="space-y-3 text-sm text-slate-300 leading-relaxed mt-5">
            <div className="flex items-start gap-3">
              <span className="w-8 h-8 rounded-lg bg-cyan-500/15 border border-cyan-400/25 text-cyan-300 flex items-center justify-center shrink-0 mt-0.5">
                <MonitorSmartphone className="w-4 h-4" aria-hidden="true" />
              </span>
              <p>
                Open this page in Chrome, Edge, or Safari and choose{' '}
                <strong className="text-white font-semibold">Install app</strong> or{' '}
                <strong className="text-white font-semibold">Add to Home Screen</strong>{' '}
                from the browser menu or address bar.
              </p>
            </div>
            <p className="text-xs text-slate-400 pl-11">
              On iPhone or iPad, tap Share in Safari and select Add to Home Screen.
            </p>
          </div>
        )}

        <button
          type="button"
          onClick={onClose}
          className="mt-6 w-full min-h-[44px] rounded-xl bg-white/[0.08] hover:bg-white/[0.13] border border-white/[0.1] text-sm font-medium text-white transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400/70"
        >
          Done
        </button>
      </div>
    </div>
  );
}
