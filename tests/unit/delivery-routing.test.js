const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
const {
  isValidCoord,
  haversineMeters,
  computeBearing,
  buildFallbackRoute,
  computeProgressAlongRoute,
  formatDistanceLabel,
} = require('../../services/delivery-service/src/routing');

describe('Delivery Geo, Routing, Bearing & Progress/ETA Unit Tests', () => {
  it('validates geographic coordinate ranges strictly', () => {
    assert.equal(isValidCoord(10.77, 106.69), true);
    assert.equal(isValidCoord(-90, 180), true);
    assert.equal(isValidCoord(90.001, 106), false);
    assert.equal(isValidCoord(10, -180.1), false);
    assert.equal(isValidCoord(NaN, 106), false);
    assert.equal(isValidCoord(null, 106), false);
  });

  it('computes accurate Haversine distance and compass bearing', () => {
    // Ben Thanh Market (10.7725, 106.6980) -> Notre Dame Cathedral (10.7798, 106.6990) ~ 819m North
    const dist = haversineMeters(10.7725, 106.698, 10.7798, 106.699);
    assert.ok(dist > 780 && dist < 860, `Expected ~819m, got ${dist}`);

    const bearingNorth = computeBearing(10.77, 106.69, 10.78, 106.69);
    assert.ok(bearingNorth < 1 || bearingNorth > 359);

    const bearingEast = computeBearing(10.77, 106.69, 10.77, 106.7);
    assert.ok(bearingEast > 88 && bearingEast < 92);
  });

  it('builds linear fallback route with proper step count and minimum 60s duration', () => {
    const route = buildFallbackRoute(10.77, 106.69, 10.78, 106.7, 20);
    assert.equal(route.provider, 'fallback');
    assert.equal(route.coordinates.length, 21);
    assert.deepEqual(route.coordinates[0], [10.77, 106.69]);
    assert.deepEqual(route.coordinates[20], [10.78, 106.7]);
    assert.ok(route.durationSeconds >= 60);

    const tiny = buildFallbackRoute(10.77, 106.69, 10.77005, 106.69005, 10);
    assert.equal(tiny.coordinates.length, 11);
    assert.equal(tiny.durationSeconds, 60);
  });

  it('projects shipper position onto route polyline and snaps to 100% within 15m of customer', () => {
    const coords = [
      [10.77, 106.69],
      [10.775, 106.69],
      [10.78, 106.69],
    ];
    const totalDist = Math.round(haversineMeters(10.77, 106.69, 10.78, 106.69));

    const start = computeProgressAlongRoute(coords, 10.77, 106.69, 10.78, 106.69, totalDist, 200);
    assert.equal(start.progress, 0);
    assert.equal(start.etaSeconds, 200);

    const mid = computeProgressAlongRoute(coords, 10.775, 106.69, 10.78, 106.69, totalDist, 200);
    assert.ok(mid.progress > 0.48 && mid.progress < 0.52);
    assert.ok(mid.etaSeconds >= 95 && mid.etaSeconds <= 105);

    // Within 15m of destination -> snaps to progress=1, remaining=0, eta=0
    const arrived = computeProgressAlongRoute(coords, 10.77995, 106.69, 10.78, 106.69, totalDist, 200);
    assert.equal(arrived.progress, 1);
    assert.equal(arrived.remainingMeters, 0);
    assert.equal(arrived.etaSeconds, 0);
  });

  it('formats distance labels cleanly in m and km', () => {
    assert.equal(formatDistanceLabel(149.4), '149 m');
    assert.equal(formatDistanceLabel(1520), '1.52 km');
  });
});
