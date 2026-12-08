const crypto = require('crypto');
const db = require('../db');
const config = require('../config');
const { badRequest, tooManyRequests } = require('../lib/errors');

function hashCode(email, purpose, code) {
  return crypto
    .createHmac('sha256', config.jwtSecret)
    .update(`${email.toLowerCase()}:${purpose}:${code}`)
    .digest('hex');
}

function generateSixDigitOtp() {
  return crypto.randomInt(100000, 1000000).toString();
}

async function createOtp({ email, purpose }) {
  const normalizedEmail = email.toLowerCase();
  const { ttlSeconds, resendCooldownSeconds } = config.otp;

  const { rows: recent } = await db.query(
    `SELECT created_at
     FROM otp_codes
     WHERE email = $1 AND purpose = $2
     ORDER BY created_at DESC
     LIMIT 1`,
    [normalizedEmail, purpose],
  );

  if (recent.length > 0) {
    const elapsedSec = Math.floor((Date.now() - new Date(recent[0].created_at).getTime()) / 1000);
    if (elapsedSec < resendCooldownSeconds) {
      const retryAfter = resendCooldownSeconds - elapsedSec;
      throw tooManyRequests(`Vui lòng chờ ${retryAfter} giây trước khi gửi lại mã OTP`, { retryAfter });
    }
  }

  // Vô hiệu hoá các mã cũ chưa sử dụng của cùng email + mục đích
  await db.query(
    `UPDATE otp_codes
     SET consumed_at = NOW()
     WHERE email = $1 AND purpose = $2 AND consumed_at IS NULL`,
    [normalizedEmail, purpose],
  );

  const code = generateSixDigitOtp();
  const codeHash = hashCode(normalizedEmail, purpose, code);

  await db.query(
    `INSERT INTO otp_codes (email, purpose, code_hash, expires_at)
     VALUES ($1, $2, $3, NOW() + ($4 || ' seconds')::interval)`,
    [normalizedEmail, purpose, codeHash, String(ttlSeconds)],
  );

  return {
    code,
    expiresInSeconds: ttlSeconds,
    resendAfterSeconds: resendCooldownSeconds,
  };
}

async function verifyOtp({ email, purpose, code, consume = true }) {
  const normalizedEmail = email.toLowerCase();
  const { maxAttempts } = config.otp;

  const { rows } = await db.query(
    `SELECT *
     FROM otp_codes
     WHERE email = $1 AND purpose = $2 AND consumed_at IS NULL
     ORDER BY created_at DESC
     LIMIT 1`,
    [normalizedEmail, purpose],
  );

  const record = rows[0];
  if (!record) {
    throw badRequest('Mã OTP không tồn tại hoặc đã được sử dụng. Vui lòng yêu cầu gửi lại mã mới.');
  }

  if (new Date(record.expires_at).getTime() <= Date.now()) {
    await db.query('UPDATE otp_codes SET consumed_at = NOW() WHERE id = $1', [record.id]);
    throw badRequest('Mã OTP đã hết hạn. Vui lòng yêu cầu gửi lại mã mới.');
  }

  if (record.attempts >= maxAttempts) {
    await db.query('UPDATE otp_codes SET consumed_at = NOW() WHERE id = $1', [record.id]);
    throw badRequest('Bạn đã nhập sai OTP quá nhiều lần. Vui lòng yêu cầu mã OTP mới.');
  }

  const expectedBuf = Buffer.from(record.code_hash, 'hex');
  const actualBuf = Buffer.from(hashCode(normalizedEmail, purpose, code.trim()), 'hex');
  const isMatch = expectedBuf.length === actualBuf.length && crypto.timingSafeEqual(expectedBuf, actualBuf);

  if (!isMatch) {
    const nextAttempts = record.attempts + 1;
    const remaining = Math.max(0, maxAttempts - nextAttempts);
    if (remaining === 0) {
      await db.query('UPDATE otp_codes SET attempts = $2, consumed_at = NOW() WHERE id = $1', [record.id, nextAttempts]);
      throw badRequest('Mã OTP không đúng và đã bị huỷ do nhập sai quá số lần cho phép. Vui lòng gửi lại mã mới.');
    }
    await db.query('UPDATE otp_codes SET attempts = $2 WHERE id = $1', [record.id, nextAttempts]);
    throw badRequest(`Mã OTP không chính xác (còn ${remaining} lần thử)`);
  }

  if (consume) {
    await db.query('UPDATE otp_codes SET consumed_at = NOW() WHERE id = $1', [record.id]);
  }

  return record;
}

module.exports = { createOtp, verifyOtp };
