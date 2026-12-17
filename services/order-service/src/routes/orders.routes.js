const express = require('express');
const { z } = require('zod');
const orderService = require('../services/order.service');
const { requireUser, requireRole, validate } = require('../middleware');

const router = express.Router();
router.use(requireUser);

const createSchema = z.object({
  restaurantId: z.string().min(1),
  items: z
    .array(z.object({ menuItemId: z.string().min(1), quantity: z.number().int().min(1).max(50) }))
    .min(1)
    .max(50),
  deliveryAddress: z.string().min(5).max(500),
  deliveryLat: z.number().finite().min(-90).max(90).optional().nullable(),
  deliveryLng: z.number().finite().min(-180).max(180).optional().nullable(),
  deliveryPlaceId: z.string().max(255).optional().nullable(),
  phone: z.string().regex(/^[0-9+]{9,15}$/),
  note: z.string().max(500).optional(),
  paymentMethod: z.enum(['cod', 'wallet']),
});

const listSchema = z.object({
  status: z.string().optional(), // có thể truyền nhiều, phân tách bằng dấu phẩy
  restaurantId: z.string().optional(),
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(20),
});

const statusSchema = z.object({
  status: z.enum(['confirmed', 'preparing', 'ready_for_pickup', 'cancelled', 'delivering', 'delivered']),
  note: z.string().max(500).optional(),
});

// Khách hàng đặt đơn
router.post('/', requireRole('customer'), validate(createSchema), async (req, res) => {
  const order = await orderService.createOrder(req.user, req.validated, req.header('x-request-id'));
  res.status(201).json(order);
});

// Đơn của tôi (khách hàng)
router.get('/me', requireRole('customer'), validate(listSchema, 'query'), async (req, res) => {
  res.json(await orderService.list({ ...req.validated, customerId: req.user.id }));
});

// Đơn của các nhà hàng tôi quản lý (chủ quán)
router.get('/restaurant', requireRole('restaurant_owner'), validate(listSchema, 'query'), async (req, res) => {
  res.json(await orderService.list({ ...req.validated, ownerId: req.user.id }));
});

// Tất cả đơn (admin)
router.get('/', requireRole('admin'), validate(listSchema, 'query'), async (req, res) => {
  res.json(await orderService.list(req.validated));
});

router.get('/:id', async (req, res) => {
  res.json(await orderService.getOrder(req.user, req.params.id));
});

// Khách huỷ đơn
router.post('/:id/cancel', requireRole('customer', 'admin'), validate(z.object({ reason: z.string().max(500).optional() }).default({})), async (req, res) => {
  res.json(await orderService.changeStatus(req.user, req.params.id, 'cancelled', req.validated.reason));
});

// Chủ quán xác nhận / chế biến / sẵn sàng / từ chối
router.patch('/:id/status', requireRole('restaurant_owner', 'admin'), validate(statusSchema), async (req, res) => {
  res.json(await orderService.changeStatus(req.user, req.params.id, req.validated.status, req.validated.note));
});

module.exports = router;
