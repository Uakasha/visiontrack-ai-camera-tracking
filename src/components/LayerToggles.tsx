import { Eye, Hand, PersonStanding, ScanFace } from 'lucide-react';
import type { ReactNode } from 'react';
import type { LayerVisibility } from '../types/tracking';

interface LayerTogglesProps {
  layers: LayerVisibility;
  onToggle: (layer: keyof LayerVisibility) => void;
}

const LAYER_CONFIG: ReadonlyArray<{
  key: keyof LayerVisibility;
  label: string;
  activeClass: string;
  iconClass: string;
  swatch: string;
  icon: (className: string) => ReactNode;
}> = [
  {
    key: 'hands',
    label: 'Hands',
    activeClass: 'bg-emerald-400/14 border-emerald-300/40 text-emerald-100',
    iconClass: 'text-emerald-300',
    swatch: 'linear-gradient(135deg,#ff6b6b,#fbbf24,#34d399,#38bdf8,#c084fc)',
    icon: (c) => <Hand className={c} aria-hidden="true" />,
  },
  {
    key: 'face',
    label: 'Face',
    activeClass: 'bg-cyan-400/14 border-cyan-300/40 text-cyan-100',
    iconClass: 'text-cyan-300',
    swatch: '#22d3ee',
    icon: (c) => <ScanFace className={c} aria-hidden="true" />,
  },
  {
    key: 'eyesMouth',
    label: 'Eyes & Mouth',
    activeClass: 'bg-rose-400/14 border-rose-300/40 text-rose-100',
    iconClass: 'text-rose-300',
    swatch: 'linear-gradient(135deg,#67e8f9,#fb7185)',
    icon: (c) => <Eye className={c} aria-hidden="true" />,
  },
  {
    key: 'body',
    label: 'Body',
    activeClass: 'bg-violet-400/16 border-violet-300/40 text-violet-100',
    iconClass: 'text-violet-300',
    swatch: 'linear-gradient(135deg,#38bdf8,#a855f7,#fb7185,#facc15)',
    icon: (c) => <PersonStanding className={c} aria-hidden="true" />,
  },
];

export function LayerToggles({ layers, onToggle }: LayerTogglesProps) {
  return (
    <div
      className="grid grid-cols-2 sm:grid-cols-4 gap-2"
      role="group"
      aria-label="Tracking overlay layers"
    >
      {LAYER_CONFIG.map((item) => {
        const active = layers[item.key];
        return (
          <button
            key={item.key}
            type="button"
            aria-pressed={active}
            onClick={() => onToggle(item.key)}
            className={`inline-flex items-center justify-center gap-2 min-h-[44px] px-3.5 py-2 rounded-xl border text-xs sm:text-sm font-medium transition-all duration-200 whitespace-nowrap cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400/70 active:scale-[0.98] ${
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
