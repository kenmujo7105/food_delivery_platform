const express = require('express');
const { z } = require('zod');
const { requireUser, validate } = require('../middleware');
const { findRestaurant, findMenuItem, assertCanManage } = require('../lib/helpers');
const { menuItemSchema } = require('./restaurants.routes');

const router = express.Router();
router.use(requireUser);

async function loadManagedItem(req) {
  const item = await findMenuItem(req.params.id);
  const restaurant = await findRestaurant(item.restaurantId.toString());
  assertCanManage(req.user, restaurant);
  return item;
}

router.put('/:id', validate(menuItemSchema.partial()), async (req, res) => {
  const item = await loadManagedItem(req);
  item.set(req.validated);
  await item.save();
  res.json(item);
});

router.patch('/:id/availability', validate(z.object({ isAvailable: z.boolean() })), async (req, res) => {
  const item = await loadManagedItem(req);
  item.isAvailable = req.validated.isAvailable;
  await item.save();
  res.json(item);
});

router.delete('/:id', async (req, res) => {
  const item = await loadManagedItem(req);
  await item.deleteOne();
  res.status(204).end();
});

module.exports = router;
