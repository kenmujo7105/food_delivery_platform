import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  CheckCircle2,
  Edit2,
  ExternalLink,
  KeyRound,
  MapPin,
  Plus,
  Save,
  Star,
  Trash2,
  User as UserIcon,
} from 'lucide-react';
import { toast } from 'sonner';
import { RoleBadge } from '@/components/common/StatusBadge';
import { GoogleMapAddressPicker } from '@/components/maps/GoogleMapAddressPicker';
import { Button, Card, Input, Modal, PasswordInput } from '@/components/ui/primitives';
import { api } from '@/lib/api-client';
import { cn, formatDateTime } from '@/lib/format';
import { buildGoogleMapsPlaceUrl } from '@/lib/google-maps';
import { validateRealVnPhone } from '@/lib/phone';
import { useAuthStore } from '@/stores/auth.store';
import type { MapAddressInput, UserAddress } from '@/types/api';

export function ProfilePage() {
  const storeUser = useAuthStore((s) => s.user);
  const setUser = useAuthStore((s) => s.setUser);
  const qc = useQueryClient();

  const { data: me } = useQuery({
    queryKey: ['me'],
    queryFn: api.me,
  });

  const { data: addresses = [], isLoading: loadingAddresses } = useQuery({
    queryKey: ['my-addresses'],
    queryFn: api.listAddresses,
  });

  const activeUser = me || storeUser;

  const [fullName, setFullName] = useState(activeUser?.fullName || '');
  const [phone, setPhone] = useState(activeUser?.phone || '');

  // Address modal state
  const [addressModalOpen, setAddressModalOpen] = useState(false);
  const [editingAddress, setEditingAddress] = useState<UserAddress | null>(null);
  const [draftAddress, setDraftAddress] = useState<MapAddressInput | null>(null);
  const [draftSetDefault, setDraftSetDefault] = useState(false);

  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');

  useEffect(() => {
    if (me) {
      setUser(me);
      setFullName(me.fullName || '');
      setPhone(me.phone || '');
    }
  }, [me, setUser]);

  const phoneCheck = phone.trim() ? validateRealVnPhone(phone) : null;

  const updateProfile = useMutation({
    mutationFn: () => {
      const check = phone.trim() ? validateRealVnPhone(phone) : null;
      return api.updateProfile({
        fullName: fullName.trim() || undefined,
        phone: check?.valid ? check.normalized : undefined,
      });
    },
    onSuccess: (updated) => {
      setUser(updated);
      qc.setQueryData(['me'], updated);
      if (updated.phone) setPhone(updated.phone);
      toast.success('Đã cập nhật thông tin cá nhân');
    },
    onError: (err: any) => toast.error(err?.message || 'Không thể cập nhật hồ sơ'),
  });

  const saveAddressMutation = useMutation({
    mutationFn: () => {
      if (!draftAddress) throw new Error('Vui lòng chọn vị trí trên Google Maps');
      const payload: MapAddressInput = {
        ...draftAddress,
        isDefault: editingAddress ? draftSetDefault || editingAddress.isDefault : draftSetDefault,
      };
      return editingAddress
        ? api.updateAddress(editingAddress.id, payload)
        : api.addAddress(payload);
    },
    onSuccess: async () => {
      await Promise.all([
        qc.invalidateQueries({ queryKey: ['my-addresses'] }),
        qc.invalidateQueries({ queryKey: ['me'] }),
      ]);
      setAddressModalOpen(false);
      setEditingAddress(null);
      setDraftAddress(null);
      toast.success(editingAddress ? 'Đã cập nhật địa chỉ Google Maps' : 'Đã thêm địa chỉ mới');
    },
    onError: (err: any) => toast.error(err?.message || 'Không thể lưu địa chỉ'),
  });

  const setDefaultMutation = useMutation({
    mutationFn: (addressId: string) => api.setDefaultAddress(addressId),
    onSuccess: async () => {
      await Promise.all([
        qc.invalidateQueries({ queryKey: ['my-addresses'] }),
        qc.invalidateQueries({ queryKey: ['me'] }),
      ]);
      toast.success('Đã đổi địa chỉ mặc định');
    },
    onError: (err: any) => toast.error(err?.message || 'Không thể đổi địa chỉ mặc định'),
  });

  const deleteAddressMutation = useMutation({
    mutationFn: (addressId: string) => api.deleteAddress(addressId),
    onSuccess: async () => {
      await Promise.all([
        qc.invalidateQueries({ queryKey: ['my-addresses'] }),
        qc.invalidateQueries({ queryKey: ['me'] }),
      ]);
      toast.success('Đã xoá địa chỉ');
    },
    onError: (err: any) => toast.error(err?.message || 'Không thể xoá địa chỉ'),
  });

  const updatePassword = useMutation({
    mutationFn: () =>
      api.changePassword({
        ...(activeUser?.hasPassword !== false ? { currentPassword } : {}),
        newPassword,
      }),
    onSuccess: () => {
      setCurrentPassword('');
      setNewPassword('');
      setConfirmPassword('');
      if (activeUser) {
        setUser({ ...activeUser, hasPassword: true });
      }
      toast.success(activeUser?.hasPassword === false ? 'Tạo mật khẩu thành công' : 'Đổi mật khẩu thành công');
    },
    onError: (err: any) => toast.error(err?.message || 'Không thể cập nhật mật khẩu'),
  });

  function openAddAddress() {
    setEditingAddress(null);
    setDraftAddress(null);
    setDraftSetDefault(addresses.length === 0);
    setAddressModalOpen(true);
  }

  function openEditAddress(addr: UserAddress) {
    setEditingAddress(addr);
    setDraftAddress({
      label: addr.label,
      formattedAddress: addr.formattedAddress,
      detail: addr.detail || null,
      latitude: addr.latitude,
      longitude: addr.longitude,
      placeId: addr.placeId || null,
      isDefault: addr.isDefault,
    });
    setDraftSetDefault(addr.isDefault);
    setAddressModalOpen(true);
  }

  function onSaveProfile(e: React.FormEvent) {
    e.preventDefault();
    if (phone.trim()) {
      const check = validateRealVnPhone(phone);
      if (!check.valid) {
        toast.error(check.message);
        return;
      }
    }
    updateProfile.mutate();
  }

  function onSaveAddress(e: React.FormEvent) {
    e.preventDefault();
    if (!draftAddress) {
      toast.error('Vui lòng chọn một vị trí trên Google Maps trước khi lưu');
      return;
    }
    saveAddressMutation.mutate();
  }

  function onChangePassword(e: React.FormEvent) {
    e.preventDefault();
    if (newPassword.length < 6) {
      toast.error('Mật khẩu mới tối thiểu 6 ký tự');
      return;
    }
    if (newPassword !== confirmPassword) {
      toast.error('Mật khẩu xác nhận không khớp');
      return;
    }
    updatePassword.mutate();
  }

  const requiresCurrentPassword = activeUser?.hasPassword !== false;

  return (
    <div className="max-w-3xl mx-auto space-y-6">
      <div>
        <h1 className="text-2xl font-extrabold text-gray-900">Hồ sơ tài khoản</h1>
        <p className="text-xs text-gray-500 mt-1">
          Quản lý thông tin liên hệ, sổ địa chỉ Google Maps và bảo mật tài khoản.
        </p>
      </div>

      {/* Summary card */}
      <Card className="p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="flex items-center gap-4">
          {activeUser?.avatarUrl ? (
            <img
              src={activeUser.avatarUrl}
              alt={activeUser.fullName}
              className="h-14 w-14 rounded-2xl object-cover border border-gray-200"
            />
          ) : (
            <div className="h-14 w-14 rounded-2xl bg-[#FFF1EE] text-[#EE4D2D] flex items-center justify-center text-xl font-extrabold">
              {activeUser?.fullName?.charAt(0)?.toUpperCase() || <UserIcon className="h-6 w-6" />}
            </div>
          )}
          <div>
            <div className="flex items-center gap-2 flex-wrap">
              <h2 className="text-base font-bold text-gray-900">{activeUser?.fullName}</h2>
              {activeUser && <RoleBadge role={activeUser.role} />}
              {activeUser?.authProvider === 'google' && (
                <span className="text-[10px] font-semibold px-2 py-0.5 rounded-full bg-blue-50 text-blue-700 border border-blue-200">
                  Google
                </span>
              )}
            </div>
            <p className="text-xs text-gray-500 mt-0.5">{activeUser?.email}</p>
            {activeUser?.createdAt && (
              <p className="text-[11px] text-gray-400 mt-0.5">Tham gia: {formatDateTime(activeUser.createdAt)}</p>
            )}
          </div>
        </div>
        <div className="text-left sm:text-right">
          <p className="text-[10px] uppercase font-semibold text-gray-400">User ID</p>
          <p className="text-xs font-mono text-gray-600">{activeUser?.id}</p>
        </div>
      </Card>

      {/* Edit Profile */}
      <Card className="p-6">
        <h3 className="text-sm font-bold text-gray-900 mb-4 flex items-center gap-2">
          <UserIcon className="h-4 w-4 text-[#EE4D2D]" />
          Thông tin cá nhân
        </h3>
        <form onSubmit={onSaveProfile} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <Input
              label="Họ và tên"
              value={fullName}
              onChange={(e) => setFullName(e.target.value)}
              required
            />
            <div>
              <Input
                label="Số điện thoại"
                type="tel"
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                placeholder="0912345678"
                error={phoneCheck && !phoneCheck.valid ? phoneCheck.message : undefined}
              />
              {phoneCheck?.valid && (
                <p className="mt-1 text-[11px] font-medium text-emerald-700 inline-flex items-center gap-1">
                  <CheckCircle2 className="h-3.5 w-3.5" />
                  Hợp lệ · {phoneCheck.carrier}
                </p>
              )}
            </div>
          </div>
          <div className="flex justify-end">
            <Button type="submit" loading={updateProfile.isPending}>
              <Save className="h-4 w-4" />
              Lưu thay đổi
            </Button>
          </div>
        </form>
      </Card>

      {/* Saved Google Maps Addresses */}
      <Card className="p-6 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <div>
            <h3 className="text-sm font-bold text-gray-900 flex items-center gap-2">
              <MapPin className="h-4 w-4 text-[#EE4D2D]" />
              Sổ địa chỉ (Google Maps)
            </h3>
            <p className="text-[11px] text-gray-500 mt-0.5">
              Mỗi tài khoản phải giữ tối thiểu 1 địa chỉ. Bạn có thể thêm nhiều địa chỉ và đổi vị trí bất cứ lúc nào.
            </p>
          </div>
          <Button size="sm" onClick={openAddAddress}>
            <Plus className="h-4 w-4" />
            Thêm địa chỉ mới
          </Button>
        </div>

        {loadingAddresses ? (
          <p className="text-xs text-gray-500 py-4">Đang tải danh sách địa chỉ...</p>
        ) : addresses.length === 0 ? (
          <div className="rounded-xl border border-dashed border-gray-300 p-5 text-center space-y-2">
            <p className="text-xs text-gray-600">Chưa có địa chỉ nào được lưu.</p>
            <Button size="sm" onClick={openAddAddress}>
              Chọn địa chỉ trên Google Maps
            </Button>
          </div>
        ) : (
          <div className="space-y-3">
            {addresses.map((addr) => {
              const isOnlyAddress = addresses.length <= 1;
              return (
                <div
                  key={addr.id}
                  className={cn(
                    'rounded-2xl border p-4 flex flex-col sm:flex-row sm:items-start justify-between gap-3 transition',
                    addr.isDefault ? 'border-[#EE4D2D]/50 bg-[#FFF1EE]/40' : 'border-gray-200 bg-white',
                  )}
                >
                  <div className="space-y-1 min-w-0">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="text-xs font-extrabold text-gray-900">{addr.label}</span>
                      {addr.isDefault && (
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-[#EE4D2D] text-white text-[10px] font-bold">
                          <Star className="h-2.5 w-2.5 fill-white" /> Mặc định
                        </span>
                      )}
                      <a
                        href={buildGoogleMapsPlaceUrl({
                          lat: addr.latitude,
                          lng: addr.longitude,
                          address: addr.formattedAddress,
                        })}
                        target="_blank"
                        rel="noreferrer"
                        className="text-[11px] font-semibold text-[#EE4D2D] hover:underline inline-flex items-center gap-1"
                      >
                        Google Maps <ExternalLink className="h-3 w-3" />
                      </a>
                    </div>
                    <p className="text-xs text-gray-800 leading-relaxed">{addr.formattedAddress}</p>
                    {addr.detail && <p className="text-[11px] text-gray-500">Chi tiết: {addr.detail}</p>}
                    <p className="text-[10px] font-mono text-gray-400">
                      Toạ độ: {addr.latitude.toFixed(5)}, {addr.longitude.toFixed(5)}
                    </p>
                  </div>

                  <div className="flex items-center gap-1.5 shrink-0 flex-wrap">
                    {!addr.isDefault && (
                      <Button
                        size="xs"
                        variant="outline"
                        loading={setDefaultMutation.isPending}
                        onClick={() => setDefaultMutation.mutate(addr.id)}
                      >
                        Đặt mặc định
                      </Button>
                    )}
                    <Button size="xs" variant="outline" onClick={() => openEditAddress(addr)}>
                      <Edit2 className="h-3 w-3" />
                      Đổi / Sửa
                    </Button>
                    <Button
                      size="xs"
                      variant="outline"
                      disabled={isOnlyAddress || deleteAddressMutation.isPending}
                      title={isOnlyAddress ? 'Phải giữ lại ít nhất 1 địa chỉ' : 'Xoá địa chỉ'}
                      className="text-red-600 hover:bg-red-50 hover:border-red-200 disabled:opacity-40"
                      onClick={() => deleteAddressMutation.mutate(addr.id)}
                    >
                      <Trash2 className="h-3 w-3" />
                    </Button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </Card>

      {/* Change / Create Password */}
      <Card className="p-6">
        <div className="flex items-center justify-between gap-2 mb-4">
          <h3 className="text-sm font-bold text-gray-900 flex items-center gap-2">
            <KeyRound className="h-4 w-4 text-[#EE4D2D]" />
            {requiresCurrentPassword ? 'Đổi mật khẩu' : 'Tạo mật khẩu đăng nhập'}
          </h3>
          <Link
            to="/forgot-password"
            state={{ email: activeUser?.email }}
            className="text-xs font-semibold text-[#EE4D2D] hover:underline"
          >
            Đặt lại qua OTP
          </Link>
        </div>
        <form onSubmit={onChangePassword} className="space-y-4">
          {requiresCurrentPassword && (
            <PasswordInput
              label="Mật khẩu hiện tại"
              value={currentPassword}
              onChange={(e) => setCurrentPassword(e.target.value)}
              autoComplete="current-password"
              required
            />
          )}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <PasswordInput
              label="Mật khẩu mới"
              value={newPassword}
              onChange={(e) => setNewPassword(e.target.value)}
              placeholder="Tối thiểu 6 ký tự"
              autoComplete="new-password"
              required
            />
            <PasswordInput
              label="Xác nhận mật khẩu mới"
              value={confirmPassword}
              onChange={(e) => setConfirmPassword(e.target.value)}
              autoComplete="new-password"
              error={confirmPassword && newPassword !== confirmPassword ? 'Mật khẩu xác nhận không khớp' : undefined}
              required
            />
          </div>
          <div className="flex justify-end">
            <Button type="submit" variant="secondary" loading={updatePassword.isPending}>
              {requiresCurrentPassword ? 'Cập nhật mật khẩu' : 'Tạo mật khẩu'}
            </Button>
          </div>
        </form>
      </Card>

      {/* Add / Edit Address Modal */}
      <Modal
        open={addressModalOpen}
        onClose={() => setAddressModalOpen(false)}
        title={editingAddress ? 'Đổi / Chỉnh sửa địa chỉ trên Google Maps' : 'Thêm địa chỉ mới từ Google Maps'}
        description="Tìm kiếm địa chỉ hoặc kéo ghim trên bản đồ Google Maps để định vị chính xác."
        size="lg"
      >
        <form onSubmit={onSaveAddress} className="space-y-4">
          <GoogleMapAddressPicker
            value={draftAddress}
            onChange={setDraftAddress}
            title="Chọn vị trí trên Google Maps"
            required
          />

          {(!editingAddress || !editingAddress.isDefault) && (
            <label className="flex items-center gap-2 text-xs text-gray-700 font-medium cursor-pointer select-none">
              <input
                type="checkbox"
                checked={draftSetDefault}
                onChange={(e) => setDraftSetDefault(e.target.checked)}
                className="rounded border-gray-300 text-[#EE4D2D] focus:ring-[#EE4D2D]"
              />
              Đặt làm địa chỉ mặc định
            </label>
          )}

          <div className="flex justify-end gap-2 pt-3 border-t border-gray-100">
            <Button type="button" variant="outline" onClick={() => setAddressModalOpen(false)}>
              Huỷ
            </Button>
            <Button type="submit" loading={saveAddressMutation.isPending} disabled={!draftAddress}>
              <Save className="h-4 w-4" />
              {editingAddress ? 'Lưu địa chỉ mới' : 'Thêm vào sổ địa chỉ'}
            </Button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
