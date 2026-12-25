import React from 'react';
import ReactDOM from 'react-dom/client';
import App from './App';
import './index.css';

class ErrorBoundary extends React.Component<{ children: React.ReactNode }, { hasError: boolean; message: string }> {
  constructor(props: { children: React.ReactNode }) {
    super(props);
    this.state = { hasError: false, message: '' };
  }
  static getDerivedStateFromError(error: Error) {
    return { hasError: true, message: error.message };
  }
  render() {
    if (this.state.hasError) {
      return (
        <div className="min-h-screen flex items-center justify-center bg-slate-50 p-6">
          <div className="max-w-md bg-white border border-rose-200 rounded-2xl p-6 text-center shadow-sm space-y-3">
            <h1 className="text-lg font-bold text-rose-700">Unexpected Application Error</h1>
            <p className="text-xs text-slate-600">{this.state.message}</p>
            <button onClick={() => window.location.reload()} className="px-4 py-2 rounded-lg bg-emerald-700 text-white text-sm font-semibold">
              Reload ERP
            </button>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}

ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <ErrorBoundary>
      <App />
    </ErrorBoundary>
  </React.StrictMode>
);
