import { useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useQueryClient } from '@tanstack/react-query';
import { ArrowLeftRight, Check, Loader2 } from 'lucide-react';
import { toast } from 'sonner';
import { DEMO_ACCOUNTS } from '@/constants/demo-accounts';
import { ROLE_META } from '@/constants/status-meta';
import { api } from '@/lib/api-client';
import { cn } from '@/lib/format';
import { useAuthStore } from '@/stores/auth.store';
import type { UserRole } from '@/types/api';

export function DemoRoleSwitcher() {
  const [open, setOpen] = useState(false);
  const [switchingEmail, setSwitchingEmail] = useState<string | null>(null);
  const ref = useRef<HTMLDivElement>(null);
  const user = useAuthStore((s) => s.user);
  const setSession = useAuthStore((s) => s.setSession);
  const navigate = useNavigate();
  const qc = useQueryClient();

  useEffect(() => {
    const onDocClick = (e: MouseEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener('mousedown', onDocClick);
    return () => document.removeEventListener('mousedown', onDocClick);
  }, []);

  async function handleSwitch(email: string, password: string, preferredRole?: UserRole) {
    setSwitchingEmail(email);
    try {
      const res = await api.login(email, password, { preferredRole });
      if (res.requiresRoleSelection) {
        toast.info('Vui lòng chọn vai trò trên trang đăng nhập');
        navigate('/login');
        return;
      }
      setSession(res.accessToken, res.user);
      qc.clear();
      setOpen(false);
      toast.success(`Đã chuyển sang ${res.user.fullName} (${ROLE_META[res.user.role].label})`);
      navigate(ROLE_META[res.user.role].homePath);
    } catch (err: any) {
      toast.error(err?.message || 'Không thể chuyển tài khoản demo');
    } finally {
      setSwitchingEmail(null);
    }
  }

  return (
    <div ref={ref} className="relative">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        title="Chuyển nhanh vai trò Demo"
        className="inline-flex items-center gap-1.5 h-9 px-3 rounded-xl border border-dashed border-gray-300 bg-gray-50/80 hover:bg-orange-50 hover:border-[#EE4D2D]/50 text-xs font-semibold text-gray-700 transition"
      >
        <ArrowLeftRight className="h-3.5 w-3.5 text-[#EE4D2D]" />
        <span className="hidden sm:inline">Demo</span>
      </button>

      {open && (
        <div className="absolute right-0 mt-2 w-72 bg-white rounded-2xl shadow-xl border border-gray-200 p-2 z-50">
          <div className="px-2.5 py-1.5 border-b border-gray-100 mb-1">
            <p className="text-xs font-bold text-gray-900">Chuyển nhanh tài khoản Demo</p>
            <p className="text-[11px] text-gray-500">Test luồng Saga 4 vai trò (mật khẩu 123456)</p>
          </div>
          <div className="space-y-1">
            {DEMO_ACCOUNTS.map((acc) => {
              const isCurrent = user?.email === acc.email;
              const isLoading = switchingEmail === acc.email;
              return (
                <button
                  key={acc.email}
                  type="button"
                  disabled={!!switchingEmail}
                  onClick={() => handleSwitch(acc.email, acc.password, acc.role)}
                  className={cn(
                    'w-full text-left px-2.5 py-2 rounded-xl transition flex items-start justify-between gap-2',
                    isCurrent ? 'bg-[#FFF1EE] text-[#EE4D2D]' : 'hover:bg-gray-50 text-gray-800',
                  )}
                >
                  <div className="min-w-0">
                    <div className="flex items-center gap-1.5">
                      <span className="text-xs font-bold">{acc.label}</span>
                      <span className="text-[10px] font-mono text-gray-400">{acc.email}</span>
                    </div>
                    <p className="text-[11px] text-gray-500 truncate mt-0.5">{acc.description}</p>
                  </div>
                  <div className="shrink-0 mt-0.5">
                    {isLoading ? (
                      <Loader2 className="h-4 w-4 animate-spin text-[#EE4D2D]" />
                    ) : isCurrent ? (
                      <Check className="h-4 w-4 text-[#EE4D2D]" />
                    ) : null}
                  </div>
                </button>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
}
