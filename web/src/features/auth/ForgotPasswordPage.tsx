import { useEffect, useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import {
  ArrowLeft,
  CheckCircle2,
  Clock,
  KeyRound,
  Mail,
  RefreshCw,
  ShieldCheck,
  UtensilsCrossed,
} from 'lucide-react';
import { toast } from 'sonner';
import { OtpInput } from '@/components/auth/OtpInput';
import { Button, Card, Input, PasswordInput } from '@/components/ui/primitives';
import { api } from '@/lib/api-client';
import { cn } from '@/lib/format';

type ForgotStep = 'email' | 'otp' | 'reset' | 'done';

function formatCountdown(seconds: number) {
  const m = Math.floor(seconds / 60);
  const s = seconds % 60;
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

export function ForgotPasswordPage() {
  const location = useLocation();
  const navigate = useNavigate();
  const prefilledEmail = (location.state as { email?: string } | null)?.email || '';

  const [step, setStep] = useState<ForgotStep>('email');
  const [email, setEmail] = useState(prefilledEmail);
  const [otp, setOtp] = useState('');
  const [resetToken, setResetToken] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');

  const [otpExpiresIn, setOtpExpiresIn] = useState(0);
  const [resendCooldown, setResendCooldown] = useState(0);
  const [devOtp, setDevOtp] = useState<string | null>(null);
  const [deliveryMode, setDeliveryMode] = useState<'smtp' | 'dev'>('dev');

  const [loading, setLoading] = useState(false);
  const [resending, setResending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (otpExpiresIn <= 0 && resendCooldown <= 0) return;
    const timer = window.setInterval(() => {
      setOtpExpiresIn((prev) => (prev > 0 ? prev - 1 : 0));
      setResendCooldown((prev) => (prev > 0 ? prev - 1 : 0));
    }, 1000);
    return () => window.clearInterval(timer);
  }, [otpExpiresIn > 0, resendCooldown > 0]);

  async function onRequestOtp(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    if (!email.trim()) {
      setError('Vui lòng nhập email tài khoản');
      return;
    }

    setLoading(true);
    try {
      const res = await api.forgotPassword(email.trim());
      setOtp('');
      setOtpExpiresIn(res.expiresInSeconds);
      setResendCooldown(res.resendAfterSeconds);
      setDeliveryMode(res.deliveryMode);
      setDevOtp(res.devOtp || null);
      setStep('otp');
      toast.success(res.message);
    } catch (err: any) {
      const msg = err?.message || 'Không thể gửi mã OTP đặt lại mật khẩu';
      setError(msg);
      toast.error(msg);
    } finally {
      setLoading(false);
    }
  }

  async function onResendOtp() {
    if (resendCooldown > 0 || resending) return;
    setError(null);
    setResending(true);
    try {
      const res = await api.forgotPassword(email.trim());
      setOtp('');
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

  async function onVerifyOtp(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    if (!/^\d{6}$/.test(otp)) {
      setError('Vui lòng nhập đầy đủ 6 chữ số OTP');
      return;
    }

    setLoading(true);
    try {
      const res = await api.verifyResetOtp(email.trim(), otp);
      setResetToken(res.resetToken);
      setStep('reset');
      toast.success(res.message);
    } catch (err: any) {
      const msg = err?.message || 'Mã OTP không chính xác';
      setError(msg);
      toast.error(msg);
    } finally {
      setLoading(false);
    }
  }

  async function onResetPassword(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    if (newPassword.length < 6) {
      setError('Mật khẩu mới tối thiểu 6 ký tự');
      return;
    }
    if (newPassword !== confirmPassword) {
      setError('Mật khẩu xác nhận không khớp');
      return;
    }

    setLoading(true);
    try {
      const res = await api.resetPassword({
        email: email.trim(),
        newPassword,
        resetToken,
      });
      toast.success(res.message);
      setStep('done');
    } catch (err: any) {
      const msg = err?.message || 'Không thể đặt lại mật khẩu';
      setError(msg);
      toast.error(msg);
    } finally {
      setLoading(false);
    }
  }

  const stepsMeta = [
    { key: 'email', label: '1. Email' },
    { key: 'otp', label: '2. Mã OTP' },
    { key: 'reset', label: '3. Mật khẩu mới' },
  ];
  const currentIdx = step === 'email' ? 0 : step === 'otp' ? 1 : step === 'reset' ? 2 : 3;

  return (
    <div className="min-h-screen bg-[#F7F8FA] flex items-center justify-center p-4">
      <Card className="w-full max-w-md p-6 sm:p-8">
        <Link to="/" className="inline-flex items-center gap-2.5 mb-5">
          <div className="h-9 w-9 rounded-xl bg-gradient-to-br from-[#EE4D2D] to-[#FF7337] text-white flex items-center justify-center">
            <UtensilsCrossed className="h-5 w-5" />
          </div>
          <span className="text-lg font-extrabold text-gray-900">
            Food<span className="text-[#EE4D2D]">Fast</span>
          </span>
        </Link>

        {/* Progress indicator */}
        {step !== 'done' && (
          <div className="grid grid-cols-3 gap-2 mb-6">
            {stepsMeta.map((item, idx) => (
              <div
                key={item.key}
                className={cn(
                  'rounded-lg px-2 py-1.5 text-center text-[11px] font-bold border transition',
                  idx < currentIdx
                    ? 'bg-emerald-50 border-emerald-200 text-emerald-700'
                    : idx === currentIdx
                      ? 'bg-[#FFF1EE] border-[#EE4D2D] text-[#EE4D2D]'
                      : 'bg-gray-50 border-gray-200 text-gray-400',
                )}
              >
                {item.label}
              </div>
            ))}
          </div>
        )}

        {/* ───────────── STEP 1: EMAIL ───────────── */}
        {step === 'email' && (
          <div className="space-y-4">
            <div>
              <h1 className="text-2xl font-extrabold text-gray-900">Quên mật khẩu</h1>
              <p className="text-xs text-gray-500 mt-1">
                Nhập email đã đăng ký, chúng tôi sẽ gửi mã OTP 6 chữ số để bạn đặt lại mật khẩu.
              </p>
            </div>

            <form onSubmit={onRequestOtp} className="space-y-4">
              {error && (
                <div className="rounded-xl bg-red-50 border border-red-200 px-3.5 py-2.5 text-xs text-red-700 font-medium">
                  {error}
                </div>
              )}

              <Input
                label="Email tài khoản *"
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="ban@email.com"
                autoComplete="email"
                required
              />

              <Button type="submit" size="lg" className="w-full" loading={loading}>
                <Mail className="h-4 w-4" />
                Gửi mã OTP đặt lại mật khẩu
              </Button>
            </form>
          </div>
        )}

        {/* ───────────── STEP 2: OTP ───────────── */}
        {step === 'otp' && (
          <div className="space-y-5">
            <button
              type="button"
              onClick={() => {
                setStep('email');
                setError(null);
              }}
              className="inline-flex items-center gap-1.5 text-xs font-semibold text-gray-500 hover:text-gray-800"
            >
              <ArrowLeft className="h-3.5 w-3.5" /> Đổi địa chỉ email
            </button>

            <div className="text-center space-y-2">
              <div className="mx-auto h-12 w-12 rounded-2xl bg-[#FFF1EE] text-[#EE4D2D] flex items-center justify-center">
                <ShieldCheck className="h-6 w-6" />
              </div>
              <h1 className="text-xl font-extrabold text-gray-900">Nhập mã OTP xác nhận</h1>
              <p className="text-xs text-gray-500 leading-relaxed">
                Mã OTP đặt lại mật khẩu đã được gửi tới <span className="font-bold text-gray-900">{email.trim()}</span>.
              </p>
            </div>

            {deliveryMode === 'dev' && devOtp && (
              <div className="rounded-xl bg-amber-50 border border-amber-200 p-3.5 text-xs text-amber-900 flex items-center justify-between gap-3">
                <div>
                  <p className="font-bold">Chế độ Dev (chưa cấu hình SMTP)</p>
                  <p className="text-[11px] text-amber-800 mt-0.5">
                    Mã OTP: <span className="font-mono text-sm font-extrabold text-[#EE4D2D]">{devOtp}</span>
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

            <form onSubmit={onVerifyOtp} className="space-y-4">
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
                  {resendCooldown > 0 ? `Gửi lại (${resendCooldown}s)` : 'Gửi lại OTP'}
                </button>
              </div>

              <Button type="submit" size="lg" className="w-full" loading={loading} disabled={otp.length < 6}>
                Xác thực OTP
              </Button>
            </form>
          </div>
        )}

        {/* ───────────── STEP 3: NEW PASSWORD ───────────── */}
        {step === 'reset' && (
          <div className="space-y-4">
            <div>
              <h1 className="text-2xl font-extrabold text-gray-900">Đặt lại mật khẩu mới</h1>
              <p className="text-xs text-gray-500 mt-1">
                Tạo mật khẩu mới cho tài khoản <span className="font-semibold text-gray-800">{email.trim()}</span>.
              </p>
            </div>

            <form onSubmit={onResetPassword} className="space-y-4">
              {error && (
                <div className="rounded-xl bg-red-50 border border-red-200 px-3.5 py-2.5 text-xs text-red-700 font-medium">
                  {error}
                </div>
              )}

              <PasswordInput
                label="Mật khẩu mới *"
                value={newPassword}
                onChange={(e) => setNewPassword(e.target.value)}
                placeholder="Tối thiểu 6 ký tự"
                autoComplete="new-password"
                required
              />

              <PasswordInput
                label="Xác nhận mật khẩu mới *"
                value={confirmPassword}
                onChange={(e) => setConfirmPassword(e.target.value)}
                placeholder="Nhập lại mật khẩu mới"
                autoComplete="new-password"
                error={confirmPassword && newPassword !== confirmPassword ? 'Mật khẩu xác nhận không khớp' : undefined}
                required
              />

              <Button type="submit" size="lg" className="w-full" loading={loading}>
                <KeyRound className="h-4 w-4" />
                Lưu mật khẩu mới
              </Button>
            </form>
          </div>
        )}

        {/* ───────────── STEP 4: SUCCESS ───────────── */}
        {step === 'done' && (
          <div className="text-center space-y-4 py-2">
            <div className="mx-auto h-14 w-14 rounded-2xl bg-emerald-50 text-emerald-600 flex items-center justify-center">
              <CheckCircle2 className="h-7 w-7" />
            </div>
            <div>
              <h1 className="text-xl font-extrabold text-gray-900">Đặt lại mật khẩu thành công!</h1>
              <p className="text-xs text-gray-500 mt-1">
                Bạn có thể đăng nhập ngay bằng mật khẩu mới vừa tạo.
              </p>
            </div>
            <Button
              type="button"
              size="lg"
              className="w-full"
              onClick={() => navigate('/login', { replace: true, state: { email: email.trim() } })}
            >
              Về trang đăng nhập
            </Button>
          </div>
        )}

        {step !== 'done' && (
          <p className="mt-6 pt-4 border-t border-gray-100 text-center text-xs text-gray-500">
            Nhớ mật khẩu rồi?{' '}
            <Link to="/login" className="font-bold text-[#EE4D2D] hover:underline">
              Quay lại đăng nhập
            </Link>
          </p>
        )}
      </Card>
    </div>
  );
}
