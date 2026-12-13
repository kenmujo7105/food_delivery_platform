const axios = require('axios');
const config = require('./config');

const EARTH_RADIUS_M = 6371000;
const DEFAULT_SPEED_MPS = 8.33; // ~30 km/h xe máy nội thành
const USER_AGENT = 'FoodFast-Delivery-Platform/1.0 (OSRM Routing Client)';

// Deduplicate concurrent route fetches for the same delivery ID
const inFlightRoutes = new Map();

function toRad(deg) {
  return (deg * Math.PI) / 180;
}

function toDeg(rad) {
  return (rad * 180) / Math.PI;
}

function isValidCoord(lat, lng) {
  return (
    typeof lat === 'number' &&
    typeof lng === 'number' &&
    Number.isFinite(lat) &&
    Number.isFinite(lng) &&
    lat >= -90 &&
    lat <= 90 &&
    lng >= -180 &&
    lng <= 180
  );
}

function haversineMeters(lat1, lng1, lat2, lng2) {
  const dLat = toRad(lat2 - lat1);
  const dLng = toRad(lng2 - lng1);
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLng / 2) * Math.sin(dLng / 2);
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return EARTH_RADIUS_M * c;
}

function computeBearing(lat1, lng1, lat2, lng2) {
  const phi1 = toRad(lat1);
  const phi2 = toRad(lat2);
  const dLambda = toRad(lng2 - lng1);
  const y = Math.sin(dLambda) * Math.cos(phi2);
  const x = Math.cos(phi1) * Math.sin(phi2) - Math.sin(phi1) * Math.cos(phi2) * Math.cos(dLambda);
  const theta = Math.atan2(y, x);
  return (toDeg(theta) + 360) % 360;
}

function buildFallbackRoute(originLat, originLng, destLat, destLng, steps = 30) {
  const coordinates = [];
  for (let i = 0; i <= steps; i++) {
    const t = i / steps;
    coordinates.push([
      Number((originLat + (destLat - originLat) * t).toFixed(6)),
      Number((originLng + (destLng - originLng) * t).toFixed(6)),
    ]);
  }
  const distanceMeters = Math.max(1, Math.round(haversineMeters(originLat, originLng, destLat, destLng)));
  const durationSeconds = Math.max(60, Math.round(distanceMeters / DEFAULT_SPEED_MPS));
  return {
    coordinates,
    distanceMeters,
    durationSeconds,
    provider: 'fallback',
  };
}

/**
 * Gọi OSRM lấy lộ trình đường đi thật từ Quán -> Khách.
 * Trả về mảng [lat, lng] (đã đảo từ GeoJSON [lng, lat]) để Leaflet dùng trực tiếp.
 */
async function fetchDrivingRoute(originLat, originLng, destLat, destLng) {
  if (!isValidCoord(originLat, originLng) || !isValidCoord(destLat, destLng)) {
    return null;
  }

  // Trường hợp quán và khách quá gần (< 20m)
  if (haversineMeters(originLat, originLng, destLat, destLng) < 20) {
    return buildFallbackRoute(originLat, originLng, destLat, destLng, 10);
  }

  const url = `${config.osrmUrl}/route/v1/driving/${originLng},${originLat};${destLng},${destLat}`;
  try {
    const { data } = await axios.get(url, {
      params: {
        overview: 'full',
        geometries: 'geojson',
      },
      headers: {
        Accept: 'application/json',
        'User-Agent': USER_AGENT,
      },
      timeout: 7000,
    });

    const route = data?.routes?.[0];
    const rawCoords = route?.geometry?.coordinates;
    if (!Array.isArray(rawCoords) || rawCoords.length < 2) {
      throw new Error('OSRM returned empty geometry');
    }

    const coordinates = rawCoords
      .filter((p) => Array.isArray(p) && p.length >= 2 && Number.isFinite(p[0]) && Number.isFinite(p[1]))
      .map(([lng, lat]) => [Number(lat.toFixed(6)), Number(lng.toFixed(6))]);

    if (coordinates.length < 2) {
      throw new Error('OSRM geometry has fewer than 2 valid points');
    }

    // Gắn thêm điểm đầu/cuối chính xác nếu OSRM snap ra mặt đường cách xa điểm ghim > 10m
    // giúp giả lập kết thúc đúng vị trí khách hàng (hợp lệ với geofence)
    const first = coordinates[0];
    if (haversineMeters(originLat, originLng, first[0], first[1]) > 10) {
      coordinates.unshift([Number(originLat.toFixed(6)), Number(originLng.toFixed(6))]);
    }
    const last = coordinates[coordinates.length - 1];
    if (haversineMeters(destLat, destLng, last[0], last[1]) > 10) {
      coordinates.push([Number(destLat.toFixed(6)), Number(destLng.toFixed(6))]);
    }

    const distanceMeters = Math.max(1, Math.round(Number(route.distance) || haversineMeters(originLat, originLng, destLat, destLng)));
    const durationSeconds = Math.max(30, Math.round(Number(route.duration) || distanceMeters / DEFAULT_SPEED_MPS));

    return {
      coordinates,
      distanceMeters,
      durationSeconds,
      provider: 'osrm',
    };
  } catch (err) {
    console.warn(`[routing] OSRM failed (${err.message}), using straight-line fallback`);
    return buildFallbackRoute(originLat, originLng, destLat, destLng);
  }
}

/**
 * Lấy lộ trình đã cache trong DB, hoặc tính mới qua OSRM rồi lưu cache.
 */
async function ensureDeliveryRoute(delivery, dbPool) {
  if (!delivery) return null;

  if (Array.isArray(delivery.route_geometry) && delivery.route_geometry.length >= 2) {
    return {
      coordinates: delivery.route_geometry,
      distanceMeters: delivery.route_distance_m ?? null,
      durationSeconds: delivery.route_duration_s ?? null,
      provider: 'cached',
    };
  }

  const originLat = delivery.restaurant_lat != null ? Number(delivery.restaurant_lat) : null;
  const originLng = delivery.restaurant_lng != null ? Number(delivery.restaurant_lng) : null;
  const destLat = delivery.customer_lat != null ? Number(delivery.customer_lat) : null;
  const destLng = delivery.customer_lng != null ? Number(delivery.customer_lng) : null;

  if (!isValidCoord(originLat, originLng) || !isValidCoord(destLat, destLng)) {
    return null;
  }

  const key = String(delivery.id);
  if (inFlightRoutes.has(key)) {
    return inFlightRoutes.get(key);
  }

  const promise = (async () => {
    const route = await fetchDrivingRoute(originLat, originLng, destLat, destLng);
    if (!route) return null;
    try {
      await dbPool.query(
        `UPDATE deliveries
         SET route_geometry = $1::jsonb,
             route_distance_m = $2,
             route_duration_s = $3,
             updated_at = CURRENT_TIMESTAMP
         WHERE id = $4`,
        [JSON.stringify(route.coordinates), route.distanceMeters, route.durationSeconds, delivery.id]
      );
    } catch (err) {
      console.warn(`[routing] Failed to cache route for delivery #${delivery.id}:`, err.message);
    }
    return route;
  })().finally(() => {
    inFlightRoutes.delete(key);
  });

  inFlightRoutes.set(key, promise);
  return promise;
}

/**
 * Chiếu vị trí hiện tại của shipper lên polyline để tính quãng đường còn lại, % tiến độ và ETA.
 */
function computeProgressAlongRoute(routeCoords, lat, lng, destLat, destLng, totalDistanceM, totalDurationS) {
  const straightToDest =
    isValidCoord(lat, lng) && isValidCoord(destLat, destLng)
      ? haversineMeters(lat, lng, destLat, destLng)
      : null;

  if (!isValidCoord(lat, lng)) {
    return {
      remainingMeters: totalDistanceM ?? null,
      etaSeconds: totalDurationS ?? null,
      progress: 0,
      distanceToCustomerMeters: straightToDest != null ? Math.round(straightToDest) : null,
    };
  }

  if (!Array.isArray(routeCoords) || routeCoords.length < 2) {
    const remaining = straightToDest != null ? Math.round(straightToDest) : null;
    return {
      remainingMeters: remaining,
      etaSeconds: remaining != null ? Math.round(remaining / DEFAULT_SPEED_MPS) : null,
      progress: 0,
      distanceToCustomerMeters: remaining,
    };
  }

  // Tính khoảng cách tích luỹ dọc tuyến
  const cumDist = [0];
  for (let i = 1; i < routeCoords.length; i++) {
    const seg = haversineMeters(
      routeCoords[i - 1][0],
      routeCoords[i - 1][1],
      routeCoords[i][0],
      routeCoords[i][1]
    );
    cumDist.push(cumDist[i - 1] + seg);
  }
  const routeLen = cumDist[cumDist.length - 1] || 1;

  // Tìm điểm chiếu gần nhất trên các đoạn [A, B] (xấp xỉ phẳng cục bộ)
  const cosLat = Math.cos(toRad(lat));
  let bestDist = Infinity;
  let bestAlong = 0;

  for (let i = 0; i < routeCoords.length - 1; i++) {
    const [aLat, aLng] = routeCoords[i];
    const [bLat, bLng] = routeCoords[i + 1];

    const ax = (aLng - lng) * cosLat;
    const ay = aLat - lat;
    const bx = (bLng - lng) * cosLat;
    const by = bLat - lat;

    const abx = bx - ax;
    const aby = by - ay;
    const abLenSq = abx * abx + aby * aby;

    let t = 0;
    if (abLenSq > 1e-16) {
      t = Math.max(0, Math.min(1, -(ax * abx + ay * aby) / abLenSq));
    }

    const projLat = aLat + (bLat - aLat) * t;
    const projLng = aLng + (bLng - aLng) * t;
    const d = haversineMeters(lat, lng, projLat, projLng);

    if (d < bestDist) {
      bestDist = d;
      const segLen = cumDist[i + 1] - cumDist[i];
      bestAlong = cumDist[i] + segLen * t;
    }
  }

  const remainingAlong = Math.max(0, routeLen - bestAlong);
  // Nếu shipper đứng rất gần đích (< 15m), coi như đã hoàn tất 100%
  const arrived = straightToDest != null && straightToDest <= 15;
  const remainingMeters = arrived ? 0 : Math.round(remainingAlong);
  const progress = arrived ? 1 : Math.max(0, Math.min(1, bestAlong / routeLen));

  let etaSeconds;
  if (arrived) {
    etaSeconds = 0;
  } else if (totalDurationS && totalDurationS > 0) {
    etaSeconds = Math.max(10, Math.round(totalDurationS * (1 - progress)));
  } else {
    etaSeconds = Math.round(remainingMeters / DEFAULT_SPEED_MPS);
  }

  return {
    remainingMeters,
    etaSeconds,
    progress: Number(progress.toFixed(4)),
    distanceToCustomerMeters: straightToDest != null ? Math.round(straightToDest) : remainingMeters,
  };
}

function formatDistanceLabel(meters) {
  if (meters >= 1000) {
    return `${(meters / 1000).toFixed(2)} km`;
  }
  return `${Math.round(meters)} m`;
}

module.exports = {
  isValidCoord,
  haversineMeters,
  computeBearing,
  buildFallbackRoute,
  fetchDrivingRoute,
  ensureDeliveryRoute,
  computeProgressAlongRoute,
  formatDistanceLabel,
};
