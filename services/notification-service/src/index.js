require('dotenv').config();
const express = require('express');
const morgan = require('morgan');
const { connectRabbitMQ, getChannel, QUEUE_NAME } = require('./rabbitmq');

const app = express();
const PORT = process.env.PORT || 3006;

app.use(express.json());
app.use(morgan('dev'));

const notifications = [];
const seenEventIds = [];
const seenEventIdSet = new Set();

const EVENT_MESSAGES = {
  'order.created': (d) => `Đơn mới tại ${d?.restaurantName || 'nhà hàng'} đang chờ thanh toán`,
  'order.placed': (d) => `Đơn tại ${d?.restaurantName || 'nhà hàng'} đã đặt thành công`,
  'order.confirmed': (d) => `${d?.restaurantName || 'Nhà hàng'} đã xác nhận đơn hàng`,
  'order.preparing': (d) => `${d?.restaurantName || 'Nhà hàng'} đang chuẩn bị món`,
  'order.ready_for_pickup': (d) => `Đơn tại ${d?.restaurantName || 'nhà hàng'} đã sẵn sàng chờ shipper lấy`,
  'order.delivering': (d) => `Shipper đang giao đơn từ ${d?.restaurantName || 'nhà hàng'}`,
  'order.delivered': (d) => `Đơn tại ${d?.restaurantName || 'nhà hàng'} đã giao thành công`,
  'order.cancelled': (d) => `Đơn hàng đã bị huỷ${d?.cancelReason ? `: ${d.cancelReason}` : ''}`,
  'order.shipper_assigned': () => 'Đơn hàng đã được phân công shipper',
  'payment.succeeded': (d) => `Thanh toán ${d?.amount ? `${Number(d.amount).toLocaleString('vi-VN')}đ` : ''} thành công`,
  'payment.failed': (d) => `Thanh toán thất bại${d?.reason ? `: ${d.reason}` : ''}`,
  'payment.refunded': (d) => `Đã hoàn ${d?.amount ? `${Number(d.amount).toLocaleString('vi-VN')}đ` : 'tiền'} vào ví`,
  'payment.collected': (d) => `Đã thu tiền COD ${d?.amount ? `${Number(d.amount).toLocaleString('vi-VN')}đ` : ''}`,
  'delivery.assigned': () => 'Đã có shipper nhận giao đơn hàng',
  'delivery.picked_up': () => 'Shipper đã lấy món và bắt đầu giao',
  'delivery.nearby': (d) =>
    `Shipper sắp tới nơi giao đơn từ ${d?.restaurantName || 'nhà hàng'}${d?.distanceMeters != null ? ` (còn ~${d.distanceMeters}m)` : ''}!`,
  'delivery.completed': () => 'Shipper đã giao đơn thành công',
  'delivery.failed': (d) => `Giao hàng thất bại${d?.reason ? `: ${d.reason}` : ''}`,
};

const OPENAPI_SPEC = {
  openapi: '3.0.3',
  info: {
    title: 'Notification Service API',
    version: '1.1.0',
    description: 'Tiêu thụ các Domain Event (order.*, payment.*, delivery.*) từ RabbitMQ và cung cấp luồng thông báo theo người dùng / Admin Live Feed.',
  },
  components: {
    securitySchemes: {
      bearerAuth: { type: 'http', scheme: 'bearer', bearerFormat: 'JWT' },
    },
    schemas: {
      NotificationItem: {
        type: 'object',
        properties: {
          id: { type: 'string' },
          type: { type: 'string', example: 'delivery.nearby' },
          message: { type: 'string' },
          payload: { type: 'object' },
          recipients: { type: 'array', items: { type: 'string' } },
          createdAt: { type: 'string', format: 'date-time' },
        },
      },
    },
  },
  paths: {
    '/notifications': {
      get: {
        summary: 'Lấy danh sách thông báo gần nhất (Admin xem toàn bộ, người dùng xem thông báo của mình)',
        tags: ['Notifications'],
        security: [{ bearerAuth: [] }],
        responses: {
          '200': {
            description: 'Danh sách tối đa 100 thông báo gần nhất',
            content: {
              'application/json': {
                schema: { type: 'array', items: { $ref: '#/components/schemas/NotificationItem' } },
              },
            },
          },
        },
      },
    },
  },
};

async function startConsumers() {
  const channel = getChannel();
  channel.consume(QUEUE_NAME, (msg) => {
    if (!msg) return;
    try {
      const content = JSON.parse(msg.content.toString());
      const { type, data, payload } = content;
      const eventId = content.id || content.eventId || null;
      if (eventId && seenEventIdSet.has(eventId)) {
        channel.ack(msg);
        return;
      }
      if (eventId) {
        seenEventIdSet.add(eventId);
        seenEventIds.push(eventId);
        if (seenEventIds.length > 500) {
          const oldest = seenEventIds.shift();
          seenEventIdSet.delete(oldest);
        }
      }
      const eventData = data || payload || {};
      const recipients = [eventData.customerId, eventData.restaurantOwnerId, eventData.shipperId].filter(Boolean);
      const recipientRoles = {
        ...(eventData.customerId ? { customer: eventData.customerId } : {}),
        ...(eventData.restaurantOwnerId ? { restaurant_owner: eventData.restaurantOwnerId } : {}),
        ...(eventData.shipperId ? { shipper: eventData.shipperId } : {}),
      };
      const formatter = EVENT_MESSAGES[type];

      const notification = {
        id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
        eventId,
        type,
        message: formatter ? formatter(eventData) : `Cập nhật sự kiện ${type}`,
        payload: eventData,
        recipients,
        recipientRoles,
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
app.get('/openapi.json', (req, res) => res.json(OPENAPI_SPEC));

app.get('/api/notifications', (req, res) => {
  const role = req.headers['x-user-role'];
  const userId = req.headers['x-user-id'];
  if (!userId) {
    return res.status(401).json({ error: { message: 'Authentication required' } });
  }
  if (role === 'admin') {
    return res.json(notifications);
  }
  const filtered = notifications.filter((n) => {
    if (!n.recipients || n.recipients.length === 0) return true;
    if (role && n.recipientRoles && Object.keys(n.recipientRoles).length > 0) {
      return n.recipientRoles[role] === userId;
    }
    return n.recipients.includes(userId);
  });
  res.json(filtered);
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
    process.exit(1);
  }
}

startServer();
