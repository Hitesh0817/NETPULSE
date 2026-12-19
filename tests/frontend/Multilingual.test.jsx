import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent, waitFor, within } from '@testing-library/react';
import App from '../../src/App.jsx';
import { WORLD_LANGUAGES } from '../../src/i18n/catalog.js';
import {
  I18nProvider,
  LANGUAGE_STORAGE_KEY,
  TRANSLATION_CACHE_STORAGE_KEY,
  clearI18nRuntimeQueues,
} from '../../src/i18n/I18nContext.jsx';
import { IntroLoader } from '../../src/components/observatory/IntroLoader.jsx';

const HINDI_DICT = {
  Home: 'होम',
  'Speed Test': 'स्पीड टेस्ट',
  'Test History': 'परीक्षण इतिहास',
  About: 'परिचय',
  'Start Speed Test': 'स्पीड टेस्ट शुरू करें',
  'Explore Telemetry': 'टेलीमेट्री देखें',
  'Beyond the Connection. Understand the Network.': 'कनेक्शन से परे। नेटवर्क को समझें।',
  'Measure Your Real Connection Performance': 'अपने वास्तविक कनेक्शन प्रदर्शन को मापें',
  'Start Test': 'परीक्षण शुरू करें',
  'Packet Loss': 'पैकेट हानि',
  'Showing page {page} of {totalPages} ({count} total records)':
    'पृष्ठ {page}/{totalPages} दिखाया जा रहा है ({count} कुल रिकॉर्ड)',
  'No recorded speed tests yet': 'अभी तक कोई रिकॉर्ड किया गया स्पीड टेस्ट नहीं है',
  'Engineering Clarity Into Connectivity.': 'कनेक्टिविटी में इंजीनियरिंग स्पष्टता।',
  'INITIALIZING NETWORK OBSERVATORY': 'नेटवर्क वेधशाला प्रारंभ हो रही है',
  'Establishing secure interface connections...': 'सुरक्षित इंटरफ़ेस कनेक्शन स्थापित किए जा रहे हैं...',
};

const ARABIC_DICT = {
  Home: 'الرئيسية',
  'Speed Test': 'اختبار السرعة',
  'Test History': 'سجل الاختبارات',
  About: 'حول',
  'Start Speed Test': 'بدء اختبار السرعة',
  'Beyond the Connection. Understand the Network.': 'ما وراء الاتصال. افهم الشبكة.',
  'Measure Your Real Connection Performance': 'قس أداء اتصالك الحقيقي',
  'Start Test': 'بدء الاختبار',
};

function createAppFetchMock({
  translateMode = 'success',
  onTranslateCall = null,
  historyRecords = [],
} = {}) {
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
      onTranslateCall?.(payload);

      if (translateMode === 'unavailable') {
        return {
          ok: false,
          status: 503,
          json: async () => ({
            status: 'error',
            code: 'TRANSLATION_UNAVAILABLE',
            fallbackLanguage: 'en',
            message: 'Translation service is unavailable. Showing English.',
          }),
        };
      }

      const dict =
        payload.targetLanguage === 'hi'
          ? HINDI_DICT
          : payload.targetLanguage === 'ar'
            ? ARABIC_DICT
            : {};

      const translations = {};
      for (const item of payload.texts || []) {
        translations[item] = dict[item] || `[${payload.targetLanguage}] ${item}`;
      }

      return {
        ok: true,
        status: 200,
        json: async () => ({
          status: 'ok',
          targetLanguage: payload.targetLanguage,
          rtl: payload.targetLanguage === 'ar' || payload.targetLanguage === 'he',
          provider: 'mock-translator',
          translations,
        }),
      };
    }

    if (target.includes('/api/health')) {
      return {
        ok: true,
        status: 200,
        json: async () => ({
          status: 'ok',
          uptimeSeconds: 120,
          measuredHttpRttMs: 5.2,
          server: {
            id: 'local-primary',
            name: 'Primary NETPULSE Node',
            location: 'Application Host',
            available: true,
          },
          database: { configured: false, state: 'not_configured', readyState: 0 },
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
      return { ok: true, status: 200, text: async () => JSON.stringify({ status: 'ok' }) };
    }

    if (target.includes('/api/results')) {
      return {
        ok: true,
        status: 200,
        json: async () => ({
          status: 'ok',
          persistent: true,
          data: historyRecords,
          pagination: {
            page: 1,
            limit: 10,
            totalCount: historyRecords.length,
            totalPages: 1,
            hasNextPage: false,
            hasPrevPage: false,
          },
        }),
      };
    }

    return { ok: true, status: 200, json: async () => ({}) };
  });
}

describe('NETPULSE Global Multilingual Language System', () => {
  beforeEach(() => {
    window.localStorage.clear();
    window.sessionStorage.clear();
    document.documentElement.lang = 'en';
    document.documentElement.dir = 'ltr';
    clearI18nRuntimeQueues();
    window.history.replaceState({}, '', '/');
  });

  afterEach(() => {
    vi.restoreAllMocks();
    document.documentElement.lang = 'en';
    document.documentElement.dir = 'ltr';
    clearI18nRuntimeQueues();
  });

  it('renders searchable header language selector with 100+ worldwide languages, native scripts, and keyboard navigation', async () => {
    globalThis.fetch = createAppFetchMock();
    render(<App initialIntro={false} />);

    const trigger = screen.getByTestId('language-selector-trigger');
    expect(trigger).toHaveTextContent('English');
    expect(within(trigger).getByTestId('language-flag')).toHaveAttribute('data-flag-code', 'us');

    // Open dropdown
    fireEvent.click(trigger);
    const dropdown = await screen.findByTestId('language-selector-dropdown');
    const options = within(dropdown).getAllByRole('option');
    expect(options.length).toBeGreaterThanOrEqual(100);
    const renderedFlags = within(dropdown).getAllByTestId('language-flag');
    expect(renderedFlags).toHaveLength(options.length);

    // Confirm native scripts appear in the list
    expect(within(dropdown).getByText('हिन्दी')).toBeInTheDocument();
    expect(within(dropdown).getByText('ଓଡ଼ିଆ')).toBeInTheDocument();
    expect(within(dropdown).getByText('العربية')).toBeInTheDocument();
    expect(within(dropdown).getByText('日本語')).toBeInTheDocument();

    // Debounced search by English name ("Odia")
    const searchInput = within(dropdown).getByLabelText('Search languages');
    fireEvent.change(searchInput, { target: { value: 'Odia' } });

    await waitFor(() => {
      const filtered = within(dropdown).getAllByRole('option');
      expect(filtered).toHaveLength(1);
      expect(filtered[0]).toHaveTextContent('ଓଡ଼ିଆ');
      expect(within(filtered[0]).getByTestId('language-flag')).toHaveAttribute('data-flag-code', 'in');
    });

    // Search by native script ("हिन्दी")
    fireEvent.change(searchInput, { target: { value: 'हिन्दी' } });
    await waitFor(() => {
      const filtered = within(dropdown).getAllByRole('option');
      expect(filtered).toHaveLength(1);
      expect(filtered[0]).toHaveTextContent('hi');
    });

    // Search by ISO code ("ja") and select Japanese via keyboard
    fireEvent.change(searchInput, { target: { value: 'ja' } });
    await waitFor(() => {
      expect(within(dropdown).getByText('日本語')).toBeInTheDocument();
    });
    // Narrow directly to Japanese via English name ("Japanese") and select with keyboard ArrowUp/ArrowDown/Enter
    fireEvent.change(searchInput, { target: { value: 'Japanese' } });
    await waitFor(() => {
      const filtered = within(dropdown).getAllByRole('option');
      expect(filtered).toHaveLength(1);
      expect(filtered[0]).toHaveTextContent('日本語');
      expect(within(filtered[0]).getByTestId('language-flag')).toHaveAttribute('data-flag-code', 'jp');
    });
    fireEvent.keyDown(dropdown, { key: 'ArrowDown' });
    fireEvent.keyDown(dropdown, { key: 'Enter' });

    await waitFor(() => {
      expect(screen.queryByTestId('language-selector-dropdown')).not.toBeInTheDocument();
      const updatedTrigger = screen.getByTestId('language-selector-trigger');
      expect(updatedTrigger).toHaveTextContent('日本語');
      expect(within(updatedTrigger).getByTestId('language-flag')).toHaveAttribute('data-flag-code', 'jp');
    });
    expect(document.documentElement.lang).toBe('ja');
    expect(document.documentElement.dir).toBe('ltr');
  });

  it('translates entire website (Home, Nav, Speed Test, History, About, IntroLoader), keeps language on route navigation, and protects live numbers', async () => {
    const translatePayloads = [];
    const sampleHistory = [
      {
        id: '65f1a2b3c4d5e6f7a8b9c001',
        testId: 'test-1',
        downloadMbps: 185.4,
        uploadMbps: 62.1,
        pingMs: 11.3,
        jitterMs: 1.8,
        packetLossPercent: null,
        packetLossStatus: 'unavailable',
        durationMs: 10500,
        server: { id: 'local-primary', name: 'Primary NETPULSE Node', location: 'Application Host' },
        testedAt: '2026-12-15T12:00:00.000Z',
      },
    ];

    globalThis.fetch = createAppFetchMock({
      onTranslateCall: (payload) => translatePayloads.push(payload),
      historyRecords: sampleHistory,
    });

    render(<App initialIntro={false} />);

    // Switch to Hindi
    fireEvent.click(screen.getByTestId('language-selector-trigger'));
    const dropdown = await screen.findByTestId('language-selector-dropdown');
    const searchInput = within(dropdown).getByLabelText('Search languages');
    fireEvent.change(searchInput, { target: { value: 'Hindi' } });

    await waitFor(() => {
      expect(within(dropdown).getByText('हिन्दी')).toBeInTheDocument();
    });
    fireEvent.click(within(dropdown).getByText('हिन्दी').closest('[role="option"]'));

    // Verify Home & Header translated cleanly
    await waitFor(() => {
      expect(screen.getAllByRole('link', { name: 'स्पीड टेस्ट' }).length).toBeGreaterThan(0);
      expect(
        screen.getByRole('heading', { name: 'कनेक्शन से परे। नेटवर्क को समझें।' })
      ).toBeInTheDocument();
      expect(screen.getAllByRole('button', { name: /स्पीड टेस्ट शुरू करें/i }).length).toBeGreaterThan(
        0
      );
    });

    // Navigate to Speed Test Dashboard -> language persists and dashboard translates while numbers remain exact
    fireEvent.click(screen.getAllByRole('link', { name: 'स्पीड टेस्ट' })[0]);
    await waitFor(() => {
      expect(
        screen.getByRole('heading', { name: 'अपने वास्तविक कनेक्शन प्रदर्शन को मापें' })
      ).toBeInTheDocument();
      expect(screen.getByRole('button', { name: 'परीक्षण शुरू करें' })).toBeInTheDocument();
    });
    expect(screen.getByTestId('gauge-readout')).toHaveTextContent('0.00');
    expect(screen.getByTestId('gauge-readout')).toHaveAttribute('dir', 'ltr');
    expect(screen.getByText('N/A')).toBeInTheDocument();
    expect(screen.getAllByText('Primary NETPULSE Node').length).toBeGreaterThan(0);

    // Navigate to Test History -> translated labels & numeric records intact
    fireEvent.click(screen.getAllByRole('link', { name: 'परीक्षण इतिहास' })[0]);
    await waitFor(() => {
      expect(screen.getByRole('heading', { name: 'परीक्षण इतिहास' })).toBeInTheDocument();
    });
    expect(screen.getByText('185.4 Mbps')).toBeInTheDocument();
    expect(screen.getByText('62.10 Mbps')).toBeInTheDocument();

    // Navigate to About -> translated headline & preserves brand NETPULSE
    fireEvent.click(screen.getAllByRole('link', { name: 'परिचय' })[0]);
    await waitFor(() => {
      expect(
        screen.getByRole('heading', { name: 'कनेक्टिविटी में इंजीनियरिंग स्पष्टता।' })
      ).toBeInTheDocument();
    });

    // Also verify IntroLoader translates when wrapped in I18nProvider
    const { unmount } = render(
      <I18nProvider initialLanguage="hi">
        <IntroLoader minDurationMs={1200} maxDurationMs={1500} onComplete={vi.fn()} />
      </I18nProvider>
    );
    await waitFor(() => {
      expect(screen.getByText('नेटवर्क वेधशाला प्रारंभ हो रही है')).toBeInTheDocument();
      expect(
        screen.getByText('सुरक्षित इंटरफ़ेस कनेक्शन स्थापित किए जा रहे हैं...')
      ).toBeInTheDocument();
    });
    unmount();

    expect(translatePayloads.length).toBeGreaterThan(0);
    expect(window.localStorage.getItem(LANGUAGE_STORAGE_KEY)).toBe('hi');
  });

  it('activates RTL layout cleanly for Arabic/Hebrew and reverts to LTR when returning to English', async () => {
    globalThis.fetch = createAppFetchMock();
    render(<App initialIntro={false} />);

    fireEvent.click(screen.getByTestId('language-selector-trigger'));
    const dropdown = await screen.findByTestId('language-selector-dropdown');
    fireEvent.change(within(dropdown).getByLabelText('Search languages'), {
      target: { value: 'Arabic' },
    });

    await waitFor(() => {
      expect(within(dropdown).getByText('العربية')).toBeInTheDocument();
    });
    fireEvent.click(within(dropdown).getByText('العربية').closest('[role="option"]'));

    await waitFor(() => {
      expect(document.documentElement.lang).toBe('ar');
      expect(document.documentElement.dir).toBe('rtl');
      expect(screen.getByRole('heading', { name: 'ما وراء الاتصال. افهم الشبكة.' })).toBeInTheDocument();
    });

    // Switch to Speed Test and confirm gauge digits stay dir="ltr" even in RTL mode
    fireEvent.click(screen.getAllByRole('link', { name: 'اختبار السرعة' })[0]);
    await waitFor(() => {
      expect(screen.getByTestId('gauge-readout')).toHaveAttribute('dir', 'ltr');
    });

    // Switch back to English -> dir resets to ltr
    fireEvent.click(screen.getByTestId('language-selector-trigger'));
    const dropdown2 = await screen.findByTestId('language-selector-dropdown');
    fireEvent.change(within(dropdown2).getByLabelText(/Search languages/i), {
      target: { value: 'English' },
    });
    await waitFor(() => {
      expect(within(dropdown2).getAllByText('English').length).toBeGreaterThan(0);
    });
    fireEvent.click(within(dropdown2).getAllByText('English')[0].closest('[role="option"]'));

    await waitFor(() => {
      expect(document.documentElement.lang).toBe('en');
      expect(document.documentElement.dir).toBe('ltr');
      expect(
        screen.getByRole('heading', { name: 'Measure Your Real Connection Performance' })
      ).toBeInTheDocument();
    });
  });

  it('restores selected language and cached translations from localStorage without duplicate translation requests', async () => {
    window.localStorage.setItem(LANGUAGE_STORAGE_KEY, 'hi');
    window.localStorage.setItem(
      TRANSLATION_CACHE_STORAGE_KEY,
      JSON.stringify({
        hi: HINDI_DICT,
      })
    );

    const translateCalls = [];
    globalThis.fetch = createAppFetchMock({
      onTranslateCall: (payload) => translateCalls.push(payload),
    });

    render(<App initialIntro={false} />);

    // Cached Hindi strings render synchronously immediately on mount
    expect(document.documentElement.lang).toBe('hi');
    expect(screen.getByTestId('language-selector-trigger')).toHaveTextContent('हिन्दी');
    expect(
      screen.getByRole('heading', { name: 'कनेक्शन से परे। नेटवर्क को समझें।' })
    ).toBeInTheDocument();
    expect(screen.getAllByRole('link', { name: 'स्पीड टेस्ट' }).length).toBeGreaterThan(0);

    // Wait past debounce window: none of the already-cached keys in HINDI_DICT are re-sent
    await waitFor(() => {
      expect(translateCalls.length).toBeGreaterThan(0);
    });
    const sentTexts = translateCalls.flatMap((call) => call.texts);
    expect(sentTexts).not.toContain('Home');
    expect(sentTexts).not.toContain('Speed Test');
    expect(sentTexts).not.toContain('Beyond the Connection. Understand the Network.');
  });

  it('renders mobile drawer language selector and gracefully falls back to English when translation API fails', async () => {
    globalThis.fetch = createAppFetchMock({ translateMode: 'unavailable' });
    render(<App initialIntro={false} />);

    // Open mobile drawer and pick Hindi via mobile language selector
    fireEvent.click(screen.getByRole('button', { name: /Open navigation menu/i }));
    const mobileTrigger = screen.getByTestId('language-selector-mobile-trigger');
    fireEvent.click(mobileTrigger);

    const mobileDropdown = await screen.findByTestId('language-selector-mobile-dropdown');
    fireEvent.change(within(mobileDropdown).getByLabelText('Search languages'), {
      target: { value: 'Hindi' },
    });

    await waitFor(() => {
      expect(within(mobileDropdown).getByText('हिन्दी')).toBeInTheDocument();
    });
    fireEvent.click(within(mobileDropdown).getByText('हिन्दी').closest('[role="option"]'));

    // Non-blocking fallback notice appears and English UI remains cleanly readable without crashing
    const fallbackNotice = await screen.findByTestId('translation-fallback-notice');
    expect(fallbackNotice).toBeInTheDocument();
    expect(
      screen.getByRole('heading', { name: /Beyond the Connection\. Understand the Network\./i })
    ).toBeInTheDocument();

    // Dismissing notice removes the banner cleanly
    fireEvent.click(within(fallbackNotice).getByLabelText('Dismiss notice'));
    expect(screen.queryByTestId('translation-fallback-notice')).not.toBeInTheDocument();
  });
});
