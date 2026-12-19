// @vitest-environment node
import fs from 'node:fs';
import path from 'node:path';
import { describe, it, expect, vi } from 'vitest';
import request from 'supertest';
import { createApp } from '../../server/app.js';
import { createTranslationCatalogService } from '../../server/services/translationCatalog.js';
import { createTranslationService } from '../../server/services/translationService.js';

describe('NETPULSE Backend Translation Proxy & Language Catalog', () => {
  it('GET /api/i18n/languages returns 100+ worldwide languages with native scripts, RTL metadata, and country flags', async () => {
    const app = createApp();
    const response = await request(app).get('/api/i18n/languages');

    expect(response.status).toBe(200);
    expect(response.headers['cache-control']).toContain('max-age');
    expect(response.body.status).toBe('ok');
    expect(response.body.defaultLanguage).toBe('en');
    expect(response.body.count).toBeGreaterThanOrEqual(100);
    expect(Array.isArray(response.body.languages)).toBe(true);

    const flagsDir = path.resolve(process.cwd(), 'node_modules/flag-icons/flags/4x3');
    for (const item of response.body.languages) {
      expect(typeof item.flagCode).toBe('string');
      expect(item.flagCode.length).toBeGreaterThanOrEqual(2);
      expect(typeof item.countryCode).toBe('string');
      expect(item.countryCode.length).toBe(2);
      expect(typeof item.flag).toBe('string');
      expect(item.flag.length).toBeGreaterThan(0);
      expect(fs.existsSync(path.join(flagsDir, `${item.flagCode}.svg`))).toBe(true);
    }

    const byCode = new Map(response.body.languages.map((item) => [item.code, item]));
    expect(byCode.get('en')).toMatchObject({
      code: 'en',
      nativeName: 'English',
      flagCode: 'us',
      countryCode: 'US',
      flag: '🇺🇸',
      rtl: false,
    });
    expect(byCode.get('hi')).toMatchObject({
      code: 'hi',
      nativeName: 'हिन्दी',
      flagCode: 'in',
      countryCode: 'IN',
      flag: '🇮🇳',
      rtl: false,
    });
    expect(byCode.get('or')).toMatchObject({
      code: 'or',
      nativeName: 'ଓଡ଼ିଆ',
      flagCode: 'in',
      countryCode: 'IN',
      flag: '🇮🇳',
      rtl: false,
    });
    expect(byCode.get('ar')).toMatchObject({
      code: 'ar',
      nativeName: 'العربية',
      flagCode: 'sa',
      countryCode: 'SA',
      flag: '🇸🇦',
      rtl: true,
    });
    expect(byCode.get('he')).toMatchObject({
      code: 'he',
      nativeName: 'עברית',
      flagCode: 'il',
      countryCode: 'IL',
      flag: '🇮🇱',
      rtl: true,
    });
    expect(byCode.get('ja')).toMatchObject({
      code: 'ja',
      nativeName: '日本語',
      flagCode: 'jp',
      countryCode: 'JP',
      flag: '🇯🇵',
      rtl: false,
    });
  });

  it('POST /api/i18n/translate validates request inputs cleanly', async () => {
    const app = createApp();

    const missingLang = await request(app).post('/api/i18n/translate').send({ texts: ['Home'] });
    expect(missingLang.status).toBe(400);
    expect(missingLang.body.fallbackLanguage).toBe('en');

    const badLang = await request(app)
      .post('/api/i18n/translate')
      .send({ targetLanguage: 'not valid!!', texts: ['Home'] });
    expect(badLang.status).toBe(400);
    expect(badLang.body.code).toBe('INVALID_LANGUAGE_CODE');

    const emptyTexts = await request(app)
      .post('/api/i18n/translate')
      .send({ targetLanguage: 'hi', texts: [] });
    expect(emptyTexts.status).toBe(400);

    const tooManyTexts = await request(app)
      .post('/api/i18n/translate')
      .send({
        targetLanguage: 'hi',
        texts: Array.from({ length: 141 }, (_, idx) => `Item ${idx}`),
      });
    expect(tooManyTexts.status).toBe(400);
    expect(tooManyTexts.body.code).toBe('BATCH_TOO_LARGE');

    const oversizedEntry = await request(app)
      .post('/api/i18n/translate')
      .send({
        targetLanguage: 'hi',
        texts: ['x'.repeat(1501)],
      });
    expect(oversizedEntry.status).toBe(400);
    expect(oversizedEntry.body.code).toBe('INVALID_TEXT_ENTRY');
  });

  it('returns identity translations immediately for English without hitting upstream providers', async () => {
    const fetchMock = vi.fn();
    const translationService = createTranslationService({
      googleTranslateApiKey: '',
      geminiApiKey: '',
      fetchImpl: fetchMock,
    });
    const catalogService = createTranslationCatalogService({
      googleTranslateApiKey: '',
    });

    const app = createApp({
      translation: { catalogService, translationService },
    });

    const response = await request(app)
      .post('/api/i18n/translate')
      .send({ targetLanguage: 'en', texts: ['Start Speed Test', 'Test History'] });

    expect(response.status).toBe(200);
    expect(response.body.provider).toBe('identity');
    expect(response.body.rtl).toBe(false);
    expect(response.body.translations).toEqual({
      'Start Speed Test': 'Start Speed Test',
      'Test History': 'Test History',
    });
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('translates via Google Cloud Translation v2 proxy, preserves placeholders, and serves repeated hits from cache', async () => {
    const fetchMock = vi.fn(async (url, init) => {
      expect(String(url)).toContain('translation.googleapis.com/language/translate/v2');
      const body = JSON.parse(init.body);
      expect(body.target).toBe('or');
      expect(body.q).toEqual([
        'Start Speed Test',
        'Showing page [[NP_0]] of [[NP_1]]',
      ]);

      return {
        ok: true,
        status: 200,
        json: async () => ({
          data: {
            translations: [
              { translatedText: 'ସ୍ପିଡ୍ ଟେଷ୍ଟ ଆରମ୍ଭ କରନ୍ତୁ' },
              { translatedText: 'ପୃଷ୍ଠା [[NP_0]] / [[NP_1]] ଦେଖାଯାଉଛି' },
            ],
          },
        }),
      };
    });

    const translationService = createTranslationService({
      googleTranslateApiKey: 'test-secret-google-key',
      geminiApiKey: '',
      fetchImpl: fetchMock,
    });

    const first = await translationService.translateTexts({
      targetLanguage: 'or',
      texts: ['Start Speed Test', 'Showing page {page} of {totalPages}'],
    });

    expect(first.provider).toBe('google-cloud-translation');
    expect(first.rtl).toBe(false);
    expect(first.translations).toEqual({
      'Start Speed Test': 'ସ୍ପିଡ୍ ଟେଷ୍ଟ ଆରମ୍ଭ କରନ୍ତୁ',
      'Showing page {page} of {totalPages}': 'ପୃଷ୍ଠା {page} / {totalPages} ଦେଖାଯାଉଛି',
    });
    expect(first.stats).toEqual({ total: 2, cached: 0, translated: 2 });
    expect(JSON.stringify(first)).not.toContain('test-secret-google-key');

    // Second request for the same texts must be served strictly from memory cache
    const second = await translationService.translateTexts({
      targetLanguage: 'or',
      texts: ['Start Speed Test', 'Showing page {page} of {totalPages}'],
    });
    expect(second.provider).toBe('cache');
    expect(second.stats).toEqual({ total: 2, cached: 2, translated: 0 });
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it('translates via server-side Gemini Interactions API with store:false, restores placeholders, and never exposes keys', async () => {
    const createMock = vi.fn(async (payload) => {
      expect(payload.store).toBe(false);
      expect(payload.model).toBe('gemini-3.5-flash-lite');
      expect(payload.response_format.mime_type).toBe('application/json');
      return {
        output_text: JSON.stringify({
          translations: [
            'قياس أداء الشبكة الحقيقي',
            'تم التصدير [[NP_0]] سجل',
          ],
        }),
      };
    });

    const translationService = createTranslationService({
      googleTranslateApiKey: '',
      geminiApiKey: 'secret-gemini-server-key',
      geminiModel: 'gemini-3.5-flash-lite',
      geminiClient: { interactions: { create: createMock } },
    });

    const catalogService = createTranslationCatalogService({
      googleTranslateApiKey: '',
    });

    const app = createApp({
      translation: { catalogService, translationService },
    });

    const response = await request(app)
      .post('/api/i18n/translate')
      .send({
        targetLanguage: 'ar',
        targetLanguageName: 'Arabic',
        texts: ['Measure Real Network Performance', 'Exported {count} records'],
      });

    expect(response.status).toBe(200);
    expect(response.headers['cache-control']).toBe('no-store');
    expect(response.body.provider).toBe('gemini-server-translation');
    expect(response.body.rtl).toBe(true);
    expect(response.body.translations).toEqual({
      'Measure Real Network Performance': 'قياس أداء الشبكة الحقيقي',
      'Exported {count} records': 'تم التصدير {count} سجل',
    });
    expect(JSON.stringify(response.body)).not.toContain('secret-gemini-server-key');
    expect(createMock).toHaveBeenCalledTimes(1);
  });

  it('returns structured fallbackLanguage: en when no provider key is configured or upstream fails', async () => {
    const unconfiguredService = createTranslationService({
      googleTranslateApiKey: '',
      geminiApiKey: '',
    });
    const failingService = createTranslationService({
      googleTranslateApiKey: 'test-key',
      geminiApiKey: '',
      fetchImpl: vi.fn(async () => ({ ok: false, status: 500 })),
    });
    const catalogService = createTranslationCatalogService({ googleTranslateApiKey: '' });

    const appUnconfigured = createApp({
      translation: { catalogService, translationService: unconfiguredService },
    });
    const appFailing = createApp({
      translation: { catalogService, translationService: failingService },
    });

    const res503 = await request(appUnconfigured)
      .post('/api/i18n/translate')
      .send({ targetLanguage: 'hi', texts: ['Test History'] });

    expect(res503.status).toBe(503);
    expect(res503.body.code).toBe('TRANSLATION_UNAVAILABLE');
    expect(res503.body.fallbackLanguage).toBe('en');

    const res502 = await request(appFailing)
      .post('/api/i18n/translate')
      .send({ targetLanguage: 'hi', texts: ['Test History'] });

    expect(res502.status).toBe(502);
    expect(res502.body.code).toBe('TRANSLATION_PROVIDER_ERROR');
    expect(res502.body.fallbackLanguage).toBe('en');
  });
});
