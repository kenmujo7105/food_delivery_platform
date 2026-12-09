import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { useAuth } from '@/context/AuthContext';
import { deleteItem, getItem, setItem } from '@/lib/storage';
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
  addItem: (restaurant: Restaurant, item: MenuItem) => boolean;
  decrementItem: (menuItemId: string) => void;
  getQuantity: (menuItemId: string) => number;
  clearCart: () => void;
}

const CartContext = createContext<CartContextValue | null>(null);

const cartStorageKey = (userId: string) => `food_delivery_cart_${userId}`;

export function CartProvider({ children }: { children: React.ReactNode }) {
  const { user, token } = useAuth();
  const [restaurant, setRestaurant] = useState<Restaurant | null>(null);
  const [entries, setEntries] = useState<CartEntry[]>([]);
  const hydratedUserIdRef = useRef<string | null>(null);

  const activeCustomerId = token && user && user.role === 'customer' ? user.id : null;

  // Đồng bộ giỏ hàng theo tài khoản đăng nhập (chưa đăng nhập hoặc vai trò khác -> luôn trống)
  useEffect(() => {
    let cancelled = false;
    hydratedUserIdRef.current = null;

    if (!activeCustomerId) {
      setRestaurant(null);
      setEntries([]);
      return;
    }

    (async () => {
      try {
        const raw = await getItem(cartStorageKey(activeCustomerId));
        if (cancelled) return;
        if (raw) {
          const parsed = JSON.parse(raw) as { restaurant?: Restaurant | null; entries?: CartEntry[] };
          setRestaurant(parsed.restaurant ?? null);
          setEntries(Array.isArray(parsed.entries) ? parsed.entries : []);
        } else {
          setRestaurant(null);
          setEntries([]);
        }
      } catch {
        if (!cancelled) {
          setRestaurant(null);
          setEntries([]);
        }
      } finally {
        if (!cancelled) {
          hydratedUserIdRef.current = activeCustomerId;
        }
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [activeCustomerId]);

  // Lưu giỏ hàng bền vững gắn với userId của khách hàng đang đăng nhập
  useEffect(() => {
    if (!activeCustomerId || hydratedUserIdRef.current !== activeCustomerId) return;
    if (!restaurant || entries.length === 0) {
      void deleteItem(cartStorageKey(activeCustomerId));
      return;
    }
    void setItem(cartStorageKey(activeCustomerId), JSON.stringify({ restaurant, entries }));
  }, [activeCustomerId, restaurant, entries]);

  const addItem = useCallback(
    (targetRestaurant: Restaurant, item: MenuItem) => {
      if (!activeCustomerId) return false;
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
      return true;
    },
    [activeCustomerId],
  );

  const decrementItem = useCallback(
    (menuItemId: string) => {
      if (!activeCustomerId) return;
      setEntries((prev) => {
        const next = prev
          .map((e) => (e.item.id === menuItemId ? { ...e, quantity: e.quantity - 1 } : e))
          .filter((e) => e.quantity > 0);
        if (next.length === 0) setRestaurant(null);
        return next;
      });
    },
    [activeCustomerId],
  );

  const getQuantity = useCallback(
    (menuItemId: string) => {
      if (!activeCustomerId) return 0;
      return entries.find((e) => e.item.id === menuItemId)?.quantity ?? 0;
    },
    [activeCustomerId, entries],
  );

  const clearCart = useCallback(() => {
    setRestaurant(null);
    setEntries([]);
    if (activeCustomerId) {
      void deleteItem(cartStorageKey(activeCustomerId));
    }
  }, [activeCustomerId]);

  const computed = useMemo(() => {
    if (!activeCustomerId) {
      return { totalItems: 0, subtotal: 0, deliveryFee: 0, total: 0 };
    }
    const totalItems = entries.reduce((sum, e) => sum + e.quantity, 0);
    const subtotal = entries.reduce((sum, e) => sum + e.item.price * e.quantity, 0);
    const deliveryFee = restaurant ? restaurant.deliveryFee : 0;
    return { totalItems, subtotal, deliveryFee, total: subtotal + deliveryFee };
  }, [activeCustomerId, entries, restaurant]);

  return (
    <CartContext.Provider
      value={{
        restaurant: activeCustomerId ? restaurant : null,
        entries: activeCustomerId ? entries : [],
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
