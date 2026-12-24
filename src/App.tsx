import { Lock } from 'lucide-react';
import { useCallback, useState } from 'react';
import { ControlBar } from './components/ControlBar';
import { Header } from './components/Header';
import { LayerToggles } from './components/LayerToggles';
import { OfflineBanner } from './components/OfflineBanner';
import { StatusStrip } from './components/StatusStrip';
import { ToastStack } from './components/ToastStack';
import { VideoStage } from './components/VideoStage';
import { useCameraTracking } from './hooks/useCameraTracking';
import type { LayerVisibility } from './types/tracking';

const INITIAL_LAYERS: LayerVisibility = {
  hands: true,
  face: true,
  eyesMouth: true,
  body: true,
};

export default function App() {
  const [layers, setLayers] = useState<LayerVisibility>(INITIAL_LAYERS);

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

  return (
    <div className="relative min-h-[100dvh] w-full flex flex-col bg-[#05070e] text-slate-100 overflow-x-clip">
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

      {/* Header */}
      <Header />

      {/* Stacked Notifications */}
      <ToastStack toasts={toasts} onDismiss={dismissToast} />

      {/* Main Camera Tracking Workspace */}
      <main className="relative z-10 flex-1 w-full max-w-6xl mx-auto safe-px flex flex-col justify-center gap-3 sm:gap-4 py-1.5 sm:py-2">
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

        {/* Controls & Status Glass Dock */}
        <section
          aria-label="Camera controls and tracking layers"
          className="glass-panel rounded-[22px] sm:rounded-[24px] p-3.5 sm:p-4 flex flex-col gap-3"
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

          <div className="h-px bg-white/[0.06]" aria-hidden="true" />

          <LayerToggles layers={layers} onToggle={handleToggleLayer} />
        </section>
      </main>

      {/* Privacy Footer */}
      <footer className="relative z-10 w-full max-w-6xl mx-auto safe-px safe-pb pt-2 text-center">
        <p className="inline-flex items-center justify-center gap-1.5 text-xs text-slate-400">
          <Lock className="w-3.5 h-3.5 text-teal-400/80 shrink-0" aria-hidden="true" />
          <span>
            All processing runs on-device in your browser. No video or data ever leaves your device.
          </span>
        </p>
      </footer>

      <OfflineBanner />
    </div>
  );
}
