import { useMemo, useState } from 'react';
import {
  Ban,
  CheckCircle2,
  Clock,
  Eye,
  EyeOff,
  Globe,
  RefreshCw,
  Search,
  Trash2,
  Users,
} from 'lucide-react';
import type {
  DeviceRecord,
  Exam,
  ExamSession,
  ExamStats,
  RemoteAttempt,
} from '../types/exam';
import { formatVietnameseDate } from '../utils/examParser';
import { ConfirmModal } from './ConfirmModal';

interface AdminStatsViewProps {
  exams: Exam[];
  examStatsMap: Record<string, ExamStats>;
  sessions: ExamSession[];
  attempts: RemoteAttempt[];
  devices: DeviceRecord[];
  loading: boolean;
  onRefresh: () => void;
  onToggleExamPublish: (examId: string, nextPublished: boolean) => Promise<void> | void;
  onToggleViewCountVisibility: (examId: string, nextVisible: boolean) => Promise<void> | void;
  onDeleteSession: (sessionId: string) => Promise<void> | void;
  onQuickBanStudent?: (params: {
    targetName: string;
    targetClass: string;
    reason: string;
  }) => Promise<void>;
  onOpenResults?: () => void;
  onOpenDevices?: () => void;
}

type StatsTab = 'abandoned' | 'visited_only' | 'submitted';

function normalizeKey(name: string, className: string): string {
  const n = name.trim().toLowerCase().replace(/\s+/g, ' ');
  const c = className.trim().toLowerCase().replace(/\s+/g, ' ');
  return `${n}::${c}`;
}

export function AdminStatsView({
  exams,
  examStatsMap,
  sessions,
  attempts,
  devices,
  loading,
  onRefresh,
  onToggleExamPublish,
  onToggleViewCountVisibility,
  onDeleteSession,
  onQuickBanStudent,
  onOpenResults,
  onOpenDevices,
}: AdminStatsViewProps) {
  const [activeTab, setActiveTab] = useState<StatsTab>('abandoned');
  const [examFilter, setExamFilter] = useState<string>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [busyKey, setBusyKey] = useState<string | null>(null);
  const [sessionToDelete, setSessionToDelete] = useState<ExamSession | null>(null);
  const [banTarget, setBanTarget] = useState<{
    name: string;
    className: string;
  } | null>(null);
  const [banReason, setBanReason] = useState('');
  const [notice, setNotice] = useState<string | null>(null);

  const inProgressSessions = useMemo(
    () =>
      sessions
        .filter((s) => s.status === 'in_progress')
        .sort((a, b) => b.updatedAt - a.updatedAt),
    [sessions]
  );

  // Cross-reference historical & current devices that have zero submitted attempts and zero sessions
  const visitedOnlyDevices = useMemo(() => {
    const attemptKeys = new Set<string>();
    const attemptNames = new Set<string>();
    for (const a of attempts) {
      attemptKeys.add(normalizeKey(a.studentName, a.studentClass));
      const cleanName = a.studentName.trim().toLowerCase().replace(/\s+/g, ' ');
      if (cleanName) attemptNames.add(cleanName);
    }
    const sessionDeviceIds = new Set(sessions.map((s) => s.deviceId));
    const sessionKeys = new Set(
      sessions.map((s) => normalizeKey(s.studentName, s.studentClass))
    );

    return devices
      .filter((d) => {
        if (sessionDeviceIds.has(d.deviceId)) return false;
        const cleanName = d.studentName.trim().toLowerCase().replace(/\s+/g, ' ');
        if (!cleanName) return true;
        const key = normalizeKey(d.studentName, d.studentClass);
        if (attemptKeys.has(key) || sessionKeys.has(key)) return false;
        // Fallback match by name if class was left blank on either side
        if (!d.studentClass.trim() && attemptNames.has(cleanName)) return false;
        return true;
      })
      .sort((a, b) => b.lastSeenAt - a.lastSeenAt);
  }, [attempts, devices, sessions]);

  const examRows = useMemo(() => {
    const attemptsByExam: Record<string, number> = {};
    for (const a of attempts) {
      attemptsByExam[a.examId] = (attemptsByExam[a.examId] || 0) + 1;
    }
    const inProgressByExam: Record<string, number> = {};
    for (const s of inProgressSessions) {
      inProgressByExam[s.examId] = (inProgressByExam[s.examId] || 0) + 1;
    }
    return exams
      .map((exam) => {
        const st = examStatsMap[exam.id];
        const submittedCount = attemptsByExam[exam.id] || 0;
        const abandonedCount = inProgressByExam[exam.id] || 0;
        const recordedViews = st ? st.viewCount : 0;
        const effectiveViews = Math.max(recordedViews, submittedCount + abandonedCount);
        const showViewCount = st ? st.showViewCount : true;
        const published = exam.isPublished !== false;
        const totalEngaged = submittedCount + abandonedCount;
        const completionRate =
          totalEngaged > 0
            ? Math.round((submittedCount / totalEngaged) * 100)
            : null;

        return {
          exam,
          published,
          showViewCount,
          recordedViews,
          effectiveViews,
          submittedCount,
          abandonedCount,
          completionRate,
        };
      })
      .sort((a, b) => b.effectiveViews - a.effectiveViews || b.exam.updatedAt - a.exam.updatedAt);
  }, [attempts, examStatsMap, exams, inProgressSessions]);

  const totals = useMemo(() => {
    const totalViews = examRows.reduce((sum, r) => sum + r.recordedViews, 0);
    return {
      totalViews,
      submitted: attempts.length,
      abandoned: inProgressSessions.length,
      visitedOnly: visitedOnlyDevices.length,
    };
  }, [attempts.length, examRows, inProgressSessions.length, visitedOnlyDevices.length]);

  const filteredAbandoned = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return inProgressSessions.filter((s) => {
      if (examFilter !== 'all' && s.examId !== examFilter) return false;
      if (!q) return true;
      return (
        s.studentName.toLowerCase().includes(q) ||
        s.studentClass.toLowerCase().includes(q) ||
        s.examTitle.toLowerCase().includes(q)
      );
    });
  }, [examFilter, inProgressSessions, searchQuery]);

  const filteredVisitedOnly = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return visitedOnlyDevices.filter((d) => {
      if (!q) return true;
      return (
        d.studentName.toLowerCase().includes(q) ||
        d.studentClass.toLowerCase().includes(q) ||
        d.deviceName.toLowerCase().includes(q)
      );
    });
  }, [searchQuery, visitedOnlyDevices]);

  const filteredSubmitted = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return attempts.filter((a) => {
      if (examFilter !== 'all' && a.examId !== examFilter) return false;
      if (!q) return true;
      return (
        a.studentName.toLowerCase().includes(q) ||
        a.studentClass.toLowerCase().includes(q) ||
        a.examTitle.toLowerCase().includes(q)
      );
    });
  }, [attempts, examFilter, searchQuery]);

  const handleTogglePublish = async (examId: string, nextPublished: boolean) => {
    setBusyKey(`pub_${examId}`);
    try {
      await onToggleExamPublish(examId, nextPublished);
      setNotice(nextPublished ? 'Đã công khai đề thi cho học sinh.' : 'Đã ẩn đề thi khỏi học sinh.');
    } finally {
      setBusyKey(null);
    }
  };

  const handleToggleViewVis = async (examId: string, nextVisible: boolean) => {
    setBusyKey(`view_${examId}`);
    try {
      await onToggleViewCountVisibility(examId, nextVisible);
      setNotice(
        nextVisible
          ? 'Đã công khai số lượt truy cập trên thẻ đề.'
          : 'Đã ẩn số lượt truy cập với học sinh (chỉ Admin nhìn thấy).'
      );
    } finally {
      setBusyKey(null);
    }
  };

  return (
    <main className="max-w-[1280px] mx-auto px-3 sm:px-6 pt-5 sm:pt-8 pb-12 sm:pb-16 animate-panel-enter">
      {/* Header */}
      <section className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 pb-5 border-b border-[var(--border-hairline)]">
        <div>
          <h1 className="text-xl sm:text-3xl font-extrabold tracking-tight text-[var(--text-primary)]">
            Thống kê truy cập &amp; Bỏ dở
          </h1>
          <p className="mt-1.5 text-xs sm:text-sm text-[var(--text-secondary)] max-w-2xl leading-relaxed">
            Theo dõi lượt mở đề, học sinh vô làm nhưng chưa nộp và đối chiếu thiết bị cũ đã ghé web chưa có bài nộp. Bấm công tắc trên từng đề để ẩn/công khai cả đề thi lẫn số lượt truy cập.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          {onOpenDevices ? (
            <button
              type="button"
              onClick={onOpenDevices}
              className="inline-flex items-center gap-1.5 px-3.5 py-2.5 text-xs sm:text-sm font-semibold text-[var(--danger)] bg-[var(--danger-soft)] border border-[var(--danger)]/30 rounded-[10px] hover:opacity-90 transition-opacity whitespace-nowrap"
            >
              <Ban className="w-4 h-4" />
              Ban / Khóa tên
            </button>
          ) : null}
          <button
            type="button"
            onClick={onRefresh}
            disabled={loading}
            className="inline-flex items-center gap-1.5 px-3.5 py-2.5 text-xs sm:text-sm font-semibold text-[var(--text-primary)] bg-[var(--bg-surface)] border border-[var(--border-hairline)] rounded-[10px] hover:bg-[var(--bg-subtle)] disabled:opacity-60 transition-colors whitespace-nowrap"
          >
            <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
            Làm mới
          </button>
        </div>
      </section>

      {notice ? (
        <div className="mt-4 p-3 rounded-[10px] bg-[var(--success-soft)] border border-[var(--success)]/30 text-xs font-medium text-[var(--success)] flex items-center justify-between gap-3">
          <span>{notice}</span>
          <button
            type="button"
            onClick={() => setNotice(null)}
            className="font-semibold hover:underline shrink-0"
          >
            Đóng
          </button>
        </div>
      ) : null}

      {/* Summary KPI cards */}
      <section className="mt-5 grid grid-cols-2 lg:grid-cols-4 gap-2.5 sm:gap-4">
        <div className="jf-card px-4 py-3.5 sm:px-5 sm:py-4">
          <p className="text-[11px] sm:text-xs font-medium text-[var(--text-muted)]">
            Lượt mở đề đã ghi
          </p>
          <p className="mt-1 text-xl sm:text-2xl font-bold text-[var(--text-primary)] font-mono tabular-nums">
            {totals.totalViews}
          </p>
        </div>
        <div className="jf-card px-4 py-3.5 sm:px-5 sm:py-4">
          <p className="text-[11px] sm:text-xs font-medium text-[var(--text-muted)]">
            Đã nộp bài
          </p>
          <p className="mt-1 text-xl sm:text-2xl font-bold text-[var(--success)] font-mono tabular-nums">
            {totals.submitted}
          </p>
        </div>
        <div className="jf-card px-4 py-3.5 sm:px-5 sm:py-4">
          <p className="text-[11px] sm:text-xs font-medium text-[var(--text-muted)]">
            Vô làm nhưng chưa nộp
          </p>
          <p className="mt-1 text-xl sm:text-2xl font-bold text-[var(--amber)] font-mono tabular-nums">
            {totals.abandoned}
          </p>
        </div>
        <div className="jf-card px-4 py-3.5 sm:px-5 sm:py-4">
          <p className="text-[11px] sm:text-xs font-medium text-[var(--text-muted)]">
            Vào web chưa làm bài
          </p>
          <p className="mt-1 text-xl sm:text-2xl font-bold text-[var(--accent)] font-mono tabular-nums">
            {totals.visitedOnly}
          </p>
        </div>
      </section>

      <p className="mt-2.5 text-[11px] text-[var(--text-muted)]">
        Lưu ý: Phiên bản cũ trước đây chưa ghi lịch sử lượt mở từng đề nên cột <strong>Lượt truy cập</strong> và tab <strong>Vô làm chưa nộp</strong> được ghi nhận chính xác kể từ lúc cập nhật; tab <strong>Vào web chưa làm bài</strong> vẫn đối chiếu đầy đủ từ các thiết bị đã lưu trước đó.
      </p>

      {/* Per-exam table & visibility toggles */}
      <section className="mt-6 jf-card overflow-hidden">
        <div className="px-4 py-3.5 sm:px-5 sm:py-4 border-b border-[var(--border-hairline)] flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <div>
            <h2 className="text-sm sm:text-base font-bold text-[var(--text-primary)]">
              Thống kê &amp; Ẩn / Công khai từng đề thi
            </h2>
            <p className="text-xs text-[var(--text-muted)] mt-0.5">
              Hai công tắc độc lập: ẩn/mở đề thi và ẩn/hiện số lượt truy cập với học sinh.
            </p>
          </div>
          <span className="text-xs font-mono font-semibold text-[var(--text-muted)] tabular-nums">
            {examRows.length} đề thi
          </span>
        </div>

        {examRows.length === 0 ? (
          <div className="p-8 text-center text-sm text-[var(--text-muted)]">
            Chưa có đề thi nào trong hệ thống.
          </div>
        ) : (
          <>
            {/* Desktop table */}
            <div className="hidden md:block overflow-x-auto">
              <table className="w-full text-left border-collapse text-sm">
                <thead>
                  <tr className="bg-[var(--bg-subtle)] border-b border-[var(--border-hairline)] text-xs font-semibold text-[var(--text-secondary)]">
                    <th className="py-3 px-4">Tên đề thi</th>
                    <th className="py-3 px-3 text-right whitespace-nowrap">Lượt truy cập</th>
                    <th className="py-3 px-3 text-right whitespace-nowrap">Chưa nộp</th>
                    <th className="py-3 px-3 text-right whitespace-nowrap">Đã nộp</th>
                    <th className="py-3 px-3 text-right whitespace-nowrap">Hoàn thành</th>
                    <th className="py-3 px-3 text-center whitespace-nowrap">Đề thi</th>
                    <th className="py-3 px-4 text-center whitespace-nowrap">Số lượt xem</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--border-hairline)]">
                  {examRows.map((row) => (
                    <tr key={row.exam.id} className="hover:bg-[var(--bg-subtle)]/50 transition-colors">
                      <td className="py-3 px-4 min-w-[220px] max-w-[340px]">
                        <p className="font-semibold text-[var(--text-primary)] truncate">
                          {row.exam.title}
                        </p>
                        <p className="text-[11px] text-[var(--text-muted)] tabular-nums">
                          {row.exam.questions.length} câu · Cập nhật {formatVietnameseDate(row.exam.updatedAt)}
                        </p>
                      </td>
                      <td className="py-3 px-3 text-right font-mono font-bold tabular-nums text-[var(--text-primary)]">
                        {row.recordedViews}
                      </td>
                      <td className="py-3 px-3 text-right font-mono font-semibold tabular-nums text-[var(--amber)]">
                        {row.abandonedCount}
                      </td>
                      <td className="py-3 px-3 text-right font-mono font-semibold tabular-nums text-[var(--success)]">
                        {row.submittedCount}
                      </td>
                      <td className="py-3 px-3 text-right font-mono text-xs font-semibold tabular-nums text-[var(--text-secondary)]">
                        {row.completionRate !== null ? `${row.completionRate}%` : '—'}
                      </td>
                      <td className="py-3 px-3 text-center">
                        <button
                          type="button"
                          disabled={busyKey === `pub_${row.exam.id}`}
                          onClick={() => void handleTogglePublish(row.exam.id, !row.published)}
                          className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-[8px] border text-xs font-semibold transition-colors whitespace-nowrap disabled:opacity-60 ${
                            row.published
                              ? 'bg-[var(--success-soft)] border-[var(--success)]/35 text-[var(--success)] hover:opacity-90'
                              : 'bg-[var(--amber-soft)] border-[var(--amber)]/35 text-[var(--amber)] hover:opacity-90'
                          }`}
                        >
                          {row.published ? (
                            <>
                              <Globe className="w-3.5 h-3.5" />
                              Công khai
                            </>
                          ) : (
                            <>
                              <EyeOff className="w-3.5 h-3.5" />
                              Đang ẩn
                            </>
                          )}
                        </button>
                      </td>
                      <td className="py-3 px-4 text-center">
                        <button
                          type="button"
                          disabled={busyKey === `view_${row.exam.id}`}
                          onClick={() => void handleToggleViewVis(row.exam.id, !row.showViewCount)}
                          className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-[8px] border text-xs font-semibold transition-colors whitespace-nowrap disabled:opacity-60 ${
                            row.showViewCount
                              ? 'bg-[var(--accent-soft)] border-[var(--accent)]/35 text-[var(--accent)] hover:opacity-90'
                              : 'bg-[var(--bg-subtle)] border-[var(--border-hairline)] text-[var(--text-muted)] hover:text-[var(--text-primary)]'
                          }`}
                        >
                          {row.showViewCount ? (
                            <>
                              <Eye className="w-3.5 h-3.5" />
                              Hiện lượt xem
                            </>
                          ) : (
                            <>
                              <EyeOff className="w-3.5 h-3.5" />
                              Ẩn lượt xem
                            </>
                          )}
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            {/* Mobile stacked cards */}
            <div className="md:hidden divide-y divide-[var(--border-hairline)]">
              {examRows.map((row) => (
                <div key={row.exam.id} className="p-3.5 space-y-2.5">
                  <div>
                    <p className="text-sm font-bold text-[var(--text-primary)] leading-snug">
                      {row.exam.title}
                    </p>
                    <p className="text-[11px] text-[var(--text-muted)] mt-0.5 tabular-nums">
                      Lượt mở: <strong className="font-mono text-[var(--text-primary)]">{row.recordedViews}</strong> · Chưa nộp:{' '}
                      <strong className="font-mono text-[var(--amber)]">{row.abandonedCount}</strong> · Đã nộp:{' '}
                      <strong className="font-mono text-[var(--success)]">{row.submittedCount}</strong>
                      {row.completionRate !== null ? ` (${row.completionRate}%)` : ''}
                    </p>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      disabled={busyKey === `pub_${row.exam.id}`}
                      onClick={() => void handleTogglePublish(row.exam.id, !row.published)}
                      className={`flex-1 inline-flex items-center justify-center gap-1.5 px-2.5 py-1.5 rounded-[8px] border text-xs font-semibold transition-colors disabled:opacity-60 ${
                        row.published
                          ? 'bg-[var(--success-soft)] border-[var(--success)]/35 text-[var(--success)]'
                          : 'bg-[var(--amber-soft)] border-[var(--amber)]/35 text-[var(--amber)]'
                      }`}
                    >
                      {row.published ? <Globe className="w-3.5 h-3.5" /> : <EyeOff className="w-3.5 h-3.5" />}
                      {row.published ? 'Đề: Công khai' : 'Đề: Đang ẩn'}
                    </button>
                    <button
                      type="button"
                      disabled={busyKey === `view_${row.exam.id}`}
                      onClick={() => void handleToggleViewVis(row.exam.id, !row.showViewCount)}
                      className={`flex-1 inline-flex items-center justify-center gap-1.5 px-2.5 py-1.5 rounded-[8px] border text-xs font-semibold transition-colors disabled:opacity-60 ${
                        row.showViewCount
                          ? 'bg-[var(--accent-soft)] border-[var(--accent)]/35 text-[var(--accent)]'
                          : 'bg-[var(--bg-subtle)] border-[var(--border-hairline)] text-[var(--text-muted)]'
                      }`}
                    >
                      {row.showViewCount ? <Eye className="w-3.5 h-3.5" /> : <EyeOff className="w-3.5 h-3.5" />}
                      {row.showViewCount ? 'Lượt xem: Hiện' : 'Lượt xem: Ẩn'}
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </>
        )}
      </section>

      {/* Funnel / User Tracking Tabs */}
      <section className="mt-7">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
          <div className="flex items-center gap-1 p-1 bg-[var(--bg-subtle)] border border-[var(--border-hairline)] rounded-[10px] overflow-x-auto self-start max-w-full">
            {(
              [
                {
                  id: 'abandoned',
                  label: `Vô làm chưa nộp (${inProgressSessions.length})`,
                  icon: Clock,
                },
                {
                  id: 'visited_only',
                  label: `Vào web chưa làm (${visitedOnlyDevices.length})`,
                  icon: Users,
                },
                {
                  id: 'submitted',
                  label: `Đã nộp bài (${attempts.length})`,
                  icon: CheckCircle2,
                },
              ] as const
            ).map((tab) => {
              const Icon = tab.icon;
              const active = activeTab === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setActiveTab(tab.id)}
                  className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-[8px] transition-colors whitespace-nowrap shrink-0 ${
                    active
                      ? 'bg-[var(--bg-surface)] text-[var(--text-primary)] shadow-sm'
                      : 'text-[var(--text-muted)] hover:text-[var(--text-primary)]'
                  }`}
                >
                  <Icon className="w-3.5 h-3.5 shrink-0" />
                  {tab.label}
                </button>
              );
            })}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {activeTab !== 'visited_only' ? (
              <select
                value={examFilter}
                onChange={(e) => setExamFilter(e.target.value)}
                aria-label="Lọc theo đề thi"
                className="jf-input h-9 px-3 text-xs bg-[var(--bg-surface)] max-w-[200px]"
              >
                <option value="all">Tất cả đề thi</option>
                {exams.map((ex) => (
                  <option key={ex.id} value={ex.id}>
                    {ex.title}
                  </option>
                ))}
              </select>
            ) : null}
            <div className="relative flex-1 sm:w-56">
              <Search className="w-3.5 h-3.5 text-[var(--text-muted)] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="search"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Tìm tên, lớp, đề..."
                className="jf-input w-full h-9 pl-8 pr-3 text-xs"
              />
            </div>
          </div>
        </div>

        {/* Tab 1: Abandoned / In-progress sessions */}
        {activeTab === 'abandoned' ? (
          <div className="mt-4 jf-card overflow-hidden">
            {loading && inProgressSessions.length === 0 ? (
              <div className="p-8 text-center text-sm text-[var(--text-muted)]">
                Đang tải danh sách...
              </div>
            ) : filteredAbandoned.length === 0 ? (
              <div className="p-10 text-center">
                <p className="text-sm font-bold text-[var(--text-primary)]">
                  Chưa có lượt nào vô làm mà chưa nộp
                </p>
                <p className="mt-1 text-xs text-[var(--text-muted)] max-w-md mx-auto">
                  Từ giờ mỗi khi học sinh bấm mở đề thi hoặc luyện tập mà chưa bấm nộp bài, hệ thống sẽ tự động ghi lại tại đây kèm số câu đã chọn dở.
                </p>
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse text-xs sm:text-sm">
                  <thead>
                    <tr className="bg-[var(--bg-subtle)] border-b border-[var(--border-hairline)] text-xs font-semibold text-[var(--text-secondary)]">
                      <th className="py-3 px-4">Thí sinh</th>
                      <th className="py-3 px-3">Lớp</th>
                      <th className="py-3 px-3">Đề thi</th>
                      <th className="py-3 px-3 whitespace-nowrap">Chế độ</th>
                      <th className="py-3 px-3 whitespace-nowrap">Câu làm dở</th>
                      <th className="py-3 px-3 whitespace-nowrap">Cập nhật gần nhất</th>
                      <th className="py-3 px-4 text-right whitespace-nowrap">Thao tác</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[var(--border-hairline)]">
                    {filteredAbandoned.map((s) => {
                      const pct = Math.round(
                        (s.answeredCount / Math.max(1, s.totalQuestions)) * 100
                      );
                      return (
                        <tr key={s.id} className="hover:bg-[var(--bg-subtle)]/50 transition-colors">
                          <td className="py-3 px-4 font-semibold text-[var(--text-primary)] whitespace-nowrap">
                            {s.studentName}
                          </td>
                          <td className="py-3 px-3 text-[var(--text-secondary)] whitespace-nowrap">
                            {s.studentClass || '—'}
                          </td>
                          <td className="py-3 px-3 text-[var(--text-secondary)] max-w-[240px] truncate">
                            {s.examTitle}
                          </td>
                          <td className="py-3 px-3 text-[var(--text-muted)] whitespace-nowrap">
                            {s.mode === 'practice' ? 'Luyện tập' : 'Thi thật'}
                          </td>
                          <td className="py-3 px-3 whitespace-nowrap">
                            <div className="flex items-center gap-2">
                              <span className="font-mono font-bold text-[var(--amber)] tabular-nums">
                                {s.answeredCount}/{s.totalQuestions}
                              </span>
                              <div className="w-16 h-1.5 rounded-full bg-[var(--bg-subtle)] overflow-hidden">
                                <div
                                  className="h-full bg-[var(--amber)] rounded-full"
                                  style={{ width: `${pct}%` }}
                                />
                              </div>
                            </div>
                          </td>
                          <td className="py-3 px-3 text-[var(--text-muted)] tabular-nums whitespace-nowrap">
                            {formatVietnameseDate(s.updatedAt)}
                          </td>
                          <td className="py-3 px-4 text-right whitespace-nowrap">
                            <div className="inline-flex items-center gap-1.5">
                              {onQuickBanStudent ? (
                                <button
                                  type="button"
                                  onClick={() => {
                                    setBanTarget({
                                      name: s.studentName,
                                      className: s.studentClass,
                                    });
                                    setBanReason('');
                                  }}
                                  className="inline-flex items-center gap-1 px-2 py-1 rounded-[7px] text-[11px] font-semibold text-[var(--danger)] bg-[var(--danger-soft)] hover:opacity-90 transition-opacity"
                                >
                                  <Ban className="w-3 h-3" />
                                  Ban
                                </button>
                              ) : null}
                              <button
                                type="button"
                                onClick={() => setSessionToDelete(s)}
                                title="Xóa bản ghi làm dở"
                                className="p-1.5 rounded-[7px] text-[var(--text-muted)] hover:text-[var(--danger)] hover:bg-[var(--danger-soft)] transition-colors"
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
            )}
          </div>
        ) : null}

        {/* Tab 2: Visited website without starting/submitting any exam */}
        {activeTab === 'visited_only' ? (
          <div className="mt-4 jf-card overflow-hidden">
            {loading && visitedOnlyDevices.length === 0 ? (
              <div className="p-8 text-center text-sm text-[var(--text-muted)]">
                Đang đối chiếu thiết bị...
              </div>
            ) : filteredVisitedOnly.length === 0 ? (
              <div className="p-10 text-center">
                <p className="text-sm font-bold text-[var(--text-primary)]">
                  Không có thiết bị nào chỉ vào xem mà chưa làm
                </p>
                <p className="mt-1 text-xs text-[var(--text-muted)]">
                  Mọi thiết bị đã ghé web đều đã mở đề hoặc nộp bài.
                </p>
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse text-xs sm:text-sm">
                  <thead>
                    <tr className="bg-[var(--bg-subtle)] border-b border-[var(--border-hairline)] text-xs font-semibold text-[var(--text-secondary)]">
                      <th className="py-3 px-4">Tên đã nhập</th>
                      <th className="py-3 px-3">Lớp</th>
                      <th className="py-3 px-3">Thiết bị</th>
                      <th className="py-3 px-3 whitespace-nowrap">Lần đầu ghé</th>
                      <th className="py-3 px-3 whitespace-nowrap">Ghé gần nhất</th>
                      <th className="py-3 px-4 text-right whitespace-nowrap">Thao tác</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[var(--border-hairline)]">
                    {filteredVisitedOnly.map((d) => (
                      <tr key={d.deviceId} className="hover:bg-[var(--bg-subtle)]/50 transition-colors">
                        <td className="py-3 px-4 font-semibold text-[var(--text-primary)] whitespace-nowrap">
                          {d.studentName || (
                            <span className="text-[var(--text-muted)] font-normal italic">
                              Chưa nhập tên
                            </span>
                          )}
                        </td>
                        <td className="py-3 px-3 text-[var(--text-secondary)] whitespace-nowrap">
                          {d.studentClass || '—'}
                        </td>
                        <td className="py-3 px-3 text-[var(--text-muted)] max-w-[200px] truncate">
                          {d.deviceName || 'Thiết bị'}
                        </td>
                        <td className="py-3 px-3 text-[var(--text-muted)] tabular-nums whitespace-nowrap">
                          {formatVietnameseDate(d.createdAt)}
                        </td>
                        <td className="py-3 px-3 text-[var(--text-muted)] tabular-nums whitespace-nowrap">
                          {formatVietnameseDate(d.lastSeenAt)}
                        </td>
                        <td className="py-3 px-4 text-right whitespace-nowrap">
                          <div className="inline-flex items-center gap-1.5">
                            {onQuickBanStudent && d.studentName.trim() ? (
                              <button
                                type="button"
                                onClick={() => {
                                  setBanTarget({
                                    name: d.studentName,
                                    className: d.studentClass,
                                  });
                                  setBanReason('');
                                }}
                                className="inline-flex items-center gap-1 px-2 py-1 rounded-[7px] text-[11px] font-semibold text-[var(--danger)] bg-[var(--danger-soft)] hover:opacity-90 transition-opacity"
                              >
                                <Ban className="w-3 h-3" />
                                Ban
                              </button>
                            ) : onOpenDevices ? (
                              <button
                                type="button"
                                onClick={onOpenDevices}
                                className="px-2 py-1 rounded-[7px] text-[11px] font-semibold text-[var(--accent)] bg-[var(--accent-soft)] hover:opacity-90 transition-opacity"
                              >
                                Quản lý
                              </button>
                            ) : null}
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        ) : null}

        {/* Tab 3: Submitted summary */}
        {activeTab === 'submitted' ? (
          <div className="mt-4 jf-card overflow-hidden">
            <div className="px-4 py-3 border-b border-[var(--border-hairline)] flex items-center justify-between gap-2 bg-[var(--bg-subtle)]/40">
              <p className="text-xs text-[var(--text-secondary)]">
                Hiển thị {filteredSubmitted.length} lượt đã nộp bài (từ trước tới nay).
              </p>
              {onOpenResults ? (
                <button
                  type="button"
                  onClick={onOpenResults}
                  className="text-xs font-semibold text-[var(--accent)] hover:underline whitespace-nowrap"
                >
                  Mở Bảng điểm chi tiết →
                </button>
              ) : null}
            </div>
            {filteredSubmitted.length === 0 ? (
              <div className="p-10 text-center text-sm text-[var(--text-muted)]">
                Chưa có bài nộp nào khớp bộ lọc.
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse text-xs sm:text-sm">
                  <thead>
                    <tr className="bg-[var(--bg-subtle)] border-b border-[var(--border-hairline)] text-xs font-semibold text-[var(--text-secondary)]">
                      <th className="py-3 px-4">Thí sinh</th>
                      <th className="py-3 px-3">Lớp</th>
                      <th className="py-3 px-3">Đề thi</th>
                      <th className="py-3 px-3 text-right whitespace-nowrap">Điểm</th>
                      <th className="py-3 px-4 text-right whitespace-nowrap">Thời gian nộp</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[var(--border-hairline)]">
                    {filteredSubmitted.slice(0, 100).map((a) => (
                      <tr key={a.id} className="hover:bg-[var(--bg-subtle)]/50 transition-colors">
                        <td className="py-3 px-4 font-semibold text-[var(--text-primary)] whitespace-nowrap">
                          {a.studentName}
                        </td>
                        <td className="py-3 px-3 text-[var(--text-secondary)] whitespace-nowrap">
                          {a.studentClass || '—'}
                        </td>
                        <td className="py-3 px-3 text-[var(--text-secondary)] max-w-[260px] truncate">
                          {a.examTitle}
                        </td>
                        <td className="py-3 px-3 text-right font-mono font-bold tabular-nums text-[var(--success)]">
                          {a.score.toFixed(2)}/{a.maxScore}
                        </td>
                        <td className="py-3 px-4 text-right text-[var(--text-muted)] tabular-nums whitespace-nowrap">
                          {formatVietnameseDate(a.createdAt)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        ) : null}
      </section>

      <ConfirmModal
        open={Boolean(sessionToDelete)}
        title="Xóa bản ghi làm dở"
        description={`Xóa phiên làm dở của "${sessionToDelete?.studentName || ''}" (${sessionToDelete?.examTitle || ''}) khỏi danh sách thống kê?`}
        confirmLabel="Xóa"
        cancelLabel="Hủy"
        variant="danger"
        onCancel={() => setSessionToDelete(null)}
        onConfirm={() => {
          if (sessionToDelete) {
            void onDeleteSession(sessionToDelete.id);
          }
          setSessionToDelete(null);
        }}
      />

      <ConfirmModal
        open={Boolean(banTarget)}
        title="Chặn tài khoản người dùng (Ban)"
        description={`Chặn "${banTarget?.name || ''}"${banTarget?.className ? ` · Lớp ${banTarget.className}` : ''} truy cập TestLQD trên mọi thiết bị?`}
        confirmLabel="Ban ngay"
        cancelLabel="Hủy"
        variant="danger"
        onCancel={() => setBanTarget(null)}
        onConfirm={() => {
          if (banTarget && onQuickBanStudent) {
            void onQuickBanStudent({
              targetName: banTarget.name,
              targetClass: banTarget.className,
              reason: banReason.trim(),
            }).then(() => {
              setNotice(`Đã chặn "${banTarget.name}" thành công.`);
            });
          }
          setBanTarget(null);
        }}
      >
        <div className="mt-3">
          <label className="block text-xs font-semibold text-[var(--text-secondary)] mb-1">
            Lý do chặn (tùy chọn)
          </label>
          <input
            type="text"
            value={banReason}
            onChange={(e) => setBanReason(e.target.value)}
            maxLength={300}
            placeholder="Ví dụ: Vào đề thoát nhiều lần, vi phạm quy chế..."
            className="jf-input w-full h-9 px-3 text-xs"
          />
        </div>
      </ConfirmModal>
    </main>
  );
}
