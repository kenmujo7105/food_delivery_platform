const EARTH_RADIUS_M = 6371000;

function toRad(deg: number): number {
  return (deg * Math.PI) / 180;
}

function toDeg(rad: number): number {
  return (rad * 180) / Math.PI;
}

export function haversineMeters(lat1: number, lng1: number, lat2: number, lng2: number): number {
  const dLat = toRad(lat2 - lat1);
  const dLng = toRad(lng2 - lng1);
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLng / 2) * Math.sin(dLng / 2);
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return EARTH_RADIUS_M * c;
}

export function computeBearing(lat1: number, lng1: number, lat2: number, lng2: number): number {
  const phi1 = toRad(lat1);
  const phi2 = toRad(lat2);
  const dLambda = toRad(lng2 - lng1);
  const y = Math.sin(dLambda) * Math.cos(phi2);
  const x = Math.cos(phi1) * Math.sin(phi2) - Math.sin(phi1) * Math.cos(phi2) * Math.cos(dLambda);
  return (toDeg(Math.atan2(y, x)) + 360) % 360;
}

/**
 * Chia đều polyline theo độ dài cung thành đúng `steps + 1` điểm (từ điểm đầu tới đúng điểm cuối).
 * VD: steps = 20, mỗi 1 giây đi 1 điểm -> cả chuyến kéo dài ~20 giây đúng theo con đường thật.
 */
export function resampleRoute(route: [number, number][], steps = 20): [number, number][] {
  if (route.length === 0) return [];
  if (route.length === 1 || steps <= 1) return [route[0], route[route.length - 1]];

  const cumDist: number[] = [0];
  for (let i = 1; i < route.length; i++) {
    const seg = haversineMeters(route[i - 1][0], route[i - 1][1], route[i][0], route[i][1]);
    cumDist.push(cumDist[i - 1] + seg);
  }

  const totalLen = cumDist[cumDist.length - 1];
  if (totalLen <= 0) {
    return [route[0], route[route.length - 1]];
  }

  const result: [number, number][] = [route[0]];
  let segIdx = 0;

  for (let k = 1; k < steps; k++) {
    const targetDist = (totalLen * k) / steps;
    while (segIdx < cumDist.length - 2 && cumDist[segIdx + 1] < targetDist) {
      segIdx++;
    }
    const segStart = cumDist[segIdx];
    const segEnd = cumDist[segIdx + 1];
    const ratio = segEnd > segStart ? (targetDist - segStart) / (segEnd - segStart) : 0;
    const [aLat, aLng] = route[segIdx];
    const [bLat, bLng] = route[segIdx + 1];
    result.push([
      Number((aLat + (bLat - aLat) * ratio).toFixed(6)),
      Number((aLng + (bLng - aLng) * ratio).toFixed(6)),
    ]);
  }

  result.push(route[route.length - 1]);
  return result;
}

/**
 * Tách polyline tại vị trí hiện tại của shipper thành 2 đoạn: đã đi (màu xám) và còn lại (màu cam).
 */
export function splitRouteAtPosition(
  route: [number, number][],
  pos: [number, number],
): { traveled: [number, number][]; remaining: [number, number][] } {
  if (route.length < 2) {
    return { traveled: [], remaining: route };
  }

  const [lat, lng] = pos;
  const cosLat = Math.cos(toRad(lat));
  let bestDist = Infinity;
  let bestSeg = 0;
  let bestProj: [number, number] = route[0];

  for (let i = 0; i < route.length - 1; i++) {
    const [aLat, aLng] = route[i];
    const [bLat, bLng] = route[i + 1];

    const ax = (aLng - lng) * cosLat;
    const ay = aLat - lat;
    const bx = (bLng - lng) * cosLat;
    const by = bLat - lat;

    const abx = bx - ax;
    const aby = by - ay;
    const abLenSq = abx * abx + aby * aby;
    const t = abLenSq > 1e-16 ? Math.max(0, Math.min(1, -(ax * abx + ay * aby) / abLenSq)) : 0;

    const projLat = aLat + (bLat - aLat) * t;
    const projLng = aLng + (bLng - aLng) * t;
    const d = haversineMeters(lat, lng, projLat, projLng);
    if (d < bestDist) {
      bestDist = d;
      bestSeg = i;
      bestProj = [projLat, projLng];
    }
  }

  const traveled = [...route.slice(0, bestSeg + 1), bestProj];
  const remaining = [bestProj, ...route.slice(bestSeg + 1)];
  return { traveled, remaining };
}

export function formatDistance(meters?: number | null): string {
  if (meters == null || !Number.isFinite(meters)) return '—';
  if (meters <= 20) return 'Đã tới nơi';
  if (meters >= 1000) return `${(meters / 1000).toFixed(1)} km`;
  return `${Math.round(meters)} m`;
}

export function formatEta(seconds?: number | null): string {
  if (seconds == null || !Number.isFinite(seconds)) return 'Đang tính...';
  if (seconds <= 15) return 'Đã tới nơi';
  if (seconds < 60) return '< 1 phút';
  const mins = Math.ceil(seconds / 60);
  return `~${mins} phút`;
}
