import { useMemo, useState } from 'react';
import { CheckCheck, MailOpen, RefreshCw, Trash2 } from 'lucide-react';
import type { FeedbackCategory, FeedbackLetter, FeedbackStatus } from '../types/exam';
import { formatVietnameseDate } from '../utils/examParser';
import { ConfirmModal } from './ConfirmModal';

interface AdminFeedbackViewProps {
  feedbacks: FeedbackLetter[];
  loading: boolean;
  onRefresh: () => void;
  onUpdateFeedback: (id: string, status: FeedbackStatus, adminReply: string) => Promise<void>;
  onDeleteFeedback: (id: string) => void;
}

const CATEGORY_LABEL: Record<FeedbackCategory, string> = {
  suggestion: 'Góp ý chung',
  wrong_answer: 'Báo sai đáp án',
  typo: 'Lỗi chính tả / hiển thị',
  other: 'Khác',
};

const STATUS_LABEL: Record<FeedbackStatus, { text: string; cls: string }> = {
  unread: { text: 'Chưa đọc', cls: 'text-[var(--accent)] font-bold' },
  read: { text: 'Đã đọc', cls: 'text-[var(--text-secondary)] font-medium' },
  resolved: { text: 'Đã xử lý', cls: 'text-[var(--success)] font-semibold' },
};

export function AdminFeedbackView({
  feedbacks,
  loading,
  onRefresh,
  onUpdateFeedback,
  onDeleteFeedback,
}: AdminFeedbackViewProps) {
  const [filter, setFilter] = useState<'all' | FeedbackStatus>('all');
  const [replyDrafts, setReplyDrafts] = useState<Record<string, string>>({});
  const [savingId, setSavingId] = useState<string | null>(null);
  const [deleting, setDeleting] = useState<FeedbackLetter | null>(null);

  const unreadCount = useMemo(
    () => feedbacks.filter((f) => f.status === 'unread').length,
    [feedbacks]
  );

  const filtered = useMemo(
    () => feedbacks.filter((f) => (filter === 'all' ? true : f.status === filter)),
    [feedbacks, filter]
  );

  const handleSave = async (fb: FeedbackLetter, nextStatus: FeedbackStatus) => {
    setSavingId(fb.id);
    try {
      const reply = replyDrafts[fb.id] !== undefined ? replyDrafts[fb.id] : fb.adminReply;
      await onUpdateFeedback(fb.id, nextStatus, reply);
    } finally {
      setSavingId(null);
    }
  };

  return (
    <main className="max-w-[1100px] mx-auto px-4 sm:px-6 pt-8 pb-16 animate-panel-enter">
      <div className="pb-6 border-b border-[var(--border-hairline)] flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-extrabold tracking-tight text-[var(--text-primary)]">
            Hộp thư góp ý từ học sinh
          </h1>
          <p className="mt-1 text-sm text-[var(--text-secondary)] tabular-nums">
            {unreadCount > 0
              ? `Bạn có ${unreadCount} thư mới chưa đọc.`
              : 'Tất cả thư góp ý đã được xem qua.'}
          </p>
        </div>

        <button
          type="button"
          onClick={onRefresh}
          disabled={loading}
          className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-[var(--text-primary)] bg-[var(--bg-surface)] border border-[var(--border-hairline)] rounded-[10px] hover:bg-[var(--bg-subtle)] disabled:opacity-60 transition-colors self-start sm:self-auto"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
          Làm mới
        </button>
      </div>

      <div className="mt-6 flex flex-wrap items-center gap-1 p-1 bg-[var(--bg-subtle)] border border-[var(--border-hairline)] rounded-[10px] w-fit">
        {(
          [
            { id: 'all', label: `Tất cả (${feedbacks.length})` },
            { id: 'unread', label: `Chưa đọc (${unreadCount})` },
            { id: 'read', label: 'Đã đọc' },
            { id: 'resolved', label: 'Đã xử lý' },
          ] as const
        ).map((tab) => (
          <button
            key={tab.id}
            type="button"
            onClick={() => setFilter(tab.id)}
            className={`px-3.5 py-1.5 text-xs font-semibold rounded-[8px] transition-colors whitespace-nowrap tabular-nums ${
              filter === tab.id
                ? 'bg-[var(--bg-surface)] text-[var(--text-primary)] shadow-sm'
                : 'text-[var(--text-muted)] hover:text-[var(--text-primary)]'
            }`}
          >
            {tab.label}
          </button>
        ))}
      </div>

      {loading && feedbacks.length === 0 ? (
        <div className="mt-5 jf-card p-12 text-center text-sm text-[var(--text-muted)]">
          Đang tải thư góp ý...
        </div>
      ) : filtered.length === 0 ? (
        <div className="mt-5 jf-card p-12 text-center">
          <p className="text-base font-bold text-[var(--text-primary)]">Chưa có thư góp ý nào</p>
          <p className="mt-1 text-sm text-[var(--text-muted)]">
            Sau khi hoàn thành bài thi, học sinh có thể gửi thư góp ý hoặc báo sai đáp án trực tiếp tới đây.
          </p>
        </div>
      ) : (
        <div className="mt-5 space-y-3.5">
          {filtered.map((fb) => {
            const st = STATUS_LABEL[fb.status];
            const draftVal = replyDrafts[fb.id] !== undefined ? replyDrafts[fb.id] : fb.adminReply;

            return (
              <article
                key={fb.id}
                className={`jf-card p-5 transition-colors ${
                  fb.status === 'unread' ? 'border-[var(--accent)]/45' : ''
                }`}
              >
                <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-2">
                  <div>
                    <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs">
                      <span className="text-sm font-bold text-[var(--text-primary)]">{fb.studentName}</span>
                      {fb.studentClass ? (
                        <>
                          <span className="text-[var(--border-strong)]" aria-hidden="true">·</span>
                          <span className="text-[var(--text-secondary)]">{fb.studentClass}</span>
                        </>
                      ) : null}
                      <span className="text-[var(--border-strong)]" aria-hidden="true">·</span>
                      <span className={st.cls}>{st.text}</span>
                      <span className="text-[var(--border-strong)]" aria-hidden="true">·</span>
                      <span className="text-[var(--text-muted)]">{CATEGORY_LABEL[fb.category]}</span>
                    </div>
                    {fb.examTitle ? (
                      <p className="mt-1 text-xs text-[var(--text-muted)] tabular-nums">
                        Đề: <strong className="font-medium text-[var(--text-secondary)]">{fb.examTitle}</strong> · Điểm:{' '}
                        <span className="font-mono font-semibold text-[var(--text-primary)]">
                          {fb.attemptScore.toFixed(2)}
                        </span>
                      </p>
                    ) : null}
                  </div>

                  <div className="flex items-center gap-2 shrink-0">
                    <span className="text-xs font-mono text-[var(--text-muted)] tabular-nums">
                      {formatVietnameseDate(fb.createdAt)}
                    </span>
                    <button
                      type="button"
                      onClick={() => setDeleting(fb)}
                      aria-label={`Xóa thư của ${fb.studentName}`}
                      className="p-1.5 text-[var(--text-muted)] hover:text-[var(--danger)] hover:bg-[var(--danger-soft)] rounded-[8px] transition-colors"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                </div>

                <p className="mt-3 text-[15px] text-[var(--text-primary)] leading-relaxed whitespace-pre-line bg-[var(--bg-subtle)] border border-[var(--border-hairline)] rounded-[10px] p-3.5">
                  {fb.message}
                </p>

                <div className="mt-3.5 flex flex-col sm:flex-row sm:items-center gap-2.5">
                  <input
                    type="text"
                    value={draftVal}
                    onChange={(e) =>
                      setReplyDrafts((prev) => ({ ...prev, [fb.id]: e.target.value }))
                    }
                    placeholder="Ghi chú nội bộ / hướng xử lý của Admin..."
                    maxLength={1000}
                    className="jf-input flex-1 h-9 px-3 text-xs"
                  />
                  <div className="flex items-center gap-2 shrink-0">
                    {fb.status === 'unread' ? (
                      <button
                        type="button"
                        disabled={savingId === fb.id}
                        onClick={() => void handleSave(fb, 'read')}
                        className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-semibold text-[var(--text-primary)] bg-[var(--bg-subtle)] rounded-[9px] hover:bg-[var(--bg-hover)] disabled:opacity-60 transition-colors whitespace-nowrap"
                      >
                        <MailOpen className="w-3.5 h-3.5" />
                        Đánh dấu đã đọc
                      </button>
                    ) : null}
                    <button
                      type="button"
                      disabled={savingId === fb.id}
                      onClick={() => void handleSave(fb, 'resolved')}
                      className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-semibold text-white bg-emerald-600 rounded-[9px] hover:bg-emerald-700 disabled:opacity-60 transition-colors whitespace-nowrap"
                    >
                      <CheckCheck className="w-3.5 h-3.5" />
                      {savingId === fb.id ? 'Đang lưu...' : 'Đã xử lý'}
                    </button>
                  </div>
                </div>
              </article>
            );
          })}
        </div>
      )}

      <ConfirmModal
        open={Boolean(deleting)}
        title="Xóa thư góp ý"
        description={`Xóa thư góp ý của "${deleting?.studentName || ''}"?`}
        confirmLabel="Xóa"
        cancelLabel="Hủy"
        variant="danger"
        onCancel={() => setDeleting(null)}
        onConfirm={() => {
          if (deleting) onDeleteFeedback(deleting.id);
          setDeleting(null);
        }}
      />
    </main>
  );
}
