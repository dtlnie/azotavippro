import { useMemo, useState } from 'react';
import { Eye, Search, Trash2 } from 'lucide-react';
import type { ExamAttempt } from '../types/exam';
import { formatDuration, formatVietnameseDate } from '../utils/examParser';
import { ConfirmModal } from './ConfirmModal';

interface HistoryViewProps {
  attempts: ExamAttempt[];
  onViewAttempt: (attempt: ExamAttempt) => void;
  onDeleteAttempt: (attemptId: string) => void;
  onGoToLibrary: () => void;
}

export function HistoryView({
  attempts,
  onViewAttempt,
  onDeleteAttempt,
  onGoToLibrary,
}: HistoryViewProps) {
  const [query, setQuery] = useState('');
  const [modeFilter, setModeFilter] = useState<'all' | 'exam' | 'practice'>('all');
  const [deleting, setDeleting] = useState<ExamAttempt | null>(null);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return attempts.filter((att) => {
      if (modeFilter !== 'all' && att.mode !== modeFilter) return false;
      if (!q) return true;
      return att.examTitle.toLowerCase().includes(q);
    });
  }, [attempts, modeFilter, query]);

  return (
    <main className="max-w-[1280px] mx-auto px-3 sm:px-6 pt-5 sm:pt-8 pb-12 sm:pb-16 animate-panel-enter">
      <div className="pb-4 sm:pb-6 border-b border-[var(--border-hairline)] flex flex-col sm:flex-row sm:items-end justify-between gap-2 sm:gap-4">
        <div>
          <h1 className="text-xl sm:text-2xl font-extrabold tracking-tight text-[var(--text-primary)]">
            Lịch sử làm bài
          </h1>
          <p className="mt-1 text-xs sm:text-sm text-[var(--text-secondary)]">
            Xem lại điểm số, câu làm sai và lời giải chi tiết của các lần làm trước.
          </p>
        </div>
        <p className="text-xs font-medium text-[var(--text-muted)] tabular-nums">
          Tổng cộng {attempts.length} lượt nộp bài
        </p>
      </div>

      <div className="mt-6 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="relative flex-1 max-w-md">
          <Search className="w-4 h-4 text-[var(--text-muted)] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Tìm theo tên đề thi..."
            className="jf-input w-full h-10 pl-10 pr-4 text-sm"
          />
        </div>

        <div className="flex items-center gap-1 p-1 bg-[var(--bg-subtle)] border border-[var(--border-hairline)] rounded-[10px] self-start sm:self-auto">
          {(
            [
              { id: 'all', label: 'Tất cả' },
              { id: 'exam', label: 'Thi thật' },
              { id: 'practice', label: 'Luyện tập' },
            ] as const
          ).map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => setModeFilter(item.id)}
              className={`px-3.5 py-1.5 text-xs font-semibold rounded-[8px] transition-colors whitespace-nowrap shrink-0 ${
                modeFilter === item.id
                  ? 'bg-[var(--bg-surface)] text-[var(--text-primary)] shadow-sm'
                  : 'text-[var(--text-muted)] hover:text-[var(--text-primary)]'
              }`}
            >
              {item.label}
            </button>
          ))}
        </div>
      </div>

      {filtered.length === 0 ? (
        <div className="mt-6 jf-card px-6 py-16 text-center">
          <p className="text-base font-bold text-[var(--text-primary)]">
            {attempts.length === 0 ? 'Chưa có lượt làm bài nào' : 'Không tìm thấy kết quả'}
          </p>
          <p className="mt-1.5 text-sm text-[var(--text-muted)]">
            {attempts.length === 0
              ? 'Hãy chọn một đề thi trong thư viện và hoàn thành để xem lịch sử tại đây.'
              : 'Thử thay đổi bộ lọc hoặc từ khóa tìm kiếm.'}
          </p>
          {attempts.length === 0 ? (
            <button
              type="button"
              onClick={onGoToLibrary}
              className="mt-5 px-4 py-2 text-sm font-semibold text-[var(--accent-fg)] bg-[var(--accent)] rounded-[10px] hover:bg-[var(--accent-hover)] transition-colors"
            >
              Về thư viện đề thi
            </button>
          ) : null}
        </div>
      ) : (
        <div className="mt-5 jf-card overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-sm text-left border-collapse">
              <thead>
                <tr className="bg-[var(--bg-subtle)] border-b border-[var(--border-hairline)] text-xs font-semibold text-[var(--text-secondary)]">
                  <th className="py-3 px-4">Đề thi</th>
                  <th className="py-3 px-4 whitespace-nowrap">Chế độ</th>
                  <th className="py-3 px-4 whitespace-nowrap">Thời gian nộp</th>
                  <th className="py-3 px-4 text-right whitespace-nowrap">Đúng / Tổng</th>
                  <th className="py-3 px-4 text-right whitespace-nowrap">Thời lượng</th>
                  <th className="py-3 px-4 text-right whitespace-nowrap">Điểm</th>
                  <th className="py-3 px-4 text-right whitespace-nowrap">Thao tác</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--border-hairline)]">
                {filtered.map((att) => {
                  const scoreColor =
                    att.score >= 8
                      ? 'text-[var(--success)]'
                      : att.score >= 5
                        ? 'text-[var(--accent)]'
                        : 'text-[var(--danger)]';
                  return (
                    <tr
                      key={att.id}
                      className="hover:bg-[var(--bg-subtle)]/55 transition-colors"
                    >
                      <td className="py-3 px-4 font-semibold text-[var(--text-primary)] max-w-[280px] truncate">
                        {att.examTitle}
                        {att.retryOnlyWrong ? (
                          <span className="ml-2 text-xs font-normal text-[var(--amber)]">
                            (Làm lại câu sai)
                          </span>
                        ) : null}
                      </td>
                      <td className="py-3 px-4 text-xs text-[var(--text-secondary)] whitespace-nowrap">
                        {att.mode === 'exam' ? 'Thi thật' : 'Luyện tập'}
                      </td>
                      <td className="py-3 px-4 text-xs text-[var(--text-muted)] font-mono tabular-nums whitespace-nowrap">
                        {formatVietnameseDate(att.finishedAt)}
                      </td>
                      <td className="py-3 px-4 text-right font-mono tabular-nums text-[var(--text-secondary)] whitespace-nowrap">
                        {att.correctCount}/{att.totalQuestions}
                      </td>
                      <td className="py-3 px-4 text-right font-mono tabular-nums text-[var(--text-secondary)] whitespace-nowrap">
                        {formatDuration(att.durationSeconds)}
                      </td>
                      <td className={`py-3 px-4 text-right font-mono font-bold tabular-nums whitespace-nowrap ${scoreColor}`}>
                        {att.score.toFixed(2)}
                      </td>
                      <td className="py-3 px-4 text-right whitespace-nowrap">
                        <div className="inline-flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() => onViewAttempt(att)}
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-semibold text-[var(--accent)] hover:bg-[var(--accent-soft)] rounded-[8px] transition-colors"
                          >
                            <Eye className="w-3.5 h-3.5" />
                            Xem lại
                          </button>
                          <button
                            type="button"
                            onClick={() => setDeleting(att)}
                            aria-label={`Xóa lượt làm ${att.examTitle}`}
                            className="p-1.5 text-[var(--text-muted)] hover:text-[var(--danger)] hover:bg-[var(--danger-soft)] rounded-[8px] transition-colors"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}

      <ConfirmModal
        open={Boolean(deleting)}
        title="Xóa lịch sử làm bài"
        description={`Xóa kết quả "${deleting?.examTitle || ''}" (${deleting?.score.toFixed(2) || 0} điểm)?`}
        confirmLabel="Xóa"
        cancelLabel="Hủy"
        variant="danger"
        onCancel={() => setDeleting(null)}
        onConfirm={() => {
          if (deleting) onDeleteAttempt(deleting.id);
          setDeleting(null);
        }}
      />
    </main>
  );
}
