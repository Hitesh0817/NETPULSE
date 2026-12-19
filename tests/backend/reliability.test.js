// @vitest-environment node
import crypto from 'crypto';
import http from 'http';
import { describe, it, expect, vi, afterEach } from 'vitest';
import request from 'supertest';
import mongoose from 'mongoose';
import { createApp } from '../../server/app.js';
import { createGracefulShutdown } from '../../server/config/shutdown.js';
import {
  connectDatabase,
  disconnectDatabase,
  getDatabaseStatus,
  startReconnectMonitor,
  stopReconnectMonitor,
} from '../../server/config/database.js';
import { env } from '../../server/config/env.js';
import { createTranslationCatalogService } from '../../server/services/translationCatalog.js';
import { createTranslationService } from '../../server/services/translationService.js';

function startEphemeralServer(app) {
  return new Promise((resolve, reject) => {
    const server = app.listen(0, '127.0.0.1', () => {
      const addr = server.address();
      resolve({ server, port: addr.port });
    });
    server.on('error', reject);
  });
}

function closeEphemeralServer(server) {
  return new Promise((resolve) => {
    if (!server) {
      resolve();
      return;
    }
    server.closeAllConnections?.();
    server.close(() => resolve());
  });
}

async function waitForCondition(predicate, timeoutMs = 1500) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    if (predicate()) return true;
    await new Promise((r) => setTimeout(r, 15));
  }
  return predicate();
}

describe('Backend Reliability & Resource Management — Phase 6.2', () => {
  const openServers = [];

  afterEach(async () => {
    while (openServers.length > 0) {
      const srv = openServers.pop();
      await closeEphemeralServer(srv);
    }
    vi.restoreAllMocks();
  });

  it('handles concurrent downloads, uploads, pings, and mixed speed-test traffic with clean counter reset', async () => {
    const app = createApp({
      speedtest: {
        limits: {
          defaultDownloadBytes: 32 * 1024,
          maxDownloadBytes: 512 * 1024,
          maxUploadBytes: 256 * 1024,
          maxStreamDurationMs: 5_000,
          maxConcurrentDownloads: 6,
          maxConcurrentUploads: 6,
        },
        rateLimits: {
          servers: { max: 500 },
          ping: { max: 500 },
          transfer: { max: 500 },
        },
      },
      rateLimits: {
        api: { max: 500 },
      },
    });

    const uploadPayload = crypto.randomBytes(64 * 1024);

    const downloadTasks = Array.from({ length: 5 }, () =>
      request(app)
        .get('/api/speedtest/download?bytes=98304')
        .buffer(true)
        .parse((res, cb) => {
          const chunks = [];
          res.on('data', (chunk) => chunks.push(chunk));
          res.on('end', () => cb(null, Buffer.concat(chunks)));
        })
    );

    const uploadTasks = Array.from({ length: 5 }, () =>
      request(app)
        .post('/api/speedtest/upload')
        .set('Content-Type', 'application/octet-stream')
        .send(uploadPayload)
    );

    const pingTasks = Array.from({ length: 10 }, () => request(app).get('/api/speedtest/ping'));
    const serverManifestTasks = Array.from({ length: 4 }, () =>
      request(app).get('/api/speedtest/servers')
    );

    const [downloads, uploads, pings, manifests] = await Promise.all([
      Promise.all(downloadTasks),
      Promise.all(uploadTasks),
      Promise.all(pingTasks),
      Promise.all(serverManifestTasks),
    ]);

    for (const res of downloads) {
      expect(res.status).toBe(200);
      expect(res.body.byteLength).toBe(98304);
    }

    for (const res of uploads) {
      expect(res.status).toBe(200);
      expect(res.body.receivedBytes).toBe(uploadPayload.byteLength);
      expect(res.body.persisted).toBe(false);
    }

    for (const res of pings) {
      expect(res.status).toBe(200);
      expect(res.body.protocol).toBe('HTTP');
    }

    for (const res of manifests) {
      expect(res.status).toBe(200);
      expect(res.body.servers).toHaveLength(1);
    }

    const diagnostics = app.locals.getRuntimeDiagnostics();
    expect(diagnostics.activeDownloads).toBe(0);
    expect(diagnostics.activeUploads).toBe(0);
    expect(diagnostics.activeRequests).toBe(0);
    expect(diagnostics.totalDownloads).toBe(5);
    expect(diagnostics.totalUploads).toBe(5);
    expect(diagnostics.failedDownloads).toBe(0);
    expect(diagnostics.failedUploads).toBe(0);
    expect(app.locals.getSpeedTestStats()).toEqual({ activeDownloads: 0, activeUploads: 0 });
  });

  it('enforces concurrency ceilings with 503 without leaking or double-decrementing counters', async () => {
    const app = createApp({
      speedtest: {
        limits: {
          defaultDownloadBytes: 64 * 1024,
          maxDownloadBytes: 2 * 1024 * 1024,
          maxUploadBytes: 512 * 1024,
          maxStreamDurationMs: 5_000,
          maxConcurrentDownloads: 1,
          maxConcurrentUploads: 1,
        },
        rateLimits: { transfer: { max: 100 } },
      },
      rateLimits: { api: { max: 100 } },
    });

    const { server, port } = await startEphemeralServer(app);
    openServers.push(server);

    // Hold 1 active upload stream open while sending a second concurrent upload
    let releaseFirstUpload = null;
    const firstUploadDone = new Promise((resolve) => {
      const req1 = http.request(
        {
          hostname: '127.0.0.1',
          port,
          path: '/api/speedtest/upload',
          method: 'POST',
          headers: {
            'Content-Type': 'application/octet-stream',
            'Transfer-Encoding': 'chunked',
          },
        },
        (res) => {
          res.resume();
          res.on('end', () => resolve(res.statusCode));
        }
      );

      req1.write(crypto.randomBytes(8192));
      releaseFirstUpload = () => {
        req1.end(crypto.randomBytes(4096));
      };
    });

    await waitForCondition(() => app.locals.getSpeedTestStats().activeUploads === 1);

    const rejectedConcurrentUpload = await request(app)
      .post('/api/speedtest/upload')
      .set('Content-Type', 'application/octet-stream')
      .send(crypto.randomBytes(4096));

    expect(rejectedConcurrentUpload.status).toBe(503);
    expect(app.locals.getSpeedTestStats().activeUploads).toBe(1);

    releaseFirstUpload();
    const firstStatus = await firstUploadDone;
    expect(firstStatus).toBe(200);

    await waitForCondition(() => app.locals.getSpeedTestStats().activeUploads === 0);
    expect(app.locals.getRuntimeDiagnostics().activeRequests).toBe(0);
    expect(app.locals.getSpeedTestStats()).toEqual({ activeDownloads: 0, activeUploads: 0 });
  });

  it('releases timers and counters immediately when clients disconnect mid-download or mid-upload', async () => {
    const app = createApp({
      speedtest: {
        limits: {
          defaultDownloadBytes: 64 * 1024,
          maxDownloadBytes: 8 * 1024 * 1024,
          maxUploadBytes: 2 * 1024 * 1024,
          maxStreamDurationMs: 10_000,
          maxConcurrentDownloads: 4,
          maxConcurrentUploads: 4,
        },
        rateLimits: { transfer: { max: 100 } },
      },
      rateLimits: { api: { max: 100 } },
    });

    const { server, port } = await startEphemeralServer(app);
    openServers.push(server);

    // 1. Aborted download mid-stream
    await new Promise((resolve) => {
      const dlReq = http.get(
        {
          hostname: '127.0.0.1',
          port,
          path: `/api/speedtest/download?bytes=${4 * 1024 * 1024}`,
        },
        (res) => {
          res.once('data', () => {
            res.destroy();
            dlReq.destroy();
            resolve();
          });
        }
      );
      dlReq.on('error', () => resolve());
    });

    const dlCleared = await waitForCondition(
      () => app.locals.getSpeedTestStats().activeDownloads === 0
    );
    expect(dlCleared).toBe(true);

    // 2. Aborted upload mid-stream
    await new Promise((resolve) => {
      const ulReq = http.request({
        hostname: '127.0.0.1',
        port,
        path: '/api/speedtest/upload',
        method: 'POST',
        headers: {
          'Content-Type': 'application/octet-stream',
          'Transfer-Encoding': 'chunked',
        },
      });
      ulReq.on('error', () => resolve());
      ulReq.write(crypto.randomBytes(16 * 1024), () => {
        setTimeout(() => {
          ulReq.destroy();
          resolve();
        }, 25);
      });
    });

    const ulCleared = await waitForCondition(
      () => app.locals.getSpeedTestStats().activeUploads === 0
    );
    expect(ulCleared).toBe(true);

    await waitForCondition(() => app.locals.getRuntimeDiagnostics().activeRequests === 0);
    const diag = app.locals.getRuntimeDiagnostics();
    expect(diag.activeDownloads).toBe(0);
    expect(diag.activeUploads).toBe(0);
    expect(diag.activeRequests).toBe(0);
  });

  it('enforces upload stream duration timeout without double-decrement or secondary errors', async () => {
    const app = createApp({
      speedtest: {
        limits: {
          defaultDownloadBytes: 16 * 1024,
          maxDownloadBytes: 256 * 1024,
          maxUploadBytes: 1024 * 1024,
          maxStreamDurationMs: 120,
          maxConcurrentDownloads: 4,
          maxConcurrentUploads: 4,
        },
        rateLimits: { transfer: { max: 100 } },
      },
      rateLimits: { api: { max: 100 } },
    });

    const { server, port } = await startEphemeralServer(app);
    openServers.push(server);

    const statusAndBody = await new Promise((resolve, reject) => {
      const req = http.request(
        {
          hostname: '127.0.0.1',
          port,
          path: '/api/speedtest/upload',
          method: 'POST',
          headers: {
            'Content-Type': 'application/octet-stream',
            'Transfer-Encoding': 'chunked',
          },
        },
        (res) => {
          const chunks = [];
          res.on('data', (c) => chunks.push(c));
          res.on('end', () => {
            try {
              resolve({
                status: res.statusCode,
                body: JSON.parse(Buffer.concat(chunks).toString('utf8')),
              });
            } catch (err) {
              reject(err);
            }
          });
        }
      );
      req.on('error', () => {
        // Expected socket close after 408 timeout
      });
      // Send initial chunk and intentionally stall past maxStreamDurationMs (120ms)
      req.write(crypto.randomBytes(4096));
    });

    expect(statusAndBody.status).toBe(408);
    expect(statusAndBody.body.status).toBe('error');
    expect(statusAndBody.body.message).toContain('exceeded maximum allowed duration');

    await waitForCondition(() => app.locals.getRuntimeDiagnostics().activeRequests === 0);
    const diag = app.locals.getRuntimeDiagnostics();
    expect(diag.activeUploads).toBe(0);
    expect(diag.uploadTimeouts).toBe(1);
    expect(diag.failedUploads).toBe(1);
  });

  it('handles hung MongoDB operations (504 timeout), transient driver outages (503), and concurrent connection recovery', async () => {
    const hungModel = {
      find() {
        return {
          sort() {
            return this;
          },
          skip() {
            return this;
          },
          limit() {
            return new Promise(() => {});
          },
        };
      },
      async countDocuments() {
        return new Promise(() => {});
      },
    };

    const transientFailureModel = {
      find() {
        return {
          sort() {
            return this;
          },
          skip() {
            return this;
          },
          async limit() {
            const err = new Error('Topology was destroyed');
            err.name = 'MongoNetworkError';
            throw err;
          },
        };
      },
      async countDocuments() {
        return 0;
      },
    };

    const timeoutApp = createApp({
      results: {
        model: hungModel,
        isDatabaseConnected: () => true,
        operationTimeoutMs: 60,
      },
    });

    const timeoutRes = await request(timeoutApp).get('/api/results');
    expect(timeoutRes.status).toBe(504);
    expect(timeoutRes.body.code).toBe('DATABASE_TIMEOUT');
    expect(timeoutRes.body.persistent).toBe(false);

    const transientApp = createApp({
      results: {
        model: transientFailureModel,
        isDatabaseConnected: () => true,
      },
    });

    const transientRes = await request(transientApp).get('/api/results');
    expect(transientRes.status).toBe(503);
    expect(transientRes.body.code).toBe('DATABASE_UNAVAILABLE');
    expect(transientRes.body.persistent).toBe(false);

    // Concurrent connectDatabase calls share one in-flight connection and recover on retry
    let connectAttempts = 0;
    const origReadyState = Object.getOwnPropertyDescriptor(mongoose.connection, 'readyState');
    let mockedReadyState = 0;
    Object.defineProperty(mongoose.connection, 'readyState', {
      configurable: true,
      get: () => mockedReadyState,
    });

    const connectSpy = vi.spyOn(mongoose, 'connect').mockImplementation(async () => {
      connectAttempts += 1;
      await new Promise((r) => setTimeout(r, 25));
      if (connectAttempts === 1) {
        throw new Error('connect ECONNREFUSED 127.0.0.1:27017');
      }
      mockedReadyState = 1;
      return mongoose;
    });
    vi.spyOn(mongoose, 'disconnect').mockImplementation(async () => {
      mockedReadyState = 0;
    });

    try {
      const [attempt1a, attempt1b] = await Promise.all([connectDatabase(), connectDatabase()]);
      expect(connectSpy).toHaveBeenCalledTimes(1);
      expect(attempt1a.connected).toBe(false);
      expect(attempt1b.connected).toBe(false);
      expect(getDatabaseStatus().state).toBe('disconnected');

      const recovery = await connectDatabase();
      expect(connectSpy).toHaveBeenCalledTimes(2);
      expect(recovery.connected).toBe(true);
      expect(getDatabaseStatus().state).toBe('connected');

      await disconnectDatabase();
      expect(getDatabaseStatus().state).toBe('disconnected');
    } finally {
      if (origReadyState) {
        Object.defineProperty(mongoose.connection, 'readyState', origReadyState);
      }
    }
  });

  it('coalesces concurrent cold language catalog fetches and prevents unhandled rejections on translation timeout', async () => {
    const fetchCatalogSpy = vi.fn(async () => {
      await new Promise((r) => setTimeout(r, 30));
      return {
        ok: true,
        async json() {
          return { data: { languages: [{ language: 'es', name: 'Spanish' }] } };
        },
      };
    });

    const catalogService = createTranslationCatalogService({
      googleTranslateApiKey: 'test-key-coalesce',
      fetchImpl: fetchCatalogSpy,
    });

    const [catA, catB, catC] = await Promise.all([
      catalogService.getLanguages(),
      catalogService.getLanguages(),
      catalogService.getLanguages(),
    ]);

    expect(fetchCatalogSpy).toHaveBeenCalledTimes(1);
    expect(catA.count).toBe(catB.count);
    expect(catB.count).toBe(catC.count);

    // Verify Gemini timeout clears timer and late rejection after timeout causes no unhandled rejection
    let rejectLateGemini = null;
    const translationService = createTranslationService({
      googleTranslateApiKey: '',
      geminiApiKey: 'test-gemini-key',
      requestTimeoutMs: 40,
      geminiClient: {
        interactions: {
          create: () =>
            new Promise((_resolve, reject) => {
              rejectLateGemini = reject;
            }),
        },
      },
    });

    await expect(
      translationService.translateTexts({
        targetLanguage: 'fr',
        targetLanguageName: 'French',
        texts: ['Latency'],
      })
    ).rejects.toMatchObject({
      status: 504,
      code: 'TRANSLATION_TIMEOUT',
    });

    // Trigger late upstream rejection after timeout won Promise.race
    rejectLateGemini?.(new Error('Late upstream socket abort'));
    await new Promise((r) => setTimeout(r, 20));
  });

  it('executes idempotent bounded graceful shutdown, rejects new requests with 503, and closes DB safely', async () => {
    const app = createApp({
      speedtest: {
        limits: {
          defaultDownloadBytes: 16 * 1024,
          maxDownloadBytes: 256 * 1024,
          maxUploadBytes: 256 * 1024,
          maxStreamDurationMs: 5_000,
        },
      },
    });

    const { server } = await startEphemeralServer(app);
    openServers.push(server);

    const disconnectSpy = vi.fn(async () => {});
    const exitSpy = vi.fn();
    const beforeCloseSpy = vi.fn(async () => {});

    const shutdown = createGracefulShutdown({
      httpServer: server,
      disconnectDatabase: disconnectSpy,
      abortActiveTransfers: app.locals.abortActiveTransfers,
      onShuttingDown: app.locals.setShuttingDown,
      onBeforeClose: beforeCloseSpy,
      shutdownTimeoutMs: 500,
      exit: exitSpy,
      logger: { log: () => {}, warn: () => {}, error: () => {} },
    });

    // Invoke shutdown twice concurrently to verify single-execution idempotency
    const p1 = shutdown('SIGTERM');
    const p2 = shutdown('SIGINT');
    expect(p1).toBe(p2);

    // New requests arriving during shutdown are cleanly rejected with 503
    const duringShutdown = await request(app).get('/api/health');
    expect(duringShutdown.status).toBe(503);
    expect(duringShutdown.body.code).toBe('SERVER_SHUTTING_DOWN');

    const exitCode = await p1;
    expect(exitCode).toBe(0);
    expect(beforeCloseSpy).toHaveBeenCalledTimes(1);
    expect(disconnectSpy).toHaveBeenCalledTimes(1);
    expect(exitSpy).toHaveBeenCalledWith(0);
  });

  it('aborts stalled active transfers and closes hung connections cleanly when graceful shutdown deadline expires', async () => {
    const app = createApp({
      speedtest: {
        limits: {
          defaultDownloadBytes: 16 * 1024,
          maxDownloadBytes: 256 * 1024,
          maxUploadBytes: 1024 * 1024,
          maxStreamDurationMs: 10_000,
        },
        rateLimits: { transfer: { max: 100 } },
      },
    });

    const { server, port } = await startEphemeralServer(app);
    openServers.push(server);

    const openUploadReq = http.request({
      hostname: '127.0.0.1',
      port,
      path: '/api/speedtest/upload',
      method: 'POST',
      headers: {
        'Content-Type': 'application/octet-stream',
        'Transfer-Encoding': 'chunked',
      },
    });
    openUploadReq.on('error', () => {
      // Expected socket close when shutdown force-closes active transfers
    });
    openUploadReq.write(crypto.randomBytes(4096));

    await waitForCondition(() => app.locals.getSpeedTestStats().activeUploads === 1);

    const disconnectSpy = vi.fn(async () => {});
    const exitSpy = vi.fn();

    const shutdown = createGracefulShutdown({
      httpServer: server,
      disconnectDatabase: disconnectSpy,
      abortActiveTransfers: app.locals.abortActiveTransfers,
      onShuttingDown: app.locals.setShuttingDown,
      shutdownTimeoutMs: 100,
      exit: exitSpy,
      logger: { log: () => {}, warn: () => {}, error: () => {} },
    });

    const exitCode = await shutdown('SIGTERM');
    expect(exitCode).toBe(0);
    expect(disconnectSpy).toHaveBeenCalledTimes(1);
    expect(exitSpy).toHaveBeenCalledWith(0);

    await waitForCondition(
      () =>
        app.locals.getSpeedTestStats().activeUploads === 0 &&
        app.locals.getRuntimeDiagnostics().activeRequests === 0
    );
    expect(app.locals.getSpeedTestStats()).toEqual({ activeDownloads: 0, activeUploads: 0 });
    expect(app.locals.getRuntimeDiagnostics().activeRequests).toBe(0);
  });

  it('runs MongoDB reconnect monitor silently with 30s-to-5m exponential backoff, skips while Mongoose connects, and stops cleanly', async () => {
    vi.useFakeTimers();
    const origReadyState = Object.getOwnPropertyDescriptor(mongoose.connection, 'readyState');
    const origUri = env.mongodbUri;
    let mockedReadyState = 0;

    Object.defineProperty(mongoose.connection, 'readyState', {
      configurable: true,
      get: () => mockedReadyState,
    });
    env.mongodbUri = 'mongodb://127.0.0.1:27017/netpulse';

    const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const logSpy = vi.spyOn(console, 'log').mockImplementation(() => {});
    let shouldSucceed = false;
    const connectSpy = vi.spyOn(mongoose, 'connect').mockImplementation(async () => {
      if (!shouldSucceed) {
        throw new Error('connect ECONNREFUSED 127.0.0.1:27017');
      }
      mockedReadyState = 1;
      return mongoose;
    });

    try {
      startReconnectMonitor(30_000);
      // Second start call while active must not register duplicate timers
      startReconnectMonitor(30_000);

      // 1st attempt at 30s -> fails -> backoff doubles to 60s
      await vi.advanceTimersByTimeAsync(30_000);
      expect(connectSpy).toHaveBeenCalledTimes(1);
      expect(warnSpy).not.toHaveBeenCalled();

      // At 59s since failure, next probe has NOT run yet (proves 60s backoff)
      await vi.advanceTimersByTimeAsync(59_000);
      expect(connectSpy).toHaveBeenCalledTimes(1);

      // 2nd attempt at 60s -> fails -> backoff doubles to 120s
      await vi.advanceTimersByTimeAsync(1_000);
      expect(connectSpy).toHaveBeenCalledTimes(2);

      // 3rd attempt at 120s -> fails -> backoff doubles to 240s
      await vi.advanceTimersByTimeAsync(120_000);
      expect(connectSpy).toHaveBeenCalledTimes(3);

      // 4th attempt at 240s -> fails -> capped at 300s (5 minutes)
      await vi.advanceTimersByTimeAsync(240_000);
      expect(connectSpy).toHaveBeenCalledTimes(4);

      // 5th attempt at 300s -> succeeds -> resets backoff to 30s
      shouldSucceed = true;
      await vi.advanceTimersByTimeAsync(300_000);
      expect(connectSpy).toHaveBeenCalledTimes(5);
      expect(logSpy).toHaveBeenCalledWith(expect.stringContaining('MongoDB connected'));

      // Simulate Mongoose already connecting natively (readyState === 2): monitor must NOT fight it
      mockedReadyState = 2;
      await vi.advanceTimersByTimeAsync(30_000);
      expect(connectSpy).toHaveBeenCalledTimes(5);

      // Disconnect and confirm backoff reset to 30s
      mockedReadyState = 0;
      shouldSucceed = false;
      await vi.advanceTimersByTimeAsync(30_000);
      expect(connectSpy).toHaveBeenCalledTimes(6);

      // Stop monitor and advance 10 minutes: zero additional connection attempts
      stopReconnectMonitor();
      await vi.advanceTimersByTimeAsync(600_000);
      expect(connectSpy).toHaveBeenCalledTimes(6);
      expect(warnSpy).not.toHaveBeenCalled();
    } finally {
      stopReconnectMonitor();
      vi.useRealTimers();
      env.mongodbUri = origUri;
      if (origReadyState) {
        Object.defineProperty(mongoose.connection, 'readyState', origReadyState);
      }
    }
  });
});
