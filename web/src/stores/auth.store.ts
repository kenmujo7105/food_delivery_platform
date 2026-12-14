import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import type { User } from '@/types/api';

interface AuthState {
  token: string | null;
  user: User | null;
  justLoggedOut: boolean;
  setSession: (token: string, user: User) => void;
  setUser: (user: User) => void;
  logout: () => void;
  clearLogoutFlag: () => void;
}

export const useAuthStore = create<AuthState>()(
  persist(
    (set) => ({
      token: null,
      user: null,
      justLoggedOut: false,
      setSession: (token, user) => set({ token, user, justLoggedOut: false }),
      setUser: (user) => set({ user }),
      logout: () => set({ token: null, user: null, justLoggedOut: true }),
      clearLogoutFlag: () => set({ justLoggedOut: false }),
    }),
    {
      name: 'foodfast_auth_v1',
      partialize: (state) => ({ token: state.token, user: state.user }),
    },
  ),
);
