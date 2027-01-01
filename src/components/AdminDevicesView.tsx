import { useMemo, useState } from 'react';
import {
  AlertCircle,
  Ban,
  Check,
  CheckCircle2,
  Copy,
  Lock,
  Pencil,
  RefreshCw,
  Search,
  ShieldOff,
  Smartphone,
  Trash2,
  Unlock,
  UserX,
  X,
} from 'lucide-react';
import type { DeviceRecord, UserBanRule } from '../types/exam';
import { formatVietnameseDate } from '../utils/examParser';
import { ConfirmModal } from './ConfirmModal';

interface AdminDevicesViewProps {
  devices: DeviceRecord[];
  bans: UserBanRule[];
  loading: boolean;
  onRefresh: () => void;
  onUpdateDevice: (params: {
    deviceId: string;
    studentName: string;
    studentClass: string;
    nameLocked: boolean;
    isBanned: boolean;
    banReason: string;
  }) => Promise<void>;
  onDeleteDevice: (deviceId: string) => Promise<void>;
  onAddBanRule: (params: {
    targetName: string;
    targetClass: string;
    reason: string;
  }) => Promise<void>;
  onDeleteBanRule: (banId: string) => Promise<void>;
}

type DeviceFilter = 'all' | 'active' | 'locked' | 'banned';

export function AdminDevicesView({
  devices,
  bans,
  loading,
  onRefresh,
  onUpdateDevice,
  onDeleteDevice,
  onAddBanRule,
  onDeleteBanRule,
}: AdminDevicesViewProps) {
  const [search, setSearch] = useState('');
  const [filter, setFilter] = useState<DeviceFilter>('all');
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);

  // Rename dialog state
  const [renameTarget, setRenameTarget] = useState<DeviceRecord | null>(null);
  const [renameName, setRenameName] = useState('');
  const [renameClass, setRenameClass] = useState('');
  const [renameLock, setRenameLock] = useState(true);

  // Ban device dialog state
  const [banDeviceTarget, setBanDeviceTarget] = useState<DeviceRecord | null>(null);
  const [banDeviceReason, setBanDeviceReason] = useState('');

  // Delete device confirmation
  const [deleteTarget, setDeleteTarget] = useState<DeviceRecord | null>(null);

  // Manual name/class ban form
  const [manualName, setManualName] = useState('');
  const [manualClass, setManualClass] = useState('');
  const [manualReason, setManualReason] = useState('');
  const [addingBan, setAddingBan] = useState(false);
  const [deleteBanTarget, setDeleteBanTarget] = useState<UserBanRule | null>(null);

  const stats = useMemo(
    () => ({
      total: devices.length,
      locked: devices.filter((d) => d.nameLocked).length,
      bannedDevices: devices.filter((d) => d.isBanned).length,
      bannedUsers: bans.length,
    }),
    [bans.length, devices]
  );

  const filteredDevices = useMemo(() => {
    const q = search.trim().toLowerCase();
    return devices.filter((d) => {
      if (filter === 'active' && d.isBanned) return false;
      if (filter === 'locked' && !d.nameLocked) return false;
      if (filter === 'banned' && !d.isBanned) return false;
      if (!q) return true;
      return (
        d.studentName.toLowerCase().includes(q) ||
        d.studentClass.toLowerCase().includes(q) ||
        d.deviceName.toLowerCase().includes(q) ||
        d.deviceId.toLowerCase().includes(q)
      );
    });
  }, [devices, filter, search]);

  const handleCopy = async (id: string) => {
    try {
      await navigator.clipboard.writeText(id);
      setCopiedId(id);
      window.setTimeout(() => setCopiedId((prev) => (prev === id ? null : prev)), 1500);
    } catch {
      // ignore
    }
  };

  const openRenameModal = (dev: DeviceRecord) => {
    setRenameTarget(dev);
    setRenameName(dev.studentName);
    setRenameClass(dev.studentClass);
    setRenameLock(dev.nameLocked || true);
  };

  const submitRename = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!renameTarget) return;
    const cleanName = renameName.trim();
    if (cleanName.length < 2) {
      setFeedback({ type: 'err', text: 'Tên người dùng cần ít nhất 2 ký tự.' });
      return;
    }
    setBusyId(renameTarget.deviceId);
    setFeedback(null);
    try {
      await onUpdateDevice({
        deviceId: renameTarget.deviceId,
        studentName: cleanName,
        studentClass: renameClass.trim(),
        nameLocked: renameLock,
        isBanned: renameTarget.isBanned,
        banReason: renameTarget.banReason,
      });
      setRenameTarget(null);
      setFeedback({
        type: 'ok',
        text: renameLock
          ? `Đã đổi tên thành "${cleanName}" và khóa cứng tên người dùng.`
          : `Đã đổi tên người dùng thành "${cleanName}".`,
      });
    } catch (err) {
      setFeedback({
        type: 'err',
        text: err instanceof Error ? err.message : 'Không thể đổi tên người dùng.',
      });
    } finally {
      setBusyId(null);
    }
  };

  const handleToggleLockName = async (dev: DeviceRecord) => {
    setBusyId(dev.deviceId);
    setFeedback(null);
    try {
      await onUpdateDevice({
        deviceId: dev.deviceId,
        studentName: dev.studentName,
        studentClass: dev.studentClass,
        nameLocked: !dev.nameLocked,
        isBanned: dev.isBanned,
        banReason: dev.banReason,
      });
      setFeedback({
        type: 'ok',
        text: !dev.nameLocked
          ? `Đã khóa cứng tên của "${dev.studentName || dev.deviceId}".`
          : `Đã mở khóa đổi tên cho "${dev.studentName || dev.deviceId}".`,
      });
    } catch (err) {
      setFeedback({
        type: 'err',
        text: err instanceof Error ? err.message : 'Không thể cập nhật trạng thái khóa tên.',
      });
    } finally {
      setBusyId(null);
    }
  };

  const handleUnbanDevice = async (dev: DeviceRecord) => {
    setBusyId(dev.deviceId);
    setFeedback(null);
    try {
      await onUpdateDevice({
        deviceId: dev.deviceId,
        studentName: dev.studentName,
        studentClass: dev.studentClass,
        nameLocked: dev.nameLocked,
        isBanned: false,
        banReason: '',
      });
      setFeedback({
        type: 'ok',
        text: `Đã mở khóa truy cập cho thiết bị của "${dev.studentName || dev.deviceId}".`,
      });
    } catch (err) {
      setFeedback({
        type: 'err',
        text: err instanceof Error ? err.message : 'Không thể mở khóa thiết bị.',
      });
    } finally {
      setBusyId(null);
    }
  };

  const submitBanDevice = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!banDeviceTarget) return;
    setBusyId(banDeviceTarget.deviceId);
    setFeedback(null);
    try {
      await onUpdateDevice({
        deviceId: banDeviceTarget.deviceId,
        studentName: banDeviceTarget.studentName,
        studentClass: banDeviceTarget.studentClass,
        nameLocked: banDeviceTarget.nameLocked,
        isBanned: true,
        banReason: banDeviceReason.trim(),
      });
      const label = banDeviceTarget.studentName || banDeviceTarget.deviceId;
      setBanDeviceTarget(null);
      setBanDeviceReason('');
      setFeedback({
        type: 'ok',
        text: `Đã khóa quyền truy cập của thiết bị "${label}".`,
      });
    } catch (err) {
      setFeedback({
        type: 'err',
        text: err instanceof Error ? err.message : 'Không thể khóa thiết bị.',
      });
    } finally {
      setBusyId(null);
    }
  };

  const submitManualBan = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanName = manualName.trim();
    if (cleanName.length < 2) {
      setFeedback({ type: 'err', text: 'Vui lòng nhập tên người dùng cần chặn (ít nhất 2 ký tự).' });
      return;
    }
    setAddingBan(true);
    setFeedback(null);
    try {
      await onAddBanRule({
        targetName: cleanName,
        targetClass: manualClass.trim(),
        reason: manualReason.trim(),
      });
      setManualName('');
      setManualClass('');
      setManualReason('');
      setFeedback({
        type: 'ok',
        text: `Đã thêm lệnh chặn tài khoản "${cleanName}".`,
      });
    } catch (err) {
      setFeedback({
        type: 'err',
        text: err instanceof Error ? err.message : 'Không thể thêm lệnh chặn.',
      });
    } finally {
      setAddingBan(false);
    }
  };

  return (
    <main className="max-w-[1280px] mx-auto px-4 sm:px-6 pt-6 pb-16 animate-panel-enter">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-5 border-b border-[var(--border-hairline)]">
        <div>
          <h1 className="text-xl sm:text-2xl font-extrabold tracking-tight text-[var(--text-primary)]">
            Người dùng &amp; Thiết bị
          </h1>
          <p className="text-xs sm:text-sm text-[var(--text-muted)] mt-0.5">
            Đổi tên, khóa cứng tên người dùng và khóa thiết bị hoặc chặn truy cập theo tên/lớp.
          </p>
        </div>

        <button
          type="button"
          onClick={onRefresh}
          disabled={loading}
          className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-[var(--text-primary)] bg-[var(--bg-surface)] border border-[var(--border-hairline)] rounded-[10px] hover:bg-[var(--bg-subtle)] disabled:opacity-60 transition-colors whitespace-nowrap shrink-0"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
          Làm mới
        </button>
      </div>

      {/* Summary strip */}
      <section className="mt-5 grid grid-cols-2 md:grid-cols-4 gap-3">
        <div className="jf-card px-4 py-3">
          <p className="text-[11px] font-medium text-[var(--text-muted)]">Thiết bị đã ghi nhận</p>
          <p className="mt-1 text-xl font-bold font-mono text-[var(--text-primary)] tabular-nums">
            {stats.total}
          </p>
        </div>
        <div className="jf-card px-4 py-3">
          <p className="text-[11px] font-medium text-[var(--text-muted)]">Đang khóa tên</p>
          <p className="mt-1 text-xl font-bold font-mono text-[var(--amber)] tabular-nums">
            {stats.locked}
          </p>
        </div>
        <div className="jf-card px-4 py-3">
          <p className="text-[11px] font-medium text-[var(--text-muted)]">Thiết bị bị khóa</p>
          <p className="mt-1 text-xl font-bold font-mono text-[var(--danger)] tabular-nums">
            {stats.bannedDevices}
          </p>
        </div>
        <div className="jf-card px-4 py-3">
          <p className="text-[11px] font-medium text-[var(--text-muted)]">Lệnh chặn tên/lớp</p>
          <p className="mt-1 text-xl font-bold font-mono text-[var(--danger)] tabular-nums">
            {stats.bannedUsers}
          </p>
        </div>
      </section>

      {feedback ? (
        <div
          className={`mt-4 p-3 rounded-[10px] border text-xs flex items-start justify-between gap-2 ${
            feedback.type === 'ok'
              ? 'bg-[var(--success-soft)] border-[var(--success)]/35 text-[var(--success)]'
              : 'bg-[var(--danger-soft)] border-[var(--danger)]/35 text-[var(--danger)]'
          }`}
        >
          <div className="flex items-start gap-2">
            {feedback.type === 'ok' ? (
              <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
            ) : (
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
            )}
            <span>{feedback.text}</span>
          </div>
          <button
            type="button"
            onClick={() => setFeedback(null)}
            className="font-semibold hover:underline shrink-0"
          >
            Đóng
          </button>
        </div>
      ) : null}

      <div className="mt-6 grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Left: Device List */}
        <section className="order-last lg:order-first lg:col-span-8 jf-card p-5 space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <h2 className="text-sm sm:text-base font-bold text-[var(--text-primary)]">
              Thiết bị truy cập ({filteredDevices.length})
            </h2>

            <div className="flex flex-wrap items-center gap-1 p-1 bg-[var(--bg-subtle)] rounded-[10px]">
              {(
                [
                  { id: 'all', label: 'Tất cả' },
                  { id: 'active', label: 'Hoạt động' },
                  { id: 'locked', label: 'Khóa tên' },
                  { id: 'banned', label: 'Bị chặn' },
                ] as const
              ).map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setFilter(tab.id)}
                  className={`px-2.5 py-1 text-[11px] font-semibold rounded-[7px] transition-colors whitespace-nowrap ${
                    filter === tab.id
                      ? 'bg-[var(--bg-surface)] text-[var(--text-primary)] shadow-sm'
                      : 'text-[var(--text-muted)] hover:text-[var(--text-primary)]'
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>
          </div>

          <div className="relative">
            <Search className="w-4 h-4 text-[var(--text-muted)] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Tìm theo tên, lớp, tên thiết bị hoặc mã máy..."
              className="jf-input w-full h-9 pl-9 pr-3 text-xs sm:text-sm"
            />
          </div>

          <div className="space-y-3">
            {loading && devices.length === 0 ? (
              <p className="py-10 text-center text-xs text-[var(--text-muted)]">
                Đang tải danh sách thiết bị...
              </p>
            ) : filteredDevices.length === 0 ? (
              <div className="py-12 text-center">
                <Smartphone className="w-8 h-8 text-[var(--text-muted)] mx-auto opacity-60" />
                <p className="mt-2.5 text-sm font-semibold text-[var(--text-primary)]">
                  Chưa có thiết bị phù hợp
                </p>
                <p className="mt-1 text-xs text-[var(--text-muted)]">
                  Khi học sinh mở TestLQD và nhập tên, thiết bị sẽ tự động xuất hiện tại đây.
                </p>
              </div>
            ) : (
              filteredDevices.map((dev) => {
                const isBusy = busyId === dev.deviceId;
                return (
                  <article
                    key={dev.deviceId}
                    className={`p-4 rounded-[12px] border transition-colors ${
                      dev.isBanned
                        ? 'bg-[var(--danger-soft)]/35 border-[var(--danger)]/40'
                        : dev.nameLocked
                          ? 'bg-[var(--amber-soft)]/25 border-[var(--amber)]/35'
                          : 'bg-[var(--bg-surface)] border-[var(--border-hairline)]'
                    }`}
                  >
                    <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3">
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                          <h3 className="text-sm font-bold text-[var(--text-primary)]">
                            {dev.studentName || '(Chưa đặt tên)'}
                          </h3>
                          {dev.studentClass ? (
                            <span className="text-xs font-semibold text-[var(--text-secondary)]">
                              · {dev.studentClass}
                            </span>
                          ) : null}
                          {dev.nameLocked ? (
                            <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-[var(--amber)]">
                              <Lock className="w-3 h-3" />
                              Đã khóa tên
                            </span>
                          ) : null}
                          {dev.isBanned ? (
                            <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-[var(--danger)]">
                              <Ban className="w-3 h-3" />
                              Đã chặn
                            </span>
                          ) : null}
                        </div>

                        <div className="mt-1.5 flex flex-wrap items-center gap-x-2.5 gap-y-1 text-[11px] text-[var(--text-muted)]">
                          <span className="inline-flex items-center gap-1">
                            <Smartphone className="w-3 h-3" />
                            {dev.deviceName}
                          </span>
                          <span aria-hidden="true">·</span>
                          <button
                            type="button"
                            onClick={() => void handleCopy(dev.deviceId)}
                            className="inline-flex items-center gap-1 font-mono hover:text-[var(--text-primary)] transition-colors"
                            title="Sao chép ID máy"
                          >
                            {dev.deviceId.slice(0, 14)}…
                            {copiedId === dev.deviceId ? (
                              <Check className="w-3 h-3 text-[var(--success)]" />
                            ) : (
                              <Copy className="w-3 h-3" />
                            )}
                          </button>
                          <span aria-hidden="true">·</span>
                          <span className="tabular-nums">
                            Truy cập: {formatVietnameseDate(dev.lastSeenAt)}
                          </span>
                        </div>

                        {dev.isBanned && dev.banReason ? (
                          <p className="mt-1.5 text-xs text-[var(--danger)]">
                            Lý do khóa: {dev.banReason}
                          </p>
                        ) : null}
                      </div>

                      <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() => openRenameModal(dev)}
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 text-[11px] font-semibold text-[var(--text-primary)] bg-[var(--bg-subtle)] border border-[var(--border-hairline)] rounded-[8px] hover:bg-[var(--bg-hover)] disabled:opacity-50 transition-colors"
                        >
                          <Pencil className="w-3 h-3" />
                          Đổi tên
                        </button>

                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() => void handleToggleLockName(dev)}
                          className={`inline-flex items-center gap-1 px-2.5 py-1.5 text-[11px] font-semibold rounded-[8px] border transition-colors disabled:opacity-50 ${
                            dev.nameLocked
                              ? 'bg-[var(--amber-soft)] border-[var(--amber)]/40 text-[var(--amber)] hover:opacity-90'
                              : 'bg-[var(--bg-surface)] border-[var(--border-hairline)] text-[var(--text-secondary)] hover:bg-[var(--bg-subtle)]'
                          }`}
                        >
                          {dev.nameLocked ? (
                            <>
                              <Unlock className="w-3 h-3" />
                              Mở tên
                            </>
                          ) : (
                            <>
                              <Lock className="w-3 h-3" />
                              Khóa tên
                            </>
                          )}
                        </button>

                        {dev.isBanned ? (
                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() => void handleUnbanDevice(dev)}
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 text-[11px] font-semibold text-[var(--success)] bg-[var(--success-soft)] border border-[var(--success)]/35 rounded-[8px] hover:opacity-90 disabled:opacity-50 transition-opacity"
                          >
                            <ShieldOff className="w-3 h-3" />
                            Gỡ chặn
                          </button>
                        ) : (
                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() => {
                              setBanDeviceTarget(dev);
                              setBanDeviceReason('');
                            }}
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 text-[11px] font-semibold text-[var(--danger)] bg-[var(--danger-soft)] border border-[var(--danger)]/35 rounded-[8px] hover:opacity-90 disabled:opacity-50 transition-opacity"
                          >
                            <Ban className="w-3 h-3" />
                            Khóa máy
                          </button>
                        )}

                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() => setDeleteTarget(dev)}
                          aria-label={`Xóa thiết bị ${dev.studentName || dev.deviceId}`}
                          className="p-1.5 text-[var(--text-muted)] hover:text-[var(--danger)] hover:bg-[var(--danger-soft)] rounded-[8px] transition-colors"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                  </article>
                );
              })
            )}
          </div>
        </section>

        {/* Right: Ban by Name / Class Rules */}
        <section className="order-first lg:order-last lg:col-span-4 jf-card p-5 space-y-4 border-[var(--danger)]/35">
          <div className="flex items-center gap-2.5 pb-3 border-b border-[var(--border-hairline)]">
            <div className="w-8 h-8 rounded-[9px] bg-[var(--danger-soft)] text-[var(--danger)] flex items-center justify-center shrink-0">
              <UserX className="w-4 h-4" />
            </div>
            <div>
              <h2 className="text-sm font-bold text-[var(--text-primary)]">
                Chặn theo tên / lớp (Ban acc)
              </h2>
              <p className="text-[11px] text-[var(--text-muted)]">
                Chặn kể cả khi người dùng đổi trình duyệt hoặc xóa dữ liệu máy.
              </p>
            </div>
          </div>

          <form onSubmit={(e) => void submitManualBan(e)} className="space-y-3">
            <div>
              <label
                htmlFor="ban-name-input"
                className="block text-[11px] font-semibold text-[var(--text-secondary)] mb-1"
              >
                Tên người dùng cần chặn
              </label>
              <input
                id="ban-name-input"
                type="text"
                maxLength={80}
                value={manualName}
                onChange={(e) => setManualName(e.target.value)}
                placeholder="Ví dụ: Nguyễn Văn A"
                className="jf-input w-full h-9 px-3 text-xs sm:text-sm"
              />
            </div>

            <div>
              <label
                htmlFor="ban-class-input"
                className="block text-[11px] font-semibold text-[var(--text-secondary)] mb-1"
              >
                Lớp (tùy chọn, để trống = chặn mọi lớp trùng tên)
              </label>
              <input
                id="ban-class-input"
                type="text"
                maxLength={40}
                value={manualClass}
                onChange={(e) => setManualClass(e.target.value)}
                placeholder="Ví dụ: 11C4"
                className="jf-input w-full h-9 px-3 text-xs sm:text-sm"
              />
            </div>

            <div>
              <label
                htmlFor="ban-reason-input"
                className="block text-[11px] font-semibold text-[var(--text-secondary)] mb-1"
              >
                Lý do khóa (tùy chọn)
              </label>
              <input
                id="ban-reason-input"
                type="text"
                maxLength={300}
                value={manualReason}
                onChange={(e) => setManualReason(e.target.value)}
                placeholder="Ví dụ: Gian lận trong giờ kiểm tra"
                className="jf-input w-full h-9 px-3 text-xs sm:text-sm"
              />
            </div>

            <button
              type="submit"
              disabled={addingBan}
              className="w-full inline-flex items-center justify-center gap-1.5 py-2 px-4 text-xs font-semibold text-white bg-red-600 rounded-[10px] hover:bg-red-700 disabled:opacity-60 transition-colors"
            >
              <Ban className="w-3.5 h-3.5" />
              {addingBan ? 'Đang chặn...' : 'Thêm vào danh sách chặn'}
            </button>
          </form>

          <div className="pt-3 border-t border-[var(--border-hairline)] space-y-2.5">
            <h3 className="text-xs font-bold text-[var(--text-secondary)]">
              Đang chặn ({bans.length})
            </h3>
            {bans.length === 0 ? (
              <p className="text-xs text-[var(--text-muted)] py-4 text-center">
                Chưa có lệnh chặn theo tên nào.
              </p>
            ) : (
              <div className="space-y-2">
                {bans.map((rule) => (
                  <div
                    key={rule.id}
                    className="p-3 rounded-[10px] bg-[var(--danger-soft)]/40 border border-[var(--danger)]/30 flex items-start justify-between gap-2"
                  >
                    <div className="min-w-0">
                      <p className="text-xs font-bold text-[var(--text-primary)] truncate">
                        {rule.targetName}
                        {rule.targetClass ? ` · ${rule.targetClass}` : ' · Mọi lớp'}
                      </p>
                      {rule.reason ? (
                        <p className="mt-0.5 text-[11px] text-[var(--danger)] leading-snug">
                          {rule.reason}
                        </p>
                      ) : null}
                      <p className="mt-0.5 text-[10px] text-[var(--text-muted)] tabular-nums">
                        {formatVietnameseDate(rule.createdAt)}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => setDeleteBanTarget(rule)}
                      className="px-2 py-1 text-[11px] font-semibold text-[var(--success)] bg-[var(--bg-surface)] border border-[var(--border-hairline)] rounded-[7px] hover:bg-[var(--success-soft)] shrink-0"
                    >
                      Gỡ chặn
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>
        </section>
      </div>

      {/* Rename User Modal */}
      {renameTarget ? (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/50 backdrop-blur-[3px]"
          onClick={() => setRenameTarget(null)}
          role="dialog"
          aria-modal="true"
        >
          <form
            onSubmit={(e) => void submitRename(e)}
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-md jf-card-elevated p-6 space-y-4 animate-modal-pop"
          >
            <div className="flex items-start justify-between gap-3">
              <div>
                <h3 className="text-base font-bold text-[var(--text-primary)]">
                  Đổi tên người dùng
                </h3>
                <p className="text-[11px] text-[var(--text-muted)] mt-0.5 font-mono">
                  {renameTarget.deviceName} · {renameTarget.deviceId.slice(0, 14)}…
                </p>
              </div>
              <button
                type="button"
                onClick={() => setRenameTarget(null)}
                aria-label="Đóng"
                className="p-1.5 rounded-[8px] text-[var(--text-muted)] hover:bg-[var(--bg-subtle)]"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div>
              <label className="block text-xs font-semibold text-[var(--text-secondary)] mb-1">
                Họ và tên mới
              </label>
              <input
                type="text"
                autoFocus
                maxLength={80}
                value={renameName}
                onChange={(e) => setRenameName(e.target.value)}
                className="jf-input w-full h-10 px-3 text-sm"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-[var(--text-secondary)] mb-1">
                Lớp / Nhóm
              </label>
              <input
                type="text"
                maxLength={40}
                value={renameClass}
                onChange={(e) => setRenameClass(e.target.value)}
                className="jf-input w-full h-10 px-3 text-sm"
              />
            </div>

            <label className="flex items-center gap-2.5 text-xs text-[var(--text-secondary)] cursor-pointer">
              <input
                type="checkbox"
                checked={renameLock}
                onChange={(e) => setRenameLock(e.target.checked)}
                className="w-4 h-4 accent-[var(--accent)]"
              />
              <span>Khóa cứng tên này (người dùng không tự đổi lại được)</span>
            </label>

            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setRenameTarget(null)}
                className="px-4 py-2 text-xs font-semibold text-[var(--text-primary)] bg-[var(--bg-subtle)] border border-[var(--border-hairline)] rounded-[10px]"
              >
                Hủy
              </button>
              <button
                type="submit"
                disabled={busyId === renameTarget.deviceId}
                className="px-4 py-2 text-xs font-semibold text-[var(--accent-fg)] bg-[var(--accent)] rounded-[10px] hover:bg-[var(--accent-hover)] disabled:opacity-60"
              >
                Lưu thay đổi
              </button>
            </div>
          </form>
        </div>
      ) : null}

      {/* Ban Device Modal */}
      {banDeviceTarget ? (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/50 backdrop-blur-[3px]"
          onClick={() => setBanDeviceTarget(null)}
          role="dialog"
          aria-modal="true"
        >
          <form
            onSubmit={(e) => void submitBanDevice(e)}
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-md jf-card-elevated p-6 space-y-4 animate-modal-pop"
          >
            <div className="flex items-start justify-between gap-3">
              <div>
                <h3 className="text-base font-bold text-[var(--danger)]">
                  Khóa thiết bị truy cập
                </h3>
                <p className="text-xs text-[var(--text-secondary)] mt-1">
                  Thiết bị của <strong>{banDeviceTarget.studentName || banDeviceTarget.deviceId}</strong> sẽ không thể vào làm bài được nữa.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setBanDeviceTarget(null)}
                aria-label="Đóng"
                className="p-1.5 rounded-[8px] text-[var(--text-muted)] hover:bg-[var(--bg-subtle)]"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div>
              <label className="block text-xs font-semibold text-[var(--text-secondary)] mb-1">
                Lý do khóa (tùy chọn)
              </label>
              <textarea
                rows={3}
                maxLength={300}
                value={banDeviceReason}
                onChange={(e) => setBanDeviceReason(e.target.value)}
                placeholder="Ví dụ: Phát hiện gian lận hoặc giả mạo tên bạn khác..."
                className="jf-input w-full p-3 text-sm resize-y"
              />
            </div>

            <div className="flex justify-end gap-2 pt-1">
              <button
                type="button"
                onClick={() => setBanDeviceTarget(null)}
                className="px-4 py-2 text-xs font-semibold text-[var(--text-primary)] bg-[var(--bg-subtle)] border border-[var(--border-hairline)] rounded-[10px]"
              >
                Hủy
              </button>
              <button
                type="submit"
                disabled={busyId === banDeviceTarget.deviceId}
                className="px-4 py-2 text-xs font-semibold text-white bg-red-600 rounded-[10px] hover:bg-red-700 disabled:opacity-60"
              >
                Khóa thiết bị
              </button>
            </div>
          </form>
        </div>
      ) : null}

      <ConfirmModal
        open={Boolean(deleteTarget)}
        title="Xóa bản ghi thiết bị?"
        description={
          deleteTarget
            ? `Bản ghi của "${deleteTarget.studentName || deleteTarget.deviceId}" sẽ bị xóa khỏi danh sách quản lý. Nếu họ quay lại web, thiết bị sẽ được ghi nhận như mới.`
            : ''
        }
        confirmLabel="Xóa"
        cancelLabel="Hủy"
        variant="danger"
        onCancel={() => setDeleteTarget(null)}
        onConfirm={() => {
          const id = deleteTarget?.deviceId;
          setDeleteTarget(null);
          if (id) void onDeleteDevice(id);
        }}
      />

      <ConfirmModal
        open={Boolean(deleteBanTarget)}
        title="Gỡ lệnh chặn người dùng?"
        description={
          deleteBanTarget
            ? `"${deleteBanTarget.targetName}" sẽ có thể truy cập lại TestLQD bình thường.`
            : ''
        }
        confirmLabel="Gỡ chặn"
        cancelLabel="Hủy"
        onCancel={() => setDeleteBanTarget(null)}
        onConfirm={() => {
          const id = deleteBanTarget?.id;
          setDeleteBanTarget(null);
          if (id) void onDeleteBanRule(id);
        }}
      />
    </main>
  );
}
