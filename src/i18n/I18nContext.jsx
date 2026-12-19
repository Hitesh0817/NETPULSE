import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
} from 'react';
import {
  WORLD_LANGUAGES,
  findLanguageMeta,
  isRtlLanguage,
  normalizeLanguageCode,
} from './catalog.js';
import {
  fetchSupportedLanguages,
  translateTextBatch,
} from '../services/translationApi.js';

export const LANGUAGE_STORAGE_KEY = 'netpulse-language';
export const TRANSLATION_CACHE_STORAGE_KEY = 'netpulse-i18n-cache-v1';
const MAX_CACHED_LANGUAGES = 6;
const BATCH_CHUNK_SIZE = 45;

const providerQueues = new Map();

function getProviderRuntime(providerId) {
  let entry = providerQueues.get(providerId);
  if (!entry) {
    entry = {
      pending: new Map(),
      inFlight: new Map(),
      failed: new Map(),
      scheduleFlush: null,
    };
    providerQueues.set(providerId, entry);
  }
  return entry;
}

function getBucket(storeMap, lang) {
  let bucket = storeMap.get(lang);
  if (!bucket) {
    bucket = new Set();
    storeMap.set(lang, bucket);
  }
  return bucket;
}

export function clearI18nRuntimeQueues() {
  providerQueues.clear();
}

export function interpolateText(template, vars) {
  if (typeof template !== 'string') {
    return '';
  }
  if (!vars || typeof vars !== 'object') {
    return template;
  }
  return template.replace(/\{([a-zA-Z0-9_]+)\}/g, (match, key) => {
    if (
      Object.prototype.hasOwnProperty.call(vars, key) &&
      vars[key] !== undefined &&
      vars[key] !== null
    ) {
      return String(vars[key]);
    }
    return match;
  });
}

function readStoredLanguage() {
  if (typeof window === 'undefined') {
    return 'en';
  }
  try {
    const raw = window.localStorage.getItem(LANGUAGE_STORAGE_KEY);
    return raw ? normalizeLanguageCode(raw) : 'en';
  } catch {
    return 'en';
  }
}

function persistSelectedLanguage(code) {
  if (typeof window === 'undefined') {
    return;
  }
  try {
    window.localStorage.setItem(LANGUAGE_STORAGE_KEY, code);
  } catch {
    // Ignore storage quota or sandbox restrictions
  }
}

function readStoredTranslationCache() {
  if (typeof window === 'undefined') {
    return {};
  }
  try {
    const raw = window.localStorage.getItem(TRANSLATION_CACHE_STORAGE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? parsed : {};
  } catch {
    return {};
  }
}

function persistTranslationCache(cacheObj) {
  if (typeof window === 'undefined') {
    return;
  }
  try {
    const keys = Object.keys(cacheObj);
    const trimmed = {};
    const keptKeys = keys.slice(-MAX_CACHED_LANGUAGES);
    for (const key of keptKeys) {
      trimmed[key] = cacheObj[key];
    }
    window.localStorage.setItem(TRANSLATION_CACHE_STORAGE_KEY, JSON.stringify(trimmed));
  } catch {
    // Ignore storage quota restrictions
  }
}

const DEFAULT_I18N_VALUE = {
  language: 'en',
  languageMeta: findLanguageMeta('en', WORLD_LANGUAGES),
  languages: WORLD_LANGUAGES,
  dir: 'ltr',
  isRtl: false,
  isTranslating: false,
  translationNotice: null,
  setLanguage: () => {},
  dismissNotice: () => {},
  t: (text, vars) => interpolateText(text, vars),
};

const I18nContext = createContext(DEFAULT_I18N_VALUE);

export function I18nProvider({ children, initialLanguage = null }) {
  const providerId = useId();
  const [languages, setLanguages] = useState(WORLD_LANGUAGES);
  const [language, setLanguageState] = useState(() =>
    initialLanguage ? normalizeLanguageCode(initialLanguage) : readStoredLanguage()
  );
  const [cacheByLang, setCacheByLang] = useState(readStoredTranslationCache);
  const [isTranslating, setIsTranslating] = useState(false);
  const [translationNotice, setTranslationNotice] = useState(null);

  const cacheRef = useRef(cacheByLang);
  useEffect(() => {
    cacheRef.current = cacheByLang;
  }, [cacheByLang]);

  useEffect(() => {
    return () => {
      providerQueues.delete(providerId);
    };
  }, [providerId]);

  const languageMeta = useMemo(
    () => findLanguageMeta(language, languages),
    [language, languages]
  );
  const isRtl = useMemo(() => isRtlLanguage(language), [language]);
  const dir = isRtl ? 'rtl' : 'ltr';

  // Fetch dynamic worldwide language catalog from backend proxy (keeps built-in 135+ fallback)
  useEffect(() => {
    const controller = new AbortController();
    fetchSupportedLanguages({ signal: controller.signal })
      .then((catalog) => {
        if (Array.isArray(catalog?.languages) && catalog.languages.length > 0) {
          setLanguages(catalog.languages);
        }
      })
      .catch(() => {
        // Retain built-in WORLD_LANGUAGES catalog silently
      });

    return () => {
      controller.abort();
    };
  }, []);

  // Synchronize <html lang="..."> and <html dir="rtl|ltr"> globally
  useEffect(() => {
    if (typeof document === 'undefined') return;
    document.documentElement.lang = languageMeta.code;
    document.documentElement.dir = dir;
  }, [dir, languageMeta.code]);

  const setLanguage = useCallback(
    (nextRawCode) => {
      const normalized = normalizeLanguageCode(nextRawCode);
      setLanguageState(normalized);
      persistSelectedLanguage(normalized);
      setTranslationNotice(null);

      if (normalized === 'en') {
        setIsTranslating(false);
        return;
      }

      // Clear previous failure marks so user selection triggers a clean retry if needed
      getProviderRuntime(providerId).failed.delete(normalized);
    },
    [providerId]
  );

  const dismissNotice = useCallback(() => {
    setTranslationNotice(null);
  }, []);

  // Debounced auto-flusher that translates any uncached strings rendered across any page or modal
  useEffect(() => {
    const runtime = getProviderRuntime(providerId);
    if (language === 'en') {
      runtime.scheduleFlush = null;
      return undefined;
    }

    let cancelled = false;
    let flushTimer = null;
    const controller = new AbortController();

    const flushMissing = async () => {
      if (cancelled) return;

      const pendingBucket = getBucket(runtime.pending, language);
      const inFlightBucket = getBucket(runtime.inFlight, language);
      const failedBucket = getBucket(runtime.failed, language);
      const existingCache = cacheRef.current[language] || {};

      const missing = Array.from(pendingBucket).filter(
        (str) =>
          existingCache[str] === undefined &&
          !inFlightBucket.has(str) &&
          !failedBucket.has(str)
      );

      pendingBucket.clear();

      if (missing.length === 0) {
        if (inFlightBucket.size === 0) {
          setIsTranslating(false);
        }
        return;
      }

      missing.forEach((str) => inFlightBucket.add(str));
      setIsTranslating(true);

      const chunks = [];
      for (let i = 0; i < missing.length; i += BATCH_CHUNK_SIZE) {
        chunks.push(missing.slice(i, i + BATCH_CHUNK_SIZE));
      }

      let hadFailure = false;
      let failureMessage = null;

      try {
        for (const chunk of chunks) {
          if (cancelled) break;
          try {
            const response = await translateTextBatch({
              targetLanguage: language,
              targetLanguageName: languageMeta.name,
              texts: chunk,
              signal: controller.signal,
            });

            if (cancelled) break;

            const returnedMap = response?.translations || {};
            setCacheByLang((prev) => {
              const prevLangMap = prev[language] || {};
              const nextLangMap = { ...prevLangMap };
              for (const original of chunk) {
                if (typeof returnedMap[original] === 'string' && returnedMap[original].length > 0) {
                  nextLangMap[original] = returnedMap[original];
                }
              }
              const nextCache = { ...prev, [language]: nextLangMap };
              cacheRef.current = nextCache;
              persistTranslationCache(nextCache);
              return nextCache;
            });
          } catch (err) {
            if (err?.name === 'AbortError' || cancelled) {
              break;
            }
            hadFailure = true;
            failureMessage =
              err?.message ||
              'Live translation is currently unavailable. Displaying English fallback text.';
            chunk.forEach((str) => failedBucket.add(str));
          } finally {
            chunk.forEach((str) => inFlightBucket.delete(str));
          }
        }
      } finally {
        if (!cancelled) {
          if (hadFailure && failureMessage) {
            setTranslationNotice(failureMessage);
          }
          if (inFlightBucket.size === 0) {
            setIsTranslating(false);
          }
          // If more strings arrived while in-flight, schedule another pass
          if (getBucket(runtime.pending, language).size > 0) {
            scheduleFlush();
          }
        }
      }
    };

    const scheduleFlush = () => {
      if (cancelled || flushTimer !== null) return;
      flushTimer = window.setTimeout(() => {
        flushTimer = null;
        flushMissing();
      }, 30);
    };

    runtime.scheduleFlush = scheduleFlush;
    scheduleFlush();

    return () => {
      cancelled = true;
      if (runtime.scheduleFlush === scheduleFlush) {
        runtime.scheduleFlush = null;
      }
      if (flushTimer !== null) {
        window.clearTimeout(flushTimer);
      }
      controller.abort();
      const inFlightBucket = runtime.inFlight.get(language);
      if (inFlightBucket) {
        inFlightBucket.clear();
      }
    };
  }, [language, languageMeta.name, providerId]);

  const t = useCallback(
    (englishText, vars) => {
      if (typeof englishText !== 'string' || englishText.length === 0) {
        return '';
      }

      if (language === 'en') {
        return interpolateText(englishText, vars);
      }

      const langCache = cacheByLang[language];
      const translated = langCache?.[englishText];
      if (typeof translated === 'string' && translated.length > 0) {
        return interpolateText(translated, vars);
      }

      const runtime = getProviderRuntime(providerId);
      const inFlightBucket = getBucket(runtime.inFlight, language);
      const failedBucket = getBucket(runtime.failed, language);
      if (!inFlightBucket.has(englishText) && !failedBucket.has(englishText)) {
        getBucket(runtime.pending, language).add(englishText);
        runtime.scheduleFlush?.();
      }

      return interpolateText(englishText, vars);
    },
    [cacheByLang, language, providerId]
  );

  const value = useMemo(
    () => ({
      language,
      languageMeta,
      languages,
      dir,
      isRtl,
      isTranslating,
      translationNotice,
      setLanguage,
      dismissNotice,
      t,
    }),
    [
      dir,
      dismissNotice,
      isRtl,
      isTranslating,
      language,
      languageMeta,
      languages,
      setLanguage,
      t,
      translationNotice,
    ]
  );

  return <I18nContext.Provider value={value}>{children}</I18nContext.Provider>;
}

export function useI18n() {
  return useContext(I18nContext);
}
