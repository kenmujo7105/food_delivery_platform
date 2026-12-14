import { useState } from 'react';
import { Link, NavLink, Outlet, useNavigate } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import {
  Activity,
  ChefHat,
  ClipboardList,
  ExternalLink,
  LayoutDashboard,
  LogOut,
  Menu,
  Radio,
  Store,
  Truck,
  User as UserIcon,
  Users,
  UtensilsCrossed,
  X,
} from 'lucide-react';
import { AccountRoleSwitcher } from '@/components/common/AccountRoleSwitcher';
import { DemoRoleSwitcher } from '@/components/common/DemoRoleSwitcher';
import { RoleBadge } from '@/components/common/StatusBadge';
import { NotificationBell } from '@/components/notifications/NotificationBell';
import { api } from '@/lib/api-client';
import { cn } from '@/lib/format';
import { useAuthStore } from '@/stores/auth.store';
import type { UserRole } from '@/types/api';

interface NavItem {
  to: string;
  label: string;
  icon: React.ReactNode;
}

function getNavItems(role: UserRole): NavItem[] {
  if (role === 'restaurant_owner') {
    return [
      { to: '/owner/orders', label: 'Điều phối đơn bếp', icon: <ChefHat className="h-4 w-4" /> },
      { to: '/owner/restaurants', label: 'Nhà hàng & Thực đơn', icon: <Store className="h-4 w-4" /> },
      { to: '/owner/profile', label: 'Hồ sơ tài khoản', icon: <UserIcon className="h-4 w-4" /> },
    ];
  }
  if (role === 'shipper') {
    return [
      { to: '/shipper/deliveries', label: 'Sàn đơn & Vận chuyển', icon: <Truck className="h-4 w-4" /> },
      { to: '/shipper/profile', label: 'Hồ sơ Shipper', icon: <UserIcon className="h-4 w-4" /> },
    ];
  }
  return [
    { to: '/admin/dashboard', label: 'Tổng quan & Health', icon: <LayoutDashboard className="h-4 w-4" /> },
    { to: '/admin/restaurants', label: 'Duyệt nhà hàng', icon: <Store className="h-4 w-4" /> },
    { to: '/admin/users', label: 'Người dùng', icon: <Users className="h-4 w-4" /> },
    { to: '/admin/operations', label: 'Đơn · Thanh toán · Giao', icon: <ClipboardList className="h-4 w-4" /> },
    { to: '/admin/events', label: 'Sự kiện Saga (Live)', icon: <Radio className="h-4 w-4" /> },
    { to: '/admin/profile', label: 'Tài khoản Admin', icon: <UserIcon className="h-4 w-4" /> },
  ];
}

export function WorkspaceLayout({ role }: { role: Exclude<UserRole, 'customer'> }) {
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const user = useAuthStore((s) => s.user);
  const logout = useAuthStore((s) => s.logout);
  const navigate = useNavigate();
  const qc = useQueryClient();

  const { data: health } = useQuery({
    queryKey: ['system-health-pill'],
    queryFn: api.health,
    refetchInterval: 20_000,
    refetchIntervalInBackground: false,
  });

  const navItems = getNavItems(role);
  const upCount = health?.services?.filter((s) => s.status === 'UP').length ?? 0;
  const totalCount = health?.services?.length ?? 6;
  const allHealthy = health?.gateway === 'UP' && upCount === totalCount;

  function handleLogout() {
    logout();
    qc.clear();
    navigate('/login', { replace: true });
  }

  const displayName = user?.activeProfile?.displayName || user?.fullName;

  const sidebarContent = (
    <div className="flex flex-col h-full bg-gray-950 text-gray-200">
      <div className="h-16 px-5 flex items-center justify-between border-b border-white/10">
        <Link to="/" className="flex items-center gap-2.5">
          <div className="h-8 w-8 rounded-xl bg-[#EE4D2D] text-white flex items-center justify-center">
            <UtensilsCrossed className="h-4 w-4" />
          </div>
          <div>
            <p className="text-sm font-extrabold text-white tracking-tight">
              Food<span className="text-[#EE4D2D]">Fast</span>
            </p>
            <p className="text-[10px] text-gray-400 uppercase tracking-wider">
              {role === 'admin' ? 'Admin Portal' : role === 'shipper' ? 'Shipper Hub' : 'Merchant Studio'}
            </p>
          </div>
        </Link>
        <button
          type="button"
          onClick={() => setSidebarOpen(false)}
          className="lg:hidden p-1.5 rounded-lg text-gray-400 hover:text-white"
        >
          <X className="h-5 w-5" />
        </button>
      </div>

      <nav className="flex-1 p-3 space-y-1 overflow-y-auto">
        {navItems.map((item) => (
          <NavLink
            key={item.to}
            to={item.to}
            onClick={() => setSidebarOpen(false)}
            className={({ isActive }) =>
              cn(
                'flex items-center gap-3 px-3.5 py-2.5 rounded-xl text-xs font-semibold transition',
                isActive
                  ? 'bg-[#EE4D2D] text-white shadow-sm'
                  : 'text-gray-400 hover:text-white hover:bg-white/5',
              )
            }
          >
            {item.icon}
            <span>{item.label}</span>
          </NavLink>
        ))}

        <div className="pt-4 mt-4 border-t border-white/10">
          <Link
            to="/"
            className="flex items-center justify-between px-3.5 py-2 rounded-xl text-xs font-medium text-gray-400 hover:text-white hover:bg-white/5 transition"
          >
            <span>Xem trang Khách hàng</span>
            <ExternalLink className="h-3.5 w-3.5" />
          </Link>
        </div>
      </nav>

      <div className="p-3 border-t border-white/10">
        <div className="flex items-center justify-between gap-2 px-3 py-2.5 rounded-xl bg-white/5">
          <div className="min-w-0">
            <p className="text-xs font-bold text-white truncate">{displayName}</p>
            <p className="text-[11px] text-gray-400 truncate">{user?.email}</p>
          </div>
          <button
            type="button"
            onClick={handleLogout}
            title="Đăng xuất"
            className="p-2 rounded-lg text-gray-400 hover:text-red-400 hover:bg-white/10 transition shrink-0"
          >
            <LogOut className="h-4 w-4" />
          </button>
        </div>
      </div>
    </div>
  );

  return (
    <div className="min-h-screen flex bg-[#F7F8FA]">
      {/* Desktop Sidebar */}
      <aside className="hidden lg:block w-64 shrink-0 sticky top-0 h-screen">{sidebarContent}</aside>

      {/* Mobile Sidebar */}
      {sidebarOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          <div className="fixed inset-0 bg-black/50" onClick={() => setSidebarOpen(false)} />
          <div className="relative z-10 w-64 h-full">{sidebarContent}</div>
        </div>
      )}

      {/* Main Content */}
      <div className="flex-1 min-w-0 flex flex-col">
        <header className="sticky top-0 z-30 h-16 bg-white/95 backdrop-blur border-b border-gray-200/80 px-4 sm:px-6 flex items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={() => setSidebarOpen(true)}
              className="lg:hidden p-2 rounded-xl border border-gray-200 text-gray-600 hover:bg-gray-50"
            >
              <Menu className="h-4 w-4" />
            </button>
            {user && <RoleBadge role={user.role} />}
            <div
              className={cn(
                'hidden sm:inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-semibold border',
                health
                  ? allHealthy
                    ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                    : 'bg-amber-50 text-amber-700 border-amber-200'
                  : 'bg-gray-100 text-gray-500 border-gray-200',
              )}
            >
              <Activity className="h-3 w-3" />
              <span>
                {health ? `Gateway UP · ${upCount}/${totalCount} services` : 'Đang kiểm tra Gateway...'}
              </span>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <AccountRoleSwitcher />
            <DemoRoleSwitcher />
            <NotificationBell />
          </div>
        </header>

        <main className="flex-1 p-4 sm:p-6 max-w-[1440px] w-full mx-auto">
          <Outlet />
        </main>
      </div>
    </div>
  );
}
