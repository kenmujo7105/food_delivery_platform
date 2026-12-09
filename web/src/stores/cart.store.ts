import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import { useAuthStore } from '@/stores/auth.store';
import type { MenuItem, Restaurant } from '@/types/api';

export interface CartItem {
  menuItem: MenuItem;
  quantity: number;
}

export interface CartRestaurantSummary {
  id: string;
  name: string;
  deliveryFee: number;
  minOrder?: number;
  address: string;
  imageUrl?: string;
}

interface UserCartBucket {
  restaurant: CartRestaurantSummary | null;
  items: CartItem[];
}

export type AddToCartResult = 'added' | 'conflict' | 'unauthenticated' | 'forbidden';

interface CartState {
  activeUserId: string | null;
  cartsByUser: Record<string, UserCartBucket>;
  restaurant: CartRestaurantSummary | null;
  items: CartItem[];
  drawerOpen: boolean;
  syncWithAuth: () => void;
  setDrawerOpen: (open: boolean) => void;
  addItem: (restaurant: Restaurant, menuItem: MenuItem) => AddToCartResult;
  replaceCartAndAdd: (restaurant: Restaurant, menuItem: MenuItem) => boolean;
  updateQuantity: (menuItemId: string, quantity: number) => void;
  removeItem: (menuItemId: string) => void;
  clearCart: () => void;
}

const toSummary = (r: Restaurant): CartRestaurantSummary => ({
  id: r.id,
  name: r.name,
  deliveryFee: r.deliveryFee,
  minOrder: r.minOrder,
  address: r.address,
  imageUrl: r.imageUrl,
});

function getAuthenticatedCustomerId(): string | null {
  const { token, user } = useAuthStore.getState();
  if (!token || !user || user.role !== 'customer') return null;
  return user.id;
}

// Dọn key giỏ hàng cũ không gắn tài khoản (nguyên nhân lỗi chưa đăng nhập vẫn còn món)
if (typeof window !== 'undefined') {
  try {
    window.localStorage.removeItem('foodfast_cart_v1');
  } catch {
    /* ignore */
  }
}

export const useCartStore = create<CartState>()(
  persist(
    (set, get) => ({
      activeUserId: null,
      cartsByUser: {},
      restaurant: null,
      items: [],
      drawerOpen: false,

      syncWithAuth: () => {
        const customerId = getAuthenticatedCustomerId();
        if (!customerId) {
          set({
            activeUserId: null,
            restaurant: null,
            items: [],
            drawerOpen: false,
          });
          return;
        }
        const bucket = get().cartsByUser[customerId];
        set({
          activeUserId: customerId,
          restaurant: bucket?.restaurant ?? null,
          items: bucket?.items ?? [],
        });
      },

      setDrawerOpen: (drawerOpen) => {
        if (drawerOpen && !getAuthenticatedCustomerId()) {
          set({ drawerOpen: false });
          return;
        }
        set({ drawerOpen });
      },

      addItem: (restaurant, menuItem) => {
        const { token, user } = useAuthStore.getState();
        if (!token || !user) return 'unauthenticated';
        if (user.role !== 'customer') return 'forbidden';

        const state = get();
        const currentBucket =
          state.activeUserId === user.id
            ? { restaurant: state.restaurant, items: state.items }
            : state.cartsByUser[user.id] ?? { restaurant: null, items: [] };

        if (
          currentBucket.restaurant &&
          currentBucket.restaurant.id !== restaurant.id &&
          currentBucket.items.length > 0
        ) {
          return 'conflict';
        }

        const existing = currentBucket.items.find((i) => i.menuItem.id === menuItem.id);
        const nextItems = existing
          ? currentBucket.items.map((i) =>
              i.menuItem.id === menuItem.id ? { ...i, quantity: Math.min(50, i.quantity + 1) } : i,
            )
          : [...currentBucket.items, { menuItem, quantity: 1 }];

        const nextSummary = toSummary(restaurant);
        set({
          activeUserId: user.id,
          restaurant: nextSummary,
          items: nextItems,
          cartsByUser: {
            ...state.cartsByUser,
            [user.id]: { restaurant: nextSummary, items: nextItems },
          },
        });
        return 'added';
      },

      replaceCartAndAdd: (restaurant, menuItem) => {
        const customerId = getAuthenticatedCustomerId();
        if (!customerId) return false;
        const nextSummary = toSummary(restaurant);
        const nextItems = [{ menuItem, quantity: 1 }];
        set((state) => ({
          activeUserId: customerId,
          restaurant: nextSummary,
          items: nextItems,
          cartsByUser: {
            ...state.cartsByUser,
            [customerId]: { restaurant: nextSummary, items: nextItems },
          },
        }));
        return true;
      },

      updateQuantity: (menuItemId, quantity) => {
        const customerId = getAuthenticatedCustomerId();
        if (!customerId) return;
        if (quantity <= 0) {
          get().removeItem(menuItemId);
          return;
        }
        set((state) => {
          const nextItems = state.items.map((i) =>
            i.menuItem.id === menuItemId ? { ...i, quantity: Math.min(50, quantity) } : i,
          );
          return {
            activeUserId: customerId,
            items: nextItems,
            cartsByUser: {
              ...state.cartsByUser,
              [customerId]: { restaurant: state.restaurant, items: nextItems },
            },
          };
        });
      },

      removeItem: (menuItemId) => {
        const customerId = getAuthenticatedCustomerId();
        if (!customerId) return;
        set((state) => {
          const nextItems = state.items.filter((i) => i.menuItem.id !== menuItemId);
          const nextRestaurant = nextItems.length === 0 ? null : state.restaurant;
          const nextBuckets = { ...state.cartsByUser };
          if (nextItems.length === 0) {
            delete nextBuckets[customerId];
          } else {
            nextBuckets[customerId] = { restaurant: nextRestaurant, items: nextItems };
          }
          return {
            activeUserId: customerId,
            items: nextItems,
            restaurant: nextRestaurant,
            cartsByUser: nextBuckets,
          };
        });
      },

      clearCart: () => {
        const customerId = getAuthenticatedCustomerId();
        set((state) => {
          const nextBuckets = { ...state.cartsByUser };
          if (customerId) {
            delete nextBuckets[customerId];
          }
          return {
            restaurant: null,
            items: [],
            cartsByUser: nextBuckets,
          };
        });
      },
    }),
    {
      name: 'foodfast_cart_v2',
      partialize: (state) => ({ cartsByUser: state.cartsByUser }),
      onRehydrateStorage: () => (state) => {
        state?.syncWithAuth();
      },
    },
  ),
);

// Tự động đồng bộ giỏ hàng mỗi khi đăng nhập / đăng xuất / đổi vai trò
useAuthStore.subscribe(() => {
  useCartStore.getState().syncWithAuth();
});
useAuthStore.persist?.onFinishHydration?.(() => {
  useCartStore.getState().syncWithAuth();
});
useCartStore.getState().syncWithAuth();

export function selectCartSubtotal(items: CartItem[]): number {
  return items.reduce((sum, item) => sum + item.menuItem.price * item.quantity, 0);
}

export function selectCartCount(items: CartItem[]): number {
  return items.reduce((sum, item) => sum + item.quantity, 0);
}
