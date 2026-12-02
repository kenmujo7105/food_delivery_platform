import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { ChevronDown, ChevronRight, CreditCard, Package, Radio, RefreshCw, Truck } from 'lucide-react';
import { Button, Card, EmptyState, Skeleton } from '@/components/ui/primitives';
import { api } from '@/lib/api-client';
import { cn, formatShortTime } from '@/lib/format';

type EventGroup = 'all' | 'order' | 'payment' | 'delivery';

export function AdminEventsPage() {
  const [group, setGroup] = useState<EventGroup>('all');
  const [expandedId, setExpandedId] = useState<string | number | null>(null);

  const { data: events = [], isLoading, isFetching, refetch } = useQuery({
    queryKey: ['admin-saga-events'],
    queryFn: api.listNotifications,
    refetchInterval: 4_000,
    refetchIntervalInBackground: false,
  });

  const filtered =
    group === 'all' ? events : events.filter((e) => e.type.startsWith(`${group}.`));

  function badgeClass(type: string) {
    if (type.startsWith('payment.')) return 'bg-emerald-50 text-emerald-700 border-emerald-200';
    if (type.startsWith('delivery.')) return 'bg-sky-50 text-sky-700 border-sky-200';
    return 'bg-orange-50 text-[#EE4D2D] border-orange-200';
  }

  function iconFor(type: string) {
    if (type.startsWith('payment.')) return <CreditCard className="h-4 w-4 text-emerald-600" />;
    if (type.startsWith('delivery.')) return <Truck className="h-4 w-4 text-sky-600" />;
    return <Package className="h-4 w-4 text-[#EE4D2D]" />;
  }

  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-extrabold text-gray-900 flex items-center gap-2">
            <Radio className="h-6 w-6 text-[#EE4D2D]" />
            Luồng sự kiện Saga (RabbitMQ Live Feed)
          </h1>
          <p className="text-xs text-gray-500 mt-0.5">
            Theo dõi trực tiếp mọi Domain Event được Notification Service tiêu thụ từ RabbitMQ (100 sự kiện gần nhất).
          </p>
        </div>

        <div className="flex items-center gap-2">
          <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-emerald-50 text-emerald-700 border border-emerald-200 text-[11px] font-semibold">
            <span className="h-2 w-2 rounded-full bg-emerald-500 animate-ping" />
            Polling 4s
          </span>
          <Button variant="outline" size="sm" onClick={() => refetch()}>
            <RefreshCw className={cn('h-3.5 w-3.5', isFetching && 'animate-spin')} />
            Làm mới
          </Button>
        </div>
      </div>

      {/* Group Filters */}
      <div className="flex items-center gap-2 flex-wrap">
        {(
          [
            { key: 'all', label: `Tất cả (${events.length})` },
            { key: 'order', label: 'order.*' },
            { key: 'payment', label: 'payment.*' },
            { key: 'delivery', label: 'delivery.*' },
          ] as const
        ).map((tab) => (
          <button
            key={tab.key}
            type="button"
            onClick={() => setGroup(tab.key)}
            className={cn(
              'px-3.5 py-1.5 rounded-xl text-xs font-bold border transition',
              group === tab.key
                ? 'bg-gray-900 text-white border-gray-900'
                : 'bg-white text-gray-700 border-gray-200 hover:bg-gray-50',
            )}
          >
            {tab.label}
          </button>
        ))}
      </div>

      {isLoading ? (
        <Skeleton className="h-72 w-full" />
      ) : filtered.length === 0 ? (
        <EmptyState
          icon={<Radio className="h-6 w-6" />}
          title="Chưa ghi nhận sự kiện Saga nào"
          description="Thử đặt một đơn hàng mới hoặc chuyển trạng thái đơn để quan sát các sự kiện RabbitMQ chảy qua hệ thống."
        />
      ) : (
        <Card className="divide-y divide-gray-100 overflow-hidden">
          {filtered.map((ev) => {
            const expanded = expandedId === ev.id;
            return (
              <div key={String(ev.id)} className="hover:bg-gray-50/70 transition">
                <button
                  type="button"
                  onClick={() => setExpandedId(expanded ? null : ev.id)}
                  className="w-full px-4 py-3.5 text-left flex items-center justify-between gap-3"
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <div className="h-8 w-8 rounded-xl bg-gray-100 flex items-center justify-center shrink-0">
                      {iconFor(ev.type)}
                    </div>
                    <div className="min-w-0">
                      <div className="flex items-center gap-2 flex-wrap">
                        <span
                          className={cn(
                            'font-mono text-[11px] font-bold px-2 py-0.5 rounded-md border',
                            badgeClass(ev.type),
                          )}
                        >
                          {ev.type}
                        </span>
                        <span className="text-xs font-semibold text-gray-900">{ev.message}</span>
                      </div>
                      <p className="text-[11px] font-mono text-gray-400 mt-0.5">{formatShortTime(ev.createdAt)}</p>
                    </div>
                  </div>
                  <div className="text-gray-400 shrink-0">
                    {expanded ? <ChevronDown className="h-4 w-4" /> : <ChevronRight className="h-4 w-4" />}
                  </div>
                </button>

                {expanded && (
                  <div className="px-4 pb-4">
                    <pre className="rounded-xl bg-gray-950 text-emerald-300 text-[11px] font-mono p-3.5 overflow-x-auto">
                      {JSON.stringify(ev.payload || {}, null, 2)}
                    </pre>
                  </div>
                )}
              </div>
            );
          })}
        </Card>
      )}
    </div>
  );
}
