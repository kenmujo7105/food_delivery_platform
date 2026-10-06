require('dotenv').config();
const app = require('./app');
const config = require('./config');
const db = require('./db');
const { migrate, seed } = require('./db/migrate');
const consul = require('./lib/consul');

async function start() {
  await db.waitForConnection();
  await migrate();
  await seed();

  const server = app.listen(config.port, () => {
    console.log(`[${config.serviceName}] listening on port ${config.port}`);
    consul.register();
  });

  const shutdown = async (signal) => {
    console.log(`[${config.serviceName}] ${signal} received, shutting down`);
    await consul.deregister();
    server.close(() => db.pool.end().then(() => process.exit(0)));
    setTimeout(() => process.exit(1), 10000).unref();
  };
  process.on('SIGTERM', shutdown);
  process.on('SIGINT', shutdown);
}

start().catch((err) => {
  console.error('Failed to start', err);
  process.exit(1);
});
