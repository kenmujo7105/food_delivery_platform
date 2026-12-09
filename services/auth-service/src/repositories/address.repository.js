const db = require('../db');
const { badRequest, notFound } = require('../lib/errors');

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function assertUuid(id) {
  if (!UUID_RE.test(id)) {
    throw notFound('Không tìm thấy địa chỉ');
  }
}

const toAddress = (row) =>
  row && {
    id: row.id,
    userId: row.user_id,
    label: row.label,
    formattedAddress: row.formatted_address,
    detail: row.detail || null,
    latitude: Number(row.latitude),
    longitude: Number(row.longitude),
    placeId: row.place_id || null,
    isDefault: Boolean(row.is_default),
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };

async function listByUserId(userId, conn = db) {
  const { rows } = await conn.query(
    `SELECT * FROM user_addresses
     WHERE user_id = $1
     ORDER BY is_default DESC, created_at DESC`,
    [userId],
  );
  return rows.map(toAddress);
}

async function listByUserIds(userIds, conn = db) {
  if (!userIds || userIds.length === 0) return new Map();
  const { rows } = await conn.query(
    `SELECT * FROM user_addresses
     WHERE user_id = ANY($1)
     ORDER BY is_default DESC, created_at DESC`,
    [userIds],
  );
  const map = new Map();
  for (const row of rows) {
    const addr = toAddress(row);
    const list = map.get(row.user_id) || [];
    list.push(addr);
    map.set(row.user_id, list);
  }
  return map;
}

async function syncUserDefaultAddress(client, userId, formattedAddress) {
  await client.query(
    `UPDATE users SET address = $2, updated_at = NOW() WHERE id = $1`,
    [userId, formattedAddress],
  );
}

async function insertWithClient(client, userId, input, { forceDefault = false } = {}) {
  const { rows: existing } = await client.query(
    `SELECT id, is_default FROM user_addresses WHERE user_id = $1 FOR UPDATE`,
    [userId],
  );
  const shouldBeDefault = forceDefault || Boolean(input.isDefault) || existing.length === 0;

  if (shouldBeDefault && existing.length > 0) {
    await client.query(
      `UPDATE user_addresses SET is_default = FALSE, updated_at = NOW() WHERE user_id = $1 AND is_default = TRUE`,
      [userId],
    );
  }

  const { rows } = await client.query(
    `INSERT INTO user_addresses (
       user_id, label, formatted_address, detail, latitude, longitude, place_id, is_default
     )
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
     RETURNING *`,
    [
      userId,
      input.label || 'Nhà riêng',
      input.formattedAddress,
      input.detail || null,
      input.latitude,
      input.longitude,
      input.placeId || null,
      shouldBeDefault,
    ],
  );

  if (shouldBeDefault) {
    await syncUserDefaultAddress(client, userId, rows[0].formatted_address);
  }

  return toAddress(rows[0]);
}

async function createAddress(userId, input) {
  return db.withTransaction((client) => insertWithClient(client, userId, input));
}

async function updateAddress(userId, addressId, input) {
  assertUuid(addressId);
  return db.withTransaction(async (client) => {
    const { rows: existing } = await client.query(
      `SELECT * FROM user_addresses WHERE id = $1 AND user_id = $2 FOR UPDATE`,
      [addressId, userId],
    );
    if (existing.length === 0) {
      throw notFound('Không tìm thấy địa chỉ');
    }
    const current = existing[0];
    const makeDefault = input.isDefault === true;

    if (makeDefault && !current.is_default) {
      await client.query(
        `UPDATE user_addresses SET is_default = FALSE, updated_at = NOW() WHERE user_id = $1 AND is_default = TRUE`,
        [userId],
      );
    }

    const nextIsDefault = makeDefault ? true : current.is_default;
    const { rows } = await client.query(
      `UPDATE user_addresses SET
         label             = $3,
         formatted_address = $4,
         detail            = $5,
         latitude          = $6,
         longitude         = $7,
         place_id          = $8,
         is_default        = $9,
         updated_at        = NOW()
       WHERE id = $1 AND user_id = $2
       RETURNING *`,
      [
        addressId,
        userId,
        input.label || current.label,
        input.formattedAddress,
        input.detail ?? null,
        input.latitude,
        input.longitude,
        input.placeId ?? null,
        nextIsDefault,
      ],
    );

    if (nextIsDefault) {
      await syncUserDefaultAddress(client, userId, rows[0].formatted_address);
    }

    return toAddress(rows[0]);
  });
}

async function setDefaultAddress(userId, addressId) {
  assertUuid(addressId);
  return db.withTransaction(async (client) => {
    const { rows: existing } = await client.query(
      `SELECT * FROM user_addresses WHERE id = $1 AND user_id = $2 FOR UPDATE`,
      [addressId, userId],
    );
    if (existing.length === 0) {
      throw notFound('Không tìm thấy địa chỉ');
    }

    await client.query(
      `UPDATE user_addresses SET is_default = FALSE, updated_at = NOW() WHERE user_id = $1 AND is_default = TRUE`,
      [userId],
    );

    const { rows } = await client.query(
      `UPDATE user_addresses SET is_default = TRUE, updated_at = NOW() WHERE id = $1 AND user_id = $2 RETURNING *`,
      [addressId, userId],
    );

    await syncUserDefaultAddress(client, userId, rows[0].formatted_address);
    return toAddress(rows[0]);
  });
}

async function deleteAddress(userId, addressId) {
  assertUuid(addressId);
  return db.withTransaction(async (client) => {
    const { rows } = await client.query(
      `SELECT * FROM user_addresses WHERE user_id = $1 ORDER BY is_default DESC, created_at DESC FOR UPDATE`,
      [userId],
    );
    const target = rows.find((r) => r.id === addressId);
    if (!target) {
      throw notFound('Không tìm thấy địa chỉ');
    }
    if (rows.length <= 1) {
      throw badRequest('Mỗi tài khoản phải có ít nhất 1 địa chỉ. Vui lòng thêm địa chỉ khác trước khi xoá.');
    }

    await client.query(`DELETE FROM user_addresses WHERE id = $1 AND user_id = $2`, [addressId, userId]);

    if (target.is_default) {
      const replacement = rows.find((r) => r.id !== addressId);
      if (replacement) {
        await client.query(
          `UPDATE user_addresses SET is_default = TRUE, updated_at = NOW() WHERE id = $1`,
          [replacement.id],
        );
        await syncUserDefaultAddress(client, userId, replacement.formatted_address);
      }
    }

    return listByUserId(userId, client);
  });
}

module.exports = {
  toAddress,
  listByUserId,
  listByUserIds,
  insertWithClient,
  createAddress,
  updateAddress,
  setDefaultAddress,
  deleteAddress,
};
