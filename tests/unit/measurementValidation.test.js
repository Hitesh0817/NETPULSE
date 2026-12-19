import { describe, it, expect, vi, afterEach } from 'vitest';
import {
  SpeedTestEngine,
  SPEED_TEST_STAGES,
  ENGINE_ERROR_CODES,
  DEFAULT_ENGINE_CONFIG,
  calculateMbps,
  calculateAverageLatency,
  calculateJitter,
  summarizeSeries,
  runPingTest,
  runDownloadTest,
  runUploadTest,
  selectTestServer,
} from '../../src/engine/index.js';

function createDelayedChunkResponse(chunks, chunkDelayMs = 20, status = 200) {
  let index = 0;
  return {
    ok: status >= 200 && status < 300,
    status,
    body: {
      getReader() {
        return {
          async read() {
            if (index >= chunks.length) {
              return { done: true, value: undefined };
            }
            const value = chunks[index];
            index += 1;
            if (chunkDelayMs > 0) {
              await new Promise((r) => setTimeout(r, chunkDelayMs));
            }
            return { done: false, value };
          },
          releaseLock() {},
        };
      },
    },
  };
}

describe('Phase 6.3 — Speed-Test Accuracy, Math & Network Edge-Case Validation', () => {
  afterEach(() => {
    vi.restoreAllMocks();
    Object.defineProperty(navigator, 'onLine', {
      configurable: true,
      value: true,
    });
  });

  it('validates Mbps conversion boundaries, SI decimal scaling, and non-finite guards', () => {
    // 1 Mbps = 1,000,000 bits/sec = 125,000 bytes/sec
    expect(calculateMbps(125_000, 1)).toBeCloseTo(1, 8);
    expect(calculateMbps(12_500_000, 0.5)).toBeCloseTo(200, 8);
    expect(calculateMbps(1_048_576, 0.25)).toBeCloseTo((1_048_576 * 8) / (0.25 * 1_000_000), 8);

    expect(calculateMbps(Number.POSITIVE_INFINITY, 1)).toBe(0);
    expect(calculateMbps(1000, Number.POSITIVE_INFINITY)).toBe(0);
    expect(calculateMbps(Number.NaN, 1)).toBe(0);
    expect(calculateMbps(1000, -0.5)).toBe(0);
    expect(calculateMbps('1000', 1)).toBe(0);
  });

  it('handles ping, jitter, and series statistics safely across empty, invalid, and high-latency samples', () => {
    expect(calculateAverageLatency([1200.5, 1400.5, -10, Number.NaN, 'x', null])).toBeCloseTo(1300.5, 6);
    expect(calculateAverageLatency([Number.NaN, -5])).toBe(0);

    // Consecutive absolute deltas: |1800-1200|=600, |1500-1800|=300 -> avg = 450 ms
    expect(calculateJitter([1200, 1800, 1500, Number.POSITIVE_INFINITY])).toBeCloseTo(450, 6);
    expect(calculateJitter([0, 0, 0])).toBe(0);
    expect(calculateJitter([42])).toBe(0);
    expect(calculateJitter(null)).toBe(0);

    expect(summarizeSeries([10, 50, -3, Number.NaN, 30])).toEqual({
      min: 10,
      max: 50,
      average: 30,
      count: 3,
    });
  });

  it('excludes failed HTTP ping probes from latency/jitter math and preserves unit consistency on high latency', async () => {
    let call = 0;
    const unstablePingFetch = vi.fn(async () => {
      call += 1;
      // 1st probe = warmup (succeeds), 2nd probe fails with 503, 3rd & 4th succeed with controlled delay
      if (call === 2) {
        return {
          ok: false,
          status: 503,
          text: async () => 'Busy',
        };
      }
      const delay = call === 3 ? 35 : 55;
      await new Promise((r) => setTimeout(r, delay));
      return {
        ok: true,
        status: 200,
        text: async () => JSON.stringify({ status: 'ok' }),
      };
    });

    const result = await runPingTest({
      url: 'http://example.test/ping',
      samplesCount: 3,
      warmupCount: 1,
      intervalMs: 0,
      fetchImpl: unstablePingFetch,
    });

    // 1 warmup + 3 attempted measured probes (1 failed, 2 succeeded)
    expect(result.attemptedCount).toBe(3);
    expect(result.failedCount).toBe(1);
    expect(result.samples).toHaveLength(2);
    expect(result.samples[0].rttMs).toBeGreaterThanOrEqual(25);
    expect(result.samples[1].rttMs).toBeGreaterThanOrEqual(45);
    expect(result.averageMs).toBeCloseTo(
      calculateAverageLatency(result.samples.map((s) => s.rttMs)),
      2
    );
    expect(result.jitterMs).toBeCloseTo(
      calculateJitter(result.samples.map((s) => s.rttMs)),
      2
    );
  });

  it('rejects empty 200 download responses and incomplete failed downloads without fabricating throughput', async () => {
    const emptyFetch = vi.fn(async () => createDelayedChunkResponse([], 0, 200));
    await expect(
      runDownloadTest({
        url: 'http://example.test/download',
        streams: 2,
        payloadBytes: 65_536,
        maxTotalBytes: 131_072,
        maxDurationMs: 1000,
        fetchImpl: emptyFetch,
      })
    ).rejects.toMatchObject({ code: ENGINE_ERROR_CODES.INSUFFICIENT_DATA });

    // Interrupted partial download where all streams read one small chunk and then error mid-stream
    const partialErrorFetch = vi.fn(async () => ({
      ok: true,
      status: 200,
      body: {
        getReader() {
          let readCount = 0;
          return {
            async read() {
              readCount += 1;
              if (readCount === 1) {
                return { done: false, value: new Uint8Array(1024) };
              }
              throw new Error('ECONNRESET mid-stream');
            },
            releaseLock() {},
          };
        },
      },
    }));

    await expect(
      runDownloadTest({
        url: 'http://example.test/download',
        streams: 2,
        payloadBytes: 65_536,
        maxTotalBytes: 131_072,
        maxDurationMs: 1000,
        fetchImpl: partialErrorFetch,
      })
    ).rejects.toMatchObject({ code: ENGINE_ERROR_CODES.NETWORK_ERROR });
  });

  it('aggregates single-stream and multi-stream downloads accurately without double-counting or sub-25ms peak spikes', async () => {
    const createChunkedFetch = (chunkSize = 65_536, chunksPerReq = 2, delayMs = 35) => {
      const tracker = { deliveredBytes: 0 };
      const fetchFn = vi.fn(async () => {
        let index = 0;
        const chunks = Array.from({ length: chunksPerReq }, () => new Uint8Array(chunkSize));
        return {
          ok: true,
          status: 200,
          body: {
            getReader() {
              return {
                async read() {
                  if (index >= chunks.length) {
                    return { done: true, value: undefined };
                  }
                  const value = chunks[index];
                  index += 1;
                  if (delayMs > 0) {
                    await new Promise((r) => setTimeout(r, delayMs));
                  }
                  tracker.deliveredBytes += value.byteLength;
                  return { done: false, value };
                },
                releaseLock() {},
              };
            },
          },
        };
      });
      return { fetchFn, tracker };
    };

    const singleMock = createChunkedFetch(65_536, 2, 30);
    const single = await runDownloadTest({
      url: 'http://example.test/download',
      streams: 1,
      payloadBytes: 131_072,
      maxTotalBytes: 262_144,
      maxDurationMs: 3000,
      sampleIntervalMs: 50,
      fetchImpl: singleMock.fetchFn,
    });

    expect(single.streamsUsed).toBe(1);
    expect(single.totalBytes).toBe(singleMock.tracker.deliveredBytes);
    expect(single.totalBytes).toBe(262_144);
    expect(single.mbps).toBeCloseTo(calculateMbps(single.totalBytes, single.elapsedSeconds), 1);

    const multiMock = createChunkedFetch(65_536, 2, 30);
    const multi = await runDownloadTest({
      url: 'http://example.test/download',
      streams: 3,
      payloadBytes: 131_072,
      maxTotalBytes: 393_216,
      maxDurationMs: 3000,
      sampleIntervalMs: 50,
      fetchImpl: multiMock.fetchFn,
    });

    expect(multi.streamsUsed).toBe(3);
    expect(multi.totalBytes).toBe(multiMock.tracker.deliveredBytes);
    expect(multi.totalBytes).toBeGreaterThanOrEqual(393_216);
    expect(multi.failedRequests).toBe(0);
    expect(multi.mbps).toBeCloseTo(calculateMbps(multi.totalBytes, multi.elapsedSeconds), 1);
    // Ensure tail completion never creates an absurd 1ms spike (> 5x sustained Mbps)
    expect(multi.peakMbps).toBeLessThan(multi.mbps * 5);
  });

  it('prefers server-confirmed receivedBytes, handles mixed sources, and rejects zero-byte or 413 uploads', async () => {
    // 1. Mixed confirmation: stream 1 returns server JSON with smaller confirmed bytes, stream 2 returns plain text
    let reqIdx = 0;
    const mixedUploadFetch = vi.fn(async () => {
      const currentIdx = ++reqIdx;
      await new Promise((r) => setTimeout(r, 35));
      if (currentIdx === 1) {
        return {
          ok: true,
          status: 200,
          text: async () => JSON.stringify({ receivedBytes: 30_000 }),
        };
      }
      return {
        ok: true,
        status: 200,
        text: async () => 'OK',
      };
    });

    const mixedResult = await runUploadTest({
      url: 'http://example.test/upload',
      streams: 2,
      payloadBytes: 32_768,
      maxTotalBytes: 65_536,
      maxDurationMs: 3000,
      sampleIntervalMs: 50,
      preferXhr: false,
      fetchImpl: mixedUploadFetch,
    });

    expect(mixedResult.byteSource).toBe('mixed');
    expect(mixedResult.serverConfirmedBytes).toBe(30_000);
    expect(mixedResult.totalBytes).toBe(30_000 + 32_768);
    expect(mixedResult.mbps).toBeCloseTo(
      calculateMbps(mixedResult.totalBytes, mixedResult.elapsedSeconds),
      1
    );
    expect(mixedResult.peakMbps).toBeLessThan(mixedResult.mbps * 5);

    // 2. Zero confirmed bytes (e.g., proxy stripped payload) must fail with INSUFFICIENT_DATA
    const zeroUploadFetch = vi.fn(async () => ({
      ok: true,
      status: 200,
      text: async () => JSON.stringify({ receivedBytes: 0 }),
    }));
    await expect(
      runUploadTest({
        url: 'http://example.test/upload',
        streams: 1,
        payloadBytes: 32_768,
        maxTotalBytes: 32_768,
        maxDurationMs: 2000,
        preferXhr: false,
        fetchImpl: zeroUploadFetch,
      })
    ).rejects.toMatchObject({ code: ENGINE_ERROR_CODES.INSUFFICIENT_DATA });

    // 3. HTTP 413 Payload Too Large must reject with SERVER_ERROR
    const oversizedRejectFetch = vi.fn(async () => ({
      ok: false,
      status: 413,
      text: async () => JSON.stringify({ status: 'error' }),
    }));
    await expect(
      runUploadTest({
        url: 'http://example.test/upload',
        streams: 1,
        payloadBytes: 32_768,
        maxTotalBytes: 32_768,
        maxDurationMs: 2000,
        preferXhr: false,
        fetchImpl: oversizedRejectFetch,
      })
    ).rejects.toMatchObject({ code: ENGINE_ERROR_CODES.SERVER_ERROR });
  });

  it('aborts all stages cleanly on cancellation without emitting completion and preserves honest server metadata', async () => {
    const serverNode = {
      id: 'local-primary',
      name: 'Primary NETPULSE Node',
      location: 'Application Host',
      available: true,
      isPrimary: true,
      endpoints: {
        ping: '/api/speedtest/ping?serverId=local-primary',
        download: '/api/speedtest/download?serverId=local-primary',
        upload: '/api/speedtest/upload?serverId=local-primary',
      },
    };

    const pingSelectionFetch = vi.fn(async () => ({
      ok: true,
      status: 200,
      text: async () => JSON.stringify({ status: 'ok' }),
    }));

    const selected = await selectTestServer({
      servers: [serverNode],
      mode: 'auto',
      probeOptions: { samplesCount: 2, warmupCount: 0, intervalMs: 0 },
      fetchImpl: pingSelectionFetch,
    });
    expect(selected.selectedServer.id).toBe('local-primary');
    expect(selected.selectedServer.location).toBe('Application Host');

    const engine = new SpeedTestEngine();
    const onComplete = vi.fn();
    const onCancel = vi.fn();
    const stages = [];

    const downloadStallingFetch = vi.fn((url, { signal }) => {
      if (url.includes('/ping')) {
        return Promise.resolve({
          ok: true,
          status: 200,
          text: async () => JSON.stringify({ status: 'ok' }),
        });
      }
      return new Promise((_resolve, reject) => {
        signal?.addEventListener('abort', () => reject(new DOMException('Aborted', 'AbortError')));
      });
    });

    const runPromise = engine.run({
      server: selected.selectedServer,
      ping: { samplesCount: 2, warmupCount: 0, intervalMs: 0 },
      download: { streams: 2, payloadBytes: 65_536, maxDurationMs: 5000 },
      fetchImpl: downloadStallingFetch,
      preferXhr: false,
      onStageChange: (stage) => {
        stages.push(stage);
        if (stage === SPEED_TEST_STAGES.DOWNLOAD) {
          setTimeout(() => engine.cancel(), 20);
        }
      },
      onComplete,
      onCancel,
    });

    await expect(runPromise).rejects.toMatchObject({ code: ENGINE_ERROR_CODES.TEST_CANCELLED });
    expect(stages).toEqual([
      SPEED_TEST_STAGES.PING,
      SPEED_TEST_STAGES.DOWNLOAD,
      SPEED_TEST_STAGES.CANCELLED,
    ]);
    expect(onComplete).not.toHaveBeenCalled();
    expect(onCancel).toHaveBeenCalledTimes(1);
    expect(engine.isRunning).toBe(false);
    expect(DEFAULT_ENGINE_CONFIG.upload.streams).toBe(4);
  });

  it('enforces strict maxTotalBytes reservation across concurrent download and upload workers without discarding transferred bytes', async () => {
    // 1. Download with 4 concurrent streams and non-divisible maxTotalBytes (2.5 x payloadBytes)
    const downloadPayload = 131_072;
    const downloadMaxBudget = 327_680; // 131,072 + 131,072 + 65,536
    const requestedChunkSizes = [];
    let activeFetches = 0;
    let peakConcurrentFetches = 0;

    const strictBudgetDownloadFetch = vi.fn(async (reqUrl) => {
      const parsed = new URL(reqUrl);
      const requested = Number.parseInt(parsed.searchParams.get('bytes') || '0', 10);
      requestedChunkSizes.push(requested);
      activeFetches += 1;
      peakConcurrentFetches = Math.max(peakConcurrentFetches, activeFetches);

      await new Promise((r) => setTimeout(r, 25));
      activeFetches -= 1;

      return createDelayedChunkResponse([new Uint8Array(requested)], 0, 200);
    });

    const dlResult = await runDownloadTest({
      url: 'http://example.test/download',
      streams: 4,
      payloadBytes: downloadPayload,
      maxTotalBytes: downloadMaxBudget,
      maxDurationMs: 3000,
      sampleIntervalMs: 50,
      fetchImpl: strictBudgetDownloadFetch,
    });

    expect(dlResult.totalBytes).toBe(downloadMaxBudget);
    expect(requestedChunkSizes.reduce((acc, n) => acc + n, 0)).toBe(downloadMaxBudget);
    expect(requestedChunkSizes).toHaveLength(3);
    expect(peakConcurrentFetches).toBe(3);

    // 2. Partial worker failure releases unused byte reservation so remaining healthy worker completes budget
    let reqSeq = 0;
    const recoveryFetch = vi.fn(async (reqUrl) => {
      const seq = ++reqSeq;
      const parsed = new URL(reqUrl);
      const requested = Number.parseInt(parsed.searchParams.get('bytes') || '0', 10);
      if (seq === 1) {
        return { ok: false, status: 500, body: null };
      }
      await new Promise((r) => setTimeout(r, 15));
      return createDelayedChunkResponse([new Uint8Array(requested)], 0, 200);
    });

    const recoveredDl = await runDownloadTest({
      url: 'http://example.test/download',
      streams: 2,
      payloadBytes: 65_536,
      maxTotalBytes: 131_072,
      maxDurationMs: 3000,
      fetchImpl: recoveryFetch,
    });
    expect(recoveredDl.totalBytes).toBe(131_072);
    expect(recoveredDl.failedRequests).toBe(1);
    expect(recoveredDl.completedRequests).toBe(2);

    // 3. Never silently discards actual transferred bytes if an upstream source yields more than requested
    const overSendingFetch = vi.fn(async () =>
      createDelayedChunkResponse([new Uint8Array(80_000)], 0, 200)
    );
    const overSentDl = await runDownloadTest({
      url: 'http://example.test/download',
      streams: 1,
      payloadBytes: 65_536,
      maxTotalBytes: 65_536,
      maxDurationMs: 3000,
      fetchImpl: overSendingFetch,
    });
    expect(overSentDl.totalBytes).toBe(80_000);
    expect(overSentDl.mbps).toBeCloseTo(calculateMbps(80_000, overSentDl.elapsedSeconds), 1);

    // 4. Upload with 4 concurrent streams and non-divisible maxTotalBytes strictly caps dispatched bytes
    const uploadPayload = 65_536;
    const uploadMaxBudget = 163_840; // 65,536 + 65,536 + 32,768
    const uploadedSizes = [];

    const strictBudgetUploadFetch = vi.fn(async (_reqUrl, init) => {
      const size = init.body.byteLength;
      uploadedSizes.push(size);
      await new Promise((r) => setTimeout(r, 20));
      return {
        ok: true,
        status: 200,
        text: async () => JSON.stringify({ receivedBytes: size }),
      };
    });

    const ulResult = await runUploadTest({
      url: 'http://example.test/upload',
      streams: 4,
      payloadBytes: uploadPayload,
      maxTotalBytes: uploadMaxBudget,
      maxDurationMs: 3000,
      sampleIntervalMs: 50,
      preferXhr: false,
      fetchImpl: strictBudgetUploadFetch,
    });

    expect(ulResult.totalBytes).toBe(uploadMaxBudget);
    expect(ulResult.serverConfirmedBytes).toBe(uploadMaxBudget);
    expect(uploadedSizes.reduce((acc, n) => acc + n, 0)).toBe(uploadMaxBudget);
    expect(uploadedSizes).toHaveLength(3);
  });

  it('verifies jitter formula across zero, single, identical, variable, invalid, and failed-probe cases', () => {
    // Zero samples & all-invalid samples
    expect(calculateJitter([])).toBe(0);
    expect(calculateJitter([Number.NaN, -10, Number.POSITIVE_INFINITY, null, undefined])).toBe(0);

    // One successful sample (even alongside filtered invalid entries)
    expect(calculateJitter([25])).toBe(0);
    expect(calculateJitter([25, Number.NaN, -5])).toBe(0);

    // Multiple identical samples
    expect(calculateJitter([18.5, 18.5, 18.5, 18.5])).toBe(0);
    expect(calculateJitter([0, 0, 0])).toBe(0);

    // Worked variable latency example: [10, 18, 12, 22]
    // |18-10| + |12-18| + |22-12| = 8 + 6 + 10 = 24; 24 / (4 - 1) = 8 ms
    const workedJitter = calculateJitter([10, 18, 12, 22]);
    expect(workedJitter).toBeCloseTo(8, 10);
    expect(Number.isFinite(workedJitter)).toBe(true);
    expect(workedJitter).toBeGreaterThanOrEqual(0);

    // Non-negative finite guarantee on wide dynamic range
    const wideJitter = calculateJitter([0.1, 1500.6, 0.2, 2400.9]);
    expect(Number.isFinite(wideJitter)).toBe(true);
    expect(wideJitter).toBeGreaterThanOrEqual(0);
  });
});
