import React, { useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { Link, useLocalSearchParams, useRouter } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { SafeAreaView } from 'react-native-safe-area-context';
import { COLORS, DEMO_ACCOUNTS, ROLE_LABELS } from '@/constants/foodTheme';
import { useAuth } from '@/context/AuthContext';
import { GoogleAuthButton } from '@/components/GoogleAuthButton';
import { PasswordInput } from '@/components/PasswordInput';
import { ServerUrlModal } from '@/components/ServerUrlModal';
import { getHomeRouteForRole } from '@/components/SharedProfileScreen';
import type { RoleSelectionChallenge, SelfServiceRole, UserRole } from '@/types/api';

const LOGIN_ROLES: { value: SelfServiceRole; label: string; desc: string; icon: string }[] = [
  { value: 'customer', label: 'Khách hàng', desc: 'Đặt món & ví điện tử', icon: '🛍️' },
  { value: 'restaurant_owner', label: 'Chủ quán', desc: 'Quản lý quán & đơn bếp', icon: '🍜' },
  { value: 'shipper', label: 'Shipper', desc: 'Nhận & giao đơn hàng', icon: '🛵' },
];

function getConflictReason(ownedRoles: UserRole[], candidate: SelfServiceRole): string | null {
  if (ownedRoles.includes(candidate)) return null;
  if (candidate === 'restaurant_owner' && ownedRoles.includes('shipper')) {
    return 'Không thể kết hợp Chủ quán & Shipper trên cùng 1 tài khoản';
  }
  if (candidate === 'shipper' && ownedRoles.includes('restaurant_owner')) {
    return 'Không thể kết hợp Chủ quán & Shipper trên cùng 1 tài khoản';
  }
  if (ownedRoles.filter((r) => r !== 'admin').length >= 2) {
    return 'Đã đạt tối đa 2 vai trò / email';
  }
  return null;
}

export default function LoginScreen() {
  const { login, selectRole, googleAuth, apiUrl } = useAuth();
  const router = useRouter();
  const params = useLocalSearchParams<{ email?: string }>();
  const initialEmail = typeof params.email === 'string' && params.email ? params.email : 'customer@food.local';

  const [email, setEmail] = useState(initialEmail);
  const [password, setPassword] = useState(initialEmail === 'customer@food.local' ? '123456' : '');
  const [preferredRole, setPreferredRole] = useState<SelfServiceRole | null>(null);
  const [roleChallenge, setRoleChallenge] = useState<RoleSelectionChallenge | null>(null);
  const [selectingRole, setSelectingRole] = useState<UserRole | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [googleBusy, setGoogleBusy] = useState(false);
  const [serverModal, setServerModal] = useState(false);

  const performLogin = async (
    targetEmail: string,
    targetPassword: string,
    opts?: { preferredRole?: UserRole | null; prompt?: boolean },
  ) => {
    if (!targetEmail.trim() || !targetPassword) {
      Alert.alert('Thiếu thông tin', 'Vui lòng nhập email và mật khẩu');
      return;
    }
    setSubmitting(true);
    try {
      const res = await login(targetEmail, targetPassword, {
        ...(opts?.preferredRole ? { preferredRole: opts.preferredRole } : {}),
        selectRolePrompt: opts?.prompt ?? true,
      });
      if (res.requiresRoleSelection) {
        setRoleChallenge(res);
        return;
      }
      router.replace(getHomeRouteForRole(res.user.role));
    } catch (err: any) {
      Alert.alert('Đăng nhập thất bại', err?.message || 'Kiểm tra lại thông tin hoặc API Server');
    } finally {
      setSubmitting(false);
    }
  };

  const handleChooseChallengeRole = async (targetRole: UserRole, activateIfMissing = false) => {
    if (!roleChallenge) return;
    setSelectingRole(targetRole);
    try {
      const user = await selectRole({
        roleSelectionToken: roleChallenge.roleSelectionToken,
        role: targetRole,
        activateIfMissing,
      });
      setRoleChallenge(null);
      router.replace(getHomeRouteForRole(user.role));
    } catch (err: any) {
      Alert.alert('Không thể chọn vai trò', err?.message || 'Vui lòng thử lại');
    } finally {
      setSelectingRole(null);
    }
  };

  const handleGoogleCredential = async (credential: string) => {
    setGoogleBusy(true);
    try {
      const res = await googleAuth(credential, {
        intent: 'login',
        ...(preferredRole ? { preferredRole } : {}),
        selectRolePrompt: true,
      });
      if (res.needsRegistration && res.registrationToken && res.googleProfile) {
        router.push({
          pathname: '/(auth)/register',
          params: {
            googleToken: res.registrationToken,
            googleEmail: res.googleProfile.email,
            googleName: res.googleProfile.fullName,
          },
        });
        return;
      }
      if (res.requiresRoleSelection && res.roleSelectionToken && res.accountSummary) {
        setRoleChallenge({
          requiresRoleSelection: true,
          roleSelectionToken: res.roleSelectionToken,
          accountSummary: res.accountSummary,
          roles: res.roles || [],
          roleProfiles: res.roleProfiles || [],
          availableRolesToAdd: res.availableRolesToAdd || [],
          requestedRole: res.requestedRole,
          requestedRoleStatus: res.requestedRoleStatus,
          conflictReason: res.conflictReason,
        });
        return;
      }
      if (res.user) {
        router.replace(getHomeRouteForRole(res.user.role));
      }
    } catch (err: any) {
      Alert.alert('Đăng nhập Google thất bại', err?.message || 'Vui lòng thử lại');
    } finally {
      setGoogleBusy(false);
    }
  };

  return (
    <SafeAreaView style={styles.safe}>
      <KeyboardAvoidingView
        style={{ flex: 1 }}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      >
        <ScrollView contentContainerStyle={styles.container} keyboardShouldPersistTaps="handled">
          <View style={styles.hero}>
            <View style={styles.logoCircle}>
              <Text style={styles.logoEmoji}>🍜</Text>
            </View>
            <Text style={styles.title}>Food Delivery</Text>
            <Text style={styles.subtitle}>1 Tài khoản gốc · Tối đa 2 vai trò tương thích</Text>
          </View>

          <Pressable style={styles.serverBanner} onPress={() => setServerModal(true)}>
            <Ionicons name="server-outline" size={16} color={COLORS.primary} />
            <Text style={styles.serverText} numberOfLines={1}>
              Server: {apiUrl}
            </Text>
            <Text style={styles.serverChange}>Cấu hình</Text>
          </Pressable>

          <View style={styles.card}>
            <View style={styles.roleHeaderRow}>
              <Text style={styles.label}>Vai trò muốn vào (tuỳ chọn)</Text>
              {preferredRole && (
                <Pressable onPress={() => setPreferredRole(null)}>
                  <Text style={styles.clearRoleText}>Để tự động</Text>
                </Pressable>
              )}
            </View>
            <View style={styles.roleRow}>
              {LOGIN_ROLES.map((item) => {
                const active = preferredRole === item.value;
                return (
                  <Pressable
                    key={item.value}
                    style={[styles.roleChip, active && styles.roleChipActive]}
                    onPress={() => setPreferredRole(active ? null : item.value)}
                  >
                    <Text style={{ fontSize: 18 }}>{item.icon}</Text>
                    <Text style={[styles.roleChipLabel, active && styles.roleChipLabelActive]}>
                      {item.label}
                    </Text>
                  </Pressable>
                );
              })}
            </View>

            <Text style={styles.label}>Email</Text>
            <TextInput
              style={styles.input}
              value={email}
              onChangeText={setEmail}
              keyboardType="email-address"
              autoCapitalize="none"
              autoCorrect={false}
              placeholder="owner-customer@food.local"
              placeholderTextColor={COLORS.textLight}
            />

            <View style={styles.roleHeaderRow}>
              <Text style={styles.label}>Mật khẩu</Text>
              <Pressable
                onPress={() =>
                  router.push({ pathname: '/(auth)/forgot-password', params: { email: email.trim() } })
                }
              >
                <Text style={styles.clearRoleText}>Quên mật khẩu?</Text>
              </Pressable>
            </View>
            <PasswordInput
              value={password}
              onChangeText={setPassword}
              placeholder="••••••"
            />

            <Pressable
              style={[styles.primaryBtn, (submitting || googleBusy) && { opacity: 0.7 }]}
              onPress={() => performLogin(email, password, { preferredRole, prompt: true })}
              disabled={submitting || googleBusy}
            >
              {submitting ? (
                <ActivityIndicator color="#fff" />
              ) : (
                <Text style={styles.primaryBtnText}>
                  {preferredRole ? `Đăng nhập · ${ROLE_LABELS[preferredRole]}` : 'Đăng nhập'}
                </Text>
              )}
            </Pressable>

            <View style={styles.dividerRow}>
              <View style={styles.dividerLine} />
              <Text style={styles.dividerText}>HOẶC</Text>
              <View style={styles.dividerLine} />
            </View>

            <GoogleAuthButton
              mode="login"
              disabled={submitting || googleBusy}
              loading={googleBusy}
              onCredential={handleGoogleCredential}
            />

            <View style={styles.registerRow}>
              <Text style={styles.registerHint}>Chưa có tài khoản? </Text>
              <Link href="/(auth)/register" asChild>
                <Pressable>
                  <Text style={styles.registerLink}>Đăng ký ngay</Text>
                </Pressable>
              </Link>
            </View>
          </View>

          <View style={styles.demoSection}>
            <Text style={styles.demoHeader}>Đăng nhập nhanh (Demo · MK: 123456)</Text>
            <View style={styles.demoGrid}>
              {DEMO_ACCOUNTS.map((acc) => (
                <Pressable
                  key={acc.email}
                  style={[styles.demoChip, acc.multi && styles.demoChipMulti]}
                  disabled={submitting}
                  onPress={() => {
                    setEmail(acc.email);
                    setPassword('123456');
                    void performLogin(acc.email, '123456', {
                      preferredRole: acc.multi ? null : acc.role,
                      prompt: Boolean(acc.multi),
                    });
                  }}
                >
                  <Text style={{ fontSize: 20 }}>{acc.icon}</Text>
                  <View style={{ flex: 1 }}>
                    <Text style={styles.demoName}>{acc.label}</Text>
                    <Text style={styles.demoSub} numberOfLines={1}>
                      {acc.sub}
                    </Text>
                  </View>
                </Pressable>
              ))}
            </View>
          </View>
        </ScrollView>
      </KeyboardAvoidingView>

      {/* Modal chọn vai trò hiển thị đủ 3 vai trò */}
      <Modal
        visible={Boolean(roleChallenge)}
        transparent
        animationType="slide"
        onRequestClose={() => setRoleChallenge(null)}
      >
        <View style={styles.modalBackdrop}>
          <View style={styles.modalCard}>
            <View style={styles.modalHeader}>
              <View style={{ flex: 1 }}>
                <Text style={styles.modalTitle}>Chọn vai trò làm việc</Text>
                <Text style={styles.modalSub}>{roleChallenge?.accountSummary.email}</Text>
              </View>
              <Pressable onPress={() => setRoleChallenge(null)} style={styles.closeBtn}>
                <Ionicons name="close" size={22} color={COLORS.textMuted} />
              </Pressable>
            </View>

            {!!roleChallenge?.conflictReason && (
              <View style={styles.conflictBox}>
                <Text style={styles.conflictText}>{roleChallenge.conflictReason}</Text>
              </View>
            )}

            <View style={{ gap: 10 }}>
              {LOGIN_ROLES.map((item) => {
                const profiles = roleChallenge?.roleProfiles || [];
                const ownedProfile = profiles.find((p) => p.role === item.value);
                const isActive = ownedProfile?.status === 'active';
                const ownedRoles = profiles.map((p) => p.role);
                const conflict = !ownedProfile ? getConflictReason(ownedRoles, item.value) : null;
                const canActivate =
                  !ownedProfile &&
                  !conflict &&
                  (roleChallenge?.availableRolesToAdd || []).includes(item.value);
                const busy = selectingRole === item.value;

                return (
                  <Pressable
                    key={item.value}
                    disabled={(!isActive && !canActivate) || Boolean(selectingRole)}
                    onPress={() => handleChooseChallengeRole(item.value, canActivate)}
                    style={[
                      styles.choiceCard,
                      isActive && styles.choiceCardActive,
                      !isActive && !canActivate && styles.choiceCardDisabled,
                    ]}
                  >
                    <Text style={{ fontSize: 24 }}>{item.icon}</Text>
                    <View style={{ flex: 1 }}>
                      <Text style={styles.choiceTitle}>{item.label}</Text>
                      <Text style={styles.choiceSub}>
                        {conflict
                          ? conflict
                          : isActive
                            ? `Đã kích hoạt · ${ownedProfile?.displayName}`
                            : canActivate
                              ? 'Chưa kích hoạt · Chạm để bật thêm (tối đa 2)'
                              : 'Đang tạm khoá'}
                      </Text>
                    </View>
                    {busy ? (
                      <ActivityIndicator size="small" color={COLORS.primary} />
                    ) : isActive ? (
                      <View style={styles.enterBadge}>
                        <Text style={styles.enterBadgeText}>Vào</Text>
                      </View>
                    ) : canActivate ? (
                      <View style={styles.addBadge}>
                        <Text style={styles.addBadgeText}>+ Bật</Text>
                      </View>
                    ) : (
                      <Ionicons name="lock-closed" size={18} color={COLORS.textLight} />
                    )}
                  </Pressable>
                );
              })}
              {roleChallenge?.roleProfiles?.some((p) => p.role === 'admin' && p.status === 'active') && (
                <Pressable
                  disabled={Boolean(selectingRole)}
                  onPress={() => handleChooseChallengeRole('admin', false)}
                  style={[styles.choiceCard, styles.choiceCardActive]}
                >
                  <Text style={{ fontSize: 24 }}>🛡️</Text>
                  <View style={{ flex: 1 }}>
                    <Text style={styles.choiceTitle}>Quản trị viên</Text>
                    <Text style={styles.choiceSub}>Admin Portal & giám sát hệ thống</Text>
                  </View>
                  {selectingRole === 'admin' ? (
                    <ActivityIndicator size="small" color={COLORS.primary} />
                  ) : (
                    <View style={styles.enterBadge}>
                      <Text style={styles.enterBadgeText}>Vào</Text>
                    </View>
                  )}
                </Pressable>
              )}
            </View>
          </View>
        </View>
      </Modal>

      <ServerUrlModal visible={serverModal} onClose={() => setServerModal(false)} />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: COLORS.bg },
  container: { padding: 20, gap: 16, paddingBottom: 36 },
  hero: { alignItems: 'center', marginTop: 12, marginBottom: 4 },
  logoCircle: {
    width: 76,
    height: 76,
    borderRadius: 38,
    backgroundColor: COLORS.primarySoft,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 10,
  },
  logoEmoji: { fontSize: 38 },
  title: { fontSize: 26, fontWeight: '900', color: COLORS.text },
  subtitle: { fontSize: 13, color: COLORS.textMuted, marginTop: 4 },
  serverBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: COLORS.card,
    borderRadius: 12,
    paddingHorizontal: 14,
    paddingVertical: 10,
    borderWidth: 1,
    borderColor: COLORS.border,
  },
  serverText: { flex: 1, fontSize: 12, color: COLORS.text, fontWeight: '600' },
  serverChange: { fontSize: 12, color: COLORS.primary, fontWeight: '800' },
  card: {
    backgroundColor: COLORS.card,
    borderRadius: 20,
    padding: 18,
    gap: 10,
    borderWidth: 1,
    borderColor: COLORS.border,
  },
  roleHeaderRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  clearRoleText: { fontSize: 12, fontWeight: '700', color: COLORS.primary },
  roleRow: { flexDirection: 'row', gap: 8 },
  roleChip: {
    flex: 1,
    alignItems: 'center',
    gap: 4,
    paddingVertical: 10,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: COLORS.border,
    backgroundColor: COLORS.bg,
  },
  roleChipActive: { borderColor: COLORS.primary, backgroundColor: COLORS.primarySoft },
  roleChipLabel: { fontSize: 11, fontWeight: '700', color: COLORS.textMuted },
  roleChipLabelActive: { color: COLORS.primary },
  label: { fontSize: 13, fontWeight: '700', color: COLORS.text, marginTop: 4 },
  input: {
    borderWidth: 1,
    borderColor: COLORS.border,
    borderRadius: 12,
    paddingHorizontal: 14,
    paddingVertical: 12,
    fontSize: 15,
    color: COLORS.text,
    backgroundColor: COLORS.bg,
  },
  primaryBtn: {
    backgroundColor: COLORS.primary,
    borderRadius: 14,
    paddingVertical: 14,
    alignItems: 'center',
    marginTop: 10,
  },
  primaryBtnText: { color: '#fff', fontSize: 16, fontWeight: '800' },
  dividerRow: { flexDirection: 'row', alignItems: 'center', gap: 10, marginVertical: 4 },
  dividerLine: { flex: 1, height: 1, backgroundColor: COLORS.border },
  dividerText: { fontSize: 11, fontWeight: '700', color: COLORS.textLight },
  registerRow: { flexDirection: 'row', justifyContent: 'center', marginTop: 8 },
  registerHint: { fontSize: 14, color: COLORS.textMuted },
  registerLink: { fontSize: 14, color: COLORS.primary, fontWeight: '800' },
  demoSection: { gap: 10 },
  demoHeader: { fontSize: 13, fontWeight: '700', color: COLORS.textMuted, textAlign: 'center' },
  demoGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 10 },
  demoChip: {
    width: '48%',
    flexGrow: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    backgroundColor: COLORS.card,
    borderRadius: 14,
    padding: 12,
    borderWidth: 1,
    borderColor: COLORS.border,
  },
  demoChipMulti: {
    borderColor: COLORS.primary,
    backgroundColor: COLORS.primarySoft,
  },
  demoName: { fontSize: 13, fontWeight: '800', color: COLORS.text },
  demoSub: { fontSize: 11, color: COLORS.textMuted, marginTop: 2 },
  modalBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.45)',
    justifyContent: 'flex-end',
  },
  modalCard: {
    backgroundColor: COLORS.card,
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
    padding: 20,
    gap: 14,
  },
  modalHeader: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  modalTitle: { fontSize: 18, fontWeight: '900', color: COLORS.text },
  modalSub: { fontSize: 12, color: COLORS.textMuted, marginTop: 2 },
  closeBtn: { padding: 4 },
  conflictBox: {
    backgroundColor: COLORS.warningSoft,
    borderRadius: 12,
    padding: 10,
  },
  conflictText: { fontSize: 12, color: '#92400E', fontWeight: '600' },
  choiceCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    padding: 14,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: COLORS.border,
    backgroundColor: COLORS.bg,
  },
  choiceCardActive: { borderColor: COLORS.primary, backgroundColor: COLORS.primarySoft },
  choiceCardDisabled: { opacity: 0.55 },
  choiceTitle: { fontSize: 14, fontWeight: '800', color: COLORS.text },
  choiceSub: { fontSize: 11, color: COLORS.textMuted, marginTop: 2 },
  enterBadge: {
    backgroundColor: COLORS.primary,
    paddingHorizontal: 14,
    paddingVertical: 7,
    borderRadius: 10,
  },
  enterBadgeText: { color: '#fff', fontSize: 12, fontWeight: '800' },
  addBadge: {
    backgroundColor: COLORS.successSoft,
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: 10,
  },
  addBadgeText: { color: COLORS.success, fontSize: 12, fontWeight: '800' },
});
