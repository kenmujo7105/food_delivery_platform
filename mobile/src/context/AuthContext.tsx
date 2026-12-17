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
import type {
  GoogleAuthResponse,
  LoginResponse,
  MapAddressInput,
  SelfServiceRole,
  User,
  UserRole,
} from '@/types/api';

const TOKEN_KEY = 'food_delivery_jwt';

interface AuthContextValue {
  user: User | null;
  token: string | null;
  isLoading: boolean;
  apiUrl: string;
  login: (
    email: string,
    password: string,
    options?: { preferredRole?: UserRole; selectRolePrompt?: boolean },
  ) => Promise<LoginResponse>;
  selectRole: (payload: {
    roleSelectionToken: string;
    role: UserRole;
    activateIfMissing?: boolean;
  }) => Promise<User>;
  switchRole: (role: UserRole) => Promise<User>;
  addMyRole: (role: SelfServiceRole, switchImmediately?: boolean) => Promise<User>;
  register: (payload: {
    email: string;
    password: string;
    fullName: string;
    phone: string;
    address: MapAddressInput;
    role?: SelfServiceRole;
    roles?: SelfServiceRole[];
    otp: string;
  }) => Promise<User>;
  addRoleToExistingAccount: (payload: {
    email: string;
    password?: string;
    roles: SelfServiceRole[];
    otp: string;
    displayName?: string;
  }) => Promise<User>;
  googleAuth: (
    credential: string,
    options?: {
      role?: SelfServiceRole;
      roles?: SelfServiceRole[];
      intent?: 'login' | 'register';
      preferredRole?: UserRole;
      selectRolePrompt?: boolean;
    },
  ) => Promise<GoogleAuthResponse>;
  googleComplete: (payload: {
    registrationToken: string;
    fullName: string;
    phone: string;
    address: MapAddressInput;
    role?: SelfServiceRole;
    roles?: SelfServiceRole[];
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

  const applySession = useCallback(async (accessToken: string, nextUser: User) => {
    setAuthToken(accessToken);
    await setItem(TOKEN_KEY, accessToken);
    setToken(accessToken);
    setUser(nextUser);
    return nextUser;
  }, []);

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

  const login = useCallback(
    async (
      email: string,
      password: string,
      options?: { preferredRole?: UserRole; selectRolePrompt?: boolean },
    ) => {
      const res = await api.login(email.trim(), password, options);
      if (!res.requiresRoleSelection) {
        await applySession(res.accessToken, res.user);
      }
      return res;
    },
    [applySession],
  );

  const selectRole = useCallback(
    async (payload: {
      roleSelectionToken: string;
      role: UserRole;
      activateIfMissing?: boolean;
    }) => {
      const res = await api.selectRole(payload);
      return applySession(res.accessToken, res.user);
    },
    [applySession],
  );

  const switchRole = useCallback(
    async (role: UserRole) => {
      const res = await api.switchRole(role);
      return applySession(res.accessToken, res.user);
    },
    [applySession],
  );

  const addMyRole = useCallback(
    async (role: SelfServiceRole, switchImmediately = true) => {
      const res = await api.addMyRole({ role, switchImmediately });
      if (res.accessToken) {
        return applySession(res.accessToken, res.user);
      }
      setUser(res.user);
      return res.user;
    },
    [applySession],
  );

  const register = useCallback(
    async (payload: {
      email: string;
      password: string;
      fullName: string;
      phone: string;
      address: MapAddressInput;
      role?: SelfServiceRole;
      roles?: SelfServiceRole[];
      otp: string;
    }) => {
      const res = await api.register(payload);
      return applySession(res.accessToken, res.user);
    },
    [applySession],
  );

  const addRoleToExistingAccount = useCallback(
    async (payload: {
      email: string;
      password?: string;
      roles: SelfServiceRole[];
      otp: string;
      displayName?: string;
    }) => {
      const res = await api.addRoleToExistingAccount(payload);
      return applySession(res.accessToken, res.user);
    },
    [applySession],
  );

  const googleAuth = useCallback(
    async (
      credential: string,
      options?: {
        role?: SelfServiceRole;
        roles?: SelfServiceRole[];
        intent?: 'login' | 'register';
        preferredRole?: UserRole;
        selectRolePrompt?: boolean;
      },
    ) => {
      const res = await api.googleAuth(credential, options);
      if (!res.needsRegistration && !res.requiresRoleSelection && res.accessToken && res.user) {
        await applySession(res.accessToken, res.user);
      }
      return res;
    },
    [applySession],
  );

  const googleComplete = useCallback(
    async (payload: {
      registrationToken: string;
      fullName: string;
      phone: string;
      address: MapAddressInput;
      role?: SelfServiceRole;
      roles?: SelfServiceRole[];
    }) => {
      const res = await api.googleComplete(payload);
      return applySession(res.accessToken, res.user);
    },
    [applySession],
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
        selectRole,
        switchRole,
        addMyRole,
        register,
        addRoleToExistingAccount,
        googleAuth,
        googleComplete,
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
