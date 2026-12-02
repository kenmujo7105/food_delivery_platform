import type {
  DeliveryStatus,
  OrderStatus,
  PaymentRecordStatus,
  PaymentStatus,
  RestaurantStatus,
  UserRole,
} from '@/types/api';

export interface StatusMeta {
  label: string;
  className: string;
  dotColor: string;
  step?: number;
}

export const ORDER_STATUS_META: Record<OrderStatus, StatusMeta> = {
  pending_payment: {
    label: 'Chờ thanh toán',
    className: 'bg-amber-50 text-amber-700 border-amber-200',
    dotColor: 'bg-amber-500',
    step: 0,
  },
  placed: {
    label: 'Đã đặt đơn',
    className: 'bg-blue-50 text-blue-700 border-blue-200',
    dotColor: 'bg-blue-500',
    step: 1,
  },
  confirmed: {
    label: 'Quán xác nhận',
    className: 'bg-indigo-50 text-indigo-700 border-indigo-200',
    dotColor: 'bg-indigo-500',
    step: 2,
  },
  preparing: {
    label: 'Đang chế biến',
    className: 'bg-orange-50 text-orange-700 border-orange-200',
    dotColor: 'bg-orange-500',
    step: 3,
  },
  ready_for_pickup: {
    label: 'Sẵn sàng lấy',
    className: 'bg-purple-50 text-purple-700 border-purple-200',
    dotColor: 'bg-purple-500',
    step: 4,
  },
  delivering: {
    label: 'Đang giao hàng',
    className: 'bg-sky-50 text-sky-700 border-sky-200',
    dotColor: 'bg-sky-500',
    step: 5,
  },
  delivered: {
    label: 'Đã giao hàng',
    className: 'bg-emerald-50 text-emerald-700 border-emerald-200',
    dotColor: 'bg-emerald-500',
    step: 6,
  },
  cancelled: {
    label: 'Đã huỷ',
    className: 'bg-red-50 text-red-700 border-red-200',
    dotColor: 'bg-red-500',
    step: -1,
  },
};

export const ORDER_TIMELINE_STEPS: { status: OrderStatus; label: string; shortLabel: string }[] = [
  { status: 'pending_payment', label: 'Chờ thanh toán', shortLabel: 'Thanh toán' },
  { status: 'placed', label: 'Đã đặt đơn', shortLabel: 'Đã đặt' },
  { status: 'confirmed', label: 'Quán xác nhận', shortLabel: 'Xác nhận' },
  { status: 'preparing', label: 'Đang chế biến', shortLabel: 'Chế biến' },
  { status: 'ready_for_pickup', label: 'Chờ shipper lấy', shortLabel: 'Sẵn sàng' },
  { status: 'delivering', label: 'Đang giao hàng', shortLabel: 'Đang giao' },
  { status: 'delivered', label: 'Giao thành công', shortLabel: 'Hoàn tất' },
];

export const PAYMENT_STATUS_META: Record<PaymentStatus, StatusMeta> = {
  pending: {
    label: 'Đang xử lý',
    className: 'bg-amber-50 text-amber-700 border-amber-200',
    dotColor: 'bg-amber-500',
  },
  paid: {
    label: 'Đã thanh toán',
    className: 'bg-emerald-50 text-emerald-700 border-emerald-200',
    dotColor: 'bg-emerald-500',
  },
  cod: {
    label: 'Thu tiền khi nhận (COD)',
    className: 'bg-blue-50 text-blue-700 border-blue-200',
    dotColor: 'bg-blue-500',
  },
  failed: {
    label: 'Thanh toán thất bại',
    className: 'bg-red-50 text-red-700 border-red-200',
    dotColor: 'bg-red-500',
  },
  refund_pending: {
    label: 'Đang hoàn tiền',
    className: 'bg-orange-50 text-orange-700 border-orange-200',
    dotColor: 'bg-orange-500',
  },
  refunded: {
    label: 'Đã hoàn tiền',
    className: 'bg-emerald-50 text-emerald-700 border-emerald-200',
    dotColor: 'bg-emerald-500',
  },
};

export const PAYMENT_RECORD_STATUS_META: Record<PaymentRecordStatus, StatusMeta> = {
  pending: {
    label: 'Đang chờ',
    className: 'bg-amber-50 text-amber-700 border-amber-200',
    dotColor: 'bg-amber-500',
  },
  succeeded: {
    label: 'Thành công',
    className: 'bg-emerald-50 text-emerald-700 border-emerald-200',
    dotColor: 'bg-emerald-500',
  },
  failed: {
    label: 'Thất bại',
    className: 'bg-red-50 text-red-700 border-red-200',
    dotColor: 'bg-red-500',
  },
  refunded: {
    label: 'Đã hoàn tiền',
    className: 'bg-purple-50 text-purple-700 border-purple-200',
    dotColor: 'bg-purple-500',
  },
  cancelled: {
    label: 'Đã huỷ',
    className: 'bg-gray-100 text-gray-600 border-gray-200',
    dotColor: 'bg-gray-400',
  },
};

export const DELIVERY_STATUS_META: Record<DeliveryStatus, StatusMeta> = {
  pending: {
    label: 'Chờ nhận đơn',
    className: 'bg-amber-50 text-amber-700 border-amber-200',
    dotColor: 'bg-amber-500',
  },
  picking_up: {
    label: 'Đang tới quán',
    className: 'bg-purple-50 text-purple-700 border-purple-200',
    dotColor: 'bg-purple-500',
  },
  delivering: {
    label: 'Đang giao khách',
    className: 'bg-sky-50 text-sky-700 border-sky-200',
    dotColor: 'bg-sky-500',
  },
  delivered: {
    label: 'Đã giao xong',
    className: 'bg-emerald-50 text-emerald-700 border-emerald-200',
    dotColor: 'bg-emerald-500',
  },
  failed: {
    label: 'Giao thất bại',
    className: 'bg-red-50 text-red-700 border-red-200',
    dotColor: 'bg-red-500',
  },
};

export const RESTAURANT_STATUS_META: Record<RestaurantStatus, StatusMeta> = {
  pending: {
    label: 'Chờ duyệt',
    className: 'bg-amber-50 text-amber-700 border-amber-200',
    dotColor: 'bg-amber-500',
  },
  approved: {
    label: 'Đã duyệt',
    className: 'bg-emerald-50 text-emerald-700 border-emerald-200',
    dotColor: 'bg-emerald-500',
  },
  rejected: {
    label: 'Bị từ chối',
    className: 'bg-red-50 text-red-700 border-red-200',
    dotColor: 'bg-red-500',
  },
  suspended: {
    label: 'Tạm đình chỉ',
    className: 'bg-gray-100 text-gray-700 border-gray-300',
    dotColor: 'bg-gray-500',
  },
};

export const ROLE_META: Record<UserRole, { label: string; homePath: string; badgeClass: string }> = {
  customer: {
    label: 'Khách hàng',
    homePath: '/',
    badgeClass: 'bg-orange-50 text-[#EE4D2D] border-orange-200',
  },
  restaurant_owner: {
    label: 'Chủ quán',
    homePath: '/owner/orders',
    badgeClass: 'bg-indigo-50 text-indigo-700 border-indigo-200',
  },
  shipper: {
    label: 'Shipper',
    homePath: '/shipper/deliveries',
    badgeClass: 'bg-sky-50 text-sky-700 border-sky-200',
  },
  admin: {
    label: 'Quản trị viên',
    homePath: '/admin/dashboard',
    badgeClass: 'bg-purple-50 text-purple-700 border-purple-200',
  },
};

export const ACTOR_LABELS: Record<string, string> = {
  customer: 'Khách hàng',
  restaurant_owner: 'Chủ quán',
  shipper: 'Shipper',
  admin: 'Quản trị viên',
  system: 'Hệ thống (Saga)',
};
