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
import { useFocusEffect, useRouter } from 'expo-router';
import {
  COLORS,
  DELIVERY_STATUS_META,
  formatTime,
  formatVnd,
  ORDER_STATUS_META,
  PAYMENT_RECORD_STATUS_META,
  PAYMENT_STATUS_META,
} from '@/constants/foodTheme';
import { StatusBadge } from '@/components/StatusBadge';
import { api } from '@/lib/api';
import type { Delivery, Order, PaymentRecord } from '@/types/api';

type OpsTab = 'orders' | 'payments' | 'deliveries';

export default function AdminOperationsScreen() {
  const router = useRouter();
  const [tab, setTab] = useState<OpsTab>('orders');
  const [orders, setOrders] = useState<Order[]>([]);
  const [payments, setPayments] = useState<PaymentRecord[]>([]);
  const [deliveries, setDeliveries] = useState<Delivery[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);

  const loadData = useCallback(
    async (silent = false) => {
      if (!silent) setLoading(true);
      try {
        if (tab === 'orders') {
          const res = await api.allOrders({ limit: 50 });
          setOrders(res.items);
        } else if (tab === 'payments') {
          const res = await api.allPayments({ limit: 50 });
          setPayments(res.items);
        } else {
          const list = await api.listDeliveries();
          setDeliveries(list);
        }
      } catch (err: any) {
        if (!silent) Alert.alert('Lỗi', err?.message || 'Không thể tải dữ liệu giám sát');
      } finally {
        setLoading(false);
        setRefreshing(false);
      }
    },
    [tab],
  );

  useFocusEffect(
    useCallback(() => {
      void loadData(false);
    }, [loadData]),
  );

  const handleCancelOrder = (orderId: string) => {
    Alert.alert('Huỷ đơn hàng?', `Admin xác nhận huỷ đơn #${orderId.slice(0, 8).toUpperCase()}?`, [
      { text: 'Đóng', style: 'cancel' },
      {
        text: 'Huỷ đơn',
        style: 'destructive',
        onPress: async () => {
          setBusyId(orderId);
          try {
            await api.cancelOrder(orderId, 'Admin huỷ đơn từ Mobile');
            await loadData(true);
          } catch (err: any) {
            Alert.alert('Không thể huỷ', err?.message || 'Vui lòng thử lại');
          } finally {
            setBusyId(null);
          }
        },
      },
    ]);
  };

  return (
    <View style={styles.container}>
      <View style={styles.tabBar}>
        {(
          [
            { key: 'orders', label: 'Đơn hàng' },
            { key: 'payments', label: 'Thanh toán' },
            { key: 'deliveries', label: 'Vận chuyển' },
          ] as const
        ).map((t) => (
          <Pressable
            key={t.key}
            style={[styles.tab, tab === t.key && styles.tabActive]}
            onPress={() => setTab(t.key)}
          >
            <Text style={[styles.tabText, tab === t.key && styles.tabTextActive]}>{t.label}</Text>
          </Pressable>
        ))}
      </View>

      {loading ? (
        <View style={styles.center}>
          <ActivityIndicator size="large" color={COLORS.primary} />
        </View>
      ) : tab === 'orders' ? (
        <FlatList
          data={orders}
          keyExtractor={(o) => o.id}
          contentContainerStyle={styles.listContent}
          refreshControl={
            <RefreshControl
              refreshing={refreshing}
              onRefresh={() => {
                setRefreshing(true);
                void loadData(true);
              }}
              tintColor={COLORS.primary}
            />
          }
          renderItem={({ item: o }) => {
            const st = ORDER_STATUS_META[o.status] || ORDER_STATUS_META.placed;
            const pay = PAYMENT_STATUS_META[o.payment.status] || PAYMENT_STATUS_META.pending;
            const canCancel = ['pending_payment', 'placed', 'confirmed'].includes(o.status);
            return (
              <Pressable
                style={styles.card}
                onPress={() => router.push({ pathname: '/order/[id]', params: { id: o.id } })}
              >
                <View style={styles.rowBetween}>
                  <Text style={styles.title} numberOfLines={1}>
                    #{o.id.slice(0, 8).toUpperCase()} · {o.restaurant.name}
                  </Text>
                  <StatusBadge label={st.label} color={st.color} bg={st.bg} />
                </View>
                <View style={styles.rowBetween}>
                  <StatusBadge
                    label={`${o.payment.method.toUpperCase()} · ${pay.label}`}
                    color={pay.color}
                    bg={pay.bg}
                  />
                  <Text style={styles.amount}>{formatVnd(o.total)}</Text>
                </View>
                <View style={styles.rowBetween}>
                  <Text style={styles.meta}>{formatTime(o.createdAt)}</Text>
                  {canCancel && (
                    <Pressable
                      style={styles.cancelChip}
                      disabled={busyId === o.id}
                      onPress={() => handleCancelOrder(o.id)}
                    >
                      <Text style={styles.cancelChipText}>Huỷ đơn</Text>
                    </Pressable>
                  )}
                </View>
              </Pressable>
            );
          }}
        />
      ) : tab === 'payments' ? (
        <FlatList
          data={payments}
          keyExtractor={(p) => p.id}
          contentContainerStyle={styles.listContent}
          refreshControl={
            <RefreshControl
              refreshing={refreshing}
              onRefresh={() => {
                setRefreshing(true);
                void loadData(true);
              }}
              tintColor={COLORS.primary}
            />
          }
          renderItem={({ item: p }) => {
            const st = PAYMENT_RECORD_STATUS_META[p.status] || PAYMENT_RECORD_STATUS_META.pending;
            return (
              <Pressable
                style={styles.card}
                onPress={() => router.push({ pathname: '/order/[id]', params: { id: p.orderId } })}
              >
                <View style={styles.rowBetween}>
                  <Text style={styles.title}>
                    Đơn #{p.orderId.slice(0, 8).toUpperCase()} · {p.method.toUpperCase()}
                  </Text>
                  <StatusBadge label={st.label} color={st.color} bg={st.bg} />
                </View>
                <View style={styles.rowBetween}>
                  <Text style={styles.meta}>{formatTime(p.createdAt)}</Text>
                  <Text style={styles.amount}>{formatVnd(p.amount)}</Text>
                </View>
                {!!p.failureReason && (
                  <Text style={{ fontSize: 12, color: COLORS.danger }}>{p.failureReason}</Text>
                )}
              </Pressable>
            );
          }}
        />
      ) : (
        <FlatList
          data={deliveries}
          keyExtractor={(d) => String(d.id)}
          contentContainerStyle={styles.listContent}
          refreshControl={
            <RefreshControl
              refreshing={refreshing}
              onRefresh={() => {
                setRefreshing(true);
                void loadData(true);
              }}
              tintColor={COLORS.primary}
            />
          }
          renderItem={({ item: d }) => {
            const st = DELIVERY_STATUS_META[d.status] || DELIVERY_STATUS_META.pending;
            return (
              <Pressable
                style={styles.card}
                onPress={() => router.push({ pathname: '/order/[id]', params: { id: d.order_id } })}
              >
                <View style={styles.rowBetween}>
                  <Text style={styles.title} numberOfLines={1}>
                    Phiếu #{d.id} · Đơn #{d.order_id.slice(0, 8).toUpperCase()}
                  </Text>
                  <StatusBadge label={st.label} color={st.color} bg={st.bg} />
                </View>
                <Text style={styles.meta}>🏪 {d.restaurant_name || '—'}</Text>
                <Text style={styles.meta} numberOfLines={1}>
                  📍 {d.customer_address || '—'}
                </Text>
                <Text style={styles.meta}>Cập nhật: {formatTime(d.updated_at)}</Text>
              </Pressable>
            );
          }}
        />
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: COLORS.bg },
  tabBar: {
    flexDirection: 'row',
    gap: 8,
    padding: 12,
    backgroundColor: COLORS.card,
    borderBottomWidth: 1,
    borderBottomColor: COLORS.border,
  },
  tab: {
    flex: 1,
    paddingVertical: 9,
    borderRadius: 10,
    backgroundColor: COLORS.bg,
    alignItems: 'center',
  },
  tabActive: { backgroundColor: COLORS.primarySoft },
  tabText: { fontSize: 12, fontWeight: '700', color: COLORS.textMuted },
  tabTextActive: { color: COLORS.primary },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  listContent: { padding: 16, gap: 10, flexGrow: 1 },
  card: {
    backgroundColor: COLORS.card,
    borderRadius: 14,
    padding: 14,
    gap: 6,
    borderWidth: 1,
    borderColor: COLORS.border,
  },
  rowBetween: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 8 },
  title: { fontSize: 13, fontWeight: '800', color: COLORS.text, flex: 1 },
  amount: { fontSize: 14, fontWeight: '900', color: COLORS.primary },
  meta: { fontSize: 11, color: COLORS.textMuted },
  cancelChip: {
    backgroundColor: COLORS.dangerSoft,
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 8,
  },
  cancelChipText: { color: COLORS.danger, fontSize: 11, fontWeight: '800' },
});
