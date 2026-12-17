const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
const env = require('../helpers/env');
const { request, gw, loginDemo, registerFreshUser, waitFor } = require('../helpers/http');

const IP = '10.200.1.4';

describe('Integration: Order Service, Self-Order Guard, State Machine & IDOR (TC-ORD)', () => {
  it('TC-ORD-001 & 002: ignores spoofed client prices and blocks self-ordering on own restaurant (ALLOW_SELF_ORDER=false)', async () => {
    const admin = (await loginDemo('admin@food.local', '123456', {}, IP)).data.accessToken;
    const dual = await registerFreshUser({ roles: ['customer', 'restaurant_owner'], clientIp: IP });

    const ownerToken = (
      await gw('POST', '/api/auth/switch-role', {
        token: dual.token,
        clientIp: IP,
        body: { role: 'restaurant_owner' },
      })
    ).data.accessToken;

    const myRest = (
      await gw('POST', '/api/restaurants', {
        token: ownerToken,
        clientIp: IP,
        body: { name: 'Quán Tự Đặt Test', address: '88 Đồng Khởi, Q.1', deliveryFee: 18000 },
      })
    ).data;
    await gw('PATCH', `/api/restaurants/${myRest.id}/status`, {
      token: admin,
      clientIp: IP,
      body: { status: 'approved' },
    });
    const myDish = (
      await gw('POST', `/api/restaurants/${myRest.id}/menu`, {
        token: ownerToken,
        clientIp: IP,
        body: { name: 'Phở Bò', price: 60000 },
      })
    ).data;

    // Switch to customer and try ordering from own restaurant -> 403
    const custToken = (
      await gw('POST', '/api/auth/switch-role', {
        token: ownerToken,
        clientIp: IP,
        body: { role: 'customer' },
      })
    ).data.accessToken;

    const selfOrder = await gw('POST', '/api/orders', {
      token: custToken,
      clientIp: IP,
      body: {
        restaurantId: myRest.id,
        items: [{ menuItemId: myDish.id, quantity: 1 }],
        deliveryAddress: '268 Lý Thường Kiệt, Q.10',
        phone: '0901234567',
        paymentMethod: 'cod',
      },
    });
    assert.equal(selfOrder.status, 403);

    // Another customer orders with spoofed price=1 -> server computes 60000 + 18000 = 78000
    const otherBuyer = await registerFreshUser({ roles: ['customer'], clientIp: IP });
    const validOrder = await gw('POST', '/api/orders', {
      token: otherBuyer.token,
      clientIp: IP,
      body: {
        restaurantId: myRest.id,
        items: [{ menuItemId: myDish.id, quantity: 2, price: 1 }],
        subtotal: 2,
        total: 2,
        deliveryAddress: '268 Lý Thường Kiệt, Q.10',
        phone: '0901234567',
        paymentMethod: 'cod',
      },
    });
    assert.equal(validOrder.status, 201);
    assert.equal(validOrder.data.subtotal, 120000);
    assert.equal(validOrder.data.deliveryFee, 18000);
    assert.equal(validOrder.data.total, 138000);

    // Cleanup
    await gw('PATCH', `/api/restaurants/${myRest.id}/status`, {
      token: admin,
      clientIp: IP,
      body: { status: 'rejected' },
    });
  });

  it('TC-ORD-006..014 [REL-04]: enforces admin/owner/customer transition matrix, empty-body cancel, and malformed UUID 404 on internal route', async () => {
    const buyer = await registerFreshUser({ roles: ['customer'], clientIp: IP });
    const otherCust = (await loginDemo('customer@food.local', '123456', {}, IP)).data.accessToken;
    const owner = (await loginDemo('owner@food.local', '123456', {}, IP)).data.accessToken;
    const admin = (await loginDemo('admin@food.local', '123456', {}, IP)).data.accessToken;

    const pho = (
      await gw('GET', `/api/restaurants?search=${encodeURIComponent('Phở Hà Nội')}`, { clientIp: IP })
    ).data.items[0];
    const menu = (await gw('GET', `/api/restaurants/${pho.id}/menu`, { clientIp: IP })).data;

    // Order A: test POST /:id/cancel with NO body at all
    const orderA = (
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
      async () => (await gw('GET', `/api/orders/${orderA.id}`, { token: buyer.token, clientIp: IP })).data,
      (o) => o?.status === 'placed',
    );

    // Empty body POST /cancel must succeed (200), not fail with 400
    const emptyCancel = await gw('POST', `/api/orders/${orderA.id}/cancel`, {
      token: buyer.token,
      clientIp: IP,
    });
    assert.equal(emptyCancel.status, 200, 'POST /orders/:id/cancel without body must default cleanly and return 200');
    assert.equal(emptyCancel.data.status, 'cancelled');

    // Order B: test Admin blocked from kitchen transitions & preparing un-cancellable
    const orderB = (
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
      async () => (await gw('GET', `/api/orders/${orderB.id}`, { token: buyer.token, clientIp: IP })).data,
      (o) => o?.status === 'placed',
    );

    const adminConfirm = await gw('PATCH', `/api/orders/${orderB.id}/status`, {
      token: admin,
      clientIp: IP,
      body: { status: 'confirmed' },
    });
    assert.equal(adminConfirm.status, 409, 'Admin cannot transition placed -> confirmed');

    await gw('PATCH', `/api/orders/${orderB.id}/status`, {
      token: owner,
      clientIp: IP,
      body: { status: 'confirmed' },
    });
    // Customer cannot cancel once confirmed -> 409
    const custCancelAfterConfirm = await gw('POST', `/api/orders/${orderB.id}/cancel`, {
      token: buyer.token,
      clientIp: IP,
      body: { reason: 'Đổi ý muộn' },
    });
    assert.equal(custCancelAfterConfirm.status, 409);

    await gw('PATCH', `/api/orders/${orderB.id}/status`, {
      token: owner,
      clientIp: IP,
      body: { status: 'preparing' },
    });
    // Neither Owner nor Admin can cancel once preparing -> 409
    const ownerCancelPrep = await gw('PATCH', `/api/orders/${orderB.id}/status`, {
      token: owner,
      clientIp: IP,
      body: { status: 'cancelled' },
    });
    assert.equal(ownerCancelPrep.status, 409);
    const adminCancelPrep = await gw('POST', `/api/orders/${orderB.id}/cancel`, {
      token: admin,
      clientIp: IP,
      body: { reason: 'Admin thử huỷ lúc đang nấu' },
    });
    assert.equal(adminCancelPrep.status, 409);

    // IDOR check & malformed UUID check on public and internal routes
    const idorGet = await gw('GET', `/api/orders/${orderB.id}`, { token: otherCust, clientIp: IP });
    assert.equal(idorGet.status, 404);

    const badInternalUuid = await request(env.ORDER_URL, 'GET', '/internal/orders/not-a-uuid', {
      clientIp: null,
    });
    assert.equal(badInternalUuid.status, 404, 'GET /internal/orders/:id with bad UUID must return 404 instead of 500');
  });
});
