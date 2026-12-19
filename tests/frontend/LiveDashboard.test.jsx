import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { DashboardPage } from '../../src/pages/DashboardPage.jsx';

const baseHealth = {
  status: 'ok',
  service: 'NETPULSE API',
  uptimeSeconds: 120,
  measuredHttpRttMs: 4.2,
  server: {
    id: 'local-primary',
    name: 'Primary NETPULSE Node',
    location: 'Application Host',
    available: true,
    supportsPacketLoss: false,
  },
  database: {
    configured: false,
    state: 'not_configured',
    readyState: 0,
  },
};

const baseNetworkInfo = {
  online: true,
  supported: false,
  effectiveType: null,
  downlinkEstimateMbps: null,
  rttEstimateMs: null,
  saveData: false,
};

function makeBinaryStreamResponse(byteCount, delayMs = 8) {
  const payload = new Uint8Array(byteCount);
  payload.fill(0x5a);
  const half = Math.floor(byteCount / 2);

  return {
    ok: true,
    status: 200,
    body: {
      getReader() {
        let step = 0;
        return {
          async read() {
            if (step === 0) {
              step = 1;
              await new Promise((r) => setTimeout(r, delayMs));
              return { done: false, value: payload.subarray(0, half) };
            }
            if (step === 1) {
              step = 2;
              await new Promise((r) => setTimeout(r, delayMs));
              return { done: false, value: payload.subarray(half) };
            }
            return { done: true, value: undefined };
          },
          releaseLock() {},
        };
      },
    },
    arrayBuffer: async () => payload.buffer,
  };
}

describe('Phase 3 Live Dashboard — Engine-to-UI Integration', () => {
  const originalXhr = globalThis.XMLHttpRequest;
  const originalClipboard = navigator.clipboard;

  beforeEach(() => {
    // Use fetch transport path inside jsdom so globalThis.fetch intercepts all binary transfers cleanly
    globalThis.XMLHttpRequest = undefined;
  });

  afterEach(() => {
    globalThis.XMLHttpRequest = originalXhr;
    Object.defineProperty(navigator, 'clipboard', {
      configurable: true,
      value: originalClipboard,
    });
    vi.restoreAllMocks();
  });

  it('runs SpeedTestEngine end-to-end, updates live metrics & charts, and copies real results', async () => {
    const writeTextMock = vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(navigator, 'clipboard', {
      configurable: true,
      value: { writeText: writeTextMock },
    });

    const manifest = {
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
    };

    const requestedUrls = [];
    globalThis.fetch = vi.fn(async (url, init = {}) => {
      const target = String(url);
      requestedUrls.push(target);

      if (target.includes('/api/speedtest/servers')) {
        return { ok: true, status: 200, json: async () => manifest };
      }

      if (target.includes('/api/speedtest/ping')) {
        await new Promise((r) => setTimeout(r, 4));
        return {
          ok: true,
          status: 200,
          text: async () => JSON.stringify({ status: 'ok', protocol: 'HTTP', serverId: 'local-primary' }),
        };
      }

      if (target.includes('/api/speedtest/download')) {
        const parsed = new URL(target, 'http://localhost');
        const requestedBytes = Number(parsed.searchParams.get('bytes')) || 2 * 1024 * 1024;
        return makeBinaryStreamResponse(requestedBytes, 2);
      }

      if (target.includes('/api/speedtest/upload')) {
        const bodyLength = init.body?.byteLength || 0;
        await new Promise((r) => setTimeout(r, 2));
        return {
          ok: true,
          status: 200,
          text: async () =>
            JSON.stringify({
              status: 'ok',
              receivedBytes: bodyLength,
              serverId: 'local-primary',
              persisted: false,
            }),
        };
      }

      return { ok: true, status: 200, json: async () => baseHealth };
    });

    render(
      <DashboardPage
        isDark={true}
        health={baseHealth}
        healthLoading={false}
        healthError={null}
        networkInfo={baseNetworkInfo}
        onRefreshHealth={vi.fn()}
      />
    );

    // Wait for initial server manifest & probe to settle
    await waitFor(() => {
      expect(screen.getByRole('button', { name: /Start Test/i })).not.toBeDisabled();
    });

    fireEvent.click(screen.getByRole('button', { name: /Start Test/i }));

    // While running, Cancel Test is displayed instead of Start Test (prevents duplicate runs)
    await waitFor(() => {
      expect(screen.getByRole('button', { name: /Cancel Test/i })).toBeInTheDocument();
    });

    // Wait for full Ping -> Download -> Upload -> Complete cycle to finish
    await waitFor(
      () => {
        expect(screen.getByRole('button', { name: /Retest/i })).toBeInTheDocument();
      },
      { timeout: 15000 }
    );

    // Verify speedometer shows real computed throughput (not 0.00)
    const readoutText = screen.getByTestId('gauge-readout').textContent;
    expect(Number.parseFloat(readoutText)).toBeGreaterThan(0);

    // Verify completion metadata & server-confirmed upload acknowledgement
    expect(screen.getByText(/Upload confirmed by server/i)).toBeInTheDocument();
    expect(screen.getByText('100%')).toBeInTheDocument();
    expect(screen.getByText('N/A')).toBeInTheDocument();

    // Verify all three Chart.js tabs received real recorded samples and show Avg/Max/Min
    const downloadTab = screen.getByRole('tab', { name: /Download \(\d+\)/i });
    const uploadTab = screen.getByRole('tab', { name: /Upload \(\d+\)/i });
    const latencyTab = screen.getByRole('tab', { name: /HTTP Latency \(\d+\)/i });

    expect(downloadTab).toBeInTheDocument();
    expect(uploadTab).toBeInTheDocument();
    expect(latencyTab).toBeInTheDocument();

    fireEvent.click(latencyTab);
    expect(screen.getByText(/^\d+ samples$/i)).toBeInTheDocument();

    // Verify Copy Results copies actual measured metrics
    fireEvent.click(screen.getByRole('button', { name: /Copy Results/i }));
    await waitFor(() => {
      expect(writeTextMock).toHaveBeenCalledTimes(1);
    });
    const copiedPayload = writeTextMock.mock.calls[0][0];
    expect(copiedPayload).toContain('NETPULSE Speed Test Results');
    expect(copiedPayload).toContain('Download:');
    expect(copiedPayload).toContain('Upload:');
    expect(copiedPayload).toContain('Ping (HTTP):');
    expect(copiedPayload).toContain('Packet Loss: N/A');

    // Verify backend endpoints were actually hit
    expect(requestedUrls.some((u) => u.includes('/api/speedtest/download'))).toBe(true);
    expect(requestedUrls.some((u) => u.includes('/api/speedtest/upload'))).toBe(true);
  }, 20000);

  it('cancels an in-flight speed test cleanly via Cancel Test button', async () => {
    let pingAbortTriggered = false;

    globalThis.fetch = vi.fn((url, init = {}) => {
      const target = String(url);
      if (target.includes('/api/speedtest/servers')) {
        return Promise.resolve({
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
        });
      }

      // First probe succeeds fast during initial mount; test ping hangs until cancelled
      if (target.includes('/api/speedtest/ping') && !target.includes('_seq=10')) {
        return new Promise((resolve, reject) => {
          const timer = setTimeout(() => {
            resolve({
              ok: true,
              status: 200,
              text: async () => JSON.stringify({ status: 'ok', protocol: 'HTTP' }),
            });
          }, 500);

          init.signal?.addEventListener('abort', () => {
            clearTimeout(timer);
            pingAbortTriggered = true;
            reject(new DOMException('Aborted', 'AbortError'));
          });
        });
      }

      return Promise.resolve({ ok: true, status: 200, json: async () => baseHealth });
    });

    render(
      <DashboardPage
        isDark={true}
        health={baseHealth}
        healthLoading={false}
        healthError={null}
        networkInfo={baseNetworkInfo}
        onRefreshHealth={vi.fn()}
      />
    );

    const startBtn = await screen.findByRole('button', { name: /Start Test/i });
    fireEvent.click(startBtn);

    const cancelBtn = await screen.findByRole('button', { name: /Cancel Test/i });
    fireEvent.click(cancelBtn);

    await waitFor(() => {
      expect(screen.getByText('Speed Test Cancelled')).toBeInTheDocument();
    });
    expect(pingAbortTriggered).toBe(true);
    expect(screen.getByRole('button', { name: /Retest/i })).toBeInTheDocument();
  });

  it('supports manual server selection and routes SpeedTestEngine traffic to the chosen server', async () => {
    const multiManifest = {
      status: 'ok',
      mode: 'multi-server',
      defaultServerId: 'node-alpha',
      selectionModes: ['auto', 'manual'],
      servers: [
        {
          id: 'node-alpha',
          name: 'Alpha Node',
          location: 'Host Alpha',
          endpoints: {
            ping: '/api/speedtest/ping?serverId=node-alpha',
            download: '/api/speedtest/download?serverId=node-alpha',
            upload: '/api/speedtest/upload?serverId=node-alpha',
          },
          isPrimary: true,
          available: true,
        },
        {
          id: 'node-beta',
          name: 'Beta Node',
          location: 'Host Beta',
          endpoints: {
            ping: '/api/speedtest/ping?serverId=node-beta',
            download: '/api/speedtest/download?serverId=node-beta',
            upload: '/api/speedtest/upload?serverId=node-beta',
          },
          isPrimary: false,
          available: true,
        },
      ],
    };

    const pingCallsAfterSelect = [];
    let trackingRunCalls = false;

    globalThis.fetch = vi.fn(async (url) => {
      const target = String(url);
      if (trackingRunCalls && target.includes('/api/speedtest/ping')) {
        pingCallsAfterSelect.push(target);
      }

      if (target.includes('/api/speedtest/servers')) {
        return { ok: true, status: 200, json: async () => multiManifest };
      }
      if (target.includes('/api/speedtest/ping')) {
        // Return error on the actual run after recording URL so test finishes instantaneously
        if (trackingRunCalls) {
          return { ok: false, status: 500, text: async () => 'Server Error' };
        }
        return { ok: true, status: 200, text: async () => JSON.stringify({ status: 'ok' }) };
      }
      return { ok: true, status: 200, json: async () => baseHealth };
    });

    render(
      <DashboardPage
        isDark={true}
        health={baseHealth}
        healthLoading={false}
        healthError={null}
        networkInfo={baseNetworkInfo}
        onRefreshHealth={vi.fn()}
      />
    );

    const selectEl = await screen.findByLabelText(/Select test server/i);
    await waitFor(() => {
      expect(selectEl).not.toBeDisabled();
    });

    // Manually select Beta Node
    fireEvent.change(selectEl, { target: { value: 'node-beta' } });

    await waitFor(() => {
      expect(selectEl).toHaveValue('node-beta');
      expect(screen.getByRole('button', { name: 'Manual' })).toHaveAttribute('aria-pressed', 'true');
    });

    trackingRunCalls = true;
    fireEvent.click(screen.getByRole('button', { name: /Start Test/i }));

    await waitFor(() => {
      expect(screen.getByRole('alert')).toBeInTheDocument();
    });

    // Confirm SpeedTestEngine targeted node-beta and surfaced the HTTP 500 failure clearly
    expect(pingCallsAfterSelect.length).toBeGreaterThan(0);
    expect(pingCallsAfterSelect.every((u) => u.includes('serverId=node-beta'))).toBe(true);
    expect(screen.getByText('Speed Test Error')).toBeInTheDocument();
    expect(screen.getByText(/status 500/i)).toBeInTheDocument();
  });

  it('aborts an in-flight test and suppresses completion callbacks when navigating away (unmounting DashboardPage)', async () => {
    const onTestComplete = vi.fn();
    let downloadAborted = false;

    globalThis.fetch = vi.fn((url, init = {}) => {
      const target = String(url);
      if (target.includes('/api/speedtest/servers')) {
        return Promise.resolve({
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
        });
      }

      if (target.includes('/api/speedtest/ping')) {
        return Promise.resolve({
          ok: true,
          status: 200,
          text: async () => JSON.stringify({ status: 'ok', protocol: 'HTTP' }),
        });
      }

      if (target.includes('/api/speedtest/download')) {
        return new Promise((_resolve, reject) => {
          init.signal?.addEventListener('abort', () => {
            downloadAborted = true;
            reject(new DOMException('Aborted', 'AbortError'));
          });
        });
      }

      return Promise.resolve({ ok: true, status: 200, json: async () => baseHealth });
    });

    const { unmount } = render(
      <DashboardPage
        isDark={true}
        health={baseHealth}
        healthLoading={false}
        healthError={null}
        networkInfo={baseNetworkInfo}
        onRefreshHealth={vi.fn()}
        onTestComplete={onTestComplete}
      />
    );

    const startBtn = await screen.findByRole('button', { name: /Start Test/i });
    fireEvent.click(startBtn);

    await waitFor(() => {
      expect(globalThis.fetch).toHaveBeenCalledWith(
        expect.stringContaining('/api/speedtest/download'),
        expect.any(Object)
      );
    });

    // Simulate navigating away from DashboardPage while download streams are active
    unmount();

    await waitFor(() => {
      expect(downloadAborted).toBe(true);
    });
    expect(onTestComplete).not.toHaveBeenCalled();
  });
});
