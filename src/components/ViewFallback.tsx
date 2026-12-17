import React from 'react';

interface ViewFallbackProps {
  variant?: 'workspace' | 'landing';
}

export const ViewFallback: React.FC<ViewFallbackProps> = ({ variant = 'workspace' }) => {
  if (variant === 'landing') {
    return (
      <div className="min-h-dvh bg-zinc-50 px-6 py-12 dark:bg-zinc-950">
        <div className="mx-auto max-w-4xl animate-pulse space-y-8">
          <div className="flex items-center justify-between border-b border-zinc-200 pb-4 dark:border-zinc-800">
            <div className="h-6 w-28 rounded bg-zinc-200 dark:bg-zinc-800" />
            <div className="h-8 w-24 rounded bg-zinc-200 dark:bg-zinc-800" />
          </div>
          <div className="space-y-3 pt-6">
            <div className="h-10 w-3/4 rounded bg-zinc-200 dark:bg-zinc-800" />
            <div className="h-4 w-2/3 rounded bg-zinc-200/80 dark:bg-zinc-800/80" />
          </div>
          <div className="h-56 rounded-lg border border-zinc-200 bg-white dark:border-zinc-800 dark:bg-zinc-900" />
        </div>
      </div>
    );
  }

  return (
    <div className="animate-pulse space-y-5" aria-busy="true" aria-label="Chargement de la vue">
      <div className="flex items-center justify-between gap-4">
        <div className="space-y-2">
          <div className="h-6 w-48 rounded bg-zinc-200 dark:bg-zinc-800" />
          <div className="h-3.5 w-72 rounded bg-zinc-200/70 dark:bg-zinc-800/70" />
        </div>
        <div className="h-8 w-28 rounded-md bg-zinc-200 dark:bg-zinc-800" />
      </div>
      <div className="grid gap-4 md:grid-cols-2">
        <div className="h-36 rounded-lg border border-zinc-200 bg-white dark:border-zinc-800 dark:bg-zinc-900" />
        <div className="h-36 rounded-lg border border-zinc-200 bg-white dark:border-zinc-800 dark:bg-zinc-900" />
      </div>
      <div className="h-48 rounded-lg border border-zinc-200 bg-white dark:border-zinc-800 dark:bg-zinc-900" />
    </div>
  );
};

interface ErrorBoundaryProps {
  resetKey: string;
  children: React.ReactNode;
}

interface ErrorBoundaryState {
  hasError: boolean;
  message: string;
}

export class ViewErrorBoundary extends React.Component<ErrorBoundaryProps, ErrorBoundaryState> {
  state: ErrorBoundaryState = { hasError: false, message: '' };

  static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    return {
      hasError: true,
      message: error?.message || 'Une erreur est survenue lors du chargement de cette vue.',
    };
  }

  componentDidUpdate(prevProps: ErrorBoundaryProps) {
    if (prevProps.resetKey !== this.props.resetKey && this.state.hasError) {
      this.setState({ hasError: false, message: '' });
    }
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="rounded-lg border border-rose-200 bg-rose-50/70 p-6 text-sm text-rose-900 dark:border-rose-900/60 dark:bg-rose-950/30 dark:text-rose-100">
          <h3 className="font-display text-base font-semibold">Impossible de charger cette vue</h3>
          <p className="mt-1 text-xs opacity-85">{this.state.message}</p>
          <button
            type="button"
            onClick={() => this.setState({ hasError: false, message: '' })}
            className="mt-4 rounded-md bg-zinc-900 px-3 py-1.5 text-xs font-medium text-white hover:bg-zinc-800 dark:bg-zinc-100 dark:text-zinc-950"
          >
            Réessayer
          </button>
        </div>
      );
    }
    return this.props.children;
  }
}
