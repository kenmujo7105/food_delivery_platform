const config = {
  port: Number(process.env.PORT || 3005),
  allowSelfDelivery: process.env.ALLOW_SELF_DELIVERY === 'true',
  demoMode: process.env.DEMO_MODE === 'true',
  enforceGeofence: process.env.ENFORCE_GEOFENCE === 'true',
  geofenceMeters: Number(process.env.GEOFENCE_METERS || 150),
  simulateTickMs: Number(process.env.SIMULATE_TICK_MS || 1000),
  simulateSteps: Number(process.env.SIMULATE_STEPS || 20),
  nearbyNotifyMeters: Number(process.env.NEARBY_NOTIFY_METERS || 300),
  osrmUrl: (process.env.OSRM_URL || 'https://router.project-osrm.org').replace(/\/+$/, ''),
};

module.exports = config;
