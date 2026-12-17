const express = require('express');
const orders = require('../repositories/order.repository');
const { notFound } = require('../lib/errors');

/** API nội bộ cho service khác (vd: Delivery lấy thông tin đơn). Không public qua Gateway. */
const router = express.Router();
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

router.get('/orders/:id', async (req, res) => {
  if (!UUID_RE.test(String(req.params.id || ''))) throw notFound('Order not found');
  const order = await orders.findDetailed(req.params.id);
  if (!order) throw notFound('Order not found');
  res.json(order);
});

module.exports = router;
