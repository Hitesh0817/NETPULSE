import { Router } from 'express';
import { createTranslationCatalogService } from '../services/translationCatalog.js';
import { createTranslationService } from '../services/translationService.js';
import { createTranslationController } from '../controllers/translationController.js';
import { createTranslationRateLimiter } from '../middleware/security.js';

export function createTranslationRouter(options = {}) {
  const router = Router();
  const catalogService = options.catalogService || createTranslationCatalogService(options);
  const translationService = options.translationService || createTranslationService(options);
  const controller = createTranslationController({ catalogService, translationService });

  router.use(createTranslationRateLimiter(options.rateLimit));

  router.get('/languages', controller.getLanguages);
  router.post('/translate', controller.translateBatch);

  return router;
}
