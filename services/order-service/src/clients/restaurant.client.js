const axios = require('axios');
const CircuitBreaker = require('opossum');
const discovery = require('../lib/discovery');
const { badRequest, serviceUnavailable } = require('../lib/errors');

/**
 * Client gọi Restaurant Service (đồng bộ, REST) được bọc bởi Circuit Breaker:
 *  - CLOSED:    gọi bình thường
 *  - OPEN:      lỗi vượt ngưỡng -> từ chối ngay (fail fast) trong 10s, không làm treo Order Service
 *  - HALF_OPEN: cho thử 1 request, thành công thì đóng lại
 * Lỗi nghiệp vụ 4xx (món hết hàng, quán đóng cửa...) KHÔNG tính là lỗi hạ tầng.
 */
async function callValidateItems(payload, requestId) {
  const base = await discovery.resolve('restaurant-service');
  const { data } = await axios.post(`${base}/internal/orders/validate-items`, payload, {
    timeout: 3000,
    headers: requestId ? { 'x-request-id': requestId } : {},
  });
  return data;
}

const breaker = new CircuitBreaker(callValidateItems, {
  timeout: 5000,
  errorThresholdPercentage: 50,
  volumeThreshold: 3,
  resetTimeout: 10000,
  errorFilter: (err) => !!err.response && err.response.status < 500,
});

breaker.on('open', () => console.warn('[circuit] restaurant-service OPEN'));
breaker.on('halfOpen', () => console.warn('[circuit] restaurant-service HALF_OPEN'));
breaker.on('close', () => console.log('[circuit] restaurant-service CLOSED'));

async function validateItems(payload, requestId) {
  try {
    return await breaker.fire(payload, requestId);
  } catch (err) {
    if (err.response && err.response.status < 500) {
      const { message, details } = err.response.data?.error || {};
      throw badRequest(message || 'Invalid order items', details);
    }
    if (err.code === 'EOPENBREAKER') {
      throw serviceUnavailable('Restaurant service is temporarily unavailable, please try again later');
    }
    throw serviceUnavailable(`Restaurant service error: ${err.message}`);
  }
}

const breakerState = () => (breaker.opened ? 'OPEN' : breaker.halfOpen ? 'HALF_OPEN' : 'CLOSED');

module.exports = { validateItems, breakerState };
