import {
  WORLD_LANGUAGES,
  isRtlLanguage,
  normalizeLanguageCode,
  resolveFlagForLanguage,
} from '../../src/i18n/catalog.js';
import { env } from '../config/env.js';

const CATALOG_CACHE_TTL_MS = 12 * 60 * 60 * 1000;

function resolveNativeName(code, englishName) {
  const known = WORLD_LANGUAGES.find((item) => item.code.toLowerCase() === code.toLowerCase());
  if (known) {
    return known.nativeName;
  }

  try {
    if (typeof Intl !== 'undefined' && typeof Intl.DisplayNames === 'function') {
      const display = new Intl.DisplayNames([code], { type: 'language' });
      const localized = display.of(code);
      if (localized && localized.toLowerCase() !== code.toLowerCase()) {
        return localized;
      }
    }
  } catch {
    // Fallback to provider English name
  }

  return englishName || code;
}

export function createTranslationCatalogService(options = {}) {
  let cachedCatalog = null;
  let cacheExpiresAt = 0;
  let inFlightPromise = null;

  async function buildCatalog(now) {
    const googleKey =
      options.googleTranslateApiKey ?? env.translation.googleTranslateApiKey ?? '';
    const geminiKey = options.geminiApiKey ?? env.translation.geminiApiKey ?? '';
    const fetchImpl = options.fetchImpl ?? globalThis.fetch;

    const baseMap = new Map(
      WORLD_LANGUAGES.map((entry) => [entry.code.toLowerCase(), { ...entry }])
    );

    const provider = googleKey
      ? 'google-cloud-translation'
      : geminiKey
        ? 'gemini-server-translation'
        : 'catalog-fallback';

    if (googleKey && typeof fetchImpl === 'function') {
      try {
        const endpoint = `https://translation.googleapis.com/language/translate/v2/languages?target=en&key=${encodeURIComponent(
          googleKey
        )}`;
        const response = await fetchImpl(endpoint, {
          method: 'GET',
          headers: { Accept: 'application/json' },
          signal: AbortSignal.timeout(env.translation.requestTimeoutMs),
        });

        if (response.ok) {
          const payload = await response.json();
          const remoteList = payload?.data?.languages;
          if (Array.isArray(remoteList) && remoteList.length > 0) {
            for (const remoteItem of remoteList) {
              const code = normalizeLanguageCode(remoteItem?.language);
              if (!code) continue;
              const key = code.toLowerCase();
              const existing = baseMap.get(key);
              const englishName = remoteItem?.name || existing?.name || code;
              const flagMeta = resolveFlagForLanguage(code);
              baseMap.set(key, {
                code,
                name: englishName,
                nativeName: existing?.nativeName || resolveNativeName(code, englishName),
                flagCode: existing?.flagCode || flagMeta.flagCode,
                countryCode: existing?.countryCode || flagMeta.countryCode,
                flag: existing?.flag || flagMeta.flag,
                rtl: isRtlLanguage(code),
              });
            }
          }
        }
      } catch {
        // Retain static worldwide language catalog gracefully if remote catalog lookup fails
      }
    }

    const sorted = Array.from(baseMap.values()).sort((a, b) => {
      if (a.code === 'en') return -1;
      if (b.code === 'en') return 1;
      return a.name.localeCompare(b.name, 'en');
    });

    cachedCatalog = {
      provider,
      defaultLanguage: 'en',
      count: sorted.length,
      languages: sorted,
    };
    cacheExpiresAt = now + CATALOG_CACHE_TTL_MS;

    return cachedCatalog;
  }

  async function getLanguages() {
    const now = Date.now();
    if (cachedCatalog && now < cacheExpiresAt) {
      return cachedCatalog;
    }

    if (inFlightPromise) {
      return inFlightPromise;
    }

    inFlightPromise = buildCatalog(now).finally(() => {
      inFlightPromise = null;
    });

    return inFlightPromise;
  }

  return {
    getLanguages,
    clearCache() {
      cachedCatalog = null;
      cacheExpiresAt = 0;
    },
  };
}
