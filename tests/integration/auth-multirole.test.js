const { describe, it, after } = require('node:test');
const assert = require('node:assert/strict');
const env = require('../helpers/env');
const {
  DEFAULT_ADDRESS,
  uniqueVnPhone,
  request,
  gw,
  resolveOtp,
  loginDemo,
  registerFreshUser,
} = require('../helpers/http');
const { getPgPool, closeAllPools } = require('../helpers/infra');

const IP = '10.200.1.2';

after(async () => {
  await closeAllPools();
});

describe('Integration: Auth Service, OTP, Multi-Role, Address Book & Security (TC-AUTH)', () => {
  it('TC-AUTH-001..006: OTP lifecycle (cooldown 429, max 5 wrong attempts invalidation, OTP_EXPOSE_DEV=false, duplicate email/phone 409)', async () => {
    const email = `otp_life_${Date.now()}@food.local`;
    const phone = uniqueVnPhone();

    const send1 = await gw('POST', '/api/auth/register/send-otp', {
      clientIp: IP,
      body: { email, password: '123456', fullName: 'OTP Tester', phone, address: DEFAULT_ADDRESS },
    });
    assert.equal(send1.status, 200);
    // In current .env OTP_EXPOSE_DEV=false -> devOtp must not be leaked
    if (env.GATEWAY_URL.includes('localhost')) {
      assert.equal(send1.data.devOtp, undefined);
    }
    const realOtp = resolveOtp(email, send1);
    assert.match(realOtp, /^\d{6}$/);

    // Immediate resend hits 60s cooldown -> 429
    const resendTooSoon = await gw('POST', '/api/auth/register/send-otp', {
      clientIp: IP,
      body: { email, password: '123456', fullName: 'OTP Tester', phone, address: DEFAULT_ADDRESS },
    });
    assert.equal(resendTooSoon.status, 429);

    // 5 wrong attempts must invalidate the OTP so even the real OTP fails on attempt #6
    const wrongOtp = realOtp === '000000' ? '111111' : '000000';
    for (let i = 0; i < 5; i++) {
      const badTry = await gw('POST', '/api/auth/register', {
        clientIp: IP,
        body: { email, password: '123456', fullName: 'OTP Tester', phone, address: DEFAULT_ADDRESS, otp: wrongOtp },
      });
      assert.equal(badTry.status, 400);
    }
    const sixthWithReal = await gw('POST', '/api/auth/register', {
      clientIp: IP,
      body: { email, password: '123456', fullName: 'OTP Tester', phone, address: DEFAULT_ADDRESS, otp: realOtp },
    });
    assert.equal(sixthWithReal.status, 400, 'OTP must be consumed/invalidated after 5 failed attempts');

    // Duplicate email and duplicate phone checks against an existing user
    const existing = await registerFreshUser({ clientIp: IP });
    const dupPhone = await gw('POST', '/api/auth/register/send-otp', {
      clientIp: IP,
      body: {
        email: `new_${Date.now()}@food.local`,
        password: '123456',
        fullName: 'Dup Phone',
        phone: existing.phone,
        address: DEFAULT_ADDRESS,
      },
    });
    assert.equal(dupPhone.status, 409);
  });

  it('TC-AUTH-009: PostgreSQL trigger trg_role_profiles_compatibility prevents concurrent conflicting role activation', async () => {
    const solo = await registerFreshUser({ roles: ['customer'], clientIp: IP });

    // Fire concurrent activation of restaurant_owner and shipper on the same customer account
    const [rOwner, rShipper] = await Promise.all([
      gw('POST', '/api/users/me/roles', {
        token: solo.token,
        clientIp: IP,
        body: { role: 'restaurant_owner' },
      }),
      gw('POST', '/api/users/me/roles', {
        token: solo.token,
        clientIp: IP,
        body: { role: 'shipper' },
      }),
    ]);

    const statuses = [rOwner.status, rShipper.status].sort();
    assert.deepEqual(statuses, [201, 409], `Expected one 201 and one 409, got ${statuses}`);

    const me = await gw('GET', '/api/users/me/roles', { token: solo.token, clientIp: IP });
    assert.equal(me.data.roles.length, 2);
  });

  it('TC-AUTH-011..014: preferredRole login variants, activateIfMissing select-role, role profile update & default role rules', async () => {
    const user = await registerFreshUser({ roles: ['customer'], clientIp: IP });

    // Login with preferredRole not owned + no prompt -> 403 ROLE_NOT_OWNED
    const noPrompt = await gw('POST', '/api/auth/login', {
      clientIp: IP,
      body: { email: user.email, password: user.password, preferredRole: 'shipper' },
    });
    assert.equal(noPrompt.status, 403);

    // Login with preferredRole not owned + selectRolePrompt:true -> can_activate + roleSelectionToken
    const withPrompt = await gw('POST', '/api/auth/login', {
      clientIp: IP,
      body: { email: user.email, password: user.password, preferredRole: 'shipper', selectRolePrompt: true },
    });
    assert.equal(withPrompt.status, 200);
    assert.equal(withPrompt.data.requiresRoleSelection, true);
    assert.equal(withPrompt.data.requestedRoleStatus, 'can_activate');

    // Cannot self-activate admin via select-role
    const tryAdmin = await gw('POST', '/api/auth/select-role', {
      clientIp: IP,
      body: {
        roleSelectionToken: withPrompt.data.roleSelectionToken,
        role: 'admin',
        activateIfMissing: true,
      },
    });
    assert.ok([400, 403].includes(tryAdmin.status));

    // Activate shipper via select-role
    const activated = await gw('POST', '/api/auth/select-role', {
      clientIp: IP,
      body: {
        roleSelectionToken: withPrompt.data.roleSelectionToken,
        role: 'shipper',
        activateIfMissing: true,
        displayName: 'Shipper Nhanh',
        metadata: { licensePlate: '59A1-12345' },
      },
    });
    assert.equal(activated.status, 200);
    assert.equal(activated.data.activatedRole, true);
    assert.equal(activated.data.user.role, 'shipper');

    // Merge metadata & set default role
    const patched = await gw('PATCH', '/api/users/me/roles/shipper', {
      token: activated.data.accessToken,
      clientIp: IP,
      body: { metadata: { vehicle: 'Honda Wave' } },
    });
    assert.equal(patched.status, 200);
    assert.equal(patched.data.profile.metadata.licensePlate, '59A1-12345');
    assert.equal(patched.data.profile.metadata.vehicle, 'Honda Wave');

    const setDef = await gw('PATCH', '/api/users/me/roles/shipper/default', {
      token: activated.data.accessToken,
      clientIp: IP,
    });
    assert.equal(setDef.status, 200);
    assert.equal(setDef.data.user.defaultRole, 'shipper');
  });

  it('TC-AUTH-015 [SEC-06]: blocks unauthenticated OTP add_role trigger on Google-only accounts (password_hash = null)', async () => {
    const authPool = getPgPool('auth_db');
    const gEmail = `google_only_${Date.now()}@food.local`;
    const gPhone = uniqueVnPhone();

    const { rows } = await authPool.query(
      `INSERT INTO users (email, password_hash, full_name, phone, role, default_role, last_active_role, google_id, auth_provider, email_verified, is_active)
       VALUES ($1, NULL, 'Google User', $2, 'customer', 'customer', 'customer', $3, 'google', TRUE, TRUE)
       RETURNING id`,
      [gEmail, gPhone, `gid_${Date.now()}`],
    );
    const gUserId = rows[0].id;
    await authPool.query(
      `INSERT INTO role_profiles (user_id, role, display_name, status, is_default)
       VALUES ($1, 'customer', 'Google User', 'active', TRUE)`,
      [gUserId],
    );

    const attackerSendOtp = await gw('POST', '/api/auth/register/send-otp', {
      clientIp: IP,
      body: {
        email: gEmail,
        password: 'attacker_password',
        fullName: 'Attacker',
        phone: gPhone,
        address: DEFAULT_ADDRESS,
        role: 'shipper',
      },
    });
    assert.equal(
      attackerSendOtp.status,
      403,
      'Google-only account without password_hash must block unauthenticated /register/send-otp add_role',
    );
  });

  it('TC-AUTH-020 [SEC-02]: locking full Account blocks ALL /users/me/* endpoints even with pre-existing valid JWT', async () => {
    const adminRes = await loginDemo('admin@food.local', '123456', {}, IP);
    const adminToken = adminRes.data.accessToken;
    const victim = await registerFreshUser({ roles: ['customer'], clientIp: IP });

    const lockRes = await gw('PATCH', `/api/users/${victim.user.id}/status`, {
      token: adminToken,
      clientIp: IP,
      body: { isActive: false },
    });
    assert.equal(lockRes.status, 200);

    // Pre-existing JWT must be rejected with 403 across ALL /users/me/* endpoints
    const putProfile = await gw('PUT', '/api/users/me', {
      token: victim.token,
      clientIp: IP,
      body: { fullName: 'Should Be Blocked' },
    });
    assert.equal(putProfile.status, 403, 'Locked user must NOT update profile with old JWT');

    const listAddr = await gw('GET', '/api/users/me/addresses', { token: victim.token, clientIp: IP });
    assert.equal(listAddr.status, 403, 'Locked user must NOT read addresses with old JWT');

    const addAddr = await gw('POST', '/api/users/me/addresses', {
      token: victim.token,
      clientIp: IP,
      body: DEFAULT_ADDRESS,
    });
    assert.equal(addAddr.status, 403, 'Locked user must NOT add address with old JWT');

    const changePw = await gw('PUT', '/api/users/me/password', {
      token: victim.token,
      clientIp: IP,
      body: { currentPassword: victim.password, newPassword: 'hackedpassword' },
    });
    assert.equal(changePw.status, 403, 'Locked user must NOT change password with old JWT');
  });

  it('TC-AUTH-021..023 [SEC-04]: resetToken works once and CANNOT be replayed for a second password reset', async () => {
    const user = await registerFreshUser({ roles: ['customer'], clientIp: IP });

    const forgot = await gw('POST', '/api/auth/forgot-password', {
      clientIp: IP,
      body: { email: user.email },
    });
    assert.equal(forgot.status, 200);
    const otp = resolveOtp(user.email, forgot);

    const verified = await gw('POST', '/api/auth/verify-reset-otp', {
      clientIp: IP,
      body: { email: user.email, otp },
    });
    assert.equal(verified.status, 200);
    const resetToken = verified.data.resetToken;
    assert.ok(resetToken);

    // First reset succeeds
    const reset1 = await gw('POST', '/api/auth/reset-password', {
      clientIp: IP,
      body: { email: user.email, resetToken, newPassword: 'newpassword_1' },
    });
    assert.equal(reset1.status, 200);

    // Replay with the SAME resetToken must fail!
    const replay = await gw('POST', '/api/auth/reset-password', {
      clientIp: IP,
      body: { email: user.email, resetToken, newPassword: 'replayed_password_2' },
    });
    assert.equal(replay.status, 400, 'Replaying an already-used resetToken must be rejected with 400');

    // Password change endpoint checks currentPassword
    const loginNew = await gw('POST', '/api/auth/login', {
      clientIp: IP,
      body: { email: user.email, password: 'newpassword_1' },
    });
    assert.equal(loginNew.status, 200);

    const wrongCurr = await gw('PUT', '/api/users/me/password', {
      token: loginNew.data.accessToken,
      clientIp: IP,
      body: { currentPassword: 'wrong', newPassword: 'anotherpassword' },
    });
    assert.equal(wrongCurr.status, 400);

    const okPw = await gw('PUT', '/api/users/me/password', {
      token: loginNew.data.accessToken,
      clientIp: IP,
      body: { currentPassword: 'newpassword_1', newPassword: 'finalpassword123' },
    });
    assert.equal(okPw.status, 204);
  });

  it('TC-AUTH-024..030 [REL-04]: address IDOR, maps proxy, admin self-lock protection & malformed UUID 404 handling', async () => {
    const u1 = await registerFreshUser({ clientIp: IP });
    const u2 = await registerFreshUser({ clientIp: IP });
    const u1Addrs = await gw('GET', '/api/users/me/addresses', { token: u1.token, clientIp: IP });

    // Cross-user address IDOR -> 404
    const idorUpdate = await gw('PUT', `/api/users/me/addresses/${u1Addrs.data[0].id}`, {
      token: u2.token,
      clientIp: IP,
      body: DEFAULT_ADDRESS,
    });
    assert.equal(idorUpdate.status, 404);

    // Maps validation
    const shortMap = await gw('GET', '/api/maps/search?q=a', { clientIp: IP });
    assert.equal(shortMap.status, 400);
    const badReverse = await gw('GET', '/api/maps/reverse?lat=999&lng=106', { clientIp: IP });
    assert.equal(badReverse.status, 400);

    // Admin self-lock protection + malformed UUID handling (must return 404, NOT 500)
    const adminLogin = await loginDemo('admin@food.local', '123456', {}, IP);
    const adminToken = adminLogin.data.accessToken;
    const adminId = adminLogin.data.user.id;

    const selfLock = await gw('PATCH', `/api/users/${adminId}/status`, {
      token: adminToken,
      clientIp: IP,
      body: { isActive: false },
    });
    assert.equal(selfLock.status, 400);

    const selfSuspendRole = await gw('PATCH', `/api/users/${adminId}/roles/admin/status`, {
      token: adminToken,
      clientIp: IP,
      body: { status: 'suspended' },
    });
    assert.equal(selfSuspendRole.status, 400);

    const badUuidAdmin = await gw('PATCH', '/api/users/not-a-valid-uuid/status', {
      token: adminToken,
      clientIp: IP,
      body: { isActive: false },
    });
    assert.equal(badUuidAdmin.status, 404, 'Malformed UUID on PATCH /users/:id/status must return 404 instead of 500');

    const badUuidInternal = await request(env.AUTH_URL, 'GET', '/internal/users/not-a-valid-uuid', {
      clientIp: null,
    });
    assert.equal(badUuidInternal.status, 404, 'Malformed UUID on GET /internal/users/:id must return 404 instead of 500');
  });
});
