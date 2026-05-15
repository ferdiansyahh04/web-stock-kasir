import React, { Suspense, lazy } from 'react';
import ReactDOM from 'react-dom/client';
import { BrowserRouter } from 'react-router-dom';
import { Toaster } from 'react-hot-toast';
import './index.css';
import ErrorBoundary from './components/ErrorBoundary.jsx';
import { bootstrapAuth } from './lib/api';

// Code-split: AdminApp hanya di-fetch saat user benar-benar berada di
// subdomain admin. App utama juga lazy supaya initial chunk tetap kecil.
const App      = lazy(() => import('./App.jsx'));
const AdminApp = lazy(() => import('./admin/AdminApp.jsx'));

function pickApp() {
  const host = window.location.hostname.toLowerCase();
  const baseDomain = (import.meta.env.VITE_APP_BASE_DOMAIN || '').toLowerCase();

  if (baseDomain && host === `admin.${baseDomain}`) return AdminApp;
  if (new URLSearchParams(window.location.search).has('admin')) return AdminApp;
  return App;
}

const Root = pickApp();

function AppFallback() {
  return (
    <div className="min-h-screen flex items-center justify-center bg-surface-muted">
      <div className="flex items-center gap-3 text-ink-muted">
        <span className="w-2 h-2 rounded-full bg-brand-500 animate-pulse" />
        <span className="w-2 h-2 rounded-full bg-brand-500 animate-pulse [animation-delay:120ms]" />
        <span className="w-2 h-2 rounded-full bg-brand-500 animate-pulse [animation-delay:240ms]" />
        <span className="text-sm">Memuat Posiva...</span>
      </div>
    </div>
  );
}

// SEC6: bootstrap auth (tukar refresh cookie → access token) sebelum render.
// Tidak block render — tampilkan loading skeleton selama bootstrap. Setelah
// selesai, isBootstrapping=false dan ProtectedRoute decide redirect/render.
//
// Catatan: Promise ini intentionally fire-and-forget di module top level.
// React state mengurusi sisanya via useAuth.
bootstrapAuth();

ReactDOM.createRoot(document.getElementById('root')).render(
  <React.StrictMode>
    <BrowserRouter>
      <ErrorBoundary name="App">
        <Suspense fallback={<AppFallback />}>
          <Root />
        </Suspense>
      </ErrorBoundary>
      <Toaster
        position="top-right"
        gutter={10}
        toastOptions={{
          style: {
            background: 'rgb(var(--surface))',
            color: 'rgb(var(--ink))',
            border: '1px solid rgb(var(--line))',
            boxShadow: '0 12px 32px -12px rgba(15,23,42,0.22), 0 2px 8px rgba(15,23,42,0.04)',
            borderRadius: 12,
            fontSize: 14,
            fontWeight: 500,
            padding: '10px 14px',
          },
          success: { iconTheme: { primary: '#14b8a6', secondary: 'white' } },
          error: {
            iconTheme: { primary: '#f43f5e', secondary: 'white' },
            duration: 4500,
          },
        }}
      />
    </BrowserRouter>
  </React.StrictMode>
);
