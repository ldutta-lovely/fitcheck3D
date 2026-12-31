import { Component } from 'react';

export default class AppErrorBoundary extends Component {
  state = { failed: false };

  static getDerivedStateFromError() {
    return { failed: true };
  }

  componentDidCatch(error, info) {
    console.error(
      '[AppErrorBoundary]',
      error,
      info.componentStack,
    );
  }

  render() {
    if (!this.state.failed) {
      return this.props.children;
    }
    if (this.props.fallback) return this.props.fallback;

    return (
      <div
        role="alert"
        className="flex min-h-screen items-center justify-center bg-[#f5f2ec] p-6 text-[#1a1917]"
      >
        <div className="flex w-full max-w-md flex-col items-center gap-4 rounded-2xl border border-[#e5ded2] bg-[#fdfcfa] p-6 text-center shadow-sm">
          <h1 className="text-xl font-semibold">
            FitCheck stopped working
          </h1>

          <p className="text-sm leading-relaxed text-[#6e6961]">
            Reload the page to try again.
          </p>

          <button
            type="button"
            className="min-h-11 cursor-pointer rounded-xl bg-[#1a1917] px-5 py-2 text-sm font-semibold text-white"
            onClick={() => window.location.reload()}
          >
            Reload page
          </button>
        </div>
      </div>
    );
  }
}
