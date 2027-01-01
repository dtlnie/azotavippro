import { memo, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  BookOpen,
  Check,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Clock,
  Flag,
  Grid2x2,
  LayoutList,
  ListChecks,
  Send,
  X,
  XCircle,
} from 'lucide-react';
import type {
  Exam,
  ExamDraft,
  ExamMode,
  ExamQuestion,
  QuestionAnswerValue,
} from '../types/exam';
import { formatDuration } from '../utils/examParser';
import {
  loadFontScale,
  loadRunnerLayout,
  saveFontScale,
  saveRunnerLayout,
} from '../utils/storage';
import { ConfirmModal } from './ConfirmModal';
import { ThemeToggle } from './ThemeToggle';

interface ExamRunnerProps {
  exam: Exam;
  mode: ExamMode;
  initialDraft: ExamDraft;
  theme: 'light' | 'dark';
  onToggleTheme: () => void;
  onSaveDraft: (draft: ExamDraft) => void;
  onSubmitAttempt: (params: {
    answers: Record<string, QuestionAnswerValue>;
    flaggedIds: string[];
    durationSeconds: number;
    orderedQuestions: ExamQuestion[];
  }) => void;
  onExit: () => void;
}

const DISPLAY_LETTERS = ['A', 'B', 'C', 'D', 'E', 'F', 'G', 'H'];

/**
 * Isolated countdown timer component so 1s ticks never trigger re-renders of question cards.
 */
const ExamTimer = memo(function ExamTimer({
  initialSeconds,
  mode,
  remainingRef,
  onTimeUp,
}: {
  initialSeconds: number;
  mode: ExamMode;
  remainingRef: React.MutableRefObject<number>;
  onTimeUp: () => void;
}) {
  const [seconds, setSeconds] = useState(initialSeconds);
  const calledRef = useRef(false);
  const onTimeUpRef = useRef(onTimeUp);

  useEffect(() => {
    onTimeUpRef.current = onTimeUp;
  }, [onTimeUp]);

  useEffect(() => {
    setSeconds(initialSeconds);
    remainingRef.current = initialSeconds;
    calledRef.current = false;
  }, [initialSeconds, remainingRef]);

  useEffect(() => {
    const id = window.setInterval(() => {
      setSeconds((prev) => {
        if (mode === 'practice') {
          const next = prev + 1;
          remainingRef.current = next;
          return next;
        }
        const next = Math.max(0, prev - 1);
        remainingRef.current = next;
        if (next === 0 && !calledRef.current) {
          calledRef.current = true;
          window.setTimeout(() => onTimeUpRef.current(), 0);
        }
        return next;
      });
    }, 1000);
    return () => window.clearInterval(id);
  }, [mode, remainingRef]);

  const urgent = mode === 'exam' && seconds <= 300;

  return (
    <div
      className={`inline-flex items-center gap-1 sm:gap-1.5 px-2 py-1 sm:px-3 sm:py-1.5 rounded-[8px] sm:rounded-[10px] border font-mono text-xs sm:text-sm font-bold tabular-nums shrink-0 ${
        urgent
          ? 'bg-[var(--danger-soft)] border-[var(--danger)]/35 text-[var(--danger)]'
          : 'bg-[var(--bg-subtle)] border-[var(--border-hairline)] text-[var(--text-primary)]'
      }`}
    >
      <Clock className="w-3.5 h-3.5 sm:w-4 sm:h-4 shrink-0" />
      <span>{formatDuration(seconds)}</span>
    </div>
  );
});

interface PaletteCellProps {
  index: number;
  questionId: string;
  isAnswered: boolean;
  isFlagged: boolean;
  isCurrent: boolean;
  practiceStatus?: 'correct' | 'wrong' | null;
  onJump: (index: number, questionId: string) => void;
}

const PaletteCell = memo(function PaletteCell({
  index,
  questionId,
  isAnswered,
  isFlagged,
  isCurrent,
  practiceStatus,
  onJump,
}: PaletteCellProps) {
  let styleClass =
    'bg-[var(--bg-surface)] border-[var(--border-hairline)] text-[var(--text-secondary)] hover:border-[var(--accent)] hover:text-[var(--accent)]';

  if (practiceStatus === 'correct') {
    styleClass = 'bg-emerald-600 border-emerald-600 text-white';
  } else if (practiceStatus === 'wrong') {
    styleClass = 'bg-red-600 border-red-600 text-white';
  } else if (isAnswered) {
    styleClass = 'bg-[var(--accent)] border-[var(--accent)] text-[var(--accent-fg)]';
  } else if (isFlagged) {
    styleClass = 'bg-[var(--amber-soft)] border-[var(--amber)]/50 text-[var(--amber)]';
  }

  return (
    <button
      type="button"
      onClick={() => onJump(index, questionId)}
      aria-label={`Câu ${index + 1}${isAnswered ? ' đã trả lời' : ''}${isFlagged ? ' đã đánh dấu' : ''}`}
      className={`relative h-8 sm:h-9 rounded-[8px] sm:rounded-[10px] border text-[11px] sm:text-xs font-mono font-bold tabular-nums transition-[transform,background-color,border-color] duration-100 active:scale-[0.93] ${styleClass} ${
        isCurrent ? 'ring-2 ring-offset-1 ring-offset-[var(--bg-surface)] ring-[var(--accent)]/60' : ''
      }`}
    >
      {index + 1}
      {isFlagged ? (
        <span
          aria-hidden="true"
          className="absolute -top-1 -right-1 w-3.5 h-3.5 rounded-full bg-amber-500 text-white flex items-center justify-center shadow-sm"
        >
          <Flag className="w-2 h-2 fill-current" />
        </span>
      ) : null}
    </button>
  );
});

interface QuestionCardProps {
  question: ExamQuestion;
  displayIndex: number;
  optionOrder: string[];
  answer?: QuestionAnswerValue;
  isFlagged: boolean;
  isActive: boolean;
  mode: ExamMode;
  allowInstantCheck: boolean;
  revealed: boolean;
  fontScale: 'sm' | 'md' | 'lg';
  animDirection?: 'next' | 'prev' | null;
  onSelectMcq: (questionId: string, originalLabel: string) => void;
  onToggleMultiMcq: (questionId: string, originalLabel: string) => void;
  onSelectTf: (questionId: string, itemLabel: string, value: boolean) => void;
  onChangeShort: (questionId: string, value: string) => void;
  onToggleFlag: (questionId: string) => void;
  onToggleReveal: (questionId: string) => void;
  onFocusCard: (index: number) => void;
}

const QuestionCard = memo(function QuestionCard({
  question,
  displayIndex,
  optionOrder,
  answer,
  isFlagged,
  isActive,
  mode,
  allowInstantCheck,
  revealed,
  fontScale,
  animDirection,
  onSelectMcq,
  onToggleMultiMcq,
  onSelectTf,
  onChangeShort,
  onToggleFlag,
  onToggleReveal,
  onFocusCard,
}: QuestionCardProps) {
  const orderedOptions = useMemo(() => {
    if (question.type !== 'mcq' && question.type !== 'multi_mcq') return [];
    const byLabel = new Map(question.options.map((o) => [o.label, o]));
    const ordered = optionOrder
      .map((lbl) => byLabel.get(lbl))
      .filter((x): x is NonNullable<typeof x> => Boolean(x));
    return ordered.length === question.options.length ? ordered : question.options;
  }, [question.options, question.type, optionOrder]);

  const promptSize =
    fontScale === 'sm'
      ? 'text-[13px] sm:text-[14px]'
      : fontScale === 'lg'
        ? 'text-[16px] sm:text-[18px]'
        : 'text-[14px] sm:text-[15.5px]';
  const optionSize =
    fontScale === 'sm'
      ? 'text-[12.5px] sm:text-[13.5px]'
      : fontScale === 'lg'
        ? 'text-[15px] sm:text-[16.5px]'
        : 'text-[13.5px] sm:text-[14.5px]';

  const canReveal = mode === 'practice' && allowInstantCheck;
  const showFeedback = canReveal && revealed;

  const selectedMcq = answer?.type === 'mcq' ? answer.value : '';
  const selectedMultiMcq = answer?.type === 'multi_mcq' ? answer.value : [];
  const selectedTfMap = answer?.type === 'true_false' ? answer.value : {};
  const shortVal = answer?.type === 'short_answer' ? answer.value : '';

  const animClass =
    animDirection === 'next'
      ? 'animate-card-next'
      : animDirection === 'prev'
        ? 'animate-card-prev'
        : '';

  return (
    <article
      id={`exam-q-${question.id}`}
      onClick={() => onFocusCard(displayIndex)}
      className={`q-card-contain jf-card p-3.5 sm:p-6 transition-[border-color] duration-150 ${animClass} ${
        isActive ? 'border-[var(--accent)]/55' : ''
      }`}
    >
      {/* Card header */}
      <div className="flex items-start justify-between gap-2 sm:gap-3">
        <div className="flex flex-wrap items-center gap-x-1.5 sm:gap-x-2 gap-y-0.5 text-[11px] sm:text-xs">
          <span className="font-mono font-bold text-[var(--accent)] tabular-nums text-[13px] sm:text-sm">
            Câu {displayIndex + 1}
          </span>
          {question.subNumber && question.subNumber !== question.number ? (
            <span className="font-mono text-[11px] font-medium text-[var(--text-muted)] tabular-nums">
              (Q.{question.subNumber})
            </span>
          ) : null}
          <span className="text-[var(--border-strong)]" aria-hidden="true">·</span>
          <span className="text-[var(--text-muted)]">
            {question.type === 'mcq'
              ? 'Chọn 1 đáp án'
              : question.type === 'multi_mcq'
                ? 'Chọn nhiều đáp án'
                : question.type === 'true_false'
                  ? 'Đúng / Sai'
                  : 'Trả lời ngắn'}
          </span>
          {isFlagged ? (
            <>
              <span className="text-[var(--border-strong)]" aria-hidden="true">·</span>
              <span className="text-[var(--amber)] font-semibold">Cần xem lại</span>
            </>
          ) : null}
        </div>

        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            onToggleFlag(question.id);
          }}
          className={`inline-flex items-center gap-1 sm:gap-1.5 px-2 py-1 sm:px-2.5 sm:py-1.5 rounded-[8px] sm:rounded-[10px] text-[11px] sm:text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
            isFlagged
              ? 'bg-[var(--amber-soft)] text-[var(--amber)] border border-[var(--amber)]/40'
              : 'text-[var(--text-muted)] hover:text-[var(--amber)] hover:bg-[var(--amber-soft)] border border-transparent'
          }`}
        >
          <Flag className={`w-3 h-3 sm:w-3.5 sm:h-3.5 ${isFlagged ? 'fill-current' : ''}`} />
          <span>{isFlagged ? 'Bỏ cờ' : 'Đánh dấu'}</span>
        </button>
      </div>

      {/* Prompt */}
      <p className={`mt-2 sm:mt-3 ${promptSize} font-medium text-[var(--text-primary)] leading-relaxed whitespace-pre-line`}>
        {question.prompt}
      </p>

      {(() => {
        const qImages =
          question.images && question.images.length > 0
            ? question.images
            : question.image
              ? [question.image]
              : [];
        if (qImages.length === 0) return null;
        return (
          <div
            className={`mt-3 sm:mt-4 grid gap-2 sm:gap-3 ${
              qImages.length > 1 ? 'grid-cols-1 sm:grid-cols-2' : 'grid-cols-1'
            }`}
          >
            {qImages.map((src, imgIdx) => (
              <img
                key={`${question.id}-img-${imgIdx}`}
                src={src}
                alt={`Minh họa câu ${displayIndex + 1}${qImages.length > 1 ? ` (${imgIdx + 1})` : ''}`}
                referrerPolicy="no-referrer"
                className="max-h-56 sm:max-h-72 w-auto max-w-full rounded-[10px] border border-[var(--border-hairline)] object-contain bg-white p-1"
              />
            ))}
          </div>
        );
      })()}

      {/* MCQ Options */}
      {question.type === 'mcq' ? (
        <div className="mt-3.5 sm:mt-5 grid grid-cols-1 sm:grid-cols-2 gap-2 sm:gap-2.5">
          {orderedOptions.map((opt, idx) => {
            const displayLetter = DISPLAY_LETTERS[idx] || opt.label;
            const isSelected = selectedMcq === opt.label;
            const isCorrectOpt = question.correctOption === opt.label;

            let cardStyle =
              'bg-[var(--bg-surface)] border-[var(--border-hairline)] text-[var(--text-secondary)] hover:border-[var(--accent)]/55 hover:bg-[var(--accent-soft)]/60';
            let circleStyle = 'bg-[var(--bg-subtle)] text-[var(--text-secondary)]';

            if (showFeedback) {
              if (isCorrectOpt) {
                cardStyle =
                  'bg-[var(--success-soft)] border-[var(--success)]/55 text-[var(--text-primary)]';
                circleStyle = 'bg-emerald-600 text-white';
              } else if (isSelected && !isCorrectOpt) {
                cardStyle =
                  'bg-[var(--danger-soft)] border-[var(--danger)]/55 text-[var(--text-primary)]';
                circleStyle = 'bg-red-600 text-white';
              }
            } else if (isSelected) {
              cardStyle =
                'bg-[var(--accent-soft)] border-[var(--accent)] text-[var(--text-primary)]';
              circleStyle = 'bg-[var(--accent)] text-[var(--accent-fg)]';
            }

            return (
              <button
                key={opt.label}
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  onSelectMcq(question.id, opt.label);
                }}
                className={`group w-full min-h-[42px] sm:min-h-[48px] px-2.5 py-2 sm:px-3.5 sm:py-3 rounded-[10px] sm:rounded-[12px] border text-left flex items-start gap-2.5 sm:gap-3 transition-[background-color,border-color,transform] duration-100 active:scale-[0.985] ${cardStyle}`}
              >
                <span
                  className={`mt-0.5 w-6 h-6 sm:w-7 sm:h-7 rounded-full font-mono text-[11px] sm:text-xs font-bold flex items-center justify-center shrink-0 transition-colors ${circleStyle}`}
                >
                  {showFeedback && isCorrectOpt ? (
                    <Check className="w-3 h-3 sm:w-3.5 sm:h-3.5" />
                  ) : showFeedback && isSelected && !isCorrectOpt ? (
                    <X className="w-3 h-3 sm:w-3.5 sm:h-3.5" />
                  ) : (
                    displayLetter
                  )}
                </span>
                <span className={`flex-1 min-w-0 ${optionSize} leading-snug pt-0.5`}>
                  {opt.text}
                  {opt.image ? (
                    <img
                      src={opt.image}
                      alt={`Đáp án ${displayLetter}`}
                      referrerPolicy="no-referrer"
                      className="mt-2 max-h-36 rounded border border-[var(--border-hairline)] object-contain bg-white"
                    />
                  ) : null}
                </span>
              </button>
            );
          })}
        </div>
      ) : null}

      {/* Multi-select MCQ (Azota checkbox style, up to 8 options A-H) */}
      {question.type === 'multi_mcq' ? (
        <div className="mt-3 sm:mt-4 space-y-2 sm:space-y-2.5">
          <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] sm:text-xs text-[var(--text-muted)]">
            <span>Chọn tất cả các đáp án đúng (chọn đủ &amp; chính xác để đạt điểm).</span>
            {selectedMultiMcq.length > 0 ? (
              <span className="font-mono font-semibold text-[var(--accent)] tabular-nums">
                Đã chọn {selectedMultiMcq.length}
              </span>
            ) : null}
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 sm:gap-2.5">
            {orderedOptions.map((opt, idx) => {
              const displayLetter = DISPLAY_LETTERS[idx] || opt.label;
              const isSelected = selectedMultiMcq.includes(opt.label);
              const isCorrectOpt = Boolean(question.correctOptions?.includes(opt.label));

              let cardStyle =
                'bg-[var(--bg-surface)] border-[var(--border-hairline)] text-[var(--text-secondary)] hover:border-[var(--accent)]/55 hover:bg-[var(--accent-soft)]/60';
              let boxStyle = 'bg-[var(--bg-subtle)] border border-[var(--border-strong)]/60 text-[var(--text-secondary)]';

              if (showFeedback) {
                if (isCorrectOpt && isSelected) {
                  cardStyle =
                    'bg-[var(--success-soft)] border-[var(--success)]/55 text-[var(--text-primary)]';
                  boxStyle = 'bg-emerald-600 border-emerald-600 text-white';
                } else if (isCorrectOpt && !isSelected) {
                  cardStyle =
                    'bg-[var(--amber-soft)]/70 border-dashed border-[var(--amber)]/70 text-[var(--text-primary)]';
                  boxStyle = 'bg-amber-500 border-amber-500 text-white';
                } else if (!isCorrectOpt && isSelected) {
                  cardStyle =
                    'bg-[var(--danger-soft)] border-[var(--danger)]/55 text-[var(--text-primary)]';
                  boxStyle = 'bg-red-600 border-red-600 text-white';
                }
              } else if (isSelected) {
                cardStyle =
                  'bg-[var(--accent-soft)] border-[var(--accent)] text-[var(--text-primary)]';
                boxStyle = 'bg-[var(--accent)] border-[var(--accent)] text-[var(--accent-fg)]';
              }

              return (
                <button
                  key={opt.label}
                  type="button"
                  role="checkbox"
                  aria-checked={isSelected}
                  onClick={(e) => {
                    e.stopPropagation();
                    onToggleMultiMcq(question.id, opt.label);
                  }}
                  className={`group w-full min-h-[42px] sm:min-h-[48px] px-2.5 py-2 sm:px-3.5 sm:py-3 rounded-[10px] sm:rounded-[12px] border text-left flex items-start gap-2.5 sm:gap-3 transition-[background-color,border-color,transform] duration-100 active:scale-[0.985] ${cardStyle}`}
                >
                  <span
                    className={`mt-0.5 w-6 h-6 sm:w-7 sm:h-7 rounded-[7px] font-mono text-[11px] sm:text-xs font-bold flex items-center justify-center shrink-0 transition-colors ${boxStyle}`}
                  >
                    {showFeedback && isCorrectOpt ? (
                      <Check className="w-3.5 h-3.5" />
                    ) : showFeedback && isSelected && !isCorrectOpt ? (
                      <X className="w-3.5 h-3.5" />
                    ) : isSelected ? (
                      <Check className="w-3.5 h-3.5" />
                    ) : (
                      displayLetter
                    )}
                  </span>
                  <span className={`flex-1 min-w-0 ${optionSize} leading-snug pt-0.5`}>
                    <span className="font-mono font-semibold text-[var(--text-primary)] mr-1.5">
                      {displayLetter}.
                    </span>
                    {opt.text}
                    {showFeedback && isCorrectOpt && !isSelected ? (
                      <span className="ml-1.5 text-[11px] font-semibold text-[var(--amber)]">
                        (Thiếu)
                      </span>
                    ) : null}
                    {opt.image ? (
                      <img
                        src={opt.image}
                        alt={`Đáp án ${displayLetter}`}
                        referrerPolicy="no-referrer"
                        className="mt-2 max-h-36 rounded border border-[var(--border-hairline)] object-contain bg-white"
                      />
                    ) : null}
                  </span>
                </button>
              );
            })}
          </div>
        </div>
      ) : null}

      {/* True / False GDPT 2018 */}
      {question.type === 'true_false' ? (
        <div className="mt-3.5 sm:mt-5 border border-[var(--border-hairline)] rounded-[10px] sm:rounded-[12px] divide-y divide-[var(--border-hairline)] overflow-hidden">
          {question.tfItems.map((item) => {
            const picked = selectedTfMap[item.label];
            const isCorrect =
              showFeedback && item.correct !== null && picked !== undefined
                ? picked === item.correct
                : null;

            return (
              <div
                key={item.label}
                className={`px-3 py-2.5 sm:px-4 sm:py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2 sm:gap-3 ${
                  isCorrect === true
                    ? 'bg-[var(--success-soft)]'
                    : isCorrect === false
                      ? 'bg-[var(--danger-soft)]'
                      : 'bg-[var(--bg-surface)]'
                }`}
              >
                <p className={`flex-1 min-w-0 ${optionSize} text-[var(--text-secondary)] leading-snug`}>
                  <span className="font-mono font-bold mr-1.5 sm:mr-2 text-[var(--text-primary)]">{item.label})</span>
                  {item.text}
                  {showFeedback && item.correct !== null ? (
                    <span
                      className={`ml-2 text-xs font-semibold ${
                        isCorrect === true
                          ? 'text-[var(--success)]'
                          : isCorrect === false
                            ? 'text-[var(--danger)]'
                            : 'text-[var(--text-muted)]'
                      }`}
                    >
                      (Đáp án: {item.correct ? 'Đúng' : 'Sai'})
                    </span>
                  ) : null}
                </p>

                <div className="flex items-center gap-1.5 shrink-0">
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      onSelectTf(question.id, item.label, true);
                    }}
                    className={`min-w-[60px] sm:min-w-[68px] py-1.5 px-2.5 sm:px-3 rounded-[8px] sm:rounded-[9px] text-[11px] sm:text-xs font-semibold border transition-colors ${
                      picked === true
                        ? 'bg-[var(--accent)] border-[var(--accent)] text-[var(--accent-fg)]'
                        : 'bg-[var(--bg-surface)] border-[var(--border-hairline)] text-[var(--text-secondary)] hover:bg-[var(--bg-subtle)]'
                    }`}
                  >
                    Đúng
                  </button>
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      onSelectTf(question.id, item.label, false);
                    }}
                    className={`min-w-[60px] sm:min-w-[68px] py-1.5 px-2.5 sm:px-3 rounded-[8px] sm:rounded-[9px] text-[11px] sm:text-xs font-semibold border transition-colors ${
                      picked === false
                        ? 'bg-[var(--accent)] border-[var(--accent)] text-[var(--accent-fg)]'
                        : 'bg-[var(--bg-surface)] border-[var(--border-hairline)] text-[var(--text-secondary)] hover:bg-[var(--bg-subtle)]'
                    }`}
                  >
                    Sai
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      ) : null}

      {/* Short answer — K12Online / GDPT 2025 style 4-cell grid + smooth direct input */}
      {question.type === 'short_answer' ? (
        (() => {
          const acceptedRaw = (question.shortAnswer || '').split(/\||;/)[0]?.trim() || '';
          const isStrictShort4 =
            !acceptedRaw || (/^[0-9\-,.]+$/.test(acceptedRaw) && acceptedRaw.length <= 4);
          const chars = shortVal.slice(0, 4).split('');

          return (
            <div className="mt-3.5 sm:mt-5 p-3 sm:p-4 rounded-[10px] sm:rounded-[12px] bg-[var(--bg-subtle)]/70 border border-[var(--border-hairline)]">
              <div className="flex flex-wrap items-center justify-between gap-2 mb-2.5 sm:mb-3">
                <span className="text-[11px] sm:text-xs font-bold text-[var(--text-primary)]">
                  Trả lời ngắn
                  {isStrictShort4 ? (
                    <span className="ml-1.5 font-normal text-[var(--text-muted)]">
                      (tối đa 4 ký tự · K12Online)
                    </span>
                  ) : null}
                </span>
                {isStrictShort4 ? (
                  <span className="font-mono text-[11px] font-semibold text-[var(--text-muted)] tabular-nums">
                    {Math.min(shortVal.length, 4)}/4
                  </span>
                ) : null}
              </div>

              <div className="flex flex-col sm:flex-row sm:items-center gap-2.5 sm:gap-3.5">
                {isStrictShort4 ? (
                  <div
                    className="inline-flex items-center gap-1.5 shrink-0"
                    aria-label="Ô xem trước đáp án 4 ký tự"
                  >
                    {[0, 1, 2, 3].map((slot) => {
                      const ch = chars[slot] || '';
                      return (
                        <div
                          key={slot}
                          className={`w-10 h-11 sm:w-11 sm:h-12 rounded-[9px] sm:rounded-[10px] border-2 font-mono text-base sm:text-lg font-extrabold flex items-center justify-center transition-colors ${
                            showFeedback
                              ? ch
                                ? 'bg-[var(--bg-surface)] border-[var(--accent)] text-[var(--text-primary)]'
                                : 'bg-[var(--bg-surface)] border-[var(--border-hairline)] text-[var(--text-muted)]'
                              : ch
                                ? 'bg-[var(--accent-soft)] border-[var(--accent)] text-[var(--accent)]'
                                : 'bg-[var(--bg-surface)] border-[var(--border-strong)] text-[var(--text-muted)]'
                          }`}
                        >
                          {ch}
                        </div>
                      );
                    })}
                  </div>
                ) : null}

                <div className="flex-1 min-w-0 flex flex-wrap items-center gap-2">
                  <input
                    type="text"
                    inputMode={isStrictShort4 ? 'decimal' : 'text'}
                    maxLength={isStrictShort4 ? 4 : 120}
                    value={shortVal}
                    onClick={(e) => e.stopPropagation()}
                    onChange={(e) => {
                      const next = isStrictShort4
                        ? e.target.value.replace(/[^0-9\-,.]/g, '').slice(0, 4)
                        : e.target.value;
                      onChangeShort(question.id, next);
                    }}
                    placeholder={isStrictShort4 ? 'VD: -5 hoặc 3,5' : 'Nhập đáp án ngắn của bạn...'}
                    className={`jf-input h-10 sm:h-12 px-3 sm:px-4 text-sm font-mono font-bold bg-[var(--bg-surface)] ${
                      isStrictShort4 ? 'w-36 sm:w-44' : 'w-full sm:w-80'
                    }`}
                  />

                  {isStrictShort4 ? (
                    <div className="inline-flex items-center gap-1 shrink-0">
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          if (shortVal.length < 4 && !shortVal.includes('-')) {
                            onChangeShort(question.id, `-${shortVal}`);
                          }
                        }}
                        title="Thêm dấu âm"
                        className="h-8 w-8 sm:h-9 sm:w-9 rounded-[8px] border border-[var(--border-hairline)] bg-[var(--bg-surface)] font-mono text-sm font-bold text-[var(--text-primary)] hover:bg-[var(--bg-hover)] transition-colors"
                      >
                        −
                      </button>
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          if (shortVal.length < 4 && !shortVal.includes(',') && !shortVal.includes('.')) {
                            onChangeShort(question.id, `${shortVal},`);
                          }
                        }}
                        title="Thêm dấu phẩy thập phân"
                        className="h-8 w-8 sm:h-9 sm:w-9 rounded-[8px] border border-[var(--border-hairline)] bg-[var(--bg-surface)] font-mono text-sm font-bold text-[var(--text-primary)] hover:bg-[var(--bg-hover)] transition-colors"
                      >
                        ,
                      </button>
                      {shortVal ? (
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            onChangeShort(question.id, '');
                          }}
                          className="h-8 sm:h-9 px-2.5 rounded-[8px] border border-[var(--border-hairline)] bg-[var(--bg-surface)] text-xs font-semibold text-[var(--text-muted)] hover:text-[var(--danger)] transition-colors"
                        >
                          Xóa
                        </button>
                      ) : null}
                    </div>
                  ) : null}
                </div>
              </div>

              {isStrictShort4 ? (
                <p className="mt-2.5 text-[11px] text-[var(--text-muted)]">
                  Chỉ nhập chữ số 0–9, dấu <span className="font-mono font-semibold">-</span> (số âm) và dấu{' '}
                  <span className="font-mono font-semibold">,</span> hoặc <span className="font-mono font-semibold">.</span> (phần thập phân).
                </p>
              ) : null}

              {showFeedback && question.shortAnswer ? (
                <p className="mt-2.5 text-xs font-semibold text-[var(--success)]">
                  Đáp án đúng: <span className="font-mono">{question.shortAnswer}</span>
                </p>
              ) : null}
            </div>
          );
        })()
      ) : null}

      {/* Practice instant check + explanation */}
      {canReveal ? (
        <div className="mt-4 pt-3 border-t border-[var(--border-hairline)]">
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              onToggleReveal(question.id);
            }}
            className="text-xs font-semibold text-[var(--accent)] hover:underline"
          >
            {revealed ? 'Ẩn đáp án & lời giải' : 'Xem đáp án & lời giải'}
          </button>

          {revealed ? (
            <div className="mt-2.5 p-3.5 rounded-[10px] bg-[var(--bg-subtle)] border border-[var(--border-hairline)] text-sm text-[var(--text-secondary)] leading-relaxed">
              {question.type === 'mcq' && question.correctOption ? (
                <p className="font-semibold text-[var(--success)] flex items-center gap-1.5">
                  <CheckCircle2 className="w-4 h-4 shrink-0" />
                  Đáp án đúng:{' '}
                  {DISPLAY_LETTERS[orderedOptions.findIndex((o) => o.label === question.correctOption)] ||
                    question.correctOption}
                </p>
              ) : null}
              {question.type === 'multi_mcq' && question.correctOptions && question.correctOptions.length > 0 ? (
                <p className="font-semibold text-[var(--success)] flex items-center gap-1.5">
                  <CheckCircle2 className="w-4 h-4 shrink-0" />
                  Đáp án đúng:{' '}
                  <span className="font-mono">
                    {question.correctOptions
                      .map((lbl) => {
                        const i = orderedOptions.findIndex((o) => o.label === lbl);
                        return i >= 0 ? DISPLAY_LETTERS[i] || lbl : lbl;
                      })
                      .sort((a, b) => a.localeCompare(b))
                      .join(', ')}
                  </span>
                </p>
              ) : null}
              {question.type === 'short_answer' && question.shortAnswer ? (
                <p className="font-semibold text-[var(--success)]">
                  Đáp án đúng: {question.shortAnswer}
                </p>
              ) : null}
              {question.explanation ? (
                <p className="mt-1.5 text-xs sm:text-sm text-[var(--text-secondary)] whitespace-pre-line">
                  <span className="font-semibold text-[var(--text-primary)]">Lời giải: </span>
                  {question.explanation}
                </p>
              ) : (
                <p className="mt-1 text-xs text-[var(--text-muted)]">Câu này chưa có lời giải chi tiết.</p>
              )}
            </div>
          ) : null}
        </div>
      ) : null}
    </article>
  );
});

export function ExamRunner({
  exam,
  mode,
  initialDraft,
  theme,
  onToggleTheme,
  onSaveDraft,
  onSubmitAttempt,
  onExit,
}: ExamRunnerProps) {
  const [answers, setAnswers] = useState<Record<string, QuestionAnswerValue>>(
    initialDraft.answers || {}
  );
  const [flaggedSet, setFlaggedSet] = useState<Set<string>>(
    () => new Set(initialDraft.flaggedIds || [])
  );
  const [currentIndex, setCurrentIndex] = useState(initialDraft.currentIndex || 0);
  const [layoutMode, setLayoutMode] = useState<'all' | 'single'>(() => loadRunnerLayout());
  const [fontScale, setFontScale] = useState<'sm' | 'md' | 'lg'>(() => loadFontScale());
  const [paletteFilter, setPaletteFilter] = useState<'all' | 'unanswered' | 'flagged'>('all');
  const [reviewFlaggedOnly, setReviewFlaggedOnly] = useState(false);
  const [revealedIds, setRevealedIds] = useState<Set<string>>(() => new Set());
  const [mobilePaletteOpen, setMobilePaletteOpen] = useState(false);
  const [confirmSubmitOpen, setConfirmSubmitOpen] = useState(false);
  const [confirmExitOpen, setConfirmExitOpen] = useState(false);
  const [animDirection, setAnimDirection] = useState<'next' | 'prev' | null>(null);

  const remainingRef = useRef(initialDraft.remainingSeconds);
  const submittedRef = useRef(false);

  const orderedQuestions = useMemo(() => {
    const map = new Map(exam.questions.map((q) => [q.id, q]));
    const ordered = initialDraft.questionOrder
      .map((id) => map.get(id))
      .filter((x): x is ExamQuestion => Boolean(x));
    return ordered.length > 0 ? ordered : exam.questions;
  }, [exam.questions, initialDraft.questionOrder]);

  // Persist draft smoothly via debounced write so clicks never stall
  useEffect(() => {
    const t = window.setTimeout(() => {
      if (submittedRef.current) return;
      onSaveDraft({
        ...initialDraft,
        answers,
        flaggedIds: Array.from(flaggedSet),
        remainingSeconds: remainingRef.current,
        currentIndex,
      });
    }, 180);
    return () => window.clearTimeout(t);
  }, [answers, flaggedSet, currentIndex, initialDraft, onSaveDraft]);

  const isQuestionAnswered = useCallback(
    (q: ExamQuestion): boolean => {
      const a = answers[q.id];
      if (!a) return false;
      if (a.type === 'mcq') return Boolean(a.value);
      if (a.type === 'multi_mcq') return a.value.length > 0;
      if (a.type === 'true_false') return Object.keys(a.value).length > 0;
      return a.value.trim().length > 0;
    },
    [answers]
  );

  const answeredCount = useMemo(() => {
    let count = 0;
    for (const q of orderedQuestions) {
      if (isQuestionAnswered(q)) count++;
    }
    return count;
  }, [orderedQuestions, isQuestionAnswered]);

  const unansweredCount = orderedQuestions.length - answeredCount;
  const progressRatio = orderedQuestions.length > 0 ? answeredCount / orderedQuestions.length : 0;

  const finalizeSubmit = useCallback(() => {
    if (submittedRef.current) return;
    submittedRef.current = true;
    const elapsed =
      mode === 'practice'
        ? Math.max(1, remainingRef.current)
        : Math.max(1, exam.settings.durationMinutes * 60 - remainingRef.current);

    onSubmitAttempt({
      answers,
      flaggedIds: Array.from(flaggedSet),
      durationSeconds: elapsed,
      orderedQuestions,
    });
  }, [answers, exam.settings.durationMinutes, flaggedSet, mode, onSubmitAttempt, orderedQuestions]);

  const handleSelectMcq = useCallback((questionId: string, originalLabel: string) => {
    setAnswers((prev) => ({
      ...prev,
      [questionId]: { type: 'mcq', value: originalLabel },
    }));
  }, []);

  const handleToggleMultiMcq = useCallback((questionId: string, originalLabel: string) => {
    setAnswers((prev) => {
      const existing = prev[questionId];
      const current = existing?.type === 'multi_mcq' ? [...existing.value] : [];
      const next = current.includes(originalLabel)
        ? current.filter((lbl) => lbl !== originalLabel)
        : [...current, originalLabel].sort((a, b) => a.localeCompare(b));
      return {
        ...prev,
        [questionId]: { type: 'multi_mcq', value: next },
      };
    });
  }, []);

  const handleSelectTf = useCallback((questionId: string, itemLabel: string, value: boolean) => {
    setAnswers((prev) => {
      const existing = prev[questionId];
      const map = existing?.type === 'true_false' ? { ...existing.value } : {};
      map[itemLabel] = value;
      return { ...prev, [questionId]: { type: 'true_false', value: map } };
    });
  }, []);

  const handleChangeShort = useCallback((questionId: string, value: string) => {
    setAnswers((prev) => ({
      ...prev,
      [questionId]: { type: 'short_answer', value },
    }));
  }, []);

  const handleToggleFlag = useCallback((questionId: string) => {
    setFlaggedSet((prev) => {
      const next = new Set(prev);
      if (next.has(questionId)) next.delete(questionId);
      else next.add(questionId);
      return next;
    });
  }, []);

  const handleToggleReveal = useCallback((questionId: string) => {
    setRevealedIds((prev) => {
      const next = new Set(prev);
      if (next.has(questionId)) next.delete(questionId);
      else next.add(questionId);
      return next;
    });
  }, []);

  const flaggedEntries = useMemo(
    () =>
      orderedQuestions
        .map((q, idx) => ({ q, idx }))
        .filter(({ q }) => flaggedSet.has(q.id)),
    [orderedQuestions, flaggedSet]
  );

  const handleEnterFlaggedReview = useCallback(() => {
    if (flaggedEntries.length === 0) {
      setPaletteFilter('flagged');
      setMobilePaletteOpen(true);
      return;
    }
    setReviewFlaggedOnly(true);
    setPaletteFilter('flagged');
    setMobilePaletteOpen(false);
    const first = flaggedEntries[0];
    setAnimDirection(first.idx >= currentIndex ? 'next' : 'prev');
    setCurrentIndex(first.idx);
    if (layoutMode === 'all') {
      requestAnimationFrame(() => {
        window.scrollTo({ top: 0, behavior: 'smooth' });
      });
    }
  }, [currentIndex, flaggedEntries, layoutMode]);

  const handleExitFlaggedReview = useCallback(() => {
    setReviewFlaggedOnly(false);
    setPaletteFilter('all');
  }, []);

  const handleToggleFlaggedReview = useCallback(() => {
    if (reviewFlaggedOnly) {
      handleExitFlaggedReview();
    } else {
      handleEnterFlaggedReview();
    }
  }, [handleEnterFlaggedReview, handleExitFlaggedReview, reviewFlaggedOnly]);

  const handleJump = useCallback(
    (index: number, questionId: string) => {
      setAnimDirection(index >= currentIndex ? 'next' : 'prev');
      setCurrentIndex(index);
      setMobilePaletteOpen(false);
      if (layoutMode === 'all') {
        requestAnimationFrame(() => {
          document
            .getElementById(`exam-q-${questionId}`)
            ?.scrollIntoView({ behavior: 'smooth', block: 'center' });
        });
      }
    },
    [currentIndex, layoutMode]
  );

  const handleSwitchLayout = (next: 'all' | 'single') => {
    setLayoutMode(next);
    saveRunnerLayout(next);
  };

  const handleFontScale = (next: 'sm' | 'md' | 'lg') => {
    setFontScale(next);
    saveFontScale(next);
  };

  // Fast keyboard shortcuts (A/B/C/D or 1-4, Arrows, F)
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (confirmSubmitOpen || confirmExitOpen) return;
      const target = e.target as HTMLElement | null;
      const tag = target?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;

      const currentQ = orderedQuestions[currentIndex];
      if (!currentQ) return;

      const navList =
        reviewFlaggedOnly && flaggedEntries.length > 0 ? flaggedEntries : null;

      if (e.key === 'ArrowRight') {
        e.preventDefault();
        if (navList) {
          const pos = navList.findIndex((item) => item.idx === currentIndex);
          const nextItem = navList[pos >= 0 && pos < navList.length - 1 ? pos + 1 : 0];
          if (nextItem) handleJump(nextItem.idx, nextItem.q.id);
        } else if (currentIndex < orderedQuestions.length - 1) {
          handleJump(currentIndex + 1, orderedQuestions[currentIndex + 1].id);
        }
      } else if (e.key === 'ArrowLeft') {
        e.preventDefault();
        if (navList) {
          const pos = navList.findIndex((item) => item.idx === currentIndex);
          const prevItem = navList[pos > 0 ? pos - 1 : navList.length - 1];
          if (prevItem) handleJump(prevItem.idx, prevItem.q.id);
        } else if (currentIndex > 0) {
          handleJump(currentIndex - 1, orderedQuestions[currentIndex - 1].id);
        }
      } else if (e.key.toLowerCase() === 'f') {
        e.preventDefault();
        handleToggleFlag(currentQ.id);
      } else if (currentQ.type === 'mcq' || currentQ.type === 'multi_mcq') {
        const keyMap: Record<string, number> = {
          a: 0,
          '1': 0,
          b: 1,
          '2': 1,
          c: 2,
          '3': 2,
          d: 3,
          '4': 3,
          e: 4,
          '5': 4,
          f: 5,
          '6': 5,
          g: 6,
          '7': 6,
          h: 7,
          '8': 7,
        };
        const optIdx = keyMap[e.key.toLowerCase()];
        if (optIdx !== undefined) {
          const order =
            initialDraft.optionOrders[currentQ.id] || currentQ.options.map((o) => o.label);
          const originalLabel = order[optIdx];
          if (originalLabel) {
            if (currentQ.type === 'multi_mcq') {
              handleToggleMultiMcq(currentQ.id, originalLabel);
            } else {
              handleSelectMcq(currentQ.id, originalLabel);
            }
          }
        }
      }
    };

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [
    confirmExitOpen,
    confirmSubmitOpen,
    currentIndex,
    flaggedEntries,
    handleJump,
    handleSelectMcq,
    handleToggleFlag,
    handleToggleMultiMcq,
    initialDraft.optionOrders,
    orderedQuestions,
    reviewFlaggedOnly,
  ]);

  const practiceStatuses = useMemo(() => {
    const map: Record<string, 'correct' | 'wrong' | null> = {};
    if (mode !== 'practice') return map;
    for (const q of orderedQuestions) {
      if (!revealedIds.has(q.id)) {
        map[q.id] = null;
        continue;
      }
      const a = answers[q.id];
      if (!a) {
        map[q.id] = null;
      } else if (q.type === 'mcq' && a.type === 'mcq' && q.correctOption) {
        map[q.id] = a.value === q.correctOption ? 'correct' : 'wrong';
      } else if (
        q.type === 'multi_mcq' &&
        a.type === 'multi_mcq' &&
        q.correctOptions &&
        q.correctOptions.length > 0 &&
        a.value.length > 0
      ) {
        const picked = Array.from(new Set(a.value)).sort((x, y) => x.localeCompare(y));
        const expected = Array.from(new Set(q.correctOptions)).sort((x, y) => x.localeCompare(y));
        const exact =
          picked.length === expected.length && picked.every((lbl, i) => lbl === expected[i]);
        map[q.id] = exact ? 'correct' : 'wrong';
      } else {
        map[q.id] = null;
      }
    }
    return map;
  }, [answers, mode, orderedQuestions, revealedIds]);

  const filteredPalette = useMemo(() => {
    return orderedQuestions
      .map((q, idx) => ({ q, idx }))
      .filter(({ q }) => {
        if (paletteFilter === 'unanswered') return !isQuestionAnswered(q);
        if (paletteFilter === 'flagged') return flaggedSet.has(q.id);
        return true;
      });
  }, [flaggedSet, isQuestionAnswered, orderedQuestions, paletteFilter]);

  const visibleQuestionEntries = useMemo(() => {
    if (reviewFlaggedOnly) return flaggedEntries;
    return orderedQuestions.map((q, idx) => ({ q, idx }));
  }, [flaggedEntries, orderedQuestions, reviewFlaggedOnly]);

  const activeFlaggedPos = useMemo(
    () => flaggedEntries.findIndex((item) => item.idx === currentIndex),
    [currentIndex, flaggedEntries]
  );

  const groupPassageImagesMap = useMemo(() => {
    const map = new Map<string, string[]>();
    for (const q of exam.questions) {
      if (q.groupId && Array.isArray(q.passageImages) && q.passageImages.length > 0 && !map.has(q.groupId)) {
        map.set(q.groupId, q.passageImages);
      }
    }
    return map;
  }, [exam.questions]);

  const activeQuestion = orderedQuestions[currentIndex];

  const paletteContent = (
    <div className="flex flex-col h-full">
      <div className="flex items-center justify-between gap-2">
        <h2 className="text-sm font-bold text-[var(--text-primary)]">Phiếu câu hỏi</h2>
        <span className="text-xs font-mono font-semibold text-[var(--accent)] tabular-nums">
          {answeredCount}/{orderedQuestions.length}
        </span>
      </div>

      {/* Filter segmented control */}
      <div className="mt-3 flex items-center gap-1 p-1 bg-[var(--bg-subtle)] rounded-[10px]">
        {(
          [
            { id: 'all', label: 'Tất cả' },
            { id: 'unanswered', label: 'Chưa làm' },
            { id: 'flagged', label: `Cờ (${flaggedSet.size})` },
          ] as const
        ).map((tab) => (
          <button
            key={tab.id}
            type="button"
            onClick={() => setPaletteFilter(tab.id)}
            className={`flex-1 py-1.5 text-xs font-semibold rounded-[8px] transition-colors whitespace-nowrap ${
              paletteFilter === tab.id
                ? 'bg-[var(--bg-surface)] text-[var(--text-primary)] shadow-sm'
                : 'text-[var(--text-muted)] hover:text-[var(--text-primary)]'
            }`}
          >
            {tab.label}
          </button>
        ))}
      </div>

      {/* Grid of cells */}
      <div className="mt-4 grid grid-cols-5 gap-2 max-h-[340px] lg:max-h-[calc(100dvh-340px)] smooth-scroll-pane pr-1 pb-1">
        {filteredPalette.length === 0 ? (
          <p className="col-span-5 py-6 text-center text-xs text-[var(--text-muted)]">
            Không có câu nào trong mục này.
          </p>
        ) : (
          filteredPalette.map(({ q, idx }) => (
            <PaletteCell
              key={q.id}
              index={idx}
              questionId={q.id}
              isAnswered={isQuestionAnswered(q)}
              isFlagged={flaggedSet.has(q.id)}
              isCurrent={idx === currentIndex}
              practiceStatus={practiceStatuses[q.id]}
              onJump={handleJump}
            />
          ))
        )}
      </div>

      {/* Legend */}
      <div className="mt-4 pt-3 border-t border-[var(--border-hairline)] grid grid-cols-2 gap-y-2 gap-x-3 text-[11px] text-[var(--text-muted)]">
        <div className="flex items-center gap-1.5">
          <span className="w-3 h-3 rounded bg-[var(--accent)] shrink-0" />
          <span>Đã trả lời ({answeredCount})</span>
        </div>
        <div className="flex items-center gap-1.5">
          <span className="w-3 h-3 rounded bg-[var(--bg-surface)] border border-[var(--border-strong)] shrink-0" />
          <span>Chưa làm ({unansweredCount})</span>
        </div>
        <div className="flex items-center gap-1.5">
          <span className="w-3 h-3 rounded bg-[var(--amber-soft)] border border-[var(--amber)]/50 shrink-0" />
          <span>Đánh dấu ({flaggedSet.size})</span>
        </div>
      </div>

      <button
        type="button"
        onClick={() => setConfirmSubmitOpen(true)}
        className="mt-5 w-full inline-flex items-center justify-center gap-2 py-2.5 px-4 text-sm font-semibold text-[var(--accent-fg)] bg-[var(--accent)] rounded-[10px] hover:bg-[var(--accent-hover)] active:scale-[0.98] transition-[background-color,transform]"
      >
        <Send className="w-4 h-4" />
        Nộp bài
      </button>

      <p className="mt-3 text-[11px] text-[var(--text-muted)] leading-relaxed text-center hidden lg:block">
        Phím tắt: A–H chọn đáp án · ←/→ chuyển câu · F cắm cờ
      </p>
    </div>
  );

  return (
    <div className="min-h-dvh flex flex-col">
      {/* Focused sticky exam top bar */}
      <header className="sticky top-0 z-30 bg-[var(--bg-surface)]/95 backdrop-blur-md border-b border-[var(--border-hairline)]">
        <div className="max-w-[1360px] h-12 sm:h-16 mx-auto px-2.5 sm:px-6 flex items-center justify-between gap-2 sm:gap-4">
          <div className="flex items-center gap-2 sm:gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setConfirmExitOpen(true)}
              aria-label="Thoát phòng thi"
              className="p-1.5 sm:p-2 text-[var(--text-secondary)] bg-[var(--bg-subtle)] border border-[var(--border-hairline)] rounded-[8px] sm:rounded-[10px] hover:bg-[var(--bg-hover)] transition-colors shrink-0"
            >
              <ArrowLeft className="w-4 h-4" />
            </button>
            <div className="min-w-0">
              <h1 className="text-[13px] sm:text-base font-bold text-[var(--text-primary)] truncate">
                {exam.title}
              </h1>
              <p className="text-xs text-[var(--text-muted)] tabular-nums hidden sm:block">
                {mode === 'practice' ? 'Luyện tập' : 'Thi thật'} · Đã làm {answeredCount}/
                {orderedQuestions.length} câu
                {flaggedSet.size > 0 ? ` · ${flaggedSet.size} cờ` : ''}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-1.5 sm:gap-2.5 shrink-0">
            <ExamTimer
              initialSeconds={initialDraft.remainingSeconds}
              mode={mode}
              remainingRef={remainingRef}
              onTimeUp={finalizeSubmit}
            />

            <ThemeToggle theme={theme} onToggle={onToggleTheme} />

            <button
              type="button"
              onClick={() => setMobilePaletteOpen(true)}
              className="lg:hidden inline-flex items-center gap-1 px-2 py-1 sm:px-3 sm:py-1.5 text-[11px] sm:text-xs font-semibold text-[var(--text-primary)] bg-[var(--bg-subtle)] border border-[var(--border-hairline)] rounded-[8px] sm:rounded-[10px]"
            >
              <ListChecks className="w-3.5 h-3.5 sm:w-4 sm:h-4" />
              <span className="font-mono tabular-nums">
                {answeredCount}/{orderedQuestions.length}
              </span>
            </button>

            <button
              type="button"
              onClick={() => setConfirmSubmitOpen(true)}
              className="hidden sm:inline-flex items-center gap-1.5 px-4 py-2 text-sm font-semibold text-[var(--accent-fg)] bg-[var(--accent)] rounded-[10px] hover:bg-[var(--accent-hover)] active:scale-[0.98] transition-[background-color,transform] whitespace-nowrap shrink-0"
            >
              Nộp bài
            </button>
          </div>
        </div>

        {/* GPU-composited progress bar */}
        <div className="h-[3px] w-full bg-[var(--bg-subtle)] overflow-hidden">
          <div
            className="h-full w-full bg-[var(--accent)] origin-left transition-transform duration-200 ease-out"
            style={{ transform: `scaleX(${progressRatio})` }}
          />
        </div>
      </header>

      {/* Main split workspace */}
      <div className="max-w-[1360px] w-full mx-auto px-2.5 sm:px-6 pt-3 sm:pt-5 pb-24 lg:pb-16 flex-1 grid grid-cols-1 lg:grid-cols-12 gap-3 lg:gap-6 items-start">
        {/* Main Question Area */}
        <main className="lg:col-span-9 flex flex-col gap-3 sm:gap-4 min-w-0">
          {/* Toolbar: view switcher, flagged review toggle & font size */}
          <div className="flex flex-wrap items-center justify-between gap-2 sm:gap-3">
            <div className="flex flex-wrap items-center gap-1.5 sm:gap-2">
              <div className="flex items-center gap-0.5 sm:gap-1 p-0.5 sm:p-1 bg-[var(--bg-subtle)] border border-[var(--border-hairline)] rounded-[9px] sm:rounded-[10px]">
                <button
                  type="button"
                  onClick={() => handleSwitchLayout('all')}
                  className={`inline-flex items-center gap-1 sm:gap-1.5 px-2.5 py-1 sm:px-3 sm:py-1.5 text-[11px] sm:text-xs font-semibold rounded-[7px] sm:rounded-[8px] transition-colors whitespace-nowrap ${
                    layoutMode === 'all'
                      ? 'bg-[var(--bg-surface)] text-[var(--text-primary)] shadow-sm'
                      : 'text-[var(--text-muted)] hover:text-[var(--text-primary)]'
                  }`}
                >
                  <LayoutList className="w-3 h-3 sm:w-3.5 sm:h-3.5" />
                  Tất cả
                </button>
                <button
                  type="button"
                  onClick={() => handleSwitchLayout('single')}
                  className={`inline-flex items-center gap-1 sm:gap-1.5 px-2.5 py-1 sm:px-3 sm:py-1.5 text-[11px] sm:text-xs font-semibold rounded-[7px] sm:rounded-[8px] transition-colors whitespace-nowrap ${
                    layoutMode === 'single'
                      ? 'bg-[var(--bg-surface)] text-[var(--text-primary)] shadow-sm'
                      : 'text-[var(--text-muted)] hover:text-[var(--text-primary)]'
                  }`}
                >
                  <Grid2x2 className="w-3 h-3 sm:w-3.5 sm:h-3.5" />
                  Từng câu
                </button>
              </div>

              <button
                type="button"
                onClick={handleToggleFlaggedReview}
                className={`inline-flex items-center gap-1 sm:gap-1.5 px-2.5 py-1.5 sm:px-3 sm:py-2 text-[11px] sm:text-xs font-semibold rounded-[9px] sm:rounded-[10px] border transition-colors whitespace-nowrap tabular-nums ${
                  reviewFlaggedOnly
                    ? 'bg-amber-500 border-amber-500 text-white shadow-sm'
                    : flaggedSet.size > 0
                      ? 'bg-[var(--amber-soft)] border-[var(--amber)]/45 text-[var(--amber)] hover:opacity-90'
                      : 'bg-[var(--bg-surface)] border-[var(--border-hairline)] text-[var(--text-muted)] hover:text-[var(--amber)]'
                }`}
              >
                <Flag
                  className={`w-3 h-3 sm:w-3.5 sm:h-3.5 ${
                    reviewFlaggedOnly || flaggedSet.size > 0 ? 'fill-current' : ''
                  }`}
                />
                <span>
                  Xem lại cờ ({flaggedSet.size})
                </span>
              </button>
            </div>

            <div className="flex items-center gap-1 text-[11px] sm:text-xs font-semibold text-[var(--text-secondary)]">
              <span className="mr-0.5 text-[var(--text-muted)] hidden sm:inline">Cỡ chữ:</span>
              {(
                [
                  { id: 'sm', label: 'A-' },
                  { id: 'md', label: 'A' },
                  { id: 'lg', label: 'A+' },
                ] as const
              ).map((s) => (
                <button
                  key={s.id}
                  type="button"
                  onClick={() => handleFontScale(s.id)}
                  className={`w-7 h-7 sm:w-8 sm:h-8 rounded-[7px] sm:rounded-[8px] border transition-colors ${
                    fontScale === s.id
                      ? 'bg-[var(--accent-soft)] border-[var(--accent)] text-[var(--accent)]'
                      : 'bg-[var(--bg-surface)] border-[var(--border-hairline)] text-[var(--text-muted)] hover:text-[var(--text-primary)]'
                  }`}
                >
                  {s.label}
                </button>
              ))}
            </div>
          </div>

          {/* Active flagged-review banner */}
          {reviewFlaggedOnly ? (
            <div className="flex flex-wrap items-center justify-between gap-2 px-3 py-2 sm:px-4 sm:py-2.5 rounded-[10px] bg-[var(--amber-soft)] border border-[var(--amber)]/40 text-xs">
              <span className="inline-flex items-center gap-1.5 font-semibold text-[var(--amber)]">
                <Flag className="w-3.5 h-3.5 fill-current shrink-0" />
                {flaggedEntries.length > 0
                  ? `Đang xem lại ${flaggedEntries.length} câu đã đánh dấu cờ`
                  : 'Bạn đã bỏ cờ hết các câu đánh dấu'}
              </span>
              <button
                type="button"
                onClick={handleExitFlaggedReview}
                className="px-2.5 py-1 rounded-[7px] bg-[var(--bg-surface)] border border-[var(--amber)]/35 text-[var(--text-primary)] font-semibold hover:bg-[var(--bg-subtle)] transition-colors whitespace-nowrap"
              >
                Xem lại tất cả
              </button>
            </div>
          ) : null}

          {layoutMode === 'all' ? (
            <div className="space-y-3 sm:space-y-4">
              {visibleQuestionEntries.length === 0 ? (
                <div className="jf-card p-6 text-center">
                  <p className="text-sm font-semibold text-[var(--text-primary)]">
                    Không còn câu nào được đánh dấu cờ.
                  </p>
                  <button
                    type="button"
                    onClick={handleExitFlaggedReview}
                    className="mt-3 px-4 py-2 text-xs font-semibold text-[var(--accent-fg)] bg-[var(--accent)] rounded-[10px] hover:bg-[var(--accent-hover)] transition-colors"
                  >
                    Quay lại tất cả câu hỏi
                  </button>
                </div>
              ) : (
                visibleQuestionEntries.map(({ q, idx }, listIdx) => {
                  const prevQ = listIdx > 0 ? visibleQuestionEntries[listIdx - 1].q : undefined;
                  const showSectionHeader =
                    !reviewFlaggedOnly && q.section && q.section !== prevQ?.section;
                  const isNewGroup =
                    !reviewFlaggedOnly &&
                    Boolean(
                      (q.groupId && q.groupId !== prevQ?.groupId) ||
                        (!q.groupId && q.passage && q.passage !== prevQ?.passage)
                    );
                  const passageImages =
                    (q.passageImages && q.passageImages.length > 0
                      ? q.passageImages
                      : q.groupId
                        ? groupPassageImagesMap.get(q.groupId)
                        : undefined) || [];
                  const showPassageCard =
                    isNewGroup && Boolean(q.passage?.trim() || passageImages.length > 0);

                  return (
                    <div key={q.id}>
                      {showSectionHeader ? (
                        <h2 className="mb-2 sm:mb-2.5 mt-2 sm:mt-3 text-xs sm:text-sm font-extrabold text-[var(--accent)] px-1 tracking-tight">
                          {q.section}
                        </h2>
                      ) : null}
                      {showPassageCard ? (
                        <div className="mb-2.5 sm:mb-3.5 p-3.5 sm:p-5 rounded-[12px] bg-[var(--accent-soft)]/45 border border-[var(--accent)]/25 space-y-2.5">
                          <div className="flex items-center gap-1.5 text-[11px] font-bold text-[var(--accent)]">
                            <BookOpen className="w-3.5 h-3.5 shrink-0" />
                            <span>Bài đọc / Ngữ liệu</span>
                          </div>
                          {q.passage?.trim() ? (
                            <p className="text-[13px] sm:text-[14.5px] text-[var(--text-primary)] leading-relaxed whitespace-pre-line">
                              {q.passage}
                            </p>
                          ) : null}
                          {passageImages.length > 0 ? (
                            <div
                              className={`grid gap-2 sm:gap-3 ${
                                passageImages.length > 1 ? 'grid-cols-1 sm:grid-cols-2' : 'grid-cols-1'
                              }`}
                            >
                              {passageImages.map((src, imgIdx) => (
                                <img
                                  key={`${q.id}-pimg-${imgIdx}`}
                                  src={src}
                                  alt={`Hình bài đọc (${imgIdx + 1})`}
                                  referrerPolicy="no-referrer"
                                  className="max-h-60 sm:max-h-72 w-auto max-w-full rounded-[10px] border border-[var(--border-hairline)] object-contain bg-white p-1"
                                />
                              ))}
                            </div>
                          ) : null}
                        </div>
                      ) : null}
                      <QuestionCard
                        question={q}
                        displayIndex={idx}
                        optionOrder={
                          initialDraft.optionOrders[q.id] || q.options.map((o) => o.label)
                        }
                        answer={answers[q.id]}
                        isFlagged={flaggedSet.has(q.id)}
                        isActive={idx === currentIndex}
                        mode={mode}
                        allowInstantCheck={exam.settings.allowInstantCheck}
                        revealed={revealedIds.has(q.id)}
                        fontScale={fontScale}
                        onSelectMcq={handleSelectMcq}
                        onToggleMultiMcq={handleToggleMultiMcq}
                        onSelectTf={handleSelectTf}
                        onChangeShort={handleChangeShort}
                        onToggleFlag={handleToggleFlag}
                        onToggleReveal={handleToggleReveal}
                        onFocusCard={setCurrentIndex}
                      />
                    </div>
                  );
                })
              )}

              {!reviewFlaggedOnly ? (
                <div className="pt-3 sm:pt-4 flex flex-wrap items-center justify-center gap-2.5">
                  {flaggedSet.size > 0 ? (
                    <button
                      type="button"
                      onClick={handleEnterFlaggedReview}
                      className="inline-flex items-center gap-1.5 px-5 py-2.5 sm:py-3 text-xs sm:text-sm font-bold text-[var(--amber)] bg-[var(--amber-soft)] border border-[var(--amber)]/45 rounded-[10px] sm:rounded-[12px] hover:opacity-90 transition-opacity"
                    >
                      <Flag className="w-4 h-4 fill-current" />
                      Xem lại {flaggedSet.size} câu cờ
                    </button>
                  ) : null}
                  <button
                    type="button"
                    onClick={() => setConfirmSubmitOpen(true)}
                    className="inline-flex items-center gap-2 px-6 sm:px-8 py-2.5 sm:py-3 text-xs sm:text-sm font-bold text-[var(--accent-fg)] bg-[var(--accent)] rounded-[10px] sm:rounded-[12px] hover:bg-[var(--accent-hover)] active:scale-[0.98] transition-[background-color,transform]"
                  >
                    <Send className="w-4 h-4" />
                    Hoàn thành &amp; Nộp bài
                  </button>
                </div>
              ) : null}
            </div>
          ) : reviewFlaggedOnly && flaggedEntries.length === 0 ? (
            <div className="jf-card p-6 text-center">
              <p className="text-sm font-semibold text-[var(--text-primary)]">
                Không còn câu nào được đánh dấu cờ.
              </p>
              <button
                type="button"
                onClick={handleExitFlaggedReview}
                className="mt-3 px-4 py-2 text-xs font-semibold text-[var(--accent-fg)] bg-[var(--accent)] rounded-[10px] hover:bg-[var(--accent-hover)] transition-colors"
              >
                Quay lại tất cả câu hỏi
              </button>
            </div>
          ) : activeQuestion ? (
            <div className="space-y-3 sm:space-y-4">
              {activeQuestion.section ? (
                <p className="text-[11px] sm:text-xs font-extrabold text-[var(--accent)] px-1 tracking-tight">
                  {activeQuestion.section}
                </p>
              ) : null}
              {(() => {
                const pImgs =
                  (activeQuestion.passageImages && activeQuestion.passageImages.length > 0
                    ? activeQuestion.passageImages
                    : activeQuestion.groupId
                      ? groupPassageImagesMap.get(activeQuestion.groupId)
                      : undefined) || [];
                if (!activeQuestion.passage?.trim() && pImgs.length === 0) return null;
                return (
                  <div className="p-3.5 sm:p-4 rounded-[12px] bg-[var(--accent-soft)]/45 border border-[var(--accent)]/25 space-y-2 max-h-[42dvh] overflow-y-auto">
                    <div className="flex items-center gap-1.5 text-[11px] font-bold text-[var(--accent)]">
                      <BookOpen className="w-3.5 h-3.5 shrink-0" />
                      <span>Bài đọc / Ngữ liệu</span>
                    </div>
                    {activeQuestion.passage?.trim() ? (
                      <p className="text-[13px] sm:text-[14px] text-[var(--text-primary)] leading-relaxed whitespace-pre-line">
                        {activeQuestion.passage}
                      </p>
                    ) : null}
                    {pImgs.length > 0 ? (
                      <div
                        className={`grid gap-2 ${
                          pImgs.length > 1 ? 'grid-cols-1 sm:grid-cols-2' : 'grid-cols-1'
                        }`}
                      >
                        {pImgs.map((src, imgIdx) => (
                          <img
                            key={`${activeQuestion.id}-spimg-${imgIdx}`}
                            src={src}
                            alt={`Hình bài đọc (${imgIdx + 1})`}
                            referrerPolicy="no-referrer"
                            className="max-h-56 w-auto max-w-full rounded-[10px] border border-[var(--border-hairline)] object-contain bg-white p-1"
                          />
                        ))}
                      </div>
                    ) : null}
                  </div>
                );
              })()}
              <QuestionCard
                key={activeQuestion.id}
                question={activeQuestion}
                displayIndex={currentIndex}
                optionOrder={
                  initialDraft.optionOrders[activeQuestion.id] ||
                  activeQuestion.options.map((o) => o.label)
                }
                answer={answers[activeQuestion.id]}
                isFlagged={flaggedSet.has(activeQuestion.id)}
                isActive
                mode={mode}
                allowInstantCheck={exam.settings.allowInstantCheck}
                revealed={revealedIds.has(activeQuestion.id)}
                fontScale={fontScale}
                animDirection={animDirection}
                onSelectMcq={handleSelectMcq}
                onToggleMultiMcq={handleToggleMultiMcq}
                onSelectTf={handleSelectTf}
                onChangeShort={handleChangeShort}
                onToggleFlag={handleToggleFlag}
                onToggleReveal={handleToggleReveal}
                onFocusCard={setCurrentIndex}
              />

              {/* Prev / Next Navigation (respects flagged-review mode!) */}
              {(() => {
                const inFlagNav = reviewFlaggedOnly && flaggedEntries.length > 0;
                const pos = inFlagNav ? (activeFlaggedPos >= 0 ? activeFlaggedPos : 0) : currentIndex;
                const total = inFlagNav ? flaggedEntries.length : orderedQuestions.length;
                const canPrev = pos > 0;
                const canNext = pos < total - 1;

                const goPrev = () => {
                  if (!canPrev) return;
                  if (inFlagNav) {
                    const target = flaggedEntries[pos - 1];
                    handleJump(target.idx, target.q.id);
                  } else {
                    handleJump(currentIndex - 1, orderedQuestions[currentIndex - 1].id);
                  }
                };

                const goNext = () => {
                  if (!canNext) return;
                  if (inFlagNav) {
                    const target = flaggedEntries[pos + 1];
                    handleJump(target.idx, target.q.id);
                  } else {
                    handleJump(currentIndex + 1, orderedQuestions[currentIndex + 1].id);
                  }
                };

                return (
                  <div className="flex items-center justify-between gap-2 sm:gap-3 pt-0.5 sm:pt-1">
                    <button
                      type="button"
                      disabled={!canPrev}
                      onClick={goPrev}
                      className="inline-flex items-center gap-1 sm:gap-1.5 px-3 py-2 sm:px-4 sm:py-2.5 text-xs sm:text-sm font-semibold text-[var(--text-primary)] bg-[var(--bg-surface)] border border-[var(--border-hairline)] rounded-[9px] sm:rounded-[10px] hover:bg-[var(--bg-subtle)] disabled:opacity-40 disabled:cursor-not-allowed transition-colors"
                    >
                      <ChevronLeft className="w-4 h-4" />
                      {inFlagNav ? 'Cờ trước' : 'Câu trước'}
                    </button>

                    <span className="text-[11px] sm:text-xs font-mono font-semibold text-[var(--text-muted)] tabular-nums">
                      {inFlagNav ? `Cờ ${pos + 1} / ${total}` : `${pos + 1} / ${total}`}
                    </span>

                    {canNext ? (
                      <button
                        type="button"
                        onClick={goNext}
                        className="inline-flex items-center gap-1 sm:gap-1.5 px-3 py-2 sm:px-4 sm:py-2.5 text-xs sm:text-sm font-semibold text-[var(--accent-fg)] bg-[var(--accent)] rounded-[9px] sm:rounded-[10px] hover:bg-[var(--accent-hover)] active:scale-[0.98] transition-[background-color,transform]"
                      >
                        {inFlagNav ? 'Cờ tiếp' : 'Câu tiếp'}
                        <ChevronRight className="w-4 h-4" />
                      </button>
                    ) : (
                      <button
                        type="button"
                        onClick={() => setConfirmSubmitOpen(true)}
                        className="inline-flex items-center gap-1 sm:gap-1.5 px-3 py-2 sm:px-4 sm:py-2.5 text-xs sm:text-sm font-semibold text-white bg-emerald-600 rounded-[9px] sm:rounded-[10px] hover:bg-emerald-700 active:scale-[0.98] transition-[background-color,transform]"
                      >
                        <Send className="w-3.5 h-3.5 sm:w-4 sm:h-4" />
                        Nộp bài
                      </button>
                    )}
                  </div>
                );
              })()}
            </div>
          ) : null}
        </main>

        {/* Right Sticky Answer Palette (Desktop) */}
        <aside className="hidden lg:block lg:col-span-3 sticky top-20">
          <div className="jf-card p-5">{paletteContent}</div>
        </aside>
      </div>

      {/* Compact Sticky Mobile Bottom Bar */}
      <div className="lg:hidden fixed inset-x-0 bottom-0 z-30 bg-[var(--bg-surface)]/95 backdrop-blur-md border-t border-[var(--border-hairline)] px-2.5 pt-2 pb-[max(0.5rem,env(safe-area-inset-bottom))]">
        <div className="flex items-center gap-2 max-w-lg mx-auto">
          <button
            type="button"
            onClick={() => {
              setPaletteFilter('all');
              setMobilePaletteOpen(true);
            }}
            className="flex-1 inline-flex items-center justify-center gap-1.5 h-9 px-2.5 rounded-[9px] bg-[var(--bg-subtle)] border border-[var(--border-hairline)] text-xs font-semibold text-[var(--text-primary)] tabular-nums"
          >
            <ListChecks className="w-3.5 h-3.5 shrink-0" />
            <span>
              {answeredCount}/{orderedQuestions.length}
            </span>
          </button>

          <button
            type="button"
            onClick={handleToggleFlaggedReview}
            className={`flex-1 inline-flex items-center justify-center gap-1.5 h-9 px-2.5 rounded-[9px] border text-xs font-semibold tabular-nums transition-colors ${
              reviewFlaggedOnly
                ? 'bg-amber-500 border-amber-500 text-white'
                : flaggedSet.size > 0
                  ? 'bg-[var(--amber-soft)] border-[var(--amber)]/45 text-[var(--amber)]'
                  : 'bg-[var(--bg-subtle)] border-[var(--border-hairline)] text-[var(--text-muted)]'
            }`}
          >
            <Flag
              className={`w-3.5 h-3.5 shrink-0 ${
                reviewFlaggedOnly || flaggedSet.size > 0 ? 'fill-current' : ''
              }`}
            />
            <span>Cờ ({flaggedSet.size})</span>
          </button>

          <button
            type="button"
            onClick={() => setConfirmSubmitOpen(true)}
            className="flex-1 inline-flex items-center justify-center gap-1.5 h-9 px-3 rounded-[9px] bg-[var(--accent)] text-[var(--accent-fg)] text-xs font-bold active:scale-[0.98] transition-transform"
          >
            <Send className="w-3.5 h-3.5 shrink-0" />
            <span>Nộp bài</span>
          </button>
        </div>
      </div>

      {/* Mobile Palette Drawer */}
      {mobilePaletteOpen ? (
        <div
          className="lg:hidden fixed inset-0 z-50 bg-slate-950/50 backdrop-blur-[2px] flex justify-end"
          onClick={() => setMobilePaletteOpen(false)}
        >
          <div
            className="w-[86vw] max-w-xs bg-[var(--bg-surface)] border-l border-[var(--border-hairline)] h-full p-4 shadow-xl flex flex-col animate-card-next"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex justify-end mb-2">
              <button
                type="button"
                onClick={() => setMobilePaletteOpen(false)}
                aria-label="Đóng phiếu câu hỏi"
                className="p-1.5 text-[var(--text-muted)] hover:bg-[var(--bg-subtle)] rounded-[8px]"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            {paletteContent}
          </div>
        </div>
      ) : null}

      {/* Confirm Submit Modal */}
      <ConfirmModal
        open={confirmSubmitOpen}
        title="Xác nhận nộp bài"
        description={
          unansweredCount > 0
            ? `Bạn còn ${unansweredCount} câu chưa trả lời. Bạn vẫn muốn nộp bài ngay bây giờ chứ?`
            : 'Bạn đã trả lời tất cả câu hỏi. Sẵn sàng nộp bài để chấm điểm?'
        }
        confirmLabel="Nộp bài ngay"
        cancelLabel="Tiếp tục làm"
        onCancel={() => setConfirmSubmitOpen(false)}
        onConfirm={() => {
          setConfirmSubmitOpen(false);
          finalizeSubmit();
        }}
      >
        <div className="space-y-2.5">
          <div className="flex flex-wrap items-center gap-3 sm:gap-4 text-xs text-[var(--text-secondary)] bg-[var(--bg-subtle)] border border-[var(--border-hairline)] rounded-[10px] p-3 tabular-nums">
            <span className="inline-flex items-center gap-1 text-[var(--success)] font-semibold">
              <CheckCircle2 className="w-3.5 h-3.5" />
              Đã làm: {answeredCount}
            </span>
            <span className="inline-flex items-center gap-1 text-[var(--text-secondary)] font-semibold">
              <XCircle className="w-3.5 h-3.5" />
              Bỏ trống: {unansweredCount}
            </span>
            <span className="inline-flex items-center gap-1 text-[var(--amber)] font-semibold">
              <Flag className="w-3.5 h-3.5" />
              Cờ: {flaggedSet.size}
            </span>
          </div>

          {flaggedSet.size > 0 ? (
            <button
              type="button"
              onClick={() => {
                setConfirmSubmitOpen(false);
                handleEnterFlaggedReview();
              }}
              className="w-full inline-flex items-center justify-center gap-1.5 py-2 px-3 rounded-[9px] text-xs font-semibold bg-[var(--amber-soft)] border border-[var(--amber)]/45 text-[var(--amber)] hover:opacity-90 transition-opacity"
            >
              <Flag className="w-3.5 h-3.5 fill-current" />
              Xem lại {flaggedSet.size} câu đã đánh dấu trước khi nộp
            </button>
          ) : null}
        </div>
      </ConfirmModal>

      {/* Confirm Exit Modal */}
      <ConfirmModal
        open={confirmExitOpen}
        title="Tạm rời phòng thi?"
        description="Tiến độ bài làm của bạn đã được lưu tự động trên máy. Bạn có thể bấm 'Làm tiếp ngay' từ thư viện bất cứ lúc nào."
        confirmLabel="Về thư viện"
        cancelLabel="Ở lại làm bài"
        onCancel={() => setConfirmExitOpen(false)}
        onConfirm={() => {
          setConfirmExitOpen(false);
          onExit();
        }}
      />
    </div>
  );
}
