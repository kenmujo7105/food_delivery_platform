import { useEffect, useRef } from 'react';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import { Maximize2 } from 'lucide-react';
import { cn } from '@/lib/format';
import { splitRouteAtPosition } from '@/lib/geo';
import { DEFAULT_HCM_CENTER } from '@/lib/maps';

export interface TrackingPoint {
  lat?: number | null;
  lng?: number | null;
  name?: string | null;
  address?: string | null;
}

export interface TrackingShipperPoint {
  lat: number;
  lng: number;
  heading?: number | null;
  source?: string;
  updatedAt?: string | null;
}

interface LiveTrackingMapProps {
  restaurant?: TrackingPoint | null;
  customer?: TrackingPoint | null;
  shipper?: TrackingShipperPoint | null;
  route?: [number, number][] | null;
  geofenceMeters?: number;
  showGeofenceCircle?: boolean;
  heightClassName?: string;
  className?: string;
  animationDurationMs?: number;
}

function isCoord(lat?: number | null, lng?: number | null): lat is number {
  return typeof lat === 'number' && typeof lng === 'number' && Number.isFinite(lat) && Number.isFinite(lng);
}

function createRestaurantIcon() {
  return L.divIcon({
    className: 'foodfast-track-marker',
    html: `
      <div style="position:relative;display:flex;align-items:center;justify-content:center;width:34px;height:34px;border-radius:9999px;background:#EE4D2D;border:2.5px solid #FFFFFF;box-shadow:0 3px 10px rgba(238,77,45,0.45);color:#FFFFFF;">
        <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round">
          <path d="m2 7 4.41-4.41A2 2 0 0 1 7.83 2h8.34a2 2 0 0 1 1.42.59L22 7"/>
          <path d="M4 12v8a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-8"/>
          <path d="M15 22v-4a2 2 0 0 0-2-2h-2a2 2 0 0 0-2 2v4"/>
          <path d="M2 7h20"/>
        </svg>
      </div>`,
    iconSize: [34, 34],
    iconAnchor: [17, 17],
  });
}

function createCustomerIcon() {
  return L.divIcon({
    className: 'foodfast-track-marker',
    html: `
      <div style="position:relative;display:flex;align-items:center;justify-content:center;width:34px;height:34px;border-radius:9999px;background:#059669;border:2.5px solid #FFFFFF;box-shadow:0 3px 10px rgba(5,150,105,0.45);color:#FFFFFF;">
        <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.3" stroke-linecap="round" stroke-linejoin="round">
          <path d="M20 10c0 6-8 12-8 12s-8-6-8-12a8 8 0 0 1 16 0Z"/>
          <circle cx="12" cy="10" r="3"/>
        </svg>
      </div>`,
    iconSize: [34, 34],
    iconAnchor: [17, 17],
  });
}

function createShipperIcon(heading = 0) {
  return L.divIcon({
    className: 'foodfast-shipper-marker',
    html: `
      <div style="position:relative;width:44px;height:44px;display:flex;align-items:center;justify-content:center;">
        <span style="position:absolute;inset:2px;border-radius:9999px;background:rgba(238,77,45,0.22);animation:ping 1.8s cubic-bezier(0,0,0.2,1) infinite;"></span>
        <div class="shipper-heading-ring" style="position:absolute;inset:0;transform:rotate(${heading}deg);transition:transform 0.35s ease;pointer-events:none;">
          <div style="position:absolute;top:-3px;left:50%;transform:translateX(-50%);width:0;height:0;border-left:5px solid transparent;border-right:5px solid transparent;border-bottom:8px solid #111827;"></div>
        </div>
        <div style="position:relative;width:34px;height:34px;border-radius:9999px;background:#111827;border:2.5px solid #FFFFFF;box-shadow:0 4px 12px rgba(17,24,39,0.45);display:flex;align-items:center;justify-content:center;font-size:17px;line-height:1;">
          🛵
        </div>
      </div>`,
    iconSize: [44, 44],
    iconAnchor: [22, 22],
  });
}

export function LiveTrackingMap({
  restaurant,
  customer,
  shipper,
  route,
  geofenceMeters = 150,
  showGeofenceCircle = false,
  heightClassName = 'h-72',
  className,
  animationDurationMs = 1100,
}: LiveTrackingMapProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<L.Map | null>(null);
  const restaurantMarkerRef = useRef<L.Marker | null>(null);
  const customerMarkerRef = useRef<L.Marker | null>(null);
  const geofenceCircleRef = useRef<L.Circle | null>(null);
  const shipperMarkerRef = useRef<L.Marker | null>(null);
  const remainingLineRef = useRef<L.Polyline | null>(null);
  const traveledLineRef = useRef<L.Polyline | null>(null);

  const renderedPosRef = useRef<[number, number] | null>(null);
  const routeRef = useRef<[number, number][] | null>(route || null);
  const rafRef = useRef<number | null>(null);
  const hasFittedRef = useRef(false);

  routeRef.current = route || null;

  const fitAllBounds = () => {
    const map = mapRef.current;
    if (!map) return;
    const pts: L.LatLngExpression[] = [];
    if (route && route.length >= 2) {
      for (const p of route) pts.push(p);
    }
    if (isCoord(restaurant?.lat, restaurant?.lng)) {
      pts.push([restaurant!.lat!, restaurant!.lng!]);
    }
    if (isCoord(customer?.lat, customer?.lng)) {
      pts.push([customer!.lat!, customer!.lng!]);
    }
    if (shipper && isCoord(shipper.lat, shipper.lng)) {
      pts.push([shipper.lat, shipper.lng]);
    }

    if (pts.length >= 2) {
      map.fitBounds(L.latLngBounds(pts), { padding: [36, 36], maxZoom: 16, animate: true });
      hasFittedRef.current = true;
    } else if (pts.length === 1) {
      map.setView(pts[0], 15, { animate: true });
      hasFittedRef.current = true;
    }
  };

  // Khởi tạo Leaflet Map 1 lần
  useEffect(() => {
    if (!containerRef.current || mapRef.current) return;

    const initialCenter: [number, number] = isCoord(shipper?.lat, shipper?.lng)
      ? [shipper!.lat, shipper!.lng]
      : isCoord(restaurant?.lat, restaurant?.lng)
        ? [restaurant!.lat!, restaurant!.lng!]
        : isCoord(customer?.lat, customer?.lng)
          ? [customer!.lat!, customer!.lng!]
          : [DEFAULT_HCM_CENTER.lat, DEFAULT_HCM_CENTER.lng];

    const map = L.map(containerRef.current, {
      center: initialCenter,
      zoom: 14,
      zoomControl: true,
      scrollWheelZoom: false,
    });

    L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
      attribution: '&copy; OpenStreetMap',
      maxZoom: 19,
    }).addTo(map);

    mapRef.current = map;
    const resizeTimer = window.setTimeout(() => map.invalidateSize(), 150);

    return () => {
      window.clearTimeout(resizeTimer);
      if (rafRef.current != null) cancelAnimationFrame(rafRef.current);
      map.remove();
      mapRef.current = null;
      restaurantMarkerRef.current = null;
      customerMarkerRef.current = null;
      geofenceCircleRef.current = null;
      shipperMarkerRef.current = null;
      remainingLineRef.current = null;
      traveledLineRef.current = null;
      renderedPosRef.current = null;
      hasFittedRef.current = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Cập nhật marker quán, khách, vòng geofence và tuyến đường nền
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;

    if (isCoord(restaurant?.lat, restaurant?.lng)) {
      const pos: [number, number] = [restaurant!.lat!, restaurant!.lng!];
      if (!restaurantMarkerRef.current) {
        restaurantMarkerRef.current = L.marker(pos, { icon: createRestaurantIcon(), zIndexOffset: 200 })
          .bindTooltip(`🏪 ${restaurant?.name || 'Nhà hàng'}`, { direction: 'top', offset: [0, -14] })
          .addTo(map);
      } else {
        restaurantMarkerRef.current.setLatLng(pos);
      }
    }

    if (isCoord(customer?.lat, customer?.lng)) {
      const pos: [number, number] = [customer!.lat!, customer!.lng!];
      if (!customerMarkerRef.current) {
        customerMarkerRef.current = L.marker(pos, { icon: createCustomerIcon(), zIndexOffset: 200 })
          .bindTooltip('📍 Điểm giao hàng', { direction: 'top', offset: [0, -14] })
          .addTo(map);
      } else {
        customerMarkerRef.current.setLatLng(pos);
      }

      if (showGeofenceCircle && geofenceMeters > 0) {
        if (!geofenceCircleRef.current) {
          geofenceCircleRef.current = L.circle(pos, {
            radius: geofenceMeters,
            color: '#059669',
            weight: 1.5,
            dashArray: '4, 4',
            fillColor: '#10B981',
            fillOpacity: 0.12,
          }).addTo(map);
        } else {
          geofenceCircleRef.current.setLatLng(pos).setRadius(geofenceMeters);
        }
      } else if (geofenceCircleRef.current) {
        geofenceCircleRef.current.remove();
        geofenceCircleRef.current = null;
      }
    }

    // Vẽ đường tuyến
    if (route && route.length >= 2) {
      const activePos = renderedPosRef.current || (shipper ? [shipper.lat, shipper.lng] as [number, number] : null);
      const segments = activePos ? splitRouteAtPosition(route, activePos) : { traveled: [], remaining: route };

      if (!traveledLineRef.current) {
        traveledLineRef.current = L.polyline(segments.traveled, {
          color: '#94A3B8',
          weight: 4,
          opacity: 0.75,
          dashArray: '6, 6',
        }).addTo(map);
      } else {
        traveledLineRef.current.setLatLngs(segments.traveled);
      }

      if (!remainingLineRef.current) {
        remainingLineRef.current = L.polyline(segments.remaining, {
          color: '#EE4D2D',
          weight: 5,
          opacity: 0.9,
          lineJoin: 'round',
        }).addTo(map);
      } else {
        remainingLineRef.current.setLatLngs(segments.remaining);
      }
    }

    if (!hasFittedRef.current) {
      fitAllBounds();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [
    restaurant?.lat,
    restaurant?.lng,
    restaurant?.name,
    customer?.lat,
    customer?.lng,
    route,
    geofenceMeters,
    showGeofenceCircle,
  ]);

  // Nội suy mượt marker Shipper mỗi khi tọa độ mới tới
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !shipper || !isCoord(shipper.lat, shipper.lng)) return;

    const target: [number, number] = [shipper.lat, shipper.lng];
    const heading = typeof shipper.heading === 'number' && Number.isFinite(shipper.heading) ? shipper.heading : 0;

    if (!shipperMarkerRef.current) {
      shipperMarkerRef.current = L.marker(target, {
        icon: createShipperIcon(heading),
        zIndexOffset: 500,
      })
        .bindTooltip('🛵 Shipper đang giao', { direction: 'top', offset: [0, -18] })
        .addTo(map);
      renderedPosRef.current = target;
      if (routeRef.current && routeRef.current.length >= 2) {
        const seg = splitRouteAtPosition(routeRef.current, target);
        traveledLineRef.current?.setLatLngs(seg.traveled);
        remainingLineRef.current?.setLatLngs(seg.remaining);
      }
      if (!hasFittedRef.current) {
        fitAllBounds();
      }
      return;
    }

    // Xoay mũi tên hướng di chuyển mà không recreate DOM marker
    const markerEl = shipperMarkerRef.current.getElement();
    const ringEl = markerEl?.querySelector('.shipper-heading-ring') as HTMLElement | null;
    if (ringEl) {
      ringEl.style.transform = `rotate(${heading}deg)`;
    }

    const from = renderedPosRef.current || target;
    if (Math.abs(from[0] - target[0]) < 1e-7 && Math.abs(from[1] - target[1]) < 1e-7) {
      return;
    }

    if (rafRef.current != null) {
      cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }

    const startTime = performance.now();
    const duration = Math.max(250, animationDurationMs);

    const step = (now: number) => {
      const rawT = Math.min(1, (now - startTime) / duration);
      // easeOutCubic nhẹ để chuyển động tự nhiên
      const t = 1 - Math.pow(1 - rawT, 3);
      const curLat = from[0] + (target[0] - from[0]) * t;
      const curLng = from[1] + (target[1] - from[1]) * t;
      const cur: [number, number] = [curLat, curLng];

      shipperMarkerRef.current?.setLatLng(cur);
      renderedPosRef.current = cur;

      if (routeRef.current && routeRef.current.length >= 2) {
        const seg = splitRouteAtPosition(routeRef.current, cur);
        traveledLineRef.current?.setLatLngs(seg.traveled);
        remainingLineRef.current?.setLatLngs(seg.remaining);
      }

      if (rawT < 1) {
        rafRef.current = requestAnimationFrame(step);
      } else {
        rafRef.current = null;
      }
    };

    rafRef.current = requestAnimationFrame(step);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [shipper?.lat, shipper?.lng, shipper?.heading, animationDurationMs]);

  return (
    <div className={cn('relative w-full overflow-hidden rounded-2xl border border-gray-200 bg-gray-100', heightClassName, className)}>
      <div ref={containerRef} className="h-full w-full z-0" />
      <button
        type="button"
        onClick={fitAllBounds}
        title="Căn giữa toàn bộ lộ trình"
        className="absolute top-2.5 right-2.5 z-[400] inline-flex items-center gap-1 rounded-lg bg-white/95 px-2.5 py-1.5 text-[11px] font-bold text-gray-700 shadow-sm border border-gray-200 hover:text-[#EE4D2D] hover:border-[#EE4D2D] transition"
      >
        <Maximize2 className="h-3.5 w-3.5" />
        Căn giữa
      </button>
      <div className="absolute bottom-2 left-2 z-[400] flex items-center gap-2 rounded-lg bg-white/92 backdrop-blur-xs px-2.5 py-1 text-[10px] font-semibold text-gray-700 shadow-xs border border-gray-200/80 pointer-events-none">
        <span className="inline-flex items-center gap-1">
          <span className="h-2 w-2 rounded-full bg-[#EE4D2D]" /> Quán
        </span>
        <span className="inline-flex items-center gap-1">
          <span className="h-2 w-2 rounded-full bg-gray-900" /> Shipper
        </span>
        <span className="inline-flex items-center gap-1">
          <span className="h-2 w-2 rounded-full bg-emerald-600" /> Khách
        </span>
      </div>
    </div>
  );
}
