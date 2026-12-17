import React, { useCallback, useEffect, useState } from 'react';
import {
  ActivityIndicator,
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { COLORS, formatTime } from '@/constants/foodTheme';
import { useAuth } from '@/context/AuthContext';
import { api } from '@/lib/api';
import { getItem, setItem } from '@/lib/storage';
import type { NotificationItem } from '@/types/api';

type EventFilter = 'all' | 'order' | 'payment' | 'delivery';
const SEEN_KEY = 'foodfast_mobile_notif_seen';

function iconForEvent(type: string): { name: keyof typeof Ionicons.glyphMap; color: string; bg: string } {
  if (type.startsWith('payment.')) return { name: 'card-outline', color: '#059669', bg: '#ECFDF5' };
  if (type.startsWith('delivery.')) return { name: 'bicycle-outline', color: '#0284C7', bg: '#E0F2FE' };
  return { name: 'cube-outline', color: COLORS.primary, bg: COLORS.primarySoft };
}

export function NotificationBellButton() {
  const { user } = useAuth();
  const [open, setOpen] = useState(false);
  const [items, setItems] = useState<NotificationItem[]>([]);
  const [loading, setLoading] = useState(false);
  const [seenId, setSeenId] = useState<string | null>(null);
  const [filter, setFilter] = useState<EventFilter>('all');

  useEffect(() => {
    void getItem(SEEN_KEY).then((val) => {
      if (val) setSeenId(val);
    });
  }, []);

  const userId = user?.id ?? null;

  const loadNotifications = useCallback(
    async (silent = true) => {
      if (!userId) return;
      if (!silent) setLoading(true);
      try {
        const data = await api.listNotifications();
        setItems(data.slice(0, 40));
      } catch {
        // ignore transient network errors during background poll
      } finally {
        if (!silent) setLoading(false);
      }
    },
    [userId],
  );

  useEffect(() => {
    if (!userId) return;
    let cancelled = false;
    api
      .listNotifications()
      .then((data) => {
        if (!cancelled) setItems(data.slice(0, 40));
      })
      .catch(() => {});
    const timer = setInterval(() => void loadNotifications(true), 10000);
    return () => {
      cancelled = true;
      clearInterval(timer);
    };
  }, [userId, loadNotifications]);

  if (!user) return null;

  const effectiveItems = userId ? items : [];
  const latestId = effectiveItems[0]?.id != null ? String(effectiveItems[0].id) : null;
  const hasUnread = Boolean(latestId && latestId !== seenId);

  const handleOpen = () => {
    setOpen(true);
    void loadNotifications(effectiveItems.length > 0);
    if (latestId) {
      setSeenId(latestId);
      void setItem(SEEN_KEY, latestId);
    }
  };

  const visibleItems =
    filter === 'all' ? effectiveItems : effectiveItems.filter((n) => n.type.startsWith(`${filter}.`));

  return (
    <>
      <Pressable
        style={styles.bellBtn}
        onPress={handleOpen}
        accessibilityRole="button"
        accessibilityLabel="Thông báo sự kiện Saga"
        hitSlop={8}
      >
        <Ionicons name="notifications-outline" size={20} color={COLORS.text} />
        {hasUnread && <View style={styles.unreadDot} />}
      </Pressable>

      <Modal
        visible={open}
        transparent
        animationType="slide"
        onRequestClose={() => setOpen(false)}
      >
        <View style={styles.backdrop}>
          <View style={styles.sheet}>
            <View style={styles.sheetHeader}>
              <View style={{ flex: 1 }}>
                <Text style={styles.sheetTitle}>Thông báo sự kiện Saga</Text>
                <Text style={styles.sheetSub}>Đồng bộ realtime từ RabbitMQ Notification Service</Text>
              </View>
              <Pressable
                style={styles.iconBtn}
                onPress={() => void loadNotifications(false)}
                disabled={loading}
              >
                {loading ? (
                  <ActivityIndicator size="small" color={COLORS.primary} />
                ) : (
                  <Ionicons name="refresh" size={18} color={COLORS.textMuted} />
                )}
              </Pressable>
              <Pressable style={styles.iconBtn} onPress={() => setOpen(false)}>
                <Ionicons name="close" size={20} color={COLORS.textMuted} />
              </Pressable>
            </View>

            <View style={styles.filterRow}>
              {(
                [
                  { key: 'all', label: `Tất cả (${items.length})` },
                  { key: 'order', label: 'Đơn hàng' },
                  { key: 'payment', label: 'Thanh toán' },
                  { key: 'delivery', label: 'Giao hàng' },
                ] as const
              ).map((tab) => (
                <Pressable
                  key={tab.key}
                  style={[styles.filterChip, filter === tab.key && styles.filterChipActive]}
                  onPress={() => setFilter(tab.key)}
                >
                  <Text
                    style={[styles.filterText, filter === tab.key && styles.filterTextActive]}
                  >
                    {tab.label}
                  </Text>
                </Pressable>
              ))}
            </View>

            <ScrollView contentContainerStyle={styles.listContent}>
              {visibleItems.length === 0 ? (
                <View style={styles.emptyBox}>
                  <Ionicons name="notifications-off-outline" size={32} color={COLORS.textLight} />
                  <Text style={styles.emptyText}>Chưa có thông báo nào trong mục này</Text>
                </View>
              ) : (
                visibleItems.map((n) => {
                  const icon = iconForEvent(n.type);
                  return (
                    <View key={String(n.id)} style={styles.notifCard}>
                      <View style={[styles.notifIcon, { backgroundColor: icon.bg }]}>
                        <Ionicons name={icon.name} size={17} color={icon.color} />
                      </View>
                      <View style={{ flex: 1 }}>
                        <Text style={styles.notifMsg}>{n.message}</Text>
                        <View style={styles.metaRow}>
                          <View style={styles.typePill}>
                            <Text style={styles.typeText}>{n.type}</Text>
                          </View>
                          <Text style={styles.timeText}>{formatTime(n.createdAt)}</Text>
                        </View>
                      </View>
                    </View>
                  );
                })
              )}
            </ScrollView>
          </View>
        </View>
      </Modal>
    </>
  );
}

const styles = StyleSheet.create({
  bellBtn: {
    width: 38,
    height: 38,
    borderRadius: 12,
    backgroundColor: COLORS.bg,
    borderWidth: 1,
    borderColor: COLORS.border,
    alignItems: 'center',
    justifyContent: 'center',
    position: 'relative',
  },
  unreadDot: {
    position: 'absolute',
    top: 7,
    right: 8,
    width: 8,
    height: 8,
    borderRadius: 4,
    backgroundColor: COLORS.primary,
    borderWidth: 1.5,
    borderColor: '#fff',
  },
  backdrop: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.45)',
    justifyContent: 'flex-end',
  },
  sheet: {
    backgroundColor: COLORS.card,
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
    maxHeight: '82%',
    paddingTop: 18,
    paddingBottom: 24,
  },
  sheetHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingHorizontal: 18,
    paddingBottom: 12,
    borderBottomWidth: 1,
    borderBottomColor: COLORS.border,
  },
  sheetTitle: { fontSize: 17, fontWeight: '900', color: COLORS.text },
  sheetSub: { fontSize: 11, color: COLORS.textMuted, marginTop: 2 },
  iconBtn: {
    width: 34,
    height: 34,
    borderRadius: 10,
    backgroundColor: COLORS.bg,
    alignItems: 'center',
    justifyContent: 'center',
  },
  filterRow: {
    flexDirection: 'row',
    gap: 6,
    paddingHorizontal: 16,
    paddingVertical: 10,
    borderBottomWidth: 1,
    borderBottomColor: COLORS.bg,
  },
  filterChip: {
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 999,
    backgroundColor: COLORS.bg,
    borderWidth: 1,
    borderColor: COLORS.border,
  },
  filterChipActive: { backgroundColor: COLORS.secondary, borderColor: COLORS.secondary },
  filterText: { fontSize: 11, fontWeight: '700', color: COLORS.textMuted },
  filterTextActive: { color: '#fff' },
  listContent: { padding: 16, gap: 10 },
  emptyBox: { alignItems: 'center', paddingVertical: 32, gap: 8 },
  emptyText: { fontSize: 13, color: COLORS.textMuted },
  notifCard: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 10,
    backgroundColor: COLORS.bg,
    borderRadius: 14,
    padding: 12,
    borderWidth: 1,
    borderColor: COLORS.border,
  },
  notifIcon: {
    width: 34,
    height: 34,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 2,
  },
  notifMsg: { fontSize: 13, fontWeight: '700', color: COLORS.text, lineHeight: 19 },
  metaRow: { flexDirection: 'row', alignItems: 'center', gap: 8, marginTop: 6, flexWrap: 'wrap' },
  typePill: {
    backgroundColor: COLORS.card,
    borderWidth: 1,
    borderColor: COLORS.border,
    paddingHorizontal: 7,
    paddingVertical: 2,
    borderRadius: 6,
  },
  typeText: { fontSize: 10, fontWeight: '700', color: COLORS.textMuted },
  timeText: { fontSize: 10, color: COLORS.textLight },
});
