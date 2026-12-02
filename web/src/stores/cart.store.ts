import { create } from 'zustand';
import { persist } from 'zustand/middleware';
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

interface CartState {
  restaurant: CartRestaurantSummary | null;
  items: CartItem[];
  drawerOpen: boolean;
  setDrawerOpen: (open: boolean) => void;
  addItem: (restaurant: Restaurant, menuItem: MenuItem) => 'added' | 'conflict';
  replaceCartAndAdd: (restaurant: Restaurant, menuItem: MenuItem) => void;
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

export const useCartStore = create<CartState>()(
  persist(
    (set, get) => ({
      restaurant: null,
      items: [],
      drawerOpen: false,
      setDrawerOpen: (drawerOpen) => set({ drawerOpen }),

      addItem: (restaurant, menuItem) => {
        const current = get();
        if (current.restaurant && current.restaurant.id !== restaurant.id && current.items.length > 0) {
          return 'conflict';
        }
        const existing = current.items.find((i) => i.menuItem.id === menuItem.id);
        const nextItems = existing
          ? current.items.map((i) =>
              i.menuItem.id === menuItem.id ? { ...i, quantity: Math.min(50, i.quantity + 1) } : i,
            )
          : [...current.items, { menuItem, quantity: 1 }];
        set({ restaurant: toSummary(restaurant), items: nextItems });
        return 'added';
      },

      replaceCartAndAdd: (restaurant, menuItem) => {
        set({
          restaurant: toSummary(restaurant),
          items: [{ menuItem, quantity: 1 }],
        });
      },

      updateQuantity: (menuItemId, quantity) => {
        if (quantity <= 0) {
          get().removeItem(menuItemId);
          return;
        }
        set((state) => ({
          items: state.items.map((i) =>
            i.menuItem.id === menuItemId ? { ...i, quantity: Math.min(50, quantity) } : i,
          ),
        }));
      },

      removeItem: (menuItemId) => {
        set((state) => {
          const next = state.items.filter((i) => i.menuItem.id !== menuItemId);
          return {
            items: next,
            restaurant: next.length === 0 ? null : state.restaurant,
          };
        });
      },

      clearCart: () => set({ restaurant: null, items: [] }),
    }),
    {
      name: 'foodfast_cart_v1',
      partialize: (state) => ({ restaurant: state.restaurant, items: state.items }),
    },
  ),
);

export function selectCartSubtotal(items: CartItem[]): number {
  return items.reduce((sum, item) => sum + item.menuItem.price * item.quantity, 0);
}

export function selectCartCount(items: CartItem[]): number {
  return items.reduce((sum, item) => sum + item.quantity, 0);
}
