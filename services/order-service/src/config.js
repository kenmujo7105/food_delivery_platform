module.exports = {
  serviceName: process.env.SERVICE_NAME || 'order-service',
  serviceHost: process.env.SERVICE_HOST || 'localhost',
  port: Number(process.env.PORT || 3003),
  consulUrl: process.env.CONSUL_URL || '',
  databaseUrl: process.env.DATABASE_URL || 'postgres://postgres:postgres@localhost:5432/order_db',
  rabbitmqUrl: process.env.RABBITMQ_URL || 'amqp://guest:guest@localhost:5672',
  allowSelfOrder: process.env.ALLOW_SELF_ORDER === 'true',

  /** URL dự phòng khi không tra được Consul */
  fallbackUrls: {
    'restaurant-service': process.env.RESTAURANT_SERVICE_URL || 'http://localhost:3002',
  },
};
