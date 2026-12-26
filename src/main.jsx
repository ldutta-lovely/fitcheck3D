import { Component, StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import './index.css';
import App from './App';

class AppErrorBoundary extends Component {
  constructor(props) {
    super(props);
    this.state = { error: null };
  }

  static getDerivedStateFromError(error) {
    return { error };
  }

  render() {
    if (this.state.error) {
      return (
        <div className="flex min-h-screen items-center justify-center bg-[#f5f2ec] p-6 text-[#1a1917]">
          <div className="max-w-md rounded-2xl border border-[#e5ded2] bg-[#fdfcfa] p-6 shadow-sm">
            <h1 className="text-base font-bold">FitCheck 3D ran into a startup error</h1>
            <pre className="mt-3 max-h-40 overflow-auto rounded-lg bg-[#f4efe7] p-3 text-xs text-[#a64324]">
              {String(this.state.error?.message || this.state.error)}
            </pre>
            <div className="mt-4 flex gap-2">
              <button
                onClick={() => {
                  try {
                    localStorage.clear();
                  } catch {
                    // ignore
                  }
                  window.location.reload();
                }}
                className="rounded-xl bg-[#1a1917] px-4 py-2 text-xs font-bold text-white cursor-pointer"
              >
                Reset Saved Data &amp; Reload
              </button>
              <button
                onClick={() => window.location.reload()}
                className="rounded-xl border border-[#dfd8cc] px-4 py-2 text-xs font-semibold text-[#5b554c] cursor-pointer"
              >
                Reload
              </button>
            </div>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}

createRoot(document.getElementById('root')).render(
  <StrictMode>
    <AppErrorBoundary>
      <App />
    </AppErrorBoundary>
  </StrictMode>
);
