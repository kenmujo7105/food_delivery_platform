const jwt = require('jsonwebtoken');
const crypto = require('crypto');
const config = require('./config');
const { publicRoutes } = require('./routes');

const IDENTITY_HEADERS = ['x-user-id', 'x-user-role', 'x-user-email', 'x-user-profile-id', 'x-user-roles'];

/** Gắn mã định danh cho mỗi request để truy vết log xuyên suốt các service. */
function requestId(req, res, next) {
  const id = req.headers['x-request-id'] || crypto.randomUUID();
  req.headers['x-request-id'] = id;
  res.setHeader('x-request-id', id);
  next();
}

/**
 * Xác thực tập trung tại Gateway:
 * - Xoá mọi header danh tính do client tự gửi (chống giả mạo)
 * - Verify JWT, nếu hợp lệ thì chuyển tiếp danh tính qua header nội bộ
 * - Route không public mà thiếu/sai token -> 401
 */
function authenticate(req, res, next) {
  IDENTITY_HEADERS.forEach((h) => delete req.headers[h]);

  const fullPath = req.baseUrl + req.path; // middleware mount tại /api nên req.path đã bị cắt prefix
  const isPublic = publicRoutes.some((r) => r.method === req.method && r.pattern.test(fullPath));
  const header = req.headers.authorization || '';
  const token = header.startsWith('Bearer ') ? header.slice(7) : null;

  if (!token) {
    if (isPublic) return next();
    return res.status(401).json({ error: { message: 'Authentication required' } });
  }

  try {
    const payload = jwt.verify(token, config.jwtSecret);
    if (
      !payload ||
      payload.purpose ||
      (payload.tokenType && payload.tokenType !== 'access') ||
      !payload.sub ||
      !payload.role
    ) {
      return res.status(401).json({ error: { message: 'Invalid token' } });
    }
    req.headers['x-user-id'] = payload.sub;
    req.headers['x-user-role'] = payload.role;
    req.headers['x-user-email'] = payload.email;
    if (payload.profileId) {
      req.headers['x-user-profile-id'] = String(payload.profileId);
    }
    req.headers['x-user-roles'] = Array.isArray(payload.roles)
      ? payload.roles.join(',')
      : String(payload.role || '');
    next();
  } catch (err) {
    res.status(401).json({ error: { message: err.name === 'TokenExpiredError' ? 'Token expired' : 'Invalid token' } });
  }
}

module.exports = { requestId, authenticate };
