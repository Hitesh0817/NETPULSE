import {
  DEFAULT_ENGINE_CONFIG,
  ENGINE_ERROR_CODES,
  SpeedTestError,
  buildCacheBustedUrl,
  clampNumber,
  getMonotonicTimeMs,
  isNavigatorOffline,
} from './constants.js';
import { calculateAverageLatency, calculateJitter, summarizeSeries } from './metrics.js';

function waitWithSignal(delayMs, signal) {
  if (delayMs <= 0) {
    return Promise.resolve();
  }

  return new Promise((resolve, reject) => {
    if (signal?.aborted) {
      reject(new SpeedTestError(ENGINE_ERROR_CODES.TEST_CANCELLED, 'Ping test cancelled.'));
      return;
    }

    const onAbort = () => {
      clearTimeout(timerId);
      reject(new SpeedTestError(ENGINE_ERROR_CODES.TEST_CANCELLED, 'Ping test cancelled.'));
    };

    const timerId = setTimeout(() => {
      signal?.removeEventListener('abort', onAbort);
      resolve();
    }, delayMs);

    signal?.addEventListener('abort', onAbort, { once: true });
  });
}

async function sendSingleHttpProbe({ url, sequence, timeoutMs, signal, fetchImpl }) {
  const probeController = new AbortController();
  let timedOut = false;

  const onParentAbort = () => probeController.abort();
  if (signal) {
    if (signal.aborted) {
      throw new SpeedTestError(ENGINE_ERROR_CODES.TEST_CANCELLED, 'Ping test cancelled.');
    }
    signal.addEventListener('abort', onParentAbort, { once: true });
  }

  const timeoutId = setTimeout(() => {
    timedOut = true;
    probeController.abort();
  }, timeoutMs);

  const probeUrl = buildCacheBustedUrl(url, {
    _t: Date.now(),
    _seq: sequence,
    _r: Math.random().toString(36).slice(2, 8),
  });

  const startedAt = getMonotonicTimeMs();

  try {
    const response = await fetchImpl(probeUrl, {
      method: 'GET',
      cache: 'no-store',
      headers: {
        Accept: 'application/json, text/plain, */*',
        'Cache-Control': 'no-cache',
      },
      signal: probeController.signal,
    });

    // Consume response body completely so timing covers full HTTP response receipt
    await response.text();
    const finishedAt = getMonotonicTimeMs();

    if (!response.ok) {
      throw new SpeedTestError(
        ENGINE_ERROR_CODES.SERVER_ERROR,
        `HTTP ping probe failed with status ${response.status}.`,
        { status: response.status }
      );
    }

    return Math.max(0, finishedAt - startedAt);
  } catch (error) {
    if (error instanceof SpeedTestError) {
      throw error;
    }

    if (signal?.aborted) {
      throw new SpeedTestError(ENGINE_ERROR_CODES.TEST_CANCELLED, 'Ping test cancelled.');
    }

    if (timedOut) {
      throw new SpeedTestError(
        ENGINE_ERROR_CODES.REQUEST_TIMEOUT,
        `HTTP latency probe timed out after ${timeoutMs} ms.`
      );
    }

    if (isNavigatorOffline()) {
      throw new SpeedTestError(
        ENGINE_ERROR_CODES.NETWORK_OFFLINE,
        'Network connection lost during latency measurement.'
      );
    }

    throw new SpeedTestError(
      ENGINE_ERROR_CODES.NETWORK_ERROR,
      error?.message || 'HTTP latency probe failed due to a network error.'
    );
  } finally {
    clearTimeout(timeoutId);
    signal?.removeEventListener('abort', onParentAbort);
  }
}

/**
 * Measures real HTTP round-trip latency and consecutive-sample jitter
 * using repeated uncached HTTP GET requests (explicitly HTTP RTT, not ICMP ping).
 */
export async function runPingTest(options = {}) {
  const {
    url = `${DEFAULT_ENGINE_CONFIG.baseUrl}/ping`,
    samplesCount: rawSamplesCount = DEFAULT_ENGINE_CONFIG.ping.samplesCount,
    warmupCount: rawWarmupCount = DEFAULT_ENGINE_CONFIG.ping.warmupCount,
    timeoutMs: rawTimeoutMs = DEFAULT_ENGINE_CONFIG.ping.timeoutMs,
    intervalMs: rawIntervalMs = DEFAULT_ENGINE_CONFIG.ping.intervalMs,
    signal,
    fetchImpl = globalThis.fetch,
    onSample,
    onProgress,
  } = options;

  if (typeof fetchImpl !== 'function') {
    throw new SpeedTestError(
      ENGINE_ERROR_CODES.INVALID_CONFIGURATION,
      'Fetch API is unavailable in this environment.'
    );
  }

  if (isNavigatorOffline()) {
    throw new SpeedTestError(
      ENGINE_ERROR_CODES.NETWORK_OFFLINE,
      'Cannot measure latency while offline.'
    );
  }

  const samplesCount = Math.round(clampNumber(rawSamplesCount, 2, 30, DEFAULT_ENGINE_CONFIG.ping.samplesCount));
  const warmupCount = Math.round(clampNumber(rawWarmupCount, 0, 5, DEFAULT_ENGINE_CONFIG.ping.warmupCount));
  const timeoutMs = clampNumber(rawTimeoutMs, 500, 30000, DEFAULT_ENGINE_CONFIG.ping.timeoutMs);
  const intervalMs = clampNumber(rawIntervalMs, 0, 1000, DEFAULT_ENGINE_CONFIG.ping.intervalMs);

  const totalIterations = warmupCount + samplesCount;
  const recordedSamples = [];
  let failedCount = 0;
  let lastError = null;

  for (let i = 0; i < totalIterations; i += 1) {
    if (signal?.aborted) {
      throw new SpeedTestError(ENGINE_ERROR_CODES.TEST_CANCELLED, 'Ping test cancelled.');
    }

    const isWarmup = i < warmupCount;
    const sequence = i + 1;

    try {
      const rttMs = await sendSingleHttpProbe({
        url,
        sequence,
        timeoutMs,
        signal,
        fetchImpl,
      });

      if (!isWarmup) {
        const sample = {
          sequence: recordedSamples.length + 1,
          rttMs: Number(rttMs.toFixed(2)),
          timestamp: Date.now(),
        };
        recordedSamples.push(sample);

        const rttValues = recordedSamples.map((entry) => entry.rttMs);
        const currentAverageMs = calculateAverageLatency(rttValues);
        const currentJitterMs = calculateJitter(rttValues);

        onSample?.({
          ...sample,
          averageMs: Number(currentAverageMs.toFixed(2)),
          jitterMs: Number(currentJitterMs.toFixed(2)),
        });
      }
    } catch (error) {
      if (
        error instanceof SpeedTestError &&
        (error.code === ENGINE_ERROR_CODES.TEST_CANCELLED ||
          error.code === ENGINE_ERROR_CODES.NETWORK_OFFLINE)
      ) {
        throw error;
      }

      failedCount += 1;
      lastError = error;

      // Fail fast if 3 consecutive probes fail with zero successful samples
      if (recordedSamples.length === 0 && failedCount >= 3) {
        throw error;
      }
    }

    const completedMeasured = isWarmup ? 0 : i - warmupCount + 1;
    onProgress?.({
      stage: 'ping',
      progress: Math.min(1, completedMeasured / samplesCount),
      completedSamples: recordedSamples.length,
      targetSamples: samplesCount,
    });

    if (i < totalIterations - 1 && intervalMs > 0) {
      await waitWithSignal(intervalMs, signal);
    }
  }

  if (recordedSamples.length === 0) {
    throw (
      lastError ||
      new SpeedTestError(
        ENGINE_ERROR_CODES.INSUFFICIENT_DATA,
        'No valid HTTP latency samples were collected.'
      )
    );
  }

  const rttValues = recordedSamples.map((entry) => entry.rttMs);
  const summary = summarizeSeries(rttValues);
  const jitterMs = calculateJitter(rttValues);

  return {
    protocol: 'HTTP',
    averageMs: Number(summary.average.toFixed(2)),
    minMs: Number(summary.min.toFixed(2)),
    maxMs: Number(summary.max.toFixed(2)),
    jitterMs: Number(jitterMs.toFixed(2)),
    samples: recordedSamples,
    attemptedCount: samplesCount,
    failedCount,
  };
}
