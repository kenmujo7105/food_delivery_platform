const googleClientId = (process.env.GOOGLE_CLIENT_ID || '').trim();
const googleAndroidClientId = (process.env.GOOGLE_ANDROID_CLIENT_ID || '').trim();
const googleIosClientId = (process.env.GOOGLE_IOS_CLIENT_ID || '').trim();
const googleClientIds = [...new Set([googleClientId, googleAndroidClientId, googleIosClientId].filter(Boolean))];

module.exports = {
  serviceName: process.env.SERVICE_NAME || 'auth-service',
  serviceHost: process.env.SERVICE_HOST || 'localhost',
  port: Number(process.env.PORT || 3001),
  consulUrl: process.env.CONSUL_URL || '',
  databaseUrl: process.env.DATABASE_URL || 'postgres://postgres:postgres@localhost:5432/auth_db',
  jwtSecret: process.env.JWT_SECRET || 'dev_secret_change_me',
  jwtExpiresIn: process.env.JWT_EXPIRES_IN || '1d',
  googleClientId,
  googleAndroidClientId,
  googleIosClientId,
  googleClientIds,
  otp: {
    ttlSeconds: Number(process.env.OTP_TTL_SECONDS || 300),
    resendCooldownSeconds: Number(process.env.OTP_RESEND_COOLDOWN_SECONDS || 60),
    maxAttempts: Number(process.env.OTP_MAX_ATTEMPTS || 5),
    exposeDev: process.env.OTP_EXPOSE_DEV !== 'false',
  },
  smtp: {
    host: (process.env.SMTP_HOST || '').trim(),
    port: Number(process.env.SMTP_PORT || 587),
    secure: process.env.SMTP_SECURE === 'true',
    user: (process.env.SMTP_USER || '').trim(),
    pass: (process.env.SMTP_PASS || '').trim(),
    from: (process.env.SMTP_FROM || 'FoodFast <no-reply@foodfast.local>').trim(),
  },
};
