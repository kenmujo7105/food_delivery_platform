import { useQuery } from '@tanstack/react-query';
import {
  CheckCircle2,
  Crosshair,
  Gauge,
  Navigation,
  Pause,
  Play,
  RotateCcw,
  ShieldAlert,
  Square,
} from 'lucide-react';
import { LiveTrackingMap } from '@/components/maps/LiveTrackingMap';
import { Button } from '@/components/ui/primitives';
import { api } from '@/lib/api-client';
import { cn, formatShortTime } from '@/lib/format';
import { formatDistance, formatEta } from '@/lib/geo';
import type { Delivery, DeliveryTrackingConfig } from '@/types/api';
import type { GpsTrackerState } from './useGpsTracker';
import type { RouteSimulatorState, SimulatorSpeed } from './useRouteSimulator';

interface ShipperTrackingPanelProps {
  delivery: Delivery;
  config?: DeliveryTrackingConfig;
  simulator: RouteSimulatorState & {
    start: (deliveryId: number) => Promise<void>;
    pause: () => void;
    resume: () => void;
    stop: () => void;
    setSpeed: (speed: SimulatorSpeed) => void;
  };
  gps: GpsTrackerState & {
    start: (deliveryId: number) => void;
    stop: () => void;
  };
  onToggleSimulate: (deliveryId: number) => void;
  onToggleGps: (deliveryId: number) => void;
}

const SPEEDS: SimulatorSpeed[] = [1, 2, 4];

export function ShipperTrackingPanel({
  delivery,
  config,
  simulator,
  gps,
  onToggleSimulate,
  onToggleGps,
}: ShipperTrackingPanelProps) {
  const isSimForThis = simulator.activeDeliveryId === delivery.id;
  const isGpsForThis = gps.activeDeliveryId === delivery.id && gps.active;

  const { data: tracking } = useQuery({
    queryKey: ['delivery-track', delivery.order_id],
    queryFn: () => api.trackOrderDelivery(delivery.order_id),
    refetchInterval: isSimForThis && simulator.status === 'running' ? 4000 : 5000,
    refetchIntervalInBackground: false,
  });

  const routeCoords =
    (isSimForThis && simulator.routeCoords) || tracking?.route?.coordinates || null;

  const liveShipper =
    isSimForThis && simulator.currentPos
      ? {
          lat: simulator.currentPos.lat,
          lng: simulator.currentPos.lng,
          heading: simulator.currentPos.heading,
          source: 'simulated',
        }
      : isGpsForThis && gps.lastPosition
        ? {
            lat: gps.lastPosition.lat,
            lng: gps.lastPosition.lng,
            heading: gps.lastPosition.heading,
            source: 'gps',
            updatedAt: gps.lastPosition.updatedAt,
          }
        : tracking?.shipper
          ? tracking.shipper
          : delivery.shipper_lat != null && delivery.shipper_lng != null
            ? {
                lat: delivery.shipper_lat,
                lng: delivery.shipper_lng,
                heading: delivery.shipper_heading,
                source: delivery.location_source || 'gps',
                updatedAt: delivery.location_updated_at,
              }
            : null;

  const remainingMeters =
    isSimForThis && simulator.remainingMeters != null
      ? simulator.remainingMeters
      : tracking?.remainingMeters ?? null;

  const etaSeconds =
    isSimForThis && simulator.etaSeconds != null
      ? simulator.etaSeconds
      : tracking?.etaSeconds ?? null;

  const distanceToCustomer =
    isSimForThis && simulator.distanceToCustomerMeters != null
      ? simulator.distanceToCustomerMeters
      : isGpsForThis && gps.distanceToCustomerMeters != null
        ? gps.distanceToCustomerMeters
        : tracking?.distanceToCustomerMeters ?? null;

  const progress =
    isSimForThis && simulator.status !== 'idle'
      ? simulator.progress
      : tracking?.progress ?? 0;

  const geofenceMeters = config?.geofenceMeters ?? tracking?.geofenceMeters ?? 150;
  const enforceGeofence = config?.enforceGeofence ?? tracking?.enforceGeofence ?? false;
  const withinGeofence =
    (isSimForThis && simulator.withinGeofence) ||
    (isGpsForThis && gps.withinGeofence) ||
    Boolean(tracking?.withinGeofence) ||
    (distanceToCustomer != null && distanceToCustomer <= geofenceMeters);

  const hasCoords =
    delivery.restaurant_lat != null &&
    delivery.restaurant_lng != null &&
    delivery.customer_lat != null &&
    delivery.customer_lng != null;

  const simStatus = isSimForThis ? simulator.status : 'idle';
  const progressPct = Math.round(Math.max(0, Math.min(1, progress)) * 100);

  return (
    <div className="rounded-xl border border-orange-200/80 bg-orange-50/40 p-3 space-y-3">
      {/* Header status */}
      <div className="flex items-center justify-between gap-2 flex-wrap">
        <div className="flex items-center gap-2">
          <span className="inline-flex h-6 w-6 items-center justify-center rounded-lg bg-[#EE4D2D]/15 text-[#EE4D2D]">
            <Navigation className="h-3.5 w-3.5" />
          </span>
          <div>
            <p className="text-xs font-extrabold text-gray-900">Phát vị trí trực tiếp</p>
            <p className="text-[11px] text-gray-500">
              {simStatus === 'running'
                ? `Đang giả lập (${simulator.stepIndex}/${simulator.totalSteps}) · ${formatDistance(remainingMeters)} · ${formatEta(etaSeconds)}`
                : simStatus === 'arrived'
                  ? 'Đã tới vị trí khách hàng! Bấm Giao thành công để hoàn tất.'
                  : isGpsForThis
                    ? `Đang phát GPS thật${gps.lastPosition ? ` (${formatShortTime(gps.lastPosition.updatedAt)})` : ''}`
                    : 'Chọn GPS thật hoặc Giả lập lộ trình để khách theo dõi trên bản đồ'}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-1.5">
          {config?.demoMode && (
            <span className="inline-flex items-center gap-1 rounded-full bg-amber-100 px-2 py-0.5 text-[10px] font-bold text-amber-800 border border-amber-200">
              DEMO_MODE
            </span>
          )}
          {withinGeofence ? (
            <span className="inline-flex items-center gap-1 rounded-full bg-emerald-100 px-2 py-0.5 text-[10px] font-bold text-emerald-700">
              <CheckCircle2 className="h-3 w-3" />
              Đã tới điểm giao
            </span>
          ) : distanceToCustomer != null ? (
            <span className="inline-flex items-center gap-1 rounded-full bg-white px-2 py-0.5 text-[10px] font-bold text-gray-700 border border-gray-200">
              Cách khách {formatDistance(distanceToCustomer)}
            </span>
          ) : null}
        </div>
      </div>

      {/* Live Map */}
      {hasCoords ? (
        <LiveTrackingMap
          restaurant={{
            name: delivery.restaurant_name,
            address: delivery.restaurant_address,
            lat: delivery.restaurant_lat,
            lng: delivery.restaurant_lng,
          }}
          customer={{
            address: delivery.customer_address,
            lat: delivery.customer_lat,
            lng: delivery.customer_lng,
          }}
          shipper={liveShipper}
          route={routeCoords}
          geofenceMeters={geofenceMeters}
          showGeofenceCircle={enforceGeofence || config?.demoMode}
          heightClassName="h-52"
          animationDurationMs={
            simStatus === 'running'
              ? Math.max(220, Math.round((config?.simulateTickMs || 1000) / simulator.speed) - 60)
              : 1000
          }
        />
      ) : (
        <div className="rounded-xl bg-white border border-dashed border-gray-300 px-3 py-4 text-center text-xs text-gray-500">
          Đơn hàng chưa có đủ tọa độ quán hoặc khách hàng để hiển thị lộ trình bản đồ.
        </div>
      )}

      {/* Progress bar */}
      {hasCoords && (
        <div className="space-y-1">
          <div className="flex items-center justify-between text-[11px] font-semibold text-gray-600">
            <span>Tiến độ hành trình</span>
            <span className="tabular-nums text-[#EE4D2D] font-bold">{progressPct}%</span>
          </div>
          <div className="h-1.5 w-full overflow-hidden rounded-full bg-gray-200">
            <div
              className={cn(
                'h-full rounded-full transition-all duration-500',
                withinGeofence ? 'bg-emerald-500' : 'bg-[#EE4D2D]',
              )}
              style={{ width: `${progressPct}%` }}
            />
          </div>
        </div>
      )}

      {/* Geofence hint */}
      {enforceGeofence && !withinGeofence && hasCoords && (
        <div className="flex items-start gap-2 rounded-lg bg-amber-50 border border-amber-200 px-2.5 py-2 text-[11px] text-amber-900">
          <ShieldAlert className="h-4 w-4 text-amber-600 shrink-0 mt-0.5" />
          <span>
            Đang bật kiểm tra vùng giao (<strong>≤ {geofenceMeters}m</strong>). Di chuyển tới gần nhà khách trước khi
            bấm <strong>Giao thành công</strong>.
          </span>
        </div>
      )}

      {/* Controls */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-2">
          {/* Nút Giả lập di chuyển (chỉ hiện khi DEMO_MODE=true) */}
          {config?.demoMode && hasCoords && (
            <>
              {simStatus === 'idle' && (
                <Button
                  size="xs"
                  variant="primary"
                  onClick={() => onToggleSimulate(delivery.id)}
                >
                  <Play className="h-3.5 w-3.5" />
                  Giả lập di chuyển
                </Button>
              )}
              {simStatus === 'loading' && (
                <Button size="xs" variant="primary" loading>
                  Đang lấy đường đi...
                </Button>
              )}
              {simStatus === 'running' && (
                <>
                  <Button size="xs" variant="secondary" onClick={simulator.pause}>
                    <Pause className="h-3.5 w-3.5" />
                    Tạm dừng
                  </Button>
                  <Button size="xs" variant="outline" onClick={simulator.stop}>
                    <Square className="h-3 w-3" />
                    Dừng
                  </Button>
                </>
              )}
              {simStatus === 'paused' && (
                <>
                  <Button size="xs" variant="primary" onClick={simulator.resume}>
                    <Play className="h-3.5 w-3.5" />
                    Tiếp tục
                  </Button>
                  <Button size="xs" variant="outline" onClick={simulator.stop}>
                    <Square className="h-3 w-3" />
                    Dừng
                  </Button>
                </>
              )}
              {simStatus === 'arrived' && (
                <Button
                  size="xs"
                  variant="outline"
                  onClick={() => onToggleSimulate(delivery.id)}
                >
                  <RotateCcw className="h-3.5 w-3.5" />
                  Chạy giả lập lại
                </Button>
              )}
            </>
          )}

          {/* Nút GPS thật */}
          <Button
            size="xs"
            variant={isGpsForThis ? 'success' : 'outline'}
            onClick={() => onToggleGps(delivery.id)}
          >
            <Crosshair className={cn('h-3.5 w-3.5', isGpsForThis && 'animate-pulse')} />
            {isGpsForThis ? 'Đang phát GPS thật' : 'Bật GPS thật'}
          </Button>
        </div>

        {/* Speed selector khi DEMO_MODE=true */}
        {config?.demoMode && hasCoords && (
          <div className="inline-flex items-center gap-1 rounded-lg bg-white p-0.5 border border-gray-200">
            <Gauge className="h-3 w-3 text-gray-400 ml-1" />
            {SPEEDS.map((spd) => (
              <button
                key={spd}
                type="button"
                onClick={() => simulator.setSpeed(spd)}
                className={cn(
                  'px-1.5 py-0.5 rounded-md text-[10px] font-bold transition',
                  simulator.speed === spd
                    ? 'bg-[#EE4D2D] text-white'
                    : 'text-gray-600 hover:bg-gray-100',
                )}
              >
                {spd}×
              </button>
            ))}
          </div>
        )}
      </div>

      {/* Error messages */}
      {isSimForThis && simulator.error && (
        <p className="text-[11px] font-medium text-red-600">{simulator.error}</p>
      )}
      {isGpsForThis && gps.error && (
        <p className="text-[11px] font-medium text-red-600">{gps.error}</p>
      )}
    </div>
  );
}
