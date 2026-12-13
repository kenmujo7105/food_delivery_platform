import { useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useQueryClient } from '@tanstack/react-query';
import {
  Check,
  ChefHat,
  ChevronDown,
  Loader2,
  Lock,
  PlusCircle,
  ShieldCheck,
  ShoppingBag,
  Truck,
} from 'lucide-react';
import { toast } from 'sonner';
import { Button, Input, Modal } from '@/components/ui/primitives';
import { ROLE_META } from '@/constants/status-meta';
import { api } from '@/lib/api-client';
import { cn } from '@/lib/format';
import { useAuthStore } from '@/stores/auth.store';
import type { SelfServiceRole, UserRole } from '@/types/api';

const SELF_SERVICE_ROLES: {
  value: SelfServiceRole;
  label: string;
  desc: string;
  icon: React.ReactNode;
}[] = [
  {
    value: 'customer',
    label: 'Khách hàng',
    desc: 'Đặt món, thanh toán ví/COD & theo dõi đơn',
    icon: <ShoppingBag className="h-4 w-4" />,
  },
  {
    value: 'restaurant_owner',
    label: 'Chủ quán',
    desc: 'Mở quán, quản lý thực đơn & điều phối bếp',
    icon: <ChefHat className="h-4 w-4" />,
  },
  {
    value: 'shipper',
    label: 'Shipper',
    desc: 'Nhận đơn & vận chuyển giao hàng nhanh',
    icon: <Truck className="h-4 w-4" />,
  },
];

function getRoleIcon(role: UserRole) {
  if (role === 'restaurant_owner') return <ChefHat className="h-3.5 w-3.5" />;
  if (role === 'shipper') return <Truck className="h-3.5 w-3.5" />;
  if (role === 'admin') return <ShieldCheck className="h-3.5 w-3.5" />;
  return <ShoppingBag className="h-3.5 w-3.5" />;
}

export function getConflictNotice(ownedRoles: UserRole[], candidate: SelfServiceRole): string | null {
  if (ownedRoles.includes(candidate)) return null;
  if (candidate === 'restaurant_owner' && ownedRoles.includes('shipper')) {
    return 'Không thể kết hợp Chủ quán và Shipper trên cùng 1 tài khoản';
  }
  if (candidate === 'shipper' && ownedRoles.includes('restaurant_owner')) {
    return 'Không thể kết hợp Chủ quán và Shipper trên cùng 1 tài khoản';
  }
  const selfCount = ownedRoles.filter((r) => r !== 'admin').length;
  if (selfCount >= 2) {
    return 'Tài khoản đã đạt tối đa 2 vai trò';
  }
  return null;
}

export function AccountRoleSwitcher() {
  const user = useAuthStore((s) => s.user);
  const setSession = useAuthStore((s) => s.setSession);
  const [open, setOpen] = useState(false);
  const [switchingRole, setSwitchingRole] = useState<UserRole | null>(null);
  const [addModalOpen, setAddModalOpen] = useState(false);
  const [selectedNewRole, setSelectedNewRole] = useState<SelfServiceRole | null>(null);
  const [displayName, setDisplayName] = useState('');
  const [extraInfo, setExtraInfo] = useState('');
  const [adding, setAdding] = useState(false);

  const ref = useRef<HTMLDivElement>(null);
  const navigate = useNavigate();
  const qc = useQueryClient();

  useEffect(() => {
    const onDocClick = (e: MouseEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener('mousedown', onDocClick);
    return () => document.removeEventListener('mousedown', onDocClick);
  }, []);

  if (!user) return null;

  const ownedProfiles = user.roleProfiles || [
    {
      id: user.id,
      userId: user.id,
      role: user.role,
      displayName: user.fullName,
      status: 'active' as const,
      metadata: {},
      isDefault: true,
    },
  ];
  const ownedRoles = ownedProfiles.map((p) => p.role);
  const activeRoles = ownedProfiles.filter((p) => p.status === 'active').map((p) => p.role);
  const availableToAdd =
    user.availableRolesToAdd ??
    SELF_SERVICE_ROLES.map((r) => r.value).filter(
      (r) => !ownedRoles.includes(r) && !getConflictNotice(ownedRoles, r),
    );

  async function handleSwitchRole(targetRole: UserRole) {
    if (targetRole === user?.role) {
      setOpen(false);
      return;
    }
    setSwitchingRole(targetRole);
    try {
      const res = await api.switchRole(targetRole);
      setSession(res.accessToken, res.user);
      qc.clear();
      setOpen(false);
      toast.success(`Đã chuyển sang vai trò ${ROLE_META[targetRole].label}`);
      navigate(ROLE_META[targetRole].homePath);
    } catch (err: any) {
      toast.error(err?.message || 'Không thể chuyển vai trò');
    } finally {
      setSwitchingRole(null);
    }
  }

  function openAddRoleModal(defaultRole?: SelfServiceRole) {
    setOpen(false);
    setSelectedNewRole(defaultRole || availableToAdd[0] || null);
    setDisplayName(user?.fullName || '');
    setExtraInfo('');
    setAddModalOpen(true);
  }

  async function handleConfirmAddRole(e: React.FormEvent) {
    e.preventDefault();
    if (!selectedNewRole) return;
    setAdding(true);
    try {
      const metadata: Record<string, unknown> = {};
      if (selectedNewRole === 'restaurant_owner' && extraInfo.trim()) {
        metadata.businessName = extraInfo.trim();
      }
      if (selectedNewRole === 'shipper' && extraInfo.trim()) {
        metadata.licensePlate = extraInfo.trim();
      }
      const res = await api.addMyRole({
        role: selectedNewRole,
        displayName: displayName.trim() || undefined,
        metadata: Object.keys(metadata).length ? metadata : undefined,
        switchImmediately: true,
      });
      if (res.accessToken) {
        setSession(res.accessToken, res.user);
      }
      qc.clear();
      setAddModalOpen(false);
      toast.success(`Đã kích hoạt & chuyển sang vai trò ${ROLE_META[selectedNewRole].label}!`);
      navigate(ROLE_META[selectedNewRole].homePath);
    } catch (err: any) {
      toast.error(err?.message || 'Không thể đăng ký thêm vai trò');
    } finally {
      setAdding(false);
    }
  }

  return (
    <>
      <div ref={ref} className="relative">
        <button
          type="button"
          onClick={() => setOpen((v) => !v)}
          className={cn(
            'inline-flex items-center gap-1.5 h-9 px-3 rounded-xl border text-xs font-bold transition',
            ROLE_META[user.role].badgeClass,
            'hover:brightness-95',
          )}
          title="Chuyển vai trò trên cùng tài khoản"
        >
          {getRoleIcon(user.role)}
          <span className="hidden sm:inline">{ROLE_META[user.role].label}</span>
          {activeRoles.length > 1 && (
            <span className="px-1.5 py-0.2 rounded-full bg-white/80 text-[10px] font-extrabold">
              {activeRoles.length}/2
            </span>
          )}
          <ChevronDown className="h-3.5 w-3.5 opacity-70" />
        </button>

        {open && (
          <div className="absolute right-0 mt-2 w-80 bg-white rounded-2xl shadow-xl border border-gray-200 p-2.5 z-50">
            <div className="px-2.5 py-1.5 border-b border-gray-100 mb-1.5">
              <p className="text-xs font-extrabold text-gray-900">Vai trò trên tài khoản này</p>
              <p className="text-[11px] text-gray-500 truncate">{user.email}</p>
            </div>

            <div className="space-y-1">
              {ownedProfiles.map((profile) => {
                const isCurrent = profile.role === user.role;
                const isActive = profile.status === 'active';
                const isLoading = switchingRole === profile.role;
                return (
                  <button
                    key={profile.role}
                    type="button"
                    disabled={!isActive || !!switchingRole}
                    onClick={() => handleSwitchRole(profile.role)}
                    className={cn(
                      'w-full text-left px-2.5 py-2 rounded-xl transition flex items-center justify-between gap-2',
                      isCurrent
                        ? 'bg-[#FFF1EE] text-[#EE4D2D]'
                        : isActive
                          ? 'hover:bg-gray-50 text-gray-800'
                          : 'bg-gray-50 text-gray-400 cursor-not-allowed',
                    )}
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      <div
                        className={cn(
                          'h-8 w-8 rounded-lg flex items-center justify-center shrink-0',
                          isCurrent ? 'bg-[#EE4D2D] text-white' : 'bg-gray-100 text-gray-600',
                        )}
                      >
                        {getRoleIcon(profile.role)}
                      </div>
                      <div className="min-w-0">
                        <p className="text-xs font-bold truncate">{ROLE_META[profile.role].label}</p>
                        <p className="text-[11px] text-gray-500 truncate">
                          {isActive ? profile.displayName : 'Đang tạm khoá'}
                        </p>
                      </div>
                    </div>
                    <div className="shrink-0">
                      {isLoading ? (
                        <Loader2 className="h-4 w-4 animate-spin text-[#EE4D2D]" />
                      ) : isCurrent ? (
                        <Check className="h-4 w-4 text-[#EE4D2D]" />
                      ) : !isActive ? (
                        <Lock className="h-3.5 w-3.5 text-gray-400" />
                      ) : null}
                    </div>
                  </button>
                );
              })}
            </div>

            {availableToAdd.length > 0 ? (
              <div className="mt-2 pt-2 border-t border-gray-100">
                <button
                  type="button"
                  onClick={() => openAddRoleModal()}
                  className="w-full px-2.5 py-2 rounded-xl text-xs font-bold text-[#EE4D2D] bg-[#FFF1EE]/60 hover:bg-[#FFF1EE] inline-flex items-center justify-center gap-1.5 transition"
                >
                  <PlusCircle className="h-4 w-4" />
                  Đăng ký thêm vai trò ({availableToAdd.map((r) => ROLE_META[r].label).join(' / ')})
                </button>
              </div>
            ) : (
              <p className="mt-2 pt-2 border-t border-gray-100 px-2 text-[11px] text-gray-400">
                Đã đạt tối đa 2 vai trò tương thích trên 1 tài khoản (không kết hợp Chủ quán & Shipper).
              </p>
            )}
          </div>
        )}
      </div>

      <Modal
        open={addModalOpen}
        onClose={() => setAddModalOpen(false)}
        title="Đăng ký thêm vai trò trên tài khoản gốc"
        description="Một email có thể sử dụng tối đa 2 vai trò tương thích (Khách hàng + Chủ quán hoặc Khách hàng + Shipper). Dùng chung mật khẩu, SĐT và sổ địa chỉ."
      >
        <form onSubmit={handleConfirmAddRole} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
            {SELF_SERVICE_ROLES.map((opt) => {
              const alreadyOwned = ownedRoles.includes(opt.value);
              const conflict = getConflictNotice(ownedRoles, opt.value);
              const disabled = alreadyOwned || Boolean(conflict);
              const selected = selectedNewRole === opt.value;
              return (
                <button
                  key={opt.value}
                  type="button"
                  disabled={disabled}
                  onClick={() => setSelectedNewRole(opt.value)}
                  className={cn(
                    'p-3 rounded-xl border text-left transition',
                    selected
                      ? 'border-[#EE4D2D] bg-[#FFF1EE] text-[#EE4D2D]'
                      : disabled
                        ? 'border-gray-200 bg-gray-50 text-gray-400 cursor-not-allowed'
                        : 'border-gray-200 bg-white hover:border-gray-300 text-gray-800',
                  )}
                >
                  <div className="flex items-center justify-between gap-1 font-bold text-xs">
                    <span className="inline-flex items-center gap-1.5">
                      {opt.icon}
                      {opt.label}
                    </span>
                    {alreadyOwned && <Check className="h-3.5 w-3.5 text-emerald-600" />}
                    {conflict && <Lock className="h-3.5 w-3.5 text-gray-400" />}
                  </div>
                  <p className="text-[11px] mt-1 text-gray-500">
                    {alreadyOwned ? 'Đã kích hoạt' : conflict ? conflict : opt.desc}
                  </p>
                </button>
              );
            })}
          </div>

          {selectedNewRole && (
            <div className="space-y-3">
              <Input
                label={`Tên hiển thị cho hồ sơ ${ROLE_META[selectedNewRole].label}`}
                value={displayName}
                onChange={(e) => setDisplayName(e.target.value)}
                placeholder={user.fullName}
              />
              {selectedNewRole === 'restaurant_owner' && (
                <Input
                  label="Tên thương hiệu / Cửa hàng (tuỳ chọn)"
                  value={extraInfo}
                  onChange={(e) => setExtraInfo(e.target.value)}
                  placeholder="VD: Bếp Phở Gia Truyền"
                />
              )}
              {selectedNewRole === 'shipper' && (
                <Input
                  label="Biển số xe giao hàng (tuỳ chọn)"
                  value={extraInfo}
                  onChange={(e) => setExtraInfo(e.target.value)}
                  placeholder="VD: 59X1-123.45"
                />
              )}
            </div>
          )}

          <div className="flex justify-end gap-2 pt-3 border-t border-gray-100">
            <Button type="button" variant="outline" onClick={() => setAddModalOpen(false)}>
              Huỷ
            </Button>
            <Button type="submit" loading={adding} disabled={!selectedNewRole}>
              <PlusCircle className="h-4 w-4" />
              Kích hoạt & Chuyển ngay
            </Button>
          </div>
        </form>
      </Modal>
    </>
  );
}
