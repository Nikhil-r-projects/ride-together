import { Component, type ErrorInfo, type ReactNode } from "react";

interface Props {
  children: ReactNode;
}

interface State {
  error: Error | null;
}

/**
 * Catches any render crash so riders see a recovery screen instead of a blank page.
 * The active ride track is stored separately (localStorage), so reloading never loses it.
 */
export class ErrorBoundary extends Component<Props, State> {
  state: State = { error: null };

  static getDerivedStateFromError(error: Error): State {
    return { error };
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    console.error("App crashed:", error, info.componentStack);
  }

  render() {
    if (!this.state.error) return this.props.children;
    return (
      <div className="min-h-[100dvh] flex items-center justify-center bg-background p-6">
        <div className="glass-card p-6 max-w-sm w-full text-center space-y-4">
          <div className="text-4xl" aria-hidden>🛠️</div>
          <h1 className="font-display text-xl font-bold">Something went wrong</h1>
          <p className="text-sm text-muted-foreground">
            Your ride recording is safe. Reload to jump back in.
          </p>
          <div className="flex gap-2 justify-center">
            <button
              onClick={() => window.location.reload()}
              className="rounded-lg bg-primary px-4 py-2 text-sm font-semibold text-primary-foreground"
            >
              Reload
            </button>
            <button
              onClick={() => { window.location.href = "/"; }}
              className="rounded-lg bg-secondary px-4 py-2 text-sm font-semibold"
            >
              Home
            </button>
          </div>
          <details className="text-left text-[11px] text-muted-foreground">
            <summary className="cursor-pointer">Details</summary>
            <pre className="mt-2 whitespace-pre-wrap break-words">{this.state.error.message}</pre>
          </details>
        </div>
      </div>
    );
  }
}

/** Contains a crash to one part of the screen (e.g. the map) so SOS, chat and tracking keep working. */
export class SectionBoundary extends Component<{ children: ReactNode; fallback: ReactNode }, State> {
  state: State = { error: null };

  static getDerivedStateFromError(error: Error): State {
    return { error };
  }

  componentDidCatch(error: Error) {
    console.error("Section crashed:", error);
  }

  render() {
    return this.state.error ? this.props.fallback : this.props.children;
  }
}
