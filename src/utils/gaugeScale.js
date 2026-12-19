/**
 * Adaptive speedometer scale & angle geometry utilities.
 * Maps real measured Mbps values onto calibrated non-linear gauge ranges
 * with strict [0, 1] clamping so the needle never exceeds its valid visual arc.
 */

export const GAUGE_START_ANGLE = 135;
export const GAUGE_SWEEP_ANGLE = 270;
export const GAUGE_END_ANGLE = GAUGE_START_ANGLE + GAUGE_SWEEP_ANGLE;

export const GAUGE_SCALE_TIERS = Object.freeze([
  {
    id: 'standard',
    maxMbps: 1000,
    stops: [0, 5, 10, 25, 50, 100, 250, 500, 1000],
    labels: ['0', '5', '10', '25', '50', '100', '250', '500', '1G'],
  },
  {
    id: 'high',
    maxMbps: 2500,
    stops: [0, 25, 50, 100, 250, 500, 1000, 1500, 2500],
    labels: ['0', '25', '50', '100', '250', '500', '1G', '1.5G', '2.5G'],
  },
  {
    id: 'ultra',
    maxMbps: 10000,
    stops: [0, 100, 250, 500, 1000, 2500, 5000, 7500, 10000],
    labels: ['0', '100', '250', '500', '1G', '2.5G', '5G', '7.5G', '10G'],
  },
]);

/**
 * Selects the appropriate adaptive scale tier for the highest observed Mbps
 * in the current run. Keeps low speeds highly readable while automatically
 * expanding for multi-gigabit links.
 */
export function selectAdaptiveGaugeScale(observedMaxMbps) {
  if (typeof observedMaxMbps !== 'number' || !Number.isFinite(observedMaxMbps) || observedMaxMbps <= 1000) {
    return GAUGE_SCALE_TIERS[0];
  }
  if (observedMaxMbps <= 2500) {
    return GAUGE_SCALE_TIERS[1];
  }
  return GAUGE_SCALE_TIERS[2];
}

/**
 * Maps a real throughput value (Mbps) to a strictly clamped [0, 1] ratio
 * across the active scale stops.
 */
export function mapSpeedToAdaptiveRatio(mbps, stops = GAUGE_SCALE_TIERS[0].stops) {
  if (typeof mbps !== 'number' || !Number.isFinite(mbps) || mbps <= 0) {
    return 0;
  }

  if (!Array.isArray(stops) || stops.length < 2) {
    return 0;
  }

  const segmentCount = stops.length - 1;
  const maxStop = stops[segmentCount];

  if (mbps >= maxStop) {
    return 1;
  }

  for (let i = 0; i < segmentCount; i += 1) {
    const start = stops[i];
    const end = stops[i + 1];
    if (mbps >= start && mbps <= end) {
      const span = end - start;
      const localProgress = span > 0 ? (mbps - start) / span : 0;
      const rawRatio = (i + localProgress) / segmentCount;
      return Math.max(0, Math.min(1, rawRatio));
    }
  }

  return 0;
}

/**
 * Maps a normalized [0, 1] ratio to a strictly bounded SVG dial angle in degrees.
 */
export function mapRatioToNeedleAngle(ratio) {
  const safeRatio =
    typeof ratio === 'number' && Number.isFinite(ratio) ? Math.max(0, Math.min(1, ratio)) : 0;
  return GAUGE_START_ANGLE + safeRatio * GAUGE_SWEEP_ANGLE;
}
