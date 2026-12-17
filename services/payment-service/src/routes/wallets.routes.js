const express = require('express');
const { z } = require('zod');
const wallet = require('../services/wallet.service');
const { requireUser, requireRole, validate } = require('../middleware');

const router = express.Router();
router.use(requireUser, requireRole('customer'));

router.get('/me', async (req, res) => {
  res.json(await wallet.getWallet(req.user.id));
});

// Nạp tiền giả lập (thực tế sẽ đi qua cổng thanh toán như VNPay/MoMo)
router.post(
  '/me/top-up',
  validate(z.object({ amount: z.number().int().min(10000).max(10000000) })),
  async (req, res) => {
    res.json(await wallet.topUp(req.user.id, req.validated.amount, req.header('idempotency-key')));
  },
);

module.exports = router;
