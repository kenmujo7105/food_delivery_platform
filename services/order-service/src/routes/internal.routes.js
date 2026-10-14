const express = require('express');
const orders = require('../repositories/order.repository');
const { notFound } = require('../lib/errors');

/** API nội bộ cho service khác (vd: Delivery lấy thông tin đơn). Không public qua Gateway. */
const router = express.Router();

router.get('/orders/:id', async (req, res) => {
  const order = await orders.findDetailed(req.params.id);
  if (!order) throw notFound('Order not found');
  res.json(order);
});

module.exports = router;
