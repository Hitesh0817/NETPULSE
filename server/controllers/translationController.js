import { TranslationServiceError } from '../services/translationService.js';

const MAX_BATCH_TEXTS = 140;
const MAX_TEXT_LENGTH = 1500;

export function createTranslationController({ catalogService, translationService }) {
  async function getLanguages(req, res, next) {
    try {
      const catalog = await catalogService.getLanguages();
      res.setHeader('Cache-Control', 'public, max-age=3600');
      res.status(200).json({
        status: 'ok',
        ...catalog,
      });
    } catch (error) {
      next(error);
    }
  }

  async function translateBatch(req, res, next) {
    try {
      if (!req.body || typeof req.body !== 'object' || Array.isArray(req.body)) {
        return res.status(400).json({
          status: 'error',
          code: 'INVALID_REQUEST',
          fallbackLanguage: 'en',
          message: 'Request body must be a JSON object.',
        });
      }

      const { targetLanguage, targetLanguageName, texts } = req.body;

      if (typeof targetLanguage !== 'string' || targetLanguage.trim().length === 0) {
        return res.status(400).json({
          status: 'error',
          code: 'INVALID_REQUEST',
          fallbackLanguage: 'en',
          message: 'targetLanguage is required.',
        });
      }

      if (!Array.isArray(texts) || texts.length === 0) {
        return res.status(400).json({
          status: 'error',
          code: 'INVALID_REQUEST',
          fallbackLanguage: 'en',
          message: 'texts must be a non-empty array of strings.',
        });
      }

      if (texts.length > MAX_BATCH_TEXTS) {
        return res.status(400).json({
          status: 'error',
          code: 'BATCH_TOO_LARGE',
          fallbackLanguage: 'en',
          message: `Maximum ${MAX_BATCH_TEXTS} strings allowed per translation batch.`,
        });
      }

      const invalidEntry = texts.find(
        (item) => typeof item !== 'string' || item.length > MAX_TEXT_LENGTH
      );
      if (invalidEntry !== undefined) {
        return res.status(400).json({
          status: 'error',
          code: 'INVALID_TEXT_ENTRY',
          fallbackLanguage: 'en',
          message: `Each text entry must be a string up to ${MAX_TEXT_LENGTH} characters.`,
        });
      }

      const sanitizedLanguageName =
        typeof targetLanguageName === 'string'
          ? targetLanguageName
              .replace(/[^\p{L}\p{N}\s()\-',.]/gu, ' ')
              .replace(/\s+/g, ' ')
              .trim()
              .slice(0, 60) || undefined
          : undefined;

      const result = await translationService.translateTexts({
        targetLanguage,
        targetLanguageName: sanitizedLanguageName,
        texts,
      });

      res.setHeader('Cache-Control', 'no-store');
      return res.status(200).json({
        status: 'ok',
        ...result,
      });
    } catch (error) {
      if (error instanceof TranslationServiceError) {
        return res.status(error.status).json({
          status: 'error',
          code: error.code,
          fallbackLanguage: 'en',
          message: error.message,
        });
      }
      return next(error);
    }
  }

  return {
    getLanguages,
    translateBatch,
  };
}
