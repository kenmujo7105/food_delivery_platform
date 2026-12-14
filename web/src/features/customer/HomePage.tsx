import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { Clock, MapPin, Search, Sparkles, Star, Truck } from 'lucide-react';
import { EmptyState, ErrorState, Pagination, Skeleton } from '@/components/ui/primitives';
import { api } from '@/lib/api-client';
import { cn, formatVnd } from '@/lib/format';
import { FALLBACK_FOOD_IMAGE, resolveRestaurantMedia } from '@/lib/media';

type SortOption = 'rating' | 'newest' | 'deliveryFee';

export function HomePage() {
  const [searchInput, setSearchInput] = useState('');
  const [search, setSearch] = useState('');
  const [cuisine, setCuisine] = useState('');
  const [sort, setSort] = useState<SortOption>('rating');
  const [page, setPage] = useState(1);

  useEffect(() => {
    const t = setTimeout(() => {
      setSearch(searchInput.trim());
      setPage(1);
    }, 300);
    return () => clearTimeout(t);
  }, [searchInput]);

  const { data: cuisines = [] } = useQuery({
    queryKey: ['cuisines'],
    queryFn: api.listCuisines,
    staleTime: 60_000,
  });

  const {
    data,
    isLoading,
    isError,
    error,
    refetch,
  } = useQuery({
    queryKey: ['restaurants', { search, cuisine, sort, page }],
    queryFn: () =>
      api.listRestaurants({
        search: search || undefined,
        cuisine: cuisine || undefined,
        sort,
        page,
        limit: 12,
      }),
  });

  const restaurants = data?.items ?? [];

  return (
    <div className="space-y-6">
      {/* Hero Banner */}
      <section className="relative overflow-hidden rounded-3xl bg-gradient-to-r from-[#EE4D2D] via-[#F25C3B] to-[#FF7B47] text-white p-6 sm:p-10 shadow-md">
        <div className="relative z-10 max-w-2xl">
          <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-white/15 backdrop-blur text-xs font-semibold mb-3">
            <Sparkles className="h-3.5 w-3.5" />
            Giao nhanh nóng hổi · Thanh toán Ví & COD tự động qua Saga
          </div>
          <h1 className="text-2xl sm:text-4xl font-extrabold tracking-tight leading-tight">
            Hôm nay bạn muốn ăn gì?
          </h1>
          <p className="text-sm text-white/90 mt-2">
            Khám phá hàng loạt quán ăn ngon gần bạn — đặt món trong tích tắc và theo dõi hành trình đơn hàng theo thời gian thực.
          </p>

          {/* Search bar */}
          <div className="mt-5 relative max-w-xl">
            <Search className="h-4 w-4 text-gray-400 absolute left-4 top-1/2 -translate-y-1/2" />
            <input
              id="home-restaurant-search"
              name="search"
              type="text"
              aria-label="Tìm kiếm nhà hàng hoặc món ăn"
              value={searchInput}
              onChange={(e) => setSearchInput(e.target.value)}
              placeholder="Tìm theo tên quán, món ăn hoặc địa chỉ (VD: Phở, Sushi, Q.1)..."
              className="w-full h-12 pl-11 pr-4 rounded-2xl bg-white text-gray-900 placeholder:text-gray-400 text-sm shadow-lg focus:outline-none focus:ring-4 focus:ring-white/30"
            />
          </div>
        </div>
        <div className="hidden lg:block absolute -right-12 -bottom-14 h-64 w-64 rounded-full bg-white/10 blur-2xl" />
      </section>

      {/* Filter & Sort bar */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex items-center gap-2 overflow-x-auto pb-1">
          <button
            type="button"
            onClick={() => {
              setCuisine('');
              setPage(1);
            }}
            className={cn(
              'px-3.5 py-1.5 rounded-full text-xs font-semibold border whitespace-nowrap transition',
              cuisine === ''
                ? 'bg-[#EE4D2D] text-white border-[#EE4D2D] shadow-xs'
                : 'bg-white text-gray-700 border-gray-200 hover:border-gray-300',
            )}
          >
            Tất cả
          </button>
          {cuisines.map((c) => (
            <button
              key={c}
              type="button"
              onClick={() => {
                setCuisine(c);
                setPage(1);
              }}
              className={cn(
                'px-3.5 py-1.5 rounded-full text-xs font-semibold border whitespace-nowrap transition',
                cuisine === c
                  ? 'bg-[#EE4D2D] text-white border-[#EE4D2D] shadow-xs'
                  : 'bg-white text-gray-700 border-gray-200 hover:border-gray-300',
              )}
            >
              {c}
            </button>
          ))}
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <span className="text-xs text-gray-500">Sắp xếp:</span>
          <select
            id="home-restaurant-sort"
            name="sort"
            aria-label="Sắp xếp nhà hàng"
            value={sort}
            onChange={(e) => {
              setSort(e.target.value as SortOption);
              setPage(1);
            }}
            className="h-9 px-3 rounded-xl border border-gray-200 bg-white text-xs font-semibold text-gray-700 focus:outline-none focus:ring-2 focus:ring-[#EE4D2D]/20"
          >
            <option value="rating">Đánh giá cao nhất</option>
            <option value="deliveryFee">Phí giao thấp nhất</option>
            <option value="newest">Mới nhất</option>
          </select>
        </div>
      </div>

      {/* Restaurant Grid */}
      {isLoading ? (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-5">
          {Array.from({ length: 6 }).map((_, i) => (
            <div key={i} className="bg-white rounded-2xl border border-gray-200 overflow-hidden">
              <Skeleton className="h-44 rounded-none" />
              <div className="p-4 space-y-2.5">
                <Skeleton className="h-5 w-2/3" />
                <Skeleton className="h-3.5 w-full" />
                <Skeleton className="h-3.5 w-1/2" />
              </div>
            </div>
          ))}
        </div>
      ) : isError ? (
        <ErrorState message={(error as Error)?.message || 'Không thể tải danh sách nhà hàng'} onRetry={refetch} />
      ) : restaurants.length === 0 ? (
        <EmptyState
          title="Không tìm thấy nhà hàng phù hợp"
          description="Thử thay đổi từ khoá tìm kiếm hoặc xoá bộ lọc ẩm thực."
        />
      ) : (
        <>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-5">
            {restaurants.map((r) => {
              const media = resolveRestaurantMedia(r.imageUrl, r.name);
              return (
                <Link
                  key={r.id}
                  to={`/restaurants/${r.id}`}
                  className="group bg-white rounded-2xl border border-gray-200/80 overflow-hidden shadow-[0_1px_2px_rgba(0,0,0,0.03)] hover:shadow-lg hover:-translate-y-0.5 transition-all duration-200 flex flex-col"
                >
                  <div className="relative h-44 overflow-hidden" style={{ backgroundColor: media.fallbackBg }}>
                    <img
                      src={media.url}
                      alt={r.name}
                      onError={(e) => {
                        e.currentTarget.src = FALLBACK_FOOD_IMAGE;
                      }}
                      className="w-full h-full object-cover group-hover:scale-105 transition duration-500"
                    />
                    <div className="absolute top-3 left-3 flex items-center gap-1.5">
                      <span
                        className={cn(
                          'px-2.5 py-0.5 rounded-full text-[11px] font-bold shadow-sm',
                          r.isOpen ? 'bg-emerald-500 text-white' : 'bg-gray-900/85 text-white',
                        )}
                      >
                        {r.isOpen ? 'Đang mở cửa' : 'Tạm đóng'}
                      </span>
                    </div>
                    <div className="absolute bottom-3 right-3 px-2 py-1 rounded-lg bg-white/95 backdrop-blur text-xs font-bold text-gray-900 flex items-center gap-1 shadow-sm">
                      <Star className="h-3.5 w-3.5 text-amber-400 fill-amber-400" />
                      <span>{Number(r.rating || 0).toFixed(1)}</span>
                      <span className="text-[10px] font-normal text-gray-400">({r.ratingCount || 0})</span>
                    </div>
                  </div>

                  <div className="p-4 flex-1 flex flex-col justify-between">
                    <div>
                      <h2 className="text-base font-bold text-gray-900 group-hover:text-[#EE4D2D] transition line-clamp-1">
                        {r.name}
                      </h2>
                      <p className="text-xs text-gray-500 mt-1 flex items-center gap-1 line-clamp-1">
                        <MapPin className="h-3.5 w-3.5 shrink-0 text-gray-400" />
                        {r.address}
                      </p>

                      {r.cuisines?.length > 0 && (
                        <div className="flex flex-wrap gap-1.5 mt-2.5">
                          {r.cuisines.slice(0, 3).map((tag) => (
                            <span
                              key={tag}
                              className="px-2 py-0.5 rounded-md bg-gray-100 text-gray-600 text-[11px] font-medium"
                            >
                              {tag}
                            </span>
                          ))}
                        </div>
                      )}
                    </div>

                    <div className="mt-4 pt-3 border-t border-gray-100 flex items-center justify-between text-xs text-gray-600">
                      <span className="inline-flex items-center gap-1">
                        <Clock className="h-3.5 w-3.5 text-gray-400" />
                        ~{r.estimatedDeliveryMinutes || 25} phút
                      </span>
                      <span className="inline-flex items-center gap-1 font-semibold text-gray-800 tabular-nums">
                        <Truck className="h-3.5 w-3.5 text-[#EE4D2D]" />
                        {formatVnd(r.deliveryFee)}
                      </span>
                    </div>
                  </div>
                </Link>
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
