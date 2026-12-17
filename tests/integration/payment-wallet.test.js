const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
const { gw, loginDemo, registerFreshUser, waitFor } = require('../helpers/http');

const IP = '10.200.1.5';

describe('Integration: Payment Service, Wallet Concurrency, Idempotency & COD Collection (TC-PAY)', () => {
  it('TC-PAY-001..005 [REL-07]: enforces wallet role RBAC, top-up boundaries, concurrent lockWallet safety, and Idempotency-Key', async () => {
    const owner = (await loginDemo('owner@food.local', '123456', {}, IP)).data.accessToken;
    const shipper = (await loginDemo('shipper@food.local', '123456', {}, IP)).data.accessToken;
    const admin = (await loginDemo('admin@food.local', '123456', {}, IP)).data.accessToken;

    for (const nonCust of [owner, shipper, admin]) {
      assert.equal((await gw('GET', '/api/wallets/me', { token: nonCust, clientIp: IP })).status, 403);
      assert.equal(
        (await gw('POST', '/api/wallets/me/top-up', { token: nonCust, clientIp: IP, body: { amount: 50000 } })).status,
        403,
      );
    }

    const user = await registerFreshUser({ roles: ['customer'], clientIp: IP });
    const initial = await gw('GET', '/api/wallets/me', { token: user.token, clientIp: IP });
    assert.equal(initial.status, 200);
    assert.equal(initial.data.balance, 0);

    // Boundary checks: min 10,000, max 10,000,000, integer only
    for (const invalidAmount of [9999, 10000001, -20000, 15000.5]) {
      const bad = await gw('POST', '/api/wallets/me/top-up', {
        token: user.token,
        clientIp: IP,
        body: { amount: invalidAmount },
      });
      assert.equal(bad.status, 400, `Expected 400 for amount=${invalidAmount}`);
    }

    const minOk = await gw('POST', '/api/wallets/me/top-up', {
      token: user.token,
      clientIp: IP,
      body: { amount: 10000 },
    });
    assert.equal(minOk.status, 200);
    assert.equal(minOk.data.balance, 10000);

    // 5 concurrent top-ups of 20,000 -> must serialize via SELECT FOR UPDATE to exact +100,000
    await Promise.all(
      Array.from({ length: 5 }, () =>
        gw('POST', '/api/wallets/me/top-up', {
          token: user.token,
          clientIp: IP,
          body: { amount: 20000 },
        }),
      ),
    );
    const afterConcurrent = await gw('GET', '/api/wallets/me', { token: user.token, clientIp: IP });
    assert.equal(afterConcurrent.data.balance, 110000);

    // [REL-07] Retrying top-up with the SAME Idempotency-Key header must NOT double-credit!
    const idemKey = `topup-idem-${Date.now()}`;
    const idem1 = await gw('POST', '/api/wallets/me/top-up', {
      token: user.token,
      clientIp: IP,
      headers: { 'Idempotency-Key': idemKey },
      body: { amount: 50000 },
    });
    assert.equal(idem1.status, 200);
    assert.equal(idem1.data.balance, 160000);

    const idem2 = await gw('POST', '/api/wallets/me/top-up', {
      token: user.token,
      clientIp: IP,
      headers: { 'Idempotency-Key': idemKey },
      body: { amount: 50000 },
    });
    assert.equal(idem2.status, 200);
    assert.equal(idem2.data.balance, 160000, 'Duplicate Idempotency-Key top-up must NOT double-credit wallet');
  });

  it('TC-PAY-008 & 013: completes COD payment collection on delivery (payment.collected -> paid) and blocks payment IDOR', async () => {
    const buyer = await registerFreshUser({ roles: ['customer'], clientIp: IP });
    const otherCust = (await loginDemo('customer@food.local', '123456', {}, IP)).data.accessToken;
    const owner = (await loginDemo('owner@food.local', '123456', {}, IP)).data.accessToken;
    const shipper = (await loginDemo('shipper@food.local', '123456', {}, IP)).data.accessToken;
    const admin = (await loginDemo('admin@food.local', '123456', {}, IP)).data.accessToken;

    const pho = (
      await gw('GET', `/api/restaurants?search=${encodeURIComponent('Phở Hà Nội')}`, { clientIp: IP })
    ).data.items[0];
    const menu = (await gw('GET', `/api/restaurants/${pho.id}/menu`, { clientIp: IP })).data;

    const codOrder = (
      await gw('POST', '/api/orders', {
        token: buyer.token,
        clientIp: IP,
        body: {
          restaurantId: pho.id,
          items: [{ menuItemId: menu[0].id, quantity: 1 }],
          deliveryAddress: '268 Lý Thường Kiệt, Q.10, TP.HCM',
          deliveryLat: 10.7721,
          deliveryLng: 106.6579,
          phone: '0901234567',
          paymentMethod: 'cod',
        },
      })
    ).data;

    await waitFor(
      async () => (await gw('GET', `/api/orders/${codOrder.id}`, { token: buyer.token, clientIp: IP })).data,
      (o) => o?.status === 'placed',
    );

    const pPending = await gw('GET', `/api/payments/order/${codOrder.id}`, { token: buyer.token, clientIp: IP });
    assert.equal(pPending.status, 200);
    assert.equal(pPending.data.status, 'pending');

    // IDOR checks on GET /api/payments/order/:orderId
    for (const outsider of [otherCust, owner, shipper]) {
      const res = await gw('GET', `/api/payments/order/${codOrder.id}`, { token: outsider, clientIp: IP });
      assert.equal(res.status, 404);
    }
    assert.equal(
      (await gw('GET', `/api/payments/order/${codOrder.id}`, { token: admin, clientIp: IP })).status,
      200,
    );

    // Advance order to delivered -> COD payment must become succeeded & order.payment.status === 'paid'
    await gw('PATCH', `/api/orders/${codOrder.id}/status`, { token: owner, clientIp: IP, body: { status: 'confirmed' } });
    await gw('PATCH', `/api/orders/${codOrder.id}/status`, { token: owner, clientIp: IP, body: { status: 'preparing' } });
    await gw('PATCH', `/api/orders/${codOrder.id}/status`, {
      token: owner,
      clientIp: IP,
      body: { status: 'ready_for_pickup' },
    });

    const delList = await waitFor(
      async () => (await gw('GET', '/api/deliveries', { token: shipper, clientIp: IP })).data,
      (list) => Array.isArray(list) && list.some((d) => d.order_id === codOrder.id && d.order_status === 'ready_for_pickup'),
    );
    const del = delList.find((d) => d.order_id === codOrder.id);

    await gw('PATCH', `/api/deliveries/${del.id}/status`, {
      token: shipper,
      clientIp: IP,
      body: { status: 'picking_up' },
    });
    await gw('PATCH', `/api/deliveries/${del.id}/status`, {
      token: shipper,
      clientIp: IP,
      body: { status: 'delivering' },
    });
    await gw('PATCH', `/api/deliveries/${del.id}/status`, {
      token: shipper,
      clientIp: IP,
      body: { status: 'delivered' },
    });

    const finalOrder = await waitFor(
      async () => (await gw('GET', `/api/orders/${codOrder.id}`, { token: buyer.token, clientIp: IP })).data,
      (o) => o?.status === 'delivered' && o?.payment?.status === 'paid',
    );
    assert.equal(finalOrder.status, 'delivered');
    assert.equal(finalOrder.payment.status, 'paid');

    const pCollected = await gw('GET', `/api/payments/order/${codOrder.id}`, { token: buyer.token, clientIp: IP });
    assert.equal(pCollected.data.status, 'succeeded');
  });
});
