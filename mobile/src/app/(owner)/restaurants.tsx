import React, { useCallback, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Modal,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Switch,
  Text,
  TextInput,
  View,
} from 'react-native';
import { useFocusEffect } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { COLORS, formatVnd } from '@/constants/foodTheme';
import { api } from '@/lib/api';
import type { MenuItem, Restaurant } from '@/types/api';

export default function OwnerRestaurantsScreen() {
  const [restaurants, setRestaurants] = useState<Restaurant[]>([]);
  const [menus, setMenus] = useState<Record<string, MenuItem[]>>({});
  const [expandedId, setExpandedId] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);

  // Add dish modal
  const [addingForId, setAddingForId] = useState<string | null>(null);
  const [dishName, setDishName] = useState('');
  const [dishPrice, setDishPrice] = useState('');
  const [dishCategory, setDishCategory] = useState('Món chính');
  const [savingDish, setSavingDish] = useState(false);

  const loadRestaurants = useCallback(async (silent = false) => {
    if (!silent) setLoading(true);
    try {
      const list = await api.myRestaurants();
      setRestaurants(list);
      if (list.length > 0 && !expandedId) {
        const firstId = list[0].id;
        setExpandedId(firstId);
        const firstMenu = await api.getRestaurantMenu(firstId);
        setMenus((prev) => ({ ...prev, [firstId]: firstMenu }));
      }
    } catch (err: any) {
      if (!silent) Alert.alert('Lỗi', err?.message || 'Không tải được danh sách nhà hàng');
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, [expandedId]);

  useFocusEffect(
    useCallback(() => {
      void loadRestaurants(restaurants.length > 0);
    }, [loadRestaurants, restaurants.length]),
  );

  const toggleExpand = async (restId: string) => {
    if (expandedId === restId) {
      setExpandedId(null);
      return;
    }
    setExpandedId(restId);
    try {
      const m = await api.getRestaurantMenu(restId);
      setMenus((prev) => ({ ...prev, [restId]: m }));
    } catch {
      /* ignore */
    }
  };

  const handleToggleOpen = async (rest: Restaurant, isOpen: boolean) => {
    try {
      const updated = await api.toggleRestaurantOpen(rest.id, isOpen);
      setRestaurants((prev) => prev.map((r) => (r.id === rest.id ? updated : r)));
    } catch (err: any) {
      Alert.alert('Lỗi', err?.message || 'Không thể cập nhật trạng thái mở cửa');
    }
  };

  const handleToggleItem = async (restId: string, item: MenuItem, isAvailable: boolean) => {
    try {
      const updated = await api.toggleMenuItemAvailability(item.id, isAvailable);
      setMenus((prev) => ({
        ...prev,
        [restId]: (prev[restId] || []).map((m) => (m.id === item.id ? updated : m)),
      }));
    } catch (err: any) {
      Alert.alert('Lỗi', err?.message || 'Không thể cập nhật món');
    }
  };

  const handleAddDish = async () => {
    if (!addingForId) return;
    const price = parseInt(dishPrice, 10);
    if (!dishName.trim() || !Number.isInteger(price) || price < 0) {
      Alert.alert('Dữ liệu chưa hợp lệ', 'Nhập tên món và giá hợp lệ (VNĐ).');
      return;
    }
    setSavingDish(true);
    try {
      const created = await api.addMenuItem(addingForId, {
        name: dishName.trim(),
        price,
        category: dishCategory.trim() || 'Món chính',
      });
      setMenus((prev) => ({
        ...prev,
        [addingForId]: [...(prev[addingForId] || []), created],
      }));
      setDishName('');
      setDishPrice('');
      setAddingForId(null);
    } catch (err: any) {
      Alert.alert('Không thể thêm món', err?.message || 'Vui lòng thử lại');
    } finally {
      setSavingDish(false);
    }
  };

  if (loading && restaurants.length === 0) {
    return (
      <View style={styles.center}>
        <ActivityIndicator size="large" color={COLORS.primary} />
      </View>
    );
  }

  return (
    <ScrollView
      style={styles.container}
      contentContainerStyle={styles.content}
      refreshControl={
        <RefreshControl
          refreshing={refreshing}
          onRefresh={() => {
            setRefreshing(true);
            void loadRestaurants(true);
          }}
          tintColor={COLORS.primary}
        />
      }
    >
      {restaurants.map((rest) => {
        const expanded = expandedId === rest.id;
        const menuItems = menus[rest.id] || [];
        return (
          <View key={rest.id} style={styles.card}>
            <Pressable style={styles.cardHeader} onPress={() => toggleExpand(rest.id)}>
              <View style={{ flex: 1 }}>
                <Text style={styles.restName}>{rest.name}</Text>
                <Text style={styles.restAddress}>{rest.address}</Text>
              </View>
              <View style={styles.switchCol}>
                <Switch
                  value={rest.isOpen}
                  onValueChange={(val) => handleToggleOpen(rest, val)}
                  trackColor={{ false: COLORS.border, true: COLORS.primarySoft }}
                  thumbColor={rest.isOpen ? COLORS.primary : '#9CA3AF'}
                />
                <Text style={styles.switchLabel}>{rest.isOpen ? 'Đang mở' : 'Đóng'}</Text>
              </View>
            </Pressable>

            {expanded && (
              <View style={styles.menuBox}>
                <View style={styles.menuHeader}>
                  <Text style={styles.menuTitle}>Thực đơn ({menuItems.length} món)</Text>
                  <Pressable
                    style={styles.addChip}
                    onPress={() => setAddingForId(rest.id)}
                  >
                    <Ionicons name="add" size={16} color={COLORS.primary} />
                    <Text style={styles.addChipText}>Thêm món</Text>
                  </Pressable>
                </View>

                {menuItems.map((item) => (
                  <View key={item.id} style={styles.dishRow}>
                    <View style={{ flex: 1 }}>
                      <Text style={styles.dishName}>{item.name}</Text>
                      <Text style={styles.dishMeta}>
                        {formatVnd(item.price)} · {item.category || 'Khác'}
                      </Text>
                    </View>
                    <Switch
                      value={item.isAvailable}
                      onValueChange={(val) => handleToggleItem(rest.id, item, val)}
                      trackColor={{ false: COLORS.border, true: COLORS.successSoft }}
                      thumbColor={item.isAvailable ? COLORS.success : '#9CA3AF'}
                    />
                  </View>
                ))}
              </View>
            )}
          </View>
        );
      })}

      <Modal
        visible={!!addingForId}
        transparent
        animationType="fade"
        onRequestClose={() => setAddingForId(null)}
      >
        <View style={styles.backdrop}>
          <View style={styles.modalCard}>
            <Text style={styles.modalTitle}>Thêm món mới</Text>
            <TextInput
              style={styles.input}
              value={dishName}
              onChangeText={setDishName}
              placeholder="Tên món (vd: Phở gầu đặc biệt)"
              placeholderTextColor={COLORS.textLight}
            />
            <TextInput
              style={styles.input}
              value={dishPrice}
              onChangeText={setDishPrice}
              keyboardType="number-pad"
              placeholder="Giá bán VNĐ (vd: 65000)"
              placeholderTextColor={COLORS.textLight}
            />
            <TextInput
              style={styles.input}
              value={dishCategory}
              onChangeText={setDishCategory}
              placeholder="Danh mục (vd: Phở, Đồ uống)"
              placeholderTextColor={COLORS.textLight}
            />
            <View style={styles.modalActions}>
              <Pressable
                style={[styles.modalBtn, { backgroundColor: COLORS.bg }]}
                onPress={() => setAddingForId(null)}
              >
                <Text style={{ color: COLORS.textMuted, fontWeight: '700' }}>Huỷ</Text>
              </Pressable>
              <Pressable
                style={[styles.modalBtn, { backgroundColor: COLORS.primary }]}
                onPress={handleAddDish}
                disabled={savingDish}
              >
                {savingDish ? (
                  <ActivityIndicator color="#fff" size="small" />
                ) : (
                  <Text style={{ color: '#fff', fontWeight: '800' }}>Lưu món</Text>
                )}
              </Pressable>
            </View>
          </View>
        </View>
      </Modal>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: COLORS.bg },
  content: { padding: 16, gap: 14, paddingBottom: 36 },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  card: {
    backgroundColor: COLORS.card,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: COLORS.border,
    overflow: 'hidden',
  },
  cardHeader: {
    padding: 14,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  restName: { fontSize: 16, fontWeight: '800', color: COLORS.text },
  restAddress: { fontSize: 12, color: COLORS.textMuted, marginTop: 2 },
  switchCol: { alignItems: 'center' },
  switchLabel: { fontSize: 10, fontWeight: '700', color: COLORS.textMuted },
  menuBox: {
    borderTopWidth: 1,
    borderTopColor: COLORS.border,
    padding: 14,
    gap: 10,
    backgroundColor: '#FAFAFB',
  },
  menuHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  menuTitle: { fontSize: 13, fontWeight: '800', color: COLORS.text },
  addChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: COLORS.primarySoft,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 10,
  },
  addChipText: { color: COLORS.primary, fontWeight: '800', fontSize: 12 },
  dishRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    backgroundColor: COLORS.card,
    padding: 10,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: COLORS.border,
  },
  dishName: { fontSize: 14, fontWeight: '700', color: COLORS.text },
  dishMeta: { fontSize: 12, color: COLORS.textMuted, marginTop: 2 },
  backdrop: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.45)',
    justifyContent: 'center',
    padding: 20,
  },
  modalCard: { backgroundColor: COLORS.card, borderRadius: 20, padding: 20, gap: 12 },
  modalTitle: { fontSize: 17, fontWeight: '900', color: COLORS.text },
  input: {
    borderWidth: 1,
    borderColor: COLORS.border,
    borderRadius: 12,
    paddingHorizontal: 14,
    paddingVertical: 11,
    fontSize: 14,
    color: COLORS.text,
    backgroundColor: COLORS.bg,
  },
  modalActions: { flexDirection: 'row', justifyContent: 'flex-end', gap: 10, marginTop: 4 },
  modalBtn: { paddingHorizontal: 18, paddingVertical: 11, borderRadius: 12, minWidth: 90, alignItems: 'center' },
});
