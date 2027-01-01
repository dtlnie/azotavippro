import { useEffect } from 'react';
import { Sparkles, X } from 'lucide-react';

interface WelcomeModalProps {
  open: boolean;
  title: string;
  body: string;
  isPreview?: boolean;
  onClose: () => void;
}

export function WelcomeModal({
  open,
  title,
  body,
  isPreview = false,
  onClose,
}: WelcomeModalProps) {
  useEffect(() => {
    if (!open) return;
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [open, onClose]);

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/55 backdrop-blur-[3px]"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-labelledby="welcome-modal-title"
    >
      <div
        className="w-full max-w-md jf-card-elevated p-6 animate-modal-pop"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <div className="w-10 h-10 rounded-[12px] bg-[var(--accent-soft)] text-[var(--accent)] flex items-center justify-center shrink-0">
              <Sparkles className="w-5 h-5" />
            </div>
            <div>
              {isPreview ? (
                <p className="text-[11px] font-semibold text-[var(--amber)]">
                  Bản xem trước lời chào
                </p>
              ) : null}
              <h2
                id="welcome-modal-title"
                className="text-lg font-extrabold tracking-tight text-[var(--text-primary)] leading-snug"
              >
                {title || 'Chào mừng đến với TestLQD'}
              </h2>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Đóng lời chào"
            className="p-1.5 -mr-1.5 -mt-1.5 rounded-[8px] text-[var(--text-muted)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-subtle)] transition-colors"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="mt-4 p-4 rounded-[12px] bg-[var(--bg-subtle)]/75 border border-[var(--border-hairline)] max-h-[50dvh] overflow-y-auto">
          <p className="text-sm text-[var(--text-secondary)] leading-relaxed whitespace-pre-line">
            {body}
          </p>
        </div>

        <div className="mt-5 flex justify-end">
          <button
            type="button"
            onClick={onClose}
            className="w-full sm:w-auto px-5 py-2.5 text-sm font-semibold text-[var(--accent-fg)] bg-[var(--accent)] rounded-[10px] hover:bg-[var(--accent-hover)] active:scale-[0.98] transition-[background-color,transform]"
          >
            {isPreview ? 'Đóng xem trước' : 'Bắt đầu ngay'}
          </button>
        </div>
      </div>
    </div>
  );
}
