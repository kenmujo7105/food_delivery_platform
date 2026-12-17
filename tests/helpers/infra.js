const { Pool } = require('../../services/auth-service/node_modules/pg');
const amqp = require('../../services/order-service/node_modules/amqplib');
const env = require('./env');

const pools = new Map();

function getPgPool(database) {
  if (!pools.has(database)) {
    pools.set(
      database,
      new Pool({
        host: env.PG_HOST,
        port: env.PG_PORT,
        user: env.PG_USER,
        password: env.PG_PASSWORD,
        database,
        max: 3,
      }),
    );
  }
  return pools.get(database);
}

async function closeAllPools() {
  for (const pool of pools.values()) {
    await pool.end().catch(() => {});
  }
  pools.clear();
}

function getAmqpUrl() {
  return `amqp://${encodeURIComponent(env.RABBITMQ_USER)}:${encodeURIComponent(env.RABBITMQ_PASSWORD)}@${env.RABBITMQ_HOST}:${env.RABBITMQ_PORT}`;
}

async function withAmqpChannel(fn) {
  const conn = await amqp.connect(getAmqpUrl());
  try {
    const ch = await conn.createConfirmChannel();
    return await fn(ch);
  } finally {
    await conn.close().catch(() => {});
  }
}

async function publishDomainEvent(routingKey, eventPayload, exchange = 'food_delivery.events') {
  return withAmqpChannel(async (ch) => {
    await ch.assertExchange(exchange, 'topic', { durable: true });
    ch.publish(exchange, routingKey, Buffer.from(JSON.stringify(eventPayload)), {
      persistent: true,
      contentType: 'application/json',
    });
    await ch.waitForConfirms();
  });
}

async function publishToQueue(queueName, rawObjectOrString) {
  return withAmqpChannel(async (ch) => {
    const buf = Buffer.from(
      typeof rawObjectOrString === 'string' ? rawObjectOrString : JSON.stringify(rawObjectOrString),
    );
    ch.sendToQueue(queueName, buf, { persistent: true });
    await ch.waitForConfirms();
  });
}

async function rabbitMgmtGet(apiPath) {
  const auth = Buffer.from(`${env.RABBITMQ_USER}:${env.RABBITMQ_PASSWORD}`).toString('base64');
  const res = await fetch(`http://${env.RABBITMQ_HOST}:${env.RABBITMQ_MGMT_PORT}/api${apiPath}`, {
    headers: { Authorization: `Basic ${auth}` },
  });
  if (!res.ok) return null;
  return res.json();
}

module.exports = {
  getPgPool,
  closeAllPools,
  withAmqpChannel,
  publishDomainEvent,
  publishToQueue,
  rabbitMgmtGet,
};
