import { useRef } from 'react';
import { cn } from '@/lib/format';

interface OtpInputProps {
  value: string;
  onChange: (value: string) => void;
  length?: number;
  disabled?: boolean;
  error?: boolean;
}

export function OtpInput({ value, onChange, length = 6, disabled = false, error = false }: OtpInputProps) {
  const inputsRef = useRef<(HTMLInputElement | null)[]>([]);
  const digits = Array.from({ length }, (_, idx) => value[idx] || '');

  function updateAt(index: number, raw: string) {
    const clean = raw.replace(/\D/g, '');
    if (!clean) {
      const next = digits.slice();
      next[index] = '';
      onChange(next.join(''));
      return;
    }

    if (clean.length > 1) {
      const pasted = clean.slice(0, length);
      onChange(pasted);
      const focusIndex = Math.min(pasted.length, length - 1);
      inputsRef.current[focusIndex]?.focus();
      return;
    }

    const next = digits.slice();
    next[index] = clean;
    onChange(next.join(''));
    if (index < length - 1) {
      inputsRef.current[index + 1]?.focus();
    }
  }

  function onKeyDown(index: number, e: React.KeyboardEvent<HTMLInputElement>) {
    if (e.key === 'Backspace' && !digits[index] && index > 0) {
      e.preventDefault();
      const next = digits.slice();
      next[index - 1] = '';
      onChange(next.join(''));
      inputsRef.current[index - 1]?.focus();
    } else if (e.key === 'ArrowLeft' && index > 0) {
      e.preventDefault();
      inputsRef.current[index - 1]?.focus();
    } else if (e.key === 'ArrowRight' && index < length - 1) {
      e.preventDefault();
      inputsRef.current[index + 1]?.focus();
    }
  }

  function onPaste(e: React.ClipboardEvent<HTMLInputElement>) {
    e.preventDefault();
    const pasted = e.clipboardData.getData('text').replace(/\D/g, '').slice(0, length);
    if (!pasted) return;
    onChange(pasted);
    const focusIndex = Math.min(pasted.length, length - 1);
    inputsRef.current[focusIndex]?.focus();
  }

  return (
    <div className="flex items-center justify-center gap-2 sm:gap-2.5">
      {digits.map((digit, idx) => (
        <input
          key={idx}
          ref={(el) => {
            inputsRef.current[idx] = el;
          }}
          type="text"
          inputMode="numeric"
          autoComplete={idx === 0 ? 'one-time-code' : 'off'}
          maxLength={length}
          disabled={disabled}
          value={digit}
          onChange={(e) => updateAt(idx, e.target.value)}
          onKeyDown={(e) => onKeyDown(idx, e)}
          onPaste={onPaste}
          aria-label={`Chữ số OTP thứ ${idx + 1}`}
          className={cn(
            'w-11 h-12 sm:w-12 sm:h-13 text-center text-lg font-extrabold font-mono rounded-xl border bg-white transition focus:outline-none focus:ring-2 focus:ring-[#EE4D2D]/25 focus:border-[#EE4D2D] disabled:opacity-50',
            error ? 'border-red-400 text-red-700' : digit ? 'border-[#EE4D2D] text-gray-900 bg-[#FFF8F6]' : 'border-gray-200 text-gray-900',
          )}
        />
      ))}
    </div>
  );
}
