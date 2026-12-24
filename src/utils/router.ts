import type { LayerVisibility } from '../types/tracking';

export type AppRoute = 'camera' | 'settings' | 'help';

export const DEFAULT_LAYERS: LayerVisibility = {
  hands: true,
  face: true,
  eyesMouth: true,
  body: true,
};

export const LAYERS_STORAGE_KEY = 'visiontrack-layers-v1';

/**
 * Normalizes a URL pathname into one of the app's canonical routes.
 * Supports trailing slashes and friendly aliases (/camera, /options, /how-it-works).
 */
export function parseRoute(pathname: string): AppRoute {
  const cleaned = pathname.trim().toLowerCase().replace(/\/+$/, '') || '/';
  if (cleaned === '/settings' || cleaned === '/options') {
    return 'settings';
  }
  if (cleaned === '/help' || cleaned === '/how-it-works' || cleaned === '/info') {
    return 'help';
  }
  return 'camera';
}

export function getRoutePath(route: AppRoute): string {
  switch (route) {
    case 'settings':
      return '/settings';
    case 'help':
      return '/help';
    case 'camera':
    default:
      return '/';
  }
}

export function getRouteTitle(route: AppRoute): string {
  switch (route) {
    case 'settings':
      return 'Settings — VisionTrack AI';
    case 'help':
      return 'Help — VisionTrack AI';
    case 'camera':
    default:
      return 'VisionTrack AI — Live Camera Tracking';
  }
}

export function loadPersistedLayers(
  raw: string | null,
  fallback: LayerVisibility = DEFAULT_LAYERS
): LayerVisibility {
  if (!raw) return { ...fallback };
  try {
    const parsed = JSON.parse(raw) as Partial<Record<keyof LayerVisibility, unknown>>;
    if (!parsed || typeof parsed !== 'object') return { ...fallback };
    return {
      hands: typeof parsed.hands === 'boolean' ? parsed.hands : fallback.hands,
      face: typeof parsed.face === 'boolean' ? parsed.face : fallback.face,
      eyesMouth:
        typeof parsed.eyesMouth === 'boolean' ? parsed.eyesMouth : fallback.eyesMouth,
      body: typeof parsed.body === 'boolean' ? parsed.body : fallback.body,
    };
  } catch {
    return { ...fallback };
  }
}

export function countEnabledLayers(layers: LayerVisibility): number {
  return (
    (layers.hands ? 1 : 0) +
    (layers.face ? 1 : 0) +
    (layers.eyesMouth ? 1 : 0) +
    (layers.body ? 1 : 0)
  );
}
