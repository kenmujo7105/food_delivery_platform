const express = require('express');
const cors = require('cors');
const morgan = require('morgan');
const axios = require('axios');
const rateLimit = require('express-rate-limit');
const swaggerUi = require('swagger-ui-express');
const { createProxyMiddleware } = require('http-proxy-middleware');
const config = require('./config');
const discovery = require('./discovery');
const { routes, services } = require('./routes');
const { requestId, authenticate } = require('./middleware');

const app = express();
app.disable('x-powered-by');
app.set('trust proxy', 1);

app.use(cors({ origin: config.corsOrigin, exposedHeaders: ['x-request-id'] }));
app.use(requestId);
app.use(morgan(':method :url :status :response-time ms - req=:req[x-request-id]'));

// ───────────── Health dashboard: trạng thái tất cả service ─────────────
app.get('/health', async (req, res) => {
  const result = await Promise.all(
    services.map(async ({ name }) => {
      try {
        const target = await discovery.resolve(name);
        const { data } = await axios.get(`${target}/health`, { timeout: 2000 });
        return { name, target, ...data };
      } catch (err) {
        return { name, status: 'DOWN', error: err.message };
      }
    }),
  );
  const allUp = result.every((s) => s.status === 'UP');
  res.status(allUp ? 200 : 207).json({ gateway: 'UP', services: result });
});

// ───────────── Swagger tổng hợp từ tất cả service ─────────────
app.get('/docs/specs/:service', async (req, res) => {
  const svc = services.find((s) => s.name === req.params.service);
  if (!svc) return res.status(404).json({ error: { message: 'Unknown service' } });
  try {
    const target = await discovery.resolve(svc.name);
    const { data } = await axios.get(`${target}/openapi.json`, { timeout: 3000 });
    res.json({ ...data, servers: [{ url: '/api', description: 'API Gateway' }] });
  } catch (err) {
    res.status(503).json({ error: { message: `${svc.name} unavailable: ${err.message}` } });
  }
});
app.use(
  '/docs',
  swaggerUi.serve,
  swaggerUi.setup(null, {
    explorer: true,
    customSiteTitle: 'Food Delivery API',
    swaggerOptions: {
      urls: services.map((s) => ({ url: `/docs/specs/${s.name}`, name: s.title })),
      persistAuthorization: true,
    },
  }),
);

// ───────────── API: rate limit -> xác thực -> proxy ─────────────
app.use(
  '/api',
  rateLimit({
    windowMs: 60 * 1000,
    limit: config.rateLimitPerMinute,
    standardHeaders: 'draft-7',
    legacyHeaders: false,
    message: { error: { message: 'Too many requests, please try again later' } },
  }),
);
app.use('/api', authenticate);

for (const route of routes) {
  app.use(
    createProxyMiddleware({
      pathFilter: (path) => path === route.prefix || path.startsWith(`${route.prefix}/`) || path.startsWith(`${route.prefix}?`),
      router: () => discovery.resolve(route.service),
      pathRewrite: (path) => route.rewrite + path.slice(route.prefix.length),
      changeOrigin: true,
      proxyTimeout: 15000,
      on: {
        error: (err, req, res) => {
          console.error(`[proxy] ${route.service}: ${err.message}`);
          if (res.headersSent || typeof res.writeHead !== 'function') return;
          res.writeHead(503, { 'Content-Type': 'application/json' });
          res.end(JSON.stringify({ error: { message: `${route.service} is unavailable` } }));
        },
      },
    }),
  );
}

app.use((req, res) => {
  res.status(404).json({ error: { message: `Route ${req.method} ${req.originalUrl} not found` } });
});

module.exports = app;
