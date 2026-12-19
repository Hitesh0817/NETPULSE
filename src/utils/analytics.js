/**
 * Pure analytics computation from actual stored speed test records.
 * Never fabricates values or fills missing data points.
 */

function extractFiniteNumbers(records, selector) {
  return records
    .map(selector)
    .filter((value) => typeof value === 'number' && Number.isFinite(value) && value >= 0);
}

function mean(values) {
  if (values.length === 0) return null;
  const sum = values.reduce((acc, val) => acc + val, 0);
  return Number((sum / values.length).toFixed(2));
}

function max(values) {
  if (values.length === 0) return null;
  let peak = values[0];
  for (let i = 1; i < values.length; i += 1) {
    if (values[i] > peak) peak = values[i];
  }
  return Number(peak.toFixed(2));
}

function sortChronologically(records) {
  return [...records].sort((a, b) => {
    const timeA = new Date(a?.testedAt || 0).getTime();
    const timeB = new Date(b?.testedAt || 0).getTime();
    return timeA - timeB;
  });
}

function formatChartTimestamp(isoString, locale = undefined) {
  const date = new Date(isoString);
  if (Number.isNaN(date.getTime())) {
    return 'Unknown';
  }
  return date.toLocaleString(locale || undefined, {
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

/**
 * Computes summary analytics and recent trend strictly from real stored test records.
 */
export function computeHistoryAnalytics(records = []) {
  if (!Array.isArray(records) || records.length === 0) {
    return {
      hasData: false,
      hasTrend: false,
      completedCount: 0,
      averageDownloadMbps: null,
      averageUploadMbps: null,
      averagePingMs: null,
      averageJitterMs: null,
      highestDownloadMbps: null,
      highestUploadMbps: null,
      trend: null,
      trendNotice: 'Complete at least 2 speed tests to analyze performance trends.',
    };
  }

  const downloads = extractFiniteNumbers(records, (r) => r?.downloadMbps);
  const uploads = extractFiniteNumbers(records, (r) => r?.uploadMbps);
  const pings = extractFiniteNumbers(records, (r) => r?.pingMs);
  const jitters = extractFiniteNumbers(records, (r) => r?.jitterMs);

  const chronological = sortChronologically(records);
  let trend = null;
  let trendNotice = null;

  if (chronological.length < 2) {
    trendNotice = 'Insufficient history for trend analysis. Complete at least 2 tests to compare performance over time.';
  } else {
    const latest = chronological[chronological.length - 1];
    const previousWindow = chronological.slice(0, -1);
    const prevAvgDown = mean(extractFiniteNumbers(previousWindow, (r) => r?.downloadMbps));
    const prevAvgUp = mean(extractFiniteNumbers(previousWindow, (r) => r?.uploadMbps));
    const prevAvgPing = mean(extractFiniteNumbers(previousWindow, (r) => r?.pingMs));

    const downloadDeltaMbps =
      typeof latest.downloadMbps === 'number' && prevAvgDown !== null
        ? Number((latest.downloadMbps - prevAvgDown).toFixed(2))
        : null;
    const uploadDeltaMbps =
      typeof latest.uploadMbps === 'number' && prevAvgUp !== null
        ? Number((latest.uploadMbps - prevAvgUp).toFixed(2))
        : null;
    const pingDeltaMs =
      typeof latest.pingMs === 'number' && prevAvgPing !== null
        ? Number((latest.pingMs - prevAvgPing).toFixed(2))
        : null;

    let direction = 'stable';
    if (downloadDeltaMbps !== null && prevAvgDown > 0) {
      const relativeChange = downloadDeltaMbps / prevAvgDown;
      if (relativeChange >= 0.05) {
        direction = 'improving';
      } else if (relativeChange <= -0.05) {
        direction = 'declining';
      }
    }

    trend = {
      direction,
      comparedAgainstCount: previousWindow.length,
      downloadDeltaMbps,
      uploadDeltaMbps,
      pingDeltaMs,
    };
  }

  return {
    hasData: true,
    hasTrend: Boolean(trend),
    completedCount: records.length,
    averageDownloadMbps: mean(downloads),
    averageUploadMbps: mean(uploads),
    averagePingMs: mean(pings),
    averageJitterMs: mean(jitters),
    highestDownloadMbps: max(downloads),
    highestUploadMbps: max(uploads),
    trend,
    trendNotice,
  };
}

/**
 * Builds chronological Chart.js series from real stored records without interpolating fake values.
 */
export function buildHistoricalChartSeries(records = [], locale = undefined) {
  if (!Array.isArray(records) || records.length === 0) {
    return {
      labels: [],
      download: [],
      upload: [],
      ping: [],
    };
  }

  const chronological = sortChronologically(records);

  return {
    labels: chronological.map((record) => formatChartTimestamp(record.testedAt, locale)),
    download: chronological.map((record) =>
      typeof record.downloadMbps === 'number' && Number.isFinite(record.downloadMbps)
        ? record.downloadMbps
        : null
    ),
    upload: chronological.map((record) =>
      typeof record.uploadMbps === 'number' && Number.isFinite(record.uploadMbps)
        ? record.uploadMbps
        : null
    ),
    ping: chronological.map((record) =>
      typeof record.pingMs === 'number' && Number.isFinite(record.pingMs) ? record.pingMs : null
    ),
  };
}
