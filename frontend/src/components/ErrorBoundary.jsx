import { Component } from 'react';
import { AlertTriangle, RefreshCw, Home } from 'lucide-react';

/**
 * F9: Error boundary untuk komponen React.
 *
 * Tujuan utama: kalau satu page crash (mis. Reports.jsx kena edge case data
 * yang tak terduga), kasir di POS tidak ikut blank — boundary contains the
 * blast radius dan kasir bisa reload / pindah halaman.
 *
 * Pattern:
 *   <ErrorBoundary name="POS"> <Pos /> </ErrorBoundary>
 *
 * Boundary tidak bisa pakai hook → harus class component.
 *
 * Strategi recovery:
 *   - Tombol "Coba Lagi" reset state error → re-render children. Berguna
 *     untuk error transient (race condition data).
 *   - Tombol "Beranda" hard navigate → cocok kalau page benar-benar rusak.
 *   - Stack trace ditampilkan di dev (NODE_ENV=development) saja.
 */
export default class ErrorBoundary extends Component {
  constructor(props) {
    super(props);
    this.state = { hasError: false, error: null, errorInfo: null };
  }

  static getDerivedStateFromError(error) {
    return { hasError: true, error };
  }

  componentDidCatch(error, errorInfo) {
    this.setState({ errorInfo });
    // Log ke console untuk dev — di prod nanti hook ke Sentry / similar.
    // eslint-disable-next-line no-console
    console.error(`[ErrorBoundary:${this.props.name || 'unknown'}]`, error, errorInfo);
  }

  reset = () => this.setState({ hasError: false, error: null, errorInfo: null });

  goHome = () => { window.location.href = '/'; };

  render() {
    if (!this.state.hasError) return this.props.children;

    const isDev = import.meta.env?.DEV;
    return (
      <div className="min-h-[60vh] flex items-center justify-center p-6">
        <div className="max-w-md w-full bg-surface border border-line rounded-2xl p-6 shadow-soft">
          <div className="flex items-center gap-3 mb-3">
            <div className="w-10 h-10 rounded-xl bg-rose-500/15 text-rose-600 dark:text-rose-400 flex items-center justify-center">
              <AlertTriangle size={20} />
            </div>
            <div>
              <h2 className="font-semibold text-ink">Terjadi kesalahan</h2>
              <p className="text-xs text-ink-muted">
                {this.props.name ? `Halaman ${this.props.name}` : 'Halaman ini'} gagal dimuat.
              </p>
            </div>
          </div>
          <p className="text-sm text-ink-muted mb-4">
            Coba muat ulang halaman. Kalau masih error, kembali ke beranda atau hubungi admin.
          </p>
          {isDev && this.state.error && (
            <details className="text-xs bg-surface-muted border border-line rounded-lg p-2 mb-4 font-mono">
              <summary className="cursor-pointer text-ink-muted">Detail (dev only)</summary>
              <pre className="mt-2 whitespace-pre-wrap break-words text-rose-600 dark:text-rose-400">
                {String(this.state.error?.message || this.state.error)}
              </pre>
              {this.state.errorInfo?.componentStack && (
                <pre className="mt-2 whitespace-pre-wrap break-words text-ink-faint">
                  {this.state.errorInfo.componentStack}
                </pre>
              )}
            </details>
          )}
          <div className="flex gap-2">
            <button onClick={this.reset} className="btn-primary flex-1">
              <RefreshCw size={14} /> Coba Lagi
            </button>
            <button onClick={this.goHome} className="btn-secondary">
              <Home size={14} /> Beranda
            </button>
          </div>
        </div>
      </div>
    );
  }
}
