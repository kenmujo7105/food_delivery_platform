// Singleton loader cho Google Maps JavaScript API + helper tạo link mở Google Maps

let mapsPromise: Promise<any> | null = null;
let loadedApiKey: string | null = null;

export const DEFAULT_HCM_CENTER = { lat: 10.7769, lng: 106.7009 };

export function loadGoogleMaps(apiKey: string): Promise<any> {
  if (typeof window === 'undefined') return Promise.resolve(null);
  const w = window as any;
  if (w.google?.maps?.places && loadedApiKey === apiKey) {
    return Promise.resolve(w.google.maps);
  }
  if (mapsPromise && loadedApiKey === apiKey) {
    return mapsPromise;
  }

  loadedApiKey = apiKey;
  mapsPromise = new Promise((resolve, reject) => {
    const existing = document.querySelector<HTMLScriptElement>('script[data-foodfast-gmaps="true"]');
    if (existing) {
      if (w.google?.maps?.places) {
        resolve(w.google.maps);
        return;
      }
      existing.addEventListener('load', () => resolve(w.google?.maps), { once: true });
      existing.addEventListener('error', () => reject(new Error('Không thể tải Google Maps SDK')), { once: true });
      return;
    }

    const script = document.createElement('script');
    script.dataset.foodfastGmaps = 'true';
    script.src = `https://maps.googleapis.com/maps/api/js?key=${encodeURIComponent(apiKey)}&libraries=places&language=vi&region=VN`;
    script.async = true;
    script.defer = true;
    script.onload = () => {
      if (w.google?.maps) {
        resolve(w.google.maps);
      } else {
        mapsPromise = null;
        reject(new Error('Google Maps không khởi tạo được. Vui lòng kiểm tra GOOGLE_MAPS_API_KEY.'));
      }
    };
    script.onerror = () => {
      mapsPromise = null;
      reject(new Error('Không thể tải Google Maps SDK. Kiểm tra kết nối mạng hoặc API Key.'));
    };
    document.head.appendChild(script);
  });

  return mapsPromise;
}

export function buildGoogleMapsPlaceUrl(opts: {
  lat?: number | null;
  lng?: number | null;
  address?: string | null;
}): string {
  if (typeof opts.lat === 'number' && typeof opts.lng === 'number' && Number.isFinite(opts.lat) && Number.isFinite(opts.lng)) {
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
