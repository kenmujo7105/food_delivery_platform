import { useState } from 'react';
import { Link } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Check, ChefHat, Clock, ExternalLink, PackageCheck, Radio, RefreshCw, X } from 'lucide-react';
import { toast } from 'sonner';
import { OrderStatusBadge, PaymentStatusBadge } from '@/components/common/StatusBadge';
import { Button, Card, EmptyState, ErrorState, Input, Modal, Skeleton } from '@/components/ui/primitives';
import { api } from '@/lib/api-client';
import { cn, formatDateTime, formatVnd, shortId } from '@/lib/format';
import type { Order, OrderStatus } from '@/types/api';

const KANBAN_COLUMNS: {
  status: OrderStatus;
  title: string;
  accent: string;
  nextStatus?: OrderStatus;
  nextLabel?: string;
  canReject?: boolean;
}[] = [
  {
    status: 'placed',
    title: 'Đơn mới chờ nhận',
    accent: 'border-t-blue-500',
    nextStatus: 'confirmed',
    nextLabel: 'Xác nhận đơn',
    canReject: true,
  },
  {
    status: 'confirmed',
    title: 'Đã xác nhận',
    accent: 'border-t-indigo-500',
    nextStatus: 'preparing',
    nextLabel: 'Bắt đầu chế biến',
    canReject: true,
  },
  {
    status: 'preparing',
    title: 'Đang chế biến',
    accent: 'border-t-orange-500',
    nextStatus: 'ready_for_pickup',
    nextLabel: 'Sẵn sàng giao',
  },
  {
    status: 'ready_for_pickup',
    title: 'Chờ shipper lấy',
    accent: 'border-t-purple-500',
  },
];

export function OwnerOrdersKanbanPage() {
  const [view, setView] = useState<'kanban' | 'history'>('kanban');
  const [rejectOrder, setRejectOrder] = useState<Order | null>(null);
  const [rejectReason, setRejectReason] = useState('');
  const qc = useQueryClient();

  const { data, isLoading, isError, error, isFetching, refetch } = useQuery({
    queryKey: ['owner-orders'],
    queryFn: () => api.restaurantOrders({ limit: 100 }),
    refetchInterval: 5_000,
    refetchIntervalInBackground: false,
  });

  const updateStatus = useMutation({
    mutationFn: ({ id, status, note }: { id: string; status: OrderStatus; note?: string }) =>
      api.updateOrderStatus(id, status, note),
    onSuccess: (updated) => {
      qc.invalidateQueries({ queryKey: ['owner-orders'] });
      setRejectOrder(null);
      setRejectReason('');
      toast.success(`Đơn ${shortId(updated.id)} đã chuyển sang "${updated.status}"`);
    },
    onError: (err: any) => toast.error(err?.message || 'Không thể cập nhật trạng thái đơn'),
  });

  const orders = data?.items ?? [];
  const historyOrders = orders.filter((o) =>
    ['delivering', 'delivered', 'cancelled', 'pending_payment'].includes(o.status),
  );
  const activeCount = orders.filter((o) =>
    ['placed', 'confirmed', 'preparing', 'ready_for_pickup'].includes(o.status),
  ).length;

  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-extrabold text-gray-900 flex items-center gap-2">
            <ChefHat className="h-6 w-6 text-[#EE4D2D]" />
            Điều phối đơn bếp (Kanban)
          </h1>
          <p className="text-xs text-gray-500 mt-0.5">
            Khi quán xác nhận (<span className="font-mono">confirmed</span>), Delivery Service tự tạo phiếu giao cho
            Shipper nhận trước; Shipper chỉ bắt đầu giao sau khi quán báo <span className="font-mono">ready_for_pickup</span>.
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

      {/* View Switch */}
      <div className="flex items-center gap-2">
        <button
          type="button"
          onClick={() => setView('kanban')}
          className={cn(
            'px-4 py-2 rounded-xl text-xs font-bold border transition',
            view === 'kanban'
              ? 'bg-gray-900 text-white border-gray-900'
              : 'bg-white text-gray-700 border-gray-200 hover:bg-gray-50',
          )}
        >
          Bảng bếp đang xử lý ({activeCount})
        </button>
        <button
          type="button"
          onClick={() => setView('history')}
          className={cn(
            'px-4 py-2 rounded-xl text-xs font-bold border transition',
            view === 'history'
              ? 'bg-gray-900 text-white border-gray-900'
              : 'bg-white text-gray-700 border-gray-200 hover:bg-gray-50',
          )}
        >
          Đang giao / Lịch sử ({historyOrders.length})
        </button>
      </div>

      {isLoading ? (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-4">
          {Array.from({ length: 4 }).map((_, i) => (
            <Skeleton key={i} className="h-80 w-full" />
          ))}
        </div>
      ) : isError ? (
        <ErrorState message={(error as Error)?.message || 'Không thể tải danh sách đơn quán'} onRetry={refetch} />
      ) : view === 'kanban' ? (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-4 items-start">
          {KANBAN_COLUMNS.map((col) => {
            const colOrders = orders.filter((o) => o.status === col.status);
            return (
              <div
                key={col.status}
                className={cn(
                  'bg-gray-100/80 rounded-2xl border border-gray-200 border-t-4 p-3 space-y-3 min-h-[420px]',
                  col.accent,
                )}
              >
                <div className="flex items-center justify-between px-1">
                  <h2 className="text-xs font-extrabold text-gray-900 uppercase tracking-wide">{col.title}</h2>
                  <span className="h-5 min-w-5 px-1.5 rounded-full bg-white border border-gray-200 text-xs font-bold text-gray-700 flex items-center justify-center tabular-nums">
                    {colOrders.length}
                  </span>
                </div>

                {colOrders.length === 0 ? (
                  <div className="py-12 text-center text-xs text-gray-400">Không có đơn</div>
                ) : (
                  <div className="space-y-3">
                    {colOrders.map((order) => (
                      <Card key={order.id} className="p-3.5 space-y-2.5 shadow-xs">
                        <div className="flex items-start justify-between gap-2">
                          <div>
                            <div className="flex items-center gap-1.5">
                              <span className="font-mono text-xs font-extrabold text-gray-900">
                                {shortId(order.id)}
                              </span>
                              <Link
                                to={`/orders/${order.id}`}
                                className="text-gray-400 hover:text-[#EE4D2D]"
                                title="Xem chi tiết Saga"
                              >
                                <ExternalLink className="h-3 w-3" />
                              </Link>
                            </div>
                            <p className="text-xs font-bold text-[#EE4D2D] mt-0.5">{order.restaurant.name}</p>
                          </div>
                          <span className="text-xs font-extrabold text-gray-900 tabular-nums">
                            {formatVnd(order.total)}
                          </span>
                        </div>

                        <div className="text-[11px] text-gray-500 space-y-1">
                          <p className="flex items-center gap-1">
                            <Clock className="h-3 w-3 shrink-0" /> {formatDateTime(order.createdAt)}
                          </p>
                          <p className="truncate">Giao tới: {order.deliveryAddress}</p>
                          <p>SĐT: {order.phone}</p>
                          {order.note && (
                            <p className="bg-amber-50 text-amber-800 rounded-lg px-2 py-1">Ghi chú: {order.note}</p>
                          )}
                        </div>

                        <div className="flex items-center justify-between pt-1">
                          <PaymentStatusBadge status={order.payment.status} />
                          <span className="text-[10px] font-bold uppercase text-gray-400">{order.payment.method}</span>
                        </div>

                        {(col.nextStatus || col.canReject) && (
                          <div className="flex items-center gap-1.5 pt-2 border-t border-gray-100">
                            {col.nextStatus && (
                              <Button
                                size="xs"
                                className="flex-1"
                                loading={updateStatus.isPending}
                                onClick={() =>
                                  updateStatus.mutate({ id: order.id, status: col.nextStatus! })
                                }
                              >
                                {col.nextStatus === 'ready_for_pickup' ? (
                                  <PackageCheck className="h-3.5 w-3.5" />
                                ) : (
                                  <Check className="h-3.5 w-3.5" />
                                )}
                                {col.nextLabel}
                              </Button>
                            )}
                            {col.canReject && (
                              <Button
                                size="xs"
                                variant="outline"
                                className="text-red-600 hover:bg-red-50 hover:border-red-200"
                                onClick={() => setRejectOrder(order)}
                              >
                                <X className="h-3.5 w-3.5" />
                              </Button>
                            )}
                          </div>
                        )}
                      </Card>
                    ))}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      ) : historyOrders.length === 0 ? (
        <EmptyState title="Chưa có lịch sử đơn hàng" />
      ) : (
        <Card className="overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-gray-50 border-b border-gray-100 text-gray-500">
                <tr>
                  <th className="px-4 py-3 font-semibold">Mã đơn</th>
                  <th className="px-4 py-3 font-semibold">Nhà hàng</th>
                  <th className="px-4 py-3 font-semibold">Tổng tiền</th>
                  <th className="px-4 py-3 font-semibold">Trạng thái</th>
                  <th className="px-4 py-3 font-semibold">Thanh toán</th>
                  <th className="px-4 py-3 font-semibold">Thời gian</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-100">
                {historyOrders.map((o) => (
                  <tr key={o.id} className="hover:bg-gray-50/70">
                    <td className="px-4 py-3 font-mono font-bold">
                      <Link to={`/orders/${o.id}`} className="text-[#EE4D2D] hover:underline">
                        {shortId(o.id)}
                      </Link>
                    </td>
                    <td className="px-4 py-3 font-semibold text-gray-900">{o.restaurant.name}</td>
                    <td className="px-4 py-3 font-bold tabular-nums">{formatVnd(o.total)}</td>
                    <td className="px-4 py-3">
                      <OrderStatusBadge status={o.status} />
                    </td>
                    <td className="px-4 py-3">
                      <PaymentStatusBadge status={o.payment.status} />
                    </td>
                    <td className="px-4 py-3 text-gray-500">{formatDateTime(o.createdAt)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Card>
      )}

      {/* Reject Modal */}
      <Modal
        open={!!rejectOrder}
        onClose={() => setRejectOrder(null)}
        title={`Từ chối đơn ${shortId(rejectOrder?.id)}`}
        description="Nếu khách đã thanh toán bằng Ví, Payment Service sẽ tự động hoàn tiền."
      >
        <div className="space-y-4">
          <Input
            label="Lý do từ chối"
            value={rejectReason}
            onChange={(e) => setRejectReason(e.target.value)}
            placeholder="VD: Hết nguyên liệu, quán quá tải..."
          />
          <div className="flex justify-end gap-2">
            <Button variant="outline" onClick={() => setRejectOrder(null)}>
              Đóng
            </Button>
            <Button
              variant="danger"
              loading={updateStatus.isPending}
              onClick={() =>
                rejectOrder &&
                updateStatus.mutate({
                  id: rejectOrder.id,
                  status: 'cancelled',
                  note: rejectReason.trim() || 'Nhà hàng từ chối đơn',
                })
              }
            >
              Xác nhận từ chối
            </Button>
          </div>
        </div>
      </Modal>
    </div>
  );
}
