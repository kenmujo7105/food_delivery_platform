const express = require('express');
const { z } = require('zod');
const { validate } = require('../middleware');

const router = express.Router();

const USER_AGENT = 'FoodFast-Delivery-Platform/1.0 (https://github.com/kenmujo7105/food_delivery_platform)';
const CACHE_TTL_MS = 10 * 60 * 1000;
const MAX_CACHE_ENTRIES = 500;
const cache = new Map();

function getCached(key) {
  const entry = cache.get(key);
  if (!entry) return null;
  if (Date.now() > entry.expiresAt) {
    cache.delete(key);
    return null;
  }
  return entry.value;
}

function setCached(key, value) {
  if (cache.size >= MAX_CACHE_ENTRIES) {
    const firstKey = cache.keys().next().value;
    if (firstKey !== undefined) cache.delete(firstKey);
  }
  cache.set(key, { value, expiresAt: Date.now() + CACHE_TTL_MS });
}

function formatPhotonAddress(props = {}) {
  const streetLine = [props.housenumber, props.street].filter(Boolean).join(' ').trim();
  const parts = [
    props.name && props.name !== streetLine ? props.name : null,
    streetLine || null,
    props.district || props.locality || null,
    props.city || props.county || null,
    props.state || null,
    props.country || null,
  ].filter(Boolean);

  // Loại bỏ phần trùng nhau liên tiếp
  const deduped = [];
  for (const p of parts) {
    if (!deduped.some((x) => x.toLowerCase() === String(p).toLowerCase())) {
      deduped.push(String(p));
    }
  }
  return deduped.join(', ');
}

async function fetchJson(url) {
  const res = await fetch(url, {
    headers: {
      Accept: 'application/json',
      'Accept-Language': 'vi,en;q=0.8',
      'User-Agent': USER_AGENT,
    },
    signal: AbortSignal.timeout(7000),
  });
  if (!res.ok) {
    throw new Error(`HTTP ${res.status}`);
  }
  return res.json();
}

async function searchNominatim(q, limit) {
  const params = new URLSearchParams({
    q,
    format: 'jsonv2',
    addressdetails: '1',
    countrycodes: 'vn',
    'accept-language': 'vi',
    limit: String(limit),
  });
  const data = await fetchJson(`https://nominatim.openstreetmap.org/search?${params.toString()}`);
  if (!Array.isArray(data)) return [];
  return data
    .map((item) => ({
      placeId: item.osm_type && item.osm_id ? `osm:${item.osm_type}:${item.osm_id}` : String(item.place_id || ''),
      shortName: item.name || item.display_name?.split(',')[0]?.trim() || q,
      formattedAddress: item.display_name,
      latitude: Number(item.lat),
      longitude: Number(item.lon),
    }))
    .filter((x) => Number.isFinite(x.latitude) && Number.isFinite(x.longitude) && x.formattedAddress);
}

async function searchPhoton(q, limit) {
  const params = new URLSearchParams({
    q,
    limit: String(limit),
    lat: '10.7769',
    lon: '106.7009',
  });
  const data = await fetchJson(`https://photon.komoot.io/api/?${params.toString()}`);
  const features = Array.isArray(data?.features) ? data.features : [];
  return features
    .map((f) => {
      const [lon, lat] = f.geometry?.coordinates || [];
      const props = f.properties || {};
      const formattedAddress = formatPhotonAddress(props);
      return {
        placeId: props.osm_type && props.osm_id ? `osm:${props.osm_type}:${props.osm_id}` : null,
        shortName: props.name || props.street || formattedAddress.split(',')[0]?.trim() || q,
        formattedAddress,
        latitude: Number(lat),
        longitude: Number(lon),
      };
    })
    .filter((x) => Number.isFinite(x.latitude) && Number.isFinite(x.longitude) && x.formattedAddress);
}

async function reverseNominatim(lat, lng) {
  const params = new URLSearchParams({
    lat: String(lat),
    lon: String(lng),
    format: 'jsonv2',
    addressdetails: '1',
    'accept-language': 'vi',
    zoom: '18',
  });
  const data = await fetchJson(`https://nominatim.openstreetmap.org/reverse?${params.toString()}`);
  if (!data || data.error || !data.display_name) return null;
  return {
    placeId: data.osm_type && data.osm_id ? `osm:${data.osm_type}:${data.osm_id}` : String(data.place_id || ''),
    formattedAddress: data.display_name,
    latitude: Number(lat),
    longitude: Number(lng),
  };
}

async function reversePhoton(lat, lng) {
  const params = new URLSearchParams({ lat: String(lat), lon: String(lng) });
  const data = await fetchJson(`https://photon.komoot.io/reverse?${params.toString()}`);
  const first = data?.features?.[0];
  if (!first) return null;
  const props = first.properties || {};
  const formattedAddress = formatPhotonAddress(props);
  if (!formattedAddress) return null;
  return {
    placeId: props.osm_type && props.osm_id ? `osm:${props.osm_type}:${props.osm_id}` : null,
    formattedAddress,
    latitude: Number(lat),
    longitude: Number(lng),
  };
}

const searchSchema = z.object({
  q: z.string().trim().min(2, 'Nhập tối thiểu 2 ký tự để tìm kiếm').max(200),
  limit: z.coerce.number().int().min(1).max(10).default(6),
});

const reverseSchema = z.object({
  lat: z.coerce.number().finite().min(-90).max(90),
  lng: z.coerce.number().finite().min(-180).max(180),
});

// ───────────── Tìm kiếm địa chỉ (OpenStreetMap Nominatim + Photon fallback) ─────────────
router.get('/search', validate(searchSchema, 'query'), async (req, res) => {
  const { q, limit } = req.validated;
  const cacheKey = `search:${q.toLowerCase()}:${limit}`;
  const cached = getCached(cacheKey);
  if (cached) {
    return res.json(cached);
  }

  let results = [];
  try {
    results = await searchNominatim(q, limit);
  } catch (err) {
    console.warn('[maps] Nominatim search failed, falling back to Photon:', err.message);
  }

  if (results.length === 0) {
    try {
      results = await searchPhoton(q, limit);
    } catch (err) {
      console.warn('[maps] Photon search also failed:', err.message);
    }
  }

  if (results.length > 0) {
    setCached(cacheKey, results);
  }
  res.json(results);
});

// ───────────── Đổi toạ độ sang địa chỉ tiếng Việt (Reverse Geocoding) ─────────────
router.get('/reverse', validate(reverseSchema, 'query'), async (req, res) => {
  const { lat, lng } = req.validated;
  const cacheKey = `reverse:${lat.toFixed(5)},${lng.toFixed(5)}`;
  const cached = getCached(cacheKey);
  if (cached) {
    return res.json(cached);
  }

  let result = null;
  try {
    result = await reverseNominatim(lat, lng);
  } catch (err) {
    console.warn('[maps] Nominatim reverse failed, falling back to Photon:', err.message);
  }

  if (!result) {
    try {
      result = await reversePhoton(lat, lng);
    } catch (err) {
      console.warn('[maps] Photon reverse also failed:', err.message);
    }
  }

  if (!result) {
    result = {
      placeId: null,
      formattedAddress: `Vị trí bản đồ (${lat.toFixed(5)}, ${lng.toFixed(5)})`,
      latitude: Number(lat),
      longitude: Number(lng),
    };
  } else {
    setCached(cacheKey, result);
  }

  res.json(result);
});

module.exports = router;
