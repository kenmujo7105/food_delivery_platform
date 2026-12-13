const db = require('../db');
const { notFound, badRequest } = require('../lib/errors');
const { validateAddingRoles, mapPgRoleError } = require('../lib/role-rules');

const toRoleProfile = (row) =>
  row && {
    id: row.id,
    userId: row.user_id,
    role: row.role,
    displayName: row.display_name,
    contactPhone: row.contact_phone || null,
    status: row.status,
    metadata: row.metadata && typeof row.metadata === 'object' ? row.metadata : {},
    isDefault: Boolean(row.is_default),
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };

async function listByUserId(userId, conn = db) {
  const { rows } = await conn.query(
    `SELECT * FROM role_profiles
     WHERE user_id = $1
     ORDER BY is_default DESC, created_at ASC`,
    [userId],
  );
  return rows.map(toRoleProfile);
}

async function listByUserIds(userIds, conn = db) {
  if (!userIds || userIds.length === 0) return new Map();
  const { rows } = await conn.query(
    `SELECT * FROM role_profiles
     WHERE user_id = ANY($1)
     ORDER BY is_default DESC, created_at ASC`,
    [userIds],
  );
  const map = new Map();
  for (const row of rows) {
    const profile = toRoleProfile(row);
    const list = map.get(row.user_id) || [];
    list.push(profile);
    map.set(row.user_id, list);
  }
  return map;
}

async function findByUserIdAndRole(userId, role, conn = db) {
  const { rows } = await conn.query(
    'SELECT * FROM role_profiles WHERE user_id = $1 AND role = $2',
    [userId, role],
  );
  return toRoleProfile(rows[0]);
}

async function createInitialProfiles(client, userId, { roles, fullName, phone, profileMetaByRole = {} }) {
  const created = [];
  for (let i = 0; i < roles.length; i++) {
    const role = roles[i];
    const override = profileMetaByRole[role] || {};
    try {
      const { rows } = await client.query(
        `INSERT INTO role_profiles (
           user_id, role, display_name, contact_phone, status, metadata, is_default
         )
         VALUES ($1, $2, $3, $4, 'active', $5::jsonb, $6)
         RETURNING *`,
        [
          userId,
          role,
          override.displayName || fullName,
          override.contactPhone || phone || null,
          JSON.stringify(override.metadata || {}),
          i === 0,
        ],
      );
      created.push(toRoleProfile(rows[0]));
    } catch (err) {
      throw mapPgRoleError(err);
    }
  }
  return created;
}

async function addRoleProfile(
  userId,
  { role, displayName, contactPhone, metadata = {}, makeDefault = false },
) {
  return db.withTransaction(async (client) => {
    const { rows: userRows } = await client.query(
      'SELECT * FROM users WHERE id = $1 FOR UPDATE',
      [userId],
    );
    const account = userRows[0];
    if (!account) throw notFound('Không tìm thấy tài khoản');

    const { rows: existingRows } = await client.query(
      'SELECT * FROM role_profiles WHERE user_id = $1 ORDER BY is_default DESC, created_at ASC',
      [userId],
    );
    const existingRoles = existingRows.map((r) => r.role);
    validateAddingRoles(existingRoles, [role]);

    const shouldBeDefault = makeDefault || existingRows.length === 0;
    if (shouldBeDefault && existingRows.length > 0) {
      await client.query(
        'UPDATE role_profiles SET is_default = FALSE, updated_at = NOW() WHERE user_id = $1 AND is_default = TRUE',
        [userId],
      );
    }

    let insertedRow;
    try {
      const { rows } = await client.query(
        `INSERT INTO role_profiles (
           user_id, role, display_name, contact_phone, status, metadata, is_default
         )
         VALUES ($1, $2, $3, $4, 'active', $5::jsonb, $6)
         RETURNING *`,
        [
          userId,
          role,
          (displayName && displayName.trim()) || account.full_name,
          contactPhone || account.phone || null,
          JSON.stringify(metadata || {}),
          shouldBeDefault,
        ],
      );
      insertedRow = rows[0];
    } catch (err) {
      throw mapPgRoleError(err);
    }

    if (shouldBeDefault) {
      await client.query(
        'UPDATE users SET role = $2, default_role = $2, updated_at = NOW() WHERE id = $1',
        [userId, role],
      );
    }

    const profiles = await listByUserId(userId, client);
    return {
      profile: toRoleProfile(insertedRow),
      profiles,
      account,
    };
  });
}

async function updateRoleProfile(userId, role, { displayName, contactPhone, metadata }) {
  return db.withTransaction(async (client) => {
    const { rows: existing } = await client.query(
      'SELECT * FROM role_profiles WHERE user_id = $1 AND role = $2 FOR UPDATE',
      [userId, role],
    );
    if (existing.length === 0) {
      throw notFound('Không tìm thấy hồ sơ vai trò này trên tài khoản của bạn');
    }

    const current = existing[0];
    const nextMeta =
      metadata && typeof metadata === 'object'
        ? { ...(current.metadata || {}), ...metadata }
        : current.metadata || {};

    const { rows } = await client.query(
      `UPDATE role_profiles SET
         display_name  = COALESCE($3, display_name),
         contact_phone = COALESCE($4, contact_phone),
         metadata      = $5::jsonb,
         updated_at    = NOW()
       WHERE user_id = $1 AND role = $2
       RETURNING *`,
      [
        userId,
        role,
        displayName !== undefined ? displayName : null,
        contactPhone !== undefined ? contactPhone : null,
        JSON.stringify(nextMeta),
      ],
    );
    return toRoleProfile(rows[0]);
  });
}

async function setDefaultRole(userId, role) {
  return db.withTransaction(async (client) => {
    const { rows: existing } = await client.query(
      'SELECT * FROM role_profiles WHERE user_id = $1 AND role = $2 FOR UPDATE',
      [userId, role],
    );
    if (existing.length === 0) {
      throw notFound('Tài khoản chưa sở hữu vai trò này');
    }
    if (existing[0].status !== 'active') {
      throw badRequest('Chỉ có thể đặt vai trò đang hoạt động làm mặc định');
    }

    await client.query(
      'UPDATE role_profiles SET is_default = FALSE, updated_at = NOW() WHERE user_id = $1 AND is_default = TRUE',
      [userId],
    );
    const { rows } = await client.query(
      'UPDATE role_profiles SET is_default = TRUE, updated_at = NOW() WHERE user_id = $1 AND role = $2 RETURNING *',
      [userId, role],
    );
    await client.query(
      'UPDATE users SET role = $2, default_role = $2, updated_at = NOW() WHERE id = $1',
      [userId, role],
    );
    return toRoleProfile(rows[0]);
  });
}

async function setProfileStatus(userId, role, status) {
  return db.withTransaction(async (client) => {
    const { rows: existing } = await client.query(
      'SELECT * FROM role_profiles WHERE user_id = $1 AND role = $2 FOR UPDATE',
      [userId, role],
    );
    if (existing.length === 0) {
      throw notFound('Không tìm thấy hồ sơ vai trò này');
    }

    const { rows } = await client.query(
      'UPDATE role_profiles SET status = $3, updated_at = NOW() WHERE user_id = $1 AND role = $2 RETURNING *',
      [userId, role, status],
    );

    // Nếu vai trò mặc định bị khoá, chuyển default sang một vai trò khác còn active (nếu có)
    if (status !== 'active' && existing[0].is_default) {
      const { rows: fallbackRows } = await client.query(
        `SELECT role FROM role_profiles
         WHERE user_id = $1 AND role <> $2 AND status = 'active'
         ORDER BY created_at ASC LIMIT 1`,
        [userId, role],
      );
      if (fallbackRows[0]) {
        const nextDefault = fallbackRows[0].role;
        await client.query(
          'UPDATE role_profiles SET is_default = FALSE, updated_at = NOW() WHERE user_id = $1 AND is_default = TRUE',
          [userId],
        );
        await client.query(
          'UPDATE role_profiles SET is_default = TRUE, updated_at = NOW() WHERE user_id = $1 AND role = $2',
          [userId, nextDefault],
        );
        await client.query(
          'UPDATE users SET role = $2, default_role = $2, updated_at = NOW() WHERE id = $1',
          [userId, nextDefault],
        );
      }
    }

    return toRoleProfile(rows[0]);
  });
}

module.exports = {
  toRoleProfile,
  listByUserId,
  listByUserIds,
  findByUserIdAndRole,
  createInitialProfiles,
  addRoleProfile,
  updateRoleProfile,
  setDefaultRole,
  setProfileStatus,
};
