const { Pool, types } = require('pg');
const config = require('../config');

// BIGINT (OID 20) mặc định trả về string; số tiền VNĐ nằm trong giới hạn an toàn của Number
types.setTypeParser(20, (v) => parseInt(v, 10));

const pool = new Pool({ connectionString: config.databaseUrl, max: 10 });

async function waitForConnection(retries = 20) {
  for (let attempt = 1; attempt <= retries; attempt++) {
    try {
      await pool.query('SELECT 1');
      console.log('[db] connected');
      return;
    } catch (err) {
      console.warn(`[db] connection failed (${attempt}/${retries}): ${err.message}`);
      await new Promise((r) => setTimeout(r, 2000));
    }
  }
  throw new Error('Cannot connect to database');
}

/** Chạy fn trong một transaction; tự commit/rollback. */
async function withTransaction(fn) {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const result = await fn(client);
    await client.query('COMMIT');
    return result;
  } catch (err) {
    await client.query('ROLLBACK');
    throw err;
  } finally {
    client.release();
  }
}

module.exports = {
  query: (text, params) => pool.query(text, params),
  pool,
  waitForConnection,
  withTransaction,
};
