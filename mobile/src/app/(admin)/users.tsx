import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  FlatList,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Switch,
  Text,
  TextInput,
  View,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { COLORS, formatTime, ROLE_LABELS } from '@/constants/foodTheme';
import { useAuth } from '@/context/AuthContext';
import { api } from '@/lib/api';
import type { RoleProfileStatus, User, UserRole } from '@/types/api';

const ROLE_FILTERS: { key: UserRole | ''; label: string }[] = [
  { key: '', label: 'Tất cả' },
  { key: 'customer', label: 'Khách hàng' },
  { key: 'restaurant_owner', label: 'Chủ quán' },
  { key: 'shipper', label: 'Shipper' },
  { key: 'admin', label: 'Admin' },
];

export default function AdminUsersScreen() {
  const { user: me } = useAuth();
  const [search, setSearch] = useState('');
  const [role, setRole] = useState<UserRole | ''>('');
  const [users, setUsers] = useState<User[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [busyKey, setBusyKey] = useState<string | null>(null);
  const hasLoadedRef = useRef(false);

  const loadUsers = useCallback(
    async (silent = false) => {
      if (!silent) setLoading(true);
      try {
        const res = await api.listUsers({
          search: search.trim() || undefined,
          role: role || undefined,
          limit: 50,
        });
        setUsers(res.items);
        hasLoadedRef.current = true;
      } catch (err: any) {
        if (!silent) Alert.alert('Lỗi', err?.message || 'Không tải được danh sách người dùng');
      } finally {
        setLoading(false);
        setRefreshing(false);
      }
    },
    [search, role],
  );

  useEffect(() => {
    const t = setTimeout(() => void loadUsers(hasLoadedRef.current), 250);
    return () => clearTimeout(t);
  }, [loadUsers]);

  const toggleAccountActive = async (u: User, isActive: boolean) => {
    setBusyKey(`acc-${u.id}`);
    try {
      const updated = await api.setUserStatus(u.id, isActive);
      setUsers((prev) => prev.map((x) => (x.id === u.id ? updated : x)));
    } catch (err: any) {
      Alert.alert('Không thể cập nhật', err?.message || 'Vui lòng thử lại');
    } finally {
      setBusyKey(null);
    }
  };

  const toggleRoleStatus = async (u: User, targetRole: UserRole, nextStatus: RoleProfileStatus) => {
    setBusyKey(`role-${u.id}-${targetRole}`);
    try {
      const updated = await api.setUserRoleStatus(u.id, targetRole, nextStatus);
      setUsers((prev) => prev.map((x) => (x.id === u.id ? updated : x)));
    } catch (err: any) {
      Alert.alert('Không thể cập nhật vai trò', err?.message || 'Vui lòng thử lại');
    } finally {
      setBusyKey(null);
    }
  };

  return (
    <View style={styles.container}>
      <View style={styles.filterHeader}>
        <View style={styles.searchWrap}>
          <Ionicons name="search" size={16} color={COLORS.textLight} />
          <TextInput
            style={styles.searchInput}
            value={search}
            onChangeText={setSearch}
            placeholder="Tìm theo tên hoặc email..."
            placeholderTextColor={COLORS.textLight}
          />
          {search.length > 0 && (
            <Pressable onPress={() => setSearch('')}>
              <Ionicons name="close-circle" size={16} color={COLORS.textLight} />
            </Pressable>
          )}
        </View>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.chips}>
          {ROLE_FILTERS.map((f) => (
            <Pressable
              key={f.key || 'all'}
              style={[styles.chip, role === f.key && styles.chipActive]}
              onPress={() => setRole(f.key)}
            >
              <Text style={[styles.chipText, role === f.key && styles.chipTextActive]}>{f.label}</Text>
            </Pressable>
          ))}
        </ScrollView>
      </View>

      {loading && users.length === 0 ? (
        <View style={styles.center}>
          <ActivityIndicator size="large" color={COLORS.primary} />
        </View>
      ) : (
        <FlatList
          data={users}
          keyExtractor={(u) => u.id}
          contentContainerStyle={styles.listContent}
          refreshControl={
            <RefreshControl
              refreshing={refreshing}
              onRefresh={() => {
                setRefreshing(true);
                void loadUsers(true);
              }}
              tintColor={COLORS.primary}
            />
          }
          renderItem={({ item: u }) => {
            const isSelf = u.id === me?.id;
            const profiles =
              u.roleProfiles && u.roleProfiles.length > 0
                ? u.roleProfiles
                : [{ id: u.id, role: u.role, status: u.isActive === false ? 'suspended' : 'active' } as const];

            return (
              <View style={styles.card}>
                <View style={styles.rowBetween}>
                  <View style={{ flex: 1 }}>
                    <Text style={styles.name}>{u.fullName}</Text>
                    <Text style={styles.email}>{u.email}</Text>
                    {!!u.phone && <Text style={styles.meta}>📞 {u.phone}</Text>}
                    {!!u.createdAt && <Text style={styles.meta}>{formatTime(u.createdAt)}</Text>}
                  </View>
                  <View style={{ alignItems: 'center' }}>
                    <Switch
                      value={u.isActive !== false}
                      disabled={isSelf || busyKey === `acc-${u.id}`}
                      onValueChange={(val) => void toggleAccountActive(u, val)}
                      trackColor={{ false: COLORS.border, true: COLORS.successSoft }}
                      thumbColor={u.isActive !== false ? COLORS.success : '#9CA3AF'}
                    />
                    <Text style={styles.switchLbl}>{u.isActive !== false ? 'Hoạt động' : 'Khoá'}</Text>
                  </View>
                </View>

                <View style={styles.rolesWrap}>
                  {profiles.map((rp) => {
                    const active = rp.status === 'active';
                    const lockOwnAdmin = isSelf && rp.role === 'admin';
                    return (
                      <Pressable
                        key={rp.role}
                        disabled={lockOwnAdmin || busyKey === `role-${u.id}-${rp.role}`}
                        style={[
                          styles.roleToggleChip,
                          active ? styles.roleChipOn : styles.roleChipOff,
                          lockOwnAdmin && { opacity: 0.45 },
                        ]}
                        onPress={() =>
                          void toggleRoleStatus(u, rp.role, active ? 'suspended' : 'active')
                        }
                      >
                        <Text
                          style={[
                            styles.roleChipTxt,
                            { color: active ? COLORS.success : COLORS.danger },
                          ]}
                        >
                          {ROLE_LABELS[rp.role] || rp.role}: {active ? 'Bật' : 'Khoá'}
                        </Text>
                      </Pressable>
                    );
                  })}
                </View>
              </View>
            );
          }}
          ListEmptyComponent={
            <View style={styles.center}>
              <Text style={styles.emptyText}>Không tìm thấy người dùng nào</Text>
            </View>
          }
        />
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: COLORS.bg },
  filterHeader: {
    backgroundColor: COLORS.card,
    padding: 12,
    gap: 10,
    borderBottomWidth: 1,
    borderBottomColor: COLORS.border,
  },
  searchWrap: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: COLORS.bg,
    borderRadius: 12,
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderWidth: 1,
    borderColor: COLORS.border,
  },
  searchInput: { flex: 1, fontSize: 14, color: COLORS.text },
  chips: { gap: 6 },
  chip: {
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 999,
    backgroundColor: COLORS.bg,
    borderWidth: 1,
    borderColor: COLORS.border,
  },
  chipActive: { backgroundColor: COLORS.primary, borderColor: COLORS.primary },
  chipText: { fontSize: 12, fontWeight: '700', color: COLORS.textMuted },
  chipTextActive: { color: '#fff' },
  listContent: { padding: 16, gap: 12, flexGrow: 1 },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 24 },
  emptyText: { color: COLORS.textMuted, fontSize: 13 },
  card: {
    backgroundColor: COLORS.card,
    borderRadius: 16,
    padding: 14,
    gap: 10,
    borderWidth: 1,
    borderColor: COLORS.border,
  },
  rowBetween: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-start', gap: 10 },
  name: { fontSize: 15, fontWeight: '800', color: COLORS.text },
  email: { fontSize: 12, color: COLORS.textMuted, marginTop: 1 },
  meta: { fontSize: 11, color: COLORS.textLight, marginTop: 2 },
  switchLbl: { fontSize: 10, fontWeight: '700', color: COLORS.textMuted },
  rolesWrap: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  roleToggleChip: {
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 8,
    borderWidth: 1,
  },
  roleChipOn: { backgroundColor: COLORS.successSoft, borderColor: '#A7F3D0' },
  roleChipOff: { backgroundColor: COLORS.dangerSoft, borderColor: '#FECACA' },
  roleChipTxt: { fontSize: 11, fontWeight: '800' },
});
