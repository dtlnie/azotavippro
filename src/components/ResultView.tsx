import { useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  Check,
  CheckCircle2,
  Flag,
  MessageSquareText,
  MinusCircle,
  RotateCcw,
  Send,
  X,
  XCircle,
} from 'lucide-react';
import type { ExamAttempt, FeedbackCategory } from '../types/exam';
import { formatDuration, formatVietnameseDate } from '../utils/examParser';

interface ResultViewProps {
  attempt: ExamAttempt;
  studentName: string;
  studentClass: string;
  onRetryAll: (examId: string) => void;
  onRetryWrong: (attempt: ExamAttempt) => void;
  onBackToLibrary: () => void;
  onSendFeedback: (params: {
    category: FeedbackCategory;
    message: string;
    attempt: ExamAttempt;
  }) => Promise<void>;
}

type ReviewFilter = 'all' | 'correct' | 'wrong' | 'unanswered' | 'flagged';

const CATEGORY_OPTIONS: Array<{ id: FeedbackCategory; label: string }> = [
  { id: 'suggestion', label: 'Góp ý chung' },
  { id: 'wrong_answer', label: 'Báo sai đáp án' },
  { id: 'typo', label: 'Lỗi chính tả / hiển thị' },
  { id: 'other', label: 'Khác' },
];

export function ResultView({
  attempt,
  studentName,
  studentClass,
  onRetryAll,
  onRetryWrong,
  onBackToLibrary,
  onSendFeedback,
}: ResultViewProps) {
  const [filter, setFilter] = useState<ReviewFilter>('all');
  const [fbCategory, setFbCategory] = useState<FeedbackCategory>('suggestion');
  const [fbMessage, setFbMessage] = useState('');
  const [fbSending, setFbSending] = useState(false);
  const [fbSent, setFbSent] = useState(false);
  const [fbError, setFbError] = useState('');

  const feedbackSectionRef = useRef<HTMLElement | null>(null);

  const detailById = useMemo(() => {
    const map = new Map(attempt.details.map((d) => [d.questionId, d]));
    return map;
  }, [attempt.details]);

  const flaggedSet = useMemo(() => new Set(attempt.flaggedIds), [attempt.flaggedIds]);

  const wrongOrPartialCount = attempt.wrongCount + attempt.partialCount + attempt.unansweredCount;
  const pct = attempt.maxScore > 0 ? Math.min(100, (attempt.score / attempt.maxScore) * 100) : 0;

  const ringRadius = 46;
  const ringCircumference = 2 * Math.PI * ringRadius;
  const ringOffset = ringCircumference * (1 - pct / 100);

  const ratingLabel =
    attempt.score >= 9
      ? 'Xuất sắc'
      : attempt.score >= 8
        ? 'Giỏi'
        : attempt.score >= 6.5
          ? 'Khá'
          : attempt.score >= 5
            ? 'Trung bình'
            : 'Cần ôn tập thêm';

  const ringStroke =
    attempt.score >= 8
      ? 'var(--success)'
      : attempt.score >= 5
        ? 'var(--accent)'
        : 'var(--danger)';

  const filteredQuestions = useMemo(() => {
    return attempt.questionSnapshot
      .map((q, idx) => ({ q, idx, detail: detailById.get(q.id) }))
      .filter(({ q, detail }) => {
        if (filter === 'all') return true;
        if (filter === 'flagged') return flaggedSet.has(q.id);
        if (filter === 'correct') return detail?.status === 'correct';
        if (filter === 'wrong') return detail?.status === 'wrong' || detail?.status === 'partial';
        if (filter === 'unanswered') return detail?.status === 'unanswered';
        return true;
      });
  }, [attempt.questionSnapshot, detailById, filter, flaggedSet]);

  const handleFeedbackSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const clean = fbMessage.trim();
    if (clean.length < 3) {
      setFbError('Vui lòng nhập nội dung góp ý ít nhất 3 ký tự.');
      return;
    }
    setFbError('');
    setFbSending(true);
    try {
      await onSendFeedback({ category: fbCategory, message: clean, attempt });
      setFbSent(true);
      setFbMessage('');
    } catch (err) {
      setFbError(err instanceof Error ? err.message : 'Gửi thư thất bại, vui lòng thử lại.');
    } finally {
      setFbSending(false);
    }
  };

  return (
    <main className="max-w-[1040px] mx-auto px-3 sm:px-6 pt-4 sm:pt-8 pb-12 sm:pb-16 animate-panel-enter">
      <div className="flex flex-wrap items-center justify-between gap-2 sm:gap-3 mb-4 sm:mb-5">
        <div className="flex items-center gap-2 sm:gap-3">
          <button
            type="button"
            onClick={onBackToLibrary}
            className="inline-flex items-center gap-1.5 px-2.5 py-1.5 sm:px-3 sm:py-2 text-xs font-semibold text-[var(--text-primary)] bg-[var(--bg-surface)] border border-[var(--border-hairline)] rounded-[9px] sm:rounded-[10px] hover:bg-[var(--bg-subtle)] transition-colors"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            Về chọn đề
          </button>
          <span className="text-[11px] sm:text-xs text-[var(--text-muted)]">
            {formatVietnameseDate(attempt.finishedAt)} ·{' '}
            {attempt.mode === 'exam' ? 'Thi thật' : 'Luyện tập'}
          </span>
        </div>

        <button
          type="button"
          onClick={() =>
            feedbackSectionRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' })
          }
          className="inline-flex items-center gap-1.5 px-2.5 py-1.5 sm:px-3.5 sm:py-2 text-[11px] sm:text-xs font-semibold text-[var(--accent)] bg-[var(--accent-soft)] border border-[var(--accent)]/25 rounded-[9px] sm:rounded-[10px] hover:opacity-85 transition-opacity whitespace-nowrap"
        >
          <MessageSquareText className="w-3.5 h-3.5" />
          Góp ý Admin
        </button>
      </div>

      {/* Score Summary Hero */}
      <section className="jf-card p-4 sm:p-8 flex flex-col md:flex-row items-center gap-4 sm:gap-8">
        <div className="relative w-24 h-24 sm:w-32 sm:h-32 shrink-0 flex items-center justify-center">
          <svg className="w-24 h-24 sm:w-32 sm:h-32 -rotate-90" viewBox="0 0 112 112">
            <circle
              cx="56"
              cy="56"
              r={ringRadius}
              stroke="var(--border-hairline)"
              strokeWidth="9"
              fill="none"
            />
            <circle
              cx="56"
              cy="56"
              r={ringRadius}
              stroke={ringStroke}
              strokeWidth="9"
              fill="none"
              strokeLinecap="round"
              strokeDasharray={ringCircumference}
              strokeDashoffset={ringOffset}
              style={{
                transition: 'stroke-dashoffset 600ms cubic-bezier(0.16, 1, 0.3, 1)',
              }}
            />
          </svg>
          <div className="absolute inset-0 flex flex-col items-center justify-center">
            <span className="text-2xl sm:text-3xl font-extrabold font-mono text-[var(--text-primary)] tabular-nums leading-none">
              {attempt.score.toFixed(2)}
            </span>
            <span className="mt-0.5 sm:mt-1 text-[10px] sm:text-xs font-mono text-[var(--text-muted)] tabular-nums">
              / {attempt.maxScore} điểm
            </span>
          </div>
        </div>

        <div className="flex-1 text-center md:text-left min-w-0 w-full">
          <h1 className="text-lg sm:text-2xl font-extrabold text-[var(--text-primary)] text-balance">
            {attempt.examTitle}
          </h1>
          <p className="mt-1 sm:mt-1.5 text-xs sm:text-sm font-semibold text-[var(--text-secondary)]">
            Thí sinh: {attempt.studentName || studentName}
            {(attempt.studentClass || studentClass) ? ` (${attempt.studentClass || studentClass})` : ''}{' '}
            · {ratingLabel} ·{' '}
            <span className="font-mono tabular-nums">{formatDuration(attempt.durationSeconds)}</span>
          </p>

          <div className="mt-4 sm:mt-5 grid grid-cols-2 sm:grid-cols-4 gap-2 sm:gap-3 text-left">
            <div className="bg-[var(--success-soft)] border border-[var(--success)]/30 rounded-[10px] px-3 py-2 sm:px-3.5 sm:py-2.5">
              <p className="text-[11px] sm:text-xs text-[var(--success)] font-medium flex items-center gap-1">
                <CheckCircle2 className="w-3.5 h-3.5" />
                Đúng
              </p>
              <p className="mt-0.5 sm:mt-1 text-lg sm:text-xl font-bold font-mono text-[var(--success)] tabular-nums">
                {attempt.correctCount}
              </p>
            </div>
            <div className="bg-[var(--danger-soft)] border border-[var(--danger)]/30 rounded-[10px] px-3 py-2 sm:px-3.5 sm:py-2.5">
              <p className="text-[11px] sm:text-xs text-[var(--danger)] font-medium flex items-center gap-1">
                <XCircle className="w-3.5 h-3.5" />
                Sai
              </p>
              <p className="mt-0.5 sm:mt-1 text-lg sm:text-xl font-bold font-mono text-[var(--danger)] tabular-nums">
                {attempt.wrongCount + attempt.partialCount}
              </p>
            </div>
            <div className="bg-[var(--bg-subtle)] border border-[var(--border-hairline)] rounded-[10px] px-3 py-2 sm:px-3.5 sm:py-2.5">
              <p className="text-[11px] sm:text-xs text-[var(--text-muted)] font-medium flex items-center gap-1">
                <MinusCircle className="w-3.5 h-3.5" />
                Chưa làm
              </p>
              <p className="mt-0.5 sm:mt-1 text-lg sm:text-xl font-bold font-mono text-[var(--text-primary)] tabular-nums">
                {attempt.unansweredCount}
              </p>
            </div>
            <div className="bg-[var(--bg-subtle)] border border-[var(--border-hairline)] rounded-[10px] px-3 py-2 sm:px-3.5 sm:py-2.5">
              <p className="text-[11px] sm:text-xs text-[var(--text-muted)] font-medium">Chính xác</p>
              <p className="mt-0.5 sm:mt-1 text-lg sm:text-xl font-bold font-mono text-[var(--accent)] tabular-nums">
                {pct.toFixed(0)}%
              </p>
            </div>
          </div>

          <div className="mt-5 flex flex-wrap items-center justify-center md:justify-start gap-2.5">
            <button
              type="button"
              onClick={() => onRetryAll(attempt.examId)}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-sm font-semibold text-[var(--accent-fg)] bg-[var(--accent)] rounded-[10px] hover:bg-[var(--accent-hover)] transition-colors whitespace-nowrap"
            >
              <RotateCcw className="w-4 h-4" />
              Làm lại cả đề
            </button>
            {wrongOrPartialCount > 0 ? (
              <button
                type="button"
                onClick={() => onRetryWrong(attempt)}
                className="px-4 py-2 text-sm font-semibold text-[var(--amber)] bg-[var(--amber-soft)] border border-[var(--amber)]/35 rounded-[10px] hover:opacity-85 transition-opacity whitespace-nowrap"
              >
                Làm lại {wrongOrPartialCount} câu sai / trống
              </button>
            ) : null}
          </div>
        </div>
      </section>

      {/* Post-exam Feedback Letter Form to Admin */}
      <section ref={feedbackSectionRef} className="mt-4 sm:mt-6 jf-card p-4 sm:p-6">
        <div className="flex items-start gap-3">
          <MessageSquareText className="w-5 h-5 text-[var(--accent)] shrink-0 mt-0.5" />
          <div className="flex-1 min-w-0">
            <h2 className="text-base font-bold text-[var(--text-primary)]">Gửi thư góp ý cho Admin</h2>
            <p className="mt-0.5 text-xs text-[var(--text-muted)]">
              Phát hiện đáp án sai, lỗi chính tả hoặc muốn đóng góp ý kiến? Gửi ngay tới hộp thư Quản trị viên.
            </p>
          </div>
        </div>

        {fbSent ? (
          <div className="mt-4 p-4 rounded-[12px] bg-[var(--success-soft)] border border-[var(--success)]/35 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="flex items-center gap-2 text-sm font-semibold text-[var(--success)]">
              <CheckCircle2 className="w-5 h-5 shrink-0" />
              <span>Cảm ơn bạn! Thư góp ý đã được gửi thành công tới Admin.</span>
            </div>
            <button
              type="button"
              onClick={() => setFbSent(false)}
              className="text-xs font-semibold text-[var(--success)] hover:underline self-start sm:self-auto whitespace-nowrap"
            >
              Gửi thêm thư khác
            </button>
          </div>
        ) : (
          <form onSubmit={handleFeedbackSubmit} className="mt-4 space-y-3.5">
            <div className="flex flex-wrap items-center gap-1.5">
              {CATEGORY_OPTIONS.map((cat) => (
                <button
                  key={cat.id}
                  type="button"
                  onClick={() => setFbCategory(cat.id)}
                  className={`px-3 py-1.5 text-xs font-semibold rounded-[9px] border transition-colors whitespace-nowrap ${
                    fbCategory === cat.id
                      ? 'bg-[var(--accent-soft)] border-[var(--accent)] text-[var(--accent)]'
                      : 'bg-[var(--bg-surface)] border-[var(--border-hairline)] text-[var(--text-secondary)] hover:bg-[var(--bg-subtle)]'
                  }`}
                >
                  {cat.label}
                </button>
              ))}
            </div>

            <textarea
              value={fbMessage}
              onChange={(e) => {
                setFbMessage(e.target.value);
                if (fbError) setFbError('');
              }}
              maxLength={1500}
              rows={3}
              placeholder="Ví dụ: Em thấy câu 5 đáp án đúng phải là B vì..."
              className="jf-input w-full p-3.5 text-sm bg-[var(--bg-subtle)] focus:bg-[var(--bg-surface)] resize-y"
            />

            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="text-xs">
                {fbError ? (
                  <span className="text-[var(--danger)] font-semibold">{fbError}</span>
                ) : (
                  <span className="text-[var(--text-muted)] tabular-nums">
                    {fbMessage.length}/1500 ký tự · Gửi dưới tên {attempt.studentName || studentName}
                  </span>
                )}
              </div>
              <button
                type="submit"
                disabled={fbSending}
                className="inline-flex items-center justify-center gap-1.5 px-5 py-2.5 text-xs font-semibold text-[var(--accent-fg)] bg-[var(--accent)] rounded-[10px] hover:bg-[var(--accent-hover)] disabled:opacity-60 transition-colors whitespace-nowrap"
              >
                <Send className="w-3.5 h-3.5" />
                {fbSending ? 'Đang gửi...' : 'Gửi thư cho Admin'}
              </button>
            </div>
          </form>
        )}
      </section>

      {/* Review Filter Bar */}
      <section className="mt-6 sm:mt-8 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 sm:gap-3">
        <h2 className="text-sm sm:text-base font-bold text-[var(--text-primary)]">Chi tiết bài làm</h2>
        <div className="flex items-center gap-1 p-1 bg-[var(--bg-subtle)] border border-[var(--border-hairline)] rounded-[10px] overflow-x-auto max-w-full">
          {(
            [
              { id: 'all', label: `Tất cả (${attempt.totalQuestions})` },
              { id: 'correct', label: `Đúng (${attempt.correctCount})` },
              {
                id: 'wrong',
                label: `Sai (${attempt.wrongCount + attempt.partialCount})`,
              },
              { id: 'unanswered', label: `Trống (${attempt.unansweredCount})` },
              { id: 'flagged', label: `Cờ (${attempt.flaggedIds.length})` },
            ] as const
          ).map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => setFilter(item.id)}
              className={`px-2.5 py-1.5 sm:px-3 text-[11px] sm:text-xs font-semibold rounded-[8px] transition-colors whitespace-nowrap shrink-0 tabular-nums ${
                filter === item.id
                  ? 'bg-[var(--bg-surface)] text-[var(--text-primary)] shadow-sm'
                  : 'text-[var(--text-muted)] hover:text-[var(--text-primary)]'
              }`}
            >
              {item.label}
            </button>
          ))}
        </div>
      </section>

      {/* Question-by-question Review */}
      <section className="mt-4 space-y-3">
        {filteredQuestions.length === 0 ? (
          <div className="jf-card px-6 py-12 text-center text-sm text-[var(--text-muted)]">
            Không có câu hỏi nào trong bộ lọc này.
          </div>
        ) : (
          filteredQuestions.map(({ q, idx, detail }) => {
            const status = detail?.status || 'unanswered';
            const userAns = detail?.userAnswer;
            const statusBadge =
              status === 'correct'
                ? { text: 'Đúng', cls: 'text-[var(--success)]', Icon: CheckCircle2 }
                : status === 'partial'
                  ? { text: 'Đúng một phần', cls: 'text-[var(--amber)]', Icon: CheckCircle2 }
                  : status === 'wrong'
                    ? { text: 'Sai', cls: 'text-[var(--danger)]', Icon: XCircle }
                    : { text: 'Chưa làm', cls: 'text-[var(--text-muted)]', Icon: MinusCircle };
            const StatusIcon = statusBadge.Icon;

            return (
              <article key={q.id} className="q-card-contain jf-card p-3.5 sm:p-5">
                <div className="flex items-center justify-between gap-3">
                  <div className="flex items-center gap-2 text-xs">
                    <span className="font-mono font-bold text-[var(--accent)] tabular-nums text-sm">
                      Câu {idx + 1}
                    </span>
                    <span className="text-[var(--border-strong)]" aria-hidden="true">·</span>
                    <span className={`inline-flex items-center gap-1 font-semibold ${statusBadge.cls}`}>
                      <StatusIcon className="w-3.5 h-3.5" />
                      {statusBadge.text}
                    </span>
                    {flaggedSet.has(q.id) ? (
                      <>
                        <span className="text-[var(--border-strong)]" aria-hidden="true">·</span>
                        <span className="inline-flex items-center gap-1 text-[var(--amber)] font-medium">
                          <Flag className="w-3 h-3 fill-current" />
                          Đã cờ
                        </span>
                      </>
                    ) : null}
                  </div>
                  <span className="text-xs font-mono text-[var(--text-muted)] tabular-nums">
                    +{(detail?.pointsEarned || 0).toFixed(2)}đ
                  </span>
                </div>

                <p className="mt-2.5 text-[15px] font-medium text-[var(--text-primary)] leading-relaxed whitespace-pre-line">
                  {q.prompt}
                </p>

                {(() => {
                  const qImages =
                    q.images && q.images.length > 0 ? q.images : q.image ? [q.image] : [];
                  if (qImages.length === 0) return null;
                  return (
                    <div
                      className={`mt-3 grid gap-2.5 ${
                        qImages.length > 1 ? 'grid-cols-1 sm:grid-cols-2' : 'grid-cols-1'
                      }`}
                    >
                      {qImages.map((src, imgIdx) => (
                        <img
                          key={`${q.id}-res-img-${imgIdx}`}
                          src={src}
                          alt={`Hình câu ${idx + 1}${qImages.length > 1 ? ` (${imgIdx + 1})` : ''}`}
                          referrerPolicy="no-referrer"
                          className="max-h-60 w-auto max-w-full rounded-[10px] border border-[var(--border-hairline)] object-contain bg-white p-1"
                        />
                      ))}
                    </div>
                  );
                })()}

                {q.type === 'mcq' ? (
                  <div className="mt-3.5 grid grid-cols-1 sm:grid-cols-2 gap-2">
                    {q.options.map((opt) => {
                      const picked = userAns?.type === 'mcq' && userAns.value === opt.label;
                      const isCorrect = q.correctOption === opt.label;
                      let cls = 'bg-[var(--bg-surface)] border-[var(--border-hairline)] text-[var(--text-secondary)]';
                      let badge = 'bg-[var(--bg-subtle)] text-[var(--text-muted)]';
                      if (isCorrect) {
                        cls = 'bg-[var(--success-soft)] border-[var(--success)]/45 text-[var(--text-primary)] font-medium';
                        badge = 'bg-emerald-600 text-white';
                      } else if (picked && !isCorrect) {
                        cls = 'bg-[var(--danger-soft)] border-[var(--danger)]/45 text-[var(--text-primary)]';
                        badge = 'bg-red-600 text-white';
                      }

                      return (
                        <div
                          key={opt.label}
                          className={`px-3.5 py-2.5 rounded-[10px] border text-sm flex items-start gap-2.5 ${cls}`}
                        >
                          <span
                            className={`mt-0.5 w-6 h-6 rounded-full font-mono text-xs font-bold flex items-center justify-center shrink-0 ${badge}`}
                          >
                            {isCorrect ? (
                              <Check className="w-3.5 h-3.5" />
                            ) : picked && !isCorrect ? (
                              <X className="w-3.5 h-3.5" />
                            ) : (
                              opt.label
                            )}
                          </span>
                          <div className="flex-1 min-w-0 leading-snug">
                            <span>{opt.text}</span>
                            {isCorrect ? (
                              <span className="ml-2 text-xs font-semibold text-[var(--success)]">
                                (Đáp án đúng)
                              </span>
                            ) : picked && !isCorrect ? (
                              <span className="ml-2 text-xs font-semibold text-[var(--danger)]">
                                (Bạn chọn)
                              </span>
                            ) : null}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                ) : null}

                {q.type === 'multi_mcq' ? (
                  <div className="mt-3.5 space-y-2.5">
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                      {q.options.map((opt) => {
                        const picked =
                          userAns?.type === 'multi_mcq' && userAns.value.includes(opt.label);
                        const isCorrect = Boolean(q.correctOptions?.includes(opt.label));
                        let cls =
                          'bg-[var(--bg-surface)] border-[var(--border-hairline)] text-[var(--text-secondary)]';
                        let badge = 'bg-[var(--bg-subtle)] text-[var(--text-muted)]';
                        let note: string | null = null;
                        let noteCls = '';

                        if (isCorrect && picked) {
                          cls =
                            'bg-[var(--success-soft)] border-[var(--success)]/45 text-[var(--text-primary)] font-medium';
                          badge = 'bg-emerald-600 text-white';
                          note = '(Đáp án đúng)';
                          noteCls = 'text-[var(--success)]';
                        } else if (isCorrect && !picked) {
                          cls =
                            'bg-[var(--amber-soft)]/70 border-dashed border-[var(--amber)]/60 text-[var(--text-primary)]';
                          badge = 'bg-amber-500 text-white';
                          note = '(Thiếu đáp án đúng)';
                          noteCls = 'text-[var(--amber)]';
                        } else if (!isCorrect && picked) {
                          cls =
                            'bg-[var(--danger-soft)] border-[var(--danger)]/45 text-[var(--text-primary)]';
                          badge = 'bg-red-600 text-white';
                          note = '(Chọn sai)';
                          noteCls = 'text-[var(--danger)]';
                        }

                        return (
                          <div
                            key={opt.label}
                            className={`px-3.5 py-2.5 rounded-[10px] border text-sm flex items-start gap-2.5 ${cls}`}
                          >
                            <span
                              className={`mt-0.5 w-6 h-6 rounded-[6px] font-mono text-xs font-bold flex items-center justify-center shrink-0 ${badge}`}
                            >
                              {isCorrect ? (
                                <Check className="w-3.5 h-3.5" />
                              ) : picked && !isCorrect ? (
                                <X className="w-3.5 h-3.5" />
                              ) : (
                                opt.label
                              )}
                            </span>
                            <div className="flex-1 min-w-0 leading-snug">
                              <span className="font-mono font-semibold mr-1">{opt.label}.</span>
                              <span>{opt.text}</span>
                              {note ? (
                                <span className={`ml-2 text-xs font-semibold ${noteCls}`}>
                                  {note}
                                </span>
                              ) : null}
                            </div>
                          </div>
                        );
                      })}
                    </div>
                    <p className="text-xs text-[var(--text-secondary)]">
                      Bạn chọn:{' '}
                      <strong className="font-mono text-[var(--text-primary)]">
                        {userAns?.type === 'multi_mcq' && userAns.value.length > 0
                          ? userAns.value.join(', ')
                          : '(Bỏ trống)'}
                      </strong>
                      {' · '}Đáp án đúng:{' '}
                      <strong className="font-mono text-[var(--success)]">
                        {q.correctOptions && q.correctOptions.length > 0
                          ? q.correctOptions.join(', ')
                          : '—'}
                      </strong>
                    </p>
                  </div>
                ) : null}

                {q.type === 'true_false' ? (
                  <div className="mt-3.5 border border-[var(--border-hairline)] rounded-[10px] divide-y divide-[var(--border-hairline)] overflow-hidden">
                    {q.tfItems.map((item) => {
                      const picked =
                        userAns?.type === 'true_false' ? userAns.value[item.label] : undefined;
                      const right =
                        picked !== undefined && item.correct !== null && picked === item.correct;
                      return (
                        <div
                          key={item.label}
                          className={`px-3.5 py-2.5 text-sm flex flex-col sm:flex-row sm:items-center justify-between gap-2 ${
                            picked === undefined
                              ? 'bg-[var(--bg-surface)]'
                              : right
                                ? 'bg-[var(--success-soft)]'
                                : 'bg-[var(--danger-soft)]'
                          }`}
                        >
                          <span className="text-[var(--text-secondary)]">
                            <span className="font-mono font-bold text-[var(--text-primary)] mr-1.5">{item.label})</span>
                            {item.text}
                          </span>
                          <span className="text-xs font-semibold text-[var(--text-secondary)] whitespace-nowrap shrink-0">
                            Bạn chọn:{' '}
                            <span className="font-mono text-[var(--text-primary)]">
                              {picked === undefined ? '—' : picked ? 'Đúng' : 'Sai'}
                            </span>{' '}
                            · Đáp án:{' '}
                            <span className="font-mono text-[var(--success)]">
                              {item.correct === null ? '—' : item.correct ? 'Đúng' : 'Sai'}
                            </span>
                          </span>
                        </div>
                      );
                    })}
                  </div>
                ) : null}

                {q.type === 'short_answer' ? (
                  (() => {
                    const userVal =
                      userAns?.type === 'short_answer' ? userAns.value.trim() : '';
                    const keyVal = (q.shortAnswer || '').split(/\||;/)[0]?.trim() || '';
                    const useCells =
                      keyVal.length > 0 &&
                      keyVal.length <= 4 &&
                      /^[0-9\-,.]+$/.test(keyVal) &&
                      userVal.length <= 4;
                    const isRight = status === 'correct';

                    return (
                      <div className="mt-3.5 p-3.5 rounded-[10px] bg-[var(--bg-subtle)]/70 border border-[var(--border-hairline)] flex flex-wrap items-center gap-6 text-sm">
                        <div className="flex items-center gap-2.5">
                          <span className="text-xs font-semibold text-[var(--text-secondary)]">
                            Bạn điền:
                          </span>
                          {useCells ? (
                            <div className="inline-flex items-center gap-1">
                              {[0, 1, 2, 3].map((slot) => (
                                <span
                                  key={slot}
                                  className={`w-8 h-9 rounded-[7px] border font-mono text-sm font-extrabold flex items-center justify-center ${
                                    !userVal
                                      ? 'bg-[var(--bg-surface)] border-[var(--border-hairline)] text-[var(--text-muted)]'
                                      : isRight
                                        ? 'bg-[var(--success-soft)] border-[var(--success)]/45 text-[var(--success)]'
                                        : 'bg-[var(--danger-soft)] border-[var(--danger)]/45 text-[var(--danger)]'
                                  }`}
                                >
                                  {userVal[slot] || ''}
                                </span>
                              ))}
                            </div>
                          ) : (
                            <strong
                              className={`font-mono ${
                                isRight ? 'text-[var(--success)]' : 'text-[var(--text-primary)]'
                              }`}
                            >
                              {userVal || '(Bỏ trống)'}
                            </strong>
                          )}
                        </div>

                        <div className="flex items-center gap-2.5">
                          <span className="text-xs font-semibold text-[var(--success)]">
                            Đáp án đúng:
                          </span>
                          {useCells ? (
                            <div className="inline-flex items-center gap-1">
                              {[0, 1, 2, 3].map((slot) => (
                                <span
                                  key={slot}
                                  className="w-8 h-9 rounded-[7px] border border-[var(--success)]/45 bg-[var(--success-soft)] font-mono text-sm font-extrabold text-[var(--success)] flex items-center justify-center"
                                >
                                  {keyVal[slot] || ''}
                                </span>
                              ))}
                            </div>
                          ) : (
                            <strong className="font-mono text-[var(--success)]">
                              {q.shortAnswer || '—'}
                            </strong>
                          )}
                        </div>
                      </div>
                    );
                  })()
                ) : null}

                {q.explanation ? (
                  <p className="mt-3.5 pt-3 border-t border-[var(--border-hairline)] text-xs sm:text-sm text-[var(--text-secondary)] leading-relaxed whitespace-pre-line">
                    <span className="font-semibold text-[var(--text-primary)]">Lời giải: </span>
                    {q.explanation}
                  </p>
                ) : null}
              </article>
            );
          })
        )}
      </section>
    </main>
  );
}
