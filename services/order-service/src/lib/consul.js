const axios = require('axios');
const config = require('../config');

/**
 * Đăng ký service với Consul (Service Registry).
 * Consul sẽ định kỳ gọi /health để biết instance còn sống hay không;
 * API Gateway hỏi Consul để tìm địa chỉ các instance đang "passing".
 */
const serviceId = `${config.serviceName}-${config.serviceHost}-${config.port}`;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function register(retries = 10) {
  if (!config.consulUrl) {
    console.log('[consul] CONSUL_URL not set, skip registration');
    return;
  }
  const body = {
    ID: serviceId,
    Name: config.serviceName,
    Address: config.serviceHost,
    Port: config.port,
    Tags: ['node', 'express'],
    Check: {
      HTTP: `http://${config.serviceHost}:${config.port}/health`,
      Interval: '10s',
      Timeout: '3s',
      DeregisterCriticalServiceAfter: '1m',
    },
  };
  for (let attempt = 1; attempt <= retries; attempt++) {
    try {
      await axios.put(`${config.consulUrl}/v1/agent/service/register`, body, { timeout: 3000 });
      console.log(`[consul] registered ${serviceId}`);
      return;
    } catch (err) {
      console.warn(`[consul] register failed (${attempt}/${retries}): ${err.message}`);
      await sleep(3000);
    }
  }
}

async function deregister() {
  if (!config.consulUrl) return;
  try {
    await axios.put(`${config.consulUrl}/v1/agent/service/deregister/${serviceId}`, null, { timeout: 3000 });
    console.log(`[consul] deregistered ${serviceId}`);
  } catch (err) {
    console.warn(`[consul] deregister failed: ${err.message}`);
  }
}

module.exports = { register, deregister };
