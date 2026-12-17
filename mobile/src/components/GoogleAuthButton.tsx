import React, { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Alert, Platform, Pressable, StyleSheet, Text, View } from 'react-native';
import * as WebBrowser from 'expo-web-browser';
import * as Google from 'expo-auth-session/providers/google';
import { Ionicons } from '@expo/vector-icons';
import { COLORS } from '@/constants/foodTheme';
import { api } from '@/lib/api';

WebBrowser.maybeCompleteAuthSession();

interface GoogleAuthButtonProps {
  mode: 'login' | 'register';
  disabled?: boolean;
  loading?: boolean;
  onCredential: (idToken: string) => void | Promise<void>;
}

interface ActiveGoogleButtonProps extends GoogleAuthButtonProps {
  webClientId?: string;
  androidClientId?: string;
  iosClientId?: string;
}

function GoogleOAuthSessionButton({
  mode,
  disabled,
  loading,
  onCredential,
  webClientId,
  androidClientId,
  iosClientId,
}: ActiveGoogleButtonProps) {
  const onCredentialRef = useRef(onCredential);
  useEffect(() => {
    onCredentialRef.current = onCredential;
  }, [onCredential]);

  const [prompting, setPrompting] = useState(false);

  const [request, response, promptAsync] = Google.useIdTokenAuthRequest({
    ...(webClientId ? { webClientId } : {}),
    ...(androidClientId ? { androidClientId } : {}),
    ...(iosClientId ? { iosClientId } : {}),
    selectAccount: true,
  });

  useEffect(() => {
    if (!response) return;
    if (response.type === 'success') {
      const idToken = response.params?.id_token || response.authentication?.idToken;
      if (idToken) {
        void onCredentialRef.current(idToken);
      } else {
        Alert.alert('Đăng nhập Google thất bại', 'Không nhận được Google ID Token từ phiên xác thực.');
      }
    } else if (response.type === 'error') {
      Alert.alert(
        'Đăng nhập Google thất bại',
        response.error?.message || 'Không thể xác thực với Google. Hãy kiểm tra cấu hình OAuth Client ID.',
      );
    }
  }, [response]);

  const busy = Boolean(disabled || loading || prompting);
  const label = mode === 'register' ? 'Đăng ký bằng Google' : 'Tiếp tục với Google';

  return (
    <Pressable
      style={[styles.btn, (busy || !request) && { opacity: 0.6 }]}
      disabled={busy || !request}
      onPress={async () => {
        setPrompting(true);
        try {
          await promptAsync();
        } catch (err: any) {
          Alert.alert('Lỗi Google OAuth', err?.message || 'Không thể mở trình duyệt đăng nhập Google');
        } finally {
          setPrompting(false);
        }
      }}
    >
      {busy ? (
        <ActivityIndicator size="small" color={COLORS.text} />
      ) : (
        <>
          <Ionicons name="logo-google" size={18} color="#EA4335" />
          <Text style={styles.btnText}>{label}</Text>
        </>
      )}
    </Pressable>
  );
}

export function GoogleAuthButton(props: GoogleAuthButtonProps) {
  const [webClientId, setWebClientId] = useState<string>(
    (process.env.EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID || '').trim(),
  );
  const [androidClientId, setAndroidClientId] = useState<string>(
    (process.env.EXPO_PUBLIC_GOOGLE_ANDROID_CLIENT_ID || '').trim(),
  );
  const [iosClientId, setIosClientId] = useState<string>(
    (process.env.EXPO_PUBLIC_GOOGLE_IOS_CLIENT_ID || '').trim(),
  );
  const [showHint, setShowHint] = useState(false);

  useEffect(() => {
    let mounted = true;
    api
      .authConfig()
      .then((cfg) => {
        if (!mounted) return;
        if (cfg.googleClientId) setWebClientId((prev) => prev || cfg.googleClientId || '');
        if (cfg.googleAndroidClientId) {
          setAndroidClientId((prev) => prev || cfg.googleAndroidClientId || '');
        }
        if (cfg.googleIosClientId) setIosClientId((prev) => prev || cfg.googleIosClientId || '');
      })
      .catch(() => {
        // ignore if gateway unreachable yet
      });
    return () => {
      mounted = false;
    };
  }, []);

  const hasPlatformClientId =
    Platform.OS === 'android'
      ? Boolean(androidClientId)
      : Platform.OS === 'ios'
        ? Boolean(iosClientId)
        : Boolean(webClientId);

  if (hasPlatformClientId) {
    return (
      <GoogleOAuthSessionButton
        {...props}
        webClientId={webClientId || undefined}
        androidClientId={androidClientId || undefined}
        iosClientId={iosClientId || undefined}
      />
    );
  }

  const missingVar =
    Platform.OS === 'android'
      ? 'GOOGLE_ANDROID_CLIENT_ID'
      : Platform.OS === 'ios'
        ? 'GOOGLE_IOS_CLIENT_ID'
        : 'GOOGLE_CLIENT_ID';

  const label = props.mode === 'register' ? 'Đăng ký bằng Google' : 'Tiếp tục với Google';

  return (
    <View style={{ gap: 8 }}>
      <Pressable
        style={[styles.btn, props.disabled && { opacity: 0.6 }]}
        disabled={props.disabled}
        onPress={() => setShowHint((v) => !v)}
      >
        <Ionicons name="logo-google" size={18} color="#EA4335" />
        <Text style={styles.btnText}>{label}</Text>
      </Pressable>
      {showHint && (
        <View style={styles.hintBox}>
          <Ionicons name="information-circle-outline" size={16} color="#B45309" style={{ marginTop: 1 }} />
          <Text style={styles.hintText}>
            Chưa cấu hình <Text style={{ fontWeight: '800' }}>{missingVar}</Text> cho nền tảng{' '}
            {Platform.OS.toUpperCase()}. Thêm Client ID tương ứng vào file <Text style={{ fontWeight: '800' }}>.env</Text>{' '}
            (hoặc <Text style={{ fontWeight: '800' }}>mobile/.env</Text>) với Package/Bundle ID{' '}
            <Text style={{ fontWeight: '800' }}>com.fooddelivery.platform</Text>.
          </Text>
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  btn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 10,
    backgroundColor: COLORS.card,
    borderWidth: 1,
    borderColor: COLORS.border,
    borderRadius: 14,
    paddingVertical: 13,
  },
  btnText: { fontSize: 15, fontWeight: '700', color: COLORS.text },
  hintBox: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 8,
    backgroundColor: COLORS.warningSoft,
    borderRadius: 12,
    padding: 10,
  },
  hintText: { flex: 1, fontSize: 12, color: '#92400E', lineHeight: 17 },
});
