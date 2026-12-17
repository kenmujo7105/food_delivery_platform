const express = require('express');
const crypto = require('crypto');
const { pool } = require('./db');
const config = require('./config');
const { isValidCoord, haversineMeters, ensureDeliveryRoute, formatDistanceLabel } = require('./routing');

const router = express.Router();
const ALLOW_SELF_DELIVERY = config.allowSelfDelivery;

const EVENT_MAP = {
  picking_up: 'delivery.assigned',
  delivering: 'delivery.picked_up',
  delivered: 'delivery.completed',
  failed: 'delivery.failed',
};

const ALLOWED_TRANSITIONS = {
  pending: ['picking_up', 'failed'],
  picking_up: ['delivering', 'failed'],
  delivering: ['delivered', 'failed'],
  delivered: [],
  failed: [],
};

function requireShipperOrAdmin(req, res, next) {
  const role = req.headers['x-user-role'];
  if (!['shipper', 'admin'].includes(role)) {
    return res.status(403).json({ error: { message: 'Shipper or admin role required' } });
  }
  next();
}

router.use(requireShipperOrAdmin);

/**
 * @swagger
 * /api/deliveries:
 *   get:
 *     summary: Get all deliveries (for admin/shippers)
 *     tags: [Deliveries]
 *     responses:
 *       200:
 *         description: List of deliveries
 */
router.get('/', async (req, res) => {
  try {
    const role = req.headers['x-user-role'];
    const userId = req.headers['x-user-id'];
    const query =
      role === 'shipper'
        ? {
            text: `SELECT * FROM deliveries
                   WHERE (shipper_id IS NULL OR shipper_id = $1)
                     AND ($2::boolean OR customer_id IS NULL OR customer_id <> $1)
                   ORDER BY created_at DESC`,
            values: [userId, ALLOW_SELF_DELIVERY],
          }
        : { text: 'SELECT * FROM deliveries ORDER BY created_at DESC', values: [] };
    const { rows } = await pool.query(query);
    res.json(rows);
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Server error' });
  }
});

/**
 * @swagger
 * /api/deliveries/{id}/status:
 *   patch:
 *     summary: Update delivery status
 *     tags: [Deliveries]
 *     parameters:
 *       - in: path
 *         name: id
 *         required: true
 *         schema:
 *           type: integer
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             properties:
 *               status:
 *                 type: string
 *                 enum: [picking_up, delivering, delivered, failed]
 *     responses:
 *       200:
 *         description: Status updated
 */
router.patch('/:id/status', async (req, res) => {
  const deliveryId = parseInt(req.params.id, 10);
  const { status } = req.body || {};
  const actorId = req.headers['x-user-id'] || null;
  const actorRole = req.headers['x-user-role'];

  if (!Number.isInteger(deliveryId) || deliveryId <= 0) {
    return res.status(400).json({ error: { message: 'Mã phiếu giao hàng không hợp lệ' } });
  }

  if (!EVENT_MAP[status]) {
    return res.status(400).json({ error: { message: 'Trạng thái giao hàng không hợp lệ' } });
  }

  const client = await pool.connect();
  try {
    await client.query('BEGIN');

    const existing = await client.query('SELECT * FROM deliveries WHERE id = $1 FOR UPDATE', [deliveryId]);
    if (existing.rows.length === 0) {
      await client.query('ROLLBACK');
      return res.status(404).json({ error: { message: 'Delivery not found' } });
    }

    const current = existing.rows[0];
    if (actorRole === 'shipper' && current.shipper_id && current.shipper_id !== actorId) {
      await client.query('ROLLBACK');
      return res.status(403).json({ error: { message: 'Đơn giao hàng đã thuộc về shipper khác' } });
    }
    if (actorRole === 'shipper' && !ALLOW_SELF_DELIVERY && current.customer_id && current.customer_id === actorId) {
      await client.query('ROLLBACK');
      return res.status(403).json({ error: { message: 'Bạn không thể tự nhận giao đơn hàng do chính mình đặt' } });
    }

    const allowedNext = ALLOWED_TRANSITIONS[current.status] || [];
    if (!allowedNext.includes(status)) {
      await client.query('ROLLBACK');
      return res.status(409).json({
        error: {
          message: `Không thể chuyển trạng thái giao hàng từ '${current.status}' sang '${status}'`,
          code: 'INVALID_DELIVERY_TRANSITION',
          currentStatus: current.status,
          requestedStatus: status,
        },
      });
    }

    if (status === 'delivering' && current.order_status && current.order_status !== 'ready_for_pickup') {
      await client.query('ROLLBACK');
      return res.status(409).json({
        error: {
          message: 'Nhà hàng chưa báo sẵn sàng lấy món (ready_for_pickup). Vui lòng chờ quán hoàn tất chế biến.',
          code: 'ORDER_NOT_READY_FOR_PICKUP',
          orderStatus: current.order_status,
        },
      });
    }

    // Kiểm tra geofence khi Shipper bấm "Giao thành công" (nếu ENFORCE_GEOFENCE=true)
    if (
      status === 'delivered' &&
      actorRole === 'shipper' &&
      config.enforceGeofence &&
      current.customer_lat != null &&
      current.customer_lng != null
    ) {
      const custLat = Number(current.customer_lat);
      const custLng = Number(current.customer_lng);
      const shipLat = current.shipper_lat != null ? Number(current.shipper_lat) : null;
      const shipLng = current.shipper_lng != null ? Number(current.shipper_lng) : null;

      if (!isValidCoord(shipLat, shipLng)) {
        await client.query('ROLLBACK');
        return res.status(400).json({
          error: {
            message: 'Chưa có tín hiệu vị trí shipper. Hãy bật GPS hoặc chạy Giả lập di chuyển tới nhà khách trước.',
            code: 'LOCATION_REQUIRED',
          },
        });
      }

      const distMeters = haversineMeters(shipLat, shipLng, custLat, custLng);
      if (distMeters > config.geofenceMeters) {
        await client.query('ROLLBACK');
        return res.status(400).json({
          error: {
            message: `Bạn còn cách vị trí giao hàng ${formatDistanceLabel(distMeters)} (yêu cầu trong phạm vi ${config.geofenceMeters}m). Hãy di chuyển tới nơi trước khi xác nhận đã giao.`,
            code: 'OUTSIDE_GEOFENCE',
            distanceMeters: Math.round(distMeters),
            geofenceMeters: config.geofenceMeters,
          },
        });
      }
    }

    const assignedShipperId = current.shipper_id || (actorRole === 'shipper' ? actorId : null);

    let rows;
    if (status === 'delivering' && current.restaurant_lat != null && current.restaurant_lng != null) {
      // Khởi tạo vị trí shipper tại quán nếu chưa có GPS trước đó
      ({ rows } = await client.query(
        `UPDATE deliveries
         SET status = $1,
             shipper_id = $2,
             shipper_lat = COALESCE(shipper_lat, restaurant_lat),
             shipper_lng = COALESCE(shipper_lng, restaurant_lng),
             location_source = COALESCE(location_source, 'gps'),
             location_updated_at = COALESCE(location_updated_at, CURRENT_TIMESTAMP),
             updated_at = CURRENT_TIMESTAMP
         WHERE id = $3
         RETURNING *`,
        [status, assignedShipperId, deliveryId]
      ));
    } else {
      ({ rows } = await client.query(
        'UPDATE deliveries SET status = $1, shipper_id = $2, updated_at = CURRENT_TIMESTAMP WHERE id = $3 RETURNING *',
        [status, assignedShipperId, deliveryId]
      ));
    }

    const delivery = rows[0];

    // Emit event matching Order Service Saga handlers (delivery.assigned / delivery.picked_up / delivery.completed / delivery.failed)
    const eventId = crypto.randomUUID();
    const eventType = EVENT_MAP[status];
    const reason = typeof req.body?.reason === 'string' && req.body.reason.trim() ? req.body.reason.trim() : undefined;
    const payload = JSON.stringify({
      deliveryId: delivery.id,
      orderId: delivery.order_id,
      customerId: delivery.customer_id,
      shipperId: delivery.shipper_id,
      restaurantName: delivery.restaurant_name || null,
      status: delivery.status,
      ...(status === 'failed' ? { reason: reason || 'Shipper báo giao hàng thất bại' } : {}),
    });

    await client.query(
      `INSERT INTO outbox (id, event_type, payload, status) VALUES ($1, $2, $3, 'pending')`,
      [eventId, eventType, payload]
    );

    await client.query('COMMIT');

    // Khi bắt đầu giao, tính sẵn lộ trình OSRM Quán -> Khách (không chặn response)
    if (status === 'delivering') {
      ensureDeliveryRoute(delivery, pool).catch((err) => {
        console.warn(`[delivery] Background route prefetch failed for #${delivery.id}:`, err.message);
      });
    }

    res.json(delivery);
  } catch (err) {
    await client.query('ROLLBACK');
    console.error(err);
    res.status(500).json({ error: { message: 'Server error' } });
  } finally {
    client.release();
  }
});

module.exports = router;
