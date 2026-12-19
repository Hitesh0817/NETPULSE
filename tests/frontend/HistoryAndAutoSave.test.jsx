import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent, waitFor, renderHook, act } from '@testing-library/react';
import App from '../../src/App.jsx';
import { useTestHistory } from '../../src/hooks/useTestHistory.js';

const manifestFixture = {
  status: 'ok',
  mode: 'single-server',
  defaultServerId: 'local-primary',
  selectionModes: ['auto', 'manual'],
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
      supportsPacketLoss: false,
    },
  ],
};

function makeBinaryStreamResponse(byteCount) {
  const payload = new Uint8Array(byteCount);
  payload.fill(0x5a);
  return {
    ok: true,
    status: 200,
    body: {
      getReader() {
        let done = false;
        return {
          async read() {
            if (!done) {
              done = true;
              await new Promise((r) => setTimeout(r, 2));
              return { done: false, value: payload };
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

function makeStoredRecord(index, overrides = {}) {
  return {
    id: `65f1a2b3c4d5e6f7a8b9c0${String(index).padStart(2, '0')}`,
    testId: `stored-test-${index}`,
    downloadMbps: 120 + index * 10,
    uploadMbps: 45 + index * 5,
    pingMs: 18 - index,
    jitterMs: 2.4,
    packetLossPercent: null,
    packetLossStatus: 'unavailable',
    peakDownloadMbps: 140 + index * 10,
    peakUploadMbps: 55 + index * 5,
    durationMs: 11200,
    server: {
      id: 'local-primary',
      name: 'Primary NETPULSE Node',
      location: 'Application Host',
    },
    testedAt: new Date(Date.UTC(2026, 11, 15, 10 + index, 0, 0)).toISOString(),
    ...overrides,
  };
}

describe('Phase 5 Frontend — Auto-Save, Guest Fallback, Pagination, Delete & Clear Safeguards', () => {
  const originalXhr = globalThis.XMLHttpRequest;

  beforeEach(() => {
    globalThis.XMLHttpRequest = undefined;
    window.localStorage.clear();
    window.sessionStorage.clear();
    window.history.replaceState({}, '', '/speedtest');
  });

  afterEach(() => {
    globalThis.XMLHttpRequest = originalXhr;
    vi.restoreAllMocks();
  });

  it('auto-saves a completed test once to MongoDB and displays saved confirmation', async () => {
    const savedDocs = [];
    let postCount = 0;

    globalThis.fetch = vi.fn(async (url, init = {}) => {
      const target = String(url);
      const method = (init.method || 'GET').toUpperCase();

      if (target.includes('/api/health')) {
        return {
          ok: true,
          status: 200,
          json: async () => ({
            status: 'ok',
            uptimeSeconds: 90,
            server: manifestFixture.servers[0],
            database: { configured: true, state: 'connected', readyState: 1 },
          }),
        };
      }
      if (target.includes('/api/speedtest/servers')) {
        return { ok: true, status: 200, json: async () => manifestFixture };
      }
      if (target.includes('/api/speedtest/ping')) {
        await new Promise((r) => setTimeout(r, 2));
        return {
          ok: true,
          status: 200,
          text: async () => JSON.stringify({ status: 'ok', protocol: 'HTTP' }),
        };
      }
      if (target.includes('/api/speedtest/download')) {
        const parsed = new URL(target, 'http://localhost');
        const bytes = Number(parsed.searchParams.get('bytes')) || 2 * 1024 * 1024;
        return makeBinaryStreamResponse(bytes);
      }
      if (target.includes('/api/speedtest/upload')) {
        return {
          ok: true,
          status: 200,
          text: async () =>
            JSON.stringify({ status: 'ok', receivedBytes: init.body?.byteLength || 0 }),
        };
      }
      if (target.includes('/api/results') && method === 'POST') {
        postCount += 1;
        const body = JSON.parse(init.body);
        const created = { ...body, id: `65f1a2b3c4d5e6f7a8b9c09${postCount}` };
        savedDocs.unshift(created);
        return {
          ok: true,
          status: 201,
          json: async () => ({ status: 'ok', persistent: true, duplicate: false, data: created }),
        };
      }
      if (target.includes('/api/results') && method === 'GET') {
        return {
          ok: true,
          status: 200,
          json: async () => ({
            status: 'ok',
            persistent: true,
            data: savedDocs,
            pagination: {
              page: 1,
              limit: 10,
              totalCount: savedDocs.length,
              totalPages: 1,
              hasNextPage: false,
              hasPrevPage: false,
            },
          }),
        };
      }
      return { ok: true, status: 200, json: async () => ({}) };
    });

    render(<App />);

    const startBtn = await screen.findByRole('button', { name: /Start Test/i });
    await waitFor(() => expect(startBtn).not.toBeDisabled());

    fireEvent.click(startBtn);

    await waitFor(
      () => {
        expect(screen.getByText(/Saved to persistent MongoDB history/i)).toBeInTheDocument();
      },
      { timeout: 15000 }
    );

    expect(postCount).toBe(1);
    expect(savedDocs).toHaveLength(1);

    // Navigate to History and confirm the saved record is displayed under Persistent MongoDB History
    fireEvent.click(screen.getByRole('button', { name: /View History/i }));
    expect(screen.getByText('Persistent MongoDB History')).toBeInTheDocument();
    expect(screen.getByText('Primary NETPULSE Node')).toBeInTheDocument();
  }, 20000);

  it('never submits POST /api/results when a test is cancelled or fails', async () => {
    let postCount = 0;
    let shouldFailPing = false;

    globalThis.fetch = vi.fn((url, init = {}) => {
      const target = String(url);
      const method = (init.method || 'GET').toUpperCase();

      if (target.includes('/api/results') && method === 'POST') {
        postCount += 1;
        return Promise.resolve({ ok: true, status: 201, json: async () => ({ status: 'ok' }) });
      }
      if (target.includes('/api/results')) {
        return Promise.resolve({
          ok: false,
          status: 503,
          json: async () => ({ code: 'DATABASE_UNAVAILABLE', message: 'Unavailable' }),
        });
      }
      if (target.includes('/api/speedtest/servers')) {
        return Promise.resolve({ ok: true, status: 200, json: async () => manifestFixture });
      }
      if (target.includes('/api/speedtest/ping')) {
        if (shouldFailPing) {
          return Promise.resolve({ ok: false, status: 500, text: async () => 'Server Error' });
        }
        return new Promise((resolve, reject) => {
          const timer = setTimeout(() => {
            resolve({
              ok: true,
              status: 200,
              text: async () => JSON.stringify({ status: 'ok' }),
            });
          }, 500);
          init.signal?.addEventListener('abort', () => {
            clearTimeout(timer);
            reject(new DOMException('Aborted', 'AbortError'));
          });
        });
      }
      return Promise.resolve({
        ok: true,
        status: 200,
        json: async () => ({
          status: 'ok',
          server: manifestFixture.servers[0],
          database: { configured: false, state: 'not_configured', readyState: 0 },
        }),
      });
    });

    render(<App />);

    // 1. Cancelled test must NOT save
    const startBtn = await screen.findByRole('button', { name: /Start Test/i });
    fireEvent.click(startBtn);
    const cancelBtn = await screen.findByRole('button', { name: /Cancel Test/i });
    fireEvent.click(cancelBtn);

    await waitFor(() => {
      expect(screen.getByText('Speed Test Cancelled')).toBeInTheDocument();
    });
    expect(postCount).toBe(0);

    // 2. Failed test must NOT save
    shouldFailPing = true;
    fireEvent.click(screen.getByRole('button', { name: /Retest/i }));
    await waitFor(() => {
      expect(screen.getByText('Speed Test Error')).toBeInTheDocument();
    });
    expect(postCount).toBe(0);
  });

  it('prevents duplicate submissions for the same testId and falls back honestly to temporary guest session on 503', async () => {
    let postAttempts = 0;

    globalThis.fetch = vi.fn(async (url, init = {}) => {
      const method = (init.method || 'GET').toUpperCase();
      if (String(url).includes('/api/results') && method === 'POST') {
        postAttempts += 1;
      }
      return {
        ok: false,
        status: 503,
        json: async () => ({
          status: 'error',
          code: 'DATABASE_UNAVAILABLE',
          persistent: false,
          message: 'MongoDB is not connected.',
        }),
      };
    });

    const { result } = renderHook(() => useTestHistory());

    await waitFor(() => {
      expect(result.current.storageMode).toBe('guest-temporary');
    });

    const completedPayload = {
      testId: 'unique-guest-test-1',
      downloadMbps: 155.4,
      uploadMbps: 48.2,
      pingMs: 12.1,
      jitterMs: 1.9,
      packetLossPercent: null,
      packetLossStatus: 'unavailable',
      durationMs: 9500,
      server: { id: 'local-primary', name: 'Primary NETPULSE Node' },
      timestamp: '2026-12-15T12:30:00.000Z',
      details: {
        download: { peakMbps: 170.2 },
        upload: { peakMbps: 52.1, byteSource: 'server-confirmed' },
      },
    };

    await act(async () => {
      await result.current.saveCompletedResult(completedPayload);
      // Duplicate call with identical testId must be ignored
      await result.current.saveCompletedResult(completedPayload);
    });

    expect(postAttempts).toBe(1);
    expect(result.current.saveStatus.state).toBe('guest-temporary');
    expect(result.current.saveStatus.persistent).toBe(false);
    expect(result.current.saveStatus.message).toMatch(/temporary browser session/i);
    expect(result.current.records).toHaveLength(1);
  });

  it('renders HistoryPage pagination, individual delete, inline Clear History confirmation, and CSV export', async () => {
    let dbRecords = [makeStoredRecord(3), makeStoredRecord(2), makeStoredRecord(1)];
    const deleteCalls = [];
    const clearCalls = [];

    const createObjectUrlSpy = vi.fn(() => 'blob:netpulse-test');
    const revokeObjectUrlSpy = vi.fn();
    globalThis.URL.createObjectURL = createObjectUrlSpy;
    globalThis.URL.revokeObjectURL = revokeObjectUrlSpy;

    globalThis.fetch = vi.fn(async (url, init = {}) => {
      const target = String(url);
      const method = (init.method || 'GET').toUpperCase();

      if (target.includes('/api/health')) {
        return {
          ok: true,
          status: 200,
          json: async () => ({
            status: 'ok',
            uptimeSeconds: 120,
            server: manifestFixture.servers[0],
            database: { configured: true, state: 'connected', readyState: 1 },
          }),
        };
      }
      if (target.includes('/api/speedtest/servers')) {
        return { ok: true, status: 200, json: async () => manifestFixture };
      }
      if (target.includes('/api/speedtest/ping')) {
        return { ok: true, status: 200, text: async () => JSON.stringify({ status: 'ok' }) };
      }
      if (target.includes('/api/results') && method === 'GET') {
        const parsed = new URL(target, 'http://localhost');
        const page = Number(parsed.searchParams.get('page')) || 1;
        const limit = Number(parsed.searchParams.get('limit')) || 10;
        const start = (page - 1) * limit;
        const slice = dbRecords.slice(start, start + limit);
        const totalPages = Math.max(1, Math.ceil(dbRecords.length / limit));
        return {
          ok: true,
          status: 200,
          json: async () => ({
            status: 'ok',
            persistent: true,
            data: slice,
            pagination: {
              page,
              limit,
              totalCount: dbRecords.length,
              totalPages,
              hasNextPage: page < totalPages,
              hasPrevPage: page > 1,
            },
          }),
        };
      }
      if (target.match(/\/api\/results\/[0-9a-f]{24}$/) && method === 'DELETE') {
        const id = target.split('/').pop();
        deleteCalls.push(id);
        dbRecords = dbRecords.filter((item) => item.id !== id);
        return { ok: true, status: 200, json: async () => ({ status: 'ok', deletedId: id }) };
      }
      if (target.endsWith('/api/results') && method === 'DELETE') {
        clearCalls.push(init.headers?.['X-Confirm-Clear']);
        const count = dbRecords.length;
        dbRecords = [];
        return { ok: true, status: 200, json: async () => ({ status: 'ok', deletedCount: count }) };
      }
      return { ok: true, status: 200, json: async () => ({}) };
    });

    render(<App />);

    // Open History page
    fireEvent.click(screen.getAllByRole('link', { name: 'Test History' })[0]);

    await waitFor(() => {
      expect(screen.getByText('Persistent MongoDB History')).toBeInTheDocument();
      expect(screen.getByText('150.0 Mbps')).toBeInTheDocument();
    });

    // Analytics KPIs computed from 3 real records (150, 140, 130 => avg 140.0 Mbps)
    expect(screen.getByText('140.0')).toBeInTheDocument();

    // CSV Export triggers Blob URL creation
    fireEvent.click(screen.getByRole('button', { name: /Export CSV/i }));
    expect(createObjectUrlSpy).toHaveBeenCalledTimes(1);
    expect(screen.getByText(/Exported 3 records to CSV/i)).toBeInTheDocument();

    // Individual row delete removes first record
    const deleteButtons = screen.getAllByRole('button', { name: /Delete test result/i });
    fireEvent.click(deleteButtons[0]);

    await waitFor(() => {
      expect(deleteCalls).toHaveLength(1);
      expect(screen.queryByText('150.0 Mbps')).not.toBeInTheDocument();
    });

    // Clicking Clear History opens inline confirmation safeguard without deleting immediately
    fireEvent.click(screen.getByRole('button', { name: /Clear History/i }));
    expect(screen.getByRole('alertdialog')).toBeInTheDocument();
    expect(clearCalls).toHaveLength(0);

    // Confirming sends X-Confirm-Clear safeguard header and clears table
    fireEvent.click(screen.getByRole('button', { name: /Confirm Clear All/i }));

    await waitFor(() => {
      expect(clearCalls).toEqual(['CLEAR_ALL_HISTORY']);
      expect(screen.getByText(/No recorded speed tests yet/i)).toBeInTheDocument();
    });
  });
});
