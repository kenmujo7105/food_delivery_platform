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
import { MapAddressPickerModal } from '@/components/MapAddressPickerModal';
import { StatusBadge } from '@/components/StatusBadge';
import { COLORS, formatVnd, RESTAURANT_STATUS_META } from '@/constants/foodTheme';
import { api } from '@/lib/api';
import { buildGoogleMapsPlaceUrl, openGoogleMapsUrl } from '@/lib/maps';
import type { MapAddressInput, MenuItem, Restaurant } from '@/types/api';

export default function OwnerRestaurantsScreen() {
  const [restaurants, setRestaurants] = useState<Restaurant[]>([]);
  const [menus, setMenus] = useState<Record<string, MenuItem[]>>({});
  const [expandedId, setExpandedId] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);

  // Add / edit dish modal
  const [addingForId, setAddingForId] = useState<string | null>(null);
  const [editingDish, setEditingDish] = useState<MenuItem | null>(null);
  const [dishName, setDishName] = useState('');
  const [dishPrice, setDishPrice] = useState('');
  const [dishCategory, setDishCategory] = useState('Món chính');
  const [dishDesc, setDishDesc] = useState('');
  const [savingDish, setSavingDish] = useState(false);

  // Create / edit restaurant modal
  const [restModalVisible, setRestModalVisible] = useState(false);
  const [editingRest, setEditingRest] = useState<Restaurant | null>(null);
  const [restName, setRestName] = useState('');
  const [restDesc, setRestDesc] = useState('');
  const [restCuisines, setRestCuisines] = useState('');
  const [restPhone, setRestPhone] = useState('');
  const [restFee, setRestFee] = useState('15000');
  const [restMinOrder, setRestMinOrder] = useState('0');
  const [restEstMin, setRestEstMin] = useState('25');
  const [restMapAddr, setRestMapAddr] = useState<MapAddressInput | null>(null);
  const [restMapModal, setRestMapModal] = useState(false);
  const [savingRest, setSavingRest] = useState(false);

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

  const openAddDish = (restId: string) => {
    setEditingDish(null);
    setAddingForId(restId);
    setDishName('');
    setDishPrice('');
    setDishCategory('Món chính');
    setDishDesc('');
  };

  const openEditDish = (restId: string, item: MenuItem) => {
    setEditingDish(item);
    setAddingForId(restId);
    setDishName(item.name);
    setDishPrice(String(item.price));
    setDishCategory(item.category || 'Món chính');
    setDishDesc(item.description || '');
  };

  const handleSaveDish = async () => {
    if (!addingForId) return;
    const price = parseInt(dishPrice, 10);
    if (!dishName.trim() || !Number.isInteger(price) || price < 0) {
      Alert.alert('Dữ liệu chưa hợp lệ', 'Nhập tên món và giá hợp lệ (VNĐ).');
      return;
    }
    setSavingDish(true);
    try {
      const payload = {
        name: dishName.trim(),
        price,
        category: dishCategory.trim() || 'Món chính',
        description: dishDesc.trim() || undefined,
      };
      if (editingDish) {
        const updated = await api.updateMenuItem(editingDish.id, payload);
        setMenus((prev) => ({
          ...prev,
          [addingForId]: (prev[addingForId] || []).map((m) => (m.id === updated.id ? updated : m)),
        }));
      } else {
        const created = await api.addMenuItem(addingForId, payload);
        setMenus((prev) => ({
          ...prev,
          [addingForId]: [...(prev[addingForId] || []), created],
        }));
      }
      setDishName('');
      setDishPrice('');
      setDishDesc('');
      setEditingDish(null);
      setAddingForId(null);
    } catch (err: any) {
      Alert.alert('Không thể lưu món', err?.message || 'Vui lòng thử lại');
    } finally {
      setSavingDish(false);
    }
  };

  const handleDeleteDish = (restId: string, item: MenuItem) => {
    Alert.alert('Xoá món ăn?', `Bạn chắc chắn muốn xoá "${item.name}" khỏi thực đơn?`, [
      { text: 'Huỷ', style: 'cancel' },
      {
        text: 'Xoá món',
        style: 'destructive',
        onPress: async () => {
          try {
            await api.deleteMenuItem(item.id);
            setMenus((prev) => ({
              ...prev,
              [restId]: (prev[restId] || []).filter((m) => m.id !== item.id),
            }));
          } catch (err: any) {
            Alert.alert('Không thể xoá món', err?.message || 'Vui lòng thử lại');
          }
        },
      },
    ]);
  };

  const openCreateRestaurant = () => {
    setEditingRest(null);
    setRestName('');
    setRestDesc('');
    setRestCuisines('');
    setRestPhone('');
    setRestFee('15000');
    setRestMinOrder('0');
    setRestEstMin('25');
    setRestMapAddr(null);
    setRestModalVisible(true);
  };

  const openEditRestaurant = (r: Restaurant) => {
    setEditingRest(r);
    setRestName(r.name);
    setRestDesc(r.description || '');
    setRestCuisines((r.cuisines || []).join(', '));
    setRestPhone(r.phone || '');
    setRestFee(String(r.deliveryFee ?? 15000));
    setRestMinOrder(String(r.minOrder ?? 0));
    setRestEstMin(String(r.estimatedDeliveryMinutes ?? 25));
    setRestMapAddr(
      typeof r.latitude === 'number' && typeof r.longitude === 'number'
        ? {
            label: 'Cửa hàng',
            formattedAddress: r.address,
            latitude: r.latitude,
            longitude: r.longitude,
            placeId: r.placeId || null,
          }
        : null,
    );
    setRestModalVisible(true);
  };

  const handleSaveRestaurant = async () => {
    if (restName.trim().length < 2) {
      Alert.alert('Thiếu tên quán', 'Tên nhà hàng phải tối thiểu 2 ký tự.');
      return;
    }
    if (!restMapAddr || restMapAddr.formattedAddress.trim().length < 5) {
      Alert.alert('Bắt buộc chọn vị trí', 'Vui lòng chọn địa chỉ nhà hàng trên bản đồ.');
      return;
    }
    setSavingRest(true);
    try {
      const cuisines = restCuisines
        .split(',')
        .map((c) => c.trim())
        .filter(Boolean);
      const parsedFee = parseInt(restFee, 10);
      const parsedMin = parseInt(restMinOrder, 10);
      const parsedEst = parseInt(restEstMin, 10);
      const payload = {
        name: restName.trim(),
        description: restDesc.trim() || undefined,
        cuisines: cuisines.length > 0 ? cuisines : undefined,
        address: restMapAddr.formattedAddress.trim(),
        latitude: restMapAddr.latitude,
        longitude: restMapAddr.longitude,
        placeId: restMapAddr.placeId || null,
        phone: restPhone.trim() || undefined,
        deliveryFee: Number.isNaN(parsedFee) ? 15000 : Math.max(0, parsedFee),
        minOrder: Number.isNaN(parsedMin) ? 0 : Math.max(0, parsedMin),
        estimatedDeliveryMinutes: Math.min(180, Math.max(5, Number.isNaN(parsedEst) ? 25 : parsedEst)),
      };
      if (editingRest) {
        await api.updateRestaurant(editingRest.id, payload);
      } else {
        await api.createRestaurant(payload);
      }
      setRestModalVisible(false);
      await loadRestaurants(true);
      Alert.alert(
        'Thành công',
        editingRest
          ? 'Đã cập nhật thông tin & vị trí nhà hàng.'
          : 'Đã gửi đăng ký quán mới! Chờ Admin phê duyệt.',
      );
    } catch (err: any) {
      Alert.alert('Không thể lưu nhà hàng', err?.message || 'Vui lòng thử lại');
    } finally {
      setSavingRest(false);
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
      <Pressable style={styles.createRestBtn} onPress={openCreateRestaurant}>
        <Ionicons name="add-circle-outline" size={18} color="#fff" />
        <Text style={styles.createRestBtnText}>Đăng ký nhà hàng mới</Text>
      </Pressable>

      {restaurants.map((rest) => {
        const expanded = expandedId === rest.id;
        const menuItems = menus[rest.id] || [];
        const stMeta = RESTAURANT_STATUS_META[rest.status] || RESTAURANT_STATUS_META.pending;
        return (
          <View key={rest.id} style={styles.card}>
            <Pressable style={styles.cardHeader} onPress={() => toggleExpand(rest.id)}>
              <View style={{ flex: 1 }}>
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
                  <Text style={styles.restName}>{rest.name}</Text>
                  <StatusBadge label={stMeta.label} color={stMeta.color} bg={stMeta.bg} />
                </View>
                <Text style={styles.restAddress}>{rest.address}</Text>
                <View style={styles.restActionRow}>
                  <Pressable
                    onPress={() =>
                      void openGoogleMapsUrl(
                        buildGoogleMapsPlaceUrl({
                          lat: rest.latitude,
                          lng: rest.longitude,
                          address: rest.address,
                        }),
                      )
                    }
                  >
                    <Text style={styles.mapLink}>Xem trên Google Maps</Text>
                  </Pressable>
                  <Text style={{ color: COLORS.textLight }}>·</Text>
                  <Pressable onPress={() => openEditRestaurant(rest)}>
                    <Text style={styles.mapLink}>Sửa quán / Đổi vị trí</Text>
                  </Pressable>
                </View>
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
                    onPress={() => openAddDish(rest.id)}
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
                    <Pressable
                      style={styles.dishIconBtn}
                      onPress={() => openEditDish(rest.id, item)}
                      hitSlop={6}
                    >
                      <Ionicons name="create-outline" size={17} color={COLORS.textMuted} />
                    </Pressable>
                    <Pressable
                      style={styles.dishIconBtn}
                      onPress={() => handleDeleteDish(rest.id, item)}
                      hitSlop={6}
                    >
                      <Ionicons name="trash-outline" size={17} color={COLORS.danger} />
                    </Pressable>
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
            <Text style={styles.modalTitle}>
              {editingDish ? `Sửa món: ${editingDish.name}` : 'Thêm món mới'}
            </Text>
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
            <TextInput
              style={styles.input}
              value={dishDesc}
              onChangeText={setDishDesc}
              placeholder="Mô tả món (tuỳ chọn)"
              placeholderTextColor={COLORS.textLight}
            />
            <View style={styles.modalActions}>
              <Pressable
                style={[styles.modalBtn, { backgroundColor: COLORS.bg }]}
                onPress={() => {
                  setEditingDish(null);
                  setAddingForId(null);
                }}
              >
                <Text style={{ color: COLORS.textMuted, fontWeight: '700' }}>Huỷ</Text>
              </Pressable>
              <Pressable
                style={[styles.modalBtn, { backgroundColor: COLORS.primary }]}
                onPress={handleSaveDish}
                disabled={savingDish}
              >
                {savingDish ? (
                  <ActivityIndicator color="#fff" size="small" />
                ) : (
                  <Text style={{ color: '#fff', fontWeight: '800' }}>
                    {editingDish ? 'Lưu thay đổi' : 'Lưu món'}
                  </Text>
                )}
              </Pressable>
            </View>
          </View>
        </View>
      </Modal>
      <Modal
        visible={restModalVisible}
        transparent
        animationType="fade"
        onRequestClose={() => setRestModalVisible(false)}
      >
        <View style={styles.backdrop}>
          <ScrollView contentContainerStyle={{ flexGrow: 1, justifyContent: 'center' }}>
            <View style={styles.modalCard}>
              <Text style={styles.modalTitle}>
                {editingRest ? `Sửa quán: ${editingRest.name}` : 'Đăng ký nhà hàng mới'}
              </Text>
              <TextInput
                style={styles.input}
                value={restName}
                onChangeText={setRestName}
                placeholder="Tên nhà hàng *"
                placeholderTextColor={COLORS.textLight}
              />
              <TextInput
                style={styles.input}
                value={restDesc}
                onChangeText={setRestDesc}
                placeholder="Mô tả ngắn về nhà hàng (tuỳ chọn)"
                placeholderTextColor={COLORS.textLight}
              />
              <TextInput
                style={styles.input}
                value={restCuisines}
                onChangeText={setRestCuisines}
                placeholder="Ẩm thực (phân cách dấu phẩy, vd: Phở, Bún)"
                placeholderTextColor={COLORS.textLight}
              />
              <Pressable style={styles.mapPickerBtn} onPress={() => setRestMapModal(true)}>
                <Ionicons
                  name={restMapAddr ? 'checkmark-circle' : 'map-outline'}
                  size={18}
                  color={restMapAddr ? COLORS.success : COLORS.primary}
                />
                <Text style={styles.mapPickerText} numberOfLines={2}>
                  {restMapAddr
                    ? restMapAddr.formattedAddress
                    : 'Chọn vị trí quán trên bản đồ *'}
                </Text>
              </Pressable>
              <TextInput
                style={styles.input}
                value={restPhone}
                onChangeText={setRestPhone}
                keyboardType="phone-pad"
                placeholder="Số điện thoại quán (tuỳ chọn)"
                placeholderTextColor={COLORS.textLight}
              />
              <View style={{ flexDirection: 'row', gap: 8 }}>
                <TextInput
                  style={[styles.input, { flex: 1 }]}
                  value={restFee}
                  onChangeText={setRestFee}
                  keyboardType="number-pad"
                  placeholder="Phí ship (VNĐ)"
                  placeholderTextColor={COLORS.textLight}
                />
                <TextInput
                  style={[styles.input, { flex: 1 }]}
                  value={restMinOrder}
                  onChangeText={setRestMinOrder}
                  keyboardType="number-pad"
                  placeholder="Đơn tối thiểu"
                  placeholderTextColor={COLORS.textLight}
                />
              </View>
              <TextInput
                style={styles.input}
                value={restEstMin}
                onChangeText={setRestEstMin}
                keyboardType="number-pad"
                placeholder="Thời gian giao dự kiến (phút, vd: 25)"
                placeholderTextColor={COLORS.textLight}
              />
              <View style={styles.modalActions}>
                <Pressable
                  style={[styles.modalBtn, { backgroundColor: COLORS.bg }]}
                  onPress={() => setRestModalVisible(false)}
                >
                  <Text style={{ color: COLORS.textMuted, fontWeight: '700' }}>Huỷ</Text>
                </Pressable>
                <Pressable
                  style={[styles.modalBtn, { backgroundColor: COLORS.primary }]}
                  onPress={handleSaveRestaurant}
                  disabled={savingRest}
                >
                  {savingRest ? (
                    <ActivityIndicator color="#fff" size="small" />
                  ) : (
                    <Text style={{ color: '#fff', fontWeight: '800' }}>Lưu quán</Text>
                  )}
                </Pressable>
              </View>
            </View>
          </ScrollView>
        </View>
      </Modal>

      <MapAddressPickerModal
        visible={restMapModal}
        initialValue={restMapAddr}
        title="Chọn vị trí nhà hàng"
        showLabel={false}
        showDetail={false}
        defaultLabel="Cửa hàng"
        onClose={() => setRestMapModal(false)}
        onConfirm={(picked) => {
          setRestMapAddr(picked);
          setRestMapModal(false);
        }}
      />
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
  dishIconBtn: {
    width: 32,
    height: 32,
    borderRadius: 8,
    backgroundColor: COLORS.bg,
    alignItems: 'center',
    justifyContent: 'center',
  },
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
  createRestBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    backgroundColor: COLORS.primary,
    paddingVertical: 12,
    borderRadius: 14,
  },
  createRestBtnText: { color: '#fff', fontSize: 14, fontWeight: '800' },
  restActionRow: { flexDirection: 'row', alignItems: 'center', gap: 8, marginTop: 6 },
  mapLink: { fontSize: 12, fontWeight: '700', color: COLORS.primary },
  mapPickerBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    borderWidth: 1,
    borderColor: COLORS.border,
    borderRadius: 12,
    padding: 12,
    backgroundColor: COLORS.bg,
  },
  mapPickerText: { flex: 1, fontSize: 13, color: COLORS.text, fontWeight: '600' },
});
