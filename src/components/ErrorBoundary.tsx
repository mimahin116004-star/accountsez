import React from 'react';
import { AlertTriangle, RefreshCw } from 'lucide-react';

interface State {
  hasError: boolean;
  message: string;
}

export class ErrorBoundary extends React.Component<{ children: React.ReactNode }, State> {
  state: State = { hasError: false, message: '' };

  static getDerivedStateFromError(error: Error): State {
    return {
      hasError: true,
      message: error?.message || 'An unexpected application error occurred.',
    };
  }

  componentDidCatch(error: Error, info: React.ErrorInfo): void {
    console.error('Accounts EZ ErrorBoundary caught:', error, info);
  }

  render() {
    if (this.state.hasError) {
      let friendly = this.state.message;
      try {
        const parsed = JSON.parse(this.state.message) as { error?: string };
        if (parsed?.error) friendly = parsed.error;
      } catch {
        // plain string error
      }
      return (
        <div className="min-h-screen bg-[var(--bg-canvas)] flex items-center justify-center p-4">
          <div className="max-w-md w-full rounded-2xl border border-red-200 bg-[var(--bg-surface)] p-6 space-y-4 shadow-sm">
            <div className="flex items-center gap-2.5 text-red-700">
              <AlertTriangle className="w-5 h-5 shrink-0" />
              <h1 className="text-base font-bold">Something went wrong</h1>
            </div>
            <p className="text-xs text-[var(--text-secondary)] leading-relaxed break-words">
              {friendly}
            </p>
            <div className="space-y-2">
              <button
                type="button"
                onClick={() => window.location.reload()}
                className="w-full min-h-[44px] rounded-lg bg-[var(--accent)] text-white text-sm font-semibold inline-flex items-center justify-center gap-2 cursor-pointer"
              >
                <RefreshCw className="w-4 h-4" />
                <span>Reload Accounts EZ</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  const resetFn = (
                    window as unknown as {
                      __aezResetAppCacheKeepLogin?: (shouldReload?: boolean) => Promise<void>;
                    }
                  ).__aezResetAppCacheKeepLogin;
                  if (resetFn) {
                    void resetFn(true);
                  } else {
                    window.location.reload();
                  }
                }}
                className="w-full min-h-[42px] rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-subtle)] text-[var(--text-primary)] text-xs font-semibold inline-flex items-center justify-center gap-2 cursor-pointer hover:opacity-90"
              >
                <span>Reset App Cache &amp; Reload (Keeps Login)</span>
              </button>
            </div>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}
