import React, { useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { useRouter } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { COLORS, DEMO_ACCOUNTS, ROLE_LABELS } from '@/constants/foodTheme';
import { useAuth } from '@/context/AuthContext';
import { useCart } from '@/context/CartContext';
import { ServerUrlModal } from '@/components/ServerUrlModal';
import type { UserRole } from '@/types/api';

export function getHomeRouteForRole(role: UserRole) {
  if (role === 'restaurant_owner') return '/(owner)' as const;
  if (role === 'shipper') return '/(shipper)' as const;
  return '/(customer)' as const;
}

export function SharedProfileScreen() {
  const { user, apiUrl, login, logout } = useAuth();
  const { clearCart } = useCart();
  const router = useRouter();
  const [modalVisible, setModalVisible] = useState(false);
  const [switchingEmail, setSwitchingEmail] = useState<string | null>(null);

  const handleSwitchDemo = async (email: string) => {
    setSwitchingEmail(email);
    try {
      clearCart();
      const nextUser = await login(email, '123456');
      router.replace(getHomeRouteForRole(nextUser.role));
    } catch (err: any) {
      Alert.alert('Không thể chuyển tài khoản', err?.message || 'Vui lòng thử lại');
    } finally {
      setSwitchingEmail(null);
    }
  };

  const handleLogout = async () => {
    clearCart();
    await logout();
    router.replace('/(auth)/login');
  };

  if (!user) return null;

  return (
    <ScrollView style={styles.container} contentContainerStyle={styles.content}>
      <View style={styles.headerCard}>
        <View style={styles.avatar}>
          <Text style={styles.avatarText}>
            {(user.fullName || user.email).slice(0, 1).toUpperCase()}
          </Text>
        </View>
        <View style={{ flex: 1 }}>
          <Text style={styles.name}>{user.fullName}</Text>
          <Text style={styles.email}>{user.email}</Text>
          <View style={styles.rolePill}>
            <Text style={styles.roleText}>{ROLE_LABELS[user.role] || user.role}</Text>
          </View>
        </View>
      </View>

      <View style={styles.section}>
        <Text style={styles.sectionTitle}>Thông tin liên hệ</Text>
        <View style={styles.infoRow}>
          <Ionicons name="call-outline" size={18} color={COLORS.textMuted} />
          <Text style={styles.infoText}>{user.phone || 'Chưa cập nhật số điện thoại'}</Text>
        </View>
        <View style={styles.infoRow}>
          <Ionicons name="location-outline" size={18} color={COLORS.textMuted} />
          <Text style={styles.infoText}>{user.address || 'Chưa cập nhật địa chỉ mặc định'}</Text>
        </View>
      </View>

      <View style={styles.section}>
        <Text style={styles.sectionTitle}>Kết nối API Gateway</Text>
        <Pressable style={styles.serverRow} onPress={() => setModalVisible(true)}>
          <View style={{ flex: 1 }}>
            <Text style={styles.serverLabel}>Server hiện tại</Text>
            <Text style={styles.serverUrl} numberOfLines={1}>
              {apiUrl}
            </Text>
          </View>
          <View style={styles.editBadge}>
            <Text style={styles.editBadgeText}>Đổi URL</Text>
          </View>
        </Pressable>
      </View>

      <View style={styles.section}>
        <Text style={styles.sectionTitle}>Chuyển nhanh vai trò Demo</Text>
        <Text style={styles.helperText}>
          Dùng để trải nghiệm trọn vẹn luồng Khách đặt → Chủ quán làm → Shipper giao ngay trên cùng
          điện thoại (mật khẩu mặc định: 123456).
        </Text>
        <View style={styles.demoGrid}>
          {DEMO_ACCOUNTS.map((acc) => {
            const active = user.email === acc.email;
            const busy = switchingEmail === acc.email;
            return (
              <Pressable
                key={acc.email}
                style={[styles.demoCard, active && styles.demoCardActive]}
                onPress={() => !active && handleSwitchDemo(acc.email)}
                disabled={!!switchingEmail}
              >
                <Text style={{ fontSize: 22 }}>{acc.icon}</Text>
                <View style={{ flex: 1 }}>
                  <Text style={styles.demoTitle}>{acc.label}</Text>
                  <Text style={styles.demoSub} numberOfLines={1}>
                    {acc.sub}
                  </Text>
                </View>
                {busy ? (
                  <ActivityIndicator size="small" color={COLORS.primary} />
                ) : active ? (
                  <Ionicons name="checkmark-circle" size={20} color={COLORS.primary} />
                ) : (
                  <Ionicons name="swap-horizontal" size={18} color={COLORS.textLight} />
                )}
              </Pressable>
            );
          })}
        </View>
      </View>

      <Pressable style={styles.logoutBtn} onPress={handleLogout}>
        <Ionicons name="log-out-outline" size={20} color={COLORS.danger} />
        <Text style={styles.logoutText}>Đăng xuất</Text>
      </Pressable>

      <ServerUrlModal visible={modalVisible} onClose={() => setModalVisible(false)} />
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: COLORS.bg },
  content: { padding: 16, gap: 16, paddingBottom: 40 },
  headerCard: {
    backgroundColor: COLORS.card,
    borderRadius: 18,
    padding: 18,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 14,
    borderWidth: 1,
    borderColor: COLORS.border,
  },
  avatar: {
    width: 60,
    height: 60,
    borderRadius: 30,
    backgroundColor: COLORS.primarySoft,
    alignItems: 'center',
    justifyContent: 'center',
  },
  avatarText: { fontSize: 26, fontWeight: '800', color: COLORS.primary },
  name: { fontSize: 18, fontWeight: '800', color: COLORS.text },
  email: { fontSize: 13, color: COLORS.textMuted, marginTop: 2 },
  rolePill: {
    marginTop: 8,
    backgroundColor: COLORS.primarySoft,
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 999,
    alignSelf: 'flex-start',
  },
  roleText: { fontSize: 12, fontWeight: '700', color: COLORS.primary },
  section: {
    backgroundColor: COLORS.card,
    borderRadius: 18,
    padding: 16,
    gap: 10,
    borderWidth: 1,
    borderColor: COLORS.border,
  },
  sectionTitle: { fontSize: 15, fontWeight: '800', color: COLORS.text },
  helperText: { fontSize: 12, color: COLORS.textMuted, lineHeight: 18 },
  infoRow: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  infoText: { fontSize: 14, color: COLORS.text, flex: 1 },
  serverRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    backgroundColor: COLORS.bg,
    borderRadius: 12,
    padding: 12,
  },
  serverLabel: { fontSize: 11, color: COLORS.textMuted, fontWeight: '600' },
  serverUrl: { fontSize: 14, fontWeight: '700', color: COLORS.text, marginTop: 2 },
  editBadge: {
    backgroundColor: COLORS.primarySoft,
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 10,
  },
  editBadgeText: { color: COLORS.primary, fontWeight: '700', fontSize: 12 },
  demoGrid: { gap: 10, marginTop: 4 },
  demoCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    padding: 12,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: COLORS.border,
    backgroundColor: COLORS.bg,
  },
  demoCardActive: {
    borderColor: COLORS.primary,
    backgroundColor: COLORS.primarySoft,
  },
  demoTitle: { fontSize: 14, fontWeight: '700', color: COLORS.text },
  demoSub: { fontSize: 12, color: COLORS.textMuted, marginTop: 1 },
  logoutBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    backgroundColor: COLORS.dangerSoft,
    paddingVertical: 14,
    borderRadius: 14,
  },
  logoutText: { color: COLORS.danger, fontWeight: '800', fontSize: 15 },
});
