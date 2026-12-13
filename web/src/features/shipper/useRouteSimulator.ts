import { useCallback, useEffect, useRef, useState } from 'react';
import { api } from '@/lib/api-client';
import { computeBearing, resampleRoute } from '@/lib/geo';

export type SimulatorStatus = 'idle' | 'loading' | 'running' | 'paused' | 'arrived';
export type SimulatorSpeed = 1 | 2 | 4;

export interface RouteSimulatorState {
  activeDeliveryId: number | null;
  status: SimulatorStatus;
  speed: SimulatorSpeed;
  stepIndex: number;
  totalSteps: number;
  progress: number;
  routeCoords: [number, number][] | null;
  currentPos: { lat: number; lng: number; heading: number | null } | null;
  remainingMeters: number | null;
  etaSeconds: number | null;
  distanceToCustomerMeters: number | null;
  withinGeofence: boolean;
  provider: string | null;
  error: string | null;
}

interface UseRouteSimulatorOptions {
  tickMs?: number;
  steps?: number;
  onArrived?: (deliveryId: number) => void;
  onLocationSent?: (deliveryId: number) => void;
  onError?: (message: string) => void;
}

const INITIAL_STATE: RouteSimulatorState = {
  activeDeliveryId: null,
  status: 'idle',
  speed: 1,
  stepIndex: 0,
  totalSteps: 0,
  progress: 0,
  routeCoords: null,
  currentPos: null,
  remainingMeters: null,
  etaSeconds: null,
  distanceToCustomerMeters: null,
  withinGeofence: false,
  provider: null,
  error: null,
};

export function useRouteSimulator(options: UseRouteSimulatorOptions = {}) {
  const { tickMs = 1000, steps = 20, onArrived, onLocationSent, onError } = options;

  const [state, setState] = useState<RouteSimulatorState>(INITIAL_STATE);
  const timerRef = useRef<number | null>(null);
  const waypointsRef = useRef<[number, number][]>([]);
  const indexRef = useRef(0);
  const deliveryIdRef = useRef<number | null>(null);
  const speedRef = useRef<SimulatorSpeed>(1);
  const inFlightRef = useRef(false);

  const callbacksRef = useRef({ onArrived, onLocationSent, onError });
  callbacksRef.current = { onArrived, onLocationSent, onError };

  const clearTimer = useCallback(() => {
    if (timerRef.current != null) {
      window.clearInterval(timerRef.current);
      timerRef.current = null;
    }
  }, []);

  const sendPointAtIndex = useCallback(async (idx: number) => {
    const deliveryId = deliveryIdRef.current;
    const waypoints = waypointsRef.current;
    if (!deliveryId || idx < 0 || idx >= waypoints.length) return;
    if (inFlightRef.current && idx < waypoints.length - 1) return;

    const [lat, lng] = waypoints[idx];
    const nextIdx = Math.min(idx + 1, waypoints.length - 1);
    const prevIdx = Math.max(0, idx - 1);
    const heading =
      nextIdx !== idx
        ? computeBearing(lat, lng, waypoints[nextIdx][0], waypoints[nextIdx][1])
        : idx !== prevIdx
          ? computeBearing(waypoints[prevIdx][0], waypoints[prevIdx][1], lat, lng)
          : 0;

    inFlightRef.current = true;
    try {
      const res = await api.postShipperLocation(deliveryId, {
        lat,
        lng,
        heading,
        source: 'simulated',
      });
      const totalSteps = Math.max(1, waypoints.length - 1);
      const isLast = idx >= waypoints.length - 1;

      setState((prev) => ({
        ...prev,
        stepIndex: idx,
        totalSteps,
        progress: isLast ? 1 : res.progress ?? idx / totalSteps,
        currentPos: { lat, lng, heading },
        remainingMeters: res.remainingMeters,
        etaSeconds: res.etaSeconds,
        distanceToCustomerMeters: res.distanceToCustomerMeters,
        withinGeofence: res.withinGeofence || isLast,
        status: isLast ? 'arrived' : prev.status === 'loading' ? 'running' : prev.status,
        error: null,
      }));

      callbacksRef.current.onLocationSent?.(deliveryId);

      if (isLast) {
        clearTimer();
        callbacksRef.current.onArrived?.(deliveryId);
      }
    } catch (err: any) {
      const msg = err?.message || 'Không thể gửi tọa độ giả lập';
      clearTimer();
      setState((prev) => ({ ...prev, status: 'paused', error: msg }));
      callbacksRef.current.onError?.(msg);
    } finally {
      inFlightRef.current = false;
    }
  }, [clearTimer]);

  const startInterval = useCallback(
    (spd: SimulatorSpeed) => {
      clearTimer();
      const interval = Math.max(250, Math.round(tickMs / spd));
      timerRef.current = window.setInterval(() => {
        const next = indexRef.current + 1;
        if (next >= waypointsRef.current.length) {
          clearTimer();
          return;
        }
        indexRef.current = next;
        void sendPointAtIndex(next);
      }, interval);
    },
    [clearTimer, sendPointAtIndex, tickMs],
  );

  const start = useCallback(
    async (deliveryId: number) => {
      clearTimer();
      deliveryIdRef.current = deliveryId;
      indexRef.current = 0;

      setState((prev) => ({
        ...INITIAL_STATE,
        activeDeliveryId: deliveryId,
        speed: prev.speed,
        status: 'loading',
      }));

      try {
        const routeRes = await api.getDeliveryRoute(deliveryId);
        const sampled = resampleRoute(routeRes.coordinates, steps);
        if (sampled.length < 2) {
          throw new Error('Không đủ điểm tọa độ để chạy giả lập lộ trình');
        }
        waypointsRef.current = sampled;
        indexRef.current = 0;

        setState((prev) => ({
          ...prev,
          activeDeliveryId: deliveryId,
          status: 'running',
          stepIndex: 0,
          totalSteps: sampled.length - 1,
          routeCoords: routeRes.coordinates,
          provider: routeRes.provider,
          remainingMeters: routeRes.distanceMeters,
          etaSeconds: routeRes.durationSeconds,
          error: null,
        }));

        await sendPointAtIndex(0);
        startInterval(speedRef.current);
      } catch (err: any) {
        const msg = err?.message || 'Không thể tải lộ trình từ server';
        setState((prev) => ({ ...prev, status: 'idle', error: msg }));
        callbacksRef.current.onError?.(msg);
      }
    },
    [clearTimer, sendPointAtIndex, startInterval, steps],
  );

  const pause = useCallback(() => {
    clearTimer();
    setState((prev) => (prev.status === 'running' ? { ...prev, status: 'paused' } : prev));
  }, [clearTimer]);

  const resume = useCallback(() => {
    if (!deliveryIdRef.current || waypointsRef.current.length < 2) return;
    if (indexRef.current >= waypointsRef.current.length - 1) return;
    setState((prev) => ({ ...prev, status: 'running', error: null }));
    startInterval(speedRef.current);
  }, [startInterval]);

  const stop = useCallback(() => {
    clearTimer();
    deliveryIdRef.current = null;
    waypointsRef.current = [];
    indexRef.current = 0;
    setState((prev) => ({ ...INITIAL_STATE, speed: prev.speed }));
  }, [clearTimer]);

  const setSpeed = useCallback(
    (nextSpeed: SimulatorSpeed) => {
      speedRef.current = nextSpeed;
      setState((prev) => {
        if (prev.status === 'running') {
          startInterval(nextSpeed);
        }
        return { ...prev, speed: nextSpeed };
      });
    },
    [startInterval],
  );

  useEffect(() => clearTimer, [clearTimer]);

  return {
    ...state,
    start,
    pause,
    resume,
    stop,
    setSpeed,
  };
}
