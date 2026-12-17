import type {
  DeliveryStatus,
  OrderStatus,
  PaymentRecordStatus,
  PaymentStatus,
  RestaurantStatus,
  UserRole,
} from '@/types/api';

export const COLORS = {
  primary: '#EE4D2D',
  primaryDark: '#D73211',
  primarySoft: '#FFF1EE',
  secondary: '#1F2937',
  bg: '#F6F7F9',
  card: '#FFFFFF',
  border: '#E5E7EB',
  text: '#111827',
  textMuted: '#6B7280',
  textLight: '#9CA3AF',
  success: '#10B981',
  successSoft: '#ECFDF5',
  warning: '#F59E0B',
  warningSoft: '#FFFBEB',
  info: '#3B82F6',
  infoSoft: '#EFF6FF',
  danger: '#EF4444',
  dangerSoft: '#FEF2F2',
};

export const ORDER_STATUS_META: Record<
  OrderStatus,
  { label: string; color: string; bg: string; step: number }
> = {
  pending_payment: { label: 'Chờ thanh toán', color: '#D97706', bg: '#FEF3C7', step: 0 },
  placed: { label: 'Đã đặt đơn', color: '#2563EB', bg: '#DBEAFE', step: 1 },
  confirmed: { label: 'Quán xác nhận', color: '#4F46E5', bg: '#E0E7FF', step: 2 },
  preparing: { label: 'Đang chế biến', color: '#EA580C', bg: '#FFEDD5', step: 3 },
  ready_for_pickup: { label: 'Sẵn sàng lấy', color: '#9333EA', bg: '#F3E8FF', step: 4 },
  delivering: { label: 'Đang giao hàng', color: '#0284C7', bg: '#E0F2FE', step: 5 },
  delivered: { label: 'Đã giao hàng', color: '#059669', bg: '#D1FAE5', step: 6 },
  cancelled: { label: 'Đã huỷ', color: '#DC2626', bg: '#FEE2E2', step: -1 },
};

export const PAYMENT_STATUS_META: Record<PaymentStatus, { label: string; color: string; bg: string }> = {
  pending: { label: 'Đang xử lý', color: '#D97706', bg: '#FEF3C7' },
  paid: { label: 'Đã thanh toán', color: '#059669', bg: '#D1FAE5' },
  cod: { label: 'Thanh toán khi nhận', color: '#2563EB', bg: '#DBEAFE' },
  failed: { label: 'Thanh toán thất bại', color: '#DC2626', bg: '#FEE2E2' },
  refund_pending: { label: 'Đang hoàn tiền', color: '#EA580C', bg: '#FFEDD5' },
  refunded: { label: 'Đã hoàn tiền', color: '#059669', bg: '#D1FAE5' },
};

export const DELIVERY_STATUS_META: Record<DeliveryStatus, { label: string; color: string; bg: string }> = {
  pending: { label: 'Chờ nhận đơn', color: '#D97706', bg: '#FEF3C7' },
  picking_up: { label: 'Đang tới quán', color: '#7C3AED', bg: '#EDE9FE' },
  delivering: { label: 'Đang giao khách', color: '#0284C7', bg: '#E0F2FE' },
  delivered: { label: 'Đã giao xong', color: '#059669', bg: '#D1FAE5' },
  failed: { label: 'Giao thất bại', color: '#DC2626', bg: '#FEE2E2' },
};

export const PAYMENT_RECORD_STATUS_META: Record<
  PaymentRecordStatus,
  { label: string; color: string; bg: string }
> = {
  pending: { label: 'Đang chờ', color: '#D97706', bg: '#FEF3C7' },
  succeeded: { label: 'Thành công', color: '#059669', bg: '#D1FAE5' },
  failed: { label: 'Thất bại', color: '#DC2626', bg: '#FEE2E2' },
  refunded: { label: 'Đã hoàn tiền', color: '#0284C7', bg: '#E0F2FE' },
  cancelled: { label: 'Đã huỷ', color: '#6B7280', bg: '#F3F4F6' },
};

export const RESTAURANT_STATUS_META: Record<
  RestaurantStatus,
  { label: string; color: string; bg: string }
> = {
  pending: { label: 'Chờ duyệt', color: '#D97706', bg: '#FEF3C7' },
  approved: { label: 'Đã duyệt', color: '#059669', bg: '#D1FAE5' },
  rejected: { label: 'Bị từ chối', color: '#DC2626', bg: '#FEE2E2' },
  suspended: { label: 'Tạm đình chỉ', color: '#7C3AED', bg: '#EDE9FE' },
};

export const ACTOR_LABELS: Record<string, string> = {
  customer: 'Khách hàng',
  restaurant_owner: 'Chủ quán',
  shipper: 'Shipper',
  admin: 'Quản trị viên',
  system: 'Hệ thống (Saga)',
};

export const ROLE_LABELS: Record<UserRole, string> = {
  customer: 'Khách hàng',
  restaurant_owner: 'Chủ quán',
  shipper: 'Shipper',
  admin: 'Quản trị viên',
};

export const DEMO_ACCOUNTS: { label: string; sub: string; email: string; role: UserRole; icon: string; multi?: boolean }[] = [
  { label: 'Khách hàng', sub: 'customer@food.local', email: 'customer@food.local', role: 'customer', icon: '🛍️' },
  { label: 'Chủ quán 1', sub: 'Phở, Cơm tấm, Bánh mì', email: 'owner@food.local', role: 'restaurant_owner', icon: '🍜' },
  { label: 'Chủ quán 2', sub: 'Sushi, Pizza, Trà sữa', email: 'owner2@food.local', role: 'restaurant_owner', icon: '🍣' },
  { label: 'Shipper', sub: 'shipper@food.local', email: 'shipper@food.local', role: 'shipper', icon: '🛵' },
  { label: 'Quản trị viên', sub: 'admin@food.local', email: 'admin@food.local', role: 'admin', icon: '🛡️' },
  { label: 'Khách + Chủ quán', sub: '2 vai trò · 1 email', email: 'owner-customer@food.local', role: 'customer', icon: '✨', multi: true },
  { label: 'Khách + Shipper', sub: '2 vai trò · 1 email', email: 'shipper-customer@food.local', role: 'customer', icon: '⚡', multi: true },
];

const CURATED_IMAGES: Record<string, { url: string; emoji: string; accent: string }> = {
  'pho.jpg': {
    url: 'https://images.unsplash.com/photo-1582878826629-29b7ad1cdc43?auto=format&fit=crop&w=800&q=80',
    emoji: '🍜',
    accent: '#FEF3C7',
  },
  'com-tam.jpg': {
    url: 'https://images.unsplash.com/photo-1512058564366-18510be2db19?auto=format&fit=crop&w=800&q=80',
    emoji: '🍛',
    accent: '#FFEDD5',
  },
  'banh-mi.jpg': {
    url: 'https://images.unsplash.com/photo-1600454309261-3dc9b7597637?auto=format&fit=crop&w=800&q=80',
    emoji: '🥖',
    accent: '#FEF9C3',
  },
  'sushi.jpg': {
    url: 'https://images.unsplash.com/photo-1579871494447-9811cf80d66c?auto=format&fit=crop&w=800&q=80',
    emoji: '🍣',
    accent: '#FCE7F3',
  },
  'pizza.jpg': {
    url: 'https://images.unsplash.com/photo-1565299624946-b28f40a0ae38?auto=format&fit=crop&w=800&q=80',
    emoji: '🍕',
    accent: '#FEE2E2',
  },
  'tra-sua.jpg': {
    url: 'https://images.unsplash.com/photo-1558857563-b371033873b8?auto=format&fit=crop&w=800&q=80',
    emoji: '🧋',
    accent: '#EDE9FE',
  },
};

export function resolveRestaurantMedia(imageUrl?: string, name?: string) {
  if (imageUrl && /^https?:\/\//i.test(imageUrl)) {
    return { url: imageUrl, emoji: '🍽️', accent: '#FFF1EE' };
  }
  const fileName = imageUrl?.split('/').pop()?.toLowerCase() || '';
  if (CURATED_IMAGES[fileName]) {
    return CURATED_IMAGES[fileName];
  }
  const lower = (name || '').toLowerCase();
  if (lower.includes('phở') || lower.includes('bún')) return CURATED_IMAGES['pho.jpg'];
  if (lower.includes('cơm')) return CURATED_IMAGES['com-tam.jpg'];
  if (lower.includes('bánh mì')) return CURATED_IMAGES['banh-mi.jpg'];
  if (lower.includes('sushi')) return CURATED_IMAGES['sushi.jpg'];
  if (lower.includes('pizza')) return CURATED_IMAGES['pizza.jpg'];
  if (lower.includes('trà')) return CURATED_IMAGES['tra-sua.jpg'];
  return {
    url: 'https://images.unsplash.com/photo-1504674900247-0877df9cc836?auto=format&fit=crop&w=800&q=80',
    emoji: '🍽️',
    accent: '#FFF1EE',
  };
}

export function formatVnd(amount?: number | null): string {
  if (amount == null || Number.isNaN(amount)) return '0đ';
  return `${Math.round(amount).toLocaleString('vi-VN')}đ`;
}

export function formatTime(iso?: string | null): string {
  if (!iso) return '';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  return d.toLocaleString('vi-VN', {
    hour: '2-digit',
    minute: '2-digit',
    day: '2-digit',
    month: '2-digit',
  });
}
