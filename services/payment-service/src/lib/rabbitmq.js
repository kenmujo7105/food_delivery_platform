const amqp = require('amqplib');
const config = require('../config');

/**
 * Message Broker (RabbitMQ) – giao tiếp bất đồng bộ giữa các service.
 *
 *  - Topic exchange `food_delivery.events`: routing key = loại sự kiện (vd: order.created)
 *  - Mỗi service có queue riêng, bind theo các routing key mình quan tâm
 *  - Dead Letter Exchange `food_delivery.dlx`: message xử lý lỗi sẽ được chuyển vào `<queue>.dlq`
 */
const EXCHANGE = 'food_delivery.events';
const DLX = 'food_delivery.dlx';

let connection;
let channel;
let closing = false;

async function connect(retries = 30) {
  for (let attempt = 1; attempt <= retries; attempt++) {
    try {
      connection = await amqp.connect(config.rabbitmqUrl);
      connection.on('error', (err) => console.error('[rabbitmq] connection error:', err.message));
      connection.on('close', () => {
        if (closing) return;
        // Đơn giản & an toàn: thoát để Docker khởi động lại service (restart: unless-stopped).
        // Sự kiện chưa gửi vẫn nằm trong outbox nên không bị mất.
        console.error('[rabbitmq] connection lost, exiting');
        process.exit(1);
      });

      channel = await connection.createConfirmChannel();
      await channel.assertExchange(EXCHANGE, 'topic', { durable: true });
      await channel.assertExchange(DLX, 'topic', { durable: true });
      await channel.prefetch(1); // xử lý tuần tự từng message -> giữ đúng thứ tự sự kiện
      console.log('[rabbitmq] connected');
      return;
    } catch (err) {
      console.warn(`[rabbitmq] connect failed (${attempt}/${retries}): ${err.message}`);
      await new Promise((r) => setTimeout(r, 2000));
    }
  }
  throw new Error('Cannot connect to RabbitMQ');
}

/** Publish có xác nhận từ broker (publisher confirm). */
function publish(event) {
  return new Promise((resolve, reject) => {
    channel.publish(
      EXCHANGE,
      event.type,
      Buffer.from(JSON.stringify(event)),
      {
        persistent: true,
        messageId: event.id,
        type: event.type,
        contentType: 'application/json',
        timestamp: Math.floor(Date.now() / 1000),
      },
      (err) => (err ? reject(err) : resolve()),
    );
  });
}

/**
 * Đăng ký nhận sự kiện.
 * Lỗi lần đầu -> requeue thử lại 1 lần; lỗi lần hai -> chuyển vào Dead Letter Queue.
 */
async function subscribe(queue, routingKeys, onEvent) {
  const dlq = `${queue}.dlq`;
  await channel.assertQueue(dlq, { durable: true });
  await channel.bindQueue(dlq, DLX, queue);
  await channel.assertQueue(queue, { durable: true, deadLetterExchange: DLX, deadLetterRoutingKey: queue });
  for (const key of routingKeys) await channel.bindQueue(queue, EXCHANGE, key);

  await channel.consume(queue, async (msg) => {
    if (!msg) return;
    const type = msg.fields.routingKey;
    try {
      const event = JSON.parse(msg.content.toString());
      await onEvent(event);
      channel.ack(msg);
    } catch (err) {
      const retry = !msg.fields.redelivered;
      console.error(`[rabbitmq] handle ${type} failed (${retry ? 'requeue' : 'to DLQ'}): ${err.message}`);
      channel.nack(msg, false, retry);
    }
  });
  console.log(`[rabbitmq] consuming ${queue} <- [${routingKeys.join(', ')}]`);
}

const isConnected = () => !!channel && !closing;

async function close() {
  closing = true;
  try {
    await channel?.close();
    await connection?.close();
  } catch {
    /* ignore */
  }
}

module.exports = { connect, publish, subscribe, isConnected, close, EXCHANGE };
