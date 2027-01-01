import { useEffect } from 'react';
import { Sparkles, X } from 'lucide-react';

interface WelcomeModalProps {
  open: boolean;
  title: string;
  body: string;
  isPreview?: boolean;
  onClose: () => void;
}

function ApricotBlossom({ className }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 64 64"
      fill="none"
      aria-hidden="true"
      className={className}
    >
      {[0, 72, 144, 216, 288].map((deg) => (
        <ellipse
          key={deg}
          cx="32"
          cy="17"
          rx="9"
          ry="13"
          fill="#FDE047"
          fillOpacity="0.92"
          transform={`rotate(${deg} 32 32)`}
        />
      ))}
      <circle cx="32" cy="32" r="6" fill="#D97706" />
      <circle cx="32" cy="32" r="2.5" fill="#FEF08A" />
    </svg>
  );
}

function LanternGlyph({ className }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 40 60"
      fill="none"
      aria-hidden="true"
      className={className}
    >
      <line x1="20" y1="0" x2="20" y2="10" stroke="#FBBF24" strokeWidth="2" />
      <rect x="13" y="9" width="14" height="4" rx="1.5" fill="#F59E0B" />
      <ellipse cx="20" cy="28" rx="14" ry="15" fill="#DC2626" stroke="#FBBF24" strokeWidth="1.6" />
      <ellipse cx="20" cy="28" rx="7" ry="15" stroke="#FBBF24" strokeOpacity="0.55" strokeWidth="1" />
      <rect x="13" y="42" width="14" height="4" rx="1.5" fill="#F59E0B" />
      <line x1="20" y1="46" x2="20" y2="58" stroke="#FBBF24" strokeWidth="2" />
      <line x1="16" y1="46" x2="14" y2="55" stroke="#F59E0B" strokeWidth="1.2" />
      <line x1="24" y1="46" x2="26" y2="55" stroke="#F59E0B" strokeWidth="1.2" />
    </svg>
  );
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
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-red-950/65 backdrop-blur-[4px]"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-labelledby="welcome-modal-title"
    >
      <div
        className="relative w-full max-w-md rounded-[20px] overflow-hidden border-2 border-amber-400/80 shadow-[0_24px_70px_-15px_rgba(153,27,27,0.55)] bg-[#FFFBF2] dark:bg-[#1E0F0F] animate-modal-pop"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Festive crimson-and-gold header banner */}
        <div className="relative px-6 pt-7 pb-6 bg-gradient-to-br from-[#B91C1C] via-[#991B1B] to-[#7F1D1D] text-amber-50 overflow-hidden">
          {/* Subtle gold double inner frame */}
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-2.5 rounded-[12px] border border-amber-300/35"
          />

          {/* Decorative lanterns & apricot blossoms */}
          <LanternGlyph className="pointer-events-none absolute -top-1 left-4 w-7 h-11 opacity-90" />
          <ApricotBlossom className="pointer-events-none absolute -bottom-3 -right-3 w-20 h-20 opacity-25" />
          <ApricotBlossom className="pointer-events-none absolute top-3 right-12 w-7 h-7 opacity-80" />

          <button
            type="button"
            onClick={onClose}
            aria-label="Đóng lời chào"
            className="absolute top-3.5 right-3.5 z-10 p-1.5 rounded-[9px] text-amber-100/80 hover:text-amber-50 hover:bg-white/15 transition-colors"
          >
            <X className="w-4 h-4" />
          </button>

          <div className="relative z-10 text-center px-4">
            <div className="inline-flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-[0.16em] text-amber-200">
              <Sparkles className="w-3.5 h-3.5 text-amber-300" />
              <span>{isPreview ? 'Xem trước · Chúc Mừng Năm Mới' : 'Chúc Mừng Năm Mới · An Khang'}</span>
              <Sparkles className="w-3.5 h-3.5 text-amber-300" />
            </div>

            <h2
              id="welcome-modal-title"
              className="mt-2.5 text-xl sm:text-[22px] font-extrabold tracking-tight text-amber-50 leading-snug drop-shadow-sm"
            >
              {title || 'Chúc Mừng Năm Mới trên TestLQD!'}
            </h2>
          </div>
        </div>

        {/* Decorative gold divider */}
        <div className="h-[3px] w-full bg-gradient-to-r from-amber-300 via-yellow-200 to-amber-500" />

        {/* Greeting body card */}
        <div className="relative p-6">
          <ApricotBlossom className="pointer-events-none absolute bottom-2 left-2 w-12 h-12 opacity-15" />

          <div className="relative p-4 rounded-[14px] bg-amber-50/90 dark:bg-red-950/45 border border-amber-300/70 dark:border-amber-500/30 max-h-[46dvh] overflow-y-auto">
            <p className="text-sm text-[#4A2511] dark:text-amber-50/90 leading-relaxed whitespace-pre-line">
              {body}
            </p>
          </div>

          <div className="relative mt-5 flex flex-col sm:flex-row items-center justify-between gap-3">
            <span className="text-[11px] font-semibold text-red-800/75 dark:text-amber-300/75">
              Vạn sự như ý · Học tập tấn tới
            </span>

            <button
              type="button"
              onClick={onClose}
              className="w-full sm:w-auto px-5 py-2.5 text-sm font-bold text-[#7F1D1D] bg-gradient-to-r from-amber-300 via-yellow-300 to-amber-400 rounded-[11px] border border-amber-500/50 shadow-[0_6px_18px_-6px_rgba(217,119,6,0.6)] hover:brightness-105 active:scale-[0.98] transition-[filter,transform] whitespace-nowrap"
            >
              {isPreview ? 'Đóng xem trước' : 'Khai xuân & Bắt đầu'}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
