const db = require('../db');
const config = require('../config');
const orders = require('../repositories/order.repository');
const restaurantClient = require('../clients/restaurant.client');
const { addToOutbox } = require('../lib/outbox');
const { notFound, forbidden, conflict } = require('../lib/errors');

/**
 * Máy trạng thái đơn hàng
 *
 *  pending_payment ──payment.succeeded──▶ placed ──chủ quán──▶ confirmed ──▶ preparing ──▶ ready_for_pickup
 *        │                                  │                     │                              │
 *        │ payment.failed / khách huỷ       │ khách huỷ/quán từ chối│ quán huỷ             delivery.picked_up
 *        ▼                                  ▼                     ▼                              ▼
 *     cancelled ◀───────────────────────────┴─────────────────────┘                         delivering
 *                                                                                                │ delivery.completed
 *                                                                                                ▼
 *                                                                                            delivered
 *
 * Mỗi chuyển trạng thái ghi lịch sử và phát sự kiện `order.<status>` qua outbox.
 * Vai trò 'system' = chuyển trạng thái do sự kiện từ service khác (Saga).
 */
const TRANSITIONS = {
  pending_payment: { placed: ['system'], cancelled: ['system', 'customer', 'admin'] },
  placed: { confirmed: ['restaurant_owner'], cancelled: ['customer', 'restaurant_owner', 'admin'] },
  confirmed: { preparing: ['restaurant_owner'], cancelled: ['restaurant_owner', 'admin'] },
  preparing: { ready_for_pickup: ['restaurant_owner'] },
  ready_for_pickup: { delivering: ['system', 'admin'], cancelled: ['system', 'admin'] },
  delivering: { delivered: ['system', 'admin'], cancelled: ['system', 'admin'] },
  delivered: {},
  cancelled: {},
};

const STATUSES = Object.keys(TRANSITIONS);
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const assertUuid = (id) => {
  if (!UUID_RE.test(id)) throw notFound('Order not found');
};

function canTransition(from, to, actor) {
  return !!TRANSITIONS[from]?.[to]?.includes(actor);
}

/** Dữ liệu chung đính kèm mọi sự kiện order.* */
const eventData = (row) => ({
  orderId: row.id,
  status: row.status,
  customerId: row.customer_id,
  restaurantId: row.restaurant_id,
  restaurantName: row.restaurant_name,
  restaurantOwnerId: row.restaurant_owner_id,
  total: row.total,
  paymentMethod: row.payment_method,
  paymentStatus: row.payment_status,
  deliveryAddress: row.delivery_address,
  deliveryLat: row.delivery_lat != null ? Number(row.delivery_lat) : null,
  deliveryLng: row.delivery_lng != null ? Number(row.delivery_lng) : null,
  restaurantAddress: row.restaurant_address || null,
  restaurantLat: row.restaurant_lat != null ? Number(row.restaurant_lat) : null,
  restaurantLng: row.restaurant_lng != null ? Number(row.restaurant_lng) : null,
  phone: row.phone,
  cancelReason: row.cancel_reason,
});

/**
 * Chuyển trạng thái trong transaction (row đã được khoá FOR UPDATE).
 * patch: các cột cập nhật kèm (paymentStatus, cancelReason, ...)
 */
async function transition(client, row, to, { actor, note, patch = {} }) {
  if (!canTransition(row.status, to, actor)) {
    throw conflict(`Cannot change order from '${row.status}' to '${to}'`);
  }
  const updated = await orders.update(client, row.id, { ...patch, status: to });
  await orders.addHistory(client, row.id, to, actor, note);
  await addToOutbox(client, `order.${to}`, eventData(updated));
  return updated;
}

// ───────────── Use cases ─────────────

/**
 * Bước 1 của Saga: tạo đơn ở trạng thái pending_payment và phát order.created.
 * Giá món lấy từ Restaurant Service (đồng bộ, qua circuit breaker) – không tin giá từ client.
 */
async function createOrder(user, input, requestId) {
  const validated = await restaurantClient.validateItems(
    { restaurantId: input.restaurantId, items: input.items },
    requestId,
  );
  const { restaurant, items, subtotal } = validated;
  if (!config.allowSelfOrder && restaurant.ownerId === user.id) {
    throw forbidden('Bạn không thể tự đặt đơn tại chính nhà hàng do tài khoản của bạn sở hữu');
  }
  const deliveryFee = restaurant.deliveryFee;

  const row = await db.withTransaction(async (client) => {
    const order = await orders.insertOrder(client, {
      customerId: user.id,
      restaurantId: restaurant.id,
      restaurantName: restaurant.name,
      restaurantOwnerId: restaurant.ownerId,
      status: 'pending_payment',
      paymentMethod: input.paymentMethod,
      subtotal,
      deliveryFee,
      total: subtotal + deliveryFee,
      deliveryAddress: input.deliveryAddress,
      deliveryLat: input.deliveryLat ?? null,
      deliveryLng: input.deliveryLng ?? null,
      deliveryPlaceId: input.deliveryPlaceId || null,
      restaurantAddress: restaurant.address || null,
      restaurantLat: restaurant.latitude ?? null,
      restaurantLng: restaurant.longitude ?? null,
      phone: input.phone,
      note: input.note,
      items,
    });
    await orders.addHistory(client, order.id, 'pending_payment', 'customer', 'Đơn hàng được tạo');
    await addToOutbox(client, 'order.created', eventData(order));
    return order;
  });
  return orders.findDetailed(row.id);
}

/** Quyền xem đơn: khách đặt, chủ quán của đơn, shipper được gán, admin */
function canView(user, order) {
  if (user.role === 'admin') return true;
  if (user.role === 'customer') return order.customerId === user.id;
  if (user.role === 'restaurant_owner') return order.restaurant.ownerId === user.id;
  if (user.role === 'shipper') return order.shipperId === user.id;
  return false;
}

async function getOrder(user, id) {
  assertUuid(id);
  const order = await orders.findDetailed(id);
  if (!order || !canView(user, order)) throw notFound('Order not found');
  return order;
}

/** Thay đổi trạng thái do người dùng (chủ quán / khách / admin) thực hiện qua REST */
async function changeStatus(user, id, to, note) {
  assertUuid(id);
  await db.withTransaction(async (client) => {
    const row = await orders.findRow(client, id, { lock: true });
    if (!row) throw notFound('Order not found');

    const isOwner = user.role === 'restaurant_owner' && row.restaurant_owner_id === user.id;
    const isCustomer = user.role === 'customer' && row.customer_id === user.id;
    if (user.role !== 'admin' && !isOwner && !isCustomer) throw forbidden('You cannot modify this order');

    const patch = {};
    if (to === 'cancelled') {
      patch.cancelReason = note || (isCustomer ? 'Khách hàng huỷ đơn' : 'Nhà hàng từ chối đơn');
      // Đã trừ tiền ví -> chờ Payment Service hoàn tiền (bước bù trừ của Saga)
      if (row.payment_status === 'paid') patch.paymentStatus = 'refund_pending';
    }
    await transition(client, row, to, { actor: user.role, note, patch });
  });
  return orders.findDetailed(id);
}

module.exports = { STATUSES, TRANSITIONS, canTransition, transition, createOrder, getOrder, changeStatus, list: orders.list };
