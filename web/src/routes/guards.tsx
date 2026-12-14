import { Navigate, Outlet, useLocation } from 'react-router-dom';
import { ROLE_META } from '@/constants/status-meta';
import { useAuthStore } from '@/stores/auth.store';
import type { UserRole } from '@/types/api';

export function RequireAuth() {
  const token = useAuthStore((s) => s.token);
  const user = useAuthStore((s) => s.user);
  const justLoggedOut = useAuthStore((s) => s.justLoggedOut);
  const location = useLocation();

  if (!token || !user) {
    if (justLoggedOut) {
      return <Navigate to="/login" replace />;
    }
    const redirect = encodeURIComponent(location.pathname + location.search);
    return <Navigate to={`/login?redirect=${redirect}`} replace />;
  }
  return <Outlet />;
}

export function RequireRole({ allowed }: { allowed: UserRole[] }) {
  const user = useAuthStore((s) => s.user);
  const justLoggedOut = useAuthStore((s) => s.justLoggedOut);
  const location = useLocation();

  if (!user) {
    if (justLoggedOut) {
      return <Navigate to="/login" replace />;
    }
    const redirect = encodeURIComponent(location.pathname + location.search);
    return <Navigate to={`/login?redirect=${redirect}`} replace />;
  }
  if (!allowed.includes(user.role)) {
    return <Navigate to={ROLE_META[user.role].homePath} replace />;
  }
  return <Outlet />;
}
