require('dotenv').config();
const app = require('./app');
const config = require('./config');

app.listen(config.port, () => {
  console.log(`[api-gateway] listening on port ${config.port}`);
  console.log(`[api-gateway] service discovery: ${config.consulUrl || 'disabled (using fallback URLs)'}`);
});
