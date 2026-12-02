const express = require('express');
const crypto = require('crypto');
const { pool } = require('./db');

const router = express.Router();

const EVENT_MAP = {
  picking_up: 'delivery.assigned',
  delivering: 'delivery.picked_up',
  delivered: 'delivery.completed',
  failed: 'delivery.failed',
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
                   WHERE shipper_id IS NULL OR shipper_id = $1
                   ORDER BY created_at DESC`,
            values: [userId],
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
  const { status } = req.body;
  const actorId = req.headers['x-user-id'] || null;
  const actorRole = req.headers['x-user-role'];
  
  if (!EVENT_MAP[status]) {
    return res.status(400).json({ error: 'Invalid status' });
  }

  const client = await pool.connect();
  try {
    await client.query('BEGIN');

    const existing = await client.query('SELECT * FROM deliveries WHERE id = $1 FOR UPDATE', [deliveryId]);
    if (existing.rows.length === 0) {
      await client.query('ROLLBACK');
      return res.status(404).json({ error: 'Delivery not found' });
    }

    const current = existing.rows[0];
    if (actorRole === 'shipper' && current.shipper_id && current.shipper_id !== actorId) {
      await client.query('ROLLBACK');
      return res.status(403).json({ error: { message: 'Đơn giao hàng đã thuộc về shipper khác' } });
    }

    const assignedShipperId = current.shipper_id || (actorRole === 'shipper' ? actorId : null);
    const { rows } = await client.query(
      'UPDATE deliveries SET status = $1, shipper_id = $2, updated_at = CURRENT_TIMESTAMP WHERE id = $3 RETURNING *',
      [status, assignedShipperId, deliveryId]
    );

    const delivery = rows[0];

    // Emit event matching Order Service Saga handlers (delivery.assigned / delivery.picked_up / delivery.completed)
    const eventId = crypto.randomUUID();
    const eventType = EVENT_MAP[status];
    const payload = JSON.stringify({
      deliveryId: delivery.id,
      orderId: delivery.order_id,
      shipperId: delivery.shipper_id,
      status: delivery.status
    });

    await client.query(
      `INSERT INTO outbox (id, event_type, payload, status) VALUES ($1, $2, $3, 'pending')`,
      [eventId, eventType, payload]
    );

    await client.query('COMMIT');
    res.json(delivery);
  } catch (err) {
    await client.query('ROLLBACK');
    console.error(err);
    res.status(500).json({ error: 'Server error' });
  } finally {
    client.release();
  }
});

module.exports = router;
