import { describe, it, expect } from 'vitest';
import {
  calculateMbps,
  calculateAverageLatency,
  calculateJitter,
  mapMbpsToGaugeRatio,
} from '../../src/engine/index.js';
import { formatSpeed, formatLatency, formatUptime } from '../../src/utils/formatters.js';

describe('Speed Test Engine Math Foundation', () => {
  it('computes Mbps strictly via (Bytes * 8) / (Elapsed Seconds * 1,000,000)', () => {
    // 12,500,000 bytes in 1 second = 100 Mbps
    expect(calculateMbps(12_500_000, 1)).toBeCloseTo(100, 6);
    // 6,250,000 bytes in 2 seconds = 25 Mbps
    expect(calculateMbps(6_250_000, 2)).toBeCloseTo(25, 6);
    // Guard against zero or invalid inputs
    expect(calculateMbps(0, 1)).toBe(0);
    expect(calculateMbps(1000, 0)).toBe(0);
    expect(calculateMbps(-500, 2)).toBe(0);
    expect(calculateMbps(Number.NaN, 1)).toBe(0);
  });

  it('computes average HTTP latency accurately', () => {
    expect(calculateAverageLatency([10, 20, 30])).toBeCloseTo(20, 6);
    expect(calculateAverageLatency([])).toBe(0);
  });

  it('computes jitter as mean absolute difference between consecutive RTT samples', () => {
    // Deltas: |15-10|=5, |12-15|=3, |20-12|=8 -> average = 16 / 3 = 5.3333...
    expect(calculateJitter([10, 15, 12, 20])).toBeCloseTo(16 / 3, 6);
    expect(calculateJitter([12])).toBe(0);
    expect(calculateJitter([])).toBe(0);
  });

  it('maps throughput values to normalized gauge ratios in [0, 1]', () => {
    expect(mapMbpsToGaugeRatio(0)).toBe(0);
    expect(mapMbpsToGaugeRatio(10)).toBeCloseTo(1 / 6, 6);
    expect(mapMbpsToGaugeRatio(100)).toBeCloseTo(3 / 6, 6);
    expect(mapMbpsToGaugeRatio(1000)).toBe(1);
    expect(mapMbpsToGaugeRatio(2500)).toBe(1);
  });

  it('formats numbers cleanly without fabricating values', () => {
    expect(formatSpeed(null)).toBe('—');
    expect(formatSpeed(42.346)).toBe('42.35');
    expect(formatSpeed(420.67)).toBe('420.7');
    expect(formatLatency(18.24)).toBe('18.2');
    expect(formatUptime(125)).toBe('2m 5s');
  });
});
