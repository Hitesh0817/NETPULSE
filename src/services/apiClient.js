/**
 * Lightweight API client for NETPULSE backend communication.
 * All requests disable caching so health, server discovery, and latency checks reflect live server state.
 */

export async function fetchServerHealth(signal) {
  const startedAt = typeof performance !== 'undefined' ? performance.now() : Date.now();
  const response = await fetch(`/api/health?_t=${Date.now()}`, {
    method: 'GET',
    cache: 'no-store',
    headers: {
      Accept: 'application/json',
      'Cache-Control': 'no-cache',
    },
    signal,
  });

  const finishedAt = typeof performance !== 'undefined' ? performance.now() : Date.now();
  const roundTripMs = Math.max(0, finishedAt - startedAt);

  if (!response.ok) {
    throw new Error(`Health check failed with HTTP ${response.status}`);
  }

  const data = await response.json();
  return {
    ...data,
    measuredHttpRttMs: Number(roundTripMs.toFixed(1)),
  };
}

export async function fetchSpeedTestServers(signal) {
  const response = await fetch(`/api/speedtest/servers?_t=${Date.now()}`, {
    method: 'GET',
    cache: 'no-store',
    headers: {
      Accept: 'application/json',
      'Cache-Control': 'no-cache',
    },
    signal,
  });

  if (!response.ok) {
    throw new Error(`Failed to fetch test servers (HTTP ${response.status})`);
  }

  return response.json();
}
