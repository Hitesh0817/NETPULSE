export const CLEAR_HISTORY_CONFIRMATION = 'CLEAR_ALL_HISTORY';

export class ResultsApiError extends Error {
  constructor(message, { status = 500, code = 'API_ERROR', persistent = false } = {}) {
    super(message);
    this.name = 'ResultsApiError';
    this.status = status;
    this.code = code;
    this.persistent = persistent;
  }
}

async function parseApiResponse(response) {
  let payload;
  try {
    payload = await response.json();
  } catch {
    payload = null;
  }

  if (!response.ok) {
    throw new ResultsApiError(
      payload?.message || `Request failed with HTTP ${response.status}.`,
      {
        status: response.status,
        code: payload?.code || (response.status === 503 ? 'DATABASE_UNAVAILABLE' : 'API_ERROR'),
        persistent: Boolean(payload?.persistent),
      }
    );
  }

  return payload;
}

export function buildResultSubmissionPayload(engineResult) {
  return {
    testId: engineResult.testId,
    stage: 'complete',
    downloadMbps: engineResult.downloadMbps,
    uploadMbps: engineResult.uploadMbps,
    pingMs: engineResult.pingMs,
    jitterMs: engineResult.jitterMs,
    packetLossPercent: engineResult.packetLossPercent ?? null,
    packetLossStatus: engineResult.packetLossStatus || 'unavailable',
    peakDownloadMbps: engineResult.details?.download?.peakMbps ?? null,
    peakUploadMbps: engineResult.details?.upload?.peakMbps ?? null,
    durationMs: engineResult.durationMs ?? 0,
    server: {
      id: engineResult.server?.id || 'local-primary',
      name: engineResult.server?.name ?? null,
      location: engineResult.server?.location ?? null,
    },
    protocol: engineResult.details?.ping?.protocol || 'HTTP',
    uploadByteSource: engineResult.details?.upload?.byteSource || 'unknown',
    metadata: {
      downloadStreams: engineResult.details?.download?.streamsUsed ?? null,
      uploadStreams: engineResult.details?.upload?.streamsUsed ?? null,
      pingSamples: engineResult.details?.ping?.samples?.length ?? null,
      selectionMode: engineResult.server?.selectionMode ?? null,
    },
    testedAt: engineResult.completedAt || new Date().toISOString(),
  };
}

export async function saveTestResult(payload, { signal, fetchImpl = globalThis.fetch } = {}) {
  const response = await fetchImpl('/api/results', {
    method: 'POST',
    cache: 'no-store',
    headers: {
      'Content-Type': 'application/json',
      Accept: 'application/json',
      'Cache-Control': 'no-cache',
    },
    body: JSON.stringify(payload),
    signal,
  });

  return parseApiResponse(response);
}

export async function fetchTestResults({ page = 1, limit = 10, signal, fetchImpl = globalThis.fetch } = {}) {
  const response = await fetchImpl(`/api/results?page=${page}&limit=${limit}&_t=${Date.now()}`, {
    method: 'GET',
    cache: 'no-store',
    headers: {
      Accept: 'application/json',
      'Cache-Control': 'no-cache',
    },
    signal,
  });

  return parseApiResponse(response);
}

export async function deleteTestResult(id, { signal, fetchImpl = globalThis.fetch } = {}) {
  const response = await fetchImpl(`/api/results/${encodeURIComponent(id)}`, {
    method: 'DELETE',
    cache: 'no-store',
    headers: {
      Accept: 'application/json',
    },
    signal,
  });

  return parseApiResponse(response);
}

export async function clearAllTestResults({ signal, fetchImpl = globalThis.fetch } = {}) {
  const response = await fetchImpl('/api/results', {
    method: 'DELETE',
    cache: 'no-store',
    headers: {
      'Content-Type': 'application/json',
      Accept: 'application/json',
      'X-Confirm-Clear': CLEAR_HISTORY_CONFIRMATION,
    },
    body: JSON.stringify({ confirm: CLEAR_HISTORY_CONFIRMATION }),
    signal,
  });

  return parseApiResponse(response);
}
