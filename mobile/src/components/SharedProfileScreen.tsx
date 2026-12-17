import React, { useCallback, useEffect, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { useRouter } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { MapAddressPickerModal } from '@/components/MapAddressPickerModal';
import { PasswordInput } from '@/components/PasswordInput';
import { ServerUrlModal } from '@/components/ServerUrlModal';
import { COLORS, DEMO_ACCOUNTS, ROLE_LABELS } from '@/constants/foodTheme';
import { useAuth } from '@/context/AuthContext';
import { api } from '@/lib/api';
import { buildGoogleMapsPlaceUrl, openGoogleMapsUrl } from '@/lib/maps';
import { validateRealVnPhone } from '@/lib/phone';
import type { MapAddressInput, RoleProfile, SelfServiceRole, UserAddress, UserRole } from '@/types/api';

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
  if (role === 'admin') return '/(admin)' as const;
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

  // Edit personal profile (draft overrides cleared after save or user switch)
  const [profileDraft, setProfileDraft] = useState<{
    userId: string;
    fullName: string;
    phone: string;
  } | null>(null);
  const fullName =
    profileDraft && profileDraft.userId === user?.id ? profileDraft.fullName : user?.fullName || '';
  const phone =
    profileDraft && profileDraft.userId === user?.id ? profileDraft.phone : user?.phone || '';
  const setFullName = (value: string) => {
    if (!user) return;
    setProfileDraft((prev) => ({
      userId: user.id,
      fullName: value,
      phone: prev && prev.userId === user.id ? prev.phone : user.phone || '',
    }));
  };
  const setPhone = (value: string) => {
    if (!user) return;
    setProfileDraft((prev) => ({
      userId: user.id,
      fullName: prev && prev.userId === user.id ? prev.fullName : user.fullName || '',
      phone: value,
    }));
  };
  const [savingProfile, setSavingProfile] = useState(false);

  // Change / create password
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [savingPassword, setSavingPassword] = useState(false);

  // Edit role profile modal
  const [editingRoleProfile, setEditingRoleProfile] = useState<RoleProfile | null>(null);
  const [roleDisplayName, setRoleDisplayName] = useState('');
  const [roleMetaField, setRoleMetaField] = useState('');
  const [savingRoleProfile, setSavingRoleProfile] = useState(false);

  // Address book
  const [addresses, setAddresses] = useState<UserAddress[]>(user?.addresses || []);
  const [loadingAddr, setLoadingAddr] = useState(false);
  const [addrBusyId, setAddrBusyId] = useState<string | null>(null);
  const [mapModalVisible, setMapModalVisible] = useState(false);
  const [editingAddress, setEditingAddress] = useState<UserAddress | null>(null);

  const userId = user?.id ?? null;

  const loadAddresses = useCallback(async () => {
    if (!userId) return;
    setLoadingAddr(true);
    try {
      const list = await api.listAddresses();
      setAddresses(list);
    } catch {
      // keep existing addresses on transient network error
    } finally {
      setLoadingAddr(false);
    }
  }, [userId]);

  useEffect(() => {
    if (!userId) return;
    let cancelled = false;
    api
      .listAddresses()
      .then((list) => {
        if (!cancelled) setAddresses(list);
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [userId]);

  const phoneCheck = phone.trim() ? validateRealVnPhone(phone) : null;

  const handleSaveProfile = async () => {
    if (fullName.trim().length < 2) {
      Alert.alert('Thiếu họ tên', 'Họ và tên tối thiểu 2 ký tự.');
      return;
    }
    if (phone.trim()) {
      const check = validateRealVnPhone(phone);
      if (!check.valid) {
        Alert.alert('Số điện thoại chưa hợp lệ', check.message);
        return;
      }
    }
    setSavingProfile(true);
    try {
      const check = phone.trim() ? validateRealVnPhone(phone) : null;
      await api.updateProfile({
        fullName: fullName.trim(),
        phone: check?.valid ? check.normalized : undefined,
      });
      await refreshUser();
      setProfileDraft(null);
      Alert.alert('Thành công', 'Đã cập nhật thông tin cá nhân.');
    } catch (err: any) {
      Alert.alert('Không thể cập nhật', err?.message || 'Vui lòng thử lại');
    } finally {
      setSavingProfile(false);
    }
  };

  const handleChangePassword = async () => {
    const requiresCurrent = user?.hasPassword !== false;
    if (requiresCurrent && !currentPassword) {
      Alert.alert('Thiếu mật khẩu hiện tại', 'Vui lòng nhập mật khẩu hiện tại.');
      return;
    }
    if (newPassword.length < 6) {
      Alert.alert('Mật khẩu quá ngắn', 'Mật khẩu mới tối thiểu 6 ký tự.');
      return;
    }
    if (newPassword !== confirmPassword) {
      Alert.alert('Không khớp', 'Mật khẩu xác nhận không khớp.');
      return;
    }
    setSavingPassword(true);
    try {
      await api.changePassword({
        ...(requiresCurrent ? { currentPassword } : {}),
        newPassword,
      });
      setCurrentPassword('');
      setNewPassword('');
      setConfirmPassword('');
      await refreshUser();
      Alert.alert('Thành công', requiresCurrent ? 'Đã đổi mật khẩu thành công.' : 'Đã tạo mật khẩu thành công.');
    } catch (err: any) {
      Alert.alert('Không thể đổi mật khẩu', err?.message || 'Vui lòng thử lại');
    } finally {
      setSavingPassword(false);
    }
  };

  const openEditRoleProfile = (profile: RoleProfile) => {
    setEditingRoleProfile(profile);
    setRoleDisplayName(profile.displayName || user?.fullName || '');
    if (profile.role === 'restaurant_owner') {
      setRoleMetaField(String(profile.metadata?.businessName || ''));
    } else if (profile.role === 'shipper') {
      setRoleMetaField(String(profile.metadata?.licensePlate || ''));
    } else {
      setRoleMetaField('');
    }
  };

  const handleSaveRoleProfile = async () => {
    if (!editingRoleProfile) return;
    if (roleDisplayName.trim().length < 2) {
      Alert.alert('Thiếu tên hiển thị', 'Tên hiển thị tối thiểu 2 ký tự.');
      return;
    }
    setSavingRoleProfile(true);
    try {
      const metadata: Record<string, unknown> = {};
      if (editingRoleProfile.role === 'restaurant_owner') {
        metadata.businessName = roleMetaField.trim();
      } else if (editingRoleProfile.role === 'shipper') {
        metadata.licensePlate = roleMetaField.trim();
      }
      await api.updateMyRoleProfile(editingRoleProfile.role, {
        displayName: roleDisplayName.trim(),
        ...(Object.keys(metadata).length ? { metadata } : {}),
      });
      await refreshUser();
      setEditingRoleProfile(null);
      Alert.alert('Thành công', 'Đã cập nhật hồ sơ vai trò.');
    } catch (err: any) {
      Alert.alert('Không thể lưu', err?.message || 'Vui lòng thử lại');
    } finally {
      setSavingRoleProfile(false);
    }
  };

  const handleSetDefaultRole = async (role: UserRole) => {
    setRoleActionTarget(role);
    try {
      await api.setDefaultRole(role);
      await refreshUser();
      Alert.alert('Thành công', `Đã đặt ${ROLE_LABELS[role]} làm vai trò mặc định.`);
    } catch (err: any) {
      Alert.alert('Không thể đặt mặc định', err?.message || 'Vui lòng thử lại');
    } finally {
      setRoleActionTarget(null);
    }
  };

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

  const activeDisplayName = user.activeProfile?.displayName || user.fullName;
  const requiresCurrentPassword = user.hasPassword !== false;

  return (
    <ScrollView style={styles.container} contentContainerStyle={styles.content}>
      <View style={styles.headerCard}>
        <View style={styles.avatar}>
          <Text style={styles.avatarText}>
            {(activeDisplayName || user.email).slice(0, 1).toUpperCase()}
          </Text>
        </View>
        <View style={{ flex: 1 }}>
          <Text style={styles.name}>{activeDisplayName}</Text>
          {activeDisplayName !== user.fullName && (
            <Text style={styles.baseName}>Tài khoản gốc: {user.fullName}</Text>
          )}
          <Text style={styles.email}>{user.email}</Text>
          <View style={styles.badgeRow}>
            <View style={styles.rolePill}>
              <Text style={styles.roleText}>{ROLE_LABELS[user.role] || user.role}</Text>
            </View>
            {user.authProvider === 'google' && (
              <View style={styles.googlePill}>
                <Text style={styles.googlePillText}>Google</Text>
              </View>
            )}
          </View>
        </View>
      </View>

      {/* Role Profiles */}
      {user.role !== 'admin' && (
        <View style={styles.section}>
          <Text style={styles.sectionTitle}>Hồ sơ vai trò trên tài khoản gốc</Text>
          <Text style={styles.helperText}>
            Một email sở hữu tối đa 2 vai trò tương thích (Khách hàng + Chủ quán hoặc Khách hàng + Shipper).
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
                <View
                  key={item.value}
                  style={[
                    styles.roleProfileCard,
                    isCurrent && styles.demoCardActive,
                    !isOwnedActive && !canAdd && { opacity: 0.55 },
                  ]}
                >
                  <View style={styles.roleCardTop}>
                    <Text style={{ fontSize: 22 }}>{item.icon}</Text>
                    <View style={{ flex: 1 }}>
                      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
                        <Text style={styles.demoTitle}>{item.label}</Text>
                        {profile?.isDefault && (
                          <Text style={styles.defaultRoleTag}>★ Mặc định</Text>
                        )}
                      </View>
                      <Text style={styles.demoSub} numberOfLines={2}>
                        {profile
                          ? `${profile.displayName}${
                              item.value === 'restaurant_owner' && profile.metadata?.businessName
                                ? ` · ${String(profile.metadata.businessName)}`
                                : item.value === 'shipper' && profile.metadata?.licensePlate
                                  ? ` · ${String(profile.metadata.licensePlate)}`
                                  : ''
                            }`
                          : conflict
                            ? conflict
                            : canAdd
                              ? 'Chưa bật · Có thể kích hoạt ngay'
                              : 'Đang tạm khoá'}
                      </Text>
                    </View>
                    {busy ? (
                      <ActivityIndicator size="small" color={COLORS.primary} />
                    ) : isCurrent ? (
                      <Ionicons name="checkmark-circle" size={20} color={COLORS.primary} />
                    ) : null}
                  </View>

                  <View style={styles.addrActions}>
                    {isOwnedActive && !isCurrent && (
                      <Pressable
                        style={[styles.addrActionBtn, { backgroundColor: COLORS.primary, borderColor: COLORS.primary }]}
                        disabled={Boolean(roleActionTarget)}
                        onPress={() => void handleSwitchOwnRole(item.value)}
                      >
                        <Text style={[styles.addrActionText, { color: '#fff' }]}>Chuyển sang</Text>
                      </Pressable>
                    )}
                    {profile && isOwnedActive && !profile.isDefault && (
                      <Pressable
                        style={styles.addrActionBtn}
                        disabled={Boolean(roleActionTarget)}
                        onPress={() => void handleSetDefaultRole(item.value)}
                      >
                        <Text style={styles.addrActionText}>Đặt mặc định</Text>
                      </Pressable>
                    )}
                    {profile && (
                      <Pressable
                        style={styles.addrActionBtn}
                        disabled={Boolean(roleActionTarget)}
                        onPress={() => openEditRoleProfile(profile)}
                      >
                        <Text style={styles.addrActionText}>Sửa hồ sơ</Text>
                      </Pressable>
                    )}
                    {canAdd && (
                      <Pressable
                        style={[styles.addrActionBtn, { borderColor: COLORS.success, backgroundColor: COLORS.successSoft }]}
                        disabled={Boolean(roleActionTarget)}
                        onPress={() => void handleActivateOwnRole(item.value)}
                      >
                        <Text style={[styles.addrActionText, { color: COLORS.success }]}>+ Kích hoạt ngay</Text>
                      </Pressable>
                    )}
                  </View>
                </View>
              );
            })}
          </View>
        </View>
      )}

      {/* Edit Personal Profile */}
      <View style={styles.section}>
        <Text style={styles.sectionTitle}>Thông tin cá nhân</Text>
        <Text style={styles.fieldLabel}>Họ và tên *</Text>
        <TextInput
          style={styles.input}
          value={fullName}
          onChangeText={setFullName}
          placeholder="Nguyễn Văn A"
          placeholderTextColor={COLORS.textLight}
        />
        <Text style={styles.fieldLabel}>Số điện thoại</Text>
        <TextInput
          style={styles.input}
          value={phone}
          onChangeText={setPhone}
          keyboardType="phone-pad"
          placeholder="0912345678"
          placeholderTextColor={COLORS.textLight}
        />
        {phoneCheck && (
          <Text
            style={{
              fontSize: 12,
              fontWeight: '700',
              color: phoneCheck.valid ? COLORS.success : COLORS.danger,
            }}
          >
            {phoneCheck.valid ? `✓ Hợp lệ · ${phoneCheck.carrier}` : phoneCheck.message}
          </Text>
        )}
        <Pressable
          style={[styles.saveBtn, savingProfile && { opacity: 0.7 }]}
          disabled={savingProfile}
          onPress={handleSaveProfile}
        >
          {savingProfile ? (
            <ActivityIndicator color="#fff" size="small" />
          ) : (
            <Text style={styles.saveBtnText}>Lưu thông tin cá nhân</Text>
          )}
        </Pressable>
      </View>

      {/* Saved Addresses */}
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

      {/* Change / Create Password */}
      <View style={styles.section}>
        <View style={styles.sectionHeaderRow}>
          <Text style={[styles.sectionTitle, { flex: 1 }]}>
            {requiresCurrentPassword ? 'Đổi mật khẩu' : 'Tạo mật khẩu đăng nhập'}
          </Text>
          <Pressable
            onPress={() =>
              router.push({ pathname: '/(auth)/forgot-password', params: { email: user.email } })
            }
          >
            <Text style={styles.mapLinkText}>Đặt lại qua OTP</Text>
          </Pressable>
        </View>

        {requiresCurrentPassword && (
          <>
            <Text style={styles.fieldLabel}>Mật khẩu hiện tại</Text>
            <PasswordInput
              value={currentPassword}
              onChangeText={setCurrentPassword}
              placeholder="Nhập mật khẩu hiện tại"
            />
          </>
        )}
        <Text style={styles.fieldLabel}>Mật khẩu mới</Text>
        <PasswordInput
          value={newPassword}
          onChangeText={setNewPassword}
          placeholder="Tối thiểu 6 ký tự"
        />
        <Text style={styles.fieldLabel}>Xác nhận mật khẩu mới</Text>
        <PasswordInput
          value={confirmPassword}
          onChangeText={setConfirmPassword}
          placeholder="Nhập lại mật khẩu mới"
        />
        {Boolean(confirmPassword && confirmPassword !== newPassword) && (
          <Text style={{ fontSize: 12, fontWeight: '700', color: COLORS.danger }}>
            Mật khẩu xác nhận không khớp
          </Text>
        )}
        <Pressable
          style={[styles.secondaryBtn, savingPassword && { opacity: 0.7 }]}
          disabled={savingPassword}
          onPress={handleChangePassword}
        >
          {savingPassword ? (
            <ActivityIndicator color="#fff" size="small" />
          ) : (
            <Text style={styles.saveBtnText}>
              {requiresCurrentPassword ? 'Cập nhật mật khẩu' : 'Tạo mật khẩu'}
            </Text>
          )}
        </Pressable>
      </View>

      {/* API Gateway URL */}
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

      {/* Quick Demo Switch */}
      <View style={styles.section}>
        <Text style={styles.sectionTitle}>Chuyển nhanh vai trò Demo</Text>
        <Text style={styles.helperText}>
          Dùng để trải nghiệm trọn vẹn luồng Khách đặt → Chủ quán → Shipper → Admin ngay trên cùng thiết bị (MK: 123456).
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

      {/* Edit Role Profile Modal */}
      <Modal
        visible={Boolean(editingRoleProfile)}
        transparent
        animationType="fade"
        onRequestClose={() => setEditingRoleProfile(null)}
      >
        <View style={styles.backdrop}>
          <View style={styles.modalCard}>
            <Text style={styles.modalTitle}>
              {editingRoleProfile
                ? `Sửa hồ sơ ${ROLE_LABELS[editingRoleProfile.role]}`
                : 'Sửa hồ sơ vai trò'}
            </Text>
            <Text style={styles.helperText}>
              Chỉ áp dụng cho hồ sơ vai trò này, không ảnh hưởng vai trò khác.
            </Text>
            <Text style={styles.fieldLabel}>Tên hiển thị *</Text>
            <TextInput
              style={styles.input}
              value={roleDisplayName}
              onChangeText={setRoleDisplayName}
              placeholder="VD: Bếp Nhà Khôi / Tài xế Bảo"
              placeholderTextColor={COLORS.textLight}
            />
            {editingRoleProfile?.role === 'restaurant_owner' && (
              <>
                <Text style={styles.fieldLabel}>Tên thương hiệu / Cửa hàng</Text>
                <TextInput
                  style={styles.input}
                  value={roleMetaField}
                  onChangeText={setRoleMetaField}
                  placeholder="VD: Bếp Phở Gia Truyền"
                  placeholderTextColor={COLORS.textLight}
                />
              </>
            )}
            {editingRoleProfile?.role === 'shipper' && (
              <>
                <Text style={styles.fieldLabel}>Biển số xe giao hàng</Text>
                <TextInput
                  style={styles.input}
                  value={roleMetaField}
                  onChangeText={setRoleMetaField}
                  placeholder="VD: 59X1-678.90"
                  placeholderTextColor={COLORS.textLight}
                />
              </>
            )}
            <View style={styles.modalActions}>
              <Pressable
                style={[styles.modalBtn, { backgroundColor: COLORS.bg }]}
                onPress={() => setEditingRoleProfile(null)}
              >
                <Text style={{ color: COLORS.textMuted, fontWeight: '700' }}>Huỷ</Text>
              </Pressable>
              <Pressable
                style={[styles.modalBtn, { backgroundColor: COLORS.primary }]}
                disabled={savingRoleProfile}
                onPress={handleSaveRoleProfile}
              >
                {savingRoleProfile ? (
                  <ActivityIndicator color="#fff" size="small" />
                ) : (
                  <Text style={{ color: '#fff', fontWeight: '800' }}>Lưu hồ sơ</Text>
                )}
              </Pressable>
            </View>
          </View>
        </View>
      </Modal>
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
  baseName: { fontSize: 11, color: COLORS.textMuted, marginTop: 1 },
  email: { fontSize: 13, color: COLORS.textMuted, marginTop: 2 },
  badgeRow: { flexDirection: 'row', alignItems: 'center', gap: 6, marginTop: 8, flexWrap: 'wrap' },
  rolePill: {
    backgroundColor: COLORS.primarySoft,
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 999,
  },
  roleText: { fontSize: 12, fontWeight: '700', color: COLORS.primary },
  googlePill: {
    backgroundColor: COLORS.infoSoft,
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 999,
  },
  googlePillText: { fontSize: 11, fontWeight: '700', color: COLORS.info },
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
  fieldLabel: { fontSize: 12, fontWeight: '700', color: COLORS.textMuted },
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
  saveBtn: {
    backgroundColor: COLORS.primary,
    borderRadius: 12,
    paddingVertical: 12,
    alignItems: 'center',
    marginTop: 4,
  },
  secondaryBtn: {
    backgroundColor: COLORS.secondary,
    borderRadius: 12,
    paddingVertical: 12,
    alignItems: 'center',
    marginTop: 4,
  },
  saveBtnText: { color: '#fff', fontSize: 14, fontWeight: '800' },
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
    paddingVertical: 6,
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
  roleProfileCard: {
    padding: 12,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: COLORS.border,
    backgroundColor: COLORS.bg,
    gap: 8,
  },
  roleCardTop: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  defaultRoleTag: { fontSize: 11, fontWeight: '800', color: COLORS.primary },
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
  backdrop: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.45)',
    justifyContent: 'center',
    padding: 20,
  },
  modalCard: { backgroundColor: COLORS.card, borderRadius: 20, padding: 20, gap: 10 },
  modalTitle: { fontSize: 17, fontWeight: '900', color: COLORS.text },
  modalActions: { flexDirection: 'row', justifyContent: 'flex-end', gap: 10, marginTop: 6 },
  modalBtn: { paddingHorizontal: 18, paddingVertical: 11, borderRadius: 12, minWidth: 90, alignItems: 'center' },
});
