const db = require('../db');

const toOrder = (row, items, history) =>
  row && {
    id: row.id,
    customerId: row.customer_id,
    restaurant: {
      id: row.restaurant_id,
      name: row.restaurant_name,
      ownerId: row.restaurant_owner_id,
      address: row.restaurant_address || null,
      latitude: row.restaurant_lat != null ? Number(row.restaurant_lat) : null,
      longitude: row.restaurant_lng != null ? Number(row.restaurant_lng) : null,
    },
    shipperId: row.shipper_id,
    status: row.status,
    payment: { method: row.payment_method, status: row.payment_status, id: row.payment_id },
    subtotal: row.subtotal,
    deliveryFee: row.delivery_fee,
    total: row.total,
    deliveryAddress: row.delivery_address,
    deliveryLat: row.delivery_lat != null ? Number(row.delivery_lat) : null,
    deliveryLng: row.delivery_lng != null ? Number(row.delivery_lng) : null,
    deliveryPlaceId: row.delivery_place_id || null,
    phone: row.phone,
    note: row.note,
    cancelReason: row.cancel_reason,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
    ...(items && {
      items: items.map((i) => ({
        menuItemId: i.menu_item_id,
        name: i.name,
        price: i.price,
        quantity: i.quantity,
        subtotal: i.subtotal,
      })),
    }),
    ...(history && {
      history: history.map((h) => ({ status: h.status, actor: h.actor, note: h.note, at: h.created_at })),
    }),
  };

/** conn: db hoặc client trong transaction; lock = SELECT ... FOR UPDATE */
async function findRow(conn, id, { lock = false } = {}) {
  const { rows } = await conn.query(`SELECT * FROM orders WHERE id = $1 ${lock ? 'FOR UPDATE' : ''}`, [id]);
  return rows[0];
}

async function getItems(conn, orderIds) {
  const { rows } = await conn.query('SELECT * FROM order_items WHERE order_id = ANY($1) ORDER BY id', [orderIds]);
  return rows;
}

async function getHistory(conn, orderId) {
  const { rows } = await conn.query('SELECT * FROM order_status_history WHERE order_id = $1 ORDER BY id', [orderId]);
  return rows;
}

async function findDetailed(id) {
  const row = await findRow(db, id);
  if (!row) return null;
  const [items, history] = await Promise.all([getItems(db, [id]), getHistory(db, id)]);
  return toOrder(row, items, history);
}

async function insertOrder(client, o) {
  const { rows } = await client.query(
    `INSERT INTO orders (
       customer_id, restaurant_id, restaurant_name, restaurant_owner_id, status,
       payment_method, subtotal, delivery_fee, total,
       delivery_address, delivery_lat, delivery_lng, delivery_place_id,
       restaurant_address, restaurant_lat, restaurant_lng,
       phone, note
     )
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, $16, $17, $18) RETURNING *`,
    [
      o.customerId,
      o.restaurantId,
      o.restaurantName,
      o.restaurantOwnerId,
      o.status,
      o.paymentMethod,
      o.subtotal,
      o.deliveryFee,
      o.total,
      o.deliveryAddress,
      o.deliveryLat ?? null,
      o.deliveryLng ?? null,
      o.deliveryPlaceId || null,
      o.restaurantAddress || null,
      o.restaurantLat ?? null,
      o.restaurantLng ?? null,
      o.phone,
      o.note || null,
    ],
  );
  const order = rows[0];
  for (const item of o.items) {
    await client.query(
      `INSERT INTO order_items (order_id, menu_item_id, name, price, quantity, subtotal)
       VALUES ($1, $2, $3, $4, $5, $6)`,
      [order.id, item.menuItemId, item.name, item.price, item.quantity, item.subtotal],
    );
  }
  return order;
}

async function addHistory(client, orderId, status, actor, note) {
  await client.query(
    'INSERT INTO order_status_history (order_id, status, actor, note) VALUES ($1, $2, $3, $4)',
    [orderId, status, actor, note || null],
  );
}

/** Cập nhật các cột được phép (whitelist) */
const UPDATABLE = { status: 'status', paymentStatus: 'payment_status', paymentId: 'payment_id', cancelReason: 'cancel_reason', shipperId: 'shipper_id' };

async function update(client, id, patch) {
  const sets = [];
  const params = [id];
  for (const [key, column] of Object.entries(UPDATABLE)) {
    if (patch[key] !== undefined) {
      params.push(patch[key]);
      sets.push(`${column} = $${params.length}`);
    }
  }
  const { rows } = await client.query(
    `UPDATE orders SET ${[...sets, 'updated_at = NOW()'].join(', ')} WHERE id = $1 RETURNING *`,
    params,
  );
  return rows[0];
}

async function list({ customerId, ownerId, restaurantId, status, page, limit }) {
  const conditions = [];
  const params = [];
  const add = (sql, value) => {
    params.push(value);
    conditions.push(sql.replace('?', `$${params.length}`));
  };
  if (customerId) add('customer_id = ?', customerId);
  if (ownerId) add('restaurant_owner_id = ?', ownerId);
  if (restaurantId) add('restaurant_id = ?', restaurantId);
  if (status) add('status = ANY(?)', status.split(','));

  const where = conditions.length ? `WHERE ${conditions.join(' AND ')}` : '';
  const { rows: count } = await db.query(`SELECT COUNT(*)::int AS total FROM orders ${where}`, params);
  const { rows } = await db.query(
    `SELECT * FROM orders ${where} ORDER BY created_at DESC LIMIT $${params.length + 1} OFFSET $${params.length + 2}`,
    [...params, limit, (page - 1) * limit],
  );

  const items = rows.length ? await getItems(db, rows.map((r) => r.id)) : [];
  const byOrder = groupBy(items);
  return {
    items: rows.map((r) => toOrder(r, byOrder.get(r.id) || [])),
    total: count[0].total,
    page,
    limit,
  };
}

function groupBy(items) {
  const map = new Map();
  for (const i of items) map.set(i.order_id, [...(map.get(i.order_id) || []), i]);
  return map;
}

module.exports = { toOrder, findRow, findDetailed, insertOrder, addHistory, update, list };
