import { ArrowLeft, ShieldCheck } from 'lucide-react';
import { ThemeToggle } from './ThemeToggle';

interface AdminLoginViewProps {
  authLoading: boolean;
  error: string | null;
  theme: 'light' | 'dark';
  onToggleTheme: () => void;
  onAdminSignIn: () => void;
  onBackToStudent: () => void;
}

export function AdminLoginView({
  authLoading,
  error,
  theme,
  onToggleTheme,
  onAdminSignIn,
  onBackToStudent,
}: AdminLoginViewProps) {
  return (
    <div className="min-h-dvh flex flex-col justify-center items-center px-4 py-10 relative">
      <div className="fixed top-4 right-4 z-20">
        <ThemeToggle theme={theme} onToggle={onToggleTheme} />
      </div>

      <div className="w-full max-w-[420px] jf-card-elevated p-7 sm:p-8 animate-panel-enter">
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
          <p className="mt-5 p-3 text-xs font-medium text-[var(--danger)] bg-[var(--danger-soft)] border border-[var(--danger)]/30 rounded-[10px] text-center">
            {error}
          </p>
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
