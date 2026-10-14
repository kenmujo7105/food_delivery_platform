module.exports = {
  serviceName: process.env.SERVICE_NAME || 'payment-service',
  serviceHost: process.env.SERVICE_HOST || 'localhost',
  port: Number(process.env.PORT || 3004),
  consulUrl: process.env.CONSUL_URL || '',
  databaseUrl: process.env.DATABASE_URL || 'postgres://postgres:postgres@localhost:5432/payment_db',
  rabbitmqUrl: process.env.RABBITMQ_URL || 'amqp://guest:guest@localhost:5672',
  /** Giả lập thời gian xử lý của cổng thanh toán để quan sát được trạng thái trung gian */
  processingDelayMs: Number(process.env.PAYMENT_PROCESSING_DELAY_MS ?? 1500),
};
