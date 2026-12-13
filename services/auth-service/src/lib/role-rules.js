const { badRequest, conflict } = require('./errors');

const ALL_ROLES = ['customer', 'restaurant_owner', 'shipper', 'admin'];
const SELF_SERVICE_ROLES = ['customer', 'restaurant_owner', 'shipper'];
const MAX_SELF_SERVICE_ROLES = 2;

const ROLE_LABELS = {
  customer: 'Khách hàng',
  restaurant_owner: 'Chủ quán',
  shipper: 'Shipper',
  admin: 'Quản trị viên',
};

function hasOwnerAndShipperConflict(roles) {
  const set = new Set(roles);
  return set.has('restaurant_owner') && set.has('shipper');
}

function getSelfServiceRoles(roles) {
  return [...new Set((roles || []).filter((r) => SELF_SERVICE_ROLES.includes(r)))];
}

function getRoleConflictReason(existingRoles, candidateRole) {
  if (!SELF_SERVICE_ROLES.includes(candidateRole)) {
    return 'Không thể tự đăng ký vai trò này';
  }
  const existingSet = new Set(existingRoles || []);
  if (existingSet.has(candidateRole)) {
    return `Tài khoản đã sở hữu vai trò ${ROLE_LABELS[candidateRole]}`;
  }
  if (candidateRole === 'restaurant_owner' && existingSet.has('shipper')) {
    return 'Không thể kết hợp vai trò Chủ quán và Shipper trên cùng một tài khoản';
  }
  if (candidateRole === 'shipper' && existingSet.has('restaurant_owner')) {
    return 'Không thể kết hợp vai trò Chủ quán và Shipper trên cùng một tài khoản';
  }
  if (getSelfServiceRoles(existingRoles).length >= MAX_SELF_SERVICE_ROLES) {
    return `Mỗi tài khoản chỉ được đăng ký tối đa ${MAX_SELF_SERVICE_ROLES} vai trò`;
  }
  return null;
}

function getAvailableRolesToAdd(existingRoles) {
  return SELF_SERVICE_ROLES.filter((candidate) => !getRoleConflictReason(existingRoles, candidate));
}

/**
 * Chuẩn hoá và kiểm tra danh sách vai trò khi đăng ký mới (1 hoặc tối đa 2 vai trò tương thích).
 * Chấp nhận `roles: [...]` hoặc `role: '...'` để tương thích ngược.
 */
function normalizeRegistrationRoles({ role, roles }) {
  const raw = Array.isArray(roles) && roles.length > 0 ? roles : [role || 'customer'];
  const unique = [...new Set(raw)];

  if (unique.length === 0) {
    throw badRequest('Vui lòng chọn ít nhất 1 vai trò');
  }
  for (const r of unique) {
    if (!SELF_SERVICE_ROLES.includes(r)) {
      throw badRequest(`Vai trò không hợp lệ hoặc không thể tự đăng ký: ${r}`, {
        code: 'INVALID_ROLE',
        role: r,
      });
    }
  }
  if (hasOwnerAndShipperConflict(unique)) {
    throw badRequest('Không thể đăng ký đồng thời vai trò Chủ quán và Shipper trên cùng một tài khoản', {
      code: 'ROLE_CONFLICT',
      conflictingRoles: ['restaurant_owner', 'shipper'],
    });
  }
  if (unique.length > MAX_SELF_SERVICE_ROLES) {
    throw badRequest(`Mỗi tài khoản chỉ được đăng ký tối đa ${MAX_SELF_SERVICE_ROLES} vai trò`, {
      code: 'MAX_ROLES_EXCEEDED',
      maxRoles: MAX_SELF_SERVICE_ROLES,
    });
  }
  return unique;
}

/**
 * Kiểm tra khi gắn thêm 1 (hoặc nhiều) vai trò mới vào Account đã tồn tại.
 */
function validateAddingRoles(existingRoles, targetRoles) {
  const incoming = Array.isArray(targetRoles) ? [...new Set(targetRoles)] : [targetRoles];
  if (incoming.length === 0) {
    throw badRequest('Vui lòng chọn vai trò muốn kích hoạt');
  }

  for (const r of incoming) {
    if (!SELF_SERVICE_ROLES.includes(r)) {
      throw badRequest(`Không thể tự đăng ký vai trò ${ROLE_LABELS[r] || r}`, {
        code: 'INVALID_ROLE',
        role: r,
      });
    }
  }

  const existingSet = new Set(existingRoles || []);
  for (const r of incoming) {
    if (existingSet.has(r)) {
      throw conflict(`Tài khoản đã sở hữu vai trò ${ROLE_LABELS[r]}. Vui lòng đăng nhập hoặc chuyển vai trò.`, {
        code: 'ROLE_ALREADY_EXISTS',
        role: r,
      });
    }
  }

  const combined = [...new Set([...(existingRoles || []), ...incoming])];
  if (hasOwnerAndShipperConflict(combined)) {
    const ownedConflict = existingSet.has('restaurant_owner') ? 'Chủ quán' : 'Shipper';
    const targetConflict = existingSet.has('restaurant_owner') ? 'Shipper' : 'Chủ quán';
    throw conflict(
      `Tài khoản đã có vai trò ${ownedConflict}, không thể đăng ký thêm vai trò ${targetConflict} trên cùng một email`,
      {
        code: 'ROLE_CONFLICT',
        existingRoles: [...existingSet],
        requestedRoles: incoming,
      },
    );
  }

  if (getSelfServiceRoles(combined).length > MAX_SELF_SERVICE_ROLES) {
    throw conflict(`Mỗi tài khoản chỉ được sở hữu tối đa ${MAX_SELF_SERVICE_ROLES} vai trò`, {
      code: 'MAX_ROLES_EXCEEDED',
      maxRoles: MAX_SELF_SERVICE_ROLES,
      existingRoles: [...existingSet],
    });
  }

  return incoming;
}

function mapPgRoleError(err) {
  if (!err) return err;
  const msg = String(err.message || '');
  if (msg.includes('ROLE_CONFLICT')) {
    return conflict('Không thể kết hợp vai trò Chủ quán và Shipper trên cùng một tài khoản', {
      code: 'ROLE_CONFLICT',
    });
  }
  if (msg.includes('MAX_ROLES_EXCEEDED')) {
    return conflict(`Mỗi tài khoản chỉ được đăng ký tối đa ${MAX_SELF_SERVICE_ROLES} vai trò`, {
      code: 'MAX_ROLES_EXCEEDED',
    });
  }
  if (err.code === '23505' && msg.includes('role_profiles')) {
    return conflict('Tài khoản đã sở hữu vai trò này', { code: 'ROLE_ALREADY_EXISTS' });
  }
  return err;
}

module.exports = {
  ALL_ROLES,
  SELF_SERVICE_ROLES,
  MAX_SELF_SERVICE_ROLES,
  ROLE_LABELS,
  hasOwnerAndShipperConflict,
  getSelfServiceRoles,
  getRoleConflictReason,
  getAvailableRolesToAdd,
  normalizeRegistrationRoles,
  validateAddingRoles,
  mapPgRoleError,
};
