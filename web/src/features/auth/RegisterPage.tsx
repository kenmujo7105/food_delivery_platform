import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useQueryClient } from '@tanstack/react-query';
import { ChefHat, ShoppingBag, Truck, UtensilsCrossed } from 'lucide-react';
import { toast } from 'sonner';
import { Button, Card, Input } from '@/components/ui/primitives';
import { ROLE_META } from '@/constants/status-meta';
import { api } from '@/lib/api-client';
import { cn } from '@/lib/format';
import { useAuthStore } from '@/stores/auth.store';

type RegisterRole = 'customer' | 'restaurant_owner' | 'shipper';

const ROLE_OPTIONS: { value: RegisterRole; label: string; desc: string; icon: React.ReactNode }[] = [
  { value: 'customer', label: 'Khách hàng', desc: 'Đặt đồ ăn & thanh toán ví/COD', icon: <ShoppingBag className="h-4 w-4" /> },
  { value: 'restaurant_owner', label: 'Chủ quán', desc: 'Mở quán, quản lý menu & đơn', icon: <ChefHat className="h-4 w-4" /> },
  { value: 'shipper', label: 'Shipper', desc: 'Nhận đơn & giao hàng nhanh', icon: <Truck className="h-4 w-4" /> },
];

export function RegisterPage() {
  const [role, setRole] = useState<RegisterRole>('customer');
  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [phone, setPhone] = useState('');
  const [address, setAddress] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const setSession = useAuthStore((s) => s.setSession);
  const navigate = useNavigate();
  const qc = useQueryClient();

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    if (fullName.trim().length < 2) {
      setError('Họ tên phải có ít nhất 2 ký tự');
      return;
    }
    if (password.length < 6) {
      setError('Mật khẩu tối thiểu 6 ký tự');
      return;
    }
    if (phone && !/^[0-9+]{9,15}$/.test(phone.trim())) {
      setError('Số điện thoại phải từ 9–15 chữ số');
      return;
    }

    setLoading(true);
    try {
      const res = await api.register({
        email: email.trim(),
        password,
        fullName: fullName.trim(),
        phone: phone.trim() || undefined,
        address: address.trim() || undefined,
        role,
      });
      setSession(res.accessToken, res.user);
      qc.clear();
      toast.success('Đăng ký tài khoản thành công!');
      navigate(ROLE_META[res.user.role].homePath, { replace: true });
    } catch (err: any) {
      const msg = err?.message || 'Đăng ký thất bại';
      setError(msg);
      toast.error(msg);
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="min-h-screen bg-[#F7F8FA] flex items-center justify-center p-4">
      <Card className="w-full max-w-xl p-6 sm:p-8">
        <Link to="/" className="inline-flex items-center gap-2.5 mb-5">
          <div className="h-9 w-9 rounded-xl bg-gradient-to-br from-[#EE4D2D] to-[#FF7337] text-white flex items-center justify-center">
            <UtensilsCrossed className="h-5 w-5" />
          </div>
          <span className="text-lg font-extrabold text-gray-900">
            Food<span className="text-[#EE4D2D]">Fast</span>
          </span>
        </Link>

        <h1 className="text-2xl font-extrabold text-gray-900">Tạo tài khoản mới</h1>
        <p className="text-xs text-gray-500 mt-1">Chọn vai trò bạn muốn tham gia trên nền tảng.</p>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 mt-5">
          {ROLE_OPTIONS.map((opt) => (
            <button
              key={opt.value}
              type="button"
              onClick={() => setRole(opt.value)}
              className={cn(
                'p-3 rounded-xl border text-left transition',
                role === opt.value
                  ? 'border-[#EE4D2D] bg-[#FFF1EE] text-[#EE4D2D]'
                  : 'border-gray-200 bg-white hover:border-gray-300 text-gray-800',
              )}
            >
              <div className="flex items-center gap-2 font-bold text-xs">
                {opt.icon}
                {opt.label}
              </div>
              <p className="text-[11px] text-gray-500 mt-1">{opt.desc}</p>
            </button>
          ))}
        </div>

        <form onSubmit={onSubmit} className="mt-5 space-y-3.5">
          {error && (
            <div className="rounded-xl bg-red-50 border border-red-200 px-3.5 py-2.5 text-xs text-red-700 font-medium">
              {error}
            </div>
          )}

          <Input
            label="Họ và tên *"
            value={fullName}
            onChange={(e) => setFullName(e.target.value)}
            placeholder="Nguyễn Văn A"
            required
          />

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
            <Input
              label="Email *"
              type="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="ban@email.com"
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
            label="Mật khẩu *"
            type="password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            placeholder="Tối thiểu 6 ký tự"
            required
          />

          <Input
            label="Địa chỉ mặc định"
            value={address}
            onChange={(e) => setAddress(e.target.value)}
            placeholder="Số nhà, đường, quận/huyện, TP.HCM"
          />

          <Button type="submit" size="lg" className="w-full mt-2" loading={loading}>
            Đăng ký tài khoản
          </Button>
        </form>

        <p className="mt-5 text-center text-xs text-gray-500">
          Đã có tài khoản?{' '}
          <Link to="/login" className="font-bold text-[#EE4D2D] hover:underline">
            Đăng nhập ngay
          </Link>
        </p>
      </Card>
    </div>
  );
}
