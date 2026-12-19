import express from 'express';
import { env } from './config/env.js';
import { getDatabaseStatus } from './config/database.js';
import {
  createHelmetMiddleware,
  createCorsMiddleware,
  createApiRateLimiter,
} from './middleware/security.js';
import { apiNotFoundHandler, errorHandler } from './middleware/errorHandler.js';
import apiRouter from './routes/index.js';
import { createSpeedTestRouter } from './routes/speedtestRoutes.js';
import { createResultsRouter } from './routes/resultsRoutes.js';
import { createTranslationRouter } from './routes/translationRoutes.js';
import { mountProductionFrontend } from './config/staticFrontend.js';

export function createApp(options = {}) {
  const app = express();
  let activeRequests = 0;
  let shuttingDown = false;

  app.set('trust proxy', options.trustProxy ?? env.trustProxy);
  app.disable('x-powered-by');

  app.use((req, res, next) => {
    if (shuttingDown) {
      res.setHeader('Connection', 'close');
      return res.status(503).json({
        status: 'error',
        code: 'SERVER_SHUTTING_DOWN',
        message: 'Server is shutting down. Please retry shortly.',
      });
    }

    activeRequests += 1;
    let decremented = false;
    const releaseRequest = () => {
      if (decremented) return;
      decremented = true;
      activeRequests = Math.max(0, activeRequests - 1);
      res.removeListener('finish', releaseRequest);
      res.removeListener('close', releaseRequest);
    };

    res.once('finish', releaseRequest);
    res.once('close', releaseRequest);
    return next();
  });

  app.use(createHelmetMiddleware());
  app.use('/api', createCorsMiddleware());

  // Mount binary speedtest routes BEFORE express.json() so streaming uploads are
  // consumed directly via req.on('data') and discarded without buffering in memory.
  const speedTestRouter = createSpeedTestRouter(options.speedtest);
  app.use('/api/speedtest', speedTestRouter);

  app.use('/api', createApiRateLimiter(options.rateLimits?.api));

  // Translation route supports batched website UI text payloads up to 256kb
  app.use(
    '/api/i18n',
    express.json({ limit: '256kb' }),
    createTranslationRouter({
      ...options.translation,
      rateLimit: options.rateLimits?.translation,
    })
  );

  app.use('/api', express.json({ limit: '64kb' }));

  app.use('/api/results', createResultsRouter(options.results));
  app.use('/api', apiRouter);
  app.use('/api', apiNotFoundHandler);

  if (options.frontendDistDir) {
    mountProductionFrontend(app, { distDir: options.frontendDistDir });
  }

  app.use(errorHandler);

  app.locals.getSpeedTestStats = speedTestRouter.getActiveStats;
  app.locals.abortActiveTransfers = speedTestRouter.abortAllTransfers;
  app.locals.setShuttingDown = (value = true) => {
    shuttingDown = Boolean(value);
  };
  app.locals.getRuntimeDiagnostics = () => ({
    activeRequests,
    shuttingDown,
    ...speedTestRouter.getDiagnostics(),
    memoryUsage: process.memoryUsage(),
    uptimeSeconds: Math.round(process.uptime()),
    database: getDatabaseStatus(),
  });

  return app;
}
