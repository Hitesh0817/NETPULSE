import cors from 'cors';
import helmet from 'helmet';
import { rateLimit } from 'express-rate-limit';
import { env } from '../config/env.js';

function resolveHstsConfig() {
  if (!env.isProduction) {
    return false;
  }
  if (env.enableHsts === 'false' || env.enableHsts === '0') {
    return false;
  }
  if (env.enableHsts === 'true' || env.enableHsts === '1') {
    return { maxAge: 31_536_000, includeSubDomains: true };
  }
  // Auto mode enables HSTS strictly when APP_URL is configured for HTTPS
  if (env.appUrl.toLowerCase().startsWith('https://')) {
    return { maxAge: 31_536_000, includeSubDomains: true };
  }
  return false;
}

function resolveProductionCspDirectives() {
  const frameAncestors =
    env.frameAncestors.length > 0 ? ["'self'", ...env.frameAncestors] : ["'self'"];

  return {
    defaultSrc: ["'self'"],
    scriptSrc: ["'self'"],
    styleSrc: ["'self'", "'unsafe-inline'", 'https://fonts.googleapis.com'],
    fontSrc: ["'self'", 'https://fonts.gstatic.com', 'data:'],
    imgSrc: ["'self'", 'data:', 'blob:'],
    connectSrc: ["'self'", ...env.allowedOrigins],
    objectSrc: ["'none'"],
    baseUri: ["'self'"],
    formAction: ["'self'"],
    frameAncestors,
  };
}

export function createHelmetMiddleware() {
  const devHelmet = helmet({
    contentSecurityPolicy: false,
    strictTransportSecurity: false,
    frameguard: false,
    crossOriginResourcePolicy: { policy: 'cross-origin' },
    referrerPolicy: { policy: 'strict-origin-when-cross-origin' },
  });

  let cachedProdKey = null;
  let cachedProdHelmet = null;

  return (req, res, next) => {
    if (!env.isProduction) {
      return devHelmet(req, res, next);
    }

    const hstsConfig = resolveHstsConfig();
    const allowConfiguredIframe = env.frameAncestors.length > 0;
    const corpPolicy = env.allowedOrigins.length > 1 ? 'cross-origin' : 'same-origin';
    const cacheKey = JSON.stringify([
      Boolean(hstsConfig),
      env.frameAncestors,
      env.allowedOrigins,
      corpPolicy,
    ]);

    if (!cachedProdHelmet || cachedProdKey !== cacheKey) {
      cachedProdKey = cacheKey;
      cachedProdHelmet = helmet({
        contentSecurityPolicy: {
          directives: resolveProductionCspDirectives(),
        },
        strictTransportSecurity: hstsConfig,
        frameguard: allowConfiguredIframe ? false : { action: 'sameorigin' },
        crossOriginResourcePolicy: { policy: corpPolicy },
        referrerPolicy: { policy: 'strict-origin-when-cross-origin' },
      });
    }

    res.setHeader(
      'Permissions-Policy',
      'camera=(), microphone=(), geolocation=(), payment=(), usb=()'
    );

    return cachedProdHelmet(req, res, next);
  };
}

export function createCorsMiddleware() {
  return cors({
    origin(origin, callback) {
      // Allow same-origin / server-to-server requests without an Origin header
      if (!origin) {
        return callback(null, true);
      }

      if (!env.isProduction) {
        return callback(null, true);
      }

      if (env.allowedOrigins.includes(origin)) {
        return callback(null, true);
      }

      return callback(new Error('Origin not allowed by CORS policy'));
    },
    methods: ['GET', 'POST', 'DELETE', 'OPTIONS'],
    allowedHeaders: ['Content-Type', 'Accept', 'X-Requested-With', 'Cache-Control', 'X-Confirm-Clear'],
    exposedHeaders: ['X-Netpulse-Server-Id', 'Content-Length'],
    credentials: false,
    maxAge: 600,
  });
}

export function createApiRateLimiter(overrides = {}) {
  return rateLimit({
    windowMs: overrides.windowMs ?? 60 * 1000,
    max: overrides.max ?? 120,
    standardHeaders: true,
    legacyHeaders: false,
    message: {
      status: 'error',
      message: 'Too many requests. Please wait a moment before trying again.',
    },
  });
}

export function createSpeedTestPingRateLimiter(overrides = {}) {
  return rateLimit({
    windowMs: overrides.windowMs ?? 60 * 1000,
    max: overrides.max ?? 300,
    standardHeaders: true,
    legacyHeaders: false,
    message: {
      status: 'error',
      message: 'Ping rate limit exceeded. Please wait briefly before retrying.',
    },
  });
}

export function createSpeedTestTransferRateLimiter(overrides = {}) {
  return rateLimit({
    windowMs: overrides.windowMs ?? 60 * 1000,
    max: overrides.max ?? 120,
    standardHeaders: true,
    legacyHeaders: false,
    message: {
      status: 'error',
      message: 'Speed test transfer rate limit exceeded. Please wait before starting another test.',
    },
  });
}

export function createTranslationRateLimiter(overrides = {}) {
  return rateLimit({
    windowMs: overrides.windowMs ?? 60 * 1000,
    max: overrides.max ?? 90,
    standardHeaders: true,
    legacyHeaders: false,
    message: {
      status: 'error',
      code: 'TRANSLATION_RATE_LIMITED',
      message: 'Too many translation requests. Please wait briefly before switching languages again.',
    },
  });
}

export function applyNoCacheHeaders(res) {
  res.setHeader(
    'Cache-Control',
    'no-store, no-cache, must-revalidate, proxy-revalidate, no-transform, max-age=0'
  );
  res.setHeader('Pragma', 'no-cache');
  res.setHeader('Expires', '0');
  res.setHeader('Surrogate-Control', 'no-store');
}
