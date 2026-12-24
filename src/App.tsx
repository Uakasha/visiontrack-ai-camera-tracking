import { Lock } from 'lucide-react';
import { useCallback, useEffect, useState } from 'react';
import { ControlBar } from './components/ControlBar';
import { Header } from './components/Header';
import { HelpPage } from './components/HelpPage';
import { OfflineBanner } from './components/OfflineBanner';
import { RouteNav } from './components/RouteNav';
import { SettingsPage } from './components/SettingsPage';
import { StatusStrip } from './components/StatusStrip';
import { ToastStack } from './components/ToastStack';
import { VideoStage } from './components/VideoStage';
import { useAppRoute } from './hooks/useAppRoute';
import { useCameraTracking } from './hooks/useCameraTracking';
import type { LayerVisibility } from './types/tracking';
import {
  DEFAULT_LAYERS,
  LAYERS_STORAGE_KEY,
  countEnabledLayers,
  loadPersistedLayers,
} from './utils/router';

export default function App() {
  const { route, navigate } = useAppRoute();

  const [layers, setLayers] = useState<LayerVisibility>(() => {
    if (typeof window === 'undefined') return { ...DEFAULT_LAYERS };
    try {
      return loadPersistedLayers(
        window.localStorage.getItem(LAYERS_STORAGE_KEY),
        DEFAULT_LAYERS
      );
    } catch {
      return { ...DEFAULT_LAYERS };
    }
  });

  useEffect(() => {
    try {
      window.localStorage.setItem(LAYERS_STORAGE_KEY, JSON.stringify(layers));
    } catch {
      // Ignore storage quota or private-mode errors
    }
  }, [layers]);

  const {
    videoRef,
    canvasRef,
    stageRef,
    phase,
    facing,
    isMirrored,
    error,
    progress,
    preload,
    status,
    canSwitchCamera,
    isFullscreen,
    fullscreenSupported,
    flashKey,
    toasts,
    dismissToast,
    startCamera,
    stopCamera,
    switchCamera,
    takeScreenshot,
    toggleFullscreen,
  } = useCameraTracking(layers);

  const handleToggleLayer = useCallback((key: keyof LayerVisibility) => {
    setLayers((prev) => ({
      ...prev,
      [key]: !prev[key],
    }));
  }, []);

  const handleResetLayers = useCallback(() => {
    setLayers({ ...DEFAULT_LAYERS });
  }, []);

  const isCameraRoute = route === 'camera';
  const enabledCount = countEnabledLayers(layers);

  return (
    <div className="relative h-[100dvh] w-full flex flex-col bg-[#05070e] text-slate-100 overflow-hidden">
      {/* Subtle Animated Aurora Backdrop */}
      <div
        aria-hidden="true"
        className="pointer-events-none fixed inset-0 overflow-hidden z-0"
      >
        <div
          className="aurora-blob-a absolute -top-[18%] -left-[10%] w-[62vw] h-[58vw] max-w-[820px] max-h-[760px] rounded-full blur-[120px]"
          style={{
            background:
              'radial-gradient(circle, rgba(6, 182, 212, 0.24) 0%, rgba(45, 212, 191, 0.08) 45%, transparent 72%)',
          }}
        />
        <div
          className="aurora-blob-b absolute -bottom-[20%] -right-[10%] w-[60vw] h-[56vw] max-w-[800px] max-h-[720px] rounded-full blur-[130px]"
          style={{
            background:
              'radial-gradient(circle, rgba(139, 92, 246, 0.22) 0%, rgba(236, 72, 153, 0.09) 48%, transparent 74%)',
          }}
        />
      </div>

      {/* Header (with desktop sliding-pill RouteNav) */}
      <Header route={route} onNavigate={navigate} />

      {/* Stacked Notifications */}
      <ToastStack toasts={toasts} onDismiss={dismissToast} />

      {/* Route Viewport */}
      <main className="relative z-10 flex-1 min-h-0 w-full max-w-6xl mx-auto safe-px flex flex-col py-1.5 sm:py-2 overflow-hidden">
        {/* Camera Route: kept mounted when hidden so switching to /settings or /help
            NEVER stops/restarts the live camera stream or MediaPipe tracker */}
        <div
          aria-hidden={!isCameraRoute}
          className={
            isCameraRoute
              ? 'flex-1 min-h-0 w-full flex flex-col gap-2 sm:gap-3'
              : 'fixed inset-0 opacity-0 invisible pointer-events-none -z-10 flex flex-col gap-2 sm:gap-3'
          }
        >
          <VideoStage
            stageRef={stageRef}
            videoRef={videoRef}
            canvasRef={canvasRef}
            phase={phase}
            isMirrored={isMirrored}
            error={error}
            progress={progress}
            flashKey={flashKey}
            onStartCamera={() => void startCamera()}
          />

          {/* Compact Camera Controls & Status Glass Dock */}
          <section
            aria-label="Camera controls and status"
            className="shrink-0 glass-panel rounded-[20px] sm:rounded-[24px] p-2.5 sm:p-3.5 flex flex-col gap-2 sm:gap-2.5"
          >
            <StatusStrip status={status} phase={phase} preload={preload} />

            <div className="h-px bg-white/[0.06]" aria-hidden="true" />

            <ControlBar
              phase={phase}
              facing={facing}
              preload={preload}
              canSwitchCamera={canSwitchCamera}
              isFullscreen={isFullscreen}
              fullscreenSupported={fullscreenSupported}
              onStart={() => void startCamera()}
              onStop={stopCamera}
              onSwitchCamera={() => void switchCamera()}
              onScreenshot={() => void takeScreenshot()}
              onToggleFullscreen={() => void toggleFullscreen()}
            />
          </section>
        </div>

        {/* Settings Route */}
        {route === 'settings' && (
          <SettingsPage
            layers={layers}
            phase={phase}
            onToggleLayer={handleToggleLayer}
            onResetLayers={handleResetLayers}
            onBackToCamera={() => navigate('camera')}
          />
        )}

        {/* Help / How It Works Route */}
        {route === 'help' && (
          <HelpPage
            phase={phase}
            onBackToCamera={() => navigate('camera')}
          />
        )}
      </main>

      {/* Subtle Single-Line Desktop Privacy Footer */}
      <footer className="hidden sm:flex relative z-10 shrink-0 w-full max-w-6xl mx-auto safe-px pb-2.5 pt-1 items-center justify-between gap-4 text-[11px] text-slate-400">
        <p className="inline-flex items-center gap-1.5">
          <Lock className="w-3 h-3 text-teal-400/80 shrink-0" aria-hidden="true" />
          <span>On-device browser processing — no video or data leaves your device.</span>
        </p>
        {isCameraRoute && (
          <a
            href="/settings"
            onClick={(e) => {
              if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0) {
                return;
              }
              e.preventDefault();
              navigate('settings');
            }}
            className="text-slate-400 hover:text-cyan-200 transition-colors whitespace-nowrap font-mono tabular-nums"
          >
            {enabledCount}/4 layers active · Settings
          </a>
        )}
      </footer>

      {/* Mobile Bottom Navigation Bar (sliding pill) */}
      <RouteNav route={route} onNavigate={navigate} variant="mobile-bar" />

      <OfflineBanner />
    </div>
  );
}
