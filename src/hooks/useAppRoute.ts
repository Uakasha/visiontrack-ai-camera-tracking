import { useCallback, useEffect, useState } from 'react';
import {
  getRoutePath,
  getRouteTitle,
  parseRoute,
  type AppRoute,
} from '../utils/router';

export function useAppRoute() {
  const [route, setRoute] = useState<AppRoute>(() => {
    if (typeof window === 'undefined') return 'camera';
    return parseRoute(window.location.pathname);
  });

  useEffect(() => {
    if (typeof document !== 'undefined') {
      document.title = getRouteTitle(route);
    }
  }, [route]);

  useEffect(() => {
    const onPopState = () => {
      setRoute(parseRoute(window.location.pathname));
    };
    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, []);

  const navigate = useCallback(
    (next: AppRoute, options?: { replace?: boolean }) => {
      const targetPath = getRoutePath(next);
      const currentPath = window.location.pathname;
      const alreadyOnTarget =
        parseRoute(currentPath) === next &&
        (next !== 'camera' || currentPath === '/' || currentPath === '/camera');

      if (!alreadyOnTarget || options?.replace) {
        if (options?.replace) {
          window.history.replaceState(null, '', targetPath);
        } else {
          window.history.pushState(null, '', targetPath);
        }
      }
      setRoute(next);
    },
    []
  );

  return { route, navigate };
}
