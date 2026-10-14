const express = require('express');
const { z } = require('zod');
const db = require('../db');
const { requireUser, requireRole, validate } = require('../middleware');
const { notFound } = require('../lib/errors');

const router = express.Router();
router.use(requireUser);

const toPayment = (r) => ({
  id: r.id,
  orderId: r.order_id,
  customerId: r.customer_id,
  amount: r.amount,
  method: r.method,
  status: r.status,
  failureReason: r.failure_reason,
  createdAt: r.created_at,
  updatedAt: r.updated_at,
});

const listSchema = z.object({
  status: z.enum(['pending', 'succeeded', 'failed', 'refunded', 'cancelled']).optional(),
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(20),
});

async function list({ customerId, status, page, limit }) {
  const conditions = [];
  const params = [];
  if (customerId) conditions.push(`customer_id = $${params.push(customerId)}`);
  if (status) conditions.push(`status = $${params.push(status)}`);
  const where = conditions.length ? `WHERE ${conditions.join(' AND ')}` : '';
  const { rows: count } = await db.query(`SELECT COUNT(*)::int AS total FROM payments ${where}`, params);
  const { rows } = await db.query(
    `SELECT * FROM payments ${where} ORDER BY created_at DESC LIMIT $${params.length + 1} OFFSET $${params.length + 2}`,
    [...params, limit, (page - 1) * limit],
  );
  return { items: rows.map(toPayment), total: count[0].total, page, limit };
}

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

router.get('/me', requireRole('customer'), validate(listSchema, 'query'), async (req, res) => {
  res.json(await list({ ...req.validated, customerId: req.user.id }));
});

router.get('/', requireRole('admin'), validate(listSchema, 'query'), async (req, res) => {
  res.json(await list(req.validated));
});

router.get('/order/:orderId', async (req, res) => {
  if (!UUID_RE.test(req.params.orderId)) throw notFound('Payment not found');
  const { rows } = await db.query('SELECT * FROM payments WHERE order_id = $1', [req.params.orderId]);
  const p = rows[0];
  if (!p || (req.user.role !== 'admin' && p.customer_id !== req.user.id)) throw notFound('Payment not found');
  res.json(toPayment(p));
});

module.exports = router;
