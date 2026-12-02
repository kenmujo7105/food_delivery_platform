import React, { useState } from 'react';
import {
  ActivityIndicator,
  Modal,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { COLORS } from '@/constants/foodTheme';
import { useAuth } from '@/context/AuthContext';
import { api } from '@/lib/api';

export function ServerUrlModal({
  visible,
  onClose,
}: {
  visible: boolean;
  onClose: () => void;
}) {
  const { apiUrl, updateApiUrl } = useAuth();
  const [draft, setDraft] = useState(apiUrl);
  const [testing, setTesting] = useState(false);
  const [statusMsg, setStatusMsg] = useState<{ ok: boolean; text: string } | null>(null);

  const handleSaveAndTest = async () => {
    const cleaned = draft.trim();
    if (!/^https?:\/\/.+/i.test(cleaned)) {
      setStatusMsg({ ok: false, text: 'URL phải bắt đầu bằng http:// hoặc https://' });
      return;
    }
    setTesting(true);
    setStatusMsg(null);
    try {
      await updateApiUrl(cleaned);
      const health = await api.health();
      const upCount = health.services.filter((s) => s.status === 'UP').length;
      setStatusMsg({
        ok: true,
        text: `Kết nối thành công! Gateway UP · ${upCount}/${health.services.length} services sẵn sàng.`,
      });
    } catch (err: any) {
      setStatusMsg({ ok: false, text: err?.message || 'Không thể kết nối tới server' });
    } finally {
      setTesting(false);
    }
  };

  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onClose}>
      <View style={styles.backdrop}>
        <View style={styles.card}>
          <Text style={styles.title}>Cấu hình API Gateway</Text>
          <Text style={styles.desc}>
            Nhập địa chỉ IP LAN của máy tính chạy Docker (ví dụ http://192.168.1.95:8080) hoặc URL
            HTTPS Tunnel (ngrok / Cloudflare).
          </Text>

          <TextInput
            style={styles.input}
            value={draft}
            onChangeText={setDraft}
            autoCapitalize="none"
            autoCorrect={false}
            placeholder="http://192.168.1.95:8080"
            placeholderTextColor={COLORS.textLight}
          />

          {statusMsg && (
            <View
              style={[
                styles.statusBox,
                { backgroundColor: statusMsg.ok ? COLORS.successSoft : COLORS.dangerSoft },
              ]}
            >
              <Text
                style={{
                  color: statusMsg.ok ? COLORS.success : COLORS.danger,
                  fontSize: 13,
                  fontWeight: '600',
                }}
              >
                {statusMsg.text}
              </Text>
            </View>
          )}

          <View style={styles.actions}>
            <Pressable style={[styles.btn, styles.btnGhost]} onPress={onClose}>
              <Text style={styles.btnGhostText}>Đóng</Text>
            </Pressable>
            <Pressable
              style={[styles.btn, styles.btnPrimary]}
              onPress={handleSaveAndTest}
              disabled={testing}
            >
              {testing ? (
                <ActivityIndicator color="#fff" size="small" />
              ) : (
                <Text style={styles.btnPrimaryText}>Lưu & Kiểm tra</Text>
              )}
            </Pressable>
          </View>
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.45)',
    justifyContent: 'center',
    padding: 20,
  },
  card: {
    backgroundColor: COLORS.card,
    borderRadius: 20,
    padding: 20,
    gap: 12,
  },
  title: {
    fontSize: 18,
    fontWeight: '800',
    color: COLORS.text,
  },
  desc: {
    fontSize: 13,
    color: COLORS.textMuted,
    lineHeight: 19,
  },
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
  statusBox: {
    padding: 12,
    borderRadius: 12,
  },
  actions: {
    flexDirection: 'row',
    justifyContent: 'flex-end',
    gap: 10,
    marginTop: 4,
  },
  btn: {
    paddingHorizontal: 16,
    paddingVertical: 12,
    borderRadius: 12,
    minWidth: 96,
    alignItems: 'center',
  },
  btnGhost: {
    backgroundColor: COLORS.bg,
  },
  btnGhostText: {
    color: COLORS.textMuted,
    fontWeight: '700',
  },
  btnPrimary: {
    backgroundColor: COLORS.primary,
  },
  btnPrimaryText: {
    color: '#fff',
    fontWeight: '700',
  },
});
