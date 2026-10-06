const express = require('express');
const bcrypt = require('bcryptjs');
const { z } = require('zod');
const users = require('../repositories/user.repository');
const { requireUser, requireRole, validate } = require('../middleware');
const { notFound, badRequest } = require('../lib/errors');

const router = express.Router();
router.use(requireUser);

const profileSchema = z.object({
  fullName: z.string().min(2).max(255).optional(),
  phone: z.string().regex(/^[0-9+]{9,15}$/).optional(),
  address: z.string().max(500).optional(),
});

const passwordSchema = z.object({
  currentPassword: z.string().min(1),
  newPassword: z.string().min(6).max(100),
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
  res.json(users.toUser(user));
});

router.put('/me', validate(profileSchema), async (req, res) => {
  const user = await users.updateProfile(req.user.id, req.validated);
  if (!user) throw notFound('User not found');
  res.json(users.toUser(user));
});

router.put('/me/password', validate(passwordSchema), async (req, res) => {
  const user = await users.findById(req.user.id);
  if (!user) throw notFound('User not found');
  if (!(await bcrypt.compare(req.validated.currentPassword, user.password_hash))) {
    throw badRequest('Current password is incorrect');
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
