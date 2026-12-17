import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  FlatList,
  Image,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { useRouter } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { SafeAreaView } from 'react-native-safe-area-context';
import { COLORS, formatVnd, resolveRestaurantMedia } from '@/constants/foodTheme';
import { NotificationBellButton } from '@/components/NotificationBellButton';
import { api } from '@/lib/api';
import { useAuth } from '@/context/AuthContext';
import { useCart } from '@/context/CartContext';
import type { Restaurant } from '@/types/api';

export default function CustomerHomeScreen() {
  const { user } = useAuth();
  const { restaurant: cartRestaurant, totalItems, total } = useCart();
  const router = useRouter();

  const [restaurants, setRestaurants] = useState<Restaurant[]>([]);
  const [cuisines, setCuisines] = useState<string[]>([]);
  const [selectedCuisine, setSelectedCuisine] = useState<string>('');
  const [search, setSearch] = useState('');
  const [sort, setSort] = useState<'rating' | 'deliveryFee' | 'newest'>('rating');
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const hasLoadedRef = useRef(false);
  const cuisinesLoadedRef = useRef(false);

  const loadData = useCallback(
    async (opts?: { silent?: boolean }) => {
      if (!opts?.silent) setLoading(true);
      setError(null);
      try {
        const [resList, resCuisines] = await Promise.all([
          api.listRestaurants({
            search: search.trim() || undefined,
            cuisine: selectedCuisine || undefined,
            sort,
            limit: 30,
          }),
          cuisinesLoadedRef.current ? Promise.resolve(null) : api.listCuisines(),
        ]);
        setRestaurants(resList.items);
        hasLoadedRef.current = true;
        if (resCuisines) {
          cuisinesLoadedRef.current = true;
          setCuisines(resCuisines);
        }
      } catch (err: any) {
        setError(err?.message || 'Không thể tải danh sách nhà hàng');
      } finally {
        setLoading(false);
        setRefreshing(false);
      }
    },
    [search, selectedCuisine, sort],
  );

  useEffect(() => {
    const timer = setTimeout(() => {
      void loadData({ silent: hasLoadedRef.current });
    }, 250);
    return () => clearTimeout(timer);
  }, [loadData]);

  const onRefresh = () => {
    setRefreshing(true);
    void loadData({ silent: true });
  };

  const renderRestaurant = ({ item }: { item: Restaurant }) => {
    const media = resolveRestaurantMedia(item.imageUrl, item.name);
    return (
      <Pressable
        style={styles.card}
        onPress={() => router.push({ pathname: '/restaurant/[id]', params: { id: item.id } })}
      >
        <View style={[styles.imageWrap, { backgroundColor: media.accent }]}>
          <Image source={{ uri: media.url }} style={styles.image} resizeMode="cover" />
          {!item.isOpen && (
            <View style={styles.closedOverlay}>
              <Text style={styles.closedText}>Tạm đóng cửa</Text>
            </View>
          )}
          <View style={styles.ratingBadge}>
            <Ionicons name="star" size={12} color="#F59E0B" />
            <Text style={styles.ratingText}>
              {item.rating?.toFixed(1)} ({item.ratingCount})
            </Text>
          </View>
        </View>

        <View style={styles.cardBody}>
          <Text style={styles.restName} numberOfLines={1}>
            {item.name}
          </Text>
          <Text style={styles.restAddress} numberOfLines={1}>
            {item.address}
          </Text>

          <View style={styles.metaRow}>
            <View style={styles.metaChip}>
              <Ionicons name="time-outline" size={13} color={COLORS.textMuted} />
              <Text style={styles.metaText}>{item.estimatedDeliveryMinutes} phút</Text>
            </View>
            <View style={styles.metaChip}>
              <Ionicons name="bicycle-outline" size={13} color={COLORS.primary} />
              <Text style={[styles.metaText, { color: COLORS.primary, fontWeight: '700' }]}>
                Ship {formatVnd(item.deliveryFee)}
              </Text>
            </View>
          </View>

          <View style={styles.tagsRow}>
            {item.cuisines.slice(0, 3).map((tag) => (
              <View key={tag} style={styles.tag}>
                <Text style={styles.tagText}>{tag}</Text>
              </View>
            ))}
          </View>
        </View>
      </Pressable>
    );
  };

  return (
    <SafeAreaView style={styles.safe} edges={['top']}>
      <View style={styles.topHeader}>
        <View style={{ flex: 1 }}>
          <Text style={styles.greeting}>Xin chào, {user?.activeProfile?.displayName || user?.fullName || 'Khách hàng'} 👋</Text>
          <Text style={styles.subGreeting}>Hôm nay bạn muốn ăn gì?</Text>
        </View>
        <NotificationBellButton />
      </View>

      <View style={styles.searchWrap}>
        <Ionicons name="search" size={18} color={COLORS.textLight} />
        <TextInput
          style={styles.searchInput}
          value={search}
          onChangeText={setSearch}
          placeholder="Tìm quán phở, cơm tấm, trà sữa..."
          placeholderTextColor={COLORS.textLight}
          returnKeyType="search"
        />
        {search.length > 0 && (
          <Pressable onPress={() => setSearch('')}>
            <Ionicons name="close-circle" size={18} color={COLORS.textLight} />
          </Pressable>
        )}
      </View>

      <View style={styles.filterBar}>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.chips}>
          <Pressable
            style={[styles.chip, selectedCuisine === '' && styles.chipActive]}
            onPress={() => setSelectedCuisine('')}
          >
            <Text style={[styles.chipText, selectedCuisine === '' && styles.chipTextActive]}>
              Tất cả
            </Text>
          </Pressable>
          {cuisines.map((c) => {
            const active = selectedCuisine === c;
            return (
              <Pressable
                key={c}
                style={[styles.chip, active && styles.chipActive]}
                onPress={() => setSelectedCuisine(active ? '' : c)}
              >
                <Text style={[styles.chipText, active && styles.chipTextActive]}>{c}</Text>
              </Pressable>
            );
          })}
        </ScrollView>
      </View>

      <View style={styles.sortRow}>
        <Text style={styles.countText}>{restaurants.length} nhà hàng</Text>
        <View style={{ flexDirection: 'row', gap: 8 }}>
          <Pressable
            style={[styles.sortPill, sort === 'rating' && styles.sortPillActive]}
            onPress={() => setSort('rating')}
          >
            <Text style={[styles.sortText, sort === 'rating' && styles.sortTextActive]}>
              Đánh giá cao
            </Text>
          </Pressable>
          <Pressable
            style={[styles.sortPill, sort === 'deliveryFee' && styles.sortPillActive]}
            onPress={() => setSort('deliveryFee')}
          >
            <Text style={[styles.sortText, sort === 'deliveryFee' && styles.sortTextActive]}>
              Ship rẻ
            </Text>
          </Pressable>
          <Pressable
            style={[styles.sortPill, sort === 'newest' && styles.sortPillActive]}
            onPress={() => setSort('newest')}
          >
            <Text style={[styles.sortText, sort === 'newest' && styles.sortTextActive]}>
              Mới nhất
            </Text>
          </Pressable>
        </View>
      </View>

      {loading && restaurants.length === 0 ? (
        <View style={styles.center}>
          <ActivityIndicator size="large" color={COLORS.primary} />
        </View>
      ) : error ? (
        <View style={styles.center}>
          <Text style={styles.errorText}>{error}</Text>
          <Pressable style={styles.retryBtn} onPress={() => loadData()}>
            <Text style={styles.retryText}>Thử lại</Text>
          </Pressable>
        </View>
      ) : (
        <FlatList
          data={restaurants}
          keyExtractor={(item) => item.id}
          renderItem={renderRestaurant}
          contentContainerStyle={[styles.listContent, totalItems > 0 && { paddingBottom: 96 }]}
          refreshControl={
            <RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={COLORS.primary} />
          }
          ListEmptyComponent={
            <View style={styles.center}>
              <Text style={styles.emptyText}>Không tìm thấy nhà hàng phù hợp</Text>
            </View>
          }
        />
      )}

      {user?.role === 'customer' && totalItems > 0 && cartRestaurant && (
        <Pressable style={styles.floatingCart} onPress={() => router.push('/checkout')}>
          <View style={styles.cartBadge}>
            <Text style={styles.cartBadgeText}>{totalItems}</Text>
          </View>
          <View style={{ flex: 1 }}>
            <Text style={styles.cartTitle} numberOfLines={1}>
              Giỏ hàng · {cartRestaurant.name}
            </Text>
            <Text style={styles.cartSub}>Nhấn để thanh toán</Text>
          </View>
          <Text style={styles.cartTotal}>{formatVnd(total)}</Text>
        </Pressable>
      )}
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: COLORS.bg },
  topHeader: {
    paddingHorizontal: 16,
    paddingTop: 10,
    paddingBottom: 8,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
  },
  greeting: { fontSize: 20, fontWeight: '900', color: COLORS.text },
  subGreeting: { fontSize: 13, color: COLORS.textMuted, marginTop: 2 },
  searchWrap: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    backgroundColor: COLORS.card,
    marginHorizontal: 16,
    paddingHorizontal: 14,
    paddingVertical: 10,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: COLORS.border,
  },
  searchInput: { flex: 1, fontSize: 15, color: COLORS.text },
  filterBar: { marginTop: 10 },
  chips: { paddingHorizontal: 16, gap: 8 },
  chip: {
    paddingHorizontal: 14,
    paddingVertical: 7,
    borderRadius: 999,
    backgroundColor: COLORS.card,
    borderWidth: 1,
    borderColor: COLORS.border,
  },
  chipActive: { backgroundColor: COLORS.primary, borderColor: COLORS.primary },
  chipText: { fontSize: 13, fontWeight: '700', color: COLORS.textMuted },
  chipTextActive: { color: '#fff' },
  sortRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingHorizontal: 16,
    paddingVertical: 10,
  },
  countText: { fontSize: 13, fontWeight: '700', color: COLORS.textMuted },
  sortPill: {
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 8,
    backgroundColor: COLORS.card,
    borderWidth: 1,
    borderColor: COLORS.border,
  },
  sortPillActive: { borderColor: COLORS.primary, backgroundColor: COLORS.primarySoft },
  sortText: { fontSize: 12, fontWeight: '700', color: COLORS.textMuted },
  sortTextActive: { color: COLORS.primary },
  listContent: { paddingHorizontal: 16, paddingBottom: 24, gap: 14 },
  card: {
    backgroundColor: COLORS.card,
    borderRadius: 18,
    overflow: 'hidden',
    borderWidth: 1,
    borderColor: COLORS.border,
  },
  imageWrap: { height: 150, position: 'relative' },
  image: { width: '100%', height: '100%' },
  closedOverlay: {
    position: 'absolute',
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
    backgroundColor: 'rgba(0,0,0,0.55)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  closedText: { color: '#fff', fontWeight: '800', fontSize: 15 },
  ratingBadge: {
    position: 'absolute',
    bottom: 10,
    left: 10,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: 'rgba(255,255,255,0.95)',
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 999,
  },
  ratingText: { fontSize: 12, fontWeight: '800', color: COLORS.text },
  cardBody: { padding: 14, gap: 6 },
  restName: { fontSize: 16, fontWeight: '800', color: COLORS.text },
  restAddress: { fontSize: 12, color: COLORS.textMuted },
  metaRow: { flexDirection: 'row', gap: 14, marginTop: 2 },
  metaChip: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  metaText: { fontSize: 12, color: COLORS.textMuted, fontWeight: '600' },
  tagsRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginTop: 4 },
  tag: {
    backgroundColor: COLORS.bg,
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 6,
  },
  tagText: { fontSize: 11, color: COLORS.textMuted, fontWeight: '600' },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 24, gap: 12 },
  errorText: { color: COLORS.danger, textAlign: 'center', fontWeight: '600' },
  emptyText: { color: COLORS.textMuted, fontSize: 14 },
  retryBtn: {
    backgroundColor: COLORS.primary,
    paddingHorizontal: 18,
    paddingVertical: 10,
    borderRadius: 12,
  },
  retryText: { color: '#fff', fontWeight: '700' },
  floatingCart: {
    position: 'absolute',
    left: 16,
    right: 16,
    bottom: 12,
    backgroundColor: COLORS.primary,
    borderRadius: 16,
    paddingHorizontal: 14,
    paddingVertical: 12,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    shadowColor: '#000',
    shadowOpacity: 0.18,
    shadowRadius: 8,
    shadowOffset: { width: 0, height: 4 },
    elevation: 6,
  },
  cartBadge: {
    width: 30,
    height: 30,
    borderRadius: 15,
    backgroundColor: 'rgba(255,255,255,0.22)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  cartBadgeText: { color: '#fff', fontWeight: '900', fontSize: 14 },
  cartTitle: { color: '#fff', fontWeight: '800', fontSize: 14 },
  cartSub: { color: 'rgba(255,255,255,0.85)', fontSize: 11 },
  cartTotal: { color: '#fff', fontWeight: '900', fontSize: 15 },
});
