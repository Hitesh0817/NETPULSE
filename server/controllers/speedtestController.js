import crypto from 'crypto';
import { performance } from 'perf_hooks';
import { env } from '../config/env.js';
import { getServerById, getServerManifest } from '../config/servers.js';
import { applyNoCacheHeaders } from '../middleware/security.js';

// Single reusable 64 KB high-entropy buffer shared across all download streams.
// Keeps server memory usage constant regardless of transfer size or concurrency.
const CHUNK_SIZE_BYTES = 64 * 1024;
const SHARED_BINARY_CHUNK = crypto.randomBytes(CHUNK_SIZE_BYTES);

function parseRequestedBytes(rawValue, defaultBytes, maxBytes) {
  if (rawValue === undefined || rawValue === '') {
    return { valid: true, bytes: defaultBytes };
  }

  const rawString = String(rawValue).trim();
  if (!/^\d+$/.test(rawString)) {
    return {
      valid: false,
      message: 'Query parameter "bytes" must be a positive integer.',
    };
  }

  const parsed = Number.parseInt(rawString, 10);
  if (!Number.isSafeInteger(parsed) || parsed <= 0) {
    return {
      valid: false,
      message: 'Query parameter "bytes" must be greater than zero.',
    };
  }

  if (parsed > maxBytes) {
    return {
      valid: false,
      message: `Requested download size (${parsed} bytes) exceeds maximum allowed limit (${maxBytes} bytes).`,
    };
  }

  return { valid: true, bytes: parsed };
}

export function createSpeedTestController(limitsOverride = {}) {
  const limits = {
    defaultDownloadBytes: limitsOverride.defaultDownloadBytes ?? env.speedtest.defaultDownloadBytes,
    maxDownloadBytes: limitsOverride.maxDownloadBytes ?? env.speedtest.maxDownloadBytes,
    maxUploadBytes: limitsOverride.maxUploadBytes ?? env.speedtest.maxUploadBytes,
    maxStreamDurationMs: limitsOverride.maxStreamDurationMs ?? env.speedtest.maxStreamDurationMs,
    maxConcurrentDownloads:
      limitsOverride.maxConcurrentDownloads ?? env.speedtest.maxConcurrentDownloads,
    maxConcurrentUploads: limitsOverride.maxConcurrentUploads ?? env.speedtest.maxConcurrentUploads,
  };

  let activeDownloads = 0;
  let activeUploads = 0;
  let totalDownloads = 0;
  let totalUploads = 0;
  let downloadTimeouts = 0;
  let uploadTimeouts = 0;
  let failedDownloads = 0;
  let failedUploads = 0;
  const activeTransferAborts = new Set();

  function resolveServerOrRespond(req, res) {
    const requestedId = req.query.serverId;
    if (requestedId !== undefined && typeof requestedId !== 'string') {
      applyNoCacheHeaders(res);
      res.status(400).json({
        status: 'error',
        message: 'Query parameter "serverId" must be a string.',
      });
      return null;
    }

    const server = getServerById(requestedId);
    if (!server) {
      applyNoCacheHeaders(res);
      const safeId = String(requestedId).trim().slice(0, 64);
      res.status(404).json({
        status: 'error',
        message: `Configured test server not found: ${safeId}`,
      });
      return null;
    }

    if (!server.available) {
      applyNoCacheHeaders(res);
      res.status(503).json({
        status: 'error',
        message: `Test server "${server.name}" is currently unavailable.`,
      });
      return null;
    }

    return server;
  }

  function getServers(_req, res) {
    applyNoCacheHeaders(res);
    res.status(200).json({
      status: 'ok',
      ...getServerManifest(limits),
    });
  }

  function ping(req, res) {
    const server = resolveServerOrRespond(req, res);
    if (!server) return;

    applyNoCacheHeaders(res);
    res.setHeader('X-Netpulse-Server-Id', server.id);

    res.status(200).json({
      status: 'ok',
      protocol: 'HTTP',
      serverId: server.id,
      timestamp: new Date().toISOString(),
    });
  }

  function downloadPayload(req, res) {
    const server = resolveServerOrRespond(req, res);
    if (!server) return;

    const sizeCheck = parseRequestedBytes(
      req.query.bytes,
      limits.defaultDownloadBytes,
      limits.maxDownloadBytes
    );
    if (!sizeCheck.valid) {
      applyNoCacheHeaders(res);
      res.status(400).json({
        status: 'error',
        message: sizeCheck.message,
      });
      return;
    }

    if (activeDownloads >= limits.maxConcurrentDownloads) {
      applyNoCacheHeaders(res);
      res.status(503).json({
        status: 'error',
        message: 'Maximum concurrent download streams reached. Please retry shortly.',
      });
      return;
    }

    if (req.aborted || req.destroyed || res.destroyed) {
      return;
    }

    const totalBytes = sizeCheck.bytes;
    let remainingBytes = totalBytes;
    let closed = false;
    activeDownloads += 1;
    totalDownloads += 1;

    applyNoCacheHeaders(res);
    res.setHeader('Content-Type', 'application/octet-stream');
    res.setHeader('Content-Length', String(totalBytes));
    res.setHeader('X-Netpulse-Server-Id', server.id);
    res.status(200);

    let durationTimer = null;

    const cleanup = () => {
      if (closed) return;
      closed = true;
      activeDownloads = Math.max(0, activeDownloads - 1);
      activeTransferAborts.delete(abortTransfer);
      if (durationTimer) {
        clearTimeout(durationTimer);
        durationTimer = null;
      }
      res.removeListener('drain', pump);
      res.removeListener('error', handleStreamError);
      req.removeListener('aborted', handleClientAbort);
      req.removeListener('close', handleRequestClose);
      res.removeListener('close', handleResponseClose);
      res.removeListener('finish', cleanup);
    };

    const abortTransfer = () => {
      if (!closed) {
        if (remainingBytes > 0) {
          failedDownloads += 1;
        }
        cleanup();
      }
      if (!res.destroyed) {
        res.destroy();
      }
    };

    const handleClientAbort = () => {
      abortTransfer();
    };

    const handleRequestClose = () => {
      if (!req.complete && !closed) {
        abortTransfer();
      }
    };

    const handleResponseClose = () => {
      if (!closed) {
        if (remainingBytes > 0 && !res.writableFinished) {
          failedDownloads += 1;
        }
        cleanup();
      }
    };

    const handleStreamError = () => {
      if (!closed) {
        failedDownloads += 1;
        cleanup();
      }
      if (!res.destroyed) {
        res.destroy();
      }
    };

    activeTransferAborts.add(abortTransfer);

    durationTimer = setTimeout(() => {
      if (!closed) {
        downloadTimeouts += 1;
        failedDownloads += 1;
        cleanup();
        if (!res.destroyed) {
          res.destroy();
        }
      }
    }, limits.maxStreamDurationMs);
    if (typeof durationTimer.unref === 'function') {
      durationTimer.unref();
    }

    req.once('aborted', handleClientAbort);
    req.once('close', handleRequestClose);
    res.once('error', handleStreamError);
    res.once('close', handleResponseClose);
    res.once('finish', cleanup);

    function pump() {
      while (!closed && !res.destroyed && !res.writableEnded && remainingBytes > 0) {
        const bytesToSend = Math.min(remainingBytes, CHUNK_SIZE_BYTES);
        const chunk =
          bytesToSend === CHUNK_SIZE_BYTES
            ? SHARED_BINARY_CHUNK
            : SHARED_BINARY_CHUNK.subarray(0, bytesToSend);

        remainingBytes -= bytesToSend;

        const canContinue = res.write(chunk);
        if (!canContinue) {
          if (!closed && !res.destroyed) {
            res.once('drain', pump);
          }
          return;
        }
      }

      if (!closed && !res.destroyed && !res.writableEnded && remainingBytes <= 0) {
        res.end();
      }
    }

    pump();
  }

  function uploadPayload(req, res) {
    const server = resolveServerOrRespond(req, res);
    if (!server) return;

    applyNoCacheHeaders(res);
    res.setHeader('X-Netpulse-Server-Id', server.id);

    if (activeUploads >= limits.maxConcurrentUploads) {
      res.status(503).json({
        status: 'error',
        message: 'Maximum concurrent upload streams reached. Please retry shortly.',
      });
      req.resume();
      return;
    }

    if (req.aborted || req.destroyed || res.destroyed) {
      return;
    }

    const drainLimitBytes = Math.min(
      32 * 1024 * 1024,
      Math.max(limits.maxUploadBytes * 4, limits.maxUploadBytes + 4 * 1024 * 1024)
    );
    const drainGraceMs = Math.min(2000, limits.maxStreamDurationMs);

    let oversizedBody = null;
    const declaredLengthRaw = req.headers['content-length'];
    if (declaredLengthRaw !== undefined) {
      const declaredLength = Number.parseInt(String(declaredLengthRaw), 10);
      if (Number.isFinite(declaredLength) && declaredLength > limits.maxUploadBytes) {
        oversizedBody = {
          status: 'error',
          message: `Upload payload (${declaredLength} bytes) exceeds maximum allowed limit (${limits.maxUploadBytes} bytes).`,
          maxUploadBytes: limits.maxUploadBytes,
        };

        const expectHeader = String(req.headers.expect || '').toLowerCase();
        if (expectHeader.includes('100-continue') || declaredLength > drainLimitBytes) {
          totalUploads += 1;
          failedUploads += 1;
          req.on('error', () => {});
          res.setHeader('Connection', 'close');
          res.status(413).json(oversizedBody);
          req.resume();
          return;
        }
      }
    }

    const startedAt = performance.now();
    let receivedBytes = 0;
    let settled = false;
    activeUploads += 1;
    totalUploads += 1;

    let durationTimer = null;
    let drainTimer = null;

    const cleanup = () => {
      if (settled) return;
      settled = true;
      activeUploads = Math.max(0, activeUploads - 1);
      activeTransferAborts.delete(abortTransfer);
      if (durationTimer) {
        clearTimeout(durationTimer);
        durationTimer = null;
      }
      if (drainTimer) {
        clearTimeout(drainTimer);
        drainTimer = null;
      }
      req.removeListener('data', onData);
      req.removeListener('end', onEnd);
      req.removeListener('aborted', onAborted);
      req.removeListener('close', onRequestClose);
      req.removeListener('error', onError);
      res.removeListener('close', onResponseClose);
      res.removeListener('error', onResponseError);
    };

    const sendJsonOnce = (statusCode, body, { closeConnection = false } = {}) => {
      if (settled) return;
      const canWrite = !res.headersSent && !res.destroyed && !res.writableEnded;
      cleanup();
      if (!canWrite) return;
      if (closeConnection) {
        res.setHeader('Connection', 'close');
      }
      res.status(statusCode).json(body);
    };

    const abortTransfer = () => {
      if (!settled) {
        failedUploads += 1;
        cleanup();
      }
      if (!res.destroyed) {
        res.destroy();
      }
    };

    activeTransferAborts.add(abortTransfer);

    const scheduleDrainCutoff = () => {
      if (drainTimer || settled) return;
      drainTimer = setTimeout(() => {
        if (!settled && oversizedBody) {
          failedUploads += 1;
          sendJsonOnce(413, oversizedBody, { closeConnection: true });
          req.resume();
        }
      }, drainGraceMs);
      if (typeof drainTimer.unref === 'function') {
        drainTimer.unref();
      }
    };

    if (oversizedBody) {
      scheduleDrainCutoff();
    }

    const onData = (chunk) => {
      if (settled) return;

      receivedBytes += chunk.byteLength;
      if (!oversizedBody && receivedBytes > limits.maxUploadBytes) {
        oversizedBody = {
          status: 'error',
          message: `Upload payload exceeded maximum allowed limit (${limits.maxUploadBytes} bytes).`,
          maxUploadBytes: limits.maxUploadBytes,
        };
        scheduleDrainCutoff();
      }

      if (oversizedBody && receivedBytes > drainLimitBytes) {
        failedUploads += 1;
        sendJsonOnce(413, oversizedBody, { closeConnection: true });
        // Drain remaining bytes harmlessly without buffering
        req.resume();
      }
      // Payload chunk is intentionally discarded immediately and never persisted
    };

    const onEnd = () => {
      if (settled) return;
      if (oversizedBody) {
        failedUploads += 1;
        sendJsonOnce(413, oversizedBody);
        return;
      }
      const durationMs = Number(Math.max(0.01, performance.now() - startedAt).toFixed(2));
      sendJsonOnce(200, {
        status: 'ok',
        receivedBytes,
        durationMs,
        serverId: server.id,
        persisted: false,
        timestamp: new Date().toISOString(),
      });
    };

    const onAborted = () => {
      if (!settled) {
        failedUploads += 1;
        cleanup();
      }
    };

    const onRequestClose = () => {
      if (!req.complete && !settled) {
        failedUploads += 1;
        cleanup();
      }
    };

    const onError = () => {
      if (!settled) {
        failedUploads += 1;
        cleanup();
      }
      if (!res.headersSent && !res.destroyed && !res.writableEnded) {
        res.status(400).json({
          status: 'error',
          message: 'Upload stream terminated due to a client transfer error.',
        });
      }
    };

    const onResponseClose = () => {
      if (!res.writableEnded && !settled) {
        failedUploads += 1;
        cleanup();
      }
    };

    const onResponseError = () => {
      if (!settled) {
        failedUploads += 1;
        cleanup();
      }
    };

    durationTimer = setTimeout(() => {
      if (!settled) {
        uploadTimeouts += 1;
        failedUploads += 1;
        sendJsonOnce(
          408,
          {
            status: 'error',
            message: `Upload stream exceeded maximum allowed duration (${limits.maxStreamDurationMs} ms).`,
          },
          { closeConnection: true }
        );
        req.resume();
      }
    }, limits.maxStreamDurationMs);
    if (typeof durationTimer.unref === 'function') {
      durationTimer.unref();
    }

    req.on('data', onData);
    req.once('end', onEnd);
    req.once('aborted', onAborted);
    req.once('close', onRequestClose);
    req.once('error', onError);
    res.once('close', onResponseClose);
    res.once('error', onResponseError);
  }

  function getActiveStats() {
    return { activeDownloads, activeUploads };
  }

  function getDiagnostics() {
    return {
      activeDownloads,
      activeUploads,
      totalDownloads,
      totalUploads,
      downloadTimeouts,
      uploadTimeouts,
      failedDownloads,
      failedUploads,
    };
  }

  function abortAllTransfers() {
    for (const abortFn of Array.from(activeTransferAborts)) {
      try {
        abortFn();
      } catch {
        // Ignore individual stream abort errors during shutdown
      }
    }
  }

  return {
    getServers,
    ping,
    downloadPayload,
    uploadPayload,
    getActiveStats,
    getDiagnostics,
    abortAllTransfers,
  };
}
