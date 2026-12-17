const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
const { gw, loginDemo } = require('../helpers/http');

const IP = '10.200.1.1';

describe('Integration: API Gateway, Routing, Discovery & Security (TC-GW)', () => {
  it('TC-GW-001 & 005: GET /health returns 200 UP for all 6 services, propagates x-request-id and exposes CORS header', async () => {
    const customId = 'test-req-gw-001';
    const res = await gw('GET', '/health', {
      clientIp: IP,
      headers: { Origin: 'http://localhost:3000', 'x-request-id': customId },
    });
    assert.equal(res.status, 200);
    assert.equal(res.data.gateway, 'UP');
    assert.equal(res.data.services.length, 6);
    assert.ok(res.data.services.every((s) => s.status === 'UP'));
    assert.equal(res.headers.get('x-request-id'), customId);
    assert.match(res.headers.get('access-control-expose-headers') || '', /x-request-id/i);
  });

  it('TC-GW-003 & 004: aggregates OpenAPI specs for all 6 services with rewritten /api server and 404s unknown', async () => {
    const services = [
      'auth-service',
      'restaurant-service',
      'order-service',
      'payment-service',
      'delivery-service',
      'notification-service',
    ];
    for (const svc of services) {
      const res = await gw('GET', `/docs/specs/${svc}`, { clientIp: IP });
      assert.equal(res.status, 200, `Expected 200 for ${svc}`);
      assert.ok(res.data?.openapi);
      assert.equal(res.data.servers?.[0]?.url, '/api');
    }
    const unknown = await gw('GET', '/docs/specs/non-existent-service', { clientIp: IP });
    assert.equal(unknown.status, 404);
  });

  it('TC-GW-008 & 016: blocks identity header spoofing and non-Bearer Authorization schemes', async () => {
    const spoofMe = await gw('GET', '/api/users/me', {
      clientIp: IP,
      headers: {
        'x-user-id': '00000000-0000-4000-8000-000000000001',
        'x-user-role': 'admin',
      },
    });
    assert.equal(spoofMe.status, 401);

    // Spoofing admin on public GET /api/restaurants?status=pending must NOT leak pending restaurants
    const spoofPublic = await gw('GET', '/api/restaurants?status=pending', {
      clientIp: IP,
      headers: {
        'x-user-id': '00000000-0000-4000-8000-000000000001',
        'x-user-role': 'admin',
      },
    });
    assert.equal(spoofPublic.status, 200);
    assert.ok(spoofPublic.data.items.every((r) => r.status === 'approved'));

    const basicAuth = await gw('GET', '/api/users/me', {
      clientIp: IP,
      headers: { Authorization: 'Basic YWRtaW46MTIzNDU2' },
    });
    assert.equal(basicAuth.status, 401);
  });

  it('TC-GW-009 & 012: blocks /internal/* access, path traversal, and partial-segment prefix collisions', async () => {
    const loginRes = await loginDemo('customer@food.local', '123456', {}, IP);
    const token = loginRes.data.accessToken;

    const r1 = await gw('GET', '/internal/users/00000000-0000-4000-8000-000000000001', { token, clientIp: IP });
    assert.equal(r1.status, 404);

    const r2 = await gw('GET', '/api/internal/users/00000000-0000-4000-8000-000000000001', { token, clientIp: IP });
    assert.equal(r2.status, 404);

    const r3 = await gw('GET', '/api/auth/../internal/users/00000000-0000-4000-8000-000000000001', {
      token,
      clientIp: IP,
    });
    assert.ok([401, 404].includes(r3.status));

    const collision = await gw('GET', '/api/authz/check', { token, clientIp: IP });
    assert.equal(collision.status, 404);
  });

  it('TC-GW-010 [REL-09]: public route with bad token returns 401, and GET /api/restaurants/mine is blocked directly by Gateway', async () => {
    const badPublic = await gw('GET', '/api/restaurants', {
      token: 'eyJhbGciOiJIUzI1NiJ9.bad.sig',
      clientIp: IP,
    });
    assert.equal(badPublic.status, 401);
    assert.equal(badPublic.data.error.message, 'Invalid token');

    const mineNoToken = await gw('GET', '/api/restaurants/mine', { clientIp: IP });
    assert.equal(mineNoToken.status, 401);
    assert.equal(mineNoToken.data.error.message, 'Authentication required');
  });

  it('TC-GW-011 [SEC-01]: blocks scoped roleSelectionToken from being used as Bearer access token on Gateway', async () => {
    const promptRes = await loginDemo('owner-customer@food.local', '123456', { selectRolePrompt: true }, IP);
    assert.equal(promptRes.status, 200);
    assert.ok(promptRes.data.roleSelectionToken);

    const exploit = await gw('GET', '/api/users/me/addresses', {
      token: promptRes.data.roleSelectionToken,
      clientIp: IP,
    });
    assert.equal(exploit.status, 401, 'Scoped roleSelectionToken must be rejected at API Gateway with 401');
  });

  it('TC-GW-006 & 007: enforces per-IP rate limiting (429 + standard RateLimit headers) while exempting /health', async () => {
    const rlIp = `10.254.${Math.floor(Math.random() * 200) + 1}.${Math.floor(Math.random() * 200) + 1}`;
    // First probe reads the configured RateLimit policy dynamically from headers
    const first = await gw('GET', '/api/users/me', { clientIp: rlIp });
    assert.equal(first.status, 401);
    const limitHeader = first.headers.get('ratelimit') || '';
    const policyHeader = first.headers.get('ratelimit-policy') || '';
    const match = policyHeader.match(/^(\d+);/) || limitHeader.match(/limit=(\d+)/);
    const limit = match ? Number(match[1]) : 600;

    // Exhaust remaining quota in fast parallel batches against Gateway-only 401 check
    let remaining = limit;
    let saw429 = false;
    while (remaining > 0 && !saw429) {
      const batchSize = Math.min(80, remaining + 5);
      const results = await Promise.all(
        Array.from({ length: batchSize }, () => gw('GET', '/api/users/me', { clientIp: rlIp })),
      );
      if (results.some((r) => r.status === 429)) {
        saw429 = true;
      }
      remaining -= batchSize;
    }
    assert.equal(saw429, true, `Expected HTTP 429 after exceeding ${limit} req/min`);

    // /health must remain unaffected for that same rate-limited IP
    const healthAfter429 = await gw('GET', '/health', { clientIp: rlIp });
    assert.equal(healthAfter429.status, 200);
  });
});
