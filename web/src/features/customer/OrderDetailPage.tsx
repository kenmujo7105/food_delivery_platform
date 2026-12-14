import { useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  AlertTriangle,
  ArrowLeft,
  Check,
  Clock,
  CreditCard,
  ExternalLink,
  MapPin,
  Phone,
  Radio,
  RefreshCw,
  Store,
  XCircle,
} from 'lucide-react';
import { toast } from 'sonner';
import { OrderStatusBadge, PaymentStatusBadge } from '@/components/common/StatusBadge';
import { Button, Card, ErrorState, Input, Modal, Skeleton } from '@/components/ui/primitives';
import { ACTOR_LABELS, ORDER_STATUS_META, ORDER_TIMELINE_STEPS } from '@/constants/status-meta';
import { api } from '@/lib/api-client';
import { cn, formatDateTime, formatShortTime, formatVnd, shortId } from '@/lib/format';
import { buildGoogleMapsPlaceUrl } from '@/lib/maps';
import { useAuthStore } from '@/stores/auth.store';
import { OrderLiveTrackingCard } from './OrderLiveTrackingCard';

export function OrderDetailPage() {
  const { id } = useParams<{ id: string }>();
  const user = useAuthStore((s) => s.user);
  const qc = useQueryClient();

  const [cancelOpen, setCancelOpen] = useState(false);
  const [cancelReason, setCancelReason] = useState('');

  const {
    data: order,
    isLoading,
    isError,
    error,
    isFetching,
    refetch,
  } = useQuery({
    queryKey: ['order', id],
    queryFn: () => api.getOrder(id!),
    enabled: !!id,
    refetchInterval: (query) => {
      const current = query.state.data;
      if (!current) return 3000;
      const isTerminal =
        current.status === 'delivered' ||
        (current.status === 'cancelled' && current.payment.status !== 'refund_pending');
      return isTerminal ? false : 3000;
    },
    refetchIntervalInBackground: false,
  });

  const cancelMutation = useMutation({
    mutationFn: () => api.cancelOrder(id!, cancelReason.trim() || undefined),
    onSuccess: (updated) => {
      qc.setQueryData(['order', id], updated);
      qc.invalidateQueries({ queryKey: ['my-orders'] });
      qc.invalidateQueries({ queryKey: ['wallet'] });
      setCancelOpen(false);
      setCancelReason('');
      toast.success(
        updated.payment.status === 'refund_pending'
          ? 'Đã huỷ đơn! Payment Service đang xử lý hoàn tiền tự động vào ví.'
          : 'Đã huỷ đơn hàng thành công.',
      );
    },
    onError: (err: any) => toast.error(err?.message || 'Không thể huỷ đơn hàng'),
  });

  if (isLoading) {
    return (
      <div className="max-w-4xl mx-auto space-y-4">
        <Skeleton className="h-36 w-full" />
        <Skeleton className="h-64 w-full" />
      </div>
    );
  }

  if (isError || !order) {
    return <ErrorState message={(error as Error)?.message || 'Không tìm thấy đơn hàng'} onRetry={refetch} />;
  }

  const currentStep = ORDER_STATUS_META[order.status]?.step ?? 0;
  const isCancelled = order.status === 'cancelled';
  const isLive =
    order.status !== 'delivered' &&
    !(order.status === 'cancelled' && order.payment.status !== 'refund_pending');

  const canCustomerCancel =
    (user?.role === 'customer' || user?.role === 'admin') &&
    (order.status === 'pending_payment' || order.status === 'placed');

  const backPath =
    user?.role === 'restaurant_owner'
      ? '/owner/orders'
      : user?.role === 'admin'
        ? '/admin/operations'
        : user?.role === 'shipper'
          ? '/shipper/deliveries'
          : '/orders';

  return (
    <div className="max-w-4xl mx-auto space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <Link
            to={backPath}
            className="inline-flex items-center gap-1.5 text-xs font-semibold text-gray-500 hover:text-[#EE4D2D]"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            Quay lại danh sách
          </Link>
          <div className="flex items-center gap-3 flex-wrap mt-1">
            <h1 className="text-2xl font-extrabold text-gray-900">Đơn hàng {shortId(order.id)}</h1>
            <OrderStatusBadge status={order.status} />
            <PaymentStatusBadge status={order.payment.status} />
          </div>
          <p className="text-xs text-gray-500 mt-0.5 font-mono">UUID: {order.id}</p>
        </div>

        <div className="flex items-center gap-2">
          {isLive && (
            <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-emerald-50 text-emerald-700 border border-emerald-200 text-[11px] font-semibold">
              <Radio className="h-3 w-3 animate-pulse" />
              Đang đồng bộ Saga (3s)
            </span>
          )}
          <Button variant="outline" size="sm" onClick={() => refetch()}>
            <RefreshCw className={cn('h-3.5 w-3.5', isFetching && 'animate-spin')} />
          </Button>
          {canCustomerCancel && (
            <Button variant="danger" size="sm" onClick={() => setCancelOpen(true)}>
              <XCircle className="h-4 w-4" />
              Huỷ đơn
            </Button>
          )}
        </div>
      </div>

      {/* Saga Stepper */}
      <Card className="p-6">
        <div className="flex items-center justify-between mb-5">
          <h2 className="text-sm font-bold text-gray-900">Tiến trình Saga đơn hàng</h2>
          <span className="text-xs text-gray-500">Cập nhật: {formatShortTime(order.updatedAt)}</span>
        </div>

        {isCancelled ? (
          <div className="rounded-2xl bg-red-50 border border-red-200 p-4 flex items-start gap-3">
            <AlertTriangle className="h-5 w-5 text-red-600 shrink-0 mt-0.5" />
            <div>
              <p className="text-sm font-bold text-red-800">Đơn hàng đã bị huỷ</p>
              {order.cancelReason && <p className="text-xs text-red-700 mt-1">Lý do: {order.cancelReason}</p>}
              {order.payment.status === 'refund_pending' && (
                <p className="text-xs text-orange-700 font-semibold mt-1.5">
                  Đang thực thi bước bù trừ Saga (Compensation): Payment Service đang hoàn tiền về ví...
                </p>
              )}
              {order.payment.status === 'refunded' && (
                <p className="text-xs text-emerald-700 font-semibold mt-1.5">
                  Hoàn tất giao dịch bù trừ: Tiền đã được hoàn lại vào ví của bạn.
                </p>
              )}
            </div>
          </div>
        ) : (
          <div className="overflow-x-auto pb-2">
            <div className="min-w-[600px] grid grid-cols-7 gap-2 relative">
              {ORDER_TIMELINE_STEPS.map((s, idx) => {
                const isFinalDone = order.status === 'delivered' && idx === currentStep;
                const done = idx < currentStep || isFinalDone;
                const active = idx === currentStep && !isFinalDone;
                return (
                  <div key={s.status} className="flex flex-col items-center text-center relative">
                    {idx > 0 && (
                      <div
                        className={cn(
                          'absolute top-4 -left-1/2 w-full h-0.5 -z-0',
                          idx <= currentStep ? 'bg-[#EE4D2D]' : 'bg-gray-200',
                        )}
                      />
                    )}
                    <div
                      className={cn(
                        'relative z-10 h-8 w-8 rounded-full flex items-center justify-center text-xs font-bold border-2 transition',
                        done
                          ? 'bg-[#EE4D2D] border-[#EE4D2D] text-white'
                          : active
                            ? 'bg-white border-[#EE4D2D] text-[#EE4D2D] ring-4 ring-[#EE4D2D]/15'
                            : 'bg-white border-gray-200 text-gray-400',
                      )}
                    >
                      {done ? <Check className="h-4 w-4" /> : idx + 1}
                    </div>
                    <p
                      className={cn(
                        'text-[11px] mt-2 font-semibold leading-tight',
                        active ? 'text-[#EE4D2D]' : done ? 'text-gray-900' : 'text-gray-400',
                      )}
                    >
                      {s.shortLabel}
                    </p>
                  </div>
                );
              })}
            </div>
          </div>
        )}
      </Card>

      {/* Live Shipper Location Tracking */}
      <OrderLiveTrackingCard order={order} viewerRole={user?.role} viewerId={user?.id} />

      {/* Details Grid */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Items & Payment */}
        <div className="lg:col-span-7 space-y-5">
          <Card className="p-5 space-y-4">
            <div className="flex items-center justify-between border-b border-gray-100 pb-3">
              <div className="flex items-center gap-2.5">
                <Store className="h-4 w-4 text-[#EE4D2D]" />
                <h3 className="text-sm font-bold text-gray-900">{order.restaurant.name}</h3>
              </div>
              <Link
                to={`/restaurants/${order.restaurant.id}`}
                className="text-xs font-semibold text-[#EE4D2D] hover:underline"
              >
                Xem quán
              </Link>
            </div>

            <div className="divide-y divide-gray-100">
              {(order.items || []).map((item, idx) => (
                <div key={`${item.menuItemId}-${idx}`} className="py-2.5 flex items-center justify-between text-xs">
                  <div>
                    <span className="font-bold text-[#EE4D2D] mr-2">{item.quantity}x</span>
                    <span className="font-semibold text-gray-900">{item.name}</span>
                    <span className="text-gray-400 ml-2">({formatVnd(item.price)})</span>
                  </div>
                  <span className="font-bold text-gray-900 tabular-nums">{formatVnd(item.subtotal)}</span>
                </div>
              ))}
            </div>

            <div className="space-y-1.5 pt-3 border-t border-gray-100 text-xs">
              <div className="flex justify-between text-gray-600">
                <span>Tạm tính</span>
                <span className="tabular-nums">{formatVnd(order.subtotal)}</span>
              </div>
              <div className="flex justify-between text-gray-600">
                <span>Phí giao hàng</span>
                <span className="tabular-nums">{formatVnd(order.deliveryFee)}</span>
              </div>
              <div className="flex justify-between text-base font-extrabold text-gray-900 pt-2 border-t border-gray-100">
                <span>Tổng cộng</span>
                <span className="text-[#EE4D2D] tabular-nums">{formatVnd(order.total)}</span>
              </div>
            </div>
          </Card>

          <Card className="p-5 space-y-3 text-xs">
            <h3 className="text-sm font-bold text-gray-900">Thông tin giao nhận & thanh toán</h3>
            <div className="flex items-start gap-2.5 text-gray-600">
              <MapPin className="h-4 w-4 text-gray-400 shrink-0 mt-0.5" />
              <div className="space-y-1">
                <p className="font-semibold text-gray-900">Địa chỉ giao hàng</p>
                <p>{order.deliveryAddress}</p>
                <a
                  href={buildGoogleMapsPlaceUrl({
                    lat: order.deliveryLat,
                    lng: order.deliveryLng,
                    address: order.deliveryAddress,
                  })}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#EE4D2D] hover:underline"
                >
                  Xem vị trí trên Google Maps <ExternalLink className="h-3 w-3" />
                </a>
              </div>
            </div>
            <div className="flex items-start gap-2.5 text-gray-600">
              <Phone className="h-4 w-4 text-gray-400 shrink-0 mt-0.5" />
              <div>
                <p className="font-semibold text-gray-900">Số điện thoại</p>
                <p>{order.phone}</p>
              </div>
            </div>
            <div className="flex items-start gap-2.5 text-gray-600">
              <CreditCard className="h-4 w-4 text-gray-400 shrink-0 mt-0.5" />
              <div>
                <p className="font-semibold text-gray-900">Thanh toán</p>
                <p>
                  Phương thức:{' '}
                  <span className="font-bold uppercase">
                    {order.payment.method === 'wallet' ? 'Ví điện tử' : 'Tiền mặt (COD)'}
                  </span>
                </p>
              </div>
            </div>
            {order.note && (
              <div className="rounded-xl bg-gray-50 px-3 py-2 text-gray-700">
                <span className="font-semibold">Ghi chú:</span> {order.note}
              </div>
            )}
          </Card>
        </div>

        {/* Saga History Log */}
        <Card className="lg:col-span-5 p-5">
          <h3 className="text-sm font-bold text-gray-900 mb-4 flex items-center gap-2">
            <Clock className="h-4 w-4 text-[#EE4D2D]" />
            Nhật ký chuyển trạng thái Saga
          </h3>
          <div className="space-y-4">
            {(order.history || []).map((entry, idx) => (
              <div key={idx} className="relative pl-5 border-l-2 border-gray-200 last:border-l-transparent">
                <span
                  className={cn(
                    'absolute -left-[7px] top-1 h-3 w-3 rounded-full ring-4 ring-white',
                    ORDER_STATUS_META[entry.status]?.dotColor || 'bg-gray-400',
                  )}
                />
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-bold text-gray-900">
                    {ORDER_STATUS_META[entry.status]?.label || entry.status}
                  </span>
                  <span className="text-[10px] font-mono text-gray-400">{formatDateTime(entry.at)}</span>
                </div>
                <p className="text-[11px] text-gray-500 mt-0.5">
                  Tác nhân:{' '}
                  <span className="font-semibold text-gray-700">
                    {ACTOR_LABELS[entry.actor] || entry.actor}
                  </span>
                </p>
                {entry.note && <p className="text-xs text-gray-600 mt-1 bg-gray-50 rounded-lg px-2.5 py-1.5">{entry.note}</p>}
              </div>
            ))}
          </div>
        </Card>
      </div>

      {/* Cancel Modal */}
      <Modal
        open={cancelOpen}
        onClose={() => setCancelOpen(false)}
        title="Xác nhận huỷ đơn hàng"
        description={
          order.payment.status === 'paid'
            ? 'Đơn hàng đã trừ tiền ví — khi huỷ, Payment Service sẽ tự động hoàn lại tiền vào ví qua RabbitMQ Saga.'
            : 'Đơn hàng sẽ chuyển sang trạng thái Đã huỷ.'
        }
      >
        <div className="space-y-4">
          <Input
            label="Lý do huỷ (tuỳ chọn)"
            value={cancelReason}
            onChange={(e) => setCancelReason(e.target.value)}
            placeholder="VD: Đổi ý, đặt nhầm món..."
          />
          <div className="flex justify-end gap-2">
            <Button variant="outline" onClick={() => setCancelOpen(false)}>
              Đóng
            </Button>
            <Button variant="danger" loading={cancelMutation.isPending} onClick={() => cancelMutation.mutate()}>
              Xác nhận huỷ đơn
            </Button>
          </div>
        </div>
      </Modal>
    </div>
  );
}
