import { useCallback, useEffect, useState } from 'react';
import { MotionConfig, motion } from 'framer-motion';
import { ErrorBoundary } from './components/common/ErrorBoundary.jsx';
import { Header } from './components/layout/Header.jsx';
import { Footer } from './components/layout/Footer.jsx';
import { IntroLoader } from './components/observatory/IntroLoader.jsx';
import { HomePage } from './pages/HomePage.jsx';
import { DashboardPage } from './pages/DashboardPage.jsx';
import { HistoryPage } from './pages/HistoryPage.jsx';
import { AboutPage } from './pages/AboutPage.jsx';
import { useTheme } from './hooks/useTheme.js';
import { useNetworkInfo } from './hooks/useNetworkInfo.js';
import { useServerHealth } from './hooks/useServerHealth.js';
import { useTestHistory } from './hooks/useTestHistory.js';
import { useAppNavigation } from './hooks/useAppNavigation.js';
import { I18nProvider } from './i18n/I18nContext.jsx';

const INTRO_EXIT_DURATION_MS = 450;

export default function App({ initialIntro = true, initialLanguage = null }) {
  const { activeView, navigate } = useAppNavigation();
  const { isDark, toggleTheme } = useTheme();
  const networkInfo = useNetworkInfo();
  const { health, loading: healthLoading, error: healthError, checkHealth } = useServerHealth();
  const history = useTestHistory();
  const [introStage, setIntroStage] = useState(initialIntro ? 'active' : 'done');

  const introActive = introStage === 'active';
  const showIntro = introStage !== 'done';

  const handleIntroComplete = useCallback(() => {
    setIntroStage((prev) => (prev === 'active' ? 'exiting' : prev));
  }, []);

  useEffect(() => {
    if (introStage !== 'exiting') {
      return undefined;
    }
    const reduced =
      typeof window !== 'undefined' &&
      typeof window.matchMedia === 'function' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const exitDelay = reduced ? 60 : INTRO_EXIT_DURATION_MS;
    const timer = window.setTimeout(() => {
      setIntroStage('done');
    }, exitDelay);
    return () => {
      window.clearTimeout(timer);
    };
  }, [introStage]);

  return (
    <I18nProvider initialLanguage={initialLanguage}>
      <MotionConfig reducedMotion="user">
        <ErrorBoundary onReset={() => navigate('home')}>
          {showIntro && (
            <IntroLoader exiting={introStage === 'exiting'} onComplete={handleIntroComplete} />
          )}

          <motion.div
            data-testid="app-shell"
            data-intro-active={introActive ? 'true' : 'false'}
            initial={false}
            animate={{ opacity: introActive ? 0 : 1 }}
            transition={{ duration: 0.42, ease: [0.16, 1, 0.3, 1] }}
            className={`flex min-h-screen flex-col overflow-x-clip bg-[#F8FAFC] dark:bg-[#07080A] text-[#0F172A] dark:text-[#F8FAFC] transition-colors ${
              introActive ? 'pointer-events-none' : ''
            }`}
          >
            <Header
              activeView={activeView}
              onNavigate={navigate}
              isDark={isDark}
              onToggleTheme={toggleTheme}
            />

            <main className="flex-1 min-w-0">
              {activeView === 'home' ? (
                <HomePage
                  onStartSpeedTest={() => navigate('speedtest')}
                  onNavigate={navigate}
                  historyCount={history.pagination?.totalCount || 0}
                />
              ) : activeView === 'speedtest' ? (
                <DashboardPage
                  isDark={isDark}
                  health={health}
                  healthLoading={healthLoading}
                  healthError={healthError}
                  networkInfo={networkInfo}
                  onRefreshHealth={checkHealth}
                  onTestComplete={history.saveCompletedResult}
                  saveStatus={history.saveStatus}
                  onResetSaveStatus={history.resetSaveStatus}
                  onNavigateToHistory={() => navigate('history')}
                />
              ) : activeView === 'history' ? (
                <HistoryPage
                  isDark={isDark}
                  health={health}
                  healthLoading={healthLoading}
                  onRefreshHealth={checkHealth}
                  onNavigateToTest={() => navigate('speedtest')}
                  history={history}
                />
              ) : (
                <AboutPage onNavigateToTest={() => navigate('speedtest')} />
              )}
            </main>

            <Footer onNavigate={navigate} />
          </motion.div>
        </ErrorBoundary>
      </MotionConfig>
    </I18nProvider>
  );
}
