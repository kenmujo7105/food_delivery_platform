import { useState } from 'react';
import { Link } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { ArrowRight, Clock, ReceiptText, RefreshCw, Store } from 'lucide-react';
import { OrderStatusBadge, PaymentStatusBadge } from '@/components/common/StatusBadge';
import { Button, Card, EmptyState, ErrorState, Pagination, Skeleton } from '@/components/ui/primitives';
import { api } from '@/lib/api-client';
import { cn, formatDateTime, formatVnd, shortId } from '@/lib/format';

const STATUS_TABS = [
  { key: '', label: 'Tất cả' },
  { key: 'pending_payment,placed,confirmed,preparing,ready_for_pickup,delivering', label: 'Đang xử lý' },
  { key: 'delivered', label: 'Đã giao' },
  { key: 'cancelled', label: 'Đã huỷ' },
];

export function OrdersPage() {
  const [statusFilter, setStatusFilter] = useState('');
  const [page, setPage] = useState(1);

  const { data, isLoading, isError, error, isFetching, refetch } = useQuery({
    queryKey: ['my-orders', { statusFilter, page }],
    queryFn: () =>
      api.myOrders({
        status: statusFilter || undefined,
        page,
        limit: 10,
      }),
    refetchInterval: 8_000,
    refetchIntervalInBackground: false,
  });

  const orders = data?.items ?? [];

  return (
    <div className="max-w-4xl mx-auto space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-extrabold text-gray-900">Đơn hàng của tôi</h1>
          <p className="text-xs text-gray-500 mt-0.5">Theo dõi trạng thái đơn và luồng xử lý Saga theo thời gian thực.</p>
        </div>
        <Button variant="outline" size="sm" onClick={() => refetch()}>
          <RefreshCw className={cn('h-3.5 w-3.5', isFetching && 'animate-spin')} />
          Làm mới
        </Button>
      </div>

      {/* Filter tabs */}
      <div className="flex items-center gap-2 overflow-x-auto pb-1">
        {STATUS_TABS.map((tab) => (
          <button
            key={tab.key}
            type="button"
            onClick={() => {
              setStatusFilter(tab.key);
              setPage(1);
            }}
            className={cn(
              'px-3.5 py-1.5 rounded-full text-xs font-semibold border whitespace-nowrap transition',
              statusFilter === tab.key
                ? 'bg-[#EE4D2D] text-white border-[#EE4D2D]'
                : 'bg-white text-gray-700 border-gray-200 hover:border-gray-300',
            )}
          >
            {tab.label}
          </button>
        ))}
      </div>

      {isLoading ? (
        <div className="space-y-3">
          {Array.from({ length: 4 }).map((_, i) => (
            <Skeleton key={i} className="h-28 w-full" />
          ))}
        </div>
      ) : isError ? (
        <ErrorState message={(error as Error)?.message || 'Không thể tải danh sách đơn hàng'} onRetry={refetch} />
      ) : orders.length === 0 ? (
        <EmptyState
          icon={<ReceiptText className="h-6 w-6" />}
          title="Chưa có đơn hàng nào"
          description="Bắt đầu đặt món từ các nhà hàng đang mở cửa nhé!"
          action={
            <Link to="/">
              <Button>Đặt món ngay</Button>
            </Link>
          }
        />
      ) : (
        <>
          <div className="space-y-3">
            {orders.map((order) => (
              <Link key={order.id} to={`/orders/${order.id}`} className="block">
                <Card className="p-4 sm:p-5 hover:border-[#EE4D2D]/50 hover:shadow-md transition">
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-3 border-b border-gray-100">
                    <div className="flex items-center gap-2.5 min-w-0">
                      <div className="h-9 w-9 rounded-xl bg-orange-50 text-[#EE4D2D] flex items-center justify-center shrink-0">
                        <Store className="h-4 w-4" />
                      </div>
                      <div className="min-w-0">
                        <h3 className="text-sm font-bold text-gray-900 truncate">{order.restaurant.name}</h3>
                        <div className="flex items-center gap-2 text-[11px] text-gray-500 mt-0.5">
                          <span className="font-mono font-semibold text-gray-700">{shortId(order.id)}</span>
                          <span>·</span>
                          <span className="inline-flex items-center gap-1">
                            <Clock className="h-3 w-3" /> {formatDateTime(order.createdAt)}
                          </span>
                        </div>
                      </div>
                    </div>

                    <div className="flex items-center gap-2 flex-wrap">
                      <OrderStatusBadge status={order.status} />
                      <PaymentStatusBadge status={order.payment.status} />
                    </div>
                  </div>

                  <div className="pt-3 flex items-center justify-between gap-3">
                    <div className="text-xs text-gray-600 truncate">
                      <span className="uppercase font-bold text-gray-400 mr-1.5">
                        {order.payment.method === 'wallet' ? 'VÍ' : 'COD'}
                      </span>
                      <span>{order.deliveryAddress}</span>
                    </div>
                    <div className="flex items-center gap-3 shrink-0">
                      <span className="text-sm font-extrabold text-[#EE4D2D] tabular-nums">
                        {formatVnd(order.total)}
                      </span>
                      <span className="text-xs font-semibold text-gray-500 inline-flex items-center gap-1">
                        Chi tiết <ArrowRight className="h-3.5 w-3.5" />
                      </span>
                    </div>
                  </div>
                </Card>
              </Link>
            ))}
          </div>

          <Pagination
            page={data?.page ?? page}
            limit={data?.limit ?? 10}
            total={data?.total ?? 0}
            onPageChange={setPage}
          />
        </>
      )}
    </div>
  );
}
