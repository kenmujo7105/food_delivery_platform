import React, { useEffect, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { SafeAreaView } from 'react-native-safe-area-context';
import { GoogleAuthButton } from '@/components/GoogleAuthButton';
import { MapAddressPickerModal } from '@/components/MapAddressPickerModal';
import { PasswordInput } from '@/components/PasswordInput';
import { getHomeRouteForRole } from '@/components/SharedProfileScreen';
import { COLORS, ROLE_LABELS } from '@/constants/foodTheme';
import { useAuth } from '@/context/AuthContext';
import { api } from '@/lib/api';
import { validateRealVnPhone } from '@/lib/phone';
import type { MapAddressInput, SelfServiceRole } from '@/types/api';

const ROLES: { value: SelfServiceRole; label: string; icon: string }[] = [
  { value: 'customer', label: 'Khách hàng', icon: '🛍️' },
  { value: 'restaurant_owner', label: 'Chủ quán', icon: '🍜' },
  { value: 'shipper', label: 'Shipper', icon: '🛵' },
];

function getSelectionConflict(selected: SelfServiceRole[], candidate: SelfServiceRole): string | null {
  if (selected.includes(candidate)) return null;
  if (candidate === 'restaurant_owner' && selected.includes('shipper')) {
    return 'Không kết hợp với Shipper';
  }
  if (candidate === 'shipper' && selected.includes('restaurant_owner')) {
    return 'Không kết hợp với Chủ quán';
  }
  if (selected.length >= 2) return 'Tối đa 2 vai trò';
  return null;
}

export default function RegisterScreen() {
  const { register, addRoleToExistingAccount, googleAuth, googleComplete } = useAuth();
  const router = useRouter();
  const params = useLocalSearchParams<{
    googleToken?: string;
    googleEmail?: string;
    googleName?: string;
  }>();

  const [googlePending, setGooglePending] = useState<{
    registrationToken: string;
    email: string;
    fullName: string;
  } | null>(() =>
    params.googleToken && params.googleEmail
      ? {
          registrationToken: String(params.googleToken),
          email: String(params.googleEmail),
          fullName: String(params.googleName || ''),
        }
      : null,
  );

  const [step, setStep] = useState<'form' | 'otp'>('form');
  const [fullName, setFullName] = useState(params.googleName ? String(params.googleName) : '');
  const [email, setEmail] = useState(params.googleEmail ? String(params.googleEmail) : '');
  const [password, setPassword] = useState('');
  const [phone, setPhone] = useState('');
  const [selectedRoles, setSelectedRoles] = useState<SelfServiceRole[]>(['customer']);
  const [mapAddress, setMapAddress] = useState<MapAddressInput | null>(null);
  const [mapModalVisible, setMapModalVisible] = useState(false);

  // OTP state
  const [otp, setOtp] = useState('');
  const [otpMode, setOtpMode] = useState<'register' | 'add_role'>('register');
  const [devOtp, setDevOtp] = useState<string | null>(null);
  const [resendCooldown, setResendCooldown] = useState(0);
  const [submitting, setSubmitting] = useState(false);
  const [googleBusy, setGoogleBusy] = useState(false);

  const isCoolingDown = resendCooldown > 0;
  useEffect(() => {
    if (!isCoolingDown) return;
    const t = setInterval(() => {
      setResendCooldown((prev) => (prev > 0 ? prev - 1 : 0));
    }, 1000);
    return () => clearInterval(t);
  }, [isCoolingDown]);

  const phoneCheck = phone.trim() ? validateRealVnPhone(phone) : null;
  const primaryRole = selectedRoles[0] || 'customer';

  const toggleRole = (target: SelfServiceRole) => {
    if (selectedRoles.includes(target)) {
      if (selectedRoles.length === 1) return;
      setSelectedRoles((prev) => prev.filter((r) => r !== target));
      return;
    }
    const conflict = getSelectionConflict(selectedRoles, target);
    if (conflict) {
      Alert.alert(
        'Không thể kết hợp vai trò',
        'Mỗi email chỉ đăng ký tối đa 2 vai trò tương thích (Khách hàng + Chủ quán hoặc Khách hàng + Shipper). Không thể đăng ký đồng thời Chủ quán và Shipper.',
      );
      return;
    }
    setSelectedRoles((prev) => [...prev, target]);
  };

  const handleGoogleRegister = async (credential: string) => {
    setGoogleBusy(true);
    try {
      const res = await googleAuth(credential, {
        intent: 'register',
        roles: selectedRoles,
        selectRolePrompt: true,
      });
      if (res.needsRegistration && res.registrationToken && res.googleProfile) {
        setGooglePending({
          registrationToken: res.registrationToken,
          email: res.googleProfile.email,
          fullName: res.googleProfile.fullName,
        });
        setEmail(res.googleProfile.email);
        if (!fullName.trim()) setFullName(res.googleProfile.fullName);
        Alert.alert('Hoàn tất đăng ký Google', 'Vui lòng nhập số điện thoại thực và chọn địa chỉ trên bản đồ.');
        return;
      }
      if (res.user) {
        router.replace(getHomeRouteForRole(res.user.role));
      } else if (res.requiresRoleSelection) {
        Alert.alert('Tài khoản đã tồn tại', 'Email Google này đã có tài khoản. Vui lòng đăng nhập để chọn vai trò.', [
          { text: 'Về Đăng nhập', onPress: () => router.replace('/(auth)/login') },
        ]);
      }
    } catch (err: any) {
      Alert.alert('Đăng ký Google thất bại', err?.message || 'Vui lòng thử lại');
    } finally {
      setGoogleBusy(false);
    }
  };

  const handleCompleteGoogle = async () => {
    if (!googlePending) return;
    if (fullName.trim().length < 2) {
      Alert.alert('Thiếu thông tin', 'Họ tên tối thiểu 2 ký tự.');
      return;
    }
    const pCheck = validateRealVnPhone(phone);
    if (!pCheck.valid) {
      Alert.alert('Số điện thoại chưa hợp lệ', pCheck.message);
      return;
    }
    if (!mapAddress) {
      Alert.alert('Bắt buộc chọn địa chỉ', 'Vui lòng chọn ít nhất 1 địa chỉ trên bản đồ để hoàn tất.');
      return;
    }
    setSubmitting(true);
    try {
      const user = await googleComplete({
        registrationToken: googlePending.registrationToken,
        fullName: fullName.trim(),
        phone: pCheck.normalized,
        address: mapAddress,
        roles: selectedRoles,
      });
      router.replace(getHomeRouteForRole(user.role));
    } catch (err: any) {
      Alert.alert('Hoàn tất Google thất bại', err?.message || 'Vui lòng thử lại');
    } finally {
      setSubmitting(false);
    }
  };

  const handleSendOtp = async () => {
    if (fullName.trim().length < 2) {
      Alert.alert('Thiếu thông tin', 'Họ tên tối thiểu 2 ký tự.');
      return;
    }
    if (!email.trim() || !email.includes('@')) {
      Alert.alert('Email chưa hợp lệ', 'Vui lòng nhập email hợp lệ.');
      return;
    }
    const pCheck = validateRealVnPhone(phone);
    if (!pCheck.valid) {
      Alert.alert('Số điện thoại chưa hợp lệ', pCheck.message);
      return;
    }
    if (password.length < 6) {
      Alert.alert('Mật khẩu quá ngắn', 'Mật khẩu tối thiểu 6 ký tự.');
      return;
    }
    if (!mapAddress) {
      Alert.alert('Bắt buộc chọn địa chỉ', 'Vui lòng chọn ít nhất 1 địa chỉ trên bản đồ để đăng ký.');
      return;
    }

    setSubmitting(true);
    try {
      const res = await api.sendRegisterOtp({
        fullName: fullName.trim(),
        email: email.trim(),
        password,
        phone: pCheck.normalized,
        address: mapAddress,
        roles: selectedRoles,
      });
      setPhone(pCheck.normalized);
      setOtp('');
      setOtpMode(res.mode === 'add_role' ? 'add_role' : 'register');
      setDevOtp(res.devOtp || null);
      setResendCooldown(res.resendAfterSeconds);
      setStep('otp');
      Alert.alert('Đã gửi mã OTP', res.message);
    } catch (err: any) {
      Alert.alert('Không thể gửi OTP', err?.message || 'Vui lòng kiểm tra lại dữ liệu');
    } finally {
      setSubmitting(false);
    }
  };

  const handleVerifyAndRegister = async () => {
    if (!/^\d{6}$/.test(otp.trim())) {
      Alert.alert('Mã OTP chưa hợp lệ', 'Vui lòng nhập đúng 6 chữ số OTP.');
      return;
    }

    setSubmitting(true);
    try {
      if (otpMode === 'add_role') {
        const user = await addRoleToExistingAccount({
          email: email.trim(),
          password,
          roles: selectedRoles,
          otp: otp.trim(),
          displayName: fullName.trim() || undefined,
        });
        router.replace(getHomeRouteForRole(user.role));
        return;
      }

      const pCheck = validateRealVnPhone(phone);
      if (!pCheck.valid || !mapAddress) {
        Alert.alert('Thiếu thông tin', 'Vui lòng quay lại kiểm tra số điện thoại và địa chỉ trên bản đồ.');
        return;
      }

      const user = await register({
        fullName: fullName.trim(),
        email: email.trim(),
        password,
        phone: pCheck.normalized,
        address: mapAddress,
        roles: selectedRoles,
        otp: otp.trim(),
      });
      router.replace(getHomeRouteForRole(user.role));
    } catch (err: any) {
      Alert.alert('Đăng ký thất bại', err?.message || 'Vui lòng kiểm tra lại mã OTP');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <SafeAreaView style={styles.safe}>
      <KeyboardAvoidingView
        style={{ flex: 1 }}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      >
        <ScrollView contentContainerStyle={styles.container} keyboardShouldPersistTaps="handled">
          <Pressable
            style={styles.backBtn}
            onPress={() => (step === 'otp' ? setStep('form') : router.back())}
          >
            <Ionicons name="arrow-back" size={22} color={COLORS.text} />
            <Text style={styles.backText}>
              {step === 'otp' ? 'Quay lại chỉnh sửa thông tin' : 'Quay lại đăng nhập'}
            </Text>
          </Pressable>

          {step === 'form' ? (
            <>
              <Text style={styles.title}>
                {googlePending ? 'Hoàn tất đăng ký Google' : 'Tạo tài khoản mới'}
              </Text>

              {googlePending && (
                <View style={styles.googleBanner}>
                  <Ionicons name="logo-google" size={18} color="#EA4335" />
                  <View style={{ flex: 1 }}>
                    <Text style={styles.googleBannerTitle}>{googlePending.email}</Text>
                    <Text style={styles.googleBannerSub}>
                      Email đã xác minh bởi Google. Chọn vai trò, SĐT thực và địa chỉ để hoàn tất.
                    </Text>
                  </View>
                  <Pressable onPress={() => setGooglePending(null)}>
                    <Ionicons name="close" size={18} color={COLORS.textMuted} />
                  </Pressable>
                </View>
              )}

              <View style={styles.card}>
                <Text style={styles.label}>Chọn vai trò ({selectedRoles.length}/2 tối đa)</Text>
                <Text style={styles.roleRuleHint}>
                  Có thể chọn Khách hàng + Chủ quán hoặc Khách hàng + Shipper (không kết hợp Chủ quán & Shipper).
                </Text>
                <View style={styles.roleRow}>
                  {ROLES.map((item) => {
                    const selected = selectedRoles.includes(item.value);
                    const conflict = getSelectionConflict(selectedRoles, item.value);
                    return (
                      <Pressable
                        key={item.value}
                        style={[
                          styles.roleChip,
                          selected && styles.roleChipActive,
                          Boolean(conflict) && styles.roleChipDisabled,
                        ]}
                        onPress={() => toggleRole(item.value)}
                      >
                        <Text style={{ fontSize: 18 }}>{item.icon}</Text>
                        <Text style={[styles.roleLabel, selected && styles.roleLabelActive]}>
                          {item.label}
                        </Text>
                        {selected && <Ionicons name="checkmark-circle" size={14} color={COLORS.primary} />}
                        {Boolean(conflict) && <Ionicons name="lock-closed" size={13} color={COLORS.textLight} />}
                      </Pressable>
                    );
                  })}
                </View>

                <Text style={styles.label}>Họ và tên *</Text>
                <TextInput
                  style={styles.input}
                  value={fullName}
                  onChangeText={setFullName}
                  placeholder="Nguyễn Văn A"
                  placeholderTextColor={COLORS.textLight}
                />

                {!googlePending && (
                  <>
                    <Text style={styles.label}>Email *</Text>
                    <TextInput
                      style={styles.input}
                      value={email}
                      onChangeText={setEmail}
                      keyboardType="email-address"
                      autoCapitalize="none"
                      placeholder="ban@email.com"
                      placeholderTextColor={COLORS.textLight}
                    />
                  </>
                )}

                <Text style={styles.label}>Số điện thoại thực *</Text>
                <TextInput
                  style={styles.input}
                  value={phone}
                  onChangeText={setPhone}
                  keyboardType="phone-pad"
                  placeholder="0912345678 hoặc +84..."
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
                    {phoneCheck.valid
                      ? `✓ Hợp lệ · ${phoneCheck.carrier} (${phoneCheck.normalized})`
                      : phoneCheck.message}
                  </Text>
                )}

                {!googlePending && (
                  <>
                    <Text style={styles.label}>Mật khẩu (tối thiểu 6 ký tự) *</Text>
                    <PasswordInput
                      value={password}
                      onChangeText={setPassword}
                      placeholder="••••••"
                    />
                  </>
                )}

                <Text style={styles.label}>Địa chỉ mặc định trên bản đồ *</Text>
                <Pressable style={styles.mapPickerBtn} onPress={() => setMapModalVisible(true)}>
                  <Ionicons
                    name={mapAddress ? 'checkmark-circle' : 'map-outline'}
                    size={20}
                    color={mapAddress ? COLORS.success : COLORS.primary}
                  />
                  <View style={{ flex: 1 }}>
                    {mapAddress ? (
                      <>
                        <Text style={styles.mapAddrLabel}>{mapAddress.label || 'Nhà riêng'}</Text>
                        <Text style={styles.mapAddrText} numberOfLines={2}>
                          {mapAddress.formattedAddress}
                        </Text>
                        {!!mapAddress.detail && (
                          <Text style={styles.mapAddrSub}>Chi tiết: {mapAddress.detail}</Text>
                        )}
                      </>
                    ) : (
                      <Text style={styles.mapPlaceholder}>
                        Nhấn để chọn vị trí trên bản đồ (bắt buộc)
                      </Text>
                    )}
                  </View>
                  <Text style={styles.mapChangeText}>{mapAddress ? 'Đổi' : 'Chọn'}</Text>
                </Pressable>

                <Pressable
                  style={[styles.primaryBtn, (submitting || googleBusy) && { opacity: 0.7 }]}
                  onPress={googlePending ? handleCompleteGoogle : handleSendOtp}
                  disabled={submitting || googleBusy}
                >
                  {submitting ? (
                    <ActivityIndicator color="#fff" />
                  ) : (
                    <Text style={styles.primaryBtnText}>
                      {googlePending ? 'Hoàn tất đăng ký Google' : 'Tiếp tục & Gửi mã OTP'}
                    </Text>
                  )}
                </Pressable>

                {!googlePending && (
                  <>
                    <View style={styles.dividerRow}>
                      <View style={styles.dividerLine} />
                      <Text style={styles.dividerText}>HOẶC</Text>
                      <View style={styles.dividerLine} />
                    </View>
                    <GoogleAuthButton
                      mode="register"
                      disabled={submitting || googleBusy}
                      loading={googleBusy}
                      onCredential={handleGoogleRegister}
                    />
                  </>
                )}
              </View>
            </>
          ) : (
            <>
              <Text style={styles.title}>
                {otpMode === 'add_role' ? 'Kích hoạt thêm vai trò' : 'Xác nhận mã OTP'}
              </Text>
              <View style={styles.card}>
                <Text style={styles.otpHint}>
                  Nhập mã 6 chữ số đã gửi tới{' '}
                  <Text style={{ fontWeight: '800', color: COLORS.text }}>{email.trim()}</Text> để{' '}
                  {otpMode === 'add_role'
                    ? `gắn thêm vai trò ${selectedRoles.map((r) => ROLE_LABELS[r]).join(' + ')} vào tài khoản gốc.`
                    : `hoàn tất đăng ký (${selectedRoles.map((r) => ROLE_LABELS[r]).join(' + ')}).`}
                </Text>

                {!!devOtp && (
                  <Pressable style={styles.devOtpBox} onPress={() => setOtp(devOtp)}>
                    <Text style={styles.devOtpText}>
                      Chế độ Dev — Mã OTP: <Text style={{ fontWeight: '900' }}>{devOtp}</Text>{' '}
                      (nhấn để điền)
                    </Text>
                  </Pressable>
                )}

                <Text style={styles.label}>Mã OTP (6 chữ số) *</Text>
                <TextInput
                  style={[styles.input, styles.otpInput]}
                  value={otp}
                  onChangeText={(t) => setOtp(t.replace(/\D/g, '').slice(0, 6))}
                  keyboardType="number-pad"
                  maxLength={6}
                  placeholder="000000"
                  placeholderTextColor={COLORS.textLight}
                />

                <Pressable
                  style={[styles.primaryBtn, (submitting || otp.length < 6) && { opacity: 0.6 }]}
                  onPress={handleVerifyAndRegister}
                  disabled={submitting || otp.length < 6}
                >
                  {submitting ? (
                    <ActivityIndicator color="#fff" />
                  ) : (
                    <Text style={styles.primaryBtnText}>
                      {otpMode === 'add_role' ? 'Xác nhận & Thêm vai trò' : 'Xác nhận & Tạo tài khoản'}
                    </Text>
                  )}
                </Pressable>

                <Pressable
                  style={styles.resendBtn}
                  disabled={resendCooldown > 0 || submitting}
                  onPress={handleSendOtp}
                >
                  <Text style={[styles.resendText, resendCooldown > 0 && { opacity: 0.5 }]}>
                    {resendCooldown > 0
                      ? `Gửi lại mã OTP sau ${resendCooldown}s`
                      : 'Gửi lại mã OTP'}
                  </Text>
                </Pressable>
              </View>
            </>
          )}
        </ScrollView>
      </KeyboardAvoidingView>

      <MapAddressPickerModal
        visible={mapModalVisible}
        initialValue={mapAddress}
        title="Chọn địa chỉ đăng ký"
        defaultLabel={primaryRole === 'restaurant_owner' ? 'Cửa hàng' : 'Nhà riêng'}
        onClose={() => setMapModalVisible(false)}
        onConfirm={(picked) => {
          setMapAddress(picked);
          setMapModalVisible(false);
        }}
      />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: COLORS.bg },
  container: { padding: 20, gap: 14, paddingBottom: 40 },
  backBtn: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  backText: { fontSize: 14, fontWeight: '700', color: COLORS.text },
  title: { fontSize: 24, fontWeight: '900', color: COLORS.text },
  card: {
    backgroundColor: COLORS.card,
    borderRadius: 20,
    padding: 18,
    gap: 10,
    borderWidth: 1,
    borderColor: COLORS.border,
  },
  label: { fontSize: 13, fontWeight: '700', color: COLORS.text, marginTop: 4 },
  roleRuleHint: { fontSize: 11, color: COLORS.textMuted, lineHeight: 16 },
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
  roleChipDisabled: { opacity: 0.5 },
  roleLabel: { fontSize: 12, fontWeight: '700', color: COLORS.textMuted },
  roleLabelActive: { color: COLORS.primary },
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
  mapPickerBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    borderWidth: 1,
    borderColor: COLORS.border,
    borderRadius: 12,
    padding: 12,
    backgroundColor: COLORS.bg,
  },
  mapAddrLabel: { fontSize: 12, fontWeight: '800', color: COLORS.text },
  mapAddrText: { fontSize: 13, color: COLORS.text, marginTop: 2 },
  mapAddrSub: { fontSize: 11, color: COLORS.textMuted, marginTop: 2 },
  mapPlaceholder: { fontSize: 13, color: COLORS.textMuted, fontWeight: '600' },
  mapChangeText: { fontSize: 13, fontWeight: '800', color: COLORS.primary },
  primaryBtn: {
    backgroundColor: COLORS.primary,
    borderRadius: 14,
    paddingVertical: 14,
    alignItems: 'center',
    marginTop: 12,
  },
  primaryBtnText: { color: '#fff', fontSize: 16, fontWeight: '800' },
  otpHint: { fontSize: 13, color: COLORS.textMuted, lineHeight: 20 },
  devOtpBox: {
    backgroundColor: COLORS.warningSoft,
    padding: 10,
    borderRadius: 10,
  },
  devOtpText: { color: '#92400E', fontSize: 13, fontWeight: '600' },
  otpInput: {
    textAlign: 'center',
    fontSize: 22,
    fontWeight: '900',
    letterSpacing: 8,
  },
  resendBtn: { alignItems: 'center', paddingVertical: 8 },
  resendText: { fontSize: 13, fontWeight: '700', color: COLORS.primary },
  dividerRow: { flexDirection: 'row', alignItems: 'center', gap: 10, marginVertical: 4 },
  dividerLine: { flex: 1, height: 1, backgroundColor: COLORS.border },
  dividerText: { fontSize: 11, fontWeight: '700', color: COLORS.textLight },
  googleBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    backgroundColor: COLORS.infoSoft,
    borderRadius: 14,
    padding: 12,
    borderWidth: 1,
    borderColor: '#BFDBFE',
  },
  googleBannerTitle: { fontSize: 13, fontWeight: '800', color: COLORS.text },
  googleBannerSub: { fontSize: 11, color: COLORS.textMuted, marginTop: 2 },
});
