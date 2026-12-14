const bcrypt = require('bcryptjs');
const db = require('./index');

async function migrate() {
  await db.query(`
    CREATE TABLE IF NOT EXISTS users (
      id               UUID PRIMARY KEY DEFAULT gen_random_uuid(),
      email            VARCHAR(255) NOT NULL UNIQUE,
      password_hash    TEXT,
      full_name        VARCHAR(255) NOT NULL,
      phone            VARCHAR(20),
      address          TEXT,
      role             VARCHAR(30) NOT NULL
                       CHECK (role IN ('customer', 'restaurant_owner', 'shipper', 'admin')),
      default_role     VARCHAR(30),
      last_active_role VARCHAR(30),
      google_id        VARCHAR(255) UNIQUE,
      avatar_url       TEXT,
      auth_provider    VARCHAR(30) NOT NULL DEFAULT 'local',
      email_verified   BOOLEAN NOT NULL DEFAULT FALSE,
      is_active        BOOLEAN NOT NULL DEFAULT TRUE,
      created_at       TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      updated_at       TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );

    ALTER TABLE users ALTER COLUMN password_hash DROP NOT NULL;
    ALTER TABLE users ADD COLUMN IF NOT EXISTS google_id VARCHAR(255);
    ALTER TABLE users ADD COLUMN IF NOT EXISTS avatar_url TEXT;
    ALTER TABLE users ADD COLUMN IF NOT EXISTS auth_provider VARCHAR(30) NOT NULL DEFAULT 'local';
    ALTER TABLE users ADD COLUMN IF NOT EXISTS email_verified BOOLEAN NOT NULL DEFAULT FALSE;
    ALTER TABLE users ADD COLUMN IF NOT EXISTS default_role VARCHAR(30);
    ALTER TABLE users ADD COLUMN IF NOT EXISTS last_active_role VARCHAR(30);

    CREATE UNIQUE INDEX IF NOT EXISTS idx_users_google_id ON users(google_id) WHERE google_id IS NOT NULL;
    CREATE INDEX IF NOT EXISTS idx_users_role ON users(role);
    CREATE INDEX IF NOT EXISTS idx_users_phone ON users(phone) WHERE phone IS NOT NULL;

    -- Bảng Role Profiles: mô hình 1 Account (users) — N Role Profiles
    CREATE TABLE IF NOT EXISTS role_profiles (
      id            UUID PRIMARY KEY DEFAULT gen_random_uuid(),
      user_id       UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      role          VARCHAR(30) NOT NULL
                    CHECK (role IN ('customer', 'restaurant_owner', 'shipper', 'admin')),
      display_name  VARCHAR(255) NOT NULL,
      contact_phone VARCHAR(20),
      status        VARCHAR(30) NOT NULL DEFAULT 'active'
                    CHECK (status IN ('active', 'pending_verification', 'suspended')),
      metadata      JSONB NOT NULL DEFAULT '{}'::jsonb,
      is_default    BOOLEAN NOT NULL DEFAULT FALSE,
      created_at    TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      updated_at    TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      UNIQUE (user_id, role)
    );

    CREATE INDEX IF NOT EXISTS idx_role_profiles_user ON role_profiles(user_id, is_default DESC, created_at ASC);
    CREATE INDEX IF NOT EXISTS idx_role_profiles_role ON role_profiles(role);
    CREATE UNIQUE INDEX IF NOT EXISTS idx_role_profiles_one_default ON role_profiles(user_id) WHERE is_default = TRUE;

    -- Trigger bảo vệ luật nghiệp vụ ở tầng DB (chống race-condition):
    -- 1. Cấm kết hợp restaurant_owner và shipper trên cùng 1 Account
    -- 2. Giới hạn tối đa 2 vai trò tự đăng ký (customer / restaurant_owner / shipper)
    CREATE OR REPLACE FUNCTION enforce_role_profile_compatibility()
    RETURNS TRIGGER AS $$
    DECLARE
      self_service_count INT;
      has_owner BOOLEAN;
      has_shipper BOOLEAN;
    BEGIN
      PERFORM 1 FROM users WHERE id = NEW.user_id FOR UPDATE;

      IF NEW.role = 'restaurant_owner' THEN
        SELECT EXISTS (
          SELECT 1 FROM role_profiles
          WHERE user_id = NEW.user_id AND role = 'shipper' AND id IS DISTINCT FROM NEW.id
        ) INTO has_shipper;
        IF has_shipper THEN
          RAISE EXCEPTION 'ROLE_CONFLICT: Cannot combine restaurant_owner and shipper on the same account';
        END IF;
      ELSIF NEW.role = 'shipper' THEN
        SELECT EXISTS (
          SELECT 1 FROM role_profiles
          WHERE user_id = NEW.user_id AND role = 'restaurant_owner' AND id IS DISTINCT FROM NEW.id
        ) INTO has_owner;
        IF has_owner THEN
          RAISE EXCEPTION 'ROLE_CONFLICT: Cannot combine restaurant_owner and shipper on the same account';
        END IF;
      END IF;

      IF NEW.role IN ('customer', 'restaurant_owner', 'shipper') THEN
        SELECT COUNT(*) INTO self_service_count
        FROM role_profiles
        WHERE user_id = NEW.user_id
          AND role IN ('customer', 'restaurant_owner', 'shipper')
          AND role <> NEW.role
          AND id IS DISTINCT FROM NEW.id;
        IF self_service_count >= 2 THEN
          RAISE EXCEPTION 'MAX_ROLES_EXCEEDED: Account can have at most 2 self-service roles';
        END IF;
      END IF;

      RETURN NEW;
    END;
    $$ LANGUAGE plpgsql;

    DROP TRIGGER IF EXISTS trg_role_profiles_compatibility ON role_profiles;
    CREATE TRIGGER trg_role_profiles_compatibility
      BEFORE INSERT OR UPDATE OF user_id, role ON role_profiles
      FOR EACH ROW
      EXECUTE FUNCTION enforce_role_profile_compatibility();

    CREATE TABLE IF NOT EXISTS otp_codes (
      id           UUID PRIMARY KEY DEFAULT gen_random_uuid(),
      email        VARCHAR(255) NOT NULL,
      purpose      VARCHAR(30) NOT NULL,
      code_hash    TEXT NOT NULL,
      attempts     INT NOT NULL DEFAULT 0,
      expires_at   TIMESTAMPTZ NOT NULL,
      consumed_at  TIMESTAMPTZ,
      created_at   TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );

    DO $$
    DECLARE
      constraint_rec RECORD;
    BEGIN
      FOR constraint_rec IN
        SELECT conname
        FROM pg_constraint
        WHERE conrelid = 'otp_codes'::regclass AND contype = 'c'
      LOOP
        EXECUTE format('ALTER TABLE otp_codes DROP CONSTRAINT %I', constraint_rec.conname);
      END LOOP;
    END $$;

    ALTER TABLE otp_codes
      ADD CONSTRAINT otp_codes_purpose_check
      CHECK (purpose IN ('register', 'add_role', 'reset_password'));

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

  // Backfill idempotent: đồng bộ default_role, last_active_role & tạo role_profiles cho tài khoản cũ
  await db.query(`
    UPDATE users
    SET
      default_role = COALESCE(default_role, role),
      last_active_role = COALESCE(last_active_role, default_role, role)
    WHERE default_role IS NULL OR last_active_role IS NULL;

    INSERT INTO role_profiles (user_id, role, display_name, contact_phone, status, is_default)
    SELECT
      u.id,
      u.role,
      u.full_name,
      u.phone,
      CASE WHEN u.is_active THEN 'active' ELSE 'suspended' END,
      NOT EXISTS (
        SELECT 1 FROM role_profiles rp_def WHERE rp_def.user_id = u.id AND rp_def.is_default = TRUE
      )
    FROM users u
    WHERE NOT EXISTS (
      SELECT 1 FROM role_profiles rp WHERE rp.user_id = u.id AND rp.role = u.role
    )
    ON CONFLICT (user_id, role) DO NOTHING;
  `);

  console.log('[db] migration done');
}

/**
 * Tài khoản demo với UUID cố định để các service khác (vd: Restaurant, Payment)
 * tham chiếu nhất quán. Mật khẩu chung: 123456
 */
const DEMO_USERS = [
  {
    id: '00000000-0000-4000-8000-000000000001',
    email: 'admin@food.local',
    fullName: 'Quản trị viên',
    roles: ['admin'],
    phone: '0909100001',
    legacyPhone: '0900000001',
    address: '86 Lê Thánh Tôn, Phường Bến Nghé, Quận 1, TP. Hồ Chí Minh',
    lat: 10.7769,
    lng: 106.7009,
    label: 'Văn phòng',
  },
  {
    id: '00000000-0000-4000-8000-000000000002',
    email: 'owner@food.local',
    fullName: 'Chủ quán Phở Hà Nội',
    roles: ['restaurant_owner'],
    phone: '0909100002',
    legacyPhone: '0900000002',
    address: '123 Lê Lợi, Phường Bến Thành, Quận 1, TP. Hồ Chí Minh',
    lat: 10.7731,
    lng: 106.6983,
    label: 'Cửa hàng chính',
  },
  {
    id: '00000000-0000-4000-8000-000000000005',
    email: 'owner2@food.local',
    fullName: 'Chủ quán Sushi Tokyo',
    roles: ['restaurant_owner'],
    phone: '0909100005',
    legacyPhone: '0900000005',
    address: '45 Nguyễn Huệ, Phường Bến Nghé, Quận 1, TP. Hồ Chí Minh',
    lat: 10.7745,
    lng: 106.7037,
    label: 'Nhà hàng',
  },
  {
    id: '00000000-0000-4000-8000-000000000003',
    email: 'customer@food.local',
    fullName: 'Nguyễn Văn Khách',
    roles: ['customer'],
    phone: '0909100003',
    legacyPhone: '0900000003',
    address: '268 Lý Thường Kiệt, Phường 14, Quận 10, TP. Hồ Chí Minh',
    lat: 10.7721,
    lng: 106.6579,
    label: 'Nhà riêng',
  },
  {
    id: '00000000-0000-4000-8000-000000000004',
    email: 'shipper@food.local',
    fullName: 'Trần Văn Giao',
    roles: ['shipper'],
    phone: '0909100004',
    legacyPhone: '0900000004',
    address: '135B Trần Hưng Đạo, Phường Cầu Ông Lãnh, Quận 1, TP. Hồ Chí Minh',
    lat: 10.7661,
    lng: 106.6946,
    label: 'Điểm xuất phát',
  },
  {
    id: '00000000-0000-4000-8000-000000000006',
    email: 'owner-customer@food.local',
    fullName: 'Lê Minh Khôi',
    roles: ['customer', 'restaurant_owner'],
    profileOverrides: {
      restaurant_owner: { displayName: 'Bếp Nhà Khôi', metadata: { businessName: 'Bếp Nhà Khôi' } },
    },
    phone: '0909100006',
    legacyPhone: '0900000006',
    address: '190 Pasteur, Phường Võ Thị Sáu, Quận 3, TP. Hồ Chí Minh',
    lat: 10.7824,
    lng: 106.6921,
    label: 'Nhà & Quán',
  },
  {
    id: '00000000-0000-4000-8000-000000000007',
    email: 'shipper-customer@food.local',
    fullName: 'Phạm Quốc Bảo',
    roles: ['customer', 'shipper'],
    profileOverrides: {
      shipper: { displayName: 'Tài xế Quốc Bảo', metadata: { vehicleType: 'motorbike', licensePlate: '59X1-678.90' } },
    },
    phone: '0909100007',
    legacyPhone: '0900000007',
    address: '320 Điện Biên Phủ, Phường 11, Quận 10, TP. Hồ Chí Minh',
    lat: 10.7712,
    lng: 106.6789,
    label: 'Nhà riêng',
  },
];

async function seed() {
  const hash = await bcrypt.hash('123456', 10);
  for (const u of DEMO_USERS) {
    const primaryRole = u.roles[0];
    await db.query(
      `INSERT INTO users (id, email, password_hash, full_name, phone, address, role, default_role, last_active_role, email_verified)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $7, $7, TRUE)
       ON CONFLICT (email) DO UPDATE SET
         phone = CASE
           WHEN users.phone IS NULL OR users.phone = $8 THEN EXCLUDED.phone
           ELSE users.phone
         END,
         address = COALESCE(users.address, EXCLUDED.address),
         default_role = COALESCE(users.default_role, EXCLUDED.default_role),
         last_active_role = COALESCE(users.last_active_role, EXCLUDED.last_active_role)`,
      [u.id, u.email, hash, u.fullName, u.phone, u.address, primaryRole, u.legacyPhone || null],
    );

    if (u.legacyPhone) {
      await db.query(
        `UPDATE role_profiles
         SET contact_phone = $2, updated_at = NOW()
         WHERE user_id = $1 AND contact_phone = $3`,
        [u.id, u.phone, u.legacyPhone],
      );
    }

    const { rows: userRows } = await db.query('SELECT id FROM users WHERE email = $1', [u.email]);
    const userId = userRows[0]?.id;
    if (userId) {
      const { rows: existingProfiles } = await db.query(
        'SELECT role, is_default FROM role_profiles WHERE user_id = $1',
        [userId],
      );
      const hasDefault = existingProfiles.some((p) => p.is_default);

      for (let idx = 0; idx < u.roles.length; idx++) {
        const r = u.roles[idx];
        if (existingProfiles.some((p) => p.role === r)) continue;
        const override = u.profileOverrides?.[r] || {};
        await db.query(
          `INSERT INTO role_profiles (user_id, role, display_name, contact_phone, status, metadata, is_default)
           VALUES ($1, $2, $3, $4, 'active', $5::jsonb, $6)
           ON CONFLICT (user_id, role) DO NOTHING`,
          [
            userId,
            r,
            override.displayName || u.fullName,
            u.phone,
            JSON.stringify(override.metadata || {}),
            !hasDefault && idx === 0,
          ],
        );
      }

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

  console.log('[db] demo users, role profiles & addresses seeded');
}

module.exports = { migrate, seed };
