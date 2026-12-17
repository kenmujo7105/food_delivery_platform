const { describe, it, after } = require('node:test');
const assert = require('node:assert/strict');
const { gw, registerFreshUser, waitFor, sleep } = require('../helpers/http');
const { getPgPool, closeAllPools, publishDomainEvent } = require('../helpers/infra');

const IP = '10.200.2.1';

after(async () => {
  await closeAllPools();
});

describe('Saga: Compensation, Pending-Payment Cancel Race, Double-Spend & Idempotency (TC-SAGA)', () => {
  it('TC-SAGA-006: canceling during 1500ms pending_payment window always preserves 100% wallet balance (tombstone & instant-refund paths)', async () => {
    const buyer = await registerFreshUser({ roles: ['customer'], clientIp: IP });
    await gw('POST', '/api/wallets/me/top-up', {
      token: buyer.token,
      clientIp: IP,
      body: { amount: 300000 },
    });

    const pho = (
      await gw('GET', `/api/restaurants?search=${encodeURIComponent('Phở Hà Nội')}`, { clientIp: IP })
    ).data.items[0];
    const menu = (await gw('GET', `/api/restaurants/${pho.id}/menu`, { clientIp: IP })).data;
    const item = menu[0];

    // Cancel at 3 different timings inside the 1500ms payment processing window
    for (const delayMs of [10, 350, 950]) {
      const created = await gw('POST', '/api/orders', {
        token: buyer.token,
        clientIp: IP,
        body: {
          restaurantId: pho.id,
          items: [{ menuItemId: item.id, quantity: 1 }],
          deliveryAddress: '268 Lý Thường Kiệt, Q.10',
          phone: '0901234567',
          paymentMethod: 'wallet',
        },
      });
      assert.equal(created.status, 201);
      await sleep(delayMs);

      const cancelRes = await gw('POST', `/api/orders/${created.data.id}/cancel`, {
        token: buyer.token,
        clientIp: IP,
        body: { reason: `Race cancel at ${delayMs}ms` },
      });
      assert.equal(cancelRes.status, 200);
    }

    // Wait for Payment Saga to finish processing all in-flight events and refunds
    const settledWallet = await waitFor(
      async () => (await gw('GET', '/api/wallets/me', { token: buyer.token, clientIp: IP })).data,
      (w) => w?.balance === 300000,
      { timeoutMs: 12000, intervalMs: 300 },
    );
    // Give 1 extra second to ensure no late debit happens after tombstone
    await sleep(1000);
    const finalWallet = (await gw('GET', '/api/wallets/me', { token: buyer.token, clientIp: IP })).data;
    assert.equal(settledWallet.balance, 300000);
    assert.equal(finalWallet.balance, 300000, 'Wallet balance must return to exact 300,000 VND after pending_payment cancel races');
  });

  it('TC-SAGA-007: prevents double-spend when 2 concurrent wallet orders exceed total balance', async () => {
    const buyer = await registerFreshUser({ roles: ['customer'], clientIp: IP });
    const pho = (
      await gw('GET', `/api/restaurants?search=${encodeURIComponent('Phở Hà Nội')}`, { clientIp: IP })
    ).data.items[0];
    const menu = (await gw('GET', `/api/restaurants/${pho.id}/menu`, { clientIp: IP })).data;
    const item = menu.find((m) => m.name === 'Phở đặc biệt') || menu[0]; // 75k + 15k ship = 90k
    const singleOrderTotal = item.price + pho.deliveryFee;

    // Fund enough for 1 order + 50k leftover, NOT enough for 2 orders
    const initialFund = singleOrderTotal + 50000;
    await gw('POST', '/api/wallets/me/top-up', {
      token: buyer.token,
      clientIp: IP,
      body: { amount: initialFund },
    });

    const payload = {
      restaurantId: pho.id,
      items: [{ menuItemId: item.id, quantity: 1 }],
      deliveryAddress: '268 Lý Thường Kiệt, Q.10',
      phone: '0901234567',
      paymentMethod: 'wallet',
    };

    const [o1, o2] = await Promise.all([
      gw('POST', '/api/orders', { token: buyer.token, clientIp: IP, body: payload }),
      gw('POST', '/api/orders', { token: buyer.token, clientIp: IP, body: payload }),
    ]);
    assert.equal(o1.status, 201);
    assert.equal(o2.status, 201);

    const [s1, s2] = await Promise.all([
      waitFor(
        async () => (await gw('GET', `/api/orders/${o1.data.id}`, { token: buyer.token, clientIp: IP })).data,
        (o) => o && o.status !== 'pending_payment',
      ),
      waitFor(
        async () => (await gw('GET', `/api/orders/${o2.data.id}`, { token: buyer.token, clientIp: IP })).data,
        (o) => o && o.status !== 'pending_payment',
      ),
    ]);

    const finalStatuses = [s1.status, s2.status].sort();
    assert.deepEqual(finalStatuses, ['cancelled', 'placed'], `Expected 1 placed and 1 cancelled, got ${finalStatuses}`);

    const wallet = (await gw('GET', '/api/wallets/me', { token: buyer.token, clientIp: IP })).data;
    assert.equal(wallet.balance, 50000, 'Exact 1 order must be debited, leaving 50,000 VND');
  });

  it('TC-SAGA-008: idempotent consumers ignore replayed RabbitMQ events with already-processed event_id', async () => {
    const payPool = getPgPool('payment_db');
    const { rows } = await payPool.query(
      `SELECT event_id, event_type FROM processed_events WHERE event_type = 'order.created' ORDER BY processed_at DESC LIMIT 1`,
    );
    assert.ok(rows.length === 1, 'Expected at least 1 processed order.created event');
    const existingEventId = rows[0].event_id;

    const buyer = await registerFreshUser({ roles: ['customer'], clientIp: IP });
    await gw('POST', '/api/wallets/me/top-up', { token: buyer.token, clientIp: IP, body: { amount: 100000 } });

    // Re-publish an order.created carrying an ALREADY processed event_id -> must be skipped without debiting buyer!
    await publishDomainEvent('order.created', {
      id: existingEventId,
      type: 'order.created',
      occurredAt: new Date().toISOString(),
      data: {
        orderId: '00000000-0000-4000-8000-999999999999',
        customerId: buyer.user.id,
        restaurantName: 'Replay Attack Test',
        total: 50000,
        paymentMethod: 'wallet',
      },
    });
    await sleep(2200);

    const walletAfter = (await gw('GET', '/api/wallets/me', { token: buyer.token, clientIp: IP })).data;
    assert.equal(walletAfter.balance, 100000, 'Duplicate event_id must be skipped by processed_events');
  });

  it('TC-SAGA-015 [REL-03]: burst of 12 concurrent orders converges rapidly without PostgreSQL pool exhaustion', async () => {
    const buyer = await registerFreshUser({ roles: ['customer'], clientIp: IP });
    await gw('POST', '/api/wallets/me/top-up', {
      token: buyer.token,
      clientIp: IP,
      body: { amount: 3000000 },
    });
    const pho = (
      await gw('GET', `/api/restaurants?search=${encodeURIComponent('Phở Hà Nội')}`, { clientIp: IP })
    ).data.items[0];
    const menu = (await gw('GET', `/api/restaurants/${pho.id}/menu`, { clientIp: IP })).data;

    const createdList = await Promise.all(
      Array.from({ length: 12 }, () =>
        gw('POST', '/api/orders', {
          token: buyer.token,
          clientIp: IP,
          body: {
            restaurantId: pho.id,
            items: [{ menuItemId: menu[0].id, quantity: 1 }],
            deliveryAddress: '268 Lý Thường Kiệt, Q.10',
            phone: '0901234567',
            paymentMethod: 'wallet',
          },
        }),
      ),
    );
    assert.ok(createdList.every((r) => r.status === 201));

    const settled = await Promise.all(
      createdList.map((r) =>
        waitFor(
          async () => (await gw('GET', `/api/orders/${r.data.id}`, { token: buyer.token, clientIp: IP })).data,
          (o) => o?.status === 'placed',
          { timeoutMs: 25000, intervalMs: 300 },
        ),
      ),
    );
    assert.ok(settled.every((o) => o?.status === 'placed'));
  });
});
