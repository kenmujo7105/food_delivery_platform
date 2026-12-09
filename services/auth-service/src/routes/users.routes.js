const express = require('express');
const bcrypt = require('bcryptjs');
const { z } = require('zod');
const users = require('../repositories/user.repository');
const addressRepo = require('../repositories/address.repository');
const { requireUser, requireRole, validate } = require('../middleware');
const { notFound, badRequest, conflict } = require('../lib/errors');
const { validateRealVnPhone } = require('../lib/phone');
const { mapAddressSchema } = require('../lib/address-schema');

const router = express.Router();
router.use(requireUser);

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

const passwordSchema = z.object({
  currentPassword: z.string().optional(),
  newPassword: z.string().min(6, 'Mật khẩu mới tối thiểu 6 ký tự').max(100),
});

const listSchema = z.object({
  role: z.enum(['customer', 'restaurant_owner', 'shipper', 'admin']).optional(),
  search: z.string().optional(),
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(20),
});

const statusSchema = z.object({ isActive: z.boolean() });

router.get('/me', async (req, res) => {
  const user = await users.findById(req.user.id);
  if (!user) throw notFound('User not found');
  res.json(await users.toUserWithAddresses(user));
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
  res.json(await users.toUserWithAddresses(user));
});

// ───────────── Sổ địa chỉ (Google Maps) ─────────────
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
  const user = await users.setActive(req.params.id, req.validated.isActive);
  if (!user) throw notFound('User not found');
  res.json(users.toUser(user));
});

module.exports = router;
