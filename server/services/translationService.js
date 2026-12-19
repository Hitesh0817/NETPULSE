import { GoogleGenAI } from '@google/genai';
import { env } from '../config/env.js';
import { findLanguageMeta, isRtlLanguage, normalizeLanguageCode } from '../../src/i18n/catalog.js';

export class TranslationServiceError extends Error {
  constructor(message, { status = 503, code = 'TRANSLATION_UNAVAILABLE' } = {}) {
    super(message);
    this.name = 'TranslationServiceError';
    this.status = status;
    this.code = code;
  }
}

const LANGUAGE_CODE_PATTERN = /^[a-zA-Z]{2,3}(?:-[a-zA-Z0-9]{2,8})*$/;
const PLACEHOLDER_PATTERN = /\{([a-zA-Z0-9_]+)\}/g;

function protectPlaceholders(text) {
  const tokens = [];
  const protectedText = text.replace(PLACEHOLDER_PATTERN, (fullMatch) => {
    const token = `[[NP_${tokens.length}]]`;
    tokens.push(fullMatch);
    return token;
  });
  return { protectedText, tokens };
}

function restorePlaceholders(translatedText, tokens) {
  if (!tokens || tokens.length === 0) {
    return translatedText;
  }
  let restored = translatedText;
  for (let i = 0; i < tokens.length; i += 1) {
    const exactToken = `[[NP_${i}]]`;
    restored = restored.replaceAll(exactToken, tokens[i]);
  }
  return restored;
}

function createBoundedTranslationCache(maxEntries) {
  const store = new Map();

  return {
    get(key) {
      if (!store.has(key)) return undefined;
      const value = store.get(key);
      // Refresh LRU insertion order
      store.delete(key);
      store.set(key, value);
      return value;
    },
    set(key, value) {
      if (store.has(key)) {
        store.delete(key);
      } else if (store.size >= maxEntries) {
        const oldestKey = store.keys().next().value;
        if (oldestKey !== undefined) {
          store.delete(oldestKey);
        }
      }
      store.set(key, value);
    },
    get size() {
      return store.size;
    },
    clear() {
      store.clear();
    },
  };
}

export function createTranslationService(options = {}) {
  const maxCacheEntries = options.cacheMaxEntries ?? env.translation.cacheMaxEntries;
  const cache = createBoundedTranslationCache(maxCacheEntries);

  let sharedGeminiClient = options.geminiClient ?? null;

  function getGeminiClient(apiKey) {
    if (sharedGeminiClient) {
      return sharedGeminiClient;
    }
    sharedGeminiClient = new GoogleGenAI({
      apiKey,
      httpOptions: {
        headers: {
          'User-Agent': 'aistudio-build',
        },
      },
    });
    return sharedGeminiClient;
  }

  async function translateWithGoogleCloud({
    protectedTexts,
    targetLanguage,
    googleKey,
    fetchImpl,
    timeoutMs,
  }) {
    const endpoint = `https://translation.googleapis.com/language/translate/v2?key=${encodeURIComponent(
      googleKey
    )}`;

    let response;
    try {
      response = await fetchImpl(endpoint, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Accept: 'application/json',
        },
        body: JSON.stringify({
          q: protectedTexts,
          source: 'en',
          target: targetLanguage,
          format: 'text',
        }),
        signal: AbortSignal.timeout(timeoutMs),
      });
    } catch (error) {
      if (error instanceof TranslationServiceError) {
        throw error;
      }
      if (error?.name === 'TimeoutError' || error?.name === 'AbortError') {
        throw new TranslationServiceError('Translation request timed out. Falling back to English.', {
          status: 504,
          code: 'TRANSLATION_TIMEOUT',
        });
      }
      throw new TranslationServiceError(
        'Translation service encountered an upstream network error. Falling back to English.',
        { status: 502, code: 'TRANSLATION_PROVIDER_ERROR' }
      );
    }

    if (!response.ok) {
      const status = response.status === 400 ? 400 : 502;
      throw new TranslationServiceError(
        `Google Translation API responded with HTTP ${response.status}. Falling back to English.`,
        {
          status,
          code: response.status === 429 ? 'TRANSLATION_QUOTA_EXCEEDED' : 'TRANSLATION_PROVIDER_ERROR',
        }
      );
    }

    let payload;
    try {
      payload = await response.json();
    } catch (error) {
      if (error?.name === 'TimeoutError' || error?.name === 'AbortError') {
        throw new TranslationServiceError('Translation request timed out. Falling back to English.', {
          status: 504,
          code: 'TRANSLATION_TIMEOUT',
        });
      }
      throw new TranslationServiceError(
        'Unexpected response shape from Google Translation API. Falling back to English.',
        { status: 502, code: 'TRANSLATION_PROVIDER_ERROR' }
      );
    }

    const items = payload?.data?.translations;
    if (!Array.isArray(items) || items.length !== protectedTexts.length) {
      throw new TranslationServiceError(
        'Unexpected response shape from Google Translation API. Falling back to English.',
        { status: 502, code: 'TRANSLATION_PROVIDER_ERROR' }
      );
    }

    return items.map((item, idx) =>
      typeof item?.translatedText === 'string' && item.translatedText.length > 0
        ? item.translatedText
        : protectedTexts[idx]
    );
  }

  async function translateWithGemini({
    protectedTexts,
    targetLanguage,
    targetLanguageName,
    geminiKey,
    model,
    timeoutMs,
  }) {
    const ai = getGeminiClient(geminiKey);
    const CHUNK_SIZE = 35;
    const results = new Array(protectedTexts.length);

    const chunks = [];
    for (let start = 0; start < protectedTexts.length; start += CHUNK_SIZE) {
      chunks.push({
        start,
        items: protectedTexts.slice(start, start + CHUNK_SIZE),
      });
    }

    const systemInstruction =
      'Software localization engine for NETPULSE network diagnostics. Return JSON {"translations":[...]} with exact input array length/order. Preserve [[NP_n]] placeholders, brand/tech identifiers (NETPULSE, HTTP, ICMP, TCP, TLS, DNS, CSV, JSON, API, Mbps, ms, N/A, MONGODB_URI, MongoDB, Express, React, Node.js, Chart.js, /api/* paths), and math formulas accurately.';

    const processChunk = async ({ start, items }) => {
      const catalogEntry = findLanguageMeta(targetLanguage);
      const safeCustomName =
        typeof targetLanguageName === 'string'
          ? targetLanguageName
              .replace(/[^\p{L}\p{N}\s()\-',.]/gu, ' ')
              .replace(/\s+/g, ' ')
              .trim()
              .slice(0, 60)
          : '';
      const resolvedLanguageName =
        catalogEntry && catalogEntry.name !== targetLanguage.toUpperCase()
          ? catalogEntry.name
          : safeCustomName;
      const langDescriptor = resolvedLanguageName
        ? `${resolvedLanguageName} (${targetLanguage})`
        : targetLanguage;

      const interactionPayload = {
        model,
        system_instruction: systemInstruction,
        input: `Translate these ${items.length} English strings into ${langDescriptor}:\n${JSON.stringify(
          items
        )}`,
        store: false,
        response_format: {
          type: 'text',
          mime_type: 'application/json',
          schema: {
            type: 'object',
            properties: {
              translations: {
                type: 'array',
                items: { type: 'string' },
              },
            },
            required: ['translations'],
          },
        },
      };

      if (!String(model).includes('flash-lite')) {
        interactionPayload.generation_config = { thinking_level: 'low' };
      }

      const interactionPromise = Promise.resolve(ai.interactions.create(interactionPayload));
      // Prevent late unhandled rejections if timeout settles the race first
      interactionPromise.catch(() => {});

      let timeoutTimer = null;
      const timeoutPromise = new Promise((_, reject) => {
        timeoutTimer = setTimeout(() => {
          reject(
            new TranslationServiceError('Translation request timed out. Falling back to English.', {
              status: 504,
              code: 'TRANSLATION_TIMEOUT',
            })
          );
        }, timeoutMs);
        if (typeof timeoutTimer.unref === 'function') {
          timeoutTimer.unref();
        }
      });

      let interaction;
      try {
        interaction = await Promise.race([interactionPromise, timeoutPromise]);
      } finally {
        if (timeoutTimer) {
          clearTimeout(timeoutTimer);
          timeoutTimer = null;
        }
      }
      const rawJson = interaction?.output_text?.trim();
      if (!rawJson) {
        throw new TranslationServiceError(
          'Empty response from translation model. Falling back to English.',
          { status: 502, code: 'TRANSLATION_PROVIDER_ERROR' }
        );
      }

      let parsed;
      try {
        parsed = JSON.parse(rawJson);
      } catch {
        throw new TranslationServiceError(
          'Malformed JSON response from translation provider. Falling back to English.',
          { status: 502, code: 'TRANSLATION_PROVIDER_ERROR' }
        );
      }

      const translatedList = parsed?.translations;
      if (!Array.isArray(translatedList) || translatedList.length !== items.length) {
        throw new TranslationServiceError(
          'Mismatched translation batch length. Falling back to English.',
          { status: 502, code: 'TRANSLATION_PROVIDER_ERROR' }
        );
      }

      for (let i = 0; i < items.length; i += 1) {
        results[start + i] =
          typeof translatedList[i] === 'string' && translatedList[i].trim().length > 0
            ? translatedList[i]
            : items[i];
      }
    };

    try {
      // Execute up to 2 chunks concurrently for responsiveness without bursting quota
      for (let i = 0; i < chunks.length; i += 2) {
        const batch = chunks.slice(i, i + 2);
        await Promise.all(batch.map(processChunk));
      }
      return results;
    } catch (error) {
      if (error instanceof TranslationServiceError) {
        throw error;
      }
      throw new TranslationServiceError(
        'Translation service encountered an upstream error. Falling back to English.',
        { status: 502, code: 'TRANSLATION_PROVIDER_ERROR' }
      );
    }
  }

  async function translateTexts({ targetLanguage: rawTarget, targetLanguageName, texts }) {
    const targetLanguage = normalizeLanguageCode(rawTarget);
    if (!LANGUAGE_CODE_PATTERN.test(targetLanguage)) {
      throw new TranslationServiceError('Invalid target language code.', {
        status: 400,
        code: 'INVALID_LANGUAGE_CODE',
      });
    }

    if (!Array.isArray(texts) || texts.length === 0) {
      return {
        targetLanguage,
        rtl: isRtlLanguage(targetLanguage),
        provider: 'identity',
        translations: {},
        stats: { total: 0, cached: 0, translated: 0 },
      };
    }

    // Deduplicate source texts preserving clean English strings
    const uniqueTexts = [];
    const seen = new Set();
    for (const item of texts) {
      if (typeof item !== 'string') continue;
      if (item.length === 0 || item.length > 1500) continue;
      if (!seen.has(item)) {
        seen.add(item);
        uniqueTexts.push(item);
      }
    }

    if (targetLanguage === 'en') {
      const identityMap = {};
      for (const text of uniqueTexts) {
        identityMap[text] = text;
      }
      return {
        targetLanguage: 'en',
        rtl: false,
        provider: 'identity',
        translations: identityMap,
        stats: { total: uniqueTexts.length, cached: uniqueTexts.length, translated: 0 },
      };
    }

    const translations = {};
    const missingItems = [];

    for (const original of uniqueTexts) {
      const cacheKey = `${targetLanguage}::${original}`;
      const hit = cache.get(cacheKey);
      if (hit !== undefined) {
        translations[original] = hit;
      } else {
        missingItems.push(original);
      }
    }

    if (missingItems.length === 0) {
      return {
        targetLanguage,
        rtl: isRtlLanguage(targetLanguage),
        provider: 'cache',
        translations,
        stats: { total: uniqueTexts.length, cached: uniqueTexts.length, translated: 0 },
      };
    }

    const googleKey =
      options.googleTranslateApiKey ?? env.translation.googleTranslateApiKey ?? '';
    const geminiKey = options.geminiApiKey ?? env.translation.geminiApiKey ?? '';
    const fetchImpl = options.fetchImpl ?? globalThis.fetch;
    const timeoutMs = options.requestTimeoutMs ?? env.translation.requestTimeoutMs;
    const model = options.geminiModel ?? env.translation.geminiModel;

    if (!googleKey && !geminiKey) {
      throw new TranslationServiceError(
        'No server-side translation provider key is configured. Showing English.',
        { status: 503, code: 'TRANSLATION_UNAVAILABLE' }
      );
    }

    const protectedEntries = missingItems.map((text) => ({
      original: text,
      ...protectPlaceholders(text),
    }));
    const protectedTexts = protectedEntries.map((entry) => entry.protectedText);

    let translatedProtected;
    let providerUsed;

    if (googleKey) {
      providerUsed = 'google-cloud-translation';
      translatedProtected = await translateWithGoogleCloud({
        protectedTexts,
        targetLanguage,
        googleKey,
        fetchImpl,
        timeoutMs,
      });
    } else {
      providerUsed = 'gemini-server-translation';
      translatedProtected = await translateWithGemini({
        protectedTexts,
        targetLanguage,
        targetLanguageName,
        geminiKey,
        model,
        timeoutMs,
      });
    }

    for (let i = 0; i < protectedEntries.length; i += 1) {
      const entry = protectedEntries[i];
      const restored = restorePlaceholders(translatedProtected[i], entry.tokens);
      translations[entry.original] = restored;
      cache.set(`${targetLanguage}::${entry.original}`, restored);
    }

    return {
      targetLanguage,
      rtl: isRtlLanguage(targetLanguage),
      provider: providerUsed,
      translations,
      stats: {
        total: uniqueTexts.length,
        cached: uniqueTexts.length - missingItems.length,
        translated: missingItems.length,
      },
    };
  }

  return {
    translateTexts,
    getCacheSize() {
      return cache.size;
    },
    clearCache() {
      cache.clear();
    },
  };
}
