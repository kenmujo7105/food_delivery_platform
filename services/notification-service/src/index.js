require('dotenv').config();
const express = require('express');
const morgan = require('morgan');
const { connectRabbitMQ, getChannel, QUEUE_NAME } = require('./rabbitmq');

const app = express();
const PORT = process.env.PORT || 3005;

app.use(express.json());
app.use(morgan('dev'));

const notifications = [];

async function startConsumers() {
  const channel = getChannel();
  channel.consume(QUEUE_NAME, (msg) => {
    if (!msg) return;
    try {
      const content = JSON.parse(msg.content.toString());
      const { type, data, payload } = content;
      const eventData = data || payload;
      
      const notification = {
        id: Date.now(),
        type,
        message: `Notification for event ${type}`,
        payload,
        createdAt: new Date().toISOString()
      };
      
      notifications.unshift(notification); // keep newest first
      // Keep only last 100
      if (notifications.length > 100) notifications.pop();
      
      console.log(`[Notification Service] Sent: ${notification.message}`);
      
      channel.ack(msg);
    } catch (err) {
      console.error('Error processing notification:', err);
      channel.ack(msg); // ack anyway to avoid blocking on bad messages
    }
  });
  console.log('Notification Service Consumers started');
}

app.get('/health', (req, res) => res.json({ status: 'UP' }));

app.get('/api/notifications', (req, res) => {
  res.json(notifications);
});

async function startServer() {
  try {
    await connectRabbitMQ();
    await startConsumers();
    
    app.listen(PORT, async () => {
      console.log(`Notification Service running on port ${PORT}`);
      
      const consulUrl = process.env.CONSUL_URL || 'http://localhost:8500';
      const serviceHost = process.env.SERVICE_HOST || '127.0.0.1';
      
      try {
        await require('axios').put(`${consulUrl}/v1/agent/service/register`, {
          ID: `notification-service-${PORT}`,
          Name: 'notification-service',
          Address: serviceHost,
          Port: parseInt(PORT),
          Check: {
            HTTP: `http://${serviceHost}:${PORT}/health`,
            Interval: '10s',
            Timeout: '5s'
          }
        });
        console.log(`Registered notification-service with Consul`);
      } catch (err) {
        console.warn(`Consul registration failed: ${err.message} (Is axios installed?)`);
      }
    });
  } catch (error) {
    console.error('Failed to start Notification Service:', error);
  }
}

startServer();
