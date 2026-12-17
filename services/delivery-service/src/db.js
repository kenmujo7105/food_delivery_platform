const { Pool } = require('pg');

const pool = new Pool({
  host: process.env.DB_HOST || 'localhost',
  port: process.env.DB_PORT || 5432,
  user: process.env.DB_USER || 'postgres',
  password: process.env.DB_PASSWORD || 'postgres',
  database: process.env.DB_NAME || 'delivery_db'
});

// Configure pg to parse BIGINT as Number (or string if preferred, Number is fine for our scale)
const types = require('pg').types;
types.setTypeParser(20, function(val) {
  return parseInt(val, 10);
});

async function initDb() {
  const client = await pool.connect();
  try {
    await client.query(`
      CREATE TABLE IF NOT EXISTS deliveries (
        id SERIAL PRIMARY KEY,
        order_id UUID UNIQUE NOT NULL,
        status VARCHAR(50) DEFAULT 'pending',
        shipper_id UUID,
        customer_address TEXT,
        restaurant_address TEXT,
        restaurant_name TEXT,
        customer_phone VARCHAR(30),
        total BIGINT,
        payment_method VARCHAR(20),
        order_status VARCHAR(50) DEFAULT 'confirmed',
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
        updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
      );

      DO $$
      BEGIN
        IF EXISTS (
          SELECT 1 FROM information_schema.columns
          WHERE table_name = 'deliveries' AND column_name = 'shipper_id' AND data_type = 'integer'
        ) THEN
          ALTER TABLE deliveries ALTER COLUMN shipper_id TYPE UUID USING NULL;
        END IF;
      END $$;

      ALTER TABLE deliveries ADD COLUMN IF NOT EXISTS restaurant_name TEXT;
      ALTER TABLE deliveries ADD COLUMN IF NOT EXISTS customer_phone VARCHAR(30);
      ALTER TABLE deliveries ADD COLUMN IF NOT EXISTS total BIGINT;
      DO $$
      BEGIN
        IF EXISTS (
          SELECT 1 FROM information_schema.columns
          WHERE table_name = 'deliveries' AND column_name = 'total' AND data_type = 'integer'
        ) THEN
          ALTER TABLE deliveries ALTER COLUMN total TYPE BIGINT;
        END IF;
      END $$;
      ALTER TABLE deliveries ADD COLUMN IF NOT EXISTS payment_method VARCHAR(20);
      ALTER TABLE deliveries ADD COLUMN IF NOT EXISTS order_status VARCHAR(50) DEFAULT 'confirmed';
      ALTER TABLE deliveries ADD COLUMN IF NOT EXISTS customer_lat DOUBLE PRECISION;
      ALTER TABLE deliveries ADD COLUMN IF NOT EXISTS customer_lng DOUBLE PRECISION;
      ALTER TABLE deliveries ADD COLUMN IF NOT EXISTS restaurant_lat DOUBLE PRECISION;
      ALTER TABLE deliveries ADD COLUMN IF NOT EXISTS restaurant_lng DOUBLE PRECISION;
      ALTER TABLE deliveries ADD COLUMN IF NOT EXISTS customer_id UUID;
      ALTER TABLE deliveries ADD COLUMN IF NOT EXISTS shipper_lat DOUBLE PRECISION;
      ALTER TABLE deliveries ADD COLUMN IF NOT EXISTS shipper_lng DOUBLE PRECISION;
      ALTER TABLE deliveries ADD COLUMN IF NOT EXISTS shipper_heading DOUBLE PRECISION;
      ALTER TABLE deliveries ADD COLUMN IF NOT EXISTS location_source VARCHAR(20);
      ALTER TABLE deliveries ADD COLUMN IF NOT EXISTS location_updated_at TIMESTAMP;
      ALTER TABLE deliveries ADD COLUMN IF NOT EXISTS route_geometry JSONB;
      ALTER TABLE deliveries ADD COLUMN IF NOT EXISTS route_distance_m INT;
      ALTER TABLE deliveries ADD COLUMN IF NOT EXISTS route_duration_s INT;
      ALTER TABLE deliveries ADD COLUMN IF NOT EXISTS nearby_notified BOOLEAN DEFAULT FALSE;

      CREATE TABLE IF NOT EXISTS outbox (
        id UUID PRIMARY KEY,
        event_type VARCHAR(100) NOT NULL,
        payload JSONB NOT NULL,
        status VARCHAR(20) DEFAULT 'pending',
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
      );
      CREATE INDEX IF NOT EXISTS idx_delivery_outbox_pending ON outbox (created_at) WHERE status = 'pending';

      CREATE TABLE IF NOT EXISTS processed_events (
        event_id UUID PRIMARY KEY,
        processed_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
      );
    `);
    console.log('Delivery database initialized.');
  } finally {
    client.release();
  }
}

module.exports = {
  pool,
  initDb
};
