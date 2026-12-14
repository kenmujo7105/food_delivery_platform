const amqp = require('amqplib');

const EXCHANGE_NAME = 'food_delivery.events';
const DLX_EXCHANGE = 'food_delivery.dlx';
const QUEUE_NAME = 'delivery_service_queue';
const DLX_QUEUE = 'delivery_service_dlx_queue';

let channel = null;

async function connectRabbitMQ() {
  const amqpUrl = process.env.RABBITMQ_URL || 'amqp://guest:guest@localhost:5672';
  
  for (let i = 0; i < 5; i++) {
    try {
      const connection = await amqp.connect(amqpUrl);
      channel = await connection.createChannel();
      
      // Main exchange
      await channel.assertExchange(EXCHANGE_NAME, 'topic', { durable: true });
      
      // DLX exchange
      await channel.assertExchange(DLX_EXCHANGE, 'topic', { durable: true });
      
      // DLX Queue
      await channel.assertQueue(DLX_QUEUE, { durable: true });
      await channel.bindQueue(DLX_QUEUE, DLX_EXCHANGE, '#');
      
      // Main Queue with DLX configuration
      await channel.assertQueue(QUEUE_NAME, { 
        durable: true,
        arguments: {
          'x-dead-letter-exchange': DLX_EXCHANGE,
          'x-dead-letter-routing-key': 'dlq.delivery'
        }
      });
      await channel.prefetch(1);

      console.log('Delivery Service connected to RabbitMQ');
      return channel;
    } catch (err) {
      console.error(`RabbitMQ connection failed (attempt ${i+1}):`, err.message);
      await new Promise(res => setTimeout(res, 5000));
    }
  }
  throw new Error('Could not connect to RabbitMQ after multiple attempts');
}

function getChannel() {
  if (!channel) throw new Error('RabbitMQ channel not initialized');
  return channel;
}

module.exports = {
  connectRabbitMQ,
  getChannel,
  EXCHANGE_NAME,
  QUEUE_NAME
};
