import { describe, it, expect } from 'vitest';
import {
  GAUGE_END_ANGLE,
  GAUGE_START_ANGLE,
  mapRatioToNeedleAngle,
  mapSpeedToAdaptiveRatio,
  selectAdaptiveGaugeScale,
} from '../../src/utils/gaugeScale.js';

describe('Adaptive Speedometer Scale & Bounded Needle Geometry', () => {
  it('selects standard, high, and ultra scale tiers based on observed real throughput', () => {
    expect(selectAdaptiveGaugeScale(0).id).toBe('standard');
    expect(selectAdaptiveGaugeScale(450).maxMbps).toBe(1000);
    expect(selectAdaptiveGaugeScale(1000).id).toBe('standard');
    expect(selectAdaptiveGaugeScale(1250).id).toBe('high');
    expect(selectAdaptiveGaugeScale(2500).maxMbps).toBe(2500);
    expect(selectAdaptiveGaugeScale(4200).id).toBe('ultra');
    expect(selectAdaptiveGaugeScale(12000).maxMbps).toBe(10000);
  });

  it('gives very low speeds visible resolution and scales high speeds monotonically', () => {
    const standard = selectAdaptiveGaugeScale(100);
    const lowRatio = mapSpeedToAdaptiveRatio(2.5, standard.stops);
    const midRatio = mapSpeedToAdaptiveRatio(50, standard.stops);
    const highRatio = mapSpeedToAdaptiveRatio(500, standard.stops);

    expect(lowRatio).toBeGreaterThan(0.05);
    expect(midRatio).toBeGreaterThan(lowRatio);
    expect(highRatio).toBeGreaterThan(midRatio);
    expect(highRatio).toBeLessThan(1);
  });

  it('strictly clamps needle ratio and angles within valid visual bounds', () => {
    const standard = selectAdaptiveGaugeScale(100);

    expect(mapSpeedToAdaptiveRatio(-10, standard.stops)).toBe(0);
    expect(mapSpeedToAdaptiveRatio(Number.NaN, standard.stops)).toBe(0);
    expect(mapSpeedToAdaptiveRatio(Number.POSITIVE_INFINITY, standard.stops)).toBe(0);
    expect(mapSpeedToAdaptiveRatio(50000, standard.stops)).toBe(1);

    expect(mapRatioToNeedleAngle(-1)).toBe(GAUGE_START_ANGLE);
    expect(mapRatioToNeedleAngle(0)).toBe(GAUGE_START_ANGLE);
    expect(mapRatioToNeedleAngle(1)).toBe(GAUGE_END_ANGLE);
    expect(mapRatioToNeedleAngle(5)).toBe(GAUGE_END_ANGLE);
  });
});
