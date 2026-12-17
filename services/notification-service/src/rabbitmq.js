const amqp = require('amqplib');

const EXCHANGE_NAME = 'food_delivery.events';
const QUEUE_NAME = 'notification_service_queue';

let channel = null;

async function connectRabbitMQ(retries = 30) {
  const amqpUrl = process.env.RABBITMQ_URL || 'amqp://guest:guest@localhost:5672';
  
  for (let i = 0; i < retries; i++) {
    try {
      const connection = await amqp.connect(amqpUrl);
      connection.on('error', (err) => console.error('[notif-rabbitmq] connection error:', err.message));
      connection.on('close', () => {
        channel = null;
        console.error('[notif-rabbitmq] connection lost, exiting for container restart');
        process.exit(1);
      });
      channel = await connection.createChannel();
      
      await channel.assertExchange(EXCHANGE_NAME, 'topic', { durable: true });
      await channel.assertQueue(QUEUE_NAME, { durable: true });

      // Dọn các binding cũ/sai tên (nếu từng tồn tại trên RabbitMQ volume)
      for (const staleKey of ['delivery.picking_up', 'delivery.delivering', 'delivery.delivered']) {
        await channel.unbindQueue(QUEUE_NAME, EXCHANGE_NAME, staleKey).catch(() => {});
      }

      // Bind toàn bộ sự kiện domain từ Order, Payment và Delivery Service
      await channel.bindQueue(QUEUE_NAME, EXCHANGE_NAME, 'order.*');
      await channel.bindQueue(QUEUE_NAME, EXCHANGE_NAME, 'payment.*');
      await channel.bindQueue(QUEUE_NAME, EXCHANGE_NAME, 'delivery.*');
      
      console.log('Notification Service connected to RabbitMQ (order.*, payment.*, delivery.*)');
      return channel;
    } catch (err) {
      console.error(`RabbitMQ connection failed (attempt ${i+1}/${retries}):`, err.message);
      await new Promise(res => setTimeout(res, 2000));
    }
  }
  throw new Error('Could not connect to RabbitMQ');
}

function getChannel() {
  if (!channel) throw new Error('RabbitMQ channel not initialized');
  return channel;
}

module.exports = {
  connectRabbitMQ,
  getChannel,
  QUEUE_NAME
};
