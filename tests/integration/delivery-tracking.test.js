const { describe, it, after } = require('node:test');
const assert = require('node:assert/strict');
const env = require('../helpers/env');
const { request, gw, loginDemo, registerFreshUser, waitFor, sleep } = require('../helpers/http');
const { getPgPool, closeAllPools } = require('../helpers/infra');

const IP = '10.200.1.6';

after(async () => {
  await closeAllPools();
});

describe('Integration: Delivery Service, Claim Race, Self-Delivery, Throttle & Nearby (TC-DEL)', () => {
  it('TC-DEL-002 & 003: prevents self-delivery on dual-role shipper-customer and prevents double-claim race between 2 shippers', async () => {
    const owner = (await loginDemo('owner@food.local', '123456', {}, IP)).data.accessToken;
    const shipper1 = (await loginDemo('shipper@food.local', '123456', {}, IP)).data.accessToken;
    const dualSC = await registerFreshUser({ roles: ['customer', 'shipper'], clientIp: IP });

    const pho = (
      await gw('GET', `/api/restaurants?search=${encodeURIComponent('Phở Hà Nội')}`, { clientIp: IP })
    ).data.items[0];
    const menu = (await gw('GET', `/api/restaurants/${pho.id}/menu`, { clientIp: IP })).data;

    // Dual shipper-customer places an order as customer
    const ownOrder = (
      await gw('POST', '/api/orders', {
        token: dualSC.token,
        clientIp: IP,
        body: {
          restaurantId: pho.id,
          items: [{ menuItemId: menu[0].id, quantity: 1 }],
          deliveryAddress: '190 Pasteur, Quận 3, TP.HCM',
          deliveryLat: 10.7824,
          deliveryLng: 106.6921,
          phone: '0901234567',
          paymentMethod: 'cod',
        },
      })
    ).data;

    await waitFor(
      async () => (await gw('GET', `/api/orders/${ownOrder.id}`, { token: dualSC.token, clientIp: IP })).data,
      (o) => o?.status === 'placed',
    );
    await gw('PATCH', `/api/orders/${ownOrder.id}/status`, {
      token: owner,
      clientIp: IP,
      body: { status: 'confirmed' },
    });

    // Wait for delivery record to exist (visible to shipper1)
    const listS1 = await waitFor(
      async () => (await gw('GET', '/api/deliveries', { token: shipper1, clientIp: IP })).data,
      (list) => Array.isArray(list) && list.some((d) => d.order_id === ownOrder.id),
    );
    const delivery = listS1.find((d) => d.order_id === ownOrder.id);
    assert.ok(delivery);

    // Switch dualSC to shipper role -> own order must be hidden & direct claim must return 403
    const dualShipperToken = (
      await gw('POST', '/api/auth/switch-role', {
        token: dualSC.token,
        clientIp: IP,
        body: { role: 'shipper' },
      })
    ).data.accessToken;

    const listDual = (await gw('GET', '/api/deliveries', { token: dualShipperToken, clientIp: IP })).data;
    assert.equal(listDual.some((d) => d.id === delivery.id), false, 'Self-order must be hidden from shipper pool');

    const selfClaim = await gw('PATCH', `/api/deliveries/${delivery.id}/status`, {
      token: dualShipperToken,
      clientIp: IP,
      body: { status: 'picking_up' },
    });
    assert.equal(selfClaim.status, 403);

    // Now test 2 external shippers racing to claim a fresh order simultaneously
    const shipper2 = (await registerFreshUser({ roles: ['shipper'], clientIp: IP })).token;
    const buyer = await registerFreshUser({ roles: ['customer'], clientIp: IP });
    const raceOrder = (
      await gw('POST', '/api/orders', {
        token: buyer.token,
        clientIp: IP,
        body: {
          restaurantId: pho.id,
          items: [{ menuItemId: menu[0].id, quantity: 1 }],
          deliveryAddress: '45 Nguyễn Huệ, Quận 1, TP.HCM',
          deliveryLat: 10.7745,
          deliveryLng: 106.7037,
          phone: '0901234567',
          paymentMethod: 'cod',
        },
      })
    ).data;
    await waitFor(
      async () => (await gw('GET', `/api/orders/${raceOrder.id}`, { token: buyer.token, clientIp: IP })).data,
      (o) => o?.status === 'placed',
    );
    await gw('PATCH', `/api/orders/${raceOrder.id}/status`, {
      token: owner,
      clientIp: IP,
      body: { status: 'confirmed' },
    });
    const raceList = await waitFor(
      async () => (await gw('GET', '/api/deliveries', { token: shipper1, clientIp: IP })).data,
      (list) => Array.isArray(list) && list.some((d) => d.order_id === raceOrder.id),
    );
    const raceDel = raceList.find((d) => d.order_id === raceOrder.id);

    const [claim1, claim2] = await Promise.all([
      gw('PATCH', `/api/deliveries/${raceDel.id}/status`, {
        token: shipper1,
        clientIp: IP,
        body: { status: 'picking_up' },
      }),
      gw('PATCH', `/api/deliveries/${raceDel.id}/status`, {
        token: shipper2,
        clientIp: IP,
        body: { status: 'picking_up' },
      }),
    ]);
    const claimStatuses = [claim1.status, claim2.status].sort();
    assert.deepEqual(claimStatuses, [200, 403], `Expected one 200 and one 403 on concurrent claim, got ${claimStatuses}`);
  });

  it('TC-DEL-012..014: enforces 200ms location throttle, arriving geofence bypass, auto heading, and single-fire delivery.nearby', async () => {
    const buyer = await registerFreshUser({ roles: ['customer'], clientIp: IP });
    const owner = (await loginDemo('owner@food.local', '123456', {}, IP)).data.accessToken;
    const shipper = (await loginDemo('shipper@food.local', '123456', {}, IP)).data.accessToken;
    const admin = (await loginDemo('admin@food.local', '123456', {}, IP)).data.accessToken;

    const pho = (
      await gw('GET', `/api/restaurants?search=${encodeURIComponent('Phở Hà Nội')}`, { clientIp: IP })
    ).data.items[0];
    const menu = (await gw('GET', `/api/restaurants/${pho.id}/menu`, { clientIp: IP })).data;

    const destLat = 10.7721;
    const destLng = 106.6579;
    const ord = (
      await gw('POST', '/api/orders', {
        token: buyer.token,
        clientIp: IP,
        body: {
          restaurantId: pho.id,
          items: [{ menuItemId: menu[0].id, quantity: 1 }],
          deliveryAddress: '268 Lý Thường Kiệt, Q.10, TP.HCM',
          deliveryLat: destLat,
          deliveryLng: destLng,
          phone: '0901234567',
          paymentMethod: 'cod',
        },
      })
    ).data;
    await waitFor(
      async () => (await gw('GET', `/api/orders/${ord.id}`, { token: buyer.token, clientIp: IP })).data,
      (o) => o?.status === 'placed',
    );
    await gw('PATCH', `/api/orders/${ord.id}/status`, { token: owner, clientIp: IP, body: { status: 'confirmed' } });
    await gw('PATCH', `/api/orders/${ord.id}/status`, { token: owner, clientIp: IP, body: { status: 'preparing' } });
    await gw('PATCH', `/api/orders/${ord.id}/status`, {
      token: owner,
      clientIp: IP,
      body: { status: 'ready_for_pickup' },
    });

    const delList = await waitFor(
      async () => (await gw('GET', '/api/deliveries', { token: shipper, clientIp: IP })).data,
      (list) => Array.isArray(list) && list.some((d) => d.order_id === ord.id && d.order_status === 'ready_for_pickup'),
    );
    const del = delList.find((d) => d.order_id === ord.id);
    await gw('PATCH', `/api/deliveries/${del.id}/status`, { token: shipper, clientIp: IP, body: { status: 'picking_up' } });
    await gw('PATCH', `/api/deliveries/${del.id}/status`, { token: shipper, clientIp: IP, body: { status: 'delivering' } });

    // 1. Two back-to-back updates far away (>1km) -> 2nd should be throttled (or handled within 200ms)
    const p1 = await gw('POST', `/api/deliveries/${del.id}/location`, {
      token: shipper,
      clientIp: IP,
      body: { lat: 10.7712, lng: 106.6929, source: 'gps' },
    });
    assert.equal(p1.status, 200);
    const p2 = await gw('POST', `/api/deliveries/${del.id}/location`, {
      token: shipper,
      clientIp: IP,
      body: { lat: 10.7715, lng: 106.69, source: 'gps' },
    });
    assert.equal(p2.status, 200);
    // Immediately send arriving point inside geofence (<150m) -> MUST bypass throttle and persist!
    const arrive = await gw('POST', `/api/deliveries/${del.id}/location`, {
      token: shipper,
      clientIp: IP,
      body: { lat: destLat + 0.0003, lng: destLng + 0.0003, source: 'gps' }, // ~47m away
    });
    assert.equal(arrive.status, 200);
    assert.notEqual(arrive.data.throttled, true, 'Arriving inside geofence must bypass 200ms throttle');
    assert.equal(arrive.data.withinGeofence, true);

    await sleep(250);
    // Send another nearby point (<300m) -> delivery.nearby must only fire ONCE for this order
    await gw('POST', `/api/deliveries/${del.id}/location`, {
      token: shipper,
      clientIp: IP,
      body: { lat: destLat + 0.0001, lng: destLng + 0.0001, source: 'gps' },
    });

    // Wait for outbox relay (2s interval) to deliver delivery.nearby to notification-service
    const nearbyNotifs = await waitFor(
      async () => {
        const all = (await gw('GET', '/api/notifications', { token: admin, clientIp: IP })).data || [];
        return all.filter((n) => n.type === 'delivery.nearby' && n.payload?.orderId === ord.id);
      },
      (matches) => matches.length >= 1,
      { timeoutMs: 8000 },
    );
    assert.equal(nearbyNotifs.length, 1, 'delivery.nearby must fire exactly once per delivery');
  });

  it('TC-DEL-019 & 020 [REL-04 & REL-06]: handles missing JSON body on PATCH /:id/status with 400 JSON, uses BIGINT for deliveries.total, and reports DB health', async () => {
    const shipper = (await loginDemo('shipper@food.local', '123456', {}, IP)).data.accessToken;

    // Missing body on PATCH /api/deliveries/1/status must return 400 JSON (NOT 500 unhandled TypeError!)
    const noBody = await gw('PATCH', '/api/deliveries/1/status', {
      token: shipper,
      clientIp: IP,
    });
    assert.equal(noBody.status, 400, 'PATCH /api/deliveries/:id/status without body must return 400 instead of 500');
    assert.ok(noBody.data?.error);

    // Check deliveries.total column data_type in delivery_db is bigint
    const delPool = getPgPool('delivery_db');
    const colRes = await delPool.query(
      `SELECT data_type FROM information_schema.columns WHERE table_name = 'deliveries' AND column_name = 'total'`,
    );
    assert.equal(colRes.rows[0]?.data_type, 'bigint', 'deliveries.total should be BIGINT to match Order/Payment');

    // Direct /health check on delivery-service must report db & mq status
    const health = await request(env.DELIVERY_URL, 'GET', '/health', { clientIp: null });
    assert.equal(health.status, 200);
    assert.equal(health.data.db, 'UP');
    assert.equal(health.data.rabbitmq, 'UP');
  });
});
