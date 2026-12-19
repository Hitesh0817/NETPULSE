import 'dotenv/config';

const parsePort = (value, fallback) => {
  const parsed = Number.parseInt(value, 10);
  return Number.isInteger(parsed) && parsed > 0 && parsed <= 65535 ? parsed : fallback;
};

const parsePositiveInt = (value, fallback, min, max) => {
  const parsed = Number.parseInt(value, 10);
  if (!Number.isInteger(parsed) || parsed < min || parsed > max) {
    return fallback;
  }
  return parsed;
};

export function parseTrustProxy(value, fallback = 1) {
  if (value === undefined || value === null || String(value).trim() === '') {
    return fallback;
  }
  const normalized = String(value).trim().toLowerCase();
  if (normalized === 'true') return true;
  if (normalized === 'false') return false;
  if (/^\d+$/.test(normalized)) {
    const hops = Number.parseInt(normalized, 10);
    if (hops >= 0 && hops <= 10) {
      return hops;
    }
  }
  return fallback;
}

const parseBoolean = (value, fallback = false) => {
  if (value === undefined || value === null || String(value).trim() === '') {
    return fallback;
  }
  const normalized = String(value).trim().toLowerCase();
  if (normalized === 'true' || normalized === '1' || normalized === 'yes') return true;
  if (normalized === 'false' || normalized === '0' || normalized === 'no') return false;
  return fallback;
};

const normalizeOriginEntry = (rawEntry) => {
  const trimmed = String(rawEntry || '').trim();
  if (!trimmed) return null;
  if (trimmed === '*') return '*';
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol === 'http:' || parsed.protocol === 'https:') {
      return parsed.origin;
    }
    return null;
  } catch {
    return null;
  }
};

export const parseAllowedOrigins = (corsOrigin, appUrl) => {
  const origins = new Set();

  if (corsOrigin) {
    String(corsOrigin)
      .split(',')
      .map(normalizeOriginEntry)
      .filter((origin) => origin && origin !== '*')
      .forEach((origin) => origins.add(origin));
  }

  if (appUrl) {
    const normalizedAppOrigin = normalizeOriginEntry(appUrl);
    if (normalizedAppOrigin && normalizedAppOrigin !== '*') {
      origins.add(normalizedAppOrigin);
    }
  }

  return Array.from(origins);
};

const parseOriginList = (rawList) => {
  if (!rawList) return [];
  return String(rawList)
    .split(',')
    .map(normalizeOriginEntry)
    .filter((origin) => origin && origin !== '*');
};

export function redactSensitiveText(message) {
  if (typeof message !== 'string') {
    return '';
  }
  return message
    .replace(/(mongodb(?:\+srv)?:\/\/)[^@\s]+@/gi, '$1***:***@')
    .replace(/([?&]key=)[^&\s]+/gi, '$1***')
    .replace(/AIza[0-9A-Za-z_-]{10,}/g, 'AIza***');
}

export const env = {
  nodeEnv: process.env.NODE_ENV || 'development',
  isProduction: process.env.NODE_ENV === 'production',
  port: parsePort(process.env.PORT, 3000),
  appUrl: (process.env.APP_URL || 'http://localhost:3000').trim(),
  mongodbUri: (process.env.MONGODB_URI || '').trim(),
  requireMongodb: parseBoolean(process.env.NETPULSE_REQUIRE_MONGODB, false),
  trustProxy: parseTrustProxy(process.env.TRUST_PROXY, 1),
  enableHsts: (process.env.NETPULSE_ENABLE_HSTS || 'auto').trim().toLowerCase(),
  frameAncestors: parseOriginList(process.env.NETPULSE_FRAME_ANCESTORS),
  allowedOrigins: parseAllowedOrigins(process.env.CORS_ORIGIN, process.env.APP_URL),
  serverNode: {
    id: (process.env.NETPULSE_SERVER_ID || 'local-primary').trim(),
    name: (process.env.NETPULSE_SERVER_NAME || 'Primary NETPULSE Node').trim(),
    location: (process.env.NETPULSE_SERVER_LOCATION || 'Application Host').trim(),
  },
  speedtest: {
    defaultDownloadBytes: parsePositiveInt(
      process.env.NETPULSE_DEFAULT_DOWNLOAD_BYTES,
      2 * 1024 * 1024, // 2 MB
      16 * 1024,
      25 * 1024 * 1024
    ),
    maxDownloadBytes: parsePositiveInt(
      process.env.NETPULSE_MAX_DOWNLOAD_BYTES,
      25 * 1024 * 1024, // 25 MB per single stream request
      64 * 1024,
      50 * 1024 * 1024
    ),
    maxUploadBytes: parsePositiveInt(
      process.env.NETPULSE_MAX_UPLOAD_BYTES,
      10 * 1024 * 1024, // 10 MB per single stream request
      64 * 1024,
      25 * 1024 * 1024
    ),
    maxStreamDurationMs: parsePositiveInt(
      process.env.NETPULSE_MAX_STREAM_DURATION_MS,
      30_000,
      2_000,
      60_000
    ),
    maxConcurrentDownloads: parsePositiveInt(
      process.env.NETPULSE_MAX_CONCURRENT_DOWNLOADS,
      32,
      4,
      128
    ),
    maxConcurrentUploads: parsePositiveInt(
      process.env.NETPULSE_MAX_CONCURRENT_UPLOADS,
      32,
      4,
      128
    ),
  },
  translation: {
    googleTranslateApiKey: (process.env.GOOGLE_TRANSLATE_API_KEY || '').trim(),
    geminiApiKey: (process.env.GEMINI_API_KEY || '').trim(),
    geminiModel: (process.env.NETPULSE_TRANSLATION_GEMINI_MODEL || 'gemini-3.5-flash-lite').trim(),
    cacheMaxEntries: parsePositiveInt(
      process.env.NETPULSE_TRANSLATION_CACHE_MAX,
      15000,
      500,
      100000
    ),
    requestTimeoutMs: parsePositiveInt(
      process.env.NETPULSE_TRANSLATION_TIMEOUT_MS,
      45000,
      3000,
      90000
    ),
  },
};

export function validateEnvironment(rawEnv = process.env) {
  const errors = [];
  const warnings = [];
  const nodeEnv = (rawEnv.NODE_ENV || 'development').trim();
  const isProd = nodeEnv === 'production';

  if (rawEnv.PORT !== undefined && String(rawEnv.PORT).trim() !== '') {
    const portNum = Number.parseInt(String(rawEnv.PORT).trim(), 10);
    if (!/^\d+$/.test(String(rawEnv.PORT).trim()) || portNum < 1 || portNum > 65535) {
      errors.push('PORT must be an integer between 1 and 65535.');
    }
  }

  if (rawEnv.TRUST_PROXY !== undefined && String(rawEnv.TRUST_PROXY).trim() !== '') {
    const tp = String(rawEnv.TRUST_PROXY).trim().toLowerCase();
    const isValidBool = tp === 'true' || tp === 'false';
    const isValidHops = /^\d+$/.test(tp) && Number.parseInt(tp, 10) >= 0 && Number.parseInt(tp, 10) <= 10;
    if (!isValidBool && !isValidHops) {
      errors.push('TRUST_PROXY must be "true", "false", or an integer hop count between 0 and 10.');
    }
  }

  const rawAppUrl = (rawEnv.APP_URL || '').trim();
  if (rawAppUrl) {
    const normalizedApp = normalizeOriginEntry(rawAppUrl);
    if (!normalizedApp || normalizedApp === '*') {
      errors.push('APP_URL must be a valid http:// or https:// URL.');
    }
  }

  const rawCors = (rawEnv.CORS_ORIGIN || '').trim();
  if (rawCors) {
    const entries = rawCors
      .split(',')
      .map((item) => item.trim())
      .filter(Boolean);

    for (const entry of entries) {
      if (entry === '*') {
        if (isProd) {
          errors.push('CORS_ORIGIN cannot contain wildcard "*" in production.');
        } else {
          warnings.push('CORS_ORIGIN contains wildcard "*"; use explicit origins in production.');
        }
        continue;
      }
      if (!normalizeOriginEntry(entry)) {
        errors.push(`CORS_ORIGIN contains an invalid origin URL: "${entry}".`);
      }
    }
  }

  const mongoUri = (rawEnv.MONGODB_URI || '').trim();
  if (mongoUri && !/^mongodb(?:\+srv)?:\/\//i.test(mongoUri)) {
    errors.push('MONGODB_URI must start with "mongodb://" or "mongodb+srv://".');
  }

  const requireMongo = parseBoolean(rawEnv.NETPULSE_REQUIRE_MONGODB, false);

  if (isProd) {
    const effectiveOrigins = parseAllowedOrigins(rawCors, rawAppUrl);
    if (effectiveOrigins.length === 0) {
      errors.push(
        'Missing required production origin configuration: set APP_URL and/or CORS_ORIGIN to an explicit http(s) origin.'
      );
    }

    if (requireMongo && !mongoUri) {
      errors.push('MONGODB_URI is required when NETPULSE_REQUIRE_MONGODB=true in production.');
    } else if (!mongoUri) {
      warnings.push(
        'MONGODB_URI is not set in production; NETPULSE will run in temporary browser Guest Mode.'
      );
    } else if (/^mongodb:\/\//i.test(mongoUri) && !/127\.0\.0\.1|localhost/i.test(mongoUri)) {
      warnings.push(
        'Production MONGODB_URI uses standard mongodb:// instead of mongodb+srv://; ensure TLS is explicitly enabled.'
      );
    }

    if (rawAppUrl && /^http:\/\//i.test(rawAppUrl) && !/127\.0\.0\.1|localhost/i.test(rawAppUrl)) {
      warnings.push(
        'Production APP_URL uses http://; configure HTTPS at the reverse proxy or hosting boundary before public launch.'
      );
    }
  }

  return {
    valid: errors.length === 0,
    nodeEnv,
    isProduction: isProd,
    errors,
    warnings,
  };
}
