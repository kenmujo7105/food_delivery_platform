module.exports = {
  serviceName: process.env.SERVICE_NAME || 'auth-service',
  serviceHost: process.env.SERVICE_HOST || 'localhost',
  port: Number(process.env.PORT || 3001),
  consulUrl: process.env.CONSUL_URL || '',
  databaseUrl: process.env.DATABASE_URL || 'postgres://postgres:postgres@localhost:5432/auth_db',
  jwtSecret: process.env.JWT_SECRET || 'dev_secret_change_me',
  jwtExpiresIn: process.env.JWT_EXPIRES_IN || '1d',
};
