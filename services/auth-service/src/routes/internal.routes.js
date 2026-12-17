const express = require('express');
const users = require('../repositories/user.repository');
const { notFound } = require('../lib/errors');

/**
 * API nội bộ: chỉ dành cho service-to-service (vd: Notification lấy email người dùng).
 * API Gateway KHÔNG định tuyến /internal ra bên ngoài.
 */
const router = express.Router();
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

router.get('/users/:id', async (req, res) => {
  if (!UUID_RE.test(String(req.params.id || ''))) throw notFound('User not found');
  const user = await users.findById(req.params.id);
  if (!user) throw notFound('User not found');
  res.json(await users.toUserWithContext(user, { includeAddresses: false }));
});

module.exports = router;
