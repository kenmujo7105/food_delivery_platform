import { Linking } from 'react-native';

export function buildGoogleMapsPlaceUrl(opts: {
  lat?: number | null;
  lng?: number | null;
  address?: string | null;
}): string {
  if (
    typeof opts.lat === 'number' &&
    typeof opts.lng === 'number' &&
    Number.isFinite(opts.lat) &&
    Number.isFinite(opts.lng)
  ) {
    return `https://www.google.com/maps/search/?api=1&query=${opts.lat},${opts.lng}`;
  }
  const q = encodeURIComponent(opts.address || 'TP. Hồ Chí Minh');
  return `https://www.google.com/maps/search/?api=1&query=${q}`;
}

export function buildGoogleMapsDirectionsUrl(opts: {
  originLat?: number | null;
  originLng?: number | null;
  originAddress?: string | null;
  destLat?: number | null;
  destLng?: number | null;
  destAddress?: string | null;
}): string {
  const params = new URLSearchParams({ api: '1', travelmode: 'driving' });
  if (typeof opts.originLat === 'number' && typeof opts.originLng === 'number') {
    params.set('origin', `${opts.originLat},${opts.originLng}`);
  } else if (opts.originAddress) {
    params.set('origin', opts.originAddress);
  }
  if (typeof opts.destLat === 'number' && typeof opts.destLng === 'number') {
    params.set('destination', `${opts.destLat},${opts.destLng}`);
  } else if (opts.destAddress) {
    params.set('destination', opts.destAddress);
  }
  return `https://www.google.com/maps/dir/?${params.toString()}`;
}

export async function openGoogleMapsUrl(url: string): Promise<void> {
  try {
    await Linking.openURL(url);
  } catch {
    /* ignore */
  }
}
