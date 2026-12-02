import React, { useState } from 'react';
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
import { COLORS } from '@/constants/foodTheme';
import { useAuth } from '@/context/AuthContext';
import { getHomeRouteForRole } from '@/components/SharedProfileScreen';

const ROLES: { value: 'customer' | 'restaurant_owner' | 'shipper'; label: string; icon: string }[] = [
  { value: 'customer', label: 'Khách hàng', icon: '🛍️' },
  { value: 'restaurant_owner', label: 'Chủ quán', icon: '🍜' },
  { value: 'shipper', label: 'Shipper', icon: '🛵' },
];

export default function RegisterScreen() {
  const { register } = useAuth();
  const router = useRouter();
  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [phone, setPhone] = useState('');
  const [address, setAddress] = useState('');
  const [role, setRole] = useState<'customer' | 'restaurant_owner' | 'shipper'>('customer');
  const [submitting, setSubmitting] = useState(false);

  const handleRegister = async () => {
    if (fullName.trim().length < 2 || !email.trim() || password.length < 6) {
      Alert.alert('Thông tin chưa hợp lệ', 'Họ tên >= 2 ký tự, email hợp lệ và mật khẩu >= 6 ký tự.');
      return;
    }
    setSubmitting(true);
    try {
      const user = await register({
        fullName: fullName.trim(),
        email: email.trim(),
        password,
        phone: phone.trim() || undefined,
        address: address.trim() || undefined,
        role,
      });
      router.replace(getHomeRouteForRole(user.role));
    } catch (err: any) {
      Alert.alert('Đăng ký thất bại', err?.message || 'Vui lòng kiểm tra lại dữ liệu');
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
          <Pressable style={styles.backBtn} onPress={() => router.back()}>
            <Ionicons name="arrow-back" size={22} color={COLORS.text} />
            <Text style={styles.backText}>Quay lại đăng nhập</Text>
          </Pressable>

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
              placeholder="ban@food.local"
              placeholderTextColor={COLORS.textLight}
            />

            <Text style={styles.label}>Mật khẩu (tối thiểu 6 ký tự) *</Text>
            <TextInput
              style={styles.input}
              value={password}
              onChangeText={setPassword}
              secureTextEntry
              placeholder="••••••"
              placeholderTextColor={COLORS.textLight}
            />

            <Text style={styles.label}>Số điện thoại</Text>
            <TextInput
              style={styles.input}
              value={phone}
              onChangeText={setPhone}
              keyboardType="phone-pad"
              placeholder="0901234567"
              placeholderTextColor={COLORS.textLight}
            />

            <Text style={styles.label}>Địa chỉ mặc định</Text>
            <TextInput
              style={styles.input}
              value={address}
              onChangeText={setAddress}
              placeholder="268 Lý Thường Kiệt, Q.10, TP.HCM"
              placeholderTextColor={COLORS.textLight}
            />

            <Pressable
              style={[styles.primaryBtn, submitting && { opacity: 0.7 }]}
              onPress={handleRegister}
              disabled={submitting}
            >
              {submitting ? (
                <ActivityIndicator color="#fff" />
              ) : (
                <Text style={styles.primaryBtnText}>Đăng ký</Text>
              )}
            </Pressable>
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
  primaryBtn: {
    backgroundColor: COLORS.primary,
    borderRadius: 14,
    paddingVertical: 14,
    alignItems: 'center',
    marginTop: 12,
  },
  primaryBtnText: { color: '#fff', fontSize: 16, fontWeight: '800' },
});
