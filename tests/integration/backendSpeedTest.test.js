// @vitest-environment node
import http from 'http';
import crypto from 'crypto';
import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { createApp } from '../../server/app.js';
import {
  SpeedTestEngine,
  SPEED_TEST_STAGES,
  ENGINE_ERROR_CODES,
  fetchConfiguredServers,
  selectTestServer,
  calculateMbps,
} from '../../src/engine/index.js';

describe('Phase 4 Live Express Backend + Engine End-to-End Integration', () => {
  const app = createApp({
    speedtest: {
      limits: {
        defaultDownloadBytes: 256 * 1024,
        maxDownloadBytes: 4 * 1024 * 1024,
        maxUploadBytes: 512 * 1024,
        maxStreamDurationMs: 10_000,
      },
      rateLimits: {
        servers: { max: 200 },
        ping: { max: 300 },
        transfer: { max: 200 },
      },
    },
  });

  let httpServer;
  let origin = '';
  let baseUrl = '';

  beforeAll(async () => {
    httpServer = http.createServer(app);
    await new Promise((resolve) => {
      httpServer.listen(0, '127.0.0.1', () => {
        const address = httpServer.address();
        origin = `http://127.0.0.1:${address.port}`;
        baseUrl = `${origin}/api/speedtest`;
        resolve();
      });
    });
  });

  afterAll(async () => {
    await new Promise((resolve) => httpServer.close(resolve));
  });

  it('discovers configured servers, performs auto & manual server selection, and runs a full speed test against the real Express backend with server-confirmed upload bytes', async () => {
    const manifest = await fetchConfiguredServers({ url: `${baseUrl}/servers` });
    expect(manifest.mode).toBe('single-server');
    expect(manifest.servers).toHaveLength(1);

    // Automatic selection probes the live /api/speedtest/ping endpoint
    const autoSelection = await selectTestServer({
      servers: manifest.servers,
      mode: 'auto',
      baseUrl,
      probeOptions: { samplesCount: 3, warmupCount: 1, intervalMs: 5 },
    });
    expect(autoSelection.mode).toBe('auto');
    expect(autoSelection.selectedServer.id).toBe(manifest.defaultServerId);
    expect(autoSelection.selectedServer.measuredLatencyMs).toBeGreaterThanOrEqual(0);

    // Manual selection validates exact server ID and rejects unknown IDs
    const manualSelection = await selectTestServer({
      servers: manifest.servers,
      mode: 'manual',
      manualServerId: manifest.defaultServerId,
      baseUrl,
      probeLatency: false,
    });
    expect(manualSelection.selectedServer.id).toBe(manifest.defaultServerId);

    await expect(
      selectTestServer({
        servers: manifest.servers,
        mode: 'manual',
        manualServerId: 'invalid-server-id',
        baseUrl,
      })
    ).rejects.toMatchObject({ code: ENGINE_ERROR_CODES.INVALID_CONFIGURATION });

    // Execute full SpeedTestEngine run against the selected server on the live Express backend
    const stages = [];
    const engine = new SpeedTestEngine({ baseUrl });
    const result = await engine.run({
      server: autoSelection.selectedServer,
      ping: { samplesCount: 4, warmupCount: 1, intervalMs: 5 },
      download: {
        streams: 3,
        payloadBytes: 256 * 1024,
        maxTotalBytes: 1024 * 1024,
        maxDurationMs: 4000,
        sampleIntervalMs: 50,
      },
      upload: {
        streams: 3,
        payloadBytes: 128 * 1024,
        maxTotalBytes: 512 * 1024,
        maxDurationMs: 4000,
        sampleIntervalMs: 50,
      },
      preferXhr: false,
      onStageChange: (stage) => stages.push(stage),
    });

    expect(stages).toEqual([
      SPEED_TEST_STAGES.PING,
      SPEED_TEST_STAGES.DOWNLOAD,
      SPEED_TEST_STAGES.UPLOAD,
      SPEED_TEST_STAGES.COMPLETE,
    ]);

    expect(result.server.id).toBe(manifest.defaultServerId);
    expect(result.pingMs).toBeGreaterThanOrEqual(0);
    expect(result.jitterMs).toBeGreaterThanOrEqual(0);
    expect(result.downloadMbps).toBeGreaterThan(0);
    expect(result.uploadMbps).toBeGreaterThan(0);
    expect(result.packetLossPercent).toBeNull();
    expect(result.packetLossStatus).toBe('unavailable');

    // Confirm upload throughput was calculated strictly from server-confirmed receivedBytes
    expect(result.details.upload.byteSource).toBe('server-confirmed');
    expect(result.details.upload.totalBytes).toBe(512 * 1024);
    expect(result.details.upload.serverConfirmedBytes).toBe(512 * 1024);
    expect(result.details.upload.mbps).toBeCloseTo(
      calculateMbps(result.details.upload.totalBytes, result.details.upload.elapsedSeconds),
      1
    );

    // Ensure backend released all active download/upload stream counters cleanly
    expect(app.locals.getSpeedTestStats()).toEqual({ activeDownloads: 0, activeUploads: 0 });
  });

  it('selects the lowest-latency server automatically when multiple servers are configured', async () => {
    // Verify selection logic honestly compares real HTTP latency across candidate endpoints
    const multiCandidates = [
      {
        id: 'node-a',
        name: 'Node A',
        location: 'Test Host A',
        available: true,
        endpoints: {
          ping: `${baseUrl}/ping?serverId=local-primary`,
          download: `${baseUrl}/download?serverId=local-primary`,
          upload: `${baseUrl}/upload?serverId=local-primary`,
        },
      },
      {
        id: 'node-b-unreachable',
        name: 'Node B',
        location: 'Test Host B',
        available: true,
        endpoints: {
          ping: `${baseUrl}/ping?serverId=missing-node`,
          download: `${baseUrl}/download?serverId=missing-node`,
          upload: `${baseUrl}/upload?serverId=missing-node`,
        },
      },
    ];

    const selected = await selectTestServer({
      servers: multiCandidates,
      mode: 'auto',
      baseUrl,
      probeOptions: { samplesCount: 2, warmupCount: 0, intervalMs: 0 },
    });

    expect(selected.selectedServer.id).toBe('node-a');
    expect(selected.candidates).toHaveLength(2);
    expect(selected.candidates.find((c) => c.server.id === 'node-b-unreachable')?.reachable).toBe(false);
  });

  it('handles concurrent binary downloads and uploads cleanly over live sockets', async () => {
    const downloadSize = 256 * 1024;
    const downloadPromises = Array.from({ length: 4 }, (_, i) =>
      fetch(`${baseUrl}/download?bytes=${downloadSize}&_s=${i}`).then(async (res) => {
        expect(res.status).toBe(200);
        const buf = await res.arrayBuffer();
        return buf.byteLength;
      })
    );

    const downloadCounts = await Promise.all(downloadPromises);
    expect(downloadCounts).toEqual([downloadSize, downloadSize, downloadSize, downloadSize]);

    const uploadPayload = crypto.randomBytes(128 * 1024);
    const uploadPromises = Array.from({ length: 4 }, (_, i) =>
      fetch(`${baseUrl}/upload?_s=${i}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/octet-stream' },
        body: uploadPayload,
      }).then(async (res) => {
        expect(res.status).toBe(200);
        return res.json();
      })
    );

    const uploadResults = await Promise.all(uploadPromises);
    for (const ack of uploadResults) {
      expect(ack.receivedBytes).toBe(uploadPayload.byteLength);
      expect(ack.persisted).toBe(false);
    }

    expect(app.locals.getSpeedTestStats()).toEqual({ activeDownloads: 0, activeUploads: 0 });
  });

  it('rejects chunked oversized uploads without Content-Length with 413 and cleans up aborted streams', async () => {
    // 1. Chunked upload exceeding maxUploadBytes (512 KB) without Content-Length header
    const chunkedStatus = await new Promise((resolve, reject) => {
      const req = http.request(
        `${baseUrl}/upload`,
        {
          method: 'POST',
          headers: {
            'Content-Type': 'application/octet-stream',
            'Transfer-Encoding': 'chunked',
          },
        },
        (res) => {
          let body = '';
          res.on('data', (d) => {
            body += d.toString();
          });
          res.on('end', () => resolve({ status: res.statusCode, body: JSON.parse(body) }));
        }
      );

      req.on('error', (err) => {
        // EPIPE/ECONNRESET can happen if server closes connection immediately after sending 413
        if (err.code !== 'EPIPE' && err.code !== 'ECONNRESET') {
          reject(err);
        }
      });

      const chunk = crypto.randomBytes(200 * 1024);
      req.write(chunk);
      req.write(chunk);
      req.write(chunk); // 600 KB total > 512 KB cap
      req.end();
    });

    expect(chunkedStatus.status).toBe(413);
    expect(chunkedStatus.body.status).toBe('error');

    // 2. Aborted download stream mid-transfer cleans up active download count
    await new Promise((resolve) => {
      const req = http.get(`${baseUrl}/download?bytes=${2 * 1024 * 1024}`, (res) => {
        res.once('data', () => {
          req.destroy();
          setTimeout(resolve, 40);
        });
      });
      req.on('error', () => {
        // Expected on client-initiated destroy()
      });
    });

    // 3. Aborted upload stream mid-transfer cleans up active upload count
    await new Promise((resolve) => {
      const req = http.request(`${baseUrl}/upload`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/octet-stream',
          'Content-Length': String(256 * 1024),
        },
      });
      req.on('error', () => {
        // Expected on client-initiated destroy()
      });
      req.write(crypto.randomBytes(32 * 1024));
      setTimeout(() => {
        req.destroy();
        setTimeout(resolve, 40);
      }, 15);
    });

    expect(app.locals.getSpeedTestStats()).toEqual({ activeDownloads: 0, activeUploads: 0 });
  });

  it('cancels cleanly during ping, download, and upload stages against live sockets and recovers on retest after failure', async () => {
    const engine = new SpeedTestEngine({ baseUrl });

    // 1. Cancel during ping
    const pingCancelRun = engine.run({
      ping: { samplesCount: 15, warmupCount: 2, intervalMs: 40 },
      preferXhr: false,
      onStageChange: (stage) => {
        if (stage === SPEED_TEST_STAGES.PING) {
          setTimeout(() => engine.cancel(), 20);
        }
      },
    });
    await expect(pingCancelRun).rejects.toMatchObject({ code: ENGINE_ERROR_CODES.TEST_CANCELLED });
    expect(engine.isRunning).toBe(false);

    // 2. Cancel during download
    const downloadCancelRun = engine.run({
      ping: { samplesCount: 2, warmupCount: 0, intervalMs: 0 },
      download: { streams: 2, payloadBytes: 2 * 1024 * 1024, maxTotalBytes: 8 * 1024 * 1024, maxDurationMs: 5000 },
      upload: { streams: 1, payloadBytes: 64 * 1024, maxTotalBytes: 64 * 1024 },
      preferXhr: false,
      onStageChange: (stage) => {
        if (stage === SPEED_TEST_STAGES.DOWNLOAD) {
          setTimeout(() => engine.cancel(), 10);
        }
      },
    });
    await expect(downloadCancelRun).rejects.toMatchObject({ code: ENGINE_ERROR_CODES.TEST_CANCELLED });
    expect(engine.isRunning).toBe(false);

    // 3. Cancel during upload
    const uploadCancelRun = engine.run({
      ping: { samplesCount: 2, warmupCount: 0, intervalMs: 0 },
      download: { streams: 1, payloadBytes: 64 * 1024, maxTotalBytes: 64 * 1024, maxDurationMs: 3000 },
      upload: { streams: 2, payloadBytes: 256 * 1024, maxTotalBytes: 4 * 1024 * 1024, maxDurationMs: 5000 },
      preferXhr: false,
      onStageChange: (stage) => {
        if (stage === SPEED_TEST_STAGES.UPLOAD) {
          setTimeout(() => engine.cancel(), 10);
        }
      },
    });
    await expect(uploadCancelRun).rejects.toMatchObject({ code: ENGINE_ERROR_CODES.TEST_CANCELLED });
    expect(engine.isRunning).toBe(false);

    // 4. Failure on invalid server ID does not lock engine, and subsequent retest succeeds cleanly
    await expect(
      engine.run({
        ping: { url: `${baseUrl}/ping?serverId=missing-node`, samplesCount: 2, warmupCount: 0, intervalMs: 0 },
        preferXhr: false,
      })
    ).rejects.toMatchObject({ code: ENGINE_ERROR_CODES.SERVER_ERROR });
    expect(engine.isRunning).toBe(false);

    const recoveredResult = await engine.run({
      ping: { samplesCount: 3, warmupCount: 1, intervalMs: 0 },
      download: { streams: 2, payloadBytes: 128 * 1024, maxTotalBytes: 256 * 1024, maxDurationMs: 3000 },
      upload: { streams: 2, payloadBytes: 64 * 1024, maxTotalBytes: 128 * 1024, maxDurationMs: 3000 },
      preferXhr: false,
    });
    expect(recoveredResult.downloadMbps).toBeGreaterThan(0);
    expect(recoveredResult.uploadMbps).toBeGreaterThan(0);

    // Wait a tick for closed socket listeners to settle and verify zero active transfers remain
    await new Promise((r) => setTimeout(r, 40));
    expect(app.locals.getSpeedTestStats()).toEqual({ activeDownloads: 0, activeUploads: 0 });
  });
});
