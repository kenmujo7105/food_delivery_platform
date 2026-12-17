const db = require('../db');

/**
 * Idempotent Consumer
 * -------------------
 * RabbitMQ + Outbox đảm bảo at-least-once => một sự kiện có thể đến nhiều lần.
 * Mỗi sự kiện được xử lý trong 1 transaction cùng với việc ghi `processed_events`;
 * nếu event_id đã tồn tại thì bỏ qua. Kết quả: hiệu ứng "exactly-once".
 *
 * handlers: { 'payment.succeeded': async (client, data, event) => {...}, ... }
 */
function createEventHandler(handlers, { beforeTx } = {}) {
  return async (event) => {
    const handler = handlers[event.type];
    if (!handler) return;

    if (beforeTx?.[event.type]) {
      const { rowCount } = await db.query('SELECT 1 FROM processed_events WHERE event_id = $1', [event.id]);
      if (rowCount > 0) {
        console.log(`[events] skip duplicate ${event.type} ${event.id}`);
        return;
      }
      await beforeTx[event.type](event.data, event);
    }

    await db.withTransaction(async (client) => {
      const { rowCount } = await client.query(
        'INSERT INTO processed_events (event_id, event_type) VALUES ($1, $2) ON CONFLICT DO NOTHING',
        [event.id, event.type],
      );
      if (rowCount === 0) {
        console.log(`[events] skip duplicate ${event.type} ${event.id}`);
        return;
      }
      console.log(`[events] handling ${event.type} ${event.id}`);
      await handler(client, event.data, event);
    });
  };
}

module.exports = { createEventHandler };
