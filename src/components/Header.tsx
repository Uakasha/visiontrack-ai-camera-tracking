import { Download } from 'lucide-react';
import { useState } from 'react';
import { usePWAInstall } from '../hooks/usePWAInstall';
import type { AppRoute } from '../utils/router';
import { InstallGuideModal } from './InstallGuideModal';
import { RouteNav } from './RouteNav';

interface HeaderProps {
  route: AppRoute;
  onNavigate: (next: AppRoute) => void;
}

export function Header({ route, onNavigate }: HeaderProps) {
  const { canPromptInstall, isInstalled, isIOS, install } = usePWAInstall();
  const [guideOpen, setGuideOpen] = useState(false);

  const handleInstallClick = async () => {
    if (canPromptInstall) {
      const outcome = await install();
      if (outcome === 'unavailable') {
        setGuideOpen(true);
      }
      return;
    }
    setGuideOpen(true);
  };

  return (
    <>
      <header className="relative z-20 shrink-0 w-full max-w-6xl mx-auto safe-px safe-pt pb-2 flex items-center justify-between gap-3 sm:gap-6">
        <a
          href="/"
          onClick={(e) => {
            if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0) {
              return;
            }
            e.preventDefault();
            onNavigate('camera');
          }}
          className="flex items-center gap-2.5 min-w-0 shrink-0 group focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400/70 rounded-xl"
          aria-label="VisionTrack AI Home"
        >
          <img
            src="/icon.svg"
            alt=""
            width={32}
            height={32}
            className="w-8 h-8 sm:w-9 sm:h-9 rounded-xl shadow-[0_0_24px_rgba(34,211,238,0.25)] transition-transform duration-200 group-hover:scale-[1.04]"
          />
          <span
            className="text-base sm:text-xl font-semibold tracking-tight text-white whitespace-nowrap truncate"
            style={{ fontFamily: 'var(--font-display)' }}
          >
            VisionTrack AI
          </span>
        </a>

        <RouteNav route={route} onNavigate={onNavigate} variant="header" />

        {!isInstalled ? (
          <button
            type="button"
            onClick={handleInstallClick}
            className="inline-flex items-center justify-center gap-1.5 min-h-[38px] sm:min-h-[40px] px-3 sm:px-3.5 py-1.5 rounded-xl text-xs sm:text-sm font-medium text-cyan-100 bg-white/[0.06] hover:bg-white/[0.11] border border-white/[0.12] hover:border-cyan-300/40 backdrop-blur-md transition-all duration-200 whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400/70 active:scale-[0.98]"
          >
            <Download className="w-3.5 h-3.5 sm:w-4 sm:h-4 text-cyan-300" aria-hidden="true" />
            <span>Install</span>
          </button>
        ) : (
          <span className="hidden sm:block w-[84px] shrink-0" aria-hidden="true" />
        )}
      </header>

      <InstallGuideModal
        open={guideOpen}
        isIOS={isIOS}
        onClose={() => setGuideOpen(false)}
      />
    </>
  );
}
