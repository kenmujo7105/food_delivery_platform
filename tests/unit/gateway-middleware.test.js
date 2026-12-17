const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
const jwt = require('../../api-gateway/node_modules/jsonwebtoken');
const config = require('../../api-gateway/src/config');
const { requestId, authenticate } = require('../../api-gateway/src/middleware');
const { publicRoutes } = require('../../api-gateway/src/routes');

function mockReqRes({ method = 'GET', baseUrl = '/api', path = '/users/me', headers = {} } = {}) {
  const req = {
    method,
    baseUrl,
    path,
    headers: { ...headers },
  };
  const resHeaders = {};
  const res = {
    statusCode: 200,
    body: null,
    setHeader(k, v) {
      resHeaders[k.toLowerCase()] = v;
    },
    status(code) {
      this.statusCode = code;
      return this;
    },
    json(payload) {
      this.body = payload;
      return this;
    },
    headers: resHeaders,
  };
  let nextCalled = false;
  const next = () => {
    nextCalled = true;
  };
  return { req, res, isNextCalled: () => nextCalled };
}

describe('API Gateway Middleware & Public Routes Unit Tests', () => {
  it('requestId preserves incoming x-request-id or generates a UUID', () => {
    const custom = mockReqRes({ headers: { 'x-request-id': 'req-abc-123' } });
    requestId(custom.req, custom.res, () => {});
    assert.equal(custom.req.headers['x-request-id'], 'req-abc-123');
    assert.equal(custom.res.headers['x-request-id'], 'req-abc-123');

    const fresh = mockReqRes();
    requestId(fresh.req, fresh.res, () => {});
    assert.match(fresh.req.headers['x-request-id'], /^[0-9a-f-]{36}$/i);
    assert.equal(fresh.res.headers['x-request-id'], fresh.req.headers['x-request-id']);
  });

  it('strips all spoofed x-user-* headers even on public routes', () => {
    const ctx = mockReqRes({
      method: 'GET',
      path: '/restaurants',
      headers: {
        'x-user-id': 'spoof-id',
        'x-user-role': 'admin',
        'x-user-email': 'hacker@food.local',
        'x-user-profile-id': 'prof-1',
        'x-user-roles': 'admin,customer',
      },
    });
    authenticate(ctx.req, ctx.res, () => {});
    assert.equal(ctx.req.headers['x-user-id'], undefined);
    assert.equal(ctx.req.headers['x-user-role'], undefined);
    assert.equal(ctx.req.headers['x-user-email'], undefined);
    assert.equal(ctx.req.headers['x-user-profile-id'], undefined);
    assert.equal(ctx.req.headers['x-user-roles'], undefined);
  });

  it('rejects protected route without Bearer token with 401', () => {
    const noToken = mockReqRes({ method: 'GET', path: '/users/me' });
    authenticate(noToken.req, noToken.res, () => {});
    assert.equal(noToken.res.statusCode, 401);
    assert.equal(noToken.res.body.error.message, 'Authentication required');

    const basicScheme = mockReqRes({
      method: 'GET',
      path: '/users/me',
      headers: { authorization: 'Basic dXNlcjpwYXNz' },
    });
    authenticate(basicScheme.req, basicScheme.res, () => {});
    assert.equal(basicScheme.res.statusCode, 401);
  });

  it('injects identity headers for a valid access token', () => {
    const token = jwt.sign(
      {
        tokenType: 'access',
        sub: '00000000-0000-4000-8000-000000000003',
        role: 'customer',
        profileId: 'prof-123',
        roles: ['customer', 'shipper'],
        email: 'customer@food.local',
      },
      config.jwtSecret,
      { expiresIn: '1h' },
    );
    const ctx = mockReqRes({
      headers: { authorization: `Bearer ${token}` },
    });
    let nextCalled = false;
    authenticate(ctx.req, ctx.res, () => {
      nextCalled = true;
    });
    assert.equal(nextCalled, true);
    assert.equal(ctx.req.headers['x-user-id'], '00000000-0000-4000-8000-000000000003');
    assert.equal(ctx.req.headers['x-user-role'], 'customer');
    assert.equal(ctx.req.headers['x-user-email'], 'customer@food.local');
    assert.equal(ctx.req.headers['x-user-profile-id'], 'prof-123');
    assert.equal(ctx.req.headers['x-user-roles'], 'customer,shipper');
  });

  it('distinguishes expired token vs invalid signature', () => {
    const expired = jwt.sign(
      { sub: '00000000-0000-4000-8000-000000000003', role: 'customer', email: 'c@food.local' },
      config.jwtSecret,
      { expiresIn: -10 },
    );
    const expCtx = mockReqRes({ headers: { authorization: `Bearer ${expired}` } });
    authenticate(expCtx.req, expCtx.res, () => {});
    assert.equal(expCtx.res.statusCode, 401);
    assert.equal(expCtx.res.body.error.message, 'Token expired');

    const badSig = jwt.sign({ sub: 'u1', role: 'customer' }, 'wrong-secret');
    const badCtx = mockReqRes({ headers: { authorization: `Bearer ${badSig}` } });
    authenticate(badCtx.req, badCtx.res, () => {});
    assert.equal(badCtx.res.statusCode, 401);
    assert.equal(badCtx.res.body.error.message, 'Invalid token');
  });

  it('[SEC-01] rejects scoped JWTs (select_role, reset_password, google_register) used as Bearer tokens', () => {
    for (const purpose of ['select_role', 'reset_password', 'google_register']) {
      const scoped = jwt.sign(
        { purpose, sub: '00000000-0000-4000-8000-000000000003', email: 'customer@food.local' },
        config.jwtSecret,
        { expiresIn: 600 },
      );
      const ctx = mockReqRes({
        method: 'GET',
        path: '/users/me/addresses',
        headers: { authorization: `Bearer ${scoped}` },
      });
      let nextCalled = false;
      authenticate(ctx.req, ctx.res, () => {
        nextCalled = true;
      });
      assert.equal(nextCalled, false, `Scoped token (${purpose}) must NOT pass Gateway authenticate`);
      assert.equal(ctx.res.statusCode, 401);
    }
  });

  it('[REL-09] GET /api/restaurants/mine is NOT treated as a public route, while /cuisines and /:id/menu are', () => {
    const isPublic = (method, fullPath) =>
      publicRoutes.some((r) => r.method === method && r.pattern.test(fullPath));

    assert.equal(isPublic('GET', '/api/restaurants'), true);
    assert.equal(isPublic('GET', '/api/restaurants/cuisines'), true);
    assert.equal(isPublic('GET', '/api/restaurants/675000000000000000000001'), true);
    assert.equal(isPublic('GET', '/api/restaurants/675000000000000000000001/menu'), true);
    assert.equal(isPublic('GET', '/api/restaurants/mine'), false);
    assert.equal(isPublic('GET', '/api/restaurants/mine/'), false);
  });
});
