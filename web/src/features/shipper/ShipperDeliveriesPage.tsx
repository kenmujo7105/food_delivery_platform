import { useEffect, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  Banknote,
  CheckCircle2,
  Eye,
  MapPin,
  Navigation,
  Package,
  Phone,
  Radio,
  RefreshCw,
  Store,
  Truck,
  XCircle,
} from 'lucide-react';
import { toast } from 'sonner';
import { DeliveryStatusBadge, OrderStatusBadge } from '@/components/common/StatusBadge';
import { Button, Card, EmptyState, ErrorState, Modal, Skeleton } from '@/components/ui/primitives';
import { api } from '@/lib/api-client';
import { cn, formatDateTime, formatVnd, shortId } from '@/lib/format';
import { buildGoogleMapsDirectionsUrl, buildGoogleMapsPlaceUrl } from '@/lib/maps';
import { useAuthStore } from '@/stores/auth.store';
import type { Delivery, DeliveryStatus } from '@/types/api';
import { ShipperTrackingPanel } from './ShipperTrackingPanel';
import { useGpsTracker } from './useGpsTracker';
import { useRouteSimulator } from './useRouteSimulator';

const ORDER_STAGE_HINT: Record<string, { label: string; ready: boolean; cls: string }> = {
  confirmed: {
    label: 'Quán mới xác nhận · Chưa sẵn sàng lấy',
    ready: false,
    cls: 'bg-amber-50 text-amber-800 border-amber-200',
  },
  preparing: {
    label: 'Quán đang chế biến món...',
    ready: false,
    cls: 'bg-orange-50 text-orange-800 border-orange-200',
  },
  ready_for_pickup: {
    label: 'Món đã xong · Sẵn sàng lấy hàng',
    ready: true,
    cls: 'bg-emerald-50 text-emerald-700 border-emerald-200',
  },
  cancelled: {
    label: 'Đơn đã bị huỷ',
    ready: false,
    cls: 'bg-red-50 text-red-700 border-red-200',
  },
};

export function ShipperDeliveriesPage() {
  const user = useAuthStore((s) => s.user);
  const qc = useQueryClient();
  const [tab, setTab] = useState<'pool' | 'mine'>('pool');
  const [inspectOrderId, setInspectOrderId] = useState<string | null>(null);

  const { data: deliveries = [], isLoading, isError, error, isFetching, refetch } = useQuery({
    queryKey: ['deliveries'],
    queryFn: api.listDeliveries,
    refetchInterval: 5_000,
    refetchIntervalInBackground: false,
  });

  const { data: deliveryConfig } = useQuery({
    queryKey: ['delivery-config'],
    queryFn: api.getDeliveryConfig,
    staleTime: 60_000,
  });

  const simulator = useRouteSimulator({
    tickMs: deliveryConfig?.simulateTickMs ?? 1000,
    steps: deliveryConfig?.simulateSteps ?? 20,
    onArrived: () => {
      toast.success('Đã tới đúng vị trí nhà khách! Bạn có thể bấm "Giao thành công" ngay bây giờ.');
      qc.invalidateQueries({ queryKey: ['deliveries'] });
      qc.invalidateQueries({ queryKey: ['delivery-track'] });
    },
    onError: (msg) => toast.error(msg),
  });

  const gps = useGpsTracker({
    throttleMs: 3000,
    onError: (msg) => toast.error(msg),
  });

  // Tự động dừng giả lập / GPS nếu đơn không còn ở trạng thái delivering
  useEffect(() => {
    if (simulator.activeDeliveryId) {
      const current = deliveries.find((d) => d.id === simulator.activeDeliveryId);
      if (current && current.status !== 'delivering') {
        simulator.stop();
      }
    }
    if (gps.activeDeliveryId) {
      const current = deliveries.find((d) => d.id === gps.activeDeliveryId);
      if (current && current.status !== 'delivering') {
        gps.stop();
      }
    }
  }, [deliveries, simulator, gps]);

  function handleToggleSimulate(deliveryId: number) {
    if (gps.active) gps.stop();
    void simulator.start(deliveryId);
  }

  function handleToggleGps(deliveryId: number) {
    if (gps.active && gps.activeDeliveryId === deliveryId) {
      gps.stop();
      toast.info('Đã dừng phát vị trí GPS.');
      return;
    }
    if (simulator.status === 'running' || simulator.status === 'paused') {
      simulator.stop();
    }
    gps.start(deliveryId);
    toast.success('Đã bật phát GPS thực cho chuyến giao hàng.');
  }

  const { data: inspectedOrder, isLoading: loadingOrder } = useQuery({
    queryKey: ['order', inspectOrderId],
    queryFn: () => api.getOrder(inspectOrderId!),
    enabled: !!inspectOrderId,
  });

  const updateStatus = useMutation({
    mutationFn: ({ id, status }: { id: number; status: DeliveryStatus }) =>
      api.updateDeliveryStatus(id, status),
    onSuccess: (updated) => {
      qc.invalidateQueries({ queryKey: ['deliveries'] });
      qc.invalidateQueries({ queryKey: ['delivery-track', updated.order_id] });
      if (updated.status === 'delivered' || updated.status === 'failed') {
        if (simulator.activeDeliveryId === updated.id) simulator.stop();
        if (gps.activeDeliveryId === updated.id) gps.stop();
      }
      const labels: Record<DeliveryStatus, string> = {
        pending: 'Chờ nhận',
        picking_up: 'Đã nhận đơn! Hãy tới quán lấy món.',
        delivering: 'Đã lấy món! Hệ thống đã sẵn sàng lộ trình Quán → Khách để theo dõi vị trí.',
        delivered: 'Giao thành công! Saga đã hoàn tất đơn và thu COD (nếu có).',
        failed: 'Đã báo giao hàng thất bại.',
      };
      toast.success(labels[updated.status]);
      if (updated.status === 'picking_up') setTab('mine');
    },
    onError: (err: any) => toast.error(err?.message || 'Không thể cập nhật trạng thái giao hàng'),
  });

  const poolDeliveries = deliveries.filter((d) => d.status === 'pending' && !d.shipper_id);
  const myDeliveries = deliveries.filter((d) => d.shipper_id === user?.id || (d.shipper_id && user?.role === 'admin'));

  const visibleList = tab === 'pool' ? poolDeliveries : myDeliveries;

  function renderActionButtons(d: Delivery) {
    if (d.status === 'pending') {
      return (
        <Button
          size="sm"
          className="w-full sm:w-auto"
          loading={updateStatus.isPending}
          onClick={() => updateStatus.mutate({ id: d.id, status: 'picking_up' })}
        >
          <Truck className="h-4 w-4" />
          Nhận giao đơn này
        </Button>
      );
    }
    if (d.status === 'picking_up') {
      const kitchenReady = !d.order_status || d.order_status === 'ready_for_pickup';
      return (
        <Button
          size="sm"
          className="w-full sm:w-auto"
          disabled={!kitchenReady}
          title={
            kitchenReady
              ? 'Xác nhận đã lấy món và bắt đầu giao'
              : 'Chờ nhà hàng báo sẵn sàng lấy món (ready_for_pickup)'
          }
          loading={updateStatus.isPending}
          onClick={() => updateStatus.mutate({ id: d.id, status: 'delivering' })}
        >
          <Package className="h-4 w-4" />
          {kitchenReady ? 'Đã lấy món · Bắt đầu giao' : 'Chờ quán xong món...'}
        </Button>
      );
    }
    if (d.status === 'delivering') {
      const arrivedNow =
        (simulator.activeDeliveryId === d.id && simulator.withinGeofence) ||
        (gps.activeDeliveryId === d.id && gps.withinGeofence);
      return (
        <div className="flex flex-wrap gap-2">
          <Button
            size="sm"
            variant="success"
            className={cn(arrivedNow && 'ring-2 ring-emerald-400 ring-offset-1')}
            loading={updateStatus.isPending}
            onClick={() => updateStatus.mutate({ id: d.id, status: 'delivered' })}
          >
            <CheckCircle2 className="h-4 w-4" />
            {arrivedNow ? 'Giao thành công (Đã tới nơi)' : 'Giao thành công'}
          </Button>
          <Button
            size="sm"
            variant="outline"
            className="text-red-600 hover:bg-red-50 hover:border-red-200"
            loading={updateStatus.isPending}
            onClick={() => updateStatus.mutate({ id: d.id, status: 'failed' })}
          >
            <XCircle className="h-4 w-4" />
            Giao thất bại
          </Button>
        </div>
      );
    }
    return null;
  }

  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-extrabold text-gray-900 flex items-center gap-2">
            <Truck className="h-6 w-6 text-[#EE4D2D]" />
            Sàn nhận đơn & Vận chuyển
          </h1>
          <p className="text-xs text-gray-500 mt-0.5">
            Đơn xuất hiện ngay khi Chủ quán xác nhận (<span className="font-mono">confirmed</span>) để nhận trước; bạn
            chỉ bắt đầu giao sau khi quán báo <span className="font-mono">ready_for_pickup</span>.
          </p>
        </div>

        <div className="flex items-center gap-2">
          <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-emerald-50 text-emerald-700 border border-emerald-200 text-[11px] font-semibold">
            <Radio className="h-3 w-3 animate-pulse" />
            Live 5s
          </span>
          <Button variant="outline" size="sm" onClick={() => refetch()}>
            <RefreshCw className={cn('h-3.5 w-3.5', isFetching && 'animate-spin')} />
            Làm mới
          </Button>
        </div>
      </div>

      {/* Tabs */}
      <div className="flex items-center gap-2">
        <button
          type="button"
          onClick={() => setTab('pool')}
          className={cn(
            'px-4 py-2 rounded-xl text-xs font-bold border transition',
            tab === 'pool'
              ? 'bg-[#EE4D2D] text-white border-[#EE4D2D]'
              : 'bg-white text-gray-700 border-gray-200 hover:bg-gray-50',
          )}
        >
          Đơn mới chờ nhận ({poolDeliveries.length})
        </button>
        <button
          type="button"
          onClick={() => setTab('mine')}
          className={cn(
            'px-4 py-2 rounded-xl text-xs font-bold border transition',
            tab === 'mine'
              ? 'bg-gray-900 text-white border-gray-900'
              : 'bg-white text-gray-700 border-gray-200 hover:bg-gray-50',
          )}
        >
          Đơn của tôi ({myDeliveries.length})
        </button>
      </div>

      {isLoading ? (
        <div className="space-y-3">
          {Array.from({ length: 3 }).map((_, i) => (
            <Skeleton key={i} className="h-36 w-full" />
          ))}
        </div>
      ) : isError ? (
        <ErrorState message={(error as Error)?.message || 'Không thể tải danh sách giao hàng'} onRetry={refetch} />
      ) : visibleList.length === 0 ? (
        <EmptyState
          icon={<Truck className="h-6 w-6" />}
          title={tab === 'pool' ? 'Hiện chưa có đơn mới chờ nhận' : 'Bạn chưa nhận đơn giao nào'}
          description={
            tab === 'pool'
              ? 'Khi chủ quán hoàn tất chế biến, đơn mới sẽ tự động hiển thị tại đây.'
              : 'Chuyển sang tab Đơn mới chờ nhận để nhận chuyến giao đầu tiên.'
          }
        />
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-2 items-start gap-4">
          {visibleList.map((d) => {
            const isCod = d.payment_method === 'cod';
            const stageHint = d.order_status ? ORDER_STAGE_HINT[d.order_status] : null;
            return (
              <Card key={d.id} className="p-5 flex flex-col justify-between gap-4">
                <div className="space-y-3">
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="font-mono text-xs font-bold text-gray-900">
                          Phiếu #{d.id} · Đơn {shortId(d.order_id)}
                        </span>
                        <DeliveryStatusBadge status={d.status} />
                      </div>
                      <p className="text-[11px] text-gray-400 mt-0.5">{formatDateTime(d.created_at)}</p>
                    </div>

                    {d.total != null && (
                      <div className="text-right">
                        <p className="text-sm font-extrabold text-[#EE4D2D] tabular-nums">{formatVnd(d.total)}</p>
                        <span
                          className={cn(
                            'inline-flex items-center gap-1 text-[10px] font-bold px-2 py-0.5 rounded-full mt-0.5',
                            isCod ? 'bg-blue-50 text-blue-700' : 'bg-emerald-50 text-emerald-700',
                          )}
                        >
                          <Banknote className="h-3 w-3" />
                          {isCod ? 'Thu hộ COD' : 'Đã thanh toán Ví'}
                        </span>
                      </div>
                    )}
                  </div>

                  <div className="space-y-2 text-xs bg-gray-50 rounded-xl p-3">
                    <div className="flex items-start justify-between gap-2">
                      <div className="flex items-start gap-2 min-w-0">
                        <Store className="h-4 w-4 text-[#EE4D2D] shrink-0 mt-0.5" />
                        <div className="min-w-0">
                          <p className="font-bold text-gray-900">{d.restaurant_name || 'Nhà hàng'}</p>
                          {d.restaurant_address && <p className="text-gray-500">{d.restaurant_address}</p>}
                        </div>
                      </div>
                      {(d.restaurant_address || (d.restaurant_lat != null && d.restaurant_lng != null)) && (
                        <a
                          href={buildGoogleMapsPlaceUrl({
                            lat: d.restaurant_lat,
                            lng: d.restaurant_lng,
                            address: d.restaurant_address || d.restaurant_name,
                          })}
                          target="_blank"
                          rel="noreferrer"
                          className="shrink-0 inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-white border border-gray-200 text-[11px] font-semibold text-gray-700 hover:border-[#EE4D2D] hover:text-[#EE4D2D] transition"
                        >
                          <MapPin className="h-3 w-3" /> Quán
                        </a>
                      )}
                    </div>
                    <div className="flex items-start justify-between gap-2 pt-2 border-t border-gray-200/70">
                      <div className="flex items-start gap-2 min-w-0">
                        <MapPin className="h-4 w-4 text-emerald-600 shrink-0 mt-0.5" />
                        <div className="min-w-0">
                          <p className="font-bold text-gray-900">Giao tới khách hàng</p>
                          <p className="text-gray-600">{d.customer_address || '—'}</p>
                          {d.customer_phone && (
                            <p className="text-gray-500 flex items-center gap-1 mt-0.5">
                              <Phone className="h-3 w-3" /> {d.customer_phone}
                            </p>
                          )}
                        </div>
                      </div>
                      {(d.customer_address || (d.customer_lat != null && d.customer_lng != null)) && (
                        <a
                          href={buildGoogleMapsDirectionsUrl({
                            originLat: d.status === 'delivering' ? d.restaurant_lat : undefined,
                            originLng: d.status === 'delivering' ? d.restaurant_lng : undefined,
                            originAddress: d.status === 'delivering' ? d.restaurant_address : undefined,
                            destLat: d.status === 'picking_up' ? d.restaurant_lat : d.customer_lat,
                            destLng: d.status === 'picking_up' ? d.restaurant_lng : d.customer_lng,
                            destAddress:
                              d.status === 'picking_up'
                                ? d.restaurant_address || d.restaurant_name
                                : d.customer_address,
                          })}
                          target="_blank"
                          rel="noreferrer"
                          className="shrink-0 inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-emerald-600 text-white text-[11px] font-bold hover:bg-emerald-700 transition"
                        >
                          <Navigation className="h-3 w-3" />
                          {d.status === 'picking_up' ? 'Đường tới quán' : 'Chỉ đường'}
                        </a>
                      )}
                    </div>
                  </div>

                  {/* Tiến độ bếp cho đơn chưa giao xong */}
                  {stageHint && (d.status === 'pending' || d.status === 'picking_up') && (
                    <div className={cn('rounded-xl border px-3 py-2 text-[11px] font-semibold', stageHint.cls)}>
                      {stageHint.label}
                    </div>
                  )}

                  {/* Bản đồ theo dõi trực tiếp + GPS / Giả lập lộ trình khi đang giao */}
                  {d.status === 'delivering' && (d.shipper_id === user?.id || user?.role === 'admin') && (
                    <ShipperTrackingPanel
                      delivery={d}
                      config={deliveryConfig}
                      simulator={simulator}
                      gps={gps}
                      onToggleSimulate={handleToggleSimulate}
                      onToggleGps={handleToggleGps}
                    />
                  )}
                </div>

                <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-gray-100">
                  {d.shipper_id ? (
                    <Button size="xs" variant="outline" onClick={() => setInspectOrderId(d.order_id)}>
                      <Eye className="h-3.5 w-3.5" />
                      Xem món trong đơn
                    </Button>
                  ) : (
                    <span className="text-[11px] text-gray-400">Nhận đơn để xem chi tiết món</span>
                  )}
                  {renderActionButtons(d)}
                </div>
              </Card>
            );
          })}
        </div>
      )}

      {/* Inspect Order Modal */}
      <Modal
        open={!!inspectOrderId}
        onClose={() => setInspectOrderId(null)}
        title={`Chi tiết đơn ${shortId(inspectOrderId)}`}
      >
        {loadingOrder ? (
          <Skeleton className="h-40 w-full" />
        ) : inspectedOrder ? (
          <div className="space-y-4 text-xs">
            <div className="flex items-center justify-between">
              <span className="font-bold text-gray-900">{inspectedOrder.restaurant.name}</span>
              <OrderStatusBadge status={inspectedOrder.status} />
            </div>
            <div className="divide-y divide-gray-100 border-y border-gray-100">
              {(inspectedOrder.items || []).map((item, idx) => (
                <div key={idx} className="py-2 flex justify-between">
                  <span>
                    <strong className="text-[#EE4D2D]">{item.quantity}x</strong> {item.name}
                  </span>
                  <span className="font-semibold tabular-nums">{formatVnd(item.subtotal)}</span>
                </div>
              ))}
            </div>
            {inspectedOrder.note && (
              <p className="bg-amber-50 text-amber-800 rounded-xl px-3 py-2">Ghi chú: {inspectedOrder.note}</p>
            )}
            <div className="flex justify-between text-sm font-extrabold">
              <span>Tổng đơn ({inspectedOrder.payment.method.toUpperCase()})</span>
              <span className="text-[#EE4D2D] tabular-nums">{formatVnd(inspectedOrder.total)}</span>
            </div>
          </div>
        ) : (
          <p className="text-xs text-gray-500">Không thể tải thông tin đơn hàng.</p>
        )}
      </Modal>
    </div>
  );
}
