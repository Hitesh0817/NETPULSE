import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import { HistoryPage } from '../../src/pages/HistoryPage.jsx';
import { buildHistoryCsv } from '../../src/utils/csvExport.js';

describe('Phase 6.1 Security Regression Suite — Frontend Rendering & CSV Safety', () => {
  beforeEach(() => {
    window.localStorage.clear();
    window.sessionStorage.clear();
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('escapes HTML/script payloads rendered from history server names or API error text via safe JSX bindings', async () => {
    const xssPayload = '<img src=x onerror="alert(1)"><script>window.__xss=1</script>';
    const historyState = {
      records: [
        {
          id: '65f1a2b3c4d5e6f7a8b9c001',
          testId: 'sec-test-1',
          downloadMbps: 120.5,
          uploadMbps: 42.1,
          pingMs: 12.4,
          jitterMs: 1.5,
          packetLossPercent: null,
          packetLossStatus: 'unavailable',
          durationMs: 10000,
          server: { id: 'node-xss', name: xssPayload, location: 'Test' },
          testedAt: '2026-12-15T12:00:00.000Z',
        },
      ],
      analyticsRecords: [],
      storageMode: 'mongodb',
      isPersistent: true,
      pagination: {
        page: 1,
        limit: 10,
        totalCount: 1,
        totalPages: 1,
        hasNextPage: false,
        hasPrevPage: false,
      },
      loading: false,
      mutating: false,
      error: xssPayload,
      loadHistory: vi.fn(),
      deleteResult: vi.fn(),
      clearHistory: vi.fn(),
      goToPage: vi.fn(),
      changeLimit: vi.fn(),
    };

    const { container } = render(
      <HistoryPage
        isDark={true}
        health={{ uptimeSeconds: 60, database: { state: 'connected' } }}
        healthLoading={false}
        onRefreshHealth={vi.fn()}
        onNavigateToTest={vi.fn()}
        history={historyState}
      />
    );

    await waitFor(() => {
      expect(screen.getAllByText(xssPayload).length).toBeGreaterThanOrEqual(1);
    });

    expect(container.querySelector('script')).toBeNull();
    expect(container.querySelector('img')).toBeNull();
    expect(window.__xss).toBeUndefined();
  });

  it('neutralizes CSV spreadsheet formula injection in exported records', () => {
    const csv = buildHistoryCsv([
      {
        testedAt: '2026-12-15T12:00:00.000Z',
        downloadMbps: 150,
        uploadMbps: 50,
        pingMs: 10,
        jitterMs: 1,
        packetLossStatus: 'unavailable',
        durationMs: 5000,
        server: { id: '=HYPERLINK("http://evil.test","click")', name: '+cmd|"/C calc"!A0' },
      },
    ]);

    expect(csv).toContain(`"'=HYPERLINK(""http://evil.test"",""click"")"`);
    expect(csv).toContain(`"'+cmd|""/C calc""!A0"`);
  });
});
