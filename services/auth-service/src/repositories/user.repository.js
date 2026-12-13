const db = require('../db');
const addressRepo = require('./address.repository');
const roleProfileRepo = require('./role-profile.repository');
const { getAvailableRolesToAdd } = require('../lib/role-rules');

const toUser = (row, { addresses = null, roleProfiles = null, activeRole = null } = {}) => {
  if (!row) return null;
  const normalizedAddresses = Array.isArray(addresses) ? addresses : undefined;
  const defaultAddress = normalizedAddresses
    ? normalizedAddresses.find((a) => a.isDefault) || normalizedAddresses[0] || null
    : undefined;

  const profiles = Array.isArray(roleProfiles)
    ? roleProfiles
    : [
        {
          id: null,
          userId: row.id,
          role: row.default_role || row.role,
          displayName: row.full_name,
          contactPhone: row.phone || null,
          status: row.is_active ? 'active' : 'suspended',
          metadata: {},
          isDefault: true,
          createdAt: row.created_at,
          updatedAt: row.updated_at,
        },
      ];

  const activeProfiles = profiles.filter((p) => p.status === 'active');
  const activeRoleNames = activeProfiles.map((p) => p.role);
  const allOwnedRoleNames = profiles.map((p) => p.role);
  const defaultProfile = profiles.find((p) => p.isDefault) || activeProfiles[0] || profiles[0];
  const resolvedDefaultRole = row.default_role || defaultProfile?.role || row.role;
  const resolvedActiveRole =
    activeRole ||
    (row.last_active_role && activeRoleNames.includes(row.last_active_role) ? row.last_active_role : null) ||
    (activeRoleNames.includes(resolvedDefaultRole) ? resolvedDefaultRole : null) ||
    activeRoleNames[0] ||
    resolvedDefaultRole;
  const activeProfile =
    profiles.find((p) => p.role === resolvedActiveRole) || defaultProfile || null;

  return {
    id: row.id,
    email: row.email,
    fullName: row.full_name,
    phone: row.phone,
    address: defaultAddress ? defaultAddress.formattedAddress : row.address,
    ...(normalizedAddresses !== undefined ? { addresses: normalizedAddresses, defaultAddress } : {}),
    // Giữ nguyên `role` = activeRole để tương thích ngược toàn bộ client & downstream
    role: resolvedActiveRole,
    activeRole: resolvedActiveRole,
    activeProfile,
    defaultRole: resolvedDefaultRole,
    lastActiveRole: row.last_active_role || resolvedDefaultRole,
    roles: activeRoleNames,
    roleProfiles: profiles,
    availableRolesToAdd: getAvailableRolesToAdd(allOwnedRoleNames),
    avatarUrl: row.avatar_url || null,
    authProvider: row.auth_provider || 'local',
    emailVerified: Boolean(row.email_verified),
    hasPassword: Boolean(row.password_hash),
    isActive: row.is_active,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
};

async function toUserWithContext(row, { activeRole = null, includeAddresses = true } = {}, conn = db) {
  if (!row) return null;
  const [addresses, roleProfiles] = await Promise.all([
    includeAddresses ? addressRepo.listByUserId(row.id, conn) : Promise.resolve(null),
    roleProfileRepo.listByUserId(row.id, conn),
  ]);
  return toUser(row, { addresses, roleProfiles, activeRole });
}

// Giữ alias tương thích ngược
async function toUserWithAddresses(row, conn = db, activeRole = null) {
  return toUserWithContext(row, { activeRole, includeAddresses: true }, conn);
}

async function findByEmail(email) {
  const { rows } = await db.query('SELECT * FROM users WHERE email = $1', [email.toLowerCase()]);
  return rows[0];
}

async function findByPhone(phone) {
  if (!phone) return null;
  const { rows } = await db.query('SELECT * FROM users WHERE phone = $1', [phone]);
  return rows[0];
}

async function findByGoogleId(googleId) {
  if (!googleId) return null;
  const { rows } = await db.query('SELECT * FROM users WHERE google_id = $1', [googleId]);
  return rows[0];
}

async function findById(id) {
  const { rows } = await db.query('SELECT * FROM users WHERE id = $1', [id]);
  return rows[0];
}

async function create(
  {
    email,
    passwordHash = null,
    fullName,
    phone,
    address,
    role,
    googleId = null,
    avatarUrl = null,
    authProvider = 'local',
    emailVerified = false,
  },
  conn = db,
) {
  const { rows } = await conn.query(
    `INSERT INTO users (
       email, password_hash, full_name, phone, address, role, default_role, last_active_role,
       google_id, avatar_url, auth_provider, email_verified
     )
     VALUES ($1, $2, $3, $4, $5, $6, $6, $6, $7, $8, $9, $10) RETURNING *`,
    [
      email.toLowerCase(),
      passwordHash,
      fullName,
      phone || null,
      typeof address === 'string' ? address : address?.formattedAddress || null,
      role,
      googleId,
      avatarUrl,
      authProvider,
      emailVerified,
    ],
  );
  return rows[0];
}

async function createWithAddress(userData, initialAddress) {
  const roles =
    Array.isArray(userData.roles) && userData.roles.length > 0
      ? userData.roles
      : [userData.role || 'customer'];
  const primaryRole = roles[0];

  return db.withTransaction(async (client) => {
    const userRow = await create(
      { ...userData, role: primaryRole, address: initialAddress.formattedAddress },
      client,
    );
    const [createdProfiles, createdAddr] = await Promise.all([
      roleProfileRepo.createInitialProfiles(client, userRow.id, {
        roles,
        fullName: userData.fullName,
        phone: userData.phone,
        profileMetaByRole: userData.profileMetaByRole || {},
      }),
      addressRepo.insertWithClient(client, userRow.id, initialAddress, {
        forceDefault: true,
      }),
    ]);

    return {
      row: userRow,
      roleProfiles: createdProfiles,
      activeProfile: createdProfiles[0],
      user: toUser(userRow, {
        addresses: [createdAddr],
        roleProfiles: createdProfiles,
        activeRole: primaryRole,
      }),
    };
  });
}

async function linkGoogleAccount(id, { googleId, avatarUrl }) {
  const { rows } = await db.query(
    `UPDATE users SET
       google_id = COALESCE(google_id, $2),
       avatar_url = COALESCE(avatar_url, $3),
       email_verified = TRUE,
       updated_at = NOW()
     WHERE id = $1 RETURNING *`,
    [id, googleId, avatarUrl || null],
  );
  return rows[0];
}

async function updateProfile(id, { fullName, phone, address }) {
  const { rows } = await db.query(
    `UPDATE users SET
       full_name = COALESCE($2, full_name),
       phone     = COALESCE($3, phone),
       address   = COALESCE($4, address),
       updated_at = NOW()
     WHERE id = $1 RETURNING *`,
    [id, fullName ?? null, phone ?? null, address ?? null],
  );
  return rows[0];
}

async function updateLastActiveRole(id, role) {
  const { rows } = await db.query(
    'UPDATE users SET last_active_role = $2, updated_at = NOW() WHERE id = $1 RETURNING *',
    [id, role],
  );
  return rows[0];
}

async function updatePassword(id, passwordHash) {
  await db.query('UPDATE users SET password_hash = $2, updated_at = NOW() WHERE id = $1', [id, passwordHash]);
}

async function setActive(id, isActive) {
  const { rows } = await db.query(
    'UPDATE users SET is_active = $2, updated_at = NOW() WHERE id = $1 RETURNING *',
    [id, isActive],
  );
  return rows[0];
}

async function list({ role, search, page, limit }) {
  const conditions = [];
  const params = [];
  if (role) {
    params.push(role);
    conditions.push(`EXISTS (SELECT 1 FROM role_profiles rp WHERE rp.user_id = users.id AND rp.role = $${params.length})`);
  }
  if (search) {
    params.push(`%${search}%`);
    conditions.push(`(email ILIKE $${params.length} OR full_name ILIKE $${params.length})`);
  }
  const where = conditions.length ? `WHERE ${conditions.join(' AND ')}` : '';
  const { rows: countRows } = await db.query(`SELECT COUNT(*)::int AS total FROM users ${where}`, params);
  params.push(limit, (page - 1) * limit);
  const { rows } = await db.query(
    `SELECT * FROM users ${where} ORDER BY created_at DESC LIMIT $${params.length - 1} OFFSET $${params.length}`,
    params,
  );
  const userIds = rows.map((r) => r.id);
  const [addrMap, profileMap] = await Promise.all([
    addressRepo.listByUserIds(userIds),
    roleProfileRepo.listByUserIds(userIds),
  ]);
  return {
    items: rows.map((r) =>
      toUser(r, {
        addresses: addrMap.get(r.id) || [],
        roleProfiles: profileMap.get(r.id) || [],
      }),
    ),
    total: countRows[0].total,
    page,
    limit,
  };
}

module.exports = {
  toUser,
  toUserWithContext,
  toUserWithAddresses,
  findByEmail,
  findByPhone,
  findByGoogleId,
  findById,
  create,
  createWithAddress,
  linkGoogleAccount,
  updateProfile,
  updateLastActiveRole,
  updatePassword,
  setActive,
  list,
};
