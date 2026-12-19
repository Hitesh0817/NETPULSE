import {
  DEFAULT_ENGINE_CONFIG,
  ENGINE_ERROR_CODES,
  SpeedTestError,
  buildCacheBustedUrl,
} from './constants.js';
import { runPingTest } from './pingTest.js';

function applyOrigin(endpointPath, baseOrigin = '') {
  if (!endpointPath) {
    return '';
  }

  if (/^https?:\/\//i.test(endpointPath)) {
    return endpointPath;
  }

  const normalizedOrigin = String(baseOrigin || '').replace(/\/+$/, '');
  if (!normalizedOrigin) {
    return endpointPath;
  }

  const normalizedPath = endpointPath.startsWith('/') ? endpointPath : `/${endpointPath}`;
  return `${normalizedOrigin}${normalizedPath}`;
}

export function extractOrigin(urlString) {
  if (!urlString || !/^https?:\/\//i.test(urlString)) {
    return '';
  }
  try {
    return new URL(urlString).origin;
  } catch {
    return '';
  }
}

/**
 * Resolves the concrete ping, download, and upload endpoints for a configured server object.
 */
export function resolveServerEndpoints(server, fallbackBaseUrl = DEFAULT_ENGINE_CONFIG.baseUrl) {
  const baseOrigin = extractOrigin(fallbackBaseUrl);
  const normalizedFallback = String(fallbackBaseUrl || DEFAULT_ENGINE_CONFIG.baseUrl).replace(/\/+$/, '');

  if (!server) {
    return {
      ping: `${normalizedFallback}/ping`,
      download: `${normalizedFallback}/download`,
      upload: `${normalizedFallback}/upload`,
    };
  }

  if (server.endpoints && server.endpoints.ping && server.endpoints.download && server.endpoints.upload) {
    return {
      ping: applyOrigin(server.endpoints.ping, baseOrigin),
      download: applyOrigin(server.endpoints.download, baseOrigin),
      upload: applyOrigin(server.endpoints.upload, baseOrigin),
    };
  }

  const serverBase = applyOrigin(server.basePath || normalizedFallback, baseOrigin).replace(/\/+$/, '');
  const queryParams = server.id ? { serverId: server.id } : {};

  return {
    ping: buildCacheBustedUrl(`${serverBase}/ping`, queryParams),
    download: buildCacheBustedUrl(`${serverBase}/download`, queryParams),
    upload: buildCacheBustedUrl(`${serverBase}/upload`, queryParams),
  };
}

/**
 * Fetches the configured test server manifest from GET /api/speedtest/servers.
 */
export async function fetchConfiguredServers(options = {}) {
  const {
    url = `${DEFAULT_ENGINE_CONFIG.baseUrl}/servers`,
    signal,
    fetchImpl = globalThis.fetch,
  } = options;

  if (typeof fetchImpl !== 'function') {
    throw new SpeedTestError(
      ENGINE_ERROR_CODES.INVALID_CONFIGURATION,
      'Fetch API is unavailable in this environment.'
    );
  }

  const requestUrl = buildCacheBustedUrl(url, { _t: Date.now() });
  const response = await fetchImpl(requestUrl, {
    method: 'GET',
    cache: 'no-store',
    headers: {
      Accept: 'application/json',
      'Cache-Control': 'no-cache',
    },
    signal,
  });

  if (!response.ok) {
    throw new SpeedTestError(
      ENGINE_ERROR_CODES.SERVER_ERROR,
      `Failed to load configured test servers (HTTP ${response.status}).`,
      { status: response.status }
    );
  }

  const manifest = await response.json();
  if (!manifest || !Array.isArray(manifest.servers) || manifest.servers.length === 0) {
    throw new SpeedTestError(
      ENGINE_ERROR_CODES.INVALID_CONFIGURATION,
      'Server manifest did not contain any configured test servers.'
    );
  }

  return manifest;
}

/**
 * Measures real HTTP latency to a single configured test server.
 */
export async function probeServerLatency(server, options = {}) {
  const {
    baseUrl = DEFAULT_ENGINE_CONFIG.baseUrl,
    samplesCount = 3,
    warmupCount = 1,
    timeoutMs = 3000,
    intervalMs = 20,
    signal,
    fetchImpl = globalThis.fetch,
  } = options;

  const endpoints = resolveServerEndpoints(server, baseUrl);

  try {
    const ping = await runPingTest({
      url: endpoints.ping,
      samplesCount,
      warmupCount,
      timeoutMs,
      intervalMs,
      signal,
      fetchImpl,
    });

    return {
      server,
      reachable: true,
      latencyMs: ping.averageMs,
      jitterMs: ping.jitterMs,
      error: null,
    };
  } catch (error) {
    if (error instanceof SpeedTestError && error.code === ENGINE_ERROR_CODES.TEST_CANCELLED) {
      throw error;
    }

    return {
      server,
      reachable: false,
      latencyMs: null,
      jitterMs: null,
      error: error?.message || 'Server unreachable',
    };
  }
}

/**
 * Selects a test server using either automatic lowest-latency probing or explicit manual choice.
 */
export async function selectTestServer(options = {}) {
  const {
    servers = [],
    mode = 'auto',
    manualServerId = null,
    baseUrl = DEFAULT_ENGINE_CONFIG.baseUrl,
    probeLatency = true,
    probeOptions = {},
    signal,
    fetchImpl = globalThis.fetch,
  } = options;

  if (!Array.isArray(servers) || servers.length === 0) {
    throw new SpeedTestError(
      ENGINE_ERROR_CODES.INVALID_CONFIGURATION,
      'No configured test servers are available for selection.'
    );
  }

  if (mode !== 'auto' && mode !== 'manual') {
    throw new SpeedTestError(
      ENGINE_ERROR_CODES.INVALID_CONFIGURATION,
      `Unsupported server selection mode: ${String(mode)}`
    );
  }

  if (mode === 'manual') {
    const matched = servers.find((item) => item.id === manualServerId);
    if (!matched) {
      throw new SpeedTestError(
        ENGINE_ERROR_CODES.INVALID_CONFIGURATION,
        `Requested test server "${String(manualServerId)}" was not found.`
      );
    }

    if (!matched.available) {
      throw new SpeedTestError(
        ENGINE_ERROR_CODES.SERVER_ERROR,
        `Requested test server "${matched.name}" is currently unavailable.`
      );
    }

    const probe = probeLatency
      ? await probeServerLatency(matched, { ...probeOptions, baseUrl, signal, fetchImpl })
      : { server: matched, reachable: true, latencyMs: null, jitterMs: null, error: null };

    if (probeLatency && !probe.reachable) {
      throw new SpeedTestError(
        ENGINE_ERROR_CODES.NETWORK_ERROR,
        `Selected test server "${matched.name}" is unreachable: ${probe.error}`
      );
    }

    return {
      mode: 'manual',
      selectedServer: {
        ...matched,
        measuredLatencyMs: probe.latencyMs,
        selectionMode: 'manual',
      },
      candidates: [probe],
    };
  }

  // Automatic selection: probe all available configured servers and pick the lowest real HTTP RTT
  const availableServers = servers.filter((item) => item.available !== false);
  if (availableServers.length === 0) {
    throw new SpeedTestError(
      ENGINE_ERROR_CODES.SERVER_ERROR,
      'No available test servers are currently online.'
    );
  }

  if (!probeLatency) {
    const primary = availableServers.find((item) => item.isPrimary) || availableServers[0];
    return {
      mode: 'auto',
      selectedServer: {
        ...primary,
        measuredLatencyMs: null,
        selectionMode: 'auto',
      },
      candidates: availableServers.map((server) => ({
        server,
        reachable: true,
        latencyMs: null,
        jitterMs: null,
        error: null,
      })),
    };
  }

  const candidates = await Promise.all(
    availableServers.map((server) =>
      probeServerLatency(server, { ...probeOptions, baseUrl, signal, fetchImpl })
    )
  );

  const reachableCandidates = candidates
    .filter((entry) => entry.reachable && typeof entry.latencyMs === 'number')
    .sort((a, b) => a.latencyMs - b.latencyMs);

  if (reachableCandidates.length === 0) {
    throw new SpeedTestError(
      ENGINE_ERROR_CODES.NETWORK_ERROR,
      'None of the configured test servers responded to latency probes.'
    );
  }

  const best = reachableCandidates[0];
  return {
    mode: 'auto',
    selectedServer: {
      ...best.server,
      measuredLatencyMs: best.latencyMs,
      selectionMode: 'auto',
    },
    candidates,
  };
}
