export type SelfServiceRole = 'customer' | 'restaurant_owner' | 'shipper';
export type UserRole = SelfServiceRole | 'admin';
export type RoleProfileStatus = 'active' | 'pending_verification' | 'suspended';

export interface RoleProfile {
  id: string;
  userId: string;
  role: UserRole;
  displayName: string;
  contactPhone?: string | null;
  status: RoleProfileStatus;
  metadata: Record<string, unknown>;
  isDefault: boolean;
  createdAt?: string;
  updatedAt?: string;
}

export interface UserAddress {
  id: string;
  userId?: string;
  label: string;
  formattedAddress: string;
  detail?: string | null;
  latitude: number;
  longitude: number;
  placeId?: string | null;
  isDefault: boolean;
  createdAt?: string;
  updatedAt?: string;
}

export interface MapAddressInput {
  label?: string;
  formattedAddress: string;
  detail?: string | null;
  latitude: number;
  longitude: number;
  placeId?: string | null;
  isDefault?: boolean;
}

export interface User {
  id: string;
  email: string;
  fullName: string;
  phone?: string | null;
  address?: string | null;
  addresses?: UserAddress[];
  defaultAddress?: UserAddress | null;
  role: UserRole;
  activeRole?: UserRole;
  activeProfile?: RoleProfile | null;
  defaultRole?: UserRole;
  lastActiveRole?: UserRole;
  roles?: UserRole[];
  roleProfiles?: RoleProfile[];
  availableRolesToAdd?: SelfServiceRole[];
  avatarUrl?: string | null;
  authProvider?: 'local' | 'google';
  emailVerified?: boolean;
  hasPassword?: boolean;
  isActive?: boolean;
  createdAt?: string;
  updatedAt?: string;
}

export interface AuthResponse {
  accessToken: string;
  user: User;
  isNewUser?: boolean;
  activatedRole?: boolean;
  addedRoles?: SelfServiceRole[];
}

export interface RoleSelectionChallenge {
  requiresRoleSelection: true;
  roleSelectionToken: string;
  accountSummary: {
    id: string;
    email: string;
    fullName: string;
    avatarUrl?: string | null;
  };
  roles: UserRole[];
  roleProfiles: RoleProfile[];
  availableRolesToAdd: SelfServiceRole[];
  requestedRole?: UserRole;
  requestedRoleStatus?: 'can_activate' | 'conflict';
  conflictReason?: string | null;
}

export type LoginResponse = (AuthResponse & { requiresRoleSelection?: false }) | RoleSelectionChallenge;

export interface AuthPublicConfig {
  googleClientId: string | null;
  googleEnabled: boolean;
  mapProvider?: 'openstreetmap';
  otpEmailConfigured: boolean;
  roleRules?: {
    selfServiceRoles: SelfServiceRole[];
    maxSelfServiceRoles: number;
    mutuallyExclusive: [SelfServiceRole, SelfServiceRole][];
  };
}

export interface MapSearchResult {
  placeId: string | null;
  shortName: string;
  formattedAddress: string;
  latitude: number;
  longitude: number;
}

export interface OtpSentResponse {
  mode?: 'register' | 'add_role';
  existingAccount?: boolean;
  existingRoles?: UserRole[];
  requestedRoles?: SelfServiceRole[];
  message: string;
  email: string;
  expiresInSeconds: number;
  resendAfterSeconds: number;
  deliveryMode: 'smtp' | 'dev';
  devOtp?: string;
}

export interface GoogleAuthResponse {
  needsRegistration: boolean;
  isNewUser?: boolean;
  requiresRoleSelection?: boolean;
  roleSelectionToken?: string;
  accountSummary?: RoleSelectionChallenge['accountSummary'];
  roles?: UserRole[];
  roleProfiles?: RoleProfile[];
  availableRolesToAdd?: SelfServiceRole[];
  requestedRole?: UserRole;
  requestedRoleStatus?: 'can_activate' | 'conflict';
  conflictReason?: string | null;
  accessToken?: string;
  user?: User;
  addedRoles?: SelfServiceRole[];
  registrationToken?: string;
  googleProfile?: {
    email: string;
    fullName: string;
    avatarUrl?: string | null;
  };
}

export type RestaurantStatus = 'pending' | 'approved' | 'rejected' | 'suspended';

export interface Restaurant {
  id: string;
  ownerId: string;
  name: string;
  description?: string;
  address: string;
  latitude?: number | null;
  longitude?: number | null;
  placeId?: string | null;
  phone?: string;
  imageUrl?: string;
  cuisines: string[];
  rating: number;
  ratingCount: number;
  deliveryFee: number;
  minOrder?: number;
  estimatedDeliveryMinutes: number;
  isOpen: boolean;
  status: RestaurantStatus;
  createdAt?: string;
  updatedAt?: string;
}

export interface MenuItem {
  id: string;
  restaurantId: string;
  name: string;
  description?: string;
  price: number;
  imageUrl?: string;
  category?: string;
  isAvailable: boolean;
}

export type OrderStatus =
  | 'pending_payment'
  | 'placed'
  | 'confirmed'
  | 'preparing'
  | 'ready_for_pickup'
  | 'delivering'
  | 'delivered'
  | 'cancelled';

export type PaymentMethod = 'wallet' | 'cod';
export type PaymentStatus = 'pending' | 'paid' | 'cod' | 'failed' | 'refund_pending' | 'refunded';
export type PaymentRecordStatus = 'pending' | 'succeeded' | 'failed' | 'refunded' | 'cancelled';

export interface OrderItem {
  menuItemId: string;
  name: string;
  price: number;
  quantity: number;
  subtotal: number;
}

export interface OrderHistoryEntry {
  status: OrderStatus;
  actor: string;
  note?: string | null;
  at: string;
}

export interface Order {
  id: string;
  customerId: string;
  restaurant: {
    id: string;
    name: string;
    ownerId: string;
    address?: string | null;
    latitude?: number | null;
    longitude?: number | null;
  };
  shipperId?: string | null;
  status: OrderStatus;
  payment: {
    method: PaymentMethod;
    status: PaymentStatus;
    id?: string | null;
  };
  subtotal: number;
  deliveryFee: number;
  total: number;
  deliveryAddress: string;
  deliveryLat?: number | null;
  deliveryLng?: number | null;
  deliveryPlaceId?: string | null;
  phone: string;
  note?: string | null;
  cancelReason?: string | null;
  createdAt: string;
  updatedAt: string;
  items?: OrderItem[];
  history?: OrderHistoryEntry[];
}

export interface PaginatedResponse<T> {
  items: T[];
  total: number;
  page: number;
  limit: number;
}

export interface WalletTransaction {
  id: string;
  type: string;
  amount: number;
  balanceAfter?: number;
  description?: string;
  createdAt: string;
}

export interface Wallet {
  userId?: string;
  balance: number;
  updatedAt?: string;
  transactions?: WalletTransaction[];
}

export interface PaymentRecord {
  id: string;
  orderId: string;
  customerId: string;
  amount: number;
  method: PaymentMethod;
  status: PaymentRecordStatus;
  failureReason?: string | null;
  createdAt: string;
  updatedAt: string;
}

export type DeliveryStatus = 'pending' | 'picking_up' | 'delivering' | 'delivered' | 'failed';
export type LocationSource = 'gps' | 'simulated';

export interface Delivery {
  id: number;
  order_id: string;
  status: DeliveryStatus;
  shipper_id?: string | null;
  customer_address?: string | null;
  customer_lat?: number | null;
  customer_lng?: number | null;
  restaurant_address?: string | null;
  restaurant_lat?: number | null;
  restaurant_lng?: number | null;
  restaurant_name?: string | null;
  customer_phone?: string | null;
  total?: number | null;
  payment_method?: PaymentMethod | null;
  order_status?: string | null;
  shipper_lat?: number | null;
  shipper_lng?: number | null;
  shipper_heading?: number | null;
  location_source?: LocationSource | null;
  location_updated_at?: string | null;
  route_distance_m?: number | null;
  route_duration_s?: number | null;
  created_at: string;
  updated_at: string;
}

export interface DeliveryTrackingConfig {
  demoMode: boolean;
  enforceGeofence: boolean;
  geofenceMeters: number;
  simulateTickMs: number;
  simulateSteps: number;
}

export interface DeliveryRouteResponse {
  deliveryId: number;
  orderId: string;
  origin: {
    lat: number;
    lng: number;
    address?: string | null;
    name?: string | null;
  };
  destination: {
    lat: number;
    lng: number;
    address?: string | null;
  };
  coordinates: [number, number][];
  distanceMeters: number | null;
  durationSeconds: number | null;
  provider: string;
}

export interface DeliveryLocationUpdateResponse {
  deliveryId: number;
  orderId: string;
  lat: number;
  lng: number;
  heading: number | null;
  source: LocationSource;
  updatedAt: string;
  remainingMeters: number | null;
  etaSeconds: number | null;
  progress: number;
  distanceToCustomerMeters: number | null;
  withinGeofence: boolean;
  throttled?: boolean;
  nearbyNotified?: boolean;
}

export interface DeliveryTracking {
  deliveryId: number;
  orderId: string;
  status: DeliveryStatus;
  orderStatus?: string | null;
  shipperId?: string | null;
  restaurant: {
    name?: string | null;
    address?: string | null;
    lat?: number | null;
    lng?: number | null;
  };
  customer: {
    address?: string | null;
    lat?: number | null;
    lng?: number | null;
  };
  shipper: {
    lat: number;
    lng: number;
    heading?: number | null;
    source?: LocationSource;
    updatedAt?: string | null;
  } | null;
  route: {
    coordinates: [number, number][];
    distanceMeters?: number | null;
    durationSeconds?: number | null;
  } | null;
  remainingMeters?: number | null;
  etaSeconds?: number | null;
  progress: number;
  distanceToCustomerMeters?: number | null;
  withinGeofence: boolean;
  geofenceMeters: number;
  enforceGeofence: boolean;
}

export interface NotificationItem {
  id: string | number;
  type: string;
  message: string;
  payload?: Record<string, unknown>;
  recipients?: string[];
  createdAt: string;
}

export interface ServiceHealth {
  name: string;
  status: string;
  target?: string;
  error?: string;
  uptime?: number;
}

export interface HealthResponse {
  gateway: string;
  services: ServiceHealth[];
}
