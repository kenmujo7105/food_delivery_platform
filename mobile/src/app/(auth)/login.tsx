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
import { Link, useRouter } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { SafeAreaView } from 'react-native-safe-area-context';
import { COLORS, DEMO_ACCOUNTS } from '@/constants/foodTheme';
import { useAuth } from '@/context/AuthContext';
import { ServerUrlModal } from '@/components/ServerUrlModal';
import { getHomeRouteForRole } from '@/components/SharedProfileScreen';

export default function LoginScreen() {
  const { login, apiUrl } = useAuth();
  const router = useRouter();
  const [email, setEmail] = useState('customer@food.local');
  const [password, setPassword] = useState('123456');
  const [submitting, setSubmitting] = useState(false);
  const [serverModal, setServerModal] = useState(false);

  const performLogin = async (targetEmail: string, targetPassword: string) => {
    if (!targetEmail.trim() || !targetPassword) {
      Alert.alert('Thiếu thông tin', 'Vui lòng nhập email và mật khẩu');
      return;
    }
    setSubmitting(true);
    try {
      const user = await login(targetEmail, targetPassword);
      router.replace(getHomeRouteForRole(user.role));
    } catch (err: any) {
      Alert.alert('Đăng nhập thất bại', err?.message || 'Kiểm tra lại thông tin hoặc API Server');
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
          <View style={styles.hero}>
            <View style={styles.logoCircle}>
              <Text style={styles.logoEmoji}>🍜</Text>
            </View>
            <Text style={styles.title}>Food Delivery</Text>
            <Text style={styles.subtitle}>Đặt món nhanh · Microservices Platform</Text>
          </View>

          <Pressable style={styles.serverBanner} onPress={() => setServerModal(true)}>
            <Ionicons name="server-outline" size={16} color={COLORS.primary} />
            <Text style={styles.serverText} numberOfLines={1}>
              Server: {apiUrl}
            </Text>
            <Text style={styles.serverChange}>Cấu hình</Text>
          </Pressable>

          <View style={styles.card}>
            <Text style={styles.label}>Email</Text>
            <TextInput
              style={styles.input}
              value={email}
              onChangeText={setEmail}
              keyboardType="email-address"
              autoCapitalize="none"
              autoCorrect={false}
              placeholder="email@food.local"
              placeholderTextColor={COLORS.textLight}
            />

            <Text style={styles.label}>Mật khẩu</Text>
            <TextInput
              style={styles.input}
              value={password}
              onChangeText={setPassword}
              secureTextEntry
              placeholder="••••••"
              placeholderTextColor={COLORS.textLight}
            />

            <Pressable
              style={[styles.primaryBtn, submitting && { opacity: 0.7 }]}
              onPress={() => performLogin(email, password)}
              disabled={submitting}
            >
              {submitting ? (
                <ActivityIndicator color="#fff" />
              ) : (
                <Text style={styles.primaryBtnText}>Đăng nhập</Text>
              )}
            </Pressable>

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
                  style={styles.demoChip}
                  disabled={submitting}
                  onPress={() => {
                    setEmail(acc.email);
                    setPassword('123456');
                    void performLogin(acc.email, '123456');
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
  demoName: { fontSize: 13, fontWeight: '800', color: COLORS.text },
  demoSub: { fontSize: 11, color: COLORS.textMuted, marginTop: 2 },
});
