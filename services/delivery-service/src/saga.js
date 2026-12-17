const { pool } = require('./db');
const { getChannel, QUEUE_NAME, EXCHANGE_NAME } = require('./rabbitmq');

async function handleEvent(msg) {
  if (!msg) return;
  const channel = getChannel();
  const content = JSON.parse(msg.content.toString());
  const { id, type, data } = content;
  const eventId = id || content.eventId;
  const payload = data || content.payload;

  const client = await pool.connect();
  try {
    await client.query('BEGIN');

    // Idempotency check
    const { rowCount } = await client.query(
      'INSERT INTO processed_events (event_id) VALUES ($1) ON CONFLICT DO NOTHING',
      [eventId]
    );

    if (rowCount === 0) {
      console.log(`Event ${eventId} already processed, skipping.`);
      await client.query('COMMIT');
      channel.ack(msg);
      return;
    }

    // Handle events
    if (type === 'order.confirmed') {
      const {
        orderId,
        customerId,
        deliveryAddress,
        deliveryLat,
        deliveryLng,
        restaurantAddress,
        restaurantLat,
        restaurantLng,
        restaurantName,
        phone,
        total,
        paymentMethod,
      } = payload;
      // Create a delivery request for the order
      await client.query(
        `INSERT INTO deliveries (
           order_id, customer_id, status, customer_address, customer_lat, customer_lng,
           restaurant_address, restaurant_lat, restaurant_lng,
           restaurant_name, customer_phone, total, payment_method, order_status
         )
         VALUES ($1, $2, 'pending', $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, 'confirmed')
         ON CONFLICT (order_id) DO UPDATE SET
           customer_id = COALESCE(EXCLUDED.customer_id, deliveries.customer_id),
           customer_address = COALESCE(EXCLUDED.customer_address, deliveries.customer_address),
           customer_lat = COALESCE(EXCLUDED.customer_lat, deliveries.customer_lat),
           customer_lng = COALESCE(EXCLUDED.customer_lng, deliveries.customer_lng),
           restaurant_address = COALESCE(EXCLUDED.restaurant_address, deliveries.restaurant_address),
           restaurant_lat = COALESCE(EXCLUDED.restaurant_lat, deliveries.restaurant_lat),
           restaurant_lng = COALESCE(EXCLUDED.restaurant_lng, deliveries.restaurant_lng),
           restaurant_name = COALESCE(EXCLUDED.restaurant_name, deliveries.restaurant_name),
           customer_phone = COALESCE(EXCLUDED.customer_phone, deliveries.customer_phone),
           total = COALESCE(EXCLUDED.total, deliveries.total),
           payment_method = COALESCE(EXCLUDED.payment_method, deliveries.payment_method),
           order_status = CASE
             WHEN deliveries.order_status IN ('preparing', 'ready_for_pickup', 'cancelled') THEN deliveries.order_status
             ELSE 'confirmed'
           END,
           updated_at = CURRENT_TIMESTAMP`,
        [
          orderId,
          customerId || null,
          deliveryAddress || null,
          deliveryLat ?? null,
          deliveryLng ?? null,
          restaurantAddress || null,
          restaurantLat ?? null,
          restaurantLng ?? null,
          restaurantName || null,
          phone || null,
          total || null,
          paymentMethod || null,
        ]
      );
      console.log(`[Saga] delivery created for order ${orderId}`);
    } else if (type === 'order.preparing') {
      const { orderId } = payload;
      await client.query(
        `UPDATE deliveries
         SET order_status = 'preparing', updated_at = CURRENT_TIMESTAMP
         WHERE order_id = $1 AND order_status = 'confirmed'`,
        [orderId]
      );
    } else if (type === 'order.ready_for_pickup') {
      const { orderId } = payload;
      await client.query(
        `UPDATE deliveries
         SET order_status = 'ready_for_pickup', updated_at = CURRENT_TIMESTAMP
         WHERE order_id = $1 AND order_status IN ('confirmed', 'preparing')`,
        [orderId]
      );
    } else if (type === 'order.cancelled') {
      // Huỷ phiếu giao nếu chưa giao thành công; nếu đến trước order.confirmed thì ghi tombstone để chặn mở lại
      const { orderId } = payload;
      await client.query(
        `INSERT INTO deliveries (order_id, status, order_status)
         VALUES ($1, 'failed', 'cancelled')
         ON CONFLICT (order_id) DO UPDATE SET
           status = CASE WHEN deliveries.status = 'delivered' THEN 'delivered' ELSE 'failed' END,
           order_status = CASE WHEN deliveries.status = 'delivered' THEN deliveries.order_status ELSE 'cancelled' END,
           updated_at = CURRENT_TIMESTAMP`,
        [orderId]
      );
      console.log(`[Saga] delivery cancelled for order ${orderId}`);
    }

    await client.query('COMMIT');
    channel.ack(msg);
  } catch (error) {
    await client.query('ROLLBACK');
    console.error(`Error processing event ${eventId}:`, error);
    if (!msg.fields.redelivered) {
      channel.nack(msg, false, true);
    } else {
      channel.nack(msg, false, false);
    }
  } finally {
    client.release();
  }
}

async function startSagaConsumers() {
  const channel = getChannel();
  
  // Bind queue to events we care about
  await channel.bindQueue(QUEUE_NAME, EXCHANGE_NAME, 'order.confirmed');
  await channel.bindQueue(QUEUE_NAME, EXCHANGE_NAME, 'order.preparing');
  await channel.bindQueue(QUEUE_NAME, EXCHANGE_NAME, 'order.ready_for_pickup');
  await channel.bindQueue(QUEUE_NAME, EXCHANGE_NAME, 'order.cancelled');

  // Start consuming
  channel.consume(QUEUE_NAME, handleEvent, { noAck: false });
  console.log('Delivery Service Saga Consumers started');
}

module.exports = { startSagaConsumers };
