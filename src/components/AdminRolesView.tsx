import { useState } from 'react';
import {
  Check,
  ChevronDown,
  ChevronUp,
  Copy,
  Lock,
  Plus,
  Save,
  ShieldCheck,
  Trash2,
  UserPlus,
} from 'lucide-react';
import { BOOTSTRAPPED_ADMIN_EMAIL } from '../firebase';
import type { AdminUserRecord, CollaboratorRecord, Exam } from '../types/exam';
import { formatVietnameseDate } from '../utils/examParser';
import { ConfirmModal } from './ConfirmModal';

interface AdminRolesViewProps {
  currentUid: string;
  currentEmail: string;
  admins: AdminUserRecord[];
  exams: Exam[];
  collaborators: CollaboratorRecord[];
  onAddAdmin: (params: { uid: string; email: string; note: string }) => Promise<void>;
  onRemoveAdmin: (uid: string) => Promise<void>;
  onAddCollaborator: (params: {
    email: string;
    note: string;
    canSelectAnswer: boolean;
    canEditQuestion: boolean;
    canEditAnswer: boolean;
    allowedExamIds: string[];
  }) => Promise<void>;
  onUpdateCollaborator: (params: {
    id: string;
    note: string;
    active: boolean;
    canSelectAnswer: boolean;
    canEditQuestion: boolean;
    canEditAnswer: boolean;
    allowedExamIds: string[];
  }) => Promise<void>;
  onRemoveCollaborator: (id: string) => Promise<void>;
}

function CollaboratorRow({
  ctv,
  exams,
  onUpdate,
  onRequestDelete,
}: {
  ctv: CollaboratorRecord;
  exams: Exam[];
  onUpdate: AdminRolesViewProps['onUpdateCollaborator'];
  onRequestDelete: (ctv: CollaboratorRecord) => void;
}) {
  const [note, setNote] = useState(ctv.note);
  const [active, setActive] = useState(ctv.active);
  const [canSelectAnswer, setCanSelectAnswer] = useState(ctv.canSelectAnswer);
  const [canEditQuestion, setCanEditQuestion] = useState(ctv.canEditQuestion);
  const [canEditAnswer, setCanEditAnswer] = useState(ctv.canEditAnswer);
  const [allowedExamIds, setAllowedExamIds] = useState<string[]>(ctv.allowedExamIds);
  const [expanded, setExpanded] = useState(false);
  const [saving, setSaving] = useState(false);
  const [savedOk, setSavedOk] = useState(false);
  const [rowError, setRowError] = useState('');

  const isDirty =
    note !== ctv.note ||
    active !== ctv.active ||
    canSelectAnswer !== ctv.canSelectAnswer ||
    canEditQuestion !== ctv.canEditQuestion ||
    canEditAnswer !== ctv.canEditAnswer ||
    [...allowedExamIds].sort().join(',') !== [...ctv.allowedExamIds].sort().join(',');

  const toggleExam = (examId: string) => {
    setAllowedExamIds((prev) =>
      prev.includes(examId) ? prev.filter((id) => id !== examId) : [...prev, examId]
    );
  };

  const handleSave = async () => {
    setSaving(true);
    setRowError('');
    setSavedOk(false);
    try {
      await onUpdate({
        id: ctv.id,
        note: note.trim(),
        active,
        canSelectAnswer,
        canEditQuestion,
        canEditAnswer,
        allowedExamIds,
      });
      setSavedOk(true);
      setTimeout(() => setSavedOk(false), 1800);
    } catch (err) {
      setRowError(err instanceof Error ? err.message : 'Không thể lưu quyền CTV.');
    } finally {
      setSaving(false);
    }
  };

  const permSummary = [
    canSelectAnswer ? 'Chọn đáp án' : null,
    canEditQuestion ? 'Sửa câu hỏi' : null,
    canEditAnswer ? 'Sửa đáp án' : null,
  ].filter(Boolean);

  return (
    <div className="p-4 sm:p-5 space-y-3">
      <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <p className="text-sm font-bold text-[var(--text-primary)] truncate">{ctv.email}</p>
            <span
              className={`text-[11px] font-semibold ${
                active ? 'text-[var(--success)]' : 'text-[var(--danger)]'
              }`}
            >
              · {active ? 'Đang bật' : 'Tạm khóa'}
            </span>
          </div>
          <p className="mt-0.5 text-xs text-[var(--text-muted)]">
            {permSummary.length > 0 ? permSummary.join(' · ') : 'Chưa bật quyền sửa nào'} · Được sửa{' '}
            <strong className="text-[var(--text-primary)]">{allowedExamIds.length}</strong> đề
            {ctv.note ? ` · ${ctv.note}` : ''}
          </p>
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          <button
            type="button"
            onClick={() => setExpanded((v) => !v)}
            className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-semibold text-[var(--text-secondary)] bg-[var(--bg-subtle)] rounded-[8px] hover:bg-[var(--bg-hover)] transition-colors"
          >
            {expanded ? 'Thu gọn' : 'Chọn đề & quyền'}
            {expanded ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
          </button>
          <button
            type="button"
            onClick={() => onRequestDelete(ctv)}
            aria-label={`Xóa CTV ${ctv.email}`}
            className="p-1.5 text-[var(--text-muted)] hover:text-[var(--danger)] hover:bg-[var(--danger-soft)] rounded-[8px] transition-colors"
          >
            <Trash2 className="w-4 h-4" />
          </button>
        </div>
      </div>

      {expanded ? (
        <div className="pt-3 border-t border-[var(--border-hairline)] space-y-3.5">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <input
              type="text"
              value={note}
              onChange={(e) => setNote(e.target.value)}
              maxLength={160}
              placeholder="Ghi chú (VD: CTV môn Toán)"
              className="jf-input h-9 px-3 text-xs"
            />
            <label className="flex items-center gap-2 text-xs font-semibold text-[var(--text-primary)] cursor-pointer select-none">
              <input
                type="checkbox"
                checked={active}
                onChange={(e) => setActive(e.target.checked)}
                className="w-4 h-4 accent-[var(--accent)]"
              />
              Kích hoạt tài khoản CTV này
            </label>
          </div>

          <div>
            <p className="text-[11px] font-semibold text-[var(--text-secondary)] mb-2">
              Quyền thao tác trên đề được cấp phép:
            </p>
            <div className="flex flex-wrap gap-x-5 gap-y-2 text-xs text-[var(--text-primary)]">
              <label className="flex items-center gap-2 cursor-pointer select-none">
                <input
                  type="checkbox"
                  checked={canSelectAnswer}
                  onChange={(e) => setCanSelectAnswer(e.target.checked)}
                  className="w-4 h-4 accent-[var(--accent)]"
                />
                Chọn đáp án đúng
              </label>
              <label className="flex items-center gap-2 cursor-pointer select-none">
                <input
                  type="checkbox"
                  checked={canEditQuestion}
                  onChange={(e) => setCanEditQuestion(e.target.checked)}
                  className="w-4 h-4 accent-[var(--accent)]"
                />
                Sửa câu hỏi
              </label>
              <label className="flex items-center gap-2 cursor-pointer select-none">
                <input
                  type="checkbox"
                  checked={canEditAnswer}
                  onChange={(e) => setCanEditAnswer(e.target.checked)}
                  className="w-4 h-4 accent-[var(--accent)]"
                />
                Sửa nội dung đáp án
              </label>
            </div>
          </div>

          <div>
            <div className="flex items-center justify-between gap-2 mb-2">
              <p className="text-[11px] font-semibold text-[var(--text-secondary)]">
                Đề thi được phép sửa ({allowedExamIds.length}/{exams.length}):
              </p>
              {allowedExamIds.length > 0 ? (
                <button
                  type="button"
                  onClick={() => setAllowedExamIds([])}
                  className="text-[11px] font-semibold text-[var(--danger)] hover:underline"
                >
                  Khóa tất cả đề
                </button>
              ) : null}
            </div>
            {exams.length === 0 ? (
              <p className="text-xs text-[var(--text-muted)]">Chưa có đề thi nào trong hệ thống.</p>
            ) : (
              <div className="max-h-48 overflow-y-auto border border-[var(--border-hairline)] rounded-[10px] divide-y divide-[var(--border-hairline)] bg-[var(--bg-subtle)]/40">
                {exams.map((ex) => {
                  const checked = allowedExamIds.includes(ex.id);
                  return (
                    <label
                      key={ex.id}
                      className="flex items-center justify-between gap-3 px-3 py-2 text-xs cursor-pointer hover:bg-[var(--bg-subtle)] transition-colors"
                    >
                      <span className="flex items-center gap-2 min-w-0">
                        <input
                          type="checkbox"
                          checked={checked}
                          onChange={() => toggleExam(ex.id)}
                          className="w-3.5 h-3.5 accent-[var(--accent)] shrink-0"
                        />
                        <span className="truncate text-[var(--text-primary)] font-medium">
                          {ex.title}
                        </span>
                      </span>
                      <span className="text-[11px] text-[var(--text-muted)] shrink-0 tabular-nums">
                        {ex.questions.length} câu
                        {!ex.isPublished ? ' · Nháp' : ''}
                      </span>
                    </label>
                  );
                })}
              </div>
            )}
          </div>

          {rowError ? (
            <p className="text-xs font-semibold text-[var(--danger)]">{rowError}</p>
          ) : null}

          <div className="flex items-center justify-end gap-2">
            {savedOk ? (
              <span className="inline-flex items-center gap-1 text-xs font-semibold text-[var(--success)]">
                <Check className="w-3.5 h-3.5" />
                Đã lưu
              </span>
            ) : null}
            <button
              type="button"
              disabled={saving || !isDirty}
              onClick={() => void handleSave()}
              className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-semibold text-[var(--accent-fg)] bg-[var(--accent)] rounded-[9px] hover:bg-[var(--accent-hover)] disabled:opacity-50 transition-colors"
            >
              <Save className="w-3.5 h-3.5" />
              {saving ? 'Đang lưu...' : 'Lưu thay đổi'}
            </button>
          </div>
        </div>
      ) : null}
    </div>
  );
}

export function AdminRolesView({
  currentUid,
  currentEmail,
  admins,
  exams,
  collaborators,
  onAddAdmin,
  onRemoveAdmin,
  onAddCollaborator,
  onUpdateCollaborator,
  onRemoveCollaborator,
}: AdminRolesViewProps) {
  // CTV form state
  const [ctvEmail, setCtvEmail] = useState('');
  const [ctvNote, setCtvNote] = useState('');
  const [ctvCanSelect, setCtvCanSelect] = useState(true);
  const [ctvCanEditQ, setCtvCanEditQ] = useState(false);
  const [ctvCanEditA, setCtvCanEditA] = useState(false);
  // By default NO existing/saved exams are checked!
  const [ctvAllowedExamIds, setCtvAllowedExamIds] = useState<string[]>([]);
  const [ctvBusy, setCtvBusy] = useState(false);
  const [ctvError, setCtvError] = useState('');
  const [deletingCtv, setDeletingCtv] = useState<CollaboratorRecord | null>(null);

  // Full Admin form state
  const [uid, setUid] = useState('');
  const [email, setEmail] = useState('');
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [copied, setCopied] = useState(false);

  const handleCopyUid = async () => {
    try {
      await navigator.clipboard.writeText(currentUid);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      // ignore
    }
  };

  const toggleNewCtvExam = (examId: string) => {
    setCtvAllowedExamIds((prev) =>
      prev.includes(examId) ? prev.filter((id) => id !== examId) : [...prev, examId]
    );
  };

  const handleAddCtvSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setCtvError('');
    const cleanEmail = ctvEmail.trim().toLowerCase();
    if (!cleanEmail || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
      setCtvError('Vui lòng nhập email Google hợp lệ cho CTV.');
      return;
    }
    if (cleanEmail === BOOTSTRAPPED_ADMIN_EMAIL.toLowerCase()) {
      setCtvError('Email này là chủ sở hữu hệ thống (đã có toàn quyền Admin).');
      return;
    }
    setCtvBusy(true);
    try {
      await onAddCollaborator({
        email: cleanEmail,
        note: ctvNote.trim(),
        canSelectAnswer: ctvCanSelect,
        canEditQuestion: ctvCanEditQ,
        canEditAnswer: ctvCanEditA,
        allowedExamIds: ctvAllowedExamIds,
      });
      setCtvEmail('');
      setCtvNote('');
      setCtvCanSelect(true);
      setCtvCanEditQ(false);
      setCtvCanEditA(false);
      setCtvAllowedExamIds([]);
    } catch (err) {
      setCtvError(err instanceof Error ? err.message : 'Không thể thêm CTV.');
    } finally {
      setCtvBusy(false);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    if (!uid.trim() || !email.trim()) {
      setError('Vui lòng nhập đầy đủ UID và Email Google.');
      return;
    }
    setBusy(true);
    try {
      await onAddAdmin({ uid: uid.trim(), email: email.trim(), note: note.trim() });
      setUid('');
      setEmail('');
      setNote('');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Không thể thêm quản trị viên.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <main className="max-w-[920px] mx-auto px-3.5 sm:px-6 pt-6 sm:pt-8 pb-16 animate-panel-enter">
      <div className="pb-5 sm:pb-6 border-b border-[var(--border-hairline)]">
        <h1 className="text-xl sm:text-2xl font-extrabold tracking-tight text-[var(--text-primary)]">
          Phân quyền Admin &amp; Cộng tác viên (CTV)
        </h1>
        <p className="mt-1 text-xs sm:text-sm text-[var(--text-secondary)]">
          Thêm email CTV để cấp quyền chọn đáp án, sửa câu hỏi hoặc sửa đáp án chỉ trên những đề bạn cho phép. Các đề đã lưu/có sẵn khác sẽ tự động bị khóa.
        </p>
      </div>

      {/* Section 1: CTV Collaborators by Email */}
      <section className="mt-6 jf-card p-4 sm:p-5">
        <div className="flex items-start gap-2.5">
          <UserPlus className="w-5 h-5 text-[var(--accent)] shrink-0 mt-0.5" />
          <div>
            <h2 className="text-sm sm:text-base font-bold text-[var(--text-primary)]">
              Thêm Cộng tác viên (CTV) bằng Email Google
            </h2>
            <p className="mt-0.5 text-xs text-[var(--text-muted)]">
              Khi người này đăng nhập trang <span className="font-mono">/admin</span> bằng đúng email bên dưới, họ chỉ thao tác được đúng các quyền và đề thi bạn chọn.
            </p>
          </div>
        </div>

        <form onSubmit={handleAddCtvSubmit} className="mt-4 space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <input
              type="email"
              value={ctvEmail}
              onChange={(e) => setCtvEmail(e.target.value)}
              placeholder="Email Google của CTV (VD: ctv@gmail.com)"
              className="jf-input h-10 px-3 text-xs sm:text-sm"
            />
            <input
              type="text"
              value={ctvNote}
              onChange={(e) => setCtvNote(e.target.value)}
              maxLength={160}
              placeholder="Ghi chú (VD: CTV kiểm tra đáp án Toán)"
              className="jf-input h-10 px-3 text-xs sm:text-sm"
            />
          </div>

          <div>
            <p className="text-xs font-semibold text-[var(--text-secondary)] mb-2">
              Quyền được phép cho CTV:
            </p>
            <div className="flex flex-wrap gap-x-5 gap-y-2 text-xs sm:text-sm text-[var(--text-primary)]">
              <label className="flex items-center gap-2 cursor-pointer select-none">
                <input
                  type="checkbox"
                  checked={ctvCanSelect}
                  onChange={(e) => setCtvCanSelect(e.target.checked)}
                  className="w-4 h-4 accent-[var(--accent)]"
                />
                Chọn đáp án đúng
              </label>
              <label className="flex items-center gap-2 cursor-pointer select-none">
                <input
                  type="checkbox"
                  checked={ctvCanEditQ}
                  onChange={(e) => setCtvCanEditQ(e.target.checked)}
                  className="w-4 h-4 accent-[var(--accent)]"
                />
                Sửa câu hỏi
              </label>
              <label className="flex items-center gap-2 cursor-pointer select-none">
                <input
                  type="checkbox"
                  checked={ctvCanEditA}
                  onChange={(e) => setCtvCanEditA(e.target.checked)}
                  className="w-4 h-4 accent-[var(--accent)]"
                />
                Sửa nội dung đáp án
              </label>
            </div>
          </div>

          <div>
            <div className="flex flex-wrap items-center justify-between gap-2 mb-2">
              <p className="text-xs font-semibold text-[var(--text-secondary)] inline-flex items-center gap-1.5">
                <Lock className="w-3.5 h-3.5 text-[var(--text-muted)]" />
                Chọn đề cho phép sửa ({ctvAllowedExamIds.length}/{exams.length})
              </p>
              {ctvAllowedExamIds.length > 0 ? (
                <button
                  type="button"
                  onClick={() => setCtvAllowedExamIds([])}
                  className="text-xs font-semibold text-[var(--danger)] hover:underline"
                >
                  Bỏ chọn tất cả
                </button>
              ) : (
                <span className="text-[11px] text-[var(--text-muted)]">
                  Mặc định khóa toàn bộ đề đã lưu / có sẵn
                </span>
              )}
            </div>
            {exams.length > 0 ? (
              <div className="max-h-48 overflow-y-auto border border-[var(--border-hairline)] rounded-[10px] divide-y divide-[var(--border-hairline)] bg-[var(--bg-subtle)]/40">
                {exams.map((ex) => {
                  const checked = ctvAllowedExamIds.includes(ex.id);
                  return (
                    <label
                      key={ex.id}
                      className="flex items-center justify-between gap-3 px-3 py-2 text-xs cursor-pointer hover:bg-[var(--bg-subtle)] transition-colors"
                    >
                      <span className="flex items-center gap-2 min-w-0">
                        <input
                          type="checkbox"
                          checked={checked}
                          onChange={() => toggleNewCtvExam(ex.id)}
                          className="w-3.5 h-3.5 accent-[var(--accent)] shrink-0"
                        />
                        <span className="truncate font-medium text-[var(--text-primary)]">
                          {ex.title}
                        </span>
                      </span>
                      <span className="text-[11px] text-[var(--text-muted)] shrink-0 tabular-nums">
                        {ex.questions.length} câu
                        {!ex.isPublished ? ' · Nháp' : ''}
                      </span>
                    </label>
                  );
                })}
              </div>
            ) : (
              <p className="text-xs text-[var(--text-muted)]">
                Chưa có đề nào. Bạn vẫn có thể thêm email CTV trước và chọn đề sau.
              </p>
            )}
          </div>

          {ctvError ? <p className="text-xs font-semibold text-[var(--danger)]">{ctvError}</p> : null}

          <div className="flex justify-end">
            <button
              type="submit"
              disabled={ctvBusy}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-[var(--accent-fg)] bg-[var(--accent)] rounded-[10px] hover:bg-[var(--accent-hover)] disabled:opacity-60 transition-colors"
            >
              <Plus className="w-4 h-4" />
              {ctvBusy ? 'Đang thêm...' : 'Thêm CTV'}
            </button>
          </div>
        </form>
      </section>

      {/* CTV List */}
      <section className="mt-5 jf-card overflow-hidden">
        <div className="px-4 sm:px-5 py-3 bg-[var(--bg-subtle)] border-b border-[var(--border-hairline)] text-xs font-semibold text-[var(--text-secondary)]">
          Danh sách Cộng tác viên ({collaborators.length})
        </div>
        {collaborators.length === 0 ? (
          <p className="px-5 py-8 text-center text-xs text-[var(--text-muted)]">
            Chưa có CTV nào. Mọi đề thi hiện chỉ Admin mới có quyền chỉnh sửa.
          </p>
        ) : (
          <div className="divide-y divide-[var(--border-hairline)]">
            {collaborators.map((ctv) => (
              <CollaboratorRow
                key={ctv.id}
                ctv={ctv}
                exams={exams}
                onUpdate={onUpdateCollaborator}
                onRequestDelete={setDeletingCtv}
              />
            ))}
          </div>
        )}
      </section>

      {/* Section 2: Current Admin info & Full Admin management */}
      <section className="mt-8 jf-card p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="flex items-start gap-3">
          <ShieldCheck className="w-6 h-6 text-[var(--accent)] shrink-0 mt-0.5" />
          <div>
            <p className="text-sm font-bold text-[var(--text-primary)]">{currentEmail}</p>
            <p className="mt-1 text-xs font-mono text-[var(--text-muted)] break-all">UID: {currentUid}</p>
          </div>
        </div>
        <button
          type="button"
          onClick={handleCopyUid}
          className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-[var(--text-primary)] bg-[var(--bg-subtle)] rounded-[9px] hover:bg-[var(--bg-hover)] transition-colors self-start sm:self-auto whitespace-nowrap"
        >
          {copied ? <Check className="w-3.5 h-3.5 text-[var(--success)]" /> : <Copy className="w-3.5 h-3.5" />}
          {copied ? 'Đã sao chép UID' : 'Sao chép UID'}
        </button>
      </section>

      <section className="mt-5 jf-card overflow-hidden">
        <div className="px-4 sm:px-5 py-3 bg-[var(--bg-subtle)] border-b border-[var(--border-hairline)] text-xs font-semibold text-[var(--text-secondary)]">
          Danh sách Quản trị viên toàn quyền (Admin)
        </div>
        <div className="divide-y divide-[var(--border-hairline)]">
          <div className="px-4 sm:px-5 py-4 flex items-center justify-between gap-4">
            <div>
              <p className="text-sm font-bold text-[var(--text-primary)]">{BOOTSTRAPPED_ADMIN_EMAIL}</p>
              <p className="text-xs text-[var(--text-muted)] mt-0.5">Chủ sở hữu hệ thống (quyền mặc định cao nhất)</p>
            </div>
            <span className="text-xs font-semibold text-[var(--success)] whitespace-nowrap">
              Cố định
            </span>
          </div>

          {admins.map((adm) => (
            <div key={adm.uid} className="px-4 sm:px-5 py-4 flex items-center justify-between gap-4">
              <div className="min-w-0">
                <p className="text-sm font-bold text-[var(--text-primary)] truncate">{adm.email}</p>
                <p className="text-xs text-[var(--text-muted)] mt-0.5 font-mono truncate">
                  {adm.uid} · {formatVietnameseDate(adm.createdAt)}
                  {adm.note ? ` · ${adm.note}` : ''}
                </p>
              </div>
              <button
                type="button"
                onClick={() => void onRemoveAdmin(adm.uid)}
                aria-label={`Thu hồi quyền của ${adm.email}`}
                className="p-2 text-[var(--text-muted)] hover:text-[var(--danger)] hover:bg-[var(--danger-soft)] rounded-[9px] transition-colors shrink-0"
              >
                <Trash2 className="w-4 h-4" />
              </button>
            </div>
          ))}
        </div>
      </section>

      <section className="mt-5 jf-card p-4 sm:p-5">
        <h2 className="text-sm font-bold text-[var(--text-primary)]">Thêm Quản trị viên toàn quyền (Admin phụ)</h2>
        <p className="mt-1 text-xs text-[var(--text-muted)]">
          Chỉ dùng khi muốn cấp toàn quyền tạo/xóa đề, xem bảng điểm và thư góp ý.
        </p>

        <form onSubmit={handleSubmit} className="mt-4 grid grid-cols-1 sm:grid-cols-3 gap-3">
          <input
            type="text"
            value={uid}
            onChange={(e) => setUid(e.target.value)}
            placeholder="Firebase UID"
            className="jf-input h-10 px-3 text-xs font-mono"
          />
          <input
            type="email"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            placeholder="Email Google"
            className="jf-input h-10 px-3 text-xs"
          />
          <input
            type="text"
            value={note}
            onChange={(e) => setNote(e.target.value)}
            placeholder="Ghi chú (tùy chọn)"
            className="jf-input h-10 px-3 text-xs"
          />
          {error ? (
            <p className="sm:col-span-3 text-xs font-semibold text-[var(--danger)]">{error}</p>
          ) : null}
          <div className="sm:col-span-3 flex justify-end">
            <button
              type="submit"
              disabled={busy}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-[var(--accent-fg)] bg-[var(--accent)] rounded-[10px] hover:bg-[var(--accent-hover)] disabled:opacity-60 transition-colors"
            >
              <Plus className="w-4 h-4" />
              {busy ? 'Đang thêm...' : 'Cấp quyền Admin'}
            </button>
          </div>
        </form>
      </section>

      <ConfirmModal
        open={Boolean(deletingCtv)}
        title="Xóa tài khoản CTV?"
        description={`Thu hồi toàn bộ quyền của "${deletingCtv?.email || ''}"? Họ sẽ không thể vào trang quản trị nữa.`}
        confirmLabel="Xóa CTV"
        cancelLabel="Hủy"
        variant="danger"
        onCancel={() => setDeletingCtv(null)}
        onConfirm={() => {
          if (deletingCtv) {
            void onRemoveCollaborator(deletingCtv.id);
          }
          setDeletingCtv(null);
        }}
      />
    </main>
  );
}
