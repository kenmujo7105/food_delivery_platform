import { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  ArrowLeft,
  Banknote,
  CheckCircle2,
  ExternalLink,
  MapPin,
  Plus,
  PlusCircle,
  ShieldCheck,
  Star,
  Wallet,
} from 'lucide-react';
import { toast } from 'sonner';
import { MapAddressPicker } from '@/components/maps/MapAddressPicker';
import { Button, Card, EmptyState, Input, Modal, Textarea } from '@/components/ui/primitives';
import { api } from '@/lib/api-client';
import { cn, formatVnd } from '@/lib/format';
import { buildGoogleMapsPlaceUrl } from '@/lib/maps';
import { useAuthStore } from '@/stores/auth.store';
import { selectCartSubtotal, useCartStore } from '@/stores/cart.store';
import type { MapAddressInput, PaymentMethod, UserAddress } from '@/types/api';

export function CheckoutPage() {
  const user = useAuthStore((s) => s.user);
  const { restaurant, items, clearCart } = useCartStore();
  const navigate = useNavigate();
  const qc = useQueryClient();

  const [selectedAddress, setSelectedAddress] = useState<MapAddressInput | null>(null);
  const [selectedAddressId, setSelectedAddressId] = useState<string | null>(null);
  const [phone, setPhone] = useState(user?.phone || '');
  const [note, setNote] = useState('');
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod>('wallet');

  const [mapModalOpen, setMapModalOpen] = useState(false);
  const [draftMapAddress, setDraftMapAddress] = useState<MapAddressInput | null>(null);
  const [saveToBook, setSaveToBook] = useState(true);

  const { data: me } = useQuery({
    queryKey: ['me'],
    queryFn: api.me,
    enabled: !!user,
  });

  const { data: savedAddresses = [] } = useQuery({
    queryKey: ['my-addresses'],
    queryFn: api.listAddresses,
    enabled: !!user,
  });

  const { data: wallet } = useQuery({
    queryKey: ['wallet'],
    queryFn: api.getWallet,
    enabled: user?.role === 'customer',
  });

  useEffect(() => {
    if (me && !phone && me.phone) {
      setPhone(me.phone);
    }
  }, [me]);

  useEffect(() => {
    if (!selectedAddress && savedAddresses.length > 0) {
      const def = savedAddresses.find((a) => a.isDefault) || savedAddresses[0];
      selectSavedAddress(def);
    }
  }, [savedAddresses, selectedAddress]);

  function selectSavedAddress(addr: UserAddress) {
    setSelectedAddressId(addr.id);
    setSelectedAddress({
      label: addr.label,
      formattedAddress: addr.formattedAddress,
      detail: addr.detail || null,
      latitude: addr.latitude,
      longitude: addr.longitude,
      placeId: addr.placeId || null,
    });
  }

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

  const addAddressMutation = useMutation({
    mutationFn: (payload: MapAddressInput) => api.addAddress(payload),
    onSuccess: async (created) => {
      await Promise.all([
        qc.invalidateQueries({ queryKey: ['my-addresses'] }),
        qc.invalidateQueries({ queryKey: ['me'] }),
      ]);
      selectSavedAddress(created);
      setMapModalOpen(false);
      toast.success('Đã lưu địa chỉ mới vào sổ địa chỉ');
    },
    onError: (err: any) => toast.error(err?.message || 'Không thể lưu địa chỉ'),
  });

  const createOrder = useMutation({
    mutationFn: () => {
      const fullAddress = selectedAddress!.detail
        ? `${selectedAddress!.detail}, ${selectedAddress!.formattedAddress}`
        : selectedAddress!.formattedAddress;
      return api.createOrder({
        restaurantId: restaurant!.id,
        items: items.map((i) => ({ menuItemId: i.menuItem.id, quantity: i.quantity })),
        deliveryAddress: fullAddress.trim(),
        deliveryLat: selectedAddress!.latitude,
        deliveryLng: selectedAddress!.longitude,
        deliveryPlaceId: selectedAddress!.placeId || null,
        phone: phone.trim(),
        note: note.trim() || undefined,
        paymentMethod,
      });
    },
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

  function handleConfirmMapAddress(e: React.FormEvent) {
    e.preventDefault();
    if (!draftMapAddress) {
      toast.error('Vui lòng chọn một vị trí trên Google Maps');
      return;
    }
    if (saveToBook) {
      addAddressMutation.mutate(draftMapAddress);
    } else {
      setSelectedAddressId(null);
      setSelectedAddress(draftMapAddress);
      setMapModalOpen(false);
    }
  }

  function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!restaurant || items.length === 0) return;
    if (!selectedAddress || selectedAddress.formattedAddress.trim().length < 5) {
      toast.error('Vui lòng chọn địa chỉ giao hàng trên Google Maps');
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
            <div className="flex items-center justify-between gap-2">
              <h2 className="text-sm font-bold text-gray-900 flex items-center gap-2">
                <MapPin className="h-4 w-4 text-[#EE4D2D]" />
                Địa chỉ giao hàng
              </h2>
              <Button
                type="button"
                size="xs"
                variant="outline"
                onClick={() => {
                  setDraftMapAddress(selectedAddress);
                  setSaveToBook(true);
                  setMapModalOpen(true);
                }}
              >
                <Plus className="h-3.5 w-3.5" />
                Chọn vị trí khác
              </Button>
            </div>

            {savedAddresses.length > 0 && (
              <div className="space-y-2">
                {savedAddresses.map((addr) => {
                  const active = selectedAddressId === addr.id;
                  return (
                    <button
                      key={addr.id}
                      type="button"
                      onClick={() => selectSavedAddress(addr)}
                      className={cn(
                        'w-full text-left p-3.5 rounded-xl border transition flex items-start justify-between gap-3',
                        active
                          ? 'border-[#EE4D2D] bg-[#FFF1EE]/60 ring-2 ring-[#EE4D2D]/15'
                          : 'border-gray-200 bg-white hover:border-gray-300',
                      )}
                    >
                      <div className="min-w-0 space-y-0.5">
                        <div className="flex items-center gap-2 flex-wrap">
                          <span className="text-xs font-extrabold text-gray-900">{addr.label}</span>
                          {addr.isDefault && (
                            <span className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded-full bg-[#EE4D2D]/10 text-[#EE4D2D] text-[10px] font-bold">
                              <Star className="h-2.5 w-2.5 fill-[#EE4D2D]" /> Mặc định
                            </span>
                          )}
                        </div>
                        <p className="text-xs text-gray-700 leading-relaxed">{addr.formattedAddress}</p>
                        {addr.detail && <p className="text-[11px] text-gray-500">Chi tiết: {addr.detail}</p>}
                      </div>
                      {active && <CheckCircle2 className="h-4 w-4 text-[#EE4D2D] shrink-0 mt-0.5" />}
                    </button>
                  );
                })}
              </div>
            )}

            {selectedAddress && !selectedAddressId && (
              <div className="rounded-xl bg-emerald-50/80 border border-emerald-200 p-3.5 text-xs space-y-1">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-bold text-emerald-800">Vị trí chọn tạm trên bản đồ</span>
                  <a
                    href={buildGoogleMapsPlaceUrl({
                      lat: selectedAddress.latitude,
                      lng: selectedAddress.longitude,
                      address: selectedAddress.formattedAddress,
                    })}
                    target="_blank"
                    rel="noreferrer"
                    className="text-[11px] font-semibold text-emerald-700 hover:underline inline-flex items-center gap-1"
                  >
                    Xem bản đồ <ExternalLink className="h-3 w-3" />
                  </a>
                </div>
                <p className="text-emerald-900">{selectedAddress.formattedAddress}</p>
                {selectedAddress.detail && <p className="text-emerald-700">Chi tiết: {selectedAddress.detail}</p>}
              </div>
            )}

            {!selectedAddress && (
              <div className="rounded-xl border border-dashed border-amber-300 bg-amber-50 p-4 text-xs text-amber-800 flex items-center justify-between gap-3">
                <span>Chưa có địa chỉ giao hàng. Vui lòng chọn vị trí trên bản đồ.</span>
                <Button
                  type="button"
                  size="xs"
                  onClick={() => {
                    setDraftMapAddress(null);
                    setMapModalOpen(true);
                  }}
                >
                  Mở bản đồ
                </Button>
              </div>
            )}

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

          <Button type="submit" size="lg" className="w-full" loading={createOrder.isPending} disabled={!selectedAddress}>
            Đặt hàng · {formatVnd(total)}
          </Button>
          <p className="text-[11px] text-gray-400 text-center">
            Giá món được xác thực trực tiếp từ Restaurant Service qua Circuit Breaker trước khi tạo Saga.
          </p>
        </Card>
      </form>

      {/* Map Picker Modal */}
      <Modal
        open={mapModalOpen}
        onClose={() => setMapModalOpen(false)}
        title="Chọn địa chỉ giao hàng trên bản đồ"
        description="Tìm kiếm hoặc chạm / kéo ghim trên bản đồ OpenStreetMap để chọn địa điểm nhận món."
        size="lg"
      >
        <form onSubmit={handleConfirmMapAddress} className="space-y-4">
          <MapAddressPicker
            value={draftMapAddress}
            onChange={setDraftMapAddress}
            title="Vị trí nhận hàng trên bản đồ"
            required
          />
          <label className="flex items-center gap-2 text-xs text-gray-700 font-medium cursor-pointer select-none">
            <input
              id="checkout-save-address"
              name="saveToBook"
              type="checkbox"
              checked={saveToBook}
              onChange={(e) => setSaveToBook(e.target.checked)}
              className="rounded border-gray-300 text-[#EE4D2D] focus:ring-[#EE4D2D]"
            />
            Lưu địa chỉ này vào Sổ địa chỉ của tôi
          </label>
          <div className="flex justify-end gap-2 pt-3 border-t border-gray-100">
            <Button type="button" variant="outline" onClick={() => setMapModalOpen(false)}>
              Huỷ
            </Button>
            <Button type="submit" loading={addAddressMutation.isPending} disabled={!draftMapAddress}>
              Xác nhận địa chỉ này
            </Button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
