import React, { useCallback, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  FlatList,
  Modal,
  Pressable,
  RefreshControl,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { useFocusEffect, useRouter } from 'expo-router';
import {
  COLORS,
  formatTime,
  formatVnd,
  ORDER_STATUS_META,
  PAYMENT_STATUS_META,
} from '@/constants/foodTheme';
import { api } from '@/lib/api';
import { StatusBadge } from '@/components/StatusBadge';
import type { Order, OrderStatus } from '@/types/api';

type FilterTab = 'active' | 'done';

export default function OwnerOrdersScreen() {
  const router = useRouter();
  const [filter, setFilter] = useState<FilterTab>('active');
  const [orders, setOrders] = useState<Order[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [rejectOrder, setRejectOrder] = useState<Order | null>(null);
  const [rejectReason, setRejectReason] = useState('');

  const loadOrders = useCallback(
    async (silent = false) => {
      if (!silent) setLoading(true);
      try {
        const statusParam =
          filter === 'active'
            ? 'placed,confirmed,preparing,ready_for_pickup,delivering'
            : 'delivered,cancelled';
        const res = await api.restaurantOrders({ status: statusParam, limit: 50 });
        setOrders(res.items);
      } catch {
        /* ignore */
      } finally {
        setLoading(false);
        setRefreshing(false);
      }
    },
    [filter],
  );

  useFocusEffect(
    useCallback(() => {
      void loadOrders(orders.length > 0);
      const timer = setInterval(() => void loadOrders(true), 4000);
      return () => clearInterval(timer);
    }, [loadOrders, orders.length]),
  );

  const advanceStatus = async (orderId: string, nextStatus: OrderStatus, note?: string) => {
    setBusyId(orderId);
    try {
      await api.updateOrderStatus(orderId, nextStatus, note);
      setRejectOrder(null);
      setRejectReason('');
      await loadOrders(true);
    } catch (err: any) {
      Alert.alert('Không thể cập nhật', err?.message || 'Thử lại sau');
    } finally {
      setBusyId(null);
    }
  };

  const renderActions = (order: Order) => {
    const busy = busyId === order.id;
    if (order.status === 'placed') {
      return (
        <View style={styles.actionsRow}>
          <Pressable
            style={[styles.btn, styles.btnDanger]}
            disabled={busy}
            onPress={() => {
              setRejectReason('');
              setRejectOrder(order);
            }}
          >
            <Text style={styles.btnDangerText}>Từ chối</Text>
          </Pressable>
          <Pressable
            style={[styles.btn, styles.btnPrimary]}
            disabled={busy}
            onPress={() => advanceStatus(order.id, 'confirmed')}
          >
            {busy ? (
              <ActivityIndicator color="#fff" size="small" />
            ) : (
              <Text style={styles.btnPrimaryText}>Xác nhận đơn</Text>
            )}
          </Pressable>
        </View>
      );
    }
    if (order.status === 'confirmed') {
      return (
        <View style={styles.actionsRow}>
          <Pressable
            style={[styles.btn, styles.btnDanger]}
            disabled={busy}
            onPress={() => {
              setRejectReason('');
              setRejectOrder(order);
            }}
          >
            <Text style={styles.btnDangerText}>Huỷ đơn</Text>
          </Pressable>
          <Pressable
            style={[styles.btn, styles.btnPrimary]}
            disabled={busy}
            onPress={() => advanceStatus(order.id, 'preparing')}
          >
            {busy ? (
              <ActivityIndicator color="#fff" size="small" />
            ) : (
              <Text style={styles.btnPrimaryText}>Bắt đầu chế biến</Text>
            )}
          </Pressable>
        </View>
      );
    }
    if (order.status === 'preparing') {
      return (
        <Pressable
          style={[styles.btn, styles.btnSuccess]}
          disabled={busy}
          onPress={() => advanceStatus(order.id, 'ready_for_pickup')}
        >
          {busy ? (
            <ActivityIndicator color="#fff" size="small" />
          ) : (
            <Text style={styles.btnPrimaryText}>Đã xong · Sẵn sàng giao shipper</Text>
          )}
        </Pressable>
      );
    }
    return null;
  };

  return (
    <View style={styles.container}>
      <View style={styles.tabs}>
        <Pressable
          style={[styles.tab, filter === 'active' && styles.tabActive]}
          onPress={() => setFilter('active')}
        >
          <Text style={[styles.tabText, filter === 'active' && styles.tabTextActive]}>
            Đang xử lý
          </Text>
        </Pressable>
        <Pressable
          style={[styles.tab, filter === 'done' && styles.tabActive]}
          onPress={() => setFilter('done')}
        >
          <Text style={[styles.tabText, filter === 'done' && styles.tabTextActive]}>
            Đã xong / Huỷ
          </Text>
        </Pressable>
      </View>

      <View style={styles.hintBanner}>
        <Text style={styles.hintBannerText}>
          Khi quán bấm Xác nhận, Delivery Service tạo phiếu cho Shipper nhận trước; Shipper chỉ bắt đầu giao sau khi quán báo Sẵn sàng.
        </Text>
      </View>

      {loading && orders.length === 0 ? (
        <View style={styles.center}>
          <ActivityIndicator size="large" color={COLORS.primary} />
        </View>
      ) : (
        <FlatList
          data={orders}
          keyExtractor={(o) => o.id}
          contentContainerStyle={styles.listContent}
          refreshControl={
            <RefreshControl
              refreshing={refreshing}
              onRefresh={() => {
                setRefreshing(true);
                void loadOrders(true);
              }}
              tintColor={COLORS.primary}
            />
          }
          renderItem={({ item }) => {
            const meta = ORDER_STATUS_META[item.status] || ORDER_STATUS_META.placed;
            const payMeta = PAYMENT_STATUS_META[item.payment.status] || PAYMENT_STATUS_META.pending;
            return (
              <Pressable
                style={styles.card}
                onPress={() => router.push({ pathname: '/order/[id]', params: { id: item.id } })}
              >
                <View style={styles.rowBetween}>
                  <Text style={styles.restName} numberOfLines={1}>
                    {item.restaurant.name}
                  </Text>
                  <StatusBadge label={meta.label} color={meta.color} bg={meta.bg} />
                </View>

                <View style={styles.rowBetween}>
                  <Text style={styles.metaLine}>
                    #{item.id.slice(0, 8).toUpperCase()} · {formatTime(item.createdAt)}
                  </Text>
                  <StatusBadge
                    label={`${item.payment.method.toUpperCase()} · ${payMeta.label}`}
                    color={payMeta.color}
                    bg={payMeta.bg}
                  />
                </View>

                <View style={styles.itemsBox}>
                  {item.items?.map((i, idx) => (
                    <Text key={`${i.menuItemId}-${idx}`} style={styles.itemLine}>
                      • {i.quantity}x {i.name} ({formatVnd(i.subtotal)})
                    </Text>
                  ))}
                </View>

                <View style={styles.rowBetween}>
                  <Text style={styles.address} numberOfLines={1}>
                    📍 {item.deliveryAddress}
                  </Text>
                  <Text style={styles.total}>{formatVnd(item.total)}</Text>
                </View>

                {renderActions(item)}
              </Pressable>
            );
          }}
          ListEmptyComponent={
            <View style={styles.center}>
              <Text style={{ fontSize: 38 }}>👨‍🍳</Text>
              <Text style={styles.emptyText}>Chưa có đơn hàng nào trong mục này</Text>
            </View>
          }
        />
      )}

      <Modal
        visible={Boolean(rejectOrder)}
        transparent
        animationType="fade"
        onRequestClose={() => setRejectOrder(null)}
      >
        <View style={styles.backdrop}>
          <View style={styles.modalCard}>
            <Text style={styles.modalTitle}>
              Từ chối / Huỷ đơn #{rejectOrder?.id.slice(0, 8).toUpperCase()}
            </Text>
            <Text style={styles.modalDesc}>
              Nếu khách đã thanh toán bằng Ví, Payment Service sẽ tự động hoàn tiền qua RabbitMQ Saga.
            </Text>
            <TextInput
              style={styles.input}
              value={rejectReason}
              onChangeText={setRejectReason}
              placeholder="Lý do (vd: Hết nguyên liệu, quán quá tải...)"
              placeholderTextColor={COLORS.textLight}
            />
            <View style={styles.modalActions}>
              <Pressable
                style={[styles.modalBtn, { backgroundColor: COLORS.bg }]}
                onPress={() => setRejectOrder(null)}
              >
                <Text style={{ color: COLORS.textMuted, fontWeight: '700' }}>Đóng</Text>
              </Pressable>
              <Pressable
                style={[styles.modalBtn, { backgroundColor: COLORS.danger }]}
                disabled={Boolean(busyId)}
                onPress={() =>
                  rejectOrder &&
                  void advanceStatus(
                    rejectOrder.id,
                    'cancelled',
                    rejectReason.trim() || 'Nhà hàng từ chối đơn',
                  )
                }
              >
                {busyId === rejectOrder?.id ? (
                  <ActivityIndicator color="#fff" size="small" />
                ) : (
                  <Text style={{ color: '#fff', fontWeight: '800' }}>Xác nhận huỷ</Text>
                )}
              </Pressable>
            </View>
          </View>
        </View>
      </Modal>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: COLORS.bg },
  tabs: {
    flexDirection: 'row',
    padding: 12,
    gap: 8,
    backgroundColor: COLORS.card,
    borderBottomWidth: 1,
    borderBottomColor: COLORS.border,
  },
  tab: {
    flex: 1,
    paddingVertical: 9,
    borderRadius: 10,
    alignItems: 'center',
    backgroundColor: COLORS.bg,
  },
  tabActive: { backgroundColor: COLORS.primarySoft },
  tabText: { fontSize: 13, fontWeight: '700', color: COLORS.textMuted },
  tabTextActive: { color: COLORS.primary },
  listContent: { padding: 16, gap: 12, flexGrow: 1 },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 24, gap: 8 },
  emptyText: { color: COLORS.textMuted, fontSize: 14 },
  card: {
    backgroundColor: COLORS.card,
    borderRadius: 16,
    padding: 14,
    gap: 8,
    borderWidth: 1,
    borderColor: COLORS.border,
  },
  rowBetween: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 8 },
  restName: { fontSize: 15, fontWeight: '800', color: COLORS.text, flex: 1 },
  metaLine: { fontSize: 12, color: COLORS.textLight },
  itemsBox: { backgroundColor: COLORS.bg, padding: 10, borderRadius: 10, gap: 4 },
  itemLine: { fontSize: 13, color: COLORS.text, fontWeight: '600' },
  address: { fontSize: 12, color: COLORS.textMuted, flex: 1 },
  total: { fontSize: 15, fontWeight: '900', color: COLORS.primary },
  actionsRow: { flexDirection: 'row', gap: 10, marginTop: 4 },
  btn: {
    flex: 1,
    paddingVertical: 11,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
  },
  btnPrimary: { backgroundColor: COLORS.primary },
  btnSuccess: { backgroundColor: COLORS.success, marginTop: 4 },
  btnPrimaryText: { color: '#fff', fontWeight: '800', fontSize: 13 },
  btnDanger: { backgroundColor: COLORS.dangerSoft },
  btnDangerText: { color: COLORS.danger, fontWeight: '800', fontSize: 13 },
  hintBanner: {
    backgroundColor: COLORS.infoSoft,
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderBottomWidth: 1,
    borderBottomColor: '#DBEAFE',
  },
  hintBannerText: { fontSize: 11, color: '#1E40AF', lineHeight: 16, fontWeight: '600' },
  backdrop: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.45)',
    justifyContent: 'center',
    padding: 20,
  },
  modalCard: { backgroundColor: COLORS.card, borderRadius: 20, padding: 20, gap: 12 },
  modalTitle: { fontSize: 17, fontWeight: '900', color: COLORS.text },
  modalDesc: { fontSize: 12, color: COLORS.textMuted, lineHeight: 18 },
  input: {
    borderWidth: 1,
    borderColor: COLORS.border,
    borderRadius: 12,
    paddingHorizontal: 14,
    paddingVertical: 11,
    fontSize: 14,
    color: COLORS.text,
    backgroundColor: COLORS.bg,
  },
  modalActions: { flexDirection: 'row', justifyContent: 'flex-end', gap: 10 },
  modalBtn: { paddingHorizontal: 18, paddingVertical: 11, borderRadius: 12, minWidth: 90, alignItems: 'center' },
});
