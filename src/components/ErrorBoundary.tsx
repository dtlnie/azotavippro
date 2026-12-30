import { Component, type ErrorInfo, type ReactNode } from 'react';
import { RefreshCw } from 'lucide-react';

interface Props {
  children: ReactNode;
}

interface State {
  hasError: boolean;
  message: string;
}

export class ErrorBoundary extends Component<Props, State> {
  constructor(props: Props) {
    super(props);
    this.state = { hasError: false, message: '' };
  }

  static getDerivedStateFromError(error: Error): State {
    return {
      hasError: true,
      message: error.message || 'Đã xảy ra lỗi không mong muốn.',
    };
  }

  componentDidCatch(error: Error, info: ErrorInfo): void {
    console.error('App ErrorBoundary:', error, info);
  }

  render(): ReactNode {
    if (this.state.hasError) {
      return (
        <div className="min-h-dvh flex items-center justify-center p-6">
          <div className="max-w-md w-full jf-card-elevated p-6 text-center">
            <h1 className="text-lg font-bold text-[var(--text-primary)]">Đã xảy ra lỗi hiển thị</h1>
            <p className="mt-2 text-sm text-[var(--text-secondary)] leading-relaxed">
              Vui lòng tải lại trang để tiếp tục sử dụng AzotaVipPro.
            </p>
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="mt-5 inline-flex items-center gap-2 px-4 py-2 text-sm font-semibold text-[var(--accent-fg)] bg-[var(--accent)] rounded-[10px] hover:bg-[var(--accent-hover)] transition-colors"
            >
              <RefreshCw className="w-4 h-4" />
              Tải lại trang
            </button>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}
