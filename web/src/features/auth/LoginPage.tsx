import { useEffect, useState } from 'react';
import { Link, useLocation, useNavigate, useSearchParams } from 'react-router-dom';
import { useQueryClient } from '@tanstack/react-query';
import {
  ArrowLeft,
  ArrowRight,
  CheckCircle2,
  ChefHat,
  Lock,
  Mail,
  PlusCircle,
  ShieldAlert,
  ShieldCheck,
  ShoppingBag,
  Sparkles,
  Truck,
  UtensilsCrossed,
} from 'lucide-react';
import { toast } from 'sonner';
import { GoogleAuthButton } from '@/components/auth/GoogleAuthButton';
import { getConflictNotice } from '@/components/common/AccountRoleSwitcher';
import { Button, Card, Input, PasswordInput } from '@/components/ui/primitives';
import { DEMO_ACCOUNTS } from '@/constants/demo-accounts';
import { ROLE_META } from '@/constants/status-meta';
import { api } from '@/lib/api-client';
import { cn } from '@/lib/format';
import { useAuthStore } from '@/stores/auth.store';
import type { RoleSelectionChallenge, SelfServiceRole, User, UserRole } from '@/types/api';

const LOGIN_ROLE_CARDS: {
  value: SelfServiceRole;
  label: string;
  desc: string;
  icon: React.ReactNode;
}[] = [
  {
    value: 'customer',
    label: 'Khách hàng',
    desc: 'Đặt đồ ăn & ví điện tử',
    icon: <ShoppingBag className="h-4 w-4" />,
  },
  {
    value: 'restaurant_owner',
    label: 'Chủ quán',
    desc: 'Quản lý quán & đơn bếp',
    icon: <ChefHat className="h-4 w-4" />,
  },
  {
    value: 'shipper',
    label: 'Shipper',
    desc: 'Nhận & giao đơn hàng',
    icon: <Truck className="h-4 w-4" />,
  },
];

export function LoginPage() {
  const location = useLocation();
  const initialEmail = (location.state as { email?: string } | null)?.email || 'customer@food.local';

  const [email, setEmail] = useState(initialEmail);
  const [password, setPassword] = useState(initialEmail === 'customer@food.local' ? '123456' : '');
  const [preferredRole, setPreferredRole] = useState<SelfServiceRole | null>(null);
  const [roleChallenge, setRoleChallenge] = useState<RoleSelectionChallenge | null>(null);
  const [selectingRole, setSelectingRole] = useState<UserRole | null>(null);

  const [loading, setLoading] = useState(false);
  const [googleLoading, setGoogleLoading] = useState(false);
  const [demoLoading, setDemoLoading] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const setSession = useAuthStore((s) => s.setSession);
  const clearLogoutFlag = useAuthStore((s) => s.clearLogoutFlag);
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const qc = useQueryClient();

  useEffect(() => {
    clearLogoutFlag();
  }, [clearLogoutFlag]);

  function finishLogin(accessToken: string, user: User, customMessage?: string) {
    setSession(accessToken, user);
    qc.clear();
    toast.success(customMessage || `Chào mừng ${user.fullName} (${ROLE_META[user.role].label})!`);
    const redirect = params.get('redirect');
    if (redirect && user.role === 'customer') {
      navigate(redirect, { replace: true });
    } else {
      navigate(ROLE_META[user.role].homePath, { replace: true });
    }
  }

  async function doLogin(
    targetEmail: string,
    targetPassword: string,
    opts?: { isDemo?: boolean; role?: UserRole | null; prompt?: boolean },
  ) {
    const isDemo = Boolean(opts?.isDemo);
    setError(null);
    if (isDemo) setDemoLoading(targetEmail);
    else setLoading(true);
    try {
      const res = await api.login(targetEmail.trim(), targetPassword, {
        ...(opts?.role ? { preferredRole: opts.role } : {}),
        selectRolePrompt: opts?.prompt ?? true,
      });
      if (res.requiresRoleSelection) {
        setRoleChallenge(res);
        return;
      }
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

  async function handleSelectChallengeRole(targetRole: UserRole, activateIfMissing = false) {
    if (!roleChallenge) return;
    setError(null);
    setSelectingRole(targetRole);
    try {
      const res = await api.selectRole({
        roleSelectionToken: roleChallenge.roleSelectionToken,
        role: targetRole,
        activateIfMissing,
      });
      finishLogin(
        res.accessToken,
        res.user,
        res.activatedRole
          ? `Đã kích hoạt & vào vai trò ${ROLE_META[targetRole].label}!`
          : `Đăng nhập với vai trò ${ROLE_META[targetRole].label}`,
      );
    } catch (err: any) {
      const msg = err?.message || 'Không thể chọn vai trò';
      setError(msg);
      toast.error(msg);
    } finally {
      setSelectingRole(null);
    }
  }

  async function handleGoogleCredential(credential: string) {
    setError(null);
    setGoogleLoading(true);
    try {
      const res = await api.googleAuth(credential, {
        intent: 'login',
        ...(preferredRole ? { preferredRole } : {}),
        selectRolePrompt: true,
      });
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
      if (res.requiresRoleSelection && res.roleSelectionToken && res.accountSummary) {
        setRoleChallenge({
          requiresRoleSelection: true,
          roleSelectionToken: res.roleSelectionToken,
          accountSummary: res.accountSummary,
          roles: res.roles || [],
          roleProfiles: res.roleProfiles || [],
          availableRolesToAdd: res.availableRolesToAdd || [],
          requestedRole: res.requestedRole,
          requestedRoleStatus: res.requestedRoleStatus,
          conflictReason: res.conflictReason,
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
    doLogin(email, password, { role: preferredRole, prompt: true });
  }

  const busy = loading || googleLoading || !!demoLoading || !!selectingRole;

  return (
    <div className="min-h-screen bg-[#F7F8FA] flex items-center justify-center p-4">
      <div className="w-full max-w-5xl grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch">
        {/* Left: Login Form OR 3-Role Selection Step */}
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
                <p className="text-[11px] text-gray-500">1 Tài khoản gốc · Nhiều hồ sơ vai trò</p>
              </div>
            </Link>

            {roleChallenge ? (
              <div className="space-y-4">
                <button
                  type="button"
                  onClick={() => {
                    setRoleChallenge(null);
                    setError(null);
                  }}
                  className="inline-flex items-center gap-1.5 text-xs font-semibold text-gray-500 hover:text-gray-800"
                >
                  <ArrowLeft className="h-3.5 w-3.5" /> Đăng nhập tài khoản khác
                </button>

                <div>
                  <h1 className="text-2xl font-extrabold text-gray-900">Chọn vai trò làm việc</h1>
                  <p className="text-xs text-gray-500 mt-1">
                    Tài khoản <strong className="text-gray-800">{roleChallenge.accountSummary.email}</strong> — chọn vai
                    trò đã kích hoạt để vào ngay, hoặc kích hoạt thêm vai trò thứ 2 tương thích.
                  </p>
                </div>

                {roleChallenge.requestedRole && roleChallenge.requestedRoleStatus === 'conflict' && (
                  <div className="rounded-xl bg-amber-50 border border-amber-200 px-3.5 py-2.5 text-xs text-amber-900 flex items-start gap-2">
                    <ShieldAlert className="h-4 w-4 shrink-0 mt-0.5 text-amber-600" />
                    <span>
                      {roleChallenge.conflictReason ||
                        'Vai trò bạn chọn xung đột với vai trò hiện có trên tài khoản này.'}
                    </span>
                  </div>
                )}

                {error && (
                  <div className="rounded-xl bg-red-50 border border-red-200 px-3.5 py-2.5 text-xs text-red-700 font-medium">
                    {error}
                  </div>
                )}

                {/* Hiển thị đầy đủ 3 vai trò (Khách hàng, Chủ quán, Shipper) */}
                <div className="space-y-2.5">
                  {LOGIN_ROLE_CARDS.map((card) => {
                    const ownedProfile = roleChallenge.roleProfiles.find((p) => p.role === card.value);
                    const isOwnedActive = ownedProfile?.status === 'active';
                    const isOwnedSuspended = Boolean(ownedProfile) && !isOwnedActive;
                    const ownedRoles = roleChallenge.roleProfiles.map((p) => p.role);
                    const conflict = !ownedProfile ? getConflictNotice(ownedRoles, card.value) : null;
                    const canActivate =
                      !ownedProfile && !conflict && roleChallenge.availableRolesToAdd.includes(card.value);
                    const isRequested = roleChallenge.requestedRole === card.value;

                    return (
                      <div
                        key={card.value}
                        className={cn(
                          'rounded-2xl border p-3.5 flex items-center justify-between gap-3 transition',
                          isOwnedActive
                            ? isRequested
                              ? 'border-[#EE4D2D] bg-[#FFF1EE]/60'
                              : 'border-gray-200 bg-white hover:border-[#EE4D2D]/60'
                            : canActivate
                              ? isRequested
                                ? 'border-emerald-400 bg-emerald-50/50'
                                : 'border-dashed border-gray-300 bg-gray-50/60'
                              : 'border-gray-200 bg-gray-50 opacity-65',
                        )}
                      >
                        <div className="flex items-start gap-3 min-w-0">
                          <div
                            className={cn(
                              'h-9 w-9 rounded-xl flex items-center justify-center shrink-0',
                              isOwnedActive
                                ? 'bg-[#FFF1EE] text-[#EE4D2D]'
                                : canActivate
                                  ? 'bg-emerald-100 text-emerald-700'
                                  : 'bg-gray-200 text-gray-500',
                            )}
                          >
                            {card.icon}
                          </div>
                          <div className="min-w-0">
                            <div className="flex items-center gap-2 flex-wrap">
                              <span className="text-sm font-bold text-gray-900">{card.label}</span>
                              {isOwnedActive && (
                                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-emerald-50 text-emerald-700 border border-emerald-200 text-[10px] font-bold">
                                  <CheckCircle2 className="h-3 w-3" /> Đã kích hoạt
                                </span>
                              )}
                              {isOwnedSuspended && (
                                <span className="px-2 py-0.5 rounded-full bg-red-50 text-red-700 border border-red-200 text-[10px] font-bold">
                                  Đang tạm khoá
                                </span>
                              )}
                              {canActivate && (
                                <span className="px-2 py-0.5 rounded-full bg-blue-50 text-blue-700 border border-blue-200 text-[10px] font-bold">
                                  Có thể thêm (tối đa 2)
                                </span>
                              )}
                              {conflict && (
                                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-gray-100 text-gray-600 text-[10px] font-bold">
                                  <Lock className="h-2.5 w-2.5" /> Không khả dụng
                                </span>
                              )}
                            </div>
                            <p className="text-[11px] text-gray-500 mt-0.5">
                              {conflict
                                ? conflict
                                : isOwnedActive
                                  ? `Hồ sơ: ${ownedProfile.displayName} · ${card.desc}`
                                  : card.desc}
                            </p>
                          </div>
                        </div>

                        <div className="shrink-0">
                          {isOwnedActive ? (
                            <Button
                              size="sm"
                              loading={selectingRole === card.value}
                              disabled={busy}
                              onClick={() => handleSelectChallengeRole(card.value, false)}
                            >
                              Vào ngay
                            </Button>
                          ) : canActivate ? (
                            <Button
                              size="sm"
                              variant="outline"
                              loading={selectingRole === card.value}
                              disabled={busy}
                              onClick={() => handleSelectChallengeRole(card.value, true)}
                            >
                              <PlusCircle className="h-3.5 w-3.5" />
                              Kích hoạt
                            </Button>
                          ) : (
                            <span className="text-[11px] font-semibold text-gray-400 px-2">Bị khoá</span>
                          )}
                        </div>
                      </div>
                    );
                  })}

                  {/* Nếu tài khoản có thêm vai trò Quản trị viên */}
                  {roleChallenge.roleProfiles.some((p) => p.role === 'admin' && p.status === 'active') && (
                    <div className="rounded-2xl border border-purple-200 bg-purple-50/50 p-3.5 flex items-center justify-between gap-3">
                      <div className="flex items-center gap-3">
                        <div className="h-9 w-9 rounded-xl bg-purple-100 text-purple-700 flex items-center justify-center">
                          <ShieldCheck className="h-4 w-4" />
                        </div>
                        <div>
                          <p className="text-sm font-bold text-gray-900">Quản trị viên</p>
                          <p className="text-[11px] text-gray-500">Admin Portal & giám sát hệ thống</p>
                        </div>
                      </div>
                      <Button
                        size="sm"
                        loading={selectingRole === 'admin'}
                        disabled={busy}
                        onClick={() => handleSelectChallengeRole('admin', false)}
                      >
                        Vào Admin
                      </Button>
                    </div>
                  )}
                </div>
              </div>
            ) : (
              <>
                <h1 className="text-2xl font-extrabold text-gray-900">Đăng nhập hệ thống</h1>
                <p className="text-xs text-gray-500 mt-1">
                  Dùng 1 email duy nhất cho tối đa 2 vai trò tương thích. Chọn không gian muốn vào hoặc để tự động.
                </p>

                {/* UX chọn nhanh 3 vai trò khi đăng nhập */}
                <div className="mt-4">
                  <div className="flex items-center justify-between mb-2">
                    <span className="text-[11px] font-bold uppercase tracking-wide text-gray-500">
                      Vai trò muốn vào (tuỳ chọn)
                    </span>
                    {preferredRole && (
                      <button
                        type="button"
                        onClick={() => setPreferredRole(null)}
                        className="text-[11px] font-semibold text-[#EE4D2D] hover:underline"
                      >
                        Để tự động
                      </button>
                    )}
                  </div>
                  <div className="grid grid-cols-3 gap-2">
                    {LOGIN_ROLE_CARDS.map((card) => {
                      const active = preferredRole === card.value;
                      return (
                        <button
                          key={card.value}
                          type="button"
                          onClick={() => setPreferredRole(active ? null : card.value)}
                          className={cn(
                            'p-2.5 rounded-xl border text-left transition',
                            active
                              ? 'border-[#EE4D2D] bg-[#FFF1EE] text-[#EE4D2D]'
                              : 'border-gray-200 bg-white hover:border-gray-300 text-gray-800',
                          )}
                        >
                          <div className="flex items-center gap-1.5 font-bold text-xs">
                            {card.icon}
                            <span className="truncate">{card.label}</span>
                          </div>
                          <p className="text-[10px] text-gray-500 mt-0.5 line-clamp-1">{card.desc}</p>
                        </button>
                      );
                    })}
                  </div>
                </div>

                <form onSubmit={onSubmit} className="mt-5 space-y-4">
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
                    placeholder="owner-customer@food.local"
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
                    {preferredRole ? `Đăng nhập với vai trò ${ROLE_META[preferredRole].label}` : 'Đăng nhập'}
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
              </>
            )}
          </div>

          <div className="mt-6 pt-5 border-t border-gray-100 flex items-center justify-between text-xs text-gray-500">
            <span>Chưa có tài khoản hoặc muốn thêm vai trò?</span>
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
            <h2 className="text-xl font-extrabold">Trải nghiệm đủ 4 vai trò & Tài khoản 2 vai trò</h2>
            <p className="text-xs text-gray-400 mt-1.5 leading-relaxed">
              Thử tài khoản <span className="text-white font-semibold">2 Roles</span> để xem bảng chọn 3 vai trò khi
              đăng nhập và chuyển vai trò tức thì mà không cần đăng xuất.
            </p>

            <div className="mt-5 space-y-2">
              {DEMO_ACCOUNTS.map((acc) => {
                const isMulti = acc.badge === '2 Roles';
                return (
                  <button
                    key={acc.email}
                    type="button"
                    disabled={busy}
                    onClick={() =>
                      doLogin(acc.email, acc.password, {
                        isDemo: true,
                        role: isMulti ? null : acc.role,
                        prompt: isMulti,
                      })
                    }
                    className={cn(
                      'w-full text-left p-3 rounded-xl border transition flex items-center justify-between gap-3 group',
                      isMulti
                        ? 'bg-[#EE4D2D]/10 hover:bg-[#EE4D2D]/20 border-[#EE4D2D]/40'
                        : 'bg-white/5 hover:bg-white/10 border-white/10 hover:border-[#EE4D2D]/60',
                    )}
                  >
                    <div className="min-w-0">
                      <div className="flex items-center gap-2">
                        <span className="text-sm font-bold text-white">{acc.label}</span>
                        <span
                          className={cn(
                            'text-[10px] font-mono px-2 py-0.5 rounded-full',
                            isMulti ? 'bg-[#EE4D2D] text-white font-bold' : 'bg-white/10 text-gray-300',
                          )}
                        >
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
                        {demoLoading === acc.email ? '...' : isMulti ? 'Chọn vai' : 'Vào'}
                      </span>
                    </div>
                  </button>
                );
              })}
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
