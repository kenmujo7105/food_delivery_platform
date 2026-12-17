const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('crypto');
const env = require('../helpers/env');
const { request, gw, loginDemo, registerFreshUser, waitFor } = require('../helpers/http');
const { publishDomainEvent } = require('../helpers/infra');

const IP = '10.200.1.7';

describe('Integration: Notification Service, Auth Guard, Multi-Role Isolation & Dedup (TC-NOTIF)', () => {
  it('TC-NOTIF-004 [SEC-05]: direct call to notification-service without x-user-id header is rejected with 401', async () => {
    const directLeak = await request(env.NOTIFICATION_URL, 'GET', '/api/notifications', {
      clientIp: null,
    });
    assert.equal(
      directLeak.status,
      401,
      'Calling notification-service without x-user-id must return 401 instead of leaking all users notifications',
    );
  });

  it('TC-NOTIF-003, 005 & 006 [SEC-05]: isolates notifications by user AND activeRole on multi-role accounts, and deduplicates duplicate eventIds', async () => {
    const dual = await registerFreshUser({ roles: ['customer', 'restaurant_owner'], clientIp: IP });
    const outsiderBuyer = await registerFreshUser({ roles: ['customer'], clientIp: IP });

    const ownerToken = (
      await gw('POST', '/api/auth/switch-role', {
        token: dual.token,
        clientIp: IP,
        body: { role: 'restaurant_owner' },
      })
    ).data.accessToken;

    const fakeOrderId = crypto.randomUUID();
    const dupEventId = crypto.randomUUID();
    const eventPayload = {
      id: dupEventId,
      type: 'order.placed',
      occurredAt: new Date().toISOString(),
      data: {
        orderId: fakeOrderId,
        customerId: outsiderBuyer.user.id,
        restaurantOwnerId: dual.user.id,
        restaurantName: 'Quán Multi-Role Isolation',
      },
    };

    // Publish the SAME eventId twice to test deduplication
    await publishDomainEvent('order.placed', eventPayload);
    await publishDomainEvent('order.placed', eventPayload);

    // Dual user in restaurant_owner role MUST receive it (and only once!)
    const ownerNotifs = await waitFor(
      async () => {
        const list = (await gw('GET', '/api/notifications', { token: ownerToken, clientIp: IP })).data || [];
        return list.filter((n) => n.payload?.orderId === fakeOrderId);
      },
      (matches) => matches.length >= 1,
    );
    assert.equal(ownerNotifs.length, 1, 'Duplicate eventId must be deduplicated in notification-service');

    // Dual user switched to customer activeRole MUST NOT see restaurant_owner-only notifications for another customer's order!
    const custNotifs = (await gw('GET', '/api/notifications', { token: dual.token, clientIp: IP })).data || [];
    assert.equal(
      custNotifs.some((n) => n.payload?.orderId === fakeOrderId),
      false,
      'Multi-role account acting as customer must NOT receive notifications targeted only at its restaurant_owner role',
    );
  });
});
