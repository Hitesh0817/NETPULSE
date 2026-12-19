import { getDatabaseStatus } from '../config/database.js';
import { getPrimaryServer } from '../config/servers.js';

export function getHealth(_req, res) {
  const database = getDatabaseStatus();
  const primaryServer = getPrimaryServer();

  res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, proxy-revalidate');
  res.setHeader('Pragma', 'no-cache');
  res.setHeader('Expires', '0');

  res.status(200).json({
    status: 'ok',
    service: 'NETPULSE API',
    phase: 1,
    timestamp: new Date().toISOString(),
    uptimeSeconds: Math.round(process.uptime()),
    server: primaryServer,
    database,
    capabilities: {
      healthCheck: true,
      speedTestEngine: false,
      resultPersistence: database.state === 'connected',
    },
  });
}
