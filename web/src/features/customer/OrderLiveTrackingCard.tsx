import { useQuery } from '@tanstack/react-query';
import { BellRing, Clock, MapPin, Navigation, Radio, Route, Store } from 'lucide-react';
import { LiveTrackingMap } from '@/components/maps/LiveTrackingMap';
import { Card } from '@/components/ui/primitives';
import { api } from '@/lib/api-client';
import { cn, formatShortTime } from '@/lib/format';
import { formatDistance, formatEta } from '@/lib/geo';
import type { Order, UserRole } from '@/types/api';

interface OrderLiveTrackingCardProps {
  order: Order;
  viewerRole?: UserRole;
  viewerId?: string;
}

export function OrderLiveTrackingCard({ order, viewerRole, viewerId }: OrderLiveTrackingCardProps) {
  const canTrack =
    viewerRole === 'admin' ||
    (viewerRole === 'customer' && order.customerId === viewerId) ||
    (viewerRole === 'shipper' && order.shipperId === viewerId);

  const shouldPollStatus = ['confirmed', 'preparing', 'ready_for_pickup', 'delivering'].includes(order.status);

  const { data: tracking } = useQuery({
    queryKey: ['delivery-track', order.id],
    queryFn: () => api.trackOrderDelivery(order.id),
    enabled: canTrack && shouldPollStatus,
    retry: false,
    refetchInterval: (query) => {
      const current = query.state.data;
      if (order.status === 'delivering' || current?.status === 'delivering') return 2000;
      if (current?.status === 'picking_up') return 4000;
      return 6000;
    },
    refetchIntervalInBackground: false,
  });

  if (!canTrack || !tracking) return null;
  if (tracking.status !== 'picking_up' && tracking.status !== 'delivering') return null;

  const isDelivering = tracking.status === 'delivering';
  const progressPct = Math.round(Math.max(0, Math.min(1, tracking.progress || 0)) * 100);
  const isNearby =
    isDelivering &&
    tracking.distanceToCustomerMeters != null &&
    tracking.distanceToCustomerMeters <= 300;
  const hasMapPoints =
    (tracking.restaurant.lat != null && tracking.restaurant.lng != null) ||
    (tracking.customer.lat != null && tracking.customer.lng != null) ||
    Boolean(tracking.shipper);

  return (
    <Card className="p-5 space-y-4 border-orange-200/80 shadow-xs">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
        <div className="flex items-center gap-2.5">
          <div className="h-9 w-9 rounded-xl bg-[#EE4D2D]/10 text-[#EE4D2D] flex items-center justify-center shrink-0">
            <Navigation className="h-5 w-5" />
          </div>
          <div>
            <h2 className="text-sm font-extrabold text-gray-900">
              {isDelivering ? 'Theo dõi vị trí shipper trực tiếp' : 'Shipper đã nhận đơn & đang tới quán'}
            </h2>
            <p className="text-xs text-gray-500">
              {isDelivering
                ? tracking.shipper?.updatedAt
                  ? `Tín hiệu ${tracking.shipper.source === 'simulated' ? 'giả lập lộ trình' : 'GPS thực'} · cập nhật lúc ${formatShortTime(tracking.shipper.updatedAt)}`
                  : 'Đang chờ tín hiệu vị trí từ shipper...'
                : 'Shipper đang trên đường lấy món tại nhà hàng. Bản đồ trực tiếp sẽ chạy khi shipper bắt đầu giao.'}
            </p>
          </div>
        </div>

        <span
          className={cn(
            'inline-flex items-center gap-1.5 self-start sm:self-auto px-2.5 py-1 rounded-full text-[11px] font-bold border',
            isDelivering
              ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
              : 'bg-amber-50 text-amber-700 border-amber-200',
          )}
        >
          <Radio className="h-3 w-3 animate-pulse" />
          {isDelivering ? 'Live 2s' : 'Đang lấy món'}
        </span>
      </div>

      {/* Nearby highlight */}
      {isNearby && (
        <div className="rounded-xl bg-emerald-50 border border-emerald-200 px-3.5 py-2.5 flex items-center gap-2.5 text-xs font-bold text-emerald-800">
          <BellRing className="h-4 w-4 text-emerald-600 shrink-0 animate-bounce" />
          <span>
            {tracking.withinGeofence
              ? 'Shipper đã tới ngay điểm giao hàng! Vui lòng chuẩn bị nhận món.'
              : `Shipper sắp tới nơi (còn khoảng ${formatDistance(tracking.distanceToCustomerMeters)})! Vui lòng chú ý điện thoại.`}
          </span>
        </div>
      )}

      {/* Telemetry metrics when delivering */}
      {isDelivering && (
        <div className="grid grid-cols-3 gap-2.5">
          <div className="rounded-xl bg-gray-50 border border-gray-100 p-3">
            <p className="text-[11px] font-medium text-gray-500 flex items-center gap-1">
              <Clock className="h-3.5 w-3.5 text-[#EE4D2D]" /> Dự kiến tới
            </p>
            <p className="text-sm sm:text-base font-extrabold text-gray-900 mt-0.5">
              {formatEta(tracking.etaSeconds)}
            </p>
          </div>
          <div className="rounded-xl bg-gray-50 border border-gray-100 p-3">
            <p className="text-[11px] font-medium text-gray-500 flex items-center gap-1">
              <Route className="h-3.5 w-3.5 text-[#EE4D2D]" /> Quãng đường còn
            </p>
            <p className="text-sm sm:text-base font-extrabold text-gray-900 mt-0.5 tabular-nums">
              {formatDistance(tracking.remainingMeters)}
            </p>
          </div>
          <div className="rounded-xl bg-gray-50 border border-gray-100 p-3">
            <p className="text-[11px] font-medium text-gray-500">Tiến độ</p>
            <p className="text-sm sm:text-base font-extrabold text-[#EE4D2D] mt-0.5 tabular-nums">
              {progressPct}%
            </p>
            <div className="mt-1 h-1.5 w-full rounded-full bg-gray-200 overflow-hidden">
              <div
                className={cn(
                  'h-full rounded-full transition-all duration-700',
                  tracking.withinGeofence ? 'bg-emerald-500' : 'bg-[#EE4D2D]',
                )}
                style={{ width: `${progressPct}%` }}
              />
            </div>
          </div>
        </div>
      )}

      {/* Interactive Leaflet Map */}
      {hasMapPoints && (
        <LiveTrackingMap
          restaurant={tracking.restaurant}
          customer={tracking.customer}
          shipper={isDelivering ? tracking.shipper : null}
          route={tracking.route?.coordinates || null}
          geofenceMeters={tracking.geofenceMeters}
          showGeofenceCircle={isDelivering}
          heightClassName="h-72 sm:h-80"
          animationDurationMs={1600}
        />
      )}

      {/* Origin -> Destination summary */}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-xs pt-1">
        <div className="flex items-start gap-2 rounded-xl bg-gray-50 px-3 py-2">
          <Store className="h-4 w-4 text-[#EE4D2D] shrink-0 mt-0.5" />
          <div className="min-w-0">
            <p className="font-bold text-gray-900 truncate">{tracking.restaurant.name || order.restaurant.name}</p>
            <p className="text-gray-500 truncate">{tracking.restaurant.address || 'Điểm lấy hàng'}</p>
          </div>
        </div>
        <div className="flex items-start gap-2 rounded-xl bg-gray-50 px-3 py-2">
          <MapPin className="h-4 w-4 text-emerald-600 shrink-0 mt-0.5" />
          <div className="min-w-0">
            <p className="font-bold text-gray-900">Địa chỉ của bạn</p>
            <p className="text-gray-500 truncate">{tracking.customer.address || order.deliveryAddress}</p>
          </div>
        </div>
      </div>
    </Card>
  );
}
