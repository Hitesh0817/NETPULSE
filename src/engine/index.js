/**
 * NETPULSE Speed Testing Engine — Public Module Entry Point
 * Completely decoupled from React UI components.
 */

export {
  SPEED_TEST_STAGES,
  ENGINE_ERROR_CODES,
  DEFAULT_ENGINE_CONFIG,
  SpeedTestError,
  buildCacheBustedUrl,
  clampNumber,
} from './constants.js';

export {
  calculateMbps,
  calculateAverageLatency,
  calculateJitter,
  summarizeSeries,
  mapMbpsToGaugeRatio,
  generateUploadPayload,
} from './metrics.js';

export { runPingTest } from './pingTest.js';
export { runDownloadTest } from './downloadTest.js';
export { runUploadTest } from './uploadTest.js';
export {
  resolveServerEndpoints,
  fetchConfiguredServers,
  probeServerLatency,
  selectTestServer,
} from './serverSelection.js';
export { SpeedTestEngine } from './SpeedTestEngine.js';
