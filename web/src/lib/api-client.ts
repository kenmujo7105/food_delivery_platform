import { useAuthStore } from '@/stores/auth.store';
import type {
  AuthPublicConfig,
  AuthResponse,
  Delivery,
  DeliveryStatus,
  GoogleAuthResponse,
  HealthResponse,
  MapAddressInput,
  MenuItem,
  NotificationItem,
  Order,
  OrderStatus,
  OtpSentResponse,
  PaginatedResponse,
  PaymentMethod,
  PaymentRecord,
  PaymentRecordStatus,
  Restaurant,
  RestaurantStatus,
  User,
  UserAddress,
  UserRole,
  Wallet,
} from '@/types/api';

const BASE_URL = (import.meta.env.VITE_API_URL || '').replace(/\/+$/, '');

export class ApiError extends Error {
  status: number;
  details?: unknown;

  constructor(message: string, status: number, details?: unknown) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.details = details;
  }
}

let unauthorizedCallback: (() => void) | null = null;
export function registerUnauthorizedCallback(cb: (() => void) | null) {
  unauthorizedCallback = cb;
}

async function request<T>(
  path: string,
  options: {
    method?: string;
    body?: unknown;
    auth?: boolean;
    timeoutMs?: number;
  } = {},
): Promise<T> {
  const { method = 'GET', body, auth = true, timeoutMs = 15000 } = options;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);

  const headers: Record<string, string> = {
    Accept: 'application/json',
  };
  if (body !== undefined) {
    headers['Content-Type'] = 'application/json';
  }
  const token = useAuthStore.getState().token;
  if (auth && token) {
    headers.Authorization = `Bearer ${token}`;
  }

  try {
    const res = await fetch(`${BASE_URL}${path}`, {
      method,
      headers,
      body: body !== undefined ? JSON.stringify(body) : undefined,
      signal: controller.signal,
    });

    if (res.status === 204) {
      return undefined as T;
    }

    const text = await res.text();
    let data: any = null;
    try {
      data = text ? JSON.parse(text) : null;
    } catch {
      data = text;
    }

    if (!res.ok) {
      if (res.status === 401 && auth && token) {
        useAuthStore.getState().logout();
        unauthorizedCallback?.();
      }
      const message =
        data?.error?.message ||
        (typeof data?.error === 'string' ? data.error : null) ||
        data?.message ||
        `Lỗi máy chủ (${res.status})`;
      throw new ApiError(message, res.status, data?.error?.details);
    }

    return data as T;
  } catch (err: any) {
    if (err instanceof ApiError) throw err;
    if (err?.name === 'AbortError') {
      throw new ApiError('Yêu cầu quá thời gian chờ. Vui lòng kiểm tra kết nối tới API Gateway.', 0);
    }
    throw new ApiError('Không thể kết nối tới API Gateway (:8080). Hãy chắc chắn hệ thống Docker đang chạy.', 0);
  } finally {
    clearTimeout(timer);
  }
}

function buildQuery(params?: Record<string, string | number | boolean | undefined | null>) {
  if (!params) return '';
  const qs = new URLSearchParams();
  for (const [key, value] of Object.entries(params)) {
    if (value !== undefined && value !== null && value !== '') {
      qs.set(key, String(value));
    }
  }
  const str = qs.toString();
  return str ? `?${str}` : '';
}

export const api = {
  // ───────────── System Health ─────────────
  health: () => request<HealthResponse>('/health', { auth: false, timeoutMs: 5000 }),

  // ───────────── Auth & Users ─────────────
  authConfig: () => request<AuthPublicConfig>('/api/auth/config', { auth: false, timeoutMs: 5000 }),

  login: (email: string, password: string) =>
    request<AuthResponse>('/api/auth/login', {
      method: 'POST',
      body: { email, password },
      auth: false,
    }),

  sendRegisterOtp: (payload: {
    email: string;
    password: string;
    fullName: string;
    phone: string;
    address: MapAddressInput;
    role?: 'customer' | 'restaurant_owner' | 'shipper';
  }) =>
    request<OtpSentResponse>('/api/auth/register/send-otp', {
      method: 'POST',
      body: payload,
      auth: false,
    }),

  register: (payload: {
    email: string;
    password: string;
    fullName: string;
    phone: string;
    address: MapAddressInput;
    role?: 'customer' | 'restaurant_owner' | 'shipper';
    otp: string;
  }) =>
    request<AuthResponse>('/api/auth/register', {
      method: 'POST',
      body: payload,
      auth: false,
    }),

  forgotPassword: (email: string) =>
    request<OtpSentResponse>('/api/auth/forgot-password', {
      method: 'POST',
      body: { email },
      auth: false,
    }),

  verifyResetOtp: (email: string, otp: string) =>
    request<{ message: string; resetToken: string; expiresInSeconds: number }>('/api/auth/verify-reset-otp', {
      method: 'POST',
      body: { email, otp },
      auth: false,
    }),

  resetPassword: (payload: { email: string; newPassword: string; otp?: string; resetToken?: string }) =>
    request<{ message: string }>('/api/auth/reset-password', {
      method: 'POST',
      body: payload,
      auth: false,
    }),

  googleAuth: (credential: string, role?: 'customer' | 'restaurant_owner' | 'shipper') =>
    request<GoogleAuthResponse>('/api/auth/google', {
      method: 'POST',
      body: { credential, ...(role ? { role } : {}) },
      auth: false,
    }),

  googleComplete: (payload: {
    registrationToken: string;
    fullName: string;
    phone: string;
    address: MapAddressInput;
    role?: 'customer' | 'restaurant_owner' | 'shipper';
  }) =>
    request<AuthResponse>('/api/auth/google/complete', {
      method: 'POST',
      body: payload,
      auth: false,
    }),

  me: () => request<User>('/api/users/me'),

  updateProfile: (payload: { fullName?: string; phone?: string; address?: string }) =>
    request<User>('/api/users/me', { method: 'PUT', body: payload }),

  listAddresses: () => request<UserAddress[]>('/api/users/me/addresses'),

  addAddress: (payload: MapAddressInput) =>
    request<UserAddress>('/api/users/me/addresses', { method: 'POST', body: payload }),

  updateAddress: (addressId: string, payload: MapAddressInput) =>
    request<UserAddress>(`/api/users/me/addresses/${addressId}`, { method: 'PUT', body: payload }),

  setDefaultAddress: (addressId: string) =>
    request<UserAddress>(`/api/users/me/addresses/${addressId}/default`, { method: 'PATCH' }),

  deleteAddress: (addressId: string) =>
    request<{ addresses: UserAddress[] }>(`/api/users/me/addresses/${addressId}`, { method: 'DELETE' }),

  changePassword: (payload: { currentPassword?: string; newPassword: string }) =>
    request<void>('/api/users/me/password', { method: 'PUT', body: payload }),

  listUsers: (params?: { role?: UserRole; search?: string; page?: number; limit?: number }) =>
    request<PaginatedResponse<User>>(`/api/users${buildQuery(params)}`),

  setUserStatus: (id: string, isActive: boolean) =>
    request<User>(`/api/users/${id}/status`, { method: 'PATCH', body: { isActive } }),

  // ───────────── Restaurants & Menu ─────────────
  listRestaurants: (params?: {
    search?: string;
    cuisine?: string;
    status?: RestaurantStatus;
    sort?: 'rating' | 'newest' | 'deliveryFee';
    page?: number;
    limit?: number;
  }) => request<PaginatedResponse<Restaurant>>(`/api/restaurants${buildQuery(params)}`),

  listCuisines: () => request<string[]>('/api/restaurants/cuisines'),

  getRestaurant: (id: string) => request<Restaurant>(`/api/restaurants/${id}`),

  getRestaurantMenu: (id: string) => request<MenuItem[]>(`/api/restaurants/${id}/menu`),

  myRestaurants: () => request<Restaurant[]>('/api/restaurants/mine'),

  createRestaurant: (payload: {
    name: string;
    description?: string;
    address: string;
    latitude?: number | null;
    longitude?: number | null;
    placeId?: string | null;
    phone?: string;
    imageUrl?: string;
    cuisines?: string[];
    deliveryFee?: number;
    minOrder?: number;
    estimatedDeliveryMinutes?: number;
  }) => request<Restaurant>('/api/restaurants', { method: 'POST', body: payload }),

  updateRestaurant: (
    id: string,
    payload: Partial<{
      name: string;
      description: string;
      address: string;
      latitude: number | null;
      longitude: number | null;
      placeId: string | null;
      phone: string;
      imageUrl: string;
      cuisines: string[];
      deliveryFee: number;
      minOrder: number;
      estimatedDeliveryMinutes: number;
    }>,
  ) => request<Restaurant>(`/api/restaurants/${id}`, { method: 'PUT', body: payload }),

  toggleRestaurantOpen: (id: string, isOpen: boolean) =>
    request<Restaurant>(`/api/restaurants/${id}/open`, { method: 'PATCH', body: { isOpen } }),

  setRestaurantStatus: (id: string, status: RestaurantStatus) =>
    request<Restaurant>(`/api/restaurants/${id}/status`, { method: 'PATCH', body: { status } }),

  addMenuItem: (
    restaurantId: string,
    payload: {
      name: string;
      price: number;
      category?: string;
      description?: string;
      imageUrl?: string;
      isAvailable?: boolean;
    },
  ) => request<MenuItem>(`/api/restaurants/${restaurantId}/menu`, { method: 'POST', body: payload }),

  updateMenuItem: (
    id: string,
    payload: Partial<{
      name: string;
      price: number;
      category: string;
      description: string;
      imageUrl: string;
      isAvailable: boolean;
    }>,
  ) => request<MenuItem>(`/api/menu-items/${id}`, { method: 'PUT', body: payload }),

  toggleMenuItemAvailability: (id: string, isAvailable: boolean) =>
    request<MenuItem>(`/api/menu-items/${id}/availability`, {
      method: 'PATCH',
      body: { isAvailable },
    }),

  deleteMenuItem: (id: string) => request<void>(`/api/menu-items/${id}`, { method: 'DELETE' }),

  // ───────────── Orders ─────────────
  createOrder: (payload: {
    restaurantId: string;
    items: { menuItemId: string; quantity: number }[];
    deliveryAddress: string;
    deliveryLat?: number | null;
    deliveryLng?: number | null;
    deliveryPlaceId?: string | null;
    phone: string;
    note?: string;
    paymentMethod: PaymentMethod;
  }) => request<Order>('/api/orders', { method: 'POST', body: payload }),

  myOrders: (params?: { status?: string; page?: number; limit?: number }) =>
    request<PaginatedResponse<Order>>(`/api/orders/me${buildQuery(params)}`),

  restaurantOrders: (params?: { status?: string; restaurantId?: string; page?: number; limit?: number }) =>
    request<PaginatedResponse<Order>>(`/api/orders/restaurant${buildQuery(params)}`),

  allOrders: (params?: { status?: string; restaurantId?: string; page?: number; limit?: number }) =>
    request<PaginatedResponse<Order>>(`/api/orders${buildQuery(params)}`),

  getOrder: (id: string) => request<Order>(`/api/orders/${id}`),

  cancelOrder: (id: string, reason?: string) =>
    request<Order>(`/api/orders/${id}/cancel`, {
      method: 'POST',
      body: reason ? { reason } : {},
    }),

  updateOrderStatus: (id: string, status: OrderStatus, note?: string) =>
    request<Order>(`/api/orders/${id}/status`, {
      method: 'PATCH',
      body: { status, ...(note ? { note } : {}) },
    }),

  // ───────────── Wallets & Payments ─────────────
  getWallet: () => request<Wallet>('/api/wallets/me'),

  topUpWallet: (amount: number) =>
    request<Wallet>('/api/wallets/me/top-up', { method: 'POST', body: { amount } }),

  myPayments: (params?: { status?: PaymentRecordStatus; page?: number; limit?: number }) =>
    request<PaginatedResponse<PaymentRecord>>(`/api/payments/me${buildQuery(params)}`),

  allPayments: (params?: { status?: PaymentRecordStatus; page?: number; limit?: number }) =>
    request<PaginatedResponse<PaymentRecord>>(`/api/payments${buildQuery(params)}`),

  getPaymentByOrder: (orderId: string) => request<PaymentRecord>(`/api/payments/order/${orderId}`),

  // ───────────── Deliveries ─────────────
  listDeliveries: () => request<Delivery[]>('/api/deliveries'),

  updateDeliveryStatus: (id: number, status: DeliveryStatus) =>
    request<Delivery>(`/api/deliveries/${id}/status`, { method: 'PATCH', body: { status } }),

  // ───────────── Notifications ─────────────
  listNotifications: () => request<NotificationItem[]>('/api/notifications'),
};
