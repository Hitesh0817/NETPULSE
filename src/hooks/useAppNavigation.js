import { useCallback, useEffect, useState } from 'react';
import { getRoutePath, resolveViewFromPath } from '../utils/navigation.js';

function readInitialView() {
  if (typeof window === 'undefined') {
    return 'home';
  }
  return resolveViewFromPath(window.location.pathname);
}

/**
 * Synchronizes active page state with browser History API (pushState & popstate)
 * so Back/Forward navigation and direct links work accurately.
 */
export function useAppNavigation() {
  const [activeView, setActiveView] = useState(readInitialView);

  useEffect(() => {
    if (typeof window === 'undefined') {
      return undefined;
    }

    const handlePopState = () => {
      setActiveView(resolveViewFromPath(window.location.pathname));
    };

    window.addEventListener('popstate', handlePopState);
    return () => {
      window.removeEventListener('popstate', handlePopState);
    };
  }, []);

  const navigate = useCallback((viewId) => {
    const targetPath = getRoutePath(viewId);
    const resolvedView = resolveViewFromPath(targetPath);

    setActiveView(resolvedView);

    if (typeof window !== 'undefined') {
      if (window.location.pathname !== targetPath) {
        window.history.pushState({ view: resolvedView }, '', targetPath);
      }
      if (typeof window.scrollTo === 'function') {
        try {
          window.scrollTo({ top: 0, behavior: 'smooth' });
        } catch {
          // Ignore scrollTo errors in non-browser environments
        }
      }
    }
  }, []);

  return {
    activeView,
    navigate,
  };
}
