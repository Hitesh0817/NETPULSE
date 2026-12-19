// @vitest-environment node
import fs from 'fs';
import os from 'os';
import path from 'path';
import { describe, it, expect, afterEach } from 'vitest';
import request from 'supertest';
import { createApp } from '../../server/app.js';
import {
  env,
  parseAllowedOrigins,
  parseTrustProxy,
  redactSensitiveText,
  validateEnvironment,
} from '../../server/config/env.js';

describe('Phase 6.6 Production Readiness & Deployment Configuration', () => {
  const originalEnvState = {
    nodeEnv: env.nodeEnv,
    isProduction: env.isProduction,
    appUrl: env.appUrl,
    allowedOrigins: [...env.allowedOrigins],
    enableHsts: env.enableHsts,
    frameAncestors: [...env.frameAncestors],
    trustProxy: env.trustProxy,
  };

  const tempDirs = [];

  afterEach(() => {
    env.nodeEnv = originalEnvState.nodeEnv;
    env.isProduction = originalEnvState.isProduction;
    env.appUrl = originalEnvState.appUrl;
    env.allowedOrigins = [...originalEnvState.allowedOrigins];
    env.enableHsts = originalEnvState.enableHsts;
    env.frameAncestors = [...originalEnvState.frameAncestors];
    env.trustProxy = originalEnvState.trustProxy;

    while (tempDirs.length > 0) {
      fs.rmSync(tempDirs.pop(), { recursive: true, force: true });
    }
  });

  it('validates development vs production environment rules without leaking credentials', () => {
    // Development passes with defaults
    const devResult = validateEnvironment({ NODE_ENV: 'development' });
    expect(devResult.valid).toBe(true);
    expect(devResult.errors).toHaveLength(0);

    // Production without APP_URL or CORS_ORIGIN fails clearly
    const missingOriginResult = validateEnvironment({ NODE_ENV: 'production' });
    expect(missingOriginResult.valid).toBe(false);
    expect(missingOriginResult.errors.join(' ')).toMatch(/APP_URL.*CORS_ORIGIN/i);

    // Production rejects wildcard CORS
    const wildcardResult = validateEnvironment({
      NODE_ENV: 'production',
      APP_URL: 'https://netpulse.example.com',
      CORS_ORIGIN: '*',
    });
    expect(wildcardResult.valid).toBe(false);
    expect(wildcardResult.errors.join(' ')).toContain('wildcard');

    // Invalid PORT, TRUST_PROXY, and malformed MONGODB_URI fail validation cleanly
    const malformedResult = validateEnvironment({
      NODE_ENV: 'production',
      PORT: '99999',
      TRUST_PROXY: 'invalid',
      APP_URL: 'https://netpulse.example.com',
      MONGODB_URI: 'postgres://user:pass@db.example.com/netpulse',
    });
    expect(malformedResult.valid).toBe(false);
    expect(malformedResult.errors).toHaveLength(3);

    // Strict DB requirement flag enforces MONGODB_URI presence in production
    const strictDbMissing = validateEnvironment({
      NODE_ENV: 'production',
      APP_URL: 'https://netpulse.example.com',
      NETPULSE_REQUIRE_MONGODB: 'true',
    });
    expect(strictDbMissing.valid).toBe(false);
    expect(strictDbMissing.errors[0]).toContain('MONGODB_URI is required');

    // Valid production config passes cleanly with normalized trailing slashes
    const validProd = validateEnvironment({
      NODE_ENV: 'production',
      PORT: '3000',
      TRUST_PROXY: '1',
      APP_URL: 'https://netpulse.example.com/',
      CORS_ORIGIN: 'https://edge.example.com/',
      MONGODB_URI: 'mongodb+srv://netpulse_app:pass@cluster.mongodb.net/netpulse',
    });
    expect(validProd.valid).toBe(true);
    expect(validProd.errors).toHaveLength(0);
    expect(parseAllowedOrigins('https://edge.example.com/', 'https://netpulse.example.com/')).toEqual([
      'https://edge.example.com',
      'https://netpulse.example.com',
    ]);
    expect(parseTrustProxy('2')).toBe(2);
    expect(parseTrustProxy('false')).toBe(false);

    // Secret redaction masks MongoDB credentials and Google keys
    const redacted = redactSensitiveText(
      'mongodb+srv://admin:SecretPass123@cluster.mongodb.net/netpulse?key=AIzaSySecretTokenValue123'
    );
    expect(redacted).not.toContain('SecretPass123');
    expect(redacted).not.toContain('AIzaSySecretTokenValue123');
  });

  it('applies CSP, HTTPS-only HSTS, Frame protection, and Permissions-Policy appropriately in production vs development', async () => {
    const app = createApp();

    // Development omits CSP/HSTS/X-Frame-Options so Vite HMR & AI Studio iframe work seamlessly
    env.isProduction = false;
    const devRes = await request(app).get('/api/health');
    expect(devRes.status).toBe(200);
    expect(devRes.headers['content-security-policy']).toBeUndefined();
    expect(devRes.headers['strict-transport-security']).toBeUndefined();
    expect(devRes.headers['x-frame-options']).toBeUndefined();

    // Production over HTTP omits HSTS but enforces strict CSP, SAMEORIGIN, and Permissions-Policy
    env.isProduction = true;
    env.appUrl = 'http://localhost:3000';
    env.enableHsts = 'auto';
    const prodHttpRes = await request(app).get('/api/health');
    expect(prodHttpRes.status).toBe(200);
    expect(prodHttpRes.headers['strict-transport-security']).toBeUndefined();
    expect(prodHttpRes.headers['content-security-policy']).toContain("script-src 'self'");
    expect(prodHttpRes.headers['content-security-policy']).toContain("frame-ancestors 'self'");
    expect(prodHttpRes.headers['x-frame-options']).toBe('SAMEORIGIN');
    expect(prodHttpRes.headers['permissions-policy']).toContain('geolocation=()');

    // Production over HTTPS automatically enables HSTS
    env.appUrl = 'https://netpulse.example.com';
    const prodHttpsRes = await request(app).get('/api/health');
    expect(prodHttpsRes.headers['strict-transport-security']).toContain('max-age=31536000');
  });

  it('serves built SPA routes, immutable asset cache headers, and 404s for missing assets without intercepting /api/*', async () => {
    const tmpDist = fs.mkdtempSync(path.join(os.tmpdir(), 'netpulse-dist-'));
    tempDirs.push(tmpDist);
    fs.mkdirSync(path.join(tmpDist, 'assets'), { recursive: true });
    fs.writeFileSync(path.join(tmpDist, 'index.html'), '<!doctype html><html><body>NETPULSE</body></html>');
    fs.writeFileSync(path.join(tmpDist, 'assets', 'index-abc123.js'), 'console.log("netpulse");');
    fs.writeFileSync(path.join(tmpDist, 'assets', 'style-def456.css'), 'body { color: #fff; }');
    fs.writeFileSync(
      path.join(tmpDist, 'assets', 'us-xyz789.svg'),
      '<svg xmlns="http://www.w3.org/2000/svg"></svg>'
    );

    env.isProduction = true;
    env.appUrl = 'https://netpulse.example.com';
    env.allowedOrigins = ['https://netpulse.example.com'];

    const app = createApp({ frontendDistDir: tmpDist });

    // SPA routes serve index.html with revalidatable Cache-Control
    for (const spaPath of ['/', '/speedtest', '/history', '/about']) {
      const res = await request(app).get(spaPath);
      expect(res.status).toBe(200);
      expect(res.headers['content-type']).toContain('text/html');
      expect(res.headers['cache-control']).toContain('no-cache');
      expect(res.text).toContain('NETPULSE');
    }

    // Hashed assets keep immutable caching and accurate MIME types
    const jsAsset = await request(app).get('/assets/index-abc123.js');
    expect(jsAsset.status).toBe(200);
    expect(jsAsset.headers['cache-control']).toBe('public, max-age=31536000, immutable');
    expect(jsAsset.headers['content-type']).toMatch(/javascript/);

    const cssAsset = await request(app).get('/assets/style-def456.css');
    expect(cssAsset.status).toBe(200);
    expect(cssAsset.headers['cache-control']).toBe('public, max-age=31536000, immutable');
    expect(cssAsset.headers['content-type']).toContain('text/css');

    const svgAsset = await request(app).get('/assets/us-xyz789.svg');
    expect(svgAsset.status).toBe(200);
    expect(svgAsset.headers['content-type']).toContain('image/svg+xml');

    // Missing chunk returns 404 (never falls back to HTML index.html)
    const missingAsset = await request(app).get('/assets/stale-chunk-000.js');
    expect(missingAsset.status).toBe(404);

    // API endpoints and API 404s remain isolated from SPA fallback
    const apiHealth = await request(app).get('/api/health');
    expect(apiHealth.status).toBe(200);
    expect(apiHealth.body.service).toBe('NETPULSE API');

    const apiMissing = await request(app).get('/api/nonexistent');
    expect(apiMissing.status).toBe(404);
    expect(apiMissing.headers['content-type']).toContain('application/json');
  });

  it('supports comma-separated CORS_ORIGIN entries, rejects unapproved/opaque/malformed origins, allows empty origins, and applies TRUST_PROXY hops', async () => {
    env.isProduction = true;
    env.appUrl = 'https://primary.netpulse.test';
    env.allowedOrigins = parseAllowedOrigins(
      'https://edge-a.netpulse.test, https://edge-b.netpulse.test/',
      env.appUrl
    );

    const app = createApp({ trustProxy: parseTrustProxy('2') });
    app.get('/probe-ip', (req, res) => {
      res.status(200).json({ ip: req.ip });
    });

    // 1. Each permitted origin passes with matching Access-Control-Allow-Origin
    for (const permitted of [
      'https://edge-a.netpulse.test',
      'https://edge-b.netpulse.test',
      'https://primary.netpulse.test',
    ]) {
      const res = await request(app).get('/api/health').set('Origin', permitted);
      expect(res.status).toBe(200);
      expect(res.headers['access-control-allow-origin']).toBe(permitted);
    }

    // 2. Unapproved origin and opaque "null" origin are rejected with 403
    const unapproved = await request(app).get('/api/health').set('Origin', 'https://evil.example.net');
    expect(unapproved.status).toBe(403);
    expect(unapproved.body.stack).toBeUndefined();

    const opaqueNull = await request(app).get('/api/health').set('Origin', 'null');
    expect(opaqueNull.status).toBe(403);

    // 3. Omitted or empty Origin header succeeds (same-origin / server-to-server) without emitting wildcard "*"
    const omittedOrigin = await request(app).get('/api/health');
    expect(omittedOrigin.status).toBe(200);
    expect(omittedOrigin.headers['access-control-allow-origin']).not.toBe('*');

    const emptyOrigin = await request(app).get('/api/health').set('Origin', '');
    expect(emptyOrigin.status).toBe(200);
    expect(emptyOrigin.headers['access-control-allow-origin']).not.toBe('*');

    // 4. Malformed CORS_ORIGIN entries fail startup validation cleanly
    const malformedCors = validateEnvironment({
      NODE_ENV: 'production',
      APP_URL: 'https://primary.netpulse.test',
      CORS_ORIGIN: 'https://edge-a.netpulse.test, not-a-valid-origin, ftp://bad.example.com',
    });
    expect(malformedCors.valid).toBe(false);
    expect(malformedCors.errors.length).toBeGreaterThanOrEqual(2);

    // 5. TRUST_PROXY=2 resolves client IP across 2 proxy hops (client -> CDN -> LB -> Express)
    const twoHopRes = await request(app)
      .get('/probe-ip')
      .set('X-Forwarded-For', '198.51.100.7, 10.0.0.2');
    expect(twoHopRes.status).toBe(200);
    expect(twoHopRes.body.ip).toBe('198.51.100.7');

    // TRUST_PROXY=1 trusts only 1 hop (rightmost proxy entry)
    const oneHopApp = createApp({ trustProxy: parseTrustProxy('1') });
    oneHopApp.get('/probe-ip', (req, res) => {
      res.status(200).json({ ip: req.ip });
    });
    const oneHopRes = await request(oneHopApp)
      .get('/probe-ip')
      .set('X-Forwarded-For', '198.51.100.7, 10.0.0.2');
    expect(oneHopRes.status).toBe(200);
    expect(oneHopRes.body.ip).toBe('10.0.0.2');
  });
});
