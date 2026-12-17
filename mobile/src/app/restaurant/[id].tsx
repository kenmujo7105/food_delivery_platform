import React, { useEffect, useMemo, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Image,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { COLORS, formatVnd, resolveRestaurantMedia } from '@/constants/foodTheme';
import { api } from '@/lib/api';
import { useAuth } from '@/context/AuthContext';
import { useCart } from '@/context/CartContext';
import type { MenuItem, Restaurant } from '@/types/api';

export default function RestaurantDetailScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const router = useRouter();
  const { user } = useAuth();
  const { restaurant: cartRest, addItem, decrementItem, getQuantity, totalItems, subtotal, total } = useCart();

  const [restaurant, setRestaurant] = useState<Restaurant | null>(null);
  const [menu, setMenu] = useState<MenuItem[]>([]);
  const [activeCategory, setActiveCategory] = useState<string>('Tất cả');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!id) return;
    let mounted = true;
    (async () => {
      setLoading(true);
      setError(null);
      try {
        const [r, m] = await Promise.all([api.getRestaurant(id), api.getRestaurantMenu(id)]);
        if (mounted) {
          setRestaurant(r);
          setMenu(m);
        }
      } catch (err: any) {
        if (mounted) setError(err?.message || 'Không tải được thông tin nhà hàng');
      } finally {
        if (mounted) setLoading(false);
      }
    })();
    return () => {
      mounted = false;
    };
  }, [id]);

  const grouped = useMemo(() => {
    const map = new Map<string, MenuItem[]>();
    for (const item of menu) {
      const cat = item.category || 'Thực đơn';
      map.set(cat, [...(map.get(cat) || []), item]);
    }
    return Array.from(map.entries());
  }, [menu]);

  const categories = useMemo(() => ['Tất cả', ...grouped.map(([c]) => c)], [grouped]);
  const visibleGroups =
    activeCategory === 'Tất cả' ? grouped : grouped.filter(([c]) => c === activeCategory);

  const handleAdd = (item: MenuItem) => {
    if (!restaurant) return;
    if (!user) {
      Alert.alert(
        'Yêu cầu đăng nhập',
        'Vui lòng đăng nhập tài khoản Khách hàng để chọn món và lưu vào giỏ hàng.',
        [
          { text: 'Để sau', style: 'cancel' },
          { text: 'Đăng nhập', onPress: () => router.push('/(auth)/login') },
        ],
      );
      return;
    }
    if (user.role !== 'customer') {
      Alert.alert('Không thể đặt món', 'Chỉ tài khoản Khách hàng mới có thể chọn món vào giỏ hàng.');
      return;
    }
    if (!restaurant.isOpen) {
      Alert.alert('Quán tạm đóng', 'Nhà hàng hiện đang tạm đóng cửa.');
      return;
    }
    if (cartRest && cartRest.id !== restaurant.id && totalItems > 0) {
      Alert.alert(
        'Đổi nhà hàng?',
        `Giỏ hàng hiện có món từ "${cartRest.name}". Thêm món từ "${restaurant.name}" sẽ thay thế giỏ cũ.`,
        [
          { text: 'Giữ giỏ cũ', style: 'cancel' },
          { text: 'Đổi quán', style: 'destructive', onPress: () => addItem(restaurant, item) },
        ],
      );
      return;
    }
    addItem(restaurant, item);
  };

  if (loading) {
    return (
      <View style={styles.center}>
        <ActivityIndicator size="large" color={COLORS.primary} />
      </View>
    );
  }

  if (error || !restaurant) {
    return (
      <View style={styles.center}>
        <Text style={styles.errorText}>{error || 'Không tìm thấy nhà hàng'}</Text>
      </View>
    );
  }

  const media = resolveRestaurantMedia(restaurant.imageUrl, restaurant.name);
  const showingThisCart = user?.role === 'customer' && cartRest?.id === restaurant.id && totalItems > 0;
  const minOrder = restaurant.minOrder ?? 0;
  const belowMin = showingThisCart && minOrder > 0 && subtotal < minOrder;

  return (
    <View style={{ flex: 1, backgroundColor: COLORS.bg }}>
      <ScrollView contentContainerStyle={[styles.content, showingThisCart && { paddingBottom: belowMin ? 136 : 100 }]}>
        <View style={[styles.heroWrap, { backgroundColor: media.accent }]}>
          <Image source={{ uri: media.url }} style={styles.heroImg} resizeMode="cover" />
        </View>

        <View style={styles.infoCard}>
          <View style={styles.titleRow}>
            <Text style={styles.name}>{restaurant.name}</Text>
            <View
              style={[
                styles.openPill,
                { backgroundColor: restaurant.isOpen ? COLORS.successSoft : COLORS.dangerSoft },
              ]}
            >
              <Text
                style={{
                  fontSize: 12,
                  fontWeight: '700',
                  color: restaurant.isOpen ? COLORS.success : COLORS.danger,
                }}
              >
                {restaurant.isOpen ? 'Đang mở' : 'Đóng cửa'}
              </Text>
            </View>
          </View>
          {!!restaurant.description && <Text style={styles.desc}>{restaurant.description}</Text>}

          <View style={styles.metaGrid}>
            <View style={styles.metaItem}>
              <Ionicons name="star" size={15} color="#F59E0B" />
              <Text style={styles.metaText}>
                {restaurant.rating?.toFixed(1)} ({restaurant.ratingCount})
              </Text>
            </View>
            <View style={styles.metaItem}>
              <Ionicons name="time-outline" size={15} color={COLORS.textMuted} />
              <Text style={styles.metaText}>{restaurant.estimatedDeliveryMinutes} phút</Text>
            </View>
            <View style={styles.metaItem}>
              <Ionicons name="bicycle-outline" size={15} color={COLORS.primary} />
              <Text style={[styles.metaText, { color: COLORS.primary, fontWeight: '700' }]}>
                Ship {formatVnd(restaurant.deliveryFee)}
              </Text>
            </View>
            {minOrder > 0 && (
              <View style={styles.metaItem}>
                <Ionicons name="bag-handle-outline" size={15} color={COLORS.textMuted} />
                <Text style={styles.metaText}>Tối thiểu {formatVnd(minOrder)}</Text>
              </View>
            )}
          </View>

          <View style={styles.addressRow}>
            <Ionicons name="location-outline" size={15} color={COLORS.textMuted} />
            <Text style={styles.addressText}>{restaurant.address}</Text>
          </View>
        </View>

        {categories.length > 2 && (
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={styles.catChips}
          >
            {categories.map((cat) => {
              const active = activeCategory === cat;
              return (
                <Pressable
                  key={cat}
                  style={[styles.catChip, active && styles.catChipActive]}
                  onPress={() => setActiveCategory(cat)}
                >
                  <Text style={[styles.catChipText, active && styles.catChipTextActive]}>{cat}</Text>
                </Pressable>
              );
            })}
          </ScrollView>
        )}

        {visibleGroups.map(([category, items]) => (
          <View key={category} style={styles.categorySection}>
            <Text style={styles.categoryTitle}>{category}</Text>
            {items.map((item) => {
              const qty = cartRest?.id === restaurant.id ? getQuantity(item.id) : 0;
              return (
                <View
                  key={item.id}
                  style={[styles.menuCard, !item.isAvailable && { opacity: 0.5 }]}
                >
                  <View style={{ flex: 1, gap: 4 }}>
                    <Text style={styles.dishName}>{item.name}</Text>
                    {!!item.description && (
                      <Text style={styles.dishDesc} numberOfLines={2}>
                        {item.description}
                      </Text>
                    )}
                    <Text style={styles.dishPrice}>{formatVnd(item.price)}</Text>
                  </View>

                  {!item.isAvailable ? (
                    <View style={styles.soldOut}>
                      <Text style={styles.soldOutText}>Hết món</Text>
                    </View>
                  ) : qty === 0 ? (
                    <Pressable style={styles.addBtn} onPress={() => handleAdd(item)}>
                      <Ionicons name="add" size={20} color="#fff" />
                    </Pressable>
                  ) : (
                    <View style={styles.stepper}>
                      <Pressable
                        style={styles.stepBtn}
                        onPress={() => decrementItem(item.id)}
                      >
                        <Ionicons name="remove" size={16} color={COLORS.primary} />
                      </Pressable>
                      <Text style={styles.qtyText}>{qty}</Text>
                      <Pressable
                        style={[styles.stepBtn, styles.stepBtnAdd]}
                        onPress={() => handleAdd(item)}
                      >
                        <Ionicons name="add" size={16} color="#fff" />
                      </Pressable>
                    </View>
                  )}
                </View>
              );
            })}
          </View>
        ))}
      </ScrollView>

      {showingThisCart && (
        <View style={styles.bottomBar}>
          {belowMin && (
            <Text style={styles.minOrderWarn}>
              Cần thêm {formatVnd(minOrder - subtotal)} để đạt đơn tối thiểu ({formatVnd(minOrder)}).
            </Text>
          )}
          <Pressable
            style={[styles.checkoutBtn, belowMin && { opacity: 0.5 }]}
            disabled={belowMin}
            onPress={() => router.push('/checkout')}
          >
            <View style={styles.badge}>
              <Text style={styles.badgeText}>{totalItems}</Text>
            </View>
            <Text style={styles.checkoutLabel}>Xem giỏ & Đặt hàng</Text>
            <Text style={styles.checkoutTotal}>{formatVnd(total)}</Text>
          </Pressable>
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 24 },
  errorText: { color: COLORS.danger, fontWeight: '700' },
  content: { paddingBottom: 32 },
  heroWrap: { height: 200 },
  heroImg: { width: '100%', height: '100%' },
  infoCard: {
    backgroundColor: COLORS.card,
    margin: 16,
    marginTop: -24,
    borderRadius: 18,
    padding: 16,
    gap: 8,
    borderWidth: 1,
    borderColor: COLORS.border,
  },
  titleRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 10 },
  name: { fontSize: 20, fontWeight: '900', color: COLORS.text, flex: 1 },
  openPill: { paddingHorizontal: 10, paddingVertical: 4, borderRadius: 999 },
  desc: { fontSize: 13, color: COLORS.textMuted, lineHeight: 19 },
  metaGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 14, marginTop: 4 },
  metaItem: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  metaText: { fontSize: 13, color: COLORS.text, fontWeight: '600' },
  addressRow: { flexDirection: 'row', alignItems: 'center', gap: 6, marginTop: 2 },
  addressText: { fontSize: 12, color: COLORS.textMuted, flex: 1 },
  catChips: { paddingHorizontal: 16, gap: 8, marginBottom: 14 },
  catChip: {
    paddingHorizontal: 14,
    paddingVertical: 7,
    borderRadius: 999,
    backgroundColor: COLORS.card,
    borderWidth: 1,
    borderColor: COLORS.border,
  },
  catChipActive: { backgroundColor: COLORS.secondary, borderColor: COLORS.secondary },
  catChipText: { fontSize: 12, fontWeight: '700', color: COLORS.textMuted },
  catChipTextActive: { color: '#fff' },
  minOrderWarn: {
    fontSize: 12,
    fontWeight: '700',
    color: '#B45309',
    backgroundColor: COLORS.warningSoft,
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 10,
    marginBottom: 8,
    textAlign: 'center',
  },
  categorySection: { paddingHorizontal: 16, marginBottom: 16, gap: 10 },
  categoryTitle: { fontSize: 16, fontWeight: '900', color: COLORS.text },
  menuCard: {
    backgroundColor: COLORS.card,
    borderRadius: 14,
    padding: 14,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    borderWidth: 1,
    borderColor: COLORS.border,
  },
  dishName: { fontSize: 15, fontWeight: '800', color: COLORS.text },
  dishDesc: { fontSize: 12, color: COLORS.textMuted },
  dishPrice: { fontSize: 14, fontWeight: '800', color: COLORS.primary, marginTop: 2 },
  addBtn: {
    width: 34,
    height: 34,
    borderRadius: 10,
    backgroundColor: COLORS.primary,
    alignItems: 'center',
    justifyContent: 'center',
  },
  stepper: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  stepBtn: {
    width: 30,
    height: 30,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: COLORS.primary,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: COLORS.primarySoft,
  },
  stepBtnAdd: { backgroundColor: COLORS.primary },
  qtyText: { fontSize: 14, fontWeight: '800', color: COLORS.text, minWidth: 18, textAlign: 'center' },
  soldOut: { backgroundColor: COLORS.bg, paddingHorizontal: 10, paddingVertical: 6, borderRadius: 8 },
  soldOutText: { fontSize: 12, fontWeight: '700', color: COLORS.textMuted },
  bottomBar: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    padding: 16,
    backgroundColor: COLORS.card,
    borderTopWidth: 1,
    borderTopColor: COLORS.border,
  },
  checkoutBtn: {
    backgroundColor: COLORS.primary,
    borderRadius: 14,
    paddingHorizontal: 16,
    paddingVertical: 14,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  badge: {
    width: 26,
    height: 26,
    borderRadius: 13,
    backgroundColor: 'rgba(255,255,255,0.22)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  badgeText: { color: '#fff', fontWeight: '900', fontSize: 13 },
  checkoutLabel: { flex: 1, color: '#fff', fontWeight: '800', fontSize: 15 },
  checkoutTotal: { color: '#fff', fontWeight: '900', fontSize: 15 },
});
