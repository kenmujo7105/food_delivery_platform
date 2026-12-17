const { describe, it, after } = require('node:test');
const assert = require('node:assert/strict');
const { STATUSES, TRANSITIONS, canTransition } = require('../../services/order-service/src/services/order.service');
const db = require('../../services/order-service/src/db');
const { circuitBreakers } = require('../../services/order-service/src/clients/restaurant.client');

after(async () => {
  Object.values(circuitBreakers || {}).forEach((b) => b.shutdown && b.shutdown());
  await db.pool.end().catch(() => {});
});

describe('Order State Machine Unit Tests', () => {
  it('defines all 8 expected lifecycle statuses and terminal states', () => {
    assert.deepEqual(STATUSES, [
      'pending_payment',
      'placed',
      'confirmed',
      'preparing',
      'ready_for_pickup',
      'delivering',
      'delivered',
      'cancelled',
    ]);
    assert.deepEqual(TRANSITIONS.delivered, {});
    assert.deepEqual(TRANSITIONS.cancelled, {});
  });

  it('allows exact happy-path transitions by their designated actors', () => {
    assert.equal(canTransition('pending_payment', 'placed', 'system'), true);
    assert.equal(canTransition('placed', 'confirmed', 'restaurant_owner'), true);
    assert.equal(canTransition('confirmed', 'preparing', 'restaurant_owner'), true);
    assert.equal(canTransition('preparing', 'ready_for_pickup', 'restaurant_owner'), true);
    assert.equal(canTransition('ready_for_pickup', 'delivering', 'system'), true);
    assert.equal(canTransition('delivering', 'delivered', 'system'), true);
  });

  it('blocks skipping steps, backward moves, and unauthorized role transitions', () => {
    // Skipping steps
    assert.equal(canTransition('placed', 'ready_for_pickup', 'restaurant_owner'), false);
    assert.equal(canTransition('confirmed', 'ready_for_pickup', 'restaurant_owner'), false);
    assert.equal(canTransition('pending_payment', 'confirmed', 'restaurant_owner'), false);

    // Admin cannot impersonate kitchen steps
    assert.equal(canTransition('placed', 'confirmed', 'admin'), false);
    assert.equal(canTransition('confirmed', 'preparing', 'admin'), false);
    assert.equal(canTransition('preparing', 'ready_for_pickup', 'admin'), false);

    // Customer cannot cancel once confirmed or later
    assert.equal(canTransition('pending_payment', 'cancelled', 'customer'), true);
    assert.equal(canTransition('placed', 'cancelled', 'customer'), true);
    assert.equal(canTransition('confirmed', 'cancelled', 'customer'), false);
    assert.equal(canTransition('preparing', 'cancelled', 'customer'), false);
    assert.equal(canTransition('ready_for_pickup', 'cancelled', 'customer'), false);

    // Preparing cannot be cancelled by anyone
    for (const actor of ['customer', 'restaurant_owner', 'admin', 'system']) {
      assert.equal(canTransition('preparing', 'cancelled', actor), false);
    }

    // Terminal states are immutable
    for (const target of STATUSES) {
      for (const actor of ['customer', 'restaurant_owner', 'admin', 'system']) {
        assert.equal(canTransition('delivered', target, actor), false);
        assert.equal(canTransition('cancelled', target, actor), false);
      }
    }
  });
});
