const express = require('express');
const crypto = require('crypto');
const { z } = require('zod');
const { pool } = require('./db');
const config = require('./config');
const {
  isValidCoord,
  haversineMeters,
  computeBearing,
  ensureDeliveryRoute,
  computeProgressAlongRoute,
} = require('./routing');

const router = express.Router();

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const MIN_UPDATE_INTERVAL_MS = 200;
const lastUpdateByDelivery = new Map();

const locationSchema = z.object({
  lat: z.number().finite().min(-90, 'Vĩ độ không hợp lệ').max(90, 'Vĩ độ không hợp lệ'),
  lng: z.number().finite().min(-180, 'Kinh độ không hợp lệ').max(180, 'Kinh độ không hợp lệ'),
  heading: z.number().finite().optional().nullable(),
  source: z.enum(['gps', 'simulated']).default('gps'),
});

function parseDeliveryId(raw) {
  const id = Number(raw);
  return Number.isInteger(id) && id > 0 ? id : null;
}

function buildTrackingPayload(delivery, routeData) {
  const restaurantLat = delivery.restaurant_lat != null ? Number(delivery.restaurant_lat) : null;
  const restaurantLng = delivery.restaurant_lng != null ? Number(delivery.restaurant_lng) : null;
  const customerLat = delivery.customer_lat != null ? Number(delivery.customer_lat) : null;
  const customerLng = delivery.customer_lng != null ? Number(delivery.customer_lng) : null;
  const shipperLat = delivery.shipper_lat != null ? Number(delivery.shipper_lat) : null;
  const shipperLng = delivery.shipper_lng != null ? Number(delivery.shipper_lng) : null;
  const shipperHeading = delivery.shipper_heading != null ? Number(delivery.shipper_heading) : null;

  const coordinates = routeData?.coordinates || (Array.isArray(delivery.route_geometry) ? delivery.route_geometry : null);
  const distanceMeters = routeData?.distanceMeters ?? delivery.route_distance_m ?? null;
  const durationSeconds = routeData?.durationSeconds ?? delivery.route_duration_s ?? null;

  const progressStats = computeProgressAlongRoute(
    coordinates,
    shipperLat,
    shipperLng,
    customerLat,
    customerLng,
    distanceMeters,
    durationSeconds
  );

  const withinGeofence =
    progressStats.distanceToCustomerMeters != null
      ? progressStats.distanceToCustomerMeters <= config.geofenceMeters
      : false;

  return {
    deliveryId: delivery.id,
    orderId: delivery.order_id,
    status: delivery.status,
    orderStatus: delivery.order_status,
    shipperId: delivery.shipper_id,
    restaurant: {
      name: delivery.restaurant_name || null,
      address: delivery.restaurant_address || null,
      lat: restaurantLat,
      lng: restaurantLng,
    },
    customer: {
      address: delivery.customer_address || null,
      lat: customerLat,
      lng: customerLng,
    },
    shipper:
      isValidCoord(shipperLat, shipperLng)
        ? {
            lat: shipperLat,
            lng: shipperLng,
            heading: shipperHeading,
            source: delivery.location_source || 'gps',
            updatedAt: delivery.location_updated_at
              ? new Date(delivery.location_updated_at).toISOString()
              : null,
          }
        : null,
    route:
      Array.isArray(coordinates) && coordinates.length >= 2
        ? {
            coordinates,
            distanceMeters,
            durationSeconds,
          }
        : null,
    remainingMeters: progressStats.remainingMeters,
    etaSeconds: progressStats.etaSeconds,
    progress: progressStats.progress,
    distanceToCustomerMeters: progressStats.distanceToCustomerMeters,
    withinGeofence,
    geofenceMeters: config.geofenceMeters,
    enforceGeofence: config.enforceGeofence,
  };
}

/**
 * @swagger
 * /api/deliveries/config:
 *   get:
 *     summary: Lấy cấu hình theo dõi vị trí & chế độ giả lập (DEMO_MODE)
 *     tags: [Tracking]
 *     responses:
 *       200:
 *         description: Cấu hình delivery tracking
 */
router.get('/config', (req, res) => {
  res.json({
    demoMode: config.demoMode,
    enforceGeofence: config.enforceGeofence,
    geofenceMeters: config.geofenceMeters,
    simulateTickMs: config.simulateTickMs,
    simulateSteps: config.simulateSteps,
  });
});

/**
 * @swagger
 * /api/deliveries/track/{orderId}:
 *   get:
 *     summary: Khách hàng / Shipper / Admin theo dõi vị trí thực của shipper theo mã đơn hàng
 *     tags: [Tracking]
 *     parameters:
 *       - in: path
 *         name: orderId
 *         required: true
 *         schema:
 *           type: string
 *           format: uuid
 *     responses:
 *       200:
 *         description: Thông tin vị trí shipper, lộ trình polyline và ETA
 *       403:
 *         description: Không có quyền theo dõi đơn này
 *       404:
 *         description: Chưa có đơn giao hàng
 */
router.get('/track/:orderId', async (req, res) => {
  const { orderId } = req.params;
  if (!UUID_REGEX.test(orderId)) {
    return res.status(400).json({ error: { message: 'Mã đơn hàng không hợp lệ' } });
  }

  const userId = req.headers['x-user-id'];
  const role = req.headers['x-user-role'];

  try {
    const { rows } = await pool.query('SELECT * FROM deliveries WHERE order_id = $1', [orderId]);
    if (rows.length === 0) {
      return res.status(404).json({ error: { message: 'Chưa có thông tin giao hàng cho đơn này' } });
    }

    const delivery = rows[0];
    const isAdmin = role === 'admin';
    const isOrderCustomer = Boolean(userId && delivery.customer_id && delivery.customer_id === userId);
    const isAssignedShipper = Boolean(userId && delivery.shipper_id && delivery.shipper_id === userId);

    if (!isAdmin && !isOrderCustomer && !isAssignedShipper) {
      return res.status(403).json({ error: { message: 'Bạn không có quyền theo dõi đơn hàng này' } });
    }

    let routeData = null;
    if (
      (delivery.status === 'picking_up' || delivery.status === 'delivering' || delivery.status === 'delivered') &&
      delivery.restaurant_lat != null &&
      delivery.restaurant_lng != null &&
      delivery.customer_lat != null &&
      delivery.customer_lng != null
    ) {
      routeData = await ensureDeliveryRoute(delivery, pool);
    }

    res.json(buildTrackingPayload(delivery, routeData));
  } catch (err) {
    console.error('[tracking] GET /track/:orderId error:', err);
    res.status(500).json({ error: { message: 'Không thể tải dữ liệu theo dõi giao hàng' } });
  }
});

/**
 * @swagger
 * /api/deliveries/{id}/route:
 *   get:
 *     summary: Lấy lộ trình đường đi thật (OSRM polyline) từ Quán tới Khách cho Shipper
 *     tags: [Tracking]
 *     parameters:
 *       - in: path
 *         name: id
 *         required: true
 *         schema:
 *           type: integer
 *     responses:
 *       200:
 *         description: Danh sách tọa độ [lat, lng] dọc theo con đường
 */
router.get('/:id/route', async (req, res) => {
  const deliveryId = parseDeliveryId(req.params.id);
  if (!deliveryId) {
    return res.status(400).json({ error: { message: 'Mã phiếu giao hàng không hợp lệ' } });
  }

  const userId = req.headers['x-user-id'];
  const role = req.headers['x-user-role'];
  if (!['shipper', 'admin'].includes(role)) {
    return res.status(403).json({ error: { message: 'Chỉ shipper hoặc quản trị viên mới có quyền lấy lộ trình' } });
  }

  try {
    const { rows } = await pool.query('SELECT * FROM deliveries WHERE id = $1', [deliveryId]);
    if (rows.length === 0) {
      return res.status(404).json({ error: { message: 'Không tìm thấy phiếu giao hàng' } });
    }

    const delivery = rows[0];
    if (role === 'shipper' && delivery.shipper_id !== userId) {
      return res.status(403).json({ error: { message: 'Phiếu giao hàng không thuộc về bạn' } });
    }

    const route = await ensureDeliveryRoute(delivery, pool);
    if (!route) {
      return res.status(400).json({ error: { message: 'Đơn hàng thiếu tọa độ quán hoặc khách hàng để tính lộ trình' } });
    }

    res.json({
      deliveryId: delivery.id,
      orderId: delivery.order_id,
      origin: {
        lat: Number(delivery.restaurant_lat),
        lng: Number(delivery.restaurant_lng),
        address: delivery.restaurant_address || null,
        name: delivery.restaurant_name || null,
      },
      destination: {
        lat: Number(delivery.customer_lat),
        lng: Number(delivery.customer_lng),
        address: delivery.customer_address || null,
      },
      coordinates: route.coordinates,
      distanceMeters: route.distanceMeters,
      durationSeconds: route.durationSeconds,
      provider: route.provider,
    });
  } catch (err) {
    console.error('[tracking] GET /:id/route error:', err);
    res.status(500).json({ error: { message: 'Không thể lấy lộ trình giao hàng' } });
  }
});

/**
 * @swagger
 * /api/deliveries/{id}/location:
 *   post:
 *     summary: Shipper gửi tọa độ GPS thực hoặc tọa độ giả lập lên server
 *     tags: [Tracking]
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
 *             required: [lat, lng]
 *             properties:
 *               lat: { type: number }
 *               lng: { type: number }
 *               heading: { type: number, nullable: true }
 *               source: { type: string, enum: [gps, simulated] }
 *     responses:
 *       200:
 *         description: Đã cập nhật tọa độ shipper
 */
router.post('/:id/location', async (req, res) => {
  const deliveryId = parseDeliveryId(req.params.id);
  if (!deliveryId) {
    return res.status(400).json({ error: { message: 'Mã phiếu giao hàng không hợp lệ' } });
  }

  const userId = req.headers['x-user-id'];
  const role = req.headers['x-user-role'];
  if (!['shipper', 'admin'].includes(role)) {
    return res.status(403).json({ error: { message: 'Chỉ shipper mới có quyền cập nhật vị trí' } });
  }

  const parsed = locationSchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({
      error: {
        message: 'Tọa độ vị trí không hợp lệ',
        details: parsed.error.issues,
      },
    });
  }

  const { lat, lng, source } = parsed.data;
  let { heading } = parsed.data;

  if (source === 'simulated' && !config.demoMode) {
    return res.status(403).json({ error: { message: 'Chế độ giả lập di chuyển đang tắt (DEMO_MODE=false)' } });
  }

  const client = await pool.connect();
  try {
    const existing = await client.query('SELECT * FROM deliveries WHERE id = $1', [deliveryId]);
    if (existing.rows.length === 0) {
      return res.status(404).json({ error: { message: 'Không tìm thấy phiếu giao hàng' } });
    }

    const delivery = existing.rows[0];
    if (role === 'shipper' && delivery.shipper_id !== userId) {
      return res.status(403).json({ error: { message: 'Bạn không được phân công giao đơn này' } });
    }

    if (!['picking_up', 'delivering'].includes(delivery.status)) {
      return res.status(409).json({
        error: { message: 'Chỉ có thể cập nhật vị trí khi đơn đang lấy hàng hoặc đang giao' },
      });
    }

    const customerLat = delivery.customer_lat != null ? Number(delivery.customer_lat) : null;
    const customerLng = delivery.customer_lng != null ? Number(delivery.customer_lng) : null;
    const distToCustomer =
      isValidCoord(customerLat, customerLng) ? haversineMeters(lat, lng, customerLat, customerLng) : null;
    const isArriving = distToCustomer != null && distToCustomer <= config.geofenceMeters;

    // Throttle nhẹ để tránh spam quá 5 req/giây nhưng không bao giờ bỏ sót điểm tới đích
    const now = Date.now();
    const lastTs = lastUpdateByDelivery.get(deliveryId) || 0;
    if (!isArriving && now - lastTs < MIN_UPDATE_INTERVAL_MS) {
      const progressStats = computeProgressAlongRoute(
        delivery.route_geometry,
        lat,
        lng,
        customerLat,
        customerLng,
        delivery.route_distance_m,
        delivery.route_duration_s
      );
      return res.status(200).json({
        throttled: true,
        deliveryId,
        orderId: delivery.order_id,
        lat,
        lng,
        heading: delivery.shipper_heading,
        source,
        updatedAt: delivery.location_updated_at
          ? new Date(delivery.location_updated_at).toISOString()
          : new Date(now).toISOString(),
        ...progressStats,
        withinGeofence: isArriving,
      });
    }
    lastUpdateByDelivery.set(deliveryId, now);

    // Tự tính hướng di chuyển nếu client không truyền heading
    if (heading == null) {
      const prevLat = delivery.shipper_lat != null ? Number(delivery.shipper_lat) : null;
      const prevLng = delivery.shipper_lng != null ? Number(delivery.shipper_lng) : null;
      if (isValidCoord(prevLat, prevLng) && haversineMeters(prevLat, prevLng, lat, lng) > 2) {
        heading = computeBearing(prevLat, prevLng, lat, lng);
      } else if (delivery.shipper_heading != null) {
        heading = Number(delivery.shipper_heading);
      }
    } else {
      heading = ((heading % 360) + 360) % 360;
    }

    const shouldNotifyNearby =
      delivery.status === 'delivering' &&
      !delivery.nearby_notified &&
      distToCustomer != null &&
      distToCustomer <= config.nearbyNotifyMeters;

    await client.query('BEGIN');
    const { rows } = await client.query(
      `UPDATE deliveries
       SET shipper_lat = $1,
           shipper_lng = $2,
           shipper_heading = $3,
           location_source = $4,
           location_updated_at = CURRENT_TIMESTAMP,
           nearby_notified = CASE WHEN $5::boolean THEN TRUE ELSE nearby_notified END,
           updated_at = CURRENT_TIMESTAMP
       WHERE id = $6
       RETURNING *`,
      [lat, lng, heading ?? null, source, shouldNotifyNearby, deliveryId]
    );

    const updated = rows[0];

    if (shouldNotifyNearby) {
      const eventId = crypto.randomUUID();
      const payload = JSON.stringify({
        deliveryId: updated.id,
        orderId: updated.order_id,
        customerId: updated.customer_id,
        shipperId: updated.shipper_id,
        restaurantName: updated.restaurant_name,
        distanceMeters: Math.round(distToCustomer),
      });
      await client.query(
        `INSERT INTO outbox (id, event_type, payload, status) VALUES ($1, $2, $3, 'pending')`,
        [eventId, 'delivery.nearby', payload]
      );
    }

    await client.query('COMMIT');

    const progressStats = computeProgressAlongRoute(
      updated.route_geometry,
      lat,
      lng,
      customerLat,
      customerLng,
      updated.route_distance_m,
      updated.route_duration_s
    );

    res.json({
      deliveryId: updated.id,
      orderId: updated.order_id,
      lat: Number(updated.shipper_lat),
      lng: Number(updated.shipper_lng),
      heading: updated.shipper_heading != null ? Number(updated.shipper_heading) : null,
      source: updated.location_source,
      updatedAt: updated.location_updated_at
        ? new Date(updated.location_updated_at).toISOString()
        : new Date().toISOString(),
      ...progressStats,
      withinGeofence:
        progressStats.distanceToCustomerMeters != null
          ? progressStats.distanceToCustomerMeters <= config.geofenceMeters
          : false,
      nearbyNotified: Boolean(updated.nearby_notified),
    });
  } catch (err) {
    await client.query('ROLLBACK').catch(() => {});
    console.error('[tracking] POST /:id/location error:', err);
    res.status(500).json({ error: { message: 'Không thể cập nhật vị trí shipper' } });
  } finally {
    client.release();
  }
});

module.exports = router;
