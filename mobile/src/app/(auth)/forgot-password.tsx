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
import { PasswordInput } from '@/components/PasswordInput';
import { COLORS } from '@/constants/foodTheme';
import { api } from '@/lib/api';

type Step = 'email' | 'otp' | 'reset';

export default function ForgotPasswordScreen() {
  const router = useRouter();
  const params = useLocalSearchParams<{ email?: string }>();

  const [step, setStep] = useState<Step>('email');
  const [email, setEmail] = useState(typeof params.email === 'string' ? params.email : '');
  const [otp, setOtp] = useState('');
  const [devOtp, setDevOtp] = useState<string | null>(null);
  const [resetToken, setResetToken] = useState<string | null>(null);
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [cooldown, setCooldown] = useState(0);
  const [submitting, setSubmitting] = useState(false);

  const isCoolingDown = cooldown > 0;
  useEffect(() => {
    if (!isCoolingDown) return;
    const t = setInterval(() => setCooldown((c) => (c > 0 ? c - 1 : 0)), 1000);
    return () => clearInterval(t);
  }, [isCoolingDown]);

  const handleSendOtp = async () => {
    if (!email.trim() || !email.includes('@')) {
      Alert.alert('Email chưa hợp lệ', 'Vui lòng nhập email tài khoản đã đăng ký.');
      return;
    }
    setSubmitting(true);
    try {
      const res = await api.forgotPassword(email.trim());
      setDevOtp(res.devOtp || null);
      setCooldown(res.resendAfterSeconds);
      setOtp('');
      setStep('otp');
      Alert.alert('Đã gửi mã OTP', res.message);
    } catch (err: any) {
      Alert.alert('Không thể gửi OTP', err?.message || 'Vui lòng kiểm tra lại email');
    } finally {
      setSubmitting(false);
    }
  };

  const handleVerifyOtp = async () => {
    if (!/^\d{6}$/.test(otp.trim())) {
      Alert.alert('Mã OTP chưa hợp lệ', 'Vui lòng nhập đúng 6 chữ số OTP.');
      return;
    }
    setSubmitting(true);
    try {
      const res = await api.verifyResetOtp(email.trim(), otp.trim());
      setResetToken(res.resetToken);
      setStep('reset');
    } catch (err: any) {
      Alert.alert('Xác thực OTP thất bại', err?.message || 'Mã OTP không đúng hoặc đã hết hạn');
    } finally {
      setSubmitting(false);
    }
  };

  const handleResetPassword = async () => {
    if (newPassword.length < 6) {
      Alert.alert('Mật khẩu quá ngắn', 'Mật khẩu mới tối thiểu 6 ký tự.');
      return;
    }
    if (newPassword !== confirmPassword) {
      Alert.alert('Không khớp', 'Mật khẩu xác nhận không trùng khớp.');
      return;
    }
    setSubmitting(true);
    try {
      const res = await api.resetPassword({
        email: email.trim(),
        newPassword,
        ...(resetToken ? { resetToken } : { otp: otp.trim() }),
      });
      Alert.alert('Đặt lại mật khẩu thành công', res.message, [
        {
          text: 'Đăng nhập ngay',
          onPress: () => router.replace({ pathname: '/(auth)/login', params: { email: email.trim() } }),
        },
      ]);
    } catch (err: any) {
      Alert.alert('Không thể đặt lại mật khẩu', err?.message || 'Vui lòng thử lại');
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
            onPress={() => {
              if (step === 'reset') setStep('otp');
              else if (step === 'otp') setStep('email');
              else router.back();
            }}
          >
            <Ionicons name="arrow-back" size={22} color={COLORS.text} />
            <Text style={styles.backText}>
              {step === 'email' ? 'Quay lại đăng nhập' : 'Quay lại bước trước'}
            </Text>
          </Pressable>

          <View style={styles.stepsRow}>
            {(['email', 'otp', 'reset'] as Step[]).map((s, idx) => {
              const stepIdx = step === 'email' ? 0 : step === 'otp' ? 1 : 2;
              const active = idx <= stepIdx;
              return (
                <View key={s} style={[styles.stepBar, active && styles.stepBarActive]} />
              );
            })}
          </View>

          <Text style={styles.title}>
            {step === 'email'
              ? 'Quên mật khẩu'
              : step === 'otp'
                ? 'Xác thực mã OTP'
                : 'Đặt mật khẩu mới'}
          </Text>
          <Text style={styles.subtitle}>
            {step === 'email'
              ? 'Nhập email tài khoản gốc. Mật khẩu mới sẽ áp dụng cho tất cả vai trò của bạn.'
              : step === 'otp'
                ? `Nhập mã OTP 6 chữ số đã gửi tới ${email.trim()}.`
                : 'Tạo mật khẩu mới tối thiểu 6 ký tự cho tài khoản của bạn.'}
          </Text>

          <View style={styles.card}>
            {step === 'email' && (
              <>
                <Text style={styles.label}>Email tài khoản *</Text>
                <TextInput
                  style={styles.input}
                  value={email}
                  onChangeText={setEmail}
                  keyboardType="email-address"
                  autoCapitalize="none"
                  autoCorrect={false}
                  placeholder="ban@email.com"
                  placeholderTextColor={COLORS.textLight}
                />
                <Pressable
                  style={[styles.primaryBtn, submitting && { opacity: 0.7 }]}
                  disabled={submitting}
                  onPress={handleSendOtp}
                >
                  {submitting ? (
                    <ActivityIndicator color="#fff" />
                  ) : (
                    <Text style={styles.primaryBtnText}>Gửi mã OTP</Text>
                  )}
                </Pressable>
              </>
            )}

            {step === 'otp' && (
              <>
                {!!devOtp && (
                  <Pressable style={styles.devOtpBox} onPress={() => setOtp(devOtp)}>
                    <Text style={styles.devOtpText}>
                      Chế độ Dev — Mã OTP: <Text style={{ fontWeight: '900' }}>{devOtp}</Text> (chạm để điền)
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
                  disabled={submitting || otp.length < 6}
                  onPress={handleVerifyOtp}
                >
                  {submitting ? (
                    <ActivityIndicator color="#fff" />
                  ) : (
                    <Text style={styles.primaryBtnText}>Xác nhận OTP</Text>
                  )}
                </Pressable>

                <Pressable
                  style={styles.resendBtn}
                  disabled={cooldown > 0 || submitting}
                  onPress={handleSendOtp}
                >
                  <Text style={[styles.resendText, cooldown > 0 && { opacity: 0.5 }]}>
                    {cooldown > 0 ? `Gửi lại mã sau ${cooldown}s` : 'Gửi lại mã OTP'}
                  </Text>
                </Pressable>
              </>
            )}

            {step === 'reset' && (
              <>
                <Text style={styles.label}>Mật khẩu mới *</Text>
                <PasswordInput
                  value={newPassword}
                  onChangeText={setNewPassword}
                  placeholder="Tối thiểu 6 ký tự"
                />

                <Text style={styles.label}>Xác nhận mật khẩu mới *</Text>
                <PasswordInput
                  value={confirmPassword}
                  onChangeText={setConfirmPassword}
                  placeholder="Nhập lại mật khẩu mới"
                />
                {Boolean(confirmPassword && confirmPassword !== newPassword) && (
                  <Text style={styles.errText}>Mật khẩu xác nhận không khớp</Text>
                )}

                <Pressable
                  style={[styles.primaryBtn, submitting && { opacity: 0.7 }]}
                  disabled={submitting}
                  onPress={handleResetPassword}
                >
                  {submitting ? (
                    <ActivityIndicator color="#fff" />
                  ) : (
                    <Text style={styles.primaryBtnText}>Lưu mật khẩu mới</Text>
                  )}
                </Pressable>
              </>
            )}
          </View>
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: COLORS.bg },
  container: { padding: 20, gap: 14, paddingBottom: 40 },
  backBtn: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  backText: { fontSize: 14, fontWeight: '700', color: COLORS.text },
  stepsRow: { flexDirection: 'row', gap: 8, marginTop: 4 },
  stepBar: { flex: 1, height: 4, borderRadius: 99, backgroundColor: COLORS.border },
  stepBarActive: { backgroundColor: COLORS.primary },
  title: { fontSize: 24, fontWeight: '900', color: COLORS.text },
  subtitle: { fontSize: 13, color: COLORS.textMuted, lineHeight: 19 },
  card: {
    backgroundColor: COLORS.card,
    borderRadius: 20,
    padding: 18,
    gap: 10,
    borderWidth: 1,
    borderColor: COLORS.border,
  },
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
  otpInput: { textAlign: 'center', fontSize: 22, fontWeight: '900', letterSpacing: 8 },
  devOtpBox: { backgroundColor: COLORS.warningSoft, padding: 10, borderRadius: 10 },
  devOtpText: { color: '#92400E', fontSize: 13, fontWeight: '600' },
  errText: { color: COLORS.danger, fontSize: 12, fontWeight: '700' },
  primaryBtn: {
    backgroundColor: COLORS.primary,
    borderRadius: 14,
    paddingVertical: 14,
    alignItems: 'center',
    marginTop: 10,
  },
  primaryBtnText: { color: '#fff', fontSize: 15, fontWeight: '800' },
  resendBtn: { alignItems: 'center', paddingVertical: 8 },
  resendText: { fontSize: 13, fontWeight: '700', color: COLORS.primary },
});
