const { describe, it, after } = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('crypto');
const { gw, loginDemo, registerFreshUser, waitFor, sleep } = require('../helpers/http');
const { getPgPool, closeAllPools, publishDomainEvent, publishToQueue, rabbitMgmtGet } = require('../helpers/infra');

const IP = '10.200.2.2';

after(async () => {
  await closeAllPools();
});

describe('Saga: DLQ Isolation & Out-of-Order Event Guards (TC-SAGA-010, 012, 013)', () => {
  it('TC-SAGA-010 [REL-01]: delivery_service_dlx_queue does NOT bind wildcard # and does not hijack other services DLQ messages', async () => {
    const bindings = await rabbitMgmtGet('/queues/%2F/delivery_service_dlx_queue/bindings');
    assert.ok(Array.isArray(bindings), 'RabbitMQ management API should return bindings for delivery_service_dlx_queue');
    const wildcardBinding = bindings.find((b) => b.source === 'food_delivery.dlx' && b.routing_key === '#');
    assert.equal(
      wildcardBinding,
      undefined,
      'delivery_service_dlx_queue must NOT bind wildcard "#" on food_delivery.dlx',
    );

    // Check delivery DLQ count before & after sending a poison message to order-service.events
    const delDlqBefore = (await rabbitMgmtGet('/queues/%2F/delivery_service_dlx_queue'))?.messages ?? 0;
    const ordDlqBefore = (await rabbitMgmtGet('/queues/%2F/order-service.events.dlq'))?.messages ?? 0;

    // Malformed JSON sent directly to order-service.events -> triggers JSON.parse error -> 1 retry -> routed to order-service.events.dlq
    await publishToQueue('order-service.events', '{malformed_json_for_dlq_test');

    const ordDlqAfter = await waitFor(
      async () => (await rabbitMgmtGet('/queues/%2F/order-service.events.dlq'))?.messages ?? 0,
      (count) => count > ordDlqBefore,
      { timeoutMs: 8000, intervalMs: 300 },
    );
    assert.ok(ordDlqAfter > ordDlqBefore, 'Poison message on order-service.events must arrive in order-service.events.dlq');

    const delDlqAfter = (await rabbitMgmtGet('/queues/%2F/delivery_service_dlx_queue'))?.messages ?? 0;
    assert.equal(
      delDlqAfter,
      delDlqBefore,
      'delivery_service_dlx_queue must NOT receive dead-lettered messages from order-service',
    );
  });

  it('TC-SAGA-012 [REL-05]: delivery-service guards against out-of-order preparing, cancelled-before-confirmed, and cancelled-after-delivered', async () => {
    const delPool = getPgPool('delivery_db');

    // Case A: order.ready_for_pickup processed, then late out-of-order order.preparing arrives -> MUST stay ready_for_pickup
    const orderA = crypto.randomUUID();
    await publishDomainEvent('order.confirmed', {
      id: crypto.randomUUID(),
      type: 'order.confirmed',
      data: {
        orderId: orderA,
        customerId: crypto.randomUUID(),
        deliveryAddress: '123 Lê Lợi, Q.1',
        restaurantAddress: '45 Nguyễn Huệ, Q.1',
        restaurantName: 'Quán Out-of-Order',
        phone: '0901234567',
        total: 80000,
        paymentMethod: 'cod',
      },
    });
    await publishDomainEvent('order.ready_for_pickup', {
      id: crypto.randomUUID(),
      type: 'order.ready_for_pickup',
      data: { orderId: orderA, status: 'ready_for_pickup' },
    });
    await waitFor(
      async () => (await delPool.query('SELECT order_status FROM deliveries WHERE order_id = $1', [orderA])).rows[0],
      (r) => r?.order_status === 'ready_for_pickup',
    );

    // Late order.preparing arrives out of order
    await publishDomainEvent('order.preparing', {
      id: crypto.randomUUID(),
      type: 'order.preparing',
      data: { orderId: orderA, status: 'preparing' },
    });
    await sleep(600);
    const afterLatePrep = (await delPool.query('SELECT order_status FROM deliveries WHERE order_id = $1', [orderA]))
      .rows[0];
    assert.equal(
      afterLatePrep.order_status,
      'ready_for_pickup',
      'Late out-of-order order.preparing must NOT downgrade ready_for_pickup',
    );

    // Case B: Delivery already marked delivered -> late order.cancelled must NOT overwrite status to failed!
    await delPool.query(`UPDATE deliveries SET status = 'delivered' WHERE order_id = $1`, [orderA]);
    await publishDomainEvent('order.cancelled', {
      id: crypto.randomUUID(),
      type: 'order.cancelled',
      data: { orderId: orderA },
    });
    await sleep(600);
    const afterLateCancel = (await delPool.query('SELECT status FROM deliveries WHERE order_id = $1', [orderA]))
      .rows[0];
    assert.equal(
      afterLateCancel.status,
      'delivered',
      'order.cancelled must NOT overwrite an already-delivered delivery to failed',
    );

    // Case C: order.cancelled arrives BEFORE order.confirmed -> must NOT leave an active pending delivery
    const orderC = crypto.randomUUID();
    await publishDomainEvent('order.cancelled', {
      id: crypto.randomUUID(),
      type: 'order.cancelled',
      data: { orderId: orderC },
    });
    await sleep(400);
    await publishDomainEvent('order.confirmed', {
      id: crypto.randomUUID(),
      type: 'order.confirmed',
      data: {
        orderId: orderC,
        customerId: crypto.randomUUID(),
        deliveryAddress: '123 Lê Lợi, Q.1',
        restaurantAddress: '45 Nguyễn Huệ, Q.1',
        restaurantName: 'Quán Cancel First',
        phone: '0901234567',
        total: 50000,
        paymentMethod: 'cod',
      },
    });
    await sleep(600);
    const rowC = (await delPool.query('SELECT status, order_status FROM deliveries WHERE order_id = $1', [orderC]))
      .rows[0];
    assert.ok(
      !rowC || (rowC.status === 'failed' && rowC.order_status === 'cancelled'),
      `Cancelled order must not end up as active pending delivery, got ${JSON.stringify(rowC)}`,
    );
  });

  it('TC-SAGA-013 [REL-05]: order-service ignores late delivery.assigned event when order is already cancelled', async () => {
    const buyer = await registerFreshUser({ roles: ['customer'], clientIp: IP });
    const pho = (
      await gw('GET', `/api/restaurants?search=${encodeURIComponent('Phở Hà Nội')}`, { clientIp: IP })
    ).data.items[0];
    const menu = (await gw('GET', `/api/restaurants/${pho.id}/menu`, { clientIp: IP })).data;

    const ord = (
      await gw('POST', '/api/orders', {
        token: buyer.token,
        clientIp: IP,
        body: {
          restaurantId: pho.id,
          items: [{ menuItemId: menu[0].id, quantity: 1 }],
          deliveryAddress: '268 Lý Thường Kiệt, Q.10',
          phone: '0901234567',
          paymentMethod: 'cod',
        },
      })
    ).data;
    await waitFor(
      async () => (await gw('GET', `/api/orders/${ord.id}`, { token: buyer.token, clientIp: IP })).data,
      (o) => o?.status === 'placed',
    );
    await gw('POST', `/api/orders/${ord.id}/cancel`, {
      token: buyer.token,
      clientIp: IP,
      body: { reason: 'Huỷ trước khi gán shipper' },
    });

    const lateShipperId = '00000000-0000-4000-8000-000000000004';
    await publishDomainEvent('delivery.assigned', {
      id: crypto.randomUUID(),
      type: 'delivery.assigned',
      data: { orderId: ord.id, shipperId: lateShipperId },
    });
    await sleep(800);

    const afterLateAssign = (await gw('GET', `/api/orders/${ord.id}`, { token: buyer.token, clientIp: IP })).data;
    assert.equal(afterLateAssign.status, 'cancelled');
    assert.equal(afterLateAssign.shipperId, null, 'Cancelled order must ignore late delivery.assigned event');
  });
});
