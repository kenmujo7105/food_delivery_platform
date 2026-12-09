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

    CREATE TABLE IF NOT EXISTS user_addresses (
      id                UUID PRIMARY KEY DEFAULT gen_random_uuid(),
      user_id           UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      label             VARCHAR(80) NOT NULL DEFAULT 'Nhà riêng',
      formatted_address TEXT NOT NULL,
      detail            VARCHAR(255),
      latitude          DOUBLE PRECISION NOT NULL,
      longitude         DOUBLE PRECISION NOT NULL,
      place_id          VARCHAR(255),
      is_default        BOOLEAN NOT NULL DEFAULT FALSE,
      created_at        TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      updated_at        TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );

    CREATE INDEX IF NOT EXISTS idx_user_addresses_user ON user_addresses(user_id, is_default DESC, created_at DESC);
    CREATE UNIQUE INDEX IF NOT EXISTS idx_user_addresses_one_default ON user_addresses(user_id) WHERE is_default = TRUE;
  `);
  console.log('[db] migration done');
}

/**
 * Tài khoản demo với UUID cố định để các service khác (vd: Restaurant)
 * có thể seed dữ liệu tham chiếu tới chủ nhà hàng. Mật khẩu: 123456
 */
const DEMO_USERS = [
  {
    id: '00000000-0000-4000-8000-000000000001',
    email: 'admin@food.local',
    fullName: 'Quản trị viên',
    role: 'admin',
    phone: '0900000001',
    address: '86 Lê Thánh Tôn, Phường Bến Nghé, Quận 1, TP. Hồ Chí Minh',
    lat: 10.7769,
    lng: 106.7009,
    label: 'Văn phòng',
  },
  {
    id: '00000000-0000-4000-8000-000000000002',
    email: 'owner@food.local',
    fullName: 'Chủ quán Phở Hà Nội',
    role: 'restaurant_owner',
    phone: '0900000002',
    address: '123 Lê Lợi, Phường Bến Thành, Quận 1, TP. Hồ Chí Minh',
    lat: 10.7731,
    lng: 106.6983,
    label: 'Cửa hàng chính',
  },
  {
    id: '00000000-0000-4000-8000-000000000005',
    email: 'owner2@food.local',
    fullName: 'Chủ quán Sushi Tokyo',
    role: 'restaurant_owner',
    phone: '0900000005',
    address: '45 Nguyễn Huệ, Phường Bến Nghé, Quận 1, TP. Hồ Chí Minh',
    lat: 10.7745,
    lng: 106.7037,
    label: 'Nhà hàng',
  },
  {
    id: '00000000-0000-4000-8000-000000000003',
    email: 'customer@food.local',
    fullName: 'Nguyễn Văn Khách',
    role: 'customer',
    phone: '0900000003',
    address: '268 Lý Thường Kiệt, Phường 14, Quận 10, TP. Hồ Chí Minh',
    lat: 10.7721,
    lng: 106.6579,
    label: 'Nhà riêng',
  },
  {
    id: '00000000-0000-4000-8000-000000000004',
    email: 'shipper@food.local',
    fullName: 'Trần Văn Giao',
    role: 'shipper',
    phone: '0900000004',
    address: '135B Trần Hưng Đạo, Phường Cầu Ông Lãnh, Quận 1, TP. Hồ Chí Minh',
    lat: 10.7661,
    lng: 106.6946,
    label: 'Điểm xuất phát',
  },
];

async function seed() {
  const hash = await bcrypt.hash('123456', 10);
  for (const u of DEMO_USERS) {
    await db.query(
      `INSERT INTO users (id, email, password_hash, full_name, phone, address, role, email_verified)
       VALUES ($1, $2, $3, $4, $5, $6, $7, TRUE)
       ON CONFLICT (email) DO UPDATE SET
         address = COALESCE(users.address, EXCLUDED.address)`,
      [u.id, u.email, hash, u.fullName, u.phone, u.address, u.role],
    );

    const { rows: userRows } = await db.query('SELECT id FROM users WHERE email = $1', [u.email]);
    const userId = userRows[0]?.id;
    if (userId) {
      const { rows: addrRows } = await db.query(
        'SELECT id FROM user_addresses WHERE user_id = $1 LIMIT 1',
        [userId],
      );
      if (addrRows.length === 0) {
        await db.query(
          `INSERT INTO user_addresses (user_id, label, formatted_address, latitude, longitude, is_default)
           VALUES ($1, $2, $3, $4, $5, TRUE)`,
          [userId, u.label || 'Nhà riêng', u.address, u.lat, u.lng],
        );
      }
    }
  }

  // Backfill cho các tài khoản hiện có trong DB chưa có bản ghi nào trong user_addresses
  await db.query(`
    INSERT INTO user_addresses (user_id, label, formatted_address, latitude, longitude, is_default)
    SELECT
      u.id,
      'Nhà riêng',
      COALESCE(NULLIF(TRIM(u.address), ''), 'TP. Hồ Chí Minh, Việt Nam'),
      10.7769,
      106.7009,
      TRUE
    FROM users u
    WHERE NOT EXISTS (SELECT 1 FROM user_addresses ua WHERE ua.user_id = u.id)
  `);

  // Đồng bộ users.address nếu đang rỗng
  await db.query(`
    UPDATE users u
    SET address = ua.formatted_address
    FROM user_addresses ua
    WHERE ua.user_id = u.id AND ua.is_default = TRUE AND (u.address IS NULL OR TRIM(u.address) = '')
  `);

  console.log('[db] demo users & addresses seeded');
}

module.exports = { migrate, seed };
