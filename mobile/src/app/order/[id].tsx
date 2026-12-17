import React, { useCallback, useEffect, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { useLocalSearchParams } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import {
  ACTOR_LABELS,
  COLORS,
  formatTime,
  formatVnd,
  ORDER_STATUS_META,
  PAYMENT_STATUS_META,
} from '@/constants/foodTheme';
import { api } from '@/lib/api';
import { formatDistance, formatEta } from '@/lib/geo';
import { buildGoogleMapsPlaceUrl, openGoogleMapsUrl } from '@/lib/maps';
import { useAuth } from '@/context/AuthContext';
import { LiveTrackingWebView } from '@/components/LiveTrackingWebView';
import { StatusBadge } from '@/components/StatusBadge';
import type { DeliveryTracking, Order, OrderStatus } from '@/types/api';

const TIMELINE_STEPS: { status: OrderStatus; title: string }[] = [
  { status: 'pending_payment', title: 'Khởi tạo & Thanh toán (Saga)' },
  { status: 'placed', title: 'Đơn đã đặt thành công' },
  { status: 'confirmed', title: 'Nhà hàng xác nhận' },
  { status: 'preparing', title: 'Đang chế biến món' },
  { status: 'ready_for_pickup', title: 'Sẵn sàng chờ shipper' },
  { status: 'delivering', title: 'Shipper đang giao hàng' },
  { status: 'delivered', title: 'Giao hàng thành công' },
];

export default function OrderDetailScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { user } = useAuth();
  const [order, setOrder] = useState<Order | null>(null);
  const [tracking, setTracking] = useState<DeliveryTracking | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [cancelling, setCancelling] = useState(false);

  const fetchOrder = useCallback(
    async (silent = false) => {
      if (!id) return;
      if (!silent) setLoading(true);
      try {
        const data = await api.getOrder(id);
        setOrder(data);
      } catch (err: any) {
        if (!silent) Alert.alert('Lỗi', err?.message || 'Không tải được chi tiết đơn hàng');
      } finally {
        setLoading(false);
        setRefreshing(false);
      }
    },
    [id],
  );

  useEffect(() => {
    if (!id) return;
    let cancelled = false;
    api
      .getOrder(id)
      .then((data) => {
        if (!cancelled) setOrder(data);
      })
      .catch((err: any) => {
        if (!cancelled) Alert.alert('Lỗi', err?.message || 'Không tải được chi tiết đơn hàng');
      })
      .finally(() => {
        if (!cancelled) {
          setLoading(false);
          setRefreshing(false);
        }
      });
    return () => {
      cancelled = true;
    };
  }, [id]);

  // Auto-poll mỗi 2.5 giây khi Saga / đơn hàng chưa kết thúc hẳn
  useEffect(() => {
    if (!order) return;
    const isTerminal =
      order.status === 'delivered' ||
      (order.status === 'cancelled' && order.payment.status !== 'refund_pending');
    if (isTerminal) return;

    const timer = setInterval(() => {
      void fetchOrder(true);
    }, 2500);
    return () => clearInterval(timer);
  }, [order, fetchOrder]);

  const orderId = order?.id ?? null;
  const orderStatus = order?.status ?? null;
  const orderCustomerId = order?.customerId ?? null;
  const orderShipperId = order?.shipperId ?? null;

  const canTrackOrder = Boolean(
    orderId &&
      user &&
      (user.role === 'admin' ||
        (user.role === 'customer' && orderCustomerId === user.id) ||
        (user.role === 'shipper' && orderShipperId === user.id)) &&
      orderStatus &&
      ['confirmed', 'preparing', 'ready_for_pickup', 'delivering'].includes(orderStatus),
  );

  // Theo dõi vị trí shipper mỗi 2s khi đơn đang giao
  useEffect(() => {
    if (!orderId || !canTrackOrder) return;

    let cancelled = false;
    const pollTrack = async () => {
      try {
        const data = await api.trackOrderDelivery(orderId);
        if (!cancelled) setTracking(data);
      } catch {
        // Chưa có phiếu giao hàng hoặc lỗi mạng tạm thời -> bỏ qua
      }
    };

    void pollTrack();
    const intervalMs = orderStatus === 'delivering' ? 2000 : 4000;
    const timer = setInterval(() => void pollTrack(), intervalMs);
    return () => {
      cancelled = true;
      clearInterval(timer);
    };
  }, [orderId, orderStatus, canTrackOrder]);

  const activeTracking = canTrackOrder ? tracking : null;

  const handleCancel = () => {
    if (!order) return;
    Alert.alert(
      'Huỷ đơn hàng?',
      order.payment.status === 'paid'
        ? 'Đơn đã thanh toán bằng ví sẽ được Payment Saga hoàn tiền tự động.'
        : 'Bạn chắc chắn muốn huỷ đơn hàng này?',
      [
        { text: 'Không', style: 'cancel' },
        {
          text: 'Huỷ đơn',
          style: 'destructive',
          onPress: async () => {
            setCancelling(true);
            try {
              const updated = await api.cancelOrder(order.id, 'Khách huỷ trên ứng dụng');
              setOrder(updated);
            } catch (err: any) {
              Alert.alert('Không thể huỷ đơn', err?.message || 'Đơn đã sang bước không thể huỷ');
            } finally {
              setCancelling(false);
            }
          },
        },
      ],
    );
  };

  if (loading && !order) {
    return (
      <View style={styles.center}>
        <ActivityIndicator size="large" color={COLORS.primary} />
      </View>
    );
  }

  if (!order) {
    return (
      <View style={styles.center}>
        <Text style={{ color: COLORS.textMuted }}>Không tìm thấy đơn hàng</Text>
      </View>
    );
  }

  const statusMeta = ORDER_STATUS_META[order.status] || ORDER_STATUS_META.placed;
  const payMeta = PAYMENT_STATUS_META[order.payment.status] || PAYMENT_STATUS_META.pending;
  const currentStep = statusMeta.step;
  const canCancel =
    (user?.role === 'customer' || user?.role === 'admin') &&
    (order.status === 'pending_payment' || order.status === 'placed');
  const isLive =
    order.status !== 'delivered' &&
    !(order.status === 'cancelled' && order.payment.status !== 'refund_pending');

  return (
    <ScrollView
      style={styles.container}
      contentContainerStyle={styles.content}
      refreshControl={
        <RefreshControl
          refreshing={refreshing}
          onRefresh={() => {
            setRefreshing(true);
            void fetchOrder(true);
          }}
          tintColor={COLORS.primary}
        />
      }
    >
      <View style={styles.heroCard}>
        <View style={styles.rowBetween}>
          <StatusBadge label={statusMeta.label} color={statusMeta.color} bg={statusMeta.bg} />
          {isLive && (
            <View style={styles.liveTag}>
              <View style={styles.liveDot} />
              <Text style={styles.liveText}>Tự cập nhật</Text>
            </View>
          )}
        </View>
        <Text style={styles.restName}>{order.restaurant.name}</Text>
        <Text style={styles.orderId}>Mã đơn: #{order.id.slice(0, 8).toUpperCase()}</Text>
        <View style={{ marginTop: 4 }}>
          <StatusBadge
            label={`${order.payment.method === 'wallet' ? 'Ví FoodPay' : 'Tiền mặt (COD)'} · ${payMeta.label}`}
            color={payMeta.color}
            bg={payMeta.bg}
          />
        </View>
        {!!order.cancelReason && (
          <View style={styles.cancelBanner}>
            <Text style={styles.cancelBannerText}>Lý do huỷ: {order.cancelReason}</Text>
            {order.payment.status === 'refund_pending' && (
              <Text style={styles.refundPendingText}>
                Đang thực thi bước bù trừ Saga: Payment Service đang hoàn tiền vào ví...
              </Text>
            )}
            {order.payment.status === 'refunded' && (
              <Text style={styles.refundDoneText}>
                ✓ Hoàn tất giao dịch bù trừ: Tiền đã được hoàn lại vào ví của bạn.
              </Text>
            )}
          </View>
        )}
      </View>

      {activeTracking &&
        (activeTracking.status === 'picking_up' || activeTracking.status === 'delivering') && (
        <View style={[styles.section, styles.trackingCard]}>
          <View style={styles.rowBetween}>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, flex: 1 }}>
              <Ionicons name="navigate" size={17} color={COLORS.primary} />
              <Text style={styles.sectionTitle} numberOfLines={1}>
                {activeTracking.status === 'delivering'
                  ? 'Theo dõi shipper trực tiếp'
                  : 'Shipper đang tới quán lấy món'}
              </Text>
            </View>
            <View style={styles.liveTag}>
              <View style={styles.liveDot} />
              <Text style={styles.liveText}>
                {activeTracking.status === 'delivering' ? 'Live 2s' : 'Đang lấy'}
              </Text>
            </View>
          </View>

          {activeTracking.status === 'delivering' &&
            activeTracking.distanceToCustomerMeters != null &&
            activeTracking.distanceToCustomerMeters <= 300 && (
              <View style={styles.nearbyBanner}>
                <Text style={styles.nearbyText}>
                  🛵{' '}
                  {activeTracking.withinGeofence
                    ? 'Shipper đã tới điểm giao hàng! Vui lòng chuẩn bị nhận món.'
                    : `Shipper sắp tới nơi (còn ${formatDistance(activeTracking.distanceToCustomerMeters)})!`}
                </Text>
              </View>
            )}

          {activeTracking.status === 'delivering' && (
            <View style={styles.metricsRow}>
              <View style={styles.metricBox}>
                <Text style={styles.metricLabel}>Dự kiến tới</Text>
                <Text style={styles.metricVal}>{formatEta(activeTracking.etaSeconds)}</Text>
              </View>
              <View style={styles.metricBox}>
                <Text style={styles.metricLabel}>Còn lại</Text>
                <Text style={styles.metricVal}>{formatDistance(activeTracking.remainingMeters)}</Text>
              </View>
              <View style={styles.metricBox}>
                <Text style={styles.metricLabel}>Tiến độ</Text>
                <Text style={[styles.metricVal, { color: COLORS.primary }]}>
                  {Math.round(Math.max(0, Math.min(1, activeTracking.progress || 0)) * 100)}%
                </Text>
              </View>
            </View>
          )}

          <LiveTrackingWebView
            restaurant={activeTracking.restaurant}
            customer={activeTracking.customer}
            shipper={activeTracking.status === 'delivering' ? activeTracking.shipper : null}
            route={activeTracking.route?.coordinates || null}
            geofenceMeters={activeTracking.geofenceMeters}
            showGeofenceCircle={activeTracking.status === 'delivering'}
            height={240}
            animationDurationMs={1600}
          />
        </View>
      )}

      {order.status !== 'cancelled' && (
        <View style={styles.section}>
          <Text style={styles.sectionTitle}>Tiến trình đơn hàng</Text>
          {TIMELINE_STEPS.map((s, idx) => {
            const isFinalDone = order.status === 'delivered' && idx === currentStep;
            const done = currentStep >= idx;
            const active = currentStep === idx && !isFinalDone;
            return (
              <View key={s.status} style={styles.stepRow}>
                <View style={styles.stepLeft}>
                  <View
                    style={[
                      styles.stepDot,
                      done && styles.stepDotDone,
                      active && styles.stepDotActive,
                    ]}
                  >
                    {done && <Ionicons name="checkmark" size={12} color="#fff" />}
                  </View>
                  {idx < TIMELINE_STEPS.length - 1 && (
                    <View style={[styles.stepLine, currentStep > idx && styles.stepLineDone]} />
                  )}
                </View>
                <Text
                  style={[
                    styles.stepTitle,
                    done && { color: COLORS.text, fontWeight: '700' },
                    active && { color: COLORS.primary, fontWeight: '900' },
                    isFinalDone && { color: COLORS.success, fontWeight: '900' },
                  ]}
                >
                  {s.title}
                </Text>
              </View>
            );
          })}
        </View>
      )}

      <View style={styles.section}>
        <Text style={styles.sectionTitle}>Chi tiết món ăn</Text>
        {order.items?.map((item, index) => (
          <View key={`${item.menuItemId}-${index}`} style={styles.rowBetween}>
            <Text style={styles.itemName}>
              {item.quantity}x {item.name}
            </Text>
            <Text style={styles.itemPrice}>{formatVnd(item.subtotal)}</Text>
          </View>
        ))}
        <View style={styles.divider} />
        <View style={styles.rowBetween}>
          <Text style={styles.muted}>Tạm tính</Text>
          <Text style={styles.muted}>{formatVnd(order.subtotal)}</Text>
        </View>
        <View style={styles.rowBetween}>
          <Text style={styles.muted}>Phí giao hàng</Text>
          <Text style={styles.muted}>{formatVnd(order.deliveryFee)}</Text>
        </View>
        <View style={styles.rowBetween}>
          <Text style={styles.totalLabel}>Tổng cộng</Text>
          <Text style={styles.totalValue}>{formatVnd(order.total)}</Text>
        </View>
      </View>

      <View style={styles.section}>
        <View style={styles.rowBetween}>
          <Text style={styles.sectionTitle}>Giao tới</Text>
          <Pressable
            onPress={() =>
              void openGoogleMapsUrl(
                buildGoogleMapsPlaceUrl({
                  lat: order.deliveryLat,
                  lng: order.deliveryLng,
                  address: order.deliveryAddress,
                }),
              )
            }
          >
            <Text style={styles.mapLink}>Xem trên Google Maps</Text>
          </Pressable>
        </View>
        <Text style={styles.infoText}>{order.deliveryAddress}</Text>
        <Text style={styles.muted}>SĐT: {order.phone}</Text>
        {!!order.note && <Text style={styles.muted}>Ghi chú: {order.note}</Text>}
      </View>

      {order.history && order.history.length > 0 && (
        <View style={styles.section}>
          <Text style={styles.sectionTitle}>Lịch sử sự kiện (Saga Log)</Text>
          {order.history.map((h, i) => (
            <View key={`${h.status}-${i}`} style={styles.historyRow}>
              <Text style={styles.historyNote}>
                {h.note || ORDER_STATUS_META[h.status]?.label || h.status}
              </Text>
              <Text style={styles.historyMeta}>
                {ACTOR_LABELS[h.actor] || h.actor} · {formatTime(h.at)}
              </Text>
            </View>
          ))}
        </View>
      )}

      {canCancel && (
        <Pressable
          style={[styles.cancelBtn, cancelling && { opacity: 0.6 }]}
          onPress={handleCancel}
          disabled={cancelling}
        >
          {cancelling ? (
            <ActivityIndicator color={COLORS.danger} />
          ) : (
            <Text style={styles.cancelBtnText}>Huỷ đơn hàng</Text>
          )}
        </Pressable>
      )}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: COLORS.bg },
  content: { padding: 16, gap: 14, paddingBottom: 40 },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  heroCard: {
    backgroundColor: COLORS.card,
    borderRadius: 18,
    padding: 16,
    gap: 6,
    borderWidth: 1,
    borderColor: COLORS.border,
  },
  rowBetween: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 10 },
  liveTag: { flexDirection: 'row', alignItems: 'center', gap: 5 },
  liveDot: { width: 8, height: 8, borderRadius: 4, backgroundColor: COLORS.success },
  liveText: { fontSize: 11, fontWeight: '700', color: COLORS.success },
  restName: { fontSize: 18, fontWeight: '900', color: COLORS.text, marginTop: 4 },
  orderId: { fontSize: 12, color: COLORS.textMuted, fontWeight: '600' },
  cancelBanner: { backgroundColor: COLORS.dangerSoft, padding: 10, borderRadius: 10, marginTop: 6, gap: 4 },
  cancelBannerText: { color: COLORS.danger, fontSize: 13, fontWeight: '700' },
  refundPendingText: { color: '#C2410C', fontSize: 12, fontWeight: '700' },
  refundDoneText: { color: COLORS.success, fontSize: 12, fontWeight: '700' },
  mapLink: { fontSize: 12, fontWeight: '700', color: COLORS.primary },
  section: {
    backgroundColor: COLORS.card,
    borderRadius: 16,
    padding: 16,
    gap: 10,
    borderWidth: 1,
    borderColor: COLORS.border,
  },
  sectionTitle: { fontSize: 15, fontWeight: '900', color: COLORS.text },
  stepRow: { flexDirection: 'row', alignItems: 'flex-start', gap: 12 },
  stepLeft: { alignItems: 'center', width: 22 },
  stepDot: {
    width: 20,
    height: 20,
    borderRadius: 10,
    backgroundColor: COLORS.border,
    alignItems: 'center',
    justifyContent: 'center',
  },
  stepDotDone: { backgroundColor: COLORS.success },
  stepDotActive: { backgroundColor: COLORS.primary },
  stepLine: { width: 2, height: 22, backgroundColor: COLORS.border },
  stepLineDone: { backgroundColor: COLORS.success },
  stepTitle: { fontSize: 13, color: COLORS.textLight, paddingTop: 1 },
  itemName: { fontSize: 14, color: COLORS.text, flex: 1, fontWeight: '600' },
  itemPrice: { fontSize: 14, color: COLORS.text, fontWeight: '700' },
  divider: { height: 1, backgroundColor: COLORS.border, marginVertical: 2 },
  muted: { fontSize: 13, color: COLORS.textMuted },
  infoText: { fontSize: 14, color: COLORS.text, fontWeight: '600' },
  totalLabel: { fontSize: 15, fontWeight: '900', color: COLORS.text },
  totalValue: { fontSize: 17, fontWeight: '900', color: COLORS.primary },
  historyRow: { paddingVertical: 4, borderBottomWidth: 1, borderBottomColor: COLORS.bg },
  historyNote: { fontSize: 13, fontWeight: '700', color: COLORS.text },
  historyMeta: { fontSize: 11, color: COLORS.textLight, marginTop: 2 },
  cancelBtn: {
    backgroundColor: COLORS.dangerSoft,
    paddingVertical: 14,
    borderRadius: 14,
    alignItems: 'center',
  },
  cancelBtnText: { color: COLORS.danger, fontSize: 15, fontWeight: '800' },
  trackingCard: { borderColor: '#FED7AA' },
  nearbyBanner: {
    backgroundColor: COLORS.successSoft,
    borderRadius: 10,
    padding: 10,
  },
  nearbyText: { fontSize: 12, fontWeight: '800', color: COLORS.success },
  metricsRow: { flexDirection: 'row', gap: 8 },
  metricBox: {
    flex: 1,
    backgroundColor: COLORS.bg,
    borderRadius: 10,
    padding: 8,
    alignItems: 'center',
  },
  metricLabel: { fontSize: 10, color: COLORS.textMuted, fontWeight: '600' },
  metricVal: { fontSize: 14, fontWeight: '900', color: COLORS.text, marginTop: 2 },
});
