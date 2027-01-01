import { useState } from 'react';
import { ArrowRight, Lock, UserRound } from 'lucide-react';
import type { StudentIdentity } from '../types/exam';
import { ThemeToggle } from './ThemeToggle';

interface StudentEntryViewProps {
  initialStudent: StudentIdentity | null;
  nameLocked?: boolean;
  theme: 'light' | 'dark';
  onToggleTheme: () => void;
  onEnterAsStudent: (student: StudentIdentity) => void;
  onCancel?: () => void;
}

export function StudentEntryView({
  initialStudent,
  nameLocked = false,
  theme,
  onToggleTheme,
  onEnterAsStudent,
  onCancel,
}: StudentEntryViewProps) {
  const [name, setName] = useState(initialStudent?.name || '');
  const [className, setClassName] = useState(initialStudent?.className || '');
  const [error, setError] = useState('');

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (nameLocked) {
      if (onCancel) onCancel();
      return;
    }
    const cleanName = name.trim();
    if (cleanName.length < 2) {
      setError('Vui lòng nhập họ và tên (ít nhất 2 ký tự).');
      return;
    }
    setError('');
    onEnterAsStudent({
      name: cleanName.slice(0, 80),
      className: className.trim().slice(0, 40),
    });
  };

  return (
    <div className="min-h-dvh flex flex-col justify-center items-center px-3 py-8 sm:px-4 sm:py-10 relative">
      <div className="fixed top-3 right-3 sm:top-4 sm:right-4 z-20">
        <ThemeToggle theme={theme} onToggle={onToggleTheme} />
      </div>

      <div className="w-full max-w-[420px] jf-card-elevated p-5 sm:p-8 animate-panel-enter">
        <div className="text-center">
          <span className="text-xl sm:text-2xl font-extrabold tracking-[-0.025em] text-[var(--text-primary)]">
            Test<span className="text-[var(--accent)]">LQD</span>
          </span>
          <h1 className="mt-2.5 sm:mt-3 text-lg sm:text-xl font-bold text-[var(--text-primary)]">
            {initialStudent ? 'Cập nhật thông tin thí sinh' : 'Vào phòng thi trực tuyến'}
          </h1>
          <p className="mt-1 sm:mt-1.5 text-xs sm:text-sm text-[var(--text-secondary)] leading-relaxed">
            Nhập tên của bạn để chọn đề và bắt đầu làm bài ngay.
          </p>
        </div>

        <form onSubmit={handleSubmit} className="mt-6 space-y-4">
          {nameLocked ? (
            <div className="p-3 rounded-[10px] bg-[var(--amber-soft)] border border-[var(--amber)]/40 text-xs text-[var(--amber)] flex items-start gap-2">
              <Lock className="w-4 h-4 shrink-0 mt-0.5" />
              <span>Quản trị viên đã khóa cứng tên người dùng của bạn nên không thể tự thay đổi.</span>
            </div>
          ) : null}

          <div>
            <label
              htmlFor="student-name-input"
              className="block text-xs font-semibold text-[var(--text-secondary)]"
            >
              Họ và tên <span className="text-[var(--danger)]">*</span>
            </label>
            <div className="relative mt-1.5">
              <UserRound className="w-4 h-4 text-[var(--text-muted)] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                id="student-name-input"
                type="text"
                autoFocus={!nameLocked}
                disabled={nameLocked}
                maxLength={80}
                value={name}
                onChange={(e) => {
                  setName(e.target.value);
                  if (error) setError('');
                }}
                placeholder="Ví dụ: Đỗ Tùng Lâm"
                className="jf-input w-full h-11 pl-10 pr-4 text-sm disabled:opacity-65 disabled:cursor-not-allowed"
              />
            </div>
          </div>

          <div>
            <label
              htmlFor="student-class-input"
              className="block text-xs font-semibold text-[var(--text-secondary)]"
            >
              Lớp / Nhóm (không bắt buộc)
            </label>
            <input
              id="student-class-input"
              type="text"
              disabled={nameLocked}
              maxLength={40}
              value={className}
              onChange={(e) => setClassName(e.target.value)}
              placeholder="Ví dụ: 11C4"
              className="jf-input mt-1.5 w-full h-11 px-4 text-sm disabled:opacity-65 disabled:cursor-not-allowed"
            />
          </div>

          {error ? <p className="text-xs font-semibold text-[var(--danger)]">{error}</p> : null}

          <button
            type="submit"
            disabled={nameLocked}
            className="w-full h-11 inline-flex items-center justify-center gap-2 text-sm font-semibold text-[var(--accent-fg)] bg-[var(--accent)] rounded-[12px] hover:bg-[var(--accent-hover)] disabled:opacity-55 disabled:cursor-not-allowed active:scale-[0.985] transition-[background-color,transform]"
          >
            {initialStudent ? 'Lưu thông tin' : 'Vào chọn đề'}
            <ArrowRight className="w-4 h-4" />
          </button>

          {onCancel ? (
            <button
              type="button"
              onClick={onCancel}
              className="w-full py-2 text-xs font-semibold text-[var(--text-muted)] hover:text-[var(--text-primary)] transition-colors"
            >
              Quay lại
            </button>
          ) : null}
        </form>
      </div>
    </div>
  );
}
