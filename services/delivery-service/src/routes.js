const express = require('express');
const crypto = require('crypto');
const { pool } = require('./db');

const router = express.Router();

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
    const { rows } = await pool.query('SELECT * FROM deliveries ORDER BY created_at DESC');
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
  const deliveryId = parseInt(req.params.id);
  const { status } = req.body;
  
  if (!['picking_up', 'delivering', 'delivered', 'failed'].includes(status)) {
    return res.status(400).json({ error: 'Invalid status' });
  }

  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    
    const { rows } = await client.query(
      'UPDATE deliveries SET status = $1, updated_at = CURRENT_TIMESTAMP WHERE id = $2 RETURNING *',
      [status, deliveryId]
    );

    if (rows.length === 0) {
      await client.query('ROLLBACK');
      return res.status(404).json({ error: 'Delivery not found' });
    }

    const delivery = rows[0];

    // Emit event that delivery status changed
    const eventId = crypto.randomUUID();
    const eventType = `delivery.${status}`; // e.g. delivery.delivered
    const payload = JSON.stringify({
      deliveryId: delivery.id,
      orderId: delivery.order_id,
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
