import { useEffect, useState } from 'react';
import { useMutation, useQuery } from '@tanstack/react-query';
import { KeyRound, Save, User as UserIcon } from 'lucide-react';
import { toast } from 'sonner';
import { RoleBadge } from '@/components/common/StatusBadge';
import { Button, Card, Input } from '@/components/ui/primitives';
import { api } from '@/lib/api-client';
import { formatDateTime } from '@/lib/format';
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

  const updateProfile = useMutation({
    mutationFn: () =>
      api.updateProfile({
        fullName: fullName.trim() || undefined,
        phone: phone.trim() || undefined,
        address: address.trim() || undefined,
      }),
    onSuccess: (updated) => {
      setUser(updated);
      toast.success('Đã cập nhật thông tin cá nhân');
    },
    onError: (err: any) => toast.error(err?.message || 'Không thể cập nhật hồ sơ'),
  });

  const updatePassword = useMutation({
    mutationFn: () => api.changePassword({ currentPassword, newPassword }),
    onSuccess: () => {
      setCurrentPassword('');
      setNewPassword('');
      setConfirmPassword('');
      toast.success('Đổi mật khẩu thành công');
    },
    onError: (err: any) => toast.error(err?.message || 'Không thể đổi mật khẩu'),
  });

  function onSaveProfile(e: React.FormEvent) {
    e.preventDefault();
    if (phone && !/^[0-9+]{9,15}$/.test(phone.trim())) {
      toast.error('Số điện thoại phải từ 9–15 chữ số');
      return;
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

  return (
    <div className="max-w-3xl mx-auto space-y-6">
      <div>
        <h1 className="text-2xl font-extrabold text-gray-900">Hồ sơ tài khoản</h1>
        <p className="text-xs text-gray-500 mt-1">Quản lý thông tin liên hệ mặc định và bảo mật tài khoản.</p>
      </div>

      {/* Summary card */}
      <Card className="p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="flex items-center gap-4">
          <div className="h-14 w-14 rounded-2xl bg-[#FFF1EE] text-[#EE4D2D] flex items-center justify-center text-xl font-extrabold">
            {activeUser?.fullName?.charAt(0)?.toUpperCase() || <UserIcon className="h-6 w-6" />}
          </div>
          <div>
            <div className="flex items-center gap-2 flex-wrap">
              <h2 className="text-base font-bold text-gray-900">{activeUser?.fullName}</h2>
              {activeUser && <RoleBadge role={activeUser.role} />}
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
            <Input
              label="Số điện thoại"
              value={phone}
              onChange={(e) => setPhone(e.target.value)}
              placeholder="0901234567"
            />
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

      {/* Change Password */}
      <Card className="p-6">
        <h3 className="text-sm font-bold text-gray-900 mb-4 flex items-center gap-2">
          <KeyRound className="h-4 w-4 text-[#EE4D2D]" />
          Đổi mật khẩu
        </h3>
        <form onSubmit={onChangePassword} className="space-y-4">
          <Input
            label="Mật khẩu hiện tại"
            type="password"
            value={currentPassword}
            onChange={(e) => setCurrentPassword(e.target.value)}
            required
          />
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <Input
              label="Mật khẩu mới"
              type="password"
              value={newPassword}
              onChange={(e) => setNewPassword(e.target.value)}
              placeholder="Tối thiểu 6 ký tự"
              required
            />
            <Input
              label="Xác nhận mật khẩu mới"
              type="password"
              value={confirmPassword}
              onChange={(e) => setConfirmPassword(e.target.value)}
              required
            />
          </div>
          <div className="flex justify-end">
            <Button type="submit" variant="secondary" loading={updatePassword.isPending}>
              Cập nhật mật khẩu
            </Button>
          </div>
        </form>
      </Card>
    </div>
  );
}
