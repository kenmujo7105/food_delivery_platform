import { useEffect, useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { useQueryClient } from '@tanstack/react-query';
import {
  ArrowLeft,
  CheckCircle2,
  ChefHat,
  Clock,
  Info,
  Lock,
  MailCheck,
  RefreshCw,
  ShieldCheck,
  ShoppingBag,
  Truck,
  UtensilsCrossed,
} from 'lucide-react';
import { toast } from 'sonner';
import { GoogleAuthButton } from '@/components/auth/GoogleAuthButton';
import { OtpInput } from '@/components/auth/OtpInput';
import { MapAddressPicker } from '@/components/maps/MapAddressPicker';
import { Button, Card, Input, PasswordInput } from '@/components/ui/primitives';
import { ROLE_META } from '@/constants/status-meta';
import { api } from '@/lib/api-client';
import { cn } from '@/lib/format';
import { validateRealVnPhone } from '@/lib/phone';
import { useAuthStore } from '@/stores/auth.store';
import type { MapAddressInput, SelfServiceRole, UserRole } from '@/types/api';

type RegisterStep = 'form' | 'otp' | 'google_complete';

interface GooglePendingState {
  registrationToken: string;
  googleProfile: {
    email: string;
    fullName: string;
    avatarUrl?: string | null;
  };
}

const ROLE_OPTIONS: { value: SelfServiceRole; label: string; desc: string; icon: React.ReactNode }[] = [
  { value: 'customer', label: 'Khách hàng', desc: 'Đặt đồ ăn & thanh toán ví/COD', icon: <ShoppingBag className="h-4 w-4" /> },
  { value: 'restaurant_owner', label: 'Chủ quán', desc: 'Mở quán, quản lý menu & đơn', icon: <ChefHat className="h-4 w-4" /> },
  { value: 'shipper', label: 'Shipper', desc: 'Nhận đơn & giao hàng nhanh', icon: <Truck className="h-4 w-4" /> },
];

function formatCountdown(seconds: number) {
  const m = Math.floor(seconds / 60);
  const s = seconds % 60;
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

function getSelectionConflict(selected: SelfServiceRole[], candidate: SelfServiceRole): string | null {
  if (selected.includes(candidate)) return null;
  if (candidate === 'restaurant_owner' && selected.includes('shipper')) {
    return 'Không thể chọn cùng Shipper';
  }
  if (candidate === 'shipper' && selected.includes('restaurant_owner')) {
    return 'Không thể chọn cùng Chủ quán';
  }
  if (selected.length >= 2) {
    return 'Tối đa 2 vai trò / email';
  }
  return null;
}

export function RegisterPage() {
  const location = useLocation();
  const initialGooglePending = (location.state as { googlePending?: GooglePendingState } | null)?.googlePending || null;

  const [step, setStep] = useState<RegisterStep>(initialGooglePending ? 'google_complete' : 'form');
  const [selectedRoles, setSelectedRoles] = useState<SelfServiceRole[]>(['customer']);
  const [fullName, setFullName] = useState(initialGooglePending?.googleProfile.fullName || '');
  const [email, setEmail] = useState(initialGooglePending?.googleProfile.email || '');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [phone, setPhone] = useState('');
  const [phoneTouched, setPhoneTouched] = useState(false);
  const [mapAddress, setMapAddress] = useState<MapAddressInput | null>(null);

  // OTP state
  const [otp, setOtp] = useState('');
  const [otpMode, setOtpMode] = useState<'register' | 'add_role'>('register');
  const [existingRolesOnAccount, setExistingRolesOnAccount] = useState<UserRole[]>([]);
  const [otpExpiresIn, setOtpExpiresIn] = useState(0);
  const [resendCooldown, setResendCooldown] = useState(0);
  const [devOtp, setDevOtp] = useState<string | null>(null);
  const [deliveryMode, setDeliveryMode] = useState<'smtp' | 'dev'>('dev');

  // Google pending registration state
  const [googlePending, setGooglePending] = useState<GooglePendingState | null>(initialGooglePending);

  const [loading, setLoading] = useState(false);
  const [resending, setResending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const setSession = useAuthStore((s) => s.setSession);
  const navigate = useNavigate();
  const qc = useQueryClient();

  useEffect(() => {
    if (otpExpiresIn <= 0 && resendCooldown <= 0) return;
    const timer = window.setInterval(() => {
      setOtpExpiresIn((prev) => (prev > 0 ? prev - 1 : 0));
      setResendCooldown((prev) => (prev > 0 ? prev - 1 : 0));
    }, 1000);
    return () => window.clearInterval(timer);
  }, [otpExpiresIn > 0, resendCooldown > 0]);

  const phoneCheck = phone.trim() ? validateRealVnPhone(phone) : null;
  const primaryRole = selectedRoles[0] || 'customer';

  function toggleRole(target: SelfServiceRole) {
    setError(null);
    if (selectedRoles.includes(target)) {
      if (selectedRoles.length === 1) {
        toast.info('Cần chọn ít nhất 1 vai trò');
        return;
      }
      setSelectedRoles((prev) => prev.filter((r) => r !== target));
      return;
    }

    const conflict = getSelectionConflict(selectedRoles, target);
    if (conflict) {
      toast.error('Không thể kết hợp Chủ quán và Shipper trên cùng 1 tài khoản (tối đa 2 vai trò tương thích)');
      return;
    }
    setSelectedRoles((prev) => [...prev, target]);
  }

  function completeSession(
    accessToken: string,
    user: NonNullable<ReturnType<typeof useAuthStore.getState>['user']>,
    message: string,
  ) {
    setSession(accessToken, user);
    qc.clear();
    toast.success(message);
    navigate(ROLE_META[user.role].homePath, { replace: true });
  }

  async function onSendOtp(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setPhoneTouched(true);

    if (selectedRoles.length === 0) {
      setError('Vui lòng chọn ít nhất 1 vai trò');
      return;
    }
    if (fullName.trim().length < 2) {
      setError('Họ tên phải có ít nhất 2 ký tự');
      return;
    }
    const check = validateRealVnPhone(phone);
    if (!check.valid) {
      setError(check.message);
      return;
    }
    if (password.length < 6) {
      setError('Mật khẩu tối thiểu 6 ký tự');
      return;
    }
    if (password !== confirmPassword) {
      setError('Mật khẩu xác nhận không khớp');
      return;
    }
    if (!mapAddress) {
      setError('Vui lòng chọn ít nhất 1 địa chỉ trên bản đồ để đăng ký');
      return;
    }

    setLoading(true);
    try {
      const res = await api.sendRegisterOtp({
        email: email.trim(),
        password,
        fullName: fullName.trim(),
        phone: check.normalized,
        address: mapAddress,
        roles: selectedRoles,
      });
      setPhone(check.normalized);
      setOtp('');
      setOtpMode(res.mode === 'add_role' ? 'add_role' : 'register');
      setExistingRolesOnAccount(res.existingRoles || []);
      setOtpExpiresIn(res.expiresInSeconds);
      setResendCooldown(res.resendAfterSeconds);
      setDeliveryMode(res.deliveryMode);
      setDevOtp(res.devOtp || null);
      setStep('otp');
      toast.success(res.message);
    } catch (err: any) {
      const msg = err?.message || 'Không thể gửi mã OTP';
      setError(msg);
      toast.error(msg);
    } finally {
      setLoading(false);
    }
  }

  async function onResendOtp() {
    if (resendCooldown > 0 || resending || !mapAddress) return;
    setError(null);
    setResending(true);
    try {
      const check = validateRealVnPhone(phone);
      const res = await api.sendRegisterOtp({
        email: email.trim(),
        password,
        fullName: fullName.trim(),
        phone: check.valid ? check.normalized : phone.trim(),
        address: mapAddress,
        roles: selectedRoles,
      });
      setOtp('');
      setOtpMode(res.mode === 'add_role' ? 'add_role' : 'register');
      setExistingRolesOnAccount(res.existingRoles || []);
      setOtpExpiresIn(res.expiresInSeconds);
      setResendCooldown(res.resendAfterSeconds);
      setDeliveryMode(res.deliveryMode);
      setDevOtp(res.devOtp || null);
      toast.success('Đã gửi lại mã OTP mới');
    } catch (err: any) {
      const msg = err?.message || 'Không thể gửi lại mã OTP';
      setError(msg);
      toast.error(msg);
    } finally {
      setResending(false);
    }
  }

  async function onVerifyAndRegister(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    if (!/^\d{6}$/.test(otp)) {
      setError('Vui lòng nhập đầy đủ 6 chữ số OTP');
      return;
    }

    setLoading(true);
    try {
      if (otpMode === 'add_role') {
        const res = await api.addRoleToExistingAccount({
          email: email.trim(),
          password,
          roles: selectedRoles,
          otp,
          displayName: fullName.trim() || undefined,
        });
        completeSession(
          res.accessToken,
          res.user,
          `Đã kích hoạt thêm vai trò ${selectedRoles.map((r) => ROLE_META[r].label).join(' & ')} vào tài khoản gốc!`,
        );
        return;
      }

      const check = validateRealVnPhone(phone);
      if (!check.valid) {
        setError(check.message);
        return;
      }
      if (!mapAddress) {
        setError('Vui lòng chọn địa chỉ trên bản đồ');
        return;
      }

      const res = await api.register({
        email: email.trim(),
        password,
        fullName: fullName.trim(),
        phone: check.normalized,
        address: mapAddress,
        roles: selectedRoles,
        otp,
      });
      completeSession(res.accessToken, res.user, 'Xác thực OTP & đăng ký tài khoản thành công!');
    } catch (err: any) {
      const msg = err?.message || 'Xác thực OTP thất bại';
      setError(msg);
      toast.error(msg);
    } finally {
      setLoading(false);
    }
  }

  async function handleGoogleCredential(credential: string) {
    setError(null);
    setLoading(true);
    try {
      const res = await api.googleAuth(credential, {
        intent: 'register',
        roles: selectedRoles,
      });
      if (res.needsRegistration && res.registrationToken && res.googleProfile) {
        setGooglePending({
          registrationToken: res.registrationToken,
          googleProfile: res.googleProfile,
        });
        setFullName(res.googleProfile.fullName || '');
        setEmail(res.googleProfile.email);
        setStep('google_complete');
        toast.info('Tài khoản Google đã xác minh! Hãy chọn 1–2 vai trò tương thích và nhập SĐT thực để hoàn tất.');
        return;
      }
      if (res.accessToken && res.user) {
        const addedMsg =
          res.addedRoles && res.addedRoles.length > 0
            ? `Đã gắn thêm vai trò ${res.addedRoles.map((r) => ROLE_META[r].label).join(', ')} vào tài khoản Google!`
            : `Chào mừng trở lại, ${res.user.fullName}!`;
        completeSession(res.accessToken, res.user, addedMsg);
      }
    } catch (err: any) {
      const msg = err?.message || 'Đăng ký bằng Google thất bại';
      setError(msg);
      toast.error(msg);
    } finally {
      setLoading(false);
    }
  }

  async function onCompleteGoogleRegister(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setPhoneTouched(true);

    if (!googlePending) {
      setStep('form');
      return;
    }
    if (selectedRoles.length === 0) {
      setError('Vui lòng chọn ít nhất 1 vai trò');
      return;
    }
    if (fullName.trim().length < 2) {
      setError('Họ tên phải có ít nhất 2 ký tự');
      return;
    }
    const check = validateRealVnPhone(phone);
    if (!check.valid) {
      setError(check.message);
      return;
    }
    if (!mapAddress) {
      setError('Vui lòng chọn ít nhất 1 địa chỉ trên bản đồ để hoàn tất đăng ký');
      return;
    }

    setLoading(true);
    try {
      const res = await api.googleComplete({
        registrationToken: googlePending.registrationToken,
        fullName: fullName.trim(),
        phone: check.normalized,
        address: mapAddress,
        roles: selectedRoles,
      });
      completeSession(res.accessToken, res.user, 'Đăng ký bằng Google thành công!');
    } catch (err: any) {
      const msg = err?.message || 'Không thể hoàn tất đăng ký Google';
      setError(msg);
      toast.error(msg);
    } finally {
      setLoading(false);
    }
  }

  const roleSelectorBlock = (
    <div className="space-y-2">
      <div className="flex items-center justify-between gap-2">
        <span className="text-xs font-bold text-gray-800">
          Chọn vai trò ({selectedRoles.length}/2 tối đa)
        </span>
        <span className="text-[11px] text-gray-500">Không kết hợp Chủ quán &amp; Shipper</span>
      </div>
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
        {ROLE_OPTIONS.map((opt) => {
          const isSelected = selectedRoles.includes(opt.value);
          const conflict = getSelectionConflict(selectedRoles, opt.value);
          return (
            <button
              key={opt.value}
              type="button"
              onClick={() => toggleRole(opt.value)}
              className={cn(
                'p-3 rounded-xl border text-left transition relative',
                isSelected
                  ? 'border-[#EE4D2D] bg-[#FFF1EE] text-[#EE4D2D] ring-1 ring-[#EE4D2D]/20'
                  : conflict
                    ? 'border-gray-200 bg-gray-50 text-gray-400 cursor-not-allowed'
                    : 'border-gray-200 bg-white hover:border-gray-300 text-gray-800',
              )}
            >
              <div className="flex items-center justify-between gap-1 font-bold text-xs">
                <span className="inline-flex items-center gap-1.5">
                  {opt.icon}
                  {opt.label}
                </span>
                {isSelected ? (
                  <CheckCircle2 className="h-4 w-4 text-[#EE4D2D]" />
                ) : conflict ? (
                  <Lock className="h-3.5 w-3.5 text-gray-400" />
                ) : null}
              </div>
              <p className="text-[11px] text-gray-500 mt-1">{conflict || opt.desc}</p>
            </button>
          );
        })}
      </div>
      <p className="text-[11px] text-gray-500 flex items-start gap-1.5">
        <Info className="h-3.5 w-3.5 text-gray-400 shrink-0 mt-0.5" />
        <span>
          Một email tạo duy nhất <strong>1 tài khoản gốc</strong>, hỗ trợ kết hợp <strong>Khách hàng + Chủ quán</strong>{' '}
          hoặc <strong>Khách hàng + Shipper</strong>. Nếu email đã có tài khoản, nhập đúng mật khẩu cũ để kích hoạt thêm
          vai trò thứ 2.
        </span>
      </p>
    </div>
  );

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

        {/* ───────────── STEP 1: REGISTRATION FORM ───────────── */}
        {step === 'form' && (
          <>
            <h1 className="text-2xl font-extrabold text-gray-900">Tạo tài khoản / Đăng ký vai trò</h1>
            <p className="text-xs text-gray-500 mt-1">
              Chọn 1 hoặc tối đa 2 vai trò tương thích, nhập số điện thoại thực và xác thực mã OTP qua email.
            </p>

            <div className="mt-5">{roleSelectorBlock}</div>

            <div className="mt-5">
              <GoogleAuthButton mode="register" disabled={loading} onCredential={handleGoogleCredential} />
            </div>

            <div className="relative my-5">
              <div className="absolute inset-0 flex items-center">
                <span className="w-full border-t border-gray-200" />
              </div>
              <div className="relative flex justify-center text-[11px] uppercase">
                <span className="bg-white px-3 text-gray-400 font-semibold">Hoặc đăng ký với Email &amp; OTP</span>
              </div>
            </div>

            <form onSubmit={onSendOtp} className="space-y-3.5">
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
                  autoComplete="email"
                  required
                />
                <div>
                  <Input
                    label="Số điện thoại thực *"
                    type="tel"
                    value={phone}
                    onChange={(e) => {
                      setPhone(e.target.value);
                      if (!phoneTouched) setPhoneTouched(true);
                    }}
                    onBlur={() => setPhoneTouched(true)}
                    placeholder="0912345678 hoặc +84..."
                    error={phoneTouched && phoneCheck && !phoneCheck.valid ? phoneCheck.message : undefined}
                    required
                  />
                  {phoneCheck?.valid && (
                    <p className="mt-1 text-[11px] font-medium text-emerald-700 inline-flex items-center gap-1">
                      <CheckCircle2 className="h-3.5 w-3.5" />
                      Hợp lệ · Nhà mạng {phoneCheck.carrier} ({phoneCheck.normalized})
                    </p>
                  )}
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                <PasswordInput
                  label="Mật khẩu *"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="Tối thiểu 6 ký tự"
                  autoComplete="new-password"
                  required
                />
                <PasswordInput
                  label="Xác nhận mật khẩu *"
                  value={confirmPassword}
                  onChange={(e) => setConfirmPassword(e.target.value)}
                  placeholder="Nhập lại mật khẩu"
                  autoComplete="new-password"
                  error={confirmPassword && password !== confirmPassword ? 'Mật khẩu xác nhận không khớp' : undefined}
                  required
                />
              </div>

              <MapAddressPicker
                title="Địa chỉ mặc định trên bản đồ (bắt buộc)"
                value={mapAddress}
                onChange={setMapAddress}
                defaultLabel={primaryRole === 'restaurant_owner' ? 'Cửa hàng' : 'Nhà riêng'}
                required
              />

              <Button type="submit" size="lg" className="w-full mt-2" loading={loading}>
                <ShieldCheck className="h-4 w-4" />
                Tiếp tục &amp; Gửi mã OTP
              </Button>
            </form>
          </>
        )}

        {/* ───────────── STEP 2: VERIFY REGISTRATION / ADD_ROLE OTP ───────────── */}
        {step === 'otp' && (
          <div className="space-y-5">
            <button
              type="button"
              onClick={() => {
                setStep('form');
                setError(null);
              }}
              className="inline-flex items-center gap-1.5 text-xs font-semibold text-gray-500 hover:text-gray-800"
            >
              <ArrowLeft className="h-3.5 w-3.5" /> Quay lại chỉnh sửa thông tin
            </button>

            <div className="text-center space-y-2">
              <div className="mx-auto h-12 w-12 rounded-2xl bg-[#FFF1EE] text-[#EE4D2D] flex items-center justify-center">
                <MailCheck className="h-6 w-6" />
              </div>
              <h1 className="text-xl font-extrabold text-gray-900">
                {otpMode === 'add_role' ? 'Xác nhận kích hoạt thêm vai trò' : 'Xác nhận mã OTP'}
              </h1>
              <p className="text-xs text-gray-500 leading-relaxed">
                Nhập mã 6 chữ số đã gửi tới <span className="font-bold text-gray-900">{email.trim()}</span>{' '}
                {otpMode === 'add_role'
                  ? `để gắn thêm vai trò ${selectedRoles.map((r) => ROLE_META[r].label).join(', ')} vào tài khoản gốc hiện có.`
                  : `để kích hoạt tài khoản với vai trò ${selectedRoles.map((r) => ROLE_META[r].label).join(' + ')}.`}
              </p>
            </div>

            {otpMode === 'add_role' && existingRolesOnAccount.length > 0 && (
              <div className="rounded-xl bg-blue-50 border border-blue-200 p-3 text-xs text-blue-900">
                Email này đã có tài khoản gốc ({existingRolesOnAccount.map((r) => ROLE_META[r].label).join(', ')}). Hệ
                thống sẽ <strong>giữ nguyên tài khoản &amp; mật khẩu hiện tại</strong> và chỉ gắn thêm hồ sơ vai trò mới.
              </div>
            )}

            {deliveryMode === 'dev' && devOtp && (
              <div className="rounded-xl bg-amber-50 border border-amber-200 p-3.5 text-xs text-amber-900 flex items-center justify-between gap-3">
                <div>
                  <p className="font-bold">Chế độ Dev (chưa cấu hình SMTP)</p>
                  <p className="text-[11px] text-amber-800 mt-0.5">
                    Mã OTP của bạn: <span className="font-mono text-sm font-extrabold text-[#EE4D2D]">{devOtp}</span>
                  </p>
                </div>
                <Button
                  type="button"
                  size="xs"
                  variant="outline"
                  onClick={() => setOtp(devOtp)}
                  className="shrink-0 border-amber-300 text-amber-900 hover:bg-amber-100"
                >
                  Điền mã
                </Button>
              </div>
            )}

            <form onSubmit={onVerifyAndRegister} className="space-y-4">
              {error && (
                <div className="rounded-xl bg-red-50 border border-red-200 px-3.5 py-2.5 text-xs text-red-700 font-medium text-center">
                  {error}
                </div>
              )}

              <OtpInput value={otp} onChange={setOtp} disabled={loading} error={Boolean(error)} />

              <div className="flex items-center justify-between text-xs text-gray-500 px-1">
                <span className="inline-flex items-center gap-1">
                  <Clock className="h-3.5 w-3.5 text-gray-400" />
                  {otpExpiresIn > 0 ? (
                    <>
                      Hết hạn sau <strong className="font-mono text-gray-800">{formatCountdown(otpExpiresIn)}</strong>
                    </>
                  ) : (
                    <span className="text-red-600 font-semibold">Mã OTP đã hết hạn</span>
                  )}
                </span>

                <button
                  type="button"
                  disabled={resendCooldown > 0 || resending}
                  onClick={onResendOtp}
                  className="inline-flex items-center gap-1 font-semibold text-[#EE4D2D] hover:underline disabled:opacity-50 disabled:no-underline"
                >
                  <RefreshCw className={cn('h-3.5 w-3.5', resending && 'animate-spin')} />
                  {resendCooldown > 0 ? `Gửi lại (${resendCooldown}s)` : 'Gửi lại mã OTP'}
                </button>
              </div>

              <Button type="submit" size="lg" className="w-full" loading={loading} disabled={otp.length < 6}>
                <CheckCircle2 className="h-4 w-4" />
                {otpMode === 'add_role' ? 'Xác nhận & Kích hoạt vai trò mới' : 'Xác nhận & Tạo tài khoản'}
              </Button>
            </form>
          </div>
        )}

        {/* ───────────── STEP 3: COMPLETE GOOGLE REGISTRATION ───────────── */}
        {step === 'google_complete' && googlePending && (
          <div className="space-y-5">
            <button
              type="button"
              onClick={() => {
                setGooglePending(null);
                setStep('form');
                setError(null);
              }}
              className="inline-flex items-center gap-1.5 text-xs font-semibold text-gray-500 hover:text-gray-800"
            >
              <ArrowLeft className="h-3.5 w-3.5" /> Chọn cách đăng ký khác
            </button>

            <div>
              <h1 className="text-2xl font-extrabold text-gray-900">Hoàn tất đăng ký Google</h1>
              <p className="text-xs text-gray-500 mt-1">
                Email Google đã được xác minh. Chọn 1 hoặc tối đa 2 vai trò tương thích và bổ sung số điện thoại thực.
              </p>
            </div>

            <div className="flex items-center gap-3 p-3.5 rounded-xl bg-emerald-50/70 border border-emerald-200">
              {googlePending.googleProfile.avatarUrl ? (
                <img
                  src={googlePending.googleProfile.avatarUrl}
                  alt={googlePending.googleProfile.fullName}
                  className="h-11 w-11 rounded-full object-cover border border-emerald-200"
                />
              ) : (
                <div className="h-11 w-11 rounded-full bg-emerald-600 text-white font-bold flex items-center justify-center">
                  {googlePending.googleProfile.fullName.charAt(0).toUpperCase()}
                </div>
              )}
              <div className="min-w-0">
                <p className="text-sm font-bold text-gray-900 truncate">{googlePending.googleProfile.fullName}</p>
                <p className="text-xs text-emerald-800 truncate flex items-center gap-1">
                  <CheckCircle2 className="h-3.5 w-3.5 shrink-0" />
                  {googlePending.googleProfile.email}
                </p>
              </div>
            </div>

            {roleSelectorBlock}

            <form onSubmit={onCompleteGoogleRegister} className="space-y-3.5">
              {error && (
                <div className="rounded-xl bg-red-50 border border-red-200 px-3.5 py-2.5 text-xs text-red-700 font-medium">
                  {error}
                </div>
              )}

              <Input
                label="Họ và tên *"
                value={fullName}
                onChange={(e) => setFullName(e.target.value)}
                required
              />

              <div>
                <Input
                  label="Số điện thoại thực *"
                  type="tel"
                  value={phone}
                  onChange={(e) => {
                    setPhone(e.target.value);
                    if (!phoneTouched) setPhoneTouched(true);
                  }}
                  onBlur={() => setPhoneTouched(true)}
                  placeholder="0912345678 hoặc +84..."
                  error={phoneTouched && phoneCheck && !phoneCheck.valid ? phoneCheck.message : undefined}
                  required
                />
                {phoneCheck?.valid && (
                  <p className="mt-1 text-[11px] font-medium text-emerald-700 inline-flex items-center gap-1">
                    <CheckCircle2 className="h-3.5 w-3.5" />
                    Hợp lệ · Nhà mạng {phoneCheck.carrier} ({phoneCheck.normalized})
                  </p>
                )}
              </div>

              <MapAddressPicker
                title="Địa chỉ mặc định trên bản đồ (bắt buộc)"
                value={mapAddress}
                onChange={setMapAddress}
                defaultLabel={primaryRole === 'restaurant_owner' ? 'Cửa hàng' : 'Nhà riêng'}
                required
              />

              <Button type="submit" size="lg" className="w-full" loading={loading}>
                Hoàn tất đăng ký bằng Google
              </Button>
            </form>
          </div>
        )}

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
