import { describe, it, expect, vi, afterEach } from 'vitest';
import {
  SpeedTestEngine,
  SPEED_TEST_STAGES,
  ENGINE_ERROR_CODES,
  SpeedTestError,
  generateUploadPayload,
  summarizeSeries,
  runPingTest,
  runUploadTest,
} from '../../src/engine/index.js';

describe('Speed Testing Engine — Unit Tests', () => {
  afterEach(() => {
    vi.restoreAllMocks();
    Object.defineProperty(navigator, 'onLine', {
      configurable: true,
      value: true,
    });
  });

  it('generates incompressible upload payloads larger than the 64KB Web Crypto slice limit', () => {
    const size = 150_000;
    const payload = generateUploadPayload(size);

    expect(payload).toBeInstanceOf(Uint8Array);
    expect(payload.byteLength).toBe(size);

    // Verify slices beyond 65,536 bytes are also populated (not zero-filled tail)
    const tailSlice = payload.subarray(100_000, 100_064);
    const nonZeroCount = tailSlice.filter((byte) => byte !== 0).length;
    expect(nonZeroCount).toBeGreaterThan(40);
  });

  it('summarizes numeric series accurately', () => {
    expect(summarizeSeries([12, 40, 20, 28])).toEqual({
      min: 12,
      max: 40,
      average: 25,
      count: 4,
    });
    expect(summarizeSeries([])).toEqual({
      min: 0,
      max: 0,
      average: 0,
      count: 0,
    });
  });

  it('rejects immediately when offline before starting', async () => {
    Object.defineProperty(navigator, 'onLine', {
      configurable: true,
      value: false,
    });

    const engine = new SpeedTestEngine();
    const onError = vi.fn();

    await expect(engine.run({ onError })).rejects.toMatchObject({
      code: ENGINE_ERROR_CODES.NETWORK_OFFLINE,
    });

    expect(engine.isRunning).toBe(false);
    expect(engine.stage).toBe(SPEED_TEST_STAGES.ERROR);
    expect(onError).toHaveBeenCalledTimes(1);
  });

  it('prevents multiple simultaneous tests on the same engine instance', async () => {
    let releaseFirstFetch;
    const pendingFetch = vi.fn(
      (_url, { signal }) =>
        new Promise((resolve, reject) => {
          signal?.addEventListener('abort', () => reject(new DOMException('Aborted', 'AbortError')));
          releaseFirstFetch = resolve;
        })
    );

    const engine = new SpeedTestEngine();
    const firstRun = engine.run({
      fetchImpl: pendingFetch,
      ping: { samplesCount: 2, warmupCount: 0, intervalMs: 0 },
    });

    expect(engine.isRunning).toBe(true);

    await expect(engine.run({ fetchImpl: pendingFetch })).rejects.toMatchObject({
      code: ENGINE_ERROR_CODES.TEST_ALREADY_RUNNING,
    });

    engine.cancel();
    await expect(firstRun).rejects.toMatchObject({
      code: ENGINE_ERROR_CODES.TEST_CANCELLED,
    });

    expect(engine.isRunning).toBe(false);
    expect(engine.stage).toBe(SPEED_TEST_STAGES.CANCELLED);
    expect(releaseFirstFetch).toBeTypeOf('function');
  });

  it('aborts cleanly with NETWORK_OFFLINE when the browser goes offline mid-test', async () => {
    const hangingFetch = vi.fn(
      (_url, { signal }) =>
        new Promise((_resolve, reject) => {
          signal?.addEventListener('abort', () => reject(new DOMException('Aborted', 'AbortError')));
        })
    );

    const engine = new SpeedTestEngine();
    const runPromise = engine.run({
      fetchImpl: hangingFetch,
      ping: { samplesCount: 3, warmupCount: 0, intervalMs: 0 },
    });

    window.dispatchEvent(new Event('offline'));

    await expect(runPromise).rejects.toMatchObject({
      code: ENGINE_ERROR_CODES.NETWORK_OFFLINE,
    });

    expect(engine.isRunning).toBe(false);
    expect(engine.stage).toBe(SPEED_TEST_STAGES.ERROR);
  });

  it('excludes warmup probes and fails clearly on HTTP 500 server responses', async () => {
    const okFetch = vi.fn(() =>
      Promise.resolve({
        ok: true,
        status: 200,
        text: () => Promise.resolve('pong'),
      })
    );

    const pingResult = await runPingTest({
      url: 'http://example.test/ping',
      samplesCount: 4,
      warmupCount: 2,
      intervalMs: 0,
      fetchImpl: okFetch,
    });

    expect(okFetch).toHaveBeenCalledTimes(6);
    expect(pingResult.samples).toHaveLength(4);
    expect(pingResult.protocol).toBe('HTTP');

    const failingFetch = vi.fn(() =>
      Promise.resolve({
        ok: false,
        status: 503,
        text: () => Promise.resolve('Service Unavailable'),
      })
    );

    await expect(
      runPingTest({
        url: 'http://example.test/ping',
        samplesCount: 4,
        warmupCount: 0,
        intervalMs: 0,
        fetchImpl: failingFetch,
      })
    ).rejects.toMatchObject({
      code: ENGINE_ERROR_CODES.SERVER_ERROR,
    });
  });

  it('tracks incremental XHR upload progress and does not count failed upload payloads', async () => {
    class MockSuccessXhr {
      constructor() {
        this.upload = {};
        this.status = 0;
        this.timeout = 0;
      }
      open() {}
      setRequestHeader() {}
      abort() {}
      send(payload) {
        const half = Math.floor(payload.byteLength / 2);
        setTimeout(() => {
          this.upload.onprogress?.({ loaded: half, total: payload.byteLength });
        }, 5);
        setTimeout(() => {
          this.status = 200;
          this.onload?.();
        }, 15);
      }
    }

    const result = await runUploadTest({
      url: 'http://example.test/upload',
      streams: 2,
      payloadBytes: 65_536,
      maxTotalBytes: 131_072,
      maxDurationMs: 2000,
      sampleIntervalMs: 50,
      preferXhr: true,
      xhrClass: MockSuccessXhr,
    });

    expect(result.totalBytes).toBe(131_072);
    expect(result.completedRequests).toBe(2);
    expect(result.mbps).toBeGreaterThan(0);

    class MockFailingXhr {
      constructor() {
        this.upload = {};
        this.status = 500;
      }
      open() {}
      setRequestHeader() {}
      abort() {}
      send(payload) {
        // Emit partial upload progress before server rejects with HTTP 500
        setTimeout(() => {
          this.upload.onprogress?.({ loaded: Math.floor(payload.byteLength / 2) });
        }, 5);
        setTimeout(() => {
          this.status = 500;
          this.onload?.();
        }, 12);
      }
    }

    await expect(
      runUploadTest({
        url: 'http://example.test/upload',
        streams: 2,
        payloadBytes: 65_536,
        maxTotalBytes: 131_072,
        maxDurationMs: 2000,
        preferXhr: true,
        xhrClass: MockFailingXhr,
      })
    ).rejects.toBeInstanceOf(SpeedTestError);
  });
});
