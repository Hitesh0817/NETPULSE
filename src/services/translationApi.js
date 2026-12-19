import { WORLD_LANGUAGES } from '../i18n/catalog.js';

export class TranslationApiError extends Error {
  constructor(message, { status = 503, code = 'TRANSLATION_UNAVAILABLE', fallbackLanguage = 'en' } = {}) {
    super(message);
    this.name = 'TranslationApiError';
    this.status = status;
    this.code = code;
    this.fallbackLanguage = fallbackLanguage;
  }
}

export async function fetchSupportedLanguages({ signal, fetchImpl = globalThis.fetch } = {}) {
  if (typeof fetchImpl !== 'function') {
    return { provider: 'local-catalog', languages: WORLD_LANGUAGES };
  }

  try {
    const response = await fetchImpl('/api/i18n/languages', {
      method: 'GET',
      headers: { Accept: 'application/json' },
      signal,
    });

    if (!response || !response.ok) {
      return { provider: 'local-catalog', languages: WORLD_LANGUAGES };
    }

    const payload = await response.json();
    if (Array.isArray(payload?.languages) && payload.languages.length >= 20) {
      return {
        provider: payload.provider || 'api-catalog',
        languages: payload.languages,
      };
    }

    return { provider: 'local-catalog', languages: WORLD_LANGUAGES };
  } catch (error) {
    if (error?.name === 'AbortError') {
      throw error;
    }
    return { provider: 'local-catalog', languages: WORLD_LANGUAGES };
  }
}

export async function translateTextBatch({
  targetLanguage,
  targetLanguageName,
  texts,
  signal,
  fetchImpl = globalThis.fetch,
} = {}) {
  if (typeof fetchImpl !== 'function') {
    throw new TranslationApiError('Fetch API unavailable for translation.');
  }

  const response = await fetchImpl('/api/i18n/translate', {
    method: 'POST',
    cache: 'no-store',
    headers: {
      'Content-Type': 'application/json',
      Accept: 'application/json',
    },
    body: JSON.stringify({
      targetLanguage,
      targetLanguageName,
      texts,
    }),
    signal,
  });

  let payload;
  try {
    payload = await response.json();
  } catch {
    payload = null;
  }

  if (!response.ok || payload?.status === 'error') {
    throw new TranslationApiError(
      payload?.message || `Translation service failed with HTTP ${response.status}. Falling back to English.`,
      {
        status: response.status,
        code: payload?.code || 'TRANSLATION_UNAVAILABLE',
        fallbackLanguage: payload?.fallbackLanguage || 'en',
      }
    );
  }

  return payload;
}
