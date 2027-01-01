import { useEffect } from 'react';
import { CheckCheck, Mail, MailOpen, User, Users, X } from 'lucide-react';
import type { AppNotification } from '../types/exam';
import { formatVietnameseDate } from '../utils/examParser';

interface NotificationsInboxModalProps {
  open: boolean;
  notifications: AppNotification[];
  readIds: Set<string>;
  studentName: string;
  studentClass: string;
  onMarkRead: (id: string) => void;
  onMarkAllRead: () => void;
  onClose: () => void;
}

export function NotificationsInboxModal({
  open,
  notifications,
  readIds,
  studentName,
  studentClass,
  onMarkRead,
  onMarkAllRead,
  onClose,
}: NotificationsInboxModalProps) {
  useEffect(() => {
    if (!open) return;
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [open, onClose]);

  if (!open) return null;

  const unreadCount = notifications.filter((n) => !readIds.has(n.id)).length;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 bg-slate-950/50 backdrop-blur-[3px]"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-labelledby="inbox-modal-title"
    >
      <div
        className="w-full max-w-lg max-h-[85dvh] jf-card-elevated flex flex-col overflow-hidden animate-modal-pop"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="px-5 py-4 border-b border-[var(--border-hairline)] flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-9 h-9 rounded-[10px] bg-[var(--accent-soft)] text-[var(--accent)] flex items-center justify-center shrink-0">
              <Mail className="w-4 h-4" />
            </div>
            <div className="min-w-0">
              <h2
                id="inbox-modal-title"
                className="text-base font-bold text-[var(--text-primary)] truncate"
              >
                Hộp thư thông báo
                {unreadCount > 0 ? (
                  <span className="ml-2 text-xs font-mono font-bold text-[var(--accent)] tabular-nums">
                    ({unreadCount} mới)
                  </span>
                ) : null}
              </h2>
              <p className="text-[11px] text-[var(--text-muted)] truncate">
                {studentName}
                {studentClass ? ` · ${studentClass}` : ''}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            {unreadCount > 0 ? (
              <button
                type="button"
                onClick={onMarkAllRead}
                className="inline-flex items-center gap-1 px-2.5 py-1.5 text-[11px] font-semibold text-[var(--accent)] bg-[var(--accent-soft)] rounded-[8px] hover:opacity-90 transition-opacity whitespace-nowrap"
              >
                <CheckCheck className="w-3.5 h-3.5" />
                Đọc hết
              </button>
            ) : null}
            <button
              type="button"
              onClick={onClose}
              aria-label="Đóng hộp thư"
              className="p-1.5 rounded-[8px] text-[var(--text-muted)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-subtle)] transition-colors"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto p-4 space-y-3">
          {notifications.length === 0 ? (
            <div className="py-12 text-center">
              <MailOpen className="w-8 h-8 text-[var(--text-muted)] mx-auto opacity-70" />
              <p className="mt-3 text-sm font-semibold text-[var(--text-primary)]">
                Hộp thư đang trống
              </p>
              <p className="mt-1 text-xs text-[var(--text-muted)]">
                Thông báo từ quản trị viên sẽ hiển thị tại đây.
              </p>
            </div>
          ) : (
            notifications.map((item) => {
              const isRead = readIds.has(item.id);
              const isPersonal = item.targetType === 'user';

              return (
                <article
                  key={item.id}
                  onClick={() => {
                    if (!isRead) onMarkRead(item.id);
                  }}
                  className={`p-4 rounded-[12px] border transition-colors cursor-pointer ${
                    isRead
                      ? 'bg-[var(--bg-surface)] border-[var(--border-hairline)]'
                      : 'bg-[var(--accent-soft)]/55 border-[var(--accent)]/40'
                  }`}
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-1.5 text-[11px] font-semibold">
                        <span
                          className={`inline-flex items-center gap-1 ${
                            isPersonal ? 'text-[var(--amber)]' : 'text-[var(--accent)]'
                          }`}
                        >
                          {isPersonal ? (
                            <User className="w-3 h-3" />
                          ) : (
                            <Users className="w-3 h-3" />
                          )}
                          {isPersonal ? 'Thư riêng gửi bạn' : 'Thông báo chung'}
                        </span>
                        <span className="text-[var(--border-strong)]" aria-hidden="true">
                          ·
                        </span>
                        <span className="text-[var(--text-muted)] font-normal tabular-nums">
                          {formatVietnameseDate(item.createdAt)}
                        </span>
                      </div>
                      <h3 className="mt-1 text-sm font-bold text-[var(--text-primary)] leading-snug">
                        {!isRead ? (
                          <span
                            aria-hidden="true"
                            className="inline-block w-2 h-2 rounded-full bg-[var(--accent)] mr-1.5 align-middle"
                          />
                        ) : null}
                        {item.title}
                      </h3>
                    </div>

                    {!isRead ? (
                      <span className="text-[10px] font-bold text-[var(--accent)] shrink-0">
                        Mới
                      </span>
                    ) : null}
                  </div>

                  <p className="mt-2 text-xs sm:text-[13px] text-[var(--text-secondary)] leading-relaxed whitespace-pre-line">
                    {item.body}
                  </p>
                </article>
              );
            })
          )}
        </div>

        {/* Footer */}
        <div className="px-5 py-3 border-t border-[var(--border-hairline)] flex justify-end">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 text-xs font-semibold text-[var(--text-primary)] bg-[var(--bg-subtle)] border border-[var(--border-hairline)] rounded-[10px] hover:bg-[var(--bg-hover)] transition-colors"
          >
            Đóng
          </button>
        </div>
      </div>
    </div>
  );
}
