import { Lock, Mail } from 'lucide-react';
import type { AppView, UserRole } from '../types/exam';
import { ThemeToggle } from './ThemeToggle';

interface TopBarProps {
  currentView: AppView;
  isAdmin: boolean;
  userRole?: UserRole;
  unreadFeedbackCount: number;
  unreadNotifCount?: number;
  nameLocked?: boolean;
  theme: 'light' | 'dark';
  onToggleTheme: () => void;
  onNavigate: (view: AppView) => void;
  onOpenInbox?: () => void;
  onAdminSignOut: () => void;
  onChangeStudentName: () => void;
}

const ADMIN_NAV: Array<{ view: AppView; label: string }> = [
  { view: 'library', label: 'Đề thi' },
  { view: 'create', label: 'Tạo đề' },
  { view: 'admin_results', label: 'Bảng điểm' },
  { view: 'admin_stats', label: 'Thống kê' },
  { view: 'admin_feedback', label: 'Thư góp ý' },
  { view: 'admin_notifications', label: 'Thông báo' },
  { view: 'admin_devices', label: 'Ban / User' },
  { view: 'admin_roles', label: 'Phân quyền' },
];

const CTV_NAV: Array<{ view: AppView; label: string }> = [
  { view: 'library', label: 'Đề thi' },
];

const STUDENT_NAV: Array<{ view: AppView; label: string }> = [
  { view: 'library', label: 'Đề thi' },
  { view: 'history', label: 'Lịch sử' },
];

export function TopBar({
  currentView,
  isAdmin,
  userRole,
  unreadFeedbackCount,
  unreadNotifCount = 0,
  nameLocked = false,
  theme,
  onToggleTheme,
  onNavigate,
  onOpenInbox,
  onAdminSignOut,
  onChangeStudentName,
}: TopBarProps) {
  const isCtv = userRole === 'ctv';
  const navItems = isAdmin ? ADMIN_NAV : isCtv ? CTV_NAV : STUDENT_NAV;

  return (
    <header className="sticky top-0 z-30 bg-[var(--bg-surface)]/95 backdrop-blur-md border-b border-[var(--border-hairline)]">
      <div className="max-w-[1280px] h-[50px] sm:h-[58px] mx-auto px-3 sm:px-6 flex items-center justify-between gap-2 sm:gap-6">
        {/* Zone 1: Clean single-line brand wordmark */}
        <button
          type="button"
          onClick={() => onNavigate('library')}
          className="text-[16px] sm:text-[19px] font-extrabold tracking-[-0.025em] text-[var(--text-primary)] whitespace-nowrap shrink-0 hover:opacity-80 transition-opacity"
        >
          Test<span className="text-[var(--accent)]">LQD</span>
        </button>

        {/* Zone 2: Role-specific single-line navigation links */}
        <nav aria-label="Điều hướng chính" className="hidden md:flex items-center gap-4 lg:gap-6">
          {navItems.map((item) => {
            const active =
              currentView === item.view || (item.view === 'history' && currentView === 'result');
            const labelText =
              item.view === 'admin_feedback' && unreadFeedbackCount > 0
                ? `${item.label} (${unreadFeedbackCount})`
                : item.label;
            return (
              <button
                key={item.view}
                type="button"
                onClick={() => onNavigate(item.view)}
                className={`relative py-1 text-sm font-semibold transition-colors whitespace-nowrap shrink-0 ${
                  active
                    ? 'text-[var(--accent)]'
                    : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                }`}
              >
                {labelText}
                {active ? (
                  <span
                    aria-hidden="true"
                    className="absolute inset-x-0 -bottom-[17px] h-[2px] bg-[var(--accent)] rounded-full"
                  />
                ) : null}
              </button>
            );
          })}
        </nav>

        {/* Zone 3: Celestial theme switch + inbox + primary action */}
        <div className="flex items-center gap-1.5 sm:gap-2.5 shrink-0">
          {!isAdmin && !isCtv && onOpenInbox ? (
            <button
              type="button"
              onClick={onOpenInbox}
              aria-label={
                unreadNotifCount > 0
                  ? `Hộp thư thông báo (${unreadNotifCount} chưa đọc)`
                  : 'Hộp thư thông báo'
              }
              title="Hộp thư thông báo"
              className="relative p-2 text-[var(--text-primary)] bg-[var(--bg-subtle)] border border-[var(--border-hairline)] rounded-[9px] sm:rounded-[10px] hover:bg-[var(--bg-hover)] transition-colors shrink-0"
            >
              <Mail className="w-4 h-4" />
              {unreadNotifCount > 0 ? (
                <span className="absolute -top-1 -right-1 min-w-[16px] h-4 px-1 rounded-full bg-red-600 text-white text-[10px] font-mono font-bold flex items-center justify-center tabular-nums leading-none shadow-sm">
                  {unreadNotifCount > 9 ? '9+' : unreadNotifCount}
                </span>
              ) : null}
            </button>
          ) : null}
          <ThemeToggle theme={theme} onToggle={onToggleTheme} />
          {isAdmin || isCtv ? (
            <button
              type="button"
              onClick={onAdminSignOut}
              className="px-2.5 py-1.5 sm:px-3.5 sm:py-2 text-[11px] sm:text-xs font-semibold text-[var(--text-primary)] bg-[var(--bg-subtle)] border border-[var(--border-hairline)] rounded-[9px] sm:rounded-[10px] hover:bg-[var(--bg-hover)] transition-colors whitespace-nowrap shrink-0"
            >
              Đăng xuất
            </button>
          ) : (
            <button
              type="button"
              disabled={nameLocked}
              onClick={onChangeStudentName}
              title={nameLocked ? 'Quản trị viên đã khóa cứng tên người dùng của bạn' : 'Đổi tên thí sinh'}
              className="inline-flex items-center gap-1 px-2.5 py-1.5 sm:px-3.5 sm:py-2 text-[11px] sm:text-xs font-semibold text-[var(--text-primary)] bg-[var(--bg-subtle)] border border-[var(--border-hairline)] rounded-[9px] sm:rounded-[10px] hover:bg-[var(--bg-hover)] disabled:opacity-60 disabled:cursor-not-allowed transition-colors whitespace-nowrap shrink-0"
            >
              {nameLocked ? <Lock className="w-3 h-3 shrink-0" /> : null}
              {nameLocked ? 'Khóa tên' : 'Đổi tên'}
            </button>
          )}
        </div>
      </div>

      {/* Compact mobile tab strip */}
      <nav
        aria-label="Điều hướng di động"
        className="md:hidden bg-[var(--bg-surface)] border-t border-[var(--border-hairline)] px-1.5 flex items-center justify-start overflow-x-auto gap-0.5"
      >
        {navItems.map((item) => {
          const active =
            currentView === item.view || (item.view === 'history' && currentView === 'result');
          const labelText =
            item.view === 'admin_feedback' && unreadFeedbackCount > 0
              ? `${item.label} (${unreadFeedbackCount})`
              : item.label;
          return (
            <button
              key={item.view}
              type="button"
              onClick={() => onNavigate(item.view)}
              className={`py-2 px-2.5 text-[11px] font-semibold border-b-2 transition-colors whitespace-nowrap shrink-0 ${
                active
                  ? 'text-[var(--accent)] border-[var(--accent)]'
                  : 'text-[var(--text-muted)] border-transparent'
              }`}
            >
              {labelText}
            </button>
          );
        })}
      </nav>
    </header>
  );
}
