import {
  useEffect,
  useRef,
  useState,
  type PointerEvent as ReactPointerEvent,
} from 'react';

export function usePrefersReducedMotion(): boolean {
  const [reduced, setReduced] = useState<boolean>(() => {
    if (typeof window === 'undefined' || !window.matchMedia) return false;
    return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  });

  useEffect(() => {
    if (typeof window === 'undefined' || !window.matchMedia) return;
    const mq = window.matchMedia('(prefers-reduced-motion: reduce)');
    const onChange = () => setReduced(mq.matches);
    mq.addEventListener('change', onChange);
    return () => mq.removeEventListener('change', onChange);
  }, []);

  return reduced;
}

export function useDesktopFinePointer(): boolean {
  const [fineDesktop, setFineDesktop] = useState<boolean>(() => {
    if (typeof window === 'undefined' || !window.matchMedia) return false;
    return window.matchMedia('(hover: hover) and (pointer: fine)').matches;
  });

  useEffect(() => {
    if (typeof window === 'undefined' || !window.matchMedia) return;
    const mq = window.matchMedia('(hover: hover) and (pointer: fine)');
    const onChange = () => setFineDesktop(mq.matches);
    mq.addEventListener('change', onChange);
    return () => mq.removeEventListener('change', onChange);
  }, []);

  return fineDesktop;
}

/**
 * Subtle desktop-only magnetic hover attraction using compositor transform only.
 * Clears immediately on pointerdown/pointerleave and never delays click handlers.
 */
export function useMagneticButton<T extends HTMLElement>(
  enabled: boolean,
  maxOffset = 4
) {
  const ref = useRef<T | null>(null);
  const reduced = usePrefersReducedMotion();
  const fineDesktop = useDesktopFinePointer();
  const active = enabled && fineDesktop && !reduced;

  useEffect(() => {
    if (!active && ref.current) {
      ref.current.style.transform = '';
    }
  }, [active]);

  const onPointerMove = (e: ReactPointerEvent<T>) => {
    if (!active || !ref.current || e.pointerType !== 'mouse') return;
    const rect = ref.current.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return;
    const nx = ((e.clientX - rect.left) / rect.width) * 2 - 1;
    const ny = ((e.clientY - rect.top) / rect.height) * 2 - 1;
    const dx = Math.max(-1, Math.min(1, nx)) * maxOffset;
    const dy = Math.max(-1, Math.min(1, ny)) * maxOffset;
    ref.current.style.transform = `translate3d(${dx.toFixed(2)}px, ${dy.toFixed(2)}px, 0)`;
  };

  const resetTransform = () => {
    if (ref.current) {
      ref.current.style.transform = '';
    }
  };

  return {
    ref,
    magneticProps: active
      ? {
          onPointerMove,
          onPointerLeave: resetTransform,
          onPointerDown: resetTransform,
        }
      : {},
  };
}

const DIGITS = ['0', '1', '2', '3', '4', '5', '6', '7', '8', '9'] as const;

interface NumberOdometerProps {
  value: number;
  active?: boolean;
  fallback?: string;
  className?: string;
}

/**
 * Lightweight rolling-digit odometer using compositor transform only.
 * Reads cleanly with tabular numerals and respects prefers-reduced-motion.
 */
export function NumberOdometer({
  value,
  active = true,
  fallback = '--',
  className = '',
}: NumberOdometerProps) {
  if (!active || !Number.isFinite(value)) {
    return (
      <span className={`inline-flex items-baseline tabular-nums ${className}`}>
        {fallback}
      </span>
    );
  }

  const formatted = String(Math.max(0, Math.round(value)));
  const chars = formatted.split('');

  return (
    <span
      className={`inline-flex items-baseline tabular-nums leading-none ${className}`}
      aria-label={formatted}
    >
      {chars.map((ch, idx) => {
        const placeKey = `p-${chars.length - 1 - idx}`;
        const digit = Number.parseInt(ch, 10);
        if (Number.isNaN(digit)) {
          return (
            <span key={placeKey} aria-hidden="true">
              {ch}
            </span>
          );
        }
        return (
          <span
            key={placeKey}
            aria-hidden="true"
            className="relative inline-block overflow-hidden h-[1.05em] w-[0.64em] align-baseline"
          >
            <span
              className="odometer-digit-track flex flex-col items-center"
              style={{
                transform: `translate3d(0, -${digit * 10}%, 0)`,
              }}
            >
              {DIGITS.map((d) => (
                <span
                  key={d}
                  className="h-[1.05em] leading-[1.05em] flex items-center justify-center"
                >
                  {d}
                </span>
              ))}
            </span>
          </span>
        );
      })}
    </span>
  );
}

interface CheckmarkDrawProps {
  className?: string;
}

/**
 * Animated drawn SVG checkmark for tracker-ready & snapshot-saved confirmations.
 */
export function CheckmarkDraw({ className = 'w-4 h-4' }: CheckmarkDrawProps) {
  return (
    <svg
      viewBox="0 0 20 20"
      fill="none"
      className={className}
      aria-hidden="true"
    >
      <path
        d="M4.5 10.5L8.2 14.2L15.6 6.4"
        stroke="currentColor"
        strokeWidth="2.2"
        strokeLinecap="round"
        strokeLinejoin="round"
        className="checkmark-stroke"
      />
    </svg>
  );
}

const SCRAMBLE_GLYPHS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789';

interface ScrambleTextProps {
  text: string;
  active: boolean;
}

/**
 * Decodes headline once on initial mount using an invisible layout-preserving sizer
 * so surrounding copy never shifts or re-wraps. Instant static text under reduced motion.
 */
export function ScrambleText({ text, active }: ScrambleTextProps) {
  const reduced = usePrefersReducedMotion();
  const hasPlayedRef = useRef(false);
  const [display, setDisplay] = useState(text);

  useEffect(() => {
    if (reduced || !active || hasPlayedRef.current) {
      setDisplay(text);
      return;
    }

    hasPlayedRef.current = true;
    const totalMs = 420;
    const start = performance.now();
    let rafId = 0;

    const step = (now: number) => {
      const elapsed = Math.max(0, now - start);
      const progress = Math.min(1, elapsed / totalMs);
      if (progress >= 1) {
        setDisplay(text);
        return;
      }

      const revealedCount = Math.floor(progress * text.length);
      let next = '';
      for (let i = 0; i < text.length; i++) {
        const ch = text[i];
        if (ch === ' ' || ch === '-' || i < revealedCount) {
          next += ch;
        } else if (i < revealedCount + 5) {
          const glyphIndex =
            Math.abs(i * 7 + Math.floor(elapsed / 28)) % SCRAMBLE_GLYPHS.length;
          next += SCRAMBLE_GLYPHS[glyphIndex];
        } else {
          next += ch;
        }
      }
      setDisplay(next);
      rafId = requestAnimationFrame(step);
    };

    rafId = requestAnimationFrame(step);
    return () => cancelAnimationFrame(rafId);
  }, [text, active, reduced]);

  return (
    <span className="relative inline-block">
      <span className="sr-only">{text}</span>
      <span aria-hidden="true" className="opacity-0 select-none">
        {text}
      </span>
      <span aria-hidden="true" className="absolute inset-0">
        {reduced || !active ? text : display}
      </span>
    </span>
  );
}
