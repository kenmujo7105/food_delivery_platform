import React, { useCallback, useState } from 'react';
import {
  ActivityIndicator,
  FlatList,
  Pressable,
  RefreshControl,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { useFocusEffect } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { COLORS, formatTime } from '@/constants/foodTheme';
import { api } from '@/lib/api';
import type { NotificationItem } from '@/types/api';

type EventGroup = 'all' | 'order' | 'payment' | 'delivery';

function badgePalette(type: string) {
  if (type.startsWith('payment.')) return { color: '#059669', bg: '#ECFDF5' };
  if (type.startsWith('delivery.')) return { color: '#0284C7', bg: '#E0F2FE' };
  return { color: COLORS.primary, bg: COLORS.primarySoft };
}

export default function AdminEventsScreen() {
  const [group, setGroup] = useState<EventGroup>('all');
  const [events, setEvents] = useState<NotificationItem[]>([]);
  const [expandedId, setExpandedId] = useState<string | number | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);

  const loadEvents = useCallback(async (silent = false) => {
    if (!silent) setLoading(true);
    try {
      const data = await api.listNotifications();
      setEvents(data);
    } catch {
      /* ignore */
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  useFocusEffect(
    useCallback(() => {
      void loadEvents(events.length > 0);
      const timer = setInterval(() => void loadEvents(true), 4000);
      return () => clearInterval(timer);
    }, [loadEvents, events.length]),
  );

  const filtered =
    group === 'all' ? events : events.filter((e) => e.type.startsWith(`${group}.`));

  return (
    <View style={styles.container}>
      <View style={styles.filterBar}>
        {(
          [
            { key: 'all', label: `Tất cả (${events.length})` },
            { key: 'order', label: 'order.*' },
            { key: 'payment', label: 'payment.*' },
            { key: 'delivery', label: 'delivery.*' },
          ] as const
        ).map((t) => (
          <Pressable
            key={t.key}
            style={[styles.chip, group === t.key && styles.chipActive]}
            onPress={() => setGroup(t.key)}
          >
            <Text style={[styles.chipText, group === t.key && styles.chipTextActive]}>{t.label}</Text>
          </Pressable>
        ))}
      </View>

      {loading && events.length === 0 ? (
        <View style={styles.center}>
          <ActivityIndicator size="large" color={COLORS.primary} />
        </View>
      ) : (
        <FlatList
          data={filtered}
          keyExtractor={(e) => String(e.id)}
          contentContainerStyle={styles.listContent}
          refreshControl={
            <RefreshControl
              refreshing={refreshing}
              onRefresh={() => {
                setRefreshing(true);
                void loadEvents(true);
              }}
              tintColor={COLORS.primary}
            />
          }
          renderItem={({ item: ev }) => {
            const expanded = expandedId === ev.id;
            const pal = badgePalette(ev.type);
            return (
              <Pressable
                style={styles.card}
                onPress={() => setExpandedId(expanded ? null : ev.id)}
              >
                <View style={styles.rowBetween}>
                  <View style={[styles.typePill, { backgroundColor: pal.bg }]}>
                    <Text style={[styles.typeText, { color: pal.color }]}>{ev.type}</Text>
                  </View>
                  <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                    <Text style={styles.time}>{formatTime(ev.createdAt)}</Text>
                    <Ionicons
                      name={expanded ? 'chevron-up' : 'chevron-down'}
                      size={16}
                      color={COLORS.textLight}
                    />
                  </View>
                </View>
                <Text style={styles.msg}>{ev.message}</Text>
                {expanded && (
                  <View style={styles.jsonBox}>
                    <Text style={styles.jsonText}>
                      {JSON.stringify(ev.payload || {}, null, 2)}
                    </Text>
                  </View>
                )}
              </Pressable>
            );
          }}
          ListEmptyComponent={
            <View style={styles.center}>
              <Text style={styles.emptyText}>Chưa ghi nhận sự kiện nào trong mục này</Text>
            </View>
          }
        />
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: COLORS.bg },
  filterBar: {
    flexDirection: 'row',
    gap: 6,
    padding: 12,
    backgroundColor: COLORS.card,
    borderBottomWidth: 1,
    borderBottomColor: COLORS.border,
  },
  chip: {
    flex: 1,
    paddingVertical: 7,
    borderRadius: 10,
    backgroundColor: COLORS.bg,
    alignItems: 'center',
  },
  chipActive: { backgroundColor: COLORS.secondary },
  chipText: { fontSize: 11, fontWeight: '700', color: COLORS.textMuted },
  chipTextActive: { color: '#fff' },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 24 },
  emptyText: { color: COLORS.textMuted, fontSize: 13 },
  listContent: { padding: 14, gap: 10, flexGrow: 1 },
  card: {
    backgroundColor: COLORS.card,
    borderRadius: 14,
    padding: 13,
    gap: 6,
    borderWidth: 1,
    borderColor: COLORS.border,
  },
  rowBetween: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 8 },
  typePill: { paddingHorizontal: 8, paddingVertical: 3, borderRadius: 6 },
  typeText: { fontSize: 11, fontWeight: '800' },
  time: { fontSize: 10, color: COLORS.textLight },
  msg: { fontSize: 13, fontWeight: '700', color: COLORS.text },
  jsonBox: {
    backgroundColor: '#111827',
    borderRadius: 10,
    padding: 10,
    marginTop: 4,
  },
  jsonText: { color: '#6EE7B7', fontSize: 11, fontFamily: 'monospace' },
});
