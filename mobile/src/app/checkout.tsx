import React, { useEffect, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { useRouter } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { MapAddressPickerModal } from '@/components/MapAddressPickerModal';
import { COLORS, formatVnd } from '@/constants/foodTheme';
import { useAuth } from '@/context/AuthContext';
import { useCart } from '@/context/CartContext';
import { api } from '@/lib/api';
import type { MapAddressInput, PaymentMethod, UserAddress } from '@/types/api';

export default function CheckoutScreen() {
  const { user, refreshUser } = useAuth();
  const { restaurant, entries, subtotal, deliveryFee, total, addItem, decrementItem, clearCart } =
    useCart();
  const router = useRouter();

  const [savedAddresses, setSavedAddresses] = useState<UserAddress[]>(user?.addresses || []);
  const [selectedAddressId, setSelectedAddressId] = useState<string | null>(null);
  const [selectedAddress, setSelectedAddress] = useState<MapAddressInput | null>(null);
  const [mapModalVisible, setMapModalVisible] = useState(false);

  const [phone, setPhone] = useState(user?.phone || '');
  const [note, setNote] = useState('');
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod>('wallet');
  const [walletBalance, setWalletBalance] = useState<number | null>(null);
  const [saveNewAddrToBook, setSaveNewAddrToBook] = useState(true);
  const [toppingUpAmt, setToppingUpAmt] = useState<number | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const userId = user?.id ?? null;
  const userRole = user?.role ?? null;

  useEffect(() => {
    if (!userId || userRole !== 'customer') return;
    api
      .getWallet()
      .then((w) => setWalletBalance(w.balance))
      .catch(() => setWalletBalance(null));
    api
      .listAddresses()
      .then((list) => {
        setSavedAddresses(list);
        if (list.length > 0) {
          const def = list.find((a) => a.isDefault) || list[0];
          setSelectedAddress((prev) => {
            if (prev) return prev;
            setSelectedAddressId(def.id);
            return {
              label: def.label,
              formattedAddress: def.formattedAddress,
              detail: def.detail || null,
              latitude: def.latitude,
              longitude: def.longitude,
              placeId: def.placeId || null,
            };
          });
        }
      })
      .catch(() => {
        /* ignore */
      });
  }, [userId, userRole]);

  if (!user || user.role !== 'customer') {
    return (
      <View style={styles.center}>
        <Text style={{ fontSize: 40 }}>🔒</Text>
        <Text style={styles.emptyTitle}>Vui lòng đăng nhập tài khoản Khách hàng</Text>
        <Pressable style={styles.backBtn} onPress={() => router.replace('/(auth)/login')}>
          <Text style={styles.backBtnText}>Đăng nhập ngay</Text>
        </Pressable>
      </View>
    );
  }

  if (!restaurant || entries.length === 0) {
    return (
      <View style={styles.center}>
        <Text style={{ fontSize: 40 }}>🛒</Text>
        <Text style={styles.emptyTitle}>Giỏ hàng đang trống</Text>
        <Pressable style={styles.backBtn} onPress={() => router.back()}>
          <Text style={styles.backBtnText}>Quay lại chọn món</Text>
        </Pressable>
      </View>
    );
  }

  const minOrder = restaurant.minOrder ?? 0;
  const belowMin = minOrder > 0 && subtotal < minOrder;
  const walletShort = paymentMethod === 'wallet' && walletBalance !== null && walletBalance < total;

  const handleQuickTopUp = async (amount: number) => {
    setToppingUpAmt(amount);
    try {
      const updated = await api.topUpWallet(amount);
      setWalletBalance(updated.balance);
      Alert.alert('Nạp ví thành công', `Số dư hiện tại: ${formatVnd(updated.balance)}`);
    } catch (err: any) {
      Alert.alert('Nạp ví thất bại', err?.message || 'Vui lòng thử lại');
    } finally {
      setToppingUpAmt(null);
    }
  };

  const selectSaved = (addr: UserAddress) => {
    setSelectedAddressId(addr.id);
    setSelectedAddress({
      label: addr.label,
      formattedAddress: addr.formattedAddress,
      detail: addr.detail || null,
      latitude: addr.latitude,
      longitude: addr.longitude,
      placeId: addr.placeId || null,
    });
  };

  const handlePickedMapAddress = async (picked: MapAddressInput) => {
    setMapModalVisible(false);
    if (!saveNewAddrToBook) {
      setSelectedAddressId(null);
      setSelectedAddress(picked);
      return;
    }
    try {
      const created = await api.addAddress(picked);
      const nextList = await api.listAddresses();
      setSavedAddresses(nextList);
      selectSaved(created);
      void refreshUser();
    } catch {
      setSelectedAddressId(null);
      setSelectedAddress(picked);
    }
  };

  const handlePlaceOrder = async () => {
    if (!selectedAddress || selectedAddress.formattedAddress.trim().length < 5) {
      Alert.alert('Chưa có địa chỉ', 'Vui lòng chọn địa chỉ giao hàng trên bản đồ.');
      return;
    }
    if (!/^[0-9+]{9,15}$/.test(phone.trim())) {
      Alert.alert('Số điện thoại chưa hợp lệ', 'Vui lòng nhập số điện thoại 9–15 chữ số.');
      return;
    }
    if (belowMin) {
      Alert.alert('Chưa đạt đơn tối thiểu', `Đơn tối thiểu của quán là ${formatVnd(minOrder)}.`);
      return;
    }

    const fullAddress = selectedAddress.detail
      ? `${selectedAddress.detail}, ${selectedAddress.formattedAddress}`
      : selectedAddress.formattedAddress;

    setSubmitting(true);
    try {
      const order = await api.createOrder({
        restaurantId: restaurant.id,
        items: entries.map((e) => ({ menuItemId: e.item.id, quantity: e.quantity })),
        deliveryAddress: fullAddress.trim(),
        deliveryLat: selectedAddress.latitude,
        deliveryLng: selectedAddress.longitude,
        deliveryPlaceId: selectedAddress.placeId || null,
        phone: phone.trim(),
        note: note.trim() || undefined,
        paymentMethod,
      });
      clearCart();
      router.replace({ pathname: '/order/[id]', params: { id: order.id } });
    } catch (err: any) {
      Alert.alert('Đặt hàng thất bại', err?.message || 'Vui lòng thử lại');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <KeyboardAvoidingView
      style={{ flex: 1, backgroundColor: COLORS.bg }}
      behavior={Platform.OS === 'ios' ? 'padding' : undefined}
    >
      <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
        <View style={styles.section}>
          <View style={styles.rowBetween}>
            <Text style={styles.sectionTitle}>Địa chỉ giao hàng</Text>
            <Pressable style={styles.mapBtn} onPress={() => setMapModalVisible(true)}>
              <Ionicons name="map-outline" size={14} color={COLORS.primary} />
              <Text style={styles.mapBtnText}>Chọn vị trí mới</Text>
            </Pressable>
          </View>

          {savedAddresses.map((addr) => {
            const active = selectedAddressId === addr.id;
            return (
              <Pressable
                key={addr.id}
                style={[styles.addrOption, active && styles.addrOptionActive]}
                onPress={() => selectSaved(addr)}
              >
                <View style={{ flex: 1, gap: 2 }}>
                  <Text style={styles.addrLabel}>
                    {addr.label} {addr.isDefault ? '· Mặc định' : ''}
                  </Text>
                  <Text style={styles.addrText} numberOfLines={2}>
                    {addr.formattedAddress}
                  </Text>
                  {!!addr.detail && <Text style={styles.addrSub}>Chi tiết: {addr.detail}</Text>}
                </View>
                <Ionicons
                  name={active ? 'radio-button-on' : 'radio-button-off'}
                  size={20}
                  color={active ? COLORS.primary : COLORS.textLight}
                />
              </Pressable>
            );
          })}

          {!selectedAddress && (
            <Pressable style={styles.emptyAddrBtn} onPress={() => setMapModalVisible(true)}>
              <Ionicons name="location-outline" size={18} color={COLORS.primary} />
              <Text style={styles.emptyAddrText}>Nhấn để chọn địa chỉ trên bản đồ</Text>
            </Pressable>
          )}

          {selectedAddress && !selectedAddressId && (
            <View style={styles.tempAddrBox}>
              <Text style={styles.tempAddrTitle}>Vị trí chọn tạm cho đơn này</Text>
              <Text style={styles.addrText}>{selectedAddress.formattedAddress}</Text>
              {!!selectedAddress.detail && (
                <Text style={styles.addrSub}>Chi tiết: {selectedAddress.detail}</Text>
              )}
            </View>
          )}

          <Pressable
            style={styles.saveAddrToggle}
            onPress={() => setSaveNewAddrToBook((v) => !v)}
          >
            <Ionicons
              name={saveNewAddrToBook ? 'checkbox' : 'square-outline'}
              size={18}
              color={saveNewAddrToBook ? COLORS.primary : COLORS.textMuted}
            />
            <Text style={styles.saveAddrToggleText}>
              Tự lưu vị trí mới chọn trên bản đồ vào Sổ địa chỉ
            </Text>
          </Pressable>

          <Text style={styles.label}>Số điện thoại *</Text>
          <TextInput
            style={styles.input}
            value={phone}
            onChangeText={setPhone}
            keyboardType="phone-pad"
            placeholder="0901234567"
            placeholderTextColor={COLORS.textLight}
          />
          <Text style={styles.label}>Ghi chú cho quán / shipper</Text>
          <TextInput
            style={styles.input}
            value={note}
            onChangeText={setNote}
            placeholder="Ít hành, không ớt, gọi khi tới..."
            placeholderTextColor={COLORS.textLight}
          />
        </View>

        <View style={styles.section}>
          <Text style={styles.sectionTitle}>Món đã chọn · {restaurant.name}</Text>
          {entries.map(({ item, quantity }) => (
            <View key={item.id} style={styles.cartRow}>
              <View style={{ flex: 1 }}>
                <Text style={styles.dishName}>{item.name}</Text>
                <Text style={styles.dishPrice}>{formatVnd(item.price * quantity)}</Text>
              </View>
              <View style={styles.stepper}>
                <Pressable style={styles.stepBtn} onPress={() => decrementItem(item.id)}>
                  <Ionicons name="remove" size={14} color={COLORS.primary} />
                </Pressable>
                <Text style={styles.qty}>{quantity}</Text>
                <Pressable
                  style={[styles.stepBtn, { backgroundColor: COLORS.primary }]}
                  onPress={() => addItem(restaurant, item)}
                >
                  <Ionicons name="add" size={14} color="#fff" />
                </Pressable>
              </View>
            </View>
          ))}
        </View>

        <View style={styles.section}>
          <Text style={styles.sectionTitle}>Phương thức thanh toán</Text>

          <Pressable
            style={[styles.payOption, paymentMethod === 'wallet' && styles.payOptionActive]}
            onPress={() => setPaymentMethod('wallet')}
          >
            <Ionicons
              name="wallet"
              size={22}
              color={paymentMethod === 'wallet' ? COLORS.primary : COLORS.textMuted}
            />
            <View style={{ flex: 1 }}>
              <Text style={styles.payTitle}>Ví FoodPay (Saga tự động)</Text>
              <Text style={styles.paySub}>
                Số dư hiện tại: {walletBalance === null ? '...' : formatVnd(walletBalance)}
              </Text>
            </View>
            <Ionicons
              name={paymentMethod === 'wallet' ? 'radio-button-on' : 'radio-button-off'}
              size={22}
              color={paymentMethod === 'wallet' ? COLORS.primary : COLORS.textLight}
            />
          </Pressable>

          {walletShort && (
            <View style={styles.warnBox}>
              <Text style={styles.warnText}>
                Số dư ví hiện thiếu {formatVnd(total - (walletBalance ?? 0))}. Bạn có thể nạp nhanh
                ngay bên dưới (hoặc vẫn đặt để demo Saga bù trừ tự huỷ):
              </Text>
              <View style={styles.quickTopUpRow}>
                {[100000, 200000, 500000].map((amt) => (
                  <Pressable
                    key={amt}
                    style={styles.quickTopUpBtn}
                    disabled={toppingUpAmt !== null}
                    onPress={() => void handleQuickTopUp(amt)}
                  >
                    {toppingUpAmt === amt ? (
                      <ActivityIndicator size="small" color={COLORS.success} />
                    ) : (
                      <Text style={styles.quickTopUpText}>+{formatVnd(amt)}</Text>
                    )}
                  </Pressable>
                ))}
              </View>
            </View>
          )}

          <Pressable
            style={[styles.payOption, paymentMethod === 'cod' && styles.payOptionActive]}
            onPress={() => setPaymentMethod('cod')}
          >
            <Ionicons
              name="cash"
              size={22}
              color={paymentMethod === 'cod' ? COLORS.primary : COLORS.textMuted}
            />
            <View style={{ flex: 1 }}>
              <Text style={styles.payTitle}>Tiền mặt khi nhận hàng (COD)</Text>
              <Text style={styles.paySub}>Thanh toán trực tiếp cho shipper</Text>
            </View>
            <Ionicons
              name={paymentMethod === 'cod' ? 'radio-button-on' : 'radio-button-off'}
              size={22}
              color={paymentMethod === 'cod' ? COLORS.primary : COLORS.textLight}
            />
          </Pressable>
        </View>

        <View style={styles.section}>
          <View style={styles.sumRow}>
            <Text style={styles.sumLabel}>Tạm tính</Text>
            <Text style={styles.sumVal}>{formatVnd(subtotal)}</Text>
          </View>
          <View style={styles.sumRow}>
            <Text style={styles.sumLabel}>Phí giao hàng</Text>
            <Text style={styles.sumVal}>{formatVnd(deliveryFee)}</Text>
          </View>
          <View style={styles.divider} />
          <View style={styles.sumRow}>
            <Text style={styles.totalLabel}>Tổng thanh toán</Text>
            <Text style={styles.totalVal}>{formatVnd(total)}</Text>
          </View>
        </View>

        {belowMin && (
          <View style={styles.warnBox}>
            <Text style={styles.warnText}>
              Đơn hàng cần thêm {formatVnd(minOrder - subtotal)} để đạt mức tối thiểu {formatVnd(minOrder)}.
            </Text>
          </View>
        )}

        <Pressable
          style={[styles.orderBtn, (submitting || !selectedAddress || belowMin) && { opacity: 0.6 }]}
          onPress={handlePlaceOrder}
          disabled={submitting || !selectedAddress || belowMin}
        >
          {submitting ? (
            <ActivityIndicator color="#fff" />
          ) : (
            <Text style={styles.orderBtnText}>Đặt đơn · {formatVnd(total)}</Text>
          )}
        </Pressable>
      </ScrollView>

      <MapAddressPickerModal
        visible={mapModalVisible}
        initialValue={selectedAddress}
        title="Chọn địa chỉ giao hàng"
        onClose={() => setMapModalVisible(false)}
        onConfirm={handlePickedMapAddress}
      />
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 24, gap: 12 },
  emptyTitle: { fontSize: 17, fontWeight: '800', color: COLORS.text, textAlign: 'center' },
  backBtn: {
    backgroundColor: COLORS.primary,
    paddingHorizontal: 18,
    paddingVertical: 12,
    borderRadius: 12,
  },
  backBtnText: { color: '#fff', fontWeight: '800' },
  content: { padding: 16, gap: 14, paddingBottom: 40 },
  section: {
    backgroundColor: COLORS.card,
    borderRadius: 16,
    padding: 16,
    gap: 10,
    borderWidth: 1,
    borderColor: COLORS.border,
  },
  rowBetween: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 },
  sectionTitle: { fontSize: 15, fontWeight: '900', color: COLORS.text, flex: 1 },
  mapBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: COLORS.primarySoft,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 10,
  },
  mapBtnText: { fontSize: 12, fontWeight: '800', color: COLORS.primary },
  addrOption: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    padding: 12,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: COLORS.border,
    backgroundColor: COLORS.bg,
  },
  addrOptionActive: { borderColor: COLORS.primary, backgroundColor: COLORS.primarySoft },
  addrLabel: { fontSize: 13, fontWeight: '800', color: COLORS.text },
  addrText: { fontSize: 13, color: COLORS.text },
  addrSub: { fontSize: 11, color: COLORS.textMuted },
  emptyAddrBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    borderWidth: 1,
    borderStyle: 'dashed',
    borderColor: COLORS.primary,
    backgroundColor: COLORS.primarySoft,
    padding: 14,
    borderRadius: 12,
  },
  emptyAddrText: { color: COLORS.primary, fontWeight: '800', fontSize: 13 },
  label: { fontSize: 12, fontWeight: '700', color: COLORS.textMuted },
  input: {
    borderWidth: 1,
    borderColor: COLORS.border,
    borderRadius: 12,
    paddingHorizontal: 12,
    paddingVertical: 10,
    fontSize: 14,
    color: COLORS.text,
    backgroundColor: COLORS.bg,
  },
  cartRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
    paddingVertical: 4,
  },
  dishName: { fontSize: 14, fontWeight: '700', color: COLORS.text },
  dishPrice: { fontSize: 13, color: COLORS.primary, fontWeight: '700', marginTop: 2 },
  stepper: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  stepBtn: {
    width: 28,
    height: 28,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: COLORS.primary,
    backgroundColor: COLORS.primarySoft,
    alignItems: 'center',
    justifyContent: 'center',
  },
  qty: { fontSize: 14, fontWeight: '800', color: COLORS.text, minWidth: 16, textAlign: 'center' },
  payOption: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    padding: 12,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: COLORS.border,
    backgroundColor: COLORS.bg,
  },
  payOptionActive: { borderColor: COLORS.primary, backgroundColor: COLORS.primarySoft },
  payTitle: { fontSize: 14, fontWeight: '800', color: COLORS.text },
  paySub: { fontSize: 12, color: COLORS.textMuted, marginTop: 2 },
  warnBox: { backgroundColor: COLORS.warningSoft, padding: 12, borderRadius: 12, gap: 8 },
  warnText: { color: '#B45309', fontSize: 12, lineHeight: 17, fontWeight: '600' },
  quickTopUpRow: { flexDirection: 'row', gap: 8, flexWrap: 'wrap' },
  quickTopUpBtn: {
    backgroundColor: COLORS.card,
    borderWidth: 1,
    borderColor: COLORS.success,
    paddingHorizontal: 10,
    paddingVertical: 7,
    borderRadius: 10,
  },
  quickTopUpText: { fontSize: 12, fontWeight: '800', color: COLORS.success },
  tempAddrBox: {
    backgroundColor: COLORS.successSoft,
    borderWidth: 1,
    borderColor: '#A7F3D0',
    borderRadius: 12,
    padding: 12,
    gap: 3,
  },
  tempAddrTitle: { fontSize: 12, fontWeight: '800', color: COLORS.success },
  saveAddrToggle: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingTop: 2 },
  saveAddrToggleText: { fontSize: 12, color: COLORS.textMuted, fontWeight: '600', flex: 1 },
  sumRow: { flexDirection: 'row', justifyContent: 'space-between' },
  sumLabel: { fontSize: 14, color: COLORS.textMuted },
  sumVal: { fontSize: 14, fontWeight: '700', color: COLORS.text },
  divider: { height: 1, backgroundColor: COLORS.border },
  totalLabel: { fontSize: 16, fontWeight: '900', color: COLORS.text },
  totalVal: { fontSize: 18, fontWeight: '900', color: COLORS.primary },
  orderBtn: {
    backgroundColor: COLORS.primary,
    borderRadius: 16,
    paddingVertical: 16,
    alignItems: 'center',
  },
  orderBtnText: { color: '#fff', fontSize: 16, fontWeight: '900' },
});
