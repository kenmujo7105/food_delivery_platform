require('dotenv').config();
const express = require('express');
const morgan = require('morgan');
const cors = require('cors');
const swaggerUi = require('swagger-ui-express');
const swaggerJsdoc = require('swagger-jsdoc');
const { pool, initDb } = require('./db');
const { connectRabbitMQ, isConnected } = require('./rabbitmq');
const { startOutboxWorker } = require('./outbox');
const { startSagaConsumers } = require('./saga');
const routes = require('./routes');
const trackingRoutes = require('./tracking.routes');
const { registerService } = require('./consul');
const config = require('./config');

const app = express();
const PORT = config.port;

app.use(cors());
app.use(express.json());
app.use(morgan('dev'));

// Swagger setup
const swaggerOptions = {
  definition: {
    openapi: '3.0.0',
    info: {
      title: 'Delivery Service API',
      version: '1.1.0',
      description: 'Delivery Management & Real-time Shipper Location Tracking'
    },
    servers: [{ url: `http://localhost:${PORT}` }]
  },
  apis: ['./src/routes.js', './src/tracking.routes.js'],
};
const swaggerSpec = swaggerJsdoc(swaggerOptions);
app.get('/openapi.json', (req, res) => res.json(swaggerSpec));
app.use('/api-docs', swaggerUi.serve, swaggerUi.setup(swaggerSpec));

// Health check for Consul & API Gateway
app.get('/health', async (req, res) => {
  let dbUp = false;
  try {
    await pool.query('SELECT 1');
    dbUp = true;
  } catch {
    dbUp = false;
  }
  const mqUp = isConnected();
  const ok = dbUp && mqUp;
  res.status(ok ? 200 : 503).json({
    status: ok ? 'UP' : 'DOWN',
    service: 'delivery-service',
    db: dbUp ? 'UP' : 'DOWN',
    rabbitmq: mqUp ? 'UP' : 'DOWN',
  });
});

// Tracking routes (phải mount trước routes.js vì cho phép Customer xem /track/:orderId và /config)
app.use('/api/deliveries', trackingRoutes);
app.use('/api/deliveries', routes);

app.use((err, req, res, _next) => {
  console.error('[delivery-service] Unhandled error:', err);
  const status = err?.status || (err?.type === 'entity.parse.failed' ? 400 : 500);
  res.status(status).json({ error: { message: status === 400 ? 'Invalid request body' : 'Internal server error' } });
});

async function startServer() {
  try {
    await initDb();
    await connectRabbitMQ();
    startOutboxWorker();
    await startSagaConsumers();
    
    app.listen(PORT, async () => {
      console.log(`Delivery Service running on port ${PORT}`);
      // In Docker, host.docker.internal works for Consul on the host, but here we can just pass the internal consul url
      const consulUrl = process.env.CONSUL_URL || 'http://localhost:8500';
      
      // Override registration with actual container IP if needed, but for simplicity:
      const serviceHost = process.env.SERVICE_HOST || '127.0.0.1';
      
      try {
        await require('axios').put(`${consulUrl}/v1/agent/service/register`, {
          ID: `delivery-service-${PORT}`,
          Name: 'delivery-service',
          Address: serviceHost,
          Port: parseInt(PORT),
          Check: {
            HTTP: `http://${serviceHost}:${PORT}/health`,
            Interval: '10s',
            Timeout: '5s'
          }
        });
        console.log(`Registered delivery-service with Consul`);
      } catch (err) {
        console.warn(`Consul registration failed: ${err.message}`);
      }
    });
  } catch (error) {
    console.error('Failed to start Delivery Service:', error);
    process.exit(1);
  }
}

startServer();
