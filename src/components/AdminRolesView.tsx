import { useState } from 'react';
import { Check, Copy, Plus, ShieldCheck, Trash2 } from 'lucide-react';
import { BOOTSTRAPPED_ADMIN_EMAIL } from '../firebase';
import type { AdminUserRecord } from '../types/exam';
import { formatVietnameseDate } from '../utils/examParser';

interface AdminRolesViewProps {
  currentUid: string;
  currentEmail: string;
  admins: AdminUserRecord[];
  onAddAdmin: (params: { uid: string; email: string; note: string }) => Promise<void>;
  onRemoveAdmin: (uid: string) => Promise<void>;
}

export function AdminRolesView({
  currentUid,
  currentEmail,
  admins,
  onAddAdmin,
  onRemoveAdmin,
}: AdminRolesViewProps) {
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
    <main className="max-w-[900px] mx-auto px-4 sm:px-6 pt-8 pb-16 animate-panel-enter">
      <div className="pb-6 border-b border-[var(--border-hairline)]">
        <h1 className="text-2xl font-extrabold tracking-tight text-[var(--text-primary)]">
          Phân quyền Quản trị (Admin)
        </h1>
        <p className="mt-1 text-sm text-[var(--text-secondary)]">
          Chỉ tài khoản có trong danh sách này mới có quyền tạo/sửa/xóa đề, xem bảng điểm và hộp thư góp ý.
        </p>
      </div>

      {/* Current Admin info */}
      <section className="mt-6 jf-card p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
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

      {/* Primary owner */}
      <section className="mt-6 jf-card overflow-hidden">
        <div className="px-5 py-3.5 bg-[var(--bg-subtle)] border-b border-[var(--border-hairline)] text-xs font-semibold text-[var(--text-secondary)]">
          Danh sách quản trị viên
        </div>
        <div className="divide-y divide-[var(--border-hairline)]">
          <div className="px-5 py-4 flex items-center justify-between gap-4">
            <div>
              <p className="text-sm font-bold text-[var(--text-primary)]">{BOOTSTRAPPED_ADMIN_EMAIL}</p>
              <p className="text-xs text-[var(--text-muted)] mt-0.5">Chủ sở hữu hệ thống (quyền mặc định cao nhất)</p>
            </div>
            <span className="text-xs font-semibold text-[var(--success)] whitespace-nowrap">
              Cố định
            </span>
          </div>

          {admins.map((adm) => (
            <div key={adm.uid} className="px-5 py-4 flex items-center justify-between gap-4">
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

      {/* Add new admin */}
      <section className="mt-6 jf-card p-5">
        <h2 className="text-sm font-bold text-[var(--text-primary)]">Thêm quản trị viên phụ</h2>
        <p className="mt-1 text-xs text-[var(--text-muted)]">
          Người dùng mới có thể đăng nhập để lấy UID của họ (màn hình sẽ báo chưa có quyền kèm UID), sau đó bạn dán UID vào đây.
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
    </main>
  );
}
