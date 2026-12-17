const jwt = require('jsonwebtoken');
const config = require('../config');
const { badRequest } = require('./errors');

function signAccessToken(accountRow, activeProfile, activeRoles) {
  const role = activeProfile?.role || accountRow.default_role || accountRow.role;
  const roles = Array.isArray(activeRoles) && activeRoles.length > 0 ? activeRoles : [role];
  return jwt.sign(
    {
      tokenType: 'access',
      sub: accountRow.id,
      role,
      profileId: activeProfile?.id || null,
      roles,
      email: accountRow.email,
      name: activeProfile?.displayName || accountRow.full_name,
    },
    config.jwtSecret,
    { expiresIn: config.jwtExpiresIn },
  );
}

function signScopedToken(payload, expiresIn) {
  return jwt.sign({ tokenType: 'scoped', ...payload }, config.jwtSecret, { expiresIn });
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

module.exports = {
  signAccessToken,
  signScopedToken,
  verifyScopedToken,
};
