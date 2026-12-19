import path from 'path';
import { fileURLToPath } from 'url';
import { createApp } from './server/app.js';
import { env, redactSensitiveText, validateEnvironment } from './server/config/env.js';
import {
  connectDatabase,
  disconnectDatabase,
  startReconnectMonitor,
  stopReconnectMonitor,
} from './server/config/database.js';
import { createGracefulShutdown } from './server/config/shutdown.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

async function startServer() {
  const validation = validateEnvironment(process.env);
  for (const warning of validation.warnings) {
    console.warn(`[NETPULSE] WARNING: ${warning}`);
  }
  if (!validation.valid) {
    throw new Error(`Invalid environment configuration:\n- ${validation.errors.join('\n- ')}`);
  }

  const distDir = path.resolve(__dirname, 'dist');
  const app = createApp({
    frontendDistDir: env.isProduction ? distDir : null,
  });
  let viteServer = null;

  if (!env.isProduction) {
    const { createServer: createViteServer } = await import('vite');
    viteServer = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(viteServer.middlewares);
  }

  await connectDatabase();
  startReconnectMonitor();

  const httpServer = app.listen(env.port, '0.0.0.0', () => {
    console.log(`[NETPULSE] Server running on http://0.0.0.0:${env.port} (${env.nodeEnv})`);
  });

  // Protect against slowloris / half-open hung connections while preserving long speed-test/translation windows
  const maxWorkloadMs = Math.max(env.speedtest.maxStreamDurationMs, env.translation.requestTimeoutMs);
  httpServer.headersTimeout = 20_000;
  httpServer.keepAliveTimeout = 5_000;
  httpServer.requestTimeout = maxWorkloadMs + 15_000;

  const gracefulShutdown = createGracefulShutdown({
    httpServer,
    disconnectDatabase,
    abortActiveTransfers: app.locals.abortActiveTransfers,
    onShuttingDown: (shuttingDown) => {
      stopReconnectMonitor();
      app.locals.setShuttingDown?.(shuttingDown);
    },
    onBeforeClose: async () => {
      if (viteServer && typeof viteServer.close === 'function') {
        await viteServer.close();
      }
    },
  });

  process.once('SIGINT', () => gracefulShutdown('SIGINT'));
  process.once('SIGTERM', () => gracefulShutdown('SIGTERM'));
}

startServer().catch((error) => {
  console.error('[NETPULSE] Failed to start server:', redactSensitiveText(error?.message || String(error)));
  process.exit(1);
});
