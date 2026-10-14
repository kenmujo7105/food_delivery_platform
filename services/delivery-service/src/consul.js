const axios = require('axios');

async function registerService(consulUrl, serviceName, servicePort) {
  const serviceId = `${serviceName}-${servicePort}`;
  const consulHost = consulUrl || 'http://localhost:8500';

  const registration = {
    ID: serviceId,
    Name: serviceName,
    Address: 'host.docker.internal', // For local docker setup. Or you can parse out the real ip.
    Port: servicePort,
    Check: {
      HTTP: `http://host.docker.internal:${servicePort}/health`,
      Interval: '10s',
      Timeout: '5s'
    }
  };

  // If running inside docker, we might want to register with the container's IP or rely on the gateway routing.
  // We'll just use a generic config that API Gateway can understand.
  
  try {
    await axios.put(`${consulHost}/v1/agent/service/register`, registration);
    console.log(`Registered ${serviceName} with Consul at ${consulHost}`);
  } catch (error) {
    console.error(`Failed to register with Consul:`, error.message);
  }
}

module.exports = { registerService };
