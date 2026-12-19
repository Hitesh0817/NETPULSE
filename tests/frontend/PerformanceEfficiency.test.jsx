import { Profiler } from 'react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, renderHook, waitFor, act } from '@testing-library/react';
import { NetworkTopologyCanvas } from '../../src/components/observatory/NetworkTopologyCanvas.jsx';
import { CountryFlag } from '../../src/components/layout/CountryFlag.jsx';
import { TestProgressPanel } from '../../src/components/speedtest/TestProgressPanel.jsx';
import { useTestHistory } from '../../src/hooks/useTestHistory.js';
import { SPEED_TEST_STAGES } from '../../src/engine/index.js';

describe('Phase 6.4 — Frontend Rendering, Asset & Fetch Efficiency', () => {
  beforeEach(() => {
    window.localStorage.clear();
    window.sessionStorage.clear();
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it('pauses NetworkTopologyCanvas requestAnimationFrame loop when scrolled off-screen or hidden and resumes cleanly', () => {
    const originalMatchMedia = window.matchMedia;
    const originalIntersectionObserver = globalThis.IntersectionObserver;

    window.matchMedia = vi.fn().mockImplementation((query) => ({
      matches: false,
      media: query,
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
    }));

    let ioCallback = null;
    const disconnectSpy = vi.fn();
    globalThis.IntersectionObserver = class MockIntersectionObserver {
      constructor(cb) {
        ioCallback = cb;
      }
      observe() {}
      disconnect() {
        disconnectSpy();
      }
    };

    const rafSpy = vi.spyOn(window, 'requestAnimationFrame').mockReturnValue(99);
    const cafSpy = vi.spyOn(window, 'cancelAnimationFrame').mockImplementation(() => {});

    const { unmount } = render(
      <NetworkTopologyCanvas variant="closing" ariaLabel="Closing canvas visibility test" />
    );

    expect(rafSpy).toHaveBeenCalledTimes(1);

    // Off-screen: cancels scheduled frame and pauses CPU animation work
    act(() => {
      ioCallback([{ isIntersecting: false }]);
    });
    expect(cafSpy).toHaveBeenCalledWith(99);

    // Back in viewport: schedules next animation frame cleanly
    act(() => {
      ioCallback([{ isIntersecting: true }]);
    });
    expect(rafSpy).toHaveBeenCalledTimes(2);

    // Document hidden: cancels pending animation frame
    Object.defineProperty(document, 'hidden', { configurable: true, value: true });
    act(() => {
      document.dispatchEvent(new Event('visibilitychange'));
    });
    expect(cafSpy).toHaveBeenCalledTimes(2);

    // Document visible again: resumes loop cleanly
    Object.defineProperty(document, 'hidden', { configurable: true, value: false });
    act(() => {
      document.dispatchEvent(new Event('visibilitychange'));
    });
    expect(rafSpy).toHaveBeenCalledTimes(3);

    unmount();
    expect(disconnectSpy).toHaveBeenCalledTimes(1);

    window.matchMedia = originalMatchMedia;
    globalThis.IntersectionObserver = originalIntersectionObserver;
  });

  it('isolates live 100ms elapsed clock updates inside TestProgressPanel without re-rendering sibling dashboard components', async () => {
    vi.useFakeTimers();
    const siblingRenderSpy = vi.fn();
    let triggerStart = null;

    globalThis.fetch = vi.fn((url, init = {}) => {
      const target = String(url);
      if (target.includes('/api/speedtest/ping')) {
        return new Promise((resolve, reject) => {
          const timer = setTimeout(() => {
            resolve({
              ok: true,
              status: 200,
              text: async () => JSON.stringify({ status: 'ok', protocol: 'HTTP' }),
            });
          }, 1500);
          init.signal?.addEventListener('abort', () => {
            clearTimeout(timer);
            reject(new DOMException('Aborted', 'AbortError'));
          });
        });
      }
      return Promise.resolve({ ok: true, status: 200, text: async () => '{}' });
    });

    const { useSpeedTest } = await import('../../src/hooks/useSpeedTest.js');
    const { MetricCard } = await import('../../src/components/speedtest/MetricCard.jsx');

    function Harness() {
      const speedTest = useSpeedTest();
      triggerStart = () => speedTest.startTest();
      return (
        <div>
          <Profiler id="metric-sibling" onRender={siblingRenderSpy}>
            <MetricCard label="Download Speed" value="0.00" unit="Mbps" detail="Test" />
          </Profiler>
          <TestProgressPanel
            stage={speedTest.stage}
            isRunning={speedTest.isRunning}
            progress={speedTest.progress}
            startedAtMs={speedTest.startedAtMs}
            elapsedMs={speedTest.elapsedMs}
            selectedServer={{ name: 'Primary NETPULSE Node', location: 'Application Host' }}
            result={speedTest.result}
          />
        </div>
      );
    }

    const { unmount } = render(<Harness />);
    const baselineRenders = siblingRenderSpy.mock.calls.length;

    await act(async () => {
      triggerStart();
    });
    const afterStartRenders = siblingRenderSpy.mock.calls.length;
    expect(afterStartRenders).toBeGreaterThanOrEqual(baselineRenders);

    // Advance 650ms during active ping stage (before ping resolves): clock ticks 6x inside leaf without re-rendering Harness or MetricCard
    await act(async () => {
      await vi.advanceTimersByTimeAsync(650);
    });

    expect(screen.getByText(/0\.[67]s/)).toBeInTheDocument();
    expect(siblingRenderSpy.mock.calls.length).toBe(afterStartRenders);

    unmount();
  });

  it('skips redundant limit=100 /api/results requests when all records fit in page 1', async () => {
    const requestedUrls = [];
    globalThis.fetch = vi.fn(async (url) => {
      requestedUrls.push(String(url));
      return {
        ok: true,
        status: 200,
        json: async () => ({
          status: 'ok',
          persistent: true,
          data: [
            {
              id: '65f1a2b3c4d5e6f7a8b9c001',
              testId: 'single-page-1',
              downloadMbps: 120.5,
              uploadMbps: 42.1,
              pingMs: 12.2,
              jitterMs: 1.5,
              packetLossPercent: null,
              packetLossStatus: 'unavailable',
              durationMs: 9000,
              server: { id: 'local-primary', name: 'Primary NETPULSE Node' },
              testedAt: '2026-12-15T12:00:00.000Z',
            },
          ],
          pagination: {
            page: 1,
            limit: 10,
            totalCount: 1,
            totalPages: 1,
            hasNextPage: false,
            hasPrevPage: false,
          },
        }),
      };
    });

    const { result } = renderHook(() => useTestHistory());

    await waitFor(() => {
      expect(result.current.loading).toBe(false);
    });

    expect(requestedUrls).toHaveLength(1);
    expect(requestedUrls[0]).toContain('page=1');
    expect(requestedUrls[0]).toContain('limit=10');
    expect(result.current.analyticsRecords).toHaveLength(1);
  });

  it('renders CountryFlag synchronously for default us flag with lazy image attributes', () => {
    render(<CountryFlag flagCode="us" flag="🇺🇸" label="English" size="sm" />);
    const flagWrapper = screen.getByTestId('language-flag');
    expect(flagWrapper).toHaveAttribute('data-flag-code', 'us');
    const img = flagWrapper.querySelector('img');
    expect(img).not.toBeNull();
    expect(img).toHaveAttribute('loading', 'lazy');
    expect(img).toHaveAttribute('decoding', 'async');
  });
});
