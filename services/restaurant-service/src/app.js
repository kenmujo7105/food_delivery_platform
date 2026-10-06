const fs = require('fs');
const path = require('path');
const express = require('express');
const morgan = require('morgan');
const swaggerUi = require('swagger-ui-express');
const YAML = require('yaml');
const config = require('./config');
const db = require('./db');
const { notFoundHandler, errorHandler } = require('./lib/errors');

const openapi = YAML.parse(fs.readFileSync(path.join(__dirname, 'openapi.yaml'), 'utf8'));

const app = express();
app.disable('x-powered-by');
app.use(express.json({ limit: '1mb' }));
app.use(morgan(':method :url :status :response-time ms - req=:req[x-request-id]'));

app.get('/health', (req, res) => {
  const up = db.isConnected();
  res.status(up ? 200 : 503).json({ status: up ? 'UP' : 'DOWN', service: config.serviceName, db: up ? 'UP' : 'DOWN' });
});

app.get('/openapi.json', (req, res) => res.json(openapi));
app.use('/docs', swaggerUi.serve, swaggerUi.setup(openapi));

app.use('/restaurants', require('./routes/restaurants.routes'));
app.use('/menu-items', require('./routes/menu-items.routes'));
app.use('/internal', require('./routes/internal.routes'));

app.use(notFoundHandler);
app.use(errorHandler);

module.exports = app;
