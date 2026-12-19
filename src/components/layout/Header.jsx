import { useState } from 'react';
import { Moon, Sun, Menu, X, AlertCircle } from 'lucide-react';
import { NAV_ITEMS, getRoutePath } from '../../utils/navigation.js';
import { useI18n } from '../../i18n/I18nContext.jsx';
import { LanguageSelector } from './LanguageSelector.jsx';

export function Header({ activeView, onNavigate, isDark, onToggleTheme }) {
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const { t, translationNotice, dismissNotice } = useI18n();

  const handleLinkClick = (event, viewId) => {
    if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey || event.button !== 0) {
      return;
    }
    event.preventDefault();
    onNavigate(viewId);
    setMobileMenuOpen(false);
  };

  return (
    <header className="sticky top-0 z-40 border-b border-slate-200/80 dark:border-slate-800/80 bg-[#F8FAFC]/85 dark:bg-[#07080A]/85 backdrop-blur-md">
      <div className="mx-auto flex h-16 max-w-6xl items-center justify-between gap-3 md:gap-4 lg:gap-8 px-4 sm:px-6 lg:px-8">
        {/* Zone 1: Single-line Brand Wordmark */}
        <a
          href={getRoutePath('home')}
          onClick={(event) => handleLinkClick(event, 'home')}
          className="inline-flex items-center gap-2.5 text-start whitespace-nowrap shrink-0 rounded-md focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#3B82F6]"
          aria-label={t('NETPULSE Home')}
        >
          <svg
            width="24"
            height="24"
            viewBox="0 0 24 24"
            fill="none"
            aria-hidden="true"
            className="shrink-0"
          >
            <rect
              x="2"
              y="2"
              width="20"
              height="20"
              rx="6"
              className="fill-[#3B82F6]/15 stroke-[#3B82F6]"
              strokeWidth="1.5"
            />
            <path
              d="M5.5 13H8.5L10.5 8.5L13.5 15.5L15.5 11.5H18.5"
              className="stroke-[#06B6D4]"
              strokeWidth="1.75"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          </svg>
          <span className="font-display text-lg font-bold tracking-tight text-slate-900 dark:text-[#F8FAFC]">
            NETPULSE
          </span>
        </a>

        {/* Zone 2: Clean single-line text navigation links */}
        <nav
          aria-label={t('Primary Navigation')}
          className="hidden md:flex items-center gap-4 lg:gap-7 text-sm font-medium"
        >
          {NAV_ITEMS.map((item) => {
            const isActive = activeView === item.id;
            return (
              <a
                key={item.id}
                href={item.path}
                onClick={(event) => handleLinkClick(event, item.id)}
                aria-current={isActive ? 'page' : undefined}
                className={`relative py-1 whitespace-nowrap shrink-0 transition-colors focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[#3B82F6] ${
                  isActive
                    ? 'text-slate-900 dark:text-[#F8FAFC]'
                    : 'text-slate-600 dark:text-[#94A3B8] hover:text-slate-900 dark:hover:text-[#F8FAFC]'
                }`}
              >
                {t(item.label)}
                {isActive && (
                  <span
                    aria-hidden="true"
                    className="absolute inset-x-0 -bottom-[19px] h-[2px] bg-[#3B82F6]"
                  />
                )}
              </a>
            );
          })}
        </nav>

        {/* Zone 3: Language Selector + Theme Toggle + Mobile Menu Control */}
        <div className="flex items-center gap-2 shrink-0">
          <div className="hidden sm:block">
            <LanguageSelector variant="header" />
          </div>

          <button
            type="button"
            onClick={onToggleTheme}
            aria-label={isDark ? t('Switch to light theme') : t('Switch to dark theme')}
            title={isDark ? t('Switch to light theme') : t('Switch to dark theme')}
            className="inline-flex h-11 w-11 sm:h-10 sm:w-10 items-center justify-center rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#101622] text-slate-700 dark:text-[#94A3B8] hover:text-slate-900 dark:hover:text-[#F8FAFC] hover:border-slate-300 dark:hover:border-slate-700 transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#3B82F6]"
          >
            {isDark ? (
              <Sun className="h-4 w-4" aria-hidden="true" />
            ) : (
              <Moon className="h-4 w-4" aria-hidden="true" />
            )}
          </button>

          <button
            type="button"
            onClick={() => setMobileMenuOpen((prev) => !prev)}
            aria-expanded={mobileMenuOpen}
            aria-controls="mobile-nav"
            aria-label={mobileMenuOpen ? t('Close navigation menu') : t('Open navigation menu')}
            className="md:hidden inline-flex h-11 w-11 items-center justify-center rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#101622] text-slate-700 dark:text-[#94A3B8] hover:text-slate-900 dark:hover:text-[#F8FAFC] transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#3B82F6]"
          >
            {mobileMenuOpen ? (
              <X className="h-4 w-4" aria-hidden="true" />
            ) : (
              <Menu className="h-4 w-4" aria-hidden="true" />
            )}
          </button>
        </div>
      </div>

      {/* Graceful Non-Blocking Translation Fallback Notice */}
      {translationNotice && (
        <div
          role="status"
          aria-live="polite"
          data-testid="translation-fallback-notice"
          className="border-t border-amber-500/30 bg-amber-500/10 px-4 py-2 text-xs text-slate-800 dark:text-amber-200"
        >
          <div className="mx-auto flex max-w-6xl items-center justify-between gap-3">
            <span className="flex items-center gap-2">
              <AlertCircle className="h-3.5 w-3.5 shrink-0 text-amber-500" aria-hidden="true" />
              <span>{t(translationNotice)}</span>
            </span>
            <button
              type="button"
              onClick={dismissNotice}
              aria-label={t('Dismiss notice')}
              className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded hover:bg-amber-500/20"
            >
              <X className="h-3.5 w-3.5" aria-hidden="true" />
            </button>
          </div>
        </div>
      )}

      {/* Responsive Mobile Navigation Drawer */}
      {mobileMenuOpen && (
        <nav
          id="mobile-nav"
          aria-label={t('Mobile Navigation')}
          className="md:hidden border-t border-slate-200 dark:border-slate-800 bg-white dark:bg-[#101622] px-4 py-3 space-y-3"
        >
          <div className="flex flex-col gap-1">
            {NAV_ITEMS.map((item) => {
              const isActive = activeView === item.id;
              return (
                <a
                  key={item.id}
                  href={item.path}
                  onClick={(event) => handleLinkClick(event, item.id)}
                  aria-current={isActive ? 'page' : undefined}
                  className={`flex min-h-[44px] w-full items-center text-start rounded-lg px-3 py-2.5 text-sm font-medium transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#3B82F6] ${
                    isActive
                      ? 'bg-[#3B82F6]/10 text-[#3B82F6] dark:text-[#3B82F6]'
                      : 'text-slate-700 dark:text-[#94A3B8] hover:bg-slate-100 dark:hover:bg-slate-800/60'
                  }`}
                >
                  {t(item.label)}
                </a>
              );
            })}
          </div>

          <div className="sm:hidden border-t border-slate-200 dark:border-slate-800 pt-3">
            <p className="mb-1.5 px-1 text-[11px] font-medium text-slate-500 dark:text-[#94A3B8]">
              {t('Language')}
            </p>
            <LanguageSelector
              variant="mobile"
              onLanguageSelected={() => setMobileMenuOpen(false)}
            />
          </div>
        </nav>
      )}
    </header>
  );
}
