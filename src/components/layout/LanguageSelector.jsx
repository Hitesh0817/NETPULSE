import { useEffect, useId, useMemo, useRef, useState } from 'react';
import { AnimatePresence, motion, useReducedMotion } from 'framer-motion';
import { Check, ChevronDown, Loader2, Search, X } from 'lucide-react';
import { useI18n } from '../../i18n/I18nContext.jsx';
import { CountryFlag } from './CountryFlag.jsx';

export function LanguageSelector({ variant = 'header', onLanguageSelected = null }) {
  const { language, languageMeta, languages, isTranslating, setLanguage, t } = useI18n();
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [debouncedQuery, setDebouncedQuery] = useState('');
  const [highlightedIndex, setHighlightedIndex] = useState(0);

  const containerRef = useRef(null);
  const triggerRef = useRef(null);
  const searchInputRef = useRef(null);
  const optionRefs = useRef([]);
  const prefersReducedMotion = useReducedMotion();
  const listboxId = useId();

  // Debounce search input cleanly (150ms)
  useEffect(() => {
    const timer = window.setTimeout(() => {
      setDebouncedQuery(query);
    }, 150);
    return () => {
      window.clearTimeout(timer);
    };
  }, [query]);

  const filteredLanguages = useMemo(() => {
    const trimmed = debouncedQuery.trim().toLowerCase();
    if (!trimmed) {
      return languages;
    }
    return languages.filter(
      (item) =>
        item.name.toLowerCase().includes(trimmed) ||
        item.nativeName.toLowerCase().includes(trimmed) ||
        item.code.toLowerCase().includes(trimmed)
    );
  }, [debouncedQuery, languages]);

  const clampedHighlightIndex = useMemo(() => {
    if (filteredLanguages.length === 0) return -1;
    if (highlightedIndex >= 0 && highlightedIndex < filteredLanguages.length) {
      return highlightedIndex;
    }
    return 0;
  }, [filteredLanguages.length, highlightedIndex]);

  // Close on outside click
  useEffect(() => {
    if (!open) return undefined;

    const handlePointerDown = (event) => {
      if (containerRef.current && !containerRef.current.contains(event.target)) {
        setOpen(false);
      }
    };

    document.addEventListener('mousedown', handlePointerDown);
    return () => {
      document.removeEventListener('mousedown', handlePointerDown);
    };
  }, [open]);

  // Auto-focus search input on open
  useEffect(() => {
    if (!open) return undefined;
    const focusTimer = window.setTimeout(() => {
      searchInputRef.current?.focus();
    }, 20);
    return () => {
      window.clearTimeout(focusTimer);
    };
  }, [open]);

  const handleToggle = () => {
    setOpen((prev) => {
      const next = !prev;
      if (next) {
        setQuery('');
        setDebouncedQuery('');
        const activeIdx = languages.findIndex(
          (item) => item.code.toLowerCase() === language.toLowerCase()
        );
        setHighlightedIndex(activeIdx >= 0 ? activeIdx : 0);
      }
      return next;
    });
  };

  const handleSelectLanguage = (code) => {
    setLanguage(code);
    setOpen(false);
    setQuery('');
    setDebouncedQuery('');
    onLanguageSelected?.(code);
    triggerRef.current?.focus();
  };

  const handleKeyDown = (event) => {
    if (!open) {
      if (event.key === 'ArrowDown' || event.key === 'Enter' || event.key === ' ') {
        event.preventDefault();
        handleToggle();
      }
      return;
    }

    if (event.key === 'Escape') {
      event.preventDefault();
      setOpen(false);
      triggerRef.current?.focus();
      return;
    }

    if (filteredLanguages.length === 0) {
      return;
    }

    if (event.key === 'ArrowDown') {
      event.preventDefault();
      const nextIdx = (clampedHighlightIndex + 1) % filteredLanguages.length;
      setHighlightedIndex(nextIdx);
      optionRefs.current[nextIdx]?.scrollIntoView?.({ block: 'nearest' });
    } else if (event.key === 'ArrowUp') {
      event.preventDefault();
      const nextIdx =
        (clampedHighlightIndex - 1 + filteredLanguages.length) % filteredLanguages.length;
      setHighlightedIndex(nextIdx);
      optionRefs.current[nextIdx]?.scrollIntoView?.({ block: 'nearest' });
    } else if (event.key === 'Home') {
      event.preventDefault();
      setHighlightedIndex(0);
      optionRefs.current[0]?.scrollIntoView?.({ block: 'nearest' });
    } else if (event.key === 'End') {
      event.preventDefault();
      const last = filteredLanguages.length - 1;
      setHighlightedIndex(last);
      optionRefs.current[last]?.scrollIntoView?.({ block: 'nearest' });
    } else if (event.key === 'Enter') {
      const target = filteredLanguages[clampedHighlightIndex];
      if (target) {
        event.preventDefault();
        handleSelectLanguage(target.code);
      }
    }
  };

  const isMobileDrawer = variant === 'mobile';
  const selectLanguageLabel = t('Select website language');
  const currentTitle = t('Language: {language}', { language: languageMeta.nativeName });

  return (
    <div
      ref={containerRef}
      onKeyDown={handleKeyDown}
      className={`relative ${isMobileDrawer ? 'w-full' : ''}`}
    >
      <button
        ref={triggerRef}
        type="button"
        data-testid={isMobileDrawer ? 'language-selector-mobile-trigger' : 'language-selector-trigger'}
        onClick={handleToggle}
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-controls={open ? listboxId : undefined}
        aria-label={selectLanguageLabel}
        title={currentTitle}
        className={
          isMobileDrawer
            ? 'flex min-h-[44px] w-full items-center justify-between gap-2 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#080B12] px-3 py-2.5 text-sm font-medium text-slate-800 dark:text-[#F8FAFC] hover:border-[#3B82F6] transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#3B82F6]'
            : 'inline-flex h-10 max-w-[140px] md:max-w-[160px] lg:max-w-[190px] items-center gap-2 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#101622] px-2.5 sm:px-3 text-xs font-medium text-slate-700 dark:text-[#F8FAFC] hover:border-slate-300 dark:hover:border-slate-700 hover:text-slate-900 transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#3B82F6]'
        }
      >
        <span className="flex items-center gap-2 min-w-0">
          {isTranslating ? (
            <Loader2
              className="h-4 w-4 shrink-0 animate-spin text-[#3B82F6]"
              aria-hidden="true"
            />
          ) : (
            <CountryFlag
              flagCode={languageMeta.flagCode}
              flag={languageMeta.flag}
              label={languageMeta.name}
              size="sm"
            />
          )}
          <span className="truncate">{languageMeta.nativeName}</span>
        </span>
        <ChevronDown
          className={`h-3.5 w-3.5 shrink-0 text-slate-400 transition-transform duration-150 ${
            open ? 'rotate-180' : ''
          }`}
          aria-hidden="true"
        />
      </button>

      <AnimatePresence>
        {open && (
          <motion.div
            data-testid={
              isMobileDrawer ? 'language-selector-mobile-dropdown' : 'language-selector-dropdown'
            }
            initial={prefersReducedMotion ? { opacity: 1 } : { opacity: 0, y: 6, scale: 0.98 }}
            animate={prefersReducedMotion ? { opacity: 1 } : { opacity: 1, y: 0, scale: 1 }}
            exit={prefersReducedMotion ? { opacity: 0 } : { opacity: 0, y: 4, scale: 0.98 }}
            transition={{ duration: prefersReducedMotion ? 0 : 0.16, ease: [0.16, 1, 0.3, 1] }}
            className={
              isMobileDrawer
                ? 'mt-2 w-full rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0E1015] shadow-xl overflow-hidden'
                : 'absolute end-0 mt-2 z-50 w-72 sm:w-80 max-w-[calc(100vw-2rem)] rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0E1015] shadow-2xl shadow-black/25 overflow-hidden'
            }
          >
            {/* Search Input Header */}
            <div className="border-b border-slate-200 dark:border-slate-800 p-2.5">
              <div className="relative flex items-center">
                <Search
                  className="pointer-events-none absolute start-2.5 h-3.5 w-3.5 text-slate-400"
                  aria-hidden="true"
                />
                <input
                  ref={searchInputRef}
                  type="search"
                  value={query}
                  onChange={(event) => {
                    setQuery(event.target.value);
                    setHighlightedIndex(0);
                  }}
                  placeholder={t('Search {count} languages...', { count: languages.length })}
                  aria-label={t('Search languages')}
                  aria-controls={listboxId}
                  className="w-full rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#07080A] py-2 ps-8 pe-8 text-base sm:text-xs text-slate-900 dark:text-[#F8FAFC] placeholder:text-slate-400 focus:border-[#3B82F6] focus:outline-none"
                />
                {query && (
                  <button
                    type="button"
                    onClick={() => {
                      setQuery('');
                      setDebouncedQuery('');
                      searchInputRef.current?.focus();
                    }}
                    aria-label={t('Clear search')}
                    className="absolute end-1.5 inline-flex h-7 w-7 items-center justify-center rounded text-slate-400 hover:text-slate-700 dark:hover:text-slate-200"
                  >
                    <X className="h-3.5 w-3.5" aria-hidden="true" />
                  </button>
                )}
              </div>
              <p className="mt-1.5 flex items-center justify-between px-1 font-mono text-[10px] text-slate-500 dark:text-[#94A3B8]">
                <span>{t('{count} languages available', { count: filteredLanguages.length })}</span>
                <span>{languageMeta.rtl ? 'RTL' : 'LTR'}</span>
              </p>
            </div>

            {/* Scrollable Worldwide Language List */}
            <ul
              id={listboxId}
              role="listbox"
              aria-label={t('Available languages')}
              className={`${
                isMobileDrawer ? 'max-h-[min(16rem,45vh)]' : 'max-h-[min(18rem,55vh)]'
              } overflow-y-auto overscroll-contain touch-pan-y py-1.5 divide-y divide-slate-100 dark:divide-slate-800/50`}
            >
              {filteredLanguages.length === 0 ? (
                <li className="px-4 py-6 text-center text-xs text-slate-500 dark:text-[#94A3B8]">
                  {t('No matching languages found.')}
                </li>
              ) : (
                filteredLanguages.map((item, idx) => {
                  const isActive = item.code.toLowerCase() === language.toLowerCase();
                  const isHighlighted = idx === clampedHighlightIndex;

                  return (
                    <li
                      key={item.code}
                      ref={(el) => {
                        optionRefs.current[idx] = el;
                      }}
                      role="option"
                      aria-selected={isActive}
                      onMouseEnter={() => setHighlightedIndex(idx)}
                      onClick={() => handleSelectLanguage(item.code)}
                      className={`flex cursor-pointer items-center justify-between gap-3 px-3.5 py-2.5 text-start transition-colors ${
                        isActive
                          ? 'bg-[#3B82F6]/12 text-slate-900 dark:text-[#F8FAFC]'
                          : isHighlighted
                            ? 'bg-slate-100 dark:bg-slate-800/70 text-slate-900 dark:text-[#F8FAFC]'
                            : 'text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800/40'
                      }`}
                    >
                      <div className="flex min-w-0 flex-1 items-center gap-2.5">
                        <CountryFlag
                          flagCode={item.flagCode}
                          flag={item.flag}
                          label={item.name}
                          size="md"
                        />
                        <div className="min-w-0 flex-1">
                          <p className="truncate text-xs font-semibold">{item.nativeName}</p>
                          <p className="truncate text-[11px] text-slate-500 dark:text-[#94A3B8]">
                            {item.name}
                          </p>
                        </div>
                      </div>

                      <div className="flex items-center gap-2 shrink-0">
                        <span
                          dir="ltr"
                          className="font-mono text-[10px] uppercase text-slate-400 dark:text-slate-500"
                        >
                          {item.code}
                        </span>
                        {isActive && (
                          <Check
                            className="h-3.5 w-3.5 text-[#3B82F6] dark:text-[#06B6D4]"
                            aria-hidden="true"
                          />
                        )}
                      </div>
                    </li>
                  );
                })
              )}
            </ul>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
