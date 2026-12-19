import { Router } from 'express';
import { createResultsController } from '../controllers/resultsController.js';
import { createApiRateLimiter } from '../middleware/security.js';

export function createResultsRouter(options = {}) {
  const router = Router();
  const controller = createResultsController(options);

  const readLimiter = createApiRateLimiter(options.rateLimits?.read ?? { max: 120 });
  const writeLimiter = createApiRateLimiter(options.rateLimits?.write ?? { max: 60 });

  router.post('/', writeLimiter, controller.createResult);
  router.get('/', readLimiter, controller.listResults);
  router.get('/:id', readLimiter, controller.getResultById);
  router.delete('/:id', writeLimiter, controller.deleteResultById);
  router.delete('/', writeLimiter, controller.clearAllResults);

  return router;
}
