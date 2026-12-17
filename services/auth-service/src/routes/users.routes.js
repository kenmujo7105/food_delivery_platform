const express = require('express');
const bcrypt = require('bcryptjs');
const { z } = require('zod');
const users = require('../repositories/user.repository');
const addressRepo = require('../repositories/address.repository');
const roleProfiles = require('../repositories/role-profile.repository');
const { requireUser, requireRole, validate } = require('../middleware');
const { notFound, badRequest, conflict, forbidden } = require('../lib/errors');
const { validateRealVnPhone } = require('../lib/phone');
const { mapAddressSchema } = require('../lib/address-schema');
const { signAccessToken } = require('../lib/tokens');
const { getAvailableRolesToAdd, ROLE_LABELS } = require('../lib/role-rules');

const router = express.Router();
router.use(requireUser);

const selfServiceRoleSchema = z.enum(['customer', 'restaurant_owner', 'shipper']);
const anyRoleSchema = z.enum(['customer', 'restaurant_owner', 'shipper', 'admin']);

const optionalRealPhoneSchema = z
  .string()
  .trim()
  .superRefine((val, ctx) => {
    const check = validateRealVnPhone(val);
    if (!check.valid) {
      ctx.addIssue({ code: z.ZodIssueCode.custom, message: check.message });
    }
  })
  .transform((val) => validateRealVnPhone(val).normalized)
  .optional();

const profileSchema = z.object({
  fullName: z.string().trim().min(2).max(255).optional(),
  phone: optionalRealPhoneSchema,
  address: z.string().trim().max(500).optional(),
});

const addRoleProfileSchema = z.object({
  role: selfServiceRoleSchema,
  displayName: z.string().trim().min(2).max(255).optional(),
  contactPhone: optionalRealPhoneSchema,
  metadata: z.record(z.unknown()).optional(),
  makeDefault: z.boolean().optional(),
  switchImmediately: z.boolean().optional(),
});

const updateRoleProfileSchema = z.object({
  displayName: z.string().trim().min(2).max(255).optional(),
  contactPhone: optionalRealPhoneSchema,
  metadata: z.record(z.unknown()).optional(),
});

const passwordSchema = z.object({
  currentPassword: z.string().optional(),
  newPassword: z.string().min(6, 'Mật khẩu mới tối thiểu 6 ký tự').max(100),
});

const listSchema = z.object({
  role: anyRoleSchema.optional(),
  search: z.string().optional(),
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(20),
});

const statusSchema = z.object({ isActive: z.boolean() });
const roleStatusSchema = z.object({
  status: z.enum(['active', 'pending_verification', 'suspended']),
});

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
function assertUuid(id) {
  if (!UUID_RE.test(String(id || ''))) throw notFound('User not found');
}

async function requireActiveAccount(req, res, next) {
  const account = await users.findById(req.user.id);
  if (!account) throw notFound('User not found');
  if (!account.is_active) throw forbidden('Tài khoản đã bị khoá');
  req.account = account;
  next();
}

router.use('/me', requireActiveAccount);

router.get('/me', async (req, res) => {
  const user = await users.findById(req.user.id);
  if (!user) throw notFound('User not found');
  if (!user.is_active) throw forbidden('Tài khoản đã bị khoá');

  const fullUser = await users.toUserWithContext(user, { activeRole: req.user.role });
  const activeProfile = fullUser.roleProfiles.find((p) => p.role === req.user.role);
  if (activeProfile && activeProfile.status !== 'active') {
    throw forbidden(
      `Hồ sơ vai trò ${ROLE_LABELS[req.user.role] || req.user.role} đã bị tạm khoá`,
      { code: 'ROLE_SUSPENDED', role: req.user.role },
    );
  }
  res.json(fullUser);
});

router.put('/me', validate(profileSchema), async (req, res) => {
  if (req.validated.phone) {
    const existing = await users.findByPhone(req.validated.phone);
    if (existing && existing.id !== req.user.id) {
      throw conflict('Số điện thoại đã được sử dụng bởi tài khoản khác');
    }
  }
  const user = await users.updateProfile(req.user.id, req.validated);
  if (!user) throw notFound('User not found');
  res.json(await users.toUserWithContext(user, { activeRole: req.user.role }));
});

// ───────────── Hồ sơ vai trò (Role Profiles) của tài khoản gốc ─────────────
router.get('/me/roles', async (req, res) => {
  const user = await users.findById(req.user.id);
  if (!user) throw notFound('User not found');
  const profiles = await roleProfiles.listByUserId(req.user.id);
  res.json({
    activeRole: req.user.role,
    defaultRole: user.default_role || user.role,
    roles: profiles.filter((p) => p.status === 'active').map((p) => p.role),
    roleProfiles: profiles,
    availableRolesToAdd: getAvailableRolesToAdd(profiles.map((p) => p.role)),
  });
});

router.post('/me/roles', validate(addRoleProfileSchema), async (req, res) => {
  const { role, displayName, contactPhone, metadata, makeDefault, switchImmediately } = req.validated;
  const account = await users.findById(req.user.id);
  if (!account) throw notFound('User not found');
  if (!account.is_active) throw forbidden('Tài khoản đã bị khoá');

  const { profile, profiles } = await roleProfiles.addRoleProfile(req.user.id, {
    role,
    displayName,
    contactPhone,
    metadata,
    makeDefault,
  });

  const targetActiveRole = switchImmediately ? role : req.user.role;
  const updatedAccount = switchImmediately
    ? (await users.updateLastActiveRole(req.user.id, role)) || account
    : account;
  const fullUser = await users.toUserWithContext(updatedAccount, { activeRole: targetActiveRole });
  const activeProfile =
    profiles.find((p) => p.role === targetActiveRole) || profile;

  res.status(201).json({
    profile,
    roleProfiles: fullUser.roleProfiles,
    availableRolesToAdd: fullUser.availableRolesToAdd,
    user: fullUser,
    ...(switchImmediately ? { accessToken: signAccessToken(updatedAccount, activeProfile, fullUser.roles) } : {}),
  });
});

router.patch('/me/roles/:role', validate(updateRoleProfileSchema), async (req, res) => {
  const parsedRole = anyRoleSchema.safeParse(req.params.role);
  if (!parsedRole.success) throw badRequest('Vai trò không hợp lệ');

  const updated = await roleProfiles.updateRoleProfile(req.user.id, parsedRole.data, req.validated);
  const account = await users.findById(req.user.id);
  const fullUser = await users.toUserWithContext(account, { activeRole: req.user.role });
  res.json({ profile: updated, user: fullUser });
});

router.patch('/me/roles/:role/default', async (req, res) => {
  const parsedRole = anyRoleSchema.safeParse(req.params.role);
  if (!parsedRole.success) throw badRequest('Vai trò không hợp lệ');

  const updated = await roleProfiles.setDefaultRole(req.user.id, parsedRole.data);
  const account = await users.findById(req.user.id);
  const fullUser = await users.toUserWithContext(account, { activeRole: req.user.role });
  res.json({ profile: updated, user: fullUser });
});

// ───────────── Sổ địa chỉ (dùng chung ở cấp Account) ─────────────
router.get('/me/addresses', async (req, res) => {
  const addresses = await addressRepo.listByUserId(req.user.id);
  res.json(addresses);
});

router.post('/me/addresses', validate(mapAddressSchema), async (req, res) => {
  const created = await addressRepo.createAddress(req.user.id, req.validated);
  res.status(201).json(created);
});

router.put('/me/addresses/:addressId', validate(mapAddressSchema), async (req, res) => {
  const updated = await addressRepo.updateAddress(req.user.id, req.params.addressId, req.validated);
  res.json(updated);
});

router.patch('/me/addresses/:addressId/default', async (req, res) => {
  const updated = await addressRepo.setDefaultAddress(req.user.id, req.params.addressId);
  res.json(updated);
});

router.delete('/me/addresses/:addressId', async (req, res) => {
  const remaining = await addressRepo.deleteAddress(req.user.id, req.params.addressId);
  res.json({ addresses: remaining });
});

router.put('/me/password', validate(passwordSchema), async (req, res) => {
  const user = await users.findById(req.user.id);
  if (!user) throw notFound('User not found');

  if (user.password_hash) {
    if (!req.validated.currentPassword) {
      throw badRequest('Vui lòng nhập mật khẩu hiện tại');
    }
    if (!(await bcrypt.compare(req.validated.currentPassword, user.password_hash))) {
      throw badRequest('Mật khẩu hiện tại không chính xác');
    }
  }

  await users.updatePassword(user.id, await bcrypt.hash(req.validated.newPassword, 10));
  res.status(204).end();
});

// ───────────── Admin ─────────────
router.get('/', requireRole('admin'), validate(listSchema, 'query'), async (req, res) => {
  res.json(await users.list(req.validated));
});

router.patch('/:id/status', requireRole('admin'), validate(statusSchema), async (req, res) => {
  assertUuid(req.params.id);
  if (req.params.id === req.user.id && !req.validated.isActive) {
    throw badRequest('Không thể tự khoá tài khoản quản trị của chính mình');
  }
  const user = await users.setActive(req.params.id, req.validated.isActive);
  if (!user) throw notFound('User not found');
  res.json(await users.toUserWithContext(user));
});

router.patch('/:id/roles/:role/status', requireRole('admin'), validate(roleStatusSchema), async (req, res) => {
  assertUuid(req.params.id);
  const parsedRole = anyRoleSchema.safeParse(req.params.role);
  if (!parsedRole.success) throw badRequest('Vai trò không hợp lệ');
  if (req.params.id === req.user.id && parsedRole.data === 'admin' && req.validated.status !== 'active') {
    throw badRequest('Không thể tự khoá vai trò Quản trị viên của chính mình');
  }

  await roleProfiles.setProfileStatus(req.params.id, parsedRole.data, req.validated.status);
  const user = await users.findById(req.params.id);
  if (!user) throw notFound('User not found');
  res.json(await users.toUserWithContext(user));
});

module.exports = router;
