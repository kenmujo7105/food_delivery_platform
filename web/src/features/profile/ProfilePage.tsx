import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { useMutation, useQuery } from '@tanstack/react-query';
import { CheckCircle2, KeyRound, Save, User as UserIcon } from 'lucide-react';
import { toast } from 'sonner';
import { RoleBadge } from '@/components/common/StatusBadge';
import { Button, Card, Input, PasswordInput } from '@/components/ui/primitives';
import { api } from '@/lib/api-client';
import { formatDateTime } from '@/lib/format';
import { validateRealVnPhone } from '@/lib/phone';
import { useAuthStore } from '@/stores/auth.store';

export function ProfilePage() {
  const storeUser = useAuthStore((s) => s.user);
  const setUser = useAuthStore((s) => s.setUser);

  const { data: me } = useQuery({
    queryKey: ['me'],
    queryFn: api.me,
  });

  const activeUser = me || storeUser;

  const [fullName, setFullName] = useState(activeUser?.fullName || '');
  const [phone, setPhone] = useState(activeUser?.phone || '');
  const [address, setAddress] = useState(activeUser?.address || '');

  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');

  useEffect(() => {
    if (me) {
      setUser(me);
      setFullName(me.fullName || '');
      setPhone(me.phone || '');
      setAddress(me.address || '');
    }
  }, [me, setUser]);

  const phoneCheck = phone.trim() ? validateRealVnPhone(phone) : null;

  const updateProfile = useMutation({
    mutationFn: () => {
      const check = phone.trim() ? validateRealVnPhone(phone) : null;
      return api.updateProfile({
        fullName: fullName.trim() || undefined,
        phone: check?.valid ? check.normalized : undefined,
        address: address.trim() || undefined,
      });
    },
    onSuccess: (updated) => {
      setUser(updated);
      if (updated.phone) setPhone(updated.phone);
      toast.success('Đã cập nhật thông tin cá nhân');
    },
    onError: (err: any) => toast.error(err?.message || 'Không thể cập nhật hồ sơ'),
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
        <p className="text-xs text-gray-500 mt-1">Quản lý thông tin liên hệ mặc định và bảo mật tài khoản.</p>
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
          <Input
            label="Địa chỉ giao hàng mặc định"
            value={address}
            onChange={(e) => setAddress(e.target.value)}
            placeholder="Số nhà, tên đường, quận/huyện..."
          />
          <div className="flex justify-end">
            <Button type="submit" loading={updateProfile.isPending}>
              <Save className="h-4 w-4" />
              Lưu thay đổi
            </Button>
          </div>
        </form>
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
    </div>
  );
}
