import { useCallback, useEffect, useRef, useState } from 'react';
import { api } from '@/lib/api-client';

export interface GpsTrackerState {
  activeDeliveryId: number | null;
  active: boolean;
  lastPosition: { lat: number; lng: number; heading: number | null; updatedAt: string } | null;
  distanceToCustomerMeters: number | null;
  withinGeofence: boolean;
  error: string | null;
}

interface UseGpsTrackerOptions {
  throttleMs?: number;
  onError?: (message: string) => void;
}

export function useGpsTracker(options: UseGpsTrackerOptions = {}) {
  const { throttleMs = 3000, onError } = options;

  const [state, setState] = useState<GpsTrackerState>({
    activeDeliveryId: null,
    active: false,
    lastPosition: null,
    distanceToCustomerMeters: null,
    withinGeofence: false,
    error: null,
  });

  const watchIdRef = useRef<number | null>(null);
  const lastSentAtRef = useRef(0);
  const deliveryIdRef = useRef<number | null>(null);
  const onErrorRef = useRef(onError);
  onErrorRef.current = onError;

  const stop = useCallback(() => {
    if (watchIdRef.current != null && typeof navigator !== 'undefined' && navigator.geolocation) {
      navigator.geolocation.clearWatch(watchIdRef.current);
      watchIdRef.current = null;
    }
    deliveryIdRef.current = null;
    setState((prev) => ({ ...prev, active: false, activeDeliveryId: null }));
  }, []);

  const start = useCallback(
    (deliveryId: number) => {
      if (typeof navigator === 'undefined' || !navigator.geolocation) {
        const msg = 'Trình duyệt không hỗ trợ định vị GPS.';
        setState((prev) => ({ ...prev, error: msg }));
        onErrorRef.current?.(msg);
        return;
      }

      stop();
      deliveryIdRef.current = deliveryId;
      lastSentAtRef.current = 0;
      setState((prev) => ({ ...prev, activeDeliveryId: deliveryId, active: true, error: null }));

      watchIdRef.current = navigator.geolocation.watchPosition(
        async (pos) => {
          const now = Date.now();
          if (now - lastSentAtRef.current < throttleMs) return;
          if (!deliveryIdRef.current) return;
          lastSentAtRef.current = now;

          const lat = pos.coords.latitude;
          const lng = pos.coords.longitude;
          const heading =
            typeof pos.coords.heading === 'number' && Number.isFinite(pos.coords.heading)
              ? pos.coords.heading
              : null;

          try {
            const res = await api.postShipperLocation(deliveryIdRef.current, {
              lat,
              lng,
              heading,
              source: 'gps',
            });
            setState((prev) => ({
              ...prev,
              lastPosition: {
                lat: res.lat,
                lng: res.lng,
                heading: res.heading,
                updatedAt: res.updatedAt,
              },
              distanceToCustomerMeters: res.distanceToCustomerMeters,
              withinGeofence: res.withinGeofence,
              error: null,
            }));
          } catch (err: any) {
            const msg = err?.message || 'Không thể gửi vị trí GPS lên server';
            setState((prev) => ({ ...prev, error: msg }));
          }
        },
        (err) => {
          const messages: Record<number, string> = {
            1: 'Bạn đã từ chối quyền truy cập GPS trên trình duyệt.',
            2: 'Không thể xác định tín hiệu GPS hiện tại.',
            3: 'Hết thời gian chờ tín hiệu GPS.',
          };
          const msg = messages[err.code] || 'Không thể lấy vị trí GPS.';
          setState((prev) => ({ ...prev, active: false, activeDeliveryId: null, error: msg }));
          onErrorRef.current?.(msg);
          if (watchIdRef.current != null) {
            navigator.geolocation.clearWatch(watchIdRef.current);
            watchIdRef.current = null;
          }
        },
        {
          enableHighAccuracy: true,
          maximumAge: 3000,
          timeout: 12000,
        },
      );
    },
    [stop, throttleMs],
  );

  useEffect(() => stop, [stop]);

  return {
    ...state,
    start,
    stop,
  };
}
