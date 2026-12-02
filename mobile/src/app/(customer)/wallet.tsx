import React, { useCallback, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { useFocusEffect } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { COLORS, formatTime, formatVnd } from '@/constants/foodTheme';
import { api } from '@/lib/api';
import type { NotificationItem, Wallet } from '@/types/api';

const QUICK_AMOUNTS = [50000, 100000, 300000, 500000];

export default function CustomerWalletScreen() {
  const [wallet, setWallet] = useState<Wallet | null>(null);
  const [notifications, setNotifications] = useState<NotificationItem[]>([]);
  const [customAmount, setCustomAmount] = useState('');
  const [loading, setLoading] = useState(true);
  const [toppingUp, setToppingUp] = useState(false);
  const [refreshing, setRefreshing] = useState(false);

  const loadAll = useCallback(async (silent = false) => {
    if (!silent) setLoading(true);
    try {
      const [w, notifs] = await Promise.all([
        api.getWallet(),
        api.listNotifications().catch(() => [] as NotificationItem[]),
      ]);
      setWallet(w);
      setNotifications(notifs.slice(0, 20));
    } catch (err: any) {
      if (!silent) Alert.alert('Lỗi', err?.message || 'Không thể tải ví điện tử');
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  useFocusEffect(
    useCallback(() => {
      void loadAll(wallet !== null);
    }, [loadAll, wallet]),
  );

  const handleTopUp = async (amount: number) => {
    if (!Number.isInteger(amount) || amount < 10000 || amount > 10000000) {
      Alert.alert('Số tiền không hợp lệ', 'Nạp tối thiểu 10.000đ và tối đa 10.000.000đ.');
      return;
    }
    setToppingUp(true);
    try {
      const updated = await api.topUpWallet(amount);
      setWallet(updated);
      setCustomAmount('');
      Alert.alert('Nạp tiền thành công', `Đã nạp ${formatVnd(amount)} vào ví.`);
    } catch (err: any) {
      Alert.alert('Nạp tiền thất bại', err?.message || 'Vui lòng thử lại');
    } finally {
      setToppingUp(false);
    }
  };

  if (loading && !wallet) {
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
            void loadAll(true);
          }}
          tintColor={COLORS.primary}
        />
      }
    >
      <View style={styles.balanceCard}>
        <View style={styles.balanceHeader}>
          <Ionicons name="wallet" size={22} color="rgba(255,255,255,0.9)" />
          <Text style={styles.balanceLabel}>Số dư ví FoodPay</Text>
        </View>
        <Text style={styles.balanceValue}>{formatVnd(wallet?.balance ?? 0)}</Text>
        <Text style={styles.balanceSub}>
          Dùng để thanh toán đơn hàng tức thời và nhận hoàn tiền tự động khi huỷ đơn (Saga).
        </Text>
      </View>

      <View style={styles.section}>
        <Text style={styles.sectionTitle}>Nạp tiền nhanh (giả lập)</Text>
        <View style={styles.quickGrid}>
          {QUICK_AMOUNTS.map((amt) => (
            <Pressable
              key={amt}
              style={styles.quickBtn}
              disabled={toppingUp}
              onPress={() => handleTopUp(amt)}
            >
              <Text style={styles.quickText}>+{formatVnd(amt)}</Text>
            </Pressable>
          ))}
        </View>

        <View style={styles.customRow}>
          <TextInput
            style={styles.input}
            value={customAmount}
            onChangeText={setCustomAmount}
            keyboardType="number-pad"
            placeholder="Nhập số tiền (vd: 200000)"
            placeholderTextColor={COLORS.textLight}
          />
          <Pressable
            style={[styles.topUpBtn, toppingUp && { opacity: 0.6 }]}
            disabled={toppingUp}
            onPress={() => handleTopUp(parseInt(customAmount, 10))}
          >
            {toppingUp ? (
              <ActivityIndicator color="#fff" size="small" />
            ) : (
              <Text style={styles.topUpBtnText}>Nạp</Text>
            )}
          </Pressable>
        </View>
      </View>

      <View style={styles.section}>
        <Text style={styles.sectionTitle}>Thông báo sự kiện (RabbitMQ)</Text>
        {notifications.length === 0 ? (
          <Text style={styles.emptyNotif}>Chưa có thông báo mới</Text>
        ) : (
          notifications.map((n) => (
            <View key={String(n.id)} style={styles.notifRow}>
              <View style={styles.notifDot} />
              <View style={{ flex: 1 }}>
                <Text style={styles.notifMsg}>{n.message}</Text>
                <Text style={styles.notifMeta}>
                  {n.type} · {formatTime(n.createdAt)}
                </Text>
              </View>
            </View>
          ))
        )}
      </View>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: COLORS.bg },
  content: { padding: 16, gap: 16, paddingBottom: 32 },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  balanceCard: {
    backgroundColor: COLORS.primary,
    borderRadius: 20,
    padding: 20,
    gap: 8,
  },
  balanceHeader: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  balanceLabel: { color: 'rgba(255,255,255,0.9)', fontSize: 14, fontWeight: '700' },
  balanceValue: { color: '#fff', fontSize: 32, fontWeight: '900' },
  balanceSub: { color: 'rgba(255,255,255,0.82)', fontSize: 12, lineHeight: 17 },
  section: {
    backgroundColor: COLORS.card,
    borderRadius: 18,
    padding: 16,
    gap: 12,
    borderWidth: 1,
    borderColor: COLORS.border,
  },
  sectionTitle: { fontSize: 15, fontWeight: '800', color: COLORS.text },
  quickGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  quickBtn: {
    width: '48%',
    flexGrow: 1,
    backgroundColor: COLORS.primarySoft,
    paddingVertical: 12,
    borderRadius: 12,
    alignItems: 'center',
  },
  quickText: { color: COLORS.primary, fontWeight: '800', fontSize: 14 },
  customRow: { flexDirection: 'row', gap: 10 },
  input: {
    flex: 1,
    borderWidth: 1,
    borderColor: COLORS.border,
    borderRadius: 12,
    paddingHorizontal: 14,
    paddingVertical: 11,
    fontSize: 14,
    color: COLORS.text,
    backgroundColor: COLORS.bg,
  },
  topUpBtn: {
    backgroundColor: COLORS.primary,
    paddingHorizontal: 20,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
  },
  topUpBtnText: { color: '#fff', fontWeight: '800', fontSize: 14 },
  emptyNotif: { color: COLORS.textMuted, fontSize: 13 },
  notifRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 10,
    paddingVertical: 6,
    borderBottomWidth: 1,
    borderBottomColor: COLORS.bg,
  },
  notifDot: {
    width: 8,
    height: 8,
    borderRadius: 4,
    backgroundColor: COLORS.primary,
    marginTop: 6,
  },
  notifMsg: { fontSize: 13, fontWeight: '700', color: COLORS.text },
  notifMeta: { fontSize: 11, color: COLORS.textLight, marginTop: 2 },
});
