const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
const {
  normalizeRegistrationRoles,
  validateAddingRoles,
  getAvailableRolesToAdd,
  hasOwnerAndShipperConflict,
} = require('../../services/auth-service/src/lib/role-rules');
const { normalizeVnPhone, validateRealVnPhone } = require('../../services/auth-service/src/lib/phone');
const { mapAddressSchema } = require('../../services/auth-service/src/lib/address-schema');
const { signAccessToken, signScopedToken, verifyScopedToken } = require('../../services/auth-service/src/lib/tokens');
const { isOwner, assertCanManage, escapeRegex } = require('../../services/restaurant-service/src/lib/helpers');

describe('Auth Domain Rules, Phone, Address, Tokens & Restaurant RBAC Unit Tests', () => {
  it('enforces multi-role compatibility rules (max 2, owner <-> shipper mutually exclusive, no self-service admin)', () => {
    assert.deepEqual(normalizeRegistrationRoles({}), ['customer']);
    assert.deepEqual(normalizeRegistrationRoles({ roles: ['customer', 'restaurant_owner'] }), [
      'customer',
      'restaurant_owner',
    ]);
    assert.deepEqual(normalizeRegistrationRoles({ roles: ['customer', 'shipper', 'customer'] }), [
      'customer',
      'shipper',
    ]);

    assert.equal(hasOwnerAndShipperConflict(['restaurant_owner', 'shipper']), true);
    assert.throws(() => normalizeRegistrationRoles({ roles: ['restaurant_owner', 'shipper'] }), /Chủ quán và Shipper/);
    assert.throws(
      () => normalizeRegistrationRoles({ roles: ['customer', 'restaurant_owner', 'shipper'] }),
      /Chủ quán và Shipper|tối đa 2/,
    );
    assert.throws(() => normalizeRegistrationRoles({ role: 'admin' }), /admin/);

    assert.deepEqual(getAvailableRolesToAdd(['customer']), ['restaurant_owner', 'shipper']);
    assert.deepEqual(getAvailableRolesToAdd(['restaurant_owner']), ['customer']);
    assert.deepEqual(getAvailableRolesToAdd(['shipper']), ['customer']);
    assert.deepEqual(getAvailableRolesToAdd(['customer', 'shipper']), []);

    assert.throws(() => validateAddingRoles(['customer'], ['customer']), /đã sở hữu/);
    assert.throws(() => validateAddingRoles(['restaurant_owner'], ['shipper']), /không thể đăng ký thêm/);
    assert.throws(() => validateAddingRoles(['customer', 'shipper'], ['restaurant_owner']), /không thể|tối đa/);
  });

  it('normalizes and validates Vietnamese mobile carrier numbers while rejecting fake patterns', () => {
    assert.equal(normalizeVnPhone('+84 909.123-458'), '0909123458');
    assert.equal(normalizeVnPhone('84909123458'), '0909123458');

    const valid = validateRealVnPhone('+84 983 452 719');
    assert.equal(valid.valid, true);
    assert.equal(valid.normalized, '0983452719');
    assert.equal(valid.carrier, 'Viettel');

    // Invalid carrier prefix
    assert.equal(validateRealVnPhone('0123456789').valid, false);
    assert.equal(validateRealVnPhone('0283822999').valid, false);
    // Repeated digits (6+ identical consecutive)
    assert.equal(validateRealVnPhone('0901111112').valid, false);
    assert.equal(validateRealVnPhone('0907777777').valid, false);
    // Sequential subscriber patterns
    assert.equal(validateRealVnPhone('0901234567').valid, false);
    assert.equal(validateRealVnPhone('0987654321').valid, false);
    // Wrong length
    assert.equal(validateRealVnPhone('090912345').valid, false);
  });

  it('validates mapAddressSchema coordinate boundaries and trimming', () => {
    const ok = mapAddressSchema.parse({
      formattedAddress: '  123 Lê Lợi, Quận 1, TP.HCM  ',
      detail: '   ',
      latitude: 10.7731,
      longitude: 106.6983,
    });
    assert.equal(ok.label, 'Nhà riêng');
    assert.equal(ok.formattedAddress, '123 Lê Lợi, Quận 1, TP.HCM');
    assert.equal(ok.detail, null);

    assert.throws(() =>
      mapAddressSchema.parse({ formattedAddress: 'abc', latitude: 10, longitude: 106 }),
    );
    assert.throws(() =>
      mapAddressSchema.parse({ formattedAddress: '123 Lê Lợi', latitude: 91, longitude: 106 }),
    );
    assert.throws(() =>
      mapAddressSchema.parse({ formattedAddress: '123 Lê Lợi', latitude: 10, longitude: -181 }),
    );
  });

  it('signs and verifies scoped tokens strictly by purpose', () => {
    const tok = signScopedToken({ purpose: 'reset_password', sub: 'u-1', email: 'a@food.local' }, 60);
    const decoded = verifyScopedToken(tok, 'reset_password');
    assert.equal(decoded.sub, 'u-1');
    assert.throws(() => verifyScopedToken(tok, 'select_role'));

    const access = signAccessToken(
      { id: 'u-1', email: 'a@food.local', full_name: 'Alice', role: 'customer' },
      { id: 'p-1', role: 'customer', displayName: 'Alice' },
      ['customer'],
    );
    assert.throws(() => verifyScopedToken(access, 'select_role'));
  });

  it('[SEC-03] restaurant-service assertCanManage enforces activeRole === restaurant_owner (or admin)', () => {
    const restaurant = { ownerId: 'dual-account-uuid' };

    // Acting as restaurant_owner -> allowed
    assert.equal(isOwner({ id: 'dual-account-uuid', role: 'restaurant_owner' }, restaurant), true);
    assert.doesNotThrow(() =>
      assertCanManage({ id: 'dual-account-uuid', role: 'restaurant_owner' }, restaurant),
    );

    // Admin -> allowed
    assert.doesNotThrow(() => assertCanManage({ id: 'admin-uuid', role: 'admin' }, restaurant));

    // Dual-role account currently switched to activeRole = customer -> MUST be forbidden!
    assert.equal(isOwner({ id: 'dual-account-uuid', role: 'customer' }, restaurant), false);
    assert.throws(
      () => assertCanManage({ id: 'dual-account-uuid', role: 'customer' }, restaurant),
      /You do not manage this restaurant/,
    );
  });

  it('escapeRegex neutralizes regex metacharacters safely', () => {
    const escaped = escapeRegex('Phở (Đặc Biệt) [100k]+.*?');
    const re = new RegExp(escaped, 'i');
    assert.equal(re.test('phở (đặc biệt) [100k]+.*?'), true);
    assert.equal(re.test('Phở Đặc Biệt'), false);
  });
});
