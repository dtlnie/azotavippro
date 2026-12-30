import { useState } from 'react';
import { ArrowRight, Check, Copy } from 'lucide-react';
import { SAMPLE_GDPT2018_TEXT, SAMPLE_MCQ_TEXT } from '../data/sampleExams';

interface GuideViewProps {
  onUseTemplate: (text: string) => void;
}

export function GuideView({ onUseTemplate }: GuideViewProps) {
  const [copiedId, setCopiedId] = useState<string | null>(null);

  const handleCopy = async (id: string, text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedId(id);
      setTimeout(() => setCopiedId(null), 1800);
    } catch {
      // ignore clipboard errors
    }
  };

  return (
    <main className="max-w-[1040px] mx-auto px-4 sm:px-6 pt-8 pb-16 animate-panel-enter">
      <div className="pb-6 border-b border-[var(--border-hairline)]">
        <h1 className="text-2xl sm:text-3xl font-extrabold tracking-tight text-[var(--text-primary)]">
          Hướng dẫn định dạng đề Word &amp; Văn bản
        </h1>
        <p className="mt-2 text-[15px] text-[var(--text-secondary)] leading-relaxed max-w-2xl">
          Hệ thống hỗ trợ gần như mọi cách soạn đề phổ biến của giáo viên Việt Nam và cấu trúc Azota. Chỉ cần tải file .docx hoặc copy dán thẳng văn bản.
        </p>
      </div>

      {/* Word formatting rules */}
      <section className="mt-8">
        <h2 className="text-lg font-bold text-[var(--text-primary)]">1. Khi tải file Word (.docx)</h2>
        <div className="mt-3 jf-card divide-y divide-[var(--border-hairline)] overflow-hidden">
          {[
            {
              title: 'Gạch chân ký tự đáp án',
              desc: 'Ví dụ gạch chân chữ A. hoặc toàn bộ đáp án đúng (kiểu Azota phổ biến nhất).',
            },
            {
              title: 'Tô màu chữ hoặc bôi vàng (Highlight)',
              desc: 'Đáp án đúng tô màu đỏ, xanh, cam hoặc highlight vàng sẽ được tự động nhận diện.',
            },
            {
              title: 'In đậm duy nhất đáp án đúng',
              desc: 'Nếu chỉ có 1 trong 4 phương án được in đậm, hệ thống tự đánh dấu đó là đáp án đúng.',
            },
            {
              title: 'Bảng đáp án ở cuối file',
              desc: 'Đặt tiêu đề "ĐÁP ÁN" hoặc "BẢNG ĐÁP ÁN" phía dưới kèm danh sách 1.A 2.B 3.C hoặc bảng Word.',
            },
            {
              title: 'Hình ảnh nhúng trong câu hỏi',
              desc: 'Ảnh biểu đồ, hình học, công thức chèn trong Word (.docx) được giữ nguyên hiển thị.',
            },
          ].map((item) => (
            <div key={item.title} className="px-5 py-4 flex flex-col sm:flex-row sm:items-center gap-1 sm:gap-6">
              <span className="text-sm font-bold text-[var(--text-primary)] sm:w-64 shrink-0">
                {item.title}
              </span>
              <span className="text-sm text-[var(--text-secondary)]">{item.desc}</span>
            </div>
          ))}
        </div>
      </section>

      {/* Plain text templates */}
      <section className="mt-10">
        <h2 className="text-lg font-bold text-[var(--text-primary)]">2. Mẫu văn bản thuần (Copy &amp; Dán ngay)</h2>

        <div className="mt-4 grid grid-cols-1 lg:grid-cols-2 gap-5">
          {/* Template 1 */}
          <div className="jf-card flex flex-col overflow-hidden">
            <div className="px-5 py-4 border-b border-[var(--border-hairline)] flex items-center justify-between gap-2">
              <div>
                <h3 className="text-sm font-bold text-[var(--text-primary)]">Trắc nghiệm A, B, C, D</h3>
                <p className="text-xs text-[var(--text-muted)] mt-0.5">Đánh dấu * trước đáp án đúng</p>
              </div>
              <button
                type="button"
                onClick={() => handleCopy('mcq', SAMPLE_MCQ_TEXT)}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-[var(--text-primary)] bg-[var(--bg-subtle)] rounded-[8px] hover:bg-[var(--bg-hover)] transition-colors whitespace-nowrap"
              >
                {copiedId === 'mcq' ? <Check className="w-3.5 h-3.5 text-[var(--success)]" /> : <Copy className="w-3.5 h-3.5" />}
                {copiedId === 'mcq' ? 'Đã chép' : 'Sao chép'}
              </button>
            </div>
            <pre className="p-4 text-xs font-mono text-[var(--text-secondary)] bg-[var(--bg-subtle)] overflow-x-auto leading-relaxed flex-1 max-h-72">
              {SAMPLE_MCQ_TEXT}
            </pre>
            <div className="px-5 py-3 border-t border-[var(--border-hairline)] flex justify-end">
              <button
                type="button"
                onClick={() => onUseTemplate(SAMPLE_MCQ_TEXT)}
                className="inline-flex items-center gap-1.5 text-xs font-semibold text-[var(--accent)] hover:underline"
              >
                Mở trong trình tạo đề
                <ArrowRight className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>

          {/* Template 2 */}
          <div className="jf-card flex flex-col overflow-hidden">
            <div className="px-5 py-4 border-b border-[var(--border-hairline)] flex items-center justify-between gap-2">
              <div>
                <h3 className="text-sm font-bold text-[var(--text-primary)]">Cấu trúc 2025 (3 phần)</h3>
                <p className="text-xs text-[var(--text-muted)] mt-0.5">Trắc nghiệm + Đúng/Sai + Trả lời ngắn</p>
              </div>
              <button
                type="button"
                onClick={() => handleCopy('gdpt', SAMPLE_GDPT2018_TEXT)}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-[var(--text-primary)] bg-[var(--bg-subtle)] rounded-[8px] hover:bg-[var(--bg-hover)] transition-colors whitespace-nowrap"
              >
                {copiedId === 'gdpt' ? <Check className="w-3.5 h-3.5 text-[var(--success)]" /> : <Copy className="w-3.5 h-3.5" />}
                {copiedId === 'gdpt' ? 'Đã chép' : 'Sao chép'}
              </button>
            </div>
            <pre className="p-4 text-xs font-mono text-[var(--text-secondary)] bg-[var(--bg-subtle)] overflow-x-auto leading-relaxed flex-1 max-h-72">
              {SAMPLE_GDPT2018_TEXT}
            </pre>
            <div className="px-5 py-3 border-t border-[var(--border-hairline)] flex justify-end">
              <button
                type="button"
                onClick={() => onUseTemplate(SAMPLE_GDPT2018_TEXT)}
                className="inline-flex items-center gap-1.5 text-xs font-semibold text-[var(--accent)] hover:underline"
              >
                Mở trong trình tạo đề
                <ArrowRight className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>
        </div>
      </section>

      {/* Keyboard shortcuts */}
      <section className="mt-10">
        <h2 className="text-lg font-bold text-[var(--text-primary)]">3. Phím tắt khi làm bài siêu nhanh</h2>
        <div className="mt-3 jf-card p-5 grid grid-cols-1 sm:grid-cols-2 md:grid-cols-4 gap-4 text-sm">
          <div>
            <span className="font-mono font-bold text-[var(--text-primary)]">A / B / C / D</span>
            <p className="text-xs text-[var(--text-muted)] mt-1">Chọn nhanh đáp án (hoặc 1–4)</p>
          </div>
          <div>
            <span className="font-mono font-bold text-[var(--text-primary)]">← / →</span>
            <p className="text-xs text-[var(--text-muted)] mt-1">Chuyển câu trước / câu tiếp</p>
          </div>
          <div>
            <span className="font-mono font-bold text-[var(--text-primary)]">F</span>
            <p className="text-xs text-[var(--text-muted)] mt-1">Đánh dấu cờ xem lại câu hiện tại</p>
          </div>
          <div>
            <span className="font-mono font-bold text-[var(--text-primary)]">Esc</span>
            <p className="text-xs text-[var(--text-muted)] mt-1">Đóng hộp thoại / bảng phiếu câu</p>
          </div>
        </div>
      </section>
    </main>
  );
}
