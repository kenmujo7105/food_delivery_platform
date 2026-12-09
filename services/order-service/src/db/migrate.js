const db = require('./index');

async function migrate() {
  await db.query(`
    CREATE TABLE IF NOT EXISTS orders (
      id                  UUID PRIMARY KEY DEFAULT gen_random_uuid(),
      customer_id         UUID NOT NULL,
      restaurant_id       VARCHAR(64) NOT NULL,
      restaurant_name     VARCHAR(255) NOT NULL,
      restaurant_owner_id UUID NOT NULL,
      shipper_id          UUID,
      status              VARCHAR(30) NOT NULL,
      payment_method      VARCHAR(20) NOT NULL CHECK (payment_method IN ('cod', 'wallet')),
      payment_status      VARCHAR(20) NOT NULL DEFAULT 'pending',
      payment_id          UUID,
      subtotal            BIGINT NOT NULL,
      delivery_fee        BIGINT NOT NULL,
      total               BIGINT NOT NULL,
      delivery_address    TEXT NOT NULL,
      delivery_lat        DOUBLE PRECISION,
      delivery_lng        DOUBLE PRECISION,
      delivery_place_id   VARCHAR(255),
      restaurant_address  TEXT,
      restaurant_lat      DOUBLE PRECISION,
      restaurant_lng      DOUBLE PRECISION,
      phone               VARCHAR(20) NOT NULL,
      note                TEXT,
      cancel_reason       TEXT,
      created_at          TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      updated_at          TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );
    ALTER TABLE orders ADD COLUMN IF NOT EXISTS delivery_lat DOUBLE PRECISION;
    ALTER TABLE orders ADD COLUMN IF NOT EXISTS delivery_lng DOUBLE PRECISION;
    ALTER TABLE orders ADD COLUMN IF NOT EXISTS delivery_place_id VARCHAR(255);
    ALTER TABLE orders ADD COLUMN IF NOT EXISTS restaurant_address TEXT;
    ALTER TABLE orders ADD COLUMN IF NOT EXISTS restaurant_lat DOUBLE PRECISION;
    ALTER TABLE orders ADD COLUMN IF NOT EXISTS restaurant_lng DOUBLE PRECISION;
    CREATE INDEX IF NOT EXISTS idx_orders_customer ON orders(customer_id, created_at DESC);
    CREATE INDEX IF NOT EXISTS idx_orders_owner ON orders(restaurant_owner_id, created_at DESC);
    CREATE INDEX IF NOT EXISTS idx_orders_status ON orders(status);

    CREATE TABLE IF NOT EXISTS order_items (
      id           BIGSERIAL PRIMARY KEY,
      order_id     UUID NOT NULL REFERENCES orders(id) ON DELETE CASCADE,
      menu_item_id VARCHAR(64) NOT NULL,
      name         VARCHAR(255) NOT NULL,
      price        BIGINT NOT NULL,
      quantity     INT NOT NULL CHECK (quantity > 0),
      subtotal     BIGINT NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_order_items_order ON order_items(order_id);

    CREATE TABLE IF NOT EXISTS order_status_history (
      id         BIGSERIAL PRIMARY KEY,
      order_id   UUID NOT NULL REFERENCES orders(id) ON DELETE CASCADE,
      status     VARCHAR(30) NOT NULL,
      actor      VARCHAR(30) NOT NULL,
      note       TEXT,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );
    CREATE INDEX IF NOT EXISTS idx_history_order ON order_status_history(order_id, id);

    -- Transactional Outbox: sự kiện được ghi cùng transaction với dữ liệu nghiệp vụ
    CREATE TABLE IF NOT EXISTS outbox (
      id           BIGSERIAL PRIMARY KEY,
      event_id     UUID NOT NULL UNIQUE,
      event_type   VARCHAR(100) NOT NULL,
      payload      JSONB NOT NULL,
      created_at   TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      published_at TIMESTAMPTZ
    );
    CREATE INDEX IF NOT EXISTS idx_outbox_unpublished ON outbox(id) WHERE published_at IS NULL;

    -- Idempotent consumer: ghi nhận sự kiện đã xử lý để bỏ qua bản trùng
    CREATE TABLE IF NOT EXISTS processed_events (
      event_id     UUID PRIMARY KEY,
      event_type   VARCHAR(100) NOT NULL,
      processed_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );
  `);
  console.log('[db] migration done');
}

module.exports = { migrate };
