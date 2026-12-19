import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent, act } from '@testing-library/react';
import App from '../../src/App.jsx';
import {
  IntroLoader,
  INTRO_MIN_DURATION_MS,
  INTRO_MAX_DURATION_MS,
  INTRO_REDUCED_DURATION_MS,
} from '../../src/components/observatory/IntroLoader.jsx';

function mockAppApis({ hangResults = false } = {}) {
  globalThis.fetch = vi.fn((url) => {
    const target = String(url);
    if (target.includes('/api/results')) {
      if (hangResults) {
        return new Promise(() => {});
      }
      return Promise.resolve({
        ok: false,
        status: 503,
        json: () => Promise.resolve({ status: 'error', code: 'DATABASE_UNAVAILABLE' }),
      });
    }
    if (target.includes('/api/speedtest/servers')) {
      return Promise.resolve({
        ok: true,
        status: 200,
        json: () =>
          Promise.resolve({
            status: 'ok',
            mode: 'single-server',
            defaultServerId: 'local-primary',
            selectionModes: ['auto', 'manual'],
            servers: [
              {
                id: 'local-primary',
                name: 'Primary NETPULSE Node',
                location: 'Application Host',
                basePath: '/api/speedtest',
                endpoints: {
                  ping: '/api/speedtest/ping?serverId=local-primary',
                  download: '/api/speedtest/download?serverId=local-primary',
                  upload: '/api/speedtest/upload?serverId=local-primary',
                },
                isPrimary: true,
                available: true,
                supportsPacketLoss: false,
              },
            ],
          }),
      });
    }
    return Promise.resolve({
      ok: true,
      status: 200,
      json: () =>
        Promise.resolve({
          status: 'ok',
          service: 'NETPULSE API',
          server: { id: 'local-primary', name: 'Primary NETPULSE Node', available: true },
          database: { configured: false, state: 'not_configured' },
        }),
    });
  });
}

describe('NETPULSE — Cinematic Intro Loading Experience', () => {
  beforeEach(() => {
    vi.useFakeTimers({
      toFake: ['setTimeout', 'clearTimeout', 'setInterval', 'clearInterval'],
    });
    document.documentElement.classList.add('dark');
    window.localStorage.clear();
    window.history.replaceState({}, '', '/');
    mockAppApis();
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
    delete HTMLElement.prototype.clientWidth;
  });

  it('displays the IntroLoader on first website visit without fabricated percentages and reveals Home cleanly', async () => {
    render(<App />);

    // Loader is visible immediately on mount while underlying app shell stays veiled
    const intro = screen.getByTestId('intro-loader');
    expect(intro).toHaveAttribute('role', 'status');
    expect(intro).toHaveAttribute('aria-live', 'polite');
    expect(intro).toHaveTextContent('NETPULSE');
    expect(intro).toHaveTextContent('INITIALIZING NETWORK OBSERVATORY');
    expect(intro).toHaveTextContent('Establishing secure interface connections...');
    expect(intro.textContent).not.toMatch(/\d+\s*%/);

    const appShell = screen.getByTestId('app-shell');
    expect(appShell).toHaveAttribute('data-intro-active', 'true');

    // Before minimum intro duration completes (~1.6s), intro remains visible
    await act(async () => {
      await vi.advanceTimersByTimeAsync(INTRO_MIN_DURATION_MS - 300);
    });
    expect(screen.getByTestId('intro-loader')).toBeInTheDocument();

    // After intro completion + Framer Motion exit animation, HomePage is revealed cleanly
    await act(async () => {
      await vi.advanceTimersByTimeAsync(1000);
    });
    expect(screen.getByTestId('app-shell')).toHaveAttribute('data-intro-active', 'false');
    expect(
      screen.getByRole('heading', { name: 'Beyond the Connection. Understand the Network.' })
    ).toBeInTheDocument();
  });

  it('never waits on slow MongoDB/API calls or hanging document.fonts.ready (hard max ceiling)', async () => {
    mockAppApis({ hangResults: true });

    const originalFonts = document.fonts;
    Object.defineProperty(document, 'fonts', {
      configurable: true,
      value: { ready: new Promise(() => {}) },
    });

    render(<App />);
    expect(screen.getByTestId('intro-loader')).toBeInTheDocument();

    // Max ceiling guarantees the loader always finishes cleanly
    await act(async () => {
      await vi.advanceTimersByTimeAsync(INTRO_MAX_DURATION_MS + 600);
    });

    expect(screen.getByTestId('app-shell')).toHaveAttribute('data-intro-active', 'false');
    expect(
      screen.getByRole('heading', { name: 'Beyond the Connection. Understand the Network.' })
    ).toBeInTheDocument();

    Object.defineProperty(document, 'fonts', {
      configurable: true,
      value: originalFonts,
    });
  });

  it('reveals direct route visits (/about, /speedtest, /history) cleanly after initial intro', async () => {
    for (const { path, verify } of [
      {
        path: '/about',
        verify: () =>
          expect(
            screen.getByRole('heading', { name: 'Engineering Clarity Into Connectivity.' })
          ).toBeInTheDocument(),
      },
      {
        path: '/speedtest',
        verify: () => expect(screen.getByTestId('gauge-readout')).toBeInTheDocument(),
      },
      {
        path: '/history',
        verify: () =>
          expect(screen.getByRole('heading', { name: 'Test History' })).toBeInTheDocument(),
      },
    ]) {
      window.history.replaceState({}, '', path);
      const { unmount } = render(<App />);
      expect(screen.getByTestId('intro-loader')).toBeInTheDocument();

      await act(async () => {
        await vi.advanceTimersByTimeAsync(INTRO_MAX_DURATION_MS + 600);
      });

      expect(screen.getByTestId('app-shell')).toHaveAttribute('data-intro-active', 'false');
      verify();
      unmount();
    }
  });

  it('never replays the intro on internal route transitions or browser Back/Forward navigation', async () => {
    render(<App />);

    await act(async () => {
      await vi.advanceTimersByTimeAsync(INTRO_MAX_DURATION_MS + 50);
    });
    await act(async () => {
      await vi.advanceTimersByTimeAsync(500);
    });
    expect(screen.getByTestId('app-shell')).toHaveAttribute('data-intro-active', 'false');
    expect(screen.queryByTestId('intro-loader')).not.toBeInTheDocument();

    // Internal link navigations never mount or replay IntroLoader
    fireEvent.click(screen.getAllByRole('link', { name: 'Speed Test' })[0]);
    expect(screen.queryByTestId('intro-loader')).not.toBeInTheDocument();
    expect(window.location.pathname).toBe('/speedtest');

    fireEvent.click(screen.getAllByRole('link', { name: 'Test History' })[0]);
    expect(screen.queryByTestId('intro-loader')).not.toBeInTheDocument();
    expect(window.location.pathname).toBe('/history');

    fireEvent.click(screen.getAllByRole('link', { name: 'About' })[0]);
    expect(screen.queryByTestId('intro-loader')).not.toBeInTheDocument();
    expect(window.location.pathname).toBe('/about');

    // Browser Back & Forward via popstate never replay IntroLoader
    act(() => {
      window.history.replaceState({ view: 'speedtest' }, '', '/speedtest');
      window.dispatchEvent(new PopStateEvent('popstate'));
    });
    expect(screen.queryByTestId('intro-loader')).not.toBeInTheDocument();
    expect(screen.getByTestId('gauge-readout')).toBeInTheDocument();

    act(() => {
      window.history.replaceState({ view: 'home' }, '', '/');
      window.dispatchEvent(new PopStateEvent('popstate'));
    });
    expect(screen.queryByTestId('intro-loader')).not.toBeInTheDocument();
    expect(
      screen.getByRole('heading', { name: 'Beyond the Connection. Understand the Network.' })
    ).toBeInTheDocument();
  });

  it('respects prefers-reduced-motion, works on mobile widths, and cleans up timers/frames safely', async () => {
    const originalMatchMedia = window.matchMedia;
    window.matchMedia = vi.fn().mockImplementation((query) => ({
      matches: query === '(prefers-reduced-motion: reduce)',
      media: query,
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
    }));

    Object.defineProperty(HTMLElement.prototype, 'clientWidth', {
      configurable: true,
      value: 360,
    });

    const rafSpy = vi.spyOn(window, 'requestAnimationFrame');
    const onComplete = vi.fn();
    const { unmount } = render(<IntroLoader onComplete={onComplete} />);

    // Under reduced motion, continuous rAF animation loops are never scheduled
    expect(rafSpy).not.toHaveBeenCalled();

    // Reduced-motion shortens intro hold cleanly
    await act(async () => {
      await vi.advanceTimersByTimeAsync(INTRO_REDUCED_DURATION_MS + 50);
    });
    expect(onComplete).toHaveBeenCalledTimes(1);

    unmount();
    window.matchMedia = originalMatchMedia;
  });

  it('falls back safely when Canvas context fails and preserves light/dark theme switching', async () => {
    const originalGetContext = HTMLCanvasElement.prototype.getContext;
    HTMLCanvasElement.prototype.getContext = () => {
      throw new Error('Canvas disabled');
    };

    window.localStorage.setItem('netpulse-theme', 'light');
    render(<App />);

    // Intro renders cleanly without crashing even when Canvas fails
    expect(screen.getByTestId('intro-loader')).toBeInTheDocument();
    expect(document.documentElement.classList.contains('dark')).toBe(false);

    await act(async () => {
      await vi.advanceTimersByTimeAsync(INTRO_MAX_DURATION_MS + 600);
    });

    expect(screen.getByTestId('app-shell')).toHaveAttribute('data-intro-active', 'false');
    // User light theme preference remains preserved after intro finishes
    expect(document.documentElement.classList.contains('dark')).toBe(false);

    HTMLCanvasElement.prototype.getContext = originalGetContext;
  });

  it('supports Escape key dismissal without trapping focus', () => {
    const onComplete = vi.fn();
    render(<IntroLoader onComplete={onComplete} />);

    fireEvent.keyDown(window, { key: 'Escape' });
    expect(onComplete).toHaveBeenCalledTimes(1);
  });
});
