/**
 * RFC-4180 compliant CSV export utility with spreadsheet formula-injection protection.
 * Exports only real history records; never fabricates rows.
 */

export const CSV_HEADERS = Object.freeze([
  'Timestamp',
  'Download Mbps',
  'Upload Mbps',
  'Ping ms',
  'Jitter ms',
  'Packet Loss',
  'Peak Download Mbps',
  'Peak Upload Mbps',
  'Duration ms',
  'Server ID',
  'Server Name',
]);

const FORMULA_PREFIX_PATTERN = /^[=+\-@\t\r]/;

export function escapeCsvCell(value) {
  if (value === null || value === undefined) {
    return '';
  }

  let str = String(value);

  // Neutralize potential spreadsheet formula injection while preserving numbers
  if (typeof value === 'string' && FORMULA_PREFIX_PATTERN.test(str)) {
    str = `'${str}`;
  }

  if (/[",\n\r]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }

  return str;
}

function formatNullableMetric(value) {
  if (typeof value !== 'number' || !Number.isFinite(value)) {
    return '';
  }
  return value;
}

export function buildHistoryCsv(records = []) {
  const lines = [CSV_HEADERS.map(escapeCsvCell).join(',')];

  if (!Array.isArray(records) || records.length === 0) {
    return lines[0];
  }

  for (const record of records) {
    const packetLossCell =
      record?.packetLossStatus === 'measured' && typeof record?.packetLossPercent === 'number'
        ? record.packetLossPercent
        : 'N/A';

    const row = [
      record?.testedAt || '',
      formatNullableMetric(record?.downloadMbps),
      formatNullableMetric(record?.uploadMbps),
      formatNullableMetric(record?.pingMs),
      formatNullableMetric(record?.jitterMs),
      packetLossCell,
      formatNullableMetric(record?.peakDownloadMbps),
      formatNullableMetric(record?.peakUploadMbps),
      formatNullableMetric(record?.durationMs),
      record?.server?.id || '',
      record?.server?.name || '',
    ];

    lines.push(row.map(escapeCsvCell).join(','));
  }

  return lines.join('\r\n');
}

export function downloadHistoryCsv(records, filename = null) {
  if (!Array.isArray(records) || records.length === 0) {
    return false;
  }

  const csvContent = buildHistoryCsv(records);
  const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
  const objectUrl = URL.createObjectURL(blob);

  const safeDate = new Date().toISOString().slice(0, 10);
  const resolvedName = filename || `netpulse-history-${safeDate}.csv`;

  const anchor = document.createElement('a');
  anchor.href = objectUrl;
  anchor.download = resolvedName;
  anchor.style.display = 'none';
  document.body.appendChild(anchor);
  anchor.click();
  document.body.removeChild(anchor);

  setTimeout(() => URL.revokeObjectURL(objectUrl), 1000);
  return true;
}
