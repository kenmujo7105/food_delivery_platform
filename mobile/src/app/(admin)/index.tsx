import React, { useCallback, useState } from 'react';
import {
  ActivityIndicator,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { useFocusEffect, useRouter } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { COLORS, formatVnd } from '@/constants/foodTheme';
import { api } from '@/lib/api';
import type { HealthResponse } from '@/types/api';

export default function AdminDashboardScreen() {
  const router = useRouter();
  const [health, setHealth] = useState<HealthResponse | null>(null);
  const [kpi, setKpi] = useState({
    users: 0,
    approvedRests: 0,
    pendingRests: 0,
    orders: 0,
    revenue: 0,
    succeededPayments: 0,
  });
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);

  const loadDashboard = useCallback(async (silent = false) => {
    if (!silent) setLoading(true);
    try {
      const [h, usersRes, approvedRes, pendingRes, ordersRes, paymentsRes] = await Promise.all([
        api.health().catch(() => null),
        api.listUsers({ limit: 1 }).catch(() => ({ total: 0, items: [], page: 1, limit: 1 })),
        api.listRestaurants({ status: 'approved', limit: 1 }).catch(() => ({ total: 0, items: [], page: 1, limit: 1 })),
        api.listRestaurants({ status: 'pending', limit: 1 }).catch(() => ({ total: 0, items: [], page: 1, limit: 1 })),
        api.allOrders({ limit: 1 }).catch(() => ({ total: 0, items: [], page: 1, limit: 1 })),
        api.allPayments({ status: 'succeeded', limit: 100 }).catch(() => ({ total: 0, items: [], page: 1, limit: 100 })),
      ]);
      setHealth(h);
      const revenue = paymentsRes.items.reduce((sum, p) => sum + (p.amount || 0), 0);
      setKpi({
        users: usersRes.total,
        approvedRests: approvedRes.total,
        pendingRests: pendingRes.total,
        orders: ordersRes.total,
        revenue,
        succeededPayments: paymentsRes.total,
      });
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  useFocusEffect(
    useCallback(() => {
      void loadDashboard(health !== null);
    }, [loadDashboard, health]),
  );

  if (loading && !health) {
    return (
      <View style={styles.center}>
        <ActivityIndicator size="large" color={COLORS.primary} />
      </View>
    );
  }

  return (
    <ScrollView
      style={styles.container}
      contentContainerStyle={styles.content}
      refreshControl={
        <RefreshControl
          refreshing={refreshing}
          onRefresh={() => {
            setRefreshing(true);
            void loadDashboard(true);
          }}
          tintColor={COLORS.primary}
        />
      }
    >
      <View style={styles.kpiGrid}>
        <Pressable style={styles.kpiCard} onPress={() => router.push('/(admin)/users')}>
          <Ionicons name="people-outline" size={20} color="#2563EB" />
          <Text style={styles.kpiVal}>{kpi.users}</Text>
          <Text style={styles.kpiLabel}>Tổng người dùng</Text>
        </Pressable>

        <Pressable style={styles.kpiCard} onPress={() => router.push('/(admin)/restaurants')}>
          <Ionicons name="storefront-outline" size={20} color="#D97706" />
          <Text style={styles.kpiVal}>
            {kpi.approvedRests}
            <Text style={{ fontSize: 13, color: '#D97706' }}> / {kpi.pendingRests} chờ</Text>
          </Text>
          <Text style={styles.kpiLabel}>Nhà hàng duyệt</Text>
        </Pressable>

        <Pressable style={styles.kpiCard} onPress={() => router.push('/(admin)/operations')}>
          <Ionicons name="receipt-outline" size={20} color={COLORS.primary} />
          <Text style={styles.kpiVal}>{kpi.orders}</Text>
          <Text style={styles.kpiLabel}>Tổng đơn hàng</Text>
        </Pressable>

        <Pressable style={styles.kpiCard} onPress={() => router.push('/(admin)/operations')}>
          <Ionicons name="card-outline" size={20} color={COLORS.success} />
          <Text style={[styles.kpiVal, { color: COLORS.success, fontSize: 17 }]}>
            {formatVnd(kpi.revenue)}
          </Text>
          <Text style={styles.kpiLabel}>{kpi.succeededPayments} giao dịch OK</Text>
        </Pressable>
      </View>

      <View style={styles.section}>
        <View style={styles.rowBetween}>
          <View style={{ flex: 1 }}>
            <Text style={styles.sectionTitle}>Trạng thái 6 Microservices (Consul)</Text>
            <Text style={styles.sectionSub}>Dữ liệu trực tiếp từ API Gateway /health</Text>
          </View>
          <View
            style={[
              styles.gatewayBadge,
              {
                backgroundColor: health?.gateway === 'UP' ? COLORS.successSoft : COLORS.dangerSoft,
              },
            ]}
          >
            <Text
              style={{
                fontSize: 11,
                fontWeight: '800',
                color: health?.gateway === 'UP' ? COLORS.success : COLORS.danger,
              }}
            >
              Gateway: {health?.gateway || 'DOWN'}
            </Text>
          </View>
        </View>

        <View style={{ gap: 8 }}>
          {(health?.services || []).map((svc) => {
            const up = svc.status === 'UP';
            return (
              <View
                key={svc.name}
                style={[
                  styles.svcCard,
                  {
                    backgroundColor: up ? '#F0FDF4' : COLORS.dangerSoft,
                    borderColor: up ? '#BBF7D0' : '#FECACA',
                  },
                ]}
              >
                <Ionicons
                  name={up ? 'checkmark-circle' : 'close-circle'}
                  size={20}
                  color={up ? COLORS.success : COLORS.danger}
                />
                <View style={{ flex: 1 }}>
                  <Text style={styles.svcName}>{svc.name}</Text>
                  <Text style={styles.svcTarget} numberOfLines={1}>
                    {svc.target || svc.error || 'Service Discovery'}
                  </Text>
                </View>
                <View
                  style={[
                    styles.svcPill,
                    { backgroundColor: up ? COLORS.success : COLORS.danger },
                  ]}
                >
                  <Text style={styles.svcPillText}>{svc.status}</Text>
                </View>
              </View>
            );
          })}
        </View>
      </View>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: COLORS.bg },
  content: { padding: 16, gap: 16, paddingBottom: 36 },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  kpiGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 10 },
  kpiCard: {
    width: '48%',
    flexGrow: 1,
    backgroundColor: COLORS.card,
    borderRadius: 16,
    padding: 14,
    gap: 6,
    borderWidth: 1,
    borderColor: COLORS.border,
  },
  kpiVal: { fontSize: 22, fontWeight: '900', color: COLORS.text },
  kpiLabel: { fontSize: 12, fontWeight: '600', color: COLORS.textMuted },
  section: {
    backgroundColor: COLORS.card,
    borderRadius: 18,
    padding: 16,
    gap: 12,
    borderWidth: 1,
    borderColor: COLORS.border,
  },
  rowBetween: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 10 },
  sectionTitle: { fontSize: 15, fontWeight: '900', color: COLORS.text },
  sectionSub: { fontSize: 11, color: COLORS.textMuted, marginTop: 2 },
  gatewayBadge: { paddingHorizontal: 10, paddingVertical: 5, borderRadius: 999 },
  svcCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    padding: 12,
    borderRadius: 14,
    borderWidth: 1,
  },
  svcName: { fontSize: 13, fontWeight: '800', color: COLORS.text },
  svcTarget: { fontSize: 11, color: COLORS.textMuted, marginTop: 1 },
  svcPill: { paddingHorizontal: 9, paddingVertical: 3, borderRadius: 999 },
  svcPillText: { color: '#fff', fontSize: 10, fontWeight: '800' },
});
