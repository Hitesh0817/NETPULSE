import { Router } from 'express';
import { createSpeedTestController } from '../controllers/speedtestController.js';
import {
  createApiRateLimiter,
  createSpeedTestPingRateLimiter,
  createSpeedTestTransferRateLimiter,
} from '../middleware/security.js';

export function createSpeedTestRouter(options = {}) {
  const router = Router();
  const controller = createSpeedTestController(options.limits);

  const serversLimiter = createApiRateLimiter(options.rateLimits?.servers);
  const pingLimiter = createSpeedTestPingRateLimiter(options.rateLimits?.ping);
  const transferLimiter = createSpeedTestTransferRateLimiter(options.rateLimits?.transfer);

  router.get('/servers', serversLimiter, controller.getServers);
  router.get('/ping', pingLimiter, controller.ping);
  router.get('/download', transferLimiter, controller.downloadPayload);
  router.post('/upload', transferLimiter, controller.uploadPayload);

  router.getActiveStats = controller.getActiveStats;
  router.getDiagnostics = controller.getDiagnostics;
  router.abortAllTransfers = controller.abortAllTransfers;

  return router;
}
