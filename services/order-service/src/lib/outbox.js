const crypto = require('crypto');
const config = require('../config');
const db = require('../db');
const rabbitmq = require('./rabbitmq');

/**
 * Transactional Outbox Pattern
 * ----------------------------
 * Vấn đề: cập nhật DB rồi publish lên RabbitMQ là 2 thao tác riêng biệt; nếu service
 * chết ở giữa thì DB đã đổi nhưng sự kiện bị mất (hoặc ngược lại).
 *
 * Giải pháp: ghi sự kiện vào bảng `outbox` TRONG CÙNG transaction với dữ liệu nghiệp vụ.
 * Một tiến trình nền (relay) đọc outbox và publish lên broker, publish xong mới đánh dấu.
 * => Đảm bảo at-least-once; phía consumer xử lý idempotent để chống trùng.
 */
function buildEvent(type, data) {
  return {
    id: crypto.randomUUID(),
    type,
    source: config.serviceName,
    occurredAt: new Date().toISOString(),
    data,
  };
}

async function addToOutbox(client, type, data) {
  const event = buildEvent(type, data);
  await client.query('INSERT INTO outbox (event_id, event_type, payload) VALUES ($1, $2, $3)', [
    event.id,
    type,
    event,
  ]);
  return event;
}

async function publishPending() {
  return db.withTransaction(async (client) => {
    const { rows } = await client.query(
      `SELECT id, payload FROM outbox
       WHERE published_at IS NULL
       ORDER BY id
       LIMIT 50
       FOR UPDATE SKIP LOCKED`,
    );
    for (const row of rows) {
      await rabbitmq.publish(row.payload);
      await client.query('UPDATE outbox SET published_at = NOW() WHERE id = $1', [row.id]);
      console.log(`[outbox] published ${row.payload.type} ${row.payload.id}`);
    }
    return rows.length;
  });
}

function startRelay(intervalMs = 500) {
  let running = false;
  const timer = setInterval(async () => {
    if (running) return;
    running = true;
    try {
      await publishPending();
    } catch (err) {
      console.error('[outbox] relay error:', err.message);
    } finally {
      running = false;
    }
  }, intervalMs);
  return () => clearInterval(timer);
}

module.exports = { addToOutbox, startRelay };
