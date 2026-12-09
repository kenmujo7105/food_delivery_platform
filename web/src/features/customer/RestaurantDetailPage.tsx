import { useMemo, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import {
  ArrowLeft,
  Clock,
  MapPin,
  Minus,
  Phone,
  Plus,
  ShoppingBag,
  Star,
  Truck,
} from 'lucide-react';
import { toast } from 'sonner';
import { Button, Card, EmptyState, ErrorState, Modal, Skeleton } from '@/components/ui/primitives';
import { api } from '@/lib/api-client';
import { cn, formatVnd } from '@/lib/format';
import { FALLBACK_FOOD_IMAGE, resolveRestaurantMedia } from '@/lib/media';
import { useAuthStore } from '@/stores/auth.store';
import { selectCartSubtotal, useCartStore } from '@/stores/cart.store';
import type { MenuItem } from '@/types/api';

export function RestaurantDetailPage() {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const user = useAuthStore((s) => s.user);
  const {
    restaurant: cartRest,
    items: cartItems,
    addItem,
    replaceCartAndAdd,
    updateQuantity,
    clearCart,
  } = useCartStore();

  const [conflictItem, setConflictItem] = useState<MenuItem | null>(null);
  const [activeCategory, setActiveCategory] = useState<string>('Tất cả');

  const {
    data: restaurant,
    isLoading: loadingRest,
    isError: errorRest,
    error: restErr,
  } = useQuery({
    queryKey: ['restaurant', id],
    queryFn: () => api.getRestaurant(id!),
    enabled: !!id,
  });

  const { data: menu = [], isLoading: loadingMenu } = useQuery({
    queryKey: ['restaurant-menu', id],
    queryFn: () => api.getRestaurantMenu(id!),
    enabled: !!id,
  });

  const grouped = useMemo(() => {
    const map = new Map<string, MenuItem[]>();
    for (const item of menu) {
      const cat = item.category?.trim() || 'Món chính';
      const arr = map.get(cat) || [];
      arr.push(item);
      map.set(cat, arr);
    }
    return Array.from(map.entries());
  }, [menu]);

  const categories = useMemo(() => ['Tất cả', ...grouped.map(([c]) => c)], [grouped]);

  const visibleGroups =
    activeCategory === 'Tất cả' ? grouped : grouped.filter(([c]) => c === activeCategory);

  const isCustomer = user?.role === 'customer';
  const isThisCart = isCustomer && cartRest?.id === restaurant?.id;
  const subtotal = isThisCart ? selectCartSubtotal(cartItems) : 0;
  const deliveryFee = restaurant?.deliveryFee ?? 0;
  const minOrder = restaurant?.minOrder ?? 0;
  const belowMin = minOrder > 0 && subtotal < minOrder;

  function getQty(menuItemId: string) {
    if (!isThisCart) return 0;
    return cartItems.find((i) => i.menuItem.id === menuItemId)?.quantity ?? 0;
  }

  function handleAdd(item: MenuItem) {
    if (!restaurant) return;
    if (!user) {
      toast.info('Vui lòng đăng nhập để chọn món và lưu vào giỏ hàng');
      navigate(`/login?redirect=${encodeURIComponent(`/restaurants/${restaurant.id}`)}`);
      return;
    }
    if (user.role !== 'customer') {
      toast.info('Chỉ tài khoản Khách hàng mới có thể đặt đơn. Hãy dùng nút Đổi vai trò trên thanh trên cùng!');
      return;
    }
    if (!restaurant.isOpen) {
      toast.error('Quán hiện đang tạm đóng cửa');
      return;
    }
    const result = addItem(restaurant, item);
    if (result === 'unauthenticated') {
      toast.info('Vui lòng đăng nhập để chọn món và lưu vào giỏ hàng');
      navigate(`/login?redirect=${encodeURIComponent(`/restaurants/${restaurant.id}`)}`);
    } else if (result === 'conflict') {
      setConflictItem(item);
    } else if (result === 'added') {
      toast.success(`Đã thêm ${item.name} vào giỏ`);
    }
  }

  function handleConfirmReplace() {
    if (restaurant && conflictItem) {
      replaceCartAndAdd(restaurant, conflictItem);
      toast.success(`Đã tạo giỏ mới tại ${restaurant.name}`);
      setConflictItem(null);
    }
  }

  function handleCheckout() {
    if (!user) {
      navigate('/login?redirect=/checkout');
      return;
    }
    navigate('/checkout');
  }

  if (loadingRest) {
    return (
      <div className="space-y-4">
        <Skeleton className="h-56 w-full rounded-3xl" />
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          <div className="lg:col-span-8 space-y-3">
            <Skeleton className="h-24 w-full" />
            <Skeleton className="h-24 w-full" />
          </div>
          <div className="lg:col-span-4">
            <Skeleton className="h-64 w-full" />
          </div>
        </div>
      </div>
    );
  }

  if (errorRest || !restaurant) {
    return <ErrorState message={(restErr as Error)?.message || 'Không tìm thấy nhà hàng'} />;
  }

  const media = resolveRestaurantMedia(restaurant.imageUrl, restaurant.name);

  return (
    <div className="space-y-6">
      <Link
        to="/"
        className="inline-flex items-center gap-1.5 text-xs font-semibold text-gray-600 hover:text-[#EE4D2D] transition"
      >
        <ArrowLeft className="h-4 w-4" />
        Quay lại danh sách quán
      </Link>

      {/* Restaurant Hero */}
      <Card className="overflow-hidden">
        <div className="grid grid-cols-1 md:grid-cols-12">
          <div className="md:col-span-4 h-52 md:h-auto relative" style={{ backgroundColor: media.fallbackBg }}>
            <img
              src={media.url}
              alt={restaurant.name}
              onError={(e) => {
                e.currentTarget.src = FALLBACK_FOOD_IMAGE;
              }}
              className="w-full h-full object-cover"
            />
          </div>
          <div className="md:col-span-8 p-6 flex flex-col justify-between gap-4">
            <div>
              <div className="flex items-center gap-2 flex-wrap">
                <span
                  className={cn(
                    'px-2.5 py-0.5 rounded-full text-xs font-bold',
                    restaurant.isOpen ? 'bg-emerald-50 text-emerald-700' : 'bg-gray-200 text-gray-700',
                  )}
                >
                  {restaurant.isOpen ? 'Đang mở cửa' : 'Tạm đóng cửa'}
                </span>
                {restaurant.cuisines?.map((c) => (
                  <span key={c} className="px-2.5 py-0.5 rounded-full bg-orange-50 text-[#EE4D2D] text-xs font-semibold">
                    {c}
                  </span>
                ))}
              </div>

              <h1 className="text-2xl sm:text-3xl font-extrabold text-gray-900 mt-2">{restaurant.name}</h1>
              {restaurant.description && (
                <p className="text-sm text-gray-600 mt-1.5 leading-relaxed">{restaurant.description}</p>
              )}

              <div className="mt-4 flex flex-wrap items-center gap-x-5 gap-y-2 text-xs text-gray-600">
                <span className="inline-flex items-center gap-1.5 font-semibold text-gray-900">
                  <Star className="h-4 w-4 text-amber-400 fill-amber-400" />
                  {Number(restaurant.rating || 0).toFixed(1)} ({restaurant.ratingCount || 0} đánh giá)
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <MapPin className="h-4 w-4 text-gray-400" />
                  {restaurant.address}
                </span>
                {restaurant.phone && (
                  <span className="inline-flex items-center gap-1.5">
                    <Phone className="h-4 w-4 text-gray-400" />
                    {restaurant.phone}
                  </span>
                )}
              </div>
            </div>

            <div className="grid grid-cols-3 gap-3 pt-4 border-t border-gray-100">
              <div className="bg-gray-50 rounded-xl px-3 py-2">
                <p className="text-[11px] text-gray-500 flex items-center gap-1">
                  <Truck className="h-3.5 w-3.5 text-[#EE4D2D]" /> Phí giao hàng
                </p>
                <p className="text-sm font-bold text-gray-900 tabular-nums mt-0.5">
                  {formatVnd(restaurant.deliveryFee)}
                </p>
              </div>
              <div className="bg-gray-50 rounded-xl px-3 py-2">
                <p className="text-[11px] text-gray-500 flex items-center gap-1">
                  <Clock className="h-3.5 w-3.5 text-[#EE4D2D]" /> Dự kiến
                </p>
                <p className="text-sm font-bold text-gray-900 mt-0.5">
                  ~{restaurant.estimatedDeliveryMinutes || 25} phút
                </p>
              </div>
              <div className="bg-gray-50 rounded-xl px-3 py-2">
                <p className="text-[11px] text-gray-500">Đơn tối thiểu</p>
                <p className="text-sm font-bold text-gray-900 tabular-nums mt-0.5">
                  {minOrder > 0 ? formatVnd(minOrder) : 'Không giới hạn'}
                </p>
              </div>
            </div>
          </div>
        </div>
      </Card>

      {/* Main 2-column: Menu + Sticky Cart */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        <div className="lg:col-span-8 space-y-5">
          {/* Category tabs */}
          <div className="flex items-center gap-2 overflow-x-auto pb-1">
            {categories.map((cat) => (
              <button
                key={cat}
                type="button"
                onClick={() => setActiveCategory(cat)}
                className={cn(
                  'px-3.5 py-1.5 rounded-full text-xs font-semibold border whitespace-nowrap transition',
                  activeCategory === cat
                    ? 'bg-gray-900 text-white border-gray-900'
                    : 'bg-white text-gray-700 border-gray-200 hover:border-gray-300',
                )}
              >
                {cat}
              </button>
            ))}
          </div>

          {loadingMenu ? (
            <div className="space-y-3">
              <Skeleton className="h-24 w-full" />
              <Skeleton className="h-24 w-full" />
            </div>
          ) : menu.length === 0 ? (
            <EmptyState title="Quán chưa có thực đơn" description="Vui lòng quay lại sau." />
          ) : (
            visibleGroups.map(([category, items]) => (
              <div key={category} className="space-y-3">
                <h2 className="text-base font-extrabold text-gray-900 flex items-center gap-2">
                  <span>{category}</span>
                  <span className="text-xs font-semibold text-gray-400">({items.length})</span>
                </h2>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                  {items.map((item) => {
                    const qty = getQty(item.id);
                    const disabled = !item.isAvailable || !restaurant.isOpen;
                    return (
                      <Card
                        key={item.id}
                        className={cn(
                          'p-4 flex flex-col justify-between gap-3 transition',
                          disabled ? 'opacity-60 bg-gray-50' : 'hover:border-[#EE4D2D]/40',
                        )}
                      >
                        <div className="flex items-start justify-between gap-3">
                          <div className="min-w-0">
                            <h3 className="text-sm font-bold text-gray-900">{item.name}</h3>
                            {item.description && (
                              <p className="text-xs text-gray-500 mt-1 line-clamp-2">{item.description}</p>
                            )}
                          </div>
                          {item.imageUrl && /^https?:\/\//i.test(item.imageUrl) && (
                            <img
                              src={item.imageUrl}
                              alt={item.name}
                              className="h-16 w-16 rounded-xl object-cover shrink-0 border border-gray-100"
                            />
                          )}
                        </div>

                        <div className="flex items-center justify-between pt-2 border-t border-gray-100">
                          <div>
                            <span className="text-sm font-extrabold text-[#EE4D2D] tabular-nums">
                              {formatVnd(item.price)}
                            </span>
                            {!item.isAvailable && (
                              <span className="ml-2 text-[10px] font-bold px-2 py-0.5 rounded-full bg-gray-200 text-gray-600">
                                Hết món
                              </span>
                            )}
                          </div>

                          {qty > 0 ? (
                            <div className="inline-flex items-center rounded-xl border border-[#EE4D2D]/30 bg-[#FFF1EE]">
                              <button
                                type="button"
                                onClick={() => updateQuantity(item.id, qty - 1)}
                                className="h-8 w-8 flex items-center justify-center text-[#EE4D2D]"
                              >
                                <Minus className="h-3.5 w-3.5" />
                              </button>
                              <span className="w-6 text-center text-xs font-extrabold text-[#EE4D2D] tabular-nums">
                                {qty}
                              </span>
                              <button
                                type="button"
                                onClick={() => updateQuantity(item.id, qty + 1)}
                                className="h-8 w-8 flex items-center justify-center text-[#EE4D2D]"
                              >
                                <Plus className="h-3.5 w-3.5" />
                              </button>
                            </div>
                          ) : (
                            <Button size="sm" disabled={disabled} onClick={() => handleAdd(item)}>
                              <Plus className="h-3.5 w-3.5" />
                              Thêm
                            </Button>
                          )}
                        </div>
                      </Card>
                    );
                  })}
                </div>
              </div>
            ))
          )}
        </div>

        {/* Sticky Desktop Cart */}
        <div className="lg:col-span-4 lg:sticky lg:top-22">
          <Card className="p-5">
            <div className="flex items-center justify-between pb-3 border-b border-gray-100">
              <h3 className="text-sm font-bold text-gray-900 flex items-center gap-2">
                <ShoppingBag className="h-4 w-4 text-[#EE4D2D]" />
                Giỏ hàng tại quán
              </h3>
              {isThisCart && cartItems.length > 0 && (
                <button
                  type="button"
                  onClick={clearCart}
                  className="text-xs font-semibold text-red-600 hover:underline"
                >
                  Xoá hết
                </button>
              )}
            </div>

            {!user ? (
              <div className="py-8 text-center space-y-3">
                <p className="text-xs font-semibold text-gray-800">Đăng nhập để chọn món & lưu giỏ hàng</p>
                <p className="text-[11px] text-gray-500">
                  Chỉ tài khoản khách hàng đã đăng nhập mới có thể thêm món vào giỏ và đặt đơn.
                </p>
                <Button
                  size="sm"
                  className="w-full"
                  onClick={() => navigate(`/login?redirect=${encodeURIComponent(`/restaurants/${restaurant.id}`)}`)}
                >
                  Đăng nhập ngay
                </Button>
              </div>
            ) : !isCustomer ? (
              <div className="py-8 text-center">
                <p className="text-xs text-gray-500">Chỉ tài khoản Khách hàng mới có thể đặt món.</p>
              </div>
            ) : !isThisCart || cartItems.length === 0 ? (
              <div className="py-10 text-center">
                <p className="text-xs text-gray-500">Chưa có món nào từ {restaurant.name}.</p>
                <p className="text-[11px] text-gray-400 mt-1">Chọn món ở thực đơn bên trái để bắt đầu.</p>
              </div>
            ) : (
              <div className="space-y-4 mt-3">
                <div className="divide-y divide-gray-100 max-h-72 overflow-y-auto pr-1">
                  {cartItems.map(({ menuItem, quantity }) => (
                    <div key={menuItem.id} className="py-2.5 flex items-center justify-between gap-2">
                      <div className="min-w-0">
                        <p className="text-xs font-semibold text-gray-900 truncate">{menuItem.name}</p>
                        <p className="text-[11px] text-gray-500 tabular-nums">
                          {formatVnd(menuItem.price * quantity)}
                        </p>
                      </div>
                      <div className="inline-flex items-center rounded-lg border border-gray-200">
                        <button
                          type="button"
                          onClick={() => updateQuantity(menuItem.id, quantity - 1)}
                          className="h-6 w-6 flex items-center justify-center text-gray-600 hover:text-[#EE4D2D]"
                        >
                          <Minus className="h-3 w-3" />
                        </button>
                        <span className="w-5 text-center text-xs font-bold tabular-nums">{quantity}</span>
                        <button
                          type="button"
                          onClick={() => updateQuantity(menuItem.id, quantity + 1)}
                          className="h-6 w-6 flex items-center justify-center text-gray-600 hover:text-[#EE4D2D]"
                        >
                          <Plus className="h-3 w-3" />
                        </button>
                      </div>
                    </div>
                  ))}
                </div>

                <div className="space-y-1.5 pt-3 border-t border-gray-100 text-xs">
                  <div className="flex justify-between text-gray-600">
                    <span>Tạm tính</span>
                    <span className="font-medium tabular-nums">{formatVnd(subtotal)}</span>
                  </div>
                  <div className="flex justify-between text-gray-600">
                    <span>Phí giao hàng</span>
                    <span className="font-medium tabular-nums">{formatVnd(deliveryFee)}</span>
                  </div>
                  <div className="flex justify-between text-sm font-extrabold text-gray-900 pt-2 border-t border-gray-100">
                    <span>Tổng thanh toán</span>
                    <span className="text-[#EE4D2D] tabular-nums">{formatVnd(subtotal + deliveryFee)}</span>
                  </div>
                </div>

                {belowMin && (
                  <p className="text-xs text-amber-700 bg-amber-50 border border-amber-200 rounded-xl px-3 py-2">
                    Cần thêm <span className="font-bold">{formatVnd(minOrder - subtotal)}</span> để đạt đơn tối thiểu (
                    {formatVnd(minOrder)}).
                  </p>
                )}

                <Button className="w-full" size="lg" disabled={belowMin} onClick={handleCheckout}>
                  Đặt hàng ngay · {formatVnd(subtotal + deliveryFee)}
                </Button>
              </div>
            )}
          </Card>
        </div>
      </div>

      {/* Conflict Modal */}
      <Modal
        open={!!conflictItem}
        onClose={() => setConflictItem(null)}
        title="Đổi nhà hàng trong giỏ?"
        description={`Giỏ hàng hiện đang có món từ "${cartRest?.name}". Mỗi đơn chỉ đặt từ 1 nhà hàng.`}
      >
        <p className="text-sm text-gray-600">
          Bạn có muốn xoá giỏ cũ để thêm <span className="font-bold text-gray-900">{conflictItem?.name}</span> từ{' '}
          <span className="font-bold text-gray-900">{restaurant.name}</span> không?
        </p>
        <div className="flex justify-end gap-2 mt-5">
          <Button variant="outline" onClick={() => setConflictItem(null)}>
            Giữ giỏ cũ
          </Button>
          <Button onClick={handleConfirmReplace}>Tạo giỏ mới</Button>
        </div>
      </Modal>
    </div>
  );
}
