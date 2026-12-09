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
import { useRouter } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { SafeAreaView } from 'react-native-safe-area-context';
import { GoogleMapAddressPickerModal } from '@/components/GoogleMapAddressPickerModal';
import { getHomeRouteForRole } from '@/components/SharedProfileScreen';
import { COLORS } from '@/constants/foodTheme';
import { useAuth } from '@/context/AuthContext';
import { api } from '@/lib/api';
import { validateRealVnPhone } from '@/lib/phone';
import type { MapAddressInput } from '@/types/api';

const ROLES: { value: 'customer' | 'restaurant_owner' | 'shipper'; label: string; icon: string }[] = [
  { value: 'customer', label: 'Khách hàng', icon: '🛍️' },
  { value: 'restaurant_owner', label: 'Chủ quán', icon: '🍜' },
  { value: 'shipper', label: 'Shipper', icon: '🛵' },
];

export default function RegisterScreen() {
  const { register } = useAuth();
  const router = useRouter();

  const [step, setStep] = useState<'form' | 'otp'>('form');
  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [phone, setPhone] = useState('');
  const [role, setRole] = useState<'customer' | 'restaurant_owner' | 'shipper'>('customer');
  const [mapAddress, setMapAddress] = useState<MapAddressInput | null>(null);
  const [mapModalVisible, setMapModalVisible] = useState(false);

  // OTP state
  const [otp, setOtp] = useState('');
  const [devOtp, setDevOtp] = useState<string | null>(null);
  const [resendCooldown, setResendCooldown] = useState(0);
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    if (resendCooldown <= 0) return;
    const t = setInterval(() => {
      setResendCooldown((prev) => (prev > 0 ? prev - 1 : 0));
    }, 1000);
    return () => clearInterval(t);
  }, [resendCooldown > 0]);

  const phoneCheck = phone.trim() ? validateRealVnPhone(phone) : null;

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
      Alert.alert('Bắt buộc chọn địa chỉ', 'Vui lòng chọn ít nhất 1 địa chỉ trên Google Maps để đăng ký.');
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
        role,
      });
      setPhone(pCheck.normalized);
      setOtp('');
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
    const pCheck = validateRealVnPhone(phone);
    if (!pCheck.valid || !mapAddress) {
      Alert.alert('Thiếu thông tin', 'Vui lòng quay lại kiểm tra số điện thoại và địa chỉ Google Maps.');
      return;
    }

    setSubmitting(true);
    try {
      const user = await register({
        fullName: fullName.trim(),
        email: email.trim(),
        password,
        phone: pCheck.normalized,
        address: mapAddress,
        role,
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
              <Text style={styles.title}>Tạo tài khoản mới</Text>

              <View style={styles.card}>
                <Text style={styles.label}>Vai trò</Text>
                <View style={styles.roleRow}>
                  {ROLES.map((item) => {
                    const selected = role === item.value;
                    return (
                      <Pressable
                        key={item.value}
                        style={[styles.roleChip, selected && styles.roleChipActive]}
                        onPress={() => setRole(item.value)}
                      >
                        <Text style={{ fontSize: 18 }}>{item.icon}</Text>
                        <Text style={[styles.roleLabel, selected && styles.roleLabelActive]}>
                          {item.label}
                        </Text>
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

                <Text style={styles.label}>Mật khẩu (tối thiểu 6 ký tự) *</Text>
                <TextInput
                  style={styles.input}
                  value={password}
                  onChangeText={setPassword}
                  secureTextEntry
                  placeholder="••••••"
                  placeholderTextColor={COLORS.textLight}
                />

                <Text style={styles.label}>Địa chỉ mặc định trên Google Maps *</Text>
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
                        Nhấn để chọn vị trí trên Google Maps (bắt buộc)
                      </Text>
                    )}
                  </View>
                  <Text style={styles.mapChangeText}>{mapAddress ? 'Đổi' : 'Chọn'}</Text>
                </Pressable>

                <Pressable
                  style={[styles.primaryBtn, submitting && { opacity: 0.7 }]}
                  onPress={handleSendOtp}
                  disabled={submitting}
                >
                  {submitting ? (
                    <ActivityIndicator color="#fff" />
                  ) : (
                    <Text style={styles.primaryBtnText}>Tiếp tục & Gửi mã OTP</Text>
                  )}
                </Pressable>
              </View>
            </>
          ) : (
            <>
              <Text style={styles.title}>Xác nhận mã OTP</Text>
              <View style={styles.card}>
                <Text style={styles.otpHint}>
                  Nhập mã 6 chữ số đã được gửi tới email{' '}
                  <Text style={{ fontWeight: '800', color: COLORS.text }}>{email.trim()}</Text> để
                  hoàn tất đăng ký.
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
                    <Text style={styles.primaryBtnText}>Xác nhận & Tạo tài khoản</Text>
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

      <GoogleMapAddressPickerModal
        visible={mapModalVisible}
        initialValue={mapAddress}
        title="Chọn địa chỉ đăng ký"
        defaultLabel={role === 'restaurant_owner' ? 'Cửa hàng' : 'Nhà riêng'}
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
});
