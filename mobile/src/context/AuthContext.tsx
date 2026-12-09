import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import {
  api,
  getApiBaseUrl,
  initApiBaseUrl,
  setApiBaseUrl,
  setAuthToken,
  setUnauthorizedHandler,
} from '@/lib/api';
import { deleteItem, getItem, setItem } from '@/lib/storage';
import type { MapAddressInput, User } from '@/types/api';

const TOKEN_KEY = 'food_delivery_jwt';

interface AuthContextValue {
  user: User | null;
  token: string | null;
  isLoading: boolean;
  apiUrl: string;
  login: (email: string, password: string) => Promise<User>;
  register: (payload: {
    email: string;
    password: string;
    fullName: string;
    phone: string;
    address: MapAddressInput;
    role?: 'customer' | 'restaurant_owner' | 'shipper';
    otp: string;
  }) => Promise<User>;
  logout: () => Promise<void>;
  refreshUser: () => Promise<void>;
  updateApiUrl: (url: string) => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [token, setToken] = useState<string | null>(null);
  const [apiUrl, setApiUrlState] = useState<string>(getApiBaseUrl());
  const [isLoading, setIsLoading] = useState(true);

  const clearSession = useCallback(async () => {
    setAuthToken(null);
    setToken(null);
    setUser(null);
    await deleteItem(TOKEN_KEY);
  }, []);

  useEffect(() => {
    setUnauthorizedHandler(() => {
      void clearSession();
    });
    return () => setUnauthorizedHandler(null);
  }, [clearSession]);

  useEffect(() => {
    let mounted = true;
    (async () => {
      try {
        const resolvedUrl = await initApiBaseUrl();
        if (mounted) setApiUrlState(resolvedUrl);

        const savedToken = await getItem(TOKEN_KEY);
        if (savedToken) {
          setAuthToken(savedToken);
          const profile = await api.me();
          if (mounted) {
            setToken(savedToken);
            setUser(profile);
          }
        }
      } catch {
        await clearSession();
      } finally {
        if (mounted) setIsLoading(false);
      }
    })();
    return () => {
      mounted = false;
    };
  }, [clearSession]);

  const login = useCallback(async (email: string, password: string) => {
    const res = await api.login(email.trim(), password);
    setAuthToken(res.accessToken);
    await setItem(TOKEN_KEY, res.accessToken);
    setToken(res.accessToken);
    setUser(res.user);
    return res.user;
  }, []);

  const register = useCallback(
    async (payload: {
      email: string;
      password: string;
      fullName: string;
      phone: string;
      address: MapAddressInput;
      role?: 'customer' | 'restaurant_owner' | 'shipper';
      otp: string;
    }) => {
      const res = await api.register(payload);
      setAuthToken(res.accessToken);
      await setItem(TOKEN_KEY, res.accessToken);
      setToken(res.accessToken);
      setUser(res.user);
      return res.user;
    },
    [],
  );

  const logout = useCallback(async () => {
    await clearSession();
  }, [clearSession]);

  const refreshUser = useCallback(async () => {
    if (!token) return;
    const profile = await api.me();
    setUser(profile);
  }, [token]);

  const updateApiUrl = useCallback(async (url: string) => {
    const updated = await setApiBaseUrl(url);
    setApiUrlState(updated);
  }, []);

  return (
    <AuthContext.Provider
      value={{
        user,
        token,
        isLoading,
        apiUrl,
        login,
        register,
        logout,
        refreshUser,
        updateApiUrl,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used within AuthProvider');
  return ctx;
}
