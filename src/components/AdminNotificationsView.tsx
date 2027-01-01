import { useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  Eye,
  Mail,
  RefreshCw,
  Save,
  Send,
  Sparkles,
  Trash2,
  User,
  Users,
} from 'lucide-react';
import type {
  AppNotification,
  NotificationTargetType,
  RemoteAttempt,
  WelcomeSetting,
} from '../types/exam';
import { formatVietnameseDate } from '../utils/examParser';
import { ConfirmModal } from './ConfirmModal';

interface AdminNotificationsViewProps {
  notifications: AppNotification[];
  notificationsLoading: boolean;
  welcomeSetting: WelcomeSetting | null;
  attempts: RemoteAttempt[];
  onRefresh: () => void;
  onSendNotification: (params: {
    title: string;
    body: string;
    targetType: NotificationTargetType;
    targetStudentName?: string;
    targetStudentClass?: string;
  }) => Promise<void>;
  onDeleteNotification: (id: string) => Promise<void>;
  onSaveWelcome: (params: {
    enabled: boolean;
    title: string;
    body: string;
    version: number;
  }) => Promise<void>;
  onDeleteWelcome: () => Promise<void>;
  onPreviewWelcome: (title: string, body: string) => void;
}

const DEFAULT_TET_TITLE = 'Chúc Mừng Năm Mới trên TestLQD!';
const DEFAULT_TET_BODY =
  'Chúc bạn và gia đình một năm mới An Khang Thịnh Vượng, Vạn Sự Như Ý!\nChúc các bạn học thật giỏi, làm bài thật tốt và đạt điểm thật cao trong năm mới nhé.';

export function AdminNotificationsView({
  notifications,
  notificationsLoading,
  welcomeSetting,
  attempts,
  onRefresh,
  onSendNotification,
  onDeleteNotification,
  onSaveWelcome,
  onDeleteWelcome,
  onPreviewWelcome,
}: AdminNotificationsViewProps) {
  // Welcome popup settings form
  const [welcomeEnabled, setWelcomeEnabled] = useState(welcomeSetting?.enabled ?? false);
  const [welcomeTitle, setWelcomeTitle] = useState(welcomeSetting?.title || DEFAULT_TET_TITLE);
  const [welcomeBody, setWelcomeBody] = useState(welcomeSetting?.body || DEFAULT_TET_BODY);
  const [bumpVersion, setBumpVersion] = useState(false);
  const [savingWelcome, setSavingWelcome] = useState(false);
  const [deletingWelcome, setDeletingWelcome] = useState(false);
  const [confirmDeleteWelcomeOpen, setConfirmDeleteWelcomeOpen] = useState(false);
  const [welcomeFeedback, setWelcomeFeedback] = useState<{
    type: 'ok' | 'err';
    text: string;
  } | null>(null);

  useEffect(() => {
    if (!welcomeSetting) return;
    setWelcomeEnabled(welcomeSetting.enabled);
    setWelcomeTitle(welcomeSetting.title);
    setWelcomeBody(welcomeSetting.body);
  }, [welcomeSetting]);

  // Notification composer form
  const [targetType, setTargetType] = useState<NotificationTargetType>('all');
  const [targetStudentName, setTargetStudentName] = useState('');
  const [targetStudentClass, setTargetStudentClass] = useState('');
  const [notifTitle, setNotifTitle] = useState('');
  const [notifBody, setNotifBody] = useState('');
  const [sending, setSending] = useState(false);
  const [sendFeedback, setSendFeedback] = useState<{
    type: 'ok' | 'err';
    text: string;
  } | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<AppNotification | null>(null);

  // Deduplicated student suggestions from exam attempts
  const studentSuggestions = useMemo(() => {
    const map = new Map<string, { name: string; className: string }>();
    for (const att of attempts) {
      const name = (att.studentName || '').trim();
      const className = (att.studentClass || '').trim();
      if (!name || className === 'Quản trị' || className === 'CTV') continue;
      const key = `${name.toLowerCase()}__${className.toLowerCase()}`;
      if (!map.has(key)) {
        map.set(key, { name, className });
      }
    }
    return Array.from(map.values()).sort((a, b) => a.name.localeCompare(b.name, 'vi'));
  }, [attempts]);

  const handleSaveWelcomeSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setWelcomeFeedback(null);
    setSavingWelcome(true);
    try {
      const currentVersion = welcomeSetting?.version ?? 1;
      const nextVersion = bumpVersion ? currentVersion + 1 : currentVersion;
      await onSaveWelcome({
        enabled: welcomeEnabled,
        title: welcomeTitle,
        body: welcomeBody,
        version: nextVersion,
      });
      setBumpVersion(false);
      setWelcomeFeedback({
        type: 'ok',
        text: bumpVersion
          ? 'Đã lưu lời chào và bật hiển thị lại cho tất cả học sinh ở lần truy cập tiếp theo.'
          : 'Đã lưu cấu hình lời chào lần đầu vào web.',
      });
    } catch (err) {
      setWelcomeFeedback({
        type: 'err',
        text: err instanceof Error ? err.message : 'Không thể lưu lời chào.',
      });
    } finally {
      setSavingWelcome(false);
    }
  };

  const handleConfirmDeleteWelcome = async () => {
    setConfirmDeleteWelcomeOpen(false);
    setWelcomeFeedback(null);
    setDeletingWelcome(true);
    try {
      await onDeleteWelcome();
      setWelcomeEnabled(false);
      setWelcomeTitle(DEFAULT_TET_TITLE);
      setWelcomeBody(DEFAULT_TET_BODY);
      setBumpVersion(false);
      setWelcomeFeedback({
        type: 'ok',
        text: 'Đã xóa pop-up lời chào khỏi hệ thống.',
      });
    } catch (err) {
      setWelcomeFeedback({
        type: 'err',
        text: err instanceof Error ? err.message : 'Không thể xóa pop-up lời chào.',
      });
    } finally {
      setDeletingWelcome(false);
    }
  };

  const handleSendSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSendFeedback(null);
    if (!notifTitle.trim() || !notifBody.trim()) {
      setSendFeedback({ type: 'err', text: 'Vui lòng nhập đầy đủ tiêu đề và nội dung thư.' });
      return;
    }
    if (targetType === 'user' && !targetStudentName.trim()) {
      setSendFeedback({ type: 'err', text: 'Vui lòng chọn hoặc nhập tên học sinh nhận thư.' });
      return;
    }

    setSending(true);
    try {
      await onSendNotification({
        title: notifTitle,
        body: notifBody,
        targetType,
        targetStudentName: targetType === 'user' ? targetStudentName : '',
        targetStudentClass: targetType === 'user' ? targetStudentClass : '',
      });
      setNotifTitle('');
      setNotifBody('');
      if (targetType === 'user') {
        setTargetStudentName('');
        setTargetStudentClass('');
      }
      setSendFeedback({
        type: 'ok',
        text:
          targetType === 'all'
            ? 'Đã gửi thông báo tới hộp thư của tất cả người dùng.'
            : 'Đã gửi thư riêng tới người nhận đã chọn.',
      });
    } catch (err) {
      setSendFeedback({
        type: 'err',
        text: err instanceof Error ? err.message : 'Không thể gửi thông báo.',
      });
    } finally {
      setSending(false);
    }
  };

  return (
    <main className="max-w-[1280px] mx-auto px-4 sm:px-6 pt-6 pb-16 animate-panel-enter">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-5 border-b border-[var(--border-hairline)]">
        <div>
          <h1 className="text-xl sm:text-2xl font-extrabold tracking-tight text-[var(--text-primary)]">
            Thông báo &amp; Lời chào
          </h1>
          <p className="text-xs sm:text-sm text-[var(--text-muted)] mt-0.5">
            Gửi thư thông báo tới tất cả học sinh hoặc riêng từng người, và tùy chỉnh nội dung hiện khi vào web lần đầu.
          </p>
        </div>

        <button
          type="button"
          onClick={onRefresh}
          disabled={notificationsLoading}
          className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-[var(--text-primary)] bg-[var(--bg-surface)] border border-[var(--border-hairline)] rounded-[10px] hover:bg-[var(--bg-subtle)] disabled:opacity-60 transition-colors whitespace-nowrap shrink-0"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${notificationsLoading ? 'animate-spin' : ''}`} />
          Làm mới
        </button>
      </div>

      <div className="mt-6 grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Left column: First-visit Welcome Settings + Send Notification Form */}
        <div className="lg:col-span-6 space-y-6">
          {/* Card 1: Send Notification */}
          <section className="jf-card p-5">
            <div className="flex items-center gap-2.5 pb-3 border-b border-[var(--border-hairline)]">
              <div className="w-8 h-8 rounded-[9px] bg-[var(--accent-soft)] text-[var(--accent)] flex items-center justify-center shrink-0">
                <Mail className="w-4 h-4" />
              </div>
              <div>
                <h2 className="text-sm sm:text-base font-bold text-[var(--text-primary)]">
                  Gửi thư thông báo mới
                </h2>
                <p className="text-[11px] text-[var(--text-muted)]">
                  Thư sẽ xuất hiện trong mục Hộp thư trên thanh menu của học sinh.
                </p>
              </div>
            </div>

            <form onSubmit={(e) => void handleSendSubmit(e)} className="mt-4 space-y-4">
              <div>
                <span className="block text-xs font-semibold text-[var(--text-secondary)] mb-1.5">
                  Đối tượng nhận thư
                </span>
                <div className="flex items-center gap-1 p-1 bg-[var(--bg-subtle)] rounded-[10px]">
                  <button
                    type="button"
                    onClick={() => setTargetType('all')}
                    className={`flex-1 inline-flex items-center justify-center gap-1.5 py-2 px-3 text-xs font-semibold rounded-[8px] transition-colors ${
                      targetType === 'all'
                        ? 'bg-[var(--bg-surface)] text-[var(--text-primary)] shadow-sm'
                        : 'text-[var(--text-muted)] hover:text-[var(--text-primary)]'
                    }`}
                  >
                    <Users className="w-3.5 h-3.5" />
                    Tất cả người dùng
                  </button>
                  <button
                    type="button"
                    onClick={() => setTargetType('user')}
                    className={`flex-1 inline-flex items-center justify-center gap-1.5 py-2 px-3 text-xs font-semibold rounded-[8px] transition-colors ${
                      targetType === 'user'
                        ? 'bg-[var(--bg-surface)] text-[var(--text-primary)] shadow-sm'
                        : 'text-[var(--text-muted)] hover:text-[var(--text-primary)]'
                    }`}
                  >
                    <User className="w-3.5 h-3.5" />
                    Riêng từng người
                  </button>
                </div>
              </div>

              {targetType === 'user' ? (
                <div className="space-y-3 p-3.5 rounded-[10px] bg-[var(--bg-subtle)]/70 border border-[var(--border-hairline)]">
                  {studentSuggestions.length > 0 ? (
                    <div>
                      <label
                        htmlFor="notif-student-pick"
                        className="block text-[11px] font-semibold text-[var(--text-secondary)] mb-1"
                      >
                        Chọn nhanh từ danh sách đã làm bài
                      </label>
                      <select
                        id="notif-student-pick"
                        value=""
                        onChange={(e) => {
                          const idx = Number(e.target.value);
                          const chosen = studentSuggestions[idx];
                          if (chosen) {
                            setTargetStudentName(chosen.name);
                            setTargetStudentClass(chosen.className);
                          }
                        }}
                        className="jf-input w-full h-9 px-3 text-xs bg-[var(--bg-surface)]"
                      >
                        <option value="">-- Chọn học sinh --</option>
                        {studentSuggestions.map((s, idx) => (
                          <option key={`${s.name}-${s.className}`} value={idx}>
                            {s.name}
                            {s.className ? ` · ${s.className}` : ''}
                          </option>
                        ))}
                      </select>
                    </div>
                  ) : null}

                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                    <div className="sm:col-span-2">
                      <label
                        htmlFor="notif-student-name"
                        className="block text-[11px] font-semibold text-[var(--text-secondary)] mb-1"
                      >
                        Tên người nhận
                      </label>
                      <input
                        id="notif-student-name"
                        type="text"
                        maxLength={80}
                        value={targetStudentName}
                        onChange={(e) => setTargetStudentName(e.target.value)}
                        placeholder="Ví dụ: Đỗ Tùng Lâm"
                        className="jf-input w-full h-9 px-3 text-sm bg-[var(--bg-surface)]"
                      />
                    </div>
                    <div>
                      <label
                        htmlFor="notif-student-class"
                        className="block text-[11px] font-semibold text-[var(--text-secondary)] mb-1"
                      >
                        Lớp (tùy chọn)
                      </label>
                      <input
                        id="notif-student-class"
                        type="text"
                        maxLength={40}
                        value={targetStudentClass}
                        onChange={(e) => setTargetStudentClass(e.target.value)}
                        placeholder="11C4"
                        className="jf-input w-full h-9 px-3 text-sm bg-[var(--bg-surface)]"
                      />
                    </div>
                  </div>
                  <p className="text-[11px] text-[var(--text-muted)]">
                    Không phân biệt chữ hoa/thường. Nếu để trống lớp, thư sẽ gửi cho mọi người trùng tên.
                  </p>
                </div>
              ) : null}

              <div>
                <label
                  htmlFor="notif-title-input"
                  className="block text-xs font-semibold text-[var(--text-secondary)] mb-1"
                >
                  Tiêu đề thư
                </label>
                <input
                  id="notif-title-input"
                  type="text"
                  maxLength={160}
                  value={notifTitle}
                  onChange={(e) => setNotifTitle(e.target.value)}
                  placeholder="Ví dụ: Nhắc nhở hoàn thành đề Tiếng Anh trước 21h"
                  className="jf-input w-full h-10 px-3.5 text-sm"
                />
              </div>

              <div>
                <label
                  htmlFor="notif-body-input"
                  className="block text-xs font-semibold text-[var(--text-secondary)] mb-1"
                >
                  Nội dung thông báo
                </label>
                <textarea
                  id="notif-body-input"
                  rows={4}
                  maxLength={2000}
                  value={notifBody}
                  onChange={(e) => setNotifBody(e.target.value)}
                  placeholder="Nhập lời nhắn hoặc thông báo bạn muốn gửi..."
                  className="jf-input w-full p-3 text-sm leading-relaxed resize-y"
                />
              </div>

              {sendFeedback ? (
                <div
                  className={`p-3 rounded-[10px] border text-xs flex items-start gap-2 ${
                    sendFeedback.type === 'ok'
                      ? 'bg-[var(--success-soft)] border-[var(--success)]/35 text-[var(--success)]'
                      : 'bg-[var(--danger-soft)] border-[var(--danger)]/35 text-[var(--danger)]'
                  }`}
                >
                  {sendFeedback.type === 'ok' ? (
                    <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
                  ) : (
                    <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                  )}
                  <span>{sendFeedback.text}</span>
                </div>
              ) : null}

              <button
                type="submit"
                disabled={sending}
                className="w-full inline-flex items-center justify-center gap-2 py-2.5 px-4 text-sm font-semibold text-[var(--accent-fg)] bg-[var(--accent)] rounded-[10px] hover:bg-[var(--accent-hover)] disabled:opacity-60 active:scale-[0.99] transition-[background-color,transform]"
              >
                <Send className="w-4 h-4" />
                {sending
                  ? 'Đang gửi...'
                  : targetType === 'all'
                    ? 'Gửi tới tất cả người dùng'
                    : 'Gửi thư riêng'}
              </button>
            </form>
          </section>

          {/* Card 2: First-Visit Welcome Modal Config */}
          <section className="jf-card p-5">
            <div className="flex items-center gap-2.5 pb-3 border-b border-[var(--border-hairline)]">
              <div className="w-8 h-8 rounded-[9px] bg-[var(--amber-soft)] text-[var(--amber)] flex items-center justify-center shrink-0">
                <Sparkles className="w-4 h-4" />
              </div>
              <div>
                <h2 className="text-sm sm:text-base font-bold text-[var(--text-primary)]">
                  Lời chào tự động lần đầu vào web
                </h2>
                <p className="text-[11px] text-[var(--text-muted)]">
                  Tự động bật hộp thoại thông báo khi học sinh vào TestLQD lần đầu.
                </p>
              </div>
            </div>

            <form onSubmit={(e) => void handleSaveWelcomeSubmit(e)} className="mt-4 space-y-4">
              <label className="flex items-center justify-between gap-3 cursor-pointer p-3 rounded-[10px] bg-[var(--bg-subtle)]/70 border border-[var(--border-hairline)]">
                <div>
                  <span className="block text-sm font-semibold text-[var(--text-primary)]">
                    Bật lời chào tự động
                  </span>
                  <span className="block text-[11px] text-[var(--text-muted)]">
                    Đang ở phiên bản #{welcomeSetting?.version ?? 1}
                  </span>
                </div>
                <input
                  type="checkbox"
                  checked={welcomeEnabled}
                  onChange={(e) => setWelcomeEnabled(e.target.checked)}
                  className="w-4 h-4 accent-[var(--accent)]"
                />
              </label>

              <div>
                <label
                  htmlFor="welcome-title-input"
                  className="block text-xs font-semibold text-[var(--text-secondary)] mb-1"
                >
                  Tiêu đề lời chào
                </label>
                <input
                  id="welcome-title-input"
                  type="text"
                  maxLength={160}
                  value={welcomeTitle}
                  onChange={(e) => setWelcomeTitle(e.target.value)}
                  placeholder="Ví dụ: Chào mừng bạn đến với TestLQD!"
                  className="jf-input w-full h-10 px-3.5 text-sm"
                />
              </div>

              <div>
                <label
                  htmlFor="welcome-body-input"
                  className="block text-xs font-semibold text-[var(--text-secondary)] mb-1"
                >
                  Nội dung hiển thị khi lần đầu truy cập
                </label>
                <textarea
                  id="welcome-body-input"
                  rows={4}
                  maxLength={2000}
                  value={welcomeBody}
                  onChange={(e) => setWelcomeBody(e.target.value)}
                  placeholder="Nhập hướng dẫn, lưu ý hoặc lời chào gửi tới học sinh..."
                  className="jf-input w-full p-3 text-sm leading-relaxed resize-y"
                />
              </div>

              <label className="flex items-center gap-2.5 text-xs text-[var(--text-secondary)] cursor-pointer">
                <input
                  type="checkbox"
                  checked={bumpVersion}
                  onChange={(e) => setBumpVersion(e.target.checked)}
                  className="w-4 h-4 accent-[var(--accent)]"
                />
                <span>Hiện lại thông báo này cho cả những người đã xem trước đây</span>
              </label>

              {welcomeFeedback ? (
                <div
                  className={`p-3 rounded-[10px] border text-xs flex items-start gap-2 ${
                    welcomeFeedback.type === 'ok'
                      ? 'bg-[var(--success-soft)] border-[var(--success)]/35 text-[var(--success)]'
                      : 'bg-[var(--danger-soft)] border-[var(--danger)]/35 text-[var(--danger)]'
                  }`}
                >
                  {welcomeFeedback.type === 'ok' ? (
                    <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
                  ) : (
                    <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                  )}
                  <span>{welcomeFeedback.text}</span>
                </div>
              ) : null}

                <div className="flex flex-wrap items-center gap-2.5">
                  <button
                    type="button"
                    onClick={() => onPreviewWelcome(welcomeTitle, welcomeBody)}
                    className="flex-1 inline-flex items-center justify-center gap-1.5 py-2.5 px-4 text-xs sm:text-sm font-semibold text-[var(--text-primary)] bg-[var(--bg-subtle)] border border-[var(--border-hairline)] rounded-[10px] hover:bg-[var(--bg-hover)] transition-colors whitespace-nowrap"
                  >
                    <Eye className="w-4 h-4" />
                    Xem trước
                  </button>
                  <button
                    type="submit"
                    disabled={savingWelcome || deletingWelcome}
                    className="flex-1 inline-flex items-center justify-center gap-1.5 py-2.5 px-4 text-xs sm:text-sm font-semibold text-[var(--accent-fg)] bg-[var(--accent)] rounded-[10px] hover:bg-[var(--accent-hover)] disabled:opacity-60 transition-colors whitespace-nowrap"
                  >
                    <Save className="w-4 h-4" />
                    {savingWelcome ? 'Đang lưu...' : 'Lưu lời chào'}
                  </button>
                </div>

                {welcomeSetting ? (
                  <button
                    type="button"
                    disabled={deletingWelcome || savingWelcome}
                    onClick={() => setConfirmDeleteWelcomeOpen(true)}
                    className="w-full inline-flex items-center justify-center gap-1.5 py-2 px-4 text-xs font-semibold text-[var(--danger)] bg-[var(--danger-soft)] border border-[var(--danger)]/35 rounded-[10px] hover:opacity-90 disabled:opacity-50 transition-opacity whitespace-nowrap"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    {deletingWelcome ? 'Đang xóa pop-up...' : 'Xóa pop-up lời chào'}
                  </button>
                ) : null}
            </form>
          </section>
        </div>

        {/* Right column: Sent Notifications List */}
        <section className="lg:col-span-6 jf-card p-5">
          <div className="flex items-center justify-between gap-2 pb-3 border-b border-[var(--border-hairline)]">
            <h2 className="text-sm sm:text-base font-bold text-[var(--text-primary)]">
              Thư đã gửi ({notifications.length})
            </h2>
            <span className="text-[11px] text-[var(--text-muted)]">Mới nhất lên đầu</span>
          </div>

          <div className="mt-4 space-y-3">
            {notificationsLoading && notifications.length === 0 ? (
              <p className="py-10 text-center text-xs text-[var(--text-muted)]">
                Đang tải danh sách thông báo...
              </p>
            ) : notifications.length === 0 ? (
              <div className="py-12 text-center">
                <Mail className="w-8 h-8 text-[var(--text-muted)] mx-auto opacity-60" />
                <p className="mt-2.5 text-sm font-semibold text-[var(--text-primary)]">
                  Chưa có thông báo nào được gửi
                </p>
                <p className="mt-1 text-xs text-[var(--text-muted)]">
                  Soạn thư bên trái để gửi tới cả lớp hoặc riêng một học sinh.
                </p>
              </div>
            ) : (
              notifications.map((item) => {
                const isPersonal = item.targetType === 'user';
                return (
                  <article
                    key={item.id}
                    className="p-4 rounded-[12px] border border-[var(--border-hairline)] bg-[var(--bg-surface)]"
                  >
                    <div className="flex items-start justify-between gap-3">
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
                          <span
                            className={`inline-flex items-center gap-1 font-semibold ${
                              isPersonal ? 'text-[var(--amber)]' : 'text-[var(--accent)]'
                            }`}
                          >
                            {isPersonal ? (
                              <User className="w-3 h-3" />
                            ) : (
                              <Users className="w-3 h-3" />
                            )}
                            {isPersonal
                              ? `${item.targetStudentName}${item.targetStudentClass ? ` · ${item.targetStudentClass}` : ''}`
                              : 'Tất cả người dùng'}
                          </span>
                          <span className="text-[var(--border-strong)]" aria-hidden="true">
                            ·
                          </span>
                          <span className="text-[var(--text-muted)] tabular-nums">
                            {formatVietnameseDate(item.createdAt)}
                          </span>
                        </div>
                        <h3 className="mt-1 text-sm font-bold text-[var(--text-primary)] leading-snug">
                          {item.title}
                        </h3>
                      </div>

                      <button
                        type="button"
                        onClick={() => setDeleteTarget(item)}
                        aria-label={`Xóa thông báo ${item.title}`}
                        className="p-1.5 rounded-[8px] text-[var(--text-muted)] hover:text-[var(--danger)] hover:bg-[var(--danger-soft)] transition-colors shrink-0"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>

                    <p className="mt-2 text-xs sm:text-[13px] text-[var(--text-secondary)] leading-relaxed whitespace-pre-line">
                      {item.body}
                    </p>
                  </article>
                );
              })
            )}
          </div>
        </section>
      </div>

      <ConfirmModal
        open={Boolean(deleteTarget)}
        title="Xóa thông báo đã gửi?"
        description={
          deleteTarget
            ? `Thông báo "${deleteTarget.title}" sẽ bị xóa khỏi hộp thư của học sinh.`
            : ''
        }
        confirmLabel="Xóa thông báo"
        cancelLabel="Hủy"
        variant="danger"
        onCancel={() => setDeleteTarget(null)}
        onConfirm={() => {
          const id = deleteTarget?.id;
          setDeleteTarget(null);
          if (id) void onDeleteNotification(id);
        }}
      />
      <ConfirmModal
        open={confirmDeleteWelcomeOpen}
        title="Xóa pop-up lời chào?"
        description="Hộp thoại lời chào sẽ bị xóa khỏi hệ thống và không còn hiện khi học sinh vào web nữa. Bạn có thể tạo lại bất cứ lúc nào."
        confirmLabel="Xóa pop-up"
        cancelLabel="Hủy"
        variant="danger"
        onCancel={() => setConfirmDeleteWelcomeOpen(false)}
        onConfirm={() => void handleConfirmDeleteWelcome()}
      />
    </main>
  );
}
