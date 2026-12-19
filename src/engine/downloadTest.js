import {
  DEFAULT_ENGINE_CONFIG,
  ENGINE_ERROR_CODES,
  SpeedTestError,
  buildCacheBustedUrl,
  clampNumber,
  getMonotonicTimeMs,
  isNavigatorOffline,
} from './constants.js';
import { calculateMbps, summarizeSeries } from './metrics.js';

/**
 * Executes a real multi-stream HTTP download throughput measurement.
 * Reads actual received bytes from parallel uncached streams and calculates:
 * Mbps = (Downloaded Bytes * 8) / (Elapsed Seconds * 1,000,000)
 */
export async function runDownloadTest(options = {}) {
  const {
    url = `${DEFAULT_ENGINE_CONFIG.baseUrl}/download`,
    streams: rawStreams = DEFAULT_ENGINE_CONFIG.download.streams,
    payloadBytes: rawPayloadBytes = DEFAULT_ENGINE_CONFIG.download.payloadBytes,
    maxDurationMs: rawMaxDurationMs = DEFAULT_ENGINE_CONFIG.download.maxDurationMs,
    maxTotalBytes: rawMaxTotalBytes = DEFAULT_ENGINE_CONFIG.download.maxTotalBytes,
    requestTimeoutMs: rawRequestTimeoutMs = DEFAULT_ENGINE_CONFIG.download.requestTimeoutMs,
    sampleIntervalMs: rawSampleIntervalMs = DEFAULT_ENGINE_CONFIG.download.sampleIntervalMs,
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
      'Cannot measure download speed while offline.'
    );
  }

  if (signal?.aborted) {
    throw new SpeedTestError(ENGINE_ERROR_CODES.TEST_CANCELLED, 'Download test cancelled.');
  }

  const streams = Math.round(clampNumber(rawStreams, 1, 8, DEFAULT_ENGINE_CONFIG.download.streams));
  const payloadBytes = Math.round(
    clampNumber(
      rawPayloadBytes,
      DEFAULT_ENGINE_CONFIG.download.minPayloadBytes,
      DEFAULT_ENGINE_CONFIG.download.maxPayloadBytes,
      DEFAULT_ENGINE_CONFIG.download.payloadBytes
    )
  );
  const maxDurationMs = clampNumber(rawMaxDurationMs, 500, 30000, DEFAULT_ENGINE_CONFIG.download.maxDurationMs);
  const maxTotalBytes = clampNumber(
    rawMaxTotalBytes,
    payloadBytes,
    500 * 1024 * 1024,
    DEFAULT_ENGINE_CONFIG.download.maxTotalBytes
  );
  const requestTimeoutMs = clampNumber(
    rawRequestTimeoutMs,
    1000,
    60000,
    DEFAULT_ENGINE_CONFIG.download.requestTimeoutMs
  );
  const sampleIntervalMs = clampNumber(
    rawSampleIntervalMs,
    50,
    1000,
    DEFAULT_ENGINE_CONFIG.download.sampleIntervalMs
  );

  const stageController = new AbortController();
  let stoppedForLimit = false;
  let cancelledByUser = false;
  let reservedBytes = 0;
  let totalBytes = 0;
  let completedRequests = 0;
  let failedRequests = 0;
  let lastError = null;

  const onParentAbort = () => {
    cancelledByUser = true;
    stageController.abort();
  };
  signal?.addEventListener('abort', onParentAbort, { once: true });

  const startedAt = getMonotonicTimeMs();
  let lastSampleTime = startedAt;
  let lastSampleBytes = 0;
  const samples = [];

  const recordSample = () => {
    const now = getMonotonicTimeMs();
    const elapsedMs = Math.max(1, now - startedAt);
    const rawDeltaMs = now - lastSampleTime;
    const deltaMs = Math.max(1, rawDeltaMs);
    const deltaBytes = Math.max(0, totalBytes - lastSampleBytes);

    const averageMbps = calculateMbps(totalBytes, elapsedMs / 1000);
    const hasReliableWindow = samples.length === 0 || rawDeltaMs >= 25;
    const instantMbps =
      deltaBytes > 0 && hasReliableWindow ? calculateMbps(deltaBytes, deltaMs / 1000) : averageMbps;

    lastSampleTime = now;
    lastSampleBytes = totalBytes;

    const sample = {
      elapsedMs: Math.round(elapsedMs),
      bytesTransferred: totalBytes,
      instantMbps: Number(instantMbps.toFixed(2)),
      averageMbps: Number(averageMbps.toFixed(2)),
      timestamp: Date.now(),
    };

    samples.push(sample);
    onSample?.(sample);

    const timeProgress = elapsedMs / maxDurationMs;
    const byteProgress = totalBytes / maxTotalBytes;
    onProgress?.({
      stage: 'download',
      progress: Math.min(1, Math.max(timeProgress, byteProgress)),
      currentMbps: sample.instantMbps,
      averageMbps: sample.averageMbps,
      bytesTransferred: totalBytes,
    });
  };

  const durationTimerId = setTimeout(() => {
    stoppedForLimit = true;
    stageController.abort();
  }, maxDurationMs);

  const sampleTimerId = setInterval(() => {
    if (totalBytes > 0) {
      recordSample();
    }
  }, sampleIntervalMs);

  const runStreamWorker = async (streamIndex) => {
    let requestCounter = 0;

    while (!stoppedForLimit && !cancelledByUser && reservedBytes < maxTotalBytes) {
      if (getMonotonicTimeMs() - startedAt >= maxDurationMs) {
        stoppedForLimit = true;
        break;
      }

      const remainingBudget = maxTotalBytes - reservedBytes;
      if (remainingBudget <= 0) {
        break;
      }

      const chunkBytes = Math.min(payloadBytes, remainingBudget);
      reservedBytes += chunkBytes;
      requestCounter += 1;

      const requestController = new AbortController();
      let requestTimedOut = false;
      let requestReceivedBytes = 0;

      const onStageAbort = () => requestController.abort();
      stageController.signal.addEventListener('abort', onStageAbort, { once: true });

      const requestTimeoutId = setTimeout(() => {
        requestTimedOut = true;
        requestController.abort();
      }, requestTimeoutMs);

      const requestUrl = buildCacheBustedUrl(url, {
        bytes: chunkBytes,
        _s: streamIndex,
        _n: requestCounter,
        _t: Date.now(),
        _r: Math.random().toString(36).slice(2, 8),
      });

      try {
        const response = await fetchImpl(requestUrl, {
          method: 'GET',
          cache: 'no-store',
          headers: {
            'Cache-Control': 'no-cache',
          },
          signal: requestController.signal,
        });

        if (!response.ok) {
          throw new SpeedTestError(
            ENGINE_ERROR_CODES.SERVER_ERROR,
            `Download stream failed with HTTP ${response.status}.`,
            { status: response.status }
          );
        }

        if (response.body && typeof response.body.getReader === 'function') {
          const reader = response.body.getReader();
          try {
            while (true) {
              const { done, value } = await reader.read();
              if (done) {
                break;
              }
              if (value && typeof value.byteLength === 'number') {
                requestReceivedBytes += value.byteLength;
                totalBytes += value.byteLength;
              }
              if (totalBytes >= maxTotalBytes) {
                stoppedForLimit = true;
                stageController.abort();
                break;
              }
            }
          } finally {
            reader.releaseLock();
          }
        } else {
          const buffer = await response.arrayBuffer();
          requestReceivedBytes += buffer.byteLength;
          totalBytes += buffer.byteLength;
          if (totalBytes >= maxTotalBytes) {
            stoppedForLimit = true;
            stageController.abort();
          }
        }

        completedRequests += 1;
        if (requestReceivedBytes <= 0) {
          break;
        }
      } catch (error) {
        if (cancelledByUser || signal?.aborted) {
          throw new SpeedTestError(ENGINE_ERROR_CODES.TEST_CANCELLED, 'Download test cancelled.');
        }

        if (stoppedForLimit) {
          break;
        }

        failedRequests += 1;
        if (error instanceof SpeedTestError) {
          lastError = error;
        } else if (requestTimedOut) {
          lastError = new SpeedTestError(
            ENGINE_ERROR_CODES.REQUEST_TIMEOUT,
            `Download request timed out after ${requestTimeoutMs} ms.`
          );
        } else if (isNavigatorOffline()) {
          lastError = new SpeedTestError(
            ENGINE_ERROR_CODES.NETWORK_OFFLINE,
            'Network connection lost during download test.'
          );
          stageController.abort();
          throw lastError;
        } else {
          lastError = new SpeedTestError(
            ENGINE_ERROR_CODES.NETWORK_ERROR,
            error?.message || 'Download stream failed due to a network error.'
          );
        }

        // Stop retrying this stream worker after consecutive errors
        break;
      } finally {
        clearTimeout(requestTimeoutId);
        stageController.signal.removeEventListener('abort', onStageAbort);
        if (requestReceivedBytes > chunkBytes) {
          reservedBytes = Math.max(reservedBytes, totalBytes);
        } else if (requestReceivedBytes < chunkBytes) {
          const unusedReservation = chunkBytes - requestReceivedBytes;
          reservedBytes = Math.max(totalBytes, reservedBytes - unusedReservation);
        }
      }
    }
  };

  try {
    const workerResults = await Promise.allSettled(
      Array.from({ length: streams }, (_, idx) => runStreamWorker(idx + 1))
    );

    if (cancelledByUser || signal?.aborted) {
      throw new SpeedTestError(ENGINE_ERROR_CODES.TEST_CANCELLED, 'Download test cancelled.');
    }

    const offlineFailure = workerResults.find(
      (res) =>
        res.status === 'rejected' &&
        res.reason instanceof SpeedTestError &&
        res.reason.code === ENGINE_ERROR_CODES.NETWORK_OFFLINE
    );
    if (offlineFailure) {
      throw offlineFailure.reason;
    }

    if (totalBytes <= 0 || (!stoppedForLimit && completedRequests === 0 && failedRequests > 0)) {
      throw (
        lastError ||
        new SpeedTestError(
          ENGINE_ERROR_CODES.INSUFFICIENT_DATA,
          'No download bytes were received from the test server.'
        )
      );
    }

    const finishedAt = getMonotonicTimeMs();
    const elapsedSeconds = Math.max(0.001, (finishedAt - startedAt) / 1000);
    const finalMbps = calculateMbps(totalBytes, elapsedSeconds);

    if (samples.length === 0 || totalBytes > lastSampleBytes) {
      recordSample();
    }

    const sampleSpeeds = samples.map((entry) => entry.instantMbps);
    const seriesStats = summarizeSeries(sampleSpeeds);

    return {
      mbps: Number(finalMbps.toFixed(2)),
      totalBytes,
      elapsedSeconds: Number(elapsedSeconds.toFixed(6)),
      peakMbps: Number(Math.max(finalMbps, seriesStats.max).toFixed(2)),
      minMbps: Number((seriesStats.count > 0 ? seriesStats.min : finalMbps).toFixed(2)),
      streamsUsed: streams,
      completedRequests,
      failedRequests,
      samples,
    };
  } finally {
    clearTimeout(durationTimerId);
    clearInterval(sampleTimerId);
    signal?.removeEventListener('abort', onParentAbort);
  }
}
