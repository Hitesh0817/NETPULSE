import crypto from 'crypto';
import mongoose from 'mongoose';

const ALLOWED_BYTE_SOURCES = new Set(['server-confirmed', 'mixed', 'client-measured', 'unknown']);
const ALLOWED_PACKET_LOSS_STATUS = new Set(['measured', 'unavailable']);
const ALLOWED_SELECTION_MODES = new Set(['auto', 'manual']);
export const CLEAR_HISTORY_CONFIRMATION_TOKEN = 'CLEAR_ALL_HISTORY';

function isPlainObject(value) {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function hasUnsafeMongoKeys(value, depth = 0) {
  if (value === null || typeof value !== 'object') {
    return false;
  }

  if (depth > 5) {
    return true;
  }

  if (Array.isArray(value)) {
    return value.some((item) => hasUnsafeMongoKeys(item, depth + 1));
  }

  for (const key of Object.keys(value)) {
    if (
      key.startsWith('$') ||
      key.includes('.') ||
      key === '__proto__' ||
      key === 'constructor' ||
      key === 'prototype'
    ) {
      return true;
    }
    if (hasUnsafeMongoKeys(value[key], depth + 1)) {
      return true;
    }
  }

  return false;
}

function parseFiniteNonNegative(value, fieldName, max, { nullable = false } = {}) {
  if (value === null || value === undefined) {
    if (nullable) {
      return { ok: true, value: null };
    }
    return { ok: false, error: `${fieldName} is required.` };
  }

  if (typeof value !== 'number' || !Number.isFinite(value)) {
    return { ok: false, error: `${fieldName} must be a finite number.` };
  }

  if (value < 0) {
    return { ok: false, error: `${fieldName} cannot be negative.` };
  }

  if (value > max) {
    return { ok: false, error: `${fieldName} exceeds allowed maximum (${max}).` };
  }

  return { ok: true, value: Number(value.toFixed(4)) };
}

function sanitizeOptionalString(value, maxLength) {
  if (value === null || value === undefined) {
    return null;
  }
  if (typeof value !== 'string') {
    return null;
  }
  const trimmed = value.trim();
  if (!trimmed) {
    return null;
  }
  return trimmed.slice(0, maxLength);
}

export function validateCreateResultPayload(body) {
  if (!isPlainObject(body)) {
    return { valid: false, errors: ['Request body must be a JSON object.'] };
  }

  if (hasUnsafeMongoKeys(body)) {
    return { valid: false, errors: ['Request payload contains prohibited key syntax.'] };
  }

  // Never allow saving cancelled, running, or failed tests as completed results
  if (body.stage !== undefined && body.stage !== 'complete') {
    return { valid: false, errors: ['Only completed speed tests can be saved to history.'] };
  }
  if (body.status !== undefined && body.status !== 'complete' && body.status !== 'completed') {
    return { valid: false, errors: ['Cancelled or failed tests cannot be saved to history.'] };
  }

  const errors = [];

  const download = parseFiniteNonNegative(body.downloadMbps, 'downloadMbps', 100000);
  if (!download.ok) errors.push(download.error);

  const upload = parseFiniteNonNegative(body.uploadMbps, 'uploadMbps', 100000);
  if (!upload.ok) errors.push(upload.error);

  const ping = parseFiniteNonNegative(body.pingMs, 'pingMs', 60000);
  if (!ping.ok) errors.push(ping.error);

  const jitter = parseFiniteNonNegative(body.jitterMs, 'jitterMs', 60000);
  if (!jitter.ok) errors.push(jitter.error);

  const packetLoss = parseFiniteNonNegative(body.packetLossPercent, 'packetLossPercent', 100, {
    nullable: true,
  });
  if (!packetLoss.ok) errors.push(packetLoss.error);

  const peakDownload = parseFiniteNonNegative(body.peakDownloadMbps, 'peakDownloadMbps', 100000, {
    nullable: true,
  });
  if (!peakDownload.ok) errors.push(peakDownload.error);

  const peakUpload = parseFiniteNonNegative(body.peakUploadMbps, 'peakUploadMbps', 100000, {
    nullable: true,
  });
  if (!peakUpload.ok) errors.push(peakUpload.error);

  const duration = parseFiniteNonNegative(body.durationMs, 'durationMs', 600000);
  if (!duration.ok) errors.push(duration.error);

  // Validate server metadata (require server.id; never invent name or location)
  let server = null;
  if (!isPlainObject(body.server)) {
    errors.push('server metadata object with server.id is required.');
  } else {
    const serverId = sanitizeOptionalString(body.server.id, 100);
    if (!serverId) {
      errors.push('server.id must be a non-empty string.');
    } else {
      server = {
        id: serverId,
        name: sanitizeOptionalString(body.server.name, 140),
        location: sanitizeOptionalString(body.server.location, 140),
      };
    }
  }

  // Validate timestamp
  let testedAt = new Date();
  if (body.testedAt !== undefined && body.testedAt !== null) {
    if (typeof body.testedAt !== 'string' && typeof body.testedAt !== 'number') {
      errors.push('testedAt must be a valid ISO date string or timestamp.');
    } else {
      const parsedDate = new Date(body.testedAt);
      if (Number.isNaN(parsedDate.getTime())) {
        errors.push('testedAt is not a valid date.');
      } else {
        testedAt = parsedDate;
      }
    }
  }

  // Validate packetLossStatus consistency
  let packetLossStatus = 'unavailable';
  if (body.packetLossStatus !== undefined) {
    if (!ALLOWED_PACKET_LOSS_STATUS.has(body.packetLossStatus)) {
      errors.push('packetLossStatus must be "measured" or "unavailable".');
    } else {
      packetLossStatus = body.packetLossStatus;
    }
  } else if (packetLoss.ok && packetLoss.value !== null) {
    packetLossStatus = 'measured';
  }

  if (packetLossStatus === 'unavailable' && packetLoss.ok && packetLoss.value !== null) {
    errors.push('packetLossPercent must be null when packetLossStatus is unavailable.');
  }

  // Validate protocol & uploadByteSource
  const protocol = body.protocol === undefined ? 'HTTP' : body.protocol;
  if (protocol !== 'HTTP') {
    errors.push('protocol must be "HTTP".');
  }

  const uploadByteSource =
    body.uploadByteSource === undefined ? 'unknown' : String(body.uploadByteSource);
  if (!ALLOWED_BYTE_SOURCES.has(uploadByteSource)) {
    errors.push('uploadByteSource is invalid.');
  }

  // Validate testId
  let testId = sanitizeOptionalString(body.testId, 120);
  if (body.testId !== undefined && !testId) {
    errors.push('testId must be a non-empty string when provided.');
  }
  if (!testId) {
    testId = crypto.randomUUID();
  }

  // Validate optional metadata safely
  const metadata = {
    downloadStreams: null,
    uploadStreams: null,
    pingSamples: null,
    selectionMode: null,
  };
  if (body.metadata !== undefined && body.metadata !== null) {
    if (!isPlainObject(body.metadata)) {
      errors.push('metadata must be an object.');
    } else {
      const ds = parseFiniteNonNegative(body.metadata.downloadStreams, 'metadata.downloadStreams', 16, {
        nullable: true,
      });
      const us = parseFiniteNonNegative(body.metadata.uploadStreams, 'metadata.uploadStreams', 16, {
        nullable: true,
      });
      const ps = parseFiniteNonNegative(body.metadata.pingSamples, 'metadata.pingSamples', 100, {
        nullable: true,
      });
      if (!ds.ok) errors.push(ds.error);
      if (!us.ok) errors.push(us.error);
      if (!ps.ok) errors.push(ps.error);

      metadata.downloadStreams = ds.ok && ds.value !== null ? Math.round(ds.value) : null;
      metadata.uploadStreams = us.ok && us.value !== null ? Math.round(us.value) : null;
      metadata.pingSamples = ps.ok && ps.value !== null ? Math.round(ps.value) : null;

      if (body.metadata.selectionMode !== undefined && body.metadata.selectionMode !== null) {
        if (ALLOWED_SELECTION_MODES.has(body.metadata.selectionMode)) {
          metadata.selectionMode = body.metadata.selectionMode;
        } else {
          errors.push('metadata.selectionMode must be "auto" or "manual".');
        }
      }
    }
  }

  if (errors.length > 0) {
    return { valid: false, errors };
  }

  return {
    valid: true,
    data: {
      testId,
      downloadMbps: download.value,
      uploadMbps: upload.value,
      pingMs: ping.value,
      jitterMs: jitter.value,
      packetLossPercent: packetLossStatus === 'measured' ? packetLoss.value : null,
      packetLossStatus,
      peakDownloadMbps: peakDownload.value,
      peakUploadMbps: peakUpload.value,
      durationMs: Math.round(duration.value),
      server,
      protocol,
      uploadByteSource,
      metadata,
      testedAt,
    },
  };
}

export function validatePaginationQuery(query = {}) {
  const rawPage = query.page;
  const rawLimit = query.limit;

  let page = 1;
  if (rawPage !== undefined && rawPage !== '') {
    const str = String(rawPage).trim();
    if (!/^\d+$/.test(str)) {
      return { valid: false, error: 'Query parameter "page" must be a positive integer.' };
    }
    page = Number.parseInt(str, 10);
    if (page < 1 || page > 10000) {
      return { valid: false, error: 'Query parameter "page" must be between 1 and 10000.' };
    }
  }

  let limit = 10;
  if (rawLimit !== undefined && rawLimit !== '') {
    const str = String(rawLimit).trim();
    if (!/^\d+$/.test(str)) {
      return { valid: false, error: 'Query parameter "limit" must be a positive integer.' };
    }
    limit = Number.parseInt(str, 10);
    if (limit < 1 || limit > 100) {
      return { valid: false, error: 'Query parameter "limit" must be between 1 and 100.' };
    }
  }

  return { valid: true, page, limit };
}

export function isValidObjectId(id) {
  return typeof id === 'string' && /^[a-fA-F0-9]{24}$/.test(id) && mongoose.Types.ObjectId.isValid(id);
}
