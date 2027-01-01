import { useMemo, useState } from 'react';
import { Ban, Download, RefreshCw, Search, Trash2 } from 'lucide-react';
import type { Exam, RemoteAttempt } from '../types/exam';
import { formatDuration, formatVietnameseDate } from '../utils/examParser';
import { ConfirmModal } from './ConfirmModal';

interface AdminResultsViewProps {
  exams: Exam[];
  attempts: RemoteAttempt[];
  loading: boolean;
  onRefresh: () => void;
  onDeleteAttempt: (attemptId: string) => void;
  onQuickBanStudent?: (params: {
    targetName: string;
    targetClass: string;
    reason: string;
  }) => Promise<void>;
  onOpenManageDevices?: () => void;
}

export function AdminResultsView({
  exams,
  attempts,
  loading,
  onRefresh,
  onDeleteAttempt,
  onQuickBanStudent,
  onOpenManageDevices,
}: AdminResultsViewProps) {
  const [query, setQuery] = useState('');
  const [examFilter, setExamFilter] = useState('all');
  const [modeFilter, setModeFilter] = useState<'all' | 'exam' | 'practice'>('all');
  const [deleting, setDeleting] = useState<RemoteAttempt | null>(null);
  const [banning, setBanning] = useState<RemoteAttempt | null>(null);
  const [banReason, setBanReason] = useState('');
  const [banStatusMsg, setBanStatusMsg] = useState<string | null>(null);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return attempts.filter((att) => {
      if (examFilter !== 'all' && att.examId !== examFilter) return false;
      if (modeFilter !== 'all' && att.mode !== modeFilter) return false;
      if (!q) return true;
      return (
        att.studentName.toLowerCase().includes(q) ||
        att.studentClass.toLowerCase().includes(q) ||
        att.examTitle.toLowerCase().includes(q)
      );
    });
  }, [attempts, examFilter, modeFilter, query]);

  const stats = useMemo(() => {
    const uniqueStudents = new Set(
      filtered.map((a) => `${a.studentName.trim().toLowerCase()}__${a.studentClass.trim().toLowerCase()}`)
    ).size;
    const avg =
      filtered.length > 0
        ? filtered.reduce((acc, a) => acc + a.score, 0) / filtered.length
        : null;
    const max = filtered.length > 0 ? Math.max(...filtered.map((a) => a.score)) : null;
    return { count: filtered.length, uniqueStudents, avg, max };
  }, [filtered]);

  const handleExportCsv = () => {
    const headers = [
      'Họ và tên',
      'Lớp',
      'Đề thi',
      'Chế độ',
      'Điểm',
      'Thang điểm',
      'Câu đúng',
      'Tổng câu',
      'Thời gian làm (giây)',
      'Ngày nộp',
    ];
    const escapeCell = (val: string | number) => {
      const s = String(val).replace(/"/g, '""');
      return `"${s}"`;
    };
    const rows = filtered.map((a) =>
      [
        a.studentName,
        a.studentClass,
        a.examTitle,
        a.mode === 'exam' ? 'Thi thật' : 'Luyện tập',
        a.score.toFixed(2),
        a.maxScore,
        a.correctCount,
        a.totalQuestions,
        a.durationSeconds,
        formatVietnameseDate(a.createdAt),
      ]
        .map(escapeCell)
        .join(',')
    );
    const csv = `\uFEFF${headers.map(escapeCell).join(',')}\n${rows.join('\n')}`;
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `TestLQD_BangDiem_${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <main className="max-w-[1280px] mx-auto px-4 sm:px-6 pt-8 pb-16 animate-panel-enter">
      <div className="pb-6 border-b border-[var(--border-hairline)] flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-extrabold tracking-tight text-[var(--text-primary)]">
            Bảng điểm học sinh
          </h1>
          <p className="mt-1 text-sm text-[var(--text-secondary)]">
            Tổng hợp kết quả nộp bài của toàn bộ thí sinh trên hệ thống.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          {onOpenManageDevices ? (
            <button
              type="button"
              onClick={onOpenManageDevices}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-[var(--danger)] bg-[var(--danger-soft)] border border-[var(--danger)]/35 rounded-[10px] hover:opacity-90 transition-opacity whitespace-nowrap"
            >
              <Ban className="w-3.5 h-3.5" />
              Ban / Khóa tên
            </button>
          ) : null}
          <button
            type="button"
            onClick={onRefresh}
            disabled={loading}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-[var(--text-primary)] bg-[var(--bg-surface)] border border-[var(--border-hairline)] rounded-[10px] hover:bg-[var(--bg-subtle)] disabled:opacity-60 transition-colors whitespace-nowrap"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
            Làm mới
          </button>
          <button
            type="button"
            onClick={handleExportCsv}
            disabled={filtered.length === 0}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-[var(--accent-fg)] bg-[var(--accent)] rounded-[10px] hover:bg-[var(--accent-hover)] disabled:opacity-50 transition-colors whitespace-nowrap"
          >
            <Download className="w-3.5 h-3.5" />
            Xuất Excel (.csv)
          </button>
        </div>
      </div>

      {banStatusMsg ? (
        <div className="mt-4 p-3 rounded-[10px] bg-[var(--success-soft)] border border-[var(--success)]/35 text-xs font-semibold text-[var(--success)] flex items-center justify-between gap-2">
          <span>{banStatusMsg}</span>
          <button
            type="button"
            onClick={() => setBanStatusMsg(null)}
            className="hover:underline shrink-0"
          >
            Đóng
          </button>
        </div>
      ) : null}

      {/* KPI Summary */}
      <section className="mt-6 grid grid-cols-2 md:grid-cols-4 gap-4">
        <div className="jf-card px-5 py-4">
          <p className="text-xs font-medium text-[var(--text-muted)]">Tổng lượt nộp</p>
          <p className="mt-1.5 text-2xl font-bold font-mono text-[var(--text-primary)] tabular-nums">
            {stats.count}
          </p>
        </div>
        <div className="jf-card px-5 py-4">
          <p className="text-xs font-medium text-[var(--text-muted)]">Số thí sinh</p>
          <p className="mt-1.5 text-2xl font-bold font-mono text-[var(--text-primary)] tabular-nums">
            {stats.uniqueStudents}
          </p>
        </div>
        <div className="jf-card px-5 py-4">
          <p className="text-xs font-medium text-[var(--text-muted)]">Điểm trung bình</p>
          <p className="mt-1.5 text-2xl font-bold font-mono text-[var(--accent)] tabular-nums">
            {stats.avg !== null ? stats.avg.toFixed(2) : '—'}
          </p>
        </div>
        <div className="jf-card px-5 py-4">
          <p className="text-xs font-medium text-[var(--text-muted)]">Điểm cao nhất</p>
          <p className="mt-1.5 text-2xl font-bold font-mono text-[var(--success)] tabular-nums">
            {stats.max !== null ? stats.max.toFixed(2) : '—'}
          </p>
        </div>
      </section>

      {/* Filters */}
      <section className="mt-6 flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <div className="flex flex-col sm:flex-row gap-3 flex-1">
          <div className="relative flex-1 max-w-sm">
            <Search className="w-4 h-4 text-[var(--text-muted)] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Tìm tên thí sinh, lớp hoặc đề..."
              className="jf-input w-full h-10 pl-10 pr-4 text-sm"
            />
          </div>

          <select
            value={examFilter}
            onChange={(e) => setExamFilter(e.target.value)}
            aria-label="Lọc theo đề thi"
            className="jf-input h-10 px-3 text-sm max-w-xs"
          >
            <option value="all">Tất cả đề thi</option>
            {exams.map((ex) => (
              <option key={ex.id} value={ex.id}>
                {ex.title}
              </option>
            ))}
          </select>
        </div>

        <div className="flex items-center gap-1 p-1 bg-[var(--bg-subtle)] border border-[var(--border-hairline)] rounded-[10px] self-start lg:self-auto">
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
      </section>

      {/* Results table */}
      {loading && attempts.length === 0 ? (
        <div className="mt-5 jf-card p-12 text-center text-sm text-[var(--text-muted)]">
          Đang tải bảng điểm từ hệ thống...
        </div>
      ) : filtered.length === 0 ? (
        <div className="mt-5 jf-card p-12 text-center">
          <p className="text-base font-bold text-[var(--text-primary)]">Chưa có bài nộp nào</p>
          <p className="mt-1 text-sm text-[var(--text-muted)]">
            Khi học sinh nhập tên và hoàn thành bài thi, điểm số sẽ xuất hiện tại đây.
          </p>
        </div>
      ) : (
        <div className="mt-5 jf-card overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-sm text-left border-collapse">
              <thead>
                <tr className="bg-[var(--bg-subtle)] border-b border-[var(--border-hairline)] text-xs font-semibold text-[var(--text-secondary)]">
                  <th className="py-3 px-4">Thí sinh</th>
                  <th className="py-3 px-4">Lớp</th>
                  <th className="py-3 px-4">Đề thi</th>
                  <th className="py-3 px-4 whitespace-nowrap">Chế độ</th>
                  <th className="py-3 px-4 text-right whitespace-nowrap">Đúng / Tổng</th>
                  <th className="py-3 px-4 text-right whitespace-nowrap">Thời gian</th>
                  <th className="py-3 px-4 text-right whitespace-nowrap">Điểm</th>
                  <th className="py-3 px-4 whitespace-nowrap">Nộp lúc</th>
                  <th className="py-3 px-4 text-right whitespace-nowrap">Thao tác</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--border-hairline)]">
                {filtered.map((att) => {
                  const scoreCls =
                    att.score >= 8
                      ? 'text-[var(--success)]'
                      : att.score >= 5
                        ? 'text-[var(--accent)]'
                        : 'text-[var(--danger)]';
                  return (
                    <tr key={att.id} className="hover:bg-[var(--bg-subtle)]/55 transition-colors">
                      <td className="py-3 px-4 font-semibold text-[var(--text-primary)] whitespace-nowrap">
                        {att.studentName}
                      </td>
                      <td className="py-3 px-4 text-xs text-[var(--text-secondary)] whitespace-nowrap">
                        {att.studentClass || '—'}
                      </td>
                      <td className="py-3 px-4 text-[var(--text-secondary)] max-w-[240px] truncate">
                        {att.examTitle}
                      </td>
                      <td className="py-3 px-4 text-xs text-[var(--text-secondary)] whitespace-nowrap">
                        {att.mode === 'exam' ? 'Thi thật' : 'Luyện tập'}
                      </td>
                      <td className="py-3 px-4 text-right font-mono tabular-nums text-[var(--text-secondary)] whitespace-nowrap">
                        {att.correctCount}/{att.totalQuestions}
                      </td>
                      <td className="py-3 px-4 text-right font-mono tabular-nums text-[var(--text-secondary)] whitespace-nowrap">
                        {formatDuration(att.durationSeconds)}
                      </td>
                      <td className={`py-3 px-4 text-right font-mono font-bold tabular-nums whitespace-nowrap ${scoreCls}`}>
                        {att.score.toFixed(2)}
                      </td>
                      <td className="py-3 px-4 text-xs text-[var(--text-muted)] font-mono tabular-nums whitespace-nowrap">
                        {formatVietnameseDate(att.createdAt)}
                      </td>
                      <td className="py-3 px-4 text-right whitespace-nowrap">
                        <div className="inline-flex items-center gap-1">
                          {onQuickBanStudent ? (
                            <button
                              type="button"
                              onClick={() => {
                                setBanning(att);
                                setBanReason('');
                              }}
                              title={`Ban acc ${att.studentName}`}
                              aria-label={`Ban acc ${att.studentName}`}
                              className="inline-flex items-center gap-1 px-2 py-1 text-[11px] font-semibold text-[var(--danger)] bg-[var(--danger-soft)] border border-[var(--danger)]/30 rounded-[7px] hover:opacity-90 transition-opacity"
                            >
                              <Ban className="w-3 h-3" />
                              Ban
                            </button>
                          ) : null}
                          <button
                            type="button"
                            onClick={() => setDeleting(att)}
                            aria-label={`Xóa kết quả của ${att.studentName}`}
                            className="p-1.5 text-[var(--text-muted)] hover:text-[var(--danger)] hover:bg-[var(--danger-soft)] rounded-[8px] transition-colors"
                          >
                            <Trash2 className="w-4 h-4" />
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
        title="Xóa lượt nộp bài"
        description={`Bạn chắc chắn muốn xóa bài làm của "${deleting?.studentName || ''}" (${deleting?.score.toFixed(2) || 0} điểm)?`}
        confirmLabel="Xóa"
        cancelLabel="Giữ lại"
        variant="danger"
        onCancel={() => setDeleting(null)}
        onConfirm={() => {
          if (deleting) onDeleteAttempt(deleting.id);
          setDeleting(null);
        }}
      />

      <ConfirmModal
        open={Boolean(banning)}
        title="Ban tài khoản học sinh?"
        description={`Chặn "${banning?.studentName || ''}"${banning?.studentClass ? ` (${banning.studentClass})` : ''} truy cập TestLQD.`}
        confirmLabel="Ban ngay"
        cancelLabel="Hủy"
        variant="danger"
        onCancel={() => setBanning(null)}
        onConfirm={() => {
          const target = banning;
          const rsn = banReason.trim();
          setBanning(null);
          if (target && onQuickBanStudent) {
            void onQuickBanStudent({
              targetName: target.studentName,
              targetClass: target.studentClass,
              reason: rsn,
            }).then(() => {
              setBanStatusMsg(
                `Đã chặn tài khoản "${target.studentName}"${target.studentClass ? ` · ${target.studentClass}` : ''}. Xem và gỡ chặn tại mục Ban / User.`
              );
            });
          }
        }}
      >
        <div>
          <label className="block text-xs font-semibold text-[var(--text-secondary)] mb-1">
            Lý do khóa (tùy chọn)
          </label>
          <input
            type="text"
            maxLength={300}
            value={banReason}
            onChange={(e) => setBanReason(e.target.value)}
            placeholder="Ví dụ: Gian lận trong giờ kiểm tra"
            className="jf-input w-full h-10 px-3 text-sm"
          />
        </div>
      </ConfirmModal>
    </main>
  );
}
