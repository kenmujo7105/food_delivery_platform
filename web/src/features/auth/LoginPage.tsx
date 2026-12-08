import { useState } from 'react';
import { Link, useLocation, useNavigate, useSearchParams } from 'react-router-dom';
import { useQueryClient } from '@tanstack/react-query';
import { ArrowRight, Lock, Mail, Sparkles, UtensilsCrossed } from 'lucide-react';
import { toast } from 'sonner';
import { GoogleAuthButton } from '@/components/auth/GoogleAuthButton';
import { Button, Card, Input, PasswordInput } from '@/components/ui/primitives';
import { DEMO_ACCOUNTS } from '@/constants/demo-accounts';
import { ROLE_META } from '@/constants/status-meta';
import { api } from '@/lib/api-client';
import { useAuthStore } from '@/stores/auth.store';

export function LoginPage() {
  const location = useLocation();
  const initialEmail = (location.state as { email?: string } | null)?.email || 'customer@food.local';

  const [email, setEmail] = useState(initialEmail);
  const [password, setPassword] = useState(initialEmail === 'customer@food.local' ? '123456' : '');
  const [loading, setLoading] = useState(false);
  const [googleLoading, setGoogleLoading] = useState(false);
  const [demoLoading, setDemoLoading] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const setSession = useAuthStore((s) => s.setSession);
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const qc = useQueryClient();

  function finishLogin(accessToken: string, user: NonNullable<ReturnType<typeof useAuthStore.getState>['user']>) {
    setSession(accessToken, user);
    qc.clear();
    toast.success(`Chào mừng ${user.fullName}!`);
    const redirect = params.get('redirect');
    if (redirect && user.role === 'customer') {
      navigate(redirect, { replace: true });
    } else {
      navigate(ROLE_META[user.role].homePath, { replace: true });
    }
  }

  async function doLogin(targetEmail: string, targetPassword: string, isDemo = false) {
    setError(null);
    if (isDemo) setDemoLoading(targetEmail);
    else setLoading(true);
    try {
      const res = await api.login(targetEmail.trim(), targetPassword);
      finishLogin(res.accessToken, res.user);
    } catch (err: any) {
      const msg = err?.message || 'Đăng nhập thất bại';
      setError(msg);
      toast.error(msg);
    } finally {
      setLoading(false);
      setDemoLoading(null);
    }
  }

  async function handleGoogleCredential(credential: string) {
    setError(null);
    setGoogleLoading(true);
    try {
      const res = await api.googleAuth(credential);
      if (res.needsRegistration && res.registrationToken && res.googleProfile) {
        toast.info('Vui lòng chọn vai trò và nhập số điện thoại thực để hoàn tất đăng ký Google');
        navigate('/register', {
          state: {
            googlePending: {
              registrationToken: res.registrationToken,
              googleProfile: res.googleProfile,
            },
          },
        });
        return;
      }
      if (res.accessToken && res.user) {
        finishLogin(res.accessToken, res.user);
      }
    } catch (err: any) {
      const msg = err?.message || 'Đăng nhập Google thất bại';
      setError(msg);
      toast.error(msg);
    } finally {
      setGoogleLoading(false);
    }
  }

  function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!email || !password) {
      setError('Vui lòng nhập đầy đủ email và mật khẩu');
      return;
    }
    doLogin(email, password);
  }

  const busy = loading || googleLoading || !!demoLoading;

  return (
    <div className="min-h-screen bg-[#F7F8FA] flex items-center justify-center p-4">
      <div className="w-full max-w-5xl grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch">
        {/* Left: Login Form */}
        <Card className="lg:col-span-6 p-6 sm:p-8 flex flex-col justify-between">
          <div>
            <Link to="/" className="inline-flex items-center gap-2.5 mb-6">
              <div className="h-10 w-10 rounded-xl bg-gradient-to-br from-[#EE4D2D] to-[#FF7337] text-white flex items-center justify-center shadow-sm">
                <UtensilsCrossed className="h-5 w-5" />
              </div>
              <div>
                <p className="text-lg font-extrabold text-gray-900">
                  Food<span className="text-[#EE4D2D]">Fast</span>
                </p>
                <p className="text-[11px] text-gray-500">Hệ thống đặt đồ ăn Microservices</p>
              </div>
            </Link>

            <h1 className="text-2xl font-extrabold text-gray-900">Đăng nhập hệ thống</h1>
            <p className="text-xs text-gray-500 mt-1">
              Một tài khoản duy nhất — tự động chuyển vào đúng không gian theo vai trò.
            </p>

            <form onSubmit={onSubmit} className="mt-6 space-y-4">
              {error && (
                <div className="rounded-xl bg-red-50 border border-red-200 px-3.5 py-2.5 text-xs text-red-700 font-medium">
                  {error}
                </div>
              )}

              <Input
                label="Email"
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="customer@food.local"
                autoComplete="email"
                required
              />

              <div className="space-y-1.5">
                <div className="flex items-center justify-between">
                  <label htmlFor="login-password" className="block text-xs font-semibold text-gray-700">
                    Mật khẩu
                  </label>
                  <Link
                    to="/forgot-password"
                    state={{ email: email.trim() }}
                    className="text-xs font-semibold text-[#EE4D2D] hover:underline"
                  >
                    Quên mật khẩu?
                  </Link>
                </div>
                <PasswordInput
                  id="login-password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="••••••••"
                  autoComplete="current-password"
                  required
                />
              </div>

              <Button type="submit" size="lg" className="w-full" loading={loading} disabled={busy}>
                <Lock className="h-4 w-4" />
                Đăng nhập
              </Button>
            </form>

            <div className="relative my-5">
              <div className="absolute inset-0 flex items-center">
                <span className="w-full border-t border-gray-200" />
              </div>
              <div className="relative flex justify-center text-[11px] uppercase">
                <span className="bg-white px-3 text-gray-400 font-semibold">Hoặc</span>
              </div>
            </div>

            <GoogleAuthButton mode="login" disabled={busy} onCredential={handleGoogleCredential} />
          </div>

          <div className="mt-6 pt-5 border-t border-gray-100 flex items-center justify-between text-xs text-gray-500">
            <span>Chưa có tài khoản?</span>
            <Link to="/register" className="font-bold text-[#EE4D2D] hover:underline inline-flex items-center gap-1">
              Đăng ký ngay <ArrowRight className="h-3.5 w-3.5" />
            </Link>
          </div>
        </Card>

        {/* Right: Demo Quick Login */}
        <div className="lg:col-span-6 rounded-2xl bg-gradient-to-br from-gray-950 via-gray-900 to-gray-950 text-white p-6 sm:p-8 flex flex-col justify-between shadow-xl">
          <div>
            <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-[#EE4D2D]/20 text-[#FF8A65] text-xs font-bold mb-4">
              <Sparkles className="h-3.5 w-3.5" />
              Đăng nhập nhanh Demo (Mật khẩu: 123456)
            </div>
            <h2 className="text-xl font-extrabold">Trải nghiệm đủ 4 vai trò SOA</h2>
            <p className="text-xs text-gray-400 mt-1.5 leading-relaxed">
              Nhấn chọn bất kỳ tài khoản seed nào bên dưới để kiểm thử luồng Saga Choreography giữa Auth, Restaurant,
              Order, Payment, Delivery & Notification.
            </p>

            <div className="mt-5 space-y-2.5">
              {DEMO_ACCOUNTS.map((acc) => (
                <button
                  key={acc.email}
                  type="button"
                  disabled={busy}
                  onClick={() => doLogin(acc.email, acc.password, true)}
                  className="w-full text-left p-3.5 rounded-xl bg-white/5 hover:bg-white/10 border border-white/10 hover:border-[#EE4D2D]/60 transition flex items-center justify-between gap-3 group"
                >
                  <div className="min-w-0">
                    <div className="flex items-center gap-2">
                      <span className="text-sm font-bold text-white">{acc.label}</span>
                      <span className="text-[10px] font-mono px-2 py-0.5 rounded-full bg-white/10 text-gray-300">
                        {acc.badge}
                      </span>
                    </div>
                    <p className="text-xs text-gray-400 mt-0.5 truncate">{acc.description}</p>
                    <p className="text-[11px] font-mono text-gray-500 mt-0.5 flex items-center gap-1">
                      <Mail className="h-3 w-3" /> {acc.email}
                    </p>
                  </div>
                  <div className="shrink-0">
                    <span className="inline-flex items-center justify-center h-8 px-3 rounded-lg bg-[#EE4D2D] text-white text-xs font-bold group-hover:bg-[#D73211] transition">
                      {demoLoading === acc.email ? '...' : 'Vào'}
                    </span>
                  </div>
                </button>
              ))}
            </div>
          </div>

          <div className="mt-6 pt-4 border-t border-white/10 flex items-center justify-between text-[11px] text-gray-400">
            <span>API Gateway: http://localhost:8080</span>
            <Link to="/" className="text-gray-300 hover:text-white underline">
              Về trang chủ không cần đăng nhập
            </Link>
          </div>
        </div>
      </div>
    </div>
  );
}
