import { useEffect, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { RefreshCw, Search, Users } from 'lucide-react';
import { toast } from 'sonner';
import { RoleBadge } from '@/components/common/StatusBadge';
import { Button, Card, EmptyState, ErrorState, Pagination, Skeleton, Switch } from '@/components/ui/primitives';
import { ROLE_META } from '@/constants/status-meta';
import { api } from '@/lib/api-client';
import { cn, formatDateTime } from '@/lib/format';
import { useAuthStore } from '@/stores/auth.store';
import type { RoleProfileStatus, UserRole } from '@/types/api';

export function AdminUsersPage() {
  const me = useAuthStore((s) => s.user);
  const qc = useQueryClient();
  const [searchInput, setSearchInput] = useState('');
  const [search, setSearch] = useState('');
  const [role, setRole] = useState<UserRole | ''>('');
  const [page, setPage] = useState(1);

  useEffect(() => {
    const t = setTimeout(() => {
      setSearch(searchInput.trim());
      setPage(1);
    }, 300);
    return () => clearTimeout(t);
  }, [searchInput]);

  const { data, isLoading, isError, error, isFetching, refetch } = useQuery({
    queryKey: ['admin-users', { search, role, page }],
    queryFn: () =>
      api.listUsers({
        search: search || undefined,
        role: role || undefined,
        page,
        limit: 15,
      }),
  });

  const toggleActive = useMutation({
    mutationFn: ({ id, isActive }: { id: string; isActive: boolean }) => api.setUserStatus(id, isActive),
    onSuccess: (updated) => {
      qc.invalidateQueries({ queryKey: ['admin-users'] });
      toast.success(
        `${updated.fullName}: ${updated.isActive ? 'Đã mở khoá tài khoản' : 'Đã khoá tài khoản'}`,
      );
    },
    onError: (err: any) => toast.error(err?.message || 'Không thể cập nhật trạng thái tài khoản'),
  });

  const toggleRoleStatus = useMutation({
    mutationFn: ({ id, role: targetRole, status }: { id: string; role: UserRole; status: RoleProfileStatus }) =>
      api.setUserRoleStatus(id, targetRole, status),
    onSuccess: (updated, vars) => {
      qc.invalidateQueries({ queryKey: ['admin-users'] });
      toast.success(
        `${updated.fullName} · ${ROLE_META[vars.role].label}: ${vars.status === 'active' ? 'Đã mở khoá vai trò' : 'Đã khoá vai trò'}`,
      );
    },
    onError: (err: any) => toast.error(err?.message || 'Không thể cập nhật trạng thái vai trò'),
  });

  const users = data?.items ?? [];

  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-extrabold text-gray-900">Quản lý người dùng</h1>
          <p className="text-xs text-gray-500 mt-0.5">
            Tra cứu toàn bộ tài khoản từ Auth Service, lọc theo vai trò và khoá/mở khoá truy cập.
          </p>
        </div>
        <Button variant="outline" size="sm" onClick={() => refetch()}>
          <RefreshCw className={cn('h-3.5 w-3.5', isFetching && 'animate-spin')} />
          Làm mới
        </Button>
      </div>

      {/* Filters */}
      <Card className="p-4 flex flex-col sm:flex-row gap-3">
        <div className="relative flex-1">
          <Search className="h-4 w-4 text-gray-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
          <input
            id="admin-users-search"
            name="search"
            type="text"
            aria-label="Tìm kiếm người dùng"
            value={searchInput}
            onChange={(e) => setSearchInput(e.target.value)}
            placeholder="Tìm theo tên hoặc email..."
            className="w-full h-10 pl-10 pr-3.5 rounded-xl border border-gray-200 text-xs focus:outline-none focus:ring-2 focus:ring-[#EE4D2D]/20 focus:border-[#EE4D2D]"
          />
        </div>
        <select
          id="admin-users-role"
          name="role"
          aria-label="Lọc theo vai trò"
          value={role}
          onChange={(e) => {
            setRole(e.target.value as UserRole | '');
            setPage(1);
          }}
          className="h-10 px-3.5 rounded-xl border border-gray-200 bg-white text-xs font-semibold text-gray-700"
        >
          <option value="">Tất cả vai trò</option>
          <option value="customer">Khách hàng</option>
          <option value="restaurant_owner">Chủ quán</option>
          <option value="shipper">Shipper</option>
          <option value="admin">Quản trị viên</option>
        </select>
      </Card>

      {isLoading ? (
        <Skeleton className="h-72 w-full" />
      ) : isError ? (
        <ErrorState message={(error as Error)?.message || 'Không thể tải danh sách người dùng'} onRetry={refetch} />
      ) : users.length === 0 ? (
        <EmptyState icon={<Users className="h-6 w-6" />} title="Không tìm thấy người dùng nào" />
      ) : (
        <Card className="overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-gray-50 border-b border-gray-100 text-gray-500">
                <tr>
                  <th className="px-4 py-3 font-semibold">Người dùng</th>
                  <th className="px-4 py-3 font-semibold">Vai trò</th>
                  <th className="px-4 py-3 font-semibold">Liên hệ</th>
                  <th className="px-4 py-3 font-semibold">Ngày tạo</th>
                  <th className="px-4 py-3 font-semibold text-right">Trạng thái</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-100">
                {users.map((u) => {
                  const isSelf = u.id === me?.id;
                  return (
                    <tr key={u.id} className="hover:bg-gray-50/70">
                      <td className="px-4 py-3">
                        <p className="font-bold text-gray-900">{u.fullName}</p>
                        <p className="text-[11px] font-mono text-gray-500">{u.email}</p>
                      </td>
                      <td className="px-4 py-3">
                        <div className="flex flex-wrap gap-1.5">
                          {(u.roleProfiles && u.roleProfiles.length > 0
                            ? u.roleProfiles
                            : [{ id: u.id, role: u.role, status: u.isActive === false ? 'suspended' : 'active' }]
                          ).map((rp) => {
                            const isActiveProfile = rp.status === 'active';
                            const lockOwnAdmin = isSelf && rp.role === 'admin';
                            return (
                              <div key={rp.role} className="inline-flex items-center gap-1">
                                <RoleBadge role={rp.role} />
                                <button
                                  type="button"
                                  disabled={lockOwnAdmin || toggleRoleStatus.isPending}
                                  title={
                                    lockOwnAdmin
                                      ? 'Không thể khoá vai trò Admin của chính mình'
                                      : isActiveProfile
                                        ? `Khoá riêng vai trò ${ROLE_META[rp.role].label}`
                                        : `Mở khoá vai trò ${ROLE_META[rp.role].label}`
                                  }
                                  onClick={() =>
                                    toggleRoleStatus.mutate({
                                      id: u.id,
                                      role: rp.role,
                                      status: isActiveProfile ? 'suspended' : 'active',
                                    })
                                  }
                                  className={cn(
                                    'px-1.5 py-0.5 rounded text-[10px] font-bold border transition disabled:opacity-40',
                                    isActiveProfile
                                      ? 'bg-emerald-50 text-emerald-700 border-emerald-200 hover:bg-red-50 hover:text-red-700 hover:border-red-200'
                                      : 'bg-red-50 text-red-700 border-red-200 hover:bg-emerald-50 hover:text-emerald-700 hover:border-emerald-200',
                                  )}
                                >
                                  {isActiveProfile ? 'Bật' : 'Khoá'}
                                </button>
                              </div>
                            );
                          })}
                        </div>
                      </td>
                      <td className="px-4 py-3 text-gray-600">
                        <p>{u.phone || '—'}</p>
                        {u.address && <p className="text-[11px] text-gray-400 truncate max-w-[220px]">{u.address}</p>}
                      </td>
                      <td className="px-4 py-3 text-gray-500">{formatDateTime(u.createdAt)}</td>
                      <td className="px-4 py-3 text-right">
                        <div className="inline-flex justify-end">
                          <Switch
                            checked={u.isActive !== false}
                            disabled={isSelf || toggleActive.isPending}
                            onCheckedChange={(v) => toggleActive.mutate({ id: u.id, isActive: v })}
                            label={u.isActive !== false ? 'Hoạt động' : 'Đã khoá'}
                          />
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          <div className="px-4 pb-4">
            <Pagination
              page={data?.page ?? page}
              limit={data?.limit ?? 15}
              total={data?.total ?? 0}
              onPageChange={setPage}
            />
          </div>
        </Card>
      )}
    </div>
  );
}
