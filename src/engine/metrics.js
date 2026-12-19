/**
 * Pure measurement and payload utilities for the NETPULSE Speed Testing Engine.
 * Zero simulated, random, or hardcoded speed values.
 */

const CRYPTO_CHUNK_MAX_BYTES = 65_536;

/**
 * Calculates throughput in Megabits per second (Mbps).
 * Formula: Mbps = (Transferred Bytes * 8) / (Elapsed Seconds * 1,000,000)
 *
 * @param {number} bytes - Actual bytes transferred
 * @param {number} elapsedSeconds - Elapsed transfer duration in seconds
 * @returns {number} Throughput in Mbps (non-negative finite number)
 */
export function calculateMbps(bytes, elapsedSeconds) {
  if (
    typeof bytes !== 'number' ||
    typeof elapsedSeconds !== 'number' ||
    !Number.isFinite(bytes) ||
    !Number.isFinite(elapsedSeconds) ||
    bytes <= 0 ||
    elapsedSeconds <= 0
  ) {
    return 0;
  }

  return (bytes * 8) / (elapsedSeconds * 1_000_000);
}

/**
 * Calculates average HTTP round-trip latency in milliseconds from sample array.
 *
 * @param {number[]} samplesMs - Valid RTT samples in milliseconds
 * @returns {number} Mean latency in milliseconds
 */
export function calculateAverageLatency(samplesMs) {
  if (!Array.isArray(samplesMs)) {
    return 0;
  }

  const valid = samplesMs.filter((val) => typeof val === 'number' && Number.isFinite(val) && val >= 0);
  if (valid.length === 0) {
    return 0;
  }

  const sum = valid.reduce((acc, value) => acc + value, 0);
  return sum / valid.length;
}

/**
 * Calculates jitter as the mean absolute difference between consecutive RTT samples:
 * Jitter = (1 / (N - 1)) * sum(|RTT_i - RTT_(i-1)|)
 *
 * @param {number[]} samplesMs - Ordered RTT samples in milliseconds
 * @returns {number} Jitter in milliseconds
 */
export function calculateJitter(samplesMs) {
  if (!Array.isArray(samplesMs)) {
    return 0;
  }

  const valid = samplesMs.filter((val) => typeof val === 'number' && Number.isFinite(val) && val >= 0);
  if (valid.length < 2) {
    return 0;
  }

  let totalDelta = 0;
  for (let i = 1; i < valid.length; i += 1) {
    totalDelta += Math.abs(valid[i] - valid[i - 1]);
  }

  return totalDelta / (valid.length - 1);
}

/**
 * Computes summary statistics (min, max, average) over an array of numeric measurements.
 *
 * @param {number[]} values
 * @returns {{ min: number, max: number, average: number, count: number }}
 */
export function summarizeSeries(values) {
  if (!Array.isArray(values)) {
    return { min: 0, max: 0, average: 0, count: 0 };
  }

  const valid = values.filter((val) => typeof val === 'number' && Number.isFinite(val) && val >= 0);
  if (valid.length === 0) {
    return { min: 0, max: 0, average: 0, count: 0 };
  }

  let min = valid[0];
  let max = valid[0];
  let sum = 0;

  for (let i = 0; i < valid.length; i += 1) {
    const val = valid[i];
    if (val < min) min = val;
    if (val > max) max = val;
    sum += val;
  }

  return {
    min,
    max,
    average: sum / valid.length,
    count: valid.length,
  };
}

/**
 * Maps a real throughput value (Mbps) to a normalized 0..1 gauge position
 * using a piecewise scale matching the speedometer ticks
 * [0, 10, 50, 100, 250, 500, 1000].
 *
 * @param {number} mbps - Measured throughput in Mbps
 * @returns {number} Normalized ratio in [0, 1]
 */
export function mapMbpsToGaugeRatio(mbps) {
  if (typeof mbps !== 'number' || !Number.isFinite(mbps) || mbps <= 0) {
    return 0;
  }

  const stops = [0, 10, 50, 100, 250, 500, 1000];
  const segmentCount = stops.length - 1;

  if (mbps >= stops[stops.length - 1]) {
    return 1;
  }

  for (let i = 0; i < segmentCount; i += 1) {
    const start = stops[i];
    const end = stops[i + 1];
    if (mbps >= start && mbps <= end) {
      const localProgress = (mbps - start) / (end - start);
      return (i + localProgress) / segmentCount;
    }
  }

  return 0;
}

/**
 * Generates an incompressible binary payload buffer in memory for upload tests.
 * Uses Web Crypto in <= 65,536-byte chunks so transparent HTTP/proxy compression
 * cannot distort measured upload throughput.
 *
 * @param {number} byteLength
 * @returns {Uint8Array}
 */
export function generateUploadPayload(byteLength) {
  const safeLength = Math.max(1, Math.floor(byteLength));
  const buffer = new Uint8Array(safeLength);

  if (typeof globalThis.crypto !== 'undefined' && typeof globalThis.crypto.getRandomValues === 'function') {
    for (let offset = 0; offset < safeLength; offset += CRYPTO_CHUNK_MAX_BYTES) {
      const sliceEnd = Math.min(offset + CRYPTO_CHUNK_MAX_BYTES, safeLength);
      globalThis.crypto.getRandomValues(buffer.subarray(offset, sliceEnd));
    }
    return buffer;
  }

  // Deterministic non-compressible LCG byte fill fallback if Web Crypto is unavailable
  let state = 0x9e3779b9;
  for (let i = 0; i < safeLength; i += 1) {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
    buffer[i] = state & 0xff;
  }
  return buffer;
}
