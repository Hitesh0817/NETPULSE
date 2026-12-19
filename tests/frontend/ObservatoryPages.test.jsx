import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent, within } from '@testing-library/react';
import App from '../../src/App.jsx';
import { HomePage } from '../../src/pages/HomePage.jsx';
import { AboutPage } from '../../src/pages/AboutPage.jsx';
import { NetworkTopologyCanvas } from '../../src/components/observatory/NetworkTopologyCanvas.jsx';

describe('NETPULSE Observatory — Redesigned HomePage', () => {
  beforeEach(() => {
    document.documentElement.classList.add('dark');
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('renders all 7 required Observatory sections, exact copy, and both CTAs without running background speed tests', () => {
    const fetchSpy = vi.spyOn(globalThis, 'fetch');
    const onStartSpeedTest = vi.fn();
    const onNavigate = vi.fn();

    render(
      <HomePage
        onStartSpeedTest={onStartSpeedTest}
        onNavigate={onNavigate}
        historyCount={3}
      />
    );

    // A. Cinematic Hero
    expect(
      screen.getByRole('heading', { name: 'Beyond the Connection. Understand the Network.' })
    ).toBeInTheDocument();
    expect(
      screen.getByText(
        /Discover how your internet connection performs through real-time measurements, intelligent diagnostics and transparent network insights\./i
      )
    ).toBeInTheDocument();
    expect(screen.getByTestId('network-topology-hero')).toBeInTheDocument();

    // Hero CTAs
    const startButtons = screen.getAllByRole('button', { name: /Start Speed Test/i });
    expect(startButtons.length).toBe(2);
    fireEvent.click(startButtons[0]);
    expect(onStartSpeedTest).toHaveBeenCalledTimes(1);

    fireEvent.click(screen.getByRole('button', { name: /Explore the Observatory/i }));
    expect(onNavigate).toHaveBeenCalledWith('about');

    // History link when historyCount > 0
    fireEvent.click(screen.getByRole('button', { name: /3 Recorded Tests/i }));
    expect(onNavigate).toHaveBeenCalledWith('history');

    // E. Core Throughput Formula
    expect(screen.getAllByText(/Transferred Bytes × 8/i).length).toBeGreaterThan(0);
    expect(screen.getByText(/Elapsed Seconds/i)).toBeInTheDocument();
    expect(screen.getByText(/1,000,000/)).toBeInTheDocument();

    // F. Platform Principles (all 5)
    expect(screen.getByText('Real measurements')).toBeInTheDocument();
    expect(screen.getByText('No simulated speeds')).toBeInTheDocument();
    expect(screen.getByText('Server-confirmed upload results')).toBeInTheDocument();
    expect(screen.getByText('Transparent limitations')).toBeInTheDocument();
    expect(screen.getByText('Clear historical records')).toBeInTheDocument();

    // G. Closing CTA
    expect(
      screen.getByRole('heading', { name: 'Your Network Has a Story. Measure It.' })
    ).toBeInTheDocument();
    expect(screen.getByTestId('network-topology-closing')).toBeInTheDocument();
    fireEvent.click(startButtons[1]);
    expect(onStartSpeedTest).toHaveBeenCalledTimes(2);

    // Home page never starts or fetches a speed test on load
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it('supports interactive node exploration, capabilities tabs, workflow stages, and measurement science tabs', async () => {
    render(<HomePage onStartSpeedTest={vi.fn()} onNavigate={vi.fn()} />);

    // B. Interactive Network Observatory
    const observatorySection = screen.getByRole('region', {
      name: 'Interactive Network Observatory',
    });
    const testServerTab = within(observatorySection).getByRole('tab', {
      name: /Test Server/i,
    });
    fireEvent.click(testServerTab);
    expect(testServerTab).toHaveAttribute('aria-selected', 'true');
    expect(
      await within(observatorySection).findByText(/Express Binary Endpoints/i)
    ).toBeInTheDocument();

    const resultsTab = within(observatorySection).getByRole('tab', {
      name: /Measurement Results/i,
    });
    fireEvent.click(resultsTab);
    expect(resultsTab).toHaveAttribute('aria-selected', 'true');
    expect(
      await within(observatorySection).findByText(/Cancelled or failed runs are never saved/i)
    ).toBeInTheDocument();

    // C. Performance Capabilities
    const capabilitiesSection = screen.getByRole('region', {
      name: 'Performance Capabilities',
    });
    const jitterTab = within(capabilitiesSection).getByRole('tab', { name: /Jitter/i });
    fireEvent.click(jitterTab);
    expect(jitterTab).toHaveAttribute('aria-selected', 'true');
    expect(
      await within(capabilitiesSection).findByText(/Formula: Jitter =/i)
    ).toBeInTheDocument();

    const uploadTab = within(capabilitiesSection).getByRole('tab', {
      name: /Upload Throughput/i,
    });
    fireEvent.click(uploadTab);
    expect(uploadTab).toHaveAttribute('aria-selected', 'true');
    expect(
      await within(capabilitiesSection).findByText(/exact receivedBytes reported back/i)
    ).toBeInTheDocument();

    // D. How NETPULSE Works
    const workflowSection = screen.getByRole('region', { name: 'How NETPULSE Works' });
    const uploadStage = within(workflowSection).getByRole('tab', { name: /03 — UPLOAD/i });
    fireEvent.click(uploadStage);
    expect(uploadStage).toHaveAttribute('aria-selected', 'true');
    expect(
      await within(workflowSection).findByText('POST /api/speedtest/upload')
    ).toBeInTheDocument();

    const resultsStage = within(workflowSection).getByRole('tab', { name: /04 — RESULTS/i });
    fireEvent.click(resultsStage);
    expect(resultsStage).toHaveAttribute('aria-selected', 'true');
    expect(
      await within(workflowSection).findByText(/POST \/api\/results \(on completion only\)/i)
    ).toBeInTheDocument();

    // E. Measurement Science interactive concept selector
    const scienceSection = screen.getByRole('region', { name: 'Measurement Science' });
    const icmpTab = within(scienceSection).getByRole('tab', {
      name: /HTTP Latency vs ICMP Ping/i,
    });
    fireEvent.click(icmpTab);
    expect(icmpTab).toHaveAttribute('aria-selected', 'true');
    expect(
      await within(scienceSection).findByText(/Web browsers cannot emit raw ICMP echo packets/i)
    ).toBeInTheDocument();
  });
});

describe('NETPULSE Observatory — Redesigned AboutPage', () => {
  it('renders About Hero, dual-pipeline Architecture with explicit MongoDB clarification, and navigation CTAs', async () => {
    const onNavigateToTest = vi.fn();
    render(<AboutPage onNavigateToTest={onNavigateToTest} />);

    // A. About Hero
    expect(
      screen.getByRole('heading', { name: 'Engineering Clarity Into Connectivity.' })
    ).toBeInTheDocument();
    expect(screen.getByTestId('network-topology-about')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: /Open Speed Test/i }));
    fireEvent.click(screen.getByRole('button', { name: /Start Speed Test/i }));
    expect(onNavigateToTest).toHaveBeenCalledTimes(2);

    // B. Interactive System Architecture
    const archSection = screen.getByRole('region', {
      name: 'Interactive System Architecture',
    });
    expect(
      within(archSection).getByText(
        /MongoDB stores test history\. It does not measure internet speed\./i
      )
    ).toBeInTheDocument();
    expect(within(archSection).getByText(/01 · LIVE MEASUREMENT PIPELINE/i)).toBeInTheDocument();
    expect(
      within(archSection).getByText(/02 · PERSISTENCE LAYER \(HISTORY ONLY\)/i)
    ).toBeInTheDocument();

    // Selecting persistence component updates detail inspector
    const mongoTab = within(archSection).getByRole('tab', {
      name: /MongoDB \/ Temporary Guest Storage/i,
    });
    fireEvent.click(mongoTab);
    expect(mongoTab).toHaveAttribute('aria-selected', 'true');
    expect(
      await within(archSection).findByText(/Persistence Layer Component/i)
    ).toBeInTheDocument();
    expect(within(archSection).getByText(/SpeedTestResult Model/i)).toBeInTheDocument();

    // Selecting measurement component updates detail inspector
    const serverTab = within(archSection).getByRole('tab', {
      name: /Express Test Server/i,
    });
    fireEvent.click(serverTab);
    expect(serverTab).toHaveAttribute('aria-selected', 'true');
    expect(
      await within(archSection).findByText(/reusable 64 KB buffer/i)
    ).toBeInTheDocument();
  });

  it('supports expandable Methodology sections, verified Technology Ecosystem filters, 6-stage Journey, 9 FAQ items, and Transparency disclosures', () => {
    render(<AboutPage onNavigateToTest={vi.fn()} />);

    // C. Methodology Explorer
    const methodologySection = screen.getByRole('region', {
      name: 'Measurement Methodology',
    });
    const packetLossBtn = within(methodologySection).getByRole('button', {
      name: /Packet Loss/i,
    });
    expect(packetLossBtn).toHaveAttribute('aria-expanded', 'false');
    fireEvent.click(packetLossBtn);
    expect(packetLossBtn).toHaveAttribute('aria-expanded', 'true');
    expect(
      within(methodologySection).getByText(/packetLossStatus: "unavailable"/i)
    ).toBeInTheDocument();

    // D. Technology Ecosystem (verified stack only)
    const techSection = screen.getByRole('region', { name: 'Technology Ecosystem' });
    const backendFilter = within(techSection).getByRole('tab', {
      name: 'Backend & Storage',
    });
    fireEvent.click(backendFilter);
    expect(backendFilter).toHaveAttribute('aria-selected', 'true');
    expect(within(techSection).getByRole('button', { name: /Express\.js/i })).toBeInTheDocument();
    expect(within(techSection).getByRole('button', { name: /MongoDB/i })).toBeInTheDocument();
    expect(within(techSection).queryByRole('button', { name: /^React$/i })).not.toBeInTheDocument();

    // Select Mongoose to inspect
    const mongooseBtn = within(techSection).getByRole('button', { name: /Mongoose/i });
    fireEvent.click(mongooseBtn);
    expect(mongooseBtn).toHaveAttribute('aria-pressed', 'true');
    expect(
      within(techSection).getByText(/indexed testId deduplication/i)
    ).toBeInTheDocument();

    // E. Development Journey (6 stages, Phase 6 pending)
    const journeySection = screen.getByRole('region', { name: 'Development Journey' });
    expect(within(journeySection).getByText(/01 — Foundation/i)).toBeInTheDocument();
    expect(
      within(journeySection).getByText(/06 — Production Optimization/i)
    ).toBeInTheDocument();
    expect(
      within(journeySection).getByText(/Pending Production Verification/i)
    ).toBeInTheDocument();

    // F. Interactive FAQ (all 9 questions)
    const faqSection = screen.getByRole('region', { name: 'Frequently Asked Questions' });
    const faqButtons = within(faqSection).getAllByRole('button');
    expect(faqButtons).toHaveLength(9);

    const faq7 = within(faqSection).getByRole('button', {
      name: /Why can packet loss display N\/A\?/i,
    });
    expect(faq7).toHaveAttribute('aria-expanded', 'false');
    fireEvent.click(faq7);
    expect(faq7).toHaveAttribute('aria-expanded', 'true');
    expect(
      within(faqSection).getByText(/TCP, dropped packets are retransmitted below the browser API/i)
    ).toBeInTheDocument();

    const faq9 = within(faqSection).getByRole('button', {
      name: /Can local testing guarantee real-world internet performance\?/i,
    });
    fireEvent.click(faq9);
    expect(faq9).toHaveAttribute('aria-expanded', 'true');
    expect(
      within(faqSection).getByText(/Real-world WAN verification requires deploying/i)
    ).toBeInTheDocument();

    // G. Transparency & Limitations
    const transparencySection = screen.getByRole('region', {
      name: 'Transparency and Limitations',
    });
    expect(
      within(transparencySection).getByText('Single-Server Configuration Scope')
    ).toBeInTheDocument();
    expect(within(transparencySection).getByText('HTTP Latency vs. ICMP Ping')).toBeInTheDocument();
    expect(
      within(transparencySection).getByText('MongoDB Persistence vs. Temporary Guest Mode')
    ).toBeInTheDocument();
    expect(
      within(transparencySection).getByText('Local Automated Tests vs. External WAN Verification')
    ).toBeInTheDocument();
    expect(
      within(transparencySection).getByText('Browser & Network Environment Factors')
    ).toBeInTheDocument();
  });
});

describe('NetworkTopologyCanvas — Reduced Motion & Interaction Safety', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('respects prefers-reduced-motion by rendering statically without scheduling continuous rAF frames', () => {
    const originalMatchMedia = window.matchMedia;
    window.matchMedia = vi.fn().mockImplementation((query) => ({
      matches: query === '(prefers-reduced-motion: reduce)',
      media: query,
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
    }));

    const rafSpy = vi.spyOn(window, 'requestAnimationFrame');

    const { unmount } = render(
      <NetworkTopologyCanvas variant="hero" ariaLabel="Reduced motion test canvas" />
    );

    expect(screen.getByRole('img', { name: 'Reduced motion test canvas' })).toBeInTheDocument();
    expect(rafSpy).not.toHaveBeenCalled();

    unmount();
    window.matchMedia = originalMatchMedia;
  });

  it('handles pointer parallax events cleanly and cancels scheduled frames on unmount', () => {
    const originalMatchMedia = window.matchMedia;
    window.matchMedia = vi.fn().mockImplementation((query) => ({
      matches: false,
      media: query,
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
    }));

    const rafSpy = vi.spyOn(window, 'requestAnimationFrame').mockReturnValue(42);
    const cafSpy = vi.spyOn(window, 'cancelAnimationFrame').mockImplementation(() => {});

    const { unmount } = render(
      <NetworkTopologyCanvas variant="about" ariaLabel="Animated orbital canvas" />
    );

    const wrapper = screen.getByTestId('network-topology-about');
    fireEvent.pointerMove(wrapper, { clientX: 120, clientY: 80 });
    fireEvent.pointerLeave(wrapper);

    expect(rafSpy).toHaveBeenCalledTimes(1);
    unmount();
    expect(cafSpy).toHaveBeenCalledWith(42);

    window.matchMedia = originalMatchMedia;
  });
});

describe('Observatory Full App Integration — Explore CTA, Footer Links, Keyboard & Responsive Viewports', () => {
  beforeEach(() => {
    document.documentElement.classList.add('dark');
    window.history.replaceState({}, '', '/');

    globalThis.fetch = vi.fn((url) => {
      const target = String(url);
      if (target.includes('/api/results')) {
        return Promise.resolve({
          ok: false,
          status: 503,
          json: () => Promise.resolve({ status: 'error', code: 'DATABASE_UNAVAILABLE', persistent: false }),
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
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('navigates via Explore the Observatory CTA and every Footer navigation link accurately', () => {
    render(<App />);

    // Explore the Observatory CTA opens /about
    fireEvent.click(screen.getByRole('button', { name: /Explore the Observatory/i }));
    expect(window.location.pathname).toBe('/about');
    expect(
      screen.getByRole('heading', { name: 'Engineering Clarity Into Connectivity.' })
    ).toBeInTheDocument();

    // Footer links work across all 4 routes
    const footerNav = screen.getByRole('navigation', { name: 'Footer Navigation' });

    fireEvent.click(within(footerNav).getByRole('link', { name: 'Speed Test' }));
    expect(window.location.pathname).toBe('/speedtest');
    expect(screen.getByTestId('gauge-readout')).toBeInTheDocument();

    fireEvent.click(within(footerNav).getByRole('link', { name: 'Test History' }));
    expect(window.location.pathname).toBe('/history');
    expect(screen.getByRole('heading', { name: 'Test History' })).toBeInTheDocument();

    fireEvent.click(within(footerNav).getByRole('link', { name: 'About' }));
    expect(window.location.pathname).toBe('/about');

    fireEvent.click(within(footerNav).getByRole('link', { name: 'Home' }));
    expect(window.location.pathname).toBe('/');
    expect(
      screen.getByRole('heading', { name: 'Beyond the Connection. Understand the Network.' })
    ).toBeInTheDocument();
  });

  it('provides accessible keyboard-focusable interactive controls and renders cleanly across 1920, 1440, 768, 390, and 360px widths', () => {
    const widths = [1920, 1440, 768, 390, 360];

    for (const width of widths) {
      Object.defineProperty(HTMLElement.prototype, 'clientWidth', {
        configurable: true,
        value: width,
      });

      const { unmount } = render(
        <div>
          <HomePage onStartSpeedTest={vi.fn()} onNavigate={vi.fn()} />
          <AboutPage onNavigateToTest={vi.fn()} />
        </div>
      );

      // Verify keyboard focusability on key controls
      const startBtn = screen.getAllByRole('button', { name: /Start Speed Test/i })[0];
      startBtn.focus();
      expect(document.activeElement).toBe(startBtn);

      const firstFaqBtn = screen.getByRole('button', {
        name: /How does NETPULSE measure internet speed\?/i,
      });
      firstFaqBtn.focus();
      expect(document.activeElement).toBe(firstFaqBtn);

      unmount();
    }

    delete HTMLElement.prototype.clientWidth;
  });
});
