const fs = require('fs');
const path = require('path');

function loadDotEnv() {
  const envPath = path.resolve(__dirname, '../../.env');
  const map = {};
  if (!fs.existsSync(envPath)) return map;
  const lines = fs.readFileSync(envPath, 'utf8').split(/\r?\n/);
  for (const line of lines) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith('#')) continue;
    const eqIdx = trimmed.indexOf('=');
    if (eqIdx === -1) continue;
    const key = trimmed.slice(0, eqIdx).trim();
    let val = trimmed.slice(eqIdx + 1).trim();
    if ((val.startsWith('"') && val.endsWith('"')) || (val.startsWith("'") && val.endsWith("'"))) {
      val = val.slice(1, -1);
    }
    map[key] = val;
  }
  return map;
}

const dotEnv = loadDotEnv();

function getEnv(key, fallback) {
  return process.env[key] ?? dotEnv[key] ?? fallback;
}

module.exports = {
  GATEWAY_URL: getEnv('GATEWAY_URL', 'http://localhost:8080'),
  AUTH_URL: getEnv('AUTH_DIRECT_URL', 'http://localhost:3001'),
  RESTAURANT_URL: getEnv('RESTAURANT_DIRECT_URL', 'http://localhost:3002'),
  ORDER_URL: getEnv('ORDER_DIRECT_URL', 'http://localhost:3003'),
  PAYMENT_URL: getEnv('PAYMENT_DIRECT_URL', 'http://localhost:3004'),
  DELIVERY_URL: getEnv('DELIVERY_DIRECT_URL', 'http://localhost:3005'),
  NOTIFICATION_URL: getEnv('NOTIFICATION_DIRECT_URL', 'http://localhost:3006'),
  JWT_SECRET: getEnv('JWT_SECRET', 'dev_secret_change_me'),
  PG_HOST: getEnv('PG_TEST_HOST', 'localhost'),
  PG_PORT: Number(getEnv('PG_TEST_PORT', '5433')),
  PG_USER: getEnv('POSTGRES_USER', 'postgres'),
  PG_PASSWORD: getEnv('POSTGRES_PASSWORD', 'postgres'),
  RABBITMQ_USER: getEnv('RABBITMQ_USER', 'guest'),
  RABBITMQ_PASSWORD: getEnv('RABBITMQ_PASSWORD', 'guest'),
  RABBITMQ_HOST: getEnv('RABBITMQ_TEST_HOST', 'localhost'),
  RABBITMQ_PORT: Number(getEnv('RABBITMQ_TEST_PORT', '5672')),
  RABBITMQ_MGMT_PORT: Number(getEnv('RABBITMQ_MGMT_PORT', '15672')),
};
