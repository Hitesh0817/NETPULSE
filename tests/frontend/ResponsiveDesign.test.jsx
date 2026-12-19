import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent, waitFor, within } from '@testing-library/react';
import App from '../../src/App.jsx';
import { DashboardPage } from '../../src/pages/DashboardPage.jsx';
import { HistoryPage } from '../../src/pages/HistoryPage.jsx';
import { HomePage } from '../../src/pages/HomePage.jsx';
import { AboutPage } from '../../src/pages/AboutPage.jsx';
import { ServerSelector } from '../../src/components/speedtest/ServerSelector.jsx';
import { ConnectionStatusBar } from '../../src/components/speedtest/ConnectionStatusBar.jsx';
import { LANGUAGE_STORAGE_KEY, clearI18nRuntimeQueues } from '../../src/i18n/I18nContext.jsx';
import { WORLD_LANGUAGES } from '../../src/i18n/catalog.js';

const VIEWPORT_MATRIX = [
  { label: 'Mobile 320x640', width: 320, height: 640 },
  { label: 'Mobile 360x800', width: 360, height: 800 },
  { label: 'Mobile 375x812', width: 375, height: 812 },
  { label: 'Mobile 390x844', width: 390, height: 844 },
  { label: 'Mobile 430x932', width: 430, height: 932 },
  { label: 'Tablet 768x1024', width: 768, height: 1024 },
  { label: 'Tablet 820x1180', width: 820, height: 1180 },
  { label: 'Tablet Landscape 1024x768', width: 1024, height: 768 },
  { label: 'Laptop 1280x720', width: 1280, height: 720 },
  { label: 'Laptop 1366x768', width: 1366, height: 768 },
  { label: 'Desktop 1440x900', width: 1440, height: 900 },
  { label: 'Desktop 1920x1080', width: 1920, height: 1080 },
  { label: 'Ultrawide 2560x1440', width: 2560, height: 1440 },
];

const SERVER_FIXTURE = {
  id: 'local-primary',
  name: 'Primary NETPULSE Node With Long Host Description',
  location: 'Application Host Cluster',
  basePath: '/api/speedtest',
  endpoints: {
    ping: '/api/speedtest/ping?serverId=local-primary',
    download: '/api/speedtest/download?serverId=local-primary',
    upload: '/api/speedtest/upload?serverId=local-primary',
  },
  isPrimary: true,
  available: true,
  supportsPacketLoss: false,
  measuredRttMs: 9.4,
};

const HISTORY_RECORD_FIXTURE = {
  id: '65f1a2b3c4d5e6f7a8b9c011',
  testId: 'responsive-test-1',
  downloadMbps: 245.8,
  uploadMbps: 92.4,
  pingMs: 11.2,
  jitterMs: 1.8,
  packetLossPercent: null,
  packetLossStatus: 'unavailable',
  peakDownloadMbps: 270.1,
  peakUploadMbps: 101.3,
  durationMs: 12400,
  server: {
    id: 'local-primary',
    name: 'Primary NETPULSE Observatory Frankfurt Edge Node',
    location: 'Frankfurt am Main, Germany',
  },
  testedAt: '2026-12-15T14:20:00.000Z',
};

function setMockViewport(width, height) {
  Object.defineProperty(window, 'innerWidth', {
    configurable: true,
    writable: true,
    value: width,
  });
  Object.defineProperty(window, 'innerHeight', {
    configurable: true,
    writable: true,
    value: height,
  });
  Object.defineProperty(HTMLElement.prototype, 'clientWidth', {
    configurable: true,
    value: width,
  });
}

function createResponsiveAppFetchMock() {
  return vi.fn(async (url, init = {}) => {
    const target = String(url);

    if (target.includes('/api/i18n/languages')) {
      return {
        ok: true,
        status: 200,
        json: async () => ({
          status: 'ok',
          defaultLanguage: 'en',
          provider: 'catalog',
          count: WORLD_LANGUAGES.length,
          languages: WORLD_LANGUAGES,
        }),
      };
    }

    if (target.includes('/api/i18n/translate')) {
      const payload = JSON.parse(init.body || '{}');
      const translations = {};
      for (const text of payload.texts || []) {
        translations[text] = payload.targetLanguage === 'ar' ? `[AR] ${text}` : text;
      }
      return {
        ok: true,
        status: 200,
        json: async () => ({
          status: 'ok',
          targetLanguage: payload.targetLanguage,
          rtl: payload.targetLanguage === 'ar',
          provider: 'mock',
          translations,
        }),
      };
    }

    if (target.includes('/api/speedtest/servers')) {
      return {
        ok: true,
        status: 200,
        json: async () => ({
          status: 'ok',
          mode: 'single-server',
          defaultServerId: 'local-primary',
          selectionModes: ['auto', 'manual'],
          servers: [SERVER_FIXTURE],
        }),
      };
    }

    if (target.includes('/api/results')) {
      return {
        ok: true,
        status: 200,
        json: async () => ({
          status: 'ok',
          persistent: true,
          data: [HISTORY_RECORD_FIXTURE],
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
    }

    return {
      ok: true,
      status: 200,
      json: async () => ({
        status: 'ok',
        uptimeSeconds: 120,
        measuredHttpRttMs: 9.4,
        server: SERVER_FIXTURE,
        database: { configured: true, state: 'connected', readyState: 1 },
      }),
    };
  });
}

describe('Phase 6.5 Responsive Design & Cross-Device Optimization', () => {
  beforeEach(() => {
    document.documentElement.classList.add('dark');
    document.documentElement.dir = 'ltr';
    document.documentElement.lang = 'en';
    window.localStorage.clear();
    window.sessionStorage.clear();
    clearI18nRuntimeQueues();
    window.history.replaceState({}, '', '/');
    globalThis.fetch = createResponsiveAppFetchMock();
  });

  afterEach(() => {
    delete HTMLElement.prototype.clientWidth;
    vi.restoreAllMocks();
  });

  it('renders Home, Dashboard, History, and About with horizontal overflow guard across all 13 target viewports', () => {
    for (const vp of VIEWPORT_MATRIX) {
      setMockViewport(vp.width, vp.height);

      const { container, unmount } = render(
        <div>
          <HomePage onStartSpeedTest={vi.fn()} onNavigate={vi.fn()} historyCount={2} />
          <DashboardPage
            isDark
            health={{
              status: 'ok',
              measuredHttpRttMs: 8.1,
              server: SERVER_FIXTURE,
              database: { state: 'connected' },
            }}
            healthLoading={false}
            healthError={null}
            networkInfo={{ online: true, supported: true, effectiveType: '4g' }}
            onRefreshHealth={vi.fn()}
            onTestComplete={vi.fn()}
          />
          <HistoryPage
            isDark
            health={{ uptimeSeconds: 120, database: { state: 'connected' } }}
            healthLoading={false}
            onRefreshHealth={vi.fn()}
            onNavigateToTest={vi.fn()}
            history={{
              records: [HISTORY_RECORD_FIXTURE],
              analyticsRecords: [HISTORY_RECORD_FIXTURE],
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
              error: null,
            }}
          />
          <AboutPage onNavigateToTest={vi.fn()} />
        </div>
      );

      expect(screen.getByTestId('gauge-readout')).toBeInTheDocument();
      expect(screen.getByText('245.8 Mbps')).toBeInTheDocument();
      expect(
        screen.getByRole('heading', { name: 'Engineering Clarity Into Connectivity.' })
      ).toBeInTheDocument();

      // Verify balanced Dashboard metric grid for tablets & desktops
      const metricsSection = screen.getByRole('region', { name: 'Network Performance Metrics' });
      const metricGrid = metricsSection.querySelector('.grid');
      expect(metricGrid.className).toContain('md:grid-cols-6');
      expect(metricGrid.className).toContain('xl:grid-cols-5');

      // Verify gauge responsive cap fits within 320px viewports cleanly
      const gaugeWrapper = container.querySelector('.max-w-\\[300px\\]');
      expect(gaugeWrapper).not.toBeNull();
      expect(gaugeWrapper.className).toContain('sm:max-w-[380px]');

      unmount();
    }
  }, 15000);

  it('prevents App shell horizontal overflow and keeps sticky header working via overflow-x-clip', () => {
    setMockViewport(320, 640);
    render(<App initialIntro={false} />);

    const appShell = screen.getByTestId('app-shell');
    expect(appShell).toBeInTheDocument();
    expect(appShell.className).toContain('overflow-x-clip');

    const mainEl = document.querySelector('main');
    expect(mainEl).not.toBeNull();
    expect(mainEl.className).toContain('min-w-0');
  });

  it('keeps ServerSelector select constrained within 320px containers and applies >= 44px mobile touch heights', () => {
    setMockViewport(320, 640);

    render(
      <ServerSelector
        manifest={{ mode: 'single-server' }}
        servers={[SERVER_FIXTURE]}
        selectionMode="manual"
        selectedServer={SERVER_FIXTURE}
        loading={false}
        probing={false}
        error={null}
        disabled={false}
        onSelectAuto={vi.fn()}
        onSelectManual={vi.fn()}
        onRefresh={vi.fn()}
      />
    );

    const selectEl = screen.getByRole('combobox', { name: 'Select test server' });
    expect(selectEl.className).toContain('w-full');
    expect(selectEl.className).toContain('min-w-0');
    expect(selectEl.className).toContain('min-h-[44px]');
    expect(selectEl.className).toContain('sm:max-w-[260px]');

    const autoBtn = screen.getByRole('button', { name: 'Auto' });
    const manualBtn = screen.getByRole('button', { name: 'Manual' });
    expect(autoBtn.className).toContain('min-h-[40px]');
    expect(manualBtn.className).toContain('min-h-[40px]');
  });

  it('uses single-DOM responsive card rows with data-label attributes on HistoryPage without duplicate DOM nodes', () => {
    setMockViewport(375, 812);

    render(
      <HistoryPage
        isDark
        health={{ uptimeSeconds: 95, database: { state: 'connected' } }}
        healthLoading={false}
        onRefreshHealth={vi.fn()}
        onNavigateToTest={vi.fn()}
        history={{
          records: [HISTORY_RECORD_FIXTURE],
          analyticsRecords: [HISTORY_RECORD_FIXTURE],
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
          error: null,
        }}
      />
    );

    // Single-DOM guarantee: each speed value renders once
    expect(screen.getAllByText('245.8 Mbps')).toHaveLength(1);
    expect(screen.getAllByText('92.40 Mbps')).toHaveLength(1);

    const row = screen.getByText('245.8 Mbps').closest('tr');
    expect(row.className).toContain('grid');
    expect(row.className).toContain('grid-cols-2');
    expect(row.className).toContain('md:table-row');

    const downloadCell = screen.getByText('245.8 Mbps').closest('td');
    expect(downloadCell).toHaveAttribute('data-label', 'Download');
    expect(downloadCell.className).toContain('before:content-[attr(data-label)]');
    expect(downloadCell.className).toContain('md:before:hidden');

    const deleteBtn = screen.getByRole('button', { name: /Delete test result from/i });
    expect(deleteBtn.className).toContain('min-h-[44px]');

    const exportBtn = screen.getByRole('button', { name: /Export CSV/i });
    const clearBtn = screen.getByRole('button', { name: /Clear History/i });
    expect(exportBtn.className).toContain('min-h-[44px]');
    expect(clearBtn.className).toContain('min-h-[44px]');
  });

  it('bounds desktop and mobile LanguageSelector dropdowns inside the viewport and sets 16px search font on mobile', async () => {
    setMockViewport(360, 800);
    render(<App initialIntro={false} />);

    // Open mobile navigation drawer
    const menuToggle = screen.getByRole('button', { name: /Open navigation menu/i });
    expect(menuToggle.className).toContain('h-11');
    expect(menuToggle.className).toContain('w-11');
    fireEvent.click(menuToggle);

    const mobileNav = await screen.findByRole('navigation', { name: 'Mobile Navigation' });
    expect(mobileNav).toBeInTheDocument();

    // Verify search input uses text-base on mobile to prevent auto-zoom on focus
    const drawerTrigger = within(mobileNav).getByTestId('language-selector-mobile-trigger');
    fireEvent.click(drawerTrigger);

    const searchInput = await screen.findByLabelText('Search languages');
    expect(searchInput.className).toContain('text-base');
    expect(searchInput.className).toContain('sm:text-xs');

    const listbox = screen.getByRole('listbox');
    expect(listbox.className).toContain('overscroll-contain');
    expect(listbox.className).toContain('touch-pan-y');
  });

  it('applies RTL layout direction and RTL divider reversal cleanly at mobile and tablet widths', async () => {
    setMockViewport(768, 1024);
    window.localStorage.setItem(LANGUAGE_STORAGE_KEY, 'ar');

    render(<App initialIntro={false} />);

    await waitFor(() => {
      expect(document.documentElement.dir).toBe('rtl');
      expect(document.documentElement.lang).toBe('ar');
    });

    const { container } = render(
      <ConnectionStatusBar
        health={{
          status: 'ok',
          measuredHttpRttMs: 6.2,
          server: SERVER_FIXTURE,
          database: { state: 'connected' },
        }}
        healthLoading={false}
        healthError={null}
        networkInfo={{ online: true, supported: true, effectiveType: '4g' }}
        onRefreshHealth={vi.fn()}
      />
    );

    const gridEl = container.querySelector('.md\\:divide-x');
    expect(gridEl).not.toBeNull();
    expect(gridEl.className).toContain('rtl:md:divide-x-reverse');

    const refreshBtn = within(container).getByRole('button', { name: /Refresh/i });
    expect(refreshBtn.className).toContain('min-h-[44px]');
  });
});
