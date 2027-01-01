import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  ArrowLeft,
  BookOpen,
  Check,
  CheckCircle2,
  ClipboardPaste,
  FileUp,
  Play,
  Plus,
  Save,
  Trash2,
  Upload,
} from 'lucide-react';
import { SAMPLE_GDPT2018_TEXT, SAMPLE_MCQ_TEXT } from '../data/sampleExams';
import type {
  CtvPermissions,
  Exam,
  ExamMode,
  ExamQuestion,
  QuestionType,
} from '../types/exam';
import {
  createBlankQuestion,
  parseDocxToQuestions,
  parsePlainTextToQuestions,
} from '../utils/examParser';

interface CreatorViewProps {
  initialTab: 'docx' | 'text';
  editingExam: Exam | null;
  ctvPermissions?: CtvPermissions | null;
  prefillText?: string | null;
  onClearPrefill?: () => void;
  onSaveExam: (exam: Exam, startMode?: ExamMode) => Promise<void>;
  onCancel: () => void;
}

const OPTION_LABELS = ['A', 'B', 'C', 'D', 'E', 'F', 'G', 'H'];

const DETECT_LABEL: Record<string, string> = {
  underline: 'Gạch chân',
  color: 'Tô màu',
  bold: 'In đậm',
  highlight: 'Tô nền',
  asterisk: 'Dấu *',
  answer_key: 'Bảng đáp án',
  manual: 'Chỉnh tay',
};

export function CreatorView({
  initialTab,
  editingExam,
  ctvPermissions,
  prefillText,
  onClearPrefill,
  onSaveExam,
  onCancel,
}: CreatorViewProps) {
  const isCtvMode = Boolean(ctvPermissions);
  const canSelectAnswer = isCtvMode ? Boolean(ctvPermissions?.canSelectAnswer) : true;
  const canEditQuestion = isCtvMode ? Boolean(ctvPermissions?.canEditQuestion) : true;
  const canEditAnswer = isCtvMode ? Boolean(ctvPermissions?.canEditAnswer) : true;
  const canToggleEditText = canEditQuestion || canEditAnswer;
  const activePermLabels = useMemo(() => {
    const labels: string[] = [];
    if (canSelectAnswer) labels.push('Chọn đáp án đúng');
    if (canEditQuestion) labels.push('Sửa câu hỏi');
    if (canEditAnswer) labels.push('Sửa nội dung đáp án');
    return labels;
  }, [canSelectAnswer, canEditQuestion, canEditAnswer]);

  const [inputTab, setInputTab] = useState<'docx' | 'text'>(
    editingExam ? (editingExam.sourceType === 'docx' ? 'docx' : 'text') : initialTab
  );
  const [title, setTitle] = useState(editingExam?.title || '');
  const [sourceName, setSourceName] = useState(editingExam?.sourceName || '');
  const [sourceType, setSourceType] = useState<'docx' | 'text'>(
    editingExam?.sourceType === 'docx' ? 'docx' : 'text'
  );
  const [rawText, setRawText] = useState('');
  const [questions, setQuestions] = useState<ExamQuestion[]>(editingExam?.questions || []);
  const [durationMinutes, setDurationMinutes] = useState(
    editingExam?.settings.durationMinutes ?? 30
  );
  const [shuffleQuestions, setShuffleQuestions] = useState(
    editingExam?.settings.shuffleQuestions ?? false
  );
  const [shuffleOptions, setShuffleOptions] = useState(
    editingExam?.settings.shuffleOptions ?? false
  );
  const [allowInstantCheck, setAllowInstantCheck] = useState(
    editingExam?.settings.allowInstantCheck ?? true
  );
  const [isPublished, setIsPublished] = useState(editingExam?.isPublished ?? true);
  const [parsing, setParsing] = useState(false);
  const [saving, setSaving] = useState(false);
  const [isDragging, setIsDragging] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [formatNotes, setFormatNotes] = useState<string[]>([]);
  const [parseWarnings, setParseWarnings] = useState<string[]>([]);
  const [editingQuestionId, setEditingQuestionId] = useState<string | null>(null);

  const fileInputRef = useRef<HTMLInputElement>(null);
  const previewRefs = useRef<Record<string, HTMLElement | null>>({});

  useEffect(() => {
    if (!editingExam) {
      setInputTab(initialTab);
    }
  }, [initialTab, editingExam]);

  useEffect(() => {
    if (prefillText) {
      setInputTab('text');
      setSourceType('text');
      setRawText(prefillText);
      const parsed = parsePlainTextToQuestions(prefillText);
      setQuestions(parsed.questions);
      setFormatNotes(parsed.detectedFormatNotes);
      if (!title.trim()) {
        setTitle('Đề tạo nhanh từ văn bản mẫu');
      }
      onClearPrefill?.();
    }
  }, [prefillText, onClearPrefill, title]);

  const handleParsePlainText = useCallback(
    (text: string) => {
      setRawText(text);
      setErrorMessage(null);
      if (!text.trim()) {
        if (!editingExam) {
          setQuestions([]);
          setFormatNotes([]);
          setParseWarnings([]);
        }
        return;
      }
      setSourceType('text');
      const result = parsePlainTextToQuestions(text);
      setQuestions(result.questions);
      setFormatNotes(result.detectedFormatNotes);
      setParseWarnings(result.warnings.filter((w) => !w.includes('chưa có đáp án')));
      if (!title.trim() && result.questions.length > 0) {
        const suggested = Math.max(5, Math.ceil(result.questions.length * 1.5));
        setDurationMinutes(suggested);
      }
    },
    [editingExam, title]
  );

  const handleDocxFile = useCallback(
    async (file: File) => {
      setErrorMessage(null);
      const lower = file.name.toLowerCase();
      if (!lower.endsWith('.docx')) {
        if (lower.endsWith('.doc')) {
          setErrorMessage(
            'Trình duyệt chỉ hỗ trợ định dạng Word hiện đại (.docx). Hãy mở file .doc trong Word rồi chọn Save As (.docx) hoặc copy dán vào tab "Dán văn bản thuần".'
          );
        } else {
          setErrorMessage('Vui lòng chọn file Word có đuôi .docx.');
        }
        return;
      }

      setParsing(true);
      try {
        const parsed = await parseDocxToQuestions(file);
        setQuestions(parsed.questions);
        setFormatNotes(parsed.detectedFormatNotes);
        setParseWarnings(parsed.warnings.filter((w) => !w.includes('chưa có đáp án')));
        setSourceName(file.name);
        setSourceType('docx');
        if (!title.trim()) {
          setTitle(file.name.replace(/\.docx$/i, '').replace(/[_-]+/g, ' ').trim());
        }
        if (parsed.questions.length > 0) {
          setDurationMinutes(Math.max(5, Math.ceil(parsed.questions.length * 1.5)));
        } else {
          setErrorMessage(
            'Chưa tách được câu hỏi từ file Word này. Kiểm tra lại cấu trúc "Câu 1:", "A.", "B." hoặc dùng tab "Dán văn bản thuần".'
          );
        }
      } catch (err) {
        setErrorMessage(err instanceof Error ? err.message : 'Có lỗi khi đọc file .docx.');
      } finally {
        setParsing(false);
      }
    },
    [title]
  );

  const missingAnswerIndices = useMemo(() => {
    const missing: Array<{ id: string; number: number }> = [];
    questions.forEach((q) => {
      const ok =
        (q.type === 'mcq' && Boolean(q.correctOption)) ||
        (q.type === 'multi_mcq' && Boolean(q.correctOptions && q.correctOptions.length > 0)) ||
        (q.type === 'true_false' && q.tfItems.length > 0 && q.tfItems.every((i) => i.correct !== null)) ||
        (q.type === 'short_answer' && Boolean(q.shortAnswer && q.shortAnswer.trim()));
      if (!ok) {
        missing.push({ id: q.id, number: q.number });
      }
    });
    return missing;
  }, [questions]);

  const missingAnswerIdSet = useMemo(
    () => new Set(missingAnswerIndices.map((m) => m.id)),
    [missingAnswerIndices]
  );

  const jumpToQuestion = (id: string) => {
    const el = previewRefs.current[id];
    if (el) {
      el.scrollIntoView({ behavior: 'smooth', block: 'center' });
    }
  };

  const updateQuestion = (id: string, patch: Partial<ExamQuestion>) => {
    if (isCtvMode) {
      const touchesPrompt = 'prompt' in patch;
      const touchesShort = 'shortAnswer' in patch;
      const touchesExplanation = 'explanation' in patch;
      if (touchesPrompt && !canEditQuestion) return;
      if (touchesShort && !canSelectAnswer && !canEditAnswer) return;
      if (touchesExplanation && !canEditQuestion && !canEditAnswer) return;
    }
    setQuestions((prev) =>
      prev.map((q) => (q.id === id ? { ...q, ...patch, detectedBy: 'manual' } : q))
    );
  };

  const handleGroupPassageChange = (groupId: string | undefined, fallbackId: string, nextPassage: string) => {
    if (isCtvMode && !canEditQuestion) return;
    setQuestions((prev) =>
      prev.map((q) => {
        const matches = groupId ? q.groupId === groupId : q.id === fallbackId;
        return matches ? { ...q, passage: nextPassage } : q;
      })
    );
  };

  const handleOptionCorrectToggle = (qId: string, label: string) => {
    if (!canSelectAnswer) return;
    setQuestions((prev) =>
      prev.map((q) => {
        if (q.id !== qId) return q;
        if (q.type === 'multi_mcq') {
          const cur = q.correctOptions || [];
          const next = cur.includes(label)
            ? cur.filter((x) => x !== label)
            : [...cur, label].sort((a, b) => a.localeCompare(b));
          return { ...q, correctOptions: next, correctOption: null, detectedBy: 'manual' };
        }
        return { ...q, correctOption: label, detectedBy: 'manual' };
      })
    );
  };

  const handleToggleQuestionMultiMode = (qId: string) => {
    if (!canSelectAnswer) return;
    setQuestions((prev) =>
      prev.map((q) => {
        if (q.id !== qId) return q;
        if (q.type === 'mcq') {
          const nextCorrect = q.correctOption ? [q.correctOption] : [];
          return {
            ...q,
            type: 'multi_mcq',
            correctOptions: nextCorrect,
            correctOption: null,
            detectedBy: 'manual',
          };
        }
        if (q.type === 'multi_mcq') {
          const first = q.correctOptions && q.correctOptions.length > 0 ? q.correctOptions[0] : null;
          return {
            ...q,
            type: 'mcq',
            correctOption: first,
            correctOptions: undefined,
            detectedBy: 'manual',
          };
        }
        return q;
      })
    );
  };

  const handleAddOption = (qId: string) => {
    if (!canEditAnswer) return;
    setQuestions((prev) =>
      prev.map((q) => {
        if (q.id !== qId || q.options.length >= OPTION_LABELS.length) return q;
        const nextLabel = OPTION_LABELS[q.options.length];
        return {
          ...q,
          options: [...q.options, { label: nextLabel, text: '' }],
        };
      })
    );
  };

  const handleRemoveOption = (qId: string, labelToRemove: string) => {
    if (!canEditAnswer) return;
    setQuestions((prev) =>
      prev.map((q) => {
        if (q.id !== qId || q.options.length <= 2) return q;
        const remaining = q.options.filter((o) => o.label !== labelToRemove);
        const remap = new Map<string, string>();
        const relabeled = remaining.map((o, idx) => {
          const newLbl = OPTION_LABELS[idx] || o.label;
          remap.set(o.label, newLbl);
          return { ...o, label: newLbl };
        });
        const nextSingle = q.correctOption ? remap.get(q.correctOption) || null : null;
        const nextMulti = (q.correctOptions || [])
          .map((lbl) => remap.get(lbl))
          .filter((x): x is string => Boolean(x))
          .sort((a, b) => a.localeCompare(b));
        return {
          ...q,
          options: relabeled,
          correctOption: q.type === 'mcq' ? nextSingle : null,
          correctOptions: q.type === 'multi_mcq' ? nextMulti : undefined,
        };
      })
    );
  };

  const handleOptionTextChange = (qId: string, label: string, text: string) => {
    if (!canEditAnswer) return;
    setQuestions((prev) =>
      prev.map((q) =>
        q.id === qId
          ? {
              ...q,
              options: q.options.map((o) => (o.label === label ? { ...o, text } : o)),
            }
          : q
      )
    );
  };

  const handleTfCorrectChange = (qId: string, label: string, val: boolean) => {
    if (!canSelectAnswer) return;
    setQuestions((prev) =>
      prev.map((q) =>
        q.id === qId
          ? {
              ...q,
              tfItems: q.tfItems.map((it) => (it.label === label ? { ...it, correct: val } : it)),
              detectedBy: 'manual',
            }
          : q
      )
    );
  };

  const handleTfTextChange = (qId: string, label: string, text: string) => {
    if (!canEditAnswer) return;
    setQuestions((prev) =>
      prev.map((q) =>
        q.id === qId
          ? {
              ...q,
              tfItems: q.tfItems.map((it) => (it.label === label ? { ...it, text } : it)),
            }
          : q
      )
    );
  };

  const handleAddQuestion = (type: QuestionType) => {
    if (isCtvMode) return;
    const newQ = createBlankQuestion(questions.length + 1, type);
    setQuestions((prev) => [...prev, newQ]);
    setEditingQuestionId(newQ.id);
    requestAnimationFrame(() => {
      previewRefs.current[newQ.id]?.scrollIntoView({ behavior: 'smooth', block: 'center' });
    });
  };

  const handleDeleteQuestion = (id: string) => {
    if (isCtvMode) return;
    setQuestions((prev) =>
      prev.filter((q) => q.id !== id).map((q, idx) => ({ ...q, number: idx + 1 }))
    );
  };

  const buildExamObject = (): Exam | null => {
    if (questions.length === 0) {
      setErrorMessage('Bạn cần có ít nhất 1 câu hỏi trước khi lưu đề.');
      return null;
    }
    const cleanTitle = title.trim() || `Đề kiểm tra ${questions.length} câu`;
    const now = Date.now();
    return {
      id: editingExam?.id || `exam_${now.toString(36)}_${Math.random().toString(36).slice(2, 6)}`,
      title: cleanTitle,
      sourceName: sourceName || (sourceType === 'text' ? 'Văn bản dán' : 'File Word'),
      sourceType: editingExam?.sourceType || sourceType,
      isPublished,
      createdAt: editingExam?.createdAt || now,
      updatedAt: now,
      settings: {
        durationMinutes: Math.max(1, Math.min(300, Number(durationMinutes) || 15)),
        shuffleQuestions,
        shuffleOptions,
        allowInstantCheck,
        totalPoints: 10,
      },
      questions: questions.map((q, i) => ({ ...q, number: i + 1 })),
    };
  };

  const handleSubmit = async (startMode?: ExamMode) => {
    const exam = buildExamObject();
    if (!exam) return;
    setErrorMessage(null);
    setSaving(true);
    try {
      await onSaveExam(exam, startMode);
    } catch (err) {
      setErrorMessage(
        err instanceof Error ? err.message : 'Không thể lưu đề thi lên hệ thống. Vui lòng thử lại.'
      );
    } finally {
      setSaving(false);
    }
  };

  return (
    <main className="max-w-[1360px] mx-auto px-4 sm:px-6 pt-6 pb-16 animate-panel-enter">
      {/* Header action bar */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-5 border-b border-[var(--border-hairline)]">
        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={onCancel}
            aria-label="Quay lại thư viện"
            className="p-2 text-[var(--text-secondary)] bg-[var(--bg-surface)] border border-[var(--border-hairline)] rounded-[10px] hover:bg-[var(--bg-subtle)] transition-colors"
          >
            <ArrowLeft className="w-4 h-4" />
          </button>
          <div>
            <h1 className="text-xl sm:text-2xl font-extrabold tracking-tight text-[var(--text-primary)]">
              {isCtvMode
                ? `Chỉnh sửa đề (CTV): ${editingExam?.title || title}`
                : editingExam
                  ? 'Chỉnh sửa đề thi'
                  : 'Tạo đề thi mới'}
            </h1>
            <p className="text-xs text-[var(--text-muted)] mt-0.5">
              {isCtvMode
                ? `Quyền được cấp: ${activePermLabels.length > 0 ? activePermLabels.join(' · ') : 'Chỉ xem'}`
                : 'Tự động tách câu hỏi, ảnh minh họa và nhận diện đáp án chuẩn Azota'}
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <button
            type="button"
            disabled={saving || parsing}
            onClick={() => void handleSubmit()}
            className={`inline-flex items-center gap-1.5 px-4 py-2 text-sm font-semibold rounded-[10px] disabled:opacity-60 transition-colors whitespace-nowrap shrink-0 ${
              isCtvMode
                ? 'text-[var(--accent-fg)] bg-[var(--accent)] hover:bg-[var(--accent-hover)]'
                : 'text-[var(--text-primary)] bg-[var(--bg-surface)] border border-[var(--border-hairline)] hover:bg-[var(--bg-subtle)]'
            }`}
          >
            <Save className="w-4 h-4" />
            {saving ? 'Đang lưu...' : isCtvMode ? 'Lưu thay đổi' : 'Lưu đề'}
          </button>
          {!isCtvMode ? (
            <button
              type="button"
              disabled={saving || parsing}
              onClick={() => void handleSubmit('exam')}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-sm font-semibold text-[var(--accent-fg)] bg-[var(--accent)] rounded-[10px] hover:bg-[var(--accent-hover)] disabled:opacity-60 active:scale-[0.98] transition-[background-color,transform] whitespace-nowrap shrink-0"
            >
              <Play className="w-4 h-4" />
              {saving ? 'Đang lưu...' : 'Lưu & Thi ngay'}
            </button>
          ) : null}
        </div>
      </div>

      {/* Main workspace (single column for CTV, 2-column split for Admin) */}
      <div className="mt-6 grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* LEFT PANE: Upload / Paste Input + Exam Settings (Admin only) */}
        {!isCtvMode ? (
        <section className="lg:col-span-5 flex flex-col gap-5">
          {/* Exam title & settings */}
          <div className="jf-card p-5">
            <label htmlFor="exam-title-input" className="block text-xs font-semibold text-[var(--text-secondary)]">
              Tên đề thi
            </label>
            <input
              id="exam-title-input"
              type="text"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="Ví dụ: Kiểm tra 15 phút Vật lí 12 - Chương 1"
              className="jf-input mt-1.5 w-full h-10 px-3.5 text-sm"
            />

            <div className="mt-4 grid grid-cols-2 gap-3">
              <div>
                <label
                  htmlFor="exam-duration-input"
                  className="block text-xs font-semibold text-[var(--text-secondary)]"
                >
                  Thời gian làm (phút)
                </label>
                <input
                  id="exam-duration-input"
                  type="number"
                  min={1}
                  max={300}
                  value={durationMinutes}
                  onChange={(e) => setDurationMinutes(Number(e.target.value))}
                  className="jf-input mt-1.5 w-full h-10 px-3.5 text-sm font-mono tabular-nums"
                />
              </div>
              <div>
                <span className="block text-xs font-semibold text-[var(--text-secondary)]">Thang điểm</span>
                <div className="mt-1.5 h-10 px-3.5 flex items-center text-sm font-mono tabular-nums text-[var(--text-secondary)] bg-[var(--bg-subtle)] border border-[var(--border-hairline)] rounded-[10px]">
                  10 điểm
                </div>
              </div>
            </div>

            <div className="mt-4 pt-4 border-t border-[var(--border-hairline)] grid grid-cols-1 gap-2.5 text-sm text-[var(--text-secondary)]">
              <label className="flex items-center justify-between gap-3 cursor-pointer">
                <span>Đảo thứ tự câu hỏi</span>
                <input
                  type="checkbox"
                  checked={shuffleQuestions}
                  onChange={(e) => setShuffleQuestions(e.target.checked)}
                  className="w-4 h-4 accent-[var(--accent)]"
                />
              </label>
              <label className="flex items-center justify-between gap-3 cursor-pointer">
                <span>Đảo đáp án A, B, C, D</span>
                <input
                  type="checkbox"
                  checked={shuffleOptions}
                  onChange={(e) => setShuffleOptions(e.target.checked)}
                  className="w-4 h-4 accent-[var(--accent)]"
                />
              </label>
              <label className="flex items-center justify-between gap-3 cursor-pointer">
                <span>Cho phép kiểm tra đáp án khi luyện tập</span>
                <input
                  type="checkbox"
                  checked={allowInstantCheck}
                  onChange={(e) => setAllowInstantCheck(e.target.checked)}
                  className="w-4 h-4 accent-[var(--accent)]"
                />
              </label>
              <label className="flex items-center justify-between gap-3 cursor-pointer pt-2 border-t border-[var(--border-hairline)]">
                <span className="font-semibold text-[var(--text-primary)]">Công khai cho học sinh ngay</span>
                <input
                  type="checkbox"
                  checked={isPublished}
                  onChange={(e) => setIsPublished(e.target.checked)}
                  className="w-4 h-4 accent-emerald-600"
                />
              </label>
            </div>
          </div>

          {/* Input source switcher */}
          <div className="jf-card p-5">
            <div className="flex items-center gap-1 p-1 bg-[var(--bg-subtle)] rounded-[10px]">
              <button
                type="button"
                onClick={() => setInputTab('docx')}
                className={`flex-1 inline-flex items-center justify-center gap-2 py-2 px-3 text-xs font-semibold rounded-[8px] transition-colors whitespace-nowrap ${
                  inputTab === 'docx'
                    ? 'bg-[var(--bg-surface)] text-[var(--text-primary)] shadow-sm'
                    : 'text-[var(--text-muted)] hover:text-[var(--text-primary)]'
                }`}
              >
                <FileUp className="w-3.5 h-3.5" />
                Tải file Word (.docx)
              </button>
              <button
                type="button"
                onClick={() => setInputTab('text')}
                className={`flex-1 inline-flex items-center justify-center gap-2 py-2 px-3 text-xs font-semibold rounded-[8px] transition-colors whitespace-nowrap ${
                  inputTab === 'text'
                    ? 'bg-[var(--bg-surface)] text-[var(--text-primary)] shadow-sm'
                    : 'text-[var(--text-muted)] hover:text-[var(--text-primary)]'
                }`}
              >
                <ClipboardPaste className="w-3.5 h-3.5" />
                Dán văn bản thuần
              </button>
            </div>

            {inputTab === 'docx' ? (
              <div className="mt-4">
                <div
                  onDragOver={(e) => {
                    e.preventDefault();
                    setIsDragging(true);
                  }}
                  onDragLeave={() => setIsDragging(false)}
                  onDrop={(e) => {
                    e.preventDefault();
                    setIsDragging(false);
                    const file = e.dataTransfer.files?.[0];
                    if (file) void handleDocxFile(file);
                  }}
                  onClick={() => fileInputRef.current?.click()}
                  role="button"
                  tabIndex={0}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ' ') {
                      e.preventDefault();
                      fileInputRef.current?.click();
                    }
                  }}
                  className={`border-2 border-dashed rounded-[12px] px-5 py-10 text-center transition-colors ${
                    isDragging
                      ? 'border-[var(--accent)] bg-[var(--accent-soft)]'
                      : 'border-[var(--border-strong)] bg-[var(--bg-subtle)]/60 hover:border-[var(--accent)] hover:bg-[var(--accent-soft)]/50'
                  }`}
                >
                  <Upload className="w-7 h-7 text-[var(--accent)] mx-auto" />
                  <p className="mt-3 text-sm font-bold text-[var(--text-primary)]">
                    {parsing ? 'Đang tách câu hỏi từ file Word...' : 'Kéo thả file Word (.docx) vào đây'}
                  </p>
                  <p className="mt-1 text-xs text-[var(--text-muted)]">
                    hoặc bấm để chọn file từ máy tính
                  </p>
                  {sourceName && sourceType === 'docx' ? (
                    <p className="mt-3 text-xs font-semibold text-[var(--success)]">
                      Đã nạp: {sourceName}
                    </p>
                  ) : null}
                  <input
                    ref={fileInputRef}
                    type="file"
                    accept=".docx"
                    className="hidden"
                    onChange={(e) => {
                      const file = e.target.files?.[0];
                      if (file) void handleDocxFile(file);
                      e.target.value = '';
                    }}
                  />
                </div>

                <div className="mt-4 text-xs text-[var(--text-secondary)] leading-relaxed space-y-1">
                  <p className="font-semibold text-[var(--text-primary)]">Tự động nhận diện chuẩn Azota &amp; K12Online:</p>
                  <p>· Đáp án gạch chân, tô màu đỏ/xanh, bôi vàng (highlight) hoặc in đậm</p>
                  <p>· Hỗ trợ câu nhiều lựa chọn (tối đa 8 đáp án A–H): đánh dấu nhiều <span className="font-mono font-semibold">*</span> / gạch chân hoặc ghi <span className="font-mono">Đáp án: A, C</span></p>
                  <p>· Hỗ trợ thẻ <span className="font-mono font-semibold">[SAQ]</span> câu trả lời ngắn (VD: <span className="font-mono">Câu 21: [SAQ] ...</span>)</p>
                  <p>· Tự động tách mục La Mã (I., II., III.), bài đọc (Passage) &amp; câu hỏi phụ (Question 1, 2...)</p>
                  <p>· Tự động tách ảnh minh họa &amp; chuyển đổi vecto kiểu cũ (WMF/EMF/WMZ/EMZ/VML)</p>
                </div>
              </div>
            ) : (
              <div className="mt-4">
                <div className="flex flex-wrap items-center justify-between gap-2 mb-2">
                  <span className="text-xs font-semibold text-[var(--text-secondary)]">
                    Nội dung câu hỏi (dán trực tiếp)
                  </span>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => handleParsePlainText(SAMPLE_MCQ_TEXT)}
                      className="text-xs font-semibold text-[var(--accent)] hover:underline whitespace-nowrap"
                    >
                      Nạp mẫu Trắc nghiệm
                    </button>
                    <span className="text-[var(--border-strong)]" aria-hidden="true">·</span>
                    <button
                      type="button"
                      onClick={() => handleParsePlainText(SAMPLE_GDPT2018_TEXT)}
                      className="text-xs font-semibold text-[var(--accent)] hover:underline whitespace-nowrap"
                    >
                      Nạp mẫu Đúng/Sai
                    </button>
                  </div>
                </div>
                <textarea
                  value={rawText}
                  onChange={(e) => handleParsePlainText(e.target.value)}
                  placeholder={`Câu 1: Thủ đô của Việt Nam là gì?\nA. TP. Hồ Chí Minh\n*B. Hà Nội\nC. Đà Nẵng\nD. Huế\nLời giải: Hà Nội là thủ đô của Việt Nam.`}
                  className="jf-input w-full h-[320px] p-3.5 text-sm font-mono leading-relaxed bg-[var(--bg-subtle)] focus:bg-[var(--bg-surface)] resize-y"
                />
                <p className="mt-2 text-xs text-[var(--text-muted)]">
                  Mỗi lần dán hoặc sửa, danh sách câu hỏi bên phải tự cập nhật ngay lập tức.
                </p>
              </div>
            )}

            {errorMessage ? (
              <div className="mt-4 p-3 rounded-[10px] bg-[var(--danger-soft)] border border-[var(--danger)]/35 flex items-start gap-2 text-xs text-[var(--danger)]">
                <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                <span>{errorMessage}</span>
              </div>
            ) : null}

            {parseWarnings.length > 0 ? (
              <div className="mt-4 p-3 rounded-[10px] bg-[var(--amber-soft)] border border-[var(--amber)]/35 text-xs text-[var(--amber)] space-y-1">
                {parseWarnings.map((warn) => (
                  <div key={warn} className="flex items-start gap-1.5">
                    <AlertCircle className="w-3.5 h-3.5 shrink-0 mt-0.5" />
                    <span>{warn}</span>
                  </div>
                ))}
              </div>
            ) : null}

            {formatNotes.length > 0 ? (
              <div className="mt-4 p-3 rounded-[10px] bg-[var(--success-soft)] border border-[var(--success)]/35 text-xs text-[var(--success)] space-y-1">
                {formatNotes.map((note) => (
                  <div key={note} className="flex items-center gap-1.5">
                    <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                    <span>{note}</span>
                  </div>
                ))}
              </div>
            ) : null}
          </div>
        </section>
        ) : null}

        {/* RIGHT PANE: Live Parsed Question Preview & Inline Editor */}
        <section className={`${isCtvMode ? 'lg:col-span-12' : 'lg:col-span-7'} flex flex-col gap-4`}>
          {isCtvMode ? (
            <div className="jf-card p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 border-[var(--accent)]/30">
              <div className="text-xs sm:text-sm text-[var(--text-secondary)]">
                <p className="font-bold text-[var(--text-primary)]">
                  {editingExam?.title || title}
                </p>
                <p className="mt-0.5 text-xs text-[var(--text-muted)]">
                  Chế độ Cộng tác viên · {questions.length} câu hỏi · Tên đề, cài đặt, thêm/xóa câu hỏi và các đề khác do Quản trị viên khóa.
                </p>
              </div>
              <div className="text-xs font-semibold text-[var(--accent)] shrink-0">
                {activePermLabels.length > 0 ? activePermLabels.join(' · ') : 'Chỉ xem'}
              </div>
            </div>
          ) : null}

          {isCtvMode && errorMessage ? (
            <div className="p-3 rounded-[10px] bg-[var(--danger-soft)] border border-[var(--danger)]/35 flex items-start gap-2 text-xs text-[var(--danger)]">
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
              <span>{errorMessage}</span>
            </div>
          ) : null}

          <div className="jf-card p-4 flex flex-wrap items-center justify-between gap-3">
            <div className="text-sm font-bold text-[var(--text-primary)] tabular-nums">
              {isCtvMode ? `Danh sách câu hỏi (${questions.length} câu)` : `Xem trước đề thi (${questions.length} câu)`}
              {questions.length > 0 ? (
                <span className="ml-2 font-normal text-xs text-[var(--text-muted)]">
                  · {questions.length - missingAnswerIndices.length}/{questions.length} câu đã có đáp án
                </span>
              ) : null}
            </div>
            {!isCtvMode ? (
              <div className="flex flex-wrap items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => handleAddQuestion('mcq')}
                  className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-semibold text-[var(--text-primary)] bg-[var(--bg-subtle)] rounded-[8px] hover:bg-[var(--bg-hover)] transition-colors whitespace-nowrap"
                >
                  <Plus className="w-3.5 h-3.5" />
                  Trắc nghiệm
                </button>
                <button
                  type="button"
                  onClick={() => handleAddQuestion('multi_mcq')}
                  className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-semibold text-[var(--text-primary)] bg-[var(--bg-subtle)] rounded-[8px] hover:bg-[var(--bg-hover)] transition-colors whitespace-nowrap"
                >
                  <Plus className="w-3.5 h-3.5" />
                  Nhiều lựa chọn
                </button>
                <button
                  type="button"
                  onClick={() => handleAddQuestion('true_false')}
                  className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-semibold text-[var(--text-primary)] bg-[var(--bg-subtle)] rounded-[8px] hover:bg-[var(--bg-hover)] transition-colors whitespace-nowrap"
                >
                  <Plus className="w-3.5 h-3.5" />
                  Đúng/Sai
                </button>
                <button
                  type="button"
                  onClick={() => handleAddQuestion('short_answer')}
                  className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-semibold text-[var(--text-primary)] bg-[var(--bg-subtle)] rounded-[8px] hover:bg-[var(--bg-hover)] transition-colors whitespace-nowrap"
                >
                  <Plus className="w-3.5 h-3.5" />
                  Trả lời ngắn
                </button>
              </div>
            ) : null}
          </div>

          {/* Missing answers quick jump bar */}
          {missingAnswerIndices.length > 0 ? (
            <div className="bg-[var(--amber-soft)] border border-[var(--amber)]/35 rounded-[12px] px-4 py-3 flex flex-wrap items-center gap-2 text-xs text-[var(--amber)]">
              <AlertCircle className="w-4 h-4 shrink-0" />
              <span className="font-semibold">
                {missingAnswerIndices.length} câu chưa đủ đáp án đúng:
              </span>
              {missingAnswerIndices.slice(0, 12).map((item) => (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => jumpToQuestion(item.id)}
                  className="px-2 py-0.5 font-mono font-semibold bg-[var(--bg-surface)] border border-[var(--amber)]/40 rounded-[6px] hover:bg-[var(--amber-soft)] transition-colors tabular-nums"
                >
                  Câu {item.number}
                </button>
              ))}
              {missingAnswerIndices.length > 12 ? (
                <span>…và {missingAnswerIndices.length - 12} câu khác</span>
              ) : null}
            </div>
          ) : null}

          {questions.length === 0 ? (
            <div className="jf-card px-6 py-16 text-center">
              <p className="text-sm font-bold text-[var(--text-primary)]">Chưa có câu hỏi nào để xem trước</p>
              <p className="mt-1.5 text-xs text-[var(--text-muted)] max-w-sm mx-auto">
                Tải file Word (.docx), dán văn bản thuần bên trái hoặc bấm nút nạp mẫu để xem cách hệ thống tách đề tự động.
              </p>
            </div>
          ) : (
            <div className="space-y-3">
              {questions.map((q, qIdx) => {
                const isEditing = editingQuestionId === q.id;
                const missing = missingAnswerIdSet.has(q.id);
                const prevQ = qIdx > 0 ? questions[qIdx - 1] : null;
                const showSectionBanner = Boolean(q.section && q.section !== prevQ?.section);
                const isNewGroup = Boolean(
                  (q.groupId && q.groupId !== prevQ?.groupId) ||
                    (!q.groupId && q.passage && q.passage !== prevQ?.passage)
                );
                const showPassageBox = Boolean(
                  isNewGroup && (q.passage?.trim() || (q.passageImages && q.passageImages.length > 0))
                );
                const groupPassageImages =
                  q.passageImages && q.passageImages.length > 0
                    ? q.passageImages
                    : q.groupId
                      ? questions.find((item) => item.groupId === q.groupId && item.passageImages?.length)
                          ?.passageImages || []
                      : [];

                return (
                  <div key={q.id} className="space-y-2.5">
                    {showSectionBanner ? (
                      <div className="pt-2 px-1">
                        <h3 className="text-xs sm:text-sm font-extrabold text-[var(--accent)] tracking-tight">
                          {q.section}
                        </h3>
                      </div>
                    ) : null}

                    {showPassageBox ? (
                      <div className="p-4 rounded-[12px] bg-[var(--accent-soft)]/50 border border-[var(--accent)]/25 space-y-2.5">
                        <div className="flex items-center gap-1.5 text-[11px] font-bold text-[var(--accent)]">
                          <BookOpen className="w-3.5 h-3.5 shrink-0" />
                          <span>Bài đọc / Ngữ liệu chung của nhóm câu hỏi</span>
                        </div>
                        {isEditing && canEditQuestion ? (
                          <textarea
                            value={q.passage || ''}
                            onChange={(e) =>
                              handleGroupPassageChange(q.groupId, q.id, e.target.value)
                            }
                            rows={4}
                            placeholder="Nội dung bài đọc hoặc yêu cầu chung..."
                            className="jf-input w-full p-2.5 text-xs sm:text-sm bg-[var(--bg-surface)] leading-relaxed"
                          />
                        ) : q.passage?.trim() ? (
                          <p className="text-xs sm:text-sm text-[var(--text-primary)] leading-relaxed whitespace-pre-line">
                            {q.passage}
                          </p>
                        ) : null}
                        {groupPassageImages.length > 0 ? (
                          <div
                            className={`grid gap-2 ${
                              groupPassageImages.length > 1 ? 'grid-cols-1 sm:grid-cols-2' : 'grid-cols-1'
                            }`}
                          >
                            {groupPassageImages.map((src, imgIdx) => (
                              <img
                                key={`${q.id}-passage-img-${imgIdx}`}
                                src={src}
                                alt={`Hình bài đọc (${imgIdx + 1})`}
                                referrerPolicy="no-referrer"
                                className="max-h-56 w-auto max-w-full rounded-[10px] border border-[var(--border-hairline)] object-contain bg-white p-1"
                              />
                            ))}
                          </div>
                        ) : null}
                      </div>
                    ) : null}

                    <article
                      ref={(el) => {
                        previewRefs.current[q.id] = el;
                      }}
                      className={`q-card-contain jf-card p-5 transition-colors ${
                        missing ? 'border-[var(--amber)]/50' : ''
                      }`}
                    >
                      <div className="flex items-start justify-between gap-3">
                        <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs">
                          <span className="font-mono font-bold text-[var(--accent)] tabular-nums">
                            Câu {q.number}
                          </span>
                          {q.subNumber && q.subNumber !== q.number ? (
                            <span className="font-mono text-[11px] font-medium text-[var(--text-muted)] tabular-nums">
                              (Question {q.subNumber})
                            </span>
                          ) : null}
                          <span className="text-[var(--border-strong)]" aria-hidden="true">·</span>
                          <span className="text-[var(--text-muted)]">
                            {q.type === 'mcq'
                              ? 'Trắc nghiệm'
                              : q.type === 'multi_mcq'
                                ? 'Nhiều lựa chọn'
                                : q.type === 'true_false'
                                  ? 'Đúng/Sai'
                                  : 'Trả lời ngắn'}
                          </span>
                        {q.detectedBy ? (
                          <>
                            <span className="text-[var(--border-strong)]" aria-hidden="true">·</span>
                            <span className="text-[var(--success)] font-medium">
                              Đáp án: {DETECT_LABEL[q.detectedBy] || 'Tự động'}
                            </span>
                          </>
                        ) : (
                          <>
                            <span className="text-[var(--border-strong)]" aria-hidden="true">·</span>
                            <span className="text-[var(--amber)] font-semibold">Chưa chọn đáp án</span>
                          </>
                        )}
                      </div>

                      <div className="flex items-center gap-2 shrink-0">
                        {canToggleEditText ? (
                          <button
                            type="button"
                            onClick={() => setEditingQuestionId(isEditing ? null : q.id)}
                            className="text-xs font-semibold text-[var(--text-secondary)] hover:text-[var(--accent)] transition-colors whitespace-nowrap"
                          >
                            {isEditing ? 'Xong' : 'Sửa nội dung'}
                          </button>
                        ) : null}
                        {!isCtvMode ? (
                          <button
                            type="button"
                            onClick={() => handleDeleteQuestion(q.id)}
                            aria-label={`Xóa câu ${q.number}`}
                            className="p-1 text-[var(--text-muted)] hover:text-[var(--danger)] transition-colors"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        ) : null}
                      </div>
                    </div>

                    {/* Question prompt */}
                    {isEditing && canEditQuestion ? (
                      <textarea
                        value={q.prompt}
                        onChange={(e) => updateQuestion(q.id, { prompt: e.target.value })}
                        placeholder="Nhập nội dung câu hỏi..."
                        rows={2}
                        className="jf-input mt-3 w-full p-2.5 text-sm bg-[var(--bg-subtle)] focus:bg-[var(--bg-surface)]"
                      />
                    ) : (
                      <p className="mt-2.5 text-[15px] text-[var(--text-primary)] leading-relaxed whitespace-pre-line">
                        {q.prompt || <span className="text-[var(--text-muted)] italic">(Chưa có nội dung câu hỏi)</span>}
                      </p>
                    )}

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
                              key={`${q.id}-prev-img-${imgIdx}`}
                              src={src}
                              alt={`Hình minh họa câu ${q.number}${qImages.length > 1 ? ` (${imgIdx + 1})` : ''}`}
                              referrerPolicy="no-referrer"
                              className="max-h-56 w-auto max-w-full rounded-[10px] border border-[var(--border-hairline)] object-contain bg-white p-1"
                            />
                          ))}
                        </div>
                      );
                    })()}

                    {/* Answer editor per question type */}
                    {q.type === 'mcq' || q.type === 'multi_mcq' ? (
                      <div className="mt-3.5 space-y-2.5">
                        <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-[var(--text-muted)]">
                          <span>
                            {q.type === 'multi_mcq'
                              ? `Chọn nhiều đáp án đúng (đang chọn: ${q.correctOptions?.length ? q.correctOptions.join(', ') : 'chưa có'})`
                              : 'Chọn 1 đáp án đúng'}
                          </span>
                          {canSelectAnswer ? (
                            <button
                              type="button"
                              onClick={() => handleToggleQuestionMultiMode(q.id)}
                              className="font-semibold text-[var(--accent)] hover:underline whitespace-nowrap"
                            >
                              {q.type === 'multi_mcq'
                                ? 'Chuyển sang chọn 1'
                                : 'Cho phép chọn nhiều đáp án'}
                            </button>
                          ) : null}
                        </div>

                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                          {q.options.map((opt) => {
                            const isCorrect =
                              q.type === 'multi_mcq'
                                ? Boolean(q.correctOptions?.includes(opt.label))
                                : q.correctOption === opt.label;
                            return (
                              <div
                                key={opt.label}
                                className={`flex items-start gap-2.5 px-3 py-2 rounded-[10px] border text-sm transition-colors ${
                                  isCorrect
                                    ? 'bg-[var(--success-soft)] border-[var(--success)]/45 text-[var(--text-primary)]'
                                    : 'bg-[var(--bg-surface)] border-[var(--border-hairline)] text-[var(--text-secondary)] hover:border-[var(--border-strong)]'
                                }`}
                              >
                                <button
                                  type="button"
                                  disabled={!canSelectAnswer}
                                  onClick={() => handleOptionCorrectToggle(q.id, opt.label)}
                                  title={
                                    !canSelectAnswer
                                      ? 'Không có quyền chọn đáp án đúng'
                                      : q.type === 'multi_mcq'
                                        ? `Đánh dấu/bỏ đánh dấu ${opt.label} là đáp án đúng`
                                        : `Chọn ${opt.label} là đáp án đúng`
                                  }
                                  className={`mt-0.5 w-6 h-6 ${
                                    q.type === 'multi_mcq' ? 'rounded-[6px]' : 'rounded-full'
                                  } text-xs font-mono font-bold flex items-center justify-center shrink-0 transition-colors disabled:cursor-not-allowed disabled:opacity-75 ${
                                    isCorrect
                                      ? 'bg-emerald-600 text-white'
                                      : 'bg-[var(--bg-subtle)] text-[var(--text-secondary)] hover:bg-[var(--success-soft)] hover:text-[var(--success)]'
                                  }`}
                                >
                                  {isCorrect ? <Check className="w-3.5 h-3.5" /> : opt.label}
                                </button>
                                {isEditing && canEditAnswer ? (
                                  <div className="flex-1 min-w-0 flex items-center gap-1.5">
                                    <input
                                      type="text"
                                      value={opt.text}
                                      onChange={(e) =>
                                        handleOptionTextChange(q.id, opt.label, e.target.value)
                                      }
                                      placeholder={`Nội dung đáp án ${opt.label}`}
                                      className="flex-1 min-w-0 bg-transparent border-b border-[var(--border-hairline)] text-[var(--text-primary)] focus:border-[var(--accent)] focus:outline-none text-sm"
                                    />
                                    {q.options.length > 2 ? (
                                      <button
                                        type="button"
                                        onClick={() => handleRemoveOption(q.id, opt.label)}
                                        title={`Xóa đáp án ${opt.label}`}
                                        className="p-0.5 text-[var(--text-muted)] hover:text-[var(--danger)] shrink-0"
                                      >
                                        <Trash2 className="w-3.5 h-3.5" />
                                      </button>
                                    ) : null}
                                  </div>
                                ) : (
                                  <button
                                    type="button"
                                    disabled={!canSelectAnswer}
                                    onClick={() => handleOptionCorrectToggle(q.id, opt.label)}
                                    className="flex-1 text-left leading-snug disabled:cursor-default"
                                  >
                                    <span className="font-semibold mr-1">{opt.label}.</span>
                                    {opt.text}
                                  </button>
                                )}
                              </div>
                            );
                          })}
                        </div>

                        {isEditing && canEditAnswer && q.options.length < OPTION_LABELS.length ? (
                          <button
                            type="button"
                            onClick={() => handleAddOption(q.id)}
                            className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-semibold text-[var(--accent)] bg-[var(--accent-soft)] rounded-[8px] hover:opacity-90 transition-opacity"
                          >
                            <Plus className="w-3.5 h-3.5" />
                            Thêm đáp án ({OPTION_LABELS[q.options.length]})
                          </button>
                        ) : null}
                      </div>
                    ) : null}

                    {q.type === 'true_false' ? (
                      <div className="mt-3.5 divide-y divide-[var(--border-hairline)] border border-[var(--border-hairline)] rounded-[10px] overflow-hidden">
                        {q.tfItems.map((item) => (
                          <div
                            key={item.label}
                            className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 px-3 py-2.5 bg-[var(--bg-surface)] text-sm"
                          >
                            <div className="flex-1 min-w-0">
                              {isEditing && canEditAnswer ? (
                                <input
                                  type="text"
                                  value={item.text}
                                  onChange={(e) =>
                                    handleTfTextChange(q.id, item.label, e.target.value)
                                  }
                                  placeholder={`Mệnh đề ${item.label})`}
                                  className="jf-input w-full bg-[var(--bg-subtle)] px-2 py-1 text-sm"
                                />
                              ) : (
                                <p className="text-[var(--text-secondary)]">
                                  <span className="font-mono font-bold text-[var(--text-primary)] mr-1.5">{item.label})</span>
                                  {item.text}
                                </p>
                              )}
                            </div>
                            <div className="flex items-center gap-1 shrink-0">
                              <button
                                type="button"
                                disabled={!canSelectAnswer}
                                onClick={() => handleTfCorrectChange(q.id, item.label, true)}
                                className={`px-2.5 py-1 text-xs font-semibold rounded-[7px] transition-colors disabled:opacity-60 disabled:cursor-not-allowed ${
                                  item.correct === true
                                    ? 'bg-emerald-600 text-white'
                                    : 'bg-[var(--bg-subtle)] text-[var(--text-secondary)] hover:bg-[var(--bg-hover)]'
                                }`}
                              >
                                Đúng
                              </button>
                              <button
                                type="button"
                                disabled={!canSelectAnswer}
                                onClick={() => handleTfCorrectChange(q.id, item.label, false)}
                                className={`px-2.5 py-1 text-xs font-semibold rounded-[7px] transition-colors disabled:opacity-60 disabled:cursor-not-allowed ${
                                  item.correct === false
                                    ? 'bg-red-600 text-white'
                                    : 'bg-[var(--bg-subtle)] text-[var(--text-secondary)] hover:bg-[var(--bg-hover)]'
                                }`}
                              >
                                Sai
                              </button>
                            </div>
                          </div>
                        ))}
                      </div>
                    ) : null}

                    {q.type === 'short_answer' ? (
                      <div className="mt-3.5 p-3 rounded-[10px] bg-[var(--bg-subtle)]/70 border border-[var(--border-hairline)] space-y-2.5">
                        <div className="flex flex-wrap items-center gap-3">
                          <label className="text-xs font-semibold text-[var(--text-secondary)] shrink-0">
                            Đáp án đúng:
                          </label>
                          <input
                            type="text"
                            disabled={!canSelectAnswer && !canEditAnswer}
                            readOnly={!canSelectAnswer && !canEditAnswer}
                            value={q.shortAnswer || ''}
                            onChange={(e) =>
                              updateQuestion(q.id, { shortAnswer: e.target.value })
                            }
                            placeholder="VD: -125 hoặc 3,5"
                            className="jf-input w-44 h-9 px-3 text-sm font-mono font-bold bg-[var(--bg-surface)] disabled:opacity-70 disabled:cursor-not-allowed"
                          />
                          {q.shortAnswer &&
                          /^[0-9\-,.]{1,4}$/.test(q.shortAnswer.split(/\||;/)[0].trim()) ? (
                            <div className="inline-flex items-center gap-1" aria-hidden="true">
                              {[0, 1, 2, 3].map((slot) => (
                                <span
                                  key={slot}
                                  className="w-7 h-8 rounded-[6px] border border-[var(--accent)]/45 bg-[var(--accent-soft)] font-mono text-xs font-extrabold text-[var(--accent)] flex items-center justify-center"
                                >
                                  {q.shortAnswer!.split(/\||;/)[0].trim()[slot] || ''}
                                </span>
                              ))}
                            </div>
                          ) : null}
                        </div>
                        <p className="text-[11px] text-[var(--text-muted)]">
                          Chuẩn K12Online: tối đa 4 ký tự gồm số 0–9, dấu <span className="font-mono">-</span>, dấu <span className="font-mono">,</span> hoặc <span className="font-mono">.</span>. Nhiều đáp án ngăn cách bằng dấu <span className="font-mono">;</span>
                        </p>
                      </div>
                    ) : null}

                    {/* Explanation field */}
                    {isEditing && (canEditQuestion || canEditAnswer) ? (
                      <textarea
                        value={q.explanation || ''}
                        onChange={(e) => updateQuestion(q.id, { explanation: e.target.value })}
                        placeholder="Lời giải chi tiết (tùy chọn)..."
                        rows={2}
                        className="jf-input mt-3 w-full p-2.5 text-xs bg-[var(--bg-subtle)] focus:bg-[var(--bg-surface)]"
                      />
                    ) : q.explanation ? (
                      <p className="mt-3 pt-2.5 border-t border-[var(--border-hairline)] text-xs text-[var(--text-secondary)] leading-relaxed whitespace-pre-line">
                        <span className="font-semibold text-[var(--text-primary)]">Lời giải: </span>
                        {q.explanation}
                      </p>
                    ) : null}
                    </article>
                  </div>
                );
              })}
            </div>
          )}
        </section>
      </div>
    </main>
  );
}
