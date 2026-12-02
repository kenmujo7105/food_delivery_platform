import { useEffect, useRef, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Bell, CreditCard, Package, RefreshCw, Truck } from 'lucide-react';
import { api } from '@/lib/api-client';
import { cn, formatShortTime } from '@/lib/format';
import { useAuthStore } from '@/stores/auth.store';

function eventIcon(type: string) {
  if (type.startsWith('payment.')) return <CreditCard className="h-4 w-4 text-emerald-600" />;
  if (type.startsWith('delivery.')) return <Truck className="h-4 w-4 text-sky-600" />;
  return <Package className="h-4 w-4 text-[#EE4D2D]" />;
}

export function NotificationBell() {
  const user = useAuthStore((s) => s.user);
  const [open, setOpen] = useState(false);
  const [seenId, setSeenId] = useState<string | number | null>(() => localStorage.getItem('foodfast_notif_seen'));
  const ref = useRef<HTMLDivElement>(null);

  const { data: items = [], isFetching, refetch } = useQuery({
    queryKey: ['notifications', user?.id],
    queryFn: api.listNotifications,
    enabled: !!user,
    refetchInterval: 10_000,
    refetchIntervalInBackground: false,
  });

  useEffect(() => {
    const onDocClick = (e: MouseEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener('mousedown', onDocClick);
    return () => document.removeEventListener('mousedown', onDocClick);
  }, []);

  if (!user) return null;

  const latestId = items[0]?.id ?? null;
  const hasUnread = latestId !== null && String(latestId) !== String(seenId);

  function toggle() {
    const next = !open;
    setOpen(next);
    if (next && latestId !== null) {
      setSeenId(latestId);
      localStorage.setItem('foodfast_notif_seen', String(latestId));
    }
  }

  return (
    <div ref={ref} className="relative">
      <button
        type="button"
        onClick={toggle}
        aria-label="Thông báo"
        className="relative h-9 w-9 rounded-xl border border-gray-200 bg-white hover:bg-gray-50 flex items-center justify-center text-gray-600 transition"
      >
        <Bell className="h-4 w-4" />
        {hasUnread && (
          <span className="absolute top-1.5 right-1.5 h-2 w-2 rounded-full bg-[#EE4D2D] ring-2 ring-white" />
        )}
      </button>

      {open && (
        <div className="absolute right-0 mt-2 w-80 sm:w-96 bg-white rounded-2xl shadow-xl border border-gray-200 overflow-hidden z-50">
          <div className="flex items-center justify-between px-4 py-3 border-b border-gray-100">
            <div>
              <h4 className="text-xs font-bold text-gray-900">Thông báo sự kiện Saga</h4>
              <p className="text-[11px] text-gray-500">Đồng bộ từ RabbitMQ Notification Service</p>
            </div>
            <button
              type="button"
              onClick={() => refetch()}
              className="p-1.5 rounded-lg text-gray-400 hover:text-gray-700 hover:bg-gray-100"
              title="Làm mới"
            >
              <RefreshCw className={cn('h-3.5 w-3.5', isFetching && 'animate-spin')} />
            </button>
          </div>
          <div className="max-h-96 overflow-y-auto divide-y divide-gray-100">
            {items.length === 0 ? (
              <div className="py-10 text-center text-xs text-gray-500">Chưa có thông báo nào</div>
            ) : (
              items.slice(0, 20).map((n) => (
                <div key={String(n.id)} className="px-4 py-3 hover:bg-gray-50/80 flex items-start gap-3">
                  <div className="h-8 w-8 rounded-xl bg-gray-100 flex items-center justify-center shrink-0 mt-0.5">
                    {eventIcon(n.type)}
                  </div>
                  <div className="min-w-0 flex-1">
                    <p className="text-xs font-medium text-gray-900 leading-relaxed">{n.message}</p>
                    <div className="flex items-center gap-2 mt-1">
                      <span className="text-[10px] font-mono px-1.5 py-0.5 rounded bg-gray-100 text-gray-600">
                        {n.type}
                      </span>
                      <span className="text-[10px] text-gray-400">{formatShortTime(n.createdAt)}</span>
                    </div>
                  </div>
                </div>
              ))
            )}
          </div>
        </div>
      )}
    </div>
  );
}
