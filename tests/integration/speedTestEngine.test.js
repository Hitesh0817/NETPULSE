// @vitest-environment node
import http from 'http';
import crypto from 'crypto';
import { describe, it, expect, beforeAll, afterAll, beforeEach } from 'vitest';
import {
  SpeedTestEngine,
  SPEED_TEST_STAGES,
  ENGINE_ERROR_CODES,
  calculateMbps,
  runDownloadTest,
  runUploadTest,
  runPingTest,
} from '../../src/engine/index.js';

/**
 * Real HTTP/TCP loopback test server used strictly inside Phase 2 integration tests
 * to verify actual byte transfers, multi-stream concurrency, HTTP RTT, jitter,
 * cancellation, and timeouts over real sockets.
 */
function createRealTransferHarness() {
  const randomChunk = crypto.randomBytes(64 * 1024);
  const stats = {
    pingRequests: 0,
    downloadRequests: 0,
    downloadBytesSent: 0,
    maxConcurrentDownloads: 0,
    activeDownloads: 0,
    uploadRequests: 0,
    uploadBytesReceived: 0,
    maxConcurrentUploads: 0,
    activeUploads: 0,
    reset() {
      this.pingRequests = 0;
      this.downloadRequests = 0;
      this.downloadBytesSent = 0;
      this.maxConcurrentDownloads = 0;
      this.activeDownloads = 0;
      this.uploadRequests = 0;
      this.uploadBytesReceived = 0;
      this.maxConcurrentUploads = 0;
      this.activeUploads = 0;
    },
  };

  // Controlled variable delays for ping probes to produce deterministic measurable jitter
  const pingDelaysMs = [4, 16, 6, 20, 8, 18];

  const server = http.createServer((req, res) => {
    const parsed = new URL(req.url, 'http://127.0.0.1');

    if (req.method === 'GET' && parsed.pathname === '/api/speedtest/ping') {
      const idx = stats.pingRequests;
      stats.pingRequests += 1;
      const delay = pingDelaysMs[idx % pingDelaysMs.length];

      setTimeout(() => {
        res.writeHead(200, {
          'Content-Type': 'application/json',
          'Cache-Control': 'no-store, no-cache, must-revalidate',
        });
        res.end(JSON.stringify({ ok: true, seq: idx + 1 }));
      }, delay);
      return;
    }

    if (req.method === 'GET' && parsed.pathname === '/api/speedtest/download') {
      const requestedBytes = Math.min(
        8 * 1024 * 1024,
        Math.max(1024, Number.parseInt(parsed.searchParams.get('bytes') || '262144', 10))
      );

      stats.downloadRequests += 1;
      stats.activeDownloads += 1;
      stats.maxConcurrentDownloads = Math.max(stats.maxConcurrentDownloads, stats.activeDownloads);

      res.writeHead(200, {
        'Content-Type': 'application/octet-stream',
        'Content-Length': String(requestedBytes),
        'Cache-Control': 'no-store, no-cache, must-revalidate',
      });

      let remaining = requestedBytes;
      let finished = false;

      const finishStream = () => {
        if (finished) return;
        finished = true;
        stats.activeDownloads = Math.max(0, stats.activeDownloads - 1);
      };

      req.on('close', finishStream);
      res.on('finish', finishStream);

      const writeNext = () => {
        if (finished || res.destroyed) return;
        if (remaining <= 0) {
          res.end();
          return;
        }

        const sliceLen = Math.min(remaining, randomChunk.byteLength);
        const slice = sliceLen === randomChunk.byteLength ? randomChunk : randomChunk.subarray(0, sliceLen);
        remaining -= sliceLen;
        stats.downloadBytesSent += sliceLen;

        // Slight pacing (2ms) so parallel streams overlap realistically over loopback
        setTimeout(() => {
          if (finished || res.destroyed) return;
          if (res.write(slice)) {
            writeNext();
          } else {
            res.once('drain', writeNext);
          }
        }, 2);
      };

      writeNext();
      return;
    }

    if (req.method === 'GET' && parsed.pathname === '/api/speedtest/slow-download') {
      res.writeHead(200, {
        'Content-Type': 'application/octet-stream',
        'Cache-Control': 'no-store',
      });
      res.write(randomChunk.subarray(0, 1024));
      // Intentionally hold connection open to test AbortController cancellation and timeouts
      const timer = setTimeout(() => {
        if (!res.destroyed) {
          res.end();
        }
      }, 15_000);
      req.on('close', () => clearTimeout(timer));
      return;
    }

    if (req.method === 'POST' && parsed.pathname === '/api/speedtest/upload') {
      stats.uploadRequests += 1;
      stats.activeUploads += 1;
      stats.maxConcurrentUploads = Math.max(stats.maxConcurrentUploads, stats.activeUploads);

      let received = 0;
      let finished = false;

      const finishUpload = () => {
        if (finished) return;
        finished = true;
        stats.activeUploads = Math.max(0, stats.activeUploads - 1);
      };

      res.on('finish', finishUpload);
      res.on('close', finishUpload);

      req.on('data', (chunk) => {
        // Consume and discard immediately — never persist uploaded test payloads
        received += chunk.byteLength;
      });

      req.on('end', () => {
        stats.uploadBytesReceived += received;
        setTimeout(() => {
          if (!res.destroyed) {
            res.writeHead(200, {
              'Content-Type': 'application/json',
              'Cache-Control': 'no-store',
            });
            res.end(JSON.stringify({ receivedBytes: received }));
          }
        }, 25);
      });
      return;
    }

    res.writeHead(404, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify({ error: 'Not found' }));
  });

  return { server, stats };
}

describe('Speed Testing Engine — Real HTTP Network Integration Tests', () => {
  const { server, stats } = createRealTransferHarness();
  let baseUrl = '';

  beforeAll(async () => {
    await new Promise((resolve) => {
      server.listen(0, '127.0.0.1', () => {
        const address = server.address();
        baseUrl = `http://127.0.0.1:${address.port}/api/speedtest`;
        resolve();
      });
    });
  });

  afterAll(async () => {
    await new Promise((resolve) => server.close(resolve));
  });

  beforeEach(() => {
    stats.reset();
  });

  it('measures real HTTP latency and positive consecutive-sample jitter over live sockets', async () => {
    const observedSamples = [];
    const result = await runPingTest({
      url: `${baseUrl}/ping`,
      samplesCount: 5,
      warmupCount: 1,
      intervalMs: 5,
      onSample: (sample) => observedSamples.push(sample),
    });

    expect(stats.pingRequests).toBe(6);
    expect(result.protocol).toBe('HTTP');
    expect(result.samples).toHaveLength(5);
    expect(observedSamples).toHaveLength(5);
    expect(result.averageMs).toBeGreaterThan(2);
    expect(result.jitterMs).toBeGreaterThan(1);
    expect(result.minMs).toBeLessThanOrEqual(result.averageMs);
    expect(result.maxMs).toBeGreaterThanOrEqual(result.averageMs);
  });

  it('measures multi-stream download throughput accurately from actual received bytes', async () => {
    const result = await runDownloadTest({
      url: `${baseUrl}/download`,
      streams: 3,
      payloadBytes: 256 * 1024, // 256 KB per stream chunk
      maxTotalBytes: 1024 * 1024, // 1 MB total budget
      maxDurationMs: 5000,
      sampleIntervalMs: 50,
    });

    expect(result.totalBytes).toBeGreaterThanOrEqual(1024 * 1024);
    expect(stats.downloadBytesSent).toBeGreaterThanOrEqual(result.totalBytes);
    expect(stats.maxConcurrentDownloads).toBeGreaterThanOrEqual(2);
    expect(result.streamsUsed).toBe(3);

    const expectedMbps = calculateMbps(result.totalBytes, result.elapsedSeconds);
    expect(result.mbps).toBeCloseTo(expectedMbps, 1);
    expect(result.samples.length).toBeGreaterThan(0);
  });

  it('measures multi-stream upload throughput accurately from actual transmitted bytes', async () => {
    const targetBytes = 512 * 1024; // 512 KB total across parallel streams
    const result = await runUploadTest({
      url: `${baseUrl}/upload`,
      streams: 3,
      payloadBytes: 128 * 1024,
      maxTotalBytes: targetBytes,
      maxDurationMs: 5000,
      sampleIntervalMs: 50,
      preferXhr: false,
    });

    expect(result.totalBytes).toBe(targetBytes);
    expect(stats.uploadBytesReceived).toBe(targetBytes);
    expect(stats.maxConcurrentUploads).toBeGreaterThanOrEqual(2);

    const expectedMbps = calculateMbps(result.totalBytes, result.elapsedSeconds);
    expect(result.mbps).toBeCloseTo(expectedMbps, 1);
    expect(result.samples.length).toBeGreaterThan(0);
  });

  it('runs the complete SpeedTestEngine lifecycle end-to-end over real HTTP transfers', async () => {
    const stages = [];
    const liveEvents = [];
    const engine = new SpeedTestEngine({ baseUrl });

    const finalResult = await engine.run({
      server: { id: 'local-primary', name: 'Primary NETPULSE Node', location: 'Loopback Test' },
      ping: { samplesCount: 4, warmupCount: 1, intervalMs: 5 },
      download: { streams: 2, payloadBytes: 128 * 1024, maxTotalBytes: 512 * 1024, maxDurationMs: 4000, sampleIntervalMs: 50 },
      upload: { streams: 2, payloadBytes: 128 * 1024, maxTotalBytes: 512 * 1024, maxDurationMs: 4000, sampleIntervalMs: 50 },
      preferXhr: false,
      onStageChange: (stage) => stages.push(stage),
      onLiveSample: (evt) => liveEvents.push(evt),
    });

    expect(stages).toEqual([
      SPEED_TEST_STAGES.PING,
      SPEED_TEST_STAGES.DOWNLOAD,
      SPEED_TEST_STAGES.UPLOAD,
      SPEED_TEST_STAGES.COMPLETE,
    ]);
    expect(engine.isRunning).toBe(false);
    expect(finalResult.pingMs).toBeGreaterThan(0);
    expect(finalResult.jitterMs).toBeGreaterThan(0);
    expect(finalResult.downloadMbps).toBeGreaterThan(0);
    expect(finalResult.uploadMbps).toBeGreaterThan(0);
    expect(finalResult.packetLossPercent).toBeNull();
    expect(finalResult.packetLossStatus).toBe('unavailable');
    expect(stats.uploadBytesReceived).toBe(512 * 1024);
    expect(liveEvents.length).toBeGreaterThan(0);
  });

  it('cancels an active real HTTP download stream cleanly via AbortController', async () => {
    const controller = new AbortController();

    const promise = runDownloadTest({
      url: `${baseUrl}/slow-download`,
      streams: 2,
      payloadBytes: 128 * 1024,
      maxTotalBytes: 1024 * 1024,
      maxDurationMs: 10_000,
      requestTimeoutMs: 10_000,
      signal: controller.signal,
    });

    setTimeout(() => controller.abort(), 80);

    await expect(promise).rejects.toMatchObject({
      code: ENGINE_ERROR_CODES.TEST_CANCELLED,
    });
  });

  it('reports REQUEST_TIMEOUT when a real HTTP stream stalls past requestTimeoutMs', async () => {
    await expect(
      runDownloadTest({
        url: `${baseUrl}/slow-download`,
        streams: 1,
        payloadBytes: 128 * 1024,
        maxTotalBytes: 1024 * 1024,
        maxDurationMs: 8000,
        requestTimeoutMs: 1000,
      })
    ).rejects.toMatchObject({
      code: ENGINE_ERROR_CODES.REQUEST_TIMEOUT,
    });
  });
});
