// @vitest-environment node
import { describe, it, expect } from 'vitest';
import request from 'supertest';
import { createApp } from '../../server/app.js';

describe('Backend API — Phase 1 Foundation', () => {
  const app = createApp();

  it('GET /api/health returns 200 with no-cache headers, server node info, and database status', async () => {
    const response = await request(app).get('/api/health');

    expect(response.status).toBe(200);
    expect(response.headers['cache-control']).toContain('no-store');
    expect(response.headers['x-content-type-options']).toBe('nosniff');
    expect(response.headers['x-powered-by']).toBeUndefined();

    expect(response.body.status).toBe('ok');
    expect(response.body.service).toBe('NETPULSE API');
    expect(response.body.phase).toBe(1);
    expect(response.body.server).toMatchObject({
      id: expect.any(String),
      name: expect.any(String),
      location: expect.any(String),
      available: true,
      supportsPacketLoss: false,
    });
    expect(response.body.database).toMatchObject({
      configured: expect.any(Boolean),
      state: expect.any(String),
    });
  });

  it('returns 404 JSON for unknown /api/* endpoints', async () => {
    const response = await request(app).get('/api/unknown-route');

    expect(response.status).toBe(404);
    expect(response.body.status).toBe('error');
    expect(response.body.message).toContain('/api/unknown-route');
  });
});
