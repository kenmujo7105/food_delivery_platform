import { Platform } from 'react-native';
import { getItem, setItem } from './storage';
import type {
  AuthPublicConfig,
  AuthResponse,
  Delivery,
  DeliveryLocationUpdateResponse,
  DeliveryRouteResponse,
  DeliveryStatus,
  DeliveryTracking,
  DeliveryTrackingConfig,
  GoogleAuthResponse,
  LocationSource,
  HealthResponse,
  LoginResponse,
  MapAddressInput,
  MapSearchResult,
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
  RoleProfile,
  RoleProfileStatus,
  SelfServiceRole,
  User,
  UserAddress,
  UserRole,
  Wallet,
} from '@/types/api';

const STORAGE_API_URL_KEY = 'food_delivery_api_url';
const DEFAULT_API_URL =
  process.env.EXPO_PUBLIC_API_URL ||
  (Platform.OS === 'web' ? 'http://localhost:8080' : 'http://192.168.1.95:8080');

let currentBaseUrl = DEFAULT_API_URL.replace(/\/+$/, '');
let currentToken: string | null = null;
let onUnauthorized: (() => void) | null = null;

export function getApiBaseUrl(): string {
  return currentBaseUrl;
}

export async function initApiBaseUrl(): Promise<string> {
  const saved = await getItem(STORAGE_API_URL_KEY);
  if (saved && /^https?:\/\//i.test(saved.trim())) {
    currentBaseUrl = saved.trim().replace(/\/+$/, '');
  }
  return currentBaseUrl;
}

export async function setApiBaseUrl(url: string): Promise<string> {
  const normalized = url.trim().replace(/\/+$/, '');
  currentBaseUrl = normalized;
  await setItem(STORAGE_API_URL_KEY, normalized);
  return currentBaseUrl;
}

export function setAuthToken(token: string | null) {
  currentToken = token;
}

export function setUnauthorizedHandler(handler: (() => void) | null) {
  onUnauthorized = handler;
}

export class ApiError extends Error {
  status: number;
  details?: unknown;

  constructor(message: string, status: number, details?: unknown) {
    super(message);
    this.status = status;
    this.details = details;
  }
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
  const { method = 'GET', body, auth = true, timeoutMs = 12000 } = options;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);

  const headers: Record<string, string> = {
    Accept: 'application/json',
  };
  if (body !== undefined) {
    headers['Content-Type'] = 'application/json';
  }
  if (auth && currentToken) {
    headers.Authorization = `Bearer ${currentToken}`;
  }

  try {
    const res = await fetch(`${currentBaseUrl}${path}`, {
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
      if (res.status === 401 && auth && currentToken && onUnauthorized) {
        onUnauthorized();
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
      throw new ApiError(
        `Hết thời gian kết nối tới ${currentBaseUrl}. Kiểm tra Wi-Fi LAN hoặc Firewall cổng 8080.`,
        0,
      );
    }
    throw new ApiError(
      `Không thể kết nối tới ${currentBaseUrl}. Hãy kiểm tra Docker trên PC và địa chỉ Server URL.`,
      0,
    );
  } finally {
    clearTimeout(timer);
  }
}

export const api = {
  // System health
  health: () => request<HealthResponse>('/health', { auth: false, timeoutMs: 5000 }),

  // Auth & User
  authConfig: () => request<AuthPublicConfig>('/api/auth/config', { auth: false, timeoutMs: 5000 }),

  // OpenStreetMap Geocoding Proxy
  searchMapAddress: (q: string, limit = 6) => {
    const qs = new URLSearchParams({ q, limit: String(limit) });
    return request<MapSearchResult[]>(`/api/maps/search?${qs.toString()}`, {
      auth: false,
      timeoutMs: 10000,
    });
  },

  reverseMapAddress: (lat: number, lng: number) => {
    const qs = new URLSearchParams({ lat: String(lat), lng: String(lng) });
    return request<{ placeId: string | null; formattedAddress: string; latitude: number; longitude: number }>(
      `/api/maps/reverse?${qs.toString()}`,
      { auth: false, timeoutMs: 10000 },
    );
  },

  login: (
    email: string,
    password: string,
    options?: { preferredRole?: UserRole; selectRolePrompt?: boolean },
  ) =>
    request<LoginResponse>('/api/auth/login', {
      method: 'POST',
      body: { email, password, ...(options || {}) },
      auth: false,
    }),

  selectRole: (payload: {
    roleSelectionToken: string;
    role: UserRole;
    activateIfMissing?: boolean;
    displayName?: string;
    metadata?: Record<string, unknown>;
  }) =>
    request<AuthResponse>('/api/auth/select-role', {
      method: 'POST',
      body: payload,
      auth: false,
    }),

  switchRole: (role: UserRole) =>
    request<AuthResponse>('/api/auth/switch-role', {
      method: 'POST',
      body: { role },
    }),

  sendRegisterOtp: (payload: {
    email: string;
    password: string;
    fullName: string;
    phone: string;
    address: MapAddressInput;
    role?: SelfServiceRole;
    roles?: SelfServiceRole[];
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
    role?: SelfServiceRole;
    roles?: SelfServiceRole[];
    otp: string;
  }) =>
    request<AuthResponse>('/api/auth/register', {
      method: 'POST',
      body: payload,
      auth: false,
    }),

  addRoleToExistingAccount: (payload: {
    email: string;
    password?: string;
    role?: SelfServiceRole;
    roles?: SelfServiceRole[];
    otp: string;
    displayName?: string;
    metadata?: Record<string, unknown>;
  }) =>
    request<AuthResponse>('/api/auth/register/add-role', {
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
    request<{ message: string; resetToken: string; expiresInSeconds: number }>(
      '/api/auth/verify-reset-otp',
      {
        method: 'POST',
        body: { email, otp },
        auth: false,
      },
    ),

  resetPassword: (payload: { email: string; newPassword: string; otp?: string; resetToken?: string }) =>
    request<{ message: string }>('/api/auth/reset-password', {
      method: 'POST',
      body: payload,
      auth: false,
    }),

  googleAuth: (
    credential: string,
    options?: {
      role?: SelfServiceRole;
      roles?: SelfServiceRole[];
      intent?: 'login' | 'register';
      preferredRole?: UserRole;
      selectRolePrompt?: boolean;
    },
  ) =>
    request<GoogleAuthResponse>('/api/auth/google', {
      method: 'POST',
      body: { credential, ...(options || {}) },
      auth: false,
    }),

  googleComplete: (payload: {
    registrationToken: string;
    fullName: string;
    phone: string;
    address: MapAddressInput;
    role?: SelfServiceRole;
    roles?: SelfServiceRole[];
  }) =>
    request<AuthResponse>('/api/auth/google/complete', {
      method: 'POST',
      body: payload,
      auth: false,
    }),

  me: () => request<User>('/api/users/me'),

  updateProfile: (payload: { fullName?: string; phone?: string; address?: string }) =>
    request<User>('/api/users/me', { method: 'PUT', body: payload }),

  changePassword: (payload: { currentPassword?: string; newPassword: string }) =>
    request<void>('/api/users/me/password', { method: 'PUT', body: payload }),

  addMyRole: (payload: {
    role: SelfServiceRole;
    displayName?: string;
    metadata?: Record<string, unknown>;
    switchImmediately?: boolean;
  }) =>
    request<{
      profile: RoleProfile;
      roleProfiles: RoleProfile[];
      availableRolesToAdd: SelfServiceRole[];
      user: User;
      accessToken?: string;
    }>('/api/users/me/roles', { method: 'POST', body: payload }),

  updateMyRoleProfile: (
    role: UserRole,
    payload: { displayName?: string; contactPhone?: string; metadata?: Record<string, unknown> },
  ) =>
    request<{ profile: RoleProfile; user: User }>(`/api/users/me/roles/${role}`, {
      method: 'PATCH',
      body: payload,
    }),

  setDefaultRole: (role: UserRole) =>
    request<{ profile: RoleProfile; user: User }>(`/api/users/me/roles/${role}/default`, {
      method: 'PATCH',
    }),

  listUsers: (params?: { role?: UserRole; search?: string; page?: number; limit?: number }) => {
    const qs = new URLSearchParams();
    if (params?.role) qs.set('role', params.role);
    if (params?.search) qs.set('search', params.search);
    if (params?.page) qs.set('page', String(params.page));
    if (params?.limit) qs.set('limit', String(params.limit));
    const q = qs.toString();
    return request<PaginatedResponse<User>>(`/api/users${q ? `?${q}` : ''}`);
  },

  setUserStatus: (id: string, isActive: boolean) =>
    request<User>(`/api/users/${id}/status`, { method: 'PATCH', body: { isActive } }),

  setUserRoleStatus: (id: string, role: UserRole, status: RoleProfileStatus) =>
    request<User>(`/api/users/${id}/roles/${role}/status`, { method: 'PATCH', body: { status } }),

  listAddresses: () => request<UserAddress[]>('/api/users/me/addresses'),

  addAddress: (payload: MapAddressInput) =>
    request<UserAddress>('/api/users/me/addresses', { method: 'POST', body: payload }),

  updateAddress: (addressId: string, payload: MapAddressInput) =>
    request<UserAddress>(`/api/users/me/addresses/${addressId}`, { method: 'PUT', body: payload }),

  setDefaultAddress: (addressId: string) =>
    request<UserAddress>(`/api/users/me/addresses/${addressId}/default`, { method: 'PATCH' }),

  deleteAddress: (addressId: string) =>
    request<{ addresses: UserAddress[] }>(`/api/users/me/addresses/${addressId}`, { method: 'DELETE' }),

  // Restaurants & Menu
  listRestaurants: (params?: {
    search?: string;
    cuisine?: string;
    status?: RestaurantStatus;
    sort?: string;
    page?: number;
    limit?: number;
  }) => {
    const qs = new URLSearchParams();
    if (params?.search) qs.set('search', params.search);
    if (params?.cuisine) qs.set('cuisine', params.cuisine);
    if (params?.status) qs.set('status', params.status);
    if (params?.sort) qs.set('sort', params.sort);
    if (params?.page) qs.set('page', String(params.page));
    if (params?.limit) qs.set('limit', String(params.limit));
    const q = qs.toString();
    return request<PaginatedResponse<Restaurant>>(`/api/restaurants${q ? `?${q}` : ''}`);
  },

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
    cuisines?: string[];
    deliveryFee?: number;
    minOrder?: number;
    estimatedDeliveryMinutes?: number;
  }) =>
    request<Restaurant>('/api/restaurants', {
      method: 'POST',
      body: payload,
    }),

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
      cuisines: string[];
      deliveryFee: number;
      minOrder: number;
      estimatedDeliveryMinutes: number;
    }>,
  ) =>
    request<Restaurant>(`/api/restaurants/${id}`, {
      method: 'PUT',
      body: payload,
    }),

  toggleRestaurantOpen: (id: string, isOpen: boolean) =>
    request<Restaurant>(`/api/restaurants/${id}/open`, {
      method: 'PATCH',
      body: { isOpen },
    }),

  setRestaurantStatus: (id: string, status: RestaurantStatus) =>
    request<Restaurant>(`/api/restaurants/${id}/status`, {
      method: 'PATCH',
      body: { status },
    }),

  addMenuItem: (
    restaurantId: string,
    payload: { name: string; price: number; category?: string; description?: string; imageUrl?: string },
  ) =>
    request<MenuItem>(`/api/restaurants/${restaurantId}/menu`, {
      method: 'POST',
      body: payload,
    }),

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
  ) =>
    request<MenuItem>(`/api/menu-items/${id}`, {
      method: 'PUT',
      body: payload,
    }),

  toggleMenuItemAvailability: (id: string, isAvailable: boolean) =>
    request<MenuItem>(`/api/menu-items/${id}/availability`, {
      method: 'PATCH',
      body: { isAvailable },
    }),

  deleteMenuItem: (id: string) =>
    request<void>(`/api/menu-items/${id}`, {
      method: 'DELETE',
    }),

  // Orders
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
  }) =>
    request<Order>('/api/orders', {
      method: 'POST',
      body: payload,
    }),

  myOrders: (params?: { status?: string; limit?: number }) => {
    const qs = new URLSearchParams();
    if (params?.status) qs.set('status', params.status);
    if (params?.limit) qs.set('limit', String(params.limit));
    const q = qs.toString();
    return request<PaginatedResponse<Order>>(`/api/orders/me${q ? `?${q}` : ''}`);
  },

  restaurantOrders: (params?: { status?: string; limit?: number }) => {
    const qs = new URLSearchParams();
    if (params?.status) qs.set('status', params.status);
    if (params?.limit) qs.set('limit', String(params.limit));
    const q = qs.toString();
    return request<PaginatedResponse<Order>>(`/api/orders/restaurant${q ? `?${q}` : ''}`);
  },

  allOrders: (params?: { status?: string; page?: number; limit?: number }) => {
    const qs = new URLSearchParams();
    if (params?.status) qs.set('status', params.status);
    if (params?.page) qs.set('page', String(params.page));
    if (params?.limit) qs.set('limit', String(params.limit));
    const q = qs.toString();
    return request<PaginatedResponse<Order>>(`/api/orders${q ? `?${q}` : ''}`);
  },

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

  // Wallet & Payments
  getWallet: () => request<Wallet>('/api/wallets/me'),

  topUpWallet: (amount: number) =>
    request<Wallet>('/api/wallets/me/top-up', {
      method: 'POST',
      body: { amount },
    }),

  myPayments: (params?: { status?: PaymentRecordStatus; page?: number; limit?: number }) => {
    const qs = new URLSearchParams();
    if (params?.status) qs.set('status', params.status);
    if (params?.page) qs.set('page', String(params.page));
    if (params?.limit) qs.set('limit', String(params.limit));
    const q = qs.toString();
    return request<PaginatedResponse<PaymentRecord>>(`/api/payments/me${q ? `?${q}` : ''}`);
  },

  allPayments: (params?: { status?: PaymentRecordStatus; page?: number; limit?: number }) => {
    const qs = new URLSearchParams();
    if (params?.status) qs.set('status', params.status);
    if (params?.page) qs.set('page', String(params.page));
    if (params?.limit) qs.set('limit', String(params.limit));
    const q = qs.toString();
    return request<PaginatedResponse<PaymentRecord>>(`/api/payments${q ? `?${q}` : ''}`);
  },

  getPaymentByOrder: (orderId: string) =>
    request<PaymentRecord>(`/api/payments/order/${orderId}`),

  // Deliveries
  listDeliveries: () => request<Delivery[]>('/api/deliveries'),

  updateDeliveryStatus: (id: number, status: DeliveryStatus, reason?: string) =>
    request<Delivery>(`/api/deliveries/${id}/status`, {
      method: 'PATCH',
      body: { status, ...(reason ? { reason } : {}) },
    }),

  getDeliveryConfig: () => request<DeliveryTrackingConfig>('/api/deliveries/config'),

  getDeliveryRoute: (id: number) => request<DeliveryRouteResponse>(`/api/deliveries/${id}/route`),

  postShipperLocation: (
    id: number,
    body: { lat: number; lng: number; heading?: number | null; source?: LocationSource },
  ) =>
    request<DeliveryLocationUpdateResponse>(`/api/deliveries/${id}/location`, {
      method: 'POST',
      body,
    }),

  trackOrderDelivery: (orderId: string) =>
    request<DeliveryTracking>(`/api/deliveries/track/${orderId}`),

  // Notifications
  listNotifications: () => request<NotificationItem[]>('/api/notifications'),
};
