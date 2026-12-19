import {
  DEFAULT_ENGINE_CONFIG,
  ENGINE_ERROR_CODES,
  SpeedTestError,
  buildCacheBustedUrl,
  clampNumber,
  getMonotonicTimeMs,
  isNavigatorOffline,
} from './constants.js';
import { calculateMbps, generateUploadPayload, summarizeSeries } from './metrics.js';

function parseServerConfirmedBytes(rawText, fallbackBytes) {
  if (typeof rawText === 'string' && rawText.trim().startsWith('{')) {
    try {
      const parsed = JSON.parse(rawText);
      if (
        parsed &&
        typeof parsed.receivedBytes === 'number' &&
        Number.isFinite(parsed.receivedBytes) &&
        parsed.receivedBytes >= 0
      ) {
        return {
          bytes: Math.floor(parsed.receivedBytes),
          serverConfirmed: true,
        };
      }
    } catch {
      // Fall back to client payload byte length if body is not JSON
    }
  }

  return {
    bytes: fallbackBytes,
    serverConfirmed: false,
  };
}

function uploadChunkWithXhr({ url, payload, timeoutMs, signal, onBytesLoaded, XhrClass }) {
  return new Promise((resolve, reject) => {
    const xhr = new XhrClass();
    let settled = false;
    let lastReportedLoaded = 0;

    const cleanup = () => {
      signal?.removeEventListener('abort', onAbort);
    };

    const fail = (error) => {
      if (settled) return;
      settled = true;
      cleanup();
      reject(error);
    };

    const succeed = (result) => {
      if (settled) return;
      settled = true;
      cleanup();
      resolve(result);
    };

    const onAbort = () => {
      try {
        xhr.abort();
      } catch {
        // Ignore abort errors on already-closed XHR
      }
      fail(new SpeedTestError(ENGINE_ERROR_CODES.TEST_CANCELLED, 'Upload request aborted.'));
    };

    if (signal?.aborted) {
      fail(new SpeedTestError(ENGINE_ERROR_CODES.TEST_CANCELLED, 'Upload request aborted.'));
      return;
    }

    signal?.addEventListener('abort', onAbort, { once: true });

    xhr.open('POST', url, true);
    xhr.timeout = timeoutMs;
    xhr.setRequestHeader('Content-Type', 'application/octet-stream');
    xhr.setRequestHeader('Cache-Control', 'no-cache');

    if (xhr.upload) {
      xhr.upload.onprogress = (event) => {
        if (!event || typeof event.loaded !== 'number') return;
        const clampedLoaded = Math.min(payload.byteLength, Math.max(0, event.loaded));
        const delta = clampedLoaded - lastReportedLoaded;
        if (delta > 0) {
          lastReportedLoaded = clampedLoaded;
          onBytesLoaded?.(delta);
        }
      };
    }

    xhr.onload = () => {
      if (xhr.status >= 200 && xhr.status < 300) {
        const confirmation = parseServerConfirmedBytes(xhr.responseText, payload.byteLength);
        const remaining = confirmation.bytes - lastReportedLoaded;
        if (remaining !== 0) {
          lastReportedLoaded = confirmation.bytes;
          onBytesLoaded?.(remaining);
        }
        succeed(confirmation);
      } else {
        fail(
          new SpeedTestError(
            ENGINE_ERROR_CODES.SERVER_ERROR,
            `Upload stream failed with HTTP ${xhr.status}.`,
            { status: xhr.status }
          )
        );
      }
    };

    xhr.ontimeout = () => {
      fail(
        new SpeedTestError(
          ENGINE_ERROR_CODES.REQUEST_TIMEOUT,
          `Upload request timed out after ${timeoutMs} ms.`
        )
      );
    };

    xhr.onerror = () => {
      if (isNavigatorOffline()) {
        fail(
          new SpeedTestError(
            ENGINE_ERROR_CODES.NETWORK_OFFLINE,
            'Network connection lost during upload test.'
          )
        );
      } else {
        fail(
          new SpeedTestError(
            ENGINE_ERROR_CODES.NETWORK_ERROR,
            'Upload stream failed due to a network error.'
          )
        );
      }
    };

    xhr.onabort = () => {
      fail(new SpeedTestError(ENGINE_ERROR_CODES.TEST_CANCELLED, 'Upload request aborted.'));
    };

    xhr.send(payload);
  });
}

async function uploadChunkWithFetch({ url, payload, timeoutMs, signal, fetchImpl, onBytesLoaded }) {
  const requestController = new AbortController();
  let timedOut = false;

  const onParentAbort = () => requestController.abort();
  if (signal?.aborted) {
    throw new SpeedTestError(ENGINE_ERROR_CODES.TEST_CANCELLED, 'Upload request aborted.');
  }
  signal?.addEventListener('abort', onParentAbort, { once: true });

  const timeoutId = setTimeout(() => {
    timedOut = true;
    requestController.abort();
  }, timeoutMs);

  try {
    const response = await fetchImpl(url, {
      method: 'POST',
      cache: 'no-store',
      headers: {
        'Content-Type': 'application/octet-stream',
        'Cache-Control': 'no-cache',
      },
      body: payload,
      signal: requestController.signal,
    });

    if (!response.ok) {
      throw new SpeedTestError(
        ENGINE_ERROR_CODES.SERVER_ERROR,
        `Upload stream failed with HTTP ${response.status}.`,
        { status: response.status }
      );
    }

    const bodyText = await response.text();
    const confirmation = parseServerConfirmedBytes(bodyText, payload.byteLength);
    onBytesLoaded?.(confirmation.bytes);
    return confirmation;
  } catch (error) {
    if (error instanceof SpeedTestError) {
      throw error;
    }
    if (signal?.aborted) {
      throw new SpeedTestError(ENGINE_ERROR_CODES.TEST_CANCELLED, 'Upload request aborted.');
    }
    if (timedOut) {
      throw new SpeedTestError(
        ENGINE_ERROR_CODES.REQUEST_TIMEOUT,
        `Upload request timed out after ${timeoutMs} ms.`
      );
    }
    if (isNavigatorOffline()) {
      throw new SpeedTestError(
        ENGINE_ERROR_CODES.NETWORK_OFFLINE,
        'Network connection lost during upload test.'
      );
    }
    throw new SpeedTestError(
      ENGINE_ERROR_CODES.NETWORK_ERROR,
      error?.message || 'Upload stream failed due to a network error.'
    );
  } finally {
    clearTimeout(timeoutId);
    signal?.removeEventListener('abort', onParentAbort);
  }
}

/**
 * Executes a real multi-stream HTTP upload throughput measurement.
 * Generates incompressible binary payloads in browser memory, transmits over parallel
 * streams, prefers server-confirmed receivedBytes from the acknowledgement payload,
 * and calculates:
 * Mbps = (Uploaded Bytes * 8) / (Elapsed Seconds * 1,000,000)
 */
export async function runUploadTest(options = {}) {
  const {
    url = `${DEFAULT_ENGINE_CONFIG.baseUrl}/upload`,
    streams: rawStreams = DEFAULT_ENGINE_CONFIG.upload.streams,
    payloadBytes: rawPayloadBytes = DEFAULT_ENGINE_CONFIG.upload.payloadBytes,
    maxDurationMs: rawMaxDurationMs = DEFAULT_ENGINE_CONFIG.upload.maxDurationMs,
    maxTotalBytes: rawMaxTotalBytes = DEFAULT_ENGINE_CONFIG.upload.maxTotalBytes,
    requestTimeoutMs: rawRequestTimeoutMs = DEFAULT_ENGINE_CONFIG.upload.requestTimeoutMs,
    sampleIntervalMs: rawSampleIntervalMs = DEFAULT_ENGINE_CONFIG.upload.sampleIntervalMs,
    preferXhr = true,
    signal,
    fetchImpl = globalThis.fetch,
    xhrClass = typeof XMLHttpRequest !== 'undefined' ? XMLHttpRequest : null,
    onSample,
    onProgress,
  } = options;

  const useXhr = Boolean(preferXhr && typeof xhrClass === 'function');
  if (!useXhr && typeof fetchImpl !== 'function') {
    throw new SpeedTestError(
      ENGINE_ERROR_CODES.INVALID_CONFIGURATION,
      'Neither XMLHttpRequest nor Fetch API is available for upload testing.'
    );
  }

  if (isNavigatorOffline()) {
    throw new SpeedTestError(
      ENGINE_ERROR_CODES.NETWORK_OFFLINE,
      'Cannot measure upload speed while offline.'
    );
  }

  if (signal?.aborted) {
    throw new SpeedTestError(ENGINE_ERROR_CODES.TEST_CANCELLED, 'Upload test cancelled.');
  }

  const streams = Math.round(clampNumber(rawStreams, 1, 8, DEFAULT_ENGINE_CONFIG.upload.streams));
  const payloadBytes = Math.round(
    clampNumber(
      rawPayloadBytes,
      DEFAULT_ENGINE_CONFIG.upload.minPayloadBytes,
      DEFAULT_ENGINE_CONFIG.upload.maxPayloadBytes,
      DEFAULT_ENGINE_CONFIG.upload.payloadBytes
    )
  );
  const maxDurationMs = clampNumber(rawMaxDurationMs, 500, 30000, DEFAULT_ENGINE_CONFIG.upload.maxDurationMs);
  const maxTotalBytes = clampNumber(
    rawMaxTotalBytes,
    payloadBytes,
    256 * 1024 * 1024,
    DEFAULT_ENGINE_CONFIG.upload.maxTotalBytes
  );
  const requestTimeoutMs = clampNumber(
    rawRequestTimeoutMs,
    1000,
    60000,
    DEFAULT_ENGINE_CONFIG.upload.requestTimeoutMs
  );
  const sampleIntervalMs = clampNumber(
    rawSampleIntervalMs,
    50,
    1000,
    DEFAULT_ENGINE_CONFIG.upload.sampleIntervalMs
  );

  // Allocate one reusable incompressible binary buffer in memory and release on completion
  let sharedPayload = generateUploadPayload(payloadBytes);

  const stageController = new AbortController();
  let stoppedForLimit = false;
  let cancelledByUser = false;
  let inFlightProgressBytes = 0;
  let confirmedUploadedBytes = 0;
  let serverConfirmedBytes = 0;
  let serverConfirmedRequests = 0;
  let dispatchedBytes = 0;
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

  const getObservedBytes = () => Math.max(confirmedUploadedBytes, inFlightProgressBytes);

  const recordSample = () => {
    const currentBytes = getObservedBytes();
    const now = getMonotonicTimeMs();
    const elapsedMs = Math.max(1, now - startedAt);
    const rawDeltaMs = now - lastSampleTime;
    const deltaMs = Math.max(1, rawDeltaMs);
    const deltaBytes = Math.max(0, currentBytes - lastSampleBytes);

    const averageMbps = calculateMbps(currentBytes, elapsedMs / 1000);
    const hasReliableWindow = samples.length === 0 || rawDeltaMs >= 25;
    const instantMbps =
      deltaBytes > 0 && hasReliableWindow ? calculateMbps(deltaBytes, deltaMs / 1000) : averageMbps;

    lastSampleTime = now;
    lastSampleBytes = currentBytes;

    const sample = {
      elapsedMs: Math.round(elapsedMs),
      bytesTransferred: currentBytes,
      instantMbps: Number(instantMbps.toFixed(2)),
      averageMbps: Number(averageMbps.toFixed(2)),
      timestamp: Date.now(),
    };

    samples.push(sample);
    onSample?.(sample);

    const timeProgress = elapsedMs / maxDurationMs;
    const byteProgress = currentBytes / maxTotalBytes;
    onProgress?.({
      stage: 'upload',
      progress: Math.min(1, Math.max(timeProgress, byteProgress)),
      currentMbps: sample.instantMbps,
      averageMbps: sample.averageMbps,
      bytesTransferred: currentBytes,
    });
  };

  const durationTimerId = setTimeout(() => {
    stoppedForLimit = true;
    stageController.abort();
  }, maxDurationMs);

  const sampleTimerId = setInterval(() => {
    if (getObservedBytes() > 0) {
      recordSample();
    }
  }, sampleIntervalMs);

  const runStreamWorker = async (streamIndex) => {
    let requestCounter = 0;

    while (!stoppedForLimit && !cancelledByUser && dispatchedBytes < maxTotalBytes) {
      if (getMonotonicTimeMs() - startedAt >= maxDurationMs) {
        stoppedForLimit = true;
        break;
      }

      const remainingBudget = maxTotalBytes - dispatchedBytes;
      if (remainingBudget <= 0) {
        break;
      }

      const chunkSize = Math.min(payloadBytes, remainingBudget);
      dispatchedBytes += chunkSize;
      requestCounter += 1;

      const chunkPayload =
        chunkSize === sharedPayload.byteLength ? sharedPayload : sharedPayload.subarray(0, chunkSize);

      const requestUrl = buildCacheBustedUrl(url, {
        _s: streamIndex,
        _n: requestCounter,
        _t: Date.now(),
        _r: Math.random().toString(36).slice(2, 8),
      });

      let chunkProgressAdded = 0;
      const trackDelta = (delta) => {
        chunkProgressAdded += delta;
        inFlightProgressBytes = Math.max(0, inFlightProgressBytes + delta);
      };

      try {
        const confirmation = useXhr
          ? await uploadChunkWithXhr({
              url: requestUrl,
              payload: chunkPayload,
              timeoutMs: requestTimeoutMs,
              signal: stageController.signal,
              onBytesLoaded: trackDelta,
              XhrClass: xhrClass,
            })
          : await uploadChunkWithFetch({
              url: requestUrl,
              payload: chunkPayload,
              timeoutMs: requestTimeoutMs,
              signal: stageController.signal,
              fetchImpl,
              onBytesLoaded: trackDelta,
            });

        confirmedUploadedBytes += confirmation.bytes;
        if (confirmation.serverConfirmed) {
          serverConfirmedBytes += confirmation.bytes;
          serverConfirmedRequests += 1;
        }
        completedRequests += 1;

        if (confirmedUploadedBytes >= maxTotalBytes) {
          stoppedForLimit = true;
          stageController.abort();
        }
      } catch (error) {
        if (cancelledByUser || signal?.aborted) {
          throw new SpeedTestError(ENGINE_ERROR_CODES.TEST_CANCELLED, 'Upload test cancelled.');
        }

        if (stoppedForLimit) {
          inFlightProgressBytes = Math.max(confirmedUploadedBytes, inFlightProgressBytes - chunkProgressAdded);
          break;
        }

        inFlightProgressBytes = Math.max(confirmedUploadedBytes, inFlightProgressBytes - chunkProgressAdded);
        failedRequests += 1;
        lastError =
          error instanceof SpeedTestError
            ? error
            : new SpeedTestError(
                ENGINE_ERROR_CODES.NETWORK_ERROR,
                error?.message || 'Upload stream failed due to a network error.'
              );

        if (lastError.code === ENGINE_ERROR_CODES.NETWORK_OFFLINE) {
          stageController.abort();
          throw lastError;
        }

        break;
      }
    }
  };

  try {
    const workerResults = await Promise.allSettled(
      Array.from({ length: streams }, (_, idx) => runStreamWorker(idx + 1))
    );

    if (cancelledByUser || signal?.aborted) {
      throw new SpeedTestError(ENGINE_ERROR_CODES.TEST_CANCELLED, 'Upload test cancelled.');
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

    if (confirmedUploadedBytes <= 0) {
      throw (
        lastError ||
        new SpeedTestError(
          ENGINE_ERROR_CODES.INSUFFICIENT_DATA,
          'No upload payload transmissions completed successfully.'
        )
      );
    }

    const finishedAt = getMonotonicTimeMs();
    const elapsedSeconds = Math.max(0.001, (finishedAt - startedAt) / 1000);
    const finalMbps = calculateMbps(confirmedUploadedBytes, elapsedSeconds);

    inFlightProgressBytes = confirmedUploadedBytes;
    if (samples.length === 0 || confirmedUploadedBytes > lastSampleBytes) {
      recordSample();
    }

    const sampleSpeeds = samples.map((entry) => entry.instantMbps);
    const seriesStats = summarizeSeries(sampleSpeeds);

    const byteSource =
      serverConfirmedRequests === completedRequests && completedRequests > 0
        ? 'server-confirmed'
        : serverConfirmedRequests > 0
          ? 'mixed'
          : 'client-measured';

    return {
      mbps: Number(finalMbps.toFixed(2)),
      totalBytes: confirmedUploadedBytes,
      serverConfirmedBytes,
      byteSource,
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
    sharedPayload = null;
  }
}
