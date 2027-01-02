import { useMemo, useState } from 'react';
import {
  Eye,
  EyeOff,
  FileText,
  Lock,
  Pencil,
  Play,
  Plus,
  RefreshCw,
  RotateCcw,
  Search,
  Sparkles,
  Trash2,
  Upload,
  UserRound,
} from 'lucide-react';
import type {
  CtvPermissions,
  Exam,
  ExamAttempt,
  ExamDraft,
  ExamMode,
  ExamStats,
  StudentIdentity,
  UserRole,
} from '../types/exam';
import { formatDuration, formatVietnameseDate } from '../utils/examParser';
import { ConfirmModal } from './ConfirmModal';

interface LibraryViewProps {
  exams: Exam[];
  attempts: ExamAttempt[];
  activeDraft: ExamDraft | null;
  isAdmin: boolean;
  userRole?: UserRole;
  ctvPermissions?: CtvPermissions | null;
  student: StudentIdentity | null;
  nameLocked?: boolean;
  loading: boolean;
  seeding: boolean;
  onRefresh: () => void;
  onSeedSamples: () => void;
  onStartExam: (exam: Exam, mode: ExamMode) => void;
  onResumeDraft: () => void;
  onDiscardDraft: () => void;
  onEditExam: (exam: Exam) => void;
  onDeleteExam: (examId: string) => void;
  onTogglePublish: (examId: string, nextPublished: boolean) => void;
  examStatsMap?: Record<string, ExamStats>;
  onToggleViewCountVisibility?: (examId: string, nextVisible: boolean) => void;
  onOpenCreate: (tab: 'docx' | 'text') => void;
  onChangeStudentName: () => void;
}

type LibraryFilter = 'all' | 'todo' | 'done';

export function LibraryView({
  exams,
  attempts,
  activeDraft,
  isAdmin,
  userRole,
  ctvPermissions,
  student,
  nameLocked = false,
  loading,
  seeding,
  onRefresh,
  onSeedSamples,
  onStartExam,
  onResumeDraft,
  onDiscardDraft,
  onEditExam,
  onDeleteExam,
  onTogglePublish,
  examStatsMap,
  onToggleViewCountVisibility,
  onOpenCreate,
  onChangeStudentName,
}: LibraryViewProps) {
  const [query, setQuery] = useState('');
  const [filter, setFilter] = useState<LibraryFilter>('all');
  const [examToDelete, setExamToDelete] = useState<Exam | null>(null);

  const isCtv = userRole === 'ctv' || Boolean(!isAdmin && ctvPermissions);
  const ctvAllowedSet = useMemo(
    () => new Set(ctvPermissions?.allowedExamIds || []),
    [ctvPermissions]
  );
  const ctvPermLabels = useMemo(() => {
    const labels: string[] = [];
    if (ctvPermissions?.canSelectAnswer) labels.push('Chọn đáp án đúng');
    if (ctvPermissions?.canEditQuestion) labels.push('Sửa câu hỏi');
    if (ctvPermissions?.canEditAnswer) labels.push('Sửa nội dung đáp án');
    return labels;
  }, [ctvPermissions]);
  const hasAnyCtvPerm = ctvPermLabels.length > 0;

  const visibleExams = useMemo(
    () => (isAdmin || isCtv ? exams : exams.filter((e) => e.isPublished !== false)),
    [exams, isAdmin, isCtv]
  );

  const statsByExam = useMemo(() => {
    const map: Record<string, { count: number; bestScore: number; lastAt: number }> = {};
    for (const att of attempts) {
      const prev = map[att.examId];
      if (!prev) {
        map[att.examId] = { count: 1, bestScore: att.score, lastAt: att.finishedAt };
      } else {
        prev.count += 1;
        if (att.score > prev.bestScore) prev.bestScore = att.score;
        if (att.finishedAt > prev.lastAt) prev.lastAt = att.finishedAt;
      }
    }
    return map;
  }, [attempts]);

  const summary = useMemo(() => {
    const totalQuestions = visibleExams.reduce((acc, e) => acc + e.questions.length, 0);
    const publishedCount = visibleExams.filter((e) => e.isPublished !== false).length;
    const avgScore =
      attempts.length > 0
        ? attempts.reduce((acc, a) => acc + a.score, 0) / attempts.length
        : null;
    return {
      totalExams: visibleExams.length,
      publishedCount,
      totalQuestions,
      totalAttempts: attempts.length,
      avgScore,
    };
  }, [visibleExams, attempts]);

  const filteredExams = useMemo(() => {
    const q = query.trim().toLowerCase();
    return visibleExams
      .filter((exam) => {
        const done = Boolean(statsByExam[exam.id]?.count);
        if (filter === 'done' && !done) return false;
        if (filter === 'todo' && done) return false;
        if (!q) return true;
        return (
          exam.title.toLowerCase().includes(q) ||
          (exam.description || '').toLowerCase().includes(q) ||
          (exam.sourceName || '').toLowerCase().includes(q)
        );
      })
      .sort((a, b) => b.updatedAt - a.updatedAt);
  }, [visibleExams, filter, query, statsByExam]);

  const draftExam = activeDraft ? visibleExams.find((e) => e.id === activeDraft.examId) : null;

  return (
    <main className="max-w-[1280px] mx-auto px-3 sm:px-6 pt-5 sm:pt-8 pb-12 sm:pb-16 animate-panel-enter">
      {/* Header customized cleanly by role */}
      <section className="flex flex-col lg:flex-row lg:items-end justify-between gap-4 sm:gap-6 pb-5 sm:pb-7 border-b border-[var(--border-hairline)]">
        <div className="max-w-2xl">
          {isAdmin ? (
            <>
              <h1 className="text-xl sm:text-3xl font-extrabold tracking-tight text-[var(--text-primary)] text-balance">
                Quản lý đề thi TestLQD
              </h1>
              <p className="mt-1.5 sm:mt-2 text-xs sm:text-[15px] text-[var(--text-secondary)] leading-relaxed">
                Bạn đang ở chế độ Quản trị viên. Tải file Word (.docx) hoặc dán văn bản để xuất bản đề cho học sinh làm bài.
              </p>
            </>
          ) : isCtv ? (
            <>
              <h1 className="text-xl sm:text-3xl font-extrabold tracking-tight text-[var(--text-primary)] text-balance">
                Chế độ Cộng tác viên (CTV)
              </h1>
              <p className="mt-1.5 sm:mt-2 text-xs sm:text-[15px] text-[var(--text-secondary)] leading-relaxed">
                {hasAnyCtvPerm
                  ? `Quyền được cấp: ${ctvPermLabels.join(' · ')}. Các đề đã lưu hoặc có sẵn không được giao sẽ ở chế độ chỉ xem.`
                  : 'Tài khoản CTV chưa được bật quyền chỉnh sửa nào. Mọi đề thi hiện ở chế độ chỉ xem.'}
              </p>
            </>
          ) : (
            <>
              <h1 className="text-xl sm:text-3xl font-extrabold tracking-tight text-[var(--text-primary)] text-balance">
                Xin chào, {student?.name || 'Thí sinh'}
              </h1>
              <p className="mt-1.5 sm:mt-2 text-xs sm:text-[15px] text-[var(--text-secondary)] leading-relaxed">
                {student?.className ? `Lớp ${student.className} · ` : ''}Chọn một đề thi bên dưới để bắt đầu làm bài ngay.
              </p>
            </>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2.5 shrink-0">
          <button
            type="button"
            onClick={onRefresh}
            disabled={loading}
            className="inline-flex items-center gap-1.5 px-3.5 py-2.5 text-sm font-semibold text-[var(--text-primary)] bg-[var(--bg-surface)] border border-[var(--border-hairline)] rounded-[10px] hover:bg-[var(--bg-subtle)] disabled:opacity-60 transition-colors whitespace-nowrap shrink-0"
          >
            <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
            Làm mới
          </button>

          {isAdmin ? (
            <>
              <button
                type="button"
                onClick={() => onOpenCreate('docx')}
                className="inline-flex items-center gap-2 px-4 py-2.5 text-sm font-semibold text-[var(--accent-fg)] bg-[var(--accent)] rounded-[10px] hover:bg-[var(--accent-hover)] active:scale-[0.98] transition-[background-color,transform] whitespace-nowrap shrink-0"
              >
                <Upload className="w-4 h-4" />
                Tải file Word (.docx)
              </button>
              <button
                type="button"
                onClick={() => onOpenCreate('text')}
                className="inline-flex items-center gap-2 px-4 py-2.5 text-sm font-semibold text-[var(--text-primary)] bg-[var(--bg-surface)] border border-[var(--border-hairline)] rounded-[10px] hover:bg-[var(--bg-subtle)] active:scale-[0.98] transition-[background-color,transform] whitespace-nowrap shrink-0"
              >
                <FileText className="w-4 h-4" />
                Dán văn bản
              </button>
            </>
          ) : isCtv ? null : (
            <button
              type="button"
              disabled={nameLocked}
              onClick={onChangeStudentName}
              title={nameLocked ? 'Quản trị viên đã khóa cứng tên người dùng của bạn' : 'Đổi tên thí sinh'}
              className="inline-flex items-center gap-1.5 px-4 py-2.5 text-sm font-semibold text-[var(--text-primary)] bg-[var(--bg-surface)] border border-[var(--border-hairline)] rounded-[10px] hover:bg-[var(--bg-subtle)] disabled:opacity-60 disabled:cursor-not-allowed transition-colors whitespace-nowrap shrink-0"
            >
              {nameLocked ? <Lock className="w-4 h-4" /> : <UserRound className="w-4 h-4" />}
              {nameLocked ? 'Đã khóa tên' : 'Đổi tên'}
            </button>
          )}
        </div>
      </section>

      {/* Resume unfinished exam draft banner */}
      {activeDraft && draftExam ? (
        <section className="mt-6 jf-card p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-[var(--accent)]/35">
          <div>
            <p className="text-sm font-bold text-[var(--text-primary)]">
              Bạn có bài thi đang làm dở: {draftExam.title}
            </p>
            <p className="mt-1 text-xs text-[var(--text-muted)] tabular-nums">
              Đã trả lời {Object.keys(activeDraft.answers).length}/{activeDraft.questionOrder.length} câu · Còn lại{' '}
              {formatDuration(activeDraft.remainingSeconds)} ·{' '}
              {activeDraft.mode === 'practice' ? 'Luyện tập' : 'Thi thật'}
            </p>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={onDiscardDraft}
              className="px-3.5 py-2 text-xs font-semibold text-[var(--text-secondary)] bg-[var(--bg-surface)] border border-[var(--border-hairline)] rounded-[10px] hover:bg-[var(--bg-subtle)] transition-colors whitespace-nowrap shrink-0"
            >
              Hủy bài dở
            </button>
            <button
              type="button"
              onClick={onResumeDraft}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-[var(--accent-fg)] bg-[var(--accent)] rounded-[10px] hover:bg-[var(--accent-hover)] transition-colors whitespace-nowrap shrink-0"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              Làm tiếp ngay
            </button>
          </div>
        </section>
      ) : null}

      {/* Inline summary strip */}
      <section className="mt-4 sm:mt-6 grid grid-cols-2 md:grid-cols-4 gap-2.5 sm:gap-4">
        <div className="jf-card px-3.5 py-2.5 sm:px-5 sm:py-4">
          <p className="text-[11px] sm:text-xs font-medium text-[var(--text-muted)]">
            {isAdmin || isCtv ? 'Tổng số đề' : 'Đề đang mở'}
          </p>
          <p className="mt-1 sm:mt-1.5 text-lg sm:text-2xl font-bold text-[var(--text-primary)] font-mono tabular-nums">
            {summary.totalExams}
          </p>
        </div>
        <div className="jf-card px-3.5 py-2.5 sm:px-5 sm:py-4">
          <p className="text-[11px] sm:text-xs font-medium text-[var(--text-muted)]">
            {isAdmin ? 'Đề đang công khai' : isCtv ? 'Đề được phép sửa' : 'Tổng số câu hỏi'}
          </p>
          <p className="mt-1 sm:mt-1.5 text-lg sm:text-2xl font-bold text-[var(--text-primary)] font-mono tabular-nums">
            {isAdmin
              ? summary.publishedCount
              : isCtv
                ? hasAnyCtvPerm
                  ? visibleExams.filter((e) => ctvAllowedSet.has(e.id)).length
                  : 0
                : summary.totalQuestions}
          </p>
        </div>
        <div className="jf-card px-3.5 py-2.5 sm:px-5 sm:py-4">
          <p className="text-[11px] sm:text-xs font-medium text-[var(--text-muted)]">
            {isAdmin || isCtv ? 'Tổng số câu hỏi' : 'Bài đã nộp'}
          </p>
          <p className="mt-1 sm:mt-1.5 text-lg sm:text-2xl font-bold text-[var(--text-primary)] font-mono tabular-nums">
            {isAdmin || isCtv ? summary.totalQuestions : summary.totalAttempts}
          </p>
        </div>
        <div className="jf-card px-3.5 py-2.5 sm:px-5 sm:py-4">
          <p className="text-[11px] sm:text-xs font-medium text-[var(--text-muted)]">
            {isCtv ? 'Quyền chỉnh sửa' : 'Điểm trung bình'}
          </p>
          <p className="mt-1 sm:mt-1.5 text-lg sm:text-2xl font-bold text-[var(--accent)] font-mono tabular-nums">
            {isCtv
              ? `${ctvPermLabels.length}/3`
              : summary.avgScore !== null
                ? `${summary.avgScore.toFixed(2)}`
                : '—'}
          </p>
        </div>
      </section>

      {/* Search & filter bar */}
      <section className="mt-5 sm:mt-8 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 sm:gap-3">
        <div className="relative flex-1 max-w-md">
          <Search className="w-4 h-4 text-[var(--text-muted)] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Tìm đề thi theo tên..."
            aria-label="Tìm đề thi"
            className="jf-input w-full h-10 pl-10 pr-4 text-sm"
          />
        </div>

        <div className="flex items-center gap-1 p-1 bg-[var(--bg-subtle)] border border-[var(--border-hairline)] rounded-[10px] self-start sm:self-auto">
          {(
            [
              { id: 'all', label: 'Tất cả' },
              { id: 'todo', label: 'Chưa làm' },
              { id: 'done', label: 'Đã làm' },
            ] as const
          ).map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => setFilter(item.id)}
              className={`px-3.5 py-1.5 text-xs font-semibold rounded-[8px] transition-colors whitespace-nowrap shrink-0 ${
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

      {/* Exam grid */}
      {loading && visibleExams.length === 0 ? (
        <section className="mt-6 grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {[1, 2, 3].map((k) => (
            <div key={k} className="jf-card p-5 h-52 animate-pulse" />
          ))}
        </section>
      ) : filteredExams.length === 0 ? (
        <section className="mt-6 jf-card px-6 py-16 text-center">
          <p className="text-base font-bold text-[var(--text-primary)]">
            {visibleExams.length === 0
              ? isAdmin
                ? 'Kho đề thi đang trống'
                : 'Chưa có đề thi nào được mở'
              : 'Không tìm thấy đề thi phù hợp'}
          </p>
          <p className="mt-1.5 text-sm text-[var(--text-muted)] max-w-md mx-auto">
            {visibleExams.length === 0
              ? isAdmin
                ? 'Tải file Word (.docx), dán văn bản hoặc bấm khởi tạo 2 đề mẫu để học sinh có thể vào thi ngay.'
                : 'Quản trị viên chưa công khai đề thi nào. Vui lòng quay lại hoặc bấm Làm mới sau ít phút.'
              : 'Thử thay đổi từ khóa tìm kiếm hoặc chọn bộ lọc "Tất cả".'}
          </p>
          {isAdmin && visibleExams.length === 0 ? (
            <div className="mt-5 flex flex-wrap items-center justify-center gap-2.5">
              <button
                type="button"
                onClick={() => onOpenCreate('docx')}
                className="inline-flex items-center gap-2 px-4 py-2.5 text-sm font-semibold text-[var(--accent-fg)] bg-[var(--accent)] rounded-[10px] hover:bg-[var(--accent-hover)] transition-colors whitespace-nowrap"
              >
                <Plus className="w-4 h-4" />
                Tạo đề thi mới
              </button>
              <button
                type="button"
                disabled={seeding}
                onClick={onSeedSamples}
                className="inline-flex items-center gap-2 px-4 py-2.5 text-sm font-semibold text-[var(--text-primary)] bg-[var(--bg-surface)] border border-[var(--border-hairline)] rounded-[10px] hover:bg-[var(--bg-subtle)] disabled:opacity-60 transition-colors whitespace-nowrap"
              >
                <Sparkles className="w-4 h-4 text-[var(--accent)]" />
                {seeding ? 'Đang khởi tạo...' : 'Nạp 2 đề minh họa'}
              </button>
            </div>
          ) : null}
        </section>
      ) : (
        <section className="mt-4 sm:mt-5 grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3 sm:gap-4">
          {filteredExams.map((exam) => {
            const st = statsByExam[exam.id];
            const mcqCount = exam.questions.filter((q) => q.type === 'mcq').length;
            const multiMcqCount = exam.questions.filter((q) => q.type === 'multi_mcq').length;
            const tfCount = exam.questions.filter((q) => q.type === 'true_false').length;
            const shortCount = exam.questions.filter((q) => q.type === 'short_answer').length;
            const typeParts: string[] = [];
            if (mcqCount > 0) typeParts.push(`${mcqCount} trắc nghiệm`);
            if (multiMcqCount > 0) typeParts.push(`${multiMcqCount} nhiều lựa chọn`);
            if (tfCount > 0) typeParts.push(`${tfCount} đúng/sai`);
            if (shortCount > 0) typeParts.push(`${shortCount} trả lời ngắn`);
            const published = exam.isPublished !== false;
            const canEditThisExam = isCtv && hasAnyCtvPerm && ctvAllowedSet.has(exam.id);

            return (
              <article
                key={exam.id}
                className={`jf-card p-3.5 sm:p-5 flex flex-col justify-between transition-[border-color] duration-150 ${
                  !published && (isAdmin || isCtv)
                    ? 'border-[var(--amber)]/50'
                    : canEditThisExam
                      ? 'border-[var(--accent)]/35 hover:border-[var(--accent)]/60'
                      : 'hover:border-[var(--border-strong)]'
                }`}
              >
                <div>
                  <p className="text-xs font-medium text-[var(--text-muted)] truncate">
                    {isAdmin || isCtv ? (
                      <>
                        <span className={published ? 'text-[var(--success)] font-semibold' : 'text-[var(--amber)] font-semibold'}>
                          {published ? 'Đang mở' : 'Bản nháp'}
                        </span>
                        <span aria-hidden="true"> · </span>
                      </>
                    ) : null}
                    {formatVietnameseDate(exam.updatedAt)}
                  </p>

                  <div className="mt-2 flex items-start justify-between gap-2 min-h-[2.75rem]">
                    <h2 className="text-base font-bold text-[var(--text-primary)] leading-snug line-clamp-2">
                      {exam.title}
                    </h2>
                    <span className="shrink-0 text-xs font-semibold text-[var(--text-muted)] pt-0.5 whitespace-nowrap">
                      Lâm
                    </span>
                  </div>

                  <p className="mt-2 text-xs text-[var(--text-secondary)] tabular-nums flex flex-wrap items-center gap-x-1.5 gap-y-0.5">
                    <span>
                      {exam.questions.length} câu · {exam.settings.durationMinutes} phút
                      {exam.settings.shuffleQuestions ? ' · Đảo câu' : ''}
                    </span>
                    {(() => {
                      const stInfo = examStatsMap?.[exam.id];
                      const views = stInfo ? stInfo.viewCount : 0;
                      const showViews = stInfo ? stInfo.showViewCount : false;
                      if (isAdmin) {
                        const adminShow = stInfo ? stInfo.showViewCount : true;
                        return (
                          <>
                            <span aria-hidden="true" className="text-[var(--text-muted)]">·</span>
                            {onToggleViewCountVisibility ? (
                              <button
                                type="button"
                                onClick={() => onToggleViewCountVisibility(exam.id, !adminShow)}
                                title={
                                  adminShow
                                    ? 'Học sinh đang thấy lượt truy cập — bấm để ẩn'
                                    : 'Đang ẩn lượt truy cập với học sinh — bấm để công khai'
                                }
                                className={`inline-flex items-center gap-1 font-mono font-semibold hover:underline transition-colors ${
                                  adminShow ? 'text-[var(--accent)]' : 'text-[var(--text-muted)]'
                                }`}
                              >
                                {adminShow ? <Eye className="w-3 h-3" /> : <EyeOff className="w-3 h-3" />}
                                {views} lượt xem
                              </button>
                            ) : (
                              <span className="font-mono font-medium text-[var(--text-muted)]">
                                {views} lượt xem
                              </span>
                            )}
                          </>
                        );
                      }
                      if (showViews) {
                        return (
                          <>
                            <span aria-hidden="true" className="text-[var(--text-muted)]">·</span>
                            <span className="inline-flex items-center gap-1 font-mono font-medium text-[var(--text-muted)]">
                              <Eye className="w-3 h-3" />
                              {views} lượt truy cập
                            </span>
                          </>
                        );
                      }
                      return null;
                    })()}
                  </p>

                  {typeParts.length > 0 ? (
                    <p className="mt-1 text-xs text-[var(--text-muted)] tabular-nums truncate">
                      {typeParts.join(' · ')}
                    </p>
                  ) : null}

                  <p className="mt-3 text-xs font-medium tabular-nums text-[var(--text-secondary)]">
                    {st ? (
                      <>
                        Bạn đã làm {st.count} lượt · Cao nhất{' '}
                        <span className="font-mono font-semibold text-[var(--success)]">
                          {st.bestScore.toFixed(2)}/{exam.settings.totalPoints}
                        </span>
                      </>
                    ) : (
                      <span className="text-[var(--text-muted)]">Chưa làm lần nào</span>
                    )}
                  </p>
                </div>

                <div className="mt-5 pt-4 border-t border-[var(--border-hairline)] flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => onStartExam(exam, 'exam')}
                      className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-[var(--accent-fg)] bg-[var(--accent)] rounded-[10px] hover:bg-[var(--accent-hover)] active:scale-[0.98] transition-[background-color,transform] whitespace-nowrap shrink-0"
                    >
                      <Play className="w-3.5 h-3.5" />
                      Thi thật
                    </button>
                    <button
                      type="button"
                      onClick={() => onStartExam(exam, 'practice')}
                      className="px-3 py-2 text-xs font-semibold text-[var(--text-primary)] bg-[var(--bg-subtle)] rounded-[10px] hover:bg-[var(--bg-hover)] transition-colors whitespace-nowrap shrink-0"
                    >
                      Luyện tập
                    </button>
                  </div>

                  {isAdmin ? (
                    <div className="flex items-center gap-1 shrink-0">
                      <button
                        type="button"
                        onClick={() => onTogglePublish(exam.id, !published)}
                        title={published ? 'Ẩn đề khỏi học sinh' : 'Công khai cho học sinh'}
                        aria-label={published ? `Ẩn ${exam.title}` : `Công khai ${exam.title}`}
                        className="p-2 text-[var(--text-muted)] hover:text-[var(--amber)] hover:bg-[var(--amber-soft)] rounded-[8px] transition-colors"
                      >
                        {published ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                      </button>
                      <button
                        type="button"
                        onClick={() => onEditExam(exam)}
                        title="Chỉnh sửa đề"
                        aria-label={`Chỉnh sửa ${exam.title}`}
                        className="p-2 text-[var(--text-muted)] hover:text-[var(--accent)] hover:bg-[var(--accent-soft)] rounded-[8px] transition-colors"
                      >
                        <Pencil className="w-4 h-4" />
                      </button>
                      <button
                        type="button"
                        onClick={() => setExamToDelete(exam)}
                        title="Xóa đề"
                        aria-label={`Xóa ${exam.title}`}
                        className="p-2 text-[var(--text-muted)] hover:text-[var(--danger)] hover:bg-[var(--danger-soft)] rounded-[8px] transition-colors"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  ) : canEditThisExam ? (
                    <div className="flex items-center gap-1.5 shrink-0">
                      <span className="text-[11px] font-semibold text-[var(--accent)] whitespace-nowrap hidden sm:inline">
                        Được sửa
                      </span>
                      <button
                        type="button"
                        onClick={() => onEditExam(exam)}
                        title="Chỉnh sửa đề được cấp quyền"
                        aria-label={`Chỉnh sửa ${exam.title}`}
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-semibold text-[var(--accent)] bg-[var(--accent-soft)] rounded-[8px] hover:opacity-90 transition-opacity whitespace-nowrap"
                      >
                        <Pencil className="w-3.5 h-3.5" />
                        Sửa
                      </button>
                    </div>
                  ) : isCtv ? (
                    <span className="inline-flex items-center gap-1 text-[11px] font-medium text-[var(--text-muted)] shrink-0 whitespace-nowrap">
                      <Lock className="w-3.5 h-3.5" />
                      Chỉ xem
                    </span>
                  ) : null}
                </div>
              </article>
            );
          })}
        </section>
      )}

      {isAdmin ? (
        <ConfirmModal
          open={Boolean(examToDelete)}
          title="Xóa đề thi"
          description={`Bạn chắc chắn muốn xóa đề "${examToDelete?.title || ''}" khỏi hệ thống? Học sinh sẽ không thể truy cập đề này nữa.`}
          confirmLabel="Xóa đề"
          cancelLabel="Giữ lại"
          variant="danger"
          onCancel={() => setExamToDelete(null)}
          onConfirm={() => {
            if (examToDelete) {
              onDeleteExam(examToDelete.id);
            }
            setExamToDelete(null);
          }}
        />
      ) : null}
    </main>
  );
}
