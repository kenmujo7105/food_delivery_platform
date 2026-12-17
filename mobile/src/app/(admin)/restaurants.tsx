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
import { COLORS, formatVnd, RESTAURANT_STATUS_META } from '@/constants/foodTheme';
import { StatusBadge } from '@/components/StatusBadge';
import { api } from '@/lib/api';
import type { Restaurant, RestaurantStatus } from '@/types/api';

const TABS: { key: RestaurantStatus; label: string }[] = [
  { key: 'pending', label: 'Chờ duyệt' },
  { key: 'approved', label: 'Đã duyệt' },
  { key: 'rejected', label: 'Từ chối' },
  { key: 'suspended', label: 'Đình chỉ' },
];

export default function AdminRestaurantsScreen() {
  const [status, setStatus] = useState<RestaurantStatus>('pending');
  const [items, setItems] = useState<Restaurant[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);

  const loadList = useCallback(
    async (silent = false) => {
      if (!silent) setLoading(true);
      try {
        const res = await api.listRestaurants({ status, limit: 50 });
        setItems(res.items);
      } catch (err: any) {
        if (!silent) Alert.alert('Lỗi', err?.message || 'Không tải được danh sách nhà hàng');
      } finally {
        setLoading(false);
        setRefreshing(false);
      }
    },
    [status],
  );

  useFocusEffect(
    useCallback(() => {
      void loadList(false);
    }, [loadList]),
  );

  const changeStatus = async (id: string, nextStatus: RestaurantStatus) => {
    setBusyId(id);
    try {
      await api.setRestaurantStatus(id, nextStatus);
      await loadList(true);
    } catch (err: any) {
      Alert.alert('Không thể cập nhật', err?.message || 'Vui lòng thử lại');
    } finally {
      setBusyId(null);
    }
  };

  return (
    <View style={styles.container}>
      <View style={styles.tabBar}>
        {TABS.map((t) => (
          <Pressable
            key={t.key}
            style={[styles.tab, status === t.key && styles.tabActive]}
            onPress={() => setStatus(t.key)}
          >
            <Text style={[styles.tabText, status === t.key && styles.tabTextActive]}>{t.label}</Text>
          </Pressable>
        ))}
      </View>

      {loading && items.length === 0 ? (
        <View style={styles.center}>
          <ActivityIndicator size="large" color={COLORS.primary} />
        </View>
      ) : (
        <FlatList
          data={items}
          keyExtractor={(r) => r.id}
          contentContainerStyle={styles.listContent}
          refreshControl={
            <RefreshControl
              refreshing={refreshing}
              onRefresh={() => {
                setRefreshing(true);
                void loadList(true);
              }}
              tintColor={COLORS.primary}
            />
          }
          renderItem={({ item }) => {
            const meta = RESTAURANT_STATUS_META[item.status] || RESTAURANT_STATUS_META.pending;
            const busy = busyId === item.id;
            return (
              <View style={styles.card}>
                <View style={styles.rowBetween}>
                  <Text style={styles.name} numberOfLines={1}>
                    {item.name}
                  </Text>
                  <StatusBadge label={meta.label} color={meta.color} bg={meta.bg} />
                </View>
                <Text style={styles.addr}>📍 {item.address}</Text>
                <Text style={styles.meta}>
                  Ship {formatVnd(item.deliveryFee)} · {item.cuisines?.join(', ') || 'Chưa phân loại'}
                </Text>

                <View style={styles.actionsRow}>
                  {item.status !== 'approved' && (
                    <Pressable
                      style={[styles.btn, { backgroundColor: COLORS.success }]}
                      disabled={busy}
                      onPress={() => void changeStatus(item.id, 'approved')}
                    >
                      <Text style={styles.btnText}>Duyệt mở bán</Text>
                    </Pressable>
                  )}
                  {item.status === 'pending' && (
                    <Pressable
                      style={[styles.btn, { backgroundColor: COLORS.dangerSoft }]}
                      disabled={busy}
                      onPress={() => void changeStatus(item.id, 'rejected')}
                    >
                      <Text style={[styles.btnText, { color: COLORS.danger }]}>Từ chối</Text>
                    </Pressable>
                  )}
                  {item.status === 'approved' && (
                    <Pressable
                      style={[styles.btn, { backgroundColor: COLORS.warningSoft }]}
                      disabled={busy}
                      onPress={() => void changeStatus(item.id, 'suspended')}
                    >
                      <Text style={[styles.btnText, { color: '#B45309' }]}>Tạm đình chỉ</Text>
                    </Pressable>
                  )}
                </View>
              </View>
            );
          }}
          ListEmptyComponent={
            <View style={styles.center}>
              <Text style={styles.emptyText}>Không có nhà hàng nào ở trạng thái này</Text>
            </View>
          }
        />
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: COLORS.bg },
  tabBar: {
    flexDirection: 'row',
    gap: 6,
    padding: 12,
    backgroundColor: COLORS.card,
    borderBottomWidth: 1,
    borderBottomColor: COLORS.border,
  },
  tab: {
    flex: 1,
    paddingVertical: 8,
    borderRadius: 10,
    backgroundColor: COLORS.bg,
    alignItems: 'center',
  },
  tabActive: { backgroundColor: COLORS.primarySoft },
  tabText: { fontSize: 11, fontWeight: '700', color: COLORS.textMuted },
  tabTextActive: { color: COLORS.primary },
  listContent: { padding: 16, gap: 12, flexGrow: 1 },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 24 },
  emptyText: { color: COLORS.textMuted, fontSize: 13 },
  card: {
    backgroundColor: COLORS.card,
    borderRadius: 16,
    padding: 14,
    gap: 6,
    borderWidth: 1,
    borderColor: COLORS.border,
  },
  rowBetween: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 8 },
  name: { fontSize: 15, fontWeight: '800', color: COLORS.text, flex: 1 },
  addr: { fontSize: 12, color: COLORS.textMuted },
  meta: { fontSize: 12, color: COLORS.textLight },
  actionsRow: { flexDirection: 'row', gap: 8, marginTop: 6 },
  btn: { flex: 1, paddingVertical: 10, borderRadius: 10, alignItems: 'center' },
  btnText: { color: '#fff', fontWeight: '800', fontSize: 12 },
});
