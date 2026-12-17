const express = require('express');
const crypto = require('crypto');
const bcrypt = require('bcryptjs');
const { z } = require('zod');
const config = require('../config');
const users = require('../repositories/user.repository');
const roleProfiles = require('../repositories/role-profile.repository');
const otps = require('../repositories/otp.repository');
const { requireUser, validate } = require('../middleware');
const { badRequest, conflict, unauthorized, forbidden, notFound } = require('../lib/errors');
const { validateRealVnPhone } = require('../lib/phone');
const { isSmtpConfigured, sendOtpEmail } = require('../lib/mailer');
const { verifyGoogleIdToken } = require('../lib/google');
const { mapAddressSchema } = require('../lib/address-schema');
const { signAccessToken, signScopedToken, verifyScopedToken } = require('../lib/tokens');
const {
  SELF_SERVICE_ROLES,
  ROLE_LABELS,
  normalizeRegistrationRoles,
  validateAddingRoles,
  getAvailableRolesToAdd,
  getRoleConflictReason,
} = require('../lib/role-rules');

const router = express.Router();

const selfServiceRoleSchema = z.enum(['customer', 'restaurant_owner', 'shipper']);
const anyRoleSchema = z.enum(['customer', 'restaurant_owner', 'shipper', 'admin']);

const realPhoneSchema = z
  .string({ required_error: 'Vui lòng nhập số điện thoại' })
  .trim()
  .superRefine((val, ctx) => {
    const check = validateRealVnPhone(val);
    if (!check.valid) {
      ctx.addIssue({ code: z.ZodIssueCode.custom, message: check.message });
    }
  })
  .transform((val) => validateRealVnPhone(val).normalized);

const otpSchema = z
  .string({ required_error: 'Vui lòng nhập mã OTP' })
  .trim()
  .regex(/^\d{6}$/, 'Mã OTP phải gồm đúng 6 chữ số');

const registerBaseSchema = z.object({
  email: z.string().trim().email('Email không hợp lệ').transform((v) => v.toLowerCase()),
  password: z.string().min(6, 'Mật khẩu tối thiểu 6 ký tự').max(100),
  fullName: z.string().trim().min(2, 'Họ tên tối thiểu 2 ký tự').max(255),
  phone: realPhoneSchema,
  address: mapAddressSchema,
  // Hỗ trợ cả `role` (tương thích ngược) lẫn `roles` (1 hoặc 2 vai trò tương thích)
  role: selfServiceRoleSchema.optional(),
  roles: z.array(selfServiceRoleSchema).min(1).max(3).optional(),
});

const registerConfirmSchema = registerBaseSchema.extend({
  otp: otpSchema,
});

const addRoleToExistingSchema = z.object({
  email: z.string().trim().email('Email không hợp lệ').transform((v) => v.toLowerCase()),
  password: z.string().min(1).max(100).optional(),
  role: selfServiceRoleSchema.optional(),
  roles: z.array(selfServiceRoleSchema).min(1).max(2).optional(),
  otp: otpSchema,
  displayName: z.string().trim().min(2).max(255).optional(),
  metadata: z.record(z.unknown()).optional(),
});

const loginSchema = z.object({
  email: z.string().trim().email('Email không hợp lệ').transform((v) => v.toLowerCase()),
  password: z.string().min(1, 'Vui lòng nhập mật khẩu'),
  preferredRole: anyRoleSchema.optional(),
  selectRolePrompt: z.boolean().optional(),
});

const selectRoleSchema = z.object({
  roleSelectionToken: z.string().min(10, 'Thiếu token chọn vai trò'),
  role: anyRoleSchema,
  activateIfMissing: z.boolean().optional(),
  displayName: z.string().trim().min(2).max(255).optional(),
  metadata: z.record(z.unknown()).optional(),
});

const switchRoleSchema = z.object({
  role: anyRoleSchema,
});

const forgotPasswordSchema = z.object({
  email: z.string().trim().email('Email không hợp lệ').transform((v) => v.toLowerCase()),
});

const verifyResetOtpSchema = z.object({
  email: z.string().trim().email('Email không hợp lệ').transform((v) => v.toLowerCase()),
  otp: otpSchema,
});

const resetPasswordSchema = z
  .object({
    email: z.string().trim().email('Email không hợp lệ').transform((v) => v.toLowerCase()),
    newPassword: z.string().min(6, 'Mật khẩu mới tối thiểu 6 ký tự').max(100),
    otp: otpSchema.optional(),
    resetToken: z.string().min(10).optional(),
  })
  .refine((data) => Boolean(data.otp || data.resetToken), {
    message: 'Cần cung cấp mã OTP hoặc token xác thực đặt lại mật khẩu',
    path: ['otp'],
  });

const googleAuthSchema = z.object({
  credential: z.string().min(10, 'Thiếu Google credential token'),
  role: selfServiceRoleSchema.optional(),
  roles: z.array(selfServiceRoleSchema).min(1).max(3).optional(),
  intent: z.enum(['login', 'register']).optional(),
  preferredRole: anyRoleSchema.optional(),
  selectRolePrompt: z.boolean().optional(),
});

const googleCompleteSchema = z.object({
  registrationToken: z.string().min(10, 'Thiếu token hoàn tất đăng ký Google'),
  fullName: z.string().trim().min(2, 'Họ tên tối thiểu 2 ký tự').max(255),
  phone: realPhoneSchema,
  address: mapAddressSchema,
  role: selfServiceRoleSchema.optional(),
  roles: z.array(selfServiceRoleSchema).min(1).max(3).optional(),
});

function computePasswordFingerprint(userRow) {
  return crypto
    .createHash('sha256')
    .update(String(userRow?.password_hash || 'no_password'))
    .digest('hex')
    .slice(0, 16);
}

/**
 * Cấp phiên đăng nhập (JWT + User object) cho đúng 1 vai trò active trên Account.
 */
async function issueSessionForRole(accountRow, profiles, targetRole) {
  const targetProfile = profiles.find((p) => p.role === targetRole);
  if (!targetProfile) {
    throw forbidden(`Tài khoản chưa kích hoạt vai trò ${ROLE_LABELS[targetRole] || targetRole}`, {
      code: 'ROLE_NOT_OWNED',
      role: targetRole,
    });
  }
  if (targetProfile.status !== 'active') {
    throw forbidden(
      `Hồ sơ vai trò ${ROLE_LABELS[targetRole] || targetRole} hiện đang bị tạm khoá hoặc chưa được duyệt`,
      { code: 'ROLE_SUSPENDED', role: targetRole, status: targetProfile.status },
    );
  }

  const updatedAccount = (await users.updateLastActiveRole(accountRow.id, targetRole)) || accountRow;
  const user = await users.toUserWithContext(updatedAccount, { activeRole: targetRole });
  const accessToken = signAccessToken(updatedAccount, targetProfile, user.roles);
  return { accessToken, user };
}

/**
 * Xây dựng kết quả đăng nhập (hỗ trợ UX chọn đủ 3 vai trò khi tài khoản có >= 2 vai trò
 * hoặc khi người dùng chọn trước 1 vai trò chưa sở hữu).
 */
async function buildLoginResponse(accountRow, { preferredRole, selectRolePrompt = false } = {}) {
  if (!accountRow.is_active) {
    throw forbidden('Tài khoản đã bị khoá');
  }

  const profiles = await roleProfiles.listByUserId(accountRow.id);
  const activeProfiles = profiles.filter((p) => p.status === 'active');
  if (activeProfiles.length === 0) {
    throw forbidden('Tất cả vai trò của tài khoản đang bị tạm khoá hoặc chưa được kích hoạt', {
      code: 'NO_ACTIVE_ROLES',
    });
  }

  const allOwnedRoles = profiles.map((p) => p.role);
  const activeRoles = activeProfiles.map((p) => p.role);
  const availableRolesToAdd = getAvailableRolesToAdd(allOwnedRoles);

  const buildSelectionPayload = (extra = {}) => {
    const roleSelectionToken = signScopedToken(
      { purpose: 'select_role', sub: accountRow.id, email: accountRow.email },
      600,
    );
    return {
      requiresRoleSelection: true,
      roleSelectionToken,
      accountSummary: {
        id: accountRow.id,
        email: accountRow.email,
        fullName: accountRow.full_name,
        avatarUrl: accountRow.avatar_url || null,
      },
      roles: activeRoles,
      roleProfiles: profiles,
      availableRolesToAdd,
      ...extra,
    };
  };

  if (preferredRole) {
    const owned = profiles.find((p) => p.role === preferredRole);
    if (owned) {
      if (owned.status !== 'active') {
        throw forbidden(
          `Hồ sơ vai trò ${ROLE_LABELS[preferredRole]} đang bị tạm khoá hoặc chờ duyệt`,
          { code: 'ROLE_SUSPENDED', role: preferredRole },
        );
      }
      return issueSessionForRole(accountRow, profiles, preferredRole);
    }

    // Chưa sở hữu vai trò được chọn trước
    if (selectRolePrompt) {
      const conflictReason = getRoleConflictReason(allOwnedRoles, preferredRole);
      return buildSelectionPayload({
        requestedRole: preferredRole,
        requestedRoleStatus: conflictReason ? 'conflict' : 'can_activate',
        conflictReason,
      });
    }

    throw forbidden(`Tài khoản chưa đăng ký vai trò ${ROLE_LABELS[preferredRole] || preferredRole}`, {
      code: 'ROLE_NOT_OWNED',
      role: preferredRole,
      availableRolesToAdd,
    });
  }

  if (selectRolePrompt && activeProfiles.length >= 2) {
    return buildSelectionPayload();
  }

  const fallbackRole =
    (accountRow.last_active_role && activeRoles.includes(accountRow.last_active_role)
      ? accountRow.last_active_role
      : null) ||
    (accountRow.default_role && activeRoles.includes(accountRow.default_role)
      ? accountRow.default_role
      : null) ||
    activeRoles[0];

  return issueSessionForRole(accountRow, profiles, fallbackRole);
}

// ───────────── Public Auth Config ─────────────
router.get('/config', (req, res) => {
  res.json({
    googleClientId: config.googleClientId || null,
    googleAndroidClientId: config.googleAndroidClientId || null,
    googleIosClientId: config.googleIosClientId || null,
    googleEnabled: config.googleClientIds.length > 0,
    mapProvider: 'openstreetmap',
    otpEmailConfigured: isSmtpConfigured(),
    roleRules: {
      selfServiceRoles: SELF_SERVICE_ROLES,
      maxSelfServiceRoles: 2,
      mutuallyExclusive: [['restaurant_owner', 'shipper']],
    },
  });
});

// ───────────── Đăng ký: Bước 1 - Gửi OTP (hỗ trợ 1–2 role tương thích & thêm role vào email đã có) ─────────────
router.post('/register/send-otp', validate(registerBaseSchema), async (req, res) => {
  const { email, password, phone, role, roles } = req.validated;
  const requestedRoles = normalizeRegistrationRoles({ role, roles });

  const existingAccount = await users.findByEmail(email);
  if (existingAccount) {
    if (!existingAccount.is_active) {
      throw forbidden('Tài khoản gốc của email này đang bị khoá');
    }

    const existingProfiles = await roleProfiles.listByUserId(existingAccount.id);
    const existingRoles = existingProfiles.map((p) => p.role);
    // Kiểm tra trùng vai trò, xung đột Chủ quán <-> Shipper, và giới hạn tối đa 2 vai trò
    validateAddingRoles(existingRoles, requestedRoles);

    // Chống Account Takeover: yêu cầu xác thực đúng mật khẩu của tài khoản gốc trước khi gửi OTP add_role
    if (!existingAccount.password_hash) {
      throw forbidden(
        'Tài khoản này được tạo bằng Google và chưa thiết lập mật khẩu. Vui lòng đăng nhập bằng Google để kích hoạt thêm vai trò.',
        {
          code: 'GOOGLE_ACCOUNT_USE_OAUTH',
          existingAccount: true,
          existingRoles,
          requestedRoles,
        },
      );
    }
    const passwordMatched = await bcrypt.compare(password, existingAccount.password_hash);
    if (!passwordMatched) {
      throw unauthorized(
        'Email này đã có tài khoản gốc. Vui lòng nhập đúng mật khẩu hiện tại của tài khoản để đăng ký thêm vai trò (hoặc đăng nhập trước rồi kích hoạt trong Hồ sơ).',
        {
          code: 'EXISTING_ACCOUNT_PASSWORD_MISMATCH',
          existingAccount: true,
          existingRoles,
          requestedRoles,
        },
      );
    }

    const otpRecord = await otps.createOtp({ email, purpose: 'add_role' });
    const { deliveryMode } = await sendOtpEmail({
      to: email,
      code: otpRecord.code,
      purpose: 'add_role',
      ttlSeconds: otpRecord.expiresInSeconds,
    });

    return res.json({
      mode: 'add_role',
      existingAccount: true,
      existingRoles,
      requestedRoles,
      message:
        deliveryMode === 'smtp'
          ? `Email đã có tài khoản gốc. Mã OTP kích hoạt thêm vai trò đã gửi tới ${email}`
          : `Email đã có tài khoản gốc (chế độ Dev): mã OTP kích hoạt thêm vai trò đã được tạo cho ${email}`,
      email,
      expiresInSeconds: otpRecord.expiresInSeconds,
      resendAfterSeconds: otpRecord.resendAfterSeconds,
      deliveryMode,
      ...(deliveryMode === 'dev' && config.otp.exposeDev ? { devOtp: otpRecord.code } : {}),
    });
  }

  if (await users.findByPhone(phone)) {
    throw conflict('Số điện thoại đã được đăng ký bởi tài khoản khác');
  }

  const otpRecord = await otps.createOtp({ email, purpose: 'register' });
  const { deliveryMode } = await sendOtpEmail({
    to: email,
    code: otpRecord.code,
    purpose: 'register',
    ttlSeconds: otpRecord.expiresInSeconds,
  });

  res.json({
    mode: 'register',
    existingAccount: false,
    requestedRoles,
    message:
      deliveryMode === 'smtp'
        ? `Mã OTP xác nhận đã được gửi tới ${email}`
        : `Chế độ phát triển (chưa cấu hình SMTP): mã OTP đã được tạo cho ${email}`,
    email,
    expiresInSeconds: otpRecord.expiresInSeconds,
    resendAfterSeconds: otpRecord.resendAfterSeconds,
    deliveryMode,
    ...(deliveryMode === 'dev' && config.otp.exposeDev ? { devOtp: otpRecord.code } : {}),
  });
});

// ───────────── Đăng ký: Bước 2 - Xác nhận OTP & Tạo Tài khoản gốc + 1..2 Role Profiles ─────────────
router.post('/register', validate(registerConfirmSchema), async (req, res) => {
  const { email, password, fullName, phone, address, role, roles, otp } = req.validated;
  const requestedRoles = normalizeRegistrationRoles({ role, roles });

  if (await users.findByEmail(email)) {
    throw conflict(
      'Email đã có tài khoản gốc. Vui lòng dùng luồng đăng ký thêm vai trò hoặc đăng nhập để kích hoạt vai trò mới.',
      { code: 'EMAIL_EXISTS' },
    );
  }
  if (await users.findByPhone(phone)) {
    throw conflict('Số điện thoại đã được đăng ký bởi tài khoản khác');
  }

  await otps.verifyOtp({ email, purpose: 'register', code: otp, consume: true });

  const passwordHash = await bcrypt.hash(password, 10);
  const { row, activeProfile, user } = await users.createWithAddress(
    {
      email,
      passwordHash,
      fullName,
      phone,
      roles: requestedRoles,
      authProvider: 'local',
      emailVerified: true,
    },
    address,
  );

  res.status(201).json({
    accessToken: signAccessToken(row, activeProfile, user.roles),
    user,
  });
});

// ───────────── Đăng ký thêm vai trò vào Email ĐÃ TỒN TẠI (khi chưa đăng nhập) ─────────────
router.post('/register/add-role', validate(addRoleToExistingSchema), async (req, res) => {
  const { email, password, role, roles, otp, displayName, metadata } = req.validated;
  const requestedRoles = normalizeRegistrationRoles({ role, roles });

  const existingAccount = await users.findByEmail(email);
  if (!existingAccount) {
    throw notFound('Không tìm thấy tài khoản gốc với email này');
  }
  if (!existingAccount.is_active) {
    throw forbidden('Tài khoản gốc đang bị khoá');
  }

  if (!existingAccount.password_hash) {
    throw forbidden(
      'Tài khoản này được tạo bằng Google và chưa thiết lập mật khẩu. Vui lòng đăng nhập bằng Google để kích hoạt thêm vai trò.',
      { code: 'GOOGLE_ACCOUNT_USE_OAUTH' },
    );
  }
  if (!password || !(await bcrypt.compare(password, existingAccount.password_hash))) {
    throw unauthorized('Mật khẩu tài khoản gốc không chính xác');
  }

  const currentProfiles = await roleProfiles.listByUserId(existingAccount.id);
  validateAddingRoles(
    currentProfiles.map((p) => p.role),
    requestedRoles,
  );

  await otps.verifyOtp({ email, purpose: 'add_role', code: otp, consume: true });

  let latestProfiles = currentProfiles;
  for (const targetRole of requestedRoles) {
    const added = await roleProfiles.addRoleProfile(existingAccount.id, {
      role: targetRole,
      displayName,
      metadata,
    });
    latestProfiles = added.profiles;
  }

  const targetActiveRole = requestedRoles[0];
  const session = await issueSessionForRole(existingAccount, latestProfiles, targetActiveRole);
  res.status(201).json({
    ...session,
    addedRoles: requestedRoles,
  });
});

// ───────────── Đăng nhập (hỗ trợ UX chọn 3 vai trò) ─────────────
router.post('/login', validate(loginSchema), async (req, res) => {
  const { email, password, preferredRole, selectRolePrompt } = req.validated;
  const account = await users.findByEmail(email);
  if (!account) {
    throw unauthorized('Email hoặc mật khẩu không chính xác');
  }
  if (!account.password_hash) {
    throw unauthorized(
      'Tài khoản này đăng ký bằng Google. Vui lòng đăng nhập bằng Google hoặc chọn Quên mật khẩu để tạo mật khẩu.',
    );
  }
  if (!(await bcrypt.compare(password, account.password_hash))) {
    throw unauthorized('Email hoặc mật khẩu không chính xác');
  }

  const result = await buildLoginResponse(account, { preferredRole, selectRolePrompt });
  res.json(result);
});

// ───────────── Chọn vai trò sau bước Đăng nhập (hoặc kích hoạt nhanh vai trò thứ 2 tương thích) ─────────────
router.post('/select-role', validate(selectRoleSchema), async (req, res) => {
  const { roleSelectionToken, role, activateIfMissing, displayName, metadata } = req.validated;
  const payload = verifyScopedToken(roleSelectionToken, 'select_role');

  const account = await users.findById(payload.sub);
  if (!account) throw notFound('Không tìm thấy tài khoản');
  if (!account.is_active) throw forbidden('Tài khoản đã bị khoá');

  let profiles = await roleProfiles.listByUserId(account.id);
  const existing = profiles.find((p) => p.role === role);
  let activatedRole = false;

  if (!existing) {
    if (!activateIfMissing) {
      throw forbidden(`Tài khoản chưa kích hoạt vai trò ${ROLE_LABELS[role] || role}`, {
        code: 'ROLE_NOT_OWNED',
        role,
      });
    }
    const added = await roleProfiles.addRoleProfile(account.id, {
      role,
      displayName,
      metadata,
    });
    profiles = added.profiles;
    activatedRole = true;
  }

  const session = await issueSessionForRole(account, profiles, role);
  res.json({
    ...session,
    activatedRole,
  });
});

// ───────────── Chuyển đổi vai trò tức thì khi đang đăng nhập ─────────────
router.post('/switch-role', requireUser, validate(switchRoleSchema), async (req, res) => {
  const { role } = req.validated;
  const account = await users.findById(req.user.id);
  if (!account) throw notFound('Không tìm thấy tài khoản');
  if (!account.is_active) throw forbidden('Tài khoản đã bị khoá');

  const profiles = await roleProfiles.listByUserId(account.id);
  const session = await issueSessionForRole(account, profiles, role);
  res.json(session);
});

// ───────────── Quên mật khẩu: Bước 1 - Gửi OTP (cấp Account) ─────────────
router.post('/forgot-password', validate(forgotPasswordSchema), async (req, res) => {
  const { email } = req.validated;
  const user = await users.findByEmail(email);
  if (!user) {
    throw notFound('Không tìm thấy tài khoản với email này');
  }
  if (!user.is_active) {
    throw forbidden('Tài khoản đã bị khoá');
  }

  const otpRecord = await otps.createOtp({ email, purpose: 'reset_password' });
  const { deliveryMode } = await sendOtpEmail({
    to: email,
    code: otpRecord.code,
    purpose: 'reset_password',
    ttlSeconds: otpRecord.expiresInSeconds,
  });

  res.json({
    message:
      deliveryMode === 'smtp'
        ? `Mã OTP đặt lại mật khẩu đã được gửi tới ${email}`
        : `Chế độ phát triển (chưa cấu hình SMTP): mã OTP đặt lại mật khẩu đã được tạo cho ${email}`,
    email,
    expiresInSeconds: otpRecord.expiresInSeconds,
    resendAfterSeconds: otpRecord.resendAfterSeconds,
    deliveryMode,
    ...(deliveryMode === 'dev' && config.otp.exposeDev ? { devOtp: otpRecord.code } : {}),
  });
});

// ───────────── Quên mật khẩu: Bước 2 - Xác thực OTP ─────────────
router.post('/verify-reset-otp', validate(verifyResetOtpSchema), async (req, res) => {
  const { email, otp } = req.validated;
  const user = await users.findByEmail(email);
  if (!user) {
    throw notFound('Không tìm thấy tài khoản với email này');
  }
  if (!user.is_active) {
    throw forbidden('Tài khoản đã bị khoá');
  }

  await otps.verifyOtp({ email, purpose: 'reset_password', code: otp, consume: true });

  const expiresInSeconds = 600;
  const resetToken = signScopedToken(
    {
      purpose: 'reset_password',
      sub: user.id,
      email: user.email,
      pwFp: computePasswordFingerprint(user),
    },
    expiresInSeconds,
  );

  res.json({
    message: 'Xác thực OTP thành công. Vui lòng nhập mật khẩu mới.',
    resetToken,
    expiresInSeconds,
  });
});

// ───────────── Quên mật khẩu: Bước 3 - Đặt lại mật khẩu mới ─────────────
router.post('/reset-password', validate(resetPasswordSchema), async (req, res) => {
  const { email, newPassword, otp, resetToken } = req.validated;
  const user = await users.findByEmail(email);
  if (!user) {
    throw notFound('Không tìm thấy tài khoản với email này');
  }
  if (!user.is_active) {
    throw forbidden('Tài khoản đã bị khoá');
  }

  if (resetToken) {
    const payload = verifyScopedToken(resetToken, 'reset_password');
    if (payload.email !== email || payload.sub !== user.id) {
      throw badRequest('Token đặt lại mật khẩu không khớp với tài khoản');
    }
    if (!payload.pwFp || payload.pwFp !== computePasswordFingerprint(user)) {
      throw badRequest('Token đặt lại mật khẩu đã được sử dụng hoặc không còn hiệu lực');
    }
  } else {
    await otps.verifyOtp({ email, purpose: 'reset_password', code: otp, consume: true });
  }

  const passwordHash = await bcrypt.hash(newPassword, 10);
  await users.updatePassword(user.id, passwordHash);

  res.json({ message: 'Đặt lại mật khẩu thành công. Mật khẩu mới áp dụng cho tất cả vai trò của tài khoản.' });
});

// ───────────── Đăng nhập / Đăng ký bằng Google (hỗ trợ multi-role & add-role) ─────────────
router.post('/google', validate(googleAuthSchema), async (req, res) => {
  const { credential, role, roles, intent = 'login', preferredRole, selectRolePrompt } = req.validated;
  const profile = await verifyGoogleIdToken(credential);

  let account = (await users.findByGoogleId(profile.googleId)) || (await users.findByEmail(profile.email));

  if (account) {
    if (!account.is_active) throw forbidden('Tài khoản đã bị khoá');
    if (!account.google_id || !account.avatar_url || !account.email_verified) {
      account = await users.linkGoogleAccount(account.id, {
        googleId: profile.googleId,
        avatarUrl: profile.avatarUrl,
      });
    }

    // Nếu người dùng bấm Đăng ký bằng Google cho 1 vai trò chưa sở hữu -> kiểm tra & kích hoạt luôn vì Google đã xác minh email
    if (intent === 'register' && (role || (roles && roles.length > 0))) {
      const requestedRoles = normalizeRegistrationRoles({ role, roles });
      let currentProfiles = await roleProfiles.listByUserId(account.id);
      const existingRoleNames = currentProfiles.map((p) => p.role);
      const missingRoles = requestedRoles.filter((r) => !existingRoleNames.includes(r));

      if (missingRoles.length > 0) {
        validateAddingRoles(existingRoleNames, missingRoles);
        for (const r of missingRoles) {
          const added = await roleProfiles.addRoleProfile(account.id, { role: r });
          currentProfiles = added.profiles;
        }
        const session = await issueSessionForRole(account, currentProfiles, missingRoles[0]);
        return res.json({
          needsRegistration: false,
          isNewUser: false,
          addedRoles: missingRoles,
          ...session,
        });
      }
    }

    const loginRes = await buildLoginResponse(account, {
      preferredRole: preferredRole || (intent === 'login' ? role : undefined),
      selectRolePrompt,
    });
    return res.json({
      needsRegistration: false,
      isNewUser: false,
      ...loginRes,
    });
  }

  // Tài khoản mới -> yêu cầu chọn 1–2 vai trò tương thích, nhập SĐT thực & địa chỉ bản đồ
  const registrationToken = signScopedToken(
    {
      purpose: 'google_register',
      googleId: profile.googleId,
      email: profile.email,
      fullName: profile.fullName,
      avatarUrl: profile.avatarUrl,
    },
    900,
  );

  return res.json({
    needsRegistration: true,
    registrationToken,
    googleProfile: {
      email: profile.email,
      fullName: profile.fullName,
      avatarUrl: profile.avatarUrl,
    },
  });
});

router.post('/google/complete', validate(googleCompleteSchema), async (req, res) => {
  const { registrationToken, fullName, phone, address, role, roles } = req.validated;
  const requestedRoles = normalizeRegistrationRoles({ role, roles });
  const payload = verifyScopedToken(registrationToken, 'google_register');

  if (await users.findByEmail(payload.email)) {
    throw conflict('Email Google này đã được đăng ký');
  }
  if (await users.findByGoogleId(payload.googleId)) {
    throw conflict('Tài khoản Google này đã được đăng ký');
  }
  if (await users.findByPhone(phone)) {
    throw conflict('Số điện thoại đã được đăng ký bởi tài khoản khác');
  }

  const { row, activeProfile, user } = await users.createWithAddress(
    {
      email: payload.email,
      passwordHash: null,
      fullName: fullName || payload.fullName,
      phone,
      roles: requestedRoles,
      googleId: payload.googleId,
      avatarUrl: payload.avatarUrl || null,
      authProvider: 'google',
      emailVerified: true,
    },
    address,
  );

  res.status(201).json({
    isNewUser: true,
    accessToken: signAccessToken(row, activeProfile, user.roles),
    user,
  });
});

module.exports = router;
