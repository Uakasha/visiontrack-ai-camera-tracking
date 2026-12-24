import { Camera, HelpCircle, SlidersHorizontal } from 'lucide-react';
import type { MouseEvent, ReactNode } from 'react';
import { getRoutePath, type AppRoute } from '../utils/router';

interface RouteNavProps {
  route: AppRoute;
  onNavigate: (next: AppRoute) => void;
  variant: 'header' | 'mobile-bar';
}

const NAV_ITEMS: ReadonlyArray<{
  route: AppRoute;
  label: string;
  icon: (className: string) => ReactNode;
}> = [
  {
    route: 'camera',
    label: 'Camera',
    icon: (c) => <Camera className={c} aria-hidden="true" />,
  },
  {
    route: 'settings',
    label: 'Settings',
    icon: (c) => <SlidersHorizontal className={c} aria-hidden="true" />,
  },
  {
    route: 'help',
    label: 'Help',
    icon: (c) => <HelpCircle className={c} aria-hidden="true" />,
  },
];

function handleLinkClick(
  e: MouseEvent<HTMLAnchorElement>,
  target: AppRoute,
  onNavigate: (next: AppRoute) => void
) {
  if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0) {
    return;
  }
  e.preventDefault();
  onNavigate(target);
}

/**
 * Shared 3-route navigation switcher with a compositor-only sliding active pill.
 * Uses real <a> tags pointing to /, /settings, and /help.
 */
export function RouteNav({ route, onNavigate, variant }: RouteNavProps) {
  const activeIndex = Math.max(
    0,
    NAV_ITEMS.findIndex((item) => item.route === route)
  );

  if (variant === 'header') {
    return (
      <nav
        aria-label="Primary navigation"
        className="hidden sm:flex relative items-center p-1 rounded-xl bg-white/[0.04] border border-white/[0.09] backdrop-blur-md"
      >
        {/* Sliding pill behind active tab */}
        <span
          aria-hidden="true"
          className="route-pill pointer-events-none absolute top-1 bottom-1 left-1 rounded-lg bg-white/[0.12] border border-cyan-300/25 shadow-[0_0_16px_rgba(34,211,238,0.16)]"
          style={{
            width: 'calc((100% - 0.5rem) / 3)',
            transform: `translate3d(${activeIndex * 100}%, 0, 0)`,
          }}
        />

        {NAV_ITEMS.map((item) => {
          const active = item.route === route;
          return (
            <a
              key={item.route}
              href={getRoutePath(item.route)}
              onClick={(e) => handleLinkClick(e, item.route, onNavigate)}
              aria-current={active ? 'page' : undefined}
              className={`relative z-10 inline-flex items-center justify-center gap-1.5 min-w-[92px] h-9 px-3 rounded-lg text-xs font-medium whitespace-nowrap shrink-0 transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400/70 ${
                active ? 'text-white' : 'text-slate-400 hover:text-slate-100'
              }`}
            >
              {item.icon(`w-3.5 h-3.5 ${active ? 'text-cyan-300' : 'text-slate-500'}`)}
              <span>{item.label}</span>
            </a>
          );
        })}
      </nav>
    );
  }

  return (
    <nav
      aria-label="Mobile navigation"
      className="sm:hidden relative z-30 shrink-0 w-full bg-[#070b16]/92 backdrop-blur-xl border-t border-white/[0.08] px-3 pt-1 safe-pb-nav"
    >
      <div className="relative grid grid-cols-3 p-0.5 rounded-2xl bg-white/[0.04] border border-white/[0.07]">
        {/* Sliding pill behind active tab */}
        <span
          aria-hidden="true"
          className="route-pill pointer-events-none absolute top-0.5 bottom-0.5 left-0.5 rounded-xl bg-white/[0.11] border border-cyan-300/25 shadow-[0_0_16px_rgba(34,211,238,0.16)]"
          style={{
            width: 'calc((100% - 0.25rem) / 3)',
            transform: `translate3d(${activeIndex * 100}%, 0, 0)`,
          }}
        />

        {NAV_ITEMS.map((item) => {
          const active = item.route === route;
          return (
            <a
              key={item.route}
              href={getRoutePath(item.route)}
              onClick={(e) => handleLinkClick(e, item.route, onNavigate)}
              aria-current={active ? 'page' : undefined}
              className={`relative z-10 flex items-center justify-center gap-1.5 min-h-[38px] px-2 rounded-xl text-xs font-medium whitespace-nowrap transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400/70 ${
                active ? 'text-white' : 'text-slate-400'
              }`}
            >
              {item.icon(`w-4 h-4 shrink-0 ${active ? 'text-cyan-300' : 'text-slate-500'}`)}
              <span>{item.label}</span>
            </a>
          );
        })}
      </div>
    </nav>
  );
}
