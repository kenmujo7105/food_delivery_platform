import { useEffect, useRef, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Info } from 'lucide-react';
import { api } from '@/lib/api-client';

declare global {
  interface Window {
    google?: {
      accounts: {
        id: {
          initialize: (config: {
            client_id: string;
            callback: (response: { credential: string }) => void;
            auto_select?: boolean;
            cancel_on_tap_outside?: boolean;
          }) => void;
          renderButton: (
            parent: HTMLElement,
            options: {
              theme?: 'outline' | 'filled_blue' | 'filled_black';
              size?: 'large' | 'medium' | 'small';
              text?: 'signin_with' | 'signup_with' | 'continue_with' | 'signin';
              shape?: 'rectangular' | 'pill' | 'circle' | 'square';
              width?: number;
              locale?: string;
            },
          ) => void;
        };
      };
    };
  }
}

let gsiScriptPromise: Promise<void> | null = null;
let initializedClientId: string | null = null;
let activeCredentialCallback: ((credential: string) => void) | null = null;

function loadGoogleScript(): Promise<void> {
  if (typeof window === 'undefined') return Promise.resolve();
  if (window.google?.accounts?.id) return Promise.resolve();
  if (!gsiScriptPromise) {
    gsiScriptPromise = new Promise<void>((resolve, reject) => {
      const existing = document.querySelector<HTMLScriptElement>('script[src="https://accounts.google.com/gsi/client"]');
      if (existing) {
        existing.addEventListener('load', () => resolve(), { once: true });
        existing.addEventListener('error', () => reject(new Error('Không thể tải Google Identity Services')), { once: true });
        return;
      }
      const script = document.createElement('script');
      script.src = 'https://accounts.google.com/gsi/client';
      script.async = true;
      script.defer = true;
      script.onload = () => resolve();
      script.onerror = () => reject(new Error('Không thể tải Google Identity Services'));
      document.head.appendChild(script);
    });
  }
  return gsiScriptPromise;
}

function GoogleLogo() {
  return (
    <svg className="h-4 w-4 shrink-0" viewBox="0 0 24 24" aria-hidden="true">
      <path
        fill="#4285F4"
        d="M23.49 12.27c0-.79-.07-1.54-.2-2.27H12v4.3h6.44a5.5 5.5 0 0 1-2.39 3.61v3h3.87c2.26-2.08 3.57-5.15 3.57-8.64Z"
      />
      <path
        fill="#34A853"
        d="M12 24c3.24 0 5.95-1.07 7.93-2.91l-3.87-3c-1.07.72-2.45 1.15-4.06 1.15-3.12 0-5.77-2.11-6.72-4.95H1.28v3.1A12 12 0 0 0 12 24Z"
      />
      <path
        fill="#FBBC05"
        d="M5.28 14.29A7.2 7.2 0 0 1 4.9 12c0-.79.14-1.56.38-2.29V6.61H1.28A12 12 0 0 0 0 12c0 1.94.46 3.77 1.28 5.39l4-3.1Z"
      />
      <path
        fill="#EA4335"
        d="M12 4.76c1.76 0 3.34.61 4.58 1.8l3.44-3.44C17.95 1.19 15.24 0 12 0A12 12 0 0 0 1.28 6.61l4 3.1c.95-2.84 3.6-4.95 6.72-4.95Z"
      />
    </svg>
  );
}

interface GoogleAuthButtonProps {
  mode: 'login' | 'register';
  disabled?: boolean;
  onCredential: (credential: string) => void;
}

export function GoogleAuthButton({ mode, disabled, onCredential }: GoogleAuthButtonProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const callbackRef = useRef(onCredential);
  callbackRef.current = onCredential;

  const [scriptError, setScriptError] = useState<string | null>(null);
  const [showSetupHint, setShowSetupHint] = useState(false);

  const { data: authConfig } = useQuery({
    queryKey: ['auth-config'],
    queryFn: api.authConfig,
    staleTime: 5 * 60 * 1000,
    retry: 1,
  });

  const googleClientId = authConfig?.googleClientId || import.meta.env.VITE_GOOGLE_CLIENT_ID || '';

  useEffect(() => {
    if (!googleClientId || !containerRef.current) return;
    let cancelled = false;
    setScriptError(null);

    loadGoogleScript()
      .then(() => {
        if (cancelled || !containerRef.current || !window.google?.accounts?.id) return;
        activeCredentialCallback = (credential: string) => callbackRef.current(credential);
        if (initializedClientId !== googleClientId) {
          window.google.accounts.id.initialize({
            client_id: googleClientId,
            callback: (res) => {
              if (res?.credential && activeCredentialCallback) {
                activeCredentialCallback(res.credential);
              }
            },
            auto_select: false,
            cancel_on_tap_outside: true,
          });
          initializedClientId = googleClientId;
        }
        containerRef.current.innerHTML = '';
        const width = Math.min(Math.max(containerRef.current.offsetWidth || 360, 260), 420);
        window.google.accounts.id.renderButton(containerRef.current, {
          theme: 'outline',
          size: 'large',
          text: mode === 'register' ? 'signup_with' : 'continue_with',
          shape: 'rectangular',
          width,
          locale: 'vi',
        });
      })
      .catch(() => {
        if (!cancelled) {
          setScriptError('Không thể tải SDK đăng nhập Google. Vui lòng kiểm tra kết nối mạng.');
        }
      });

    return () => {
      cancelled = true;
    };
  }, [googleClientId, mode]);

  const label = mode === 'register' ? 'Đăng ký bằng tài khoản Google' : 'Tiếp tục với Google';

  if (googleClientId) {
    return (
      <div className="space-y-2">
        <div
          ref={containerRef}
          className={`w-full flex justify-center min-h-[44px] ${disabled ? 'pointer-events-none opacity-60' : ''}`}
        />
        {scriptError && <p className="text-[11px] text-center text-red-600">{scriptError}</p>}
      </div>
    );
  }

  return (
    <div className="space-y-2">
      <button
        type="button"
        disabled={disabled}
        onClick={() => setShowSetupHint((s) => !s)}
        className="w-full h-11 px-4 rounded-xl border border-gray-200 bg-white hover:bg-gray-50 hover:border-gray-300 text-sm font-semibold text-gray-800 inline-flex items-center justify-center gap-2.5 transition disabled:opacity-50"
      >
        <GoogleLogo />
        <span>{label}</span>
      </button>
      {showSetupHint && (
        <div className="rounded-xl bg-amber-50 border border-amber-200 p-3 text-xs text-amber-900 flex items-start gap-2">
          <Info className="h-4 w-4 shrink-0 text-amber-600 mt-0.5" />
          <div className="space-y-1">
            <p className="font-semibold">Chưa cấu hình Google OAuth Client ID</p>
            <p className="text-[11px] leading-relaxed text-amber-800">
              Thêm <code className="font-mono bg-amber-100 px-1 py-0.5 rounded">GOOGLE_CLIENT_ID=...</code> vào file{' '}
              <code className="font-mono bg-amber-100 px-1 py-0.5 rounded">.env</code> (thêm{' '}
              <code className="font-mono bg-amber-100 px-1 py-0.5 rounded">http://localhost:3000</code> vào Authorized
              JavaScript origins trên Google Cloud Console), sau đó chạy{' '}
              <code className="font-mono bg-amber-100 px-1 py-0.5 rounded">docker compose up -d auth-service</code>.
            </p>
          </div>
        </div>
      )}
    </div>
  );
}
