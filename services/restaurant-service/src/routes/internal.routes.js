const express = require('express');
const { isValidObjectId } = require('mongoose');
const { z } = require('zod');
const { MenuItem } = require('../models');
const { validate } = require('../middleware');
const { badRequest } = require('../lib/errors');
const { findRestaurant } = require('../lib/helpers');

/**
 * API nội bộ cho giao tiếp service-to-service (đồng bộ, REST).
 * API Gateway KHÔNG định tuyến /internal ra bên ngoài.
 */
const router = express.Router();

router.get('/restaurants/:id', async (req, res) => {
  res.json(await findRestaurant(req.params.id));
});

const validateItemsSchema = z.object({
  restaurantId: z.string(),
  items: z
    .array(z.object({ menuItemId: z.string(), quantity: z.number().int().min(1).max(50) }))
    .min(1),
});

/**
 * Order Service gọi trước khi tạo đơn: kiểm tra nhà hàng đang mở,
 * món tồn tại/còn bán và trả về GIÁ CHUẨN từ server (không tin giá từ client).
 */
router.post('/orders/validate-items', validate(validateItemsSchema), async (req, res) => {
  const { restaurantId, items } = req.validated;
  const restaurant = await findRestaurant(restaurantId);
  if (restaurant.status !== 'approved') throw badRequest('Restaurant is not available');
  if (!restaurant.isOpen) throw badRequest('Restaurant is currently closed');

  const mergedMap = new Map();
  for (const { menuItemId, quantity } of items) {
    mergedMap.set(menuItemId, (mergedMap.get(menuItemId) || 0) + quantity);
  }
  const normalizedItems = [...mergedMap.entries()].map(([menuItemId, quantity]) => ({ menuItemId, quantity }));
  const qtyErrors = normalizedItems
    .filter((i) => i.quantity > 50)
    .map((i) => ({ menuItemId: i.menuItemId, message: 'Maximum quantity per item is 50' }));
  if (qtyErrors.length) throw badRequest('Some items are invalid', qtyErrors);

  const validIds = normalizedItems.map((i) => i.menuItemId).filter((id) => isValidObjectId(id));
  const menuItems = validIds.length
    ? await MenuItem.find({ _id: { $in: validIds }, restaurantId: restaurant._id })
    : [];
  const byId = new Map(menuItems.map((m) => [m._id.toString(), m]));

  const errors = [];
  const lines = normalizedItems.map(({ menuItemId, quantity }) => {
    const m = byId.get(menuItemId);
    if (!m) errors.push({ menuItemId, message: 'Item not found in this restaurant' });
    else if (!m.isAvailable) errors.push({ menuItemId, message: `${m.name} is sold out` });
    return m && { menuItemId, name: m.name, price: m.price, quantity, subtotal: m.price * quantity };
  });
  if (errors.length) throw badRequest('Some items are invalid', errors);

  const subtotal = lines.reduce((sum, l) => sum + l.subtotal, 0);
  if (subtotal < restaurant.minOrder) {
    throw badRequest(`Minimum order is ${restaurant.minOrder}`);
  }

  res.json({
    restaurant: {
      id: restaurant.id,
      name: restaurant.name,
      address: restaurant.address,
      latitude: restaurant.latitude ?? null,
      longitude: restaurant.longitude ?? null,
      ownerId: restaurant.ownerId,
      deliveryFee: restaurant.deliveryFee,
    },
    items: lines,
    subtotal,
  });
});

module.exports = router;
