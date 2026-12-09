const express = require('express');
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const { z } = require('zod');
const config = require('../config');
const users = require('../repositories/user.repository');
const otps = require('../repositories/otp.repository');
const { validate } = require('../middleware');
const { badRequest, conflict, unauthorized, forbidden, notFound } = require('../lib/errors');
const { validateRealVnPhone } = require('../lib/phone');
const { isSmtpConfigured, sendOtpEmail } = require('../lib/mailer');
const { verifyGoogleIdToken } = require('../lib/google');
const { mapAddressSchema } = require('../lib/address-schema');

const router = express.Router();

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
  // Admin không được tự đăng ký
  role: z.enum(['customer', 'restaurant_owner', 'shipper']).default('customer'),
});

const registerConfirmSchema = registerBaseSchema.extend({
  otp: otpSchema,
});

const loginSchema = z.object({
  email: z.string().trim().email('Email không hợp lệ').transform((v) => v.toLowerCase()),
  password: z.string().min(1, 'Vui lòng nhập mật khẩu'),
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
  role: z.enum(['customer', 'restaurant_owner', 'shipper']).optional(),
});

const googleCompleteSchema = z.object({
  registrationToken: z.string().min(10, 'Thiếu token hoàn tất đăng ký Google'),
  fullName: z.string().trim().min(2, 'Họ tên tối thiểu 2 ký tự').max(255),
  phone: realPhoneSchema,
  address: mapAddressSchema,
  role: z.enum(['customer', 'restaurant_owner', 'shipper']).default('customer'),
});

function signToken(user) {
  return jwt.sign(
    { sub: user.id, role: user.role, email: user.email, name: user.full_name },
    config.jwtSecret,
    { expiresIn: config.jwtExpiresIn },
  );
}

function signScopedToken(payload, expiresIn) {
  return jwt.sign(payload, config.jwtSecret, { expiresIn });
}

function verifyScopedToken(token, expectedPurpose) {
  try {
    const decoded = jwt.verify(token, config.jwtSecret);
    if (decoded.purpose !== expectedPurpose) {
      throw badRequest('Token xác thực không hợp lệ');
    }
    return decoded;
  } catch (err) {
    if (err.status) throw err;
    throw badRequest('Phiên xác thực đã hết hạn. Vui lòng thực hiện lại.');
  }
}

// ───────────── Public Auth Config (Google Client ID, Google Maps API Key, SMTP status) ─────────────
router.get('/config', (req, res) => {
  res.json({
    googleClientId: config.googleClientId || null,
    googleEnabled: Boolean(config.googleClientId),
    googleMapsApiKey: config.googleMapsApiKey || null,
    googleMapsEnabled: Boolean(config.googleMapsApiKey),
    otpEmailConfigured: isSmtpConfigured(),
  });
});

// ───────────── Đăng ký: Bước 1 - Gửi OTP ─────────────
router.post('/register/send-otp', validate(registerBaseSchema), async (req, res) => {
  const { email, phone } = req.validated;

  if (await users.findByEmail(email)) {
    throw conflict('Email đã được đăng ký');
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

// ───────────── Đăng ký: Bước 2 - Xác nhận OTP & Tạo tài khoản ─────────────
router.post('/register', validate(registerConfirmSchema), async (req, res) => {
  const { email, password, fullName, phone, address, role, otp } = req.validated;

  if (await users.findByEmail(email)) {
    throw conflict('Email đã được đăng ký');
  }
  if (await users.findByPhone(phone)) {
    throw conflict('Số điện thoại đã được đăng ký bởi tài khoản khác');
  }

  await otps.verifyOtp({ email, purpose: 'register', code: otp, consume: true });

  const passwordHash = await bcrypt.hash(password, 10);
  const { row, user } = await users.createWithAddress(
    {
      email,
      passwordHash,
      fullName,
      phone,
      role,
      authProvider: 'local',
      emailVerified: true,
    },
    address,
  );

  res.status(201).json({ accessToken: signToken(row), user });
});

// ───────────── Đăng nhập ─────────────
router.post('/login', validate(loginSchema), async (req, res) => {
  const { email, password } = req.validated;
  const user = await users.findByEmail(email);
  if (!user) {
    throw unauthorized('Email hoặc mật khẩu không chính xác');
  }
  if (!user.password_hash) {
    throw unauthorized(
      'Tài khoản này đăng ký bằng Google. Vui lòng đăng nhập bằng Google hoặc chọn Quên mật khẩu để tạo mật khẩu.',
    );
  }
  if (!(await bcrypt.compare(password, user.password_hash))) {
    throw unauthorized('Email hoặc mật khẩu không chính xác');
  }
  if (!user.is_active) throw forbidden('Tài khoản đã bị khoá');
  res.json({ accessToken: signToken(user), user: await users.toUserWithAddresses(user) });
});

// ───────────── Quên mật khẩu: Bước 1 - Gửi OTP ─────────────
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

  await otps.verifyOtp({ email, purpose: 'reset_password', code: otp, consume: true });

  const expiresInSeconds = 600;
  const resetToken = signScopedToken({ purpose: 'reset_password', sub: user.id, email: user.email }, expiresInSeconds);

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
  } else {
    await otps.verifyOtp({ email, purpose: 'reset_password', code: otp, consume: true });
  }

  const passwordHash = await bcrypt.hash(newPassword, 10);
  await users.updatePassword(user.id, passwordHash);

  res.json({ message: 'Đặt lại mật khẩu thành công. Bạn có thể đăng nhập bằng mật khẩu mới.' });
});

// ───────────── Đăng nhập / Đăng ký bằng Google ─────────────
router.post('/google', validate(googleAuthSchema), async (req, res) => {
  const { credential } = req.validated;
  const profile = await verifyGoogleIdToken(credential);

  let user = (await users.findByGoogleId(profile.googleId)) || (await users.findByEmail(profile.email));

  if (user) {
    if (!user.is_active) throw forbidden('Tài khoản đã bị khoá');
    if (!user.google_id || !user.avatar_url || !user.email_verified) {
      user = await users.linkGoogleAccount(user.id, {
        googleId: profile.googleId,
        avatarUrl: profile.avatarUrl,
      });
    }
    return res.json({
      needsRegistration: false,
      isNewUser: false,
      accessToken: signToken(user),
      user: await users.toUserWithAddresses(user),
    });
  }

  // Tài khoản mới -> yêu cầu chọn vai trò và nhập số điện thoại thực để hoàn tất đăng ký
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
  const { registrationToken, fullName, phone, address, role } = req.validated;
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

  const { row, user } = await users.createWithAddress(
    {
      email: payload.email,
      passwordHash: null,
      fullName: fullName || payload.fullName,
      phone,
      role,
      googleId: payload.googleId,
      avatarUrl: payload.avatarUrl || null,
      authProvider: 'google',
      emailVerified: true,
    },
    address,
  );

  res.status(201).json({
    isNewUser: true,
    accessToken: signToken(row),
    user,
  });
});

module.exports = router;
