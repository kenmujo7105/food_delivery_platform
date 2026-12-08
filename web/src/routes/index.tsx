import { Navigate, Route, Routes } from 'react-router-dom';
import { StorefrontLayout } from '@/layouts/StorefrontLayout';
import { WorkspaceLayout } from '@/layouts/WorkspaceLayout';
import { RequireAuth, RequireRole } from '@/routes/guards';

import { ForgotPasswordPage } from '@/features/auth/ForgotPasswordPage';
import { LoginPage } from '@/features/auth/LoginPage';
import { RegisterPage } from '@/features/auth/RegisterPage';
import { ProfilePage } from '@/features/profile/ProfilePage';

import { HomePage } from '@/features/customer/HomePage';
import { RestaurantDetailPage } from '@/features/customer/RestaurantDetailPage';
import { CheckoutPage } from '@/features/customer/CheckoutPage';
import { OrdersPage } from '@/features/customer/OrdersPage';
import { OrderDetailPage } from '@/features/customer/OrderDetailPage';
import { WalletPage } from '@/features/customer/WalletPage';

import { OwnerOrdersKanbanPage } from '@/features/owner/OwnerOrdersKanbanPage';
import { OwnerRestaurantsPage } from '@/features/owner/OwnerRestaurantsPage';
import { OwnerMenuPage } from '@/features/owner/OwnerMenuPage';

import { ShipperDeliveriesPage } from '@/features/shipper/ShipperDeliveriesPage';

import { AdminDashboardPage } from '@/features/admin/AdminDashboardPage';
import { AdminRestaurantsPage } from '@/features/admin/AdminRestaurantsPage';
import { AdminUsersPage } from '@/features/admin/AdminUsersPage';
import { AdminOperationsPage } from '@/features/admin/AdminOperationsPage';
import { AdminEventsPage } from '@/features/admin/AdminEventsPage';

export function AppRoutes() {
  return (
    <Routes>
      {/* Auth */}
      <Route path="/login" element={<LoginPage />} />
      <Route path="/register" element={<RegisterPage />} />
      <Route path="/forgot-password" element={<ForgotPasswordPage />} />
      <Route path="/reset-password" element={<ForgotPasswordPage />} />

      {/* Public & Customer Storefront */}
      <Route element={<StorefrontLayout />}>
        <Route path="/" element={<HomePage />} />
        <Route path="/restaurants/:id" element={<RestaurantDetailPage />} />

        {/* Authenticated shared / customer routes */}
        <Route element={<RequireAuth />}>
          <Route path="/profile" element={<ProfilePage />} />
          <Route path="/orders/:id" element={<OrderDetailPage />} />
        </Route>

        <Route element={<RequireRole allowed={['customer']} />}>
          <Route path="/checkout" element={<CheckoutPage />} />
          <Route path="/orders" element={<OrdersPage />} />
          <Route path="/wallet" element={<WalletPage />} />
        </Route>
      </Route>

      {/* Restaurant Owner Workspace */}
      <Route element={<RequireRole allowed={['restaurant_owner']} />}>
        <Route path="/owner" element={<WorkspaceLayout role="restaurant_owner" />}>
          <Route index element={<Navigate to="/owner/orders" replace />} />
          <Route path="orders" element={<OwnerOrdersKanbanPage />} />
          <Route path="restaurants" element={<OwnerRestaurantsPage />} />
          <Route path="restaurants/:id/menu" element={<OwnerMenuPage />} />
          <Route path="profile" element={<ProfilePage />} />
        </Route>
      </Route>

      {/* Shipper Workspace */}
      <Route element={<RequireRole allowed={['shipper']} />}>
        <Route path="/shipper" element={<WorkspaceLayout role="shipper" />}>
          <Route index element={<Navigate to="/shipper/deliveries" replace />} />
          <Route path="deliveries" element={<ShipperDeliveriesPage />} />
          <Route path="profile" element={<ProfilePage />} />
        </Route>
      </Route>

      {/* Admin Portal */}
      <Route element={<RequireRole allowed={['admin']} />}>
        <Route path="/admin" element={<WorkspaceLayout role="admin" />}>
          <Route index element={<Navigate to="/admin/dashboard" replace />} />
          <Route path="dashboard" element={<AdminDashboardPage />} />
          <Route path="restaurants" element={<AdminRestaurantsPage />} />
          <Route path="users" element={<AdminUsersPage />} />
          <Route path="operations" element={<AdminOperationsPage />} />
          <Route path="events" element={<AdminEventsPage />} />
          <Route path="profile" element={<ProfilePage />} />
        </Route>
      </Route>

      {/* Fallback */}
      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  );
}
