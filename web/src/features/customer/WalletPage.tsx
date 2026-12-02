import { useState } from 'react';
import { Link } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { ArrowDownLeft, ArrowUpRight, CreditCard, PlusCircle, RefreshCw, Wallet as WalletIcon } from 'lucide-react';
import { toast } from 'sonner';
import { PaymentRecordStatusBadge } from '@/components/common/StatusBadge';
import { Button, Card, EmptyState, ErrorState, Input, Pagination, Skeleton } from '@/components/ui/primitives';
import { api } from '@/lib/api-client';
import { cn, formatDateTime, formatVnd, shortId } from '@/lib/format';

const QUICK_AMOUNTS = [50000, 100000, 200000, 500000, 1000000];

export function WalletPage() {
  const [customAmount, setCustomAmount] = useState('100000');
  const [tab, setTab] = useState<'wallet' | 'payments'>('wallet');
  const [payPage, setPayPage] = useState(1);
  const qc = useQueryClient();

  const {
    data: wallet,
    isLoading: loadingWallet,
    isError: errorWallet,
    error: walletErr,
    refetch: refetchWallet,
  } = useQuery({
    queryKey: ['wallet'],
    queryFn: api.getWallet,
  });

  const { data: paymentsData, isLoading: loadingPayments, refetch: refetchPayments } = useQuery({
    queryKey: ['my-payments', payPage],
    queryFn: () => api.myPayments({ page: payPage, limit: 10 }),
  });

  const topUpMutation = useMutation({
    mutationFn: (amount: number) => api.topUpWallet(amount),
    onSuccess: (updated) => {
      qc.setQueryData(['wallet'], updated);
      toast.success(`Nạp tiền thành công! Số dư mới: ${formatVnd(updated.balance)}`);
    },
    onError: (err: any) => toast.error(err?.message || 'Nạp tiền thất bại'),
  });

  function handleCustomTopUp(e: React.FormEvent) {
    e.preventDefault();
    const num = Number(customAmount);
    if (!Number.isInteger(num) || num < 10000 || num > 10000000) {
      toast.error('Số tiền nạp phải là số nguyên từ 10.000đ đến 10.000.000đ');
      return;
    }
    topUpMutation.mutate(num);
  }

  return (
    <div className="max-w-4xl mx-auto space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-extrabold text-gray-900">Ví điện tử & Thanh toán</h1>
          <p className="text-xs text-gray-500 mt-0.5">
            Quản lý số dư ví Payment Service, nạp tiền giả lập và tra cứu lịch sử thanh toán / hoàn tiền.
          </p>
        </div>
        <Button
          variant="outline"
          size="sm"
          onClick={() => {
            refetchWallet();
            refetchPayments();
          }}
        >
          <RefreshCw className="h-3.5 w-3.5" />
          Làm mới
        </Button>
      </div>

      {/* Balance & Top-up */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        <div className="lg:col-span-5 rounded-3xl bg-gradient-to-br from-gray-950 via-gray-900 to-[#3B1811] text-white p-6 flex flex-col justify-between shadow-lg">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-gray-300">Ví FoodFast Pay</span>
            <WalletIcon className="h-5 w-5 text-[#FF7337]" />
          </div>
          <div className="my-6">
            <p className="text-xs text-gray-400">Số dư khả dụng</p>
            {loadingWallet ? (
              <Skeleton className="h-10 w-44 mt-2 bg-white/10" />
            ) : (
              <p className="text-3xl sm:text-4xl font-extrabold tracking-tight tabular-nums mt-1">
                {formatVnd(wallet?.balance ?? 0)}
              </p>
            )}
          </div>
          <p className="text-[11px] text-gray-400">
            Cập nhật lần cuối: {wallet?.updatedAt ? formatDateTime(wallet.updatedAt) : '—'}
          </p>
        </div>

        <Card className="lg:col-span-7 p-6 space-y-4">
          <h2 className="text-sm font-bold text-gray-900 flex items-center gap-2">
            <PlusCircle className="h-4 w-4 text-[#EE4D2D]" />
            Nạp tiền vào ví (Giả lập cổng thanh toán)
          </h2>

          <div className="flex flex-wrap gap-2">
            {QUICK_AMOUNTS.map((amt) => (
              <button
                key={amt}
                type="button"
                disabled={topUpMutation.isPending}
                onClick={() => topUpMutation.mutate(amt)}
                className="px-3.5 py-2 rounded-xl border border-gray-200 bg-gray-50 hover:bg-[#FFF1EE] hover:border-[#EE4D2D] hover:text-[#EE4D2D] text-xs font-bold tabular-nums transition"
              >
                +{formatVnd(amt)}
              </button>
            ))}
          </div>

          <form onSubmit={handleCustomTopUp} className="flex flex-col sm:flex-row gap-2.5 pt-2">
            <div className="flex-1">
              <Input
                type="number"
                min={10000}
                max={10000000}
                step={10000}
                value={customAmount}
                onChange={(e) => setCustomAmount(e.target.value)}
                placeholder="Nhập số tiền (10.000 - 10.000.000)"
              />
            </div>
            <Button type="submit" loading={topUpMutation.isPending}>
              Nạp ngay
            </Button>
          </form>
        </Card>
      </div>

      {/* Tabs */}
      <div className="flex items-center gap-2 border-b border-gray-200">
        <button
          type="button"
          onClick={() => setTab('wallet')}
          className={cn(
            'px-4 py-2.5 text-xs font-bold border-b-2 transition -mb-px',
            tab === 'wallet'
              ? 'border-[#EE4D2D] text-[#EE4D2D]'
              : 'border-transparent text-gray-500 hover:text-gray-800',
          )}
        >
          Biến động số dư ví ({wallet?.transactions?.length ?? 0})
        </button>
        <button
          type="button"
          onClick={() => setTab('payments')}
          className={cn(
            'px-4 py-2.5 text-xs font-bold border-b-2 transition -mb-px',
            tab === 'payments'
              ? 'border-[#EE4D2D] text-[#EE4D2D]'
              : 'border-transparent text-gray-500 hover:text-gray-800',
          )}
        >
          Lịch sử thanh toán đơn ({paymentsData?.total ?? 0})
        </button>
      </div>

      {tab === 'wallet' ? (
        errorWallet ? (
          <ErrorState message={(walletErr as Error)?.message || 'Không thể tải ví'} onRetry={refetchWallet} />
        ) : !wallet?.transactions || wallet.transactions.length === 0 ? (
          <EmptyState
            icon={<WalletIcon className="h-6 w-6" />}
            title="Chưa có giao dịch ví nào"
            description="Nạp tiền hoặc thanh toán đơn hàng bằng ví để xem lịch sử tại đây."
          />
        ) : (
          <Card className="divide-y divide-gray-100">
            {wallet.transactions.map((tx) => {
              const isCredit = tx.type === 'top_up' || tx.type === 'refund' || tx.amount > 0;
              return (
                <div key={tx.id} className="p-4 flex items-center justify-between gap-3">
                  <div className="flex items-center gap-3 min-w-0">
                    <div
                      className={cn(
                        'h-9 w-9 rounded-xl flex items-center justify-center shrink-0',
                        isCredit ? 'bg-emerald-50 text-emerald-600' : 'bg-red-50 text-red-600',
                      )}
                    >
                      {isCredit ? <ArrowDownLeft className="h-4 w-4" /> : <ArrowUpRight className="h-4 w-4" />}
                    </div>
                    <div className="min-w-0">
                      <p className="text-xs font-bold text-gray-900 truncate">
                        {tx.description || tx.type}
                      </p>
                      <p className="text-[11px] text-gray-400 mt-0.5">{formatDateTime(tx.createdAt)}</p>
                    </div>
                  </div>
                  <div className="text-right shrink-0">
                    <p
                      className={cn(
                        'text-sm font-extrabold tabular-nums',
                        isCredit ? 'text-emerald-600' : 'text-red-600',
                      )}
                    >
                      {isCredit ? '+' : ''}
                      {formatVnd(tx.amount)}
                    </p>
                    {tx.balanceAfter !== undefined && (
                      <p className="text-[11px] text-gray-400 tabular-nums">
                        Số dư: {formatVnd(tx.balanceAfter)}
                      </p>
                    )}
                  </div>
                </div>
              );
            })}
          </Card>
        )
      ) : loadingPayments ? (
        <Skeleton className="h-48 w-full" />
      ) : (paymentsData?.items.length ?? 0) === 0 ? (
        <EmptyState
          icon={<CreditCard className="h-6 w-6" />}
          title="Chưa có bản ghi thanh toán"
          description="Khi bạn đặt đơn, trạng thái thanh toán từ Payment Service sẽ xuất hiện ở đây."
        />
      ) : (
        <Card className="overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-gray-50 border-b border-gray-100 text-gray-500">
                <tr>
                  <th className="px-4 py-3 font-semibold">Đơn hàng</th>
                  <th className="px-4 py-3 font-semibold">Phương thức</th>
                  <th className="px-4 py-3 font-semibold">Số tiền</th>
                  <th className="px-4 py-3 font-semibold">Trạng thái</th>
                  <th className="px-4 py-3 font-semibold">Thời gian</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-100">
                {paymentsData!.items.map((p) => (
                  <tr key={p.id} className="hover:bg-gray-50/70">
                    <td className="px-4 py-3 font-mono font-semibold">
                      <Link to={`/orders/${p.orderId}`} className="text-[#EE4D2D] hover:underline">
                        {shortId(p.orderId)}
                      </Link>
                    </td>
                    <td className="px-4 py-3 uppercase font-bold text-gray-600">{p.method}</td>
                    <td className="px-4 py-3 font-bold tabular-nums text-gray-900">{formatVnd(p.amount)}</td>
                    <td className="px-4 py-3">
                      <PaymentRecordStatusBadge status={p.status} />
                      {p.failureReason && <p className="text-[11px] text-red-600 mt-1">{p.failureReason}</p>}
                    </td>
                    <td className="px-4 py-3 text-gray-500">{formatDateTime(p.createdAt)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <div className="px-4 pb-4">
            <Pagination
              page={paymentsData!.page}
              limit={paymentsData!.limit}
              total={paymentsData!.total}
              onPageChange={setPayPage}
            />
          </div>
        </Card>
      )}
    </div>
  );
}
