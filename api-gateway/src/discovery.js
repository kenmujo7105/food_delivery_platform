const axios = require('axios');
const config = require('./config');

/**
 * Service Discovery phía client (client-side discovery):
 * - Hỏi Consul danh sách instance đang khoẻ (health check "passing")
 * - Cache ngắn hạn để giảm tải Consul
 * - Cân bằng tải round-robin giữa các instance
 * - Fallback về URL cấu hình sẵn nếu Consul không khả dụng
 */
const CACHE_TTL_MS = 5000;
const cache = new Map(); // name -> { instances, expiresAt }
const counters = new Map(); // name -> round-robin index

async function getInstances(name) {
  const cached = cache.get(name);
  if (cached && cached.expiresAt > Date.now()) return cached.instances;

  const { data } = await axios.get(`${config.consulUrl}/v1/health/service/${name}`, {
    params: { passing: true },
    timeout: 2000,
  });
  const instances = data.map((e) => `http://${e.Service.Address}:${e.Service.Port}`);
  cache.set(name, { instances, expiresAt: Date.now() + CACHE_TTL_MS });
  return instances;
}

async function resolve(name) {
  if (config.consulUrl) {
    try {
      const instances = await getInstances(name);
      if (instances.length > 0) {
        const i = (counters.get(name) || 0) % instances.length;
        counters.set(name, i + 1);
        return instances[i];
      }
    } catch (err) {
      console.warn(`[discovery] consul lookup failed for ${name}: ${err.message}`);
    }
  }
  const fallback = config.fallbackUrls[name];
  if (!fallback) throw new Error(`No instance available for ${name}`);
  return fallback;
}

module.exports = { resolve, getInstances };
