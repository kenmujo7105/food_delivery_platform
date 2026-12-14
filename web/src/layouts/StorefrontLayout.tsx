import { Link, NavLink, Outlet, useNavigate } from 'react-router-dom';
import { useQueryClient } from '@tanstack/react-query';
import {
  ChefHat,
  LogOut,
  ReceiptText,
  ShieldCheck,
  ShoppingBag,
  Truck,
  User as UserIcon,
  UtensilsCrossed,
  Wallet,
} from 'lucide-react';
import { AccountRoleSwitcher } from '@/components/common/AccountRoleSwitcher';
import { DemoRoleSwitcher } from '@/components/common/DemoRoleSwitcher';
import { CartDrawer } from '@/components/common/CartDrawer';
import { NotificationBell } from '@/components/notifications/NotificationBell';
import { Button } from '@/components/ui/primitives';
import { ROLE_META } from '@/constants/status-meta';
import { cn } from '@/lib/format';
import { useAuthStore } from '@/stores/auth.store';
import { selectCartCount, useCartStore } from '@/stores/cart.store';

export function StorefrontLayout() {
  const user = useAuthStore((s) => s.user);
  const logout = useAuthStore((s) => s.logout);
  const items = useCartStore((s) => s.items);
  const setDrawerOpen = useCartStore((s) => s.setDrawerOpen);
  const cartCount = selectCartCount(items);
  const navigate = useNavigate();
  const qc = useQueryClient();

  function handleLogout() {
    logout();
    qc.clear();
    navigate('/', { replace: true });
  }

  return (
    <div className="min-h-screen flex flex-col bg-[#F7F8FA]">
      <header className="sticky top-0 z-40 bg-white/95 backdrop-blur border-b border-gray-200/80">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between gap-3">
          {/* Brand */}
          <Link to="/" className="flex items-center gap-2.5 shrink-0">
            <div className="h-9 w-9 rounded-xl bg-gradient-to-br from-[#EE4D2D] to-[#FF7337] text-white flex items-center justify-center shadow-sm">
              <UtensilsCrossed className="h-5 w-5" />
            </div>
            <div className="leading-tight">
              <span className="text-base font-extrabold tracking-tight text-gray-900">
                Food<span className="text-[#EE4D2D]">Fast</span>
              </span>
              <span className="hidden sm:block text-[10px] font-semibold text-gray-400 uppercase tracking-wider">
                Microservices Platform
              </span>
            </div>
          </Link>

          {/* Center nav */}
          <nav className="hidden md:flex items-center gap-1">
            <NavLink
              to="/"
              end
              className={({ isActive }) =>
                cn(
                  'px-3.5 py-2 rounded-xl text-xs font-semibold transition',
                  isActive ? 'bg-[#FFF1EE] text-[#EE4D2D]' : 'text-gray-600 hover:bg-gray-100',
                )
              }
            >
              Khám phá quán
            </NavLink>

            {user?.role === 'customer' && (
              <>
                <NavLink
                  to="/orders"
                  className={({ isActive }) =>
                    cn(
                      'px-3.5 py-2 rounded-xl text-xs font-semibold transition inline-flex items-center gap-1.5',
                      isActive ? 'bg-[#FFF1EE] text-[#EE4D2D]' : 'text-gray-600 hover:bg-gray-100',
                    )
                  }
                >
                  <ReceiptText className="h-3.5 w-3.5" />
                  Đơn hàng
                </NavLink>
                <NavLink
                  to="/wallet"
                  className={({ isActive }) =>
                    cn(
                      'px-3.5 py-2 rounded-xl text-xs font-semibold transition inline-flex items-center gap-1.5',
                      isActive ? 'bg-[#FFF1EE] text-[#EE4D2D]' : 'text-gray-600 hover:bg-gray-100',
                    )
                  }
                >
                  <Wallet className="h-3.5 w-3.5" />
                  Ví của tôi
                </NavLink>
              </>
            )}

            {user && user.role !== 'customer' && (
              <Link
                to={ROLE_META[user.role].homePath}
                className="px-3.5 py-2 rounded-xl text-xs font-semibold bg-gray-900 text-white hover:bg-gray-800 inline-flex items-center gap-1.5 transition"
              >
                {user.role === 'restaurant_owner' && <ChefHat className="h-3.5 w-3.5" />}
                {user.role === 'shipper' && <Truck className="h-3.5 w-3.5" />}
                {user.role === 'admin' && <ShieldCheck className="h-3.5 w-3.5" />}
                Vào cổng {ROLE_META[user.role].label}
              </Link>
            )}
          </nav>

          {/* Right actions */}
          <div className="flex items-center gap-2">
            {user && <AccountRoleSwitcher />}
            <DemoRoleSwitcher />

            {user?.role === 'customer' && (
              <button
                type="button"
                onClick={() => setDrawerOpen(true)}
                className="relative h-9 px-3 rounded-xl border border-gray-200 bg-white hover:border-[#EE4D2D]/40 hover:bg-[#FFF1EE]/50 inline-flex items-center gap-1.5 text-xs font-semibold text-gray-800 transition"
              >
                <ShoppingBag className="h-4 w-4 text-[#EE4D2D]" />
                <span className="hidden sm:inline">Giỏ hàng</span>
                {cartCount > 0 && (
                  <span className="h-5 min-w-5 px-1 rounded-full bg-[#EE4D2D] text-white text-[11px] font-bold flex items-center justify-center tabular-nums">
                    {cartCount}
                  </span>
                )}
              </button>
            )}

            <NotificationBell />

            {user ? (
              <div className="flex items-center gap-1.5 pl-1 border-l border-gray-200">
                <Link
                  to="/profile"
                  className="inline-flex items-center gap-2 px-2.5 py-1.5 rounded-xl hover:bg-gray-100 transition"
                >
                  <div className="h-7 w-7 rounded-full bg-[#FFF1EE] text-[#EE4D2D] font-bold text-xs flex items-center justify-center">
                    {user.fullName?.charAt(0)?.toUpperCase() || <UserIcon className="h-3.5 w-3.5" />}
                  </div>
                  <div className="hidden lg:block text-left leading-tight">
                    <p className="text-xs font-bold text-gray-900 max-w-[120px] truncate">{user.fullName}</p>
                    <p className="text-[10px] text-gray-500">{ROLE_META[user.role].label}</p>
                  </div>
                </Link>
                <button
                  type="button"
                  onClick={handleLogout}
                  title="Đăng xuất"
                  className="h-9 w-9 rounded-xl text-gray-400 hover:text-red-600 hover:bg-red-50 flex items-center justify-center transition"
                >
                  <LogOut className="h-4 w-4" />
                </button>
              </div>
            ) : (
              <div className="flex items-center gap-1.5">
                <Link to="/login">
                  <Button variant="outline" size="sm">
                    Đăng nhập
                  </Button>
                </Link>
                <Link to="/register" className="hidden sm:inline-block">
                  <Button size="sm">Đăng ký</Button>
                </Link>
              </div>
            )}
          </div>
        </div>

        {/* Mobile sub-nav for customer */}
        {user?.role === 'customer' && (
          <div className="md:hidden border-t border-gray-100 px-4 py-1.5 flex items-center gap-2 overflow-x-auto">
            <NavLink
              to="/"
              end
              className={({ isActive }) =>
                cn(
                  'px-3 py-1.5 rounded-lg text-xs font-semibold whitespace-nowrap',
                  isActive ? 'bg-[#FFF1EE] text-[#EE4D2D]' : 'text-gray-600',
                )
              }
            >
              Khám phá
            </NavLink>
            <NavLink
              to="/orders"
              className={({ isActive }) =>
                cn(
                  'px-3 py-1.5 rounded-lg text-xs font-semibold whitespace-nowrap',
                  isActive ? 'bg-[#FFF1EE] text-[#EE4D2D]' : 'text-gray-600',
                )
              }
            >
              Đơn hàng
            </NavLink>
            <NavLink
              to="/wallet"
              className={({ isActive }) =>
                cn(
                  'px-3 py-1.5 rounded-lg text-xs font-semibold whitespace-nowrap',
                  isActive ? 'bg-[#FFF1EE] text-[#EE4D2D]' : 'text-gray-600',
                )
              }
            >
              Ví tiền
            </NavLink>
            <NavLink
              to="/profile"
              className={({ isActive }) =>
                cn(
                  'px-3 py-1.5 rounded-lg text-xs font-semibold whitespace-nowrap',
                  isActive ? 'bg-[#FFF1EE] text-[#EE4D2D]' : 'text-gray-600',
                )
              }
            >
              Hồ sơ
            </NavLink>
          </div>
        )}
      </header>

      <main className="flex-1 max-w-7xl w-full mx-auto px-4 sm:px-6 py-6">
        <Outlet />
      </main>

      <footer className="border-t border-gray-200/80 bg-white mt-12">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 py-6 flex flex-col sm:flex-row items-center justify-between gap-3 text-xs text-gray-500">
          <div className="flex items-center gap-2">
            <span className="font-bold text-gray-800">FoodFast</span>
            <span>·</span>
            <span>Đồ án Phát triển phần mềm hướng dịch vụ (SOA / Microservices)</span>
          </div>
          <div className="flex items-center gap-4">
            <a
              href="http://localhost:8080/docs"
              target="_blank"
              rel="noreferrer"
              className="hover:text-[#EE4D2D] transition"
            >
              Swagger API
            </a>
            <a
              href="http://localhost:8500"
              target="_blank"
              rel="noreferrer"
              className="hover:text-[#EE4D2D] transition"
            >
              Consul UI
            </a>
            <a
              href="http://localhost:15672"
              target="_blank"
              rel="noreferrer"
              className="hover:text-[#EE4D2D] transition"
            >
              RabbitMQ
            </a>
          </div>
        </div>
      </footer>

      <CartDrawer />
    </div>
  );
}
