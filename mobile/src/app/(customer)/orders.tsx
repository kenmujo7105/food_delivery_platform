import React, { useCallback, useState } from 'react';
import {
  ActivityIndicator,
  FlatList,
  Pressable,
  RefreshControl,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { useFocusEffect, useRouter } from 'expo-router';
import { COLORS, formatTime, formatVnd, ORDER_STATUS_META, PAYMENT_STATUS_META } from '@/constants/foodTheme';
import { api } from '@/lib/api';
import { StatusBadge } from '@/components/StatusBadge';
import type { Order } from '@/types/api';

type OrderFilter = 'all' | 'active' | 'delivered' | 'cancelled';

const FILTERS: { key: OrderFilter; label: string }[] = [
  { key: 'all', label: 'Tất cả' },
  { key: 'active', label: 'Đang xử lý' },
  { key: 'delivered', label: 'Đã giao' },
  { key: 'cancelled', label: 'Đã huỷ' },
];

export default function CustomerOrdersScreen() {
  const router = useRouter();
  const [filter, setFilter] = useState<OrderFilter>('all');
  const [orders, setOrders] = useState<Order[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);

  const loadOrders = useCallback(async (silent = false) => {
    if (!silent) setLoading(true);
    try {
      const statusParam =
        filter === 'active'
          ? 'pending_payment,placed,confirmed,preparing,ready_for_pickup,delivering'
          : filter === 'delivered'
            ? 'delivered'
            : filter === 'cancelled'
              ? 'cancelled'
              : undefined;
      const res = await api.myOrders({ status: statusParam, limit: 50 });
      setOrders(res.items);
    } catch {
      /* ignore */
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, [filter]);

  useFocusEffect(
    useCallback(() => {
      void loadOrders(orders.length > 0);
      const timer = setInterval(() => void loadOrders(true), 5000);
      return () => clearInterval(timer);
    }, [loadOrders, orders.length]),
  );

  if (loading && orders.length === 0) {
    return (
      <View style={styles.center}>
        <ActivityIndicator size="large" color={COLORS.primary} />
      </View>
    );
  }

  return (
    <View style={styles.container}>
      <View style={styles.filterBar}>
        {FILTERS.map((f) => (
          <Pressable
            key={f.key}
            style={[styles.filterPill, filter === f.key && styles.filterPillActive]}
            onPress={() => setFilter(f.key)}
          >
            <Text style={[styles.filterText, filter === f.key && styles.filterTextActive]}>
              {f.label}
            </Text>
          </Pressable>
        ))}
      </View>

      <FlatList
        style={styles.container}
        contentContainerStyle={styles.content}
        data={orders}
      keyExtractor={(o) => o.id}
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
        const statusMeta = ORDER_STATUS_META[item.status] || ORDER_STATUS_META.placed;
        const payMeta = PAYMENT_STATUS_META[item.payment.status] || PAYMENT_STATUS_META.pending;
        const itemSummary =
          item.items?.map((i) => `${i.quantity}x ${i.name}`).join(', ') || 'Chi tiết đơn hàng';
        return (
          <Pressable
            style={styles.card}
            onPress={() => router.push({ pathname: '/order/[id]', params: { id: item.id } })}
          >
            <View style={styles.rowBetween}>
              <Text style={styles.restName} numberOfLines={1}>
                {item.restaurant.name}
              </Text>
              <StatusBadge label={statusMeta.label} color={statusMeta.color} bg={statusMeta.bg} />
            </View>

            <Text style={styles.itemsText} numberOfLines={2}>
              {itemSummary}
            </Text>

            <View style={styles.divider} />

            <View style={styles.rowBetween}>
              <View style={{ gap: 4 }}>
                <Text style={styles.timeText}>{formatTime(item.createdAt)}</Text>
                <StatusBadge
                  label={`${item.payment.method === 'wallet' ? 'Ví' : 'COD'} · ${payMeta.label}`}
                  color={payMeta.color}
                  bg={payMeta.bg}
                />
              </View>
              <Text style={styles.total}>{formatVnd(item.total)}</Text>
            </View>
          </Pressable>
        );
      }}
      ListEmptyComponent={
        <View style={styles.center}>
          <Text style={{ fontSize: 40 }}>🧾</Text>
          <Text style={styles.emptyTitle}>Không có đơn hàng nào</Text>
          <Text style={styles.emptySub}>Hãy chọn quán ngon ở tab Khám phá để đặt món ngay!</Text>
        </View>
      }
      />
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: COLORS.bg },
  filterBar: {
    flexDirection: 'row',
    gap: 6,
    paddingHorizontal: 14,
    paddingVertical: 10,
    backgroundColor: COLORS.card,
    borderBottomWidth: 1,
    borderBottomColor: COLORS.border,
  },
  filterPill: {
    flex: 1,
    paddingVertical: 7,
    borderRadius: 10,
    backgroundColor: COLORS.bg,
    alignItems: 'center',
  },
  filterPillActive: { backgroundColor: COLORS.primarySoft },
  filterText: { fontSize: 12, fontWeight: '700', color: COLORS.textMuted },
  filterTextActive: { color: COLORS.primary },
  content: { padding: 16, gap: 12, flexGrow: 1 },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 24, gap: 8 },
  card: {
    backgroundColor: COLORS.card,
    borderRadius: 16,
    padding: 14,
    gap: 8,
    borderWidth: 1,
    borderColor: COLORS.border,
  },
  rowBetween: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 10 },
  restName: { fontSize: 16, fontWeight: '800', color: COLORS.text, flex: 1 },
  itemsText: { fontSize: 13, color: COLORS.textMuted, lineHeight: 19 },
  divider: { height: 1, backgroundColor: COLORS.border, marginVertical: 2 },
  timeText: { fontSize: 11, color: COLORS.textLight },
  total: { fontSize: 16, fontWeight: '900', color: COLORS.primary },
  emptyTitle: { fontSize: 16, fontWeight: '800', color: COLORS.text },
  emptySub: { fontSize: 13, color: COLORS.textMuted, textAlign: 'center' },
});
