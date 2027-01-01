import { useState } from 'react';
import { Ban, Check, Copy, Shield } from 'lucide-react';
import { ThemeToggle } from './ThemeToggle';

interface BlockedAccessViewProps {
  deviceId: string;
  reason: string;
  banType: 'device' | 'user';
  studentLabel?: string;
  theme: 'light' | 'dark';
  onToggleTheme: () => void;
  onGoToAdminLogin: () => void;
}

export function BlockedAccessView({
  deviceId,
  reason,
  banType,
  studentLabel,
  theme,
  onToggleTheme,
  onGoToAdminLogin,
}: BlockedAccessViewProps) {
  const [copied, setCopied] = useState(false);

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(deviceId);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      // ignore clipboard errors
    }
  };

  return (
    <div className="min-h-dvh flex flex-col justify-center items-center px-4 py-10 relative">
      <div className="fixed top-3 right-3 sm:top-4 sm:right-4 z-20">
        <ThemeToggle theme={theme} onToggle={onToggleTheme} />
      </div>

      <div className="w-full max-w-md jf-card-elevated p-6 sm:p-8 text-center animate-panel-enter border-[var(--danger)]/40">
        <div className="w-14 h-14 rounded-2xl bg-[var(--danger-soft)] text-[var(--danger)] flex items-center justify-center mx-auto">
          <Ban className="w-7 h-7" />
        </div>

        <h1 className="mt-4 text-xl font-extrabold tracking-tight text-[var(--text-primary)]">
          {banType === 'device'
            ? 'Thiết bị đã bị khóa truy cập'
            : 'Tài khoản đã bị tạm khóa'}
        </h1>

        <p className="mt-2 text-sm text-[var(--text-secondary)] leading-relaxed">
          {banType === 'device'
            ? 'Quản trị viên đã khóa quyền truy cập TestLQD trên thiết bị này.'
            : `Tên người dùng${studentLabel ? ` "${studentLabel}"` : ''} hiện đang nằm trong danh sách bị chặn truy cập TestLQD.`}
        </p>

        {reason ? (
          <div className="mt-4 p-3.5 rounded-[12px] bg-[var(--danger-soft)]/70 border border-[var(--danger)]/30 text-left">
            <p className="text-[11px] font-bold text-[var(--danger)] uppercase tracking-wide">
              Lý do khóa
            </p>
            <p className="mt-1 text-sm text-[var(--text-primary)] whitespace-pre-line">{reason}</p>
          </div>
        ) : null}

        <div className="mt-4 p-3 rounded-[10px] bg-[var(--bg-subtle)] border border-[var(--border-hairline)] flex items-center justify-between gap-2 text-xs">
          <span className="font-mono text-[var(--text-secondary)] truncate" title={deviceId}>
            ID máy: {deviceId}
          </span>
          <button
            type="button"
            onClick={() => void handleCopy()}
            className="inline-flex items-center gap-1 px-2 py-1 rounded-[7px] text-[var(--text-primary)] bg-[var(--bg-surface)] border border-[var(--border-hairline)] hover:bg-[var(--bg-hover)] shrink-0"
          >
            {copied ? <Check className="w-3.5 h-3.5 text-[var(--success)]" /> : <Copy className="w-3.5 h-3.5" />}
            {copied ? 'Đã chép' : 'Sao chép'}
          </button>
        </div>

        <p className="mt-4 text-xs text-[var(--text-muted)]">
          Nếu bạn cho rằng đây là nhầm lẫn, hãy gửi mã thiết bị phía trên cho Quản trị viên để được hỗ trợ mở khóa.
        </p>

        <button
          type="button"
          onClick={onGoToAdminLogin}
          className="mt-5 inline-flex items-center justify-center gap-1.5 text-xs font-semibold text-[var(--text-muted)] hover:text-[var(--accent)] transition-colors"
        >
          <Shield className="w-3.5 h-3.5" />
          Đăng nhập Quản trị viên
        </button>
      </div>
    </div>
  );
}
