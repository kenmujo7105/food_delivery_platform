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
import { COLORS, formatVnd } from '@/constants/foodTheme';
import { useAuth } from '@/context/AuthContext';
import { useCart } from '@/context/CartContext';
import { api } from '@/lib/api';
import type { PaymentMethod } from '@/types/api';

export default function CheckoutScreen() {
  const { user } = useAuth();
  const { restaurant, entries, subtotal, deliveryFee, total, addItem, decrementItem, clearCart } =
    useCart();
  const router = useRouter();

  const [deliveryAddress, setDeliveryAddress] = useState(
    user?.address || '268 Lý Thường Kiệt, Q.10, TP.HCM',
  );
  const [phone, setPhone] = useState(user?.phone || '0901234567');
  const [note, setNote] = useState('');
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod>('wallet');
  const [walletBalance, setWalletBalance] = useState<number | null>(null);
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    api
      .getWallet()
      .then((w) => setWalletBalance(w.balance))
      .catch(() => setWalletBalance(null));
  }, []);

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

  const walletShort = paymentMethod === 'wallet' && walletBalance !== null && walletBalance < total;

  const handlePlaceOrder = async () => {
    if (deliveryAddress.trim().length < 5) {
      Alert.alert('Địa chỉ chưa hợp lệ', 'Vui lòng nhập địa chỉ giao hàng chi tiết (>= 5 ký tự).');
      return;
    }
    if (!/^[0-9+]{9,15}$/.test(phone.trim())) {
      Alert.alert('Số điện thoại chưa hợp lệ', 'Vui lòng nhập số điện thoại 9–15 chữ số.');
      return;
    }

    setSubmitting(true);
    try {
      const order = await api.createOrder({
        restaurantId: restaurant.id,
        items: entries.map((e) => ({ menuItemId: e.item.id, quantity: e.quantity })),
        deliveryAddress: deliveryAddress.trim(),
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
          <Text style={styles.sectionTitle}>Thông tin giao hàng</Text>
          <Text style={styles.label}>Địa chỉ nhận món *</Text>
          <TextInput
            style={styles.input}
            value={deliveryAddress}
            onChangeText={setDeliveryAddress}
            placeholder="Số nhà, tên đường, quận..."
            placeholderTextColor={COLORS.textLight}
          />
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
                Số dư ví chưa đủ ({formatVnd(walletBalance)} &lt; {formatVnd(total)}). Nếu vẫn đặt
                bằng ví, Payment Saga sẽ tự động huỷ đơn để minh hoạ giao dịch bù trừ — hoặc bạn có
                thể nạp thêm tiền ở tab Ví.
              </Text>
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

        <Pressable
          style={[styles.orderBtn, submitting && { opacity: 0.7 }]}
          onPress={handlePlaceOrder}
          disabled={submitting}
        >
          {submitting ? (
            <ActivityIndicator color="#fff" />
          ) : (
            <Text style={styles.orderBtnText}>Đặt đơn · {formatVnd(total)}</Text>
          )}
        </Pressable>
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 24, gap: 12 },
  emptyTitle: { fontSize: 17, fontWeight: '800', color: COLORS.text },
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
  sectionTitle: { fontSize: 15, fontWeight: '900', color: COLORS.text },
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
  warnBox: { backgroundColor: COLORS.warningSoft, padding: 10, borderRadius: 10 },
  warnText: { color: '#B45309', fontSize: 12, lineHeight: 17, fontWeight: '600' },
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
