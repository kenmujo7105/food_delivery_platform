const { Pool } = require('pg');

const pool = new Pool({
  host: process.env.DB_HOST || 'localhost',
  port: process.env.DB_PORT || 5432,
  user: process.env.DB_USER || 'postgres',
  password: process.env.DB_PASSWORD || 'postgres',
  database: process.env.DB_NAME || 'food_delivery_delivery'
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
      DROP TABLE IF EXISTS deliveries;
      CREATE TABLE IF NOT EXISTS deliveries (
        id SERIAL PRIMARY KEY,
        order_id UUID UNIQUE NOT NULL,
        status VARCHAR(50) DEFAULT 'pending',
        shipper_id INT,
        customer_address TEXT,
        restaurant_address TEXT,
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
        updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
      );

      CREATE TABLE IF NOT EXISTS outbox (
        id UUID PRIMARY KEY,
        event_type VARCHAR(100) NOT NULL,
        payload JSONB NOT NULL,
        status VARCHAR(20) DEFAULT 'pending',
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
      );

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
