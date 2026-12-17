const db = require('./index');

async function migrate() {
  await db.query(`
    CREATE TABLE IF NOT EXISTS wallets (
      user_id    UUID PRIMARY KEY,
      balance    BIGINT NOT NULL DEFAULT 0 CHECK (balance >= 0),
      updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );

    CREATE TABLE IF NOT EXISTS wallet_transactions (
      id            BIGSERIAL PRIMARY KEY,
      user_id       UUID NOT NULL REFERENCES wallets(user_id),
      amount        BIGINT NOT NULL,             -- dương: cộng tiền, âm: trừ tiền
      balance_after BIGINT NOT NULL,
      type          VARCHAR(20) NOT NULL CHECK (type IN ('top_up', 'payment', 'refund')),
      reference     VARCHAR(100),                -- vd: order id
      description   TEXT,
      created_at    TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );
    CREATE INDEX IF NOT EXISTS idx_wallet_tx_user ON wallet_transactions(user_id, id DESC);
    ALTER TABLE wallet_transactions ADD COLUMN IF NOT EXISTS idempotency_key VARCHAR(120);
    CREATE UNIQUE INDEX IF NOT EXISTS idx_wallet_tx_idempotency
      ON wallet_transactions(user_id, idempotency_key)
      WHERE idempotency_key IS NOT NULL;

    CREATE TABLE IF NOT EXISTS payments (
      id             UUID PRIMARY KEY DEFAULT gen_random_uuid(),
      order_id       UUID NOT NULL UNIQUE,       -- 1 đơn = 1 giao dịch thanh toán
      customer_id    UUID NOT NULL,
      amount         BIGINT NOT NULL,
      method         VARCHAR(20) NOT NULL CHECK (method IN ('cod', 'wallet')),
      status         VARCHAR(20) NOT NULL
                     CHECK (status IN ('pending', 'succeeded', 'failed', 'refunded', 'cancelled')),
      failure_reason TEXT,
      created_at     TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      updated_at     TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );
    CREATE INDEX IF NOT EXISTS idx_payments_customer ON payments(customer_id, created_at DESC);

    CREATE TABLE IF NOT EXISTS outbox (
      id           BIGSERIAL PRIMARY KEY,
      event_id     UUID NOT NULL UNIQUE,
      event_type   VARCHAR(100) NOT NULL,
      payload      JSONB NOT NULL,
      created_at   TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      published_at TIMESTAMPTZ
    );
    CREATE INDEX IF NOT EXISTS idx_outbox_unpublished ON outbox(id) WHERE published_at IS NULL;

    CREATE TABLE IF NOT EXISTS processed_events (
      event_id     UUID PRIMARY KEY,
      event_type   VARCHAR(100) NOT NULL,
      processed_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );
  `);
  console.log('[db] migration done');
}

/** Ví demo cho tài khoản customer@food.local */
const DEMO_CUSTOMER_ID = '00000000-0000-4000-8000-000000000003';

async function seed() {
  await db.withTransaction(async (client) => {
    const { rowCount } = await client.query(
      'INSERT INTO wallets (user_id, balance) VALUES ($1, 500000) ON CONFLICT DO NOTHING',
      [DEMO_CUSTOMER_ID],
    );
    if (rowCount) {
      await client.query(
        `INSERT INTO wallet_transactions (user_id, amount, balance_after, type, description)
         VALUES ($1, 500000, 500000, 'top_up', 'Số dư khởi tạo')`,
        [DEMO_CUSTOMER_ID],
      );
      console.log('[db] demo wallet seeded');
    }
  });
}

module.exports = { migrate, seed };
