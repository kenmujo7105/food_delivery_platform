const orders = require('../repositories/order.repository');
const { transition } = require('../services/order.service');
const { addToOutbox } = require('../lib/outbox');

/**
 * Các bước Saga phía Order Service (Choreography):
 * phản ứng với sự kiện do Payment / Delivery Service phát ra.
 *
 * Mọi handler chạy trong transaction của idempotent consumer (tham số client).
 * Nếu đơn đã ở trạng thái khác (vd: khách đã huỷ trước khi thanh toán xong)
 * thì bỏ qua – Payment Service sẽ tự hoàn tiền khi nhận order.cancelled.
 */
async function lockOrder(client, orderId) {
  const row = await orders.findRow(client, orderId, { lock: true });
  if (!row) console.warn(`[saga] order ${orderId} not found`);
  return row;
}

const handlers = {
  /** Thanh toán thành công (ví) hoặc chấp nhận COD -> đơn chuyển sang placed */
  'payment.succeeded': async (client, data) => {
    const row = await lockOrder(client, data.orderId);
    if (!row || row.status !== 'pending_payment') return;
    await transition(client, row, 'placed', {
      actor: 'system',
      note: data.method === 'cod' ? 'Thanh toán khi nhận hàng (COD)' : 'Đã thanh toán bằng ví',
      patch: { paymentStatus: data.method === 'cod' ? 'cod' : 'paid', paymentId: data.paymentId },
    });
  },

  /** Thanh toán thất bại -> huỷ đơn (giao dịch bù trừ) */
  'payment.failed': async (client, data) => {
    const row = await lockOrder(client, data.orderId);
    if (!row || row.status !== 'pending_payment') return;
    await transition(client, row, 'cancelled', {
      actor: 'system',
      note: `Thanh toán thất bại: ${data.reason}`,
      patch: { paymentStatus: 'failed', paymentId: data.paymentId, cancelReason: `Thanh toán thất bại: ${data.reason}` },
    });
  },

  /** Payment Service đã hoàn tiền sau khi đơn bị huỷ */
  'payment.refunded': async (client, data) => {
    const row = await lockOrder(client, data.orderId);
    if (!row) return;
    await orders.update(client, row.id, { paymentStatus: 'refunded' });
    await orders.addHistory(client, row.id, row.status, 'system', `Đã hoàn ${data.amount.toLocaleString('vi-VN')}đ vào ví`);
  },

  /** Đơn COD đã thu tiền khi giao */
  'payment.collected': async (client, data) => {
    const row = await lockOrder(client, data.orderId);
    if (!row) return;
    await orders.update(client, row.id, { paymentStatus: 'paid' });
  },

  /** Shipper đã nhận món (Delivery Service) */
  'delivery.picked_up': async (client, data) => {
    const row = await lockOrder(client, data.orderId);
    if (!row || row.status !== 'ready_for_pickup') return;
    await transition(client, row, 'delivering', {
      actor: 'system',
      note: 'Shipper đã lấy hàng',
      patch: { shipperId: data.shipperId },
    });
  },

  /** Giao hàng thành công (Delivery Service) */
  'delivery.completed': async (client, data) => {
    const row = await lockOrder(client, data.orderId);
    if (!row || row.status !== 'delivering') return;
    await transition(client, row, 'delivered', { actor: 'system', note: 'Giao hàng thành công' });
  },

  /** Giao hàng thất bại (Delivery Service) -> huỷ đơn & kích hoạt hoàn tiền ví nếu đã thanh toán */
  'delivery.failed': async (client, data) => {
    const row = await lockOrder(client, data.orderId);
    if (!row || !['ready_for_pickup', 'delivering'].includes(row.status)) return;
    const reason = data.reason || 'Shipper báo giao hàng thất bại';
    const patch = { cancelReason: reason };
    if (row.payment_status === 'paid') {
      patch.paymentStatus = 'refund_pending';
    }
    await transition(client, row, 'cancelled', {
      actor: 'system',
      note: reason,
      patch,
    });
  },

  /** Shipper được gán cho đơn – lưu lại để shipper xem được chi tiết đơn */
  'delivery.assigned': async (client, data) => {
    const row = await lockOrder(client, data.orderId);
    if (!row || ['delivered', 'cancelled'].includes(row.status)) return;
    const updated = await orders.update(client, row.id, { shipperId: data.shipperId });
    await orders.addHistory(client, row.id, row.status, 'system', 'Đã tìm được shipper');
    await addToOutbox(client, 'order.shipper_assigned', { orderId: updated.id, shipperId: data.shipperId, customerId: updated.customer_id });
  },
};

const ROUTING_KEYS = ['payment.*', 'delivery.*'];

module.exports = { handlers, ROUTING_KEYS };
