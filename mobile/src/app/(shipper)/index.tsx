import React, { useCallback, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  FlatList,
  Pressable,
  RefreshControl,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { useFocusEffect } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import {
  COLORS,
  DELIVERY_STATUS_META,
  formatTime,
  formatVnd,
} from '@/constants/foodTheme';
import { api } from '@/lib/api';
import { buildGoogleMapsDirectionsUrl, buildGoogleMapsPlaceUrl, openGoogleMapsUrl } from '@/lib/maps';
import { StatusBadge } from '@/components/StatusBadge';
import type { Delivery, DeliveryStatus } from '@/types/api';

const ORDER_STAGE_HINT: Record<string, { text: string; ready: boolean }> = {
  confirmed: { text: 'Quán mới xác nhận (chưa xong món)', ready: false },
  preparing: { text: 'Quán đang chế biến món...', ready: false },
  ready_for_pickup: { text: 'Món đã xong — Sẵn sàng lấy hàng!', ready: true },
  cancelled: { text: 'Đơn đã bị huỷ', ready: false },
};

export default function ShipperDeliveriesScreen() {
  const [deliveries, setDeliveries] = useState<Delivery[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [busyId, setBusyId] = useState<number | null>(null);

  const loadDeliveries = useCallback(async (silent = false) => {
    if (!silent) setLoading(true);
    try {
      const list = await api.listDeliveries();
      setDeliveries(list);
    } catch (err: any) {
      if (!silent) Alert.alert('Lỗi', err?.message || 'Không thể tải danh sách giao hàng');
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  useFocusEffect(
    useCallback(() => {
      void loadDeliveries(deliveries.length > 0);
      const timer = setInterval(() => void loadDeliveries(true), 4000);
      return () => clearInterval(timer);
    }, [loadDeliveries, deliveries.length]),
  );

  const updateStatus = async (id: number, status: DeliveryStatus) => {
    setBusyId(id);
    try {
      await api.updateDeliveryStatus(id, status);
      await loadDeliveries(true);
    } catch (err: any) {
      Alert.alert('Không thể cập nhật', err?.message || 'Vui lòng thử lại');
    } finally {
      setBusyId(null);
    }
  };

  if (loading && deliveries.length === 0) {
    return (
      <View style={styles.center}>
        <ActivityIndicator size="large" color={COLORS.primary} />
      </View>
    );
  }

  return (
    <FlatList
      style={styles.container}
      contentContainerStyle={styles.content}
      data={deliveries}
      keyExtractor={(d) => String(d.id)}
      refreshControl={
        <RefreshControl
          refreshing={refreshing}
          onRefresh={() => {
            setRefreshing(true);
            void loadDeliveries(true);
          }}
          tintColor={COLORS.primary}
        />
      }
      renderItem={({ item }) => {
        const meta = DELIVERY_STATUS_META[item.status] || DELIVERY_STATUS_META.pending;
        const stage = item.order_status ? ORDER_STAGE_HINT[item.order_status] : null;
        const busy = busyId === item.id;

        return (
          <View style={styles.card}>
            <View style={styles.rowBetween}>
              <Text style={styles.title} numberOfLines={1}>
                {item.restaurant_name || `Đơn #${item.order_id.slice(0, 8).toUpperCase()}`}
              </Text>
              <StatusBadge label={meta.label} color={meta.color} bg={meta.bg} />
            </View>

            <Text style={styles.metaText}>
              Mã giao #{item.id} · Đơn #{item.order_id.slice(0, 8).toUpperCase()} ·{' '}
              {formatTime(item.created_at)}
            </Text>

            {!!item.restaurant_address && (
              <Text style={styles.infoLine}>🏪 Lấy món: {item.restaurant_address}</Text>
            )}
            {!!item.customer_address && (
              <Text style={styles.infoLine}>📍 Giao tới: {item.customer_address}</Text>
            )}
            {!!item.customer_phone && (
              <Text style={styles.infoLine}>📞 Khách hàng: {item.customer_phone}</Text>
            )}
            {item.total != null && (
              <Text style={styles.priceLine}>
                💰 Tổng đơn: {formatVnd(item.total)} (
                {item.payment_method === 'cod' ? 'Thu tiền mặt COD' : 'Đã thanh toán ví'})
              </Text>
            )}

            <View style={styles.mapActionsRow}>
              {(item.restaurant_address || (item.restaurant_lat != null && item.restaurant_lng != null)) && (
                <Pressable
                  style={styles.mapOutlineBtn}
                  onPress={() =>
                    void openGoogleMapsUrl(
                      buildGoogleMapsPlaceUrl({
                        lat: item.restaurant_lat,
                        lng: item.restaurant_lng,
                        address: item.restaurant_address || item.restaurant_name,
                      }),
                    )
                  }
                >
                  <Ionicons name="storefront-outline" size={14} color={COLORS.primary} />
                  <Text style={styles.mapOutlineText}>Vị trí quán</Text>
                </Pressable>
              )}
              {(item.customer_address || (item.customer_lat != null && item.customer_lng != null)) && (
                <Pressable
                  style={styles.mapDirBtn}
                  onPress={() =>
                    void openGoogleMapsUrl(
                      buildGoogleMapsDirectionsUrl({
                        originLat: item.status === 'delivering' ? item.restaurant_lat : undefined,
                        originLng: item.status === 'delivering' ? item.restaurant_lng : undefined,
                        originAddress: item.status === 'delivering' ? item.restaurant_address : undefined,
                        destLat: item.status === 'picking_up' ? item.restaurant_lat : item.customer_lat,
                        destLng: item.status === 'picking_up' ? item.restaurant_lng : item.customer_lng,
                        destAddress:
                          item.status === 'picking_up'
                            ? item.restaurant_address || item.restaurant_name
                            : item.customer_address,
                      }),
                    )
                  }
                >
                  <Ionicons name="navigate" size={14} color="#fff" />
                  <Text style={styles.mapDirText}>
                    {item.status === 'picking_up' ? 'Chỉ đường tới quán' : 'Chỉ đường Google Maps'}
                  </Text>
                </Pressable>
              )}
            </View>

            {stage && item.status !== 'delivered' && item.status !== 'failed' && (
              <View
                style={[
                  styles.stageBox,
                  { backgroundColor: stage.ready ? COLORS.successSoft : COLORS.warningSoft },
                ]}
              >
                <Text
                  style={{
                    fontSize: 12,
                    fontWeight: '700',
                    color: stage.ready ? COLORS.success : '#B45309',
                  }}
                >
                  {stage.text}
                </Text>
              </View>
            )}

            {item.status === 'pending' && (
              <Pressable
                style={[styles.btn, styles.btnPrimary]}
                disabled={busy}
                onPress={() => updateStatus(item.id, 'picking_up')}
              >
                {busy ? (
                  <ActivityIndicator color="#fff" size="small" />
                ) : (
                  <Text style={styles.btnText}>Nhận đơn & Tới quán</Text>
                )}
              </Pressable>
            )}

            {item.status === 'picking_up' && (
              <Pressable
                style={[styles.btn, styles.btnInfo]}
                disabled={busy}
                onPress={() => updateStatus(item.id, 'delivering')}
              >
                {busy ? (
                  <ActivityIndicator color="#fff" size="small" />
                ) : (
                  <Text style={styles.btnText}>Đã lấy món · Bắt đầu giao</Text>
                )}
              </Pressable>
            )}

            {item.status === 'delivering' && (
              <View style={styles.actionsRow}>
                <Pressable
                  style={[styles.btn, styles.btnDanger]}
                  disabled={busy}
                  onPress={() => updateStatus(item.id, 'failed')}
                >
                  <Text style={styles.btnDangerText}>Thất bại</Text>
                </Pressable>
                <Pressable
                  style={[styles.btn, styles.btnSuccess]}
                  disabled={busy}
                  onPress={() => updateStatus(item.id, 'delivered')}
                >
                  {busy ? (
                    <ActivityIndicator color="#fff" size="small" />
                  ) : (
                    <Text style={styles.btnText}>Giao thành công</Text>
                  )}
                </Pressable>
              </View>
            )}
          </View>
        );
      }}
      ListEmptyComponent={
        <View style={styles.center}>
          <Text style={{ fontSize: 40 }}>🛵</Text>
          <Text style={styles.emptyTitle}>Chưa có chuyến giao hàng nào</Text>
          <Text style={styles.emptySub}>
            Khi Chủ quán xác nhận đơn hàng, chuyến giao sẽ tự động xuất hiện ở đây qua RabbitMQ Saga.
          </Text>
        </View>
      }
    />
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: COLORS.bg },
  content: { padding: 16, gap: 12, flexGrow: 1 },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 24, gap: 8 },
  emptyTitle: { fontSize: 16, fontWeight: '800', color: COLORS.text },
  emptySub: { fontSize: 13, color: COLORS.textMuted, textAlign: 'center', lineHeight: 19 },
  card: {
    backgroundColor: COLORS.card,
    borderRadius: 16,
    padding: 14,
    gap: 8,
    borderWidth: 1,
    borderColor: COLORS.border,
  },
  rowBetween: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 10 },
  title: { fontSize: 16, fontWeight: '800', color: COLORS.text, flex: 1 },
  metaText: { fontSize: 11, color: COLORS.textLight },
  infoLine: { fontSize: 13, color: COLORS.text, fontWeight: '600' },
  priceLine: { fontSize: 13, color: COLORS.primary, fontWeight: '800' },
  stageBox: { padding: 9, borderRadius: 10 },
  actionsRow: { flexDirection: 'row', gap: 10, marginTop: 4 },
  btn: {
    flex: 1,
    paddingVertical: 12,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 4,
  },
  btnPrimary: { backgroundColor: COLORS.primary },
  btnInfo: { backgroundColor: COLORS.info },
  btnSuccess: { backgroundColor: COLORS.success },
  btnText: { color: '#fff', fontWeight: '800', fontSize: 14 },
  btnDanger: { backgroundColor: COLORS.dangerSoft },
  btnDangerText: { color: COLORS.danger, fontWeight: '800', fontSize: 14 },
  mapActionsRow: { flexDirection: 'row', gap: 8, marginTop: 2 },
  mapOutlineBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 5,
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: COLORS.primary,
    backgroundColor: COLORS.primarySoft,
  },
  mapOutlineText: { fontSize: 12, fontWeight: '800', color: COLORS.primary },
  mapDirBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 10,
    backgroundColor: COLORS.success,
  },
  mapDirText: { fontSize: 12, fontWeight: '800', color: '#fff' },
});
