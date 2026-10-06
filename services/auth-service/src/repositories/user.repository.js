const db = require('../db');

const toUser = (row) =>
  row && {
    id: row.id,
    email: row.email,
    fullName: row.full_name,
    phone: row.phone,
    address: row.address,
    role: row.role,
    isActive: row.is_active,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };

async function findByEmail(email) {
  const { rows } = await db.query('SELECT * FROM users WHERE email = $1', [email.toLowerCase()]);
  return rows[0];
}

async function findById(id) {
  const { rows } = await db.query('SELECT * FROM users WHERE id = $1', [id]);
  return rows[0];
}

async function create({ email, passwordHash, fullName, phone, address, role }) {
  const { rows } = await db.query(
    `INSERT INTO users (email, password_hash, full_name, phone, address, role)
     VALUES ($1, $2, $3, $4, $5, $6) RETURNING *`,
    [email.toLowerCase(), passwordHash, fullName, phone || null, address || null, role],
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
    conditions.push(`role = $${params.length}`);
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
  return { items: rows.map(toUser), total: countRows[0].total, page, limit };
}

module.exports = { toUser, findByEmail, findById, create, updateProfile, updatePassword, setActive, list };
