// @vitest-environment node
import { describe, it, expect, beforeEach } from 'vitest';
import request from 'supertest';
import mongoose from 'mongoose';
import { createApp } from '../../server/app.js';
import { SpeedTestResult } from '../../server/models/SpeedTestResult.js';
import { CLEAR_HISTORY_CONFIRMATION_TOKEN } from '../../server/validators/resultValidator.js';

/**
 * In-memory Mongoose-compatible model mock used when a live MongoDB server is not configured.
 */
function createMockSpeedTestResultModel() {
  const store = [];

  return {
    _store: store,

    async create(payload) {
      if (payload.testId && store.some((doc) => doc.testId === payload.testId)) {
        const duplicateErr = new Error('E11000 duplicate key error');
        duplicateErr.code = 11000;
        throw duplicateErr;
      }

      const now = new Date();
      const doc = {
        ...payload,
        _id: new mongoose.Types.ObjectId(),
        testedAt: payload.testedAt instanceof Date ? payload.testedAt : new Date(payload.testedAt),
        createdAt: now,
        updatedAt: now,
      };
      store.push(doc);
      return doc;
    },

    async findOne(query) {
      if (query?.testId) {
        return store.find((doc) => doc.testId === query.testId) || null;
      }
      return null;
    },

    find() {
      let result = [...store];
      const chain = {
        sort(sortSpec) {
          if (sortSpec?.testedAt === -1) {
            result.sort((a, b) => {
              const diff = b.testedAt.getTime() - a.testedAt.getTime();
              if (diff !== 0) return diff;
              return String(b._id).localeCompare(String(a._id));
            });
          }
          return chain;
        },
        skip(count) {
          result = result.slice(count);
          return chain;
        },
        limit(count) {
          result = result.slice(0, count);
          return Promise.resolve(result);
        },
      };
      return chain;
    },

    async countDocuments() {
      return store.length;
    },

    async findById(id) {
      return store.find((doc) => String(doc._id) === String(id)) || null;
    },

    async findByIdAndDelete(id) {
      const idx = store.findIndex((doc) => String(doc._id) === String(id));
      if (idx === -1) return null;
      const [removed] = store.splice(idx, 1);
      return removed;
    },

    async deleteMany() {
      const count = store.length;
      store.length = 0;
      return { deletedCount: count };
    },
  };
}

function buildValidPayload(overrides = {}) {
  return {
    testId: `test-${Math.random().toString(36).slice(2, 12)}`,
    status: 'completed',
    downloadMbps: 184.52,
    uploadMbps: 62.14,
    pingMs: 14.3,
    jitterMs: 2.1,
    packetLossPercent: null,
    packetLossStatus: 'unavailable',
    peakDownloadMbps: 210.4,
    peakUploadMbps: 71.8,
    durationMs: 12450,
    server: {
      id: 'local-primary',
      name: 'Primary NETPULSE Node',
      location: 'Application Host',
    },
    testedAt: '2026-12-15T12:00:00.000Z',
    protocol: 'HTTP',
    uploadByteSource: 'server-confirmed',
    metadata: {
      selectionMode: 'auto',
    },
    ...overrides,
  };
}

describe('Phase 5 Backend — /api/results (Mocked Mongoose Model)', () => {
  let mockModel;
  let app;

  beforeEach(() => {
    mockModel = createMockSpeedTestResultModel();
    app = createApp({
      results: {
        model: mockModel,
        isDatabaseConnected: () => true,
      },
    });
  });

  it('saves a valid completed test result via POST /api/results and returns serialized record with ID', async () => {
    const payload = buildValidPayload({ testId: 'valid-save-001' });
    const res = await request(app).post('/api/results').send(payload);

    expect(res.status).toBe(201);
    expect(res.body.status).toBe('ok');
    expect(res.body.persistent).toBe(true);
    expect(res.body.duplicate).toBe(false);
    expect(res.body.data.id).toMatch(/^[0-9a-f]{24}$/);
    expect(res.body.data.testId).toBe('valid-save-001');
    expect(res.body.data.downloadMbps).toBe(184.52);
    expect(res.body.data.uploadMbps).toBe(62.14);
    expect(res.body.data.pingMs).toBe(14.3);
    expect(res.body.data.jitterMs).toBe(2.1);
    expect(res.body.data.packetLossPercent).toBeNull();
    expect(res.body.data.server.id).toBe('local-primary');
    expect(res.headers['cache-control']).toContain('no-store');
  });

  it('prevents duplicate saves for the same testId via idempotent lookup', async () => {
    const payload = buildValidPayload({ testId: 'dedupe-test-999' });

    const first = await request(app).post('/api/results').send(payload);
    expect(first.status).toBe(201);
    expect(first.body.duplicate).toBe(false);

    const second = await request(app).post('/api/results').send(payload);
    expect(second.status).toBe(200);
    expect(second.body.duplicate).toBe(true);
    expect(second.body.data.id).toBe(first.body.data.id);
    expect(mockModel._store).toHaveLength(1);
  });

  it('rejects negative metrics, cancelled/failed tests, and NoSQL operator injection payloads', async () => {
    const negativeRes = await request(app)
      .post('/api/results')
      .send(buildValidPayload({ downloadMbps: -5 }));
    expect(negativeRes.status).toBe(400);
    expect(negativeRes.body.code).toBe('VALIDATION_ERROR');

    const cancelledRes = await request(app)
      .post('/api/results')
      .send(buildValidPayload({ status: 'cancelled' }));
    expect(cancelledRes.status).toBe(400);
    expect(cancelledRes.body.message).toMatch(/cancelled or failed/i);

    const failedRes = await request(app)
      .post('/api/results')
      .send(buildValidPayload({ status: 'error' }));
    expect(failedRes.status).toBe(400);

    const injectionRes = await request(app)
      .post('/api/results')
      .send({
        ...buildValidPayload(),
        server: { id: 'local-primary', $gt: '' },
      });
    expect(injectionRes.status).toBe(400);
    expect(injectionRes.body.code).toBe('VALIDATION_ERROR');

    expect(mockModel._store).toHaveLength(0);
  });

  it('returns paginated history sorted newest first via GET /api/results', async () => {
    await request(app)
      .post('/api/results')
      .send(buildValidPayload({ testId: 't-1', downloadMbps: 100, testedAt: '2026-12-15T10:00:00.000Z' }));
    await request(app)
      .post('/api/results')
      .send(buildValidPayload({ testId: 't-2', downloadMbps: 150, testedAt: '2026-12-15T11:00:00.000Z' }));
    await request(app)
      .post('/api/results')
      .send(buildValidPayload({ testId: 't-3', downloadMbps: 200, testedAt: '2026-12-15T12:00:00.000Z' }));

    const page1 = await request(app).get('/api/results?page=1&limit=2');
    expect(page1.status).toBe(200);
    expect(page1.body.data).toHaveLength(2);
    expect(page1.body.data[0].testId).toBe('t-3');
    expect(page1.body.data[1].testId).toBe('t-2');
    expect(page1.body.pagination).toEqual({
      page: 1,
      limit: 2,
      totalCount: 3,
      totalPages: 2,
      hasNextPage: true,
      hasPrevPage: false,
    });

    const page2 = await request(app).get('/api/results?page=2&limit=2');
    expect(page2.status).toBe(200);
    expect(page2.body.data).toHaveLength(1);
    expect(page2.body.data[0].testId).toBe('t-1');
    expect(page2.body.pagination.hasNextPage).toBe(false);
    expect(page2.body.pagination.hasPrevPage).toBe(true);

    const invalidQuery = await request(app).get('/api/results?page=0&limit=500');
    expect(invalidQuery.status).toBe(400);
  });

  it('fetches and deletes individual records by ID and validates ObjectIds', async () => {
    const created = await request(app)
      .post('/api/results')
      .send(buildValidPayload({ testId: 'single-item-1' }));
    const recordId = created.body.data.id;

    const getRes = await request(app).get(`/api/results/${recordId}`);
    expect(getRes.status).toBe(200);
    expect(getRes.body.data.id).toBe(recordId);

    const invalidIdRes = await request(app).get('/api/results/not-an-object-id');
    expect(invalidIdRes.status).toBe(400);
    expect(invalidIdRes.body.code).toBe('INVALID_ID');

    const delRes = await request(app).delete(`/api/results/${recordId}`);
    expect(delRes.status).toBe(200);
    expect(delRes.body.deletedId).toBe(recordId);

    const missingRes = await request(app).get(`/api/results/${recordId}`);
    expect(missingRes.status).toBe(404);
    expect(missingRes.body.code).toBe('NOT_FOUND');
  });

  it('blocks DELETE /api/results without confirmation safeguard and clears when confirmed', async () => {
    await request(app).post('/api/results').send(buildValidPayload({ testId: 'clear-1' }));
    await request(app).post('/api/results').send(buildValidPayload({ testId: 'clear-2' }));

    const blocked = await request(app).delete('/api/results');
    expect(blocked.status).toBe(400);
    expect(blocked.body.code).toBe('CONFIRMATION_REQUIRED');
    expect(mockModel._store).toHaveLength(2);

    const cleared = await request(app)
      .delete('/api/results')
      .set('X-Confirm-Clear', CLEAR_HISTORY_CONFIRMATION_TOKEN);
    expect(cleared.status).toBe(200);
    expect(cleared.body.deletedCount).toBe(2);
    expect(mockModel._store).toHaveLength(0);
  });

  it('returns 503 DATABASE_UNAVAILABLE honestly when MongoDB is disconnected or unconfigured', async () => {
    const disconnectedApp = createApp({
      results: {
        model: mockModel,
        isDatabaseConnected: () => false,
      },
    });

    const postRes = await request(disconnectedApp).post('/api/results').send(buildValidPayload());
    expect(postRes.status).toBe(503);
    expect(postRes.body.code).toBe('DATABASE_UNAVAILABLE');
    expect(postRes.body.persistent).toBe(false);

    const listRes = await request(disconnectedApp).get('/api/results');
    expect(listRes.status).toBe(503);
    expect(listRes.body.code).toBe('DATABASE_UNAVAILABLE');

    const clearRes = await request(disconnectedApp)
      .delete('/api/results')
      .set('X-Confirm-Clear', CLEAR_HISTORY_CONFIRMATION_TOKEN);
    expect(clearRes.status).toBe(503);
    expect(clearRes.body.code).toBe('DATABASE_UNAVAILABLE');
  });
});

// Conditional real MongoDB integration test (executes only if TEST_MONGODB_URI is provided)
describe.skipIf(!process.env.TEST_MONGODB_URI)(
  'Phase 5 Backend — Live MongoDB Integration',
  () => {
    it('persists and retrieves a SpeedTestResult document from a real MongoDB instance', async () => {
      await mongoose.connect(process.env.TEST_MONGODB_URI);
      try {
        const liveApp = createApp({
          results: {
            model: SpeedTestResult,
            isDatabaseConnected: () => mongoose.connection.readyState === 1,
          },
        });

        const payload = buildValidPayload({ testId: `live-mongo-${Date.now()}` });
        const created = await request(liveApp).post('/api/results').send(payload);
        expect(created.status).toBe(201);

        const fetched = await request(liveApp).get(`/api/results/${created.body.data.id}`);
        expect(fetched.status).toBe(200);
        expect(fetched.body.data.testId).toBe(payload.testId);

        await request(liveApp).delete(`/api/results/${created.body.data.id}`);
      } finally {
        await mongoose.disconnect();
      }
    });
  }
);
