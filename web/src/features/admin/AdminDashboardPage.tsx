import { Link } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import {
  Activity,
  ArrowRight,
  CheckCircle2,
  ClipboardList,
  CreditCard,
  ExternalLink,
  RefreshCw,
  Server,
  Store,
  Users,
  XCircle,
} from 'lucide-react';
import { Button, Card, Skeleton } from '@/components/ui/primitives';
import { api } from '@/lib/api-client';
import { cn, formatVnd } from '@/lib/format';

export function AdminDashboardPage() {
  const { data: health, isLoading: loadingHealth, isFetching, refetch } = useQuery({
    queryKey: ['admin-health'],
    queryFn: api.health,
    refetchInterval: 15_000,
    refetchIntervalInBackground: false,
  });

  const { data: usersData } = useQuery({
    queryKey: ['admin-kpi-users'],
    queryFn: () => api.listUsers({ limit: 1 }),
  });

  const { data: pendingRests } = useQuery({
    queryKey: ['admin-kpi-pending-rests'],
    queryFn: () => api.listRestaurants({ status: 'pending', limit: 1 }),
  });

  const { data: approvedRests } = useQuery({
    queryKey: ['admin-kpi-approved-rests'],
    queryFn: () => api.listRestaurants({ status: 'approved', limit: 1 }),
  });

  const { data: ordersData } = useQuery({
    queryKey: ['admin-kpi-orders'],
    queryFn: () => api.allOrders({ limit: 1 }),
  });

  const { data: paymentsData } = useQuery({
    queryKey: ['admin-kpi-payments'],
    queryFn: () => api.allPayments({ status: 'succeeded', limit: 100 }),
  });

  const totalRevenue = (paymentsData?.items ?? []).reduce((sum, p) => sum + (p.amount || 0), 0);

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-extrabold text-gray-900">Trung tâm điều hành SOA & Hệ thống</h1>
          <p className="text-xs text-gray-500 mt-0.5">
            Giám sát trạng thái 6 Microservices qua Consul, duyệt quán mới và theo dõi hiệu suất toàn nền tảng.
          </p>
        </div>
        <Button variant="outline" size="sm" onClick={() => refetch()}>
          <RefreshCw className={cn('h-3.5 w-3.5', isFetching && 'animate-spin')} />
          Kiểm tra Health
        </Button>
      </div>

      {/* KPI Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
        <Card className="p-5">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-gray-500">Tổng người dùng</span>
            <div className="h-9 w-9 rounded-xl bg-blue-50 text-blue-600 flex items-center justify-center">
              <Users className="h-4 w-4" />
            </div>
          </div>
          <p className="text-2xl font-extrabold text-gray-900 tabular-nums mt-3">{usersData?.total ?? '—'}</p>
          <Link to="/admin/users" className="text-xs font-semibold text-[#EE4D2D] hover:underline inline-flex items-center gap-1 mt-2">
            Quản lý tài khoản <ArrowRight className="h-3 w-3" />
          </Link>
        </Card>

        <Card className="p-5">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-gray-500">Nhà hàng (Đã duyệt / Chờ)</span>
            <div className="h-9 w-9 rounded-xl bg-amber-50 text-amber-600 flex items-center justify-center">
              <Store className="h-4 w-4" />
            </div>
          </div>
          <p className="text-2xl font-extrabold text-gray-900 tabular-nums mt-3">
            {approvedRests?.total ?? '—'}{' '}
            <span className="text-sm font-bold text-amber-600">
              / {pendingRests?.total ?? 0} chờ duyệt
            </span>
          </p>
          <Link to="/admin/restaurants" className="text-xs font-semibold text-[#EE4D2D] hover:underline inline-flex items-center gap-1 mt-2">
            Duyệt nhà hàng <ArrowRight className="h-3 w-3" />
          </Link>
        </Card>

        <Card className="p-5">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-gray-500">Tổng đơn hàng</span>
            <div className="h-9 w-9 rounded-xl bg-orange-50 text-[#EE4D2D] flex items-center justify-center">
              <ClipboardList className="h-4 w-4" />
            </div>
          </div>
          <p className="text-2xl font-extrabold text-gray-900 tabular-nums mt-3">{ordersData?.total ?? '—'}</p>
          <Link to="/admin/operations" className="text-xs font-semibold text-[#EE4D2D] hover:underline inline-flex items-center gap-1 mt-2">
            Giám sát đơn hàng <ArrowRight className="h-3 w-3" />
          </Link>
        </Card>

        <Card className="p-5">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-gray-500">Giao dịch thành công</span>
            <div className="h-9 w-9 rounded-xl bg-emerald-50 text-emerald-600 flex items-center justify-center">
              <CreditCard className="h-4 w-4" />
            </div>
          </div>
          <p className="text-2xl font-extrabold text-emerald-700 tabular-nums mt-3">{formatVnd(totalRevenue)}</p>
          <p className="text-[11px] text-gray-400 mt-2">{paymentsData?.total ?? 0} thanh toán thành công</p>
        </Card>
      </div>

      {/* Microservices Health Grid */}
      <Card className="p-6 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <div>
            <h2 className="text-base font-extrabold text-gray-900 flex items-center gap-2">
              <Activity className="h-4 w-4 text-[#EE4D2D]" />
              Trạng thái Microservices (Service Discovery qua Consul)
            </h2>
            <p className="text-xs text-gray-500 mt-0.5">
              Dữ liệu realtime từ <span className="font-mono">GET /health</span> trên API Gateway
            </p>
          </div>
          <span
            className={cn(
              'px-3 py-1 rounded-full text-xs font-bold border self-start',
              health?.gateway === 'UP'
                ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                : 'bg-red-50 text-red-700 border-red-200',
            )}
          >
            API Gateway: {health?.gateway || 'UNKNOWN'}
          </span>
        </div>

        {loadingHealth ? (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
            {Array.from({ length: 6 }).map((_, i) => (
              <Skeleton key={i} className="h-24 w-full" />
            ))}
          </div>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3.5">
            {(health?.services || []).map((svc) => {
              const isUp = svc.status === 'UP';
              return (
                <div
                  key={svc.name}
                  className={cn(
                    'rounded-2xl border p-4 flex items-start justify-between gap-3 transition',
                    isUp ? 'bg-emerald-50/40 border-emerald-200/80' : 'bg-red-50/60 border-red-200',
                  )}
                >
                  <div className="min-w-0">
                    <div className="flex items-center gap-2">
                      <Server className={cn('h-4 w-4 shrink-0', isUp ? 'text-emerald-600' : 'text-red-600')} />
                      <h3 className="text-sm font-bold text-gray-900 truncate">{svc.name}</h3>
                    </div>
                    <p className="text-[11px] font-mono text-gray-500 mt-1 truncate">
                      {svc.target || svc.error || 'Chưa phân giải được'}
                    </p>
                  </div>
                  <span
                    className={cn(
                      'inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-bold shrink-0',
                      isUp ? 'bg-emerald-600 text-white' : 'bg-red-600 text-white',
                    )}
                  >
                    {isUp ? <CheckCircle2 className="h-3 w-3" /> : <XCircle className="h-3 w-3" />}
                    {svc.status}
                  </span>
                </div>
              );
            })}
          </div>
        )}
      </Card>

      {/* Infrastructure Quick Links */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        {[
          {
            title: 'Swagger API Tổng hợp',
            desc: 'Tài liệu OpenAPI gộp từ 6 Microservices qua API Gateway',
            url: 'http://localhost:8080/docs',
            badge: ':8080/docs',
          },
          {
            title: 'HashiCorp Consul UI',
            desc: 'Xem Service Registry, Health Check & cân bằng tải round-robin',
            url: 'http://localhost:8500',
            badge: ':8500',
          },
          {
            title: 'RabbitMQ Management',
            desc: 'Giám sát Exchange, Queues & sự kiện Saga (guest / guest)',
            url: 'http://localhost:15672',
            badge: ':15672',
          },
        ].map((item) => (
          <a
            key={item.title}
            href={item.url}
            target="_blank"
            rel="noreferrer"
            className="block group"
          >
            <Card className="p-5 h-full hover:border-[#EE4D2D]/50 hover:shadow-md transition flex flex-col justify-between">
              <div>
                <div className="flex items-center justify-between">
                  <span className="font-mono text-[11px] font-bold px-2 py-0.5 rounded bg-gray-100 text-gray-600">
                    {item.badge}
                  </span>
                  <ExternalLink className="h-4 w-4 text-gray-400 group-hover:text-[#EE4D2D]" />
                </div>
                <h3 className="text-sm font-bold text-gray-900 mt-3 group-hover:text-[#EE4D2D] transition">
                  {item.title}
                </h3>
                <p className="text-xs text-gray-500 mt-1">{item.desc}</p>
              </div>
            </Card>
          </a>
        ))}
      </div>
    </div>
  );
}
