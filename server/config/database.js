import mongoose from 'mongoose';
import { env } from './env.js';

const READY_STATE_LABELS = {
  0: 'disconnected',
  1: 'connected',
  2: 'connecting',
  3: 'disconnecting',
};

let lastConnectionError = null;
let pendingConnectPromise = null;
let listenersRegistered = false;
let reconnectTimer = null;
let monitorStopped = false;

function redactMongoCredentials(message) {
  if (typeof message !== 'string') {
    return '';
  }
  return message.replace(/(mongodb(?:\+srv)?:\/\/)[^@\s]+@/gi, '$1***:***@');
}

function extractDatabaseName(uri) {
  if (typeof uri !== 'string' || !uri.trim()) {
    return null;
  }
  try {
    const parsed = new URL(uri.trim());
    const dbPath = parsed.pathname.replace(/^\/+/, '').trim();
    return dbPath || null;
  } catch {
    return null;
  }
}

function registerConnectionListeners() {
  if (listenersRegistered || typeof mongoose?.connection?.on !== 'function') {
    return;
  }
  listenersRegistered = true;

  mongoose.connection.on('connected', () => {
    lastConnectionError = null;
  });

  mongoose.connection.on('reconnected', () => {
    lastConnectionError = null;
    console.log('[NETPULSE] MongoDB connection restored.');
  });

  mongoose.connection.on('disconnected', () => {
    if (!lastConnectionError && env.mongodbUri) {
      lastConnectionError = 'MongoDB connection was disconnected.';
    }
  });

  mongoose.connection.on('error', (error) => {
    const safeMessage = redactMongoCredentials(
      error?.message || 'MongoDB connection unavailable.'
    );
    lastConnectionError = safeMessage;
  });
}

export function getDatabaseStatus() {
  if (!env.mongodbUri) {
    return {
      configured: false,
      state: 'not_configured',
      readyState: 0,
      databaseName: null,
      message:
        'MONGODB_URI is not configured yet. Configure it in server environment variables to enable MongoDB persistence.',
    };
  }

  const readyState = mongoose.connection.readyState;
  const state = READY_STATE_LABELS[readyState] || 'disconnected';
  const databaseName =
    (readyState === 1 && mongoose.connection.name) ||
    extractDatabaseName(env.mongodbUri) ||
    'netpulse';

  const publicErrorMessage = env.isProduction
    ? 'MongoDB connection is currently unavailable.'
    : lastConnectionError;

  return {
    configured: true,
    state,
    readyState,
    databaseName,
    ...(lastConnectionError && readyState !== 1 ? { message: publicErrorMessage } : {}),
  };
}

export async function connectDatabase({ silent = false } = {}) {
  if (!env.mongodbUri) {
    lastConnectionError = null;
    return { connected: false, reason: 'not_configured' };
  }

  registerConnectionListeners();

  if (mongoose.connection.readyState === 1) {
    lastConnectionError = null;
    return {
      connected: true,
      reason: 'already_connected',
      databaseName: mongoose.connection.name,
    };
  }

  if (pendingConnectPromise) {
    return pendingConnectPromise;
  }

  const configuredDbName = extractDatabaseName(env.mongodbUri);

  pendingConnectPromise = (async () => {
    try {
      await mongoose.connect(env.mongodbUri, {
        serverSelectionTimeoutMS: 5000,
        connectTimeoutMS: 5000,
        socketTimeoutMS: 15000,
        maxPoolSize: 10,
        ...(configuredDbName ? {} : { dbName: 'netpulse' }),
      });
      lastConnectionError = null;
      const activeDbName = mongoose.connection.name || configuredDbName || 'netpulse';
      console.log(`[NETPULSE] MongoDB connected (database: ${activeDbName})`);
      return {
        connected: true,
        reason: 'connected',
        databaseName: activeDbName,
      };
    } catch (error) {
      lastConnectionError = redactMongoCredentials(
        error?.message || 'Unable to connect to MongoDB instance.'
      );
      if (!silent) {
        console.warn(`[NETPULSE] MongoDB connection unavailable: ${lastConnectionError}`);
      }
      return { connected: false, reason: 'connection_failed', error: lastConnectionError };
    } finally {
      pendingConnectPromise = null;
    }
  })();

  return pendingConnectPromise;
}

export function startReconnectMonitor(initialIntervalMs = 30_000) {
  if (!env.mongodbUri || reconnectTimer) {
    return;
  }

  monitorStopped = false;
  const baseDelayMs = Math.max(5000, initialIntervalMs);
  const maxDelayMs = 300_000;
  let currentDelayMs = baseDelayMs;

  const scheduleNext = () => {
    if (monitorStopped || !env.mongodbUri) {
      return;
    }

    reconnectTimer = setTimeout(async () => {
      reconnectTimer = null;
      if (monitorStopped || !env.mongodbUri) {
        return;
      }

      if (mongoose.connection.readyState === 0 && !pendingConnectPromise) {
        const result = await connectDatabase({ silent: true }).catch(() => ({ connected: false }));
        if (monitorStopped) {
          return;
        }
        currentDelayMs = result?.connected
          ? baseDelayMs
          : Math.min(maxDelayMs, currentDelayMs * 2);
      } else if (mongoose.connection.readyState === 1) {
        currentDelayMs = baseDelayMs;
      }

      scheduleNext();
    }, currentDelayMs);

    if (typeof reconnectTimer.unref === 'function') {
      reconnectTimer.unref();
    }
  };

  scheduleNext();
}

export function stopReconnectMonitor() {
  monitorStopped = true;
  if (reconnectTimer) {
    clearTimeout(reconnectTimer);
    reconnectTimer = null;
  }
}

export async function disconnectDatabase() {
  stopReconnectMonitor();
  if (pendingConnectPromise) {
    await pendingConnectPromise.catch(() => {});
  }
  if (mongoose.connection.readyState !== 0) {
    await mongoose.disconnect();
  }
}
