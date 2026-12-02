import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Ban, CheckCircle2, MapPin, RefreshCw, Store, XCircle } from 'lucide-react';
import { toast } from 'sonner';
import { RestaurantStatusBadge } from '@/components/common/StatusBadge';
import { Button, Card, EmptyState, ErrorState, Pagination, Skeleton } from '@/components/ui/primitives';
import { api } from '@/lib/api-client';
import { cn, formatVnd } from '@/lib/format';
import { FALLBACK_FOOD_IMAGE, resolveRestaurantMedia } from '@/lib/media';
import type { RestaurantStatus } from '@/types/api';

const TABS: { status: RestaurantStatus; label: string }[] = [
  { status: 'pending', label: 'Chờ duyệt' },
  { status: 'approved', label: 'Đã duyệt' },
  { status: 'rejected', label: 'Bị từ chối' },
  { status: 'suspended', label: 'Tạm đình chỉ' },
];

export function AdminRestaurantsPage() {
  const [status, setStatus] = useState<RestaurantStatus>('pending');
  const [page, setPage] = useState(1);
  const qc = useQueryClient();

  const { data, isLoading, isError, error, isFetching, refetch } = useQuery({
    queryKey: ['admin-restaurants', { status, page }],
    queryFn: () => api.listRestaurants({ status, page, limit: 12 }),
  });

  const setStatusMutation = useMutation({
    mutationFn: ({ id, nextStatus }: { id: string; nextStatus: RestaurantStatus }) =>
      api.setRestaurantStatus(id, nextStatus),
    onSuccess: (updated) => {
      qc.invalidateQueries({ queryKey: ['admin-restaurants'] });
      qc.invalidateQueries({ queryKey: ['admin-kpi-pending-rests'] });
      qc.invalidateQueries({ queryKey: ['admin-kpi-approved-rests'] });
      toast.success(`Nhà hàng "${updated.name}" đã chuyển sang trạng thái "${updated.status}"`);
    },
    onError: (err: any) => toast.error(err?.message || 'Không thể cập nhật trạng thái nhà hàng'),
  });

  const items = data?.items ?? [];

  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-extrabold text-gray-900">Duyệt & Kiểm duyệt nhà hàng</h1>
          <p className="text-xs text-gray-500 mt-0.5">
            Phê duyệt nhà hàng mới đăng ký từ Chủ quán hoặc đình chỉ quán vi phạm.
          </p>
        </div>
        <Button variant="outline" size="sm" onClick={() => refetch()}>
          <RefreshCw className={cn('h-3.5 w-3.5', isFetching && 'animate-spin')} />
          Làm mới
        </Button>
      </div>

      {/* Status tabs */}
      <div className="flex items-center gap-2 overflow-x-auto pb-1">
        {TABS.map((t) => (
          <button
            key={t.status}
            type="button"
            onClick={() => {
              setStatus(t.status);
              setPage(1);
            }}
            className={cn(
              'px-4 py-2 rounded-xl text-xs font-bold border whitespace-nowrap transition',
              status === t.status
                ? 'bg-gray-900 text-white border-gray-900'
                : 'bg-white text-gray-700 border-gray-200 hover:bg-gray-50',
            )}
          >
            {t.label}
          </button>
        ))}
      </div>

      {isLoading ? (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {Array.from({ length: 6 }).map((_, i) => (
            <Skeleton key={i} className="h-56 w-full" />
          ))}
        </div>
      ) : isError ? (
        <ErrorState message={(error as Error)?.message || 'Không thể tải danh sách nhà hàng'} onRetry={refetch} />
      ) : items.length === 0 ? (
        <EmptyState
          icon={<Store className="h-6 w-6" />}
          title="Không có nhà hàng ở trạng thái này"
          description="Khi chủ quán đăng ký nhà hàng mới, hồ sơ sẽ xuất hiện trong mục Chờ duyệt."
        />
      ) : (
        <>
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
            {items.map((r) => {
              const media = resolveRestaurantMedia(r.imageUrl, r.name);
              return (
                <Card key={r.id} className="overflow-hidden flex flex-col">
                  <div className="h-36 relative" style={{ backgroundColor: media.fallbackBg }}>
                    <img
                      src={media.url}
                      alt={r.name}
                      onError={(e) => {
                        e.currentTarget.src = FALLBACK_FOOD_IMAGE;
                      }}
                      className="w-full h-full object-cover"
                    />
                    <div className="absolute top-3 left-3">
                      <RestaurantStatusBadge status={r.status} />
                    </div>
                  </div>
                  <div className="p-4 flex-1 flex flex-col justify-between gap-4">
                    <div>
                      <h3 className="text-sm font-bold text-gray-900">{r.name}</h3>
                      <p className="text-xs text-gray-500 mt-1 flex items-center gap-1">
                        <MapPin className="h-3.5 w-3.5 shrink-0" /> {r.address}
                      </p>
                      <p className="text-[11px] text-gray-400 mt-1">
                        Phí giao: {formatVnd(r.deliveryFee)} · {r.isOpen ? 'Đang mở' : 'Đang đóng'}
                      </p>
                    </div>

                    <div className="flex flex-wrap gap-2 pt-3 border-t border-gray-100">
                      {r.status !== 'approved' && (
                        <Button
                          size="xs"
                          variant="success"
                          loading={setStatusMutation.isPending}
                          onClick={() => setStatusMutation.mutate({ id: r.id, nextStatus: 'approved' })}
                        >
                          <CheckCircle2 className="h-3.5 w-3.5" />
                          Duyệt quán
                        </Button>
                      )}
                      {r.status === 'pending' && (
                        <Button
                          size="xs"
                          variant="danger"
                          loading={setStatusMutation.isPending}
                          onClick={() => setStatusMutation.mutate({ id: r.id, nextStatus: 'rejected' })}
                        >
                          <XCircle className="h-3.5 w-3.5" />
                          Từ chối
                        </Button>
                      )}
                      {r.status === 'approved' && (
                        <Button
                          size="xs"
                          variant="outline"
                          className="text-red-600 hover:bg-red-50 hover:border-red-200"
                          loading={setStatusMutation.isPending}
                          onClick={() => setStatusMutation.mutate({ id: r.id, nextStatus: 'suspended' })}
                        >
                          <Ban className="h-3.5 w-3.5" />
                          Đình chỉ
                        </Button>
                      )}
                    </div>
                  </div>
                </Card>
              );
            })}
          </div>

          <Pagination
            page={data?.page ?? page}
            limit={data?.limit ?? 12}
            total={data?.total ?? 0}
            onPageChange={setPage}
          />
        </>
      )}
    </div>
  );
}
