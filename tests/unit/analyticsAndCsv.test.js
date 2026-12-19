import { describe, it, expect } from 'vitest';
import {
  computeHistoryAnalytics,
  buildHistoricalChartSeries,
} from '../../src/utils/analytics.js';
import {
  CSV_HEADERS,
  escapeCsvCell,
  buildHistoryCsv,
} from '../../src/utils/csvExport.js';

const sampleRecords = [
  {
    id: '1',
    testId: 't-1',
    downloadMbps: 100,
    uploadMbps: 40,
    pingMs: 20,
    jitterMs: 4,
    packetLossPercent: null,
    packetLossStatus: 'unavailable',
    peakDownloadMbps: 112.5,
    peakUploadMbps: 44.2,
    durationMs: 11000,
    server: { id: 'local-primary', name: 'Primary Node' },
    testedAt: '2026-12-15T10:00:00.000Z',
  },
  {
    id: '2',
    testId: 't-2',
    downloadMbps: 140,
    uploadMbps: 60,
    pingMs: 14,
    jitterMs: 2,
    packetLossPercent: 0.5,
    packetLossStatus: 'measured',
    peakDownloadMbps: 155,
    peakUploadMbps: 65,
    durationMs: 12000,
    server: { id: 'local-primary', name: 'Primary Node' },
    testedAt: '2026-12-15T11:00:00.000Z',
  },
];

describe('Phase 5 Unit — History Analytics & Historical Chart Series', () => {
  it('returns null metrics and insufficient-history notice when records array is empty', () => {
    const analytics = computeHistoryAnalytics([]);

    expect(analytics.hasData).toBe(false);
    expect(analytics.hasTrend).toBe(false);
    expect(analytics.completedCount).toBe(0);
    expect(analytics.averageDownloadMbps).toBeNull();
    expect(analytics.averageUploadMbps).toBeNull();
    expect(analytics.averagePingMs).toBeNull();
    expect(analytics.averageJitterMs).toBeNull();
    expect(analytics.highestDownloadMbps).toBeNull();
    expect(analytics.highestUploadMbps).toBeNull();
    expect(analytics.trend).toBeNull();
    expect(analytics.trendNotice).toMatch(/at least 2/i);
  });

  it('computes averages/peaks for 1 record while reporting insufficient history for trends', () => {
    const analytics = computeHistoryAnalytics([sampleRecords[0]]);

    expect(analytics.hasData).toBe(true);
    expect(analytics.hasTrend).toBe(false);
    expect(analytics.completedCount).toBe(1);
    expect(analytics.averageDownloadMbps).toBe(100);
    expect(analytics.highestDownloadMbps).toBe(100);
    expect(analytics.trend).toBeNull();
    expect(analytics.trendNotice).toMatch(/insufficient history/i);
  });

  it('computes exact averages, peaks, and trend deltas from real stored records', () => {
    // Pass records newest-first to verify chronological sorting inside analytics
    const analytics = computeHistoryAnalytics([sampleRecords[1], sampleRecords[0]]);

    expect(analytics.hasData).toBe(true);
    expect(analytics.hasTrend).toBe(true);
    expect(analytics.completedCount).toBe(2);
    expect(analytics.averageDownloadMbps).toBe(120);
    expect(analytics.averageUploadMbps).toBe(50);
    expect(analytics.averagePingMs).toBe(17);
    expect(analytics.averageJitterMs).toBe(3);
    expect(analytics.highestDownloadMbps).toBe(140);
    expect(analytics.highestUploadMbps).toBe(60);
    expect(analytics.trend.direction).toBe('improving');
    expect(analytics.trend.downloadDeltaMbps).toBe(40);
    expect(analytics.trend.uploadDeltaMbps).toBe(20);
    expect(analytics.trend.pingDeltaMs).toBe(-6);
  });

  it('builds chronological historical chart series and preserves null gaps without inventing data', () => {
    const emptySeries = buildHistoricalChartSeries([]);
    expect(emptySeries).toEqual({ labels: [], download: [], upload: [], ping: [] });

    const series = buildHistoricalChartSeries([
      sampleRecords[1],
      { ...sampleRecords[0], uploadMbps: null },
    ]);

    expect(series.labels).toHaveLength(2);
    expect(series.download).toEqual([100, 140]);
    expect(series.upload).toEqual([null, 60]);
    expect(series.ping).toEqual([20, 14]);
  });
});

describe('Phase 5 Unit — CSV Export Formatting & Security Escaping', () => {
  it('escapes commas, double quotes, newlines, and spreadsheet formula prefixes', () => {
    expect(escapeCsvCell('Primary, "West" Node')).toBe('"Primary, ""West"" Node"');
    expect(escapeCsvCell('Line1\nLine2')).toBe('"Line1\nLine2"');
    expect(escapeCsvCell('=SUM(A1:A2)')).toBe("'=SUM(A1:A2)");
    expect(escapeCsvCell('+cmd|calc')).toBe("'+cmd|calc");
    expect(escapeCsvCell('@evil')).toBe("'@evil");
    expect(escapeCsvCell(123.45)).toBe('123.45');
    expect(escapeCsvCell(null)).toBe('');
  });

  it('returns headers only for empty history and never fabricates rows', () => {
    const csv = buildHistoryCsv([]);
    expect(csv).toBe(CSV_HEADERS.join(','));
    expect(csv.split('\r\n')).toHaveLength(1);
  });

  it('formats actual speed test records with required columns and honest N/A packet loss', () => {
    const csv = buildHistoryCsv(sampleRecords);
    const lines = csv.split('\r\n');

    expect(lines).toHaveLength(3);
    expect(lines[0]).toBe(
      'Timestamp,Download Mbps,Upload Mbps,Ping ms,Jitter ms,Packet Loss,Peak Download Mbps,Peak Upload Mbps,Duration ms,Server ID,Server Name'
    );
    expect(lines[1]).toBe(
      '2026-12-15T10:00:00.000Z,100,40,20,4,N/A,112.5,44.2,11000,local-primary,Primary Node'
    );
    expect(lines[2]).toBe(
      '2026-12-15T11:00:00.000Z,140,60,14,2,0.5,155,65,12000,local-primary,Primary Node'
    );
  });
});
