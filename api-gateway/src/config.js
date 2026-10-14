module.exports = {
  port: Number(process.env.PORT || 8080),
  consulUrl: process.env.CONSUL_URL || '',
  jwtSecret: process.env.JWT_SECRET || 'dev_secret_change_me',
  corsOrigin: process.env.CORS_ORIGIN || '*',
  rateLimitPerMinute: Number(process.env.RATE_LIMIT_PER_MINUTE || 300),

  /**
   * Địa chỉ dự phòng khi không tra được Consul (vd: chạy local không có Consul).
   * Key = tên service đã đăng ký trong Consul.
   */
  fallbackUrls: {
    'auth-service': process.env.AUTH_SERVICE_URL || 'http://localhost:3001',
    'restaurant-service': process.env.RESTAURANT_SERVICE_URL || 'http://localhost:3002',
    'order-service': process.env.ORDER_SERVICE_URL || 'http://localhost:3003',
    'payment-service': process.env.PAYMENT_SERVICE_URL || 'http://localhost:3004',
    'delivery-service': process.env.DELIVERY_SERVICE_URL || 'http://localhost:3005',
    'notification-service': process.env.NOTIFICATION_SERVICE_URL || 'http://localhost:3006',
  },
};
