import {
  DELIVERY_STATUS_META,
  ORDER_STATUS_META,
  PAYMENT_RECORD_STATUS_META,
  PAYMENT_STATUS_META,
  RESTAURANT_STATUS_META,
  ROLE_META,
  type StatusMeta,
} from '@/constants/status-meta';
import { cn } from '@/lib/format';
import type {
  DeliveryStatus,
  OrderStatus,
  PaymentRecordStatus,
  PaymentStatus,
  RestaurantStatus,
  UserRole,
} from '@/types/api';

function Pill({ meta, className }: { meta?: StatusMeta; className?: string }) {
  if (!meta) return null;
  return (
    <span
      className={cn(
        'inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-xs font-semibold border whitespace-nowrap',
        meta.className,
        className,
      )}
    >
      <span className={cn('h-1.5 w-1.5 rounded-full shrink-0', meta.dotColor)} />
      {meta.label}
    </span>
  );
}

export function OrderStatusBadge({ status, className }: { status: OrderStatus; className?: string }) {
  return <Pill meta={ORDER_STATUS_META[status]} className={className} />;
}

export function PaymentStatusBadge({ status, className }: { status: PaymentStatus; className?: string }) {
  return <Pill meta={PAYMENT_STATUS_META[status]} className={className} />;
}

export function PaymentRecordStatusBadge({
  status,
  className,
}: {
  status: PaymentRecordStatus;
  className?: string;
}) {
  return <Pill meta={PAYMENT_RECORD_STATUS_META[status]} className={className} />;
}

export function DeliveryStatusBadge({ status, className }: { status: DeliveryStatus; className?: string }) {
  return <Pill meta={DELIVERY_STATUS_META[status]} className={className} />;
}

export function RestaurantStatusBadge({
  status,
  className,
}: {
  status: RestaurantStatus;
  className?: string;
}) {
  return <Pill meta={RESTAURANT_STATUS_META[status]} className={className} />;
}

export function RoleBadge({ role, className }: { role: UserRole; className?: string }) {
  const meta = ROLE_META[role];
  if (!meta) return null;
  return (
    <span
      className={cn(
        'inline-flex items-center px-2 py-0.5 rounded-full text-[11px] font-semibold border whitespace-nowrap',
        meta.badgeClass,
        className,
      )}
    >
      {meta.label}
    </span>
  );
}
