/// <reference path="../src/types/modules.d.ts" />
import assert from 'assert';
import http from 'http';
import crypto from 'crypto';
import app from '../src/app';
import mongoose from 'mongoose';
import connectDatabase from '../src/config/database';

interface ApiTestResult {
  name: string;
  passed: boolean;
  error?: string;
  durationMs: number;
}

const results: ApiTestResult[] = [];

async function runTest(name: string, fn: () => Promise<void> | void) {
  const start = Date.now();
  try {
    await fn();
    const durationMs = Date.now() - start;
    results.push({ name, passed: true, durationMs });
    console.log(`  \x1b[32m✔\x1b[0m ${name} (${durationMs}ms)`);
  } catch (err: any) {
    const durationMs = Date.now() - start;
    results.push({ name, passed: false, error: err.message, durationMs });
    console.log(`  \x1b[31m✖\x1b[0m ${name} (${durationMs}ms)`);
    console.log(`    \x1b[31m${err.message}\x1b[0m`);
  }
}

async function main() {
  console.log('\n======================================================');
  console.log('       SAFESTACK BACKEND API TEST SUITE (PHASE 10)    ');
  console.log('======================================================\n');

  // Connect to test database if not connected
  if (mongoose.connection.readyState !== 1) {
    try {
      await connectDatabase();
    } catch (dbErr: any) {
      console.warn('Database connection error in test runner:', dbErr.message);
    }
  }

  // Start ephemeral HTTP server on random port 0
  const server = http.createServer(app);
  await new Promise<void>((resolve) => server.listen(0, resolve));
  const address = server.address() as any;
  const baseUrl = `http://127.0.0.1:${address.port}`;

  try {
    // ------------------------------------------------------------------------
    // 1. Root & Health API Endpoints
    // ------------------------------------------------------------------------
    await runTest('API-01: Root endpoint returns version & documentation index', async () => {
      const res = await fetch(`${baseUrl}/`);
      assert.strictEqual(res.status, 200);
      const data: any = await res.json();
      assert.strictEqual(data.success, true);
      assert.strictEqual(data.message, 'SafeStack Backend API');
      assert.strictEqual(data.version, '1.0.0');
    });

    await runTest('API-02: Health check endpoint returns success status without JWT', async () => {
      // 1. Completely unauthenticated call (no Authorization header)
      const res = await fetch(`${baseUrl}/api/v1/health`);
      assert.strictEqual(res.status, 200);
      const data: any = await res.json();
      assert.strictEqual(data.success, true);
      assert.strictEqual(data.message, 'SafeStack API is running');
      assert.strictEqual(data.dependencies.database.status, 'connected');
      assert.ok(data.timestamp);
    });

    await runTest('API-02A: Health check /api/v1/health ignores invalid/expired JWT without 401', async () => {
      // 2. Call with invalid or expired Authorization header must still return 200 OK
      const res = await fetch(`${baseUrl}/api/v1/health`, {
        headers: { Authorization: 'Bearer expired-or-invalid-jwt-token' },
      });
      assert.strictEqual(res.status, 200, 'Health endpoint must never return 401 when invalid token provided');
      const data: any = await res.json();
      assert.strictEqual(data.success, true);
    });

    await runTest('API-02B: Root health check /health responds directly with 200 OK without redirect', async () => {
      // 3. Root alias /health responds directly without 307 redirect
      const res = await fetch(`${baseUrl}/health`, { redirect: 'manual' });
      assert.strictEqual(res.status, 200, '/health must respond with 200 directly');
      const data: any = await res.json();
      assert.strictEqual(data.success, true);
    });

    await runTest('API-03: API v1 root lists all primary route endpoints', async () => {
      const res = await fetch(`${baseUrl}/api/v1/`);
      assert.strictEqual(res.status, 200);
      const data: any = await res.json();
      assert.strictEqual(data.success, true);
      assert.ok(data.endpoints.projects);
      assert.ok(data.endpoints.scans);
      assert.ok(data.endpoints.fixes);
      assert.ok(data.endpoints.pullRequests);
    });

    // ------------------------------------------------------------------------
    // 2. Secret Hygiene in Integration Status
    // ------------------------------------------------------------------------
    await runTest('API-04: Integration status endpoint strictly redacts secret keys', async () => {
      const res = await fetch(`${baseUrl}/api/v1/integrations/status`);
      assert.strictEqual(res.status, 200);
      const data: any = await res.json();
      assert.strictEqual(data.success, true);
      assert.ok(typeof data.data.github.configured === 'boolean');
      assert.ok(typeof data.data.gemini.configured === 'boolean');

      const rawJson = JSON.stringify(data);
      assert.ok(!rawJson.includes('AIzaSy'), 'Must never leak Gemini API key in JSON');
      assert.ok(!rawJson.includes('ghp_'), 'Must never leak GitHub token in JSON');
    });

    // ------------------------------------------------------------------------
    // 3. Auth API Validation & Protection
    // ------------------------------------------------------------------------
    await runTest('API-05: Register rejects missing required fields (400 VALIDATION_ERROR)', async () => {
      const res = await fetch(`${baseUrl}/api/v1/auth/register`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name: 'Alice' }), // Missing email & password
      });
      assert.strictEqual(res.status, 400);
      const data: any = await res.json();
      assert.strictEqual(data.success, false);
      assert.strictEqual(data.error.code, 'VALIDATION_ERROR');
    });

    await runTest('API-06: Register rejects weak password under 6 chars (400 VALIDATION_ERROR)', async () => {
      const res = await fetch(`${baseUrl}/api/v1/auth/register`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name: 'Bob', email: 'bob@example.com', password: '123' }),
      });
      assert.strictEqual(res.status, 400);
      const data: any = await res.json();
      assert.strictEqual(data.success, false);
      assert.strictEqual(data.error.code, 'VALIDATION_ERROR');
    });

    await runTest('API-07: Login rejects missing credentials (400 VALIDATION_ERROR)', async () => {
      const res = await fetch(`${baseUrl}/api/v1/auth/login`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: 'bob@example.com' }), // Missing password
      });
      assert.strictEqual(res.status, 400);
      const data: any = await res.json();
      assert.strictEqual(data.success, false);
      assert.strictEqual(data.error.code, 'VALIDATION_ERROR');
    });

    await runTest('API-08: /api/v1/auth/me rejects unauthenticated request (401 UNAUTHORIZED)', async () => {
      const res = await fetch(`${baseUrl}/api/v1/auth/me`);
      assert.strictEqual(res.status, 401);
      const data: any = await res.json();
      assert.strictEqual(data.success, false);
      assert.strictEqual(data.error.code, 'UNAUTHORIZED');
    });

    await runTest('API-08B: Protected endpoint /api/v1/auth/me rejects invalid bearer token (401 UNAUTHORIZED)', async () => {
      const res = await fetch(`${baseUrl}/api/v1/auth/me`, {
        headers: { Authorization: 'Bearer totally-invalid-jwt-token' },
      });
      assert.strictEqual(res.status, 401);
      const data: any = await res.json();
      assert.strictEqual(data.success, false);
      assert.strictEqual(data.error.code, 'UNAUTHORIZED');
    });

    // ------------------------------------------------------------------------
    // 4. Input Validation & Error Handling on Core Endpoints
    // ------------------------------------------------------------------------
    await runTest('API-09: Projects upload rejects request with no file (400 NO_FILE)', async () => {
      const res = await fetch(`${baseUrl}/api/v1/projects/upload`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({}),
      });
      assert.strictEqual(res.status, 400);
      const data: any = await res.json();
      assert.strictEqual(data.success, false);
      assert.strictEqual(data.error.code, 'NO_FILE');
    });

    await runTest('API-10: Scans endpoint rejects missing projectId (400 VALIDATION_ERROR)', async () => {
      const res = await fetch(`${baseUrl}/api/v1/scans`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({}),
      });
      assert.strictEqual(res.status, 400);
      const data: any = await res.json();
      assert.strictEqual(data.success, false);
      assert.strictEqual(data.error.code, 'VALIDATION_ERROR');
    });

    await runTest('API-11: Fix endpoint rejects missing vulnerabilityId (400 VALIDATION_ERROR)', async () => {
      const res = await fetch(`${baseUrl}/api/v1/fixes`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ targetVersion: '1.2.3' }), // Missing vulnerabilityId
      });
      assert.strictEqual(res.status, 400);
      const data: any = await res.json();
      assert.strictEqual(data.success, false);
      assert.strictEqual(data.error.code, 'VALIDATION_ERROR');
    });

    await runTest('API-12: Pull Request endpoint rejects missing fixId (400 VALIDATION_ERROR)', async () => {
      const res = await fetch(`${baseUrl}/api/v1/pull-requests`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({}),
      });
      assert.strictEqual(res.status, 400);
      const data: any = await res.json();
      assert.strictEqual(data.success, false);
      assert.strictEqual(data.error.code, 'VALIDATION_ERROR');
    });

    // ------------------------------------------------------------------------
    // 5. Webhook Security Verification over HTTP
    // ------------------------------------------------------------------------
    await runTest('API-13: GitHub webhook rejects missing signature (401 INVALID_SIGNATURE)', async () => {
      const res = await fetch(`${baseUrl}/api/v1/webhooks/github`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-github-delivery': 'del-test-123',
          'x-github-event': 'ping',
        },
        body: JSON.stringify({ zen: 'Keep it logically awesome.' }),
      });
      assert.strictEqual(res.status, 401);
      const data: any = await res.json();
      assert.strictEqual(data.success, false);
      assert.strictEqual(data.error.code, 'INVALID_SIGNATURE');
    });

    await runTest('API-14: GitHub webhook rejects tampered signature (401 INVALID_SIGNATURE)', async () => {
      const res = await fetch(`${baseUrl}/api/v1/webhooks/github`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-hub-signature-256': 'sha256=invaliddeadbeef000000000000000000000000000000000000000000000000',
          'x-github-delivery': 'del-test-456',
          'x-github-event': 'pull_request',
        },
        body: JSON.stringify({ action: 'opened' }),
      });
      assert.strictEqual(res.status, 401);
      const data: any = await res.json();
      assert.strictEqual(data.success, false);
      assert.strictEqual(data.error.code, 'INVALID_SIGNATURE');
    });

    await runTest('API-15: GitHub webhook accepts valid HMAC signature for ping event', async () => {
      const secret = process.env.GITHUB_WEBHOOK_SECRET || 'safestack-webhook-secret';
      const bodyStr = JSON.stringify({ zen: 'Favor focus over features.', hook_id: 12345 });
      const validSig = 'sha256=' + crypto.createHmac('sha256', secret).update(bodyStr).digest('hex');

      const res = await fetch(`${baseUrl}/api/v1/webhooks/github`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-hub-signature-256': validSig,
          'x-github-delivery': `del-valid-ping-${Date.now()}`,
          'x-github-event': 'ping',
        },
        body: bodyStr,
      });
      assert.strictEqual(res.status, 200);
      const data: any = await res.json();
      assert.strictEqual(data.success, true);
      assert.strictEqual(data.message, 'pong');
    });

    // ------------------------------------------------------------------------
    // 6. Global 404 Route Handling & Rate Limiter Webhook Exemption
    // ------------------------------------------------------------------------
    await runTest('API-16: Undefined route returns structured 404 NOT_FOUND response', async () => {
      const res = await fetch(`${baseUrl}/api/v1/non-existent-endpoint-xyz`);
      assert.strictEqual(res.status, 404);
      const data: any = await res.json();
      assert.strictEqual(data.success, false);
      assert.strictEqual(data.error.code, 'NOT_FOUND');
    });

    await runTest('API-17: Webhooks bypass client request rate limiter', async () => {
      // Send webhook signature verification probe; should return 401 INVALID_SIGNATURE (handled by webhook router, not rate limited)
      const res = await fetch(`${baseUrl}/api/v1/webhooks/github`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({}),
      });
      assert.strictEqual(res.status, 401, 'Should reach webhook signature verifier without 429 rate limit');
      const data: any = await res.json();
      assert.strictEqual(data.error.code, 'INVALID_SIGNATURE');
    });
  } finally {
    // Graceful server shutdown
    await new Promise<void>((resolve) => server.close(() => resolve()));
    if (mongoose.connection.readyState !== 0) { await mongoose.disconnect(); }
  }

  // Summary
  console.log('\n======================================================');
  const passedCount = results.filter((r) => r.passed).length;
  const failedCount = results.filter((r) => !r.passed).length;
  console.log(`Results: ${passedCount} passed, ${failedCount} failed of ${results.length} total API tests`);
  console.log('======================================================\n');

  process.exit(failedCount > 0 ? 1 : 0);
}

main().catch((err) => {
  console.error('Fatal API test runner error:', err);
  process.exit(1);
});
