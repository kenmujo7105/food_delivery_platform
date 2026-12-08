const bcrypt = require('bcryptjs');
const db = require('./index');

async function migrate() {
  await db.query(`
    CREATE TABLE IF NOT EXISTS users (
      id             UUID PRIMARY KEY DEFAULT gen_random_uuid(),
      email          VARCHAR(255) NOT NULL UNIQUE,
      password_hash  TEXT,
      full_name      VARCHAR(255) NOT NULL,
      phone          VARCHAR(20),
      address        TEXT,
      role           VARCHAR(30) NOT NULL
                     CHECK (role IN ('customer', 'restaurant_owner', 'shipper', 'admin')),
      google_id      VARCHAR(255) UNIQUE,
      avatar_url     TEXT,
      auth_provider  VARCHAR(30) NOT NULL DEFAULT 'local',
      email_verified BOOLEAN NOT NULL DEFAULT FALSE,
      is_active      BOOLEAN NOT NULL DEFAULT TRUE,
      created_at     TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      updated_at     TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );

    ALTER TABLE users ALTER COLUMN password_hash DROP NOT NULL;
    ALTER TABLE users ADD COLUMN IF NOT EXISTS google_id VARCHAR(255);
    ALTER TABLE users ADD COLUMN IF NOT EXISTS avatar_url TEXT;
    ALTER TABLE users ADD COLUMN IF NOT EXISTS auth_provider VARCHAR(30) NOT NULL DEFAULT 'local';
    ALTER TABLE users ADD COLUMN IF NOT EXISTS email_verified BOOLEAN NOT NULL DEFAULT FALSE;

    CREATE UNIQUE INDEX IF NOT EXISTS idx_users_google_id ON users(google_id) WHERE google_id IS NOT NULL;
    CREATE INDEX IF NOT EXISTS idx_users_role ON users(role);
    CREATE INDEX IF NOT EXISTS idx_users_phone ON users(phone) WHERE phone IS NOT NULL;

    CREATE TABLE IF NOT EXISTS otp_codes (
      id           UUID PRIMARY KEY DEFAULT gen_random_uuid(),
      email        VARCHAR(255) NOT NULL,
      purpose      VARCHAR(30) NOT NULL CHECK (purpose IN ('register', 'reset_password')),
      code_hash    TEXT NOT NULL,
      attempts     INT NOT NULL DEFAULT 0,
      expires_at   TIMESTAMPTZ NOT NULL,
      consumed_at  TIMESTAMPTZ,
      created_at   TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );

    CREATE INDEX IF NOT EXISTS idx_otp_email_purpose ON otp_codes(email, purpose, created_at DESC);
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
      `INSERT INTO users (id, email, password_hash, full_name, phone, address, role, email_verified)
       VALUES ($1, $2, $3, $4, $5, $6, $7, TRUE)
       ON CONFLICT (email) DO NOTHING`,
      [u.id, u.email, hash, u.fullName, u.phone, u.address || null, u.role],
    );
  }
  console.log('[db] demo users seeded');
}

module.exports = { migrate, seed };
