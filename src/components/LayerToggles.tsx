import { Eye, Hand, PersonStanding, ScanFace } from 'lucide-react';
import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react';
import type { LayerVisibility } from '../types/tracking';

interface LayerTogglesProps {
  layers: LayerVisibility;
  onToggle: (layer: keyof LayerVisibility) => void;
  variant?: 'compact' | 'detailed';
}

const LAYER_CONFIG: ReadonlyArray<{
  key: keyof LayerVisibility;
  label: string;
  description: string;
  activeClass: string;
  iconClass: string;
  swatch: string;
  icon: (className: string) => ReactNode;
}> = [
  {
    key: 'hands',
    label: 'Hands',
    description: '21 landmarks per hand & fingertips',
    activeClass: 'bg-emerald-400/14 border-emerald-300/40 text-emerald-100',
    iconClass: 'text-emerald-300',
    swatch: 'linear-gradient(135deg,#ff6b6b,#fbbf24,#34d399,#38bdf8,#c084fc)',
    icon: (c) => <Hand className={c} aria-hidden="true" />,
  },
  {
    key: 'face',
    label: 'Face',
    description: '468-point facial mesh & contours',
    activeClass: 'bg-cyan-400/14 border-cyan-300/40 text-cyan-100',
    iconClass: 'text-cyan-300',
    swatch: '#22d3ee',
    icon: (c) => <ScanFace className={c} aria-hidden="true" />,
  },
  {
    key: 'eyesMouth',
    label: 'Eyes & Mouth',
    description: 'Irises, eyelids, and inner/outer lips',
    activeClass: 'bg-rose-400/14 border-rose-300/40 text-rose-100',
    iconClass: 'text-rose-300',
    swatch: 'linear-gradient(135deg,#67e8f9,#fb7185)',
    icon: (c) => <Eye className={c} aria-hidden="true" />,
  },
  {
    key: 'body',
    label: 'Body',
    description: '33-point full-body pose skeleton',
    activeClass: 'bg-violet-400/16 border-violet-300/40 text-violet-100',
    iconClass: 'text-violet-300',
    swatch: 'linear-gradient(135deg,#38bdf8,#a855f7,#fb7185,#facc15)',
    icon: (c) => <PersonStanding className={c} aria-hidden="true" />,
  },
];

export function LayerToggles({
  layers,
  onToggle,
  variant = 'compact',
}: LayerTogglesProps) {
  const [squashing, setSquashing] = useState<Partial<Record<keyof LayerVisibility, boolean>>>({});
  const timersRef = useRef<Partial<Record<keyof LayerVisibility, number>>>({});

  useEffect(() => {
    const timers = timersRef.current;
    return () => {
      for (const timer of Object.values(timers)) {
        if (typeof timer === 'number') window.clearTimeout(timer);
      }
    };
  }, []);

  const clearSquash = useCallback((key: keyof LayerVisibility) => {
    const existing = timersRef.current[key];
    if (typeof existing === 'number') {
      window.clearTimeout(existing);
      delete timersRef.current[key];
    }
    setSquashing((prev) => (prev[key] ? { ...prev, [key]: false } : prev));
  }, []);

  const handleToggle = useCallback(
    (key: keyof LayerVisibility) => {
      onToggle(key);
      const existing = timersRef.current[key];
      if (typeof existing === 'number') {
        window.clearTimeout(existing);
      }
      setSquashing((prev) => ({ ...prev, [key]: false }));
      requestAnimationFrame(() => {
        setSquashing((prev) => ({ ...prev, [key]: true }));
        timersRef.current[key] = window.setTimeout(() => {
          clearSquash(key);
        }, 250);
      });
    },
    [clearSquash, onToggle]
  );

  if (variant === 'detailed') {
    return (
      <div
        className="grid grid-cols-1 sm:grid-cols-2 gap-2.5"
        role="group"
        aria-label="Tracking overlay layers"
      >
        {LAYER_CONFIG.map((item) => {
          const active = layers[item.key];
          const isSquashing = Boolean(squashing[item.key]);
          return (
            <button
              key={item.key}
              type="button"
              aria-pressed={active}
              onClick={() => handleToggle(item.key)}
              onAnimationEnd={() => clearSquash(item.key)}
              className={`flex items-center justify-between gap-3 min-h-[60px] px-4 py-3 rounded-2xl border text-left transition-[background-color,border-color,color,opacity] duration-200 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400/70 active:scale-[0.98] ${
                isSquashing ? 'toggle-squash' : ''
              } ${
                active
                  ? item.activeClass
                  : 'bg-white/[0.02] border-white/[0.07] text-slate-400 hover:bg-white/[0.06] hover:text-slate-200'
              }`}
            >
              <span className="flex items-center gap-3 min-w-0">
                <span className="w-9 h-9 rounded-xl bg-black/25 border border-white/[0.08] flex items-center justify-center shrink-0">
                  {item.icon(`w-4 h-4 ${active ? item.iconClass : 'text-slate-500'}`)}
                </span>
                <span className="min-w-0">
                  <span className="flex items-center gap-2 text-sm font-semibold leading-tight">
                    <span className="truncate">{item.label}</span>
                    <span
                      aria-hidden="true"
                      className={`w-2 h-2 rounded-full shrink-0 transition-opacity ${
                        active ? 'opacity-100' : 'opacity-30'
                      }`}
                      style={{ background: item.swatch }}
                    />
                  </span>
                  <span
                    className={`block text-[11px] mt-0.5 truncate ${
                      active ? 'text-white/75' : 'text-slate-500'
                    }`}
                  >
                    {item.description}
                  </span>
                </span>
              </span>

              <span
                className={`text-[11px] font-mono font-semibold shrink-0 ${
                  active ? 'text-white/90' : 'text-slate-500'
                }`}
              >
                {active ? 'ON' : 'OFF'}
              </span>
            </button>
          );
        })}
      </div>
    );
  }

  return (
    <div
      className="grid grid-cols-2 sm:grid-cols-4 gap-2"
      role="group"
      aria-label="Tracking overlay layers"
    >
      {LAYER_CONFIG.map((item) => {
        const active = layers[item.key];
        const isSquashing = Boolean(squashing[item.key]);
        return (
          <button
            key={item.key}
            type="button"
            aria-pressed={active}
            onClick={() => handleToggle(item.key)}
            onAnimationEnd={() => clearSquash(item.key)}
            className={`inline-flex items-center justify-center gap-2 min-h-[44px] px-3.5 py-2 rounded-xl border text-xs sm:text-sm font-medium transition-[background-color,border-color,color,opacity] duration-200 whitespace-nowrap cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400/70 active:scale-[0.97] ${
              isSquashing ? 'toggle-squash' : ''
            } ${
              active
                ? item.activeClass
                : 'bg-white/[0.02] border-white/[0.07] text-slate-400 hover:bg-white/[0.06] hover:text-slate-200'
            }`}
          >
            <span
              aria-hidden="true"
              className={`w-2.5 h-2.5 rounded-full shrink-0 transition-opacity ${
                active ? 'opacity-100' : 'opacity-30'
              }`}
              style={{ background: item.swatch }}
            />
            {item.icon(`w-4 h-4 shrink-0 ${active ? item.iconClass : 'text-slate-500'}`)}
            <span className="truncate">{item.label}</span>
          </button>
        );
      })}
    </div>
  );
}
