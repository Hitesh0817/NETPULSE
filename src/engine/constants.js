export const SPEED_TEST_STAGES = Object.freeze({
  IDLE: 'idle',
  CHECKING_SERVER: 'checking_server',
  PING: 'ping',
  DOWNLOAD: 'download',
  UPLOAD: 'upload',
  COMPLETE: 'complete',
  CANCELLED: 'cancelled',
  ERROR: 'error',
});

export const ENGINE_ERROR_CODES = Object.freeze({
  TEST_ALREADY_RUNNING: 'TEST_ALREADY_RUNNING',
  TEST_CANCELLED: 'TEST_CANCELLED',
  NETWORK_OFFLINE: 'NETWORK_OFFLINE',
  REQUEST_TIMEOUT: 'REQUEST_TIMEOUT',
  SERVER_ERROR: 'SERVER_ERROR',
  NETWORK_ERROR: 'NETWORK_ERROR',
  INVALID_CONFIGURATION: 'INVALID_CONFIGURATION',
  INSUFFICIENT_DATA: 'INSUFFICIENT_DATA',
});

export const DEFAULT_ENGINE_CONFIG = Object.freeze({
  baseUrl: '/api/speedtest',
  ping: {
    samplesCount: 10,
    warmupCount: 1,
    timeoutMs: 5000,
    intervalMs: 50,
  },
  download: {
    streams: 4,
    payloadBytes: 2 * 1024 * 1024, // 2 MB per request chunk
    minPayloadBytes: 64 * 1024, // 64 KB
    maxPayloadBytes: 25 * 1024 * 1024, // 25 MB
    maxDurationMs: 8000,
    maxTotalBytes: 100 * 1024 * 1024, // 100 MB safety ceiling
    requestTimeoutMs: 15000,
    sampleIntervalMs: 200,
  },
  upload: {
    streams: 4,
    payloadBytes: 1 * 1024 * 1024, // 1 MB per request chunk
    minPayloadBytes: 32 * 1024, // 32 KB
    maxPayloadBytes: 10 * 1024 * 1024, // 10 MB
    maxDurationMs: 8000,
    maxTotalBytes: 64 * 1024 * 1024, // 64 MB safety ceiling
    requestTimeoutMs: 15000,
    sampleIntervalMs: 200,
  },
});

export class SpeedTestError extends Error {
  constructor(code, message, details = null) {
    super(message);
    this.name = 'SpeedTestError';
    this.code = code;
    this.details = details;
  }
}

export function clampNumber(value, min, max, fallback) {
  if (typeof value !== 'number' || !Number.isFinite(value)) {
    return fallback;
  }
  return Math.min(max, Math.max(min, value));
}

export function buildCacheBustedUrl(baseUrl, params = {}) {
  const queryParts = Object.entries(params)
    .filter(([, val]) => val !== undefined && val !== null)
    .map(([key, val]) => `${encodeURIComponent(key)}=${encodeURIComponent(String(val))}`);

  const separator = baseUrl.includes('?') ? '&' : '?';
  return queryParts.length > 0 ? `${baseUrl}${separator}${queryParts.join('&')}` : baseUrl;
}

export function getMonotonicTimeMs() {
  if (typeof performance !== 'undefined' && typeof performance.now === 'function') {
    return performance.now();
  }
  return Date.now();
}

export function isNavigatorOffline() {
  return typeof navigator !== 'undefined' && navigator.onLine === false;
}
