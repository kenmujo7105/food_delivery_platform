const config = require('../config');
const { addToOutbox } = require('../lib/outbox');
const wallet = require('../services/wallet.service');

/**
 * Các bước Saga phía Payment Service (Choreography).
 *
 *  order.created   -> trừ ví / chấp nhận COD -> payment.succeeded | payment.failed
 *  order.cancelled -> hoàn tiền nếu đã trừ ví   -> payment.refunded   (giao dịch bù trừ)
 *  order.delivered -> thu tiền COD               -> payment.collected
 *
 * Mỗi handler chạy trong transaction của idempotent consumer (tham số client).
 */
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function lockPayment(client, orderId) {
  const { rows } = await client.query('SELECT * FROM payments WHERE order_id = $1 FOR UPDATE', [orderId]);
  return rows[0];
}

async function insertPayment(client, { orderId, customerId, amount, method, status, failureReason }) {
  const { rows } = await client.query(
    `INSERT INTO payments (order_id, customer_id, amount, method, status, failure_reason)
     VALUES ($1, $2, $3, $4, $5, $6) RETURNING *`,
    [orderId, customerId, amount, method, status, failureReason || null],
  );
  return rows[0];
}

async function setStatus(client, id, status) {
  await client.query('UPDATE payments SET status = $2, updated_at = NOW() WHERE id = $1', [id, status]);
}

const paymentEvent = (p, extra = {}) => ({
  paymentId: p.id,
  orderId: p.order_id,
  customerId: p.customer_id,
  amount: p.amount,
  method: p.method,
  status: p.status,
  ...extra,
});

const beforeTx = {
  'order.created': async (data) => {
    // Thực hiện độ trễ giả lập BÊN NGOÀI DB transaction để không chiếm giữ kết nối PG pool
    if (config.processingDelayMs > 0) {
      const { rowCount } = await require('../db').query('SELECT 1 FROM payments WHERE order_id = $1', [data.orderId]);
      if (rowCount === 0) await sleep(config.processingDelayMs);
    }
  },
};

const handlers = {
  'order.created': async (client, data) => {
    // Đã có bản ghi (sự kiện trùng hoặc đơn đã bị huỷ trước đó) -> bỏ qua
    if (await lockPayment(client, data.orderId)) return;

    const base = { orderId: data.orderId, customerId: data.customerId, amount: data.total, method: data.paymentMethod };

    if (data.paymentMethod === 'cod') {
      const p = await insertPayment(client, { ...base, status: 'pending' });
      await addToOutbox(client, 'payment.succeeded', paymentEvent(p));
      return;
    }

    // Thanh toán bằng ví
    const w = await wallet.lockWallet(client, data.customerId);
    if (w.balance < data.total) {
      const reason = 'Số dư ví không đủ';
      const p = await insertPayment(client, { ...base, status: 'failed', failureReason: reason });
      await addToOutbox(client, 'payment.failed', paymentEvent(p, { reason }));
      return;
    }
    await wallet.changeBalance(client, data.customerId, -data.total, {
      type: 'payment',
      reference: data.orderId,
      description: `Thanh toán đơn tại ${data.restaurantName}`,
    });
    const p = await insertPayment(client, { ...base, status: 'succeeded' });
    await addToOutbox(client, 'payment.succeeded', paymentEvent(p));
  },

  'order.cancelled': async (client, data) => {
    const p = await lockPayment(client, data.orderId);

    if (!p) {
      // Huỷ trước khi kịp xử lý thanh toán: ghi "cancelled" để chặn order.created đến sau
      await insertPayment(client, {
        orderId: data.orderId,
        customerId: data.customerId,
        amount: data.total,
        method: data.paymentMethod,
        status: 'cancelled',
      });
      return;
    }

    if (p.status === 'succeeded' && p.method === 'wallet') {
      await wallet.changeBalance(client, p.customer_id, p.amount, {
        type: 'refund',
        reference: p.order_id,
        description: `Hoàn tiền đơn bị huỷ${data.cancelReason ? `: ${data.cancelReason}` : ''}`,
      });
      await setStatus(client, p.id, 'refunded');
      await addToOutbox(client, 'payment.refunded', paymentEvent({ ...p, status: 'refunded' }));
      return;
    }

    if (p.status === 'pending') await setStatus(client, p.id, 'cancelled'); // COD chưa thu tiền
  },

  'order.delivered': async (client, data) => {
    const p = await lockPayment(client, data.orderId);
    if (!p || p.method !== 'cod' || p.status !== 'pending') return;
    await setStatus(client, p.id, 'succeeded');
    await addToOutbox(client, 'payment.collected', paymentEvent({ ...p, status: 'succeeded' }));
  },
};

const ROUTING_KEYS = ['order.created', 'order.cancelled', 'order.delivered'];

module.exports = { handlers, beforeTx, ROUTING_KEYS };
