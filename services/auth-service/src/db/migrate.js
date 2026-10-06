const bcrypt = require('bcryptjs');
const db = require('./index');

async function migrate() {
  await db.query(`
    CREATE TABLE IF NOT EXISTS users (
      id            UUID PRIMARY KEY DEFAULT gen_random_uuid(),
      email         VARCHAR(255) NOT NULL UNIQUE,
      password_hash TEXT NOT NULL,
      full_name     VARCHAR(255) NOT NULL,
      phone         VARCHAR(20),
      address       TEXT,
      role          VARCHAR(30) NOT NULL
                    CHECK (role IN ('customer', 'restaurant_owner', 'shipper', 'admin')),
      is_active     BOOLEAN NOT NULL DEFAULT TRUE,
      created_at    TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      updated_at    TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );
    CREATE INDEX IF NOT EXISTS idx_users_role ON users(role);
  `);
  console.log('[db] migration done');
}

/**
 * Tài khoản demo với UUID cố định để các service khác (vd: Restaurant)
 * có thể seed dữ liệu tham chiếu tới chủ nhà hàng. Mật khẩu: 123456
 */
const DEMO_USERS = [
  { id: '00000000-0000-4000-8000-000000000001', email: 'admin@food.local', fullName: 'Quản trị viên', role: 'admin', phone: '0900000001' },
  { id: '00000000-0000-4000-8000-000000000002', email: 'owner@food.local', fullName: 'Chủ quán Phở Hà Nội', role: 'restaurant_owner', phone: '0900000002' },
  { id: '00000000-0000-4000-8000-000000000005', email: 'owner2@food.local', fullName: 'Chủ quán Sushi Tokyo', role: 'restaurant_owner', phone: '0900000005' },
  { id: '00000000-0000-4000-8000-000000000003', email: 'customer@food.local', fullName: 'Nguyễn Văn Khách', role: 'customer', phone: '0900000003', address: '268 Lý Thường Kiệt, Q.10, TP.HCM' },
  { id: '00000000-0000-4000-8000-000000000004', email: 'shipper@food.local', fullName: 'Trần Văn Giao', role: 'shipper', phone: '0900000004' },
];

async function seed() {
  const hash = await bcrypt.hash('123456', 10);
  for (const u of DEMO_USERS) {
    await db.query(
      `INSERT INTO users (id, email, password_hash, full_name, phone, address, role)
       VALUES ($1, $2, $3, $4, $5, $6, $7)
       ON CONFLICT (email) DO NOTHING`,
      [u.id, u.email, hash, u.fullName, u.phone, u.address || null, u.role],
    );
  }
  console.log('[db] demo users seeded');
}

module.exports = { migrate, seed };
