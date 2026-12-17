const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
const env = require('../helpers/env');
const { request, gw, loginDemo, registerFreshUser } = require('../helpers/http');

const IP = '10.200.1.3';

describe('Integration: Restaurant Service, Moderation, RBAC & Internal Validation (TC-REST)', () => {
  it('TC-REST-001..004: public search escapes regex metacharacters, lists cuisines, and hides non-approved restaurants', async () => {
    const regexSearch = await gw('GET', `/api/restaurants?search=${encodeURIComponent('Phở ([.*+?^$)')}`, {
      clientIp: IP,
    });
    assert.equal(regexSearch.status, 200);
    assert.ok(Array.isArray(regexSearch.data.items));

    const cuisines = await gw('GET', '/api/restaurants/cuisines', { clientIp: IP });
    assert.equal(cuisines.status, 200);
    assert.ok(Array.isArray(cuisines.data) && cuisines.data.length > 0);

    const owner = (await loginDemo('owner@food.local', '123456', {}, IP)).data.accessToken;
    const admin = (await loginDemo('admin@food.local', '123456', {}, IP)).data.accessToken;
    const customer = (await loginDemo('customer@food.local', '123456', {}, IP)).data.accessToken;

    // Attempt mass-assignment of status: 'approved' on creation -> still forced to 'pending'
    const uniqueCuisine = `ẨmThựcẨn_${Date.now()}`;
    const created = await gw('POST', '/api/restaurants', {
      token: owner,
      clientIp: IP,
      body: {
        name: 'Quán Kiểm Duyệt Test',
        address: '12 Nguyễn Thị Minh Khai, Quận 1',
        cuisines: [uniqueCuisine],
        status: 'approved',
        rating: 5,
      },
    });
    assert.equal(created.status, 201);
    assert.equal(created.data.status, 'pending');
    const restId = created.data.id;

    // Pending cuisine must not leak into public /cuisines
    const cuisinesWhilePending = await gw('GET', '/api/restaurants/cuisines', { clientIp: IP });
    assert.equal(cuisinesWhilePending.data.includes(uniqueCuisine), false);

    // Non-admin passing ?status=pending still sees only approved
    const custTryPending = await gw('GET', '/api/restaurants?status=pending', { token: customer, clientIp: IP });
    assert.ok(custTryPending.data.items.every((r) => r.status === 'approved'));

    // Cleanup to rejected
    await gw('PATCH', `/api/restaurants/${restId}/status`, {
      token: admin,
      clientIp: IP,
      body: { status: 'rejected' },
    });
  });

  it('TC-REST-009 [SEC-03]: dual-role owner-customer cannot mutate restaurant or menu while activeRole is customer', async () => {
    const dual = await registerFreshUser({ roles: ['customer', 'restaurant_owner'], clientIp: IP });
    const admin = (await loginDemo('admin@food.local', '123456', {}, IP)).data.accessToken;

    const ownerSwitch = await gw('POST', '/api/auth/switch-role', {
      token: dual.token,
      clientIp: IP,
      body: { role: 'restaurant_owner' },
    });
    const ownerToken = ownerSwitch.data.accessToken;

    const rest = await gw('POST', '/api/restaurants', {
      token: ownerToken,
      clientIp: IP,
      body: { name: 'Quán Dual Role', address: '99 Pasteur, Quận 1', cuisines: ['Việt'] },
    });
    assert.equal(rest.status, 201);
    await gw('PATCH', `/api/restaurants/${rest.data.id}/status`, {
      token: admin,
      clientIp: IP,
      body: { status: 'approved' },
    });
    const item = await gw('POST', `/api/restaurants/${rest.data.id}/menu`, {
      token: ownerToken,
      clientIp: IP,
      body: { name: 'Món Dual', price: 45000, category: 'Chính' },
    });
    assert.equal(item.status, 201);

    // Switch back to customer activeRole
    const custSwitch = await gw('POST', '/api/auth/switch-role', {
      token: ownerToken,
      clientIp: IP,
      body: { role: 'customer' },
    });
    const custToken = custSwitch.data.accessToken;

    const mutateRestAsCust = await gw('PATCH', `/api/restaurants/${rest.data.id}/open`, {
      token: custToken,
      clientIp: IP,
      body: { isOpen: false },
    });
    assert.equal(mutateRestAsCust.status, 403, 'Dual-role account in customer role must NOT toggle restaurant open');

    const mutateMenuAsCust = await gw('PUT', `/api/menu-items/${item.data.id}`, {
      token: custToken,
      clientIp: IP,
      body: { price: 1000 },
    });
    assert.equal(mutateMenuAsCust.status, 403, 'Dual-role account in customer role must NOT edit menu item');

    // Cleanup
    await gw('PATCH', `/api/restaurants/${rest.data.id}/status`, {
      token: admin,
      clientIp: IP,
      body: { status: 'rejected' },
    });
  });

  it('TC-REST-012..016 [REL-04 & REL-08]: internal /orders/validate-items enforces closed/sold-out/minOrder, rejects bad ObjectId with 400, and caps duplicate menuItemIds', async () => {
    // Sushi Tokyo has minOrder = 100,000 VND
    const list = await gw('GET', `/api/restaurants?search=${encodeURIComponent('Sushi Tokyo')}`, { clientIp: IP });
    const sushi = list.data.items[0];
    assert.ok(sushi, 'Seeded Sushi Tokyo restaurant expected');
    const menu = (await gw('GET', `/api/restaurants/${sushi.id}/menu`, { clientIp: IP })).data;
    const cheapItem = menu.find((m) => m.price < 100000);

    // Below minOrder -> 400
    if (cheapItem) {
      const belowMin = await request(env.RESTAURANT_URL, 'POST', '/internal/orders/validate-items', {
        clientIp: null,
        body: { restaurantId: sushi.id, items: [{ menuItemId: cheapItem.id, quantity: 1 }] },
      });
      assert.equal(belowMin.status, 400);
      assert.match(belowMin.data.error.message, /Minimum order/i);
    }

    // Malformed menuItemId ObjectId -> MUST return 400 (not 500 Mongoose CastError!)
    const badObjectId = await request(env.RESTAURANT_URL, 'POST', '/internal/orders/validate-items', {
      clientIp: null,
      body: { restaurantId: sushi.id, items: [{ menuItemId: 'not-a-mongo-objectid', quantity: 1 }] },
    });
    assert.equal(badObjectId.status, 400, 'Malformed menuItemId must return 400 instead of 500 CastError');

    // Duplicate menuItemIds exceeding total quantity 50 -> MUST be rejected with 400
    const anyItem = menu[0];
    const dupExceed = await request(env.RESTAURANT_URL, 'POST', '/internal/orders/validate-items', {
      clientIp: null,
      body: {
        restaurantId: sushi.id,
        items: [
          { menuItemId: anyItem.id, quantity: 30 },
          { menuItemId: anyItem.id, quantity: 25 },
        ],
      },
    });
    assert.equal(dupExceed.status, 400, 'Duplicate menuItemIds totaling > 50 must be rejected with 400');

    // Closed restaurant & sold-out item check
    const owner = (await loginDemo('owner@food.local', '123456', {}, IP)).data.accessToken;
    const admin = (await loginDemo('admin@food.local', '123456', {}, IP)).data.accessToken;
    const tempRest = (
      await gw('POST', '/api/restaurants', {
        token: owner,
        clientIp: IP,
        body: { name: 'Quán Test Internal', address: '15 Lê Duẩn, Q.1', cuisines: ['Cơm'] },
      })
    ).data;
    await gw('PATCH', `/api/restaurants/${tempRest.id}/status`, {
      token: admin,
      clientIp: IP,
      body: { status: 'approved' },
    });
    const dish = (
      await gw('POST', `/api/restaurants/${tempRest.id}/menu`, {
        token: owner,
        clientIp: IP,
        body: { name: 'Cơm Sườn', price: 50000, isAvailable: false },
      })
    ).data;

    const soldOutRes = await request(env.RESTAURANT_URL, 'POST', '/internal/orders/validate-items', {
      clientIp: null,
      body: { restaurantId: tempRest.id, items: [{ menuItemId: dish.id, quantity: 1 }] },
    });
    assert.equal(soldOutRes.status, 400);

    await gw('PATCH', `/api/restaurants/${tempRest.id}/open`, {
      token: owner,
      clientIp: IP,
      body: { isOpen: false },
    });
    const closedRes = await request(env.RESTAURANT_URL, 'POST', '/internal/orders/validate-items', {
      clientIp: null,
      body: { restaurantId: tempRest.id, items: [{ menuItemId: dish.id, quantity: 1 }] },
    });
    assert.equal(closedRes.status, 400);
    assert.match(closedRes.data.error.message, /closed/i);

    await gw('PATCH', `/api/restaurants/${tempRest.id}/status`, {
      token: admin,
      clientIp: IP,
      body: { status: 'rejected' },
    });
  });
});
