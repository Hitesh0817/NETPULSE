// @vitest-environment node
import crypto from 'crypto';
import { describe, it, expect } from 'vitest';
import request from 'supertest';
import { createApp } from '../../server/app.js';

describe('Backend API — Phase 4 Speedtest & Server Management Endpoints', () => {
  const app = createApp({
    speedtest: {
      limits: {
        defaultDownloadBytes: 64 * 1024,
        maxDownloadBytes: 2 * 1024 * 1024,
        maxUploadBytes: 256 * 1024,
        maxStreamDurationMs: 10_000,
      },
      rateLimits: {
        servers: { max: 100 },
        ping: { max: 200 },
        transfer: { max: 100 },
      },
    },
  });

  it('GET /api/speedtest/servers returns honest single-server configuration with no-cache headers', async () => {
    const res = await request(app).get('/api/speedtest/servers');

    expect(res.status).toBe(200);
    expect(res.headers['cache-control']).toContain('no-store');
    expect(res.headers['pragma']).toBe('no-cache');
    expect(res.headers['expires']).toBe('0');

    expect(res.body.status).toBe('ok');
    expect(res.body.mode).toBe('single-server');
    expect(res.body.selectionModes).toEqual(['auto', 'manual']);
    expect(res.body.servers).toHaveLength(1);
    expect(res.body.servers[0]).toMatchObject({
      id: res.body.defaultServerId,
      name: expect.any(String),
      location: expect.any(String),
      available: true,
      isPrimary: true,
      supportsPacketLoss: false,
      endpoints: {
        ping: expect.stringContaining('/api/speedtest/ping'),
        download: expect.stringContaining('/api/speedtest/download'),
        upload: expect.stringContaining('/api/speedtest/upload'),
      },
    });
    expect(res.body.limits).toMatchObject({
      defaultDownloadBytes: 64 * 1024,
      maxDownloadBytes: 2 * 1024 * 1024,
      maxUploadBytes: 256 * 1024,
    });
  });

  it('GET /api/speedtest/ping returns lightweight uncached HTTP latency response and rejects unknown serverId', async () => {
    const res = await request(app).get('/api/speedtest/ping?serverId=local-primary');

    expect(res.status).toBe(200);
    expect(res.headers['cache-control']).toContain('no-store');
    expect(res.headers['pragma']).toBe('no-cache');
    expect(res.headers['x-netpulse-server-id']).toBe('local-primary');
    expect(res.body).toMatchObject({
      status: 'ok',
      protocol: 'HTTP',
      serverId: 'local-primary',
      timestamp: expect.any(String),
    });

    const invalidServer = await request(app).get('/api/speedtest/ping?serverId=nonexistent-node');
    expect(invalidServer.status).toBe(404);
    expect(invalidServer.body.status).toBe('error');
  });

  it('GET /api/speedtest/download streams exact binary bytes with cache prevention and validates size limits', async () => {
    const requestedSize = 180 * 1024; // 180 KB (crosses multiple 64 KB chunks)
    const res = await request(app)
      .get(`/api/speedtest/download?bytes=${requestedSize}&serverId=local-primary`)
      .buffer(true)
      .parse((response, callback) => {
        const chunks = [];
        response.on('data', (chunk) => chunks.push(chunk));
        response.on('end', () => callback(null, Buffer.concat(chunks)));
      });

    expect(res.status).toBe(200);
    expect(res.headers['content-type']).toContain('application/octet-stream');
    expect(res.headers['content-length']).toBe(String(requestedSize));
    expect(res.headers['cache-control']).toContain('no-store');
    expect(res.headers['pragma']).toBe('no-cache');
    expect(res.headers['x-netpulse-server-id']).toBe('local-primary');
    expect(Buffer.isBuffer(res.body)).toBe(true);
    expect(res.body.byteLength).toBe(requestedSize);

    // Reject malformed and oversized download requests
    const badSize = await request(app).get('/api/speedtest/download?bytes=-100');
    expect(badSize.status).toBe(400);

    const hugeSize = await request(app).get(`/api/speedtest/download?bytes=${5 * 1024 * 1024}`);
    expect(hugeSize.status).toBe(400);
    expect(hugeSize.body.message).toContain('exceeds maximum allowed limit');
  });

  it('POST /api/speedtest/upload consumes binary data, returns exact server-confirmed receivedBytes, and never persists payloads', async () => {
    const payload = crypto.randomBytes(120 * 1024);

    const res = await request(app)
      .post('/api/speedtest/upload?serverId=local-primary')
      .set('Content-Type', 'application/octet-stream')
      .send(payload);

    expect(res.status).toBe(200);
    expect(res.headers['cache-control']).toContain('no-store');
    expect(res.headers['x-netpulse-server-id']).toBe('local-primary');
    expect(res.body).toMatchObject({
      status: 'ok',
      receivedBytes: payload.byteLength,
      serverId: 'local-primary',
      persisted: false,
      timestamp: expect.any(String),
    });
    expect(res.body.durationMs).toBeGreaterThan(0);
  });

  it('POST /api/speedtest/upload rejects oversized uploads with 413 Payload Too Large', async () => {
    const oversizedPayload = crypto.randomBytes(300 * 1024); // > 256 KB configured test cap

    const res = await request(app)
      .post('/api/speedtest/upload')
      .set('Content-Type', 'application/octet-stream')
      .send(oversizedPayload);

    expect(res.status).toBe(413);
    expect(res.body.status).toBe('error');
    expect(res.body.maxUploadBytes).toBe(256 * 1024);
    expect(app.locals.getSpeedTestStats()).toEqual({ activeDownloads: 0, activeUploads: 0 });
  });

  it('POST /api/speedtest/upload drains multi-chunk oversized buffers cleanly without ECONNRESET and resets activeUploads', async () => {
    const multiChunkOversized = crypto.randomBytes(1024 * 1024); // 1 MB > 256 KB limit

    const res = await request(app)
      .post('/api/speedtest/upload')
      .set('Content-Type', 'application/octet-stream')
      .send(multiChunkOversized);

    expect(res.status).toBe(413);
    expect(res.body.status).toBe('error');
    expect(res.body.maxUploadBytes).toBe(256 * 1024);
    expect(app.locals.getSpeedTestStats()).toEqual({ activeDownloads: 0, activeUploads: 0 });
  });

  it('enforces transfer rate limiting on speedtest endpoints', async () => {
    const strictApp = createApp({
      speedtest: {
        limits: { defaultDownloadBytes: 4096, maxDownloadBytes: 65536 },
        rateLimits: {
          transfer: { windowMs: 60_000, max: 2 },
        },
      },
    });

    const first = await request(strictApp).get('/api/speedtest/download?bytes=4096');
    const second = await request(strictApp).get('/api/speedtest/download?bytes=4096');
    const third = await request(strictApp).get('/api/speedtest/download?bytes=4096');

    expect(first.status).toBe(200);
    expect(second.status).toBe(200);
    expect(third.status).toBe(429);
    expect(third.body.status).toBe('error');
  });
});
