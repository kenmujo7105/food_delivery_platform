import React, { createContext, useCallback, useContext, useMemo, useState } from 'react';
import type { MenuItem, Restaurant } from '@/types/api';

export interface CartEntry {
  item: MenuItem;
  quantity: number;
}

interface CartContextValue {
  restaurant: Restaurant | null;
  entries: CartEntry[];
  totalItems: number;
  subtotal: number;
  deliveryFee: number;
  total: number;
  addItem: (restaurant: Restaurant, item: MenuItem) => void;
  decrementItem: (menuItemId: string) => void;
  getQuantity: (menuItemId: string) => number;
  clearCart: () => void;
}

const CartContext = createContext<CartContextValue | null>(null);

export function CartProvider({ children }: { children: React.ReactNode }) {
  const [restaurant, setRestaurant] = useState<Restaurant | null>(null);
  const [entries, setEntries] = useState<CartEntry[]>([]);

  const addItem = useCallback((targetRestaurant: Restaurant, item: MenuItem) => {
    setRestaurant((prevRest) => {
      if (prevRest && prevRest.id !== targetRestaurant.id) {
        // Chuyển sang quán mới -> tạo giỏ hàng mới cho quán đó
        setEntries([{ item, quantity: 1 }]);
        return targetRestaurant;
      }
      setEntries((prev) => {
        const idx = prev.findIndex((e) => e.item.id === item.id);
        if (idx >= 0) {
          const next = [...prev];
          next[idx] = { ...next[idx], quantity: Math.min(50, next[idx].quantity + 1) };
          return next;
        }
        return [...prev, { item, quantity: 1 }];
      });
      return targetRestaurant;
    });
  }, []);

  const decrementItem = useCallback((menuItemId: string) => {
    setEntries((prev) => {
      const next = prev
        .map((e) => (e.item.id === menuItemId ? { ...e, quantity: e.quantity - 1 } : e))
        .filter((e) => e.quantity > 0);
      if (next.length === 0) setRestaurant(null);
      return next;
    });
  }, []);

  const getQuantity = useCallback(
    (menuItemId: string) => entries.find((e) => e.item.id === menuItemId)?.quantity ?? 0,
    [entries],
  );

  const clearCart = useCallback(() => {
    setRestaurant(null);
    setEntries([]);
  }, []);

  const computed = useMemo(() => {
    const totalItems = entries.reduce((sum, e) => sum + e.quantity, 0);
    const subtotal = entries.reduce((sum, e) => sum + e.item.price * e.quantity, 0);
    const deliveryFee = restaurant ? restaurant.deliveryFee : 0;
    return { totalItems, subtotal, deliveryFee, total: subtotal + deliveryFee };
  }, [entries, restaurant]);

  return (
    <CartContext.Provider
      value={{
        restaurant,
        entries,
        ...computed,
        addItem,
        decrementItem,
        getQuantity,
        clearCart,
      }}
    >
      {children}
    </CartContext.Provider>
  );
}

export function useCart() {
  const ctx = useContext(CartContext);
  if (!ctx) throw new Error('useCart must be used within CartProvider');
  return ctx;
}
