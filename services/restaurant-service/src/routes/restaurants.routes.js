const express = require('express');
const { z } = require('zod');
const { Restaurant, MenuItem } = require('../models');
const { requireUser, requireRole, validate } = require('../middleware');
const { notFound } = require('../lib/errors');
const { findRestaurant, assertCanManage, isAdmin, isOwner, optionalUser, escapeRegex } = require('../lib/helpers');

const router = express.Router();

const listSchema = z.object({
  search: z.string().trim().optional(),
  cuisine: z.string().trim().optional(),
  status: z.enum(['pending', 'approved', 'rejected', 'suspended']).optional(),
  sort: z.enum(['rating', 'newest', 'deliveryFee']).default('rating'),
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(50).default(12),
});

const restaurantSchema = z.object({
  name: z.string().min(2).max(200),
  description: z.string().max(2000).optional(),
  address: z.string().min(5).max(500),
  latitude: z.number().finite().min(-90).max(90).optional().nullable(),
  longitude: z.number().finite().min(-180).max(180).optional().nullable(),
  placeId: z.string().max(255).optional().nullable(),
  phone: z.string().regex(/^[0-9+]{9,15}$/).optional(),
  imageUrl: z.string().max(1000).optional(),
  cuisines: z.array(z.string().min(1).max(50)).max(10).optional(),
  deliveryFee: z.number().int().min(0).optional(),
  minOrder: z.number().int().min(0).optional(),
  estimatedDeliveryMinutes: z.number().int().min(5).max(180).optional(),
});

const menuItemSchema = z.object({
  name: z.string().min(1).max(200),
  description: z.string().max(1000).optional(),
  price: z.number().int().min(0),
  imageUrl: z.string().max(1000).optional(),
  category: z.string().max(100).optional(),
  isAvailable: z.boolean().optional(),
});

const SORTS = { rating: { rating: -1 }, newest: { createdAt: -1 }, deliveryFee: { deliveryFee: 1 } };

// ───────────── Public ─────────────
router.get('/', validate(listSchema, 'query'), async (req, res) => {
  const { search, cuisine, status, sort, page, limit } = req.validated;
  const user = optionalUser(req);

  // Khách chỉ thấy nhà hàng đã duyệt; admin được lọc theo trạng thái bất kỳ
  const filter = { status: isAdmin(user) && status ? status : 'approved' };
  if (search) {
    const rx = new RegExp(escapeRegex(search), 'i');
    filter.$or = [{ name: rx }, { cuisines: rx }, { address: rx }];
  }
  if (cuisine) filter.cuisines = cuisine;

  const [items, total] = await Promise.all([
    Restaurant.find(filter).sort(SORTS[sort]).skip((page - 1) * limit).limit(limit),
    Restaurant.countDocuments(filter),
  ]);
  res.json({ items, total, page, limit });
});

router.get('/cuisines', async (req, res) => {
  const cuisines = await Restaurant.distinct('cuisines', { status: 'approved' });
  res.json(cuisines.sort());
});

// Đặt trước '/:id' để không bị hiểu nhầm là id
router.get('/mine', requireUser, requireRole('restaurant_owner'), async (req, res) => {
  res.json(await Restaurant.find({ ownerId: req.user.id }).sort({ createdAt: -1 }));
});

router.get('/:id', async (req, res) => {
  const restaurant = await findRestaurant(req.params.id);
  const user = optionalUser(req);
  if (restaurant.status !== 'approved' && !isAdmin(user) && !isOwner(user, restaurant)) {
    throw notFound('Restaurant not found');
  }
  res.json(restaurant);
});

router.get('/:id/menu', async (req, res) => {
  const restaurant = await findRestaurant(req.params.id);
  const user = optionalUser(req);
  if (restaurant.status !== 'approved' && !isAdmin(user) && !isOwner(user, restaurant)) {
    throw notFound('Restaurant not found');
  }
  const items = await MenuItem.find({ restaurantId: restaurant._id }).sort({ category: 1, name: 1 });
  res.json(items);
});

// ───────────── Chủ nhà hàng ─────────────
router.post('/', requireUser, requireRole('restaurant_owner'), validate(restaurantSchema), async (req, res) => {
  // Nhà hàng mới cần admin duyệt trước khi hiển thị
  const restaurant = await Restaurant.create({ ...req.validated, ownerId: req.user.id, status: 'pending' });
  res.status(201).json(restaurant);
});

router.put('/:id', requireUser, validate(restaurantSchema.partial()), async (req, res) => {
  const restaurant = await findRestaurant(req.params.id);
  assertCanManage(req.user, restaurant);
  restaurant.set(req.validated);
  await restaurant.save();
  res.json(restaurant);
});

router.patch('/:id/open', requireUser, validate(z.object({ isOpen: z.boolean() })), async (req, res) => {
  const restaurant = await findRestaurant(req.params.id);
  assertCanManage(req.user, restaurant);
  restaurant.isOpen = req.validated.isOpen;
  await restaurant.save();
  res.json(restaurant);
});

router.post('/:id/menu', requireUser, validate(menuItemSchema), async (req, res) => {
  const restaurant = await findRestaurant(req.params.id);
  assertCanManage(req.user, restaurant);
  const item = await MenuItem.create({ ...req.validated, restaurantId: restaurant._id });
  res.status(201).json(item);
});

// ───────────── Admin ─────────────
router.patch(
  '/:id/status',
  requireUser,
  requireRole('admin'),
  validate(z.object({ status: z.enum(['pending', 'approved', 'rejected', 'suspended']) })),
  async (req, res) => {
    const restaurant = await findRestaurant(req.params.id);
    restaurant.status = req.validated.status;
    await restaurant.save();
    res.json(restaurant);
  },
);

module.exports = router;
module.exports.menuItemSchema = menuItemSchema;
