import { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { ArrowLeft, Banknote, CheckCircle2, MapPin, PlusCircle, ShieldCheck, Wallet } from 'lucide-react';
import { toast } from 'sonner';
import { Button, Card, EmptyState, Input, Textarea } from '@/components/ui/primitives';
import { api } from '@/lib/api-client';
import { cn, formatVnd } from '@/lib/format';
import { useAuthStore } from '@/stores/auth.store';
import { selectCartSubtotal, useCartStore } from '@/stores/cart.store';
import type { PaymentMethod } from '@/types/api';

export function CheckoutPage() {
  const user = useAuthStore((s) => s.user);
  const { restaurant, items, clearCart } = useCartStore();
  const navigate = useNavigate();
  const qc = useQueryClient();

  const [deliveryAddress, setDeliveryAddress] = useState(user?.address || '');
  const [phone, setPhone] = useState(user?.phone || '');
  const [note, setNote] = useState('');
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod>('wallet');

  const { data: me } = useQuery({
    queryKey: ['me'],
    queryFn: api.me,
    enabled: !!user,
  });

  const { data: wallet } = useQuery({
    queryKey: ['wallet'],
    queryFn: api.getWallet,
    enabled: user?.role === 'customer',
  });

  useEffect(() => {
    if (me) {
      if (!deliveryAddress && me.address) setDeliveryAddress(me.address);
      if (!phone && me.phone) setPhone(me.phone);
    }
  }, [me]);

  const subtotal = selectCartSubtotal(items);
  const deliveryFee = restaurant?.deliveryFee ?? 0;
  const total = subtotal + deliveryFee;
  const minOrder = restaurant?.minOrder ?? 0;
  const walletBalance = wallet?.balance ?? 0;
  const insufficientWallet = paymentMethod === 'wallet' && walletBalance < total;

  const quickTopUp = useMutation({
    mutationFn: (amount: number) => api.topUpWallet(amount),
    onSuccess: (updated) => {
      qc.setQueryData(['wallet'], updated);
      toast.success(`Nạp ví thành công! Số dư hiện tại: ${formatVnd(updated.balance)}`);
    },
    onError: (err: any) => toast.error(err?.message || 'Nạp ví thất bại'),
  });

  const createOrder = useMutation({
    mutationFn: () =>
      api.createOrder({
        restaurantId: restaurant!.id,
        items: items.map((i) => ({ menuItemId: i.menuItem.id, quantity: i.quantity })),
        deliveryAddress: deliveryAddress.trim(),
        phone: phone.trim(),
        note: note.trim() || undefined,
        paymentMethod,
      }),
    onSuccess: (order) => {
      clearCart();
      qc.invalidateQueries({ queryKey: ['my-orders'] });
      qc.invalidateQueries({ queryKey: ['wallet'] });
      toast.success('Đã gửi đơn hàng! Đang kích hoạt luồng thanh toán Saga...');
      navigate(`/orders/${order.id}`, { replace: true });
    },
    onError: (err: any) => {
      toast.error(err?.message || 'Không thể đặt đơn hàng');
    },
  });

  function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!restaurant || items.length === 0) return;
    if (deliveryAddress.trim().length < 5) {
      toast.error('Địa chỉ giao hàng tối thiểu 5 ký tự');
      return;
    }
    if (!/^[0-9+]{9,15}$/.test(phone.trim())) {
      toast.error('Số điện thoại phải gồm 9–15 chữ số');
      return;
    }
    if (minOrder > 0 && subtotal < minOrder) {
      toast.error(`Đơn hàng chưa đạt mức tối thiểu ${formatVnd(minOrder)}`);
      return;
    }
    createOrder.mutate();
  }

  if (!restaurant || items.length === 0) {
    return (
      <div className="max-w-xl mx-auto py-8">
        <EmptyState
          title="Giỏ hàng đang trống"
          description="Hãy chọn nhà hàng và thêm món ăn trước khi thanh toán."
          action={
            <Link to="/">
              <Button>Khám phá nhà hàng</Button>
            </Link>
          }
        />
      </div>
    );
  }

  return (
    <div className="max-w-5xl mx-auto space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <Link
            to={`/restaurants/${restaurant.id}`}
            className="inline-flex items-center gap-1.5 text-xs font-semibold text-gray-500 hover:text-[#EE4D2D]"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            Quay lại {restaurant.name}
          </Link>
          <h1 className="text-2xl font-extrabold text-gray-900 mt-1">Xác nhận & Thanh toán</h1>
        </div>
      </div>

      <form onSubmit={onSubmit} className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Left: Delivery & Payment */}
        <div className="lg:col-span-7 space-y-5">
          <Card className="p-6 space-y-4">
            <h2 className="text-sm font-bold text-gray-900 flex items-center gap-2">
              <MapPin className="h-4 w-4 text-[#EE4D2D]" />
              Thông tin giao hàng
            </h2>
            <Input
              label="Địa chỉ nhận hàng *"
              value={deliveryAddress}
              onChange={(e) => setDeliveryAddress(e.target.value)}
              placeholder="VD: 123 Lê Lợi, Q.1, TP.HCM"
              required
            />
            <Input
              label="Số điện thoại người nhận *"
              value={phone}
              onChange={(e) => setPhone(e.target.value)}
              placeholder="0901234567"
              required
            />
            <Textarea
              label="Ghi chú cho quán / shipper"
              rows={2}
              value={note}
              onChange={(e) => setNote(e.target.value)}
              placeholder="VD: Ít cay, không hành, gọi trước khi giao..."
            />
          </Card>

          <Card className="p-6 space-y-4">
            <h2 className="text-sm font-bold text-gray-900 flex items-center gap-2">
              <ShieldCheck className="h-4 w-4 text-[#EE4D2D]" />
              Phương thức thanh toán
            </h2>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <button
                type="button"
                onClick={() => setPaymentMethod('wallet')}
                className={cn(
                  'p-4 rounded-2xl border text-left transition relative',
                  paymentMethod === 'wallet'
                    ? 'border-[#EE4D2D] bg-[#FFF1EE]/60 ring-2 ring-[#EE4D2D]/15'
                    : 'border-gray-200 bg-white hover:border-gray-300',
                )}
              >
                <div className="flex items-center justify-between">
                  <Wallet className="h-5 w-5 text-[#EE4D2D]" />
                  {paymentMethod === 'wallet' && <CheckCircle2 className="h-4 w-4 text-[#EE4D2D]" />}
                </div>
                <p className="text-sm font-bold text-gray-900 mt-2">Ví điện tử FoodFast</p>
                <p className="text-xs text-gray-600 mt-0.5 tabular-nums">
                  Số dư: <span className="font-bold text-emerald-700">{formatVnd(walletBalance)}</span>
                </p>
              </button>

              <button
                type="button"
                onClick={() => setPaymentMethod('cod')}
                className={cn(
                  'p-4 rounded-2xl border text-left transition relative',
                  paymentMethod === 'cod'
                    ? 'border-[#EE4D2D] bg-[#FFF1EE]/60 ring-2 ring-[#EE4D2D]/15'
                    : 'border-gray-200 bg-white hover:border-gray-300',
                )}
              >
                <div className="flex items-center justify-between">
                  <Banknote className="h-5 w-5 text-blue-600" />
                  {paymentMethod === 'cod' && <CheckCircle2 className="h-4 w-4 text-[#EE4D2D]" />}
                </div>
                <p className="text-sm font-bold text-gray-900 mt-2">Tiền mặt (COD)</p>
                <p className="text-xs text-gray-500 mt-0.5">Thanh toán trực tiếp cho shipper</p>
              </button>
            </div>

            {insufficientWallet && (
              <div className="rounded-xl bg-amber-50 border border-amber-200 p-3.5 space-y-2.5">
                <p className="text-xs text-amber-800">
                  Số dư ví hiện chưa đủ (thiếu <span className="font-bold">{formatVnd(total - walletBalance)}</span>).
                  Nếu vẫn đặt, Payment Service sẽ từ chối và Saga tự động huỷ đơn để demo cơ chế bù trừ — hoặc bạn có
                  thể nạp nhanh ngay bên dưới:
                </p>
                <div className="flex flex-wrap gap-2">
                  {[100000, 200000, 500000].map((amt) => (
                    <Button
                      key={amt}
                      type="button"
                      size="xs"
                      variant="outline"
                      loading={quickTopUp.isPending}
                      onClick={() => quickTopUp.mutate(amt)}
                    >
                      <PlusCircle className="h-3.5 w-3.5 text-emerald-600" />
                      Nạp +{formatVnd(amt)}
                    </Button>
                  ))}
                </div>
              </div>
            )}
          </Card>
        </div>

        {/* Right: Order Summary */}
        <Card className="lg:col-span-5 p-6 space-y-4 lg:sticky lg:top-22">
          <div>
            <p className="text-xs font-semibold text-gray-400 uppercase tracking-wider">Tóm tắt đơn hàng</p>
            <h3 className="text-base font-extrabold text-gray-900 mt-0.5">{restaurant.name}</h3>
            <p className="text-xs text-gray-500">{restaurant.address}</p>
          </div>

          <div className="divide-y divide-gray-100 max-h-64 overflow-y-auto">
            {items.map(({ menuItem, quantity }) => (
              <div key={menuItem.id} className="py-2.5 flex items-center justify-between gap-2 text-xs">
                <div className="min-w-0">
                  <span className="font-bold text-[#EE4D2D] mr-1.5">{quantity}x</span>
                  <span className="font-medium text-gray-900">{menuItem.name}</span>
                </div>
                <span className="font-semibold text-gray-700 tabular-nums shrink-0">
                  {formatVnd(menuItem.price * quantity)}
                </span>
              </div>
            ))}
          </div>

          <div className="space-y-2 pt-3 border-t border-gray-100 text-xs">
            <div className="flex justify-between text-gray-600">
              <span>Tạm tính ({items.reduce((s, i) => s + i.quantity, 0)} món)</span>
              <span className="tabular-nums font-medium">{formatVnd(subtotal)}</span>
            </div>
            <div className="flex justify-between text-gray-600">
              <span>Phí giao hàng</span>
              <span className="tabular-nums font-medium">{formatVnd(deliveryFee)}</span>
            </div>
            <div className="flex justify-between text-base font-extrabold text-gray-900 pt-2.5 border-t border-gray-100">
              <span>Tổng thanh toán</span>
              <span className="text-[#EE4D2D] tabular-nums">{formatVnd(total)}</span>
            </div>
          </div>

          <Button type="submit" size="lg" className="w-full" loading={createOrder.isPending}>
            Đặt hàng · {formatVnd(total)}
          </Button>
          <p className="text-[11px] text-gray-400 text-center">
            Giá món được xác thực trực tiếp từ Restaurant Service qua Circuit Breaker trước khi tạo Saga.
          </p>
        </Card>
      </form>
    </div>
  );
}
