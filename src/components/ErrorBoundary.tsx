import React from 'react';
import { AlertTriangle, RotateCcw } from 'lucide-react';

interface ErrorBoundaryState {
  hasError: boolean;
  message: string;
}

export class ErrorBoundary extends React.Component<
  { children: React.ReactNode },
  ErrorBoundaryState
> {
  constructor(props: { children: React.ReactNode }) {
    super(props);
    this.state = { hasError: false, message: '' };
  }

  static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    return {
      hasError: true,
      message: error?.message || 'حدث خطأ غير متوقع في التطبيق.',
    };
  }

  componentDidCatch(error: Error) {
    console.error('Application ErrorBoundary caught:', error);
  }

  render() {
    if (this.state.hasError) {
      return (
        <div
          dir="rtl"
          className="min-h-screen bg-[#F6F7F9] flex items-center justify-center p-6 text-[#111111]"
        >
          <div className="max-w-md w-full bg-white border border-[#ECECEF] rounded-[20px] shadow-[0_2px_8px_rgba(17,17,17,0.04)] p-6 text-center space-y-4">
            <div className="w-12 h-12 mx-auto rounded-2xl bg-[#e02e3d]/8 text-[#e02e3d] flex items-center justify-center">
              <AlertTriangle className="w-6 h-6" />
            </div>
            <h1 className="text-lg font-display font-bold text-[#111111]">حدث خطأ غير متوقع</h1>
            <p className="text-xs text-[#6B7280] leading-relaxed">
              نعتذر عن هذا الخلل. يمكنك إعادة تحميل الصفحة للاستمرار في استخدام مراسي بلس CRM.
            </p>
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="inline-flex items-center justify-center gap-2 h-10 px-5 rounded-xl bg-[#e02e3d] hover:bg-[#c82231] text-white text-xs font-bold cursor-pointer transition-colors"
            >
              <RotateCcw className="w-4 h-4" />
              <span>إعادة تحميل النظام</span>
            </button>
          </div>
        </div>
      );
    }

    return this.props.children;
  }
}
