import { useState } from 'react';
import { Link } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { ExternalLink, RefreshCw, XCircle } from 'lucide-react';
import { toast } from 'sonner';
import {
  DeliveryStatusBadge,
  OrderStatusBadge,
  PaymentRecordStatusBadge,
  PaymentStatusBadge,
} from '@/components/common/StatusBadge';
import { Button, Card, EmptyState, Pagination, Skeleton } from '@/components/ui/primitives';
import { api } from '@/lib/api-client';
import { cn, formatDateTime, formatVnd, shortId } from '@/lib/format';
import type { PaymentRecordStatus } from '@/types/api';

export function AdminOperationsPage() {
  const [tab, setTab] = useState<'orders' | 'payments' | 'deliveries'>('orders');
  const [orderStatus, setOrderStatus] = useState('');
  const [orderPage, setOrderPage] = useState(1);
  const [paymentStatus, setPaymentStatus] = useState<PaymentRecordStatus | ''>('');
  const [paymentPage, setPaymentPage] = useState(1);
  const qc = useQueryClient();

  const ordersQuery = useQuery({
    queryKey: ['admin-orders', { orderStatus, orderPage }],
    queryFn: () => api.allOrders({ status: orderStatus || undefined, page: orderPage, limit: 15 }),
    enabled: tab === 'orders',
  });

  const paymentsQuery = useQuery({
    queryKey: ['admin-payments', { paymentStatus, paymentPage }],
    queryFn: () =>
      api.allPayments({
        status: paymentStatus || undefined,
        page: paymentPage,
        limit: 15,
      }),
    enabled: tab === 'payments',
  });

  const deliveriesQuery = useQuery({
    queryKey: ['admin-deliveries'],
    queryFn: api.listDeliveries,
    enabled: tab === 'deliveries',
  });

  const cancelOrder = useMutation({
    mutationFn: (id: string) => api.cancelOrder(id, 'Admin huỷ đơn từ trang quản trị'),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['admin-orders'] });
      toast.success('Đã huỷ đơn hàng');
    },
    onError: (err: any) => toast.error(err?.message || 'Không thể huỷ đơn'),
  });

  function refreshCurrent() {
    if (tab === 'orders') ordersQuery.refetch();
    else if (tab === 'payments') paymentsQuery.refetch();
    else deliveriesQuery.refetch();
  }

  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-extrabold text-gray-900">Giám sát Đơn hàng · Thanh toán · Vận chuyển</h1>
          <p className="text-xs text-gray-500 mt-0.5">
            Tổng hợp dữ liệu liên service (Order, Payment, Delivery) cho quản trị viên.
          </p>
        </div>
        <Button variant="outline" size="sm" onClick={refreshCurrent}>
          <RefreshCw className="h-3.5 w-3.5" />
          Làm mới
        </Button>
      </div>

      {/* Tabs */}
      <div className="flex items-center gap-2 border-b border-gray-200">
        {[
          { id: 'orders' as const, label: 'Đơn hàng (Order Service)' },
          { id: 'payments' as const, label: 'Thanh toán (Payment Service)' },
          { id: 'deliveries' as const, label: 'Vận chuyển (Delivery Service)' },
        ].map((t) => (
          <button
            key={t.id}
            type="button"
            onClick={() => setTab(t.id)}
            className={cn(
              'px-4 py-2.5 text-xs font-bold border-b-2 -mb-px transition',
              tab === t.id
                ? 'border-[#EE4D2D] text-[#EE4D2D]'
                : 'border-transparent text-gray-500 hover:text-gray-800',
            )}
          >
            {t.label}
          </button>
        ))}
      </div>

      {/* Tab 1: Orders */}
      {tab === 'orders' && (
        <div className="space-y-4">
          <div className="flex items-center gap-2">
            <select
              id="admin-ops-order-status"
              name="orderStatus"
              aria-label="Lọc theo trạng thái đơn hàng"
              value={orderStatus}
              onChange={(e) => {
                setOrderStatus(e.target.value);
                setOrderPage(1);
              }}
              className="h-9 px-3 rounded-xl border border-gray-200 bg-white text-xs font-semibold text-gray-700"
            >
              <option value="">Tất cả trạng thái đơn</option>
              <option value="pending_payment">Chờ thanh toán</option>
              <option value="placed">Đã đặt</option>
              <option value="confirmed">Đã xác nhận</option>
              <option value="preparing">Đang chế biến</option>
              <option value="ready_for_pickup">Chờ lấy</option>
              <option value="delivering">Đang giao</option>
              <option value="delivered">Đã giao</option>
              <option value="cancelled">Đã huỷ</option>
            </select>
          </div>

          {ordersQuery.isLoading ? (
            <Skeleton className="h-64 w-full" />
          ) : (ordersQuery.data?.items.length ?? 0) === 0 ? (
            <EmptyState title="Chưa có đơn hàng nào" />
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
                      <th className="px-4 py-3 font-semibold text-right">Thao tác</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-gray-100">
                    {ordersQuery.data!.items.map((o) => {
                      const canCancel = ['pending_payment', 'placed', 'confirmed'].includes(o.status);
                      return (
                        <tr key={o.id} className="hover:bg-gray-50/70">
                          <td className="px-4 py-3 font-mono font-bold">
                            <Link
                              to={`/orders/${o.id}`}
                              className="text-[#EE4D2D] hover:underline inline-flex items-center gap-1"
                            >
                              {shortId(o.id)} <ExternalLink className="h-3 w-3" />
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
                          <td className="px-4 py-3 text-right">
                            {canCancel && (
                              <Button
                                size="xs"
                                variant="outline"
                                className="text-red-600 hover:bg-red-50 hover:border-red-200"
                                loading={cancelOrder.isPending}
                                onClick={() => cancelOrder.mutate(o.id)}
                              >
                                <XCircle className="h-3.5 w-3.5" />
                                Huỷ
                              </Button>
                            )}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
              <div className="px-4 pb-4">
                <Pagination
                  page={ordersQuery.data!.page}
                  limit={ordersQuery.data!.limit}
                  total={ordersQuery.data!.total}
                  onPageChange={setOrderPage}
                />
              </div>
            </Card>
          )}
        </div>
      )}

      {/* Tab 2: Payments */}
      {tab === 'payments' && (
        <div className="space-y-4">
          <div className="flex items-center gap-2">
            <select
              id="admin-ops-payment-status"
              name="paymentStatus"
              aria-label="Lọc theo trạng thái thanh toán"
              value={paymentStatus}
              onChange={(e) => {
                setPaymentStatus(e.target.value as PaymentRecordStatus | '');
                setPaymentPage(1);
              }}
              className="h-9 px-3 rounded-xl border border-gray-200 bg-white text-xs font-semibold text-gray-700"
            >
              <option value="">Tất cả trạng thái thanh toán</option>
              <option value="pending">Đang chờ</option>
              <option value="succeeded">Thành công</option>
              <option value="failed">Thất bại</option>
              <option value="refunded">Đã hoàn tiền</option>
              <option value="cancelled">Đã huỷ</option>
            </select>
          </div>

          {paymentsQuery.isLoading ? (
            <Skeleton className="h-64 w-full" />
          ) : (paymentsQuery.data?.items.length ?? 0) === 0 ? (
            <EmptyState title="Chưa có giao dịch thanh toán nào" />
          ) : (
            <Card className="overflow-hidden">
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="bg-gray-50 border-b border-gray-100 text-gray-500">
                    <tr>
                      <th className="px-4 py-3 font-semibold">Đơn hàng</th>
                      <th className="px-4 py-3 font-semibold">Phương thức</th>
                      <th className="px-4 py-3 font-semibold">Số tiền</th>
                      <th className="px-4 py-3 font-semibold">Trạng thái</th>
                      <th className="px-4 py-3 font-semibold">Lý do lỗi</th>
                      <th className="px-4 py-3 font-semibold">Thời gian</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-gray-100">
                    {paymentsQuery.data!.items.map((p) => (
                      <tr key={p.id} className="hover:bg-gray-50/70">
                        <td className="px-4 py-3 font-mono font-bold">
                          <Link to={`/orders/${p.orderId}`} className="text-[#EE4D2D] hover:underline">
                            {shortId(p.orderId)}
                          </Link>
                        </td>
                        <td className="px-4 py-3 uppercase font-bold text-gray-600">{p.method}</td>
                        <td className="px-4 py-3 font-bold tabular-nums">{formatVnd(p.amount)}</td>
                        <td className="px-4 py-3">
                          <PaymentRecordStatusBadge status={p.status} />
                        </td>
                        <td className="px-4 py-3 text-red-600">{p.failureReason || '—'}</td>
                        <td className="px-4 py-3 text-gray-500">{formatDateTime(p.createdAt)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <div className="px-4 pb-4">
                <Pagination
                  page={paymentsQuery.data!.page}
                  limit={paymentsQuery.data!.limit}
                  total={paymentsQuery.data!.total}
                  onPageChange={setPaymentPage}
                />
              </div>
            </Card>
          )}
        </div>
      )}

      {/* Tab 3: Deliveries */}
      {tab === 'deliveries' && (
        <>
          {deliveriesQuery.isLoading ? (
            <Skeleton className="h-64 w-full" />
          ) : (deliveriesQuery.data?.length ?? 0) === 0 ? (
            <EmptyState title="Chưa có phiếu vận chuyển nào" />
          ) : (
            <Card className="overflow-hidden">
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="bg-gray-50 border-b border-gray-100 text-gray-500">
                    <tr>
                      <th className="px-4 py-3 font-semibold">Phiếu #</th>
                      <th className="px-4 py-3 font-semibold">Đơn hàng</th>
                      <th className="px-4 py-3 font-semibold">Nhà hàng</th>
                      <th className="px-4 py-3 font-semibold">Địa chỉ giao</th>
                      <th className="px-4 py-3 font-semibold">Trạng thái</th>
                      <th className="px-4 py-3 font-semibold">Cập nhật</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-gray-100">
                    {deliveriesQuery.data!.map((d) => (
                      <tr key={d.id} className="hover:bg-gray-50/70">
                        <td className="px-4 py-3 font-mono font-bold">#{d.id}</td>
                        <td className="px-4 py-3 font-mono">
                          <Link to={`/orders/${d.order_id}`} className="text-[#EE4D2D] hover:underline font-bold">
                            {shortId(d.order_id)}
                          </Link>
                        </td>
                        <td className="px-4 py-3 font-semibold text-gray-900">{d.restaurant_name || '—'}</td>
                        <td className="px-4 py-3 text-gray-600 max-w-[260px] truncate">{d.customer_address || '—'}</td>
                        <td className="px-4 py-3">
                          <DeliveryStatusBadge status={d.status} />
                        </td>
                        <td className="px-4 py-3 text-gray-500">{formatDateTime(d.updated_at)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </Card>
          )}
        </>
      )}
    </div>
  );
}
