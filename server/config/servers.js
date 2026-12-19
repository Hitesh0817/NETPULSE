import { env } from './env.js';

/**
 * Returns the honestly configured test servers.
 * Never fabricates geographic regions or fake server nodes.
 *
 * Production multi-server deployment note:
 * To add geographically distributed nodes in production, deploy independent NETPULSE
 * edge hosts and register their validated server descriptors in this configuration
 * (or back it with a trusted server registry).
 */
export function getConfiguredServers() {
  const id = env.serverNode.id;
  const encodedId = encodeURIComponent(id);

  return [
    {
      id,
      name: env.serverNode.name,
      location: env.serverNode.location,
      basePath: '/api/speedtest',
      endpoints: {
        ping: `/api/speedtest/ping?serverId=${encodedId}`,
        download: `/api/speedtest/download?serverId=${encodedId}`,
        upload: `/api/speedtest/upload?serverId=${encodedId}`,
      },
      isPrimary: true,
      available: true,
      supportsPacketLoss: false,
    },
  ];
}

export function getPrimaryServer() {
  return getConfiguredServers()[0];
}

export function getServerById(serverId) {
  if (!serverId) {
    return getPrimaryServer();
  }

  const normalized = String(serverId).trim();
  return getConfiguredServers().find((server) => server.id === normalized) || null;
}

export function getServerManifest(limitsOverride = {}) {
  const servers = getConfiguredServers();
  const primary = servers[0];
  const isSingleServer = servers.length === 1;

  return {
    mode: isSingleServer ? 'single-server' : 'multi-server',
    defaultServerId: primary.id,
    selectionModes: ['auto', 'manual'],
    servers,
    limits: {
      defaultDownloadBytes: limitsOverride.defaultDownloadBytes ?? env.speedtest.defaultDownloadBytes,
      maxDownloadBytes: limitsOverride.maxDownloadBytes ?? env.speedtest.maxDownloadBytes,
      maxUploadBytes: limitsOverride.maxUploadBytes ?? env.speedtest.maxUploadBytes,
      maxStreamDurationMs: limitsOverride.maxStreamDurationMs ?? env.speedtest.maxStreamDurationMs,
    },
    configurationNote: isSingleServer
      ? 'Single-server configuration active. Only the configured application host node is registered; no geographic nodes are fabricated.'
      : `${servers.length} configured test server nodes available.`,
  };
}
