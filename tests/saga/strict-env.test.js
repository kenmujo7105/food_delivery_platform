const { describe, it, before, after } = require('node:test');
const assert = require('node:assert/strict');
const { execSync } = require('child_process');
const { gw, loginDemo, registerFreshUser, waitFor } = require('../helpers/http');

const IP = '10.200.2.4';

describe('Strict Mode Verification: DEMO_MODE=false & ENFORCE_GEOFENCE=true (TC-DEL-011, 015, 016)', () => {
  before(async () => {
    execSync('docker compose up -d --force-recreate delivery-service', {
      stdio: 'ignore',
      env: {
        ...process.env,
        DEMO_MODE: 'false',
        ENFORCE_GEOFENCE: 'true',
        GEOFENCE_METERS: '150',
      },
    });
    await waitFor(
      async () => (await gw('GET', '/health', { clientIp: IP })).status,
      (s) => s === 200,
      { timeoutMs: 25000, intervalMs: 500 },
    );
  });

  after(async () => {
    execSync('docker compose up -d --force-recreate delivery-service', {
      stdio: 'ignore',
      env: {
        ...process.env,
        DEMO_MODE: 'true',
        ENFORCE_GEOFENCE: 'false',
        GEOFENCE_METERS: '150',
      },
    });
    await waitFor(
      async () => (await gw('GET', '/health', { clientIp: IP })).status,
      (s) => s === 200,
      { timeoutMs: 25000, intervalMs: 500 },
    );
  });

  it('blocks simulated location updates when DEMO_MODE=false and enforces 150m geofence before delivered (with Admin bypass)', async () => {
    const buyer = await registerFreshUser({ roles: ['customer'], clientIp: IP });
    const owner = (await loginDemo('owner@food.local', '123456', {}, IP)).data.accessToken;
    const shipper = (await loginDemo('shipper@food.local', '123456', {}, IP)).data.accessToken;
    const admin = (await loginDemo('admin@food.local', '123456', {}, IP)).data.accessToken;

    const cfg = await gw('GET', '/api/deliveries/config', { token: buyer.token, clientIp: IP });
    assert.equal(cfg.status, 200);
    assert.equal(cfg.data.demoMode, false);
    assert.equal(cfg.data.enforceGeofence, true);
    assert.equal(cfg.data.geofenceMeters, 150);

    const pho = (
      await gw('GET', `/api/restaurants?search=${encodeURIComponent('Phở Hà Nội')}`, { clientIp: IP })
    ).data.items[0];
    const menu = (await gw('GET', `/api/restaurants/${pho.id}/menu`, { clientIp: IP })).data;

    const destLat = 10.7721;
    const destLng = 106.6579;
    const makeReadyDelivery = async () => {
      const ord = (
        await gw('POST', '/api/orders', {
          token: buyer.token,
          clientIp: IP,
          body: {
            restaurantId: pho.id,
            items: [{ menuItemId: menu[0].id, quantity: 1 }],
            deliveryAddress: '268 Lý Thường Kiệt, Q.10',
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
      const list = await waitFor(
        async () => (await gw('GET', '/api/deliveries', { token: shipper, clientIp: IP })).data,
        (arr) => Array.isArray(arr) && arr.some((d) => d.order_id === ord.id && d.order_status === 'ready_for_pickup'),
      );
      const del = list.find((d) => d.order_id === ord.id);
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
      return del;
    };

    const del1 = await makeReadyDelivery();

    // 1. Simulated location is strictly rejected with 403 when DEMO_MODE=false
    const simAttempt = await gw('POST', `/api/deliveries/${del1.id}/location`, {
      token: shipper,
      clientIp: IP,
      body: { lat: destLat, lng: destLng, source: 'simulated' },
    });
    assert.equal(simAttempt.status, 403);

    // 2. Completing delivery while far away (at restaurant ~3.8km away) -> 400 OUTSIDE_GEOFENCE
    const farComplete = await gw('PATCH', `/api/deliveries/${del1.id}/status`, {
      token: shipper,
      clientIp: IP,
      body: { status: 'delivered' },
    });
    assert.equal(farComplete.status, 400);
    assert.equal(farComplete.data.error.code, 'OUTSIDE_GEOFENCE');

    // 3. Move via real 'gps' source within 50m of customer -> delivered succeeds (200)
    const gpsNear = await gw('POST', `/api/deliveries/${del1.id}/location`, {
      token: shipper,
      clientIp: IP,
      body: { lat: destLat + 0.0002, lng: destLng + 0.0002, source: 'gps' },
    });
    assert.equal(gpsNear.status, 200);
    assert.equal(gpsNear.data.withinGeofence, true);

    const okComplete = await gw('PATCH', `/api/deliveries/${del1.id}/status`, {
      token: shipper,
      clientIp: IP,
      body: { status: 'delivered' },
    });
    assert.equal(okComplete.status, 200);

    // 4. Admin bypasses geofence even when shipper is far away
    const del2 = await makeReadyDelivery();
    const adminBypass = await gw('PATCH', `/api/deliveries/${del2.id}/status`, {
      token: admin,
      clientIp: IP,
      body: { status: 'delivered' },
    });
    assert.equal(adminBypass.status, 200);
  });
});
