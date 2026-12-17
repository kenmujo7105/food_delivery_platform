const { isValidObjectId } = require('mongoose');
const { Restaurant, MenuItem } = require('../models');
const { notFound, forbidden } = require('../lib/errors');

async function findRestaurant(id) {
  if (!isValidObjectId(id)) throw notFound('Restaurant not found');
  const restaurant = await Restaurant.findById(id);
  if (!restaurant) throw notFound('Restaurant not found');
  return restaurant;
}

async function findMenuItem(id) {
  if (!isValidObjectId(id)) throw notFound('Menu item not found');
  const item = await MenuItem.findById(id);
  if (!item) throw notFound('Menu item not found');
  return item;
}

const isAdmin = (user) => user?.role === 'admin';
const isOwner = (user, restaurant) =>
  user?.role === 'restaurant_owner' && Boolean(user?.id) && restaurant.ownerId === user.id;

function assertCanManage(user, restaurant) {
  if (!isAdmin(user) && !isOwner(user, restaurant)) {
    throw forbidden('You do not manage this restaurant');
  }
}

/** Danh tính "tuỳ chọn": route public nhưng vẫn biết ai đang gọi nếu có token. */
const optionalUser = (req) =>
  req.header('x-user-id') ? { id: req.header('x-user-id'), role: req.header('x-user-role') } : null;

const escapeRegex = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

module.exports = { findRestaurant, findMenuItem, isAdmin, isOwner, assertCanManage, optionalUser, escapeRegex };
