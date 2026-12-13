const { unauthorized, forbidden, badRequest } = require('../lib/errors');

/**
 * API Gateway đã xác thực JWT và chuyển tiếp danh tính qua header:
 *   x-user-id, x-user-role, x-user-email
 * Service chỉ nhận request từ mạng nội bộ nên tin tưởng các header này.
 */
function requireUser(req, res, next) {
  const id = req.header('x-user-id');
  if (!id) return next(unauthorized('Missing user identity'));
  const rawRoles = req.header('x-user-roles');
  const role = req.header('x-user-role');
  req.user = {
    id,
    role,
    profileId: req.header('x-user-profile-id') || null,
    roles: rawRoles ? rawRoles.split(',').filter(Boolean) : role ? [role] : [],
    email: req.header('x-user-email'),
  };
  next();
}

const requireRole = (...roles) => (req, res, next) => {
  if (!req.user || !roles.includes(req.user.role)) return next(forbidden('Insufficient permission'));
  next();
};

const validate = (schema, source = 'body') => (req, res, next) => {
  const result = schema.safeParse(req[source]);
  if (!result.success) {
    const details = result.error.issues.map((i) => ({ field: i.path.join('.'), message: i.message }));
    return next(badRequest(details[0]?.message || 'Validation failed', details));
  }
  req.validated = result.data;
  next();
};

module.exports = { requireUser, requireRole, validate };
