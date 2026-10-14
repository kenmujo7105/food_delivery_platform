const fs = require('fs');
const path = require('path');
const express = require('express');
const morgan = require('morgan');
const swaggerUi = require('swagger-ui-express');
const YAML = require('yaml');
const config = require('./config');
const db = require('./db');
const rabbitmq = require('./lib/rabbitmq');
const { breakerState } = require('./clients/restaurant.client');
const { notFoundHandler, errorHandler } = require('./lib/errors');

const openapi = YAML.parse(fs.readFileSync(path.join(__dirname, 'openapi.yaml'), 'utf8'));

const app = express();
app.disable('x-powered-by');
app.use(express.json({ limit: '1mb' }));
app.use(morgan(':method :url :status :response-time ms - req=:req[x-request-id]'));

app.get('/health', async (req, res) => {
  let dbUp = true;
  try {
    await db.query('SELECT 1');
  } catch {
    dbUp = false;
  }
  const mqUp = rabbitmq.isConnected();
  const up = dbUp && mqUp;
  res.status(up ? 200 : 503).json({
    status: up ? 'UP' : 'DOWN',
    service: config.serviceName,
    db: dbUp ? 'UP' : 'DOWN',
    rabbitmq: mqUp ? 'UP' : 'DOWN',
    circuitBreakers: { 'restaurant-service': breakerState() },
  });
});

app.get('/openapi.json', (req, res) => res.json(openapi));
app.use('/docs', swaggerUi.serve, swaggerUi.setup(openapi));

app.use('/orders', require('./routes/orders.routes'));
app.use('/internal', require('./routes/internal.routes'));

app.use(notFoundHandler);
app.use(errorHandler);

module.exports = app;
