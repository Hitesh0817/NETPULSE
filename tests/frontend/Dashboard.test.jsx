import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent, waitFor, act } from '@testing-library/react';
import App from '../../src/App.jsx';

const mockHealthResponse = {
  status: 'ok',
  service: 'NETPULSE API',
  phase: 5,
  timestamp: '2026-12-15T12:00:00.000Z',
  uptimeSeconds: 42,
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
  capabilities: {
    healthCheck: true,
    speedTestEngine: true,
    resultPersistence: false,
  },
};

const mockServersManifest = {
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
  limits: {
    defaultDownloadBytes: 2 * 1024 * 1024,
    maxDownloadBytes: 25 * 1024 * 1024,
    maxUploadBytes: 10 * 1024 * 1024,
    maxStreamDurationMs: 30000,
  },
};

describe('NETPULSE Navigation, Home Page, History Routing & Theme', () => {
  beforeEach(() => {
    document.documentElement.classList.add('dark');
    window.localStorage.clear();
    window.sessionStorage.clear();
    window.history.replaceState({}, '', '/');

    globalThis.fetch = vi.fn((url) => {
      const target = String(url);
      if (target.includes('/api/results')) {
        return Promise.resolve({
          ok: false,
          status: 503,
          json: () =>
            Promise.resolve({
              status: 'error',
              code: 'DATABASE_UNAVAILABLE',
              persistent: false,
              message: 'MongoDB persistence is currently unavailable.',
            }),
        });
      }
      if (target.includes('/api/speedtest/servers')) {
        return Promise.resolve({
          ok: true,
          status: 200,
          json: () => Promise.resolve(mockServersManifest),
        });
      }
      if (target.includes('/api/speedtest/ping')) {
        return Promise.resolve({
          ok: true,
          status: 200,
          text: () => Promise.resolve(JSON.stringify({ status: 'ok', protocol: 'HTTP' })),
        });
      }
      return Promise.resolve({
        ok: true,
        status: 200,
        json: () => Promise.resolve(mockHealthResponse),
      });
    });
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('renders a distinct Home landing page at / and navigates to Speed Test via Start Speed Test CTA', async () => {
    render(<App />);

    // Home landing page content (separate from Speed Test dashboard)
    expect(
      screen.getByRole('heading', {
        name: /Beyond the Connection\. Understand the Network\./i,
      })
    ).toBeInTheDocument();
    expect(screen.getAllByText('Download Throughput').length).toBeGreaterThan(0);
    expect(screen.getAllByText('Upload Throughput').length).toBeGreaterThan(0);
    expect(screen.getAllByText('HTTP Latency').length).toBeGreaterThan(0);
    expect(screen.getAllByText('Jitter').length).toBeGreaterThan(0);
    expect(screen.getAllByText('Test History').length).toBeGreaterThan(0);

    // Speedometer dashboard is NOT duplicated on Home
    expect(screen.queryByTestId('gauge-readout')).not.toBeInTheDocument();

    // Active navigation link is Home
    const primaryHomeLink = screen.getAllByRole('link', { name: 'Home' })[0];
    expect(primaryHomeLink).toHaveAttribute('aria-current', 'page');

    // Clicking Start Speed Test navigates to /speedtest and renders the live dashboard
    fireEvent.click(screen.getAllByRole('button', { name: /Start Speed Test/i })[0]);
    expect(window.location.pathname).toBe('/speedtest');
    expect(screen.getAllByRole('link', { name: 'Speed Test' })[0]).toHaveAttribute(
      'aria-current',
      'page'
    );
    expect(screen.getByTestId('gauge-readout')).toHaveTextContent('0.00');
    expect(screen.getByText('Packet Loss')).toBeInTheDocument();
    expect(screen.getByText('N/A')).toBeInTheDocument();

    await waitFor(() => {
      expect(screen.getAllByText('Primary NETPULSE Node').length).toBeGreaterThan(0);
    });
  });

  it('navigates accurately across Home, Speed Test, Test History, and About and supports browser Back/Forward', async () => {
    render(<App />);

    // Go to Test History
    fireEvent.click(screen.getAllByRole('link', { name: 'Test History' })[0]);
    expect(window.location.pathname).toBe('/history');
    expect(screen.getByRole('heading', { name: 'Test History' })).toBeInTheDocument();
    expect(screen.getAllByRole('link', { name: 'Test History' })[0]).toHaveAttribute(
      'aria-current',
      'page'
    );
    expect(await screen.findByText(/No recorded speed tests yet/i)).toBeInTheDocument();

    // Go to About
    fireEvent.click(screen.getAllByRole('link', { name: 'About' })[0]);
    expect(window.location.pathname).toBe('/about');
    expect(
      screen.getByRole('heading', { name: /Engineering Clarity Into Connectivity\./i })
    ).toBeInTheDocument();
    expect(screen.getByText(/What NETPULSE Measures/i)).toBeInTheDocument();
    expect(screen.getAllByRole('link', { name: 'About' })[0]).toHaveAttribute(
      'aria-current',
      'page'
    );

    // Go to Speed Test
    fireEvent.click(screen.getAllByRole('link', { name: 'Speed Test' })[0]);
    expect(window.location.pathname).toBe('/speedtest');
    expect(screen.getByTestId('gauge-readout')).toBeInTheDocument();

    // Simulate browser Back to /history via popstate
    act(() => {
      window.history.replaceState({ view: 'history' }, '', '/history');
      window.dispatchEvent(new PopStateEvent('popstate'));
    });
    expect(screen.getByRole('heading', { name: 'Test History' })).toBeInTheDocument();

    // Simulate browser Back to / (Home) via popstate
    act(() => {
      window.history.replaceState({ view: 'home' }, '', '/');
      window.dispatchEvent(new PopStateEvent('popstate'));
    });
    expect(
      screen.getByRole('heading', {
        name: /Beyond the Connection\. Understand the Network\./i,
      })
    ).toBeInTheDocument();
  });

  it('supports responsive mobile drawer navigation and theme switching', () => {
    render(<App />);

    // Open mobile drawer
    const menuButton = screen.getByRole('button', { name: /Open navigation menu/i });
    fireEvent.click(menuButton);
    const mobileNav = screen.getByRole('navigation', { name: /Mobile Navigation/i });
    expect(mobileNav).toBeInTheDocument();

    // Navigate via mobile drawer to Speed Test
    const mobileSpeedTestLink = Array.from(mobileNav.querySelectorAll('a')).find(
      (el) => el.textContent === 'Speed Test'
    );
    fireEvent.click(mobileSpeedTestLink);
    expect(window.location.pathname).toBe('/speedtest');
    expect(screen.queryByRole('navigation', { name: /Mobile Navigation/i })).not.toBeInTheDocument();

    // Toggle dark/light theme
    const toggleButton = screen.getByRole('button', { name: /Switch to light theme/i });
    expect(document.documentElement.classList.contains('dark')).toBe(true);
    fireEvent.click(toggleButton);
    expect(document.documentElement.classList.contains('dark')).toBe(false);
    expect(screen.getByRole('button', { name: /Switch to dark theme/i })).toBeInTheDocument();
  });
});
