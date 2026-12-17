const { pool } = require('./db');
const { getChannel, EXCHANGE_NAME } = require('./rabbitmq');

let isProcessing = false;

async function processOutbox() {
  if (isProcessing) return;
  isProcessing = true;
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const { rows } = await client.query(`
      SELECT * FROM outbox 
      WHERE status = 'pending' 
      ORDER BY created_at ASC 
      FOR UPDATE SKIP LOCKED
      LIMIT 50
    `);

    if (rows.length === 0) {
      await client.query('COMMIT');
      return;
    }

    const channel = getChannel();
    for (const row of rows) {
      const { id, event_type, payload } = row;
      const routingKey = event_type;
      
      const message = {
        id,
        eventId: id,
        type: event_type,
        data: payload,
        payload,
        timestamp: new Date().toISOString()
      };

      const published = channel.publish(
        EXCHANGE_NAME, 
        routingKey, 
        Buffer.from(JSON.stringify(message)),
        { persistent: true, messageId: id }
      );

      if (published) {
        await client.query(`UPDATE outbox SET status = 'published' WHERE id = $1`, [id]);
      }
    }
    await client.query('COMMIT');
  } catch (err) {
    await client.query('ROLLBACK');
    console.error('Error processing delivery outbox:', err);
  } finally {
    client.release();
    isProcessing = false;
  }
}

function startOutboxWorker() {
  setInterval(processOutbox, 2000); // run every 2s
  console.log('Delivery Outbox worker started');
}

module.exports = { startOutboxWorker };
