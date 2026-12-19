/**
 * Pure URL-to-view navigation utilities for NETPULSE.
 * Maps clean SPA routes to view identifiers so browser Back/Forward
 * and direct URLs stay synchronized without external router overhead.
 */

export const ROUTES = Object.freeze({
  home: '/',
  speedtest: '/speedtest',
  history: '/history',
  about: '/about',
});

export const NAV_ITEMS = Object.freeze([
  { id: 'home', label: 'Home', path: ROUTES.home },
  { id: 'speedtest', label: 'Speed Test', path: ROUTES.speedtest },
  { id: 'history', label: 'Test History', path: ROUTES.history },
  { id: 'about', label: 'About', path: ROUTES.about },
]);

export function getRoutePath(viewId) {
  return ROUTES[viewId] || ROUTES.home;
}

export function resolveViewFromPath(pathname) {
  if (typeof pathname !== 'string') {
    return 'home';
  }

  const normalized = pathname.replace(/\/+$/, '') || '/';

  switch (normalized) {
    case '/':
    case '/home':
      return 'home';
    case '/speedtest':
    case '/test':
    case '/dashboard':
      return 'speedtest';
    case '/history':
      return 'history';
    case '/about':
      return 'about';
    default:
      return 'home';
  }
}
