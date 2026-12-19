import mongoose from 'mongoose';
import { createApp } from '../app.js';
import { env, redactSensitiveText } from '../config/env.js';
import { connectDatabase, disconnectDatabase, getDatabaseStatus } from '../config/database.js';

async function verifyMongoPersistence() {
  console.log('[NETPULSE] Checking MONGODB_URI configuration...');
  console.log(`[NETPULSE] Configured URI: ${env.mongodbUri ? redactSensitiveText(env.mongodbUri) : '(not set)'}`);

  if (!env.mongodbUri) {
    console.error('[NETPULSE] ERROR: MONGODB_URI is not configured.');
    process.exitCode = 1;
    return;
  }

  const connectionResult = await connectDatabase();
  const initialStatus = getDatabaseStatus();
  console.log('[NETPULSE] Database status:', JSON.stringify(initialStatus));

  if (!connectionResult.connected) {
    console.error(
      `[NETPULSE] FAILED: Could not connect to MongoDB (${connectionResult.error || connectionResult.reason}).`
    );
    process.exitCode = 1;
    return;
  }

  const activeDb = mongoose.connection.name;
  if (activeDb !== 'netpulse') {
    console.error(
      `[NETPULSE] SAFETY STOP: Expected database "netpulse" but connected to "${activeDb}". Aborting write.`
    );
    await disconnectDatabase();
    process.exitCode = 1;
    return;
  }

  const app = createApp();
  const server = await new Promise((resolve) => {
    const listener = app.listen(0, '127.0.0.1', () => resolve(listener));
  });

  const address = server.address();
  const baseUrl = `http://127.0.0.1:${address.port}`;
  let createdRecordId = null;

  try {
    const healthRes = await fetch(`${baseUrl}/api/health`);
    const healthBody = await healthRes.json();
    console.log(
      '[NETPULSE] GET /api/health ->',
      healthRes.status,
      JSON.stringify({
        database: healthBody.database,
        resultPersistence: healthBody.capabilities?.resultPersistence,
      })
    );

    const testPayload = {
      testId: `verify-mongo-${Date.now()}`,
      status: 'completed',
      downloadMbps: 142.85,
      uploadMbps: 48.32,
      pingMs: 11.4,
      jitterMs: 1.6,
      packetLossPercent: null,
      packetLossStatus: 'unavailable',
      peakDownloadMbps: 158.1,
      peakUploadMbps: 52.4,
      durationMs: 12400,
      server: {
        id: env.serverNode.id,
        name: env.serverNode.name,
        location: env.serverNode.location,
      },
      protocol: 'HTTP',
      uploadByteSource: 'server-confirmed',
      metadata: {
        downloadStreams: 4,
        uploadStreams: 3,
        pingSamples: 6,
        selectionMode: 'auto',
      },
      testedAt: new Date().toISOString(),
    };

    const createRes = await fetch(`${baseUrl}/api/results`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(testPayload),
    });
    const createBody = await createRes.json();
    if (createRes.status !== 201 || !createBody?.data?.id) {
      throw new Error(`POST /api/results failed (${createRes.status}): ${JSON.stringify(createBody)}`);
    }
    createdRecordId = createBody.data.id;
    console.log(
      `[NETPULSE] POST /api/results -> 201 Created (db: ${activeDb}, id: ${createdRecordId}, testId: ${createBody.data.testId})`
    );

    const getByIdRes = await fetch(`${baseUrl}/api/results/${createdRecordId}`);
    const getByIdBody = await getByIdRes.json();
    if (getByIdRes.status !== 200 || getByIdBody?.data?.testId !== testPayload.testId) {
      throw new Error(
        `GET /api/results/${createdRecordId} verification failed: ${JSON.stringify(getByIdBody)}`
      );
    }
    console.log(
      `[NETPULSE] GET /api/results/${createdRecordId} -> 200 Retrieved (downloadMbps: ${getByIdBody.data.downloadMbps})`
    );

    const listRes = await fetch(`${baseUrl}/api/results?page=1&limit=5`);
    const listBody = await listRes.json();
    const foundInList = Array.isArray(listBody?.data)
      ? listBody.data.some((entry) => entry.id === createdRecordId)
      : false;
    if (listRes.status !== 200 || !foundInList) {
      throw new Error(`GET /api/results list verification failed: ${JSON.stringify(listBody)}`);
    }
    console.log(
      `[NETPULSE] GET /api/results -> 200 Verified record in paginated history (totalCount: ${listBody.pagination?.totalCount})`
    );

    const deleteRes = await fetch(`${baseUrl}/api/results/${createdRecordId}`, {
      method: 'DELETE',
    });
    if (deleteRes.status !== 200) {
      throw new Error(`DELETE /api/results/${createdRecordId} cleanup failed (${deleteRes.status})`);
    }
    createdRecordId = null;
    console.log('[NETPULSE] DELETE cleanup completed cleanly.');
    console.log('[NETPULSE] SUCCESS: MongoDB "netpulse" connection and Express persistence verified.');
  } finally {
    if (createdRecordId) {
      await fetch(`${baseUrl}/api/results/${createdRecordId}`, { method: 'DELETE' }).catch(() => {});
    }
    await new Promise((resolve) => server.close(resolve));
    await disconnectDatabase();
  }
}

verifyMongoPersistence().catch(async (error) => {
  console.error('[NETPULSE] Verification error:', error?.message || error);
  await disconnectDatabase().catch(() => {});
  process.exitCode = 1;
});
