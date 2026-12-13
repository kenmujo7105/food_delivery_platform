import React, { useCallback, useEffect, useState } from 'react';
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
import { MapAddressPickerModal } from '@/components/MapAddressPickerModal';
import { ServerUrlModal } from '@/components/ServerUrlModal';
import { COLORS, DEMO_ACCOUNTS, ROLE_LABELS } from '@/constants/foodTheme';
import { useAuth } from '@/context/AuthContext';
import { api } from '@/lib/api';
import { buildGoogleMapsPlaceUrl, openGoogleMapsUrl } from '@/lib/maps';
import type { MapAddressInput, SelfServiceRole, UserAddress, UserRole } from '@/types/api';

const SELF_ROLES: { value: SelfServiceRole; label: string; icon: string }[] = [
  { value: 'customer', label: 'Khách hàng', icon: '🛍️' },
  { value: 'restaurant_owner', label: 'Chủ quán', icon: '🍜' },
  { value: 'shipper', label: 'Shipper', icon: '🛵' },
];

function getRoleConflictText(ownedRoles: UserRole[], candidate: SelfServiceRole): string | null {
  if (ownedRoles.includes(candidate)) return null;
  if (candidate === 'restaurant_owner' && ownedRoles.includes('shipper')) {
    return 'Không kết hợp Chủ quán & Shipper';
  }
  if (candidate === 'shipper' && ownedRoles.includes('restaurant_owner')) {
    return 'Không kết hợp Chủ quán & Shipper';
  }
  if (ownedRoles.filter((r) => r !== 'admin').length >= 2) {
    return 'Đã đạt tối đa 2 vai trò';
  }
  return null;
}

export function getHomeRouteForRole(role: UserRole) {
  if (role === 'restaurant_owner') return '/(owner)' as const;
  if (role === 'shipper') return '/(shipper)' as const;
  return '/(customer)' as const;
}

export function SharedProfileScreen() {
  const { user, apiUrl, login, switchRole, addMyRole, logout, refreshUser } = useAuth();
  const router = useRouter();
  const [modalVisible, setModalVisible] = useState(false);
  const [switchingEmail, setSwitchingEmail] = useState<string | null>(null);
  const [roleActionTarget, setRoleActionTarget] = useState<UserRole | null>(null);

  const [addresses, setAddresses] = useState<UserAddress[]>(user?.addresses || []);
  const [loadingAddr, setLoadingAddr] = useState(false);
  const [addrBusyId, setAddrBusyId] = useState<string | null>(null);
  const [mapModalVisible, setMapModalVisible] = useState(false);
  const [editingAddress, setEditingAddress] = useState<UserAddress | null>(null);

  const loadAddresses = useCallback(async () => {
    if (!user) return;
    setLoadingAddr(true);
    try {
      const list = await api.listAddresses();
      setAddresses(list);
    } catch {
      if (user.addresses) setAddresses(user.addresses);
    } finally {
      setLoadingAddr(false);
    }
  }, [user?.id]);

  useEffect(() => {
    void loadAddresses();
  }, [loadAddresses]);

  const handleSaveAddress = async (picked: MapAddressInput) => {
    setMapModalVisible(false);
    setLoadingAddr(true);
    try {
      if (editingAddress) {
        await api.updateAddress(editingAddress.id, {
          ...picked,
          isDefault: editingAddress.isDefault,
        });
      } else {
        await api.addAddress({ ...picked, isDefault: addresses.length === 0 });
      }
      await Promise.all([loadAddresses(), refreshUser()]);
    } catch (err: any) {
      Alert.alert('Không thể lưu địa chỉ', err?.message || 'Vui lòng thử lại');
    } finally {
      setEditingAddress(null);
      setLoadingAddr(false);
    }
  };

  const handleSetDefault = async (addressId: string) => {
    setAddrBusyId(addressId);
    try {
      await api.setDefaultAddress(addressId);
      await Promise.all([loadAddresses(), refreshUser()]);
    } catch (err: any) {
      Alert.alert('Lỗi', err?.message || 'Không thể đặt địa chỉ mặc định');
    } finally {
      setAddrBusyId(null);
    }
  };

  const handleDeleteAddress = (addr: UserAddress) => {
    if (addresses.length <= 1) {
      Alert.alert('Không thể xoá', 'Mỗi tài khoản phải giữ ít nhất 1 địa chỉ. Hãy thêm địa chỉ mới trước khi xoá.');
      return;
    }
    Alert.alert('Xoá địa chỉ?', `Bạn có chắc muốn xoá "${addr.label} - ${addr.formattedAddress}"?`, [
      { text: 'Huỷ', style: 'cancel' },
      {
        text: 'Xoá',
        style: 'destructive',
        onPress: async () => {
          setAddrBusyId(addr.id);
          try {
            await api.deleteAddress(addr.id);
            await Promise.all([loadAddresses(), refreshUser()]);
          } catch (err: any) {
            Alert.alert('Không thể xoá', err?.message || 'Vui lòng thử lại');
          } finally {
            setAddrBusyId(null);
          }
        },
      },
    ]);
  };

  const handleSwitchDemo = async (email: string, preferredRole?: UserRole) => {
    setSwitchingEmail(email);
    try {
      const res = await login(email, '123456', { preferredRole, selectRolePrompt: false });
      if (!res.requiresRoleSelection) {
        router.replace(getHomeRouteForRole(res.user.role));
      }
    } catch (err: any) {
      Alert.alert('Không thể chuyển tài khoản', err?.message || 'Vui lòng thử lại');
    } finally {
      setSwitchingEmail(null);
    }
  };

  const handleSwitchOwnRole = async (targetRole: UserRole) => {
    setRoleActionTarget(targetRole);
    try {
      const nextUser = await switchRole(targetRole);
      router.replace(getHomeRouteForRole(nextUser.role));
    } catch (err: any) {
      Alert.alert('Không thể chuyển vai trò', err?.message || 'Vui lòng thử lại');
    } finally {
      setRoleActionTarget(null);
    }
  };

  const handleActivateOwnRole = async (targetRole: SelfServiceRole) => {
    setRoleActionTarget(targetRole);
    try {
      const nextUser = await addMyRole(targetRole, true);
      router.replace(getHomeRouteForRole(nextUser.role));
    } catch (err: any) {
      Alert.alert('Không thể kích hoạt vai trò', err?.message || 'Vui lòng thử lại');
    } finally {
      setRoleActionTarget(null);
    }
  };

  const handleLogout = async () => {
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
        <Text style={styles.sectionTitle}>Hồ sơ vai trò trên tài khoản gốc</Text>
        <Text style={styles.helperText}>
          Một email sở hữu tối đa 2 vai trò tương thích (Khách hàng + Chủ quán hoặc Khách hàng + Shipper). Chạm để
          chuyển đổi hoặc kích hoạt ngay.
        </Text>
        <View style={styles.demoGrid}>
          {SELF_ROLES.map((item) => {
            const profiles = user.roleProfiles || [];
            const ownedRoles = profiles.length > 0 ? profiles.map((p) => p.role) : [user.role];
            const profile = profiles.find((p) => p.role === item.value);
            const isCurrent = user.role === item.value;
            const isOwnedActive = profile ? profile.status === 'active' : isCurrent;
            const conflict = !profile && !isCurrent ? getRoleConflictText(ownedRoles, item.value) : null;
            const canAdd =
              !profile &&
              !isCurrent &&
              !conflict &&
              (user.availableRolesToAdd ? user.availableRolesToAdd.includes(item.value) : ownedRoles.length < 2);
            const busy = roleActionTarget === item.value;

            return (
              <Pressable
                key={item.value}
                style={[
                  styles.demoCard,
                  isCurrent && styles.demoCardActive,
                  !isOwnedActive && !canAdd && { opacity: 0.55 },
                ]}
                disabled={isCurrent || (!isOwnedActive && !canAdd) || Boolean(roleActionTarget)}
                onPress={() => {
                  if (isOwnedActive) void handleSwitchOwnRole(item.value);
                  else if (canAdd) void handleActivateOwnRole(item.value);
                }}
              >
                <Text style={{ fontSize: 22 }}>{item.icon}</Text>
                <View style={{ flex: 1 }}>
                  <Text style={styles.demoTitle}>{item.label}</Text>
                  <Text style={styles.demoSub} numberOfLines={1}>
                    {isCurrent
                      ? 'Đang hoạt động'
                      : isOwnedActive
                        ? 'Đã kích hoạt · Chạm để chuyển'
                        : conflict
                          ? conflict
                          : canAdd
                            ? 'Chưa bật · Chạm để kích hoạt ngay'
                            : 'Đang tạm khoá'}
                  </Text>
                </View>
                {busy ? (
                  <ActivityIndicator size="small" color={COLORS.primary} />
                ) : isCurrent ? (
                  <Ionicons name="checkmark-circle" size={20} color={COLORS.primary} />
                ) : isOwnedActive ? (
                  <Ionicons name="swap-horizontal" size={18} color={COLORS.primary} />
                ) : canAdd ? (
                  <Ionicons name="add-circle-outline" size={20} color={COLORS.success} />
                ) : (
                  <Ionicons name="lock-closed" size={18} color={COLORS.textLight} />
                )}
              </Pressable>
            );
          })}
        </View>
      </View>

      <View style={styles.section}>
        <Text style={styles.sectionTitle}>Thông tin liên hệ</Text>
        <View style={styles.infoRow}>
          <Ionicons name="call-outline" size={18} color={COLORS.textMuted} />
          <Text style={styles.infoText}>{user.phone || 'Chưa cập nhật số điện thoại'}</Text>
        </View>
      </View>

      {/* Sổ địa chỉ bản đồ */}
      <View style={styles.section}>
        <View style={styles.sectionHeaderRow}>
          <View style={{ flex: 1 }}>
            <Text style={styles.sectionTitle}>Sổ địa chỉ của tôi</Text>
            <Text style={styles.helperText}>Bắt buộc tối thiểu 1 địa chỉ · có thể thêm hoặc đổi bất cứ lúc nào.</Text>
          </View>
          <Pressable
            style={styles.addAddrBtn}
            onPress={() => {
              setEditingAddress(null);
              setMapModalVisible(true);
            }}
          >
            <Ionicons name="add" size={16} color="#fff" />
            <Text style={styles.addAddrBtnText}>Thêm</Text>
          </Pressable>
        </View>

        {loadingAddr && addresses.length === 0 ? (
          <ActivityIndicator color={COLORS.primary} />
        ) : addresses.length === 0 ? (
          <Text style={styles.helperText}>Chưa có địa chỉ nào.</Text>
        ) : (
          <View style={{ gap: 10 }}>
            {addresses.map((addr) => {
              const busy = addrBusyId === addr.id;
              const isOnly = addresses.length <= 1;
              return (
                <View
                  key={addr.id}
                  style={[styles.addrCard, addr.isDefault && styles.addrCardDefault]}
                >
                  <View style={styles.addrTopRow}>
                    <Text style={styles.addrLabel}>{addr.label}</Text>
                    {addr.isDefault && (
                      <View style={styles.defaultBadge}>
                        <Text style={styles.defaultBadgeText}>Mặc định</Text>
                      </View>
                    )}
                    <Pressable
                      style={{ marginLeft: 'auto' }}
                      onPress={() =>
                        void openGoogleMapsUrl(
                          buildGoogleMapsPlaceUrl({
                            lat: addr.latitude,
                            lng: addr.longitude,
                            address: addr.formattedAddress,
                          }),
                        )
                      }
                    >
                      <Text style={styles.mapLinkText}>Xem bản đồ</Text>
                    </Pressable>
                  </View>
                  <Text style={styles.addrFormatted}>{addr.formattedAddress}</Text>
                  {!!addr.detail && <Text style={styles.addrDetail}>Chi tiết: {addr.detail}</Text>}

                  <View style={styles.addrActions}>
                    {!addr.isDefault && (
                      <Pressable
                        style={styles.addrActionBtn}
                        disabled={busy}
                        onPress={() => handleSetDefault(addr.id)}
                      >
                        <Text style={styles.addrActionText}>Đặt mặc định</Text>
                      </Pressable>
                    )}
                    <Pressable
                      style={styles.addrActionBtn}
                      disabled={busy}
                      onPress={() => {
                        setEditingAddress(addr);
                        setMapModalVisible(true);
                      }}
                    >
                      <Text style={styles.addrActionText}>Đổi / Sửa</Text>
                    </Pressable>
                    <Pressable
                      style={[styles.addrActionBtn, isOnly && { opacity: 0.4 }]}
                      disabled={busy || isOnly}
                      onPress={() => handleDeleteAddress(addr)}
                    >
                      <Text style={[styles.addrActionText, { color: COLORS.danger }]}>Xoá</Text>
                    </Pressable>
                  </View>
                </View>
              );
            })}
          </View>
        )}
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
                onPress={() => !active && handleSwitchDemo(acc.email, acc.role)}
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

      <MapAddressPickerModal
        visible={mapModalVisible}
        initialValue={
          editingAddress
            ? {
                label: editingAddress.label,
                formattedAddress: editingAddress.formattedAddress,
                detail: editingAddress.detail || null,
                latitude: editingAddress.latitude,
                longitude: editingAddress.longitude,
                placeId: editingAddress.placeId || null,
              }
            : null
        }
        title={editingAddress ? 'Đổi địa chỉ trên bản đồ' : 'Thêm địa chỉ mới'}
        onClose={() => {
          setMapModalVisible(false);
          setEditingAddress(null);
        }}
        onConfirm={handleSaveAddress}
      />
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
  sectionHeaderRow: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  sectionTitle: { fontSize: 15, fontWeight: '800', color: COLORS.text },
  helperText: { fontSize: 12, color: COLORS.textMuted, lineHeight: 18 },
  infoRow: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  infoText: { fontSize: 14, color: COLORS.text, flex: 1 },
  addAddrBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: COLORS.primary,
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: 10,
  },
  addAddrBtnText: { color: '#fff', fontSize: 12, fontWeight: '800' },
  addrCard: {
    borderRadius: 14,
    borderWidth: 1,
    borderColor: COLORS.border,
    backgroundColor: COLORS.bg,
    padding: 12,
    gap: 6,
  },
  addrCardDefault: {
    borderColor: COLORS.primary,
    backgroundColor: COLORS.primarySoft,
  },
  addrTopRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  addrLabel: { fontSize: 13, fontWeight: '800', color: COLORS.text },
  defaultBadge: {
    backgroundColor: COLORS.primary,
    paddingHorizontal: 7,
    paddingVertical: 2,
    borderRadius: 999,
  },
  defaultBadgeText: { color: '#fff', fontSize: 10, fontWeight: '800' },
  mapLinkText: { fontSize: 12, fontWeight: '700', color: COLORS.primary },
  addrFormatted: { fontSize: 13, color: COLORS.text, lineHeight: 18 },
  addrDetail: { fontSize: 11, color: COLORS.textMuted },
  addrActions: { flexDirection: 'row', gap: 8, marginTop: 4, flexWrap: 'wrap' },
  addrActionBtn: {
    backgroundColor: COLORS.card,
    borderWidth: 1,
    borderColor: COLORS.border,
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 8,
  },
  addrActionText: { fontSize: 12, fontWeight: '700', color: COLORS.text },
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
