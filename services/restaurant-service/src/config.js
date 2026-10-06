module.exports = {
  serviceName: process.env.SERVICE_NAME || 'restaurant-service',
  serviceHost: process.env.SERVICE_HOST || 'localhost',
  port: Number(process.env.PORT || 3002),
  consulUrl: process.env.CONSUL_URL || '',
  mongoUrl: process.env.MONGO_URL || 'mongodb://localhost:27017/restaurant_db',
};
