import { Download } from 'lucide-react';
import { useState } from 'react';
import { usePWAInstall } from '../hooks/usePWAInstall';
import { InstallGuideModal } from './InstallGuideModal';

export function Header() {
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
      <header className="relative z-20 w-full max-w-6xl mx-auto safe-px safe-pt pb-3 flex items-center justify-between gap-4">
        <a
          href="./"
          className="flex items-center gap-3 min-w-0 shrink-0 group focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400/70 rounded-xl"
          aria-label="VisionTrack AI Home"
        >
          <img
            src="./icon.svg"
            alt=""
            width={36}
            height={36}
            className="w-9 h-9 rounded-xl shadow-[0_0_24px_rgba(34,211,238,0.25)] transition-transform duration-200 group-hover:scale-[1.04]"
          />
          <span
            className="text-lg sm:text-xl font-semibold tracking-tight text-white whitespace-nowrap truncate"
            style={{ fontFamily: 'var(--font-display)' }}
          >
            VisionTrack AI
          </span>
        </a>

        {!isInstalled && (
          <button
            type="button"
            onClick={handleInstallClick}
            className="inline-flex items-center justify-center gap-2 min-h-[42px] px-4 py-2 rounded-xl text-sm font-medium text-cyan-100 bg-white/[0.06] hover:bg-white/[0.11] border border-white/[0.12] hover:border-cyan-300/40 backdrop-blur-md transition-all duration-200 whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400/70 active:scale-[0.98]"
          >
            <Download className="w-4 h-4 text-cyan-300" aria-hidden="true" />
            <span>Install</span>
          </button>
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
