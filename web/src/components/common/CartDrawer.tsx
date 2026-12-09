import { useNavigate } from 'react-router-dom';
import { Minus, Plus, ShoppingBag, Store, Trash2 } from 'lucide-react';
import { Button, Drawer } from '@/components/ui/primitives';
import { formatVnd } from '@/lib/format';
import { selectCartSubtotal, useCartStore } from '@/stores/cart.store';
import { useAuthStore } from '@/stores/auth.store';

export function CartDrawer() {
  const { restaurant, items, drawerOpen, setDrawerOpen, updateQuantity, removeItem, clearCart } = useCartStore();
  const user = useAuthStore((s) => s.user);
  const navigate = useNavigate();

  if (!user || user.role !== 'customer') {
    return null;
  }

  const subtotal = selectCartSubtotal(items);
  const deliveryFee = restaurant?.deliveryFee ?? 0;
  const minOrder = restaurant?.minOrder ?? 0;
  const belowMin = minOrder > 0 && subtotal < minOrder;
  const total = subtotal + deliveryFee;

  function goToCheckout() {
    setDrawerOpen(false);
    if (!user) {
      navigate('/login?redirect=/checkout');
      return;
    }
    navigate('/checkout');
  }

  return (
    <Drawer
      open={drawerOpen}
      onClose={() => setDrawerOpen(false)}
      title="Giỏ hàng của bạn"
      subtitle={restaurant ? restaurant.name : 'Chưa chọn quán'}
      footer={
        items.length > 0 && restaurant ? (
          <div className="space-y-3">
            <div className="space-y-1.5 text-xs">
              <div className="flex justify-between text-gray-600">
                <span>Tạm tính</span>
                <span className="font-medium tabular-nums">{formatVnd(subtotal)}</span>
              </div>
              <div className="flex justify-between text-gray-600">
                <span>Phí giao hàng</span>
                <span className="font-medium tabular-nums">{formatVnd(deliveryFee)}</span>
              </div>
              <div className="flex justify-between text-sm font-bold text-gray-900 pt-1.5 border-t border-gray-200">
                <span>Tổng cộng</span>
                <span className="text-[#EE4D2D] tabular-nums">{formatVnd(total)}</span>
              </div>
            </div>
            {belowMin && (
              <p className="text-xs text-amber-700 bg-amber-50 border border-amber-200 rounded-xl px-3 py-2">
                Đơn tối thiểu của quán là <span className="font-bold">{formatVnd(minOrder)}</span> (còn thiếu{' '}
                {formatVnd(minOrder - subtotal)}).
              </p>
            )}
            <Button className="w-full" size="lg" disabled={belowMin} onClick={goToCheckout}>
              Tiến hành đặt hàng · {formatVnd(total)}
            </Button>
          </div>
        ) : undefined
      }
    >
      {items.length === 0 || !restaurant ? (
        <div className="flex flex-col items-center justify-center text-center py-16">
          <div className="h-14 w-14 rounded-2xl bg-orange-50 text-[#EE4D2D] flex items-center justify-center mb-3">
            <ShoppingBag className="h-7 w-7" />
          </div>
          <p className="text-sm font-bold text-gray-900">Giỏ hàng đang trống</p>
          <p className="text-xs text-gray-500 mt-1">Hãy chọn nhà hàng và thêm món ăn yêu thích nhé!</p>
        </div>
      ) : (
        <div className="space-y-4">
          <div className="flex items-center justify-between bg-orange-50/70 border border-orange-100 rounded-xl px-3.5 py-2.5">
            <div className="flex items-center gap-2 min-w-0">
              <Store className="h-4 w-4 text-[#EE4D2D] shrink-0" />
              <div className="min-w-0">
                <p className="text-xs font-bold text-gray-900 truncate">{restaurant.name}</p>
                <p className="text-[11px] text-gray-500 truncate">{restaurant.address}</p>
              </div>
            </div>
            <button
              type="button"
              onClick={clearCart}
              className="text-xs font-semibold text-red-600 hover:underline shrink-0 ml-2"
            >
              Xoá hết
            </button>
          </div>

          <div className="divide-y divide-gray-100">
            {items.map(({ menuItem, quantity }) => (
              <div key={menuItem.id} className="py-3 flex items-start justify-between gap-3">
                <div className="min-w-0 flex-1">
                  <p className="text-sm font-semibold text-gray-900">{menuItem.name}</p>
                  <p className="text-xs text-gray-500 tabular-nums mt-0.5">{formatVnd(menuItem.price)} / món</p>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  <div className="inline-flex items-center rounded-xl border border-gray-200 bg-white">
                    <button
                      type="button"
                      onClick={() => updateQuantity(menuItem.id, quantity - 1)}
                      className="h-7 w-7 flex items-center justify-center text-gray-600 hover:text-[#EE4D2D]"
                    >
                      <Minus className="h-3.5 w-3.5" />
                    </button>
                    <span className="w-6 text-center text-xs font-bold tabular-nums">{quantity}</span>
                    <button
                      type="button"
                      onClick={() => updateQuantity(menuItem.id, quantity + 1)}
                      className="h-7 w-7 flex items-center justify-center text-gray-600 hover:text-[#EE4D2D]"
                    >
                      <Plus className="h-3.5 w-3.5" />
                    </button>
                  </div>
                  <button
                    type="button"
                    onClick={() => removeItem(menuItem.id)}
                    className="p-1.5 text-gray-400 hover:text-red-600"
                    title="Xoá món"
                  >
                    <Trash2 className="h-4 w-4" />
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}
    </Drawer>
  );
}
