const { OAuth2Client } = require('google-auth-library');
const config = require('../config');
const { badRequest, unauthorized } = require('./errors');

let client = null;

function getClient() {
  if (!config.googleClientIds || config.googleClientIds.length === 0) {
    throw badRequest('Đăng nhập Google chưa được cấu hình (thiếu GOOGLE_CLIENT_ID trên máy chủ)');
  }
  if (!client) {
    client = new OAuth2Client(config.googleClientIds[0]);
  }
  return client;
}

async function verifyGoogleIdToken(idToken) {
  const oauthClient = getClient();
  try {
    const ticket = await oauthClient.verifyIdToken({
      idToken,
      audience: config.googleClientIds,
    });
    const payload = ticket.getPayload();
    if (!payload || !payload.sub || !payload.email) {
      throw unauthorized('Token Google không hợp lệ');
    }
    if (payload.email_verified === false) {
      throw unauthorized('Email Google chưa được xác minh');
    }
    return {
      googleId: payload.sub,
      email: payload.email.toLowerCase(),
      fullName: payload.name || payload.email.split('@')[0],
      avatarUrl: payload.picture || null,
      emailVerified: true,
    };
  } catch (err) {
    if (err.status) throw err;
    throw unauthorized('Xác thực tài khoản Google thất bại hoặc phiên đã hết hạn');
  }
}

module.exports = { verifyGoogleIdToken };
