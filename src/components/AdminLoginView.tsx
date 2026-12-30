import { useState } from 'react';
import { ArrowLeft, Check, Copy, ExternalLink, ShieldCheck } from 'lucide-react';
import type { AuthErrorDetail } from '../firebase';
import { ThemeToggle } from './ThemeToggle';

interface AdminLoginViewProps {
  authLoading: boolean;
  error: AuthErrorDetail | null;
  theme: 'light' | 'dark';
  onToggleTheme: () => void;
  onAdminSignIn: () => void;
  onAdminSignInRedirect: () => void;
  onBackToStudent: () => void;
}

export function AdminLoginView({
  authLoading,
  error,
  theme,
  onToggleTheme,
  onAdminSignIn,
  onAdminSignInRedirect,
  onBackToStudent,
}: AdminLoginViewProps) {
  const [copiedDomain, setCopiedDomain] = useState(false);

  const handleCopyDomain = async (domain: string) => {
    try {
      await navigator.clipboard.writeText(domain);
      setCopiedDomain(true);
      setTimeout(() => setCopiedDomain(false), 1800);
    } catch {
      // ignore clipboard errors
    }
  };

  return (
    <div className="min-h-dvh flex flex-col justify-center items-center px-4 py-10 relative">
      <div className="fixed top-4 right-4 z-20">
        <ThemeToggle theme={theme} onToggle={onToggleTheme} />
      </div>

      <div className="w-full max-w-[440px] jf-card-elevated p-7 sm:p-8 animate-panel-enter">
        <div className="text-center">
          <div className="w-12 h-12 rounded-[12px] bg-[var(--accent-soft)] text-[var(--accent)] mx-auto flex items-center justify-center">
            <ShieldCheck className="w-6 h-6" />
          </div>
          <p className="mt-4 text-xs font-semibold text-[var(--text-muted)]">AzotaVipPro</p>
          <h1 className="mt-1 text-xl font-extrabold text-[var(--text-primary)]">
            Cổng Quản trị (Admin)
          </h1>
          <p className="mt-2 text-sm text-[var(--text-secondary)] leading-relaxed">
            Đăng nhập bằng tài khoản Google đã được cấp quyền để tạo đề, xem bảng điểm và đọc thư góp ý của học sinh.
          </p>
        </div>

        {error ? (
          <div className="mt-5 p-3.5 text-xs text-[var(--danger)] bg-[var(--danger-soft)] border border-[var(--danger)]/30 rounded-[10px] space-y-2">
            <p className="font-semibold leading-relaxed">{error.message}</p>
            {error.unauthorizedDomain ? (
              <div className="flex items-center justify-between gap-2 px-2.5 py-2 rounded-[8px] bg-[var(--bg-surface)] border border-[var(--border-hairline)] text-[var(--text-primary)]">
                <span className="font-mono text-[11px] truncate">{error.unauthorizedDomain}</span>
                <button
                  type="button"
                  onClick={() => void handleCopyDomain(error.unauthorizedDomain!)}
                  className="inline-flex items-center gap-1 px-2 py-1 rounded-[6px] text-[11px] font-semibold bg-[var(--bg-subtle)] hover:bg-[var(--bg-hover)] shrink-0 whitespace-nowrap"
                >
                  {copiedDomain ? <Check className="w-3 h-3 text-[var(--success)]" /> : <Copy className="w-3 h-3" />}
                  {copiedDomain ? 'Đã chép' : 'Sao chép'}
                </button>
              </div>
            ) : null}
            <p className="text-[11px] text-[var(--text-muted)] font-mono">Mã lỗi: {error.code}</p>
          </div>
        ) : null}

        <button
          type="button"
          disabled={authLoading}
          onClick={onAdminSignIn}
          className="mt-6 w-full h-11 inline-flex items-center justify-center gap-2 text-sm font-semibold text-[var(--accent-fg)] bg-[var(--accent)] rounded-[12px] hover:bg-[var(--accent-hover)] disabled:opacity-60 active:scale-[0.985] transition-[background-color,transform]"
        >
          <ShieldCheck className="w-4 h-4" />
          {authLoading ? 'Đang xác thực...' : 'Đăng nhập với Google'}
        </button>

        {error?.canTryRedirect ? (
          <button
            type="button"
            disabled={authLoading}
            onClick={onAdminSignInRedirect}
            className="mt-2.5 w-full h-10 inline-flex items-center justify-center gap-1.5 text-xs font-semibold text-[var(--text-primary)] bg-[var(--bg-subtle)] border border-[var(--border-hairline)] rounded-[10px] hover:bg-[var(--bg-hover)] disabled:opacity-60 transition-colors"
          >
            <ExternalLink className="w-3.5 h-3.5" />
            Thử đăng nhập bằng chuyển hướng trang
          </button>
        ) : null}

        <button
          type="button"
          onClick={onBackToStudent}
          className="mt-4 w-full py-2 inline-flex items-center justify-center gap-1.5 text-xs font-semibold text-[var(--text-muted)] hover:text-[var(--text-primary)] transition-colors"
        >
          <ArrowLeft className="w-3.5 h-3.5" />
          Về trang làm bài của học sinh
        </button>
      </div>
    </div>
  );
}
