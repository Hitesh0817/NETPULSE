import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent, waitFor, act } from '@testing-library/react';
import { SPEED_TEST_STAGES } from '../../src/engine/index.js';
import { SpeedometerGauge } from '../../src/components/speedtest/SpeedometerGauge.jsx';
import { DashboardPage } from '../../src/pages/DashboardPage.jsx';
import { GAUGE_END_ANGLE, GAUGE_START_ANGLE } from '../../src/utils/gaugeScale.js';

describe('Live SpeedometerGauge — Real Samples, Needle Bounds, Interpolation & Lifecycle', () => {
  const originalRaf = window.requestAnimationFrame;
  const originalCancelRaf = window.cancelAnimationFrame;

  beforeEach(() => {
    vi.restoreAllMocks();
  });

  afterEach(() => {
    window.requestAnimationFrame = originalRaf;
    window.cancelAnimationFrame = originalCancelRaf;
  });

  it('displays 0.00 Mbps in READY state and HTTP RTT during PING stage with needle parked at start', () => {
    const { rerender } = render(
      <SpeedometerGauge stage={SPEED_TEST_STAGES.IDLE} isRunning={false} />
    );

    expect(screen.getByTestId('gauge-readout')).toHaveTextContent('0.00');
    expect(screen.getByTestId('gauge-stage-label')).toHaveTextContent('Ready');
    expect(screen.getByRole('button', { name: /Start Test/i })).toBeInTheDocument();
    expect(Number(screen.getByTestId('gauge-needle').getAttribute('data-needle-angle'))).toBe(
      GAUGE_START_ANGLE
    );

    rerender(
      <SpeedometerGauge stage={SPEED_TEST_STAGES.PING} pingMs={18.4} isRunning={true} />
    );

    expect(screen.getByTestId('gauge-stage-label')).toHaveTextContent('Measuring HTTP Latency');
    expect(screen.getByTestId('gauge-readout')).toHaveTextContent('18.4');
    expect(screen.getByTestId('gauge-unit')).toHaveTextContent('ms HTTP RTT');
    expect(screen.getByRole('button', { name: /Cancel Test/i })).toBeInTheDocument();
    expect(Number(screen.getByTestId('gauge-needle').getAttribute('data-needle-angle'))).toBe(
      GAUGE_START_ANGLE
    );
  });

  it('smoothly interpolates live DOWNLOAD and UPLOAD samples, adapts scale above 1G, and stops animation on COMPLETE/CANCEL/ERROR', () => {
    const queuedFrames = [];
    let nextFrameId = 1;
    const cancelSpy = vi.fn((id) => {
      const idx = queuedFrames.findIndex((item) => item.id === id);
      if (idx !== -1) queuedFrames.splice(idx, 1);
    });

    window.requestAnimationFrame = vi.fn((cb) => {
      const id = nextFrameId;
      nextFrameId += 1;
      queuedFrames.push({ id, cb });
      return id;
    });
    window.cancelAnimationFrame = cancelSpy;

    const flushFrames = (count, stepMs = 40) => {
      let now = 1000;
      for (let i = 0; i < count; i += 1) {
        const next = queuedFrames.shift();
        if (!next) break;
        now += stepMs;
        act(() => {
          next.cb(now);
        });
      }
    };

    const { rerender, unmount } = render(
      <SpeedometerGauge
        stage={SPEED_TEST_STAGES.DOWNLOAD}
        speedMbps={240.5}
        peakSpeedMbps={240.5}
        isRunning={true}
      />
    );

    expect(screen.getByTestId('gauge-stage-label')).toHaveTextContent('Testing Download');
    const svg = screen.getByRole('img');
    expect(svg).toHaveAttribute('data-animating', 'true');
    expect(svg).toHaveAttribute('data-scale-max', '1000');

    // Step animation frames and verify needle moves within strict [135, 405] range toward real 240.5 Mbps
    flushFrames(25, 45);
    const downloadReadout = Number.parseFloat(screen.getByTestId('gauge-readout').textContent);
    const downloadAngle = Number(
      screen.getByTestId('gauge-needle').getAttribute('data-needle-angle')
    );
    expect(downloadReadout).toBeGreaterThan(200);
    expect(downloadReadout).toBeLessThanOrEqual(240.5);
    expect(downloadAngle).toBeGreaterThan(GAUGE_START_ANGLE);
    expect(downloadAngle).toBeLessThanOrEqual(GAUGE_END_ANGLE);

    // Switch to UPLOAD with ultra-high real speed (>1000 Mbps) to verify adaptive scale & server-confirmed tag
    rerender(
      <SpeedometerGauge
        stage={SPEED_TEST_STAGES.UPLOAD}
        speedMbps={1450}
        peakSpeedMbps={1450}
        uploadByteSource="server-confirmed"
        isRunning={true}
      />
    );
    flushFrames(30, 45);
    expect(screen.getByTestId('gauge-stage-label')).toHaveTextContent('Testing Upload');
    expect(screen.getByText(/Server-confirmed bytes/i)).toBeInTheDocument();
    expect(screen.getByRole('img')).toHaveAttribute('data-scale-max', '2500');
    const uploadAngle = Number(
      screen.getByTestId('gauge-needle').getAttribute('data-needle-angle')
    );
    expect(uploadAngle).toBeGreaterThan(GAUGE_START_ANGLE);
    expect(uploadAngle).toBeLessThanOrEqual(GAUGE_END_ANGLE);

    // COMPLETE: keeps final download speed on gauge, displays both final Down & Up, stops animation, enables Retest
    rerender(
      <SpeedometerGauge
        stage={SPEED_TEST_STAGES.COMPLETE}
        speedMbps={240.5}
        finalDownloadMbps={240.5}
        finalUploadMbps={92.4}
        peakSpeedMbps={240.5}
        isRunning={false}
      />
    );
    expect(screen.getByRole('img')).toHaveAttribute('data-animating', 'false');
    expect(screen.getByTestId('gauge-readout')).toHaveTextContent('240.5');
    expect(screen.getByTestId('gauge-final-summary')).toHaveTextContent('240.5 Mbps');
    expect(screen.getByTestId('gauge-final-summary')).toHaveTextContent('92.40 Mbps');
    expect(screen.getByRole('button', { name: /Retest/i })).toBeInTheDocument();

    // Trigger a mid-flight live sample and cancel immediately before convergence to confirm rAF cleanup
    rerender(
      <SpeedometerGauge
        stage={SPEED_TEST_STAGES.DOWNLOAD}
        speedMbps={620}
        peakSpeedMbps={620}
        isRunning={true}
      />
    );
    flushFrames(2, 16);

    // CANCELLED: cancels pending rAF immediately, stops animation, and resets needle to 0.00 / START_ANGLE
    rerender(
      <SpeedometerGauge stage={SPEED_TEST_STAGES.CANCELLED} speedMbps={null} isRunning={false} />
    );
    expect(cancelSpy).toHaveBeenCalled();
    expect(screen.getByRole('img', { name: /Speedometer reading/i })).toHaveAttribute(
      'data-animating',
      'false'
    );
    expect(screen.getByTestId('gauge-readout')).toHaveTextContent('0.00');
    expect(Number(screen.getByTestId('gauge-needle').getAttribute('data-needle-angle'))).toBe(
      GAUGE_START_ANGLE
    );

    // ERROR: stops animation and resets needle cleanly
    rerender(
      <SpeedometerGauge stage={SPEED_TEST_STAGES.ERROR} speedMbps={null} isRunning={false} />
    );
    expect(screen.getByRole('img', { name: /Speedometer reading/i })).toHaveAttribute(
      'data-animating',
      'false'
    );
    expect(screen.getByTestId('gauge-stage-label')).toHaveTextContent('Test Interrupted');
    expect(Number(screen.getByTestId('gauge-needle').getAttribute('data-needle-angle'))).toBe(
      GAUGE_START_ANGLE
    );

    unmount();
  });

  it('drives separate live download and upload gauge readings from real SpeedTestEngine callbacks on DashboardPage', async () => {
    const originalXhr = globalThis.XMLHttpRequest;
    globalThis.XMLHttpRequest = undefined;

    const observedStages = new Set();

    globalThis.fetch = vi.fn(async (url, init = {}) => {
      const target = String(url);
      if (target.includes('/api/speedtest/servers')) {
        return {
          ok: true,
          status: 200,
          json: async () => ({
            status: 'ok',
            mode: 'single-server',
            defaultServerId: 'local-primary',
            servers: [
              {
                id: 'local-primary',
                name: 'Primary NETPULSE Node',
                location: 'Application Host',
                endpoints: {
                  ping: '/api/speedtest/ping?serverId=local-primary',
                  download: '/api/speedtest/download?serverId=local-primary',
                  upload: '/api/speedtest/upload?serverId=local-primary',
                },
                isPrimary: true,
                available: true,
              },
            ],
          }),
        };
      }
      if (target.includes('/api/speedtest/ping')) {
        await new Promise((r) => setTimeout(r, 3));
        return { ok: true, status: 200, text: async () => JSON.stringify({ status: 'ok' }) };
      }
      if (target.includes('/api/speedtest/download')) {
        const bytes = new Uint8Array(2 * 1024 * 1024);
        await new Promise((r) => setTimeout(r, 5));
        return { ok: true, status: 200, arrayBuffer: async () => bytes.buffer };
      }
      if (target.includes('/api/speedtest/upload')) {
        await new Promise((r) => setTimeout(r, 5));
        return {
          ok: true,
          status: 200,
          text: async () =>
            JSON.stringify({ status: 'ok', receivedBytes: init.body?.byteLength || 0 }),
        };
      }
      return { ok: true, status: 200, json: async () => ({ status: 'ok' }) };
    });

    try {
      render(
        <DashboardPage
          isDark={true}
          health={{
            status: 'ok',
            uptimeSeconds: 60,
            server: { id: 'local-primary', name: 'Primary NETPULSE Node', location: 'Host' },
            database: { configured: false, state: 'not_configured', readyState: 0 },
          }}
          healthLoading={false}
          healthError={null}
          networkInfo={{ online: true, supported: false }}
          onRefreshHealth={vi.fn()}
        />
      );

      const startBtn = await screen.findByRole('button', { name: /Start Test/i });
      await waitFor(() => expect(startBtn).not.toBeDisabled());
      fireEvent.click(startBtn);

      const observer = setInterval(() => {
        const label = screen.queryByTestId('gauge-stage-label')?.textContent;
        if (label) observedStages.add(label);
      }, 20);

      try {
        await waitFor(
          () => {
            expect(screen.getByTestId('gauge-final-summary')).toBeInTheDocument();
          },
          { timeout: 15000 }
        );
      } finally {
        clearInterval(observer);
      }

      // Final gauge retains final download speed and displays both final Down & Up summaries
      expect(screen.getByTestId('gauge-stage-label')).toHaveTextContent('Download Result');
      expect(Number.parseFloat(screen.getByTestId('gauge-readout').textContent)).toBeGreaterThan(0);
      expect(screen.getByTestId('gauge-final-summary')).toHaveTextContent(/Down/i);
      expect(screen.getByTestId('gauge-final-summary')).toHaveTextContent(/Up/i);
      expect(screen.getByRole('img', { name: /Speedometer reading/i })).toHaveAttribute(
        'data-animating',
        'false'
      );
      expect(observedStages.size).toBeGreaterThan(0);
    } finally {
      globalThis.XMLHttpRequest = originalXhr;
    }
  }, 20000);
});
